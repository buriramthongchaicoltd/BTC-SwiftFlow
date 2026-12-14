import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileSpreadsheet,
  Pencil,
  Printer,
  RotateCcw,
  Search,
  Truck,
  X,
} from 'lucide-react';
import { BillingAuditDoc, DeliveryOrder, Project } from '../types/procurement';
import {
  formatCurrency,
  formatThaiDate,
  round2,
} from '../utils/formatters';
import { CompactDocAttachField, DocRefBadge } from '../contexts/DocAttachmentContext';
import { PrintVoucherModal } from './PrintVoucherModal';

interface ExpressRrModuleProps {
  project: Project;
  isReadOnly?: boolean;
  billingDocs: BillingAuditDoc[];
  deliveryOrders: DeliveryOrder[];
  onRecordExpressRr: (
    billingDocId: string,
    rrNo: string,
    rrDate: string,
    rrAttachmentDataUrl?: string,
    rrAttachmentName?: string
  ) => void;
  externalDocId?: string;
  externalDocSignal?: number;
}

type RrStatusFilter = 'STEP_QUEUE' | 'REVISION' | 'AWAITING_AUDIT' | 'COMPLETED';
type RrTypeFilter = 'ALL' | 'concrete' | 'general' | 'stone_material' | 'fuel' | 'stone_freight';

