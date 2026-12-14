/**
 * Converts a number to Thai Baht text representation
 * Example: 1250.50 -> "หนึ่งพันสองร้อยห้าสิบบาทห้าสิบสตางค์"
 */
export function numberToThaiBaht(amount: number | string | null | undefined): string {
  if (amount === null || amount === undefined || amount === '') return 'ศูนย์บาทถ้วน';
  
  const num = typeof amount === 'string' ? parseFloat(amount.replace(/,/g, '')) : amount;
  if (isNaN(num) || num === 0) return 'ศูนย์บาทถ้วน';

  const isNegative = num < 0;
  const absNum = Math.abs(num);

  const NUMBERS = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
  const UNITS = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน', 'ล้าน'];

  const toThaiInt = (nStr: string): string => {
    let text = '';
    const len = nStr.length;
    for (let i = 0; i < len; i++) {
      const digit = parseInt(nStr[len - 1 - i], 10);
      const unitIndex = i % 6;

      if (digit === 0) continue;

      let word = NUMBERS[digit];
      const unit = UNITS[unitIndex];

      if (unitIndex === 1 && digit === 1) word = '';
      else if (unitIndex === 1 && digit === 2) word = 'ยี่';
      else if (unitIndex === 0 && digit === 1 && len > 1 && nStr[len - 2] !== '0') word = 'เอ็ด';

      text = word + unit + text;

      if (unitIndex === 0 && i > 0 && i !== len - 1) {
        text = 'ล้าน' + text;
      }
    }
    return text;
  };

  const [bahtStr, satangStr = '00'] = absNum.toFixed(2).split('.');
  const baht = parseInt(bahtStr, 10);
  const satang = parseInt(satangStr.substring(0, 2), 10);

  let result = '';
  if (baht === 0) {
    result = '';
  } else {
    // Break up millions if large
    if (bahtStr.length > 6) {
      const millions = bahtStr.substring(0, bahtStr.length - 6);
      const remain = bahtStr.substring(bahtStr.length - 6);
      result = toThaiInt(millions) + 'ล้าน' + toThaiInt(remain) + 'บาท';
    } else {
      result = toThaiInt(bahtStr) + 'บาท';
    }
  }

  if (satang > 0) {
    if (result === '') result = 'ศูนย์บาท';
    result += toThaiInt(satangStr) + 'สตางค์';
  } else {
    result += 'ถ้วน';
  }

  result = result.replace('หนึ่งสิบ', 'สิบ');
  result = result.replace('สองสิบ', 'ยี่สิบ');

  return (isNegative ? 'ลบ' : '') + result;
}

import { CompanyThemeColor } from '../types';
import {
  CompanyThemePreset,
  UNCONFIGURED_COMPANY_PLACEHOLDER,
  findMasterCompany,
  getCompanyThemePreset,
  getPrimaryMasterCompany,
  resolveCompanyThemeForValue
} from '../services/masterDataService';

export interface CompanyHeaderInfo {
  name: string;
  fullName: string;
  nameEn?: string;
  branch?: string;
  address: string;
  taxId: string;
  phone: string;
  email?: string;
  logoUrl?: string;
  logoText: string;
  themeColor: CompanyThemeColor;
}

function toCompanyHeaderInfo(c: ReturnType<typeof findMasterCompany>): CompanyHeaderInfo {
  const theme = getCompanyThemePreset(c.themeColor, c.code);
  return {
    name: c.code || c.name,
    fullName: c.name,
    nameEn: c.nameEn,
    branch: c.branch || 'สำนักงานใหญ่',
    address: c.address || '-',
    taxId: c.taxId || '-',
    phone: c.phone || '-',
    email: c.email,
    logoUrl: c.logoUrl,
    logoText: (c.code || c.name).slice(0, 6),
    themeColor: theme.key
  };
}

export const COMPANY_PROFILES: Record<string, CompanyHeaderInfo> = {
  'DEFAULT': toCompanyHeaderInfo(UNCONFIGURED_COMPANY_PLACEHOLDER)
};

export function getCompanyProfile(companyCode?: string): CompanyHeaderInfo {
  if (!companyCode) {
    return toCompanyHeaderInfo(getPrimaryMasterCompany());
  }
  return toCompanyHeaderInfo(findMasterCompany(companyCode));
}

export function getCompanyDocumentTheme(companyCodeOrName?: string): CompanyThemePreset {
  return resolveCompanyThemeForValue(companyCodeOrName);
}
