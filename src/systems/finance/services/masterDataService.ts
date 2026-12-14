import { useState, useEffect } from 'react';
import {
  CompanyThemeColor,
  MasterCompany,
  MasterProject,
  MasterBankAccount,
  MasterPayee,
  MasterExpenseCategory,
  MasterDataStore
} from '../types';
import { btcFlowWorkspace, flowCache, isDemoModeSession, isWorkspaceReady } from './btcFlowWorkspaceService';
import {
  getCentralMasterDataStore,
  syncFinanceMasterDataToCentral,
  type CentralMasterDataStore,
  type UnifiedMerchantMaster,
  type UnifiedProjectMaster,
} from '../../../integrations/sharedMasterData';

export const LOCAL_BTC_LOGO_PATH = `${import.meta.env.BASE_URL}assets/aistudio/Screenshot_2025-03-08_083415_6a54c26a.png`;
export const EXTERNAL_BTC_LOGO_URL = 'https://img2.pic.in.th/pic/Screenshot-2025-03-03-132721e6cc77cbcea28f01.png';

export interface CompanyThemePreset {
  key: CompanyThemeColor;
  label: string;
  accentHex: string;
  topBarBgClass: string;
  borderAccentClass: string;
  badgeClass: string;
  softBgClass: string;
  softBorderClass: string;
  titleTextClass: string;
}

export const COMPANY_THEME_PRESETS: Record<CompanyThemeColor, CompanyThemePreset> = {
  blue: {
    key: 'blue',
    label: 'น้ำเงินองค์กร (Corporate Blue)',
    accentHex: '#005aa9',
    topBarBgClass: 'bg-[#005aa9]',
    borderAccentClass: 'border-t-4 border-t-[#005aa9]',
    badgeClass: 'bg-blue-50 text-[#005aa9] border border-blue-200',
    softBgClass: 'bg-blue-50/40',
    softBorderClass: 'border-blue-300',
    titleTextClass: 'text-[#005aa9]'
  },
  emerald: {
    key: 'emerald',
    label: 'เขียวมรกต (Emerald JV)',
    accentHex: '#047857',
    topBarBgClass: 'bg-emerald-700',
    borderAccentClass: 'border-t-4 border-t-emerald-700',
    badgeClass: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
    softBgClass: 'bg-emerald-50/40',
    softBorderClass: 'border-emerald-300',
    titleTextClass: 'text-emerald-800'
  },
  amber: {
    key: 'amber',
    label: 'ทองอำพัน (Amber Gold)',
    accentHex: '#b45309',
    topBarBgClass: 'bg-amber-700',
    borderAccentClass: 'border-t-4 border-t-amber-700',
    badgeClass: 'bg-amber-50 text-amber-900 border border-amber-300',
    softBgClass: 'bg-amber-50/40',
    softBorderClass: 'border-amber-300',
    titleTextClass: 'text-amber-900'
  },
  indigo: {
    key: 'indigo',
    label: 'ครามเข้ม (Royal Indigo)',
    accentHex: '#4338ca',
    topBarBgClass: 'bg-indigo-700',
    borderAccentClass: 'border-t-4 border-t-indigo-700',
    badgeClass: 'bg-indigo-50 text-indigo-800 border border-indigo-200',
    softBgClass: 'bg-indigo-50/40',
    softBorderClass: 'border-indigo-300',
    titleTextClass: 'text-indigo-800'
  },
  rose: {
    key: 'rose',
    label: 'แดงทับทิม (Crimson Rose)',
    accentHex: '#be123c',
    topBarBgClass: 'bg-rose-700',
    borderAccentClass: 'border-t-4 border-t-rose-700',
    badgeClass: 'bg-rose-50 text-rose-800 border border-rose-200',
    softBgClass: 'bg-rose-50/40',
    softBorderClass: 'border-rose-300',
    titleTextClass: 'text-rose-800'
  },
  slate: {
    key: 'slate',
    label: 'เทาเข้มทางการ (Executive Slate)',
    accentHex: '#334155',
    topBarBgClass: 'bg-slate-700',
    borderAccentClass: 'border-t-4 border-t-slate-700',
    badgeClass: 'bg-slate-100 text-slate-800 border border-slate-300',
    softBgClass: 'bg-slate-50/60',
    softBorderClass: 'border-slate-300',
    titleTextClass: 'text-slate-800'
  }
};

const FALLBACK_THEME_ORDER: CompanyThemeColor[] = ['emerald', 'amber', 'indigo', 'rose', 'slate', 'blue'];

export function getCompanyThemePreset(
  themeColor?: CompanyThemeColor | string,
  companyCode?: string
): CompanyThemePreset {
  if (themeColor && themeColor in COMPANY_THEME_PRESETS) {
    return COMPANY_THEME_PRESETS[themeColor as CompanyThemeColor];
  }
  const upper = (companyCode || '').trim().toUpperCase();
  if (!upper || upper === 'BTC') {
    return COMPANY_THEME_PRESETS.blue;
  }
  if (upper === 'BTCP') {
    return COMPANY_THEME_PRESETS.emerald;
  }
  if (upper === 'BTC-PC') {
    return COMPANY_THEME_PRESETS.amber;
  }
  if (upper === 'TBTC') {
    return COMPANY_THEME_PRESETS.indigo;
  }
  let hash = 0;
  for (let i = 0; i < upper.length; i++) {
    hash = (hash * 31 + upper.charCodeAt(i)) >>> 0;
  }
  return COMPANY_THEME_PRESETS[FALLBACK_THEME_ORDER[hash % FALLBACK_THEME_ORDER.length]];
}

