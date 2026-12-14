import { useMemo } from 'react';
import { Transaction, Disbursement, TodoTask, ViewTab, UserRole } from '../types';
import { ReportSubTab } from './ReportsView';
import { 
  formatCurrency, 
  computeAccountBalances,
  matchesCompanyFilter,
  extractRealCompanyOptions,
  categorizeTransaction,
  compareTransactionsDesc,
  isTransferTransaction,
  isInitialBalanceTransaction,
  isLoanOrFinancingTransaction,
  isBalanceSheetNonOperatingTransaction
} from '../utils/accounting';
import { computeAllPlanSummaries } from '../utils/planForecastUtils';
import { useMasterData } from '../services/masterDataService';
import { 
  FileSpreadsheet, 
  CreditCard, 
  Clock, 
  ArrowRight,
  Building2,
  Calendar,
  BookOpen,
  Receipt,
  Wallet,
  Landmark,
  TrendingUp,
  TrendingDown,
  Layers,
  Lock,
  PieChart,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  FolderKanban,
  ReceiptText,
  BarChart3,
  CheckSquare
} from 'lucide-react';

interface DashboardViewProps {
  transactions: Transaction[];
  disbursements?: Disbursement[];
  todoTasks?: TodoTask[];
  userRole?: UserRole;
  onNavigateTab: (tab: ViewTab) => void;
  onOpenPendingApprovals?: () => void;
  onOpenReportsTab?: (subTab: ReportSubTab) => void;
  onFilterProject?: (projectName: string) => void;
  onRescheduleDisbursement?: (id: string, newDueDate: string, reason: string, rescheduledBy: string) => void;
}

