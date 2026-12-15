import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Calendar,
  ClipboardList,
  Clock,
  Database,
  FileSignature,
  FolderKanban,
  Fuel,
  Gauge,
  Landmark,
  Receipt,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Truck,
  Wallet,
  Wrench,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DOCUMENT_LABELS } from '../documentTerminology';
import {
  BILLING_HANDOFF_EVENT,
  getPendingProcurementHandoffs,
  type ProcurementHandoffSnapshot,
} from '../integrations/billingToDisbursement';
import {
  FUEL_WORKSPACE_STORAGE_KEY,
  FUEL_WORKSPACE_SYNC_EVENT,
  PROCUREMENT_WORKSPACE_SYNC_EVENT,
  requestCrossSystemNavigation,
} from '../integrations/crossSystemWorkflow';
import {
  FUEL_HANDOFF_EVENT,
  getPendingFuelHandoffs,
  type FuelHandoffSnapshot,
} from '../integrations/fuelToFinance';
import {
  getCentralMasterDataStore,
  UNIFIED_MASTER_DATA_EVENT,
} from '../integrations/sharedMasterData';
import {
  btcFlowWorkspace,
  FINANCE_RECORDS_SYNC_EVENT,
  flowCache,
} from '../systems/finance/services/btcFlowWorkspaceService';
import {
  detectPayeeEntityType,
  hydrateMasterDataFromIndexedDb,
} from '../systems/finance/services/masterDataService';
import type {
  Disbursement as FinanceDisbursement,
  TodoTask,
  Transaction,
} from '../systems/finance/types';
import {
  computeAccountBalances,
  computeExpenseCategories,
  computeMonthlyFinancials,
  matchesCompanyFilter,
} from '../systems/finance/utils/accounting';
import { parseThaiDate } from '../systems/finance/utils/csvParser';
import { computeAllPlanSummaries } from '../systems/finance/utils/planForecastUtils';
import { getDatabase, type Database as FuelDatabase } from '../systems/fuel/services/db';
import { createEmptyWorkspaceData, procurementRepo } from '../systems/procurement/services/repository';
import type { Project, ProjectWorkspaceData } from '../systems/procurement/types/procurement';
import { isDedDocDraft, isDedDocVerified } from '../systems/procurement/utils/deductUtils';
import {
  computeBoqStats,
  computeSiteYardBalances,
  formatCurrency,
  formatNumber,
  formatThaiDate,
  getDoDeductVariance,
  getDoTotalExclVat,
  getDoVerificationStatus,
  getMaterialIssueDeductVariance,
  getPoApprovalStatus,
  getTodayIso,
  isStoneWeightShortAlert,
  round2,
} from '../systems/procurement/utils/formatters';
import { getRetentionRemaining, isValidThaiTaxId } from '../systems/procurement/utils/ipcCalculations';
import { getPrimaryBankAccount } from '../systems/procurement/utils/partnerUtils';

interface SystemOverviewDashboardProps {
  onOpenProjectWorkspace: (projectId?: string) => void;
  onOpenProcurementWorkspace: (projectId?: string) => void;
  onOpenFinanceWorkspace: () => void;
  onOpenFuelWorkspace: () => void;
}

interface CrossActionRow {
  id: string;
  systemLabel: string;
  systemCls: string;
  title: string;
  subtitle: string;
  amount?: number;
  onClick: () => void;
}

interface RiskAlertRow {
  id: string;
  tag: string;
  tagCls: string;
  title: string;
  detail: string;
  onClick: () => void;
}

function loadFuelSnapshot(): FuelDatabase {
  const base = getDatabase();
  if (typeof window === 'undefined') return base;
  try {
    const raw = window.localStorage.getItem(FUEL_WORKSPACE_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<FuelDatabase>;
    if (!parsed || typeof parsed !== 'object') return base;
    return {
      ...base,
      ...parsed,
      tanks: Array.isArray(parsed.tanks) ? parsed.tanks : base.tanks,
      vehicles: Array.isArray(parsed.vehicles) ? parsed.vehicles : base.vehicles,
      drivers: Array.isArray(parsed.drivers) ? parsed.drivers : base.drivers,
      projects: Array.isArray(parsed.projects) ? parsed.projects : base.projects,
      merchants: Array.isArray(parsed.merchants) ? parsed.merchants : base.merchants,
      receipts: Array.isArray(parsed.receipts) ? parsed.receipts : base.receipts,
      disbursements: Array.isArray(parsed.disbursements) ? parsed.disbursements : base.disbursements,
      relocationRequests: Array.isArray(parsed.relocationRequests)
        ? parsed.relocationRequests
        : base.relocationRequests,
      repairTickets: Array.isArray(parsed.repairTickets) ? parsed.repairTickets : base.repairTickets,
      spareParts: Array.isArray(parsed.spareParts) ? parsed.spareParts : base.spareParts,
      pmSchedules: Array.isArray(parsed.pmSchedules) ? parsed.pmSchedules : base.pmSchedules,
    };
  } catch {
    return base;
  }
}

function parseDueIso(raw?: string): string | null {
  const clean = (raw || '').trim();
  if (!clean) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(clean)) return clean.slice(0, 10);
  try {
    return parseThaiDate(clean).isoDate;
  } catch {
    return null;
  }
}

function normalizeTextKey(val?: string): string {
  return (val || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function formatCompactBaht(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(2)} ล.`;
  if (abs >= 1_000) return `${Math.round(value / 1_000).toLocaleString('th-TH')} พัน`;
  return Math.round(value).toLocaleString('th-TH');
}

const ZoneHeader: React.FC<{
  zoneNumber: string;
  title: string;
  subtitle: string;
  badgeCls: string;
}> = ({ zoneNumber, title, subtitle, badgeCls }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
    <div className="flex items-center gap-2">
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide border ${badgeCls}`}
      >
        {zoneNumber}
      </span>
      <h2 className="text-xs sm:text-sm font-bold text-slate-800">{title}</h2>
    </div>
    <span className="text-[11px] text-slate-500">{subtitle}</span>
  </div>
);

