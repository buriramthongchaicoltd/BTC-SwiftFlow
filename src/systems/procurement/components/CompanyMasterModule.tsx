import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Image as ImageIcon,
  Landmark,
  Network,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppSettings,
  CompanyProfile,
  CompanyRole,
  Project,
  UserProfile,
  UserRole,
} from '../types/procurement';
import {
  DEFAULT_MAIN_COMPANY_ID,
  DEFAULT_MAIN_COMPANY_LOGO,
  FALLBACK_EXTERNAL_MAIN_LOGO,
  compressLogoImageFile,
  countCompanyProjectReferences,
  normalizeCompanyNameKey,
  normalizeTaxId13,
} from '../utils/companyUtils';
import { isValidThaiTaxChecksum } from '../utils/partnerUtils';

interface CompanyMasterModuleProps {
  companies: CompanyProfile[];
  projects: Project[];
  isReadOnly?: boolean;
  isModal?: boolean;
  showSystemSettings?: boolean;
  onClose?: () => void;
  role?: UserRole;
  appSettings?: AppSettings;
  onUpdateAppSettings?: (next: AppSettings) => void;
  currentUserId?: string;
  onSelfProfileUpdated?: (profile: UserProfile) => void;
  onAddCompany: (
    payload: Omit<CompanyProfile, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  onUpdateCompany: (
    id: string,
    payload: Omit<CompanyProfile, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  onDeleteCompany: (id: string) => void;
}

export const CompanyMasterModule: React.FC<CompanyMasterModuleProps> = ({
  companies,
  projects,
  isReadOnly = false,
  isModal = false,
  showSystemSettings = true,
  onClose,
  role = 'admin',
  appSettings,
  onUpdateAppSettings,
  currentUserId,
  onSelfProfileUpdated,
  onAddCompany,
  onUpdateCompany,
  onDeleteCompany,
}) => {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | CompanyRole>('ALL');
  const [showInactive, setShowInactive] = useState(false);
  const [brokenLogoIds, setBrokenLogoIds] = useState<Record<string, boolean>>({});

  // Add / Edit Form Modal
  const [showForm, setShowForm] = useState(false);
  const [editingCompany, setEditingCompany] = useState<CompanyProfile | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [companyRole, setCompanyRole] = useState<CompanyRole>('AFFILIATE');
  const [parentCompanyId, setParentCompanyId] = useState('');
  const [branchCode, setBranchCode] = useState('00000');
  const [branchLabel, setBranchLabel] = useState('สำนักงานใหญ่');
  const [taxId, setTaxId] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [signatory, setSignatory] = useState('');
  const [logoDataUrl, setLogoDataUrl] = useState('');
  const [logoPreviewError, setLogoPreviewError] = useState(false);
  const [isDefault, setIsDefault] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const mainCompany = useMemo(
    () =>
      companies.find((c) => c.companyRole === 'MAIN' && c.isActive) ||
      companies.find((c) => c.companyRole === 'MAIN') ||
      companies[0],
    [companies]
  );

  const companyById = useMemo(() => {
    const m = new Map<string, CompanyProfile>();
    companies.forEach((c) => m.set(c.id, c));
    return m;
  }, [companies]);

  const counts = useMemo(() => {
    const active = companies.filter((c) => c.isActive);
    const mains = active.filter((c) => c.companyRole === 'MAIN');
    const affiliates = active.filter((c) => c.companyRole === 'AFFILIATE');
    return {
      total: companies.length,
      activeCount: active.length,
      mainCount: mains.length,
      affiliateCount: affiliates.length,
    };
  }, [companies]);

  const sortedFilteredCompanies = useMemo(() => {
    const q = normalizeCompanyNameKey(search);
    return [...companies]
      .filter((c) => {
        if (!showInactive && !c.isActive) return false;
        if (roleFilter !== 'ALL' && c.companyRole !== roleFilter) return false;
        if (!q) return true;
        return (
          normalizeCompanyNameKey(c.name).includes(q) ||
          normalizeCompanyNameKey(c.code).includes(q) ||
          normalizeCompanyNameKey(c.taxId).includes(q) ||
          normalizeCompanyNameKey(c.address).includes(q) ||
          normalizeCompanyNameKey(c.email || '').includes(q)
        );
      })
      .sort((a, b) => {
        if (a.companyRole !== b.companyRole) return a.companyRole === 'MAIN' ? -1 : 1;
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        return a.name.localeCompare(b.name, 'th');
      });
  }, [companies, search, roleFilter, showInactive]);

  const openAddModal = () => {
    setEditingCompany(null);
    setCode('');
    setName('');
    setCompanyRole(companies.some((c) => c.companyRole === 'MAIN') ? 'AFFILIATE' : 'MAIN');
    setParentCompanyId(mainCompany?.id || '');
    setBranchCode('00000');
    setBranchLabel('สำนักงานใหญ่');
    setTaxId('');
    setAddress('');
    setPhone('');
    setEmail('');
    setSignatory('');
    setLogoDataUrl('');
    setLogoPreviewError(false);
    setIsDefault(companies.length === 0);
    setIsActive(true);
    setFormError('');
    setShowForm(true);
  };

  const openEditModal = (c: CompanyProfile) => {
    setEditingCompany(c);
    setCode(c.code);
    setName(c.name);
    setCompanyRole(c.companyRole);
    setParentCompanyId(c.parentCompanyId || (c.companyRole === 'AFFILIATE' ? mainCompany?.id || '' : ''));
    setBranchCode(c.branchCode || (c.branchLabel?.includes('สำนักงานใหญ่') ? '00000' : ''));
    setBranchLabel(c.branchLabel || 'สำนักงานใหญ่');
    setTaxId(c.taxId);
    setAddress(c.address);
    setPhone(c.phone || '');
    setEmail(c.email || '');
    setSignatory(c.signatory || '');
    setLogoDataUrl(c.logoDataUrl || '');
    setLogoPreviewError(false);
    setIsDefault(Boolean(c.isDefault));
    setIsActive(c.isActive);
    setFormError('');
    setShowForm(true);
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    try {
      const compressed = await compressLogoImageFile(file);
      setLogoDataUrl(compressed);
      setLogoPreviewError(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ไม่สามารถอัปโหลดรูปโลโก้ได้');
    } finally {
      e.target.value = '';
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const cleanCode = code.trim().toUpperCase();
    const cleanName = name.trim();
    const cleanTaxId = normalizeTaxId13(taxId);
    const cleanAddress = address.trim();

    if (!cleanCode || !cleanName) {
      setFormError('กรุณาระบุชื่อย่อ (รหัสบริษัท) และชื่อบริษัทเต็ม');
      return;
    }
    if (!cleanAddress) {
      setFormError('กรุณาระบุที่อยู่สำหรับออกหัวบิลและสัญญา');
      return;
    }
    if (cleanTaxId && cleanTaxId.length !== 13) {
      setFormError('เลขประจำตัวผู้เสียภาษีต้องครบ 13 หลัก (หรือเว้นว่างชั่วคราว)');
      return;
    }
    const cleanBranchCode = normalizeTaxId13(branchCode);
    if (cleanBranchCode && cleanBranchCode.length !== 5) {
      setFormError('รหัสสาขา (ภ.พ.20) ต้องเป็นตัวเลข 5 หลัก เช่น 00000 (สำนักงานใหญ่)');
      return;
    }

    const dupCode = companies.find(
      (c) =>
        c.id !== editingCompany?.id &&
        c.code.trim().toUpperCase() === cleanCode
    );
    if (dupCode) {
      setFormError(`รหัสบริษัท "${cleanCode}" ถูกใช้แล้วโดย ${dupCode.name}`);
      return;
    }

    const dupName = companies.find(
      (c) =>
        c.id !== editingCompany?.id &&
        normalizeCompanyNameKey(c.name) === normalizeCompanyNameKey(cleanName) &&
        normalizeCompanyNameKey(c.branchCode || '') === normalizeCompanyNameKey(cleanBranchCode) &&
        normalizeCompanyNameKey(c.branchLabel || '') === normalizeCompanyNameKey(branchLabel.trim())
    );
    if (dupName) {
      setFormError(`บริษัท "${cleanName}" (${branchLabel.trim() || '-'}) มีอยู่แล้วในฐานข้อมูล`);
      return;
    }

    const payload: Omit<CompanyProfile, 'id' | 'createdAt' | 'updatedAt'> = {
      code: cleanCode,
      name: cleanName,
      companyRole,
      parentCompanyId:
        companyRole === 'AFFILIATE' ? parentCompanyId || mainCompany?.id || undefined : undefined,
      branchCode: cleanBranchCode || undefined,
      branchLabel: branchLabel.trim() || undefined,
      taxId: cleanTaxId,
      address: cleanAddress,
      phone: phone.trim() || undefined,
      email: email.trim() || undefined,
      signatory: signatory.trim() || undefined,
      logoDataUrl: logoDataUrl.trim() || undefined,
      isDefault,
      isActive,
    };

    if (editingCompany) {
      onUpdateCompany(editingCompany.id, payload);
    } else {
      onAddCompany(payload);
    }
    setShowForm(false);
    setEditingCompany(null);
  };

  const content = (
    <div className="space-y-3">
      {/* Compact Header & Unified Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-700 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900">
                บริษัท &amp; บริษัทในเครือ (ใช้ร่วมกันทุกโครงการ)
              </h2>
              <span className="text-[11px] text-slate-500 font-mono">
                · ทั้งหมด {counts.total} (แม่ {counts.mainCount} / เครือ {counts.affiliateCount}) ·
                ใช้งาน {projects.length} โครงการ
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!isReadOnly && (
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>เพิ่มบริษัท</span>
              </button>
            )}
            {isModal && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                <X className="w-3.5 h-3.5" />
                <span>ปิด</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg text-xs">
              {(
                [
                  { id: 'ALL', label: 'ทั้งหมด' },
                  { id: 'MAIN', label: 'บริษัทหลัก' },
                  { id: 'AFFILIATE', label: 'บริษัทในเครือ' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRoleFilter(tab.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
                    roleFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer ml-1">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>แสดงปิดใช้งาน</span>
            </label>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อบริษัท / รหัส / Tax ID..."
              className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* Compact ERP Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">โลโก้ / รหัส</th>
                <th className="py-2.5 px-3 font-semibold">ชื่อบริษัท &amp; สาขา / ที่อยู่ (ภ.พ.20)</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">เลขภาษี / ติดต่อ</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">โครงการที่ผูกหัวบิล</th>
                {!isReadOnly && (
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">จัดการ</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedFilteredCompanies.length === 0 ? (
                <tr>
                  <td
                    colSpan={isReadOnly ? 4 : 5}
                    className="py-8 text-center text-xs text-slate-400"
                  >
                    ไม่พบบริษัทตามเงื่อนไขที่ค้นหา
                  </td>
                </tr>
              ) : (
                sortedFilteredCompanies.map((comp) => {
                  const linkedProjects = countCompanyProjectReferences(projects, comp);
                  const parent = comp.parentCompanyId
                    ? companyById.get(comp.parentCompanyId)
                    : undefined;
                  const isMain = comp.companyRole === 'MAIN';
                  const canDelete =
                    !isReadOnly &&
                    linkedProjects.length === 0 &&
                    !(isMain && counts.mainCount <= 1);
                  const isLogoOk = Boolean(comp.logoDataUrl) && !brokenLogoIds[comp.id];
                  const branchSummary = [comp.branchLabel, comp.branchCode ? `สาขา ${comp.branchCode}` : '']
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <tr
                      key={comp.id}
                      onClick={() => {
                        if (!isReadOnly) openEditModal(comp);
                      }}
                      className={`transition-colors ${
                        !isReadOnly ? 'cursor-pointer hover:bg-slate-50/80' : ''
                      } ${!comp.isActive ? 'bg-slate-50/70 opacity-65' : ''}`}
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap align-top">
                        <div className="flex items-center gap-2.5">
                          <div className="w-12 h-8 rounded border border-slate-200 bg-slate-50 flex items-center justify-center p-1 shrink-0 overflow-hidden">
                            {isLogoOk ? (
                              <img
                                src={comp.logoDataUrl}
                                alt={comp.code}
                                onError={() =>
                                  setBrokenLogoIds((prev) => ({ ...prev, [comp.id]: true }))
                                }
                                className="max-h-full max-w-full object-contain"
                              />
                            ) : (
                              <ImageIcon className="w-3.5 h-3.5 text-slate-300" />
                            )}
                          </div>
                          <div>
                            <div className="flex items-center gap-1">
                              <span className="font-mono font-bold text-slate-900">
                                {comp.code}
                              </span>
                              {comp.isDefault && (
                                <Star
                                  className="w-3 h-3 fill-amber-500 text-amber-500"
                                  aria-label="ค่าเริ่มต้นโครงการใหม่"
                                />
                              )}
                            </div>
                            <div className="text-[10.5px] text-slate-500">
                              {isMain
                                ? 'บริษัทหลัก'
                                : parent
                                ? `ในเครือ (${parent.code})`
                                : 'บริษัทในเครือ'}
                              {!comp.isActive ? ' · ปิด' : ''}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top max-w-md">
                        <div className="font-semibold text-slate-900 truncate" title={comp.name}>
                          {comp.name}
                          {branchSummary && (
                            <span className="ml-1.5 font-normal text-[11px] text-slate-500">
                              ({branchSummary})
                            </span>
                          )}
                        </div>
                        <div
                          className="text-[11px] text-slate-500 truncate mt-0.5"
                          title={comp.address}
                        >
                          {comp.address}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap align-top">
                        <div className="font-mono text-slate-800 flex items-center gap-1">
                          <span>{comp.taxId || '-'}</span>
                          {normalizeTaxId13(comp.taxId).length === 13 &&
                            !isValidThaiTaxChecksum(comp.taxId) && (
                              <AlertTriangle
                                className="w-3 h-3 text-amber-600 shrink-0"
                                aria-label="เลข 13 หลักไม่ตรง Checksum"
                              />
                            )}
                        </div>
                        <div className="text-[10.5px] text-slate-500 truncate max-w-[200px] mt-0.5">
                          {[comp.phone, comp.signatory || comp.email].filter(Boolean).join(' · ') || '-'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap align-top">
                        {linkedProjects.length === 0 ? (
                          <span className="text-slate-400">0 โครงการ</span>
                        ) : (
                          <div
                            className="space-y-0.5"
                            title={linkedProjects.map((p) => `${p.code}: ${p.name}`).join('\n')}
                          >
                            <div className="font-medium text-slate-800">
                              {linkedProjects.length} โครงการ
                            </div>
                            <div className="text-[10.5px] font-mono text-slate-500">
                              {linkedProjects
                                .slice(0, 2)
                                .map((p) => p.code)
                                .join(', ')}
                              {linkedProjects.length > 2 ? ` +${linkedProjects.length - 2}` : ''}
                            </div>
                          </div>
                        )}
                      </td>

                      {!isReadOnly && (
                        <td
                          className="py-2.5 px-3 text-right whitespace-nowrap align-top"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(comp)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>แก้ไข</span>
                            </button>

                            {confirmDeleteId === comp.id ? (
                              <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 rounded px-1.5 py-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteId(null);
                                    onDeleteCompany(comp.id);
                                  }}
                                  className="px-1.5 py-0.5 text-[10px] font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded"
                                >
                                  ยืนยันลบ
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-1 text-[10px] text-slate-600"
                                >
                                  ยกเลิก
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={!canDelete}
                                title={
                                  linkedProjects.length > 0
                                    ? `มี ${linkedProjects.length} โครงการอ้างอิงอยู่`
                                    : isMain && counts.mainCount <= 1
                                    ? 'ไม่สามารถลบบริษัทหลักเดียวในระบบได้'
                                    : 'ลบบริษัท'
                                }
                                onClick={() => setConfirmDeleteId(comp.id)}
                                className="p-1 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded disabled:opacity-30 disabled:cursor-not-allowed"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Company Modal */}
      {showForm && (
        <div
          className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {editingCompany
                    ? `แก้ไขข้อมูลบริษัท [${editingCompany.code}]`
                    : 'เพิ่มบริษัท / บริษัทในเครือใหม่'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  ข้อมูลและโลโก้นี้จะใช้เป็นหัวบิลร่วมกันทุกโครงการที่เลือกบริษัทนี้
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 overflow-y-auto text-xs">
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Company Role Switcher */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setCompanyRole('MAIN')}
                  className={`p-3 rounded-lg border text-left transition-colors ${
                    companyRole === 'MAIN'
                      ? 'bg-blue-50 border-blue-400 text-blue-950'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5" />
                    <span>บริษัทหลัก (บริษัทแม่)</span>
                  </div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    นิติบุคคลหลักของกลุ่มบริษัท (กำหนดบริษัทแม่ได้ 1 แห่ง)
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCompanyRole('AFFILIATE');
                    if (!parentCompanyId && mainCompany) {
                      setParentCompanyId(mainCompany.id);
                    }
                  }}
                  className={`p-3 rounded-lg border text-left transition-colors ${
                    companyRole === 'AFFILIATE'
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    <Network className="w-3.5 h-3.5" />
                    <span>บริษัทในเครือ</span>
                  </div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    บริษัทย่อย / กิจการร่วมค้า / บริษัทขนส่งในเครือ
                  </div>
                </button>
              </div>

              {companyRole === 'AFFILIATE' && companies.length > 0 && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    สังกัดบริษัทหลัก (บริษัทแม่)
                  </label>
                  <select
                    value={parentCompanyId}
                    onChange={(e) => setParentCompanyId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- ไม่ระบุบริษัทแม่ --</option>
                    {companies
                      .filter((c) => c.id !== editingCompany?.id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          [{c.code}] {c.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-4">
                  <label className="block font-medium text-slate-700 mb-1">
                    รหัส / ชื่อย่อบริษัท <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="เช่น BRTC, BRTC-TR"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase"
                  />
                </div>
                <div className="sm:col-span-8">
                  <label className="block font-medium text-slate-700 mb-1">
                    ชื่อบริษัทเต็ม (แสดงหัวบิล) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="เช่น บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block font-medium text-slate-700 mb-1">
                    รหัสสาขา 5 หลัก (ภ.พ.20)
                  </label>
                  <input
                    type="text"
                    maxLength={5}
                    value={branchCode}
                    onChange={(e) => setBranchCode(e.target.value.replace(/\D/g, '').slice(0, 5))}
                    placeholder="00000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className="block font-medium text-slate-700 mb-1">
                    ชื่อสาขา (แสดงหัวบิล)
                  </label>
                  <input
                    type="text"
                    value={branchLabel}
                    onChange={(e) => setBranchLabel(e.target.value)}
                    placeholder="สำนักงานใหญ่ หรือ สาขานางรอง"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-5">
                  <label className="block font-medium text-slate-700 mb-1">
                    เลขประจำตัวผู้เสียภาษี (13 หลัก)
                  </label>
                  <input
                    type="text"
                    maxLength={17}
                    value={taxId}
                    onChange={(e) => setTaxId(e.target.value)}
                    placeholder="0315559001144"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                  {normalizeTaxId13(taxId).length === 13 &&
                    !isValidThaiTaxChecksum(taxId) && (
                      <p className="mt-1 text-[10px] text-amber-700">
                        เลข 13 หลักไม่ตรง Checksum กรมสรรพากร — โปรดตรวจเทียบหนังสือรับรอง/ภ.พ.20
                      </p>
                    )}
                </div>

                <div className="sm:col-span-6">
                  <label className="block font-medium text-slate-700 mb-1">เบอร์โทรศัพท์</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="044-611134, 611835"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>

                <div className="sm:col-span-6">
                  <label className="block font-medium text-slate-700 mb-1">E-Mail</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="brtc2024.pur@gmail.com"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>

                <div className="sm:col-span-12">
                  <label className="block font-medium text-slate-700 mb-1">
                    ที่อยู่สำนักงาน (แสดงบนหัวบิลและสัญญา) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="31/2 ถนนอินจันทร์ณรงค์ ต.ในเมือง อ.เมือง จ.บุรีรัมย์ 31000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-12">
                  <label className="block font-medium text-slate-700 mb-1">
                    ผู้มีอำนาจลงนามเริ่มต้น (ดึงเข้าหัวสัญญาอัตโนมัติ)
                  </label>
                  <input
                    type="text"
                    value={signatory}
                    onChange={(e) => setSignatory(e.target.value)}
                    placeholder="เช่น นายสมชาย ธงชัย (กรรมการผู้จัดการ)"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Logo Configuration */}
              <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/70 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    โลโก้บริษัท (แสดงบนหัวบิล A4 ทุกฉบับ)
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={handleUploadLogo}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-800 bg-white border border-blue-300 hover:bg-blue-50 rounded"
                    >
                      <Upload className="w-3 h-3" />
                      <span>อัปโหลดรูปโลโก้</span>
                    </button>
                    {companyRole === 'AFFILIATE' && mainCompany?.logoDataUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setLogoDataUrl(mainCompany.logoDataUrl || '');
                          setLogoPreviewError(false);
                        }}
                        className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded"
                      >
                        ใช้โลโก้บริษัทแม่
                      </button>
                    )}
                    {(editingCompany?.id === DEFAULT_MAIN_COMPANY_ID ||
                      companyRole === 'MAIN') && (
                      <button
                        type="button"
                        onClick={() => {
                          setLogoDataUrl(DEFAULT_MAIN_COMPANY_LOGO);
                          setLogoPreviewError(false);
                        }}
                        className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded"
                      >
                        ใช้โลโก้ BRTC ในระบบ
                      </button>
                    )}
                    {logoDataUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setLogoDataUrl('');
                          setLogoPreviewError(false);
                        }}
                        className="px-2 py-1 text-[11px] text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 rounded"
                      >
                        ล้างโลโก้
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                  <div className="w-36 h-16 border border-slate-300 bg-white rounded flex items-center justify-center p-1.5 shrink-0 overflow-hidden">
                    {logoDataUrl && !logoPreviewError ? (
                      <img
                        src={logoDataUrl}
                        alt="Logo preview"
                        onError={() => setLogoPreviewError(true)}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[10px] text-slate-400">
                        {logoPreviewError ? 'โหลดภาพจาก URL ไม่ได้' : 'ไม่มีโลโก้'}
                      </span>
                    )}
                  </div>
                  <div className="flex-1 w-full space-y-1">
                    <input
                      type="text"
                      value={logoDataUrl.startsWith('data:') ? '' : logoDataUrl}
                      onChange={(e) => {
                        setLogoDataUrl(e.target.value);
                        setLogoPreviewError(false);
                      }}
                      placeholder={
                        logoDataUrl.startsWith('data:')
                          ? '(กำลังใช้ไฟล์รูปภาพที่อัปโหลดเข้าเครื่อง — หรือวาง URL ใหม่เพื่อแทนที่)'
                          : `วางลิงก์ URL รูปภาพ หรือ Path ในระบบ เช่น ${DEFAULT_MAIN_COMPANY_LOGO}`
                      }
                      className="w-full px-2.5 py-1.5 text-[11px] bg-white border border-slate-300 rounded font-mono"
                    />
                    <div className="text-[10.5px] text-slate-500">
                      แนะนำให้อัปโหลดไฟล์โลโก้หรือใช้ไฟล์ในระบบ (เช่น{' '}
                      <span className="font-mono">{DEFAULT_MAIN_COMPANY_LOGO}</span>) เพื่อให้พิมพ์ PDF ได้เสมอโดยไม่พึ่งเว็บฝากรูปภายนอก (ลิงก์สำรอง: {FALLBACK_EXTERNAL_MAIN_LOGO})
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isDefault}
                    onChange={(e) => setIsDefault(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  <span className="font-medium text-slate-800">
                    ตั้งเป็นบริษัทค่าเริ่มต้นเมื่อสร้างโครงการใหม่
                  </span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-700"
                  />
                  <span className="font-medium text-slate-800">เปิดใช้งาน</span>
                </label>
              </div>

              {editingCompany && countCompanyProjectReferences(projects, editingCompany).length > 0 && (
                <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-[11px] text-blue-900 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                  <span>
                    เมื่อบันทึกแก้ไข ระบบจะอัปเดตหัวบิลให้โครงการสถานะ <strong>&ldquo;กำลังดำเนินงาน&rdquo;</strong> ที่ผูกกับบริษัทนี้ทุกโครงการโดยอัตโนมัติ (ส่วนโครงการที่ &ldquo;ปิดโครงการ&rdquo; แล้วจะคงข้อมูลหัวบิลเดิมไว้เพื่อความถูกต้องย้อนหลัง)
                  </span>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  {editingCompany ? 'บันทึกการแก้ไขบริษัท' : 'เพิ่มบริษัทเข้าระบบ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );

  if (isModal) {
    return (
      <div
        className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
      >
        <div className="bg-slate-50 rounded-xl w-full max-w-5xl max-h-[92vh] overflow-y-auto p-5 border border-slate-200 shadow-2xl">
          {content}
        </div>
      </div>
    );
  }

  return content;
};
