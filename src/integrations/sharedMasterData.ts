import {
  PROCUREMENT_WORKSPACE_STORAGE_KEY,
  createWorkflowSampleWorkspace,
} from '../systems/procurement/services/repository';
import { getDatabase, type Database } from '../systems/fuel/services/db';
import type {
  Driver,
  Mechanic,
  SparePart,
  Tank,
  User,
  Vehicle,
} from '../systems/fuel/types';
import type {
  MasterBankAccount,
  MasterCompany,
  MasterExpenseCategory,
  MasterPayee,
  MasterProject,
} from '../systems/finance/types';
import type {
  CompanyProfile,
  PartnerMasterEntry,
  Project,
  ProjectWorkspaceData,
} from '../systems/procurement/types/procurement';

export const UNIFIED_MASTER_DATA_EVENT = 'btc-swiftflow:unified-master-data-updated';
export const CENTRAL_MASTER_DATA_STORAGE_KEY = 'btc_swiftflow_central_master_data_v1';

export interface UnifiedProjectMaster {
  id: string;
  code: string;
  name: string;
  companyCode: string;
  companyName: string;
  location?: string;
  contractValue?: number;
  startKm?: string;
  endKm?: string;
  startDate?: string;
  endDate?: string;
  status: 'กำลังดำเนินงาน' | 'ปิดโครงการ';
}

export interface UnifiedMerchantMaster {
  id: string;
  name: string;
  taxId?: string;
  branch?: string;
  address?: string;
  phone?: string;
  bankName?: string;
  bankAccount?: string;
  bankBranch?: string;
  accountName?: string;
}

export interface UnifiedMasterDataSnapshot {
  projects: UnifiedProjectMaster[];
  merchants: UnifiedMerchantMaster[];
}

export interface CentralMasterDataStore {
  companies: MasterCompany[];
  projects: UnifiedProjectMaster[];
  merchants: UnifiedMerchantMaster[];
  bankAccounts: MasterBankAccount[];
  expenseCategories: MasterExpenseCategory[];
  tanks: Tank[];
  vehicles: Vehicle[];
  drivers: Driver[];
  mechanics: Mechanic[];
  spareParts: SparePart[];
  users: User[];
}

export type CentralMasterDataSource = 'procurement' | 'finance' | 'fuel' | 'central';

interface CentralMasterDataEventDetail {
  source: CentralMasterDataSource;
  snapshot: UnifiedMasterDataSnapshot;
  store: CentralMasterDataStore;
}

function createEmptyCentralMasterData(): CentralMasterDataStore {
  return {
    companies: [],
    projects: [],
    merchants: [],
    bankAccounts: [],
    expenseCategories: [],
    tanks: [],
    vehicles: [],
    drivers: [],
    mechanics: [],
    spareParts: [],
    users: [],
  };
}

function toProject(
  project: Project,
  companies: ProjectWorkspaceData['companies'],
  existingCentral?: UnifiedProjectMaster
): UnifiedProjectMaster {
  const company = project.companyId
    ? companies?.find((item) => item.id === project.companyId)
    : undefined;

  return {
    id: project.id,
    code: project.code,
    name: project.name,
    companyCode: company?.code || existingCentral?.companyCode || '',
    companyName: project.companyName,
    location: existingCentral?.location,
    contractValue: project.budgetTotal || existingCentral?.contractValue || 0,
    startKm: project.startKm || existingCentral?.startKm || '',
    endKm: project.endKm || existingCentral?.endKm || '',
    startDate: project.startDate || existingCentral?.startDate || '',
    endDate: project.endDate || existingCentral?.endDate || '',
    status: project.status,
  };
}

function toMerchant(partner: PartnerMasterEntry): UnifiedMerchantMaster {
  const bank = partner.bankAccounts?.find((account) => account.isActive && account.isPrimary)
    || partner.bankAccounts?.find((account) => account.isActive);

  return {
    id: partner.id,
    name: partner.name,
    taxId: partner.taxId,
    branch: partner.branchName || partner.branchCode,
    address: partner.address,
    phone: partner.phone,
    bankName: bank?.bankName,
    bankAccount: bank?.accountNo,
    bankBranch: bank?.bankBranch,
    accountName: bank?.accountName,
  };
}