export function isValidThaiTaxId(taxId?: string): boolean {
  const digits = (taxId || '').replace(/[\s-]/g, '');
  if (!/^\d{13}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(digits[i]) * (13 - i);
  }
  const checkDigit = (11 - (sum % 11)) % 10;
  return checkDigit === Number(digits[12]);
}

export const UNCONFIGURED_COMPANY_PLACEHOLDER: MasterCompany = {
  id: 'company-unconfigured',
  code: '-',
  name: 'ยังไม่ได้ตั้งค่าข้อมูลบริษัทในฐานข้อมูล',
  branch: '-',
  address: '-',
  taxId: '-',
  phone: '-',
  themeColor: 'blue',
  isPrimary: true,
  isActive: true
};

const MASTER_DATA_STORAGE_KEY = 'btc_master_data_v1';
const MASTER_DATA_EVENT = 'btc_master_data_updated';

const EMPTY_STORE: MasterDataStore = {
  companies: [],
  projects: [],
  bankAccounts: [],
  payees: [],
  expenseCategories: []
};

function sanitizeMasterCompanies(list: MasterCompany[] | undefined): MasterCompany[] {
  if (!Array.isArray(list) || list.length === 0) {
    return [];
  }
  const normalized = list.map(c => ({
    ...c,
    code: (c.code || '').trim() || 'CO',
    name: (c.name || '').trim() || c.code || 'ไม่ระบุชื่อบริษัท',
    address: (c.address || '').trim(),
    taxId: (c.taxId || '').trim(),
    phone: (c.phone || '').trim(),
    email: c.email?.trim() || undefined,
    logoUrl: c.logoUrl?.trim() || undefined,
    themeColor: c.themeColor && c.themeColor in COMPANY_THEME_PRESETS ? c.themeColor : undefined,
    vatRegistered: c.vatRegistered !== false,
    branch: c.branch?.trim() || 'สำนักงานใหญ่',
    isActive: c.isActive !== false
  }));

  if (!normalized.some(c => c.isPrimary)) {
    normalized[0] = { ...normalized[0], isPrimary: true };
  }
  return normalized;
}

function sanitizeMasterProjects(list: MasterProject[] | undefined): MasterProject[] {
  if (!Array.isArray(list)) return [];
  return list.map(p => ({
    ...p,
    code: (p.code || '').trim(),
    name: (p.name || '').trim(),
    companyCode: (p.companyCode || '').trim(),
    location: p.location?.trim() || undefined,
    contractValue:
      typeof p.contractValue === 'number' && !Number.isNaN(p.contractValue) && p.contractValue > 0
        ? p.contractValue
        : undefined,
    startKm: p.startKm?.trim() || undefined,
    endKm: p.endKm?.trim() || undefined,
    startDate: p.startDate?.trim() || undefined,
    endDate: p.endDate?.trim() || undefined,
    status: p.status || 'active'
  }));
}

function sanitizeMasterBankAccounts(list: MasterBankAccount[] | undefined): MasterBankAccount[] {
  if (!Array.isArray(list)) return [];
  return list.map(b => ({
    ...b,
    accountName: (b.accountName || '').replace(/\s+/g, ' ').trim(),
    bankName: (b.bankName || '').trim(),
    accountNumber: (b.accountNumber || '').trim(),
    branch: b.branch?.trim() || undefined,
    accountType: b.accountType || 'ออมทรัพย์',
    companyCode: (b.companyCode || '').trim().toUpperCase() || 'BTC',
    isActive: b.isActive !== false,
    snapshotBalance:
      typeof b.snapshotBalance === 'number' && !Number.isNaN(b.snapshotBalance)
        ? b.snapshotBalance
        : undefined,
    snapshotAsOf: b.snapshotAsOf?.trim() || undefined
  }));
}

function sanitizeMasterExpenseCategories(list: MasterExpenseCategory[] | undefined): MasterExpenseCategory[] {
  if (!Array.isArray(list)) return [];
  return list.map(e => ({
    ...e,
    code: (e.code || '').trim(),
    name: (e.name || '').replace(/\s+/g, ' ').trim(),
    parentCategory: (e.parentCategory || '').trim() || 'ทั่วไป',
    kind: e.kind === 'boq' || e.kind === 'internal' ? e.kind : 'expense',
    defaultWhtRate: typeof e.defaultWhtRate === 'number' && !Number.isNaN(e.defaultWhtRate) ? e.defaultWhtRate : undefined,
    defaultVatRate: typeof e.defaultVatRate === 'number' && !Number.isNaN(e.defaultVatRate) ? e.defaultVatRate : undefined,
    aliases: Array.isArray(e.aliases) ? e.aliases.map(a => String(a).trim()).filter(Boolean) : undefined,
    notes: e.notes?.trim() || undefined,
    needsReview: e.needsReview === true ? true : undefined,
    isActive: e.isActive !== false
  }));
}

let masterDataMemoryCache: MasterDataStore | null = null;
const MASTER_DATA_COLLECTION_KEY = 'master_data';

