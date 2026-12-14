import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileImage,
  FileUp,
  Paperclip,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Table2,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  BillingAuditDoc,
  BoqItem,
  DeliveryOrder,
  MaterialTrack,
  PartnerMasterEntry,
  PartnerRole,
  PoVatMode,
  PurchaseOrder,
  PurchaseOrderLine,
  UserRole,
} from '../types/procurement';
import {
  canEditPoByRole,
  computePoStats,
  formatCurrency,
  formatNumber,
  formatThaiDate,
  getDoTotalQty,
  getPoApprovalStatus,
  getPoLineUnitPriceExclVat,
  getPoRevisionTargetRole,
  getPoVatMode,
  getTodayIso,
  isPoPendingOfficeReview,
  round2,
} from '../utils/formatters';
import {
  findPartnerByName,
  getPartnerPndFormLabel,
  isValidThaiTaxChecksum,
  normalizeTaxDigits,
} from '../utils/partnerUtils';
import { ImagePreviewPane } from './ImagePreviewPane';
import { DocRefBadge, useDocAttachment } from '../contexts/DocAttachmentContext';
import { PartnerSelectControl } from './PartnerSelectControl';
import { CsvImportModal, CsvImportModeOption } from './CsvImportModal';
import {
  PO_CSV_SAMPLE,
  PoImportPayload,
  parsePurchaseOrdersCsv,
} from '../utils/csvImportUtils';

interface PurchaseOrderModuleProps {
  projectId: string;
  role: UserRole;
  isReadOnly?: boolean;
  purchaseOrders: PurchaseOrder[];
  deliveryOrders: DeliveryOrder[];
  billingDocs?: BillingAuditDoc[];
  boqItems: BoqItem[];
  partners?: PartnerMasterEntry[];
  onQuickAddPartner?: (payload: {
    name: string;
    roles: PartnerRole[];
    creditDays?: number;
    source: 'MASTER' | 'SITE_QUICK';
  }) => void;
  onSavePo: (po: Omit<PurchaseOrder, 'id' | 'createdAt' | 'isLocked'>) => void;
  onImportPos?: (pos: PoImportPayload[]) => void;
  onUpdatePo?: (
    id: string,
    po: Omit<PurchaseOrder, 'id' | 'createdAt' | 'isLocked'>
  ) => void;
  onVerifySitePo?: (id: string) => void;
  onApprovePo?: (id: string) => void;
  onRequestPoRevision?: (
    id: string,
    reason: string,
    targetRole?: 'office' | 'site'
  ) => void;
  onInspectPoMatrix?: (poId: string) => void;
  onDeletePo: (id: string) => void;
  onNavigateToPr?: () => void;
  externalDocId?: string;
  externalDocSignal?: number;
}

type PoLineDraft = Omit<PurchaseOrderLine, 'id'> & {
  id?: string;
  unitPriceInput?: number;
};

