import {
  BillingAuditDoc,
  BoqItem,
  ContractorDeductionDoc,
  DeliveryOrder,
  IpcPaymentDoc,
  MaterialIssueRecord,
  MonthlyExpenseEntry,
  NavigationSection,
  PartnerMasterEntry,
  PurchaseOrder,
  PurchaseRequisition,
  SiteInspectionEntry,
  SubcontractEntry,
  UserRole,
} from '../types/procurement';
import {
  computeBoqStats,
  computePoStats,
  formatCurrency,
  formatNumber,
  formatThaiDate,
  getDoDeductVariance,
  getDoVerificationStatus,
  getMaterialIssueDeductVariance,
  getPoApprovalStatus,
  getPoRevisionTargetRole,
  getSubcontractRevisionTargetRole,
  getTodayIso,
  isStoneWeightShortAlert,
  isSubcontractPendingOfficeReview,
  round2,
} from './formatters';
import type { TrackSubTab } from '../components/DeliveryOrderModule';

export type ActionCategory = 'REVISION' | 'VERIFY' | 'APPROVAL' | 'ANOMALY';

export type ActionDocKind =
  | 'SUB'
  | 'PR'
  | 'PO'
  | 'DO'
  | 'DED'
  | 'QC'
  | 'BILLING'
  | 'IPC'
  | 'PAYMENT'
  | 'PARTNER'
  | 'BOQ'
  | 'EXPENSE';

export interface ActionCenterItem {
  id: string;
  dedupKey?: string;
  category: ActionCategory;
  audience: 'ACTIONABLE' | 'WATCH';
  ownerRole: UserRole;
  stageLabel: string;
  actorSummary?: string;
  docKind: ActionDocKind;
  docNo: string;
  title: string;
  subtitle: string;
  note?: string;
  severity: 'danger' | 'warn' | 'info';
  section: NavigationSection;
  subTab?: TrackSubTab;
  docId?: string;
  matrixPoId?: string;
  dateLabel?: string;
  referenceIsoDate?: string;
  agingDays?: number;
  isOverdue?: boolean;
  isUrgent?: boolean;
}

export interface ActionCenterSummary {
  items: ActionCenterItem[];
  countsByCategory: Record<ActionCategory, number>;
  actionableCountsByCategory: Record<ActionCategory, number>;
  actionableQueueTotal: number;
  anomalyCount: number;
}

export interface DailyStandupSummary {
  todayIso: string;
  queueItems: ActionCenterItem[];
  anomalyItems: ActionCenterItem[];
  ownerCounts: Record<UserRole, number>;
  agedThreePlusCount: number;
  totalQueueCount: number;
}

function diffDaysIso(fromIso: string | undefined, toIso: string): number | undefined {
  if (!fromIso) return undefined;
  const cleanFrom = fromIso.slice(0, 10);
  const cleanTo = toIso.slice(0, 10);
  const m1 = cleanFrom.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const m2 = cleanTo.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m1 || !m2) return undefined;
  const ms1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const ms2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.floor((ms2 - ms1) / 86400000);
}

function calcAgingDays(fromIso: string | undefined, todayIso: string): number | undefined {
  const diff = diffDaysIso(fromIso, todayIso);
  if (diff === undefined) return undefined;
  return Math.max(0, diff);
}

function getDoSection(track: DeliveryOrder['materialTrack']): NavigationSection {
  if (track === 'concrete') return 'do_concrete';
  if (track === 'stone') return 'do_stone';
  if (track === 'fuel') return 'billing_vr';
  return 'do_general';
}

function getTrackLabel(track: DeliveryOrder['materialTrack']): string {
  if (track === 'concrete') return 'คอนกรีต';
  if (track === 'stone') return 'หิน-ทราย';
  if (track === 'fuel') return 'น้ำมันเชื้อเพลิง';
  return 'วัสดุทั่วไป';
}

