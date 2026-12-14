import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileCheck2,
  GitMerge,
  Landmark,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  CompanyProfile,
  PartnerBankAccount,
  PartnerMasterEntry,
  PartnerProjectOverride,
  PartnerRole,
  PartnerTaxEntityType,
  ProjectWorkspaceData,
  UserRole,
} from '../types/procurement';
import {
  PARTNER_ROLE_LABELS,
  PARTNER_ROLE_ORDER,
  TAX_ENTITY_LABELS,
  THAI_BANKS,
  countPartnerReferences,
  doesBankNameMatchPartner,
  getPartnerBranchDisplay,
  getPartnerPndFormLabel,
  getPrimaryBankAccount,
  inferTaxEntityTypeFromTaxId,
  isValidThaiTaxChecksum,
  normalizeExpressVendorCode,
  normalizePartnerKey,
  normalizeTaxDigits,
} from '../utils/partnerUtils';
import { PartnerCsvImportRow } from '../utils/csvImportUtils';
import { PartnerCsvImportModal } from './PartnerCsvImportModal';
import { CompactDocAttachField } from '../contexts/DocAttachmentContext';
import { ImagePreviewPane } from './ImagePreviewPane';
import { formatThaiDate } from '../utils/formatters';

export interface PartnerFormPayload {
  name: string;
  vendorCode?: string;
  roles: PartnerRole[];
  creditDays?: number;
  taxEntityType?: PartnerTaxEntityType;
  taxId?: string;
  branchCode?: string;
  branchName?: string;
  isVatRegistered?: boolean;
  defaultWhtRate?: 0 | 1 | 3 | 5;
  address?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  bankAccounts?: PartnerBankAccount[];
  taxDocAttachmentDataUrl?: string;
  taxDocAttachmentName?: string;
  bankBookAttachmentDataUrl?: string;
  bankBookAttachmentName?: string;
  linkedCompanyId?: string;
  projectOverrides?: Record<string, PartnerProjectOverride>;
  scope?: 'GLOBAL' | 'PROJECT';
  isActive: boolean;
  source: 'MASTER' | 'SITE_QUICK';
}

interface PartnerMasterModuleProps {
  projectId?: string;
  projectLabel?: string;
  role?: UserRole;
  isReadOnly?: boolean;
  isModal?: boolean;
  compactSharedView?: boolean;
  onClose?: () => void;
  workspace: ProjectWorkspaceData;
  partners: PartnerMasterEntry[];
  companies?: CompanyProfile[];
  onAddPartner: (payload: PartnerFormPayload) => void;
  onUpdatePartner: (id: string, payload: PartnerFormPayload) => void;
  onApprovePartner: (id: string) => void;
  onMergePartners: (
    sourceNames: string[],
    targetName: string,
    targetPartnerId?: string
  ) => void;
  onReseedFromDocs: () => void;
  onImportPartnersCsv?: (
    rows: PartnerCsvImportRow[],
    options: { syncNameOnMatch: boolean }
  ) => void;
  externalDocId?: string;
  externalDocSignal?: number;
}

