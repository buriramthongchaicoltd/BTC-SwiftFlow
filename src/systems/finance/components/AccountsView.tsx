import { useMemo, useState } from 'react';
import { Transaction, Disbursement, UserRole, AccountBalance } from '../types';
import { formatCurrency, computeAccountBalances, computePerAccountRunningBalanceMap, compareTransactionsDesc, parseDateScore, matchesCompanyFilter } from '../utils/accounting';
import { findMasterCompany, useMasterData } from '../services/masterDataService';
import {
  Wallet,
  ArrowLeftRight,
  CreditCard,
  ShieldCheck,
  CheckCircle2,
  Search,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  ArrowDownLeft,
  TrendingDown,
  Layers,
  Lock,
  Clock,
  FileText,
  ExternalLink,
  Building2,
  Check,
  X,
  Calculator,
  RotateCcw
} from 'lucide-react';

interface AccountsViewProps {
  transactions: Transaction[];
  disbursements?: Disbursement[];
  userRole?: UserRole;
  currentUserName?: string;
  onReconcileTx?: (id: string, isReconciled: boolean, auditorName?: string, notes?: string) => void | Promise<void>;
  onBatchReconcile?: (ids: string[], auditorName?: string) => void | Promise<void>;
  onViewDisbursement?: (dbm: Disbursement) => void;
  onOpenNewTx?: (
    type?: 'expense' | 'income' | 'transfer',
    initialCompany?: string,
    initialAccount?: string
  ) => void;
}

