import {
  PartnerBankAccount,
  PartnerMasterEntry,
  PartnerRole,
  PartnerTaxEntityType,
  PaymentPartnerSnapshot,
  ProjectWorkspaceData,
} from '../types/procurement';

export const PARTNER_ROLE_LABELS: Record<PartnerRole, string> = {
  SUPPLIER: 'ร้านค้า / โรงโม่',
  TRANSPORTER: 'ผู้รับจ้างขนส่ง',
  CONTRACTOR: 'ผู้รับเหมา',
};

export const PARTNER_ROLE_ORDER: PartnerRole[] = [
  'SUPPLIER',
  'TRANSPORTER',
  'CONTRACTOR',
];

export const TAX_ENTITY_LABELS: Record<PartnerTaxEntityType, string> = {
  INDIVIDUAL: 'บุคคลธรรมดา (ภ.ง.ด.3)',
  ORDINARY_PARTNERSHIP: 'ห้างหุ้นส่วนสามัญ / คณะบุคคล (ภ.ง.ด.3)',
  JURISTIC: 'นิติบุคคล บจก. / หจก. (ภ.ง.ด.53)',
};

export const THAI_BANKS: string[] = [
  'ธนาคารกสิกรไทย (KBANK)',
  'ธนาคารไทยพาณิชย์ (SCB)',
  'ธนาคารกรุงเทพ (BBL)',
  'ธนาคารกรุงไทย (KTB)',
  'ธนาคารกรุงศรีอยุธยา (BAY)',
  'ธนาคารทหารไทยธนชาต (TTB)',
  'ธนาคารออมสิน (GSB)',
  'ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร (BAAC)',
  'ธนาคารยูโอบี (UOB)',
  'ธนาคารซีไอเอ็มบี ไทย (CIMB)',
  'ธนาคารเกียรตินาคินภัทร (KKP)',
  'ธนาคารแลนด์ แอนด์ เฮ้าส์ (LH Bank)',
  'ธนาคารทิสโก้ (TISCO)',
  'ธนาคารอาคารสงเคราะห์ (GHB)',
];

const VIRTUAL_CONTRACTOR_LABELS = new Set([
  'กองกลางไซต์งาน',
  'เบิกจ่ายหลายผู้รับเหมา / สโตร์',
  'ลงแพลนต์คอนกรีต a',
]);

export function normalizePartnerKey(name: string): string {
  return (name || '').trim().toLowerCase();
}

export function normalizeExpressVendorCode(code?: string): string {
  return (code || '').trim().toUpperCase();
}

export function cleanDuplicateThaiCombiningMarks(raw?: string): string {
  return (raw || '')
    .replace(/([\u0E31\u0E34-\u0E3A\u0E47-\u0E4E])\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeThaiBankName(raw?: string): string {
  const cleaned = cleanDuplicateThaiCombiningMarks(raw);
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();
  if (lower.includes('กสิกร') || lower.includes('kbank')) return 'ธนาคารกสิกรไทย (KBANK)';
  if (lower.includes('ไทยพาณิชย์') || lower.includes('scb')) return 'ธนาคารไทยพาณิชย์ (SCB)';
  if (lower.includes('กรุงเทพ') || lower.includes('bbl')) return 'ธนาคารกรุงเทพ (BBL)';
  if (lower.includes('กรุงไทย') || lower.includes('ktb')) return 'ธนาคารกรุงไทย (KTB)';
  if (lower.includes('กรุงศรี') || lower.includes('bay')) return 'ธนาคารกรุงศรีอยุธยา (BAY)';
  if (lower.includes('ทหารไทย') || lower.includes('ธนชาต') || lower.includes('ttb')) return 'ธนาคารทหารไทยธนชาต (TTB)';
  if (lower.includes('ออมสิน') || lower.includes('gsb')) return 'ธนาคารออมสิน (GSB)';
  if (lower.includes('เพื่อการเกษตร') || lower.includes('ธ.ก.ส') || lower.includes('ธกส') || lower.includes('baac')) {
    return 'ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร (BAAC)';
  }
  if (lower.includes('ยูโอบี') || lower.includes('ยูไนเต็ด โอเวอร์ซีส์') || lower.includes('uob')) {
    return 'ธนาคารยูโอบี (UOB)';
  }
  if (lower.includes('ซีไอเอ็มบี') || lower.includes('cimb')) return 'ธนาคารซีไอเอ็มบี ไทย (CIMB)';
  if (lower.includes('เกียรตินาคิน') || lower.includes('kkp')) return 'ธนาคารเกียรตินาคินภัทร (KKP)';
  if (lower.includes('แลนด์ แอนด์ เฮ้าส์') || lower.includes('lh bank') || lower.includes('lhb')) {
    return 'ธนาคารแลนด์ แอนด์ เฮ้าส์ (LH Bank)';
  }
  if (lower.includes('ทิสโก้') || lower.includes('tisco')) return 'ธนาคารทิสโก้ (TISCO)';
  if (lower.includes('อาคารสงเคราะห์') || lower.includes('ธอส') || lower.includes('ghb')) {
    return 'ธนาคารอาคารสงเคราะห์ (GHB)';
  }
  return cleaned;
}

export function normalizeTaxDigits(raw?: string): string {
  return (raw || '').replace(/\D/g, '');
}

/**
 * ตรวจสอบเลขประจำตัวผู้เสียภาษี 13 หลักตาม Check Digit (Mod 11) ของกรมสรรพากร/กรมการปกครอง
 */
export function isValidThaiTaxChecksum(raw?: string): boolean {
  const digits = normalizeTaxDigits(raw);
  if (digits.length !== 13) return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(digits[i]) * (13 - i);
  }
  const checkDigit = (11 - (sum % 11)) % 10;
  return checkDigit === Number(digits[12]);
}

export function inferTaxEntityTypeFromTaxId(
  taxId?: string
): PartnerTaxEntityType | undefined {
  const digits = normalizeTaxDigits(taxId);
  if (digits.length !== 13) return undefined;
  return digits.startsWith('0') ? 'JURISTIC' : 'INDIVIDUAL';
}

export function getPartnerPndFormLabel(
  partner?: Pick<PartnerMasterEntry, 'taxEntityType' | 'taxId'>
): 'ภ.ง.ด.3' | 'ภ.ง.ด.53' | '' {
  if (!partner) return '';
  const entity = partner.taxEntityType || inferTaxEntityTypeFromTaxId(partner.taxId);
  if (!entity) return '';
  return entity === 'JURISTIC' ? 'ภ.ง.ด.53' : 'ภ.ง.ด.3';
}

export function getPartnerBranchDisplay(
  partner?: Pick<PartnerMasterEntry, 'taxEntityType' | 'taxId' | 'branchCode' | 'branchName'>
): string {
  if (!partner) return '';
  const entity = partner.taxEntityType || inferTaxEntityTypeFromTaxId(partner.taxId);
  const code = (partner.branchCode || '').trim();
  const bName = (partner.branchName || '').trim();
  if (code) {
    return bName ? `สาขา ${code} (${bName})` : `สาขา ${code}`;
  }
  if (bName) return bName;
  if (entity === 'JURISTIC') return 'สาขา 00000 (สำนักงานใหญ่)';
  return '';
}

export function normalizeAccountCompareKey(raw?: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/^(บริษัท|บจก\.?|ห้างหุ้นส่วนจำกัด|หจก\.?|ร้าน|ทีมช่าง|นาย|นางสาว|นาง|น\.ส\.?)\s*/gi, '')
    .replace(/(จำกัด|\(มหาชน\)|มหาชน)/gi, '')
    .replace(/[\s.\-()]/g, '');
}

