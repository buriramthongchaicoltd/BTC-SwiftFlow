import {
  ContractorDeductionDoc,
  IpcPaymentDoc,
  IpcRetentionClaimItem,
  IpcWorkLine,
  PartnerMasterEntry,
  RetentionLedgerEntry,
  SubcontractAuthorizedPayee,
  SubcontractCategory,
  SubcontractEntry,
  SubcontractVatMode,
} from '../types/procurement';
import { round2 } from './formatters';
import { isDedDocVerified } from './deductUtils';
import { findPartnerByName, normalizePartnerKey } from './partnerUtils';

export interface IpcCalculationInput {
  category: SubcontractCategory;
  vatMode: SubcontractVatMode;
  retentionRatePct: number;
  workTotal: number;
  retentionClaimAmount: number;
  deductContractReserve: number;
  deductAdvance: number;
  deductOther: number;
  deductMaterialTotal: number;
}

export interface IpcCalculationResult {
  workTotal: number;
  workExclVat: number;
  workVat: number;
  retentionWithheld: number;
  retentionClaimAmount: number;
  taxBaseWork: number;
  taxBaseRet: number;
  taxBaseTotal: number;
  whtRate: 1 | 3;
  whtAmount: number;
  totalDeductContract: number;
  totalDeductMaterial: number;
  totalDeductC: number;
  grossClaimTotal: number;
  rawBalance: number;
  netPayable: number;
  excessDeduction: number;
}

/**
 * สูตรคำนวณใบเบิกงวด (IPC) ตามมาตรฐานสรรพากร:
 * - งานจ้างเหมา (construction):
 *   - หักเงินประกันผลงานเฉพาะค่างานงวดใหม่ 1.1 ก่อน VAT (ไม่หักประกันซ้ำบน 1.2)
 *   - ฐาน WHT 3% = (workExclVat - retentionWithheld) + retClaim (ไม่นำ DED ลดฐาน 50 ทวิ)
 * - งานขนส่ง (transport):
 *   - ไม่หักเงินประกัน (retentionWithheld = 0)
 *   - WHT 1% บน workExclVat (และ 3% เฉพาะ retClaim หากมีการเบิกคืนประกันเก่า)
 * - รายการหักหลังภาษี (C = 2.1 หักตามสัญญา + 2.2 หักวัสดุ DED) หักออกจากยอดจ่ายสุทธิหลัง WHT
 */
export function calculateIpcFinancials(input: IpcCalculationInput): IpcCalculationResult {
  const workTotal = round2(Math.max(0, Number(input.workTotal || 0)));
  const workExclVat =
    input.vatMode === 'INCL_VAT' ? round2((workTotal * 100) / 107) : workTotal;
  const workVat =
    input.vatMode === 'INCL_VAT' ? round2(workTotal - workExclVat) : 0;

  const effRetentionPct =
    input.category === 'construction'
      ? Math.max(0, Math.min(100, Number(input.retentionRatePct || 0)))
      : 0;
  const retentionWithheld =
    input.category === 'construction'
      ? round2(workExclVat * (effRetentionPct / 100))
      : 0;

  const retentionClaimAmount = round2(
    Math.max(0, Number(input.retentionClaimAmount || 0))
  );

  const taxBaseWork = Math.max(0, round2(workExclVat - retentionWithheld));
  const taxBaseRet = retentionClaimAmount;
  const taxBaseTotal = round2(taxBaseWork + taxBaseRet);

  const whtRate: 1 | 3 = input.category === 'construction' ? 3 : 1;
  const whtAmount =
    input.category === 'construction'
      ? round2(taxBaseTotal * 0.03)
      : round2(taxBaseWork * 0.01 + taxBaseRet * 0.03);

  const deductContractReserve = round2(
    Math.max(0, Number(input.deductContractReserve || 0))
  );
  const deductAdvance = round2(Math.max(0, Number(input.deductAdvance || 0)));
  const deductOther = round2(Math.max(0, Number(input.deductOther || 0)));
  const totalDeductContract = round2(
    deductContractReserve + deductAdvance + deductOther
  );
  const totalDeductMaterial = round2(
    Math.max(0, Number(input.deductMaterialTotal || 0))
  );
  const totalDeductC = round2(totalDeductContract + totalDeductMaterial);

  const grossClaimTotal = round2(workTotal + retentionClaimAmount);
  const rawBalance = round2(
    grossClaimTotal - retentionWithheld - whtAmount - totalDeductC
  );
  const netPayable = Math.max(0, rawBalance);
  const excessDeduction = rawBalance < 0 ? round2(Math.abs(rawBalance)) : 0;

  return {
    workTotal,
    workExclVat,
    workVat,
    retentionWithheld,
    retentionClaimAmount,
    taxBaseWork,
    taxBaseRet,
    taxBaseTotal,
    whtRate,
    whtAmount,
    totalDeductContract,
    totalDeductMaterial,
    totalDeductC,
    grossClaimTotal,
    rawBalance,
    netPayable,
    excessDeduction,
  };
}