function toFinanceProject(project: UnifiedProjectMaster): MasterProject {
  return {
    id: project.id,
    code: project.code,
    name: project.name,
    companyCode: project.companyCode,
    location: project.location,
    contractValue: project.contractValue,
    startKm: project.startKm,
    endKm: project.endKm,
    startDate: project.startDate,
    endDate: project.endDate,
    status: project.status === 'ปิดโครงการ' ? 'completed' : 'active',
  };
}

function toFinancePayee(merchant: UnifiedMerchantMaster): MasterPayee {
  return {
    id: merchant.id,
    name: merchant.name,
    taxId: merchant.taxId,
    address: merchant.address,
    branch: merchant.branch,
    phone: merchant.phone,
    bankName: merchant.bankName,
    bankAccount: merchant.bankAccount,
    bankBranch: merchant.bankBranch,
    accountHolderName: merchant.accountName,
    isActive: true,
  };
}

function toFinanceMasterDataStore(central: CentralMasterDataStore): MasterDataStore {
  return {
    companies: central.companies,
    projects: central.projects.map(toFinanceProject),
    bankAccounts: central.bankAccounts,
    payees: central.merchants.map(toFinancePayee),
    expenseCategories: central.expenseCategories,
  };
}

export function resetMasterDataRuntime(): void {
  masterDataMemoryCache = null;
  if (typeof window !== 'undefined') {
    localStorage.removeItem(MASTER_DATA_STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(MASTER_DATA_EVENT, { detail: EMPTY_STORE }));
  }
}

export function getMasterDataStore(): MasterDataStore {
  if (typeof window === 'undefined') return EMPTY_STORE;
  try {
    const central = getCentralMasterDataStore();
    const centralStore = toFinanceMasterDataStore(central);
    if (
      central.companies.length > 0 ||
      central.projects.length > 0 ||
      central.merchants.length > 0 ||
      central.bankAccounts.length > 0 ||
      central.expenseCategories.length > 0
    ) {
      masterDataMemoryCache = centralStore;
      return centralStore;
    }

    localStorage.removeItem('btc_group_accounts_seeded_v1');
    localStorage.removeItem('btc_jv_tax_seeded_v2');

    const raw = localStorage.getItem(MASTER_DATA_STORAGE_KEY);
    if (!raw) return EMPTY_STORE;
    const parsed = JSON.parse(raw);

    const store: MasterDataStore = {
      companies: sanitizeMasterCompanies(parsed?.companies),
      projects: sanitizeMasterProjects(parsed?.projects),
      bankAccounts: sanitizeMasterBankAccounts(parsed?.bankAccounts),
      payees: Array.isArray(parsed?.payees) ? parsed.payees : [],
      expenseCategories: sanitizeMasterExpenseCategories(parsed?.expenseCategories)
    };
    masterDataMemoryCache = store;
    return store;
  } catch (err) {
    console.error('Failed to parse master data store:', err);
    return EMPTY_STORE;
  }
}

export function saveMasterDataStore(nextStore: MasterDataStore): void {
  const cleanStore: MasterDataStore = {
    companies: sanitizeMasterCompanies(nextStore.companies),
    projects: sanitizeMasterProjects(nextStore.projects),
    bankAccounts: sanitizeMasterBankAccounts(nextStore.bankAccounts),
    payees: Array.isArray(nextStore.payees) ? nextStore.payees : [],
    expenseCategories: sanitizeMasterExpenseCategories(nextStore.expenseCategories)
  };

  masterDataMemoryCache = cleanStore;
  syncFinanceMasterDataToCentral(cleanStore, 'finance');

  if (typeof window !== 'undefined') {
    if (isDemoModeSession()) {
      window.dispatchEvent(new CustomEvent(MASTER_DATA_EVENT, { detail: cleanStore }));
      return;
    }

    // Persist complete dataset (including thousands of payees) in IndexedDB without 5 MB quota limit
    void flowCache.setCollection(MASTER_DATA_COLLECTION_KEY, cleanStore);

    try {
      // Keep only compact letterhead/project/bank/category metadata in localStorage for instant synchronous initial render
      const compactLocalMirror: MasterDataStore = {
        companies: cleanStore.companies,
        projects: cleanStore.projects,
        bankAccounts: cleanStore.bankAccounts,
        payees: [],
        expenseCategories: cleanStore.expenseCategories
      };
      const serialized = JSON.stringify(compactLocalMirror);
      if (serialized.length < 1500000) {
        localStorage.setItem(MASTER_DATA_STORAGE_KEY, serialized);
      }
      window.dispatchEvent(new CustomEvent(MASTER_DATA_EVENT, { detail: cleanStore }));
    } catch (err) {
      console.error('Failed to save compact master data mirror:', err);
    }
  }
}

