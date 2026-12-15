import type {
  Disbursement,
  MasterCompany,
  MasterPayee,
  MasterProject
} from '../systems/finance/types';
import {
  getMasterDataStore,
  hydrateMasterDataFromIndexedDb,
  saveMasterDataStore
} from '../systems/finance/services/masterDataService';
import type {
  BillingAuditDoc,
  CompanyProfile,
  IpcPaymentDoc,
  PartnerMasterEntry,
  ProjectWorkspaceData
} from '../systems/procurement/types/procurement';
import { findPartnerByNameOrTaxId } from '../systems/procurement/utils/partnerUtils';
import { notifyUnifiedMasterDataUpdated } from './sharedMasterData';

const STORAGE_KEY = 'btc_swiftflow_billing_handoffs_v1';
const SANDBOX_STORAGE_KEY = 'btc_swiftflow_sandbox_billing_handoffs_v1';
export const BILLING_HANDOFF_EVENT = 'btc-swiftflow:billing-handoffs-updated';
export type ProcurementHandoffMode = 'live' | 'sandbox';
export type HandoffSourceType = 'billing' | 'ipc' | 'fuel_receipt' | 'fuel_disbursement';

function getStorageKey(mode: ProcurementHandoffMode): string {
  return mode === 'sandbox' ? SANDBOX_STORAGE_KEY : STORAGE_KEY;
}

function normalizeTaxId(value?: string): string {
  return (value || '').replace(/\D/g, '');
}

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('th');
}

function toFinanceCompany(company: CompanyProfile, existing?: MasterCompany): MasterCompany {
  return {
    ...existing,
    id: existing?.id || `procurement-company-${company.id}`,
    sharedSourceId: company.id,
    code: company.code.trim().toUpperCase(),
    name: company.name,
    branch: company.branchLabel || company.branchCode || 'สำนักงานใหญ่',
    address: company.address,
    taxId: company.taxId,
    phone: company.phone || '',
    email: company.email,
    logoUrl: company.logoDataUrl || undefined,
    vatRegistered: existing?.vatRegistered ?? true,
    isPrimary: company.companyRole === 'MAIN',
    isActive: company.isActive,
    createdAt: existing?.createdAt || company.createdAt,
  };
}

function toFinancePayee(partner: PartnerMasterEntry, existing?: MasterPayee): MasterPayee {
  const bank = partner.bankAccounts?.find((account) => account.isActive && account.isPrimary)
    || partner.bankAccounts?.find((account) => account.isActive);
  const entityType = partner.taxEntityType === 'INDIVIDUAL'
    ? 'individual'
    : partner.taxEntityType
      ? 'juristic'
      : existing?.entityType;

  return {
    ...existing,
    id: existing?.id || `procurement-partner-${partner.id}`,
    sharedSourceId: partner.id,
    code: partner.vendorCode || undefined,
    name: partner.name,
    accountHolderName: bank?.accountName,
    taxId: partner.taxId || undefined,
    address: partner.address || undefined,
    branch: partner.branchName || partner.branchCode || undefined,
    entityType,
    bankName: bank?.bankName,
    bankAccount: bank?.accountNo,
    bankBranch: bank?.bankBranch?.replace(/^สาข\s*/, ''),
    accountType: bank?.accountType,
    phone: partner.phone || undefined,
    isActive: partner.isActive,
    createdAt: existing?.createdAt || partner.createdAt,
  };
}

export async function syncProcurementMasterDataToFinance(workspace: ProjectWorkspaceData): Promise<void> {
  await hydrateMasterDataFromIndexedDb();
  const store = getMasterDataStore();
  const companySourceIds = new Set((workspace.companies || []).map((company) => company.id));
  const nextCompanies = store.companies.map((company) =>
    workspace.companies !== undefined &&
    company.sharedSourceId &&
    !companySourceIds.has(company.sharedSourceId)
      ? { ...company, isActive: false }
      : company
  );

  for (const company of workspace.companies || []) {
    const code = company.code.trim().toUpperCase();
    const taxId = normalizeTaxId(company.taxId);
    const branchCode = (company.branchCode || '00000').trim();
    const index = nextCompanies.findIndex((item) =>
      item.sharedSourceId === company.id ||
      item.code.trim().toUpperCase() === code ||
      (taxId &&
        normalizeTaxId(item.taxId) === taxId &&
        (!item.branch ||
          item.branch.trim() === (company.branchLabel || '') ||
          item.branch.trim() === branchCode))
    );
    const existing = index >= 0 ? nextCompanies[index] : undefined;
    if (
      existing &&
      existing.code.trim().toUpperCase() === code &&
      normalizeTaxId(existing.taxId) &&
      taxId &&
      normalizeTaxId(existing.taxId) !== taxId
    ) {
      throw new Error(`รหัสบริษัท ${code} มีเลขผู้เสียภาษีไม่ตรงกันในข้อมูลการเงิน`);
    }

    const mapped = toFinanceCompany(company, existing);
    if (index >= 0) nextCompanies[index] = mapped;
    else nextCompanies.push(mapped);
  }

  const sharedPartners = (workspace.partners || []).filter((partner) =>
    partner.source !== 'SITE_QUICK' && (partner.scope === 'GLOBAL' || partner.scope === undefined)
  );
  const partnerSourceIds = new Set(sharedPartners.map((partner) => partner.id));
  const nextPayees = store.payees.map((payee) =>
    workspace.partners !== undefined &&
    payee.sharedSourceId &&
    !partnerSourceIds.has(payee.sharedSourceId)
      ? { ...payee, isActive: false }
      : payee
  );

  for (const partner of sharedPartners) {
    const taxId = normalizeTaxId(partner.taxId);
    const name = normalizeName(partner.name);
    const index = nextPayees.findIndex((item) => {
      if (item.sharedSourceId === partner.id) return true;
      const itemTaxId = normalizeTaxId(item.taxId);
      const partnerBranch = (partner.branchName || partner.branchCode || '').trim();
      const itemBranch = (item.branch || '').trim();
      return taxId
        ? itemTaxId === taxId &&
            (!partnerBranch || !itemBranch || itemBranch === partnerBranch || itemBranch === partner.branchCode)
        : !itemTaxId && normalizeName(item.name) === name;
    });
    const existing = index >= 0 ? nextPayees[index] : undefined;
    const mapped = toFinancePayee(partner, existing);
    if (index >= 0) nextPayees[index] = mapped;
    else nextPayees.push(mapped);
  }

  if (
    JSON.stringify(store.companies) === JSON.stringify(nextCompanies) &&
    JSON.stringify(store.payees) === JSON.stringify(nextPayees)
  ) {
    notifyUnifiedMasterDataUpdated(workspace);
    return;
  }

  saveMasterDataStore({
    ...store,
    companies: nextCompanies,
    payees: nextPayees,
  });
  notifyUnifiedMasterDataUpdated(workspace);
}

