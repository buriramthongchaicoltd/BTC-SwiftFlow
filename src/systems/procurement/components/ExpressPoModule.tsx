import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Plus,
  Search,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import {
  BoqItem,
  ConcretePriceEntry,
  DeliveryOrder,
  MaterialTrack,
  NavigationSection,
  PartnerMasterEntry,
  PartnerRole,
  PoVatMode,
  PurchaseOrder,
  PurchaseOrderLine,
  PurchaseRequisition,
  StonePriceEntry,
  UserRole,
} from '../types/procurement';
import {
  computePoStats,
  formatCurrency,
  formatNumber,
  formatThaiDate,
  getTodayIso,
  isDoLinkedToPr,
  round2,
} from '../utils/formatters';
import { findPartnerByName } from '../utils/partnerUtils';
import { PartnerSelectControl } from './PartnerSelectControl';
import { CompactDocAttachField, DocRefBadge } from '../contexts/DocAttachmentContext';

interface ExpressPoModuleProps {
  projectId: string;
  role: UserRole;
  isReadOnly?: boolean;
  purchaseRequisitions: PurchaseRequisition[];
  purchaseOrders: PurchaseOrder[];
  deliveryOrders: DeliveryOrder[];
  boqItems: BoqItem[];
  partners: PartnerMasterEntry[];
  concretePrices: ConcretePriceEntry[];
  stonePrices: StonePriceEntry[];
  onQuickAddPartner?: (payload: {
    name: string;
    roles: PartnerRole[];
    creditDays?: number;
    source: 'MASTER' | 'SITE_QUICK';
  }) => void;
  onIssueExpressPoFromPrs: (
    payload: Omit<PurchaseOrder, 'id' | 'createdAt' | 'isLocked'>,
    selectedPrIds: string[]
  ) => void;
  onNavigateSection?: (section: NavigationSection, matrixPoId?: string) => void;
  externalDocId?: string;
  externalDocSignal?: number;
}

type PoLineDraft = Omit<PurchaseOrderLine, 'id'> & {
  id?: string;
  unitPriceInput?: number;
};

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