export async function hydrateMasterDataFromIndexedDb(): Promise<MasterDataStore> {
  if (typeof window === 'undefined') return EMPTY_STORE;
  const central = getMasterDataStore();
  if (
    central.companies.length > 0 ||
    central.projects.length > 0 ||
    central.payees.length > 0 ||
    central.bankAccounts.length > 0 ||
    central.expenseCategories.length > 0
  ) {
    return central;
  }
  try {
    const cached = await flowCache.getCollection<MasterDataStore>(MASTER_DATA_COLLECTION_KEY);
    if (cached && typeof cached === 'object') {
      const normalized: MasterDataStore = {
        companies: sanitizeMasterCompanies(cached.companies),
        projects: sanitizeMasterProjects(cached.projects),
        bankAccounts: sanitizeMasterBankAccounts(cached.bankAccounts),
        payees: Array.isArray(cached.payees) ? cached.payees : [],
        expenseCategories: sanitizeMasterExpenseCategories(cached.expenseCategories)
      };
      masterDataMemoryCache = normalized;
      window.dispatchEvent(new CustomEvent(MASTER_DATA_EVENT, { detail: normalized }));
      return normalized;
    }

    const legacy = getMasterDataStore();
    if (
      legacy.companies.length > 0 ||
      legacy.projects.length > 0 ||
      legacy.bankAccounts.length > 0 ||
      legacy.payees.length > 0 ||
      legacy.expenseCategories.length > 0
    ) {
      saveMasterDataStore(legacy);
    }
    return legacy;
  } catch (err) {
    console.error('Failed to hydrate master data from IndexedDB:', err);
    return getMasterDataStore();
  }
}

export async function syncMasterDataFromWorkspace(): Promise<MasterDataStore> {
  const current = await hydrateMasterDataFromIndexedDb();
  if (!(await isWorkspaceReady())) {
    return current;
  }

  try {
    const remote = await btcFlowWorkspace.fetchMasterData();

    // If Central Master_Data sheet exists and is completely empty (null), treat Central DB as source of truth
    // and clear stale browser cache instead of silently pushing old local data back up (prevents Data Resurrection).
    if (!remote) {
      saveMasterDataStore(EMPTY_STORE);
      return EMPTY_STORE;
    }

    const fromRemote: MasterDataStore = {
      companies: sanitizeMasterCompanies(Array.isArray(remote.companies) ? remote.companies : []),
      projects: sanitizeMasterProjects(Array.isArray(remote.projects) ? remote.projects : []),
      bankAccounts: sanitizeMasterBankAccounts(Array.isArray(remote.bankAccounts) ? remote.bankAccounts : []),
      payees: Array.isArray(remote.payees) ? remote.payees : [],
      expenseCategories: sanitizeMasterExpenseCategories(
        Array.isArray(remote.expenseCategories) ? remote.expenseCategories : []
      )
    };

    saveMasterDataStore(fromRemote);
    return fromRemote;
  } catch (err: any) {
    if (typeof err?.message === 'string' && err.message.includes('JSON')) {
      throw err;
    }
    return current;
  }
}

async function persistCategory<K extends keyof MasterDataStore>(
  category: K,
  value: MasterDataStore[K]
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  const current = getMasterDataStore();
  const next: MasterDataStore = {
    ...current,
    [category]: value
  };
  const res = await btcFlowWorkspace.upsertMasterDataCategory(category, next[category]);
  if (!res.success) {
    if (res.conflict) {
      await syncMasterDataFromWorkspace().catch(() => current);
    }
    return res;
  }
  saveMasterDataStore(next);
  return res;
}

export async function saveMasterCompanies(
  companies: MasterCompany[]
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  return persistCategory('companies', sanitizeMasterCompanies(companies));
}

export async function saveMasterProjects(
  projects: MasterProject[]
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  return persistCategory('projects', sanitizeMasterProjects(projects));
}

export async function saveMasterBankAccounts(
  bankAccounts: MasterBankAccount[]
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  return persistCategory('bankAccounts', sanitizeMasterBankAccounts(bankAccounts));
}

export async function saveMasterPayees(
  payees: MasterPayee[]
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  return persistCategory('payees', payees);
}

export async function upsertMasterCompanyItem(
  company: MasterCompany
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  const current = getMasterDataStore();
  const res = await btcFlowWorkspace.upsertMasterDataItem('companies', company);
  if (!res.success) {
    if (res.conflict) {
      await syncMasterDataFromWorkspace().catch(() => current);
    }
    return { success: false, conflict: res.conflict, error: res.error };
  }
  const savedItem = res.item || company;
  const exists = current.companies.some((c) => c.id === savedItem.id);
  let nextCompanies = exists
    ? current.companies.map((c) => (c.id === savedItem.id ? savedItem : c))
    : [...current.companies, savedItem];
  if (savedItem.isPrimary) {
    nextCompanies = nextCompanies.map((c) => ({ ...c, isPrimary: c.id === savedItem.id }));
  }
  saveMasterDataStore({ ...current, companies: sanitizeMasterCompanies(nextCompanies) });
  return { success: true };
}

export async function deleteMasterCompanyItem(
  id: string
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  const current = getMasterDataStore();
  const res = await btcFlowWorkspace.deleteMasterDataItem('companies', id);
  if (!res.success) {
    if (res.conflict) {
      await syncMasterDataFromWorkspace().catch(() => current);
    }
    return res;
  }
  const target = current.companies.find((c) => c.id === id);
  const filtered = current.companies.filter((c) => c.id !== id);
  if (target?.isPrimary && filtered.length > 0) {
    filtered[0] = { ...filtered[0], isPrimary: true };
  }
  saveMasterDataStore({ ...current, companies: sanitizeMasterCompanies(filtered) });
  return { success: true };
}

