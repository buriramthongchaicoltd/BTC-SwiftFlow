import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileImage,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  BoqItem,
  ConcretePriceEntry,
  DeliveryOrder,
  MaterialTrack,
  PartnerMasterEntry,
  PartnerRole,
  PurchaseRequisition,
  PurchaseRequisitionLine,
  PurchaseRequisitionStatus,
  UserRole,
} from '../types/procurement';
import {
  formatNumber,
  formatThaiDate,
  generateNextDocNo,
  getTodayIso,
  isDoLinkedToPr,
} from '../utils/formatters';
import { PartnerSelectControl } from './PartnerSelectControl';
import { CompactDocAttachField, DocRefBadge, useDocAttachment } from '../contexts/DocAttachmentContext';

interface PurchaseRequisitionModuleProps {
  projectId: string;
  role: UserRole;
  isReadOnly?: boolean;
  purchaseRequisitions: PurchaseRequisition[];
  deliveryOrders: DeliveryOrder[];
  boqItems: BoqItem[];
  concretePrices: ConcretePriceEntry[];
  partners: PartnerMasterEntry[];
  onQuickAddPartner?: (payload: {
    name: string;
    roles: PartnerRole[];
    creditDays?: number;
    source: 'MASTER' | 'SITE_QUICK';
  }) => void;
  onSavePr: (
    payload: Omit<
      PurchaseRequisition,
      'id' | 'status' | 'linkedPoId' | 'linkedPoNo' | 'createdAt' | 'updatedAt' | 'version'
    >
  ) => void;
  onUpdatePr: (
    id: string,
    payload: Omit<
      PurchaseRequisition,
      'id' | 'status' | 'linkedPoId' | 'linkedPoNo' | 'createdAt' | 'updatedAt' | 'version'
    >
  ) => void;
  onCancelPr: (id: string) => void;
  onDeletePr: (id: string) => void;
  onGoToExpressPo?: () => void;
  externalDocId?: string;
  externalDocSignal?: number;
}

type PrLineDraft = Omit<PurchaseRequisitionLine, 'id'> & { id?: string };

const TRACK_LABELS: Record<MaterialTrack, string> = {
  concrete: 'คอนกรีต',
  general: 'วัสดุทั่วไป',
  stone: 'หิน-ทราย',
  fuel: 'น้ำมันเชื้อเพลิง',
};

const getDefaultUnit = (track: MaterialTrack): string =>
  track === 'concrete'
    ? 'คิว'
    : track === 'stone'
      ? 'ตัน'
      : track === 'fuel'
        ? 'ลิตร'
        : 'ชิ้น';

