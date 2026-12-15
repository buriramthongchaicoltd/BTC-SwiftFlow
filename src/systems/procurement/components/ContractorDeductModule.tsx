import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  ContractorDeductionItem,
  ContractorDeductionDoc,
  DeliveryOrder,
  IpcPaymentDoc,
  MaterialIssueRecord,
  MaterialTrack,
  PartnerMasterEntry,
  Project,
  SubcontractAuthorizedPayee,
  SubcontractDeductionCategory,
  SubcontractEntry,
  UserRole,
} from '../types/procurement';
import {
  DEFAULT_PENDING_DEDUCT_PERIOD,
  formatCurrency,
  formatNumber,
  formatThaiDate,
  generateNextDocNo,
  getDoDeductTotal,
  getDoDeductVariance,
  getDoTotalQty,
  getMaterialIssueDeductVariance,
  getTodayIso,
  isStoneWeightShortAlert,
  round2,
} from '../utils/formatters';
import { PrintVoucherModal } from './PrintVoucherModal';
import { CompactDocAttachField, DocRefBadge } from '../contexts/DocAttachmentContext';
import {
  getDedDocStatusMeta,
  isDedDocDraft,
  isDedDocVerified,
  isDoEligibleForDeduct,
  isIssueEligibleForDeduct,
  resolveDeductMaterialTrack,
} from '../utils/deductUtils';
import { normalizeTaxIdDigits, resolveSubcontractAuthorizedPayees } from '../utils/ipcCalculations';
import { normalizePartnerKey } from '../utils/partnerUtils';

interface ContractorDeductModuleProps {
  project: Project;
  role?: UserRole;
  isReadOnly?: boolean;
  deliveryOrders: DeliveryOrder[];
  materialIssues: MaterialIssueRecord[];
  deductionDocs: ContractorDeductionDoc[];
  ipcDocs?: IpcPaymentDoc[];
  subcontracts?: SubcontractEntry[];
  partners?: PartnerMasterEntry[];
  onSaveDeductDoc: (
    doc: Omit<ContractorDeductionDoc, 'id' | 'createdAt' | 'version'> & { id?: string }
  ) => void;
  onVerifyDeductDoc?: (id: string) => void;
  onRequestDeductRevision?: (id: string, reason: string) => void;
  externalDocId?: string;
  externalDocSignal?: number;
}

const TRACK_SHORT_LABELS: Record<MaterialTrack, string> = {
  concrete: 'คอนกรีต',
  general: 'วัสดุทั่วไป',
  stone: 'หิน-ทราย',
  fuel: 'น้ำมันเชื้อเพลิง',
};