export async function upsertMasterProjectItem(
  project: MasterProject
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  const current = getMasterDataStore();
  const res = await btcFlowWorkspace.upsertMasterDataItem('projects', project);
  if (!res.success) {
    if (res.conflict) {
      await syncMasterDataFromWorkspace().catch(() => current);
    }
    return { success: false, conflict: res.conflict, error: res.error };
  }
  const savedItem = res.item || project;
  const exists = current.projects.some((p) => p.id === savedItem.id);
  const nextProjects = exists
    ? current.projects.map((p) => (p.id === savedItem.id ? savedItem : p))
    : [savedItem, ...current.projects];
  saveMasterDataStore({ ...current, projects: sanitizeMasterProjects(nextProjects) });
  return { success: true };
}

export async function deleteMasterProjectItem(
  id: string
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  const current = getMasterDataStore();
  const res = await btcFlowWorkspace.deleteMasterDataItem('projects', id);
  if (!res.success) {
    if (res.conflict) {
      await syncMasterDataFromWorkspace().catch(() => current);
    }
    return res;
  }
  saveMasterDataStore({ ...current, projects: current.projects.filter((p) => p.id !== id) });
  return { success: true };
}

export async function batchUpsertMasterProjects(
  nextFullProjects: MasterProject[]
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  const current = getMasterDataStore();
  const prevById = new Map<string, string>(
    current.projects.map((p) => [p.id, JSON.stringify(p)])
  );
  const changedOrAdded = nextFullProjects.filter((p) => prevById.get(p.id) !== JSON.stringify(p));
  if (changedOrAdded.length === 0) {
    return { success: true };
  }
  const res = await btcFlowWorkspace.batchUpsertMasterDataItems('projects', changedOrAdded);
  if (!res.success) {
    if (res.conflict) {
      await syncMasterDataFromWorkspace().catch(() => current);
    }
    return { success: false, conflict: res.conflict, error: res.error };
  }
  saveMasterDataStore({ ...current, projects: sanitizeMasterProjects(nextFullProjects) });
  return { success: true };
}

export async function upsertMasterBankAccountItem(
  bankAccount: MasterBankAccount
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  const current = getMasterDataStore();
  const res = await btcFlowWorkspace.upsertMasterDataItem('bankAccounts', bankAccount);
  if (!res.success) {
    if (res.conflict) {
      await syncMasterDataFromWorkspace().catch(() => current);
    }
    return { success: false, conflict: res.conflict, error: res.error };
  }
  const savedItem = res.item || bankAccount;
  const exists = current.bankAccounts.some((b) => b.id === savedItem.id);
  const nextBanks = exists
    ? current.bankAccounts.map((b) => (b.id === savedItem.id ? savedItem : b))
    : [savedItem, ...current.bankAccounts];
  saveMasterDataStore({ ...current, bankAccounts: nextBanks });
  return { success: true };
}

export async function deleteMasterBankAccountItem(
  id: string
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  const current = getMasterDataStore();
  const res = await btcFlowWorkspace.deleteMasterDataItem('bankAccounts', id);
  if (!res.success) {
    if (res.conflict) {
      await syncMasterDataFromWorkspace().catch(() => current);
    }
    return res;
  }
  saveMasterDataStore({ ...current, bankAccounts: current.bankAccounts.filter((b) => b.id !== id) });
  return { success: true };
}

export async function batchUpsertMasterBankAccounts(
  nextFullBankAccounts: MasterBankAccount[]
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  const current = getMasterDataStore();
  const prevById = new Map<string, string>(
    current.bankAccounts.map((b) => [b.id, JSON.stringify(b)])
  );
  const changedOrAdded = nextFullBankAccounts.filter((b) => prevById.get(b.id) !== JSON.stringify(b));
  if (changedOrAdded.length === 0) {
    return { success: true };
  }
  const res = await btcFlowWorkspace.batchUpsertMasterDataItems('bankAccounts', changedOrAdded);
  if (!res.success) {
    if (res.conflict) {
      await syncMasterDataFromWorkspace().catch(() => current);
    }
    return { success: false, conflict: res.conflict, error: res.error };
  }
  saveMasterDataStore({
    ...current,
    bankAccounts: sanitizeMasterBankAccounts(nextFullBankAccounts)
  });
  return { success: true };
}

export async function batchDeleteMasterBankAccounts(
  ids: string[]
): Promise<{ success: boolean; deleted?: number; skipped?: string[]; error?: string }> {
  if (ids.length === 0) return { success: true, deleted: 0 };
  const current = getMasterDataStore();
  const res = await btcFlowWorkspace.batchDeleteMasterDataItems('bankAccounts', ids);
  if (!res.success) {
    return res;
  }
  await syncMasterDataFromWorkspace().catch(() => current);
  return res;
}

export async function upsertMasterPayeeItem(
  payee: MasterPayee
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  const current = getMasterDataStore();
  const res = await btcFlowWorkspace.upsertMasterDataItem('payees', payee);
  if (!res.success) {
    if (res.conflict) {
      await syncMasterDataFromWorkspace().catch(() => current);
    }
    return { success: false, conflict: res.conflict, error: res.error };
  }
  const savedItem = res.item || payee;
  const exists = current.payees.some((p) => p.id === savedItem.id);
  const nextPayees = exists
    ? current.payees.map((p) => (p.id === savedItem.id ? savedItem : p))
    : [savedItem, ...current.payees];
  saveMasterDataStore({ ...current, payees: nextPayees });
  return { success: true };
}

