import React from 'react';
import { Calendar, CheckCircle2, AlertTriangle, ChevronDown } from 'lucide-react';
import { CandidatePlanMatch, PlanLinkMode } from '../utils/planForecastUtils';
import { formatCurrency } from '../utils/accounting';
import { formatThaiDateDisplay } from '../services/btcFlowWorkspaceService';

interface PlanLinkSelectorCardProps {
  entryType: 'expense' | 'income';
  matches: CandidatePlanMatch[];
  selectedPlanId: string;
  planLinkMode: PlanLinkMode;
  currentAmount: number;
  disabledReason?: string;
  onSelectPlan: (planId: string) => void;
  onChangeMode: (mode: PlanLinkMode) => void;
}

export function PlanLinkSelectorCard({
  entryType,
  matches,
  selectedPlanId,
  planLinkMode,
  currentAmount,
  disabledReason,
  onSelectPlan,
  onChangeMode
}: PlanLinkSelectorCardProps) {
  if (disabledReason) {
    return (
      <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
        <CheckCircle2 className="w-4 h-4 text-slate-400 shrink-0" />
        <span>{disabledReason}</span>
      </div>
    );
  }

  if (matches.length === 0 && !selectedPlanId) {
    return null;
  }

  const selectedMatch = matches.find(m => m.summary.task.id === selectedPlanId);
  const selectedSummary = selectedMatch?.summary;
  const planRemainingBefore = selectedSummary ? selectedSummary.remainingAmount : 0;
  const projectedRemainingAfter =
    selectedSummary && selectedSummary.originalAmount > 0
      ? Math.max(0, Number((planRemainingBefore - Math.max(0, currentAmount)).toFixed(2)))
      : 0;

  const isLinked = Boolean(selectedPlanId && selectedSummary);
  const modeActionLabel =
    entryType === 'income' ? 'ทยอยรับหลายครั้ง' : 'ทยอยเปิด DBM / จ่ายหลายใบ';

  return (
    <div
      className={`p-3.5 rounded-xl border space-y-3 transition-colors ${
        isLinked
          ? 'bg-blue-50/60 border-blue-200'
          : 'bg-amber-50/70 border-amber-200'
      }`}
    >
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="flex items-start gap-2 min-w-0">
          {isLinked ? (
            <Calendar className="w-4 h-4 text-[#005aa9] shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 text-xs">
            <div className={`font-bold ${isLinked ? 'text-[#005aa9]' : 'text-amber-900'}`}>
              {isLinked
                ? `เชื่อมโยงกับ${entryType === 'income' ? 'แผนรายรับ' : 'แผนรายจ่าย'}: ${selectedSummary!.task.title}`
                : `พบ${entryType === 'income' ? 'แผนรายรับ' : 'แผนรายจ่าย'}ค้างอยู่ ${matches.length} รายการ (เตือนกันลืม)`}
            </div>
            <div className="text-[11px] text-slate-600 mt-0.5">
              {isLinked
                ? 'ระบบจะปรับยอดแผนล่วงหน้าและป้องกันการนับยอดเบิ้ลในตาราง 12 เดือนให้อัตโนมัติ'
                : `เลือกรายการแผนด้านล่างหากรายการนี้เป็นส่วนหนึ่งของแผนที่วางไว้ เพื่อไม่ให้ยอดคาดการณ์เบิ้ลซ้ำ`}
            </div>
          </div>
        </div>
      </div>

      <div>
        <div className="relative">
          <select
            aria-label={entryType === 'income' ? 'เชื่อมโยงแผนรายรับล่วงหน้า' : 'เชื่อมโยงแผนรายจ่ายล่วงหน้า'}
            value={selectedPlanId}
            onChange={(e) => onSelectPlan(e.target.value)}
            className="w-full h-[38px] pl-3 pr-8 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] cursor-pointer"
          >
            <option value="">
              -- ไม่เชื่อมโยงแผน ({entryType === 'income' ? 'รายรับนอกแผน' : 'รายจ่ายนอกแผน'}) --
            </option>
            {matches.map(({ summary, matchTier }) => {
              const tierLabel = matchTier === 'project' ? '[ตรงโครงการ] ' : matchTier === 'company' ? '[บริษัทเดียวกัน] ' : '';
              const amtLabel =
                summary.originalAmount > 0
                  ? summary.allocatedAmount > 0
                    ? `คงเหลือ ${formatCurrency(summary.remainingAmount)} / แผน ${formatCurrency(summary.originalAmount)}`
                    : `แผน ${formatCurrency(summary.originalAmount)}`
                  : 'ไม่ระบุยอด';
              return (
                <option key={summary.task.id} value={summary.task.id}>
                  {tierLabel}
                  {summary.task.title} · ครบ {formatThaiDateDisplay(summary.dueIso, summary.dueIso)} · {amtLabel}
                </option>
              );
            })}
          </select>
          <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
        </div>
      </div>

      {isLinked && selectedSummary && (
        <div className="space-y-2.5 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label
              className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                planLinkMode === 'deduct_balance'
                  ? 'bg-white border-[#005aa9] ring-1 ring-[#005aa9]/20'
                  : 'bg-white/70 border-slate-200 hover:bg-white'
              }`}
            >
              <input
                type="radio"
                name={`plan-link-mode-${entryType}`}
                value="deduct_balance"
                checked={planLinkMode === 'deduct_balance'}
                onChange={() => onChangeMode('deduct_balance')}
                className="mt-0.5 accent-[#005aa9] cursor-pointer"
              />
              <div className="text-xs min-w-0">
                <div className="font-bold text-slate-900">หักยอดแผนคงเหลือ</div>
                <div className="text-[11px] text-slate-600">
                  กรณี{modeActionLabel} เก็บส่วนต่างไว้ในแผน
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                planLinkMode === 'close_plan'
                  ? 'bg-white border-[#009540] ring-1 ring-[#009540]/20'
                  : 'bg-white/70 border-slate-200 hover:bg-white'
              }`}
            >
              <input
                type="radio"
                name={`plan-link-mode-${entryType}`}
                value="close_plan"
                checked={planLinkMode === 'close_plan'}
                onChange={() => onChangeMode('close_plan')}
                className="mt-0.5 accent-[#009540] cursor-pointer"
              />
              <div className="text-xs min-w-0">
                <div className="font-bold text-slate-900">ปิดแผนนี้ทันที</div>
                <div className="text-[11px] text-slate-600">
                  ถือว่าจบแผนนี้ทั้งก้อน (แม้ยอดจริงไม่เท่าแผน)
                </div>
              </div>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-700 font-mono tabular-nums px-1">
            <span>
              แผนตั้งต้น: <strong className="text-slate-900">{formatCurrency(selectedSummary.originalAmount)}</strong>
            </span>
            {selectedSummary.allocatedAmount > 0 && (
              <span>
                ใช้แล้วก่อนหน้า: <strong className="text-slate-700">{formatCurrency(selectedSummary.allocatedAmount)}</strong>
              </span>
            )}
            <span>
              รายการนี้: <strong className="text-[#005aa9]">{formatCurrency(Math.max(0, currentAmount))}</strong>
            </span>
            <span>
              แผนคงเหลือหลังบันทึก:{' '}
              <strong className={planLinkMode === 'close_plan' || projectedRemainingAfter === 0 ? 'text-[#009540]' : 'text-amber-700'}>
                {planLinkMode === 'close_plan' ? '฿0.00 (ปิดแผน)' : formatCurrency(projectedRemainingAfter)}
              </strong>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
