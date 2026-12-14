import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Layers,
  Minus,
  RotateCcw,
  Search,
  ShieldCheck,
  Table2,
  X,
} from 'lucide-react';
import {
  BillingAuditDoc,
  ContractorDeductionDoc,
  DeliveryOrder,
  MaterialIssueRecord,
  MaterialTrack,
  MatrixCheckRecord,
  PoLifecycleStatus,
  PoMatrixAuditState,
  PurchaseOrder,
  UserRole,
} from '../types/procurement';
import {
  computePoControlMatrix,
  computePoStats,
  formatCurrency,
  formatNumber,
  formatThaiDate,
  round2,
} from '../utils/formatters';
import { DocRefBadge } from '../contexts/DocAttachmentContext';

interface PoMatrixAuditModuleProps {
  role: UserRole;
  isReadOnly?: boolean;
  purchaseOrders: PurchaseOrder[];
  deliveryOrders: DeliveryOrder[];
  billingDocs: BillingAuditDoc[];
  materialIssues: MaterialIssueRecord[];
  deductionDocs: ContractorDeductionDoc[];
  selectedPoId: string;
  onSelectPoId: (poId: string) => void;
  onSetPoStatus?: (
    id: string,
    poStatus: PoLifecycleStatus,
    closedReason?: string
  ) => void;
  onUpdatePoMatrixAudit?: (
    poId: string,
    updater: (prev?: PoMatrixAuditState) => PoMatrixAuditState
  ) => void;
}

type MatrixAuditFilter =
  | 'ALL'
  | 'UNVERIFIED'
  | 'VERIFIED'
  | 'ISSUE'
  | 'OPEN_PENDING'
  | 'UNBILLED'
  | 'CLOSED';

type ComputedMatrix = ReturnType<typeof computePoControlMatrix>;
type ComputedPoStats = ReturnType<typeof computePoStats>;
type ComputedLineRow = ComputedMatrix['lineRows'][number];
type ComputedRound = ComputedMatrix['rounds'][number];
type ComputedRoundCell = ComputedLineRow['cellsByRound'][number];

interface EnrichedPoEntry {
  po: PurchaseOrder;
  stats: ComputedPoStats;
  matrix: ComputedMatrix;
}

const formatMatrixPrice = (val: number): string => {
  if (!Number.isFinite(val) || val <= 0) return '-';
  const rounded2 = round2(val);
  const hasMoreDecimals = Math.abs(val - rounded2) > 0.00005;
  return val.toLocaleString('th-TH', {
    minimumFractionDigits: hasMoreDecimals ? 4 : 2,
    maximumFractionDigits: 4,
  });
};

const getRoundLineFingerprint = (rd: ComputedRound, cell: ComputedRoundCell): string =>
  `${cell.qty}|${cell.amountExclVat}|${rd.doItem.receiptNo}|${rd.doItem.billingDocNo || ''}|${
    rd.effectiveRrNo || ''
  }`;

const getPoWholeFingerprint = (matrix: ComputedMatrix): string =>
  `${matrix.orderedGrandTotal}|${matrix.receivedGrandTotal}|${matrix.rounds
    .map(
      (r) =>
        `${r.doItem.id}:${r.doItem.receiptNo}:${r.doItem.billingDocNo || ''}:${
          r.effectiveRrNo || ''
        }:${r.doTotalInclVat}`
    )
    .join(',')}|${matrix.totalDeductedInclVat}`;

const getCheckStatus = (
  record: MatrixCheckRecord | undefined,
  currentFingerprint: string
): 'UNCHECKED' | 'VERIFIED' | 'STALE' => {
  if (!record?.checked) return 'UNCHECKED';
  if (record.fingerprint !== currentFingerprint) return 'STALE';
  return 'VERIFIED';
};

const getPoVerificationSummary = (po: PurchaseOrder, matrix: ComputedMatrix) => {
  const poFp = getPoWholeFingerprint(matrix);
  const poVer = po.matrixAudit?.poVerified;
  const isPoChecked = Boolean(poVer?.checked);
  const isPoStale = isPoChecked && poVer?.fingerprint !== poFp;
  const isPoVerifiedFresh = isPoChecked && !isPoStale;

  let roundCellsTotal = 0;
  let roundCellsChecked = 0;
  let roundCellsStale = 0;
  matrix.rounds.forEach((rd, rIdx) => {
    matrix.lineRows.forEach((r) => {
      roundCellsTotal += 1;
      const cell = r.cellsByRound[rIdx];
      const key = `${rd.doItem.id}__${r.poLine.id}`;
      const st = getCheckStatus(
        po.matrixAudit?.roundLines?.[key],
        cell ? getRoundLineFingerprint(rd, cell) : 'EMPTY'
      );
      if (st === 'VERIFIED') roundCellsChecked += 1;
      else if (st === 'STALE') roundCellsStale += 1;
    });
  });

  return {
    poFp,
    poVer,
    isPoChecked,
    isPoStale,
    isPoVerifiedFresh,
    roundCellsChecked,
    roundCellsTotal,
    roundCellsStale,
    hasAnyStale: isPoStale || roundCellsStale > 0,
  };
};

interface MatrixCheckButtonProps {
  status: 'UNCHECKED' | 'VERIFIED' | 'STALE';
  disabled?: boolean;
  title?: string;
  onClick?: () => void;
}