export async function batchUpsertMasterPayees(
  nextFullPayees: MasterPayee[]
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  const current = getMasterDataStore();
  const prevById = new Map<string, string>(
    current.payees.map((p) => [p.id, JSON.stringify(p)])
  );
  const changedOrAdded = nextFullPayees.filter((p) => prevById.get(p.id) !== JSON.stringify(p));
  if (changedOrAdded.length === 0) {
    return { success: true };
  }
  const res = await btcFlowWorkspace.batchUpsertMasterDataItems('payees', changedOrAdded);
  if (!res.success) {
    if (res.conflict) {
      await syncMasterDataFromWorkspace().catch(() => current);
    }
    return { success: false, conflict: res.conflict, error: res.error };
  }
  saveMasterDataStore({ ...current, payees: nextFullPayees });
  return { success: true };
}

export async function deleteMasterPayeeItem(
  id: string
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  const current = getMasterDataStore();
  const res = await btcFlowWorkspace.deleteMasterDataItem('payees', id);
  if (!res.success) {
    if (res.conflict) {
      await syncMasterDataFromWorkspace().catch(() => current);
    }
    return res;
  }
  saveMasterDataStore({ ...current, payees: current.payees.filter((p) => p.id !== id) });
  return { success: true };
}

export async function batchDeleteMasterPayees(
  ids: string[]
): Promise<{ success: boolean; deleted?: number; error?: string }> {
  if (ids.length === 0) return { success: true, deleted: 0 };
  const current = getMasterDataStore();
  const res = await btcFlowWorkspace.batchDeleteMasterDataItems('payees', ids);
  if (!res.success) {
    return res;
  }
  const idSet = new Set(ids);
  saveMasterDataStore({ ...current, payees: current.payees.filter((p) => !idSet.has(p.id)) });
  return res;
}

export async function batchDeleteMasterProjects(
  ids: string[]
): Promise<{ success: boolean; deleted?: number; skipped?: string[]; error?: string }> {
  if (ids.length === 0) return { success: true, deleted: 0 };
  const current = getMasterDataStore();
  const res = await btcFlowWorkspace.batchDeleteMasterDataItems('projects', ids);
  if (!res.success) {
    return res;
  }
  await syncMasterDataFromWorkspace().catch(() => current);
  return res;
}

export async function upsertMasterExpenseCategoryItem(
  item: MasterExpenseCategory
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  const current = getMasterDataStore();
  const res = await btcFlowWorkspace.upsertMasterDataItem('expenseCategories', item);
  if (!res.success) {
    if (res.conflict) {
      await syncMasterDataFromWorkspace().catch(() => current);
    }
    return { success: false, conflict: res.conflict, error: res.error };
  }
  const savedItem = res.item || item;
  const exists = current.expenseCategories.some((e) => e.id === savedItem.id);
  const nextList = exists
    ? current.expenseCategories.map((e) => (e.id === savedItem.id ? savedItem : e))
    : [savedItem, ...current.expenseCategories];
  saveMasterDataStore({ ...current, expenseCategories: sanitizeMasterExpenseCategories(nextList) });
  return { success: true };
}

export async function batchUpsertMasterExpenseCategories(
  nextFullCategories: MasterExpenseCategory[]
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  const current = getMasterDataStore();
  const prevById = new Map<string, string>(
    current.expenseCategories.map((e) => [e.id, JSON.stringify(e)])
  );
  const changedOrAdded = nextFullCategories.filter((e) => prevById.get(e.id) !== JSON.stringify(e));
  if (changedOrAdded.length === 0) {
    return { success: true };
  }
  const res = await btcFlowWorkspace.batchUpsertMasterDataItems('expenseCategories', changedOrAdded);
  if (!res.success) {
    if (res.conflict) {
      await syncMasterDataFromWorkspace().catch(() => current);
    }
    return { success: false, conflict: res.conflict, error: res.error };
  }
  saveMasterDataStore({
    ...current,
    expenseCategories: sanitizeMasterExpenseCategories(nextFullCategories)
  });
  return { success: true };
}

export async function deleteMasterExpenseCategoryItem(
  id: string
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  const current = getMasterDataStore();
  const res = await btcFlowWorkspace.deleteMasterDataItem('expenseCategories', id);
  if (!res.success) {
    if (res.conflict) {
      await syncMasterDataFromWorkspace().catch(() => current);
    }
    return res;
  }
  saveMasterDataStore({
    ...current,
    expenseCategories: current.expenseCategories.filter((e) => e.id !== id)
  });
  return { success: true };
}

export async function batchDeleteMasterExpenseCategories(
  ids: string[]
): Promise<{ success: boolean; deleted?: number; error?: string }> {
  if (ids.length === 0) return { success: true, deleted: 0 };
  const current = getMasterDataStore();
  const res = await btcFlowWorkspace.batchDeleteMasterDataItems('expenseCategories', ids);
  if (!res.success) {
    return res;
  }
  const idSet = new Set(ids);
  saveMasterDataStore({
    ...current,
    expenseCategories: current.expenseCategories.filter((e) => !idSet.has(e.id))
  });
  return res;
}

export function findMasterExpenseCategory(
  expenseCategories: MasterExpenseCategory[],
  labelOrCode?: string,
  options?: { includeInactive?: boolean }
): MasterExpenseCategory | undefined {
  if (!labelOrCode || !Array.isArray(expenseCategories) || expenseCategories.length === 0) {
    return undefined;
  }
  const norm = labelOrCode.replace(/\s+/g, ' ').trim().toLowerCase();
  if (!norm) return undefined;
  return expenseCategories.find((cat) => {
    if (!options?.includeInactive && cat.isActive === false) return false;
    if ((cat.name || '').replace(/\s+/g, ' ').trim().toLowerCase() === norm) return true;
    if ((cat.code || '').trim().toLowerCase() === norm) return true;
    if (Array.isArray(cat.aliases)) {
      return cat.aliases.some((al) => al.replace(/\s+/g, ' ').trim().toLowerCase() === norm);
    }
    return false;
  });
}