function normalizeCentralMasterData(value: Partial<CentralMasterDataStore>): CentralMasterDataStore {
  return {
    companies: Array.isArray(value.companies) ? value.companies : [],
    projects: Array.isArray(value.projects)
      ? value.projects.map((project) => ({
          ...project,
          companyCode: project.companyCode || 'BRTC',
          companyName: project.companyName || 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด',
        }))
      : [],
    merchants: Array.isArray(value.merchants) ? value.merchants : [],
    bankAccounts: Array.isArray(value.bankAccounts) ? value.bankAccounts : [],
    expenseCategories: Array.isArray(value.expenseCategories) ? value.expenseCategories : [],
    tanks: Array.isArray(value.tanks) ? value.tanks : [],
    vehicles: Array.isArray(value.vehicles) ? value.vehicles : [],
    drivers: Array.isArray(value.drivers) ? value.drivers : [],
    mechanics: Array.isArray(value.mechanics) ? value.mechanics : [],
    spareParts: Array.isArray(value.spareParts) ? value.spareParts : [],
    users: Array.isArray(value.users) ? value.users : [],
  };
}

function toCentralCompany(
  company: NonNullable<ProjectWorkspaceData['companies']>[number]
): MasterCompany {
  return {
    id: `procurement-company-${company.id}`,
    sharedSourceId: company.id,
    code: company.code.trim().toUpperCase(),
    name: company.name,
    branch: company.branchLabel || company.branchCode || 'สำนักงานใหญ่',
    address: company.address,
    taxId: company.taxId,
    phone: company.phone || '',
    email: company.email,
    logoUrl: company.logoDataUrl,
    vatRegistered: true,
    isPrimary: company.companyRole === 'MAIN',
    isActive: company.isActive,
    createdAt: company.createdAt,
  };
}

const STARTER_EXPENSE_CATEGORY_NAMES = [
  'ภาษี',
  'ประกันสังคม',
  'เงินเดือนพนักงาน',
  'ค่าผลงานผู้รับเหมา',
  'คืนประกันผลงานผู้รับเหมา',
  'ค่าขนส่ง / บรรทุก',
  'ค่าเช่าเครื่องจักรและอุปกรณ์',
  'วัสดุก่อสร้างหลัก',
  'เชื้อเพลิง / น้ำมัน',
  'อะไหล่',
  'วัสดุก่อสร้างทั่วไป',
  'สาธารณูปโภค',
  'ค่าประกันภัยและค่าธรรมเนียม',
  'ทั่วไป',
] as const;

function createStarterBankAccounts(companyCode: string): MasterBankAccount[] {
  const code = (companyCode || 'BRTC').trim().toUpperCase();
  return [
    {
      id: `bank-${code.toLowerCase()}-kbank-01`,
      accountName: `กสิกรไทย กระแสรายวัน (${code})`,
      bankName: 'ธนาคารกสิกรไทย (KBANK)',
      accountNumber: '012-3-45678-9',
      branch: 'สาขาบุรีรัมย์',
      accountType: 'กระแสรายวัน (OD)',
      companyCode: code,
      isActive: true,
      snapshotBalance: 2500000,
    },
    {
      id: `bank-${code.toLowerCase()}-petty-01`,
      accountName: `เงินสดย่อยสำนักงานใหญ่ (${code})`,
      bankName: 'เงินสดย่อย (Petty Cash)',
      accountNumber: 'CASH-HQ-01',
      accountType: 'เงินสดย่อย',
      companyCode: code,
      isActive: true,
      snapshotBalance: 100000,
    },
  ];
}

function createStarterExpenseCategories(): MasterExpenseCategory[] {
  return STARTER_EXPENSE_CATEGORY_NAMES.map((name, idx) => ({
    id: `exp-cat-${String(idx + 1).padStart(3, '0')}`,
    code: `EXP-${String(idx + 1).padStart(3, '0')}`,
    name,
    parentCategory: name,
    kind: 'expense' as const,
    isActive: true,
  }));
}

