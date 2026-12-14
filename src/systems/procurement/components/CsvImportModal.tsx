import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileUp, Info, X } from 'lucide-react';
import { CsvParseResult, downloadCsvWithBom } from '../utils/csvImportUtils';

export interface CsvPreviewColumn<T> {
  header: string;
  align?: 'left' | 'right' | 'center';
  render: (row: T) => React.ReactNode;
}

export interface CsvImportModeOption<T> {
  id: string;
  label: string;
  title: string;
  columnsLabel: string;
  sampleFilename: string;
  sampleCsv: string;
  placeholder?: string;
  parse: (rawText: string) => CsvParseResult<T>;
  previewColumns: CsvPreviewColumn<T>[];
  onConfirm: (rows: T[]) => void;
}

interface CsvImportModalProps {
  open: boolean;
  onClose: () => void;
  modes: CsvImportModeOption<any>[];
  initialModeId?: string;
}

export const CsvImportModal: React.FC<CsvImportModalProps> = ({
  open,
  onClose,
  modes,
  initialModeId,
}) => {
  const [selectedModeId, setSelectedModeId] = useState<string>(
    initialModeId || modes[0]?.id || ''
  );
  const [rawText, setRawText] = useState('');
  const [fileInputKey, setFileInputKey] = useState(0);

  React.useEffect(() => {
    if (open) {
      setSelectedModeId(initialModeId || modes[0]?.id || '');
      setRawText('');
      setFileInputKey((k) => k + 1);
    }
  }, [open, initialModeId, modes]);

  const activeMode = useMemo(
    () => modes.find((m) => m.id === selectedModeId) || modes[0],
    [modes, selectedModeId]
  );

  const parsed = useMemo(() => {
    if (!activeMode || !rawText.trim()) {
      return { rows: [], errors: [], warnings: [], totalInputRows: 0 };
    }
    return activeMode.parse(rawText);
  }, [activeMode, rawText]);

  if (!open || !activeMode) return null;

  const canConfirm = parsed.rows.length > 0 && parsed.errors.length === 0;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900">{activeMode.title}</h3>
            <p className="text-[11px] text-slate-500 mt-0.5 break-words">
              ลำดับคอลัมน์: <span className="font-mono text-slate-700">{activeMode.columnsLabel}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded shrink-0"
            aria-label="ปิดหน้าต่างนำเข้า"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher (if multiple modes provided, e.g. general DO vs general issues) */}
        {modes.length > 1 && (
          <div className="px-5 pt-3 pb-1 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center gap-1.5 shrink-0">
            {modes.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setSelectedModeId(m.id);
                  setRawText('');
                  setFileInputKey((k) => k + 1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  m.id === activeMode.id
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="p-5 space-y-3.5 text-xs overflow-y-auto flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="font-medium text-slate-700">
                เลือกไฟล์ .csv / .tsv หรือวางข้อมูลจาก Excel:
              </label>
              <input
                key={fileInputKey}
                type="file"
                accept=".csv,.tsv,.txt"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const reader = new FileReader();
                  reader.onload = () => setRawText(String(reader.result || ''));
                  reader.readAsText(f, 'utf-8');
                }}
                className="text-[11px] text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border file:border-slate-300 file:text-[11px] file:font-medium file:bg-white file:text-slate-700 hover:file:bg-slate-50"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setRawText(activeMode.sampleCsv)}
                className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                <FileUp className="w-3 h-3" />
                <span>วางตัวอย่างทดลอง</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadCsvWithBom(activeMode.sampleFilename, activeMode.sampleCsv)
                }
                className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md"
              >
                <Download className="w-3 h-3" />
                <span>ดาวน์โหลดไฟล์ตัวอย่าง (.csv)</span>
              </button>
            </div>
          </div>

          <textarea
            rows={6}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={
              activeMode.placeholder ||
              'วางข้อมูล CSV (คั่นด้วยจุลภาค) หรือ Copy จาก Excel (คั่นด้วย Tab) โดยใส่หรือไม่ใส่บรรทัดหัวคอลัมน์ก็ได้...'
            }
            className="w-full p-3 font-mono text-[11px] bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />

          {/* Summary Status */}
          {rawText.trim() !== '' && (
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 font-medium">
                อ่านได้ {parsed.totalInputRows} แถว
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                ผ่านพร้อมนำเข้า {parsed.rows.length} รายการ
              </span>
              {parsed.errors.length > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-50 text-rose-800 border border-rose-200 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  พบข้อผิดพลาด {parsed.errors.length} จุด
                </span>
              )}
            </div>
          )}

          {/* Errors */}
          {parsed.errors.length > 0 && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-900 rounded-lg space-y-1 max-h-36 overflow-y-auto">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                <span>กรุณาแก้ไขข้อผิดพลาดต่อไปนี้ก่อนนำเข้า:</span>
              </div>
              <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                {parsed.errors.map((err, idx) => (
                  <li key={idx}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Warnings */}
          {parsed.warnings.length > 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg space-y-1 max-h-28 overflow-y-auto">
              <div className="font-semibold flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>ข้อสังเกต (นำเข้าได้ แต่ควรตรวจสอบ):</span>
              </div>
              <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                {parsed.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Preview Table */}
          {parsed.rows.length > 0 && (
            <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
              <div className="max-h-64 overflow-auto ledger-scroll">
                <table className="w-full text-[11px] text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0 z-10 shadow-[0_1px_0_0_#e2e8f0]">
                    <tr>
                      <th className="p-2 font-semibold w-10 text-center">#</th>
                      {activeMode.previewColumns.map((col, idx) => (
                        <th
                          key={idx}
                          className={`p-2 font-semibold whitespace-nowrap ${
                            col.align === 'right'
                              ? 'text-right'
                              : col.align === 'center'
                              ? 'text-center'
                              : 'text-left'
                          }`}
                        >
                          {col.header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsed.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50">
                        <td className="p-2 text-center font-mono text-slate-400">{rIdx + 1}</td>
                        {activeMode.previewColumns.map((col, cIdx) => (
                          <td
                            key={cIdx}
                            className={`p-2 ${
                              col.align === 'right'
                                ? 'text-right font-mono tabular-nums'
                                : col.align === 'center'
                                ? 'text-center'
                                : 'text-left'
                            }`}
                          >
                            {col.render(row)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0 bg-white text-xs">
          <span className="text-[11px] text-slate-500">
            รองรับไฟล์ CSV UTF-8 (เปิด-แก้ใน Excel ได้โดยตรง) และวางตารางจาก Excel
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={!canConfirm}
              onClick={() => {
                if (!canConfirm) return;
                activeMode.onConfirm(parsed.rows);
                setRawText('');
                onClose();
              }}
              className="px-4 py-2 font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-40"
            >
              นำเข้า {parsed.rows.length} รายการ
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