export function findMasterPayee(
  payees: MasterPayee[],
  nameOrCode?: string,
  options?: { includeInactive?: boolean }
): MasterPayee | undefined {
  if (!nameOrCode || !Array.isArray(payees) || payees.length === 0) {
    return undefined;
  }
  const norm = nameOrCode.replace(/\s+/g, ' ').trim().toLowerCase();
  if (!norm) return undefined;
  return payees.find((p) => {
    if (!options?.includeInactive && p.isActive === false) return false;
    if ((p.name || '').replace(/\s+/g, ' ').trim().toLowerCase() === norm) return true;
    if ((p.code || '').trim().toLowerCase() === norm) return true;
    if ((p.shopName || '').replace(/\s+/g, ' ').trim().toLowerCase() === norm) return true;
    if ((p.accountHolderName || '').replace(/\s+/g, ' ').trim().toLowerCase() === norm) return true;
    const digits = norm.replace(/[\s-]/g, '');
    if (digits.length === 13 && (p.taxId || '').replace(/[\s-]/g, '') === digits) return true;
    return false;
  });
}

export function getPrimaryMasterCompany(): MasterCompany {
  const store = getMasterDataStore();
  return store.companies.find(c => c.isPrimary && c.isActive) ||
    store.companies.find(c => c.isPrimary) ||
    store.companies[0] ||
    UNCONFIGURED_COMPANY_PLACEHOLDER;
}

export function findMasterCompany(companyCodeOrName?: string): MasterCompany {
  const store = getMasterDataStore();
  const primary = getPrimaryMasterCompany();
  if (!companyCodeOrName || !companyCodeOrName.trim()) {
    return primary;
  }

  const clean = companyCodeOrName.trim();
  const upper = clean.toUpperCase();

  const exact = store.companies.find(
    c =>
      c.code.trim().toUpperCase() === upper ||
      c.name.trim().toLowerCase() === clean.toLowerCase()
  );
  if (exact) return exact;

  const partial = store.companies.find(
    c =>
      clean.toLowerCase().includes(c.name.trim().toLowerCase()) ||
      c.name.trim().toLowerCase().includes(clean.toLowerCase()) ||
      (c.code && upper === c.code.trim().toUpperCase())
  );
  if (partial) return partial;

  return {
    id: `adhoc-${upper}`,
    code: clean.slice(0, 10),
    name: clean,
    address: '-',
    taxId: '-',
    phone: '-',
    themeColor: getCompanyThemePreset(undefined, clean).key,
    vatRegistered: true,
    isActive: true
  };
}

export function isCompanyVatRegistered(companyCodeOrName?: string): boolean {
  const comp = findMasterCompany(companyCodeOrName);
  return comp.vatRegistered !== false;
}

export function detectPayeeEntityType(
  payeeName?: string,
  taxId?: string,
  explicit?: 'individual' | 'juristic'
): 'individual' | 'juristic' {
  if (explicit === 'individual' || explicit === 'juristic') return explicit;
  const digits = (taxId || '').replace(/[\s-]/g, '');
  if (/^0\d{12}$/.test(digits)) return 'juristic';
  const name = (payeeName || '').trim();
  if (
    /^(บริษัท|บจก\.?|บมจ\.?|หจก\.?|หจ\.?|ห้างหุ้นส่วน|มูลนิธิ|สมาคม|สหกรณ์|การไฟฟ้า|การประปา|กรม|เทศบาล|อบต\.?|อบจ\.?)/i.test(name) ||
    /(จำกัด|มหาชน|Co\.,?\s*Ltd|Ltd\.?|Corp\.?|Inc\.?|Partnership)/i.test(name)
  ) {
    return 'juristic';
  }
  return 'individual';
}

export function resolveCompanyThemeForValue(companyCodeOrName?: string): CompanyThemePreset {
  const comp = findMasterCompany(companyCodeOrName);
  return getCompanyThemePreset(comp.themeColor, comp.code);
}

export function findMasterProject(
  projects: MasterProject[],
  projectLabelOrCode?: string
): MasterProject | undefined {
  if (!projectLabelOrCode || !Array.isArray(projects) || projects.length === 0) {
    return undefined;
  }
  const clean = projectLabelOrCode.trim().toLowerCase();
  if (!clean) return undefined;
  const cleanStripped = clean.replace(/^\([^)]+\)\s*/, '').trim();

  return projects.find(p => {
    const code = (p.code || '').trim().toLowerCase();
    const name = (p.name || '').trim().toLowerCase();
    const combined1 = code ? `${name} (${code})` : name;
    const combined2 = code ? `(${code})${name}` : name;
    const combined3 = code ? `${code} - ${name}` : name;
    return (
      code === clean ||
      name === clean ||
      (cleanStripped && name === cleanStripped) ||
      combined1 === clean ||
      combined2 === clean ||
      combined3 === clean ||
      (code && !code.includes('-') && clean.includes(`(${code})`) && name === cleanStripped)
    );
  });
}

