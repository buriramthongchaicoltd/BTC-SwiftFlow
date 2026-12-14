import { useState, useMemo, useEffect } from 'react';
import { Disbursement, Transaction, UserRole } from '../types';
import { compareDisbursementsDesc, formatDisbursementItemsSummary, getDisbursementItemDescriptions, matchesCompanyFilter } from '../utils/accounting';
import { findMasterCompany, resolveCompanyThemeForValue, useMasterData } from '../services/masterDataService';
import { formatThaiDateDisplay, isDemoModeSession } from '../services/btcFlowWorkspaceService';
import { csvCell, getNormalizedDisbursementItems } from '../utils/disbursementExport';
import { getSourceDescriptorForDbm } from '../../../integrations/crossSystemWorkflow';
import { 
  FileText, Plus, Search, Filter, ArrowUpDown, CheckCircle2, 
  AlertCircle, ExternalLink, Download, Printer, Edit2, X,
  Trash2, RefreshCw, Check, Building2, ChevronDown, ChevronLeft, ChevronRight,
  TrendingDown, DollarSign, Wallet, QrCode, ArrowRight,
  ShieldCheck, UserCheck, Paperclip, PenTool, Upload, AlertTriangle, Loader2,
  Ban, Lock
} from 'lucide-react';
import { ReviewApprovalModal } from './ReviewApprovalModal';
import { DisbursementCSVExportModal } from './DisbursementCSVExportModal';
import { formatSignerDisplay } from '../utils/paymentUtils';

interface DisbursementsViewProps {
  disbursements: Disbursement[];
  transactions?: Transaction[];
  userRole?: UserRole;
  onAddDisbursement: () => void;
  onEditDisbursement: (disbursement: Disbursement) => void;
  onDeleteDisbursement: (id: string) => Promise<void> | void;
  onVoidDisbursement?: (id: string, reason: string) => Promise<void> | void;
  onViewDisbursement: (disbursement: Disbursement) => void;
  onGoToSource?: (disbursement: Disbursement) => void;
  onOpenTransferModal: (disbursement: Disbursement) => void;
  onTogglePaid: (id: string) => void;
  onSyncToLedger: (disbursements: Disbursement[]) => void;
  onImportCSV?: () => void;
  onApproveDisbursement: (id: string, reviewerData: {
    role: 'reviewer' | 'approver';
    name: string;
    signature: string;
    notes: string;
    status: 'pending_review' | 'approved' | 'rejected' | 'pending';
  }) => void;
}

