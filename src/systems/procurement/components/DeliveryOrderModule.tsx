import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  FileUp,
  PackageCheck,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  AllocationMode,
  BillingAuditDoc,
  BoqItem,
  ConcretePriceEntry,
  ContractorDeductionDoc,
  ContractorPriceEntry,
  DeliveryOrder,
  DeliveryOrderLine,
  FreightPriceEntry,
  FreightWeightBasis,
  MaterialIssueRecord,
  MaterialTrack,
  NavigationSection,
  PartnerMasterEntry,
  PartnerRole,
  Project,
  PurchaseOrder,
  PurchaseRequisition,
  StoneDestination,
  StonePriceEntry,
  StoneTransportMode,
  UserRole,
} from '../types/procurement';
import {
  computePoStats,
  computeStoneMetrics,
  formatCurrency,
  formatFreightWeightBasis,
  formatNumber,
  formatThaiDate,
  getDoVerificationStatus,
  getLineTotalExclVat,
  getPoLineUnitPriceExclVat,
  getPoVatMode,
  getTodayIso,
  isDoEditable,
  isDoFreightLocked,
  isDoLinkedToPo,
  isDoMaterialLocked,
  matchDoLineToPoLine,
  resolveEffectiveConcretePrice,
  resolveEffectiveContractorPrice,
  resolveEffectiveFreightPrice,
  resolveEffectiveStonePrice,
  round2,
} from '../utils/formatters';
import { normalizePartnerKey } from '../utils/partnerUtils';
import { ImagePreviewPane } from './ImagePreviewPane';
import { TableSection } from './TableSection';
import { DailyChecklistModule } from './DailyChecklistModule';
import { useDocAttachment } from '../contexts/DocAttachmentContext';
import { PartnerSelectControl } from './PartnerSelectControl';
import { CsvImportModal, CsvImportModeOption } from './CsvImportModal';
import {
  DO_CSV_SAMPLES,
  DoImportPayload,
  parseConcreteDoCsv,
  parseGeneralDoCsv,
  parseGeneralMaterialIssuesCsv,
  parseStoneDoCsv,
} from '../utils/csvImportUtils';

export type TrackSubTab = 'do' | 'checklist';

interface DeliveryOrderModuleProps {
  project: Project;
  projectId: string;
  companyName: string;
  role: UserRole;
  isReadOnly?: boolean;
  activeTrack: MaterialTrack;
  activeSubTab: TrackSubTab;
  onChangeSubTab: (tab: TrackSubTab) => void;
  onChangeTrack: (track: MaterialTrack) => void;
  onNavigateSection?: (section: NavigationSection) => void;
  deliveryOrders: DeliveryOrder[];
  purchaseOrders: PurchaseOrder[];
  purchaseRequisitions?: PurchaseRequisition[];
  boqItems: BoqItem[];
  concretePrices: ConcretePriceEntry[];
  contractorPrices: ContractorPriceEntry[];
  freightPrices: FreightPriceEntry[];
  stonePrices: StonePriceEntry[];
  materialIssues: MaterialIssueRecord[];
  billingDocs: BillingAuditDoc[];
  deductionDocs: ContractorDeductionDoc[];
  partners?: PartnerMasterEntry[];
  onQuickAddPartner?: (payload: {
    name: string;
    roles: PartnerRole[];
    creditDays?: number;
    source: 'MASTER' | 'SITE_QUICK';
  }) => void;
  openCreateSignal: number;
  onConsumeCreateSignal?: () => void;
  onSaveDo: (
    doPayload: Omit<
      DeliveryOrder,
      | 'id'
      | 'savedAt'
      | 'dailyCheckNo'
      | 'billingDocNo'
      | 'vendorInvoiceNo'
      | 'rrNo'
      | 'paidDate'
      | 'deductDocNo'
      | 'deductPeriod'
      | 'deductDate'
      | 'isLocked'
      | 'priceSnapshotLocked'
      | 'materialPriceLocked'
      | 'freightPriceLocked'
      | 'deductSnapshotTotal'
      | 'deductBuyPreVatSnapshot'
      | 'deductFreightPreVatSnapshot'
      | 'version'
    >
  ) => void;
  onUpdateDo?: (
    id: string,
    doPayload: Omit<
      DeliveryOrder,
      | 'id'
      | 'savedAt'
      | 'dailyCheckNo'
      | 'billingDocNo'
      | 'vendorInvoiceNo'
      | 'rrNo'
      | 'paidDate'
      | 'deductDocNo'
      | 'deductPeriod'
      | 'deductDate'
      | 'isLocked'
      | 'priceSnapshotLocked'
      | 'materialPriceLocked'
      | 'freightPriceLocked'
      | 'deductSnapshotTotal'
      | 'deductBuyPreVatSnapshot'
      | 'deductFreightPreVatSnapshot'
      | 'version'
    >
  ) => void;
  onDeleteDo: (id: string) => void;
  onVerifyDo?: (id: string) => void;
  onRequestDoRevision?: (id: string, reason: string) => void;
  onAddMaterialIssue: (issue: Omit<MaterialIssueRecord, 'id' | 'deductDocNo'>) => void;
  onImportDos?: (payloads: DoImportPayload[]) => void;
  onImportMaterialIssues?: (
    issues: Omit<MaterialIssueRecord, 'id' | 'deductDocNo'>[]
  ) => void;
  onSaveDailyCheckBatch: (
    checkNo: string,
    selectedIds: string[],
    visibleIds: string[]
  ) => void;
  externalDocId?: string;
  externalDocSignal?: number;
}

