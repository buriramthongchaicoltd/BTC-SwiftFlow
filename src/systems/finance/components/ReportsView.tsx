import { useMemo, useState, useEffect } from 'react';
import { Transaction, Disbursement } from '../types';
import { 
  formatCurrency, 
  computeOverallStats, 
  computeMonthlyFinancials, 
  computeBalanceSheetSummary,
  computeProjectBalanceSheetList,
  matchesCompanyFilter,
  matchesProjectFilter,
  extractRealCompanyOptions,
  extractRealProjectOptions,
  normalizeProjectKey,
  isTransferTransaction,
  isInitialBalanceTransaction,
  isLoanOrFinancingTransaction,
  isBalanceSheetNonOperatingTransaction,
  getEffectiveOperatingCost,
  categorizeTransaction
} from '../utils/accounting';
import { 
  Printer, 
  Download, 
  TrendingUp,
  TrendingDown,
  DollarSign,
  Percent,
  Building2,
  FileSpreadsheet,
  CalendarRange,
  Scale,
  FileCheck2,
  ChevronDown
} from 'lucide-react';
import { BTCLogo } from './BTCLogo';
import { ProjectsView } from './ProjectsView';
import { TaxSummaryView } from './TaxSummaryView';
import { useMasterData } from '../services/masterDataService';

export type ReportSubTab = 'pl' | 'balance_sheet' | 'project' | 'monthly' | 'tax';

interface ReportsViewProps {
  transactions: Transaction[];
  disbursements?: Disbursement[];
  onExportCSV: (customTransactions?: Transaction[], filenameSuffix?: string) => void;
  initialReportType?: ReportSubTab;
  selectedProjectName?: string;
  onSelectProject?: (pName: string) => void;
}

