import { MasterBankAccount, MasterCompany } from '../types';
import { detectDelimiter, parseCSVLine, parseMoney } from './csvParser';
import { normalizeThaiText } from './payeeCsvParser';

export interface ParsedBankAccountRow {
  rowKey: string;
  rawLabel: string;
  accountName: string;
  bankName: string;
  accountNumber: string;
  branch?: string;
  accountType: MasterBankAccount['accountType'];
  companyCode: string;
  openingBalance?: number;
  totalInflow?: number;
  totalOutflow?: number;
  snapshotBalance?: number;
  snapshotAsOf?: string;
  hasSummarySnapshot: boolean;
}

export interface ParsedBankAccountCSVResult {
  accounts: ParsedBankAccountRow[];
  totalDataLines: number;
  skippedInvalidRows: number;
  duplicateInFileCount: number;
  detectedFormat: 'bank_summary' | 'master_export';
}

export interface BankAccountUpsertDiffItem {
  rowKey: string;
  action: 'add' | 'update' | 'unchanged' | 'skip';
  changedFields: string[];
  existingId?: string;
}

export interface BankAccountUpsertResult {
  added: number;
  updated: number;
  unchanged: number;
  skipped: number;
  total: number;
  result: MasterBankAccount[];
  addedNumbers: string[];
  updatedNumbers: string[];
  diffs: Record<string, BankAccountUpsertDiffItem>;
}

export const BANK_ACCOUNT_TYPE_OPTIONS: MasterBankAccount['accountType'][] = [
  'ออมทรัพย์',
  'กระแสรายวัน (OD)',
  'กองทุนเปิด (KTSV / ตลาดเงิน)',
  'เงินสดย่อย',
  'อื่นๆ'
];

export const STANDARD_BANK_NAME_OPTIONS: string[] = [
  'ธนาคารกรุงไทย (KTB)',
  'ธนาคารกรุงเทพ (BBL)',
  'ธนาคารกสิกรไทย (KBANK)',
  'ธนาคารไทยพาณิชย์ (SCB)',
  'ธนาคารกรุงศรีอยุธยา (BAY)',
  'ธนาคารทหารไทยธนชาต (TTB)',
  'ธนาคารออมสิน (GSB)',
  'ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร (BAAC)',
  'เงินสด / เงินสดย่อย'
];

export function normalizeBankAccountDigits(val?: string): string {
  return String(val || '').replace(/[^0-9]/g, '');
}

function bankAccountDigitsMatch(a?: string, b?: string): boolean {
  const da = normalizeBankAccountDigits(a);
  const db = normalizeBankAccountDigits(b);
  if (!da || !db) return false;
  if (da === db) return true;
  // Support 10-digit vs 11-digit with leading zero (e.g. 0308-2-00548-9 vs 308-2-00548-9)
  const trimA = da.replace(/^0+/, '');
  const trimB = db.replace(/^0+/, '');
  return trimA.length >= 9 && trimA === trimB;
}

function extractAccountNumber(text: string): string {
  const clean = normalizeThaiText(text);
  const hyphenMatch = clean.match(/\b(\d{3,4}-\d{1,2}-\d{4,6}-\d{1})\b/);
  if (hyphenMatch) return hyphenMatch[1];
  const compactMatch = clean.match(/\b(\d{10,12})\b/);
  if (compactMatch) return compactMatch[1];
  return '';
}

function detectBankName(text: string): string {
  const upper = text.toUpperCase();
  if (upper.includes('KTB') || text.includes('กรุงไทย')) return 'ธนาคารกรุงไทย (KTB)';
  if (upper.includes('BBL') || text.includes('กรุงเทพ')) return 'ธนาคารกรุงเทพ (BBL)';
  if (upper.includes('KBANK') || text.includes('กสิกร')) return 'ธนาคารกสิกรไทย (KBANK)';
  if (upper.includes('SCB') || text.includes('ไทยพาณิชย์')) return 'ธนาคารไทยพาณิชย์ (SCB)';
  if (upper.includes('BAY') || text.includes('กรุงศรี')) return 'ธนาคารกรุงศรีอยุธยา (BAY)';
  if (upper.includes('TTB') || upper.includes('TMB') || text.includes('ทหารไทย')) {
    return 'ธนาคารทหารไทยธนชาต (TTB)';
  }
  if (upper.includes('GSB') || text.includes('ออมสิน')) return 'ธนาคารออมสิน (GSB)';
  if (upper.includes('BAAC') || text.includes('ธ.ก.ส')) {
    return 'ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร (BAAC)';
  }
  if (text.includes('เงินสด')) return 'เงินสด / เงินสดย่อย';
  return 'ธนาคารพาณิชย์';
}

