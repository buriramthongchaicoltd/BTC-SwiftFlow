import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileUp,
  Info,
  ShieldCheck,
  X,
} from 'lucide-react';
import { PartnerMasterEntry, PartnerRole } from '../types/procurement';
import { PARTNER_ROLE_LABELS, PARTNER_ROLE_ORDER } from '../utils/partnerUtils';
import {
  PARTNER_MASTER_SAMPLE_CSV,
  PartnerCsvCodeGroup,
  PartnerCsvImportRow,
  decodeCsvArrayBuffer,
  downloadCsvWithBom,
  parsePartnerMasterCsv,
} from '../utils/csvImportUtils';

interface PartnerCsvImportModalProps {
  open: boolean;
  onClose: () => void;
  existingPartners: PartnerMasterEntry[];
  onConfirmImport: (
    rows: PartnerCsvImportRow[],
    options: { syncNameOnMatch: boolean }
  ) => void;
}

const CODE_GROUP_META: Record<
  PartnerCsvCodeGroup,
  { label: string; defaultIncluded: boolean }
> = {
  STANDARD: { label: 'คู่ค้าทั่วไป (101/102/103/992)', defaultIncluded: true },
  NON_EXPRESS: { label: 'นอก Express (131-001+)', defaultIncluded: true },
  AFFILIATE: { label: 'บริษัทในเครือ/กรรมการ (000-*)', defaultIncluded: true },
  GOV: { label: 'หน่วยงานรัฐ/สาธารณูปโภค (100-*)', defaultIncluded: false },
  CONTROL: { label: 'บัญชีคุม/ส่วนกลาง (111/120/121/130/131-000)', defaultIncluded: false },
};