export interface BillingHandoffSnapshot {
  id: string;
  status: 'pending' | 'linked';
  sourceType?: HandoffSourceType;
  sourceDocumentId: string;
  sourceDocumentNo: string;
  rrNo: string;
  verifiedAt: string;
  invoiceNo: string;
  billingPeriod?: string;
  billDate: string;
  dueDate: string;
  hasVat: boolean;
  whtRate: 0 | 1 | 3;
  vendorTotal: number;
  totalPreVat: number;
  vatAmount: number;
  whtAmount: number;
  totalNet: number;
  diffAmount: number;
  materialTrack: string;
  billingLeg: 'material' | 'freight';
  paymentMethod?: 'TRANSFER' | 'CHEQUE' | 'AVAL';
  instrumentNo?: string;
  project: {
    id: string;
    code: string;
    name: string;
    companyId?: string;
    budgetTotal: number;
    startKm: string;
    endKm: string;
    startDate: string;
    endDate: string;
    status: 'กำลังดำเนินงาน' | 'ปิดโครงการ';
  };
  company: {
    id: string;
    code: string;
    name: string;
    branchCode?: string;
    branch?: string;
    taxId: string;
    address: string;
    phone?: string;
    isActive: boolean;
  };
  supplier: {
    id?: string;
    name: string;
    taxId?: string;
    branchCode?: string;
    branch?: string;
    address?: string;
    entityType?: 'INDIVIDUAL' | 'ORDINARY_PARTNERSHIP' | 'JURISTIC';
    bankName?: string;
    bankBranch?: string;
    accountNo?: string;
    accountName?: string;
    pndForm?: 'ภ.ง.ด.3' | 'ภ.ง.ด.53' | '';
  };
  remarks: string;
  createdAt: string;
  linkedDisbursementId?: string;
}

export interface IpcHandoffSnapshot {
  id: string;
  status: 'pending' | 'linked';
  sourceType: 'ipc';
  sourceDocumentId: string;
  sourceDocumentNo: string;
  contractNo?: string;
  verifiedAt: string;
  ipcPeriod: string;
  billDate: string;
  dueDate: string;
  workExclVat?: number;
  workVat?: number;
  whtRate?: 1 | 3;
  totalNet: number;
  whtAmount: number;
  retentionWithheld: number;
  retentionClaimAmount: number;
  deductContractReserve: number;
  deductAdvance: number;
  deductOther: number;
  deductMaterialTotal: number;
  project: BillingHandoffSnapshot['project'];
  company: BillingHandoffSnapshot['company'];
  supplier: BillingHandoffSnapshot['supplier'];
  remarks: string;
  createdAt: string;
  linkedDisbursementId?: string;
}

export type ProcurementHandoffSnapshot = BillingHandoffSnapshot | IpcHandoffSnapshot;

type PublishBillingHandoffInput = Omit<
  BillingHandoffSnapshot,
  'id' | 'status' | 'createdAt' | 'linkedDisbursementId'
>;

type PublishIpcHandoffInput = Omit<
  IpcHandoffSnapshot,
  'id' | 'status' | 'createdAt' | 'linkedDisbursementId'