export function DashboardView({ 
  transactions = [],
  disbursements = [], 
  todoTasks = [],
  userRole = 'executive',
  onNavigateTab,
  onOpenPendingApprovals,
  onOpenReportsTab,
}: DashboardViewProps) {
  const isExecutive = userRole === 'admin' || userRole === 'manager' || userRole === 'executive';
  const masterData = useMasterData();

  // 1. High-Level Treasury & Cash Position (Calculated from GL transactions)
  const accountBalances = useMemo(() => computeAccountBalances(transactions), [transactions]);
  const totalCash = useMemo(() => accountBalances.reduce((sum, a) => sum + a.calculatedBalance, 0), [accountBalances]);
  const totalIn = useMemo(() => accountBalances.reduce((sum, a) => sum + a.totalIncome, 0), [accountBalances]);
  const totalOut = useMemo(() => accountBalances.reduce((sum, a) => sum + a.totalExpense, 0), [accountBalances]);
  const pendingReconcileCount = useMemo(
    () => transactions.filter(t => t.status !== 'reconciled' && t.status !== 'cleared').length,
    [transactions]
  );

  // 1.5 Per-account pending reconciliation counts
  const accountPendingMap = useMemo(() => {
    const map = new Map<string, number>();
    transactions.forEach(t => {
      const acc = (t.account || 'บัญชีเงินสด/ทั่วไป').trim();
      if (t.status !== 'reconciled' && t.status !== 'cleared') {
        map.set(acc, (map.get(acc) || 0) + 1);
      }
    });
    return map;
  }, [transactions]);

  // 2. High-Level Disbursement Workflow Metrics
  const disbursementMetrics = useMemo(() => {
    const pendingReview = disbursements.filter(d => d.status === 'pending_review');
    const approved = disbursements.filter(d => d.status === 'approved' || d.status === 'pending');
    const paid = disbursements.filter(d => d.status === 'paid');

    const pendingReviewAmount = pendingReview.reduce((sum, d) => sum + (d.totalAmount || 0), 0);
    const approvedAmount = approved.reduce((sum, d) => sum + (d.totalAmount || 0), 0);
    const paidAmount = paid.reduce((sum, d) => sum + (d.transferAmount || d.totalAmount || 0), 0);

    return {
      pendingReviewCount: pendingReview.length,
      pendingReviewAmount,
      approvedCount: approved.length,
      approvedAmount,
      paidCount: paid.length,
      paidAmount,
      totalCount: disbursements.length
    };
  }, [disbursements]);

  // 3. High-Level Corporate Tasks & Commitments
  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const planSummariesMap = useMemo(
    () => computeAllPlanSummaries(todoTasks, disbursements, transactions, todayStr),
    [todoTasks, disbursements, transactions, todayStr]
  );

  const tasksSummary = useMemo(() => {
    const pending = todoTasks.filter(t => {
      const ps = planSummariesMap.get(t.id);
      return ps ? !ps.isEffectivelyCompleted : !t.completed;
    });
    const urgent = pending.filter(t => t.priority === 'urgent');
    const overdue = pending.filter(t => {
      const ps = planSummariesMap.get(t.id);
      return ps ? ps.isOverdue : (t.dueDate || '') < todayStr;
    });
    const pendingExpenseAmount = pending.reduce((sum, t) => {
      if (t.type === 'income') return sum;
      const ps = planSummariesMap.get(t.id);
      return sum + (ps ? ps.remainingAmount : Number(t.amount || 0));
    }, 0);
    const pendingIncomeAmount = pending.reduce((sum, t) => {
      if (t.type !== 'income') return sum;
      const ps = planSummariesMap.get(t.id);
      return sum + (ps ? ps.remainingAmount : Number(t.amount || 0));
    }, 0);

    const priorityRank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
    const upcoming = [...pending]
      .sort((a, b) => {
        const dA = planSummariesMap.get(a.id)?.dueIso || a.dueDate || '9999-99-99';
        const dB = planSummariesMap.get(b.id)?.dueIso || b.dueDate || '9999-99-99';
        if (dA !== dB) return dA.localeCompare(dB);
        return (priorityRank[a.priority] ?? 3) - (priorityRank[b.priority] ?? 3);
      })
      .slice(0, 5);

    return {
      pendingCount: pending.length,
      urgentCount: urgent.length,
      overdueCount: overdue.length,
      pendingExpenseAmount,
      pendingIncomeAmount,
      upcoming
    };
  }, [todoTasks, planSummariesMap, todayStr]);

  // 3.5 Latest GL Entries for Executive Quick Inspection
  const recentLedgerEntries = useMemo(() => {
    return [...transactions].sort(compareTransactionsDesc).slice(0, 5);
  }, [transactions]);

  // 4. Financial Summary by Legal Entity (ดึงจากฐานข้อมูลจริง 100%)
  const entityPerformance = useMemo(() => {
    const entities = extractRealCompanyOptions(transactions, disbursements);
    const entitiesByCode = new Map<string, (typeof entities)[number]>();

    masterData.companies
      .filter(company => company.isActive && company.code.trim())
      .forEach(company => {
        const key = company.code.trim().toUpperCase();
        const isJointVenture = key === 'BTCP' || key === 'BTC-PC' || company.name.includes('กิจการร่วมค้า');
        entitiesByCode.set(key, {
          key,
          label: company.name || company.code,
          tag: isJointVenture ? 'กิจการร่วมค้า (JV)' : 'บริษัท'
        });
      });

    entities.forEach(entity => {
      const key = entity.key.trim().toUpperCase();
      if (!entitiesByCode.has(key)) entitiesByCode.set(key, entity);
    });

    return Array.from(entitiesByCode.values()).map(c => {
      const txs = transactions.filter(t => matchesCompanyFilter(t.company, c.key));
      const inc = txs.reduce((sum, t) => sum + (t.debit || 0), 0);
      const exp = txs.reduce((sum, t) => sum + (t.credit || 0), 0);
      const net = inc - exp;

      const companyDisbursements = disbursements.filter(d => matchesCompanyFilter(d.company, c.key));
      const pendingDbm = companyDisbursements
        .filter(d => d.status !== 'paid' && d.status !== 'rejected' && d.status !== 'cancelled')
        .reduce((sum, d) => sum + (d.totalAmount || 0), 0);

      const paidDbm = companyDisbursements
        .filter(d => d.status === 'paid')
        .reduce((sum, d) => sum + (d.transferAmount || d.totalAmount || 0), 0);

      return {
        code: c.key,
        name: c.label,
        tag: c.tag,
        txCount: txs.length,
        income: inc,
        expense: exp,
        netCash: net,
        pendingDbm,
        paidDbm
      };
    });
  }, [transactions, disbursements, masterData.companies]);

  // 5. Expense Breakdown by Major Construction Category (aligned with 12 standard categories)
  const expenseCategories = useMemo(() => {
    let material = 0;
    let labor = 0;
    let equipment = 0;
    let taxSocial = 0;
    let admin = 0;

    transactions.forEach(t => {
      const credit = t.credit || 0;
      if (credit <= 0) return;
      if (
        isTransferTransaction(t) ||
        isInitialBalanceTransaction(t) ||
        isLoanOrFinancingTransaction(t) ||
        isBalanceSheetNonOperatingTransaction(t)
      ) return;

      const group = categorizeTransaction(t);

      if (group === 'วัสดุก่อสร้างหลัก' || group === 'วัสดุก่อสร้างทั่วไป') {
        material += credit;
      } else if (group === 'ค่าผลงานผู้รับเหมา' || group === 'เงินเดือนพนักงาน') {
        labor += credit;
      } else if (
        group === 'เชื้อเพลิง / น้ำมัน' ||
        group === 'อะไหล่' ||
        group === 'ค่าขนส่ง / บรรทุก' ||
        group === 'ค่าเช่าเครื่องจักรและอุปกรณ์'
      ) {
        equipment += credit;
      } else if (group === 'ภาษี' || group === 'ประกันสังคม') {
        taxSocial += credit;
      } else {
        admin += credit;
      }
    });

    const total = material + labor + equipment + taxSocial + admin || 1;
    return [
      { name: 'วัสดุก่อสร้างหลัก & ทั่วไป', amount: material, pct: Math.round((material / total) * 100), color: 'bg-[#005aa9]' },
      { name: 'ค่าผลงานผู้รับเหมา & เงินเดือนพนักงาน', amount: labor, pct: Math.round((labor / total) * 100), color: 'bg-amber-500' },
      { name: 'เชื้อเพลิง, อะไหล่, เช่าเครื่องจักร & ขนส่ง', amount: equipment, pct: Math.round((equipment / total) * 100), color: 'bg-emerald-600' },
      { name: 'ภาษี & ประกันสังคม', amount: taxSocial, pct: Math.round((taxSocial / total) * 100), color: 'bg-purple-600' },
      { name: 'สาธารณูปโภค, ประกันภัย & ทั่วไป', amount: admin, pct: Math.round((admin / total) * 100), color: 'bg-slate-500' }
    ];
  }, [transactions]);

  return (
    <div className="w-full space-y-4 pb-8">
      
      {/* 2. Top Tier: 4 Clean KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Card 1: Net Cash Balance */}
        <button
          type="button"
          onClick={() => onNavigateTab('accounts')}
          className="text-left w-full p-5 rounded-xl border border-slate-200/90 bg-white hover:border-slate-300 transition-colors cursor-pointer flex flex-col justify-between focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
        >
          <div className="w-full">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">เงินสดคงเหลือสุทธิ</span>
              <Wallet className="w-4 h-4 text-slate-500" />
            </div>
            <div className="mt-2.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums tracking-tight">
              {isExecutive ? formatCurrency(totalCash) : '••••••••'}
            </div>
            <div className="mt-2 flex items-center gap-3 text-[11px] text-slate-600 font-mono tabular-nums">
              <span>รับ <strong className="text-emerald-700 font-medium">{isExecutive ? formatCurrency(totalIn) : '••••'}</strong></span>
              <span className="text-slate-400">·</span>
              <span>จ่าย <strong className="text-rose-700 font-medium">{isExecutive ? formatCurrency(totalOut) : '••••'}</strong></span>
            </div>
            <div className="mt-1.5 text-[11px] text-slate-600">
              {pendingReconcileCount > 0 ? (
                <span className="text-amber-700 font-medium">รอชนสเตทเมนต์ {pendingReconcileCount} รายการ</span>
              ) : (
                <span className="text-emerald-700 font-medium">ชนสเตทเมนต์ครบทุกบัญชีแล้ว</span>
              )}
            </div>
          </div>
        </button>

        {/* Card 2: Pending Approval Queue */}
        <button
          type="button"
          onClick={() => {
            if (!isExecutive) {
              onNavigateTab('disbursements');
            } else if (onOpenPendingApprovals) {
              onOpenPendingApprovals();
            } else {
              onNavigateTab('pending_approvals');
            }
          }}
          className="text-left w-full p-5 rounded-xl border border-slate-200/90 bg-white hover:border-slate-300 transition-colors cursor-pointer flex flex-col justify-between focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
        >
          <div className="w-full">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">รออนุมัติเบิกจ่าย</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <div className="mt-2.5 font-mono text-2xl font-semibold text-amber-700 tabular-nums tracking-tight">
              {formatCurrency(disbursementMetrics.pendingReviewAmount)}
            </div>
            <div className="mt-2 text-[11px] text-slate-600">
              {disbursementMetrics.pendingReviewCount} รายการ · รอตรวจสอบ
            </div>
          </div>
        </button>

        {/* Card 3: Ready to Pay */}
        <button
          type="button"
          onClick={() => onNavigateTab('payment')}
          className="text-left w-full p-5 rounded-xl border border-slate-200/90 bg-white hover:border-slate-300 transition-colors cursor-pointer flex flex-col justify-between focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C81]/40"
        >
          <div className="w-full">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">รอโอนจ่าย</span>
              <CreditCard className="w-4 h-4 text-[#0F4C81]" />
            </div>
            <div className="mt-2.5 font-mono text-2xl font-semibold text-[#0F4C81] tabular-nums tracking-tight">
              {formatCurrency(disbursementMetrics.approvedAmount)}
            </div>
            <div className="mt-2 text-[11px] text-slate-600">
              {disbursementMetrics.approvedCount} รายการ · พร้อมบันทึกจ่ายเงิน
            </div>
          </div>
        </button>

        {/* Card 4: Corporate Tasks */}
        <button
          type="button"
          onClick={() => onNavigateTab('todoist')}
          className="text-left w-full p-5 rounded-xl border border-slate-200/90 bg-white hover:border-slate-300 transition-colors cursor-pointer flex flex-col justify-between focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
        >
          <div className="w-full">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">แผนรายจ่าย &amp; รายรับ</span>
              <Calendar className="w-4 h-4 text-slate-500" />
            </div>
            <div className="mt-2.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums tracking-tight">
              {isExecutive && tasksSummary.pendingExpenseAmount > 0 ? (
                formatCurrency(tasksSummary.pendingExpenseAmount)
              ) : isExecutive && tasksSummary.pendingIncomeAmount > 0 ? (
                <span className="text-emerald-700">+{formatCurrency(tasksSummary.pendingIncomeAmount)}</span>
              ) : (
                <>
                  {tasksSummary.pendingCount} <span className="text-sm font-normal text-slate-600">รายการ</span>
                </>
              )}
            </div>
            <div className="mt-2 text-[11px] text-slate-600">
              {tasksSummary.pendingCount} แผนค้าง
              {isExecutive && tasksSummary.pendingExpenseAmount > 0 && tasksSummary.pendingIncomeAmount > 0 && (
                <>
                  {' · '}
                  <span className="text-emerald-700 font-mono font-medium">
                    รับ +{formatCurrency(tasksSummary.pendingIncomeAmount)}
                  </span>
                </>
              )}
              {' · '}
              {tasksSummary.overdueCount > 0 ? (
                <span className="text-rose-700 font-medium">เกินกำหนด {tasksSummary.overdueCount}</span>
              ) : (
                <span>งานด่วน {tasksSummary.urgentCount}</span>
              )}
            </div>
          </div>
        </button>

      </div>

      {/* 3. Mid Section: Entities Summary & Expense Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        
        {/* Left: Legal Entities Summary (บริษัท / กิจการร่วมค้า) */}
        <div className="app-surface lg:col-span-7 bg-white p-5 rounded-xl border border-slate-200/90 flex flex-col">
          <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#005aa9]" />
              <h2 className="text-sm font-semibold text-slate-900">
                สรุปยอดแยกตามบริษัท / กิจการร่วมค้า
              </h2>
            </div>
            <button
              onClick={() => onOpenReportsTab ? onOpenReportsTab('project') : onNavigateTab('reports')}
              className="text-xs font-medium text-[#005aa9] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>ดูรายโครงการ</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 mt-1 flex-1">
            {entityPerformance.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                ยังไม่มีข้อมูลบริษัทหรือรายการทางการเงิน กรุณาเพิ่มบริษัทที่ศูนย์ข้อมูลหลัก หรือบันทึกรายการ
              </div>
            ) : entityPerformance.map(comp => (
              <div key={comp.code} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-slate-900">{comp.code}</span>
                    {comp.name !== comp.code && (
                      <>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="font-medium text-slate-700 truncate">{comp.name}</span>
                      </>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500 block mt-0.5">
                    {comp.tag} · {comp.txCount} รายการในสมุดบัญชี
                  </span>
                </div>

                <div className="flex items-center gap-5 text-xs font-mono tabular-nums shrink-0">
                  <div>
                    <span className="text-[11px] text-slate-500 block font-sans">รอจ่ายตามใบขอตั้งเบิก</span>
                    <span className="font-medium text-amber-700">{formatCurrency(comp.pendingDbm)}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block font-sans">จ่ายแล้วตามใบขอตั้งเบิก</span>
                    <span className="font-medium text-[#009540]">{formatCurrency(comp.paidDbm)}</span>
                  </div>
                  <div className="text-right min-w-[95px]">
                    <span className="text-[11px] text-slate-500 block font-sans">เงินคงเหลือสุทธิ</span>
                    <span className={`font-semibold ${comp.netCash >= 0 ? 'text-slate-900' : 'text-rose-700'}`}>
                      {isExecutive ? formatCurrency(comp.netCash) : '••••••••'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Expense Structure Breakdown (5 cols) */}
        <div className="app-surface lg:col-span-5 bg-white p-5 rounded-xl border border-slate-200/90 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                สัดส่วนรายจ่ายตามหมวดหมู่
              </h2>
              <button
                type="button"
                onClick={() => onOpenReportsTab ? onOpenReportsTab('pl') : onNavigateTab('reports')}
                className="text-xs font-medium text-[#005aa9] hover:underline inline-flex items-center gap-1 cursor-pointer rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
              >
                <span>งบ P&amp;L</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-4 mt-4">
              {expenseCategories.map(cat => (
                <div key={cat.name} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-slate-700 truncate min-w-0 flex-1">{cat.name}</span>
                    <div className="flex items-center gap-2 font-mono tabular-nums">
                      <span className="font-medium text-slate-900">{formatCurrency(cat.amount)}</span>
                      <span className="text-[11px] text-slate-500 w-9 text-right">{cat.pct}%</span>
                    </div>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div 
                      className={`h-full rounded-full ${cat.color}`} 
                      style={{ width: `${Math.min(cat.pct, 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

      </div>

      {/* 3.5 Dedicated Bank Accounts Panel (แยกส่วนบัญชีธนาคารออกจากบริษัท/กิจการร่วมค้าชัดเจน) */}
      <div className="app-surface bg-white p-5 rounded-xl border border-slate-200/90">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3.5 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Landmark className="w-4 h-4 text-[#009540]" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                ยอดเงินคงเหลือแยกตามบัญชีธนาคาร ({accountBalances.length} บัญชี)
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('accounts')}
            className="text-xs font-medium text-[#005aa9] hover:underline inline-flex items-center gap-1 cursor-pointer self-start sm:self-auto rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
          >
            <span>ไปหน้าชนสเตทเมนต์</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {accountBalances.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            ยังไม่มีข้อมูลบัญชีธนาคารในสมุดบัญชี
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-3.5">
            {accountBalances.map(acc => {
              const pendingCnt = accountPendingMap.get(acc.accountName) || 0;
              return (
                <button
                  type="button"
                  key={acc.accountName}
                  onClick={() => onNavigateTab('accounts')}
                  className="text-left w-full p-3.5 rounded-lg border border-slate-200/80 bg-slate-50/40 hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer flex flex-col justify-between gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
                >
                  <div className="flex items-start justify-between gap-2 min-w-0 w-full">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate" title={acc.accountName}>
                        {acc.accountName}
                      </div>
                      <div className="text-[11px] text-slate-600 truncate mt-0.5">
                        {[acc.company, acc.type].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    {pendingCnt > 0 ? (
                      <span className="text-[11px] font-medium text-amber-700 shrink-0 tabular-nums">
                        รอชน {pendingCnt}
                      </span>
                    ) : (
                      <span className="text-[11px] font-medium text-emerald-700 shrink-0">
                        ครบแล้ว
                      </span>
                    )}
                  </div>

                  <div className="flex items-baseline justify-between pt-2 border-t border-slate-200/60 w-full">
                    <span className="text-[11px] text-slate-500">คงเหลือสุทธิ</span>
                    <span className={`font-mono text-sm font-bold tabular-nums ${acc.calculatedBalance >= 0 ? 'text-slate-900' : 'text-rose-700'}`}>
                      {isExecutive ? formatCurrency(acc.calculatedBalance) : '••••••••'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 3.8 Executive Oversight Preview: Upcoming Obligations & Recent GL */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Upcoming Payment Obligations (5 cols) */}
        <div className="app-surface lg:col-span-5 bg-white p-5 rounded-xl border border-slate-200/90 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-[#005aa9]" />
                <h2 className="text-sm font-semibold text-slate-900">
                  แผนรายจ่าย &amp; รายรับเร่งด่วน
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('todoist')}
                className="text-xs font-medium text-[#005aa9] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>ดูทั้งหมด ({tasksSummary.pendingCount})</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {tasksSummary.upcoming.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                ไม่มีภาระงานหรือกำหนดจ่ายค้างดำเนินการ
              </div>
            ) : (
              <div className="divide-y divide-slate-100 mt-1">
                {tasksSummary.upcoming.map(task => {
                  const ps = planSummariesMap.get(task.id);
                  const isOverdue = ps ? ps.isOverdue : (task.dueDate || '') < todayStr;
                  const isToday = ps ? ps.isDueToday : task.dueDate === todayStr;
                  const isLead = Boolean(ps?.isInLeadWindow);
                  const effectiveAmount = ps ? ps.remainingAmount : Number(task.amount || 0);
                  return (
                    <div key={task.id} className="py-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-[11px] font-mono px-1.5 py-0.5 rounded font-medium ${
                            isOverdue
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : isToday
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : isLead
                              ? 'bg-blue-50 text-[#005aa9] border border-blue-200'
                              : 'bg-slate-100 text-slate-700'
                          }`}>
                            {ps?.dueIso || task.dueDate || '-'}
                          </span>
                          {isLead && ps && (
                            <span className="text-[11px] font-medium text-[#005aa9]">
                              · {task.type === 'income' ? 'เตรียมวางบิล' : 'เตรียมทำเบิก'} (อีก {ps.daysUntilDue} วัน)
                            </span>
                          )}
                          {task.priority === 'urgent' && (
                            <span className="text-[11px] font-medium text-rose-700">· ด่วนที่สุด</span>
                          )}
                        </div>
                        <p className="text-xs font-medium text-slate-800 truncate mt-1" title={task.title}>
                          {task.title}
                        </p>
                        {(task.project || task.company) && (
                          <span className="text-[11px] text-slate-500 truncate block mt-0.5">
                            {[task.company, task.project].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </div>
                      <div className="text-right font-mono text-xs shrink-0 tabular-nums">
                        {effectiveAmount > 0 ? (
                          <div>
                            <span className={`font-semibold ${task.type === 'income' ? 'text-emerald-700' : 'text-slate-900'}`}>
                              {isExecutive
                                ? `${task.type === 'income' ? '+' : ''}${formatCurrency(effectiveAmount)}`
                                : '••••'}
                            </span>
                            {isExecutive && ps && ps.allocatedAmount > 0 && ps.originalAmount > effectiveAmount && (
                              <span className="block text-[10px] text-slate-500 font-sans">
                                คงเหลือจาก {formatCurrency(ps.originalAmount)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Recent GL Transactions Preview (7 cols) */}
        <div className="app-surface lg:col-span-7 bg-white p-5 rounded-xl border border-slate-200/90 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <ReceiptText className="w-4 h-4 text-emerald-700" />
                <h2 className="text-sm font-semibold text-slate-900">
                  รายการรับ-จ่ายล่าสุด
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('transactions')}
                className="text-xs font-medium text-[#0F4C81] hover:underline inline-flex items-center gap-1 cursor-pointer rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C81]/40"
              >
                <span>ดูทั้งหมด ({transactions.length})</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {recentLedgerEntries.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                ยังไม่มีรายการเคลื่อนไหวในสมุดบัญชี GL
              </div>
            ) : (
              <div className="divide-y divide-slate-100 mt-1">
                {recentLedgerEntries.map(tx => {
                  const isIncome = tx.debit > 0;
                  const amount = isIncome ? tx.debit : tx.credit;
                  const isReconciled = tx.status === 'reconciled' || tx.status === 'cleared';
                  return (
                    <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[11px] text-slate-600">
                          <span className="font-mono text-slate-600">{tx.date}</span>
                          {tx.docNo && tx.docNo !== '-' && (
                            <span className="font-mono bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded text-[11px]">
                              {tx.docNo}
                            </span>
                          )}
                          {tx.company && <span className="font-medium text-slate-700">{tx.company}</span>}
                        </div>
                        <p className="text-xs font-medium text-slate-800 truncate mt-1" title={tx.description}>
                          {tx.description}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <span className={`font-mono text-xs font-semibold tabular-nums block ${
                          isIncome ? 'text-emerald-700' : 'text-rose-700'
                        }`}>
                          {isExecutive ? `${isIncome ? '+' : '-'}${formatCurrency(amount)}` : '••••••••'}
                        </span>
                        <span className={`text-[11px] block mt-0.5 ${
                          isReconciled ? 'text-emerald-700' : 'text-amber-700'
                        }`}>
                          {isReconciled ? 'ตรง Statement' : 'รอกระทบยอด'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

    </div>
  );
}
