import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Check, FileImage, ImagePlus, Lock, Paperclip, Trash2, X } from 'lucide-react';
import {
  BillingAuditDoc,
  ContractorDeductionDoc,
  DeliveryOrder,
  IpcPaymentDoc,
  PurchaseOrder,
  PurchaseRequisition,
  UserRole,
} from '../types/procurement';
import { formatThaiDate, getPoApprovalStatus } from '../utils/formatters';
import { ImagePreviewPane } from '../components/ImagePreviewPane';
import { ResolvedAttachmentImage } from '../hooks/useResolvedMediaUrl';

export type DocKind = 'pr' | 'do' | 'po' | 'billing' | 'payment' | 'deduct' | 'ipc';

interface ResolvedDoc {
  id: string;
  kind: DocKind;
  typeLabel: string;
  docNo: string;
  subtitle: string;
  attachmentDataUrl?: string;
  attachmentName?: string;
  isLockedOrPaid: boolean;
  canUpload: boolean;
}

interface HoverPreviewState {
  resolved: ResolvedDoc;
  top: number;
  left: number;
}

interface DocAttachmentContextValue {
  resolveDoc: (kind: DocKind, docNo?: string, docId?: string) => ResolvedDoc | null;
  canUploadKind: (kind: DocKind) => boolean;
  openViewer: (kind: DocKind, docNo?: string, docId?: string) => void;
  showHoverPreview: (resolved: ResolvedDoc, anchorEl: HTMLElement) => void;
  hideHoverPreview: () => void;
}

const DocAttachmentContext = createContext<DocAttachmentContextValue | null>(null);

interface DocAttachmentProviderProps {
  role: UserRole;
  isReadOnly?: boolean;
  purchaseRequisitions?: PurchaseRequisition[];
  deliveryOrders: DeliveryOrder[];
  purchaseOrders: PurchaseOrder[];
  billingDocs: BillingAuditDoc[];
  deductionDocs: ContractorDeductionDoc[];
  ipcDocs?: IpcPaymentDoc[];
  onUpdatePrAttachment?: (id: string, dataUrl: string | undefined, fileName: string | undefined) => void;
  onUpdateDoAttachment: (id: string, dataUrl: string | undefined, fileName: string | undefined) => void;
  onUpdatePoAttachment: (id: string, dataUrl: string | undefined, fileName: string | undefined) => void;
  onUpdateBillingAttachment: (
    id: string,
    dataUrl: string | undefined,
    fileName: string | undefined
  ) => void;
  onUpdatePaymentAttachment: (
    id: string,
    dataUrl: string | undefined,
    fileName: string | undefined
  ) => void;
  onUpdateDeductAttachment: (
    id: string,
    dataUrl: string | undefined,
    fileName: string | undefined
  ) => void;
  onUpdateIpcAttachment?: (
    id: string,
    dataUrl: string | undefined,
    fileName: string | undefined
  ) => void;
  children: React.ReactNode;
}