>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || isString(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isOptionalFiniteNumber(value: unknown): boolean {
  return value === undefined || isFiniteNumber(value);
}

function round2Handoff(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function isBillingHandoffSnapshot(value: unknown): value is BillingHandoffSnapshot {
  if (!isRecord(value) || !isRecord(value.project) || !isRecord(value.company) || !isRecord(value.supplier)) {
    return false;
  }
  return isString(value.id) &&
    (value.status === 'pending' || value.status === 'linked') &&
    (value.sourceType === undefined || value.sourceType === 'billing') &&
    isString(value.sourceDocumentId) &&
    isString(value.sourceDocumentNo) &&
    isString(value.rrNo) &&
    isString(value.verifiedAt) &&
    isString(value.invoiceNo) &&
    isOptionalString(value.billingPeriod) &&
    isString(value.billDate) &&
    isString(value.dueDate) &&
    typeof value.hasVat === 'boolean' &&
    (value.whtRate === 0 || value.whtRate === 1 || value.whtRate === 3) &&
    isFiniteNumber(value.vendorTotal) &&
    isFiniteNumber(value.totalPreVat) &&
    isFiniteNumber(value.vatAmount) &&
    isFiniteNumber(value.whtAmount) &&
    isFiniteNumber(value.totalNet) &&
    isFiniteNumber(value.diffAmount) &&
    (value.materialTrack === 'concrete' || value.materialTrack === 'general' || value.materialTrack === 'stone' || value.materialTrack === 'fuel') &&
    (value.billingLeg === 'material' || value.billingLeg === 'freight') &&
    (value.paymentMethod === undefined ||
      value.paymentMethod === 'TRANSFER' ||
      value.paymentMethod === 'CHEQUE' ||
      value.paymentMethod === 'AVAL') &&
    isOptionalString(value.instrumentNo) &&
    isString(value.project.id) &&
    isString(value.project.code) &&
    isString(value.project.name) &&
    isOptionalString(value.project.companyId) &&
    isFiniteNumber(value.project.budgetTotal) &&
    isString(value.project.startKm) &&
    isString(value.project.endKm) &&
    isString(value.project.startDate) &&
    isString(value.project.endDate) &&
    (value.project.status === 'กำลังดำเนินงาน' || value.project.status === 'ปิดโครงการ') &&
    isString(value.company.id) &&
    isString(value.company.code) &&
    isString(value.company.name) &&
    isOptionalString(value.company.branchCode) &&
    isOptionalString(value.company.branch) &&
    isString(value.company.taxId) &&
    isString(value.company.address) &&
    isOptionalString(value.company.phone) &&
    typeof value.company.isActive === 'boolean' &&
    isOptionalString(value.supplier.id) &&
    isString(value.supplier.name) &&
    isOptionalString(value.supplier.taxId) &&
    isOptionalString(value.supplier.branchCode) &&
    isOptionalString(value.supplier.branch) &&
    isOptionalString(value.supplier.address) &&
    (value.supplier.entityType === undefined ||
      value.supplier.entityType === 'INDIVIDUAL' ||
      value.supplier.entityType === 'ORDINARY_PARTNERSHIP' ||
      value.supplier.entityType === 'JURISTIC') &&
    isOptionalString(value.supplier.bankName) &&
    isOptionalString(value.supplier.bankBranch) &&
    isOptionalString(value.supplier.accountNo) &&
    isOptionalString(value.supplier.accountName) &&
    (value.supplier.pndForm === undefined ||
      value.supplier.pndForm === '' ||
      value.supplier.pndForm === 'ภ.ง.ด.3' ||
      value.supplier.pndForm === 'ภ.ง.ด.53') &&
    isString(value.remarks) &&
    isString(value.createdAt) &&
    isOptionalString(value.linkedDisbursementId);
}

function isIpcHandoffSnapshot(value: unknown): value is IpcHandoffSnapshot {
  if (!isRecord(value) || !isRecord(value.project) || !isRecord(value.company) || !isRecord(value.supplier)) {
    return false;
  }
  const project = value.project;
  const company = value.company;
  const supplier = value.supplier;
  return isString(value.id) &&
    (value.status === 'pending' || value.status === 'linked') &&
    value.sourceType === 'ipc' &&
    isString(value.sourceDocumentId) &&
    isString(value.sourceDocumentNo) &&
    isOptionalString(value.contractNo) &&
    isString(value.verifiedAt) &&
    isString(value.ipcPeriod) &&
    isString(value.billDate) &&
    isString(value.dueDate) &&
    isOptionalFiniteNumber(value.workExclVat) &&
    isOptionalFiniteNumber(value.workVat) &&
    (value.whtRate === undefined || value.whtRate === 1 || value.whtRate === 3) &&
    isFiniteNumber(value.totalNet) &&
    isFiniteNumber(value.whtAmount) &&
    isFiniteNumber(value.retentionWithheld) &&
    isFiniteNumber(value.retentionClaimAmount) &&
    isFiniteNumber(value.deductContractReserve) &&
    isFiniteNumber(value.deductAdvance) &&
    isFiniteNumber(value.deductOther) &&
    isFiniteNumber(value.deductMaterialTotal) &&
    isString(project.id) &&
    isString(project.code) &&
    isString(project.name) &&
    isOptionalString(project.companyId) &&
    isFiniteNumber(project.budgetTotal) &&
    isString(project.startKm) &&
    isString(project.endKm) &&
    isString(project.startDate) &&
    isString(project.endDate) &&
    (project.status === 'กำลังดำเนินงาน' || project.status === 'ปิดโครงการ') &&
    isString(company.id) &&
    isString(company.code) &&
    isString(company.name) &&
    isOptionalString(company.branchCode) &&
    isOptionalString(company.branch) &&
    isString(company.taxId) &&
    isString(company.address) &&
    isOptionalString(company.phone) &&
    typeof company.isActive === 'boolean' &&
    isOptionalString(supplier.id) &&
    isString(supplier.name) &&
    isOptionalString(supplier.taxId) &&
    isOptionalString(supplier.branchCode) &&
    isOptionalString(supplier.branch) &&
    isOptionalString(supplier.address) &&
    (supplier.entityType === undefined ||
      supplier.entityType === 'INDIVIDUAL' ||
      supplier.entityType === 'ORDINARY_PARTNERSHIP' ||
      supplier.entityType === 'JURISTIC') &&
    isOptionalString(supplier.bankName) &&
    isOptionalString(supplier.bankBranch) &&
    isOptionalString(supplier.accountNo) &&
    isOptionalString(supplier.accountName) &&
    (supplier.pndForm === undefined ||
      supplier.pndForm === '' ||
      supplier.pndForm === 'ภ.ง.ด.3' ||
      supplier.pndForm === 'ภ.ง.ด.53') &&
    isString(value.remarks) &&
    isString(value.createdAt) &&
    isOptionalString(value.linkedDisbursementId);
}

function isProcurementHandoffSnapshot(value: unknown): value is ProcurementHandoffSnapshot {
  return isBillingHandoffSnapshot(value) || isIpcHandoffSnapshot(value);
}

function readHandoffs(mode: ProcurementHandoffMode = 'live'): ProcurementHandoffSnapshot[] {
  const raw = window.localStorage.getItem(getStorageKey(mode));
  if (!raw) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('คิวส่งต่อจากจัดซื้อเสียหาย ไม่สามารถอ่านข้อมูลได้');
  }
  if (!Array.isArray(parsed) || !parsed.every(isProcurementHandoffSnapshot)) {
    throw new Error('รูปแบบคิวส่งต่อจากจัดซื้อไม่ถูกต้อง');
  }
  return parsed as ProcurementHandoffSnapshot[];
}

function writeHandoffs(
  handoffs: ProcurementHandoffSnapshot[],
  mode: ProcurementHandoffMode = 'live'
): void {
  try {
    window.localStorage.setItem(getStorageKey(mode), JSON.stringify(handoffs));
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ';
    throw new Error(`บันทึกคิวส่งต่อจากจัดซื้อไม่สำเร็จ: ${detail}`);
  }
  window.dispatchEvent(new Event(BILLING_HANDOFF_EVENT));
}

export function publishBillingHandoff(
  input: PublishBillingHandoffInput,
  mode: ProcurementHandoffMode = 'live'
): void {
  const current = readHandoffs(mode);
  const id = `billing:${input.sourceDocumentId}`;
  const existing = current.find((handoff) => handoff.id === id);
  if (existing?.status === 'linked') return;

  const next: BillingHandoffSnapshot = {
    ...input,
    sourceType: 'billing',
    id,
    status: 'pending',
    createdAt: existing?.createdAt || new Date().toISOString()
  };
  writeHandoffs(existing
    ? current.map((handoff) => handoff.id === id ? next : handoff)
    : [next, ...current], mode);
}

export function publishIpcHandoff(
  input: PublishIpcHandoffInput,
  mode: ProcurementHandoffMode = 'live'
): void {
  const current = readHandoffs(mode);
  const id = `ipc:${input.sourceDocumentId}`;
  const existing = current.find((handoff) => handoff.id === id);
  if (existing?.status === 'linked') return;

  const next: IpcHandoffSnapshot = {
    ...input,
    id,
    status: 'pending',
    createdAt: existing?.createdAt || new Date().toISOString()
  };
  writeHandoffs(existing
    ? current.map((handoff) => handoff.id === id ? next : handoff)
    : [next, ...current], mode);
}

export function getPendingProcurementHandoffs(
  mode: ProcurementHandoffMode = 'live'
): ProcurementHandoffSnapshot[] {
  return readHandoffs(mode).filter((handoff) => handoff.status === 'pending');
}

export function getAllProcurementHandoffs(
  mode: ProcurementHandoffMode = 'live'
): ProcurementHandoffSnapshot[] {
  return readHandoffs(mode);
}

export function markProcurementHandoffLinked(
  id: string,
  linkedDisbursementId: string,
  mode: ProcurementHandoffMode = 'live'
): void {
  const current = readHandoffs(mode);
  const existing = current.find((handoff) => handoff.id === id);
  if (!existing) throw new Error('ไม่พบรายการใบวางบิลในคิวส่งต่อ');
  if (existing.status === 'linked') {
    if (existing.linkedDisbursementId !== linkedDisbursementId) {
      throw new Error('ใบวางบิลนี้ถูกเชื่อมกับ DBM รายการอื่นแล้ว');
    }
    return;
  }
  writeHandoffs(current.map((handoff) => handoff.id === id
    ? { ...handoff, status: 'linked', linkedDisbursementId }
    : handoff), mode);
}

export function reopenProcurementHandoff(
  id: string,
  mode: ProcurementHandoffMode = 'live'
): void {
  const current = readHandoffs(mode);
  const existing = current.find((handoff) => handoff.id === id);
  if (!existing || existing.status === 'pending') return;
  writeHandoffs(
    current.map((handoff) =>
      handoff.id === id
        ? { ...handoff, status: 'pending', linkedDisbursementId: undefined }
        : handoff
    ),
    mode
  );
}

export function retractProcurementHandoff(
  id: string,
  mode: ProcurementHandoffMode = 'live'
): void {
  const current = readHandoffs(mode);
  const existing = current.find((handoff) => handoff.id === id);
  if (!existing || existing.status === 'linked') return;
  writeHandoffs(current.filter((handoff) => handoff.id !== id), mode);
}

export function clearProcurementHandoffs(mode: ProcurementHandoffMode): void {
  writeHandoffs([], mode);
}

export function createBillingHandoffSnapshot(
  doc: BillingAuditDoc,
  workspace: ProjectWorkspaceData
): PublishBillingHandoffInput | null {
  if (doc.status !== 'ตรวจครบแล้ว' || !doc.rrNo.trim()) return null;

  const project = workspace.projects.find((item) => item.id === doc.projectId);
  if (!project) throw new Error(`ไม่พบโครงการของใบวางบิล ${doc.docNo}`);
  const company = workspace.companies?.find((item) => item.id === project.companyId);
  if (!company) throw new Error(`ไม่พบข้อมูลบริษัทของโครงการ ${project.name}`);

  const partner = workspace.partners
    ? findPartnerByNameOrTaxId(workspace.partners, doc.supplier, doc.partnerSnapshot?.taxId)
    : undefined;
  const partnerSnapshot = doc.partnerSnapshot;
  const bank = partner?.bankAccounts?.find((account) => account.id === partnerSnapshot?.bankAccountId)
    || partner?.bankAccounts?.find((account) => account.isPrimary && account.isActive);
  const entityType = partnerSnapshot?.pndForm === 'ภ.ง.ด.3'
    ? 'INDIVIDUAL'
    : partnerSnapshot?.pndForm === 'ภ.ง.ด.53'
      ? 'JURISTIC'
      : partner?.taxEntityType;

  return {
    sourceType: 'billing',
    sourceDocumentId: doc.id,
    sourceDocumentNo: doc.docNo,
    rrNo: doc.rrNo.trim(),
    verifiedAt: doc.verifiedAt || new Date().toISOString(),
    invoiceNo: doc.invoiceNo,
    billingPeriod: doc.billingPeriod,
    billDate: doc.billDate,
    dueDate: doc.dueDate,
    hasVat: doc.hasVat,
    whtRate: doc.whtRate,
    vendorTotal: doc.vendorTotal,
    totalPreVat: doc.totalPreVat,
    vatAmount: doc.vatAmount,
    whtAmount: doc.whtAmount,
    totalNet: doc.totalNet,
    diffAmount: doc.diffAmount,
    materialTrack: doc.materialTrack,
    billingLeg: doc.billingLeg,
    paymentMethod: doc.paymentMethod,
    instrumentNo: doc.instrumentNo,
    project: {
      id: project.id,
      code: project.code,
      name: project.name,
      companyId: project.companyId,
      budgetTotal: project.budgetTotal,
      startKm: project.startKm,
      endKm: project.endKm,
      startDate: project.startDate,
      endDate: project.endDate,
      status: project.status
    },
    company: {
      id: company.id,
      code: company.code,
      name: company.name,
      branchCode: company.branchCode,
      branch: company.branchLabel,
      taxId: company.taxId,
      address: company.address,
      phone: company.phone,
      isActive: company.isActive
    },
    supplier: {
      id: partnerSnapshot?.partnerId || partner?.id,
      name: partnerSnapshot?.name || doc.supplier,
      taxId: partnerSnapshot?.taxId || partner?.taxId,
      branchCode: partnerSnapshot?.branchCode || partner?.branchCode,
      branch: partnerSnapshot?.branchName || partner?.branchName,
      address: partnerSnapshot?.address || partner?.address,
      entityType,
      bankName: partnerSnapshot?.bankName || bank?.bankName,
      bankBranch: partnerSnapshot?.bankBranch || bank?.bankBranch,
      accountNo: partnerSnapshot?.accountNo || bank?.accountNo,
      accountName: partnerSnapshot?.accountName || bank?.accountName,
      pndForm: partnerSnapshot?.pndForm
    },
    remarks: [
      `ส่งต่อจากใบวางบิล ${doc.docNo}`,
      `RR ${doc.rrNo.trim()}`,
      doc.diffAmount !== 0 ? `ส่วนต่าง ${doc.diffAmount.toLocaleString('th-TH')} บาท` : '',
      doc.paymentMethod === 'AVAL' && doc.instrumentNo ? `ตั๋วอาวัล ${doc.instrumentNo}` : '',
      doc.notes?.trim() || ''
    ].filter(Boolean).join(' | ')
  };
}

export function createIpcHandoffSnapshot(
  doc: IpcPaymentDoc,
  workspace: ProjectWorkspaceData
): PublishIpcHandoffInput | null {
  if (doc.status !== 'APPROVED' || !doc.isPrintVerified) return null;

  const project = workspace.projects.find((item) => item.id === doc.projectId);
  if (!project) throw new Error(`ไม่พบโครงการของใบเบิกงวด ${doc.docNo}`);
  const company = workspace.companies?.find((item) => item.id === project.companyId);
  if (!company) throw new Error(`ไม่พบข้อมูลบริษัทของโครงการ ${project.name}`);

  const partner = workspace.partners
    ? findPartnerByNameOrTaxId(workspace.partners, doc.payeeName, doc.payeeTaxId)
    : undefined;
  const payeeSnapshot = doc.partnerSnapshot;
  const bank = partner?.bankAccounts?.find((account) => account.id === payeeSnapshot?.bankAccountId)
    || partner?.bankAccounts?.find((account) => account.isPrimary && account.isActive);

  return {
    sourceType: 'ipc',
    sourceDocumentId: doc.id,
    sourceDocumentNo: doc.docNo,
    contractNo: doc.contractNo,
    verifiedAt: doc.verifiedPrintAt || new Date().toISOString(),
    ipcPeriod: doc.ipcPeriod,
    billDate: doc.ipcDate,
    dueDate: doc.scheduledPayDate || doc.dueDate,
    workExclVat: doc.workExclVat,
    workVat: doc.workVat,
    whtRate: doc.whtRate,
    totalNet: doc.netPayable,
    whtAmount: doc.whtAmount,
    retentionWithheld: doc.retentionWithheld,
    retentionClaimAmount: doc.retentionClaimAmount,
    deductContractReserve: doc.deductContractReserve,
    deductAdvance: doc.deductAdvance,
    deductOther: doc.deductOther,
    deductMaterialTotal: doc.deductMaterialTotal,
    project: {
      id: project.id,
      code: project.code,
      name: project.name,
      companyId: project.companyId,
      budgetTotal: project.budgetTotal,
      startKm: project.startKm,
      endKm: project.endKm,
      startDate: project.startDate,
      endDate: project.endDate,
      status: project.status
    },
    company: {
      id: company.id,
      code: company.code,
      name: company.name,
      branchCode: company.branchCode,
      branch: company.branchLabel,
      taxId: company.taxId,
      address: company.address,
      phone: company.phone,
      isActive: company.isActive
    },
    supplier: {
      id: payeeSnapshot?.partnerId || partner?.id,
      name: payeeSnapshot?.name || doc.payeeName,
      taxId: payeeSnapshot?.taxId || doc.payeeTaxId || partner?.taxId,
      branchCode: payeeSnapshot?.branchCode || partner?.branchCode,
      branch: payeeSnapshot?.branchName || partner?.branchName,
      address: payeeSnapshot?.address || doc.payeeAddress || partner?.address,
      entityType: partner?.taxEntityType,
      bankName: payeeSnapshot?.bankName || bank?.bankName,
      bankBranch: payeeSnapshot?.bankBranch || bank?.bankBranch,
      accountNo: payeeSnapshot?.accountNo || bank?.accountNo,
      accountName: payeeSnapshot?.accountName || bank?.accountName,
      pndForm: payeeSnapshot?.pndForm
    },
    remarks: [
      `ส่งต่อจากใบเบิกงวด ${doc.docNo}`,
      `สัญญา ${doc.contractNo} · ${doc.ipcPeriod}`,
      `ค่างานก่อน VAT ${doc.workExclVat.toLocaleString('th-TH')} บาท · VAT ${doc.workVat.toLocaleString('th-TH')} บาท`,
      `หักประกันผลงาน ${doc.retentionWithheld.toLocaleString('th-TH')} บาท · เบิกคืนประกัน ${doc.retentionClaimAmount.toLocaleString('th-TH')} บาท`,
      `หักตามสัญญา/เบิกล่วงหน้า/อื่น ๆ ${(
        doc.deductContractReserve + doc.deductAdvance + doc.deductOther
      ).toLocaleString('th-TH')} บาท · หักวัสดุ ${doc.deductMaterialTotal.toLocaleString('th-TH')} บาท`,
      `หัก ณ ที่จ่าย ${doc.whtAmount.toLocaleString('th-TH')} บาท (${doc.whtRate}%)`,
      `ยอดสุทธิอ้างอิง ${doc.netPayable.toLocaleString('th-TH')} บาท`,
      doc.notes.trim()
    ].filter(Boolean).join(' | ')
  };
}

export function getBillingHandoffDbmPrefill(handoff: BillingHandoffSnapshot): Partial<Disbursement> {
  const entityType = handoff.supplier.entityType === 'INDIVIDUAL' ||
    handoff.supplier.entityType === 'ORDINARY_PARTNERSHIP'
    ? 'individual'
    : handoff.supplier.entityType === 'JURISTIC'
      ? 'juristic'
      : undefined;
  const expenseType = handoff.billingLeg === 'freight'
    ? 'ค่าขนส่ง / บรรทุก'
    : handoff.materialTrack === 'fuel'
      ? 'เชื้อเพลิง / น้ำมัน'
      : handoff.materialTrack === 'concrete' || handoff.materialTrack === 'stone'
        ? 'วัสดุก่อสร้างหลัก'
        : 'วัสดุก่อสร้างทั่วไป';
  const items: Disbursement['items'] = [
    {
      description: handoff.billingLeg === 'freight'
        ? 'ค่าขนส่ง / บรรทุก'
        : handoff.materialTrack === 'fuel'
          ? 'ซื้อน้ำมันและเชื้อเพลิง'
          : handoff.materialTrack === 'concrete'
            ? 'คอนกรีต'
            : handoff.materialTrack === 'stone'
              ? 'หิน'
              : 'วัสดุก่อสร้างทั่วไป',
      quantity: 1,
      unitPrice: handoff.totalPreVat,
      amount: handoff.totalPreVat,
      vatRate: 0,
      withholdingTaxRate: 0
    }
  ];
  if (handoff.vatAmount > 0) {
    items.push({
      description: 'ภาษีมูลค่าเพิ่ม VAT 7%',
      quantity: 1,
      unitPrice: handoff.vatAmount,
      amount: handoff.vatAmount
    });
  }
  if (handoff.whtAmount > 0) {
    items.push({
      description: `หัก ภาษีหัก ณ ที่จ่าย (${handoff.whtRate}%)`,
      quantity: 1,
      unitPrice: -handoff.whtAmount,
      amount: -handoff.whtAmount
    });
  }

  return {
    company: handoff.company.code,
    project: handoff.project.name,
    entryDate: handoff.billDate,
    dueDate: handoff.dueDate,
    expenseType,
    boqType: expenseType,
    payeeName: handoff.supplier.name,
    payeeBankAccount: handoff.supplier.accountNo || '',
    payeeBankName: handoff.supplier.bankName,
    payeeBankBranch: handoff.supplier.bankBranch,
    payeeTaxId: handoff.supplier.taxId,
    payeeAddress: handoff.supplier.address,
    payeeBranch: handoff.supplier.branch || handoff.supplier.branchCode,
    payeeEntityType: entityType,
    paymentMethod: handoff.paymentMethod === 'CHEQUE'
      ? 'เช็ค'
      : handoff.paymentMethod === 'TRANSFER'
        ? 'โอน'
        : handoff.paymentMethod === 'AVAL'
          ? 'อื่นๆ'
          : '',
    remarks: handoff.remarks,
    items,
    subTotalAmount: handoff.totalPreVat,
    vatTotalAmount: handoff.vatAmount,
    taxDeductionTotalAmount: handoff.whtAmount,
    totalAmount: handoff.totalNet,
    transferAmount: handoff.totalNet,
    refDocNo: handoff.invoiceNo || handoff.sourceDocumentNo,
    taxInvoiceType: handoff.hasVat ? 'full_tax_invoice' : 'none',
    taxInvoiceNo: handoff.invoiceNo,
    taxInvoiceDate: handoff.billDate,
    whtFormType: handoff.whtAmount > 0
      ? (handoff.supplier.pndForm === 'ภ.ง.ด.3' ? 'pnd3' : 'pnd53')
      : 'none',
    whtRate: handoff.whtRate / 100,
    chequeNo: handoff.paymentMethod === 'CHEQUE' ? handoff.instrumentNo : undefined,
    procurementBillingSourceId: handoff.sourceDocumentId
  };
}

export function getIpcHandoffDbmPrefill(handoff: IpcHandoffSnapshot): Partial<Disbursement> {
  const entityType =
    handoff.supplier.entityType === 'JURISTIC'
      ? 'juristic'
      : handoff.supplier.entityType === 'INDIVIDUAL' ||
          handoff.supplier.entityType === 'ORDINARY_PARTNERSHIP'
        ? 'individual'
        : handoff.supplier.pndForm === 'ภ.ง.ด.3'
          ? 'individual'
          : undefined;

  const contractDeductTotal = round2Handoff(
    (handoff.deductContractReserve || 0) +
      (handoff.deductAdvance || 0) +
      (handoff.deductOther || 0)
  );
  const materialDeductTotal = round2Handoff(handoff.deductMaterialTotal || 0);
  const retentionWithheld = round2Handoff(handoff.retentionWithheld || 0);
  const retentionClaim = round2Handoff(handoff.retentionClaimAmount || 0);
  const whtAmount = round2Handoff(handoff.whtAmount || 0);
  const netTotal = round2Handoff(handoff.totalNet || 0);

  const hasExactWorkSplit =
    typeof handoff.workExclVat === 'number' && typeof handoff.workVat === 'number';
  const workExclVat = hasExactWorkSplit
    ? round2Handoff(handoff.workExclVat || 0)
    : Math.max(
        0,
        round2Handoff(
          netTotal +
            whtAmount +
            retentionWithheld +
            contractDeductTotal +
            materialDeductTotal -
            retentionClaim
        )
      );
  const workVat = hasExactWorkSplit ? round2Handoff(handoff.workVat || 0) : 0;

  const whtPct = handoff.whtRate ?? (whtAmount > 0 ? 3 : 0);
  const items: Disbursement['items'] = [];

  if (workExclVat > 0) {
    items.push({
      description: `ค่างานผู้รับเหมา (${handoff.contractNo ? `${handoff.contractNo} · ` : ''}${handoff.ipcPeriod})`,
      quantity: 1,
      unitPrice: workExclVat,
      amount: workExclVat,
      vatRate: 0,
      withholdingTaxRate: 0,
    });
  }
  if (workVat > 0) {
    items.push({
      description: 'ภาษีมูลค่าเพิ่ม VAT 7%',
      quantity: 1,
      unitPrice: workVat,
      amount: workVat,
    });
  }
  if (retentionClaim > 0) {
    // Use wording that does not match NewDisbursementModal's negative retention regex
    items.push({
      description: 'เบิกคืนเงินประกันสะสมงวดก่อน',
      quantity: 1,
      unitPrice: retentionClaim,
      amount: retentionClaim,
    });
  }
  if (retentionWithheld > 0) {
    items.push({
      description: 'หัก เงินประกันผลงาน',
      quantity: 1,
      unitPrice: -retentionWithheld,
      amount: -retentionWithheld,
    });
  }
  if (contractDeductTotal > 0) {
    items.push({
      description: 'หัก รายการตามสัญญาและเบิกล่วงหน้า',
      quantity: 1,
      unitPrice: -contractDeductTotal,
      amount: -contractDeductTotal,
    });
  }
  if (materialDeductTotal > 0) {
    items.push({
      description: 'หัก ค่าวัสดุและค่าใช้จ่ายหน้างาน (DED)',
      quantity: 1,
      unitPrice: -materialDeductTotal,
      amount: -materialDeductTotal,
    });
  }
  if (whtAmount > 0) {
    items.push({
      description: `หัก ภาษีหัก ณ ที่จ่าย (${whtPct}%)`,
      quantity: 1,
      unitPrice: -whtAmount,
      amount: -whtAmount,
    });
  }

  // Guard against excessDeduction clamping (rawBalance < 0 => netPayable = 0)
  const itemSum = round2Handoff(items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0));
  const finalItems: Disbursement['items'] =
    items.length === 0 || Math.abs(itemSum - netTotal) > 0.05
      ? [
          {
            description: `ค่างานผู้รับเหมาสุทธิ (${handoff.contractNo ? `${handoff.contractNo} · ` : ''}${handoff.ipcPeriod})`,
            quantity: 1,
            unitPrice: netTotal,
            amount: netTotal,
            vatRate: 0,
            withholdingTaxRate: 0,
          },
        ]
      : items;

  const isExactBreakdownUsed = finalItems === items;
  const subTotalAmount = isExactBreakdownUsed
    ? round2Handoff(workExclVat + retentionClaim - contractDeductTotal - materialDeductTotal)
    : netTotal;
  const vatTotalAmount = isExactBreakdownUsed ? workVat : 0;
  const taxDeductionTotalAmount = isExactBreakdownUsed ? whtAmount : 0;
  const retentionTotalAmount = isExactBreakdownUsed ? retentionWithheld : 0;
  const effectiveWhtForm: Disbursement['whtFormType'] =
    taxDeductionTotalAmount > 0
      ? handoff.supplier.pndForm === 'ภ.ง.ด.3' || entityType === 'individual'
        ? 'pnd3'
        : 'pnd53'
      : 'none';

  return {
    company: handoff.company.code,
    project: handoff.project.name,
    entryDate: handoff.billDate,
    dueDate: handoff.dueDate,
    expenseType: 'ค่าผลงานผู้รับเหมา',
    boqType: 'งานผู้รับเหมาช่วง',
    payeeName: handoff.supplier.name,
    payeeBankAccount: handoff.supplier.accountNo || '',
    payeeBankName: handoff.supplier.bankName,
    payeeBankBranch: handoff.supplier.bankBranch,
    payeeTaxId: handoff.supplier.taxId,
    payeeAddress: handoff.supplier.address,
    payeeBranch: handoff.supplier.branch || handoff.supplier.branchCode,
    payeeEntityType: entityType,
    paymentMethod: '',
    remarks: handoff.remarks,
    items: finalItems,
    subTotalAmount,
    vatTotalAmount,
    taxDeductionTotalAmount,
    retentionTotalAmount,
    totalAmount: netTotal,
    transferAmount: netTotal,
    taxInvoiceType: vatTotalAmount > 0 ? 'full_tax_invoice' : 'none',
    whtFormType: effectiveWhtForm,
    whtRate: taxDeductionTotalAmount > 0 ? whtPct / 100 : 0,
    refDocNo: handoff.sourceDocumentNo,
    procurementIpcSourceId: handoff.sourceDocumentId,
  };
}