export function getRetentionRemaining(entry: RetentionLedgerEntry): number {
  return Math.max(0, round2(entry.retainedAmount - entry.releasedAmount));
}

export function normalizeTaxIdDigits(raw?: string): string {
  return (raw || '').replace(/\D/g, '');
}

export function isValidThaiTaxId(raw?: string): boolean {
  return normalizeTaxIdDigits(raw).length === 13;
}

export function isSameTaxPayee(
  aName?: string,
  aTaxId?: string,
  bName?: string,
  bTaxId?: string
): boolean {
  const nameMatch =
    normalizePartnerKey(aName || '') === normalizePartnerKey(bName || '');
  const da = normalizeTaxIdDigits(aTaxId);
  const db = normalizeTaxIdDigits(bTaxId);
  if (da && db) {
    return nameMatch && da === db;
  }
  return nameMatch;
}

export function doesDedMatchPayee(
  ded: ContractorDeductionDoc,
  payeeName?: string,
  payeeTaxId?: string
): boolean {
  if (!ded.targetPayeeName?.trim() && !ded.targetPayeeTaxId?.trim()) {
    return true;
  }
  return isSameTaxPayee(
    ded.targetPayeeName,
    ded.targetPayeeTaxId,
    payeeName,
    payeeTaxId
  );
}

/**
 * รวมรายชื่อผู้รับเงินทั้งหมดที่ผูกอยู่ภายใต้ "ผู้รับเหมาหลักในสัญญา"
 * เพื่อบังคับใช้ทางกฎหมาย (ป.พ.พ.) และทางภาษี (50 ทวิ) ให้ผู้รับเงินต้องเชื่อมโยงใต้สัญญาเสมอ
 */