function detectAccountType(text: string): MasterBankAccount['accountType'] {
  const upper = text.toUpperCase();
  if (upper.includes('KTSV') || text.includes('กองทุน') || text.includes('ตลาดเงิน')) {
    return 'กองทุนเปิด (KTSV / ตลาดเงิน)';
  }
  if (upper.includes('OD') || text.includes('กระแสรายวัน') || /\bCA\b/.test(upper)) {
    return 'กระแสรายวัน (OD)';
  }
  if (text.includes('เงินสดย่อย') || upper.includes('PETTY')) {
    return 'เงินสดย่อย';
  }
  if (text.includes('ออมทรัพย์') || /\bSA\b/.test(upper) || upper.includes('SAVING')) {
    return 'ออมทรัพย์';
  }
  return 'อื่นๆ';
}

function detectCompanyCodeFromLabel(
  text: string,
  companies: MasterCompany[],
  fallbackCompanyCode = 'BTC'
): string {
  const clean = normalizeThaiText(text);
  const upper = clean.toUpperCase();
  const lower = clean.toLowerCase();

  // Sort longer company codes first so BTC-PC / BTCP / TBTC always match before BTC
  const sortedByCodeLen = [...companies].sort(
    (a, b) => (b.code || '').trim().length - (a.code || '').trim().length
  );
  for (const comp of sortedByCodeLen) {
    const code = (comp.code || '').trim().toUpperCase();
    if (!code) continue;
    const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const tokenRegex = new RegExp(`(^|[\\s(/\\-])${escaped}($|[\\s)/])`, 'i');
    if (tokenRegex.test(upper)) {
      return code;
    }
  }

  // Match by registered full/partial Thai company name (longest first)
  const sortedByNameLen = [...companies].sort(
    (a, b) => (b.name || '').trim().length - (a.name || '').trim().length
  );
  for (const comp of sortedByNameLen) {
    const name = normalizeThaiText(comp.name || '').toLowerCase();
    if (name && lower.includes(name)) {
      return comp.code.trim().toUpperCase();
    }
  }

  // Built-in legacy Thai keywords fallback (longest specific forms first)
  if (/\bBTC-PC\b/i.test(upper) || lower.includes('บีทีซี-พีซี') || lower.includes('บีทีซี พีซี')) {
    return 'BTC-PC';
  }
  if (/\bBTCP\b/i.test(upper) || lower.includes('บีทีซีพี')) {
    return 'BTCP';
  }
  if (/\bTBTC\b/i.test(upper) || lower.includes('ทีบีทีซี')) {
    return 'TBTC';
  }
  if (/\bBTC\b/i.test(upper) || lower.includes('บุรีรัมย์ธงชัยก่อสร้าง')) {
    return 'BTC';
  }

  return fallbackCompanyCode;
}

function buildConciseAccountName(
  rawLabel: string,
  accountNumber: string,
  bankName: string,
  companyCode: string,
  accountType: MasterBankAccount['accountType']
): string {
  const clean = normalizeThaiText(rawLabel);

  // Extract concise ledger prefix if present: e.g. "308-0-60049-5 KTB BTC SA", "0308-2-00548-9 KTB BTC KTSV"
  const shortTagMatch = clean.match(
    /^(\d{3,4}-\d{1,2}-\d{4,6}-\d{1}\s+(?:KTB|BBL|KBANK|SCB|BAY|TTB|GSB)\s+[A-Z0-9-]+\s+(?:SA|CA|OD|KTSV))\b/i
  );
  if (shortTagMatch) {
    return normalizeThaiText(shortTagMatch[1]);
  }

  // Fallback: remove trailing bank/entity boilerplate after account tag if short version is still descriptive
  const bankShortMatch = bankName.match(/\(([A-Z]+)\)/);
  const bankShort = bankShortMatch ? bankShortMatch[1] : bankName;
  const typeTag =
    accountType === 'กองทุนเปิด (KTSV / ตลาดเงิน)'
      ? 'KTSV'
      : accountType === 'กระแสรายวัน (OD)'
        ? 'OD'
        : accountType === 'ออมทรัพย์'
          ? 'SA'
          : '';

  if (accountNumber && bankShort && companyCode) {
    return [accountNumber, bankShort, companyCode, typeTag].filter(Boolean).join(' ');
  }

  return clean;
}

