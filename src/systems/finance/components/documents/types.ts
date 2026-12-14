import { numberToThaiBaht } from '../../utils/thaiBahtText';
import { formatThaiDateDisplay } from '../../services/btcFlowWorkspaceService';
import {
  UNCONFIGURED_COMPANY_PLACEHOLDER,
  findMasterCompany,
  getMasterDataStore
} from '../../services/masterDataService';

import { getCentralMasterDataStore } from '../../../../integrations/sharedMasterData';

export interface CompanyInfo {
  name: string;
  nameEn?: string;
  branch?: string;
  branchCode?: string;
  address: string;
  taxId: string;
  phone: string;
  email?: string;
  logoText?: string;
  logo?: string;
  signatory?: string;
}

export const DEFAULT_COMPANY_INFO: CompanyInfo = {
  name: UNCONFIGURED_COMPANY_PLACEHOLDER.name,
  nameEn: UNCONFIGURED_COMPANY_PLACEHOLDER.nameEn,
  branch: UNCONFIGURED_COMPANY_PLACEHOLDER.branch,
  address: UNCONFIGURED_COMPANY_PLACEHOLDER.address,
  taxId: UNCONFIGURED_COMPANY_PLACEHOLDER.taxId,
  phone: UNCONFIGURED_COMPANY_PLACEHOLDER.phone,
  email: UNCONFIGURED_COMPANY_PLACEHOLDER.email,
  logoText: UNCONFIGURED_COMPANY_PLACEHOLDER.code,
  logo: UNCONFIGURED_COMPANY_PLACEHOLDER.logoUrl
};

export interface CompanyLike {
  name: string;
  nameEn?: string;
  branch?: string;
  branchLabel?: string;
  branchCode?: string;
  address?: string;
  taxId?: string;
  phone?: string;
  email?: string;
  code?: string;
  logoUrl?: string;
  logoDataUrl?: string;
  signatory?: string;
}

export function toDocumentCompanyInfo(company: CompanyLike): CompanyInfo {
  const branch = company.branch || company.branchLabel || (company.branchCode ? `สาขา ${company.branchCode}` : 'สำนักงานใหญ่');
  return {
    name: company.name,
    nameEn: company.nameEn,
    branch,
    branchCode: company.branchCode,
    address: company.address || '-',
    taxId: company.taxId || '-',
    phone: company.phone || '-',
    email: company.email,
    logoText: (company.code || company.name || 'CO').slice(0, 6),
    logo: company.logoDataUrl || company.logoUrl,
    signatory: company.signatory
  };
}

export function getDocumentCompanyInfo(companyKey?: string): CompanyInfo {
  const matched = findMasterCompany(companyKey);
  if (matched.id !== UNCONFIGURED_COMPANY_PLACEHOLDER.id) {
    return toDocumentCompanyInfo(matched);
  }
  const central = getCentralMasterDataStore();
  if (central.companies.length > 0) {
    const keyLower = (companyKey || '').trim().toLowerCase();
    const centralMatch = keyLower
      ? central.companies.find(
          c =>
            c.code.toLowerCase() === keyLower ||
            c.name.toLowerCase() === keyLower ||
            c.name.toLowerCase().includes(keyLower)
        )
      : undefined;
    const picked =
      centralMatch ||
      central.companies.find(c => c.isPrimary && c.isActive !== false) ||
      central.companies.find(c => c.isActive !== false) ||
      central.companies[0];
    if (picked) {
      return toDocumentCompanyInfo(picked);
    }
  }
  return toDocumentCompanyInfo(matched);
}

export function getAllDocumentCompanies(): Record<string, CompanyInfo> {
  const store = getMasterDataStore();
  const map: Record<string, CompanyInfo> = {};
  store.companies.forEach(c => {
    map[c.code] = toDocumentCompanyInfo(c);
  });
  return map;
}

export const GROUP_COMPANIES_INFO: Record<string, CompanyInfo> = {};

export function thaiBahtText(val: number | string | null | undefined): string {
  return numberToThaiBaht(val);
}

export function fmtNum(val: number | null | undefined): string {
  if (val === null || val === undefined || isNaN(val)) return '0.00';
  return val.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatDocDate(raw?: string | null, emptyFallback = '-'): string {
  return formatThaiDateDisplay(raw || '', emptyFallback);
}
