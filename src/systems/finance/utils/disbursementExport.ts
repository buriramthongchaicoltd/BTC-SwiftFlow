import { Disbursement, Transaction } from '../types';
import { tryParseToIsoYmd } from '../services/btcFlowWorkspaceService';

export type ExportDatePreset = 'all' | 'today' | 'this_month' | 'last_month' | 'this_year';
export type DisbursementDateField = 'entryDate' | 'dueDate' | 'paymentDate';

export interface NormalizedExportItem {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export function csvCell(val: string | number | undefined | null): string {
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : '0';
  const s = String(val ?? '').replace(/\r\n|\r|\n/g, ' ').replace(/"/g, '""');
  return `"${s}"`;
}

export function getLocalTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function getDatePresetRange(preset: ExportDatePreset): { startDate: string; endDate: string } {
  const toLocalYmd = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();

  if (preset === 'all') {
    return { startDate: '', endDate: '' };
  }
  if (preset === 'today') {
    const today = toLocalYmd(now);
    return { startDate: today, endDate: today };
  }
  if (preset === 'this_month') {
    return {
      startDate: toLocalYmd(new Date(year, month, 1)),
      endDate: toLocalYmd(new Date(year, month + 1, 0))
    };
  }
  if (preset === 'last_month') {
    return {
      startDate: toLocalYmd(new Date(year, month - 1, 1)),
      endDate: toLocalYmd(new Date(year, month, 0))
    };
  }
  return {
    startDate: `${year}-01-01`,
    endDate: `${year}-12-31`
  };
}

export function getMonthPresetRange(monthValue: string): { startDate: string; endDate: string } {
  const match = monthValue.match(/^(\d{4})-(\d{2})$/);
  if (!match) return { startDate: '', endDate: '' };
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  if (!Number.isFinite(year) || monthIdx < 0 || monthIdx > 11) return { startDate: '', endDate: '' };
  const lastDay = new Date(year, monthIdx + 1, 0).getDate();
  return {
    startDate: `${year}-${String(monthIdx + 1).padStart(2, '0')}-01`,
    endDate: `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  };
}

export function buildExportRangeTag(startDate: string, endDate: string): string {
  if (startDate || endDate) {
    return `_${startDate || 'start'}_to_${endDate || 'end'}`;
  }
  return `_${getLocalTodayIso()}`;
}

export function isIsoDateInRange(
  rawDate: string | undefined,
  startDate: string,
  endDate: string
): boolean {
  if (startDate && endDate && startDate > endDate) return false;
  if (!startDate && !endDate) return true;
  const isoDate = tryParseToIsoYmd(rawDate);
  if (!isoDate) return false;
  if (startDate && isoDate < startDate) return false;
  if (endDate && isoDate > endDate) return false;
  return true;
}

export function getNormalizedDisbursementItems(d: Disbursement): NormalizedExportItem[] {
  if (d.items && d.items.length > 0) {
    return d.items.map(item => {
      const qty = item.quantity && item.quantity !== 0 ? item.quantity : 1;
      const amt = Number.isFinite(Number(item.amount)) ? Number(item.amount) : 0;
      const unitPrice =
        item.unitPrice !== undefined && item.unitPrice !== null && (item.unitPrice !== 0 || amt === 0)
          ? Number(item.unitPrice)
          : Number((amt / qty).toFixed(2));
      return {
        description: item.description || '',
        quantity: qty,
        unitPrice,
        amount: amt
      };
    });
  }
  return [{
    description: d.expenseType || '',
    quantity: 1,
    unitPrice: Number(d.totalAmount || 0),
    amount: Number(d.totalAmount || 0)
  }];
}

export function getDisbursementDateByField(d: Disbursement, field: DisbursementDateField): string | undefined {
  if (field === 'paymentDate') return d.paymentDate;
  if (field === 'dueDate') return d.dueDate;
  return d.entryDate;
}

export function filterDisbursementsByDateRange(
  list: Disbursement[],
  dateField: DisbursementDateField,
  startDate: string,
  endDate: string
): Disbursement[] {
  if (startDate && endDate && startDate > endDate) return [];
  if (!startDate && !endDate) return list;
  return list.filter(d => isIsoDateInRange(getDisbursementDateByField(d, dateField), startDate, endDate));
}

export function filterTransactionsByDateRange(
  list: Transaction[],
  startDate: string,
  endDate: string
): Transaction[] {
  if (startDate && endDate && startDate > endDate) return [];
  if (!startDate && !endDate) return list;
  return list.filter(t => isIsoDateInRange(t.isoDate || t.date, startDate, endDate));
}