export function mergeBillingHandoffMasterData(
  handoff: ProcurementHandoffSnapshot,
  store: {
    companies: MasterCompany[];
    projects: MasterProject[];
    payees: MasterPayee[];
  }
): {
  companies: MasterCompany[];
  projects: MasterProject[];
  payees: MasterPayee[];
  companyCode: string;
} {
  const companyCode = handoff.company.code.trim().toUpperCase();
  const handoffTaxId = handoff.company.taxId.replace(/\D/g, '');
  const companyBranch = (handoff.company.branch || handoff.company.branchCode || '').trim();
  const matchingCompany = store.companies.find((company) =>
    handoff.company.id && company.sharedSourceId === handoff.company.id
  ) || store.companies.find((company) =>
    company.code.toUpperCase() === companyCode
  ) || store.companies.find((company) =>
    handoffTaxId &&
    company.taxId.replace(/\D/g, '') === handoffTaxId &&
    (!companyBranch || !company.branch || company.branch.trim() === companyBranch)
  );
  if (matchingCompany && matchingCompany.taxId && handoff.company.taxId &&
      matchingCompany.taxId.replace(/\D/g, '') !== handoff.company.taxId.replace(/\D/g, '')) {
    throw new Error(`รหัสบริษัท ${companyCode} มีเลขผู้เสียภาษีไม่ตรงกันในข้อมูลการเงิน`);
  }

  const company = matchingCompany
    ? {
        ...matchingCompany,
        name: handoff.company.name,
        address: handoff.company.address || matchingCompany.address,
        branch: handoff.company.branch || matchingCompany.branch,
        taxId: handoff.company.taxId || matchingCompany.taxId,
        phone: handoff.company.phone || matchingCompany.phone,
        isActive: true
      }
    : {
        id: `procurement-company-${handoff.company.id}`,
        code: companyCode,
        name: handoff.company.name,
        branch: handoff.company.branch,
        address: handoff.company.address,
        taxId: handoff.company.taxId,
        phone: handoff.company.phone || '',
        vatRegistered: true,
        isPrimary: store.companies.length === 0,
        isActive: true
      };

  const matchingProject = store.projects.find((project) =>
    project.companyCode.toUpperCase() === company.code.toUpperCase() &&
    project.code.toUpperCase() === handoff.project.code.toUpperCase()
  );
  if (matchingProject && matchingProject.name.trim() !== handoff.project.name.trim()) {
    throw new Error(`รหัสโครงการ ${handoff.project.code} มีชื่อไม่ตรงกันในข้อมูลการเงิน`);
  }
  const project = matchingProject
    ? {
        ...matchingProject,
        name: handoff.project.name,
        contractValue: handoff.project.budgetTotal,
        startKm: handoff.project.startKm,
        endKm: handoff.project.endKm,
        startDate: handoff.project.startDate,
        endDate: handoff.project.endDate,
        status: handoff.project.status === 'ปิดโครงการ' ? 'completed' as const : 'active' as const
      }
    : {
        id: `procurement-project-${handoff.project.id}`,
        code: handoff.project.code,
        name: handoff.project.name,
        companyCode: company.code,
        contractValue: handoff.project.budgetTotal,
        startKm: handoff.project.startKm,
        endKm: handoff.project.endKm,
        startDate: handoff.project.startDate,
        endDate: handoff.project.endDate,
        status: handoff.project.status === 'ปิดโครงการ' ? 'completed' as const : 'active' as const
      };

  const supplierTaxId = handoff.supplier.taxId?.replace(/\D/g, '');
  const supplierBranch = (handoff.supplier.branch || handoff.supplier.branchCode || '').trim();
  const matchingPayee = store.payees.find((payee) =>
    handoff.supplier.id && payee.sharedSourceId === handoff.supplier.id
  ) || store.payees.find((payee) =>
    supplierTaxId &&
    payee.taxId?.replace(/\D/g, '') === supplierTaxId &&
    (!supplierBranch || !payee.branch || payee.branch.trim() === supplierBranch)
  ) || store.payees.find((payee) =>
    payee.name.trim().toLocaleLowerCase() === handoff.supplier.name.trim().toLocaleLowerCase()
  );
  const payee = {
    ...(matchingPayee || {}),
    id: matchingPayee?.id || `procurement-partner-${handoff.supplier.id || supplierTaxId || handoff.sourceDocumentId}`,
    name: handoff.supplier.name,
    taxId: handoff.supplier.taxId || matchingPayee?.taxId,
    address: handoff.supplier.address || matchingPayee?.address,
    branch: handoff.supplier.branch || handoff.supplier.branchCode || matchingPayee?.branch,
    entityType: handoff.supplier.entityType === 'JURISTIC'
      ? 'juristic' as const
      : handoff.supplier.entityType
        ? 'individual' as const
        : matchingPayee?.entityType,
    bankName: handoff.supplier.bankName || matchingPayee?.bankName,
    bankBranch: handoff.supplier.bankBranch || matchingPayee?.bankBranch,
    bankAccount: handoff.supplier.accountNo || matchingPayee?.bankAccount,
    accountHolderName: handoff.supplier.accountName || matchingPayee?.accountHolderName,
    isActive: true
  };

  return {
    companies: matchingCompany
      ? store.companies.map((item) => item.id === company.id ? company : item)
      : [...store.companies, company],
    projects: matchingProject
      ? store.projects.map((item) => item.id === project.id ? project : item)
      : [...store.projects, project],
    payees: matchingPayee
      ? store.payees.map((item) => item.id === payee.id ? payee : item)
      : [...store.payees, payee],
    companyCode: company.code
  };
}