export function formatProjectKmRange(startKm?: string, endKm?: string): string {
  const s = (startKm || '').trim();
  const e = (endKm || '').trim();
  if (!s && !e) return '-';
  const fmt = (v: string) => (v.startsWith('กม.') ? v : `กม. ${v}`);
  if (s && e) return `${fmt(s)} – ${fmt(e)}`;
  if (s) return `เริ่ม ${fmt(s)}`;
  return `ถึง ${fmt(e)}`;
}

export function formatThaiShortDate(isoDate?: string): string {
  if (!isoDate || typeof isoDate !== 'string') return '-';
  const trimmed = isoDate.trim();
  if (!trimmed || trimmed === '-') return '-';
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const [y, m, d] = trimmed.slice(0, 10).split('-').map(Number);
    if (!y || !m || !d) return '-';
    const thaiYear = y > 2400 ? y : y + 543;
    return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${thaiYear}`;
  }
  const slashMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (slashMatch) {
    const d = Number(slashMatch[1]);
    const m = Number(slashMatch[2]);
    let y = Number(slashMatch[3]);
    if (y < 100) y = y >= 40 ? 2500 + y : 2000 + y + 543;
    else if (y <= 2400) y += 543;
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
    }
  }
  const jsMatch = trimmed.match(
    /^(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*[,\s]+)?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?[,\s]+(\d{4})\b/i
  );
  if (jsMatch) {
    const months: Record<string, number> = {
      jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
      jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12
    };
    const m = months[jsMatch[1].toLowerCase()];
    const d = Number(jsMatch[2]);
    const rawY = Number(jsMatch[3]);
    const thaiYear = rawY > 2400 ? rawY : rawY + 543;
    if (m && d >= 1 && d <= 31) {
      return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${thaiYear}`;
    }
  }
  return '-';
}

export function computeProjectDurationDays(startDate?: string, endDate?: string): number | null {
  if (!startDate || !endDate) return null;
  const s = new Date(`${startDate}T00:00:00`);
  const e = new Date(`${endDate}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null;
  const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  return diff >= 0 ? diff : null;
}

export function resolveBankAccountLabel(
  b: Pick<MasterBankAccount, 'accountName' | 'bankName' | 'accountNumber'>
): string {
  const name = (b.accountName || '').trim();
  if (name) return name;
  return `${(b.bankName || '').trim()} ${(b.accountNumber || '').trim()}`.trim();
}

export function isFundBankAccount(
  b: Pick<MasterBankAccount, 'accountType' | 'accountName'>
): boolean {
  const upperName = (b.accountName || '').toUpperCase();
  return (
    b.accountType === 'กองทุนเปิด (KTSV / ตลาดเงิน)' ||
    upperName.includes('KTSV') ||
    upperName.includes('กองทุน')
  );
}

export function getBankAccountsForCompany(
  bankAccounts: MasterBankAccount[],
  companyCodeOrName?: string,
  options?: { excludeFunds?: boolean }
): MasterBankAccount[] {
  if (!Array.isArray(bankAccounts) || bankAccounts.length === 0) return [];
  const targetCompany = findMasterCompany(companyCodeOrName);
  const targetCode = (targetCompany.code || '').trim().toUpperCase();

  return bankAccounts.filter(b => {
    if (b.isActive === false) return false;
    if (options?.excludeFunds && isFundBankAccount(b)) return false;
    const bankCompany = findMasterCompany(b.companyCode);
    return (bankCompany.code || '').trim().toUpperCase() === targetCode;
  });
}

export function findMasterBankAccountByLabel(
  bankAccounts: MasterBankAccount[],
  accountLabelOrNumber?: string
): MasterBankAccount | undefined {
  const clean = (accountLabelOrNumber || '').trim().toLowerCase();
  if (!clean || !Array.isArray(bankAccounts)) return undefined;

  const digits = clean.replace(/[^0-9]/g, '');
  return bankAccounts.find(b => {
    const label = resolveBankAccountLabel(b).toLowerCase();
    const num = (b.accountNumber || '').trim().toLowerCase();
    const numDigits = num.replace(/[^0-9]/g, '');
    if (label === clean || (num && num === clean)) return true;
    if (digits.length >= 6 && numDigits.length >= 6 && (digits.includes(numDigits) || numDigits.includes(digits))) {
      return true;
    }
    return false;
  });
}

export function isBankAccountBelongingToCompany(
  bankAccounts: MasterBankAccount[],
  accountLabelOrNumber: string | undefined,
  companyCodeOrName?: string
): boolean {
  const clean = (accountLabelOrNumber || '').trim();
  if (!clean) return false;
  const ownBanks = getBankAccountsForCompany(bankAccounts, companyCodeOrName);
  const matched = findMasterBankAccountByLabel(ownBanks, clean);
  return Boolean(matched);
}

export function useMasterData(): MasterDataStore {
  const [store, setStore] = useState<MasterDataStore>(() => getMasterDataStore());

  useEffect(() => {
    const handleUpdate = () => {
      setStore(getMasterDataStore());
    };
    window.addEventListener(MASTER_DATA_EVENT, handleUpdate);
    window.addEventListener('btc-swiftflow:unified-master-data-updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener(MASTER_DATA_EVENT, handleUpdate);
      window.removeEventListener('btc-swiftflow:unified-master-data-updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  return store;
}
