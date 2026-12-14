import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Eye,
  FileCheck2,
  ImagePlus,
  Lock,
  Paperclip,
  Pencil,
  Plus,
  ReceiptText,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  IpcPaymentDoc,
  Project,
  SiteInspectionChecklistItem,
  SiteInspectionEntry,
  SiteInspectionLine,
  SiteInspectionPhoto,
  SiteInspectionStatus,
  SubcontractEntry,
  UserRole,
} from '../types/procurement';
import {
  formatCurrency,
  formatNumber,
  formatThaiDate,
  generateNextDocNo,
  getTodayIso,
  round2,
} from '../utils/formatters';
import { ResolvedAttachmentImage } from '../hooks/useResolvedMediaUrl';

interface SiteInspectionModuleProps {
  project: Project;
  role: UserRole;
  isReadOnly?: boolean;
  subcontracts: SubcontractEntry[];
  siteInspections: SiteInspectionEntry[];
  ipcDocs?: IpcPaymentDoc[];
  onSaveInspection: (
    payload: Omit<SiteInspectionEntry, 'id' | 'createdAt' | 'version'>
  ) => void;
  onUpdateInspection: (
    id: string,
    payload: Omit<SiteInspectionEntry, 'id' | 'createdAt' | 'version'>
  ) => void;
  onAppendInspectionAttachments?: (
    id: string,
    payload: {
      engineeringDocDataUrl?: string;
      engineeringDocName?: string;
      newSitePhotos?: SiteInspectionPhoto[];
    }
  ) => void;
  onRequestInspectionAttachment?: (id: string, requestNote: string) => void;
  onRequestInspectionRevision?: (id: string, revisionNote: string) => void;
  onOfficeVerifyInspection?: (id: string) => void;
  onApproveInspection: (id: string) => void;
  onMarkDefectInspection: (id: string, defectNote: string) => void;
  onOpenIpcFromInspection?: (insp: SiteInspectionEntry) => void;
  onDeleteInspection: (id: string) => void;
  externalDocId?: string;
  externalDocSignal?: number;
}

const DEFAULT_QC_CHECKLIST: SiteInspectionChecklistItem[] = [
  { id: 'qc-1', label: 'ระดับ ตำแหน่ง และแนวเส้นตรงตามแบบก่อสร้าง', passed: true },
  {
    id: 'qc-2',
    label: 'คุณภาพวัสดุ ความแข็งแรง การจี้เขย่า / บดอัดผ่านเกณฑ์',
    passed: true,
  },
  { id: 'qc-3', label: 'ความเรียบร้อยรอยต่อ ผิวงาน และโครงสร้างข้างเคียง', passed: true },
  {
    id: 'qc-4',
    label: 'ความปลอดภัยหน้างาน ป้ายเตือน และการเก็บกวาดพื้นที่',
    passed: true,
  },
];

const MAX_SITE_PHOTOS = 6;