export function doesBankNameMatchPartner(
  accountName?: string,
  partnerName?: string
): boolean {
  const a = normalizeAccountCompareKey(accountName);
  const b = normalizeAccountCompareKey(partnerName);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

export function getPrimaryBankAccount(
  partner?: PartnerMasterEntry
): PartnerBankAccount | undefined {
  if (!partner?.bankAccounts || partner.bankAccounts.length === 0) return undefined;
  const activeAccounts = partner.bankAccounts.filter((b) => b.isActive !== false);
  if (activeAccounts.length === 0) return partner.bankAccounts[0];
  return activeAccounts.find((b) => b.isPrimary) || activeAccounts[0];
}

export function createPartnerPaymentSnapshot(
  partner?: PartnerMasterEntry,
  fallback?: { name?: string; taxId?: string; address?: string },
  selectedBankAccount?: PartnerBankAccount
): PaymentPartnerSnapshot {
  const chosenBank = selectedBankAccount || getPrimaryBankAccount(partner);
  const taxId = partner?.taxId || fallback?.taxId || undefined;
  const pndForm = getPartnerPndFormLabel(
    partner || (taxId ? { taxId } : undefined)
  );
  return {
    partnerId: partner?.id,
    vendorCode: partner?.vendorCode,
    name: partner?.name || fallback?.name || '-',
    taxId,
    branchCode: partner?.branchCode || undefined,
    branchName: partner?.branchName || undefined,
    address: partner?.address || fallback?.address || undefined,
    pndForm: pndForm || undefined,
    isVatRegistered: partner?.isVatRegistered,
    bankAccountId: chosenBank?.id,
    bankName: chosenBank?.bankName,
    bankBranch: chosenBank?.bankBranch,
    accountType: chosenBank?.accountType,
    accountNo: chosenBank?.accountNo,
    accountName: chosenBank?.accountName,
    matchesLegalName: chosenBank?.matchesLegalName,
    authorizationNote: chosenBank?.authorizationNote,
    snapshottedAt: new Date().toISOString(),
  };
}

export function getPartnerTaxComplianceIssues(
  partner?: PartnerMasterEntry,
  opts?: { hasVat?: boolean; whtRate?: number; paymentMethod?: string }
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (partner?.isVatRegistered === false && opts?.hasVat === true) {
    warnings.push(
      'คู่ค้าไม่ได้จดทะเบียน VAT (ภ.พ.20) แต่เอกสารตั้งค่าคิด VAT 7% — โปรดตรวจสอบสิทธิออกใบกำกับภาษี'
    );
  }

  const whtRate = opts?.whtRate ?? 0;
  const taxDigits = normalizeTaxDigits(partner?.taxId);
  if (whtRate > 0) {
    if (taxDigits.length !== 13) {
      warnings.push(
        'มีรายการหัก ณ ที่จ่าย (WHT) แต่ยังไม่ระบุเลขผู้เสียภาษี 13 หลักของคู่ค้า (จำเป็นสำหรับ ภ.ง.ด.3/53 และ 50 ทวิ)'
      );
    }
    if (!partner?.address?.trim()) {
      warnings.push(
        'มีรายการหัก ณ ที่จ่าย (WHT) แต่ยังไม่มีที่อยู่คู่ค้าตาม ภ.พ.20 / บัตร ปชช. สำหรับพิมพ์ 50 ทวิ'
      );
    }
  }

  if (taxDigits.length === 13 && !isValidThaiTaxChecksum(taxDigits)) {
    warnings.push(
      'เลขประจำตัวผู้เสียภาษี 13 หลักไม่ตรง Checksum มาตรฐานกรมสรรพากร กรุณาตรวจสอบกับ ภ.พ.20 / บัตร ปชช.'
    );
  }

  if (opts?.paymentMethod === 'TRANSFER') {
    const primaryBank = getPrimaryBankAccount(partner);
    if (!primaryBank) {
      warnings.push(
        'เลือกวิธีจ่ายโอนเงิน แต่คู่ค้ารายนี้ยังไม่มีบัญชีธนาคารรับเงินในทะเบียนกลาง'
      );
    } else if (!primaryBank.matchesLegalName && !primaryBank.authorizationNote?.trim()) {
      warnings.push(
        'ชื่อบัญชีธนาคารรับโอนไม่ตรงกับชื่อคู่ค้าตามกฎหมาย และยังไม่มีบันทึกหนังสือมอบอำนาจ'
      );
    }
  }

  return { errors, warnings };
}

export function isSelfHaulTransporterLabel(name: string): boolean {
  const clean = (name || '').trim();
  if (!clean) return true;
  if (clean === 'ขนเอง (รถบริษัท)') return true;
  if (clean.startsWith('ขนเอง (')) return true;
  if (clean === 'รวมค่าส่งในค่าวัสดุ') return true;
  return false;
}

export function isVirtualContractorLabel(name: string): boolean {
  return VIRTUAL_CONTRACTOR_LABELS.has(normalizePartnerKey(name));
}

export function getPartnersForRole(
  partners: PartnerMasterEntry[],
  roleType: PartnerRole,
  options?: { includeInactive?: boolean }
): PartnerMasterEntry[] {
  const includeInactive = Boolean(options?.includeInactive);
  return partners
    .filter((p) => (includeInactive || p.isActive) && p.roles.includes(roleType))
    .sort((a, b) => a.name.localeCompare(b.name, 'th'));
}

export function findPartnerByName(
  partners: PartnerMasterEntry[],
  name: string
): PartnerMasterEntry | undefined {
  const key = normalizePartnerKey(name);
  if (!key) return undefined;
  return partners.find((p) => normalizePartnerKey(p.name) === key);
}

export function findPartnerByNameOrTaxId(
  partners: PartnerMasterEntry[],
  name?: string,
  taxId?: string
): PartnerMasterEntry | undefined {
  const byName = name ? findPartnerByName(partners, name) : undefined;
  if (byName) return byName;
  const digits = normalizeTaxDigits(taxId);
  if (digits.length === 13) {
    return partners.find((p) => normalizeTaxDigits(p.taxId) === digits);
  }
  return undefined;
}

export interface PartnerBankCandidate {
  key: string;
  partner: PartnerMasterEntry;
  bank: PartnerBankAccount;
}

export function findPartnerBankCandidates(
  partners: PartnerMasterEntry[],
  name?: string,
  taxId?: string
): PartnerBankCandidate[] {
  const nameKey = name ? normalizePartnerKey(name) : '';
  const taxDigits = normalizeTaxDigits(taxId);
  if (!nameKey && taxDigits.length !== 13) return [];

  const matchedPartners = partners.filter((p) => {
    if (!p.isActive) return false;
    if (nameKey && normalizePartnerKey(p.name) === nameKey) return true;
    if (taxDigits.length === 13 && normalizeTaxDigits(p.taxId) === taxDigits) return true;
    return false;
  });

  const result: PartnerBankCandidate[] = [];
  const seenKeys = new Set<string>();
  matchedPartners.forEach((p) => {
    const activeBanks = (p.bankAccounts || []).filter((b) => b.isActive !== false);
    const ordered = [
      ...activeBanks.filter((b) => b.isPrimary),
      ...activeBanks.filter((b) => !b.isPrimary),
    ];
    ordered.forEach((bank) => {
      const key = `${p.id}::${bank.id}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      result.push({ key, partner: p, bank });
    });
  });

  return result;
}

export function resolveEffectivePartnerForProject(
  partner: PartnerMasterEntry,
  projectId?: string
): PartnerMasterEntry {
  if (!projectId || !partner.projectOverrides?.[projectId]) return partner;
  const ov = partner.projectOverrides[projectId];
  return {
    ...partner,
    creditDays: ov.creditDays !== undefined ? ov.creditDays : partner.creditDays,
    isActive: ov.isActive !== undefined ? ov.isActive : partner.isActive,
  };
}

export function getPartnersForProjectScope(
  partners: PartnerMasterEntry[],
  projectId?: string,
  options?: { includeAllPendingSiteQuick?: boolean }
): PartnerMasterEntry[] {
  const includeAllPending = Boolean(options?.includeAllPendingSiteQuick);
  return partners
    .filter((p) => {
      const isGlobal = p.scope === 'GLOBAL' || (p.scope === undefined && p.source !== 'SITE_QUICK');
      if (isGlobal) return true;
      if (includeAllPending) return true;
      const origin = p.originProjectId || p.projectId;
      return Boolean(projectId && origin === projectId);
    })
    .map((p) => resolveEffectivePartnerForProject(p, projectId));
}

function mergePartnerFieldRecords(
  base: PartnerMasterEntry,
  incoming: PartnerMasterEntry
): PartnerMasterEntry {
  const mergedRoles = Array.from(new Set([...base.roles, ...incoming.roles]));
  const mergedBanks = [...(base.bankAccounts || [])];
  (incoming.bankAccounts || []).forEach((bk) => {
    const exists = mergedBanks.some(
      (eb) =>
        normalizeTaxDigits(eb.accountNo) === normalizeTaxDigits(bk.accountNo) &&
        eb.bankName === bk.bankName
    );
    if (!exists) mergedBanks.push(bk);
  });
  const mergedOverrides = {
    ...(incoming.projectOverrides || {}),
    ...(base.projectOverrides || {}),
  };
  const taxId = base.taxId || incoming.taxId;
  const taxEntityType =
    base.taxEntityType ||
    incoming.taxEntityType ||
    inferTaxEntityTypeFromTaxId(taxId);

  return {
    ...incoming,
    ...base,
    scope:
      base.scope === 'GLOBAL' || incoming.scope === 'GLOBAL' || base.source === 'MASTER' || incoming.source === 'MASTER'
        ? 'GLOBAL'
        : base.scope || incoming.scope || 'PROJECT',
    source:
      base.source === 'MASTER' || incoming.source === 'MASTER'
        ? 'MASTER'
        : base.source || incoming.source || 'MASTER',
    roles: mergedRoles,
    creditDays: base.creditDays ?? incoming.creditDays,
    vendorCode: base.vendorCode || incoming.vendorCode,
    linkedCompanyId: base.linkedCompanyId || incoming.linkedCompanyId,
    taxEntityType,
    taxId,
    branchCode: base.branchCode || incoming.branchCode,
    branchName: base.branchName || incoming.branchName,
    isVatRegistered:
      base.isVatRegistered !== undefined
        ? base.isVatRegistered
        : incoming.isVatRegistered,
    defaultWhtRate:
      base.defaultWhtRate !== undefined
        ? base.defaultWhtRate
        : incoming.defaultWhtRate,
    address: base.address || incoming.address,
    contactPerson: base.contactPerson || incoming.contactPerson,
    phone: base.phone || incoming.phone,
    email: base.email || incoming.email,
    bankAccounts: mergedBanks.length > 0 ? mergedBanks : undefined,
    taxDocAttachmentDataUrl:
      base.taxDocAttachmentDataUrl || incoming.taxDocAttachmentDataUrl,
    taxDocAttachmentName:
      base.taxDocAttachmentName || incoming.taxDocAttachmentName,
    bankBookAttachmentDataUrl:
      base.bankBookAttachmentDataUrl || incoming.bankBookAttachmentDataUrl,
    bankBookAttachmentName:
      base.bankBookAttachmentName || incoming.bankBookAttachmentName,
    bankUpdatedAt: base.bankUpdatedAt || incoming.bankUpdatedAt,
    bankUpdatedBy: base.bankUpdatedBy || incoming.bankUpdatedBy,
    projectOverrides:
      Object.keys(mergedOverrides).length > 0 ? mergedOverrides : undefined,
    isActive: base.isActive || incoming.isActive,
  };
}

/**
 * Deduplicates legacy per-project partners into Global Shared Master entries
 * while keeping unapproved SITE_QUICK entries tagged with their originProjectId.
 */
export function normalizeAndDeduplicateGlobalPartners(
  workspace: ProjectWorkspaceData
): PartnerMasterEntry[] {
  const existing = Array.isArray(workspace.partners) ? workspace.partners : [];
  const byKey = new Map<string, PartnerMasterEntry>();

  existing.forEach((raw) => {
    const cleanName = (raw.name || '').trim();
    if (!cleanName) return;
    const codeKey = normalizeExpressVendorCode(raw.vendorCode);
    const key = codeKey ? `CODE:${codeKey}` : `NAME:${normalizePartnerKey(cleanName)}`;
    const inferredScope =
      raw.scope || (raw.source === 'SITE_QUICK' ? 'PROJECT' : 'GLOBAL');
    const normalized: PartnerMasterEntry = {
      ...raw,
      name: cleanName,
      vendorCode: codeKey || undefined,
      scope: inferredScope,
      originProjectId: raw.originProjectId || raw.projectId,
      roles: Array.from(new Set(raw.roles)),
      taxEntityType:
        raw.taxEntityType || inferTaxEntityTypeFromTaxId(raw.taxId),
    };
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, normalized);
      return;
    }
    const primary =
      prev.source === 'MASTER' || normalized.source !== 'MASTER'
        ? mergePartnerFieldRecords(prev, normalized)
        : mergePartnerFieldRecords(normalized, prev);
    byKey.set(key, primary);
  });

  return Array.from(byKey.values());
}

/**
 * Auto-seeds missing global partner records from existing POs, DOs,
 * PriceCatalogs, MaterialIssues, BillingDocs, DeductionDocs, Subcontracts, QC, and IPCs
 * so legacy data immediately has canonical Global Master entries with inferred roles.
 */
export function seedMissingPartnersFromWorkspace(
  workspace: ProjectWorkspaceData,
  defaultCreditByPartnerKey?: Record<string, number>
): PartnerMasterEntry[] {
  const nextList: PartnerMasterEntry[] = normalizeAndDeduplicateGlobalPartners(workspace);
  const byKey = new Map<string, PartnerMasterEntry>();
  nextList.forEach((p) => {
    byKey.set(normalizePartnerKey(p.name), p);
  });

  let counter = 0;
  const ensureRole = (
    originProjectId: string,
    rawName: string | undefined,
    role: PartnerRole,
    extra?: Partial<PartnerMasterEntry>
  ) => {
    const clean = (rawName || '').trim();
    if (!clean) return;
    if (role === 'TRANSPORTER' && isSelfHaulTransporterLabel(clean)) return;
    if (role === 'CONTRACTOR' && isVirtualContractorLabel(clean)) return;

    const mapKey = normalizePartnerKey(clean);
    const found = byKey.get(mapKey);
    if (found) {
      if (!found.roles.includes(role)) {
        found.roles = [...found.roles, role];
      }
      if (extra?.taxId && !found.taxId) found.taxId = extra.taxId;
      if (extra?.address && !found.address) found.address = extra.address;
      if (!found.taxEntityType && found.taxId) {
        found.taxEntityType = inferTaxEntityTypeFromTaxId(found.taxId);
      }
      return;
    }

    counter += 1;
    const creditDays = defaultCreditByPartnerKey?.[mapKey];
    const taxId = extra?.taxId?.trim() || undefined;
    const taxEntityType =
      extra?.taxEntityType || inferTaxEntityTypeFromTaxId(taxId);
    const created: PartnerMasterEntry = {
      id: `ptn-seed-global-${counter}-${Date.now()}`,
      scope: 'GLOBAL',
      originProjectId,
      name: clean,
      roles: [role],
      creditDays: creditDays && creditDays > 0 ? creditDays : undefined,
      taxId,
      taxEntityType,
      address: extra?.address?.trim() || undefined,
      isActive: true,
      source: 'MASTER',
      createdAt: new Date().toISOString(),
    };
    nextList.push(created);
    byKey.set(mapKey, created);
  };

  workspace.purchaseOrders.forEach((po) =>
    ensureRole(po.projectId, po.supplier, 'SUPPLIER')
  );
  workspace.concretePrices.forEach((c) =>
    ensureRole(c.projectId, c.supplier, 'SUPPLIER')
  );
  workspace.stonePrices.forEach((s) =>
    ensureRole(s.projectId, s.supplier, 'SUPPLIER')
  );
  workspace.deliveryOrders.forEach((d) => {
    ensureRole(d.projectId, d.supplier, 'SUPPLIER');
    if (
      d.materialTrack === 'stone' &&
      d.stoneInfo &&
      d.stoneInfo.transportMode !== 'SELF_HAUL' &&
      d.stoneInfo.freightWeightBasis !== 'INCLUDED_IN_MATERIAL'
    ) {
      ensureRole(d.projectId, d.stoneInfo.transporter, 'TRANSPORTER');
    }
    if (
      d.contractor &&
      d.allocationMode !== 'CENTRAL_STORE' &&
      d.allocationMode !== 'MULTI' &&
      d.stoneInfo?.destination !== 'PLANT_A'
    ) {
      ensureRole(d.projectId, d.contractor, 'CONTRACTOR');
    }
  });
  workspace.materialIssues.forEach((m) =>
    ensureRole(m.projectId, m.contractor, 'CONTRACTOR')
  );
  workspace.deductionDocs.forEach((ded) =>
    ensureRole(ded.projectId, ded.contractor, 'CONTRACTOR')
  );
  workspace.billingDocs.forEach((b) =>
    ensureRole(
      b.projectId,
      b.supplier,
      b.billingLeg === 'freight' ? 'TRANSPORTER' : 'SUPPLIER'
    )
  );
  (workspace.subcontracts || []).forEach((sub) => {
    ensureRole(sub.projectId, sub.contractor, 'CONTRACTOR');
    (sub.authorizedPayees || []).forEach((ap) => {
      if (ap.payeeName?.trim()) {
        ensureRole(sub.projectId, ap.payeeName, 'CONTRACTOR', {
          taxId: ap.payeeTaxId,
          address: ap.payeeAddress,
        });
      }
    });
  });
  (workspace.siteInspections || []).forEach((insp) =>
    ensureRole(insp.projectId, insp.contractor, 'CONTRACTOR')
  );
  (workspace.ipcDocs || []).forEach((ipc) => {
    ensureRole(ipc.projectId, ipc.contractor, 'CONTRACTOR', {
      taxId:
        normalizePartnerKey(ipc.payeeName) === normalizePartnerKey(ipc.contractor)
          ? ipc.payeeTaxId
          : undefined,
      address:
        normalizePartnerKey(ipc.payeeName) === normalizePartnerKey(ipc.contractor)
          ? ipc.payeeAddress
          : undefined,
    });
    if (
      ipc.payeeName?.trim() &&
      normalizePartnerKey(ipc.payeeName) !== normalizePartnerKey(ipc.contractor)
    ) {
      ensureRole(ipc.projectId, ipc.payeeName, 'CONTRACTOR', {
        taxId: ipc.payeeTaxId,
        address: ipc.payeeAddress,
      });
    }
  });

  return nextList;
}

export interface CoPayeePartnerUpsertInput {
  name: string;
  taxId?: string;
  address?: string;
  originProjectId?: string;
  isAdmin: boolean;
  taxDocAttachmentDataUrl?: string;
  taxDocAttachmentName?: string;
  bankBookAttachmentDataUrl?: string;
  bankBookAttachmentName?: string;
  bankAccount?: {
    bankName: string;
    bankBranch?: string;
    accountNo: string;
    accountName: string;
    authorizationNote?: string;
  };
}

export function upsertCoPayeePartnerInList(
  list: PartnerMasterEntry[],
  opts: CoPayeePartnerUpsertInput
): PartnerMasterEntry[] {
  const cleanName = opts.name.trim();
  if (!cleanName) return list;

  const key = normalizePartnerKey(cleanName);
  const taxDigits = normalizeTaxDigits(opts.taxId);
  const nowIso = new Date().toISOString();

  const existing = list.find((p) => {
    const pIsGlobal =
      p.scope === 'GLOBAL' || (p.scope === undefined && p.source !== 'SITE_QUICK');
    const inScope =
      pIsGlobal ||
      Boolean(opts.originProjectId && (p.originProjectId || p.projectId) === opts.originProjectId);
    if (!inScope) return false;
    if (normalizePartnerKey(p.name) === key) return true;
    return taxDigits.length === 13 && normalizeTaxDigits(p.taxId) === taxDigits;
  });

  const cleanAccountNo = opts.bankAccount?.accountNo?.trim() || '';
  const hasBankInput =
    opts.isAdmin && Boolean(opts.bankAccount?.bankName?.trim() && cleanAccountNo);

  const buildNextBanks = (prevBanks?: PartnerBankAccount[]): PartnerBankAccount[] | undefined => {
    if (!hasBankInput || !opts.bankAccount) return prevBanks;
    const bankName = opts.bankAccount.bankName.trim();
    const accountName = opts.bankAccount.accountName.trim() || cleanName;
    const normAcc = normalizeTaxDigits(cleanAccountNo) || cleanAccountNo.toLowerCase();
    const matchesLegalName = doesBankNameMatchPartner(accountName, cleanName);
    const existingList = prevBanks ? [...prevBanks] : [];
    const matchIdx = existingList.findIndex(
      (b) =>
        b.bankName === bankName &&
        (normalizeTaxDigits(b.accountNo) || b.accountNo.trim().toLowerCase()) === normAcc
    );

    const nextEntry: PartnerBankAccount = {
      id: matchIdx >= 0 ? existingList[matchIdx].id : `bnk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      bankName,
      bankBranch: opts.bankAccount.bankBranch?.trim() || undefined,
      accountNo: cleanAccountNo,
      accountName,
      isPrimary: true,
      matchesLegalName,
      authorizationNote:
        opts.bankAccount.authorizationNote?.trim() ||
        (!matchesLegalName ? 'ผู้รับเงินร่วมใต้สัญญา' : undefined),
      isActive: true,
    };

    const demoted = existingList.map((b, idx) =>
      idx === matchIdx ? nextEntry : { ...b, isPrimary: false }
    );
    return matchIdx >= 0 ? demoted : [nextEntry, ...demoted];
  };

  if (existing) {
    const mergedRoles: PartnerRole[] = existing.roles.includes('CONTRACTOR')
      ? existing.roles
      : [...existing.roles, 'CONTRACTOR'];
    const nextTaxId = taxDigits.length === 13 ? taxDigits : existing.taxId;
    const bankChanged =
      opts.isAdmin && (hasBankInput || Boolean(opts.bankBookAttachmentDataUrl));
    return list.map((p) =>
      p.id === existing.id
        ? {
            ...p,
            scope: 'GLOBAL',
            projectId: undefined,
            originProjectId: p.originProjectId || p.projectId || opts.originProjectId,
            roles: mergedRoles,
            taxEntityType: p.taxEntityType || inferTaxEntityTypeFromTaxId(nextTaxId),
            taxId: nextTaxId,
            address: opts.address?.trim() || p.address,
            taxDocAttachmentDataUrl:
              opts.taxDocAttachmentDataUrl ?? p.taxDocAttachmentDataUrl,
            taxDocAttachmentName:
              opts.taxDocAttachmentDataUrl !== undefined
                ? opts.taxDocAttachmentName
                : p.taxDocAttachmentName,
            bankAccounts: opts.isAdmin ? buildNextBanks(p.bankAccounts) : p.bankAccounts,
            bankBookAttachmentDataUrl: opts.isAdmin
              ? opts.bankBookAttachmentDataUrl ?? p.bankBookAttachmentDataUrl
              : p.bankBookAttachmentDataUrl,
            bankBookAttachmentName: opts.isAdmin
              ? opts.bankBookAttachmentDataUrl !== undefined
                ? opts.bankBookAttachmentName
                : p.bankBookAttachmentName
              : p.bankBookAttachmentName,
            bankUpdatedAt: bankChanged ? nowIso : p.bankUpdatedAt,
            bankUpdatedBy: bankChanged ? 'ผู้บริหาร (Admin)' : p.bankUpdatedBy,
            isActive: true,
            source: 'MASTER',
            updatedAt: nowIso,
          }
        : p
    );
  }

  const initBanks = buildNextBanks(undefined);
  const created: PartnerMasterEntry = {
    id: `ptn-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    scope: 'GLOBAL',
    originProjectId: opts.originProjectId,
    name: cleanName,
    roles: ['CONTRACTOR'],
    taxEntityType: inferTaxEntityTypeFromTaxId(taxDigits),
    taxId: taxDigits.length === 13 ? taxDigits : undefined,
    address: opts.address?.trim() || undefined,
    taxDocAttachmentDataUrl: opts.taxDocAttachmentDataUrl || undefined,
    taxDocAttachmentName: opts.taxDocAttachmentDataUrl
      ? opts.taxDocAttachmentName
      : undefined,
    bankAccounts: initBanks,
    bankBookAttachmentDataUrl:
      opts.isAdmin && opts.bankBookAttachmentDataUrl
        ? opts.bankBookAttachmentDataUrl
        : undefined,
    bankBookAttachmentName:
      opts.isAdmin && opts.bankBookAttachmentDataUrl
        ? opts.bankBookAttachmentName
        : undefined,
    bankUpdatedAt:
      opts.isAdmin && (initBanks?.length || opts.bankBookAttachmentDataUrl)
        ? nowIso
        : undefined,
    bankUpdatedBy:
      opts.isAdmin && (initBanks?.length || opts.bankBookAttachmentDataUrl)
        ? 'ผู้บริหาร (Admin)'
        : undefined,
    isActive: true,
    source: 'MASTER',
    createdAt: nowIso,
  };
  return [...list, created];
}

export interface PartnerReferenceCounts {
  po: number;
  doSupplier: number;
  doTransporter: number;
  doContractor: number;
  billing: number;
  deduct: number;
  price: number;
  expense: number;
  subcontract: number;
  inspection: number;
  ipc: number;
  total: number;
  activeProjectTotal: number;
  closedProjectTotal: number;
}

export function countPartnerReferences(
  workspace: ProjectWorkspaceData,
  projectScopeId: string,
  partnerNames: string[]
): PartnerReferenceCounts {
  const keySet = new Set(partnerNames.map(normalizePartnerKey).filter(Boolean));
  const matches = (val?: string) => Boolean(val && keySet.has(normalizePartnerKey(val)));
  const isAll = projectScopeId === 'ALL' || projectScopeId === 'ALL_ACTIVE';
  const closedProjectIds = new Set(
    workspace.projects
      .filter((p) => p.status === 'ปิดโครงการ')
      .map((p) => p.id)
  );
  const inScope = (pid: string) => {
    if (projectScopeId === 'ALL') return true;
    if (projectScopeId === 'ALL_ACTIVE') return !closedProjectIds.has(pid);
    return pid === projectScopeId;
  };

  let activeProjectTotal = 0;
  let closedProjectTotal = 0;
  const track = (pid: string, inc = 1) => {
    if (closedProjectIds.has(pid)) closedProjectTotal += inc;
    else activeProjectTotal += inc;
  };

  const po = workspace.purchaseOrders.filter((p) => {
    if (!inScope(p.projectId) || !matches(p.supplier)) return false;
    track(p.projectId);
    return true;
  }).length;

  let doSupplier = 0;
  let doTransporter = 0;
  let doContractor = 0;
  workspace.deliveryOrders.forEach((d) => {
    if (!inScope(d.projectId)) return;
    if (matches(d.supplier)) {
      doSupplier += 1;
      track(d.projectId);
    }
    if (d.stoneInfo && matches(d.stoneInfo.transporter)) {
      doTransporter += 1;
      track(d.projectId);
    }
    if (matches(d.contractor)) {
      doContractor += 1;
      track(d.projectId);
    }
  });

  const issueCount = workspace.materialIssues.filter((m) => {
    if (!inScope(m.projectId) || !matches(m.contractor)) return false;
    track(m.projectId);
    return true;
  }).length;

  const billing = workspace.billingDocs.filter((b) => {
    if (!inScope(b.projectId) || !matches(b.supplier)) return false;
    track(b.projectId);
    return true;
  }).length;

  const deduct = workspace.deductionDocs.filter((d) => {
    if (!inScope(d.projectId)) return false;
    if (!(matches(d.contractor) || matches(d.targetPayeeName))) return false;
    track(d.projectId);
    return true;
  }).length;

  const price =
    workspace.concretePrices.filter((p) => {
      if (!inScope(p.projectId) || !matches(p.supplier)) return false;
      track(p.projectId);
      return true;
    }).length +
    workspace.stonePrices.filter((p) => {
      if (!inScope(p.projectId) || !matches(p.supplier)) return false;
      track(p.projectId);
      return true;
    }).length;

  const expense = (workspace.manualExpenses || []).filter((e) => {
    if (!inScope(e.projectId) || !matches(e.payee)) return false;
    track(e.projectId);
    return true;
  }).length;

  const subcontract = (workspace.subcontracts || []).filter((s) => {
    if (!inScope(s.projectId)) return false;
    const hit =
      matches(s.contractor) ||
      (s.authorizedPayees || []).some((ap) => matches(ap.payeeName));
    if (!hit) return false;
    track(s.projectId);
    return true;
  }).length;

  const inspection = (workspace.siteInspections || []).filter((i) => {
    if (!inScope(i.projectId) || !matches(i.contractor)) return false;
    track(i.projectId);
    return true;
  }).length;

  const ipc = (workspace.ipcDocs || []).filter((d) => {
    if (!inScope(d.projectId)) return false;
    if (!(matches(d.contractor) || matches(d.payeeName))) return false;
    track(d.projectId);
    return true;
  }).length;

  const total =
    po +
    doSupplier +
    doTransporter +
    doContractor +
    issueCount +
    billing +
    deduct +
    price +
    expense +
    subcontract +
    inspection +
    ipc;

  void isAll;

  return {
    po,
    doSupplier,
    doTransporter,
    doContractor: doContractor + issueCount,
    billing,
    deduct,
    price,
    expense,
    subcontract,
    inspection,
    ipc,
    total,
    activeProjectTotal,
    closedProjectTotal,
  };
}

/**
 * Cascades a partner rename or duplicate merge across documents in active (non-closed) projects
 * so exact-match grouping in PriceCatalog, BillingAudit (VR/FRT), DED, Subcontracts, and IPC stays intact,
 * while closed projects preserve their historical snapshot untouched.
 */
export function cascadeRenamePartnerInWorkspace(
  workspace: ProjectWorkspaceData,
  projectScopeId: string,
  sourceNames: string[],
  targetName: string,
  options?: {
    targetPartnerId?: string;
    scope?: 'GLOBAL' | 'PROJECT';
    originProjectId?: string;
    linkedCompanyId?: string;
    vendorCode?: string;
    mergedRoles?: PartnerRole[];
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
    bankUpdatedAt?: string;
    bankUpdatedBy?: string;
    projectOverrides?: Record<string, { creditDays?: number; isActive?: boolean; notes?: string }>;
    isActive?: boolean;
    sourceFlag?: 'MASTER' | 'SITE_QUICK';
    preserveOtherVendorCodes?: boolean;
  }
): ProjectWorkspaceData {
  const cleanTarget = targetName.trim();
  const sourceKeySet = new Set(sourceNames.map(normalizePartnerKey).filter(Boolean));
  sourceKeySet.add(normalizePartnerKey(cleanTarget));
  if (!cleanTarget || sourceKeySet.size === 0) return workspace;

  const matchesSource = (val?: string) =>
    Boolean(val && sourceKeySet.has(normalizePartnerKey(val)));

  const closedProjectIds = new Set(
    workspace.projects
      .filter((p) => p.status === 'ปิดโครงการ')
      .map((p) => p.id)
  );
  const canCascadeProject = (pid: string): boolean => {
    if (closedProjectIds.has(pid)) return false;
    if (projectScopeId === 'ALL_ACTIVE' || projectScopeId === 'ALL') return true;
    return pid === projectScopeId;
  };

  const nowIso = new Date().toISOString();
  const existingPartners = workspace.partners || [];

  const isGlobalMerge =
    projectScopeId === 'ALL_ACTIVE' ||
    projectScopeId === 'ALL' ||
    options?.scope === 'GLOBAL';

  const matchingPartners = existingPartners.filter((p) => {
    if (options?.preserveOtherVendorCodes && options?.targetPartnerId) {
      return p.id === options.targetPartnerId;
    }
    const matchesTargetOrKey =
      p.id === options?.targetPartnerId ||
      sourceKeySet.has(normalizePartnerKey(p.name));
    if (!matchesTargetOrKey) return false;
    if (isGlobalMerge) return true;
    const origin = p.originProjectId || p.projectId;
    return p.scope === 'GLOBAL' || origin === projectScopeId;
  });

  const matchingIds = new Set(matchingPartners.map((p) => p.id));
  const untouchedPartners = existingPartners.filter((p) => !matchingIds.has(p.id));

  const roleSet = new Set<PartnerRole>(options?.mergedRoles || []);
  let mergedCredit = options?.creditDays;
  let mergedVendorCode = options?.vendorCode;
  let mergedLinkedCompanyId = options?.linkedCompanyId;
  let mergedTaxEntity = options?.taxEntityType;
  let mergedTaxId = options?.taxId;
  let mergedBranchCode = options?.branchCode;
  let mergedBranchName = options?.branchName;
  let mergedVatReg = options?.isVatRegistered;
  let mergedWhtRate = options?.defaultWhtRate;
  let mergedAddress = options?.address;
  let mergedContactPerson = options?.contactPerson;
  let mergedPhone = options?.phone;
  let mergedEmail = options?.email;
  let mergedBankAccounts = options?.bankAccounts;
  let mergedTaxDocUrl = options?.taxDocAttachmentDataUrl;
  let mergedTaxDocName = options?.taxDocAttachmentName;
  let mergedBankBookUrl = options?.bankBookAttachmentDataUrl;
  let mergedBankBookName = options?.bankBookAttachmentName;
  let mergedBankUpdatedAt = options?.bankUpdatedAt;
  let mergedBankUpdatedBy = options?.bankUpdatedBy;
  let mergedProjectOverrides = options?.projectOverrides;
  let mergedActive = options?.isActive ?? true;
  let mergedSource: 'MASTER' | 'SITE_QUICK' = options?.sourceFlag || 'MASTER';
  let mergedScope: 'GLOBAL' | 'PROJECT' = options?.scope || (mergedSource === 'MASTER' ? 'GLOBAL' : 'PROJECT');
  let mergedOriginProject = options?.originProjectId;
  let createdAt = nowIso;
  let targetId = options?.targetPartnerId || '';

  matchingPartners.forEach((p) => {
    p.roles.forEach((r) => roleSet.add(r));
    if (p.id === options?.targetPartnerId || (!targetId && p.source !== 'SITE_QUICK')) {
      targetId = p.id;
      createdAt = p.createdAt;
    }
    if (mergedCredit === undefined && p.creditDays !== undefined) mergedCredit = p.creditDays;
    if (mergedVendorCode === undefined && p.vendorCode) mergedVendorCode = p.vendorCode;
    if (mergedLinkedCompanyId === undefined && p.linkedCompanyId) mergedLinkedCompanyId = p.linkedCompanyId;
    if (mergedTaxEntity === undefined && p.taxEntityType) mergedTaxEntity = p.taxEntityType;
    if (mergedTaxId === undefined && p.taxId) mergedTaxId = p.taxId;
    if (mergedBranchCode === undefined && p.branchCode) mergedBranchCode = p.branchCode;
    if (mergedBranchName === undefined && p.branchName) mergedBranchName = p.branchName;
    if (mergedVatReg === undefined && p.isVatRegistered !== undefined) mergedVatReg = p.isVatRegistered;
    if (mergedWhtRate === undefined && p.defaultWhtRate !== undefined) mergedWhtRate = p.defaultWhtRate;
    if (mergedAddress === undefined && p.address) mergedAddress = p.address;
    if (mergedContactPerson === undefined && p.contactPerson) mergedContactPerson = p.contactPerson;
    if (mergedPhone === undefined && p.phone) mergedPhone = p.phone;
    if (mergedEmail === undefined && p.email) mergedEmail = p.email;
    if (mergedBankAccounts === undefined && p.bankAccounts?.length) mergedBankAccounts = p.bankAccounts;
    if (mergedTaxDocUrl === undefined && p.taxDocAttachmentDataUrl) {
      mergedTaxDocUrl = p.taxDocAttachmentDataUrl;
      mergedTaxDocName = p.taxDocAttachmentName;
    }
    if (mergedBankBookUrl === undefined && p.bankBookAttachmentDataUrl) {
      mergedBankBookUrl = p.bankBookAttachmentDataUrl;
      mergedBankBookName = p.bankBookAttachmentName;
    }
    if (mergedBankUpdatedAt === undefined && p.bankUpdatedAt) mergedBankUpdatedAt = p.bankUpdatedAt;
    if (mergedBankUpdatedBy === undefined && p.bankUpdatedBy) mergedBankUpdatedBy = p.bankUpdatedBy;
    if (mergedProjectOverrides === undefined && p.projectOverrides) {
      mergedProjectOverrides = p.projectOverrides;
    }
    if (!mergedOriginProject && (p.originProjectId || p.projectId)) {
      mergedOriginProject = p.originProjectId || p.projectId;
    }
    if (options?.sourceFlag === undefined && p.source === 'MASTER') {
      mergedSource = 'MASTER';
    }
    if (options?.scope === undefined && (p.scope === 'GLOBAL' || p.source === 'MASTER')) {
      mergedScope = 'GLOBAL';
    }
  });

  if (!targetId && matchingPartners[0]) {
    targetId = matchingPartners[0].id;
    createdAt = matchingPartners[0].createdAt;
  }
  if (!targetId) {
    targetId = `ptn-${Date.now()}`;
  }
  if (roleSet.size === 0) {
    roleSet.add('SUPPLIER');
  }

  const finalTaxId = mergedTaxId?.trim() || undefined;
  const finalTaxEntity =
    mergedTaxEntity || inferTaxEntityTypeFromTaxId(finalTaxId);

  const updatedPartner: PartnerMasterEntry = {
    id: targetId,
    scope: mergedScope,
    originProjectId: mergedOriginProject,
    linkedCompanyId: mergedLinkedCompanyId || undefined,
    name: cleanTarget,
    vendorCode: mergedVendorCode?.trim() || undefined,
    roles: Array.from(roleSet),
    creditDays: mergedCredit !== undefined && mergedCredit > 0 ? mergedCredit : undefined,
    taxEntityType: finalTaxEntity,
    taxId: finalTaxId,
    branchCode: mergedBranchCode?.trim() || undefined,
    branchName: mergedBranchName?.trim() || undefined,
    isVatRegistered: mergedVatReg,
    defaultWhtRate: mergedWhtRate,
    address: mergedAddress?.trim() || undefined,
    contactPerson: mergedContactPerson?.trim() || undefined,
    phone: mergedPhone?.trim() || undefined,
    email: mergedEmail?.trim() || undefined,
    bankAccounts:
      mergedBankAccounts && mergedBankAccounts.length > 0
        ? mergedBankAccounts
        : undefined,
    taxDocAttachmentDataUrl: mergedTaxDocUrl || undefined,
    taxDocAttachmentName: mergedTaxDocUrl ? mergedTaxDocName : undefined,
    bankBookAttachmentDataUrl: mergedBankBookUrl || undefined,
    bankBookAttachmentName: mergedBankBookUrl ? mergedBankBookName : undefined,
    bankUpdatedAt: mergedBankUpdatedAt || undefined,
    bankUpdatedBy: mergedBankUpdatedBy || undefined,
    projectOverrides:
      mergedProjectOverrides && Object.keys(mergedProjectOverrides).length > 0
        ? mergedProjectOverrides
        : undefined,
    isActive: mergedActive,
    source: mergedSource,
    createdAt,
    updatedAt: nowIso,
  };

  return {
    ...workspace,
    partners: [...untouchedPartners, updatedPartner],
    purchaseOrders: workspace.purchaseOrders.map((po) =>
      canCascadeProject(po.projectId) && matchesSource(po.supplier) && po.supplier !== cleanTarget
        ? { ...po, supplier: cleanTarget }
        : po
    ),
    deliveryOrders: workspace.deliveryOrders.map((d) => {
      if (!canCascadeProject(d.projectId)) return d;
      const supChanged = matchesSource(d.supplier) && d.supplier !== cleanTarget;
      const conChanged = matchesSource(d.contractor) && d.contractor !== cleanTarget;
      const trChanged =
        d.stoneInfo &&
        matchesSource(d.stoneInfo.transporter) &&
        d.stoneInfo.transporter !== cleanTarget;
      if (!supChanged && !conChanged && !trChanged) return d;
      return {
        ...d,
        supplier: supChanged ? cleanTarget : d.supplier,
        contractor: conChanged ? cleanTarget : d.contractor,
        stoneInfo:
          d.stoneInfo && trChanged
            ? { ...d.stoneInfo, transporter: cleanTarget }
            : d.stoneInfo,
        version: d.version + 1,
      };
    }),
    materialIssues: workspace.materialIssues.map((m) =>
      canCascadeProject(m.projectId) && matchesSource(m.contractor) && m.contractor !== cleanTarget
        ? { ...m, contractor: cleanTarget }
        : m
    ),
    billingDocs: workspace.billingDocs.map((b) =>
      b.status !== 'จ่ายแล้ว' &&
      canCascadeProject(b.projectId) &&
      matchesSource(b.supplier) &&
      b.supplier !== cleanTarget
        ? { ...b, supplier: cleanTarget, version: b.version + 1 }
        : b
    ),
    deductionDocs: workspace.deductionDocs.map((ded) => {
      if (!canCascadeProject(ded.projectId)) return ded;
      const conChanged = matchesSource(ded.contractor) && ded.contractor !== cleanTarget;
      const targetChanged =
        matchesSource(ded.targetPayeeName) &&
        (ded.targetPayeeName !== cleanTarget ||
          Boolean(updatedPartner.taxId && ded.targetPayeeTaxId !== updatedPartner.taxId));
      if (!conChanged && !targetChanged) return ded;
      return {
        ...ded,
        contractor: conChanged ? cleanTarget : ded.contractor,
        targetPayeeName: targetChanged ? cleanTarget : ded.targetPayeeName,
        targetPayeeTaxId:
          targetChanged && updatedPartner.taxId
            ? updatedPartner.taxId
            : ded.targetPayeeTaxId,
        version: ded.version + 1,
      };
    }),
    concretePrices: workspace.concretePrices.map((c) =>
      canCascadeProject(c.projectId) && matchesSource(c.supplier) && c.supplier !== cleanTarget
        ? { ...c, supplier: cleanTarget }
        : c
    ),
    stonePrices: workspace.stonePrices.map((s) =>
      canCascadeProject(s.projectId) && matchesSource(s.supplier) && s.supplier !== cleanTarget
        ? { ...s, supplier: cleanTarget }
        : s
    ),
    manualExpenses: (workspace.manualExpenses || []).map((e) =>
      canCascadeProject(e.projectId) && matchesSource(e.payee) && e.payee !== cleanTarget
        ? { ...e, payee: cleanTarget }
        : e
    ),
    subcontracts: (workspace.subcontracts || []).map((sub) => {
      if (!canCascadeProject(sub.projectId)) return sub;
      const conChanged = matchesSource(sub.contractor) && sub.contractor !== cleanTarget;
      let anyAuthChanged = false;
      const nextAuthorized = (sub.authorizedPayees || []).map((ap) => {
        if (!matchesSource(ap.payeeName)) return ap;
        const nameDiff = ap.payeeName !== cleanTarget;
        const taxDiff = Boolean(updatedPartner.taxId && ap.payeeTaxId !== updatedPartner.taxId);
        const addrDiff = Boolean(updatedPartner.address && ap.payeeAddress !== updatedPartner.address);
        if (!nameDiff && !taxDiff && !addrDiff) return ap;
        anyAuthChanged = true;
        return {
          ...ap,
          payeeName: cleanTarget,
          payeeTaxId: updatedPartner.taxId || ap.payeeTaxId,
          payeeAddress: updatedPartner.address || ap.payeeAddress,
        };
      });
      if (!conChanged && !anyAuthChanged) return sub;
      return {
        ...sub,
        contractor: conChanged ? cleanTarget : sub.contractor,
        authorizedPayees: anyAuthChanged ? nextAuthorized : sub.authorizedPayees,
        version: sub.version + 1,
      };
    }),
    siteInspections: (workspace.siteInspections || []).map((insp) =>
      canCascadeProject(insp.projectId) &&
      matchesSource(insp.contractor) &&
      insp.contractor !== cleanTarget
        ? { ...insp, contractor: cleanTarget, version: insp.version + 1 }
        : insp
    ),
    ipcDocs: (workspace.ipcDocs || []).map((ipc) => {
      if (!canCascadeProject(ipc.projectId) || ipc.status === 'PAID') return ipc;
      const conChanged = matchesSource(ipc.contractor) && ipc.contractor !== cleanTarget;
      const payeeChanged = matchesSource(ipc.payeeName) && ipc.payeeName !== cleanTarget;
      const taxSyncNeeded =
        matchesSource(ipc.payeeName) &&
        Boolean(updatedPartner.taxId && ipc.payeeTaxId !== updatedPartner.taxId);
      const addrSyncNeeded =
        matchesSource(ipc.payeeName) &&
        Boolean(updatedPartner.address && ipc.payeeAddress !== updatedPartner.address);
      if (!conChanged && !payeeChanged && !taxSyncNeeded && !addrSyncNeeded) return ipc;
      return {
        ...ipc,
        contractor: conChanged ? cleanTarget : ipc.contractor,
        payeeName: payeeChanged ? cleanTarget : ipc.payeeName,
        payeeTaxId:
          (payeeChanged || taxSyncNeeded) && updatedPartner.taxId
            ? updatedPartner.taxId
            : ipc.payeeTaxId,
        payeeAddress:
          (payeeChanged || addrSyncNeeded) && updatedPartner.address
            ? updatedPartner.address
            : ipc.payeeAddress,
        version: ipc.version + 1,
      };
    }),
    retentionEntries: (workspace.retentionEntries || []).map((ret) => {
      if (!canCascadeProject(ret.projectId)) return ret;
      const conChanged = matchesSource(ret.contractor) && ret.contractor !== cleanTarget;
      const payeeChanged = matchesSource(ret.payeeName) && ret.payeeName !== cleanTarget;
      const taxSyncNeeded =
        matchesSource(ret.payeeName) &&
        Boolean(updatedPartner.taxId && ret.payeeTaxId !== updatedPartner.taxId);
      if (!conChanged && !payeeChanged && !taxSyncNeeded) return ret;
      return {
        ...ret,
        contractor: conChanged ? cleanTarget : ret.contractor,
        payeeName: payeeChanged ? cleanTarget : ret.payeeName,
        payeeTaxId:
          (payeeChanged || taxSyncNeeded) && updatedPartner.taxId
            ? updatedPartner.taxId
            : ret.payeeTaxId,
      };
    }),
  };
}
