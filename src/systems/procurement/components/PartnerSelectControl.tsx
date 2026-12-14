import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { PartnerMasterEntry, PartnerRole, UserRole } from '../types/procurement';
import {
  PARTNER_ROLE_LABELS,
  PARTNER_ROLE_ORDER,
  getPrimaryBankAccount,
  normalizePartnerKey,
} from '../utils/partnerUtils';

interface PartnerSelectControlProps {
  value: string;
  onChange: (nextName: string) => void;
  partners: PartnerMasterEntry[];
  partnerRole: PartnerRole;
  includeAllRolesInDropdown?: boolean;
  extraSuggestions?: string[];
  role: UserRole;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  onQuickAddPartner?: (payload: {
    name: string;
    roles: PartnerRole[];
    creditDays?: number;
    source: 'MASTER' | 'SITE_QUICK';
  }) => void;
  className?: string;
}

export const PartnerSelectControl: React.FC<PartnerSelectControlProps> = ({
  value,
  onChange,
  partners,
  partnerRole,
  includeAllRolesInDropdown = false,
  extraSuggestions = [],
  role,
  disabled = false,
  required = false,
  placeholder,
  onQuickAddPartner,
  className = '',
}) => {
  const showFinancials = role !== 'site';
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftRoles, setDraftRoles] = useState<PartnerRole[]>([partnerRole]);
  const [draftCreditDays, setDraftCreditDays] = useState('');

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const scopedPartners = useMemo(() => {
    return partners
      .filter(
        (p) =>
          p.isActive &&
          (includeAllRolesInDropdown || p.roles.includes(partnerRole))
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'th'));
  }, [partners, partnerRole, includeAllRolesInDropdown]);

  const exactMatch = useMemo(() => {
    const key = normalizePartnerKey(value);
    if (!key) return undefined;
    return partners.find((p) => normalizePartnerKey(p.name) === key);
  }, [partners, value]);

  const roleMismatchWarning = useMemo(() => {
    if (!exactMatch) return false;
    if (includeAllRolesInDropdown) return false;
    return !exactMatch.roles.includes(partnerRole);
  }, [exactMatch, includeAllRolesInDropdown, partnerRole]);

  const filteredPartners = useMemo(() => {
    const q = normalizePartnerKey(value);
    if (!q) return scopedPartners;
    return scopedPartners.filter((p) => {
      if (
        normalizePartnerKey(p.name).includes(q) ||
        normalizePartnerKey(p.vendorCode || '').includes(q)
      ) {
        return true;
      }
      return (p.bankAccounts || []).some((bk) => {
        if (bk.isActive === false) return false;
        if (normalizePartnerKey(bk.accountName).includes(q)) return true;
        if (
          showFinancials &&
          (normalizePartnerKey(bk.accountNo).includes(q) ||
            normalizePartnerKey(bk.bankName).includes(q))
        ) {
          return true;
        }
        return false;
      });
    });
  }, [scopedPartners, value, showFinancials]);

  const filteredExtras = useMemo(() => {
    if (!extraSuggestions.length) return [];
    const masterKeys = new Set(partners.map((p) => normalizePartnerKey(p.name)));
    const q = normalizePartnerKey(value);
    return Array.from(new Set(extraSuggestions.map((s) => s.trim()).filter(Boolean)))
      .filter((s) => !masterKeys.has(normalizePartnerKey(s)))
      .filter((s) => !q || normalizePartnerKey(s).includes(q))
      .sort((a, b) => a.localeCompare(b, 'th'));
  }, [extraSuggestions, partners, value]);

  const openQuickAddForm = (seedName: string) => {
    setDraftName(seedName.trim());
    setDraftRoles([partnerRole]);
    setDraftCreditDays('');
    setOpen(false);
    setShowAddModal(true);
  };

  const handleInstantQuickAdd = (seedName: string) => {
    const clean = seedName.trim();
    if (!clean || !onQuickAddPartner) return;
    onQuickAddPartner({
      name: clean,
      roles: [partnerRole],
      source: role === 'site' ? 'SITE_QUICK' : 'MASTER',
    });
    onChange(clean);
    setOpen(false);
  };

  const handleSubmitQuickAddModal = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const clean = draftName.trim();
    if (!clean || !onQuickAddPartner) return;
    const rolesToSave: PartnerRole[] =
      draftRoles.length > 0 ? draftRoles : [partnerRole];
    const creditNum = Number(draftCreditDays);
    onQuickAddPartner({
      name: clean,
      roles: rolesToSave,
      creditDays:
        showFinancials && Number.isFinite(creditNum) && creditNum > 0
          ? Math.round(creditNum)
          : undefined,
      source: role === 'site' ? 'SITE_QUICK' : 'MASTER',
    });
    onChange(clean);
    setShowAddModal(false);
  };

  const showUnregisteredHint =
    Boolean(value.trim()) &&
    !exactMatch &&
    !includeAllRolesInDropdown &&
    Boolean(onQuickAddPartner);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <input
          type="text"
          required={required}
          disabled={disabled}
          value={value}
          onFocus={() => {
            if (!disabled) setOpen(true);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            if (!open && !disabled) setOpen(true);
          }}
          onBlur={() => {
            if (exactMatch && exactMatch.name !== value) {
              onChange(exactMatch.name);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
          }}
          placeholder={placeholder}
          className="w-full pl-3 pr-8 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-xs"
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onClick={() => setOpen((prev) => !prev)}
          aria-label="เปิดรายการคู่ค้าจากทะเบียน"
          className="absolute right-1.5 p-1 text-slate-400 hover:text-slate-700 disabled:opacity-40"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>

      {showUnregisteredHint && !disabled && (
        <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
          <span>
            "{value.trim()}" ยังไม่อยู่ในทะเบียน{PARTNER_ROLE_LABELS[partnerRole]}
          </span>
          <button
            type="button"
            onClick={() => handleInstantQuickAdd(value)}
            className="font-semibold text-blue-700 hover:underline whitespace-nowrap"
          >
            + เพิ่มเข้าทะเบียนทันที
          </button>
        </div>
      )}

      {roleMismatchWarning && exactMatch && !disabled && (
        <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-slate-600 bg-slate-50 border border-slate-200 rounded px-2 py-1">
          <span>
            "{exactMatch.name}" อยู่ในทะเบียนแล้ว แต่ยังไม่ได้ติ๊กบทบาท{' '}
            <strong>{PARTNER_ROLE_LABELS[partnerRole]}</strong>
          </span>
          {onQuickAddPartner && (
            <button
              type="button"
              onClick={() => handleInstantQuickAdd(exactMatch.name)}
              className="font-semibold text-blue-700 hover:underline whitespace-nowrap"
            >
              + เพิ่มบทบาทนี้
            </button>
          )}
        </div>
      )}

      {open && !disabled && (
        <div className="absolute left-0 right-0 z-40 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden text-xs">
          <div className="px-2.5 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-[10px] text-slate-500">
            <span>
              {includeAllRolesInDropdown
                ? 'รายชื่อคู่ค้าทั้งหมดในทะเบียน'
                : `เลือกจากทะเบียน: ${PARTNER_ROLE_LABELS[partnerRole]}`}
            </span>
            <span className="font-mono">{filteredPartners.length} ราย</span>
          </div>

          <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
            {filteredPartners.map((p) => {
              const isSelected = normalizePartnerKey(p.name) === normalizePartnerKey(value);
              const activeBanks = (p.bankAccounts || []).filter((b) => b.isActive !== false);
              const primaryBank = getPrimaryBankAccount(p);
              const extraBankCount = activeBanks.length > 1 ? activeBanks.length - 1 : 0;
              const shortBankName =
                primaryBank?.bankName.match(/\(([^)]+)\)/)?.[1] || primaryBank?.bankName || '';
              const showSiteMismatchHint =
                !showFinancials && Boolean(primaryBank && !primaryBank.matchesLegalName);

              return (
                <button
                  key={p.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(p.name);
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-2 text-left hover:bg-blue-50/70 transition-colors ${
                    isSelected ? 'bg-blue-50 text-blue-900' : 'text-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate flex items-center gap-1.5 min-w-0">
                      {isSelected && <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" />}
                      {p.vendorCode && (
                        <span className="text-[10.5px] font-mono font-semibold text-blue-800 bg-blue-50 border border-blue-200 px-1 py-0.2 rounded shrink-0">
                          {p.vendorCode}
                        </span>
                      )}
                      <span className={`truncate ${isSelected ? 'font-semibold' : 'font-medium'}`}>
                        {p.name}
                      </span>
                      {p.source === 'SITE_QUICK' && (
                        <span className="px-1.5 py-0.5 text-[9px] font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded shrink-0">
                          รอตรวจ
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0 text-[10px] text-slate-400">
                      {showFinancials && p.isVatRegistered === true && (
                        <span className="px-1 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                          VAT
                        </span>
                      )}
                      {showFinancials && p.isVatRegistered === false && (
                        <span className="px-1 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                          No VAT
                        </span>
                      )}
                      {showFinancials && p.creditDays ? (
                        <span className="font-mono">เครดิต {p.creditDays}ว</span>
                      ) : null}
                      {includeAllRolesInDropdown && (
                        <span>{p.roles.map((r) => PARTNER_ROLE_LABELS[r]).join(' · ')}</span>
                      )}
                    </span>
                  </div>

                  {showFinancials && primaryBank && (
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-slate-500">
                      <span className="truncate">
                        บัญชีโอน:{' '}
                        <span
                          className={
                            !primaryBank.matchesLegalName
                              ? 'text-amber-800 font-medium'
                              : 'text-slate-700'
                          }
                        >
                          {primaryBank.accountName}
                        </span>
                      </span>
                      <span className="font-mono text-slate-600 shrink-0">
                        · {shortBankName} {primaryBank.accountNo}
                        {primaryBank.accountType ? ` (${primaryBank.accountType})` : ''}
                      </span>
                      {extraBankCount > 0 && (
                        <span className="px-1 py-0.2 rounded bg-slate-100 text-slate-600 font-mono text-[9.5px] shrink-0">
                          +อีก {extraBankCount} บัญชี
                        </span>
                      )}
                      {!primaryBank.matchesLegalName && (
                        <span className="text-amber-700 font-medium shrink-0">
                          ⚠ ชื่อบัญชีต่างจากคู่ค้า
                        </span>
                      )}
                    </div>
                  )}

                  {showSiteMismatchHint && primaryBank && (
                    <div className="mt-0.5 text-[10px] text-amber-800 truncate">
                      ชื่อบัญชีรับโอน: {primaryBank.accountName}
                    </div>
                  )}
                </button>
              );
            })}

            {filteredExtras.map((extra) => (
              <button
                key={`extra-${extra}`}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(extra);
                  setOpen(false);
                }}
                className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-slate-50 text-slate-700"
              >
                <span className="truncate">{extra}</span>
                <span className="text-[10px] text-slate-400 shrink-0">ประวัติเดิม</span>
              </button>
            ))}

            {filteredPartners.length === 0 && filteredExtras.length === 0 && (
              <div className="px-3 py-2.5 text-[11px] text-slate-400 text-center">
                ไม่พบรายชื่อที่ตรงกับ "{value.trim()}"
              </div>
            )}
          </div>

          {onQuickAddPartner && (
            <div className="p-1.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
              {value.trim() && !exactMatch ? (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleInstantQuickAdd(value);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 bg-white hover:bg-blue-50 border border-blue-200 rounded transition-colors truncate"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    เพิ่ม "{value.trim()}"{role === 'site' ? ' (เพิ่มด่วนหน้างาน)' : ''}
                  </span>
                </button>
              ) : (
                <span className="text-[10px] text-slate-400 px-1">
                  ไม่พบชื่อที่ต้องการ?
                </span>
              )}
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  openQuickAddForm(exactMatch ? '' : value);
                }}
                className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded shrink-0"
              >
                <Plus className="w-3 h-3" />
                <span>ตั้งค่าเพิ่มใหม่</span>
              </button>
            </div>
          )}
        </div>
      )}

      {showAddModal && (
        <div
          className="fixed inset-0 z-[60] bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h4 className="font-semibold text-slate-900 text-sm">
                {role === 'site'
                  ? 'เพิ่มรายชื่อด่วนหน้างาน'
                  : 'เพิ่มคู่ค้า / ผู้รับเหมาเข้าทะเบียน'}
              </h4>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitQuickAddModal} className="p-4 space-y-3">
              {role === 'site' && (
                <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                  รายชื่อที่เพิ่มจากหน้างานจะบันทึกใช้งานได้ทันที และติดสถานะรอให้แอดมิน/ออฟฟิศตรวจสอบภายหลัง
                </div>
              )}

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  ชื่อคู่ค้า / ทีมช่าง <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="เช่น หจก. ศิลาชัยขนส่ง หรือ ทีมช่างสมชาย"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1.5">
                  บทบาทในโครงการ (เลือกได้มากกว่า 1 ข้อ)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {PARTNER_ROLE_ORDER.map((r) => {
                    const checked = draftRoles.includes(r);
                    return (
                      <label
                        key={r}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-blue-50 border-blue-300 text-blue-900 font-medium'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setDraftRoles((prev) =>
                              e.target.checked
                                ? Array.from(new Set([...prev, r]))
                                : prev.filter((item) => item !== r)
                            );
                          }}
                        />
                        <span className="text-[11px]">{PARTNER_ROLE_LABELS[r]}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {showFinancials && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    เครดิตมาตรฐาน (วัน) — ไม่บังคับ
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={draftCreditDays}
                    onChange={(e) => setDraftCreditDays(e.target.value)}
                    placeholder="เช่น 30 (เว้นว่างได้)"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-2 text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  บันทึกและเลือกใช้
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