export const ExpressPoModule: React.FC<ExpressPoModuleProps> = ({
  projectId,
  role,
  isReadOnly = false,
  purchaseRequisitions,
  purchaseOrders,
  deliveryOrders,
  boqItems,
  partners,
  concretePrices,
  stonePrices,
  onQuickAddPartner,
  onIssueExpressPoFromPrs,
  onNavigateSection,
  externalDocId,
  externalDocSignal = 0,
}) => {
  const [activeTab, setActiveTab] = useState<'queue' | 'history'>('queue');
  const [trackFilter, setTrackFilter] = useState<'all' | MaterialTrack>('all');
  const [search, setSearch] = useState('');
  const [selectedPrIds, setSelectedPrIds] = useState<Set<string>>(new Set());

  // Issue Modal State
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [orderNo, setOrderNo] = useState('');
  const [orderDate, setOrderDate] = useState(getTodayIso());
  const [expressPoDate, setExpressPoDate] = useState(getTodayIso());
  const [supplier, setSupplier] = useState('');
  const [requester, setRequester] = useState('');
  const [vatMode, setVatMode] = useState<PoVatMode>('EXCL_VAT');
  const [paymentTermText, setPaymentTermText] = useState('');
  const [notes, setNotes] = useState('');
  const [attachmentDataUrl, setAttachmentDataUrl] = useState<string | undefined>();
  const [attachmentName, setAttachmentName] = useState<string | undefined>();
  const [lines, setLines] = useState<PoLineDraft[]>([]);
  const [formError, setFormError] = useState('');

  const pendingPrs = useMemo(
    () =>
      purchaseRequisitions
        .filter((pr) => pr.status === 'PENDING_PO')
        .sort(
          (a, b) =>
            (a.requestDate || '').localeCompare(b.requestDate || '') ||
            a.prNo.localeCompare(b.prNo, 'th')
        ),
    [purchaseRequisitions]
  );

  const selectedPrList = useMemo(
    () => pendingPrs.filter((pr) => selectedPrIds.has(pr.id)),
    [pendingPrs, selectedPrIds]
  );

  const lockedTrack: MaterialTrack | null = selectedPrList[0]?.materialTrack || null;

  const earlyDosByPrId = useMemo(() => {
    const map = new Map<string, DeliveryOrder[]>();
    pendingPrs.forEach((pr) => {
      const matched = deliveryOrders.filter((d) => isDoLinkedToPr(d, pr));
      map.set(pr.id, matched);
    });
    return map;
  }, [pendingPrs, deliveryOrders]);

  const selectedEarlyDos = useMemo(() => {
    const seen = new Set<string>();
    const list: DeliveryOrder[] = [];
    selectedPrList.forEach((pr) => {
      (earlyDosByPrId.get(pr.id) || []).forEach((d) => {
        if (!seen.has(d.id)) {
          seen.add(d.id);
          list.push(d);
        }
      });
    });
    return list;
  }, [selectedPrList, earlyDosByPrId]);

  const filteredQueue = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pendingPrs.filter((pr) => {
      if (trackFilter !== 'all' && pr.materialTrack !== trackFilter) return false;
      if (!q) return true;
      const lineText = pr.lines.map((l) => `${l.itemCode} ${l.description}`).join(' ');
      return (
        pr.prNo.toLowerCase().includes(q) ||
        pr.suggestedSupplier.toLowerCase().includes(q) ||
        pr.requester.toLowerCase().includes(q) ||
        lineText.toLowerCase().includes(q)
      );
    });
  }, [pendingPrs, trackFilter, search]);

  const expressPoHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchaseOrders
      .filter((po) => po.sourceType === 'FROM_PR' || (po.prNos && po.prNos.length > 0))
      .filter((po) => {
        if (trackFilter !== 'all' && po.materialTrack !== trackFilter) return false;
        if (!q) return true;
        return (
          po.orderNo.toLowerCase().includes(q) ||
          po.supplier.toLowerCase().includes(q) ||
          (po.prNos || []).some((n) => n.toLowerCase().includes(q))
        );
      })
      .sort(
        (a, b) =>
          (b.expressPoDate || b.orderDate).localeCompare(a.expressPoDate || a.orderDate) ||
          b.createdAt.localeCompare(a.createdAt)
      );
  }, [purchaseOrders, trackFilter, search]);

  React.useEffect(() => {
    if (!externalDocId || externalDocSignal <= 0) return;
    const pr = purchaseRequisitions.find((p) => p.id === externalDocId);
    if (!pr) return;
    setActiveTab(pr.status === 'PENDING_PO' ? 'queue' : 'history');
    setTrackFilter('all');
    setSearch(pr.prNo);
  }, [externalDocId, externalDocSignal, purchaseRequisitions]);

  const togglePrSelection = (pr: PurchaseRequisition) => {
    setSelectedPrIds((prev) => {
      const next = new Set(prev);
      if (next.has(pr.id)) {
        next.delete(pr.id);
        return next;
      }
      if (lockedTrack && pr.materialTrack !== lockedTrack) {
        return prev;
      }
      next.add(pr.id);
      return next;
    });
  };

  const suggestPriceForPrLine = (
    track: MaterialTrack,
    desc: string,
    supName: string
  ): number => {
    const cleanDesc = desc.trim().toLowerCase();
    const cleanSup = supName.trim().toLowerCase();
    if (track === 'concrete') {
      const match =
        concretePrices.find(
          (c) =>
            c.strength.trim().toLowerCase() === cleanDesc &&
            (!cleanSup || c.supplier.trim().toLowerCase() === cleanSup)
        ) ||
        concretePrices.find((c) => c.strength.trim().toLowerCase() === cleanDesc);
      return match ? Number(match.priceExclVat || 0) : 0;
    }
    if (track === 'stone') {
      const match =
        stonePrices.find(
          (s) =>
            s.stoneType.trim().toLowerCase() === cleanDesc &&
            (!cleanSup || s.supplier.trim().toLowerCase() === cleanSup)
        ) ||
        stonePrices.find((s) => s.stoneType.trim().toLowerCase() === cleanDesc);
      return match ? Number(match.priceExclVat || 0) : 0;
    }
    const boqMatch = boqItems.find(
      (b) => b.description.trim().toLowerCase() === cleanDesc
    );
    return boqMatch ? Number(boqMatch.unitPrice || 0) : 0;
  };

  const openIssuePoModal = (prsToUse?: PurchaseRequisition[]) => {
    const targets = prsToUse && prsToUse.length > 0 ? prsToUse : selectedPrList;
    if (targets.length === 0) return;

    const track = targets[0].materialTrack;
    const firstSupplier =
      targets.find((p) => p.suggestedSupplier.trim())?.suggestedSupplier.trim() || '';
    const distinctRequesters = Array.from(
      new Set(targets.map((p) => p.requester.trim()).filter(Boolean))
    ).join(', ');
    const distinctNotes = targets
      .map((p) => (p.notes.trim() ? `[${p.prNo}] ${p.notes.trim()}` : ''))
      .filter(Boolean)
      .join(' · ');

    const matchedPartner = findPartnerByName(partners, firstSupplier);
    const defaultVat: PoVatMode =
      matchedPartner?.isVatRegistered === false ? 'NO_VAT' : 'EXCL_VAT';
    const defaultTerm =
      matchedPartner?.creditDays && matchedPartner.creditDays > 0
        ? `เครดิต ${matchedPartner.creditDays} วัน`
        : '';

    const mergedLines: PoLineDraft[] = [];
    targets.forEach((pr) => {
      pr.lines.forEach((pl, idx) => {
        const keyCode = (pl.itemCode || '').trim().toLowerCase();
        const keyDesc = pl.description.trim().toLowerCase();
        const keyUnit = pl.unit.trim().toLowerCase();
        const existingIdx = mergedLines.findIndex(
          (m) =>
            (keyCode && m.itemCode.trim().toLowerCase() === keyCode && m.unit.trim().toLowerCase() === keyUnit) ||
            (m.description.trim().toLowerCase() === keyDesc && m.unit.trim().toLowerCase() === keyUnit)
        );
        if (existingIdx >= 0) {
          mergedLines[existingIdx] = {
            ...mergedLines[existingIdx],
            orderedQty: round2(mergedLines[existingIdx].orderedQty + Number(pl.requestedQty || 0)),
          };
        } else {
          const hintedPrice = suggestPriceForPrLine(track, pl.description, firstSupplier);
          mergedLines.push({
            id: `pol-${Date.now()}-${mergedLines.length}-${idx}`,
            materialTrack: track,
            itemCode: pl.itemCode || '',
            description: pl.description,
            unit: pl.unit || getDefaultUnit(track),
            orderedQty: Number(pl.requestedQty || 0),
            unitPriceExclVat: hintedPrice,
            unitPriceInput: hintedPrice,
            boqItemId: pl.boqItemId || '',
          });
        }
      });
    });

    const today = getTodayIso();
    setOrderNo('');
    setOrderDate(today);
    setExpressPoDate(today);
    setSupplier(firstSupplier);
    setRequester(distinctRequesters);
    setVatMode(defaultVat);
    setPaymentTermText(defaultTerm);
    setNotes(distinctNotes);
    setAttachmentDataUrl(undefined);
    setAttachmentName(undefined);
    setLines(mergedLines);
    setFormError('');
    setShowIssueModal(true);
  };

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

  const handleSubmitExpressPo = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const targets = selectedPrList;
    if (targets.length === 0) {
      setFormError('ไม่พบใบขอสั่งซื้อ (PR) ที่เลือก');
      return;
    }
    const track = targets[0].materialTrack;
    if (targets.some((p) => p.materialTrack !== track)) {
      setFormError('ใบขอสั่งซื้อที่รวมเป็น 1 ใบ PO ต้องอยู่ในหมวดวัสดุเดียวกัน');
      return;
    }
    const cleanOrderNo = orderNo.trim();
    const cleanSupplier = supplier.trim();
    if (!cleanOrderNo || !cleanSupplier || !orderDate) {
      setFormError('กรุณาระบุเลขที่ PO, วันที่ และร้านค้า/ซัพพลายเออร์จริง');
      return;
    }
    if (
      purchaseOrders.some(
        (po) => po.orderNo.trim().toLowerCase() === cleanOrderNo.toLowerCase()
      )
    ) {
      setFormError(`เลขที่ใบสั่งซื้อ "${cleanOrderNo}" มีอยู่ในโครงการแล้ว`);
      return;
    }
    const validLines = lines.filter(
      (l) => l.description.trim() && Number(l.orderedQty) > 0
    );
    if (validLines.length === 0) {
      setFormError('กรุณาระบุรายการสินค้าและจำนวนสั่งมากกว่า 0 อย่างน้อย 1 รายการ');
      return;
    }

    const payload: Omit<PurchaseOrder, 'id' | 'createdAt' | 'isLocked'> = {
      projectId,
      orderNo: cleanOrderNo,
      orderDate,
      expressPoDate: expressPoDate || orderDate,
      sourceType: 'FROM_PR',
      prIds: targets.map((p) => p.id),
      prNos: targets.map((p) => p.prNo),
      supplier: cleanSupplier,
      requester: requester.trim(),
      materialTrack: track,
      hasVat: vatMode !== 'NO_VAT',
      vatMode,
      paymentTermText: paymentTermText.trim(),
      notes: notes.trim(),
      attachmentDataUrl,
      attachmentName,
      lines: validLines.map((l, idx) => {
        const rawInput = Number(l.unitPriceInput || 0);
        const unitIncl =
          vatMode === 'INCL_VAT' && rawInput > 0 ? round2(rawInput) : undefined;
        const unitExcl =
          rawInput > 0
            ? vatMode === 'INCL_VAT'
              ? Math.round((rawInput / 1.07 + Number.EPSILON) * 10000) / 10000
              : round2(rawInput)
            : undefined;
        return {
          id: l.id || `pol-${Date.now()}-${idx}`,
          materialTrack: track,
          itemCode: (l.itemCode || '').trim(),
          description: l.description.trim(),
          unit: l.unit.trim() || getDefaultUnit(track),
          orderedQty: Number(l.orderedQty),
          unitPriceExclVat: unitExcl,
          unitPriceInclVat: unitIncl,
          boqItemId: l.boqItemId || undefined,
        };
      }),
    };

    try {
      onIssueExpressPoFromPrs(
        payload,
        targets.map((p) => p.id)
      );
      setSelectedPrIds(new Set());
      setShowIssueModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกใบสั่งซื้อ (PO) ได้');
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Explanation */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-2 text-xs">
        <div className="space-y-0.5">
          <div className="font-semibold text-slate-900">
            ลงเลขใบสั่งซื้อ (PO) — รวมใบขอสั่งซื้อ (PR) หลายใบเป็นใบสั่งซื้อ 1 ฉบับ
          </div>
          <p className="text-[11px] text-slate-600">
            เลือก <strong>ยกใบ PR</strong> (1 ใบ หรือหลายใบในหมวดวัสดุเดียวกัน) เพื่อออกเลข PO (เช่น จาก Express หรือโปรแกรมบัญชีอื่น) · ระบบจะผูก PO กลับเข้า PR และ<strong>เชื่อม DO ที่รับล่วงหน้าให้อัตโนมัติ</strong>
          </p>
        </div>
        <div className="inline-flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'queue'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            รอลงเลข PO ({pendingPrs.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'history'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ประวัติลง PO Express ({expressPoHistory.length})
          </button>
        </div>
      </div>

      {/* Filters + Floating Combine Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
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

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาใบขอสั่งซื้อ (PR), ใบสั่งซื้อ (PO), ร้านค้า หรือรายการ..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
        </div>

        {activeTab === 'queue' && !isReadOnly && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {selectedPrList.length > 0 && (
              <>
                <span className="text-xs text-slate-600">
                  เลือกใบขอสั่งซื้อ <strong className="font-mono text-slate-900">{selectedPrList.length}</strong> ฉบับ ({TRACK_LABELS[selectedPrList[0].materialTrack]})
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedPrIds(new Set())}
                  className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 border border-slate-300 bg-white rounded-lg"
                >
                  ล้างที่เลือก
                </button>
              </>
            )}
            <button
              type="button"
              disabled={selectedPrList.length === 0}
              onClick={() => openIssuePoModal()}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                ออกเลขใบสั่งซื้อ (PO){selectedPrList.length > 0 ? ` จาก ${selectedPrList.length} ใบ PR` : ''}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Queue Tab */}
      {activeTab === 'queue' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {filteredQueue.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <ClipboardList className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">ไม่มีใบขอสั่งซื้อ (PR) ค้างรอลงเลข PO</p>
              <p className="text-xs text-slate-500">
                เมื่อหน้างานส่ง PR เข้ามาใหม่ จะแสดงในคิวนี้เพื่อให้ฝ่ายจัดซื้อ/บัญชีออกเลข PO (เช่น จาก Express หรือโปรแกรมบัญชีอื่น)
              </p>
            </div>
          ) : (
            <div className="max-h-[calc(100vh-290px)] overflow-auto ledger-scroll">
              <table className="w-max min-w-full text-left border-separate border-spacing-0 text-xs [&_th]:border-b [&_th]:border-slate-200 [&_td]:border-b [&_td]:border-slate-200 [&_tbody_tr:last-child_td]:border-b-0">
                <thead className="sticky top-0 z-20">
                  <tr className="bg-slate-50 text-slate-600">
                    <th className="p-3 w-10 text-center">เลือก</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">เลขที่ใบขอสั่งซื้อ (PR)</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">วันที่ขอ</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">หมวดวัสดุ</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">ร้านค้าเบื้องต้น (แก้ได้)</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">ผู้ขอซื้อ</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">รายการขอซื้อ</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">DO รับล่วงหน้า</th>
                    <th className="px-3 py-2.5 font-semibold text-center whitespace-nowrap">จัดการ</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredQueue.map((pr) => {
                    const checked = selectedPrIds.has(pr.id);
                    const disabledTrackMismatch =
                      Boolean(lockedTrack && !checked && pr.materialTrack !== lockedTrack);
                    const earlyDos = earlyDosByPrId.get(pr.id) || [];
                    return (
                      <tr
                        key={pr.id}
                        className={`transition-colors ${
                          checked ? 'bg-blue-50/60' : 'bg-white hover:bg-slate-50'
                        }`}
                      >
                        <td className="p-3 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={isReadOnly || disabledTrackMismatch}
                            onChange={() => togglePrSelection(pr)}
                            title={
                              disabledTrackMismatch
                                ? `คนละหมวดวัสดุ (กำลังเลือกหมวด${TRACK_LABELS[lockedTrack!]})`
                                : 'เลือกยกใบ PR นี้'
                            }
                            className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 disabled:opacity-30"
                          />
                        </td>
                        <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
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
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          <span className="text-slate-700 font-medium">
                            {TRACK_LABELS[pr.materialTrack]}
                          </span>
                          {disabledTrackMismatch && (
                            <div className="text-[10px] text-slate-400">คนละหมวดวัสดุ</div>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 min-w-[160px] max-w-[220px]">
                          {pr.suggestedSupplier ? (
                            <div className="font-medium text-slate-900 truncate">
                              {pr.suggestedSupplier}
                            </div>
                          ) : (
                            <span className="text-slate-400">ยังไม่ระบุ</span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-700 whitespace-nowrap">
                          {pr.requester || '-'}
                        </td>
                        <td className="px-3.5 py-2.5 min-w-[220px] max-w-[300px]">
                          <div className="space-y-0.5">
                            {pr.lines.map((l) => (
                              <div key={l.id} className="truncate text-slate-800" title={l.description}>
                                <span>{l.description}</span>{' '}
                                <span className="font-mono text-slate-600">
                                  ({formatNumber(l.requestedQty)} {l.unit})
                                </span>
                              </div>
                            ))}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          {earlyDos.length > 0 ? (
                            <div className="text-[11px] font-medium text-blue-800">
                              มี DO รับล่วงหน้า <span className="font-mono font-semibold">{earlyDos.length}</span> ใบ
                              <div className="text-[10px] text-slate-500 font-mono">
                                {earlyDos.slice(0, 2).map((d) => d.receiptNo).join(', ')}
                                {earlyDos.length > 2 ? ` +${earlyDos.length - 2}` : ''}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-center whitespace-nowrap">
                          {!isReadOnly && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPrIds(new Set([pr.id]));
                                openIssuePoModal([pr]);
                              }}
                              className="px-2.5 py-1 text-[11px] font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded"
                            >
                              ออก PO ใบนี้
                            </button>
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

      {/* History Tab */}
      {activeTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {expressPoHistory.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">ยังไม่มีใบสั่งซื้อ (PO) ที่สร้างจากการรวมใบขอสั่งซื้อ</p>
            </div>
          ) : (
            <div className="max-h-[calc(100vh-290px)] overflow-auto ledger-scroll">
              <table className="w-max min-w-full text-left border-separate border-spacing-0 text-xs [&_th]:border-b [&_th]:border-slate-200 [&_td]:border-b [&_td]:border-slate-200 [&_tbody_tr:last-child_td]:border-b-0">
                <thead className="sticky top-0 z-20">
                  <tr className="bg-slate-50 text-slate-600">
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">เลขที่ PO</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">วันที่ออก PO</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">หมวด</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">ใบขอสั่งซื้อ (PR) ต้นทาง</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">ซัพพลายเออร์จริง</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">มูลค่ารวมใบสั่งซื้อ (PO)</th>
                    <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">DO เชื่อมแล้ว</th>
                    <th className="px-3.5 py-2.5 font-semibold text-center whitespace-nowrap">เปิดดู</th>
                  </tr>
                </thead>
                <tbody>
                  {expressPoHistory.map((po) => {
                    const stats = computePoStats(po, deliveryOrders);
                    return (
                      <tr key={po.id} className="bg-white hover:bg-slate-50">
                        <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          <DocRefBadge kind="po" docNo={po.orderNo} docId={po.id} />
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {formatThaiDate(po.expressPoDate || po.orderDate)}
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-700 whitespace-nowrap">
                          {TRACK_LABELS[po.materialTrack]}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="flex flex-wrap gap-1.5">
                            {(po.prNos || []).map((prNoText, i) => (
                              <DocRefBadge
                                key={`${po.id}-pr-${i}`}
                                kind="pr"
                                docNo={prNoText}
                                docId={po.prIds?.[i]}
                              />
                            ))}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 font-medium text-slate-900">{po.supplier}</td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {stats.orderedGrandTotal > 0
                            ? formatCurrency(stats.orderedGrandTotal, true)
                            : '-'}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                          รับแล้ว {stats.billCount} DO
                        </td>
                        <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                          {onNavigateSection && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onNavigateSection('po')}
                                className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                              >
                                หน้า PO
                              </button>
                              <button
                                type="button"
                                onClick={() => onNavigateSection('po_matrix', po.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded"
                              >
                                <Table2 className="w-3 h-3" />
                                <span>คุมยอด PO</span>
                              </button>
                            </div>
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

      {/* Modal: Issue Express PO from Selected PRs */}
      {showIssueModal && selectedPrList.length > 0 && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  ออกเลข PO (โปรแกรมบัญชี / Express) จาก {selectedPrList.length} ใบขอสั่งซื้อ (PR) —{' '}
                  {TRACK_LABELS[selectedPrList[0].materialTrack]}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  PO จะใช้งานได้ทันทีโดยไม่ต้องรอ Admin อนุมัติ · DO ที่รับล่วงหน้าตาม PR เหล่านี้จะถูกผูกเข้า PO ใบนี้โดยอัตโนมัติ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIssueModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitExpressPo} className="flex-1 overflow-auto p-5 space-y-4 text-xs">
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg">
                  {formError}
                </div>
              )}

              {/* Source PRs Summary */}
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-700">
                  ใบขอสั่งซื้อ (PR) ที่รวมออกเป็น PO ฉบับนี้ ({selectedPrList.length} ใบ):
                </div>
                <div className="flex flex-wrap gap-2">
                  {selectedPrList.map((pr) => (
                    <div
                      key={pr.id}
                      className="px-2.5 py-1 bg-white border border-slate-200 rounded text-[11px] flex items-center gap-1.5"
                    >
                      <DocRefBadge kind="pr" docNo={pr.prNo} docId={pr.id} />
                      <span className="text-slate-500">
                        ({pr.requester || '-'} · {formatThaiDate(pr.requestDate)})
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {selectedEarlyDos.length > 0 && (
                <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 text-[11px] flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">
                      พบใบส่งของ (DO) ที่หน้างานรับล่วงหน้าผูก PR เหล่านี้แล้ว{' '}
                      <span className="font-mono">{selectedEarlyDos.length}</span> ใบ
                    </div>
                    <div className="font-mono text-[10.5px] text-blue-800 mt-0.5">
                      {selectedEarlyDos.map((d) => d.receiptNo).join(', ')} — ระบบจะผูกเลข PO และจับคู่รายการให้ทันทีเมื่อกดบันทึก
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-4">
                  <label className="block font-medium text-slate-700 mb-1">
                    เลขที่ PO (อ้างอิงระบบบัญชี / Express) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={orderNo}
                    onChange={(e) => setOrderNo(e.target.value)}
                    placeholder="เช่น PO6911-0045"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-semibold text-slate-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">วันที่ในใบสั่งซื้อ (PO)</label>
                  <input
                    type="date"
                    required
                    value={orderDate}
                    onChange={(e) => setOrderDate(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">วันที่ออกในระบบบัญชี</label>
                  <input
                    type="date"
                    value={expressPoDate}
                    onChange={(e) => setExpressPoDate(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block font-medium text-slate-700 mb-1">ผู้ขอซื้อ / หน้างาน</label>
                  <input
                    type="text"
                    value={requester}
                    onChange={(e) => setRequester(e.target.value)}
                    placeholder="ชื่อผู้ขอซื้อจากใบขอสั่งซื้อ (PR)"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-5">
                  <label className="block font-medium text-slate-700 mb-1">
                    ร้านค้า / ซัพพลายเออร์จริง (แก้ไขจาก PR ได้) <span className="text-rose-600">*</span>
                  </label>
                  <PartnerSelectControl
                    required
                    value={supplier}
                    onChange={(nextName) => {
                      setSupplier(nextName);
                      const matched = findPartnerByName(partners, nextName);
                      if (!paymentTermText.trim() && matched?.creditDays && matched.creditDays > 0) {
                        setPaymentTermText(`เครดิต ${matched.creditDays} วัน`);
                      }
                      if (matched?.isVatRegistered === false) {
                        setVatMode('NO_VAT');
                      } else if (matched?.isVatRegistered === true && vatMode === 'NO_VAT') {
                        setVatMode('EXCL_VAT');
                      }
                    }}
                    partners={partners}
                    partnerRole="SUPPLIER"
                    role={role}
                    onQuickAddPartner={onQuickAddPartner}
                    placeholder="เลือกร้านค้า/ซัพพลายเออร์ที่สั่งซื้อจริง"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block font-medium text-slate-700 mb-1">เงื่อนไขเครดิต</label>
                  <input
                    type="text"
                    value={paymentTermText}
                    onChange={(e) => setPaymentTermText(e.target.value)}
                    placeholder="เช่น เครดิต 30 วัน"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block font-medium text-slate-700 mb-1">รูปแบบ VAT 7%</label>
                  <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 border border-slate-200 rounded-lg text-[11px]">
                    {(
                      [
                        { id: 'EXCL_VAT', label: 'ก่อน VAT' },
                        { id: 'INCL_VAT', label: 'รวม VAT' },
                        { id: 'NO_VAT', label: 'ไม่มี VAT' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setVatMode(opt.id)}
                        className={`px-2 py-1.5 rounded font-medium transition-colors ${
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

              {/* Merged Items + Prices */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">
                    รายการสินค้า (รวมอัตโนมัติจาก PR ที่เลือก · ลงราคาตามใบสั่งซื้อ PO)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setLines((prev) => [
                        ...prev,
                        {
                          materialTrack: selectedPrList[0].materialTrack,
                          itemCode: '',
                          description: '',
                          unit: getDefaultUnit(selectedPrList[0].materialTrack),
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

                <div className="border border-slate-200 rounded-lg overflow-x-auto">
                  <table className="w-max min-w-full text-[11px] text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="p-2 min-w-[90px]">รหัส</th>
                        <th className="p-2 min-w-[190px]">รายการ / สเปค *</th>
                        <th className="p-2 min-w-[85px] text-right">จำนวนสั่ง *</th>
                        <th className="p-2 min-w-[70px]">หน่วย</th>
                        <th className="p-2 min-w-[115px] text-right">
                          {vatMode === 'INCL_VAT' ? 'ราคา/หน่วย (รวม VAT)' : 'ราคา/หน่วย'}
                        </th>
                        <th className="p-2 min-w-[100px] text-right">รวมเงิน</th>
                        <th className="p-2 min-w-[115px]">ผูก BOQ</th>
                        <th className="p-2 w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lines.map((line, idx) => {
                        const amt = round2(
                          Number(line.orderedQty || 0) * Number(line.unitPriceInput || 0)
                        );
                        return (
                          <tr key={line.id || idx}>
                            <td className="p-1.5">
                              <input
                                type="text"
                                value={line.itemCode}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setLines((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, itemCode: val } : r))
                                  );
                                }}
                                className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="text"
                                required
                                value={line.description}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setLines((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, description: val } : r))
                                  );
                                }}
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
                                    prev.map((r, i) => (i === idx ? { ...r, orderedQty: val } : r))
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
                                    prev.map((r, i) => (i === idx ? { ...r, unit: val } : r))
                                  );
                                }}
                                className="w-full px-2 py-1.5 border border-slate-300 rounded"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="number"
                                min="0"
                                step="0.0001"
                                value={line.unitPriceInput || ''}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  setLines((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, unitPriceInput: val, unitPriceExclVat: val }
                                        : r
                                    )
                                  );
                                }}
                                placeholder="0.00"
                                className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono text-right"
                              />
                            </td>
                            <td className="p-1.5 text-right font-mono tabular-nums font-medium text-slate-800 whitespace-nowrap">
                              {amt > 0 ? formatCurrency(amt) : '-'}
                            </td>
                            <td className="p-1.5">
                              <select
                                value={line.boqItemId || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setLines((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, boqItemId: val } : r))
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

                {draftVatTotals.grand > 0 && (
                  <div className="flex flex-wrap items-center justify-end gap-4 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono">
                    <span>
                      ก่อน VAT: <strong>{formatCurrency(draftVatTotals.sub)}</strong>
                    </span>
                    {vatMode !== 'NO_VAT' && (
                      <span>
                        VAT 7%: <strong>{formatCurrency(draftVatTotals.vat)}</strong>
                      </span>
                    )}
                    <span className="text-blue-900">
                      ยอดรวม PO: <strong>{formatCurrency(draftVatTotals.grand, true)}</strong>
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">หมายเหตุ</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="หมายเหตุอ้างอิงเพิ่มเติม"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <CompactDocAttachField
                  label="แนบไฟล์ใบสั่งซื้อ (PO) จากระบบบัญชี/Express (ถ้ามี)"
                  dataUrl={attachmentDataUrl}
                  fileName={attachmentName}
                  onChange={(url, name) => {
                    setAttachmentDataUrl(url);
                    setAttachmentName(name);
                  }}
                />
              </div>

              {selectedPrList[0].materialTrack === 'general' &&
                lines.some((l) => !(Number(l.unitPriceInput) > 0)) && (
                  <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>
                      บางรายการยังไม่ได้ลงราคาต่อหน่วย — สามารถลงให้ครบตอนนี้หรือแก้ไขภายหลังในหน้า <strong>ใบสั่งซื้อ (PO)</strong> ได้
                    </span>
                  </div>
                )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowIssueModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  บันทึกเลขใบสั่งซื้อ (PO) และเชื่อมกับใบขอสั่งซื้อ (PR)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