function seedCentralMasterData(): CentralMasterDataStore {
  const fuel = getDatabase();
  const empty = createEmptyCentralMasterData();
  empty.tanks = fuel.tanks;
  empty.vehicles = fuel.vehicles;
  empty.drivers = fuel.drivers;
  empty.mechanics = fuel.mechanics || [];
  empty.spareParts = fuel.spareParts || [];
  empty.users = fuel.users;
  empty.expenseCategories = createStarterExpenseCategories();

  if (typeof window === 'undefined') {
    empty.bankAccounts = createStarterBankAccounts('BRTC');
    return empty;
  }

  let raw = window.localStorage.getItem(PROCUREMENT_WORKSPACE_STORAGE_KEY);
  if (!raw) {
    try {
      const sample = createWorkflowSampleWorkspace();
      raw = JSON.stringify(sample);
      window.localStorage.setItem(PROCUREMENT_WORKSPACE_STORAGE_KEY, raw);
      window.localStorage.setItem('conmat_workflow_sample_seeded_v1', 'true');
    } catch {
      // ignore storage errors
    }
  }
  if (!raw) {
    empty.bankAccounts = createStarterBankAccounts('BRTC');
    return empty;
  }

  try {
    const workspace = JSON.parse(raw) as ProjectWorkspaceData;
    empty.companies = (workspace.companies || []).map(toCentralCompany);
    empty.projects = (workspace.projects || []).map((project) =>
      toProject(project, workspace.companies)
    );
    empty.merchants = (workspace.partners || [])
      .filter((partner) =>
        partner.source !== 'SITE_QUICK'
        && (partner.scope === 'GLOBAL' || partner.scope === undefined)
        && partner.isActive
      )
      .map(toMerchant);
    const primaryCode = empty.companies.find((c) => c.isPrimary)?.code || empty.companies[0]?.code || 'BRTC';
    empty.bankAccounts = createStarterBankAccounts(primaryCode);
  } catch {
    empty.bankAccounts = createStarterBankAccounts('BRTC');
    return empty;
  }

  return empty;
}

export function getCentralMasterDataStore(): CentralMasterDataStore {
  if (typeof window === 'undefined') return createEmptyCentralMasterData();

  const raw = window.localStorage.getItem(CENTRAL_MASTER_DATA_STORAGE_KEY);
  if (!raw) {
    const seeded = seedCentralMasterData();
    saveCentralMasterDataStore(seeded, 'central');
    return seeded;
  }

  try {
    return normalizeCentralMasterData(JSON.parse(raw) as Partial<CentralMasterDataStore>);
  } catch {
    throw new Error('ข้อมูลหลักศูนย์กลางในเครื่องเสียหาย ไม่สามารถอ่านข้อมูลได้');
  }
}

export function saveCentralMasterDataStore(
  store: CentralMasterDataStore,
  source: CentralMasterDataSource = 'central'
): CentralMasterDataStore {
  const normalized = normalizeCentralMasterData(store);
  if (typeof window === 'undefined') return normalized;

  try {
    window.localStorage.setItem(CENTRAL_MASTER_DATA_STORAGE_KEY, JSON.stringify(normalized));
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ';
    throw new Error(`บันทึกข้อมูลหลักศูนย์กลางไม่สำเร็จ: ${detail}`);
  }

  window.dispatchEvent(
    new CustomEvent<CentralMasterDataEventDetail>(UNIFIED_MASTER_DATA_EVENT, {
      detail: {
        source,
        snapshot: {
          projects: normalized.projects,
          merchants: normalized.merchants,
        },
        store: normalized,
      },
    })
  );
  window.dispatchEvent(
    new CustomEvent('btc_master_data_updated', {
      detail: normalized,
    })
  );
  if (source === 'fuel' || source === 'finance') {
    syncCentralMasterDataToProcurementWorkspace(normalized);
  }
  return normalized;
}

export function updateCentralMasterDataStore(
  updater: (current: CentralMasterDataStore) => CentralMasterDataStore,
  source: CentralMasterDataSource = 'central'
): CentralMasterDataStore {
  const current = getCentralMasterDataStore();
  return saveCentralMasterDataStore(updater(current), source);
}

