import { useState, useEffect, FormEvent } from 'react';
import { Disbursement } from '../types';
import { X, Clock, AlertTriangle, AlertCircle, Lock } from 'lucide-react';
import { formatCurrency, formatDisbursementItemsSummary } from '../utils/accounting';
import { formatThaiDateDisplay, tryParseToIsoYmd } from '../services/btcFlowWorkspaceService';
import { getActiveUserName, useActiveUser } from '../services/userService';

interface RescheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  disbursement: Disbursement | null;
  onConfirmReschedule: (
    id: string, 
    newDueDate: string, 
    reason: string, 
    rescheduledBy: string
  ) => void;
}

export function RescheduleModal({
  isOpen,
  onClose,
  disbursement,
  onConfirmReschedule
}: RescheduleModalProps) {
  const { activeUserName } = useActiveUser();
  const lockedOfficerName = (activeUserName || getActiveUserName() || '').trim();
  const [newDueDate, setNewDueDate] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && disbursement) {
      setNewDueDate('');
      setReason('');
      setFormError(null);
    }
  }, [isOpen, disbursement?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !disbursement) return null;

  const currentDue = disbursement.dueDate || disbursement.entryDate;
  const currentDueIso = tryParseToIsoYmd(currentDue) || '';

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!newDueDate) {
      setFormError('กรุณาเลือกกำหนดจ่ายเงินใหม่');
      return;
    }
    if (currentDueIso && newDueDate === currentDueIso) {
      setFormError('กำหนดจ่ายใหม่ต้องต่างจากกำหนดจ่ายเดิม');
      return;
    }
    if (!reason.trim()) {
      setFormError('กรุณาระบุเหตุผลในการขอเลื่อนกำหนดจ่าย');
      return;
    }
    if (!lockedOfficerName) {
      setFormError('ไม่พบบัญชีผู้ใช้งานที่เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
      return;
    }

    onConfirmReschedule(
      disbursement.id,
      newDueDate,
      reason.trim(),
      lockedOfficerName
    );
    onClose();
  };

  const presetReasons = [
    'รอตรวจรับงานหน้างานงวดถัดไป',
    'รอเอกสาร/ใบกำกับภาษี-ใบเสร็จตัวจริง',
    'รอผลทดสอบวัสดุ/BOQ หน้างาน',
    'จัดสรรรอบเงินสดจ่ายประจำสัปดาห์',
    'คู่ค้าขอปรับงวดส่งมอบของ'
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reschedule-modal-title"
    >
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="bg-amber-500 text-white px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 rounded-lg bg-amber-600/60 shrink-0">
              <Clock className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <h3 id="reschedule-modal-title" className="text-sm font-bold leading-tight">เลื่อนกำหนดจ่ายเงิน (Reschedule)</h3>
              <p className="text-[11px] text-amber-100 font-mono truncate">
                {disbursement.dbmNo} &bull; {disbursement.payeeName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Form */}
        <form onSubmit={handleSubmit} className="p-4 space-y-3.5 text-xs">
          
          {/* Summary Banner */}
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-slate-500 block text-[11px]">ยอดเงินสุทธิ</span>
                <span className="text-sm font-bold font-mono text-[#005aa9]">
                  {formatCurrency(disbursement.totalAmount)}
                </span>
              </div>
              <div className="text-right min-w-0">
                <span className="text-slate-500 block text-[11px]">โครงการ</span>
                <span className="font-semibold text-slate-800 truncate max-w-[190px] block" title={disbursement.project}>
                  {disbursement.project || '-'}
                </span>
              </div>
            </div>
            <div className="pt-1.5 border-t border-slate-200/80 text-[11px] text-slate-700">
              <span className="text-slate-500">รายการค่าใช้จ่าย: </span>
              <strong className="font-semibold text-slate-900">{formatDisbursementItemsSummary(disbursement, 3)}</strong>
            </div>
          </div>

          {/* Date Comparison */}
          <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-amber-50/70 border border-amber-200">
            <div>
              <label className="text-amber-800 font-semibold block mb-1 text-[11px]">
                กำหนดจ่ายเดิม
              </label>
              <div className="font-mono text-xs font-bold text-slate-700 bg-white px-2 py-1.5 rounded border border-amber-200">
                {formatThaiDateDisplay(currentDue, 'ไม่ได้ระบุ')}
              </div>
            </div>

            <div>
              <label className="text-amber-900 font-bold block mb-1 text-[11px] flex items-center gap-1">
                <span>กำหนดจ่ายใหม่</span>
                <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                required
                value={newDueDate}
                onChange={(e) => {
                  setNewDueDate(e.target.value);
                  setFormError(null);
                }}
                className="w-full px-2 py-1.5 rounded border border-amber-300 bg-white font-mono text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* Reason */}
          <div>
            <label className="text-slate-700 font-bold block mb-1 text-[11px] flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              <span>เหตุผลที่เลื่อนกำหนดจ่าย *</span>
            </label>
            <textarea
              required
              rows={2}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setFormError(null);
              }}
              placeholder="ระบุเหตุผล เช่น รอเอกสารใบแจ้งหนี้ตัวจริง หรือเลื่อนตามรอบเงินสด..."
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            
            {/* Quick Reason Chips */}
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {presetReasons.map((preset) => (
                <button
                  type="button"
                  key={preset}
                  onClick={() => {
                    setReason(preset);
                    setFormError(null);
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-amber-100 text-slate-700 hover:text-amber-900 text-[11px] font-medium transition-colors cursor-pointer border border-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/40"
                >
                  + {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Rescheduled By (Locked to Active User) */}
          <div>
            <label htmlFor="reschedule-officer-name" className="text-slate-700 font-semibold mb-1 text-[11px] flex items-center gap-1">
              <Lock className="w-3 h-3 text-slate-400 shrink-0" />
              <span>ผู้ดำเนินการเลื่อน (ล็อกตามบัญชีที่เข้าสู่ระบบ)</span>
            </label>
            <input
              id="reschedule-officer-name"
              type="text"
              readOnly
              aria-readonly="true"
              tabIndex={-1}
              value={lockedOfficerName}
              placeholder="ไม่พบบัญชีผู้ใช้งาน"
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-100 text-xs font-medium text-slate-700 cursor-not-allowed focus:outline-none"
            />
          </div>

          {formError && (
            <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Actions */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 min-h-[36px] rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="px-4 py-2 min-h-[36px] rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/50"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>บันทึกการเลื่อนจ่าย</span>
            </button>
          </div>

        </form>
      </div>
    </div>
  );
}
