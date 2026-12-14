import { useState, useRef, useMemo, useEffect, ChangeEvent, DragEvent } from 'react';
import {
  Upload,
  X,
  CheckCircle2,
  AlertCircle,
  Tags,
  Search,
  RefreshCw,
  FileSpreadsheet,
  Info,
  ChevronDown
} from 'lucide-react';
import { ExpenseCategoryKind, MasterExpenseCategory } from '../types';
import { decodeFileContent } from '../utils/csvParser';
import { NON_PL_BALANCE_SHEET_CATEGORIES } from '../utils/accounting';
import {
  EXPENSE_PARENT_CATEGORY_OPTIONS,
  parseExpenseCategoriesCSV,
  upsertExpenseCategories,
  ExpenseCategoryUpsertResult
} from '../utils/expenseCategoryCsvParser';

interface ExpenseCategoryCSVImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingCategories: MasterExpenseCategory[];
  onConfirmImport: (
    nextCategories: MasterExpenseCategory[],
    stats: ExpenseCategoryUpsertResult
  ) => Promise<{ success: boolean; conflict?: boolean; error?: string }>;
}

const KIND_LABELS: Record<ExpenseCategoryKind, string> = {
  expense: 'รายจ่ายดำเนินงาน',
  boq: 'งาน BOQ ก่อสร้าง',
  internal: 'งบดุล / โอน / คุมภายใน'
};

const KIND_BADGE_CLASSES: Record<ExpenseCategoryKind, string> = {
  expense: 'bg-blue-50 text-[#005aa9] border border-blue-200',
  boq: 'bg-indigo-50 text-indigo-800 border border-indigo-200',
  internal: 'bg-amber-50 text-amber-800 border border-amber-200'
};

