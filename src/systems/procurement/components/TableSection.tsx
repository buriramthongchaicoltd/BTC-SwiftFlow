import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileImage,
  Lock,
  PackageCheck,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Warehouse,
  X,
} from 'lucide-react';
import {
  BillingAuditDoc,
  ContractorDeductionDoc,
  DeliveryOrder,
  DeliveryOrderLine,
  MaterialIssueRecord,
  MaterialTrack,
  PartnerMasterEntry,
  PartnerRole,
  UserRole,
} from '../types/procurement';
import {
  computePlantStoneStock,
  computeSiteYardBalances,
  formatCurrency,
  formatFreightWeightBasis,
  formatNumber,
  formatThaiDate,
  getDoDeductVariance,
  getDoVerificationStatus,
  getLineTotalExclVat,
  getMaterialIssueDeductVariance,
  getTodayIso,
  isDoDeletable,
  isDoEditable,
  isDoFreightLocked,
  isDoMaterialLocked,
  isStoneWeightShortAlert,
  round2,
} from '../utils/formatters';
import { DocRefBadge } from '../contexts/DocAttachmentContext';
import { PartnerSelectControl } from './PartnerSelectControl';

interface TableSectionProps {
  projectId: string;
  activeTrack: MaterialTrack;
  onChangeTrack: (track: MaterialTrack) => void;
  role: UserRole;
  isReadOnly?: boolean;
  deliveryOrders: DeliveryOrder[];
  materialIssues: MaterialIssueRecord[];
  billingDocs?: BillingAuditDoc[];
  deductionDocs?: ContractorDeductionDoc[];
  partners?: PartnerMasterEntry[];
  onQuickAddPartner?: (payload: {
    name: string;
    roles: PartnerRole[];
    creditDays?: number;
    source: 'MASTER' | 'SITE_QUICK';
  }) => void;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: (ids: string[]) => void;
  onPreviewImage: (doItem: DeliveryOrder) => void;
  onEditDo?: (doItem: DeliveryOrder) => void;
  onDeleteDo: (id: string) => void;
  onVerifyDo?: (id: string) => void;
  onRequestDoRevision?: (id: string, reason: string) => void;
  onAddMaterialIssue: (issue: Omit<MaterialIssueRecord, 'id' | 'deductDocNo'>) => void;
  hideTrackTabs?: boolean;
}