export const PurchaseRequisitionModule: React.FC<PurchaseRequisitionModuleProps> = ({
  projectId,
  role,
  isReadOnly = false,
  purchaseRequisitions,
  deliveryOrders,
  boqItems,
  concretePrices,
  partners,
  onQuickAddPartner,
  onSavePr,
  onUpdatePr,
  onCancelPr,
  onDeletePr,
  onGoToExpressPo,
  externalDocId,
  externalDocSignal = 0,
}) => {
  const docCtx = useDocAttachment();
  const [trackFilter, setTrackFilter] = useState<'all' | MaterialTrack>('all');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PurchaseRequisitionStatus>('ALL');
  const [search, setSearch] = useState('');

  // Modal & Form State
  const [showModal, setShowModal] = useState(false);
  const [editingPrId, setEditingPrId] = useState<string | null>(null);
  const [prNo, setPrNo] = useState('');
  const [requestDate, setRequestDate] = useState(getTodayIso());
  const [neededDate, setNeededDate] = useState('');
  const [materialTrack, setMaterialTrack] = useState<MaterialTrack>('concrete');
  const [suggestedSupplier, setSuggestedSupplier] = useState('');
  const [requester, setRequester] = useState('');
  const [notes, setNotes] = useState('');
  const [attachmentDataUrl, setAttachmentDataUrl] = useState<string | undefined>();
  const [attachmentName, setAttachmentName] = useState<string | undefined>();
  const [lines, setLines] = useState<PrLineDraft[]>([
    {
      materialTrack: 'concrete',
      itemCode: '',
      description: '',
      unit: 'คิว',
      requestedQty: 0,
      boqItemId: '',
    },
  ]);
  const [formError, setFormError] = useState('');

  const concreteSpecSuggestions = useMemo(() => {
    const map = new Map<string, { itemCode: string; unit: string }>();
    concretePrices.forEach((c) => {
      const key = c.strength.trim();
      if (key && !map.has(key)) {
        map.set(key, { itemCode: c.productCode || '', unit: c.unit || 'คิว' });
      }
    });
    return Array.from(map.entries()).map(([strength, meta]) => ({
      strength,
      ...meta,
    }));
  }, [concretePrices]);

  const counts = useMemo(() => {
    const total = purchaseRequisitions.length;
    const pendingPo = purchaseRequisitions.filter((p) => p.status === 'PENDING_PO').length;
    const issuedPo = purchaseRequisitions.filter((p) => p.status === 'PO_ISSUED').length;
    const cancelled = purchaseRequisitions.filter((p) => p.status === 'CANCELLED').length;
    return { total, pendingPo, issuedPo, cancelled };
  }, [purchaseRequisitions]);

  const earlyDoCountMap = useMemo(() => {
    const map = new Map<string, number>();
    purchaseRequisitions.forEach((pr) => {
      const cnt = deliveryOrders.filter((d) => isDoLinkedToPr(d, pr)).length;
      map.set(pr.id, cnt);
    });
    return map;
  }, [purchaseRequisitions, deliveryOrders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...purchaseRequisitions]
      .sort(
        (a, b) =>
          (b.requestDate || '').localeCompare(a.requestDate || '') ||
          (b.createdAt || '').localeCompare(a.createdAt || '')
      )
      .filter((pr) => {
        if (trackFilter !== 'all' && pr.materialTrack !== trackFilter) return false;
        if (statusFilter !== 'ALL' && pr.status !== statusFilter) return false;
        if (!q) return true;
        const lineText = pr.lines.map((l) => `${l.itemCode} ${l.description}`).join(' ');
        return (
          pr.prNo.toLowerCase().includes(q) ||
          pr.suggestedSupplier.toLowerCase().includes(q) ||
          pr.requester.toLowerCase().includes(q) ||
          (pr.linkedPoNo || '').toLowerCase().includes(q) ||
          lineText.toLowerCase().includes(q)
        );
      });
  }, [purchaseRequisitions, trackFilter, statusFilter, search]);

  const resetForm = (targetTrack: MaterialTrack = 'concrete') => {
    setEditingPrId(null);
    setPrNo('');
    setRequestDate(getTodayIso());
    setNeededDate('');
    setMaterialTrack(targetTrack);
    setSuggestedSupplier('');
    setRequester('');
    setNotes('');
    setAttachmentDataUrl(undefined);
    setAttachmentName(undefined);
    setLines([
      {
        materialTrack: targetTrack,
        itemCode: '',
        description: targetTrack === 'stone' ? 'หิน 3/4 นิ้ว' : '',
        unit: getDefaultUnit(targetTrack),
        requestedQty: 0,
        boqItemId: '',
      },
    ]);
    setFormError('');
  };

  const openCreateModal = (targetTrack: MaterialTrack) => {
    resetForm(targetTrack);
    setShowModal(true);
  };

  const openEditModal = (pr: PurchaseRequisition) => {
    setEditingPrId(pr.id);
    setPrNo(pr.prNo);
    setRequestDate(pr.requestDate);
    setNeededDate(pr.neededDate || '');
    setMaterialTrack(pr.materialTrack);
    setSuggestedSupplier(pr.suggestedSupplier || '');
    setRequester(pr.requester || '');
    setNotes(pr.notes || '');
    setAttachmentDataUrl(pr.attachmentDataUrl);
    setAttachmentName(pr.attachmentName);
    setLines(
      pr.lines.length > 0
        ? pr.lines.map((l) => ({
            id: l.id,
            materialTrack: l.materialTrack,
            itemCode: l.itemCode,
            description: l.description,
            unit: l.unit,
            requestedQty: l.requestedQty,
            boqItemId: l.boqItemId || '',
          }))
        : [
            {
              materialTrack: pr.materialTrack,
              itemCode: '',
              description: '',
              unit: getDefaultUnit(pr.materialTrack),
              requestedQty: 0,
              boqItemId: '',
            },
          ]
    );
    setFormError('');
    setShowModal(true);
  };

  React.useEffect(() => {
    if (!externalDocId || externalDocSignal <= 0) return;
    const target = purchaseRequisitions.find((p) => p.id === externalDocId);
    if (!target) return;
    setTrackFilter('all');
    setStatusFilter('ALL');
    setSearch(target.prNo);
    if (!isReadOnly && target.status === 'PENDING_PO') {
      openEditModal(target);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDocId, externalDocSignal]);

  const handleGenerateNextPrNo = () => {
    const next = generateNextDocNo(
      'PR',
      purchaseRequisitions.map((p) => p.prNo)
    );
    setPrNo(next);
  };

  const handleTrackChangeInModal = (nextTrack: MaterialTrack) => {
    setMaterialTrack(nextTrack);
    setLines((prev) =>
      prev.map((l) => ({
        ...l,
        materialTrack: nextTrack,
        unit: l.description.trim() ? l.unit : getDefaultUnit(nextTrack),
      }))
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const cleanPrNo = prNo.trim();
    if (!cleanPrNo) {
      setFormError('กรุณาระบุเลขที่ใบขอสั่งซื้อ (PR) หรือกด "รันเลขอัตโนมัติ"');
      return;
    }
    if (!requestDate) {
      setFormError('กรุณาระบุวันที่ขอสั่งซื้อ');
      return;
    }
    const isDuplicate = purchaseRequisitions.some(
      (p) =>
        p.id !== editingPrId &&
        p.prNo.trim().toLowerCase() === cleanPrNo.toLowerCase()
    );
    if (isDuplicate) {
      setFormError(`เลขที่ใบขอสั่งซื้อ "${cleanPrNo}" มีอยู่ในโครงการแล้ว`);
      return;
    }
    const validLines = lines.filter(
      (l) => l.description.trim() && Number(l.requestedQty) > 0
    );
    if (validLines.length === 0) {
      setFormError('กรุณากรอกรายการวัสดุและจำนวนขอซื้อมากกว่า 0 อย่างน้อย 1 รายการ');
      return;
    }

    const payload: Omit<
      PurchaseRequisition,
      'id' | 'status' | 'linkedPoId' | 'linkedPoNo' | 'createdAt' | 'updatedAt' | 'version'
    > = {
      projectId,
      prNo: cleanPrNo,
      requestDate,
      neededDate: neededDate || undefined,
      materialTrack,
      suggestedSupplier: suggestedSupplier.trim(),
      requester: requester.trim(),
      notes: notes.trim(),
      attachmentDataUrl,
      attachmentName,
      createdByRole: role,
      lines: validLines.map((l, idx) => ({
        id: l.id || `prl-${Date.now()}-${idx}`,
        materialTrack,
        itemCode: (l.itemCode || '').trim(),
        description: l.description.trim(),
        unit: l.unit.trim() || getDefaultUnit(materialTrack),
        requestedQty: Number(l.requestedQty),
        boqItemId: l.boqItemId || undefined,
      })),
    };

    try {
      if (editingPrId) {
        onUpdatePr(editingPrId, payload);
      } else {
        onSavePr(payload);
      }
      resetForm(materialTrack);
      setShowModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกใบขอสั่งซื้อได้');
    }
  };

  return (
    <div className="space-y-4">
      {/* Workflow Guide Banner */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-2 text-xs">
        <div className="space-y-0.5">
          <div className="font-semibold text-slate-900">
            ใบขอสั่งซื้อหน้างาน (PR) — ส่งคำขอให้ Office ออกเลข PO (บัญชี Express)
          </div>
          <p className="text-[11px] text-slate-600">
            รองรับทั้งการคีย์ <strong>เลขเล่มที่เขียนมือหน้างาน</strong> หรือ{' '}
            <strong>รันเลข PR อัตโนมัติ</strong> · ระหว่างรอ Office ลงเลข PO Express
            หน้างานสามารถ <strong>รับ DO ผูกกับ PR ล่วงหน้าได้ทันที</strong>
          </p>
        </div>
        {role !== 'site' && onGoToExpressPo && counts.pendingPo > 0 && (
          <button
            type="button"
            onClick={onGoToExpressPo}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap shrink-0"
          >
            <span>ไปหน้าลงเลข PO Express ({counts.pendingPo} PR)</span>
          </button>
        )}
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-500">ใบขอสั่งซื้อทั้งหมด</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
              {counts.total}
            </div>
          </div>
          <span className="text-[11px] text-slate-400">ทุกหมวดวัสดุ</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-500">รอ Office ออก PO Express</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-amber-700 mt-0.5">
              {counts.pendingPo}
            </div>
          </div>
          <span className="text-[11px] text-amber-700 font-medium">รอผูก PO</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-500">ออก PO (Express) แล้ว</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-emerald-700 mt-0.5">
              {counts.issuedPo}
            </div>
          </div>
          <span className="text-[11px] text-emerald-700 font-medium">ผูก PO สำเร็จ</span>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="inline-flex items-center gap-0.5 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                { id: 'all', label: 'ทุกหมวด' },
                { id: 'concrete', label: 'คอนกรีต' },
                { id: 'general', label: 'วัสดุทั่วไป' },
                { id: 'stone', label: 'หิน-ทราย' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTrackFilter(t.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  trackFilter === t.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-0.5 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                { id: 'ALL', label: `ทั้งหมด (${counts.total})` },
                { id: 'PENDING_PO', label: `รอใบสั่งซื้อ (PO) (${counts.pendingPo})` },
                { id: 'PO_ISSUED', label: `ออกใบสั่งซื้อ (PO) แล้ว (${counts.issuedPo})` },
                { id: 'CANCELLED', label: `ยกเลิก (${counts.cancelled})` },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStatusFilter(s.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === s.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาเลขใบขอสั่งซื้อ (PR), ร้านค้า, ผู้ขอซื้อ หรือสินค้า..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
        </div>

        {!isReadOnly && (
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => openCreateModal('concrete')}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ขอสั่งคอนกรีต (PR)</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('general')}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ขอสั่งวัสดุทั่วไป</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('stone')}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ขอสั่งหิน-ทราย</span>
            </button>
          </div>
        )}
      </div>

      {/* PR Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">ยังไม่มีใบขอสั่งซื้อ (PR)</p>
            <p className="text-xs text-slate-500">
              กดสร้าง PR จากบิลเขียนหน้างานหรือรันเลขอัตโนมัติ เพื่อส่งให้ฝ่ายจัดซื้อ/บัญชีออกเลขใบสั่งซื้อ (PO)
            </p>
          </div>
        ) : (
          <div className="max-h-[calc(100vh-290px)] overflow-auto ledger-scroll">
            <table className="w-max min-w-full text-left border-separate border-spacing-0 text-xs [&_th]:border-b [&_th]:border-slate-200 [&_td]:border-b [&_td]:border-slate-200 [&_tbody_tr:last-child_td]:border-b-0">
              <thead className="sticky top-0 z-20">
                <tr className="bg-slate-50 text-slate-600">
                  <th className="sticky left-0 z-30 bg-slate-50 border-r border-slate-200 px-3.5 py-2.5 font-semibold whitespace-nowrap">
                    เลขที่ PR
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">วันที่ขอ / ใช้ของ</th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">หมวดวัสดุ</th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">ร้านค้าเบื้องต้น</th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">ผู้ขอซื้อ</th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">รายการขอซื้อ</th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">รับ DO ล่วงหน้า</th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">สถานะ & PO ที่ผูก</th>
                  <th className="px-3 py-2.5 font-semibold text-center whitespace-nowrap">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((pr) => {
                  const earlyDoCount = earlyDoCountMap.get(pr.id) || 0;
                  const canEditRow = !isReadOnly && pr.status === 'PENDING_PO';
                  const canDeleteRow =
                    !isReadOnly &&
                    pr.status !== 'PO_ISSUED' &&
                    earlyDoCount === 0 &&
                    (role !== 'site' || pr.status === 'PENDING_PO');
                  return (
                    <tr key={pr.id} className="group bg-white hover:bg-slate-50">
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 border-r border-slate-200 px-3.5 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        <DocRefBadge kind="pr" docNo={pr.prNo} docId={pr.id} />
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                        <div>{formatThaiDate(pr.requestDate)}</div>
                        {pr.neededDate && (
                          <div className="text-[10px] text-slate-500">
                            ใช้ {formatThaiDate(pr.neededDate)}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-700 whitespace-nowrap">
                        {TRACK_LABELS[pr.materialTrack]}
                      </td>
                      <td className="px-3.5 py-2.5 min-w-[160px] max-w-[220px]">
                        {pr.suggestedSupplier ? (
                          <div className="font-medium text-slate-900 truncate" title={pr.suggestedSupplier}>
                            {pr.suggestedSupplier}
                          </div>
                        ) : (
                          <span className="text-slate-400">ไม่ระบุ (ให้ Office เลือก)</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-700 whitespace-nowrap">
                        {pr.requester || '-'}
                      </td>
                      <td className="px-3.5 py-2.5 min-w-[220px] max-w-[300px]">
                        <div className="space-y-0.5">
                          {pr.lines.slice(0, 2).map((l) => (
                            <div key={l.id} className="truncate text-slate-800" title={l.description}>
                              <span>{l.description}</span>{' '}
                              <span className="font-mono text-slate-600">
                                ({formatNumber(l.requestedQty)} {l.unit})
                              </span>
                            </div>
                          ))}
                          {pr.lines.length > 2 && (
                            <div className="text-[10px] text-slate-500">
                              + อีก {pr.lines.length - 2} รายการ
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        {earlyDoCount > 0 ? (
                          <span className="font-mono font-semibold text-blue-700">
                            {earlyDoCount} DO
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        {pr.status === 'PENDING_PO' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-medium">
                            <Clock className="w-3 h-3" />
                            <span>รอออกเลข PO</span>
                          </span>
                        )}
                        {pr.status === 'PO_ISSUED' && (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-medium">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>ผูก PO</span>
                            </span>
                            {pr.linkedPoNo && (
                              <DocRefBadge kind="po" docNo={pr.linkedPoNo} docId={pr.linkedPoId} />
                            )}
                          </div>
                        )}
                        {pr.status === 'CANCELLED' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200 text-[11px] line-through">
                            <XCircle className="w-3 h-3" />
                            <span>ยกเลิก</span>
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canEditRow && (
                            <button
                              type="button"
                              onClick={() => openEditModal(pr)}
                              title="แก้ไขใบขอสั่งซื้อ (PR)"
                              className="p-1 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {(Boolean(pr.attachmentDataUrl) || !isReadOnly) && (
                            <button
                              type="button"
                              onClick={() => docCtx?.openViewer('pr', pr.prNo, pr.id)}
                              title={
                                pr.attachmentDataUrl
                                  ? 'ดู / เปลี่ยนภาพถ่ายใบขอสั่งซื้อ'
                                  : 'แนบภาพถ่ายใบขอสั่งซื้อ'
                              }
                              className={`p-1 rounded ${
                                pr.attachmentDataUrl
                                  ? 'text-blue-700 hover:bg-blue-50'
                                  : 'text-slate-400 hover:text-blue-700 hover:bg-blue-50'
                              }`}
                            >
                              {pr.attachmentDataUrl ? (
                                <FileImage className="w-3.5 h-3.5" />
                              ) : (
                                <Paperclip className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          {role !== 'site' && !isReadOnly && pr.status === 'PENDING_PO' && (
                            <button
                              type="button"
                              onClick={() => onCancelPr(pr.id)}
                              title="ยกเลิกใบขอสั่งซื้อ (PR)"
                              className="p-1 text-slate-400 hover:text-amber-700 rounded"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDeleteRow && (
                            <button
                              type="button"
                              onClick={() => onDeletePr(pr.id)}
                              title="ลบใบขอสั่งซื้อ (PR)"
                              className="p-1 text-slate-400 hover:text-rose-700 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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

      {/* Create / Edit PR Modal (No unit prices or baht totals shown!) */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {editingPrId ? 'แก้ไขใบขอสั่งซื้อ (PR)' : 'สร้างใบขอสั่งซื้อ (PR)'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  ระบุเฉพาะรายการ จำนวน และร้านค้าเบื้องต้น — ฝ่ายจัดซื้อ/บัญชีจะนำไปออกเลข PO (เช่น Express หรือโปรแกรมบัญชีอื่น) ต่อไป
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-auto p-5 space-y-4 text-xs">
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-5">
                  <label className="block font-medium text-slate-700 mb-1">
                    เลขที่ใบขอสั่งซื้อ (PR) <span className="text-rose-600">*</span>
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      required
                      value={prNo}
                      onChange={(e) => setPrNo(e.target.value)}
                      placeholder="เช่น เล่ม12/045 หรือเลขใบขอสั่งซื้อ PR-256911-0001"
                      className="flex-1 px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleGenerateNextPrNo}
                      className="inline-flex items-center gap-1 px-2.5 py-2 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>รันเลขอัตโนมัติ</span>
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-3">
                  <label className="block font-medium text-slate-700 mb-1">หมวดวัสดุ</label>
                  <select
                    value={materialTrack}
                    onChange={(e) => handleTrackChangeInModal(e.target.value as MaterialTrack)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="concrete">คอนกรีตผสมเสร็จ</option>
                    <option value="general">วัสดุก่อสร้างทั่วไป</option>
                    <option value="stone">หิน ทราย (โรงโม่)</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">
                    วันที่ขอสั่งซื้อ <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={requestDate}
                    onChange={(e) => setRequestDate(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">วันที่ต้องการใช้</label>
                  <input
                    type="date"
                    value={neededDate}
                    onChange={(e) => setNeededDate(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    ร้านค้า / ซัพพลายเออร์เบื้องต้น{' '}
                    <span className="font-normal text-slate-400">(ไม่บังคับ · Office แก้ไขได้)</span>
                  </label>
                  <PartnerSelectControl
                    value={suggestedSupplier}
                    onChange={setSuggestedSupplier}
                    partners={partners}
                    partnerRole="SUPPLIER"
                    role={role}
                    onQuickAddPartner={onQuickAddPartner}
                    placeholder="เลือกหรือพิมพ์ร้านค้าเบื้องต้น (ถ้าทราบ)"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ผู้ขอซื้อ / วิศวกร / โฟร์แมน</label>
                  <input
                    type="text"
                    value={requester}
                    onChange={(e) => setRequester(e.target.value)}
                    placeholder="ชื่อผู้ขอซื้อหน้างาน"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Lines (NO prices/totals) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">รายการวัสดุที่ขอสั่งซื้อ</span>
                  <button
                    type="button"
                    onClick={() =>
                      setLines((prev) => [
                        ...prev,
                        {
                          materialTrack,
                          itemCode: '',
                          description: '',
                          unit: getDefaultUnit(materialTrack),
                          requestedQty: 0,
                          boqItemId: '',
                        },
                      ])
                    }
                    className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded"
                  >
                    + เพิ่มรายการ
                  </button>
                </div>

                {materialTrack === 'concrete' && concreteSpecSuggestions.length > 0 && (
                  <datalist id="prConcreteSpecSuggest">
                    {concreteSpecSuggestions.map((s) => (
                      <option key={s.strength} value={s.strength} />
                    ))}
                  </datalist>
                )}

                <div className="border border-slate-200 rounded-lg overflow-x-auto">
                  <table className="w-full text-[11px] text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="p-2 w-28">รหัสสินค้า</th>
                        <th className="p-2 min-w-[200px]">รายการ / สเปค *</th>
                        <th className="p-2 w-28 text-right">จำนวนขอ *</th>
                        <th className="p-2 w-24">หน่วย</th>
                        <th className="p-2 w-36">ผูกหมวด BOQ</th>
                        <th className="p-2 w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lines.map((line, idx) => (
                        <tr key={line.id || idx}>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={line.itemCode}
                              onChange={(e) => {
                                const val = e.target.value;
                                setLines((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, itemCode: val } : row))
                                );
                              }}
                              placeholder="รหัส (ถ้ามี)"
                              className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              required
                              list={materialTrack === 'concrete' ? 'prConcreteSpecSuggest' : undefined}
                              value={line.description}
                              onChange={(e) => {
                                const val = e.target.value;
                                const matchedConcrete =
                                  materialTrack === 'concrete'
                                    ? concreteSpecSuggestions.find(
                                        (s) => s.strength.toLowerCase() === val.trim().toLowerCase()
                                      )
                                    : undefined;
                                setLines((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? {
                                          ...row,
                                          description: val,
                                          itemCode:
                                            matchedConcrete && !row.itemCode
                                              ? matchedConcrete.itemCode
                                              : row.itemCode,
                                          unit: matchedConcrete ? matchedConcrete.unit : row.unit,
                                        }
                                      : row
                                  )
                                );
                              }}
                              placeholder={
                                materialTrack === 'concrete'
                                  ? 'เช่น 240 KSC'
                                  : materialTrack === 'stone'
                                  ? 'เช่น หิน 3/4 นิ้ว'
                                  : 'เช่น เหล็กข้ออ้อย DB12 x 10ม.'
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
                              value={line.requestedQty || ''}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setLines((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, requestedQty: val } : row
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
                                  prev.map((row, i) => (i === idx ? { ...row, unit: val } : row))
                                );
                              }}
                              className="w-full px-2 py-1.5 border border-slate-300 rounded"
                            />
                          </td>
                          <td className="p-1.5">
                            <select
                              value={line.boqItemId || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setLines((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, boqItemId: val } : row))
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
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">หมายเหตุ / จุดส่งมอบ</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="เช่น เทคานชั้น 2 / ส่งหน้างานโซน B"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <CompactDocAttachField
                  label="แนบภาพถ่ายใบขอสั่งซื้อเขียนมือ (ถ้ามี)"
                  dataUrl={attachmentDataUrl}
                  fileName={attachmentName}
                  onChange={(url, name) => {
                    setAttachmentDataUrl(url);
                    setAttachmentName(name);
                  }}
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  {editingPrId ? 'บันทึกการแก้ไข PR' : 'ส่งใบขอสั่งซื้อ (PR)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
