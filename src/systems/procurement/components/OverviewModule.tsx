import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  ShieldCheck,
} from 'lucide-react';
import {
  BillingAuditDoc,
  BoqItem,
  ContractorDeductionDoc,
  DeliveryOrder,
  IpcPaymentDoc,
  MaterialIssueRecord,
  MonthlyExpenseEntry,
  NavigationSection,
  Project,
  PurchaseOrder,
  PurchaseRequisition,
  RetentionLedgerEntry,
  SiteInspectionEntry,
  SubcontractEntry,
  UserRole,
} from '../types/procurement';
import type { TrackSubTab } from './DeliveryOrderModule';
import { DailyStandupPanel } from './DailyStandupPanel';
import { MigrationTemplatesModal } from './MigrationTemplatesModal';
import { DocRefBadge } from '../contexts/DocAttachmentContext';
import { getRetentionRemaining } from '../utils/ipcCalculations';
import {
  ActionCenterItem,
  DailyStandupSummary,
  buildProjectDailyStandup,
} from '../utils/actionCenterUtils';
import {
  computeBoqStats,
  computePlantStoneStock,
  computePoStats,
  computeSiteYardBalances,
  formatCurrency,
  formatNumber,
  formatThaiDate,
  getDoDeductVariance,
  getDoFreightTotal,
  getDoTotalExclVat,
  getDoVerificationStatus,
  getMaterialIssueDeductVariance,
  getPoApprovalStatus,
  getPoRevisionTargetRole,
  getSubcontractRevisionTargetRole,
  getTodayIso,
  isPoPendingOfficeReview,
  isStoneWeightShortAlert,
  isSubcontractPendingOfficeReview,
  round2,
} from '../utils/formatters';

interface OverviewModuleProps {
  project: Project;
  role: UserRole;
  boqItems: BoqItem[];
  purchaseOrders: PurchaseOrder[];
  purchaseRequisitions?: PurchaseRequisition[];
  deliveryOrders: DeliveryOrder[];
  billingDocs: BillingAuditDoc[];
  materialIssues?: MaterialIssueRecord[];
  deductionDocs?: ContractorDeductionDoc[];
  manualExpenses?: MonthlyExpenseEntry[];
  subcontracts?: SubcontractEntry[];
  siteInspections?: SiteInspectionEntry[];
  ipcDocs?: IpcPaymentDoc[];
  retentionEntries?: RetentionLedgerEntry[];
  standupDigest?: DailyStandupSummary;
  onNavigate: (section: NavigationSection, subTab?: TrackSubTab) => void;
  onSelectActionItem?: (item: ActionCenterItem) => void;
}

interface ActionAlertItem {
  id: string;
  severity: 'danger' | 'warn' | 'info';
  tagLabel?: string;
  tagCls?: string;
  title: string;
  detail: string;
  countText: string;
  actionLabel: string;
  section: NavigationSection;
  subTab?: TrackSubTab;
}