export function buildActionCenterData(params: {
  role: UserRole;
  purchaseRequisitions?: PurchaseRequisition[];
  purchaseOrders: PurchaseOrder[];
  deliveryOrders: DeliveryOrder[];
  materialIssues: MaterialIssueRecord[];
  deductionDocs: ContractorDeductionDoc[];
  billingDocs: BillingAuditDoc[];
  siteInspections: SiteInspectionEntry[];
  subcontracts?: SubcontractEntry[];
  ipcDocs: IpcPaymentDoc[];
  manualExpenses: MonthlyExpenseEntry[];
  boqItems: BoqItem[];
  partners: PartnerMasterEntry[];
}): ActionCenterSummary {
  const {
    role,
    purchaseRequisitions = [],
    purchaseOrders,
    deliveryOrders,
    materialIssues,
    deductionDocs,
    billingDocs,
    siteInspections,
    subcontracts = [],
    ipcDocs,
    manualExpenses,
    boqItems,
    partners,
  } = params;

  const showFinancials = role !== 'site';
  const todayIso = getTodayIso();
  const items: ActionCenterItem[] = [];

  const linkedInspIdsInIpc = new Set<string>();
  ipcDocs.forEach((ipc) => {
    ipc.inspectionIds.forEach((id) => linkedInspIdsInIpc.add(id));
  });

  const dedByDocNo = new Map<string, ContractorDeductionDoc>();
  deductionDocs.forEach((d) => {
    if (d.docNo) dedByDocNo.set(d.docNo, d);
  });

  // ------------------------------------------------------------------
  // 1. REVISION (แก้ไข / Defect)
  // ------------------------------------------------------------------
  // Priority #1: Subcontract revisions
  subcontracts
    .filter((s) => s.status === 'REVISION_REQUIRED')
    .forEach((s) => {
      const targetRole = getSubcontractRevisionTargetRole(s);
      if (role === 'site' && targetRole !== 'site') return;
      const refDate = s.revisionRequestedAt?.slice(0, 10) || s.contractDate;
      items.push({
        id: `rev-sub-${s.id}`,
        dedupKey: `SUB:${s.id}`,
        category: 'REVISION',
        audience: role === targetRole ? 'ACTIONABLE' : 'WATCH',
        ownerRole: targetRole,
        stageLabel:
          targetRole === 'site'
            ? 'ด่วนอันดับ 1 · รอ Site แก้ไขสัญญา'
            : 'ด่วนอันดับ 1 · รอ Office แก้ไขสัญญา',
        actorSummary: s.revisionRequestedBy
          ? `แจ้งแก้โดย: ${s.revisionRequestedBy}`
          : s.createdByRole === 'site'
          ? 'เปิดจากหน้างาน (Site)'
          : 'เปิดโดย Office',
        docKind: 'SUB',
        docNo: s.contractNo,
        title: `ด่วน! แก้ไขสัญญา ${s.contractNo}`,
        subtitle: `${s.contractor} · ${s.title}`,
        note:
          s.revisionNote ||
          (targetRole === 'site'
            ? 'ถูกส่งกลับให้หน้างานแก้ไขรายละเอียด/ราคาแล้วส่งตรวจใหม่'
            : 'Admin ส่งกลับให้ Office ตรวจแก้เงื่อนไขสัญญาก่อนอนุมัติ'),
        severity: 'danger',
        section: 'subcontracts',
        docId: s.id,
        dateLabel: formatThaiDate(s.contractDate),
        referenceIsoDate: refDate,
        agingDays: calcAgingDays(refDate, todayIso),
        isUrgent: true,
      });
    });

  // DO revisions (Site fixes; Admin watches)
  if (role === 'site' || role === 'admin') {
    deliveryOrders
      .filter((d) => getDoVerificationStatus(d) === 'REVISION_REQUIRED')
      .forEach((d) => {
        const refDate = d.savedAt || d.deliveryDate;
        items.push({
          id: `rev-do-${d.id}`,
          dedupKey: `DO:${d.id}`,
          category: 'REVISION',
          audience: role === 'site' ? 'ACTIONABLE' : 'WATCH',
          ownerRole: 'site',
          stageLabel: 'รอ Site แก้ไข DO',
          actorSummary: d.createdByRole === 'site' ? 'ผู้เปิดบิล: หน้างาน (Site)' : 'ผู้เปิดบิล: ออฟฟิศ',
          docKind: 'DO',
          docNo: d.receiptNo,
          title: `DO ${d.receiptNo} (${getTrackLabel(d.materialTrack)})`,
          subtitle: `${d.supplier}${d.orderNo ? ` · PO ${d.orderNo}` : ''}`,
          note: d.revisionNote || 'Office ส่งกลับแก้ไขข้อมูลรับของหน้างาน',
          severity: 'danger',
          section: getDoSection(d.materialTrack),
          docId: d.id,
          dateLabel: formatThaiDate(d.deliveryDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
        });
      });
  }

  // DED revisions (Site fixes; Admin watches)
  if (role === 'site' || role === 'admin') {
    deductionDocs
      .filter((d) => d.status === 'REVISION_REQUIRED')
      .forEach((d) => {
        const refDate = d.deductDate || d.createdAt?.slice(0, 10);
        items.push({
          id: `rev-ded-${d.id}`,
          dedupKey: `DED:${d.id}`,
          category: 'REVISION',
          audience: role === 'site' ? 'ACTIONABLE' : 'WATCH',
          ownerRole: 'site',
          stageLabel: 'รอ Site แก้ไขชุดหัก',
          actorSummary: d.createdByRole === 'site' ? 'ผู้เปิดชุด: หน้างาน (Site)' : 'ผู้เปิดชุด: ออฟฟิศ',
          docKind: 'DED',
          docNo: d.docNo,
          title: `ใบหักผู้รับเหมา ${d.docNo}`,
          subtitle: `${d.contractor} · งวด ${d.deductPeriod}`,
          note: d.revisionNote || 'Office ส่งกลับแก้ไขชุดหักผู้รับเหมา',
          severity: 'danger',
          section: 'contractor_deduct',
          docId: d.id,
          dateLabel: formatThaiDate(d.deductDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
        });
      });
  }

  // QC Defect & Revision (Site fixes; Office/Admin watch)
  if (role === 'site' || role === 'admin' || role === 'office') {
    siteInspections
      .filter((i) => i.status === 'DEFECT')
      .forEach((i) => {
        const refDate = i.updatedAt?.slice(0, 10) || i.inspectionDate;
        items.push({
          id: `rev-qc-${i.id}`,
          dedupKey: `QC:${i.id}`,
          category: 'REVISION',
          audience: role === 'site' ? 'ACTIONABLE' : 'WATCH',
          ownerRole: 'site',
          stageLabel: 'รอ Site แก้ไข Defect',
          actorSummary: `ผู้ตรวจหน้างาน: ${i.inspectorName || '-'}`,
          docKind: 'QC',
          docNo: i.inspectionNo,
          title: `QC ${i.inspectionNo} ติด Defect`,
          subtitle: `${i.contractNo} · ${i.contractor}`,
          note: i.defectNote || 'ไม่ผ่านเกณฑ์ QC หน้างาน รอแก้ไขและส่งตรวจใหม่',
          severity: 'danger',
          section: 'site_inspections',
          docId: i.id,
          dateLabel: formatThaiDate(i.inspectionDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
        });
      });

    siteInspections
      .filter((i) => i.status === 'REVISION_REQUIRED')
      .forEach((i) => {
        const refDate = i.revisionRequestedAt?.slice(0, 10) || i.inspectionDate;
        items.push({
          id: `rev-qc-info-${i.id}`,
          dedupKey: `QC:${i.id}`,
          category: 'REVISION',
          audience: role === 'site' ? 'ACTIONABLE' : 'WATCH',
          ownerRole: 'site',
          stageLabel: 'รอ Site แก้ไขข้อมูล QC',
          actorSummary: i.revisionRequestedBy
            ? `แจ้งแก้ไขโดย: ${i.revisionRequestedBy}`
            : `ผู้ตรวจหน้างาน: ${i.inspectorName || '-'}`,
          docKind: 'QC',
          docNo: i.inspectionNo,
          title: `แจ้งแก้ไข QC ${i.inspectionNo}`,
          subtitle: `${i.contractNo} · ${i.contractor}`,
          note: i.revisionNote || 'Office/Admin ส่งกลับแก้ไขข้อมูลหรือรูปถ่ายในใบ QC',
          severity: 'danger',
          section: 'site_inspections',
          docId: i.id,
          dateLabel: formatThaiDate(i.inspectionDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
        });
      });

    siteInspections
      .filter((i) => Boolean(i.attachmentRequestNote))
      .forEach((i) => {
        const refDate = i.attachmentRequestedAt?.slice(0, 10) || i.inspectionDate;
        items.push({
          id: `att-qc-${i.id}`,
          dedupKey: `QC-ATT:${i.id}`,
          category: 'REVISION',
          audience: role === 'site' ? 'ACTIONABLE' : 'WATCH',
          ownerRole: 'site',
          stageLabel: 'รอแนบไฟล์ QC เพิ่ม (Append-Only)',
          actorSummary: i.attachmentRequestedBy
            ? `ขอเพิ่มโดย: ${i.attachmentRequestedBy}`
            : `ผู้ตรวจหน้างาน: ${i.inspectorName || '-'}`,
          docKind: 'QC',
          docNo: i.inspectionNo,
          title: `ขอรูป/เอกสารเพิ่ม QC ${i.inspectionNo}`,
          subtitle: `${i.contractNo} · ${i.contractor}`,
          note: i.attachmentRequestNote || 'ขอเอกสารวิศวะ/ภาพถ่ายหน้างานเพิ่มเติม',
          severity: 'warn',
          section: 'site_inspections',
          docId: i.id,
          dateLabel: formatThaiDate(i.inspectionDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
        });
      });
  }

  // PO revisions (Site or Office fixes depending on revisionTargetRole; Admin watches)
  purchaseOrders
    .filter((po) => getPoApprovalStatus(po) === 'REVISION_REQUIRED')
    .forEach((po) => {
      const targetRole = getPoRevisionTargetRole(po);
      if (role === 'site' && targetRole !== 'site') return;
      const refDate = po.orderDate;
      items.push({
        id: `rev-po-${po.id}`,
        dedupKey: `PO:${po.id}`,
        category: 'REVISION',
        audience: role === targetRole ? 'ACTIONABLE' : 'WATCH',
        ownerRole: targetRole,
        stageLabel: targetRole === 'site' ? 'รอ Site แก้ไข PO หน้างาน' : 'รอ Office แก้ไข PO',
        actorSummary:
          po.createdByRole === 'site'
            ? `เปิดจากหน้างาน · ผู้ขอซื้อ: ${po.requester || '-'}`
            : `ผู้ขอซื้อ: ${po.requester || '-'}`,
        docKind: 'PO',
        docNo: po.orderNo,
        title: `PO ${po.orderNo} (${getTrackLabel(po.materialTrack)})`,
        subtitle: po.supplier,
        note:
          po.revisionNote ||
          (targetRole === 'site'
            ? 'ถูกส่งกลับให้หน้างานแก้ไขใบสั่งซื้อและส่งตรวจใหม่'
            : 'Admin ส่งกลับให้ฝ่ายจัดซื้อแก้ไข PO'),
        severity: 'danger',
        section: 'po',
        docId: po.id,
        dateLabel: formatThaiDate(po.orderDate),
        referenceIsoDate: refDate,
        agingDays: calcAgingDays(refDate, todayIso),
      });
    });

  // Office revisions from Admin (Billing, IPC)
  if (role === 'office' || role === 'admin') {

    billingDocs
      .filter((b) => b.status === 'แจ้งแก้ไข')
      .forEach((b) => {
        const refDate = b.revisionRequestedAt?.slice(0, 10) || b.receivedDate || b.billDate;
        items.push({
          id: `rev-bill-${b.id}`,
          dedupKey: `BILL:${b.id}`,
          category: 'REVISION',
          audience: role === 'office' ? 'ACTIONABLE' : 'WATCH',
          ownerRole: 'office',
          stageLabel: 'รอ Office แก้ไขวางบิล',
          actorSummary: b.revisionRequestedBy
            ? `ตีกลับโดย: ${b.revisionRequestedBy}`
            : 'Admin ตีกลับแก้ไข',
          docKind: 'BILLING',
          docNo: b.docNo,
          title: `วางบิล ${b.docNo}`,
          subtitle: `${b.supplier} · ยอดสุทธิ ${formatCurrency(b.totalNet)}`,
          note: b.revisionNote || 'ถูกตีกลับแจ้งแก้ไขชุดวางบิล',
          severity: 'danger',
          section: 'billing_audit',
          docId: b.id,
          dateLabel: formatThaiDate(b.billDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
        });
      });

    ipcDocs
      .filter((ipc) => ipc.status === 'REVISION_REQUIRED')
      .forEach((ipc) => {
        const refDate = ipc.revisionRequestedAt?.slice(0, 10) || ipc.ipcDate;
        items.push({
          id: `rev-ipc-${ipc.id}`,
          dedupKey: `IPC:${ipc.id}`,
          category: 'REVISION',
          audience: role === 'office' ? 'ACTIONABLE' : 'WATCH',
          ownerRole: 'office',
          stageLabel: 'รอ Office แก้ไข IPC',
          actorSummary: ipc.revisionRequestedBy
            ? `ตีกลับโดย: ${ipc.revisionRequestedBy}`
            : 'Admin ตีกลับแก้ไข',
          docKind: 'IPC',
          docNo: ipc.docNo,
          title: `ใบเบิกงวด ${ipc.docNo}`,
          subtitle: `${ipc.contractNo} · ${ipc.payeeName}`,
          note: ipc.revisionNote || 'ถูกตีกลับแจ้งแก้ไขใบเบิกงวด',
          severity: 'danger',
          section: 'ipc_payments',
          docId: ipc.id,
          dateLabel: formatThaiDate(ipc.ipcDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
        });
      });
  }

  // ------------------------------------------------------------------
  // 2. VERIFY (รอตรวจสอบ & เดินเรื่องต่อ)
  // ------------------------------------------------------------------
  // Purchase Requisitions (PR) waiting for Office/Account to issue Express PO
  purchaseRequisitions
    .filter((pr) => pr.status === 'PENDING_PO')
    .forEach((pr) => {
      const refDate = pr.requestDate;
      items.push({
        id: `ver-pr-${pr.id}`,
        dedupKey: `PR:${pr.id}`,
        category: 'VERIFY',
        audience: role === 'office' ? 'ACTIONABLE' : 'WATCH',
        ownerRole: 'office',
        stageLabel: 'รอ Office ลงเลข PO (ระบบบัญชี)',
        actorSummary: `ผู้ขอซื้อ: ${pr.requester || '-'}`,
        docKind: 'PR',
        docNo: pr.prNo,
        title: `ใบขอสั่งซื้อ PR ${pr.prNo} (${getTrackLabel(pr.materialTrack)})`,
        subtitle: pr.suggestedSupplier
          ? `ร้านค้าเบื้องต้น: ${pr.suggestedSupplier}`
          : 'ยังไม่ระบุร้านค้าเบื้องต้น',
        note:
          role === 'site'
            ? 'ส่งใบขอสั่งซื้อแล้ว · สามารถรับ DO ล่วงหน้าผูก PR นี้ได้ทันทีระหว่างรอเลข PO'
            : 'รอฝ่ายจัดซื้อ/บัญชีเลือก PR ไปลงเลข PO (เช่น Express หรือโปรแกรมบัญชีอื่น) และส่งกลับมาผูกระบบ',
        severity: 'info',
        section: role === 'site' ? 'pr' : 'express_po',
        docId: pr.id,
        dateLabel: formatThaiDate(pr.requestDate),
        referenceIsoDate: refDate,
        agingDays: calcAgingDays(refDate, todayIso),
      });
    });

  // DO awaiting Office check
  deliveryOrders
    .filter((d) => getDoVerificationStatus(d) === 'PENDING_OFFICE_CHECK')
    .forEach((d) => {
      const refDate = d.savedAt || d.deliveryDate;
      items.push({
        id: `ver-do-${d.id}`,
        dedupKey: `DO:${d.id}`,
        category: 'VERIFY',
        audience: role === 'office' ? 'ACTIONABLE' : 'WATCH',
        ownerRole: 'office',
        stageLabel: 'รอ Office ตรวจรับ DO',
        actorSummary: d.createdByRole === 'site' ? 'ผู้ส่งบิล: หน้างาน (Site)' : 'ผู้ส่งบิล: ออฟฟิศ',
        docKind: 'DO',
        docNo: d.receiptNo,
        title: `ตรวจรับ DO ${d.receiptNo} (${getTrackLabel(d.materialTrack)})`,
        subtitle: `${d.supplier}${d.orderNo ? ` · PO ${d.orderNo}` : ''}`,
        note:
          role === 'site'
            ? 'ส่งข้อมูลแล้ว รอฝ่ายออฟฟิศตรวจสอบ'
            : 'หน้างานลงรับเข้าแล้ว รอ Office ตรวจจำนวน/ราคา',
        severity: 'info',
        section: getDoSection(d.materialTrack),
        docId: d.id,
        dateLabel: formatThaiDate(d.deliveryDate),
        referenceIsoDate: refDate,
        agingDays: calcAgingDays(refDate, todayIso),
      });
    });

  // DED awaiting Office verify (DRAFT / DRAFT_SITE)
  deductionDocs
    .filter((d) => d.status === 'DRAFT_SITE' || d.status === 'DRAFT')
    .forEach((d) => {
      const refDate = d.deductDate || d.createdAt?.slice(0, 10);
      items.push({
        id: `ver-ded-${d.id}`,
        dedupKey: `DED:${d.id}`,
        category: 'VERIFY',
        audience: role === 'office' || (role === 'admin' && d.status === 'DRAFT') ? 'ACTIONABLE' : 'WATCH',
        ownerRole: 'office',
        stageLabel: d.status === 'DRAFT' ? 'แบบร่าง DED รอยืนยันยอด' : 'รอ Office ยืนยันยอด DED',
        actorSummary: d.createdByRole === 'site' ? 'ผู้เปิดชุด: หน้างาน (Site)' : 'ผู้เปิดชุด: ออฟฟิศ',
        docKind: 'DED',
        docNo: d.docNo,
        title: `${d.status === 'DRAFT' ? 'แบบร่าง DED' : 'ตรวจยืนยันยอด DED'} ${d.docNo}`,
        subtitle: showFinancials
          ? `${d.contractor} · เสนอหัก ${formatCurrency(d.agreedTotal)}`
          : `${d.contractor} · งวด ${d.deductPeriod}`,
        note:
          d.status === 'DRAFT'
            ? 'แบบร่างใบหักผู้รับเหมา — แก้ไขรายการเพิ่มเติมหรือกดยืนยันยอดเมื่อพร้อมเข้า IPC'
            : role === 'site'
            ? 'ส่งคำขอหักแล้ว รอ Office ตรวจยืนยันยอดก่อนดึงเข้า IPC'
            : 'Site ส่งขอหักผู้รับเหมา รอ Office ตรวจราคา/ล็อกยอด',
        severity: 'info',
        section: 'contractor_deduct',
        docId: d.id,
        dateLabel: formatThaiDate(d.deductDate),
        referenceIsoDate: refDate,
        agingDays: calcAgingDays(refDate, todayIso),
      });
    });

  // Priority #1: Subcontract waiting Office review (or Site watch)
  if (role === 'office' || role === 'admin') {
    subcontracts
      .filter((s) => isSubcontractPendingOfficeReview(s))
      .forEach((s) => {
        const refDate = s.submittedAt?.slice(0, 10) || s.contractDate;
        items.push({
          id: `ver-sub-${s.id}`,
          dedupKey: `SUB:${s.id}`,
          category: 'VERIFY',
          audience: role === 'office' ? 'ACTIONABLE' : 'WATCH',
          ownerRole: 'office',
          stageLabel: 'ด่วนอันดับ 1 · รอ Office ตรวจยืนยันสัญญา',
          actorSummary:
            s.createdByRole === 'site'
              ? 'เปิดสัญญาจากหน้างาน (Site)'
              : 'สร้างโดย Office',
          docKind: 'SUB',
          docNo: s.contractNo,
          title: `ด่วน! ตรวจสัญญา ${s.contractNo}`,
          subtitle: `${s.contractor} · ${s.title}`,
          note: 'งานด่วนหน้างาน — รอ Office ตรวจราคา/เงื่อนไขภาษีแล้วกดยืนยันส่ง Admin ก่อนพิมพ์สัญญา',
          severity: 'danger',
          section: 'subcontracts',
          docId: s.id,
          dateLabel: formatThaiDate(s.contractDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
          isUrgent: true,
        });
      });
  } else {
    subcontracts
      .filter((s) => s.status === 'PENDING_APPROVAL')
      .forEach((s) => {
        const refDate = s.officeReviewedAt?.slice(0, 10) || s.submittedAt?.slice(0, 10) || s.contractDate;
        items.push({
          id: `ver-sub-watch-${s.id}`,
          dedupKey: `SUB:${s.id}`,
          category: 'VERIFY',
          audience: 'WATCH',
          ownerRole: s.officeReviewedBy ? 'admin' : 'office',
          stageLabel: s.officeReviewedBy
            ? 'ด่วนอันดับ 1 · รอ Admin อนุมัติสัญญา'
            : 'ด่วนอันดับ 1 · รอ Office ตรวจยืนยันสัญญา',
          actorSummary: s.officeReviewedBy
            ? `Office ตรวจแล้ว (${s.officeReviewedBy})`
            : 'ส่งจากหน้างาน (Site)',
          docKind: 'SUB',
          docNo: s.contractNo,
          title: `สัญญา ${s.contractNo}`,
          subtitle: `${s.contractor} · ${s.title}`,
          note: s.officeReviewedBy
            ? 'Office ตรวจยืนยันแล้ว · รอ Admin อนุมัติให้พิมพ์สัญญา'
            : 'ส่งเข้าระบบแล้ว · รอ Office & Admin ตรวจยืนยันก่อนพิมพ์สัญญา',
          severity: 'warn',
          section: 'subcontracts',
          docId: s.id,
          dateLabel: formatThaiDate(s.contractDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
          isUrgent: true,
        });
      });
  }

  // QC awaiting Office preliminary check (for Office) or waiting Office/Admin (for Site)
  if (role === 'office' || role === 'admin') {
    siteInspections
      .filter((i) => i.status === 'PENDING_APPROVAL' && !i.officeReviewedBy)
      .forEach((i) => {
        const refDate = i.inspectionDate;
        items.push({
          id: `ver-qc-${i.id}`,
          dedupKey: `QC:${i.id}`,
          category: 'VERIFY',
          audience: role === 'office' ? 'ACTIONABLE' : 'WATCH',
          ownerRole: 'office',
          stageLabel: 'รอ Office ตรวจเอกสาร QC',
          actorSummary: `ผู้ตรวจหน้างาน: ${i.inspectorName || '-'}`,
          docKind: 'QC',
          docNo: i.inspectionNo,
          title: `ตรวจเอกสาร QC ${i.inspectionNo}`,
          subtitle: `${i.contractNo} · ${i.contractor}`,
          note: 'หน้างานส่งตรวจรับงานผู้รับเหมา รอ Office ตรวจเอกสาร/รูปถ่ายก่อนส่ง Admin',
          severity: 'info',
          section: 'site_inspections',
          docId: i.id,
          dateLabel: formatThaiDate(i.inspectionDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
        });
      });
  } else {
    // Site sees all PENDING_APPROVAL QC as Watch
    siteInspections
      .filter((i) => i.status === 'PENDING_APPROVAL')
      .forEach((i) => {
        const refDate = i.officeReviewedAt?.slice(0, 10) || i.inspectionDate;
        items.push({
          id: `ver-qc-watch-${i.id}`,
          dedupKey: `QC:${i.id}`,
          category: 'VERIFY',
          audience: 'WATCH',
          ownerRole: i.officeReviewedBy ? 'admin' : 'office',
          stageLabel: i.officeReviewedBy ? 'รอ Admin อนุมัติ QC' : 'รอ Office ตรวจเอกสาร QC',
          actorSummary: i.officeReviewedBy
            ? `ผู้ตรวจหน้างาน: ${i.inspectorName || '-'} · Office ตรวจแล้ว`
            : `ผู้ตรวจหน้างาน: ${i.inspectorName || '-'}`,
          docKind: 'QC',
          docNo: i.inspectionNo,
          title: `QC ${i.inspectionNo}`,
          subtitle: `${i.contractNo} · ${i.contractor}`,
          note: i.officeReviewedBy
            ? 'Office ตรวจเอกสารแล้ว · รอ Admin อนุมัติ'
            : 'ส่งแล้ว · รอ Office ตรวจเอกสาร QC',
          severity: 'info',
          section: 'site_inspections',
          docId: i.id,
          dateLabel: formatThaiDate(i.inspectionDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
        });
      });
  }

  // QC DRAFT (awaiting creator to complete photos/checklist and submit)
  siteInspections
    .filter((i) => i.status === 'DRAFT')
    .forEach((i) => {
      const owner: UserRole = i.createdByRole || 'site';
      const canShowForRole = role !== 'site' || owner === 'site';
      if (!canShowForRole) return;
      const refDate = i.updatedAt?.slice(0, 10) || i.inspectionDate;
      const photoCount = i.sitePhotos?.length || 0;
      items.push({
        id: `draft-qc-${i.id}`,
        dedupKey: `QC:${i.id}`,
        category: 'VERIFY',
        audience: role === owner ? 'ACTIONABLE' : 'WATCH',
        ownerRole: owner,
        stageLabel: 'แบบร่าง QC (ยังไม่ส่งตรวจ)',
        actorSummary: `ผู้ตรวจหน้างาน: ${i.inspectorName || '-'} · รูป ${photoCount}/6`,
        docKind: 'QC',
        docNo: i.inspectionNo,
        title: `แบบร่าง QC ${i.inspectionNo}`,
        subtitle: `${i.contractNo} · ${i.contractor}`,
        note: 'ยังไม่กดส่งตรวจ (ยังแก้ไข/แนบรูปหน้างานเพิ่มเติมได้)',
        severity: 'info',
        section: 'site_inspections',
        docId: i.id,
        dateLabel: formatThaiDate(i.inspectionDate),
        referenceIsoDate: refDate,
        agingDays: calcAgingDays(refDate, todayIso),
      });
    });

  // Office + Admin operational handoffs (hidden from Site)
  if (showFinancials) {
    // Express RR awaiting recording
    billingDocs
      .filter(
        (b) =>
          b.status === 'แบบร่าง' ||
          (b.status === 'ตรวจครบแล้ว' && !(b.rrNo || '').trim())
      )
      .forEach((b) => {
        const refDate = b.receivedDate || b.billDate;
        items.push({
          id: `ver-rr-${b.id}`,
          dedupKey: `BILL:${b.id}`,
          category: 'VERIFY',
          audience: role === 'office' ? 'ACTIONABLE' : 'WATCH',
          ownerRole: 'office',
          stageLabel: 'รอ Office ลงเลขรับ (RR)',
          actorSummary: `คู่ค้า: ${b.supplier}`,
          docKind: 'BILLING',
          docNo: b.docNo,
          title: `ลงเลขรับบัญชี (RR) · ${b.docNo}`,
          subtitle: `${b.supplier} · ${formatCurrency(b.totalNet)}`,
          note: 'ใบวางบิลรอลงเลข RR จากโปรแกรมบัญชี (เช่น Express หรือโปรแกรมอื่น) ก่อนตรวจชุดวางบิล',
          severity: 'info',
          section: 'express_rr',
          docId: b.id,
          dateLabel: formatThaiDate(b.billDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
        });
      });

    // Approved QC waiting for Office to open draft IPC
    siteInspections
      .filter((i) => i.status === 'APPROVED' && !linkedInspIdsInIpc.has(i.id))
      .forEach((i) => {
        const refDate = i.approvedAt?.slice(0, 10) || i.inspectionDate;
        items.push({
          id: `ver-qc-to-ipc-${i.id}`,
          dedupKey: `QC:${i.id}`,
          category: 'VERIFY',
          audience: role === 'office' ? 'ACTIONABLE' : 'WATCH',
          ownerRole: 'office',
          stageLabel: 'รอ Office เปิดร่าง IPC',
          actorSummary: `อนุมัติ QC: ${i.approvedBy || 'Admin'} · ผู้ตรวจ: ${i.inspectorName || '-'}`,
          docKind: 'QC',
          docNo: i.inspectionNo,
          title: `เปิดร่าง IPC จาก ${i.inspectionNo}`,
          subtitle: `${i.contractNo} · ${i.contractor}`,
          note: 'QC ผ่านอนุมัติแล้ว รอสร้างแบบร่างใบเบิกงวด (IPC)',
          severity: 'info',
          section: 'site_inspections',
          docId: i.id,
          dateLabel: formatThaiDate(i.inspectionDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
        });
      });

    // Quick-added site partners awaiting Master approval
    partners
      .filter((p) => p.source === 'SITE_QUICK')
      .forEach((p) => {
        const refDate = p.createdAt?.slice(0, 10);
        items.push({
          id: `ver-ptn-${p.id}`,
          dedupKey: `PARTNER:${p.id}`,
          category: 'VERIFY',
          audience: role === 'office' ? 'ACTIONABLE' : 'WATCH',
          ownerRole: 'office',
          stageLabel: 'รอ Office รับรองคู่ค้าหน้างาน',
          actorSummary: 'เพิ่มชื่อด่วนจากหน้างาน (Site)',
          docKind: 'PARTNER',
          docNo: p.vendorCode || 'SITE-QUICK',
          title: `รับรองคู่ค้าหน้างาน: ${p.name}`,
          subtitle: `บทบาท: ${p.roles.join(', ')}`,
          note: 'หน้างานเพิ่มชื่อด่วน รอตรวจสอบ/รวมชื่อซ้ำ/กรอก Tax & บัญชีรับเงิน',
          severity: 'info',
          section: 'partners',
          docId: p.id,
          dateLabel: refDate ? formatThaiDate(refDate) : undefined,
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
        });
      });
  }

  // ------------------------------------------------------------------
  // 3. APPROVAL (รออนุมัติ — Admin actionable; Office watches; Site hidden)
  // ------------------------------------------------------------------
  if (showFinancials) {
    // Priority #1: Urgent Subcontract approvals
    subcontracts
      .filter((s) => s.status === 'PENDING_APPROVAL')
      .forEach((s) => {
        const waitingOffice = isSubcontractPendingOfficeReview(s);
        const refDate = s.officeReviewedAt?.slice(0, 10) || s.submittedAt?.slice(0, 10) || s.contractDate;
        items.push({
          id: `app-sub-${s.id}`,
          dedupKey: `SUB:${s.id}`,
          category: 'APPROVAL',
          audience: role === 'admin' ? 'ACTIONABLE' : 'WATCH',
          ownerRole: waitingOffice ? 'office' : 'admin',
          stageLabel: waitingOffice
            ? 'ด่วนอันดับ 1 · รอตรวจ/อนุมัติสัญญา (Site ส่งด่วน)'
            : 'ด่วนอันดับ 1 · รอ Admin อนุมัติสัญญา',
          actorSummary: waitingOffice
            ? `เปิดจากหน้างาน (${s.createdByRole || 'site'}) · รอ Office/Admin`
            : `Office ตรวจแล้ว (${s.officeReviewedBy || 'Office'})`,
          docKind: 'SUB',
          docNo: s.contractNo,
          title: `ด่วน! อนุมัติสัญญา ${s.contractNo}`,
          subtitle: `${s.contractor} · ${s.title}`,
          note: waitingOffice
            ? 'หน้างานบันทึกสัญญาเร่งด่วน — รอ Office ตรวจยืนยัน หรือ Admin กดอนุมัติด่วนเพื่อปลดล็อกพิมพ์สัญญาได้ทันที'
            : 'Office ตรวจยืนยันแล้ว · รอ Admin อนุมัติเปิดใช้งาน (ACTIVE) และปลดล็อกพิมพ์สัญญา',
          severity: 'danger',
          section: 'subcontracts',
          docId: s.id,
          dateLabel: formatThaiDate(s.contractDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
          isUrgent: true,
        });
      });

    // PO bottleneck removed: Express PO issued by Office/Admin is immediately active.
    // Billing / IPC pre-payment checks remain the core Admin approval stage.

    billingDocs
      .filter((b) => b.status === 'รอตรวจ (มี RR)')
      .forEach((b) => {
        const refDate = b.rrDate || b.receivedDate || b.billDate;
        items.push({
          id: `app-bill-${b.id}`,
          dedupKey: `BILL:${b.id}`,
          category: 'APPROVAL',
          audience: role === 'admin' ? 'ACTIONABLE' : 'WATCH',
          ownerRole: 'admin',
          stageLabel: 'รอ Admin ตรวจรับวางบิล (มี RR)',
          actorSummary: `ลง RR โดย Office · เลขที่ ${b.rrNo || '-'}`,
          docKind: 'BILLING',
          docNo: b.docNo,
          title: `อนุมัติวางบิล ${b.docNo}`,
          subtitle: `${b.supplier} · RR ${b.rrNo || '-'} · ${formatCurrency(b.totalNet)}`,
          note:
            role === 'admin'
              ? 'บันทึก RR แล้ว รอตรวจยืนยันพร้อมจ่ายหรือแจ้งแก้ไข'
              : 'ลง RR แล้ว รอ Admin ตรวจรับวางบิล',
          severity: 'info',
          section: 'billing_audit',
          docId: b.id,
          dateLabel: formatThaiDate(b.billDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
        });
      });

    siteInspections
      .filter((i) => i.status === 'PENDING_APPROVAL')
      .forEach((i) => {
        const refDate = i.officeReviewedAt?.slice(0, 10) || i.inspectionDate;
        items.push({
          id: `app-qc-${i.id}`,
          dedupKey: `QC:${i.id}`,
          category: 'APPROVAL',
          audience: role === 'admin' ? 'ACTIONABLE' : 'WATCH',
          ownerRole: i.officeReviewedBy ? 'admin' : 'office',
          stageLabel: i.officeReviewedBy
            ? 'รอ Admin อนุมัติ QC'
            : 'รอ Office ตรวจเอกสาร QC',
          actorSummary: i.officeReviewedBy
            ? `ผู้ตรวจหน้างาน: ${i.inspectorName || '-'} · Office ตรวจแล้ว (${i.officeReviewedBy})`
            : `ผู้ตรวจหน้างาน: ${i.inspectorName || '-'}`,
          docKind: 'QC',
          docNo: i.inspectionNo,
          title: `อนุมัติ QC ${i.inspectionNo}`,
          subtitle: `${i.contractNo} · ${i.contractor}`,
          note: i.officeReviewedBy
            ? `Office ตรวจเอกสารแล้ว (${i.officeReviewedBy}) · พร้อมอนุมัติเบิก IPC`
            : 'รอ Office ตรวจเอกสาร QC หรืออนุมัติโดยตรงจาก Admin',
          severity: i.officeReviewedBy ? 'info' : 'warn',
          section: 'site_inspections',
          docId: i.id,
          dateLabel: formatThaiDate(i.inspectionDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
        });
      });

    ipcDocs
      .filter((ipc) => ipc.status === 'DRAFT')
      .forEach((ipc) => {
        const refDate = ipc.verifiedPrintAt?.slice(0, 10) || ipc.ipcDate;
        items.push({
          id: `app-ipc-${ipc.id}`,
          dedupKey: `IPC:${ipc.id}`,
          category: 'APPROVAL',
          audience: role === 'admin' ? 'ACTIONABLE' : 'WATCH',
          ownerRole: 'admin',
          stageLabel: 'รอ Admin อนุมัติร่าง IPC',
          actorSummary: ipc.isPrintVerified
            ? `ตรวจ Pre-Print: ${ipc.verifiedPrintBy || 'Office'}`
            : 'ผู้จัดทำ: ออฟฟิศ (Office)',
          docKind: 'IPC',
          docNo: ipc.docNo,
          title: `อนุมัติใบเบิกงวด ${ipc.docNo}`,
          subtitle: `${ipc.contractNo} · ${ipc.payeeName} · สุทธิ ${formatCurrency(ipc.netPayable)}`,
          note: ipc.isPrintVerified
            ? 'ตรวจ Pre-Print Audit ครบแล้ว รอ Admin อนุมัติจ่าย'
            : 'แบบร่าง IPC รอตรวจ Pre-Print & อนุมัติเข้าคิวจ่ายเงิน',
          severity: 'info',
          section: 'ipc_payments',
          docId: ipc.id,
          dateLabel: formatThaiDate(ipc.ipcDate),
          referenceIsoDate: refDate,
          agingDays: calcAgingDays(refDate, todayIso),
        });
      });
  }

  // ------------------------------------------------------------------
  // 4. ANOMALY (เอกสารผิดปกติระดับ Exception — กรองตาม Role & ไม่ปนคิวงานหลัก)
  // ------------------------------------------------------------------
  // 4.1 Stone weight shortage > 1%
  deliveryOrders
    .filter((d) => isStoneWeightShortAlert(d))
    .forEach((d) => {
      const refDate = d.savedAt || d.deliveryDate;
      items.push({
        id: `anom-stone-${d.id}`,
        category: 'ANOMALY',
        audience: 'ACTIONABLE',
        ownerRole: showFinancials ? 'office' : 'site',
        stageLabel: 'ผิดปกติ · น้ำหนักหิน-ทรายขาด',
        docKind: 'DO',
        docNo: d.receiptNo,
        title: `ตั๋วชั่งหิน-ทรายขาดเกิน 1% · ${d.receiptNo}`,
        subtitle: `${d.supplier} · ทะเบียน ${d.stoneInfo?.truckPlate || '-'}`,
        note: showFinancials
          ? `น้ำหนักขาด ${formatNumber(Math.abs(d.stoneInfo?.weightDiff || 0), 2)} (${formatNumber(
              Math.abs(d.stoneInfo?.weightDiffPct || 0),
              2
            )}%) — ควรใช้ฐานน้ำหนักชั่งตอนวางบิล FRT`
          : `น้ำหนักขาด ${formatNumber(Math.abs(d.stoneInfo?.weightDiff || 0), 2)} (${formatNumber(
              Math.abs(d.stoneInfo?.weightDiffPct || 0),
              2
            )}%) — กรุณาเช็คตาชั่งหน้างาน/แนบหลักฐาน`,
        severity: 'warn',
        section: 'do_stone',
        docId: d.id,
        dateLabel: formatThaiDate(d.deliveryDate),
        referenceIsoDate: refDate,
        agingDays: calcAgingDays(refDate, todayIso),
      });
    });

  // 4.2 PO Over-receipt / Line mismatch / Price variance (Site: NO price variance & goes to 'po')
  purchaseOrders.forEach((po) => {
    const stats = computePoStats(po, deliveryOrders, billingDocs);
    const hasQtyOrLineIssue = stats.status === 'เกิน' || stats.hasLineMismatch;
    const hasPriceIssue = showFinancials && stats.hasPriceVariance;
    if (!hasQtyOrLineIssue && !hasPriceIssue) return;

    const reasons: string[] = [];
    if (stats.status === 'เกิน') reasons.push('รับเกินจำนวนสั่ง PO');
    if (stats.hasLineMismatch) reasons.push('รายการสินค้าไม่ตรง PO');
    if (hasPriceIssue) reasons.push('ราคา DO ≠ PO');

    items.push({
      id: `anom-po-${po.id}`,
      category: 'ANOMALY',
      audience: 'ACTIONABLE',
      ownerRole: showFinancials ? 'office' : 'site',
      stageLabel: 'ผิดปกติ · ตรวจเทียบ PO',
      actorSummary: `ผู้ขอซื้อ: ${po.requester || '-'}`,
      docKind: 'PO',
      docNo: po.orderNo,
      title: `PO ${po.orderNo} ผิดปกติ`,
      subtitle: `${po.supplier} · รับแล้ว ${stats.billCount} DO`,
      note: reasons.join(' · '),
      severity: 'danger',
      section: showFinancials ? 'po_matrix' : 'po',
      docId: showFinancials ? undefined : po.id,
      matrixPoId: showFinancials ? po.id : undefined,
      dateLabel: formatThaiDate(po.orderDate),
      referenceIsoDate: po.orderDate,
      agingDays: calcAgingDays(po.orderDate, todayIso),
    });
  });

  // 4.3 BOQ > 100%
  boqItems.forEach((b) => {
    const st = computeBoqStats(b, deliveryOrders);
    if (st.status !== 'เกิน BOQ') return;
    items.push({
      id: `anom-boq-${b.id}`,
      category: 'ANOMALY',
      audience: 'ACTIONABLE',
      ownerRole: 'office',
      stageLabel: 'ผิดปกติ · เกินแผน BOQ',
      docKind: 'BOQ',
      docNo: b.itemCode || b.category,
      title: `เบิกเกินแผน BOQ · ${b.description}`,
      subtitle: `หมวด ${b.category}`,
      note: `รับแล้ว ${formatNumber(st.receivedQty)} / แผน ${formatNumber(b.contractQty)} ${b.unit} (${formatNumber(st.percentUsed)}%)`,
      severity: 'danger',
      section: 'boq',
    });
  });

  // 4.4 Financial-only anomalies (DED price variance & Overdue payments)
  if (showFinancials) {
    // Group DED variance by DED docNo so we don't spam multiple rows per DO
    const dedVarianceMap = new Map<
      string,
      { docNo: string; contractor: string; dedId?: string; count: number; totalDelta: number }
    >();
    deliveryOrders.forEach((d) => {
      if (!d.deductDocNo) return;
      const v = getDoDeductVariance(d);
      if (!v.hasVariance) return;
      const matchedDed = dedByDocNo.get(d.deductDocNo);
      const cur = dedVarianceMap.get(d.deductDocNo) || {
        docNo: d.deductDocNo,
        contractor: matchedDed?.contractor || d.contractor || '-',
        dedId: matchedDed?.id,
        count: 0,
        totalDelta: 0,
      };
      cur.count += 1;
      cur.totalDelta = round2(cur.totalDelta + v.diffAmount);
      dedVarianceMap.set(d.deductDocNo, cur);
    });
    materialIssues.forEach((iss) => {
      if (!iss.deductDocNo) return;
      const v = getMaterialIssueDeductVariance(iss);
      if (!v.hasVariance) return;
      const matchedDed = dedByDocNo.get(iss.deductDocNo);
      const cur = dedVarianceMap.get(iss.deductDocNo) || {
        docNo: iss.deductDocNo,
        contractor: matchedDed?.contractor || iss.contractor || '-',
        dedId: matchedDed?.id,
        count: 0,
        totalDelta: 0,
      };
      cur.count += 1;
      cur.totalDelta = round2(cur.totalDelta + v.diffAmount);
      dedVarianceMap.set(iss.deductDocNo, cur);
    });

    dedVarianceMap.forEach((info) => {
      items.push({
        id: `anom-ded-${info.docNo}`,
        category: 'ANOMALY',
        audience: 'ACTIONABLE',
        ownerRole: 'office',
        stageLabel: 'ผิดปกติ · ยอดหักต่างจากราคาซื้อ',
        docKind: 'DED',
        docNo: info.docNo,
        title: `ยอดหัก ${info.docNo} ต่างจากราคาซื้อใหม่`,
        subtitle: `${info.contractor} · กระทบ ${info.count} รายการ`,
        note:
          info.totalDelta > 0
            ? `หักขาดไป ${formatCurrency(info.totalDelta)} — ควรออกใบหักเพิ่ม`
            : `หักเกินไป ${formatCurrency(Math.abs(info.totalDelta))} — ควรทำคืนผู้รับเหมา`,
        severity: 'warn',
        section: 'contractor_deduct',
        docId: info.dedId,
      });
    });

    // Overdue Billing / IPC / Monthly Expenses
    billingDocs
      .filter((b) => {
        if (b.status === 'จ่ายแล้ว') return false;
        const target = b.scheduledPayDate || b.dueDate;
        return Boolean(target && target < todayIso);
      })
      .forEach((b) => {
        const target = b.scheduledPayDate || b.dueDate;
        items.push({
          id: `anom-overdue-bill-${b.id}`,
          category: 'ANOMALY',
          audience: 'ACTIONABLE',
          ownerRole: 'office',
          stageLabel: 'ผิดปกติ · เลยกำหนดจ่ายวางบิล',
          docKind: 'BILLING',
          docNo: b.docNo,
          title: `วางบิลเลยกำหนดจ่าย · ${b.docNo}`,
          subtitle: `${b.supplier} · ${formatCurrency(round2(b.totalNet - b.whtAmount))}`,
          note: `กำหนดเดิม ${formatThaiDate(target)} · สถานะปัจจุบัน: ${b.status}`,
          severity: 'danger',
          section: b.status === 'ตรวจครบแล้ว' && b.rrNo ? 'payment' : 'expenses',
          docId: b.status === 'ตรวจครบแล้ว' && b.rrNo ? b.id : undefined,
          dateLabel: formatThaiDate(target),
          referenceIsoDate: target,
          agingDays: calcAgingDays(target, todayIso),
          isOverdue: true,
        });
      });

    ipcDocs
      .filter((ipc) => {
        if (ipc.status !== 'APPROVED') return false;
        const target = ipc.scheduledPayDate || ipc.dueDate;
        return Boolean(target && target < todayIso);
      })
      .forEach((ipc) => {
        const target = ipc.scheduledPayDate || ipc.dueDate;
        items.push({
          id: `anom-overdue-ipc-${ipc.id}`,
          category: 'ANOMALY',
          audience: 'ACTIONABLE',
          ownerRole: 'office',
          stageLabel: 'ผิดปกติ · เลยกำหนดจ่าย IPC',
          docKind: 'IPC',
          docNo: ipc.docNo,
          title: `ใบเบิกงวดเลยกำหนดจ่าย · ${ipc.docNo}`,
          subtitle: `${ipc.payeeName} · สุทธิ ${formatCurrency(ipc.netPayable)}`,
          note: `กำหนดจ่าย ${formatThaiDate(target)}`,
          severity: 'danger',
          section: 'payment',
          docId: ipc.id,
          dateLabel: formatThaiDate(target),
          referenceIsoDate: target,
          agingDays: calcAgingDays(target, todayIso),
          isOverdue: true,
        });
      });

    manualExpenses
      .filter((e) => {
        if (e.paymentStatus === 'จ่ายแล้ว') return false;
        const target = e.scheduledPayDate || e.dueDate || e.expenseDate;
        return Boolean(target && target < todayIso);
      })
      .forEach((e) => {
        const target = e.scheduledPayDate || e.dueDate || e.expenseDate;
        items.push({
          id: `anom-overdue-exp-${e.id}`,
          category: 'ANOMALY',
          audience: 'ACTIONABLE',
          ownerRole: 'office',
          stageLabel: 'ผิดปกติ · เลยกำหนดจ่ายรายจ่าย',
          docKind: 'EXPENSE',
          docNo: e.refDocNo || 'EXP',
          title: `ค่าใช้จ่ายเลยกำหนดจ่าย · ${e.description}`,
          subtitle: `${e.payee || '-'} · ${formatCurrency(e.payableNet)}`,
          note: `ครบกำหนด ${formatThaiDate(target)}`,
          severity: 'danger',
          section: 'expenses',
          dateLabel: formatThaiDate(target),
          referenceIsoDate: target,
          agingDays: calcAgingDays(target, todayIso),
          isOverdue: true,
        });
      });
  }

  // Keep Priority #1 urgent items (Subcontract approval/verify/revision) at the top
  items.sort((a, b) => (a.isUrgent ? 0 : 1) - (b.isUrgent ? 0 : 1));

  const countsByCategory: Record<ActionCategory, number> = {
    REVISION: 0,
    VERIFY: 0,
    APPROVAL: 0,
    ANOMALY: 0,
  };
  const actionableCountsByCategory: Record<ActionCategory, number> = {
    REVISION: 0,
    VERIFY: 0,
    APPROVAL: 0,
    ANOMALY: 0,
  };

  items.forEach((it) => {
    countsByCategory[it.category] += 1;
    if (it.audience === 'ACTIONABLE') {
      actionableCountsByCategory[it.category] += 1;
    }
  });

  const actionableQueueTotal =
    actionableCountsByCategory.REVISION +
    actionableCountsByCategory.VERIFY +
    actionableCountsByCategory.APPROVAL;

  return {
    items,
    countsByCategory,
    actionableCountsByCategory,
    actionableQueueTotal,
    anomalyCount: countsByCategory.ANOMALY,
  };
}

export function computeRoleSectionBadges(params: {
  role: UserRole;
  purchaseRequisitions?: PurchaseRequisition[];
  purchaseOrders: PurchaseOrder[];
  deliveryOrders: DeliveryOrder[];
  deductionDocs: ContractorDeductionDoc[];
  siteInspections: SiteInspectionEntry[];
  subcontracts?: SubcontractEntry[];
  billingDocs: BillingAuditDoc[];
  ipcDocs: IpcPaymentDoc[];
  manualExpenses?: MonthlyExpenseEntry[];
  partners: PartnerMasterEntry[];
}): Partial<Record<NavigationSection, number>> {
  const {
    role,
    purchaseRequisitions = [],
    purchaseOrders,
    deliveryOrders,
    deductionDocs,
    siteInspections,
    subcontracts = [],
    billingDocs,
    ipcDocs,
    manualExpenses = [],
    partners,
  } = params;
  const badges: Partial<Record<NavigationSection, number>> = {};
  const setIfPositive = (sec: NavigationSection, count: number) => {
    if (count > 0) badges[sec] = count;
  };

  if (role === 'site') {
    setIfPositive(
      'subcontracts',
      subcontracts.filter(
        (s) =>
          (s.status === 'REVISION_REQUIRED' &&
            getSubcontractRevisionTargetRole(s) === 'site') ||
          (s.status === 'DRAFT' && s.createdByRole === 'site')
      ).length
    );
    setIfPositive(
      'po',
      purchaseOrders.filter(
        (p) =>
          getPoApprovalStatus(p) === 'REVISION_REQUIRED' &&
          getPoRevisionTargetRole(p) === 'site'
      ).length
    );
    setIfPositive(
      'do_concrete',
      deliveryOrders.filter(
        (d) =>
          d.materialTrack === 'concrete' &&
          getDoVerificationStatus(d) === 'REVISION_REQUIRED'
      ).length
    );
    setIfPositive(
      'do_general',
      deliveryOrders.filter(
        (d) =>
          d.materialTrack === 'general' &&
          getDoVerificationStatus(d) === 'REVISION_REQUIRED'
      ).length
    );
    setIfPositive(
      'do_stone',
      deliveryOrders.filter(
        (d) =>
          d.materialTrack === 'stone' &&
          getDoVerificationStatus(d) === 'REVISION_REQUIRED'
      ).length
    );
    setIfPositive(
      'contractor_deduct',
      deductionDocs.filter((d) => d.status === 'REVISION_REQUIRED').length
    );
    setIfPositive(
      'site_inspections',
      siteInspections.filter(
        (i) =>
          i.status === 'DEFECT' ||
          i.status === 'REVISION_REQUIRED' ||
          Boolean(i.attachmentRequestNote) ||
          (i.status === 'DRAFT' && (i.createdByRole || 'site') === 'site')
      ).length
    );
    return badges;
  }

  const linkedInspIdsInIpc = new Set<string>();
  ipcDocs.forEach((ipc) => {
    ipc.inspectionIds.forEach((id) => linkedInspIdsInIpc.add(id));
  });

  const readyToPayCount =
    billingDocs.filter((b) => b.status === 'ตรวจครบแล้ว' && Boolean((b.rrNo || '').trim()))
      .length + ipcDocs.filter((ipc) => ipc.status === 'APPROVED').length;
  const quickPartnerCount = partners.filter((p) => p.source === 'SITE_QUICK').length;

  if (role === 'office') {
    setIfPositive(
      'subcontracts',
      subcontracts.filter(
        (s) =>
          isSubcontractPendingOfficeReview(s) ||
          (s.status === 'REVISION_REQUIRED' &&
            getSubcontractRevisionTargetRole(s) === 'office')
      ).length
    );
    setIfPositive(
      'express_po',
      purchaseRequisitions.filter((pr) => pr.status === 'PENDING_PO').length
    );
    setIfPositive(
      'po',
      purchaseOrders.filter(
        (p) =>
          getPoApprovalStatus(p) === 'REVISION_REQUIRED' &&
          getPoRevisionTargetRole(p) === 'office'
      ).length
    );
    setIfPositive(
      'do_concrete',
      deliveryOrders.filter(
        (d) =>
          d.materialTrack === 'concrete' &&
          getDoVerificationStatus(d) === 'PENDING_OFFICE_CHECK'
      ).length
    );
    setIfPositive(
      'do_general',
      deliveryOrders.filter(
        (d) =>
          d.materialTrack === 'general' &&
          getDoVerificationStatus(d) === 'PENDING_OFFICE_CHECK'
      ).length
    );
    setIfPositive(
      'do_stone',
      deliveryOrders.filter(
        (d) =>
          d.materialTrack === 'stone' &&
          getDoVerificationStatus(d) === 'PENDING_OFFICE_CHECK'
      ).length
    );
    setIfPositive(
      'contractor_deduct',
      deductionDocs.filter((d) => d.status === 'DRAFT_SITE' || d.status === 'DRAFT').length
    );
    const qcPendingReview = siteInspections.filter(
      (i) => i.status === 'PENDING_APPROVAL' && !i.officeReviewedBy
    ).length;
    const qcDraftByOffice = siteInspections.filter(
      (i) => i.status === 'DRAFT' && i.createdByRole === 'office'
    ).length;
    const qcReadyForIpc = siteInspections.filter(
      (i) => i.status === 'APPROVED' && !linkedInspIdsInIpc.has(i.id)
    ).length;
    setIfPositive('site_inspections', qcPendingReview + qcDraftByOffice + qcReadyForIpc);

    setIfPositive(
      'express_rr',
      billingDocs.filter(
        (b) =>
          b.status === 'แบบร่าง' ||
          (b.status === 'ตรวจครบแล้ว' && !(b.rrNo || '').trim())
      ).length
    );
    setIfPositive(
      'billing_audit',
      billingDocs.filter((b) => b.status === 'แจ้งแก้ไข').length
    );
    setIfPositive(
      'ipc_payments',
      ipcDocs.filter((ipc) => ipc.status === 'REVISION_REQUIRED').length
    );
    setIfPositive('payment', readyToPayCount);
    setIfPositive('partners', quickPartnerCount);
    return badges;
  }

  // role === 'admin'
  const awaitingAuditBillsCount = billingDocs.filter(
    (b) => b.status === 'รอตรวจ (มี RR)'
  ).length;
  const draftIpcCount = ipcDocs.filter((ipc) => ipc.status === 'DRAFT').length;
  const unpaidManualExpensesCount = manualExpenses.filter(
    (e) => e.paymentStatus === 'ค้างจ่าย'
  ).length;

  setIfPositive(
    'admin_approval',
    awaitingAuditBillsCount + draftIpcCount + unpaidManualExpensesCount
  );
  setIfPositive(
    'express_po',
    purchaseRequisitions.filter((pr) => pr.status === 'PENDING_PO').length
  );
  setIfPositive(
    'subcontracts',
    subcontracts.filter((s) => s.status === 'PENDING_APPROVAL').length
  );
  setIfPositive(
    'site_inspections',
    siteInspections.filter((i) => i.status === 'PENDING_APPROVAL').length
  );
  setIfPositive('billing_audit', awaitingAuditBillsCount);
  setIfPositive('ipc_payments', draftIpcCount);
  setIfPositive('payment', readyToPayCount);
  setIfPositive('partners', quickPartnerCount);
  return badges;
}

export function buildDailyStandupDigest(summary: ActionCenterSummary): DailyStandupSummary {
  const todayIso = getTodayIso();
  const seenKeys = new Set<string>();
  const queueItems: ActionCenterItem[] = [];
  const anomalyItems: ActionCenterItem[] = [];

  summary.items.forEach((item) => {
    if (item.category === 'ANOMALY') {
      anomalyItems.push(item);
      return;
    }
    const key = item.dedupKey || item.id;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    queueItems.push(item);
  });

  // Sort bottlenecks: Urgent Priority #1 (Subcontract) first, then Revisions / overdue, then oldest agingDays
  queueItems.sort((a, b) => {
    const urgA = a.isUrgent ? 0 : 1;
    const urgB = b.isUrgent ? 0 : 1;
    if (urgA !== urgB) return urgA - urgB;
    const prioA = a.category === 'REVISION' ? 0 : a.isOverdue ? 1 : 2;
    const prioB = b.category === 'REVISION' ? 0 : b.isOverdue ? 1 : 2;
    if (prioA !== prioB) return prioA - prioB;
    const ageA = a.agingDays ?? -1;
    const ageB = b.agingDays ?? -1;
    if (ageA !== ageB) return ageB - ageA;
    return a.docNo.localeCompare(b.docNo, 'th');
  });

  anomalyItems.sort((a, b) => (b.agingDays ?? -1) - (a.agingDays ?? -1));

  const ownerCounts: Record<UserRole, number> = { site: 0, office: 0, admin: 0 };
  let agedThreePlusCount = 0;

  queueItems.forEach((item) => {
    ownerCounts[item.ownerRole] += 1;
    if ((item.agingDays ?? 0) >= 3 || item.isOverdue) {
      agedThreePlusCount += 1;
    }
  });

  return {
    todayIso,
    queueItems,
    anomalyItems,
    ownerCounts,
    agedThreePlusCount,
    totalQueueCount: queueItems.length,
  };
}

export function formatDailyStandupText(params: {
  projectCode: string;
  projectName: string;
  role: UserRole;
  digest: DailyStandupSummary;
}): string {
  const { projectCode, projectName, role, digest } = params;
  const dateStr = formatThaiDate(digest.todayIso);
  const lines: string[] = [
    `[สรุปคิวงานค้างประจำวัน] ${projectCode} - ${projectName}`,
    `วันที่ ${dateStr} | ค้างดำเนินการ ${digest.totalQueueCount} รายการ${
      digest.agedThreePlusCount > 0 ? ` (ค้าง >=3 วัน/เลยกำหนด ${digest.agedThreePlusCount})` : ''
    }${digest.anomalyItems.length > 0 ? ` | ผิดปกติ ${digest.anomalyItems.length}` : ''}`,
  ];

  if (digest.totalQueueCount === 0 && digest.anomalyItems.length === 0) {
    lines.push('สถานะปกติ: ไม่มีเอกสารค้างหรือรายการผิดปกติ');
    return lines.join('\n');
  }

  const formatAgeTag = (item: ActionCenterItem) => {
    if (item.agingDays === undefined) return '';
    return item.agingDays === 0 ? 'วันนี้' : `ค้าง ${item.agingDays} วัน`;
  };

  const renderGroup = (title: string, items: ActionCenterItem[]) => {
    if (items.length === 0) return;
    lines.push('');
    lines.push(`${title} (${items.length} รายการ)`);
    items.slice(0, 15).forEach((item, idx) => {
      const age = formatAgeTag(item);
      const actor = item.actorSummary ? ` | ${item.actorSummary}` : '';
      const reason = item.note ? ` — ${item.note}` : '';
      lines.push(
        `${idx + 1}. ${item.docNo} [${item.stageLabel}]${age ? ` (${age})` : ''} · ${item.subtitle}${actor}${reason}`
      );
    });
    if (items.length > 15) {
      lines.push(`...และอีก ${items.length - 15} รายการ (ดูในระบบ)`);
    }
  };

  if (role === 'site') {
    const siteFixes = digest.queueItems.filter((i) => i.ownerRole === 'site');
    const waitingOfficeAdmin = digest.queueItems.filter((i) => i.ownerRole !== 'site');
    renderGroup('1) งานที่ Site ต้องแก้ไข/ส่งต่อ', siteFixes);
    renderGroup('2) ส่งแล้ว · รอ Office / Admin ตรวจ', waitingOfficeAdmin);
  } else {
    renderGroup(
      '1) ค้างฝั่ง Site (หน้างานต้องแก้ไข)',
      digest.queueItems.filter((i) => i.ownerRole === 'site')
    );
    renderGroup(
      '2) ค้างฝั่ง Office (ตรวจรับ / RR / IPC / จ่ายเงิน)',
      digest.queueItems.filter((i) => i.ownerRole === 'office')
    );
    renderGroup(
      '3) รอ Admin อนุมัติ',
      digest.queueItems.filter((i) => i.ownerRole === 'admin')
    );
  }

  if (digest.anomalyItems.length > 0) {
    lines.push('');
    lines.push(`หมายเหตุ · เอกสารผิดปกติ (${digest.anomalyItems.length} รายการ)`);
    digest.anomalyItems.slice(0, 10).forEach((item, idx) => {
      lines.push(`${idx + 1}. ${item.title} — ${item.note || item.subtitle}`);
    });
    if (digest.anomalyItems.length > 10) {
      lines.push(`...และอีก ${digest.anomalyItems.length - 10} รายการ`);
    }
  }

  return lines.join('\n');
}

export function buildProjectDailyStandup(params: {
  role: UserRole;
  purchaseRequisitions?: PurchaseRequisition[];
  purchaseOrders: PurchaseOrder[];
  deliveryOrders: DeliveryOrder[];
  materialIssues: MaterialIssueRecord[];
  deductionDocs: ContractorDeductionDoc[];
  billingDocs: BillingAuditDoc[];
  siteInspections: SiteInspectionEntry[];
  subcontracts?: SubcontractEntry[];
  ipcDocs: IpcPaymentDoc[];
  manualExpenses: MonthlyExpenseEntry[];
  boqItems: BoqItem[];
  partners: PartnerMasterEntry[];
}): DailyStandupSummary {
  const effectiveSummary = buildActionCenterData({
    ...params,
    role: params.role === 'site' ? 'site' : 'admin',
  });
  return buildDailyStandupDigest(effectiveSummary);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