export function DisbursementsView({
  disbursements,
  transactions = [],
  userRole = 'executive',
  onAddDisbursement,
  onEditDisbursement,
  onDeleteDisbursement,
  onVoidDisbursement,
  onViewDisbursement,
  onGoToSource,
  onOpenTransferModal,
  onTogglePaid,
  onSyncToLedger,
  onImportCSV,
  onApproveDisbursement
}: DisbursementsViewProps) {
  const canVoid = userRole === 'admin' || userRole === 'manager' || userRole === 'executive';
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCompany, setSelectedCompany] = useState('ALL');
  const [selectedProject, setSelectedProject] = useState('ALL');
  const [selectedTab, setSelectedTab] = useState<
    'all' | 'pending_review' | 'pending_transfer' | 'postponed' | 'paid' | 'paid_unreconciled' | 'reconciled' | 'rejected'
  >('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [reviewingDisbursement, setReviewingDisbursement] = useState<Disbursement | null>(null);
  const [confirmDeleteDbm, setConfirmDeleteDbm] = useState<Disbursement | null>(null);
  const [voidTargetDbm, setVoidTargetDbm] = useState<Disbursement | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidSubmitting, setVoidSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const itemsPerPage = 10;

  useEffect(() => {
    if (!confirmDeleteDbm && !voidTargetDbm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (voidTargetDbm) {
        if (!voidSubmitting) setVoidTargetDbm(null);
      } else if (confirmDeleteDbm) {
        if (!deletingId) setConfirmDeleteDbm(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDeleteDbm, voidTargetDbm, voidSubmitting, deletingId]);

  const findLinkedTx = (dbm: Disbursement): Transaction | undefined => {
    return transactions.find(
      t =>
        !t.reversedFromId &&
        t.id !== `tx_fee_${dbm.id}` &&
        ((t.disbursementId && t.disbursementId === dbm.id) ||
          (t.pvNo && dbm.pvNo && t.pvNo === dbm.pvNo) ||
          (t.docNo && t.docNo !== '-' && ((dbm.pvNo && t.docNo === dbm.pvNo) || (dbm.dbmNo && t.docNo === dbm.dbmNo))) ||
          (t.description &&
            ((dbm.dbmNo && t.description.includes(dbm.dbmNo)) || (dbm.pvNo && t.description.includes(dbm.pvNo)))))
    );
  };

  const masterData = useMasterData();

  // Extract unique companies & projects for filtering (Master Data + existing records)
  const companiesList = useMemo(() => {
    const map = new Map<string, string>();
    masterData.companies
      .filter(c => c.isActive !== false)
      .forEach(c => {
        map.set(c.code, `[${c.code}] ${c.name}`);
      });
    disbursements.forEach(d => {
      if (d.company) {
        const matched = findMasterCompany(d.company);
        if (!map.has(matched.code)) {
          map.set(matched.code, matched.name !== matched.code ? `[${matched.code}] ${matched.name}` : d.company);
        }
      }
    });
    return Array.from(map.entries()).map(([code, label]) => ({ code, label }));
  }, [masterData.companies, disbursements]);

  const projectsList = useMemo(() => {
    const set = new Set<string>();
    disbursements.forEach(d => { if (d.project) set.add(d.project); });
    return Array.from(set).sort();
  }, [disbursements]);

  // Calculations
  const stats = useMemo(() => {
    let totalRequested = 0;
    let totalPaid = 0;
    let totalPendingReview = 0;
    let totalPendingTransfer = 0;
    let totalPostponed = 0;
    let totalTaxDeducted = 0;
    let totalRetention = 0;
    let paidCount = 0;
    let paidUnreconciledCount = 0;
    let reconciledCount = 0;
    let pendingReviewCount = 0;
    let pendingTransferCount = 0;
    let postponedCount = 0;
    let rejectedCount = 0;

    disbursements.forEach(d => {
      const isPostponed = Boolean(d.originalDueDate) || Boolean(d.rescheduleReason) || (d.status !== 'paid' && d.remarks && (d.remarks.includes('เลื่อน') || d.remarks.includes('รอตรวจรับ')));
      if (isPostponed) {
        totalPostponed += d.totalAmount;
        postponedCount++;
      }

      if (d.status === 'rejected' || d.status === 'cancelled') {
        rejectedCount++;
      }

      if (d.status !== 'cancelled' && d.status !== 'rejected') {
        totalRequested += d.totalAmount;
        
        if (d.status === 'paid') {
          totalPaid += (d.transferAmount || d.totalAmount);
          paidCount++;
          const linkedTx = findLinkedTx(d);
          if (linkedTx && (linkedTx.status === 'reconciled' || linkedTx.status === 'cleared')) {
            reconciledCount++;
          } else {
            paidUnreconciledCount++;
          }
        } else if (d.status === 'pending_review') {
          totalPendingReview += d.totalAmount;
          pendingReviewCount++;
        } else {
          // 'pending' or 'approved'
          totalPendingTransfer += d.totalAmount;
          pendingTransferCount++;
        }

        // Calculate tax & retention from items
        d.items?.forEach(item => {
          if (item.description.includes('ภาษี') && item.amount < 0) {
            totalTaxDeducted += Math.abs(item.amount);
          }
          if ((item.description.includes('ประกัน') || item.description.includes('ค้ำประกัน')) && item.amount < 0) {
            totalRetention += Math.abs(item.amount);
          }
        });
      }
    });

    return {
      totalRequested,
      totalPaid,
      totalPendingReview,
      totalPendingTransfer,
      totalPostponed,
      totalTaxDeducted,
      totalRetention,
      paidCount,
      paidUnreconciledCount,
      reconciledCount,
      pendingReviewCount,
      pendingTransferCount,
      postponedCount,
      rejectedCount,
      totalCount: disbursements.length
    };
  }, [disbursements, transactions]);

  // Filtered list (sorted from newest to oldest)
  const filteredDisbursements = useMemo(() => {
    return disbursements.filter(d => {
      const matchSearch = searchTerm === '' || 
        d.dbmNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (d.pvNo && d.pvNo.toLowerCase().includes(searchTerm.toLowerCase())) ||
        d.refDocNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
        d.payeeName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        d.expenseType.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (d.items && d.items.some(it => (it.description || '').toLowerCase().includes(searchTerm.toLowerCase()))) ||
        (d.remarks && d.remarks.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (d.chequeNo && d.chequeNo.toLowerCase().includes(searchTerm.toLowerCase())) ||
        d.project.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (d.rescheduleReason && d.rescheduleReason.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (d.recordedBy && d.recordedBy.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchCompany = selectedCompany === 'ALL' || matchesCompanyFilter(d.company, selectedCompany);
      const matchProject = selectedProject === 'ALL' || d.project === selectedProject;
      
      let matchStatus = true;
      if (selectedTab === 'pending_review') {
        matchStatus = d.status === 'pending_review';
      } else if (selectedTab === 'pending_transfer') {
        matchStatus = d.status === 'pending' || d.status === 'approved';
      } else if (selectedTab === 'postponed') {
        matchStatus = Boolean(d.originalDueDate) || Boolean(d.rescheduleReason) || (d.status !== 'paid' && Boolean(d.remarks && (d.remarks.includes('เลื่อน') || d.remarks.includes('รอตรวจรับ'))));
      } else if (selectedTab === 'paid') {
        matchStatus = d.status === 'paid';
      } else if (selectedTab === 'paid_unreconciled') {
        if (d.status !== 'paid') return false;
        const linkedTx = findLinkedTx(d);
        matchStatus = !(linkedTx && (linkedTx.status === 'reconciled' || linkedTx.status === 'cleared'));
      } else if (selectedTab === 'reconciled') {
        if (d.status !== 'paid') return false;
        const linkedTx = findLinkedTx(d);
        matchStatus = Boolean(linkedTx && (linkedTx.status === 'reconciled' || linkedTx.status === 'cleared'));
      } else if (selectedTab === 'rejected') {
        matchStatus = d.status === 'rejected' || d.status === 'cancelled';
      }

      return matchSearch && matchCompany && matchProject && matchStatus;
    }).sort(compareDisbursementsDesc);
  }, [disbursements, transactions, searchTerm, selectedCompany, selectedProject, selectedTab]);

  const totalPages = Math.ceil(filteredDisbursements.length / itemsPerPage) || 1;
  const paginatedDisbursements = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredDisbursements.slice(start, start + itemsPerPage);
  }, [filteredDisbursements, currentPage]);

  const handleExportCSV = ({
    format,
    candidates,
    maxItemsPerDoc,
    rangeTag
  }: {
    format: 'wide' | 'itemized';
    candidates: Disbursement[];
    maxItemsPerDoc: number;
    rangeTag: string;
  }) => {
    if (candidates.length === 0) return;

    const getStatusThai = (st: Disbursement['status']) => {
      if (st === 'paid') return 'โอนเงินแล้ว';
      if (st === 'pending_review') return 'รอตรวจสอบ/อนุมัติ';
      if (st === 'rejected') return 'ถูกตีกลับ';
      if (st === 'cancelled') return 'ยกเลิก/Void';
      return 'อนุมัติแล้ว/รอการเงินโอน';
    };

    const buildMetadataCells = (d: Disbursement) => [
      csvCell(d.dbmNo),
      csvCell(d.pvNo || ''),
      csvCell(d.refDocNo || ''),
      csvCell(d.company || ''),
      csvCell(formatThaiDateDisplay(d.entryDate, '')),
      csvCell(formatThaiDateDisplay(d.dueDate, '')),
      csvCell(d.project || ''),
      csvCell(d.recordedBy || ''),
      csvCell(d.expenseType || ''),
      csvCell(d.payeeName || ''),
      csvCell(d.payeeTaxId || ''),
      csvCell(d.payeeBankAccount || '')
    ];

    const buildSummaryAndPaymentCells = (d: Disbursement, includeDocNumericTotals = true) => [
      includeDocNumericTotals ? csvCell(d.subTotalAmount || 0) : csvCell(''),
      includeDocNumericTotals ? csvCell(d.vatTotalAmount || 0) : csvCell(''),
      includeDocNumericTotals ? csvCell(d.taxDeductionTotalAmount || 0) : csvCell(''),
      includeDocNumericTotals ? csvCell(d.retentionTotalAmount || 0) : csvCell(''),
      includeDocNumericTotals ? csvCell(d.totalAmount || 0) : csvCell(''),
      csvCell(d.whtCertNo || ''),
      csvCell(d.taxInvoiceNo || ''),
      csvCell(getStatusThai(d.status)),
      csvCell(formatSignerDisplay(d.reviewerName, d.reviewerIsActing, d.reviewerActualSigner)),
      csvCell(formatSignerDisplay(d.approverName, d.approverIsActing, d.approverActualSigner)),
      csvCell(d.payerAccount || ''),
      csvCell(d.chequeNo || ''),
      csvCell(formatThaiDateDisplay(d.paymentDate, '')),
      includeDocNumericTotals ? csvCell(d.transferAmount || 0) : csvCell(''),
      includeDocNumericTotals ? csvCell(d.fee || 0) : csvCell(''),
      csvCell(d.expressPosted ? 'ส่งเข้าโปรแกรมบัญชีแล้ว' : 'รอส่งเข้าโปรแกรมบัญชี'),
      csvCell(d.documentLink || ''),
      csvCell((d.voidReason ? `[Void: ${d.voidReason}] ` : '') + (d.remarks || ''))
    ];

    const metadataHeaders = [
      'เลขที่เอกสาร DBM', 'เลขที่ PV ระบบบัญชี', 'เอกสารอ้างอิง', 'บริษัท', 'วันที่ลงข้อมูล', 'วันครบกำหนด',
      'โครงการ', 'ผู้ขอเบิก', 'ประเภทงาน/รายจ่าย', 'ผู้รับเงิน', 'เลขผู้เสียภาษีผู้รับ', 'บัญชีผู้รับ'
    ];

    const summaryHeaders = [
      'มูลค่าก่อน VAT', 'VAT 7%', 'หัก ณ ที่จ่าย', 'ประกันผลงาน', 'ยอดสุทธิ', 'เลขที่ 50 ทวิ', 'ใบกำกับภาษี',
      'สถานะ', 'ผู้ตรวจสอบ', 'ผู้อนุมัติ', 'บัญชีผู้จ่าย', 'เลขที่เช็ค/Ref', 'วันที่จ่ายเงิน', 'ยอดเงินโอน', 'ค่าธรรมเนียม', 'สถานะส่งบัญชี', 'ลิงก์สลิป', 'หมายเหตุ'
    ];

    let headers: string[];
    let rows: string[][];

    if (format === 'wide') {
      const itemHeaders: string[] = [];
      for (let i = 1; i <= maxItemsPerDoc; i++) {
        itemHeaders.push(`รายการ ${i}`, `จำนวน ${i}`, `ราคา/หน่วย ${i}`);
      }
      headers = [...metadataHeaders, ...itemHeaders, ...summaryHeaders];

      rows = candidates.map(d => {
        const normalizedItems = getNormalizedDisbursementItems(d);
        const itemCells: string[] = [];
        for (let i = 0; i < maxItemsPerDoc; i++) {
          const item = normalizedItems[i];
          if (item) {
            itemCells.push(csvCell(item.description), csvCell(item.quantity), csvCell(item.unitPrice));
          } else {
            itemCells.push(csvCell(''), csvCell(''), csvCell(''));
          }
        }
        return [
          ...buildMetadataCells(d),
          ...itemCells,
          ...buildSummaryAndPaymentCells(d, true)
        ];
      });
    } else {
      headers = [
        ...metadataHeaders,
        'ลำดับรายการ', 'รายการ / Description', 'จำนวน', 'ราคา/หน่วย', 'จำนวนเงิน (บาท)',
        ...summaryHeaders
      ];

      rows = [];
      candidates.forEach(d => {
        const normalizedItems = getNormalizedDisbursementItems(d);
        normalizedItems.forEach((item, idx) => {
          rows.push([
            ...buildMetadataCells(d),
            csvCell(idx + 1),
            csvCell(item.description),
            csvCell(item.quantity),
            csvCell(item.unitPrice),
            csvCell(item.amount),
            ...buildSummaryAndPaymentCells(d, idx === 0)
          ]);
        });
      });
    }

    const modeTag = format === 'wide' ? 'Summary_Wide' : 'Itemized';
    const csvContent = '\uFEFF' + [headers.map(csvCell).join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `BTC_DBM_${modeTag}${rangeTag}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const formatMoney = (amount?: number) => {
    if (amount === undefined || amount === null || isNaN(amount)) return '0.00';
    return amount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  return (
    <div className="space-y-3">
      {/* Compact Unified Control Card: Pipeline Stage Tabs, Primary Actions, Search & Filters */}
      <div className="bg-white rounded-xl border border-slate-200/90 divide-y divide-slate-100">
        {/* Row 1: Pipeline Stage Filter Tabs & Actions */}
        <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'ทั้งหมด' },
                { id: 'pending_review', label: '1. รออนุมัติ' },
                { id: 'pending_transfer', label: '2. รอโอน' },
                { id: 'postponed', label: '3. ขอเลื่อน' },
                { id: 'paid_unreconciled', label: '4. รอชนยอด' },
                { id: 'reconciled', label: '5. ตรงยอดแล้ว' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => { setSelectedTab(tab.id); setCurrentPage(1); }}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedTab === tab.id
                    ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}

            {(stats.rejectedCount > 0 || selectedTab === 'rejected') && (
              <button
                type="button"
                onClick={() => { setSelectedTab(selectedTab === 'rejected' ? 'all' : 'rejected'); setCurrentPage(1); }}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedTab === 'rejected'
                    ? 'bg-white text-rose-700 font-semibold shadow-2xs'
                    : 'text-rose-700 hover:bg-rose-50'
                }`}
              >
                ตีกลับ / ยกเลิก
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap text-xs">
            {onImportCSV && (
              <button
                type="button"
                onClick={onImportCSV}
                className="px-2.5 py-1.5 text-slate-600 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title="นำเข้าไฟล์ CSV"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>นำเข้า CSV</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsExportModalOpen(true)}
              className="px-2.5 py-1.5 text-slate-600 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="เลือกช่วงวันที่และรูปแบบไฟล์ส่งออก CSV"
            >
              <Download className="w-3.5 h-3.5" />
              <span>ส่งออก CSV</span>
            </button>

            <button
              type="button"
              onClick={onAddDisbursement}
              className="app-primary-button px-3 py-1.5 bg-[#009540] hover:bg-emerald-700 text-white rounded-lg font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>สร้างใบขอตั้งเบิก</span>
            </button>
          </div>
        </div>

        {/* Row 2: Company, Project, Filtered Count & Search */}
        <div className="px-3.5 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <select
                aria-label="กรองตามบริษัท"
                value={selectedCompany}
                onChange={(e) => { setSelectedCompany(e.target.value); setCurrentPage(1); }}
                className="appearance-none bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-8 py-1.5 text-slate-700 font-medium max-w-[190px] truncate cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
              >
                <option value="ALL">ทุกบริษัท</option>
                {companiesList.map(c => (
                  <option key={c.code} value={c.code}>{c.label}</option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
            </div>

            <div className="relative">
              <select
                aria-label="กรองตามโครงการ"
                value={selectedProject}
                onChange={(e) => { setSelectedProject(e.target.value); setCurrentPage(1); }}
                className="appearance-none bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-8 py-1.5 text-slate-700 font-medium max-w-[210px] truncate cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
              >
                <option value="ALL">ทุกโครงการ</option>
                {projectsList.map(p => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          <div className="relative w-full lg:w-72 shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="ค้นหาใบขอตั้งเบิก"
              placeholder="ค้นหาเลขใบขอตั้งเบิก (DBM), เลขอ้างอิง, ผู้รับเงิน, เช็ค หรือโครงการ..."
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] focus:bg-white transition-all text-slate-800 placeholder:text-slate-500"
            />
            {searchTerm && (
              <button
                type="button"
                aria-label="ล้างคำค้น"
                onClick={() => { setSearchTerm(''); setCurrentPage(1); }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 cursor-pointer"
                title="ล้างคำค้น"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-bold text-[11px]">
                <th className="py-2.5 px-3">เลขที่เอกสาร DBM</th>
                <th className="py-2.5 px-2.5">บริษัท / วันที่</th>
                <th className="py-2.5 px-2.5">โครงการ & ผู้ขอเบิก</th>
                <th className="py-2.5 px-2.5">ผู้รับเงิน</th>
                <th className="py-2.5 px-2.5">รายการค่าใช้จ่าย</th>
                <th className="py-2.5 px-2.5 text-right">ยอดเงินเบิก</th>
                <th className="py-2.5 px-2.5">สถานะ & ลายเซ็น</th>
                <th className="py-2.5 px-2.5">ข้อมูลการโอนเงิน (การเงิน)</th>
                <th className="py-2.5 px-3 text-center">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedDisbursements.length > 0 ? (
                paginatedDisbursements.map((dbm) => (
                  <tr key={dbm.id} className="hover:bg-blue-50/30 transition-colors">
                    
                    {/* DBM & Ref No */}
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onViewDisbursement(dbm)}
                          className="font-mono font-bold text-blue-700 hover:text-blue-900 hover:underline cursor-pointer"
                        >
                          {dbm.dbmNo}
                        </button>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        Ref: {dbm.refDocNo || '-'}
                      </div>
                      {(() => {
                        const sourceDesc = getSourceDescriptorForDbm(
                          dbm,
                          isDemoModeSession() ? 'sandbox' : 'live'
                        );
                        if (!sourceDesc || !onGoToSource) return null;
                        return (
                          <button
                            type="button"
                            onClick={() => onGoToSource(dbm)}
                            className="mt-1 inline-flex items-center gap-1 rounded bg-slate-100 hover:bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#005aa9] transition-colors cursor-pointer"
                            title={`เปิดต้นทาง: ${sourceDesc.label}`}
                          >
                            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate max-w-[155px]">{sourceDesc.label}</span>
                          </button>
                        );
                      })()}
                    </td>

                    {/* Company & Date */}
                    <td className="py-2.5 px-2.5">
                      {(() => {
                        const compInfo = findMasterCompany(dbm.company);
                        const compTheme = resolveCompanyThemeForValue(dbm.company);
                        return (
                          <span
                            className={`px-2 py-0.5 font-mono font-bold text-[11px] rounded inline-block ${compTheme.badgeClass}`}
                            title={compInfo.name}
                          >
                            {compInfo.code || dbm.company || '-'}
                          </span>
                        );
                      })()}
                      <div className="text-[11px] text-slate-600 mt-0.5">
                        {formatThaiDateDisplay(dbm.entryDate, '-')}
                      </div>
                      {Boolean(dbm.originalDueDate || dbm.rescheduleReason || (dbm.status !== 'paid' && dbm.remarks && (dbm.remarks.includes('เลื่อน') || dbm.remarks.includes('รอตรวจรับ')))) && (
                        <div className="mt-1">
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 rounded text-[11px] font-semibold"
                            title={dbm.rescheduleReason || dbm.remarks || 'ขอเลื่อนกำหนดจ่าย'}
                          >
                            <AlertTriangle className="w-3 h-3 text-rose-500" />
                            <span>เลื่อนจ่าย{dbm.dueDate ? ` (${formatThaiDateDisplay(dbm.dueDate)})` : ''}</span>
                          </span>
                        </div>
                      )}
                    </td>

                    {/* Project & Requester */}
                    <td className="py-2.5 px-2.5 max-w-[200px]">
                      <div className="font-bold text-slate-800 truncate" title={dbm.project}>
                        {dbm.project}
                      </div>
                      <div className="text-[11px] text-slate-600 flex items-center gap-1 mt-0.5">
                        <span className="text-slate-500">ผู้ขอเบิก:</span>
                        <span className="font-semibold text-[#005aa9] truncate">{dbm.recordedBy || '-'}</span>
                        {dbm.requesterSignature && (
                          <span className="shrink-0" title="มีลายเซ็นสดผู้ขอเบิก">
                            <PenTool className="w-3 h-3 text-blue-600" aria-hidden="true" />
                          </span>
                        )}
                        {dbm.attachments && dbm.attachments.length > 0 && (
                          <span className="shrink-0" title={`มีเอกสารแนบ ${dbm.attachments.length} ไฟล์`}>
                            <Paperclip className="w-3 h-3 text-slate-500" aria-hidden="true" />
                          </span>
                        )}
                      </div>
                      {dbm.financeRecordedBy && (
                        <div className="text-[11px] text-emerald-700 flex items-center gap-1 mt-0.5 font-medium">
                          <span className="text-slate-500">ผู้จ่ายเงิน:</span>
                          <span className="truncate">{dbm.financeRecordedBy}</span>
                        </div>
                      )}
                    </td>

                    {/* Payee (Who) */}
                    <td className="py-2.5 px-2.5 min-w-[155px] max-w-[210px] whitespace-normal">
                      <div className="font-bold text-slate-900 leading-snug" title={dbm.payeeName}>
                        {dbm.payeeName}
                      </div>
                      {dbm.payeeBankAccount && (
                        <div className="text-[11px] text-slate-600 font-mono truncate mt-0.5" title={dbm.payeeBankAccount}>
                          {dbm.payeeBankAccount}
                        </div>
                      )}
                    </td>

                    {/* Expense Description (What) */}
                    <td className="py-2.5 px-2.5 min-w-[180px] max-w-[250px] whitespace-normal">
                      {(() => {
                        const allItems = getDisbursementItemDescriptions(dbm);
                        const itemSummary = formatDisbursementItemsSummary(dbm, 2);
                        const hasDistinctItems =
                          allItems.length > 0 &&
                          itemSummary !== (dbm.expenseType || '').trim();
                        return (
                          <div className="space-y-0.5" title={allItems.join('\n')}>
                            <div className="text-xs font-semibold text-slate-800 leading-snug line-clamp-2">
                              {itemSummary}
                            </div>
                            {hasDistinctItems && dbm.expenseType && (
                              <div className="text-[11px] text-slate-500 truncate">
                                หมวด: {dbm.expenseType}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </td>

                    {/* Amount */}
                    <td className="py-2.5 px-2.5 text-right">
                      <div className="font-mono font-bold text-slate-900 text-sm tabular-nums">
                        {formatMoney(dbm.totalAmount)}
                      </div>
                      {dbm.items && dbm.items.length > 1 && (
                        <div className="text-[11px] text-slate-500">
                          {dbm.items.length} รายการย่อย
                        </div>
                      )}
                    </td>

                    {/* Status & Review action */}
                    <td className="py-2.5 px-2.5">
                      {dbm.status === 'paid' ? (() => {
                        const linkedTx = findLinkedTx(dbm);
                        const isReconciled = Boolean(linkedTx && (linkedTx.status === 'reconciled' || linkedTx.status === 'cleared'));
                        return (
                          <div className="space-y-1">
                            {isReconciled ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-[#009540] border border-emerald-200 rounded-md font-semibold text-[11px]">
                                <ShieldCheck className="w-3 h-3" />
                                ตรง Statement แล้ว
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-md font-semibold text-[11px]">
                                <CheckCircle2 className="w-3 h-3" />
                                จ่ายแล้ว · รอชน Statement
                              </span>
                            )}
                            {dbm.pvNo && (
                              <div className="text-[11px] font-mono text-slate-600">
                                PV: {dbm.pvNo}
                              </div>
                            )}
                          </div>
                        );
                      })() : dbm.status === 'pending_review' ? (
                        <button
                          type="button"
                          onClick={() => setReviewingDisbursement(dbm)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-md font-semibold text-[11px] cursor-pointer transition-colors"
                          title="คลิกเพื่อตรวจสอบและลงนามอนุมัติ"
                        >
                          <ShieldCheck className="w-3 h-3 text-purple-600" />
                          รอตรวจสอบ (คลิกตรวจ)
                        </button>
                      ) : dbm.status === 'rejected' ? (
                        <button
                          type="button"
                          onClick={() => setReviewingDisbursement(dbm)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-md font-semibold text-[11px] cursor-pointer"
                          title={dbm.approverNotes || dbm.reviewerNotes || 'ถูกตีกลับ'}
                        >
                          <AlertCircle className="w-3 h-3" />
                          ถูกตีกลับ / แก้ไข
                        </button>
                      ) : dbm.status === 'cancelled' ? (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 text-slate-700 border border-slate-300 rounded-md font-semibold text-[11px]"
                          title={dbm.voidReason ? `เหตุผลยกเลิก: ${dbm.voidReason} (${dbm.voidedBy || '-'})` : 'ยกเลิกรายการแล้ว'}
                        >
                          <Ban className="w-3 h-3 text-rose-500" />
                          ยกเลิก (Void)
                        </span>
                      ) : (
                        <div className="space-y-1">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded-md font-semibold text-[11px]">
                            <Check className="w-3 h-3" />
                            อนุมัติแล้ว · รอจ่าย
                          </span>
                          {dbm.approvalMode === 'paper_signed' && (
                            <div className="text-[11px] text-indigo-700 font-medium">
                              เอกสารเซ็นสด: {formatSignerDisplay(dbm.approverName, dbm.approverIsActing, dbm.approverActualSigner) || '-'}
                            </div>
                          )}
                          {dbm.reviewerName && !dbm.approverName && (
                            <button
                              type="button"
                              onClick={() => setReviewingDisbursement(dbm)}
                              className="block text-[11px] text-purple-700 hover:underline cursor-pointer"
                            >
                              ตรวจโดย {formatSignerDisplay(dbm.reviewerName, dbm.reviewerIsActing, dbm.reviewerActualSigner)}
                            </button>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Transfer Details / Drive Link */}
                    <td className="py-2.5 px-2.5 max-w-[200px]">
                      {dbm.status === 'paid' ? (
                        <div className="space-y-0.5 text-[11px]">
                          <div className="font-mono font-bold text-emerald-900">
                            จ่าย {formatMoney(dbm.transferAmount || dbm.totalAmount)}
                          </div>
                          <div className="text-[11px] text-slate-600">
                            วันที่: {dbm.paymentDate || '-'}
                          </div>
                          {dbm.documentLink ? (
                            <a
                              href={dbm.documentLink}
                              target="_blank"
                              rel="noreferrer"
                              className="text-blue-700 hover:underline text-[11px] flex items-center gap-1 font-medium mt-0.5"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>สลิปแนบ</span>
                            </a>
                          ) : dbm.paymentSlipUrl ? (
                            <span className="text-[11px] text-emerald-700">แนบสลิปแล้ว</span>
                          ) : (
                            <span className="text-[11px] text-slate-500">ยังไม่มีไฟล์แนบ</span>
                          )}
                        </div>
                      ) : dbm.status === 'cancelled' ? (
                        <div className="text-[11px] text-rose-600 truncate" title={dbm.voidReason || 'ยกเลิกรายการ'}>
                          Void: {dbm.voidReason || '-'}
                        </div>
                      ) : dbm.status === 'rejected' ? (
                        <span className="text-[11px] text-red-600 italic">
                          กรุณาแก้ไขและส่งตรวจใหม่
                        </span>
                      ) : dbm.status === 'pending_review' ? (
                        <span className="text-[11px] text-slate-500 italic">
                          รออนุมัติก่อนโอนจ่าย
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenTransferModal(dbm)}
                          className="px-2.5 py-1 bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Wallet className="w-3 h-3" />
                          <span>โอนจ่าย &amp; บันทึกจ่าย</span>
                        </button>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-2.5 px-3 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => onViewDisbursement(dbm)}
                          className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                          title="ดูและพิมพ์ใบขอตั้งเบิกค่าใช้จ่าย (DBM)"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>

                        {dbm.status === 'approved' || dbm.status === 'paid' || dbm.status === 'cancelled' ? (
                          <>
                            <span
                              className="p-1.5 text-slate-500 inline-flex items-center"
                              title="เอกสารที่อนุมัติ/จ่ายแล้วถูกล็อกห้ามแก้ไขหรือลบตามกฎหมายบัญชี"
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </span>
                            {canVoid && onVoidDisbursement && (dbm.status === 'approved' || dbm.status === 'paid') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setVoidTargetDbm(dbm);
                                  setVoidReason('');
                                }}
                                className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                title="ยกเลิกเอกสาร / กลับรายการบัญชี (Void / Reversal)"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onEditDisbursement(dbm)}
                              className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                              title="แก้ไขใบตั้งเบิก"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              disabled={deletingId === dbm.id}
                              onClick={() => setConfirmDeleteDbm(dbm)}
                              className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                              title="ลบรายการ (เฉพาะเอกสารที่ยังไม่อนุมัติ)"
                            >
                              {deletingId === dbm.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                            </button>
                          </>
                        )}
                      </div>
                    </td>

                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500 font-medium">
                    ไม่พบรายการใบตั้งเบิกตามเงื่อนไขที่ค้นหา
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span className="font-mono tabular-nums text-slate-500">
              หน้า {currentPage} / {totalPages}
            </span>
            <div className="flex items-center gap-1">
              <button
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(p => p - 1)}
                className="p-1.5 border border-slate-200 rounded-lg disabled:opacity-30 hover:bg-slate-50 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage(p => p + 1)}
                className="p-1.5 border border-slate-200 rounded-lg disabled:opacity-30 hover:bg-slate-50 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

      </div>

      {/* Review & Approval Modal */}
      <ReviewApprovalModal
        isOpen={!!reviewingDisbursement}
        disbursement={reviewingDisbursement}
        onClose={() => setReviewingDisbursement(null)}
        onApprove={(id, data) => {
          onApproveDisbursement(id, data);
          setReviewingDisbursement(null);
        }}
      />

      {/* In-App Delete Confirmation Modal */}
      {confirmDeleteDbm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dbm-delete-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden motion-safe:animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-3.5 bg-rose-50 border-b border-rose-200 flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <h3 id="dbm-delete-modal-title" className="text-sm font-bold text-rose-900">ยืนยันการลบใบขอตั้งเบิกค่าใช้จ่าย (DBM)</h3>
            </div>
            <div className="p-5 space-y-2 text-xs text-slate-700 leading-relaxed">
              <p>
                ต้องการย้ายใบขอตั้งเบิก <strong className="font-mono text-slate-900">{confirmDeleteDbm.dbmNo}</strong>{' '}
                ({confirmDeleteDbm.payeeName}) ยอดเงิน{' '}
                <strong className="font-mono">{formatMoney(confirmDeleteDbm.totalAmount)} บาท</strong> ไปยังถังขยะใช่หรือไม่?
              </p>
              {confirmDeleteDbm.status === 'paid' && (
                <p className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-medium">
                  หมายเหตุ: รายการบัญชี (GL/PV) และค่าธรรมเนียมโอนที่ผูกกับใบเบิกนี้จะถูกย้ายลงถังขยะพร้อมกันแบบ Atomic (สามารถกู้คืนได้ในเมนูถังขยะ)
                </p>
              )}
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setConfirmDeleteDbm(null)}
                className="min-h-[36px] px-3.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={async () => {
                  const target = confirmDeleteDbm;
                  setDeletingId(target.id);
                  try {
                    await onDeleteDisbursement(target.id);
                    setConfirmDeleteDbm(null);
                  } finally {
                    setDeletingId(null);
                  }
                }}
                className="min-h-[36px] px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                {deletingId && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>ย้ายไปถังขยะ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Audited Void / Reversal Modal */}
      {voidTargetDbm && onVoidDisbursement && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dbm-void-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden motion-safe:animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-3.5 bg-rose-50 border-b border-rose-200 flex items-center gap-2.5">
              <Ban className="w-4 h-4 text-rose-600 shrink-0" />
              <h3 id="dbm-void-modal-title" className="text-sm font-bold text-rose-900">ยกเลิกเอกสาร / กลับรายการบัญชี (Void / Reversal)</h3>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-700 leading-relaxed">
              <p>
                เอกสาร <strong className="font-mono text-slate-900">{voidTargetDbm.dbmNo}</strong>{' '}
                {voidTargetDbm.pvNo ? `(PV: ${voidTargetDbm.pvNo})` : ''} ยอดเงิน{' '}
                <strong className="font-mono">{formatMoney(voidTargetDbm.totalAmount)} บาท</strong>
              </p>
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                ระบบจะคงประวัติเอกสารเดิมไว้ในฐานข้อมูลและสร้างรายการกลับบัญชี (Reversal GL) ให้อัตโนมัติหากมีการจ่ายเงินแล้ว เพื่อความถูกต้องตาม พ.ร.บ. การบัญชี
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  ระบุเหตุผลการยกเลิก / กลับรายการ <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="เช่น จ่ายซ้ำซ้อน / ผู้รับเหมาขอยกเลิกใบวางบิล / เปลี่ยนแปลงเลขที่บัญชี..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-rose-500"
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={voidSubmitting}
                onClick={() => setVoidTargetDbm(null)}
                className="min-h-[36px] px-3.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                ปิด
              </button>
              <button
                type="button"
                disabled={voidSubmitting || !voidReason.trim()}
                onClick={async () => {
                  const target = voidTargetDbm;
                  setVoidSubmitting(true);
                  try {
                    await onVoidDisbursement(target.id, voidReason.trim());
                    setVoidTargetDbm(null);
                    setVoidReason('');
                  } finally {
                    setVoidSubmitting(false);
                  }
                }}
                className="min-h-[36px] px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                {voidSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>ยืนยันยกเลิกและกลับรายการ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <DisbursementCSVExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        allDisbursements={disbursements}
        filteredDisbursements={filteredDisbursements}
        title="ส่งออกข้อมูลใบขอตั้งเบิกค่าใช้จ่าย (DBM) เป็นไฟล์ CSV"
        defaultDateField="entryDate"
        onExport={handleExportCSV}
      />

    </div>
  );
}