export function syncProcurementWorkspaceToCentral(workspace: ProjectWorkspaceData): CentralMasterDataStore {
  const current = getCentralMasterDataStore();
  const workspaceProjects = (workspace.projects || []).map((project) => {
    const existing = current.projects.find(
      (item) => item.id === project.id || item.code === project.code
    );
    return toProject(project, workspace.companies, existing);
  });
  const fuelOnlyProjects = current.projects.filter(
    (project) =>
      project.id.startsWith('fuel-project-')
      && !workspaceProjects.some((item) => item.id === project.id || item.code === project.code)
  );
  const workspaceMerchants = (workspace.partners || [])
    .filter((partner) =>
      partner.source !== 'SITE_QUICK'
      && (partner.scope === 'GLOBAL' || partner.scope === undefined)
      && partner.isActive
    )
    .map(toMerchant);
  const next: CentralMasterDataStore = {
    ...current,
    companies: (workspace.companies || []).map(toCentralCompany),
    projects: [...fuelOnlyProjects, ...workspaceProjects],
    merchants: workspaceMerchants,
  };
  return saveCentralMasterDataStore(next, 'procurement');
}

export function syncFuelDatabaseToCentral(
  database: Database,
  source: CentralMasterDataSource = 'fuel'
): CentralMasterDataStore {
  const current = getCentralMasterDataStore();
  const primaryCompany = current.companies.find((c) => c.isPrimary && c.isActive !== false)
    || current.companies.find((c) => c.isActive !== false)
    || current.companies[0];
  const fallbackCode = primaryCompany?.code || 'BRTC';
  const fallbackName = primaryCompany?.name || 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด';

  const fuelProjects = database.projects.map((project, index) => {
    const targetId = project.sourceId || `fuel-project-${index}`;
    const existing = current.projects.find(
      (item) =>
        item.id === targetId
        || item.name === project["ชื่อโครงการ/ไซต์งาน"]
        || (project.รหัสโครงการ && item.code === project.รหัสโครงการ)
    );
    return {
      ...existing,
      id: existing?.id || targetId,
      code: project.รหัสโครงการ || existing?.code || `FUEL-${index + 1}`,
      name: project["ชื่อโครงการ/ไซต์งาน"],
      companyCode: project.companyCode || existing?.companyCode || fallbackCode,
      companyName: project.companyName || existing?.companyName || fallbackName,
      status: project.สถานะ === "ปิดโครงการแล้ว"
        ? "ปิดโครงการ" as const
        : "กำลังดำเนินงาน" as const,
    };
  });
  const fuelMerchants = database.merchants.map((merchant) => {
    const existing = current.merchants.find(
      (item) => item.id === merchant.IDผู้ค้า || item.name === merchant["ชื่อร้านค้า/ผู้ให้บริการ"]
    );
    return {
      ...existing,
      id: existing?.id || merchant.IDผู้ค้า,
      name: merchant["ชื่อร้านค้า/ผู้ให้บริการ"],
      branch: merchant.สาขา ?? existing?.branch,
      phone: merchant.ข้อมูลติดต่อ ?? existing?.phone,
      bankName: merchant.ธนาคาร ?? existing?.bankName,
      bankAccount: merchant.เลขบัญชี ?? existing?.bankAccount,
      accountName: merchant.ชื่อบัญชี ?? existing?.accountName,
    };
  });
  const nonFuelProjects = current.projects.filter(
    (project) =>
      !fuelProjects.some((item) => item.id === project.id || item.name === project.name)
  );
  const nonFuelMerchants = current.merchants.filter(
    (merchant) =>
      !fuelMerchants.some((item) => item.id === merchant.id || item.name === merchant.name)
  );
  const next: CentralMasterDataStore = {
    ...current,
    projects: [...nonFuelProjects, ...fuelProjects],
    merchants: [...nonFuelMerchants, ...fuelMerchants],
    tanks: database.tanks,
    vehicles: database.vehicles,
    drivers: database.drivers,
    mechanics: Array.isArray(database.mechanics) ? database.mechanics : current.mechanics,
    spareParts: Array.isArray(database.spareParts) ? database.spareParts : current.spareParts,
    users: database.users,
  };
  return saveCentralMasterDataStore(next, source);
}

