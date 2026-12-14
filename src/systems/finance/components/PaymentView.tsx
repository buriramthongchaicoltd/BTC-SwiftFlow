import { useState, useMemo } from 'react';
import { Disbursement, Transaction, ViewTab, UserRole } from '../types';
import { compareDisbursementsDesc, formatDisbursementItemsSummary, getDisbursementItemDescriptions, matchesCompanyFilter } from '../utils/accounting';
import { findMasterCompany, resolveCompanyThemeForValue, useMasterData } from '../services/masterDataService';
import { formatThaiDateDisplay } from '../services/btcFlowWorkspaceService';
import { 
  CreditCard, Banknote, Search, Filter, CheckCircle2, 
  Clock, ShieldCheck, Printer, ExternalLink, Download, 
  Building2, Wallet, ChevronDown, ChevronLeft, ChevronRight, FileText,
  TrendingDown, ArrowRight, Eye, RefreshCw, Award, Image,
  Sparkles, Check, BookOpen, Layers, CheckCheck, Calendar, FileCheck2,
  ArrowDownLeft, ArrowUpRight, ArrowLeftRight, WalletCards
} from 'lucide-react';
import { RecordPaymentModal } from './RecordPaymentModal';
import { PaymentVoucherModal } from './PaymentVoucherModal';
import { DailyTransferReportModal } from './DailyTransferReportModal';
import { PaperApprovalModal, PaperApprovalSubmission } from './PaperApprovalModal';
import { DisbursementCSVExportModal } from './DisbursementCSVExportModal';
import { csvCell, getNormalizedDisbursementItems } from '../utils/disbursementExport';
import { formatSignerDisplay } from '../utils/paymentUtils';

interface PaymentViewProps {
  disbursements: Disbursement[];
  transactions?: Transaction[];
  onConfirmPayment: (
    id: string,
    paymentData: {
      payerAccount: string;
      chequeNo: string;
      paymentDate: string;
      transferAmount: number;
      fee: number;
      paymentMethod: string;
      documentLink: string;
      paymentSlipUrl?: string;
      paymentSlipName?: string;
      financeRecordedBy: string;
      financeSignature?: string;
      pvNo: string;
      paidAt: string;
      auditCertificateId: string;
      status: 'paid';
      payeeTaxId?: string;
      payeeAddress?: string;
      payeeBranch?: string;
      payeeEntityType?: 'individual' | 'juristic';
      taxInvoiceType?: Disbursement['taxInvoiceType'];
      taxInvoiceNo?: string;
      taxInvoiceDate?: string;
      whtFormType?: Disbursement['whtFormType'];
      whtIncomeType?: string;
      whtBookNo?: string;
      whtCertNo?: string;
    }
  ) => void;
  onSyncToLedger: (paidList: Disbursement[]) => void;
  onRecordPaperApproval?: (id: string, data: PaperApprovalSubmission) => Promise<void> | void;
  onOpenNewTx?: (type?: 'expense' | 'income' | 'transfer', initialCompany?: string) => void;
  accountsList: string[];
  userRole?: UserRole;
  onNavigateTab?: (tab: ViewTab) => void;
  onViewTransactionInLedger?: (searchDoc: string) => void;
}

