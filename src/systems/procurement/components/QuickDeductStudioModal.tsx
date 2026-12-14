import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  PackageMinus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ContractorDeductionDoc,
  DeliveryOrder,
  MaterialIssueRecord,
  MaterialTrack,
  Project,
  SubcontractAuthorizedPayee,
} from '../types/procurement';
import {
  DEFAULT_PENDING_DEDUCT_PERIOD,
  formatCurrency,
  formatNumber,
  formatThaiDate,
  generateNextDocNo,
  getDoDeductTotal,
  getDoTotalQty,
  getTodayIso,
  isStoneWeightShortAlert,
  round2,
} from '../utils/formatters';
import {
  isDoEligibleForDeduct,
  isIssueEligibleForDeduct,
  resolveDeductMaterialTrack,
} from '../utils/deductUtils';
import { normalizeTaxIdDigits } from '../utils/ipcCalculations';
import { normalizePartnerKey } from '../utils/partnerUtils';
import { CompactDocAttachField, DocRefBadge } from '../contexts/DocAttachmentContext';

interface QuickDeductStudioModalProps {
  project: Project;
  contractor: string;
  editingDedDoc: ContractorDeductionDoc | null;
  deductionDocs: ContractorDeductionDoc[];
  deliveryOrders: DeliveryOrder[];
  materialIssues: MaterialIssueRecord[];
  authorizedPayees?: SubcontractAuthorizedPayee[];
  defaultTargetPayeeName?: string;
  defaultTargetPayeeTaxId?: string;
  recommendedMaxTotal?: number;
  onSaveDeductDoc: (
    doc: Omit<ContractorDeductionDoc, 'id' | 'createdAt' | 'version'> & { id?: string }
  ) => ContractorDeductionDoc | undefined;
  onSaved: (savedDoc: ContractorDeductionDoc) => void;
  onClose: () => void;
}