export function syncFinanceMasterDataToCentral(
  store: {
    companies: MasterCompany[];
    projects: MasterProject[];
    bankAccounts: MasterBankAccount[];
    payees: MasterPayee[];
    expenseCategories: MasterExpenseCategory[];
  },
  source: CentralMasterDataSource = 'finance'
): CentralMasterDataStore {
  const current = getCentralMasterDataStore();
  const mappedProjects = store.projects.map((project) => {
    const company = store.companies.find(
      (item) => item.code.toUpperCase() === project.companyCode.toUpperCase()
    );
    const existing = current.projects.find(
      (item) => item.id === project.id || item.code === project.code
    );
    return {
      id: project.id,
      code: project.code,
      name: project.name,
      companyCode: project.companyCode,
      companyName: company?.name || existing?.companyName || project.companyCode,
      location: project.location ?? existing?.location,
      contractValue: project.contractValue ?? existing?.contractValue,
      startKm: project.startKm ?? existing?.startKm,
      endKm: project.endKm ?? existing?.endKm,
      startDate: project.startDate ?? existing?.startDate,
      endDate: project.endDate ?? existing?.endDate,
      status: project.status === 'completed'
        ? 'ปิดโครงการ' as const
        : 'กำลังดำเนินงาน' as const,
    };
  });
  const mappedMerchants = store.payees.map((payee) => ({
    id: payee.id,
    name: payee.name,
    taxId: payee.taxId,
    branch: payee.branch,
    address: payee.address,
    phone: payee.phone,
    bankName: payee.bankName,
    bankAccount: payee.bankAccount,
    bankBranch: payee.bankBranch,
    accountName: payee.accountHolderName,
  }));
  const next: CentralMasterDataStore = {
    ...current,
    companies: store.companies,
    projects: mappedProjects,
    merchants: mappedMerchants,
    bankAccounts: store.bankAccounts,
    expenseCategories: store.expenseCategories,
  };
  return saveCentralMasterDataStore(next, source);
}

function normalizeBankAccountDigits(value?: string): string {
  return (value || '').replace(/[\s-]/g, '').trim();
}

function mergePartnerBankAccounts(
  existingAccounts: PartnerMasterEntry['bankAccounts'],
  merchant: UnifiedMerchantMaster
): PartnerMasterEntry['bankAccounts'] {
  const incomingNo = normalizeBankAccountDigits(merchant.bankAccount);
  const existingList = Array.isArray(existingAccounts) ? existingAccounts : [];

  if (!incomingNo) {
    return existingList.length > 0 ? existingList : undefined;
  }

  if (existingList.length === 0) {
    return [
      {
        id: `${merchant.id}-bank`,
        bankName: merchant.bankName || '',
        bankBranch: merchant.bankBranch,
        accountNo: merchant.bankAccount!,
        accountName: merchant.accountName || merchant.name,
        isPrimary: true,
        matchesLegalName: true,
        isActive: true,
      },
    ];
  }

  const matchedIndex = existingList.findIndex(
    (acc) => normalizeBankAccountDigits(acc.accountNo) === incomingNo
  );

  if (matchedIndex >= 0) {
    return existingList.map((acc, idx) =>
      idx === matchedIndex
        ? {
            ...acc,
            bankName: merchant.bankName || acc.bankName,
            bankBranch: merchant.bankBranch ?? acc.bankBranch,
            accountName: merchant.accountName || acc.accountName,
            isActive: true,
          }
        : acc
    );
  }

  return [
    {
      id: `${merchant.id}-bank-${Date.now()}`,
      bankName: merchant.bankName || '',
      bankBranch: merchant.bankBranch,
      accountNo: merchant.bankAccount!,
      accountName: merchant.accountName || merchant.name,
      isPrimary: true,
      matchesLegalName: true,
      isActive: true,
    },
    ...existingList.map((acc) => ({ ...acc, isPrimary: false })),
  ];
}

