import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ExternalLink,
  FileSpreadsheet,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
} from 'lucide-react';
import {
  BillingAuditDoc,
  BillingPaymentMethod,
  DeliveryOrder,
  FreightPriceEntry,
  FreightWeightBasis,
  MaterialTrack,
  PartnerMasterEntry,
  Project,
  PurchaseOrder,
  PurchaseRequisition,
  UserRole,
} from '../types/procurement';
import {
  addDaysIso,
  computeBillingPoAudit,
  formatCurrency,
  formatFreightWeightBasis,
  formatNumber,
  formatThaiDate,
  generateNextDocNo,
  generateNextFreightBillingPeriod,
  getDoDeductVariance,
  getDoFreightTotal,
  getDoTotalExclVat,
  getDoTotalQty,
  getDoVerificationStatus,
  getLineTotalExclVat,
  getPoVatMode,
  getTodayIso,
  isDoFreightLocked,
  isDoLinkedToPo,
  isDoMaterialLocked,
  isStoneWeightShortAlert,
  parsePaymentTermDays,
  resolveEffectiveFreightPrice,
  resolvePrChainForDos,
  round2,
} from '../utils/formatters';
import {
  findPartnerByName,
  getPartnerBranchDisplay,
  getPartnerPndFormLabel,
  getPartnerTaxComplianceIssues,
} from '../utils/partnerUtils';
import { PrintVoucherModal } from './PrintVoucherModal';
import { CompactDocAttachField, DocRefBadge } from '../contexts/DocAttachmentContext';
import {
  formatCrossLinkBadgeLabel,
  useCrossSystemLinks,
} from '../../../integrations/crossSystemWorkflow';

export type BillingSaveActionMode = 'DRAFT' | 'SUBMIT_RR' | 'APPROVE' | 'REQUEST_REVISION';

export type BillingWorkspaceRole = 'vr_menu' | 'frt_menu' | 'inspector';

interface BillingAuditModuleProps {
  project: Project;
  role?: UserRole;
  isReadOnly?: boolean;
  workspaceRole?: BillingWorkspaceRole;
  deliveryOrders: DeliveryOrder[];
  purchaseOrders?: PurchaseOrder[];
  purchaseRequisitions?: PurchaseRequisition[];
  billingDocs: BillingAuditDoc[];
  freightPrices?: FreightPriceEntry[];
  partners?: PartnerMasterEntry[];
  onSaveBillingDoc: (
    doc: Omit<BillingAuditDoc, 'id' | 'createdAt' | 'version'> & { id?: string },
    actionMode: BillingSaveActionMode
  ) => void;
  onBatchAdjustDoPrice: (
    doIds: string[],
    specName: string,
    newUnitPrice: number
  ) => void;
  onBatchAdjustDoFreight?: (
    updates: Array<{
      doId: string;
      freightRoute?: string;
      freightDistanceKm?: number;
      freightWeightBasis?: FreightWeightBasis;
      freightRate: number;
    }>
  ) => void;
  onGoToFinance?: (target?: { handoffId?: string; dbmId?: string }) => void;
  externalDocId?: string;
  externalDocSignal?: number;
  externalTrack?: VrModeTab;
  externalTrackSignal?: number;
}

export type BillingModeTab = 'concrete' | 'general' | 'stone_material' | 'fuel' | 'stone_freight';
export type VrModeTab = 'concrete' | 'general' | 'stone_material' | 'fuel';

const MODE_LABELS: Record<BillingModeTab, string> = {
  concrete: 'วางบิลคอนกรีต (VR)',
  general: 'วางบิลวัสดุทั่วไป (VR)',
  stone_material: 'วางบิลหิน-ทราย (VR)',
  fuel: 'วางบิลค่าน้ำมัน (VR)',
  stone_freight: 'วางบิลค่าบรรทุก (FRT)',
};

const MODE_SHORT_TAGS: Record<BillingModeTab, string> = {
  concrete: 'คอนกรีต',
  general: 'วัสดุทั่วไป',
  stone_material: 'หิน-ทราย',
  fuel: 'น้ำมัน',
  stone_freight: 'ค่าบรรทุก',
};

const getDocModeTab = (doc: BillingAuditDoc): BillingModeTab =>
  doc.materialTrack === 'stone'
    ? doc.billingLeg === 'freight'
      ? 'stone_freight'
      : 'stone_material'
    : doc.materialTrack;

const toMaterialModeTab = (track: MaterialTrack): VrModeTab =>
  track === 'stone' ? 'stone_material' : track;

const isBillingDocCompleteForAudit = (doc: BillingAuditDoc): boolean => {
  if (doc.status === 'แบบร่าง') return false;
  if (!doc.rrNo || !doc.rrNo.trim()) return false;
  if (!doc.deliveryOrderIds || doc.deliveryOrderIds.length === 0) return false;
  if (!doc.supplier || !doc.supplier.trim()) return false;
  if (!doc.billDate || !doc.billDate.trim()) return false;
  if (doc.billingLeg === 'freight') {
    return Boolean(
      (doc.billingPeriod && doc.billingPeriod.trim()) ||
        (doc.invoiceNo && doc.invoiceNo.trim())
    );
  }
  return Boolean(doc.invoiceNo && doc.invoiceNo.trim());
};

