import { useState, useRef, useMemo, useEffect, ChangeEvent, DragEvent } from 'react';
import {
  Upload,
  X,
  CheckCircle2,
  AlertCircle,
  Users,
  Search,
  RefreshCw,
  FileSpreadsheet,
  ArrowRightLeft
} from 'lucide-react';
import { MasterPayee } from '../types';
import { decodeFileContent } from '../utils/csvParser';
import { parsePayeesCSV, upsertPayees, PayeeUpsertResult } from '../utils/payeeCsvParser';

interface PayeeCSVImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingPayees: MasterPayee[];
  onConfirmImport: (
    nextPayees: MasterPayee[],
    stats: PayeeUpsertResult
  ) => Promise<{ success: boolean; conflict?: boolean; error?: string }>;
}

export function PayeeCSVImportModal({
  isOpen,
  onClose,
  existingPayees,
  onConfirmImport
}: PayeeCSVImportModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [csvText, setCsvText] = useState('');
  const [detectedEncoding, setDetectedEncoding] = useState('UTF-8');
  const [preferredEncoding, setPreferredEncoding] = useState<'auto' | 'utf-8' | 'windows-874'>('auto');
  const [previewFilter, setPreviewFilter] = useState<'all' | 'mismatched'>('all');
  const [previewSearch, setPreviewSearch] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [importDone, setImportDone] = useState<PayeeUpsertResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsedData = useMemo(() => {
    if (!csvText.trim()) return null;
    try {
      const parsed = parsePayeesCSV(csvText);
      const stats = upsertPayees(existingPayees, parsed.payees);
      return { parsed, stats };
    } catch {
      return null;
    }
  }, [csvText, existingPayees]);

  const filteredPreviewPayees = useMemo(() => {
    if (!parsedData) return [];
    const q = previewSearch.trim().toLowerCase();
    return parsedData.parsed.payees.filter(p => {
      if (previewFilter === 'mismatched' && !p.shopName) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.code || '').toLowerCase().includes(q) ||
        (p.accountHolderName || '').toLowerCase().includes(q) ||
        (p.shopName || '').toLowerCase().includes(q) ||
        (p.bankAccount || '').toLowerCase().includes(q) ||
        (p.bankName || '').toLowerCase().includes(q)
      );
    });
  }, [parsedData, previewFilter, previewSearch]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        setFile(null);
        setCsvText('');
        setErrorMsg(null);
        setImportDone(null);
        setPreviewSearch('');
        setPreviewFilter('all');
        if (fileInputRef.current) fileInputRef.current.value = '';
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen) return null;

  const processFile = async (selectedFile: File, enc: 'auto' | 'utf-8' | 'windows-874' = preferredEncoding) => {
    setFile(selectedFile);
    setErrorMsg(null);
    setImportDone(null);
    try {
      const { text, encoding } = await decodeFileContent(selectedFile, enc);
      setDetectedEncoding(encoding);
      setCsvText(text);

      const check = parsePayeesCSV(text);
      if (check.payees.length === 0) {
        setErrorMsg('ไม่พบรายชื่อคู่ค้า / ผู้รับเงินในไฟล์ CSV นี้ กรุณาตรวจสอบหัวตารางหรือ Encoding ของไฟล์');
      }
    } catch {
      setErrorMsg('ไม่สามารถอ่านไฟล์ CSV ได้ กรุณาตรวจสอบว่าไฟล์ไม่เสียหายและเป็นนามสกุล .csv');
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) void processFile(selected);
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) void processFile(dropped);
  };

  const handleEncodingSwitch = async (nextEnc: 'auto' | 'utf-8' | 'windows-874') => {
    setPreferredEncoding(nextEnc);
    if (file) {
      await processFile(file, nextEnc);
    }
  };

  const handleExecuteImport = async () => {
    if (!parsedData || parsedData.parsed.payees.length === 0) {
      setErrorMsg('ยังไม่มีข้อมูลคู่ค้าที่พร้อมนำเข้า');
      return;
    }

    if (parsedData.stats.added === 0 && parsedData.stats.updated === 0) {
      setErrorMsg(null);
      setImportDone(parsedData.stats);
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await onConfirmImport(parsedData.stats.result, parsedData.stats);
      if (!res.success) {
        setErrorMsg(
          res.conflict
            ? 'ข้อมูลคู่ค้าในฐานข้อมูลกลางถูกแก้ไขโดยผู้ใช้อื่นระหว่างที่คุณกำลังนำเข้า ระบบได้ซิงค์ข้อมูลล่าสุดให้แล้ว กรุณากดยืนยันนำเข้าอีกครั้ง'
            : (res.error || 'ซิงค์ลงฐานข้อมูลกลางไม่สำเร็จ ระบบยังไม่บันทึกการเปลี่ยนแปลง กรุณาลองใหม่อีกครั้ง')
        );
        return;
      }
      setImportDone(parsedData.stats);
    } catch (err: any) {
      setErrorMsg(err?.message || 'เกิดข้อผิดพลาดระหว่างนำเข้าข้อมูลคู่ค้า');
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    setFile(null);
    setCsvText('');
    setErrorMsg(null);
    setImportDone(null);
    setPreviewSearch('');
    setPreviewFilter('all');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    if (isSaving) return;
    handleReset();
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="payee-csv-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden"
    >
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden motion-safe:animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="bg-slate-50 text-slate-900 border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 id="payee-csv-modal-title" className="text-sm sm:text-base font-bold text-slate-900">
                นำเข้าข้อมูลคู่ค้า &amp; ผู้รับเงินจากไฟล์ CSV
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                รองรับไฟล์ร้านค้า/ผู้รับเหมา • รวมชื่อร้านกับชื่อบัญชีอัตโนมัติ • ข้ามแถวว่างและป้องกันข้อมูลซ้ำด้วยรหัสคู่ค้า
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="ปิดหน้าต่าง"
            onClick={handleClose}
            disabled={isSaving}
            className="w-9 h-9 inline-flex items-center justify-center text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-200/70 transition-colors cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs text-slate-700">
          {importDone ? (
            <div className="space-y-4 py-2">
              <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-3">
                <div className="flex items-center gap-2.5 text-emerald-800 font-bold text-sm">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span>นำเข้าข้อมูลคู่ค้า &amp; ผู้รับเงิน และซิงค์ลงฐานข้อมูลกลางเรียบร้อยแล้ว</span>
                </div>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="bg-white rounded-xl p-3 border border-emerald-100">
                    <div className="text-lg font-black text-emerald-700 tabular-nums">+{importDone.added}</div>
                    <div className="text-[11px] text-slate-500">เพิ่มรายชื่อใหม่</div>
                  </div>
                  <div className="bg-white rounded-xl p-3 border border-blue-100">
                    <div className="text-lg font-black text-[#005aa9] tabular-nums">{importDone.updated}</div>
                    <div className="text-[11px] text-slate-500">อัปเดตข้อมูลเดิม</div>
                  </div>
                  <div className="bg-white rounded-xl p-3 border border-slate-200">
                    <div className="text-lg font-black text-slate-600 tabular-nums">{importDone.unchanged}</div>
                    <div className="text-[11px] text-slate-500">ข้อมูลตรงกันอยู่แล้ว</div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold cursor-pointer"
                >
                  นำเข้าไฟล์อื่นเพิ่ม
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-5 py-2 bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg font-semibold cursor-pointer"
                >
                  เสร็จสิ้น &amp; ดูรายการคู่ค้า
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Dropzone */}
              <div
                onDragOver={e => e.preventDefault()}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 hover:border-[#005aa9] hover:bg-blue-50/40 rounded-2xl p-5 text-center transition-colors cursor-pointer"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt,text/csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <Upload className="w-7 h-7 text-[#005aa9] mx-auto mb-2" />
                {file ? (
                  <div className="space-y-1">
                    <div className="font-bold text-slate-900 text-sm">{file.name}</div>
                    <div className="text-[11px] text-slate-500">
                      ขนาด {(file.size / 1024).toFixed(1)} KB • รหัสภาษา: <strong>{detectedEncoding}</strong> • คลิกเพื่อเปลี่ยนไฟล์
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="font-bold text-slate-800 text-sm">
                      คลิกเลือกไฟล์ หรือลากไฟล์ CSV ข้อมูลร้านค้า/ผู้รับเหมา มาวางที่นี่
                    </div>
                    <div className="text-[11px] text-slate-500">
                      รองรับไฟล์จาก Google Sheets / Excel ภาษาไทย (.csv ทั้ง UTF-8 และ Windows-874)
                    </div>
                  </div>
                )}
              </div>

              {/* Encoding Selector when file selected */}
              {file && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                  <span className="text-[11px] text-slate-600">
                    หากเห็นตัวอักษรภาษาไทยอ่านไม่ออก ให้ลองสลับรหัสภาษา:
                  </span>
                  <div className="flex items-center gap-1">
                    {(['auto', 'utf-8', 'windows-874'] as const).map(enc => (
                      <button
                        key={enc}
                        type="button"
                        onClick={() => void handleEncodingSwitch(enc)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                          preferredEncoding === enc
                            ? 'bg-[#005aa9] text-white'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {enc === 'auto' ? 'อัตโนมัติ' : enc.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Error Alert */}
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Parsed Preview */}
              {parsedData && parsedData.parsed.payees.length > 0 && (
                <div className="space-y-3">
                  {/* Stats Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3">
                      <div className="text-[11px] text-blue-800 font-medium">คู่ค้าพร้อมนำเข้า</div>
                      <div className="text-lg font-black text-[#005aa9] tabular-nums">
                        {parsedData.parsed.payees.length} <span className="text-xs font-normal">ราย</span>
                      </div>
                      <div className="text-[10px] text-blue-700/80">
                        เพิ่มใหม่ +{parsedData.stats.added} / อัปเดต {parsedData.stats.updated}
                      </div>
                    </div>

                    <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3">
                      <div className="text-[11px] text-amber-900 font-medium">ชื่อร้านไม่ตรงหน้าบัญชี</div>
                      <div className="text-lg font-black text-amber-700 tabular-nums">
                        {parsedData.parsed.mismatchedNameCount} <span className="text-xs font-normal">ราย</span>
                      </div>
                      <div className="text-[10px] text-amber-800/80">รวมชื่อร้าน + ชื่อบัญชีให้แล้ว</div>
                    </div>

                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
                      <div className="text-[11px] text-emerald-900 font-medium">มีเลขที่บัญชีธนาคาร</div>
                      <div className="text-lg font-black text-emerald-700 tabular-nums">
                        {parsedData.parsed.withBankAccountCount} <span className="text-xs font-normal">ราย</span>
                      </div>
                      <div className="text-[10px] text-emerald-800/80">พร้อมดึงอัตโนมัติในใบเบิก DBM</div>
                    </div>

                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                      <div className="text-[11px] text-slate-600 font-medium">แถวว่างที่ข้ามอัตโนมัติ</div>
                      <div className="text-lg font-black text-slate-700 tabular-nums">
                        {parsedData.parsed.skippedEmptyRows + parsedData.parsed.skippedBannerRows}{' '}
                        <span className="text-xs font-normal">แถว</span>
                      </div>
                      <div className="text-[10px] text-slate-500">
                        รหัสสำรอง/บรรทัดคั่นหน้า
                      </div>
                    </div>
                  </div>

                  {/* Preview Filter & Search */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewFilter('all')}
                        className={`px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                          previewFilter === 'all'
                            ? 'bg-[#005aa9] text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        ทั้งหมด ({parsedData.parsed.payees.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewFilter('mismatched')}
                        className={`px-3 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                          previewFilter === 'mismatched'
                            ? 'bg-amber-600 text-white'
                            : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                        }`}
                      >
                        <ArrowRightLeft className="w-3 h-3" />
                        <span>ชื่อร้าน ≠ หน้าบัญชี ({parsedData.parsed.mismatchedNameCount})</span>
                      </button>
                    </div>

                    <div className="relative w-full sm:w-64">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={previewSearch}
                        onChange={e => setPreviewSearch(e.target.value)}
                        placeholder="ค้นหาในตัวอย่าง (เช่น ช่าง จัน)..."
                        className="w-full pl-8 pr-3 py-1.5 text-[11px] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                      />
                    </div>
                  </div>

                  {/* Preview Table */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                    <table className="w-full text-[11px] text-left border-collapse">
                      <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold z-10">
                        <tr>
                          <th className="py-2 px-3">รหัส</th>
                          <th className="py-2 px-3">ชื่อแสดงผลในระบบ</th>
                          <th className="py-2 px-3">ธนาคาร &amp; เลขบัญชี</th>
                          <th className="py-2 px-3">หมวดหมู่ / หมายเหตุ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredPreviewPayees.slice(0, 100).map((p, idx) => (
                          <tr key={`${p.code || idx}-${idx}`} className="hover:bg-slate-50">
                            <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                              {p.code || '-'}
                            </td>
                            <td className="py-2 px-3">
                              <div className="font-semibold text-slate-900">{p.name}</div>
                              {p.shopName && p.accountHolderName && (
                                <div className="text-[10px] text-amber-700 mt-0.5">
                                  ร้าน/ช่าง: {p.shopName} • หน้าสมุด: {p.accountHolderName}
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-3">
                              <div className="text-slate-800">{p.bankName || '-'}</div>
                              <div className="font-mono text-slate-500">
                                {p.bankAccount || '-'}{p.bankBranch ? ` (${p.bankBranch})` : ''}
                              </div>
                            </td>
                            <td className="py-2 px-3 text-slate-600">
                              <div>{p.category || '-'}</div>
                              {(p.phone || p.notes) && (
                                <div className="text-[10px] text-slate-400 truncate max-w-[180px]">
                                  {[p.phone, p.notes].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {filteredPreviewPayees.length > 100 && (
                      <div className="py-2 px-3 text-center text-[10px] text-slate-500 bg-slate-50 border-t border-slate-200">
                        แสดงตัวอย่าง 100 รายการแรก จากที่กรองได้ทั้งหมด {filteredPreviewPayees.length} รายการ (เมื่อกดยืนยันจะนำเข้าครบทุกรายการ)
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {!importDone && (
          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <Users className="w-3.5 h-3.5 text-slate-400" />
              <span>มีคู่ค้าในระบบปัจจุบัน {existingPayees.length} ราย</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClose}
                disabled={isSaving}
                className="min-h-[36px] px-4 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => void handleExecuteImport()}
                disabled={isSaving || !parsedData || parsedData.parsed.payees.length === 0}
                className="min-h-[36px] px-4 py-2 bg-[#009540] hover:bg-[#007f36] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                {isSaving ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>กำลังบันทึก &amp; ซิงค์ฐานข้อมูลกลาง...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      ยืนยันนำเข้า {parsedData?.parsed.payees.length || 0} รายการ ลงฐานข้อมูลกลาง
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