export const PurchaseOrderModule: React.FC<PurchaseOrderModuleProps> = ({
  projectId,
  role,
  isReadOnly = false,
  purchaseOrders,
  deliveryOrders,
  billingDocs = [],
  boqItems,
  partners = [],
  onQuickAddPartner,
  onSavePo,
  onImportPos,
  onUpdatePo,
  onVerifySitePo,
  onApprovePo,
  onRequestPoRevision,
  onInspectPoMatrix,
  onDeletePo,
  onNavigateToPr,
  externalDocId,
  externalDocSignal = 0,
}) => {
  const showFinancials = role !== 'site';
  const canCreate = !isReadOnly && role !== 'site';
  const canEdit = showFinancials && !isReadOnly;
  const docCtx = useDocAttachment();
  const [search, setSearch] = useState('');
  const [trackFilter, setTrackFilter] = useState<'all' | MaterialTrack>('all');
  const [auditFilter, setAuditFilter] = useState<
    | 'ALL'
    | 'PENDING_APPROVAL'
    | 'REVISION_REQUIRED'
    | 'OPEN_PENDING'
    | 'ISSUE'
    | 'UNBILLED'
    | 'UNPAID'
    | 'CLOSED'
  >('ALL');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showCsvImportModal, setShowCsvImportModal] = useState(false);
  const [editingPoId, setEditingPoId] = useState<string | null>(null);
  const [revisionTargetPo, setRevisionTargetPo] = useState<PurchaseOrder | null>(null);
  const [revisionTargetRoleInput, setRevisionTargetRoleInput] = useState<'office' | 'site'>('office');
  const [revisionReasonInput, setRevisionReasonInput] = useState('');

  // Create/Edit PO Form State
  const [orderNo, setOrderNo] = useState('');
  const [orderDate, setOrderDate] = useState(getTodayIso());
  const [supplier, setSupplier] = useState('');
  const [requester, setRequester] = useState('');
  const [materialTrack, setMaterialTrack] = useState<MaterialTrack>('concrete');
  const [vatMode, setVatMode] = useState<PoVatMode>('EXCL_VAT');
  const [paymentTermText, setPaymentTermText] = useState('');
  const [notes, setNotes] = useState('');
  const [attachmentDataUrl, setAttachmentDataUrl] = useState<string | undefined>();
  const [attachmentName, setAttachmentName] = useState<string | undefined>();
  const [lines, setLines] = useState<PoLineDraft[]>([
    {
      materialTrack: 'concrete',
      itemCode: '',
      description: '',
      unit: 'คิว',
      orderedQty: 0,
      unitPriceExclVat: 0,
      unitPriceInput: 0,
      boqItemId: '',
    },
  ]);
  const [formError, setFormError] = useState('');

  const poImportModes = useMemo<CsvImportModeOption<PoImportPayload>[]>(
    () => [
      {
        id: 'po',
        label: 'ใบสั่งซื้อ (PO)',
        title: 'นำเข้าใบสั่งซื้อ (PO) จาก CSV / Excel (รวมหลายรายการในเลข PO เดียวกันอัตโนมัติ)',
        columnsLabel: PO_CSV_SAMPLE.columnsLabel,
        sampleFilename: PO_CSV_SAMPLE.filename,
        sampleCsv: PO_CSV_SAMPLE.csv,
        parse: (raw) =>
          parsePurchaseOrdersCsv(raw, {
            projectId,
            role,
            boqItems,
            existingPos: purchaseOrders,
          }),
        previewColumns: [
          {
            header: 'เลขที่ PO',
            render: (r) => <span className="font-mono font-semibold">{r.orderNo}</span>,
          },
          {
            header: 'วันที่สั่งซื้อ',
            render: (r) => <span className="font-mono">{formatThaiDate(r.orderDate)}</span>,
          },
          {
            header: 'หมวดวัสดุ',
            render: (r) =>
              r.materialTrack === 'concrete'
                ? 'คอนกรีต'
                : r.materialTrack === 'stone'
                ? 'หิน-ทราย'
                : 'วัสดุทั่วไป',
          },
          { header: 'ผู้ขาย / ซัพพลายเออร์', render: (r) => r.supplier },
          {
            header: 'จำนวนรายการ',
            align: 'center',
            render: (r) => `${r.lines.length} รายการ`,
          },
          ...(showFinancials
            ? [
                {
                  header: 'มูลค่ารวม (ก่อน VAT)',
                  align: 'right' as const,
                  render: (r: PoImportPayload) =>
                    formatCurrency(
                      r.lines.reduce(
                        (s, l) => s + Number(l.orderedQty || 0) * Number(l.unitPriceExclVat || 0),
                        0
                      )
                    ),
                },
              ]
            : []),
        ],
        onConfirm: (rows) => {
          if (onImportPos) {
            onImportPos(rows);
          } else {
            rows.forEach((r) => onSavePo(r));
          }
        },
      },
    ],
    [projectId, role, boqItems, purchaseOrders, showFinancials, onImportPos, onSavePo]
  );

  const poWithStats = useMemo(
    () =>
      purchaseOrders.map((po) => ({
        po,
        stats: computePoStats(po, deliveryOrders, billingDocs),
      })),
    [purchaseOrders, deliveryOrders, billingDocs]
  );

  const auditCounts = useMemo(() => {
    const scoped = poWithStats.filter(
      ({ po }) => trackFilter === 'all' || po.materialTrack === trackFilter
    );
    return {
      total: scoped.length,
      pendingApproval: scoped.filter(
        ({ po }) => getPoApprovalStatus(po) === 'PENDING_APPROVAL'
      ).length,
      revisionRequired: scoped.filter(
        ({ po }) => getPoApprovalStatus(po) === 'REVISION_REQUIRED'
      ).length,
      openPending: scoped.filter(
        ({ stats }) => stats.status === 'รอรับเข้า' || stats.status === 'ขาด'
      ).length,
      issue: scoped.filter(
        ({ stats }) =>
          stats.status === 'เกิน' ||
          stats.hasLineMismatch ||
          (showFinancials && stats.hasPriceVariance)
      ).length,
      unbilled: scoped.filter(({ stats }) => stats.billCount > stats.billedCount).length,
      unpaid: scoped.filter(({ stats }) => stats.billCount > stats.paidCount).length,
      closed: scoped.filter(
        ({ stats }) =>
          stats.status === 'ครบ' || stats.status === 'ปิดจบขาด' || stats.status === 'ยกเลิก'
      ).length,
    };
  }, [poWithStats, trackFilter, showFinancials]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return poWithStats
      .filter(({ po, stats }) => {
        if (trackFilter !== 'all' && po.materialTrack !== trackFilter) return false;
        const appStatus = getPoApprovalStatus(po);
        if (auditFilter === 'PENDING_APPROVAL' && appStatus !== 'PENDING_APPROVAL') {
          return false;
        }
        if (auditFilter === 'REVISION_REQUIRED' && appStatus !== 'REVISION_REQUIRED') {
          return false;
        }
        if (
          auditFilter === 'OPEN_PENDING' &&
          stats.status !== 'รอรับเข้า' &&
          stats.status !== 'ขาด'
        ) {
          return false;
        }
        if (
          auditFilter === 'ISSUE' &&
          !(
            stats.status === 'เกิน' ||
            stats.hasLineMismatch ||
            (showFinancials && stats.hasPriceVariance)
          )
        ) {
          return false;
        }
        if (auditFilter === 'UNBILLED' && !(stats.billCount > stats.billedCount)) {
          return false;
        }
        if (auditFilter === 'UNPAID' && !(stats.billCount > stats.paidCount)) {
          return false;
        }
        if (
          auditFilter === 'CLOSED' &&
          stats.status !== 'ครบ' &&
          stats.status !== 'ปิดจบขาด' &&
          stats.status !== 'ยกเลิก'
        ) {
          return false;
        }
        if (!q) return true;
        const lineText = po.lines.map((l) => `${l.itemCode} ${l.description}`).join(' ');
        return (
          po.orderNo.toLowerCase().includes(q) ||
          po.supplier.toLowerCase().includes(q) ||
          po.requester.toLowerCase().includes(q) ||
          lineText.toLowerCase().includes(q)
        );
      })
      .map((item) => item.po);
  }, [poWithStats, trackFilter, auditFilter, search]);

  const pendingDoOrderNos = useMemo(() => {
    const existingSet = new Set(purchaseOrders.map((p) => p.orderNo.trim().toLowerCase()));
    return Array.from(
      new Set(
        deliveryOrders
          .filter(
            (d) =>
              d.materialTrack === materialTrack &&
              d.orderNo.trim() &&
              !existingSet.has(d.orderNo.trim().toLowerCase())
          )
          .map((d) => d.orderNo.trim())
      )
    );
  }, [deliveryOrders, purchaseOrders, materialTrack]);

  const matchedPendingDos = useMemo(() => {
    const clean = orderNo.trim().toLowerCase();
    if (!clean || editingPoId) return [];
    const existsInPo = purchaseOrders.some((p) => p.orderNo.trim().toLowerCase() === clean);
    if (existsInPo) return [];
    return deliveryOrders.filter(
      (d) => d.materialTrack === materialTrack && d.orderNo.trim().toLowerCase() === clean
    );
  }, [deliveryOrders, purchaseOrders, materialTrack, orderNo, editingPoId]);

  const selectedSupplierPartner = useMemo(
    () => findPartnerByName(partners, supplier),
    [partners, supplier]
  );

  const getDefaultUnitForTrack = (track: MaterialTrack) =>
    track === 'concrete' ? 'คิว' : track === 'stone' ? 'ตัน' : 'ชิ้น';

  const resetForm = (targetTrack: MaterialTrack = 'concrete') => {
    setEditingPoId(null);
    setOrderNo('');
    setOrderDate(getTodayIso());
    setSupplier('');
    setRequester('');
    setMaterialTrack(targetTrack);
    setVatMode('EXCL_VAT');
    setPaymentTermText('');
    setNotes('');
    setAttachmentDataUrl(undefined);
    setAttachmentName(undefined);
    setLines([
      {
        materialTrack: targetTrack,
        itemCode: '',
        description: '',
        unit: getDefaultUnitForTrack(targetTrack),
        orderedQty: 0,
        unitPriceExclVat: 0,
        unitPriceInput: 0,
        boqItemId: '',
      },
    ]);
    setFormError('');
  };

  const openCreateForTrack = (targetTrack: MaterialTrack) => {
    resetForm(targetTrack);
    setShowCreateModal(true);
  };

  const openEditPo = (po: PurchaseOrder) => {
    const poVat = getPoVatMode(po);
    setEditingPoId(po.id);
    setOrderNo(po.orderNo);
    setOrderDate(po.orderDate);
    setSupplier(po.supplier);
    setRequester(po.requester);
    setMaterialTrack(po.materialTrack);
    setVatMode(poVat);
    setPaymentTermText(po.paymentTermText || '');
    setNotes(po.notes);
    setAttachmentDataUrl(po.attachmentDataUrl);
    setAttachmentName(po.attachmentName);
    setLines(
      po.lines.length > 0
        ? po.lines.map((l) => {
            const excl = getPoLineUnitPriceExclVat(l, poVat);
            const inputPrice =
              poVat === 'INCL_VAT'
                ? Number(l.unitPriceInclVat || round2(excl * 1.07))
                : Number(l.unitPriceExclVat || excl || 0);
            return {
              id: l.id,
              materialTrack: l.materialTrack,
              itemCode: l.itemCode,
              description: l.description,
              unit: l.unit,
              orderedQty: l.orderedQty,
              unitPriceExclVat: excl,
              unitPriceInput: inputPrice,
              boqItemId: l.boqItemId || '',
            };
          })
        : [
            {
              materialTrack: po.materialTrack,
              itemCode: '',
              description: '',
              unit: getDefaultUnitForTrack(po.materialTrack),
              orderedQty: 0,
              unitPriceExclVat: 0,
              unitPriceInput: 0,
              boqItemId: '',
            },
          ]
    );
    setFormError('');
    setShowCreateModal(true);
  };

  const editingPoObj = useMemo(
    () => (editingPoId ? purchaseOrders.find((p) => p.id === editingPoId) || null : null),
    [editingPoId, purchaseOrders]
  );

  React.useEffect(() => {
    if (!externalDocId || externalDocSignal <= 0) return;
    const target = purchaseOrders.find((p) => p.id === externalDocId);
    if (!target) return;
    setTrackFilter('all');
    setAuditFilter('ALL');
    setSearch(target.orderNo);
    const appStatus = getPoApprovalStatus(target);
    const linkedBillCount = computePoStats(target, deliveryOrders, billingDocs).billCount;
    if (
      !isReadOnly &&
      ((role === 'office' &&
        ((appStatus === 'REVISION_REQUIRED' && getPoRevisionTargetRole(target) === 'office') ||
          isPoPendingOfficeReview(target))) ||
        (role === 'site' &&
          appStatus === 'REVISION_REQUIRED' &&
          getPoRevisionTargetRole(target) === 'site' &&
          canEditPoByRole(target, role, linkedBillCount, isReadOnly)))
    ) {
      openEditPo(target);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDocId, externalDocSignal]);

  const draftVatTotals = useMemo(() => {
    if (vatMode === 'INCL_VAT') {
      const grand = round2(
        lines.reduce(
          (s, l) => s + round2(Number(l.orderedQty || 0) * Number(l.unitPriceInput || 0)),
          0
        )
      );
      const vat = round2((grand * 7) / 107);
      const sub = round2(grand - vat);
      return { sub, vat, grand };
    }
    const sub = round2(
      lines.reduce(
        (s, l) => s + round2(Number(l.orderedQty || 0) * Number(l.unitPriceInput || 0)),
        0
      )
    );
    const vat = vatMode === 'EXCL_VAT' ? round2(sub * 0.07) : 0;
    return { sub, vat, grand: round2(sub + vat) };
  }, [lines, vatMode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!orderNo.trim() || !supplier.trim()) {
      setFormError('กรุณาระบุเลขที่ PO และซัพพลายเออร์');
      return;
    }
    if (
      purchaseOrders.some(
        (p) =>
          p.id !== editingPoId &&
          p.orderNo.trim().toLowerCase() === orderNo.trim().toLowerCase()
      )
    ) {
      setFormError(`เลขที่ใบสั่งซื้อ "${orderNo}" มีอยู่ในโครงการแล้ว`);
      return;
    }
    const validLines = lines.filter(
      (l) => l.description.trim() && Number(l.orderedQty) > 0
    );
    if (!validLines.length) {
      setFormError('กรุณาระบุรายการสินค้าและจำนวนสั่งมากกว่า 0 อย่างน้อย 1 รายการ');
      return;
    }

    if (!showFinancials && !attachmentDataUrl) {
      setFormError('กรุณาแนบภาพถ่ายใบสั่งซื้อที่เขียนหน้างานก่อนบันทึก');
      return;
    }

    const payload: Omit<PurchaseOrder, 'id' | 'createdAt' | 'isLocked'> = {
      projectId,
      orderNo: orderNo.trim(),
      orderDate,
      supplier: supplier.trim(),
      requester: requester.trim(),
      materialTrack,
      hasVat: showFinancials ? vatMode !== 'NO_VAT' : materialTrack === 'general',
      vatMode: showFinancials ? vatMode : materialTrack === 'general' ? 'EXCL_VAT' : undefined,
      paymentTermText: showFinancials ? paymentTermText.trim() : '',
      notes: notes.trim(),
      attachmentDataUrl,
      attachmentName,
      lines: validLines.map((l, idx) => {
        const rawInput = showFinancials ? Number(l.unitPriceInput || 0) : 0;
        const unitIncl =
          showFinancials && vatMode === 'INCL_VAT' && rawInput > 0 ? round2(rawInput) : undefined;
        const unitExcl =
          showFinancials && rawInput > 0
            ? vatMode === 'INCL_VAT'
              ? Math.round((rawInput / 1.07 + Number.EPSILON) * 10000) / 10000
              : round2(rawInput)
            : undefined;
        return {
          id: l.id || `pol-${Date.now()}-${idx}`,
          materialTrack,
          itemCode: (l.itemCode || '').trim(),
          description: l.description.trim(),
          unit: l.unit.trim() || getDefaultUnitForTrack(materialTrack),
          orderedQty: Number(l.orderedQty),
          unitPriceExclVat: unitExcl,
          unitPriceInclVat: unitIncl,
          boqItemId: l.boqItemId || undefined,
        };
      }),
    };

    if (editingPoId && onUpdatePo) {
      onUpdatePo(editingPoId, payload);
    } else {
      onSavePo(payload);
    }
    resetForm();
    setShowCreateModal(false);
  };

  return (
    <div className="space-y-4">
      {/* Clean Single-Row Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="inline-flex items-center gap-0.5 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                { id: 'all', label: 'ทั้งหมด' },
                { id: 'concrete', label: 'คอนกรีต' },
                { id: 'general', label: 'วัสดุทั่วไป' },
                { id: 'stone', label: 'หิน-ทราย' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTrackFilter(tab.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  trackFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาเลขใบสั่งซื้อ (PO), ร้านค้า หรือสินค้า..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
        </div>

        {canCreate ? (
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {showFinancials && onImportPos && (
              <button
                type="button"
                onClick={() => setShowCsvImportModal(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap shrink-0"
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>นำเข้า CSV / Excel</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => openCreateForTrack('concrete')}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ใบสั่งซื้อคอนกรีต (PO)</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateForTrack('general')}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ใบสั่งซื้อวัสดุทั่วไป (PO)</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateForTrack('stone')}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ใบสั่งซื้อหิน-ทราย (PO)</span>
            </button>
          </div>
        ) : role === 'site' && onNavigateToPr ? (
          <button
            type="button"
            onClick={onNavigateToPr}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>ส่งใบขอสั่งซื้อ (PR) ใหม่</span>
          </button>
        ) : null}
      </div>

      {role === 'site' && (
        <div className="px-3.5 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            หน้างานสามารถดูใบสั่งซื้อ (PO) ที่ฝ่ายจัดซื้อ/บัญชีออกใน Express แล้วเพื่อใช้อ้างอิงรับของ — หากต้องการสั่งซื้อใหม่ กรุณาส่งผ่านเมนู <strong>ใบขอสั่งซื้อ (PR)</strong>
          </span>
        </div>
      )}

      {/* Cross-PO Audit Filter Strip */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        {(
          [
            { id: 'ALL', label: 'ใบสั่งซื้อ (PO) ทั้งหมด', count: auditCounts.total, tone: 'slate' },
            { id: 'PENDING_APPROVAL', label: 'รอตรวจ / รออนุมัติ', count: auditCounts.pendingApproval, tone: 'amber' },
            { id: 'REVISION_REQUIRED', label: 'แจ้งแก้ไขใบสั่งซื้อ (PO)', count: auditCounts.revisionRequired, tone: 'rose' },
            { id: 'OPEN_PENDING', label: 'รอรับเข้า / ค้างส่ง', count: auditCounts.openPending, tone: 'amber' },
            {
              id: 'ISSUE',
              label: showFinancials ? 'พบส่วนต่าง / เกิน / ราคาต่าง' : 'รับเกิน / รายการไม่ตรงใบสั่งซื้อ (PO)',
              count: auditCounts.issue,
              tone: 'rose',
            },
            ...(showFinancials
              ? ([
                  { id: 'UNBILLED', label: 'มีบิลส่งของรอวางบิล', count: auditCounts.unbilled, tone: 'blue' },
                  { id: 'UNPAID', label: 'รอจ่ายเงิน', count: auditCounts.unpaid, tone: 'indigo' },
                ] as const)
              : []),
            { id: 'CLOSED', label: 'รับครบ / ปิดจบแล้ว', count: auditCounts.closed, tone: 'emerald' },
          ] as const
        ).map((pill) => {
          const active = auditFilter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => setAuditFilter(pill.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span>{pill.label}</span>
              <span
                className={`font-mono px-1.5 py-0.2 rounded text-[10px] ${
                  active
                    ? 'bg-white/20 text-white'
                    : pill.tone === 'rose' && pill.count > 0
                    ? 'bg-rose-100 text-rose-800'
                    : pill.tone === 'amber' && pill.count > 0
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {pill.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* PO Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">ยังไม่มีใบสั่งซื้อ (PO)</p>
            <p className="text-xs text-slate-500">
              สร้างใบสั่งซื้อกลางเพื่อควบคุมยอดสั่งเทียบกับการรับเข้า วางบิล และหักผู้รับเหมาทั้ง 3 หมวดวัสดุ
            </p>
          </div>
        ) : (
          <div className="max-h-[calc(100vh-220px)] overflow-auto ledger-scroll">
            <table className="w-max min-w-full text-left border-separate border-spacing-0 text-xs [&_th]:border-b [&_th]:border-slate-200 [&_td]:border-b [&_td]:border-slate-200 [&_tbody_tr:last-child_td]:border-b-0">
              <thead className="sticky top-0 z-20">
                <tr className="bg-slate-50 text-slate-600">
                  <th className="sticky left-0 z-30 bg-slate-50 border-r border-slate-200 px-3.5 py-2.5 font-semibold whitespace-nowrap">
                    เลขที่ PO
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">วันที่สั่ง</th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">สายวัสดุ</th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">ซัพพลายเออร์ / เงื่อนไข</th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">รายการสั่งซื้อ</th>
                  <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">สั่ง / รับแล้ว</th>
                  <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">คงเหลือ</th>
                  {showFinancials && (
                    <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">มูลค่าตาม PO</th>
                  )}
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">
                    รอบรับ{showFinancials ? ' · วางบิล / จ่าย' : ''}
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">สถานะ & อนุมัติ</th>
                  <th className="px-3 py-2.5 font-semibold text-center whitespace-nowrap">ใบคุม / จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((po) => {
                  const stats = computePoStats(po, deliveryOrders, billingDocs);
                  const unitLabel = po.lines[0]?.unit || '';
                  const poVatFactor = stats.vatMode === 'NO_VAT' ? 1 : 1.07;
                  const orderedGrand = stats.orderedGrandTotal;
                  return (
                    <tr key={po.id} className="group bg-white hover:bg-slate-50">
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 border-r border-slate-200 px-3.5 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        <div className="space-y-1">
                          <DocRefBadge kind="po" docNo={po.orderNo} docId={po.id} />
                          {po.prNos && po.prNos.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 font-sans">
                              <span className="text-[10px] text-slate-400">จาก PR:</span>
                              {po.prNos.map((prNoItem, pIdx) => (
                                <DocRefBadge
                                  key={`${po.id}-pr-${pIdx}`}
                                  kind="pr"
                                  docNo={prNoItem}
                                  docId={po.prIds?.[pIdx]}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                        {formatThaiDate(po.orderDate)}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600 whitespace-nowrap">
                        <div>
                          {po.materialTrack === 'concrete'
                            ? 'คอนกรีต'
                            : po.materialTrack === 'stone'
                            ? 'หิน ทราย'
                            : 'วัสดุทั่วไป'}
                        </div>
                        {po.materialTrack === 'general' && stats.vatMode === 'INCL_VAT' && (
                          <span className="text-[10px] text-indigo-700 font-medium">
                            ราคารวม VAT
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 min-w-[180px] max-w-[240px]">
                        <div className="font-medium text-slate-900 truncate" title={po.supplier}>
                          {po.supplier}
                        </div>
                        <div
                          className="text-[11px] text-slate-500 truncate"
                          title={`ผู้เบิก: ${po.requester || '-'}${po.paymentTermText ? ` · ${po.paymentTermText}` : ''}`}
                        >
                          ผู้เบิก: {po.requester || '-'}
                          {po.paymentTermText ? ` · ${po.paymentTermText}` : ''}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-700 min-w-[180px] max-w-[240px]">
                        <div className="truncate" title={po.lines.map((l) => l.description).join(' · ')}>
                          {po.lines.map((l) => l.description).join(' · ')}
                        </div>
                        <div className="text-[10px] text-slate-400 whitespace-nowrap">
                          {po.lines.length} รายการสินค้า
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {stats.hasMixedUnits ? (
                          <div>
                            <div className="text-slate-800">
                              {stats.totalLinesCount} รายการ
                            </div>
                            <div className="text-[11px] font-semibold text-blue-700">
                              ครบ {stats.completedLinesCount}/{stats.totalLinesCount}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="text-slate-800">
                              {formatNumber(stats.orderedQty)} {unitLabel}
                            </div>
                            <div className="text-[11px] font-semibold text-blue-700">
                              รับ {formatNumber(stats.receivedQty)}
                            </div>
                          </div>
                        )}
                      </td>
                      <td
                        className={`px-3.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                          stats.hasMixedUnits
                            ? 'text-slate-600'
                            : stats.diffQty > 0.001
                            ? 'text-rose-700 font-semibold'
                            : stats.remainingQty > 0.001
                            ? 'text-amber-700 font-medium'
                            : 'text-emerald-700'
                        }`}
                      >
                        {stats.hasMixedUnits ? (
                          <span className="text-[11px]">
                            ค้าง {stats.totalLinesCount - stats.completedLinesCount} รายการ
                          </span>
                        ) : stats.diffQty > 0.001 ? (
                          `+${formatNumber(stats.diffQty)} (เกิน)`
                        ) : (
                          formatNumber(stats.remainingQty)
                        )}
                      </td>
                      {showFinancials && (
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {orderedGrand > 0 ? (
                            <div>
                              <div className="font-medium text-slate-900">
                                {formatCurrency(orderedGrand)}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                รับแล้ว {formatCurrency(round2(stats.receivedAmountExclVat * poVatFactor))}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                      )}
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div className="font-mono text-slate-800">
                          รับ {stats.billCount} ครั้ง
                          {showFinancials && stats.billCount > 0 && (
                            <span className="text-slate-500 font-sans">
                              {' '}
                              · วางบิล {stats.billedCount} · จ่าย {stats.paidCount}
                            </span>
                          )}
                        </div>
                        {stats.hasLineMismatch && (
                          <div className="text-[10px] font-medium text-rose-700 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            <span>รับไม่ตรงรายบรรทัด!</span>
                          </div>
                        )}
                        {showFinancials && stats.hasPriceVariance && (
                          <div className="text-[10px] font-medium text-amber-700 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            <span>ราคา DO ≠ PO</span>
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        {(() => {
                          const appStatus = getPoApprovalStatus(po);
                          const waitingOffice = isPoPendingOfficeReview(po);
                          const revTarget = getPoRevisionTargetRole(po);
                          return (
                            <div className="space-y-1">
                              <div>
                                {stats.status === 'ครบ' && (
                                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> ครบ ({stats.billCount} DO)
                                  </span>
                                )}
                                {stats.status === 'ขาด' && (
                                  <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                                    <Clock className="w-3.5 h-3.5" /> ค้างส่ง ({stats.billCount} DO)
                                  </span>
                                )}
                                {stats.status === 'เกิน' && (
                                  <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
                                    <AlertTriangle className="w-3.5 h-3.5" /> เกินสั่ง ({stats.billCount} DO)
                                  </span>
                                )}
                                {stats.status === 'รอรับเข้า' && (
                                  <span className="inline-flex items-center gap-1 text-slate-500">
                                    <Clock className="w-3.5 h-3.5" /> รอรับเข้า
                                  </span>
                                )}
                                {stats.status === 'ปิดจบขาด' && (
                                  <span className="inline-flex items-center gap-1 text-indigo-700 font-medium">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> ปิดจบ ({stats.billCount} DO)
                                  </span>
                                )}
                                {stats.status === 'ยกเลิก' && (
                                  <span className="inline-flex items-center gap-1 text-slate-500 line-through">
                                    ยกเลิก
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-nowrap items-center gap-1 whitespace-nowrap">
                                {po.createdByRole === 'site' && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                                    PO หน้างาน
                                  </span>
                                )}
                                {appStatus === 'PENDING_APPROVAL' && (
                                  <span
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                      waitingOffice
                                        ? 'bg-sky-50 text-sky-800 border-sky-200'
                                        : 'bg-amber-50 text-amber-800 border-amber-200'
                                    }`}
                                  >
                                    <Clock className="w-2.5 h-2.5" />
                                    <span>
                                      {waitingOffice
                                        ? 'รอ Office ตรวจ/ลงราคา'
                                        : po.createdByRole === 'site' && po.officeReviewedBy
                                        ? 'Office ตรวจแล้ว · รอ Admin'
                                        : 'รออนุมัติ (Admin)'}
                                    </span>
                                  </span>
                                )}
                                {appStatus === 'REVISION_REQUIRED' && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-800 border border-rose-200">
                                    <XCircle className="w-2.5 h-2.5" />
                                    <span>
                                      {revTarget === 'site' ? 'แจ้งแก้ไข (รอ Site)' : 'แจ้งแก้ไข (รอ Office)'}
                                    </span>
                                  </span>
                                )}
                                {appStatus === 'APPROVED' && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    <ShieldCheck className="w-2.5 h-2.5" />
                                    <span>อนุมัติแล้ว</span>
                                  </span>
                                )}
                              </div>
                              {appStatus === 'REVISION_REQUIRED' && po.revisionNote && (
                                <div className="text-[10px] text-rose-700 max-w-[180px] truncate" title={po.revisionNote}>
                                  {po.revisionNote}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        {(() => {
                          const appStatus = getPoApprovalStatus(po);
                          const waitingOffice = isPoPendingOfficeReview(po);
                          const rowCanEdit = canEditPoByRole(po, role, stats.billCount, isReadOnly);
                          const rowCanAttach =
                            Boolean(po.attachmentDataUrl) ||
                            canEdit ||
                            rowCanEdit;
                          const generalMissingPrices =
                            po.materialTrack === 'general' &&
                            po.lines.some((l) => !(Number(l.unitPriceExclVat) > 0));
                          return (
                            <div className="inline-flex items-center gap-1">
                              {role === 'office' &&
                                !isReadOnly &&
                                waitingOffice &&
                                onVerifySitePo && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (generalMissingPrices) {
                                        openEditPo(po);
                                      } else {
                                        onVerifySitePo(po.id);
                                      }
                                    }}
                                    title={
                                      generalMissingPrices
                                        ? 'เปิดลงราคาต่อหน่วย & VAT แล้วส่ง Admin อนุมัติ'
                                        : 'ยืนยันตรวจรายการหน้างาน แล้วส่ง Admin อนุมัติ'
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>
                                      {generalMissingPrices ? 'ลงราคา/ตรวจ PO' : 'ตรวจแล้ว → ส่ง Admin'}
                                    </span>
                                  </button>
                                )}
                              {role === 'office' &&
                                !isReadOnly &&
                                po.createdByRole === 'site' &&
                                appStatus === 'PENDING_APPROVAL' &&
                                onRequestPoRevision && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRevisionTargetPo(po);
                                      setRevisionTargetRoleInput('site');
                                      setRevisionReasonInput(po.revisionNote || '');
                                    }}
                                    title="ส่งกลับให้หน้างาน (Site) แก้ไขใบสั่งซื้อ"
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded"
                                  >
                                    <XCircle className="w-3 h-3" />
                                    <span>ส่งแก้ (Site)</span>
                                  </button>
                                )}
                              {role === 'admin' &&
                                !isReadOnly &&
                                appStatus !== 'APPROVED' &&
                                onApprovePo && (
                                  <button
                                    type="button"
                                    onClick={() => onApprovePo(po.id)}
                                    title={
                                      waitingOffice && generalMissingPrices
                                        ? 'คำเตือน: PO หน้างานใบนี้ยังไม่ได้ลงราคาต่อหน่วยโดย Office'
                                        : 'อนุมัติใบสั่งซื้อ (PO)'
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>อนุมัติ</span>
                                  </button>
                                )}
                              {role === 'admin' &&
                                !isReadOnly &&
                                appStatus === 'PENDING_APPROVAL' &&
                                onRequestPoRevision && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRevisionTargetPo(po);
                                      setRevisionTargetRoleInput(getPoRevisionTargetRole(po));
                                      setRevisionReasonInput(po.revisionNote || '');
                                    }}
                                    title="ส่งกลับแก้ไข PO"
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded"
                                  >
                                    <XCircle className="w-3 h-3" />
                                    <span>ส่งแก้</span>
                                  </button>
                                )}
                              {showFinancials && onInspectPoMatrix && (
                                <button
                                  type="button"
                                  onClick={() => onInspectPoMatrix(po.id)}
                                  title="เปิดหน้าตรวจสอบรับตาม PO"
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded"
                                >
                                  <Table2 className="w-3.5 h-3.5" />
                                  <span>ตรวจรับ ({stats.billCount})</span>
                                </button>
                              )}
                              {rowCanEdit && onUpdatePo && (
                                <button
                                  type="button"
                                  onClick={() => openEditPo(po)}
                                  title={
                                    showFinancials
                                      ? 'แก้ไขใบสั่งซื้อ / ราคา PO'
                                      : 'แก้ไขใบสั่งซื้อหน้างาน (PO)'
                                  }
                                  className="p-1 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {rowCanAttach && (
                                <button
                                  type="button"
                                  onClick={() => docCtx?.openViewer('po', po.orderNo, po.id)}
                                  title={
                                    po.attachmentDataUrl
                                      ? rowCanEdit || canEdit
                                        ? 'ดู / เปลี่ยนเอกสารแนบ PO'
                                        : 'ดูเอกสารแนบ PO'
                                      : 'แนบเอกสาร PO ย้อนหลัง'
                                  }
                                  className={`p-1 rounded ${
                                    po.attachmentDataUrl
                                      ? 'text-blue-700 hover:bg-blue-50'
                                      : 'text-slate-400 hover:text-blue-700 hover:bg-blue-50'
                                  }`}
                                >
                                  {po.attachmentDataUrl ? (
                                    <FileImage className="w-3.5 h-3.5" />
                                  ) : (
                                    <Paperclip className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                              {role === 'admin' && !isReadOnly && stats.billCount === 0 && (
                                <button
                                  type="button"
                                  onClick={() => onDeletePo(po.id)}
                                  title="ลบ PO"
                                  className="p-1 text-slate-400 hover:text-rose-700 rounded"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit PO Split Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {editingPoId ? 'แก้ไขใบสั่งซื้อ (PO)' : 'สร้างใบสั่งซื้อ (PO)'} —{' '}
                  {materialTrack === 'concrete'
                    ? 'คอนกรีตผสมเสร็จ'
                    : materialTrack === 'general'
                    ? 'วัสดุก่อสร้างทั่วไป'
                    : 'หิน ทราย (โรงโม่)'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {materialTrack === 'general'
                    ? 'ระบุจำนวนสั่งและราคาตกลงตาม PO (ถ้ามี) เพื่อใช้เทียบยอดรับของและวางบิลหลายรอบอัตโนมัติ'
                    : 'ใช้ควบคุมจำนวนสั่งเทียบกับยอดรับเข้าจริงจาก DO (อ้างอิงราคากลางตามวันที่จัดส่ง)'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-auto p-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 space-y-4 text-xs">
                  {!showFinancials && (
                    <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] space-y-0.5">
                      <div className="font-semibold">
                        บันทึกใบสั่งซื้อหน้างาน (Site PO) — ระบบซ่อนข้อมูลราคาและเครดิต
                      </div>
                      <div>
                        ต้องแนบภาพถ่ายใบสั่งซื้อที่เขียนหน้างานด้านขวา แล้วส่งต่อให้ Office ตรวจ/ลงราคา และ Admin อนุมัติก่อนรับของ (DO)
                      </div>
                    </div>
                  )}
                  {showFinancials && editingPoObj?.createdByRole === 'site' && (
                    <div className="px-3 py-2 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 text-[11px] space-y-0.5">
                      <div className="font-semibold">
                        ใบสั่งซื้อนี้เปิดมาจากหน้างาน (Site PO)
                      </div>
                      <div>
                        โปรดตรวจชื่อคู่ค้า รายการ จำนวนสั่ง เทียบกับภาพถ่ายใบ PO ด้านขวา พร้อมระบุราคา/VAT ให้ครบก่อนส่ง Admin อนุมัติ
                      </div>
                    </div>
                  )}
                  {formError && (
                    <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg">
                      {formError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        เล่มที่ / เลขที่ PO <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        list="poPendingOrderNoSuggest"
                        value={orderNo}
                        onChange={(e) => setOrderNo(e.target.value)}
                        placeholder={
                          materialTrack === 'concrete'
                            ? 'เช่น PO-CON-6911-03'
                            : materialTrack === 'general'
                            ? 'เช่น PO-MAT-6911-08'
                            : 'เช่น PO-STN-6911-12'
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                      />
                      <datalist id="poPendingOrderNoSuggest">
                        {pendingDoOrderNos.map((no) => (
                          <option key={no} value={no}>
                            {no} · มี DO รอผูก PO
                          </option>
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">วันที่ในใบสั่ง</label>
                      <input
                        type="date"
                        required
                        value={orderDate}
                        onChange={(e) => setOrderDate(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        {materialTrack === 'concrete'
                          ? 'โรงปูน / แพลนต์คอนกรีต'
                          : materialTrack === 'stone'
                          ? 'โรงโม่ / ผู้ขายหิน-ทราย'
                          : 'ร้านค้าวัสดุ / ซัพพลายเออร์'}{' '}
                        <span className="text-rose-600">*</span>
                      </label>
                      <PartnerSelectControl
                        required
                        value={supplier}
                        onChange={(nextName) => {
                          setSupplier(nextName);
                          if (!editingPoId) {
                            const matched = findPartnerByName(partners, nextName);
                            if (!paymentTermText.trim() && matched?.creditDays && matched.creditDays > 0) {
                              setPaymentTermText(`เครดิต ${matched.creditDays} วัน`);
                            }
                            if (matched?.isVatRegistered === false) {
                              setVatMode('NO_VAT');
                            } else if (matched?.isVatRegistered === true && vatMode === 'NO_VAT') {
                              setVatMode('EXCL_VAT');
                            }
                          }
                        }}
                        partners={partners}
                        partnerRole="SUPPLIER"
                        role={role}
                        onQuickAddPartner={onQuickAddPartner}
                        placeholder={
                          materialTrack === 'concrete'
                            ? 'เลือกจากทะเบียน เช่น ซีแพค (CPAC) นางรอง'
                            : materialTrack === 'stone'
                            ? 'เลือกจากทะเบียน เช่น โรงโม่ศิลาชัย'
                            : 'เลือกจากทะเบียน เช่น ร้านไทยวัสดุ สตีล'
                        }
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">ผู้ขอซื้อ / ผู้เบิก</label>
                      <input
                        type="text"
                        value={requester}
                        onChange={(e) => setRequester(e.target.value)}
                        placeholder="ชื่อวิศวกร / โฟร์แมน"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  {showFinancials && materialTrack === 'general' && (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="sm:col-span-5">
                        <label className="block font-medium text-slate-700 mb-1">
                          เงื่อนไขเครดิต / ชำระเงิน
                        </label>
                        <input
                          type="text"
                          value={paymentTermText}
                          onChange={(e) => setPaymentTermText(e.target.value)}
                          placeholder="เช่น เครดิต 30 วัน หรือ วางตั๋วอาวัล 60 วัน"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div className="sm:col-span-7">
                        <label className="block font-medium text-slate-700 mb-1">
                          รูปแบบราคาและ VAT 7% ของใบ PO
                        </label>
                        <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-200/70 rounded-lg text-[11px]">
                          {(
                            [
                              { id: 'EXCL_VAT', label: 'ก่อน VAT (+7%)' },
                              { id: 'INCL_VAT', label: 'รวม VAT (ถอด 7/107)' },
                              { id: 'NO_VAT', label: 'ไม่มี VAT (0%)' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setVatMode(opt.id)}
                              className={`px-2 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                                vatMode === opt.id
                                  ? 'bg-white text-slate-900 shadow-2xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {showFinancials &&
                    selectedSupplierPartner &&
                    ((selectedSupplierPartner.isVatRegistered === false &&
                      materialTrack === 'general' &&
                      vatMode !== 'NO_VAT') ||
                      (normalizeTaxDigits(selectedSupplierPartner.taxId).length === 13 &&
                        !isValidThaiTaxChecksum(selectedSupplierPartner.taxId))) && (
                      <div className="px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-[11px] space-y-1">
                        {selectedSupplierPartner.isVatRegistered === false &&
                          materialTrack === 'general' &&
                          vatMode !== 'NO_VAT' && (
                            <div className="flex items-start gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                              <span>
                                คู่ค้า <strong>{selectedSupplierPartner.name}</strong>{' '}
                                {getPartnerPndFormLabel(selectedSupplierPartner)
                                  ? `(${getPartnerPndFormLabel(selectedSupplierPartner)}) `
                                  : ''}
                                ไม่ได้จดทะเบียน VAT (ภ.พ.20) — แนะนำเลือก{' '}
                                <strong>&quot;ไม่มี VAT (0%)&quot;</strong> เพื่อไม่ให้เกิดใบกำกับภาษีต้องห้าม
                              </span>
                            </div>
                          )}
                        {normalizeTaxDigits(selectedSupplierPartner.taxId).length === 13 &&
                          !isValidThaiTaxChecksum(selectedSupplierPartner.taxId) && (
                            <div className="flex items-start gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                              <span>
                                เลขผู้เสียภาษี {selectedSupplierPartner.taxId} ของคู่ค้าไม่ตรง Checksum
                                มาตรฐานกรมสรรพากร โปรดตรวจเทียบ ภ.พ.20 / บัตร ปชช.
                              </span>
                            </div>
                          )}
                      </div>
                    )}

                  {matchedPendingDos.length > 0 && (
                    <div className="px-3 py-2 rounded-lg border border-blue-200 bg-blue-50 text-blue-900 text-[11px] flex flex-wrap items-center justify-between gap-2">
                      <span>
                        พบใบส่งของ (DO) ที่คีย์เลขที่ PO นี้ล่วงหน้าแล้ว{' '}
                        <strong className="font-mono">{matchedPendingDos.length}</strong> ฉบับ (รวม{' '}
                        <strong className="font-mono">
                          {formatNumber(
                            matchedPendingDos.reduce((sum, d) => sum + getDoTotalQty(d), 0)
                          )}
                        </strong>{' '}
                        {getDefaultUnitForTrack(materialTrack)}) — ระบบจะเชื่อมยอดให้อัตโนมัติหลังบันทึก
                      </span>
                      {!supplier.trim() && matchedPendingDos[0]?.supplier && (
                        <button
                          type="button"
                          onClick={() => setSupplier(matchedPendingDos[0].supplier)}
                          className="px-2 py-1 bg-white border border-blue-300 rounded text-[11px] font-medium text-blue-800 hover:bg-blue-100 whitespace-nowrap"
                        >
                          ดึงผู้ขาย ({matchedPendingDos[0].supplier})
                        </button>
                      )}
                    </div>
                  )}

                  {/* Line Items */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800">รายการสินค้าในใบสั่งซื้อ</span>
                      <button
                        type="button"
                        onClick={() =>
                          setLines((prev) => [
                            ...prev,
                            {
                              materialTrack,
                              itemCode: '',
                              description: '',
                              unit: getDefaultUnitForTrack(materialTrack),
                              orderedQty: 0,
                              unitPriceExclVat: 0,
                              unitPriceInput: 0,
                              boqItemId: '',
                            },
                          ])
                        }
                        className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded"
                      >
                        + เพิ่มรายการ
                      </button>
                    </div>

                    <div className="border border-slate-200 rounded-lg overflow-x-auto ledger-scroll">
                      <table className="w-max min-w-full text-[11px] text-left">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <tr>
                            <th className="p-2 min-w-[170px] whitespace-nowrap">รายการ / สเปค *</th>
                            <th className="p-2 min-w-[84px] text-right whitespace-nowrap">จำนวนสั่ง *</th>
                            <th className="p-2 min-w-[72px] whitespace-nowrap">หน่วย</th>
                            {showFinancials && materialTrack === 'general' && (
                              <>
                                <th className="p-2 min-w-[116px] text-right whitespace-nowrap">
                                  {vatMode === 'INCL_VAT' ? 'ราคา/หน่วย (รวม VAT)' : 'ราคา/หน่วย'}
                                </th>
                                <th className="p-2 min-w-[100px] text-right whitespace-nowrap">
                                  {vatMode === 'INCL_VAT' ? 'รวม (รวม VAT)' : 'รวมก่อน VAT'}
                                </th>
                              </>
                            )}
                            <th className="p-2 min-w-[112px] whitespace-nowrap">ผูกหมวด BOQ</th>
                            <th className="p-2 w-8"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {lines.map((line, idx) => {
                            const lineAmt = round2(
                              Number(line.orderedQty || 0) * Number(line.unitPriceInput || 0)
                            );
                            return (
                              <tr key={line.id || idx}>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    required
                                    value={line.description}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setLines((prev) =>
                                        prev.map((row, i) =>
                                          i === idx ? { ...row, description: val } : row
                                        )
                                      );
                                    }}
                                    placeholder={
                                      materialTrack === 'concrete'
                                        ? 'เช่น 240 KSC'
                                        : materialTrack === 'stone'
                                        ? 'เช่น หิน 3/4 นิ้ว'
                                        : 'เช่น ข้ออ้อย SD40 12x10ม.'
                                    }
                                    className="w-full px-2 py-1.5 border border-slate-300 rounded"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="number"
                                    min="0.01"
                                    step="0.01"
                                    required
                                    value={line.orderedQty || ''}
                                    onChange={(e) => {
                                      const val = Number(e.target.value);
                                      setLines((prev) =>
                                        prev.map((row, i) =>
                                          i === idx ? { ...row, orderedQty: val } : row
                                        )
                                      );
                                    }}
                                    className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono text-right"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    required
                                    value={line.unit}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setLines((prev) =>
                                        prev.map((row, i) =>
                                          i === idx ? { ...row, unit: val } : row
                                        )
                                      );
                                    }}
                                    className="w-full px-2 py-1.5 border border-slate-300 rounded"
                                  />
                                </td>
                                {showFinancials && materialTrack === 'general' && (
                                  <>
                                    <td className="p-1.5">
                                      <input
                                        type="number"
                                        min="0"
                                        step="0.0001"
                                        value={line.unitPriceInput || ''}
                                        onChange={(e) => {
                                          const val = Number(e.target.value);
                                          setLines((prev) =>
                                            prev.map((row, i) =>
                                              i === idx
                                                ? { ...row, unitPriceInput: val, unitPriceExclVat: val }
                                                : row
                                            )
                                          );
                                        }}
                                        placeholder="0.00"
                                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono text-right"
                                      />
                                    </td>
                                    <td className="p-1.5 text-right font-mono tabular-nums font-medium text-slate-800 whitespace-nowrap">
                                      {lineAmt > 0 ? formatCurrency(lineAmt) : '-'}
                                    </td>
                                  </>
                                )}
                                <td className="p-1.5">
                                  <select
                                    value={line.boqItemId || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setLines((prev) =>
                                        prev.map((row, i) =>
                                          i === idx ? { ...row, boqItemId: val } : row
                                        )
                                      );
                                    }}
                                    className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                                  >
                                    <option value="">-- ไม่ผูก --</option>
                                    {boqItems.map((b) => (
                                      <option key={b.id} value={b.id}>
                                        {b.itemCode}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="p-1.5 text-center">
                                  {lines.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLines((prev) => prev.filter((_, i) => i !== idx))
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

                    {showFinancials && materialTrack === 'general' && draftVatTotals.grand > 0 && (
                      <div className="flex flex-wrap items-center justify-end gap-4 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono">
                        <span>
                          ราคาสินค้า (ก่อน VAT): <strong>{formatCurrency(draftVatTotals.sub)}</strong>
                        </span>
                        {vatMode !== 'NO_VAT' && (
                          <span>
                            VAT 7%{vatMode === 'INCL_VAT' ? ' (ถอด 7/107)' : ''}:{' '}
                            <strong>{formatCurrency(draftVatTotals.vat)}</strong>
                          </span>
                        )}
                        <span className="text-blue-900">
                          รวมเงินทั้งสิ้น PO:{' '}
                          <strong>{formatCurrency(draftVatTotals.grand, true)}</strong>
                        </span>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">หมายเหตุ</label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="เช่น จุดส่งมอบหรือเงื่อนไขเพิ่มเติม"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="lg:col-span-5 space-y-2">
                  {!showFinancials && (
                    <div className="text-[11px] font-semibold text-slate-700">
                      ภาพถ่ายใบสั่งซื้อที่เขียนหน้างาน <span className="text-rose-600">* (บังคับ)</span>
                    </div>
                  )}
                  <ImagePreviewPane
                    dataUrl={attachmentDataUrl}
                    fileName={attachmentName}
                    onChange={(url, name) => {
                      setAttachmentDataUrl(url);
                      setAttachmentName(name);
                    }}
                    emptyTitle={
                      !showFinancials
                        ? 'แนบรูปถ่ายใบสั่งซื้อ (PO) ที่เขียนหน้างาน (บังคับ)'
                        : 'คลิกเลือก หรือลากภาพใบสั่งซื้อ (PO) มาวาง'
                    }
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4 mt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  {editingPoId
                    ? role === 'office' && editingPoObj?.createdByRole === 'site' && !editingPoObj.officeReviewedBy
                      ? 'บันทึกตรวจ/ลงราคา & ส่ง Admin อนุมัติ'
                      : 'บันทึกการแก้ไข PO'
                    : !showFinancials
                    ? 'ส่งใบสั่งซื้อหน้างานให้ Office ตรวจ'
                    : materialTrack === 'concrete'
                    ? 'บันทึก PO คอนกรีตผสมเสร็จ'
                    : materialTrack === 'general'
                    ? 'บันทึก PO วัสดุก่อสร้างทั่วไป'
                    : 'บันทึก PO หิน ทราย (โรงโม่)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {revisionTargetPo && onRequestPoRevision && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setRevisionTargetPo(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-3 shadow-xl text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                ส่งกลับแก้ไข PO ({revisionTargetPo.orderNo})
              </h3>
              <button
                type="button"
                onClick={() => setRevisionTargetPo(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-600">
              {role === 'office'
                ? 'ระบุเหตุผลเพื่อส่งกลับให้หน้างาน (Site) ปรับแก้ไขข้อมูลหรือถ่ายรูปใบสั่งซื้อใหม่'
                : 'ระบุเหตุผลหรือรายการที่ต้องปรับแก้ไข เพื่อส่งกลับไปปรับปรุง PO'}
            </p>
            {role === 'admin' && revisionTargetPo.createdByRole === 'site' && (
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg text-[11px]">
                <button
                  type="button"
                  onClick={() => setRevisionTargetRoleInput('office')}
                  className={`px-2 py-1.5 rounded font-medium transition-colors ${
                    revisionTargetRoleInput === 'office'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ส่งกลับ Office (แก้ราคา/VAT)
                </button>
                <button
                  type="button"
                  onClick={() => setRevisionTargetRoleInput('site')}
                  className={`px-2 py-1.5 rounded font-medium transition-colors ${
                    revisionTargetRoleInput === 'site'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ส่งกลับ Site (แก้รายการ/รูป)
                </button>
              </div>
            )}
            <textarea
              rows={3}
              value={revisionReasonInput}
              onChange={(e) => setRevisionReasonInput(e.target.value)}
              placeholder={
                role === 'office' || revisionTargetRoleInput === 'site'
                  ? 'เช่น รูปใบ PO ไม่ชัด / ชื่อร้านค้าหรือจำนวนไม่ตรงกับใบเขียนมือ'
                  : 'เช่น ราคาต่อหน่วยสูงกว่าราคากลาง / จำนวนสั่งเกิน BOQ'
              }
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRevisionTargetPo(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => {
                  const reason = revisionReasonInput.trim();
                  if (!reason) return;
                  onRequestPoRevision(
                    revisionTargetPo.id,
                    reason,
                    role === 'office' ? 'site' : revisionTargetRoleInput
                  );
                  setRevisionTargetPo(null);
                  setRevisionReasonInput('');
                }}
                disabled={!revisionReasonInput.trim()}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-40"
              >
                ยืนยันส่งกลับแก้ไข
              </button>
            </div>
          </div>
        </div>
      )}

      <CsvImportModal
        open={showCsvImportModal}
        onClose={() => setShowCsvImportModal(false)}
        modes={poImportModes}
      />
    </div>
  );
};
