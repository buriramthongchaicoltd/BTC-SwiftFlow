import React, { useMemo, useState } from 'react';
import { Building2, Lock, X } from 'lucide-react';
import { CompanyProfile, Project } from '../types/procurement';
import { getTodayIso } from '../utils/formatters';
import {
  formatCompanySnapshotForProject,
  normalizeCompanyNameKey,
} from '../utils/companyUtils';

interface CreateProjectModalProps {
  existingCodes: string[];
  companies?: CompanyProfile[];
  editingProject?: Project | null;
  onClose: () => void;
  onCreate: (project: Omit<Project, 'id' | 'createdAt' | 'status'>) => void;
  onUpdate?: (id: string, project: Omit<Project, 'id' | 'createdAt'>) => void;
}

export const CreateProjectModal: React.FC<CreateProjectModalProps> = ({
  existingCodes,
  companies: rawCompanies,
  editingProject,
  onClose,
  onCreate,
  onUpdate,
}) => {
  const companies = useMemo(() => rawCompanies ?? [], [rawCompanies]);

  const defaultCompany = useMemo(() => {
    const active = companies.filter((c) => c.isActive);
    return (
      active.find((c) => c.isDefault) ||
      active.find((c) => c.companyRole === 'MAIN') ||
      active[0] ||
      companies[0]
    );
  }, [companies]);

  const initialMatchedCompany = useMemo(() => {
    if (!editingProject) return defaultCompany;
    if (editingProject.companyId) {
      const byId = companies.find((c) => c.id === editingProject.companyId);
      if (byId) return byId;
    }
    return companies.find(
      (c) => normalizeCompanyNameKey(c.name) === normalizeCompanyNameKey(editingProject.companyName)
    );
  }, [editingProject, companies, defaultCompany]);

  const isEditing = Boolean(editingProject);
  const [code, setCode] = useState(editingProject?.code ?? '');
  const [name, setName] = useState(editingProject?.name ?? '');
  const [selectedCompanyId, setSelectedCompanyId] = useState(
    initialMatchedCompany?.id ?? (editingProject ? '__CUSTOM__' : defaultCompany?.id ?? '')
  );
  const [companyName, setCompanyName] = useState(
    editingProject?.companyName ?? defaultCompany?.name ?? ''
  );
  const [companyBranchCode, setCompanyBranchCode] = useState(
    editingProject?.companyBranchCode ?? initialMatchedCompany?.branchCode ?? ''
  );
  const [companyBranch, setCompanyBranch] = useState(
    editingProject?.companyBranch ?? initialMatchedCompany?.branchLabel ?? ''
  );
  const [companyTaxId, setCompanyTaxId] = useState(
    editingProject?.companyTaxId ?? initialMatchedCompany?.taxId ?? ''
  );
  const [companyAddress, setCompanyAddress] = useState(
    editingProject?.companyAddress ?? initialMatchedCompany?.address ?? ''
  );
  const [companyPhone, setCompanyPhone] = useState(
    editingProject?.companyPhone ?? initialMatchedCompany?.phone ?? ''
  );
  const [companyEmail, setCompanyEmail] = useState(
    editingProject?.companyEmail ?? initialMatchedCompany?.email ?? ''
  );
  const [companyLogoUrl, setCompanyLogoUrl] = useState(
    editingProject?.companyLogoUrl ?? initialMatchedCompany?.logoDataUrl ?? ''
  );
  const [companySignatory, setCompanySignatory] = useState(
    editingProject?.companySignatory ?? initialMatchedCompany?.signatory ?? ''
  );
  const [budgetTotal, setBudgetTotal] = useState(
    editingProject ? String(editingProject.budgetTotal) : ''
  );
  const [startKm, setStartKm] = useState(editingProject?.startKm ?? '');
  const [endKm, setEndKm] = useState(editingProject?.endKm ?? '');
  const [startDate, setStartDate] = useState(editingProject?.startDate || getTodayIso());
  const [endDate, setEndDate] = useState(editingProject?.endDate ?? '');
  const [status, setStatus] = useState<Project['status']>(
    editingProject?.status ?? 'กำลังดำเนินงาน'
  );
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanCode = code.trim();
    const cleanName = name.trim();
    if (!cleanCode || !cleanName) {
      setError('กรุณาระบุรหัสโครงการและชื่อโครงการเต็ม');
      return;
    }
    if (!selectedCompanyId) {
      setError('กรุณาเลือกบริษัทเจ้าของโครงการจากข้อมูลหลัก');
      return;
    }
    if (selectedCompanyId === '__CUSTOM__' && !companyName.trim()) {
      setError('กรุณาระบุชื่อบริษัทสำหรับโครงการนี้');
      return;
    }
    if (/[\\/]/.test(cleanCode)) {
      setError('รหัสโครงการห้ามมีเครื่องหมาย / หรือ \\');
      return;
    }
    const otherCodes = editingProject
      ? existingCodes.filter(
          (c) => c.toLowerCase() !== editingProject.code.trim().toLowerCase()
        )
      : existingCodes;
    if (otherCodes.some((c) => c.toLowerCase() === cleanCode.toLowerCase())) {
      setError(`รหัสโครงการ "${cleanCode}" มีอยู่ในระบบแล้ว`);
      return;
    }
    const numBudget = budgetTotal ? Number(budgetTotal.replace(/,/g, '')) : 0;
    if (!Number.isFinite(numBudget) || numBudget < 0) {
      setError('งบประมาณรวมต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
      return;
    }
    if (startDate && endDate && startDate > endDate) {
      setError('วันที่เริ่มต้นต้องไม่อยู่หลังวันที่สิ้นสุด');
      return;
    }

    const selectedMaster =
      selectedCompanyId && selectedCompanyId !== '__CUSTOM__'
        ? companies.find((c) => c.id === selectedCompanyId)
        : undefined;

    const basePayload = {
      code: cleanCode,
      name: cleanName,
      companyId: selectedMaster ? selectedMaster.id : undefined,
      companyName: companyName.trim() || selectedMaster?.name || '',
      companyBranchCode: companyBranchCode.trim() || undefined,
      companyBranch: companyBranch.trim() || undefined,
      companyTaxId: companyTaxId.trim() || undefined,
      companyAddress: companyAddress.trim() || undefined,
      companyPhone: companyPhone.trim() || undefined,
      companyEmail: companyEmail.trim() || undefined,
      companyLogoUrl: companyLogoUrl.trim() || undefined,
      companySignatory: companySignatory.trim() || undefined,
      budgetTotal: numBudget,
      startKm: startKm.trim(),
      endKm: endKm.trim(),
      startDate,
      endDate,
    };

    if (editingProject && onUpdate) {
      onUpdate(editingProject.id, {
        ...basePayload,
        status,
      });
    } else {
      onCreate(basePayload);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl shadow-lg overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isEditing
                ? `แก้ไขข้อมูลโครงการ [${editingProject?.code}]`
                : 'สร้างโครงการก่อสร้างใหม่'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isEditing
                ? 'ปรับปรุงข้อมูลสัญญา รหัสโครงการ หรือเปลี่ยนสถานะเป็นปิดโครงการ'
                : 'ตั้งค่าทะเบียนโครงการใหม่เพื่อแยก BOQ, PO, DO และเอกสารการเงินออกจากโครงการเดิม'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                รหัสโครงการ (ชื่อย่อ) <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="เช่น HGH-24-KM30"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                งบประมาณรวมตามสัญญา (บาท)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={budgetTotal}
                onChange={(e) => setBudgetTotal(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ชื่อโครงการเต็ม <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ระบุชื่อโครงการเต็มตามสัญญา"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="sm:col-span-2 border border-slate-200 rounded-lg p-3 bg-slate-50/70 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-blue-700" />
                  <span>เลือกบริษัทเจ้าของโครงการ / ออกหัวบิล (จากฐานข้อมูลส่วนกลาง)</span>
                </label>
              </div>

              <select
                aria-label="เลือกบริษัทเจ้าของโครงการ"
                value={selectedCompanyId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedCompanyId(id);
                  if (id === '__CUSTOM__') return;
                  const found = companies.find((c) => c.id === id);
                  if (found) {
                    const snap = formatCompanySnapshotForProject(found);
                    setCompanyName(snap.companyName);
                    setCompanyBranchCode(snap.companyBranchCode || '');
                    setCompanyBranch(snap.companyBranch || '');
                    setCompanyTaxId(snap.companyTaxId || '');
                    setCompanyAddress(snap.companyAddress || '');
                    setCompanyPhone(snap.companyPhone || '');
                    setCompanyEmail(snap.companyEmail || '');
                    setCompanyLogoUrl(snap.companyLogoUrl || '');
                    if (snap.companySignatory) {
                      setCompanySignatory(snap.companySignatory);
                    }
                  }
                }}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-medium text-slate-900"
              >
                {companies.length === 0 && (
                  <option value="" disabled>
                    -- ยังไม่มีบริษัทในข้อมูลหลัก --
                  </option>
                )}
                {companies
                  .filter((c) => c.isActive || c.id === selectedCompanyId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyRole === 'MAIN' ? '[บริษัทแม่] ' : '[บริษัทในเครือ] '}
                      {c.name}
                      {c.branchLabel || c.branchCode
                        ? ` (${c.branchLabel || 'สาขา'}${c.branchCode ? ` ${c.branchCode}` : ''})`
                        : ''}
                    </option>
                  ))}
                {isEditing && (
                  <option value="__CUSTOM__">-- กำหนดชื่อ/รายละเอียดบริษัทเองเฉพาะโครงการนี้ --</option>
                )}
              </select>

              {companies.length === 0 && (
                <p className="text-[11px] text-amber-800">
                  ยังไม่มีบริษัทในข้อมูลหลัก กรุณาเพิ่มบริษัทที่เมนูข้อมูลหลักก่อนสร้างโครงการ
                </p>
              )}

              {selectedCompanyId && selectedCompanyId !== '__CUSTOM__' && (
                <div className="flex items-start gap-3 p-2.5 bg-white border border-slate-200 rounded-md text-[11px]">
                  {companyLogoUrl && (
                    <img
                      src={companyLogoUrl}
                      alt={companyName}
                      className="h-10 max-w-[96px] object-contain shrink-0"
                    />
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold text-slate-900">
                      {companyName}{' '}
                      {(companyBranch || companyBranchCode) && (
                        <span className="font-normal text-slate-500">
                          ({companyBranch || 'สาขา'}
                          {companyBranchCode ? ` · ${companyBranchCode}` : ''})
                        </span>
                      )}
                    </div>
                    <div className="text-slate-600">{companyAddress || '-'}</div>
                    <div className="text-slate-500 font-mono">
                      Tax: {companyTaxId || '-'}
                      {companyPhone ? ` · โทร ${companyPhone}` : ''}
                      {companyEmail ? ` · ${companyEmail}` : ''}
                    </div>
                  </div>
                </div>
              )}

              {selectedCompanyId === '__CUSTOM__' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      ชื่อบริษัทผู้รับจ้างหลัก / ผู้ว่าจ้าง
                    </label>
                    <input
                      type="text"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      เลขประจำตัวผู้เสียภาษี (13 หลัก)
                    </label>
                    <input
                      type="text"
                      value={companyTaxId}
                      onChange={(e) => setCompanyTaxId(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      เบอร์โทร / E-Mail
                    </label>
                    <input
                      type="text"
                      value={companyPhone}
                      onChange={(e) => setCompanyPhone(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      ที่อยู่สำนักงาน
                    </label>
                    <input
                      type="text"
                      value={companyAddress}
                      onChange={(e) => setCompanyAddress(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  ผู้มีอำนาจลงนามประจำโครงการ (ใช้ในสัญญาผู้รับเหมา)
                </label>
                <input
                  type="text"
                  value={companySignatory}
                  onChange={(e) => setCompanySignatory(e.target.value)}
                  placeholder="เช่น นายสมชาย ใจดี (กรรมการ) — เว้นว่างเพื่อใช้ค่าจากฐานข้อมูลบริษัท"
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">จุดเริ่มต้น (กม. / โซน)</label>
              <input
                type="text"
                value={startKm}
                onChange={(e) => setStartKm(e.target.value)}
                placeholder="เช่น 0+000"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">จุดสิ้นสุด (กม. / โซน)</label>
              <input
                type="text"
                value={endKm}
                onChange={(e) => setEndKm(e.target.value)}
                placeholder="เช่น 15+500"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">วันที่เริ่มต้นสัญญา</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">วันที่สิ้นสุดสัญญา</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            {isEditing && (
              <div className="sm:col-span-2 pt-1">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  สถานะโครงการ
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setStatus('กำลังดำเนินงาน')}
                    className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors ${
                      status === 'กำลังดำเนินงาน'
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                        : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-semibold">กำลังดำเนินงาน</div>
                    <div className="text-[11px] opacity-80">บันทึก แก้ไข และวางบิลได้ตามปกติ</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatus('ปิดโครงการ')}
                    className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors ${
                      status === 'ปิดโครงการ'
                        ? 'bg-amber-50 border-amber-400 text-amber-950'
                        : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-semibold flex items-center gap-1">
                      <Lock className="w-3 h-3" /> ปิดโครงการ (อ่านอย่างเดียว)
                    </div>
                    <div className="text-[11px] opacity-80">ดูข้อมูล/พิมพ์ย้อนหลังได้ ห้ามคีย์เพิ่ม</div>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
            >
              {isEditing ? 'บันทึกการแก้ไขโครงการ' : 'สร้างโครงการใหม่'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