export const SystemOverviewDashboard: React.FC<SystemOverviewDashboardProps> = ({
  onOpenProjectWorkspace,
  onOpenProcurementWorkspace,
  onOpenFinanceWorkspace,
  onOpenFuelWorkspace,
}) => {
  const [procWorkspace, setProcWorkspace] = useState<ProjectWorkspaceData>(() =>
    createEmptyWorkspaceData()
  );
  const [financeTxs, setFinanceTxs] = useState<Transaction[]>([]);
  const [financeDbms, setFinanceDbms] = useState<FinanceDisbursement[]>([]);
  const [todoTasks, setTodoTasks] = useState<TodoTask[]>([]);
  const [fuelDb, setFuelDb] = useState<FuelDatabase>(() => loadFuelSnapshot());
  const [procHandoffs, setProcHandoffs] = useState<ProcurementHandoffSnapshot[]>([]);
  const [fuelHandoffs, setFuelHandoffs] = useState<FuelHandoffSnapshot[]>([]);
  const [companyFilter, setCompanyFilter] = useState<string>('all');
  const [projectStatusFilter, setProjectStatusFilter] = useState<'ACTIVE' | 'ALL'>('ACTIVE');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState<string>('');

  const refreshAllSystems = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const [ws, , cachedTodos] = await Promise.all([
        procurementRepo.loadWorkspace().catch(() => createEmptyWorkspaceData()),
        hydrateMasterDataFromIndexedDb().catch(() => null),
        flowCache.getCollection<TodoTask[]>('todo_tasks').catch(() => null),
      ]);
      setProcWorkspace(ws);
      setTodoTasks(Array.isArray(cachedTodos) ? cachedTodos.filter((t) => !t.deletedAt) : []);
      setFuelDb(loadFuelSnapshot());
      setProcHandoffs(getPendingProcurementHandoffs());
      setFuelHandoffs(getPendingFuelHandoffs());

      const finData = await btcFlowWorkspace
        .loadUnifiedWorkspaceProgressive((chunk) => {
          setFinanceTxs(chunk.transactions);
          setFinanceDbms(chunk.disbursements);
        })
        .catch(() => ({
          transactions: [] as Transaction[],
          disbursements: [] as FinanceDisbursement[],
        }));
      setFinanceTxs(finData.transactions);
      setFinanceDbms(finData.disbursements);

      const now = new Date();
      setLastUpdatedLabel(
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(
          now.getSeconds()
        ).padStart(2, '0')}`
      );
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refreshAllSystems();
  }, [refreshAllSystems]);

  useEffect(() => {
    const onSync = () => {
      void refreshAllSystems();
    };
    window.addEventListener(PROCUREMENT_WORKSPACE_SYNC_EVENT, onSync);
    window.addEventListener(FUEL_WORKSPACE_SYNC_EVENT, onSync);
    window.addEventListener(FINANCE_RECORDS_SYNC_EVENT, onSync);
    window.addEventListener(BILLING_HANDOFF_EVENT, onSync);
    window.addEventListener(FUEL_HANDOFF_EVENT, onSync);
    window.addEventListener(UNIFIED_MASTER_DATA_EVENT, onSync);
    window.addEventListener('storage', onSync);
    return () => {
      window.removeEventListener(PROCUREMENT_WORKSPACE_SYNC_EVENT, onSync);
      window.removeEventListener(FUEL_WORKSPACE_SYNC_EVENT, onSync);
      window.removeEventListener(FINANCE_RECORDS_SYNC_EVENT, onSync);
      window.removeEventListener(BILLING_HANDOFF_EVENT, onSync);
      window.removeEventListener(FUEL_HANDOFF_EVENT, onSync);
      window.removeEventListener(UNIFIED_MASTER_DATA_EVENT, onSync);
      window.removeEventListener('storage', onSync);
    };
  }, [refreshAllSystems]);

  const todayIso = getTodayIso();

  const companyOptions = useMemo(() => {
    const central = getCentralMasterDataStore();
    const map = new Map<string, { value: string; label: string }>();
    (procWorkspace.companies || []).forEach((c) => {
      if (!c.isActive) return;
      const key = (c.code || c.name).trim();
      if (!key) return;
      map.set(key.toUpperCase(), {
        value: c.code || c.name,
        label: c.code ? `${c.code} · ${c.name}` : c.name,
      });
    });
    (central.companies || []).forEach((c) => {
      if (!c.isActive) return;
      const key = (c.code || c.name).trim();
      if (!key || map.has(key.toUpperCase())) return;
      map.set(key.toUpperCase(), {
        value: c.code || c.name,
        label: c.code ? `${c.code} · ${c.name}` : c.name,
      });
    });
    return Array.from(map.values());
  }, [procWorkspace.companies]);

  const matchesProjectCompany = useCallback(
    (project?: Project) => {
      if (companyFilter === 'all') return true;
      if (!project) return false;
      const comp = (procWorkspace.companies || []).find((c) => c.id === project.companyId);
      return (
        matchesCompanyFilter(project.companyName, companyFilter) ||
        matchesCompanyFilter(comp?.code || comp?.name, companyFilter)
      );
    },
    [companyFilter, procWorkspace.companies]
  );

  // ==================== 1. SCOPED PROCUREMENT & SITE DATA ====================
  const visibleProjects = useMemo(
    () => (procWorkspace.projects || []).filter((p) => !p.isArchived && matchesProjectCompany(p)),
    [procWorkspace.projects, matchesProjectCompany]
  );

  const visibleProjectIdSet = useMemo(
    () => new Set(visibleProjects.map((p) => p.id)),
    [visibleProjects]
  );

  const scopedBoq = useMemo(
    () => (procWorkspace.boqItems || []).filter((b) => visibleProjectIdSet.has(b.projectId)),
    [procWorkspace.boqItems, visibleProjectIdSet]
  );
  const scopedPrs = useMemo(
    () =>
      (procWorkspace.purchaseRequisitions || []).filter((r) =>
        visibleProjectIdSet.has(r.projectId)
      ),
    [procWorkspace.purchaseRequisitions, visibleProjectIdSet]
  );
  const scopedPos = useMemo(
    () => (procWorkspace.purchaseOrders || []).filter((p) => visibleProjectIdSet.has(p.projectId)),
    [procWorkspace.purchaseOrders, visibleProjectIdSet]
  );
  const scopedDos = useMemo(
    () => (procWorkspace.deliveryOrders || []).filter((d) => visibleProjectIdSet.has(d.projectId)),
    [procWorkspace.deliveryOrders, visibleProjectIdSet]
  );
  const scopedIssues = useMemo(
    () => (procWorkspace.materialIssues || []).filter((m) => visibleProjectIdSet.has(m.projectId)),
    [procWorkspace.materialIssues, visibleProjectIdSet]
  );
  const scopedBills = useMemo(
    () => (procWorkspace.billingDocs || []).filter((b) => visibleProjectIdSet.has(b.projectId)),
    [procWorkspace.billingDocs, visibleProjectIdSet]
  );
  const scopedDeds = useMemo(
    () => (procWorkspace.deductionDocs || []).filter((d) => visibleProjectIdSet.has(d.projectId)),
    [procWorkspace.deductionDocs, visibleProjectIdSet]
  );
  const scopedExpenses = useMemo(
    () => (procWorkspace.manualExpenses || []).filter((e) => visibleProjectIdSet.has(e.projectId)),
    [procWorkspace.manualExpenses, visibleProjectIdSet]
  );
  const scopedSubcontracts = useMemo(
    () => (procWorkspace.subcontracts || []).filter((s) => visibleProjectIdSet.has(s.projectId)),
    [procWorkspace.subcontracts, visibleProjectIdSet]
  );
  const scopedInspections = useMemo(
    () => (procWorkspace.siteInspections || []).filter((i) => visibleProjectIdSet.has(i.projectId)),
    [procWorkspace.siteInspections, visibleProjectIdSet]
  );
  const scopedIpcs = useMemo(
    () => (procWorkspace.ipcDocs || []).filter((i) => visibleProjectIdSet.has(i.projectId)),
    [procWorkspace.ipcDocs, visibleProjectIdSet]
  );
  const scopedRetentions = useMemo(
    () =>
      (procWorkspace.retentionEntries || []).filter((r) => visibleProjectIdSet.has(r.projectId)),
    [procWorkspace.retentionEntries, visibleProjectIdSet]
  );

  // ==================== 2. SCOPED FINANCE & FORECAST DATA ====================
  const scopedFinanceTxs = useMemo(
    () => financeTxs.filter((t) => matchesCompanyFilter(t.company, companyFilter)),
    [financeTxs, companyFilter]
  );
  const scopedFinanceDbms = useMemo(
    () => financeDbms.filter((d) => matchesCompanyFilter(d.company, companyFilter)),
    [financeDbms, companyFilter]
  );
  const scopedTodoTasks = useMemo(
    () =>
      todoTasks.filter((t) =>
        companyFilter === 'all' ? true : matchesCompanyFilter(t.company, companyFilter)
      ),
    [todoTasks, companyFilter]
  );

  const financeMetrics = useMemo(() => {
    const accounts = computeAccountBalances(scopedFinanceTxs);
    const totalCash = round2(accounts.reduce((sum, a) => sum + a.calculatedBalance, 0));
    const totalIncome = round2(accounts.reduce((sum, a) => sum + a.totalIncome, 0));
    const totalExpense = round2(accounts.reduce((sum, a) => sum + a.totalExpense, 0));
    const pendingReconcileByAcc = new Map<string, number>();
    let unreconciledCount = 0;

    scopedFinanceTxs.forEach((t) => {
      if (t.status !== 'reconciled' && t.status !== 'cleared' && !t.voidedAt) {
        unreconciledCount += 1;
        const acc = (t.account || 'บัญชีเงินสด/ทั่วไป').trim();
        pendingReconcileByAcc.set(acc, (pendingReconcileByAcc.get(acc) || 0) + 1);
      }
    });

    const pendingReviewDbms = scopedFinanceDbms.filter((d) => d.status === 'pending_review');
    const approvedWaitingDbms = scopedFinanceDbms.filter(
      (d) => d.status === 'approved' || d.status === 'pending'
    );
    const paidDbms = scopedFinanceDbms.filter((d) => d.status === 'paid');

    const pendingReviewAmt = round2(
      pendingReviewDbms.reduce((s, d) => s + Number(d.totalAmount || 0), 0)
    );
    const approvedWaitingAmt = round2(
      approvedWaitingDbms.reduce((s, d) => s + Number(d.totalAmount || 0), 0)
    );
    const paidAmt = round2(
      paidDbms.reduce((s, d) => s + Number(d.transferAmount || d.totalAmount || 0), 0)
    );

    const expenseCategories = computeExpenseCategories(scopedFinanceTxs);
    const totalOperatingExpense = round2(
      expenseCategories.reduce((s, c) => s + Number(c.amount || 0), 0)
    );

    return {
      accounts,
      pendingReconcileByAcc,
      accountCount: accounts.length,
      totalCash,
      totalIncome,
      totalExpense,
      unreconciledCount,
      pendingReviewCount: pendingReviewDbms.length,
      pendingReviewAmt,
      approvedWaitingCount: approvedWaitingDbms.length,
      approvedWaitingAmt,
      paidCount: paidDbms.length,
      paidAmt,
      pendingPayableTotal: round2(pendingReviewAmt + approvedWaitingAmt),
      expenseCategories,
      totalOperatingExpense,
    };
  }, [scopedFinanceTxs, scopedFinanceDbms]);

  const todoSummary = useMemo(() => {
    const planSummariesMap = computeAllPlanSummaries(
      scopedTodoTasks,
      scopedFinanceDbms,
      scopedFinanceTxs,
      todayIso
    );
    const pending = scopedTodoTasks.filter((t) => {
      const ps = planSummariesMap.get(t.id);
      return ps ? !ps.isEffectivelyCompleted : !t.completed;
    });
    const overdue = pending.filter((t) => {
      const ps = planSummariesMap.get(t.id);
      return ps ? ps.isOverdue : (t.dueDate || '') < todayIso;
    });
    const pendingExpenseAmt = round2(
      pending.reduce((sum, t) => {
        if (t.type === 'income') return sum;
        const ps = planSummariesMap.get(t.id);
        return sum + (ps ? ps.remainingAmount : Number(t.amount || 0));
      }, 0)
    );
    const pendingIncomeAmt = round2(
      pending.reduce((sum, t) => {
        if (t.type !== 'income') return sum;
        const ps = planSummariesMap.get(t.id);
        return sum + (ps ? ps.remainingAmount : Number(t.amount || 0));
      }, 0)
    );
    const upcomingRows = [...pending]
      .map((t) => {
        const ps = planSummariesMap.get(t.id);
        return {
          task: t,
          dueIso: ps?.dueIso || t.dueDate || '9999-99-99',
          remainingAmount: ps ? ps.remainingAmount : Number(t.amount || 0),
          isOverdue: ps ? ps.isOverdue : (t.dueDate || '') < todayIso,
        };
      })
      .sort((a, b) => a.dueIso.localeCompare(b.dueIso));

    return {
      pendingCount: pending.length,
      overdueCount: overdue.length,
      pendingExpenseAmt,
      pendingIncomeAmt,
      upcomingRows,
    };
  }, [scopedTodoTasks, scopedFinanceDbms, scopedFinanceTxs, todayIso]);

  const taxMetrics = useMemo(() => {
    let glWhtPaid = 0;
    let glVatPaid = 0;
    let glSsoPaid = 0;
    scopedFinanceTxs.forEach((t) => {
      if (t.voidedAt) return;
      const desc = `${t.description || ''} ${t.category || ''}`.toLowerCase();
      const paid = Number(t.credit || 0);
      if (paid <= 0) return;
      if (
        desc.includes('ภงด.1') ||
        desc.includes('ภ.ง.ด.1') ||
        desc.includes('ภงด.3') ||
        desc.includes('ภ.ง.ด.3') ||
        desc.includes('ภงด.53') ||
        desc.includes('ภ.ง.ด.53')
      ) {
        glWhtPaid = round2(glWhtPaid + paid);
      } else if (desc.includes('ภ.พ.30') || desc.includes('ภพ.30') || desc.includes('ภ.พ 30')) {
        glVatPaid = round2(glVatPaid + paid);
      } else if (desc.includes('ประกันสังคม') || desc.includes('สปส')) {
        glSsoPaid = round2(glSsoPaid + paid);
      }
    });

    let pnd1Wht = 0;
    let pnd3Wht = 0;
    let pnd53Wht = 0;
    let totalInputVat = 0;
    scopedFinanceDbms.forEach((d) => {
      if (d.status === 'cancelled' || d.status === 'rejected' || d.voidedAt) return;
      totalInputVat = round2(totalInputVat + Number(d.vatTotalAmount || 0));
      const wht = Number(d.taxDeductionTotalAmount || 0);
      if (wht <= 0) return;
      const entity = detectPayeeEntityType(d.payeeName, d.payeeTaxId, d.payeeEntityType);
      const form =
        d.whtFormType && d.whtFormType !== 'none'
          ? d.whtFormType
          : (d.expenseType || '').includes('เงินเดือน')
          ? 'pnd1'
          : entity === 'juristic'
          ? 'pnd53'
          : 'pnd3';
      if (form === 'pnd1') pnd1Wht = round2(pnd1Wht + wht);
      else if (form === 'pnd3') pnd3Wht = round2(pnd3Wht + wht);
      else pnd53Wht = round2(pnd53Wht + wht);
    });

    return {
      glWhtPaid,
      glVatPaid,
      glSsoPaid,
      pnd1Wht,
      pnd3Wht,
      pnd53Wht,
      totalDbmWht: round2(pnd1Wht + pnd3Wht + pnd53Wht),
      totalInputVat,
    };
  }, [scopedFinanceTxs, scopedFinanceDbms]);

  const scopedProcHandoffs = useMemo(
    () =>
      procHandoffs.filter((h) =>
        companyFilter === 'all'
          ? true
          : matchesCompanyFilter(h.company?.code || h.company?.name, companyFilter)
      ),
    [procHandoffs, companyFilter]
  );

  const scopedFuelHandoffs = useMemo(
    () =>
      fuelHandoffs.filter((h) =>
        companyFilter === 'all'
          ? true
          : matchesCompanyFilter(h.company?.code || h.company?.name, companyFilter)
      ),
    [fuelHandoffs, companyFilter]
  );

  const totalPendingHandoffsAmount = useMemo(
    () =>
      round2(
        scopedProcHandoffs.reduce((s, h) => s + Number(h.totalNet || 0), 0) +
          scopedFuelHandoffs.reduce((s, h) => s + Number(h.totalNet || 0), 0)
      ),
    [scopedProcHandoffs, scopedFuelHandoffs]
  );

  // ==================== 3. PROCUREMENT, BOQ, SUBCONTRACT, RETENTION METRICS ====================
  const procMetrics = useMemo(() => {
    const boqContractTotal = round2(
      scopedBoq.reduce((s, b) => s + Number(b.contractQty || 0) * Number(b.unitPrice || 0), 0)
    );
    const overBudgetBoqs = scopedBoq.filter(
      (b) => computeBoqStats(b, scopedDos).percentUsed > 100
    );
    const totalReceivedExclVat = round2(
      scopedDos.reduce((s, d) => s + getDoTotalExclVat(d), 0)
    );

    const yardBalances = computeSiteYardBalances(scopedDos, scopedIssues);
    const yardRemainingValue = round2(
      yardBalances.reduce((s, y) => s + Math.max(0, y.remainingQty) * y.avgUnitCost, 0)
    );

    const activeSubcontracts = scopedSubcontracts.filter((s) => s.status === 'ACTIVE');
    const subcontractTotalValue = round2(
      activeSubcontracts.reduce(
        (s, c) =>
          s +
          (c.lines || []).reduce(
            (ls, l) => ls + Number(l.contractQty || 0) * Number(l.unitPrice || 0),
            0
          ),
        0
      )
    );
    const pendingSubcontracts = scopedSubcontracts.filter(
      (s) => s.status === 'PENDING_APPROVAL' || s.status === 'REVISION_REQUIRED'
    );

    const pendingQcs = scopedInspections.filter(
      (i) =>
        i.status === 'PENDING_APPROVAL' ||
        i.status === 'REVISION_REQUIRED' ||
        i.status === 'DEFECT'
    );
    const qcApprovedUnclaimed = scopedInspections.filter((i) => i.status === 'APPROVED');

    const retentionRemainingTotal = round2(
      scopedRetentions.reduce((s, r) => s + getRetentionRemaining(r), 0)
    );

    const manualExpensesTotal = round2(
      scopedExpenses.reduce((s, e) => s + Number(e.amountExclVat || 0), 0)
    );

    const pendingPrs = scopedPrs.filter((r) => r.status === 'PENDING_PO');
    const pendingPos = scopedPos.filter(
      (p) =>
        getPoApprovalStatus(p) === 'PENDING_APPROVAL' ||
        getPoApprovalStatus(p) === 'REVISION_REQUIRED'
    );
    const openPos = scopedPos.filter((p) => !p.poStatus || p.poStatus === 'OPEN');
    const pendingDos = scopedDos.filter(
      (d) =>
        getDoVerificationStatus(d) === 'PENDING_OFFICE_CHECK' ||
        getDoVerificationStatus(d) === 'REVISION_REQUIRED'
    );
    const draftDeds = scopedDeds.filter(
      (d) => isDedDocDraft(d) || d.status === 'REVISION_REQUIRED'
    );
    const verifiedUnsettledDeds = scopedDeds.filter(
      (d) => isDedDocVerified(d) && !d.settledByIpcNo
    );
    const pendingBills = scopedBills.filter(
      (b) =>
        b.status === 'แบบร่าง' ||
        b.status === 'รอตรวจ (มี RR)' ||
        b.status === 'แจ้งแก้ไข' ||
        (b.status === 'ตรวจครบแล้ว' && !b.rrNo?.trim())
    );
    const draftIpcs = scopedIpcs.filter(
      (i) => i.status === 'DRAFT' || i.status === 'REVISION_REQUIRED'
    );
    const approvedUnpaidIpcs = scopedIpcs.filter((i) => i.status === 'APPROVED');
    const ipcClaimedWorkTotal = round2(
      scopedIpcs
        .filter((i) => i.status === 'APPROVED' || i.status === 'PAID')
        .reduce((s, i) => s + Number(i.workTotal || 0), 0)
    );

    const approvedIpcPayable = round2(
      approvedUnpaidIpcs.reduce((s, i) => s + Number(i.netPayable || 0), 0)
    );
    const unsettledDedTotal = round2(
      verifiedUnsettledDeds.reduce((s, d) => {
        const extra = (d.deductionItems || []).reduce((a, x) => a + Number(x.amount || 0), 0);
        return s + Number(d.agreedTotal || 0) + extra;
      }, 0)
    );

    const totalQueueCount =
      pendingPrs.length +
      pendingPos.length +
      pendingDos.length +
      draftDeds.length +
      pendingBills.length +
      pendingSubcontracts.length +
      pendingQcs.length +
      draftIpcs.length;

    const subcontractClaimPct =
      subcontractTotalValue > 0
        ? Math.min(100, Math.round((ipcClaimedWorkTotal / subcontractTotalValue) * 100))
        : 0;

    return {
      boqContractTotal,
      overBudgetBoqs,
      totalReceivedExclVat,
      yardRemainingValue,
      activeSubcontracts,
      subcontractTotalValue,
      subcontractClaimPct,
      pendingSubcontracts,
      pendingQcs,
      qcApprovedUnclaimed,
      retentionRemainingTotal,
      manualExpensesTotal,
      pendingPrs,
      pendingPos,
      openPos,
      pendingDos,
      draftDeds,
      verifiedUnsettledDeds,
      unsettledDedTotal,
      pendingBills,
      draftIpcs,
      approvedUnpaidIpcs,
      approvedIpcPayable,
      ipcClaimedWorkTotal,
      totalQueueCount,
    };
  }, [
    scopedBoq,
    scopedDos,
    scopedIssues,
    scopedSubcontracts,
    scopedInspections,
    scopedRetentions,
    scopedExpenses,
    scopedPrs,
    scopedPos,
    scopedDeds,
    scopedBills,
    scopedIpcs,
  ]);

  // ==================== 4. FUEL, FLEET, PM & SPARE PARTS METRICS ====================
  const fuelMetrics = useMemo(() => {
    const tanks = fuelDb.tanks || [];
    const totalStock = round2(
      tanks.reduce((s, t) => s + Number(t.ปริมาณคงเหลือปัจจุบัน || 0), 0)
    );
    const totalCapacity = round2(tanks.reduce((s, t) => s + Number(t.ความจุสูงสุด || 0), 0));
    const stockPct = totalCapacity > 0 ? Math.round((totalStock / totalCapacity) * 100) : 0;
    const fuelStockValue = round2(
      tanks.reduce(
        (s, t) =>
          s + Math.max(0, Number(t.ปริมาณคงเหลือปัจจุบัน || 0)) * Number(t.ราคาน้ำมันอ้างอิง || 0),
        0
      )
    );
    const criticalTanks = tanks.filter(
      (t) => Number(t.ปริมาณคงเหลือปัจจุบัน || 0) <= Number(t.เกณฑ์แจ้งเตือนต่ำวิกฤต || 0)
    );

    const vehicles = fuelDb.vehicles || [];
    const readyVehicles = vehicles.filter((v) => !v.status || v.status === 'พร้อมใช้งาน').length;
    const operatingVehicles = vehicles.filter((v) => v.status === 'กำลังปฏิบัติงาน').length;
    const movingVehicles = vehicles.filter((v) => v.status === 'อยู่ระหว่างย้ายไซต์').length;
    const repairVehiclesCount = vehicles.filter((v) => v.status === 'กำลังซ่อมแซม').length;

    const pendingReceipts = (fuelDb.receipts || []).filter((r) => r.สถานะ === 'รอตรวจสอบ');
    const pendingDisbs = (fuelDb.disbursements || []).filter((d) => d.สถานะ === 'รอตรวจสอบ');
    const openRepairs = (fuelDb.repairTickets || []).filter(
      (r) => r.status !== 'เสร็จสิ้น' && r.status !== 'ยกเลิก'
    );
    const totalRepairCost = round2(
      (fuelDb.repairTickets || [])
        .filter((r) => r.status !== 'ยกเลิก')
        .reduce((s, r) => s + Number(r.totalCost ?? r.estimatedCost ?? 0), 0)
    );

    const pendingRelocations = (fuelDb.relocationRequests || []).filter(
      (r) => r.status === 'รอส่งมอบ' || r.status === 'อยู่ระหว่างเคลื่อนย้าย'
    );

    const pmSchedules = fuelDb.pmSchedules || [];
    const overduePms = pmSchedules.filter((pm) => pm.status === 'overdue');
    const dueSoonPms = pmSchedules.filter((pm) => pm.status === 'due_soon');

    const spareParts = fuelDb.spareParts || [];
    const sparePartsValue = round2(
      spareParts.reduce(
        (s, p) => Math.max(0, Number(p.currentStock || 0)) * Number(p.costPrice || 0) + s,
        0
      )
    );
    const lowParts = spareParts.filter(
      (p) => Number(p.currentStock || 0) <= Number(p.minStock || 0)
    );

    return {
      tanks,
      tankCount: tanks.length,
      totalStock,
      totalCapacity,
      stockPct,
      fuelStockValue,
      criticalTanks,
      vehicles,
      vehicleCount: vehicles.length,
      readyVehicles,
      operatingVehicles,
      movingVehicles,
      repairVehiclesCount,
      pendingReceipts,
      pendingDisbs,
      openRepairs,
      totalRepairCost,
      pendingRelocations,
      overduePms,
      dueSoonPms,
      sparePartsValue,
      lowParts,
      totalFuelPendingCount:
        pendingReceipts.length +
        pendingDisbs.length +
        openRepairs.length +
        pendingRelocations.length +
        overduePms.length,
    };
  }, [fuelDb]);

  // ==================== 5. MASTER DATA COMPLETENESS ====================
  const masterDataIssues = useMemo(() => {
    const activePartners = (procWorkspace.partners || []).filter((p) => p.isActive);
    const missingTaxIdPartners = activePartners.filter((p) => !isValidThaiTaxId(p.taxId));
    const missingBankPartners = activePartners.filter((p) => !getPrimaryBankAccount(p));
    return {
      totalActivePartners: activePartners.length,
      missingTaxIdPartners,
      missingBankPartners,
    };
  }, [procWorkspace.partners]);

  // ==================== 6. CHARTS & PROJECT HEALTH MATRIX ====================
  const monthlyCashflowData = useMemo(() => {
    const trends = computeMonthlyFinancials(scopedFinanceTxs);
    return trends.slice(-6).map((m) => ({
      name: m.displayMonth,
      รายรับ: round2(m.income),
      รายจ่าย: round2(m.expense),
    }));
  }, [scopedFinanceTxs]);

  const projectHealthRows = useMemo(() => {
    const targetProjects = visibleProjects.filter((p) =>
      projectStatusFilter === 'ACTIVE' ? p.status === 'กำลังดำเนินงาน' : true
    );

    return targetProjects.map((project) => {
      const pid = project.id;
      const pCodeKey = normalizeTextKey(project.code);
      const pNameKey = normalizeTextKey(project.name);

      const pBoqTotal = round2(
        (procWorkspace.boqItems || [])
          .filter((b) => b.projectId === pid)
          .reduce((s, b) => s + Number(b.contractQty || 0) * Number(b.unitPrice || 0), 0)
      );
      const pPos = (procWorkspace.purchaseOrders || []).filter((po) => po.projectId === pid);
      const pDos = (procWorkspace.deliveryOrders || []).filter((d) => d.projectId === pid);
      const pIpcs = (procWorkspace.ipcDocs || []).filter((i) => i.projectId === pid);
      const pDeds = (procWorkspace.deductionDocs || []).filter((d) => d.projectId === pid);
      const pPrs = (procWorkspace.purchaseRequisitions || []).filter((r) => r.projectId === pid);
      const pBills = (procWorkspace.billingDocs || []).filter((b) => b.projectId === pid);
      const pQcs = (procWorkspace.siteInspections || []).filter((i) => i.projectId === pid);
      const pSubs = (procWorkspace.subcontracts || []).filter(
        (s) => s.projectId === pid && s.status === 'ACTIVE'
      );
      const pRets = (procWorkspace.retentionEntries || []).filter((r) => r.projectId === pid);
      const pManualExp = round2(
        (procWorkspace.manualExpenses || [])
          .filter((e) => e.projectId === pid)
          .reduce((s, e) => s + Number(e.amountExclVat || 0), 0)
      );

      const receivedExclVat = round2(pDos.reduce((s, d) => s + getDoTotalExclVat(d), 0));
      const subcontractTotal = round2(
        pSubs.reduce(
          (s, c) =>
            s +
            (c.lines || []).reduce(
              (ls, l) => ls + Number(l.contractQty || 0) * Number(l.unitPrice || 0),
              0
            ),
          0
        )
      );
      const qcReadyForIpcCount = pQcs.filter((q) => q.status === 'APPROVED').length;
      const ipcApprovedOrPaid = round2(
        pIpcs
          .filter((i) => i.status === 'APPROVED' || i.status === 'PAID')
          .reduce((s, i) => s + Number(i.workTotal || 0), 0)
      );
      const retentionRemaining = round2(
        pRets.reduce((s, r) => s + getRetentionRemaining(r), 0)
      );
      const unsettledDed = round2(
        pDeds
          .filter((d) => isDedDocVerified(d) && !d.settledByIpcNo)
          .reduce((s, d) => {
            const extra = (d.deductionItems || []).reduce((a, x) => a + Number(x.amount || 0), 0);
            return s + Number(d.agreedTotal || 0) + extra;
          }, 0)
      );

      const matchFuelProject = (name?: string) => {
        const k = normalizeTextKey(name);
        if (!k) return false;
        return (
          k === pNameKey ||
          (pCodeKey.length > 0 && k.includes(pCodeKey)) ||
          (pNameKey.length > 4 && (k.includes(pNameKey) || pNameKey.includes(k)))
        );
      };

      const fuelUsedAmt = round2(
        (fuelDb.disbursements || [])
          .filter((d) => d.สถานะ === 'อนุมัติแล้ว' && matchFuelProject(d.โครงการ))
          .reduce((s, d) => s + Number(d.มูลค่ารวม || 0), 0)
      );

      const repairUsedAmt = round2(
        (fuelDb.repairTickets || [])
          .filter((r) => r.status !== 'ยกเลิก' && matchFuelProject(r.project))
          .reduce((s, r) => s + Number(r.totalCost ?? r.estimatedCost ?? 0), 0)
      );

      const financePaidAmt = round2(
        scopedFinanceDbms
          .filter(
            (d) =>
              d.status === 'paid' &&
              (matchFuelProject(d.project) ||
                (pCodeKey.length > 0 && normalizeTextKey(d.project).includes(pCodeKey)))
          )
          .reduce((s, d) => s + Number(d.transferAmount || d.totalAmount || 0), 0)
      );

      const pendingItemsCount =
        pPrs.filter((r) => r.status === 'PENDING_PO').length +
        pPos.filter((p) => getPoApprovalStatus(p) !== 'APPROVED').length +
        pDos.filter((d) => getDoVerificationStatus(d) !== 'VERIFIED').length +
        pDeds.filter((d) => !isDedDocVerified(d)).length +
        pQcs.filter(
          (q) =>
            q.status === 'PENDING_APPROVAL' ||
            q.status === 'DEFECT' ||
            q.status === 'REVISION_REQUIRED'
        ).length +
        pIpcs.filter((i) => i.status === 'DRAFT' || i.status === 'REVISION_REQUIRED').length +
        pBills.filter((b) => b.status !== 'ตรวจครบแล้ว' && b.status !== 'จ่ายแล้ว').length;

      return {
        project,
        pBoqTotal,
        poCount: pPos.length,
        receivedExclVat,
        manualExpenseAmt: pManualExp,
        subcontractCount: pSubs.length,
        subcontractTotal,
        qcReadyForIpcCount,
        ipcApprovedOrPaid,
        retentionRemaining,
        unsettledDed,
        fuelUsedAmt,
        repairUsedAmt,
        financePaidAmt,
        pendingItemsCount,
      };
    });
  }, [
    visibleProjects,
    projectStatusFilter,
    procWorkspace,
    fuelDb.disbursements,
    fuelDb.repairTickets,
    scopedFinanceDbms,
  ]);

  const projectComparisonChartData = useMemo(
    () =>
      projectHealthRows.slice(0, 6).map((row) => ({
        name: row.project.code || row.project.name.slice(0, 14),
        รับของDO: row.receivedExclVat,
        เบิกงวดIPC: row.ipcApprovedOrPaid,
        น้ำมันและซ่อม: round2(row.fuelUsedAmt + row.repairUsedAmt),
      })),
    [projectHealthRows]
  );

  // ==================== 7. UNIFIED ACTION QUEUE & WARNING LIGHTS ====================
  const actionRows = useMemo<CrossActionRow[]>(() => {
    const rows: CrossActionRow[] = [];

    if (scopedProcHandoffs.length > 0) {
      rows.push({
        id: 'act-proc-handoffs',
        systemLabel: 'จัดซื้อ → การเงิน',
        systemCls: 'bg-amber-50 text-amber-800 border-amber-200',
        title: `ชุดวางบิล/เบิกงวดรอสร้าง${DOCUMENT_LABELS.DBM} (${scopedProcHandoffs.length} ชุด)`,
        subtitle: scopedProcHandoffs
          .slice(0, 3)
          .map((h) => h.sourceDocumentNo)
          .join(', '),
        amount: round2(scopedProcHandoffs.reduce((s, h) => s + Number(h.totalNet || 0), 0)),
        onClick: () => {
          requestCrossSystemNavigation({
            targetWorkspace: 'finance',
            handoffId: scopedProcHandoffs[0]?.id,
          });
          onOpenFinanceWorkspace();
        },
      });
    }

    if (scopedFuelHandoffs.length > 0) {
      rows.push({
        id: 'act-fuel-handoffs',
        systemLabel: 'น้ำมัน → การเงิน',
        systemCls: 'bg-orange-50 text-orange-800 border-orange-200',
        title: `บิลซื้อน้ำมันรอสร้าง${DOCUMENT_LABELS.DBM} (${scopedFuelHandoffs.length} ชุด)`,
        subtitle: scopedFuelHandoffs
          .slice(0, 3)
          .map((h) => h.sourceDocumentNo)
          .join(', '),
        amount: round2(scopedFuelHandoffs.reduce((s, h) => s + Number(h.totalNet || 0), 0)),
        onClick: () => {
          requestCrossSystemNavigation({
            targetWorkspace: 'finance',
            handoffId: scopedFuelHandoffs[0]?.id,
          });
          onOpenFinanceWorkspace();
        },
      });
    }

    if (financeMetrics.pendingReviewCount > 0 || financeMetrics.approvedWaitingCount > 0) {
      rows.push({
        id: 'act-fin-dbm',
        systemLabel: 'การเงินและบัญชี',
        systemCls: 'bg-sky-50 text-sky-800 border-sky-200',
        title: `DBM รออนุมัติ (${financeMetrics.pendingReviewCount}) & รอจ่ายเงิน (${financeMetrics.approvedWaitingCount})`,
        subtitle: 'กดเพื่อเข้าตรวจอนุมัติหรือบันทึกการจ่ายเงิน',
        amount: financeMetrics.pendingPayableTotal,
        onClick: () => {
          requestCrossSystemNavigation({
            targetWorkspace: 'finance',
            tab: financeMetrics.pendingReviewCount > 0 ? 'pending_approvals' : 'payment',
          });
          onOpenFinanceWorkspace();
        },
      });
    }

    if (procMetrics.draftDeds.length > 0) {
      const firstDed = procMetrics.draftDeds[0];
      rows.push({
        id: 'act-proc-ded',
        systemLabel: 'หักเงินผู้รับเหมา',
        systemCls: 'bg-violet-50 text-violet-800 border-violet-200',
        title: `ใบหักผู้รับเหมา (DED) แบบร่าง/รอยืนยันยอด (${procMetrics.draftDeds.length} ใบ)`,
        subtitle: procMetrics.draftDeds
          .slice(0, 3)
          .map((d) => `${d.docNo} (${d.contractor})`)
          .join(' · '),
        amount: round2(
          procMetrics.draftDeds.reduce((s, d) => {
            const extra = (d.deductionItems || []).reduce((a, x) => a + Number(x.amount || 0), 0);
            return s + Number(d.agreedTotal || 0) + extra;
          }, 0)
        ),
        onClick: () => {
          requestCrossSystemNavigation({
            targetWorkspace: 'procurement',
            projectId: firstDed.projectId,
            section: 'contractor_deduct',
            docId: firstDed.id,
          });
          onOpenProcurementWorkspace(firstDed.projectId);
        },
      });
    }

    if (procMetrics.qcApprovedUnclaimed.length > 0 || procMetrics.draftIpcs.length > 0) {
      const targetProjId =
        procMetrics.draftIpcs[0]?.projectId || procMetrics.qcApprovedUnclaimed[0]?.projectId;
      rows.push({
        id: 'act-proc-ipc-qc',
        systemLabel: 'ตรวจรับ & เบิกงวด IPC',
        systemCls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        title: `IPC แบบร่าง (${procMetrics.draftIpcs.length}) · ใบ QC อนุมัติแล้วรอเปิดเบิกงวด (${procMetrics.qcApprovedUnclaimed.length})`,
        subtitle: 'ดึงใบ QC เข้าใบเบิกงวดหรือตรวจสอบก่อนอนุมัติจ่าย',
        amount: round2(procMetrics.draftIpcs.reduce((s, i) => s + Number(i.netPayable || 0), 0)),
        onClick: () => {
          requestCrossSystemNavigation({
            targetWorkspace: 'procurement',
            projectId: targetProjId,
            section: procMetrics.draftIpcs.length > 0 ? 'ipc_payments' : 'site_inspections',
          });
          onOpenProcurementWorkspace(targetProjId);
        },
      });
    }

    if (procMetrics.pendingPos.length > 0 || procMetrics.pendingPrs.length > 0) {
      const targetProjId = procMetrics.pendingPos[0]?.projectId || procMetrics.pendingPrs[0]?.projectId;
      rows.push({
        id: 'act-proc-po-pr',
        systemLabel: 'จัดซื้อ PR / PO',
        systemCls: 'bg-slate-100 text-slate-800 border-slate-300',
        title: `คิวจัดซื้อรอออก PO / รออนุมัติ: PR (${procMetrics.pendingPrs.length}) · PO (${procMetrics.pendingPos.length})`,
        subtitle: 'กดเพื่อเข้าตรวจเอกสารจัดซื้อและออกใบสั่งซื้อ',
        onClick: () => {
          requestCrossSystemNavigation({
            targetWorkspace: 'procurement',
            projectId: targetProjId,
            section: procMetrics.pendingPos.length > 0 ? 'admin_approval' : 'pr',
          });
          onOpenProcurementWorkspace(targetProjId);
        },
      });
    }

    if (procMetrics.pendingBills.length > 0) {
      const firstBill = procMetrics.pendingBills[0];
      rows.push({
        id: 'act-proc-bills',
        systemLabel: 'รับวางบิล / RR',
        systemCls: 'bg-blue-50 text-blue-800 border-blue-200',
        title: `ชุดวางบิล VR/FRT ค้างตรวจหรือรอลงเลข RR (${procMetrics.pendingBills.length} ชุด)`,
        subtitle: procMetrics.pendingBills
          .slice(0, 3)
          .map((b) => b.docNo)
          .join(', '),
        amount: round2(procMetrics.pendingBills.reduce((s, b) => s + Number(b.totalNet || 0), 0)),
        onClick: () => {
          requestCrossSystemNavigation({
            targetWorkspace: 'procurement',
            projectId: firstBill.projectId,
            section: 'billing_audit',
            docId: firstBill.id,
          });
          onOpenProcurementWorkspace(firstBill.projectId);
        },
      });
    }

    if (fuelMetrics.totalFuelPendingCount > 0) {
      rows.push({
        id: 'act-fuel-ops',
        systemLabel: 'น้ำมันและเครื่องจักร',
        systemCls: 'bg-amber-50 text-amber-900 border-amber-200',
        title: `รับน้ำมันรอตรวจ (${fuelMetrics.pendingReceipts.length}) · เบิก (${fuelMetrics.pendingDisbs.length}) · ซ่อม (${fuelMetrics.openRepairs.length}) · ย้ายไซต์ (${fuelMetrics.pendingRelocations.length})`,
        subtitle:
          fuelMetrics.overduePms.length > 0
            ? `มีรถถึงกำหนด PM เลยกำหนด ${fuelMetrics.overduePms.length} รายการ`
            : 'กดเพื่อเข้าตรวจสอบและอนุมัติฝั่งน้ำมันและซ่อมบำรุง',
        onClick: () => {
          requestCrossSystemNavigation({
            targetWorkspace: 'fuel',
            tab:
              fuelMetrics.pendingReceipts.length > 0
                ? 'receipts'
                : fuelMetrics.pendingDisbs.length > 0
                ? 'disbursements'
                : 'repair',
          });
          onOpenFuelWorkspace();
        },
      });
    }

    if (todoSummary.pendingCount > 0) {
      rows.push({
        id: 'act-fin-todo',
        systemLabel: 'แผนรับ-จ่ายล่วงหน้า',
        systemCls: 'bg-indigo-50 text-indigo-800 border-indigo-200',
        title: `แผนรับ-จ่ายล่วงหน้าค้างดำเนินการ ${todoSummary.pendingCount} รายการ (เลยกำหนด ${todoSummary.overdueCount})`,
        subtitle: `รายจ่ายคาดการณ์ ${formatCurrency(todoSummary.pendingExpenseAmt, true)} · รายรับคาดการณ์ ${formatCurrency(
          todoSummary.pendingIncomeAmt,
          true
        )}`,
        amount: todoSummary.pendingExpenseAmt,
        onClick: () => {
          requestCrossSystemNavigation({ targetWorkspace: 'finance', tab: 'todoist' });
          onOpenFinanceWorkspace();
        },
      });
    }

    return rows;
  }, [
    scopedProcHandoffs,
    scopedFuelHandoffs,
    financeMetrics,
    procMetrics,
    fuelMetrics,
    todoSummary,
    onOpenFinanceWorkspace,
    onOpenProcurementWorkspace,
    onOpenFuelWorkspace,
  ]);

  const riskRows = useMemo<RiskAlertRow[]>(() => {
    const risks: RiskAlertRow[] = [];

    const overdueDbms = scopedFinanceDbms.filter((d) => {
      if (d.status === 'paid' || d.status === 'cancelled' || d.status === 'rejected' || d.voidedAt) {
        return false;
      }
      const iso = parseDueIso(d.dueDate);
      return Boolean(iso && iso <= todayIso);
    });
    if (overdueDbms.length > 0) {
      risks.push({
        id: 'risk-dbm-overdue',
        tag: 'ถึง/เกินกำหนดจ่าย',
        tagCls: 'bg-rose-100 text-rose-800 border-rose-200',
        title: `ใบสำคัญจ่าย (DBM) ถึงกำหนด/เลยกำหนด ${overdueDbms.length} ใบ`,
        detail: `ยอดรวม ${formatCurrency(
          round2(overdueDbms.reduce((s, d) => s + Number(d.totalAmount || 0), 0)),
          true
        )}`,
        onClick: () => {
          requestCrossSystemNavigation({ targetWorkspace: 'finance', tab: 'payment' });
          onOpenFinanceWorkspace();
        },
      });
    }

    if (todoSummary.overdueCount > 0) {
      risks.push({
        id: 'risk-todo-overdue',
        tag: 'แผนรับ-จ่ายเลยกำหนด',
        tagCls: 'bg-rose-100 text-rose-800 border-rose-200',
        title: `มีแผนรับ-จ่ายล่วงหน้าเลยกำหนด ${todoSummary.overdueCount} รายการ`,
        detail: 'ตรวจสอบและปรับวันครบกำหนดหรือออกเอกสารตั้งเบิก',
        onClick: () => {
          requestCrossSystemNavigation({ targetWorkspace: 'finance', tab: 'todoist' });
          onOpenFinanceWorkspace();
        },
      });
    }

    if (procMetrics.overBudgetBoqs.length > 0) {
      const firstBoq = procMetrics.overBudgetBoqs[0];
      risks.push({
        id: 'risk-boq-over',
        tag: 'BOQ เกินงบ',
        tagCls: 'bg-rose-100 text-rose-800 border-rose-200',
        title: `พบ ${procMetrics.overBudgetBoqs.length} รายการ BOQ รับของเกินปริมาณตามงบ`,
        detail: `เช่น ${firstBoq.description}`,
        onClick: () => {
          requestCrossSystemNavigation({
            targetWorkspace: 'project',
            projectId: firstBoq.projectId,
            section: 'boq',
          });
          onOpenProjectWorkspace(firstBoq.projectId);
        },
      });
    }

    if (procMetrics.verifiedUnsettledDeds.length > 0) {
      const first = procMetrics.verifiedUnsettledDeds[0];
      risks.push({
        id: 'risk-ded-unsettled',
        tag: 'DED รอตัดงวด',
        tagCls: 'bg-violet-100 text-violet-800 border-violet-200',
        title: `ใบหักผู้รับเหมาที่ยืนยันยอดแล้วแต่ยังไม่ตัดใน IPC (${procMetrics.verifiedUnsettledDeds.length} ใบ)`,
        detail: `ยอดค้างหัก ${formatCurrency(procMetrics.unsettledDedTotal, true)}`,
        onClick: () => {
          requestCrossSystemNavigation({
            targetWorkspace: 'procurement',
            projectId: first.projectId,
            section: 'ipc_payments',
          });
          onOpenProcurementWorkspace(first.projectId);
        },
      });
    }

    const dedVarCount =
      scopedDos.filter((d) => d.deductDocNo && getDoDeductVariance(d).hasVariance).length +
      scopedIssues.filter((m) => m.deductDocNo && getMaterialIssueDeductVariance(m).hasVariance)
        .length;
    if (dedVarCount > 0) {
      const firstDo = scopedDos.find((d) => d.deductDocNo && getDoDeductVariance(d).hasVariance);
      risks.push({
        id: 'risk-ded-variance',
        tag: 'ราคาเปลี่ยนหลัง DED',
        tagCls: 'bg-rose-100 text-rose-800 border-rose-200',
        title: `พบ ${dedVarCount} รายการที่ราคาซื้อเปลี่ยนหลังออกใบ DED`,
        detail: 'ควรตรวจสอบทำคืนหรือหักเพิ่มในใบ DED ถัดไป',
        onClick: () => {
          const pid = firstDo?.projectId;
          requestCrossSystemNavigation({
            targetWorkspace: 'procurement',
            projectId: pid,
            section: 'contractor_deduct',
          });
          onOpenProcurementWorkspace(pid);
        },
      });
    }

    const stoneShortCount = scopedDos.filter((d) => isStoneWeightShortAlert(d)).length;
    if (stoneShortCount > 0) {
      const firstStone = scopedDos.find((d) => isStoneWeightShortAlert(d));
      risks.push({
        id: 'risk-stone-short',
        tag: 'น้ำหนักหิน-ทรายขาด',
        tagCls: 'bg-amber-100 text-amber-900 border-amber-200',
        title: `บิลหิน-ทรายน้ำหนักชั่งจริงขาดเกิน 1% (${stoneShortCount} บิล)`,
        detail: 'ตรวจสอบน้ำหนักตาชั่งหน้างานและขาค่าบรรทุก (FRT)',
        onClick: () => {
          requestCrossSystemNavigation({
            targetWorkspace: 'project',
            projectId: firstStone?.projectId,
            section: 'do_stone',
          });
          onOpenProjectWorkspace(firstStone?.projectId);
        },
      });
    }

    if (fuelMetrics.criticalTanks.length > 0 || fuelMetrics.overduePms.length > 0) {
      risks.push({
        id: 'risk-fuel-pm',
        tag: 'น้ำมัน / PM วิกฤต',
        tagCls: 'bg-rose-100 text-rose-800 border-rose-200',
        title: `ถังน้ำมันวิกฤต ${fuelMetrics.criticalTanks.length} ถัง · แผน PM เลยกำหนด ${fuelMetrics.overduePms.length} รายการ`,
        detail: 'ควรสั่งเติมน้ำมันหรือนำรถเข้าตรวจเช็กระยะทันที',
        onClick: () => {
          requestCrossSystemNavigation({
            targetWorkspace: 'fuel',
            tab: fuelMetrics.criticalTanks.length > 0 ? 'receipts' : 'repair',
          });
          onOpenFuelWorkspace();
        },
      });
    }

    if (
      masterDataIssues.missingTaxIdPartners.length > 0 ||
      masterDataIssues.missingBankPartners.length > 0
    ) {
      risks.push({
        id: 'risk-master-incomplete',
        tag: 'ข้อมูลหลักไม่ครบ',
        tagCls: 'bg-slate-100 text-slate-800 border-slate-300',
        title: `คู่ค้าขาด Tax ID 13 หลัก (${masterDataIssues.missingTaxIdPartners.length}) · ขาดบัญชีรับเงิน (${masterDataIssues.missingBankPartners.length})`,
        detail: 'คลิกเพื่อไปเติมข้อมูลคู่ค้ากลาง ป้องกันติดขัดตอนออก DBM / 50 ทวิ / IPC',
        onClick: () => {
          requestCrossSystemNavigation({ targetWorkspace: 'master_data', masterTab: 'partners' });
        },
      });
    }

    return risks;
  }, [
    scopedFinanceDbms,
    todayIso,
    todoSummary.overdueCount,
    procMetrics,
    scopedDos,
    scopedIssues,
    fuelMetrics.criticalTanks.length,
    fuelMetrics.overduePms.length,
    masterDataIssues,
    onOpenFinanceWorkspace,
    onOpenProjectWorkspace,
    onOpenProcurementWorkspace,
    onOpenFuelWorkspace,
  ]);

  const totalPendingObligation = round2(
    financeMetrics.pendingPayableTotal +
      totalPendingHandoffsAmount +
      procMetrics.approvedIpcPayable
  );

  return (
    <section className="h-full overflow-y-auto bg-slate-50 px-3 py-3.5 sm:px-4 lg:px-5 pb-20 sm:pb-6">
      <div className="w-full space-y-3.5">
        {/* Top Cockpit Strip (Full Width, Compact) */}
        <header className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-900 text-white text-[11px] font-semibold shrink-0">
                <Gauge className="w-3.5 h-3.5 text-orange-400" />
                <span>COCKPIT</span>
              </span>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">
                แผงควบคุมภาพรวมทั้งระบบ — BTC SwiftFlow
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 font-mono">
              <span>{formatThaiDate(todayIso)}</span>
              {lastUpdatedLabel && <span>· อัปเดต {lastUpdatedLabel}</span>}
              <span className="text-slate-300">|</span>
              <span>{visibleProjects.length} โครงการ</span>
              <span>· {financeMetrics.accountCount} บัญชี</span>
              <span>· {fuelMetrics.vehicleCount} รถ/เครื่องจักร</span>
              <span>· {masterDataIssues.totalActivePartners} คู่ค้า</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-8">
              <Building2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <select
                aria-label="กรองตามบริษัท"
                value={companyFilter}
                onChange={(e) => setCompanyFilter(e.target.value)}
                className="text-xs font-medium text-slate-800 bg-transparent focus:outline-none"
              >
                <option value="all">ทุกบริษัทในเครือ</option>
                {companyOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void refreshAllSystems()}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>รีเฟรช</span>
            </button>
          </div>
        </header>

        {/* ZONE 1: 5 Primary Instrument Gauges across full width */}
        <section className="space-y-2">
          <ZoneHeader
            zoneNumber="โซน 1"
            title="มาตรวัดหลักทั้งระบบ (Key Executive Gauges)"
            subtitle="คลิกที่การ์ดเพื่อเปิดไปยังระบบที่เกี่ยวข้อง"
            badgeCls="bg-slate-900 text-white border-slate-900"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 items-stretch">
            {/* Gauge 1: Treasury & GL */}
            <button
              type="button"
              onClick={onOpenFinanceWorkspace}
              className="text-left bg-white border border-slate-200 border-t-2 border-t-emerald-600 hover:border-slate-400 rounded-xl p-3.5 transition-colors group flex flex-col justify-between h-full"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5 text-emerald-700" />
                    <span>เงินสด &amp; บัญชี (GL)</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700" />
                </div>
                <div className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900">
                  {formatCurrency(financeMetrics.totalCash, true)}
                </div>
              </div>
              <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>
                  รับ <strong className="font-mono text-emerald-700">{formatCompactBaht(financeMetrics.totalIncome)}</strong> · จ่าย{' '}
                  <strong className="font-mono text-rose-700">{formatCompactBaht(financeMetrics.totalExpense)}</strong>
                </span>
                <span className="font-mono">รอชน {financeMetrics.unreconciledCount}</span>
              </div>
            </button>

            {/* Gauge 2: Payables, Handoffs & 30-day Plan */}
            <button
              type="button"
              onClick={() => {
                requestCrossSystemNavigation({ targetWorkspace: 'finance', tab: 'pending_approvals' });
                onOpenFinanceWorkspace();
              }}
              className="text-left bg-white border border-slate-200 border-t-2 border-t-orange-600 hover:border-slate-400 rounded-xl p-3.5 transition-colors group flex flex-col justify-between h-full"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 text-orange-600" />
                    <span>ภาระรอจ่าย &amp; คิว DBM</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700" />
                </div>
                <div className="mt-2 text-xl font-bold font-mono tabular-nums text-orange-700">
                  {formatCurrency(totalPendingObligation, true)}
                </div>
              </div>
              <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>
                  DBM <strong className="font-mono text-slate-800">{financeMetrics.pendingReviewCount + financeMetrics.approvedWaitingCount}</strong> · รอสร้าง{' '}
                  <strong className="font-mono text-amber-700">{scopedProcHandoffs.length + scopedFuelHandoffs.length}</strong>
                </span>
                <span>
                  แผนค้าง <strong className="font-mono text-slate-800">{todoSummary.pendingCount}</strong>
                </span>
              </div>
            </button>

            {/* Gauge 3: BOQ / Contracts / Retention */}
            <button
              type="button"
              onClick={() => onOpenProjectWorkspace(visibleProjects[0]?.id)}
              className="text-left bg-white border border-slate-200 border-t-2 border-t-blue-600 hover:border-slate-400 rounded-xl p-3.5 transition-colors group flex flex-col justify-between h-full"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1.5">
                    <FileSignature className="w-3.5 h-3.5 text-blue-700" />
                    <span>สัญญา · BOQ &amp; ประกันผลงาน</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700" />
                </div>
                <div className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900">
                  {formatCurrency(procMetrics.subcontractTotalValue, true)}
                </div>
              </div>
              <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>
                  เบิก IPC <strong className="font-mono text-sky-800">{procMetrics.subcontractClaimPct}%</strong>
                </span>
                <span>
                  ประกันค้าง <strong className="font-mono text-amber-800">{formatCompactBaht(procMetrics.retentionRemainingTotal)}</strong>
                </span>
              </div>
            </button>

            {/* Gauge 4: Workflow Bottleneck Count */}
            <button
              type="button"
              onClick={() => onOpenProcurementWorkspace(visibleProjects[0]?.id)}
              className="text-left bg-white border border-slate-200 border-t-2 border-t-violet-600 hover:border-slate-400 rounded-xl p-3.5 transition-colors group flex flex-col justify-between h-full"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1.5">
                    <ClipboardList className="w-3.5 h-3.5 text-violet-700" />
                    <span>เอกสารค้างตรวจทุกจุด</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700" />
                </div>
                <div className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900">
                  {procMetrics.totalQueueCount.toLocaleString('th-TH')}{' '}
                  <span className="text-xs font-sans font-medium text-slate-500">รายการ</span>
                </div>
              </div>
              <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>
                  PO/PR <strong className="font-mono text-slate-800">{procMetrics.pendingPos.length + procMetrics.pendingPrs.length}</strong> · DED{' '}
                  <strong className="font-mono text-violet-700">{procMetrics.draftDeds.length}</strong>
                </span>
                <span>
                  วางบิล/IPC <strong className="font-mono text-slate-800">{procMetrics.pendingBills.length + procMetrics.draftIpcs.length}</strong>
                </span>
              </div>
            </button>

            {/* Gauge 5: Fuel, Fleet & PM */}
            <button
              type="button"
              onClick={onOpenFuelWorkspace}
              className="text-left bg-white border border-slate-200 border-t-2 border-t-amber-600 hover:border-slate-400 rounded-xl p-3.5 transition-colors group sm:col-span-2 lg:col-span-1 flex flex-col justify-between h-full"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1.5">
                    <Fuel className="w-3.5 h-3.5 text-amber-700" />
                    <span>น้ำมัน · รถ &amp; ซ่อมบำรุง</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700" />
                </div>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="text-xl font-bold font-mono tabular-nums text-slate-900">
                    {formatNumber(fuelMetrics.totalStock)}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    ลิตร ({fuelMetrics.stockPct}% · {fuelMetrics.tankCount} ถัง)
                  </span>
                </div>
              </div>
              <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>
                  ซ่อม <strong className="font-mono text-amber-700">{fuelMetrics.openRepairs.length}</strong> · ย้าย{' '}
                  <strong className="font-mono text-slate-800">{fuelMetrics.pendingRelocations.length}</strong>
                </span>
                <span>
                  PM เกิน{' '}
                  <strong className={`font-mono ${fuelMetrics.overduePms.length > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {fuelMetrics.overduePms.length}
                  </strong>
                </span>
              </div>
            </button>
          </div>
        </section>

        {/* ZONE 2: 3-COLUMN COCKPIT PANELS (Equal Height + Aligned Internal Bands) */}
        <section className="space-y-2">
          <ZoneHeader
            zoneNumber="โซน 2"
            title="ภาพรวมแยกตามสายงาน (การเงิน · โครงการ · น้ำมันและเครื่องจักร)"
            subtitle="เทียบสถานะรายสายงานในมุมมองเดียว"
            badgeCls="bg-sky-50 text-sky-800 border-sky-200"
          />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
            {/* PANEL 1 (4 cols): Finance, Bank Accounts, Forecast & Tax */}
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col h-full">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 shrink-0">
                <div className="flex items-center gap-1.5">
                  <Landmark className="w-4 h-4 text-emerald-700" />
                  <h3 className="text-xs font-bold text-slate-900">
                    มาตรวัดการเงิน · บัญชีธนาคาร · ภาษี
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={onOpenFinanceWorkspace}
                  className="text-[11px] font-semibold text-blue-700 hover:underline shrink-0"
                >
                  เปิดการเงิน →
                </button>
              </div>

              {/* Band 2: Top Visual (h-40) */}
              <div className="mt-3 h-40 shrink-0">
                {monthlyCashflowData.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center bg-slate-50 border border-dashed border-slate-200 rounded-lg p-3 text-[11px] text-slate-500 gap-2">
                    <span>ยังไม่มีข้อมูลสมุดบัญชีรับ–จ่าย (GL)</span>
                    <button
                      type="button"
                      onClick={onOpenFinanceWorkspace}
                      className="px-2.5 py-1 rounded bg-white border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100"
                    >
                      ไปที่สมุดบัญชี / นำเข้าสเตทเมนต์
                    </button>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthlyCashflowData} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} />
                      <YAxis
                        tick={{ fontSize: 10, fill: '#475569' }}
                        tickFormatter={(v: number) => formatCompactBaht(v)}
                        width={48}
                      />
                      <Tooltip
                        formatter={(val: number) => formatCurrency(val, true)}
                        contentStyle={{ fontSize: '11px', borderRadius: '8px', borderColor: '#E2E8F0' }}
                      />
                      <Legend wrapperStyle={{ fontSize: '10px' }} />
                      <Bar dataKey="รายรับ" fill="#0F766E" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="รายจ่าย" fill="#EA580C" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* Band 3: Middle Detail (flex-1) */}
              <div className="mt-3 flex-1 flex flex-col justify-start space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between text-slate-600 font-semibold">
                  <span>บัญชีธนาคารคงเหลือ ({financeMetrics.accounts.length})</span>
                  <span className="font-mono text-slate-500">
                    แผน: -{formatCompactBaht(todoSummary.pendingExpenseAmt)} / +{formatCompactBaht(todoSummary.pendingIncomeAmt)}
                  </span>
                </div>
                {financeMetrics.accounts.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center px-2.5 py-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 text-center">
                    ยังไม่มีรายการบัญชีธนาคารใน GL
                  </div>
                ) : (
                  <div className="space-y-1 max-h-24 overflow-y-auto pr-0.5">
                    {financeMetrics.accounts.slice(0, 4).map((acc) => {
                      const pendingRec = financeMetrics.pendingReconcileByAcc.get(acc.accountName.trim()) || 0;
                      return (
                        <div
                          key={`${acc.company}-${acc.accountName}`}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200"
                        >
                          <span className="truncate font-medium text-slate-800">{acc.accountName}</span>
                          <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                            {pendingRec > 0 && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-100 text-amber-900">
                                รอชน {pendingRec}
                              </span>
                            )}
                            <strong className={acc.calculatedBalance < 0 ? 'text-rose-700' : 'text-slate-900'}>
                              {formatCurrency(acc.calculatedBalance)}
                            </strong>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Band 4: Pinned Bottom Strip */}
              <div className="mt-3 pt-2.5 border-t border-slate-100 grid grid-cols-3 gap-1.5 text-center text-[10px] shrink-0">
                <div className="p-1.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500 flex items-center justify-center gap-1">
                    <Receipt className="w-3 h-3" />
                    <span>WHT ภ.ง.ด.</span>
                  </div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">
                    {formatCompactBaht(taxMetrics.totalDbmWht)}
                  </div>
                </div>
                <div className="p-1.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">ภาษีซื้อ DBM</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">
                    {formatCompactBaht(taxMetrics.totalInputVat)}
                  </div>
                </div>
                <div className="p-1.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">นำส่งภาษี GL</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">
                    {formatCompactBaht(taxMetrics.glWhtPaid + taxMetrics.glVatPaid + taxMetrics.glSsoPaid)}
                  </div>
                </div>
              </div>
            </div>

            {/* PANEL 2 (4 cols): Projects, BOQ, Subcontracts & Retention */}
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col h-full">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 shrink-0">
                <div className="flex items-center gap-1.5">
                  <FolderKanban className="w-4 h-4 text-blue-700" />
                  <h3 className="text-xs font-bold text-slate-900">
                    มาตรวัดโครงการ · BOQ · สัญญา &amp; IPC
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenProjectWorkspace(visibleProjects[0]?.id)}
                  className="text-[11px] font-semibold text-blue-700 hover:underline shrink-0"
                >
                  เปิดโครงการ →
                </button>
              </div>

              {/* Band 2: Top Visual (h-40) */}
              <div className="mt-3 h-40 shrink-0">
                {projectComparisonChartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center bg-slate-50 border border-dashed border-slate-200 rounded-lg text-[11px] text-slate-500">
                    ยังไม่มีโครงการที่กำลังดำเนินงาน
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={projectComparisonChartData}
                      margin={{ top: 4, right: 4, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} />
                      <YAxis
                        tick={{ fontSize: 10, fill: '#475569' }}
                        tickFormatter={(v: number) => formatCompactBaht(v)}
                        width={48}
                      />
                      <Tooltip
                        formatter={(val: number) => formatCurrency(val, true)}
                        contentStyle={{ fontSize: '11px', borderRadius: '8px', borderColor: '#E2E8F0' }}
                      />
                      <Legend wrapperStyle={{ fontSize: '10px' }} />
                      <Bar dataKey="รับของDO" fill="#334155" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="เบิกงวดIPC" fill="#0284C7" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="น้ำมันและซ่อม" fill="#D97706" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* Band 3: Middle Detail (flex-1) */}
              <div className="mt-3 flex-1 flex flex-col justify-between gap-2 text-[11px]">
                <div className="space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold text-slate-700 truncate">
                      ความคืบหน้าเบิกงวดผู้รับเหมา ({procMetrics.activeSubcontracts.length} สัญญา)
                    </span>
                    <span className="font-mono font-semibold text-sky-800 shrink-0">
                      {formatCompactBaht(procMetrics.ipcClaimedWorkTotal)} / {formatCompactBaht(procMetrics.subcontractTotalValue)} ({procMetrics.subcontractClaimPct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-sky-600 rounded-full"
                      style={{ width: `${Math.max(2, procMetrics.subcontractClaimPct)}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] text-slate-500">คลังไซต์คงเหลือ</span>
                    <strong className="font-mono text-slate-900">
                      {formatCompactBaht(procMetrics.yardRemainingValue)}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] text-slate-500">รายจ่ายหน้างาน</span>
                    <strong className="font-mono text-slate-900">
                      {formatCompactBaht(procMetrics.manualExpensesTotal)}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Band 4: Pinned Bottom Strip */}
              <div className="mt-3 pt-2.5 border-t border-slate-100 grid grid-cols-3 gap-1.5 text-center text-[10px] shrink-0">
                <div className="p-1.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">BOQ / รับ DO</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5 truncate">
                    {formatCompactBaht(procMetrics.boqContractTotal)} / {formatCompactBaht(procMetrics.totalReceivedExclVat)}
                  </div>
                </div>
                <div className="p-1.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">ประกันค้างคืน</div>
                  <div className="font-mono font-bold text-amber-800 mt-0.5">
                    {formatCompactBaht(procMetrics.retentionRemainingTotal)}
                  </div>
                </div>
                <div className="p-1.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">DED / QC รอเบิก</div>
                  <div className="font-mono font-bold text-violet-700 mt-0.5 truncate">
                    -{formatCompactBaht(procMetrics.unsettledDedTotal)} · {procMetrics.qcApprovedUnclaimed.length} QC
                  </div>
                </div>
              </div>
            </div>

            {/* PANEL 3 (4 cols): Fuel Tank Gauges, Fleet Status, PM & Spare Parts */}
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col h-full">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 shrink-0">
                <div className="flex items-center gap-1.5">
                  <Fuel className="w-4 h-4 text-amber-700" />
                  <h3 className="text-xs font-bold text-slate-900">
                    มาตรวัดถังน้ำมัน · รถ · แผน PM &amp; อะไหล่
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={onOpenFuelWorkspace}
                  className="text-[11px] font-semibold text-blue-700 hover:underline shrink-0"
                >
                  เปิดน้ำมัน &amp; รถ →
                </button>
              </div>

              {/* Band 2: Top Visual (h-40 aligned with charts on left/mid panels) */}
              <div className="mt-3 h-40 shrink-0 rounded-lg bg-slate-50/70 border border-slate-200 p-2.5 flex flex-col text-[11px]">
                <div className="flex items-center justify-between text-slate-600 font-semibold pb-1.5 border-b border-slate-200/70 shrink-0">
                  <span>เกจระดับน้ำมันรายถัง ({fuelMetrics.tanks.length} ถัง)</span>
                  <span className="font-mono text-slate-500">
                    มูลค่า ~{formatCompactBaht(fuelMetrics.fuelStockValue)}
                  </span>
                </div>
                {fuelMetrics.tanks.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center text-slate-500">
                    ยังไม่มีข้อมูลถังน้ำมัน
                  </div>
                ) : (
                  <div className="mt-2 flex-1 space-y-2 overflow-y-auto pr-1">
                    {fuelMetrics.tanks.map((tank) => {
                      const cur = Number(tank.ปริมาณคงเหลือปัจจุบัน || 0);
                      const cap = Math.max(1, Number(tank.ความจุสูงสุด || 1));
                      const pct = Math.max(0, Math.min(100, Math.round((cur / cap) * 100)));
                      const isCritical = cur <= Number(tank.เกณฑ์แจ้งเตือนต่ำวิกฤต || 0);
                      return (
                        <div key={tank.IDถัง} className="space-y-1">
                          <div className="flex justify-between gap-2">
                            <span className="font-medium text-slate-800 truncate">
                              {tank['ชื่อคลัง/ถังเก็บ']}
                            </span>
                            <span
                              className={`font-mono font-semibold shrink-0 ${
                                isCritical ? 'text-rose-700' : 'text-slate-700'
                              }`}
                            >
                              {formatNumber(cur)}/{formatNumber(cap)} {tank.หน่วยนับ} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                isCritical ? 'bg-rose-600' : pct < 40 ? 'bg-amber-500' : 'bg-emerald-600'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Band 3: Middle Detail (flex-1) */}
              <div className="mt-3 flex-1 flex flex-col justify-start space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between text-slate-600 font-semibold">
                  <span>สถานะรถและเครื่องจักร ({fuelMetrics.vehicleCount} คัน)</span>
                  <span className="font-mono text-slate-500">เบิกจ่าย &amp; ซ่อมบำรุง</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-center text-[10px]">
                  <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200">
                    <div className="text-emerald-800">พร้อมใช้</div>
                    <div className="font-mono text-sm font-bold text-emerald-900">
                      {fuelMetrics.readyVehicles}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-sky-50 border border-sky-200">
                    <div className="text-sky-800">ปฏิบัติงาน</div>
                    <div className="font-mono text-sm font-bold text-sky-900">
                      {fuelMetrics.operatingVehicles}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-amber-50 border border-amber-200">
                    <div className="text-amber-900">จอดซ่อม</div>
                    <div className="font-mono text-sm font-bold text-amber-950">
                      {fuelMetrics.repairVehiclesCount}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-100 border border-slate-200">
                    <div className="text-slate-700">ย้ายไซต์</div>
                    <div className="font-mono text-sm font-bold text-slate-900">
                      {fuelMetrics.movingVehicles}
                    </div>
                  </div>
                </div>
              </div>

              {/* Band 4: Pinned Bottom Strip */}
              <div className="mt-3 pt-2.5 border-t border-slate-100 grid grid-cols-3 gap-1.5 text-center text-[10px] shrink-0">
                <div className="p-1.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500 flex items-center justify-center gap-1">
                    <Wrench className="w-3 h-3" />
                    <span>ซ่อมค้าง/ต้นทุน</span>
                  </div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">
                    {fuelMetrics.openRepairs.length} · {formatCompactBaht(fuelMetrics.totalRepairCost)}
                  </div>
                </div>
                <div className="p-1.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500 flex items-center justify-center gap-1">
                    <Truck className="w-3 h-3" />
                    <span>PM เกิน/ใกล้ถึง</span>
                  </div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">
                    <span className={fuelMetrics.overduePms.length > 0 ? 'text-rose-700' : ''}>
                      {fuelMetrics.overduePms.length}
                    </span>{' '}
                    / {fuelMetrics.dueSoonPms.length}
                  </div>
                </div>
                <div className="p-1.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">อะไหล่ / ต่ำ Min</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">
                    {formatCompactBaht(fuelMetrics.sparePartsValue)} ({fuelMetrics.lowParts.length})
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ZONE 3: COMMAND CENTER — 3 EQUAL-HEIGHT COLUMNS */}
        <section className="space-y-2">
          <ZoneHeader
            zoneNumber="โซน 3"
            title="ศูนย์สั่งการ: คิวงานค้าง · ไฟเตือนความเสี่ยง &amp; แผนการเงิน"
            subtitle="3 เสาหลักที่ต้องติดตาม อนุมัติ และเฝ้าระวังในวันนี้"
            badgeCls="bg-orange-50 text-orange-800 border-orange-200"
          />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
            {/* Column 1 (4 cols): Cross-System Action Queue */}
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col h-full">
              <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Clock className="w-4 h-4 text-orange-600 shrink-0" />
                  <h3 className="text-xs font-bold text-slate-900 truncate">
                    คิวงานรอดำเนินการ ({actionRows.length} กลุ่ม)
                  </h3>
                </div>
                <span className="text-[11px] text-slate-500 shrink-0">คลิกเพื่อจัดการ</span>
              </div>

              {actionRows.length === 0 ? (
                <div className="flex-1 flex items-center justify-center p-8 text-center text-xs text-slate-500">
                  ไม่มีคิวงานค้างรออนุมัติหรือค้างส่งต่อข้ามระบบในขณะนี้
                </div>
              ) : (
                <div className="flex-1 divide-y divide-slate-200">
                  {actionRows.map((row) => (
                    <button
                      key={row.id}
                      type="button"
                      onClick={row.onClick}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 transition-colors flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-semibold ${row.systemCls}`}
                        >
                          {row.systemLabel}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {row.amount !== undefined && row.amount > 0 && (
                            <span className="font-mono text-[11px] font-semibold text-slate-900 tabular-nums">
                              {formatCurrency(row.amount, true)}
                            </span>
                          )}
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                        </div>
                      </div>
                      <div className="text-xs font-semibold text-slate-900 leading-snug">
                        {row.title}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">{row.subtitle}</p>
                    </button>
                  ))}
                </div>
              )}

              <div className="mt-auto px-3.5 py-2 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 shrink-0">
                <span>รวม {actionRows.length} กลุ่มงาน</span>
                <span className="font-mono font-semibold text-slate-700">
                  ยอดรอจ่าย {formatCurrency(totalPendingObligation, true)}
                </span>
              </div>
            </div>

            {/* Column 2 (4 cols): Warning Lights & Master Data Completeness */}
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col h-full">
              <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                  <h3 className="text-xs font-bold text-slate-900 truncate">
                    ไฟเตือนความเสี่ยง &amp; ข้อมูลหลัก ({riskRows.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    requestCrossSystemNavigation({
                      targetWorkspace: 'master_data',
                      masterTab: 'partners',
                    })
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 shrink-0"
                >
                  <Database className="w-3 h-3" />
                  <span>ข้อมูลหลัก</span>
                </button>
              </div>

              {riskRows.length === 0 ? (
                <div className="flex-1 flex items-center justify-center p-6 text-center text-xs text-slate-500">
                  ยังไม่พบรายการผิดปกติหรือเอกสารเลยกำหนดในขณะนี้
                </div>
              ) : (
                <div className="flex-1 divide-y divide-slate-200">
                  {riskRows.map((risk) => (
                    <button
                      key={risk.id}
                      type="button"
                      onClick={risk.onClick}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 transition-colors flex items-start justify-between gap-2.5"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold ${risk.tagCls}`}
                        >
                          <AlertTriangle className="w-2.5 h-2.5" />
                          {risk.tag}
                        </span>
                        <div className="text-xs font-semibold text-slate-900 leading-snug">
                          {risk.title}
                        </div>
                        <div className="text-[11px] text-slate-500">{risk.detail}</div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-1" />
                    </button>
                  ))}
                </div>
              )}

              <div className="mt-auto px-3.5 py-2 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 shrink-0">
                <span>คู่ค้าในระบบ {masterDataIssues.totalActivePartners} ราย</span>
                <span className="font-mono text-slate-700">
                  ขาด Tax/บัญชี{' '}
                  {masterDataIssues.missingTaxIdPartners.length +
                    masterDataIssues.missingBankPartners.length}{' '}
                  จุด
                </span>
              </div>
            </div>

            {/* Column 3 (4 cols): Upcoming 30-Day Financial Plan */}
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col h-full">
              <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Calendar className="w-4 h-4 text-indigo-700 shrink-0" />
                  <h3 className="text-xs font-bold text-slate-900 truncate">
                    แผนรับ–จ่ายล่วงหน้า 30 วัน ({todoSummary.upcomingRows.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    requestCrossSystemNavigation({ targetWorkspace: 'finance', tab: 'todoist' });
                    onOpenFinanceWorkspace();
                  }}
                  className="text-[11px] font-semibold text-blue-700 hover:underline shrink-0"
                >
                  เปิดแผนรับ–จ่าย →
                </button>
              </div>

              {/* Cash Forecast Mini Summary */}
              <div className="px-3.5 py-2 bg-slate-50/60 border-b border-slate-100 grid grid-cols-3 gap-1.5 text-center text-[10px] shrink-0">
                <div className="p-1.5 rounded-lg bg-white border border-slate-200">
                  <div className="text-slate-500">แผนรับค้าง</div>
                  <div className="font-mono font-bold text-emerald-700 mt-0.5">
                    +{formatCompactBaht(todoSummary.pendingIncomeAmt)}
                  </div>
                </div>
                <div className="p-1.5 rounded-lg bg-white border border-slate-200">
                  <div className="text-slate-500">แผนจ่ายค้าง</div>
                  <div className="font-mono font-bold text-rose-700 mt-0.5">
                    -{formatCompactBaht(todoSummary.pendingExpenseAmt)}
                  </div>
                </div>
                <div className="p-1.5 rounded-lg bg-white border border-slate-200">
                  <div className="text-slate-500">เลยกำหนด</div>
                  <div
                    className={`font-mono font-bold mt-0.5 ${
                      todoSummary.overdueCount > 0 ? 'text-rose-700' : 'text-slate-800'
                    }`}
                  >
                    {todoSummary.overdueCount} รายการ
                  </div>
                </div>
              </div>

              {todoSummary.upcomingRows.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-2 text-xs text-slate-500">
                  <span>ไม่มีรายการแผนรับ–จ่ายที่ถึงกำหนดภายใน 30 วัน</span>
                  <button
                    type="button"
                    onClick={() => {
                      requestCrossSystemNavigation({ targetWorkspace: 'finance', tab: 'todoist' });
                      onOpenFinanceWorkspace();
                    }}
                    className="px-3 py-1 rounded-lg bg-slate-50 border border-slate-300 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    วางแผนรับ–จ่ายล่วงหน้า
                  </button>
                </div>
              ) : (
                <div className="flex-1 divide-y divide-slate-200">
                  {todoSummary.upcomingRows.slice(0, 6).map((item) => (
                    <div
                      key={item.task.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 truncate">
                          {item.task.title}
                        </div>
                        <div
                          className={`text-[10px] font-mono ${
                            item.isOverdue ? 'text-rose-600 font-semibold' : 'text-slate-500'
                          }`}
                        >
                          {item.isOverdue ? 'เลยกำหนด ' : 'กำหนด '}
                          {formatThaiDate(item.dueIso)}
                        </div>
                      </div>
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                          item.task.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {item.task.type === 'income' ? '+' : '-'}
                        {formatCurrency(item.remainingAmount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-auto px-3.5 py-2 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 shrink-0">
                <span>ค้างทั้งหมด {todoSummary.pendingCount} รายการ</span>
                <span className="font-mono text-slate-700">
                  สุทธิ {todoSummary.pendingIncomeAmt - todoSummary.pendingExpenseAmt >= 0 ? '+' : ''}
                  {formatCompactBaht(todoSummary.pendingIncomeAmt - todoSummary.pendingExpenseAmt)}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* ZONE 4: FULL-WIDTH CROSS-SYSTEM PROJECT HEALTH MATRIX */}
        <section className="space-y-2">
          <ZoneHeader
            zoneNumber="โซน 4"
            title={`ตารางติดตามสถานะทุกโครงการข้ามทั้งระบบ (${projectHealthRows.length} โครงการ)`}
            subtitle="เชื่อมข้อมูล BOQ · DO · รายจ่ายหน้างาน · สัญญา/QC · IPC · ประกันค้าง · DED · น้ำมัน/ซ่อม · DBM"
            badgeCls="bg-emerald-50 text-emerald-800 border-emerald-200"
          />
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
            <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-600 font-medium">
                สรุปต้นทุน การเบิกงวด และรายการค้างของแต่ละโครงการในหน้าเดียว
              </p>
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setProjectStatusFilter('ACTIVE')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium ${
                    projectStatusFilter === 'ACTIVE'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  กำลังดำเนินงาน
                </button>
                <button
                  type="button"
                  onClick={() => setProjectStatusFilter('ALL')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium ${
                    projectStatusFilter === 'ALL'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ทั้งหมด
                </button>
              </div>
            </div>

          {projectHealthRows.length === 0 ? (
            <div className="p-8 text-center text-slate-500">
              ไม่พบข้อมูลโครงการตามเงื่อนไขที่เลือก
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse app-data-table">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="px-3 py-2.5">โครงการ</th>
                    <th className="px-3 py-2.5 text-right">งบ / BOQ</th>
                    <th className="px-3 py-2.5 text-right">รับวัสดุ (DO)</th>
                    <th className="px-3 py-2.5 text-right">รายจ่ายหน้างาน</th>
                    <th className="px-3 py-2.5 text-right">สัญญา (QC รอเบิก)</th>
                    <th className="px-3 py-2.5 text-right">เบิกงวด (IPC)</th>
                    <th className="px-3 py-2.5 text-right">ประกันค้างคืน</th>
                    <th className="px-3 py-2.5 text-right">DED ค้างหัก</th>
                    <th className="px-3 py-2.5 text-right">น้ำมัน + ซ่อม</th>
                    <th className="px-3 py-2.5 text-right">จ่ายจริง (DBM)</th>
                    <th className="px-3 py-2.5 text-center">ค้าง</th>
                    <th className="px-3 py-2.5 text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {projectHealthRows.map((row) => (
                    <tr key={row.project.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-semibold text-slate-900">
                            {row.project.code}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                              row.project.status === 'กำลังดำเนินงาน'
                                ? 'bg-emerald-50 text-emerald-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {row.project.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 line-clamp-1">
                          {row.project.name}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        <div className="text-slate-900">
                          {formatCurrency(row.project.budgetTotal || 0)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          BOQ {formatCompactBaht(row.pBoqTotal)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        <div>{formatCurrency(row.receivedExclVat)}</div>
                        <div className="text-[10px] text-slate-400">{row.poCount} PO</div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(row.manualExpenseAmt)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        <div>{formatCurrency(row.subcontractTotal)}</div>
                        <div className="text-[10px] text-slate-500">
                          {row.subcontractCount} สัญญา
                          {row.qcReadyForIpcCount > 0
                            ? ` · QC ${row.qcReadyForIpcCount}`
                            : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-sky-800">
                        {formatCurrency(row.ipcApprovedOrPaid)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-800">
                        {formatCurrency(row.retentionRemaining)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {row.unsettledDed > 0 ? (
                          <span className="text-violet-700 font-semibold">
                            -{formatCurrency(row.unsettledDed)}
                          </span>
                        ) : (
                          <span className="text-slate-400">0.00</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-900">
                        {formatCurrency(round2(row.fuelUsedAmt + row.repairUsedAmt))}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-800">
                        {formatCurrency(row.financePaidAmt)}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono">
                        {row.pendingItemsCount > 0 ? (
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                            {row.pendingItemsCount}
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              requestCrossSystemNavigation({
                                targetWorkspace: 'project',
                                projectId: row.project.id,
                                section: 'overview',
                              });
                              onOpenProjectWorkspace(row.project.id);
                            }}
                            className="px-2 py-1 text-[11px] font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded"
                          >
                            โครงการ
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              requestCrossSystemNavigation({
                                targetWorkspace: 'procurement',
                                projectId: row.project.id,
                                section: 'ipc_payments',
                              });
                              onOpenProcurementWorkspace(row.project.id);
                            }}
                            className="px-2 py-1 text-[11px] font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 rounded"
                          >
                            จัดซื้อ/IPC
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </div>
        </section>
      </div>
    </section>
  );
};