function isInvalidOrPlaceholderAccountRow(rawLabel: string, col1: string): boolean {
  const a = normalizeThaiText(rawLabel).toUpperCase();
  const b = normalizeThaiText(col1).toUpperCase();
  if (!a || a === '-' || a === '--' || a === '#N/A' || a === 'N/A' || a === '#REF!' || a === '#VALUE!') {
    return true;
  }
  if (!a && (b === '#N/A' || b === 'N/A')) return true;
  return false;
}

function parseOptionalMoney(rawVal: string): number | undefined {
  const clean = normalizeThaiText(rawVal);
  if (!clean || clean === '-' || clean.toUpperCase() === '#N/A' || clean.toUpperCase() === 'N/A') {
    return undefined;
  }
  if (!/\d/.test(clean)) return undefined;
  return parseMoney(clean);
}

export function parseBankAccountsCSV(
  csvText: string,
  companies: MasterCompany[] = [],
  defaultCompanyCode = 'BTC'
): ParsedBankAccountCSVResult {
  let cleanText = csvText;
  if (cleanText.charCodeAt(0) === 0xfeff) {
    cleanText = cleanText.slice(1);
  }

  const delimiter = detectDelimiter(cleanText);
  const lines = cleanText.split(/\r?\n/);

  let detectedFormat: 'bank_summary' | 'master_export' = 'bank_summary';
  let colMap = {
    accountName: 0,
    opening: 1,
    inflow: 2,
    outflow: 3,
    currentBalance: 4,
    companyCode: -1,
    bankName: -1,
    accountNumber: -1,
    accountType: -1,
    branch: -1,
    snapshotAsOf: -1
  };
  let startIndex = 0;

  for (let h = 0; h < Math.min(5, lines.length); h++) {
    const rawLine = lines[h].trim();
    if (!rawLine) continue;
    const headers = parseCSVLine(rawLine, delimiter).map(c => normalizeThaiText(c).toLowerCase());
    const looksLikeSummaryHeader = headers.some(
      c =>
        c.includes('ชื่อบัญชี') ||
        c.includes('ยอดเริ่มต้น') ||
        c.includes('ยอดรับรวม') ||
        c.includes('ยอดจ่ายรวม') ||
        c.includes('ยอดคงเหลือปัจจุบัน')
    );
    const looksLikeMasterHeader = headers.some(
      c =>
        c === 'ชื่อเรียกบัญชี' ||
        c === 'เลขที่บัญชี' ||
        c === 'ธนาคาร' ||
        c === 'ประเภทบัญชี' ||
        c === 'account_name' ||
        c === 'account_number'
    );

    if (looksLikeMasterHeader && !headers.some(c => c.includes('ยอดเริ่มต้น') || c.includes('ยอดรับรวม'))) {
      detectedFormat = 'master_export';
      colMap = {
        accountName: -1,
        opening: -1,
        inflow: -1,
        outflow: -1,
        currentBalance: -1,
        companyCode: -1,
        bankName: -1,
        accountNumber: -1,
        accountType: -1,
        branch: -1,
        snapshotAsOf: -1
      };
      headers.forEach((col, idx) => {
        if (col === 'บริษัท' || col === 'company' || col === 'company_code') {
          colMap.companyCode = idx;
        } else if (col === 'ชื่อเรียกบัญชี' || col === 'ชื่อบัญชี' || col === 'account_name') {
          colMap.accountName = idx;
        } else if (col === 'ธนาคาร' || col === 'bank' || col === 'bank_name') {
          colMap.bankName = idx;
        } else if (col === 'เลขที่บัญชี' || col === 'account_number') {
          colMap.accountNumber = idx;
        } else if (col === 'ประเภทบัญชี' || col === 'account_type') {
          colMap.accountType = idx;
        } else if (col === 'สาขา' || col === 'branch') {
          colMap.branch = idx;
        } else if (col === 'ยอดคงเหลืออ้างอิง' || col === 'snapshot_balance') {
          colMap.currentBalance = idx;
        } else if (col === 'วันเวลาอ้างอิง' || col === 'snapshot_as_of') {
          colMap.snapshotAsOf = idx;
        }
      });
      startIndex = h + 1;
      break;
    }

    if (looksLikeSummaryHeader) {
      detectedFormat = 'bank_summary';
      colMap = {
        accountName: -1,
        opening: -1,
        inflow: -1,
        outflow: -1,
        currentBalance: -1,
        companyCode: -1,
        bankName: -1,
        accountNumber: -1,
        accountType: -1,
        branch: -1,
        snapshotAsOf: -1
      };
      headers.forEach((col, idx) => {
        if (col.includes('ชื่อบัญชี') || col.includes('ชื่อเรียกบัญชี')) {
          if (colMap.accountName === -1) colMap.accountName = idx;
        } else if (col.includes('ยอดเริ่มต้น') || col.includes('ยอดยกมา')) {
          colMap.opening = idx;
        } else if (col.includes('ยอดรับรวม') || col.includes('เงินเข้า')) {
          colMap.inflow = idx;
        } else if (col.includes('ยอดจ่ายรวม') || col.includes('เงินออก')) {
          colMap.outflow = idx;
        } else if (col.includes('ยอดคงเหลือปัจจุบัน') || col === 'คงเหลือ') {
          if (colMap.currentBalance === -1) colMap.currentBalance = idx;
        } else if (col === 'บริษัท') {
          colMap.companyCode = idx;
        } else if (col === 'ธนาคาร') {
          colMap.bankName = idx;
        } else if (col === 'เลขที่บัญชี') {
          colMap.accountNumber = idx;
        } else if (col === 'ประเภทบัญชี') {
          colMap.accountType = idx;
        } else if (col === 'สาขา') {
          colMap.branch = idx;
        }
      });
      if (colMap.accountName === -1) colMap.accountName = 0;
      startIndex = h + 1;
      break;
    }
  }

  const accounts: ParsedBankAccountRow[] = [];
  const seenAccountDigits = new Set<string>();
  const seenNames = new Set<string>();
  let totalDataLines = 0;
  let skippedInvalidRows = 0;
  let duplicateInFileCount = 0;

  for (let i = startIndex; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine || !rawLine.trim()) continue;
    totalDataLines++;

    const cols = parseCSVLine(rawLine, delimiter);
    const getCol = (idx: number) => (idx >= 0 && idx < cols.length ? normalizeThaiText(cols[idx]) : '');

    const rawAccountName = getCol(colMap.accountName);
    const col1 = getCol(1);
    const rawNumberCol = getCol(colMap.accountNumber);

    if (isInvalidOrPlaceholderAccountRow(rawAccountName, col1) && !rawNumberCol) {
      skippedInvalidRows++;
      continue;
    }

    const combinedText = [rawAccountName, getCol(colMap.bankName), rawNumberCol, getCol(colMap.accountType)]
      .filter(Boolean)
      .join(' ');

    const accountNumber = rawNumberCol || extractAccountNumber(combinedText);
    const bankName = getCol(colMap.bankName) || detectBankName(combinedText);
    const accountType: MasterBankAccount['accountType'] =
      (BANK_ACCOUNT_TYPE_OPTIONS.find(t => t === getCol(colMap.accountType)) as MasterBankAccount['accountType']) ||
      detectAccountType(combinedText);
    const rawCompanyCol = getCol(colMap.companyCode);
    const companyCode = rawCompanyCol
      ? detectCompanyCodeFromLabel(
          rawCompanyCol,
          companies,
          /^[A-Za-z0-9-]+$/.test(rawCompanyCol.trim()) ? rawCompanyCol.trim().toUpperCase() : defaultCompanyCode
        )
      : detectCompanyCodeFromLabel(combinedText, companies, defaultCompanyCode);
    const branch = getCol(colMap.branch) || undefined;

    const cleanDisplayName =
      detectedFormat === 'master_export' && rawAccountName
        ? rawAccountName
        : buildConciseAccountName(rawAccountName, accountNumber, bankName, companyCode, accountType);

    const normDigits = normalizeBankAccountDigits(accountNumber);
    const normName = cleanDisplayName.toLowerCase();

    if (normDigits) {
      const trimZeroDigits = normDigits.replace(/^0+/, '');
      if (seenAccountDigits.has(normDigits) || (trimZeroDigits.length >= 9 && seenAccountDigits.has(trimZeroDigits))) {
        duplicateInFileCount++;
        continue;
      }
      seenAccountDigits.add(normDigits);
      if (trimZeroDigits.length >= 9) seenAccountDigits.add(trimZeroDigits);
    } else if (seenNames.has(normName)) {
      duplicateInFileCount++;
      continue;
    }
    seenNames.add(normName);

    const openingBalance = parseOptionalMoney(getCol(colMap.opening));
    const totalInflow = parseOptionalMoney(getCol(colMap.inflow));
    const totalOutflow = parseOptionalMoney(getCol(colMap.outflow));
    const currentBalance = parseOptionalMoney(getCol(colMap.currentBalance));

    // Capture any extra date/time note placed in unnamed trailing columns (e.g. "20/11/2569", "16:15 น")
    const extraTokens: string[] = [];
    const maxMapped = Math.max(
      colMap.accountName,
      colMap.opening,
      colMap.inflow,
      colMap.outflow,
      colMap.currentBalance,
      colMap.companyCode,
      colMap.bankName,
      colMap.accountNumber,
      colMap.accountType,
      colMap.branch
    );
    for (let cIdx = maxMapped + 1; cIdx < cols.length; cIdx++) {
      const val = normalizeThaiText(cols[cIdx]);
      if (val && val !== '-' && val.toUpperCase() !== '#N/A') {
        extraTokens.push(val);
      }
    }

    const explicitSnapshotAsOf = getCol(colMap.snapshotAsOf);
    const resolvedRowSnapshotAsOf =
      explicitSnapshotAsOf || (extraTokens.length > 0 ? extraTokens.join(' ') : undefined);
    const hasSummarySnapshot = currentBalance !== undefined || openingBalance !== undefined;
    const rowKey = normDigits ? `num_${normDigits}` : `name_${normName}_${i}`;

    accounts.push({
      rowKey,
      rawLabel: rawAccountName || cleanDisplayName,
      accountName: cleanDisplayName,
      bankName,
      accountNumber,
      branch,
      accountType,
      companyCode,
      openingBalance,
      totalInflow,
      totalOutflow,
      snapshotBalance: currentBalance,
      snapshotAsOf: resolvedRowSnapshotAsOf,
      hasSummarySnapshot
    });
  }

  // Merge split sheet-level date/time note (e.g. row 1 has "20/11/2569", row 2 has "16:15 น")
  if (detectedFormat === 'bank_summary' && accounts.length > 0) {
    const notes = accounts.map(a => (a.snapshotAsOf || '').trim()).filter(Boolean);
    const dateNotes = Array.from(new Set(notes.filter(n => /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(n))));
    const timeNotes = Array.from(new Set(notes.filter(n => /^\d{1,2}:\d{2}(\s*น\.?)?$/i.test(n))));
    if (
      notes.length > 0 &&
      notes.length <= 2 &&
      dateNotes.length === 1 &&
      timeNotes.length <= 1 &&
      notes.every(n => dateNotes.includes(n) || timeNotes.includes(n))
    ) {
      const combinedAsOf = [dateNotes[0], timeNotes[0]].filter(Boolean).join(' ');
      accounts.forEach(a => {
        if (a.hasSummarySnapshot) {
          a.snapshotAsOf = combinedAsOf;
        }
      });
    }
  }

  return {
    accounts,
    totalDataLines,
    skippedInvalidRows,
    duplicateInFileCount,
    detectedFormat
  };
}