export function syncCentralMasterDataToProcurementWorkspace(
  central: CentralMasterDataStore = getCentralMasterDataStore()
): ProjectWorkspaceData | null {
  if (typeof window === 'undefined') return null;

  const raw = window.localStorage.getItem(PROCUREMENT_WORKSPACE_STORAGE_KEY);
  if (!raw) return null;

  try {
    const workspace = JSON.parse(raw) as ProjectWorkspaceData;
    const nowIso = new Date().toISOString();
    const companies = central.companies.map((company) => {
      const sourceId = company.sharedSourceId
        || company.id.replace(/^procurement-company-/, '');
      const existing = (workspace.companies || []).find(
        (item) => item.id === sourceId
      );
      return {
        ...existing,
        id: sourceId,
        code: company.code,
        name: company.name,
        companyRole: company.isPrimary ? 'MAIN' as const : 'SUB' as const,
        branchCode: existing?.branchCode || '00000',
        branchLabel: company.branch,
        taxId: company.taxId,
        address: company.address,
        phone: company.phone,
        email: company.email,
        logoDataUrl: company.logoUrl,
        isDefault: company.isPrimary,
        isActive: company.isActive,
        createdAt: existing?.createdAt || company.createdAt || nowIso,
        updatedAt: existing?.updatedAt || nowIso,
      } as CompanyProfile;
    });

    const companyByCode = new Map(companies.map((company) => [company.code, company]));
    const projects = central.projects.map((project) => {
      const company = companyByCode.get(project.companyCode);
      const existing = (workspace.projects || []).find(
        (item) => item.id === project.id || item.code === project.code
      );
      return {
        ...existing,
        id: project.id,
        code: project.code,
        name: project.name,
        companyId: company?.id || existing?.companyId,
        companyName: company?.name || project.companyName,
        companyBranchCode: company?.branchCode || existing?.companyBranchCode,
        companyBranch: company?.branchLabel || existing?.companyBranch,
        companyTaxId: company?.taxId || existing?.companyTaxId,
        companyAddress: company?.address || existing?.companyAddress,
        companyPhone: company?.phone || existing?.companyPhone,
        companyEmail: company?.email || existing?.companyEmail,
        companyLogoUrl: company?.logoDataUrl || existing?.companyLogoUrl,
        budgetTotal: project.contractValue ?? existing?.budgetTotal ?? 0,
        startKm: project.startKm ?? existing?.startKm ?? '',
        endKm: project.endKm ?? existing?.endKm ?? '',
        startDate: project.startDate ?? existing?.startDate ?? '',
        endDate: project.endDate ?? existing?.endDate ?? '',
        status: project.status,
        isArchived: existing?.isArchived,
        archivedAt: existing?.archivedAt,
        createdAt: existing?.createdAt || nowIso,
      } as Project;
    });

    const siteQuickPartners = (workspace.partners || []).filter(
      (partner) => partner.source === 'SITE_QUICK'
    );
    const activeMerchantIds = new Set(central.merchants.map((m) => m.id));
    // Preserve inactive global partners deactivated in Procurement (they are excluded from central.merchants)
    const inactiveGlobalPartners = (workspace.partners || []).filter(
      (partner) =>
        partner.source !== 'SITE_QUICK' &&
        !partner.isActive &&
        !activeMerchantIds.has(partner.id)
    );

    const merchants = central.merchants.map((merchant) => {
      const existing = (workspace.partners || []).find(
        (partner) => partner.id === merchant.id
      );
      const bankAccounts = mergePartnerBankAccounts(existing?.bankAccounts, merchant);

      return {
        ...existing,
        id: merchant.id,
        scope: existing?.scope || 'GLOBAL',
        name: merchant.name,
        roles: existing?.roles && existing.roles.length > 0 ? existing.roles : ['SUPPLIER'],
        taxId: merchant.taxId ?? existing?.taxId,
        branchName: merchant.branch ?? existing?.branchName,
        address: merchant.address ?? existing?.address,
        phone: merchant.phone ?? existing?.phone,
        bankAccounts,
        isActive: true,
        source: existing?.source || 'MASTER',
        createdAt: existing?.createdAt || nowIso,
        updatedAt: existing?.updatedAt || nowIso,
      } as PartnerMasterEntry;
    });

    const nextPartners = [...merchants, ...inactiveGlobalPartners, ...siteQuickPartners];
    if (
      JSON.stringify(workspace.companies || []) === JSON.stringify(companies) &&
      JSON.stringify(workspace.projects || []) === JSON.stringify(projects) &&
      JSON.stringify(workspace.partners || []) === JSON.stringify(nextPartners)
    ) {
      return workspace;
    }

    const next: ProjectWorkspaceData = {
      ...workspace,
      companies,
      projects,
      partners: nextPartners,
    };
    window.localStorage.setItem(PROCUREMENT_WORKSPACE_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event('btc-swiftflow:procurement-workspace-updated'));
    return next;
  } catch {
    return null;
  }
}

export function getUnifiedMasterDataSnapshot(): UnifiedMasterDataSnapshot {
  const store = getCentralMasterDataStore();
  return {
    projects: store.projects,
    merchants: store.merchants,
  };
}

export function notifyUnifiedMasterDataUpdated(workspace: ProjectWorkspaceData): void {
  syncProcurementWorkspaceToCentral(workspace);
}