export const PartnerCsvImportModal: React.FC<PartnerCsvImportModalProps> = ({
  open,
  onClose,
  existingPartners,
  onConfirmImport,
}) => {
  const [rawText, setRawText] = useState('');
  const [fileInputKey, setFileInputKey] = useState(0);
  const [includedGroups, setIncludedGroups] = useState<Record<PartnerCsvCodeGroup, boolean>>({
    STANDARD: CODE_GROUP_META.STANDARD.defaultIncluded,
    NON_EXPRESS: CODE_GROUP_META.NON_EXPRESS.defaultIncluded,
    AFFILIATE: CODE_GROUP_META.AFFILIATE.defaultIncluded,
    GOV: CODE_GROUP_META.GOV.defaultIncluded,
    CONTROL: CODE_GROUP_META.CONTROL.defaultIncluded,
  });
  const [syncNameOnMatch, setSyncNameOnMatch] = useState(false);
  const [previewFilter, setPreviewFilter] = useState<'ALL' | 'ACTIONABLE' | 'CREATE' | 'UPDATE'>(
    'ACTIONABLE'
  );
  const [deselectedCodes, setDeselectedCodes] = useState<Set<string>>(new Set());
  const [roleOverrides, setRoleOverrides] = useState<Record<string, PartnerRole>>({});
  const [previewSearch, setPreviewSearch] = useState('');

  useEffect(() => {
    if (open) {
      setRawText('');
      setFileInputKey((k) => k + 1);
      setIncludedGroups({
        STANDARD: CODE_GROUP_META.STANDARD.defaultIncluded,
        NON_EXPRESS: CODE_GROUP_META.NON_EXPRESS.defaultIncluded,
        AFFILIATE: CODE_GROUP_META.AFFILIATE.defaultIncluded,
        GOV: CODE_GROUP_META.GOV.defaultIncluded,
        CONTROL: CODE_GROUP_META.CONTROL.defaultIncluded,
      });
      setSyncNameOnMatch(false);
      setPreviewFilter('ACTIONABLE');
      setDeselectedCodes(new Set());
      setRoleOverrides({});
      setPreviewSearch('');
    }
  }, [open]);

  const parsed = useMemo(() => {
    if (!rawText.trim()) {
      return {
        rows: [] as PartnerCsvImportRow[],
        errors: [] as string[],
        warnings: [] as string[],
        skippedRows: [],
        totalInputRows: 0,
      };
    }
    return parsePartnerMasterCsv(rawText, existingPartners);
  }, [rawText, existingPartners]);

  const rowsWithRoleOverrides = useMemo(() => {
    return parsed.rows.map((r) => {
      const overrideRole = roleOverrides[r.vendorCode];
      const effRoles = overrideRole ? [overrideRole] : r.roles;
      const effectiveAction =
        r.action === 'UNCHANGED' && syncNameOnMatch && r.nameDiffersFromExisting
          ? ('UPDATE' as const)
          : r.action;
      return {
        ...r,
        roles: effRoles,
        effectiveAction,
      };
    });
  }, [parsed.rows, roleOverrides, syncNameOnMatch]);

  const groupFilteredRows = useMemo(() => {
    return rowsWithRoleOverrides.filter((r) => includedGroups[r.codeGroup]);
  }, [rowsWithRoleOverrides, includedGroups]);

  const groupCounts = useMemo(() => {
    const counts: Record<PartnerCsvCodeGroup, number> = {
      STANDARD: 0,
      NON_EXPRESS: 0,
      AFFILIATE: 0,
      GOV: 0,
      CONTROL: 0,
    };
    rowsWithRoleOverrides.forEach((r) => {
      counts[r.codeGroup] += 1;
    });
    return counts;
  }, [rowsWithRoleOverrides]);

  const stats = useMemo(() => {
    let createCount = 0;
    let updateCount = 0;
    let unchangedCount = 0;
    groupFilteredRows.forEach((r) => {
      if (deselectedCodes.has(r.vendorCode)) return;
      if (r.effectiveAction === 'CREATE') createCount += 1;
      else if (r.effectiveAction === 'UPDATE') updateCount += 1;
      else unchangedCount += 1;
    });
    return {
      createCount,
      updateCount,
      unchangedCount,
      actionableCount: createCount + updateCount,
    };
  }, [groupFilteredRows, deselectedCodes]);

  const displayedRows = useMemo(() => {
    const q = previewSearch.trim().toLowerCase();
    return groupFilteredRows.filter((r) => {
      if (previewFilter === 'ACTIONABLE' && r.effectiveAction === 'UNCHANGED') return false;
      if (previewFilter === 'CREATE' && r.effectiveAction !== 'CREATE') return false;
      if (previewFilter === 'UPDATE' && r.effectiveAction !== 'UPDATE') return false;
      if (!q) return true;
      return (
        r.vendorCode.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.accountHolderName.toLowerCase().includes(q) ||
        (r.phone || '').toLowerCase().includes(q) ||
        (r.contactNote || '').toLowerCase().includes(q) ||
        (r.bankAccount?.accountNo || '').toLowerCase().includes(q) ||
        (r.bankAccount?.bankName || '').toLowerCase().includes(q)
      );
    });
  }, [groupFilteredRows, previewFilter, previewSearch]);

  const allDisplayedChecked = useMemo(
    () => displayedRows.length > 0 && displayedRows.every((r) => !deselectedCodes.has(r.vendorCode)),
    [displayedRows, deselectedCodes]
  );

  const actionableSelectedRows = useMemo(() => {
    return groupFilteredRows.filter(
      (r) => !deselectedCodes.has(r.vendorCode) && r.effectiveAction !== 'UNCHANGED'
    );
  }, [groupFilteredRows, deselectedCodes]);

  if (!open) return null;

  const canConfirm = actionableSelectedRows.length > 0 && parsed.errors.length === 0;

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-6xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900">
              นำเข้าทะเบียนคู่ค้า &amp; ผู้รับเหมา (CSV / Excel ตามรหัส Express)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              แยก 1 รหัส Express = 1 รายการ · นำเข้าไฟล์เดิมซ้ำได้โดยไม่ลบหรือทับ Tax ID / เอกสาร / คู่ค้าที่เพิ่มเองในระบบ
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

        {/* Body */}
        <div className="p-5 space-y-3.5 overflow-y-auto flex-1">
          {/* Safety Banner */}
          <div className="px-3.5 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-950 text-[11px] flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div>
                <strong>กฎการแยกชื่อบัญชี / ชื่อร้านอัตโนมัติ:</strong> หากคอลัมน์ 4 เป็นคำทั่วไป/วิธีจ่าย (เช่น <span className="font-mono">เงินสด, เช็คเงินสด, ผู้รับเหมา, ขนส่ง, ค่า...</span>) ระบบจะใช้ <strong>ชื่อบัญชีรับโอน</strong> เป็นชื่อคู่ค้าหลัก และเก็บคำเหล่านั้นไว้ใน <strong>หมายเหตุ</strong> แทน
              </div>
              <div>
                <strong>Re-import แบบปลอดภัย:</strong> จับคู่จาก <strong>รหัส Express</strong> เป็นหลัก แล้วเติมเฉพาะข้อมูลที่ยังว่างและเพิ่มเฉพาะเลขบัญชีใหม่ที่ยังไม่มี — ไม่ลบ/ไม่ทับข้อมูลที่แก้ไว้ในระบบ
              </div>
            </div>
          </div>

          {/* File Input & Sample Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="font-medium text-slate-700">
                เลือกไฟล์ .csv / .tsv (รองรับ UTF-8 และ Excel Windows-874):
              </label>
              <input
                key={fileInputKey}
                type="file"
                accept=".csv,.tsv,.txt"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (reader.result instanceof ArrayBuffer) {
                      setRawText(decodeCsvArrayBuffer(reader.result));
                    } else {
                      setRawText(String(reader.result || ''));
                    }
                  };
                  reader.readAsArrayBuffer(f);
                }}
                className="text-[11px] text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border file:border-slate-300 file:text-[11px] file:font-medium file:bg-white file:text-slate-700 hover:file:bg-slate-50"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setRawText(PARTNER_MASTER_SAMPLE_CSV)}
                className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                <FileUp className="w-3 h-3" />
                <span>วางตัวอย่างทดลอง</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadCsvWithBom('partner_express_template.csv', PARTNER_MASTER_SAMPLE_CSV)
                }
                className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md"
              >
                <Download className="w-3 h-3" />
                <span>ดาวน์โหลดไฟล์ตัวอย่าง (.csv)</span>
              </button>
            </div>
          </div>

          <textarea
            rows={parsed.rows.length > 0 ? 2 : 4}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="เลือกไฟล์ CSV ด้านบน หรือวางตาราง 12 คอลัมน์จาก Excel / Google Sheets (ที่มีคอลัมน์ รหัส, ชื่อบัญชีรับเงินโอน, ชื่อร้านค้า/ผู้รับเหมา, ธนาคาร, เลข/บัญชี...)"
            className="w-full p-2.5 font-mono text-[11px] bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />

          {/* Group Filters & Safe Options */}
          {parsed.rows.length > 0 && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 text-[11px]">
                  เลือกหมวดรหัส Express ที่ต้องการนำเข้า:
                </span>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={syncNameOnMatch}
                    onChange={(e) => setSyncNameOnMatch(e.target.checked)}
                  />
                  <span>อัปเดตชื่อคู่ค้าตาม CSV เมื่อรหัสตรงกัน (ปกติคงชื่อเดิมในระบบไว้)</span>
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(CODE_GROUP_META) as PartnerCsvCodeGroup[]).map((grp) => (
                  <label
                    key={grp}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] cursor-pointer select-none ${
                      includedGroups[grp]
                        ? 'bg-white border-blue-300 text-slate-900 font-medium'
                        : 'bg-slate-100 border-slate-200 text-slate-500'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={includedGroups[grp]}
                      onChange={(e) =>
                        setIncludedGroups((prev) => ({ ...prev, [grp]: e.target.checked }))
                      }
                    />
                    <span>{CODE_GROUP_META[grp].label}</span>
                    <span className="font-mono text-[10px] text-slate-500">
                      ({groupCounts[grp]})
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Summary Badges */}
          {rawText.trim() !== '' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  สร้างใหม่ {stats.createCount} รายการ
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
                  อัปเดตเติมข้อมูล {stats.updateCount} รายการ
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700">
                  ข้อมูลตรงเดิม (ไม่แก้) {stats.unchangedCount}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 text-slate-500">
                  ข้ามแถวว่าง/หัวคั่น {parsed.skippedRows.length}
                </span>
              </div>

              {groupFilteredRows.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={previewSearch}
                    onChange={(e) => setPreviewSearch(e.target.value)}
                    placeholder="ค้นหารหัส / ชื่อ / เลขบัญชีในตัวอย่าง..."
                    className="h-7 w-56 px-2.5 text-[11px] bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                  <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                    {(
                      [
                        { id: 'ACTIONABLE', label: `ที่มีผล (${stats.actionableCount})` },
                        { id: 'CREATE', label: `ใหม่ (${stats.createCount})` },
                        { id: 'UPDATE', label: `อัปเดต (${stats.updateCount})` },
                        { id: 'ALL', label: `ทั้งหมด (${groupFilteredRows.length})` },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setPreviewFilter(t.id)}
                        className={`px-2 py-1 rounded text-[10.5px] font-medium ${
                          previewFilter === t.id
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Errors */}
          {parsed.errors.length > 0 && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-900 rounded-lg space-y-1 max-h-32 overflow-y-auto">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                <span>พบข้อผิดพลาดที่ต้องแก้ไขก่อนนำเข้า:</span>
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
                <span>ข้อสังเกตจากไฟล์:</span>
              </div>
              <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                {parsed.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Preview Table */}
          {groupFilteredRows.length > 0 && (
            <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
              <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[10.5px] text-slate-600">
                <span>
                  ตารางตรวจสอบข้อมูลก่อนนำเข้า (เลื่อนขึ้น-ลง / ซ้าย-ขวา เพื่อตรวจสอบได้ทุกแถว)
                </span>
                <span className="font-mono">
                  แสดง {displayedRows.length} / {groupFilteredRows.length} รายการ
                </span>
              </div>
              <div className="max-h-[44vh] min-h-[220px] overflow-auto ledger-scroll">
                {displayedRows.length === 0 ? (
                  <div className="p-6 text-center text-slate-500 text-[11px]">
                    ไม่พบรายการที่ตรงกับตัวกรองหรือคำค้นหา
                  </div>
                ) : (
                  <table className="w-full min-w-[780px] text-[11px] text-left border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0 z-10 shadow-[0_1px_0_0_#e2e8f0]">
                      <tr>
                        <th className="p-2 w-12 text-center whitespace-nowrap">
                          <label className="inline-flex items-center gap-1 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={allDisplayedChecked}
                              title="เลือก/ยกเลิกทั้งหมดที่แสดง"
                              onChange={(e) => {
                                const checkAll = e.target.checked;
                                setDeselectedCodes((prev) => {
                                  const next = new Set(prev);
                                  displayedRows.forEach((r) => {
                                    if (checkAll) next.delete(r.vendorCode);
                                    else next.add(r.vendorCode);
                                  });
                                  return next;
                                });
                              }}
                            />
                            <span>เลือก</span>
                          </label>
                        </th>
                        <th className="p-2 font-semibold whitespace-nowrap">รหัส Express</th>
                        <th className="p-2 font-semibold">ชื่อคู่ค้าหลัก / ติดต่อ</th>
                        <th className="p-2 font-semibold whitespace-nowrap">บทบาท</th>
                        <th className="p-2 font-semibold">บัญชีรับเงินโอน</th>
                        <th className="p-2 font-semibold whitespace-nowrap">สถานะนำเข้า</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {displayedRows.map((row) => {
                    const checked = !deselectedCodes.has(row.vendorCode);
                    const primaryRole = row.roles[0] || 'SUPPLIER';
                    return (
                      <tr
                        key={row.vendorCode}
                        className={
                          !checked
                            ? 'bg-slate-50/60 text-slate-400'
                            : row.effectiveAction === 'CREATE'
                            ? 'hover:bg-emerald-50/30'
                            : row.effectiveAction === 'UPDATE'
                            ? 'bg-blue-50/20 hover:bg-blue-50/40'
                            : 'text-slate-500 hover:bg-slate-50'
                        }
                      >
                        <td className="p-2 text-center align-top">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setDeselectedCodes((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.delete(row.vendorCode);
                                else next.add(row.vendorCode);
                                return next;
                              });
                            }}
                          />
                        </td>
                        <td className="p-2 align-top font-mono font-semibold text-slate-800 whitespace-nowrap">
                          {row.vendorCode}
                        </td>
                        <td className="p-2 align-top max-w-[260px]">
                          <div className="font-medium text-slate-900">{row.name}</div>
                          {row.usedCol4AsName && (
                            <div className="text-[10px] text-blue-700">
                              ดึงชื่อร้านจาก Col 4 (บัญชีโอน: {row.accountHolderName})
                            </div>
                          )}
                          {(row.phone || row.contactNote) && (
                            <div className="text-[10px] text-slate-500 truncate">
                              {[row.phone, row.contactNote].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="p-2 align-top whitespace-nowrap">
                          <select
                            value={primaryRole}
                            onChange={(e) =>
                              setRoleOverrides((prev) => ({
                                ...prev,
                                [row.vendorCode]: e.target.value as PartnerRole,
                              }))
                            }
                            className="px-1.5 py-0.5 text-[10.5px] bg-white border border-slate-300 rounded"
                          >
                            {PARTNER_ROLE_ORDER.map((r) => (
                              <option key={r} value={r}>
                                {PARTNER_ROLE_LABELS[r]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2 align-top max-w-[230px]">
                          {row.bankAccount ? (
                            <div>
                              <div className="font-mono text-slate-800 whitespace-nowrap flex items-center gap-1.5">
                                <span>
                                  {row.bankAccount.bankName.match(/\(([^)]+)\)/)?.[1] ||
                                    row.bankAccount.bankName}{' '}
                                  {row.bankAccount.accountNo}
                                </span>
                                {row.bankAccount.accountType && (
                                  <span className="font-sans text-[9.5px] px-1 py-0.2 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                    {row.bankAccount.accountType}
                                  </span>
                                )}
                              </div>
                              <div
                                className={`text-[10px] truncate ${
                                  !row.bankAccount.matchesLegalName
                                    ? 'text-amber-700'
                                    : 'text-slate-500'
                                }`}
                              >
                                {row.bankAccount.accountName}
                                {row.bankAccount.bankBranch ? ` (${row.bankAccount.bankBranch})` : ''}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="p-2 align-top whitespace-nowrap">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              row.effectiveAction === 'CREATE'
                                ? 'bg-emerald-100 text-emerald-800'
                                : row.effectiveAction === 'UPDATE'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {row.effectiveAction === 'CREATE'
                              ? 'ใหม่'
                              : row.effectiveAction === 'UPDATE'
                              ? 'อัปเดต'
                              : 'ตรงเดิม'}
                          </span>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {row.diffLabels.join(', ')}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-white">
          <span className="text-[11px] text-slate-500">
            รายการที่ไม่ได้อยู่ในไฟล์ CSV (รวมถึงคู่ค้าที่เพิ่มเองในระบบ) จะคงอยู่เหมือนเดิม 100%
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
                onConfirmImport(actionableSelectedRows, { syncNameOnMatch });
                onClose();
              }}
              className="px-4 py-2 font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-40"
            >
              ยืนยันนำเข้า {actionableSelectedRows.length} รายการ
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