export const OverviewModule: React.FC<OverviewModuleProps> = ({
  project,
  role,
  boqItems,
  purchaseOrders,
  purchaseRequisitions = [],
  deliveryOrders,
  billingDocs,
  materialIssues = [],
  deductionDocs = [],
  manualExpenses = [],
  subcontracts = [],
  siteInspections = [],
  ipcDocs = [],
  retentionEntries = [],
  standupDigest,
  onNavigate,
  onSelectActionItem,
}) => {
  const showFinancials = role !== 'site';
  const [showMigrationTemplates, setShowMigrationTemplates] = useState(false);
  const todayIso = getTodayIso();

  const resolvedStandupDigest = useMemo(
    () =>
      standupDigest ||
      buildProjectDailyStandup({
        role,
        purchaseRequisitions,
        purchaseOrders,
        deliveryOrders,
        materialIssues,
        deductionDocs,
        billingDocs,
        siteInspections,
        subcontracts,
        ipcDocs,
        manualExpenses,
        boqItems,
        partners: [],
      }),
    [
      standupDigest,
      role,
      purchaseRequisitions,
      purchaseOrders,
      deliveryOrders,
      materialIssues,
      deductionDocs,
      billingDocs,
      siteInspections,
      subcontracts,
      ipcDocs,
      manualExpenses,
      boqItems,
    ]
  );

  const handleOpenStandupItem = (item: ActionCenterItem) => {
    if (onSelectActionItem) {
      onSelectActionItem(item);
      return;
    }
    onNavigate(item.section, item.subTab);
  };

  const metrics = useMemo(() => {
    const totalMaterialExclVat = round2(
      deliveryOrders.reduce((sum, d) => sum + getDoTotalExclVat(d), 0)
    );
    const totalFreightExclVat = round2(
      deliveryOrders.reduce((sum, d) => sum + getDoFreightTotal(d, false), 0)
    );
    const totalManualExpensesExclVat = round2(
      manualExpenses.reduce((sum, e) => sum + Number(e.amountExclVat || 0), 0)
    );
    // Approved / Paid IPCs only (exclude DRAFT & 1.2 retention claims to prevent double counting;
    // subtract excl-VAT portion of DED material deductions because DOs are already in totalMaterialExclVat)
    const activeIpcs = ipcDocs.filter(
      (d) => d.status === 'APPROVED' || d.status === 'PAID'
    );
    const totalIpcGrossWorkExclVat = round2(
      activeIpcs.reduce((sum, d) => sum + Number(d.workExclVat || 0), 0)
    );
    const totalIpcSettledDedExclVat = round2(
      activeIpcs.reduce(
        (sum, d) => sum + round2((Number(d.deductMaterialTotal || 0) * 100) / 107),
        0
      )
    );
    const totalSubcontractNetExclVat = Math.max(
      0,
      round2(totalIpcGrossWorkExclVat - totalIpcSettledDedExclVat)
    );
    const totalCommittedExclVat = round2(
      totalMaterialExclVat +
        totalFreightExclVat +
        totalManualExpensesExclVat +
        totalSubcontractNetExclVat
    );
    const budgetUsedPct =
      project.budgetTotal > 0
        ? round2((totalCommittedExclVat / project.budgetTotal) * 100)
        : 0;

    // Billing, Expense & IPC Payment health
    const paidBills = billingDocs.filter((b) => b.status === 'จ่ายแล้ว');
    const unpaidBills = billingDocs.filter((b) => b.status !== 'จ่ายแล้ว');
    const paidBillsNet = round2(paidBills.reduce((s, b) => s + Number(b.totalNet || 0), 0));
    const unpaidBillsNet = round2(unpaidBills.reduce((s, b) => s + Number(b.totalNet || 0), 0));

    const paidExpensesNet = round2(
      manualExpenses
        .filter((e) => e.paymentStatus === 'จ่ายแล้ว')
        .reduce((s, e) => s + Number(e.payableNet || 0), 0)
    );
    const unpaidExpenses = manualExpenses.filter((e) => e.paymentStatus === 'ค้างจ่าย');
    const unpaidExpensesNet = round2(
      unpaidExpenses.reduce((s, e) => s + Number(e.payableNet || 0), 0)
    );

    const paidIpcs = ipcDocs.filter((d) => d.status === 'PAID');
    const unpaidIpcs = ipcDocs.filter((d) => d.status === 'APPROVED');
    const paidIpcsNet = round2(
      paidIpcs.reduce((s, d) => s + Number(d.netPayable || 0), 0)
    );
    const unpaidIpcsNet = round2(
      unpaidIpcs.reduce((s, d) => s + Number(d.netPayable || 0), 0)
    );

    const totalPaidNet = round2(paidBillsNet + paidExpensesNet + paidIpcsNet);
    const totalUnpaidNet = round2(unpaidBillsNet + unpaidExpensesNet + unpaidIpcsNet);

    const revisionBillsCount = billingDocs.filter((b) => b.status === 'แจ้งแก้ไข').length;
    const awaitingRrCount = billingDocs.filter(
      (b) => (b.status === 'แบบร่าง' || b.status === 'ตรวจครบแล้ว') && !(b.rrNo || '').trim()
    ).length;
    const awaitingAuditCount = billingDocs.filter((b) => b.status === 'รอตรวจ (มี RR)').length;
    const readyToPayCount = billingDocs.filter(
      (b) => b.status === 'ตรวจครบแล้ว' && Boolean((b.rrNo || '').trim())
    ).length;

    const overdueBillsCount = unpaidBills.filter((b) => {
      const target = b.scheduledPayDate || b.dueDate;
      return Boolean(target && target < todayIso);
    }).length;
    const overdueExpensesCount = unpaidExpenses.filter((e) => {
      const target = e.scheduledPayDate || e.dueDate || e.expenseDate;
      return Boolean(target && target < todayIso);
    }).length;
    const overdueIpcsCount = unpaidIpcs.filter((d) => {
      const target = d.scheduledPayDate || d.dueDate;
      return Boolean(target && target < todayIso);
    }).length;

    // Billing queues from DO
    const pendingBillingCount = deliveryOrders.filter((d) => !d.billingDocNo).length;
    const pendingFreightCount = deliveryOrders.filter(
      (d) =>
        d.materialTrack === 'stone' &&
        !d.stoneInfo?.freightBillingDocNo &&
        d.stoneInfo?.transportMode !== 'SELF_HAUL' &&
        d.stoneInfo?.freightWeightBasis !== 'INCLUDED_IN_MATERIAL'
    ).length;

    // Contractor Deductions
    const totalDeductedInclVat = round2(
      deductionDocs.reduce((s, d) => s + Number(d.agreedTotal || 0), 0)
    );
    const pendingDoDeductList = deliveryOrders.filter((d) => {
      if (d.deductDocNo) return false;
      if (d.allocationMode === 'CENTRAL_STORE' || d.allocationMode === 'MULTI') return false;
      if (d.materialTrack === 'stone' && d.stoneInfo?.destination === 'PLANT_A') return false;
      return Boolean(d.contractor);
    });
    const pendingIssueDeductList = materialIssues.filter((iss) => !iss.deductDocNo);
    const pendingDeductCount = pendingDoDeductList.length + pendingIssueDeductList.length;
    const pendingDeductContractorCount = new Set(
      [
        ...pendingDoDeductList.map((d) => d.contractor.trim()),
        ...pendingIssueDeductList.map((i) => i.contractor.trim()),
      ].filter(Boolean)
    ).size;

    const deductVarianceCount =
      deliveryOrders.filter((d) => d.deductDocNo && getDoDeductVariance(d).hasVariance).length +
      materialIssues.filter((m) => m.deductDocNo && getMaterialIssueDeductVariance(m).hasVariance)
        .length;

    // BOQ
    let overBoqCount = 0;
    let nearBoqCount = 0;
    boqItems.forEach((b) => {
      const st = computeBoqStats(b, deliveryOrders).status;
      if (st === 'เกิน BOQ') overBoqCount += 1;
      else if (st === 'ใกล้เต็มงบ') nearBoqCount += 1;
    });

    // PO Health & Prioritized list
    const enrichedPos = purchaseOrders.map((po) => ({
      po,
      stats: computePoStats(po, deliveryOrders, billingDocs),
    }));
    const openPoCount = enrichedPos.filter(
      ({ stats }) => stats.status === 'ขาด' || stats.status === 'รอรับเข้า'
    ).length;
    const issuePoCount = enrichedPos.filter(
      ({ stats }) =>
        stats.status === 'เกิน' ||
        stats.hasLineMismatch ||
        (showFinancials && stats.hasPriceVariance)
    ).length;

    const poPriority = (entry: (typeof enrichedPos)[number]): number => {
      const { stats } = entry;
      if (
        stats.status === 'เกิน' ||
        stats.hasLineMismatch ||
        (showFinancials && stats.hasPriceVariance)
      ) {
        return 0;
      }
      if (stats.status === 'ขาด') return 1;
      if (stats.status === 'รอรับเข้า') return 2;
      if (stats.status === 'ครบ') return 3;
      return 4;
    };
    const prioritizedPos = [...enrichedPos].sort((a, b) => {
      const pa = poPriority(a);
      const pb = poPriority(b);
      if (pa !== pb) return pa - pb;
      return b.po.orderDate.localeCompare(a.po.orderDate);
    });

    // Stone weight short & unlinked DOs
    const stoneShortCount = deliveryOrders.filter((d) => isStoneWeightShortAlert(d)).length;
    const unlinkedPoDoCount = deliveryOrders.filter(
      (d) =>
        !d.poId &&
        (!d.orderNo || !purchaseOrders.some((p) => p.id === d.poId || p.orderNo === d.orderNo))
    ).length;

    // Site stock summaries
    const siteYardRemaining = computeSiteYardBalances(deliveryOrders, materialIssues).filter(
      (r) => r.remainingQty > 0.001
    );
    const plantStoneStock = computePlantStoneStock(deliveryOrders);

    // Role workflow queues (PO / DO / DED / QC / IPC)
    const pendingPoOfficeReviewCount = purchaseOrders.filter((p) =>
      isPoPendingOfficeReview(p)
    ).length;
    const pendingPoApprovalCount = purchaseOrders.filter(
      (p) => getPoApprovalStatus(p) === 'PENDING_APPROVAL'
    ).length;
    const revisionPoForSiteCount = purchaseOrders.filter(
      (p) =>
        getPoApprovalStatus(p) === 'REVISION_REQUIRED' &&
        getPoRevisionTargetRole(p) === 'site'
    ).length;
    const revisionPoCount = purchaseOrders.filter(
      (p) =>
        getPoApprovalStatus(p) === 'REVISION_REQUIRED' &&
        getPoRevisionTargetRole(p) === 'office'
    ).length;
    const pendingDoVerifyCount = deliveryOrders.filter(
      (d) => getDoVerificationStatus(d) === 'PENDING_OFFICE_CHECK'
    ).length;
    const revisionDoCount = deliveryOrders.filter(
      (d) => getDoVerificationStatus(d) === 'REVISION_REQUIRED'
    ).length;
    const pendingDedVerifyCount = deductionDocs.filter(
      (d) => d.status === 'DRAFT_SITE'
    ).length;
    const revisionDedCount = deductionDocs.filter(
      (d) => d.status === 'REVISION_REQUIRED'
    ).length;

    // Site QC Inspections, Subcontract Progress & Retentions
    const pendingInspectionCount = siteInspections.filter(
      (i) => i.status === 'PENDING_APPROVAL'
    ).length;
    const pendingInspectionOfficeReviewCount = siteInspections.filter(
      (i) => i.status === 'PENDING_APPROVAL' && !i.officeReviewedBy
    ).length;
    const defectInspectionCount = siteInspections.filter(
      (i) => i.status === 'DEFECT'
    ).length;
    const revisionInspectionCount = siteInspections.filter(
      (i) => i.status === 'REVISION_REQUIRED'
    ).length;
    const attachmentRequestInspectionCount = siteInspections.filter((i) =>
      Boolean(i.attachmentRequestNote)
    ).length;
    const linkedInspIdSet = new Set<string>();
    ipcDocs.forEach((ipc) => ipc.inspectionIds.forEach((id) => linkedInspIdSet.add(id)));
    const approvedInspectionWaitingIpcCount = siteInspections.filter(
      (i) => i.status === 'APPROVED' && !linkedInspIdSet.has(i.id)
    ).length;
    const draftIpcCount = ipcDocs.filter((d) => d.status === 'DRAFT').length;
    const revisionIpcCount = ipcDocs.filter((d) => d.status === 'REVISION_REQUIRED').length;

    const totalHeldRetention = round2(
      retentionEntries.reduce((sum, r) => sum + getRetentionRemaining(r), 0)
    );
    const heldRetentionCount = retentionEntries.filter(
      (r) => getRetentionRemaining(r) > 0.01
    ).length;

    const subcontractRows = subcontracts.map((contract) => {
      const totalQty = contract.lines.reduce((s, l) => s + Number(l.contractQty || 0), 0);
      const rawContractTotal = round2(
        contract.lines.reduce(
          (s, l) => s + Number(l.contractQty || 0) * Number(l.unitPrice || 0),
          0
        )
      );
      const contractValueExclVat =
        contract.vatMode === 'INCL_VAT'
          ? round2((rawContractTotal * 100) / 107)
          : rawContractTotal;

      const contractInsps = siteInspections.filter((i) => i.subcontractId === contract.id);
      const defectCount = contractInsps.filter((i) => i.status === 'DEFECT').length;
      const pendingQcCount = contractInsps.filter(
        (i) => i.status === 'PENDING_APPROVAL'
      ).length;
      const pendingCloseInspCount = contractInsps.filter(
        (i) =>
          i.status === 'DRAFT' ||
          i.status === 'PENDING_APPROVAL' ||
          i.status === 'REVISION_REQUIRED' ||
          i.status === 'APPROVED'
      ).length;

      let acceptedQtySum = 0;
      contractInsps.forEach((insp) => {
        if (insp.status === 'DEFECT' || insp.status === 'DRAFT') return;
        insp.lines.forEach((l) => {
          acceptedQtySum += Number(l.acceptedQty || 0);
        });
      });
      const progressPct =
        totalQty > 0 ? Math.min(100, Math.round((acceptedQtySum / totalQty) * 100)) : 0;

      const contractIpcs = ipcDocs.filter((d) => d.subcontractId === contract.id);
      const unpaidIpcCount = contractIpcs.filter((d) => d.status !== 'PAID').length;
      const hasFinalPaidIpc = contractIpcs.some(
        (d) => d.status === 'PAID' && d.isFinalPeriod
      );
      const ipcBilledExclVat = round2(
        contractIpcs
          .filter((d) => d.status === 'APPROVED' || d.status === 'PAID')
          .reduce((s, d) => s + Number(d.workExclVat || 0), 0)
      );

      const remainingRetention = round2(
        retentionEntries
          .filter((r) => r.subcontractId === contract.id)
          .reduce((s, r) => s + getRetentionRemaining(r), 0)
      );

      const readyToClose =
        contract.status === 'ACTIVE' &&
        hasFinalPaidIpc &&
        pendingCloseInspCount === 0 &&
        unpaidIpcCount === 0 &&
        remainingRetention <= 0.01;

      return {
        contract,
        progressPct,
        defectCount,
        pendingQcCount,
        unpaidIpcCount,
        contractValueExclVat,
        ipcBilledExclVat,
        remainingRetention,
        readyToClose,
      };
    });

    const subcontractPriority = (row: (typeof subcontractRows)[number]): number => {
      if (row.defectCount > 0) return 0;
      if (showFinancials && row.readyToClose) return 1;
      if (row.pendingQcCount > 0 || (showFinancials && row.unpaidIpcCount > 0)) return 2;
      if (row.contract.status === 'ACTIVE') return 3;
      if (row.contract.status === 'CLOSED') return 4;
      return 5;
    };

    const prioritizedSubcontracts = [...subcontractRows].sort((a, b) => {
      const pa = subcontractPriority(a);
      const pb = subcontractPriority(b);
      if (pa !== pb) return pa - pb;
      return b.contract.contractDate.localeCompare(a.contract.contractDate);
    });

    const activeSubcontractsCount = subcontracts.filter(
      (s) => s.status === 'ACTIVE'
    ).length;
    const readyToCloseSubcontractsCount = subcontractRows.filter(
      (r) => r.readyToClose
    ).length;
    const pendingSubcontractOfficeReviewCount = subcontracts.filter((s) =>
      isSubcontractPendingOfficeReview(s)
    ).length;
    const pendingSubcontractApprovalCount = subcontracts.filter(
      (s) => s.status === 'PENDING_APPROVAL'
    ).length;
    const revisionSubcontractForSiteCount = subcontracts.filter(
      (s) =>
        s.status === 'REVISION_REQUIRED' &&
        getSubcontractRevisionTargetRole(s) === 'site'
    ).length;
    const revisionSubcontractForOfficeCount = subcontracts.filter(
      (s) =>
        s.status === 'REVISION_REQUIRED' &&
        getSubcontractRevisionTargetRole(s) === 'office'
    ).length;

    return {
      totalMaterialExclVat,
      totalFreightExclVat,
      totalManualExpensesExclVat,
      totalSubcontractNetExclVat,
      totalCommittedExclVat,
      budgetUsedPct,
      totalPaidNet,
      totalUnpaidNet,
      unpaidBillsCount: unpaidBills.length,
      unpaidExpensesCount: unpaidExpenses.length,
      revisionBillsCount,
      awaitingRrCount,
      awaitingAuditCount,
      readyToPayCount,
      overdueBillsCount,
      overdueExpensesCount,
      overdueIpcsCount,
      pendingBillingCount,
      pendingFreightCount,
      totalDeductedInclVat,
      pendingDeductCount,
      pendingDeductContractorCount,
      deductVarianceCount,
      overBoqCount,
      nearBoqCount,
      openPoCount,
      issuePoCount,
      prioritizedPos,
      stoneShortCount,
      unlinkedPoDoCount,
      siteYardRemaining,
      plantStoneStock,
      pendingInspectionCount,
      pendingInspectionOfficeReviewCount,
      defectInspectionCount,
      revisionInspectionCount,
      attachmentRequestInspectionCount,
      approvedInspectionWaitingIpcCount,
      draftIpcCount,
      revisionIpcCount,
      pendingPoOfficeReviewCount,
      pendingPoApprovalCount,
      revisionPoForSiteCount,
      revisionPoCount,
      pendingPrCount: purchaseRequisitions.filter((p) => p.status === 'PENDING_PO').length,
      pendingDoVerifyCount,
      revisionDoCount,
      pendingDedVerifyCount,
      revisionDedCount,
      totalHeldRetention,
      heldRetentionCount,
      prioritizedSubcontracts,
      activeSubcontractsCount,
      readyToCloseSubcontractsCount,
      pendingSubcontractOfficeReviewCount,
      pendingSubcontractApprovalCount,
      revisionSubcontractForSiteCount,
      revisionSubcontractForOfficeCount,
    };
  }, [
    project.budgetTotal,
    deliveryOrders,
    manualExpenses,
    billingDocs,
    deductionDocs,
    materialIssues,
    boqItems,
    purchaseOrders,
    purchaseRequisitions,
    subcontracts,
    siteInspections,
    ipcDocs,
    retentionEntries,
    showFinancials,
    todayIso,
  ]);

  const alerts = useMemo<ActionAlertItem[]>(() => {
    const list: ActionAlertItem[] = [];

    const firstRevisionDoTrack = (): NavigationSection => {
      const target = deliveryOrders.find(
        (d) => getDoVerificationStatus(d) === 'REVISION_REQUIRED'
      );
      if (target?.materialTrack === 'concrete') return 'do_concrete';
      if (target?.materialTrack === 'stone') return 'do_stone';
      return 'do_general';
    };
    const firstPendingDoTrack = (): NavigationSection => {
      const target = deliveryOrders.find(
        (d) => getDoVerificationStatus(d) === 'PENDING_OFFICE_CHECK'
      );
      if (target?.materialTrack === 'concrete') return 'do_concrete';
      if (target?.materialTrack === 'stone') return 'do_stone';
      return 'do_general';
    };

    // 0. Priority #1 Urgent: Subcontract reviews, approvals & revisions
    if (role === 'site' && metrics.revisionSubcontractForSiteCount > 0) {
      list.push({
        id: 'urgent-sub-rev-site',
        severity: 'danger',
        tagLabel: 'ด่วนอันดับ 1',
        tagCls: 'bg-rose-600 text-white',
        title: 'สัญญาผู้รับเหมาช่วง (หน้างาน) ถูกส่งกลับแก้ไข',
        detail: 'กรุณาปรับแก้ไขรายละเอียดสัญญาและส่งกลับให้ Office / Admin ตรวจยืนยันโดยด่วน',
        countText: `${metrics.revisionSubcontractForSiteCount} สัญญา`,
        actionLabel: 'แก้สัญญาด่วน',
        section: 'subcontracts',
      });
    }

    if (showFinancials && metrics.pendingSubcontractApprovalCount > 0) {
      const pendingOfficeOnly = metrics.pendingSubcontractOfficeReviewCount;
      list.push({
        id: 'urgent-sub-pending',
        severity: 'danger',
        tagLabel: 'ด่วนอันดับ 1',
        tagCls: 'bg-rose-600 text-white',
        title:
          role === 'office'
            ? 'สัญญาผู้รับเหมาช่วงจากหน้างาน รอ Office ตรวจยืนยัน'
            : 'สัญญาผู้รับเหมาช่วง (งานเร่งด่วน) รอ Admin อนุมัติก่อนพิมพ์',
        detail:
          role === 'office'
            ? `รอตรวจ ${pendingOfficeOnly} สัญญา · รวมรออนุมัติ ${metrics.pendingSubcontractApprovalCount} สัญญา (ต้องยืนยันก่อนพิมพ์สัญญาและเปิดงาน)`
            : pendingOfficeOnly > 0
            ? `รอ Office ตรวจ ${pendingOfficeOnly} สัญญา / พร้อมอนุมัติทันที ${metrics.pendingSubcontractApprovalCount - pendingOfficeOnly} สัญญา (อนุมัติด่วนเพื่อให้หน้างานเริ่มงานได้ทันที)`
            : 'Office ตรวจยืนยันครบแล้ว · รอ Admin อนุมัติใช้งาน (ACTIVE) และปลดล็อกพิมพ์สัญญา',
        countText: `${metrics.pendingSubcontractApprovalCount} สัญญา`,
        actionLabel: role === 'office' ? 'ตรวจสัญญาด่วน' : 'อนุมัติสัญญาด่วน',
        section: 'subcontracts',
      });
    }

    if (showFinancials && metrics.revisionSubcontractForOfficeCount > 0) {
      list.push({
        id: 'urgent-sub-rev-office',
        severity: 'danger',
        tagLabel: 'ด่วนอันดับ 1',
        tagCls: 'bg-rose-600 text-white',
        title: 'สัญญาผู้รับเหมาช่วงถูก Admin ส่งกลับให้ Office แก้ไข',
        detail: 'ต้องแก้ไขเงื่อนไขหรือราคาสัญญาแล้วส่งอนุมัติใหม่ทันที',
        countText: `${metrics.revisionSubcontractForOfficeCount} สัญญา`,
        actionLabel: 'แก้สัญญาด่วน',
        section: 'subcontracts',
      });
    }

    // 1. Urgent Revisions for current role
    if (role === 'site') {
      if (metrics.revisionDoCount > 0) {
        list.push({
          id: 'site-rev-do',
          severity: 'danger',
          tagLabel: 'แก้ไข',
          tagCls: 'bg-rose-100 text-rose-800',
          title: 'ใบส่งของ (DO) ถูก Office ส่งกลับแก้ไข',
          detail: 'กรุณาตรวจแก้ข้อมูลรับของหน้างานและบันทึกส่งตรวจใหม่',
          countText: `${metrics.revisionDoCount} ใบ`,
          actionLabel: 'แก้ DO',
          section: firstRevisionDoTrack(),
        });
      }
      if (metrics.revisionPoForSiteCount > 0) {
        list.push({
          id: 'site-rev-po',
          severity: 'danger',
          tagLabel: 'แก้ไข',
          tagCls: 'bg-rose-100 text-rose-800',
          title: 'ใบสั่งซื้อหน้างาน (PO) ถูกส่งกลับแก้ไข',
          detail: 'กรุณาปรับแก้ไขรายการหรือแนบรูปใบ PO หน้างานให้ชัดเจนแล้วส่งตรวจใหม่',
          countText: `${metrics.revisionPoForSiteCount} ใบ`,
          actionLabel: 'แก้ PO',
          section: 'po',
        });
      }
      if (metrics.revisionDedCount > 0) {
        list.push({
          id: 'site-rev-ded',
          severity: 'danger',
          tagLabel: 'แก้ไข',
          tagCls: 'bg-rose-100 text-rose-800',
          title: 'ใบขอหักผู้รับเหมา (DED) ถูกส่งกลับแก้ไข',
          detail: 'ต้องแก้ไขรายการก่อน Office ยืนยันยอดเข้า IPC',
          countText: `${metrics.revisionDedCount} ชุด`,
          actionLabel: 'แก้ DED',
          section: 'contractor_deduct',
        });
      }
    }

    if (showFinancials && metrics.revisionPoCount > 0) {
      list.push({
        id: 'rev-po',
        severity: 'danger',
        tagLabel: 'แก้ไข',
        tagCls: 'bg-rose-100 text-rose-800',
        title: 'ใบสั่งซื้อ (PO) ถูก Admin ส่งกลับแก้ไข',
        detail: 'ต้องแก้ไขรายละเอียดและส่งขออนุมัติใหม่อีกครั้ง',
        countText: `${metrics.revisionPoCount} ใบ`,
        actionLabel: 'แก้ PO',
        section: 'po',
      });
    }

    if (showFinancials && metrics.revisionBillsCount > 0) {
      list.push({
        id: 'rev-bills',
        severity: 'danger',
        tagLabel: 'แก้ไข',
        tagCls: 'bg-rose-100 text-rose-800',
        title: 'ใบวางบิลถูกผู้ตรวจตีกลับ (แจ้งแก้ไข)',
        detail: 'ต้องแก้ไขและส่งตรวจสอบใหม่อีกครั้ง',
        countText: `${metrics.revisionBillsCount} ชุด`,
        actionLabel: 'เปิดดู',
        section: 'billing_audit',
      });
    }

    if (showFinancials && metrics.revisionIpcCount > 0) {
      list.push({
        id: 'rev-ipc',
        severity: 'danger',
        tagLabel: 'แก้ไข',
        tagCls: 'bg-rose-100 text-rose-800',
        title: 'ใบเบิกงวดผู้รับเหมา (IPC) ถูกส่งกลับแก้ไข',
        detail: 'กรุณาปรับแก้ไขรายการหัก/ภาษีแล้วส่งอนุมัติใหม่',
        countText: `${metrics.revisionIpcCount} ฉบับ`,
        actionLabel: 'แก้ IPC',
        section: 'ipc_payments',
      });
    }

    if (metrics.defectInspectionCount > 0) {
      list.push({
        id: 'insp-defect',
        severity: 'danger',
        tagLabel: 'แก้ไข',
        tagCls: 'bg-rose-100 text-rose-800',
        title: 'ใบตรวจรับงานผู้รับเหมาติด Defect รอแก้ไข',
        detail: 'งานไม่ผ่าน QC หรือถูกส่งกลับแก้ไขหน้างานก่อนอนุมัติเบิกงวด',
        countText: `${metrics.defectInspectionCount} ใบ`,
        actionLabel: 'ดูใบตรวจรับ',
        section: 'site_inspections',
      });
    }

    if (metrics.revisionInspectionCount > 0) {
      list.push({
        id: 'insp-revision',
        severity: 'danger',
        tagLabel: 'แจ้งแก้ไข',
        tagCls: 'bg-amber-100 text-amber-800',
        title: 'ใบตรวจรับงาน QC ถูกแจ้งแก้ไขข้อมูล/รูปถ่าย',
        detail: 'ส่งกลับให้หน้างานปรับแก้ข้อมูลหรือรูปถ่ายแล้วส่งตรวจใหม่',
        countText: `${metrics.revisionInspectionCount} ใบ`,
        actionLabel: 'แก้ใบ QC',
        section: 'site_inspections',
      });
    }

    if (metrics.attachmentRequestInspectionCount > 0) {
      list.push({
        id: 'insp-attach-req',
        severity: 'warn',
        tagLabel: 'ขอไฟล์เพิ่ม',
        tagCls: 'bg-amber-100 text-amber-800',
        title: 'ใบตรวจรับงาน QC มีคำขอแนบเอกสารวิศวะ/ภาพถ่ายเพิ่ม',
        detail: 'แนบเพิ่มเติมได้ทันทีแบบ Append-Only โดยไม่กระทบยอดที่ล็อกแล้ว',
        countText: `${metrics.attachmentRequestInspectionCount} ใบ`,
        actionLabel: 'แนบไฟล์เพิ่ม',
        section: 'site_inspections',
      });
    }

    // 2. Verification Queue (Office) & Approval Queue (Admin)
    if (showFinancials && (metrics.pendingDoVerifyCount > 0 || metrics.pendingDedVerifyCount > 0)) {
      list.push({
        id: 'office-verify-site',
        severity: 'info',
        tagLabel: 'รอตรวจ',
        tagCls: 'bg-sky-100 text-sky-800',
        title: 'เอกสารจากหน้างาน (Site) รอ Office ตรวจยืนยัน',
        detail: [
          metrics.pendingDoVerifyCount > 0 ? `DO ${metrics.pendingDoVerifyCount} ใบ` : '',
          metrics.pendingDedVerifyCount > 0 ? `DED ${metrics.pendingDedVerifyCount} ชุด` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        countText: `${metrics.pendingDoVerifyCount + metrics.pendingDedVerifyCount} รายการ`,
        actionLabel: 'ไปตรวจรับ',
        section:
          metrics.pendingDoVerifyCount > 0 ? firstPendingDoTrack() : 'contractor_deduct',
      });
    }

    if (metrics.pendingPrCount > 0) {
      list.push({
        id: 'pr-pending-express-po',
        severity: role === 'office' ? 'warn' : 'info',
        tagLabel: 'PR รอ PO',
        tagCls: 'bg-sky-100 text-sky-800',
        title:
          role === 'site'
            ? 'ใบขอสั่งซื้อ (PR) ที่ส่งไปแล้ว กำลังรอจัดซื้อออกใบสั่งซื้อ (PO)'
            : 'ใบขอสั่งซื้อ (PR) จากหน้างาน รอลงเลขใบสั่งซื้อ (PO)',
        detail:
          role === 'site'
            ? 'ระหว่างรอเลข PO หน้างานสามารถรับ DO ล่วงหน้าผูก PR ได้ทันที'
            : 'เลือก PR 1 หรือหลายใบรวมเป็น 1 ใบสั่งซื้อ (PO) เพื่อจับคู่ให้ DO หน้างานอัตโนมัติ',
        countText: `${metrics.pendingPrCount} ใบ`,
        actionLabel: role === 'site' ? 'ดูใบขอสั่งซื้อ' : 'ลงเลขใบสั่งซื้อ (PO)',
        section: role === 'site' ? 'pr' : 'express_po',
      });
    }

    if (role === 'admin' && (metrics.awaitingAuditCount > 0 || metrics.draftIpcCount > 0)) {
      list.push({
        id: 'admin-pre-pay-center',
        severity: 'warn',
        tagLabel: 'ก่อนส่งการเงิน',
        tagCls: 'bg-indigo-100 text-indigo-800',
        title: 'ชุดวางบิลและงวดเบิกผู้รับเหมา รอตรวจผ่านส่งการเงิน',
        detail: `รอตรวจวางบิล (VR/FRT) ${metrics.awaitingAuditCount} ชุด · ใบเบิกงวด (IPC) ${metrics.draftIpcCount} ฉบับ`,
        countText: `${metrics.awaitingAuditCount + metrics.draftIpcCount} รายการ`,
        actionLabel: 'ไประบบจัดซื้อ & วางบิล',
        section: 'admin_approval',
      });
    }

    if (metrics.pendingInspectionCount > 0) {
      list.push({
        id: 'insp-pending',
        severity: role === 'admin' ? 'warn' : 'info',
        tagLabel:
          role === 'office' && metrics.pendingInspectionOfficeReviewCount > 0
            ? 'รอตรวจ'
            : 'รออนุมัติ',
        tagCls:
          role === 'office' && metrics.pendingInspectionOfficeReviewCount > 0
            ? 'bg-sky-100 text-sky-800'
            : 'bg-indigo-100 text-indigo-800',
        title: 'ใบตรวจรับงานผู้รับเหมา (QC) รอตรวจ / อนุมัติ',
        detail:
          role === 'site'
            ? 'ส่งใบตรวจรับงานแล้ว รอ Office ตรวจเอกสาร QC และ Admin อนุมัติ'
            : role === 'office'
            ? `รอ Office ตรวจเอกสาร QC ${metrics.pendingInspectionOfficeReviewCount} ใบ · รวมค้าง ${metrics.pendingInspectionCount} ใบ`
            : 'รอ Admin อนุมัติเพื่อให้ฝ่ายบัญชีนำไปออกใบเบิกงวด IPC',
        countText: `${metrics.pendingInspectionCount} ใบ`,
        actionLabel: 'ตรวจรับ QC',
        section: 'site_inspections',
      });
    }

    // 3. Financial Overdue & Exceptions
    if (
      showFinancials &&
      metrics.overdueBillsCount + metrics.overdueExpensesCount + metrics.overdueIpcsCount > 0
    ) {
      const totalOverdue =
        metrics.overdueBillsCount + metrics.overdueExpensesCount + metrics.overdueIpcsCount;
      list.push({
        id: 'overdue-pay',
        severity: 'danger',
        tagLabel: 'ผิดปกติ',
        tagCls: 'bg-amber-100 text-amber-900',
        title: 'รายการเลยกำหนดจ่ายเงิน',
        detail: [
          metrics.overdueBillsCount > 0 ? `วางบิล ${metrics.overdueBillsCount} ชุด` : '',
          metrics.overdueIpcsCount > 0 ? `IPC ${metrics.overdueIpcsCount} งวด` : '',
          metrics.overdueExpensesCount > 0 ? `รายเดือน ${metrics.overdueExpensesCount} รายการ` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        countText: `${totalOverdue} รายการ`,
        actionLabel: 'เปิดระบบการเงิน',
        section:
          metrics.overdueBillsCount > 0 || metrics.overdueIpcsCount > 0
            ? 'payment'
            : 'expenses',
      });
    }

    if (metrics.overBoqCount > 0 || metrics.nearBoqCount > 0) {
      list.push({
        id: 'boq-alert',
        severity: metrics.overBoqCount > 0 ? 'danger' : 'warn',
        tagLabel: metrics.overBoqCount > 0 ? 'ผิดปกติ' : 'เฝ้าระวัง',
        tagCls:
          metrics.overBoqCount > 0
            ? 'bg-amber-100 text-amber-900'
            : 'bg-slate-100 text-slate-700',
        title: metrics.overBoqCount > 0 ? 'ปริมาณรับเข้าเกินรายการปริมาณและราคา (BOQ)' : 'ปริมาณรับเข้าใกล้เต็มรายการปริมาณและราคา (BOQ) (≥85%)',
        detail: [
          metrics.overBoqCount > 0 ? `เกินแผน ${metrics.overBoqCount} หมวด` : '',
          metrics.nearBoqCount > 0 ? `ใกล้เต็ม ${metrics.nearBoqCount} หมวด` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        countText: `${metrics.overBoqCount + metrics.nearBoqCount} หมวด`,
        actionLabel: 'ดู BOQ',
        section: 'boq',
      });
    }

    if (metrics.issuePoCount > 0) {
      list.push({
        id: 'po-issue',
        severity: 'warn',
        tagLabel: 'ผิดปกติ',
        tagCls: 'bg-amber-100 text-amber-900',
        title: 'ใบสั่งซื้อ (PO) มีรายการรับเกิน / ไม่ตรงรายการ',
        detail: showFinancials
          ? 'พบรับเกิน, ไม่ตรงสเปค หรือราคา DO ต่างจาก PO'
          : 'พบรับเกินจำนวนสั่ง หรือรายการสินค้าไม่ตรง PO',
        countText: `${metrics.issuePoCount} ใบ`,
        actionLabel: showFinancials ? 'ตรวจรับ PO' : 'ดู PO',
        section: showFinancials ? 'po_matrix' : 'po',
      });
    }

    if (metrics.stoneShortCount > 0) {
      list.push({
        id: 'stone-short',
        severity: 'warn',
        tagLabel: 'ผิดปกติ',
        tagCls: 'bg-amber-100 text-amber-900',
        title: 'ตั๋วชั่งหิน-ทราย น้ำหนักขาดเกิน 1%',
        detail: 'ควรตรวจสอบเทียบน้ำหนักบิลโรงโม่กับตาชั่งหน้างาน',
        countText: `${metrics.stoneShortCount} เที่ยว`,
        actionLabel: 'ดูหิน-ทราย',
        section: 'do_stone',
      });
    }

    if (showFinancials && metrics.deductVarianceCount > 0) {
      list.push({
        id: 'deduct-var',
        severity: 'warn',
        tagLabel: 'ผิดปกติ',
        tagCls: 'bg-amber-100 text-amber-900',
        title: 'ยอดหักผู้รับเหมาไม่ตรงราคาซื้อใหม่ (VR/FRT)',
        detail: 'ราคาซื้อเปลี่ยนหลังออกใบ DED แล้ว ควรทำคืนหรือหักเพิ่ม',
        countText: `${metrics.deductVarianceCount} รายการ`,
        actionLabel: 'ตรวจ DED',
        section: 'contractor_deduct',
      });
    }

    if (showFinancials && metrics.unlinkedPoDoCount > 0) {
      list.push({
        id: 'unlinked-do',
        severity: 'info',
        tagLabel: 'เฝ้าระวัง',
        tagCls: 'bg-slate-100 text-slate-700',
        title: 'ใบส่งของ (DO) ยังไม่ผูกเข้าใบสั่งซื้อ (PO)',
        detail: 'ยังไม่มี PO อ้างอิงในระบบเพื่อคุมยอดสั่ง-รับคงเหลือ',
        countText: `${metrics.unlinkedPoDoCount} ใบ`,
        actionLabel: 'ไปหน้า PO',
        section: 'po',
      });
    }

    if (metrics.pendingDeductCount > 0) {
      list.push({
        id: 'pending-deduct',
        severity: 'info',
        title: 'ค้างจัดชุดหักผู้รับเหมา (DED)',
        detail: `รอรวมบิล/ใบเบิกคลังของช่าง ${metrics.pendingDeductContractorCount} ราย`,
        countText: `${metrics.pendingDeductCount} รายการ`,
        actionLabel: 'จัดชุด DED',
        section: 'contractor_deduct',
      });
    }

    if (showFinancials && metrics.pendingBillingCount + metrics.pendingFreightCount > 0) {
      list.push({
        id: 'pending-bill',
        severity: 'info',
        title: 'ใบส่งของรอวางบิล (VR / FRT)',
        detail: [
          metrics.pendingBillingCount > 0 ? `ค่าวัสดุ ${metrics.pendingBillingCount} บิล` : '',
          metrics.pendingFreightCount > 0 ? `ค่าบรรทุก ${metrics.pendingFreightCount} เที่ยว` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        countText: `${metrics.pendingBillingCount + metrics.pendingFreightCount} รายการ`,
        actionLabel: metrics.pendingBillingCount > 0 ? 'วางบิล VR' : 'วางบิล FRT',
        section: metrics.pendingBillingCount > 0 ? 'billing_vr' : 'billing_frt',
      });
    }

    if (
      showFinancials &&
      metrics.awaitingRrCount + metrics.awaitingAuditCount + metrics.readyToPayCount > 0
    ) {
      const firstTarget: NavigationSection =
        metrics.awaitingRrCount > 0 ? 'express_rr' : 'billing_audit';
      list.push({
        id: 'billing-pipeline',
        severity: 'info',
        title: 'ชุดวางบิลพร้อมส่งต่อ Finance',
        detail: [
          metrics.awaitingRrCount > 0 ? `รอ RR ${metrics.awaitingRrCount}` : '',
          metrics.awaitingAuditCount > 0 ? `รอตรวจ ${metrics.awaitingAuditCount}` : '',
          metrics.readyToPayCount > 0 ? `พร้อมส่ง Finance ${metrics.readyToPayCount}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        countText: `${
          metrics.awaitingRrCount + metrics.awaitingAuditCount + metrics.readyToPayCount
        } ชุด`,
        actionLabel: 'เปิดดู',
        section: firstTarget,
      });
    }

    if (
      showFinancials &&
      (metrics.approvedInspectionWaitingIpcCount > 0 || metrics.draftIpcCount > 0)
    ) {
      list.push({
        id: 'ipc-pipeline',
        severity: 'info',
        tagLabel: metrics.draftIpcCount > 0 ? 'รออนุมัติ' : 'รอออกงวด',
        tagCls: 'bg-indigo-100 text-indigo-800',
        title: 'คิวจัดทำ & อนุมัติใบเบิกงวดผู้รับเหมา (IPC)',
        detail: [
          metrics.approvedInspectionWaitingIpcCount > 0
            ? `QC รอออกงวด ${metrics.approvedInspectionWaitingIpcCount} ใบ`
            : '',
          metrics.draftIpcCount > 0 ? `แบบร่าง IPC ${metrics.draftIpcCount} ฉบับ` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        countText: `${
          metrics.approvedInspectionWaitingIpcCount + metrics.draftIpcCount
        } รายการ`,
        actionLabel:
          metrics.approvedInspectionWaitingIpcCount > 0 && metrics.draftIpcCount === 0
            ? 'ดูใบ QC'
            : 'เปิดหน้า IPC',
        section:
          metrics.approvedInspectionWaitingIpcCount > 0 && metrics.draftIpcCount === 0
            ? 'site_inspections'
            : 'ipc_payments',
      });
    }

    if (showFinancials && metrics.readyToCloseSubcontractsCount > 0) {
      list.push({
        id: 'subcontract-ready-close',
        severity: 'info',
        title: 'สัญญาผู้รับเหมาปิดงวดครบพร้อมปิดสัญญา',
        detail: 'จ่ายงวดสุดท้ายแล้วและคืนเงินประกันครบถ้วน กดปิดสัญญาได้เลย',
        countText: `${metrics.readyToCloseSubcontractsCount} สัญญา`,
        actionLabel: 'ไปหน้าสัญญา',
        section: 'subcontracts',
      });
    }

    return list;
  }, [metrics, showFinancials, role, deliveryOrders]);

  const concreteDoCount = deliveryOrders.filter((d) => d.materialTrack === 'concrete').length;
  const generalDoCount = deliveryOrders.filter((d) => d.materialTrack === 'general').length;
  const stoneDoCount = deliveryOrders.filter((d) => d.materialTrack === 'stone').length;

  return (
    <div className="space-y-5">
      {/* Compact Budget & 4-Column KPI Frame */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-2">
          {showFinancials && (
            <div className="flex items-center gap-3">
              <div className="text-[11px] font-medium text-slate-500">งบประมาณตามสัญญา</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                {formatCurrency(project.budgetTotal, true)}
              </div>
            </div>
          )}
          {showFinancials && (
            <button
              type="button"
              onClick={() => setShowMigrationTemplates(true)}
              className="inline-flex items-center gap-1.5 h-7 px-2.5 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md whitespace-nowrap w-fit"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>เทมเพลตย้ายข้อมูล (.csv)</span>
            </button>
          )}
        </div>

        {/* 4-Column 1px-Divided KPI Strip */}
        {showFinancials ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            {/* KPI 1: Budget Utilization */}
            <div className="px-5 py-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-500">ต้นทุนสะสม (ก่อน VAT)</span>
                <span
                  className={`text-[11px] font-mono font-semibold tabular-nums ${
                    metrics.budgetUsedPct > 100
                      ? 'text-rose-700'
                      : metrics.budgetUsedPct >= 85
                      ? 'text-amber-700'
                      : 'text-slate-700'
                  }`}
                >
                  {formatNumber(metrics.budgetUsedPct)}% ของงบ
                </span>
              </div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {formatCurrency(metrics.totalCommittedExclVat, true)}
              </div>
              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    metrics.budgetUsedPct > 100
                      ? 'bg-rose-600'
                      : metrics.budgetUsedPct >= 85
                      ? 'bg-amber-500'
                      : 'bg-blue-600'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, metrics.budgetUsedPct))}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                วัสดุ {formatCurrency(metrics.totalMaterialExclVat)}
                {metrics.totalFreightExclVat > 0
                  ? ` · บรรทุก ${formatCurrency(metrics.totalFreightExclVat)}`
                  : ''}
                {metrics.totalSubcontractNetExclVat > 0
                  ? ` · รับเหมา(IPC) ${formatCurrency(metrics.totalSubcontractNetExclVat)}`
                  : ''}
                {metrics.totalManualExpensesExclVat > 0
                  ? ` · อื่นๆ ${formatCurrency(metrics.totalManualExpensesExclVat)}`
                  : ''}
              </div>
            </div>

            {/* KPI 2: Procurement handoff */}
            <div className="px-5 py-3.5 space-y-1">
              <div className="text-[11px] font-medium text-slate-500">ชุดวางบิลตรวจผ่านส่งการเงิน</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-blue-800">
                {metrics.readyToPayCount}
                <span className="ml-1.5 text-xs font-sans font-normal text-slate-500">ชุด</span>
              </div>
              <div className="text-xs text-slate-600">ตรวจชุดวางบิลผ่านแล้ว (รอการเงินตั้งเบิก)</div>
              {metrics.totalHeldRetention > 0 && (
                <div className="text-[11px] text-slate-500 flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onNavigate('ipc_payments')}
                    className="hover:text-blue-700 hover:underline truncate"
                  >
                    ประกันผลงานค้างคืน (RET {metrics.heldRetentionCount} ชุด):{' '}
                    <span className="font-mono font-semibold tabular-nums text-slate-700">
                      {formatCurrency(metrics.totalHeldRetention, true)}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* KPI 3: Contractor Deductions */}
            <div className="px-5 py-3.5 space-y-1">
              <div className="text-[11px] font-medium text-slate-500">หักผู้รับเหมา (DED)</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {formatCurrency(metrics.totalDeductedInclVat, true)}
              </div>
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                <span>หักแล้ว {deductionDocs.length} ชุด</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('contractor_deduct')}
                  className={`hover:underline ${
                    metrics.pendingDeductCount > 0
                      ? 'text-amber-700 font-medium'
                      : 'text-slate-500'
                  }`}
                >
                  รอหัก {metrics.pendingDeductCount} รายการ
                </button>
              </div>
            </div>

            {/* KPI 4: DO & Billing Pipeline */}
            <div className="px-5 py-3.5 space-y-1">
              <div className="text-[11px] font-medium text-slate-500">ใบส่งของ (DO) ทั้งหมด</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {deliveryOrders.length}
                <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">ฉบับ</span>
              </div>
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onNavigate('do_concrete')}
                  className="hover:text-blue-700 hover:underline"
                >
                  คอนกรีต {concreteDoCount}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('do_general')}
                  className="hover:text-blue-700 hover:underline"
                >
                  ทั่วไป {generalDoCount}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('do_stone')}
                  className="hover:text-blue-700 hover:underline"
                >
                  หิน-ทราย {stoneDoCount}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="px-5 py-3.5 space-y-1">
              <div className="text-[11px] font-medium text-slate-500">ใบส่งของ (DO) ทั้งหมด</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {deliveryOrders.length}
                <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">ฉบับ</span>
              </div>
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onNavigate('do_concrete')}
                  className="hover:text-blue-700 hover:underline"
                >
                  คอนกรีต {concreteDoCount}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('do_general')}
                  className="hover:text-blue-700 hover:underline"
                >
                  ทั่วไป {generalDoCount}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('do_stone')}
                  className="hover:text-blue-700 hover:underline"
                >
                  หิน-ทราย {stoneDoCount}
                </button>
              </div>
            </div>

            <div className="px-5 py-3.5 space-y-1">
              <div className="text-[11px] font-medium text-slate-500">ใบสั่งซื้อ (PO) รอรับ / มีประเด็น</div>
              <div
                className={`text-2xl font-semibold font-mono tabular-nums ${
                  metrics.issuePoCount > 0 ? 'text-rose-700' : 'text-slate-900'
                }`}
              >
                {metrics.openPoCount + metrics.issuePoCount}
                <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">ใบ</span>
              </div>
              <div className="text-xs text-slate-500">
                ทั้งหมด {purchaseOrders.length} ใบ · ค้างส่ง {metrics.openPoCount} ใบ
              </div>
            </div>

            <div className="px-5 py-3.5 space-y-1">
              <div className="text-[11px] font-medium text-slate-500">รายการรอหักผู้รับเหมา (DED)</div>
              <div
                className={`text-2xl font-semibold font-mono tabular-nums ${
                  metrics.pendingDeductCount > 0 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {metrics.pendingDeductCount}
                <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">รายการ</span>
              </div>
              <div className="text-xs text-slate-500">
                รอจัดชุด {metrics.pendingDeductContractorCount} ช่าง · ออกใบ DED แล้ว {deductionDocs.length} ชุด
              </div>
            </div>

            <div className="px-5 py-3.5 space-y-1">
              <div className="text-[11px] font-medium text-slate-500">รายการ BOQ เกินแผน</div>
              <div
                className={`text-2xl font-semibold font-mono tabular-nums ${
                  metrics.overBoqCount > 0
                    ? 'text-rose-700'
                    : metrics.nearBoqCount > 0
                    ? 'text-amber-700'
                    : 'text-slate-900'
                }`}
              >
                {metrics.overBoqCount}
                <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">หมวด</span>
              </div>
              <div className="text-xs text-slate-500">
                {metrics.overBoqCount > 0
                  ? 'มีรายการเบิกเกินแผน BOQ'
                  : metrics.nearBoqCount > 0
                  ? `ใกล้เต็มงบ (≥85%) ${metrics.nearBoqCount} หมวด`
                  : 'ปริมาณเบิกอยู่ในเกณฑ์ BOQ'}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Daily Standup Queue & Bottleneck Tracker */}
      <DailyStandupPanel
        project={project}
        role={role}
        digest={resolvedStandupDigest}
        onSelectActionItem={handleOpenStandupItem}
      />

      {/* Main Content: Left = Exceptions & Site Stock, Right = PO Follow-up & Subcontracts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Exceptions & Actionable Queues + Compact Site Stock */}
        <div className="xl:col-span-5 space-y-5">
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">รายการที่ต้องตรวจ &amp; จัดการ</h2>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {alerts.length > 0 ? `${alerts.length} หัวข้อ` : 'ปกติ'}
            </span>
          </div>

          {alerts.length === 0 ? (
            <div className="px-5 py-8 flex items-center justify-center gap-2 text-xs text-emerald-700">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>ไม่มีรายการผิดปกติหรือเอกสารค้างดำเนินการ</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {alerts.map((item) => {
                const dotColor =
                  item.severity === 'danger'
                    ? 'bg-rose-600'
                    : item.severity === 'warn'
                    ? 'bg-amber-500'
                    : 'bg-blue-600';
                const countColor =
                  item.severity === 'danger'
                    ? 'text-rose-700'
                    : item.severity === 'warn'
                    ? 'text-amber-700'
                    : 'text-slate-700';

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.section, item.subTab)}
                    className="w-full px-5 py-3 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors group"
                  >
                    <div className="min-w-0 flex items-start gap-2.5">
                      <span
                        className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${dotColor}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5 min-w-0">
                          {item.tagLabel && (
                            <span
                              className={`px-1.5 py-0.2 rounded text-[10px] font-semibold shrink-0 ${
                                item.tagCls || 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {item.tagLabel}
                            </span>
                          )}
                          <span className="truncate">{item.title}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {item.detail}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 flex items-center gap-2 text-xs">
                      <span className={`font-mono font-semibold tabular-nums ${countColor}`}>
                        {item.countText}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 transition-colors" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
          </section>

          {/* Compact Site Inventory Summary (only shown when stock exists) */}
          {(metrics.siteYardRemaining.length > 0 || metrics.plantStoneStock.length > 0) && (
            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  สต็อกวัสดุคงเหลือหน้างาน
                </h2>
                <div className="flex items-center gap-3 text-xs">
                  {metrics.siteYardRemaining.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onNavigate('do_general')}
                      className="font-medium text-blue-700 hover:underline"
                    >
                      สโตร์ทั่วไป →
                    </button>
                  )}
                  {metrics.plantStoneStock.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onNavigate('do_stone')}
                      className="font-medium text-blue-700 hover:underline"
                    >
                      ลานหิน-ทราย →
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 divide-y divide-slate-200 text-xs">
                {metrics.siteYardRemaining.length > 0 && (
                  <div className="p-4 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-500">
                      สโตร์กลาง (วัสดุทั่วไปคงเหลือเบิก)
                    </div>
                    <div className="space-y-1.5">
                      {metrics.siteYardRemaining.slice(0, 4).map((row) => (
                        <div
                          key={row.key}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="text-slate-700 truncate">{row.itemDescription}</span>
                          <span className="font-mono tabular-nums font-semibold text-emerald-700 shrink-0">
                            {formatNumber(row.remainingQty)} {row.unit}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {metrics.plantStoneStock.length > 0 && (
                  <div className="p-4 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-500">
                      หิน-ทรายสะสมตามจุดลง (รับจริง)
                    </div>
                    <div className="space-y-1.5">
                      {metrics.plantStoneStock.slice(0, 4).map((item) => (
                        <div
                          key={item.key}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="text-slate-700 truncate">
                            {item.dropLocation} · {item.stoneType}
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                            {formatNumber(item.totalNetScale)} {item.unit}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Right: Prioritized PO Tracking & Subcontracts */}
        <div className="xl:col-span-7 space-y-5">
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 truncate">
                  ใบสั่งซื้อ (PO) ที่ต้องติดตาม
                </h2>
                {metrics.openPoCount + metrics.issuePoCount > 0 && (
                  <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap">
                    ({metrics.openPoCount + metrics.issuePoCount} ใบค้าง/มีประเด็น)
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onNavigate('po')}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
              >
                ดูทั้งหมด →
              </button>
            </div>

            {metrics.prioritizedPos.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                ยังไม่มีใบสั่งซื้อในโครงการนี้
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-4 py-2.5 font-semibold">เลขที่ PO</th>
                      <th className="px-4 py-2.5 font-semibold">สายวัสดุ</th>
                      <th className="px-4 py-2.5 font-semibold">ซัพพลายเออร์</th>
                      <th className="px-4 py-2.5 font-semibold text-right">สั่ง / รับแล้ว</th>
                      <th className="px-4 py-2.5 font-semibold">สถานะ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {metrics.prioritizedPos.slice(0, 6).map(({ po, stats }) => (
                      <tr key={po.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          <DocRefBadge kind="po" docNo={po.orderNo} docId={po.id} />
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                          {po.materialTrack === 'concrete'
                            ? 'คอนกรีต'
                            : po.materialTrack === 'stone'
                            ? 'หิน-ทราย'
                            : po.materialTrack === 'fuel'
                            ? 'น้ำมันเชื้อเพลิง'
                            : 'วัสดุทั่วไป'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 truncate max-w-[180px]">
                          {po.supplier}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatNumber(stats.orderedQty)} / {formatNumber(stats.receivedQty)}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {stats.status === 'ครบ' && !stats.hasLineMismatch && !(showFinancials && stats.hasPriceVariance) && (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" /> ครบ
                            </span>
                          )}
                          {stats.status === 'ขาด' && (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                              <Clock className="w-3.5 h-3.5" /> ค้างส่ง {formatNumber(stats.remainingQty)}
                            </span>
                          )}
                          {(stats.status === 'เกิน' || stats.hasLineMismatch || (showFinancials && stats.hasPriceVariance)) && (
                            <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              {stats.status === 'เกิน'
                                ? `เกิน ${formatNumber(stats.diffQty)}`
                                : showFinancials && stats.hasPriceVariance
                                ? 'ราคา DO ≠ PO'
                                : 'รายการไม่ตรง PO'}
                            </span>
                          )}
                          {stats.status === 'รอรับเข้า' && (
                            <span className="inline-flex items-center gap-1 text-slate-500">
                              <Clock className="w-3.5 h-3.5" /> รอรับเข้า
                            </span>
                          )}
                          {(stats.status === 'ปิดจบขาด' || stats.status === 'ยกเลิก') && (
                            <span className="text-slate-500 font-medium">{stats.status}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Compact Subcontracts & Work Progress Tracking */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 truncate">
                  สัญญาผู้รับเหมาช่วง &amp; ผลงานตรวจรับ
                </h2>
                {subcontracts.length > 0 && (
                  <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap">
                    (กำลังทำ {metrics.activeSubcontractsCount}
                    {showFinancials && metrics.readyToCloseSubcontractsCount > 0
                      ? ` · พร้อมปิด ${metrics.readyToCloseSubcontractsCount}`
                      : ''}
                    )
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {showFinancials && metrics.totalHeldRetention > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('ipc_payments')}
                    className="text-[11px] font-medium text-amber-700 hover:underline whitespace-nowrap"
                  >
                    RET ค้างคืน {formatCurrency(metrics.totalHeldRetention, true)}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('subcontracts')}
                  className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
                >
                  ดูทั้งหมด →
                </button>
              </div>
            </div>

            {metrics.prioritizedSubcontracts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                ยังไม่มีสัญญาผู้รับเหมาช่วงในโครงการนี้
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-4 py-2.5 font-semibold">เลขที่สัญญา / งาน</th>
                      <th className="px-4 py-2.5 font-semibold">ผู้รับเหมา</th>
                      <th className="px-4 py-2.5 font-semibold text-right">ผลงาน (INSP)</th>
                      {showFinancials && (
                        <th className="px-4 py-2.5 font-semibold text-right">
                          เบิก IPC / สัญญา
                        </th>
                      )}
                      <th className="px-4 py-2.5 font-semibold">สถานะ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {metrics.prioritizedSubcontracts.slice(0, 6).map((row) => {
                      const {
                        contract,
                        progressPct,
                        defectCount,
                        pendingQcCount,
                        unpaidIpcCount,
                        contractValueExclVat,
                        ipcBilledExclVat,
                        remainingRetention,
                        readyToClose,
                      } = row;

                      return (
                        <tr key={contract.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 max-w-[200px]">
                            <button
                              type="button"
                              onClick={() => onNavigate('subcontracts')}
                              className="font-mono font-semibold text-blue-700 hover:underline whitespace-nowrap block"
                            >
                              {contract.contractNo}
                            </button>
                            <div className="text-[11px] text-slate-500 truncate">
                              {contract.title}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-slate-700 truncate max-w-[150px]">
                            {contract.contractor}
                          </td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2">
                              <div className="w-12 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className={`h-full ${
                                    progressPct >= 100
                                      ? 'bg-emerald-600'
                                      : defectCount > 0
                                      ? 'bg-amber-500'
                                      : 'bg-blue-600'
                                  }`}
                                  style={{ width: `${progressPct}%` }}
                                />
                              </div>
                              <span className="font-mono font-semibold tabular-nums text-slate-800">
                                {progressPct}%
                              </span>
                            </div>
                          </td>
                          {showFinancials && (
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                              <div className="text-slate-800 font-medium">
                                {formatCurrency(ipcBilledExclVat)} /{' '}
                                <span className="text-slate-500">
                                  {formatCurrency(contractValueExclVat)}
                                </span>
                              </div>
                              {remainingRetention > 0.01 && (
                                <div className="text-[10px] text-amber-700">
                                  RET ค้าง {formatCurrency(remainingRetention)}
                                </div>
                              )}
                            </td>
                          )}
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            {defectCount > 0 ? (
                              <button
                                type="button"
                                onClick={() => onNavigate('site_inspections')}
                                className="inline-flex items-center gap-1 text-rose-700 font-medium hover:underline"
                              >
                                <AlertTriangle className="w-3.5 h-3.5" /> Defect {defectCount}
                              </button>
                            ) : showFinancials && readyToClose ? (
                              <button
                                type="button"
                                onClick={() => onNavigate('subcontracts')}
                                className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> พร้อมปิดสัญญา
                              </button>
                            ) : pendingQcCount > 0 ? (
                              <button
                                type="button"
                                onClick={() => onNavigate('site_inspections')}
                                className="inline-flex items-center gap-1 text-amber-700 font-medium hover:underline"
                              >
                                <Clock className="w-3.5 h-3.5" /> รอ QC {pendingQcCount}
                              </button>
                            ) : showFinancials && unpaidIpcCount > 0 ? (
                              <button
                                type="button"
                                onClick={() => onNavigate('ipc_payments')}
                                className="inline-flex items-center gap-1 text-blue-700 font-medium hover:underline"
                              >
                                <Clock className="w-3.5 h-3.5" /> คิว IPC {unpaidIpcCount}
                              </button>
                            ) : contract.status === 'CLOSED' ? (
                              <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> ปิดแล้ว
                              </span>
                            ) : contract.status === 'DRAFT' ? (
                              <span className="text-slate-500">แบบร่าง</span>
                            ) : (
                              <span className="text-emerald-700 font-medium">กำลังทำ</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>

      <MigrationTemplatesModal
        open={showMigrationTemplates}
        onClose={() => setShowMigrationTemplates(false)}
      />
    </div>
  );
};
