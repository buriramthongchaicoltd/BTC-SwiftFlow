import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  ClipboardList,
  Clock,
  FolderKanban,
  Fuel,
  Landmark,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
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
} from '../systems/finance/services/btcFlowWorkspaceService';
import { hydrateMasterDataFromIndexedDb } from '../systems/finance/services/masterDataService';
import type { Disbursement as FinanceDisbursement, Transaction } from '../systems/finance/types';
import {
  computeAccountBalances,
  computeMonthlyFinancials,
  matchesCompanyFilter,
} from '../systems/finance/utils/accounting';
import { parseThaiDate } from '../systems/finance/utils/csvParser';
import { getDatabase, type Database as FuelDatabase } from '../systems/fuel/services/db';
import { createEmptyWorkspaceData, procurementRepo } from '../systems/procurement/services/repository';
import type { Project, ProjectWorkspaceData } from '../systems/procurement/types/procurement';
import { isDedDocDraft, isDedDocVerified } from '../systems/procurement/utils/deductUtils';
import {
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
  severity: 'danger' | 'warn' | 'info';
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
  if (abs >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)} ล.`;
  }
  if (abs >= 1_000) {
    return `${Math.round(value / 1_000).toLocaleString('th-TH')} พัน`;
  }
  return Math.round(value).toLocaleString('th-TH');
}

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
      const [ws] = await Promise.all([
        procurementRepo.loadWorkspace().catch(() => createEmptyWorkspaceData()),
        hydrateMasterDataFromIndexedDb().catch(() => null),
      ]);
      setProcWorkspace(ws);
      setFuelDb(loadFuelSnapshot());
      setProcHandoffs(getPendingProcurementHandoffs());
      setFuelHandoffs(getPendingFuelHandoffs());

      const finData = await btcFlowWorkspace
        .loadUnifiedWorkspaceProgressive((chunk) => {
          setFinanceTxs(chunk.transactions);
          setFinanceDbms(chunk.disbursements);
        })
        .catch(() => ({ transactions: [] as Transaction[], disbursements: [] as FinanceDisbursement[] }));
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

  // Company filter options unified from central master + procurement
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

  // Scoped Procurement records
  const visibleProjects = useMemo(
    () =>
      (procWorkspace.projects || []).filter(
        (p) => !p.isArchived && matchesProjectCompany(p)
      ),
    [procWorkspace.projects, matchesProjectCompany]
  );

  const visibleProjectIdSet = useMemo(
    () => new Set(visibleProjects.map((p) => p.id)),
    [visibleProjects]
  );

  const projectById = useMemo(
    () => new Map(visibleProjects.map((p) => [p.id, p])),
    [visibleProjects]
  );

  const scopedPrs = useMemo(
    () => (procWorkspace.purchaseRequisitions || []).filter((r) => visibleProjectIdSet.has(r.projectId)),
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
  const scopedBills = useMemo(
    () => (procWorkspace.billingDocs || []).filter((b) => visibleProjectIdSet.has(b.projectId)),
    [procWorkspace.billingDocs, visibleProjectIdSet]
  );
  const scopedDeds = useMemo(
    () => (procWorkspace.deductionDocs || []).filter((d) => visibleProjectIdSet.has(d.projectId)),
    [procWorkspace.deductionDocs, visibleProjectIdSet]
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

  // Scoped Finance records
  const scopedFinanceTxs = useMemo(
    () => financeTxs.filter((t) => matchesCompanyFilter(t.company, companyFilter)),
    [financeTxs, companyFilter]
  );
  const scopedFinanceDbms = useMemo(
    () => financeDbms.filter((d) => matchesCompanyFilter(d.company, companyFilter)),
    [financeDbms, companyFilter]
  );

  const financeMetrics = useMemo(() => {
    const accounts = computeAccountBalances(scopedFinanceTxs);
    const totalCash = round2(accounts.reduce((sum, a) => sum + a.calculatedBalance, 0));
    const totalIncome = round2(accounts.reduce((sum, a) => sum + a.totalIncome, 0));
    const totalExpense = round2(accounts.reduce((sum, a) => sum + a.totalExpense, 0));
    const unreconciledCount = scopedFinanceTxs.filter(
      (t) => t.status !== 'reconciled' && t.status !== 'cleared' && !t.voidedAt
    ).length;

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

    return {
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

  // Procurement / Site Queue Counts
  const procMetrics = useMemo(() => {
    const pendingPrs = scopedPrs.filter((r) => r.status === 'PENDING_PO');
    const pendingPos = scopedPos.filter(
      (p) => getPoApprovalStatus(p) === 'PENDING_APPROVAL' || getPoApprovalStatus(p) === 'REVISION_REQUIRED'
    );
    const pendingDos = scopedDos.filter(
      (d) => getDoVerificationStatus(d) === 'PENDING_OFFICE_CHECK' || getDoVerificationStatus(d) === 'REVISION_REQUIRED'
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
    const pendingSubcontracts = scopedSubcontracts.filter(
      (s) => s.status === 'PENDING_APPROVAL' || s.status === 'REVISION_REQUIRED'
    );
    const pendingQcs = scopedInspections.filter(
      (i) => i.status === 'PENDING_APPROVAL' || i.status === 'REVISION_REQUIRED' || i.status === 'DEFECT'
    );
    const draftIpcs = scopedIpcs.filter(
      (i) => i.status === 'DRAFT' || i.status === 'REVISION_REQUIRED'
    );
    const approvedUnpaidIpcs = scopedIpcs.filter((i) => i.status === 'APPROVED');

    const totalQueueCount =
      pendingPrs.length +
      pendingPos.length +
      pendingDos.length +
      draftDeds.length +
      pendingBills.length +
      pendingSubcontracts.length +
      pendingQcs.length +
      draftIpcs.length;

    const approvedIpcPayable = round2(
      approvedUnpaidIpcs.reduce((s, i) => s + Number(i.netPayable || 0), 0)
    );
    const unsettledDedTotal = round2(
      verifiedUnsettledDeds.reduce((s, d) => {
        const extra = (d.deductionItems || []).reduce((a, x) => a + Number(x.amount || 0), 0);
        return s + Number(d.agreedTotal || 0) + extra;
      }, 0)
    );

    return {
      pendingPrs,
      pendingPos,
      pendingDos,
      draftDeds,
      verifiedUnsettledDeds,
      unsettledDedTotal,
      pendingBills,
      pendingSubcontracts,
      pendingQcs,
      draftIpcs,
      approvedUnpaidIpcs,
      approvedIpcPayable,
      totalQueueCount,
    };
  }, [
    scopedPrs,
    scopedPos,
    scopedDos,
    scopedDeds,
    scopedBills,
    scopedSubcontracts,
    scopedInspections,
    scopedIpcs,
  ]);

  // Fuel & Machinery Metrics
  const fuelMetrics = useMemo(() => {
    const tanks = fuelDb.tanks || [];
    const totalStock = round2(
      tanks.reduce((s, t) => s + Number(t.ปริมาณคงเหลือปัจจุบัน || 0), 0)
    );
    const totalCapacity = round2(tanks.reduce((s, t) => s + Number(t.ความจุสูงสุด || 0), 0));
    const stockPct = totalCapacity > 0 ? Math.round((totalStock / totalCapacity) * 100) : 0;
    const criticalTanks = tanks.filter(
      (t) => Number(t.ปริมาณคงเหลือปัจจุบัน || 0) <= Number(t.เกณฑ์แจ้งเตือนต่ำวิกฤต || 0)
    );

    const pendingReceipts = (fuelDb.receipts || []).filter((r) => r.สถานะ === 'รอตรวจสอบ');
    const pendingDisbs = (fuelDb.disbursements || []).filter((d) => d.สถานะ === 'รอตรวจสอบ');
    const openRepairs = (fuelDb.repairTickets || []).filter(
      (r) => r.status !== 'เสร็จสิ้น' && r.status !== 'ยกเลิก'
    );
    const repairVehiclesCount = (fuelDb.vehicles || []).filter(
      (v) => v.status === 'กำลังซ่อมแซม'
    ).length;
    const lowParts = (fuelDb.spareParts || []).filter(
      (p) => Number(p.currentStock || 0) <= Number(p.minStock || 0)
    );

    return {
      tankCount: tanks.length,
      totalStock,
      totalCapacity,
      stockPct,
      criticalTanks,
      vehicleCount: (fuelDb.vehicles || []).length,
      repairVehiclesCount,
      pendingReceipts,
      pendingDisbs,
      openRepairs,
      lowParts,
      totalFuelPendingCount:
        pendingReceipts.length + pendingDisbs.length + openRepairs.length,
    };
  }, [fuelDb]);

  // Chart 1: Monthly Finance Cashflow (last 6 months)
  const monthlyCashflowData = useMemo(() => {
    const trends = computeMonthlyFinancials(scopedFinanceTxs);
    return trends.slice(-6).map((m) => ({
      name: m.displayMonth,
      รายรับ: round2(m.income),
      รายจ่าย: round2(m.expense),
    }));
  }, [scopedFinanceTxs]);

  // Project Health Rows across all 3 systems
  const projectHealthRows = useMemo(() => {
    const targetProjects = visibleProjects.filter((p) =>
      projectStatusFilter === 'ACTIVE' ? p.status === 'กำลังดำเนินงาน' : true
    );

    return targetProjects.map((project) => {
      const pid = project.id;
      const pCodeKey = normalizeTextKey(project.code);
      const pNameKey = normalizeTextKey(project.name);

      const pPos = (procWorkspace.purchaseOrders || []).filter((po) => po.projectId === pid);
      const pDos = (procWorkspace.deliveryOrders || []).filter((d) => d.projectId === pid);
      const pIpcs = (procWorkspace.ipcDocs || []).filter((i) => i.projectId === pid);
      const pDeds = (procWorkspace.deductionDocs || []).filter((d) => d.projectId === pid);
      const pPrs = (procWorkspace.purchaseRequisitions || []).filter((r) => r.projectId === pid);
      const pBills = (procWorkspace.billingDocs || []).filter((b) => b.projectId === pid);
      const pQcs = (procWorkspace.siteInspections || []).filter((i) => i.projectId === pid);

      const receivedExclVat = round2(pDos.reduce((s, d) => s + getDoTotalExclVat(d), 0));
      const ipcApprovedOrPaid = round2(
        pIpcs
          .filter((i) => i.status === 'APPROVED' || i.status === 'PAID')
          .reduce((s, i) => s + Number(i.workTotal || 0), 0)
      );
      const ipcPaidNet = round2(
        pIpcs
          .filter((i) => i.status === 'PAID')
          .reduce((s, i) => s + Number(i.netPayable || 0), 0)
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
        pQcs.filter((q) => q.status === 'PENDING_APPROVAL' || q.status === 'DEFECT' || q.status === 'REVISION_REQUIRED').length +
        pIpcs.filter((i) => i.status === 'DRAFT' || i.status === 'REVISION_REQUIRED').length +
        pBills.filter((b) => b.status !== 'ตรวจครบแล้ว' && b.status !== 'จ่ายแล้ว').length;

      return {
        project,
        poCount: pPos.length,
        receivedExclVat,
        ipcApprovedOrPaid,
        ipcPaidNet,
        unsettledDed,
        fuelUsedAmt,
        financePaidAmt,
        pendingItemsCount,
      };
    });
  }, [
    visibleProjects,
    projectStatusFilter,
    procWorkspace,
    fuelDb.disbursements,
    scopedFinanceDbms,
  ]);

  // Chart 2: Project Spending vs Budget Comparison (top 6 active projects)
  const projectComparisonChartData = useMemo(() => {
    return projectHealthRows.slice(0, 6).map((row) => ({
      name: row.project.code || row.project.name.slice(0, 14),
      รับของแล้ว: row.receivedExclVat,
      เบิกงวดIPC: row.ipcApprovedOrPaid,
      น้ำมันที่ใช้: row.fuelUsedAmt,
    }));
  }, [projectHealthRows]);

  // Cross-System Action Queue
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
        severity: 'danger',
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
        severity: 'danger',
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
        severity: financeMetrics.pendingReviewCount > 0 ? 'warn' : 'info',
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
        severity: 'warn',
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

    if (procMetrics.draftIpcs.length > 0) {
      const firstIpc = procMetrics.draftIpcs[0];
      rows.push({
        id: 'act-proc-ipc',
        systemLabel: 'เบิกงวด IPC',
        systemCls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        title: `ใบเบิกงวด (IPC) แบบร่าง/รอตรวจสอบ (${procMetrics.draftIpcs.length} งวด)`,
        subtitle: procMetrics.draftIpcs
          .slice(0, 3)
          .map((i) => `${i.docNo} (${i.contractor})`)
          .join(' · '),
        amount: round2(procMetrics.draftIpcs.reduce((s, i) => s + Number(i.netPayable || 0), 0)),
        severity: 'warn',
        onClick: () => {
          requestCrossSystemNavigation({
            targetWorkspace: 'procurement',
            projectId: firstIpc.projectId,
            section: 'ipc_payments',
            docId: firstIpc.id,
          });
          onOpenProcurementWorkspace(firstIpc.projectId);
        },
      });
    }

    if (procMetrics.pendingPos.length > 0 || procMetrics.pendingPrs.length > 0) {
      const targetProjId = procMetrics.pendingPos[0]?.projectId || procMetrics.pendingPrs[0]?.projectId;
      rows.push({
        id: 'act-proc-po-pr',
        systemLabel: 'จัดซื้อ PR / PO',
        systemCls: 'bg-slate-100 text-slate-800 border-slate-300',
        title: `คิวจัดซื้อรออนุมัติ: PR (${procMetrics.pendingPrs.length}) · PO (${procMetrics.pendingPos.length})`,
        subtitle: 'กดเพื่อเข้าตรวจเอกสารจัดซื้อและออกใบสั่งซื้อ',
        severity: 'info',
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
        severity: 'info',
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
        title: `รับน้ำมันรอตรวจ (${fuelMetrics.pendingReceipts.length}) · เบิก (${fuelMetrics.pendingDisbs.length}) · ซ่อมค้าง (${fuelMetrics.openRepairs.length})`,
        subtitle: 'กดเพื่อเข้าตรวจสอบและอนุมัติฝั่งน้ำมันและซ่อมบำรุง',
        severity: fuelMetrics.openRepairs.length > 0 ? 'warn' : 'info',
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

    return rows;
  }, [
    scopedProcHandoffs,
    scopedFuelHandoffs,
    financeMetrics,
    procMetrics,
    fuelMetrics,
    onOpenFinanceWorkspace,
    onOpenProcurementWorkspace,
    onOpenFuelWorkspace,
  ]);

  // Risk & Alert Radar
  const riskRows = useMemo<RiskAlertRow[]>(() => {
    const risks: RiskAlertRow[] = [];

    // 1. Overdue / Due-soon DBMs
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

    // 2. Verified DEDs unsettled in IPC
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

    // 3. Price variance after DED & stone weight short
    const dedVarCount =
      scopedDos.filter((d) => d.deductDocNo && getDoDeductVariance(d).hasVariance).length +
      (procWorkspace.materialIssues || []).filter(
        (m) => visibleProjectIdSet.has(m.projectId) && m.deductDocNo && getMaterialIssueDeductVariance(m).hasVariance
      ).length;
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

    // 4. Critical fuel tanks & low spare parts
    if (fuelMetrics.criticalTanks.length > 0) {
      risks.push({
        id: 'risk-fuel-tank',
        tag: 'น้ำมันต่ำกว่าเกณฑ์',
        tagCls: 'bg-rose-100 text-rose-800 border-rose-200',
        title: `ถังน้ำมันต่ำกว่าเกณฑ์แจ้งเตือน ${fuelMetrics.criticalTanks.length} ถัง`,
        detail: fuelMetrics.criticalTanks
          .slice(0, 2)
          .map((t) => `${t['ชื่อคลัง/ถังเก็บ']} (${formatNumber(t.ปริมาณคงเหลือปัจจุบัน)} ${t.หน่วยนับ})`)
          .join(' · '),
        onClick: () => {
          requestCrossSystemNavigation({ targetWorkspace: 'fuel', tab: 'receipts' });
          onOpenFuelWorkspace();
        },
      });
    }

    if (fuelMetrics.lowParts.length > 0) {
      risks.push({
        id: 'risk-low-parts',
        tag: 'อะไหล่ใกล้หมด',
        tagCls: 'bg-amber-100 text-amber-900 border-amber-200',
        title: `อะไหล่คงเหลือต่ำกว่า Min Stock (${fuelMetrics.lowParts.length} รายการ)`,
        detail: fuelMetrics.lowParts
          .slice(0, 2)
          .map((p) => `${p.name} (เหลือ ${p.currentStock} ${p.unit})`)
          .join(' · '),
        onClick: () => {
          requestCrossSystemNavigation({ targetWorkspace: 'fuel', tab: 'parts' });
          onOpenFuelWorkspace();
        },
      });
    }

    return risks;
  }, [
    scopedFinanceDbms,
    todayIso,
    procMetrics,
    scopedDos,
    procWorkspace.materialIssues,
    visibleProjectIdSet,
    fuelMetrics,
    onOpenFinanceWorkspace,
    onOpenProcurementWorkspace,
    onOpenProjectWorkspace,
    onOpenFuelWorkspace,
  ]);

  const totalPendingObligation = round2(
    financeMetrics.pendingPayableTotal +
      totalPendingHandoffsAmount +
      procMetrics.approvedIpcPayable
  );

  return (
    <section className="h-full overflow-y-auto bg-slate-50 px-4 py-5 sm:px-6 pb-20 sm:pb-8">
      <div className="mx-auto max-w-[1440px] space-y-5">
        {/* Top Command Header */}
        <header className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-slate-900 text-white text-[11px] font-semibold">
                <TrendingUp className="w-3 h-3 text-orange-400" />
                <span>EXECUTIVE OVERVIEW</span>
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                วันที่ {formatThaiDate(todayIso)}
                {lastUpdatedLabel ? ` · อัปเดต ${lastUpdatedLabel}` : ''}
              </span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              แดชบอร์ดภาพรวมทั้งระบบ — BTC SwiftFlow
            </h1>
            <p className="text-xs text-slate-500">
              รวมสถานะโครงการ จัดซื้อ-วางบิล-IPC คลังน้ำมัน/เครื่องจักร และการเงินบัญชีไว้ในหน้าเดียว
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
        </header>

        {/* Row 1: 4 Executive KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {/* Card 1: Finance Cash Position */}
          <button
            type="button"
            onClick={onOpenFinanceWorkspace}
            className="text-left bg-white border border-slate-200 hover:border-slate-400 rounded-xl p-4 transition-colors group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                <Wallet className="w-4 h-4 text-emerald-700" />
                <span>เงินสดและบัญชีคงเหลือ (GL)</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 transition-colors" />
            </div>
            <div className="mt-2.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatCurrency(financeMetrics.totalCash, true)}
            </div>
            <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                รับ <strong className="font-mono text-emerald-700">{formatCompactBaht(financeMetrics.totalIncome)}</strong> · จ่าย{' '}
                <strong className="font-mono text-rose-700">{formatCompactBaht(financeMetrics.totalExpense)}</strong>
              </span>
              <span className="font-mono">
                {financeMetrics.accountCount} บัญชี · รอชน {financeMetrics.unreconciledCount}
              </span>
            </div>
          </button>

          {/* Card 2: Pending Payables & Handoffs */}
          <button
            type="button"
            onClick={() => {
              requestCrossSystemNavigation({ targetWorkspace: 'finance', tab: 'pending_approvals' });
              onOpenFinanceWorkspace();
            }}
            className="text-left bg-white border border-slate-200 hover:border-slate-400 rounded-xl p-4 transition-colors group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                <Landmark className="w-4 h-4 text-orange-600" />
                <span>ภาระรอจ่าย &amp; คิวส่งเข้าการเงิน</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 transition-colors" />
            </div>
            <div className="mt-2.5 text-2xl font-bold font-mono tabular-nums text-orange-700">
              {formatCurrency(totalPendingObligation, true)}
            </div>
            <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                DBM ค้าง <strong className="font-mono text-slate-800">{financeMetrics.pendingReviewCount + financeMetrics.approvedWaitingCount}</strong>
              </span>
              <span>
                รอสร้าง DBM <strong className="font-mono text-amber-700">{scopedProcHandoffs.length + scopedFuelHandoffs.length}</strong> · IPC รอจ่าย{' '}
                <strong className="font-mono text-slate-800">{procMetrics.approvedUnpaidIpcs.length}</strong>
              </span>
            </div>
          </button>

          {/* Card 3: Procurement & Project Workflow Queue */}
          <button
            type="button"
            onClick={() => onOpenProcurementWorkspace(visibleProjects[0]?.id)}
            className="text-left bg-white border border-slate-200 hover:border-slate-400 rounded-xl p-4 transition-colors group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                <ClipboardList className="w-4 h-4 text-blue-700" />
                <span>เอกสารค้างตรวจ · จัดซื้อ &amp; โครงการ</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 transition-colors" />
            </div>
            <div className="mt-2.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {procMetrics.totalQueueCount.toLocaleString('th-TH')}{' '}
              <span className="text-sm font-sans font-medium text-slate-500">รายการ</span>
            </div>
            <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                PO/PR <strong className="font-mono text-slate-800">{procMetrics.pendingPos.length + procMetrics.pendingPrs.length}</strong> · วางบิล/RR{' '}
                <strong className="font-mono text-slate-800">{procMetrics.pendingBills.length}</strong>
              </span>
              <span>
                DED ร่าง <strong className="font-mono text-violet-700">{procMetrics.draftDeds.length}</strong> · IPC/QC{' '}
                <strong className="font-mono text-slate-800">{procMetrics.draftIpcs.length + procMetrics.pendingQcs.length}</strong>
              </span>
            </div>
          </button>

          {/* Card 4: Fuel & Machinery */}
          <button
            type="button"
            onClick={onOpenFuelWorkspace}
            className="text-left bg-white border border-slate-200 hover:border-slate-400 rounded-xl p-4 transition-colors group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                <Fuel className="w-4 h-4 text-amber-700" />
                <span>คลังน้ำมัน &amp; เครื่องจักร</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 transition-colors" />
            </div>
            <div className="mt-2.5 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {formatNumber(fuelMetrics.totalStock)}
              </span>
              <span className="text-xs text-slate-500">
                ลิตร ({fuelMetrics.stockPct}% ความจุ {fuelMetrics.tankCount} ถัง)
              </span>
            </div>
            <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                รถ/เครื่องจักร <strong className="font-mono text-slate-800">{fuelMetrics.vehicleCount}</strong> คัน (ซ่อม{' '}
                <strong className="font-mono text-amber-700">{fuelMetrics.repairVehiclesCount}</strong>)
              </span>
              <span>
                งานซ่อมค้าง <strong className="font-mono text-slate-800">{fuelMetrics.openRepairs.length}</strong> · ถังวิกฤต{' '}
                <strong className={`font-mono ${fuelMetrics.criticalTanks.length > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {fuelMetrics.criticalTanks.length}
                </strong>
              </span>
            </div>
          </button>
        </div>

        {/* Row 2: Analytics Charts */}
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
                  <BarChart data={monthlyCashflowData} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#475569' }}
                      tickFormatter={(v: number) => formatCompactBaht(v)}
                      width={58}
                    />
                    <Tooltip
                      formatter={(val: number) => formatCurrency(val, true)}
                      contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#E2E8F0' }}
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
                  ต้นทุนรับของ (DO) vs เบิกงวด (IPC) &amp; น้ำมัน แยกโครงการ
                </h2>
                <p className="text-[11px] text-slate-500">
                  เทียบยอดรับวัสดุ, ยอดเบิกค่างวดผู้รับเหมา และยอดเบิกใช้น้ำมันตามโครงการ
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenProjectWorkspace()}
                className="text-[11px] font-semibold text-slate-700 hover:text-slate-900 underline"
              >
                ดูโครงการทั้งหมด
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
                      contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#E2E8F0' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="รับของแล้ว" fill="#334155" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="เบิกงวดIPC" fill="#0284C7" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="น้ำมันที่ใช้" fill="#D97706" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        {/* Row 3: Unified Action Queue + Risk Radar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Cross-System Action Queue */}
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

          {/* Right: Risk & Alert Radar */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  เรดาร์แจ้งเตือนความเสี่ยง ({riskRows.length})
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

            {/* Quick Subsystem Shortcuts */}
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
                onClick={onOpenFuelWorkspace}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg"
              >
                <Wrench className="w-3.5 h-3.5 text-amber-700" />
                <span>น้ำมัน &amp; ซ่อม</span>
              </button>
            </div>
          </div>
        </div>

        {/* Row 4: Cross-System Project Health Matrix */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                ตารางติดตามสถานะทุกโครงการข้ามระบบ ({projectHealthRows.length} โครงการ)
              </h2>
              <p className="text-[11px] text-slate-500">
                สรุปงบประมาณ · รับของ (DO) · เบิกงวด (IPC) · ค้างหัก (DED) · น้ำมันที่ใช้ · จ่ายจริง (DBM)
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
                    <th className="px-3.5 py-2.5">โครงการ</th>
                    <th className="px-3.5 py-2.5 text-right">งบประมาณ</th>
                    <th className="px-3.5 py-2.5 text-right">รับวัสดุ (DO)</th>
                    <th className="px-3.5 py-2.5 text-right">เบิกงวด (IPC)</th>
                    <th className="px-3.5 py-2.5 text-right">DED รอตัดงวด</th>
                    <th className="px-3.5 py-2.5 text-right">เบิกน้ำมัน</th>
                    <th className="px-3.5 py-2.5 text-right">จ่ายแล้ว (DBM)</th>
                    <th className="px-3.5 py-2.5 text-center">งานค้าง</th>
                    <th className="px-3.5 py-2.5 text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {projectHealthRows.map((row) => (
                    <tr key={row.project.id} className="hover:bg-slate-50">
                      <td className="px-3.5 py-2.5">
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
                        {row.project.companyName && (
                          <div className="text-[10px] text-slate-400">
                            {row.project.companyName}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(row.project.budgetTotal || 0)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-900">
                        <div>{formatCurrency(row.receivedExclVat)}</div>
                        <div className="text-[10px] text-slate-400">{row.poCount} PO</div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-sky-800 font-semibold">
                        {formatCurrency(row.ipcApprovedOrPaid)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                        {row.unsettledDed > 0 ? (
                          <span className="text-violet-700 font-semibold">
                            -{formatCurrency(row.unsettledDed)}
                          </span>
                        ) : (
                          <span className="text-slate-400">0.00</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-amber-800">
                        {formatCurrency(row.fuelUsedAmt)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-emerald-800 font-semibold">
                        {formatCurrency(row.financePaidAmt)}
                      </td>
                      <td className="px-3.5 py-2.5 text-center font-mono">
                        {row.pendingItemsCount > 0 ? (
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                            {row.pendingItemsCount}
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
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
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md"
                        >
                          <span>เปิดโครงการ</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