export const PartnerMasterModule: React.FC<PartnerMasterModuleProps> = ({
  projectId = '',
  projectLabel = '',
  role = 'admin',
  isReadOnly = false,
  isModal = false,
  compactSharedView = false,
  onClose,
  workspace,
  partners,
  companies = [],
  onAddPartner,
  onUpdatePartner,
  onApprovePartner,
  onMergePartners,
  onReseedFromDocs,
  onImportPartnersCsv,
  externalDocId,
  externalDocSignal = 0,
}) => {
  const canEditBank = role === 'admin' && !isReadOnly;
  const [roleFilter, setRoleFilter] = useState<
    'ALL' | PartnerRole | 'SITE_QUICK' | 'INCOMPLETE_TAX_BANK'
  >('ALL');
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);

  // Add / Edit modal
  const [editingPartner, setEditingPartner] = useState<PartnerMasterEntry | null>(null);
  const [showFormModal, setShowFormModal] = useState(false);

  // Basic info
  const [nameInput, setNameInput] = useState('');
  const [vendorCodeInput, setVendorCodeInput] = useState('');
  const [rolesInput, setRolesInput] = useState<PartnerRole[]>(['SUPPLIER']);
  const [creditDaysInput, setCreditDaysInput] = useState('');
  const [contactPersonInput, setContactPersonInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [linkedCompanyIdInput, setLinkedCompanyIdInput] = useState('');

  // Project-level override (when inside an active project)
  const [useProjectOverride, setUseProjectOverride] = useState(false);
  const [overrideCreditInput, setOverrideCreditInput] = useState('');
  const [overrideActiveInput, setOverrideActiveInput] = useState(true);

  // Tax info
  const [taxEntityInput, setTaxEntityInput] = useState<PartnerTaxEntityType | ''>('');
  const [taxIdInput, setTaxIdInput] = useState('');
  const [branchCodeInput, setBranchCodeInput] = useState('');
  const [branchNameInput, setBranchNameInput] = useState('');
  const [isVatRegisteredInput, setIsVatRegisteredInput] = useState<'UNSET' | 'YES' | 'NO'>('UNSET');
  const [defaultWhtInput, setDefaultWhtInput] = useState<'' | '0' | '1' | '3' | '5'>('');
  const [addressInput, setAddressInput] = useState('');
  const [activeInput, setActiveInput] = useState(true);

  // Bank accounts & KYC documents
  const [bankAccountsInput, setBankAccountsInput] = useState<PartnerBankAccount[]>([]);
  const [taxDocUrl, setTaxDocUrl] = useState<string | undefined>();
  const [taxDocName, setTaxDocName] = useState<string | undefined>();
  const [bankBookUrl, setBankBookUrl] = useState<string | undefined>();
  const [bankBookName, setBankBookName] = useState<string | undefined>();
  const [previewKycDoc, setPreviewKycDoc] = useState<{
    title: string;
    dataUrl: string;
    fileName?: string;
  } | null>(null);
  const [formError, setFormError] = useState('');

  // Affiliate import selector
  const [showAffiliateMenu, setShowAffiliateMenu] = useState(false);

  // Merge duplicates modal
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [mergeSourceNames, setMergeSourceNames] = useState<string[]>([]);
  const [mergeTargetName, setMergeTargetName] = useState('');
  const [mergeError, setMergeError] = useState('');
  const [showCsvImportModal, setShowCsvImportModal] = useState(false);

  const projectNameById = useMemo(() => {
    const map = new Map<string, string>();
    workspace.projects.forEach((p) => map.set(p.id, `${p.code}`));
    return map;
  }, [workspace.projects]);

  const partnerRows = useMemo(() => {
    return partners
      .map((p) => ({
        partner: p,
        refs: countPartnerReferences(workspace, 'ALL', [p.name]),
        primaryBank: getPrimaryBankAccount(p),
        pndLabel: getPartnerPndFormLabel(p),
        branchDisplay: getPartnerBranchDisplay(p),
      }))
      .sort((a, b) => {
        if (a.partner.source === 'SITE_QUICK' && b.partner.source !== 'SITE_QUICK') return -1;
        if (b.partner.source === 'SITE_QUICK' && a.partner.source !== 'SITE_QUICK') return 1;
        if (a.partner.isActive !== b.partner.isActive) return a.partner.isActive ? -1 : 1;
        return a.partner.name.localeCompare(b.partner.name, 'th');
      });
  }, [partners, workspace]);

  const counts = useMemo(() => {
    const incomplete = partners.filter((p) => {
      if (!p.isActive) return false;
      const missingTax = normalizeTaxDigits(p.taxId).length !== 13;
      const missingBank = !getPrimaryBankAccount(p);
      return missingTax || missingBank;
    }).length;
    return {
      all: partners.filter((p) => p.isActive).length,
      supplier: partners.filter((p) => p.isActive && p.roles.includes('SUPPLIER')).length,
      transporter: partners.filter((p) => p.isActive && p.roles.includes('TRANSPORTER')).length,
      contractor: partners.filter((p) => p.isActive && p.roles.includes('CONTRACTOR')).length,
      siteQuick: partners.filter((p) => p.source === 'SITE_QUICK').length,
      incomplete,
    };
  }, [partners]);

  const filteredRows = useMemo(() => {
    const q = normalizePartnerKey(search);
    return partnerRows.filter(({ partner, primaryBank }) => {
      if (!showInactive && !partner.isActive) return false;
      if (roleFilter === 'SITE_QUICK' && partner.source !== 'SITE_QUICK') return false;
      if (roleFilter === 'INCOMPLETE_TAX_BANK') {
        const missingTax = normalizeTaxDigits(partner.taxId).length !== 13;
        const missingBank = !primaryBank;
        if (!missingTax && !missingBank) return false;
      }
      if (
        roleFilter !== 'ALL' &&
        roleFilter !== 'SITE_QUICK' &&
        roleFilter !== 'INCOMPLETE_TAX_BANK' &&
        !partner.roles.includes(roleFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        normalizePartnerKey(partner.name).includes(q) ||
        normalizePartnerKey(partner.vendorCode || '').includes(q) ||
        normalizeTaxDigits(partner.taxId).includes(normalizeTaxDigits(search) || '__no__') ||
        normalizePartnerKey(primaryBank?.accountNo || '').includes(q)
      );
    });
  }, [partnerRows, showInactive, roleFilter, search]);

  const unlinkedCompanies = useMemo(() => {
    const existingKeys = new Set(partners.map((p) => normalizePartnerKey(p.name)));
    const linkedIds = new Set(partners.map((p) => p.linkedCompanyId).filter(Boolean));
    return companies.filter(
      (c) =>
        c.isActive &&
        !linkedIds.has(c.id) &&
        !existingKeys.has(normalizePartnerKey(c.name))
    );
  }, [companies, partners]);

  const resetFormFields = () => {
    setVendorCodeInput('');
    setCreditDaysInput('');
    setContactPersonInput('');
    setPhoneInput('');
    setEmailInput('');
    setLinkedCompanyIdInput('');
    setUseProjectOverride(false);
    setOverrideCreditInput('');
    setOverrideActiveInput(true);
    setTaxEntityInput('');
    setTaxIdInput('');
    setBranchCodeInput('');
    setBranchNameInput('');
    setIsVatRegisteredInput('UNSET');
    setDefaultWhtInput('');
    setAddressInput('');
    setActiveInput(true);
    setBankAccountsInput([]);
    setTaxDocUrl(undefined);
    setTaxDocName(undefined);
    setBankBookUrl(undefined);
    setBankBookName(undefined);
    setFormError('');
  };

  const openCreateModal = () => {
    setEditingPartner(null);
    resetFormFields();
    setNameInput('');
    setRolesInput(
      roleFilter === 'TRANSPORTER' || roleFilter === 'CONTRACTOR' || roleFilter === 'SUPPLIER'
        ? [roleFilter]
        : ['SUPPLIER']
    );
    setShowFormModal(true);
  };

  const openCreateFromCompany = (comp: CompanyProfile) => {
    setEditingPartner(null);
    resetFormFields();
    setNameInput(comp.name);
    setVendorCodeInput(comp.code ? `COMP-${comp.code}` : '');
    setRolesInput(['SUPPLIER', 'TRANSPORTER']);
    setTaxEntityInput('JURISTIC');
    setTaxIdInput(comp.taxId || '');
    setBranchCodeInput(comp.branchCode || '00000');
    setBranchNameInput(comp.branchLabel || 'สำนักงานใหญ่');
    setIsVatRegisteredInput('YES');
    setAddressInput(comp.address || '');
    setPhoneInput(comp.phone || '');
    setEmailInput(comp.email || '');
    setContactPersonInput(comp.signatory || '');
    setLinkedCompanyIdInput(comp.id);
    setShowAffiliateMenu(false);
    setShowFormModal(true);
  };

  const openEditModal = (partner: PartnerMasterEntry) => {
    setEditingPartner(partner);
    setNameInput(partner.name);
    setVendorCodeInput(partner.vendorCode || '');
    setRolesInput(partner.roles.length > 0 ? partner.roles : ['SUPPLIER']);
    setCreditDaysInput(partner.creditDays ? String(partner.creditDays) : '');
    setContactPersonInput(partner.contactPerson || '');
    setPhoneInput(partner.phone || '');
    setEmailInput(partner.email || '');
    setLinkedCompanyIdInput(partner.linkedCompanyId || '');

    const ov = projectId ? partner.projectOverrides?.[projectId] : undefined;
    setUseProjectOverride(Boolean(ov));
    setOverrideCreditInput(ov?.creditDays !== undefined ? String(ov.creditDays) : '');
    setOverrideActiveInput(ov?.isActive !== undefined ? ov.isActive : partner.isActive);

    const inferredEntity =
      partner.taxEntityType || inferTaxEntityTypeFromTaxId(partner.taxId) || '';
    setTaxEntityInput(inferredEntity);
    setTaxIdInput(partner.taxId || '');
    setBranchCodeInput(
      partner.branchCode || (inferredEntity === 'JURISTIC' ? '00000' : '')
    );
    setBranchNameInput(
      partner.branchName || (inferredEntity === 'JURISTIC' ? 'สำนักงานใหญ่' : '')
    );
    setIsVatRegisteredInput(
      partner.isVatRegistered === true
        ? 'YES'
        : partner.isVatRegistered === false
        ? 'NO'
        : 'UNSET'
    );
    setDefaultWhtInput(
      partner.defaultWhtRate !== undefined
        ? (String(partner.defaultWhtRate) as '0' | '1' | '3' | '5')
        : ''
    );
    setAddressInput(partner.address || '');
    setActiveInput(partner.isActive);
    setBankAccountsInput(
      (partner.bankAccounts || []).map((b) => ({ ...b }))
    );
    setTaxDocUrl(partner.taxDocAttachmentDataUrl);
    setTaxDocName(partner.taxDocAttachmentName);
    setBankBookUrl(partner.bankBookAttachmentDataUrl);
    setBankBookName(partner.bankBookAttachmentName);
    setFormError('');
    setShowFormModal(true);
  };

  React.useEffect(() => {
    if (!externalDocId || externalDocSignal <= 0) return;
    const target = partners.find((p) => p.id === externalDocId);
    if (!target) return;
    setRoleFilter(target.source === 'SITE_QUICK' ? 'SITE_QUICK' : 'ALL');
    setSearch(target.name);
    if (!isReadOnly) {
      openEditModal(target);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDocId, externalDocSignal]);

  const handleAddBankRow = () => {
    const cleanName = nameInput.trim();
    const isFirst = bankAccountsInput.length === 0;
    setBankAccountsInput((prev) => [
      ...prev,
      {
        id: `bk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        bankName: THAI_BANKS[0],
        bankBranch: '',
        accountType: '',
        accountNo: '',
        accountName: cleanName,
        promptPayId: '',
        isPrimary: isFirst,
        matchesLegalName: Boolean(cleanName),
        authorizationNote: '',
        isActive: true,
      },
    ]);
  };

  const handleUpdateBankRow = (
    rowId: string,
    patch: Partial<PartnerBankAccount>
  ) => {
    const partnerLegalName = nameInput.trim();
    setBankAccountsInput((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) {
          return patch.isPrimary ? { ...row, isPrimary: false } : row;
        }
        const nextRow = { ...row, ...patch };
        if (patch.accountName !== undefined || patch.bankName !== undefined) {
          nextRow.matchesLegalName = doesBankNameMatchPartner(
            nextRow.accountName,
            partnerLegalName
          );
        }
        return nextRow;
      })
    );
  };

  const handleRemoveBankRow = (rowId: string) => {
    setBankAccountsInput((prev) => {
      const next = prev.filter((r) => r.id !== rowId);
      if (next.length > 0 && !next.some((r) => r.isPrimary)) {
        next[0] = { ...next[0], isPrimary: true };
      }
      return next;
    });
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const cleanName = nameInput.trim();
    if (!cleanName) {
      setFormError('กรุณาระบุชื่อมาตรฐานคู่ค้า / ผู้รับเหมา');
      return;
    }
    if (rolesInput.length === 0) {
      setFormError('กรุณาเลือกอย่างน้อย 1 บทบาท');
      return;
    }

    const cleanTaxDigits = normalizeTaxDigits(taxIdInput);
    if (taxIdInput.trim() && cleanTaxDigits.length !== 13) {
      setFormError(
        `เลขประจำตัวผู้เสียภาษีต้องครบ 13 หลัก (ปัจจุบันมี ${cleanTaxDigits.length} หลัก — หรือเว้นว่างไว้ชั่วคราว)`
      );
      return;
    }

    const cleanBranchDigits = normalizeTaxDigits(branchCodeInput);
    if (
      branchCodeInput.trim() &&
      cleanBranchDigits.length !== 5 &&
      taxEntityInput === 'JURISTIC'
    ) {
      setFormError('รหัสสาขา ภ.พ.20 ของนิติบุคคลต้องเป็นตัวเลข 5 หลัก (เช่น 00000 สำนักงานใหญ่)');
      return;
    }

    // Validate bank accounts
    const sanitizedBanks: PartnerBankAccount[] = [];
    for (let i = 0; i < bankAccountsInput.length; i += 1) {
      const bk = bankAccountsInput[i];
      const accNo = bk.accountNo.trim();
      const accName = bk.accountName.trim();
      if (!accNo && !accName) continue;
      if (!bk.bankName.trim() || !accNo || !accName) {
        setFormError(
          `บัญชีธนาคารแถวที่ ${i + 1}: กรุณาระบุธนาคาร, เลขที่บัญชี และชื่อบัญชีให้ครบถ้วน`
        );
        return;
      }
      const matches = doesBankNameMatchPartner(accName, cleanName);
      if (!matches && !bk.authorizationNote?.trim()) {
        setFormError(
          `บัญชี "${accName}" (${accNo}) ไม่ตรงกับชื่อคู่ค้า "${cleanName}" — กรุณาระบุเหตุผล/เลขที่หนังสือมอบอำนาจ เพื่อป้องกันปัญหา 50 ทวิ และการตรวจสอบบัญชี`
        );
        return;
      }
      sanitizedBanks.push({
        ...bk,
        accountNo: accNo,
        accountName: accName,
        bankBranch: bk.bankBranch?.trim() || undefined,
        accountType: bk.accountType?.trim() || undefined,
        promptPayId: bk.promptPayId?.trim() || undefined,
        matchesLegalName: matches,
        authorizationNote: bk.authorizationNote?.trim() || undefined,
      });
    }
    if (sanitizedBanks.length > 0 && !sanitizedBanks.some((b) => b.isPrimary)) {
      sanitizedBanks[0].isPrimary = true;
    }

    const cleanVendorCode = normalizeExpressVendorCode(vendorCodeInput);
    if (cleanVendorCode) {
      const codeDuplicate = partners.find(
        (p) =>
          p.id !== editingPartner?.id &&
          normalizeExpressVendorCode(p.vendorCode) === cleanVendorCode
      );
      if (codeDuplicate) {
        setFormError(
          `รหัสคู่ค้า "${cleanVendorCode}" ถูกใช้แล้วกับ "${codeDuplicate.name}"`
        );
        return;
      }
    }

    const duplicate = partners.find((p) => {
      if (p.id === editingPartner?.id) return false;
      if (normalizePartnerKey(p.name) !== normalizePartnerKey(cleanName)) return false;
      const existingCode = normalizeExpressVendorCode(p.vendorCode);
      // Allow same company name when separated by distinct Express vendorCodes
      if (cleanVendorCode && existingCode && cleanVendorCode !== existingCode) {
        return false;
      }
      return true;
    });
    if (duplicate) {
      setFormError(
        `มีชื่อ "${duplicate.name}" อยู่ในทะเบียนกลางแล้ว (หากต้องการแยกตามรหัส Express กรุณาระบุรหัสคู่ค้าที่ต่างกัน หรือใช้ปุ่ม "รวมชื่อซ้ำ")`
      );
      return;
    }

    const creditNum = Number(creditDaysInput);
    const cleanCredit =
      Number.isFinite(creditNum) && creditNum > 0 ? Math.round(creditNum) : undefined;
    const resolvedEntity =
      taxEntityInput || inferTaxEntityTypeFromTaxId(cleanTaxDigits);

    const nextOverrides = { ...(editingPartner?.projectOverrides || {}) };
    if (projectId) {
      if (useProjectOverride) {
        const ovCredit = Number(overrideCreditInput);
        nextOverrides[projectId] = {
          creditDays:
            overrideCreditInput.trim() !== '' && Number.isFinite(ovCredit) && ovCredit >= 0
              ? Math.round(ovCredit)
              : undefined,
          isActive: overrideActiveInput,
        };
      } else {
        delete nextOverrides[projectId];
      }
    }

    const payload: PartnerFormPayload = {
      name: cleanName,
      vendorCode: vendorCodeInput.trim().toUpperCase() || undefined,
      roles: rolesInput,
      creditDays: cleanCredit,
      taxEntityType: resolvedEntity || undefined,
      taxId: cleanTaxDigits || undefined,
      branchCode:
        cleanBranchDigits ||
        (resolvedEntity === 'JURISTIC' && cleanTaxDigits ? '00000' : undefined),
      branchName:
        branchNameInput.trim() ||
        (resolvedEntity === 'JURISTIC' && (cleanBranchDigits === '00000' || !cleanBranchDigits)
          ? 'สำนักงานใหญ่'
          : undefined),
      isVatRegistered:
        isVatRegisteredInput === 'YES'
          ? true
          : isVatRegisteredInput === 'NO'
          ? false
          : undefined,
      defaultWhtRate:
        defaultWhtInput !== ''
          ? (Number(defaultWhtInput) as 0 | 1 | 3 | 5)
          : undefined,
      address: addressInput.trim() || undefined,
      contactPerson: contactPersonInput.trim() || undefined,
      phone: phoneInput.trim() || undefined,
      email: emailInput.trim() || undefined,
      bankAccounts: canEditBank ? sanitizedBanks : editingPartner?.bankAccounts,
      taxDocAttachmentDataUrl: taxDocUrl,
      taxDocAttachmentName: taxDocUrl ? taxDocName : undefined,
      bankBookAttachmentDataUrl: canEditBank
        ? bankBookUrl
        : editingPartner?.bankBookAttachmentDataUrl,
      bankBookAttachmentName: canEditBank
        ? bankBookUrl
          ? bankBookName
          : undefined
        : editingPartner?.bankBookAttachmentName,
      linkedCompanyId: linkedCompanyIdInput || undefined,
      projectOverrides:
        Object.keys(nextOverrides).length > 0 ? nextOverrides : undefined,
      scope: 'GLOBAL',
      isActive: activeInput,
      source: 'MASTER',
    };

    if (editingPartner) {
      onUpdatePartner(editingPartner.id, payload);
    } else {
      onAddPartner(payload);
    }
    setShowFormModal(false);
  };

  const openMergeModal = (seedPartner?: PartnerMasterEntry) => {
    setMergeError('');
    setMergeSourceNames(seedPartner ? [seedPartner.name] : []);
    setMergeTargetName(seedPartner ? seedPartner.name : '');
    setShowMergeModal(true);
  };

  const mergeAffectedCounts = useMemo(() => {
    if (mergeSourceNames.length === 0) {
      return { activeProjectTotal: 0, closedProjectTotal: 0, total: 0 };
    }
    return countPartnerReferences(workspace, 'ALL', mergeSourceNames);
  }, [workspace, mergeSourceNames]);

  const handleConfirmMerge = (e: React.FormEvent) => {
    e.preventDefault();
    setMergeError('');
    const cleanTarget = mergeTargetName.trim();
    if (mergeSourceNames.length === 0) {
      setMergeError('กรุณาเลือกชื่อต้นทางที่ต้องการรวมอย่างน้อย 1 รายการ');
      return;
    }
    if (!cleanTarget) {
      setMergeError('กรุณาระบุหรือเลือกชื่อมาตรฐานปลายทาง');
      return;
    }
    const targetEntry = partners.find(
      (p) => normalizePartnerKey(p.name) === normalizePartnerKey(cleanTarget)
    );
    onMergePartners(
      mergeSourceNames,
      targetEntry ? targetEntry.name : cleanTarget,
      targetEntry?.id
    );
    setShowMergeModal(false);
  };

  const editingRefs = useMemo(() => {
    if (!editingPartner) return { activeProjectTotal: 0, closedProjectTotal: 0, total: 0 };
    return countPartnerReferences(workspace, 'ALL', [editingPartner.name]);
  }, [editingPartner, workspace]);

  const bodyContent = (
    <div className="space-y-3">
      {!compactSharedView && (
        <div className="px-3.5 py-2 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
            <span>
              <strong>ทะเบียนคู่ค้า &amp; ผู้รับเหมาส่วนกลาง:</strong> ใช้ร่วมกันทุกโครงการ (แก้ชื่ออัปเดตเฉพาะโครงการที่เปิดอยู่ · คลิกแถวเพื่อดู/แก้ไขข้อมูลเต็ม)
            </span>
          </div>
          {!isReadOnly && unlinkedCompanies.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowAffiliateMenu((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-blue-800 bg-white hover:bg-blue-100/70 border border-blue-300 rounded-lg whitespace-nowrap"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>ดึงบริษัทในเครือ ({unlinkedCompanies.length})</span>
              </button>
              {showAffiliateMenu && (
                <div className="absolute right-0 z-40 mt-1 w-72 bg-white border border-slate-200 rounded-xl shadow-lg p-2 space-y-1">
                  <div className="px-2 py-1 text-[10px] font-semibold text-slate-500">
                    เลือกบริษัทในเครือที่ต้องการเชื่อมเป็นคู่ค้า:
                  </div>
                  {unlinkedCompanies.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => openCreateFromCompany(c)}
                      className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-blue-50 text-xs"
                    >
                      <div className="font-semibold text-slate-900">{c.name}</div>
                      <div className="text-[10px] text-slate-500 font-mono">
                        Tax: {c.taxId || '-'} · {c.branchLabel || 'สำนักงานใหญ่'}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Toolbar & Role Filter */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex flex-wrap items-center gap-0.5 p-1 bg-slate-200/70 rounded-lg text-xs">
            {(
              [
                { id: 'ALL', label: `ทั้งหมด (${counts.all})` },
                { id: 'SUPPLIER', label: `ร้านค้า/โรงโม่ (${counts.supplier})` },
                { id: 'TRANSPORTER', label: `ขนส่ง (${counts.transporter})` },
                { id: 'CONTRACTOR', label: `ผู้รับเหมา (${counts.contractor})` },
                ...(counts.incomplete > 0
                  ? [
                      {
                        id: 'INCOMPLETE_TAX_BANK' as const,
                        label: `รอเติมข้อมูล (${counts.incomplete})`,
                      },
                    ]
                  : []),
                ...(counts.siteQuick > 0
                  ? [{ id: 'SITE_QUICK' as const, label: `รอรับรอง (${counts.siteQuick})` }]
                  : []),
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRoleFilter(tab.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  roleFilter === tab.id
                    ? tab.id === 'SITE_QUICK' || tab.id === 'INCOMPLETE_TAX_BANK'
                      ? 'bg-amber-50 text-amber-900 shadow-2xs'
                      : 'bg-white text-slate-900 shadow-2xs'
                    : tab.id === 'SITE_QUICK' || tab.id === 'INCOMPLETE_TAX_BANK'
                    ? 'text-amber-800 hover:bg-amber-100/60'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
            />
            <span>แสดงปิดใช้งาน</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อ, รหัส, Tax ID, บัญชี..."
              className="w-full h-8.5 pl-8 pr-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          {!isReadOnly && (
            <>
              {canEditBank && onImportPartnersCsv && (
                <button
                  type="button"
                  onClick={() => setShowCsvImportModal(true)}
                  title="นำเข้า / อัปเดตคู่ค้าจากไฟล์ CSV Express (ไม่ทับข้อมูลที่แก้ในระบบ)"
                  className="inline-flex items-center gap-1.5 h-8.5 px-2.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>นำเข้า CSV</span>
                </button>
              )}
              <button
                type="button"
                onClick={onReseedFromDocs}
                title="ดึงชื่อที่เคยบันทึกใน PO / DO / บิล / สัญญา เข้ามาเติมในทะเบียนกลาง"
                className="inline-flex items-center gap-1.5 h-8.5 px-2.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>ดึงจากเอกสาร</span>
              </button>
              <button
                type="button"
                onClick={() => openMergeModal()}
                disabled={partners.length < 2}
                className="inline-flex items-center gap-1.5 h-8.5 px-2.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap disabled:opacity-40"
              >
                <GitMerge className="w-3.5 h-3.5" />
                <span>รวมชื่อซ้ำ</span>
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 h-8.5 px-3 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>เพิ่มคู่ค้า</span>
              </button>
            </>
          )}
        </div>
      </div>

      {counts.siteQuick > 0 && (
        <div className="px-3.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              มี <strong>{counts.siteQuick} รายชื่อ</strong> เพิ่มด่วนจากหน้างาน — ตรวจ Tax ID/บัญชี แล้วกด <strong>รับรอง</strong> หรือ <strong>รวมชื่อซ้ำ</strong>
            </span>
          </div>
          {roleFilter !== 'SITE_QUICK' && (
            <button
              type="button"
              onClick={() => setRoleFilter('SITE_QUICK')}
              className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-amber-300 rounded hover:bg-amber-100"
            >
              ดูรอรับรอง
            </button>
          )}
        </div>
      )}

      {/* Partner Master Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {!compactSharedView && (
          <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <Users className="w-4 h-4 text-blue-700" />
              <span>รายชื่อคู่ค้า &amp; ผู้รับเหมาส่วนกลาง</span>
            </div>
          <span className="text-[11px] text-slate-500">
            แสดง {filteredRows.length} รายการ
          </span>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-3 font-semibold">ชื่อคู่ค้า / ติดต่อ</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">บทบาท / เครดิต</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">ภาษี (50 ทวิ / ภ.พ.20)</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">บัญชีรับเงินหลัก</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">อ้างอิง</th>
                {!isReadOnly && (
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">จัดการ</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={isReadOnly ? 5 : 6}
                    className="py-8 text-center text-slate-400"
                  >
                    ไม่พบรายชื่อในทะเบียนตามเงื่อนไขที่เลือก
                  </td>
                </tr>
              ) : (
                filteredRows.map(({ partner, refs, primaryBank, pndLabel, branchDisplay }) => {
                  const hasValidTax = normalizeTaxDigits(partner.taxId).length === 13;
                  const ov = projectId ? partner.projectOverrides?.[projectId] : undefined;
                  const originCode = partner.originProjectId
                    ? projectNameById.get(partner.originProjectId)
                    : undefined;
                  const shortBankName = primaryBank
                    ? primaryBank.bankName.match(/\(([^)]+)\)/)?.[1] ||
                      primaryBank.bankName.replace(/^ธนาคาร/, '').trim()
                    : '';
                  const taxSummaryParts = [
                    pndLabel,
                    partner.isVatRegistered === true
                      ? 'VAT 7%'
                      : partner.isVatRegistered === false
                      ? 'ไม่จด VAT'
                      : '',
                    partner.defaultWhtRate !== undefined && partner.defaultWhtRate > 0
                      ? `WHT ${partner.defaultWhtRate}%`
                      : '',
                    branchDisplay ? branchDisplay.replace(/\s*\(.*\)/, '') : '',
                  ].filter(Boolean);
                  const refBreakdown = [
                    refs.po > 0 ? `PO: ${refs.po}` : '',
                    refs.doSupplier > 0 ? `DO(ขาย): ${refs.doSupplier}` : '',
                    refs.doTransporter > 0 ? `DO(ขน): ${refs.doTransporter}` : '',
                    refs.doContractor > 0 ? `หัก/เบิก: ${refs.doContractor}` : '',
                    refs.billing > 0 ? `บิล: ${refs.billing}` : '',
                    refs.deduct > 0 ? `DED: ${refs.deduct}` : '',
                    refs.subcontract > 0 ? `สัญญา: ${refs.subcontract}` : '',
                    refs.inspection > 0 ? `ตรวจรับ: ${refs.inspection}` : '',
                    refs.ipc > 0 ? `IPC: ${refs.ipc}` : '',
                    refs.price > 0 ? `ราคา: ${refs.price}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <tr
                      key={partner.id}
                      onClick={() => {
                        if (!isReadOnly) openEditModal(partner);
                      }}
                      className={`transition-colors ${
                        !isReadOnly ? 'cursor-pointer' : ''
                      } ${
                        !partner.isActive
                          ? 'bg-slate-50/80 text-slate-400'
                          : partner.source === 'SITE_QUICK'
                          ? 'bg-amber-50/35 hover:bg-amber-50/60'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-2.5 px-3 align-top max-w-[260px]" title={partner.address || undefined}>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`font-medium ${
                              !partner.isActive ? 'line-through text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {partner.name}
                          </span>
                          {partner.vendorCode && (
                            <span className="text-[10.5px] font-mono text-slate-400">
                              [{partner.vendorCode}]
                            </span>
                          )}
                          {partner.linkedCompanyId && (
                            <span className="px-1.5 py-0.2 text-[9.5px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 rounded">
                              ในเครือ
                            </span>
                          )}
                          {partner.source === 'SITE_QUICK' && (
                            <span className="px-1.5 py-0.2 text-[9.5px] font-semibold bg-amber-100 text-amber-900 border border-amber-300 rounded">
                              รอรับรอง{originCode ? ` (${originCode})` : ''}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-slate-500 truncate">
                          {[partner.contactPerson, partner.phone].filter(Boolean).join(' · ') ||
                            (partner.address ? partner.address : '-')}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        <div className="text-[11px] font-medium text-slate-800">
                          {partner.roles.map((r) => PARTNER_ROLE_LABELS[r]).join(' / ')}
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-slate-500 font-mono">
                          เครดิต {partner.creditDays ? `${partner.creditDays} วัน` : 'ไม่ระบุ'}
                          {ov?.creditDays !== undefined && (
                            <span className="ml-1 text-blue-700 font-sans">
                              (ไซต์นี้ {ov.creditDays}ว.)
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-mono text-[11px]">
                          {hasValidTax ? (
                            <span className="text-slate-800">{partner.taxId}</span>
                          ) : (
                            <span className="text-amber-700 font-sans font-medium">
                              ⚠ ยังไม่ระบุ Tax ID
                            </span>
                          )}
                          {partner.taxDocAttachmentDataUrl && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewKycDoc({
                                  title: `เอกสารภาษี (ภ.พ.20 / บัตร ปชช.) — ${partner.name}`,
                                  dataUrl: partner.taxDocAttachmentDataUrl!,
                                  fileName: partner.taxDocAttachmentName,
                                });
                              }}
                              title="เปิดดูเอกสารภาษีที่แนบไว้"
                              className="inline-flex items-center gap-0.5 px-1 py-0.2 font-sans text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded"
                            >
                              <FileCheck2 className="w-2.5 h-2.5" />
                              <span>ภ.พ.20</span>
                            </button>
                          )}
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-slate-500">
                          {taxSummaryParts.join(' · ') || '-'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top max-w-[230px]">
                        {primaryBank ? (
                          <div>
                            <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-800 whitespace-nowrap">
                              <span className="font-sans font-semibold text-blue-900">
                                {shortBankName}
                              </span>
                              <span>{primaryBank.accountNo}</span>
                              {partner.bankAccounts && partner.bankAccounts.length > 1 && (
                                <span className="text-[9.5px] text-slate-500">
                                  +{partner.bankAccounts.length - 1}
                                </span>
                              )}
                              {partner.bankBookAttachmentDataUrl && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPreviewKycDoc({
                                      title: `หน้าสมุดบัญชี (Bookbank) — ${partner.name}`,
                                      dataUrl: partner.bankBookAttachmentDataUrl!,
                                      fileName: partner.bankBookAttachmentName,
                                    });
                                  }}
                                  title="เปิดดูหน้าสมุดบัญชี"
                                  className="inline-flex items-center gap-0.5 px-1 py-0.2 font-sans text-[10px] font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded"
                                >
                                  <FileCheck2 className="w-2.5 h-2.5" />
                                  <span>สมุด</span>
                                </button>
                              )}
                            </div>
                            <div
                              className={`mt-0.5 text-[10.5px] truncate ${
                                !primaryBank.matchesLegalName ? 'text-amber-700 font-medium' : 'text-slate-500'
                              }`}
                              title={
                                !primaryBank.matchesLegalName
                                  ? `ชื่อบัญชีต่างจากคู่ค้า: ${primaryBank.accountName} (${primaryBank.authorizationNote || 'รอมอบอำนาจ'})`
                                  : primaryBank.accountName
                              }
                            >
                              {!primaryBank.matchesLegalName ? '⚠ ' : ''}
                              {primaryBank.accountName}
                              {primaryBank.accountType ? ` · ${primaryBank.accountType}` : ''}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-amber-700">⚠ ยังไม่ลงบัญชี</span>
                        )}
                      </td>

                      <td
                        className="py-2.5 px-3 align-top text-right whitespace-nowrap text-[11px]"
                        title={refBreakdown || 'ยังไม่มีเอกสารอ้างอิง'}
                      >
                        {refs.total === 0 ? (
                          <span className="text-slate-400">-</span>
                        ) : (
                          <div>
                            <div className="font-mono font-medium text-slate-800">
                              {refs.total} เอกสาร
                            </div>
                            {refs.closedProjectTotal > 0 && (
                              <div className="text-[10px] text-slate-400">
                                ปิดงวด {refs.closedProjectTotal}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {!isReadOnly && (
                        <td
                          className="py-2.5 px-3 align-top text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            {partner.source === 'SITE_QUICK' && (
                              <button
                                type="button"
                                onClick={() => onApprovePartner(partner.id)}
                                title="รับรองขึ้นทะเบียนกลางใช้ได้ทุกโครงการ"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>รับรอง</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditModal(partner)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>แก้ไข</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openMergeModal(partner)}
                              title="รวมชื่อนี้เข้ากับชื่ออื่น"
                              className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 border border-slate-200 rounded"
                            >
                              <GitMerge className="w-3.5 h-3.5" />
                            </button>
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

      {/* Add / Edit Modal */}
      {showFormModal && (
        <div
          className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setShowFormModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl shadow-xl overflow-hidden text-xs flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {editingPartner
                    ? 'แก้ไขข้อมูลคู่ค้า / ผู้รับเหมา (ทะเบียนกลาง)'
                    : 'เพิ่มคู่ค้า / ผู้รับเหมาเข้าทะเบียนกลาง'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  ข้อมูลภาษี (50 ทวิ / ภ.พ.20) และบัญชีรับเงินใช้ร่วมกันทุกโครงการที่กำลังดำเนินงาน
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-5 space-y-5 overflow-y-auto flex-1">
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg font-medium">
                  {formError}
                </div>
              )}

              {/* Section 1: Basic Info & Roles */}
              <div className="space-y-3">
                <div className="text-xs font-semibold text-slate-900 border-b border-slate-200 pb-1.5">
                  1. ข้อมูลทั่วไป บทบาท และเงื่อนไขการค้า
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-8">
                    <label className="block font-medium text-slate-700 mb-1">
                      ชื่อมาตรฐานตามกฎหมาย / คู่ค้า <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      placeholder="เช่น บริษัท ไทยวัสดุ สตีล จำกัด หรือ นายสมศักดิ์ ศรีชัย"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block font-medium text-slate-700 mb-1">
                      รหัสคู่ค้า (Express Code)
                    </label>
                    <input
                      type="text"
                      value={vendorCodeInput}
                      onChange={(e) => setVendorCodeInput(e.target.value)}
                      placeholder="เช่น SUP-001 / CON-012"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase"
                    />
                  </div>
                </div>

                {editingPartner &&
                  nameInput.trim() &&
                  nameInput.trim() !== editingPartner.name && (
                    <p className="text-[11px] text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                      การเปลี่ยนชื่อจะอัปเดตเอกสารในโครงการที่<strong>กำลังดำเนินงาน</strong>จำนวน{' '}
                      <strong className="font-mono">{editingRefs.activeProjectTotal}</strong>{' '}
                      รายการอัตโนมัติ
                      {editingRefs.closedProjectTotal > 0 && (
                        <span>
                          {' '}
                          (และคงชื่อเดิมไว้ในโครงการที่ปิดแล้ว {editingRefs.closedProjectTotal} รายการ)
                        </span>
                      )}
                    </p>
                  )}

                <div>
                  <label className="block font-medium text-slate-700 mb-1.5">
                    บทบาทคู่ค้า (เลือกได้มากกว่า 1 ข้อ) <span className="text-rose-600">*</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {PARTNER_ROLE_ORDER.map((r) => {
                      const checked = rolesInput.includes(r);
                      return (
                        <label
                          key={r}
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer ${
                            checked
                              ? 'bg-blue-50 border-blue-300 text-blue-900 font-medium'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setRolesInput((prev) =>
                                e.target.checked
                                  ? Array.from(new Set([...prev, r]))
                                  : prev.filter((item) => item !== r)
                              );
                            }}
                          />
                          <span>{PARTNER_ROLE_LABELS[r]}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      เครดิตกลาง (วัน)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={creditDaysInput}
                      onChange={(e) => setCreditDaysInput(e.target.value)}
                      placeholder="เช่น 30"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      ผู้ติดต่อ / เซลส์
                    </label>
                    <input
                      type="text"
                      value={contactPersonInput}
                      onChange={(e) => setContactPersonInput(e.target.value)}
                      placeholder="ชื่อผู้ประสานงาน"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">เบอร์โทร</label>
                    <input
                      type="text"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="08x-xxx-xxxx"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      อีเมล (ส่ง 50 ทวิ)
                    </label>
                    <input
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="account@vendor.co.th"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Tax Compliance (กรมสรรพากร) */}
              <div className="space-y-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
                  <span className="text-xs font-semibold text-slate-900">
                    2. ข้อมูลทางภาษีตามกฎหมาย (50 ทวิ / ภ.ง.ด.3 · 53 / ภ.พ.20)
                  </span>
                  {taxEntityInput && (
                    <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-blue-100 text-blue-900">
                      แบบยื่น: {taxEntityInput === 'JURISTIC' ? 'ภ.ง.ด.53' : 'ภ.ง.ด.3'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      ประเภทผู้เสียภาษี
                    </label>
                    <select
                      value={taxEntityInput}
                      onChange={(e) => {
                        const val = e.target.value as PartnerTaxEntityType | '';
                        setTaxEntityInput(val);
                        if (val === 'JURISTIC' && !branchCodeInput) {
                          setBranchCodeInput('00000');
                          setBranchNameInput('สำนักงานใหญ่');
                        }
                      }}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">-- เลือกประเภท (หรือ auto จาก Tax ID) --</option>
                      {(['INDIVIDUAL', 'ORDINARY_PARTNERSHIP', 'JURISTIC'] as const).map(
                        (et) => (
                          <option key={et} value={et}>
                            {TAX_ENTITY_LABELS[et]}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      เลขประจำตัวผู้เสียภาษี (13 หลัก)
                    </label>
                    <input
                      type="text"
                      value={taxIdInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setTaxIdInput(raw);
                        const inferred = inferTaxEntityTypeFromTaxId(raw);
                        if (inferred && !taxEntityInput) {
                          setTaxEntityInput(inferred);
                          if (inferred === 'JURISTIC' && !branchCodeInput) {
                            setBranchCodeInput('00000');
                            setBranchNameInput('สำนักงานใหญ่');
                          }
                        }
                      }}
                      placeholder="เลข 13 หลัก (บัตร ปชช. หรือ ทะเบียนนิติบุคคล)"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono bg-white"
                    />
                    {normalizeTaxDigits(taxIdInput).length === 13 &&
                      !isValidThaiTaxChecksum(taxIdInput) && (
                        <p className="mt-1 text-[10.5px] text-amber-700 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>
                            เลข 13 หลักไม่ตรง Checksum กรมสรรพากร — โปรดเทียบกับ ภ.พ.20 / บัตร ปชช.
                          </span>
                        </p>
                      )}
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      สถานะจดทะเบียน VAT (ภ.พ.20)
                    </label>
                    <select
                      value={isVatRegisteredInput}
                      onChange={(e) =>
                        setIsVatRegisteredInput(e.target.value as 'UNSET' | 'YES' | 'NO')
                      }
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="UNSET">-- ยังไม่ระบุ --</option>
                      <option value="YES">จดทะเบียน VAT 7% (ออกใบกำกับภาษีได้)</option>
                      <option value="NO">ไม่ได้จดทะเบียน VAT (No VAT)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      รหัสสาขา 5 หลัก (ภ.พ.20)
                    </label>
                    <input
                      type="text"
                      maxLength={5}
                      value={branchCodeInput}
                      onChange={(e) => setBranchCodeInput(e.target.value)}
                      placeholder="00000 (สำนักงานใหญ่)"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      ชื่อสาขา
                    </label>
                    <input
                      type="text"
                      value={branchNameInput}
                      onChange={(e) => setBranchNameInput(e.target.value)}
                      placeholder="เช่น สำนักงานใหญ่ / สาขานางรอง"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      อัตราหัก ณ ที่จ่ายเริ่มต้น (WHT)
                    </label>
                    <select
                      value={defaultWhtInput}
                      onChange={(e) =>
                        setDefaultWhtInput(e.target.value as '' | '0' | '1' | '3' | '5')
                      }
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">-- ตามประเภทเอกสาร --</option>
                      <option value="0">0% (ซื้อขายสินค้าทั่วไป)</option>
                      <option value="1">1% (ค่าขนส่ง)</option>
                      <option value="3">3% (ค่าจ้างทำของ / รับเหมา / บริการ)</option>
                      <option value="5">5% (ค่าเช่าอสังหาริมทรัพย์ / ค่าเช่า)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    ที่อยู่ตามบัตรประชาชน / ภ.พ.20 (ใช้พิมพ์สัญญา &amp; 50 ทวิ)
                  </label>
                  <input
                    type="text"
                    value={addressInput}
                    onChange={(e) => setAddressInput(e.target.value)}
                    placeholder="เลขที่ หมู่ ถนน ตำบล/แขวง อำเภอ/เขต จังหวัด รหัสไปรษณีย์"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <CompactDocAttachField
                  label="แนบหลักฐานภาษี (สำเนา ภ.พ.20 / หนังสือรับรองบริษัท / บัตร ปชช.)"
                  dataUrl={taxDocUrl}
                  fileName={taxDocName}
                  disabled={isReadOnly}
                  onChange={(url, name) => {
                    setTaxDocUrl(url);
                    setTaxDocName(name);
                  }}
                />
              </div>

              {/* Section 3: Bank Accounts for Payment & Anti-Fraud Control */}
              <div className="space-y-3 p-3.5 rounded-xl bg-blue-50/40 border border-blue-200">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-200 pb-2">
                  <div>
                    <span className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                      <Landmark className="w-4 h-4 text-blue-700" />
                      3. ข้อมูลบัญชีรับเงิน (จำกัดสิทธิ์แก้ไขเฉพาะ Admin เพื่อป้องกันทุจริตเปลี่ยนเลขบัญชี)
                    </span>
                    {editingPartner?.bankUpdatedAt && (
                      <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                        บันทึกล่าสุด: {formatThaiDate(editingPartner.bankUpdatedAt.slice(0, 10))} · โดย{' '}
                        {editingPartner.bankUpdatedBy || 'Admin'}
                      </div>
                    )}
                  </div>
                  {canEditBank ? (
                    <button
                      type="button"
                      onClick={handleAddBankRow}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-800 bg-white hover:bg-blue-50 border border-blue-300 rounded-lg"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>+ เพิ่มบัญชีรับเงิน</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-semibold text-amber-900 bg-amber-100 border border-amber-300 rounded">
                      <Lock className="w-3 h-3" />
                      <span>อ่านอย่างเดียว (เฉพาะ Admin แก้ไขบัญชีรับเงิน)</span>
                    </span>
                  )}
                </div>

                {bankAccountsInput.length === 0 ? (
                  <div className="text-[11px] text-slate-500 py-2 text-center">
                    {canEditBank
                      ? 'ยังไม่มีบัญชีธนาคารรับเงิน — กด "+ เพิ่มบัญชีรับเงิน" เพื่อให้ฝ่ายการเงินเห็นเลขบัญชีโอนเงินตรงกันทุกหน้า'
                      : 'ยังไม่มีบัญชีธนาคารรับเงิน — กรุณาแจ้งผู้บริหาร (Admin) ตรวจสอบหน้าสมุดบัญชีและเพิ่มเข้าระบบ'}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {bankAccountsInput.map((bk, idx) => {
                      const matchesLegal = doesBankNameMatchPartner(
                        bk.accountName,
                        nameInput.trim()
                      );
                      return (
                        <div
                          key={bk.id}
                          className={`p-3 rounded-lg border bg-white space-y-2.5 ${
                            !matchesLegal && bk.accountName.trim()
                              ? 'border-amber-300 bg-amber-50/30'
                              : 'border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-700">
                                บัญชีที่ {idx + 1}
                              </span>
                              <button
                                type="button"
                                disabled={!canEditBank}
                                onClick={() =>
                                  handleUpdateBankRow(bk.id, { isPrimary: true })
                                }
                                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded border disabled:opacity-75 ${
                                  bk.isPrimary
                                    ? 'bg-blue-700 text-white border-blue-700'
                                    : 'bg-slate-50 text-slate-600 border-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                <Star className="w-3 h-3" />
                                <span>{bk.isPrimary ? 'บัญชีหลักที่ใช้โอน' : 'ตั้งเป็นบัญชีหลัก'}</span>
                              </button>
                            </div>
                            {canEditBank && (
                              <button
                                type="button"
                                onClick={() => handleRemoveBankRow(bk.id)}
                                className="p-1 text-slate-400 hover:text-rose-600 rounded"
                                title="ลบบัญชีนี้"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                                ธนาคาร <span className="text-rose-600">*</span>
                              </label>
                              <select
                                disabled={!canEditBank}
                                value={bk.bankName}
                                onChange={(e) =>
                                  handleUpdateBankRow(bk.id, { bankName: e.target.value })
                                }
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white disabled:bg-slate-100"
                              >
                                {THAI_BANKS.map((bank) => (
                                  <option key={bank} value={bank}>
                                    {bank}
                                  </option>
                                ))}
                                {!THAI_BANKS.includes(bk.bankName as (typeof THAI_BANKS)[number]) &&
                                  bk.bankName && <option value={bk.bankName}>{bk.bankName}</option>}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                                สาขาบัญชี
                              </label>
                              <input
                                type="text"
                                disabled={!canEditBank}
                                value={bk.bankBranch || ''}
                                onChange={(e) =>
                                  handleUpdateBankRow(bk.id, { bankBranch: e.target.value })
                                }
                                placeholder="เช่น สาขาบุรีรัมย์"
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                                ประเภทบัญชี (ไม่บังคับ)
                              </label>
                              <select
                                disabled={!canEditBank}
                                value={bk.accountType || ''}
                                onChange={(e) =>
                                  handleUpdateBankRow(bk.id, { accountType: e.target.value })
                                }
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white disabled:bg-slate-100"
                              >
                                <option value="">ไม่ระบุ</option>
                                <option value="ออมทรัพย์">ออมทรัพย์</option>
                                <option value="กระแสรายวัน">กระแสรายวัน</option>
                                <option value="ฝากประจำ">ฝากประจำ</option>
                                {bk.accountType &&
                                  !['ออมทรัพย์', 'กระแสรายวัน', 'ฝากประจำ'].includes(
                                    bk.accountType
                                  ) && <option value={bk.accountType}>{bk.accountType}</option>}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                                เลขที่บัญชี <span className="text-rose-600">*</span>
                              </label>
                              <input
                                type="text"
                                disabled={!canEditBank}
                                value={bk.accountNo}
                                onChange={(e) =>
                                  handleUpdateBankRow(bk.id, { accountNo: e.target.value })
                                }
                                placeholder="เช่น 045-8-12994-1"
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono disabled:bg-slate-100"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                                ชื่อบัญชีธนาคาร <span className="text-rose-600">*</span>
                              </label>
                              <input
                                type="text"
                                disabled={!canEditBank}
                                value={bk.accountName}
                                onChange={(e) =>
                                  handleUpdateBankRow(bk.id, { accountName: e.target.value })
                                }
                                placeholder="ต้องตรงกับชื่อคู่ค้า/ผู้รับเงิน 50 ทวิ"
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                                พร้อมเพย์ (ถ้ามี)
                              </label>
                              <input
                                type="text"
                                disabled={!canEditBank}
                                value={bk.promptPayId || ''}
                                onChange={(e) =>
                                  handleUpdateBankRow(bk.id, { promptPayId: e.target.value })
                                }
                                placeholder="เบอร์โทร / เลขประจำตัวผู้เสียภาษี"
                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono disabled:bg-slate-100"
                              />
                            </div>
                            {!matchesLegal && bk.accountName.trim() ? (
                              <div>
                                <label className="block text-[11px] font-semibold text-amber-800 mb-0.5">
                                  ⚠ ชื่อบัญชีไม่ตรงคู่ค้า — ระบุเหตุผล / หนังสือมอบอำนาจ *
                                </label>
                                <input
                                  type="text"
                                  disabled={!canEditBank}
                                  value={bk.authorizationNote || ''}
                                  onChange={(e) =>
                                    handleUpdateBankRow(bk.id, {
                                      authorizationNote: e.target.value,
                                    })
                                  }
                                  placeholder="เช่น หนังสือมอบอำนาจลงวันที่... / บัญชีบริษัทแม่"
                                  className="w-full px-2.5 py-1.5 border border-amber-400 rounded bg-white disabled:bg-slate-100"
                                />
                              </div>
                            ) : (
                              <div className="flex items-end pb-1">
                                {bk.accountName.trim() && matchesLegal && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    ชื่อบัญชีสอดคล้องกับคู่สัญญา/ผู้รับเงิน
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <CompactDocAttachField
                  label="แนบหน้าสมุดบัญชีธนาคาร (Bookbank) / หนังสือมอบอำนาจรับเงิน"
                  dataUrl={bankBookUrl}
                  fileName={bankBookName}
                  disabled={!canEditBank}
                  onChange={(url, name) => {
                    setBankBookUrl(url);
                    setBankBookName(name);
                  }}
                />
              </div>

              {/* Section 4: Active Status & Optional Project Override */}
              <div className="flex flex-wrap items-start justify-between gap-4 pt-1">
                {editingPartner && (
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none text-slate-700 font-medium">
                    <input
                      type="checkbox"
                      checked={activeInput}
                      onChange={(e) => setActiveInput(e.target.checked)}
                    />
                    <span>เปิดใช้งานในระบบกลาง (ทุกโครงการ)</span>
                  </label>
                )}

                {projectId && (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2 flex-1 min-w-[260px]">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={useProjectOverride}
                        onChange={(e) => setUseProjectOverride(e.target.checked)}
                      />
                      <span>
                        กำหนดเครดิต/สถานะเฉพาะโครงการนี้ ({projectLabel || 'โครงการปัจจุบัน'})
                      </span>
                    </label>
                    {useProjectOverride && (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div>
                          <label className="block text-[10px] text-slate-600 mb-0.5">
                            เครดิตเฉพาะโครงการ (วัน)
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={overrideCreditInput}
                            onChange={(e) => setOverrideCreditInput(e.target.value)}
                            placeholder="0 = เงินสด"
                            className="w-full px-2 py-1 border border-slate-300 rounded font-mono bg-white"
                          />
                        </div>
                        <div className="flex items-end pb-1">
                          <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={overrideActiveInput}
                              onChange={(e) => setOverrideActiveInput(e.target.checked)}
                            />
                            <span>เปิดใช้ในโครงการนี้</span>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="px-4 py-2 text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  {editingPartner ? 'บันทึกการแก้ไข' : 'เพิ่มเข้าทะเบียนกลาง'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Merge Duplicate Names Modal */}
      {showMergeModal && (
        <div
          className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setShowMergeModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-xl shadow-xl overflow-hidden text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GitMerge className="w-4 h-4 text-blue-700" />
                <h3 className="text-sm font-semibold text-slate-900">
                  รวมชื่อคู่ค้า / ผู้รับเหมาที่พิมพ์ซ้ำ (Merge Global)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowMergeModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmMerge} className="p-5 space-y-4">
              {mergeError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg">
                  {mergeError}
                </div>
              )}

              <div>
                <label className="block font-medium text-slate-700 mb-1.5">
                  1. เลือกรายชื่อที่ต้องการยุบรวม (เลือกได้หลายชื่อ)
                </label>
                <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {partners
                    .slice()
                    .sort((a, b) => a.name.localeCompare(b.name, 'th'))
                    .map((p) => {
                      const checked = mergeSourceNames.includes(p.name);
                      return (
                        <label
                          key={p.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2 cursor-pointer ${
                            checked ? 'bg-blue-50' : 'hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setMergeSourceNames((prev) =>
                                  e.target.checked
                                    ? [...prev, p.name]
                                    : prev.filter((item) => item !== p.name)
                                );
                              }}
                            />
                            <span className="font-medium text-slate-900 truncate">
                              {p.name}
                            </span>
                            {p.source === 'SITE_QUICK' && (
                              <span className="px-1.5 py-0.5 text-[9px] bg-amber-100 text-amber-900 rounded">
                                รอรับรอง
                              </span>
                            )}
                          </span>
                          <span className="text-[10px] text-slate-500 shrink-0">
                            {p.roles.map((r) => PARTNER_ROLE_LABELS[r]).join(' · ')}
                          </span>
                        </label>
                      );
                    })}
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  2. ชื่อมาตรฐานปลายทางที่จะใช้รวมเป็นชื่อเดียว
                </label>
                <input
                  type="text"
                  required
                  list="mergeTargetPartnerSuggest"
                  value={mergeTargetName}
                  onChange={(e) => setMergeTargetName(e.target.value)}
                  placeholder="เลือกจากทะเบียนหรือพิมพ์ชื่อมาตรฐานที่ถูกต้อง"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
                <datalist id="mergeTargetPartnerSuggest">
                  {partners.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </div>

              {mergeSourceNames.length > 0 && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-700">
                  ระบบจะรวมบทบาท/ภาษี/บัญชีธนาคารของชื่อที่เลือก และอัปเดตเอกสารในโครงการที่<strong>กำลังดำเนินงาน</strong>จำนวน{' '}
                  <strong className="font-mono text-blue-700">
                    {mergeAffectedCounts.activeProjectTotal}
                  </strong>{' '}
                  รายการ (คงค่าเดิมในโครงการที่ปิดแล้ว {mergeAffectedCounts.closedProjectTotal} รายการ)
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowMergeModal(false)}
                  className="px-4 py-2 text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  ยืนยันรวมชื่อซ้ำ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* KYC Document Preview Modal */}
      {previewKycDoc && (
        <div
          className="fixed inset-0 z-[80] bg-slate-900/60 flex items-center justify-center p-4"
          onClick={() => setPreviewKycDoc(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 truncate">
                {previewKycDoc.title}
              </span>
              <button
                type="button"
                onClick={() => setPreviewKycDoc(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 h-[60vh] min-h-[300px]">
              <ImagePreviewPane
                dataUrl={previewKycDoc.dataUrl}
                fileName={previewKycDoc.fileName}
                readOnly
                onChange={() => {}}
              />
            </div>
          </div>
        </div>
      )}
      {/* Partner CSV Import Modal */}
      {canEditBank && onImportPartnersCsv && (
        <PartnerCsvImportModal
          open={showCsvImportModal}
          onClose={() => setShowCsvImportModal(false)}
          existingPartners={partners}
          onConfirmImport={onImportPartnersCsv}
        />
      )}
    </div>
  );

  if (isModal) {
    return (
      <div
        className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div
          className="bg-[#F8FAFC] border border-slate-200 rounded-xl w-full max-w-6xl max-h-[92vh] shadow-2xl overflow-hidden flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-blue-700" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  ทะเบียนคู่ค้า &amp; ผู้รับเหมาส่วนกลาง (ใช้ร่วมกันทุกโครงการ)
                </h2>
                <p className="text-[11px] text-slate-500">
                  จัดการข้อมูลนิติบุคคล/บุคคลธรรมดา 50 ทวิ ภ.พ.20 และบัญชีรับเงินปลายทาง
                </p>
              </div>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="p-5 overflow-y-auto flex-1">{bodyContent}</div>
        </div>
      </div>
    );
  }

  return bodyContent;
};