const MatrixCheckButton: React.FC<MatrixCheckButtonProps> = ({
  status,
  disabled = false,
  title,
  onClick,
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    title={title}
    className={`w-5 h-5 rounded inline-flex items-center justify-center border transition-colors ${
      status === 'VERIFIED'
        ? 'bg-emerald-600 border-emerald-700 text-white'
        : status === 'STALE'
        ? 'bg-amber-500 border-amber-700 text-white'
        : 'bg-white border-emerald-500/70 text-transparent hover:border-emerald-700'
    } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
  >
    {status === 'STALE' ? (
      <AlertTriangle className="w-3 h-3 stroke-[2.5]" />
    ) : (
      <Check className="w-3.5 h-3.5 stroke-[2.75]" />
    )}
  </button>
);

const buildPoMatrixCsvRows = (
  entry: EnrichedPoEntry,
  includeHeaderBanner = false
): (string | number)[][] => {
  const { po, matrix } = entry;
  const { rounds, lineRows, unmatchedDoLines, totalDeductedInclVat } = matrix;
  const verSummary = getPoVerificationSummary(po, matrix);

  const headers: (string | number)[] = [
    'ว/ด/ป PO',
    'เลขที่ PO',
    'ร้านค้า/ซัพพลายเออร์',
    'รายการสินค้า',
    'จำนวนที่สั่ง',
    'หน่วย',
    'ราคา',
    'รวมเงิน PO',
  ];
  rounds.forEach((r) => {
    headers.push(
      `รับครั้งที่ ${r.roundNo} (ใบส่งของ ${formatThaiDate(r.doItem.deliveryDate)})`,
      `ใบวางบิล VR (${r.doItem.billingDocNo || 'รอวางบิล'})`,
      `ใบสำคัญจ่าย RR (${r.effectiveRrNo || 'รอจ่ายเงิน'})`,
      `จำนวน (รอบ ${r.roundNo})`,
      `รวมเป็นเงิน (รอบ ${r.roundNo})`,
      `ตรวจเช็ครอบ ${r.roundNo}`
    );
  });
  headers.push('รวมรับ', 'คงเหลือรับ', 'หักผู้รับเหมา (DED)', 'คงเหลือ (ยังไม่หัก)');

  const rows: (string | number)[][] = [];
  if (includeHeaderBanner) {
    const signStatus = verSummary.isPoVerifiedFresh
      ? `ยืนยันแล้ว โดย ${verSummary.poVer?.verifiedBy} (${formatThaiDate(
          verSummary.poVer?.verifiedAt?.slice(0, 10)
        )})`
      : verSummary.isPoStale
      ? 'ข้อมูลเปลี่ยนหลังยืนยัน - ต้องตรวจซ้ำ'
      : 'รอตรวจยืนยัน';
    rows.push([
      `=== PO: ${po.orderNo} | ${po.supplier} | วันที่ ${formatThaiDate(
        po.orderDate
      )} | สถานะตรวจคุม: ${signStatus} ===`,
    ]);
  }
  rows.push(headers);

  lineRows.forEach((r) => {
    const row: (string | number)[] = [
      formatThaiDate(po.orderDate),
      po.orderNo,
      po.supplier,
      r.poLine.description,
      r.orderedQty,
      r.poLine.unit,
      r.orderedUnitPrice || '',
      r.orderedAmountExclVat || '',
    ];
    r.cellsByRound.forEach((c, idx) => {
      const roundObj = rounds[idx];
      const rdKey = roundObj ? `${roundObj.doItem.id}__${r.poLine.id}` : '';
      const rdSt = roundObj
        ? getCheckStatus(
            po.matrixAudit?.roundLines?.[rdKey],
            getRoundLineFingerprint(roundObj, c)
          )
        : 'UNCHECKED';
      const rdLabel =
        rdSt === 'VERIFIED' ? 'ตรวจแล้ว' : rdSt === 'STALE' ? 'ข้อมูลเปลี่ยน' : 'ยังไม่ตรวจ';
      row.push(
        c.qty > 0 ? roundObj?.doItem.receiptNo || '-' : '',
        roundObj?.doItem.billingDocNo || '-',
        c.qty > 0 ? roundObj?.effectiveRrNo || '-' : '',
        c.qty || 0,
        c.amountExclVat || 0,
        rdLabel
      );
    });
    row.push(
      r.totalReceivedQty,
      r.remainingToReceiveQty,
      round2(r.deductedQty + r.pendingDeductQty),
      r.remainingUnallocatedQty
    );
    rows.push(row);
  });

  if (unmatchedDoLines.length > 0) {
    unmatchedDoLines.forEach((u) => {
      const row: (string | number)[] = [
        formatThaiDate(u.deliveryDate),
        po.orderNo,
        po.supplier,
        `[นอก PO - ${u.receiptNo}] ${u.line.description}`,
        0,
        u.line.unit,
        u.line.unitPriceExclVat,
        0,
      ];
      rounds.forEach((rd) => {
        if (rd.roundNo === u.roundNo) {
          row.push(
            u.receiptNo,
            rd.doItem.billingDocNo || '-',
            rd.effectiveRrNo || '-',
            u.line.quantity,
            u.amountExclVat,
            'ตรวจนอก PO'
          );
        } else {
          row.push('', '-', '', 0, 0, '-');
        }
      });
      row.push(u.line.quantity, -u.line.quantity, 0, u.line.quantity);
      rows.push(row);
    });
  }

  const grandRow: (string | number)[] = [
    '',
    po.orderNo,
    '',
    'รวมเงินทั้งสิ้น',
    '',
    '',
    '',
    matrix.hasAnyPoPrice ? matrix.orderedGrandTotal : 0,
  ];
  rounds.forEach((rd) => {
    grandRow.push('', '', '', '', rd.doTotalInclVat, '');
  });
  grandRow.push(
    matrix.totalReceivedQty,
    matrix.totalRemainingToReceiveQty,
    totalDeductedInclVat,
    matrix.totalRemainingUnallocatedQty
  );
  rows.push(grandRow);

  return rows;
};

const downloadCsvRows = (rows: (string | number)[][], filename: string) => {
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

interface PoMatrixTbodyBlockProps {
  entry: EnrichedPoEntry;
  maxRounds: number;
  actorLabel: string;
  canEdit: boolean;
  isCollapsed: boolean;
  isLastBlock: boolean;
  onToggleCollapse: () => void;
  onSetPoStatus?: (
    id: string,
    poStatus: PoLifecycleStatus,
    closedReason?: string
  ) => void;
  onUpdatePoMatrixAudit?: (
    poId: string,
    updater: (prev?: PoMatrixAuditState) => PoMatrixAuditState
  ) => void;
}

const PoMatrixTbodyBlock: React.FC<PoMatrixTbodyBlockProps> = ({
  entry,
  maxRounds,
  actorLabel,
  canEdit,
  isCollapsed,
  isLastBlock,
  onToggleCollapse,
  onSetPoStatus,
  onUpdatePoMatrixAudit,
}) => {
  const { po, stats, matrix } = entry;
  const [showClosePoForm, setShowClosePoForm] = useState(false);
  const [closePoReasonInput, setClosePoReasonInput] = useState(po.closedReason || '');
  const [showVerifyBar, setShowVerifyBar] = useState(false);
  const [verifyNoteInput, setVerifyNoteInput] = useState(
    po.matrixAudit?.poVerified?.note || ''
  );
  const [alsoCheckAllRows, setAlsoCheckAllRows] = useState(true);

  useEffect(() => {
    setShowClosePoForm(false);
    setClosePoReasonInput(po.closedReason || '');
    setShowVerifyBar(false);
    setVerifyNoteInput(po.matrixAudit?.poVerified?.note || '');
  }, [po.id, po.closedReason, po.matrixAudit?.poVerified?.note]);

  const verSummary = getPoVerificationSummary(po, matrix);
  const totalCols = 7 + maxRounds * 5 + 4;
  const hasIssue = stats.status === 'เกิน' || stats.hasLineMismatch || stats.hasPriceVariance;
  const needsVarianceNote =
    matrix.hasLineMismatch || matrix.hasPriceVariance || matrix.unmatchedDoLines.length > 0;
  const canCloseShort =
    po.poStatus !== 'CLOSED_SHORT' &&
    po.poStatus !== 'CANCELLED' &&
    (stats.status === 'ขาด' || stats.status === 'รอรับเข้า');

  const handleToggleRoundLine = (
    rd: ComputedRound,
    row: ComputedLineRow,
    cell: ComputedRoundCell
  ) => {
    if (!canEdit || !onUpdatePoMatrixAudit) return;
    const key = `${rd.doItem.id}__${row.poLine.id}`;
    const fp = getRoundLineFingerprint(rd, cell);
    const cur = getCheckStatus(po.matrixAudit?.roundLines?.[key], fp);
    const nextChecked = cur !== 'VERIFIED';
    const nowIso = new Date().toISOString();
    onUpdatePoMatrixAudit(po.id, (prev) => ({
      ...prev,
      roundLines: {
        ...(prev?.roundLines || {}),
        [key]: {
          checked: nextChecked,
          checkedBy: actorLabel,
          checkedAt: nowIso,
          fingerprint: fp,
        },
      },
    }));
  };

  const handleToggleAllRoundLines = (rd: ComputedRound, rIdx: number) => {
    if (!canEdit || !onUpdatePoMatrixAudit || matrix.lineRows.length === 0) return;
    const allChecked = matrix.lineRows.every((r) => {
      const cell = r.cellsByRound[rIdx];
      if (!cell) return false;
      const key = `${rd.doItem.id}__${r.poLine.id}`;
      return (
        getCheckStatus(po.matrixAudit?.roundLines?.[key], getRoundLineFingerprint(rd, cell)) ===
        'VERIFIED'
      );
    });
    const targetState = !allChecked;
    const nowIso = new Date().toISOString();
    onUpdatePoMatrixAudit(po.id, (prev) => {
      const nextRoundLines = { ...(prev?.roundLines || {}) };
      matrix.lineRows.forEach((r) => {
        const cell = r.cellsByRound[rIdx];
        if (!cell) return;
        const key = `${rd.doItem.id}__${r.poLine.id}`;
        nextRoundLines[key] = {
          checked: targetState,
          checkedBy: actorLabel,
          checkedAt: nowIso,
          fingerprint: getRoundLineFingerprint(rd, cell),
        };
      });
      return { ...prev, roundLines: nextRoundLines };
    });
  };

  const handleConfirmPoSignoff = () => {
    if (!canEdit || !onUpdatePoMatrixAudit) return;
    if (needsVarianceNote && !verifyNoteInput.trim()) return;
    const nowIso = new Date().toISOString();
    onUpdatePoMatrixAudit(po.id, (prev) => {
      const nextRoundLines = { ...(prev?.roundLines || {}) };
      if (alsoCheckAllRows) {
        matrix.lineRows.forEach((r) => {
          matrix.rounds.forEach((rd, rIdx) => {
            const cell = r.cellsByRound[rIdx];
            if (!cell) return;
            const key = `${rd.doItem.id}__${r.poLine.id}`;
            nextRoundLines[key] = {
              checked: true,
              checkedBy: actorLabel,
              checkedAt: nowIso,
              fingerprint: getRoundLineFingerprint(rd, cell),
            };
          });
        });
      }
      return {
        ...prev,
        roundLines: nextRoundLines,
        poVerified: {
          checked: true,
          verifiedBy: actorLabel,
          verifiedAt: nowIso,
          note: verifyNoteInput.trim(),
          fingerprint: verSummary.poFp,
        },
      };
    });
    setShowVerifyBar(false);
  };

  const handleRevokePoSignoff = () => {
    if (!canEdit || !onUpdatePoMatrixAudit) return;
    onUpdatePoMatrixAudit(po.id, (prev) => ({
      ...prev,
      poVerified: undefined,
    }));
  };

  const roundSlots = Array.from({ length: maxRounds }, (_, i) => i);

  return (
    <tbody id={`po-matrix-card-${po.id}`} className="bg-white">
      {/* Calm Light PO Section Bar */}
      <tr className="bg-slate-100 text-slate-900 border-t border-b border-slate-300">
        <td colSpan={totalCols} className="p-0">
          <div className="sticky left-0 max-w-[calc(100vw-2rem)] lg:max-w-[calc(100vw-18rem)] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0 text-xs">
              <button
                type="button"
                onClick={onToggleCollapse}
                title={isCollapsed ? 'กางตารางของ PO นี้' : 'ย่อตารางของ PO นี้'}
                className="p-0.5 rounded hover:bg-slate-200 text-slate-600 shrink-0"
              >
                {isCollapsed ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronUp className="w-4 h-4" />
                )}
              </button>

              <DocRefBadge kind="po" docNo={po.orderNo} docId={po.id} />

              <span className="font-semibold text-slate-900">{po.supplier}</span>

              <span className="text-[11px] text-slate-500">
                ·{' '}
                {po.materialTrack === 'concrete'
                  ? 'คอนกรีต'
                  : po.materialTrack === 'stone'
                  ? 'หิน-ทราย'
                  : po.materialTrack === 'fuel'
                  ? 'น้ำมันเชื้อเพลิง'
                  : 'วัสดุทั่วไป'}
                {po.paymentTermText ? ` · ${po.paymentTermText}` : ''}
              </span>

              <span
                className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                  hasIssue
                    ? 'bg-rose-100 text-rose-800'
                    : stats.status === 'ครบ' || stats.status === 'ปิดจบขาด'
                    ? 'bg-emerald-100 text-emerald-800'
                    : stats.status === 'ยกเลิก'
                    ? 'bg-slate-200 text-slate-600'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {stats.status}
              </span>

              {verSummary.isPoVerifiedFresh ? (
                <span
                  title={verSummary.poVer?.note || undefined}
                  className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-semibold"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  ยืนยันแล้ว ({formatThaiDate(verSummary.poVer?.verifiedAt.slice(0, 10))})
                </span>
              ) : verSummary.isPoStale ? (
                <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  ข้อมูลเปลี่ยนหลังยืนยัน · กรุณาตรวจซ้ำ
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {canEdit &&
                onSetPoStatus &&
                (po.poStatus === 'CLOSED_SHORT' || po.poStatus === 'CANCELLED' ? (
                  <button
                    type="button"
                    onClick={() => onSetPoStatus(po.id, 'OPEN')}
                    className="h-7 px-2 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 border border-emerald-200 bg-white rounded"
                  >
                    เปิดรับต่อ
                  </button>
                ) : canCloseShort ? (
                  <button
                    type="button"
                    onClick={() => setShowClosePoForm((v) => !v)}
                    className="h-7 px-2 text-[11px] font-medium text-amber-800 hover:bg-amber-50 border border-amber-200 bg-white rounded"
                  >
                    ปิดจบยอดขาด
                  </button>
                ) : null)}

              {canEdit &&
                onUpdatePoMatrixAudit &&
                (verSummary.isPoVerifiedFresh ? (
                  <button
                    type="button"
                    onClick={handleRevokePoSignoff}
                    className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-200 bg-white border border-slate-300 rounded"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>แก้ไขผลยืนยัน</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowVerifyBar((v) => !v)}
                    className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>
                      {verSummary.isPoStale ? 'ยืนยันตรวจซ้ำ' : 'ยืนยันตรวจ PO'}
                    </span>
                  </button>
                ))}
            </div>
          </div>

          {/* Inline PO Verification & Confirmation Drawer */}
          {showVerifyBar && canEdit && onUpdatePoMatrixAudit && (
            <div className="sticky left-0 max-w-[calc(100vw-2rem)] lg:max-w-[calc(100vw-18rem)] px-3 py-2 bg-emerald-50 border-t border-emerald-200 flex flex-wrap items-center gap-2 text-xs">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="font-semibold text-emerald-950">ยืนยัน PO {po.orderNo}:</span>

              {needsVarianceNote && (
                <span className="text-[11px] px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-medium">
                  พบส่วนต่าง — กรุณาระบุหมายเหตุ
                </span>
              )}

              <input
                type="text"
                value={verifyNoteInput}
                onChange={(e) => setVerifyNoteInput(e.target.value)}
                placeholder={
                  needsVarianceNote
                    ? 'ระบุเหตุผลยืนยันส่วนต่าง...'
                    : 'หมายเหตุผู้ตรวจ (ถ้ามี)...'
                }
                className="flex-1 min-w-[200px] px-2.5 py-1 rounded bg-white text-slate-900 text-xs border border-emerald-300"
              />

              <label className="inline-flex items-center gap-1.5 text-[11px] text-emerald-900 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={alsoCheckAllRows}
                  onChange={(e) => setAlsoCheckAllRows(e.target.checked)}
                  className="rounded border-emerald-400"
                />
                <span>ติ๊กช่องสีเขียวทุกรอบรับของ</span>
              </label>

              <button
                type="button"
                disabled={needsVarianceNote && !verifyNoteInput.trim()}
                onClick={handleConfirmPoSignoff}
                className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500 text-white font-semibold rounded"
              >
                บันทึกยืนยัน
              </button>
              <button
                type="button"
                onClick={() => setShowVerifyBar(false)}
                className="px-2 py-1 text-slate-500 hover:text-slate-800"
              >
                ยกเลิก
              </button>
            </div>
          )}

          {/* Inline Close Short Drawer */}
          {showClosePoForm && canEdit && onSetPoStatus && (
            <div className="sticky left-0 max-w-[calc(100vw-2rem)] lg:max-w-[calc(100vw-18rem)] px-3 py-2 bg-amber-50 border-t border-amber-200 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-amber-950">เหตุผลปิดจบยอดขาด:</span>
              <input
                type="text"
                value={closePoReasonInput}
                onChange={(e) => setClosePoReasonInput(e.target.value)}
                placeholder="เช่น ร้านค้าหมดสต็อก / ยกเลิกยอดที่เหลือ"
                className="flex-1 min-w-[200px] px-2.5 py-1 border border-amber-300 rounded bg-white text-slate-900"
              />
              <button
                type="button"
                onClick={() => {
                  onSetPoStatus(
                    po.id,
                    'CLOSED_SHORT',
                    closePoReasonInput || 'ปิดจบตามยอดรับจริง'
                  );
                  setShowClosePoForm(false);
                }}
                className="px-3 py-1 bg-amber-700 hover:bg-amber-800 text-white font-semibold rounded"
              >
                ยืนยันปิดจบ
              </button>
              <button
                type="button"
                onClick={() => setShowClosePoForm(false)}
                className="px-2 py-1 text-slate-500 hover:text-slate-800"
              >
                ยกเลิก
              </button>
            </div>
          )}

          {!isCollapsed &&
            (matrix.hasLineMismatch ||
              matrix.hasPriceVariance ||
              matrix.unmatchedDoLines.length > 0) && (
              <div className="sticky left-0 max-w-[calc(100vw-2rem)] lg:max-w-[calc(100vw-18rem)] px-3 py-1 bg-rose-50 text-rose-900 border-t border-rose-200 flex flex-wrap items-center gap-3 text-[11px]">
                {matrix.hasLineMismatch && (
                  <span className="inline-flex items-center gap-1 font-medium">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                    รับเข้าไม่ตรงรายรายการ PO
                  </span>
                )}
                {matrix.hasPriceVariance && (
                  <span className="inline-flex items-center gap-1 font-medium text-amber-900">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    ราคาใน DO ต่างจาก PO (ช่องสีส้ม)
                  </span>
                )}
                {matrix.unmatchedDoLines.length > 0 && (
                  <span className="inline-flex items-center gap-1 font-medium">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                    พบ {matrix.unmatchedDoLines.length} รายการ [นอก PO]
                  </span>
                )}
              </div>
            )}
        </td>
      </tr>

      {/* Excel Matrix Table Section for this PO */}
      {!isCollapsed && (
        <>
          {/* Header Row 1 */}
          <tr className="bg-[#dce6f1] text-slate-900 font-semibold border-b border-slate-400">
            <th
              rowSpan={3}
              className="px-2 py-1.5 text-center border-r border-slate-300 whitespace-nowrap w-[84px]"
            >
              ว/ด/ป
            </th>
            <th
              rowSpan={3}
              className="px-2 py-1.5 text-center border-r border-slate-300 whitespace-nowrap"
            >
              เลขที่ PO
            </th>
            <th
              rowSpan={3}
              className="px-2.5 py-1.5 text-center border-r border-slate-300 min-w-[210px]"
            >
              รายการสินค้า
            </th>
            <th
              rowSpan={3}
              className="px-2 py-1.5 text-center border-r border-slate-300 whitespace-nowrap"
            >
              จำนวนที่สั่ง
            </th>
            <th
              rowSpan={3}
              className="px-2 py-1.5 text-center border-r border-slate-300 whitespace-nowrap"
            >
              หน่วย
            </th>
            <th
              rowSpan={3}
              className="px-2 py-1.5 text-center border-r border-slate-300 whitespace-nowrap"
            >
              ราคา
            </th>
            <th
              rowSpan={3}
              className="px-2 py-1.5 text-center border-r border-slate-400 whitespace-nowrap"
            >
              รวมเงิน
            </th>

            {roundSlots.map((rIdx) => {
              const rd = matrix.rounds[rIdx];
              const rdAllChecked =
                Boolean(rd) &&
                matrix.lineRows.length > 0 &&
                matrix.lineRows.every((r) => {
                  const cell = r.cellsByRound[rIdx];
                  if (!cell) return false;
                  return (
                    getCheckStatus(
                      po.matrixAudit?.roundLines?.[`${rd.doItem.id}__${r.poLine.id}`],
                      getRoundLineFingerprint(rd, cell)
                    ) === 'VERIFIED'
                  );
                });
              const rdSomeChecked =
                Boolean(rd) &&
                !rdAllChecked &&
                matrix.lineRows.some((r) => {
                  const cell = r.cellsByRound[rIdx];
                  if (!cell) return false;
                  return (
                    getCheckStatus(
                      po.matrixAudit?.roundLines?.[`${rd.doItem.id}__${r.poLine.id}`],
                      getRoundLineFingerprint(rd, cell)
                    ) !== 'UNCHECKED'
                  );
                });

              return (
                <React.Fragment key={`${po.id}-hdr1-${rIdx}`}>
                  <th
                    colSpan={4}
                    className={`px-2 py-1 text-center border-r border-b border-slate-300 whitespace-nowrap ${
                      rd ? 'bg-[#dce6f1] text-slate-900' : 'bg-slate-50 text-slate-400'
                    }`}
                  >
                    <div className="inline-flex items-center gap-1.5">
                      <span>รับครั้งที่ {rIdx + 1}</span>
                      {rd && rd.doItem.billingDocNo && (
                        <DocRefBadge
                          kind="billing"
                          docNo={rd.doItem.billingDocNo}
                          docId={rd.billingDoc?.id}
                        />
                      )}
                      {rd && !rd.doItem.billingDocNo && (
                        <span
                          title="ยังไม่บันทึกใบวางบิลค่าวัสดุ (VR)"
                          className="text-[9px] px-1 rounded bg-amber-100 text-amber-800 font-normal"
                        >
                          รอวางบิล
                        </span>
                      )}
                    </div>
                  </th>
                  <th
                    rowSpan={3}
                    className={`px-1.5 py-1.5 text-center border-r border-emerald-400 align-middle ${
                      rd ? 'bg-[#c6e5cc]' : 'bg-slate-50'
                    }`}
                    title={
                      rd
                        ? `ติ๊ก/ยกเลิก ตรวจเช็ครับครั้งที่ ${rIdx + 1} ทุกรายการ`
                        : 'ยังไม่มีการรับรอบนี้'
                    }
                  >
                    {rd ? (
                      <button
                        type="button"
                        disabled={!canEdit || matrix.lineRows.length === 0}
                        onClick={() => handleToggleAllRoundLines(rd, rIdx)}
                        className={`w-5 h-5 rounded inline-flex items-center justify-center border ${
                          rdAllChecked
                            ? 'bg-emerald-700 border-emerald-800 text-white'
                            : rdSomeChecked
                            ? 'bg-emerald-500 border-emerald-700 text-white'
                            : 'bg-white border-emerald-600 text-transparent hover:border-emerald-800'
                        } ${!canEdit ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                      >
                        {rdAllChecked ? (
                          <Check className="w-3.5 h-3.5 stroke-[2.75]" />
                        ) : rdSomeChecked ? (
                          <Minus className="w-3.5 h-3.5 stroke-[2.75]" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                      </button>
                    ) : (
                      <span className="text-[10px] text-slate-300">-</span>
                    )}
                  </th>
                </React.Fragment>
              );
            })}

            <th
              rowSpan={3}
              className="px-2 py-1.5 text-right bg-slate-100 text-slate-800 border-r border-slate-300 whitespace-nowrap"
            >
              รวมรับ
            </th>
            <th
              rowSpan={3}
              className="px-2 py-1.5 text-right bg-slate-100 text-slate-800 border-r border-slate-300 whitespace-nowrap"
            >
              คงเหลือรับ
            </th>
            <th
              rowSpan={3}
              title="ยอดหักเงินผู้รับเหมา (ใบหักผู้รับเหมา DED)"
              className="px-2 py-1.5 text-right bg-slate-100 text-slate-800 border-r border-slate-300 whitespace-nowrap"
            >
              หัก ผรม.
            </th>
            <th
              rowSpan={3}
              className="px-2 py-1.5 text-right bg-slate-100 text-slate-800 whitespace-nowrap"
            >
              ค้างหัก
            </th>
          </tr>

          {/* Header Row 2: Red Delivery Dates under each Round */}
          <tr className="bg-[#eaf0f7] border-b border-slate-300">
            {roundSlots.map((rIdx) => {
              const rd = matrix.rounds[rIdx];
              return (
                <th
                  key={`${po.id}-date-${rIdx}`}
                  colSpan={4}
                  className={`px-2 py-1 text-center border-r border-slate-300 whitespace-nowrap ${
                    rd ? 'bg-white' : 'bg-slate-50/70'
                  }`}
                >
                  {rd ? (
                    <div className="inline-flex items-center gap-1.5">
                      <span className="text-rose-600 font-semibold font-mono text-[11px]">
                        {formatThaiDate(rd.doItem.deliveryDate)}
                      </span>
                      {rd.billingDoc?.paymentMethod &&
                        rd.billingDoc.paymentMethod !== 'TRANSFER' && (
                          <span className="text-[9px] px-1 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                            {rd.billingDoc.paymentMethod === 'AVAL' ? 'อาวัล' : 'เช็ค'}
                            {rd.billingDoc.instrumentDueDate
                              ? ` ${formatThaiDate(rd.billingDoc.instrumentDueDate)}`
                              : ''}
                          </span>
                        )}
                    </div>
                  ) : (
                    <span className="text-slate-300">-</span>
                  )}
                </th>
              );
            })}
          </tr>

          {/* Header Row 3: ใบส่งของ | RR | จำนวน | รวมเป็นเงิน */}
          <tr className="bg-[#dce6f1] text-slate-800 text-[10px] font-semibold border-b border-slate-400">
            {roundSlots.map((rIdx) => {
              const rd = matrix.rounds[rIdx];
              const cellBg = rd ? '' : 'bg-slate-50 text-slate-400';
              return (
                <React.Fragment key={`${po.id}-subhdr-${rIdx}`}>
                  <th
                    className={`px-2 py-1 text-center border-r border-slate-300 whitespace-nowrap ${cellBg}`}
                  >
                    ใบส่งของ
                  </th>
                  <th
                    title="เลขที่ใบสำคัญจ่ายเงิน (RR)"
                    className={`px-2 py-1 text-center border-r border-slate-300 whitespace-nowrap ${cellBg}`}
                  >
                    RR
                  </th>
                  <th
                    className={`px-2 py-1 text-right border-r border-slate-300 whitespace-nowrap ${cellBg}`}
                  >
                    จำนวน
                  </th>
                  <th
                    className={`px-2 py-1 text-right border-r border-slate-300 whitespace-nowrap ${cellBg}`}
                  >
                    รวมเป็นเงิน
                  </th>
                </React.Fragment>
              );
            })}
          </tr>

          {/* PO Data Rows */}
          {matrix.lineRows.map((row) => {
            const totalDeductedForLine = round2(row.deductedQty + row.pendingDeductQty);
            const deductTooltip = row.deductEntries
              .map(
                (ent) =>
                  `${ent.contractor}: ${formatNumber(ent.qty)} (${
                    ent.deductDocNo
                      ? `${ent.deductDocNo}${ent.deductPeriod ? ` · ${ent.deductPeriod}` : ''}`
                      : 'รอหักผู้รับเหมา'
                  })`
              )
              .join('\n');

            return (
              <tr
                key={row.poLine.id}
                className="border-b border-slate-200 hover:bg-blue-50/30"
              >
                <td className="px-2 py-1.5 text-center font-mono text-slate-700 border-r border-slate-200 whitespace-nowrap">
                  {formatThaiDate(po.orderDate)}
                </td>
                <td className="px-2 py-1.5 text-center font-mono font-medium text-slate-900 border-r border-slate-200 whitespace-nowrap">
                  {po.orderNo}
                </td>
                <td className="px-2.5 py-1.5 font-medium text-slate-900 border-r border-slate-200">
                  <span>{row.poLine.description}</span>
                </td>
                <td className="px-2 py-1.5 text-right font-mono tabular-nums border-r border-slate-200">
                  {formatNumber(row.orderedQty)}
                </td>
                <td className="px-2 py-1.5 text-center text-slate-600 border-r border-slate-200">
                  {row.poLine.unit}
                </td>
                <td className="px-2 py-1.5 text-right font-mono tabular-nums border-r border-slate-200">
                  {formatMatrixPrice(row.orderedUnitPrice)}
                </td>
                <td className="px-2 py-1.5 text-right font-mono tabular-nums font-medium border-r border-slate-400">
                  {row.orderedAmountExclVat > 0
                    ? formatCurrency(row.orderedAmountExclVat)
                    : '-'}
                </td>

                {roundSlots.map((rIdx) => {
                  const rd = matrix.rounds[rIdx];
                  const cell = rd ? row.cellsByRound[rIdx] : undefined;
                  if (!rd || !cell) {
                    return (
                      <React.Fragment key={`${row.poLine.id}-empty-${rIdx}`}>
                        <td className="px-2 py-1.5 bg-slate-50/70 border-r border-slate-200"></td>
                        <td className="px-2 py-1.5 bg-slate-50/70 border-r border-slate-200"></td>
                        <td className="px-2 py-1.5 bg-slate-50/70 border-r border-slate-200"></td>
                        <td className="px-2 py-1.5 bg-slate-50/70 border-r border-slate-300"></td>
                        <td className="px-1.5 py-1 bg-slate-50 border-r border-slate-300"></td>
                      </React.Fragment>
                    );
                  }

                  const rdKey = `${rd.doItem.id}__${row.poLine.id}`;
                  const rdFp = getRoundLineFingerprint(rd, cell);
                  const rdRec = po.matrixAudit?.roundLines?.[rdKey];
                  const rdCheckSt = getCheckStatus(rdRec, rdFp);

                  return (
                    <React.Fragment key={`${row.poLine.id}-${rd.doItem.id}`}>
                      <td className="px-2 py-1.5 text-center font-mono border-r border-slate-200 whitespace-nowrap">
                        {cell.qty > 0 ? (
                          <DocRefBadge
                            kind="do"
                            docNo={rd.doItem.receiptNo}
                            docId={rd.doItem.id}
                          />
                        ) : null}
                      </td>
                      <td className="px-2 py-1.5 text-center font-mono border-r border-slate-200 whitespace-nowrap">
                        {cell.qty > 0 && rd.effectiveRrNo ? (
                          <DocRefBadge
                            kind="payment"
                            docNo={rd.effectiveRrNo}
                            docId={rd.billingDoc?.id}
                          />
                        ) : null}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums border-r border-slate-200">
                        {cell.qty > 0 ? formatNumber(cell.qty) : ''}
                      </td>
                      <td
                        title={
                          cell.hasPriceDiff
                            ? `ราคา DO ต่างจาก PO (${
                                cell.priceDiffPerUnit > 0 ? '+' : ''
                              }${formatCurrency(cell.priceDiffPerUnit)}/หน่วย)`
                            : undefined
                        }
                        className={`px-2 py-1.5 text-right font-mono tabular-nums border-r border-slate-300 ${
                          cell.hasPriceDiff
                            ? 'bg-amber-50 text-amber-900 font-semibold'
                            : cell.amountExclVat > 0
                            ? 'text-slate-900'
                            : 'text-slate-400'
                        }`}
                      >
                        {formatCurrency(cell.amountExclVat)}
                      </td>
                      <td className="px-1.5 py-1 text-center bg-[#d9eedc]/75 border-r border-emerald-300">
                        <MatrixCheckButton
                          status={rdCheckSt}
                          disabled={!canEdit}
                          onClick={() => handleToggleRoundLine(rd, row, cell)}
                          title={
                            rdCheckSt === 'VERIFIED'
                              ? `ตรวจรอบที่ ${rIdx + 1} แล้ว โดย ${
                                  rdRec?.checkedBy
                                } · ${formatThaiDate(rdRec?.checkedAt.slice(0, 10))}`
                              : rdCheckSt === 'STALE'
                              ? `ข้อมูลรับรอบที่ ${rIdx + 1} เปลี่ยนหลังตรวจ คลิกเพื่อยืนยันใหม่`
                              : `ติ๊กตรวจเช็ครายการนี้ในรับครั้งที่ ${rIdx + 1}`
                          }
                        />
                      </td>
                    </React.Fragment>
                  );
                })}

                <td className="px-2 py-1.5 text-right font-mono tabular-nums font-semibold text-emerald-800 border-r border-slate-200">
                  {formatNumber(row.totalReceivedQty)}
                </td>
                <td
                  className={`px-2 py-1.5 text-right font-mono tabular-nums font-semibold border-r border-slate-200 ${
                    row.remainingToReceiveQty < -0.001
                      ? 'text-rose-700 bg-rose-50/40'
                      : row.remainingToReceiveQty > 0.001
                      ? 'text-amber-700 bg-amber-50/40'
                      : 'text-emerald-700'
                  }`}
                >
                  {formatNumber(row.remainingToReceiveQty)}
                </td>
                <td
                  title={deductTooltip || undefined}
                  className={`px-2 py-1.5 text-right font-mono tabular-nums border-r border-slate-200 ${
                    row.deductedQty > 0
                      ? 'text-violet-900 font-medium'
                      : row.pendingDeductQty > 0
                      ? 'text-amber-700'
                      : 'text-slate-300'
                  }`}
                >
                  {totalDeductedForLine > 0 ? formatNumber(totalDeductedForLine) : '-'}
                </td>
                <td className="px-2 py-1.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                  {formatNumber(row.remainingUnallocatedQty)}
                </td>
              </tr>
            );
          })}

          {/* Unmatched DO Lines ([นอก PO]) */}
          {matrix.unmatchedDoLines.map((u, idx) => (
            <tr
              key={`unmatched-${u.doId}-${u.line.id}-${idx}`}
              className="bg-rose-50/80 border-b border-rose-200 text-rose-950"
            >
              <td className="px-2 py-1.5 text-center font-mono border-r border-rose-200">
                {formatThaiDate(u.deliveryDate)}
              </td>
              <td className="px-2 py-1.5 text-center font-mono border-r border-rose-200">
                {po.orderNo}
              </td>
              <td className="px-2.5 py-1.5 font-medium border-r border-rose-200">
                <span className="text-[10px] font-mono font-semibold text-rose-700 mr-1">
                  [นอก PO]
                </span>
                {u.line.description}
              </td>
              <td className="px-2 py-1.5 text-right font-mono border-r border-rose-200">0</td>
              <td className="px-2 py-1.5 text-center border-r border-rose-200">
                {u.line.unit}
              </td>
              <td className="px-2 py-1.5 text-right font-mono border-r border-rose-200">-</td>
              <td className="px-2 py-1.5 text-right font-mono border-r border-rose-300">0.00</td>

              {roundSlots.map((rIdx) => {
                const rd = matrix.rounds[rIdx];
                const hit = Boolean(rd && rd.roundNo === u.roundNo);
                return (
                  <React.Fragment key={`um-${u.line.id}-${rIdx}`}>
                    <td className="px-2 py-1.5 text-center font-mono border-r border-rose-200">
                      {hit ? u.receiptNo : ''}
                    </td>
                    <td className="px-2 py-1.5 text-center font-mono border-r border-rose-200">
                      {hit && rd?.effectiveRrNo ? rd.effectiveRrNo : ''}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono font-semibold border-r border-rose-200">
                      {hit ? formatNumber(u.line.quantity) : ''}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono font-semibold border-r border-rose-200">
                      {hit ? formatCurrency(u.amountExclVat) : '0.00'}
                    </td>
                    <td className="px-1.5 py-1 text-center bg-rose-100/60 border-r border-rose-200">
                      -
                    </td>
                  </React.Fragment>
                );
              })}

              <td className="px-2 py-1.5 text-right font-mono font-semibold border-r border-rose-200">
                {formatNumber(u.line.quantity)}
              </td>
              <td className="px-2 py-1.5 text-right font-mono font-semibold text-rose-700 border-r border-rose-200">
                {formatNumber(-u.line.quantity)}
              </td>
              <td className="px-2 py-1.5 text-right font-mono border-r border-rose-200">-</td>
              <td className="px-2 py-1.5 text-right font-mono font-semibold">
                {formatNumber(u.line.quantity)}
              </td>
            </tr>
          ))}

          {/* Grand Total Row */}
          <tr className="bg-slate-50 font-bold text-slate-900 border-b-2 border-slate-400">
            <td colSpan={6} className="px-2.5 py-1.5 text-right border-r border-slate-300">
              รวมเงินทั้งสิ้น
              {matrix.hasVat && (
                <span className="ml-1.5 font-normal text-[10px] text-slate-500">
                  (รวม VAT 7%)
                </span>
              )}
            </td>
            <td className="px-2 py-1.5 text-right font-mono tabular-nums border-r border-slate-400">
              {matrix.hasAnyPoPrice ? formatCurrency(matrix.orderedGrandTotal) : '-'}
            </td>
            {roundSlots.map((rIdx) => {
              const rd = matrix.rounds[rIdx];
              const rdCheckedCount = rd
                ? matrix.lineRows.filter((r) => {
                    const cell = r.cellsByRound[rIdx];
                    if (!cell) return false;
                    return (
                      getCheckStatus(
                        po.matrixAudit?.roundLines?.[`${rd.doItem.id}__${r.poLine.id}`],
                        getRoundLineFingerprint(rd, cell)
                      ) === 'VERIFIED'
                    );
                  }).length
                : 0;

              return (
                <React.Fragment key={`${po.id}-tot-${rIdx}`}>
                  <td
                    colSpan={3}
                    className={`px-2 py-1.5 text-right text-[10px] font-medium text-slate-500 border-r border-slate-200 ${
                      rd ? '' : 'bg-slate-50/70'
                    }`}
                  >
                    {rd ? `รวมรอบ ${rIdx + 1}` : ''}
                  </td>
                  <td
                    className={`px-2 py-1.5 text-right font-mono tabular-nums border-r border-slate-300 ${
                      rd ? '' : 'bg-slate-50/70'
                    }`}
                  >
                    {rd ? formatCurrency(rd.doTotalInclVat) : ''}
                  </td>
                  <td
                    className={`px-1.5 py-1.5 text-center font-mono text-[10px] border-r ${
                      rd
                        ? 'bg-[#c6e5cc] text-emerald-900 border-emerald-400'
                        : 'bg-slate-50 text-slate-300 border-slate-300'
                    }`}
                  >
                    {rd ? `${rdCheckedCount}/${matrix.lineRows.length}` : ''}
                  </td>
                </React.Fragment>
              );
            })}
            <td className="px-2 py-1.5 text-right font-mono tabular-nums text-emerald-900 border-r border-slate-300">
              {stats.hasMixedUnits ? 'คละ' : formatNumber(matrix.totalReceivedQty)}
            </td>
            <td className="px-2 py-1.5 text-right font-mono tabular-nums text-amber-900 border-r border-slate-300">
              {stats.hasMixedUnits ? 'คละ' : formatNumber(matrix.totalRemainingToReceiveQty)}
            </td>
            <td className="px-2 py-1.5 text-right font-mono tabular-nums text-violet-900 border-r border-slate-300">
              {matrix.totalDeductedInclVat > 0
                ? formatCurrency(matrix.totalDeductedInclVat)
                : '-'}
            </td>
            <td className="px-2 py-1.5 text-right font-mono tabular-nums text-slate-900">
              {stats.hasMixedUnits ? '-' : formatNumber(matrix.totalRemainingUnallocatedQty)}
            </td>
          </tr>
        </>
      )}

      {!isLastBlock && (
        <tr className="bg-slate-200/70 h-2">
          <td colSpan={totalCols} className="p-0"></td>
        </tr>
      )}
    </tbody>
  );
};