export function resolveSubcontractAuthorizedPayees(
  contract: SubcontractEntry | undefined,
  partners: PartnerMasterEntry[],
  contractIpcs: IpcPaymentDoc[] = [],
  contractRetentions: RetentionLedgerEntry[] = []
): SubcontractAuthorizedPayee[] {
  if (!contract) return [];
  const result: SubcontractAuthorizedPayee[] = [];
  const seenKeys = new Set<string>();

  const makeKey = (name: string, taxId?: string) =>
    `${normalizePartnerKey(name)}::${normalizeTaxIdDigits(taxId)}`;

  const pushEntry = (entry: SubcontractAuthorizedPayee) => {
    const cleanName = entry.payeeName.trim();
    if (!cleanName) return;
    const key = makeKey(cleanName, entry.payeeTaxId);
    const nameOnlyKey = normalizePartnerKey(cleanName);
    if (seenKeys.has(key) || (seenKeys.has(nameOnlyKey) && !normalizeTaxIdDigits(entry.payeeTaxId))) {
      return;
    }
    seenKeys.add(key);
    seenKeys.add(nameOnlyKey);
    result.push({ ...entry, payeeName: cleanName });
  };

  // 1. Primary contractor (always first)
  const mainPartner = findPartnerByName(partners, contract.contractor);
  const configuredPrimary = (contract.authorizedPayees || []).find(
    (p) =>
      p.isPrimary ||
      normalizePartnerKey(p.payeeName) === normalizePartnerKey(contract.contractor)
  );
  pushEntry({
    id: configuredPrimary?.id || `auth-main-${contract.id}`,
    payeeName: contract.contractor,
    payeeTaxId:
      configuredPrimary?.payeeTaxId || mainPartner?.taxId || '',
    payeeAddress:
      configuredPrimary?.payeeAddress || mainPartner?.address || '',
    relationshipNote:
      configuredPrimary?.relationshipNote || 'ผู้รับจ้างหลักตามสัญญา',
    isPrimary: true,
    isActive: true,
  });

  // 2. Configured authorized payees under this contract
  (contract.authorizedPayees || []).forEach((p) => {
    if (!p.isActive) return;
    const matched = findPartnerByName(partners, p.payeeName);
    pushEntry({
      ...p,
      payeeTaxId: p.payeeTaxId || matched?.taxId || '',
      payeeAddress: p.payeeAddress || matched?.address || '',
      relationshipNote:
        p.relationshipNote || 'ผู้รับมอบอำนาจรับเงินใต้ผู้รับเหมาหลัก',
    });
  });

  // 3. Preserve historical payees from existing IPC / Retention records on this contract
  contractRetentions.forEach((ret, idx) => {
    if (ret.subcontractId !== contract.id) return;
    const matched = findPartnerByName(partners, ret.payeeName);
    pushEntry({
      id: `auth-ret-${contract.id}-${idx}`,
      payeeName: ret.payeeName,
      payeeTaxId: ret.payeeTaxId || matched?.taxId || '',
      payeeAddress: matched?.address || '',
      relationshipNote: 'ผู้รับเงินเดิมที่มีบัญชีเงินประกันในสัญญานี้',
      isPrimary: false,
      isActive: true,
    });
  });

  contractIpcs.forEach((ipc, idx) => {
    if (ipc.subcontractId !== contract.id) return;
    const matched = findPartnerByName(partners, ipc.payeeName);
    pushEntry({
      id: `auth-ipc-${contract.id}-${idx}`,
      payeeName: ipc.payeeName,
      payeeTaxId: ipc.payeeTaxId || matched?.taxId || '',
      payeeAddress: ipc.payeeAddress || matched?.address || '',
      relationshipNote: 'ผู้รับเงินจากงวดเดิมในสัญญานี้',
      isPrimary: false,
      isActive: true,
    });
  });

  return result;
}

export interface SubcontractIpcLineUsage {
  contractLineId: string;
  contractQty: number;
  priorIpcQty: number;
  currentIpcQty: number;
  remainingAfterCurrentQty: number;
  isOverContract: boolean;
}

export function computeSubcontractIpcUsage(
  contract: SubcontractEntry,
  ipcDocs: IpcPaymentDoc[],
  currentWorkLines: IpcWorkLine[],
  excludeIpcId?: string
): Record<string, SubcontractIpcLineUsage> {
  const priorByLine = new Map<string, number>();
  ipcDocs.forEach((doc) => {
    if (doc.subcontractId !== contract.id || doc.id === excludeIpcId) return;
    doc.workLines.forEach((wl) => {
      priorByLine.set(
        wl.subcontractLineId,
        round2((priorByLine.get(wl.subcontractLineId) || 0) + Number(wl.acceptedQty || 0))
      );
    });
  });

  const currByLine = new Map<string, number>();
  currentWorkLines.forEach((wl) => {
    currByLine.set(
      wl.subcontractLineId,
      round2((currByLine.get(wl.subcontractLineId) || 0) + Number(wl.acceptedQty || 0))
    );
  });

  const result: Record<string, SubcontractIpcLineUsage> = {};
  contract.lines.forEach((cl) => {
    const priorIpcQty = priorByLine.get(cl.id) || 0;
    const currentIpcQty = currByLine.get(cl.id) || 0;
    const remainingAfterCurrentQty = round2(
      cl.contractQty - priorIpcQty - currentIpcQty
    );
    result[cl.id] = {
      contractLineId: cl.id,
      contractQty: cl.contractQty,
      priorIpcQty,
      currentIpcQty,
      remainingAfterCurrentQty,
      isOverContract: remainingAfterCurrentQty < -0.0001,
    };
  });
  return result;
}