export const TableSection: React.FC<TableSectionProps> = ({
  projectId,
  activeTrack,
  onChangeTrack,
  role,
  isReadOnly = false,
  deliveryOrders,
  materialIssues,
  billingDocs = [],
  deductionDocs = [],
  partners = [],
  onQuickAddPartner,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onPreviewImage,
  onEditDo,
  onDeleteDo,
  onVerifyDo,
  onRequestDoRevision,
  onAddMaterialIssue,
  hideTrackTabs = false,
}) => {
  const showFinancials = role !== 'site';
  const todayIso = getTodayIso();
  const [revisionTargetDo, setRevisionTargetDo] = useState<DeliveryOrder | null>(null);
  const [revisionReasonText, setRevisionReasonText] = useState('');

  const billingDocByNo = useMemo(() => {
    const map = new Map<string, BillingAuditDoc>();
    billingDocs.forEach((doc) => {
      if (doc.docNo) map.set(doc.docNo, doc);
    });
    return map;
  }, [billingDocs]);

  const deductDocByNo = useMemo(() => {
    const map = new Map<string, ContractorDeductionDoc>();
    deductionDocs.forEach((doc) => {
      if (doc.docNo) map.set(doc.docNo, doc);
    });
    return map;
  }, [deductionDocs]);

  const [showYardModal, setShowYardModal] = useState(false);
  const [showPlantModal, setShowPlantModal] = useState(false);
  const [issueTarget, setIssueTarget] = useState<{
    doItem: DeliveryOrder;
    line?: DeliveryOrderLine;
  } | null>(null);

  const trackDos = useMemo(
    () => deliveryOrders.filter((d) => d.materialTrack === activeTrack),
    [deliveryOrders, activeTrack]
  );

  const trackCounts = useMemo(
    () => ({
      concrete: deliveryOrders.filter((d) => d.materialTrack === 'concrete').length,
      general: deliveryOrders.filter((d) => d.materialTrack === 'general').length,
      stone: deliveryOrders.filter((d) => d.materialTrack === 'stone').length,
    }),
    [deliveryOrders]
  );

  const allTrackSelected =
    trackDos.length > 0 && trackDos.every((d) => selectedIds.has(d.id));

  const siteYardBalances = useMemo(
    () => computeSiteYardBalances(deliveryOrders, materialIssues),
    [deliveryOrders, materialIssues]
  );

  const plantStoneStock = useMemo(
    () => computePlantStoneStock(deliveryOrders),
    [deliveryOrders]
  );

  const deductVarianceAlerts = useMemo(() => {
    const items: Array<{ label: string; diff: number }> = [];
    trackDos.forEach((d) => {
      const v = getDoDeductVariance(d);
      if (v.hasVariance) {
        items.push({
          label: `${d.receiptNo} (${d.deductDocNo})`,
          diff: v.diffAmount,
        });
      }
    });
    if (activeTrack === 'general') {
      materialIssues.forEach((iss) => {
        const v = getMaterialIssueDeductVariance(iss);
        if (v.hasVariance) {
          items.push({
            label: `${iss.itemDescription} (${iss.deductDocNo})`,
            diff: v.diffAmount,
          });
        }
      });
    }
    return items;
  }, [trackDos, materialIssues, activeTrack]);

  // Material Issue Modal form state
  const generalStoreDos = useMemo(
    () =>
      deliveryOrders.filter(
        (d) =>
          d.materialTrack === 'general' &&
          (d.allocationMode === 'MULTI' || d.allocationMode === 'CENTRAL_STORE')
      ),
    [deliveryOrders]
  );

  const [issueDoId, setIssueDoId] = useState('');
  const [issueLineId, setIssueLineId] = useState('');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [issueContractor, setIssueContractor] = useState('');
  const [issueKm, setIssueKm] = useState('');
  const [issueJob, setIssueJob] = useState('');
  const [issueQty, setIssueQty] = useState('');
  const [issueError, setIssueError] = useState('');

  const openIssueModal = (doItem?: DeliveryOrder, line?: DeliveryOrderLine) => {
    const targetDo = doItem || generalStoreDos[0];
    const targetLine = line || targetDo?.lines[0];
    setIssueDoId(targetDo?.id || '');
    setIssueLineId(targetLine?.id || '');
    setIssueDate(new Date().toISOString().slice(0, 10));
    setIssueContractor('');
    setIssueKm('');
    setIssueJob('');
    setIssueQty('');
    setIssueError('');
    setIssueTarget({
      doItem: targetDo,
      line: targetLine,
    });
  };

  const selectedIssueDo = useMemo(
    () => generalStoreDos.find((d) => d.id === issueDoId),
    [generalStoreDos, issueDoId]
  );

  const selectedIssueLine = useMemo(
    () =>
      selectedIssueDo?.lines.find((l) => l.id === issueLineId) ||
      selectedIssueDo?.lines[0],
    [selectedIssueDo, issueLineId]
  );

  const getLineRemainingQty = (doId: string, line: DeliveryOrderLine) => {
    const issued = materialIssues
      .filter((m) => m.deliveryOrderId === doId && m.deliveryOrderLineId === line.id)
      .reduce((s, m) => s + m.issuedQty, 0);
    return round2(Math.max(0, line.quantity - issued));
  };

  const handleSaveIssue = (e: React.FormEvent) => {
    e.preventDefault();
    setIssueError('');
    if (!selectedIssueDo || !selectedIssueLine) {
      setIssueError('กรุณาเลือกเลขที่บิล (DO) และรายการวัสดุที่ต้องการเบิกจ่าย');
      return;
    }
    const qty = Number(issueQty);
    const remaining = getLineRemainingQty(selectedIssueDo.id, selectedIssueLine);
    if (!Number.isFinite(qty) || qty <= 0) {
      setIssueError('กรุณาระบุจำนวนเบิกจ่ายมากกว่า 0');
      return;
    }
    if (qty > remaining + 0.001) {
      setIssueError(
        `จำนวนเบิก (${formatNumber(qty)}) เกินยอดคงเหลือในบิล (${formatNumber(remaining)} ${selectedIssueLine.unit})`
      );
      return;
    }
    if (!issueContractor.trim()) {
      setIssueError('กรุณาระบุชื่อผู้รับเหมา / ผู้เบิกใช้งาน');
      return;
    }
    const effectiveUnitExcl =
      selectedIssueLine.quantity > 0
        ? round2(getLineTotalExclVat(selectedIssueLine) / selectedIssueLine.quantity)
        : selectedIssueLine.unitPriceExclVat;
    const deductRate =
      selectedIssueLine.contractorRateInclVat > 0
        ? selectedIssueLine.contractorRateInclVat
        : round2(effectiveUnitExcl * 1.07);
    const deductAmountInclVat = round2(qty * deductRate);

    onAddMaterialIssue({
      projectId,
      deliveryOrderId: selectedIssueDo.id,
      deliveryOrderLineId: selectedIssueLine.id,
      itemDescription: selectedIssueLine.description,
      unit: selectedIssueLine.unit,
      issueDate,
      contractor: issueContractor.trim(),
      kmRange: issueKm.trim(),
      job: issueJob.trim(),
      issuedQty: qty,
      unitCostExclVat: effectiveUnitExcl,
      deductAmountInclVat,
    });
    setIssueTarget(null);
  };

  // Flatten general DOs into line-item rows (1 line item = 1 row)
  const generalLineRows = useMemo(() => {
    const rows: Array<{
      doItem: DeliveryOrder;
      line: DeliveryOrderLine;
      lineIndex: number;
      totalLines: number;
    }> = [];
    trackDos.forEach((d) => {
      const lines = d.lines.length ? d.lines : [];
      lines.forEach((line, idx) => {
        rows.push({
          doItem: d,
          line,
          lineIndex: idx,
          totalLines: lines.length,
        });
      });
    });
    return rows;
  }, [trackDos]);

  return (
    <div>
      {/* Unified Ledger Card Frame */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {/* Integrated Slim Ledger Utility Header */}
        <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          {hideTrackTabs ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-slate-900">
                {activeTrack === 'concrete'
                  ? 'ตารางรับเข้าคอนกรีตผสมเสร็จ'
                  : activeTrack === 'general'
                  ? 'ตารางรับเข้าวัสดุทั่วไป (1 รายการ = 1 แถว)'
                  : 'ตารางรับเข้าหิน ทราย & ตั๋วชั่ง'}
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                {trackDos.length} บิล
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => onChangeTrack('concrete')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeTrack === 'concrete'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                1. คอนกรีต ({trackCounts.concrete})
              </button>
              <button
                type="button"
                onClick={() => onChangeTrack('general')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeTrack === 'general'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                2. วัสดุก่อสร้างทั่วไป ({trackCounts.general})
              </button>
              <button
                type="button"
                onClick={() => onChangeTrack('stone')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeTrack === 'stone'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                3. หิน ทราย &amp; ตั๋วชั่ง ({trackCounts.stone})
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {activeTrack === 'general' && (
              <>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => openIssueModal()}
                    disabled={generalStoreDos.length === 0}
                    className="inline-flex items-center gap-1.5 h-7 px-2.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md whitespace-nowrap disabled:opacity-40"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span>เบิกจ่ายวัสดุ (MULTI / สโตร์)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowYardModal(true)}
                  className="inline-flex items-center gap-1.5 h-7 px-2.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md whitespace-nowrap"
                >
                  <Warehouse className="w-3.5 h-3.5" />
                  <span>คลังสโตร์ ({siteYardBalances.length})</span>
                </button>
              </>
            )}

            {activeTrack === 'stone' && (
              <button
                type="button"
                onClick={() => setShowPlantModal(true)}
                className="inline-flex items-center gap-1.5 h-7 px-2.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md whitespace-nowrap"
              >
                <PackageCheck className="w-3.5 h-3.5" />
                <span>สรุปสต็อกหิน-ทราย ({plantStoneStock.length})</span>
              </button>
            )}

            {selectedIds.size > 0 && (
              <span className="text-[11px] text-slate-600 whitespace-nowrap">
                เลือกอยู่ <strong className="font-mono text-slate-900">{selectedIds.size}</strong> รายการ
              </span>
            )}
          </div>
        </div>

        {showFinancials && deductVarianceAlerts.length > 0 && (
          <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-950 flex flex-wrap items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              <strong>แจ้งเตือนหักผู้รับเหมาขาด/เกิน ({deductVarianceAlerts.length} รายการ):</strong>{' '}
              พบการอัปเดตราคาซื้อหลังออกใบ DED —{' '}
              {deductVarianceAlerts
                .slice(0, 4)
                .map(
                  (it) =>
                    `${it.label}: ${
                      it.diff > 0
                        ? `หักขาด +${formatCurrency(it.diff)} (ควรหักเพิ่ม)`
                        : `หักเกิน -${formatCurrency(Math.abs(it.diff))} (ควรทำคืน)`
                    }`
                )
                .join(' · ')}
              {deductVarianceAlerts.length > 4
                ? ` และอีก ${deductVarianceAlerts.length - 4} รายการ`
                : ''}
            </span>
          </div>
        )}

        {trackDos.length === 0 ? (
          <div className="p-12 text-center space-y-1.5">
            <p className="text-sm font-medium text-slate-700">
              ยังไม่มีรายการใบส่งของในหมวดนี้
            </p>
            <p className="text-xs text-slate-500">
              กดปุ่ม &quot;คีย์รับบิล&quot; ด้านขวาบนเพื่อบันทึกบิลรับเข้าใหม่ หรือล้างคำค้นหา
            </p>
          </div>
        ) : (
          <div className="max-h-[calc(100vh-235px)] overflow-auto ledger-scroll">
            {/* ==================== TRACK 1: CONCRETE (27 COLUMNS / 3 ZONES) ==================== */}
            {activeTrack === 'concrete' && (
              <table className="w-max min-w-full text-left border-separate border-spacing-0 text-[11px] [&_th]:border-b [&_th]:border-slate-200 [&_td]:border-b [&_td]:border-slate-200 [&_tbody_tr:last-child_td]:border-b-0">
                <thead className="sticky top-0 z-30">
                  {/* Tier 1: Zones */}
                  <tr className="text-[11px] font-semibold">
                    <th
                      rowSpan={2}
                      className="sticky left-0 z-40 bg-slate-100 border-r border-slate-200 px-2 py-2 text-center w-[40px] min-w-[40px] max-w-[40px]"
                    >
                      <input
                        type="checkbox"
                        aria-label="เลือกทั้งหมดในหมวดคอนกรีต"
                        checked={allTrackSelected}
                        onChange={() =>
                          onToggleSelectAll(
                            allTrackSelected ? [] : trackDos.map((d) => d.id)
                          )
                        }
                        className="rounded border-slate-300 text-blue-700"
                      />
                    </th>
                    <th
                      colSpan={13}
                      className="bg-slate-100 text-slate-800 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 1: เลขที่ DO &amp; PO (เอกสารรับของ &amp; สินค้า)
                    </th>
                    <th
                      colSpan={5}
                      className="bg-blue-50 text-blue-900 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 2: ผู้รับเหมา (ตัดยอดไซต์งาน)
                    </th>
                    <th
                      colSpan={1}
                      className="bg-cyan-50 text-cyan-900 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 3: เช็คลิสต์
                    </th>
                    <th
                      colSpan={3}
                      className="bg-amber-50 text-amber-900 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 4: วางบิล
                    </th>
                    <th
                      colSpan={2}
                      className="bg-emerald-50 text-emerald-900 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 5: จ่ายเงิน (RR)
                    </th>
                    <th
                      colSpan={2}
                      className="bg-violet-50 text-violet-900 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 6: หักค่างวด (DED)
                    </th>
                    <th
                      rowSpan={2}
                      className="bg-slate-100 text-slate-700 px-3 py-2"
                    >
                      หมายเหตุ
                    </th>
                    <th
                      rowSpan={2}
                      className="sticky right-0 z-40 bg-slate-100 border-l border-slate-300 shadow-[-3px_0_6px_-3px_rgba(15,23,42,0.12)] px-3 py-2 text-center w-24 min-w-[96px]"
                    >
                      จัดการ
                    </th>
                  </tr>
                  {/* Tier 2: Column Headers (25 inner + checkbox + action = 27 cols) */}
                  <tr className="bg-slate-50 text-slate-600 font-semibold whitespace-nowrap">
                    <th className="sticky left-[40px] z-40 bg-slate-50 border-r border-slate-300 shadow-[3px_0_6px_-3px_rgba(15,23,42,0.12)] px-3 py-2">
                      เลขที่ DO
                    </th>
                    <th className="px-3 py-2">วันที่รับ</th>
                    <th className="px-3 py-2">วันที่บิล</th>
                    <th className="px-3 py-2">ผู้ขาย / ร้านค้า</th>
                    <th className="px-3 py-2">เลขที่ PO</th>
                    <th className="px-3 py-2">รหัส</th>
                    <th className="px-3 py-2">สเปค</th>
                    <th className="px-3 py-2 text-right">จำนวน</th>
                    <th className="px-3 py-2 text-center">หน่วย</th>
                    <th className="px-3 py-2 text-right">ราคาไม่รวม VAT</th>
                    <th className="px-3 py-2 text-right">รวมราคา</th>
                    <th className="px-3 py-2">บริษัท</th>
                    <th className="px-3 py-2 border-r border-slate-300">ประเภทงาน (BOQ)</th>
                    <th className="px-3 py-2 bg-blue-50/40">ผู้รับเหมา</th>
                    <th className="px-3 py-2 bg-blue-50/40">ช่วง กม.</th>
                    <th className="px-3 py-2 bg-blue-50/40">งาน (ชื่องานจ้าง)</th>
                    <th className="px-3 py-2 bg-blue-50/40 text-right">ราคาผู้รับเหมา (หัก)</th>
                    <th className="px-3 py-2 bg-blue-50/40 text-right border-r border-slate-300">
                      รวมเงินหัก
                    </th>
                    <th
                      className="px-3 py-2 bg-cyan-50/60 text-cyan-900 border-r border-slate-300"
                      title="เลขที่ชุดตรวจ / อ้างอิงใบแจ้งส่งรายวัน"
                    >
                      เช็คลิสต์ (CHK)
                    </th>
                    <th className="px-3 py-2 bg-amber-50/60 text-amber-900">
                      เลขที่ใบวางบิลร้านค้า
                    </th>
                    <th className="px-3 py-2 bg-amber-50/60 text-amber-900">
                      วันที่รับวางบิล
                    </th>
                    <th className="px-3 py-2 bg-amber-50/60 text-amber-900 border-r border-slate-300">
                      วันที่ครบจ่าย
                    </th>
                    <th className="px-3 py-2 bg-emerald-50/60 text-emerald-900">เลขที่ RR</th>
                    <th className="px-3 py-2 bg-emerald-50/60 text-emerald-900 border-r border-slate-300">
                      วันที่จ่าย
                    </th>
                    <th
                      className="px-3 py-2 bg-violet-50/60 text-violet-900"
                      title="เอกสารตัดหักค่างวด / งวดงานที่หัก"
                    >
                      หักค่างวด (DED)
                    </th>
                    <th className="px-3 py-2 bg-violet-50/60 text-violet-900 border-r border-slate-300">
                      วันที่ตัดหัก
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {trackDos.map((d) => {
                    const line = d.lines[0];
                    const qty = line?.quantity || 0;
                    const unitPrice = line?.unitPriceExclVat || 0;
                    const totalExcl = round2(qty * unitPrice);
                    const subRate = line?.contractorRateInclVat || 0;
                    const isCentral = d.allocationMode === 'CENTRAL_STORE';
                    const totalDeduct = isCentral ? 0 : round2(qty * subRate);
                    const checked = selectedIds.has(d.id);

                    return (
                      <tr
                        key={d.id}
                        className={`group ${checked ? 'bg-blue-50/60' : 'hover:bg-slate-50'}`}
                      >
                        <td
                          className={`sticky left-0 z-10 border-r border-slate-200 px-2 py-2 text-center w-[40px] min-w-[40px] max-w-[40px] ${
                            checked ? 'bg-blue-50' : 'bg-white group-hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => onToggleSelect(d.id)}
                            className="rounded border-slate-300 text-blue-700"
                          />
                        </td>
                        <td
                          className={`sticky left-[40px] z-10 border-r border-slate-300 shadow-[3px_0_6px_-3px_rgba(15,23,42,0.12)] px-3 py-2 font-mono font-semibold text-slate-900 whitespace-nowrap ${
                            checked ? 'bg-blue-50' : 'bg-white group-hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            {(isDoMaterialLocked(d, billingDocs) || d.isLocked) && (
                              <span title="ล็อกราคาขาค่าวัสดุแล้ว">
                                <Lock className="w-3 h-3 text-emerald-700" />
                              </span>
                            )}
                            <DocRefBadge kind="do" docNo={d.receiptNo} docId={d.id} />
                            {getDoVerificationStatus(d) === 'PENDING_OFFICE_CHECK' && (
                              <span
                                title="หน้างานลงข้อมูลแล้ว รอ Office ตรวจสอบ"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200 font-sans text-[10px] font-medium"
                              >
                                <Clock className="w-2.5 h-2.5" />
                                <span>รอตรวจ</span>
                              </span>
                            )}
                            {getDoVerificationStatus(d) === 'REVISION_REQUIRED' && (
                              <span
                                title={d.revisionNote || 'ส่งกลับให้หน้างานแก้ไข'}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-rose-50 text-rose-800 border border-rose-200 font-sans text-[10px] font-medium"
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                                <span>แจ้งแก้</span>
                              </span>
                            )}
                          </div>
                          {getDoVerificationStatus(d) === 'REVISION_REQUIRED' && d.revisionNote && (
                            <div className="font-sans font-normal text-[10px] text-rose-700 max-w-[170px] truncate mt-0.5" title={d.revisionNote}>
                              แก้: {d.revisionNote}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                          {formatThaiDate(d.savedAt)}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                          {formatThaiDate(d.deliveryDate)}
                        </td>
                        <td className="px-3 py-2 text-slate-800 whitespace-nowrap">
                          {d.supplier}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                          {d.orderNo ? (
                            <div className="flex flex-col gap-0.5">
                              <DocRefBadge kind="po" docNo={d.orderNo} />
                              {d.prNo && (
                                <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                                  <span>PR:</span>
                                  <DocRefBadge kind="pr" docNo={d.prNo} docId={d.prId} />
                                </span>
                              )}
                            </div>
                          ) : d.prNo ? (
                            <div className="flex flex-col gap-0.5">
                              <DocRefBadge kind="pr" docNo={d.prNo} docId={d.prId} />
                              <span className="text-[10px] font-sans text-amber-700">รอเลข PO Express</span>
                            </div>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                          {line?.itemCode || '-'}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900 whitespace-nowrap">
                          {line?.description || '-'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                          {formatNumber(qty)}
                        </td>
                        <td className="px-3 py-2 text-center text-slate-600 whitespace-nowrap">
                          {line?.unit || 'คิว'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {showFinancials ? (
                            <span className="text-slate-800">{formatCurrency(unitPrice)}</span>
                          ) : (
                            <span className="text-slate-400">สงวนสิทธิ์</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {showFinancials ? formatCurrency(totalExcl) : 'สงวนสิทธิ์'}
                        </td>
                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap max-w-[160px] truncate">
                          {d.company}
                        </td>
                        <td className="px-3 py-2 text-slate-700 border-r border-slate-200 whitespace-nowrap">
                          {d.boqCodeOrLabel || '-'}
                        </td>
                        {/* Zone 2 */}
                        <td className="px-3 py-2 whitespace-nowrap">
                          {isCentral ? (
                            <span className="text-slate-600 font-medium">เข้ากองกลางไซต์งาน</span>
                          ) : (
                            <span className="font-medium text-slate-900">{d.contractor || '-'}</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                          {d.kmRange || '-'}
                        </td>
                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                          {d.job || '-'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {!showFinancials
                            ? 'สงวนสิทธิ์'
                            : isCentral
                            ? '0.00'
                            : formatCurrency(subRate)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                          {!showFinancials
                            ? 'สงวนสิทธิ์'
                            : isCentral
                            ? '0.00'
                            : formatCurrency(totalDeduct)}
                        </td>
                        {/* Zone 3: Checklist (Cyan) */}
                        <td
                          className={`px-3 py-2 font-mono border-r border-slate-200 whitespace-nowrap ${
                            checked ? '' : 'bg-cyan-50/25 group-hover:bg-cyan-50/45'
                          }`}
                        >
                          {d.dailyCheckNo ? (
                            <span className="text-cyan-700 font-semibold">
                              {d.dailyCheckNo}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        {/* Zone 4: Vendor Billing (Amber) */}
                        {(() => {
                          const billingDoc = d.billingDocNo
                            ? billingDocByNo.get(d.billingDocNo)
                            : undefined;
                          const isOverdue = Boolean(
                            billingDoc &&
                              !d.paidDate &&
                              billingDoc.dueDate &&
                              billingDoc.dueDate < todayIso
                          );
                          return (
                            <>
                              <td
                                className={`px-3 py-2 font-mono whitespace-nowrap ${
                                  checked ? '' : 'bg-amber-50/25 group-hover:bg-amber-50/45'
                                }`}
                              >
                                {!showFinancials ? (
                                  <span className="text-slate-400">-</span>
                                ) : d.billingDocNo || d.vendorInvoiceNo ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <span className="font-semibold text-slate-900">
                                      {d.vendorInvoiceNo || '-'}
                                    </span>
                                    {d.billingDocNo && (
                                      <DocRefBadge
                                        kind="billing"
                                        docNo={d.billingDocNo}
                                        className="text-[10px] text-amber-700 font-semibold"
                                      />
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-400">รอวางบิล</span>
                                )}
                              </td>
                              <td
                                className={`px-3 py-2 font-mono whitespace-nowrap text-slate-700 ${
                                  checked ? '' : 'bg-amber-50/25 group-hover:bg-amber-50/45'
                                }`}
                              >
                                {!showFinancials || !billingDoc?.receivedDate ? (
                                  <span className="text-slate-400">-</span>
                                ) : (
                                  formatThaiDate(billingDoc.receivedDate)
                                )}
                              </td>
                              <td
                                className={`px-3 py-2 font-mono border-r border-slate-200 whitespace-nowrap ${
                                  checked ? '' : 'bg-amber-50/25 group-hover:bg-amber-50/45'
                                } ${isOverdue ? 'text-rose-700 font-semibold' : 'text-slate-700'}`}
                                title={isOverdue ? 'เกินกำหนดจ่ายแล้ว' : undefined}
                              >
                                {!showFinancials || !billingDoc?.dueDate ? (
                                  <span className="text-slate-400">-</span>
                                ) : (
                                  formatThaiDate(billingDoc.dueDate)
                                )}
                              </td>
                            </>
                          );
                        })()}
                        {/* Zone 5: Payment RR (Emerald) */}
                        {(() => {
                          const linkedMatBill = d.billingDocNo
                            ? billingDocByNo.get(d.billingDocNo)
                            : undefined;
                          const effectiveRr = d.rrNo || linkedMatBill?.rrNo || '';
                          const effectivePaidDate =
                            d.paidDate ||
                            (linkedMatBill?.status === 'จ่ายแล้ว' ? linkedMatBill.paidDate : '');
                          return (
                            <>
                              <td
                                className={`px-3 py-2 font-mono whitespace-nowrap ${
                                  checked ? '' : 'bg-emerald-50/25 group-hover:bg-emerald-50/45'
                                }`}
                              >
                                {!showFinancials ? (
                                  <span className="text-slate-400">-</span>
                                ) : effectiveRr ? (
                                  <DocRefBadge
                                    kind="payment"
                                    docNo={effectiveRr}
                                    docId={linkedMatBill?.id}
                                    className="text-emerald-700 font-semibold"
                                  />
                                ) : d.billingDocNo ? (
                                  <span className="text-slate-400">รอลง RR</span>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                              <td
                                className={`px-3 py-2 font-mono border-r border-slate-200 whitespace-nowrap text-slate-700 ${
                                  checked ? '' : 'bg-emerald-50/25 group-hover:bg-emerald-50/45'
                                }`}
                              >
                                {!showFinancials ? (
                                  <span className="text-slate-400">-</span>
                                ) : effectivePaidDate ? (
                                  formatThaiDate(effectivePaidDate)
                                ) : effectiveRr || d.billingDocNo ? (
                                  <span className="text-slate-400">รอจ่าย</span>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                            </>
                          );
                        })()}
                        {/* Zone 6: Contractor Deduction (Violet) */}
                        <td
                          className={`px-3 py-2 whitespace-nowrap ${
                            checked ? '' : 'bg-violet-50/25 group-hover:bg-violet-50/45'
                          }`}
                        >
                          {isCentral ? (
                            <span className="text-slate-400">ไม่หัก (กองกลาง)</span>
                          ) : d.deductDocNo ? (
                            (() => {
                              const dv = getDoDeductVariance(d);
                              return (
                                <div>
                                  <div className="inline-flex items-center gap-1.5">
                                    <DocRefBadge
                                      kind="deduct"
                                      docNo={d.deductDocNo}
                                      className="font-mono text-violet-700 font-semibold"
                                    />
                                    {d.deductPeriod && (
                                      <span className="text-slate-700">· {d.deductPeriod}</span>
                                    )}
                                  </div>
                                  {showFinancials && dv.hasVariance && (
                                    <div
                                      className={`text-[10px] font-semibold ${
                                        dv.status === 'SHORT' ? 'text-rose-700' : 'text-amber-700'
                                      }`}
                                      title={`หักแล้ว ${formatCurrency(dv.deductedTotal)} | ราคาใหม่ควรเป็น ${formatCurrency(dv.expectedTotal)}`}
                                    >
                                      {dv.status === 'SHORT'
                                        ? `หักขาด +${formatCurrency(dv.diffAmount)} (หักเพิ่ม)`
                                        : `หักเกิน -${formatCurrency(Math.abs(dv.diffAmount))} (ทำคืน)`}
                                    </div>
                                  )}
                                </div>
                              );
                            })()
                          ) : (
                            <span className="text-slate-400">รอหักงวด</span>
                          )}
                        </td>
                        <td
                          className={`px-3 py-2 font-mono border-r border-slate-200 whitespace-nowrap text-slate-700 ${
                            checked ? '' : 'bg-violet-50/25 group-hover:bg-violet-50/45'
                          }`}
                        >
                          {isCentral || !d.deductDate ? (
                            <span className="text-slate-400">-</span>
                          ) : (
                            formatThaiDate(d.deductDate)
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-600 max-w-[200px] truncate">
                          {d.notes || '-'}
                        </td>
                        <td
                          className={`sticky right-0 z-10 border-l border-slate-300 shadow-[-3px_0_6px_-3px_rgba(15,23,42,0.12)] px-3 py-2 text-center whitespace-nowrap w-24 min-w-[96px] ${
                            checked ? 'bg-blue-50' : 'bg-white group-hover:bg-slate-50'
                          }`}
                        >
                          <div className="inline-flex items-center gap-1">
                            {!isReadOnly &&
                              role !== 'site' &&
                              getDoVerificationStatus(d) !== 'VERIFIED' &&
                              onVerifyDo && (
                                <button
                                  type="button"
                                  onClick={() => onVerifyDo(d.id)}
                                  title="ยืนยันตรวจสอบ DO จากหน้างาน"
                                  className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            {!isReadOnly &&
                              role !== 'site' &&
                              getDoVerificationStatus(d) === 'PENDING_OFFICE_CHECK' &&
                              onRequestDoRevision && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRevisionTargetDo(d);
                                    setRevisionReasonText(d.revisionNote || '');
                                  }}
                                  title="ส่งกลับหน้างานแก้ไข"
                                  className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              )}
                            {(d.attachmentDataUrl || !isReadOnly) && (
                              <button
                                type="button"
                                onClick={() => onPreviewImage(d)}
                                title={
                                  d.attachmentDataUrl
                                    ? 'ดู / เปลี่ยนเอกสารแนบ'
                                    : 'แนบเอกสารย้อนหลัง'
                                }
                                className={`p-1 rounded ${
                                  d.attachmentDataUrl
                                    ? 'text-blue-700 hover:bg-blue-100'
                                    : 'text-slate-400 hover:text-blue-700 hover:bg-blue-50'
                                }`}
                              >
                                {d.attachmentDataUrl ? (
                                  <FileImage className="w-3.5 h-3.5" />
                                ) : (
                                  <Paperclip className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                            {!isReadOnly &&
                              onEditDo &&
                              isDoEditable(d, billingDocs, role) && (
                                <button
                                  type="button"
                                  onClick={() => onEditDo(d)}
                                  title={
                                    role === 'site'
                                      ? 'แก้ไขรายการก่อน Office ตรวจ'
                                      : 'แก้ไขบิล / เติมราคา'
                                  }
                                  className="p-1 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                            {!isReadOnly && isDoDeletable(d) && role === 'admin' && (
                              <button
                                type="button"
                                onClick={() => onDeleteDo(d.id)}
                                title="ลบรายการ"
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
            )}

            {/* ==================== TRACK 2: GENERAL MATERIALS (23 COLUMNS / 5 ZONES) ==================== */}
            {activeTrack === 'general' && (
              <table className="w-max min-w-full text-left border-separate border-spacing-0 text-[11px] [&_th]:border-b [&_th]:border-slate-200 [&_td]:border-b [&_td]:border-slate-200 [&_tbody_tr:last-child_td]:border-b-0">
                <thead className="sticky top-0 z-30">
                  {/* Tier 1: Zones */}
                  <tr className="text-[11px] font-semibold">
                    <th
                      rowSpan={2}
                      className="sticky left-0 z-40 bg-slate-100 border-r border-slate-200 px-2 py-2 text-center w-[40px] min-w-[40px] max-w-[40px]"
                    >
                      <input
                        type="checkbox"
                        aria-label="เลือกทั้งหมดในหมวดวัสดุทั่วไป"
                        checked={allTrackSelected}
                        onChange={() =>
                          onToggleSelectAll(
                            allTrackSelected ? [] : trackDos.map((d) => d.id)
                          )
                        }
                        className="rounded border-slate-300 text-blue-700"
                      />
                    </th>
                    <th
                      colSpan={12}
                      className="bg-slate-100 text-slate-800 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 1: เลขที่ DO &amp; PO (เอกสารรับของ &amp; สินค้า)
                    </th>
                    <th
                      colSpan={3}
                      className="bg-blue-50 text-blue-900 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 2: ผู้รับเหมา (ตัดยอดไซต์งาน)
                    </th>
                    <th
                      colSpan={3}
                      className="bg-amber-50 text-amber-900 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 3: วางบิล
                    </th>
                    <th
                      colSpan={2}
                      className="bg-emerald-50 text-emerald-900 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 4: จ่ายเงิน (RR)
                    </th>
                    <th
                      colSpan={2}
                      className="bg-violet-50 text-violet-900 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 5: หักค่างวด (DED)
                    </th>
                    <th
                      rowSpan={2}
                      className="bg-slate-100 text-slate-700 px-3 py-2"
                    >
                      หมายเหตุ
                    </th>
                    <th
                      rowSpan={2}
                      className="sticky right-0 z-40 bg-slate-100 border-l border-slate-300 shadow-[-3px_0_6px_-3px_rgba(15,23,42,0.12)] px-3 py-2 text-center w-36 min-w-[144px]"
                    >
                      จัดการ
                    </th>
                  </tr>
                  {/* Tier 2: Column Headers (21 inner + checkbox + action = 23 cols) */}
                  <tr className="bg-slate-50 text-slate-600 font-semibold whitespace-nowrap">
                    <th className="sticky left-[40px] z-40 bg-slate-50 border-r border-slate-300 shadow-[3px_0_6px_-3px_rgba(15,23,42,0.12)] px-3 py-2">
                      เลขที่ DO
                    </th>
                    <th className="px-3 py-2">วันที่รับ</th>
                    <th className="px-3 py-2">วันที่บิล</th>
                    <th className="px-3 py-2">ผู้ขาย / ร้านค้า</th>
                    <th className="px-3 py-2">เลขที่ PO</th>
                    <th className="px-3 py-2">รายการสินค้า</th>
                    <th className="px-3 py-2 text-right">จำนวน</th>
                    <th className="px-3 py-2 text-center">หน่วย</th>
                    <th className="px-3 py-2 text-right">หน่วยละ</th>
                    <th className="px-3 py-2 text-right">ส่วนลด</th>
                    <th className="px-3 py-2 text-right">รวมเงิน</th>
                    <th className="px-3 py-2 border-r border-slate-300">ประเภทงาน</th>
                    <th className="px-3 py-2 bg-blue-50/40">ผู้รับเหมา</th>
                    <th className="px-3 py-2 bg-blue-50/40">ช่วง กม.</th>
                    <th className="px-3 py-2 bg-blue-50/40 border-r border-slate-300">
                      งานที่ใช้
                    </th>
                    <th className="px-3 py-2 bg-amber-50/60 text-amber-900">
                      เลขที่ใบวางบิลร้านค้า
                    </th>
                    <th className="px-3 py-2 bg-amber-50/60 text-amber-900">
                      วันที่รับวางบิล
                    </th>
                    <th className="px-3 py-2 bg-amber-50/60 text-amber-900 border-r border-slate-300">
                      วันที่ครบจ่าย
                    </th>
                    <th className="px-3 py-2 bg-emerald-50/60 text-emerald-900">เลขที่ RR</th>
                    <th className="px-3 py-2 bg-emerald-50/60 text-emerald-900 border-r border-slate-300">
                      วันที่จ่าย
                    </th>
                    <th
                      className="px-3 py-2 bg-violet-50/60 text-violet-900"
                      title="เอกสารตัดหักค่างวด / งวดงานที่หัก"
                    >
                      หักค่างวด (DED)
                    </th>
                    <th className="px-3 py-2 bg-violet-50/60 text-violet-900 border-r border-slate-300">
                      วันที่ตัดหัก
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {generalLineRows.map(({ doItem: d, line, lineIndex, totalLines }) => {
                    const checked = selectedIds.has(d.id);
                    const lineTotal = getLineTotalExclVat(line);
                    const lineIssues = materialIssues.filter(
                      (m) => m.deliveryOrderId === d.id && m.deliveryOrderLineId === line.id
                    );
                    const issuedQty = round2(
                      lineIssues.reduce((s, m) => s + m.issuedQty, 0)
                    );
                    const remainingQty = round2(Math.max(0, line.quantity - issuedQty));
                    const isFirst = lineIndex === 0;
                    const isMulti =
                      d.allocationMode === 'MULTI' || d.allocationMode === 'CENTRAL_STORE';

                    return (
                      <tr
                        key={`${d.id}-${line.id}`}
                        className={`group ${
                          checked
                            ? 'bg-blue-50/60'
                            : !isFirst
                            ? 'bg-slate-50/60 hover:bg-slate-100/70'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <td
                          className={`sticky left-0 z-10 border-r border-slate-200 px-2 py-2 text-center w-[40px] min-w-[40px] max-w-[40px] ${
                            checked
                              ? 'bg-blue-50'
                              : !isFirst
                              ? 'bg-slate-50 group-hover:bg-slate-100'
                              : 'bg-white group-hover:bg-slate-50'
                          }`}
                        >
                          {isFirst ? (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => onToggleSelect(d.id)}
                              className="rounded border-slate-300 text-blue-700"
                            />
                          ) : (
                            <span className="text-slate-300 font-mono">└</span>
                          )}
                        </td>
                        <td
                          className={`sticky left-[40px] z-10 border-r border-slate-300 shadow-[3px_0_6px_-3px_rgba(15,23,42,0.12)] px-3 py-2 whitespace-nowrap ${
                            checked
                              ? 'bg-blue-50'
                              : !isFirst
                              ? 'bg-slate-50 group-hover:bg-slate-100'
                              : 'bg-white group-hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 font-mono font-semibold text-slate-900">
                            {isFirst && (isDoMaterialLocked(d, billingDocs) || d.isLocked) && (
                              <Lock className="w-3 h-3 text-emerald-700" />
                            )}
                            {isFirst ? (
                              <DocRefBadge kind="do" docNo={d.receiptNo} docId={d.id} />
                            ) : (
                              <span className="text-slate-400 font-normal pl-2">
                                {d.receiptNo}
                              </span>
                            )}
                            {isFirst && totalLines > 1 && (
                              <span className="font-sans font-normal text-[10px] text-slate-500">
                                ({totalLines} รายการ)
                              </span>
                            )}
                            {isFirst && getDoVerificationStatus(d) === 'PENDING_OFFICE_CHECK' && (
                              <span
                                title="หน้างานลงข้อมูลแล้ว รอ Office ตรวจสอบ"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200 font-sans text-[10px] font-medium"
                              >
                                <Clock className="w-2.5 h-2.5" />
                                <span>รอตรวจ</span>
                              </span>
                            )}
                            {isFirst && getDoVerificationStatus(d) === 'REVISION_REQUIRED' && (
                              <span
                                title={d.revisionNote || 'ส่งกลับให้หน้างานแก้ไข'}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-rose-50 text-rose-800 border border-rose-200 font-sans text-[10px] font-medium"
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                                <span>แจ้งแก้</span>
                              </span>
                            )}
                          </div>
                          {isFirst &&
                            getDoVerificationStatus(d) === 'REVISION_REQUIRED' &&
                            d.revisionNote && (
                              <div
                                className="font-sans font-normal text-[10px] text-rose-700 max-w-[170px] truncate mt-0.5"
                                title={d.revisionNote}
                              >
                                แก้: {d.revisionNote}
                              </div>
                            )}
                          {!isFirst && (
                            <div className="text-[10px] text-slate-400 pl-2">
                              รายการย่อยที่ {lineIndex + 1}/{totalLines}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                          {isFirst ? formatThaiDate(d.savedAt) : ''}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                          {isFirst ? formatThaiDate(d.deliveryDate) : ''}
                        </td>
                        <td className="px-3 py-2 text-slate-800 whitespace-nowrap">
                          {isFirst ? d.supplier : ''}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                          {isFirst ? (
                            d.orderNo ? (
                              <div className="flex flex-col gap-0.5">
                                <DocRefBadge kind="po" docNo={d.orderNo} />
                                {d.prNo && (
                                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                                    <span>PR:</span>
                                    <DocRefBadge kind="pr" docNo={d.prNo} docId={d.prId} />
                                  </span>
                                )}
                              </div>
                            ) : d.prNo ? (
                              <div className="flex flex-col gap-0.5">
                                <DocRefBadge kind="pr" docNo={d.prNo} docId={d.prId} />
                                <span className="text-[10px] font-sans text-amber-700">รอเลข PO Express</span>
                              </div>
                            ) : (
                              '-'
                            )
                          ) : (
                            ''
                          )}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900 whitespace-nowrap">
                          {line.description}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                          {formatNumber(line.quantity)}
                        </td>
                        <td className="px-3 py-2 text-center text-slate-600 whitespace-nowrap">
                          {line.unit}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {showFinancials ? formatCurrency(line.unitPriceExclVat) : 'สงวนสิทธิ์'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {showFinancials ? formatCurrency(line.discount || 0) : 'สงวนสิทธิ์'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {showFinancials ? formatCurrency(lineTotal) : 'สงวนสิทธิ์'}
                        </td>
                        <td className="px-3 py-2 text-slate-700 border-r border-slate-200 whitespace-nowrap">
                          {d.boqCodeOrLabel || '-'}
                        </td>
                        {/* Zone 2 */}
                        <td className="px-3 py-2 whitespace-nowrap">
                          {d.allocationMode === 'MULTI' ? (
                            <div>
                              <span className="font-medium text-blue-800">
                                แบ่งจ่าย ({lineIssues.length} ครั้ง)
                              </span>
                              <div className="text-[10px] text-slate-500 font-mono">
                                เหลือ {formatNumber(remainingQty)} {line.unit}
                              </div>
                            </div>
                          ) : d.allocationMode === 'CENTRAL_STORE' ? (
                            <div>
                              <span className="text-slate-600 font-medium">เข้าสโตร์กลาง</span>
                              <div className="text-[10px] text-slate-500 font-mono">
                                คงเหลือ {formatNumber(remainingQty)} {line.unit}
                              </div>
                            </div>
                          ) : (
                            <span className="font-medium text-slate-900">{d.contractor || '-'}</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                          {lineIssues.length > 0
                            ? Array.from(new Set(lineIssues.map((i) => i.kmRange).filter(Boolean))).join(', ') || d.kmRange
                            : d.kmRange || '-'}
                        </td>
                        <td className="px-3 py-2 text-slate-700 border-r border-slate-200 whitespace-nowrap">
                          {lineIssues.length > 0
                            ? Array.from(new Set(lineIssues.map((i) => i.job).filter(Boolean))).join(', ') || d.job
                            : d.job || '-'}
                        </td>
                        {/* Zone 3: Vendor Billing (Amber) */}
                        {(() => {
                          const billingDoc = d.billingDocNo
                            ? billingDocByNo.get(d.billingDocNo)
                            : undefined;
                          const isOverdue = Boolean(
                            billingDoc &&
                              !d.paidDate &&
                              billingDoc.dueDate &&
                              billingDoc.dueDate < todayIso
                          );
                          return (
                            <>
                              <td
                                className={`px-3 py-2 font-mono whitespace-nowrap ${
                                  checked ? '' : 'bg-amber-50/25 group-hover:bg-amber-50/45'
                                }`}
                              >
                                {!showFinancials ? (
                                  <span className="text-slate-400">-</span>
                                ) : !isFirst ? (
                                  <span className="text-slate-300">ตาม DO หลัก</span>
                                ) : d.billingDocNo || d.vendorInvoiceNo ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <span className="font-semibold text-slate-900">
                                      {d.vendorInvoiceNo || '-'}
                                    </span>
                                    {d.billingDocNo && (
                                      <DocRefBadge
                                        kind="billing"
                                        docNo={d.billingDocNo}
                                        className="text-[10px] text-amber-700 font-semibold"
                                      />
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-400">รอวางบิล</span>
                                )}
                              </td>
                              <td
                                className={`px-3 py-2 font-mono whitespace-nowrap text-slate-700 ${
                                  checked ? '' : 'bg-amber-50/25 group-hover:bg-amber-50/45'
                                }`}
                              >
                                {!showFinancials || !isFirst || !billingDoc?.receivedDate ? (
                                  <span className="text-slate-400">-</span>
                                ) : (
                                  formatThaiDate(billingDoc.receivedDate)
                                )}
                              </td>
                              <td
                                className={`px-3 py-2 font-mono border-r border-slate-200 whitespace-nowrap ${
                                  checked ? '' : 'bg-amber-50/25 group-hover:bg-amber-50/45'
                                } ${
                                  isFirst && isOverdue
                                    ? 'text-rose-700 font-semibold'
                                    : 'text-slate-700'
                                }`}
                                title={isFirst && isOverdue ? 'เกินกำหนดจ่ายแล้ว' : undefined}
                              >
                                {!showFinancials || !isFirst || !billingDoc?.dueDate ? (
                                  <span className="text-slate-400">-</span>
                                ) : (
                                  formatThaiDate(billingDoc.dueDate)
                                )}
                              </td>
                            </>
                          );
                        })()}
                        {/* Zone 4: Payment RR (Emerald) */}
                        {(() => {
                          const linkedMatBill = d.billingDocNo
                            ? billingDocByNo.get(d.billingDocNo)
                            : undefined;
                          const effectiveRr = d.rrNo || linkedMatBill?.rrNo || '';
                          const effectivePaidDate =
                            d.paidDate ||
                            (linkedMatBill?.status === 'จ่ายแล้ว' ? linkedMatBill.paidDate : '');
                          return (
                            <>
                              <td
                                className={`px-3 py-2 font-mono whitespace-nowrap ${
                                  checked ? '' : 'bg-emerald-50/25 group-hover:bg-emerald-50/45'
                                }`}
                              >
                                {!showFinancials ? (
                                  <span className="text-slate-400">-</span>
                                ) : !isFirst ? (
                                  <span className="text-slate-300">ตาม DO หลัก</span>
                                ) : effectiveRr ? (
                                  <DocRefBadge
                                    kind="payment"
                                    docNo={effectiveRr}
                                    docId={linkedMatBill?.id}
                                    className="text-emerald-700 font-semibold"
                                  />
                                ) : d.billingDocNo ? (
                                  <span className="text-slate-400">รอลง RR</span>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                              <td
                                className={`px-3 py-2 font-mono border-r border-slate-200 whitespace-nowrap text-slate-700 ${
                                  checked ? '' : 'bg-emerald-50/25 group-hover:bg-emerald-50/45'
                                }`}
                              >
                                {!showFinancials || !isFirst ? (
                                  <span className="text-slate-400">-</span>
                                ) : effectivePaidDate ? (
                                  formatThaiDate(effectivePaidDate)
                                ) : effectiveRr || d.billingDocNo ? (
                                  <span className="text-slate-400">รอจ่าย</span>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                            </>
                          );
                        })()}
                        {/* Zone 5: Contractor Deduction (Violet) */}
                        <td
                          className={`px-3 py-2 whitespace-nowrap ${
                            checked ? '' : 'bg-violet-50/25 group-hover:bg-violet-50/45'
                          }`}
                        >
                          {d.allocationMode === 'MULTI' ? (
                            lineIssues.some((m) => m.deductDocNo) ? (
                              <div>
                                <div className="inline-flex flex-wrap items-center gap-1.5">
                                  {Array.from(
                                    new Set(lineIssues.map((m) => m.deductDocNo).filter(Boolean))
                                  ).map((dedNo) => {
                                    const linkedDoc = deductDocByNo.get(dedNo);
                                    return (
                                      <span key={dedNo} className="inline-flex items-center gap-1">
                                        <DocRefBadge
                                          kind="deduct"
                                          docNo={dedNo}
                                          className="font-mono text-violet-700 font-semibold"
                                        />
                                        {linkedDoc?.deductPeriod && (
                                          <span className="text-slate-700">
                                            · {linkedDoc.deductPeriod}
                                          </span>
                                        )}
                                      </span>
                                    );
                                  })}
                                </div>
                                {showFinancials && (() => {
                                  const sumDiff = round2(
                                    lineIssues.reduce(
                                      (s, iss) => s + getMaterialIssueDeductVariance(iss).diffAmount,
                                      0
                                    )
                                  );
                                  if (Math.abs(sumDiff) < 0.01) return null;
                                  return (
                                    <div
                                      className={`text-[10px] font-semibold ${
                                        sumDiff > 0 ? 'text-rose-700' : 'text-amber-700'
                                      }`}
                                    >
                                      {sumDiff > 0
                                        ? `หักขาด +${formatCurrency(sumDiff)} (หักเพิ่ม)`
                                        : `หักเกิน -${formatCurrency(Math.abs(sumDiff))} (ทำคืน)`}
                                    </div>
                                  );
                                })()}
                              </div>
                            ) : (
                              <span className="text-slate-400">
                                รอหัก ({lineIssues.length} ใบเบิก)
                              </span>
                            )
                          ) : d.allocationMode === 'CENTRAL_STORE' ? (
                            <span className="text-slate-400">สโตร์กลาง</span>
                          ) : d.deductDocNo ? (
                            (() => {
                              const dv = getDoDeductVariance(d);
                              return (
                                <div>
                                  <div className="inline-flex items-center gap-1.5">
                                    <DocRefBadge
                                      kind="deduct"
                                      docNo={d.deductDocNo}
                                      className="font-mono text-violet-700 font-semibold"
                                    />
                                    {d.deductPeriod && (
                                      <span className="text-slate-700">· {d.deductPeriod}</span>
                                    )}
                                  </div>
                                  {showFinancials && isFirst && dv.hasVariance && (
                                    <div
                                      className={`text-[10px] font-semibold ${
                                        dv.status === 'SHORT' ? 'text-rose-700' : 'text-amber-700'
                                      }`}
                                      title={`หักแล้ว ${formatCurrency(dv.deductedTotal)} | ราคาใหม่ควรเป็น ${formatCurrency(dv.expectedTotal)}`}
                                    >
                                      {dv.status === 'SHORT'
                                        ? `หักขาด +${formatCurrency(dv.diffAmount)} (หักเพิ่ม)`
                                        : `หักเกิน -${formatCurrency(Math.abs(dv.diffAmount))} (ทำคืน)`}
                                    </div>
                                  )}
                                </div>
                              );
                            })()
                          ) : (
                            <span className="text-slate-400">รอหักงวด</span>
                          )}
                        </td>
                        <td
                          className={`px-3 py-2 font-mono border-r border-slate-200 whitespace-nowrap text-slate-700 ${
                            checked ? '' : 'bg-violet-50/25 group-hover:bg-violet-50/45'
                          }`}
                        >
                          {d.allocationMode === 'MULTI' ? (
                            (() => {
                              const dates = Array.from(
                                new Set(
                                  lineIssues
                                    .map((m) => deductDocByNo.get(m.deductDocNo)?.deductDate)
                                    .filter((dt): dt is string => Boolean(dt))
                                )
                              );
                              return dates.length > 0 ? (
                                dates.map((dt) => formatThaiDate(dt)).join(', ')
                              ) : (
                                <span className="text-slate-400">-</span>
                              );
                            })()
                          ) : d.allocationMode === 'CENTRAL_STORE' || !d.deductDate ? (
                            <span className="text-slate-400">-</span>
                          ) : (
                            formatThaiDate(d.deductDate)
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-600 max-w-[200px] truncate">
                          {isFirst ? d.notes || '-' : ''}
                        </td>
                        <td
                          className={`sticky right-0 z-10 border-l border-slate-300 shadow-[-3px_0_6px_-3px_rgba(15,23,42,0.12)] px-2.5 py-2 text-center whitespace-nowrap w-36 min-w-[144px] ${
                            checked
                              ? 'bg-blue-50'
                              : !isFirst
                              ? 'bg-slate-50 group-hover:bg-slate-100'
                              : 'bg-white group-hover:bg-slate-50'
                          }`}
                        >
                          <div className="inline-flex items-center gap-1">
                            {isMulti ? (
                              remainingQty > 0 ? (
                                !isReadOnly ? (
                                  <button
                                    type="button"
                                    onClick={() => openIssueModal(d, line)}
                                    title={`เบิกจ่าย: ${line.description}`}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded whitespace-nowrap"
                                  >
                                    <PackageCheck className="w-3 h-3 shrink-0" />
                                    <span>เบิกจ่าย</span>
                                  </button>
                                ) : (
                                  <span className="text-[10px] text-slate-400">
                                    คงเหลือ {formatNumber(remainingQty)}
                                  </span>
                                )
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded whitespace-nowrap">
                                  เบิกครบแล้ว
                                </span>
                              )
                            ) : !isFirst ? (
                              <span className="text-[10px] text-slate-400">ตามบิลหลัก</span>
                            ) : null}
                            {!isReadOnly &&
                              isFirst &&
                              role !== 'site' &&
                              getDoVerificationStatus(d) !== 'VERIFIED' &&
                              onVerifyDo && (
                                <button
                                  type="button"
                                  onClick={() => onVerifyDo(d.id)}
                                  title="ยืนยันตรวจสอบ DO จากหน้างาน"
                                  className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            {!isReadOnly &&
                              isFirst &&
                              role !== 'site' &&
                              getDoVerificationStatus(d) === 'PENDING_OFFICE_CHECK' &&
                              onRequestDoRevision && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRevisionTargetDo(d);
                                    setRevisionReasonText(d.revisionNote || '');
                                  }}
                                  title="ส่งกลับหน้างานแก้ไข"
                                  className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              )}
                            {isFirst && (d.attachmentDataUrl || !isReadOnly) && (
                              <button
                                type="button"
                                onClick={() => onPreviewImage(d)}
                                title={
                                  d.attachmentDataUrl
                                    ? 'ดู / เปลี่ยนเอกสารแนบ'
                                    : 'แนบเอกสารย้อนหลัง'
                                }
                                className={`p-1 rounded ${
                                  d.attachmentDataUrl
                                    ? 'text-blue-700 hover:bg-blue-100'
                                    : 'text-slate-400 hover:text-blue-700 hover:bg-blue-50'
                                }`}
                              >
                                {d.attachmentDataUrl ? (
                                  <FileImage className="w-3.5 h-3.5" />
                                ) : (
                                  <Paperclip className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                            {!isReadOnly &&
                              isFirst &&
                              onEditDo &&
                              isDoEditable(d, billingDocs, role) && (
                                <button
                                  type="button"
                                  onClick={() => onEditDo(d)}
                                  title={
                                    role === 'site'
                                      ? 'แก้ไขรายการก่อน Office ตรวจ'
                                      : 'แก้ไขบิล / เติมราคา'
                                  }
                                  className="p-1 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                            {!isReadOnly && isFirst && isDoDeletable(d) && role === 'admin' && (
                              <button
                                type="button"
                                onClick={() => onDeleteDo(d.id)}
                                title="ลบรายการ"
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
            )}

            {/* ==================== TRACK 3: STONE, SAND & WEIGHBRIDGE (34 COLUMNS / 8 ZONES) ==================== */}
            {activeTrack === 'stone' && (
              <table className="w-max min-w-full text-left border-separate border-spacing-0 text-[11px] [&_th]:border-b [&_th]:border-slate-200 [&_td]:border-b [&_td]:border-slate-200 [&_tbody_tr:last-child_td]:border-b-0">
                <thead className="sticky top-0 z-30">
                  {/* Tier 1: Zones */}
                  <tr className="text-[11px] font-semibold">
                    <th
                      rowSpan={2}
                      className="sticky left-0 z-40 bg-slate-100 border-r border-slate-200 px-2 py-2 text-center w-[40px] min-w-[40px] max-w-[40px]"
                    >
                      <input
                        type="checkbox"
                        aria-label="เลือกทั้งหมดในหมวดหิน-ทราย"
                        checked={allTrackSelected}
                        onChange={() =>
                          onToggleSelectAll(
                            allTrackSelected ? [] : trackDos.map((d) => d.id)
                          )
                        }
                        className="rounded border-slate-300 text-blue-700"
                      />
                    </th>
                    <th
                      colSpan={13}
                      className="bg-slate-100 text-slate-800 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 1: เลขที่ DO &amp; PO (เอกสารรับของ &amp; หิน-ทราย)
                    </th>
                    <th
                      colSpan={5}
                      className="bg-amber-50 text-amber-900 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 2: เลขที่ตั๋วชั่ง &amp; ส่วนต่าง นน.
                    </th>
                    <th
                      colSpan={2}
                      className="bg-indigo-50 text-indigo-900 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 3: ค่าบรรทุก
                    </th>
                    <th
                      colSpan={3}
                      className="bg-blue-50 text-blue-900 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 4: ผู้รับเหมา (ตัดยอดไซต์งาน)
                    </th>
                    <th
                      colSpan={3}
                      className="bg-orange-50 text-orange-900 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 5: วางบิลหิน-ทราย
                    </th>
                    <th
                      colSpan={2}
                      className="bg-emerald-50 text-emerald-900 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 6: จ่ายค่าหิน (RR)
                    </th>
                    <th
                      colSpan={4}
                      className="bg-cyan-50 text-cyan-900 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 7: รับวางบิล &amp; จ่ายค่าบรรทุก
                    </th>
                    <th
                      colSpan={2}
                      className="bg-violet-50 text-violet-900 px-3 py-1.5 border-r border-slate-300"
                    >
                      โซนที่ 8: หักค่างวด (DED)
                    </th>
                    <th
                      rowSpan={2}
                      className="bg-slate-100 text-slate-700 px-3 py-2"
                    >
                      หมายเหตุ
                    </th>
                    <th
                      rowSpan={2}
                      className="sticky right-0 z-40 bg-slate-100 border-l border-slate-300 shadow-[-3px_0_6px_-3px_rgba(15,23,42,0.12)] px-3 py-2 text-center w-24 min-w-[96px]"
                    >
                      จัดการ
                    </th>
                  </tr>
                  {/* Tier 2: Column Headers (32 inner + checkbox + action = 34 cols) */}
                  <tr className="bg-slate-50 text-slate-600 font-semibold whitespace-nowrap">
                    <th className="sticky left-[40px] z-40 bg-slate-50 border-r border-slate-300 shadow-[3px_0_6px_-3px_rgba(15,23,42,0.12)] px-3 py-2">
                      เลขที่ DO
                    </th>
                    <th className="px-3 py-2">วันที่รับ</th>
                    <th className="px-3 py-2">วันที่บิล (ว/ด/ป)</th>
                    <th className="px-3 py-2">ผู้ขาย / โรงโม่</th>
                    <th className="px-3 py-2">เลขที่ PO</th>
                    <th className="px-3 py-2">ผู้รับจ้างขนส่ง / รถบรรทุก</th>
                    <th className="px-3 py-2">ทะเบียน</th>
                    <th className="px-3 py-2">ประเภทหิน</th>
                    <th className="px-3 py-2 text-right">นน.เข้า (บิล)</th>
                    <th className="px-3 py-2 text-right">นน.ออก (บิล)</th>
                    <th className="px-3 py-2 text-right">สุทธิ (บิล)</th>
                    <th className="px-3 py-2 text-right">ราคาหิน</th>
                    <th className="px-3 py-2 text-right border-r border-slate-300">รวมเงินค่าหิน</th>
                    {/* Zone 2 */}
                    <th className="px-3 py-2 bg-amber-50/40">เลขที่ตั๋วชั่ง</th>
                    <th className="px-3 py-2 bg-amber-50/40 text-right">นน.เข้า (ชั่ง)</th>
                    <th className="px-3 py-2 bg-amber-50/40 text-right">นน.ออก (ชั่ง)</th>
                    <th className="px-3 py-2 bg-amber-50/40 text-right">สุทธิ (ชั่ง)</th>
                    <th className="px-3 py-2 bg-amber-50/40 text-right border-r border-slate-300">
                      ส่วนต่าง นน.
                    </th>
                    {/* Zone 3 */}
                    <th className="px-3 py-2 bg-indigo-50/40 text-right">ราคาบรรทุก</th>
                    <th className="px-3 py-2 bg-indigo-50/40 text-right border-r border-slate-300">
                      รวมค่าบรรทุก
                    </th>
                    {/* Zone 4 */}
                    <th className="px-3 py-2 bg-blue-50/40">ผู้รับเหมา</th>
                    <th className="px-3 py-2 bg-blue-50/40">ช่วง กม. / จุดลง</th>
                    <th className="px-3 py-2 bg-blue-50/40 border-r border-slate-300">
                      งาน / ไซต์งาน
                    </th>
                    {/* Zone 5 */}
                    <th className="px-3 py-2 bg-orange-50/60 text-orange-900">
                      เลขที่ใบวางบิลร้านค้า
                    </th>
                    <th className="px-3 py-2 bg-orange-50/60 text-orange-900">
                      วันที่รับวางบิล
                    </th>
                    <th className="px-3 py-2 bg-orange-50/60 text-orange-900 border-r border-slate-300">
                      วันที่ครบจ่าย
                    </th>
                    {/* Zone 6 */}
                    <th className="px-3 py-2 bg-emerald-50/60 text-emerald-900">เลขที่ RR</th>
                    <th className="px-3 py-2 bg-emerald-50/60 text-emerald-900 border-r border-slate-300">
                      วันที่จ่าย
                    </th>
                    {/* Zone 7 */}
                    <th className="px-3 py-2 bg-cyan-50/60 text-cyan-900">
                      เลขที่วางบิล / งวดวางบิล
                    </th>
                    <th className="px-3 py-2 bg-cyan-50/60 text-cyan-900">วันที่รับวางบิล</th>
                    <th className="px-3 py-2 bg-cyan-50/60 text-cyan-900">วันที่ครบจ่าย</th>
                    <th className="px-3 py-2 bg-cyan-50/60 text-cyan-900 border-r border-slate-300">
                      วันที่จ่ายค่าบรรทุก
                    </th>
                    {/* Zone 8 */}
                    <th
                      className="px-3 py-2 bg-violet-50/60 text-violet-900"
                      title="เอกสารตัดหักค่างวด / งวดงานที่หัก"
                    >
                      หักค่างวด (DED)
                    </th>
                    <th className="px-3 py-2 bg-violet-50/60 text-violet-900 border-r border-slate-300">
                      วันที่ตัดหัก
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {trackDos.map((d) => {
                    const s = d.stoneInfo;
                    const stoneUnit = s?.unit || d.lines[0]?.unit || 'ตัน';
                    const checked = selectedIds.has(d.id);
                    const weightAlert = isStoneWeightShortAlert(d);

                    return (
                      <tr
                        key={d.id}
                        className={`group ${checked ? 'bg-blue-50/60' : 'hover:bg-slate-50'}`}
                      >
                        <td
                          className={`sticky left-0 z-10 border-r border-slate-200 px-2 py-2 text-center w-[40px] min-w-[40px] max-w-[40px] ${
                            checked ? 'bg-blue-50' : 'bg-white group-hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => onToggleSelect(d.id)}
                            className="rounded border-slate-300 text-blue-700"
                          />
                        </td>
                        <td
                          className={`sticky left-[40px] z-10 border-r border-slate-300 shadow-[3px_0_6px_-3px_rgba(15,23,42,0.12)] px-3 py-2 font-mono font-semibold text-slate-900 whitespace-nowrap ${
                            checked ? 'bg-blue-50' : 'bg-white group-hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            {(isDoMaterialLocked(d, billingDocs) ||
                              isDoFreightLocked(d, billingDocs) ||
                              d.isLocked) && (
                              <span
                                title={
                                  isDoMaterialLocked(d, billingDocs) &&
                                  isDoFreightLocked(d, billingDocs)
                                    ? 'ล็อกทั้งค่าหินและค่าบรรทุกแล้ว'
                                    : isDoMaterialLocked(d, billingDocs)
                                    ? 'ล็อกขาค่าหินแล้ว (ค่าบรรทุกยังแก้ได้)'
                                    : 'ล็อกขาค่าบรรทุกแล้ว (ค่าหินยังแก้ได้)'
                                }
                              >
                                <Lock className="w-3 h-3 text-emerald-700" />
                              </span>
                            )}
                            <DocRefBadge kind="do" docNo={d.receiptNo} docId={d.id} />
                            {getDoVerificationStatus(d) === 'PENDING_OFFICE_CHECK' && (
                              <span
                                title="หน้างานลงข้อมูลแล้ว รอ Office ตรวจสอบ"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200 font-sans text-[10px] font-medium"
                              >
                                <Clock className="w-2.5 h-2.5" />
                                <span>รอตรวจ</span>
                              </span>
                            )}
                            {getDoVerificationStatus(d) === 'REVISION_REQUIRED' && (
                              <span
                                title={d.revisionNote || 'ส่งกลับให้หน้างานแก้ไข'}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-rose-50 text-rose-800 border border-rose-200 font-sans text-[10px] font-medium"
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                                <span>แจ้งแก้</span>
                              </span>
                            )}
                          </div>
                          {getDoVerificationStatus(d) === 'REVISION_REQUIRED' && d.revisionNote && (
                            <div
                              className="font-sans font-normal text-[10px] text-rose-700 max-w-[170px] truncate mt-0.5"
                              title={d.revisionNote}
                            >
                              แก้: {d.revisionNote}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                          {formatThaiDate(d.savedAt)}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                          {formatThaiDate(d.deliveryDate)}
                        </td>
                        <td className="px-3 py-2 text-slate-800 whitespace-nowrap">
                          {d.supplier}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                          {d.orderNo ? (
                            <div className="flex flex-col gap-0.5">
                              <DocRefBadge kind="po" docNo={d.orderNo} />
                              {d.prNo && (
                                <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                                  <span>PR:</span>
                                  <DocRefBadge kind="pr" docNo={d.prNo} docId={d.prId} />
                                </span>
                              )}
                            </div>
                          ) : d.prNo ? (
                            <div className="flex flex-col gap-0.5">
                              <DocRefBadge kind="pr" docNo={d.prNo} docId={d.prId} />
                              <span className="text-[10px] font-sans text-amber-700">รอเลข PO Express</span>
                            </div>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-800 whitespace-nowrap">
                          {s?.transportMode === 'SELF_HAUL' ? (
                            <span className="text-slate-600 font-medium">
                              {s.transporter || 'ขนเอง (รถบริษัท)'}
                            </span>
                          ) : (
                            s?.transporter || '-'
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                          {s?.truckPlate || '-'}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900 whitespace-nowrap">
                          <div>{s?.stoneType || d.lines[0]?.description || '-'}</div>
                          {stoneUnit !== 'ตัน' && (
                            <div className="text-[10px] font-normal text-slate-500">
                              หน่วย: {stoneUnit}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {stoneUnit === 'ตัน' ? formatNumber(s?.inBill || 0) : '-'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {stoneUnit === 'ตัน' ? formatNumber(s?.outBill || 0) : '-'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatNumber(s?.netBill || 0)}
                          {stoneUnit !== 'ตัน' && (
                            <span className="ml-1 font-sans text-[10px] font-normal text-slate-500">
                              {stoneUnit}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {showFinancials ? formatCurrency(s?.stoneUnitPrice || 0) : 'สงวนสิทธิ์'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                          {showFinancials ? formatCurrency(s?.stoneTotal || 0) : 'สงวนสิทธิ์'}
                        </td>
                        {/* Zone 2 */}
                        <td className="px-3 py-2 font-mono text-slate-800 whitespace-nowrap">
                          {s?.scaleTicketNo || '-'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {stoneUnit === 'ตัน' ? formatNumber(s?.inScale || 0) : '-'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {stoneUnit === 'ตัน' ? formatNumber(s?.outScale || 0) : '-'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatNumber(s?.netScale || 0)}
                          {stoneUnit !== 'ตัน' && (
                            <span className="ml-1 font-sans text-[10px] font-normal text-slate-500">
                              {stoneUnit}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums border-r border-slate-200 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 ${
                              weightAlert
                                ? 'text-rose-700 font-semibold'
                                : (s?.weightDiff || 0) < 0
                                ? 'text-amber-700 font-medium'
                                : 'text-emerald-700'
                            }`}
                          >
                            {weightAlert && <AlertTriangle className="w-3 h-3 shrink-0" />}
                            <span>
                              {(s?.weightDiff || 0) > 0 ? '+' : ''}
                              {formatNumber(s?.weightDiff || 0)} ({formatNumber(s?.weightDiffPct || 0)}%)
                            </span>
                          </span>
                        </td>
                        {/* Zone 3 */}
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {!showFinancials ? (
                            'สงวนสิทธิ์'
                          ) : s?.transportMode === 'SELF_HAUL' ? (
                            '-'
                          ) : s?.freightWeightBasis === 'INCLUDED_IN_MATERIAL' ? (
                            <span className="font-sans text-emerald-700 font-medium">รวมวัสดุ</span>
                          ) : (
                            <div>
                              <div>{formatCurrency(s?.freightRate || 0)}</div>
                              {s?.freightWeightBasis && (
                                <div className="font-sans text-[10px] text-slate-400">
                                  {formatFreightWeightBasis(s.freightWeightBasis)}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                          {!showFinancials
                            ? 'สงวนสิทธิ์'
                            : s?.transportMode === 'SELF_HAUL'
                            ? '-'
                            : s?.freightWeightBasis === 'INCLUDED_IN_MATERIAL'
                            ? '0.00'
                            : formatCurrency(s?.freightTotal || 0)}
                        </td>
                        {/* Zone 4 */}
                        <td className="px-3 py-2 whitespace-nowrap">
                          {s?.destination === 'PLANT_A' ? (
                            <span className="font-medium text-indigo-800">สะสมสต็อก (ไม่หักช่าง)</span>
                          ) : (
                            <span className="font-medium text-slate-900">{d.contractor || '-'}</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                          {d.kmRange || '-'}
                        </td>
                        <td className="px-3 py-2 text-slate-700 border-r border-slate-200 whitespace-nowrap">
                          {d.job || '-'}
                        </td>
                        {/* Zone 5: Material Vendor Billing (Orange) */}
                        {(() => {
                          const materialBillDoc = d.billingDocNo
                            ? billingDocByNo.get(d.billingDocNo)
                            : undefined;
                          const isMaterialOverdue = Boolean(
                            materialBillDoc &&
                              !d.paidDate &&
                              materialBillDoc.dueDate &&
                              materialBillDoc.dueDate < todayIso
                          );
                          return (
                            <>
                              <td
                                className={`px-3 py-2 font-mono whitespace-nowrap ${
                                  checked ? '' : 'bg-orange-50/25 group-hover:bg-orange-50/45'
                                }`}
                              >
                                {!showFinancials ? (
                                  <span className="text-slate-400">-</span>
                                ) : d.billingDocNo || d.vendorInvoiceNo ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <span className="font-semibold text-slate-900">
                                      {d.vendorInvoiceNo || '-'}
                                    </span>
                                    {d.billingDocNo && (
                                      <DocRefBadge
                                        kind="billing"
                                        docNo={d.billingDocNo}
                                        className="text-[10px] text-orange-700 font-semibold"
                                      />
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-400">รอวางบิลหิน</span>
                                )}
                              </td>
                              <td
                                className={`px-3 py-2 font-mono whitespace-nowrap text-slate-700 ${
                                  checked ? '' : 'bg-orange-50/25 group-hover:bg-orange-50/45'
                                }`}
                              >
                                {!showFinancials || !materialBillDoc?.receivedDate ? (
                                  <span className="text-slate-400">-</span>
                                ) : (
                                  formatThaiDate(materialBillDoc.receivedDate)
                                )}
                              </td>
                              <td
                                className={`px-3 py-2 font-mono border-r border-slate-200 whitespace-nowrap ${
                                  checked ? '' : 'bg-orange-50/25 group-hover:bg-orange-50/45'
                                } ${
                                  isMaterialOverdue
                                    ? 'text-rose-700 font-semibold'
                                    : 'text-slate-700'
                                }`}
                                title={isMaterialOverdue ? 'เกินกำหนดจ่ายแล้ว' : undefined}
                              >
                                {!showFinancials || !materialBillDoc?.dueDate ? (
                                  <span className="text-slate-400">-</span>
                                ) : (
                                  formatThaiDate(materialBillDoc.dueDate)
                                )}
                              </td>
                            </>
                          );
                        })()}
                        {/* Zone 6: Material Payment RR (Emerald) */}
                        {(() => {
                          const linkedMatBill = d.billingDocNo
                            ? billingDocByNo.get(d.billingDocNo)
                            : undefined;
                          const effectiveRr = d.rrNo || linkedMatBill?.rrNo || '';
                          const effectivePaidDate =
                            d.paidDate ||
                            (linkedMatBill?.status === 'จ่ายแล้ว' ? linkedMatBill.paidDate : '');
                          return (
                            <>
                              <td
                                className={`px-3 py-2 font-mono whitespace-nowrap ${
                                  checked ? '' : 'bg-emerald-50/25 group-hover:bg-emerald-50/45'
                                }`}
                              >
                                {!showFinancials ? (
                                  <span className="text-slate-400">-</span>
                                ) : effectiveRr ? (
                                  <DocRefBadge
                                    kind="payment"
                                    docNo={effectiveRr}
                                    docId={linkedMatBill?.id}
                                    className="text-emerald-700 font-semibold"
                                  />
                                ) : d.billingDocNo ? (
                                  <span className="text-slate-400">รอลง RR</span>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                              <td
                                className={`px-3 py-2 font-mono border-r border-slate-200 whitespace-nowrap text-slate-700 ${
                                  checked ? '' : 'bg-emerald-50/25 group-hover:bg-emerald-50/45'
                                }`}
                              >
                                {!showFinancials ? (
                                  <span className="text-slate-400">-</span>
                                ) : effectivePaidDate ? (
                                  formatThaiDate(effectivePaidDate)
                                ) : effectiveRr || d.billingDocNo ? (
                                  <span className="text-slate-400">รอจ่าย</span>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                            </>
                          );
                        })()}
                        {/* Zone 7: Freight Billing & Payment (Cyan) */}
                        {(() => {
                          const freightBillDoc = s?.freightBillingDocNo
                            ? billingDocByNo.get(s.freightBillingDocNo)
                            : undefined;
                          const isFreightExcluded =
                            s?.transportMode === 'SELF_HAUL' ||
                            s?.freightWeightBasis === 'INCLUDED_IN_MATERIAL';
                          const isFreightOverdue = Boolean(
                            freightBillDoc &&
                              !s?.freightPaidDate &&
                              freightBillDoc.dueDate &&
                              freightBillDoc.dueDate < todayIso
                          );
                          return (
                            <>
                              <td
                                className={`px-3 py-2 whitespace-nowrap ${
                                  checked ? '' : 'bg-cyan-50/25 group-hover:bg-cyan-50/45'
                                }`}
                              >
                                {!showFinancials ? (
                                  <span className="text-slate-400">-</span>
                                ) : s?.transportMode === 'SELF_HAUL' ? (
                                  <span className="text-slate-400">ขนเอง</span>
                                ) : s?.freightWeightBasis === 'INCLUDED_IN_MATERIAL' ? (
                                  <span className="font-sans text-emerald-700">รวมในวัสดุ</span>
                                ) : s?.freightBillingDocNo ? (
                                  <div>
                                    <div className="inline-flex items-center gap-1.5">
                                      <DocRefBadge
                                        kind="billing"
                                        docNo={s.freightBillingDocNo}
                                        className="font-mono text-cyan-700 font-semibold"
                                      />
                                      {s.freightBillingPeriod && (
                                        <span className="font-medium text-cyan-950">
                                          · {s.freightBillingPeriod}
                                        </span>
                                      )}
                                    </div>
                                    {s.freightInvoiceNo && (
                                      <div className="text-[10px] font-mono text-slate-500">
                                        บิล: {s.freightInvoiceNo}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-400">รอวางบิลบรรทุก</span>
                                )}
                              </td>
                              <td
                                className={`px-3 py-2 font-mono whitespace-nowrap text-slate-700 ${
                                  checked ? '' : 'bg-cyan-50/25 group-hover:bg-cyan-50/45'
                                }`}
                              >
                                {!showFinancials ||
                                isFreightExcluded ||
                                !freightBillDoc?.receivedDate ? (
                                  <span className="text-slate-400">-</span>
                                ) : (
                                  formatThaiDate(freightBillDoc.receivedDate)
                                )}
                              </td>
                              <td
                                className={`px-3 py-2 font-mono whitespace-nowrap ${
                                  checked ? '' : 'bg-cyan-50/25 group-hover:bg-cyan-50/45'
                                } ${
                                  isFreightOverdue
                                    ? 'text-rose-700 font-semibold'
                                    : 'text-slate-700'
                                }`}
                                title={isFreightOverdue ? 'เกินกำหนดจ่ายแล้ว' : undefined}
                              >
                                {!showFinancials ||
                                isFreightExcluded ||
                                !freightBillDoc?.dueDate ? (
                                  <span className="text-slate-400">-</span>
                                ) : (
                                  formatThaiDate(freightBillDoc.dueDate)
                                )}
                              </td>
                              <td
                                className={`px-3 py-2 font-mono border-r border-slate-200 whitespace-nowrap text-slate-700 ${
                                  checked ? '' : 'bg-cyan-50/25 group-hover:bg-cyan-50/45'
                                }`}
                              >
                                {(() => {
                                  const effectiveFreightRr =
                                    s?.freightRrNo || freightBillDoc?.rrNo || '';
                                  const effectiveFreightPaid =
                                    s?.freightPaidDate ||
                                    (freightBillDoc?.status === 'จ่ายแล้ว'
                                      ? freightBillDoc.paidDate
                                      : '');
                                  if (!showFinancials) {
                                    return <span className="text-slate-400">-</span>;
                                  }
                                  if (effectiveFreightPaid) {
                                    return (
                                      <div className="inline-flex items-center gap-1.5">
                                        <span>{formatThaiDate(effectiveFreightPaid)}</span>
                                        {effectiveFreightRr && (
                                          <DocRefBadge
                                            kind="payment"
                                            docNo={effectiveFreightRr}
                                            docId={freightBillDoc?.id}
                                            className="text-[10px] text-emerald-700 font-semibold"
                                          />
                                        )}
                                      </div>
                                    );
                                  }
                                  if (effectiveFreightRr) {
                                    return (
                                      <div className="inline-flex items-center gap-1.5">
                                        <span className="text-slate-500">รอจ่าย</span>
                                        <DocRefBadge
                                          kind="payment"
                                          docNo={effectiveFreightRr}
                                          docId={freightBillDoc?.id}
                                          className="text-[10px] text-indigo-700 font-semibold"
                                        />
                                      </div>
                                    );
                                  }
                                  if (s?.freightBillingDocNo) {
                                    return <span className="text-slate-400">รอลง RR</span>;
                                  }
                                  return <span className="text-slate-400">-</span>;
                                })()}
                              </td>
                            </>
                          );
                        })()}
                        {/* Zone 8: Contractor Deduction (Violet) */}
                        <td
                          className={`px-3 py-2 whitespace-nowrap ${
                            checked ? '' : 'bg-violet-50/25 group-hover:bg-violet-50/45'
                          }`}
                        >
                          {s?.destination === 'PLANT_A' ? (
                            <span className="text-slate-400">เข้าสต็อก</span>
                          ) : d.deductDocNo ? (
                            (() => {
                              const dv = getDoDeductVariance(d);
                              return (
                                <div>
                                  <div className="inline-flex items-center gap-1.5">
                                    <DocRefBadge
                                      kind="deduct"
                                      docNo={d.deductDocNo}
                                      className="font-mono text-violet-700 font-semibold"
                                    />
                                    {d.deductPeriod && (
                                      <span className="text-slate-700">· {d.deductPeriod}</span>
                                    )}
                                  </div>
                                  {showFinancials && dv.hasVariance && (
                                    <div
                                      className={`text-[10px] font-semibold ${
                                        dv.status === 'SHORT' ? 'text-rose-700' : 'text-amber-700'
                                      }`}
                                      title={`หักแล้ว ${formatCurrency(dv.deductedTotal)} | ราคาใหม่ควรเป็น ${formatCurrency(dv.expectedTotal)}`}
                                    >
                                      {dv.status === 'SHORT'
                                        ? `หักขาด +${formatCurrency(dv.diffAmount)} (หักเพิ่ม)`
                                        : `หักเกิน -${formatCurrency(Math.abs(dv.diffAmount))} (ทำคืน)`}
                                    </div>
                                  )}
                                </div>
                              );
                            })()
                          ) : (
                            <span className="text-slate-400">รอหักงวด</span>
                          )}
                        </td>
                        <td
                          className={`px-3 py-2 font-mono border-r border-slate-200 whitespace-nowrap text-slate-700 ${
                            checked ? '' : 'bg-violet-50/25 group-hover:bg-violet-50/45'
                          }`}
                        >
                          {s?.destination === 'PLANT_A' || !d.deductDate ? (
                            <span className="text-slate-400">-</span>
                          ) : (
                            formatThaiDate(d.deductDate)
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-600 max-w-[200px] truncate">
                          {d.notes || '-'}
                        </td>
                        <td
                          className={`sticky right-0 z-10 border-l border-slate-300 shadow-[-3px_0_6px_-3px_rgba(15,23,42,0.12)] px-3 py-2 text-center whitespace-nowrap w-24 min-w-[96px] ${
                            checked ? 'bg-blue-50' : 'bg-white group-hover:bg-slate-50'
                          }`}
                        >
                          <div className="inline-flex items-center gap-1">
                            {!isReadOnly &&
                              role !== 'site' &&
                              getDoVerificationStatus(d) !== 'VERIFIED' &&
                              onVerifyDo && (
                                <button
                                  type="button"
                                  onClick={() => onVerifyDo(d.id)}
                                  title="ยืนยันตรวจสอบ DO จากหน้างาน"
                                  className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            {!isReadOnly &&
                              role !== 'site' &&
                              getDoVerificationStatus(d) === 'PENDING_OFFICE_CHECK' &&
                              onRequestDoRevision && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRevisionTargetDo(d);
                                    setRevisionReasonText(d.revisionNote || '');
                                  }}
                                  title="ส่งกลับหน้างานแก้ไข"
                                  className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              )}
                            {(d.attachmentDataUrl || !isReadOnly) && (
                              <button
                                type="button"
                                onClick={() => onPreviewImage(d)}
                                title={
                                  d.attachmentDataUrl
                                    ? 'ดู / เปลี่ยนตั๋วชั่งและใบส่งของ'
                                    : 'แนบตั๋วชั่ง / ใบส่งของย้อนหลัง'
                                }
                                className={`p-1 rounded ${
                                  d.attachmentDataUrl
                                    ? 'text-blue-700 hover:bg-blue-100'
                                    : 'text-slate-400 hover:text-blue-700 hover:bg-blue-50'
                                }`}
                              >
                                {d.attachmentDataUrl ? (
                                  <FileImage className="w-3.5 h-3.5" />
                                ) : (
                                  <Paperclip className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                            {!isReadOnly &&
                              onEditDo &&
                              isDoEditable(d, billingDocs, role) && (
                                <button
                                  type="button"
                                  onClick={() => onEditDo(d)}
                                  title={
                                    role === 'site'
                                      ? 'แก้ไขรายการก่อน Office ตรวจ'
                                      : 'แก้ไขบิล / เติมราคา'
                                  }
                                  className="p-1 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                            {!isReadOnly && isDoDeletable(d) && role === 'admin' && (
                              <button
                                type="button"
                                onClick={() => onDeleteDo(d.id)}
                                title="ลบรายการ"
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
            )}
          </div>
        )}
      </div>

      {/* ==================== MODAL 1: MaterialIssueModal ==================== */}
      {issueTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  บันทึกการเบิกจ่ายวัสดุ (MaterialIssueModal)
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  แบ่งเบิกวัสดุจากบิลสโตร์กลาง / MULTI ให้ผู้รับเหมาเพื่อรอตัดหักค่างวดตามงวดงาน
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIssueTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveIssue} className="p-5 space-y-3.5 text-xs">
              {issueError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg">
                  {issueError}
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">เลขที่ DO ต้นทาง</label>
                <select
                  value={issueDoId}
                  onChange={(e) => {
                    const nextDo = generalStoreDos.find((d) => d.id === e.target.value);
                    setIssueDoId(e.target.value);
                    setIssueLineId(nextDo?.lines[0]?.id || '');
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {generalStoreDos.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.receiptNo} · {d.supplier}
                    </option>
                  ))}
                </select>
              </div>
              {selectedIssueDo && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">รายการสินค้าในบิล</label>
                  <select
                    value={issueLineId}
                    onChange={(e) => setIssueLineId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {selectedIssueDo.lines.map((l) => {
                      const rem = getLineRemainingQty(selectedIssueDo.id, l);
                      return (
                        <option key={l.id} value={l.id}>
                          {l.description} (คงเหลือเบิกได้ {formatNumber(rem)} {l.unit})
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">วันที่เบิกจ่าย</label>
                  <input
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    จำนวนที่เบิก ({selectedIssueLine?.unit || 'หน่วย'}) *
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={issueQty}
                    onChange={(e) => setIssueQty(e.target.value)}
                    placeholder={
                      selectedIssueDo && selectedIssueLine
                        ? `สูงสุด ${formatNumber(
                            getLineRemainingQty(selectedIssueDo.id, selectedIssueLine)
                          )}`
                        : '0'
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-right"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    ผู้รับเหมา / ผู้เบิก *
                  </label>
                  <PartnerSelectControl
                    required
                    value={issueContractor}
                    onChange={setIssueContractor}
                    partners={partners}
                    partnerRole="CONTRACTOR"
                    role={role}
                    onQuickAddPartner={onQuickAddPartner}
                    placeholder="เลือกผู้รับเหมาจากทะเบียน"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ช่วง กม. / โซนงาน</label>
                  <input
                    type="text"
                    value={issueKm}
                    onChange={(e) => setIssueKm(e.target.value)}
                    placeholder="เช่น กม.14+200"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">งานที่ใช้</label>
                  <input
                    type="text"
                    value={issueJob}
                    onChange={(e) => setIssueJob(e.target.value)}
                    placeholder="เช่น ผูกเหล็กตอม่อสะพาน"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIssueTarget(null)}
                  className="px-4 py-2 text-slate-700 border border-slate-300 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>ยืนยันการเบิกจ่าย</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL 2: SiteYardBalanceModal ==================== */}
      {showYardModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  ยอดคงเหลือสโตร์กลางไซต์งาน (SiteYardBalanceModal)
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  สรุปยอดรับเข้ากองกลาง/แบ่งจ่าย เทียบกับยอดเบิกให้ผู้รับเหมาทั้งหมดในโครงการ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowYardModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-5 space-y-4">
              {siteYardBalances.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  ยังไม่มีรายการวัสดุที่รับเข้าคลังสโตร์กลาง (CENTRAL_STORE / MULTI)
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-3 py-2 font-semibold">รายการวัสดุ</th>
                      <th className="px-3 py-2 font-semibold text-center">หน่วย</th>
                      <th className="px-3 py-2 font-semibold text-right">รับเข้าสโตร์</th>
                      <th className="px-3 py-2 font-semibold text-right">จ่ายให้ช่างแล้ว</th>
                      <th className="px-3 py-2 font-semibold text-right">คงเหลือในสโตร์</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {siteYardBalances.map((row) => (
                      <tr key={row.key}>
                        <td className="px-3 py-2 font-medium text-slate-900">{row.itemDescription}</td>
                        <td className="px-3 py-2 text-center text-slate-600">{row.unit}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatNumber(row.receivedQty)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-blue-700">
                          {formatNumber(row.issuedQty)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-emerald-700">
                          {formatNumber(row.remainingQty)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {materialIssues.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <div className="text-xs font-semibold text-slate-800">
                    ประวัติการเบิกจ่ายให้ผู้รับเหมาล่าสุด ({materialIssues.length} รายการ)
                  </div>
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="px-3 py-2">วันที่เบิก</th>
                          <th className="px-3 py-2">วัสดุ</th>
                          <th className="px-3 py-2">ผู้รับเหมา / กม.</th>
                          <th className="px-3 py-2 text-right">จำนวน</th>
                          <th className="px-3 py-2">สถานะหักงวด</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {materialIssues.map((iss) => (
                          <tr key={iss.id}>
                            <td className="px-3 py-1.5 font-mono text-slate-600">
                              {formatThaiDate(iss.issueDate)}
                            </td>
                            <td className="px-3 py-1.5 font-medium text-slate-900">
                              {iss.itemDescription}
                            </td>
                            <td className="px-3 py-1.5 text-slate-700">
                              {iss.contractor} {iss.kmRange ? `· ${iss.kmRange}` : ''}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono tabular-nums font-semibold">
                              {formatNumber(iss.issuedQty)} {iss.unit}
                            </td>
                            <td className="px-3 py-1.5 font-mono">
                              {iss.deductDocNo ? (
                                <DocRefBadge
                                  kind="deduct"
                                  docNo={iss.deductDocNo}
                                  className="text-blue-700"
                                />
                              ) : (
                                <span className="text-slate-400">รอหักงวด</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 3: PlantStockModal ==================== */}
      {showPlantModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  สรุปสต็อกหิน-ทรายตามจุดลง (สะสมสต็อกไม่หักช่าง)
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  รวมยอดปริมาณตามบิลและรับจริง แยกตาม ช่วง กม. / จุดลง, ประเภทหิน-ทราย และหน่วย
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPlantModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-x-auto">
              {plantStoneStock.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  ยังไม่มีรายการหิน-ทรายที่ส่งเข้าสะสมสต็อก
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-3 py-2 font-semibold">จุดลง / ช่วง กม.</th>
                      <th className="px-3 py-2 font-semibold">ประเภทหิน / ทราย</th>
                      <th className="px-3 py-2 font-semibold text-center">หน่วย</th>
                      <th className="px-3 py-2 font-semibold text-center">จำนวนเที่ยว</th>
                      <th className="px-3 py-2 font-semibold text-right">ปริมาณตามบิล</th>
                      <th className="px-3 py-2 font-semibold text-right">ปริมาณรับจริง</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {plantStoneStock.map((item) => (
                      <tr key={item.key}>
                        <td className="px-3 py-2 font-medium text-indigo-800">{item.dropLocation}</td>
                        <td className="px-3 py-2 font-medium text-slate-900">{item.stoneType}</td>
                        <td className="px-3 py-2 text-center text-slate-600">{item.unit}</td>
                        <td className="px-3 py-2 text-center font-mono tabular-nums">{item.ticketCount}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatNumber(item.totalNetBill)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-indigo-800">
                          {formatNumber(item.totalNetScale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
      {revisionTargetDo && onRequestDoRevision && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setRevisionTargetDo(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-3 shadow-xl text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                ส่งกลับหน้างานแก้ไข DO ({revisionTargetDo.receiptNo})
              </h3>
              <button
                type="button"
                onClick={() => setRevisionTargetDo(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-600">
              ระบุจุดที่ต้องให้หน้างานแก้ไข (เช่น เลขที่บิล, จำนวน, ผู้รับเหมา หรือแนบภาพตั๋วชั่งไม่ชัด)
            </p>
            <textarea
              rows={3}
              value={revisionReasonText}
              onChange={(e) => setRevisionReasonText(e.target.value)}
              placeholder="ระบุเหตุผลที่ส่งกลับแก้ไข..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRevisionTargetDo(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => {
                  const reason = revisionReasonText.trim();
                  if (!reason) return;
                  onRequestDoRevision(revisionTargetDo.id, reason);
                  setRevisionTargetDo(null);
                  setRevisionReasonText('');
                }}
                disabled={!revisionReasonText.trim()}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-40"
              >
                ยืนยันส่งกลับแก้ไข
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