export const PoMatrixAuditModule: React.FC<PoMatrixAuditModuleProps> = ({
  role,
  isReadOnly = false,
  purchaseOrders,
  deliveryOrders,
  billingDocs,
  materialIssues,
  deductionDocs,
  selectedPoId,
  onSelectPoId,
  onSetPoStatus,
  onUpdatePoMatrixAudit,
}) => {
  const canEdit = role !== 'site' && !isReadOnly;
  const actorLabel =
    role === 'admin'
      ? 'ผู้บริหาร (Admin)'
      : role === 'office'
      ? 'ฝ่ายบัญชี/ออฟฟิศ'
      : 'หน้างาน';

  const [trackFilter, setTrackFilter] = useState<'all' | MaterialTrack>('all');
  const [supplierFilter, setSupplierFilter] = useState<string>('all');
  const [auditFilter, setAuditFilter] = useState<MatrixAuditFilter>('ALL');
  const [search, setSearch] = useState('');
  const [collapsedPoIds, setCollapsedPoIds] = useState<Record<string, boolean>>({});

  const supplierOptions = useMemo(() => {
    const names = Array.from(
      new Set(purchaseOrders.map((po) => po.supplier.trim()).filter(Boolean))
    );
    return names.sort((a, b) => a.localeCompare(b, 'th'));
  }, [purchaseOrders]);

  const enrichedEntries = useMemo<EnrichedPoEntry[]>(
    () =>
      purchaseOrders.map((po) => ({
        po,
        stats: computePoStats(po, deliveryOrders, billingDocs),
        matrix: computePoControlMatrix(
          po,
          deliveryOrders,
          billingDocs,
          materialIssues,
          deductionDocs
        ),
      })),
    [purchaseOrders, deliveryOrders, billingDocs, materialIssues, deductionDocs]
  );

  const baseFilteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedEntries.filter(({ po }) => {
      if (trackFilter !== 'all' && po.materialTrack !== trackFilter) return false;
      if (supplierFilter !== 'all' && po.supplier.trim() !== supplierFilter) return false;
      if (!q) return true;
      const lineText = po.lines.map((l) => `${l.itemCode} ${l.description}`).join(' ');
      return (
        po.orderNo.toLowerCase().includes(q) ||
        po.supplier.toLowerCase().includes(q) ||
        po.requester.toLowerCase().includes(q) ||
        lineText.toLowerCase().includes(q)
      );
    });
  }, [enrichedEntries, trackFilter, supplierFilter, search]);

  const auditCounts = useMemo(() => {
    const counts: Record<MatrixAuditFilter, number> = {
      ALL: baseFilteredEntries.length,
      UNVERIFIED: 0,
      VERIFIED: 0,
      ISSUE: 0,
      OPEN_PENDING: 0,
      UNBILLED: 0,
      CLOSED: 0,
    };
    baseFilteredEntries.forEach(({ po, stats, matrix }) => {
      const ver = getPoVerificationSummary(po, matrix);
      if (ver.isPoVerifiedFresh) counts.VERIFIED += 1;
      else counts.UNVERIFIED += 1;
      if (stats.status === 'เกิน' || stats.hasLineMismatch || stats.hasPriceVariance) {
        counts.ISSUE += 1;
      }
      if (stats.status === 'รอรับเข้า' || stats.status === 'ขาด') {
        counts.OPEN_PENDING += 1;
      }
      if (stats.billCount > stats.billedCount) {
        counts.UNBILLED += 1;
      }
      if (
        stats.status === 'ครบ' ||
        stats.status === 'ปิดจบขาด' ||
        stats.status === 'ยกเลิก'
      ) {
        counts.CLOSED += 1;
      }
    });
    return counts;
  }, [baseFilteredEntries]);

  const filteredEntries = useMemo(() => {
    return baseFilteredEntries.filter(({ po, stats, matrix }) => {
      const ver = getPoVerificationSummary(po, matrix);
      if (auditFilter === 'UNVERIFIED' && ver.isPoVerifiedFresh) return false;
      if (auditFilter === 'VERIFIED' && !ver.isPoVerifiedFresh) return false;
      if (
        auditFilter === 'ISSUE' &&
        !(stats.status === 'เกิน' || stats.hasLineMismatch || stats.hasPriceVariance)
      ) {
        return false;
      }
      if (
        auditFilter === 'OPEN_PENDING' &&
        stats.status !== 'รอรับเข้า' &&
        stats.status !== 'ขาด'
      ) {
        return false;
      }
      if (auditFilter === 'UNBILLED' && !(stats.billCount > stats.billedCount)) {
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
      return true;
    });
  }, [baseFilteredEntries, auditFilter]);

  const focusedEntry = useMemo(() => {
    if (!selectedPoId) return null;
    return enrichedEntries.find((e) => e.po.id === selectedPoId) || null;
  }, [selectedPoId, enrichedEntries]);

  const displayedEntries = useMemo(() => {
    if (focusedEntry) return [focusedEntry];
    return filteredEntries;
  }, [focusedEntry, filteredEntries]);

  const maxRounds = useMemo(
    () => Math.max(1, ...displayedEntries.map((e) => e.matrix.rounds.length)),
    [displayedEntries]
  );

  const verifiedCount = useMemo(
    () =>
      displayedEntries.filter(
        ({ po, matrix }) => getPoVerificationSummary(po, matrix).isPoVerifiedFresh
      ).length,
    [displayedEntries]
  );

  const hasActiveFilters =
    trackFilter !== 'all' ||
    supplierFilter !== 'all' ||
    auditFilter !== 'ALL' ||
    search.trim() !== '';

  const resetAllFilters = () => {
    setTrackFilter('all');
    setSupplierFilter('all');
    setAuditFilter('ALL');
    setSearch('');
  };

  const handleToggleCollapse = (poId: string) => {
    setCollapsedPoIds((prev) => ({
      ...prev,
      [poId]: !prev[poId],
    }));
  };

  const handleExpandAll = () => {
    setCollapsedPoIds({});
  };

  const handleCollapseAll = () => {
    const next: Record<string, boolean> = {};
    displayedEntries.forEach((e) => {
      next[e.po.id] = true;
    });
    setCollapsedPoIds(next);
  };

  const allCollapsed =
    displayedEntries.length > 0 &&
    displayedEntries.every((e) => Boolean(collapsedPoIds[e.po.id]));

  const handleExportCsv = () => {
    if (displayedEntries.length === 0) return;
    if (displayedEntries.length === 1) {
      const single = displayedEntries[0];
      downloadCsvRows(
        buildPoMatrixCsvRows(single, false),
        `PO-Matrix-${single.po.orderNo}.csv`
      );
      return;
    }
    const allRows: (string | number)[][] = [];
    displayedEntries.forEach((entry, idx) => {
      if (idx > 0) allRows.push([]);
      allRows.push(...buildPoMatrixCsvRows(entry, true));
    });
    downloadCsvRows(allRows, `PO-Matrix-All-${displayedEntries.length}POs.csv`);
  };

  if (purchaseOrders.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center space-y-2">
        <Table2 className="w-8 h-8 text-slate-300 mx-auto" />
        <p className="text-sm font-medium text-slate-700">ยังไม่มีใบสั่งซื้อ (PO) ในโครงการนี้</p>
        <p className="text-xs text-slate-500">
          สร้างใบสั่งซื้อที่เมนู <strong>ใบสั่งซื้อ (PO)</strong> แล้วกลับมาตรวจสอบการรับของและติ๊กยืนยันได้ที่หน้านี้ทันที
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Compact Single-Card Filter & Action Bar */}
      <div className="bg-white border border-slate-200 rounded-lg px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'ทุกหมวด' },
                { id: 'general', label: 'วัสดุทั่วไป' },
                { id: 'concrete', label: 'คอนกรีต' },
                { id: 'stone', label: 'หิน-ทราย' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setTrackFilter(tab.id);
                  if (selectedPoId) onSelectPoId('');
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  trackFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            aria-label="กรองตามสถานะการรับและการตรวจยืนยัน"
            value={auditFilter}
            onChange={(e) => {
              setAuditFilter(e.target.value as MatrixAuditFilter);
              if (selectedPoId) onSelectPoId('');
            }}
            className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg font-medium text-slate-800"
          >
            <option value="ALL">ทุกสถานะ ({auditCounts.ALL})</option>
            <option value="UNVERIFIED">รอตรวจยืนยัน ({auditCounts.UNVERIFIED})</option>
            <option value="VERIFIED">ยืนยันแล้ว ({auditCounts.VERIFIED})</option>
            <option value="ISSUE">พบส่วนต่าง/ราคาต่าง ({auditCounts.ISSUE})</option>
            <option value="OPEN_PENDING">ค้างส่ง ({auditCounts.OPEN_PENDING})</option>
            <option value="UNBILLED">รอวางบิล ({auditCounts.UNBILLED})</option>
            <option value="CLOSED">ครบ/ปิดจบ ({auditCounts.CLOSED})</option>
          </select>

          <select
            aria-label="กรองตามร้านค้า"
            value={supplierFilter}
            onChange={(e) => {
              setSupplierFilter(e.target.value);
              if (selectedPoId) onSelectPoId('');
            }}
            className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg max-w-[190px]"
          >
            <option value="all">ทุกร้านค้า ({supplierOptions.length})</option>
            {supplierOptions.map((sup) => (
              <option key={sup} value={sup}>
                {sup}
              </option>
            ))}
          </select>

          <div className="relative w-44 sm:w-52">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                if (selectedPoId) onSelectPoId('');
              }}
              placeholder="ค้นหาเลขใบสั่งซื้อ (PO) หรือสินค้า..."
              className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              title="ล้างตัวกรองทั้งหมด"
              className="inline-flex items-center gap-1 h-8 px-2 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
            >
              <X className="w-3.5 h-3.5" />
              <span>ล้าง</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 hidden sm:inline">
            {displayedEntries.length} PO · ยืนยันแล้ว{' '}
            <strong className="text-emerald-700">
              {verifiedCount}/{displayedEntries.length}
            </strong>
          </span>

          {focusedEntry && (
            <button
              type="button"
              onClick={() => onSelectPoId('')}
              className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>แสดงทุก PO ({filteredEntries.length})</span>
            </button>
          )}

          {!focusedEntry && displayedEntries.length > 1 && (
            <button
              type="button"
              onClick={allCollapsed ? handleExpandAll : handleCollapseAll}
              className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap"
            >
              {allCollapsed ? (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>กางทุกใบ</span>
                </>
              ) : (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>ย่อทุกใบ</span>
                </>
              )}
            </button>
          )}

          {displayedEntries.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              <span>ส่งออก CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Continuous Excel-Style Horizontal Matrix Table */}
      {displayedEntries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-2.5">
          <Table2 className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-800">
            ไม่พบใบสั่งซื้อ (PO) ตามเงื่อนไขที่กรองอยู่
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>ล้างตัวกรอง</span>
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-300 rounded-lg overflow-hidden shadow-2xs">
          <div className="overflow-x-auto ledger-scroll">
            <table className="w-full text-left border-collapse text-[11px]">
              {displayedEntries.map((entry, idx) => (
                <PoMatrixTbodyBlock
                  key={entry.po.id}
                  entry={entry}
                  maxRounds={maxRounds}
                  actorLabel={actorLabel}
                  canEdit={canEdit}
                  isCollapsed={Boolean(collapsedPoIds[entry.po.id]) && !focusedEntry}
                  isLastBlock={idx === displayedEntries.length - 1}
                  onToggleCollapse={() => handleToggleCollapse(entry.po.id)}
                  onSetPoStatus={onSetPoStatus}
                  onUpdatePoMatrixAudit={onUpdatePoMatrixAudit}
                />
              ))}
            </table>
          </div>
        </div>
      )}
    </div>
  );
};



