import { useState, useMemo, useEffect } from 'react';
import { Transaction, Disbursement, UserRole } from '../types';
import { formatCurrency, compareTransactionsDesc, computePerAccountRunningBalanceMap, matchesCompanyFilter, isTransferTransaction } from '../utils/accounting';
import {
  findMasterCompany,
  getBankAccountsForCompany,
  resolveBankAccountLabel,
  resolveCompanyThemeForValue,
  useMasterData
} from '../services/masterDataService';
import { normalizeGoogleDriveImageUrl, toDriveViewerUrl } from '../utils/imageUtils';
import { getActiveUserName, useActiveUser } from '../services/userService';
import { 
  Search, 
  Filter, 
  PlusCircle, 
  Trash2, 
  Edit3, 
  RotateCcw,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Eye,
  FileText,
  ExternalLink,
  CheckSquare,
  Square,
  Sparkles,
  ArrowRight,
  AlertCircle,
  X,
  CreditCard,
  Building2,
  Printer,
  ChevronDown,
  ChevronRight,
  UserCheck,
  Hash,
  Layers,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  Check,
  Lock,
  AlertTriangle,
  Loader2,
  Ban,
  Download
} from 'lucide-react';
import { PaymentVoucherModal } from './PaymentVoucherModal';
import { ReceiptVoucherModal } from './ReceiptVoucherModal';

interface TransactionsViewProps {
  transactions: Transaction[];
  disbursements?: Disbursement[];
  userRole?: UserRole;
  onOpenNewTx: (type?: 'expense' | 'income' | 'transfer', initialCompany?: string) => void;
  onEditTx: (tx: Transaction) => void;
  onDeleteTx: (id: string) => Promise<void> | void;
  onVoidTx?: (id: string, reason: string) => Promise<void> | void;
  onReconcileTx?: (id: string, isReconciled: boolean, auditorName?: string, notes?: string) => void;
  onBatchReconcile?: (ids: string[], auditorName?: string) => void;
  onViewPV?: (dbm: Disbursement) => void;
  onExportCSV?: (customTransactions?: Transaction[], filenameSuffix?: string) => void;
  initialProjectFilter?: string;
  initialSearch?: string;
  currentUserName?: string;
}