export function AccountsView({
  transactions,
  disbursements = [],
  userRole = 'executive',
  currentUserName,
  onReconcileTx,
  onBatchReconcile,
  onViewDisbursement,
  onOpenNewTx
}: AccountsViewProps) {
  const isExecutive = userRole === 'admin' || userRole === 'manager' || userRole === 'executive';
  const canReconcile = isExecutive && Boolean(onReconcileTx);
  const auditorDisplayName = currentUserName || 'ผู้บริหาร';
  const masterData = useMasterData();
  const [companyFilter, setCompanyFilter] = useState<string>('all');
  const [selectedAccount, setSelectedAccount] = useState<string>('all');
  const [onlyPendingBooks, setOnlyPendingBooks] = useState(false);
  const [activeTab, setActiveTab] = useState<'loans' | 'transfers' | 'account_tx'>('account_tx');
  const [reconcileFilter, setReconcileFilter] = useState<'all' | 'pending' | 'reconciled'>('all');
  const [directionFilter, setDirectionFilter] = useState<'all' | 'in' | 'out'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [statementBalanceInput, setStatementBalanceInput] = useState('');
  const [selectedTxIds, setSelectedTxIds] = useState<string[]>([]);
  const [isBatchProcessing, setIsBatchProcessing] = useState(false);
  const [pendingTxId, setPendingTxId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 20;

  const normalizeDigits = (str?: string) => (str || '').replace(/[^0-9]/g, '');
  const normalizeText = (str?: string) => (str || '').trim().toLowerCase();

  const matchesBookAccount = (
    txAccount: string | undefined,
    bookName: string,
    bookNumber?: string
  ): boolean => {
    const rawTx = normalizeText(txAccount);
    const normBook = normalizeText(bookName);
    if (!rawTx || !normBook) return false;
    if (rawTx === normBook || rawTx.includes(normBook) || normBook.includes(rawTx)) return true;
    const txDigits = normalizeDigits(txAccount);
    const bookDigits = normalizeDigits(bookNumber || bookName);
    return Boolean(txDigits.length >= 6 && bookDigits.length >= 6 && (txDigits.includes(bookDigits) || bookDigits.includes(txDigits)));
  };

  interface EnrichedAccountBalance extends AccountBalance {
    txCount: number;
    pendingReconcileCount: number;
    reconciledCount: number;
    shortBadge: string;
  }

  const getBankBadgeCode = (nameOrBank: string): string => {
    const upper = (nameOrBank || '').toUpperCase();
    if (upper.includes('KTSV') || upper.includes('กองทุน')) return 'KTSV';
    if (upper.includes('KTB') || upper.includes('กรุงไทย')) return 'KTB';
    if (upper.includes('BBL') || upper.includes('กรุงเทพ')) return 'BBL';
    if (upper.includes('KBANK') || upper.includes('กสิกร')) return 'KBANK';
    if (upper.includes('SCB') || upper.includes('ไทยพาณิชย์')) return 'SCB';
    if (upper.includes('BAY') || upper.includes('กรุงศรี')) return 'BAY';
    if (upper.includes('TTB') || upper.includes('ทหารไทย')) return 'TTB';
    if (upper.includes('GSB') || upper.includes('ออมสิน')) return 'GSB';
    if (upper.includes('เงินสด')) return 'CASH';
    return 'BANK';
  };

  const accountBalances = useMemo<EnrichedAccountBalance[]>(() => {
    const computed = computeAccountBalances(transactions);
    const merged: EnrichedAccountBalance[] = [];
    const consumedComputedIdx = new Set<number>();

    const activeMasterBooks = (masterData.bankAccounts || []).filter(b => b.isActive !== false);

    activeMasterBooks.forEach(mb => {
      let totalIn = 0;
      let totalOut = 0;
      let latestBal = 0;

      computed.forEach((c, idx) => {
        if (
          matchesBookAccount(c.accountName, mb.accountName, mb.accountNumber) ||
          matchesBookAccount(c.accountNumber, mb.accountName, mb.accountNumber)
        ) {
          consumedComputedIdx.add(idx);
          totalIn += c.totalIncome;
          totalOut += c.totalExpense;
          latestBal = c.calculatedBalance;
        }
      });

      const bookTxs = transactions.filter(t => matchesBookAccount(t.account, mb.accountName, mb.accountNumber));
      const pendingReconcileCount = bookTxs.filter(t => t.status !== 'reconciled' && t.status !== 'cleared').length;
      const reconciledCount = bookTxs.length - pendingReconcileCount;
      const calculatedBalance = totalIn - totalOut;
      const isOd = mb.accountType.includes('OD') || calculatedBalance < 0;

      merged.push({
        accountName: mb.accountName,
        bankCode: mb.bankName || mb.accountName,
        accountNumber: mb.accountNumber || '-',
        company: mb.companyCode || '-',
        type: mb.accountType || 'ออมทรัพย์',
        totalIncome: totalIn,
        totalExpense: totalOut,
        calculatedBalance,
        latestBalance: latestBal || calculatedBalance,
        isOverdraft: isOd && calculatedBalance < 0,
        txCount: bookTxs.length,
        pendingReconcileCount,
        reconciledCount,
        shortBadge: getBankBadgeCode(`${mb.bankName} ${mb.accountName}`)
      });
    });

    computed.forEach((c, idx) => {
      if (consumedComputedIdx.has(idx)) return;
      const bookTxs = transactions.filter(t => matchesBookAccount(t.account, c.accountName, c.accountNumber));
      const pendingReconcileCount = bookTxs.filter(t => t.status !== 'reconciled' && t.status !== 'cleared').length;
      const reconciledCount = bookTxs.length - pendingReconcileCount;
      merged.push({
        ...c,
        txCount: bookTxs.length,
        pendingReconcileCount,
        reconciledCount,
        shortBadge: getBankBadgeCode(`${c.bankCode} ${c.accountName}`)
      });
    });

    return merged;
  }, [transactions, masterData.bankAccounts]);

  const filteredAccountBalances = useMemo(() => {
    if (companyFilter === 'all') return accountBalances;
    return accountBalances.filter(a => matchesCompanyFilter(a.company, companyFilter));
  }, [accountBalances, companyFilter]);

  const companyScopedTransactions = useMemo(() => {
    if (companyFilter === 'all') return transactions;
    return transactions.filter(
      t =>
        matchesCompanyFilter(t.company, companyFilter) ||
        filteredAccountBalances.some(acc => matchesBookAccount(t.account, acc.accountName, acc.accountNumber))
    );
  }, [transactions, companyFilter, filteredAccountBalances]);

  const runningBalanceMap = useMemo(() => computePerAccountRunningBalanceMap(transactions), [transactions]);

  // Intercompany loan analysis
  const intercompanyLoans = useMemo(() => {
    const loans: {
      date: string;
      docNo: string;
      from: string;
      to: string;
      amount: number;
      type: 'borrow' | 'repay';
      description: string;
      status: string;
      account?: string;
    }[] = [];

    companyScopedTransactions.forEach(t => {
      const desc = t.description.toLowerCase();
      const isBorrow = desc.includes('ให้กู้ยืม') || desc.includes('เงินให้ยืม') || desc.includes('รับเงินยืม') || desc.includes('รับเงินกู้ยืม');
      const isRepay = desc.includes('คืนเงินยืม') || desc.includes('คืนเงินให้กู้ยืม') || desc.includes('รับเงินคืนกู้ยืม');

      if (isBorrow) {
        loans.push({
          date: t.date,
          docNo: t.docNo,
          from: t.credit > 0 ? t.company : (t.account || 'บัญชีคู่ค้า/กิจการร่วมค้า'),
          to: t.debit > 0 ? t.company : (t.account || 'บัญชีคู่ค้า/กิจการร่วมค้า'),
          amount: Math.max(t.debit, t.credit),
          type: 'borrow',
          description: t.description,
          status: 'เงินยืมหมุนเวียน',
          account: t.account
        });
      } else if (isRepay) {
        loans.push({
          date: t.date,
          docNo: t.docNo,
          from: t.credit > 0 ? t.company : (t.account || 'บัญชีคู่ค้า/กิจการร่วมค้า'),
          to: t.debit > 0 ? t.company : (t.account || 'บัญชีคู่ค้า/กิจการร่วมค้า'),
          amount: Math.max(t.debit, t.credit),
          type: 'repay',
          description: t.description,
          status: 'ชำระคืนเงินยืม',
          account: t.account
        });
      }
    });

    return loans.sort((a, b) => {
      const scoreA = parseDateScore(a.date, a.docNo);
      const scoreB = parseDateScore(b.date, b.docNo);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return (b.docNo || '').localeCompare(a.docNo || '', undefined, { numeric: true });
    });
  }, [companyScopedTransactions]);

  // Intercompany Net Outstanding
  const loanStats = useMemo(() => {
    let totalBorrowed = 0;
    let totalRepaid = 0;
    intercompanyLoans.forEach(l => {
      if (l.type === 'borrow') totalBorrowed += l.amount;
      if (l.type === 'repay') totalRepaid += l.amount;
    });
    return {
      totalBorrowed,
      totalRepaid,
      outstanding: totalBorrowed - totalRepaid
    };
  }, [intercompanyLoans]);

  // Bank Transfer Movements (sorted from newest to oldest)
  const transfers = useMemo(() => {
    return companyScopedTransactions
      .filter(t => 
        t.category.includes('โอนระหว่างบัญชี') || 
        t.description.includes('โอนระหว่างบัญชี') || 
        t.description.includes('โอนเงินระหว่างบัญชี') ||
        t.description.includes('โอนมาจาก') ||
        t.description.includes('รับจาก KTB') ||
        t.description.includes('รับจาก BBL')
      )
      .sort(compareTransactionsDesc);
  }, [companyScopedTransactions]);

  // Total liquidity and overdraft
  const { totalBalance, totalOverdraft, totalNormalCash, totalTransferAmount } = useMemo(() => {
    let balance = 0;
    let od = 0;
    let normal = 0;
    filteredAccountBalances.forEach(a => {
      balance += a.calculatedBalance;
      if (a.calculatedBalance < 0) {
        od += Math.abs(a.calculatedBalance);
      } else {
        normal += a.calculatedBalance;
      }
    });

    const transferVol = transfers.reduce((sum, t) => sum + Math.max(t.debit, t.credit), 0);

    return {
      totalBalance: balance,
      totalOverdraft: od,
      totalNormalCash: normal,
      totalTransferAmount: transferVol
    };
  }, [filteredAccountBalances, transfers]);

  const selectAccountBook = (accountName: string) => {
    setSelectedAccount(accountName);
    setActiveTab('account_tx');
    setSelectedTxIds([]);
    setStatementBalanceInput('');
    setCurrentPage(1);
  };

  const visibleSidebarBooks = useMemo(() => {
    if (!onlyPendingBooks) return filteredAccountBalances;
    return filteredAccountBalances.filter(acc => acc.pendingReconcileCount > 0);
  }, [filteredAccountBalances, onlyPendingBooks]);

  const totalPendingAllBooks = useMemo(
    () => filteredAccountBalances.reduce((sum, acc) => sum + acc.pendingReconcileCount, 0),
    [filteredAccountBalances]
  );

  // Filtered account transactions (when viewing account details)
  const selectedBookMeta = useMemo(
    () => filteredAccountBalances.find(a => a.accountName === selectedAccount),
    [filteredAccountBalances, selectedAccount]
  );

  const accountTransactions = useMemo(() => {
    const base = selectedAccount === 'all'
      ? companyScopedTransactions.slice()
      : companyScopedTransactions.filter(t => matchesBookAccount(t.account, selectedAccount, selectedBookMeta?.accountNumber));
    return base.sort(compareTransactionsDesc);
  }, [companyScopedTransactions, selectedAccount, selectedBookMeta]);

  const accountReconcileStats = useMemo(() => {
    let pendingCount = 0;
    let reconciledCount = 0;
    let totalIn = 0;
    let totalOut = 0;
    let clearedBalance = 0;
    let pendingNet = 0;

    accountTransactions.forEach(t => {
      const debit = t.debit || 0;
      const credit = t.credit || 0;
      const net = debit - credit;
      totalIn += debit;
      totalOut += credit;
      if (t.status === 'reconciled' || t.status === 'cleared') {
        reconciledCount++;
        clearedBalance += net;
      } else {
        pendingCount++;
        pendingNet += net;
      }
    });

    return {
      pendingCount,
      reconciledCount,
      totalCount: accountTransactions.length,
      totalIn,
      totalOut,
      bookBalance: totalIn - totalOut,
      clearedBalance,
      pendingNet
    };
  }, [accountTransactions]);

  const parsedStatementBalance = useMemo(() => {
    const cleaned = statementBalanceInput.replace(/,/g, '').trim();
    if (!cleaned) return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  }, [statementBalanceInput]);

  const statementComparison = useMemo(() => {
    if (parsedStatementBalance === null) return null;
    const diffFromCleared = parsedStatementBalance - accountReconcileStats.clearedBalance;
    const diffFromBook = parsedStatementBalance - accountReconcileStats.bookBalance;
    return {
      actual: parsedStatementBalance,
      diffFromCleared,
      diffFromBook,
      isClearedExact: Math.abs(diffFromCleared) < 0.005,
      isBookExact: Math.abs(diffFromBook) < 0.005
    };
  }, [parsedStatementBalance, accountReconcileStats]);

  const findLinkedDisbursement = (tx: Transaction): Disbursement | undefined => {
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
    if (tx.docNo) {
      const found = disbursements.find(d => d.pvNo === tx.docNo || d.dbmNo === tx.docNo);
      if (found) return found;
    }
    return undefined;
  };

  // Filtered dataset according to active tab and search
  const displayedItems = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const numericTerm = term.replace(/,/g, '');
    const isNumericSearch = /^\d+(\.\d*)?$/.test(numericTerm);

    if (activeTab === 'loans') {
      return intercompanyLoans.filter(l => {
        if (!term) return true;
        if (isNumericSearch && l.amount.toFixed(2).includes(numericTerm)) return true;
        return (
          (l.docNo && l.docNo.toLowerCase().includes(term)) ||
          l.description.toLowerCase().includes(term) ||
          l.from.toLowerCase().includes(term) ||
          l.to.toLowerCase().includes(term)
        );
      });
    }

    if (activeTab === 'transfers') {
      return transfers.filter(t => {
        if (!term) return true;
        const amt = Math.max(t.debit || 0, t.credit || 0);
        if (isNumericSearch && amt.toFixed(2).includes(numericTerm)) return true;
        return (
          (t.docNo && t.docNo.toLowerCase().includes(term)) ||
          t.description.toLowerCase().includes(term) ||
          (t.account && t.account.toLowerCase().includes(term)) ||
          (t.company && t.company.toLowerCase().includes(term))
        );
      });
    }

    // activeTab === 'account_tx'
    return accountTransactions.filter(t => {
      if (reconcileFilter === 'pending' && (t.status === 'reconciled' || t.status === 'cleared')) {
        return false;
      }
      if (reconcileFilter === 'reconciled' && t.status !== 'reconciled' && t.status !== 'cleared') {
        return false;
      }
      if (directionFilter === 'in' && !(t.debit > 0)) return false;
      if (directionFilter === 'out' && !(t.credit > 0)) return false;

      if (!term) return true;
      if (isNumericSearch) {
        const dStr = (t.debit || 0).toFixed(2);
        const cStr = (t.credit || 0).toFixed(2);
        if ((t.debit > 0 && dStr.includes(numericTerm)) || (t.credit > 0 && cStr.includes(numericTerm))) {
          return true;
        }
      }
      return (
        (t.docNo && t.docNo.toLowerCase().includes(term)) ||
        t.description.toLowerCase().includes(term) ||
        (t.category && t.category.toLowerCase().includes(term)) ||
        (t.account && t.account.toLowerCase().includes(term)) ||
        (t.payeeName && t.payeeName.toLowerCase().includes(term))
      );
    });
  }, [activeTab, intercompanyLoans, transfers, accountTransactions, reconcileFilter, directionFilter, searchTerm]);

  // Pagination
  const totalPages = Math.ceil(displayedItems.length / itemsPerPage) || 1;
  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return displayedItems.slice(start, start + itemsPerPage);
  }, [displayedItems, currentPage, itemsPerPage]);

  const pendingOnCurrentPageIds = useMemo(() => {
    if (activeTab !== 'account_tx') return [];
    return (paginatedItems as Transaction[])
      .filter(t => t.status !== 'reconciled' && t.status !== 'cleared')
      .map(t => t.id);
  }, [activeTab, paginatedItems]);

  const selectedTxSummary = useMemo(() => {
    const selectedSet = new Set(selectedTxIds);
    let count = 0;
    let totalIn = 0;
    let totalOut = 0;
    accountTransactions.forEach(t => {
      if (selectedSet.has(t.id)) {
        count++;
        totalIn += t.debit || 0;
        totalOut += t.credit || 0;
      }
    });
    return { count, totalIn, totalOut, net: totalIn - totalOut };
  }, [selectedTxIds, accountTransactions]);

  const toggleTxSelection = (id: string) => {
    setSelectedTxIds(prev => (prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]));
  };

  const toggleSelectPagePending = () => {
    if (pendingOnCurrentPageIds.length === 0) return;
    const allSelected = pendingOnCurrentPageIds.every(id => selectedTxIds.includes(id));
    if (allSelected) {
      const pageSet = new Set(pendingOnCurrentPageIds);
      setSelectedTxIds(prev => prev.filter(id => !pageSet.has(id)));
    } else {
      setSelectedTxIds(prev => Array.from(new Set([...prev, ...pendingOnCurrentPageIds])));
    }
  };

  const handleSingleReconcile = async (tx: Transaction, nextState: boolean) => {
    if (!onReconcileTx || pendingTxId === tx.id) return;
    setPendingTxId(tx.id);
    try {
      await onReconcileTx(tx.id, nextState, auditorDisplayName);
      if (nextState) {
        setSelectedTxIds(prev => prev.filter(id => id !== tx.id));
      }
    } finally {
      setPendingTxId(null);
    }
  };

  const handleConfirmBatchReconcile = async () => {
    if (!canReconcile || selectedTxIds.length === 0 || isBatchProcessing) return;
    setIsBatchProcessing(true);
    try {
      if (onBatchReconcile) {
        await onBatchReconcile(selectedTxIds, auditorDisplayName);
      } else if (onReconcileTx) {
        for (const id of selectedTxIds) {
          await onReconcileTx(id, true, auditorDisplayName);
        }
      }
      setSelectedTxIds([]);
    } finally {
      setIsBatchProcessing(false);
    }
  };

  const hasActiveTxFilters =
    reconcileFilter !== 'all' || directionFilter !== 'all' || searchTerm.trim() !== '';

  const resetTxFilters = () => {
    setReconcileFilter('all');
    setDirectionFilter('all');
    setSearchTerm('');
    setCurrentPage(1);
  };

  const totalAllIncome = filteredAccountBalances.reduce((sum, a) => sum + a.totalIncome, 0);
  const totalAllExpense = filteredAccountBalances.reduce((sum, a) => sum + a.totalExpense, 0);

  return (
    <div className="space-y-4 pb-8">
      {/* Executive Summary KPI Row (Single-Elevation, Tabular Numerals) */}
      {isExecutive ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white p-3.5 rounded-xl border border-slate-200">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium">เงินสด & เงินฝากสุทธิ</span>
              <Wallet className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-1.5 text-lg sm:text-xl font-bold font-mono text-slate-900 tabular-nums">
              {formatCurrency(totalBalance)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              เงินสดบวก {formatCurrency(totalNormalCash)} · {companyFilter === 'all' ? 'ทุกบริษัท' : companyFilter}
            </div>
          </div>

          <div className="bg-white p-3.5 rounded-xl border border-slate-200">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium">ยอดเงินเข้ารวมทุกบัญชี</span>
              <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="mt-1.5 text-lg sm:text-xl font-bold font-mono text-emerald-700 tabular-nums">
              {formatCurrency(filteredAccountBalances.reduce((sum, a) => sum + a.totalIncome, 0))}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              เงินเข้าสะสมตามสมุดบัญชี
            </div>
          </div>

          <div className="bg-white p-3.5 rounded-xl border border-slate-200">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium">ยอดเงินออกรวมทุกบัญชี</span>
              <ArrowUpRight className="w-4 h-4 text-rose-600" />
            </div>
            <div className="mt-1.5 text-lg sm:text-xl font-bold font-mono text-rose-700 tabular-nums">
              {formatCurrency(filteredAccountBalances.reduce((sum, a) => sum + a.totalExpense, 0))}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              เงินออกสะสมตามสมุดบัญชี
            </div>
          </div>

          <div className="bg-white p-3.5 rounded-xl border border-slate-200">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium">
                {totalOverdraft > 0 ? 'วงเงิน OD ที่เบิกใช้' : 'รายการรอชน Statement'}
              </span>
              {totalOverdraft > 0 ? (
                <TrendingDown className="w-4 h-4 text-amber-600" />
              ) : (
                <Clock className="w-4 h-4 text-amber-600" />
              )}
            </div>
            <div className={`mt-1.5 text-lg sm:text-xl font-bold font-mono tabular-nums ${
              totalOverdraft > 0 || totalPendingAllBooks > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}>
              {totalOverdraft > 0
                ? formatCurrency(totalOverdraft)
                : totalPendingAllBooks > 0
                ? `${totalPendingAllBooks.toLocaleString()} รายการ`
                : 'ครบทุกรายการ'}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              {totalOverdraft > 0
                ? `เบิกเกินบัญชี · รอชน Statement ${totalPendingAllBooks} รายการ`
                : totalPendingAllBooks > 0
                ? 'คลิกกรองเฉพาะบัญชีรอชนได้ทางด้านล่าง'
                : 'ไม่มีภาระ OD และตรง Statement ครบ'}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900">
              ยอดเงินคงเหลือและสรุปสภาพคล่องจำกัดเฉพาะสิทธิ์ผู้บริหาร
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              สามารถเลือกสมุดบัญชีทางซ้ายเพื่อตรวจสอบรายการเดินบัญชีและสถานะการชน Statement ได้ตามปกติ
            </div>
          </div>
        </div>
      )}

      {/* Primary Master-Detail Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* LEFT PANE: Bank Books Selector */}
          <aside className="lg:col-span-5 xl:col-span-4 bg-white rounded-xl border border-slate-200 overflow-hidden lg:sticky lg:top-4">
            <div className="px-3.5 py-2.5 border-b border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold text-slate-900 whitespace-nowrap shrink-0">
                  สมุดบัญชีธนาคาร
                </h2>

                {/* Company Filter inline with Bank Books Title */}
                <div className="relative flex-1 min-w-0 max-w-[240px]">
                  <Building2 className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute left-2 top-1/2 -translate-y-1/2" />
                  <select
                    value={companyFilter}
                    onChange={(e) => {
                      setCompanyFilter(e.target.value);
                      setSelectedAccount('all');
                      setSelectedTxIds([]);
                      setStatementBalanceInput('');
                      setCurrentPage(1);
                    }}
                    aria-label="กรองตามนิติบุคคล"
                    className="w-full appearance-none pl-7 pr-7 h-7 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 cursor-pointer truncate"
                  >
                    <option value="all">ทุกนิติบุคคล / กิจการร่วมค้า</option>
                    {masterData.companies
                      .filter(c => c.isActive !== false)
                      .map(c => (
                        <option key={c.id} value={c.code}>
                          [{c.code}] {c.name}
                        </option>
                      ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              {totalPendingAllBooks > 0 && (
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setOnlyPendingBooks(prev => !prev)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      onlyPendingBooks
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-amber-700 border-amber-200 hover:bg-amber-50'
                    }`}
                  >
                    เฉพาะรอชน
                  </button>
                </div>
              )}
            </div>

            <div className="divide-y divide-slate-100 max-h-[460px] lg:max-h-[680px] overflow-y-auto">
              {/* All Accounts Combined Option */}
              <button
                type="button"
                onClick={() => selectAccountBook('all')}
                className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                  selectedAccount === 'all'
                    ? 'bg-blue-50/70'
                    : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                      selectedAccount === 'all'
                        ? 'bg-[#005aa9] text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}>
                      <Layers className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className={`text-xs font-bold leading-snug ${
                        selectedAccount === 'all' ? 'text-[#005aa9]' : 'text-slate-900'
                      }`}>
                        ทุกบัญชีรวมกัน
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1 flex-wrap">
                        {totalPendingAllBooks > 0 ? (
                          <span className="font-medium text-amber-700">รอชน {totalPendingAllBooks}</span>
                        ) : (
                          <span className="font-medium text-emerald-700">ตรงครบ</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {isExecutive ? (
                    <div className="shrink-0 text-right space-y-0.5 text-[11px] font-mono tabular-nums leading-tight">
                      <div className="flex items-center justify-end gap-2">
                        <span className="text-[11px] font-sans text-slate-500">รับ</span>
                        <span className="font-semibold text-emerald-700">{formatCurrency(totalAllIncome)}</span>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <span className="text-[11px] font-sans text-slate-500">จ่าย</span>
                        <span className="font-semibold text-rose-700">{formatCurrency(totalAllExpense)}</span>
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-0.5 border-t border-slate-100">
                        <span className="text-[11px] font-sans text-slate-600">คงเหลือ</span>
                        <span className={`font-bold ${totalBalance < 0 ? 'text-amber-700' : 'text-slate-900'}`}>
                          {formatCurrency(totalBalance)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <span className="shrink-0 text-[11px] font-mono text-slate-500 mt-0.5">
                      ••••
                    </span>
                  )}
                </div>
              </button>

              {visibleSidebarBooks.length === 0 ? (
                <div className="py-8 px-4 text-center text-xs text-slate-500">
                  ไม่มีบัญชีที่มียอดรอชน Statement
                </div>
              ) : (
                visibleSidebarBooks.map((acc, idx) => {
                  const isSelected = selectedAccount === acc.accountName;
                  const isOverdraft = acc.calculatedBalance < 0;
                  const compMeta = findMasterCompany(acc.company);

                  return (
                    <button
                      key={`${acc.accountName}-${idx}`}
                      type="button"
                      onClick={() => selectAccountBook(acc.accountName)}
                      className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                        isSelected ? 'bg-blue-50/75' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2 min-w-0 flex-1">
                          <span className={`px-1.5 h-6 min-w-[36px] rounded flex items-center justify-center text-[11px] font-bold text-white shrink-0 mt-0.5 ${
                            acc.shortBadge === 'KTSV'
                              ? 'bg-teal-700'
                              : acc.shortBadge === 'KTB'
                              ? 'bg-[#005aa9]'
                              : acc.shortBadge === 'BBL'
                              ? 'bg-[#1e3a8a]'
                              : acc.shortBadge === 'KBANK'
                              ? 'bg-[#138f2d]'
                              : acc.shortBadge === 'SCB'
                              ? 'bg-[#4e2a84]'
                              : 'bg-slate-700'
                          }`}>
                            {acc.shortBadge}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-xs font-semibold leading-snug line-clamp-2 ${
                                isSelected ? 'text-[#005aa9]' : 'text-slate-900'
                              }`}
                              title={acc.accountName}
                            >
                              {acc.accountName}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1 flex-wrap">
                              <span>{compMeta.code || acc.company}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {acc.accountNumber && acc.accountNumber !== '-' && !acc.accountName.includes(acc.accountNumber)
                                  ? acc.accountNumber
                                  : acc.type}
                              </span>
                              <span aria-hidden="true">·</span>
                              {acc.txCount === 0 ? (
                                <span className="text-slate-500">ไม่มีรายการ</span>
                              ) : acc.pendingReconcileCount > 0 ? (
                                <span className="font-medium text-amber-700">รอชน {acc.pendingReconcileCount}</span>
                              ) : (
                                <span className="font-medium text-emerald-700">ตรงครบ</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {isExecutive ? (
                          <div className="shrink-0 text-right space-y-0.5 text-[11px] font-mono tabular-nums leading-tight">
                            <div className="flex items-center justify-end gap-2">
                              <span className="text-[11px] font-sans text-slate-500">รับ</span>
                              <span className="font-semibold text-emerald-700">{formatCurrency(acc.totalIncome)}</span>
                            </div>
                            <div className="flex items-center justify-end gap-2">
                              <span className="text-[11px] font-sans text-slate-500">จ่าย</span>
                              <span className="font-semibold text-rose-700">{formatCurrency(acc.totalExpense)}</span>
                            </div>
                            <div className="flex items-center justify-end gap-2 pt-0.5 border-t border-slate-100">
                              <span className="text-[11px] font-sans text-slate-600">คงเหลือ</span>
                              <span className={`font-bold ${isOverdraft ? 'text-amber-700' : 'text-slate-900'}`}>
                                {formatCurrency(acc.calculatedBalance)}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <span className="shrink-0 text-[11px] font-mono text-slate-500 mt-0.5">
                            ••••
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* RIGHT PANE: Statement Reconciliation & Ledger Workspace */}
          <section className="lg:col-span-7 xl:col-span-8 bg-white rounded-xl border border-slate-200 overflow-hidden min-w-0">
            {/* Workspace Header + Tabs */}
            <div className="px-4 py-3 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-bold text-slate-900 truncate">
                    {selectedAccount === 'all'
                      ? 'ความเคลื่อนไหวทุกสมุดบัญชีรวมกัน'
                      : selectedAccount}
                  </h2>
                  {selectedAccount !== 'all' && (
                    <button
                      type="button"
                      onClick={() => selectAccountBook('all')}
                      className="text-[11px] font-medium text-[#005aa9] hover:underline cursor-pointer shrink-0"
                    >
                      ดูทุกบัญชี
                    </button>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                  {selectedBookMeta ? (
                    <>
                      <span>{selectedBookMeta.type}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{selectedBookMeta.accountNumber || '-'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{findMasterCompany(selectedBookMeta.company).name || selectedBookMeta.company}</span>
                    </>
                  ) : (
                    <span>รวมทุกรายการเคลื่อนไหวและกระทบยอด Statement ในขอบเขตที่เลือก</span>
                  )}
                </div>
              </div>

              {/* Mode Tabs & Quick Non-DBM GL Actions */}
              <div className="flex items-center gap-2 flex-wrap justify-end">
                {isExecutive && onOpenNewTx && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenNewTx(
                          'expense',
                          companyFilter !== 'all' ? companyFilter : selectedBookMeta?.company,
                          selectedAccount !== 'all' ? selectedAccount : undefined
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-rose-600 hover:bg-rose-700 text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
                      title="บันทึกรายจ่ายนอกใบขอตั้งเบิก (เช่น ค่าธรรมเนียม, ดอกเบี้ย OD) เข้าสมุดรายรับ-รายจ่าย (GL) ทันที"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      <span>รายจ่ายนอกใบขอตั้งเบิก</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenNewTx(
                          'income',
                          companyFilter !== 'all' ? companyFilter : selectedBookMeta?.company,
                          selectedAccount !== 'all' ? selectedAccount : undefined
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#009540] hover:bg-emerald-700 text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
                      title="บันทึกรายรับ (เช่น รับค่างวด, ดอกเบี้ยรับ, โอนรับ) เข้าสมุดรายรับ-รายจ่าย (GL) ทันที"
                    >
                      <ArrowDownLeft className="w-3.5 h-3.5" />
                      <span>บันทึกรายรับ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenNewTx(
                          'transfer',
                          companyFilter !== 'all' ? companyFilter : selectedBookMeta?.company,
                          selectedAccount !== 'all' ? selectedAccount : undefined
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#005aa9] hover:bg-[#004887] text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
                      title="โอนเงินระหว่างบัญชีภายในบริษัท (TR)"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>โอนระหว่างบัญชี</span>
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs font-semibold shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => { setActiveTab('account_tx'); setCurrentPage(1); }}
                    className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                      activeTab === 'account_tx'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5 text-[#009540]" />
                    <span>ชนสเตทเมนต์</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setActiveTab('transfers'); setCurrentPage(1); }}
                    className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                      activeTab === 'transfers'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5 text-[#005aa9]" />
                    <span>โอนระหว่างบัญชี</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setActiveTab('loans'); setCurrentPage(1); }}
                    className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                      activeTab === 'loans'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                    <span>เงินกู้ยืมในเครือ</span>
                  </button>
                </div>
              </div>
            </div>

            {/* TAB 1 (Primary): Account Movements & Statement Reconciliation */}
            {activeTab === 'account_tx' && (
              <div>
                {/* Statement Balance Comparison Strip (Executive & Specific Bank Account Selected) */}
                {isExecutive && selectedAccount !== 'all' && (
                  <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                    <div className="md:col-span-7 grid grid-cols-3 gap-3">
                      <div>
                        <div className="text-[11px] text-slate-500">ยอดคงเหลือตามระบบ</div>
                        <div className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                          accountReconcileStats.bookBalance < 0 ? 'text-amber-700' : 'text-slate-900'
                        }`}>
                          {formatCurrency(accountReconcileStats.bookBalance)}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                          เข้า +{formatCurrency(accountReconcileStats.totalIn)} · ออก -{formatCurrency(accountReconcileStats.totalOut)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">ยอดที่ชนแล้ว (Cleared)</div>
                        <div className="text-sm font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                          {formatCurrency(accountReconcileStats.clearedBalance)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">
                          รอชน ({accountReconcileStats.pendingCount} รายการ)
                        </div>
                        <div className="text-sm font-bold font-mono tabular-nums text-amber-700 mt-0.5">
                          {formatCurrency(accountReconcileStats.pendingNet)}
                        </div>
                      </div>
                    </div>

                    {/* Interactive Statement Closing Balance Checker */}
                    <div className="md:col-span-5 flex flex-col gap-1">
                      <label className="text-[11px] font-medium text-slate-600 flex items-center gap-1">
                        <Calculator className="w-3 h-3 text-slate-500" />
                        <span>กรอกยอดคงเหลือใน Statement จริงเพื่อเทียบ</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="เช่น 154,230.50"
                          value={statementBalanceInput}
                          onChange={(e) => setStatementBalanceInput(e.target.value)}
                          className="w-full px-2.5 h-8 bg-white border border-slate-200 rounded-lg text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005aa9]"
                        />
                        {statementBalanceInput && (
                          <button
                            type="button"
                            onClick={() => setStatementBalanceInput('')}
                            aria-label="ล้างยอด Statement"
                            className="p-1.5 h-8 w-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-800 cursor-pointer flex items-center justify-center shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {statementComparison && (
                        <div className="text-[11px] flex items-center justify-between gap-2 flex-wrap">
                          {statementComparison.isClearedExact ? (
                            <span className="font-semibold text-emerald-700 flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#009540]" />
                              <span>ตรงกับยอดที่ชน Statement แล้วพอดี</span>
                            </span>
                          ) : statementComparison.isBookExact ? (
                            <span className="font-semibold text-[#005aa9]">
                              ยอดรวมในระบบตรง Statement แล้ว · เหลือกดยืนยันรายการรอชน
                            </span>
                          ) : (
                            <>
                              <span className="font-medium text-amber-800 font-mono tabular-nums">
                                ผลต่างจากที่ชนแล้ว: {statementComparison.diffFromCleared > 0 ? '+' : ''}
                                {formatCurrency(statementComparison.diffFromCleared)}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const absDiff = Math.abs(statementComparison.diffFromCleared);
                                  setReconcileFilter('pending');
                                  setDirectionFilter('all');
                                  setSearchTerm(Number.isInteger(absDiff) ? String(absDiff) : absDiff.toFixed(2));
                                  setCurrentPage(1);
                                }}
                                className="font-semibold text-[#005aa9] hover:underline cursor-pointer shrink-0"
                              >
                                หายอดนี้
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Filter & Search Toolbar */}
                <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Reconcile Status Filter */}
                    <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs">
                      <button
                        type="button"
                        onClick={() => { setReconcileFilter('all'); setCurrentPage(1); }}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          reconcileFilter === 'all'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        ทั้งหมด
                      </button>
                      <button
                        type="button"
                        onClick={() => { setReconcileFilter('pending'); setCurrentPage(1); }}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          reconcileFilter === 'pending'
                            ? 'bg-amber-600 text-white'
                            : 'text-amber-800 hover:bg-amber-50'
                        }`}
                      >
                        รอชน
                      </button>
                      <button
                        type="button"
                        onClick={() => { setReconcileFilter('reconciled'); setCurrentPage(1); }}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          reconcileFilter === 'reconciled'
                            ? 'bg-[#009540] text-white'
                            : 'text-emerald-800 hover:bg-emerald-50'
                        }`}
                      >
                        ตรงแล้ว
                      </button>
                    </div>

                    {/* Direction Filter */}
                    <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs">
                      <button
                        type="button"
                        onClick={() => { setDirectionFilter('all'); setCurrentPage(1); }}
                        className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          directionFilter === 'all'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        เข้า/ออก
                      </button>
                      <button
                        type="button"
                        onClick={() => { setDirectionFilter('in'); setCurrentPage(1); }}
                        className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          directionFilter === 'in'
                            ? 'bg-white text-emerald-700 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        เงินเข้า
                      </button>
                      <button
                        type="button"
                        onClick={() => { setDirectionFilter('out'); setCurrentPage(1); }}
                        className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          directionFilter === 'out'
                            ? 'bg-white text-rose-700 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        เงินออก
                      </button>
                    </div>

                    {hasActiveTxFilters && (
                      <button
                        type="button"
                        onClick={resetTxFilters}
                        className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>ล้างตัวกรอง</span>
                      </button>
                    )}
                  </div>

                  {/* Search Input (supports docNo, payee, description, or numeric amount) */}
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      aria-label="ค้นหารายการในสมุดบัญชี"
                      placeholder="ค้นหาเลขเอกสาร, คู่ค้า, หรือยอดเงิน..."
                      value={searchTerm}
                      onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                      className="w-full pl-8 pr-7 h-8 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#005aa9]"
                    />
                    {searchTerm && (
                      <button
                        type="button"
                        onClick={() => { setSearchTerm(''); setCurrentPage(1); }}
                        aria-label="ล้างคำค้นหา"
                        className="absolute right-2 top-2 text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Batch Reconciliation Action Bar */}
                {canReconcile && selectedTxSummary.count > 0 && (
                  <div className="px-4 py-2.5 bg-emerald-50/80 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-3 flex-wrap text-emerald-950">
                      <span className="font-bold">
                        เลือกไว้ {selectedTxSummary.count} รายการ
                      </span>
                      <span className="text-slate-600 font-mono tabular-nums">
                        {selectedTxSummary.totalIn > 0 && `เข้า +${formatCurrency(selectedTxSummary.totalIn)} `}
                        {selectedTxSummary.totalOut > 0 && `ออก -${formatCurrency(selectedTxSummary.totalOut)} `}
                        (สุทธิ {selectedTxSummary.net >= 0 ? '+' : ''}{formatCurrency(selectedTxSummary.net)})
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSelectedTxIds([])}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-white cursor-pointer whitespace-nowrap"
                      >
                        ยกเลิกที่เลือก
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmBatchReconcile}
                        disabled={isBatchProcessing}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#009540] hover:bg-emerald-700 disabled:opacity-60 text-white transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>
                          {isBatchProcessing
                            ? 'กำลังบันทึก...'
                            : `ยืนยันตรง Statement (${selectedTxSummary.count} รายการ)`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Movements Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                        {canReconcile && (
                          <th className="py-2.5 pl-4 pr-2 w-8">
                            <input
                              type="checkbox"
                              checked={
                                pendingOnCurrentPageIds.length > 0 &&
                                pendingOnCurrentPageIds.every(id => selectedTxIds.includes(id))
                              }
                              disabled={pendingOnCurrentPageIds.length === 0}
                              onChange={toggleSelectPagePending}
                              title="เลือกรายการรอชนทั้งหมดในหน้านี้"
                              aria-label="เลือกรายการรอชนทั้งหมดในหน้านี้"
                              className="rounded border-slate-300 text-[#009540] focus:ring-[#009540] cursor-pointer disabled:opacity-40"
                            />
                          </th>
                        )}
                        <th className="py-2.5 px-3">วันที่ / เอกสาร</th>
                        <th className="py-2.5 px-3">คู่ค้า / ผู้รับเงิน</th>
                        <th className="py-2.5 px-3">รายละเอียดรายการ</th>
                        <th className="py-2.5 px-3 text-right">เงินเข้า</th>
                        <th className="py-2.5 px-3 text-right">เงินออก</th>
                        <th className="py-2.5 px-3 text-right">คงเหลือสมุด</th>
                        <th className="py-2.5 px-3 text-center">ชน Statement</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {paginatedItems.length === 0 ? (
                        <tr>
                          <td colSpan={canReconcile ? 8 : 7} className="py-10 text-center text-slate-500">
                            <div>ไม่พบรายการเคลื่อนไหวตามเงื่อนไขที่เลือก</div>
                            {hasActiveTxFilters && (
                              <button
                                type="button"
                                onClick={resetTxFilters}
                                className="mt-2 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                แสดงรายการทั้งหมดของบัญชีนี้
                              </button>
                            )}
                          </td>
                        </tr>
                      ) : (
                        (paginatedItems as Transaction[]).map((tx) => {
                          const isReconciled = tx.status === 'reconciled' || tx.status === 'cleared';
                          const accBal = runningBalanceMap.get(tx.id);
                          const linkedDbm = findLinkedDisbursement(tx);
                          const isChecked = selectedTxIds.includes(tx.id);
                          const isSavingRow = pendingTxId === tx.id;

                          return (
                            <tr
                              key={tx.id}
                              className={`transition-colors ${
                                isChecked
                                  ? 'bg-emerald-50/50'
                                  : isReconciled
                                  ? 'hover:bg-slate-50/70'
                                  : 'hover:bg-blue-50/30'
                              }`}
                            >
                              {canReconcile && (
                                <td className="py-2.5 pl-4 pr-2 align-top">
                                  {!isReconciled ? (
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={() => toggleTxSelection(tx.id)}
                                      aria-label={`เลือกรายการ ${tx.docNo || tx.description}`}
                                      className="mt-0.5 rounded border-slate-300 text-[#009540] focus:ring-[#009540] cursor-pointer"
                                    />
                                  ) : (
                                    <span className="inline-block w-3.5" aria-hidden="true" />
                                  )}
                                </td>
                              )}
                              <td className="py-2.5 px-3 align-top whitespace-nowrap">
                                <div className="font-medium text-slate-900 tabular-nums">{tx.date}</div>
                                <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                                  {tx.docNo || '-'}
                                </div>
                                {linkedDbm && onViewDisbursement && (
                                  <button
                                    type="button"
                                    onClick={() => onViewDisbursement(linkedDbm)}
                                    className="mt-0.5 text-[11px] font-medium text-[#005aa9] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                                  >
                                    <FileText className="w-3 h-3" />
                                    <span>ดูใบขอตั้งเบิก / ใบสำคัญจ่าย (PV)</span>
                                  </button>
                                )}
                                {!linkedDbm && tx.paymentSlipUrl && (
                                  <a
                                    href={tx.paymentSlipUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="mt-0.5 text-[11px] font-medium text-[#005aa9] hover:underline inline-flex items-center gap-0.5"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    <span>ดูสลิป</span>
                                  </a>
                                )}
                              </td>
                              <td className="py-2.5 px-3 align-top whitespace-normal min-w-[145px] max-w-[200px]">
                                <div className="font-semibold text-slate-900 leading-snug" title={tx.payeeName || '-'}>
                                  {tx.payeeName || '-'}
                                </div>
                                {selectedAccount === 'all' && tx.account && (
                                  <div className="text-[11px] text-slate-500 font-mono truncate mt-0.5" title={tx.account}>
                                    {tx.account}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 align-top whitespace-normal min-w-[190px] max-w-md">
                                <div className="text-slate-800 font-medium leading-snug line-clamp-2" title={tx.description}>
                                  {tx.description}
                                </div>
                                {tx.category && (
                                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                                    หมวด: {tx.category}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                                {tx.debit > 0 ? formatCurrency(tx.debit) : '-'}
                              </td>
                              <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums font-semibold text-rose-700 whitespace-nowrap">
                                {tx.credit > 0 ? formatCurrency(tx.credit) : '-'}
                              </td>
                              <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                                {isExecutive
                                  ? (accBal !== undefined ? formatCurrency(accBal) : '-')
                                  : '••••'}
                              </td>
                              <td className="py-2.5 px-3 align-top text-center whitespace-nowrap">
                                {isReconciled ? (
                                  <div className="inline-flex flex-col items-center gap-0.5">
                                    <span
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700"
                                      title={tx.reconciledBy ? `ยืนยันโดย ${tx.reconciledBy}` : undefined}
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5 text-[#009540]" />
                                      <span>ตรงแล้ว</span>
                                    </span>
                                    {canReconcile && (
                                      <button
                                        type="button"
                                        disabled={isSavingRow}
                                        onClick={() => handleSingleReconcile(tx, false)}
                                        className="text-[11px] text-slate-500 hover:text-rose-600 hover:underline cursor-pointer disabled:opacity-50"
                                      >
                                        {isSavingRow ? 'กำลังบันทึก...' : 'ยกเลิก'}
                                      </button>
                                    )}
                                  </div>
                                ) : canReconcile ? (
                                  <button
                                    type="button"
                                    disabled={isSavingRow}
                                    onClick={() => handleSingleReconcile(tx, true)}
                                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-emerald-600/30 bg-emerald-50 text-emerald-800 hover:bg-[#009540] hover:text-white hover:border-[#009540] transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 disabled:opacity-50"
                                    title="กดยืนยันว่ารายการนี้ตรงกับ Statement ธนาคาร"
                                  >
                                    <Check className="w-3 h-3" />
                                    <span>{isSavingRow ? 'บันทึก...' : 'ยืนยันตรง'}</span>
                                  </button>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-700">
                                    <Clock className="w-3 h-3" />
                                    <span>รอตรวจ</span>
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 2: Inter-Account Transfers */}
            {activeTab === 'transfers' && (
              <div>
                <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="text-slate-600">
                    รายการโอนระหว่างบัญชี
                    {isExecutive && (
                      <span className="ml-2 font-mono tabular-nums font-semibold text-slate-900">
                        · มูลค่าหมุนเวียนรวม {formatCurrency(totalTransferAmount)}
                      </span>
                    )}
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      aria-label="ค้นหารายการโอนระหว่างบัญชี"
                      placeholder="ค้นหาเลขเอกสาร, บัญชี, ยอดเงิน..."
                      value={searchTerm}
                      onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                      className="w-full pl-8 pr-3 h-8 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#005aa9]"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                        <th className="py-2.5 px-3">วันที่</th>
                        <th className="py-2.5 px-3">เลขที่เอกสาร</th>
                        <th className="py-2.5 px-3">บัญชีธนาคาร</th>
                        <th className="py-2.5 px-3">รายละเอียดการโอนย้ายเงิน</th>
                        <th className="py-2.5 px-3 text-right">จำนวนเงินโอน</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {paginatedItems.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-slate-500">
                            ไม่พบรายการโอนระหว่างบัญชีตามเงื่อนไขที่ค้นหา
                          </td>
                        </tr>
                      ) : (
                        (paginatedItems as typeof transfers).map((tx) => (
                          <tr key={tx.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 whitespace-nowrap font-medium text-slate-900 tabular-nums">{tx.date}</td>
                            <td className="py-2.5 px-3 whitespace-nowrap font-mono text-slate-600">{tx.docNo || '-'}</td>
                            <td className="py-2.5 px-3 max-w-xs truncate font-medium text-slate-800">{tx.account}</td>
                            <td className="py-2.5 px-3 whitespace-normal text-slate-700">{tx.description}</td>
                            <td className="py-2.5 px-3 text-right font-bold font-mono tabular-nums text-[#005aa9] whitespace-nowrap">
                              {formatCurrency(Math.max(tx.debit, tx.credit))}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 3: Intercompany Loans */}
            {activeTab === 'loans' && (
              <div>
                <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-4 flex-wrap font-mono tabular-nums">
                    <span className="text-slate-600 font-sans">
                      กู้ยืมรวม <strong className="font-mono text-slate-900">{formatCurrency(loanStats.totalBorrowed)}</strong>
                    </span>
                    <span className="text-slate-600 font-sans">
                      คืนแล้ว <strong className="font-mono text-emerald-700">{formatCurrency(loanStats.totalRepaid)}</strong>
                    </span>
                    <span className="text-slate-600 font-sans">
                      คงค้างสุทธิ <strong className="font-mono text-amber-700">{formatCurrency(loanStats.outstanding)}</strong>
                    </span>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      aria-label="ค้นหารายการเงินกู้ยืมในเครือ"
                      placeholder="ค้นหาเอกสาร, รายละเอียด..."
                      value={searchTerm}
                      onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                      className="w-full pl-8 pr-3 h-8 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#005aa9]"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                        <th className="py-2.5 px-3">วันที่</th>
                        <th className="py-2.5 px-3">เลขที่เอกสาร</th>
                        <th className="py-2.5 px-3">ประเภท</th>
                        <th className="py-2.5 px-3">รายละเอียดเงินยืม / คืนเงิน</th>
                        <th className="py-2.5 px-3 text-right">จำนวนเงิน</th>
                        <th className="py-2.5 px-3 text-center">สถานะ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {paginatedItems.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-slate-500">
                            ไม่พบรายการเงินกู้ยืมตามเงื่อนไขที่ค้นหา
                          </td>
                        </tr>
                      ) : (
                        (paginatedItems as typeof intercompanyLoans).map((loan, idx) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 whitespace-nowrap font-medium text-slate-900 tabular-nums">{loan.date}</td>
                            <td className="py-2.5 px-3 whitespace-nowrap font-mono text-slate-600">{loan.docNo || '-'}</td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                                loan.type === 'borrow' ? 'text-amber-700' : 'text-emerald-700'
                              }`}>
                                {loan.type === 'borrow' ? (
                                  <ArrowDownLeft className="w-3.5 h-3.5" />
                                ) : (
                                  <ArrowUpRight className="w-3.5 h-3.5" />
                                )}
                                <span>{loan.type === 'borrow' ? 'เงินกู้ยืมเข้า' : 'คืนเงินกู้ยืม'}</span>
                              </span>
                            </td>
                            <td className="py-2.5 px-3 whitespace-normal font-medium text-slate-800">
                              {loan.description}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold font-mono tabular-nums text-slate-900 whitespace-nowrap">
                              {formatCurrency(loan.amount)}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                <span>{loan.status}</span>
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Bottom Pagination */}
            {totalPages > 1 && (
              <div className="px-4 py-3 bg-white border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 font-mono tabular-nums">
                  หน้า {currentPage} / {totalPages}
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCurrentPage(p => Math.max(p - 1, 1))}
                    disabled={currentPage === 1}
                    aria-label="หน้าก่อนหน้า"
                    className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4 text-slate-600" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentPage(p => Math.min(p + 1, totalPages))}
                    disabled={currentPage === totalPages}
                    aria-label="หน้าถัดไป"
                    className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4 text-slate-600" />
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
    </div>
  );
}