export function ExpenseCategoryCSVImportModal({
  isOpen,
  onClose,
  existingCategories,
  onConfirmImport
}: ExpenseCategoryCSVImportModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [csvText, setCsvText] = useState('');
  const [detectedEncoding, setDetectedEncoding] = useState('UTF-8');
  const [preferredEncoding, setPreferredEncoding] = useState<'auto' | 'utf-8' | 'windows-874'>('auto');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [overrideMap, setOverrideMap] = useState<
    Record<string, { parentCategory?: string; kind?: ExpenseCategoryKind }>
  >({});
  const [previewFilter, setPreviewFilter] = useState<string>('all');
  const [kindFilter, setKindFilter] = useState<'all' | ExpenseCategoryKind>('all');
  const [previewSearch, setPreviewSearch] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [importDone, setImportDone] = useState<ExpenseCategoryUpsertResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsedCsv = useMemo(() => {
    if (!csvText.trim()) return null;
    try {
      return parseExpenseCategoriesCSV(csvText, existingCategories);
    } catch {
      return null;
    }
  }, [csvText, existingCategories]);

  const upsertPreview = useMemo(() => {
    if (!parsedCsv) return null;
    return upsertExpenseCategories(existingCategories, parsedCsv.rows, {
      selectedKeys,
      overrideMap,
      overwriteExistingParent: false
    });
  }, [parsedCsv, existingCategories, selectedKeys, overrideMap]);

  const filteredPreviewRows = useMemo(() => {
    if (!parsedCsv || !upsertPreview) return [];
    const q = previewSearch.trim().toLowerCase();
    return parsedCsv.rows.filter(row => {
      const diff = upsertPreview.diffs[row.rowKey];
      const effKind = overrideMap[row.rowKey]?.kind || row.kind;
      const effParent = overrideMap[row.rowKey]?.parentCategory || row.parentCategory;

      if (previewFilter === 'review') {
        if (row.confidence !== 'review' || overrideMap[row.rowKey]?.parentCategory) return false;
      } else if (previewFilter !== 'all' && (!diff || diff.action !== previewFilter)) {
        return false;
      }
      if (kindFilter !== 'all' && effKind !== kindFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.cleanName.toLowerCase().includes(q) ||
        row.rawLabel.toLowerCase().includes(q) ||
        row.code.toLowerCase().includes(q) ||
        effParent.toLowerCase().includes(q)
      );
    });
  }, [parsedCsv, upsertPreview, previewFilter, kindFilter, previewSearch, overrideMap]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        setFile(null);
        setCsvText('');
        setSelectedKeys(new Set());
        setOverrideMap({});
        setErrorMsg(null);
        setImportDone(null);
        setPreviewFilter('all');
        setKindFilter('all');
        setPreviewSearch('');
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

      const check = parseExpenseCategoriesCSV(text, existingCategories);
      setSelectedKeys(new Set(check.rows.map(row => row.rowKey)));
      if (check.rows.length === 0) {
        setErrorMsg('ไม่พบรายการประเภทรายจ่ายในไฟล์ CSV นี้ กรุณาตรวจสอบหัวคอลัมน์ ("ประเภทรายจ่าย") หรือรูปแบบตัวอักษร');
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
      setErrorMsg('กรุณาเลือกอย่างน้อย 1 รายการเพื่อนำเข้า');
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
            ? 'ข้อมูลหมวดหมู่ถูกแก้ไขโดยผู้ใช้อื่นระหว่างนำเข้า ระบบซิงค์ข้อมูลล่าสุดให้แล้ว กรุณากดยืนยันอีกครั้ง'
            : (res.error || 'ซิงค์ลงฐานข้อมูลกลางไม่สำเร็จ ระบบยังไม่บันทึกการเปลี่ยนแปลง กรุณาลองใหม่อีกครั้ง')
        );
        return;
      }
      setImportDone(upsertPreview);
    } catch (err: any) {
      setErrorMsg(err?.message || 'เกิดข้อผิดพลาดในการนำเข้าประเภทรายจ่าย');
    } finally {
      setIsSaving(false);
    }
  };

  const toggleKey = (key: string) => {
    setSelectedKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAllFiltered = () => {
    const filteredKeys = filteredPreviewRows.map(r => r.rowKey);
    const allChecked = filteredKeys.length > 0 && filteredKeys.every(k => selectedKeys.has(k));
    setSelectedKeys(prev => {
      const next = new Set(prev);
      if (allChecked) {
        filteredKeys.forEach(k => next.delete(k));
      } else {
        filteredKeys.forEach(k => next.add(k));
      }
      return next;
    });
  };

  const resetModal = () => {
    setFile(null);
    setCsvText('');
    setSelectedKeys(new Set());
    setOverrideMap({});
    setErrorMsg(null);
    setImportDone(null);
    setPreviewFilter('all');
    setKindFilter('all');
    setPreviewSearch('');
  };

  const handleClose = () => {
    resetModal();
    onClose();
  };

  const isAllFilteredChecked =
    filteredPreviewRows.length > 0 && filteredPreviewRows.every(r => selectedKeys.has(r.rowKey));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="expcat-csv-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
    >
      <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl motion-safe:animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#005aa9] border border-blue-200 flex items-center justify-center">
              <Tags className="w-5 h-5" />
            </div>
            <div>
              <h3 id="expcat-csv-modal-title" className="text-base font-bold text-slate-900">
                นำเข้า CSV ประเภทค่าใช้จ่าย (ฝ่ายบัญชี)
              </h3>
              <p className="text-xs text-slate-500">
                ระบบจัดกลุ่มเข้าหมวดหมู่หลักให้อัตโนมัติ นำเข้าซ้ำได้โดยไม่ซ้ำซ้อนและไม่ทับรายการที่เคยแก้ไขไว้
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="ปิดหน้าต่าง"
            disabled={isSaving}
            onClick={handleClose}
            className="w-9 h-9 inline-flex items-center justify-center text-slate-500 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {importDone ? (
            <div className="py-10 text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h4 className="text-lg font-bold text-slate-900">นำเข้าประเภทค่าใช้จ่ายเรียบร้อยแล้ว</h4>
              <div className="flex flex-wrap justify-center gap-3 text-xs">
                <span className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                  เพิ่มใหม่: {importDone.added} รายการ
                </span>
                <span className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
                  อัปเดตเพิ่มเติม: {importDone.updated} รายการ
                </span>
                <span className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 font-semibold">
                  ตรงกันอยู่แล้ว (ไม่ซ้ำซ้อน): {importDone.unchanged} รายการ
                </span>
                {importDone.skipped > 0 && (
                  <span className="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                    ข้ามตามที่เลือก: {importDone.skipped} รายการ
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 max-w-lg mx-auto">
                ระบบจะนำประเภทค่าใช้จ่ายที่เพิ่มเข้าไปแสดงในช่องเลือกใบเบิก (DBM), รายการเดินบัญชี (GL) และผูกเข้าหมวดหมู่หลักในรายงานอัตโนมัติ
              </p>
              <div className="pt-2 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={resetModal}
                  className="px-4 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  นำเข้าไฟล์อื่นเพิ่มเติม
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-5 py-2 bg-[#005aa9] text-white rounded-lg text-xs font-semibold hover:bg-[#004887] cursor-pointer"
                >
                  เสร็จสิ้น
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Dropzone */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 hover:border-[#005aa9] hover:bg-blue-50/30 rounded-xl p-6 text-center cursor-pointer transition-colors"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <Upload className="w-8 h-8 text-[#005aa9] mx-auto mb-2" />
                {file ? (
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-slate-900 flex items-center justify-center gap-1.5">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                      <span>{file.name}</span>
                    </div>
                    <p className="text-xs text-slate-500">
                      ขนาด {(file.size / 1024).toFixed(1)} KB • ตรวจพบรหัสอักษร: <strong>{detectedEncoding}</strong> • คลิกเพื่อเปลี่ยนไฟล์
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-slate-800">
                      คลิกเลือกหรือลากไฟล์ CSV "ประเภทรายจ่าย" ของฝ่ายบัญชีมาวางที่นี่
                    </p>
                    <p className="text-xs text-slate-500">
                      รองรับทั้งไฟล์คอลัมน์เดียวจาก Express และไฟล์ CSV ที่ส่งออกจากระบบ (UTF-8 / Windows-874)
                    </p>
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {parsedCsv && upsertPreview && (
                <div className="space-y-3">
                  {/* Smart Summary Banner (Zero-Confusion) */}
                  <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-slate-700">
                        <Info className="w-4 h-4 text-[#005aa9] shrink-0" />
                        <span>
                          พบ <strong>{parsedCsv.rows.length}</strong> รายการสุทธิ
                          {parsedCsv.duplicateInFileCount > 0 && (
                            <> (ตัดซ้ำในไฟล์ออก <strong>{parsedCsv.duplicateInFileCount}</strong> แถว)</>
                          )}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                          ใหม่ +{upsertPreview.added}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-semibold">
                          อัปเดต {upsertPreview.updated}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-semibold">
                          มีอยู่แล้ว {upsertPreview.unchanged}
                        </span>
                      </div>

                      {file && (
                        <div className="flex items-center gap-1 text-[11px] text-slate-500">
                          <span>ภาษาไทยเพี้ยน?</span>
                          {(['auto', 'utf-8', 'windows-874'] as const).map(enc => (
                            <button
                              key={enc}
                              type="button"
                              onClick={() => void handleEncodingSwitch(enc)}
                              className={`px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${
                                preferredEncoding === enc
                                  ? 'bg-[#005aa9] text-white border-[#005aa9]'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {enc === 'auto' ? 'อัตโนมัติ' : enc.toUpperCase()}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 pt-1 border-t border-blue-200/60">
                      <span>
                        <strong className="text-[#005aa9]">• รายจ่ายดำเนินงาน ({parsedCsv.expenseCount}):</strong> ใช้ในใบขอตั้งเบิก (DBM) และสมุดรายรับ-รายจ่าย (GL)
                      </span>
                      <span>
                        <strong className="text-indigo-700">• งานปริมาณและราคา ({parsedCsv.boqCount}):</strong> ใช้ในช่องประเภทรายการ BOQ
                      </span>
                      <span>
                        <strong className="text-amber-700">• โอน/เงินยืม/งบดุล ({parsedCsv.internalCount}):</strong> ใช้เฉพาะสมุดรายรับ-รายจ่าย (GL) และกันออกจากงบกำไรขาดทุน (P&L)
                      </span>
                      {parsedCsv.reviewCount > 0 && (
                        <span>
                          <strong className="text-rose-700">• ควรตรวจตามบิลจริง ({parsedCsv.reviewCount}):</strong> กฎหมายภาษีมีเงื่อนไขพิเศษ/หมวดกำกวม
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Filter & Search Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {([
                        { id: 'all', label: `ทั้งหมด (${parsedCsv.rows.length})` },
                        ...(parsedCsv.reviewCount > 0
                          ? [{ id: 'review', label: `ควรตรวจยืนยัน (${parsedCsv.reviewCount})` }]
                          : []),
                        { id: 'add', label: `ใหม่ (${upsertPreview.added})` },
                        { id: 'update', label: `อัปเดต (${upsertPreview.updated})` },
                        { id: 'unchanged', label: `ตรงกัน (${upsertPreview.unchanged})` }
                      ] as const).map(f => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setPreviewFilter(f.id)}
                          className={`px-2.5 py-1 rounded-lg border font-medium cursor-pointer ${
                            previewFilter === f.id
                              ? f.id === 'review'
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-[#005aa9] text-white border-[#005aa9]'
                              : f.id === 'review'
                                ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}

                      <div className="relative ml-1">
                        <select
                          value={kindFilter}
                          onChange={(e) => setKindFilter(e.target.value as 'all' | ExpenseCategoryKind)}
                          aria-label="กรองตามชนิดข้อมูล"
                          className="appearance-none pl-2.5 pr-7 py-1 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 cursor-pointer"
                        >
                          <option value="all">ทุกชนิดข้อมูล</option>
                          <option value="expense">รายจ่ายดำเนินงาน ({parsedCsv.expenseCount})</option>
                          <option value="boq">งาน BOQ ({parsedCsv.boqCount})</option>
                          <option value="internal">งบดุล/โอน/คุมภายใน ({parsedCsv.internalCount})</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>

                    <div className="relative w-full sm:w-64">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={previewSearch}
                        onChange={(e) => setPreviewSearch(e.target.value)}
                        placeholder="ค้นหาชื่อรายการ / หมวดหมู่หลัก..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                      />
                    </div>
                  </div>

                  {/* Preview Table */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="max-h-[38vh] overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0 z-10">
                          <tr>
                            <th className="py-2 px-3 w-8">
                              <input
                                type="checkbox"
                                checked={isAllFilteredChecked}
                                onChange={toggleAllFiltered}
                                className="rounded border-slate-300 text-[#005aa9] cursor-pointer"
                              />
                            </th>
                            <th className="py-2 px-3 w-24">สถานะ</th>
                            <th className="py-2 px-3 w-24">รหัส</th>
                            <th className="py-2 px-3">ชื่อประเภทค่าใช้จ่ายย่อย</th>
                            <th className="py-2 px-3 w-48">หมวดหมู่หลักในรายงาน</th>
                            <th className="py-2 px-3 w-40">นำไปใช้ในหน้า</th>
                            <th className="py-2 px-3 w-24 text-right" title="ภาษีหัก ณ ที่จ่าย / ภาษีมูลค่าเพิ่ม">ภาษี (%)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredPreviewRows.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="py-8 text-center text-slate-400">
                                ไม่พบรายการตามเงื่อนไขที่กรอง
                              </td>
                            </tr>
                          ) : (
                            filteredPreviewRows.map(row => {
                              const diff = upsertPreview.diffs[row.rowKey];
                              const checked = selectedKeys.has(row.rowKey);
                              const effectiveParent = overrideMap[row.rowKey]?.parentCategory || row.parentCategory;
                              const effectiveKind = overrideMap[row.rowKey]?.kind || row.kind;

                              return (
                                <tr
                                  key={row.rowKey}
                                  className={`hover:bg-slate-50/70 ${!checked ? 'opacity-55 bg-slate-50/40' : ''}`}
                                >
                                  <td className="py-2 px-3">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleKey(row.rowKey)}
                                      className="rounded border-slate-300 text-[#005aa9] cursor-pointer"
                                    />
                                  </td>
                                  <td className="py-2 px-3">
                                    {diff?.action === 'add' && (
                                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold text-[10px]">
                                        เพิ่มใหม่
                                      </span>
                                    )}
                                    {diff?.action === 'update' && (
                                      <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold text-[10px]">
                                        อัปเดต
                                      </span>
                                    )}
                                    {diff?.action === 'unchanged' && (
                                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px]">
                                        ตรงกัน
                                      </span>
                                    )}
                                    {diff?.action === 'skip' && (
                                      <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px]">
                                        ข้าม
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-[11px] text-slate-500">
                                    {diff?.assignedCode || row.code}
                                  </td>
                                  <td className="py-2 px-3">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-semibold text-slate-900">{row.cleanName}</span>
                                      {row.confidence === 'review' && !overrideMap[row.rowKey]?.parentCategory && (
                                        <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                                          ตรวจตามบิล
                                        </span>
                                      )}
                                      {(NON_PL_BALANCE_SHEET_CATEGORIES as readonly string[]).includes(effectiveParent) && (
                                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-medium">
                                          งบดุล (ไม่เข้า P&L)
                                        </span>
                                      )}
                                    </div>
                                    {(row.notes || row.taxRuleNote) && (
                                      <div className="text-[10px] text-slate-500 mt-0.5">
                                        {row.notes || row.taxRuleNote}
                                      </div>
                                    )}
                                    {row.aliases.length > 0 && (
                                      <div className="text-[10px] text-slate-400">
                                        จากต้นฉบับ: "{row.aliases[0]}"
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2 px-3">
                                    <select
                                      value={effectiveParent}
                                      onChange={(e) =>
                                        setOverrideMap(prev => ({
                                          ...prev,
                                          [row.rowKey]: {
                                            ...prev[row.rowKey],
                                            parentCategory: e.target.value
                                          }
                                        }))
                                      }
                                      className={`w-full px-2 py-1 border rounded text-[11px] ${
                                        (NON_PL_BALANCE_SHEET_CATEGORIES as readonly string[]).includes(effectiveParent)
                                          ? 'bg-amber-50/70 border-amber-200 text-amber-900 font-medium'
                                          : 'bg-white border-slate-200 text-slate-800'
                                      }`}
                                    >
                                      {EXPENSE_PARENT_CATEGORY_OPTIONS.map(opt => (
                                        <option key={opt} value={opt}>
                                          {opt}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td className="py-2 px-3">
                                    <select
                                      value={effectiveKind}
                                      onChange={(e) =>
                                        setOverrideMap(prev => ({
                                          ...prev,
                                          [row.rowKey]: {
                                            ...prev[row.rowKey],
                                            kind: e.target.value as ExpenseCategoryKind
                                          }
                                        }))
                                      }
                                      className={`w-full px-2 py-1 rounded text-[11px] font-medium ${KIND_BADGE_CLASSES[effectiveKind]}`}
                                    >
                                      {(['expense', 'boq', 'internal'] as ExpenseCategoryKind[]).map(k => (
                                        <option key={k} value={k}>
                                          {KIND_LABELS[k]}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono text-[11px] text-slate-600 whitespace-nowrap">
                                    {row.defaultWhtRate ? `${Math.round(row.defaultWhtRate * 100)}%` : '0%'}
                                    {' / '}
                                    {row.defaultVatRate ? `${Math.round(row.defaultVatRate * 100)}%` : '0%'}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {!importDone && (
          <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
            <div className="text-xs text-slate-500">
              {upsertPreview
                ? `เลือก ${selectedKeys.size} รายการ • เพิ่มใหม่ ${upsertPreview.added} • อัปเดต ${upsertPreview.updated} • ตรงกัน ${upsertPreview.unchanged}`
                : 'รองรับการนำเข้าไฟล์ซ้ำได้เรื่อยๆ ระบบจะจับคู่ชื่อเดิมโดยไม่สร้างรายการซ้ำ'}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClose}
                disabled={isSaving}
                className="min-h-[36px] px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                ปิด
              </button>
              <button
                type="button"
                onClick={() => void handleExecuteImport()}
                disabled={isSaving || !upsertPreview || selectedKeys.size === 0}
                className="min-h-[36px] px-5 py-2 bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
              >
                {isSaving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {isSaving
                    ? 'กำลังบันทึกเข้าฐานข้อมูลกลาง...'
                    : upsertPreview
                      ? `ยืนยันนำเข้า (${upsertPreview.added + upsertPreview.updated} รายการเปลี่ยนแปลง)`
                      : 'ยืนยันนำเข้า'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
