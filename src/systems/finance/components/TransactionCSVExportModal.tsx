import { useState, useMemo, useEffect } from 'react';
import { Transaction } from '../types';
import {
  buildExportRangeTag,
  filterTransactionsByDateRange,
  getDatePresetRange
} from '../utils/disbursementExport';
import { Calendar, Download, FileSpreadsheet, X } from 'lucide-react';

interface TransactionCSVExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  allTransactions: Transaction[];
  scopedTransactions?: Transaction[];
  scopeLabel?: string;
  onExport: (transactionsToExport: Transaction[], rangeTag: string) => void;
}

export function TransactionCSVExportModal({
  isOpen,
  onClose,
  allTransactions,
  scopedTransactions,
  scopeLabel,
  onExport
}: TransactionCSVExportModalProps) {
  const hasScopedList = Boolean(scopedTransactions);
  const [exportScope, setExportScope] = useState<'scoped' | 'all'>(hasScopedList ? 'scoped' : 'all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [excludeVoided, setExcludeVoided] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setExportScope(scopedTransactions ? 'scoped' : 'all');
    }
  }, [isOpen, scopedTransactions]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const isInvalidDateRange = Boolean(startDate && endDate && startDate > endDate);

  const exportCandidates = useMemo(() => {
    const baseList = exportScope === 'scoped' && scopedTransactions ? scopedTransactions : allTransactions;
    const filteredByVoid = excludeVoided
      ? baseList.filter(t => !t.voidedAt && !t.reversedFromId)
      : baseList;
    return filterTransactionsByDateRange(filteredByVoid, startDate, endDate);
  }, [allTransactions, scopedTransactions, exportScope, excludeVoided, startDate, endDate]);

  const previewStats = useMemo(() => {
    let totalDebit = 0;
    let totalCredit = 0;
    exportCandidates.forEach(t => {
      totalDebit += Number(t.debit || 0);
      totalCredit += Number(t.credit || 0);
    });
    return {
      count: exportCandidates.length,
      totalDebit,
      totalCredit
    };
  }, [exportCandidates]);

  if (!isOpen) return null;

  const formatMoney = (amount: number) =>
    amount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const applyPreset = (preset: 'all' | 'this_month' | 'last_month' | 'this_year') => {
    const range = getDatePresetRange(preset);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-csv-export-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] motion-safe:animate-in fade-in zoom-in-95 duration-150">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#009540]/10 text-[#009540] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h3 id="tx-csv-export-modal-title" className="text-sm font-bold text-slate-900">ส่งออกสมุดบัญชีรายรับ–รายจ่าย (CSV)</h3>
              <p className="text-[11px] text-slate-500">เลือกช่วงวันที่และขอบเขตรายการเดินบัญชีที่ต้องการส่งออก</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 inline-flex items-center justify-center text-slate-500 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
            aria-label="ปิดหน้าต่างส่งออก CSV"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs text-slate-700">
          {/* Date Range */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#005aa9]" />
                <span>ช่วงวันที่รายการบัญชี</span>
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => applyPreset('all')}
                  className={`px-2 py-1 rounded text-[11px] font-medium border cursor-pointer transition-colors ${
                    !startDate && !endDate
                      ? 'bg-[#005aa9] text-white border-[#005aa9]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  ทุกช่วงเวลา
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('this_month')}
                  className="px-2 py-1 rounded text-[11px] font-medium bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer"
                >
                  เดือนนี้
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('last_month')}
                  className="px-2 py-1 rounded text-[11px] font-medium bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer"
                >
                  เดือนที่แล้ว
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('this_year')}
                  className="px-2 py-1 rounded text-[11px] font-medium bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer"
                >
                  ปีนี้
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">ตั้งแต่วันที่</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">ถึงวันที่</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                />
              </div>
            </div>

            {isInvalidDateRange && (
              <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-medium">
                ช่วงวันที่ไม่ถูกต้อง: วันเริ่มต้นต้องไม่มากกว่าวันสิ้นสุด
              </div>
            )}
          </div>

          {/* Scope if coming from scoped view */}
          {hasScopedList && scopedTransactions && (
            <div className="space-y-2 pt-3 border-t border-slate-200">
              <div className="font-bold text-slate-800">ขอบเขตข้อมูล</div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setExportScope('scoped')}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                    exportScope === 'scoped'
                      ? 'bg-blue-50/80 border-[#005aa9] text-[#005aa9] font-semibold'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  ตามตัวกรอง{scopeLabel ? ` (${scopeLabel})` : ''} · {scopedTransactions.length} รายการ
                </button>
                <button
                  type="button"
                  onClick={() => setExportScope('all')}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                    exportScope === 'all'
                      ? 'bg-blue-50/80 border-[#005aa9] text-[#005aa9] font-semibold'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  สมุดบัญชีทั้งหมดในระบบ ({allTransactions.length} รายการ)
                </button>
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 pt-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={excludeVoided}
              onChange={(e) => setExcludeVoided(e.target.checked)}
              className="rounded border-slate-300 text-[#005aa9] focus:ring-[#005aa9]"
            />
            <span className="text-xs text-slate-700 font-medium">ตัดรายการที่ถูกยกเลิก / กลับบัญชี (Void &amp; REV) ออก</span>
          </label>

          {/* Live Summary */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-slate-500">จำนวนรายการที่จะส่งออก</div>
              <div className="text-sm font-bold text-slate-900 font-mono tabular-nums">
                {previewStats.count} รายการ
              </div>
            </div>
            <div className="flex items-center gap-4 text-right font-mono tabular-nums">
              <div>
                <div className="text-[10px] font-sans text-slate-500">รวมรายรับ (Dr.)</div>
                <div className="text-xs font-bold text-[#009540]">{formatMoney(previewStats.totalDebit)}</div>
              </div>
              <div>
                <div className="text-[10px] font-sans text-slate-500">รวมรายจ่าย (Cr.)</div>
                <div className="text-xs font-bold text-rose-600">{formatMoney(previewStats.totalCredit)}</div>
              </div>
            </div>
          </div>

          {!isInvalidDateRange && previewStats.count === 0 && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
              ไม่พบรายการบัญชีในช่วงวันที่ที่เลือก
            </div>
          )}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] px-3.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            disabled={isInvalidDateRange || previewStats.count === 0}
            onClick={() => {
              onExport(exportCandidates, buildExportRangeTag(startDate, endDate));
              onClose();
            }}
            className="min-h-[36px] px-4 py-1.5 bg-[#009540] hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <Download className="w-3.5 h-3.5" />
            <span>ดาวน์โหลด CSV ({previewStats.count} รายการ)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