function getBillingCategoryMeta(doc: BillingAuditDoc): {
  label: string;
  isFreight: boolean;
  badgeClass: string;
} {
  if (doc.materialTrack === 'stone' && doc.billingLeg === 'freight') {
    return {
      label: 'ค่าบรรทุก (FRT)',
      isFreight: true,
      badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    };
  }
  if (doc.materialTrack === 'concrete') {
    return {
      label: 'คอนกรีต (VR)',
      isFreight: false,
      badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    };
  }
  if (doc.materialTrack === 'general') {
    return {
      label: 'วัสดุทั่วไป (VR)',
      isFreight: false,
      badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    };
  }
  if (doc.materialTrack === 'fuel') {
    return {
      label: 'ค่าน้ำมัน (VR)',
      isFreight: false,
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  return {
    label: 'หิน-ทราย (VR)',
    isFreight: false,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  };
}

export const ExpressRrModule: React.FC<ExpressRrModuleProps> = ({
  project,
  isReadOnly = false,
  billingDocs,
  deliveryOrders,
  onRecordExpressRr,
  externalDocId,
  externalDocSignal = 0,
}) => {
  const [selectedDocId, setSelectedDocId] = useState('');
  const [rrNo, setRrNo] = useState('');
  const [rrDate, setRrDate] = useState('');
  const [rrAttachmentDataUrl, setRrAttachmentDataUrl] = useState<string | undefined>();
  const [rrAttachmentName, setRrAttachmentName] = useState<string | undefined>();
  const [feedback, setFeedback] = useState('');
  const [statusFilter, setStatusFilter] = useState<RrStatusFilter>('STEP_QUEUE');
  const [typeFilter, setTypeFilter] = useState<RrTypeFilter>('ALL');
  const [search, setSearch] = useState('');
  const [printDoc, setPrintDoc] = useState<BillingAuditDoc | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const doById = useMemo(() => {
    const map = new Map<string, DeliveryOrder>();
    deliveryOrders.forEach((d) => map.set(d.id, d));
    return map;
  }, [deliveryOrders]);

  const hasDocRr = (doc: BillingAuditDoc): boolean => Boolean(doc.rrNo && doc.rrNo.trim());

  const allDocsSorted = useMemo(() => {
    const rank = (doc: BillingAuditDoc): number => {
      if (doc.status === 'แจ้งแก้ไข') return 0;
      if (doc.status === 'แบบร่าง' || (doc.status === 'ตรวจครบแล้ว' && !hasDocRr(doc))) return 1;
      if (doc.status === 'รอตรวจ (มี RR)') return 2;
      if (doc.status === 'ตรวจครบแล้ว') return 3;
      return 4;
    };
    return [...billingDocs].sort((a, b) => {
      const ra = rank(a);
      const rb = rank(b);
      if (ra !== rb) return ra - rb;
      return b.docNo.localeCompare(a.docNo);
    });
  }, [billingDocs]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allDocsSorted.filter((doc) => {
      const hasRr = hasDocRr(doc);
      if (
        statusFilter === 'STEP_QUEUE' &&
        !(
          doc.status === 'แบบร่าง' ||
          doc.status === 'แจ้งแก้ไข' ||
          (doc.status === 'ตรวจครบแล้ว' && !hasRr)
        )
      ) {
        return false;
      }
      if (statusFilter === 'REVISION' && doc.status !== 'แจ้งแก้ไข') return false;
      if (statusFilter === 'AWAITING_AUDIT' && doc.status !== 'รอตรวจ (มี RR)') return false;
      if (
        statusFilter === 'COMPLETED' &&
        !(doc.status === 'จ่ายแล้ว' || (doc.status === 'ตรวจครบแล้ว' && hasRr))
      ) {
        return false;
      }

      if (typeFilter === 'concrete' && doc.materialTrack !== 'concrete') return false;
      if (typeFilter === 'general' && doc.materialTrack !== 'general') return false;
      if (typeFilter === 'fuel' && doc.materialTrack !== 'fuel') return false;
      if (
        typeFilter === 'stone_material' &&
        !(doc.materialTrack === 'stone' && doc.billingLeg !== 'freight')
      ) {
        return false;
      }
      if (
        typeFilter === 'stone_freight' &&
        !(doc.materialTrack === 'stone' && doc.billingLeg === 'freight')
      ) {
        return false;
      }
      if (q) {
        const doMatches = doc.deliveryOrderIds.some((id) => {
          const d = doById.get(id);
          return d ? d.receiptNo.toLowerCase().includes(q) : false;
        });
        const hit =
          doc.docNo.toLowerCase().includes(q) ||
          doc.supplier.toLowerCase().includes(q) ||
          (doc.invoiceNo || '').toLowerCase().includes(q) ||
          (doc.billingPeriod || '').toLowerCase().includes(q) ||
          (doc.rrNo || '').toLowerCase().includes(q) ||
          doMatches;
        if (!hit) return false;
      }
      return true;
    });
  }, [allDocsSorted, statusFilter, typeFilter, search, doById]);

  const summary = useMemo(() => {
    const needRr = billingDocs.filter(
      (b) => b.status === 'แบบร่าง' || (b.status === 'ตรวจครบแล้ว' && !hasDocRr(b))
    );
    const revision = billingDocs.filter((b) => b.status === 'แจ้งแก้ไข');
    const awaitingAudit = billingDocs.filter((b) => b.status === 'รอตรวจ (มี RR)');
    const approvedOrPaid = billingDocs.filter(
      (b) => b.status === 'จ่ายแล้ว' || (b.status === 'ตรวจครบแล้ว' && hasDocRr(b))
    );
    return {
      totalCount: billingDocs.length,
      needRrCount: needRr.length,
      needRrAmount: round2(needRr.reduce((s, b) => s + Math.max(0, b.totalNet - b.whtAmount), 0)),
      revisionCount: revision.length,
      awaitingAuditCount: awaitingAudit.length,
      awaitingAuditAmount: round2(
        awaitingAudit.reduce((s, b) => s + Math.max(0, b.totalNet - b.whtAmount), 0)
      ),
      approvedOrPaidCount: approvedOrPaid.length,
    };
  }, [billingDocs]);

  const selectedDoc = useMemo(
    () => billingDocs.find((d) => d.id === selectedDocId),
    [billingDocs, selectedDocId]
  );

  const rrCollisionDocs = useMemo(() => {
    const normalized = rrNo.trim().toLowerCase();
    if (!normalized || !selectedDoc) return [];
    return billingDocs.filter(
      (b) => b.id !== selectedDoc.id && (b.rrNo || '').trim().toLowerCase() === normalized
    );
  }, [billingDocs, rrNo, selectedDoc]);

  const handleOpenModal = (docId: string) => {
    setFeedback('');
    setSelectedDocId(docId);
    const doc = billingDocs.find((b) => b.id === docId);
    if (doc) {
      setRrNo(doc.rrNo || '');
      setRrDate(doc.rrDate || '');
      setRrAttachmentDataUrl(doc.rrAttachmentDataUrl);
      setRrAttachmentName(doc.rrAttachmentName);
    } else {
      setRrNo('');
      setRrDate('');
      setRrAttachmentDataUrl(undefined);
      setRrAttachmentName(undefined);
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
  };

  React.useEffect(() => {
    if (!externalDocId || externalDocSignal <= 0) return;
    const target = billingDocs.find((b) => b.id === externalDocId);
    if (!target) return;
    setStatusFilter('STEP_QUEUE');
    setTypeFilter('ALL');
    setSearch(target.docNo);
    handleOpenModal(target.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDocId, externalDocSignal]);

  const selectedLinkedDos = useMemo(() => {
    if (!selectedDoc) return [];
    const idSet = new Set(selectedDoc.deliveryOrderIds);
    return deliveryOrders.filter(
      (d) =>
        idSet.has(d.id) ||
        (selectedDoc.billingLeg === 'freight'
          ? d.stoneInfo?.freightBillingDocNo === selectedDoc.docNo
          : d.billingDocNo === selectedDoc.docNo)
    );
  }, [selectedDoc, deliveryOrders]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !selectedDoc || !rrNo.trim()) return;
    if (
      selectedDoc.status === 'จ่ายแล้ว' ||
      (selectedDoc.status === 'ตรวจครบแล้ว' && hasDocRr(selectedDoc))
    ) {
      return;
    }

    onRecordExpressRr(
      selectedDoc.id,
      rrNo.trim(),
      rrDate.trim(),
      rrAttachmentDataUrl,
      rrAttachmentName
    );
    const savedDocNo = selectedDoc.docNo;
    const savedRr = rrNo.trim();
    const linkedCount = selectedLinkedDos.length;
    setIsModalOpen(false);
    setFeedback(
      `บันทึกเลขที่ RR "${savedRr}" สำหรับชุด ${savedDocNo} โยน RR กลับลงรายการ DO (${linkedCount} ใบ) และส่งเข้าคิว "รอตรวจ (มี RR)" แล้ว`
    );
  };

  return (
    <div className="space-y-4">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
        <div className="bg-white p-3.5 rounded-lg border border-slate-200">
          <div className="text-slate-500">เอกสารวางบิลทั้งหมด</div>
          <div className="mt-1 text-lg font-mono font-semibold text-slate-900 tabular-nums">
            {summary.totalCount}{' '}
            <span className="text-xs font-sans font-normal text-slate-500">ชุด</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            ขั้นตอน: วางบิล → ลงเลขรับระบบบัญชี (RR) → ตรวจชุดวางบิล → ส่งการเงินตั้งเบิก
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-lg border border-amber-200">
          <div className="text-amber-800 font-medium">รอลงเลขรับระบบบัญชี (RR)</div>
          <div className="mt-1 text-lg font-mono font-semibold text-amber-900 tabular-nums">
            {formatCurrency(summary.needRrAmount, true)}
          </div>
          <div className="text-[11px] text-amber-700 mt-0.5">
            รอจัดซื้อออกเอกสาร RR (เช่น Express / โปรแกรมบัญชีอื่น) {summary.needRrCount} ชุด
            {summary.revisionCount > 0 ? ` · แจ้งแก้ไข ${summary.revisionCount} ชุด` : ''}
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-lg border border-indigo-200">
          <div className="text-indigo-800 font-medium">ส่งตรวจแล้ว (รอผู้ตรวจยืนยัน)</div>
          <div className="mt-1 text-lg font-mono font-semibold text-indigo-900 tabular-nums">
            {formatCurrency(summary.awaitingAuditAmount, true)}
          </div>
          <div className="text-[11px] text-indigo-700 mt-0.5">
            คิวงานผู้ตรวจ {summary.awaitingAuditCount} ชุด
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-lg border border-emerald-200">
          <div className="text-emerald-800 font-medium">ผู้ตรวจยืนยัน / จ่ายแล้ว</div>
          <div className="mt-1 text-lg font-mono font-semibold text-emerald-900 tabular-nums">
            {summary.approvedOrPaidCount}{' '}
            <span className="text-xs font-sans font-normal text-emerald-700">ชุด</span>
          </div>
          <div className="text-[11px] text-emerald-700 mt-0.5">
            ผ่านการตรวจสอบเรียบร้อยแล้ว
          </div>
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-medium">
          {feedback}
        </div>
      )}

      {/* Express RR Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                สเต็บ 2: ลงเลขรับวางบิลระบบบัญชี (RR) —{' '}
                {statusFilter === 'STEP_QUEUE'
                  ? 'คิวรอลงเลข RR / แก้ไข'
                  : statusFilter === 'REVISION'
                  ? 'รายการแจ้งแก้ไข'
                  : statusFilter === 'AWAITING_AUDIT'
                  ? 'ส่งตรวจแล้ว (รอผู้ตรวจ)'
                  : 'ยืนยัน / จ่ายแล้ว'}{' '}
                ({filteredDocs.length})
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                คลิกที่ใบวางบิลเพื่อบันทึกเลข RR และโยนกลับไปยังรายการ DO — เมื่อบันทึกแล้วเอกสารจะส่งต่อไปยังหน้า &quot;ตรวจชุดวางบิล (VR / FRT)&quot; อัตโนมัติ
              </p>
            </div>

            <div className="relative w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาเลขใบวางบิล, เลขรับเอกสารใน Express (RR), คู่ค้า หรือเอกสารรับ-เบิกวัสดุ (DO)..."
                className="w-full h-8.5 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
              {(
                [
                  {
                    id: 'STEP_QUEUE',
                    label: `คิวขั้นนี้: รอลง RR / แก้ไข (${summary.needRrCount + summary.revisionCount})`,
                  },
                  { id: 'REVISION', label: `แจ้งแก้ไข (${summary.revisionCount})` },
                  { id: 'AWAITING_AUDIT', label: `ส่งตรวจแล้ว (${summary.awaitingAuditCount})` },
                  { id: 'COMPLETED', label: `ยืนยัน / จ่ายแล้ว (${summary.approvedOrPaidCount})` },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
                    statusFilter === st.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <select
              aria-label="กรองตามหมวดและประเภทวางบิล"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as RrTypeFilter)}
              className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
            >
              <option value="ALL">ทุกหมวด (วัสดุ + น้ำมัน + ค่าบรรทุก)</option>
              <option value="concrete">คอนกรีต (VR)</option>
              <option value="general">วัสดุทั่วไป (VR)</option>
              <option value="stone_material">หิน-ทราย (VR)</option>
              <option value="fuel">ค่าน้ำมัน (VR)</option>
              <option value="stone_freight">ค่าบรรทุกหิน (FRT)</option>
            </select>
          </div>
        </div>

        {filteredDocs.length === 0 ? (
          <div className="p-10 text-center space-y-1.5 text-xs text-slate-500">
            <p className="text-sm font-medium text-slate-700">
              {statusFilter === 'STEP_QUEUE' && !search.trim()
                ? 'ไม่มีเอกสารค้างลงเลข RR หรือรอแก้ไขในขั้นตอนนี้'
                : 'ไม่พบเอกสารวางบิลตามเงื่อนไขที่เลือก'}
            </p>
            {statusFilter === 'STEP_QUEUE' && !search.trim() && (
              <p>
                เอกสารที่ลงเลข RR แล้วจะย้ายไปอยู่หน้า <strong>ตรวจชุดวางบิล (VR / FRT)</strong> (ดูย้อนหลังได้ที่แท็บ &quot;ส่งตรวจแล้ว&quot;)
              </p>
            )}
          </div>
        ) : (
          <div className="max-h-[calc(100vh-270px)] overflow-auto ledger-scroll">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-20">
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="px-3.5 py-2.5 font-semibold">เลขที่ / หมวด</th>
                  <th className="px-3.5 py-2.5 font-semibold">ผู้ขาย / เลขบิล / ใบส่งของ</th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">รับวางบิล / ครบจ่าย</th>
                  <th className="px-3.5 py-2.5 font-semibold text-right">ยอดจ่ายสุทธิ</th>
                  <th className="px-3.5 py-2.5 font-semibold">เลขที่ RR (Express) &amp; สถานะ</th>
                  <th className="px-3.5 py-2.5 font-semibold text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredDocs.map((doc) => {
                  const meta = getBillingCategoryMeta(doc);
                  const payable = round2(Math.max(0, doc.totalNet - doc.whtAmount));
                  const linkedReceipts = doc.deliveryOrderIds
                    .map((id) => doById.get(id)?.receiptNo)
                    .filter((v): v is string => Boolean(v));
                  const hasRr = hasDocRr(doc);
                  const isLockedByAuditOrPay =
                    doc.status === 'จ่ายแล้ว' || (doc.status === 'ตรวจครบแล้ว' && hasRr);
                  const isRevision = doc.status === 'แจ้งแก้ไข';
                  const isAwaitingAudit = doc.status === 'รอตรวจ (มี RR)';

                  const canEditRr = !isReadOnly && !isLockedByAuditOrPay;

                  return (
                    <tr
                      key={doc.id}
                      onClick={() => {
                        if (canEditRr) handleOpenModal(doc.id);
                      }}
                      className={`${canEditRr ? 'cursor-pointer hover:bg-blue-50/40' : 'hover:bg-slate-50'} ${
                        isRevision ? 'bg-rose-50/30' : ''
                      } ${isModalOpen && selectedDocId === doc.id ? 'bg-blue-50/70' : ''}`}
                    >
                      <td
                        className="px-3.5 py-2.5 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="font-mono font-semibold text-slate-900">
                          <DocRefBadge kind="billing" docNo={doc.docNo} docId={doc.id} />
                        </div>
                        <span
                          className={`mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium border rounded ${meta.badgeClass}`}
                        >
                          {meta.isFreight ? (
                            <Truck className="w-2.5 h-2.5" />
                          ) : (
                            <FileCheck2 className="w-2.5 h-2.5" />
                          )}
                          <span>{meta.label}</span>
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-medium text-slate-900">{doc.supplier}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {doc.invoiceNo || doc.billingPeriod || '-'}
                          {doc.invoiceNo && doc.billingPeriod ? ` · ${doc.billingPeriod}` : ''}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {doc.deliveryOrderIds.length} DO
                          {linkedReceipts.length > 0
                            ? ` (${linkedReceipts.slice(0, 3).join(', ')}${
                                linkedReceipts.length > 3 ? ` +${linkedReceipts.length - 3}` : ''
                              })`
                            : ''}
                        </div>
                        {isRevision && doc.revisionNote && (
                          <div className="mt-1 px-2 py-1 rounded bg-rose-50 border border-rose-200 text-[11px] text-rose-800">
                            <strong>ผู้ตรวจแจ้งแก้ไข:</strong> {doc.revisionNote}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] whitespace-nowrap">
                        <div className="text-slate-600">
                          รับ {doc.receivedDate ? formatThaiDate(doc.receivedDate) : '-'}
                        </div>
                        <div className="text-slate-800">
                          ครบ {formatThaiDate(doc.scheduledPayDate || doc.dueDate)}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {formatCurrency(payable)}
                        </div>
                        {doc.whtAmount > 0 && (
                          <div className="text-[10px] text-slate-500">
                            เต็ม {formatCurrency(doc.totalNet)} (หัก {formatCurrency(doc.whtAmount)})
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div>
                          {doc.status === 'จ่ายแล้ว' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" /> จ่ายแล้ว
                            </span>
                          ) : doc.status === 'ตรวจครบแล้ว' && hasRr ? (
                            <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" /> ส่งต่อ Finance แล้ว
                            </span>
                          ) : doc.status === 'ตรวจครบแล้ว' ? (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                              <Clock className="w-3.5 h-3.5" /> ปิดยอดเดิม (รอลง RR)
                            </span>
                          ) : doc.status === 'รอตรวจ (มี RR)' ? (
                            <span className="inline-flex items-center gap-1 text-indigo-700 font-medium">
                              <Clock className="w-3.5 h-3.5" /> รอตรวจ (มี RR)
                            </span>
                          ) : doc.status === 'แจ้งแก้ไข' ? (
                            <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                              <RotateCcw className="w-3.5 h-3.5" /> แจ้งแก้ไข
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                              <Clock className="w-3.5 h-3.5" /> แบบร่าง (รอ RR)
                            </span>
                          )}
                        </div>
                        {doc.rrNo ? (
                          <div className="mt-0.5 flex flex-wrap items-center gap-1 font-mono text-[11px] text-slate-700">
                            <DocRefBadge kind="payment" docNo={doc.rrNo} docId={doc.id} />
                            {doc.rrDate && (
                              <span className="text-slate-500">
                                ({formatThaiDate(doc.rrDate)})
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="mt-0.5 text-[11px] text-slate-400">ยังไม่มีเลข RR</div>
                        )}
                      </td>
                      <td
                        className="px-3.5 py-2.5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {!isReadOnly && !isLockedByAuditOrPay && (
                            <button
                              type="button"
                              onClick={() => handleOpenModal(doc.id)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border ${
                                isRevision
                                  ? 'text-white bg-rose-700 hover:bg-rose-800 border-rose-700'
                                  : isAwaitingAudit
                                  ? 'text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border-indigo-300'
                                  : 'text-white bg-blue-700 hover:bg-blue-800 border-blue-700'
                              }`}
                            >
                              {isAwaitingAudit ? (
                                <>
                                  <Pencil className="w-3 h-3" />
                                  <span>แก้ไข RR</span>
                                </>
                              ) : (
                                <>
                                  <FileSpreadsheet className="w-3 h-3" />
                                  <span>{isRevision ? 'แก้เลข RR & ส่งตรวจ' : 'บันทึก RR (Express)'}</span>
                                </>
                              )}
                            </button>
                          )}
                          {isLockedByAuditOrPay && (
                            <span className="px-2 py-1 text-[10px] font-medium text-slate-500 bg-slate-100 rounded border border-slate-200">
                              {doc.status === 'จ่ายแล้ว' ? 'จ่ายแล้ว (ล็อก)' : 'ยืนยันแล้ว (ล็อก)'}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => setPrintDoc(doc)}
                            title="พิมพ์ใบรับวางบิล (A4)"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 rounded border border-slate-300"
                          >
                            <Printer className="w-3 h-3" />
                            <span>พิมพ์</span>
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

      {/* Express RR Recording Modal */}
      {isModalOpen && selectedDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="express-rr-modal-title"
            className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-2xl overflow-hidden text-xs"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
              <div>
                <h3 id="express-rr-modal-title" className="text-sm font-semibold text-slate-900">
                  บันทึกเลขที่เอกสารรับวางบิล (RR) สำหรับส่งต่อโปรแกรมบัญชี
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  เมื่อบันทึกแล้ว ระบบจะโยนเลข RR (เช่น จาก Express หรือโปรแกรมบัญชีอื่น) กลับไปอัปเดตทุกรายการ DO และส่งเข้าคิวตรวจชุดวางบิล
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseModal}
                aria-label="ปิดหน้าต่างบันทึก RR"
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-3.5 max-h-[84vh] overflow-y-auto">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono font-semibold text-slate-900">
                      {selectedDoc.docNo}{' '}
                      <span className="font-sans font-medium text-slate-700">
                        · {selectedDoc.supplier}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      {selectedDoc.invoiceNo ? (
                        <>
                          บิลคู่ค้า: <span className="font-mono">{selectedDoc.invoiceNo}</span> ·{' '}
                        </>
                      ) : null}
                      {selectedDoc.billingPeriod ? `งวด ${selectedDoc.billingPeriod} · ` : ''}
                      จำนวน {selectedLinkedDos.length} รายการ (DO)
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-sm font-bold text-blue-800">
                      {formatCurrency(Math.max(0, selectedDoc.totalNet - selectedDoc.whtAmount), true)}
                    </div>
                  </div>
                </div>

                {selectedLinkedDos.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
                    <div className="px-2.5 py-1.5 bg-slate-100/80 border-b border-slate-200 text-[10px] font-semibold text-slate-700 flex items-center justify-between">
                      <span>
                        รายการในใบวางบิลที่จะได้รับเลข RR กลับอัตโนมัติ (
                        {selectedDoc.billingLeg === 'freight' ? 'ขาค่าบรรทุก' : 'ขาค่าวัสดุ'})
                      </span>
                      <span className="font-mono text-indigo-700">
                        {rrNo.trim() ? `→ RR: ${rrNo.trim()}` : 'รอกรอกเลข RR'}
                      </span>
                    </div>
                    <div className="max-h-36 overflow-y-auto divide-y divide-slate-100">
                      {selectedLinkedDos.map((d) => {
                        const currentDoRr =
                          selectedDoc.billingLeg === 'freight'
                            ? d.stoneInfo?.freightRrNo || ''
                            : d.rrNo || '';
                        const itemDesc =
                          d.materialTrack === 'stone' && d.stoneInfo
                            ? selectedDoc.billingLeg === 'freight'
                              ? `ค่าบรรทุก ${d.stoneInfo.freightRoute || d.stoneInfo.stoneType}`
                              : d.stoneInfo.stoneType
                            : d.lines.map((l) => l.description).filter(Boolean).join(', ') || '-';
                        return (
                          <div
                            key={d.id}
                            className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0">
                              <span className="font-mono font-semibold text-slate-900">
                                {d.receiptNo}
                              </span>
                              <span className="text-slate-400 mx-1">·</span>
                              <span className="font-mono text-[10px] text-slate-500">
                                {formatThaiDate(d.deliveryDate)}
                              </span>
                              <span className="text-slate-400 mx-1">·</span>
                              <span className="text-slate-700 truncate">{itemDesc}</span>
                            </div>
                            <div className="font-mono text-[10px] shrink-0">
                              {rrNo.trim() ? (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold">
                                  {rrNo.trim()}
                                </span>
                              ) : currentDoRr ? (
                                <span className="text-slate-600">{currentDoRr}</span>
                              ) : (
                                <span className="text-slate-400">รอ RR</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {selectedDoc.status === 'แจ้งแก้ไข' && selectedDoc.revisionNote && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">หมายเหตุที่ผู้ตรวจแจ้งแก้ไข:</div>
                    <div className="mt-0.5">{selectedDoc.revisionNote}</div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    เลขที่เอกสาร RR (ระบบบัญชี / Express) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={rrNo}
                    onChange={(e) => setRrNo(e.target.value)}
                    placeholder="กรอกเลขรับเอกสารระบบบัญชี (RR) เช่น RR-6911-055"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-semibold"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    วันที่เอกสาร RR (ไม่บังคับ)
                  </label>
                  <input
                    type="date"
                    value={rrDate}
                    onChange={(e) => setRrDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {rrCollisionDocs.length > 0 && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    หมายเหตุ: เลขที่ RR นี้มีใช้งานแล้วในชุด{' '}
                    <strong className="font-mono">
                      {rrCollisionDocs.map((d) => d.docNo).join(', ')}
                    </strong>{' '}
                    (หากออกใบ RR รวมในโปรแกรมบัญชีสามารถบันทึกต่อได้)
                  </span>
                </div>
              )}

              <CompactDocAttachField
                label="แนบเอกสาร RR จากโปรแกรมบัญชี / Express (ถ้ามี)"
                dataUrl={rrAttachmentDataUrl}
                fileName={rrAttachmentName}
                disabled={isReadOnly}
                onChange={(url, name) => {
                  setRrAttachmentDataUrl(url);
                  setRrAttachmentName(name);
                }}
              />

              <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isReadOnly || !rrNo.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-40"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>บันทึก RR &amp; ส่งให้ผู้ตรวจ</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {printDoc && (
        <PrintVoucherModal
          mode="billing"
          project={project}
          billingDoc={printDoc}
          linkedDos={deliveryOrders.filter((d) => printDoc.deliveryOrderIds.includes(d.id))}
          onClose={() => setPrintDoc(null)}
        />
      )}
    </div>
  );
};
