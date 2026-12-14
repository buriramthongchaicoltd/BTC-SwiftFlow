import { useState, useRef, useMemo, useEffect, ChangeEvent, DragEvent } from 'react';
import {
  Upload,
  X,
  CheckCircle2,
  AlertCircle,
  Landmark,
  Search,
  RefreshCw,
  FileSpreadsheet,
  Building2,
  Info,
  ChevronDown
} from 'lucide-react';
import { MasterBankAccount, MasterCompany } from '../types';
import { decodeFileContent } from '../utils/csvParser';
import {
  BANK_ACCOUNT_TYPE_OPTIONS,
  STANDARD_BANK_NAME_OPTIONS,
  parseBankAccountsCSV,
  upsertBankAccounts,
  BankAccountUpsertResult,
  ParsedBankAccountRow
} from '../utils/bankAccountCsvParser';
import { formatCurrency } from '../utils/accounting';

interface BankAccountCSVImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingBankAccounts: MasterBankAccount[];
  companies: MasterCompany[];
  onConfirmImport: (
    nextBankAccounts: MasterBankAccount[],
    stats: BankAccountUpsertResult
  ) => Promise<{ success: boolean; conflict?: boolean; error?: string }>;
}

export function BankAccountCSVImportModal({
  isOpen,
  onClose,
  existingBankAccounts,
  companies,
  onConfirmImport
}: BankAccountCSVImportModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [csvText, setCsvText] = useState('');
  const [detectedEncoding, setDetectedEncoding] = useState('UTF-8');
  const [preferredEncoding, setPreferredEncoding] = useState<'auto' | 'utf-8' | 'windows-874'>('auto');
  const [selectedCompanyCode, setSelectedCompanyCode] = useState('');
  const [updateExisting, setUpdateExisting] = useState(true);
  const [saveSnapshotBalance, setSaveSnapshotBalance] = useState(true);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [overrideMap, setOverrideMap] = useState<
    Record<
      string,
      Partial<Pick<ParsedBankAccountRow, 'accountName' | 'bankName' | 'accountNumber' | 'accountType' | 'companyCode'>>
    >
  >({});
  const [previewFilter, setPreviewFilter] = useState<'all' | 'add' | 'update' | 'unchanged'>('all');
  const [previewSearch, setPreviewSearch] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [importDone, setImportDone] = useState<BankAccountUpsertResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedCompanyCode('');
    }
  }, [isOpen]);

  const parsedCsv = useMemo(() => {
    if (!csvText.trim()) return null;
    try {
      return parseBankAccountsCSV(csvText, companies, selectedCompanyCode);
    } catch {
      return null;
    }
  }, [csvText, companies, selectedCompanyCode]);

  useEffect(() => {
    if (!parsedCsv) {
      setSelectedKeys(new Set());
      return;
    }
    setSelectedKeys(new Set(parsedCsv.accounts.map(a => a.rowKey)));
  }, [parsedCsv]);

  const upsertPreview = useMemo(() => {
    if (!parsedCsv) return null;
    return upsertBankAccounts(existingBankAccounts, parsedCsv.accounts, {
      selectedKeys,
      updateExisting,
      saveSnapshotBalance,
      overrideMap
    });
  }, [parsedCsv, existingBankAccounts, selectedKeys, updateExisting, saveSnapshotBalance, overrideMap]);

  const filteredPreviewRows = useMemo(() => {
    if (!parsedCsv || !upsertPreview) return [];
    const q = previewSearch.trim().toLowerCase();
    return parsedCsv.accounts.filter(row => {
      const diff = upsertPreview.diffs[row.rowKey];
      if (previewFilter !== 'all' && (!diff || diff.action !== previewFilter)) {
        return false;
      }
      if (!q) return true;
      const ov = overrideMap[row.rowKey] || {};
      const effName = (ov.accountName ?? row.accountName).toLowerCase();
      const effBank = (ov.bankName ?? row.bankName).toLowerCase();
      const effNum = (ov.accountNumber ?? row.accountNumber).toLowerCase();
      const effComp = (ov.companyCode ?? row.companyCode).toLowerCase();
      return (
        effName.includes(q) ||
        row.rawLabel.toLowerCase().includes(q) ||
        effBank.includes(q) ||
        effNum.includes(q) ||
        effComp.includes(q)
      );
    });
  }, [parsedCsv, upsertPreview, previewFilter, previewSearch, overrideMap]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        setFile(null);
        setCsvText('');
        setOverrideMap({});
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
    setOverrideMap({});
    try {
      const { text, encoding } = await decodeFileContent(selectedFile, enc);
      setDetectedEncoding(encoding);
      setCsvText(text);

      const check = parseBankAccountsCSV(text, companies, selectedCompanyCode);
      if (check.accounts.length === 0) {
        setErrorMsg('ไม่พบรายการบัญชีธนาคารที่ใช้ได้ในไฟล์ CSV นี้ กรุณาตรวจสอบหัวตาราง ("ชื่อบัญชี") หรือ Encoding');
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
    if (!parsedCsv || !upsertPreview || selectedKeys.size === 0) {
      setErrorMsg('กรุณาเลือกอย่างน้อย 1 บัญชีเพื่อนำเข้า');
      return;
    }

    const missingCompany = parsedCsv.accounts.some(row => {
      if (!selectedKeys.has(row.rowKey)) return false;
      const effComp = overrideMap[row.rowKey]?.companyCode ?? row.companyCode;
      return !effComp.trim();
    });
    if (missingCompany) {
      setErrorMsg('กรุณาเลือกบริษัทเจ้าของบัญชีสำหรับบัญชีที่ไม่สามารถระบุรหัสบริษัทจากชื่อบัญชีได้');
      return;
    }

    if (upsertPreview.added === 0 && upsertPreview.updated === 0) {
      setErrorMsg(null);
      setImportDone(upsertPreview);
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await onConfirmImport(upsertPreview.result, upsertPreview);
      if (!res.success) {
        setErrorMsg(
          res.conflict
            ? 'ข้อมูลบัญชีธนาคารในฐานข้อมูลกลางถูกแก้ไขโดยผู้ใช้อื่น ระบบซิงค์ข้อมูลล่าสุดให้แล้ว กรุณากดยืนยันอีกครั้ง'
            : (res.error || 'ซิงค์ลงฐานข้อมูลกลางไม่สำเร็จ ระบบยังไม่บันทึกการเปลี่ยนแปลง กรุณาลองใหม่อีกครั้ง')
        );
        return;
      }
      setImportDone(upsertPreview);
    } catch (err: any) {
      setErrorMsg(err?.message || 'เกิดข้อผิดพลาดระหว่างนำเข้าบัญชีธนาคาร');
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    setFile(null);
    setCsvText('');
    setOverrideMap({});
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

  const toggleRowSelection = (rowKey: string) => {
    setSelectedKeys(prev => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  const companyCodeOptions = Array.from(
    new Set([
      ...companies.map(c => c.code.trim().toUpperCase()),
      ...(parsedCsv?.accounts.map(a => a.companyCode.trim().toUpperCase()) || [])
    ])
  ).filter(Boolean);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bank-csv-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden"
    >
      <div className="bg-white rounded-2xl max-w-6xl w-full max-h-[92vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden motion-safe:animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="bg-slate-50 text-slate-900 border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 text-[#005aa9] flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <h3 id="bank-csv-modal-title" className="text-sm sm:text-base font-bold text-slate-900">
                นำเข้าบัญชีธนาคารจากไฟล์ CSV (Bank Summary / Master Upsert)
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                แยกเลขที่บัญชี, ธนาคาร, บริษัทเจ้าของบัญชี และประเภทบัญชีอัตโนมัติ • กรองแถวขยะ #N/A • นำเข้าซ้ำได้ไม่ซ้ำซ้อน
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
                  <span>นำเข้าบัญชีธนาคาร และซิงค์ลงฐานข้อมูลกลางเรียบร้อยแล้ว</span>
                </div>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="bg-white rounded-xl p-3 border border-emerald-100">
                    <div className="text-lg font-black text-emerald-700 tabular-nums">+{importDone.added}</div>
                    <div className="text-[11px] text-slate-500">เพิ่มบัญชีใหม่</div>
                  </div>
                  <div className="bg-white rounded-xl p-3 border border-blue-100">
                    <div className="text-lg font-black text-[#005aa9] tabular-nums">{importDone.updated}</div>
                    <div className="text-[11px] text-slate-500">อัปเดตข้อมูลเดิม</div>
                  </div>
                  <div className="bg-white rounded-xl p-3 border border-slate-200">
                    <div className="text-lg font-black text-slate-600 tabular-nums">{importDone.unchanged}</div>
                    <div className="text-[11px] text-slate-500">ตรงกันอยู่แล้ว</div>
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
                  เสร็จสิ้น &amp; ดูรายการบัญชีธนาคาร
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
                    <div className="font-bold text-slate-900 text-sm flex items-center justify-center gap-1.5">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                      <span>{file.name}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      ขนาด {(file.size / 1024).toFixed(1)} KB • รหัสภาษา: <strong>{detectedEncoding}</strong> • คลิกเพื่อเปลี่ยนไฟล์
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="font-bold text-slate-800 text-sm">
                      คลิกเลือกไฟล์ หรือลากไฟล์ CSV "Bank Summary" ของฝ่ายบัญชีมาวางที่นี่
                    </div>
                    <div className="text-[11px] text-slate-500">
                      รองรับทั้งไฟล์สรุปยอดบัญชี (ชื่อบัญชี, ยอดเริ่มต้น, ยอดรับรวม, ยอดจ่ายรวม, ยอดคงเหลือปัจจุบัน) และไฟล์ Export จากระบบ
                    </div>
                  </div>
                )}
              </div>

              {/* Controls Bar */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-3.5 h-3.5 text-[#005aa9]" />
                    <label className="text-[11px] font-bold text-slate-700">
                      บริษัทสำรอง (กรณีในชื่อบัญชีไม่มีรหัสบริษัท):
                    </label>
                    <div className="relative">
                      <select
                        value={selectedCompanyCode}
                        onChange={e => setSelectedCompanyCode(e.target.value)}
                        aria-label="บริษัทสำรองสำหรับบัญชีธนาคาร"
                        className="appearance-none pl-2.5 pr-7 py-1 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer"
                      >
                        <option value="">-- เลือกบริษัทสำรอง --</option>
                        {companies.map(c => (
                          <option key={c.id} value={c.code}>
                            {c.code} — {c.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={updateExisting}
                      onChange={e => setUpdateExisting(e.target.checked)}
                      className="rounded border-slate-300 text-[#005aa9]"
                    />
                    <span>อัปเดตข้อมูลบัญชีเดิมเมื่อจับคู่เลขที่บัญชีตรงกัน (Smart Upsert)</span>
                  </label>
                </div>

                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={saveSnapshotBalance}
                      onChange={e => setSaveSnapshotBalance(e.target.checked)}
                      className="rounded border-slate-300 text-[#005aa9]"
                    />
                    <span>บันทึก "ยอดคงเหลืออ้างอิง" จากไฟล์สรุปเก็บไว้เทียบ (ไม่กระทบยอดเดินบัญชี GL จริง)</span>
                  </label>

                  {file && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500">รหัสภาษาไทยอ่านไม่ออก? ลองสลับ:</span>
                      <div className="flex items-center gap-1">
                        {(['auto', 'utf-8', 'windows-874'] as const).map(enc => (
                          <button
                            key={enc}
                            type="button"
                            onClick={() => void handleEncodingSwitch(enc)}
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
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
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {parsedCsv && upsertPreview && parsedCsv.accounts.length > 0 && (
                <div className="space-y-3">
                  {/* Stats Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
                      <div className="text-[11px] text-emerald-800 font-medium">เพิ่มบัญชีใหม่</div>
                      <div className="text-lg font-black text-emerald-700 tabular-nums">
                        +{upsertPreview.added} <span className="text-xs font-normal">บัญชี</span>
                      </div>
                      <div className="text-[10px] text-emerald-700/80">
                        เลือกไว้ {selectedKeys.size} จาก {parsedCsv.accounts.length} บัญชี
                      </div>
                    </div>

                    <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3">
                      <div className="text-[11px] text-blue-800 font-medium">อัปเดตบัญชีเดิม</div>
                      <div className="text-lg font-black text-[#005aa9] tabular-nums">
                        {upsertPreview.updated} <span className="text-xs font-normal">บัญชี</span>
                      </div>
                      <div className="text-[10px] text-blue-700/80">จับคู่เลขบัญชีอัตโนมัติ</div>
                    </div>

                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                      <div className="text-[11px] text-slate-600 font-medium">ข้อมูลตรงกันแล้ว</div>
                      <div className="text-lg font-black text-slate-700 tabular-nums">
                        {upsertPreview.unchanged} <span className="text-xs font-normal">บัญชี</span>
                      </div>
                      <div className="text-[10px] text-slate-500">ไม่เขียนซ้ำซ้อน</div>
                    </div>

                    <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3">
                      <div className="text-[11px] text-amber-900 font-medium">คัดกรองแถวขยะ</div>
                      <div className="text-lg font-black text-amber-700 tabular-nums">
                        {parsedCsv.skippedInvalidRows + parsedCsv.duplicateInFileCount}{' '}
                        <span className="text-xs font-normal">แถว</span>
                      </div>
                      <div className="text-[10px] text-amber-800/80">
                        ข้ามแถว #N/A/ว่าง {parsedCsv.skippedInvalidRows} • ซ้ำในไฟล์ {parsedCsv.duplicateInFileCount}
                      </div>
                    </div>
                  </div>

                  {/* Accounting Safety Notice for Bank Summary CSV */}
                  {parsedCsv.detectedFormat === 'bank_summary' && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-blue-50/80 border border-blue-200 text-blue-900 text-[11px] flex items-start gap-2">
                      <Info className="w-4 h-4 text-[#005aa9] shrink-0 mt-0.5" />
                      <span>
                        <strong>หมายเหตุด้านบัญชี:</strong> ไฟล์ Bank Summary มียอดรับ-จ่ายสะสมแบบ Snapshot — ระบบจะนำเข้าเฉพาะ<strong>ทะเบียนสมุดบัญชีธนาคาร</strong>และเก็บ<strong>ยอดคงเหลืออ้างอิง</strong>ไว้ตรวจสอบเทียบเท่านั้น จะ<strong>ไม่สร้างรายการเดินบัญชีปลอม</strong>หรือไปบวกทับยอดคำนวณ GL จริงในหน้าบัญชีธนาคาร
                      </span>
                    </div>
                  )}

                  {/* Filter & Search */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { key: 'all', label: `ทั้งหมด (${parsedCsv.accounts.length})` },
                          { key: 'add', label: `ใหม่ (+${upsertPreview.added})` },
                          { key: 'update', label: `อัปเดต (${upsertPreview.updated})` },
                          { key: 'unchanged', label: `ตรงกัน (${upsertPreview.unchanged})` }
                        ] as const
                      ).map(tab => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setPreviewFilter(tab.key)}
                          className={`px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                            previewFilter === tab.key
                              ? 'bg-[#005aa9] text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <div className="relative w-full sm:w-64">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={previewSearch}
                        onChange={e => setPreviewSearch(e.target.value)}
                        placeholder="ค้นหาเลขบัญชี / ชื่อบัญชี / บริษัท..."
                        className="w-full pl-8 pr-3 py-1.5 text-[11px] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                      />
                    </div>
                  </div>

                  {/* Preview Table */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
                    <table className="w-full text-[11px] text-left border-collapse">
                      <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold z-10">
                        <tr>
                          <th className="py-2 px-2.5 w-8 text-center">
                            <input
                              type="checkbox"
                              checked={
                                filteredPreviewRows.length > 0 &&
                                filteredPreviewRows.every(r => selectedKeys.has(r.rowKey))
                              }
                              onChange={e => {
                                const next = new Set(selectedKeys);
                                if (e.target.checked) filteredPreviewRows.forEach(r => next.add(r.rowKey));
                                else filteredPreviewRows.forEach(r => next.delete(r.rowKey));
                                setSelectedKeys(next);
                              }}
                              className="rounded text-[#005aa9] cursor-pointer"
                            />
                          </th>
                          <th className="py-2 px-2.5">สถานะ</th>
                          <th className="py-2 px-2.5 min-w-[200px]">ชื่อบัญชีในระบบ (แก้ไขได้)</th>
                          <th className="py-2 px-2.5">เลขที่บัญชี</th>
                          <th className="py-2 px-2.5">ธนาคาร</th>
                          <th className="py-2 px-2.5">บริษัท</th>
                          <th className="py-2 px-2.5">ประเภท</th>
                          <th className="py-2 px-2.5 text-right">ยอดคงเหลืออ้างอิง</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredPreviewRows.map(row => {
                          const isChecked = selectedKeys.has(row.rowKey);
                          const diff = upsertPreview.diffs[row.rowKey];
                          const ov = overrideMap[row.rowKey] || {};
                          const effName = ov.accountName ?? row.accountName;
                          const effBank = ov.bankName ?? row.bankName;
                          const effNumber = ov.accountNumber ?? row.accountNumber;
                          const effCompany = ov.companyCode ?? row.companyCode;
                          const effType = ov.accountType ?? row.accountType;

                          const bankOptions = Array.from(
                            new Set([...STANDARD_BANK_NAME_OPTIONS, effBank].filter(Boolean))
                          );

                          return (
                            <tr
                              key={row.rowKey}
                              className={`hover:bg-slate-50 ${!isChecked ? 'opacity-50 bg-slate-50/40' : ''}`}
                            >
                              <td className="py-2 px-2.5 text-center align-top">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleRowSelection(row.rowKey)}
                                  className="rounded text-[#005aa9] cursor-pointer mt-1"
                                />
                              </td>
                              <td className="py-2 px-2.5 whitespace-nowrap align-top">
                                {!isChecked ? (
                                  <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-semibold">
                                    ข้าม
                                  </span>
                                ) : diff?.action === 'add' ? (
                                  <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                    เพิ่มใหม่ +
                                  </span>
                                ) : diff?.action === 'update' ? (
                                  <div>
                                    <span className="inline-block px-2 py-0.5 rounded bg-blue-50 text-[#005aa9] border border-blue-200 text-[10px] font-bold">
                                      อัปเดต
                                    </span>
                                    <div className="text-[9px] text-blue-700 mt-0.5">
                                      {diff.changedFields.join(', ')}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                                    ตรงกันแล้ว
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-2.5 align-top">
                                <input
                                  type="text"
                                  value={effName}
                                  onChange={e =>
                                    setOverrideMap(prev => ({
                                      ...prev,
                                      [row.rowKey]: { ...prev[row.rowKey], accountName: e.target.value }
                                    }))
                                  }
                                  className="w-full px-2 py-1 bg-white border border-slate-200 rounded text-[11px] font-semibold text-slate-900"
                                />
                                {row.rawLabel !== effName && (
                                  <div className="text-[9px] text-slate-400 mt-0.5 truncate max-w-[240px]" title={row.rawLabel}>
                                    ต้นฉบับ: {row.rawLabel}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-2.5 font-mono whitespace-nowrap align-top">
                                <input
                                  type="text"
                                  value={effNumber}
                                  onChange={e =>
                                    setOverrideMap(prev => ({
                                      ...prev,
                                      [row.rowKey]: { ...prev[row.rowKey], accountNumber: e.target.value }
                                    }))
                                  }
                                  className="w-28 px-2 py-1 bg-white border border-slate-200 rounded text-[11px] font-mono text-slate-800"
                                />
                              </td>
                              <td className="py-2 px-2.5 align-top">
                                <select
                                  value={effBank}
                                  onChange={e =>
                                    setOverrideMap(prev => ({
                                      ...prev,
                                      [row.rowKey]: { ...prev[row.rowKey], bankName: e.target.value }
                                    }))
                                  }
                                  className="px-2 py-1 bg-white border border-slate-200 rounded text-[11px] text-slate-800"
                                >
                                  {bankOptions.map(opt => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-2 px-2.5 align-top">
                                <select
                                  value={effCompany}
                                  onChange={e =>
                                    setOverrideMap(prev => ({
                                      ...prev,
                                      [row.rowKey]: { ...prev[row.rowKey], companyCode: e.target.value }
                                    }))
                                  }
                                  className="px-2 py-1 bg-white border border-slate-200 rounded text-[11px] font-mono font-bold text-slate-800"
                                >
                                  {companyCodeOptions.map(code => (
                                    <option key={code} value={code}>
                                      {code}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-2 px-2.5 align-top">
                                <select
                                  value={effType}
                                  onChange={e =>
                                    setOverrideMap(prev => ({
                                      ...prev,
                                      [row.rowKey]: {
                                        ...prev[row.rowKey],
                                        accountType: e.target.value as MasterBankAccount['accountType']
                                      }
                                    }))
                                  }
                                  className="px-2 py-1 bg-white border border-slate-200 rounded text-[11px] text-slate-800"
                                >
                                  {BANK_ACCOUNT_TYPE_OPTIONS.map(t => (
                                    <option key={t} value={t}>
                                      {t}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap align-top">
                                {row.snapshotBalance !== undefined ? (
                                  <div>
                                    <span className="font-bold text-slate-900">
                                      {formatCurrency(row.snapshotBalance)}
                                    </span>
                                    {row.snapshotAsOf && (
                                      <div className="text-[9px] text-slate-400">ณ {row.snapshotAsOf}</div>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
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
              <Landmark className="w-3.5 h-3.5 text-slate-400" />
              <span>มีบัญชีธนาคารในระบบปัจจุบัน {existingBankAccounts.length} บัญชี</span>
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
                disabled={isSaving || !upsertPreview || selectedKeys.size === 0}
                className="min-h-[36px] px-4 py-2 bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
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
                      ยืนยันนำเข้า (เพิ่ม +{upsertPreview?.added || 0} / อัปเดต {upsertPreview?.updated || 0})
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
