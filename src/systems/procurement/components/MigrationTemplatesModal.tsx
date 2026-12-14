import React, { useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, Info, X } from 'lucide-react';
import {
  MIGRATION_CSV_TEMPLATES,
  MigrationTemplateItem,
  downloadCsvWithBom,
} from '../utils/csvImportUtils';

interface MigrationTemplatesModalProps {
  open: boolean;
  onClose: () => void;
}

export const MigrationTemplatesModal: React.FC<MigrationTemplatesModalProps> = ({
  open,
  onClose,
}) => {
  const [downloadedAll, setDownloadedAll] = useState(false);

  if (!open) return null;

  const handleDownloadAll = () => {
    MIGRATION_CSV_TEMPLATES.forEach((tpl, idx) => {
      window.setTimeout(() => {
        downloadCsvWithBom(tpl.filename, tpl.csv);
      }, idx * 180);
    });
    setDownloadedAll(true);
    window.setTimeout(() => setDownloadedAll(false), 3000);
  };

  const handleDownloadOne = (tpl: MigrationTemplateItem) => {
    downloadCsvWithBom(tpl.filename, tpl.csv);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-blue-700 shrink-0" />
              <h3 className="text-sm font-semibold text-slate-900">
                ชุดไฟล์ตัวอย่าง (.csv) สำหรับย้ายข้อมูลจากระบบเก่า (PO + DO)
              </h3>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              เตรียมไฟล์แยกตามเอกสารด้วย Excel แล้วนำเข้าตามลำดับ (PO ก่อน แล้วค่อยตามด้วย DO ทั้ง 3 หมวด)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded shrink-0"
            aria-label="ปิดหน้าต่างไฟล์ตัวอย่าง"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-3 overflow-y-auto flex-1 text-xs">
          <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-lg text-blue-950 flex items-start gap-2 text-[11px]">
            <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-semibold">คำแนะนำก่อนเตรียมไฟล์ย้ายข้อมูล:</div>
              <div>
                1) รูปแบบวันที่รองรับทั้ง <span className="font-mono">YYYY-MM-DD</span> และวันที่แบบไทย{' '}
                <span className="font-mono">DD/MM/2569</span> · 2) กรุณานำเข้า <strong>ไฟล์ PO (ขั้นที่ 1)</strong>{' '}
                ก่อน เพื่อให้เลขที่ PO ถูกเชื่อมกับ DO อัตโนมัติ · 3) ชื่อผู้ขาย/แพลนต์ควรตรงกับ{' '}
                <strong>ทะเบียนคู่ค้า</strong> เพื่อความถูกต้องตอนออกใบวางบิล (VR/FRT)
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden bg-white">
            {MIGRATION_CSV_TEMPLATES.map((tpl) => (
              <div
                key={tpl.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                        tpl.id === 'po'
                          ? 'bg-blue-50 text-blue-800 border-blue-200'
                          : tpl.id === 'do_general_issue'
                          ? 'bg-slate-100 text-slate-700 border-slate-200'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      }`}
                    >
                      {tpl.stepLabel}
                    </span>
                    <span className="font-semibold text-slate-900">{tpl.title}</span>
                    <span className="font-mono text-[10px] text-slate-500">{tpl.filename}</span>
                  </div>
                  <p className="text-[11px] text-slate-600">{tpl.description}</p>
                  <div className="text-[10px] text-slate-500">
                    <span className="font-medium text-slate-700">ช่องทางนำเข้า:</span> {tpl.targetMenu}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleDownloadOne(tpl)}
                  className="inline-flex items-center justify-center gap-1.5 h-8 px-3 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>โหลด .csv</span>
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500">
            ไฟล์เข้ารหัส UTF-8 BOM เปิดแก้ใน Excel ภาษาไทยได้ทันทีไม่เพี้ยน
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              ปิด
            </button>
            <button
              type="button"
              onClick={handleDownloadAll}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                downloadedAll
                  ? 'bg-emerald-700 text-white'
                  : 'bg-blue-700 hover:bg-blue-800 text-white'
              }`}
            >
              {downloadedAll ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>กำลังดาวน์โหลดทั้ง 5 ไฟล์...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>ดาวน์โหลดครบทั้งชุด (5 ไฟล์)</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