const STATUS_BADGE: Record<SiteInspectionStatus, { label: string; cls: string }> = {
  DRAFT: {
    label: 'แบบร่าง (Draft)',
    cls: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  PENDING_APPROVAL: {
    label: 'รออนุมัติ (PM/Office)',
    cls: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  REVISION_REQUIRED: {
    label: 'แจ้งแก้ไขข้อมูล/รูป',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  DEFECT: {
    label: 'แจ้งแก้ไขงาน (Defect)',
    cls: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  APPROVED: {
    label: 'อนุมัติพร้อมเบิกใบเบิกงวดผู้รับเหมา (IPC)',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  CLAIMED_IPC: {
    label: 'เบิกงวดผู้รับเหมาแล้ว (IPC)',
    cls: 'bg-slate-100 text-slate-700 border-slate-300',
  },
};

function compressQcImage(
  file: File,
  options: { maxDim: number; quality: number }
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const scale = Math.min(
          1,
          options.maxDim / Math.max(img.naturalWidth, img.naturalHeight)
        );
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('ไม่สามารถประมวลผล Canvas ได้');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const result = canvas.toDataURL('image/jpeg', options.quality);
        URL.revokeObjectURL(objUrl);
        resolve(result);
      } catch (err) {
        URL.revokeObjectURL(objUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้'));
    };
    img.src = objUrl;
  });
}

export const SiteInspectionModule: React.FC<SiteInspectionModuleProps> = ({
  project,
  role,
  isReadOnly = false,
  subcontracts,
  siteInspections,
  ipcDocs = [],
  onSaveInspection,
  onUpdateInspection,
  onAppendInspectionAttachments,
  onRequestInspectionAttachment,
  onRequestInspectionRevision,
  onOfficeVerifyInspection,
  onApproveInspection,
  onMarkDefectInspection,
  onOpenIpcFromInspection,
  onDeleteInspection,
  externalDocId,
  externalDocSignal = 0,
}) => {
  const showFinancials = role !== 'site';
  const canSubmitSiteWork = !isReadOnly;
  const canReviewApproval = showFinancials && !isReadOnly;
  const canFinalApprove = role === 'admin' && !isReadOnly;

  const [statusFilter, setStatusFilter] = useState<'ALL' | SiteInspectionStatus>('ALL');
  const [search, setSearch] = useState('');

  // Form modal (Create / Edit / Resubmit)
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingDoc, setEditingDoc] = useState<SiteInspectionEntry | null>(null);
  const [inspectionNo, setInspectionNo] = useState('');
  const [inspectionDate, setInspectionDate] = useState(getTodayIso());
  const [subcontractId, setSubcontractId] = useState('');
  const [kmRange, setKmRange] = useState('');
  const [inspectorName, setInspectorName] = useState('');
  const [checklist, setChecklist] = useState<SiteInspectionChecklistItem[]>([]);
  const [acceptedQtyMap, setAcceptedQtyMap] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState('');
  const [defectNoteInput, setDefectNoteInput] = useState('');
  const [engineeringDocDataUrl, setEngineeringDocDataUrl] = useState<string | undefined>();
  const [engineeringDocName, setEngineeringDocName] = useState<string | undefined>();
  const [sitePhotos, setSitePhotos] = useState<SiteInspectionPhoto[]>([]);
  const [attachBusy, setAttachBusy] = useState(false);
  const [attachError, setAttachError] = useState('');
  const [formError, setFormError] = useState('');

  const engDocInputRef = useRef<HTMLInputElement>(null);
  const sitePhotosInputRef = useRef<HTMLInputElement>(null);

  // Detail Modal, Retroactive Append-Only Drafts & Lightbox
  const [viewingDoc, setViewingDoc] = useState<SiteInspectionEntry | null>(null);
  const [retroEngDocDataUrl, setRetroEngDocDataUrl] = useState<string | undefined>();
  const [retroEngDocName, setRetroEngDocName] = useState<string | undefined>();
  const [retroNewPhotos, setRetroNewPhotos] = useState<SiteInspectionPhoto[]>([]);
  const [retroAttachBusy, setRetroAttachBusy] = useState(false);
  const [retroAttachError, setRetroAttachError] = useState('');
  const [retroSavedNotice, setRetroSavedNotice] = useState('');
  const retroEngInputRef = useRef<HTMLInputElement>(null);
  const retroPhotosInputRef = useRef<HTMLInputElement>(null);

  const [lightboxState, setLightboxState] = useState<{
    items: Array<{ src: string; title: string; subtitle?: string }>;
    index: number;
  } | null>(null);

  // Unified Review Action Modal (Office / Admin: Request Attachment / Revision / Defect)
  const [reviewTargetDoc, setReviewTargetDoc] = useState<SiteInspectionEntry | null>(null);
  const [reviewActionMode, setReviewActionMode] = useState<
    'REQUEST_ATTACHMENT' | 'REVISION_REQUIRED' | 'DEFECT'
  >('REQUEST_ATTACHMENT');
  const [reviewReasonText, setReviewReasonText] = useState('');

  const liveViewingDoc = useMemo(() => {
    if (!viewingDoc) return null;
    return siteInspections.find((i) => i.id === viewingDoc.id) || viewingDoc;
  }, [viewingDoc, siteInspections]);

  const openViewingModal = (doc: SiteInspectionEntry) => {
    setRetroEngDocDataUrl(undefined);
    setRetroEngDocName(undefined);
    setRetroNewPhotos([]);
    setRetroAttachError('');
    setRetroSavedNotice('');
    setViewingDoc(doc);
  };

  React.useEffect(() => {
    if (!externalDocId || externalDocSignal <= 0) return;
    const target = siteInspections.find((i) => i.id === externalDocId);
    if (!target) return;
    setStatusFilter('ALL');
    setSearch(target.inspectionNo);
    openViewingModal(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDocId, externalDocSignal]);

  const contractById = useMemo(() => {
    const m = new Map<string, SubcontractEntry>();
    subcontracts.forEach((s) => m.set(s.id, s));
    return m;
  }, [subcontracts]);

  const linkedIpcByInspectionId = useMemo(() => {
    const m = new Map<string, IpcPaymentDoc>();
    ipcDocs.forEach((ipc) => {
      ipc.inspectionIds.forEach((id) => m.set(id, ipc));
    });
    return m;
  }, [ipcDocs]);

  const draftIpcByInspectionId = useMemo(() => {
    const m = new Map<string, IpcPaymentDoc>();
    ipcDocs.forEach((ipc) => {
      if (ipc.status === 'DRAFT' || ipc.status === 'REVISION_REQUIRED') {
        ipc.inspectionIds.forEach((id) => m.set(id, ipc));
      }
    });
    return m;
  }, [ipcDocs]);

  const activeContracts = useMemo(
    () => subcontracts.filter((s) => s.status === 'ACTIVE'),
    [subcontracts]
  );

  const nextInspectionNo = useMemo(
    () =>
      generateNextDocNo(
        'INSP',
        siteInspections.map((i) => i.inspectionNo)
      ),
    [siteInspections]
  );

  const counts = useMemo(() => {
    return {
      all: siteInspections.length,
      draft: siteInspections.filter((i) => i.status === 'DRAFT').length,
      pending: siteInspections.filter((i) => i.status === 'PENDING_APPROVAL').length,
      revision: siteInspections.filter((i) => i.status === 'REVISION_REQUIRED').length,
      defect: siteInspections.filter((i) => i.status === 'DEFECT').length,
      approved: siteInspections.filter((i) => i.status === 'APPROVED').length,
      claimed: siteInspections.filter((i) => i.status === 'CLAIMED_IPC').length,
    };
  }, [siteInspections]);

  const filteredInspections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return siteInspections
      .filter((i) => {
        if (statusFilter !== 'ALL' && i.status !== statusFilter) return false;
        if (!q) return true;
        return (
          i.inspectionNo.toLowerCase().includes(q) ||
          i.contractNo.toLowerCase().includes(q) ||
          i.contractor.toLowerCase().includes(q) ||
          i.kmRange.toLowerCase().includes(q) ||
          i.inspectorName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.inspectionNo.localeCompare(a.inspectionNo));
  }, [siteInspections, statusFilter, search]);

  /**
   * Computes previously consumed qty per subcontractLineId across non-DEFECT inspections,
   * excluding the inspection currently being edited.
   */
  const getPriorQtyMapForContract = (
    targetSubcontractId: string,
    excludeInspectionId?: string
  ): Record<string, number> => {
    const map: Record<string, number> = {};
    siteInspections.forEach((insp) => {
      if (insp.subcontractId !== targetSubcontractId) return;
      if (excludeInspectionId && insp.id === excludeInspectionId) return;
      if (insp.status === 'DEFECT' || insp.status === 'DRAFT') return;
      insp.lines.forEach((line) => {
        map[line.subcontractLineId] = round2(
          (map[line.subcontractLineId] || 0) + Number(line.acceptedQty || 0)
        );
      });
    });
    return map;
  };

  const selectedContract = contractById.get(subcontractId);

  const selectedPriorQtyMap = useMemo(() => {
    if (!subcontractId) return {};
    return getPriorQtyMapForContract(subcontractId, editingDoc?.id);
  }, [subcontractId, siteInspections, editingDoc?.id]);

  const computeInspectionFinancialTotal = (insp: SiteInspectionEntry): number => {
    const contract = contractById.get(insp.subcontractId);
    if (!contract) return 0;
    const priceByLineId = new Map<string, number>();
    contract.lines.forEach((l) => priceByLineId.set(l.id, l.unitPrice));
    return round2(
      insp.lines.reduce(
        (sum, l) =>
          sum + Number(l.acceptedQty || 0) * (priceByLineId.get(l.subcontractLineId) || 0),
        0
      )
    );
  };

  const openCreateModal = () => {
    if (!canSubmitSiteWork) return;
    const defaultContract = activeContracts[0];
    setEditingDoc(null);
    setInspectionNo(nextInspectionNo);
    setInspectionDate(getTodayIso());
    setSubcontractId(defaultContract?.id || '');
    setKmRange(defaultContract?.kmRange || '');
    setInspectorName('');
    setChecklist(DEFAULT_QC_CHECKLIST.map((c) => ({ ...c })));
    setAcceptedQtyMap({});
    setNotes('');
    setDefectNoteInput('');
    setEngineeringDocDataUrl(undefined);
    setEngineeringDocName(undefined);
    setSitePhotos([]);
    setAttachError('');
    setFormError('');
    setShowFormModal(true);
  };

  const openEditModal = (doc: SiteInspectionEntry) => {
    if (!canSubmitSiteWork) return;
    if (
      doc.status !== 'DRAFT' &&
      doc.status !== 'DEFECT' &&
      doc.status !== 'REVISION_REQUIRED'
    ) {
      return;
    }
    setEditingDoc(doc);
    setInspectionNo(doc.inspectionNo);
    setInspectionDate(doc.inspectionDate);
    setSubcontractId(doc.subcontractId);
    setKmRange(doc.kmRange);
    setInspectorName(doc.inspectorName);
    setChecklist(
      doc.checklist.length > 0
        ? doc.checklist.map((c) => ({ ...c }))
        : DEFAULT_QC_CHECKLIST.map((c) => ({ ...c }))
    );
    const qtyMap: Record<string, number> = {};
    doc.lines.forEach((l) => {
      qtyMap[l.subcontractLineId] = l.acceptedQty;
    });
    setAcceptedQtyMap(qtyMap);
    setNotes(doc.notes);
    setDefectNoteInput(doc.defectNote || '');
    setEngineeringDocDataUrl(doc.engineeringDocDataUrl);
    setEngineeringDocName(doc.engineeringDocName);
    setSitePhotos((doc.sitePhotos || []).map((p) => ({ ...p })));
    setAttachError('');
    setFormError('');
    setShowFormModal(true);
  };

  const handleUploadEngineeringDoc = async (file: File) => {
    setAttachError('');
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      setAttachError('เอกสารวิศวะรองรับเฉพาะไฟล์ภาพ JPG, PNG, WEBP');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setAttachError('ไฟล์ต้องมีขนาดไม่เกิน 15 MB');
      return;
    }
    setAttachBusy(true);
    try {
      const compressed = await compressQcImage(file, { maxDim: 1200, quality: 0.72 });
      setEngineeringDocDataUrl(compressed);
      setEngineeringDocName(file.name);
    } catch (err) {
      setAttachError(err instanceof Error ? err.message : 'อัปโหลดเอกสารไม่สำเร็จ');
    } finally {
      setAttachBusy(false);
    }
  };

  const handleUploadSitePhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setAttachError('');
    const remainingSlots = MAX_SITE_PHOTOS - sitePhotos.length;
    if (remainingSlots <= 0) {
      setAttachError(`แนบภาพถ่ายหน้างานได้สูงสุด ${MAX_SITE_PHOTOS} ภาพ`);
      return;
    }

    const picked = Array.from(files).slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      setAttachError(
        `เลือกมา ${files.length} ภาพ แต่เหลือพื้นที่อีก ${remainingSlots} ภาพ (ระบบเลือกให้อัตโนมัติ)`
      );
    }

    setAttachBusy(true);
    try {
      const nextAdded: SiteInspectionPhoto[] = [];
      for (let idx = 0; idx < picked.length; idx += 1) {
        const f = picked[idx];
        if (!/^image\/(jpeg|png|webp)$/i.test(f.type)) {
          setAttachError('บางไฟล์ไม่ใช่ JPG, PNG หรือ WEBP จึงถูกข้าม');
          continue;
        }
        if (f.size > 15 * 1024 * 1024) {
          setAttachError(`ไฟล์ ${f.name} ใหญ่เกิน 15 MB จึงถูกข้าม`);
          continue;
        }
        const dataUrl = await compressQcImage(f, { maxDim: 900, quality: 0.62 });
        nextAdded.push({
          id: `qcimg-${Date.now()}-${Math.floor(Math.random() * 10000)}-${idx}`,
          dataUrl,
          fileName: f.name,
          caption: '',
          uploadedAt: new Date().toISOString().slice(0, 10),
        });
      }
      if (nextAdded.length > 0) {
        setSitePhotos((prev) => [...prev, ...nextAdded].slice(0, MAX_SITE_PHOTOS));
      }
    } catch (err) {
      setAttachError(err instanceof Error ? err.message : 'บีบอัดภาพหน้างานไม่สำเร็จ');
    } finally {
      setAttachBusy(false);
    }
  };

  const canRetroAppendForDoc = (doc: SiteInspectionEntry): boolean => {
    if (isReadOnly || !onAppendInspectionAttachments) return false;
    if (doc.status === 'PENDING_APPROVAL' || doc.status === 'APPROVED') {
      const hasEngSlot = !doc.engineeringDocDataUrl;
      const hasPhotoSlot = (doc.sitePhotos?.length || 0) < MAX_SITE_PHOTOS;
      return hasEngSlot || hasPhotoSlot;
    }
    if (doc.status === 'CLAIMED_IPC') {
      return role === 'admin' && !doc.engineeringDocDataUrl;
    }
    return false;
  };

  const openReviewActionModal = (
    doc: SiteInspectionEntry,
    preferredMode?: 'REQUEST_ATTACHMENT' | 'REVISION_REQUIRED' | 'DEFECT'
  ) => {
    setReviewTargetDoc(doc);
    setReviewActionMode(preferredMode || 'REQUEST_ATTACHMENT');
    setReviewReasonText(
      preferredMode === 'REQUEST_ATTACHMENT'
        ? doc.attachmentRequestNote || ''
        : preferredMode === 'REVISION_REQUIRED'
        ? doc.revisionNote || ''
        : preferredMode === 'DEFECT'
        ? doc.defectNote || ''
        : doc.attachmentRequestNote || ''
    );
  };

  const handleRetroUploadEngineeringDoc = async (file: File) => {
    setRetroAttachError('');
    setRetroSavedNotice('');
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      setRetroAttachError('เอกสารวิศวะรองรับเฉพาะไฟล์ภาพ JPG, PNG, WEBP');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setRetroAttachError('ไฟล์ต้องมีขนาดไม่เกิน 15 MB');
      return;
    }
    setRetroAttachBusy(true);
    try {
      const compressed = await compressQcImage(file, { maxDim: 1200, quality: 0.72 });
      setRetroEngDocDataUrl(compressed);
      setRetroEngDocName(file.name);
    } catch (err) {
      setRetroAttachError(err instanceof Error ? err.message : 'อัปโหลดเอกสารไม่สำเร็จ');
    } finally {
      setRetroAttachBusy(false);
    }
  };

  const handleRetroUploadSitePhotos = async (
    files: FileList | null,
    existingCount: number
  ) => {
    if (!files || files.length === 0) return;
    setRetroAttachError('');
    setRetroSavedNotice('');
    const remainingSlots = MAX_SITE_PHOTOS - (existingCount + retroNewPhotos.length);
    if (remainingSlots <= 0) {
      setRetroAttachError(`แนบภาพถ่ายหน้างานได้สูงสุดรวม ${MAX_SITE_PHOTOS} ภาพ`);
      return;
    }
    const picked = Array.from(files).slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      setRetroAttachError(
        `เลือกมา ${files.length} ภาพ แต่เหลือพื้นที่อีก ${remainingSlots} ภาพ (ระบบเลือกให้อัตโนมัติ)`
      );
    }
    setRetroAttachBusy(true);
    try {
      const nextAdded: SiteInspectionPhoto[] = [];
      for (let idx = 0; idx < picked.length; idx += 1) {
        const f = picked[idx];
        if (!/^image\/(jpeg|png|webp)$/i.test(f.type)) {
          setRetroAttachError('บางไฟล์ไม่ใช่ JPG, PNG หรือ WEBP จึงถูกข้าม');
          continue;
        }
        if (f.size > 15 * 1024 * 1024) {
          setRetroAttachError(`ไฟล์ ${f.name} ใหญ่เกิน 15 MB จึงถูกข้าม`);
          continue;
        }
        const dataUrl = await compressQcImage(f, { maxDim: 900, quality: 0.62 });
        nextAdded.push({
          id: `qcimg-retro-${Date.now()}-${Math.floor(Math.random() * 10000)}-${idx}`,
          dataUrl,
          fileName: f.name,
          caption: '',
          uploadedAt: getTodayIso(),
          uploadedByRole: role,
          isRetroactive: true,
        });
      }
      if (nextAdded.length > 0) {
        setRetroNewPhotos((prev) =>
          [...prev, ...nextAdded].slice(0, Math.max(0, MAX_SITE_PHOTOS - existingCount))
        );
      }
    } catch (err) {
      setRetroAttachError(err instanceof Error ? err.message : 'บีบอัดภาพหน้างานไม่สำเร็จ');
    } finally {
      setRetroAttachBusy(false);
    }
  };

  const handleSaveRetroAttachments = () => {
    if (!liveViewingDoc || !onAppendInspectionAttachments) return;
    if (!retroEngDocDataUrl && retroNewPhotos.length === 0) return;
    onAppendInspectionAttachments(liveViewingDoc.id, {
      engineeringDocDataUrl: !liveViewingDoc.engineeringDocDataUrl
        ? retroEngDocDataUrl
        : undefined,
      engineeringDocName: !liveViewingDoc.engineeringDocDataUrl
        ? retroEngDocName
        : undefined,
      newSitePhotos: retroNewPhotos.map((p) => ({
        ...p,
        caption: p.caption?.trim() || '',
      })),
    });
    setRetroEngDocDataUrl(undefined);
    setRetroEngDocName(undefined);
    setRetroNewPhotos([]);
    setRetroAttachError('');
    setRetroSavedNotice('บันทึกเอกสาร/ภาพถ่ายเพิ่มเติม (Append-Only) เรียบร้อยแล้ว');
  };

  const handleSelectContract = (nextId: string) => {
    setSubcontractId(nextId);
    const contract = contractById.get(nextId);
    if (contract && !editingDoc) {
      setKmRange(contract.kmRange || '');
    }
    setAcceptedQtyMap({});
    setFormError('');
  };

  const handleSubmitForm = (submitMode: 'DRAFT' | 'PENDING_APPROVAL' | 'DEFECT') => {
    setFormError('');
    if (!selectedContract) {
      setFormError('กรุณาเลือกสัญญาผู้รับเหมาที่ต้องการตรวจรับงาน');
      return;
    }
    const cleanNo = inspectionNo.trim();
    if (!cleanNo) {
      setFormError('กรุณาระบุเลขที่ใบตรวจรับงาน');
      return;
    }
    const cleanInspector = inspectorName.trim();
    if (submitMode !== 'DRAFT' && !cleanInspector) {
      setFormError('กรุณาระบุชื่อผู้ตรวจรับงานหน้างาน (วิศวกร/โฟร์แมน)');
      return;
    }

    const dupNo = siteInspections.find(
      (i) =>
        i.id !== editingDoc?.id &&
        i.inspectionNo.trim().toLowerCase() === cleanNo.toLowerCase()
    );
    if (dupNo) {
      setFormError(`เลขที่ใบตรวจรับ "${cleanNo}" ซ้ำกับเอกสารที่มีอยู่แล้ว`);
      return;
    }

    const builtLines: SiteInspectionLine[] = [];
    for (const cLine of selectedContract.lines) {
      const qty = round2(Number(acceptedQtyMap[cLine.id] || 0));
      if (qty <= 0) continue;
      const prior = selectedPriorQtyMap[cLine.id] || 0;
      const remaining = Math.max(0, round2(cLine.contractQty - prior));
      if (qty > remaining + 0.001) {
        setFormError(
          `รายการ "${cLine.description}" กรอกปริมาณผ่าน (${formatNumber(
            qty,
            2
          )}) เกินปริมาณสัญญาคงเหลือ (${formatNumber(remaining, 2)} ${cLine.unit})`
        );
        return;
      }
      builtLines.push({
        id: `inspl-${Date.now()}-${builtLines.length + 1}`,
        subcontractLineId: cLine.id,
        itemCode: cLine.itemCode,
        description: cLine.description,
        unit: cLine.unit,
        acceptedQty: qty,
      });
    }

    if (submitMode === 'PENDING_APPROVAL' && builtLines.length === 0) {
      setFormError('กรุณาระบุปริมาณงานที่ตรวจรับผ่านอย่างน้อย 1 รายการ');
      return;
    }

    const anyQcFailed = checklist.some((c) => !c.passed);
    if (submitMode === 'PENDING_APPROVAL' && anyQcFailed) {
      setFormError(
        'มีหัวข้อ QC ที่ไม่ผ่านเกณฑ์ กรุณาแก้ไขหน้างานให้ผ่านทั้งหมดหรือบันทึกเป็น "แจ้งแก้ไข (Defect)"'
      );
      return;
    }

    if (submitMode === 'DEFECT' && !defectNoteInput.trim()) {
      setFormError('กรุณาระบุรายละเอียดจุดบกพร่อง (Defect) ที่ต้องให้ผู้รับเหมาแก้ไข');
      return;
    }

    const payload: Omit<SiteInspectionEntry, 'id' | 'createdAt' | 'version'> = {
      projectId: project.id,
      inspectionNo: cleanNo,
      inspectionDate: inspectionDate || getTodayIso(),
      subcontractId: selectedContract.id,
      contractNo: selectedContract.contractNo,
      contractor: selectedContract.contractor,
      kmRange: kmRange.trim(),
      inspectorName: cleanInspector,
      status: submitMode,
      checklist: checklist.map((c) => ({ ...c })),
      lines: builtLines,
      engineeringDocDataUrl,
      engineeringDocName,
      sitePhotos: sitePhotos.map((p) => ({
        ...p,
        caption: p.caption?.trim() || '',
      })),
      defectNote: submitMode === 'DEFECT' ? defectNoteInput.trim() : undefined,
      notes: notes.trim(),
    };

    if (editingDoc) {
      onUpdateInspection(editingDoc.id, payload);
    } else {
      onSaveInspection(payload);
    }
    setShowFormModal(false);
  };

  return (
    <div className="space-y-4">
      {/* KPI / Status Strip (Zero prices for Site role) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            รออนุมัติตรวจรับ (PM/Office)
          </div>
          <div className="text-lg font-bold text-sky-700 font-mono tabular-nums mt-0.5">
            {counts.pending}{' '}
            <span className="text-xs font-normal text-slate-500">ใบ</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            ติด Defect รอแก้ไขหน้างาน
          </div>
          <div className="text-lg font-bold text-rose-700 font-mono tabular-nums mt-0.5">
            {counts.defect}{' '}
            <span className="text-xs font-normal text-slate-500">ใบ</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            อนุมัติแล้ว (พร้อมส่งเบิก IPC)
          </div>
          <div className="text-lg font-bold text-emerald-700 font-mono tabular-nums mt-0.5">
            {counts.approved}{' '}
            <span className="text-xs font-normal text-slate-500">ใบ</span>
          </div>
        </div>
        {!showFinancials ? (
          <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex items-center gap-2 text-xs text-slate-600">
            <Lock className="w-4 h-4 text-slate-400 shrink-0" />
            <span>สิทธิ์หน้างาน: ตรวจ QC และลงปริมาณผ่าน (ซ่อนราคาต่อหน่วย)</span>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500">
              เบิกงวด IPC แล้ว / ทั้งหมด
            </div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-0.5">
              {counts.claimed} / {counts.all}{' '}
              <span className="text-xs font-normal text-slate-500">ใบ</span>
            </div>
          </div>
        )}
      </div>

      {/* Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2.5">
        <div className="inline-flex flex-wrap items-center gap-0.5 p-1 bg-slate-200/70 rounded-lg text-xs">
          {(
            [
              { id: 'ALL', label: `ทั้งหมด (${counts.all})` },
              { id: 'DRAFT', label: `แบบร่าง (${counts.draft})` },
              { id: 'PENDING_APPROVAL', label: `รอตรวจ (${counts.pending})` },
              { id: 'REVISION_REQUIRED', label: `แจ้งแก้ไข (${counts.revision})` },
              { id: 'DEFECT', label: `Defect (${counts.defect})` },
              { id: 'APPROVED', label: `พร้อมเบิกงวดผู้รับเหมา (IPC) (${counts.approved})` },
              { id: 'CLAIMED_IPC', label: `เบิกงวดแล้ว (${counts.claimed})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-2.5 py-1 font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาเลขที่ INSP / สัญญา / ผู้รับเหมา..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
          {canSubmitSiteWork && (
            <button
              type="button"
              onClick={openCreateModal}
              disabled={activeContracts.length === 0}
              title={
                activeContracts.length === 0
                  ? 'ยังไม่มีสัญญาที่สถานะใช้งานอยู่ (Active)'
                  : 'บันทึกใบตรวจรับผลงานหน้างาน'
              }
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>บันทึกตรวจรับงาน QC</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Inspection Register */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ClipboardCheck className="w-4 h-4 text-blue-700" />
            <span>ทะเบียนใบตรวจรับงานหน้างาน (Site Work Inspection &amp; QC)</span>
          </div>
          <span className="text-[11px] text-slate-500">
            แสดง {filteredInspections.length} รายการ
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-3 font-semibold">เลขที่ใบตรวจรับ / วันที่</th>
                <th className="py-2.5 px-3 font-semibold">สัญญา / ผู้รับเหมา</th>
                <th className="py-2.5 px-3 font-semibold">ช่วง กม. / ผู้ตรวจ QC</th>
                <th className="py-2.5 px-3 font-semibold">ปริมาณที่ตรวจรับผ่าน</th>
                {showFinancials && (
                  <th className="py-2.5 px-3 font-semibold text-right">
                    มูลค่างานโดยประมาณ
                  </th>
                )}
                <th className="py-2.5 px-3 font-semibold">สถานะ &amp; ผล QC</th>
                <th className="py-2.5 px-3 font-semibold text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredInspections.length === 0 ? (
                <tr>
                  <td
                    colSpan={showFinancials ? 7 : 6}
                    className="py-8 text-center text-slate-400"
                  >
                    ไม่พบใบตรวจรับงานตามเงื่อนไขที่เลือก
                  </td>
                </tr>
              ) : (
                filteredInspections.map((insp) => {
                  const st = STATUS_BADGE[insp.status];
                  const passedCount = insp.checklist.filter((c) => c.passed).length;
                  const totalQc = insp.checklist.length;
                  const estAmount = showFinancials
                    ? computeInspectionFinancialTotal(insp)
                    : 0;
                  const existingDraftIpc = draftIpcByInspectionId.get(insp.id);
                  const linkedAnyIpc = linkedIpcByInspectionId.get(insp.id);
                  const canAppendHere = canRetroAppendForDoc(insp);

                  return (
                    <tr
                      key={insp.id}
                      className={
                        insp.status === 'DEFECT'
                          ? 'bg-rose-50/35 hover:bg-rose-50/60'
                          : insp.status === 'REVISION_REQUIRED' || insp.attachmentRequestNote
                          ? 'bg-amber-50/35 hover:bg-amber-50/60'
                          : 'hover:bg-slate-50/70'
                      }
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900">
                          {insp.inspectionNo}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {formatThaiDate(insp.inspectionDate)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-mono text-[11px] font-semibold text-blue-700">
                          {insp.contractNo}
                        </div>
                        <div className="font-medium text-slate-900">
                          {insp.contractor}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="text-slate-800 font-medium">
                          {insp.kmRange || '-'}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          ผู้ตรวจ: {insp.inspectorName}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        {insp.lines.length === 0 ? (
                          <span className="text-slate-400">ยังไม่ลงยอดผ่าน (Defect)</span>
                        ) : (
                          <div className="space-y-0.5">
                            {insp.lines.map((l) => (
                              <div key={l.id} className="text-[11px] text-slate-700">
                                <span className="font-mono font-semibold text-slate-900">
                                  {formatNumber(l.acceptedQty, 2)} {l.unit}
                                </span>{' '}
                                <span className="text-slate-500">· {l.description}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      {showFinancials && (
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatCurrency(estAmount)}
                        </td>
                      )}
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded border ${
                            insp.status === 'PENDING_APPROVAL' && insp.officeReviewedBy
                              ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                              : st.cls
                          }`}
                        >
                          {insp.status === 'APPROVED' && (
                            <CheckCircle2 className="w-3 h-3" />
                          )}
                          {(insp.status === 'DEFECT' ||
                            insp.status === 'REVISION_REQUIRED') && (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          {insp.status === 'PENDING_APPROVAL'
                            ? insp.officeReviewedBy
                              ? 'Office ตรวจแล้ว · รอ Admin อนุมัติ'
                              : 'รอ Office / Admin ตรวจ'
                            : st.label}
                        </span>
                        <div className="text-[10px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>
                            QC ผ่าน {passedCount}/{totalQc} ข้อ
                            {insp.claimedIpcNo ? ` · ${insp.claimedIpcNo}` : ''}
                          </span>
                          {insp.engineeringDocDataUrl && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-medium">
                              <FileCheck2 className="w-2.5 h-2.5" /> เอกสารวิศวะ
                            </span>
                          )}
                          {(insp.sitePhotos?.length || 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200 font-mono">
                              <Camera className="w-2.5 h-2.5" /> {insp.sitePhotos?.length}/6
                            </span>
                          )}
                          {insp.attachmentRequestNote && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 font-semibold">
                              <Paperclip className="w-2.5 h-2.5" /> ขอไฟล์เพิ่ม
                            </span>
                          )}
                        </div>
                        {insp.attachmentRequestNote && (
                          <div className="text-[10px] text-amber-800 font-medium mt-0.5 max-w-xs truncate">
                            ขอเพิ่ม: {insp.attachmentRequestNote}
                          </div>
                        )}
                        {insp.status === 'REVISION_REQUIRED' && insp.revisionNote && (
                          <div className="text-[10px] text-amber-800 font-medium mt-0.5 max-w-xs truncate">
                            แจ้งแก้ไข: {insp.revisionNote}
                          </div>
                        )}
                        {insp.status === 'DEFECT' && insp.defectNote && (
                          <div className="text-[10px] text-rose-700 font-medium mt-0.5 max-w-xs truncate">
                            {insp.defectNote}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openViewingModal(insp)}
                            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border rounded ${
                              canAppendHere && insp.attachmentRequestNote
                                ? 'text-amber-900 bg-amber-50 hover:bg-amber-100 border-amber-300 font-semibold'
                                : 'text-slate-700 bg-white hover:bg-slate-100 border-slate-200'
                            }`}
                          >
                            {canAppendHere && insp.attachmentRequestNote ? (
                              <Paperclip className="w-3 h-3" />
                            ) : (
                              <Eye className="w-3 h-3" />
                            )}
                            <span>
                              {canAppendHere && insp.attachmentRequestNote
                                ? 'ดู / แนบเพิ่ม'
                                : 'ดู'}
                            </span>
                          </button>

                          {insp.status === 'PENDING_APPROVAL' && (
                            <span
                              title="ข้อมูลหลักและไฟล์เดิมถูกล็อกระหว่างรอตรวจ (แนบไฟล์เพิ่มเติมเข้าช่องว่างแบบ Append-Only ได้)"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-slate-500 bg-slate-100 border border-slate-200 rounded"
                            >
                              <Lock className="w-2.5 h-2.5" />
                              <span>ล็อกรอตรวจ</span>
                            </span>
                          )}

                          {canReviewApproval && insp.status === 'PENDING_APPROVAL' && (
                            <>
                              {role === 'office' &&
                                !insp.officeReviewedBy &&
                                onOfficeVerifyInspection && (
                                  <button
                                    type="button"
                                    onClick={() => onOfficeVerifyInspection(insp.id)}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded"
                                  >
                                    <ShieldCheck className="w-3 h-3" />
                                    <span>ผ่านตรวจเอกสาร QC</span>
                                  </button>
                                )}
                              {canFinalApprove && (
                                <button
                                  type="button"
                                  onClick={() => onApproveInspection(insp.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>อนุมัติพร้อมเบิก IPC</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  openReviewActionModal(insp, 'REQUEST_ATTACHMENT')
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded"
                              >
                                <XCircle className="w-3 h-3" />
                                <span>ขอเพิ่ม / ส่งแก้</span>
                              </button>
                            </>
                          )}

                          {canReviewApproval && insp.status === 'APPROVED' && (
                            <button
                              type="button"
                              onClick={() =>
                                openReviewActionModal(insp, 'REQUEST_ATTACHMENT')
                              }
                              title={
                                linkedAnyIpc
                                  ? `ผูกกับ ${linkedAnyIpc.docNo} แล้ว (ขอไฟล์เพิ่มแบบ Append-Only ได้)`
                                  : 'ขอเอกสารวิศวะ/ภาพถ่ายเพิ่ม หรือส่งกลับแก้ไข'
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded"
                            >
                              <Paperclip className="w-3 h-3" />
                              <span>{linkedAnyIpc ? 'ขอไฟล์เพิ่ม' : 'ขอเพิ่ม / ส่งแก้'}</span>
                            </button>
                          )}

                          {canSubmitSiteWork &&
                            (insp.status === 'DRAFT' ||
                              insp.status === 'DEFECT' ||
                              insp.status === 'REVISION_REQUIRED') && (
                              <button
                                type="button"
                                onClick={() => openEditModal(insp)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded"
                              >
                                {insp.status === 'DEFECT' ||
                                insp.status === 'REVISION_REQUIRED' ? (
                                  <RotateCcw className="w-3 h-3" />
                                ) : (
                                  <Pencil className="w-3 h-3" />
                                )}
                                <span>
                                  {insp.status === 'DEFECT' ||
                                  insp.status === 'REVISION_REQUIRED'
                                    ? 'แก้ไข & ส่งตรวจใหม่'
                                    : 'แก้ไข / ส่งตรวจ'}
                                </span>
                              </button>
                            )}

                          {showFinancials &&
                            onOpenIpcFromInspection &&
                            insp.status === 'APPROVED' &&
                            (!isReadOnly || Boolean(existingDraftIpc)) && (
                              <button
                                type="button"
                                onClick={() => onOpenIpcFromInspection(insp)}
                                title={
                                  existingDraftIpc
                                    ? `เปิดแบบร่าง ${existingDraftIpc.docNo} ที่เชื่อมใบ QC นี้ไว้แล้ว`
                                    : 'ส่งไปเปิดแบบร่างใบเบิกงวด (IPC) เพื่อดึง DED และตรวจสอบภาษีก่อนอนุมัติ'
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded"
                              >
                                <ReceiptText className="w-3 h-3" />
                                <span>
                                  {existingDraftIpc
                                    ? `เปิดร่าง ${existingDraftIpc.docNo}`
                                    : 'สร้างร่าง IPC'}
                                </span>
                              </button>
                            )}

                          {showFinancials &&
                            onOpenIpcFromInspection &&
                            insp.status === 'CLAIMED_IPC' && (
                              <button
                                type="button"
                                onClick={() => onOpenIpcFromInspection(insp)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded"
                              >
                                <ReceiptText className="w-3 h-3" />
                                <span>ดู {insp.claimedIpcNo || 'IPC'}</span>
                              </button>
                            )}

                          {!isReadOnly &&
                            (insp.status === 'DRAFT' ||
                              (role === 'admin' && insp.status !== 'CLAIMED_IPC')) && (
                              <button
                                type="button"
                                onClick={() => onDeleteInspection(insp.id)}
                                title={
                                  insp.status === 'DRAFT' ? 'ลบแบบร่างใบตรวจรับ' : 'ลบใบตรวจรับ'
                                }
                                className="p-1 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View Detail Modal + Append-Only Retroactive Upload (Strictly hides prices when !showFinancials) */}
      {liveViewingDoc && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setViewingDoc(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    ใบตรวจรับงาน {liveViewingDoc.inspectionNo}
                  </span>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${
                      STATUS_BADGE[liveViewingDoc.status].cls
                    }`}
                  >
                    {STATUS_BADGE[liveViewingDoc.status].label}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                  สัญญา {liveViewingDoc.contractNo} · {liveViewingDoc.contractor}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingDoc(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div>
                  <span className="text-slate-500">วันที่ตรวจ:</span>{' '}
                  <strong className="text-slate-900">
                    {formatThaiDate(liveViewingDoc.inspectionDate)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">ผู้ตรวจหน้างาน:</span>{' '}
                  <strong className="text-slate-900">{liveViewingDoc.inspectorName}</strong>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-500">ช่วง กม. / พื้นที่:</span>{' '}
                  <strong className="text-slate-900">
                    {liveViewingDoc.kmRange || '-'}
                  </strong>
                </div>
                {liveViewingDoc.officeReviewedBy && (
                  <div>
                    <span className="text-slate-500">Office ตรวจเบื้องต้น:</span>{' '}
                    <strong className="text-indigo-800">
                      {liveViewingDoc.officeReviewedBy}
                      {liveViewingDoc.officeReviewedAt
                        ? ` (${formatThaiDate(liveViewingDoc.officeReviewedAt)})`
                        : ''}
                    </strong>
                  </div>
                )}
                {liveViewingDoc.approvedBy && (
                  <div>
                    <span className="text-slate-500">ผู้อนุมัติพร้อมเบิก IPC:</span>{' '}
                    <strong className="text-emerald-800">
                      {liveViewingDoc.approvedBy}
                      {liveViewingDoc.approvedAt
                        ? ` (${formatThaiDate(liveViewingDoc.approvedAt)})`
                        : ''}
                    </strong>
                  </div>
                )}
              </div>

              {liveViewingDoc.attachmentRequestNote && (
                <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg text-amber-950 space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>คำขอแนบเอกสาร/ภาพถ่ายเพิ่มเติม (ไม่กระทบยอดหรือสถานะงานเดิม)</span>
                  </div>
                  <div>{liveViewingDoc.attachmentRequestNote}</div>
                  {(liveViewingDoc.attachmentRequestedBy ||
                    liveViewingDoc.attachmentRequestedAt) && (
                    <div className="text-[10px] text-amber-700">
                      ขอโดย {liveViewingDoc.attachmentRequestedBy || '-'}
                      {liveViewingDoc.attachmentRequestedAt
                        ? ` เมื่อ ${formatThaiDate(liveViewingDoc.attachmentRequestedAt)}`
                        : ''}
                    </div>
                  )}
                </div>
              )}

              {!liveViewingDoc.attachmentRequestNote &&
                liveViewingDoc.attachmentRequestResolvedAt && (
                  <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-900 text-[11px] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      แนบไฟล์เพิ่มเติมตามคำขอแล้วเมื่อ{' '}
                      {formatThaiDate(liveViewingDoc.attachmentRequestResolvedAt)}
                    </span>
                  </div>
                )}

              {liveViewingDoc.revisionNote && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900">
                  <strong>ข้อมูลที่ถูกแจ้งให้แก้ไข:</strong> {liveViewingDoc.revisionNote}
                </div>
              )}

              {liveViewingDoc.defectNote && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-900">
                  <strong>จุดที่ต้องแก้ไข (Defect):</strong> {liveViewingDoc.defectNote}
                </div>
              )}

              <div>
                <div className="font-semibold text-slate-800 mb-1.5">
                  รายการตรวจสอบคุณภาพ (QC Checklist)
                </div>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {liveViewingDoc.checklist.map((c) => (
                    <div
                      key={c.id}
                      className="px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <span className="text-slate-800">{c.label}</span>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${
                          c.passed
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}
                      >
                        {c.passed ? 'ผ่าน' : 'ไม่ผ่าน'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="font-semibold text-slate-800 mb-1.5">
                  ปริมาณงานที่ตรวจรับผ่าน
                </div>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2 px-3">รายการงาน</th>
                        <th className="py-2 px-3 text-center">หน่วย</th>
                        <th className="py-2 px-3 text-right">ปริมาณผ่าน QC</th>
                        {showFinancials && (
                          <th className="py-2 px-3 text-right">มูลค่างาน</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {liveViewingDoc.lines.map((l) => {
                        const cLine = contractById
                          .get(liveViewingDoc.subcontractId)
                          ?.lines.find((cl) => cl.id === l.subcontractLineId);
                        const lineVal = round2(
                          Number(l.acceptedQty || 0) * Number(cLine?.unitPrice || 0)
                        );
                        return (
                          <tr key={l.id}>
                            <td className="py-2 px-3 font-medium text-slate-900">
                              {l.description}
                            </td>
                            <td className="py-2 px-3 text-center">{l.unit}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                              {formatNumber(l.acceptedQty, 2)}
                            </td>
                            {showFinancials && (
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                                {formatCurrency(lineVal)}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Existing Attachments Preview (Immutable once submitted) */}
              {(liveViewingDoc.engineeringDocDataUrl ||
                (liveViewingDoc.sitePhotos && liveViewingDoc.sitePhotos.length > 0)) && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-slate-800">
                      เอกสารวิศวะ &amp; ภาพถ่ายหน้างานประกอบการตรวจรับ
                    </div>
                    {(liveViewingDoc.status === 'PENDING_APPROVAL' ||
                      liveViewingDoc.status === 'APPROVED' ||
                      liveViewingDoc.status === 'CLAIMED_IPC') && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200 rounded">
                        <Lock className="w-2.5 h-2.5" />
                        <span>ล็อกหลักฐานเดิม (ห้ามลบ/เขียนทับ)</span>
                      </span>
                    )}
                  </div>

                  {liveViewingDoc.engineeringDocDataUrl && (
                    <div className="border border-slate-200 rounded-lg p-3 bg-slate-50 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          const gallery = [
                            {
                              src: liveViewingDoc.engineeringDocDataUrl!,
                              title: `เอกสารวิศวะ · ${liveViewingDoc.inspectionNo}`,
                              subtitle:
                                liveViewingDoc.engineeringDocName ||
                                'เอกสารประกอบงานวิศวกรรม',
                            },
                            ...(liveViewingDoc.sitePhotos || []).map((p, idx) => ({
                              src: p.dataUrl,
                              title: `ภาพถ่ายหน้างาน #${idx + 1} · ${liveViewingDoc.inspectionNo}`,
                              subtitle: p.caption || p.fileName,
                            })),
                          ];
                          setLightboxState({ items: gallery, index: 0 });
                        }}
                        className="flex items-center gap-3 text-left group min-w-0 flex-1"
                      >
                        <ResolvedAttachmentImage
                          src={liveViewingDoc.engineeringDocDataUrl}
                          alt={liveViewingDoc.engineeringDocName || 'เอกสารวิศวะ'}
                          className="w-16 h-16 object-cover rounded border border-slate-300 bg-white shrink-0 group-hover:ring-2 group-hover:ring-blue-500"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-indigo-800 flex flex-wrap items-center gap-1.5">
                            <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                            <span>เอกสารวิศวะ / ผลเทส / ใบ Request</span>
                            {liveViewingDoc.engineeringDocIsRetroactive && (
                              <span className="px-1.5 py-0.2 text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded">
                                แนบเพิ่มย้อนหลัง
                                {liveViewingDoc.engineeringDocUploadedAt
                                  ? ` · ${formatThaiDate(
                                      liveViewingDoc.engineeringDocUploadedAt
                                    )}`
                                  : ''}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-slate-600 truncate mt-0.5">
                            {liveViewingDoc.engineeringDocName || 'engineering-doc.jpg'}
                          </div>
                          <div className="text-[10px] text-blue-700 mt-0.5 group-hover:underline">
                            คลิกเพื่อขยายดูภาพเต็มจอ
                          </div>
                        </div>
                      </button>
                    </div>
                  )}

                  {liveViewingDoc.sitePhotos && liveViewingDoc.sitePhotos.length > 0 && (
                    <div>
                      <div className="text-[11px] font-medium text-slate-600 mb-1.5">
                        ภาพถ่ายหน้างาน ({liveViewingDoc.sitePhotos.length}/{MAX_SITE_PHOTOS}{' '}
                        ภาพ)
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {liveViewingDoc.sitePhotos.map((photo, idx) => (
                          <button
                            key={photo.id}
                            type="button"
                            onClick={() => {
                              const gallery = [
                                ...(liveViewingDoc.engineeringDocDataUrl
                                  ? [
                                      {
                                        src: liveViewingDoc.engineeringDocDataUrl,
                                        title: `เอกสารวิศวะ · ${liveViewingDoc.inspectionNo}`,
                                        subtitle: liveViewingDoc.engineeringDocName,
                                      },
                                    ]
                                  : []),
                                ...(liveViewingDoc.sitePhotos || []).map((p, pIdx) => ({
                                  src: p.dataUrl,
                                  title: `ภาพถ่ายหน้างาน #${pIdx + 1} · ${liveViewingDoc.inspectionNo}`,
                                  subtitle: p.caption || p.fileName,
                                })),
                              ];
                              const offset = liveViewingDoc.engineeringDocDataUrl ? 1 : 0;
                              setLightboxState({ items: gallery, index: offset + idx });
                            }}
                            className="border border-slate-200 rounded-lg overflow-hidden bg-white hover:border-blue-500 text-left group relative"
                          >
                            <div className="aspect-[4/3] bg-slate-100 overflow-hidden relative">
                              <ResolvedAttachmentImage
                                src={photo.dataUrl}
                                alt={photo.caption || photo.fileName}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                              {photo.isRetroactive && (
                                <span className="absolute top-1 right-1 px-1.5 py-0.2 rounded bg-amber-600/90 text-white text-[9px] font-semibold">
                                  แนบย้อนหลัง
                                </span>
                              )}
                            </div>
                            <div className="px-2 py-1.5 bg-slate-50 border-t border-slate-100">
                              <div className="text-[10px] font-medium text-slate-800 truncate">
                                #{idx + 1} {photo.caption || photo.fileName}
                              </div>
                              {photo.isRetroactive && photo.uploadedAt && (
                                <div className="text-[9px] text-amber-800 truncate">
                                  เพิ่ม {formatThaiDate(photo.uploadedAt)}
                                  {photo.uploadedByRole ? ` (${photo.uploadedByRole})` : ''}
                                </div>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Append-Only Retroactive Upload Panel (only empty slots, never overwrites/deletes existing) */}
              {canRetroAppendForDoc(liveViewingDoc) && (
                <div className="border border-blue-200 bg-blue-50/50 rounded-lg p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-blue-950 flex items-center gap-1.5">
                        <Paperclip className="w-3.5 h-3.5 text-blue-700" />
                        <span>
                          แนบเอกสารวิศวะ / ภาพถ่ายเพิ่มเติมย้อนหลัง (Append-Only)
                        </span>
                      </div>
                      <div className="text-[11px] text-blue-800 mt-0.5">
                        เพิ่มได้เฉพาะช่องที่ยังว่างโดยไม่กระทบตัวเลขที่ตรวจรับและไฟล์เดิมที่ล็อกไว้แล้ว
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-white border border-blue-200 text-blue-800 font-mono text-[10px] font-semibold">
                      ภาพถ่าย{' '}
                      {(liveViewingDoc.sitePhotos?.length || 0) + retroNewPhotos.length}/
                      {MAX_SITE_PHOTOS}
                    </span>
                  </div>

                  {retroSavedNotice && (
                    <div className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded text-[11px] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{retroSavedNotice}</span>
                    </div>
                  )}
                  {retroAttachError && (
                    <div className="px-3 py-1.5 bg-amber-50 border border-amber-200 text-amber-900 rounded text-[11px]">
                      {retroAttachError}
                    </div>
                  )}

                  <input
                    ref={retroEngInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void handleRetroUploadEngineeringDoc(f);
                    }}
                  />
                  <input
                    ref={retroPhotosInputRef}
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const list = e.target.files;
                      void handleRetroUploadSitePhotos(
                        list,
                        liveViewingDoc.sitePhotos?.length || 0
                      );
                      e.target.value = '';
                    }}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {!liveViewingDoc.engineeringDocDataUrl && (
                      <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-2">
                        <div className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                          <FileCheck2 className="w-3.5 h-3.5 text-indigo-700" />
                          <span>เอกสารวิศวะ / ผลเทส (ยังว่าง)</span>
                        </div>
                        {retroEngDocDataUrl ? (
                          <div className="space-y-1.5">
                            <ResolvedAttachmentImage
                              src={retroEngDocDataUrl}
                              alt={retroEngDocName || 'เอกสารวิศวะ'}
                              className="w-full h-24 object-cover rounded border border-slate-200"
                            />
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-mono text-slate-600 truncate">
                                {retroEngDocName}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setRetroEngDocDataUrl(undefined);
                                  setRetroEngDocName(undefined);
                                }}
                                className="text-[10px] text-rose-600 hover:underline shrink-0"
                              >
                                ยกเลิกไฟล์นี้
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={retroAttachBusy}
                            onClick={() => retroEngInputRef.current?.click()}
                            className="w-full py-3.5 px-2 flex flex-col items-center justify-center gap-1 text-slate-600 bg-slate-50 hover:bg-slate-100 border border-dashed border-slate-300 rounded-lg disabled:opacity-50"
                          >
                            <ImagePlus className="w-4 h-4 text-indigo-600" />
                            <span className="text-[11px] font-medium">
                              {retroAttachBusy
                                ? 'กำลังประมวลผล...'
                                : 'แนบผลเทส / เอกสารวิศวะเพิ่ม'}
                            </span>
                          </button>
                        )}
                      </div>
                    )}

                    {liveViewingDoc.status !== 'CLAIMED_IPC' &&
                      (liveViewingDoc.sitePhotos?.length || 0) < MAX_SITE_PHOTOS && (
                        <div
                          className={`bg-white border border-slate-200 rounded-lg p-2.5 space-y-2 ${
                            liveViewingDoc.engineeringDocDataUrl ? 'sm:col-span-2' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                              <Camera className="w-3.5 h-3.5 text-blue-700" />
                              <span>
                                เพิ่มภาพถ่ายหน้างาน (ว่างอีก{' '}
                                {MAX_SITE_PHOTOS -
                                  ((liveViewingDoc.sitePhotos?.length || 0) +
                                    retroNewPhotos.length)}{' '}
                                ภาพ)
                              </span>
                            </span>
                            {(liveViewingDoc.sitePhotos?.length || 0) +
                              retroNewPhotos.length <
                              MAX_SITE_PHOTOS && (
                              <button
                                type="button"
                                disabled={retroAttachBusy}
                                onClick={() => retroPhotosInputRef.current?.click()}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded"
                              >
                                <Plus className="w-3 h-3" />
                                <span>เลือกภาพเพิ่ม</span>
                              </button>
                            )}
                          </div>

                          {retroNewPhotos.length === 0 ? (
                            <button
                              type="button"
                              disabled={retroAttachBusy}
                              onClick={() => retroPhotosInputRef.current?.click()}
                              className="w-full py-3.5 px-2 flex flex-col items-center justify-center gap-1 text-slate-600 bg-slate-50 hover:bg-slate-100 border border-dashed border-slate-300 rounded-lg disabled:opacity-50"
                            >
                              <Camera className="w-4 h-4 text-blue-600" />
                              <span className="text-[11px] font-medium">
                                {retroAttachBusy
                                  ? 'กำลังบีบอัดรูปภาพ...'
                                  : 'คลิกเพิ่มภาพถ่ายหน้างานย้อนหลัง'}
                              </span>
                            </button>
                          ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {retroNewPhotos.map((p, idx) => (
                                <div
                                  key={p.id}
                                  className="border border-slate-200 rounded overflow-hidden bg-slate-50"
                                >
                                  <div className="relative aspect-[4/3]">
                                    <ResolvedAttachmentImage
                                      src={p.dataUrl}
                                      alt={p.fileName}
                                      className="w-full h-full object-cover"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRetroNewPhotos((prev) =>
                                          prev.filter((x) => x.id !== p.id)
                                        )
                                      }
                                      className="absolute top-1 right-1 p-0.5 rounded bg-white/90 text-rose-600"
                                      title="เอาภาพร่างนี้ออก"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                  <input
                                    type="text"
                                    value={p.caption || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setRetroNewPhotos((prev) =>
                                        prev.map((x) =>
                                          x.id === p.id ? { ...x, caption: val } : x
                                        )
                                      );
                                    }}
                                    placeholder={`คำบรรยายภาพใหม่ #${idx + 1}`}
                                    className="w-full px-1.5 py-1 text-[10px] bg-white border-t border-slate-200 focus:outline-none"
                                  />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                  </div>

                  {(retroEngDocDataUrl || retroNewPhotos.length > 0) && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={retroAttachBusy}
                        onClick={handleSaveRetroAttachments}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-40"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>บันทึกไฟล์แนบเพิ่มเติม</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {liveViewingDoc.notes && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-700">
                  <strong>หมายเหตุ:</strong> {liveViewingDoc.notes}
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 flex flex-wrap justify-between items-center gap-2 bg-slate-50">
              <div className="flex items-center gap-2">
                {canReviewApproval &&
                  (liveViewingDoc.status === 'PENDING_APPROVAL' ||
                    liveViewingDoc.status === 'APPROVED') && (
                    <button
                      type="button"
                      onClick={() =>
                        openReviewActionModal(liveViewingDoc, 'REQUEST_ATTACHMENT')
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>
                        {linkedIpcByInspectionId.get(liveViewingDoc.id)
                          ? 'ขอแนบไฟล์เพิ่ม'
                          : 'ขอเพิ่มไฟล์ / แจ้งแก้ไข'}
                      </span>
                    </button>
                  )}
              </div>
              <div className="flex items-center gap-2">
                {showFinancials &&
                  onOpenIpcFromInspection &&
                  (liveViewingDoc.status === 'APPROVED' ||
                    liveViewingDoc.status === 'CLAIMED_IPC') &&
                  (!isReadOnly ||
                    liveViewingDoc.status === 'CLAIMED_IPC' ||
                    Boolean(draftIpcByInspectionId.get(liveViewingDoc.id))) && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = liveViewingDoc;
                        setViewingDoc(null);
                        onOpenIpcFromInspection(target);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                    >
                      <ReceiptText className="w-3.5 h-3.5" />
                      <span>
                        {liveViewingDoc.status === 'CLAIMED_IPC'
                          ? `เปิดดู ${liveViewingDoc.claimedIpcNo || 'IPC'}`
                          : draftIpcByInspectionId.get(liveViewingDoc.id)
                          ? `เปิดร่าง ${draftIpcByInspectionId.get(liveViewingDoc.id)?.docNo}`
                          : 'ส่งไปสร้างร่าง IPC'}
                      </span>
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setViewingDoc(null)}
                  className="px-4 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  ปิด
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Inspection Modal */}
      {showFormModal && canSubmitSiteWork && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setShowFormModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingDoc
                  ? `แก้ไข / ส่งตรวจใหม่ (${editingDoc.inspectionNo})`
                  : 'บันทึกใบตรวจรับผลงานหน้างาน (QC Inspection)'}
              </h3>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {editingDoc?.status === 'REVISION_REQUIRED' && editingDoc.revisionNote && (
                <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg">
                  <strong>แจ้งแก้ไขข้อมูล/รูปถ่าย:</strong> {editingDoc.revisionNote}
                </div>
              )}
              {editingDoc?.status === 'DEFECT' && editingDoc.defectNote && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-900 rounded-lg">
                  <strong>จุดที่ต้องแก้ไข (Defect):</strong> {editingDoc.defectNote}
                </div>
              )}
              {editingDoc?.attachmentRequestNote && (
                <div className="p-3 bg-amber-50 border border-amber-300 text-amber-950 rounded-lg">
                  <strong>คำขอแนบไฟล์เพิ่มเติม:</strong> {editingDoc.attachmentRequestNote}
                </div>
              )}
              {formError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    เลขที่ใบตรวจรับ <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={inspectionNo}
                    onChange={(e) => setInspectionNo(e.target.value)}
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    วันที่ตรวจรับงาน <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={inspectionDate}
                    onChange={(e) => setInspectionDate(e.target.value)}
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    ผู้ตรวจรับหน้างาน <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={inspectorName}
                    onChange={(e) => setInspectorName(e.target.value)}
                    placeholder="เช่น วิศวกรสนาม / โฟร์แมน"
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    เลือกสัญญาผู้รับเหมา <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={subcontractId}
                    onChange={(e) => handleSelectContract(e.target.value)}
                    disabled={Boolean(editingDoc)}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                  >
                    <option value="">-- เลือกสัญญา --</option>
                    {activeContracts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.contractNo} · {c.contractor}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    ช่วง กม. / จุดตรวจงานรอบนี้
                  </label>
                  <input
                    type="text"
                    value={kmRange}
                    onChange={(e) => setKmRange(e.target.value)}
                    placeholder="เช่น กม.14+500 - กม.15+200"
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Quantity Verification Table (No prices for Site!) */}
              {selectedContract && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <span className="font-semibold text-slate-800">
                      ปริมาณงานที่ตรวจรับผ่าน ({selectedContract.title})
                    </span>
                    <span className="text-[11px] text-slate-500">
                      ระบบคุมยอดไม่ให้ตรวจเกินปริมาณสัญญาคงเหลือ
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50/70 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-3">รายการงานตามสัญญา</th>
                          <th className="py-2 px-2 text-center">หน่วย</th>
                          <th className="py-2 px-2 text-right">ปริมาณสัญญา</th>
                          <th className="py-2 px-2 text-right">ตรวจรับสะสมเดิม</th>
                          <th className="py-2 px-2 text-right">คงเหลือสูงสุด</th>
                          <th className="py-2 px-3 text-right w-36">
                            ปริมาณผ่านรอบนี้
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedContract.lines.map((cLine) => {
                          const prior = selectedPriorQtyMap[cLine.id] || 0;
                          const remaining = Math.max(
                            0,
                            round2(cLine.contractQty - prior)
                          );
                          const currVal = acceptedQtyMap[cLine.id] ?? 0;
                          const isOver = currVal > remaining + 0.001;
                          return (
                            <tr key={cLine.id}>
                              <td className="py-2 px-3 font-medium text-slate-900">
                                <div>{cLine.description}</div>
                                {cLine.itemCode && (
                                  <div className="text-[10px] font-mono text-slate-500">
                                    {cLine.itemCode}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-2 text-center">{cLine.unit}</td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums">
                                {formatNumber(cLine.contractQty, 2)}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-500">
                                {formatNumber(prior, 2)}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-blue-700">
                                {formatNumber(remaining, 2)}
                              </td>
                              <td className="py-2 px-3">
                                <input
                                  type="number"
                                  min="0"
                                  max={remaining}
                                  step="0.01"
                                  value={currVal || ''}
                                  onChange={(e) => {
                                    const nextVal = Number(e.target.value || 0);
                                    setAcceptedQtyMap((prev) => ({
                                      ...prev,
                                      [cLine.id]: nextVal,
                                    }));
                                  }}
                                  placeholder="0.00"
                                  className={`w-full h-8 px-2 border rounded text-right font-mono ${
                                    isOver
                                      ? 'border-rose-500 bg-rose-50 text-rose-800'
                                      : 'border-slate-300'
                                  }`}
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* QC Checklist */}
              <div>
                <div className="font-semibold text-slate-800 mb-1.5">
                  แบบตรวจประเมินคุณภาพหน้างาน (QC Checklist)
                </div>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {checklist.map((item) => (
                    <div
                      key={item.id}
                      className="px-3 py-2 flex items-center justify-between gap-3"
                    >
                      <span className="text-slate-800">{item.label}</span>
                      <div className="inline-flex rounded-md border border-slate-200 p-0.5 bg-slate-50 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setChecklist((prev) =>
                              prev.map((c) =>
                                c.id === item.id ? { ...c, passed: true } : c
                              )
                            )
                          }
                          className={`px-2.5 py-0.5 text-[11px] font-medium rounded ${
                            item.passed
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          ผ่าน
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setChecklist((prev) =>
                              prev.map((c) =>
                                c.id === item.id ? { ...c, passed: false } : c
                              )
                            )
                          }
                          className={`px-2.5 py-0.5 text-[11px] font-medium rounded ${
                            !item.passed
                              ? 'bg-rose-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          ไม่ผ่าน
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Attachments: Engineering Doc + 4-6 Site Photos (Optional) */}
              <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                      <Camera className="w-4 h-4 text-blue-700" />
                      <span>เอกสารวิศวะ &amp; ภาพถ่ายหน้างาน (ไม่บังคับ — แนบเท่าที่มีได้)</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      บีบอัดภาพอัตโนมัติ (JPG, PNG, WEBP) · หลังส่งตรวจไฟล์เดิมจะถูกล็อกห้ามลบ/แก้ทับ (แนบเพิ่มเข้าช่องว่างย้อนหลังแบบ Append-Only ได้)
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold border ${
                      sitePhotos.length >= 4
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    ภาพถ่าย {sitePhotos.length}/{MAX_SITE_PHOTOS}
                  </span>
                </div>

                {attachError && (
                  <div className="px-3 py-1.5 bg-amber-50 border border-amber-200 text-amber-900 rounded text-[11px]">
                    {attachError}
                  </div>
                )}

                <input
                  ref={engDocInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleUploadEngineeringDoc(f);
                  }}
                />
                <input
                  ref={sitePhotosInputRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const list = e.target.files;
                    void handleUploadSitePhotos(list);
                    e.target.value = '';
                  }}
                />

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  {/* Engineering Doc slot */}
                  <div className="md:col-span-4 bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                      <FileCheck2 className="w-3.5 h-3.5 text-indigo-700" />
                      <span>1. เอกสารวิศวะ / ผลเทส (1 ไฟล์)</span>
                    </div>
                    {engineeringDocDataUrl ? (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxState({
                              items: [
                                {
                                  src: engineeringDocDataUrl,
                                  title: `เอกสารวิศวะ · ${inspectionNo || 'ร่าง'}`,
                                  subtitle: engineeringDocName,
                                },
                              ],
                              index: 0,
                            })
                          }
                          className="block w-full aspect-[4/3] bg-slate-100 rounded border border-slate-200 overflow-hidden hover:opacity-90"
                        >
                          <ResolvedAttachmentImage
                            src={engineeringDocDataUrl}
                            alt={engineeringDocName || 'เอกสารวิศวะ'}
                            className="w-full h-full object-cover"
                          />
                        </button>
                        <div className="text-[10px] font-mono text-slate-500 truncate">
                          {engineeringDocName || 'engineering-doc.jpg'}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={attachBusy}
                            onClick={() => engDocInputRef.current?.click()}
                            className="flex-1 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded"
                          >
                            เปลี่ยนไฟล์
                          </button>
                          <button
                            type="button"
                            disabled={attachBusy}
                            onClick={() => {
                              setEngineeringDocDataUrl(undefined);
                              setEngineeringDocName(undefined);
                            }}
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded border border-rose-200"
                            title="ลบเอกสารวิศวะ"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={attachBusy}
                        onClick={() => engDocInputRef.current?.click()}
                        className="w-full py-6 px-3 flex flex-col items-center justify-center gap-1.5 text-slate-600 bg-slate-50 hover:bg-slate-100 border border-dashed border-slate-300 rounded-lg disabled:opacity-50"
                      >
                        <ImagePlus className="w-5 h-5 text-indigo-600" />
                        <span className="text-[11px] font-medium text-center">
                          {attachBusy ? 'กำลังประมวลผล...' : 'แนบใบ Request / ผลเทสวิศวะ'}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Site Photos grid (4-6 photos) */}
                  <div className="md:col-span-8 bg-white border border-slate-200 rounded-lg p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                        <Camera className="w-3.5 h-3.5 text-blue-700" />
                        <span>2. ภาพถ่ายหน้างาน (แนะนำ 4–6 ภาพ · สูงสุด {MAX_SITE_PHOTOS} ภาพ)</span>
                      </span>
                      {sitePhotos.length < MAX_SITE_PHOTOS && (
                        <button
                          type="button"
                          disabled={attachBusy}
                          onClick={() => sitePhotosInputRef.current?.click()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded disabled:opacity-50"
                        >
                          <Plus className="w-3 h-3" />
                          <span>เพิ่มภาพถ่าย</span>
                        </button>
                      )}
                    </div>

                    {sitePhotos.length === 0 ? (
                      <button
                        type="button"
                        disabled={attachBusy}
                        onClick={() => sitePhotosInputRef.current?.click()}
                        className="w-full py-6 px-3 flex flex-col items-center justify-center gap-1.5 text-slate-600 bg-slate-50 hover:bg-slate-100 border border-dashed border-slate-300 rounded-lg disabled:opacity-50"
                      >
                        <Camera className="w-5 h-5 text-blue-600" />
                        <span className="text-[11px] font-medium">
                          {attachBusy
                            ? 'กำลังบีบอัดรูปภาพ...'
                            : 'คลิกเลือกภาพหน้างาน (เลือกได้ครั้งละหลายภาพ สูงสุด 6 ภาพ)'}
                        </span>
                      </button>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {sitePhotos.map((photo, idx) => (
                          <div
                            key={photo.id}
                            className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50 flex flex-col"
                          >
                            <div className="relative aspect-[4/3] bg-slate-100">
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxState({
                                    items: sitePhotos.map((p, pIdx) => ({
                                      src: p.dataUrl,
                                      title: `ภาพหน้างาน #${pIdx + 1} · ${inspectionNo || 'ร่าง'}`,
                                      subtitle: p.caption || p.fileName,
                                    })),
                                    index: idx,
                                  })
                                }
                                className="w-full h-full block"
                              >
                                <ResolvedAttachmentImage
                                  src={photo.dataUrl}
                                  alt={photo.caption || photo.fileName}
                                  className="w-full h-full object-cover"
                                />
                              </button>
                              <span className="absolute top-1 left-1 px-1.5 py-0.2 rounded bg-slate-900/70 text-white text-[10px] font-mono">
                                #{idx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setSitePhotos((prev) =>
                                    prev.filter((p) => p.id !== photo.id)
                                  )
                                }
                                title="ลบภาพนี้"
                                className="absolute top-1 right-1 p-1 rounded bg-white/90 text-rose-600 hover:bg-rose-50 shadow-2xs"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                            <input
                              type="text"
                              value={photo.caption || ''}
                              onChange={(e) => {
                                const nextCap = e.target.value;
                                setSitePhotos((prev) =>
                                  prev.map((p) =>
                                    p.id === photo.id ? { ...p, caption: nextCap } : p
                                  )
                                );
                              }}
                              placeholder="คำบรรยายภาพ (ถ้ามี)..."
                              className="w-full px-2 py-1 text-[10px] bg-white border-t border-slate-200 focus:outline-none focus:bg-blue-50/40"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    หมายเหตุงานหน้างาน
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="เช่น ผลเทสลูกปูนผ่าน 28 วัน, ส่งมอบงานช่วงที่ 1"
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    รายละเอียดจุดแก้ไข (กรอกเฉพาะกรณีไม่ผ่าน QC / Defect)
                  </label>
                  <input
                    type="text"
                    value={defectNoteInput}
                    onChange={(e) => setDefectNoteInput(e.target.value)}
                    placeholder="ระบุจุดที่ต้องแก้ไขหน้างาน..."
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 flex flex-wrap justify-between items-center gap-2 bg-slate-50">
              <span className="text-[11px] text-slate-500">
                * หากกด <strong>ส่งตรวจ</strong> แล้ว เอกสารจะถูกล็อกห้ามแก้ไขระหว่างรอ Office / Admin ตรวจ
              </span>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="px-3.5 py-2 text-slate-700 border border-slate-300 bg-white rounded-lg hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={attachBusy}
                  onClick={() => handleSubmitForm('DRAFT')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg disabled:opacity-40"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>บันทึกแบบร่าง (Draft)</span>
                </button>
                <button
                  type="button"
                  disabled={attachBusy}
                  onClick={() => handleSubmitForm('DEFECT')}
                  className="px-3.5 py-2 font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg disabled:opacity-40"
                >
                  บันทึกติด Defect
                </button>
                <button
                  type="button"
                  disabled={attachBusy}
                  onClick={() => handleSubmitForm('PENDING_APPROVAL')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>ส่งตรวจ (ล็อกเอกสาร)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Unified Review Action Modal (Office / Admin: Request Attachment / Revision / Defect) */}
      {reviewTargetDoc && canReviewApproval && (() => {
        const linkedIpc = linkedIpcByInspectionId.get(reviewTargetDoc.id);
        const canSendBackFullDoc = !linkedIpc;
        return (
          <div
            className="fixed inset-0 z-[60] bg-slate-900/50 flex items-center justify-center p-4"
            onClick={() => setReviewTargetDoc(null)}
          >
            <div
              className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl overflow-hidden text-xs"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    ขอไฟล์เพิ่ม / แจ้งแก้ไข · {reviewTargetDoc.inspectionNo}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    เลือกประเภทการดำเนินการให้ตรงกับปัญหาจริง เพื่อคงความถูกต้องของประวัติตรวจรับ
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewTargetDoc(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3.5">
                <div className="space-y-2">
                  <label
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      reviewActionMode === 'REQUEST_ATTACHMENT'
                        ? 'bg-amber-50 border-amber-300'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="qcReviewActionMode"
                      checked={reviewActionMode === 'REQUEST_ATTACHMENT'}
                      onChange={() => setReviewActionMode('REQUEST_ATTACHMENT')}
                      className="mt-0.5"
                    />
                    <div>
                      <div className="font-semibold text-slate-900">
                        1. ขอเพิ่มเอกสารวิศวะ / ภาพถ่าย (Append-Only)
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">
                        ไม่เปลี่ยนสถานะงาน ไม่รีเซ็ตผลตรวจ และล็อกตัวเลขเดิมไว้ (เช่น ขอรูปจุดเทเพิ่ม หรือรอผลเทส 28 วัน)
                      </div>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border transition-colors ${
                      !canSendBackFullDoc
                        ? 'bg-slate-50 border-slate-200 opacity-55 cursor-not-allowed'
                        : reviewActionMode === 'REVISION_REQUIRED'
                        ? 'bg-amber-50 border-amber-300 cursor-pointer'
                        : 'bg-white border-slate-200 hover:bg-slate-50 cursor-pointer'
                    }`}
                  >
                    <input
                      type="radio"
                      name="qcReviewActionMode"
                      disabled={!canSendBackFullDoc}
                      checked={reviewActionMode === 'REVISION_REQUIRED'}
                      onChange={() => setReviewActionMode('REVISION_REQUIRED')}
                      className="mt-0.5"
                    />
                    <div>
                      <div className="font-semibold text-slate-900">
                        2. แจ้งแก้ไขข้อมูล / รูปเดิมผิด (Revision)
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">
                        ส่งกลับให้แก้ปริมาณ ช่วง กม. หรือเปลี่ยนรูปที่แนบผิด (ไม่ตีตราว่างานหน้างานเสีย)
                      </div>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border transition-colors ${
                      !canSendBackFullDoc
                        ? 'bg-slate-50 border-slate-200 opacity-55 cursor-not-allowed'
                        : reviewActionMode === 'DEFECT'
                        ? 'bg-rose-50 border-rose-300 cursor-pointer'
                        : 'bg-white border-slate-200 hover:bg-slate-50 cursor-pointer'
                    }`}
                  >
                    <input
                      type="radio"
                      name="qcReviewActionMode"
                      disabled={!canSendBackFullDoc}
                      checked={reviewActionMode === 'DEFECT'}
                      onChange={() => setReviewActionMode('DEFECT')}
                      className="mt-0.5"
                    />
                    <div>
                      <div className="font-semibold text-rose-900">
                        3. แจ้งแก้ไขงานหน้างาน (Defect)
                      </div>
                      <div className="text-[11px] text-rose-700 mt-0.5">
                        ตัวงานก่อสร้างไม่ผ่าน QC ต้องซ่อมแซมหน้างานจริงก่อนตรวจรับใหม่
                      </div>
                    </div>
                  </label>
                </div>

                {!canSendBackFullDoc && linkedIpc && (
                  <div className="p-2.5 bg-slate-100 border border-slate-200 rounded-lg text-[11px] text-slate-700">
                    * ใบ QC นี้ถูกดึงเข้าใบเบิกงวด <strong>{linkedIpc.docNo}</strong> แล้ว จึงขอเพิ่มเฉพาะไฟล์แนบได้เท่านั้น (หากต้องการแก้ไขข้อมูลหลักหรือตี Defect กรุณานำออกจากร่าง IPC ก่อน)
                  </div>
                )}

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {reviewActionMode === 'REQUEST_ATTACHMENT'
                      ? 'ระบุเอกสารวิศวะ / ภาพถ่ายที่ต้องการให้แนบเพิ่ม'
                      : reviewActionMode === 'REVISION_REQUIRED'
                      ? 'ระบุข้อมูลหรือรูปภาพที่ต้องแก้ไข'
                      : 'ระบุจุดบกพร่องหน้างาน (Defect) ที่ต้องแก้ไขก่อนอนุมัติ'}
                  </label>
                  <textarea
                    rows={3}
                    value={reviewReasonText}
                    onChange={(e) => setReviewReasonText(e.target.value)}
                    placeholder={
                      reviewActionMode === 'REQUEST_ATTACHMENT'
                        ? 'เช่น ขอภาพมุมกว้างหลังเทช่วง กม.14+800 เพิ่ม 2 รูป และแนบผลกดลูกปูน 28 วัน'
                        : reviewActionMode === 'REVISION_REQUIRED'
                        ? 'เช่น ลงช่วง กม. ผิดหรือแนบรูปสลับแปลง กรุณาแก้ไขและส่งตรวจใหม่'
                        : 'เช่น ผิวคอนกรีตมีรอยแตกร้าวช่วง กม.16+400 ให้สกัดซ่อมก่อน'
                    }
                    className="w-full p-2.5 border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setReviewTargetDoc(null)}
                    className="px-3.5 py-1.5 text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    disabled={!reviewReasonText.trim()}
                    onClick={() => {
                      const cleanReason = reviewReasonText.trim();
                      if (!cleanReason) return;
                      if (
                        reviewActionMode === 'REQUEST_ATTACHMENT' &&
                        onRequestInspectionAttachment
                      ) {
                        onRequestInspectionAttachment(reviewTargetDoc.id, cleanReason);
                      } else if (
                        reviewActionMode === 'REVISION_REQUIRED' &&
                        onRequestInspectionRevision
                      ) {
                        onRequestInspectionRevision(reviewTargetDoc.id, cleanReason);
                      } else if (reviewActionMode === 'DEFECT') {
                        onMarkDefectInspection(reviewTargetDoc.id, cleanReason);
                      }
                      setReviewTargetDoc(null);
                    }}
                    className={`px-4 py-1.5 font-semibold text-white rounded-lg disabled:opacity-40 ${
                      reviewActionMode === 'DEFECT'
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : reviewActionMode === 'REVISION_REQUIRED'
                        ? 'bg-amber-600 hover:bg-amber-700'
                        : 'bg-blue-700 hover:bg-blue-800'
                    }`}
                  >
                    {reviewActionMode === 'REQUEST_ATTACHMENT'
                      ? 'ส่งคำขอแนบไฟล์เพิ่ม'
                      : reviewActionMode === 'REVISION_REQUIRED'
                      ? 'ยืนยันแจ้งแก้ไข'
                      : 'ยืนยันส่งกลับ Defect'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Lightbox Image Viewer Modal */}
      {lightboxState && lightboxState.items[lightboxState.index] && (
        <div
          className="fixed inset-0 z-[90] bg-slate-950/85 flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxState(null)}
        >
          <div
            className="w-full max-w-4xl flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-white text-xs">
              <div>
                <div className="font-semibold text-sm">
                  {lightboxState.items[lightboxState.index].title}
                </div>
                {lightboxState.items[lightboxState.index].subtitle && (
                  <div className="text-slate-300">
                    {lightboxState.items[lightboxState.index].subtitle}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                {lightboxState.items.length > 1 && (
                  <span className="font-mono text-slate-300">
                    {lightboxState.index + 1} / {lightboxState.items.length}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setLightboxState(null)}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                  aria-label="ปิดภาพขยาย"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="relative bg-slate-900 rounded-xl overflow-hidden flex items-center justify-center max-h-[78vh]">
              {lightboxState.items.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxState((prev) =>
                      prev
                        ? {
                            ...prev,
                            index:
                              (prev.index - 1 + prev.items.length) % prev.items.length,
                          }
                        : null
                    )
                  }
                  className="absolute left-3 p-2 rounded-full bg-black/50 hover:bg-black/80 text-white"
                  aria-label="ภาพก่อนหน้า"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              <ResolvedAttachmentImage
                src={lightboxState.items[lightboxState.index].src}
                alt={lightboxState.items[lightboxState.index].title}
                className="max-w-full max-h-[76vh] object-contain"
              />
              {lightboxState.items.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxState((prev) =>
                      prev
                        ? { ...prev, index: (prev.index + 1) % prev.items.length }
                        : null
                    )
                  }
                  className="absolute right-3 p-2 rounded-full bg-black/50 hover:bg-black/80 text-white"
                  aria-label="ภาพถัดไป"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
