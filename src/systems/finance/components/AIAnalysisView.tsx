import { useState, useMemo } from 'react';
import { Transaction, ViewTab, UserRole } from '../types';
import { 
  formatCurrency, 
  computeOverallStats, 
  computeProjectSummaries, 
  computeAccountBalances, 
  computeMonthlyFinancials,
  computeExpenseCategories,
  extractRealCompanyOptions,
  matchesCompanyFilter,
  isTransferTransaction,
  isInitialBalanceTransaction,
  isLoanOrFinancingTransaction
} from '../utils/accounting';
import { 
  CheckCircle2, 
  AlertTriangle, 
  Lightbulb, 
  TrendingUp,
  ShieldCheck,
  Wallet,
  Clock,
  Building2,
  Layers,
  Landmark,
  FileCheck,
  Flame,
  ArrowRight,
  Filter,
  Download,
  Printer,
  ChevronRight,
  Percent,
  Coins,
  ReceiptText,
  Lock
} from 'lucide-react';

interface AIAnalysisViewProps {
  transactions: Transaction[];
  userRole?: UserRole;
  onNavigateTab?: (tab: ViewTab) => void;
  onFilterProject?: (project: string) => void;
}

export function AIAnalysisView({
  transactions,
  userRole = 'executive',
  onNavigateTab,
  onFilterProject
}: AIAnalysisViewProps) {
  const [activeTab, setActiveTab] = useState<'insights' | 'burnrate' | 'project_analysis' | 'accounts'>('insights');
  const [selectedCompanyFilter, setSelectedCompanyFilter] = useState('all');
  const [searchProject, setSearchProject] = useState('');

  const isExecutive = userRole === 'admin' || userRole === 'manager' || userRole === 'executive';

  // Gate for non-executives
  if (!isExecutive) {
    return (
      <div className="bg-white rounded-xl border border-slate-200/90 p-8 text-center max-w-lg mx-auto my-12 space-y-4">
        <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            วิเคราะห์งบการเงิน & สภาพคล่ององค์กร
          </h2>
          <p className="text-xs font-medium text-amber-700 mt-1">
            สงวนสิทธิ์เฉพาะผู้บริหาร (Admin / Manager Only)
          </p>
          <p className="text-xs text-slate-500 mt-2 leading-relaxed">
            หน้านี้ประกอบด้วยการวิเคราะห์กระแสเงินสดเชิงลึก วงเงินเบิกเกินบัญชี (OD) ยอดคงเหลือทุกบัญชีธนาคาร และการประเมิน Cash Runway
          </p>
        </div>
        {onNavigateTab && (
          <button
            onClick={() => onNavigateTab('disbursements')}
            className="w-full py-2.5 px-4 rounded-lg text-xs font-semibold bg-[#005aa9] hover:bg-[#004a8c] text-white transition-colors cursor-pointer"
          >
            กลับสู่หน้ารายการขอเบิกเงิน
          </button>
        )}
      </div>
    );
  }

  const companyOptions = useMemo(
    () => extractRealCompanyOptions(transactions, []),
    [transactions]
  );

  // Filter transactions by company
  const filteredTransactions = useMemo(() => {
    if (selectedCompanyFilter === 'all') return transactions;
    return transactions.filter(t => matchesCompanyFilter(t.company, selectedCompanyFilter));
  }, [transactions, selectedCompanyFilter]);

  const stats = useMemo(() => computeOverallStats(filteredTransactions), [filteredTransactions]);
  const projectSummaries = useMemo(() => computeProjectSummaries(filteredTransactions), [filteredTransactions]);
  const accountBalances = useMemo(() => computeAccountBalances(filteredTransactions), [filteredTransactions]);
  const monthlyFinancials = useMemo(() => computeMonthlyFinancials(filteredTransactions), [filteredTransactions]);
  const expenseCategories = useMemo(() => computeExpenseCategories(filteredTransactions), [filteredTransactions]);

  // Total cash liquidity across accounts
  const totalCash = useMemo(() => {
    return accountBalances.reduce((sum, a) => sum + a.calculatedBalance, 0);
  }, [accountBalances]);

  // Average monthly expense
  const averageMonthlyExpense = useMemo(() => {
    if (monthlyFinancials.length === 0) return 0;
    const totalExp = monthlyFinancials.reduce((sum, m) => sum + m.expense, 0);
    return totalExp / monthlyFinancials.length;
  }, [monthlyFinancials]);

  // Cash Runway in months (null when no monthly expense history yet)
  const cashRunwayMonths = useMemo(() => {
    if (averageMonthlyExpense <= 0) return null;
    const runway = totalCash / averageMonthlyExpense;
    return runway > 0 ? runway : 0;
  }, [totalCash, averageMonthlyExpense]);

  // Top cost project
  const topCostProject = useMemo(() => {
    if (projectSummaries.length === 0) return null;
    return [...projectSummaries].sort((a, b) => b.totalExpense - a.totalExpense)[0];
  }, [projectSummaries]);

  const topCostPercentage = useMemo(() => {
    if (!topCostProject || stats.totalExpense <= 0) return 0;
    return Math.round((topCostProject.totalExpense / stats.totalExpense) * 100);
  }, [topCostProject, stats.totalExpense]);

  // Real data-driven liquidity & risk diagnostics (no hardcoded assumptions)
  const diagnostics = useMemo(() => {
    const odAccounts = accountBalances.filter(a => a.calculatedBalance < 0);
    const totalOdAmount = odAccounts.reduce((s, a) => s + Math.abs(a.calculatedBalance), 0);
    const lossProjects = [...projectSummaries]
      .filter(p => p.netMargin < 0)
      .sort((a, b) => a.netMargin - b.netMargin);

    let unreconciledCount = 0;
    let unreconciledAmount = 0;
    filteredTransactions.forEach(t => {
      if (t.status !== 'reconciled' && t.status !== 'cleared') {
        unreconciledCount += 1;
        unreconciledAmount += (t.credit > 0 ? t.credit : t.debit) || 0;
      }
    });

    const taxAndSsoTotal = expenseCategories
      .filter(c => c.category === 'ภาษี' || c.category === 'ประกันสังคม')
      .reduce((s, c) => s + c.amount, 0);

    const runwayTier: 'critical' | 'caution' | 'healthy' | 'nodata' =
      totalCash <= 0
        ? 'critical'
        : cashRunwayMonths === null
          ? 'nodata'
          : cashRunwayMonths < 2
            ? 'critical'
            : cashRunwayMonths < 4
              ? 'caution'
              : 'healthy';

    return {
      odAccounts,
      totalOdAmount,
      lossProjects,
      unreconciledCount,
      unreconciledAmount,
      taxAndSsoTotal,
      runwayTier
    };
  }, [accountBalances, projectSummaries, filteredTransactions, expenseCategories, totalCash, cashRunwayMonths]);

  // Filtered projects
  const filteredProjects = useMemo(() => {
    if (!searchProject.trim()) return projectSummaries;
    const q = searchProject.toLowerCase();
    return projectSummaries.filter(p => 
      (p.cleanName && p.cleanName.toLowerCase().includes(q)) ||
      (p.projectName && p.projectName.toLowerCase().includes(q)) ||
      (p.code && p.code.toLowerCase().includes(q))
    );
  }, [projectSummaries, searchProject]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-4 pb-12 min-w-0">
      {/* 2. Executive KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        {/* KPI 1: Cash Liquidity */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1.5">
            <span className="text-xs font-semibold">สภาพคล่องเงินสดรวม</span>
            <div className="w-6 h-6 rounded-lg bg-emerald-50 flex items-center justify-center text-[#009540]">
              <Wallet className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-slate-900 tracking-tight">
            {formatCurrency(totalCash)}
          </div>
          <span className="text-[11px] text-slate-400 font-medium truncate block mt-1">
            รวม {accountBalances.length} บัญชีธนาคารในระบบ
          </span>
        </div>

        {/* KPI 2: Operating Margin */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1.5">
            <span className="text-xs font-semibold">กำไรจากการดำเนินงาน</span>
            <div className="w-6 h-6 rounded-lg bg-blue-50 flex items-center justify-center text-[#005aa9]">
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className={`text-lg sm:text-xl font-black font-mono tracking-tight ${
            stats.netOperatingProfit >= 0 ? 'text-[#009540]' : 'text-rose-600'
          }`}>
            {stats.netOperatingProfit >= 0 ? '+' : ''}{formatCurrency(stats.netOperatingProfit)}
          </div>
          <span className="text-[11px] text-slate-500 font-medium truncate block mt-1">
            มาร์จิ้น {stats.totalIncome > 0 ? ((stats.netOperatingProfit / stats.totalIncome) * 100).toFixed(1) : '0'}% ของรายรับรวม
          </span>
        </div>

        {/* KPI 3: Monthly Burn Rate */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1.5">
            <span className="text-xs font-semibold">รายจ่ายเฉลี่ยต่อเดือน</span>
            <div className="w-6 h-6 rounded-lg bg-amber-50 flex items-center justify-center text-amber-600">
              <Flame className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-slate-900 tracking-tight">
            {formatCurrency(averageMonthlyExpense)}
          </div>
          <span className="text-[11px] text-amber-700 font-medium truncate block mt-1">
            {cashRunwayMonths !== null ? `Cash Runway ~ ${cashRunwayMonths.toFixed(1)} เดือน` : 'ยังไม่มีข้อมูลรายจ่ายรายเดือน'}
          </span>
        </div>

        {/* KPI 4: Main Cost Center */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1.5">
            <span className="text-xs font-semibold">โครงการต้นทุนสูงสุด</span>
            <div className="w-6 h-6 rounded-lg bg-purple-50 flex items-center justify-center text-purple-600">
              <Building2 className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-sm sm:text-base font-bold text-slate-900 truncate tracking-tight">
            {topCostProject?.cleanName || '-'}
          </div>
          <span className="text-[11px] text-purple-700 font-medium truncate block mt-1">
            {topCostProject ? `${topCostPercentage}% ของรายจ่ายสะสมทั้งหมด` : 'ยังไม่มีข้อมูลรายจ่ายโครงการ'}
          </span>
        </div>
      </div>

      {/* 3. Tab Navigation & Filter Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold shadow-2xs">
        <div className="flex items-center gap-1 overflow-x-auto">
          <button
            onClick={() => setActiveTab('insights')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'insights'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Lightbulb className="w-4 h-4" />
            <span>บทวิเคราะห์ & ข้อเสนอแนะเชิงกลยุทธ์</span>
          </button>

          <button
            onClick={() => setActiveTab('burnrate')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'burnrate'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>สภาพคล่อง & Cash Runway</span>
          </button>

          <button
            onClick={() => setActiveTab('project_analysis')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'project_analysis'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>วิเคราะห์ผลกำไรแยกรายโครงการ</span>
          </button>

          <button
            onClick={() => setActiveTab('accounts')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'accounts'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Landmark className="w-4 h-4" />
            <span>ตารางเงินเข้า-ออก-คงเหลือ ทุกบัญชี</span>
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0 px-1 print:hidden">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-700">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={selectedCompanyFilter}
              onChange={(e) => setSelectedCompanyFilter(e.target.value)}
              className="bg-transparent border-none text-xs focus:outline-none cursor-pointer font-medium text-slate-800"
            >
              <option value="all">ทุกบริษัท & กิจการร่วมค้า</option>
              {companyOptions.map(c => (
                <option key={c.key} value={c.key}>
                  {c.label !== c.key ? `${c.label} (${c.key})` : c.label}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={handlePrint}
            className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100 text-slate-700 transition-colors cursor-pointer text-xs flex items-center gap-1.5 font-medium"
            title="พิมพ์รายงานสรุปผลวิเคราะห์งบการเงิน"
          >
            <Printer className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">พิมพ์รายงาน</span>
          </button>
        </div>
      </div>

      {/* 4. Tab 1: Strategic Insights & Recommendations */}
      {activeTab === 'insights' && (
        <div className="space-y-4">
          
          {/* Executive Cockpit: Master Bank Accounts & Liquidity Summary */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 text-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center font-bold">
                  <Landmark className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    สถานะสภาพคล่องจริงรายบัญชีธนาคาร (Executive Cash & Liquidity)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    ยอดเงินเข้ารวม, ยอดเงินออกรวม, และยอดเงินคงเหลือปัจจุบัน สำหรับใช้ตัดสินใจและวางแผนงานต่อ
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono font-bold text-amber-900 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200 self-start sm:self-auto">
                เงินสดสุทธิ: {formatCurrency(totalCash)}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4">ชื่อบัญชี / ธนาคาร</th>
                    <th className="py-2.5 px-4">เลขที่บัญชี</th>
                    <th className="py-2.5 px-4 text-right text-emerald-800 bg-emerald-50/40">ยอดเงินเข้ารวม (Total In)</th>
                    <th className="py-2.5 px-4 text-right text-rose-800 bg-rose-50/40">ยอดเงินออกรวม (Total Out)</th>
                    <th className="py-2.5 px-4 text-right font-black text-slate-900 bg-slate-100/40">ยอดคงเหลือ (Current Balance)</th>
                    <th className="py-2.5 px-4 text-center">สถานะ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {accountBalances.map((acc, idx) => {
                    const isOD = acc.calculatedBalance < 0;
                    return (
                      <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-4 font-sans font-bold text-slate-900">
                          <div className="flex items-center gap-2">
                            <span className={`w-5 h-5 rounded flex items-center justify-center text-[9px] font-black text-white shrink-0 ${
                              acc.bankCode.includes('KTB') ? 'bg-[#005aa9]' : 'bg-[#1e3a8a]'
                            }`}>
                              {acc.bankCode || 'BANK'}
                            </span>
                            <span className="truncate">{acc.accountName}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{acc.accountNumber || '-'}</td>
                        <td className="py-2.5 px-4 text-right font-bold text-emerald-700 bg-emerald-50/20">
                          {formatCurrency(acc.totalIncome)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-rose-700 bg-rose-50/20">
                          {formatCurrency(acc.totalExpense)}
                        </td>
                        <td className={`py-2.5 px-4 text-right font-black text-xs sm:text-sm bg-slate-100/20 ${
                          isOD ? 'text-amber-700' : 'text-slate-900'
                        }`}>
                          {formatCurrency(acc.calculatedBalance)}
                        </td>
                        <td className="py-2.5 px-4 text-center font-sans">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            isOD ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                          }`}>
                            {isOD ? 'OD เบิกเกินบัญชี' : acc.type}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 font-mono">
                  <tr>
                    <td colSpan={2} className="py-2.5 px-4 font-sans text-slate-900 font-black text-xs text-right">
                      ยอดรวมทุกบัญชี ({accountBalances.length} บัญชี):
                    </td>
                    <td className="py-2.5 px-4 text-right text-emerald-800 text-xs font-black">
                      {formatCurrency(accountBalances.reduce((sum, a) => sum + a.totalIncome, 0))}
                    </td>
                    <td className="py-2.5 px-4 text-right text-rose-800 text-xs font-black">
                      {formatCurrency(accountBalances.reduce((sum, a) => sum + a.totalExpense, 0))}
                    </td>
                    <td className={`py-2.5 px-4 text-right text-sm font-black ${
                      totalCash >= 0 ? 'text-slate-900' : 'text-amber-800'
                    }`}>
                      {formatCurrency(totalCash)}
                    </td>
                    <td className="py-2.5 px-4 text-center font-sans text-[11px] text-slate-500">
                      สุทธิ
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          
          {/* Left Column: Diagnostics (7 Cols) */}
          <div className="lg:col-span-7 space-y-4">
            
            {/* 1. Operating Cash Flow Health */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs">
              <div className="flex items-center gap-3 mb-4">
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center border shrink-0 ${
                  stats.netOperatingProfit >= 0
                    ? 'bg-emerald-50 text-[#009540] border-emerald-200'
                    : 'bg-rose-50 text-rose-600 border-rose-200'
                }`}>
                  {stats.netOperatingProfit >= 0 ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    สุขภาพกระแสเงินสดจากการดำเนินงาน (Operating Cash Flow)
                  </h3>
                  <p className="text-xs text-slate-400">คำนวณจริงจากอัตราส่วนรายรับเทียบรายจ่ายดำเนินงานในสมุดรายวัน</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 py-3.5 px-4 bg-slate-50 rounded-xl border border-slate-200/80 mb-3.5">
                <div>
                  <span className="text-xs text-slate-500 block font-medium">รายรับส่งมอบงานสะสม</span>
                  <span className="text-base font-black font-mono text-[#009540]">
                    {formatCurrency(stats.totalIncome)}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block font-medium">รายจ่ายดำเนินงานสะสม</span>
                  <span className="text-base font-black font-mono text-slate-900">
                    {formatCurrency(stats.totalExpense)}
                  </span>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed font-normal">
                ส่วนต่างกระแสเงินสดสุทธิจากการดำเนินงานสะสม{' '}
                <span className={`font-bold font-mono ${stats.netOperatingProfit >= 0 ? 'text-[#009540]' : 'text-rose-600'}`}>
                  {stats.netOperatingProfit >= 0 ? '+' : ''}{formatCurrency(stats.netOperatingProfit)}
                </span>{' '}
                {stats.totalExpense > 0 && (
                  <>(อัตราส่วนรายรับต่อรายจ่าย {(stats.totalIncome / stats.totalExpense).toFixed(2)} เท่า)</>
                )}
              </p>
            </div>

            {/* 2. Cost Control Vigilance */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200 shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    จุดที่ต้องเฝ้าระวังจากข้อมูลจริง (Cost & Risk Monitoring)
                  </h3>
                  <p className="text-xs text-slate-400">สรุปโครงการที่มีรายจ่ายสูงกว่างวดรับจริง และหมวดต้นทุนหลัก</p>
                </div>
              </div>

              <div className="p-3.5 bg-amber-50/60 rounded-xl border border-amber-200/80 mb-3.5">
                <div className="flex items-center justify-between text-xs font-bold text-amber-950 mb-1">
                  <span>โครงการต้นทุนสูงสุด: {topCostProject?.cleanName || '-'}</span>
                  <span className="font-mono text-rose-700 font-black">{formatCurrency(topCostProject?.totalExpense || 0)}</span>
                </div>
                <p className="text-xs text-amber-800 leading-relaxed">
                  {topCostProject
                    ? <>คิดเป็นสัดส่วน <span className="font-bold">{topCostPercentage}%</span> ของรายจ่ายสะสมทั้งระบบ หมวดค่าใช้จ่ายอันดับแรกคือ {expenseCategories[0]?.category || '-'} ({formatCurrency(expenseCategories[0]?.amount || 0)})</>
                    : 'ยังไม่มีรายการรายจ่ายสำหรับประเมินสัดส่วนต้นทุนโครงการ'}
                </p>
              </div>

              <div className="text-xs text-slate-600 space-y-2">
                {diagnostics.lossProjects.length > 0 ? (
                  <div className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 mt-1.5 shrink-0" />
                    <span>
                      พบ <strong className="text-rose-700">{diagnostics.lossProjects.length} โครงการ</strong> ที่รายจ่ายสะสมสูงกว่ารายรับปัจจุบัน (เช่น{' '}
                      {diagnostics.lossProjects.slice(0, 2).map(p => `${p.cleanName} ขาดดุล ${formatCurrency(Math.abs(p.netMargin))}`).join(', ')})
                    </span>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                    <span>ทุกโครงการที่มีรายการในสมุดบัญชีมีรายรับมากกว่าหรือเท่ากับรายจ่ายสะสม</span>
                  </div>
                )}

                {expenseCategories.slice(0, 2).length > 0 && (
                  <div className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                    <span>
                      ต้นทุนหลัก 2 อันดับแรก:{' '}
                      {expenseCategories.slice(0, 2).map(c => `${c.category} ${c.percentage.toFixed(1)}% (${formatCurrency(c.amount)})`).join(' · ')}
                    </span>
                  </div>
                )}

                <div className="flex items-start gap-2.5">
                  <span className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${diagnostics.unreconciledCount > 0 ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                  <span>
                    {diagnostics.unreconciledCount > 0
                      ? `มีรายการบัญชีรอชนสเตทเมนต์ธนาคาร ${diagnostics.unreconciledCount.toLocaleString()} รายการ (มูลค่ารวม ${formatCurrency(diagnostics.unreconciledAmount)})`
                      : 'รายการบัญชีทั้งหมดได้รับการชนสเตทเมนต์ครบถ้วนแล้ว'}
                  </span>
                </div>
              </div>
            </div>

            {/* 3. Executive Action Plan */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#005aa9] flex items-center justify-center border border-blue-200 shrink-0">
                  <FileCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    รายการติดตามสำหรับผู้บริหาร (Data-Driven Action Checklist)
                  </h3>
                  <p className="text-xs text-slate-400">สร้างจากสถานะบัญชี โครงการ และการกระทบยอดจริงในระบบ</p>
                </div>
              </div>

              <div className="space-y-3 text-xs text-slate-700">
                <div className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="w-6 h-6 rounded-full bg-blue-100 text-[#005aa9] flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                    1
                  </span>
                  <div>
                    <strong className="text-slate-900 block text-xs">ติดตามผลตรวจรับงานและการวางบิลค่างวด</strong>
                    <span className="text-slate-500 text-[11px] block mt-0.5">
                      {diagnostics.lossProjects.length > 0
                        ? `เร่งติดตามค่างวดงานของโครงการที่รายจ่ายนำรายรับ (${diagnostics.lossProjects[0].cleanName})`
                        : topCostProject
                          ? `ติดตามรอบส่งมอบและเบิกค่างวดโครงการต้นทุนสูงสุด (${topCostProject.cleanName})`
                          : 'ยังไม่มีข้อมูลโครงการในขอบเขตที่เลือก'}
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="w-6 h-6 rounded-full bg-blue-100 text-[#005aa9] flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                    2
                  </span>
                  <div>
                    <strong className="text-slate-900 block text-xs">บริหารสภาพคล่องและกระทบยอด Statement</strong>
                    <span className="text-slate-500 text-[11px] block mt-0.5">
                      {diagnostics.odAccounts.length > 0
                        ? `พบบัญชีติดลบ/OD ${diagnostics.odAccounts.length} บัญชี (${diagnostics.odAccounts.map(a => a.accountName).slice(0, 2).join(', ')}) ยอดรวม ${formatCurrency(diagnostics.totalOdAmount)}`
                        : `ยอดเงินคงเหลือทั้ง ${accountBalances.length} บัญชีเป็นบวก · รอชนสเตทเมนต์ ${diagnostics.unreconciledCount} รายการ`}
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="w-6 h-6 rounded-full bg-blue-100 text-[#005aa9] flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                    3
                  </span>
                  <div>
                    <strong className="text-slate-900 block text-xs">ตรวจสอบยอดนำส่งภาษีหัก ณ ที่จ่าย, ภาษีมูลค่าเพิ่ม และประกันสังคม</strong>
                    <span className="text-slate-500 text-[11px] block mt-0.5">
                      บันทึกนำส่งภาษีและประกันสังคมในสมุดบัญชีแล้วรวม{' '}
                      <span className="font-mono font-semibold text-slate-700">{formatCurrency(diagnostics.taxAndSsoTotal)}</span> บาท
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Liquidity Matrix & Runway (5 Cols) */}
          <div className="lg:col-span-5 space-y-4">
            
            {/* Cash Runway Health Gauge */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs">
              <div className="flex items-center gap-2.5 mb-4 pb-3 border-b border-slate-100">
                <ShieldCheck className={`w-4 h-4 ${
                  diagnostics.runwayTier === 'critical'
                    ? 'text-rose-600'
                    : diagnostics.runwayTier === 'caution'
                      ? 'text-amber-600'
                      : 'text-[#009540]'
                }`} />
                <h3 className="text-xs font-bold text-slate-900">การประเมินความมั่นคงทางการเงิน (จากสูตรจริง)</h3>
              </div>

              <div className={`p-4 rounded-xl border mb-4 ${
                diagnostics.runwayTier === 'critical'
                  ? 'bg-rose-50/70 border-rose-200/80'
                  : diagnostics.runwayTier === 'caution'
                    ? 'bg-amber-50/70 border-amber-200/80'
                    : 'bg-emerald-50/70 border-emerald-200/80'
              }`}>
                <span className={`text-[10px] font-bold uppercase block mb-1 ${
                  diagnostics.runwayTier === 'critical'
                    ? 'text-rose-800'
                    : diagnostics.runwayTier === 'caution'
                      ? 'text-amber-800'
                      : 'text-emerald-800'
                }`}>
                  ระดับความปลอดภัยของสภาพคล่อง (Cash Runway Buffer)
                </span>
                <div className="flex items-baseline gap-2">
                  <span className={`text-3xl font-black font-mono ${
                    diagnostics.runwayTier === 'critical'
                      ? 'text-rose-900'
                      : diagnostics.runwayTier === 'caution'
                        ? 'text-amber-900'
                        : 'text-emerald-900'
                  }`}>
                    {cashRunwayMonths !== null ? cashRunwayMonths.toFixed(1) : '—'}
                  </span>
                  <span className={`text-sm font-bold ${
                    diagnostics.runwayTier === 'critical'
                      ? 'text-rose-800'
                      : diagnostics.runwayTier === 'caution'
                        ? 'text-amber-800'
                        : 'text-emerald-800'
                  }`}>
                    {cashRunwayMonths !== null ? 'เดือน' : 'ไม่มีข้อมูลรายจ่ายเฉลี่ย'}
                  </span>
                </div>
                <p className={`text-xs mt-2 leading-relaxed ${
                  diagnostics.runwayTier === 'critical'
                    ? 'text-rose-700'
                    : diagnostics.runwayTier === 'caution'
                      ? 'text-amber-800'
                      : 'text-emerald-700'
                }`}>
                  {diagnostics.runwayTier === 'critical'
                    ? totalCash <= 0
                      ? 'เงินสดสุทธิรวมทุกบัญชีติดลบหรือเป็นศูนย์ ควรเร่งติดตามค่างวดหรือจัดการวงเงินหมุนเวียนทันที'
                      : 'เงินสดคงเหลือรองรับรายจ่ายเฉลี่ยได้น้อยกว่า 2 เดือน ควรวางแผนรับเงินงวดและควบคุมรายจ่ายอย่างใกล้ชิด'
                    : diagnostics.runwayTier === 'caution'
                      ? 'เงินสดคงเหลือรองรับรายจ่ายเฉลี่ยได้ประมาณ 2–4 เดือน ควรติดตามรอบวางบิลอย่างต่อเนื่อง'
                      : diagnostics.runwayTier === 'nodata'
                        ? 'ยังไม่พบประวัติรายจ่ายรายเดือนเพียงพอสำหรับคำนวณ Cash Runway'
                        : 'เงินสดคงเหลือปัจจุบันเพียงพอรองรับรายจ่ายเฉลี่ยตามอัตราปัจจุบันมากกว่า 4 เดือน (ยังไม่รวมค่างวดที่จะเข้าใหม่)'}
                </p>
              </div>

              <div className="space-y-2.5 text-xs text-slate-600">
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span>ยอดจ่ายโดยประมาณต่อสัปดาห์:</span>
                  <span className="font-mono font-bold text-slate-900">{formatCurrency(averageMonthlyExpense / 4)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span>สถานะบัญชีติดลบ / OD:</span>
                  <span className={`font-bold ${diagnostics.odAccounts.length > 0 ? 'text-rose-600' : 'text-[#009540]'}`}>
                    {diagnostics.odAccounts.length > 0
                      ? `พบ OD ${diagnostics.odAccounts.length} บัญชี (${formatCurrency(diagnostics.totalOdAmount)})`
                      : 'ปกติ (ไม่มียอดติดลบ)'}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span>ระดับความตึงตัวของสภาพคล่อง:</span>
                  <span className={`font-bold ${
                    diagnostics.runwayTier === 'critical'
                      ? 'text-rose-600'
                      : diagnostics.runwayTier === 'caution'
                        ? 'text-amber-700'
                        : 'text-[#009540]'
                  }`}>
                    {diagnostics.runwayTier === 'critical'
                      ? 'สูง (High Risk)'
                      : diagnostics.runwayTier === 'caution'
                        ? 'ปานกลาง (Medium Risk)'
                        : diagnostics.runwayTier === 'nodata'
                          ? 'รอข้อมูลรายจ่าย'
                          : 'ต่ำ (Low Risk)'}
                  </span>
                </div>
              </div>
            </div>

            {/* Top 5 Expense Categories */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs">
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-amber-600" />
                  <h3 className="text-xs font-bold text-slate-900">หมวดหมู่ค่าใช้จ่ายหลัก</h3>
                </div>
                <span className="text-[10px] text-slate-400">สะสมจริง</span>
              </div>

              <div className="space-y-3">
                {expenseCategories.slice(0, 5).map((cat, idx) => (
                  <div key={idx} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-700 font-semibold truncate max-w-[60%]">
                        {cat.category}
                      </span>
                      <span className="font-mono font-bold text-slate-900">
                        {formatCurrency(cat.amount)}
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                      <div 
                        className="bg-amber-500 h-full rounded-full transition-all"
                        style={{ width: `${Math.min(100, Math.max(3, cat.percentage))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Navigation to other views */}
            {onNavigateTab && (
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 text-xs space-y-2">
                <span className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                  ทางลัดการตรวจสอบ
                </span>
                <button
                  onClick={() => onNavigateTab('projects')}
                  className="w-full flex items-center justify-between p-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 font-bold text-slate-800 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Building2 className="w-3.5 h-3.5 text-purple-600" />
                    <span>ดูภาพรวมกำไร & ต้นทุนโครงการ</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>

                <button
                  onClick={() => onNavigateTab('reports')}
                  className="w-full flex items-center justify-between p-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 font-bold text-slate-800 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <ReceiptText className="w-3.5 h-3.5 text-amber-600" />
                    <span>ดูรายงานการเงิน & P&L ฉบับเต็ม</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      )}

      {/* 5. Tab 2: Burn Rate & Cash Runway Details */}
      {activeTab === 'burnrate' && (
        <div className="space-y-4">
          
          {/* Top Metric Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-xs font-semibold text-slate-500 block">เงินสดหมุนเวียนคงเหลือรวม</span>
              <div className="text-2xl font-black font-mono text-[#005aa9] mt-1.5">
                {formatCurrency(totalCash)}
              </div>
              <span className="text-[11px] text-slate-400 mt-1 block">รวมทุกบัญชีที่มีรายการ ({accountBalances.length} บัญชี)</span>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-xs font-semibold text-slate-500 block">รายจ่ายเฉลี่ยต่อเดือน (Monthly Burn)</span>
              <div className="text-2xl font-black font-mono text-rose-600 mt-1.5">
                {formatCurrency(averageMonthlyExpense)}
              </div>
              <span className="text-[11px] text-slate-400 mt-1 block">ค่าแรง, ซัพพลายเออร์, เชื้อเพลิง, ภาษี</span>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-xs font-semibold text-slate-500 block">ประมาณการ Cash Runway</span>
              <div className="text-2xl font-black font-mono text-[#009540] mt-1.5">
                {cashRunwayMonths !== null ? `~ ${cashRunwayMonths.toFixed(1)} เดือน` : '—'}
              </div>
              <span className="text-[11px] text-emerald-700 mt-1 block">ไม่รวมรายรับค่างวดใหม่ที่จะเข้า</span>
            </div>
          </div>

          {/* Monthly Breakdown Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">กระแสเงินสดแยกตามรอบเดือน</h3>
                <p className="text-xs text-slate-400">เปรียบเทียบรายรับและรายจ่ายจากการดำเนินงานจริง</p>
              </div>
              <span className="text-xs text-slate-500 font-medium">
                บันทึก {monthlyFinancials.length} เดือน
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-5">เดือน</th>
                    <th className="py-3 px-5 text-right">รายรับ (Income)</th>
                    <th className="py-3 px-5 text-right">รายจ่าย (Expense)</th>
                    <th className="py-3 px-5 text-right">กระแสเงินสดสุทธิ (Net)</th>
                    <th className="py-3 px-5 text-center">สัดส่วนค่าใช้จ่าย</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {monthlyFinancials.map((m, idx) => {
                    const maxVal = Math.max(...monthlyFinancials.map(item => Math.max(item.income, item.expense))) || 1;
                    const expBarWidth = Math.min(100, Math.round((m.expense / maxVal) * 100));

                    return (
                      <tr key={idx} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-5 font-sans font-bold text-slate-800">
                          {m.displayMonth}
                        </td>
                        <td className="py-3 px-5 text-right font-bold text-[#009540]">
                          {formatCurrency(m.income)}
                        </td>
                        <td className="py-3 px-5 text-right font-bold text-slate-900">
                          {formatCurrency(m.expense)}
                        </td>
                        <td className={`py-3 px-5 text-right font-bold ${
                          m.netCashFlow >= 0 ? 'text-[#009540]' : 'text-rose-600'
                        }`}>
                          {m.netCashFlow >= 0 ? '+' : ''}{formatCurrency(m.netCashFlow)}
                        </td>
                        <td className="py-3 px-5 text-center">
                          <div className="w-32 bg-slate-100 h-2 rounded-full mx-auto overflow-hidden">
                            <div 
                              className="bg-rose-500 h-full rounded-full"
                              style={{ width: `${Math.max(4, expBarWidth)}%` }}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 6. Tab 3: Project Profitability Matrix */}
      {activeTab === 'project_analysis' && (
        <div className="space-y-4">
          
          {/* Filter Bar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h3 className="text-sm font-bold text-slate-900">ผลการดำเนินงาน & มาร์จิ้นแยกตามโครงการ</h3>
              <p className="text-xs text-slate-400">คำนวณจากรายรับส่งมอบงานและค่าใช้จ่ายที่เกิดขึ้นจริงในสมุดรายวัน</p>
            </div>
            <div className="w-full sm:w-72">
              <input
                type="text"
                placeholder="ค้นหาชื่อโครงการ หรือ รหัส..."
                value={searchProject}
                onChange={(e) => setSearchProject(e.target.value)}
                className="w-full text-xs px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#005aa9]"
              />
            </div>
          </div>

          {/* Projects Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3.5 px-5">โครงการ</th>
                    <th className="py-3.5 px-5 text-right">รายรับ (Income)</th>
                    <th className="py-3.5 px-5 text-right">รายจ่ายสะสม (Expense)</th>
                    <th className="py-3.5 px-5 text-right">กำไรส่วนต่าง (Net Margin)</th>
                    <th className="py-3.5 px-5 text-center">มาร์จิ้น (%)</th>
                    <th className="py-3.5 px-5 text-center">การควบคุมต้นทุน</th>
                    <th className="py-3.5 px-5 text-center">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProjects.map((p, idx) => {
                    const marginPercent = p.totalIncome > 0 
                      ? ((p.netMargin / p.totalIncome) * 100).toFixed(1) 
                      : '0.0';
                    const numMargin = parseFloat(marginPercent);
                    
                    return (
                      <tr key={idx} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-2.5">
                            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                              {p.code}
                            </span>
                            <span className="font-bold text-slate-900 truncate max-w-sm">
                              {p.cleanName || p.projectName}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono font-bold text-slate-800">
                          {formatCurrency(p.totalIncome)}
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono font-bold text-slate-900">
                          {formatCurrency(p.totalExpense)}
                        </td>
                        <td className={`py-3.5 px-5 text-right font-mono font-black ${
                          p.netMargin >= 0 ? 'text-[#009540]' : 'text-rose-600'
                        }`}>
                          {p.netMargin >= 0 ? '+' : ''}{formatCurrency(p.netMargin)}
                        </td>
                        <td className="py-3.5 px-5 text-center font-mono font-bold">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] ${
                            numMargin >= 15 
                              ? 'bg-emerald-100 text-emerald-800' 
                              : numMargin > 0 
                              ? 'bg-blue-100 text-blue-800' 
                              : 'bg-rose-100 text-rose-800'
                          }`}>
                            {marginPercent}%
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-center">
                          {p.netMargin >= 0 ? (
                            <span className="inline-flex items-center gap-1.5 text-xs text-[#009540] font-semibold">
                              <CheckCircle2 className="w-4 h-4" />
                              <span>กำไรตามเป้า</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs text-amber-700 font-semibold">
                              <AlertTriangle className="w-4 h-4" />
                              <span>เฝ้าระวังงบประมาณ</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-center">
                          {onNavigateTab && onFilterProject && (
                            <button
                              onClick={() => {
                                onFilterProject(p.projectName);
                                onNavigateTab('projects');
                              }}
                              className="px-2.5 py-1 rounded-lg text-xs font-bold text-[#005aa9] hover:bg-blue-50 border border-blue-200 transition-colors cursor-pointer"
                              title="เปิดดูเจาะลึกโครงการในแท็บโครงการ"
                            >
                              เจาะลึก
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 7. Tab 4: Banking & Liquidity Distribution */}
      {activeTab === 'accounts' && (
        <div className="space-y-4">
          {/* Direct Summary Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">ตารางสรุป ยอดเงินเข้า - ยอดเงินออก - ยอดคงเหลือ ทุกบัญชี</h3>
                <p className="text-xs text-slate-400">ข้อมูลจริงคำนวณจากสมุดรายวันแยกตามบัญชีธนาคาร</p>
              </div>
              <span className="text-xs font-mono font-bold text-slate-600 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                รวม {accountBalances.length} บัญชี
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">ชื่อบัญชี / ธนาคาร</th>
                    <th className="py-3 px-4">เลขที่บัญชี</th>
                    <th className="py-3 px-4 text-right text-emerald-800 bg-emerald-50/50">ยอดเงินเข้ารวม (Total In)</th>
                    <th className="py-3 px-4 text-right text-rose-800 bg-rose-50/50">ยอดเงินออกรวม (Total Out)</th>
                    <th className="py-3 px-4 text-right font-black text-slate-900 bg-slate-100/50">ยอดเงินคงเหลือ (Current Balance)</th>
                    <th className="py-3 px-4 text-center">ประเภท</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {accountBalances.map((acc, idx) => {
                    const isOD = acc.calculatedBalance < 0;
                    return (
                      <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-sans font-bold text-slate-900">
                          <div className="flex items-center gap-2">
                            <span className={`w-6 h-6 rounded flex items-center justify-center text-[10px] font-black text-white shrink-0 ${
                              acc.bankCode.includes('KTB') ? 'bg-[#005aa9]' : 'bg-[#1e3a8a]'
                            }`}>
                              {acc.bankCode || 'BANK'}
                            </span>
                            <span className="truncate">{acc.accountName}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-600">{acc.accountNumber || '-'}</td>
                        <td className="py-3 px-4 text-right font-bold text-emerald-700 bg-emerald-50/20">
                          {formatCurrency(acc.totalIncome)}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-rose-700 bg-rose-50/20">
                          {formatCurrency(acc.totalExpense)}
                        </td>
                        <td className={`py-3 px-4 text-right font-black text-sm bg-slate-100/20 ${
                          isOD ? 'text-amber-700' : 'text-slate-900'
                        }`}>
                          {formatCurrency(acc.calculatedBalance)}
                        </td>
                        <td className="py-3 px-4 text-center font-sans">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            isOD ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                          }`}>
                            {isOD ? 'OD (เบิกเกินบัญชี)' : acc.type}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 font-mono">
                  <tr>
                    <td colSpan={2} className="py-3 px-4 font-sans text-slate-900 font-black text-xs text-right">
                      ยอดรวมทุกบัญชี ({accountBalances.length} บัญชี):
                    </td>
                    <td className="py-3 px-4 text-right text-emerald-800 text-xs font-black">
                      {formatCurrency(accountBalances.reduce((sum, a) => sum + a.totalIncome, 0))}
                    </td>
                    <td className="py-3 px-4 text-right text-rose-800 text-xs font-black">
                      {formatCurrency(accountBalances.reduce((sum, a) => sum + a.totalExpense, 0))}
                    </td>
                    <td className={`py-3 px-4 text-right text-sm font-black ${
                      totalCash >= 0 ? 'text-slate-900' : 'text-amber-800'
                    }`}>
                      {formatCurrency(totalCash)}
                    </td>
                    <td className="py-3 px-4 text-center font-sans text-[11px] text-slate-500">
                      สุทธิ
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
