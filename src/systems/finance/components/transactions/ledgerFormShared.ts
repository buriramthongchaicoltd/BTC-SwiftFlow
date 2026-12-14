import { MasterProject } from '../../types';
import { STANDARD_EXPENSE_CATEGORIES } from '../../utils/accounting';
import { findMasterProject } from '../../services/masterDataService';

export const EXPENSE_ONLY_CATEGORIES: string[] = [
  ...STANDARD_EXPENSE_CATEGORIES,
  'ค่าธรรมเนียมธนาคารและดอกเบี้ย'
];

export const INCOME_ONLY_CATEGORIES: string[] = [
  'รับค่างวดงานก่อสร้างทางหลวง',
  'รับค่างวดงานตามสัญญา',
  'รับเงินวางตั๋วสัญญาใช้เงิน (P/N)',
  'เงินให้กู้ยืม / คืนเงินยืมระหว่างกิจการ',
  'ดอกเบี้ยรับ & ผลตอบแทนเงินฝาก',
  'รายได้จากการขายเศษวัสดุ / เครื่องจักรเก่า',
  'รายได้เบ็ดเตล็ดอื่น'
];

export function parseToIsoDate(dateStr?: string): string {
  if (!dateStr) return new Date().toISOString().split('T')[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return dateStr;
  }
  if (dateStr.includes('/')) {
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      const d = parts[0].padStart(2, '0');
      const m = parts[1].padStart(2, '0');
      let y = parseInt(parts[2], 10);
      if (y < 100) {
        y = y >= 40 ? 2500 + y - 543 : 2000 + y;
      } else if (y > 2400) {
        y -= 543;
      }
      return `${y}-${m}-${d}`;
    }
  }
  return new Date().toISOString().split('T')[0];
}

export function formatThaiDateFromIso(isoDate: string): string | null {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return null;
  const [y, m, d] = parts;
  const yearNum = parseInt(y, 10);
  if (isNaN(yearNum)) return null;
  const thaiYear = yearNum + 543;
  return `${d}/${m}/${thaiYear}`;
}

export function formatMasterProjectLabel(p: { name: string; code?: string }): string {
  return p.code ? `${p.name} (${p.code})` : p.name;
}

export function getScopedProjectsForCompany(
  masterProjects: MasterProject[],
  selectedCompanyCode: string,
  suggestionProjects: string[],
  fallbackProjectsList: string[]
): string[] {
  if (!selectedCompanyCode) return [];
  const ownMasterProjects = masterProjects
    .filter(p => p.status === 'active' && p.companyCode.toUpperCase() === selectedCompanyCode.toUpperCase())
    .map(formatMasterProjectLabel);

  const otherCompanyProjects = new Set(
    masterProjects
      .filter(p => p.companyCode.toUpperCase() !== selectedCompanyCode.toUpperCase())
      .map(p => formatMasterProjectLabel(p).toLowerCase())
  );

  const historicalFallback = (suggestionProjects.length > 0 ? suggestionProjects : fallbackProjectsList).filter(
    p => p && !otherCompanyProjects.has(p.trim().toLowerCase())
  );

  return Array.from(new Set([...ownMasterProjects, ...historicalFallback]));
}

export function matchProjectForCompany(
  masterProjects: MasterProject[],
  projStr: string,
  targetCode: string,
  scopedProjects: string[]
): string {
  const ownMaster = masterProjects.filter(
    p => p.status === 'active' && p.companyCode.toUpperCase() === targetCode.toUpperCase()
  );
  const matchedMaster = findMasterProject(ownMaster, projStr);
  if (matchedMaster) return formatMasterProjectLabel(matchedMaster);

  const clean = (projStr || '').trim().toLowerCase();
  if (clean) {
    const candidate = scopedProjects.find(p => p.toLowerCase() === clean || p.toLowerCase().includes(clean));
    if (candidate) return candidate;
  }
  return projStr || '';
}