export interface IpcAuditCheckItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
  severity: 'error' | 'warn';
}

export function validateIpcPrePrintAudit(params: {
  contract?: SubcontractEntry;
  docNo: string;
  payeeName: string;
  payeeTaxId: string;
  authorizedPayees?: SubcontractAuthorizedPayee[];
  workLines: IpcWorkLine[];
  calc: IpcCalculationResult;
  lineUsage: Record<string, SubcontractIpcLineUsage>;
  retentionClaims: IpcRetentionClaimItem[];
  retentionEntries: RetentionLedgerEntry[];
  pulledDedIds: string[];
  allContractorDeds: ContractorDeductionDoc[];
  acknowledgedPendingDeds: boolean;
  unbilledDedSourceCount?: number;
  unbilledDedSourceTotal?: number;
}): {
  checks: IpcAuditCheckItem[];
  hasErrors: boolean;
  canUnlockPrint: boolean;
  unpulledPendingDeds: ContractorDeductionDoc[];
} {
  const {
    contract,
    docNo,
    payeeName,
    payeeTaxId,
    authorizedPayees = [],
    workLines,
    calc,
    lineUsage,
    retentionClaims,
    retentionEntries,
    pulledDedIds,
    allContractorDeds,
    acknowledgedPendingDeds,
    unbilledDedSourceCount = 0,
    unbilledDedSourceTotal = 0,
  } = params;

  const checks: IpcAuditCheckItem[] = [];

  // 1. Contract + Linked Payee + 13-digit Tax ID
  const hasPayee = Boolean(payeeName.trim());
  const validTax = isValidThaiTaxId(payeeTaxId);
  const linkedUnderContract =
    !contract ||
    authorizedPayees.length === 0 ||
    authorizedPayees.some((ap) =>
      isSameTaxPayee(ap.payeeName, ap.payeeTaxId, payeeName, payeeTaxId)
    );
  checks.push({
    id: 'payee-tax',
    label: 'ผู้รับเงินเชื่อมใต้ผู้รับเหมาหลักในสัญญา · เลขประจำตัวผู้เสียภาษี 13 หลัก (50 ทวิ)',
    passed: Boolean(contract) && hasPayee && validTax && linkedUnderContract,
    detail: !contract
      ? 'ยังไม่ได้เลือกสัญญาผู้รับเหมาช่วง'
      : !hasPayee
      ? 'กรุณาเลือกผู้รับเงินที่เชื่อมโยงภายใต้สัญญา'
      : !linkedUnderContract
      ? `ผู้รับเงิน "${payeeName.trim()}" ยังไม่ได้รับอนุมัติ/เชื่อมโยงภายใต้ผู้รับเหมาหลักในสัญญา ${contract.contractNo}`
      : !validTax
      ? `เลขประจำตัวผู้เสียภาษีต้องครบ 13 หลัก (ปัจจุบัน ${normalizeTaxIdDigits(payeeTaxId).length} หลัก)`
      : `ถูกต้องตามสัญญา (${payeeName.trim()} · ${normalizeTaxIdDigits(payeeTaxId)})`,
    severity: 'error',
  });

  // 2. Claim amount > 0 & BOQ limit
  const overLines = Object.values(lineUsage).filter((u) => u.isOverContract);
  const hasClaim = calc.grossClaimTotal > 0 && (workLines.length > 0 || retentionClaims.length > 0);
  checks.push({
    id: 'boq-limit',
    label: 'ยอดขอเบิกงวด > 0 และปริมาณสะสมไม่เกิน BOQ สัญญา',
    passed: hasClaim && overLines.length === 0,
    detail: !hasClaim
      ? 'ยังไม่มีรายการค่างาน 1.1 หรือขอคืนเงินประกัน 1.2'
      : overLines.length > 0
      ? `พบ ${overLines.length} รายการมีปริมาณสะสมเกินสัญญา`
      : `ผ่านเกณฑ์ (${workLines.length} รายการงาน, ปริมาณสะสมไม่เกิน BOQ)`,
    severity: 'error',
  });

  // 3. Multi-Payee Retention verification (Must match original withheld person & Tax ID)
  const retViolations: string[] = [];
  retentionClaims.forEach((rc) => {
    const src = retentionEntries.find((r) => r.id === rc.retentionEntryId);
    if (!src) {
      retViolations.push(`ไม่พบบัญชีประกัน ${rc.retentionNo}`);
      return;
    }
    const rem = getRetentionRemaining(src);
    if (rc.claimAmount > rem + 0.01) {
      retViolations.push(`${rc.retentionNo} เบิกเกินคงเหลือ (${rem.toFixed(2)})`);
    }
    const samePayee = isSameTaxPayee(
      src.payeeName,
      src.payeeTaxId,
      payeeName,
      payeeTaxId
    );
    if (!samePayee) {
      retViolations.push(
        `${rc.retentionNo} ต้องคืนให้ "${src.payeeName}" (${src.payeeTaxId}) เท่านั้น`
      );
    }
  });
  checks.push({
    id: 'retention-owner',
    label: 'คืนเงินประกันผลงานตรงเจ้าของยอดเดิม (Multi-Payee Tax Lock)',
    passed: retViolations.length === 0,
    detail:
      retentionClaims.length === 0
        ? 'ไม่มีการเบิกคืนเงินประกัน 1.2 ในงวดนี้'
        : retViolations.length > 0
        ? retViolations.join(' · ')
        : `ตรงกับผู้ถูกหักเงินประกันเดิมครบ ${retentionClaims.length} รายการ`,
    severity: 'error',
  });

  // 4. DED duplicate check, verification status, Payee attribution match, & non-negative balance
  const pulledSet = new Set(pulledDedIds);
  const unverifiedPulledDeds = allContractorDeds.filter(
    (d) => pulledSet.has(d.id) && !isDedDocVerified(d)
  );
  const duplicateDeds = allContractorDeds.filter(
    (d) =>
      pulledSet.has(d.id) &&
      Boolean(d.settledByIpcNo) &&
      d.settledByIpcNo !== docNo
  );
  const mismatchedPayeeDeds = allContractorDeds.filter(
    (d) => pulledSet.has(d.id) && !doesDedMatchPayee(d, payeeName, payeeTaxId)
  );
  checks.push({
    id: 'ded-balance',
    label: 'ตรวจบิล DED ยืนยันยอดแล้ว ตรงตัวผู้รับเงิน ไม่ซ้ำงวด และยอดจ่ายสุทธิไม่ติดลบ',
    passed:
      unverifiedPulledDeds.length === 0 &&
      duplicateDeds.length === 0 &&
      mismatchedPayeeDeds.length === 0 &&
      calc.excessDeduction <= 0.009,
    detail:
      unverifiedPulledDeds.length > 0
        ? `บิล ${unverifiedPulledDeds.map((d) => d.docNo).join(', ')} ยังไม่ผ่านการตรวจยืนยันจาก Office`
        : duplicateDeds.length > 0
        ? `บิล ${duplicateDeds.map((d) => d.docNo).join(', ')} ถูกปิดยอดแล้วในงวดอื่น`
        : mismatchedPayeeDeds.length > 0
        ? `บิล ${mismatchedPayeeDeds
            .map((d) => `${d.docNo} (สำหรับ ${d.targetPayeeName})`)
            .join(', ')} ระบุหักคนละผู้รับเงินกับงวดนี้`
        : calc.excessDeduction > 0.009
        ? `ยอดหักสูงกว่าค่างานอยู่ ${calc.excessDeduction.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท กรุณาลดบิล DED ที่ดึงมาในงวดนี้`
        : `ยอดจ่ายสุทธิถูกต้อง (${calc.netPayable.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท)`,
    severity: 'error',
  });

  // 5. Unsettled DED & unbilled DO/MaterialIssue acknowledgment check (scoped to matching/unassigned DEDs)
  const unpulledPendingDeds = allContractorDeds.filter(
    (d) =>
      isDedDocVerified(d) &&
      (!d.settledByIpcNo || d.settledByIpcNo === docNo) &&
      !pulledSet.has(d.id) &&
      doesDedMatchPayee(d, payeeName, payeeTaxId)
  );
  const unverifiedSiteDeds = allContractorDeds.filter(
    (d) =>
      !isDedDocVerified(d) &&
      (!d.settledByIpcNo || d.settledByIpcNo === docNo) &&
      doesDedMatchPayee(d, payeeName, payeeTaxId)
  );
  const hasAnyPendingDedOrDo =
    unpulledPendingDeds.length > 0 ||
    unverifiedSiteDeds.length > 0 ||
    unbilledDedSourceCount > 0;
  const dedAckPassed = !hasAnyPendingDedOrDo || acknowledgedPendingDeds;

  const pendingDetailParts: string[] = [];
  if (unverifiedSiteDeds.length > 0) {
    pendingDetailParts.push(`ร่างใบ DED จากหน้างานรอ Office ตรวจ ${unverifiedSiteDeds.length} ใบ`);
  }
  if (unpulledPendingDeds.length > 0) {
    pendingDetailParts.push(`บิล DED ค้างหัก ${unpulledPendingDeds.length} ใบ`);
  }
  if (unbilledDedSourceCount > 0) {
    pendingDetailParts.push(
      `DO/เบิกคลังยังไม่ออก DED ${unbilledDedSourceCount} รายการ (${unbilledDedSourceTotal.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บ.)`
    );
  }

  checks.push({
    id: 'unpulled-ded',
    label: 'ตรวจเช็กบิลหักวัสดุ (DED) และ DO/เบิกคลังค้างหักของผู้รับเหมารายนี้',
    passed: dedAckPassed,
    detail: !hasAnyPendingDedOrDo
      ? 'ไม่มีบิล DED หรือ DO/เบิกคลังค้างหักที่ตรงกับผู้รับเงินงวดนี้'
      : acknowledgedPendingDeds
      ? `รับทราบรายการค้างแล้ว (${pendingDetailParts.join(' · ')}) — ตั้งใจยกยอดไปหักงวดถัดไป`
      : `พบ ${pendingDetailParts.join(' · ')} — กดสร้าง/ดึง DED หรือติ๊กยืนยันรับทราบในข้อ 2.2`,
    severity: 'warn',
  });

  const hasErrors = checks.some((c) => !c.passed);
  return {
    checks,
    hasErrors,
    canUnlockPrint: !hasErrors,
    unpulledPendingDeds,
  };
}

export function generateNextIpcPeriod(
  subcontractId: string,
  ipcDocs: IpcPaymentDoc[],
  excludeDocId?: string
): string {
  const docs = ipcDocs.filter(
    (d) => d.subcontractId === subcontractId && d.id !== excludeDocId
  );
  if (docs.length === 0) return 'งวดที่ 1';
  let maxSeq = 0;
  docs.forEach((d) => {
    const m = (d.ipcPeriod || '').match(/(\d+)/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  });
  return `งวดที่ ${maxSeq > 0 ? maxSeq + 1 : docs.length + 1}`;
}
