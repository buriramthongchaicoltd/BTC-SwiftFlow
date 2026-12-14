import { useState, useMemo, useEffect } from 'react';
import { Disbursement } from '../types';
import { compareDisbursementsDesc } from '../utils/accounting';
import {
  DisbursementDateField,
  buildExportRangeTag,
  filterDisbursementsByDateRange,
  getDatePresetRange,
  getNormalizedDisbursementItems
} from '../utils/disbursementExport';
import { Calendar, Check, ChevronDown, Download, FileSpreadsheet, Layers, X } from 'lucide-react';

interface DisbursementCSVExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  allDisbursements: Disbursement[];
  filteredDisbursements: Disbursement[];
  title: string;
  subtitle?: string;
  defaultDateField?: DisbursementDateField;
  showTodayPreset?: boolean;
  onExport: (params: {
    format: 'wide' | 'itemized';
    candidates: Disbursement[];
    maxItemsPerDoc: number;
    rangeTag: string;
  }) => void;
}

export function DisbursementCSVExportModal({
  isOpen,
  onClose,
  allDisbursements,
  filteredDisbursements,
  title,
  subtitle = 'เลือกรูปแบบคอลัมน์รายการย่อยและกำหนดช่วงวันที่ที่ต้องการส่งออก',
  defaultDateField = 'entryDate',
  showTodayPreset = false,
  onExport
}: DisbursementCSVExportModalProps) {
  const [exportFormat, setExportFormat] = useState<'wide' | 'itemized'>('wide');
  const [exportDateField, setExportDateField] = useState<DisbursementDateField>(defaultDateField);
  const [exportStartDate, setExportStartDate] = useState('');
  const [exportEndDate, setExportEndDate] = useState('');
  const [exportScope, setExportScope] = useState<'filtered' | 'all'>('filtered');

  useEffect(() => {
    if (isOpen) {
      setExportDateField(defaultDateField);
    }
  }, [isOpen, defaultDateField]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const isInvalidDateRange = Boolean(exportStartDate && exportEndDate && exportStartDate > exportEndDate);

  const exportCandidates = useMemo(() => {
    const baseList = exportScope === 'all'
      ? [...allDisbursements].sort(compareDisbursementsDesc)
      : filteredDisbursements;
    return filterDisbursementsByDateRange(baseList, exportDateField, exportStartDate, exportEndDate);
  }, [allDisbursements, filteredDisbursements, exportScope, exportDateField, exportStartDate, exportEndDate]);

  const previewStats = useMemo(() => {
    let totalLineItems = 0;
    let maxItemsPerDoc = 0;
    let totalNetAmount = 0;
    exportCandidates.forEach(d => {
      const normalized = getNormalizedDisbursementItems(d);
      totalLineItems += normalized.length;
      if (normalized.length > maxItemsPerDoc) {
        maxItemsPerDoc = normalized.length;
      }
      totalNetAmount += Number(d.totalAmount || 0);
    });
    return {
      docCount: exportCandidates.length,
      totalLineItems,
      maxItemsPerDoc: Math.max(1, maxItemsPerDoc),
      totalNetAmount
    };
  }, [exportCandidates]);

  if (!isOpen) return null;

  const formatMoney = (amount: number) =>
    amount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const applyPreset = (preset: 'all' | 'today' | 'this_month' | 'last_month' | 'this_year') => {
    const { startDate, endDate } = getDatePresetRange(preset);
    setExportStartDate(startDate);
    setExportEndDate(endDate);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dbm-csv-export-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh] motion-safe:animate-in fade-in zoom-in-95 duration-150">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#005aa9]/10 text-[#005aa9] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h3 id="dbm-csv-export-modal-title" className="text-sm font-bold text-slate-900">{title}</h3>
              <p className="text-[11px] text-slate-500">{subtitle}</p>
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

        <div className="p-5 space-y-5 overflow-y-auto text-xs text-slate-700">
          {/* 1. Export Format */}
          <div className="space-y-2">
            <div className="font-bold text-slate-800 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#005aa9]" />
              <span>1. เลือกรูปแบบการจัดเรียงรายการในไฟล์ CSV</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setExportFormat('wide')}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                  exportFormat === 'wide'
                    ? 'bg-blue-50/80 border-[#005aa9] ring-1 ring-[#005aa9] text-slate-900'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-bold text-xs text-slate-900">แบบที่ 1 · 1 ใบ = 1 แถว (ขยายแนวนอน)</span>
                  <span className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                    exportFormat === 'wide' ? 'border-[#005aa9] bg-[#005aa9] text-white' : 'border-slate-300'
                  }`}>
                    {exportFormat === 'wide' && <Check className="w-2.5 h-2.5" />}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  เรียงคอลัมน์ <span className="font-mono text-slate-800">รายการ N | จำนวน N | ราคา/หน่วย N</span> ต่อกันในแถวเดียว แล้วสรุปยอดสุทธิและข้อมูลจ่ายเงินไว้ท้ายสุด ดูง่าย ไม่รกตา
                </p>
              </button>

              <button
                type="button"
                onClick={() => setExportFormat('itemized')}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                  exportFormat === 'itemized'
                    ? 'bg-blue-50/80 border-[#005aa9] ring-1 ring-[#005aa9] text-slate-900'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-bold text-xs text-slate-900">แบบที่ 2 · 1 รายการย่อย = 1 แถว</span>
                  <span className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                    exportFormat === 'itemized' ? 'border-[#005aa9] bg-[#005aa9] text-white' : 'border-slate-300'
                  }`}>
                    {exportFormat === 'itemized' && <Check className="w-2.5 h-2.5" />}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  แยกบรรทัดทุกรายการย่อย (<span className="font-mono text-slate-800">ลำดับ | รายการ | จำนวน | ราคา/หน่วย | จำนวนเงิน</span>) เหมาะสำหรับทำ Pivot / ค้นหา / สรุปยอดรายสินค้าใน Excel (ใส่ยอดรวมใบเฉพาะแถวแรกกันนับซ้ำ)
                </p>
              </button>
            </div>
          </div>

          {/* 2. Date Range */}
          <div className="space-y-2.5 pt-3 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#005aa9]" />
                <span>2. กำหนดช่วงวันที่ส่งออก</span>
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => applyPreset('all')}
                  className={`px-2 py-1 rounded text-[11px] font-medium border cursor-pointer transition-colors ${
                    !exportStartDate && !exportEndDate
                      ? 'bg-[#005aa9] text-white border-[#005aa9]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  ทุกช่วงเวลา
                </button>
                {showTodayPreset && (
                  <button
                    type="button"
                    onClick={() => applyPreset('today')}
                    className="px-2 py-1 rounded text-[11px] font-medium bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer"
                  >
                    วันนี้
                  </button>
                )}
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">อ้างอิงตามวันที่</label>
                <div className="relative">
                  <select
                    value={exportDateField}
                    onChange={(e) => setExportDateField(e.target.value as DisbursementDateField)}
                    aria-label="อ้างอิงตามวันที่"
                    className="appearance-none w-full pl-2.5 pr-7 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 cursor-pointer"
                  >
                    <option value="entryDate">วันที่ลงข้อมูล (ออกใบเบิก)</option>
                    <option value="dueDate">วันครบกำหนดจ่าย</option>
                    <option value="paymentDate">วันที่จ่ายเงินจริง</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">ตั้งแต่วันที่</label>
                <input
                  type="date"
                  value={exportStartDate}
                  onChange={(e) => setExportStartDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">ถึงวันที่</label>
                <input
                  type="date"
                  value={exportEndDate}
                  onChange={(e) => setExportEndDate(e.target.value)}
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

          {/* 3. Scope Selection & Live Summary */}
          <div className="space-y-2.5 pt-3 border-t border-slate-200">
            <div className="font-bold text-slate-800">3. ขอบเขตข้อมูลที่นำมาส่งออก</div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setExportScope('filtered')}
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                  exportScope === 'filtered'
                    ? 'bg-blue-50/80 border-[#005aa9] text-[#005aa9] font-semibold'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                ตามตัวกรองหน้าจอปัจจุบัน ({filteredDisbursements.length} ใบ)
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
                เอกสารทั้งหมดในระบบ ({allDisbursements.length} ใบ)
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-[11px] text-slate-500">สรุปข้อมูลที่จะส่งออก</div>
                <div className="text-xs font-bold text-slate-900 font-mono tabular-nums">
                  {previewStats.docCount} ใบ · {previewStats.totalLineItems} รายการย่อย
                  {exportFormat === 'wide' && previewStats.docCount > 0 && (
                    <span className="font-sans font-normal text-slate-600">
                      {' '}(สูงสุด {previewStats.maxItemsPerDoc} ชุดรายการ/ใบ)
                    </span>
                  )}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-slate-500">ยอดสุทธิรวม</div>
                <div className="text-sm font-bold text-[#009540] font-mono tabular-nums">
                  {formatMoney(previewStats.totalNetAmount)} บาท
                </div>
              </div>
            </div>

            {!isInvalidDateRange && previewStats.docCount === 0 && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
                ไม่พบเอกสารในช่วงวันที่และเงื่อนไขที่เลือก กรุณาปรับช่วงวันที่หรือเลือก "ทุกช่วงเวลา"
              </div>
            )}
          </div>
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
            disabled={isInvalidDateRange || previewStats.docCount === 0}
            onClick={() => {
              onExport({
                format: exportFormat,
                candidates: exportCandidates,
                maxItemsPerDoc: previewStats.maxItemsPerDoc,
                rangeTag: buildExportRangeTag(exportStartDate, exportEndDate)
              });
              onClose();
            }}
            className="min-h-[36px] px-4 py-1.5 bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>ดาวน์โหลด CSV ({previewStats.docCount} ใบ)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