export const BillingAuditModule: React.FC<BillingAuditModuleProps> = ({
  project,
  role = 'admin',
  isReadOnly = false,
  workspaceRole = 'inspector',
  deliveryOrders,
  purchaseOrders = [],
  purchaseRequisitions = [],
  billingDocs,
  freightPrices = [],
  partners = [],
  onSaveBillingDoc,
  onBatchAdjustDoPrice,
  onBatchAdjustDoFreight,
  onGoToFinance,
  externalDocId,
  externalDocSignal = 0,
  externalTrack,
  externalTrackSignal = 0,
}) => {
  const crossLinks = useCrossSystemLinks();
  const isInspectorMode = workspaceRole === 'inspector';
  const isCreationWorkspace = !isInspectorMode;
  const initialMode: BillingModeTab =
    workspaceRole === 'frt_menu' ? 'stone_freight' : 'concrete';
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [modeTab, setModeTab] = useState<BillingModeTab>(initialMode);
  const [vrTrackFilter, setVrTrackFilter] = useState<'ALL' | VrModeTab>('ALL');
  const [auditCategoryFilter, setAuditCategoryFilter] = useState<'ALL' | BillingModeTab>('ALL');
  const [supplier, setSupplier] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [billingPeriod, setBillingPeriod] = useState('');
  const [billDate, setBillDate] = useState('');
  const [receivedDate, setReceivedDate] = useState(getTodayIso());
  const [dueDate, setDueDate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<BillingPaymentMethod>('TRANSFER');
  const [instrumentNo, setInstrumentNo] = useState('');
  const [instrumentDueDate, setInstrumentDueDate] = useState('');
  const [poAuditOverrideNote, setPoAuditOverrideNote] = useState('');
  const [vendorTotalInput, setVendorTotalInput] = useState('');
  const [hasVat, setHasVat] = useState(initialMode !== 'stone_freight');
  const [whtRate, setWhtRate] = useState<0 | 1 | 3>(initialMode === 'stone_freight' ? 1 : 0);
  const [useActualScaleWeight, setUseActualScaleWeight] = useState(false);
  const [notes, setNotes] = useState('');
  const [rrNoInput, setRrNoInput] = useState('');
  const [rrDateInput, setRrDateInput] = useState('');
  const [showRevisionForm, setShowRevisionForm] = useState(false);
  const [revisionReasonInput, setRevisionReasonInput] = useState('');
  const [attachmentDataUrl, setAttachmentDataUrl] = useState<string | undefined>();
  const [attachmentName, setAttachmentName] = useState<string | undefined>();
  const [selectedDoIds, setSelectedDoIds] = useState<Set<string>>(new Set());
  const [rightTab, setRightTab] = useState<'do' | 'spec'>('do');
  const [search, setSearch] = useState('');
  const [checkFilter, setCheckFilter] = useState('ALL');
  const [specPriceInputs, setSpecPriceInputs] = useState<Record<string, string>>({});
  const [groupRoutePicks, setGroupRoutePicks] = useState<Record<string, string>>({});
  const [groupRateInputs, setGroupRateInputs] = useState<Record<string, string>>({});
  const [groupBasisInputs, setGroupBasisInputs] = useState<Record<string, FreightWeightBasis>>({});
  const [doRoutePicks, setDoRoutePicks] = useState<Record<string, string>>({});
  const [doRateInputs, setDoRateInputs] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const [showPrint, setShowPrint] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'form'>('list');
  const [registerSearch, setRegisterSearch] = useState('');
  const [registerStatusFilter, setRegisterStatusFilter] = useState<
    'STEP1_PENDING' | 'ALL' | BillingAuditDoc['status']
  >(isInspectorMode ? 'รอตรวจ (มี RR)' : 'STEP1_PENDING');
  const [printTargetDocId, setPrintTargetDocId] = useState<string | null>(null);

  React.useEffect(() => {
    const resetMode: BillingModeTab =
      workspaceRole === 'frt_menu' ? 'stone_freight' : 'concrete';
    setSelectedDocId('');
    setModeTab(resetMode);
    setVrTrackFilter('ALL');
    setAuditCategoryFilter('ALL');
    setSupplier('');
    setInvoiceNo('');
    setBillingPeriod('');
    setBillDate('');
    setReceivedDate(getTodayIso());
    setDueDate('');
    setPaymentMethod('TRANSFER');
    setInstrumentNo('');
    setInstrumentDueDate('');
    setPoAuditOverrideNote('');
    setVendorTotalInput('');
    setHasVat(resetMode !== 'stone_freight');
    setWhtRate(resetMode === 'stone_freight' ? 1 : 0);
    setUseActualScaleWeight(false);
    setNotes('');
    setRrNoInput('');
    setRrDateInput('');
    setShowRevisionForm(false);
    setRevisionReasonInput('');
    setAttachmentDataUrl(undefined);
    setAttachmentName(undefined);
    setSelectedDoIds(new Set());
    setCheckFilter('ALL');
    setSpecPriceInputs({});
    setGroupRoutePicks({});
    setGroupRateInputs({});
    setGroupBasisInputs({});
    setDoRoutePicks({});
    setDoRateInputs({});
    setFeedback(null);
    setViewMode('list');
    setRegisterSearch('');
    setRegisterStatusFilter(
      workspaceRole === 'inspector' ? 'รอตรวจ (มี RR)' : 'STEP1_PENDING'
    );
    setPrintTargetDocId(null);
  }, [workspaceRole]);

  const track: MaterialTrack =
    modeTab === 'concrete'
      ? 'concrete'
      : modeTab === 'general'
      ? 'general'
      : modeTab === 'fuel'
      ? 'fuel'
      : 'stone';
  const billingLeg: 'material' | 'freight' =
    modeTab === 'stone_freight' ? 'freight' : 'material';

  const activeDoc = useMemo(
    () => billingDocs.find((d) => d.id === selectedDocId),
    [billingDocs, selectedDocId]
  );

  React.useEffect(() => {
    if (!activeDoc) return;
    setAttachmentDataUrl(activeDoc.attachmentDataUrl);
    setAttachmentName(activeDoc.attachmentName);
  }, [activeDoc?.id, activeDoc?.attachmentDataUrl, activeDoc?.attachmentName]);

  const nextDocNo = useMemo(() => {
    const prefix = billingLeg === 'freight' ? 'FRT' : 'VR';
    return generateNextDocNo(
      prefix,
      billingDocs.map((b) => b.docNo)
    );
  }, [billingLeg, billingDocs]);

  const currentDocNo = activeDoc ? activeDoc.docNo : nextDocNo;

  const freightPeriodSuggestion = useMemo(() => {
    if (billingLeg !== 'freight') {
      return { nextPeriod: '', lastPeriod: '', existingCount: 0 };
    }
    return generateNextFreightBillingPeriod(
      supplier,
      billingDocs,
      activeDoc?.id,
      receivedDate || billDate
    );
  }, [billingLeg, supplier, billingDocs, activeDoc?.id, receivedDate, billDate]);

  const visibleExistingDocs = useMemo(() => {
    if (isInspectorMode) {
      return billingDocs.filter((doc) => {
        if (!isBillingDocCompleteForAudit(doc)) return false;
        if (auditCategoryFilter !== 'ALL' && getDocModeTab(doc) !== auditCategoryFilter) {
          return false;
        }
        return true;
      });
    }
    if (workspaceRole === 'frt_menu') {
      return billingDocs.filter(
        (doc) => doc.materialTrack === 'stone' && doc.billingLeg === 'freight'
      );
    }
    return billingDocs.filter((doc) => {
      if (doc.billingLeg !== 'material') return false;
      if (vrTrackFilter !== 'ALL' && getDocModeTab(doc) !== vrTrackFilter) {
        return false;
      }
      return true;
    });
  }, [billingDocs, isInspectorMode, workspaceRole, auditCategoryFilter, vrTrackFilter]);

  const registerStatusCounts = useMemo(() => {
    let step1Pending = 0;
    let awaitingAudit = 0;
    let revision = 0;
    let approved = 0;
    let paid = 0;
    visibleExistingDocs.forEach((doc) => {
      const hasRr = Boolean(doc.rrNo && doc.rrNo.trim());
      if (doc.status === 'แบบร่าง' || doc.status === 'แจ้งแก้ไข' || (doc.status === 'ตรวจครบแล้ว' && !hasRr)) {
        step1Pending += 1;
      }
      if (doc.status === 'รอตรวจ (มี RR)') awaitingAudit += 1;
      else if (doc.status === 'แจ้งแก้ไข') revision += 1;
      else if (doc.status === 'ตรวจครบแล้ว' && hasRr) approved += 1;
      else if (doc.status === 'จ่ายแล้ว') paid += 1;
    });
    return {
      step1Pending,
      awaitingAudit,
      revision,
      approved,
      paid,
    };
  }, [visibleExistingDocs]);

  const filteredRegisterDocs = useMemo(() => {
    const q = registerSearch.trim().toLowerCase();
    const auditRank = (doc: BillingAuditDoc): number => {
      if (doc.status === 'รอตรวจ (มี RR)') return 0;
      if (doc.status === 'แจ้งแก้ไข') return 1;
      if (doc.status === 'ตรวจครบแล้ว') return 2;
      if (doc.status === 'จ่ายแล้ว') return 3;
      return 4;
    };
    return visibleExistingDocs
      .filter((doc) => {
        const hasRr = Boolean(doc.rrNo && doc.rrNo.trim());
        if (registerStatusFilter === 'STEP1_PENDING') {
          if (
            !(
              doc.status === 'แบบร่าง' ||
              doc.status === 'แจ้งแก้ไข' ||
              (doc.status === 'ตรวจครบแล้ว' && !hasRr)
            )
          ) {
            return false;
          }
        } else if (registerStatusFilter === 'ตรวจครบแล้ว') {
          if (!(doc.status === 'ตรวจครบแล้ว' && hasRr)) return false;
        } else if (registerStatusFilter !== 'ALL' && doc.status !== registerStatusFilter) {
          return false;
        }
        if (!q) return true;
        return (
          doc.docNo.toLowerCase().includes(q) ||
          doc.supplier.toLowerCase().includes(q) ||
          (doc.invoiceNo || '').toLowerCase().includes(q) ||
          (doc.billingPeriod || '').toLowerCase().includes(q) ||
          (doc.rrNo || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (isInspectorMode) {
          const rankDiff = auditRank(a) - auditRank(b);
          if (rankDiff !== 0) return rankDiff;
        }
        return b.docNo.localeCompare(a.docNo);
      });
  }, [visibleExistingDocs, registerStatusFilter, registerSearch, isInspectorMode]);

  const pendingPartnerQueues = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        modeTab: BillingModeTab;
        partner: string;
        count: number;
        totalPreVat: number;
        shortCount: number;
        latestDate: string;
      }
    >();
    deliveryOrders.forEach((d) => {
      if (workspaceRole === 'frt_menu') {
        if (d.materialTrack !== 'stone') return;
        if (
          d.stoneInfo?.transportMode === 'SELF_HAUL' ||
          d.stoneInfo?.freightWeightBasis === 'INCLUDED_IN_MATERIAL'
        ) {
          return;
        }
        if (d.stoneInfo?.freightBillingDocNo) return;
      } else if (workspaceRole === 'vr_menu') {
        if (d.billingDocNo) return;
        const doMode = toMaterialModeTab(d.materialTrack);
        if (viewMode === 'list' && vrTrackFilter !== 'ALL' && doMode !== vrTrackFilter) {
          return;
        }
      } else {
        return;
      }

      const itemMode: BillingModeTab =
        workspaceRole === 'frt_menu' ? 'stone_freight' : toMaterialModeTab(d.materialTrack);
      const partner = (
        workspaceRole === 'frt_menu' ? d.stoneInfo?.transporter || '' : d.supplier
      ).trim();
      if (!partner) return;
      const amt =
        workspaceRole === 'frt_menu' ? getDoFreightTotal(d, false) : getDoTotalExclVat(d);
      const isShort = workspaceRole === 'frt_menu' && isStoneWeightShortAlert(d);
      const key = `${itemMode}__${partner}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          modeTab: itemMode,
          partner,
          count: 1,
          totalPreVat: amt,
          shortCount: isShort ? 1 : 0,
          latestDate: d.deliveryDate || '',
        });
      } else {
        existing.count += 1;
        existing.totalPreVat = round2(existing.totalPreVat + amt);
        if (isShort) existing.shortCount += 1;
        if ((d.deliveryDate || '') > existing.latestDate) {
          existing.latestDate = d.deliveryDate || '';
        }
      }
    });
    return Array.from(map.values()).sort(
      (a, b) => b.totalPreVat - a.totalPreVat || a.partner.localeCompare(b.partner, 'th')
    );
  }, [deliveryOrders, workspaceRole, viewMode, vrTrackFilter]);

  const pendingByPartnerMap = useMemo(() => {
    const map = new Map<string, (typeof pendingPartnerQueues)[number]>();
    pendingPartnerQueues.forEach((q) => {
      if (q.modeTab === modeTab) {
        map.set(q.partner, q);
      }
    });
    return map;
  }, [pendingPartnerQueues, modeTab]);

  const suppliers = useMemo(() => {
    const all = Array.from(
      new Set(
        deliveryOrders
          .filter((d) => {
            if (d.materialTrack !== track) return false;
            if (
              billingLeg === 'freight' &&
              (d.stoneInfo?.transportMode === 'SELF_HAUL' ||
                d.stoneInfo?.freightWeightBasis === 'INCLUDED_IN_MATERIAL')
            ) {
              return false;
            }
            return true;
          })
          .map((d) =>
            billingLeg === 'freight' ? d.stoneInfo?.transporter || '' : d.supplier
          )
          .filter(Boolean)
      )
    );
    return all.sort((a, b) => {
      const pa = pendingByPartnerMap.get(a)?.count || 0;
      const pb = pendingByPartnerMap.get(b)?.count || 0;
      if ((pa > 0) !== (pb > 0)) return pa > 0 ? -1 : 1;
      return a.localeCompare(b, 'th');
    });
  }, [deliveryOrders, track, billingLeg, pendingByPartnerMap]);

  const concreteCheckNos = useMemo(() => {
    if (track !== 'concrete') return [];
    return Array.from(
      new Set(
        deliveryOrders
          .filter((d) => d.materialTrack === 'concrete' && d.dailyCheckNo)
          .map((d) => d.dailyCheckNo)
      )
    ).sort();
  }, [deliveryOrders, track]);

  const availableDos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deliveryOrders.filter((d) => {
      if (d.materialTrack !== track) return false;
      const belongsToCurrent = activeDoc && activeDoc.deliveryOrderIds.includes(d.id);
      if (
        billingLeg === 'freight' &&
        (d.stoneInfo?.transportMode === 'SELF_HAUL' ||
          d.stoneInfo?.freightWeightBasis === 'INCLUDED_IN_MATERIAL') &&
        !belongsToCurrent
      ) {
        return false;
      }
      const party =
        billingLeg === 'freight' ? d.stoneInfo?.transporter || '' : d.supplier;
      if (supplier && party !== supplier) return false;
      if (track === 'concrete' && checkFilter !== 'ALL') {
        if (checkFilter === 'CHECKED' && !d.dailyCheckNo) return false;
        if (checkFilter !== 'CHECKED' && d.dailyCheckNo !== checkFilter) return false;
      }
      const existingBillNo =
        billingLeg === 'freight' ? d.stoneInfo?.freightBillingDocNo : d.billingDocNo;
      if (existingBillNo && !belongsToCurrent) return false;
      if (!q) return true;
      return (
        d.receiptNo.toLowerCase().includes(q) ||
        d.orderNo.toLowerCase().includes(q) ||
        d.dailyCheckNo.toLowerCase().includes(q) ||
        (d.stoneInfo?.scaleTicketNo || '').toLowerCase().includes(q) ||
        d.lines.some((l) => l.description.toLowerCase().includes(q))
      );
    });
  }, [deliveryOrders, track, billingLeg, supplier, checkFilter, activeDoc, search]);

  const selectedDos = useMemo(
    () => deliveryOrders.filter((d) => selectedDoIds.has(d.id)),
    [deliveryOrders, selectedDoIds]
  );

  const poAudit = useMemo(
    () =>
      billingLeg === 'material' && track !== 'fuel' && purchaseOrders.length > 0 && selectedDos.length > 0
        ? computeBillingPoAudit(selectedDos, deliveryOrders, purchaseOrders)
        : null,
    [billingLeg, track, purchaseOrders, selectedDos, deliveryOrders]
  );

  const prPoTrace = useMemo(
    () =>
      selectedDos.length > 0
        ? resolvePrChainForDos(selectedDos, purchaseOrders, purchaseRequisitions)
        : null,
    [selectedDos, purchaseOrders, purchaseRequisitions]
  );

  const poPriceBySpec = useMemo(() => {
    const map = new Map<string, number>();
    if (!poAudit) return map;
    poAudit.poGroups.forEach((grp) => {
      grp.lineAudits.forEach((la) => {
        if (la.poUnitPriceExclVat > 0) {
          map.set(la.description.trim().toLowerCase(), la.poUnitPriceExclVat);
        }
      });
    });
    return map;
  }, [poAudit]);

  const weightAlertDos = useMemo(
    () => selectedDos.filter((d) => isStoneWeightShortAlert(d)),
    [selectedDos]
  );

  const getDosPreVatAmount = (d: DeliveryOrder) =>
    billingLeg === 'freight'
      ? getDoFreightTotal(d, useActualScaleWeight)
      : getDoTotalExclVat(d);

  const totalPreVat = useMemo(
    () => round2(selectedDos.reduce((sum, d) => sum + getDosPreVatAmount(d), 0)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedDos, billingLeg, useActualScaleWeight]
  );

  const vatAmount = useMemo(
    () => (hasVat ? round2(totalPreVat * 0.07) : 0),
    [totalPreVat, hasVat]
  );
  const totalNet = useMemo(() => round2(totalPreVat + vatAmount), [totalPreVat, vatAmount]);
  const whtAmount = useMemo(
    () => (whtRate > 0 ? round2((totalPreVat * whtRate) / 100) : 0),
    [totalPreVat, whtRate]
  );
  const vendorTotalNum = Number(vendorTotalInput) || 0;
  const diffAmount = useMemo(
    () => round2(vendorTotalNum - totalNet),
    [vendorTotalNum, totalNet]
  );

  const matchedBillingPartner = useMemo(
    () => findPartnerByName(partners, supplier),
    [partners, supplier]
  );
  const billingCompliance = useMemo(
    () =>
      supplier.trim()
        ? getPartnerTaxComplianceIssues(matchedBillingPartner, {
            hasVat,
            whtRate,
            paymentMethod,
          })
        : { errors: [], warnings: [] },
    [supplier, matchedBillingPartner, hasVat, whtRate, paymentMethod]
  );

  const specGroups = useMemo(() => {
    if (billingLeg === 'freight') return [];
    const map = new Map<
      string,
      {
        spec: string;
        doIdSet: Set<string>;
        doIds: string[];
        totalQty: number;
        oldUnitPrice: number;
        hasMixedPrices: boolean;
        totalAmount: number;
        anyLocked: boolean;
        dedCount: number;
      }
    >();
    selectedDos.forEach((d) => {
      const locked = isDoMaterialLocked(d, billingDocs);
      const hasDed = Boolean(d.deductDocNo);
      if (track === 'stone' && d.stoneInfo) {
        const spec = d.stoneInfo.stoneType || d.lines[0]?.description || '-';
        const unitPrice = d.stoneInfo.stoneUnitPrice || 0;
        const qty = d.stoneInfo.netBill || 0;
        const amount = getDoTotalExclVat(d);
        const existing = map.get(spec);
        if (!existing) {
          map.set(spec, {
            spec,
            doIdSet: new Set([d.id]),
            doIds: [d.id],
            totalQty: qty,
            oldUnitPrice: unitPrice,
            hasMixedPrices: false,
            totalAmount: amount,
            anyLocked: locked,
            dedCount: hasDed ? 1 : 0,
          });
        } else {
          if (!existing.doIdSet.has(d.id)) {
            existing.doIdSet.add(d.id);
            existing.doIds.push(d.id);
            if (hasDed) existing.dedCount += 1;
          }
          if (Math.abs(existing.oldUnitPrice - unitPrice) >= 0.01) {
            existing.hasMixedPrices = true;
          }
          existing.totalQty = round2(existing.totalQty + qty);
          existing.totalAmount = round2(existing.totalAmount + amount);
          existing.anyLocked = existing.anyLocked || locked;
        }
        return;
      }

      d.lines.forEach((l) => {
        const spec = l.description || '-';
        const unitPrice = l.unitPriceExclVat || 0;
        const qty = Number(l.quantity || 0);
        const amount = getLineTotalExclVat(l);
        const existing = map.get(spec);
        if (!existing) {
          map.set(spec, {
            spec,
            doIdSet: new Set([d.id]),
            doIds: [d.id],
            totalQty: qty,
            oldUnitPrice: unitPrice,
            hasMixedPrices: false,
            totalAmount: amount,
            anyLocked: locked,
            dedCount: hasDed ? 1 : 0,
          });
        } else {
          if (!existing.doIdSet.has(d.id)) {
            existing.doIdSet.add(d.id);
            existing.doIds.push(d.id);
            if (hasDed) existing.dedCount += 1;
          }
          if (Math.abs(existing.oldUnitPrice - unitPrice) >= 0.01) {
            existing.hasMixedPrices = true;
          }
          existing.totalQty = round2(existing.totalQty + qty);
          existing.totalAmount = round2(existing.totalAmount + amount);
          existing.anyLocked = existing.anyLocked || locked;
        }
      });
    });
    return Array.from(map.values());
  }, [selectedDos, billingLeg, track, billingDocs]);

  const freightCatalogOptions = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        route: string;
        distanceKm: number;
        latestEntry: FreightPriceEntry;
      }
    >();
    freightPrices
      .filter((p) => p.weightBasis !== 'INCLUDED_IN_MATERIAL')
      .forEach((p) => {
        const key = `${p.route.trim()}::${p.distanceKm}`;
        const existing = map.get(key);
        if (
          !existing ||
          p.effectiveDate.localeCompare(existing.latestEntry.effectiveDate) > 0
        ) {
          map.set(key, {
            key,
            route: p.route.trim(),
            distanceKm: p.distanceKm,
            latestEntry: p,
          });
        }
      });
    return Array.from(map.values()).sort((a, b) => a.route.localeCompare(b.route));
  }, [freightPrices]);

  const freightGroups = useMemo(() => {
    if (billingLeg !== 'freight') return [];
    const map = new Map<
      string,
      {
        key: string;
        route: string;
        kmRange: string;
        dos: DeliveryOrder[];
        totalQty: number;
        totalAmount: number;
        oldRate: number;
        hasMixedRates: boolean;
        anyLocked: boolean;
        dedCount: number;
      }
    >();
    selectedDos.forEach((d) => {
      const s = d.stoneInfo;
      if (!s) return;
      const route = s.freightRoute?.trim() || '';
      const kmRange = d.kmRange?.trim() || '-';
      const key = `${route || '__UNSET__'}::${kmRange}`;
      const useScale = useActualScaleWeight || s.freightWeightBasis === 'SCALE';
      const qty = useScale ? s.netScale : s.netBill;
      const amount = getDosPreVatAmount(d);
      const locked = isDoFreightLocked(d, billingDocs);
      const hasDed = Boolean(d.deductDocNo);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          route,
          kmRange,
          dos: [d],
          totalQty: qty,
          totalAmount: amount,
          oldRate: s.freightRate || 0,
          hasMixedRates: false,
          anyLocked: locked,
          dedCount: hasDed ? 1 : 0,
        });
      } else {
        existing.dos.push(d);
        if (Math.abs(existing.oldRate - (s.freightRate || 0)) >= 0.01) {
          existing.hasMixedRates = true;
        }
        existing.totalQty = round2(existing.totalQty + qty);
        existing.totalAmount = round2(existing.totalAmount + amount);
        existing.anyLocked = existing.anyLocked || locked;
        if (hasDed) existing.dedCount += 1;
      }
    });
    return Array.from(map.values());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDos, billingLeg, useActualScaleWeight, billingDocs]);

  const resetDraftAdjustInputs = () => {
    setSpecPriceInputs({});
    setGroupRoutePicks({});
    setGroupRateInputs({});
    setGroupBasisInputs({});
    setDoRoutePicks({});
    setDoRateInputs({});
  };

  const handleSelectExistingDoc = (id: string) => {
    setFeedback(null);
    setSelectedDocId(id);
    setShowRevisionForm(false);
    resetDraftAdjustInputs();
    if (!id) {
      setSupplier('');
      setInvoiceNo('');
      setBillingPeriod('');
      setBillDate('');
      setReceivedDate(getTodayIso());
      setDueDate('');
      setPaymentMethod('TRANSFER');
      setInstrumentNo('');
      setInstrumentDueDate('');
      setPoAuditOverrideNote('');
      setVendorTotalInput('');
      setHasVat(modeTab !== 'stone_freight');
      setWhtRate(modeTab === 'stone_freight' ? 1 : 0);
      setUseActualScaleWeight(false);
      setNotes('');
      setRrNoInput('');
      setRrDateInput('');
      setRevisionReasonInput('');
      setAttachmentDataUrl(undefined);
      setAttachmentName(undefined);
      setSelectedDoIds(new Set());
      return;
    }
    const doc = billingDocs.find((b) => b.id === id);
    if (!doc) return;
    if (doc.materialTrack === 'stone') {
      setModeTab(doc.billingLeg === 'freight' ? 'stone_freight' : 'stone_material');
    } else {
      setModeTab(doc.materialTrack);
    }
    setSupplier(doc.supplier);
    setInvoiceNo(doc.invoiceNo);
    setBillingPeriod(doc.billingPeriod || '');
    setBillDate(doc.billDate);
    setReceivedDate(doc.receivedDate || '');
    setDueDate(doc.dueDate);
    setPaymentMethod(doc.paymentMethod || 'TRANSFER');
    setInstrumentNo(doc.instrumentNo || '');
    setInstrumentDueDate(doc.instrumentDueDate || '');
    setPoAuditOverrideNote(doc.poAuditOverrideNote || '');
    setVendorTotalInput(doc.vendorTotal ? String(doc.vendorTotal) : '');
    setHasVat(doc.hasVat);
    setWhtRate(doc.whtRate);
    setUseActualScaleWeight(Boolean(doc.useActualScaleWeight));
    setNotes(doc.notes);
    setRrNoInput(doc.rrNo || '');
    setRrDateInput(doc.rrDate || '');
    setRevisionReasonInput(doc.revisionNote || '');
    setAttachmentDataUrl(doc.attachmentDataUrl);
    setAttachmentName(doc.attachmentName);
    setSelectedDoIds(new Set(doc.deliveryOrderIds));
  };

  const handleSelectPartner = (
    nextSup: string,
    forceNew = false,
    overrideMode?: BillingModeTab
  ) => {
    const effMode = overrideMode ?? modeTab;
    const effTrack: MaterialTrack =
      effMode === 'concrete'
        ? 'concrete'
        : effMode === 'general'
        ? 'general'
        : effMode === 'fuel'
        ? 'fuel'
        : 'stone';
    const effLeg: 'material' | 'freight' =
      effMode === 'stone_freight' ? 'freight' : 'material';

    if (overrideMode && overrideMode !== modeTab) {
      setModeTab(overrideMode);
    }

    setFeedback(null);
    setSupplier(nextSup);
    setCheckFilter('ALL');
    if (!nextSup) {
      setSelectedDoIds(new Set());
      if (effLeg === 'freight') {
        setBillingPeriod('');
      }
      return;
    }

    if (activeDoc && !forceNew) {
      setSelectedDoIds(new Set());
      return;
    }

    const matchingDos = deliveryOrders.filter((d) => {
      if (d.materialTrack !== effTrack) return false;
      if (effLeg === 'freight') {
        if (
          d.stoneInfo?.transportMode === 'SELF_HAUL' ||
          d.stoneInfo?.freightWeightBasis === 'INCLUDED_IN_MATERIAL'
        ) {
          return false;
        }
        if (d.stoneInfo?.freightBillingDocNo) return false;
        return (d.stoneInfo?.transporter || '') === nextSup;
      }
      if (d.billingDocNo) return false;
      return d.supplier === nextSup;
    });

    setSelectedDoIds(new Set(matchingDos.map((d) => d.id)));
    const latestDoDate =
      matchingDos
        .map((d) => d.deliveryDate)
        .filter(Boolean)
        .sort()
        .pop() || getTodayIso();
    setBillDate(latestDoDate);

    const matchedPartner = findPartnerByName(partners, nextSup);

    if (effLeg === 'freight') {
      const suggestion = generateNextFreightBillingPeriod(
        nextSup,
        billingDocs,
        undefined,
        receivedDate || latestDoDate
      );
      setBillingPeriod(suggestion.nextPeriod);
      const anyWeightShort = matchingDos.some((d) => isStoneWeightShortAlert(d));
      setUseActualScaleWeight(anyWeightShort);
      setHasVat(matchedPartner?.isVatRegistered === true);
      const frtWht = matchedPartner?.defaultWhtRate;
      setWhtRate(frtWht === 0 || frtWht === 1 || frtWht === 3 ? frtWht : 1);
      const frtCreditDays = matchedPartner?.creditDays;
      if (frtCreditDays !== undefined && frtCreditDays > 0) {
        setDueDate(addDaysIso(receivedDate || latestDoDate, frtCreditDays));
      }
    } else {
      const linkedPos = purchaseOrders.filter(
        (po) =>
          po.materialTrack === effTrack &&
          matchingDos.some((d) => isDoLinkedToPo(d, po))
      );
      if (linkedPos.length > 0) {
        const firstPoWithNoVat = linkedPos.some((po) => getPoVatMode(po) === 'NO_VAT');
        setHasVat(!firstPoWithNoVat);
      } else if (matchedPartner?.isVatRegistered === false) {
        setHasVat(false);
      } else if (effTrack === 'general' && matchingDos.length > 0) {
        const linesWithRate = matchingDos.flatMap((d) =>
          d.lines.filter((l) => l.quantity > 0 && l.unitPriceExclVat > 0 && l.contractorRateInclVat > 0)
        );
        const allNoVat =
          linesWithRate.length > 0 &&
          linesWithRate.every((l) => {
            const eff = getLineTotalExclVat(l) / l.quantity;
            return Math.abs(l.contractorRateInclVat - eff) < 0.05;
          });
        setHasVat(!allNoVat);
      } else {
        setHasVat(true);
      }
      const matWht = matchedPartner?.defaultWhtRate;
      setWhtRate(matWht === 0 || matWht === 1 || matWht === 3 ? matWht : 0);
      const poTermDays = linkedPos
        .map((po) => parsePaymentTermDays(po.paymentTermText))
        .find((days): days is number => days !== null);
      const partnerTermDays = matchedPartner?.creditDays;
      const effectiveTermDays = poTermDays ?? partnerTermDays;
      if (effectiveTermDays !== undefined && effectiveTermDays > 0) {
        setDueDate(addDaysIso(receivedDate || latestDoDate, effectiveTermDays));
      }
    }
  };

  const handleOpenCreateForm = () => {
    handleSelectExistingDoc('');
    if (workspaceRole === 'vr_menu' && vrTrackFilter !== 'ALL') {
      setModeTab(vrTrackFilter);
    }
    setViewMode('form');
  };

  const handleOpenPartnerFromQueue = (
    partnerName: string,
    overrideMode?: BillingModeTab
  ) => {
    handleSelectExistingDoc('');
    handleSelectPartner(partnerName, true, overrideMode);
    setViewMode('form');
  };

  const handleOpenExistingForm = (docId: string) => {
    handleSelectExistingDoc(docId);
    setViewMode('form');
  };

  const handleBackToList = () => {
    handleSelectExistingDoc('');
    setViewMode('list');
  };

  React.useEffect(() => {
    if (!externalDocId || externalDocSignal <= 0) return;
    handleSelectExistingDoc(externalDocId);
    setViewMode('form');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDocId, externalDocSignal]);

  React.useEffect(() => {
    if (!externalTrack || externalTrackSignal <= 0 || externalDocId) return;
    if (workspaceRole === 'vr_menu') {
      setVrTrackFilter(externalTrack);
      setModeTab(externalTrack);
      setSelectedDocId('');
      setViewMode('list');
    } else if (workspaceRole === 'inspector') {
      setAuditCategoryFilter(externalTrack);
      setSelectedDocId('');
      setViewMode('list');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalTrack, externalTrackSignal, externalDocId, workspaceRole]);

  const handleSave = (actionMode: BillingSaveActionMode) => {
    setFeedback(null);
    const hasSavedRr = Boolean(activeDoc?.rrNo && activeDoc.rrNo.trim());
    const isPaid = activeDoc?.status === 'จ่ายแล้ว';
    const isLockedApproved = activeDoc?.status === 'ตรวจครบแล้ว' && hasSavedRr;

    if (actionMode === 'REQUEST_REVISION') {
      if (
        !activeDoc ||
        isPaid ||
        activeDoc.status === 'แบบร่าง' ||
        activeDoc.status === 'แจ้งแก้ไข'
      ) {
        setFeedback({
          text: 'แจ้งแก้ไขได้เฉพาะเอกสารที่ส่งตรวจแล้วหรือยืนยันแล้วเท่านั้น',
          ok: false,
        });
        return;
      }
      const reason = revisionReasonInput.trim();
      if (!reason) {
        setFeedback({
          text: 'กรุณาระบุเหตุผล / รายการที่ต้องแก้ไข ก่อนส่งกลับแก้ไข',
          ok: false,
        });
        return;
      }
      onSaveBillingDoc(
        {
          ...activeDoc,
          rrNo: rrNoInput.trim() || activeDoc.rrNo,
          rrDate: rrDateInput.trim() || activeDoc.rrDate,
          status: 'แจ้งแก้ไข',
          revisionNote: reason,
          revisionRequestedAt: getTodayIso(),
          revisionRequestedBy: 'ผู้ตรวจ / ควบคุม',
          verifiedAt: undefined,
          verifiedBy: undefined,
        },
        'REQUEST_REVISION'
      );
      const savedDocNo = activeDoc.docNo;
      handleSelectExistingDoc('');
      setViewMode('list');
      setFeedback({
        text: `ส่งกลับแก้ไขเอกสาร ${savedDocNo} และปลดล็อก DO ที่เกี่ยวข้องแล้ว (${reason})`,
        ok: true,
      });
      return;
    }

    if (isPaid || isLockedApproved) {
      setFeedback({
        text: 'เอกสารถูกยืนยัน/จ่ายแล้ว ไม่สามารถบันทึกทับในขั้นตอนนี้ได้',
        ok: false,
      });
      return;
    }

    if (
      (actionMode === 'DRAFT' || actionMode === 'SUBMIT_RR') &&
      activeDoc?.status === 'รอตรวจ (มี RR)'
    ) {
      setFeedback({
        text: 'เอกสารชุดนี้ผ่านขั้นตอนบันทึกแบบร่างและส่งตรวจ (มี RR) แล้ว รอผู้ตรวจยืนยันหรือแจ้งแก้ไข',
        ok: false,
      });
      return;
    }

    if (actionMode === 'APPROVE' && activeDoc?.status !== 'รอตรวจ (มี RR)') {
      setFeedback({
        text: 'กรุณากด "บันทึก RR & ส่งตรวจ" (หรือลงเลข RR ในเมนู ลงเลขรับบัญชี) ก่อนยืนยันส่งการเงิน',
        ok: false,
      });
      return;
    }

    if (!supplier.trim()) {
      setFeedback({
        text:
          billingLeg === 'freight'
            ? 'กรุณาเลือกผู้รับจ้างขนส่ง / รถบรรทุก'
            : 'กรุณาเลือกผู้ขาย / ร้านค้า / โรงโม่',
        ok: false,
      });
      return;
    }
    if (billingLeg === 'freight') {
      if (!billingPeriod.trim()) {
        setFeedback({
          text: 'กรุณาระบุงวดวางบิลค่าบรรทุก (หรือกดรันงวดถัดไป)',
          ok: false,
        });
        return;
      }
      const normSup = supplier.trim().toLowerCase();
      const normPeriod = billingPeriod.trim().replace(/\s+/g, ' ').toLowerCase();
      const duplicateDoc = billingDocs.find(
        (b) =>
          b.id !== activeDoc?.id &&
          b.billingLeg === 'freight' &&
          b.supplier.trim().toLowerCase() === normSup &&
          (b.billingPeriod || '').trim().replace(/\s+/g, ' ').toLowerCase() === normPeriod
      );
      if (duplicateDoc) {
        setFeedback({
          text: `งวดวางบิล "${billingPeriod.trim()}" ของ "${supplier.trim()}" ถูกใช้ไปแล้วในเอกสาร ${duplicateDoc.docNo} กรุณาใช้งวดถัดไป`,
          ok: false,
        });
        return;
      }
    } else if (!invoiceNo.trim()) {
      setFeedback({
        text: 'กรุณาระบุเลขที่ใบแจ้งหนี้ / ใบวางบิลร้านค้า',
        ok: false,
      });
      return;
    }
    if (!billDate) {
      setFeedback({
        text: 'กรุณาระบุวันที่เอกสารคู่ค้า',
        ok: false,
      });
      return;
    }
    if (selectedDoIds.size === 0) {
      setFeedback({ text: 'กรุณาเลือกใบส่งของ (DO) อย่างน้อย 1 ใบเพื่อนำมาชนบิล', ok: false });
      return;
    }
    if (actionMode === 'SUBMIT_RR' && !rrNoInput.trim()) {
      setFeedback({
        text: 'กรุณาระบุเลขที่รับวางบิลระบบบัญชี (RR) ก่อนส่งให้ผู้ตรวจตรวจสอบ',
        ok: false,
      });
      return;
    }
    if (actionMode === 'APPROVE' && !rrNoInput.trim()) {
      setFeedback({
        text: 'ยังไม่มีเลขที่รับวางบิลระบบบัญชี (RR) — กรุณาบันทึกเลข RR ก่อนยืนยันส่งการเงิน',
        ok: false,
      });
      return;
    }
    if (
      actionMode === 'APPROVE' &&
      track === 'general' &&
      poAudit?.hasCriticalVariance &&
      !poAuditOverrideNote.trim()
    ) {
      setFeedback({
        text: 'ตรวจพบส่วนต่างเทียบใบ PO (ราคาหรือจำนวนเกิน PO / รายการนอก PO) — กรุณาระบุเหตุผลอนุมัติส่วนต่างในส่วนที่ 3 ก่อนยืนยันอนุมัติ',
        ok: false,
      });
      return;
    }

    const nextStatus: BillingAuditDoc['status'] =
      activeDoc?.status === 'จ่ายแล้ว'
        ? 'จ่ายแล้ว'
        : actionMode === 'APPROVE'
        ? 'ตรวจครบแล้ว'
        : actionMode === 'SUBMIT_RR'
        ? 'รอตรวจ (มี RR)'
        : activeDoc?.status === 'แจ้งแก้ไข'
        ? 'แจ้งแก้ไข'
        : 'แบบร่าง';

    onSaveBillingDoc(
      {
        id: activeDoc?.id,
        projectId: project.id,
        docNo: currentDocNo,
        billingLeg,
        materialTrack: track,
        supplier: supplier.trim(),
        invoiceNo: invoiceNo.trim(),
        billingPeriod: billingPeriod.trim() || undefined,
        billDate,
        receivedDate: receivedDate || undefined,
        dueDate,
        paymentMethod,
        instrumentNo: paymentMethod !== 'TRANSFER' ? instrumentNo.trim() || undefined : undefined,
        instrumentDueDate:
          paymentMethod !== 'TRANSFER' ? instrumentDueDate || undefined : undefined,
        poAuditOverrideNote: poAuditOverrideNote.trim() || undefined,
        hasVat,
        whtRate,
        useActualScaleWeight: billingLeg === 'freight' ? useActualScaleWeight : undefined,
        vendorTotal: vendorTotalNum || totalNet,
        totalPreVat,
        vatAmount,
        whtAmount,
        totalNet,
        diffAmount: vendorTotalNum ? diffAmount : 0,
        deliveryOrderIds: Array.from(selectedDoIds),
        status: nextStatus,
        rrNo: rrNoInput.trim(),
        rrDate: rrDateInput.trim() || undefined,
        rrAttachmentDataUrl: activeDoc?.rrAttachmentDataUrl,
        rrAttachmentName: activeDoc?.rrAttachmentName,
        paidDate: activeDoc?.paidDate || '',
        revisionNote: actionMode === 'DRAFT' ? activeDoc?.revisionNote : undefined,
        revisionRequestedAt: actionMode === 'DRAFT' ? activeDoc?.revisionRequestedAt : undefined,
        revisionRequestedBy: actionMode === 'DRAFT' ? activeDoc?.revisionRequestedBy : undefined,
        verifiedAt: actionMode === 'APPROVE' ? getTodayIso() : undefined,
        verifiedBy: actionMode === 'APPROVE' ? 'ผู้ตรวจ / ควบคุม' : undefined,
        attachmentDataUrl,
        attachmentName,
        notes: notes.trim(),
      },
      actionMode
    );

    const savedDocNo = currentDocNo;
    handleSelectExistingDoc('');
    setViewMode('list');
    setFeedback({
      text:
        actionMode === 'APPROVE'
          ? `อนุมัติเอกสาร ${savedDocNo} และส่งต่อ Finance แล้ว พร้อมล็อกราคา DO ที่เกี่ยวข้อง`
          : actionMode === 'SUBMIT_RR'
          ? `บันทึกเลข RR "${rrNoInput.trim()}" สำหรับเอกสาร ${savedDocNo} และส่งเข้าคิวรอผู้ตรวจแล้ว`
          : `บันทึกแบบร่างเอกสาร ${savedDocNo} แล้ว`,
      ok: true,
    });
  };

  const isPaidDoc = activeDoc?.status === 'จ่ายแล้ว';
  const hasSavedRr = Boolean(activeDoc?.rrNo && activeDoc.rrNo.trim());
  const isLegacyMissingRr = activeDoc?.status === 'ตรวจครบแล้ว' && !hasSavedRr;
  const isDocLocked =
    isPaidDoc || (activeDoc?.status === 'ตรวจครบแล้ว' && hasSavedRr);
  const isAwaitingAuditDoc = activeDoc?.status === 'รอตรวจ (มี RR)';
  const isRevisionDoc = activeDoc?.status === 'แจ้งแก้ไข';
  const isDraftStage =
    !activeDoc || activeDoc.status === 'แบบร่าง' || isLegacyMissingRr;

  const canSaveDraft = !isDocLocked && (isDraftStage || isRevisionDoc);
  const canSubmitRr =
    !isDocLocked &&
    (isDraftStage || isRevisionDoc) &&
    Boolean(rrNoInput.trim());
  const canRequestRevision =
    Boolean(activeDoc) &&
    !isPaidDoc &&
    (isAwaitingAuditDoc ||
      (activeDoc?.status === 'ตรวจครบแล้ว' && hasSavedRr) ||
      isLegacyMissingRr);
  const canApprove =
    role === 'admin' && !isDocLocked && isAwaitingAuditDoc && Boolean(rrNoInput.trim());

  const applyCatalogRouteToDos = (targetDos: DeliveryOrder[], catalogKey: string) => {
    if (!onBatchAdjustDoFreight || isReadOnly || isDocLocked) return;
    const option = freightCatalogOptions.find((o) => o.key === catalogKey);
    if (!option) {
      setFeedback({ text: 'กรุณาเลือกเส้นทางค่าบรรทุกจากราคากลางก่อน', ok: false });
      return;
    }

    const updates: Array<{
      doId: string;
      freightRoute?: string;
      freightDistanceKm?: number;
      freightWeightBasis?: FreightWeightBasis;
      freightRate: number;
    }> = [];
    const skippedDateDos: string[] = [];
    const dedAffectedDos: string[] = [];

    targetDos.forEach((d) => {
      if (isDoFreightLocked(d, billingDocs)) return;
      const resolved = resolveEffectiveFreightPrice(
        freightPrices,
        project.id,
        option.route,
        option.distanceKm,
        d.deliveryDate
      );
      if (!resolved || resolved.weightBasis === 'INCLUDED_IN_MATERIAL') {
        skippedDateDos.push(`${d.receiptNo} (${formatThaiDate(d.deliveryDate)})`);
        return;
      }
      updates.push({
        doId: d.id,
        freightRoute: resolved.route,
        freightDistanceKm: resolved.distanceKm,
        freightWeightBasis: resolved.weightBasis,
        freightRate: resolved.ratePerTon,
      });
      if (d.deductDocNo) {
        dedAffectedDos.push(d.receiptNo);
      }
    });

    if (updates.length === 0) {
      setFeedback({
        text:
          skippedDateDos.length > 0
            ? `ไม่พบเรทราคากลาง "${option.route}" ที่มีผล ณ วันที่บิล (${skippedDateDos.join(', ')}) — กรุณาตรวจสอบวันที่มีผลในราคากลาง หรือระบุเรทเอง`
            : 'ไม่มีรายการ DO ที่สามารถอัปเดตค่าบรรทุกได้ (อาจถูกล็อกแล้ว)',
        ok: false,
      });
      return;
    }

    onBatchAdjustDoFreight(updates);
    const notesParts: string[] = [
      `อัปเดตเส้นทาง "${option.route}" จากราคากลางให้ ${updates.length} ใบแล้ว`,
    ];
    if (skippedDateDos.length > 0) {
      notesParts.push(`ข้าม ${skippedDateDos.length} ใบที่วันที่บิลก่อนวันที่มีผลราคา`);
    }
    if (dedAffectedDos.length > 0) {
      notesParts.push(
        `พบ ${dedAffectedDos.length} ใบที่ออก DED แล้ว (คงยอด DED เดิมไว้ โปรดตรวจแจ้งเตือนหักขาด/เกิน)`
      );
    }
    setFeedback({ text: notesParts.join(' · '), ok: skippedDateDos.length === 0 });
  };

  const applyManualFreightToDos = (
    targetDos: DeliveryOrder[],
    rateNum: number,
    basis?: FreightWeightBasis
  ) => {
    if (!onBatchAdjustDoFreight || isReadOnly || isDocLocked) return;
    if (!Number.isFinite(rateNum) || rateNum <= 0) {
      setFeedback({ text: 'กรุณาระบุเรทค่าบรรทุกมากกว่า 0', ok: false });
      return;
    }
    const unlocked = targetDos.filter((d) => !isDoFreightLocked(d, billingDocs));
    if (unlocked.length === 0) {
      setFeedback({ text: 'รายการที่เลือกถูกล็อกขาค่าบรรทุกแล้ว', ok: false });
      return;
    }
    onBatchAdjustDoFreight(
      unlocked.map((d) => ({
        doId: d.id,
        freightWeightBasis: basis,
        freightRate: rateNum,
      }))
    );
    const dedCount = unlocked.filter((d) => Boolean(d.deductDocNo)).length;
    setFeedback({
      text:
        dedCount > 0
          ? `ปรับเรทค่าบรรทุก ${unlocked.length} ใบเป็น ${formatCurrency(rateNum)} บาท/หน่วย แล้ว (พบ ${dedCount} ใบที่ออก DED แล้ว — คงยอด DED เดิมและเตือนหักขาด/เกิน)`
          : `ปรับเรทค่าบรรทุก ${unlocked.length} ใบเป็น ${formatCurrency(rateNum)} บาท/หน่วย แล้ว`,
      ok: true,
    });
  };

  const modalBillingDoc = printTargetDocId
    ? billingDocs.find((d) => d.id === printTargetDocId) || null
    : activeDoc || null;

  return (
    <div className="space-y-4">
      {viewMode === 'list' ? (
        <>
          {/* Table-First Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              {workspaceRole === 'frt_menu' ? (
                <div className="px-3 py-1.5 text-xs font-semibold text-slate-900 bg-slate-100 border border-slate-200 rounded-lg whitespace-nowrap">
                  {MODE_LABELS.stone_freight}
                </div>
              ) : workspaceRole === 'vr_menu' ? (
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'ALL', label: 'ทุกหมวด (VR)' },
                      { id: 'concrete', label: 'คอนกรีต (VR)' },
                      { id: 'general', label: 'วัสดุทั่วไป (VR)' },
                      { id: 'stone_material', label: 'หิน-ทราย (VR)' },
                      { id: 'fuel', label: 'ค่าน้ำมัน (VR)' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setVrTrackFilter(tab.id)}
                      className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                        vrTrackFilter === tab.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'ALL', label: 'ทุกหมวด (VR / FRT)' },
                      { id: 'concrete', label: 'คอนกรีต (VR)' },
                      { id: 'general', label: 'วัสดุทั่วไป (VR)' },
                      { id: 'stone_material', label: 'หิน-ทราย (VR)' },
                      { id: 'fuel', label: 'ค่าน้ำมัน (VR)' },
                      { id: 'stone_freight', label: 'ค่าขนส่ง (FRT)' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setAuditCategoryFilter(tab.id)}
                      className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                        auditCategoryFilter === tab.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={registerSearch}
                  onChange={(e) => setRegisterSearch(e.target.value)}
                  placeholder="ค้นหาเลขเอกสาร, คู่ค้า, เลขบิล หรือเลขรับเอกสารใน Express (RR)..."
                  className="w-full h-8.5 pl-8 pr-3 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="inline-flex flex-wrap items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg text-xs">
                {(isInspectorMode
                  ? ([
                      {
                        id: 'รอตรวจ (มี RR)',
                        label: `คิวขั้นนี้: รอตรวจ (${registerStatusCounts.awaitingAudit})`,
                      },
                      {
                        id: 'แจ้งแก้ไข',
                        label: `ส่งกลับแก้ไข (${registerStatusCounts.revision})`,
                      },
                      {
                        id: 'ตรวจครบแล้ว',
                        label: `ส่งต่อ Finance แล้ว (${registerStatusCounts.approved})`,
                      },
                      { id: 'จ่ายแล้ว', label: `จ่ายแล้ว (${registerStatusCounts.paid})` },
                    ] as const)
                  : ([
                      {
                        id: 'STEP1_PENDING',
                        label: `คิวขั้นนี้: ร่าง / แก้ไข (${registerStatusCounts.step1Pending})`,
                      },
                      {
                        id: 'รอตรวจ (มี RR)',
                        label: `ส่งตรวจแล้ว (${registerStatusCounts.awaitingAudit})`,
                      },
                      {
                        id: 'ตรวจครบแล้ว',
                        label: `ยืนยันแล้ว (${registerStatusCounts.approved})`,
                      },
                      { id: 'จ่ายแล้ว', label: `จ่ายแล้ว (${registerStatusCounts.paid})` },
                      { id: 'ALL', label: `ทั้งหมด (${visibleExistingDocs.length})` },
                    ] as const)
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setRegisterStatusFilter(st.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap ${
                      registerStatusFilter === st.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {isCreationWorkspace && !isReadOnly && (
              <button
                type="button"
                onClick={handleOpenCreateForm}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {workspaceRole === 'frt_menu'
                    ? 'สร้างใบวางบิลค่าบรรทุกใหม่'
                    : 'สร้างใบวางบิลใหม่'}
                </span>
              </button>
            )}
          </div>

          {feedback && (
            <div
              className={`px-4 py-2.5 text-xs font-medium rounded-lg border ${
                feedback.ok
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {weightAlertDos.length > 0 && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 space-y-1">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                <span>
                  พบเที่ยวขนส่งหิน-ทรายน้ำหนักขาดเกิน 1% ({weightAlertDos.map((d) => d.receiptNo).join(', ')}) — พิจารณาเปิด &quot;ใช้ นน.ชั่งจริง&quot; สำหรับค่าบรรทุก
                </span>
              </div>
            </div>
          )}

          {/* 1-Click Pending Queue Strip on Main View */}
          {isCreationWorkspace && !isReadOnly && pendingPartnerQueues.length > 0 && (
            <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-blue-950">
                  คิวรอวางบิลที่ระบบจัดเตรียมไว้แล้ว ({pendingPartnerQueues.length}{' '}
                  {workspaceRole === 'frt_menu' ? 'ผู้ขนส่ง' : 'คิวร้านค้า'}) — คลิกชื่อเพื่อเปิดฟอร์มและดึง DO อัตโนมัติ
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {pendingPartnerQueues.map((q) => (
                  <button
                    key={q.key}
                    type="button"
                    onClick={() => handleOpenPartnerFromQueue(q.partner, q.modeTab)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] bg-white hover:bg-blue-100/70 text-slate-800 border-blue-200 transition-colors"
                  >
                    {workspaceRole === 'vr_menu' && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-medium text-slate-700">
                        {MODE_SHORT_TAGS[q.modeTab]}
                      </span>
                    )}
                    <span className="font-medium">{q.partner}</span>
                    <span className="font-mono text-slate-500">
                      {q.count} {q.modeTab === 'stone_freight' ? 'เที่ยว' : 'DO'} ·{' '}
                      {formatCurrency(q.totalPreVat)}
                    </span>
                    {q.shortCount > 0 && (
                      <span className="px-1 py-0.2 rounded text-[10px] font-semibold bg-rose-100 text-rose-800">
                        ขาด {q.shortCount}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Primary Saved Billing Register Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-slate-900">
                  {isInspectorMode
                    ? `สเต็บ 3: ตรวจชุดวางบิล (VR / FRT) (${filteredRegisterDocs.length} ชุด)`
                    : `สเต็บ 1: ${
                        workspaceRole === 'frt_menu'
                          ? 'วางบิลค่าบรรทุก (FRT)'
                          : 'วางบิลค่าวัสดุ (VR) ตามร้านค้า'
                      } (${filteredRegisterDocs.length} ชุด)`}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {isInspectorMode
                    ? 'แสดงเฉพาะเอกสารที่มีเลข RR (Express) และข้อมูลครบตามขั้นตอน — เมื่อกดยืนยันแล้วเอกสารจะส่งต่อไปยังหน้า "บันทึกการจ่ายเงิน" โดยอัตโนมัติ'
                    : workspaceRole === 'frt_menu'
                    ? 'รวมใบวางบิลค่าจ้างขนส่งแยกตามผู้รับจ้างขนส่ง / รถบรรทุก แล้วไปลงเลข RR ในเมนู "ลงเลข RR (บัญชี Express)"'
                    : 'รวมใบวางบิลค่าวัสดุแยกตามร้านค้า (คอนกรีต / วัสดุทั่วไป / หิน-ทราย) แล้วไปลงเลข RR ในเมนู "ลงเลข RR (บัญชี Express)"'}
                </p>
              </div>
            </div>
            {filteredRegisterDocs.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700">
                  {visibleExistingDocs.length === 0
                    ? isInspectorMode
                      ? 'ยังไม่มีเอกสารวางบิลที่ข้อมูลครบและลงเลข RR สำหรับตรวจรับ'
                      : 'ยังไม่มีเอกสารวางบิลที่บันทึกไว้ในหมวดนี้'
                    : isInspectorMode && registerStatusFilter === 'รอตรวจ (มี RR)' && !registerSearch.trim()
                    ? 'ไม่มีเอกสารค้างรอตรวจรับในขั้นตอนนี้'
                    : !isInspectorMode && registerStatusFilter === 'STEP1_PENDING' && !registerSearch.trim()
                    ? 'ไม่มีเอกสารแบบร่างหรือรอแก้ไขค้างอยู่ในขั้นนี้'
                    : 'ไม่พบเอกสารวางบิลตามเงื่อนไขที่ค้นหา'}
                </p>
                {isInspectorMode && (visibleExistingDocs.length === 0 || (registerStatusFilter === 'รอตรวจ (มี RR)' && !registerSearch.trim())) ? (
                  <p className="text-xs text-slate-500">
                    เอกสารที่ยังเป็น &quot;แบบร่าง&quot; หรือยังไม่มีเลข RR จะอยู่ในเมนู{' '}
                    <strong>วางบิลค่าวัสดุ (VR) / วางบิลค่าบรรทุก (FRT) → ลงเลข RR (บัญชี Express)</strong> และเอกสารที่ยืนยันแล้วจะส่งต่อเข้าสู่{' '}
                    <strong>บันทึกการจ่ายเงิน</strong>
                  </p>
                ) : (
                  isCreationWorkspace &&
                  !isReadOnly && (
                    <p className="text-xs text-slate-500">
                      {visibleExistingDocs.length === 0 ? (
                        <>
                          คลิกชื่อร้านค้า/ผู้ขนส่งในแถบคิวรอวางบิลด้านบน หรือกดปุ่ม{' '}
                          <strong>+ สร้างใบวางบิลใหม่</strong> เพื่อเริ่มจัดทำเอกสารวางบิล
                        </>
                      ) : (
                        'เอกสารที่ส่งต่อแล้วสามารถดูย้อนหลังได้ที่แท็บสถานะด้านบน (ส่งตรวจแล้ว / ยืนยันแล้ว / จ่ายแล้ว)'
                      )}
                    </p>
                  )
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-3.5 py-2.5 font-semibold">เลขที่เอกสาร</th>
                      <th className="px-3.5 py-2.5 font-semibold">
                        {isInspectorMode && auditCategoryFilter === 'ALL'
                          ? 'คู่ค้า / ขนส่ง'
                          : billingLeg === 'freight'
                          ? 'ขนส่ง / รถบรรทุก'
                          : 'ร้านค้า / โรงโม่'}
                      </th>
                      <th className="px-3.5 py-2.5 font-semibold">
                        {isInspectorMode && auditCategoryFilter === 'ALL'
                          ? 'เลขที่บิล / งวด'
                          : billingLeg === 'freight'
                          ? 'งวดวางบิล / เลขบิล'
                          : 'เลขที่บิล / งวด'}
                      </th>
                      <th className="px-3.5 py-2.5 font-semibold">เอกสาร / รับบิล / ครบจ่าย</th>
                      <th className="px-3.5 py-2.5 font-semibold text-center">จำนวน DO</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">ยอดสุทธิ</th>
                      <th className="px-3.5 py-2.5 font-semibold">เลขที่ RR</th>
                      <th className="px-3.5 py-2.5 font-semibold">สถานะ</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredRegisterDocs.map((doc) => {
                      const payable = round2(Math.max(0, doc.totalNet - doc.whtAmount));
                      const docModeLabel = MODE_LABELS[getDocModeTab(doc)];
                      return (
                        <tr
                          key={doc.id}
                          onClick={() => handleOpenExistingForm(doc.id)}
                          className="cursor-pointer hover:bg-slate-50"
                        >
                          <td
                            className="px-3.5 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div>
                              <DocRefBadge kind="billing" docNo={doc.docNo} docId={doc.id} />
                            </div>
                            {(isInspectorMode || workspaceRole === 'vr_menu') && (
                              <div className="mt-0.5 font-sans text-[10px] font-normal text-slate-500">
                                {docModeLabel}
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-900 font-medium">
                            <div>{doc.supplier}</div>
                            {doc.status === 'แจ้งแก้ไข' && doc.revisionNote && (
                              <div className="mt-0.5 text-[10px] text-rose-700 font-normal">
                                แจ้งแก้ไข: {doc.revisionNote}
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-600">
                            {doc.invoiceNo || doc.billingPeriod || '-'}
                            {doc.invoiceNo && doc.billingPeriod ? ` · ${doc.billingPeriod}` : ''}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                            {formatThaiDate(doc.billDate)} · รับ{' '}
                            {doc.receivedDate ? formatThaiDate(doc.receivedDate) : '-'} · ครบ{' '}
                            {doc.dueDate ? formatThaiDate(doc.dueDate) : '-'}
                          </td>
                          <td className="px-3.5 py-2.5 text-center font-mono">
                            {doc.deliveryOrderIds.length}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-slate-900">
                              {formatCurrency(doc.totalNet)}
                            </div>
                            {doc.whtAmount > 0 && (
                              <div className="text-[10px] text-slate-500">
                                จ่าย {formatCurrency(payable)}
                              </div>
                            )}
                          </td>
                          <td
                            className="px-3.5 py-2.5 font-mono whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {doc.rrNo ? (
                              <DocRefBadge kind="payment" docNo={doc.rrNo} docId={doc.id} />
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            {(() => {
                              const hasRr = Boolean(doc.rrNo && doc.rrNo.trim());
                              const isLegacyNoRr = doc.status === 'ตรวจครบแล้ว' && !hasRr;
                              const financeLink = crossLinks[`billing:${doc.id}`];
                              const financeBadge = financeLink
                                ? formatCrossLinkBadgeLabel(financeLink)
                                : null;
                              return (
                                <div className="space-y-1">
                                  <span
                                    className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium ${
                                      doc.status === 'จ่ายแล้ว'
                                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                        : isLegacyNoRr
                                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                        : doc.status === 'ตรวจครบแล้ว'
                                        ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                        : doc.status === 'รอตรวจ (มี RR)'
                                        ? 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                                        : doc.status === 'แจ้งแก้ไข'
                                        ? 'bg-rose-50 text-rose-800 border border-rose-200'
                                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                                    }`}
                                  >
                                    {isLegacyNoRr
                                      ? 'ปิดยอดเดิม (รอลง RR)'
                                      : doc.status === 'ตรวจครบแล้ว'
                                      ? 'ยืนยันส่ง Finance แล้ว'
                                      : doc.status}
                                  </span>
                                  {financeBadge && (
                                    <div
                                      className={`text-[10px] font-medium ${
                                        financeBadge.tone === 'emerald'
                                          ? 'text-emerald-700'
                                          : financeBadge.tone === 'rose'
                                          ? 'text-rose-700'
                                          : financeBadge.tone === 'blue'
                                          ? 'text-blue-700'
                                          : 'text-amber-700'
                                      }`}
                                    >
                                      {financeBadge.text}
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                          <td
                            className="px-3.5 py-2.5 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              {onGoToFinance &&
                                ((doc.status === 'ตรวจครบแล้ว' && Boolean(doc.rrNo?.trim())) ||
                                  doc.status === 'จ่ายแล้ว') && (() => {
                                  const link = crossLinks[`billing:${doc.id}`];
                                  return (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onGoToFinance({
                                          handoffId: `billing:${doc.id}`,
                                          dbmId: link?.dbmId,
                                        })
                                      }
                                      title={
                                        link
                                          ? `เปิด ${link.dbmNo} ในการเงิน`
                                          : 'สร้างร่าง DBM จากใบวางบิลนี้ในระบบการเงิน'
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                      <span>{link ? link.dbmNo : 'สร้าง DBM'}</span>
                                    </button>
                                  );
                                })()}
                              <button
                                type="button"
                                onClick={() => {
                                  setPrintTargetDocId(doc.id);
                                  setShowPrint(true);
                                }}
                                title="พิมพ์ใบรับวางบิล (A4)"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded"
                              >
                                <Printer className="w-3 h-3" />
                                <span>พิมพ์</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenExistingForm(doc.id)}
                                className="px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded"
                              >
                                เปิดดู
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          {/* Form Top Control Bar with Back to Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleBackToList}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>กลับหน้ารายการ</span>
              </button>

              {workspaceRole === 'vr_menu' && !activeDoc ? (
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'concrete', label: 'ใบวางบิลคอนกรีต (VR)' },
                      { id: 'general', label: 'ใบวางบิลวัสดุทั่วไป (VR)' },
                      { id: 'stone_material', label: 'ใบวางบิลหิน-ทราย (VR)' },
                      { id: 'fuel', label: 'ใบวางบิลค่าน้ำมัน (VR)' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setModeTab(tab.id);
                        setSupplier('');
                        setSelectedDoIds(new Set());
                        setCheckFilter('ALL');
                        setHasVat(true);
                        setWhtRate(0);
                      }}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                        modeTab === tab.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="px-3 py-1.5 text-xs font-semibold text-slate-900 bg-slate-100 border border-slate-200 rounded-lg whitespace-nowrap">
                  {MODE_LABELS[modeTab]}
                </div>
              )}

              <select
                aria-label="เลือกเอกสารรับวางบิลเดิม"
                value={selectedDocId}
                onChange={(e) => handleSelectExistingDoc(e.target.value)}
                className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-800 max-w-xs"
              >
                {isInspectorMode ? (
                  visibleExistingDocs.length === 0 && (
                    <option value="">ไม่มีเอกสารพร้อมตรวจรับ</option>
                  )
                ) : (
                  <option value="">
                    + สร้างเอกสารรับวางบิลใหม่ ({visibleExistingDocs.length} ชุดเดิม)
                  </option>
                )}
                {visibleExistingDocs.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.docNo} [{doc.status}] · {doc.supplier} (
                    {doc.invoiceNo || doc.billingPeriod || '-'}
                    {doc.invoiceNo && doc.billingPeriod ? ` · ${doc.billingPeriod}` : ''})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeDoc &&
                onGoToFinance &&
                ((activeDoc.status === 'ตรวจครบแล้ว' && Boolean(activeDoc.rrNo?.trim())) ||
                  activeDoc.status === 'จ่ายแล้ว') && (() => {
                  const link = crossLinks[`billing:${activeDoc.id}`];
                  return (
                    <button
                      type="button"
                      onClick={() =>
                        onGoToFinance({
                          handoffId: `billing:${activeDoc.id}`,
                          dbmId: link?.dbmId,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>
                        {link ? `เปิด ${link.dbmNo} ที่การเงิน →` : 'เปิด/สร้าง DBM ที่การเงิน →'}
                      </span>
                    </button>
                  );
                })()}
              <button
                type="button"
                disabled={!activeDoc}
                onClick={() => {
                  setPrintTargetDocId(null);
                  setShowPrint(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap disabled:opacity-40"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>พิมพ์ใบรับวางบิล (A4)</span>
              </button>
            </div>
          </div>

          {feedback && (
            <div
              className={`px-4 py-2.5 text-xs font-medium rounded-lg border ${
                feedback.ok
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {weightAlertDos.length > 0 && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 space-y-1">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                <span>
                  พบเที่ยวขนส่งหิน-ทรายน้ำหนักขาดเกิน 1% ({weightAlertDos.map((d) => d.receiptNo).join(', ')}) — พิจารณาเปิด &quot;ใช้ นน.ชั่งจริง&quot; สำหรับค่าบรรทุก
                </span>
              </div>
            </div>
          )}

          {isCreationWorkspace && !activeDoc && pendingPartnerQueues.length > 0 && (
            <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-blue-950">
                  คิวรอวางบิลที่ระบบจัดเตรียมไว้แล้ว ({pendingPartnerQueues.length}{' '}
                  {workspaceRole === 'frt_menu' ? 'ผู้ขนส่ง' : 'คิวร้านค้า'}) — คลิก 1 ครั้งเพื่อดึง DO และตั้งค่าอัตโนมัติ
                </span>
                <span className="text-[11px] text-blue-800">
                  ผู้ใช้เพียงกรอกเลขที่ใบวางบิลคู่ค้า + เทียบยอดหน้าบิล แล้วกดบันทึก
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {pendingPartnerQueues.map((q) => {
                  const isCurr = supplier === q.partner && modeTab === q.modeTab;
                  return (
                    <button
                      key={q.key}
                      type="button"
                      onClick={() => handleSelectPartner(q.partner, false, q.modeTab)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] transition-colors ${
                        isCurr
                          ? 'bg-blue-700 text-white border-blue-700 font-semibold'
                          : 'bg-white hover:bg-blue-100/70 text-slate-800 border-blue-200'
                      }`}
                    >
                      {workspaceRole === 'vr_menu' && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                            isCurr
                              ? 'bg-blue-800 text-blue-100'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {MODE_SHORT_TAGS[q.modeTab]}
                        </span>
                      )}
                      <span className="font-medium">{q.partner}</span>
                      <span
                        className={`font-mono ${isCurr ? 'text-blue-100' : 'text-slate-500'}`}
                      >
                        {q.count} {q.modeTab === 'stone_freight' ? 'เที่ยว' : 'DO'} ·{' '}
                        {formatCurrency(q.totalPreVat)}
                      </span>
                      {q.shortCount > 0 && (
                        <span
                          className={`px-1 py-0.2 rounded text-[10px] font-semibold ${
                            isCurr ? 'bg-rose-500 text-white' : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          ขาด {q.shortCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2-Column Workspace */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-4 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
            <div className="pb-2 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-semibold text-slate-900">
                1. ข้อมูล{billingLeg === 'freight' ? 'วางบิลผู้รับจ้างขนส่ง' : 'หน้าใบวางบิลผู้ขาย'}
              </h3>
              {activeDoc ? (
                <DocRefBadge
                  kind="billing"
                  docNo={activeDoc.docNo}
                  docId={activeDoc.id}
                  className="text-[11px] font-semibold text-blue-800"
                />
              ) : (
                <span className="font-mono text-[11px] font-semibold text-blue-800">
                  {currentDocNo}
                </span>
              )}
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                {billingLeg === 'freight' ? 'ผู้รับจ้างขนส่ง / รถบรรทุก' : 'ผู้ขาย / ร้านค้า / โรงโม่'}{' '}
                <span className="text-rose-600">*</span>
              </label>
              <select
                disabled={isDocLocked}
                value={supplier}
                onChange={(e) => handleSelectPartner(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
              >
                <option value="">-- เลือกคู่ค้า --</option>
                {suppliers.map((s) => {
                  const qInfo = pendingByPartnerMap.get(s);
                  return (
                    <option key={s} value={s}>
                      {s}
                      {qInfo
                        ? ` (รอวางบิล ${qInfo.count} ${
                            billingLeg === 'freight' ? 'เที่ยว' : 'DO'
                          })`
                        : ''}
                    </option>
                  );
                })}
              </select>
              {matchedBillingPartner && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-600">
                  <span className="font-mono">
                    Tax ID: {matchedBillingPartner.taxId || '-'}
                  </span>
                  {getPartnerBranchDisplay(matchedBillingPartner) && (
                    <span>· {getPartnerBranchDisplay(matchedBillingPartner)}</span>
                  )}
                  {getPartnerPndFormLabel(matchedBillingPartner) && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-semibold text-slate-800">
                      {getPartnerPndFormLabel(matchedBillingPartner)}
                    </span>
                  )}
                  {matchedBillingPartner.isVatRegistered === false && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 font-medium text-amber-800">
                      ไม่จด VAT
                    </span>
                  )}
                </div>
              )}
            </div>

            {billingLeg === 'freight' ? (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="font-medium text-slate-700">
                      งวดวางบิล <span className="text-rose-600">*</span>
                    </label>
                    {!isDocLocked && supplier && (
                      <button
                        type="button"
                        onClick={() => setBillingPeriod(freightPeriodSuggestion.nextPeriod)}
                        className="text-[10px] font-medium text-blue-700 hover:underline whitespace-nowrap"
                      >
                        รันงวดถัดไป
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    disabled={isDocLocked}
                    value={billingPeriod}
                    onChange={(e) => setBillingPeriod(e.target.value)}
                    placeholder="เช่น งวด 1/69"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-medium disabled:bg-slate-100"
                  />
                  {supplier && (
                    <div className="mt-1 text-[10px] text-slate-500">
                      {freightPeriodSuggestion.lastPeriod
                        ? `งวดล่าสุดของเจ้านี้: ${freightPeriodSuggestion.lastPeriod} (แนะนำ ${freightPeriodSuggestion.nextPeriod})`
                        : `ยังไม่เคยวางบิลเจ้านี้ (แนะนำ ${freightPeriodSuggestion.nextPeriod})`}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    เลขที่ใบวางบิลผู้รับจ้าง (ถ้ามี)
                  </label>
                  <input
                    type="text"
                    disabled={isDocLocked}
                    value={invoiceNo}
                    onChange={(e) => setInvoiceNo(e.target.value)}
                    placeholder="ไม่บังคับ"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono disabled:bg-slate-100"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  เลขที่ใบวางบิล / ใบแจ้งหนี้ <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  disabled={isDocLocked}
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                  placeholder="ระบุเลขที่บิลคู่ค้า"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono disabled:bg-slate-100"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  วันที่เอกสารคู่ค้า <span className="text-rose-600">*</span>
                </label>
                <input
                  type="date"
                  required
                  disabled={isDocLocked}
                  value={billDate}
                  onChange={(e) => setBillDate(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  วันที่รับวางบิล
                </label>
                <input
                  type="date"
                  disabled={isDocLocked}
                  value={receivedDate}
                  onChange={(e) => setReceivedDate(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="font-medium text-slate-700">วันที่ครบจ่าย</label>
                {!isDocLocked && (
                  <div className="flex items-center gap-1">
                    {([15, 30, 45, 60] as const).map((days) => (
                      <button
                        key={days}
                        type="button"
                        onClick={() =>
                          setDueDate(addDaysIso(receivedDate || billDate || getTodayIso(), days))
                        }
                        className="px-1.5 py-0.5 text-[10px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded"
                        title={`นับ ${days} วันจากวันที่รับวางบิล`}
                      >
                        +{days}ว.
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <input
                type="date"
                disabled={isDocLocked}
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
              />
            </div>

            <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/80 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-700">วิธีชำระ / วางตั๋ว</span>
                <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-200/80 rounded-md">
                  {(
                    [
                      { id: 'TRANSFER', label: 'โอนเงิน' },
                      { id: 'CHEQUE', label: 'เช็ค' },
                      { id: 'AVAL', label: 'ตั๋วอาวัล' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={isDocLocked}
                      onClick={() => setPaymentMethod(m.id)}
                      className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors ${
                        paymentMethod === m.id
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600'
                      } disabled:opacity-60`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
              {paymentMethod !== 'TRANSFER' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-600 mb-0.5">
                      {paymentMethod === 'AVAL' ? 'เลขที่ตั๋วอาวัล' : 'เลขที่เช็ค'}
                    </label>
                    <input
                      type="text"
                      disabled={isDocLocked}
                      value={instrumentNo}
                      onChange={(e) => setInstrumentNo(e.target.value)}
                      placeholder="เช่น AVAL-6911-01"
                      className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono text-[11px] disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <label className="text-[10px] text-slate-600">ครบกำหนดตั๋ว</label>
                      {!isDocLocked && (
                        <button
                          type="button"
                          onClick={() =>
                            setInstrumentDueDate(
                              addDaysIso(receivedDate || billDate || getTodayIso(), 60)
                            )
                          }
                          className="text-[9px] text-indigo-700 hover:underline font-medium"
                        >
                          +60ว.
                        </button>
                      )}
                    </div>
                    <input
                      type="date"
                      disabled={isDocLocked}
                      value={instrumentDueDate}
                      onChange={(e) => setInstrumentDueDate(e.target.value)}
                      className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-[11px] disabled:bg-slate-100"
                    />
                  </div>
                </div>
              )}
            </div>

            {billingLeg === 'freight' && (
              <label className="flex items-center gap-2 p-2.5 bg-indigo-50 border border-indigo-200 rounded-lg cursor-pointer text-indigo-950">
                <input
                  type="checkbox"
                  disabled={isDocLocked}
                  checked={useActualScaleWeight}
                  onChange={(e) => setUseActualScaleWeight(e.target.checked)}
                  className="rounded border-indigo-300 text-indigo-700"
                />
                <span className="font-medium">
                  ใช้ นน.ชั่งจริง (netScale) คำนวณค่าบรรทุกแทน นน.ตามบิล
                </span>
              </label>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-medium text-slate-700">ยอดสุทธิหน้าบิลคู่ค้า (บาท)</label>
                <button
                  type="button"
                  disabled={isDocLocked || totalNet <= 0}
                  onClick={() => setVendorTotalInput(totalNet.toFixed(2))}
                  className="text-[11px] font-medium text-blue-700 hover:underline disabled:opacity-40"
                >
                  ดึงยอดคำนวณชน
                </button>
              </div>
              <input
                type="number"
                step="0.01"
                disabled={isDocLocked}
                value={vendorTotalInput}
                onChange={(e) => setVendorTotalInput(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-semibold text-right disabled:bg-slate-100"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isDocLocked}
                  checked={hasVat}
                  onChange={(e) => setHasVat(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                <span className="font-medium text-slate-700">คิด VAT 7%</span>
              </label>

              <div className="flex items-center gap-1.5">
                <span className="text-slate-600">หัก ณ ที่จ่าย:</span>
                <select
                  aria-label="อัตราภาษีหัก ณ ที่จ่าย"
                  disabled={isDocLocked}
                  value={whtRate}
                  onChange={(e) => setWhtRate(Number(e.target.value) as 0 | 1 | 3)}
                  className="px-2 py-1 border border-slate-300 rounded bg-white font-mono disabled:bg-slate-100"
                >
                  <option value={0}>0%</option>
                  <option value={1}>1%</option>
                  <option value={3}>3%</option>
                </select>
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-indigo-50/70 border border-indigo-200 space-y-2">
              <div className="text-[11px] font-semibold text-indigo-950">
                เอกสาร RR จากโปรแกรมบัญชี Express (ลงก่อนตรวจสอบ/จ่ายเงิน)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-medium text-slate-700 mb-0.5">
                    เลขที่เอกสาร RR (Express)
                  </label>
                  <input
                    type="text"
                    disabled={isDocLocked}
                    value={rrNoInput}
                    onChange={(e) => setRrNoInput(e.target.value)}
                    placeholder="เช่น เลขรับเอกสารใน Express RR-6911-055"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono text-xs disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-slate-700 mb-0.5">
                    วันที่เอกสาร RR
                  </label>
                  <input
                    type="date"
                    disabled={isDocLocked}
                    value={rrDateInput}
                    onChange={(e) => setRrDateInput(e.target.value)}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white text-xs disabled:bg-slate-100"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">หมายเหตุการชนบิล</label>
              <input
                type="text"
                disabled={isDocLocked}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="หมายเหตุเพิ่มเติม (ถ้ามี)"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
              />
            </div>

            {activeDoc ? (
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-700">
                  เอกสารแนบใบวางบิล:
                </span>
                <DocRefBadge kind="billing" docNo={activeDoc.docNo} docId={activeDoc.id} />
              </div>
            ) : (
              <CompactDocAttachField
                label="แนบใบวางบิล / ใบกำกับภาษีคู่ค้า"
                dataUrl={attachmentDataUrl}
                fileName={attachmentName}
                disabled={isReadOnly}
                onChange={(url, name) => {
                  setAttachmentDataUrl(url);
                  setAttachmentName(name);
                }}
              />
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
            <div className="pb-2 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-semibold text-slate-900">3. สรุปผลการตรวจสอบยอด</h3>
              <span className="font-mono text-slate-600">เลือก {selectedDoIds.size} DO</span>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-slate-600">
                <span>มูลค่ารวม (ก่อน VAT)</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {formatCurrency(totalPreVat, true)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>ภาษีมูลค่าเพิ่ม (VAT {hasVat ? '7%' : '0%'})</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {formatCurrency(vatAmount, true)}
                </span>
              </div>
              <div className="flex justify-between text-slate-900 font-semibold pt-1 border-t border-slate-200">
                <span>ยอดสุทธิที่ระบบคำนวณ</span>
                <span className="font-mono tabular-nums text-sm text-blue-800">
                  {formatCurrency(totalNet, true)}
                </span>
              </div>
              {whtRate > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>หัก ณ ที่จ่าย {whtRate}% (สุทธิจ่ายจริง)</span>
                  <span className="font-mono tabular-nums">
                    -{formatCurrency(whtAmount)} (จ่าย {formatCurrency(totalNet - whtAmount, true)})
                  </span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>ผลต่างเทียบหน้าบิลคู่ค้า</span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    !vendorTotalInput
                      ? 'text-slate-400'
                      : Math.abs(diffAmount) < 0.01
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                  }`}
                >
                  {!vendorTotalInput
                    ? 'ยังไม่ระบุยอดบิลคู่ค้า'
                    : Math.abs(diffAmount) < 0.01
                    ? 'ตรงกัน (0.00)'
                    : `${diffAmount > 0 ? '+' : ''}${formatCurrency(diffAmount)}`}
                </span>
              </div>
            </div>

            {(() => {
              const unverifiedSelectedDos = selectedDos.filter(
                (d) => getDoVerificationStatus(d) !== 'VERIFIED'
              );
              if (unverifiedSelectedDos.length === 0) return null;
              const revCount = unverifiedSelectedDos.filter(
                (d) => getDoVerificationStatus(d) === 'REVISION_REQUIRED'
              ).length;
              return (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 text-[11px] space-y-0.5">
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>
                      มี DO ในชุดบิลนี้ {unverifiedSelectedDos.length} ใบ ที่ยังไม่ได้ตรวจยืนยัน
                      {revCount > 0 ? ` (แจ้งแก้ไข ${revCount} ใบ)` : ''}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-amber-800 font-mono">
                    {unverifiedSelectedDos.map((d) => d.receiptNo).join(', ')}
                  </div>
                </div>
              );
            })()}

            {billingCompliance.warnings.length > 0 && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] space-y-1">
                <div className="font-semibold flex items-center gap-1.5 text-amber-950">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span>ข้อควรตรวจสอบด้านภาษี &amp; บัญชีรับเงิน</span>
                </div>
                <ul className="list-disc pl-4 space-y-0.5 text-[10.5px]">
                  {billingCompliance.warnings.map((msg, i) => (
                    <li key={i}>{msg}</li>
                  ))}
                </ul>
              </div>
            )}

            {prPoTrace &&
              (prPoTrace.linkedPrs.length > 0 ||
                prPoTrace.linkedPos.length > 0 ||
                prPoTrace.earlyDoCountWithoutPo > 0) && (
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] space-y-1.5">
                  <div className="font-semibold text-slate-800 flex items-center justify-between gap-2">
                    <span>สายเอกสารต้นทาง (PR → PO → DO → วางบิล)</span>
                    <span className="font-mono text-[10px] text-slate-500">
                      PR {prPoTrace.linkedPrs.length} · PO {prPoTrace.linkedPos.length} · DO {selectedDos.length}
                    </span>
                  </div>
                  {prPoTrace.linkedPrs.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] text-slate-500">ใบขอสั่งซื้อหน้างาน (PR):</div>
                      <div className="flex flex-wrap gap-1.5">
                        {prPoTrace.linkedPrs.map((pr) => (
                          <div
                            key={pr.id}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-white border border-slate-200"
                          >
                            <DocRefBadge kind="pr" docNo={pr.prNo} docId={pr.id} />
                            <span className="text-[10px] text-slate-500">
                              {pr.requester ? `โดย ${pr.requester}` : ''} ({formatThaiDate(pr.requestDate)})
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {prPoTrace.linkedPos.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] text-slate-500">ใบสั่งซื้อ (PO):</div>
                      <div className="flex flex-wrap gap-1.5">
                        {prPoTrace.linkedPos.map((po) => (
                          <div
                            key={po.id}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-white border border-slate-200"
                          >
                            <DocRefBadge kind="po" docNo={po.orderNo} docId={po.id} />
                            <span className="text-[10px] text-slate-500">
                              {formatThaiDate(po.expressPoDate || po.orderDate)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {prPoTrace.earlyDoCountWithoutPo > 0 && (
                    <div className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                      มี DO รับล่วงหน้า {prPoTrace.earlyDoCountWithoutPo} ใบที่ยังไม่ได้ผูกลงเลขใบสั่งซื้อ (PO)
                    </div>
                  )}
                </div>
              )}

            {poAudit && (
              <div
                className={`p-2.5 rounded-lg border text-[11px] space-y-1.5 ${
                  poAudit.hasCriticalVariance
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : poAudit.issues.length > 0
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <div className="flex items-center justify-between font-semibold">
                  <span>3-Way Check เทียบ PO</span>
                  <span>
                    {poAudit.hasCriticalVariance
                      ? 'พบส่วนต่างเกิน PO!'
                      : poAudit.issues.length > 0
                      ? 'รอผูก PO'
                      : `ตรงตาม PO (${poAudit.poGroups.length} ใบ)`}
                  </span>
                </div>
                {poAudit.issues.length > 0 && (
                  <ul className="list-disc pl-4 space-y-0.5 text-[10px]">
                    {poAudit.issues.map((msg, i) => (
                      <li key={i}>{msg}</li>
                    ))}
                  </ul>
                )}
                {poAudit.hasCriticalVariance && track === 'general' && (
                  <div className="pt-1">
                    <label className="block text-[10px] font-semibold text-rose-900 mb-0.5">
                      เหตุผลอนุมัติส่วนต่างเทียบ PO <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      disabled={isDocLocked}
                      value={poAuditOverrideNote}
                      onChange={(e) => setPoAuditOverrideNote(e.target.value)}
                      placeholder="เช่น อนุมัติรับเกินตามหน้างาน / ราคาเหล็กปรับขึ้น"
                      className="w-full px-2 py-1 border border-rose-300 rounded bg-white text-[11px] text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                )}
              </div>
            )}

            {activeDoc?.status === 'แจ้งแก้ไข' && activeDoc.revisionNote && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-900 space-y-0.5">
                <div className="font-semibold flex items-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5 text-rose-700" />
                  <span>เอกสารนี้ถูกผู้ตรวจแจ้งแก้ไข:</span>
                </div>
                <div>{activeDoc.revisionNote}</div>
              </div>
            )}

            {isDocLocked ? (
              <div className="space-y-2.5">
                <div
                  className={`p-2.5 rounded-lg border text-[11px] font-medium ${
                    isPaidDoc
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-blue-50 border-blue-200 text-blue-900'
                  }`}
                >
                  {isPaidDoc
                    ? `จ่ายเงินแล้ว (${activeDoc?.rrNo || '-'}) — ล็อกเอกสารและราคาสมบูรณ์`
                    : `อนุมัติและส่ง Finance แล้ว${
                        activeDoc?.rrNo ? ` (RR: ${activeDoc.rrNo})` : ''
                      } — ล็อกราคา DO ขานี้ รอ Finance ตรวจและจัดทำ DBM`}
                </div>

                {!isPaidDoc && !isReadOnly && activeDoc && (
                  <div className="space-y-2">
                    {!showRevisionForm ? (
                      <button
                        type="button"
                        onClick={() => {
                          setRevisionReasonInput('');
                          setShowRevisionForm(true);
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>แจ้งแก้ไข / ปลดล็อกส่งกลับ</span>
                      </button>
                    ) : (
                      <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 space-y-2">
                        <label className="block text-[11px] font-semibold text-rose-900">
                          ระบุเหตุผล / สิ่งที่ต้องแก้ไข <span className="text-rose-600">*</span>
                        </label>
                        <textarea
                          rows={2}
                          value={revisionReasonInput}
                          onChange={(e) => setRevisionReasonInput(e.target.value)}
                          placeholder="เช่น เลขรับเอกสาร (RR) ไม่ตรง / ราคาต่อหน่วยเกินใบสั่งซื้อ (PO) / ขอตรวจยอดบิลคู่ค้าใหม่"
                          className="w-full px-2.5 py-1.5 border border-rose-300 rounded bg-white text-xs text-slate-900"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setShowRevisionForm(false)}
                            className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded"
                          >
                            ยกเลิก
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSave('REQUEST_REVISION')}
                            className="inline-flex items-center gap-1 px-3 py-1 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>ยืนยันส่งกลับแก้ไข</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              !isReadOnly && (
                <div className="space-y-2 pt-2">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!canSaveDraft}
                      onClick={() => handleSave('DRAFT')}
                      title={
                        !canSaveDraft
                          ? 'ผ่านขั้นตอนบันทึกแบบร่างแล้ว'
                          : undefined
                      }
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-slate-100"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>บันทึกแบบร่าง</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canSubmitRr}
                      onClick={() => handleSave('SUBMIT_RR')}
                      title={
                        isAwaitingAuditDoc
                          ? 'ส่งตรวจแล้ว — อยู่ระหว่างรอผู้ตรวจดำเนินการ'
                          : !rrNoInput.trim()
                          ? 'กรุณากรอกเลขที่เอกสาร RR (เช่น Express / โปรแกรมบัญชีอื่น) ก่อนส่งตรวจ'
                          : undefined
                      }
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 rounded-lg whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-indigo-50"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>บันทึก RR &amp; ส่งตรวจ</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {activeDoc && (
                      <button
                        type="button"
                        disabled={!canRequestRevision}
                        onClick={() => {
                          setRevisionReasonInput('');
                          setShowRevisionForm((v) => !v);
                        }}
                        title={
                          isRevisionDoc
                            ? 'เอกสารอยู่ในสถานะแจ้งแก้ไขแล้ว'
                            : !canRequestRevision
                            ? 'แจ้งแก้ไขได้เมื่อเอกสารเข้าสู่ขั้นตอนรอตรวจแล้ว'
                            : undefined
                        }
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-rose-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>แจ้งแก้ไข</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!canApprove}
                      onClick={() => handleSave('APPROVE')}
                      title={
                        role !== 'admin'
                          ? 'สงวนสิทธิ์ Admin / ผู้บริหาร กดยืนยัน (พร้อมจ่าย)'
                          : !isAwaitingAuditDoc
                          ? 'ต้องส่งตรวจ (รอตรวจ (มี RR)) ก่อนจึงจะยืนยันส่ง Finance ได้'
                          : !rrNoInput.trim()
                          ? 'ต้องบันทึกเลขที่เอกสาร RR (Express) ก่อนจึงจะยืนยันส่ง Finance ได้'
                          : undefined
                      }
                      className={`${
                        activeDoc ? '' : 'col-span-2'
                      } inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-blue-700`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>ยืนยันส่ง Finance</span>
                    </button>
                  </div>

                  {isAwaitingAuditDoc ? (
                    <div className="text-[11px] text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg px-2.5 py-1.5">
                      สถานะปัจจุบัน: <strong>รอตรวจ (มี RR)</strong> — กด &quot;ยืนยันส่ง Finance&quot; หรือ &quot;แจ้งแก้ไข&quot;
                    </div>
                  ) : isRevisionDoc ? (
                    <div className="text-[11px] text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                      สถานะปัจจุบัน: <strong>แจ้งแก้ไข</strong> — แก้ไขข้อมูล/เลข RR แล้วกด &quot;บันทึก RR &amp; ส่งตรวจ&quot; ใหม่
                    </div>
                  ) : !rrNoInput.trim() ? (
                    <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                      ยังไม่มีเลข RR — กด &quot;บันทึกแบบร่าง&quot; ก่อน หรือกรอกเลข RR เพื่อกด &quot;บันทึก RR &amp; ส่งตรวจ&quot;
                    </div>
                  ) : null}

                  {activeDoc && canRequestRevision && showRevisionForm && (
                    <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 space-y-2">
                      <label className="block text-[11px] font-semibold text-rose-900">
                        ระบุเหตุผล / สิ่งที่ต้องแก้ไข <span className="text-rose-600">*</span>
                      </label>
                      <textarea
                        rows={2}
                        value={revisionReasonInput}
                        onChange={(e) => setRevisionReasonInput(e.target.value)}
                        placeholder="เช่น เลขรับเอกสาร (RR) ไม่ตรง / ราคาต่อหน่วยเกินใบสั่งซื้อ (PO) / ขอตรวจยอดบิลคู่ค้าใหม่"
                        className="w-full px-2.5 py-1.5 border border-rose-300 rounded bg-white text-xs text-slate-900"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowRevisionForm(false)}
                          className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSave('REQUEST_REVISION')}
                          className="inline-flex items-center gap-1 px-3 py-1 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>ยืนยันแจ้งแก้ไข</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        </div>

        {/* Right: DO Picker */}
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-900">2. รายการ DO ชนบิล</span>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setRightTab('do')}
                  className={`px-2.5 py-1 text-xs font-medium rounded ${
                    rightTab === 'do' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  รายการบิล ({availableDos.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('spec')}
                  className={`px-2.5 py-1 text-xs font-medium rounded ${
                    rightTab === 'spec' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {billingLeg === 'freight'
                    ? `เส้นทาง & ปรับค่าบรรทุก (${selectedDos.length})`
                    : `สรุปสเปค & ปรับราคา (${specGroups.length})`}
                </button>
              </div>
            </div>

            {rightTab === 'do' && (
              <div className="flex flex-wrap items-center gap-2">
                {track === 'concrete' && concreteCheckNos.length > 0 && (
                  <select
                    aria-label="กรองตามชุดเช็คลิสต์ประจำวัน"
                    value={checkFilter}
                    onChange={(e) => setCheckFilter(e.target.value)}
                    className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
                  >
                    <option value="ALL">เช็คลิสต์: ทั้งหมด (ไม่บังคับ)</option>
                    <option value="CHECKED">เฉพาะที่เช็คประจำวันแล้ว</option>
                    {concreteCheckNos.map((ck) => (
                      <option key={ck} value={ck}>
                        ชุดตรวจ {ck}
                      </option>
                    ))}
                  </select>
                )}
                <div className="relative w-44">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="ค้นหาเอกสารรับ-เบิกวัสดุ (DO), ใบสั่งซื้อ (PO) หรือตั๋วชั่ง..."
                    className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="button"
                  disabled={isDocLocked}
                  onClick={() => setSelectedDoIds(new Set(availableDos.map((d) => d.id)))}
                  className="h-8 px-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap disabled:opacity-40"
                >
                  เลือกทั้งหมด
                </button>
              </div>
            )}
          </div>

          {poAudit && poAudit.poGroups.length > 0 && (
            <div className="px-4 py-2.5 bg-slate-50/90 border-b border-slate-200 space-y-2 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-800">
                  ตรวจเทียบยอดสะสมกับใบสั่งซื้อ (3-Way Match: PO ↔ DO ↔ บิลนี้)
                </span>
                <span className="text-slate-500">
                  อ้างอิง {poAudit.poGroups.length} ใบ PO · รวบรวมยอดรับทุก DO บน PO เดียวกันแล้ว
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {poAudit.poGroups.map((grp) => (
                  <div
                    key={grp.po.id}
                    className={`rounded-lg border p-2 bg-white ${
                      grp.hasAnyIssue ? 'border-rose-200' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        <DocRefBadge kind="po" docNo={grp.po.orderNo} docId={grp.po.id} />
                        {grp.po.paymentTermText && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 text-[10px] font-medium">
                            {grp.po.paymentTermText}
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[10px] text-slate-600">
                        PO รวม {formatCurrency(grp.poOrderedGrandTotal)} · สะสมก่อน VAT{' '}
                        <strong className="text-slate-900">
                          {formatCurrency(grp.cumulativeReceivedExclVat)}
                        </strong>
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-[10px]">
                        <thead>
                          <tr className="text-slate-500 border-b border-slate-100">
                            <th className="py-1 pr-2">รายการใน PO</th>
                            <th className="py-1 px-2 text-right">สั่ง PO</th>
                            <th className="py-1 px-2 text-right">รับสะสมรวม</th>
                            <th className="py-1 px-2 text-right">รอบบิลนี้</th>
                            <th className="py-1 px-2 text-right">ราคา PO</th>
                            <th className="py-1 pl-2 text-right">ราคาบิลนี้</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {grp.lineAudits.map((la) => (
                            <tr key={la.poLineId}>
                              <td className="py-1 pr-2 font-medium text-slate-800">
                                {la.description}
                              </td>
                              <td className="py-1 px-2 text-right font-mono tabular-nums">
                                {formatNumber(la.poOrderedQty)} {la.unit}
                              </td>
                              <td
                                className={`py-1 px-2 text-right font-mono tabular-nums font-semibold ${
                                  la.isQtyOverPo
                                    ? 'text-rose-700'
                                    : la.cumulativeReceivedQty >= la.poOrderedQty - 0.001
                                    ? 'text-emerald-700'
                                    : 'text-blue-700'
                                }`}
                              >
                                {formatNumber(la.cumulativeReceivedQty)}
                                {la.isQtyOverPo && ` (+${formatNumber(la.qtyOverPo)})`}
                              </td>
                              <td className="py-1 px-2 text-right font-mono tabular-nums">
                                {la.currentBillQty > 0 ? formatNumber(la.currentBillQty) : '-'}
                              </td>
                              <td className="py-1 px-2 text-right font-mono tabular-nums text-slate-600">
                                {la.poUnitPriceExclVat > 0
                                  ? formatCurrency(la.poUnitPriceExclVat)
                                  : '-'}
                              </td>
                              <td
                                className={`py-1 pl-2 text-right font-mono tabular-nums font-semibold ${
                                  la.isPriceOverPo
                                    ? 'text-rose-700'
                                    : Math.abs(la.priceDiffPerUnit) > 0.05
                                    ? 'text-amber-700'
                                    : 'text-slate-800'
                                }`}
                              >
                                {la.currentBillAvgUnitPrice > 0
                                  ? formatCurrency(la.currentBillAvgUnitPrice)
                                  : '-'}
                                {la.poUnitPriceExclVat > 0 &&
                                  Math.abs(la.priceDiffPerUnit) > 0.05 &&
                                  ` (${la.priceDiffPerUnit > 0 ? '+' : ''}${formatCurrency(
                                    la.priceDiffPerUnit
                                  )})`}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {rightTab === 'do' ? (
            availableDos.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                ไม่พบใบส่งของ (DO) ที่รอชนบิลตามเงื่อนไขที่เลือก
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-3 py-2.5 w-10 text-center">เลือก</th>
                      <th className="px-3 py-2.5 font-semibold">เลขที่ DO</th>
                      <th className="px-3 py-2.5 font-semibold">เลขที่ PO</th>
                      <th className="px-3 py-2.5 font-semibold">
                        {billingLeg === 'freight' ? 'ขนส่ง / ทะเบียน' : 'ร้านค้า / โรงโม่'}
                      </th>
                      <th className="px-3 py-2.5 font-semibold">วันที่รับ</th>
                      <th className="px-3 py-2.5 font-semibold">
                        {billingLeg === 'freight' ? 'สเปค · เส้นทาง / จุดลง' : 'สเปค / รายการ'}
                      </th>
                      {track === 'concrete' && (
                        <th className="px-3 py-2.5 font-semibold">ชุดตรวจ</th>
                      )}
                      <th className="px-3 py-2.5 font-semibold text-right">
                        {billingLeg === 'freight' ? 'นน.คิดค่าบรรทุก' : 'จำนวน'}
                      </th>
                      <th className="px-3 py-2.5 font-semibold text-right">มูลค่าก่อน VAT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {availableDos.map((d) => {
                      const checked = selectedDoIds.has(d.id);
                      const weightShort = isStoneWeightShortAlert(d);
                      const dedVariance = getDoDeductVariance(d);
                      const useScaleForDo =
                        useActualScaleWeight || d.stoneInfo?.freightWeightBasis === 'SCALE';
                      const freightQty = d.stoneInfo
                        ? useScaleForDo
                          ? d.stoneInfo.netScale
                          : d.stoneInfo.netBill
                        : 0;
                      return (
                        <tr
                          key={d.id}
                          onClick={() => {
                            if (isDocLocked) return;
                            setSelectedDoIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(d.id)) next.delete(d.id);
                              else next.add(d.id);
                              return next;
                            });
                          }}
                          className={`cursor-pointer ${
                            checked ? 'bg-blue-50/60 hover:bg-blue-50' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="px-3 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              disabled={isDocLocked}
                              checked={checked}
                              onChange={(e) => {
                                const c = e.target.checked;
                                setSelectedDoIds((prev) => {
                                  const next = new Set(prev);
                                  if (c) next.add(d.id);
                                  else next.delete(d.id);
                                  return next;
                                });
                              }}
                              className="rounded border-slate-300 text-blue-700"
                            />
                          </td>
                          <td className="px-3 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                            <div>
                              <DocRefBadge kind="do" docNo={d.receiptNo} docId={d.id} />
                            </div>
                            {getDoVerificationStatus(d) === 'PENDING_OFFICE_CHECK' && (
                              <div className="text-[10px] font-sans text-amber-700 font-medium">
                                รอ Office ตรวจ DO
                              </div>
                            )}
                            {getDoVerificationStatus(d) === 'REVISION_REQUIRED' && (
                              <div className="text-[10px] font-sans text-rose-700 font-medium">
                                แจ้งแก้ไข DO
                              </div>
                            )}
                            {weightShort && (
                              <div className="text-[10px] font-sans text-rose-700">
                                นน.ขาด {formatNumber(d.stoneInfo?.weightDiffPct || 0)}%
                              </div>
                            )}
                            {d.deductDocNo && (
                              <div
                                className={`text-[10px] font-sans ${
                                  dedVariance.hasVariance ? 'text-amber-700 font-semibold' : 'text-violet-700'
                                }`}
                              >
                                {d.deductDocNo}
                                {dedVariance.hasVariance &&
                                  ` (${
                                    dedVariance.status === 'SHORT'
                                      ? `หักขาด +${formatCurrency(dedVariance.diffAmount)}`
                                      : `หักเกิน -${formatCurrency(Math.abs(dedVariance.diffAmount))}`
                                  })`}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                            <DocRefBadge kind="po" docNo={d.orderNo} />
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">
                            {billingLeg === 'freight'
                              ? `${d.stoneInfo?.transporter || '-'} (${d.stoneInfo?.truckPlate || '-'})`
                              : d.supplier}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                            {formatThaiDate(d.deliveryDate)}
                          </td>
                          <td className="px-3 py-2.5 text-slate-800">
                            <div>{d.lines.map((l) => l.description).join(' · ')}</div>
                            {billingLeg === 'freight' && (
                              <div className="text-[10px] text-slate-500">
                                เส้นทาง: {d.stoneInfo?.freightRoute || 'ยังไม่ระบุ'} · จุดลง:{' '}
                                {d.kmRange || '-'}
                              </div>
                            )}
                          </td>
                          {track === 'concrete' && (
                            <td className="px-3 py-2.5 font-mono text-[11px] whitespace-nowrap">
                              {d.dailyCheckNo ? (
                                <span className="text-emerald-700 font-medium">{d.dailyCheckNo}</span>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                          )}
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            {billingLeg === 'freight' ? (
                              <div>
                                <div>
                                  {formatNumber(freightQty)}{' '}
                                  {d.stoneInfo?.unit || d.lines[0]?.unit || 'ตัน'}
                                </div>
                                <div className="font-sans text-[10px] text-slate-400">
                                  {useActualScaleWeight
                                    ? 'บังคับใช้ตามชั่ง'
                                    : formatFreightWeightBasis(d.stoneInfo?.freightWeightBasis)}
                                </div>
                              </div>
                            ) : (
                              `${formatNumber(getDoTotalQty(d))} ${d.lines[0]?.unit || ''}`
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {formatCurrency(getDosPreVatAmount(d))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : billingLeg === 'freight' ? (
            <div className="p-4 space-y-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
                <p>
                  อัปเดตเส้นทางจากราคากลาง (อิงวันที่มีผลตามวันที่บิล DO รายใบ) หรือกำหนดเรทค่าบรรทุกกลับเข้าตาราง DO ได้ทั้งแบบกลุ่มและรายใบ —{' '}
                  <span className="text-slate-800 font-medium">
                    ระบบคงยอด DED ที่หักผู้รับเหมาไปแล้วไว้เหมือนเดิมและเตือนหากหักขาด/เกิน
                  </span>
                </p>
              </div>

              {selectedDos.length === 0 ? (
                <div className="p-8 text-center text-slate-500">กรุณาเลือกบิล DO ก่อน</div>
              ) : (
                <>
                  {/* Section A: Group Adjustment by Route + Drop Location */}
                  <div className="space-y-2">
                    <h4 className="font-semibold text-slate-900">
                      ก. ปรับค่าบรรทุกเป็นกลุ่ม (ตามเส้นทางเดิม &amp; จุดลง กม.)
                    </h4>
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                            <th className="p-2.5">เส้นทางเดิม / จุดลง</th>
                            <th className="p-2.5 text-center">จำนวน DO</th>
                            <th className="p-2.5 text-right">นน.รวม</th>
                            <th className="p-2.5 text-right">เรทเดิม</th>
                            <th className="p-2.5 text-right">ยอดรวมเดิม</th>
                            <th className="p-2.5 min-w-[230px]">เลือกเส้นทางจากราคากลาง</th>
                            <th className="p-2.5 min-w-[210px]">หรือระบุเรทเอง (บาท/หน่วย)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {freightGroups.map((grp) => {
                            const groupDisabled = isReadOnly || grp.anyLocked || isDocLocked;
                            const selectedCatalogKey = groupRoutePicks[grp.key] ?? '';
                            const rateInput = groupRateInputs[grp.key] ?? '';
                            const basisInput = groupBasisInputs[grp.key] ?? 'DO_BILL';
                            return (
                              <tr key={grp.key}>
                                <td className="p-2.5">
                                  <div className="font-medium text-slate-900">
                                    {grp.route || (
                                      <span className="text-amber-700">(ยังไม่ระบุเส้นทาง)</span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    จุดลง: {grp.kmRange}
                                  </div>
                                  {grp.dedCount > 0 && (
                                    <div className="text-[10px] text-amber-700 font-medium mt-0.5">
                                      มี {grp.dedCount} ใบออก DED แล้ว
                                    </div>
                                  )}
                                </td>
                                <td className="p-2.5 text-center font-mono">{grp.dos.length}</td>
                                <td className="p-2.5 text-right font-mono tabular-nums">
                                  {formatNumber(grp.totalQty)}
                                </td>
                                <td className="p-2.5 text-right font-mono tabular-nums">
                                  {grp.hasMixedRates
                                    ? 'หลายเรท'
                                    : formatCurrency(grp.oldRate)}
                                </td>
                                <td className="p-2.5 text-right font-mono tabular-nums font-semibold">
                                  {formatCurrency(grp.totalAmount)}
                                </td>
                                <td className="p-2.5">
                                  <div className="flex items-center gap-1.5">
                                    <select
                                      aria-label={`เลือกเส้นทางราคากลางสำหรับกลุ่ม ${grp.route || grp.kmRange}`}
                                      disabled={groupDisabled}
                                      value={selectedCatalogKey}
                                      onChange={(e) =>
                                        setGroupRoutePicks((prev) => ({
                                          ...prev,
                                          [grp.key]: e.target.value,
                                        }))
                                      }
                                      className="flex-1 min-w-0 px-2 py-1 border border-slate-300 rounded bg-white text-[11px] disabled:bg-slate-100"
                                    >
                                      <option value="">-- เลือกเส้นทาง --</option>
                                      {freightCatalogOptions.map((opt) => (
                                        <option key={opt.key} value={opt.key}>
                                          {opt.route} ({formatNumber(opt.distanceKm)} กม. · ล่าสุด{' '}
                                          {formatCurrency(opt.latestEntry.ratePerTon)})
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={groupDisabled || !selectedCatalogKey}
                                      onClick={() =>
                                        applyCatalogRouteToDos(grp.dos, selectedCatalogKey)
                                      }
                                      className="px-2 py-1 text-[11px] font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded whitespace-nowrap disabled:opacity-40"
                                    >
                                      ใช้ราคากลาง
                                    </button>
                                  </div>
                                </td>
                                <td className="p-2.5">
                                  <div className="flex items-center gap-1">
                                    <select
                                      aria-label="ฐานน้ำหนักกลุ่ม"
                                      disabled={groupDisabled}
                                      value={basisInput}
                                      onChange={(e) =>
                                        setGroupBasisInputs((prev) => ({
                                          ...prev,
                                          [grp.key]: e.target.value as FreightWeightBasis,
                                        }))
                                      }
                                      className="px-1.5 py-1 border border-slate-300 rounded bg-white text-[11px] disabled:bg-slate-100"
                                    >
                                      <option value="DO_BILL">ตาม DO</option>
                                      <option value="SCALE">ตามชั่ง</option>
                                    </select>
                                    <input
                                      type="number"
                                      step="0.01"
                                      disabled={groupDisabled}
                                      value={rateInput}
                                      onChange={(e) =>
                                        setGroupRateInputs((prev) => ({
                                          ...prev,
                                          [grp.key]: e.target.value,
                                        }))
                                      }
                                      placeholder={grp.hasMixedRates ? 'เรทใหม่' : String(grp.oldRate)}
                                      className="w-20 px-2 py-1 border border-slate-300 rounded font-mono text-right disabled:bg-slate-100"
                                    />
                                    <button
                                      type="button"
                                      disabled={groupDisabled}
                                      onClick={() =>
                                        applyManualFreightToDos(
                                          grp.dos,
                                          Number(rateInput),
                                          basisInput
                                        )
                                      }
                                      className="px-2 py-1 text-[11px] font-medium text-white bg-blue-700 hover:bg-blue-800 rounded whitespace-nowrap disabled:opacity-40"
                                    >
                                      ปรับเรท
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Section B: Per-DO Individual Freight Adjustment */}
                  <div className="space-y-2">
                    <h4 className="font-semibold text-slate-900">
                      ข. ปรับเส้นทาง / ค่าบรรทุกรายใบ DO ({selectedDos.length} ใบ)
                    </h4>
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                            <th className="p-2">DO / วันที่</th>
                            <th className="p-2">จุดลง / เส้นทางปัจจุบัน</th>
                            <th className="p-2 text-right">เรท / รวมเดิม</th>
                            <th className="p-2 min-w-[230px]">เลือกเส้นทางจากราคากลาง</th>
                            <th className="p-2 w-40">หรือเรทเอง (บาท)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {selectedDos.map((d) => {
                            const s = d.stoneInfo;
                            if (!s) return null;
                            const rowDisabled =
                              isReadOnly || isDocLocked || isDoFreightLocked(d, billingDocs);
                            const rowCatalogKey = doRoutePicks[d.id] ?? '';
                            const pickedOpt = freightCatalogOptions.find(
                              (o) => o.key === rowCatalogKey
                            );
                            const previewResolved = pickedOpt
                              ? resolveEffectiveFreightPrice(
                                  freightPrices,
                                  project.id,
                                  pickedOpt.route,
                                  pickedOpt.distanceKm,
                                  d.deliveryDate
                                )
                              : null;
                            const rowRate = doRateInputs[d.id] ?? '';
                            const dedVar = getDoDeductVariance(d);

                            return (
                              <tr key={d.id}>
                                <td className="p-2 whitespace-nowrap">
                                  <div className="font-mono font-semibold text-slate-900">
                                    {d.receiptNo}
                                  </div>
                                  <div className="font-mono text-[10px] text-slate-500">
                                    {formatThaiDate(d.deliveryDate)}
                                  </div>
                                  {d.deductDocNo && (
                                    <div
                                      className={`text-[10px] font-medium ${
                                        dedVar.hasVariance ? 'text-amber-700' : 'text-violet-700'
                                      }`}
                                    >
                                      {d.deductDocNo}
                                      {dedVar.hasVariance &&
                                        (dedVar.status === 'SHORT'
                                          ? ` · หักขาด +${formatCurrency(dedVar.diffAmount)}`
                                          : ` · หักเกิน -${formatCurrency(Math.abs(dedVar.diffAmount))}`)}
                                    </div>
                                  )}
                                </td>
                                <td className="p-2">
                                  <div className="font-medium text-slate-800">
                                    {s.freightRoute || (
                                      <span className="text-amber-700">ยังไม่ระบุเส้นทาง</span>
                                    )}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    จุดลง: {d.kmRange || '-'} ·{' '}
                                    {formatFreightWeightBasis(s.freightWeightBasis)}
                                  </div>
                                </td>
                                <td className="p-2 text-right font-mono tabular-nums whitespace-nowrap">
                                  <div>{formatCurrency(s.freightRate)}</div>
                                  <div className="text-[10px] text-slate-500">
                                    รวม {formatCurrency(getDosPreVatAmount(d))}
                                  </div>
                                </td>
                                <td className="p-2">
                                  <div className="flex items-center gap-1.5">
                                    <select
                                      aria-label={`เลือกเส้นทางราคากลางสำหรับ ${d.receiptNo}`}
                                      disabled={rowDisabled}
                                      value={rowCatalogKey}
                                      onChange={(e) =>
                                        setDoRoutePicks((prev) => ({
                                          ...prev,
                                          [d.id]: e.target.value,
                                        }))
                                      }
                                      className="flex-1 min-w-0 px-2 py-1 border border-slate-300 rounded bg-white text-[11px] disabled:bg-slate-100"
                                    >
                                      <option value="">-- เลือกเส้นทาง --</option>
                                      {freightCatalogOptions.map((opt) => (
                                        <option key={opt.key} value={opt.key}>
                                          {opt.route} ({formatNumber(opt.distanceKm)} กม.)
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={rowDisabled || !rowCatalogKey}
                                      onClick={() => applyCatalogRouteToDos([d], rowCatalogKey)}
                                      className="px-2 py-1 text-[11px] font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded whitespace-nowrap disabled:opacity-40"
                                    >
                                      ใช้เส้นทาง
                                    </button>
                                  </div>
                                  {pickedOpt && (
                                    <div
                                      className={`mt-0.5 text-[10px] ${
                                        previewResolved ? 'text-indigo-700' : 'text-rose-700'
                                      }`}
                                    >
                                      {previewResolved
                                        ? `ณ วันที่บิล: ${formatCurrency(previewResolved.ratePerTon)} บ./ตัน (${formatFreightWeightBasis(previewResolved.weightBasis)})`
                                        : 'ไม่พบราคาที่มีผล ณ วันที่บิลนี้'}
                                    </div>
                                  )}
                                </td>
                                <td className="p-2">
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      step="0.01"
                                      disabled={rowDisabled}
                                      value={rowRate}
                                      onChange={(e) =>
                                        setDoRateInputs((prev) => ({
                                          ...prev,
                                          [d.id]: e.target.value,
                                        }))
                                      }
                                      placeholder={String(s.freightRate)}
                                      className="w-20 px-2 py-1 border border-slate-300 rounded font-mono text-right disabled:bg-slate-100"
                                    />
                                    <button
                                      type="button"
                                      disabled={rowDisabled}
                                      onClick={() =>
                                        applyManualFreightToDos([d], Number(rowRate))
                                      }
                                      className="px-2 py-1 text-[11px] font-medium text-white bg-blue-700 hover:bg-blue-800 rounded whitespace-nowrap disabled:opacity-40"
                                    >
                                      บันทึก
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="p-4 space-y-3 text-xs">
              <p className="text-slate-600">
                ปรับราคาต่อหน่วยกลับเข้าตารางรายการ DO ที่ยังไม่ปิดยอด/จ่ายเงิน —{' '}
                <span className="text-slate-800 font-medium">
                  กรณีออกใบหักผู้รับเหมา (DED) ไปก่อนแล้ว ระบบจะคงยอด DED เดิมไว้และแจ้งเตือนหักขาด/เกิน
                </span>
              </p>
              {specGroups.length === 0 ? (
                <div className="p-8 text-center text-slate-500">กรุณาเลือกบิล DO ก่อน</div>
              ) : (
                <table className="w-full text-left border-collapse border border-slate-200 rounded-lg overflow-hidden">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="p-2.5">สเปค / รายการ</th>
                      <th className="p-2.5 text-center">จำนวน DO</th>
                      <th className="p-2.5 text-right">ปริมาณรวม</th>
                      <th className="p-2.5 text-right">ราคา PO</th>
                      <th className="p-2.5 text-right">ราคาเดิม</th>
                      <th className="p-2.5 text-right">ยอดรวมเดิม</th>
                      <th className="p-2.5 w-36 text-center">ราคาใหม่ (ก่อน VAT)</th>
                      <th className="p-2.5 w-24 text-center">ปรับราคา</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {specGroups.map((grp) => {
                      const rowDisabled = isReadOnly || grp.anyLocked || isDocLocked;
                      const poPriceRef = poPriceBySpec.get(grp.spec.trim().toLowerCase());
                      const priceExceedsPo =
                        poPriceRef !== undefined &&
                        poPriceRef > 0 &&
                        grp.oldUnitPrice > poPriceRef + 0.05;
                      const draftPriceNum = Number(specPriceInputs[grp.spec]);
                      const draftExceedsPo =
                        poPriceRef !== undefined &&
                        poPriceRef > 0 &&
                        Number.isFinite(draftPriceNum) &&
                        draftPriceNum > poPriceRef + 0.05;
                      return (
                        <tr key={grp.spec}>
                          <td className="p-2.5">
                            <div className="font-medium text-slate-900">{grp.spec}</div>
                            {grp.dedCount > 0 && (
                              <div className="text-[10px] text-amber-700 font-medium mt-0.5">
                                มี {grp.dedCount} ใบออก DED แล้ว (คงยอด DED เดิม + เตือนผลต่าง)
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 text-center font-mono">{grp.doIds.length}</td>
                          <td className="p-2.5 text-right font-mono tabular-nums">
                            {formatNumber(grp.totalQty)}
                          </td>
                          <td className="p-2.5 text-right font-mono tabular-nums text-slate-600">
                            {poPriceRef !== undefined && poPriceRef > 0
                              ? formatCurrency(poPriceRef)
                              : '-'}
                          </td>
                          <td
                            className={`p-2.5 text-right font-mono tabular-nums ${
                              priceExceedsPo ? 'text-rose-700 font-semibold' : ''
                            }`}
                          >
                            {grp.hasMixedPrices
                              ? 'หลายราคา'
                              : formatCurrency(grp.oldUnitPrice)}
                          </td>
                          <td className="p-2.5 text-right font-mono tabular-nums font-semibold">
                            {formatCurrency(grp.totalAmount)}
                          </td>
                          <td className="p-2.5">
                            <input
                              type="number"
                              step="0.01"
                              disabled={rowDisabled}
                              value={specPriceInputs[grp.spec] ?? ''}
                              onChange={(e) =>
                                setSpecPriceInputs((prev) => ({
                                  ...prev,
                                  [grp.spec]: e.target.value,
                                }))
                              }
                              placeholder={
                                grp.hasMixedPrices ? 'ราคาใหม่' : String(grp.oldUnitPrice)
                              }
                              className={`w-full px-2 py-1 border rounded font-mono text-right disabled:bg-slate-100 ${
                                draftExceedsPo ? 'border-rose-500 bg-rose-50/40' : 'border-slate-300'
                              }`}
                            />
                            {draftExceedsPo && (
                              <div className="text-[10px] text-rose-700 font-medium mt-0.5 text-right">
                                เกิน PO (+{formatCurrency(round2(draftPriceNum - poPriceRef!))})
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 text-center">
                            <button
                              type="button"
                              disabled={rowDisabled}
                              onClick={() => {
                                if (isReadOnly || isDocLocked) return;
                                const newPrice = Number(specPriceInputs[grp.spec]);
                                if (!Number.isFinite(newPrice) || newPrice <= 0) {
                                  setFeedback({
                                    text: `กรุณาระบุราคาใหม่ของ "${grp.spec}" มากกว่า 0`,
                                    ok: false,
                                  });
                                  return;
                                }
                                onBatchAdjustDoPrice(grp.doIds, grp.spec, newPrice);
                                const overPoWarn =
                                  poPriceRef && newPrice > poPriceRef + 0.05
                                    ? ` · คำเตือน: ราคาใหม่สูงกว่าราคา PO (${formatCurrency(poPriceRef)})`
                                    : '';
                                setFeedback({
                                  text:
                                    (grp.dedCount > 0
                                      ? `ปรับราคาสเปค "${grp.spec}" เป็น ${formatCurrency(newPrice)} แล้ว (พบ ${grp.dedCount} ใบที่ออก DED แล้ว — คงยอด DED เดิมและแจ้งเตือนหักขาด/เกิน)`
                                      : `ปรับราคาสเปค "${grp.spec}" เป็น ${formatCurrency(newPrice)} แล้ว`) +
                                    overPoWarn,
                                  ok: !(poPriceRef && newPrice > poPriceRef + 0.05),
                                });
                              }}
                              className="px-2.5 py-1 text-[11px] font-medium text-white bg-blue-700 hover:bg-blue-800 rounded disabled:opacity-40"
                            >
                              ปรับราคา
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}
          </div>
        </div>
        </>
      )}

      {showPrint && modalBillingDoc && (
        <PrintVoucherModal
          mode="billing"
          project={project}
          billingDoc={modalBillingDoc}
          linkedDos={deliveryOrders.filter((d) => modalBillingDoc.deliveryOrderIds.includes(d.id))}
          onClose={() => {
            setShowPrint(false);
            setPrintTargetDocId(null);
          }}
        />
      )}
    </div>
  );
};