export interface FuelHandoffInput {
  sourceType: 'fuel_receipt' | 'fuel_disbursement';
  sourceDocumentId: string;
  sourceDocumentNo: string;
  billDate: string;
  dueDate: string;
  project: {
    id: string;
    code: string;
    name: string;
    companyCode: string;
    companyName: string;
  };
  company: {
    id: string;
    code: string;
    name: string;
    taxId: string;
    address: string;
    phone?: string;
    isActive: boolean;
  };
  supplier: {
    id?: string;
    name: string;
    taxId?: string;
    branch?: string;
    address?: string;
    phone?: string;
    bankName?: string;
    bankBranch?: string;
    accountNo?: string;
    accountName?: string;
  };
  totalPreVat: number;
  vatAmount: number;
  whtAmount: number;
  totalNet: number;
  remarks: string;
}

export function publishFuelHandoff(
  input: FuelHandoffInput,
  mode: ProcurementHandoffMode = 'live'
): void {
  const current = readHandoffs(mode);
  const id = `fuel:${input.sourceType}:${input.sourceDocumentId}`;
  const existing = current.find((handoff) => handoff.id === id);
  if (existing?.status === 'linked') return;

  const next: BillingHandoffSnapshot = {
    ...input,
    id,
    status: 'pending',
    sourceType: input.sourceType,
    sourceDocumentId: input.sourceDocumentId,
    sourceDocumentNo: input.sourceDocumentNo,
    rrNo: input.sourceDocumentNo,
    verifiedAt: new Date().toISOString(),
    invoiceNo: input.sourceDocumentNo,
    billDate: input.billDate,
    dueDate: input.dueDate,
    hasVat: input.vatAmount > 0,
    whtRate: 0,
    vendorTotal: input.totalNet,
    totalPreVat: input.totalPreVat,
    vatAmount: input.vatAmount,
    whtAmount: input.whtAmount,
    totalNet: input.totalNet,
    diffAmount: 0,
    materialTrack: 'fuel',
    billingLeg: 'material',
    paymentMethod: undefined,
    instrumentNo: undefined,
    project: {
      id: input.project.id,
      code: input.project.code,
      name: input.project.name,
      companyId: undefined,
      budgetTotal: 0,
      startKm: '',
      endKm: '',
      startDate: '',
      endDate: '',
      status: 'กำลังดำเนินงาน',
    },
    company: {
      id: input.company.id,
      code: input.company.code,
      name: input.company.name,
      branchCode: undefined,
      branch: undefined,
      taxId: input.company.taxId,
      address: input.company.address,
      phone: input.company.phone,
      isActive: input.company.isActive,
    },
    supplier: {
      id: input.supplier.id,
      name: input.supplier.name,
      taxId: input.supplier.taxId,
      branchCode: undefined,
      branch: input.supplier.branch,
      address: input.supplier.address,
      entityType: undefined,
      bankName: input.supplier.bankName,
      bankBranch: input.supplier.bankBranch,
      accountNo: input.supplier.accountNo,
      accountName: input.supplier.accountName,
      pndForm: undefined,
    },
    remarks: input.remarks,
    createdAt: new Date().toISOString(),
  };

  writeHandoffs(
    existing
      ? current.map((h) => (h.id === id ? next : h))
      : [next, ...current],
    mode
  );
}

export function getPendingFuelHandoffsUnified(
  mode: ProcurementHandoffMode = 'live'
): BillingHandoffSnapshot[] {
  return readHandoffs(mode).filter(
    (h): h is BillingHandoffSnapshot =>
      h.status === 'pending' && (h.sourceType === 'fuel_receipt' || h.sourceType === 'fuel_disbursement')
  ) as BillingHandoffSnapshot[];
}