export function ReportsView({
  transactions,
  disbursements = [],
  onExportCSV,
  initialReportType = 'pl',
  selectedProjectName,
  onSelectProject
}: ReportsViewProps) {
  const [selectedCompanyFilter, setSelectedCompanyFilter] = useState('all');
  const [selectedProjectFilter, setSelectedProjectFilter] = useState(() =>
    selectedProjectName && selectedProjectName !== 'all' ? normalizeProjectKey(selectedProjectName) : 'all'
  );
  const [reportType, setReportType] = useState<ReportSubTab>(initialReportType);

  const masterData = useMasterData();
  const primaryMasterCompany = useMemo(
    () => masterData.companies.find(c => c.isPrimary && c.isActive) || masterData.companies[0],
    [masterData.companies]
  );

  const companyOptions = useMemo(
    () => extractRealCompanyOptions(transactions, disbursements),
    [transactions, disbursements]
  );

  const projectOptions = useMemo(
    () => extractRealProjectOptions(transactions, disbursements, selectedCompanyFilter),
    [transactions, disbursements, selectedCompanyFilter]
  );

  const activeCompanyInfo = useMemo(() => {
    if (selectedCompanyFilter === 'all') return primaryMasterCompany;
    return (
      masterData.companies.find(
        c =>
          matchesCompanyFilter(c.code, selectedCompanyFilter) ||
          matchesCompanyFilter(c.name, selectedCompanyFilter)
      ) || primaryMasterCompany
    );
  }, [selectedCompanyFilter, masterData.companies, primaryMasterCompany]);

  const selectedCompanyLabel = useMemo(() => {
    if (selectedCompanyFilter === 'all') return 'ทุกบริษัทและกิจการร่วมค้า';
    const found = companyOptions.find(c => c.key === selectedCompanyFilter);
    return found ? (found.label !== found.key ? `${found.label} (${found.key})` : found.label) : selectedCompanyFilter;
  }, [selectedCompanyFilter, companyOptions]);

  const selectedProjectLabel = useMemo(() => {
    if (selectedProjectFilter === 'all') return 'ทุกโครงการ';
    const found = projectOptions.find(
      p => p.key === selectedProjectFilter || matchesProjectFilter(p.rawName, selectedProjectFilter)
    );
    return found ? found.label : selectedProjectFilter;
  }, [selectedProjectFilter, projectOptions]);

  useEffect(() => {
    if (initialReportType) {
      setReportType(initialReportType);
    }
  }, [initialReportType]);

  useEffect(() => {
    if (selectedProjectName && selectedProjectName !== 'all') {
      setSelectedProjectFilter(normalizeProjectKey(selectedProjectName));
    } else {
      setSelectedProjectFilter('all');
    }
  }, [selectedProjectName]);

  const handleProjectFilterChange = (nextKey: string) => {
    setSelectedProjectFilter(nextKey);
    if (onSelectProject) {
      if (nextKey === 'all') {
        onSelectProject('all');
      } else {
        const opt = projectOptions.find(p => p.key === nextKey);
        onSelectProject(opt?.rawName || nextKey);
      }
    }
  };

  const handleCompanyFilterChange = (nextCompany: string) => {
    setSelectedCompanyFilter(nextCompany);
    if (selectedProjectFilter !== 'all') {
      const nextOpts = extractRealProjectOptions(transactions, disbursements, nextCompany);
      const stillValid = nextOpts.some(
        p => p.key === selectedProjectFilter || matchesProjectFilter(p.rawName, selectedProjectFilter)
      );
      if (!stillValid) {
        setSelectedProjectFilter('all');
        if (onSelectProject) onSelectProject('all');
      }
    }
  };

  // Company-level data (used for Company Balance Sheet cash accounts & Projects Matrix comparison)
  const companyTransactions = useMemo(() => {
    if (selectedCompanyFilter === 'all') return transactions;
    return transactions.filter(t => matchesCompanyFilter(t.company, selectedCompanyFilter));
  }, [transactions, selectedCompanyFilter]);

  const companyDisbursements = useMemo(() => {
    if (selectedCompanyFilter === 'all') return disbursements;
    return disbursements.filter(d => matchesCompanyFilter(d.company, selectedCompanyFilter));
  }, [disbursements, selectedCompanyFilter]);

  // Company + Project scoped data (used for KPI cards, P&L, Monthly Cash Flow, Tax, and CSV export)
  const scopedTransactions = useMemo(() => {
    if (selectedProjectFilter === 'all') return companyTransactions;
    return companyTransactions.filter(t => matchesProjectFilter(t.project, selectedProjectFilter));
  }, [companyTransactions, selectedProjectFilter]);

  const scopedDisbursements = useMemo(() => {
    if (selectedProjectFilter === 'all') return companyDisbursements;
    return companyDisbursements.filter(d => matchesProjectFilter(d.project, selectedProjectFilter));
  }, [companyDisbursements, selectedProjectFilter]);

  const stats = useMemo(() => computeOverallStats(scopedTransactions), [scopedTransactions]);
  const monthlyFinancials = useMemo(() => computeMonthlyFinancials(scopedTransactions), [scopedTransactions]);
  const balanceSheet = useMemo(
    () => computeBalanceSheetSummary(companyTransactions, companyDisbursements),
    [companyTransactions, companyDisbursements]
  );
  const projectBalanceSheets = useMemo(
    () => computeProjectBalanceSheetList(companyTransactions, companyDisbursements),
    [companyTransactions, companyDisbursements]
  );
  const selectedProjectBalance = useMemo(() => {
    if (selectedProjectFilter === 'all') return null;
    const matched = projectBalanceSheets.find(
      p => matchesProjectFilter(p.projectName, selectedProjectFilter) || matchesProjectFilter(p.code, selectedProjectFilter)
    );
    if (matched) return matched;
    const opt = projectOptions.find(p => p.key === selectedProjectFilter);
    return {
      projectName: opt?.rawName || selectedProjectFilter,
      cleanName: opt?.name || selectedProjectFilter,
      code: opt?.code || '-',
      totalIncome: 0,
      paidExpense: 0,
      cashMargin: 0,
      approvedUnpaidCount: 0,
      approvedUnpaidAmount: 0,
      pendingReviewCount: 0,
      pendingReviewAmount: 0,
      retentionHeld: 0,
      totalCommitments: 0,
      netProjectPosition: 0,
      unreconciledCount: 0,
      unreconciledAmount: 0,
      transactionCount: 0
    };
  }, [projectBalanceSheets, selectedProjectFilter, projectOptions]);

  // Real data-driven revenue breakdown
  const revenueBreakdown = useMemo(() => {
    let contractIncome = 0;
    let pnIncome = 0;
    let otherIncome = 0;

    scopedTransactions.forEach(t => {
      if (t.debit <= 0) return;
      if (
        isTransferTransaction(t) ||
        isInitialBalanceTransaction(t) ||
        isLoanOrFinancingTransaction(t) ||
        isBalanceSheetNonOperatingTransaction(t)
      ) return;

      const desc = (t.description || '').toLowerCase();
      const cat = (t.category || '').toLowerCase();
      const text = `${desc} ${cat}`;

      if (text.includes('p/n') || text.includes('ตั๋วสัญญา') || text.includes('ตั๋ว')) {
        pnIncome += t.debit;
      } else if (text.includes('ดอกเบี้ย') || text.includes('ทดรอง') || text.includes('คืนเงิน') || text.includes('อื่นๆ')) {
        otherIncome += t.debit;
      } else {
        contractIncome += t.debit;
      }
    });

    const total = contractIncome + pnIncome + otherIncome;
    return {
      contractIncome,
      pnIncome,
      otherIncome,
      total: total > 0 ? total : stats.totalIncome
    };
  }, [scopedTransactions, stats.totalIncome]);

  // Breakdown of direct construction cost vs administrative (TFRS & Revenue Code aligned)
  const costBreakdown = useMemo(() => {
    let mainMaterialCost = 0;
    let generalMaterialCost = 0;
    let subcontractorCost = 0;
    let transportCost = 0;
    let equipmentRentalCost = 0;
    let fuelCost = 0;
    let sparePartsCost = 0;
    let salaryCost = 0;
    let taxCost = 0;
    let ssoCost = 0;
    let utilityCost = 0;
    let insuranceFeeCost = 0;
    let retentionRefundCost = 0;
    let bankFeeCost = 0;
    let otherCost = 0;

    scopedTransactions.forEach(t => {
      if (t.credit <= 0) return;
      const isTransfer = isTransferTransaction(t);
      const isInitial = isInitialBalanceTransaction(t);
      const isLoan = isLoanOrFinancingTransaction(t);
      const bsNature = isBalanceSheetNonOperatingTransaction(t);
      if (isTransfer || isInitial || isLoan || bsNature) return;

      const group = categorizeTransaction(t);
      const opCost = getEffectiveOperatingCost(t);

      if (group === 'วัสดุก่อสร้างหลัก') {
        mainMaterialCost += opCost;
      } else if (group === 'วัสดุก่อสร้างทั่วไป') {
        generalMaterialCost += opCost;
      } else if (group === 'ค่าผลงานผู้รับเหมา') {
        subcontractorCost += opCost;
      } else if (group === 'ค่าขนส่ง / บรรทุก') {
        transportCost += opCost;
      } else if (group === 'ค่าเช่าเครื่องจักรและอุปกรณ์') {
        equipmentRentalCost += opCost;
      } else if (group === 'เชื้อเพลิง / น้ำมัน') {
        fuelCost += opCost;
      } else if (group === 'อะไหล่') {
        sparePartsCost += opCost;
      } else if (group === 'เงินเดือนพนักงาน') {
        salaryCost += opCost;
      } else if (group === 'ภาษี') {
        taxCost += opCost;
      } else if (group === 'ประกันสังคม') {
        ssoCost += opCost;
      } else if (group === 'สาธารณูปโภค') {
        utilityCost += opCost;
      } else if (group === 'ค่าประกันภัยและค่าธรรมเนียม') {
        insuranceFeeCost += opCost;
      } else if (group === 'คืนประกันผลงานผู้รับเหมา') {
        retentionRefundCost += opCost;
      } else if (group === 'ค่าธรรมเนียมธนาคารและดอกเบี้ย') {
        bankFeeCost += opCost;
      } else {
        otherCost += opCost;
      }
    });

    const directCost =
      mainMaterialCost +
      generalMaterialCost +
      subcontractorCost +
      transportCost +
      equipmentRentalCost +
      fuelCost +
      sparePartsCost +
      salaryCost;
    const adminCost =
      taxCost +
      ssoCost +
      utilityCost +
      insuranceFeeCost +
      retentionRefundCost +
      bankFeeCost +
      otherCost;

    return {
      mainMaterialCost,
      generalMaterialCost,
      subcontractorCost,
      transportCost,
      equipmentRentalCost,
      fuelCost,
      sparePartsCost,
      salaryCost,
      taxCost,
      ssoCost,
      utilityCost,
      insuranceFeeCost,
      retentionRefundCost,
      bankFeeCost,
      otherCost,
      directCost,
      adminCost,
      totalCost: directCost + adminCost
    };
  }, [scopedTransactions]);

  const handlePrint = () => {
    window.print();
  };

  const handleScopedExportCSV = () => {
    const parts: string[] = [];
    if (selectedCompanyFilter !== 'all') parts.push(selectedCompanyFilter);
    if (selectedProjectFilter !== 'all') parts.push(selectedProjectFilter);
    onExportCSV(scopedTransactions, parts.join('_') || undefined);
  };

  const profitMarginPercent = stats.totalIncome > 0 
    ? ((stats.netOperatingProfit / stats.totalIncome) * 100).toFixed(1) 
    : '0.0';

  return (
    <div className="space-y-4 pb-8">
      {/* 1. Unified Report Tabs + Company/Project Filters & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 no-print">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            onClick={() => setReportType('pl')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
              reportType === 'pl' 
                ? 'bg-white text-slate-900 shadow-2xs font-semibold' 
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
            <span>งบกำไรขาดทุน (P&L)</span>
          </button>
          <button
            onClick={() => setReportType('balance_sheet')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
              reportType === 'balance_sheet' 
                ? 'bg-white text-slate-900 shadow-2xs font-semibold' 
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Scale className="w-3.5 h-3.5 text-[#005aa9]" />
            <span>งบดุลเบื้องต้น (ภาพรวม & รายโครงการ)</span>
          </button>
          <button
            onClick={() => setReportType('project')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
              reportType === 'project' 
                ? 'bg-white text-slate-900 shadow-2xs font-semibold' 
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 text-slate-500" />
            <span>ต้นทุน & กำไรรายโครงการ</span>
          </button>
          <button
            onClick={() => setReportType('monthly')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
              reportType === 'monthly' 
                ? 'bg-white text-slate-900 shadow-2xs font-semibold' 
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CalendarRange className="w-3.5 h-3.5 text-slate-500" />
            <span>กระแสเงินสดรายเดือน</span>
          </button>
          <button
            onClick={() => setReportType('tax')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
              reportType === 'tax' 
                ? 'bg-white text-slate-900 shadow-2xs font-semibold' 
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5 text-slate-500" />
            <span>สรุปภาษี & ประกันสังคม</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <select
              aria-label="กรองตามบริษัท / กิจการร่วมค้า"
              value={selectedCompanyFilter}
              onChange={(e) => handleCompanyFilterChange(e.target.value)}
              className="appearance-none pl-3 pr-8 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 cursor-pointer"
              title="กรองตามบริษัท / กิจการร่วมค้า"
            >
              <option value="all">รวมทุกบริษัท & กิจการร่วมค้า</option>
              {companyOptions.map(c => (
                <option key={c.key} value={c.key}>
                  {c.label !== c.key ? `${c.label} (${c.key})` : c.label}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
          </div>

          <div className="relative">
            <select
              aria-label="กรองตามโครงการ"
              value={selectedProjectFilter}
              onChange={(e) => handleProjectFilterChange(e.target.value)}
              className="appearance-none pl-3 pr-8 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 cursor-pointer max-w-[260px] truncate"
              title="กรองตามโครงการ"
            >
              <option value="all">รวมทุกโครงการ</option>
              {projectOptions.map(p => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
          </div>

          {(selectedCompanyFilter !== 'all' || selectedProjectFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSelectedCompanyFilter('all');
                handleProjectFilterChange('all');
              }}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-600 bg-white hover:bg-rose-50 border border-slate-200 transition-colors cursor-pointer"
              title="รีเซ็ตตัวกรองกลับเป็นภาพรวมทั้งหมด"
            >
              ดูรวมทั้งหมด
            </button>
          )}

          <button
            type="button"
            onClick={handlePrint}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-slate-50 text-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer border border-slate-200"
          >
            <Printer className="w-3.5 h-3.5 text-slate-500" />
            <span>พิมพ์รายงาน</span>
          </button>

          <button
            type="button"
            onClick={handleScopedExportCSV}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#009540] hover:bg-[#007f36] text-white transition-colors flex items-center gap-1.5 cursor-pointer"
            title={selectedCompanyFilter !== 'all' || selectedProjectFilter !== 'all' ? 'ส่งออก CSV ตามบริษัทและโครงการที่เลือกกรอง' : 'ส่งออก CSV ทั้งหมด'}
          >
            <Download className="w-3.5 h-3.5" />
            <span>ส่งออก CSV</span>
          </button>
        </div>
      </div>

      {/* 3. Executive Financial KPI Cards (Shown only on P&L and Monthly Cash Flow tabs to avoid duplicating Balance Sheet / Project / Tax summaries) */}
      {(reportType === 'pl' || reportType === 'monthly') && (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        <div className="bg-white p-4 rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-medium">รายรับจากการดำเนินงาน</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-lg sm:text-xl font-bold text-emerald-600 font-mono tabular-nums">
            {formatCurrency(stats.totalIncome)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            ค่างวดงานก่อสร้าง & เงินเบิกตามงวดงาน
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-medium">ต้นทุน & ค่าใช้จ่ายรวม</span>
            <TrendingDown className="w-4 h-4 text-rose-600" />
          </div>
          <div className="mt-2 text-lg sm:text-xl font-bold text-rose-600 font-mono tabular-nums">
            {formatCurrency(stats.totalExpense)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            ต้นทุนทางตรง + บริหารสำนักงาน + ภาษี
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-medium">กำไรสุทธิจากการดำเนินงาน</span>
            <DollarSign className="w-4 h-4 text-[#005aa9]" />
          </div>
          <div className={`mt-2 text-lg sm:text-xl font-bold font-mono tabular-nums ${
            stats.netOperatingProfit >= 0 ? 'text-[#005aa9]' : 'text-rose-600'
          }`}>
            {formatCurrency(stats.netOperatingProfit)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            ส่วนต่างรายรับหักค่าใช้จ่ายทั้งหมด
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-medium">อัตรากำไรสุทธิ</span>
            <Percent className="w-4 h-4 text-slate-500" />
          </div>
          <div className={`mt-2 text-lg sm:text-xl font-bold font-mono tabular-nums ${
            Number(profitMarginPercent) >= 0 ? 'text-slate-900' : 'text-rose-600'
          }`}>
            {profitMarginPercent}%
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {Number(profitMarginPercent) >= 15 ? 'ผลการดำเนินงานอยู่ในเกณฑ์ดีเยี่ยม' : 'ผลตอบแทนจากการดำเนินงาน'}
          </p>
        </div>
      </div>
      )}

      {/* View 4 & 5 Full-Width Interactive Tabs (Projects Deep-Dive / Tax Summary) */}
      {reportType === 'project' && (
        <ProjectsView
          transactions={companyTransactions}
          disbursements={companyDisbursements}
          selectedCompanyFilter={selectedCompanyFilter}
          selectedProjectName={selectedProjectFilter !== 'all' ? selectedProjectFilter : undefined}
          onSelectProject={(p) => handleProjectFilterChange(p === 'all' ? 'all' : normalizeProjectKey(p))}
          embedded
        />
      )}

      {reportType === 'tax' && (
        <TaxSummaryView
          transactions={scopedTransactions}
          disbursements={scopedDisbursements}
          selectedCompanyLabel={selectedCompanyLabel}
          selectedProjectLabel={selectedProjectFilter !== 'all' ? selectedProjectLabel : undefined}
          embedded
        />
      )}

      {/* 4. Main Content Sheet (Printable Layout for P&L, Balance Sheet, Monthly) */}
      {(reportType === 'pl' || reportType === 'balance_sheet' || reportType === 'monthly') && (
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-xs print:border-0 print:shadow-none print:p-0">
        
        {/* Document Header: Official Letterhead on Print Only */}
        <div className="hidden print:flex flex-col items-center text-center gap-1 pb-3 mb-3 border-b border-slate-200">
          <BTCLogo
            size="lg"
            showText={true}
            showPhone={true}
            logoUrl={activeCompanyInfo?.logoUrl}
            companyCode={activeCompanyInfo?.code}
            companyName={activeCompanyInfo?.name}
          />
          <h1 className="text-base font-black text-slate-900 mt-1">
            {selectedCompanyLabel}
            {selectedProjectFilter !== 'all' ? ` · โครงการ: ${selectedProjectLabel}` : ''}
          </h1>
          <p className="text-[11px] text-slate-500">
            ข้อมูลอ้างอิงจากสมุดรายวันบัญชีและใบขอตั้งเบิกในระบบ
            {activeCompanyInfo?.phone ? ` • โทร: ${activeCompanyInfo.phone}` : ''}
            {` • วันที่พิมพ์: ${new Date().toLocaleDateString('th-TH')}`}
          </p>
        </div>

        {/* View 1: Profit & Loss Statement */}
        {reportType === 'pl' && (
          <div className="space-y-3.5 max-w-4xl mx-auto text-xs sm:text-sm">
            
            {/* 1. Revenue Section */}
            <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
              <div className="bg-emerald-50/80 px-3.5 py-2.5 font-bold text-emerald-950 flex items-center justify-between border-b border-emerald-200/80">
                <span className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[11px]">1</span>
                  รายรับจากการดำเนินงาน (Operating Revenues)
                </span>
                <span className="text-[#009540] font-mono text-sm sm:text-base">
                  {formatCurrency(stats.totalIncome)}
                </span>
              </div>
              <div className="divide-y divide-slate-100 px-3.5 py-1 text-slate-700">
                <div className="flex items-center justify-between py-1.5">
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                    <span>รับค่างวดงานก่อสร้างทางหลวงและโครงการ</span>
                  </div>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatCurrency(revenueBreakdown.contractIncome)}
                  </span>
                </div>
                {revenueBreakdown.pnIncome > 0 && (
                  <div className="flex items-center justify-between py-1.5">
                    <div className="flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                      <span>รับเงินวางตั๋วสัญญาใช้เงิน (P/N Against Work Done)</span>
                    </div>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatCurrency(revenueBreakdown.pnIncome)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between py-1.5">
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                    <span>ดอกเบี้ยรับ, รับคืนเงินทดรอง & รายรับอื่นๆ</span>
                  </div>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatCurrency(revenueBreakdown.otherIncome)}
                  </span>
                </div>
              </div>
            </div>

            {/* 2. Direct Construction Costs */}
            <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
              <div className="bg-slate-50 px-3.5 py-2.5 font-bold text-slate-800 flex items-center justify-between border-b border-slate-200">
                <span className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-slate-700 text-white flex items-center justify-center text-[11px]">2</span>
                  ต้นทุนงานก่อสร้างทางตรง (Direct Construction Costs)
                </span>
                <span className="text-rose-600 font-mono text-sm sm:text-base">
                  {formatCurrency(costBreakdown.directCost)}
                </span>
              </div>
              <div className="divide-y divide-slate-100 px-3.5 py-1 text-slate-600">
                <div className="flex items-center justify-between py-1.5">
                  <span>• วัสดุก่อสร้างหลัก (คอนกรีต, เหล็ก, ท่อ, แอสฟัลต์, หินคลุก)</span>
                  <span className="font-mono font-medium text-slate-900">{formatCurrency(costBreakdown.mainMaterialCost)}</span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span>• วัสดุก่อสร้างทั่วไป</span>
                  <span className="font-mono font-medium text-slate-900">{formatCurrency(costBreakdown.generalMaterialCost)}</span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span>• ค่าผลงานผู้รับเหมา</span>
                  <span className="font-mono font-medium text-slate-900">{formatCurrency(costBreakdown.subcontractorCost)}</span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span>• ค่าขนส่ง / บรรทุก</span>
                  <span className="font-mono font-medium text-slate-900">{formatCurrency(costBreakdown.transportCost)}</span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span>• ค่าเช่าเครื่องจักรและอุปกรณ์</span>
                  <span className="font-mono font-medium text-slate-900">{formatCurrency(costBreakdown.equipmentRentalCost)}</span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span>• เชื้อเพลิง / น้ำมัน</span>
                  <span className="font-mono font-medium text-slate-900">{formatCurrency(costBreakdown.fuelCost)}</span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span>• อะไหล่ (และซ่อมบำรุงเครื่องจักร)</span>
                  <span className="font-mono font-medium text-slate-900">{formatCurrency(costBreakdown.sparePartsCost)}</span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span>• เงินเดือนพนักงาน</span>
                  <span className="font-mono font-medium text-slate-900">{formatCurrency(costBreakdown.salaryCost)}</span>
                </div>
              </div>
            </div>

            {/* Subtotal: Gross Profit Margin */}
            <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl flex items-center justify-between font-bold text-xs sm:text-sm">
              <span className="text-[#005aa9] flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-[#005aa9]" />
                กำไรขั้นต้นจากการก่อสร้าง (Gross Profit Margin)
              </span>
              <span className="text-[#005aa9] font-mono text-sm sm:text-base font-bold">
                {formatCurrency(stats.totalIncome - costBreakdown.directCost)}
              </span>
            </div>

            {/* 3. Administrative & Tax Costs */}
            <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
              <div className="bg-slate-50 px-3.5 py-2.5 font-bold text-slate-800 flex items-center justify-between border-b border-slate-200">
                <span className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-slate-700 text-white flex items-center justify-center text-[11px]">3</span>
                  ค่าใช้จ่ายบริหาร, การเงิน & ภาษี (Admin & Finance Expenses)
                </span>
                <span className="text-slate-700 font-mono text-sm sm:text-base">
                  {formatCurrency(costBreakdown.adminCost)}
                </span>
              </div>
              <div className="divide-y divide-slate-100 px-3.5 py-1 text-slate-600">
                <div className="flex items-center justify-between py-1.5">
                  <span>• ภาษี</span>
                  <span className="font-mono font-medium text-slate-900">{formatCurrency(costBreakdown.taxCost)}</span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span>• ประกันสังคม</span>
                  <span className="font-mono font-medium text-slate-900">{formatCurrency(costBreakdown.ssoCost)}</span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span>• สาธารณูปโภค (ไฟฟ้า, ประปา, สื่อสาร)</span>
                  <span className="font-mono font-medium text-slate-900">{formatCurrency(costBreakdown.utilityCost)}</span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span>• ค่าประกันภัย, พ.ร.บ. และค่าธรรมเนียมราชการ</span>
                  <span className="font-mono font-medium text-slate-900">{formatCurrency(costBreakdown.insuranceFeeCost)}</span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span>• คืนประกันผลงานผู้รับเหมา</span>
                  <span className="font-mono font-medium text-slate-900">{formatCurrency(costBreakdown.retentionRefundCost)}</span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span>• ค่าธรรมเนียมธนาคาร, หนังสือค้ำประกัน (L/G) & ดอกเบี้ย</span>
                  <span className="font-mono font-medium text-slate-900">{formatCurrency(costBreakdown.bankFeeCost)}</span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span>• ค่าบริการ, สำนักงาน & ทั่วไป</span>
                  <span className="font-mono font-medium text-slate-900">{formatCurrency(costBreakdown.otherCost)}</span>
                </div>
              </div>
            </div>

            {/* 4. Net Operating Profit Highlight */}
            <div className="p-3.5 sm:p-4 bg-linear-to-r from-emerald-50 via-teal-50 to-blue-50 border-2 border-emerald-400 rounded-xl flex items-center justify-between font-black text-sm sm:text-base shadow-xs">
              <div className="flex flex-col">
                <span className="text-emerald-950 font-bold">กำไรสุทธิจากการดำเนินงาน (Net Operating Profit)</span>
                <span className="text-[11px] font-normal text-slate-500">ผลต่างรายรับหักต้นทุนและค่าใช้จ่ายจริงทั้งหมด</span>
              </div>
              <span className={`font-mono text-lg sm:text-xl ${
                stats.netOperatingProfit >= 0 ? 'text-[#009540]' : 'text-rose-600'
              }`}>
                {formatCurrency(stats.netOperatingProfit)}
              </span>
            </div>
          </div>
        )}

        {/* View 1.5: Preliminary Balance Sheet (Overall & Per-Project) */}
        {reportType === 'balance_sheet' && (
          <div className="space-y-5">
            {/* Project Scope Switcher & Statement Coverage Info */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 no-print">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-700">ขอบเขตงบดุลเบื้องต้น:</span>
                <div className="relative">
                  <select
                    aria-label="ขอบเขตงบดุลเบื้องต้น"
                    value={selectedProjectFilter}
                    onChange={(e) => handleProjectFilterChange(e.target.value)}
                    className="appearance-none pl-2.5 pr-8 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 cursor-pointer max-w-[280px] truncate"
                  >
                    <option value="all">ภาพรวมระดับบริษัท (เงินสดทุกบัญชี + หนี้สินรวม)</option>
                    {projectOptions.map(p => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
                {selectedProjectBalance && (
                  <button
                    type="button"
                    onClick={() => handleProjectFilterChange('all')}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#005aa9] bg-blue-50 hover:bg-blue-100 border border-blue-200 cursor-pointer"
                  >
                    กลับภาพรวม
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                <span>รวมยอดเงินสด/OD จากสมุดบัญชี (ดูรายเล่มได้ที่ บัญชี & ชนสเตทเมนต์)</span>
                {!selectedProjectBalance && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => setReportType('project')}
                      className="font-semibold text-[#005aa9] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      เปรียบเทียบรายโครงการ
                    </button>
                  </>
                )}
              </div>
            </div>

            {!selectedProjectBalance ? (
              <>
                {/* Company-Wide Preliminary Balance Sheet Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40">
                    <div className="text-[11px] font-semibold text-emerald-800">สินทรัพย์หมุนเวียนและเงินฝากรวม (Assets)</div>
                    <div className="text-lg font-bold font-mono text-[#009540] tabular-nums mt-1">
                      {formatCurrency(balanceSheet.totalAssets)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/40">
                    <div className="text-[11px] font-semibold text-rose-800">หนี้สินและใบตั้งเบิกค้างจ่ายรวม (Liabilities)</div>
                    <div className="text-lg font-bold font-mono text-rose-600 tabular-nums mt-1">
                      {formatCurrency(balanceSheet.totalLiabilities)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl border border-blue-200 bg-blue-50/40">
                    <div className="text-[11px] font-semibold text-blue-900">ฐานะการเงินสุทธิเบื้องต้น (Net Position)</div>
                    <div className={`text-lg font-bold font-mono tabular-nums mt-1 ${
                      balanceSheet.netWorth >= 0 ? 'text-[#005aa9]' : 'text-rose-600'
                    }`}>
                      {formatCurrency(balanceSheet.netWorth)}
                    </div>
                  </div>
                </div>

                {/* Two-sided Assets vs Liabilities & Equity */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                  {/* Left: Assets */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="bg-emerald-50/80 px-3.5 py-2.5 border-b border-emerald-200/80 flex items-center justify-between font-bold text-emerald-950">
                      <span>สินทรัพย์หมุนเวียนและสภาพคล่อง (Assets)</span>
                      <span className="font-mono text-[#009540]">{formatCurrency(balanceSheet.totalAssets)}</span>
                    </div>
                    <div className="divide-y divide-slate-100 p-3.5 space-y-2">
                      <div className="py-1.5 flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800">
                          1. เงินสดและเงินฝากธนาคาร ({balanceSheet.cashBankAccounts.length} บัญชีที่มียอดบวก)
                        </span>
                        <span className="font-mono font-semibold text-slate-900 shrink-0">
                          {formatCurrency(balanceSheet.totalCashInBanks)}
                        </span>
                      </div>

                      {balanceSheet.shortTermFundAccounts.length > 0 && (
                        <div className="pt-2 flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800">
                            2. เงินลงทุนระยะสั้น / กองทุนเปิด ({balanceSheet.shortTermFundAccounts.length} บัญชี)
                          </span>
                          <span className="font-mono font-semibold text-slate-900 shrink-0">
                            {formatCurrency(balanceSheet.totalShortTermFunds)}
                          </span>
                        </div>
                      )}

                      {balanceSheet.intercompanyReceivable > 0 && (
                        <div className="pt-2 flex items-center justify-between font-semibold text-slate-800">
                          <span>3. ลูกหนี้เงินให้กู้ยืม / วงเงินสดย่อย / เงินทดรองสุทธิ</span>
                          <span className="font-mono text-slate-900">{formatCurrency(balanceSheet.intercompanyReceivable)}</span>
                        </div>
                      )}

                      {balanceSheet.fixedAssetsValue > 0 && (
                        <div className="pt-2 flex items-center justify-between font-semibold text-slate-800">
                          <span>4. ทรัพย์สินถาวรและยานพาหนะ (ราคาทุนก่อนหักค่าเสื่อม)</span>
                          <span className="font-mono text-slate-900">{formatCurrency(balanceSheet.fixedAssetsValue)}</span>
                        </div>
                      )}

                      {balanceSheet.depositsReceivable > 0 && (
                        <div className="pt-2 flex items-center justify-between font-semibold text-slate-800">
                          <span>5. เงินมัดจำและเงินประกันรับคืน</span>
                          <span className="font-mono text-slate-900">{formatCurrency(balanceSheet.depositsReceivable)}</span>
                        </div>
                      )}

                      {balanceSheet.clearingNetReceivable > 0 && (
                        <div className="pt-2 flex items-center justify-between font-semibold text-slate-800">
                          <span>6. เงินนำส่งรอกระทบยอด / หักคืนพนักงาน (Clearing)</span>
                          <span className="font-mono text-slate-900">{formatCurrency(balanceSheet.clearingNetReceivable)}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Liabilities & Equity */}
                  <div className="space-y-4">
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="bg-rose-50/80 px-3.5 py-2.5 border-b border-rose-200/80 flex items-center justify-between font-bold text-rose-950">
                        <span>หนี้สินและภาระผูกพัน (Liabilities & Obligations)</span>
                        <span className="font-mono text-rose-600">{formatCurrency(balanceSheet.totalLiabilities)}</span>
                      </div>
                      <div className="divide-y divide-slate-100 px-3.5 py-2 text-slate-700">
                        <div className="py-1.5 flex items-center justify-between">
                          <span className="font-semibold text-slate-800">
                            1. เงินเบิกเกินบัญชีธนาคาร (Bank OD · {balanceSheet.overdraftAccounts.length} บัญชี)
                          </span>
                          <span className="font-mono font-semibold text-rose-600">{formatCurrency(balanceSheet.totalOverdraft)}</span>
                        </div>

                        <div className="py-1.5 flex items-center justify-between">
                          <span>2. ใบขอตั้งเบิกอนุมัติแล้วรอโอนจ่าย ({balanceSheet.approvedUnpaidCount} ใบ)</span>
                          <span className="font-mono font-semibold text-slate-900">{formatCurrency(balanceSheet.approvedUnpaidAmount)}</span>
                        </div>

                        <div className="py-1.5 flex items-center justify-between">
                          <span>3. ใบขอตั้งเบิกรอพิจารณาอนุมัติ ({balanceSheet.pendingReviewCount} ใบ)</span>
                          <span className="font-mono font-semibold text-slate-900">{formatCurrency(balanceSheet.pendingReviewAmount)}</span>
                        </div>

                        <div className="py-1.5 flex items-center justify-between">
                          <span>4. เงินประกันผลงานหักสะสมรอคืน (Retention Payable)</span>
                          <span className="font-mono font-semibold text-slate-900">{formatCurrency(balanceSheet.retentionPayable)}</span>
                        </div>

                        {balanceSheet.intercompanyPayable > 0 && (
                          <div className="py-1.5 flex items-center justify-between">
                            <span>5. เจ้าหนี้เงินยืมระหว่างกิจการสุทธิ</span>
                            <span className="font-mono font-semibold text-slate-900">{formatCurrency(balanceSheet.intercompanyPayable)}</span>
                          </div>
                        )}

                        {balanceSheet.clearingPayable > 0 && (
                          <div className="py-1.5 flex items-center justify-between">
                            <span>6. เงินหักนำส่งค้างจ่าย (เช่น กยศ.)</span>
                            <span className="font-mono font-semibold text-slate-900">{formatCurrency(balanceSheet.clearingPayable)}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="bg-blue-50/80 px-3.5 py-2.5 border-b border-blue-200/80 flex items-center justify-between font-bold text-blue-950">
                        <span>ส่วนของทุนและฐานะสุทธิเบื้องต้น (Net Worth)</span>
                        <span className={`font-mono ${balanceSheet.netWorth >= 0 ? 'text-[#005aa9]' : 'text-rose-600'}`}>
                          {formatCurrency(balanceSheet.netWorth)}
                        </span>
                      </div>
                      <div className="divide-y divide-slate-100 px-3.5 py-2 text-slate-700">
                        <div className="py-1.5 flex items-center justify-between">
                          <span>ยอดตั้งต้นยกมาทุกบัญชี (Opening Cash Capital)</span>
                          <span className="font-mono font-medium text-slate-900">{formatCurrency(balanceSheet.openingBalances)}</span>
                        </div>
                        <div className="py-1.5 flex items-center justify-between">
                          <span>กำไร/ขาดทุนสะสมจากการดำเนินงาน (จากงบ P&L)</span>
                          <span className={`font-mono font-medium ${balanceSheet.retainedOperatingProfit >= 0 ? 'text-[#009540]' : 'text-rose-600'}`}>
                            {formatCurrency(balanceSheet.retainedOperatingProfit)}
                          </span>
                        </div>
                        {Math.abs(balanceSheet.interTransferNet) > 0.01 && (
                          <div className="py-1.5 flex items-center justify-between">
                            <span>ส่วนต่างโอนระหว่างบัญชี / ระหว่างบริษัท</span>
                            <span className="font-mono font-medium text-slate-900">{formatCurrency(balanceSheet.interTransferNet)}</span>
                          </div>
                        )}
                        <div className="py-1.5 flex items-center justify-between">
                          <span>หัก ภาระใบตั้งเบิกค้างจ่าย & ประกันผลงานสะสม</span>
                          <span className="font-mono font-medium text-rose-600">
                            {formatCurrency(balanceSheet.accrualCommitmentsAdjustment)}
                          </span>
                        </div>
                        <div className="py-2 flex items-center justify-between font-bold text-slate-900 bg-slate-50/80 -mx-3.5 px-3.5">
                          <span>ตรวจสอบสมการ: หนี้สิน + ฐานะสุทธิ = สินทรัพย์รวม</span>
                          <span className="font-mono text-[#005aa9]">
                            {formatCurrency(balanceSheet.totalLiabilities + balanceSheet.netWorth)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

              </>
            ) : (
              /* Single Project Preliminary Balance Sheet */
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40">
                    <div className="text-[11px] font-semibold text-emerald-800">ค่างวดงาน / รายรับสะสม</div>
                    <div className="text-lg font-bold font-mono text-[#009540] tabular-nums mt-1">
                      {formatCurrency(selectedProjectBalance.totalIncome)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/40">
                    <div className="text-[11px] font-semibold text-rose-800">ต้นทุนจ่ายจริง (สมุดบัญชี)</div>
                    <div className="text-lg font-bold font-mono text-rose-600 tabular-nums mt-1">
                      {formatCurrency(selectedProjectBalance.paidExpense)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/40">
                    <div className="text-[11px] font-semibold text-amber-800">ภาระตั้งเบิกรอจ่าย & ประกันผลงาน</div>
                    <div className="text-lg font-bold font-mono text-amber-700 tabular-nums mt-1">
                      {formatCurrency(selectedProjectBalance.totalCommitments)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl border border-blue-200 bg-blue-50/40">
                    <div className="text-[11px] font-semibold text-blue-900">ฐานะสุทธิโครงการเบื้องต้น</div>
                    <div className={`text-lg font-bold font-mono tabular-nums mt-1 ${
                      selectedProjectBalance.netProjectPosition >= 0 ? 'text-[#005aa9]' : 'text-rose-600'
                    }`}>
                      {formatCurrency(selectedProjectBalance.netProjectPosition)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="bg-slate-50 px-3.5 py-2.5 border-b border-slate-200 font-bold text-slate-900">
                      รายรับและกระแสเงินสดโครงการ (Project Cash Flow Position)
                    </div>
                    <div className="divide-y divide-slate-100 px-3.5 py-2 text-slate-700">
                      <div className="py-2 flex items-center justify-between">
                        <span>รายรับค่างวดงานสะสม</span>
                        <span className="font-mono font-semibold text-[#009540]">{formatCurrency(selectedProjectBalance.totalIncome)}</span>
                      </div>
                      <div className="py-2 flex items-center justify-between">
                        <span>หัก ต้นทุนก่อสร้างจ่ายจริง ({selectedProjectBalance.transactionCount} รายการบัญชี)</span>
                        <span className="font-mono font-semibold text-rose-600">-{formatCurrency(selectedProjectBalance.paidExpense)}</span>
                      </div>
                      <div className="py-2 flex items-center justify-between font-bold text-slate-900">
                        <span>คงเหลือเงินสดโครงการ (ก่อนหักภาระรอจ่าย)</span>
                        <span className="font-mono">{formatCurrency(selectedProjectBalance.cashMargin)}</span>
                      </div>
                      <div className="py-2 flex items-center justify-between text-[11px] text-amber-700">
                        <span>รายการบัญชีโครงการที่ยังรอชนสเตทเมนต์</span>
                        <span className="font-mono font-semibold">
                          {selectedProjectBalance.unreconciledCount} รายการ ({formatCurrency(selectedProjectBalance.unreconciledAmount)})
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="bg-rose-50/70 px-3.5 py-2.5 border-b border-rose-200/80 font-bold text-rose-950">
                      หนี้สินและภาระผูกพันคงค้างของโครงการ (Project Liabilities)
                    </div>
                    <div className="divide-y divide-slate-100 px-3.5 py-2 text-slate-700">
                      <div className="py-2 flex items-center justify-between">
                        <span>ใบขอตั้งเบิกอนุมัติแล้วรอโอน ({selectedProjectBalance.approvedUnpaidCount} ใบ)</span>
                        <span className="font-mono font-semibold text-amber-700">{formatCurrency(selectedProjectBalance.approvedUnpaidAmount)}</span>
                      </div>
                      <div className="py-2 flex items-center justify-between">
                        <span>ใบขอตั้งเบิกรอตรวจสอบ/อนุมัติ ({selectedProjectBalance.pendingReviewCount} ใบ)</span>
                        <span className="font-mono font-semibold text-slate-900">{formatCurrency(selectedProjectBalance.pendingReviewAmount)}</span>
                      </div>
                      <div className="py-2 flex items-center justify-between">
                        <span>เงินประกันผลงานหักสะสมในโครงการ</span>
                        <span className="font-mono font-semibold text-slate-900">{formatCurrency(selectedProjectBalance.retentionHeld)}</span>
                      </div>
                      <div className="py-2 flex items-center justify-between font-bold text-slate-900 bg-blue-50/60 -mx-3.5 px-3.5">
                        <span>กำไร / ฐานะสุทธิโครงการหลังหักภาระผูกพันทั้งหมด</span>
                        <span className={`font-mono ${selectedProjectBalance.netProjectPosition >= 0 ? 'text-[#005aa9]' : 'text-rose-600'}`}>
                          {formatCurrency(selectedProjectBalance.netProjectPosition)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <p className="text-[11px] text-slate-500">
              * หมายเหตุ: {selectedProjectBalance
                ? 'งบดุลระดับโครงการแสดงรายรับ-ต้นทุนจ่ายจริงและภาระใบตั้งเบิก/ประกันผลงานเฉพาะโครงการนี้ ส่วนยอดเงินฝากธนาคารจะแสดงในมุมมอง "รวมทุกโครงการ" เนื่องจาก 1 บัญชีธนาคารใช้หมุนเวียนระดับบริษัท'
                : 'งบดุลเบื้องต้นคำนวณจากยอดเงินสด/ธนาคารจริงในสมุดบัญชี เงินกู้ยืมระหว่างกิจการ และภาระใบขอตั้งเบิกค้างจ่าย/ประกันผลงานในระบบ (ยังไม่รวมทรัพย์สินถาวร เครื่องจักร และค่าเสื่อมราคาทางบัญชีภาษี)'}
            </p>
          </div>
        )}

        {/* View 3: Monthly Summary */}
        {reportType === 'monthly' && (
          <div className="space-y-3">
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                    <th className="py-2.5 px-3">งวดเดือน</th>
                    <th className="py-2.5 px-3 text-right">รายรับ (Inflow)</th>
                    <th className="py-2.5 px-3 text-right">รายจ่าย (Outflow)</th>
                    <th className="py-2.5 px-3 text-right">กระแสเงินสดสุทธิ (Net Cash Flow)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {[...monthlyFinancials].reverse().map((m, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2 px-3 font-semibold text-slate-900">{m.displayMonth}</td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-[#009540]">
                        {formatCurrency(m.income)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-rose-600">
                        {formatCurrency(m.expense)}
                      </td>
                      <td className={`py-2 px-3 text-right font-mono font-bold ${
                        m.netCashFlow >= 0 ? 'text-[#005aa9]' : 'text-rose-600'
                      }`}>
                        {m.netCashFlow >= 0 ? '+' : ''}{formatCurrency(m.netCashFlow)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Signatures for Print ONLY (hidden on screen) */}
        <div className="hidden print:grid grid-cols-3 gap-6 text-center text-xs text-slate-600 mt-10 pt-6 border-t border-slate-200">
          <div>
            <div className="border-b border-slate-300 w-36 mx-auto mb-1.5 pb-6"></div>
            <p className="font-semibold text-slate-800">ผู้จัดทำรายงาน</p>
            <p className="text-[11px] text-slate-500">แผนกบัญชีและการเงิน</p>
          </div>
          <div>
            <div className="border-b border-slate-300 w-36 mx-auto mb-1.5 pb-6"></div>
            <p className="font-semibold text-slate-800">ผู้ตรวจสอบบัญชี</p>
            <p className="text-[11px] text-slate-500">หัวหน้าแผนกบัญชี</p>
          </div>
          <div>
            <div className="border-b border-slate-300 w-36 mx-auto mb-1.5 pb-6"></div>
            <p className="font-semibold text-slate-800">กรรมการผู้จัดการ</p>
            <p className="text-[11px] text-slate-500">{activeCompanyInfo?.name || 'บจก. บุรีรัมย์ธงชัยก่อสร้าง'}</p>
          </div>
        </div>
      </div>
      )}
    </div>
  );
}

