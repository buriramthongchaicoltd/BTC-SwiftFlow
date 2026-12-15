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
  Landmark,
  Layers,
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

type OverviewLens = 'pulse' | 'projects' | 'finance' | 'fleet';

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

export const SystemOverviewDashboard: React.FC<SystemOverviewDashboardProps> = ({
  onOpenProjectWorkspace,
  onOpenProcurementWorkspace,
  onOpenFinanceWorkspace,
  onOpenFuelWorkspace,
}) => {
  const [activeLens, setActiveLens] = useState<OverviewLens>('pulse');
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

  // Todo Forecast (30 days / overdue)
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

  // Tax Summary (GL Tax Paid + DBM WHT breakdown)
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
    const unbilledIssueCount = scopedIssues.filter((m) => !m.deductDocNo).length;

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
    const retentionHeldTotal = round2(
      scopedRetentions.reduce((s, r) => s + Number(r.retainedAmount || 0), 0)
    );

    const manualExpensesTotal = round2(
      scopedExpenses.reduce((s, e) => s + Number(e.amountExclVat || 0), 0)
    );
    const manualExpensesUnpaid = round2(
      scopedExpenses
        .filter((e) => e.paymentStatus === 'ค้างจ่าย')
        .reduce((s, e) => s + Number(e.payableNet || 0), 0)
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

    return {
      boqContractTotal,
      overBudgetBoqs,
      totalReceivedExclVat,
      yardRemainingValue,
      unbilledIssueCount,
      activeSubcontracts,
      subcontractTotalValue,
      pendingSubcontracts,
      pendingQcs,
      qcApprovedUnclaimed,
      retentionRemainingTotal,
      retentionHeldTotal,
      manualExpensesTotal,
      manualExpensesUnpaid,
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
        (s, p) => s + Math.max(0, Number(p.currentStock || 0)) * Number(p.costPrice || 0),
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
      pmSchedules,
      overduePms,
      dueSoonPms,
      spareParts,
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
        งบBOQ: row.pBoqTotal || row.project.budgetTotal || 0,
        รับของDO: row.receivedExclVat,
        เบิกงวดIPC: row.ipcApprovedOrPaid,
        น้ำมันและซ่อม: round2(row.fuelUsedAmt + row.repairUsedAmt),
      })),
    [projectHealthRows]
  );

  // ==================== 7. UNIFIED ACTION QUEUE & RISK RADAR ====================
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

  const lensTabs: Array<{
    id: OverviewLens;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    {
      id: 'pulse',
      label: 'สรุปผู้บริหาร',
      icon: Layers,
      badge: actionRows.length > 0 ? actionRows.length : undefined,
    },
    {
      id: 'projects',
      label: 'โครงการ & ต้นทุนก่อสร้าง',
      icon: FolderKanban,
      badge: procMetrics.totalQueueCount > 0 ? procMetrics.totalQueueCount : undefined,
    },
    {
      id: 'finance',
      label: 'การเงิน บัญชี & ภาษี',
      icon: Landmark,
      badge:
        financeMetrics.pendingReviewCount +
          financeMetrics.approvedWaitingCount +
          todoSummary.overdueCount >
        0
          ? financeMetrics.pendingReviewCount +
            financeMetrics.approvedWaitingCount +
            todoSummary.overdueCount
          : undefined,
    },
    {
      id: 'fleet',
      label: 'น้ำมัน เครื่องจักร & ซ่อมบำรุง',
      icon: Fuel,
      badge: fuelMetrics.totalFuelPendingCount > 0 ? fuelMetrics.totalFuelPendingCount : undefined,
    },
  ];

  return (
    <section className="h-full overflow-y-auto bg-slate-50 px-4 py-5 sm:px-6 pb-20 sm:pb-8">
      <div className="mx-auto max-w-[1440px] space-y-5">
        {/* Top Command Header + Lens Switcher */}
        <header className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-slate-900 text-white text-[11px] font-semibold">
                  <TrendingUp className="w-3 h-3 text-orange-400" />
                  <span>BTC SWIFTFLOW · UNIFIED COMMAND</span>
                </span>
                <span className="text-[11px] font-mono text-slate-500">
                  วันที่ {formatThaiDate(todayIso)}
                  {lastUpdatedLabel ? ` · อัปเดต ${lastUpdatedLabel}` : ''}
                </span>
              </div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                ภาพรวมทั้งระบบ — โครงการ · จัดซื้อ · น้ำมัน &amp; เครื่องจักร · การเงินบัญชี
              </h1>
              <p className="text-xs text-slate-500">
                รวมข้อมูลจริงจากทุกโมดูลแบบ 100% ({visibleProjects.length} โครงการ ·{' '}
                {financeMetrics.accountCount} บัญชีธนาคาร · {fuelMetrics.vehicleCount} รถ/เครื่องจักร ·{' '}
                {masterDataIssues.totalActivePartners} คู่ค้า)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-9">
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
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>รีเฟรช</span>
              </button>
            </div>
          </div>

          {/* 4 Sub-Tabs (Executive Lenses) */}
          <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-slate-100">
            {lensTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeLens === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveLens(tab.id)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    isActive
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </header>

        {/* ==================== LENS 1: EXECUTIVE PULSE ==================== */}
        {activeLens === 'pulse' && (
          <>
            {/* 4 Top KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
              <button
                type="button"
                onClick={() => setActiveLens('finance')}
                className="text-left bg-white border border-slate-200 hover:border-slate-400 rounded-xl p-4 transition-colors group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <Wallet className="w-4 h-4 text-emerald-700" />
                    <span>เงินสดและบัญชีคงเหลือ (GL)</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700" />
                </div>
                <div className="mt-2.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {formatCurrency(financeMetrics.totalCash, true)}
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    รับ{' '}
                    <strong className="font-mono text-emerald-700">
                      {formatCompactBaht(financeMetrics.totalIncome)}
                    </strong>{' '}
                    · จ่าย{' '}
                    <strong className="font-mono text-rose-700">
                      {formatCompactBaht(financeMetrics.totalExpense)}
                    </strong>
                  </span>
                  <span className="font-mono">
                    {financeMetrics.accountCount} บัญชี · รอชน {financeMetrics.unreconciledCount}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveLens('finance')}
                className="text-left bg-white border border-slate-200 hover:border-slate-400 rounded-xl p-4 transition-colors group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <Landmark className="w-4 h-4 text-orange-600" />
                    <span>ภาระรอจ่าย &amp; คิวส่งเข้าการเงิน</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700" />
                </div>
                <div className="mt-2.5 text-2xl font-bold font-mono tabular-nums text-orange-700">
                  {formatCurrency(totalPendingObligation, true)}
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    DBM ค้าง{' '}
                    <strong className="font-mono text-slate-800">
                      {financeMetrics.pendingReviewCount + financeMetrics.approvedWaitingCount}
                    </strong>{' '}
                    · รอสร้าง{' '}
                    <strong className="font-mono text-amber-700">
                      {scopedProcHandoffs.length + scopedFuelHandoffs.length}
                    </strong>
                  </span>
                  <span>
                    แผนค้าง{' '}
                    <strong className="font-mono text-slate-800">{todoSummary.pendingCount}</strong>
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveLens('projects')}
                className="text-left bg-white border border-slate-200 hover:border-slate-400 rounded-xl p-4 transition-colors group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <ClipboardList className="w-4 h-4 text-blue-700" />
                    <span>งานค้าง · จัดซื้อ โครงการ &amp; IPC</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700" />
                </div>
                <div className="mt-2.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {procMetrics.totalQueueCount.toLocaleString('th-TH')}{' '}
                  <span className="text-sm font-sans font-medium text-slate-500">รายการ</span>
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    PO/PR{' '}
                    <strong className="font-mono text-slate-800">
                      {procMetrics.pendingPos.length + procMetrics.pendingPrs.length}
                    </strong>{' '}
                    · DED ร่าง{' '}
                    <strong className="font-mono text-violet-700">
                      {procMetrics.draftDeds.length}
                    </strong>
                  </span>
                  <span>
                    ประกันค้างคืน{' '}
                    <strong className="font-mono text-slate-800">
                      {formatCompactBaht(procMetrics.retentionRemainingTotal)}
                    </strong>
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveLens('fleet')}
                className="text-left bg-white border border-slate-200 hover:border-slate-400 rounded-xl p-4 transition-colors group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <Fuel className="w-4 h-4 text-amber-700" />
                    <span>คลังน้ำมัน เครื่องจักร &amp; ซ่อมบำรุง</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700" />
                </div>
                <div className="mt-2.5 flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    {formatNumber(fuelMetrics.totalStock)}
                  </span>
                  <span className="text-xs text-slate-500">
                    ลิตร ({fuelMetrics.stockPct}% · {fuelMetrics.tankCount} ถัง)
                  </span>
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    ซ่อมค้าง{' '}
                    <strong className="font-mono text-amber-700">
                      {fuelMetrics.openRepairs.length}
                    </strong>{' '}
                    · ย้ายไซต์{' '}
                    <strong className="font-mono text-slate-800">
                      {fuelMetrics.pendingRelocations.length}
                    </strong>
                  </span>
                  <span>
                    PM เกินกำหนด{' '}
                    <strong
                      className={`font-mono ${
                        fuelMetrics.overduePms.length > 0 ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {fuelMetrics.overduePms.length}
                    </strong>
                  </span>
                </div>
              </button>
            </div>

            {/* Row 2: 2 Analytics Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-4">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      กระแสเงินสดรับ–จ่ายรายเดือน (Finance GL)
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      เปรียบเทียบรายรับจากการดำเนินงาน vs รายจ่ายจริง 6 เดือนล่าสุด
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenFinanceWorkspace}
                    className="text-[11px] font-semibold text-slate-700 hover:text-slate-900 underline"
                  >
                    เปิดสมุดบัญชี
                  </button>
                </div>
                {monthlyCashflowData.length === 0 ? (
                  <div className="h-56 flex flex-col items-center justify-center text-center bg-slate-50 border border-dashed border-slate-200 rounded-lg p-4 text-xs text-slate-500 gap-2">
                    <span>ยังไม่มีข้อมูลรายการรับ–จ่ายในระบบการเงิน</span>
                    <button
                      type="button"
                      onClick={onOpenFinanceWorkspace}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100"
                    >
                      ไปที่ระบบการเงินและบัญชี
                    </button>
                  </div>
                ) : (
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={monthlyCashflowData}
                        margin={{ top: 6, right: 8, left: 0, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#475569' }}
                          tickFormatter={(v: number) => formatCompactBaht(v)}
                          width={58}
                        />
                        <Tooltip
                          formatter={(val: number) => formatCurrency(val, true)}
                          contentStyle={{
                            fontSize: '12px',
                            borderRadius: '8px',
                            borderColor: '#E2E8F0',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar dataKey="รายรับ" fill="#0F766E" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="รายจ่าย" fill="#EA580C" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-4">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      งบ BOQ · รับวัสดุ (DO) · เบิกงวด (IPC) &amp; น้ำมัน แยกโครงการ
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      เปรียบเทียบงบประมาณและต้นทุนจริงข้ามระบบรายโครงการ
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveLens('projects')}
                    className="text-[11px] font-semibold text-slate-700 hover:text-slate-900 underline"
                  >
                    เจาะลึกโครงการ
                  </button>
                </div>
                {projectComparisonChartData.length === 0 ? (
                  <div className="h-56 flex items-center justify-center bg-slate-50 border border-dashed border-slate-200 rounded-lg text-xs text-slate-500">
                    ยังไม่มีโครงการที่กำลังดำเนินงานตามตัวกรองที่เลือก
                  </div>
                ) : (
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={projectComparisonChartData}
                        margin={{ top: 6, right: 8, left: 0, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#475569' }}
                          tickFormatter={(v: number) => formatCompactBaht(v)}
                          width={58}
                        />
                        <Tooltip
                          formatter={(val: number) => formatCurrency(val, true)}
                          contentStyle={{
                            fontSize: '12px',
                            borderRadius: '8px',
                            borderColor: '#E2E8F0',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar dataKey="รับของDO" fill="#334155" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="เบิกงวดIPC" fill="#0284C7" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="น้ำมันและซ่อม" fill="#D97706" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>

            {/* Row 3: Action Queue & Risk Radar */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-orange-600" />
                    <h2 className="text-sm font-semibold text-slate-900">
                      คิวงานรอดำเนินการข้ามทุกระบบ ({actionRows.length} กลุ่มงาน)
                    </h2>
                  </div>
                  <span className="text-[11px] text-slate-500">คลิกเพื่อเข้าจัดการทันที</span>
                </div>

                {actionRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    ไม่มีคิวงานค้างรออนุมัติหรือค้างส่งต่อข้ามระบบในขณะนี้
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {actionRows.map((row) => (
                      <button
                        key={row.id}
                        type="button"
                        onClick={row.onClick}
                        className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-semibold ${row.systemCls}`}
                            >
                              {row.systemLabel}
                            </span>
                            <span className="text-xs font-semibold text-slate-900">{row.title}</span>
                          </div>
                          <p className="text-[11px] text-slate-500 truncate">{row.subtitle}</p>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          {row.amount !== undefined && row.amount > 0 && (
                            <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                              {formatCurrency(row.amount, true)}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 rounded-md">
                            <span>เปิดดู</span>
                            <ArrowRight className="w-3 h-3" />
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-rose-600" />
                    <h2 className="text-sm font-semibold text-slate-900">
                      เรดาร์ความเสี่ยง &amp; ความสมบูรณ์ข้อมูลหลัก ({riskRows.length})
                    </h2>
                  </div>
                </div>

                {riskRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    ยังไม่พบรายการผิดปกติหรือเอกสารเลยกำหนดในขณะนี้
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {riskRows.map((risk) => (
                      <button
                        key={risk.id}
                        type="button"
                        onClick={risk.onClick}
                        className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex items-start justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold ${risk.tagCls}`}
                          >
                            <AlertTriangle className="w-2.5 h-2.5" />
                            {risk.tag}
                          </span>
                          <div className="text-xs font-semibold text-slate-900">{risk.title}</div>
                          <div className="text-[11px] text-slate-500">{risk.detail}</div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-1" />
                      </button>
                    ))}
                  </div>
                )}

                <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenProjectWorkspace()}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg"
                  >
                    <FolderKanban className="w-3.5 h-3.5 text-slate-600" />
                    <span>เข้าโครงการ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      requestCrossSystemNavigation({
                        targetWorkspace: 'master_data',
                        masterTab: 'partners',
                      })
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg"
                  >
                    <Database className="w-3.5 h-3.5 text-slate-600" />
                    <span>ข้อมูลหลักกลาง</span>
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* ==================== LENS 2: PROJECTS, BOQ, SUBCONTRACTS & RETENTION ==================== */}
        {activeLens === 'projects' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-600">งบ BOQ รวม vs รับวัสดุ (DO)</div>
                <div className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900">
                  {formatCurrency(procMetrics.boqContractTotal, true)}
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between">
                  <span>รับของแล้ว {formatCompactBaht(procMetrics.totalReceivedExclVat)}</span>
                  <span className="font-mono">PO เปิด {procMetrics.openPos.length} ใบ</span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                  <FileSignature className="w-3.5 h-3.5 text-blue-700" />
                  <span>สัญญาผู้รับเหมาช่วง &amp; QC</span>
                </div>
                <div className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900">
                  {formatCurrency(procMetrics.subcontractTotalValue, true)}
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between">
                  <span>{procMetrics.activeSubcontracts.length} สัญญาใช้งาน</span>
                  <span className="text-emerald-700 font-semibold">
                    QC รอเปิด IPC {procMetrics.qcApprovedUnclaimed.length} ใบ
                  </span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-600">
                  เบิกงวด IPC &amp; ประกันผลงานคงค้าง
                </div>
                <div className="mt-2 text-xl font-bold font-mono tabular-nums text-sky-800">
                  {formatCurrency(procMetrics.ipcClaimedWorkTotal, true)}
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between">
                  <span>ประกันคงค้างคืน</span>
                  <strong className="font-mono text-amber-800">
                    {formatCurrency(procMetrics.retentionRemainingTotal, true)}
                  </strong>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-600">
                  รายจ่ายหน้างาน &amp; สต็อกไซต์/DED ค้าง
                </div>
                <div className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900">
                  {formatCurrency(procMetrics.manualExpensesTotal, true)}
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between">
                  <span>คลังไซต์ {formatCompactBaht(procMetrics.yardRemainingValue)}</span>
                  <span className="text-violet-700 font-semibold">
                    DED ค้าง {formatCompactBaht(procMetrics.unsettledDedTotal)}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    ตารางควบคุมต้นทุน · สัญญา · เบิกงวด · เงินประกัน รายโครงการ ({projectHealthRows.length} โครงการ)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    รวมงบโครงการ/BOQ, รับวัสดุ (DO), รายจ่ายหน้างาน, สัญญาผู้รับเหมา, QC รอเบิก, IPC, ประกันผลงานค้างคืน, DED, น้ำมัน/ซ่อม และจ่ายจริง DBM
                  </p>
                </div>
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
                        <th className="px-3 py-2.5 text-right">มูลค่าสัญญา (QC)</th>
                        <th className="px-3 py-2.5 text-right">เบิกงวด (IPC)</th>
                        <th className="px-3 py-2.5 text-right">ประกันค้างคืน</th>
                        <th className="px-3 py-2.5 text-right">DED ค้างหัก</th>
                        <th className="px-3 py-2.5 text-right">น้ำมัน + ซ่อม</th>
                        <th className="px-3 py-2.5 text-right">จ่ายจริง (DBM)</th>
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
                              {row.pendingItemsCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                  ค้าง {row.pendingItemsCount}
                                </span>
                              )}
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
                                ? ` · QC รอเบิก ${row.qcReadyForIpcCount}`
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
          </>
        )}

        {/* ==================== LENS 3: FINANCE, FORECAST & TAX ==================== */}
        {activeLens === 'finance' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-600">
                  ยอดเงินคงเหลือทุกบัญชี ({financeMetrics.accountCount} บัญชี)
                </div>
                <div className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900">
                  {formatCurrency(financeMetrics.totalCash, true)}
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                  รอชนสเตทเมนต์ {financeMetrics.unreconciledCount} รายการ
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-indigo-700" />
                  <span>แผนรับ–จ่ายล่วงหน้า ({todoSummary.pendingCount} รายการ)</span>
                </div>
                <div className="mt-2 text-xl font-bold font-mono tabular-nums text-rose-700">
                  -{formatCurrency(todoSummary.pendingExpenseAmt, true)}
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between">
                  <span className="text-emerald-700 font-mono">
                    รอรับ +{formatCompactBaht(todoSummary.pendingIncomeAmt)}
                  </span>
                  <span className={todoSummary.overdueCount > 0 ? 'text-rose-700 font-semibold' : ''}>
                    เลยกำหนด {todoSummary.overdueCount}
                  </span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-600">
                  รายจ่ายดำเนินงานสะสม (GL)
                </div>
                <div className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900">
                  {formatCurrency(financeMetrics.totalOperatingExpense, true)}
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 truncate">
                  อันดับ 1:{' '}
                  {financeMetrics.expenseCategories[0]
                    ? `${financeMetrics.expenseCategories[0].category} (${financeMetrics.expenseCategories[0].percentage.toFixed(
                        0
                      )}%)`
                    : 'ยังไม่มีข้อมูล'}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5 text-slate-700" />
                  <span>สรุปภาษีหัก ณ ที่จ่าย (WHT DBM) &amp; VAT</span>
                </div>
                <div className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900">
                  {formatCurrency(taxMetrics.totalDbmWht, true)}
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between">
                  <span>ภาษีซื้อ DBM {formatCompactBaht(taxMetrics.totalInputVat)}</span>
                  <span>นำส่ง GL {formatCompactBaht(taxMetrics.glWhtPaid + taxMetrics.glVatPaid)}</span>
                </div>
              </div>
            </div>

            {/* Bank Accounts Table */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    ยอดคงเหลือรายบัญชีธนาคาร ({financeMetrics.accounts.length} บัญชี)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    คำนวณจากสมุดบัญชีรับ–จ่ายจริง (GL) พร้อมจำนวนรายการที่รอชนสเตทเมนต์
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    requestCrossSystemNavigation({ targetWorkspace: 'finance', tab: 'accounts' });
                    onOpenFinanceWorkspace();
                  }}
                  className="px-3 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  เปิดหน้าบัญชี &amp; สเตทเมนต์
                </button>
              </div>
              {financeMetrics.accounts.length === 0 ? (
                <div className="p-8 text-center text-slate-500">
                  ยังไม่มีข้อมูลบัญชีธนาคารในสมุดบัญชี (GL)
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse app-data-table">
                    <thead>
                      <tr className="border-b border-slate-200">
                        <th className="px-3.5 py-2.5">บัญชีธนาคาร / เงินสด</th>
                        <th className="px-3.5 py-2.5">บริษัท</th>
                        <th className="px-3.5 py-2.5 text-right">รายรับรวม</th>
                        <th className="px-3.5 py-2.5 text-right">รายจ่ายรวม</th>
                        <th className="px-3.5 py-2.5 text-right">คงเหลือปัจจุบัน</th>
                        <th className="px-3.5 py-2.5 text-center">รอชนสเตทเมนต์</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {financeMetrics.accounts.map((acc) => {
                        const pendingRec =
                          financeMetrics.pendingReconcileByAcc.get(acc.accountName.trim()) || 0;
                        return (
                          <tr key={`${acc.company}-${acc.accountName}`} className="hover:bg-slate-50">
                            <td className="px-3.5 py-2.5 font-medium text-slate-900">
                              {acc.accountName}
                            </td>
                            <td className="px-3.5 py-2.5 text-slate-600">{acc.company || '-'}</td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                              {formatCurrency(acc.totalIncome)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-rose-700">
                              {formatCurrency(acc.totalExpense)}
                            </td>
                            <td
                              className={`px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold ${
                                acc.calculatedBalance < 0 ? 'text-rose-700' : 'text-slate-900'
                              }`}
                            >
                              {formatCurrency(acc.calculatedBalance)}
                            </td>
                            <td className="px-3.5 py-2.5 text-center font-mono">
                              {pendingRec > 0 ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                  {pendingRec}
                                </span>
                              ) : (
                                <span className="text-emerald-700">ครบ</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Bottom 2 Columns: Upcoming Todo Plans + Expense Categories & Tax Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">
                    แผนรับ–จ่ายล่วงหน้า ({todoSummary.upcomingRows.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      requestCrossSystemNavigation({ targetWorkspace: 'finance', tab: 'todoist' });
                      onOpenFinanceWorkspace();
                    }}
                    className="text-[11px] font-semibold text-blue-700 hover:underline"
                  >
                    จัดการแผนทั้งหมด
                  </button>
                </div>
                {todoSummary.upcomingRows.length === 0 ? (
                  <div className="p-8 text-center text-slate-500">
                    ไม่มีรายการแผนรับ–จ่ายค้างดำเนินการ
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {todoSummary.upcomingRows.slice(0, 8).map((item) => (
                      <div
                        key={item.task.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                item.isOverdue
                                  ? 'bg-rose-100 text-rose-800'
                                  : item.task.type === 'income'
                                  ? 'bg-emerald-50 text-emerald-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {item.isOverdue
                                ? 'เลยกำหนด'
                                : item.task.type === 'income'
                                ? 'แผนรายรับ'
                                : 'แผนรายจ่าย'}
                            </span>
                            <span className="font-medium text-slate-900 truncate">
                              {item.task.title}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                            กำหนด {formatThaiDate(item.dueIso)}
                            {item.task.project ? ` · ${item.task.project}` : ''}
                          </div>
                        </div>
                        <span
                          className={`font-mono font-semibold tabular-nums shrink-0 ${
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
              </div>

              <div className="lg:col-span-6 space-y-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4 text-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">
                      สัดส่วนรายจ่ายดำเนินงานตามหมวดหมู่ (GL)
                    </h2>
                  </div>
                  {financeMetrics.expenseCategories.length === 0 ? (
                    <div className="py-6 text-center text-slate-500">
                      ยังไม่มีรายจ่ายดำเนินงานในระบบการเงิน
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {financeMetrics.expenseCategories.slice(0, 7).map((cat) => (
                        <div key={cat.category} className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="font-medium text-slate-800">{cat.category}</span>
                            <span className="font-mono text-slate-700">
                              {formatCurrency(cat.amount)} ({cat.percentage.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-slate-800 rounded-full"
                              style={{ width: `${Math.min(100, Math.max(2, cat.percentage))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 text-xs space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">
                      สรุปภาษีหัก ณ ที่จ่าย &amp; นำส่งสรรพากร
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        requestCrossSystemNavigation({
                          targetWorkspace: 'finance',
                          tab: 'tax_summary',
                        });
                        onOpenFinanceWorkspace();
                      }}
                      className="text-[11px] font-semibold text-blue-700 hover:underline"
                    >
                      เปิดหน้าสรุปภาษี
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">ภ.ง.ด.1 (เงินเดือน)</div>
                      <div className="font-mono font-semibold text-slate-900 mt-0.5">
                        {formatCurrency(taxMetrics.pnd1Wht)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">ภ.ง.ด.3 (บุคคล)</div>
                      <div className="font-mono font-semibold text-slate-900 mt-0.5">
                        {formatCurrency(taxMetrics.pnd3Wht)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">ภ.ง.ด.53 (นิติบุคคล)</div>
                      <div className="font-mono font-semibold text-slate-900 mt-0.5">
                        {formatCurrency(taxMetrics.pnd53Wht)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {/* ==================== LENS 4: FUEL, FLEET, PM & SPARE PARTS ==================== */}
        {activeLens === 'fleet' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-600">
                  น้ำมันคงเหลือรวม ({fuelMetrics.tankCount} ถัง)
                </div>
                <div className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900">
                  {formatNumber(fuelMetrics.totalStock)} ลิตร
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between">
                  <span>มูลค่า ~{formatCompactBaht(fuelMetrics.fuelStockValue)}</span>
                  <span
                    className={
                      fuelMetrics.criticalTanks.length > 0 ? 'text-rose-700 font-semibold' : ''
                    }
                  >
                    วิกฤต {fuelMetrics.criticalTanks.length} ถัง
                  </span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-slate-700" />
                  <span>สถานะรถ &amp; เครื่องจักร ({fuelMetrics.vehicleCount} คัน)</span>
                </div>
                <div className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900">
                  {fuelMetrics.readyVehicles + fuelMetrics.operatingVehicles} คันพร้อมใช้
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between">
                  <span>จอดซ่อม {fuelMetrics.repairVehiclesCount}</span>
                  <span>กำลังย้ายไซต์ {fuelMetrics.movingVehicles}</span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-amber-700" />
                  <span>งานซ่อมบำรุง &amp; แผน PM</span>
                </div>
                <div className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900">
                  {formatCurrency(fuelMetrics.totalRepairCost, true)}
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between">
                  <span>ใบซ่อมค้าง {fuelMetrics.openRepairs.length}</span>
                  <span
                    className={
                      fuelMetrics.overduePms.length > 0 ? 'text-rose-700 font-semibold' : ''
                    }
                  >
                    PM เลยกำหนด {fuelMetrics.overduePms.length} / ใกล้ถึง {fuelMetrics.dueSoonPms.length}
                  </span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-semibold text-slate-600">
                  คลังอะไหล่ &amp; ย้ายไซต์ค้าง
                </div>
                <div className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900">
                  {formatCurrency(fuelMetrics.sparePartsValue, true)}
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between">
                  <span>อะไหล่ต่ำกว่า Min {fuelMetrics.lowParts.length}</span>
                  <span>แจ้งย้ายค้าง {fuelMetrics.pendingRelocations.length}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Tank Levels */}
              <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-4 text-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">
                    ระดับน้ำมันคงเหลือรายถัง ({fuelMetrics.tanks.length} ถัง)
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      requestCrossSystemNavigation({ targetWorkspace: 'fuel', tab: 'receipts' });
                      onOpenFuelWorkspace();
                    }}
                    className="text-[11px] font-semibold text-blue-700 hover:underline"
                  >
                    เปิดระบบน้ำมัน
                  </button>
                </div>
                {fuelMetrics.tanks.length === 0 ? (
                  <div className="py-6 text-center text-slate-500">ยังไม่มีข้อมูลถังน้ำมัน</div>
                ) : (
                  <div className="space-y-3">
                    {fuelMetrics.tanks.map((tank) => {
                      const cur = Number(tank.ปริมาณคงเหลือปัจจุบัน || 0);
                      const cap = Math.max(1, Number(tank.ความจุสูงสุด || 1));
                      const pct = Math.max(0, Math.min(100, Math.round((cur / cap) * 100)));
                      const isCritical = cur <= Number(tank.เกณฑ์แจ้งเตือนต่ำวิกฤต || 0);
                      return (
                        <div key={tank.IDถัง} className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="font-semibold text-slate-800">
                              {tank['ชื่อคลัง/ถังเก็บ']} ({tank.ประเภทวัสดุ})
                            </span>
                            <span
                              className={`font-mono font-semibold ${
                                isCritical ? 'text-rose-700' : 'text-slate-700'
                              }`}
                            >
                              {formatNumber(cur)} / {formatNumber(cap)} {tank.หน่วยนับ} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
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

              {/* PM & Relocations */}
              <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">
                    แผนบำรุงรักษา (PM) &amp; ย้ายเครื่องจักรค้าง
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      requestCrossSystemNavigation({ targetWorkspace: 'fuel', tab: 'repair' });
                      onOpenFuelWorkspace();
                    }}
                    className="text-[11px] font-semibold text-blue-700 hover:underline"
                  >
                    จัดการงานซ่อม / PM
                  </button>
                </div>
                <div className="divide-y divide-slate-200">
                  {fuelMetrics.overduePms.length === 0 &&
                  fuelMetrics.dueSoonPms.length === 0 &&
                  fuelMetrics.pendingRelocations.length === 0 ? (
                    <div className="p-8 text-center text-slate-500">
                      ไม่มีรายการ PM เลยกำหนด/ใกล้ถึงกำหนด และไม่มีคิวย้ายเครื่องจักรค้าง
                    </div>
                  ) : (
                    <>
                      {[...fuelMetrics.overduePms, ...fuelMetrics.dueSoonPms]
                        .slice(0, 6)
                        .map((pm) => (
                          <div
                            key={pm.id}
                            className="px-4 py-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                    pm.status === 'overdue'
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-amber-100 text-amber-900'
                                  }`}
                                >
                                  {pm.status === 'overdue' ? 'PM เลยกำหนด' : 'PM ใกล้ถึง'}
                                </span>
                                <span className="font-mono font-semibold text-slate-900">
                                  {pm.vehiclePlate}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600 truncate">
                                {pm.taskName}
                              </div>
                            </div>
                            <div className="text-right font-mono text-[11px] text-slate-500 shrink-0">
                              กำหนด {pm.nextDueDate || '-'}
                            </div>
                          </div>
                        ))}
                      {fuelMetrics.pendingRelocations.slice(0, 4).map((rel) => (
                        <div
                          key={rel.id}
                          className="px-4 py-2.5 flex items-center justify-between gap-2 bg-slate-50/60"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-100 text-sky-800">
                                {rel.status}
                              </span>
                              <span className="font-mono font-semibold text-slate-900">
                                {rel.vehiclePlate}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-600 truncate">
                              {rel.fromProject} → {rel.toProject}
                            </div>
                          </div>
                          <div className="text-right font-mono text-[11px] text-slate-500 shrink-0">
                            {rel.relocationNo}
                          </div>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Open Repair Tickets Table */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  ใบแจ้งซ่อมที่กำลังดำเนินการ ({fuelMetrics.openRepairs.length} ใบ)
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    requestCrossSystemNavigation({ targetWorkspace: 'fuel', tab: 'parts' });
                    onOpenFuelWorkspace();
                  }}
                  className="text-[11px] font-semibold text-slate-700 hover:underline"
                >
                  เปิดคลังอะไหล่ ({fuelMetrics.lowParts.length} ใกล้หมด)
                </button>
              </div>
              {fuelMetrics.openRepairs.length === 0 ? (
                <div className="p-8 text-center text-slate-500">
                  ไม่มีใบแจ้งซ่อมค้างดำเนินการในขณะนี้
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse app-data-table">
                    <thead>
                      <tr className="border-b border-slate-200">
                        <th className="px-3.5 py-2.5">เลขที่ใบซ่อม</th>
                        <th className="px-3.5 py-2.5">ทะเบียนรถ</th>
                        <th className="px-3.5 py-2.5">โครงการ</th>
                        <th className="px-3.5 py-2.5">อาการ / หมวดซ่อม</th>
                        <th className="px-3.5 py-2.5">ความเร่งด่วน</th>
                        <th className="px-3.5 py-2.5">สถานะ</th>
                        <th className="px-3.5 py-2.5 text-right">งบ/ต้นทุน (บาท)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {fuelMetrics.openRepairs.map((rep) => (
                        <tr key={rep.id} className="hover:bg-slate-50">
                          <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-900">
                            {rep.ticketNo}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-slate-800">
                            {rep.vehiclePlate}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-600">{rep.project || '-'}</td>
                          <td className="px-3.5 py-2.5 text-slate-800">
                            {rep.category} · {rep.symptomDescription}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                rep.urgency.includes('ฉุกเฉิน')
                                  ? 'bg-rose-100 text-rose-800'
                                  : rep.urgency === 'ด่วน'
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {rep.urgency}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 font-medium text-slate-700">{rep.status}</td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                            {formatCurrency(Number(rep.totalCost ?? rep.estimatedCost ?? 0))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
};