export function upsertBankAccounts(
  currentBanks: MasterBankAccount[],
  incomingRows: ParsedBankAccountRow[],
  options?: {
    selectedKeys?: Set<string>;
    updateExisting?: boolean;
    saveSnapshotBalance?: boolean;
    overrideMap?: Record<
      string,
      Partial<Pick<ParsedBankAccountRow, 'accountName' | 'bankName' | 'accountNumber' | 'accountType' | 'companyCode'>>
    >;
  }
): BankAccountUpsertResult {
  const selectedKeys = options?.selectedKeys;
  const updateExisting = options?.updateExisting !== false;
  const saveSnapshotBalance = options?.saveSnapshotBalance !== false;
  const overrideMap = options?.overrideMap || {};

  const result: MasterBankAccount[] = [...currentBanks];
  const diffs: Record<string, BankAccountUpsertDiffItem> = {};
  const addedNumbers: string[] = [];
  const updatedNumbers: string[] = [];

  let added = 0;
  let updated = 0;
  let unchanged = 0;
  let skipped = 0;
  const todayStr = new Date().toISOString().slice(0, 10);

  for (const row of incomingRows) {
    const ov = overrideMap[row.rowKey] || {};
    const effName = normalizeThaiText(ov.accountName ?? row.accountName);
    const effBank = normalizeThaiText(ov.bankName ?? row.bankName);
    const effNumber = normalizeThaiText(ov.accountNumber ?? row.accountNumber);
    const effType = ov.accountType ?? row.accountType;
    const effCompany = (ov.companyCode ?? row.companyCode).trim().toUpperCase() || 'BTC';

    if (selectedKeys && !selectedKeys.has(row.rowKey)) {
      skipped++;
      diffs[row.rowKey] = {
        rowKey: row.rowKey,
        action: 'skip',
        changedFields: []
      };
      continue;
    }

    const matchIndex = result.findIndex(existing => {
      const existingAccNumber = existing.accountNumber || extractAccountNumber(existing.accountName);
      if (effNumber && existingAccNumber && bankAccountDigitsMatch(existingAccNumber, effNumber)) {
        return true;
      }
      return (
        existing.accountName.replace(/\s+/g, ' ').trim().toLowerCase() === effName.toLowerCase()
      );
    });

    const nextSnapshotBal =
      saveSnapshotBalance && row.snapshotBalance !== undefined ? row.snapshotBalance : undefined;
    const nextSnapshotAsOf =
      saveSnapshotBalance && row.snapshotAsOf ? row.snapshotAsOf : undefined;

    if (matchIndex !== -1) {
      const existing = result[matchIndex];
      if (!updateExisting) {
        unchanged++;
        diffs[row.rowKey] = {
          rowKey: row.rowKey,
          action: 'unchanged',
          changedFields: [],
          existingId: existing.id
        };
        continue;
      }

      const merged: MasterBankAccount = {
        ...existing,
        accountName: effName || existing.accountName,
        bankName: effBank || existing.bankName,
        accountNumber: effNumber || existing.accountNumber,
        branch: row.branch || existing.branch,
        accountType: effType || existing.accountType,
        companyCode: effCompany || existing.companyCode,
        snapshotBalance: nextSnapshotBal !== undefined ? nextSnapshotBal : existing.snapshotBalance,
        snapshotAsOf: nextSnapshotAsOf || existing.snapshotAsOf,
        isActive: existing.isActive !== false,
        updatedAt: todayStr
      };

      const changedFields: string[] = [];
      if (existing.accountName !== merged.accountName) changedFields.push('ชื่อบัญชี');
      if (existing.bankName !== merged.bankName) changedFields.push('ธนาคาร');
      if (existing.accountNumber !== merged.accountNumber) changedFields.push('เลขที่บัญชี');
      if (existing.accountType !== merged.accountType) changedFields.push('ประเภท');
      if ((existing.companyCode || '').toUpperCase() !== (merged.companyCode || '').toUpperCase()) {
        changedFields.push('บริษัท');
      }
      if ((existing.branch || '') !== (merged.branch || '')) changedFields.push('สาขา');
      if (
        saveSnapshotBalance &&
        nextSnapshotBal !== undefined &&
        existing.snapshotBalance !== merged.snapshotBalance
      ) {
        changedFields.push('ยอดคงเหลืออ้างอิง');
      }
      if (
        saveSnapshotBalance &&
        nextSnapshotAsOf &&
        (existing.snapshotAsOf || '') !== (merged.snapshotAsOf || '')
      ) {
        changedFields.push('วันเวลาอ้างอิง');
      }

      if (changedFields.length > 0) {
        result[matchIndex] = merged;
        updated++;
        updatedNumbers.push(merged.accountNumber || merged.accountName);
        diffs[row.rowKey] = {
          rowKey: row.rowKey,
          action: 'update',
          changedFields,
          existingId: existing.id
        };
      } else {
        unchanged++;
        diffs[row.rowKey] = {
          rowKey: row.rowKey,
          action: 'unchanged',
          changedFields: [],
          existingId: existing.id
        };
      }
    } else {
      const slug = normalizeBankAccountDigits(effNumber) || `row${added + 1}`;
      const newAccount: MasterBankAccount = {
        id: `bank-csv-${slug}-${Date.now().toString(36)}-${added}`,
        accountName: effName,
        bankName: effBank,
        accountNumber: effNumber,
        branch: row.branch,
        accountType: effType,
        companyCode: effCompany,
        snapshotBalance: nextSnapshotBal,
        snapshotAsOf: nextSnapshotAsOf,
        isActive: true,
        createdAt: todayStr,
        updatedAt: todayStr
      };
      result.push(newAccount);
      added++;
      addedNumbers.push(newAccount.accountNumber || newAccount.accountName);
      diffs[row.rowKey] = {
        rowKey: row.rowKey,
        action: 'add',
        changedFields: ['บัญชีใหม่']
      };
    }
  }

  return {
    added,
    updated,
    unchanged,
    skipped,
    total: added + updated + unchanged,
    result,
    addedNumbers,
    updatedNumbers,
    diffs
  };
}
