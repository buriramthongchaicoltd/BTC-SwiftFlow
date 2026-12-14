import { useState, useMemo, useEffect } from 'react';
import { Transaction, Disbursement, MasterProject, ProjectStats } from '../types';
import { 
  formatCurrency, 
  computeProjectSummaries, 
  computeProjectBalanceSheetList,
  compareTransactionsDesc,
  isTransferTransaction,
  isInitialBalanceTransaction,
  isLoanOrFinancingTransaction,
  matchesCompanyFilter,
  matchesProjectFilter
} from '../utils/accounting';
import {
  useMasterData,
  findMasterProject,
  formatProjectKmRange,
  formatThaiShortDate,
  computeProjectDurationDays
} from '../services/masterDataService';
import { 
  TrendingUp, 
  TrendingDown, 
  Layers, 
  HardHat, 
  Receipt, 
  Truck, 
  Fuel, 
  Wrench, 
  ChevronDown,
  ChevronRight, 
  Search, 
  Table as TableIcon, 
  LayoutGrid,
  ArrowLeft,
  Building2,
  PieChart,
  Percent,
  SlidersHorizontal,
  ExternalLink
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell 
} from 'recharts';

interface ProjectsViewProps {
  transactions: Transaction[];
  disbursements?: Disbursement[];
  selectedProjectName?: string;
  selectedCompanyFilter?: string;
  onSelectProject?: (pName: string) => void;
  embedded?: boolean;
}