const TRACK_LABELS: Record<MaterialTrack, string> = {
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

export const QuickDeductStudioModal: React.FC<QuickDeductStudioModalProps> = ({
  project,
  contractor,
  editingDedDoc,
  deductionDocs,
  deliveryOrders,
  materialIssues,
  authorizedPayees = [],
  defaultTargetPayeeName,
  defaultTargetPayeeTaxId,
  recommendedMaxTotal,
  onSaveDeductDoc,
  onSaved,
  onClose,
}) => {
  const isEditMode = Boolean(editingDedDoc);
  const currentDocNo = useMemo(() => {
    if (editingDedDoc) return editingDedDoc.docNo;
    return generateNextDocNo(
      'DED',
      deductionDocs.map((d) => d.docNo)
    );
  }, [editingDedDoc, deductionDocs]);

  const initialPendingDos = useMemo(
    () =>
      deliveryOrders.filter((d) => {
        if (!isDoEligibleForDeduct(d, contractor)) return false;
        if (editingDedDoc) {
          return editingDedDoc.deliveryOrderIds.includes(d.id);
        }
        return !d.deductDocNo;
      }),
    [deliveryOrders, contractor, editingDedDoc]
  );

  const initialPendingIssues = useMemo(
    () =>
      materialIssues.filter((iss) => {
        if (!isIssueEligibleForDeduct(iss, contractor)) return false;
        if (editingDedDoc) {
          return (editingDedDoc.materialIssueIds || []).includes(iss.id);
        }
        return !iss.deductDocNo;
      }),
    [materialIssues, contractor, editingDedDoc]
  );

  const [selectedDoIds, setSelectedDoIds] = useState<Set<string>>(
    () => new Set(initialPendingDos.map((d) => d.id))
  );
  const [selectedIssueIds, setSelectedIssueIds] = useState<Set<string>>(
    () => new Set(initialPendingIssues.map((iss) => iss.id))
  );
  const [deductDate, setDeductDate] = useState(
    editingDedDoc?.deductDate || getTodayIso()
  );
  const [deductPeriod, setDeductPeriod] = useState(
    editingDedDoc?.deductPeriod || DEFAULT_PENDING_DEDUCT_PERIOD
  );
  const [agreedTotalInput, setAgreedTotalInput] = useState(
    editingDedDoc ? String(editingDedDoc.agreedTotal) : ''
  );
  const [notes, setNotes] = useState(editingDedDoc?.notes || '');
  const [selectedTargetPayeeKey, setSelectedTargetPayeeKey] = useState<string>(() => {
    if (editingDedDoc?.targetPayeeName) {
      return `${normalizePartnerKey(editingDedDoc.targetPayeeName)}::${normalizeTaxIdDigits(
        editingDedDoc.targetPayeeTaxId
      )}`;
    }
    if (!editingDedDoc && authorizedPayees.length > 1 && defaultTargetPayeeName) {
      const matched = authorizedPayees.find(
        (ap) =>
          normalizePartnerKey(ap.payeeName) === normalizePartnerKey(defaultTargetPayeeName)
      );
      if (matched) {
        return `${normalizePartnerKey(matched.payeeName)}::${normalizeTaxIdDigits(
          matched.payeeTaxId
        )}`;
      }
    }
    return '';
  });
  const [attachmentDataUrl, setAttachmentDataUrl] = useState<string | undefined>(
    editingDedDoc?.attachmentDataUrl
  );
  const [attachmentName, setAttachmentName] = useState<string | undefined>(
    editingDedDoc?.attachmentName
  );
  const [trackFilter, setTrackFilter] = useState<'ALL' | MaterialTrack>('ALL');
  const [search, setSearch] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const selectedTargetPayee = useMemo(() => {
    if (!selectedTargetPayeeKey) return null;
    const found = authorizedPayees.find(
      (ap) =>
        `${normalizePartnerKey(ap.payeeName)}::${normalizeTaxIdDigits(ap.payeeTaxId)}` ===
        selectedTargetPayeeKey
    );
    if (found) return found;
    if (
      editingDedDoc?.targetPayeeName &&
      `${normalizePartnerKey(editingDedDoc.targetPayeeName)}::${normalizeTaxIdDigits(
        editingDedDoc.targetPayeeTaxId
      )}` === selectedTargetPayeeKey
    ) {
      return {
        id: 'legacy-target',
        payeeName: editingDedDoc.targetPayeeName,
        payeeTaxId: editingDedDoc.targetPayeeTaxId || '',
        isActive: true,
      };
    }
    return null;
  }, [authorizedPayees, selectedTargetPayeeKey, editingDedDoc]);

  // All DOs & issues that are either pending (!deductDocNo) or currently inside editingDedDoc
  const allCandidateDos = useMemo(
    () =>
      deliveryOrders
        .filter((d) => {
          if (!isDoEligibleForDeduct(d, contractor)) return false;
          const belongsToEdit = Boolean(
            editingDedDoc && editingDedDoc.deliveryOrderIds.includes(d.id)
          );
          return !d.deductDocNo || belongsToEdit;
        })
        .sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate) || a.receiptNo.localeCompare(b.receiptNo)),
    [deliveryOrders, contractor, editingDedDoc]
  );

  const allCandidateIssues = useMemo(
    () =>
      materialIssues
        .filter((iss) => {
          if (!isIssueEligibleForDeduct(iss, contractor)) return false;
          const belongsToEdit = Boolean(
            editingDedDoc && (editingDedDoc.materialIssueIds || []).includes(iss.id)
          );
          return !iss.deductDocNo || belongsToEdit;
        })
        .sort((a, b) => a.issueDate.localeCompare(b.issueDate)),
    [materialIssues, contractor, editingDedDoc]
  );

  const visibleDos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCandidateDos.filter((d) => {
      if (trackFilter !== 'ALL' && d.materialTrack !== trackFilter) return false;
      if (!q) return true;
      return (
        d.receiptNo.toLowerCase().includes(q) ||
        d.job.toLowerCase().includes(q) ||
        d.lines.some((l) => l.description.toLowerCase().includes(q))
      );
    });
  }, [allCandidateDos, trackFilter, search]);

  const visibleIssues = useMemo(() => {
    if (trackFilter !== 'ALL' && trackFilter !== 'general') return [];
    const q = search.trim().toLowerCase();
    return allCandidateIssues.filter((iss) => {
      if (!q) return true;
      return (
        iss.itemDescription.toLowerCase().includes(q) ||
        iss.job.toLowerCase().includes(q)
      );
    });
  }, [allCandidateIssues, trackFilter, search]);

  const calculatedTotal = useMemo(() => {
    const doSum = allCandidateDos
      .filter((d) => selectedDoIds.has(d.id))
      .reduce((sum, d) => sum + getDoDeductTotal(d), 0);
    const issueSum = allCandidateIssues
      .filter((iss) => selectedIssueIds.has(iss.id))
      .reduce((sum, iss) => sum + Number(iss.deductAmountInclVat || 0), 0);
    return round2(doSum + issueSum);
  }, [allCandidateDos, allCandidateIssues, selectedDoIds, selectedIssueIds]);

  const agreedTotalNum =
    agreedTotalInput.trim() !== '' && Number.isFinite(Number(agreedTotalInput))
      ? round2(Math.max(0, Number(agreedTotalInput)))
      : calculatedTotal;
  const diffAmount = round2(agreedTotalNum - calculatedTotal);

  const stoneShortAlerts = useMemo(
    () =>
      allCandidateDos.filter(
        (d) => selectedDoIds.has(d.id) && isStoneWeightShortAlert(d)
      ),
    [allCandidateDos, selectedDoIds]
  );

  const handleToggleDo = (id: string) => {
    setErrorMsg('');
    setInfoMsg('');
    setSelectedDoIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (isEditMode && agreedTotalInput !== '') {
      // Keep manual input if user intentionally overrode it? Better: if agreed was matching old calc, reset to track auto calc cleanly.
      setAgreedTotalInput('');
    }
  };

  const handleToggleIssue = (id: string) => {
    setErrorMsg('');
    setInfoMsg('');
    setSelectedIssueIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (isEditMode && agreedTotalInput !== '') {
      setAgreedTotalInput('');
    }
  };

  const handleSelectAll = () => {
    setErrorMsg('');
    setInfoMsg('');
    setSelectedDoIds(new Set(allCandidateDos.map((d) => d.id)));
    setSelectedIssueIds(new Set(allCandidateIssues.map((iss) => iss.id)));
    setAgreedTotalInput('');
  };

  const handleClearAll = () => {
    setErrorMsg('');
    setInfoMsg('');
    setSelectedDoIds(new Set());
    setSelectedIssueIds(new Set());
    setAgreedTotalInput('');
  };

  const handleAutoFitHeadroom = () => {
    if (recommendedMaxTotal === undefined) return;
    setErrorMsg('');
    setInfoMsg('');
    const budget = round2(Math.max(0, recommendedMaxTotal));
    type PoolItem =
      | { kind: 'do'; id: string; date: string; amount: number }
      | { kind: 'issue'; id: string; date: string; amount: number };

    const pool: PoolItem[] = [
      ...allCandidateDos.map((d) => ({
        kind: 'do' as const,
        id: d.id,
        date: d.deliveryDate,
        amount: getDoDeductTotal(d),
      })),
      ...allCandidateIssues.map((iss) => ({
        kind: 'issue' as const,
        id: iss.id,
        date: iss.issueDate,
        amount: round2(Number(iss.deductAmountInclVat || 0)),
      })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    let running = 0;
    const nextDos = new Set<string>();
    const nextIssues = new Set<string>();
    pool.forEach((item) => {
      if (round2(running + item.amount) <= budget + 0.01) {
        running = round2(running + item.amount);
        if (item.kind === 'do') nextDos.add(item.id);
        else nextIssues.add(item.id);
      }
    });

    setSelectedDoIds(nextDos);
    setSelectedIssueIds(nextIssues);
    setAgreedTotalInput('');

    const count = nextDos.size + nextIssues.size;
    if (count === 0) {
      setInfoMsg(
        `ค่างวดคงเหลือ (${formatCurrency(budget, true)}) น้อยกว่าบิลค้างแต่ละใบ จึงยังเลือกอัตโนมัติไม่ได้`
      );
    } else {
      setInfoMsg(
        `เลือกอัตโนมัติ ${count} รายการ รวม ${formatCurrency(running, true)} เพื่อไม่ให้ยอดจ่ายงวดนี้ติดลบ (รายการที่เหลือจะคงค้างไว้หักงวดถัดไป)`
      );
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (selectedDoIds.size === 0 && selectedIssueIds.size === 0) {
      setErrorMsg('กรุณาเลือกรายการ DO หรือเบิกคลังอย่างน้อย 1 รายการ');
      return;
    }
    const chosenDos = allCandidateDos.filter((d) => selectedDoIds.has(d.id));
    const chosenIssues = allCandidateIssues.filter((iss) => selectedIssueIds.has(iss.id));
    const resolvedTrack = resolveDeductMaterialTrack(chosenDos, chosenIssues);

    const saved = onSaveDeductDoc({
      id: editingDedDoc?.id,
      projectId: project.id,
      docNo: currentDocNo,
      materialTrack: resolvedTrack,
      contractor: contractor.trim(),
      targetPayeeName: selectedTargetPayee?.payeeName?.trim() || undefined,
      targetPayeeTaxId: normalizeTaxIdDigits(selectedTargetPayee?.payeeTaxId) || undefined,
      deductPeriod: deductPeriod.trim() || DEFAULT_PENDING_DEDUCT_PERIOD,
      deductDate: deductDate || getTodayIso(),
      agreedTotal: agreedTotalNum,
      calculatedTotal,
      diffAmount,
      deliveryOrderIds: chosenDos.map((d) => d.id),
      materialIssueIds: chosenIssues.map((iss) => iss.id),
      status: 'VERIFIED',
      createdByRole: editingDedDoc?.createdByRole || 'office',
      attachmentDataUrl,
      attachmentName,
      notes: notes.trim(),
    });

    if (!saved) {
      setErrorMsg('ไม่สามารถบันทึกใบหักผู้รับเหมาได้ กรุณาตรวจสอบสถานะโครงการหรือเอกสาร');
      return;
    }
    onSaved(saved);
  };

  const totalSelectable = allCandidateDos.length + allCandidateIssues.length;
  const totalSelectedCount = selectedDoIds.size + selectedIssueIds.size;

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[92vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden text-xs"
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-rose-500/20 border border-rose-400/30 flex items-center justify-center shrink-0">
              <PackageMinus className="w-4 h-4 text-rose-300" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold truncate">
                  {isEditMode
                    ? `แก้ไขรายการในใบหักผู้รับเหมา ${currentDocNo}`
                    : `สร้างใบหักผู้รับเหมา (DED) ลัดในหน้า IPC`}
                </h3>
                <span className="px-2 py-0.5 rounded bg-white/10 font-mono text-[11px] font-semibold">
                  {currentDocNo}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 truncate">
                ผู้รับเหมา: <strong className="text-white">{contractor}</strong> ·
                เลือกเฉพาะบิลที่ต้องการหักในงวดนี้ (บิลที่ไม่ได้เลือกจะยังคงค้างไว้หักงวดถัดไปได้)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 shrink-0"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSave} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {/* Toolbar: Filter + Smart Selection */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'ALL', label: `ทุกหมวด (${totalSelectable})` },
                    {
                      id: 'concrete',
                      label: `คอนกรีต (${allCandidateDos.filter((d) => d.materialTrack === 'concrete').length})`,
                    },
                    {
                      id: 'general',
                      label: `วัสดุทั่วไป/คลัง (${
                        allCandidateDos.filter((d) => d.materialTrack === 'general').length +
                        allCandidateIssues.length
                      })`,
                    },
                    {
                      id: 'stone',
                      label: `หิน-ทราย (${allCandidateDos.filter((d) => d.materialTrack === 'stone').length})`,
                    },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTrackFilter(t.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                      trackFilter === t.id
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'text-slate-600 hover:bg-white hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {recommendedMaxTotal !== undefined && recommendedMaxTotal > 0 && (
                  <button
                    type="button"
                    onClick={handleAutoFitHeadroom}
                    title="เลือกเฉพาะบิลเก่าสุดให้ยอดรวมไม่เกินค่างวดคงเหลือ"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-md"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>เลือกพอดีค่างวด ({formatCurrency(recommendedMaxTotal)})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="px-2.5 py-1 text-[11px] font-medium bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 rounded-md"
                >
                  เลือกทั้งหมด
                </button>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="px-2.5 py-1 text-[11px] font-medium bg-white border border-slate-300 hover:bg-slate-100 text-slate-600 rounded-md"
                >
                  ล้าง
                </button>
              </div>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาเลขเอกสารรับ-เบิกวัสดุ (DO), หน้างาน หรือรายการวัสดุ..."
                className="w-full h-8.5 pl-8 pr-3 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>

            {infoMsg && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{infoMsg}</span>
              </div>
            )}

            {stoneShortAlerts.length > 0 && (
              <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-lg text-[11px] text-amber-950 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  พบรายการหิน-ทรายที่มี <strong>น้ำหนักตราชั่งสั้นผิดปกติ</strong> จำนวน{' '}
                  {stoneShortAlerts.length} ใบ ({stoneShortAlerts.map((d) => d.receiptNo).join(', ')})
                </span>
              </div>
            )}

            {/* Candidate Items Table */}
            {visibleDos.length === 0 && visibleIssues.length === 0 ? (
              <div className="p-8 text-center text-slate-500 bg-slate-50 border border-slate-200 rounded-xl">
                ไม่พบรายการ DO หรือใบเบิกคลังที่พร้อมหักในเงื่อนไขที่เลือก
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-slate-600 z-10">
                    <tr>
                      <th className="px-3 py-2 w-9 text-center">เลือก</th>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">วันที่ / เลขที่</th>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">หมวด</th>
                      <th className="px-3 py-2 font-semibold">รายการวัสดุ / หน้างาน</th>
                      <th className="px-3 py-2 font-semibold text-right whitespace-nowrap">จำนวน</th>
                      <th className="px-3 py-2 font-semibold text-right whitespace-nowrap">
                        ยอดหัก (รวม VAT)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {visibleDos.map((d) => {
                      const checked = selectedDoIds.has(d.id);
                      const dedAmt = getDoDeductTotal(d);
                      const shortAlert = isStoneWeightShortAlert(d);
                      const firstLineDesc =
                        d.materialTrack === 'stone' && d.stoneInfo
                          ? d.stoneInfo.stoneType
                          : d.lines.map((l) => l.description).filter(Boolean).join(', ') || '-';
                      const unit =
                        d.materialTrack === 'stone' && d.stoneInfo
                          ? d.stoneInfo.unit || 'ตัน'
                          : d.lines[0]?.unit || '';
                      return (
                        <tr
                          key={d.id}
                          onClick={() => handleToggleDo(d.id)}
                          className={`cursor-pointer transition-colors ${
                            checked ? 'bg-rose-50/50 hover:bg-rose-50' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleDo(d.id)}
                              className="rounded border-slate-300 text-rose-700"
                            />
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <div className="font-mono font-semibold text-slate-900">
                              <DocRefBadge kind="do" docNo={d.receiptNo} docId={d.id} />
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {formatThaiDate(d.deliveryDate)}
                            </div>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className={`inline-flex px-1.5 py-0.5 rounded border text-[10px] font-medium ${TRACK_BADGE_CLASSES[d.materialTrack]}`}
                            >
                              {TRACK_LABELS[d.materialTrack]}
                            </span>
                            {shortAlert && (
                              <span className="ml-1 inline-flex px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                                น้ำหนักสั้น
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <div className="text-slate-900 line-clamp-1">{firstLineDesc}</div>
                            <div className="text-[10px] text-slate-500">
                              หน้างาน: {d.job || '-'} · ผู้ขาย: {d.supplier}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap text-slate-700">
                            {formatNumber(getDoTotalQty(d))} {unit}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap font-semibold text-rose-800">
                            {formatCurrency(dedAmt)}
                          </td>
                        </tr>
                      );
                    })}

                    {visibleIssues.map((iss) => {
                      const checked = selectedIssueIds.has(iss.id);
                      const srcDo = deliveryOrders.find(
                        (d) => d.id === iss.deliveryOrderId
                      );
                      return (
                        <tr
                          key={iss.id}
                          onClick={() => handleToggleIssue(iss.id)}
                          className={`cursor-pointer transition-colors ${
                            checked ? 'bg-rose-50/50 hover:bg-rose-50' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleIssue(iss.id)}
                              className="rounded border-slate-300 text-rose-700"
                            />
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <div className="font-mono font-semibold text-slate-900">
                              {srcDo?.receiptNo || 'เบิกคลัง'}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {formatThaiDate(iss.issueDate)}
                              {srcDo?.orderNo ? ` · PO ${srcDo.orderNo}` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span className="inline-flex px-1.5 py-0.5 rounded border text-[10px] font-medium bg-violet-50 text-violet-800 border-violet-200">
                              เบิกคลัง
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            <div className="text-slate-900">{iss.itemDescription}</div>
                            <div className="text-[10px] text-slate-500">
                              หน้างาน: {iss.job || '-'}
                              {iss.kmRange ? ` · ${iss.kmRange}` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap text-slate-700">
                            {formatNumber(iss.issuedQty)} {iss.unit}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap font-semibold text-rose-800">
                            {formatCurrency(iss.deductAmountInclVat)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Metadata + Agreed Total Override + Attachment */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  งวดงานที่หัก (ตีงวดจริงเมื่ออนุมัติ IPC)
                </label>
                <input
                  type="text"
                  value={deductPeriod}
                  onChange={(e) => setDeductPeriod(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  หากลบแบบร่าง IPC ใบ DED นี้จะยังคงอยู่ในสถานะ "{DEFAULT_PENDING_DEDUCT_PERIOD}"
                </p>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">วันที่ตัดหัก</label>
                <input
                  type="date"
                  value={deductDate}
                  onChange={(e) => setDeductDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-slate-700">
                    ยอดหักตกลงจริง (บาท)
                  </label>
                  {agreedTotalInput.trim() !== '' && (
                    <button
                      type="button"
                      onClick={() => setAgreedTotalInput('')}
                      className="text-[10px] text-blue-700 hover:underline"
                    >
                      ใช้ยอดระบบ
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={agreedTotalInput}
                  placeholder={calculatedTotal.toFixed(2)}
                  onChange={(e) => setAgreedTotalInput(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono text-right font-semibold text-rose-800 bg-white"
                />
                <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                  <span>ยอดคำนวณระบบ: {formatCurrency(calculatedTotal)}</span>
                  {Math.abs(diffAmount) > 0.009 && (
                    <span
                      className={`font-semibold ${
                        diffAmount < 0 ? 'text-amber-700' : 'text-rose-700'
                      }`}
                    >
                      ต่าง {diffAmount > 0 ? '+' : ''}
                      {formatCurrency(diffAmount)}
                    </span>
                  )}
                </div>
              </div>

              {authorizedPayees.length > 0 && (
                <div className="md:col-span-3">
                  <label className="block font-medium text-slate-700 mb-1">
                    ระบุผู้รับเงินที่ถูกหักในใบ DED นี้ (เฉพาะกรณี 1 สัญญามีผู้รับเงินหลายคน)
                  </label>
                  <select
                    value={selectedTargetPayeeKey}
                    onChange={(e) => setSelectedTargetPayeeKey(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">
                      -- ไม่เจาะจงผู้รับเงิน (หักได้ในงวดของผู้รับเงินทุกคนในสัญญานี้) --
                    </option>
                    {authorizedPayees.map((ap) => {
                      const val = `${normalizePartnerKey(ap.payeeName)}::${normalizeTaxIdDigits(
                        ap.payeeTaxId
                      )}`;
                      return (
                        <option key={ap.id} value={val}>
                          หักเฉพาะ: {ap.payeeName}
                          {ap.payeeTaxId ? ` (Tax ID: ${ap.payeeTaxId})` : ''}
                          {ap.isPrimary ? ' [ผู้รับจ้างหลัก]' : ' [ผู้รับเงินร่วม]'}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              <div className="md:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">หมายเหตุใบหักผู้รับเหมา (DED)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="ระบุหมายเหตุ (ถ้ามี เช่น ปรับลดเศษ / ตกลงหักหน้างาน)"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div>
                <CompactDocAttachField
                  label="แนบสแกนใบหักผู้รับเหมา (DED) (ถ้ามี)"
                  dataUrl={attachmentDataUrl}
                  fileName={attachmentName}
                  onChange={(dataUrl, fileName) => {
                    setAttachmentDataUrl(dataUrl);
                    setAttachmentName(fileName);
                  }}
                />
              </div>
            </div>

            {errorMsg && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 font-medium">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="text-xs text-slate-700">
              เลือกแล้ว <strong className="font-mono">{totalSelectedCount}</strong> /{' '}
              {totalSelectable} รายการ · ยอดหักสุทธิ:{' '}
              <strong className="font-mono text-sm text-rose-800">
                -{formatCurrency(agreedTotalNum, true)}
              </strong>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={totalSelectedCount === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-40"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {isEditMode
                    ? 'บันทึกการแก้ไขใบ DED & อัปเดตใน IPC'
                    : 'สร้างใบ DED & ดึงเข้า IPC นี้ทันที'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
