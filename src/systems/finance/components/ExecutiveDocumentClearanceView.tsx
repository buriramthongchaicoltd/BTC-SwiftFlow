import { useState, useMemo } from 'react';
import { Disbursement } from '../types';
import { formatCurrency } from '../utils/accounting';
import { formatThaiDateDisplay, tryParseToIsoYmd } from '../services/btcFlowWorkspaceService';
import { formatSignerDisplay } from '../utils/paymentUtils';
import { PaperApprovalModal, PaperApprovalSubmission } from './PaperApprovalModal';
import { RescheduleModal } from './RescheduleModal';
import { 
  FileText, 
  CheckCircle2, 
  Clock, 
  AlertTriangle, 
  Search, 
  Building2, 
  Calendar, 
  Eye, 
  CheckSquare, 
  Paperclip, 
  ShieldCheck, 
  CreditCard,
  Layers,
  ArrowRight,
  FileCheck2,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  ChevronDown
} from 'lucide-react';

interface ExecutiveDocumentClearanceViewProps {
  disbursements: Disbursement[];
  onViewDisbursement?: (d: Disbursement) => void;
  onReviewDisbursement?: (d: Disbursement) => void;
  onRecordPaperApproval?: (id: string, data: PaperApprovalSubmission) => Promise<void> | void;
  onTransferDisbursement?: (d: Disbursement) => void;
  onRescheduleDisbursement?: (id: string, newDueDate: string, reason?: string, rescheduledBy?: string) => void;
  onOpenNewTx?: (type?: 'expense' | 'income' | 'transfer', initialCompany?: string) => void;
  onNavigateTab?: (tab: any) => void;
}