const TRACK_BADGE_CLASSES: Record<MaterialTrack, string> = {
  concrete: 'bg-sky-50 text-sky-800 border-sky-200',
  general: 'bg-amber-50 text-amber-800 border-amber-200',
  stone: 'bg-stone-100 text-stone-800 border-stone-300',
  fuel: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

export const ContractorDeductModule: React.FC<ContractorDeductModuleProps> = ({
  project,
  role = 'admin',
  isReadOnly = false,
  deliveryOrders,
  materialIssues,
  deductionDocs,
  ipcDocs = [],
  subcontracts = [],
  partners = [],
  onSaveDeductDoc,
  onVerifyDeductDoc,
  onRequestDeductRevision,
  externalDocId,
  externalDocSignal = 0,
}) => {
  const showFinancials = role !== 'site';
  const [selectedDocId, setSelectedDocId] = useState('');
  const [contractor, setContractor] = useState('');
  const [targetPayeeKey, setTargetPayeeKey] = useState('');
  const [deductPeriod, setDeductPeriod] = useState(DEFAULT_PENDING_DEDUCT_PERIOD);
  const [deductDate, setDeductDate] = useState(getTodayIso());
  const [agreedTotalInput, setAgreedTotalInput] = useState('');
  const [deductionItems, setDeductionItems] = useState<ContractorDeductionItem[]>([]);
  const [notes, setNotes] = useState('');
  const [attachmentDataUrl, setAttachmentDataUrl] = useState<string | undefined>();
  const [attachmentName, setAttachmentName] = useState<string | undefined>();
  const [selectedDoIds, setSelectedDoIds] = useState<Set<string>>(new Set());
  const [selectedIssueIds, setSelectedIssueIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [pickerTrackFilter, setPickerTrackFilter] = useState<'ALL' | MaterialTrack>('ALL');
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const [showPrint, setShowPrint] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'form'>('list');
  const [registerSearch, setRegisterSearch] = useState('');
  const [registerTrackFilter, setRegisterTrackFilter] = useState<'ALL' | MaterialTrack | 'mixed'>('ALL');
  const [registerStatusFilter, setRegisterStatusFilter] = useState<
    'ALL' | 'DRAFT_ANY' | 'REVISION_REQUIRED' | 'VERIFIED'
  >('ALL');
  const [revisionTargetDoc, setRevisionTargetDoc] = useState<ContractorDeductionDoc | null>(null);
  const [revisionReasonText, setRevisionReasonText] = useState('');
  const [printTargetDocId, setPrintTargetDocId] = useState<string | null>(null);

  const activeDoc = useMemo(
    () => deductionDocs.find((d) => d.id === selectedDocId),
    [deductionDocs, selectedDocId]
  );

  React.useEffect(() => {
    if (!activeDoc) return;
    setAttachmentDataUrl(activeDoc.attachmentDataUrl);
    setAttachmentName(activeDoc.attachmentName);
  }, [activeDoc?.id, activeDoc?.attachmentDataUrl, activeDoc?.attachmentName]);

  const nextDocNo = useMemo(() => {
    return generateNextDocNo(
      'DED',
      deductionDocs.map((d) => d.docNo)
    );
  }, [deductionDocs]);

  const currentDocNo = activeDoc ? activeDoc.docNo : nextDocNo;

  const draftIpcNosByDedId = useMemo(() => {
    const map = new Map<string, string[]>();
    ipcDocs.forEach((ipc) => {
      if (ipc.status !== 'DRAFT') return;
      ipc.pulledDeductions.forEach((p) => {
        const list = map.get(p.deductDocId) || [];
        if (!list.includes(ipc.docNo)) list.push(ipc.docNo);
        map.set(p.deductDocId, list);
      });
    });
    return map;
  }, [ipcDocs]);

  const docTrackSetMap = useMemo(() => {
    const doById = new Map<string, DeliveryOrder>();
    deliveryOrders.forEach((d) => doById.set(d.id, d));
    const map = new Map<string, Set<MaterialTrack>>();
    deductionDocs.forEach((doc) => {
      const set = new Set<MaterialTrack>();
      doc.deliveryOrderIds.forEach((id) => {
        const found = doById.get(id);
        if (found) set.add(found.materialTrack);
      });
      if ((doc.materialIssueIds || []).length > 0) {
        set.add('general');
      }
      if (set.size === 0 && doc.materialTrack !== 'mixed') {
        set.add(doc.materialTrack);
      }
      map.set(doc.id, set);
    });
    return map;
  }, [deductionDocs, deliveryOrders]);

  const statusCounts = useMemo(() => {
    return {
      all: deductionDocs.length,
      draft: deductionDocs.filter((d) => isDedDocDraft(d)).length,
      revision: deductionDocs.filter((d) => d.status === 'REVISION_REQUIRED').length,
      verified: deductionDocs.filter((d) => isDedDocVerified(d)).length,
    };
  }, [deductionDocs]);

  const filteredRegisterDocs = useMemo(() => {
    const q = registerSearch.trim().toLowerCase();
    return deductionDocs
      .filter((doc) => {
        if (registerStatusFilter === 'DRAFT_ANY' && !isDedDocDraft(doc)) return false;
        if (registerStatusFilter === 'REVISION_REQUIRED' && doc.status !== 'REVISION_REQUIRED') {
          return false;
        }
        if (registerStatusFilter === 'VERIFIED' && !isDedDocVerified(doc)) return false;
        if (registerTrackFilter !== 'ALL') {
          const tSet = docTrackSetMap.get(doc.id) || new Set<MaterialTrack>();
          if (registerTrackFilter === 'mixed') {
            if (!(tSet.size > 1 || doc.materialTrack === 'mixed')) return false;
          } else {
            const matchesTrack =
              tSet.has(registerTrackFilter) || doc.materialTrack === registerTrackFilter;
            if (!matchesTrack) return false;
          }
        }
        if (!q) return true;
        return (
          doc.docNo.toLowerCase().includes(q) ||
          doc.contractor.toLowerCase().includes(q) ||
          (doc.targetPayeeName || '').toLowerCase().includes(q) ||
          doc.deductPeriod.toLowerCase().includes(q) ||
          (doc.notes || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.docNo.localeCompare(a.docNo));
  }, [
    deductionDocs,
    registerStatusFilter,
    registerTrackFilter,
    docTrackSetMap,
    registerSearch,
  ]);

  const pendingContractorQueues = useMemo(() => {
    const map = new Map<
      string,
      {
        contractor: string;
        doCount: number;
        concreteCount: number;
        generalCount: number;
        stoneCount: number;
        issueCount: number;
        totalInclVat: number;
      }
    >();
    deliveryOrders.forEach((d) => {
      if (d.deductDocNo) return;
      if (d.allocationMode === 'CENTRAL_STORE' || d.allocationMode === 'MULTI') return;
      if (d.materialTrack === 'stone' && d.stoneInfo?.destination === 'PLANT_A') return;
      if (!d.contractor) return;
      const name = d.contractor.trim();
      const amt = getDoDeductTotal(d);
      const ex = map.get(name) || {
        contractor: name,
        doCount: 0,
        concreteCount: 0,
        generalCount: 0,
        stoneCount: 0,
        issueCount: 0,
        totalInclVat: 0,
      };
      ex.doCount += 1;
      if (d.materialTrack === 'concrete') ex.concreteCount += 1;
      else if (d.materialTrack === 'general') ex.generalCount += 1;
      else if (d.materialTrack === 'stone') ex.stoneCount += 1;
      ex.totalInclVat = round2(ex.totalInclVat + amt);
      map.set(name, ex);
    });

    materialIssues.forEach((iss) => {
      if (iss.deductDocNo || !iss.contractor) return;
      const name = iss.contractor.trim();
      const ex = map.get(name) || {
        contractor: name,
        doCount: 0,
        concreteCount: 0,
        generalCount: 0,
        stoneCount: 0,
        issueCount: 0,
        totalInclVat: 0,
      };
      ex.issueCount += 1;
      ex.totalInclVat = round2(ex.totalInclVat + iss.deductAmountInclVat);
      map.set(name, ex);
    });

    return Array.from(map.values()).sort(
      (a, b) => b.totalInclVat - a.totalInclVat || a.contractor.localeCompare(b.contractor, 'th')
    );
  }, [deliveryOrders, materialIssues]);

  const pendingByContractorMap = useMemo(() => {
    const map = new Map<string, (typeof pendingContractorQueues)[number]>();
    pendingContractorQueues.forEach((q) => map.set(q.contractor, q));
    return map;
  }, [pendingContractorQueues]);

  // Eligible contractors across all 3 material DO tracks + MULTI MaterialIssues
  const contractors = useMemo(() => {
    const names = new Set<string>();
    deliveryOrders
      .filter((d) => {
        if (d.allocationMode === 'CENTRAL_STORE' || d.allocationMode === 'MULTI') return false;
        if (d.materialTrack === 'stone' && d.stoneInfo?.destination === 'PLANT_A') return false;
        return Boolean(d.contractor);
      })
      .forEach((d) => names.add(d.contractor.trim()));

    materialIssues.forEach((iss) => {
      if (iss.contractor) names.add(iss.contractor.trim());
    });
    subcontracts
      .filter((contract) => contract.projectId === project.id && contract.contractor.trim())
      .forEach((contract) => names.add(contract.contractor.trim()));

    return Array.from(names).sort((a, b) => {
      const pa = pendingByContractorMap.has(a);
      const pb = pendingByContractorMap.has(b);
      if (pa !== pb) return pa ? -1 : 1;
      return a.localeCompare(b, 'th');
    });
  }, [deliveryOrders, materialIssues, subcontracts, project.id, pendingByContractorMap]);

  const contractorAuthorizedPayees = useMemo(() => {
    if (!contractor.trim()) return [];
    const seen = new Set<string>();
    const list: SubcontractAuthorizedPayee[] = [];
    subcontracts
      .filter((s) => normalizePartnerKey(s.contractor) === normalizePartnerKey(contractor))
      .forEach((s) => {
        resolveSubcontractAuthorizedPayees(s, partners).forEach((ap) => {
          const k = `${normalizePartnerKey(ap.payeeName)}::${normalizeTaxIdDigits(ap.payeeTaxId)}`;
          if (seen.has(k)) return;
          seen.add(k);
          list.push(ap);
        });
      });
    return list;
  }, [contractor, subcontracts, partners]);

  const resolvedTargetPayee = useMemo(() => {
    if (!targetPayeeKey) return null;
    const found = contractorAuthorizedPayees.find(
      (ap) =>
        `${normalizePartnerKey(ap.payeeName)}::${normalizeTaxIdDigits(ap.payeeTaxId)}` ===
        targetPayeeKey
    );
    if (found) return found;
    if (
      activeDoc?.targetPayeeName &&
      `${normalizePartnerKey(activeDoc.targetPayeeName)}::${normalizeTaxIdDigits(
        activeDoc.targetPayeeTaxId
      )}` === targetPayeeKey
    ) {
      return {
        id: 'legacy-ded-target',
        payeeName: activeDoc.targetPayeeName,
        payeeTaxId: activeDoc.targetPayeeTaxId || '',
        isActive: true,
      };
    }
    return null;
  }, [targetPayeeKey, contractorAuthorizedPayees, activeDoc]);

  const availableDos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deliveryOrders.filter((d) => {
      if (!isDoEligibleForDeduct(d, contractor ? contractor : undefined)) return false;
      if (pickerTrackFilter !== 'ALL' && d.materialTrack !== pickerTrackFilter) return false;
      const belongsToCurrent = activeDoc && activeDoc.deliveryOrderIds.includes(d.id);
      if (d.deductDocNo && !belongsToCurrent) return false;
      if (!q) return true;
      return (
        d.receiptNo.toLowerCase().includes(q) ||
        d.job.toLowerCase().includes(q) ||
        d.contractor.toLowerCase().includes(q) ||
        TRACK_SHORT_LABELS[d.materialTrack].toLowerCase().includes(q) ||
        d.lines.some((l) => l.description.toLowerCase().includes(q))
      );
    });
  }, [deliveryOrders, contractor, pickerTrackFilter, activeDoc, search]);

  const availableIssues = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materialIssues.filter((iss) => {
      if (!isIssueEligibleForDeduct(iss, contractor ? contractor : undefined)) return false;
      const belongsToCurrent =
        activeDoc && (activeDoc.materialIssueIds || []).includes(iss.id);
      if (iss.deductDocNo && !belongsToCurrent) return false;
      if (!q) return true;
      return (
        iss.itemDescription.toLowerCase().includes(q) ||
        iss.contractor.toLowerCase().includes(q) ||
        iss.job.toLowerCase().includes(q)
      );
    });
  }, [materialIssues, contractor, activeDoc, search]);

  const calculatedTotal = useMemo(() => {
    const doSum = deliveryOrders
      .filter((d) => selectedDoIds.has(d.id))
      .reduce((sum, d) => sum + getDoDeductTotal(d), 0);
    const issueSum = materialIssues
      .filter((iss) => selectedIssueIds.has(iss.id))
      .reduce((sum, iss) => sum + iss.deductAmountInclVat, 0);
    return round2(doSum + issueSum);
  }, [deliveryOrders, materialIssues, selectedDoIds, selectedIssueIds]);

  const agreedTotalNum = agreedTotalInput ? Number(agreedTotalInput) : calculatedTotal;
  const diffAmount = round2(agreedTotalNum - calculatedTotal);
  const additionalDeductionTotal = round2(
    deductionItems.reduce((sum, item) => sum + Math.max(0, Number(item.amount || 0)), 0)
  );

  const selectedStoneShortAlerts = useMemo(
    () =>
      deliveryOrders.filter(
        (d) => selectedDoIds.has(d.id) && isStoneWeightShortAlert(d)
      ),
    [deliveryOrders, selectedDoIds]
  );

  const allDeductVarianceAlerts = useMemo(() => {
    const alerts: Array<{
      dedDocNo: string;
      itemLabel: string;
      trackLabel: string;
      status: 'SHORT' | 'OVER';
      diffAmount: number;
      deductedTotal: number;
      expectedTotal: number;
    }> = [];
    deliveryOrders
      .filter((d) => Boolean(d.deductDocNo))
      .forEach((d) => {
        const v = getDoDeductVariance(d);
        if (v.hasVariance && v.status !== 'MATCH') {
          alerts.push({
            dedDocNo: d.deductDocNo,
            itemLabel: d.receiptNo,
            trackLabel: TRACK_SHORT_LABELS[d.materialTrack],
            status: v.status,
            diffAmount: v.diffAmount,
            deductedTotal: v.deductedTotal,
            expectedTotal: v.expectedTotal,
          });
        }
      });
    materialIssues
      .filter((iss) => Boolean(iss.deductDocNo))
      .forEach((iss) => {
        const v = getMaterialIssueDeductVariance(iss);
        if (v.hasVariance && v.status !== 'MATCH') {
          alerts.push({
            dedDocNo: iss.deductDocNo,
            itemLabel: iss.itemDescription,
            trackLabel: 'เบิกคลัง',
            status: v.status,
            diffAmount: v.diffAmount,
            deductedTotal: v.deductedTotal,
            expectedTotal: v.expectedTotal,
          });
        }
      });
    return alerts;
  }, [deliveryOrders, materialIssues]);

  const handleSelectExisting = (id: string) => {
    setFeedback(null);
    setSelectedDocId(id);
    setPickerTrackFilter('ALL');
    if (!id) {
      setContractor('');
      setTargetPayeeKey('');
      setDeductPeriod(DEFAULT_PENDING_DEDUCT_PERIOD);
      setDeductDate(getTodayIso());
      setAgreedTotalInput('');
      setDeductionItems([]);
      setNotes('');
      setAttachmentDataUrl(undefined);
      setAttachmentName(undefined);
      setSelectedDoIds(new Set());
      setSelectedIssueIds(new Set());
      return;
    }
    const doc = deductionDocs.find((d) => d.id === id);
    if (!doc) return;
    setContractor(doc.contractor);
    setTargetPayeeKey(
      doc.targetPayeeName
        ? `${normalizePartnerKey(doc.targetPayeeName)}::${normalizeTaxIdDigits(
            doc.targetPayeeTaxId
          )}`
        : ''
    );
    setDeductPeriod(doc.deductPeriod);
    setDeductDate(doc.deductDate);
    setAgreedTotalInput(String(doc.agreedTotal));
    setDeductionItems(doc.deductionItems || []);
    setNotes(doc.notes);
    setAttachmentDataUrl(doc.attachmentDataUrl);
    setAttachmentName(doc.attachmentName);
    setSelectedDoIds(new Set(doc.deliveryOrderIds));
    setSelectedIssueIds(new Set(doc.materialIssueIds || []));
  };

  const handleSelectContractor = (nextContractor: string, forceNew = false) => {
    setFeedback(null);
    setContractor(nextContractor);
    setTargetPayeeKey('');
    setPickerTrackFilter('ALL');
    if (!nextContractor) {
      setDeductionItems([]);
      setSelectedDoIds(new Set());
      setSelectedIssueIds(new Set());
      return;
    }
    if (activeDoc && !forceNew) {
      setSelectedDoIds(new Set());
      setSelectedIssueIds(new Set());
      return;
    }

    const pendingDos = deliveryOrders.filter(
      (d) => !d.deductDocNo && isDoEligibleForDeduct(d, nextContractor)
    );
    const pendingIssues = materialIssues.filter(
      (iss) => !iss.deductDocNo && normalizePartnerKey(iss.contractor) === normalizePartnerKey(nextContractor)
    );

    setSelectedDoIds(new Set(pendingDos.map((d) => d.id)));
    setSelectedIssueIds(new Set(pendingIssues.map((i) => i.id)));
    setDeductionItems([]);
    setDeductPeriod(DEFAULT_PENDING_DEDUCT_PERIOD);
    setAgreedTotalInput('');
  };

  const handleOpenCreateForm = () => {
    handleSelectExisting('');
    setViewMode('form');
  };

  const handleOpenContractorFromQueue = (nextContractor: string) => {
    handleSelectExisting('');
    handleSelectContractor(nextContractor, true);
    setViewMode('form');
  };

  const handleOpenExistingForm = (docId: string) => {
    handleSelectExisting(docId);
    setViewMode('form');
  };

  const handleBackToList = () => {
    handleSelectExisting('');
    setViewMode('list');
  };

  React.useEffect(() => {
    if (!externalDocId || externalDocSignal <= 0) return;
    handleSelectExisting(externalDocId);
    setViewMode('form');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDocId, externalDocSignal]);

  const contractorContractRules = useMemo(() => {
    if (!contractor.trim()) return [];
    const seen = new Set<string>();
    return subcontracts
      .filter(
        (s) =>
          s.projectId === project.id &&
          normalizePartnerKey(s.contractor) === normalizePartnerKey(contractor)
      )
      .flatMap((s) =>
        (s.deductionRules || []).map((rule) => ({
          ...rule,
          contractNo: s.contractNo,
        }))
      )
      .filter((rule) => {
        const key = `${rule.category}::${rule.description.trim().toLowerCase()}`;
        if (!rule.description.trim() || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }, [contractor, subcontracts, project.id]);

  const isSettledInIpc = Boolean(activeDoc?.settledByIpcNo);
  const isVerifiedDoc = Boolean(activeDoc && isDedDocVerified(activeDoc));
  const formLocked = isReadOnly || isSettledInIpc || isVerifiedDoc;

  const saveDeductDocWithStatus = (targetStatus: 'DRAFT' | 'DRAFT_SITE' | 'VERIFIED') => {
    setFeedback(null);
    if (isSettledInIpc) {
      setFeedback({
        text: `เอกสารนี้ถูกหักปิดยอดในใบเบิกงวด ${activeDoc?.settledByIpcNo} แล้ว ไม่สามารถแก้ไขยอดหรือรายการได้`,
        ok: false,
      });
      return;
    }
    if (isVerifiedDoc) {
      setFeedback({
        text: 'ใบหักนี้ผ่านการยืนยันยอดแล้ว ไม่สามารถแก้ไขรายการหรือยอดหักได้',
        ok: false,
      });
      return;
    }
    if (!contractor.trim() || !deductPeriod.trim()) {
      setFeedback({ text: 'กรุณาเลือกผู้รับเหมาและงวดงานที่หักเงิน', ok: false });
      return;
    }
    const incompleteDeductionItem = deductionItems.some(
      (item) =>
        !item.description.trim() ||
        !Number.isFinite(item.amount) ||
        item.amount <= 0
    );
    if (incompleteDeductionItem) {
      setFeedback({
        text: 'กรุณากรอกชื่อรายการและยอดหักมากกว่า 0 บาทในทุกรายการ หรือ ลบแถวที่ยังไม่ใช้',
        ok: false,
      });
      return;
    }
    if (selectedDoIds.size === 0 && selectedIssueIds.size === 0 && deductionItems.length === 0) {
      setFeedback({
        text: 'กรุณาเลือกเอกสารวัสดุ หรือเพิ่มรายการหักผู้รับเหมาอย่างน้อย 1 รายการ',
        ok: false,
      });
      return;
    }

    const resolvedTrack = resolveDeductMaterialTrack(
      deliveryOrders.filter((d) => selectedDoIds.has(d.id)),
      materialIssues.filter((iss) => selectedIssueIds.has(iss.id))
    );

    const sameSelectionAsActive =
      Boolean(activeDoc) &&
      activeDoc!.deliveryOrderIds.length === selectedDoIds.size &&
      activeDoc!.deliveryOrderIds.every((id) => selectedDoIds.has(id)) &&
      (activeDoc!.materialIssueIds || []).length === selectedIssueIds.size &&
      (activeDoc!.materialIssueIds || []).every((id) => selectedIssueIds.has(id));

    const finalAgreedTotal = !showFinancials
      ? sameSelectionAsActive && activeDoc
        ? activeDoc.agreedTotal
        : calculatedTotal
      : agreedTotalNum;
    const finalDiffAmount = round2(finalAgreedTotal - calculatedTotal);
    const resolvedStatus = role === 'site' ? 'DRAFT_SITE' : targetStatus;

    onSaveDeductDoc({
      id: activeDoc?.id,
      projectId: project.id,
      docNo: currentDocNo,
      materialTrack: resolvedTrack,
      contractor: contractor.trim(),
      targetPayeeName: resolvedTargetPayee?.payeeName?.trim() || undefined,
      targetPayeeTaxId: normalizeTaxIdDigits(resolvedTargetPayee?.payeeTaxId) || undefined,
      deductPeriod: deductPeriod.trim(),
      deductDate,
      agreedTotal: finalAgreedTotal,
      calculatedTotal,
      diffAmount: finalDiffAmount,
      deductionItems: deductionItems.map((item) => ({
        ...item,
        description: item.description.trim(),
        contractClause: item.contractClause?.trim() || undefined,
        amount: round2(Math.max(0, Number(item.amount || 0))),
      })),
      deliveryOrderIds: Array.from(selectedDoIds),
      materialIssueIds: Array.from(selectedIssueIds),
      status: resolvedStatus,
      createdByRole: activeDoc?.createdByRole || role,
      attachmentDataUrl,
      attachmentName,
      notes: notes.trim(),
    });
    const savedDocNo = currentDocNo;
    handleSelectExisting('');
    setViewMode('list');
    setFeedback({
      text:
        resolvedStatus === 'DRAFT_SITE'
          ? `บันทึกร่างใบหักผู้รับเหมา ${savedDocNo} ส่งฝ่าย Office ตรวจสอบยอดแล้ว`
          : resolvedStatus === 'DRAFT'
          ? `บันทึกแบบร่างใบหักผู้รับเหมา ${savedDocNo} แล้ว (ยังแก้ไขต่อได้จนกว่าจะยืนยันยอด)`
          : `บันทึกและยืนยันยอดใบหักผู้รับเหมา ${savedDocNo} แล้ว (ล็อกแก้ไข · พร้อมดึงหักใน IPC)`,
      ok: true,
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveDeductDocWithStatus(role === 'site' ? 'DRAFT_SITE' : 'DRAFT');
  };

  const modalDeductDoc = printTargetDocId
    ? deductionDocs.find((d) => d.id === printTargetDocId) || null
    : activeDoc || null;

  return (
    <div className="space-y-4">
      {viewMode === 'list' ? (
        <>
          {/* Table-First Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'ALL', label: 'ทุกหมวด (รวมในใบเดียว)' },
                    { id: 'concrete', label: 'มีคอนกรีต' },
                    { id: 'general', label: 'มีวัสดุทั่วไป' },
                    { id: 'stone', label: 'มีหิน-ทราย' },
                    { id: 'mixed', label: 'รวมหลายหมวด' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRegisterTrackFilter(tab.id)}
                    className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                      registerTrackFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'ALL', label: `ทุกสถานะ (${statusCounts.all})` },
                    { id: 'DRAFT_ANY', label: `แบบร่าง (${statusCounts.draft})` },
                    { id: 'REVISION_REQUIRED', label: `แจ้งแก้ไข (${statusCounts.revision})` },
                    { id: 'VERIFIED', label: `ยืนยันยอดแล้ว (${statusCounts.verified})` },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setRegisterStatusFilter(st.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                      registerStatusFilter === st.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : st.id === 'DRAFT_ANY' && statusCounts.draft > 0
                        ? 'text-amber-800 hover:bg-amber-50'
                        : st.id === 'REVISION_REQUIRED' && statusCounts.revision > 0
                        ? 'text-rose-700 hover:bg-rose-50'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={registerSearch}
                  onChange={(e) => setRegisterSearch(e.target.value)}
                  placeholder="ค้นหาเลขใบหักผู้รับเหมา (DED), ผู้รับเหมา หรืองวดงาน..."
                  className="w-full h-8.5 pl-8 pr-3 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {!isReadOnly && (
              <button
                type="button"
                onClick={handleOpenCreateForm}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {role === 'site' ? 'สร้างร่างใบหักส่ง Office' : 'สร้างใบหักผู้รับเหมาใหม่'}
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

          {showFinancials && allDeductVarianceAlerts.length > 0 && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-950 space-y-1">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                <span>
                  พบรายการที่ราคาซื้อใน VR/FRT เปลี่ยนหลังออกใบ DED ({allDeductVarianceAlerts.length}{' '}
                  รายการ) — ยอดในใบ DED เดิมไม่ถูกแก้ไขอัตโนมัติ กรุณาทำคืนหรือหักเพิ่ม:
                </span>
              </div>
              <ul className="pl-6 list-disc space-y-0.5 text-[11px]">
                {allDeductVarianceAlerts.map((a, idx) => (
                  <li key={`${a.dedDocNo}-${a.itemLabel}-${idx}`}>
                    <strong className="font-mono">{a.dedDocNo}</strong> ({a.trackLabel}) · {a.itemLabel}: หักไว้{' '}
                    {formatCurrency(a.deductedTotal)} | ราคาซื้อใหม่ควรเป็น{' '}
                    {formatCurrency(a.expectedTotal)} →{' '}
                    <strong className={a.status === 'SHORT' ? 'text-rose-700' : 'text-amber-700'}>
                      {a.status === 'SHORT'
                        ? `หักขาด +${formatCurrency(a.diffAmount)} บาท (ควรหักเพิ่ม)`
                        : `หักเกิน -${formatCurrency(Math.abs(a.diffAmount))} บาท (ควรทำคืน)`}
                    </strong>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* 1-Click Pending Contractor Queue Strip */}
          {!isReadOnly && pendingContractorQueues.length > 0 && (
            <div className="bg-violet-50/70 border border-violet-200 rounded-xl p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-violet-950">
                  คิวรอหักผู้รับเหมาที่ระบบรวบรวมข้ามทุกหมวดไว้แล้ว ({pendingContractorQueues.length} ราย) — คลิกชื่อเพื่อดึงทุกหมวดรวมในใบเดียว
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {pendingContractorQueues.map((q) => {
                  const parts: string[] = [];
                  if (q.concreteCount > 0) parts.push(`${q.concreteCount} คอนกรีต`);
                  if (q.generalCount > 0) parts.push(`${q.generalCount} วัสดุ`);
                  if (q.stoneCount > 0) parts.push(`${q.stoneCount} หิน-ทราย`);
                  if (q.issueCount > 0) parts.push(`${q.issueCount} เบิกคลัง`);
                  return (
                    <button
                      key={q.contractor}
                      type="button"
                      onClick={() => handleOpenContractorFromQueue(q.contractor)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] bg-white hover:bg-violet-100/70 text-slate-800 border-violet-200 transition-colors"
                    >
                      <span className="font-medium">{q.contractor}</span>
                      <span className="font-mono text-slate-500">
                        {parts.join(' + ')}
                        {showFinancials ? ` · ${formatCurrency(q.totalInclVat)}` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Primary Saved DED Register Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-slate-900">
                  รายการใบหักผู้รับเหมา (DED) ที่บันทึกไว้แล้ว ({filteredRegisterDocs.length} ชุด)
                </h3>
                <p className="text-[11px] text-slate-500">
                  รวมหักคอนกรีต + วัสดุทั่วไป + หิน-ทราย + เบิกคลัง ของผู้รับเหมาแต่ละรายได้ในใบเดียว · คลิกแถวเพื่อเปิดดูหรือกดพิมพ์ A4
                </p>
              </div>
            </div>
            {filteredRegisterDocs.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700">
                  {deductionDocs.length === 0
                    ? 'ยังไม่มีเอกสารหักผู้รับเหมาที่บันทึกไว้'
                    : 'ไม่พบเอกสารหักผู้รับเหมาตามตัวกรองหรือคำค้นหา'}
                </p>
                {!isReadOnly && deductionDocs.length === 0 && (
                  <p className="text-xs text-slate-500">
                    คลิกชื่อผู้รับเหมาในแถบคิวรอหักด้านบน หรือกดปุ่ม <strong>+ สร้างใบหักผู้รับเหมาใหม่</strong>
                  </p>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-3.5 py-2.5 font-semibold">เลขที่ DED</th>
                      <th className="px-3.5 py-2.5 font-semibold">ผู้รับเหมา</th>
                      <th className="px-3.5 py-2.5 font-semibold">หมวดวัสดุในใบหัก</th>
                      <th className="px-3.5 py-2.5 font-semibold">งวดงาน</th>
                      <th className="px-3.5 py-2.5 font-semibold">วันที่หัก</th>
                      <th className="px-3.5 py-2.5 font-semibold text-center">รายการอ้างอิง</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">ยอดหัก (บาท)</th>
                      <th className="px-3.5 py-2.5 font-semibold">สถานะ</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredRegisterDocs.map((doc) => {
                      const issueCount = (doc.materialIssueIds || []).length;
                      const additionalTotal = (doc.deductionItems || []).reduce(
                        (sum, item) => sum + Number(item.amount || 0),
                        0
                      );
                      const tSet = docTrackSetMap.get(doc.id) || new Set<MaterialTrack>();
                      const trackSummary =
                        tSet.size > 1
                          ? Array.from(tSet)
                              .map((t) => TRACK_SHORT_LABELS[t])
                              .join(' + ')
                          : tSet.size === 1
                          ? TRACK_SHORT_LABELS[Array.from(tSet)[0]]
                          : doc.materialTrack === 'mixed'
                          ? 'รวมหลายหมวด'
                          : TRACK_SHORT_LABELS[doc.materialTrack];
                      let netDiff = 0;
                      let varCount = 0;
                      doc.deliveryOrderIds.forEach((id) => {
                        const item = deliveryOrders.find((x) => x.id === id);
                        if (!item) return;
                        const v = getDoDeductVariance(item);
                        if (v.hasVariance) {
                          netDiff = round2(netDiff + v.diffAmount);
                          varCount += 1;
                        }
                      });
                      (doc.materialIssueIds || []).forEach((id) => {
                        const iss = materialIssues.find((x) => x.id === id);
                        if (!iss) return;
                        const v = getMaterialIssueDeductVariance(iss);
                        if (v.hasVariance) {
                          netDiff = round2(netDiff + v.diffAmount);
                          varCount += 1;
                        }
                      });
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
                            <DocRefBadge kind="deduct" docNo={doc.docNo} docId={doc.id} />
                          </td>
                          <td className="px-3.5 py-2.5 font-medium text-slate-900">
                            <div>{doc.contractor}</div>
                            {doc.targetPayeeName && (
                              <div className="mt-0.5 inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[10px] font-medium text-indigo-800">
                                เฉพาะ: {doc.targetPayeeName}
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-700 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium border ${
                                tSet.size > 1 || doc.materialTrack === 'mixed'
                                  ? 'bg-violet-50 text-violet-800 border-violet-200'
                                  : 'bg-slate-50 text-slate-700 border-slate-200'
                              }`}
                            >
                              {trackSummary}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-600">{doc.deductPeriod}</td>
                          <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                            {formatThaiDate(doc.deductDate)}
                          </td>
                          <td className="px-3.5 py-2.5 text-center font-mono">
                            {doc.deliveryOrderIds.length} บิล
                            {issueCount > 0 ? ` + ${issueCount} คลัง` : ''}
                            {(doc.deductionItems || []).length > 0
                              ? ` + ${doc.deductionItems?.length} รายการ 2.1`
                              : ''}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            {showFinancials ? (
                              <>
                                <div className="font-semibold text-slate-900">
                                  รวม {formatCurrency(doc.agreedTotal + additionalTotal)}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  วัสดุ 2.2: {formatCurrency(doc.agreedTotal)}
                                </div>
                                {additionalTotal > 0 && (
                                  <div className="text-[10px] text-rose-700">
                                    รายการ 2.1: {formatCurrency(additionalTotal)}
                                  </div>
                                )}
                                {varCount > 0 && (
                                  <div
                                    className={`text-[10px] font-sans font-semibold ${
                                      netDiff > 0 ? 'text-rose-700' : 'text-amber-700'
                                    }`}
                                  >
                                    {netDiff > 0
                                      ? `หักขาด +${formatCurrency(netDiff)}`
                                      : `หักเกิน -${formatCurrency(Math.abs(netDiff))}`}
                                  </div>
                                )}
                              </>
                            ) : (
                              <span className="text-slate-400 font-sans">สงวนสิทธิ์</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            {(() => {
                              const stMeta = getDedDocStatusMeta(doc.status);
                              return (
                                <div className="space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span
                                      className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium border ${stMeta.cls}`}
                                    >
                                      {stMeta.label}
                                    </span>
                                    {doc.settledByIpcNo ? (
                                      <span
                                        title={
                                          doc.settledAt
                                            ? `ปิดยอดในใบเบิกงวดเมื่อ ${formatThaiDate(doc.settledAt)}`
                                            : undefined
                                        }
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200"
                                      >
                                        ตัดใน {doc.settledByIpcNo}
                                      </span>
                                    ) : (draftIpcNosByDedId.get(doc.id) || []).length > 0 ? (
                                      <span
                                        title="ถูกดึงเข้าแบบร่างใบเบิกงวดแล้ว (จะอัปเดตงวดงานจริงเมื่ออนุมัติ IPC)"
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-amber-50 text-amber-800 border border-amber-200"
                                      >
                                        ร่าง {(draftIpcNosByDedId.get(doc.id) || []).join(', ')}
                                      </span>
                                    ) : null}
                                  </div>
                                  {doc.status === 'REVISION_REQUIRED' && doc.revisionNote && (
                                    <div className="text-[10px] text-rose-700 font-medium max-w-[200px] whitespace-normal leading-tight">
                                      แก้ไข: {doc.revisionNote}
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
                              {showFinancials &&
                                !isReadOnly &&
                                !doc.settledByIpcNo &&
                                !isDedDocVerified(doc) && (
                                  <>
                                    {onVerifyDeductDoc && (
                                      <button
                                        type="button"
                                        onClick={() => onVerifyDeductDoc(doc.id)}
                                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded"
                                      >
                                        <ShieldCheck className="w-3 h-3" />
                                        <span>ยืนยันยอด</span>
                                      </button>
                                    )}
                                    {doc.status === 'DRAFT_SITE' && onRequestDeductRevision && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRevisionTargetDoc(doc);
                                          setRevisionReasonText(doc.revisionNote || '');
                                        }}
                                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded"
                                      >
                                        <RotateCcw className="w-3 h-3" />
                                        <span>ส่งแก้</span>
                                      </button>
                                    )}
                                  </>
                                )}
                              {showFinancials && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPrintTargetDocId(doc.id);
                                    setShowPrint(true);
                                  }}
                                  title="พิมพ์ใบหักค่าวัสดุ (A4)"
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded"
                                >
                                  <Printer className="w-3 h-3" />
                                  <span>พิมพ์</span>
                                </button>
                              )}
                              {!isReadOnly && !doc.settledByIpcNo && !isDedDocVerified(doc) ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenExistingForm(doc.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>แก้ไข</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleOpenExistingForm(doc.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded"
                                >
                                  <Lock className="w-3 h-3 text-slate-500" />
                                  <span>ดูข้อมูล</span>
                                </button>
                              )}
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

              <div className="px-3 py-1.5 text-xs font-semibold text-violet-900 bg-violet-50 border border-violet-200 rounded-lg whitespace-nowrap">
                หักผู้รับเหมา (DED) · รวมทุกหมวดในใบเดียว
              </div>

              <select
                aria-label="เลือกเอกสารหักเงินเดิม"
                value={selectedDocId}
                onChange={(e) => handleSelectExisting(e.target.value)}
                className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-800 max-w-xs"
              >
                <option value="">
                  + สร้างเอกสารตัดหักค่างวดใหม่ ({deductionDocs.length} ชุดเดิม)
                </option>
                {deductionDocs.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.docNo} · {doc.contractor} ({doc.deductPeriod})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {showFinancials &&
                activeDoc &&
                !isReadOnly &&
                !isSettledInIpc &&
                !isVerifiedDoc && (
                  <>
                    {onRequestDeductRevision && activeDoc.status === 'DRAFT_SITE' && (
                      <button
                        type="button"
                        onClick={() => {
                          setRevisionTargetDoc(activeDoc);
                          setRevisionReasonText(activeDoc.revisionNote || '');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>ส่งกลับหน้างานแก้ไข</span>
                      </button>
                    )}
                    {onVerifyDeductDoc && (
                      <button
                        type="button"
                        onClick={() => saveDeductDocWithStatus('VERIFIED')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>ยืนยันยอดหัก (พร้อมเข้า IPC)</span>
                      </button>
                    )}
                  </>
                )}

              {showFinancials && (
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
                  <span>พิมพ์ใบหักค่าวัสดุ (A4)</span>
                </button>
              )}
            </div>
          </div>

          {activeDoc?.status === 'REVISION_REQUIRED' && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-950 flex items-start gap-2">
              <RotateCcw className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">
                  เอกสารนี้ถูกส่งกลับให้หน้างานแก้ไข
                  {activeDoc.revisionNote ? `: ${activeDoc.revisionNote}` : ''}
                </div>
                <div className="text-[11px] text-rose-800 mt-0.5">
                  กรุณาปรับปรุงรายการ DO / เบิกคลัง หรือหมายเหตุแล้วกดส่งร่างให้ฝ่าย Office ตรวจสอบอีกครั้ง
                </div>
              </div>
            </div>
          )}

          {activeDoc?.status === 'DRAFT' && (
            <div className="p-3 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-800 flex items-center gap-2">
              <Pencil className="w-4 h-4 text-slate-600 shrink-0" />
              <span>
                <strong>แบบร่างใบหักผู้รับเหมา</strong> — สามารถแก้ไขรายการวัสดุ (2.2) และรายการหักตามสัญญา/ข้อตกลง (2.1) แล้วกด <strong>บันทึกแบบร่าง</strong> หรือกด <strong>ยืนยันยอดหัก (พร้อมเข้า IPC)</strong> เพื่อล็อกยอด
              </span>
            </div>
          )}

          {activeDoc?.status === 'DRAFT_SITE' && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                {role === 'site'
                  ? 'ร่างใบหักจากหน้างาน (รอ Office ตรวจยอด) — ยังไม่สามารถดึงไปหักในใบเบิกงวด IPC จนกว่า Office จะยืนยันยอด และยังแก้ไขรายการได้จนกว่าจะถูกยืนยัน'
                  : 'เอกสารนี้หน้างานส่งเป็นแบบร่างมาให้ตรวจสอบ — สามารถแก้ไขรายการหรือกด "บันทึกแบบร่าง" ไว้ก่อน และเมื่อถูกต้องแล้วกด "ยืนยันยอดหัก (พร้อมเข้า IPC)" เพื่อล็อกยอด'}
              </span>
            </div>
          )}

          {isVerifiedDoc && !isSettledInIpc && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-950 flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                <strong>ใบหักนี้ผ่านการยืนยันยอดแล้ว</strong>
                {activeDoc?.verifiedAt ? ` (เมื่อ ${formatThaiDate(activeDoc.verifiedAt)})` : ''} — ระบบล็อกการแก้ไขข้อมูลและรายการทั้งหมด เพื่อป้องกันยอดเปลี่ยนแปลงหลังยืนยัน (เปิดดูและพิมพ์เอกสารได้เท่านั้น)
              </span>
            </div>
          )}

          {isSettledInIpc ? (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-950 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                <strong>เอกสารถูกหักปิดยอดแล้วในใบเบิกงวด {activeDoc?.settledByIpcNo}</strong>
                {activeDoc?.settledAt ? ` (เมื่อ ${formatThaiDate(activeDoc.settledAt)})` : ''}
                {activeDoc?.preIpcDeductPeriod && activeDoc.preIpcDeductPeriod !== activeDoc.deductPeriod
                  ? ` · สถานะเดิม: ${activeDoc.preIpcDeductPeriod}`
                  : ''}{' '}
                — ระบบตีงวดงานที่หักกลับมาที่ DED/DO และล็อกยอดเพื่อป้องกันการแก้ไขย้อนหลัง (ยังพิมพ์และแนบเอกสารเพิ่มเติมได้)
              </span>
            </div>
          ) : activeDoc && (draftIpcNosByDedId.get(activeDoc.id) || []).length > 0 ? (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                เอกสารนี้กำลังถูกดึงอยู่ในแบบร่างใบเบิกงวด{' '}
                <strong className="font-mono">
                  {(draftIpcNosByDedId.get(activeDoc.id) || []).join(', ')}
                </strong>{' '}
                — ระบบจะตี <strong>งวดงานที่หัก</strong> กลับมาอัปเดตเมื่อกด <strong>อนุมัติใบเบิกงวด (APPROVED)</strong> แล้วเท่านั้น
              </span>
            </div>
          ) : null}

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

          {showFinancials && allDeductVarianceAlerts.length > 0 && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-950 space-y-1">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                <span>
                  พบรายการที่ราคาซื้อใน VR/FRT เปลี่ยนหลังออกใบ DED ({allDeductVarianceAlerts.length}{' '}
                  รายการ) — ยอดในใบ DED เดิมไม่ถูกแก้ไขอัตโนมัติ กรุณาทำคืนหรือหักเพิ่ม:
                </span>
              </div>
              <ul className="pl-6 list-disc space-y-0.5 text-[11px]">
                {allDeductVarianceAlerts.map((a, idx) => (
                  <li key={`${a.dedDocNo}-${a.itemLabel}-${idx}`}>
                    <strong className="font-mono">{a.dedDocNo}</strong> ({a.trackLabel}) · {a.itemLabel}: หักไว้{' '}
                    {formatCurrency(a.deductedTotal)} | ราคาซื้อใหม่ควรเป็น{' '}
                    {formatCurrency(a.expectedTotal)} →{' '}
                    <strong className={a.status === 'SHORT' ? 'text-rose-700' : 'text-amber-700'}>
                      {a.status === 'SHORT'
                        ? `หักขาด +${formatCurrency(a.diffAmount)} บาท (ควรหักเพิ่ม)`
                        : `หักเกิน -${formatCurrency(Math.abs(a.diffAmount))} บาท (ควรทำคืน)`}
                    </strong>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {selectedStoneShortAlerts.length > 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                ใบส่งของหิน-ทรายที่เลือก ({selectedStoneShortAlerts.map((d) => d.receiptNo).join(', ')}) มีน้ำหนักชั่งจริงขาดเกิน 1% — ระบบคำนวณหักช่างตามน้ำหนักชั่งจริงหน้างาน (netScale) แล้ว
              </span>
            </div>
          )}

          {!activeDoc && pendingContractorQueues.length > 0 && (
            <div className="bg-violet-50/70 border border-violet-200 rounded-xl p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-violet-950">
                  คิวรอหักผู้รับเหมาที่ระบบรวบรวมข้ามทุกหมวดไว้แล้ว ({pendingContractorQueues.length} ราย) — คลิก 1 ครั้งเพื่อดึง DO ทุกหมวด + เบิกคลัง และรันงวดอัตโนมัติ
                </span>
                <span className="text-[11px] text-violet-800">
                  ตรวจสอบยอดแล้วกดบันทึกเอกสารตัดหักค่างวดในใบเดียวได้ทันที
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {pendingContractorQueues.map((q) => {
                  const isCurr = contractor === q.contractor;
                  const parts: string[] = [];
                  if (q.concreteCount > 0) parts.push(`${q.concreteCount} คอนกรีต`);
                  if (q.generalCount > 0) parts.push(`${q.generalCount} วัสดุ`);
                  if (q.stoneCount > 0) parts.push(`${q.stoneCount} หิน-ทราย`);
                  if (q.issueCount > 0) parts.push(`${q.issueCount} เบิกคลัง`);
                  return (
                    <button
                      key={q.contractor}
                      type="button"
                      onClick={() => handleSelectContractor(q.contractor)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] transition-colors ${
                        isCurr
                          ? 'bg-violet-700 text-white border-violet-700 font-semibold'
                          : 'bg-white hover:bg-violet-100/70 text-slate-800 border-violet-200'
                      }`}
                    >
                      <span className="font-medium">{q.contractor}</span>
                      <span
                        className={`font-mono ${isCurr ? 'text-violet-100' : 'text-slate-500'}`}
                      >
                        {parts.join(' + ')}
                        {showFinancials ? ` · ${formatCurrency(q.totalInclVat)}` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left Form */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs"
        >
          <div className="pb-2 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-semibold text-slate-900">ข้อมูลเอกสารตัดหักค่างวด</h3>
            {activeDoc ? (
              <DocRefBadge
                kind="deduct"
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
              ผู้รับเหมา / ช่างผู้เบิก <span className="text-rose-600">*</span>
            </label>
            <select
              required
              disabled={formLocked}
              value={contractor}
              onChange={(e) => handleSelectContractor(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
            >
              <option value="">-- เลือกผู้รับเหมา --</option>
              {contractors.map((c) => {
                const qInfo = pendingByContractorMap.get(c);
                const pendingCount = qInfo ? qInfo.doCount + qInfo.issueCount : 0;
                return (
                  <option key={c} value={c}>
                    {c}
                    {pendingCount > 0 ? ` (รอหัก ${pendingCount} รายการ)` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {contractor && contractorAuthorizedPayees.length > 0 && (
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                ระบุผู้รับเงินที่จะถูกหัก (เฉพาะกรณี 1 สัญญามีหลายคน)
              </label>
              <select
                disabled={formLocked}
                value={targetPayeeKey}
                onChange={(e) => setTargetPayeeKey(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
              >
                <option value="">
                  -- ไม่เจาะจงผู้รับเงิน (หักได้ในทุกงวดของสัญญานี้) --
                </option>
                {contractorAuthorizedPayees.map((ap) => {
                  const val = `${normalizePartnerKey(ap.payeeName)}::${normalizeTaxIdDigits(
                    ap.payeeTaxId
                  )}`;
                  return (
                    <option key={ap.id} value={val}>
                      หักเฉพาะ: {ap.payeeName}
                      {ap.payeeTaxId ? ` (${ap.payeeTaxId})` : ''}
                      {ap.isPrimary ? ' [หลัก]' : ' [ร่วม]'}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                งวดงานที่หัก <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                disabled={formLocked}
                list="deductPeriodPresets"
                value={deductPeriod}
                onChange={(e) => setDeductPeriod(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
              />
              <datalist id="deductPeriodPresets">
                <option value={DEFAULT_PENDING_DEDUCT_PERIOD} />
                {Array.from({ length: 12 }, (_, i) => `งวดที่ ${i + 1}`).map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
              {!isSettledInIpc && (
                <p className="mt-1 text-[10px] text-slate-500">
                  พิมพ์แก้เองได้ หรือปล่อยรอตัด — ระบบจะตีงวดงานจริงกลับมาให้เมื่ออนุมัติ IPC
                </p>
              )}
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">วันที่ตัดหัก</label>
              <input
                type="date"
                required
                disabled={formLocked}
                value={deductDate}
                onChange={(e) => setDeductDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
              />
            </div>
          </div>

          {showFinancials && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-medium text-slate-700">ยอดหักตามตกลง/เอกสาร (บาท)</label>
                {!formLocked && (
                  <button
                    type="button"
                    onClick={() => setAgreedTotalInput(calculatedTotal.toFixed(2))}
                    className="text-[11px] font-medium text-blue-700 hover:underline"
                  >
                    ใช้ยอดคำนวณ
                  </button>
                )}
              </div>
              <input
                type="number"
                step="0.01"
                disabled={formLocked}
                value={agreedTotalInput}
                onChange={(e) => setAgreedTotalInput(e.target.value)}
                placeholder={calculatedTotal.toFixed(2)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-semibold text-right disabled:bg-slate-100"
              />
            </div>
          )}

          <section className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="font-semibold text-slate-900">
                    รายการหักตามสัญญาและข้อตกลง (2.1)
                  </h4>
                  <p className="text-[10px] text-slate-600">
                    เพิ่มรายการหักได้ไม่จำกัด เช่น ค่าไฟ ค่าปรับ ค่าเสียหาย ค่าเช่าแบบ ระบบจะส่งรายการนี้ไปแสดงใน 2.1 ของใบเบิกงวด (IPC)
                  </p>
                </div>
                {!formLocked && (
                  <button
                    type="button"
                    onClick={() =>
                      setDeductionItems((prev) => [
                        ...prev,
                        {
                          id: `ded-item-${Date.now()}-${prev.length + 1}`,
                          category: 'other',
                          description: '',
                          amount: 0,
                        },
                      ])
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-300 bg-white px-2 py-1.5 text-[10px] font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    <Plus className="h-3 w-3" />
                    เพิ่มรายการ
                  </button>
                )}
              </div>

              {!formLocked && contractorContractRules.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[10px] font-medium text-amber-900">ดึงหัวข้อจากสัญญา:</span>
                  {contractorContractRules.map((rule) => (
                    <button
                      key={rule.id}
                      type="button"
                      onClick={() =>
                        setDeductionItems((prev) => [
                          ...prev,
                          {
                            id: `ded-item-${Date.now()}-${prev.length + 1}`,
                            category: rule.category,
                            description: rule.description,
                            contractClause: rule.contractClause,
                            amount: 0,
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-medium text-amber-950 hover:bg-amber-100"
                    >
                      <Plus className="h-2.5 w-2.5" />
                      <span>{rule.description}</span>
                    </button>
                  ))}
                </div>
              )}

              {deductionItems.length > 0 ? (
                <div className="space-y-2">
                  {deductionItems.map((item) => (
                    <div
                      key={item.id}
                      className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_140px_130px_auto] gap-2 items-end rounded-md border border-amber-100 bg-white p-2"
                    >
                      <div>
                        <label className="mb-1 block text-[10px] font-medium text-slate-600">
                          รายการหัก
                        </label>
                        <input
                          type="text"
                          required
                          disabled={formLocked}
                          value={item.description}
                          onChange={(e) =>
                            setDeductionItems((prev) =>
                              prev.map((current) =>
                                current.id === item.id
                                  ? { ...current, description: e.target.value }
                                  : current
                              )
                            )
                          }
                          placeholder="เช่น ค่าไฟฟ้า / ค่าปรับตามสัญญา"
                          className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100"
                        />
                        <input
                          type="text"
                          disabled={formLocked}
                          value={item.contractClause || ''}
                          onChange={(e) =>
                            setDeductionItems((prev) =>
                              prev.map((current) =>
                                current.id === item.id
                                  ? { ...current, contractClause: e.target.value }
                                  : current
                              )
                            )
                          }
                          placeholder="อ้างอิงข้อสัญญา (ถ้ามี)"
                          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1 text-[10px] disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-medium text-slate-600">
                          หมวด
                        </label>
                        <select
                          disabled={formLocked}
                          value={item.category}
                          onChange={(e) =>
                            setDeductionItems((prev) =>
                              prev.map((current) =>
                                current.id === item.id
                                  ? {
                                      ...current,
                                      category: e.target.value as SubcontractDeductionCategory,
                                    }
                                  : current
                              )
                            )
                          }
                          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs disabled:bg-slate-100"
                        >
                          <option value="other">ค่าใช้จ่าย / ค่าปรับ / รายการอื่น</option>
                          <option value="advance">เงินเบิกล่วงหน้า</option>
                          <option value="reserve">เงินสำรอง / ประกันเพิ่ม</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-medium text-slate-600">
                          ยอดหัก (บาท)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          disabled={formLocked}
                          value={item.amount}
                          onChange={(e) =>
                            setDeductionItems((prev) =>
                              prev.map((current) =>
                                current.id === item.id
                                  ? { ...current, amount: Number(e.target.value || 0) }
                                  : current
                              )
                            )
                          }
                          className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-right font-mono text-xs disabled:bg-slate-100"
                        />
                      </div>
                      {!formLocked && (
                        <button
                          type="button"
                          aria-label="ลบรายการหัก"
                          title="ลบรายการหัก"
                          onClick={() =>
                            setDeductionItems((prev) =>
                              prev.filter((current) => current.id !== item.id)
                            )
                          }
                          className="rounded-md p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-md border border-dashed border-amber-200 bg-white px-3 py-2 text-[11px] text-slate-500">
                  ยังไม่มีรายการหักเพิ่มเติม กด “เพิ่มรายการ” เพื่อบันทึกยอดจริง
                </p>
              )}

              <div className="flex justify-end gap-2 text-xs">
                <span className="text-slate-600">รวมรายการหัก 2.1</span>
                <strong className="font-mono text-rose-700">
                  -{formatCurrency(additionalDeductionTotal, true)}
                </strong>
              </div>
            </section>

          <div>
            <label className="block font-medium text-slate-700 mb-1">หมายเหตุการหักเงิน</label>
            <input
              type="text"
              disabled={formLocked}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ระบุหมายเหตุ (ถ้ามี)"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
            />
          </div>

          <CompactDocAttachField
            label="แนบใบหักค่างวดที่ช่างเซ็นรับ (DED)"
            dataUrl={attachmentDataUrl}
            fileName={attachmentName}
            disabled={formLocked}
            onChange={(url, name) => {
              setAttachmentDataUrl(url);
              setAttachmentName(name);
            }}
          />

          {showFinancials ? (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
              <div className="flex justify-between text-slate-600">
                <span>ยอดค่าวัสดุ 2.2 (จาก DO/คลัง)</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {formatCurrency(agreedTotalNum, true)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>ผลต่างค่าวัสดุ (+/-)</span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    Math.abs(diffAmount) < 0.01 ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {diffAmount > 0 ? '+' : ''}
                  {formatCurrency(diffAmount)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>รวมรายการหักตามสัญญา/ข้อตกลง (2.1)</span>
                <span className="font-mono tabular-nums font-semibold text-rose-700">
                  {formatCurrency(additionalDeductionTotal, true)}
                </span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-slate-200 font-semibold text-slate-900">
                <span>ยอดหักรวมทั้งใบ (2.1 + 2.2)</span>
                <span className="font-mono tabular-nums text-rose-800">
                  {formatCurrency(round2(agreedTotalNum + additionalDeductionTotal), true)}
                </span>
              </div>
            </div>
          ) : (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600">
              หน้างานเลือกผู้รับเหมา + รายการ DO/เบิกคลัง + รายการหัก 2.1 และแนบใบเซ็นรับเพื่อส่งเป็นแบบร่างให้ Office ตรวจยืนยันยอดก่อนหักในใบเบิกงวด
            </div>
          )}

          {formLocked ? (
            <div className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-semibold text-slate-600 bg-slate-100 border border-slate-300 rounded-lg">
              <Lock className="w-4 h-4" />
              <span>
                {isSettledInIpc
                  ? `ปิดยอดแล้วใน ${activeDoc?.settledByIpcNo} (ห้ามแก้ไข)`
                  : isVerifiedDoc
                  ? 'ยืนยันยอดแล้ว — ล็อกการแก้ไข'
                  : 'โหมดอ่านอย่างเดียว'}
              </span>
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg"
              >
                <Save className="w-4 h-4" />
                <span>
                  {role === 'site'
                    ? activeDoc
                      ? 'บันทึกแบบร่าง (ส่ง Office ตรวจ)'
                      : 'บันทึกแบบร่างส่ง Office ตรวจ'
                    : 'บันทึกแบบร่าง (แก้ไขต่อได้)'}
                </span>
              </button>
              {role !== 'site' && (
                <button
                  type="button"
                  onClick={() => saveDeductDocWithStatus('VERIFIED')}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>ยืนยันยอดหัก (ล็อกแก้ไข · พร้อมเข้า IPC)</span>
                </button>
              )}
            </div>
          )}
        </form>

        {/* Right Picker */}
        <div className="xl:col-span-8 space-y-4">
          {/* DO-level picker (Unified across Concrete / General / Stone) */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  1. ใบส่งของ (DO) ที่ผู้รับเหมาเบิกทั้งบิล ({availableDos.length} รายการ)
                </span>
                <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md">
                  {(
                    [
                      { id: 'ALL', label: 'ทุกหมวด' },
                      { id: 'concrete', label: 'คอนกรีต' },
                      { id: 'general', label: 'วัสดุทั่วไป' },
                      { id: 'stone', label: 'หิน-ทราย' },
                    ] as const
                  ).map((tf) => (
                    <button
                      key={tf.id}
                      type="button"
                      onClick={() => setPickerTrackFilter(tf.id)}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded whitespace-nowrap ${
                        pickerTrackFilter === tf.id
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tf.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative w-44">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="ค้นหาเอกสารรับ-เบิกวัสดุ (DO), สเปก หรืองาน..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="button"
                  disabled={formLocked}
                  onClick={() =>
                    setSelectedDoIds((prev) => {
                      const next = new Set(prev);
                      availableDos.forEach((d) => next.add(d.id));
                      return next;
                    })
                  }
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap disabled:opacity-40"
                >
                  เลือกที่แสดงทั้งหมด
                </button>
              </div>
            </div>

            {availableDos.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                ไม่มีรายการ DO แบบหักทั้งบิลที่รอตัดหักตามเงื่อนไขที่เลือก
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-3 py-2.5 w-10 text-center">เลือก</th>
                      <th className="px-3 py-2.5 font-semibold">เลขที่ DO</th>
                      <th className="px-3 py-2.5 font-semibold">หมวดวัสดุ</th>
                      <th className="px-3 py-2.5 font-semibold">วันที่</th>
                      <th className="px-3 py-2.5 font-semibold">ผู้รับเหมา / งาน</th>
                      <th className="px-3 py-2.5 font-semibold">รายการ / สเปค</th>
                      <th className="px-3 py-2.5 font-semibold text-right">จำนวน</th>
                      <th className="px-3 py-2.5 font-semibold text-right">ยอดหัก (รวม VAT)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {availableDos.map((d) => {
                      const checked = selectedDoIds.has(d.id);
                      return (
                        <tr
                          key={d.id}
                          onClick={() => {
                            if (formLocked) return;
                            setSelectedDoIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(d.id)) next.delete(d.id);
                              else next.add(d.id);
                              return next;
                            });
                          }}
                          className={`${formLocked ? 'cursor-not-allowed' : 'cursor-pointer'} ${
                            checked ? 'bg-blue-50/60 hover:bg-blue-50' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="px-3 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              disabled={formLocked}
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
                          <td
                            className="px-3 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <DocRefBadge kind="do" docNo={d.receiptNo} docId={d.id} />
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded text-[10px] font-medium border ${
                                TRACK_BADGE_CLASSES[d.materialTrack]
                              }`}
                            >
                              {TRACK_SHORT_LABELS[d.materialTrack]}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                            {formatThaiDate(d.deliveryDate)}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-slate-900">{d.contractor}</div>
                            <div className="text-[11px] text-slate-500">{d.job || '-'}</div>
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">
                            {d.lines.map((l) => l.description).join(' · ')}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            {formatNumber(getDoTotalQty(d))} {d.lines[0]?.unit || ''}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {showFinancials ? (
                              <>
                                <div>{formatCurrency(getDoDeductTotal(d))}</div>
                                {(() => {
                                  const dv = getDoDeductVariance(d);
                                  if (!dv.hasVariance) return null;
                                  return (
                                    <div
                                      className={`text-[10px] font-sans ${
                                        dv.status === 'SHORT' ? 'text-rose-700' : 'text-amber-700'
                                      }`}
                                    >
                                      {dv.status === 'SHORT'
                                        ? `หักขาด +${formatCurrency(dv.diffAmount)}`
                                        : `หักเกิน -${formatCurrency(Math.abs(dv.diffAmount))}`}
                                    </div>
                                  );
                                })()}
                              </>
                            ) : (
                              <span className="text-slate-400 font-sans font-normal">สงวนสิทธิ์</span>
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

          {/* General MULTI Issue-level Picker (always available when issues exist) */}
          {(availableIssues.length > 0 || selectedIssueIds.size > 0) && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  2. รายการแบ่งเบิกจากบิล MULTI / สโตร์กลาง ({availableIssues.length} ใบเบิก)
                </span>
                <button
                  type="button"
                  disabled={formLocked}
                  onClick={() =>
                    setSelectedIssueIds((prev) => {
                      const next = new Set(prev);
                      availableIssues.forEach((i) => next.add(i.id));
                      return next;
                    })
                  }
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap disabled:opacity-40"
                >
                  เลือกใบเบิกทั้งหมด
                </button>
              </div>
              {availableIssues.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  ไม่มีรายการเบิกจ่ายวัสดุ (MULTI) ที่รอตัดหักของผู้รับเหมาที่เลือก
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="px-3 py-2.5 w-10 text-center">เลือก</th>
                        <th className="px-3 py-2.5 font-semibold">วันที่เบิก</th>
                        <th className="px-3 py-2.5 font-semibold">ผู้รับเหมา / กม. / งาน</th>
                        <th className="px-3 py-2.5 font-semibold">รายการวัสดุ</th>
                        <th className="px-3 py-2.5 font-semibold text-right">จำนวนเบิก</th>
                        <th className="px-3 py-2.5 font-semibold text-right">ยอดหัก (รวม VAT)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {availableIssues.map((iss) => {
                        const checked = selectedIssueIds.has(iss.id);
                        const sourceDo = deliveryOrders.find(
                          (d) => d.id === iss.deliveryOrderId
                        );
                        return (
                          <tr
                            key={iss.id}
                            onClick={() => {
                              if (formLocked) return;
                              setSelectedIssueIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(iss.id)) next.delete(iss.id);
                                else next.add(iss.id);
                                return next;
                              });
                            }}
                            className={`${formLocked ? 'cursor-not-allowed' : 'cursor-pointer'} ${
                              checked ? 'bg-blue-50/60 hover:bg-blue-50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="px-3 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                disabled={formLocked}
                                checked={checked}
                                onChange={(e) => {
                                  const c = e.target.checked;
                                  setSelectedIssueIds((prev) => {
                                    const next = new Set(prev);
                                    if (c) next.add(iss.id);
                                    else next.delete(iss.id);
                                    return next;
                                  });
                                }}
                                className="rounded border-slate-300 text-blue-700"
                              />
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                              <div>{formatThaiDate(iss.issueDate)}</div>
                              {sourceDo && (
                                <div className="text-[10px] text-slate-500 mt-0.5">
                                  DO {sourceDo.receiptNo}
                                  {sourceDo.orderNo ? ` · PO ${sourceDo.orderNo}` : ''}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="font-medium text-slate-900">{iss.contractor}</div>
                              <div className="text-[11px] text-slate-500">
                                {[iss.kmRange, iss.job].filter(Boolean).join(' · ') || '-'}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-slate-800">{iss.itemDescription}</td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                              {formatNumber(iss.issuedQty)} {iss.unit}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {showFinancials ? (
                                <>
                                  <div>{formatCurrency(iss.deductAmountInclVat)}</div>
                                  {(() => {
                                    const iv = getMaterialIssueDeductVariance(iss);
                                    if (!iv.hasVariance) return null;
                                    return (
                                      <div
                                        className={`text-[10px] font-sans ${
                                          iv.status === 'SHORT' ? 'text-rose-700' : 'text-amber-700'
                                        }`}
                                      >
                                        {iv.status === 'SHORT'
                                          ? `หักขาด +${formatCurrency(iv.diffAmount)}`
                                          : `หักเกิน -${formatCurrency(Math.abs(iv.diffAmount))}`}
                                      </div>
                                    );
                                  })()}
                                </>
                              ) : (
                                <span className="text-slate-400 font-sans font-normal">สงวนสิทธิ์</span>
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
          )}
        </div>
      </div>
        </>
      )}

      {revisionTargetDoc && showFinancials && onRequestDeductRevision && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setRevisionTargetDoc(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                ส่งกลับหน้างานแก้ไขใบหัก · {revisionTargetDoc.docNo}
              </h3>
              <button
                type="button"
                onClick={() => setRevisionTargetDoc(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="text-[11px] text-slate-600">
                ผู้รับเหมา: <strong className="text-slate-900">{revisionTargetDoc.contractor}</strong>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  ระบุเหตุผล / รายการที่ต้องแก้ไข <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={3}
                  value={revisionReasonText}
                  onChange={(e) => setRevisionReasonText(e.target.value)}
                  placeholder="เช่น ดึงเอกสารรับ-เบิกวัสดุ (DO) ผิดงวด, ขาดใบส่งของ หรือยังไม่ได้แนบใบเซ็นรับช่าง"
                  className="w-full p-2.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRevisionTargetDoc(null)}
                  className="px-3.5 py-1.5 text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={!revisionReasonText.trim()}
                  onClick={() => {
                    onRequestDeductRevision(revisionTargetDoc.id, revisionReasonText.trim());
                    setFeedback({
                      text: `ส่งใบหัก ${revisionTargetDoc.docNo} กลับให้หน้างานแก้ไขแล้ว`,
                      ok: true,
                    });
                    setRevisionTargetDoc(null);
                  }}
                  className="px-4 py-1.5 font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg disabled:opacity-40"
                >
                  ยืนยันส่งกลับแก้ไข
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showPrint && modalDeductDoc && (
        <PrintVoucherModal
          mode="deduct"
          project={project}
          deductDoc={modalDeductDoc}
          linkedDos={deliveryOrders.filter((d) => modalDeductDoc.deliveryOrderIds.includes(d.id))}
          linkedIssues={materialIssues.filter((m) =>
            (modalDeductDoc.materialIssueIds || []).includes(m.id)
          )}
          allDeliveryOrders={deliveryOrders}
          onClose={() => {
            setShowPrint(false);
            setPrintTargetDocId(null);
          }}
        />
      )}
    </div>
  );
};