export function TransactionsView({
  transactions,
  disbursements = [],
  userRole = 'executive',
  onOpenNewTx,
  onEditTx,
  onDeleteTx,
  onVoidTx,
  onReconcileTx,
  onBatchReconcile,
  onViewPV,
  onExportCSV,
  initialProjectFilter = 'all',
  initialSearch = '',
  currentUserName
}: TransactionsViewProps) {
  const isPrivileged = userRole === 'admin' || userRole === 'manager' || userRole === 'executive';
  const [search, setSearch] = useState(initialSearch);

  // Sync initialSearch if prop changes
  useEffect(() => {
    if (initialSearch) {
      setSearch(initialSearch);
    }
  }, [initialSearch]);
  const [selectedCompany, setSelectedCompany] = useState('all');
  const [selectedProject, setSelectedProject] = useState(initialProjectFilter);
  const [selectedAccount, setSelectedAccount] = useState('all');
  const [selectedType, setSelectedType] = useState<'all' | 'income' | 'expense' | 'transfer'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'reconciled' | 'pv_only'>('all');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'>('date_desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Selected transactions for batch reconciliation
  const [selectedTxIds, setSelectedTxIds] = useState<string[]>([]);
  
  // Inspection / Reconciliation Modal State
  const { activeUserName } = useActiveUser();
  const lockedAuditorName = (currentUserName || activeUserName || getActiveUserName() || '').trim();
  const [inspectingTx, setInspectingTx] = useState<Transaction | null>(null);
  const [auditNotes, setAuditNotes] = useState('');
  const [reconcileError, setReconcileError] = useState<string | null>(null);
  const [pvModalDbm, setPvModalDbm] = useState<Disbursement | null>(null);
  const [rvModalTx, setRvModalTx] = useState<Transaction | null>(null);
  const [confirmDeleteTx, setConfirmDeleteTx] = useState<Transaction | null>(null);
  const [voidTargetTx, setVoidTargetTx] = useState<Transaction | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidSubmitting, setVoidSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const reversedTxIds = useMemo(() => {
    const s = new Set<string>();
    transactions.forEach(t => {
      if (t.reversedFromId) s.add(t.reversedFromId);
    });
    return s;
  }, [transactions]);

  useEffect(() => {
    if (!inspectingTx && !confirmDeleteTx && !voidTargetTx) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pvModalDbm || rvModalTx) return;
      if (voidTargetTx) {
        if (!voidSubmitting) setVoidTargetTx(null);
      } else if (confirmDeleteTx) {
        if (!deletingId) setConfirmDeleteTx(null);
      } else if (inspectingTx) {
        setInspectingTx(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectingTx, confirmDeleteTx, voidTargetTx, pvModalDbm, rvModalTx, voidSubmitting, deletingId]);

  const masterData = useMasterData();
  const runningBalanceMap = useMemo(() => computePerAccountRunningBalanceMap(transactions), [transactions]);

  // Extract unique companies normalized via Master Data
  const companies = useMemo(() => {
    const map = new Map<string, string>();
    masterData.companies
      .filter(c => c.isActive !== false)
      .forEach(c => {
        map.set(c.code.trim().toUpperCase(), `[${c.code}] ${c.name}`);
      });
    transactions.forEach(t => {
      if (t.company) {
        const matched = findMasterCompany(t.company);
        const key = (matched.code || t.company).trim().toUpperCase();
        if (!map.has(key)) {
          map.set(key, matched.name !== matched.code ? `[${matched.code}] ${matched.name}` : t.company);
        }
      }
    });
    return Array.from(map.entries()).map(([code, label]) => ({ code, label }));
  }, [masterData.companies, transactions]);

  const projects = useMemo(() => {
    return Array.from(new Set(transactions.map(t => t.project).filter(Boolean))).sort();
  }, [transactions]);

  const accounts = useMemo(() => {
    if (selectedCompany === 'all') {
      return Array.from(new Set(transactions.map(t => t.account).filter(Boolean))).sort();
    }
    const masterAccs = getBankAccountsForCompany(masterData.bankAccounts, selectedCompany).map(
      resolveBankAccountLabel
    );
    const txAccs = transactions
      .filter(t => matchesCompanyFilter(t.company, selectedCompany) && t.account)
      .map(t => t.account);
    return Array.from(new Set([...masterAccs, ...txAccs])).filter(Boolean).sort();
  }, [transactions, selectedCompany, masterData.bankAccounts]);

  // Status counts
  const statusStats = useMemo(() => {
    let pendingCount = 0;
    let pendingAmount = 0;
    let reconciledCount = 0;
    let reconciledAmount = 0;
    let pvCount = 0;
    let pvAmount = 0;

    transactions.forEach(t => {
      const isReconciled = t.status === 'reconciled' || t.status === 'cleared';
      const isPending = t.status === 'pending' || !t.status;
      const isPv = t.sourceType === 'pv' || !!t.pvNo || t.docNo?.startsWith('PV') || t.id.startsWith('tx_pv_') || t.id.startsWith('tx_dbm_');
      const amt = t.credit > 0 ? t.credit : t.debit;

      if (isPending) {
        pendingCount++;
        pendingAmount += amt;
      }
      if (isReconciled) {
        reconciledCount++;
        reconciledAmount += amt;
      }
      if (isPv) {
        pvCount++;
        pvAmount += amt;
      }
    });

    return {
      pendingCount,
      pendingAmount,
      reconciledCount,
      reconciledAmount,
      pvCount,
      pvAmount
    };
  }, [transactions]);

  // Overall Ledger Balance (Total income, expense, and net)
  const totalBalance = useMemo(() => {
    let income = 0;
    let expense = 0;
    transactions.forEach(t => {
      income += t.debit || 0;
      expense += t.credit || 0;
    });
    return { income, expense, net: income - expense };
  }, [transactions]);

  // Filter transactions
  const filteredTransactions = useMemo(() => {
    return transactions.filter(t => {
      // Search
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchDesc = (t.description || '').toLowerCase().includes(q);
        const matchDoc = (t.docNo || '').toLowerCase().includes(q);
        const matchProject = (t.project || '').toLowerCase().includes(q);
        const matchAccount = (t.account || '').toLowerCase().includes(q);
        const matchCat = (t.category || '').toLowerCase().includes(q);
        const matchRemarks = (t.remarks || '').toLowerCase().includes(q);
        const matchPayee = (t.payeeName || '').toLowerCase().includes(q);
        const matchPv = (t.pvNo || '').toLowerCase().includes(q);
        if (!matchDesc && !matchDoc && !matchProject && !matchAccount && !matchCat && !matchRemarks && !matchPayee && !matchPv) {
          return false;
        }
      }

      // Company (Master Data Normalized)
      if (selectedCompany !== 'all' && !matchesCompanyFilter(t.company, selectedCompany)) {
        return false;
      }

      // Project
      if (selectedProject !== 'all' && t.project !== selectedProject) {
        return false;
      }

      // Account
      if (selectedAccount !== 'all' && t.account !== selectedAccount) {
        return false;
      }

      // Type
      if (selectedType === 'income' && t.debit <= 0) return false;
      if (selectedType === 'expense' && t.credit <= 0) return false;
      if (selectedType === 'transfer') {
        const isTr = t.category.includes('โอน') || t.description.includes('โอนระหว่างบัญชี') || t.description.includes('โอนเงิน');
        if (!isTr) return false;
      }

      // Reconciliation Status Filter
      if (statusFilter === 'pending') {
        if (t.status === 'reconciled' || t.status === 'cleared') return false;
      } else if (statusFilter === 'reconciled') {
        if (t.status !== 'reconciled' && t.status !== 'cleared') return false;
      } else if (statusFilter === 'pv_only') {
        const isPv = t.sourceType === 'pv' || !!t.pvNo || t.docNo?.startsWith('PV') || t.id.startsWith('tx_pv_') || t.id.startsWith('tx_dbm_');
        if (!isPv) return false;
      }

      return true;
    }).sort((a, b) => {
      if (sortBy === 'date_desc') return compareTransactionsDesc(a, b);
      if (sortBy === 'date_asc') return compareTransactionsDesc(b, a);
      if (sortBy === 'amount_desc') return Math.max(b.debit, b.credit) - Math.max(a.debit, a.credit);
      if (sortBy === 'amount_asc') return Math.max(a.debit, a.credit) - Math.max(b.debit, b.credit);
      return 0;
    });
  }, [transactions, search, selectedCompany, selectedProject, selectedAccount, selectedType, statusFilter, sortBy]);

  // Aggregate stats of filtered transactions
  const filteredSummary = useMemo(() => {
    let income = 0;
    let expense = 0;
    filteredTransactions.forEach(t => {
      income += t.debit;
      expense += t.credit;
    });
    return {
      income,
      expense,
      net: income - expense,
      count: filteredTransactions.length
    };
  }, [filteredTransactions]);

  // Pagination
  const totalPages = Math.ceil(filteredTransactions.length / pageSize) || 1;
  const paginatedTransactions = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredTransactions.slice(start, start + pageSize);
  }, [filteredTransactions, currentPage, pageSize]);

  // Selection handlers
  const handleSelectAllOnPage = () => {
    const pageIds = paginatedTransactions.map(t => t.id);
    const allSelected = pageIds.every(id => selectedTxIds.includes(id));
    if (allSelected) {
      setSelectedTxIds(prev => prev.filter(id => !pageIds.includes(id)));
    } else {
      setSelectedTxIds(prev => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const handleToggleSelectTx = (id: string) => {
    setSelectedTxIds(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleBatchReconcileSelected = () => {
    if (selectedTxIds.length === 0) return;
    if (!lockedAuditorName) {
      setReconcileError('ไม่พบบัญชีผู้ใช้งานที่เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
      return;
    }
    setReconcileError(null);
    if (onBatchReconcile) {
      onBatchReconcile(selectedTxIds, lockedAuditorName);
      setSelectedTxIds([]);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setSelectedCompany('all');
    setSelectedProject('all');
    setSelectedAccount('all');
    setSelectedType('all');
    setStatusFilter('all');
    setSortBy('date_desc');
    setCurrentPage(1);
    setSelectedTxIds([]);
  };

  // Find linked disbursement for inspection (strict ID / PV / DBM match without refDocNo collision)
  const getLinkedDisbursement = (tx: Transaction): Disbursement | undefined => {
    if (tx.disbursementId) {
      const found = disbursements.find(d => d.id === tx.disbursementId);
      if (found) return found;
    }
    if (tx.pvNo) {
      const found = disbursements.find(d => d.pvNo === tx.pvNo);
      if (found) return found;
    }
    if (tx.dbmNo) {
      const found = disbursements.find(d => d.dbmNo === tx.dbmNo);
      if (found) return found;
    }
    if (tx.docNo && tx.docNo !== '-') {
      const found = disbursements.find(d => d.pvNo === tx.docNo || d.dbmNo === tx.docNo);
      if (found) return found;
    }
    if (tx.description) {
      const found = disbursements.find(d => 
        (d.dbmNo && tx.description.includes(d.dbmNo)) ||
        (d.pvNo && tx.description.includes(d.pvNo))
      );
      if (found) return found;
    }
    return undefined;
  };

  const handleOpenInspectModal = (tx: Transaction) => {
    setInspectingTx(tx);
    setAuditNotes(tx.reconciliationNotes || '');
    setReconcileError(null);
  };

  const handleConfirmReconcileModal = () => {
    if (!inspectingTx) return;
    if (!lockedAuditorName) {
      setReconcileError('ไม่พบบัญชีผู้ใช้งานที่เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
      return;
    }
    setReconcileError(null);
    if (onReconcileTx) {
      onReconcileTx(inspectingTx.id, true, lockedAuditorName, auditNotes);
    }
    setInspectingTx(null);
  };

  const handleRevertReconcileModal = () => {
    if (!inspectingTx) return;
    if (!lockedAuditorName) {
      setReconcileError('ไม่พบบัญชีผู้ใช้งานที่เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
      return;
    }
    setReconcileError(null);
    if (onReconcileTx) {
      onReconcileTx(inspectingTx.id, false, lockedAuditorName, auditNotes);
    }
    setInspectingTx(null);
  };

  const handleOpenPvVoucher = (tx: Transaction) => {
    const linkedDbm = getLinkedDisbursement(tx);
    if (linkedDbm) {
      setPvModalDbm(linkedDbm);
    } else {
      // Create synthetic disbursement for PV viewing
      const syntheticDbm: Disbursement = {
        id: tx.id,
        recordedBy: tx.reconciledBy || 'ระบบบัญชีอัตโนมัติ',
        dbmNo: tx.dbmNo || tx.docNo || 'DBM-AUTO',
        refDocNo: tx.refDocNo || '-',
        company: tx.company || '',
        entryDate: tx.date,
        dueDate: tx.isoDate,
        expenseType: tx.category || 'ค่าใช้จ่ายก่อสร้าง',
        payeeName: tx.payeeName || tx.description,
        payeeBankAccount: tx.account || '-',
        payeeBankName: '',
        project: tx.project,
        paymentMethod: 'โอนเงินผ่านธนาคาร',
        remarks: tx.remarks || '',
        items: [
          { description: tx.description, amount: tx.credit || tx.debit }
        ],
        totalAmount: tx.credit || tx.debit,
        status: 'paid',
        pvNo: tx.pvNo || tx.docNo,
        payerAccount: tx.account,
        chequeNo: tx.remarks?.includes('เช็ค/Ref:') ? (tx.remarks.split('เช็ค/Ref:')[1]?.split('|')[0]?.trim() || '-') : '-',
        paymentDate: tx.date,
        transferAmount: tx.credit || tx.debit,
        fee: 0,
        financeRecordedBy: tx.reconciledBy || 'ฝ่ายการเงิน',
        paidAt: tx.createdAt,
        auditCertificateId: tx.auditCertificateId || '',
        isSyncedToLedger: true
      };
      setPvModalDbm(syntheticDbm);
    }
  };

  const inspectingIsIncome = Boolean(inspectingTx && inspectingTx.debit > 0 && inspectingTx.credit === 0);
  const inspectingIsTransfer = Boolean(inspectingTx && isTransferTransaction(inspectingTx));

  return (
    <>
    <div className={(pvModalDbm || rvModalTx || inspectingTx) ? 'space-y-3 pb-6 print:hidden' : 'space-y-3 pb-6'}>
      {/* Compact Unified Control Card: Status Tabs, Ledger Actions & Filters */}
      <div className="bg-white rounded-xl border border-slate-200/90 divide-y divide-slate-100">
        {/* Row 1: Status Tabs & Actions */}
        <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => { setStatusFilter('all'); setCurrentPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
              }`}
            >
              ทั้งหมด
            </button>

            <button
              type="button"
              onClick={() => { setStatusFilter('pending'); setCurrentPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === 'pending'
                  ? 'bg-amber-600 text-white'
                  : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              รอกระทบยอด
            </button>

            <button
              type="button"
              onClick={() => { setStatusFilter('reconciled'); setCurrentPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === 'reconciled'
                  ? 'bg-[#009540] text-white'
                  : 'bg-emerald-50 text-[#009540] hover:bg-emerald-100'
              }`}
            >
              กระทบยอดแล้ว
            </button>

            <button
              type="button"
              onClick={() => { setStatusFilter('pv_only'); setCurrentPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === 'pv_only'
                  ? 'bg-[#005aa9] text-white'
                  : 'bg-blue-50 text-[#005aa9] hover:bg-blue-100'
              }`}
            >
              จากใบสำคัญจ่าย PV
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap text-xs">
            {!isPrivileged ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-medium border border-slate-200 whitespace-nowrap shrink-0">
                <Lock className="w-3 h-3 text-slate-500" />
                <span>โหมดดูอย่างเดียว (ซ่อนยอดเงินรวม &amp; ปิดการแก้ไข/ลบ)</span>
              </span>
            ) : (
              <>
                {selectedTxIds.length > 0 && onBatchReconcile && (
                  <button
                    type="button"
                    onClick={handleBatchReconcileSelected}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#005aa9] hover:bg-[#004887] text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    title="ยืนยันกระทบยอดรายการที่เลือกพร้อมกัน"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>กระทบยอด ({selectedTxIds.length})</span>
                  </button>
                )}

                {onExportCSV && (
                  <button
                    type="button"
                    onClick={() => {
                      const parts: string[] = [];
                      if (selectedCompany !== 'all') parts.push(selectedCompany);
                      if (selectedProject !== 'all') parts.push(selectedProject);
                      onExportCSV(filteredTransactions, parts.join('_') || undefined);
                    }}
                    className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    title="เลือกช่วงวันที่และส่งออกสมุดบัญชี CSV"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>ส่งออก CSV</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onOpenNewTx('expense', selectedCompany !== 'all' ? selectedCompany : undefined)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  title="บันทึกรายจ่าย (Cr.)"
                >
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                  <span>บันทึกรายจ่าย</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenNewTx('income', selectedCompany !== 'all' ? selectedCompany : undefined)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#009540] hover:bg-emerald-700 text-white transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  title="บันทึกรายรับ (Dr.)"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>บันทึกรายรับ</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenNewTx('transfer', selectedCompany !== 'all' ? selectedCompany : undefined)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#005aa9] hover:bg-[#004887] text-white transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  title="โอนเงินระหว่างบัญชีภายในบริษัท (TR)"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>โอนระหว่างบัญชี</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Row 2: Compact Filters, Inline Summary, Sort & Search */}
        <div className="px-3.5 py-2.5 space-y-2 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2">
            <div className="lg:col-span-3 relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                aria-label="ค้นหารายการสมุดบัญชี"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                placeholder="ค้นหาเลขใบสำคัญจ่าย (PV), ผู้รับเงิน หรือรายการ..."
                className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] focus:bg-white transition-all text-xs text-slate-800 placeholder:text-slate-500"
              />
            </div>

            <div className="lg:col-span-2 relative">
              <select
                aria-label="กรองตามบริษัท"
                value={selectedCompany}
                onChange={(e) => {
                  setSelectedCompany(e.target.value);
                  setSelectedAccount('all');
                  setCurrentPage(1);
                }}
                className="w-full appearance-none pl-2.5 pr-8 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 text-slate-700 font-medium text-xs cursor-pointer truncate"
              >
                <option value="all">ทุกบริษัท</option>
                {companies.map(c => (
                  <option key={c.code} value={c.code}>{c.label}</option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
            </div>

            <div className="lg:col-span-2 relative">
              <select
                aria-label="กรองตามโครงการ"
                value={selectedProject}
                onChange={(e) => { setSelectedProject(e.target.value); setCurrentPage(1); }}
                className="w-full appearance-none pl-2.5 pr-8 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 text-slate-700 font-medium text-xs cursor-pointer truncate"
              >
                <option value="all">ทุกโครงการ</option>
                {projects.map((p, i) => (
                  <option key={i} value={p}>{p}</option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
            </div>

            <div className="lg:col-span-3 relative">
              <select
                aria-label="กรองตามบัญชีธนาคาร"
                value={selectedAccount}
                onChange={(e) => { setSelectedAccount(e.target.value); setCurrentPage(1); }}
                className="w-full appearance-none pl-2.5 pr-8 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 text-slate-700 font-medium text-xs cursor-pointer truncate"
              >
                <option value="all">ทุกบัญชีธนาคาร</option>
                {accounts.map((a, i) => (
                  <option key={i} value={a}>{a.length > 35 ? a.substring(0, 35) + '...' : a}</option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
            </div>

            <div className="lg:col-span-2 flex gap-1.5">
              <div className="relative flex-1 min-w-0">
                <select
                  aria-label="กรองตามประเภทรายการ"
                  value={selectedType}
                  onChange={(e) => { setSelectedType(e.target.value as any); setCurrentPage(1); }}
                  className="w-full appearance-none pl-2.5 pr-7 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 text-slate-700 font-medium text-xs cursor-pointer"
                >
                  <option value="all">ทุกประเภท</option>
                  <option value="income">รายรับ (Dr.)</option>
                  <option value="expense">รายจ่าย (Cr.)</option>
                  <option value="transfer">โอนระหว่างบัญชี</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
              </div>

              <button
                type="button"
                onClick={resetFilters}
                aria-label="ล้างตัวกรอง"
                title="ล้างตัวกรอง"
                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg shrink-0 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[11px]">
              <span className="text-slate-600">
                รายรับ <strong className="text-emerald-700 font-semibold">{isPrivileged ? formatCurrency(filteredSummary.income) : '••••••••'}</strong>
              </span>
              <span className="text-slate-600">
                รายจ่าย <strong className="text-rose-700 font-semibold">{isPrivileged ? formatCurrency(filteredSummary.expense) : '••••••••'}</strong>
              </span>
              <span className="text-slate-600">
                สุทธิ <strong className={`font-semibold ${filteredSummary.net >= 0 ? 'text-[#005aa9]' : 'text-amber-700'}`}>{isPrivileged ? formatCurrency(filteredSummary.net) : '••••••••'}</strong>
              </span>
            </div>

            <div className="flex items-center gap-1.5 text-[11px]">
              <span className="text-slate-500 font-medium">เรียงตาม</span>
              <div className="relative">
                <select
                  aria-label="เรียงลำดับรายการ"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="appearance-none pl-2.5 pr-7 py-1 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-medium text-slate-700 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/30"
                >
                  <option value="date_desc">วันที่ (ใหม่สุดก่อน)</option>
                  <option value="date_asc">วันที่ (เก่าสุดก่อน)</option>
                  <option value="amount_desc">ยอดเงิน (มากไปน้อย)</option>
                  <option value="amount_asc">ยอดเงิน (น้อยไปมาก)</option>
                </select>
                <ChevronDown className="w-3 h-3 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {reconcileError && !inspectingTx && (
        <div role="alert" className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{reconcileError}</span>
        </div>
      )}

      {/* Main Ledger Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 select-none">
                {isPrivileged && (
                  <th className="py-2.5 px-2.5 text-center w-8">
                    <input
                      type="checkbox"
                      onChange={handleSelectAllOnPage}
                      checked={paginatedTransactions.length > 0 && paginatedTransactions.every(t => selectedTxIds.includes(t.id))}
                      className="rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                  </th>
                )}
                <th className="py-2.5 px-2.5 whitespace-nowrap">วันที่</th>
                <th className="py-2.5 px-2.5 whitespace-nowrap">เลขที่เอกสาร / PV</th>
                <th className="py-2.5 px-2.5">บริษัท & บัญชีตัดเงิน</th>
                <th className="py-2.5 px-2.5 min-w-[140px]">ผู้รับเงิน / คู่ค้า</th>
                <th className="py-2.5 px-2.5 min-w-[190px]">รายละเอียดรายการ</th>
                <th className="py-2.5 px-2.5 whitespace-nowrap">โครงการ</th>
                <th className="py-2.5 px-2.5 text-right whitespace-nowrap">รายรับ (Dr.)</th>
                <th className="py-2.5 px-2.5 text-right whitespace-nowrap">รายจ่าย (Cr.)</th>
                <th className="py-2.5 px-2.5 text-right whitespace-nowrap">คงเหลือบัญชี</th>
                <th className="py-2.5 px-2.5 text-center whitespace-nowrap">สถานะกระทบยอด Statement</th>
                <th className="py-2.5 px-2.5 text-center whitespace-nowrap no-print">ตรวจสลิป / จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {paginatedTransactions.length === 0 ? (
                <tr>
                  <td colSpan={isPrivileged ? 12 : 11} className="py-12 text-center text-slate-500 font-medium">
                    ไม่พบรายการบัญชีที่ตรงกับเงื่อนไขการค้นหา
                  </td>
                </tr>
              ) : (
                paginatedTransactions.map((tx) => {
                  const isSelected = isPrivileged && selectedTxIds.includes(tx.id);
                  const isReconciled = tx.status === 'reconciled' || tx.status === 'cleared';
                  const isPv = tx.sourceType === 'pv' || !!tx.pvNo || tx.docNo?.startsWith('PV') || tx.id.startsWith('tx_pv_') || tx.id.startsWith('tx_dbm_');

                  return (
                    <tr 
                      key={tx.id} 
                      className={`hover:bg-blue-50/40 transition-colors group ${
                        isSelected ? 'bg-blue-50/60' : ''
                      }`}
                    >
                      {/* Checkbox */}
                      {isPrivileged && (
                        <td className="py-2 px-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelectTx(tx.id)}
                            className="rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                        </td>
                      )}

                      {/* Date */}
                      <td className="py-2 px-2.5 whitespace-nowrap font-medium text-slate-900">
                        {tx.date}
                      </td>

                      {/* Doc No & PV Badge */}
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          {tx.docNo ? (
                            <span className="font-mono bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded text-[11px] font-semibold border border-slate-200">
                              {tx.docNo}
                            </span>
                          ) : (
                            <span className="text-slate-500">-</span>
                          )}

                          {isPv && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[11px] font-semibold border border-indigo-200">
                              <FileText className="w-3 h-3" />
                              ส่งต่อจาก PV
                            </span>
                          )}
                          {tx.reversedFromId && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 text-[11px] font-semibold border border-rose-200">
                              กลับรายการ (REV)
                            </span>
                          )}
                          {reversedTxIds.has(tx.id) && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold border border-slate-300">
                              ถูกกลับรายการแล้ว
                            </span>
                          )}
                          {tx.expressPosted && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[11px] font-semibold border border-emerald-200">
                              Express ✓
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Company & Bank Account */}
                      <td className="py-2 px-2.5 max-w-[200px]">
                        {(() => {
                          const compInfo = findMasterCompany(tx.company);
                          const compTheme = resolveCompanyThemeForValue(tx.company);
                          return (
                            <div className="flex items-center gap-1.5 mb-0.5">
                              <span
                                className={`px-1.5 py-0.5 rounded font-mono font-bold text-[11px] shrink-0 ${compTheme.badgeClass}`}
                                title={compInfo.name}
                              >
                                {compInfo.code || tx.company || '-'}
                              </span>
                              <span className="font-semibold text-slate-900 truncate text-[11px]" title={compInfo.name}>
                                {compInfo.name}
                              </span>
                            </div>
                          );
                        })()}
                        <span className="text-[11px] text-slate-600 block truncate font-mono" title={tx.account}>
                          {tx.account}
                        </span>
                      </td>

                      {/* Payee / Counterparty (Who) */}
                      <td className="py-2 px-2.5 min-w-[140px] max-w-[200px] whitespace-normal">
                        {tx.payeeName ? (
                          <div className="font-bold text-slate-900 leading-snug" title={tx.payeeName}>
                            {tx.payeeName}
                          </div>
                        ) : (
                          <span className="text-slate-500">-</span>
                        )}
                      </td>

                      {/* Description (What) */}
                      <td className="py-2 px-2.5 min-w-[190px] max-w-[270px] whitespace-normal">
                        <div className="font-medium text-slate-800 leading-snug">
                          {tx.description}
                        </div>
                        {tx.remarks && (
                          <div className="text-[11px] text-slate-500 italic mt-0.5 truncate max-w-xs" title={tx.remarks}>
                            {tx.remarks}
                          </div>
                        )}
                      </td>

                      {/* Project */}
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px] border border-slate-200" title={tx.project || '-'}>
                          {(tx.project || '-').length > 22 ? `${(tx.project || '-').substring(0, 22)}...` : (tx.project || '-')}
                        </span>
                      </td>

                      {/* Debit / Income */}
                      <td className="py-2 px-2.5 text-right whitespace-nowrap font-bold text-emerald-600 font-mono tabular-nums">
                        {tx.debit > 0 ? formatCurrency(tx.debit) : '-'}
                      </td>

                      {/* Credit / Expense */}
                      <td className="py-2 px-2.5 text-right whitespace-nowrap font-bold text-rose-600 font-mono tabular-nums">
                        {tx.credit > 0 ? formatCurrency(tx.credit) : '-'}
                      </td>

                      {/* Per-Account Running Balance */}
                      <td className="py-2 px-2.5 text-right whitespace-nowrap font-semibold text-slate-900 font-mono tabular-nums">
                        {isPrivileged
                          ? (runningBalanceMap.has(tx.id) ? formatCurrency(runningBalanceMap.get(tx.id)) : '-')
                          : '••••••••'}
                      </td>

                      {/* Bank Statement Reconciliation Status */}
                      <td className="py-2 px-2.5 text-center whitespace-nowrap">
                        {isReconciled ? (
                          <div className="inline-flex flex-col items-center">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              ตรง Statement แล้ว
                            </span>
                            {tx.reconciledBy && (
                              <span className="text-[11px] text-slate-500 mt-0.5" title={`ตรวจเมื่อ: ${tx.reconciledAt || '-'}`}>
                                โดย: {tx.reconciledBy}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="inline-flex flex-col items-center gap-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                              <Clock className="w-3 h-3 text-amber-600" />
                              รอกระทบยอด
                            </span>
                            {isPrivileged && onReconcileTx && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!lockedAuditorName) {
                                    setReconcileError('ไม่พบบัญชีผู้ใช้งานที่เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
                                    return;
                                  }
                                  setReconcileError(null);
                                  onReconcileTx(tx.id, true, lockedAuditorName);
                                }}
                                className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                                title="กดยืนยันว่ารายการนี้ตัดเงินตรงกับ Statement ธนาคารจริง"
                              >
                                ✓ ยืนยันตรง
                              </button>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Actions & Verification Modal Trigger */}
                      <td className="py-2 px-2.5 text-center whitespace-nowrap no-print">
                        <div className="flex items-center justify-center gap-1">
                          {isTransferTransaction(tx) ? (
                            <button
                              onClick={() => handleOpenInspectModal(tx)}
                              className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-[11px] transition-colors flex items-center gap-1 cursor-pointer border border-slate-300"
                              title="ตรวจสอบรายการโอนระหว่างบัญชี & ยืนยัน Statement"
                            >
                              <Eye className="w-3 h-3" />
                              <span>ตรวจคู่โอน</span>
                            </button>
                          ) : tx.debit > 0 && tx.credit === 0 ? (
                            <button
                              onClick={() => handleOpenInspectModal(tx)}
                              className="px-2 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-medium text-[11px] transition-colors flex items-center gap-1 cursor-pointer border border-emerald-200"
                              title="ตรวจสอบหลักฐานรับเงิน และใบสำคัญรับ (RV)"
                            >
                              <Eye className="w-3 h-3" />
                              <span>ตรวจรับ/RV</span>
                            </button>
                          ) : (
                            <button
                              onClick={() => handleOpenInspectModal(tx)}
                              className="px-2 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 font-medium text-[11px] transition-colors flex items-center gap-1 cursor-pointer border border-blue-200"
                              title="ตรวจสอบสลิปการโอนและใบสำคัญจ่าย (PV)"
                            >
                              <Eye className="w-3 h-3" />
                              <span>ตรวจสลิป/PV</span>
                            </button>
                          )}
                          
                          {isPrivileged && (() => {
                            const isLockedTx = isPv || isReconciled || Boolean(tx.reversedFromId) || Boolean(tx.expressPosted) || reversedTxIds.has(tx.id);
                            if (isLockedTx) {
                              return (
                                <>
                                  <span
                                    className="p-1 text-slate-500 inline-flex items-center"
                                    title="รายการที่กระทบยอดแล้ว / ส่งจากใบสำคัญจ่าย (PV) / กลับรายการแล้ว ถูกล็อกห้ามแก้ไขหรือลบทิ้ง (ต้องใช้วิธีกลับรายการ)"
                                  >
                                    <Lock className="w-3.5 h-3.5" />
                                  </span>
                                  {onVoidTx && !tx.reversedFromId && !reversedTxIds.has(tx.id) && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setVoidTargetTx(tx);
                                        setVoidReason('');
                                      }}
                                      className="p-1 rounded hover:bg-rose-50 text-rose-500 hover:text-rose-700 transition-colors cursor-pointer"
                                      title="กลับรายการบัญชี (Reversal Entry)"
                                    >
                                      <Ban className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              );
                            }
                            return (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onEditTx(tx)}
                                  className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-blue-600 transition-colors cursor-pointer"
                                  title="แก้ไขรายการ"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingId === tx.id}
                                  onClick={() => setConfirmDeleteTx(tx)}
                                  className="p-1 rounded hover:bg-rose-50 text-slate-500 hover:text-rose-600 transition-colors cursor-pointer disabled:opacity-40"
                                  title="ลบรายการ"
                                >
                                  {deletingId === tx.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                                </button>
                              </>
                            );
                          })()}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span>ต่อหน้า</span>
            <div className="relative">
              <select
                aria-label="จำนวนรายการต่อหน้า"
                value={pageSize}
                onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
                className="appearance-none pl-2.5 pr-7 py-1 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/30"
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1 bg-white border border-slate-200 rounded-md font-medium text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
            >
              ก่อนหน้า
            </button>
            <span className="px-2 font-medium">
              หน้า {currentPage} / {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1 bg-white border border-slate-200 rounded-md font-medium text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
            >
              ถัดไป
            </button>
          </div>
        </div>
      </div>

      </div>

      {/* Reconciliation & Slip Inspection Modal */}
      {inspectingTx && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tx-inspect-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl overflow-hidden max-h-[90vh] flex flex-col motion-safe:animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-slate-50 text-slate-900 border-b border-slate-200 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase bg-blue-50 text-[#005aa9] border border-blue-200">
                    Bank Statement Verification
                  </span>
                  <span className="text-xs font-mono text-slate-600">
                    Doc: {inspectingTx.docNo || inspectingTx.id}
                  </span>
                </div>
                <h3 id="tx-inspect-modal-title" className="text-base font-bold text-slate-900 mt-1">
                  ตรวจสอบสลิป & ยืนยันการกระทบยอดกับ Statement ธนาคาร
                </h3>
              </div>
              <button
                type="button"
                aria-label="ปิดหน้าต่าง"
                onClick={() => setInspectingTx(null)}
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5 text-xs text-slate-700">
              
              {/* Reconciliation Status Banner */}
              <div className={`p-4 rounded-xl border flex items-center justify-between ${
                inspectingTx.status === 'reconciled' || inspectingTx.status === 'cleared'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}>
                <div className="flex items-center gap-3">
                  {inspectingTx.status === 'reconciled' || inspectingTx.status === 'cleared' ? (
                    <div className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0">
                      <Clock className="w-5 h-5" />
                    </div>
                  )}
                  <div>
                    <div className="font-bold text-sm">
                      {inspectingTx.status === 'reconciled' || inspectingTx.status === 'cleared'
                        ? 'สถานะ: ยืนยันกระทบยอดตรงกับ Statement เรียบร้อยแล้ว ✓'
                        : 'สถานะ: รอยืนยันการกระทบยอดกับ Statement ธนาคาร'}
                    </div>
                    <div className="text-[11px] opacity-80 mt-0.5">
                      {inspectingTx.status === 'reconciled' || inspectingTx.status === 'cleared'
                        ? `ตรวจสอบโดย: ${inspectingTx.reconciledBy || 'ผู้บริหาร'} เมื่อ ${inspectingTx.reconciledAt || '-'}`
                        : inspectingIsTransfer
                          ? 'รายการโอนระหว่างบัญชีภายในกิจการ — ตรวจทานยอดโอนย้ายตรงกับ Bank Statement'
                          : inspectingIsIncome
                            ? 'ตรวจทานยอดเงินที่รับเข้าบัญชีธนาคารจริงว่าตรงกับสลิปและใบสำคัญรับ (RV)'
                            : 'ตรวจทานยอดเงินที่ตัดจากบัญชีธนาคารจริงว่าตรงกับสลิปและใบสำคัญจ่าย (PV)'}
                    </div>
                  </div>
                </div>
              </div>

              {/* 2-Column Info Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                {/* Left Box: Transaction & Payment Info */}
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                  <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5 pb-2 border-b border-slate-200">
                    <CreditCard className="w-4 h-4 text-blue-600" />
                    <span>{inspectingIsIncome ? 'ข้อมูลรายการและการรับเงินเข้าบัญชี' : 'ข้อมูลรายการและการตัดบัญชี'}</span>
                  </div>

                  <div className="space-y-2 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-slate-500">วันที่ทำรายการ:</span>
                      <span className="font-bold text-slate-900">{inspectingTx.date}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">{inspectingIsIncome ? 'เลขที่เอกสาร / RV:' : 'เลขที่เอกสาร / PV:'}</span>
                      <span className="font-bold font-mono text-blue-600">{inspectingTx.docNo || '-'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">บริษัท:</span>
                      <span className="font-semibold text-slate-900">{inspectingTx.company}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">โครงการ:</span>
                      <span className="font-semibold text-slate-900 text-right">{inspectingTx.project}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">{inspectingIsIncome ? 'บัญชีที่เงินเข้า:' : 'บัญชีที่ตัดเงิน:'}</span>
                      <span className="font-semibold text-slate-900 text-right">{inspectingTx.account}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">{inspectingIsIncome ? 'ผู้จ่ายเงิน / แหล่งที่มา:' : 'ผู้รับเงิน (Payee):'}</span>
                      <span className="font-bold text-slate-900 text-right">{inspectingTx.payeeName || inspectingTx.description}</span>
                    </div>
                    <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline">
                      <span className="font-bold text-slate-700">
                        {inspectingIsIncome ? 'ยอดเงินรับเข้าบัญชี (Dr.):' : 'ยอดเงินตัดบัญชี (Cr.):'}
                      </span>
                      <span className={`text-base font-bold font-mono ${inspectingIsIncome ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {formatCurrency(inspectingTx.credit || inspectingTx.debit)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right Box: Payment Slip & Audit Certificate */}
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3 flex flex-col justify-between">
                  <div>
                    <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5 pb-2 border-b border-slate-200">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      <span>{inspectingIsIncome ? 'หลักฐานการรับเงิน & ใบสำคัญรับ (RV)' : 'หลักฐานการโอนเงิน & ใบสำคัญจ่าย (PV)'}</span>
                    </div>

                    {/* Proof of Transfer / Slip Box */}
                    <div className="mt-3">
                      {inspectingTx.paymentSlipUrl ? (
                        <div className="space-y-2">
                          <span className="text-[11px] text-slate-500 block">
                            {inspectingIsIncome ? 'หลักฐาน/สลิปรับเงินที่แนบไว้:' : 'สลิปการโอนเงินที่แนบไว้:'}
                          </span>
                          <div className="relative rounded-lg overflow-hidden border border-slate-200 bg-white p-2">
                            <img
                              src={normalizeGoogleDriveImageUrl(inspectingTx.paymentSlipUrl, 800)}
                              alt="Payment Slip"
                              className="max-h-36 object-contain mx-auto rounded"
                              referrerPolicy="no-referrer"
                            />
                            <a
                              href={toDriveViewerUrl(inspectingTx.paymentSlipUrl) || inspectingTx.paymentSlipUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-2 block text-center text-[11px] text-blue-700 hover:underline font-semibold"
                            >
                              คลิกเพื่อดูรูปขนาดเต็ม ↗
                            </a>
                          </div>
                        </div>
                      ) : (
                        <div className={`p-4 rounded-lg border text-center space-y-1 ${inspectingIsIncome ? 'bg-emerald-50/70 border-emerald-200/70' : 'bg-blue-50/70 border-blue-200/70'}`}>
                          <FileText className={`w-7 h-7 mx-auto ${inspectingIsIncome ? 'text-emerald-600' : 'text-blue-500'}`} />
                          <div className="font-semibold text-slate-800 text-xs">
                            {inspectingIsIncome ? 'มีบันทึกการรับเงินในระบบใบสำคัญรับ (RV)' : 'มีบันทึกการจ่ายเงินในระบบใบสำคัญจ่าย (PV)'}
                          </div>
                          <div className="text-[11px] text-slate-600">
                            {inspectingTx.auditCertificateId ? `Cert ID: ${inspectingTx.auditCertificateId}` : `ผู้บันทึก: ${inspectingTx.recordedBy || 'ฝ่ายการเงิน'}`}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-2 mt-2">
                    {inspectingIsIncome ? (
                      <button
                        type="button"
                        onClick={() => setRvModalTx(inspectingTx)}
                        className="w-full sm:flex-1 min-h-[36px] py-2 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors border border-emerald-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>ดู/พิมพ์ใบสำคัญรับเงิน (RV Voucher)</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleOpenPvVoucher(inspectingTx)}
                        className="w-full sm:flex-1 min-h-[36px] py-2 px-3 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors border border-indigo-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>ดู/พิมพ์ใบสำคัญจ่าย (PV Voucher)</span>
                      </button>
                    )}

                    {onViewPV && getLinkedDisbursement(inspectingTx) && (
                      <button
                        type="button"
                        onClick={() => {
                          const targetDbm = getLinkedDisbursement(inspectingTx);
                          if (targetDbm) {
                            setInspectingTx(null);
                            onViewPV(targetDbm);
                          }
                        }}
                        className="w-full sm:w-auto min-h-[36px] py-2 px-3 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors border border-purple-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
                        title="ดูรายละเอียดใบขอตั้งเบิกค่าใช้จ่าย (DBM) ต้นทางฉบับเต็ม"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>ดูใบขอเบิก DBM ต้นทาง</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Management Reconciliation Actions */}
              {isPrivileged ? (
                <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200 text-slate-900 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-xs flex items-center gap-1.5 text-emerald-800">
                      <UserCheck className="w-4 h-4 text-emerald-700" />
                      <span>การยืนยันกระทบยอดกับ Statement ธนาคารจริง</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label htmlFor="tx-locked-auditor" className="flex items-center gap-1 text-[11px] text-slate-600 font-medium mb-1">
                        <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>ผู้ตรวจสอบ / ผู้มีอำนาจอนุมัติกระทบยอด (ล็อกตามบัญชีที่เข้าสู่ระบบ):</span>
                      </label>
                      <input
                        id="tx-locked-auditor"
                        type="text"
                        readOnly
                        aria-readonly="true"
                        tabIndex={-1}
                        value={lockedAuditorName}
                        placeholder="ไม่พบบัญชีผู้ใช้งาน"
                        className="w-full px-3 py-1.5 bg-slate-100 border border-slate-200 rounded-lg text-slate-700 font-medium text-xs cursor-not-allowed focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="tx-audit-notes" className="block text-[11px] text-slate-600 font-medium mb-1">
                        หมายเหตุการกระทบยอด (Audit Notes):
                      </label>
                      <input
                        id="tx-audit-notes"
                        type="text"
                        value={auditNotes}
                        onChange={(e) => setAuditNotes(e.target.value)}
                        placeholder="ระบุหมายเหตุการตรวจสอบตรงกับ Statement ธนาคาร"
                        className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 text-xs focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>

                  {reconcileError && (
                    <div role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{reconcileError}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-emerald-200">
                    {inspectingTx.status === 'reconciled' || inspectingTx.status === 'cleared' ? (
                      <button
                        type="button"
                        onClick={handleRevertReconcileModal}
                        className="min-h-[36px] px-4 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                      >
                        ยกเลิกสถานะกระทบยอด (กลับสู่รอดำเนินการ)
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={handleConfirmReconcileModal}
                      className="min-h-[38px] px-5 py-2 rounded-xl text-xs font-bold bg-[#009540] hover:bg-[#007e36] text-white shadow-sm transition-all flex items-center gap-1.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {inspectingIsIncome
                          ? '✓ ยืนยันยอดเงินเข้าบัญชีตรงกับ Statement จริง'
                          : '✓ ยืนยันยอดเงินตัดบัญชีตรงกับ Statement จริง'}
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 flex items-center gap-2 text-xs">
                  <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>เฉพาะผู้บริหาร / ผู้จัดการที่มีสิทธิ์เท่านั้น จึงจะสามารถยืนยันหรือยกเลิกการกระทบยอด Statement ได้</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Full PV Voucher Modal */}
      {pvModalDbm && (
        <PaymentVoucherModal
          isOpen={!!pvModalDbm}
          onClose={() => setPvModalDbm(null)}
          disbursement={pvModalDbm}
        />
      )}

      {/* Full RV Voucher Modal */}
      {rvModalTx && (
        <ReceiptVoucherModal
          isOpen={!!rvModalTx}
          onClose={() => setRvModalTx(null)}
          transaction={rvModalTx}
        />
      )}

      {/* In-App Delete Confirmation Modal */}
      {confirmDeleteTx && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tx-delete-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden motion-safe:animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-3.5 bg-rose-50 border-b border-rose-200 flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <h3 id="tx-delete-modal-title" className="text-sm font-bold text-rose-900">ยืนยันการลบรายการสมุดรายรับ-รายจ่าย (GL)</h3>
            </div>
            <div className="p-5 space-y-2 text-xs text-slate-700 leading-relaxed">
              <p>
                ต้องการย้ายรายการ <strong className="text-slate-900">{confirmDeleteTx.description}</strong>{' '}
                วันที่ <strong className="font-mono">{confirmDeleteTx.date}</strong> ยอดเงิน{' '}
                <strong className="font-mono">{formatCurrency(confirmDeleteTx.credit || confirmDeleteTx.debit)}</strong> ไปยังถังขยะใช่หรือไม่?
              </p>
              {(confirmDeleteTx.status === 'reconciled' || confirmDeleteTx.status === 'cleared') && (
                <p className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-medium">
                  คำเตือน: รายการนี้ถูกยืนยันกระทบยอดตรงกับ Bank Statement แล้ว (Admin สามารถกู้คืนได้ในเมนูถังขยะ)
                </p>
              )}
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setConfirmDeleteTx(null)}
                className="min-h-[36px] px-3.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={async () => {
                  const target = confirmDeleteTx;
                  setDeletingId(target.id);
                  try {
                    await onDeleteTx(target.id);
                    setConfirmDeleteTx(null);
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

      {/* Audited Reversal Entry Modal */}
      {voidTargetTx && onVoidTx && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tx-void-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden motion-safe:animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-3.5 bg-rose-50 border-b border-rose-200 flex items-center gap-2.5">
              <Ban className="w-4 h-4 text-rose-600 shrink-0" />
              <h3 id="tx-void-modal-title" className="text-sm font-bold text-rose-900">กลับรายการสมุดรายรับ-รายจ่าย (GL)</h3>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-700 leading-relaxed">
              <p>
                รายการ <strong className="text-slate-900">{voidTargetTx.description}</strong> วันที่{' '}
                <strong className="font-mono">{voidTargetTx.date}</strong> ยอด{' '}
                <strong className="font-mono">{formatCurrency(voidTargetTx.credit || voidTargetTx.debit)}</strong>
              </p>
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                ระบบจะไม่ลบข้อมูลเดิม แต่จะสร้างรายการคู่กลับด้าน (Reversal Entry) เพื่อล้างยอดให้ถูกต้องตามมาตรฐานการตรวจสอบทางบัญชี
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  ระบุเหตุผลการกลับรายการ <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="เช่น ลงบัญชีซ้ำ / แก้ไขหมวดหมู่หรือยอดเงินหลังปิดกระทบยอด..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-rose-500"
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={voidSubmitting}
                onClick={() => setVoidTargetTx(null)}
                className="min-h-[36px] px-3.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                ปิด
              </button>
              <button
                type="button"
                disabled={voidSubmitting || !voidReason.trim()}
                onClick={async () => {
                  const target = voidTargetTx;
                  setVoidSubmitting(true);
                  try {
                    await onVoidTx(target.id, voidReason.trim());
                    setVoidTargetTx(null);
                    setVoidReason('');
                  } finally {
                    setVoidSubmitting(false);
                  }
                }}
                className="min-h-[36px] px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                {voidSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>สร้างรายการกลับบัญชี</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