const BAR_COLORS = ['#005aa9', '#009540', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4', '#ec4899', '#64748b'];

export function ProjectsView({
  transactions,
  disbursements = [],
  selectedProjectName: initialSelectedProject,
  selectedCompanyFilter = 'all',
  onSelectProject,
  embedded = false
}: ProjectsViewProps) {
  const masterData = useMasterData();

  const rawProjectSummaries = useMemo(() => computeProjectSummaries(transactions), [transactions]);
  const projectSummaries = useMemo(() => {
    const merged: (ProjectStats & { masterProject?: MasterProject })[] = rawProjectSummaries.map(p => {
      const mp = findMasterProject(masterData.projects, p.projectName) || findMasterProject(masterData.projects, p.code);
      return {
        ...p,
        code: mp?.code || p.code,
        cleanName: mp?.name || p.cleanName,
        estimatedBudget: mp?.contractValue ?? p.estimatedBudget,
        masterProject: mp
      };
    });

    masterData.projects.forEach(mp => {
      if (selectedCompanyFilter !== 'all' && mp.companyCode && !matchesCompanyFilter(mp.companyCode, selectedCompanyFilter)) {
        return;
      }
      const alreadyMatched = merged.some(item => item.masterProject?.id === mp.id);
      if (!alreadyMatched) {
        const displayName = mp.code ? `${mp.name} (${mp.code})` : mp.name;
        merged.push({
          projectName: displayName,
          cleanName: mp.name,
          code: mp.code || '-',
          totalIncome: 0,
          totalExpense: 0,
          netMargin: 0,
          expenseByCategory: [],
          incomeByCategory: [],
          transactionCount: 0,
          estimatedBudget: mp.contractValue,
          masterProject: mp
        });
      }
    });

    return merged;
  }, [rawProjectSummaries, masterData.projects, selectedCompanyFilter]);

  const projectBalanceList = useMemo(
    () => computeProjectBalanceSheetList(transactions, disbursements),
    [transactions, disbursements]
  );
  const projectBalanceByCode = useMemo(() => {
    const map = new Map<string, typeof projectBalanceList[number]>();
    projectBalanceList.forEach(item => {
      map.set(item.code, item);
      map.set(item.projectName, item);
    });
    return map;
  }, [projectBalanceList]);

  // Main navigation tab: 'matrix' (all projects comparison) vs 'deep_dive' (single project breakdown)
  const [activeTab, setActiveTab] = useState<'matrix' | 'deep_dive'>(() =>
    initialSelectedProject && initialSelectedProject !== 'all' ? 'deep_dive' : 'matrix'
  );

  const [activeProject, setActiveProject] = useState<string>(
    initialSelectedProject || (projectSummaries[0]?.projectName || '')
  );

  useEffect(() => {
    if (initialSelectedProject && initialSelectedProject !== 'all') {
      const matched = projectSummaries.find(
        p =>
          p.projectName === initialSelectedProject ||
          matchesProjectFilter(p.projectName, initialSelectedProject) ||
          matchesProjectFilter(p.code, initialSelectedProject)
      );
      if (matched) {
        setActiveProject(matched.projectName);
      } else {
        setActiveProject(initialSelectedProject);
      }
      setActiveTab('deep_dive');
    } else if (embedded) {
      setActiveTab('matrix');
    }
  }, [initialSelectedProject, projectSummaries, embedded]);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [txSearchQuery, setTxSearchQuery] = useState<string>('');
  const [selectedTxCategory, setSelectedTxCategory] = useState<string>('all');
  const [txLimit, setTxLimit] = useState<number>(30);

  // Filtered summaries for Matrix view
  const filteredSummaries = useMemo(() => {
    if (!searchQuery.trim()) return projectSummaries;
    const q = searchQuery.toLowerCase();
    return projectSummaries.filter(p => 
      (p.code && p.code.toLowerCase().includes(q)) ||
      (p.projectName && p.projectName.toLowerCase().includes(q)) ||
      (p.cleanName && p.cleanName.toLowerCase().includes(q))
    );
  }, [projectSummaries, searchQuery]);

  // Overall combined project totals
  const overallProjectStats = useMemo(() => {
    let totalIncome = 0;
    let totalExpense = 0;
    let totalTransactions = 0;
    let totalCommitments = 0;
    projectSummaries.forEach(p => {
      totalIncome += p.totalIncome;
      totalExpense += p.totalExpense;
      totalTransactions += p.transactionCount;
    });
    projectBalanceList.forEach(b => {
      totalCommitments += b.totalCommitments;
    });
    const netMargin = totalIncome - totalExpense;
    return {
      totalIncome,
      totalExpense,
      netMargin,
      totalCommitments,
      netAfterCommitments: netMargin - totalCommitments,
      totalTransactions,
      projectCount: projectSummaries.length
    };
  }, [projectSummaries, projectBalanceList]);

  // Selected project details
  const currentProjectStats = useMemo(() => {
    return projectSummaries.find(p => p.projectName === activeProject) || projectSummaries[0];
  }, [projectSummaries, activeProject]);
  const currentProjectBalance = useMemo(() => {
    if (!currentProjectStats) return undefined;
    return projectBalanceByCode.get(currentProjectStats.projectName) || projectBalanceByCode.get(currentProjectStats.code);
  }, [currentProjectStats, projectBalanceByCode]);

  // Selected project transactions (sorted from newest to oldest)
  const currentProjectTransactions = useMemo(() => {
    if (!currentProjectStats) return [];
    const mp = currentProjectStats.masterProject;
    return transactions
      .filter(t =>
        t.project === currentProjectStats.projectName ||
        matchesProjectFilter(t.project, currentProjectStats.projectName) ||
        (mp ? Boolean(findMasterProject([mp], t.project)) : false)
      )
      .sort(compareTransactionsDesc);
  }, [transactions, currentProjectStats]);

  // Distinct categories in the current project
  const projectCategories = useMemo(() => {
    const set = new Set<string>();
    currentProjectTransactions.forEach(t => {
      if (t.category) set.add(t.category);
    });
    return Array.from(set).sort();
  }, [currentProjectTransactions]);

  // Filtered transactions for current project ledger
  const filteredProjectTransactions = useMemo(() => {
    return currentProjectTransactions.filter(t => {
      if (selectedTxCategory !== 'all' && t.category !== selectedTxCategory) return false;
      if (txSearchQuery.trim()) {
        const q = txSearchQuery.toLowerCase();
        const desc = (t.description || '').toLowerCase();
        const doc = (t.docNo || '').toLowerCase();
        const rem = (t.remarks || '').toLowerCase();
        if (!desc.includes(q) && !doc.includes(q) && !rem.includes(q)) return false;
      }
      return true;
    });
  }, [currentProjectTransactions, selectedTxCategory, txSearchQuery]);

  // Top cost items in chart
  const costChartData = useMemo(() => {
    if (!currentProjectStats) return [];
    return currentProjectStats.expenseByCategory.slice(0, 8).map(c => ({
      name: c.category.length > 25 ? c.category.substring(0, 25) + '...' : c.category,
      amount: c.amount,
      percentage: c.percentage,
    }));
  }, [currentProjectStats]);

  // Key construction suppliers / subcontractors for this project
  const supplierSummary = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>();
    currentProjectTransactions.forEach(t => {
      if (t.credit <= 0) return;
      if (isTransferTransaction(t) || isInitialBalanceTransaction(t) || isLoanOrFinancingTransaction(t)) return;
      // Extract payee from description e.g. (101-01-014 บจก.ทวีกิจก่อสร้างสุรินทร์)
      const match = t.description.match(/\((\d{3}-\d{2}-\d{3}\s+[^)]+)\)/) || t.description.match(/\((บจก\.[^)]+|บจ\.[^)]+|หจก\.[^)]+|หจ\.[^)]+|บมจ\.[^)]+|นาย[^)]+|นาง[^)]+|น\.ส\.[^)]+)\)/);
      const name = match ? match[1] : (t.description.split('(')[0] || 'ผู้รับเหมา/ซัพพลายเออร์');
      if (!map.has(name)) {
        map.set(name, { total: 0, count: 0 });
      }
      const cur = map.get(name)!;
      cur.total += t.credit;
      cur.count += 1;
    });
    return Array.from(map.entries()).map(([name, val]) => ({
      name,
      total: val.total,
      count: val.count,
    })).sort((a, b) => b.total - a.total).slice(0, 8);
  }, [currentProjectTransactions]);

  const handleSelectAndDeepDive = (pName: string) => {
    setActiveProject(pName);
    setActiveTab('deep_dive');
    setTxSearchQuery('');
    setSelectedTxCategory('all');
    setTxLimit(30);
    if (onSelectProject) onSelectProject(pName);
  };

  return (
    <div className={embedded ? 'space-y-4' : 'space-y-4 pb-8'}>
      {/* 1. Clean Unboxed Action & View Switcher Bar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="text-xs text-slate-500">
          ตัดรายการโอนและเงินยืมออกจากต้นทุนแล้ว
        </div>

        {/* Mode Switcher Tabs */}
        <div className="inline-flex items-center bg-slate-100 p-1 rounded-lg text-xs font-medium shrink-0 self-start md:self-auto">
          <button
            type="button"
            onClick={() => {
              setActiveTab('matrix');
              if (embedded && onSelectProject) onSelectProject('all');
            }}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'matrix'
                ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <TableIcon className="w-3.5 h-3.5 text-slate-500" />
            <span>เปรียบเทียบทุกโครงการ</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('deep_dive')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'deep_dive'
                ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PieChart className="w-3.5 h-3.5 text-slate-500" />
            <span>วิเคราะห์เจาะลึกโครงการ</span>
          </button>
        </div>
      </div>

      {/* 2. Executive Combined KPIs */}
      {(!embedded || activeTab === 'matrix') && (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-medium">สัญญาโครงการทั้งหมด</span>
            <Layers className="w-4 h-4 text-slate-500" />
          </div>
          <div className="mt-2 text-lg sm:text-xl font-bold text-slate-900 font-mono tabular-nums">
            {overallProjectStats.projectCount} โครงการ
          </div>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            บันทึกรวม {overallProjectStats.totalTransactions} รายการบัญชี
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-medium">ค่างวดงาน / รายรับรวม</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-lg sm:text-xl font-bold text-emerald-600 font-mono tabular-nums">
            {formatCurrency(overallProjectStats.totalIncome)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            รายรับจริงจากค่างวดงานก่อสร้าง
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-medium">ต้นทุน & ค่าใช้จ่ายสะสม</span>
            <TrendingDown className="w-4 h-4 text-rose-600" />
          </div>
          <div className="mt-2 text-lg sm:text-xl font-bold text-rose-600 font-mono tabular-nums">
            {formatCurrency(overallProjectStats.totalExpense)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            วัสดุ, ค่าแรง, เครื่องจักร, ซ่อมบำรุง
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-medium">กำไรขั้นต้นรวม</span>
            <span className="text-[11px] font-mono font-semibold text-slate-600 tabular-nums">
              {overallProjectStats.totalIncome > 0
                ? `${((overallProjectStats.netMargin / overallProjectStats.totalIncome) * 100).toFixed(1)}%`
                : '0.0%'}
            </span>
          </div>
          <div className={`mt-2 text-lg sm:text-xl font-bold font-mono tabular-nums ${
            overallProjectStats.netMargin >= 0 ? 'text-[#005aa9]' : 'text-amber-600'
          }`}>
            {formatCurrency(overallProjectStats.netMargin)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            หลังหักรอจ่าย DBM/ประกัน: <span className="font-mono font-semibold text-slate-700">{formatCurrency(overallProjectStats.netAfterCommitments)}</span>
          </p>
        </div>
      </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: ALL PROJECTS MATRIX (เปรียบเทียบทุกโครงการ) */}
      {/* ========================================================================= */}
      {activeTab === 'matrix' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          {/* Table Toolbar */}
          <div className="p-3 sm:p-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-slate-50/50">
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-bold text-slate-900">ตารางเปรียบเทียบต้นทุนและกำไรทุกโครงการ</span>
              <span className="text-xs text-slate-600">({filteredSummaries.length} โครงการ)</span>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  aria-label="ค้นหารหัสหรือชื่อโครงการ"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ค้นหารหัสหรือชื่อโครงการ..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#005aa9] bg-white text-slate-800 placeholder:text-slate-500"
                />
              </div>

              {/* View Toggle */}
              <div className="flex items-center bg-slate-200/70 p-0.5 rounded-lg text-xs shrink-0">
                <button
                  onClick={() => setViewMode('table')}
                  className={`p-1.5 rounded-md transition-all ${
                    viewMode === 'table' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="มุมมองตาราง"
                >
                  <TableIcon className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setViewMode('cards')}
                  className={`p-1.5 rounded-md transition-all ${
                    viewMode === 'cards' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="มุมมองการ์ด"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {viewMode === 'table' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600 font-semibold bg-slate-100/80">
                    <th className="py-2.5 px-3 w-20 text-center">รหัส</th>
                    <th className="py-2.5 px-3 min-w-[230px]">ชื่อโครงการ / ช่วง กม. &amp; ระยะเวลา</th>
                    <th className="py-2.5 px-3 text-right">งบประมาณรวม</th>
                    <th className="py-2.5 px-2.5 text-center">รายการ</th>
                    <th className="py-2.5 px-3 text-right">ค่างวดงาน / รายรับ</th>
                    <th className="py-2.5 px-3 text-right">ต้นทุนจ่ายจริง</th>
                    <th className="py-2.5 px-3 text-right">รอจ่าย (DBM)</th>
                    <th className="py-2.5 px-3 text-right">กำไรสุทธิหลังหักรอจ่าย</th>
                    <th className="py-2.5 px-3 text-center">สัดส่วนต้นทุน</th>
                    <th className="py-2.5 px-3 text-center w-28">การดำเนินการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredSummaries.map((p) => {
                    const mp = p.masterProject;
                    const budget = p.estimatedBudget || 0;
                    const costRatio = budget > 0
                      ? Math.min(100, Math.round((p.totalExpense / budget) * 100))
                      : p.totalIncome > 0
                        ? Math.min(100, Math.round((p.totalExpense / p.totalIncome) * 100))
                        : (p.totalExpense > 0 ? 100 : 0);
                    const bal = projectBalanceByCode.get(p.projectName) || projectBalanceByCode.get(p.code);
                    const commitments = bal ? (bal.approvedUnpaidAmount + bal.pendingReviewAmount) : 0;
                    const netPosition = bal ? bal.netProjectPosition : p.netMargin;
                    const kmText = mp ? formatProjectKmRange(mp.startKm, mp.endKm) : '-';
                    const hasDates = Boolean(mp?.startDate || mp?.endDate);
                    
                    return (
                      <tr
                        key={p.projectName}
                        className="hover:bg-blue-50/40 transition-colors"
                      >
                        <td className="py-2 px-3 text-center whitespace-nowrap">
                          <span className="inline-block px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-slate-100 text-slate-800 border border-slate-200">
                            {p.code}
                          </span>
                        </td>

                        <td className="py-2 px-3">
                          <div className="font-bold text-slate-900">
                            {p.cleanName || p.projectName}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-x-2 whitespace-nowrap">
                            {kmText !== '-' && <span className="font-mono">{kmText}</span>}
                            {hasDates && (
                              <span className="font-mono">
                                {formatThaiShortDate(mp?.startDate)} – {formatThaiShortDate(mp?.endDate)}
                              </span>
                            )}
                            {kmText === '-' && !hasDates && (
                              <span className="line-clamp-1">{p.projectName}</span>
                            )}
                          </div>
                        </td>

                        <td className="py-2 px-3 text-right whitespace-nowrap font-mono text-slate-700">
                          {budget > 0 ? formatCurrency(budget) : '-'}
                        </td>

                        <td className="py-2 px-2.5 text-center whitespace-nowrap font-mono text-slate-600">
                          {p.transactionCount}
                        </td>

                        <td className="py-2 px-3 text-right whitespace-nowrap font-bold text-[#009540] font-mono">
                          {formatCurrency(p.totalIncome)}
                        </td>

                        <td className="py-2 px-3 text-right whitespace-nowrap font-bold text-rose-600 font-mono">
                          {formatCurrency(p.totalExpense)}
                        </td>

                        <td className="py-2 px-3 text-right whitespace-nowrap font-semibold text-amber-700 font-mono">
                          {commitments > 0 ? formatCurrency(commitments) : '-'}
                        </td>

                        <td className={`py-2 px-3 text-right whitespace-nowrap font-bold font-mono ${
                          netPosition >= 0 ? 'text-[#005aa9]' : 'text-amber-600'
                        }`}>
                          {formatCurrency(netPosition)}
                        </td>

                        <td className="py-2 px-3 text-center whitespace-nowrap">
                          <div className="w-20 mx-auto">
                            <div className="flex items-center justify-between text-[11px] mb-0.5">
                              <span className="text-slate-600 font-medium">{costRatio}%</span>
                            </div>
                            <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                              <div 
                                className={`h-1.5 rounded-full ${
                                  costRatio > 90 ? 'bg-rose-500' : costRatio > 75 ? 'bg-amber-500' : 'bg-[#009540]'
                                }`}
                                style={{ width: `${costRatio}%` }}
                              ></div>
                            </div>
                          </div>
                        </td>

                        <td className="py-2 px-3 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleSelectAndDeepDive(p.projectName)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-[#005aa9] bg-blue-50 hover:bg-blue-100 transition-colors cursor-pointer border border-blue-200"
                          >
                            <span>เจาะลึก</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                    <td colSpan={3} className="py-2.5 px-3 text-left font-bold text-xs">
                      รวมทุกโครงการ ({projectSummaries.length} โครงการ)
                    </td>
                    <td className="py-2.5 px-2.5 text-center text-xs font-mono">
                      {overallProjectStats.totalTransactions} รายการ
                    </td>
                    <td className="py-2.5 px-3 text-right text-[#009540] font-mono text-xs">
                      {formatCurrency(overallProjectStats.totalIncome)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-rose-600 font-mono text-xs">
                      {formatCurrency(overallProjectStats.totalExpense)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-amber-700 font-mono text-xs">
                      {formatCurrency(overallProjectStats.totalCommitments)}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono text-xs ${
                      overallProjectStats.netAfterCommitments >= 0 ? 'text-[#005aa9]' : 'text-amber-700'
                    }`}>
                      {formatCurrency(overallProjectStats.netAfterCommitments)}
                    </td>
                    <td colSpan={2} className="py-2.5 px-3 text-center text-[11px] text-slate-600">
                      สรุปยอดจริง + รอจ่าย
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            /* Cards View */
            <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {filteredSummaries.map((p) => {
                const mp = p.masterProject;
                const budget = p.estimatedBudget || 0;
                const costRatio = budget > 0
                  ? Math.min(100, Math.round((p.totalExpense / budget) * 100))
                  : p.totalIncome > 0
                    ? Math.min(100, Math.round((p.totalExpense / p.totalIncome) * 100))
                    : (p.totalExpense > 0 ? 100 : 0);
                const kmText = mp ? formatProjectKmRange(mp.startKm, mp.endKm) : '-';

                return (
                  <button
                    key={p.projectName}
                    type="button"
                    onClick={() => handleSelectAndDeepDive(p.projectName)}
                    className="w-full text-left p-3.5 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/20 transition-all cursor-pointer bg-white flex flex-col justify-between focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                          {p.code}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {p.transactionCount} รายการ
                        </span>
                      </div>

                      <h4 className="text-xs font-bold text-slate-900 mt-2 line-clamp-2" title={p.projectName}>
                        {p.cleanName || p.projectName}
                      </h4>
                      {(kmText !== '-' || budget > 0) && (
                        <div className="text-[11px] text-slate-600 mt-1 space-y-0.5 font-mono">
                          {kmText !== '-' && <div>{kmText}</div>}
                          {budget > 0 && <div>งบ: {formatCurrency(budget)}</div>}
                        </div>
                      )}
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-slate-100 w-full">
                      <div className="grid grid-cols-2 gap-2 text-xs mb-2">
                        <div>
                          <span className="text-[11px] block text-slate-500">รายรับ</span>
                          <span className="font-bold text-[#009540] font-mono">{formatCurrency(p.totalIncome)}</span>
                        </div>
                        <div>
                          <span className="text-[11px] block text-slate-500">รายจ่าย</span>
                          <span className="font-bold text-rose-600 font-mono">{formatCurrency(p.totalExpense)}</span>
                        </div>
                      </div>

                      {/* Cost Ratio Bar */}
                      <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                        <div 
                          className={`h-1.5 rounded-full ${
                            costRatio > 90 ? 'bg-rose-500' : costRatio > 75 ? 'bg-amber-500' : 'bg-[#009540]'
                          }`}
                          style={{ width: `${costRatio}%` }}
                        ></div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-600 mt-1">
                        <span>ใช้ไป {costRatio}%</span>
                        <span className="font-bold text-[#005aa9] flex items-center gap-0.5">
                          เจาะลึก <ChevronRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: PROJECT DEEP-DIVE (วิเคราะห์เจาะลึกรายโครงการ) */}
      {/* ========================================================================= */}
      {activeTab === 'deep_dive' && currentProjectStats && (
        <div className="space-y-3.5">
          {/* Project Selector & Navigation Header */}
          <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('matrix');
                  if (embedded && onSelectProject) onSelectProject('all');
                }}
                className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors flex items-center gap-1.5 cursor-pointer border border-slate-200"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>กลับสู่ตารางรวม</span>
              </button>
              <span className="text-slate-400">|</span>
              <span className="text-xs font-bold text-slate-700">เลือกโครงการวิเคราะห์:</span>
            </div>

            <div className="relative w-full sm:w-96">
              <select
                aria-label="เลือกโครงการวิเคราะห์"
                value={currentProjectStats.projectName}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setActiveProject(nextVal);
                  if (embedded && onSelectProject) onSelectProject(nextVal);
                }}
                className="w-full appearance-none pl-3 pr-9 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#005aa9] cursor-pointer truncate"
              >
                {projectSummaries.map(p => (
                  <option key={p.projectName} value={p.projectName}>
                    [{p.code}] {p.cleanName || p.projectName}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          {/* Project Details Banner (Clean High-Contrast Light Theme) */}
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-blue-200 shadow-xs bg-linear-to-br from-white via-blue-50/30 to-slate-50">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-black bg-[#005aa9] text-white shadow-2xs">
                    รหัสโครงการ {currentProjectStats.code}
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                    บันทึกแล้ว {currentProjectStats.transactionCount} รายการ
                  </span>
                </div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  {currentProjectStats.cleanName || currentProjectStats.projectName}
                </h2>
                <div className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                  {currentProjectStats.estimatedBudget ? (
                    <span>
                      งบประมาณรวม:{' '}
                      <strong className="font-mono text-slate-900">
                        {formatCurrency(currentProjectStats.estimatedBudget)} บาท
                      </strong>
                    </span>
                  ) : null}
                  {currentProjectStats.masterProject &&
                    formatProjectKmRange(
                      currentProjectStats.masterProject.startKm,
                      currentProjectStats.masterProject.endKm
                    ) !== '-' && (
                      <span className="font-mono">
                        ช่วง กม.:{' '}
                        {formatProjectKmRange(
                          currentProjectStats.masterProject.startKm,
                          currentProjectStats.masterProject.endKm
                        )}
                      </span>
                    )}
                  {(currentProjectStats.masterProject?.startDate ||
                    currentProjectStats.masterProject?.endDate) && (
                    <span className="font-mono">
                      ระยะเวลา:{' '}
                      {formatThaiShortDate(currentProjectStats.masterProject?.startDate)} –{' '}
                      {formatThaiShortDate(currentProjectStats.masterProject?.endDate)}
                      {(() => {
                        const days = computeProjectDurationDays(
                          currentProjectStats.masterProject?.startDate,
                          currentProjectStats.masterProject?.endDate
                        );
                        return days !== null ? ` (${days.toLocaleString('th-TH')} วัน)` : '';
                      })()}
                    </span>
                  )}
                </div>
              </div>

              {/* 4 Metric Badges for this project */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 text-xs shrink-0">
                <div className="bg-white p-2.5 rounded-xl border border-emerald-200 shadow-2xs">
                  <span className="text-[11px] text-emerald-800 font-bold block">ค่างวดงาน / รายรับ</span>
                  <span className="text-sm sm:text-base font-bold text-[#009540] font-mono">
                    {formatCurrency(currentProjectStats.totalIncome)}
                  </span>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-rose-200 shadow-2xs">
                  <span className="text-[11px] text-rose-800 font-bold block">ต้นทุนจ่ายจริง</span>
                  <span className="text-sm sm:text-base font-bold text-rose-600 font-mono">
                    {formatCurrency(currentProjectStats.totalExpense)}
                  </span>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-amber-200 shadow-2xs">
                  <span className="text-[11px] text-amber-800 font-bold block">ภาระรอจ่าย & ประกัน</span>
                  <span className="text-sm sm:text-base font-bold text-amber-700 font-mono">
                    {formatCurrency(currentProjectBalance?.totalCommitments || 0)}
                  </span>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-blue-200 shadow-2xs">
                  <span className="text-[11px] text-blue-900 font-bold block">ฐานะสุทธิหลังหักรอจ่าย</span>
                  <span className={`text-sm sm:text-base font-bold font-mono ${
                    (currentProjectBalance?.netProjectPosition ?? currentProjectStats.netMargin) >= 0 ? 'text-[#005aa9]' : 'text-rose-600'
                  }`}>
                    {formatCurrency(currentProjectBalance?.netProjectPosition ?? currentProjectStats.netMargin)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Project Cost Breakdown Chart & Major Subcontractors */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-3.5">
            
            {/* Cost Categories Bar Chart */}
            <div className="lg:col-span-2 bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                    การกระจายตัวของหมวดหมู่ต้นทุนในโครงการ
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    จำแนกตามงานโครงสร้างสะพาน, คอนกรีต/เหล็ก, ค่าน้ำมัน และงานผู้รับเหมาช่วง
                  </p>
                </div>
              </div>

              <div className="h-64 sm:h-72 w-full mt-2">
                {costChartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-500">
                    ยังไม่มีข้อมูลการจำแนกหมวดหมู่
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={costChartData} layout="vertical" margin={{ top: 5, right: 30, left: 10, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={true} stroke="#f1f5f9" />
                      <XAxis 
                        type="number" 
                        tickFormatter={(v) => `${(v / 1000000).toFixed(1)}M`}
                        tick={{ fontSize: 10, fill: '#64748b' }}
                      />
                      <YAxis 
                        type="category" 
                        dataKey="name" 
                        width={130}
                        tick={{ fontSize: 10, fill: '#334155' }}
                      />
                      <Tooltip 
                        formatter={(value: any) => [`${formatCurrency(Number(value))}`, 'ยอดค่าใช้จ่าย']}
                        contentStyle={{ backgroundColor: '#ffffff', borderRadius: '8px', fontSize: '11px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                      />
                      <Bar dataKey="amount" radius={[0, 4, 4, 0]}>
                        {costChartData.map((_, index) => (
                          <Cell key={`cell-${index}`} fill={BAR_COLORS[index % BAR_COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Major Suppliers & Subcontractors in this project */}
            <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col">
              <h4 className="text-xs sm:text-sm font-bold text-slate-900 mb-0.5">
                คู่ค้าและผู้รับเหมาหลัก (Top Payees)
              </h4>
              <p className="text-[11px] text-slate-500 mb-2.5">
                ผู้รับจ้างช่วงและผู้จัดหาวัสดุมูลค่าสูงสุดในโครงการ
              </p>

              <div className="space-y-2 overflow-y-auto max-h-72 pr-1 text-xs flex-1">
                {supplierSummary.length === 0 ? (
                  <p className="text-slate-500 text-center py-8">ไม่มีข้อมูลคู่ค้า</p>
                ) : (
                  supplierSummary.map((s, idx) => (
                    <div key={idx} className="p-2.5 rounded-lg bg-slate-50/80 border border-slate-200/80 flex items-center justify-between hover:bg-slate-100/80 transition-colors">
                      <div className="min-w-0 pr-2">
                        <span className="font-semibold text-slate-900 block truncate text-xs" title={s.name}>
                          {s.name}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {s.count} รายการบิล
                        </span>
                      </div>
                      <span className="font-bold text-slate-900 font-mono shrink-0 text-xs">
                        {formatCurrency(s.total)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Project Specific Ledger Table with Filters */}
          <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3">
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                  สมุดบัญชีรายรับ-รายจ่ายโครงการ ({filteredProjectTransactions.length} รายการ)
                </h4>
                <p className="text-[11px] text-slate-500">
                  รายการบัญชีที่ผูกกับ {currentProjectStats.cleanName} (เรียงจากใหม่ไปเก่า)
                </p>
              </div>

              {/* In-table Filter Bar */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-48">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    aria-label="ค้นหาบิลหรือรายละเอียด"
                    value={txSearchQuery}
                    onChange={(e) => setTxSearchQuery(e.target.value)}
                    placeholder="ค้นหาบิล/รายละเอียด..."
                    className="w-full pl-7 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#005aa9] bg-white text-slate-800 placeholder:text-slate-500"
                  />
                </div>

                <div className="relative">
                  <select
                    aria-label="กรองตามหมวดหมู่บัญชี"
                    value={selectedTxCategory}
                    onChange={(e) => setSelectedTxCategory(e.target.value)}
                    className="appearance-none pl-2.5 pr-8 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#005aa9] cursor-pointer"
                  >
                    <option value="all">ทุกหมวดหมู่</option>
                    {projectCategories.map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600 font-semibold bg-slate-50">
                    <th className="py-2 px-2.5">วันที่</th>
                    <th className="py-2 px-2.5">เลขที่เอกสาร</th>
                    <th className="py-2 px-2.5">รายละเอียดรายการ</th>
                    <th className="py-2 px-2.5">หมวดหมู่บัญชี</th>
                    <th className="py-2 px-2.5 text-right">รายรับ (Dr.)</th>
                    <th className="py-2 px-2.5 text-right">รายจ่าย (Cr.)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredProjectTransactions.slice(0, txLimit).map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-1.5 px-2.5 whitespace-nowrap font-medium text-slate-900">{tx.date}</td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap font-mono text-slate-600">{tx.docNo || '-'}</td>
                      <td className="py-1.5 px-2.5">
                        <div className="font-medium text-slate-800">{tx.description}</div>
                        {tx.remarks && <div className="text-[11px] text-slate-500">{tx.remarks}</div>}
                      </td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-medium">
                          {tx.category}
                        </span>
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-bold text-[#009540] whitespace-nowrap font-mono">
                        {tx.debit > 0 ? formatCurrency(tx.debit) : '-'}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-bold text-rose-600 whitespace-nowrap font-mono">
                        {tx.credit > 0 ? formatCurrency(tx.credit) : '-'}
                      </td>
                    </tr>
                  ))}
                  {filteredProjectTransactions.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-500 text-xs">
                        ไม่พบรายการที่ตรงกับเงื่อนไขการค้นหา
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination / Load more if transactions exceed limit */}
            {filteredProjectTransactions.length > txLimit && (
              <div className="mt-3 text-center">
                <button
                  onClick={() => setTxLimit(prev => prev + 50)}
                  className="px-4 py-1.5 rounded-lg text-xs font-bold text-[#005aa9] bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer"
                >
                  แสดงรายการเพิ่มเติม
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