export const DeliveryOrderModule: React.FC<DeliveryOrderModuleProps> = ({
  project,
  projectId,
  companyName,
  role,
  isReadOnly = false,
  activeTrack,
  activeSubTab,
  onChangeSubTab,
  onChangeTrack,
  onNavigateSection,
  deliveryOrders,
  purchaseOrders,
  purchaseRequisitions = [],
  boqItems,
  concretePrices,
  contractorPrices,
  freightPrices,
  stonePrices,
  materialIssues,
  billingDocs,
  deductionDocs,
  partners = [],
  onQuickAddPartner,
  openCreateSignal,
  onConsumeCreateSignal,
  onSaveDo,
  onUpdateDo,
  onDeleteDo,
  onVerifyDo,
  onRequestDoRevision,
  onAddMaterialIssue,
  onImportDos,
  onImportMaterialIssues,
  onSaveDailyCheckBatch,
  externalDocId,
  externalDocSignal = 0,
}) => {
  const showFinancials = role !== 'site';
  const docCtx = useDocAttachment();
  const [search, setSearch] = useState('');
  const [doStatusFilter, setDoStatusFilter] = useState<
    'all' | 'pending_verify' | 'revision_required' | 'pending_billing' | 'pending_deduct'
  >('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [editingDoId, setEditingDoId] = useState<string | null>(null);
  const [lastSavedNotice, setLastSavedNotice] = useState<{
    receiptNo: string;
    supplier: string;
    orderNo: string;
    isEdit: boolean;
    needsBilling: boolean;
    needsFreightBilling: boolean;
    needsDeduct: boolean;
    contractor: string;
  } | null>(null);

  React.useEffect(() => {
    setLastSavedNotice(null);
  }, [activeTrack]);

  const editingDo = useMemo(
    () => (editingDoId ? deliveryOrders.find((d) => d.id === editingDoId) || null : null),
    [editingDoId, deliveryOrders]
  );
  const editMaterialLocked = editingDo
    ? isDoMaterialLocked(editingDo, billingDocs)
    : false;
  const editFreightLocked = editingDo
    ? isDoFreightLocked(editingDo, billingDocs)
    : false;
  const editDeductLocked = editingDo ? Boolean(editingDo.deductDocNo) : false;

  const track = activeTrack;
  const effectiveSubTab: TrackSubTab =
    activeTrack === 'concrete' && activeSubTab === 'checklist' ? 'checklist' : 'do';

  const trackCounts = useMemo(() => {
    const trackDos = deliveryOrders.filter((d) => d.materialTrack === activeTrack);
    const pendingDailyChecklist =
      activeTrack === 'concrete' ? trackDos.filter((d) => !d.dailyCheckNo).length : 0;
    const pendingVerifyCount = trackDos.filter(
      (d) => getDoVerificationStatus(d) === 'PENDING_OFFICE_CHECK'
    ).length;
    const revisionRequiredCount = trackDos.filter(
      (d) => getDoVerificationStatus(d) === 'REVISION_REQUIRED'
    ).length;

    return {
      doCount: trackDos.length,
      pendingDailyChecklist,
      pendingVerifyCount,
      revisionRequiredCount,
    };
  }, [deliveryOrders, activeTrack]);

  // Clear row selection and reset modal when switching dedicated track page
  React.useEffect(() => {
    setSelectedIds(new Set());
    setDoStatusFilter('all');
    setShowCreateModal(false);
    setEditingDoId(null);
  }, [activeTrack]);

  // Sync top-bar primary CTA trigger and consume immediately so future remounts stay closed
  React.useEffect(() => {
    if (openCreateSignal > 0) {
      if (!isReadOnly) {
        onChangeSubTab('do');
        resetForm();
        setShowCreateModal(true);
      }
      onConsumeCreateSignal?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCreateSignal, isReadOnly]);

  React.useEffect(() => {
    if (!externalDocId || externalDocSignal <= 0) return;
    const target = deliveryOrders.find((d) => d.id === externalDocId);
    if (!target) return;
    onChangeSubTab('do');
    setDoStatusFilter('all');
    setSearch(target.receiptNo);
    if (
      role === 'site' &&
      getDoVerificationStatus(target) === 'REVISION_REQUIRED' &&
      isDoEditable(target, billingDocs, role)
    ) {
      startEditDo(target);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDocId, externalDocSignal]);

  // Shared Create Form State
  const [receiptNo, setReceiptNo] = useState('');
  const [deliveryDate, setDeliveryDate] = useState(getTodayIso());
  const [orderNo, setOrderNo] = useState('');
  const [prId, setPrId] = useState('');
  const [prNo, setPrNo] = useState('');
  const [supplier, setSupplier] = useState('');
  const [contractor, setContractor] = useState('');
  const [job, setJob] = useState('');
  const [kmRange, setKmRange] = useState('');
  const [boqItemId, setBoqItemId] = useState('');
  const [notes, setNotes] = useState('');
  const [attachmentDataUrl, setAttachmentDataUrl] = useState<string | undefined>();
  const [attachmentName, setAttachmentName] = useState<string | undefined>();
  const [formError, setFormError] = useState('');

  // Concrete-specific state
  const [concreteAlloc, setConcreteAlloc] = useState<'SINGLE' | 'CENTRAL_STORE'>('SINGLE');
  const [productCode, setProductCode] = useState('');
  const [strength, setStrength] = useState('');
  const [concreteQty, setConcreteQty] = useState('');
  const [concreteManualPrice, setConcreteManualPrice] = useState('');

  // General-specific state
  const [generalAlloc, setGeneralAlloc] = useState<AllocationMode>('SINGLE');
  const [generalHasVat, setGeneralHasVat] = useState(true);
  const [generalLines, setGeneralLines] = useState<
    (Omit<DeliveryOrderLine, 'id'> & { id?: string; contractorRateOverride?: string })[]
  >([
    {
      itemCode: '',
      description: '',
      unit: 'ชิ้น',
      quantity: 0,
      unitPriceExclVat: 0,
      discount: 0,
      contractorRateInclVat: 0,
      contractorRateOverride: '',
    },
  ]);

  // Stone & Weighbridge state
  const [stoneTransportMode, setStoneTransportMode] = useState<StoneTransportMode | ''>('');
  const [stoneDest, setStoneDest] = useState<StoneDestination | ''>('');
  const [transporter, setTransporter] = useState('');
  const [truckPlate, setTruckPlate] = useState('');
  const [stoneType, setStoneType] = useState('หิน 3/4 นิ้ว');
  const [stoneUnit, setStoneUnit] = useState('ตัน');
  const [stoneUnitTouched, setStoneUnitTouched] = useState(false);
  const [stoneDirectBillQty, setStoneDirectBillQty] = useState('');
  const [stoneDirectScaleQty, setStoneDirectScaleQty] = useState('');
  const [inBill, setInBill] = useState('');
  const [outBill, setOutBill] = useState('');
  const [stoneUnitPrice, setStoneUnitPrice] = useState('');
  const [scaleTicketNo, setScaleTicketNo] = useState('');
  const [inScale, setInScale] = useState('');
  const [outScale, setOutScale] = useState('');
  const [freightRate, setFreightRate] = useState('');
  const [freightRoute, setFreightRoute] = useState('');
  const [freightDistanceKm, setFreightDistanceKm] = useState('');
  const [freightWeightBasis, setFreightWeightBasis] = useState<FreightWeightBasis>('DO_BILL');

  const resetForm = () => {
    setReceiptNo('');
    setDeliveryDate(getTodayIso());
    setOrderNo('');
    setPrId('');
    setPrNo('');
    setSupplier('');
    setContractor('');
    setJob('');
    setKmRange('');
    setBoqItemId('');
    setNotes('');
    setAttachmentDataUrl(undefined);
    setAttachmentName(undefined);
    setFormError('');

    setEditingDoId(null);
    setConcreteAlloc('SINGLE');
    setProductCode('');
    setStrength('');
    setConcreteQty('');
    setConcreteManualPrice('');

    setGeneralAlloc('SINGLE');
    setGeneralHasVat(true);
    setGeneralLines([
      {
        itemCode: '',
        description: '',
        unit: 'ชิ้น',
        quantity: 0,
        unitPriceExclVat: 0,
        discount: 0,
        contractorRateInclVat: 0,
        contractorRateOverride: '',
      },
    ]);

    setStoneTransportMode('');
    setStoneDest('');
    setTransporter('');
    setTruckPlate('');
    setStoneType('หิน 3/4 นิ้ว');
    setStoneUnit('ตัน');
    setStoneUnitTouched(false);
    setStoneDirectBillQty('');
    setStoneDirectScaleQty('');
    setInBill('');
    setOutBill('');
    setStoneUnitPrice('');
    setScaleTicketNo('');
    setInScale('');
    setOutScale('');
    setFreightRate('');
    setFreightRoute('');
    setFreightDistanceKm('');
    setFreightWeightBasis('DO_BILL');
  };

  const selectedPo = useMemo(() => {
    const clean = orderNo.trim().toLowerCase();
    if (!clean) return undefined;
    return purchaseOrders.find(
      (p) => p.materialTrack === track && p.orderNo.trim().toLowerCase() === clean
    );
  }, [purchaseOrders, orderNo, track]);

  const crossTrackPo = useMemo(() => {
    const clean = orderNo.trim().toLowerCase();
    if (!clean || selectedPo) return undefined;
    return purchaseOrders.find(
      (p) => p.materialTrack !== track && p.orderNo.trim().toLowerCase() === clean
    );
  }, [purchaseOrders, orderNo, track, selectedPo]);

  const selectedPoStats = useMemo(
    () => (selectedPo ? computePoStats(selectedPo, deliveryOrders) : null),
    [selectedPo, deliveryOrders]
  );

  const selectedPoLineBalances = useMemo(() => {
    if (!selectedPo) return [];
    const poVatMode = getPoVatMode(selectedPo);
    const priorDos = deliveryOrders.filter(
      (d) => d.id !== editingDoId && isDoLinkedToPo(d, selectedPo)
    );
    return selectedPo.lines.map((pl) => {
      let receivedBefore = 0;
      priorDos.forEach((d) => {
        d.lines.forEach((dl) => {
          const m = matchDoLineToPoLine(dl, selectedPo.lines);
          if (m && m.id === pl.id) {
            const q =
              d.materialTrack === 'stone' && d.stoneInfo
                ? d.stoneInfo.netScale || d.stoneInfo.netBill
                : Number(dl.quantity || 0);
            receivedBefore = round2(receivedBefore + q);
          }
        });
      });
      const remainingBefore = round2(Math.max(0, Number(pl.orderedQty || 0) - receivedBefore));
      return {
        poLine: pl,
        orderedQty: round2(Number(pl.orderedQty || 0)),
        receivedBefore,
        remainingBefore,
        poUnitPrice: round2(getPoLineUnitPriceExclVat(pl, poVatMode)),
      };
    });
  }, [selectedPo, deliveryOrders, editingDoId]);

  const incomingRoundInfo = useMemo(() => {
    if (!selectedPo) return null;
    const sorted = deliveryOrders
      .filter((d) => isDoLinkedToPo(d, selectedPo))
      .sort(
        (a, b) =>
          (a.deliveryDate || '').localeCompare(b.deliveryDate || '') ||
          (a.savedAt || '').localeCompare(b.savedAt || '') ||
          a.receiptNo.localeCompare(b.receiptNo, 'th')
      );
    if (editingDoId) {
      const idx = sorted.findIndex((d) => d.id === editingDoId);
      return {
        roundNo: idx >= 0 ? idx + 1 : sorted.length + 1,
        priorRounds: sorted.filter((d) => d.id !== editingDoId),
      };
    }
    const targetDate = deliveryDate || getTodayIso();
    const targetReceipt = receiptNo.trim();
    let insertIdx = 0;
    for (const d of sorted) {
      const dateCmp = (d.deliveryDate || '').localeCompare(targetDate);
      if (dateCmp < 0) {
        insertIdx++;
      } else if (
        dateCmp === 0 &&
        (!targetReceipt || d.receiptNo.localeCompare(targetReceipt, 'th') <= 0)
      ) {
        insertIdx++;
      }
    }
    return {
      roundNo: insertIdx + 1,
      priorRounds: sorted,
    };
  }, [selectedPo, deliveryOrders, editingDoId, deliveryDate, receiptNo]);

  const openPosForTrack = useMemo(
    () =>
      purchaseOrders
        .filter(
          (po) =>
            po.materialTrack === track &&
            po.poStatus !== 'CLOSED_SHORT' &&
            po.poStatus !== 'CANCELLED'
        )
        .map((po) => ({ po, stats: computePoStats(po, deliveryOrders) }))
        .filter(({ stats }) => stats.status === 'รอรับเข้า' || stats.status === 'ขาด'),
    [purchaseOrders, track, deliveryOrders]
  );

  const openPrsForTrack = useMemo(
    () =>
      purchaseRequisitions
        .filter((pr) => pr.materialTrack === track && pr.status === 'PENDING_PO')
        .sort((a, b) => (b.requestDate || '').localeCompare(a.requestDate || '')),
    [purchaseRequisitions, track]
  );

  const selectedPr = useMemo(() => {
    if (prId) {
      const byId = purchaseRequisitions.find((p) => p.id === prId);
      if (byId) return byId;
    }
    const clean = prNo.trim().toLowerCase();
    if (!clean) return undefined;
    return purchaseRequisitions.find(
      (p) => p.materialTrack === track && p.prNo.trim().toLowerCase() === clean
    );
  }, [purchaseRequisitions, prId, prNo, track]);

  const contractorSuggestions = useMemo(() => {
    const set = new Set<string>();
    deliveryOrders.forEach((d) => {
      if (
        d.contractor &&
        d.allocationMode !== 'CENTRAL_STORE' &&
        d.allocationMode !== 'MULTI' &&
        d.stoneInfo?.destination !== 'PLANT_A'
      ) {
        set.add(d.contractor.trim());
      }
    });
    materialIssues.forEach((m) => {
      if (m.contractor?.trim()) set.add(m.contractor.trim());
    });
    return Array.from(set).filter(Boolean);
  }, [deliveryOrders, materialIssues]);

  const truckPlateSuggestions = useMemo(() => {
    const cleanTr = normalizePartnerKey(transporter);
    const stoneDos = deliveryOrders.filter((d) => d.materialTrack === 'stone');
    const matchedPlates = cleanTr
      ? stoneDos
          .filter((d) => normalizePartnerKey(d.stoneInfo?.transporter || '') === cleanTr)
          .map((d) => d.stoneInfo?.truckPlate?.trim() || '')
          .filter(Boolean)
      : [];
    const fallbackAll = stoneDos
      .map((d) => d.stoneInfo?.truckPlate?.trim() || '')
      .filter(Boolean);
    const source = matchedPlates.length > 0 ? matchedPlates : fallbackAll;
    return Array.from(new Set(source)).sort((a, b) => a.localeCompare(b, 'th'));
  }, [deliveryOrders, transporter]);

  const resolvedConcretePrice = useMemo(
    () => resolveEffectiveConcretePrice(concretePrices, projectId, strength, supplier, deliveryDate),
    [concretePrices, projectId, strength, supplier, deliveryDate]
  );

  const resolvedContractorPrice = useMemo(
    () => resolveEffectiveContractorPrice(contractorPrices, projectId, strength, job, deliveryDate),
    [contractorPrices, projectId, strength, job, deliveryDate]
  );

  // General Material suggestions + last DO purchase price reference (non-locking)
  const generalCatalogMap = useMemo(() => {
    const map = new Map<
      string,
      {
        description: string;
        unit: string;
        lastPrice?: number;
        lastSupplier?: string;
        lastDate?: string;
        boqPrice?: number;
        source: 'DO' | 'PO' | 'BOQ';
      }
    >();

    // 1. Historical DOs sorted newest first (ignoring the DO currently being edited)
    const generalDos = deliveryOrders
      .filter((d) => d.materialTrack === 'general' && d.id !== editingDoId)
      .sort((a, b) => b.deliveryDate.localeCompare(a.deliveryDate));

    generalDos.forEach((d) => {
      d.lines.forEach((l) => {
        const desc = l.description.trim();
        if (!desc) return;
        const key = desc.toLowerCase();
        const net = getLineTotalExclVat(l);
        const effUnit =
          l.quantity > 0 ? round2(net / l.quantity) : round2(l.unitPriceExclVat);
        const existing = map.get(key);
        if (!existing) {
          map.set(key, {
            description: desc,
            unit: l.unit.trim() || 'ชิ้น',
            lastPrice: effUnit > 0 ? effUnit : undefined,
            lastSupplier: effUnit > 0 ? d.supplier : undefined,
            lastDate: effUnit > 0 ? d.deliveryDate : undefined,
            source: 'DO',
          });
        } else if (existing.lastPrice === undefined && effUnit > 0) {
          existing.lastPrice = effUnit;
          existing.lastSupplier = d.supplier;
          existing.lastDate = d.deliveryDate;
        }
      });
    });

    // 2. General PO lines
    purchaseOrders
      .filter((po) => po.materialTrack === 'general')
      .forEach((po) => {
        po.lines.forEach((l) => {
          const desc = l.description.trim();
          if (!desc) return;
          const key = desc.toLowerCase();
          if (!map.has(key)) {
            map.set(key, {
              description: desc,
              unit: l.unit.trim() || 'ชิ้น',
              source: 'PO',
            });
          }
        });
      });

    // 3. BOQ items
    boqItems.forEach((b) => {
      const desc = b.description.trim();
      if (!desc) return;
      const key = desc.toLowerCase();
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          description: desc,
          unit: b.unit.trim() || 'ชิ้น',
          boqPrice: b.unitPrice > 0 ? b.unitPrice : undefined,
          source: 'BOQ',
        });
      } else if (existing.boqPrice === undefined && b.unitPrice > 0) {
        existing.boqPrice = b.unitPrice;
      }
    });

    return map;
  }, [deliveryOrders, purchaseOrders, boqItems, editingDoId]);

  const generalCatalogList = useMemo(
    () =>
      Array.from(generalCatalogMap.values()).sort((a, b) =>
        a.description.localeCompare(b.description, 'th')
      ),
    [generalCatalogMap]
  );

  const concreteStrengthSuggestions = useMemo(() => {
    const normSup = supplier.trim().toLowerCase();
    const bySupplier = normSup
      ? concretePrices.filter((p) => p.supplier.trim().toLowerCase() === normSup)
      : [];
    const source = bySupplier.length > 0 ? bySupplier : concretePrices;
    return Array.from(new Set(source.map((p) => p.strength)));
  }, [concretePrices, supplier]);

  const concretePriceStatusMessage = useMemo(() => {
    if (resolvedConcretePrice) return '';
    const normSup = supplier.trim().toLowerCase();
    const normStr = strength.trim().toLowerCase();
    if (!normSup) return 'กรุณาระบุผู้ขาย / แพลนต์คอนกรีต';
    if (!normStr) return 'กรุณาระบุสเปค (กำลังอัด)';
    const matched = concretePrices.filter(
      (p) =>
        p.projectId === projectId &&
        p.supplier.trim().toLowerCase() === normSup &&
        p.strength.trim().toLowerCase() === normStr
    );
    if (matched.length > 0) {
      const earliest = [...matched].sort((a, b) =>
        a.effectiveDate.localeCompare(b.effectiveDate)
      )[0];
      return `ไม่พบราคา ณ วันที่บิล (เริ่มใช้เร็วสุด ${formatThaiDate(earliest.effectiveDate)})`;
    }
    const hasSupplier = concretePrices.some(
      (p) => p.projectId === projectId && p.supplier.trim().toLowerCase() === normSup
    );
    return hasSupplier
      ? 'ไม่พบสเปคนี้ของผู้ขายในฐานราคา'
      : 'ไม่พบผู้ขาย/สเปคนี้ในฐานราคากลาง';
  }, [resolvedConcretePrice, concretePrices, projectId, supplier, strength]);

  const contractorPriceStatusMessage = useMemo(() => {
    if (resolvedContractorPrice) return '';
    const normJob = job.trim().toLowerCase();
    const normStr = strength.trim().toLowerCase();
    if (!normJob) return 'กรุณาระบุงาน (งานจ้าง)';
    if (!normStr) return 'กรุณาระบุสเปค (กำลังอัด)';
    const matched = contractorPrices.filter(
      (p) =>
        p.projectId === projectId &&
        p.job.trim().toLowerCase() === normJob &&
        p.strength.trim().toLowerCase() === normStr
    );
    if (matched.length > 0) {
      const earliest = [...matched].sort((a, b) =>
        a.effectiveDate.localeCompare(b.effectiveDate)
      )[0];
      return `ไม่พบอัตราหัก ณ วันที่บิล (เริ่มใช้เร็วสุด ${formatThaiDate(earliest.effectiveDate)})`;
    }
    return 'ไม่พบอัตราหักสำหรับงานจ้างและสเปคนี้ในฐานราคา';
  }, [resolvedContractorPrice, contractorPrices, projectId, job, strength]);

  const resolvedFreightPrice = useMemo(() => {
    if (track !== 'stone' || stoneTransportMode !== 'HIRED') return null;
    const distNum = Number(freightDistanceKm);
    return resolveEffectiveFreightPrice(
      freightPrices,
      projectId,
      freightRoute,
      Number.isFinite(distNum) && distNum > 0 ? distNum : undefined,
      deliveryDate
    );
  }, [track, stoneTransportMode, freightPrices, projectId, freightRoute, freightDistanceKm, deliveryDate]);

  const effectiveFreightWeightBasis: FreightWeightBasis = resolvedFreightPrice
    ? resolvedFreightPrice.weightBasis
    : freightWeightBasis;

  const isIncludedFreightMode =
    track === 'stone' &&
    stoneTransportMode === 'HIRED' &&
    effectiveFreightWeightBasis === 'INCLUDED_IN_MATERIAL';

  const stoneRouteOrDrop = freightRoute.trim() || kmRange.trim();

  const resolvedStonePrice = useMemo(() => {
    if (track !== 'stone') return null;
    const matched = resolveEffectiveStonePrice(
      stonePrices,
      projectId,
      supplier,
      stoneType,
      deliveryDate,
      {
        includeFreightOnly: isIncludedFreightMode,
        routeOrDropLocation: stoneRouteOrDrop,
        unit: stoneUnit,
      }
    );
    if (
      matched &&
      stoneUnitTouched &&
      matched.unit.trim().toLowerCase() !== stoneUnit.trim().toLowerCase()
    ) {
      return null;
    }
    return matched;
  }, [
    track,
    stonePrices,
    projectId,
    supplier,
    stoneType,
    deliveryDate,
    isIncludedFreightMode,
    stoneRouteOrDrop,
    stoneUnit,
    stoneUnitTouched,
  ]);

  const effectiveStoneUnit = resolvedStonePrice
    ? resolvedStonePrice.unit
    : stoneUnit.trim() || 'ตัน';

  const isTonUnit = effectiveStoneUnit === 'ตัน';

  const effectiveStoneUnitPrice = resolvedStonePrice
    ? resolvedStonePrice.priceExclVat
    : Number(stoneUnitPrice) || 0;

  const effectiveInBillVal = isTonUnit
    ? Number(inBill) || 0
    : Number(stoneDirectBillQty) || 0;
  const effectiveOutBillVal = isTonUnit ? Number(outBill) || 0 : 0;
  const effectiveInScaleVal = isTonUnit
    ? Number(inScale) || 0
    : stoneDirectScaleQty.trim() !== ''
    ? Number(stoneDirectScaleQty) || 0
    : effectiveInBillVal;
  const effectiveOutScaleVal = isTonUnit ? Number(outScale) || 0 : 0;

  const effectiveFreightRateValue =
    stoneTransportMode === 'SELF_HAUL'
      ? 0
      : resolvedFreightPrice
      ? resolvedFreightPrice.weightBasis === 'INCLUDED_IN_MATERIAL'
        ? 0
        : resolvedFreightPrice.ratePerTon
      : effectiveFreightWeightBasis === 'INCLUDED_IN_MATERIAL'
      ? 0
      : Number(freightRate) || 0;

  const stoneMetrics = useMemo(
    () =>
      computeStoneMetrics({
        inBill: effectiveInBillVal,
        outBill: effectiveOutBillVal,
        inScale: effectiveInScaleVal,
        outScale: effectiveOutScaleVal,
        stoneUnitPrice: effectiveStoneUnitPrice,
        freightRate: effectiveFreightRateValue,
        freightWeightBasis:
          stoneTransportMode === 'SELF_HAUL' ? undefined : effectiveFreightWeightBasis,
      }),
    [
      effectiveInBillVal,
      effectiveOutBillVal,
      effectiveInScaleVal,
      effectiveOutScaleVal,
      effectiveStoneUnitPrice,
      effectiveFreightRateValue,
      stoneTransportMode,
      effectiveFreightWeightBasis,
    ]
  );

  const filteredDos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deliveryOrders.filter((d) => {
      const vStatus = getDoVerificationStatus(d);
      if (doStatusFilter === 'pending_verify' && vStatus !== 'PENDING_OFFICE_CHECK') return false;
      if (doStatusFilter === 'revision_required' && vStatus !== 'REVISION_REQUIRED') return false;
      if (doStatusFilter === 'pending_billing' && d.billingDocNo) return false;
      if (doStatusFilter === 'pending_deduct') {
        if (d.deductDocNo) return false;
        if (d.allocationMode === 'CENTRAL_STORE' || d.allocationMode === 'MULTI') return false;
        if (d.materialTrack === 'stone' && d.stoneInfo?.destination === 'PLANT_A') return false;
        if (!d.contractor) return false;
      }
      if (!q) return true;
      const itemsText = d.lines.map((l) => l.description).join(' ');
      const stoneText = d.stoneInfo
        ? `${d.stoneInfo.scaleTicketNo} ${d.stoneInfo.truckPlate} ${d.stoneInfo.transporter} ${d.stoneInfo.stoneType}`
        : '';
      const docMatch =
        d.dailyCheckNo.toLowerCase().includes(q) ||
        (showFinancials &&
          (d.billingDocNo.toLowerCase().includes(q) ||
            d.vendorInvoiceNo.toLowerCase().includes(q) ||
            d.rrNo.toLowerCase().includes(q) ||
            d.deductDocNo.toLowerCase().includes(q) ||
            d.deductPeriod.toLowerCase().includes(q) ||
            (d.stoneInfo?.freightBillingDocNo || '').toLowerCase().includes(q) ||
            (d.stoneInfo?.freightBillingPeriod || '').toLowerCase().includes(q) ||
            (d.stoneInfo?.freightInvoiceNo || '').toLowerCase().includes(q) ||
            (d.stoneInfo?.freightRrNo || '').toLowerCase().includes(q)));
      return (
        d.receiptNo.toLowerCase().includes(q) ||
        d.orderNo.toLowerCase().includes(q) ||
        d.supplier.toLowerCase().includes(q) ||
        d.contractor.toLowerCase().includes(q) ||
        itemsText.toLowerCase().includes(q) ||
        stoneText.toLowerCase().includes(q) ||
        docMatch
      );
    });
  }, [deliveryOrders, search, doStatusFilter, showFinancials]);

  const handleSelectPr = (nextPrId: string) => {
    if (!nextPrId) {
      setPrId('');
      setPrNo('');
      return;
    }
    const pr = purchaseRequisitions.find((p) => p.id === nextPrId);
    if (!pr) return;
    setPrId(pr.id);
    setPrNo(pr.prNo);
    if (!supplier.trim() && pr.suggestedSupplier) {
      setSupplier(pr.suggestedSupplier);
    }
    const firstPrLine = pr.lines[0];
    if (firstPrLine?.boqItemId && !boqItemId) {
      setBoqItemId(firstPrLine.boqItemId);
    }
    if (track === 'concrete' && firstPrLine) {
      if (!productCode.trim() && firstPrLine.itemCode) setProductCode(firstPrLine.itemCode);
      if (!strength.trim() && firstPrLine.description) setStrength(firstPrLine.description);
    } else if (track === 'stone' && firstPrLine) {
      if (stoneType === 'หิน 3/4 นิ้ว' && firstPrLine.description) {
        setStoneType(firstPrLine.description);
      }
      if (firstPrLine.unit && !stoneUnitTouched && stoneUnit === 'ตัน') {
        setStoneUnit(firstPrLine.unit);
      }
    } else if (
      track === 'general' &&
      pr.lines.length > 0 &&
      ((generalLines.length === 1 && !generalLines[0].description.trim()) ||
        (!editingDoId && generalLines.every((g) => Number(g.quantity || 0) === 0)))
    ) {
      setGeneralLines(
        pr.lines.map((l) => ({
          itemCode: l.itemCode || '',
          description: l.description,
          unit: l.unit || 'ชิ้น',
          quantity: Number(l.requestedQty || 0),
          unitPriceExclVat: 0,
          discount: 0,
          contractorRateInclVat: 0,
          contractorRateOverride: '',
          boqItemId: l.boqItemId,
        }))
      );
    }
  };

  const handleSelectPo = (nextPoNo: string) => {
    setOrderNo(nextPoNo);
    const clean = nextPoNo.trim().toLowerCase();
    if (!clean) return;
    const po = purchaseOrders.find(
      (p) => p.materialTrack === track && p.orderNo.trim().toLowerCase() === clean
    );
    if (!po) return;
    setSupplier(po.supplier);
    if (!prId && po.prIds && po.prIds.length === 1) {
      setPrId(po.prIds[0]);
      setPrNo(po.prNos?.[0] || '');
    }
    const firstLine = po.lines[0];
    if (firstLine?.boqItemId) {
      setBoqItemId(firstLine.boqItemId);
    }

    // Inherit allocation / contractor / job / location from the latest prior DO on the same PO
    const priorSorted = deliveryOrders
      .filter((d) => d.id !== editingDoId && isDoLinkedToPo(d, po))
      .sort(
        (a, b) =>
          (b.deliveryDate || '').localeCompare(a.deliveryDate || '') ||
          (b.savedAt || '').localeCompare(a.savedAt || '')
      );
    const latestPriorDo = priorSorted[0];
    if (latestPriorDo && !editingDoId) {
      if (!job.trim() && latestPriorDo.job) setJob(latestPriorDo.job);
      if (!kmRange.trim() && latestPriorDo.kmRange) setKmRange(latestPriorDo.kmRange);
      if (!boqItemId && latestPriorDo.boqItemId) setBoqItemId(latestPriorDo.boqItemId);
      if (track === 'concrete' && latestPriorDo.allocationMode) {
        setConcreteAlloc(
          latestPriorDo.allocationMode === 'CENTRAL_STORE' ? 'CENTRAL_STORE' : 'SINGLE'
        );
        if (
          latestPriorDo.allocationMode !== 'CENTRAL_STORE' &&
          !contractor.trim() &&
          latestPriorDo.contractor
        ) {
          setContractor(latestPriorDo.contractor);
        }
      } else if (track === 'general' && latestPriorDo.allocationMode) {
        setGeneralAlloc(latestPriorDo.allocationMode);
        if (
          latestPriorDo.allocationMode === 'SINGLE' &&
          !contractor.trim() &&
          latestPriorDo.contractor
        ) {
          setContractor(latestPriorDo.contractor);
        }
      } else if (track === 'stone' && latestPriorDo.stoneInfo) {
        if (!stoneDest) setStoneDest(latestPriorDo.stoneInfo.destination);
        if (
          latestPriorDo.stoneInfo.destination === 'CONTRACTOR' &&
          !contractor.trim() &&
          latestPriorDo.contractor
        ) {
          setContractor(latestPriorDo.contractor);
        }
      }
    }

    if (track === 'concrete' && firstLine) {
      setProductCode(firstLine.itemCode || '');
      if (firstLine.description) {
        setStrength(firstLine.description);
      }
    } else if (track === 'stone' && firstLine) {
      if (firstLine.description && stoneType === 'หิน 3/4 นิ้ว') {
        setStoneType(firstLine.description);
      }
      if (firstLine.unit && !stoneUnitTouched && stoneUnit === 'ตัน') {
        setStoneUnit(firstLine.unit);
      }
    } else if (
      track === 'general' &&
      po.lines.length > 0 &&
      ((generalLines.length === 1 && !generalLines[0].description.trim()) ||
        (!editingDoId && generalLines.every((g) => Number(g.quantity || 0) === 0)))
    ) {
      const poVatMode = getPoVatMode(po);
      setGeneralHasVat(poVatMode !== 'NO_VAT');
      const receivedMap = new Map<string, number>();
      priorSorted.forEach((d) => {
        d.lines.forEach((dl) => {
          const m = matchDoLineToPoLine(dl, po.lines);
          if (m) {
            receivedMap.set(m.id, round2((receivedMap.get(m.id) || 0) + Number(dl.quantity || 0)));
          }
        });
      });
      const remainingEntries = po.lines
        .map((l) => ({
          line: l,
          remaining: round2(Math.max(0, Number(l.orderedQty || 0) - (receivedMap.get(l.id) || 0))),
        }))
        .filter((x) => x.remaining > 0.001);
      const sourceEntries =
        remainingEntries.length > 0
          ? remainingEntries
          : po.lines.map((l) => ({ line: l, remaining: 0 }));
      const autoFillSingleQty = sourceEntries.length === 1 && !editingDoId;
      setGeneralLines(
        sourceEntries.map(({ line: l, remaining }) => ({
          poLineId: l.id,
          itemCode: l.itemCode,
          description: l.description,
          unit: l.unit,
          quantity: autoFillSingleQty ? remaining : 0,
          unitPriceExclVat: round2(getPoLineUnitPriceExclVat(l, poVatMode)),
          discount: 0,
          contractorRateInclVat: 0,
          contractorRateOverride: '',
          boqItemId: l.boqItemId,
        }))
      );
    }
  };

  const startEditDo = (d: DeliveryOrder) => {
    if (!isDoEditable(d, billingDocs, role)) return;
    resetForm();
    setEditingDoId(d.id);
    setReceiptNo(d.receiptNo);
    setDeliveryDate(d.deliveryDate);
    setOrderNo(d.orderNo);
    setPrId(d.prId || '');
    setPrNo(d.prNo || '');
    setSupplier(d.supplier);
    setContractor(
      d.allocationMode === 'CENTRAL_STORE' ||
        d.allocationMode === 'MULTI' ||
        d.stoneInfo?.destination === 'PLANT_A'
        ? ''
        : d.contractor
    );
    setJob(d.job);
    setKmRange(d.kmRange);
    setBoqItemId(d.boqItemId || '');
    setNotes(d.notes);
    setAttachmentDataUrl(d.attachmentDataUrl);
    setAttachmentName(d.attachmentName);

    if (d.materialTrack === 'concrete') {
      setConcreteAlloc(d.allocationMode === 'CENTRAL_STORE' ? 'CENTRAL_STORE' : 'SINGLE');
      setProductCode(d.lines[0]?.itemCode || '');
      setStrength(d.lines[0]?.description || '');
      setConcreteQty(d.lines[0]?.quantity ? String(d.lines[0].quantity) : '');
      setConcreteManualPrice(
        d.lines[0]?.unitPriceExclVat ? String(d.lines[0].unitPriceExclVat) : ''
      );
    } else if (d.materialTrack === 'general') {
      setGeneralAlloc(d.allocationMode || 'SINGLE');
      const detectedNoVat = d.lines.some((l) => {
        const net = getLineTotalExclVat(l);
        const eff = l.quantity > 0 ? net / l.quantity : l.unitPriceExclVat;
        return (
          eff > 0 &&
          l.contractorRateInclVat > 0 &&
          Math.abs(l.contractorRateInclVat - round2(eff)) < 0.02 &&
          Math.abs(l.contractorRateInclVat - round2(eff * 1.07)) > 0.05
        );
      });
      const hasVatFlag = !detectedNoVat;
      setGeneralHasVat(hasVatFlag);
      setGeneralLines(
        d.lines.length > 0
          ? d.lines.map((l) => {
              const net = getLineTotalExclVat(l);
              const eff = l.quantity > 0 ? net / l.quantity : l.unitPriceExclVat;
              const autoVat = round2(eff * 1.07);
              const autoNoVat = round2(eff);
              const autoUnitVat = round2(l.unitPriceExclVat * 1.07);
              const isAuto =
                l.contractorRateInclVat <= 0 ||
                (hasVatFlag
                  ? Math.abs(l.contractorRateInclVat - autoVat) < 0.02 ||
                    Math.abs(l.contractorRateInclVat - autoUnitVat) < 0.02
                  : Math.abs(l.contractorRateInclVat - autoNoVat) < 0.02);
              return {
                id: l.id,
                poLineId: l.poLineId,
                itemCode: l.itemCode,
                description: l.description,
                unit: l.unit,
                quantity: l.quantity,
                unitPriceExclVat: l.unitPriceExclVat,
                discount: l.discount,
                contractorRateInclVat: l.contractorRateInclVat,
                contractorRateOverride: isAuto ? '' : String(l.contractorRateInclVat),
                boqItemId: l.boqItemId,
              };
            })
          : [
              {
                itemCode: '',
                description: '',
                unit: 'ชิ้น',
                quantity: 0,
                unitPriceExclVat: 0,
                discount: 0,
                contractorRateInclVat: 0,
                contractorRateOverride: '',
              },
            ]
      );
    } else if (d.materialTrack === 'stone' && d.stoneInfo) {
      const s = d.stoneInfo;
      const unitVal = s.unit || d.lines[0]?.unit || 'ตัน';
      const isTon = unitVal === 'ตัน';
      setStoneTransportMode(s.transportMode || 'HIRED');
      setStoneDest(s.destination);
      setTransporter(
        s.transportMode === 'SELF_HAUL' && s.transporter === 'ขนเอง (รถบริษัท)'
          ? ''
          : s.transporter || ''
      );
      setTruckPlate(s.truckPlate || '');
      setStoneType(s.stoneType || '');
      setStoneUnit(unitVal);
      setStoneUnitTouched(true);
      if (isTon) {
        setInBill(String(s.inBill || ''));
        setOutBill(String(s.outBill || ''));
        setInScale(String(s.inScale || ''));
        setOutScale(String(s.outScale || ''));
      } else {
        setStoneDirectBillQty(String(s.inBill || ''));
        setStoneDirectScaleQty(String(s.inScale || ''));
      }
      setStoneUnitPrice(s.stoneUnitPrice ? String(s.stoneUnitPrice) : '');
      setScaleTicketNo(s.scaleTicketNo || '');
      setFreightRate(s.freightRate ? String(s.freightRate) : '');
      setFreightRoute(s.freightRoute || '');
      setFreightDistanceKm(s.freightDistanceKm ? String(s.freightDistanceKm) : '');
      setFreightWeightBasis(s.freightWeightBasis || 'DO_BILL');
    }

    setShowCreateModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const cleanDo = receiptNo.trim();
    const cleanSupplier = supplier.trim();
    if (!cleanDo || !cleanSupplier || !deliveryDate) {
      setFormError('กรุณาระบุเลขที่ DO/บิล, วันที่ในบิล และผู้ขาย/ร้านค้า/โรงโม่');
      return;
    }

    const duplicate = deliveryOrders.some(
      (d) =>
        d.id !== editingDoId &&
        d.receiptNo.trim().toLowerCase() === cleanDo.toLowerCase() &&
        d.supplier.trim().toLowerCase() === cleanSupplier.toLowerCase()
    );
    if (duplicate) {
      setFormError(`เลขที่บิล "${cleanDo}" ของ "${cleanSupplier}" มีในระบบแล้ว`);
      return;
    }

    if (crossTrackPo) {
      setFormError(`เลขที่ PO "${crossTrackPo.orderNo}" อยู่ในหมวดงานอื่น กรุณาตรวจสอบให้ตรงหมวด`);
      return;
    }

    const resolvedOrderNo = selectedPo ? selectedPo.orderNo : orderNo.trim();
    const resolvedPrId = selectedPr?.id || prId.trim() || undefined;
    const resolvedPrNo = (selectedPr?.prNo || prNo).trim() || undefined;
    const selectedBoq = boqItems.find((b) => b.id === boqItemId);
    const persistDo = (
      payload: Omit<
        DeliveryOrder,
        | 'id'
        | 'savedAt'
        | 'dailyCheckNo'
        | 'billingDocNo'
        | 'vendorInvoiceNo'
        | 'rrNo'
        | 'paidDate'
        | 'deductDocNo'
        | 'deductPeriod'
        | 'deductDate'
        | 'isLocked'
        | 'priceSnapshotLocked'
        | 'materialPriceLocked'
        | 'freightPriceLocked'
        | 'deductSnapshotTotal'
        | 'deductBuyPreVatSnapshot'
        | 'deductFreightPreVatSnapshot'
        | 'version'
      >
    ) => {
      if (editingDoId && onUpdateDo) {
        onUpdateDo(editingDoId, payload);
      } else {
        onSaveDo(payload);
      }
    };

    if (track === 'concrete') {
      const qtyNum = Number(concreteQty);
      if (!Number.isFinite(qtyNum) || qtyNum <= 0 || !strength.trim()) {
        setFormError('กรุณาระบุสเปค (str.) และจำนวนคิวมากกว่า 0');
        return;
      }
      if (concreteAlloc === 'CENTRAL_STORE' && !kmRange.trim()) {
        setFormError('กรณีเข้ากองกลางไซต์งาน กรุณาระบุช่วง กม. / จุดเท');
        return;
      }
      if (concreteAlloc === 'SINGLE' && !contractor.trim()) {
        setFormError('กรณีหักผู้รับเหมา กรุณาระบุชื่อผู้รับเหมา');
        return;
      }
      const unitPrice = resolvedConcretePrice
        ? resolvedConcretePrice.priceExclVat
        : Number(concreteManualPrice) || 0;
      const deductRate =
        concreteAlloc === 'CENTRAL_STORE'
          ? 0
          : resolvedContractorPrice
          ? resolvedContractorPrice.rateInclVat
          : 0;

      const existingLineId = editingDoId
        ? deliveryOrders.find((d) => d.id === editingDoId)?.lines[0]?.id
        : undefined;

      persistDo({
        projectId,
        materialTrack: 'concrete',
        receiptNo: cleanDo,
        deliveryDate,
        poId: selectedPo?.id,
        orderNo: resolvedOrderNo,
        prId: resolvedPrId,
        prNo: resolvedPrNo,
        supplier: cleanSupplier,
        allocationMode: concreteAlloc,
        contractor:
          concreteAlloc === 'CENTRAL_STORE' ? 'เข้ากองกลางไซต์งาน' : contractor.trim(),
        job: job.trim(),
        company: companyName,
        kmRange: kmRange.trim(),
        boqCodeOrLabel: selectedBoq ? selectedBoq.itemCode : '',
        boqItemId: selectedBoq?.id,
        lines: [
          {
            id: existingLineId || `dol-${Date.now()}`,
            itemCode: productCode.trim() || resolvedConcretePrice?.productCode || '',
            description: strength.trim(),
            unit: resolvedConcretePrice?.unit || 'คิว',
            quantity: qtyNum,
            unitPriceExclVat: unitPrice,
            discount: 0,
            contractorRateInclVat: deductRate,
            boqItemId: selectedBoq?.id,
          },
        ],
        attachmentDataUrl,
        attachmentName,
        notes: notes.trim(),
      });
    } else if (track === 'general') {
      const validLines = generalLines.filter(
        (l) => l.description.trim() && Number(l.quantity) > 0
      );
      if (!validLines.length) {
        setFormError('กรุณากรอกรายการวัสดุและจำนวนอย่างน้อย 1 รายการ');
        return;
      }
      if (generalAlloc === 'SINGLE' && !contractor.trim()) {
        setFormError('กรณีหักผู้รับเหมาตรง กรุณาระบุชื่อผู้รับเหมา');
        return;
      }
      if (editingDoId) {
        for (const l of validLines) {
          if (!l.id) continue;
          const issuedQty = round2(
            materialIssues
              .filter(
                (m) => m.deliveryOrderId === editingDoId && m.deliveryOrderLineId === l.id
              )
              .reduce((s, m) => s + m.issuedQty, 0)
          );
          if (issuedQty > 0 && Number(l.quantity) < issuedQty - 0.001) {
            setFormError(
              `รายการ "${l.description}" ถูกเบิกจ่ายไปแล้ว ${formatNumber(issuedQty)} ${l.unit} ไม่สามารถลดจำนวนต่ำกว่ายอดเบิกได้`
            );
            return;
          }
        }
      }
      persistDo({
        projectId,
        materialTrack: 'general',
        receiptNo: cleanDo,
        deliveryDate,
        poId: selectedPo?.id,
        orderNo: resolvedOrderNo,
        prId: resolvedPrId,
        prNo: resolvedPrNo,
        supplier: cleanSupplier,
        allocationMode: generalAlloc,
        contractor:
          generalAlloc === 'CENTRAL_STORE'
            ? 'เข้าสโตร์กลาง'
            : generalAlloc === 'MULTI'
            ? 'แบ่งจ่ายหลายช่าง (สโตร์)'
            : contractor.trim(),
        job: job.trim(),
        company: companyName,
        kmRange: kmRange.trim(),
        boqCodeOrLabel: selectedBoq ? selectedBoq.itemCode : '',
        boqItemId: selectedBoq?.id,
        lines: validLines.map((l, idx) => {
          const netLine = getLineTotalExclVat(l as DeliveryOrderLine);
          const effectiveUnit = l.quantity > 0 ? netLine / l.quantity : l.unitPriceExclVat;
          const overrideText = (l.contractorRateOverride ?? '').trim();
          const overrideNum = Number(overrideText);
          const contractorRate =
            overrideText !== '' && Number.isFinite(overrideNum) && overrideNum >= 0
              ? round2(overrideNum)
              : round2(effectiveUnit * (generalHasVat ? 1.07 : 1));
          const matchedPoLine = selectedPo
            ? matchDoLineToPoLine(l as DeliveryOrderLine, selectedPo.lines)
            : undefined;
          return {
            poLineId: l.poLineId || matchedPoLine?.id,
            itemCode: l.itemCode || matchedPoLine?.itemCode || '',
            description: l.description.trim(),
            unit: l.unit.trim() || 'ชิ้น',
            quantity: Number(l.quantity),
            unitPriceExclVat: Number(l.unitPriceExclVat) || 0,
            id: l.id || `dol-${Date.now()}-${idx}`,
            discount: Number(l.discount) || 0,
            contractorRateInclVat: contractorRate,
            boqItemId: l.boqItemId || matchedPoLine?.boqItemId || selectedBoq?.id,
          };
        }),
        attachmentDataUrl,
        attachmentName,
        notes: notes.trim(),
      });
    } else {
      // Stone, Sand & Weighbridge
      if (!stoneTransportMode) {
        setFormError('กรุณาเลือกรูปแบบการขนส่ง (ขนเอง หรือ จ้างขน)');
        return;
      }
      if (
        stoneTransportMode === 'HIRED' &&
        effectiveFreightWeightBasis !== 'INCLUDED_IN_MATERIAL' &&
        !transporter.trim()
      ) {
        setFormError('กรณีจ้างขน กรุณาระบุชื่อผู้รับจ้างขนส่ง / รถบรรทุก');
        return;
      }
      if (!stoneType.trim() || stoneMetrics.netBill <= 0) {
        setFormError(
          isTonUnit
            ? 'กรุณาระบุประเภทหิน และน้ำหนักเข้า/ออกตามบิลให้ถูกต้อง'
            : `กรุณาระบุประเภทหิน-ทราย และจำนวนตามบิล (${effectiveStoneUnit}) มากกว่า 0`
        );
        return;
      }
      if (!stoneDest) {
        setFormError('กรุณาเลือกปลายทางลงของ (สะสมสต็อกไม่หักช่าง หรือ ลงงานผู้รับเหมา)');
        return;
      }
      if (stoneDest === 'PLANT_A' && !kmRange.trim()) {
        setFormError('กรณีสะสมสต็อกไม่หักช่าง กรุณาระบุช่วง กม. / จุดเท / จุดลง');
        return;
      }
      if (stoneDest === 'CONTRACTOR' && !contractor.trim()) {
        setFormError('กรณีลงงานผู้รับเหมา กรุณาระบุชื่อผู้รับเหมาเพื่อรอตัดหักค่างวด');
        return;
      }
      const effectiveFreightRate = effectiveFreightRateValue;
      const effectiveTransporter =
        stoneTransportMode === 'SELF_HAUL'
          ? transporter.trim()
            ? `ขนเอง (${transporter.trim()})`
            : 'ขนเอง (รถบริษัท)'
          : transporter.trim() ||
            (effectiveFreightWeightBasis === 'INCLUDED_IN_MATERIAL'
              ? 'ผู้ขายจัดส่ง (รวมในค่าวัสดุ)'
              : '');
      const existingStoneLineId = editingDoId
        ? deliveryOrders.find((d) => d.id === editingDoId)?.lines[0]?.id
        : undefined;
      const existingFreightBillNo = editingDoId
        ? deliveryOrders.find((d) => d.id === editingDoId)?.stoneInfo?.freightBillingDocNo || ''
        : '';

      persistDo({
        projectId,
        materialTrack: 'stone',
        receiptNo: cleanDo,
        deliveryDate,
        poId: selectedPo?.id,
        orderNo: resolvedOrderNo,
        prId: resolvedPrId,
        prNo: resolvedPrNo,
        supplier: cleanSupplier,
        contractor:
          stoneDest === 'PLANT_A' ? 'สะสมสต็อก (ไม่หักช่าง)' : contractor.trim(),
        job: job.trim() || (stoneDest === 'PLANT_A' ? 'สะสมสต็อกหน้างาน' : ''),
        company: companyName,
        kmRange: kmRange.trim(),
        boqCodeOrLabel: selectedBoq ? selectedBoq.itemCode : '',
        boqItemId: selectedBoq?.id,
        lines: [
          {
            id: existingStoneLineId || `dol-${Date.now()}`,
            itemCode: selectedBoq?.itemCode || 'STONE',
            description: stoneType.trim(),
            unit: effectiveStoneUnit,
            quantity: stoneMetrics.netScale || stoneMetrics.netBill,
            unitPriceExclVat: effectiveStoneUnitPrice,
            discount: 0,
            contractorRateInclVat:
              stoneDest === 'CONTRACTOR'
                ? Math.round(
                    (effectiveStoneUnitPrice + effectiveFreightRate) * 1.07 * 100
                  ) / 100
                : 0,
            boqItemId: selectedBoq?.id,
          },
        ],
        stoneInfo: {
          transportMode: stoneTransportMode,
          transporter: effectiveTransporter,
          truckPlate: truckPlate.trim(),
          stoneType: stoneType.trim(),
          unit: effectiveStoneUnit,
          inBill: effectiveInBillVal,
          outBill: effectiveOutBillVal,
          netBill: stoneMetrics.netBill,
          stoneUnitPrice: effectiveStoneUnitPrice,
          stoneTotal: stoneMetrics.stoneTotal,
          scaleTicketNo: scaleTicketNo.trim(),
          inScale: effectiveInScaleVal,
          outScale: effectiveOutScaleVal,
          netScale: stoneMetrics.netScale,
          weightDiff: stoneMetrics.weightDiff,
          weightDiffPct: stoneMetrics.weightDiffPct,
          freightRate: effectiveFreightRate,
          freightTotal: stoneTransportMode === 'SELF_HAUL' ? 0 : stoneMetrics.freightTotal,
          freightRoute:
            stoneTransportMode === 'HIRED'
              ? freightRoute.trim() || undefined
              : undefined,
          freightDistanceKm:
            stoneTransportMode === 'HIRED' && Number(freightDistanceKm) > 0
              ? Number(freightDistanceKm)
              : resolvedFreightPrice?.distanceKm,
          freightWeightBasis:
            stoneTransportMode === 'HIRED' ? effectiveFreightWeightBasis : undefined,
          destination: stoneDest,
          freightBillingDocNo: existingFreightBillNo,
        },
        attachmentDataUrl,
        attachmentName,
        notes: notes.trim(),
      });
    }

    const isEditSave = Boolean(editingDoId);
    const willNeedFreightBilling =
      track === 'stone' &&
      stoneTransportMode === 'HIRED' &&
      effectiveFreightWeightBasis !== 'INCLUDED_IN_MATERIAL';
    const willNeedDeduct =
      (track === 'concrete' && concreteAlloc === 'SINGLE' && Boolean(contractor.trim())) ||
      (track === 'general' && generalAlloc === 'SINGLE' && Boolean(contractor.trim())) ||
      (track === 'stone' && stoneDest === 'CONTRACTOR' && Boolean(contractor.trim()));

    setLastSavedNotice({
      receiptNo: cleanDo,
      supplier: cleanSupplier,
      orderNo: resolvedOrderNo,
      isEdit: isEditSave,
      needsBilling: true,
      needsFreightBilling: willNeedFreightBilling,
      needsDeduct: willNeedDeduct,
      contractor: contractor.trim(),
    });
    setEditingDoId(null);
    setShowCreateModal(false);
  };

  const doImportModes = useMemo<CsvImportModeOption<any>[]>(() => {
    const ctx = {
      projectId,
      companyName,
      role,
      boqItems,
      purchaseOrders,
      existingDos: deliveryOrders,
      concretePrices,
      contractorPrices,
      stonePrices,
      freightPrices,
    };

    const commitDos = (rows: DoImportPayload[]) => {
      if (onImportDos) {
        onImportDos(rows);
      } else {
        rows.forEach((r) => onSaveDo(r));
      }
    };

    if (activeTrack === 'concrete') {
      return [
        {
          id: 'concrete',
          label: 'รับเข้าคอนกรีต · ใบรับ-เบิกวัสดุ (DO)',
          title: 'นำเข้าบิลรับคอนกรีตผสมเสร็จ (เอกสารรับ-เบิกวัสดุ DO) จาก CSV / Excel',
          columnsLabel: DO_CSV_SAMPLES.concrete.columnsLabel,
          sampleFilename: DO_CSV_SAMPLES.concrete.filename,
          sampleCsv: DO_CSV_SAMPLES.concrete.csv,
          parse: (raw) => parseConcreteDoCsv(raw, ctx),
          previewColumns: [
            { header: 'เลขที่ DO', render: (r: DoImportPayload) => <span className="font-mono font-semibold">{r.receiptNo}</span> },
            { header: 'วันที่บิล', render: (r: DoImportPayload) => <span className="font-mono">{formatThaiDate(r.deliveryDate)}</span> },
            { header: 'ผู้ขาย/แพลนต์', render: (r: DoImportPayload) => r.supplier },
            { header: 'สเปค', render: (r: DoImportPayload) => r.lines[0]?.description || '-' },
            { header: 'จำนวน', align: 'right', render: (r: DoImportPayload) => `${formatNumber(r.lines[0]?.quantity || 0)} ${r.lines[0]?.unit || 'คิว'}` },
            ...(showFinancials
              ? [
                  {
                    header: 'ราคา/คิว (ก่อน VAT)',
                    align: 'right' as const,
                    render: (r: DoImportPayload) => formatCurrency(r.lines[0]?.unitPriceExclVat || 0),
                  },
                ]
              : []),
            { header: 'จัดสรร/ผู้รับเหมา', render: (r: DoImportPayload) => r.contractor },
          ],
          onConfirm: commitDos,
        },
      ];
    }

    if (activeTrack === 'general') {
      return [
        {
          id: 'general',
          label: 'รับเข้าวัสดุทั่วไป · ใบรับ-เบิกวัสดุ (DO)',
          title: 'นำเข้าบิลรับวัสดุทั่วไป (เอกสารรับ-เบิกวัสดุ DO) จาก CSV / Excel (รวมหลายรายการในบิลเดียวกันอัตโนมัติ)',
          columnsLabel: DO_CSV_SAMPLES.general.columnsLabel,
          sampleFilename: DO_CSV_SAMPLES.general.filename,
          sampleCsv: DO_CSV_SAMPLES.general.csv,
          parse: (raw) => parseGeneralDoCsv(raw, ctx),
          previewColumns: [
            { header: 'เลขที่ DO', render: (r: DoImportPayload) => <span className="font-mono font-semibold">{r.receiptNo}</span> },
            { header: 'วันที่บิล', render: (r: DoImportPayload) => <span className="font-mono">{formatThaiDate(r.deliveryDate)}</span> },
            { header: 'ร้านค้า', render: (r: DoImportPayload) => r.supplier },
            { header: 'จำนวนรายการ', align: 'center', render: (r: DoImportPayload) => `${r.lines.length} รายการ` },
            ...(showFinancials
              ? [
                  {
                    header: 'ยอดรวมก่อน VAT',
                    align: 'right' as const,
                    render: (r: DoImportPayload) =>
                      formatCurrency(r.lines.reduce((s, l) => s + getLineTotalExclVat(l), 0)),
                  },
                ]
              : []),
            { header: 'จัดสรร/ผู้รับเหมา', render: (r: DoImportPayload) => r.contractor },
          ],
          onConfirm: commitDos,
        },
        {
          id: 'general_issue',
          label: 'เบิกจ่ายจากสโตร์ (Material Issues)',
          title: 'นำเข้าประวัติเบิกจ่ายวัสดุออกจากสโตร์ / แบ่งหลายช่าง จาก CSV / Excel',
          columnsLabel: DO_CSV_SAMPLES.general_issue.columnsLabel,
          sampleFilename: DO_CSV_SAMPLES.general_issue.filename,
          sampleCsv: DO_CSV_SAMPLES.general_issue.csv,
          parse: (raw) =>
            parseGeneralMaterialIssuesCsv(raw, projectId, deliveryOrders, materialIssues),
          previewColumns: [
            { header: 'วันที่เบิก', render: (r: Omit<MaterialIssueRecord, 'id' | 'deductDocNo'>) => <span className="font-mono">{formatThaiDate(r.issueDate)}</span> },
            { header: 'รายการวัสดุ', render: (r: Omit<MaterialIssueRecord, 'id' | 'deductDocNo'>) => r.itemDescription },
            { header: 'จำนวนเบิก', align: 'right', render: (r: Omit<MaterialIssueRecord, 'id' | 'deductDocNo'>) => `${formatNumber(r.issuedQty)} ${r.unit}` },
            { header: 'ผู้รับเหมา/ผู้เบิก', render: (r: Omit<MaterialIssueRecord, 'id' | 'deductDocNo'>) => r.contractor },
            { header: 'จุดใช้งาน / งาน', render: (r: Omit<MaterialIssueRecord, 'id' | 'deductDocNo'>) => [r.kmRange, r.job].filter(Boolean).join(' · ') || '-' },
            ...(showFinancials
              ? [
                  {
                    header: 'ยอดหัก (รวม VAT)',
                    align: 'right' as const,
                    render: (r: Omit<MaterialIssueRecord, 'id' | 'deductDocNo'>) =>
                      formatCurrency(r.deductAmountInclVat),
                  },
                ]
              : []),
          ],
          onConfirm: (rows) => {
            if (onImportMaterialIssues) {
              onImportMaterialIssues(rows);
            } else {
              rows.forEach((r) => onAddMaterialIssue(r));
            }
          },
        },
      ];
    }

    return [
      {
        id: 'stone',
        label: 'รับหิน-ทรายและตั๋วชั่ง · ใบรับ-เบิกวัสดุ (DO)',
        title: 'นำเข้าบิลรับหิน-ทรายและตั๋วชั่ง (เอกสารรับ-เบิกวัสดุ DO) จาก CSV / Excel',
        columnsLabel: DO_CSV_SAMPLES.stone.columnsLabel,
        sampleFilename: DO_CSV_SAMPLES.stone.filename,
        sampleCsv: DO_CSV_SAMPLES.stone.csv,
        parse: (raw) => parseStoneDoCsv(raw, ctx),
        previewColumns: [
          { header: 'เลขที่ DO', render: (r: DoImportPayload) => <span className="font-mono font-semibold">{r.receiptNo}</span> },
          { header: 'วันที่บิล', render: (r: DoImportPayload) => <span className="font-mono">{formatThaiDate(r.deliveryDate)}</span> },
          { header: 'โรงโม่/ผู้ขาย', render: (r: DoImportPayload) => r.supplier },
          { header: 'ประเภทหิน-ทราย', render: (r: DoImportPayload) => r.stoneInfo?.stoneType || '-' },
          { header: 'สุทธิ (บิล / ชั่ง)', align: 'right', render: (r: DoImportPayload) => `${formatNumber(r.stoneInfo?.netBill || 0)} / ${formatNumber(r.stoneInfo?.netScale || 0)} ${r.stoneInfo?.unit || 'ตัน'}` },
          ...(showFinancials
            ? [
                {
                  header: 'ค่าหิน / ค่าขนส่ง',
                  align: 'right' as const,
                  render: (r: DoImportPayload) =>
                    `${formatCurrency(r.stoneInfo?.stoneTotal || 0)} / ${formatCurrency(r.stoneInfo?.freightTotal || 0)}`,
                },
              ]
            : []),
          { header: 'ปลายทาง', render: (r: DoImportPayload) => r.contractor },
        ],
        onConfirm: commitDos,
      },
    ];
  }, [
    activeTrack,
    projectId,
    companyName,
    role,
    showFinancials,
    boqItems,
    purchaseOrders,
    deliveryOrders,
    materialIssues,
    concretePrices,
    contractorPrices,
    stonePrices,
    freightPrices,
    onImportDos,
    onSaveDo,
    onImportMaterialIssues,
    onAddMaterialIssue,
  ]);

  return (
    <div className="space-y-4">
      {/* Concrete Daily Checklist Tab (only Concrete track needs sub-tab) */}
      {activeTrack === 'concrete' && (
        <div className="border-b border-slate-200 flex items-center gap-5 overflow-x-auto">
          <button
            type="button"
            onClick={() => onChangeSubTab('do')}
            className={`inline-flex items-center gap-1.5 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap -mb-px ${
              effectiveSubTab === 'do'
                ? 'border-blue-700 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5" />
            <span>รายการ DO</span>
            <span className="font-mono text-[11px] text-slate-400">
              {trackCounts.doCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChangeSubTab('checklist')}
            className={`inline-flex items-center gap-1.5 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap -mb-px ${
              effectiveSubTab === 'checklist'
                ? 'border-blue-700 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>เช็คลิสต์ประจำวัน</span>
            <span className="text-[11px] text-slate-400">
              (ไม่บังคับ{trackCounts.pendingDailyChecklist > 0 ? ` · ${trackCounts.pendingDailyChecklist}` : ''})
            </span>
          </button>
        </div>
      )}

      {effectiveSubTab === 'do' && (
        <>
          {lastSavedNotice && (
            <div className="px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="font-semibold">
                  {lastSavedNotice.isEdit ? 'อัปเดตบิล' : 'บันทึกบิล'}{' '}
                  <span className="font-mono">{lastSavedNotice.receiptNo}</span> ({lastSavedNotice.supplier}) เรียบร้อยแล้ว
                </div>
                <div className="text-[11px] text-emerald-800">
                  ระบบทำงานอัตโนมัติแล้ว:
                  {lastSavedNotice.orderNo ? ` ผูก PO ${lastSavedNotice.orderNo} / อัปเดตตารางตรวจรับ ·` : ''}{' '}
                  คำนวณต้นทุน/BOQ/สต็อก
                  {showFinancials
                    ? ` · ส่งเข้าคิว${lastSavedNotice.needsBilling ? ' วางบิล (VR)' : ''}${
                        lastSavedNotice.needsFreightBilling ? ' + ค่าบรรทุก (FRT)' : ''
                      }${
                        lastSavedNotice.needsDeduct
                          ? ` + หักช่าง (${lastSavedNotice.contractor})`
                          : ''
                      } แล้ว`
                    : lastSavedNotice.needsDeduct
                    ? ` · ส่งเข้าคิวหักช่าง (${lastSavedNotice.contractor}) แล้ว`
                    : ''}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {showFinancials && lastSavedNotice.needsBilling && onNavigateSection && (
                  <button
                    type="button"
                    onClick={() => onNavigateSection('billing_vr')}
                    className="px-2.5 py-1 text-[11px] font-medium text-blue-800 bg-white hover:bg-blue-50 border border-blue-200 rounded-md whitespace-nowrap"
                  >
                    ไปวางบิล (VR) →
                  </button>
                )}
                {showFinancials && lastSavedNotice.needsFreightBilling && onNavigateSection && (
                  <button
                    type="button"
                    onClick={() => onNavigateSection('billing_frt')}
                    className="px-2.5 py-1 text-[11px] font-medium text-indigo-800 bg-white hover:bg-indigo-50 border border-indigo-200 rounded-md whitespace-nowrap"
                  >
                    ไปวางบิลค่าบรรทุก (FRT) →
                  </button>
                )}
                {lastSavedNotice.needsDeduct && onNavigateSection && (
                  <button
                    type="button"
                    onClick={() => onNavigateSection('contractor_deduct')}
                    className="px-2.5 py-1 text-[11px] font-medium text-violet-800 bg-white hover:bg-violet-50 border border-violet-200 rounded-md whitespace-nowrap"
                  >
                    ไปหักผู้รับเหมา (DED) →
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLastSavedNotice(null)}
                  aria-label="ปิดแถบแจ้งเตือน"
                  className="p-1 text-emerald-700 hover:text-emerald-950 rounded"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Single-Row Search, Quick Status Filter & Primary CTA */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ค้นหาเลขเอกสารรับ-เบิกวัสดุ (DO), ใบสั่งซื้อ (PO), ร้านค้า, ทะเบียนรถ หรือตั๋วชั่ง..."
                  className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="inline-flex flex-wrap items-center gap-0.5 p-1 bg-slate-200/70 rounded-lg">
                {(
                  [
                    { id: 'all', label: 'ทั้งหมด', count: 0 },
                    { id: 'pending_verify', label: 'รอ Office ตรวจ', count: trackCounts.pendingVerifyCount },
                    { id: 'revision_required', label: 'แจ้งแก้ไข', count: trackCounts.revisionRequiredCount },
                    ...(showFinancials
                      ? ([
                          { id: 'pending_billing', label: 'รอวางบิล', count: 0 },
                          { id: 'pending_deduct', label: 'รอหักช่าง', count: 0 },
                        ] as const)
                      : []),
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDoStatusFilter(f.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      doStatusFilter === f.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>{f.label}</span>
                    {f.count > 0 && (
                      <span
                        className={`px-1.5 py-0.2 rounded font-mono text-[10px] font-semibold ${
                          f.id === 'revision_required'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {f.count}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {!isReadOnly && (
              <div className="flex items-center gap-2 shrink-0">
                {(role === 'admin' || role === 'office') && (
                  <button
                    type="button"
                    onClick={() => setShowImportModal(true)}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    <span>นำเข้า CSV / Excel</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setShowCreateModal(true);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {activeTrack === 'concrete'
                      ? 'คีย์รับบิลคอนกรีต'
                      : activeTrack === 'general'
                      ? 'คีย์รับบิลวัสดุทั่วไป'
                      : 'คีย์รับบิลหิน-ทราย'}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* 3-Track Zoned Ledger TableSection */}
          <TableSection
            projectId={projectId}
            activeTrack={activeTrack}
            onChangeTrack={(t) => {
              onChangeTrack(t);
              setSelectedIds(new Set());
            }}
            hideTrackTabs
            role={role}
            isReadOnly={isReadOnly}
            deliveryOrders={filteredDos}
            materialIssues={materialIssues}
            billingDocs={billingDocs}
            deductionDocs={deductionDocs}
            partners={partners}
            onQuickAddPartner={onQuickAddPartner}
            selectedIds={selectedIds}
            onToggleSelect={(id) =>
              setSelectedIds((prev) => {
                const next = new Set(prev);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              })
            }
            onToggleSelectAll={(ids) => setSelectedIds(new Set(ids))}
            onPreviewImage={(d) => docCtx?.openViewer('do', d.receiptNo, d.id)}
            onEditDo={!isReadOnly && onUpdateDo ? startEditDo : undefined}
            onDeleteDo={onDeleteDo}
            onVerifyDo={onVerifyDo}
            onRequestDoRevision={onRequestDoRevision}
            onAddMaterialIssue={onAddMaterialIssue}
          />
        </>
      )}

      {activeTrack === 'concrete' && effectiveSubTab === 'checklist' && (
        <DailyChecklistModule
          isReadOnly={isReadOnly}
          deliveryOrders={deliveryOrders}
          onSaveDailyCheckBatch={onSaveDailyCheckBatch}
          onGoToBilling={
            showFinancials && onNavigateSection
              ? () => onNavigateSection('billing_vr')
              : undefined
          }
        />
      )}

      {/* ==================== Dedicated Track Create / Edit Slide-Over Drawer ==================== */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex justify-end">
          <div className="bg-white border-l border-slate-200 w-full max-w-6xl h-full flex flex-col overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900">
                  {editingDoId
                    ? track === 'concrete'
                      ? 'แก้ไขบิลคอนกรีตผสมเสร็จ (Concrete DO)'
                      : track === 'general'
                      ? 'แก้ไข / เติมราคาบิลวัสดุก่อสร้างทั่วไป (General DO)'
                      : 'แก้ไขบิลหิน ทราย & ตั๋วชั่ง (Stone & Weighbridge)'
                    : track === 'concrete'
                    ? 'คีย์รับบิลคอนกรีตผสมเสร็จ (Concrete DO)'
                    : track === 'general'
                    ? 'คีย์รับบิลวัสดุก่อสร้างทั่วไป (General DO)'
                    : 'คีย์รับบิลหิน ทราย & ตั๋วชั่ง (Stone & Weighbridge)'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                  {track === 'concrete'
                    ? 'กรอกเอกสารรับของ -> ระบุสเปคและจำนวนคิว -> เลือกผู้รับเหมาหรือกองกลางไซต์งาน'
                    : track === 'general'
                    ? 'กรอกเอกสารรับของ -> เพิ่มรายการสินค้าและราคาจริง -> เลือกรูปแบบจัดสรรวัสดุ'
                    : 'กรอกเอกสารรับของ -> เลือกรูปแบบขนส่งและเทียบน้ำหนักบิลกับตั๋วชั่ง -> ระบุปลายทางลงของ'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded shrink-0"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
                {/* Left Column: Structured 4-Step Form */}
                <div className="lg:col-span-7 xl:col-span-8 lg:overflow-y-auto p-4 sm:p-5 space-y-4 text-xs bg-slate-50/70">
                  {formError && (
                    <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{formError}</span>
                    </div>
                  )}

                  {editingDo && (editMaterialLocked || editFreightLocked || editDeductLocked) && (
                    <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg text-[11px] space-y-1">
                      <div className="font-semibold">
                        สถานะล็อกรายขาเอกสาร (แก้ไขได้เฉพาะขาที่ยังไม่ปิดยอด):
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {editMaterialLocked && (
                          <span className="px-2 py-0.5 bg-white border border-amber-300 rounded font-medium">
                            ล็อกขาค่าวัสดุ ({editingDo.billingDocNo || 'VR/RR'})
                          </span>
                        )}
                        {track === 'stone' && editFreightLocked && (
                          <span className="px-2 py-0.5 bg-white border border-amber-300 rounded font-medium">
                            ล็อกขาค่าบรรทุก ({editingDo.stoneInfo?.freightBillingDocNo || 'FRT/RR'})
                          </span>
                        )}
                        {editDeductLocked && (
                          <span className="px-2 py-0.5 bg-white border border-amber-300 rounded font-medium">
                            ล็อกข้อมูลผู้รับเหมา ({editingDo.deductDocNo})
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* STEP 1: Document & PO Anchor */}
                  <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded bg-blue-700 text-white text-[11px] font-mono font-semibold inline-flex items-center justify-center shrink-0">
                          1
                        </span>
                        <h4 className="font-semibold text-slate-900">
                          ข้อมูลเอกสารรับของ &amp; ใบสั่งซื้อ (PO)
                        </h4>
                        {editMaterialLocked && (
                          <span className="text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                            ล็อกขาค่าวัสดุแล้ว
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400">
                        <span className="text-rose-600">*</span> จำเป็นต้องระบุ
                      </span>
                    </div>

                    <fieldset disabled={editMaterialLocked} className="disabled:opacity-75">

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          เลขที่ DO / ใบส่งของ <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={receiptNo}
                          onChange={(e) => setReceiptNo(e.target.value)}
                          placeholder={
                            track === 'concrete'
                              ? 'เช่น CPAC-6911-125'
                              : track === 'general'
                              ? 'เช่น IV69-00810'
                              : 'เช่น STN-6911-330'
                          }
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-semibold text-slate-900 bg-white focus:border-blue-600 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          วันที่ในบิล / DO <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="date"
                          required
                          value={deliveryDate}
                          onChange={(e) => setDeliveryDate(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        />
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          {track === 'stone'
                            ? 'ผู้ขาย / โรงโม่'
                            : track === 'concrete'
                            ? 'ผู้ขาย / แพลนต์คอนกรีต'
                            : 'ผู้ขาย / ร้านค้า'}{' '}
                          <span className="text-rose-600">*</span>
                        </label>
                        <PartnerSelectControl
                          required
                          value={supplier}
                          onChange={setSupplier}
                          partners={partners}
                          partnerRole="SUPPLIER"
                          role={role}
                          onQuickAddPartner={onQuickAddPartner}
                          placeholder={
                            track === 'stone'
                              ? 'เลือกจากทะเบียน เช่น โรงโม่ศิลาชัย บุรีรัมย์'
                              : track === 'concrete'
                              ? 'เลือกจากทะเบียน เช่น ซีแพค (CPAC)'
                              : 'เลือกจากทะเบียน เช่น ร้านไทยวัสดุ สตีล'
                          }
                        />
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          เลขที่ใบสั่งซื้อ (PO)
                          <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                            (เลือกหรือพิมพ์เอง)
                          </span>
                        </label>
                        <input
                          type="text"
                          list="doPoSuggest"
                          value={orderNo}
                          onChange={(e) => handleSelectPo(e.target.value)}
                          placeholder={
                            track === 'concrete'
                              ? 'เช่น PO-CON-6911-01'
                              : track === 'general'
                              ? 'เช่น PO-MAT-6911-05'
                              : 'เช่น PO-STN-6911-09'
                          }
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono bg-white"
                        />
                        <datalist id="doPoSuggest">
                          {purchaseOrders
                            .filter((po) => po.materialTrack === track)
                            .map((po) => (
                              <option key={po.id} value={po.orderNo}>
                                {po.orderNo} · {po.supplier}
                              </option>
                            ))}
                          {Array.from(
                            new Set(
                              deliveryOrders
                                .filter(
                                  (d) =>
                                    d.materialTrack === track &&
                                    d.orderNo.trim() &&
                                    !purchaseOrders.some(
                                      (p) =>
                                        p.orderNo.trim().toLowerCase() ===
                                        d.orderNo.trim().toLowerCase()
                                    )
                                )
                                .map((d) => d.orderNo.trim())
                            )
                          ).map((pendingNo) => (
                            <option key={`pending-${pendingNo}`} value={pendingNo}>
                              {pendingNo} · รอบันทึก PO ในระบบ
                            </option>
                          ))}
                        </datalist>
                      </div>
                    </div>

                    {/* Early DO link to Purchase Requisition (PR) before Express PO */}
                    <div className="pt-1 border-t border-slate-100 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            อ้างอิงใบขอสั่งซื้อ (PR) ล่วงหน้า
                            <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                              (กรณียังไม่มีเลข PO)
                            </span>
                          </label>
                          <select
                            value={selectedPr?.id || prId}
                            onChange={(e) => handleSelectPr(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white font-mono"
                          >
                            <option value="">-- ไม่ระบุ / รับตามเลข PO ด้านบน --</option>
                            {openPrsForTrack.map((pr) => (
                              <option key={pr.id} value={pr.id}>
                                {pr.prNo} · {pr.suggestedSupplier || 'ยังไม่ระบุร้าน'} (
                                {formatThaiDate(pr.requestDate)})
                              </option>
                            ))}
                            {prId &&
                              !openPrsForTrack.some((p) => p.id === prId) &&
                              prNo && (
                                <option value={prId}>
                                  {prNo} (ออก PO แล้ว)
                                </option>
                              )}
                          </select>
                        </div>
                        {!selectedPo && (selectedPr || prNo.trim()) && (
                          <div className="px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-[11px] text-blue-900">
                            รับ DO ล่วงหน้าผูก <strong className="font-mono">{selectedPr?.prNo || prNo}</strong> — เมื่อจัดซื้อ/บัญชีออกเลข PO จาก PR นี้ ระบบจะจับคู่เลข PO ให้อัตโนมัติ
                          </div>
                        )}
                      </div>
                    </div>

                    {!editingDoId && openPosForTrack.length > 0 && (
                      <div className="pt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-slate-500 font-medium">เลือก PO ค้างรับเร็ว:</span>
                        {openPosForTrack.slice(0, 6).map(({ po, stats }) => {
                          const isCurr =
                            selectedPo?.id === po.id;
                          return (
                            <button
                              key={po.id}
                              type="button"
                              onClick={() => handleSelectPo(po.orderNo)}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-mono transition-colors ${
                                isCurr
                                  ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                                  : 'bg-slate-50 hover:bg-blue-50 text-slate-700 border-slate-200'
                              }`}
                            >
                              <span>{po.orderNo}</span>
                              <span
                                className={`font-sans text-[10px] ${
                                  isCurr ? 'text-blue-100' : 'text-slate-400'
                                }`}
                              >
                                ({stats.billCount > 0 ? `รับแล้ว ${stats.billCount} รอบ` : 'รอรับ'})
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {selectedPo && selectedPoStats && (() => {
                      const currentIncomingQty =
                        track === 'concrete'
                          ? Number(concreteQty) || 0
                          : track === 'general'
                          ? generalLines.reduce((s, l) => s + (Number(l.quantity) || 0), 0)
                          : stoneMetrics.netScale || stoneMetrics.netBill;
                      const overBy = currentIncomingQty - selectedPoStats.remainingQty;
                      const unitLabel = selectedPoStats.hasMixedUnits ? 'หน่วย' : (selectedPo.lines[0]?.unit || '');
                      const isPoClosed =
                        selectedPo.poStatus === 'CLOSED_SHORT' ||
                        selectedPo.poStatus === 'CANCELLED';
                      return (
                        <div className="space-y-1.5">
                          <div
                            className={`px-3 py-2 rounded-lg border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                              overBy > 0.001
                                ? 'bg-amber-50 border-amber-200 text-amber-900'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              {incomingRoundInfo && (
                                <span className="px-2 py-0.5 rounded bg-blue-700 text-white font-semibold">
                                  {editingDoId
                                    ? `รับครั้งที่ ${incomingRoundInfo.roundNo}`
                                    : `บิลนี้ = รับครั้งที่ ${incomingRoundInfo.roundNo}`}
                                </span>
                              )}
                              <span className="font-semibold font-mono text-slate-900">
                                {selectedPo.orderNo}
                              </span>
                              <span className="text-slate-400" aria-hidden="true">·</span>
                              {selectedPoStats.hasMixedUnits ? (
                                <span>
                                  ครบแล้ว{' '}
                                  <strong className="font-mono tabular-nums text-blue-700">
                                    {selectedPoStats.completedLinesCount}/{selectedPoStats.totalLinesCount}
                                  </strong>{' '}
                                  รายการ ({selectedPoStats.billCount} DO)
                                </span>
                              ) : (
                                <>
                                  <span>
                                    สั่ง{' '}
                                    <strong className="font-mono tabular-nums">
                                      {formatNumber(selectedPoStats.orderedQty)}
                                    </strong>{' '}
                                    {unitLabel}
                                  </span>
                                  <span className="text-slate-400" aria-hidden="true">·</span>
                                  <span>
                                    รับแล้ว{' '}
                                    <strong className="font-mono tabular-nums text-blue-700">
                                      {formatNumber(selectedPoStats.receivedQty)}
                                    </strong>
                                  </span>
                                  <span className="text-slate-400" aria-hidden="true">·</span>
                                  <span>
                                    คงเหลือ{' '}
                                    <strong className="font-mono tabular-nums">
                                      {formatNumber(selectedPoStats.remainingQty)}
                                    </strong>{' '}
                                    {unitLabel}
                                  </span>
                                </>
                              )}
                            </div>
                            {overBy > 0.001 && !selectedPoStats.hasMixedUnits && (
                              <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                รับบิลนี้เกินยอดคงเหลือ PO (+{formatNumber(overBy)} {unitLabel})
                              </span>
                            )}
                          </div>
                          {incomingRoundInfo && incomingRoundInfo.priorRounds.length > 0 && (
                            <div className="px-3 py-1.5 rounded bg-slate-50 border border-slate-200 text-[10px] text-slate-600 flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-slate-700">รอบที่รับไปแล้ว:</span>
                              {incomingRoundInfo.priorRounds.map((pd, i) => (
                                <span
                                  key={pd.id}
                                  className="px-1.5 py-0.5 bg-white border border-slate-200 rounded font-mono"
                                >
                                  #{i + 1} {pd.receiptNo} ({formatThaiDate(pd.deliveryDate)})
                                </span>
                              ))}
                            </div>
                          )}
                          {isPoClosed && (
                            <div className="px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 text-[11px] flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                PO นี้มีสถานะ <strong>{selectedPo.poStatus === 'CANCELLED' ? 'ยกเลิกแล้ว' : 'ปิดจบยอดขาดแล้ว'}</strong>
                                {selectedPo.closedReason ? ` (${selectedPo.closedReason})` : ''} — โปรดตรวจสอบก่อนรับของเพิ่ม
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {!selectedPo && crossTrackPo && (
                      <div className="px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 text-[11px] flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          เลขที่ PO <strong className="font-mono">{crossTrackPo.orderNo}</strong>{' '}
                          ถูกบันทึกไว้ในหมวดงานอื่น กรุณาตรวจสอบเลขที่ PO ให้ตรงหมวด
                        </span>
                      </div>
                    )}

                    {!selectedPo && !crossTrackPo && orderNo.trim() && (
                      <div className="px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-[11px]">
                        ยังไม่พบเลขที่ PO{' '}
                        <strong className="font-mono">{orderNo.trim()}</strong> ในระบบ —
                        สามารถบันทึกบิลรับของล่วงหน้าได้ ระบบจะจับคู่ยอดให้อัตโนมัติเมื่อสร้าง PO เลขที่ตรงกันภายหลัง
                      </div>
                    )}
                    </fieldset>
                  </section>

                  {/* STEP 2: Track-Specific Primary Payload */}
                  {track === 'concrete' && (
                    <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded bg-blue-700 text-white text-[11px] font-mono font-semibold inline-flex items-center justify-center shrink-0">
                            2
                          </span>
                          <h4 className="font-semibold text-slate-900">
                            สเปคคอนกรีต ปริมาณ และราคากลาง
                          </h4>
                          {editMaterialLocked && (
                            <span className="text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                              ล็อกราคาค่าวัสดุแล้ว
                            </span>
                          )}
                        </div>
                      </div>
                      <fieldset disabled={editMaterialLocked} className="space-y-3 disabled:opacity-75">

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-5">
                          <label className="block font-medium text-slate-700 mb-1">
                            สเปค (กำลังอัด) <span className="text-rose-600">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            list="doStrengthSuggest"
                            value={strength}
                            onChange={(e) => setStrength(e.target.value)}
                            placeholder="เช่น 240 KSC"
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg font-medium bg-white"
                          />
                          <datalist id="doStrengthSuggest">
                            {concreteStrengthSuggestions.map((st) => (
                              <option key={st} value={st} />
                            ))}
                          </datalist>
                        </div>

                        <div className="sm:col-span-4">
                          <label className="block font-medium text-slate-700 mb-1">
                            จำนวน (คิว) <span className="text-rose-600">*</span>
                          </label>
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            required
                            value={concreteQty}
                            onChange={(e) => setConcreteQty(e.target.value)}
                            placeholder="0.00"
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-semibold text-right bg-white"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block font-medium text-slate-700 mb-1">
                            รหัสสินค้า
                          </label>
                          <input
                            type="text"
                            value={productCode}
                            onChange={(e) => setProductCode(e.target.value)}
                            placeholder="CPAC-240"
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono bg-white"
                          />
                        </div>
                      </div>

                      {showFinancials && (
                        <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2 text-[11px]">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-white border border-slate-200 rounded">
                              <div>
                                <div className="text-slate-600">ราคากลางร้านค้า (ก่อน VAT)</div>
                                <div className="text-[10px] text-slate-400">
                                  เกณฑ์: {supplier.trim() || '-'} · {strength.trim() || '-'} · บิล{' '}
                                  {formatThaiDate(deliveryDate)}
                                </div>
                              </div>
                              <div className="text-right">
                                <strong className="font-mono tabular-nums text-slate-900">
                                  {resolvedConcretePrice
                                    ? `${formatCurrency(resolvedConcretePrice.priceExclVat)} / คิว`
                                    : concretePriceStatusMessage}
                                </strong>
                                {resolvedConcretePrice && (
                                  <div className="text-[10px] text-slate-500">
                                    มีผล {formatThaiDate(resolvedConcretePrice.effectiveDate)}
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center justify-between px-2.5 py-1.5 bg-white border border-slate-200 rounded">
                              <span className="text-slate-600">รวมราคาบิล (ก่อน VAT)</span>
                              <strong className="font-mono tabular-nums text-blue-700">
                                {formatCurrency(
                                  (Number(concreteQty) || 0) *
                                    (resolvedConcretePrice
                                      ? resolvedConcretePrice.priceExclVat
                                      : Number(concreteManualPrice) || 0)
                                )}
                              </strong>
                            </div>
                          </div>

                          {!resolvedConcretePrice && (
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <label className="font-medium text-slate-700">
                                ราคาตามบิลจริงก่อน VAT (กรณีไม่มีใน PriceMaster):
                              </label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={concreteManualPrice}
                                  onChange={(e) => setConcreteManualPrice(e.target.value)}
                                  placeholder="0.00"
                                  className="w-32 px-2.5 py-1 border border-slate-300 rounded bg-white font-mono text-right"
                                />
                                <span className="text-slate-500">บาท/คิว</span>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                      </fieldset>
                    </section>
                  )}

                  {track === 'general' && (
                    <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded bg-blue-700 text-white text-[11px] font-mono font-semibold inline-flex items-center justify-center shrink-0">
                            2
                          </span>
                          <h4 className="font-semibold text-slate-900">
                            รายการสินค้าและราคาตามบิลจริง (1 แถวต่อรายการ)
                          </h4>
                          {editMaterialLocked && (
                            <span className="text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                              ล็อกรายการและราคาค่าวัสดุแล้ว
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {showFinancials && (
                            <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg text-[11px]">
                              <button
                                type="button"
                                onClick={() => setGeneralHasVat(true)}
                                className={`px-2 py-1 rounded-md font-medium whitespace-nowrap ${
                                  generalHasVat
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600'
                                }`}
                              >
                                บิลมี VAT (หัก +7%)
                              </button>
                              <button
                                type="button"
                                onClick={() => setGeneralHasVat(false)}
                                className={`px-2 py-1 rounded-md font-medium whitespace-nowrap ${
                                  !generalHasVat
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600'
                                }`}
                              >
                                บิลไม่มี VAT (หักสุทธิ)
                              </button>
                            </div>
                          )}
                          {selectedPo && selectedPoLineBalances.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const remaining = selectedPoLineBalances.filter(
                                  (b) => b.remainingBefore > 0.001
                                );
                                const list =
                                  remaining.length > 0 ? remaining : selectedPoLineBalances;
                                setGeneralLines(
                                  list.map((b) => ({
                                    poLineId: b.poLine.id,
                                    itemCode: b.poLine.itemCode,
                                    description: b.poLine.description,
                                    unit: b.poLine.unit,
                                    quantity: b.remainingBefore,
                                    unitPriceExclVat: b.poUnitPrice,
                                    discount: 0,
                                    contractorRateInclVat: 0,
                                    contractorRateOverride: '',
                                    boqItemId: b.poLine.boqItemId,
                                  }))
                                );
                              }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded whitespace-nowrap shrink-0"
                            >
                              <span>รับครบที่ค้างทั้งหมด</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setGeneralLines((prev) => [
                                ...prev,
                                {
                                  itemCode: '',
                                  description: '',
                                  unit: 'ชิ้น',
                                  quantity: 0,
                                  unitPriceExclVat: 0,
                                  discount: 0,
                                  contractorRateInclVat: 0,
                                  contractorRateOverride: '',
                                },
                              ])
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded whitespace-nowrap shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>เพิ่มรายการสินค้า</span>
                          </button>
                        </div>
                      </div>

                      <fieldset disabled={editMaterialLocked} className="space-y-3 disabled:opacity-75">
                        <datalist id="doGeneralItemSuggest">
                          {generalCatalogList.map((item) => (
                            <option key={item.description} value={item.description}>
                              {item.unit}
                              {item.lastPrice !== undefined
                                ? ` · ซื้อล่าสุด ${formatCurrency(item.lastPrice)}`
                                : item.boqPrice !== undefined
                                ? ` · BOQ ${formatCurrency(item.boqPrice)}`
                                : ''}
                            </option>
                          ))}
                        </datalist>

                      {selectedPo && generalLines.length > 1 && (
                        <div className="px-2.5 py-1.5 rounded bg-blue-50/70 border border-blue-200 text-[11px] text-blue-900 flex flex-wrap items-center justify-between gap-2">
                          <span>
                            พิมพ์เฉพาะ <strong>จำนวน</strong> ของรายการที่มาส่งจริงในรอบนี้ (แถวที่จำนวน = 0 ระบบจะข้ามให้เองโดยไม่ต้องกดลบ)
                          </span>
                          <span className="font-mono text-[10px] font-semibold">
                            เลือกรับ {generalLines.filter((l) => Number(l.quantity) > 0).length}/
                            {generalLines.length} รายการ
                          </span>
                        </div>
                      )}

                      <div className="border border-slate-200 rounded-lg overflow-x-auto">
                        <table className="w-full text-[11px] text-left">
                          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                            <tr>
                              <th className="p-2 min-w-[170px]">รายการสินค้า *</th>
                              <th className="p-2 w-20 text-right">จำนวน *</th>
                              <th className="p-2 w-20">หน่วย</th>
                              {showFinancials && <th className="p-2 w-24 text-right">หน่วยละ</th>}
                              {showFinancials && <th className="p-2 w-20 text-right">ส่วนลด</th>}
                              {showFinancials && <th className="p-2 w-24 text-right">รวมเงิน</th>}
                              {showFinancials && (
                                <th
                                  className="p-2 w-24 text-right"
                                  title="เว้นว่างเพื่อคำนวณอัตโนมัติตามโหมด VAT หรือกรอกเรทหักช่างต่อหน่วยเอง"
                                >
                                  เรทหัก/หน่วย
                                </th>
                              )}
                              <th className="p-2 w-8"></th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {generalLines.map((line, idx) => {
                              const lineNet = getLineTotalExclVat(line as DeliveryOrderLine);
                              const effectiveUnit =
                                line.quantity > 0 ? lineNet / line.quantity : line.unitPriceExclVat;
                              const autoDeductRate = round2(
                                effectiveUnit * (generalHasVat ? 1.07 : 1)
                              );
                              const catalogRef = generalCatalogMap.get(
                                line.description.trim().toLowerCase()
                              );
                              const issuedQtyForLine =
                                editingDoId && line.id
                                  ? round2(
                                      materialIssues
                                        .filter(
                                          (m) =>
                                            m.deliveryOrderId === editingDoId &&
                                            m.deliveryOrderLineId === line.id
                                        )
                                        .reduce((s, m) => s + m.issuedQty, 0)
                                    )
                                  : 0;
                              const pctDiffFromLast =
                                catalogRef?.lastPrice &&
                                catalogRef.lastPrice > 0 &&
                                line.unitPriceExclVat > 0
                                  ? ((line.unitPriceExclVat - catalogRef.lastPrice) /
                                      catalogRef.lastPrice) *
                                    100
                                  : 0;

                              const poBalance = selectedPo
                                ? selectedPoLineBalances.find(
                                    (b) =>
                                      (line.poLineId && b.poLine.id === line.poLineId) ||
                                      (line.itemCode &&
                                        b.poLine.itemCode &&
                                        b.poLine.itemCode.trim().toLowerCase() ===
                                          line.itemCode.trim().toLowerCase()) ||
                                      (line.description.trim() &&
                                        b.poLine.description.trim().toLowerCase() ===
                                          line.description.trim().toLowerCase())
                                  )
                                : undefined;
                              const exceedsPoLine =
                                poBalance !== undefined &&
                                Number(line.quantity || 0) > poBalance.remainingBefore + 0.001;
                              const poPriceDiff =
                                poBalance &&
                                poBalance.poUnitPrice > 0 &&
                                Number(line.unitPriceExclVat || 0) > 0
                                  ? round2(
                                      Number(line.unitPriceExclVat || 0) - poBalance.poUnitPrice
                                    )
                                  : 0;
                              const isZeroQtyMulti =
                                generalLines.length > 1 && Number(line.quantity || 0) <= 0;

                              return (
                                <tr
                                  key={line.id || idx}
                                  className={isZeroQtyMulti ? 'bg-slate-50/70 opacity-75' : ''}
                                >
                                  <td className="p-1.5 align-top">
                                    <input
                                      type="text"
                                      required={generalLines.length === 1 || Number(line.quantity) > 0}
                                      list="doGeneralItemSuggest"
                                      value={line.description}
                                      onChange={(e) => {
                                        const v = e.target.value;
                                        const matched = generalCatalogMap.get(v.trim().toLowerCase());
                                        const matchedPo = selectedPoLineBalances.find(
                                          (b) =>
                                            b.poLine.description.trim().toLowerCase() ===
                                            v.trim().toLowerCase()
                                        );
                                        setGeneralLines((prev) =>
                                          prev.map((r, i) => {
                                            if (i !== idx) return r;
                                            const shouldFillUnit =
                                              Boolean(matchedPo?.poLine.unit || matched?.unit) &&
                                              (!r.unit.trim() || r.unit === 'ชิ้น');
                                            return {
                                              ...r,
                                              poLineId: matchedPo?.poLine.id || r.poLineId,
                                              itemCode: matchedPo?.poLine.itemCode || r.itemCode,
                                              description: v,
                                              unit: shouldFillUnit
                                                ? matchedPo?.poLine.unit || matched!.unit
                                                : r.unit,
                                              unitPriceExclVat:
                                                r.unitPriceExclVat === 0 &&
                                                matchedPo &&
                                                matchedPo.poUnitPrice > 0
                                                  ? matchedPo.poUnitPrice
                                                  : r.unitPriceExclVat,
                                            };
                                          })
                                        );
                                      }}
                                      placeholder="เลือกหรือพิมพ์ชื่อรายการวัสดุ"
                                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                                    />
                                    {poBalance && (
                                      <div className="mt-1 text-[10px] flex flex-wrap items-center gap-1.5">
                                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                                          PO สั่ง {formatNumber(poBalance.orderedQty)} · รับแล้ว{' '}
                                          {formatNumber(poBalance.receivedBefore)} · คงเหลือ{' '}
                                          <strong className="font-mono text-blue-700">
                                            {formatNumber(poBalance.remainingBefore)}
                                          </strong>
                                        </span>
                                        {poBalance.remainingBefore > 0 &&
                                          Math.abs(
                                            Number(line.quantity || 0) - poBalance.remainingBefore
                                          ) > 0.001 && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setGeneralLines((prev) =>
                                                  prev.map((r, i) =>
                                                    i === idx
                                                      ? { ...r, quantity: poBalance.remainingBefore }
                                                      : r
                                                  )
                                                )
                                              }
                                              className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold transition-colors"
                                            >
                                              + รับเต็ม ({formatNumber(poBalance.remainingBefore)})
                                            </button>
                                          )}
                                        {poBalance.poUnitPrice > 0 && (
                                          <span
                                            className={`px-1.5 py-0.5 rounded font-medium ${
                                              Math.abs(poPriceDiff) > 0.05
                                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                                : 'bg-emerald-50 text-emerald-700'
                                            }`}
                                          >
                                            ราคา PO {formatCurrency(poBalance.poUnitPrice)}
                                            {Math.abs(poPriceDiff) > 0.05 &&
                                              ` (${poPriceDiff > 0 ? '+' : ''}${formatCurrency(poPriceDiff)})`}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                    {showFinancials && catalogRef && (
                                      <div className="mt-1 text-[10px] text-slate-500 flex flex-wrap items-center gap-1.5">
                                        {catalogRef.lastPrice !== undefined ? (
                                          <span>
                                            ล่าสุด{' '}
                                            <strong className="font-mono text-slate-700">
                                              {formatCurrency(catalogRef.lastPrice)}/{catalogRef.unit}
                                            </strong>{' '}
                                            ({formatThaiDate(catalogRef.lastDate)})
                                          </span>
                                        ) : catalogRef.boqPrice !== undefined ? (
                                          <span>
                                            อ้างอิง BOQ{' '}
                                            <strong className="font-mono text-slate-700">
                                              {formatCurrency(catalogRef.boqPrice)}/{catalogRef.unit}
                                            </strong>
                                          </span>
                                        ) : null}
                                        {Math.abs(pctDiffFromLast) >= 15 && (
                                          <span
                                            className={`font-medium ${
                                              pctDiffFromLast > 0
                                                ? 'text-amber-700'
                                                : 'text-emerald-700'
                                            }`}
                                          >
                                            ({pctDiffFromLast > 0 ? '+' : ''}
                                            {formatNumber(pctDiffFromLast, 1)}% จากบิลล่าสุด)
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                  <td className="p-1.5 align-top">
                                    <input
                                      type="number"
                                      min={issuedQtyForLine > 0 ? issuedQtyForLine : '0'}
                                      step="0.01"
                                      required={generalLines.length === 1}
                                      value={line.quantity || ''}
                                      onChange={(e) => {
                                        const v = Number(e.target.value);
                                        setGeneralLines((prev) =>
                                          prev.map((r, i) =>
                                            i === idx ? { ...r, quantity: v } : r
                                          )
                                        );
                                      }}
                                      placeholder="0"
                                      className={`w-full px-2 py-1.5 border rounded font-mono text-right bg-white ${
                                        exceedsPoLine
                                          ? 'border-amber-500 bg-amber-50/40'
                                          : 'border-slate-300'
                                      }`}
                                    />
                                    {exceedsPoLine && (
                                      <div className="mt-0.5 text-[10px] text-amber-700 font-medium text-right">
                                        เกินคงเหลือ PO (+
                                        {formatNumber(
                                          round2(Number(line.quantity || 0) - poBalance!.remainingBefore)
                                        )}
                                        )
                                      </div>
                                    )}
                                    {issuedQtyForLine > 0 && (
                                      <div className="mt-0.5 text-[10px] text-blue-700 font-mono text-right">
                                        เบิกแล้ว {formatNumber(issuedQtyForLine)}
                                      </div>
                                    )}
                                  </td>
                                  <td className="p-1.5 align-top">
                                    <input
                                      type="text"
                                      required
                                      value={line.unit}
                                      onChange={(e) => {
                                        const v = e.target.value;
                                        setGeneralLines((prev) =>
                                          prev.map((r, i) => (i === idx ? { ...r, unit: v } : r))
                                        );
                                      }}
                                      className="w-full px-2 py-1.5 border border-slate-300 rounded"
                                    />
                                  </td>
                                  {showFinancials && (
                                    <>
                                      <td className="p-1.5 align-top">
                                        <input
                                          type="number"
                                          min="0"
                                          step="0.01"
                                          value={line.unitPriceExclVat || ''}
                                          onChange={(e) => {
                                            const v = Number(e.target.value);
                                            setGeneralLines((prev) =>
                                              prev.map((r, i) =>
                                                i === idx ? { ...r, unitPriceExclVat: v } : r
                                              )
                                            );
                                          }}
                                          placeholder="0.00"
                                          className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono text-right"
                                        />
                                      </td>
                                      <td className="p-1.5 align-top">
                                        <input
                                          type="number"
                                          min="0"
                                          step="0.01"
                                          value={line.discount || ''}
                                          onChange={(e) => {
                                            const v = Number(e.target.value);
                                            setGeneralLines((prev) =>
                                              prev.map((r, i) =>
                                                i === idx ? { ...r, discount: v } : r
                                              )
                                            );
                                          }}
                                          placeholder="0.00"
                                          className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono text-right"
                                        />
                                      </td>
                                      <td className="p-1.5 align-top text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap pt-2.5">
                                        {formatNumber(lineNet)}
                                      </td>
                                      <td className="p-1.5 align-top">
                                        <input
                                          type="number"
                                          min="0"
                                          step="0.01"
                                          value={line.contractorRateOverride ?? ''}
                                          onChange={(e) => {
                                            const v = e.target.value;
                                            setGeneralLines((prev) =>
                                              prev.map((r, i) =>
                                                i === idx ? { ...r, contractorRateOverride: v } : r
                                              )
                                            );
                                          }}
                                          placeholder={
                                            autoDeductRate > 0 ? formatNumber(autoDeductRate) : 'อัตโนมัติ'
                                          }
                                          title="เว้นว่างเพื่อใช้ค่าคำนวณอัตโนมัติ หรือระบุเรทหักผู้รับเหมาต่อหน่วยเอง"
                                          className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono text-right"
                                        />
                                      </td>
                                    </>
                                  )}
                                  <td className="p-1.5 align-top text-center pt-2">
                                    {generalLines.length > 1 && issuedQtyForLine === 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setGeneralLines((prev) =>
                                            prev.filter((_, i) => i !== idx)
                                          )
                                        }
                                        className="text-slate-400 hover:text-rose-700"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      </fieldset>
                    </section>
                  )}

                  {track === 'stone' && (
                    <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded bg-blue-700 text-white text-[11px] font-mono font-semibold inline-flex items-center justify-center shrink-0">
                            2
                          </span>
                          <h4 className="font-semibold text-slate-900">
                            การขนส่ง ชนิดหิน-ทราย และเทียบน้ำหนักบิล vs ตั๋วชั่ง
                          </h4>
                          {editMaterialLocked && (
                            <span className="text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                              ล็อกขาค่าหินแล้ว
                            </span>
                          )}
                          {editFreightLocked && (
                            <span className="text-[10px] font-medium text-cyan-800 bg-cyan-50 border border-cyan-200 px-2 py-0.5 rounded">
                              ล็อกขาค่าบรรทุกแล้ว
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Transport Mode Selector */}
                      <fieldset disabled={editFreightLocked} className="space-y-3 disabled:opacity-75">
                        <div className="space-y-1.5">
                          <label className="block font-medium text-slate-700">
                            รูปแบบการขนส่ง <span className="text-rose-600">*</span>
                          </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <label
                            className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                              stoneTransportMode === 'SELF_HAUL'
                                ? 'bg-blue-50 border-blue-500 text-slate-900'
                                : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                            }`}
                          >
                            <input
                              type="radio"
                              name="stoneTransportMode"
                              required
                              checked={stoneTransportMode === 'SELF_HAUL'}
                              onChange={() => {
                                setStoneTransportMode('SELF_HAUL');
                                setFreightRate('');
                              }}
                              className="mt-0.5"
                            />
                            <div>
                              <div className="font-semibold">ขนเอง (รถบริษัท)</div>
                              <div className="text-[11px] text-slate-500">
                                ไม่มีค่าบรรทุก · ไม่ต้องวางบิลค่าบรรทุก
                              </div>
                            </div>
                          </label>
                          <label
                            className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                              stoneTransportMode === 'HIRED'
                                ? 'bg-blue-50 border-blue-500 text-slate-900'
                                : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                            }`}
                          >
                            <input
                              type="radio"
                              name="stoneTransportMode"
                              checked={stoneTransportMode === 'HIRED'}
                              onChange={() => setStoneTransportMode('HIRED')}
                              className="mt-0.5"
                            />
                            <div>
                              <div className="font-semibold">จ้างขน (รถบรรทุกนอก)</div>
                              <div className="text-[11px] text-slate-500">
                                คิดค่าบรรทุก/ตัน · ส่งคิวรอวางบิลค่าบรรทุก
                              </div>
                            </div>
                          </label>
                        </div>
                        </div>
                      </fieldset>

                      {/* Stone type, unit & Vehicle info */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-4">
                          <label className="block font-medium text-slate-700 mb-1">
                            ประเภทหิน / ทราย <span className="text-rose-600">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            disabled={editMaterialLocked}
                            list="doStoneTypeSuggest"
                            value={stoneType}
                            onChange={(e) => setStoneType(e.target.value)}
                            placeholder="เช่น หิน 3/4 นิ้ว / หินคลุก"
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                          />
                          <datalist id="doStoneTypeSuggest">
                            {Array.from(
                              new Set([
                                'หิน 3/4 นิ้ว',
                                'หินคลุก',
                                'ทรายหยาบ',
                                'ทรายถม',
                                ...stonePrices.map((p) => p.stoneType),
                              ])
                            ).map((st) => (
                              <option key={st} value={st} />
                            ))}
                          </datalist>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block font-medium text-slate-700 mb-1">
                            หน่วยซื้อขาย <span className="text-rose-600">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            disabled={editMaterialLocked}
                            list="doStoneUnitSuggest"
                            value={stoneUnit}
                            onChange={(e) => {
                              setStoneUnit(e.target.value);
                              setStoneUnitTouched(true);
                            }}
                            placeholder="ตัน / คิว / เที่ยว"
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-center font-medium disabled:bg-slate-100"
                          />
                          <datalist id="doStoneUnitSuggest">
                            <option value="ตัน" />
                            <option value="คิว" />
                            <option value="เที่ยว" />
                          </datalist>
                          {resolvedStonePrice &&
                            resolvedStonePrice.unit !== stoneUnit.trim() && (
                              <div className="text-[10px] text-blue-700 mt-0.5">
                                ใช้หน่วยตามฐานราคา: {resolvedStonePrice.unit}
                              </div>
                            )}
                        </div>
                        <div className="sm:col-span-4">
                          <label className="block font-medium text-slate-700 mb-1">
                            {stoneTransportMode === 'SELF_HAUL'
                              ? 'รถบริษัท / พนักงานขับ (ถ้ามี)'
                              : 'ผู้รับจ้างขนส่ง / รถบรรทุก'}{' '}
                            {stoneTransportMode === 'HIRED' &&
                              effectiveFreightWeightBasis !== 'INCLUDED_IN_MATERIAL' && (
                                <span className="text-rose-600">*</span>
                              )}
                          </label>
                          {stoneTransportMode === 'HIRED' ? (
                            <PartnerSelectControl
                              disabled={editFreightLocked}
                              required={effectiveFreightWeightBasis !== 'INCLUDED_IN_MATERIAL'}
                              value={transporter}
                              onChange={setTransporter}
                              partners={partners}
                              partnerRole="TRANSPORTER"
                              role={role}
                              onQuickAddPartner={onQuickAddPartner}
                              placeholder={
                                effectiveFreightWeightBasis === 'INCLUDED_IN_MATERIAL'
                                  ? 'รวมค่าส่งในค่าวัสดุ'
                                  : 'เลือกจากทะเบียน เช่น หจก. อีสานสิบล้อขนส่ง'
                              }
                            />
                          ) : (
                            <input
                              type="text"
                              disabled={editFreightLocked}
                              value={transporter}
                              onChange={(e) => setTransporter(e.target.value)}
                              placeholder="ค่าเริ่มต้น: ขนเอง (รถบริษัท)"
                              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                            />
                          )}
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block font-medium text-slate-700 mb-1">ทะเบียนรถ</label>
                          <input
                            type="text"
                            disabled={editFreightLocked}
                            list="doTruckPlateSuggest"
                            value={truckPlate}
                            onChange={(e) => setTruckPlate(e.target.value)}
                            placeholder="82-4419 บร"
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono bg-white disabled:bg-slate-100"
                          />
                          <datalist id="doTruckPlateSuggest">
                            {truckPlateSuggestions.map((plate) => (
                              <option key={plate} value={plate} />
                            ))}
                          </datalist>
                        </div>
                      </div>

                      {stoneTransportMode === 'HIRED' && showFinancials && (
                        <fieldset
                          disabled={editFreightLocked}
                          className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5 disabled:opacity-75"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                            <div className="sm:col-span-6">
                              <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                เส้นทางขนส่ง / จุดลง (ดึงเรทค่าบรรทุก &amp; ราคารวมส่ง)
                              </label>
                              <input
                                type="text"
                                list="doFreightRouteSuggest"
                                value={freightRoute}
                                onChange={(e) => {
                                  const nextRoute = e.target.value;
                                  setFreightRoute(nextRoute);
                                  const matchedByRoute = freightPrices.filter(
                                    (p) =>
                                      p.route.trim().toLowerCase() ===
                                      nextRoute.trim().toLowerCase()
                                  );
                                  if (matchedByRoute.length > 0 && !freightDistanceKm.trim()) {
                                    const valid =
                                      matchedByRoute
                                        .filter((p) => !deliveryDate || p.effectiveDate <= deliveryDate)
                                        .sort((a, b) =>
                                          b.effectiveDate.localeCompare(a.effectiveDate)
                                        )[0] || matchedByRoute[0];
                                    setFreightDistanceKm(String(valid.distanceKm));
                                  }
                                }}
                                placeholder="เลือกหรือพิมพ์เส้นทางขนส่ง"
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                              />
                              <datalist id="doFreightRouteSuggest">
                                {Array.from(
                                  new Set([
                                    ...freightPrices.map((p) => p.route),
                                    ...stonePrices
                                      .filter((p) => p.pricingMode === 'INCLUDED_FREIGHT')
                                      .map((p) => p.routeOrDropLocation)
                                      .filter(Boolean),
                                  ])
                                ).map((r) => (
                                  <option key={r} value={r} />
                                ))}
                              </datalist>
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                ระยะทาง (กม.)
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="0.1"
                                value={freightDistanceKm}
                                onChange={(e) => setFreightDistanceKm(e.target.value)}
                                placeholder="0"
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono text-right bg-white"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                ฐานน้ำหนักค่าบรรทุก
                              </label>
                              {resolvedFreightPrice ? (
                                <div className="px-2.5 py-1.5 border border-blue-200 bg-blue-50 text-blue-900 rounded font-medium text-[11px] truncate">
                                  {formatFreightWeightBasis(resolvedFreightPrice.weightBasis)}
                                </div>
                              ) : (
                                <select
                                  value={freightWeightBasis}
                                  onChange={(e) =>
                                    setFreightWeightBasis(e.target.value as FreightWeightBasis)
                                  }
                                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-[11px]"
                                >
                                  <option value="DO_BILL">ตาม DO</option>
                                  <option value="SCALE">ตามชั่ง</option>
                                  <option value="INCLUDED_IN_MATERIAL">ค่าบรรทุกรวมวัสดุ</option>
                                </select>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                            {resolvedFreightPrice ? (
                              <span>
                                ดึงอัตราจากฐานราคาค่าบรรทุก · มีผล{' '}
                                <strong className="font-mono text-slate-900">
                                  {formatThaiDate(resolvedFreightPrice.effectiveDate)}
                                </strong>{' '}
                                ·{' '}
                                <strong className="font-mono text-slate-900">
                                  {resolvedFreightPrice.weightBasis === 'INCLUDED_IN_MATERIAL'
                                    ? '0.00 (รวมในค่าวัสดุ)'
                                    : `${formatCurrency(resolvedFreightPrice.ratePerTon)} บาท/ตัน`}
                                </strong>
                              </span>
                            ) : (
                              <span>
                                {freightRoute.trim()
                                  ? 'ไม่พบเส้นทางในฐานราคา ณ วันที่บิล — กำหนดฐานน้ำหนักและอัตราต่อตันด้านล่างได้'
                                  : 'เลือกเส้นทางเพื่อดึงฐานน้ำหนักและอัตราค่าบรรทุกอัตโนมัติ หรือระบุอัตราเองด้านล่าง'}
                              </span>
                            )}
                          </div>
                        </fieldset>
                      )}

                      {/* Side-by-side Bill vs Weighbridge Comparison */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {/* Left Card: Quarry Bill */}
                        <fieldset
                          disabled={editMaterialLocked}
                          className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5 disabled:opacity-75"
                        >
                          <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                            <span className="font-semibold text-slate-800">
                              ก. {isTonUnit ? 'น้ำหนัก' : 'ปริมาณ'} &amp; ราคาตามบิลโรงโม่
                            </span>
                            <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-900">
                              สุทธิ {formatNumber(stoneMetrics.netBill)} {effectiveStoneUnit}
                            </span>
                          </div>

                          {showFinancials && (
                            <div className="px-2.5 py-1.5 bg-white border border-slate-200 rounded text-[11px] flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-slate-600 truncate">
                                  ราคากลางหิน-ทราย (
                                  {isIncludedFreightMode ? 'รวมค่าบรรทุก' : 'หน้าโรงโม่'})
                                </div>
                                <div className="text-[10px] text-slate-400 truncate">
                                  {supplier.trim() || '-'} · {stoneType.trim() || '-'}
                                  {isIncludedFreightMode
                                    ? ` · ${stoneRouteOrDrop || 'ยังไม่ระบุเส้นทาง/จุดลง'}`
                                    : ''}{' '}
                                  · {formatThaiDate(deliveryDate)}
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <strong className="font-mono tabular-nums text-slate-900">
                                  {resolvedStonePrice
                                    ? `${formatCurrency(resolvedStonePrice.priceExclVat)} / ${effectiveStoneUnit}`
                                    : 'ไม่พบราคา'}
                                </strong>
                                {resolvedStonePrice && (
                                  <div className="text-[10px] text-slate-500">
                                    มีผล {formatThaiDate(resolvedStonePrice.effectiveDate)}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}

                          {isTonUnit ? (
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                  นน.เข้า (บิล) <span className="text-rose-600">*</span>
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  required
                                  value={inBill}
                                  onChange={(e) => setInBill(e.target.value)}
                                  placeholder="0.00"
                                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono text-right bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                  นน.ออก (บิล) <span className="text-rose-600">*</span>
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  required
                                  value={outBill}
                                  onChange={(e) => setOutBill(e.target.value)}
                                  placeholder="0.00"
                                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono text-right bg-white"
                                />
                              </div>
                            </div>
                          ) : (
                            <div>
                              <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                จำนวนตามบิล ({effectiveStoneUnit}){' '}
                                <span className="text-rose-600">*</span>
                              </label>
                              <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                required
                                value={stoneDirectBillQty}
                                onChange={(e) => setStoneDirectBillQty(e.target.value)}
                                placeholder="0.00"
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono text-right bg-white"
                              />
                            </div>
                          )}

                          {showFinancials && (
                            <div className="grid grid-cols-2 gap-2 items-end">
                              <div>
                                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                  ราคา / {effectiveStoneUnit} (ก่อน VAT)
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  disabled={Boolean(resolvedStonePrice)}
                                  value={
                                    resolvedStonePrice
                                      ? String(resolvedStonePrice.priceExclVat)
                                      : stoneUnitPrice
                                  }
                                  onChange={(e) => setStoneUnitPrice(e.target.value)}
                                  placeholder="0.00"
                                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono text-right bg-white disabled:bg-slate-100 disabled:text-slate-600"
                                />
                              </div>
                              <div className="px-2.5 py-1.5 bg-white border border-slate-200 rounded text-right">
                                <div className="text-[10px] text-slate-500">รวมค่าหิน</div>
                                <div className="font-mono tabular-nums font-semibold text-slate-900">
                                  {formatCurrency(stoneMetrics.stoneTotal)}
                                </div>
                              </div>
                            </div>
                          )}
                        </fieldset>

                        {/* Right Card: Site Weighbridge & Freight */}
                        <fieldset
                          disabled={editFreightLocked}
                          className="p-3 bg-amber-50/40 border border-amber-200/80 rounded-lg space-y-2.5 disabled:opacity-75"
                        >
                          <div className="flex items-center justify-between border-b border-amber-200/70 pb-1.5">
                            <span className="font-semibold text-amber-950">
                              ข. {isTonUnit ? 'ตั๋วชั่งหน้างาน' : 'ตรวจรับหน้างาน'} &amp; ค่าบรรทุก
                            </span>
                            <span className="font-mono tabular-nums text-[11px] font-semibold text-amber-950">
                              สุทธิ {formatNumber(stoneMetrics.netScale)} {effectiveStoneUnit}
                            </span>
                          </div>
                          {isTonUnit ? (
                            <div className="grid grid-cols-3 gap-2">
                              <div>
                                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                  เลขที่ตั๋วชั่ง
                                </label>
                                <input
                                  type="text"
                                  value={scaleTicketNo}
                                  onChange={(e) => setScaleTicketNo(e.target.value)}
                                  placeholder="WBT-..."
                                  className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                  นน.เข้า (ชั่ง)
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  value={inScale}
                                  onChange={(e) => setInScale(e.target.value)}
                                  placeholder="0.00"
                                  className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono text-right bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                  นน.ออก (ชั่ง)
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  value={outScale}
                                  onChange={(e) => setOutScale(e.target.value)}
                                  placeholder="0.00"
                                  className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono text-right bg-white"
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                  เลขที่ใบตรวจรับ / ตั๋วอ้างอิง
                                </label>
                                <input
                                  type="text"
                                  value={scaleTicketNo}
                                  onChange={(e) => setScaleTicketNo(e.target.value)}
                                  placeholder="WBT-... (ถ้ามี)"
                                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                  จำนวนรับจริงหน้างาน ({effectiveStoneUnit})
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={stoneDirectScaleQty}
                                  onChange={(e) => setStoneDirectScaleQty(e.target.value)}
                                  placeholder={
                                    stoneDirectBillQty
                                      ? `เว้นว่าง = ${stoneDirectBillQty}`
                                      : 'เว้นว่าง = ตามบิล'
                                  }
                                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono text-right bg-white"
                                />
                              </div>
                            </div>
                          )}
                          {showFinancials && (
                            <div className="grid grid-cols-2 gap-2 items-end">
                              <div>
                                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                  ค่าบรรทุก / {effectiveStoneUnit}
                                  {stoneTransportMode === 'HIRED' && (
                                    <span className="ml-1 text-[10px] font-normal text-slate-500">
                                      ({formatFreightWeightBasis(effectiveFreightWeightBasis)})
                                    </span>
                                  )}
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  disabled={
                                    stoneTransportMode === 'SELF_HAUL' ||
                                    effectiveFreightWeightBasis === 'INCLUDED_IN_MATERIAL' ||
                                    Boolean(resolvedFreightPrice)
                                  }
                                  value={
                                    stoneTransportMode === 'SELF_HAUL' ||
                                    effectiveFreightWeightBasis === 'INCLUDED_IN_MATERIAL'
                                      ? '0'
                                      : resolvedFreightPrice
                                      ? String(resolvedFreightPrice.ratePerTon)
                                      : freightRate
                                  }
                                  onChange={(e) => setFreightRate(e.target.value)}
                                  placeholder={stoneTransportMode === 'SELF_HAUL' ? 'ขนเอง' : '0.00'}
                                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono text-right bg-white disabled:bg-slate-100 disabled:text-slate-500"
                                />
                              </div>
                              <div className="px-2.5 py-1.5 bg-white border border-slate-200 rounded text-right">
                                <div className="text-[10px] text-slate-500">
                                  รวมค่าบรรทุก
                                  {stoneTransportMode === 'HIRED' &&
                                    effectiveFreightWeightBasis === 'SCALE' &&
                                    ' (ตามชั่ง)'}
                                  {stoneTransportMode === 'HIRED' &&
                                    effectiveFreightWeightBasis === 'DO_BILL' &&
                                    ' (ตาม DO)'}
                                </div>
                                <div className="font-mono tabular-nums font-semibold text-indigo-800">
                                  {stoneTransportMode === 'SELF_HAUL'
                                    ? 'ขนเอง'
                                    : effectiveFreightWeightBasis === 'INCLUDED_IN_MATERIAL'
                                    ? 'รวมในวัสดุ'
                                    : formatCurrency(stoneMetrics.freightTotal)}
                                </div>
                              </div>
                            </div>
                          )}
                        </fieldset>
                      </div>

                      {/* Weight Diff Summary Bar */}
                      <div
                        className={`px-3 py-2 rounded-lg border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                          stoneMetrics.weightDiffPct < -1
                            ? 'bg-rose-50 border-rose-200 text-rose-800'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          {stoneMetrics.weightDiffPct < -1 && (
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                          )}
                          <span>
                            {isTonUnit
                              ? 'ส่วนต่างน้ำหนัก (ชั่งจริง − บิล):'
                              : 'ส่วนต่างปริมาณ (รับจริง − บิล):'}{' '}
                            <strong className="font-mono tabular-nums">
                              {stoneMetrics.weightDiff > 0 ? '+' : ''}
                              {formatNumber(stoneMetrics.weightDiff)} {effectiveStoneUnit} (
                              {formatNumber(stoneMetrics.weightDiffPct)}%)
                            </strong>
                          </span>
                        </div>
                        {stoneMetrics.weightDiffPct < -1 && (
                          <span className="font-medium">
                            ขาดเกินเกณฑ์ 1% — แนะนำเลือกใช้ &quot;นน.ชั่งจริง&quot; ตอนวางบิลค่าบรรทุก
                          </span>
                        )}
                      </div>
                    </section>
                  )}

                  {/* STEP 3: Destination / Allocation & Job Tracking */}
                  <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded bg-blue-700 text-white text-[11px] font-mono font-semibold inline-flex items-center justify-center shrink-0">
                          3
                        </span>
                        <h4 className="font-semibold text-slate-900">
                          ปลายทางลงของ การตัดยอดผู้รับเหมา และงาน BOQ
                        </h4>
                        {editDeductLocked && (
                          <span className="text-[10px] font-medium text-violet-800 bg-violet-50 border border-violet-200 px-2 py-0.5 rounded">
                            ล็อกผู้รับเหมาแล้ว ({editingDo?.deductDocNo})
                          </span>
                        )}
                      </div>
                    </div>

                    <fieldset disabled={editDeductLocked} className="space-y-3 disabled:opacity-75">
                    {/* Allocation / Destination Radio Cards */}
                    {track === 'concrete' && (
                      <div className="space-y-1.5">
                        <label className="block font-medium text-slate-700">
                          การระบุผู้เบิก / ตัดยอด <span className="text-rose-600">*</span>
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <label
                            className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                              concreteAlloc === 'SINGLE'
                                ? 'bg-blue-50 border-blue-500 text-slate-900'
                                : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                            }`}
                          >
                            <input
                              type="radio"
                              name="concreteAlloc"
                              checked={concreteAlloc === 'SINGLE'}
                              onChange={() => setConcreteAlloc('SINGLE')}
                              className="mt-0.5"
                            />
                            <div>
                              <div className="font-semibold">มีผู้รับเหมา (หักค่างวด)</div>
                              <div className="text-[11px] text-slate-500">
                                คำนวณยอดหักตามเรทผู้รับเหมา ส่งคิวหน้าหักผู้รับเหมา
                              </div>
                            </div>
                          </label>
                          <label
                            className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                              concreteAlloc === 'CENTRAL_STORE'
                                ? 'bg-blue-50 border-blue-500 text-slate-900'
                                : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                            }`}
                          >
                            <input
                              type="radio"
                              name="concreteAlloc"
                              checked={concreteAlloc === 'CENTRAL_STORE'}
                              onChange={() => setConcreteAlloc('CENTRAL_STORE')}
                              className="mt-0.5"
                            />
                            <div>
                              <div className="font-semibold">เข้ากองกลางไซต์งาน</div>
                              <div className="text-[11px] text-slate-500">
                                ไม่หักช่าง · บังคับระบุช่วง กม. / จุดเท
                              </div>
                            </div>
                          </label>
                        </div>
                      </div>
                    )}

                    {track === 'general' && (
                      <div className="space-y-1.5">
                        <label className="block font-medium text-slate-700">
                          รูปแบบจัดสรรวัสดุ <span className="text-rose-600">*</span>
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {(
                            [
                              {
                                id: 'SINGLE',
                                title: 'หักผู้รับเหมาทั้งบิล',
                                desc: 'ระบุชื่อผู้รับเหมาตัดงวดตรงทั้งใบ',
                              },
                              {
                                id: 'CENTRAL_STORE',
                                title: 'เข้าสโตร์กลาง',
                                desc: 'เก็บเข้าคลังไซต์ยังไม่หักผู้รับเหมา',
                              },
                              {
                                id: 'MULTI',
                                title: 'แบ่งจ่ายหลายช่าง',
                                desc: 'เข้าคลังแล้วเบิกจ่ายแยกผู้รับเหมาภายหลัง',
                              },
                            ] as const
                          ).map((opt) => (
                            <label
                              key={opt.id}
                              className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                                generalAlloc === opt.id
                                  ? 'bg-blue-50 border-blue-500 text-slate-900'
                                  : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                              }`}
                            >
                              <input
                                type="radio"
                                name="generalAlloc"
                                checked={generalAlloc === opt.id}
                                onChange={() => setGeneralAlloc(opt.id)}
                                className="mt-0.5"
                              />
                              <div>
                                <div className="font-semibold">{opt.title}</div>
                                <div className="text-[11px] text-slate-500">{opt.desc}</div>
                              </div>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}

                    {track === 'stone' && (
                      <div className="space-y-1.5">
                        <label className="block font-medium text-slate-700">
                          ปลายทางลงของ <span className="text-rose-600">*</span>
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <label
                            className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                              stoneDest === 'PLANT_A'
                                ? 'bg-blue-50 border-blue-500 text-slate-900'
                                : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                            }`}
                          >
                            <input
                              type="radio"
                              name="stoneDest"
                              required
                              checked={stoneDest === 'PLANT_A'}
                              onChange={() => setStoneDest('PLANT_A')}
                              className="mt-0.5"
                            />
                            <div>
                              <div className="font-semibold">สะสมสต็อกไม่หักช่าง</div>
                              <div className="text-[11px] text-slate-500">
                                บังคับระบุจุดลงเพื่อรวมยอดสต็อก · ไม่หักเงินผู้รับเหมา
                              </div>
                            </div>
                          </label>
                          <label
                            className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                              stoneDest === 'CONTRACTOR'
                                ? 'bg-blue-50 border-blue-500 text-slate-900'
                                : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                            }`}
                          >
                            <input
                              type="radio"
                              name="stoneDest"
                              checked={stoneDest === 'CONTRACTOR'}
                              onChange={() => setStoneDest('CONTRACTOR')}
                              className="mt-0.5"
                            />
                            <div>
                              <div className="font-semibold">ลงงานผู้รับเหมา</div>
                              <div className="text-[11px] text-slate-500">
                                ระบุผู้รับเหมาเพื่อส่งคิวหักค่างวด (DED)
                              </div>
                            </div>
                          </label>
                        </div>
                      </div>
                    )}
                    </fieldset>

                    {/* Contractor / Location / Job / BOQ Fields */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      {(track === 'concrete' && concreteAlloc === 'SINGLE') ||
                      (track === 'general' && generalAlloc === 'SINGLE') ||
                      (track === 'stone' && stoneDest === 'CONTRACTOR') ? (
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">
                            ผู้รับเหมา <span className="text-rose-600">*</span>
                          </label>
                          <PartnerSelectControl
                            required
                            disabled={editDeductLocked}
                            value={contractor}
                            onChange={setContractor}
                            partners={partners}
                            partnerRole="CONTRACTOR"
                            extraSuggestions={contractorSuggestions}
                            role={role}
                            onQuickAddPartner={onQuickAddPartner}
                            placeholder="เลือกผู้รับเหมาจากทะเบียนเพื่อหักค่างวด"
                          />
                        </div>
                      ) : null}

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          ช่วง กม. / จุดเท / จุดลง{' '}
                          {((track === 'concrete' && concreteAlloc === 'CENTRAL_STORE') ||
                            (track === 'stone' && stoneDest === 'PLANT_A')) && (
                            <span className="text-rose-600">*</span>
                          )}
                        </label>
                        <input
                          type="text"
                          required={
                            (track === 'concrete' && concreteAlloc === 'CENTRAL_STORE') ||
                            (track === 'stone' && stoneDest === 'PLANT_A')
                          }
                          list={track === 'stone' ? 'doDropLocationSuggest' : undefined}
                          value={kmRange}
                          onChange={(e) => setKmRange(e.target.value)}
                          placeholder={
                            track === 'stone'
                              ? 'เช่น แพลนต์คอนกรีต A, ลานกอง กม.15'
                              : 'เช่น กม.14+500 หรือ โซน A'
                          }
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        />
                        {track === 'stone' && (
                          <datalist id="doDropLocationSuggest">
                            {Array.from(
                              new Set(
                                deliveryOrders
                                  .filter((d) => d.materialTrack === 'stone')
                                  .map((d) => d.kmRange.trim())
                                  .filter(Boolean)
                              )
                            ).map((loc) => (
                              <option key={loc} value={loc} />
                            ))}
                          </datalist>
                        )}
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          งาน (ชื่องานจ้าง)
                        </label>
                        <input
                          type="text"
                          list="doJobSuggest"
                          value={job}
                          onChange={(e) => setJob(e.target.value)}
                          placeholder="เช่น งานเทฐานรากและตอม่อ"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        />
                        <datalist id="doJobSuggest">
                          {Array.from(new Set(contractorPrices.map((p) => p.job))).map((j) => (
                            <option key={j} value={j} />
                          ))}
                        </datalist>
                      </div>

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          ประเภทงาน (BOQ)
                        </label>
                        <select
                          value={boqItemId}
                          onChange={(e) => setBoqItemId(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="">-- เลือกหมวดงาน BOQ --</option>
                          {boqItems.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.itemCode} · {b.description}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Concrete contractor rate lookup feedback right under job field */}
                    {track === 'concrete' && concreteAlloc === 'SINGLE' && showFinancials && (
                      <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-[11px] flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-slate-600">
                            ราคาหักค่าคอนกรีต(ผู้รับเหมา) (รวม VAT):{' '}
                            <strong className="font-mono tabular-nums text-slate-900">
                              {resolvedContractorPrice
                                ? `${formatCurrency(resolvedContractorPrice.rateInclVat)} / คิว`
                                : contractorPriceStatusMessage}
                            </strong>
                            {resolvedContractorPrice && (
                              <span className="text-slate-500 ml-1.5">
                                (มีผล {formatThaiDate(resolvedContractorPrice.effectiveDate)})
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            เกณฑ์: {job.trim() || 'ยังไม่ระบุงานจ้าง'} · {strength.trim() || '-'} · บิล{' '}
                            {formatThaiDate(deliveryDate)}
                          </div>
                        </div>
                        {resolvedContractorPrice && Number(concreteQty) > 0 && (
                          <span className="text-slate-600">
                            ยอดหักโดยประมาณ:{' '}
                            <strong className="font-mono tabular-nums text-blue-700">
                              {formatCurrency(
                                Number(concreteQty) * resolvedContractorPrice.rateInclVat
                              )}
                            </strong>
                          </span>
                        )}
                      </div>
                    )}
                  </section>

                  {/* STEP 4: Notes */}
                  <section className="bg-white border border-slate-200 rounded-lg p-4">
                    <label className="block font-medium text-slate-700 mb-1">
                      4. หมายเหตุเพิ่มเติม
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="เช่น เลขที่เที่ยวรถโม่ หรือหมายเหตุตรวจสอบหน้างาน"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                  </section>
                </div>

                {/* Right Column: Pinned Reference Document Image Pane */}
                <div className="lg:col-span-5 xl:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 bg-white p-4 flex flex-col min-h-[300px] lg:min-h-0 lg:h-full">
                  <ImagePreviewPane
                    dataUrl={attachmentDataUrl}
                    fileName={attachmentName}
                    onChange={(url, name) => {
                      setAttachmentDataUrl(url);
                      setAttachmentName(name);
                    }}
                  />
                </div>
              </div>

              {/* Sticky Footer with Live Totals & Actions */}
              <div className="px-5 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="text-xs text-slate-600 flex flex-wrap items-center gap-3">
                  {track === 'concrete' && (
                    <>
                      <span>
                        ปริมาณ{' '}
                        <strong className="font-mono tabular-nums text-slate-900">
                          {formatNumber(Number(concreteQty) || 0)}
                        </strong>{' '}
                        คิว
                      </span>
                      {showFinancials && (
                        <span>
                          มูลค่าบิล (ก่อน VAT){' '}
                          <strong className="font-mono tabular-nums text-blue-700">
                            {formatCurrency(
                              (Number(concreteQty) || 0) *
                                (resolvedConcretePrice
                                  ? resolvedConcretePrice.priceExclVat
                                  : Number(concreteManualPrice) || 0)
                            )}
                          </strong>
                        </span>
                      )}
                    </>
                  )}
                  {track === 'general' && (
                    <>
                      <span>
                        รายการสินค้า{' '}
                        <strong className="font-mono tabular-nums text-slate-900">
                          {generalLines.filter((l) => l.description.trim()).length}
                        </strong>{' '}
                        รายการ
                      </span>
                      {showFinancials && (
                        <span>
                          รวมทั้งบิล (ก่อน VAT){' '}
                          <strong className="font-mono tabular-nums text-blue-700">
                            {formatCurrency(
                              generalLines.reduce(
                                (sum, l) => sum + getLineTotalExclVat(l as DeliveryOrderLine),
                                0
                              )
                            )}
                          </strong>
                        </span>
                      )}
                    </>
                  )}
                  {track === 'stone' && (
                    <>
                      <span>
                        สุทธิบิล{' '}
                        <strong className="font-mono tabular-nums text-slate-900">
                          {formatNumber(stoneMetrics.netBill)}
                        </strong>{' '}
                        {effectiveStoneUnit}
                      </span>
                      <span>
                        ชั่งจริง{' '}
                        <strong className="font-mono tabular-nums text-slate-900">
                          {formatNumber(stoneMetrics.netScale)}
                        </strong>{' '}
                        {effectiveStoneUnit}
                      </span>
                      {showFinancials && (
                        <span>
                          ค่าหิน{' '}
                          <strong className="font-mono tabular-nums text-blue-700">
                            {formatCurrency(stoneMetrics.stoneTotal)}
                          </strong>
                          {stoneTransportMode === 'HIRED' && (
                            <>
                              {' · '}ค่าบรรทุก{' '}
                              <strong className="font-mono tabular-nums text-indigo-700">
                                {effectiveFreightWeightBasis === 'INCLUDED_IN_MATERIAL'
                                  ? 'รวมในวัสดุ (0.00)'
                                  : formatCurrency(stoneMetrics.freightTotal)}
                              </strong>
                            </>
                          )}
                        </span>
                      )}
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingDoId(null);
                      setShowCreateModal(false);
                    }}
                    className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
                  >
                    {editingDoId
                      ? 'บันทึกการแก้ไขบิล'
                      : track === 'concrete'
                      ? 'บันทึกบิลคอนกรีต'
                      : track === 'general'
                      ? 'บันทึกบิลวัสดุทั่วไป'
                      : 'บันทึกบิลหิน-ทราย & ตั๋วชั่ง'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <CsvImportModal
        open={showImportModal && (role === 'admin' || role === 'office')}
        onClose={() => setShowImportModal(false)}
        modes={doImportModes}
        initialModeId={activeTrack}
      />
    </div>
  );
};