export function PaymentView({
  disbursements,
  transactions = [],
  onConfirmPayment,
  onSyncToLedger,
  onRecordPaperApproval,
  onOpenNewTx,
  accountsList,
  userRole = 'executive',
  onNavigateTab,
  onViewTransactionInLedger
}: PaymentViewProps) {
  const isExecutive = userRole === 'admin' || userRole === 'manager' || userRole === 'executive';
  const [selectedTab, setSelectedTab] = useState<'pending_review' | 'approved' | 'paid' | 'all'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCompany, setSelectedCompany] = useState('ALL');
  const [selectedProject, setSelectedProject] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Selected disbursement for payment modal (Steps 2-3)
  const [payingDisbursement, setPayingDisbursement] = useState<Disbursement | null>(null);
  // Selected disbursement for wet-ink paper approval modal
  const [paperApprovingDisbursement, setPaperApprovingDisbursement] = useState<Disbursement | null>(null);
  // Selected disbursement for Payment Voucher & Certificate (Step 4 preview/print)
  const [pvDisbursement, setPvDisbursement] = useState<Disbursement | null>(null);
  const [isDailyReportOpen, setIsDailyReportOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  const masterData = useMasterData();

  // Extract unique companies & projects (Master Data + existing records)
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

  // Statistics
  const stats = useMemo(() => {
    let pendingReviewAmount = 0;
    let pendingReviewCount = 0;
    let readyToPayAmount = 0;
    let readyToPayCount = 0;
    let paidAmount = 0;
    let paidCount = 0;
    let totalTaxDeducted = 0;

    disbursements.forEach(d => {
      if (d.status === 'cancelled' || d.status === 'rejected') return;
      if (d.status === 'pending_review') {
        pendingReviewAmount += d.totalAmount || 0;
        pendingReviewCount++;
      } else if (d.status === 'approved' || d.status === 'pending') {
        readyToPayAmount += d.totalAmount;
        readyToPayCount++;
      } else if (d.status === 'paid') {
        paidAmount += (d.transferAmount || d.totalAmount);
        paidCount++;
        
        if (d.taxDeductionTotalAmount && d.taxDeductionTotalAmount > 0) {
          totalTaxDeducted += d.taxDeductionTotalAmount;
        } else {
          d.items?.forEach(item => {
            if (item.description.includes('ภาษี') && item.amount < 0) {
              totalTaxDeducted += Math.abs(item.amount);
            }
          });
        }
      }
    });

    return {
      pendingReviewAmount,
      pendingReviewCount,
      readyToPayAmount,
      readyToPayCount,
      paidAmount,
      paidCount,
      totalTaxDeducted,
      totalCount: disbursements.length
    };
  }, [disbursements]);

  // Filter list (sorted from newest to oldest)
  const filteredList = useMemo(() => {
    return disbursements.filter(d => {
      // Tab filter
      let matchTab = true;
      if (selectedTab === 'pending_review') {
        matchTab = d.status === 'pending_review';
      } else if (selectedTab === 'approved') {
        matchTab = d.status === 'approved' || d.status === 'pending';
      } else if (selectedTab === 'paid') {
        matchTab = d.status === 'paid';
      }

      // Search filter
      const matchSearch = searchTerm === '' || 
        d.dbmNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (d.pvNo && d.pvNo.toLowerCase().includes(searchTerm.toLowerCase())) ||
        d.refDocNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
        d.payeeName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        d.project.toLowerCase().includes(searchTerm.toLowerCase()) ||
        d.expenseType.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (d.items && d.items.some(it => (it.description || '').toLowerCase().includes(searchTerm.toLowerCase()))) ||
        (d.remarks && d.remarks.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (d.chequeNo && d.chequeNo.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (d.payeeBankAccount && d.payeeBankAccount.includes(searchTerm));

      const matchCompany = selectedCompany === 'ALL' || matchesCompanyFilter(d.company, selectedCompany);
      const matchProject = selectedProject === 'ALL' || d.project === selectedProject;

      return matchTab && matchSearch && matchCompany && matchProject;
    }).sort(compareDisbursementsDesc);
  }, [disbursements, selectedTab, searchTerm, selectedCompany, selectedProject]);

  const totalPages = Math.ceil(filteredList.length / itemsPerPage) || 1;
  const paginatedList = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredList.slice(start, start + itemsPerPage);
  }, [filteredList, currentPage]);

  const formatMoney = (amount?: number) => {
    if (amount === undefined || amount === null || isNaN(amount)) return '0.00';
    return amount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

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
      if (st === 'paid') return 'ชำระเงินแล้ว';
      if (st === 'pending_review') return 'รออนุมัติ / รอเซ็นสด';
      if (st === 'rejected') return 'ถูกตีกลับ';
      if (st === 'cancelled') return 'ยกเลิก (Void)';
      return 'ผ่านการอนุมัติ (รอจ่าย)';
    };

    const buildMetadataCells = (d: Disbursement) => [
      csvCell(d.pvNo || ''),
      csvCell(d.dbmNo),
      csvCell(d.refDocNo || ''),
      csvCell(d.company || ''),
      csvCell(d.project || ''),
      csvCell(d.payeeName || ''),
      csvCell(d.payeeBankAccount || ''),
      csvCell(formatThaiDateDisplay(d.entryDate, ''))
    ];

    const buildPaymentSummaryCells = (d: Disbursement, includeDocNumericTotals = true) => [
      includeDocNumericTotals ? csvCell(d.totalAmount || 0) : csvCell(''),
      csvCell(getStatusThai(d.status)),
      csvCell(formatThaiDateDisplay(d.paymentDate, '')),
      csvCell(d.paymentMethod || ''),
      csvCell(d.payerAccount || ''),
      csvCell(d.chequeNo || ''),
      includeDocNumericTotals ? csvCell(d.transferAmount || d.totalAmount || 0) : csvCell(''),
      includeDocNumericTotals ? csvCell(d.fee || 0) : csvCell(''),
      csvCell(d.financeRecordedBy || ''),
      csvCell(formatSignerDisplay(d.reviewerName, d.reviewerIsActing, d.reviewerActualSigner)),
      csvCell(formatSignerDisplay(d.approverName, d.approverIsActing, d.approverActualSigner)),
      csvCell(d.auditCertificateId || '')
    ];

    const metadataHeaders = [
      'เลขที่ PV', 'เลขที่ DBM', 'เอกสารอ้างอิง', 'บริษัท', 'โครงการ', 'ผู้รับเงิน', 'บัญชีผู้รับ', 'วันที่ตั้งเบิก'
    ];

    const summaryHeaders = [
      'ยอดเงินสุทธิ', 'สถานะ', 'วันที่จ่ายจริง', 'รูปแบบการชำระ', 'บัญชีที่ตัดจ่าย', 'เลขที่เช็ค/Ref',
      'ยอดเงินโอนจริง', 'ค่าธรรมเนียม', 'ผู้จ่ายเงิน', 'ผู้ตรวจสอบ', 'ผู้อนุมัติ', 'รหัสใบรับรองดิจิทัล'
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
          ...buildPaymentSummaryCells(d, true)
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
            ...buildPaymentSummaryCells(d, idx === 0)
          ]);
        });
      });
    }

    const modeTag = format === 'wide' ? 'Wide' : 'Itemized';
    const csvContent = '\uFEFF' + [headers.map(csvCell).join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `BTC_Payments_${modeTag}${rangeTag}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (isDailyReportOpen) {
    return (
      <DailyTransferReportModal
        layoutMode="inline"
        isOpen={true}
        onClose={() => setIsDailyReportOpen(false)}
        disbursements={disbursements}
        initialCompany={selectedCompany}
      />
    );
  }

  return (
    <>
      <div className={pvDisbursement ? 'space-y-3 print:hidden' : 'space-y-3'}>
      {/* Compact Unified Control Card: Status Tabs, Quick Actions, Search & Filters */}
      <div className="bg-white rounded-xl border border-slate-200/90 divide-y divide-slate-100">
        {/* Row 1: Single Unified Status Filter Tabs & Primary Actions */}
        <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => { setSelectedTab('all'); setCurrentPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedTab === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
              }`}
            >
              ทั้งหมด
            </button>

            <button
              type="button"
              onClick={() => { setSelectedTab('pending_review'); setCurrentPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedTab === 'pending_review'
                  ? 'bg-purple-700 text-white'
                  : 'bg-purple-50 text-purple-800 hover:bg-purple-100'
              }`}
            >
              รออนุมัติ / รอเซ็นสด
            </button>

            <button
              type="button"
              onClick={() => { setSelectedTab('approved'); setCurrentPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedTab === 'approved'
                  ? 'bg-[#005aa9] text-white'
                  : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              อนุมัติรอจ่าย
            </button>

            <button
              type="button"
              onClick={() => { setSelectedTab('paid'); setCurrentPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedTab === 'paid'
                  ? 'bg-[#009540] text-white'
                  : 'bg-emerald-50 text-[#009540] hover:bg-emerald-100'
              }`}
            >
              บันทึกจ่ายแล้ว
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap text-xs">
            {onOpenNewTx && userRole !== 'staff' && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenNewTx('expense', selectedCompany !== 'ALL' ? selectedCompany : undefined)}
                  className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-semibold text-xs inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="บันทึกรายจ่ายนอกเหนือจากใบขอตั้งเบิกเข้าสมุดรายรับ-รายจ่าย (GL) ทันที"
                >
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                  <span>รายจ่ายนอก DBM</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenNewTx('income', selectedCompany !== 'ALL' ? selectedCompany : undefined)}
                  className="px-2.5 py-1.5 bg-[#009540] hover:bg-emerald-700 text-white rounded-lg font-semibold text-xs inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="บันทึกรายรับ (เช่น รับค่างวด, ดอกเบี้ย, คืนเงิน) เข้าสมุดรายรับ-รายจ่าย (GL) ทันที"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>บันทึกรายรับ</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenNewTx('transfer', selectedCompany !== 'ALL' ? selectedCompany : undefined)}
                  className="px-2.5 py-1.5 bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg font-semibold text-xs inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="โอนเงินระหว่างบัญชีภายในบริษัท (TR)"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>โอนระหว่างบัญชี</span>
                </button>
              </>
            )}

            {isExecutive && onNavigateTab && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigateTab('transactions')}
                  className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg font-medium text-xs inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="เปิดดูสมุดรายรับ-รายจ่ายและบัญชีแยกประเภท (GL)"
                >
                  <BookOpen className="w-3.5 h-3.5 text-slate-500" />
                  <span>สมุดบัญชี GL</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('accounts')}
                  className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg font-medium text-xs inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="เปิดหน้าบัญชีธนาคาร & ชนสเตทเมนต์ทันที"
                >
                  <WalletCards className="w-3.5 h-3.5 text-[#009540]" />
                  <span>ชนสเตทเมนต์</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setIsExportModalOpen(true)}
              className="px-2.5 py-1.5 text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="เลือกช่วงวันที่และรูปแบบไฟล์ส่งออก CSV"
            >
              <Download className="w-3.5 h-3.5" />
              <span>ส่งออก CSV</span>
            </button>

            <button
              type="button"
              onClick={() => setIsDailyReportOpen(true)}
              className="px-3 py-1.5 bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="ดูและพิมพ์รายงานสรุปการโอนเงินประจำวัน"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>รายงานโอนประจำวัน</span>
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
                aria-label="กรองตามโครงการก่อสร้าง"
                value={selectedProject}
                onChange={(e) => { setSelectedProject(e.target.value); setCurrentPage(1); }}
                className="appearance-none bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-8 py-1.5 text-slate-700 font-medium max-w-[210px] truncate cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
              >
                <option value="ALL">ทุกโครงการก่อสร้าง</option>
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
              aria-label="ค้นหารายการจ่ายเงิน"
              placeholder="ค้นหาเลขที่ใบสำคัญจ่าย (PV), ใบขอตั้งเบิก (DBM), ผู้รับเงิน, บัญชี หรือโครงการ..."
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] focus:bg-white transition-all text-slate-800 placeholder:text-slate-500"
            />
          </div>
        </div>
      </div>

      {/* Main Payment Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-bold text-[11px]">
                <th className="py-2.5 px-3">PV (บัญชี) / DBM</th>
                <th className="py-2.5 px-2.5">บริษัท & โครงการ</th>
                <th className="py-2.5 px-2.5">ผู้รับเงิน</th>
                <th className="py-2.5 px-2.5">รายการค่าใช้จ่าย</th>
                <th className="py-2.5 px-2.5 text-right">ยอดสุทธิที่ต้องจ่าย</th>
                <th className="py-2.5 px-2.5">สถานะเอกสาร</th>
                <th className="py-2.5 px-2.5">ข้อมูลการจ่ายจริง</th>
                <th className="py-2.5 px-3 text-center">การดำเนินการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedList.length > 0 ? (
                paginatedList.map((item) => {
                  const isPaid = item.status === 'paid';
                  const isApproved = item.status === 'approved' || item.status === 'pending';

                  // Cross-reference with General Ledger transaction (strict ID / PV / DBM match without refDocNo collision)
                  const linkedTx = transactions.find(t => 
                    !t.reversedFromId &&
                    t.id !== `tx_fee_${item.id}` &&
                    ((t.disbursementId && t.disbursementId === item.id) ||
                      (t.pvNo && item.pvNo && t.pvNo === item.pvNo) ||
                      (t.docNo && t.docNo !== '-' && ((item.pvNo && t.docNo === item.pvNo) || (item.dbmNo && t.docNo === item.dbmNo))) ||
                      (t.description && ((item.dbmNo && t.description.includes(item.dbmNo)) || (item.pvNo && t.description.includes(item.pvNo)))))
                  );

                  return (
                    <tr key={item.id} className="hover:bg-blue-50/40 transition-colors">
                      
                      {/* Express PV & DBM Numbers */}
                      <td className="py-2.5 px-3">
                        {item.pvNo ? (
                          <button
                            type="button"
                            onClick={() => setPvDisbursement(item)}
                            className="font-mono font-bold text-blue-700 hover:text-blue-900 hover:underline cursor-pointer block text-xs"
                          >
                            {item.pvNo}
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-500 italic">ยังไม่ระบุเลข PV</span>
                        )}
                        <div className="text-[11px] text-slate-600 font-mono mt-0.5">
                          DBM: <strong>{item.dbmNo}</strong> {item.refDocNo && `(${item.refDocNo})`}
                        </div>
                      </td>

                      {/* Company & Project */}
                      <td className="py-2.5 px-2.5 max-w-[200px]">
                        {(() => {
                          const compInfo = findMasterCompany(item.company);
                          const compTheme = resolveCompanyThemeForValue(item.company);
                          return (
                            <span
                              className={`px-2 py-0.5 font-mono font-bold text-[11px] rounded inline-block ${compTheme.badgeClass}`}
                              title={compInfo.name}
                            >
                              {compInfo.code || item.company || '-'}
                            </span>
                          );
                        })()}
                        <div className="font-bold text-slate-800 truncate mt-0.5" title={item.project}>
                          {item.project}
                        </div>
                      </td>

                      {/* Payee (Who) & Bank */}
                      <td className="py-2.5 px-2.5 min-w-[155px] max-w-[210px] whitespace-normal">
                        <div className="font-bold text-slate-900 leading-snug" title={item.payeeName}>
                          {item.payeeName}
                        </div>
                        {item.payeeBankAccount && (
                          <div className="text-[11px] text-slate-600 font-mono flex items-center gap-1 mt-0.5" title={item.payeeBankAccount}>
                            <CreditCard className="w-3 h-3 text-slate-500 shrink-0" />
                            <span className="truncate">{item.payeeBankAccount}</span>
                          </div>
                        )}
                      </td>

                      {/* Expense Description (What) */}
                      <td className="py-2.5 px-2.5 min-w-[180px] max-w-[250px] whitespace-normal">
                        {(() => {
                          const allItems = getDisbursementItemDescriptions(item);
                          const itemSummary = formatDisbursementItemsSummary(item, 2);
                          const hasDistinctItems =
                            allItems.length > 0 &&
                            itemSummary !== (item.expenseType || '').trim();
                          return (
                            <div className="space-y-0.5" title={allItems.join('\n')}>
                              <div className="text-xs font-semibold text-slate-800 leading-snug line-clamp-2">
                                {itemSummary}
                              </div>
                              {hasDistinctItems && item.expenseType && (
                                <div className="text-[11px] text-slate-500 truncate">
                                  หมวด: {item.expenseType}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Net Amount */}
                      <td className="py-2.5 px-2.5 text-right">
                        <div className="font-mono font-bold text-slate-900 text-sm tabular-nums">
                          {formatMoney(item.transferAmount || item.totalAmount)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.items?.length || 1} รายการ
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-2.5 px-2.5">
                        {isPaid ? (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-[#009540] border border-emerald-300 rounded-md font-bold text-[11px]">
                              <CheckCircle2 className="w-3 h-3" />
                              PAID (จ่ายแล้ว)
                            </span>
                            <div>
                              {linkedTx ? (
                                linkedTx.status === 'reconciled' || linkedTx.status === 'cleared' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-semibold" title={`ผู้บริหารกระทบยอดตรง Statement ธนาคารแล้ว (ผู้ตรวจ: ${linkedTx.reconciledBy || 'ผู้บริหาร'})`}>
                                    <ShieldCheck className="w-3 h-3 text-emerald-600" />
                                    ตรง Statement แล้ว
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 text-[11px] font-semibold" title="ส่งยอดเข้าสมุดบัญชีผู้บริหารแล้ว รอกระทบยอดกับ Statement ธนาคาร">
                                    <BookOpen className="w-3 h-3 text-blue-600" />
                                    รอผู้บริหารชน Statement
                                  </span>
                                )
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold" title="ยังไม่มีรายการคู่ในสมุดบัญชี">
                                  <Clock className="w-3 h-3 text-slate-500" />
                                  รอส่งยอดเข้า GL
                                </span>
                              )}
                            </div>
                          </div>
                        ) : isApproved ? (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-300 rounded-md font-semibold text-[11px]">
                              <Clock className="w-3 h-3 text-amber-600" />
                              อนุมัติแล้ว · รอโอนจ่าย &amp; บันทึกจ่าย
                            </span>
                            {item.approvalMode === 'paper_signed' && (
                              <div className="flex items-center gap-1 text-[11px] text-indigo-700 font-semibold">
                                <span>เอกสารเซ็นสด: {formatSignerDisplay(item.approverName, item.approverIsActing, item.approverActualSigner) || '-'}</span>
                                {item.paperSignedEvidenceUrl && (
                                  <a
                                    href={item.paperSignedEvidenceUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[#005aa9] hover:underline inline-flex items-center gap-0.5"
                                    title={`ดูหลักฐานเอกสารเซ็นสด (${item.paperSignedEvidenceName || 'ไฟล์แนบ'})`}
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            )}
                          </div>
                        ) : item.status === 'cancelled' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 text-slate-700 border border-slate-300 rounded-md font-semibold text-[11px]">
                            ยกเลิก (Void)
                          </span>
                        ) : item.status === 'rejected' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-md font-semibold text-[11px]">
                            ถูกตีกลับ
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-purple-50 text-purple-800 border border-purple-200 rounded-md font-semibold text-[11px]">
                            {item.status === 'pending_review' ? 'รออนุมัติ / รอเซ็นสด' : item.status}
                          </span>
                        )}
                        {!isPaid && item.status !== 'cancelled' && (item.originalDueDate || item.rescheduleReason) && (
                          <div
                            className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-semibold"
                            title={item.rescheduleReason || 'เลื่อนกำหนดจ่าย'}
                          >
                            <span>เลื่อนจ่าย: {formatThaiDateDisplay(item.dueDate, '-')}</span>
                          </div>
                        )}
                      </td>

                      {/* Real Payment Details */}
                      <td className="py-2.5 px-2.5 max-w-[200px]">
                        {isPaid ? (
                          <div className="space-y-0.5 text-[11px]">
                            <div className="font-bold text-slate-800 flex items-center gap-1">
                              <span>วันที่โอน: {formatThaiDateDisplay(item.paymentDate, '-')}</span>
                            </div>
                            <div className="text-[11px] text-slate-600 truncate font-mono">
                              {item.payerAccount || '-'}
                            </div>
                            {item.chequeNo && (
                              <div className="text-[11px] text-blue-700 font-mono">
                                Ref: {item.chequeNo}
                              </div>
                            )}
                            {item.financeRecordedBy && (
                              <div className="text-[11px] text-emerald-700 font-medium truncate" title={`ผู้บันทึกจ่ายเงิน: ${item.financeRecordedBy}`}>
                                ผู้จ่ายเงิน: <span className="font-bold text-emerald-900">{item.financeRecordedBy}</span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-500 italic">
                            รอดำเนินการชำระเงิน
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-2.5 px-3 text-center">
                        {isPaid ? (
                          <div className="flex items-center justify-center gap-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setPvDisbursement(item)}
                              className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg font-semibold text-xs flex items-center gap-1 transition-colors cursor-pointer"
                              title="ดูสรุปผลการจ่ายเงินและแนบหลักฐาน"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>สรุปการจ่าย</span>
                            </button>

                            {isExecutive && onViewTransactionInLedger && (
                              <button
                                type="button"
                                onClick={() => onViewTransactionInLedger(item.pvNo || item.dbmNo)}
                                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold text-xs flex items-center gap-1 transition-colors cursor-pointer"
                                title="เปิดดูรายการนี้ในสมุดรายรับ-รายจ่าย (GL)"
                              >
                                <BookOpen className="w-3 h-3 text-slate-600" />
                                <span>ดูใน GL</span>
                              </button>
                            )}

                            {item.documentLink && (
                              <a
                                href={item.documentLink}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg"
                                title="เปิดดูสลิป Drive"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        ) : isApproved ? (
                          <button
                            type="button"
                            onClick={() => setPayingDisbursement(item)}
                            className="px-3 py-1.5 bg-[#009540] hover:bg-emerald-700 text-white rounded-lg font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer mx-auto"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>บันทึกจ่าย</span>
                          </button>
                        ) : item.status === 'pending_review' && onRecordPaperApproval ? (
                          <button
                            type="button"
                            onClick={() => setPaperApprovingDisbursement(item)}
                            className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                            title="บันทึกผลอนุมัติจากเอกสารเซ็นสดพร้อมแนบภาพหลักฐานเพื่อปลดล็อกไปขั้นตอนบันทึกจ่าย"
                          >
                            <FileCheck2 className="w-3.5 h-3.5" />
                            <span>บันทึกผลเซ็นสด</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-500">
                            {item.status === 'cancelled' ? 'ยกเลิกแล้ว' : item.status === 'rejected' ? 'รอแก้ไขใน DBM' : 'ยังไม่อนุมัติ'}
                          </span>
                        )}
                      </td>

                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500 font-medium space-y-2">
                    <div>ไม่พบรายการเอกสารในสถานะที่เลือก</div>
                    {selectedTab !== 'all' && disbursements.length > 0 && (
                      <button
                        type="button"
                        onClick={() => { setSelectedTab('all'); setCurrentPage(1); }}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        แสดงเอกสารทั้งหมด ({disbursements.length} รายการ)
                      </button>
                    )}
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

      </div>

      {/* Steps 2-3 Record Payment Modal */}
      <RecordPaymentModal
        isOpen={!!payingDisbursement}
        onClose={() => setPayingDisbursement(null)}
        disbursement={payingDisbursement}
        disbursements={disbursements}
        onConfirmPayment={(id, data) => {
          onConfirmPayment(id, data);
          setPayingDisbursement(null);
        }}
        accountsList={accountsList}
      />

      {/* Step 4 Payment Voucher (PV) & Digital Certificate Modal */}
      <PaymentVoucherModal
        isOpen={!!pvDisbursement}
        onClose={() => setPvDisbursement(null)}
        disbursement={pvDisbursement}
      />

      {/* Record Wet-Ink Paper-Signed Approval Modal */}
      <PaperApprovalModal
        isOpen={!!paperApprovingDisbursement}
        onClose={() => setPaperApprovingDisbursement(null)}
        disbursement={paperApprovingDisbursement}
        onConfirmPaperApproval={async (id, data) => {
          if (onRecordPaperApproval) {
            await onRecordPaperApproval(id, data);
          }
          setPaperApprovingDisbursement(null);
          if (selectedTab === 'pending_review') {
            setSelectedTab('approved');
            setCurrentPage(1);
          }
        }}
      />
      <DisbursementCSVExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        allDisbursements={disbursements}
        filteredDisbursements={filteredList}
        title="ส่งออกรายงานใบสำคัญจ่าย (PV) เข้าโปรแกรมบัญชี เป็นไฟล์ CSV"
        subtitle="รองรับ Express และโปรแกรมบัญชีอื่น · เลือกช่วงวันที่จ่ายเงินและรูปแบบคอลัมน์ที่ต้องการส่งออก"
        defaultDateField="paymentDate"
        showTodayPreset={true}
        onExport={handleExportCSV}
      />
    </>
  );
}