export function ExecutiveDocumentClearanceView({
  disbursements,
  onViewDisbursement,
  onReviewDisbursement,
  onRecordPaperApproval,
  onTransferDisbursement,
  onRescheduleDisbursement,
  onOpenNewTx,
}: ExecutiveDocumentClearanceViewProps) {
  const [activeFilter, setActiveFilter] = useState<'all' | 'pending_approval' | 'ready_to_pay' | 'postponed' | 'has_attachments'>('pending_approval');
  const [companyFilter, setCompanyFilter] = useState<string>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [paperApprovingDbm, setPaperApprovingDbm] = useState<Disbursement | null>(null);
  const [reschedulingDbm, setReschedulingDbm] = useState<Disbursement | null>(null);

  // Extract unique companies & projects
  const companies = useMemo(() => {
    const set = new Set<string>();
    disbursements.forEach(d => {
      if (d.company) set.add(d.company);
    });
    return Array.from(set);
  }, [disbursements]);

  const projects = useMemo(() => {
    const set = new Set<string>();
    disbursements.forEach(d => {
      if (d.project) set.add(d.project);
    });
    return Array.from(set);
  }, [disbursements]);

  // Extract available due months for cashflow planning
  const monthOptions = useMemo(() => {
    const map = new Map<string, { total: number; unpaid: number; count: number }>();
    disbursements.forEach(d => {
      if (d.status === 'cancelled' || d.status === 'rejected') return;
      const iso = tryParseToIsoYmd(d.dueDate || d.entryDate);
      if (!iso) return;
      const ym = iso.slice(0, 7);
      const cur = map.get(ym) || { total: 0, unpaid: 0, count: 0 };
      cur.total += d.totalAmount || 0;
      if (d.status !== 'paid') {
        cur.unpaid += d.totalAmount || 0;
      }
      cur.count += 1;
      map.set(ym, cur);
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([ym, info]) => {
        const [y, m] = ym.split('-');
        const label = new Intl.DateTimeFormat('th-TH', { month: 'short', year: 'numeric' }).format(
          new Date(Number(y), Number(m) - 1, 1)
        );
        return { value: ym, label, ...info };
      });
  }, [disbursements]);

  // Document KPI Calculations
  const stats = useMemo(() => {
    const pendingApproval = disbursements.filter(d => d.status === 'pending_review');
    const readyToPay = disbursements.filter(d => d.status === 'approved' || d.status === 'pending');
    const postponed = disbursements.filter(d =>
      d.status !== 'paid' &&
      d.status !== 'cancelled' &&
      (
        Boolean(d.originalDueDate) ||
        Boolean(d.rescheduleReason) ||
        (d.remarks && (d.remarks.includes('เลื่อน') || d.remarks.includes('รอตรวจรับ')))
      )
    );
    const paid = disbursements.filter(d => d.status === 'paid');

    const totalPendingApprovalAmount = pendingApproval.reduce((sum, d) => sum + (d.totalAmount || 0), 0);
    const totalReadyToPayAmount = readyToPay.reduce((sum, d) => sum + (d.totalAmount || 0), 0);
    const totalPostponedAmount = postponed.reduce((sum, d) => sum + (d.totalAmount || 0), 0);
    const totalRetentionAmount = disbursements.reduce((sum, d) => sum + (d.retentionTotalAmount || 0), 0);
    const totalActiveUnpaidAmount = totalPendingApprovalAmount + totalReadyToPayAmount;

    return {
      pendingApprovalCount: pendingApproval.length,
      pendingApprovalAmount: totalPendingApprovalAmount,
      readyToPayCount: readyToPay.length,
      readyToPayAmount: totalReadyToPayAmount,
      totalActiveUnpaidCount: pendingApproval.length + readyToPay.length,
      totalActiveUnpaidAmount,
      postponedCount: postponed.length,
      postponedAmount: totalPostponedAmount,
      totalRetentionAmount,
      paidCount: paid.length
    };
  }, [disbursements]);

  // Filtered list
  const filteredList = useMemo(() => {
    return disbursements.filter(d => {
      // Company
      if (companyFilter !== 'all' && d.company !== companyFilter) return false;
      // Project
      if (projectFilter !== 'all' && d.project !== projectFilter) return false;
      // Due Month
      if (monthFilter !== 'all') {
        const iso = tryParseToIsoYmd(d.dueDate || d.entryDate);
        if (!iso || !iso.startsWith(monthFilter)) return false;
      }

      // Status / Workflow filter
      if (activeFilter === 'pending_approval' && d.status !== 'pending_review') return false;
      if (activeFilter === 'ready_to_pay' && !(d.status === 'approved' || d.status === 'pending')) return false;
      if (activeFilter === 'postponed') {
        const isPostponed =
          d.status !== 'paid' &&
          d.status !== 'cancelled' &&
          (Boolean(d.originalDueDate) ||
            Boolean(d.rescheduleReason) ||
            (d.remarks && (d.remarks.includes('เลื่อน') || d.remarks.includes('รอตรวจรับ'))));
        if (!isPostponed) return false;
      }
      if (activeFilter === 'has_attachments' && (!d.attachments || d.attachments.length === 0)) return false;

      // Search Query
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const text = `${d.dbmNo} ${d.payeeName} ${d.expenseType || ''} ${d.recordedBy || ''} ${d.refDocNo || ''} ${d.project || ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }

      return true;
    }).sort((a, b) => {
      // Sort: Pending review first, then largest amount
      if (a.status === 'pending_review' && b.status !== 'pending_review') return -1;
      if (b.status === 'pending_review' && a.status !== 'pending_review') return 1;
      return (b.totalAmount || 0) - (a.totalAmount || 0);
    });
  }, [disbursements, activeFilter, companyFilter, projectFilter, monthFilter, searchQuery]);

  const filteredTotalAmount = useMemo(
    () => filteredList.reduce((sum, d) => sum + (d.totalAmount || 0), 0),
    [filteredList]
  );

  return (
    <div className="space-y-3">
      
      {/* 1. Executive Clearance KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        
        {/* Card 1: รอผู้บริหารอนุมัติ */}
        <button
          type="button"
          onClick={() => setActiveFilter('pending_approval')}
          className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/40 ${
            activeFilter === 'pending_approval'
              ? 'bg-purple-50 border-purple-300 ring-2 ring-purple-400 shadow-xs'
              : 'bg-white border-slate-200 hover:border-purple-300 shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-bold text-purple-950 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-purple-600" />
              รอผู้บริหารอนุมัติลงนาม
            </span>
            <span className="text-[11px] px-1.5 py-0.5 rounded font-bold bg-purple-100 text-purple-800">
              {stats.pendingApprovalCount} ฉบับ
            </span>
          </div>
          <p className="text-base sm:text-lg font-bold text-purple-900 font-mono tracking-tight tabular-nums">
            {formatCurrency(stats.pendingApprovalAmount)}
          </p>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
            <span>ผ่านการตรวจรับงานแล้ว</span>
            <span className="text-purple-700 font-semibold flex items-center">
              คลิกเคลียร์เอกสาร <ArrowRight className="w-3 h-3 ml-0.5" />
            </span>
          </div>
        </button>

        {/* Card 2: อนุมัติแล้ว รอนำจ่าย (PV) */}
        <button
          type="button"
          onClick={() => setActiveFilter('ready_to_pay')}
          className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 ${
            activeFilter === 'ready_to_pay'
              ? 'bg-emerald-50 border-emerald-300 ring-2 ring-emerald-400 shadow-xs'
              : 'bg-white border-slate-200 hover:border-emerald-300 shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#009540]" />
              อนุมัติแล้ว • รอเบิกจ่ายเงิน (PV)
            </span>
            <span className="text-[11px] px-1.5 py-0.5 rounded font-bold bg-emerald-100 text-[#009540]">
              {stats.readyToPayCount} ฉบับ
            </span>
          </div>
          <p className="text-base sm:text-lg font-bold text-emerald-800 font-mono tracking-tight tabular-nums">
            {formatCurrency(stats.readyToPayAmount)}
          </p>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
            <span>พร้อมโอนจ่ายให้คู่ค้า</span>
            <span className="text-[#009540] font-semibold flex items-center">
              คิวนำจ่าย <ArrowRight className="w-3 h-3 ml-0.5" />
            </span>
          </div>
        </button>

        {/* Card 3: รายการที่ขอเลื่อน / ชะลอจ่าย */}
        <button
          type="button"
          onClick={() => setActiveFilter('postponed')}
          className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 ${
            activeFilter === 'postponed'
              ? 'bg-rose-50 border-rose-300 ring-2 ring-rose-400 shadow-xs'
              : 'bg-white border-slate-200 hover:border-rose-300 shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-bold text-rose-950 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
              รายการขอเลื่อน / รอตรวจรับ
            </span>
            <span className="text-[11px] px-1.5 py-0.5 rounded font-bold bg-rose-100 text-rose-800">
              {stats.postponedCount} ฉบับ
            </span>
          </div>
          <p className="text-base sm:text-lg font-bold text-rose-800 font-mono tracking-tight tabular-nums">
            {formatCurrency(stats.postponedAmount)}
          </p>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
            <span>ชะลอเงินสดเพื่อรอความพร้อม</span>
            <span className="text-rose-700 font-semibold flex items-center">
              ดูเหตุผล <ArrowRight className="w-3 h-3 ml-0.5" />
            </span>
          </div>
        </button>

        {/* Card 4: เงินประกันผลงานสะสม (Retention) */}
        <div className="p-3 rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
              เงินหักประกันผลงานสะสม (Retention)
            </span>
            <span className="text-[11px] px-1.5 py-0.5 rounded font-bold bg-blue-50 text-blue-800">
              ภาระสัญญา
            </span>
          </div>
          <p className="text-base sm:text-lg font-bold text-blue-800 font-mono tracking-tight tabular-nums">
            {formatCurrency(stats.totalRetentionAmount)}
          </p>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
            <span>คืนหลังครบกำหนดประกันงาน</span>
            <span className="text-slate-500">หักไว้ตามงวด</span>
          </div>
        </div>

      </div>

      {/* 2. Filter & Controls Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-2.5 sm:p-3 shadow-xs space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          
          {/* Quick Filter Buttons */}
          <div className="flex flex-wrap items-center gap-1">
            <button
              onClick={() => setActiveFilter('pending_approval')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeFilter === 'pending_approval'
                  ? 'bg-purple-700 text-white shadow-xs'
                  : 'bg-purple-50 text-purple-800 hover:bg-purple-100'
              }`}
            >
              รออนุมัติ ({stats.pendingApprovalCount})
            </button>

            <button
              onClick={() => setActiveFilter('ready_to_pay')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeFilter === 'ready_to_pay'
                  ? 'bg-[#009540] text-white shadow-xs'
                  : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
              }`}
            >
              รอนำจ่าย PV ({stats.readyToPayCount})
            </button>

            <button
              onClick={() => setActiveFilter('postponed')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeFilter === 'postponed'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-rose-50 text-rose-800 hover:bg-rose-100'
              }`}
            >
              รายการเลื่อนจ่าย ({stats.postponedCount})
            </button>

            <button
              onClick={() => setActiveFilter('has_attachments')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeFilter === 'has_attachments'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              มีเอกสารแนบ
            </button>

            <button
              onClick={() => setActiveFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeFilter === 'all'
                  ? 'bg-[#005aa9] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              ทั้งหมด ({disbursements.length})
            </button>
          </div>

          {/* Search input */}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              aria-label="ค้นหาเอกสารอนุมัติ"
              placeholder="ค้นหาเลขใบขอตั้งเบิก (DBM), ผู้รับเงิน หรือโครงการ..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 text-slate-800 placeholder:text-slate-500"
            />
          </div>
        </div>

        {/* Company, Project, Month Filters & Non-DBM Entry Actions */}
        <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-slate-100 text-xs">
          <div className="flex items-center gap-1">
            <Building2 className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-slate-600">บริษัท:</span>
            <div className="relative">
              <select
                aria-label="กรองตามบริษัท"
                value={companyFilter}
                onChange={(e) => setCompanyFilter(e.target.value)}
                className="appearance-none font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg pl-2 pr-7 py-1 focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 cursor-pointer"
              >
                <option value="all">ทุกบริษัทในเครือ ({companies.length})</option>
                {companies.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          <div className="flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-slate-600">โครงการ:</span>
            <div className="relative">
              <select
                aria-label="กรองตามโครงการ"
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                className="appearance-none font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg pl-2 pr-7 py-1 focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 cursor-pointer max-w-[200px] truncate"
              >
                <option value="all">ทุกโครงการ ({projects.length})</option>
                {projects.map(p => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          <div className="flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-slate-600">เดือนกำหนดจ่าย:</span>
            <div className="relative">
              <select
                aria-label="กรองตามเดือนกำหนดจ่าย"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="appearance-none font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg pl-2 pr-7 py-1 focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 cursor-pointer"
              >
                <option value="all">ทุกเดือนรวม ({formatCurrency(stats.totalActiveUnpaidAmount)} ค้างจ่าย)</option>
                {monthOptions.map(m => (
                  <option key={m.value} value={m.value}>
                    {m.label} ({m.count} ใบ · ค้าง {formatCurrency(m.unpaid)})
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          <div className="ml-auto flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded bg-blue-50 text-[#005aa9] border border-blue-200 font-mono font-bold text-[11px]">
              แสดง {filteredList.length} ฉบับ · {formatCurrency(filteredTotalAmount)}
            </span>
            {onOpenNewTx && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenNewTx('expense', companyFilter !== 'all' ? companyFilter : undefined)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-600 hover:bg-rose-700 text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
                  title="บันทึกรายจ่ายนอกเหนือจากใบขอตั้งเบิกเข้าสมุดรายรับ-รายจ่าย (GL) ทันที"
                >
                  <ArrowDownLeft className="w-3 h-3" />
                  <span>รายจ่ายนอกใบขอตั้งเบิก</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenNewTx('income', companyFilter !== 'all' ? companyFilter : undefined)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#009540] hover:bg-emerald-700 text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
                  title="บันทึกรายรับเข้าสมุดรายรับ-รายจ่าย (GL) ทันที"
                >
                  <ArrowUpRight className="w-3 h-3" />
                  <span>บันทึกรายรับ</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenNewTx('transfer', companyFilter !== 'all' ? companyFilter : undefined)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#005aa9] hover:bg-[#004887] text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
                  title="โอนเงินระหว่างบัญชีภายในบริษัท (TR)"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  <span>โอนระหว่างบัญชี</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 3. Executive Clearance Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 text-[11px]">
                <th className="py-2 px-3">เอกสาร & วันที่</th>
                <th className="py-2 px-3">โครงการ & บริษัท</th>
                <th className="py-2 px-3">ผู้รับเงิน & บัญชีปลายทาง</th>
                <th className="py-2 px-3">รายการ & ค่าใช้จ่าย</th>
                <th className="py-2 px-3 text-right">ยอดเบิกสุทธิ</th>
                <th className="py-2 px-3 text-center">หลักฐานแนบ</th>
                <th className="py-2 px-3 text-center">สถานะเอกสาร</th>
                <th className="py-2 px-3 text-center">การตัดสินใจของผู้บริหาร</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredList.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500 text-xs space-y-2">
                    <div>
                      {activeFilter === 'pending_approval'
                        ? 'ไม่มีใบขอตั้งเบิกที่รอการอนุมัติในขณะนี้'
                        : 'ไม่พบเอกสารใบเบิกตามเงื่อนไขที่เลือก'}
                    </div>
                    {activeFilter !== 'all' && disbursements.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveFilter('all')}
                        className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-semibold cursor-pointer"
                      >
                        ดูเอกสารทั้งหมด ({disbursements.length} ฉบับ)
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredList.map((dbm) => {
                  const isPending = dbm.status === 'pending_review';
                  const isReadyToPay = dbm.status === 'approved' || dbm.status === 'pending';
                  const isPostponed =
                    dbm.status !== 'paid' &&
                    dbm.status !== 'cancelled' &&
                    (Boolean(dbm.originalDueDate) ||
                      Boolean(dbm.rescheduleReason) ||
                      (dbm.remarks && (dbm.remarks.includes('เลื่อน') || dbm.remarks.includes('รอตรวจรับ'))));
                  const attachCount = dbm.attachments?.length || 0;

                  return (
                    <tr key={dbm.id} className="hover:bg-slate-50/80 transition-colors">
                      
                      {/* Doc No & Due Date */}
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-blue-900 flex items-center gap-1">
                          <FileText className="w-3 h-3 text-blue-600" />
                          <span>{dbm.dbmNo}</span>
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          ยื่น: {formatThaiDateDisplay(dbm.entryDate, '-')}
                        </div>
                        {dbm.dueDate && (
                          <div className="text-[11px] font-semibold text-slate-700 flex items-center gap-1 mt-0.5">
                            <Calendar className="w-3 h-3 text-slate-500" />
                            <span>นัดจ่าย: {formatThaiDateDisplay(dbm.dueDate, '-')}</span>
                          </div>
                        )}
                        {isPostponed && (
                          <div className="mt-1">
                            <span
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 rounded text-[11px] font-semibold"
                              title={dbm.rescheduleReason || dbm.remarks || 'ขอเลื่อนกำหนดจ่าย'}
                            >
                              <AlertTriangle className="w-3 h-3 text-rose-500" />
                              <span>เลื่อนจ่าย{dbm.originalDueDate ? ` (เดิม ${formatThaiDateDisplay(dbm.originalDueDate)})` : ''}</span>
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Project & Company */}
                      <td className="py-2.5 px-3 max-w-[200px]">
                        <div className="font-semibold text-slate-800 truncate" title={dbm.project}>
                          {dbm.project}
                        </div>
                        <div className="text-[11px] text-slate-600 truncate" title={dbm.company}>
                          {dbm.company || '-'}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          ผู้ขอ: {dbm.recordedBy || '-'}
                        </div>
                      </td>

                      {/* Payee & Bank */}
                      <td className="py-2.5 px-3 max-w-[180px]">
                        <div className="font-semibold text-slate-900 truncate" title={dbm.payeeName}>
                          {dbm.payeeName}
                        </div>
                        <div className="text-[11px] text-slate-600 font-mono truncate">
                          {dbm.payeeBankAccount || '-'}
                        </div>
                        {dbm.payeeBankName && (
                          <div className="text-[11px] text-slate-500 truncate">
                            {dbm.payeeBankName}
                          </div>
                        )}
                      </td>

                      {/* Expense Type & Ref */}
                      <td className="py-2.5 px-3 max-w-[180px]">
                        <div className="font-medium text-slate-800 truncate">
                          {dbm.expenseType || 'ค่าใช้จ่ายก่อสร้าง'}
                        </div>
                        {dbm.refDocNo && (
                          <div className="text-[11px] text-blue-700 truncate">
                            Ref: {dbm.refDocNo}
                          </div>
                        )}
                        {dbm.remarks && (
                          <div className="text-[11px] text-slate-500 truncate" title={dbm.remarks}>
                            {dbm.remarks}
                          </div>
                        )}
                      </td>

                      {/* Amount */}
                      <td className="py-2.5 px-3 text-right">
                        <div className="font-mono font-bold text-sm text-slate-900 tabular-nums">
                          {formatCurrency(dbm.totalAmount)}
                        </div>
                        {Boolean(dbm.taxDeductionTotalAmount) && (
                          <div className="text-[11px] text-blue-700 font-mono">
                            หัก WHT: -{formatCurrency(dbm.taxDeductionTotalAmount || 0)}
                          </div>
                        )}
                        {Boolean(dbm.retentionTotalAmount) && (
                          <div className="text-[11px] text-amber-700 font-mono">
                            หักประกัน: -{formatCurrency(dbm.retentionTotalAmount || 0)}
                          </div>
                        )}
                      </td>

                      {/* Attachments */}
                      <td className="py-2.5 px-3 text-center">
                        {attachCount > 0 ? (
                          <button
                            type="button"
                            onClick={() => onViewDisbursement && onViewDisbursement(dbm)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-semibold hover:bg-blue-100 transition-colors cursor-pointer"
                            title="ดูเอกสารแนบ"
                          >
                            <Paperclip className="w-3 h-3 text-blue-600" />
                            <span>{attachCount} ไฟล์</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-500">-</span>
                        )}
                      </td>

                      {/* Workflow Status Badge */}
                      <td className="py-2.5 px-3 text-center">
                        {isPending && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-purple-100 text-purple-800 border border-purple-200">
                            <Clock className="w-3 h-3 text-purple-600" />
                            <span>รออนุมัติ</span>
                          </span>
                        )}
                        {isReadyToPay && (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-100 text-[#009540] border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>อนุมัติแล้ว (รอโอน)</span>
                            </span>
                            {dbm.approverName && (
                              <div className="text-[11px] text-slate-600 truncate max-w-[140px]">
                                โดย {formatSignerDisplay(dbm.approverName, dbm.approverIsActing, dbm.approverActualSigner)}
                              </div>
                            )}
                          </div>
                        )}
                        {dbm.status === 'paid' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                            <CheckCircle2 className="w-3 h-3 text-[#009540]" />
                            <span>จ่ายแล้วด้วยใบสำคัญจ่าย (PV)</span>
                          </span>
                        )}
                        {dbm.status === 'rejected' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-100 text-rose-800 border border-rose-200">
                            <span>ตีกลับ</span>
                          </span>
                        )}
                      </td>

                      {/* Executive Actions */}
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex items-center justify-center gap-1 whitespace-nowrap">
                          
                          {/* View details */}
                          {onViewDisbursement && (
                            <button
                              type="button"
                              onClick={() => onViewDisbursement(dbm)}
                              className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                              title="เปิดดูเอกสารใบเบิกฉบับเต็ม"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* Digital Approve (if pending) */}
                          {isPending && onReviewDisbursement && (
                            <button
                              type="button"
                              onClick={() => onReviewDisbursement(dbm)}
                              className="px-2.5 py-1 bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                              title="ตรวจและลงนามอนุมัติดิจิทัล"
                            >
                              <CheckSquare className="w-3 h-3" />
                              <span>อนุมัติ</span>
                            </button>
                          )}

                          {/* Paper-signed Approval (if pending) */}
                          {isPending && onRecordPaperApproval && (
                            <button
                              type="button"
                              onClick={() => setPaperApprovingDbm(dbm)}
                              className="px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                              title="บันทึกผลอนุมัติจากเอกสารเซ็นสดพร้อมแนบสแกน"
                            >
                              <FileCheck2 className="w-3 h-3" />
                              <span>ผลเซ็นสด</span>
                            </button>
                          )}

                          {/* Direct Pay (if approved) */}
                          {isReadyToPay && onTransferDisbursement && (
                            <button
                              type="button"
                              onClick={() => onTransferDisbursement(dbm)}
                              className="px-2.5 py-1 bg-[#009540] hover:bg-[#007f36] text-white rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                              title="โอนจ่ายและบันทึกจ่ายเงินพร้อมออกเลขใบสำคัญจ่าย (PV)"
                            >
                              <CreditCard className="w-3 h-3" />
                              <span>จ่ายเงิน</span>
                            </button>
                          )}

                          {/* Reschedule Payment Due Date */}
                          {onRescheduleDisbursement && dbm.status !== 'paid' && dbm.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => setReschedulingDbm(dbm)}
                              className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-[11px] font-semibold transition-colors inline-flex items-center gap-1 cursor-pointer"
                              title="เลื่อนกำหนดจ่ายเงิน / บันทึกเหตุผล"
                            >
                              <Calendar className="w-3 h-3" />
                              <span>เลื่อนจ่าย</span>
                            </button>
                          )}

                        </div>
                      </td>

                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Wet-Ink Paper Approval Modal */}
      <PaperApprovalModal
        isOpen={!!paperApprovingDbm}
        onClose={() => setPaperApprovingDbm(null)}
        disbursement={paperApprovingDbm}
        onConfirmPaperApproval={async (id, data) => {
          if (onRecordPaperApproval) {
            await onRecordPaperApproval(id, data);
          }
          setPaperApprovingDbm(null);
        }}
      />

      {/* Executive Reschedule Payment Modal */}
      {reschedulingDbm && onRescheduleDisbursement && (
        <RescheduleModal
          isOpen={!!reschedulingDbm}
          onClose={() => setReschedulingDbm(null)}
          disbursement={reschedulingDbm}
          onConfirmReschedule={(id, newDueDate, reason, rescheduledBy) => {
            onRescheduleDisbursement(id, newDueDate, reason, rescheduledBy);
            setReschedulingDbm(null);
          }}
        />
      )}

    </div>
  );
}