export const DocAttachmentProvider: React.FC<DocAttachmentProviderProps> = ({
  role,
  isReadOnly = false,
  purchaseRequisitions = [],
  deliveryOrders,
  purchaseOrders,
  billingDocs,
  deductionDocs,
  ipcDocs = [],
  onUpdatePrAttachment,
  onUpdateDoAttachment,
  onUpdatePoAttachment,
  onUpdateBillingAttachment,
  onUpdatePaymentAttachment,
  onUpdateDeductAttachment,
  onUpdateIpcAttachment,
  children,
}) => {
  const [hoverPreview, setHoverPreview] = useState<HoverPreviewState | null>(null);
  const [modalTarget, setModalTarget] = useState<{
    kind: DocKind;
    docId: string;
    docNo: string;
  } | null>(null);
  const [draftDataUrl, setDraftDataUrl] = useState<string | undefined>();
  const [draftFileName, setDraftFileName] = useState<string | undefined>();
  const [savedNotice, setSavedNotice] = useState('');

  const maps = useMemo(() => {
    const doById = new Map<string, DeliveryOrder>();
    const doByNo = new Map<string, DeliveryOrder>();
    deliveryOrders.forEach((d) => {
      doById.set(d.id, d);
      const key = d.receiptNo.trim().toLowerCase();
      if (key && !doByNo.has(key)) doByNo.set(key, d);
    });

    const poById = new Map<string, PurchaseOrder>();
    const poByNo = new Map<string, PurchaseOrder>();
    purchaseOrders.forEach((p) => {
      poById.set(p.id, p);
      const key = p.orderNo.trim().toLowerCase();
      if (key && !poByNo.has(key)) poByNo.set(key, p);
    });

    const billById = new Map<string, BillingAuditDoc>();
    const billByNo = new Map<string, BillingAuditDoc>();
    const billByRr = new Map<string, BillingAuditDoc>();
    billingDocs.forEach((b) => {
      billById.set(b.id, b);
      const key = b.docNo.trim().toLowerCase();
      if (key && !billByNo.has(key)) billByNo.set(key, b);
      const rrKey = b.rrNo.trim().toLowerCase();
      if (rrKey && !billByRr.has(rrKey)) billByRr.set(rrKey, b);
    });

    const dedById = new Map<string, ContractorDeductionDoc>();
    const dedByNo = new Map<string, ContractorDeductionDoc>();
    deductionDocs.forEach((d) => {
      dedById.set(d.id, d);
      const key = d.docNo.trim().toLowerCase();
      if (key && !dedByNo.has(key)) dedByNo.set(key, d);
    });

    const ipcById = new Map<string, IpcPaymentDoc>();
    const ipcByNo = new Map<string, IpcPaymentDoc>();
    ipcDocs.forEach((ipc) => {
      ipcById.set(ipc.id, ipc);
      const key = ipc.docNo.trim().toLowerCase();
      if (key && !ipcByNo.has(key)) ipcByNo.set(key, ipc);
    });

    const prById = new Map<string, PurchaseRequisition>();
    const prByNo = new Map<string, PurchaseRequisition>();
    purchaseRequisitions.forEach((pr) => {
      prById.set(pr.id, pr);
      const key = pr.prNo.trim().toLowerCase();
      if (key && !prByNo.has(key)) prByNo.set(key, pr);
    });

    return {
      prById,
      prByNo,
      doById,
      doByNo,
      poById,
      poByNo,
      billById,
      billByNo,
      billByRr,
      dedById,
      dedByNo,
      ipcById,
      ipcByNo,
    };
  }, [purchaseRequisitions, deliveryOrders, purchaseOrders, billingDocs, deductionDocs, ipcDocs]);

  const canUploadKind = useCallback(
    (kind: DocKind): boolean => {
      if (isReadOnly) return false;
      if (role === 'site') return kind === 'pr' || kind === 'do' || kind === 'deduct';
      return true;
    },
    [isReadOnly, role]
  );

  const resolveDoc = useCallback(
    (kind: DocKind, docNo?: string, docId?: string): ResolvedDoc | null => {
      const cleanNo = (docNo || '').trim();
      const key = cleanNo.toLowerCase();

      if (kind === 'pr') {
        const pr = (docId ? maps.prById.get(docId) : undefined) || (key ? maps.prByNo.get(key) : undefined);
        if (!pr) return null;
        return {
          id: pr.id,
          kind,
          typeLabel: 'ใบขอสั่งซื้อ (PR)',
          docNo: pr.prNo,
          subtitle: `${pr.suggestedSupplier || 'ยังไม่ระบุร้านค้า'} · ${formatThaiDate(pr.requestDate)}`,
          attachmentDataUrl: pr.attachmentDataUrl,
          attachmentName: pr.attachmentName,
          isLockedOrPaid: pr.status !== 'PENDING_PO',
          canUpload:
            Boolean(onUpdatePrAttachment) &&
            !isReadOnly &&
            (role === 'site' ? pr.status === 'PENDING_PO' : pr.status !== 'CANCELLED'),
        };
      }

      if (kind === 'do') {
        const d = (docId ? maps.doById.get(docId) : undefined) || (key ? maps.doByNo.get(key) : undefined);
        if (!d) return null;
        return {
          id: d.id,
          kind,
          typeLabel: d.materialTrack === 'stone' ? 'ใบส่งของ / ตั๋วชั่ง (DO)' : 'ใบส่งของ (DO)',
          docNo: d.receiptNo,
          subtitle: `${d.supplier} · ${formatThaiDate(d.deliveryDate)}`,
          attachmentDataUrl: d.attachmentDataUrl,
          attachmentName: d.attachmentName,
          isLockedOrPaid: d.isLocked || d.priceSnapshotLocked,
          canUpload: canUploadKind('do'),
        };
      }

      if (kind === 'po') {
        const p = (docId ? maps.poById.get(docId) : undefined) || (key ? maps.poByNo.get(key) : undefined);
        if (!p) return null;
        const siteCanUploadPo =
          !isReadOnly &&
          role === 'site' &&
          p.createdByRole === 'site' &&
          getPoApprovalStatus(p) !== 'APPROVED' &&
          !p.officeReviewedBy;
        return {
          id: p.id,
          kind,
          typeLabel: 'ใบสั่งซื้อ (PO)',
          docNo: p.orderNo,
          subtitle: `${p.supplier} · ${formatThaiDate(p.orderDate)}`,
          attachmentDataUrl: p.attachmentDataUrl,
          attachmentName: p.attachmentName,
          isLockedOrPaid: p.isLocked,
          canUpload: role === 'site' ? siteCanUploadPo : canUploadKind('po'),
        };
      }

      if (kind === 'billing') {
        const b = (docId ? maps.billById.get(docId) : undefined) || (key ? maps.billByNo.get(key) : undefined);
        if (!b) return null;
        return {
          id: b.id,
          kind,
          typeLabel: b.billingLeg === 'freight' ? 'ใบวางบิลค่าบรรทุก (FRT)' : 'ใบวางบิลคู่ค้า (VR)',
          docNo: b.docNo,
          subtitle: `${b.supplier} · ${b.invoiceNo ? `บิล ${b.invoiceNo}` : b.billingPeriod || '-'}`,
          attachmentDataUrl: b.attachmentDataUrl,
          attachmentName: b.attachmentName,
          isLockedOrPaid: b.status === 'จ่ายแล้ว',
          canUpload: canUploadKind('billing'),
        };
      }

      if (kind === 'payment') {
        const b = (docId ? maps.billById.get(docId) : undefined) || (key ? maps.billByRr.get(key) : undefined);
        if (!b || !b.rrNo) return null;
        return {
          id: b.id,
          kind,
          typeLabel: b.status === 'จ่ายแล้ว' ? 'ใบสำคัญจ่าย / สลิปโอนเงิน (RR)' : 'เอกสาร RR (Express)',
          docNo: b.rrNo,
          subtitle: b.paidDate
            ? `${b.docNo} · ${b.supplier} (จ่าย ${formatThaiDate(b.paidDate)})`
            : `${b.docNo} · ${b.supplier} (${b.status})`,
          attachmentDataUrl: b.paymentAttachmentDataUrl || b.rrAttachmentDataUrl,
          attachmentName: b.paymentAttachmentName || b.rrAttachmentName,
          isLockedOrPaid: b.status === 'จ่ายแล้ว',
          canUpload: canUploadKind('payment'),
        };
      }

      if (kind === 'deduct') {
        const d = (docId ? maps.dedById.get(docId) : undefined) || (key ? maps.dedByNo.get(key) : undefined);
        if (!d) return null;
        return {
          id: d.id,
          kind,
          typeLabel: 'เอกสารหักผู้รับเหมา (DED)',
          docNo: d.docNo,
          subtitle: `${d.contractor} · ${d.deductPeriod}`,
          attachmentDataUrl: d.attachmentDataUrl,
          attachmentName: d.attachmentName,
          isLockedOrPaid: true,
          canUpload: canUploadKind('deduct'),
        };
      }

      if (kind === 'ipc') {
        const ipc = (docId ? maps.ipcById.get(docId) : undefined) || (key ? maps.ipcByNo.get(key) : undefined);
        if (!ipc) return null;
        return {
          id: ipc.id,
          kind,
          typeLabel:
            ipc.status === 'PAID'
              ? 'ใบเบิกงวดผู้รับเหมา (IPC) / สลิปโอน'
              : 'ใบเบิกงวดผู้รับเหมา (IPC)',
          docNo: ipc.docNo,
          subtitle: `${ipc.payeeName} · ${ipc.ipcPeriod}${
            ipc.paidDate ? ` (จ่าย ${formatThaiDate(ipc.paidDate)})` : ''
          }`,
          attachmentDataUrl: ipc.paymentAttachmentDataUrl,
          attachmentName: ipc.paymentAttachmentName,
          isLockedOrPaid: ipc.status === 'PAID',
          canUpload: canUploadKind('ipc'),
        };
      }

      return null;
    },
    [maps, canUploadKind, isReadOnly, role, onUpdatePrAttachment]
  );

  const showHoverPreview = useCallback((resolved: ResolvedDoc, anchorEl: HTMLElement) => {
    if (!resolved.attachmentDataUrl) return;
    const rect = anchorEl.getBoundingClientRect();
    const cardW = 264;
    const cardH = 236;
    const margin = 12;

    let left = rect.left;
    if (left + cardW > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - cardW - margin);
    }

    let top = rect.bottom + 8;
    if (top + cardH > window.innerHeight - margin) {
      top = Math.max(margin, rect.top - cardH - 8);
    }

    setHoverPreview({ resolved, top, left });
  }, []);

  const hideHoverPreview = useCallback(() => {
    setHoverPreview(null);
  }, []);

  useEffect(() => {
    if (!hoverPreview) return;
    const dismiss = () => setHoverPreview(null);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [hoverPreview]);

  const activeModalDoc = useMemo(() => {
    if (!modalTarget) return null;
    return resolveDoc(modalTarget.kind, modalTarget.docNo, modalTarget.docId);
  }, [modalTarget, resolveDoc]);

  const openViewer = useCallback(
    (kind: DocKind, docNo?: string, docId?: string) => {
      const resolved = resolveDoc(kind, docNo, docId);
      if (!resolved) return;
      setHoverPreview(null);
      setSavedNotice('');
      setDraftDataUrl(resolved.attachmentDataUrl);
      setDraftFileName(resolved.attachmentName);
      setModalTarget({ kind: resolved.kind, docId: resolved.id, docNo: resolved.docNo });
    },
    [resolveDoc]
  );

  const handleSaveAttachment = () => {
    if (!activeModalDoc) return;
    const { kind, id } = activeModalDoc;
    if (kind === 'pr' && onUpdatePrAttachment) onUpdatePrAttachment(id, draftDataUrl, draftFileName);
    else if (kind === 'do') onUpdateDoAttachment(id, draftDataUrl, draftFileName);
    else if (kind === 'po') onUpdatePoAttachment(id, draftDataUrl, draftFileName);
    else if (kind === 'billing') onUpdateBillingAttachment(id, draftDataUrl, draftFileName);
    else if (kind === 'payment') onUpdatePaymentAttachment(id, draftDataUrl, draftFileName);
    else if (kind === 'deduct') onUpdateDeductAttachment(id, draftDataUrl, draftFileName);
    else if (kind === 'ipc' && onUpdateIpcAttachment) {
      onUpdateIpcAttachment(id, draftDataUrl, draftFileName);
    }

    setSavedNotice(draftDataUrl ? 'บันทึกเอกสารแนบเรียบร้อยแล้ว' : 'ลบเอกสารแนบเรียบร้อยแล้ว');
  };

  const hasUnsavedChanges = activeModalDoc
    ? draftDataUrl !== activeModalDoc.attachmentDataUrl ||
      draftFileName !== activeModalDoc.attachmentName
    : false;

  const modalCanUpload = activeModalDoc ? activeModalDoc.canUpload : false;

  const contextValue = useMemo(
    () => ({
      resolveDoc,
      canUploadKind,
      openViewer,
      showHoverPreview,
      hideHoverPreview,
    }),
    [resolveDoc, canUploadKind, openViewer, showHoverPreview, hideHoverPreview]
  );

  return (
    <DocAttachmentContext.Provider value={contextValue}>
      {children}

      {/* Fixed-position Hover Thumbnail Card (never clipped by overflow-x-auto tables) */}
      {hoverPreview && hoverPreview.resolved.attachmentDataUrl && (
        <div
          style={{ top: hoverPreview.top, left: hoverPreview.left }}
          className="fixed z-[70] w-[264px] bg-white border border-slate-300 rounded-xl shadow-2xl overflow-hidden pointer-events-none"
        >
          <div className="px-3 py-2 bg-slate-50 text-slate-900 border-b border-slate-200 flex items-center justify-between gap-2">
            <span className="text-[10px] font-medium text-slate-500 truncate">
              {hoverPreview.resolved.typeLabel}
            </span>
            <span className="text-[11px] font-mono font-bold text-slate-900 shrink-0">
              {hoverPreview.resolved.docNo}
            </span>
          </div>
          <div className="h-[156px] bg-slate-100 flex items-center justify-center p-1.5">
            <ResolvedAttachmentImage
              src={hoverPreview.resolved.attachmentDataUrl}
              alt={hoverPreview.resolved.docNo}
              className="max-w-full max-h-full object-contain rounded"
            />
          </div>
          <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 text-[10px] text-slate-600">
            <span className="truncate">{hoverPreview.resolved.subtitle}</span>
            <span className="text-blue-700 font-semibold shrink-0">คลิกดูเต็มจอ</span>
          </div>
        </div>
      )}

      {/* Shared Document Viewer & Retroactive Attachment Upload Modal */}
      {activeModalDoc && (
        <div
          className="fixed inset-0 z-[80] bg-slate-900/60 flex items-center justify-center p-3 sm:p-4"
          onClick={() => setModalTarget(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-700 rounded">
                    {activeModalDoc.typeLabel}
                  </span>
                  <span className="text-sm font-mono font-bold text-slate-900">
                    {activeModalDoc.docNo}
                  </span>
                  {activeModalDoc.isLockedOrPaid && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                      <Lock className="w-2.5 h-2.5" />
                      <span>แนบไฟล์ย้อนหลังได้โดยไม่กระทบยอดล็อก</span>
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                  {activeModalDoc.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                aria-label="ปิดหน้าต่างเอกสารแนบ"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {savedNotice && (
              <div className="mx-4 mt-3 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{savedNotice}</span>
              </div>
            )}

            <div className="p-4 flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="h-[58vh] min-h-[300px]">
                <ImagePreviewPane
                  dataUrl={draftDataUrl}
                  fileName={draftFileName}
                  readOnly={!modalCanUpload}
                  onChange={(url, name) => {
                    setSavedNotice('');
                    setDraftDataUrl(url);
                    setDraftFileName(name);
                  }}
                  emptyTitle={
                    modalCanUpload
                      ? 'ยังไม่มีเอกสารแนบ — คลิกหรือลากไฟล์มาวางเพื่อแนบย้อนหลัง'
                      : 'ยังไม่มีเอกสารแนบสำหรับรายการนี้'
                  }
                  emptyHelp="รองรับไฟล์ภาพ JPG, PNG, WEBP ไม่เกิน 15 MB (บีบอัดอัตโนมัติ)"
                />
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
              <span className="text-[11px] text-slate-500">
                {modalCanUpload
                  ? 'สามารถแนบ เปลี่ยน หมุน หรือลบไฟล์แนบย้อนหลังได้ตลอดเวลา'
                  : 'โหมดดูเอกสารอย่างเดียว (ไม่สามารถแก้ไขไฟล์แนบ)'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalTarget(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                >
                  ปิด
                </button>
                {modalCanUpload && (
                  <button
                    type="button"
                    disabled={!hasUnsavedChanges}
                    onClick={handleSaveAttachment}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-40"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>บันทึกเอกสารแนบ</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </DocAttachmentContext.Provider>
  );
};

export const useDocAttachment = () => useContext(DocAttachmentContext);

interface DocRefBadgeProps {
  kind: DocKind;
  docNo?: string;
  docId?: string;
  emptyText?: string;
  className?: string;
}

export const DocRefBadge: React.FC<DocRefBadgeProps> = ({
  kind,
  docNo,
  docId,
  emptyText = '-',
  className = '',
}) => {
  const ctx = useDocAttachment();
  const cleanNo = (docNo || '').trim();
  if (!cleanNo) return <span className="text-slate-400">{emptyText}</span>;

  if (!ctx) {
    return <span className={className}>{cleanNo}</span>;
  }

  const resolved = ctx.resolveDoc(kind, cleanNo, docId);
  if (!resolved) {
    return <span className={className}>{cleanNo}</span>;
  }

  const hasFile = Boolean(resolved.attachmentDataUrl);
  const canUpload = resolved.canUpload;

  if (!hasFile && !canUpload) {
    return <span className={className}>{cleanNo}</span>;
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        ctx.openViewer(kind, cleanNo, resolved.id);
      }}
      onMouseEnter={(e) => {
        if (hasFile) {
          ctx.showHoverPreview(resolved, e.currentTarget);
        }
      }}
      onMouseLeave={() => ctx.hideHoverPreview()}
      title={
        hasFile
          ? `${resolved.typeLabel}: ${cleanNo} · คลิกเพื่อดูภาพใหญ่`
          : `ยังไม่มีไฟล์แนบ · คลิกเพื่อแนบเอกสารย้อนหลัง (${cleanNo})`
      }
      className={`group/doc inline-flex items-center gap-1 font-mono text-left rounded px-1 -mx-1 py-0.5 transition-colors ${
        hasFile
          ? 'text-blue-700 hover:bg-blue-50 hover:underline font-semibold'
          : 'hover:bg-slate-100 hover:text-blue-700'
      } ${className}`}
    >
      <span>{cleanNo}</span>
      {hasFile ? (
        <FileImage className="w-3 h-3 shrink-0 text-blue-600" />
      ) : (
        <Paperclip className="w-3 h-3 shrink-0 text-slate-400 opacity-50 group-hover/doc:opacity-100 group-hover/doc:text-blue-600" />
      )}
    </button>
  );
};

interface CompactDocAttachFieldProps {
  label: string;
  dataUrl?: string;
  fileName?: string;
  disabled?: boolean;
  onChange: (dataUrl: string | undefined, fileName: string | undefined) => void;
}

export const CompactDocAttachField: React.FC<CompactDocAttachFieldProps> = ({
  label,
  dataUrl,
  fileName,
  disabled = false,
  onChange,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleFile = async (file: File) => {
    setError('');
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      setError('รองรับเฉพาะ JPG, PNG, WEBP');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('ไฟล์ต้องไม่เกิน 15 MB');
      return;
    }
    setBusy(true);
    try {
      const compressed = await new Promise<string>((resolve, reject) => {
        const img = new Image();
        const objUrl = URL.createObjectURL(file);
        img.onload = () => {
          try {
            const maxDim = 1280;
            const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Canvas error');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const result = canvas.toDataURL('image/jpeg', 0.72);
            URL.revokeObjectURL(objUrl);
            resolve(result);
          } catch (err) {
            URL.revokeObjectURL(objUrl);
            reject(err);
          }
        };
        img.onerror = () => {
          URL.revokeObjectURL(objUrl);
          reject(new Error('อ่านไฟล์ภาพไม่สำเร็จ'));
        };
        img.src = objUrl;
      });
      onChange(compressed, file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'แนบไฟล์ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-1">
      <label className="block font-medium text-slate-700">{label}</label>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleFile(f);
        }}
      />
      {dataUrl ? (
        <div className="flex items-center justify-between gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg">
          <div className="flex items-center gap-2 min-w-0">
            <ResolvedAttachmentImage
              src={dataUrl}
              alt={fileName || label}
              className="w-10 h-10 object-cover rounded border border-slate-200 shrink-0 bg-white"
            />
            <span className="text-[11px] font-mono text-slate-600 truncate">
              {fileName || 'เอกสารแนบ.jpg'}
            </span>
          </div>
          {!disabled && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => inputRef.current?.click()}
                className="px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded"
              >
                เปลี่ยน
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onChange(undefined, undefined)}
                title="ลบไฟล์แนบ"
                className="p-1 text-rose-600 hover:bg-rose-50 rounded"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => inputRef.current?.click()}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-dashed border-slate-300 rounded-lg disabled:opacity-50"
        >
          <ImagePlus className="w-3.5 h-3.5 text-blue-700" />
          <span>{busy ? 'กำลังบีบอัดภาพ...' : 'แนบรูปเอกสาร (JPG/PNG)'}</span>
        </button>
      )}
      {error && <p className="text-[11px] text-rose-700">{error}</p>}
    </div>
  );
};
