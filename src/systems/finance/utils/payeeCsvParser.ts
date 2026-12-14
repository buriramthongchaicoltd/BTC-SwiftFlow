import { MasterPayee } from '../types';
import { detectDelimiter, parseCSVLine } from './csvParser';

export interface ParsedPayeeCSVResult {
  payees: MasterPayee[];
  totalDataLines: number;
  skippedEmptyRows: number;
  skippedBannerRows: number;
  mismatchedNameCount: number;
  withBankAccountCount: number;
}

export interface PayeeUpsertResult {
  added: number;
  updated: number;
  unchanged: number;
  total: number;
  result: MasterPayee[];
  addedCodes: string[];
  updatedCodes: string[];
}

/**
 * ลดความผิดพลาดจากการพิมพ์สระ/วรรณยุกต์ภาษาไทยซ้ำติดกัน เช่น กรุุงไทย -> กรุงไทย, สุุดารัตน์ -> สุดารัตน์
 * และยุบช่องว่างส่วนเกินให้เหลือ 1 ช่อง
 */
export function normalizeThaiText(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/([\u0E31\u0E34-\u0E3A\u0E47-\u0E4E])\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizePayeeBankName(raw?: string | null): string | undefined {
  const clean = normalizeThaiText(raw);
  if (!clean || clean === '-' || /^\.+$/.test(clean)) return undefined;

  const compact = clean.replace(/\s+/g, '');
  if (compact === 'กรุงเทพ') return 'ธนาคารกรุงเทพ';
  if (compact === 'กสิกรไทย') return 'ธนาคารกสิกรไทย';
  if (compact === 'กรุงไทย') return 'ธนาคารกรุงไทย';
  if (compact === 'ไทยพาณิชย์') return 'ธนาคารไทยพาณิชย์';
  if (compact === 'กรุงศรี' || compact === 'กรุงศรีอยุธยา') return 'ธนาคารกรุงศรีอยุธยา';
  if (compact === 'ทหารไทย' || compact === 'ทีทีบี' || compact.toUpperCase() === 'TTB') {
    return 'ธนาคารทหารไทยธนชาต (TTB)';
  }
  if (compact === 'ออมสิน') return 'ธนาคารออมสิน';
  if (compact === 'ยูโอบี' || compact.includes('ยูไนเต็ดโอเวอร์ซีส์')) {
    return 'ธนาคารยูโอบี (UOB)';
  }

  return clean;
}

function normalizeBranch(raw?: string | null): string | undefined {
  const clean = normalizeThaiText(raw);
  if (!clean || clean === '-' || /^\.+$/.test(clean)) return undefined;
  return clean;
}

function inferCategoryFromCode(code?: string, extraTag?: string): string {
  const c = (code || '').trim();
  if (c.startsWith('000-')) return 'บริษัทในเครือ / ผู้บริหาร';
  if (c.startsWith('100-')) return 'หน่วยงานราชการ / รัฐวิสาหกิจ';
  if (c.startsWith('101-')) return 'นิติบุคคล / บริษัทบริการ';
  if (c.startsWith('102-')) return 'บุคคลธรรมดา / ผู้รับเหมา / ช่าง';
  if (c.startsWith('103-')) return 'ร้านค้าวัสดุ / อะไหล่ / คู่ค้า';
  if (c.startsWith('111-') || c.startsWith('120-') || c.startsWith('121-') || c.startsWith('130-')) {
    return 'บัญชีคุมภายใน / พนักงาน / เงินสด';
  }
  if (c.startsWith('131-') || c.startsWith('992-')) {
    return 'คู่ค้านอกระบบ Express / อื่นๆ';
  }
  if (extraTag && (extraTag.includes('ผู้รับเหมา') || extraTag.includes('ช่าง'))) {
    return 'บุคคลธรรมดา / ผู้รับเหมา / ช่าง';
  }
  return 'ร้านค้าวัสดุ / คู่ค้า';
}

export function isSystemAutoPayeeCode(code?: string | null): boolean {
  const trimmed = (code || '').trim();
  if (!trimmed) return true;
  return /^(?:PAY|SYS)-\d+$/i.test(trimmed);
}

export function generateNextPayeeCode(
  existingPayees: Array<Pick<MasterPayee, 'code'>>,
  extraUsedCodes?: Iterable<string>
): string {
  const usedCodes = new Set<string>();
  let maxSeq = 0;

  const inspectCode = (raw?: string | null) => {
    const upper = (raw || '').trim().toUpperCase();
    if (!upper) return;
    usedCodes.add(upper);
    const match = upper.match(/^PAY-(\d+)$/);
    if (match) {
      const seq = Number(match[1]);
      if (!Number.isNaN(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  };

  existingPayees.forEach(p => inspectCode(p.code));
  if (extraUsedCodes) {
    for (const c of extraUsedCodes) {
      inspectCode(c);
    }
  }

  let nextSeq = maxSeq + 1;
  let candidate = `PAY-${String(nextSeq).padStart(4, '0')}`;
  while (usedCodes.has(candidate)) {
    nextSeq += 1;
    candidate = `PAY-${String(nextSeq).padStart(4, '0')}`;
  }
  return candidate;
}

const PAYMENT_OR_EXPENSE_TAGS = new Set([
  'เงินสด',
  'เช็คเงินสด',
  'เงินสดย่อย',
  'ขนส่ง',
  'สำหรับคุม excel',
  'น้ำมันเตา',
  'วัสดุสิ้นเปลือง',
  'กล่องกระดาษ',
  'กรวยจราจร',
  'ณาปนกิจศพ',
  'ฌาปนกิจศพ'
]);

function isPaymentOrExpenseAnnotation(rawTag: string): boolean {
  const unwrapped = rawTag.replace(/^\((.+)\)$/, '$1').trim().toLowerCase();
  if (!unwrapped) return false;
  if (PAYMENT_OR_EXPENSE_TAGS.has(unwrapped)) return true;
  if (unwrapped.startsWith('ค่า') || unwrapped.startsWith('จำหน่าย')) return true;
  return false;
}

function buildCombinedPayeeName(
  rawHolder: string,
  rawShopOrTag: string
): {
  displayName: string;
  accountHolderName: string;
  shopName?: string;
  annotationTag?: string;
  isMismatched: boolean;
} {
  const holder = normalizeThaiText(rawHolder);
  const shopOrTag = normalizeThaiText(rawShopOrTag);

  if (!shopOrTag) {
    return {
      displayName: holder,
      accountHolderName: holder,
      isMismatched: false
    };
  }

  const unwrappedTag = shopOrTag.replace(/^\((.+)\)$/, '$1').trim();

  // กรณีที่เป็น Tag การจ่ายเงินหรือหมวดค่าใช้จ่าย เช่น เงินสด, เช็คเงินสด, ค่าทราย, ค่าอะไหล่
  if (isPaymentOrExpenseAnnotation(shopOrTag) || unwrappedTag === 'ผู้รับเหมา') {
    const cleanHolder = holder
      .replace(/\(\s*เงินสด\s*\)/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const baseHolder = cleanHolder || holder;
    const alreadyHasTag = baseHolder.toLowerCase().includes(unwrappedTag.toLowerCase());
    return {
      displayName: alreadyHasTag ? baseHolder : `${baseHolder} (${unwrappedTag})`,
      accountHolderName: baseHolder,
      shopName: unwrappedTag === 'ผู้รับเหมา' ? 'ผู้รับเหมา' : undefined,
      annotationTag: unwrappedTag,
      isMismatched: unwrappedTag === 'ผู้รับเหมา'
    };
  }

  // กรณีชื่อร้านค้า / ช่าง / ผู้รับเหมา ไม่ตรงกับชื่อหน้าสมุดบัญชี
  if (holder.toLowerCase() === shopOrTag.toLowerCase()) {
    return {
      displayName: holder,
      accountHolderName: holder,
      shopName: shopOrTag,
      isMismatched: false
    };
  }

  return {
    displayName: `${shopOrTag} (บัญชี: ${holder})`,
    accountHolderName: holder,
    shopName: shopOrTag,
    isMismatched: true
  };
}

function extractPhoneAndNotes(
  contactRaw: string,
  remarkRaw: string,
  annotationTag?: string
): { phone?: string; notes?: string } {
  const contact = normalizeThaiText(contactRaw);
  const remark = normalizeThaiText(remarkRaw);

  let phone: string | undefined;
  let remainingContact = contact;

  const phoneMatches = contact.match(/0\d{1,2}[-\s]?\d{3}[-\s]?\d{3,4}/g);
  if (phoneMatches && phoneMatches.length > 0) {
    phone = phoneMatches.map(p => p.trim()).join(', ');
    remainingContact = normalizeThaiText(
      contact.replace(/0\d{1,2}[-\s]?\d{3}[-\s]?\d{3,4}/g, '').replace(/^[,/\s-]+|[,/\s-]+$/g, '')
    );
  }

  const noteParts = [remark, remainingContact, annotationTag && !remark.includes(annotationTag) ? annotationTag : '']
    .map(s => s.trim())
    .filter(Boolean);

  const uniqueNotes = Array.from(new Set(noteParts));
  return {
    phone,
    notes: uniqueNotes.length > 0 ? uniqueNotes.join(' · ') : undefined
  };
}

export function parsePayeesCSV(csvText: string): ParsedPayeeCSVResult {
  let cleanText = csvText;
  if (cleanText.charCodeAt(0) === 0xfeff) {
    cleanText = cleanText.slice(1);
  }

  const delimiter = detectDelimiter(cleanText);
  const lines = cleanText.split(/\r?\n/);

  // Default column indices matching "ข้อมูลร้านค้า_ผู้รับเหมา - ร้านค้า_ผู้รับเหมา.csv" (12 columns)
  let colMap = {
    combinedLabel: 0,
    code: 1,
    accountHolder: 2,
    shopName: 3,
    remark: 4,
    whtName: 5,
    bankName: 6,
    transferFee: 7,
    bankBranch: 8,
    bankAccount: 9,
    accountType: 10,
    contact: 11,
    taxId: -1
  };

  let startIndex = 0;

  // Dynamic header scan (first 5 lines)
  for (let h = 0; h < Math.min(5, lines.length); h++) {
    const rawLine = lines[h].trim();
    if (!rawLine) continue;
    const headerCols = parseCSVLine(rawLine, delimiter).map(c => normalizeThaiText(c).toLowerCase());

    const hasCode = headerCols.some(c => c === 'รหัส' || c.includes('รหัส'));
    const hasNameOrBank = headerCols.some(
      c =>
        c.includes('ชื่อ บัญชี') ||
        c.includes('ชื่อบัญชี') ||
        c.includes('ชื่อคู่ค้า') ||
        c.includes('ธนาคาร') ||
        c.includes('เลข/บัญชี') ||
        c.includes('เลขบัญชี')
    );

    if (hasCode || hasNameOrBank) {
      // Detect whether this is the standard 12-column sheet or a simpler generic payee sheet
      const mapped = {
        combinedLabel: -1,
        code: -1,
        accountHolder: -1,
        shopName: -1,
        remark: -1,
        whtName: -1,
        bankName: -1,
        transferFee: -1,
        bankBranch: -1,
        bankAccount: -1,
        accountType: -1,
        contact: -1,
        taxId: -1
      };

      headerCols.forEach((col, idx) => {
        if (col.includes('เลือกเจ้าหนี้')) {
          mapped.combinedLabel = idx;
        } else if (col === 'รหัส' || col === 'รหัสคู่ค้า' || col.includes('code')) {
          mapped.code = idx;
        } else if (
          col.includes('ชื่อ บริษัท') ||
          col.includes('ร้านค้า') ||
          col.includes('ผู้รับเหมา')
        ) {
          if (mapped.shopName === -1) mapped.shopName = idx;
        } else if (
          col.includes('ชื่อ บัญชี') ||
          col.includes('หน้าสมุด') ||
          (col.includes('ชื่อบัญชี') && !col.includes('ไม่ตรง'))
        ) {
          if (mapped.accountHolder === -1) mapped.accountHolder = idx;
        } else if (col.includes('ชื่อคู่ค้า') || col.includes('ผู้รับเงิน') || col === 'name') {
          if (mapped.accountHolder === -1) mapped.accountHolder = idx;
        } else if (col.includes('หมายเหตุ') || col.includes('remark') || col.includes('note')) {
          if (mapped.remark === -1) mapped.remark = idx;
        } else if (col.includes('wht') || col.includes('หัก ณ ที่จ่าย')) {
          if (mapped.whtName === -1) mapped.whtName = idx;
        } else if (col.includes('เลขผู้เสียภาษี') || col.includes('tax')) {
          if (mapped.taxId === -1) mapped.taxId = idx;
        } else if (col === 'ธนาคาร' || col.includes('bank')) {
          if (mapped.bankName === -1) mapped.bankName = idx;
        } else if (col.includes('ค่าธรรมเนียม') || col.includes('fee')) {
          if (mapped.transferFee === -1) mapped.transferFee = idx;
        } else if (col.includes('สาขา') || col.includes('branch')) {
          if (mapped.bankBranch === -1) mapped.bankBranch = idx;
        } else if (col.includes('เลข/บัญชี') || col.includes('เลขที่บัญชี') || col.includes('เลขบัญชี')) {
          if (mapped.bankAccount === -1) mapped.bankAccount = idx;
        } else if (col.includes('ประเภทบัญชี')) {
          if (mapped.accountType === -1) mapped.accountType = idx;
        } else if (col.includes('ข้อมูลติดต่อ') || col.includes('เบอร์โทร') || col.includes('phone')) {
          if (mapped.contact === -1) mapped.contact = idx;
        }
      });

      if (mapped.accountHolder !== -1 || mapped.bankName !== -1 || mapped.bankAccount !== -1) {
        colMap = mapped;
        startIndex = h + 1;
        break;
      }
    }
  }

  const payees: MasterPayee[] = [];
  let totalDataLines = 0;
  let skippedEmptyRows = 0;
  let skippedBannerRows = 0;
  let mismatchedNameCount = 0;
  let withBankAccountCount = 0;
  const nowDate = new Date().toISOString().slice(0, 10);

  for (let i = startIndex; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine || !rawLine.trim()) continue;
    totalDataLines++;

    const cols = parseCSVLine(rawLine, delimiter);
    const getCol = (idx: number) => (idx >= 0 && idx < cols.length ? normalizeThaiText(cols[idx]) : '');

    const code = getCol(colMap.code);
    let rawAccountHolder = getCol(colMap.accountHolder);
    const rawShopName = getCol(colMap.shopName);

    // Fallback to column 0 if accountHolder empty but combinedLabel exists with code stripped
    if (!rawAccountHolder && colMap.combinedLabel >= 0) {
      const col0 = getCol(colMap.combinedLabel);
      if (col0 && code && col0.startsWith(code)) {
        rawAccountHolder = normalizeThaiText(col0.slice(code.length));
      }
    }

    // Skip section banner rows (e.g. "ตั้งแต่รายการด้านล่างนี้ไม่มีในระบบ EXPRESS...")
    if (
      code.startsWith('ตั้งแต่รายการด้านล่าง') ||
      rawAccountHolder.startsWith('ตั้งแต่รายการด้านล่าง')
    ) {
      skippedBannerRows++;
      continue;
    }

    // Skip blank separator lines or code-only placeholder rows with no payee name
    if (!rawAccountHolder && !rawShopName) {
      skippedEmptyRows++;
      continue;
    }

    const combined = buildCombinedPayeeName(rawAccountHolder || rawShopName, rawShopName);
    if (!combined.displayName) {
      skippedEmptyRows++;
      continue;
    }

    const bankName = normalizePayeeBankName(getCol(colMap.bankName));
    const bankBranch = normalizeBranch(getCol(colMap.bankBranch));
    const bankAccountRaw = getCol(colMap.bankAccount);
    const bankAccount = bankAccountRaw && bankAccountRaw !== '-' ? bankAccountRaw : undefined;
    const accountType = normalizeBranch(getCol(colMap.accountType));
    const transferFee = normalizeBranch(getCol(colMap.transferFee));
    const whtName = normalizeBranch(getCol(colMap.whtName));
    const taxId = normalizeBranch(getCol(colMap.taxId));
    const { phone, notes } = extractPhoneAndNotes(
      getCol(colMap.contact),
      getCol(colMap.remark),
      combined.annotationTag
    );

    if (combined.isMismatched) mismatchedNameCount++;
    if (bankAccount) withBankAccountCount++;

    const safeIdKey = (code || `row-${i}`).replace(/[^a-zA-Z0-9_-]/g, '-');
    const inferredCategory = inferCategoryFromCode(code, combined.shopName || combined.annotationTag);
    const inferredEntityType: 'individual' | 'juristic' =
      (code || '').trim().startsWith('102-') || inferredCategory.includes('บุคคลธรรมดา')
        ? 'individual'
        : 'juristic';

    payees.push({
      id: `payee-csv-${safeIdKey}-${i}`,
      code: code || undefined,
      name: combined.displayName,
      accountHolderName: combined.accountHolderName || undefined,
      shopName: combined.shopName,
      taxId,
      entityType: inferredEntityType,
      branch: 'สำนักงานใหญ่',
      bankName,
      bankAccount,
      bankBranch,
      accountType,
      transferFee,
      whtName,
      phone,
      notes,
      category: inferredCategory,
      isActive: true,
      updatedAt: nowDate
    });
  }

  return {
    payees,
    totalDataLines,
    skippedEmptyRows,
    skippedBannerRows,
    mismatchedNameCount,
    withBankAccountCount
  };
}

/**
 * Smart Upsert: จับคู่ด้วย `code` ก่อน (ป้องกันร้าน/รหัส Express ชนกัน)
 * หากไม่มีรหัสจึงจับคู่ด้วยชื่อ + เลขที่บัญชี
 */
export function upsertPayees(
  currentPayees: MasterPayee[],
  incomingPayees: MasterPayee[]
): PayeeUpsertResult {
  const result: MasterPayee[] = [...currentPayees];
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  const addedCodes: string[] = [];
  const updatedCodes: string[] = [];

  for (const incoming of incomingPayees) {
    let matchIndex = -1;

    // 1. Match by code
    if (incoming.code && incoming.code.trim()) {
      const targetCode = incoming.code.trim().toLowerCase();
      matchIndex = result.findIndex(
        p => p.code && p.code.trim().toLowerCase() === targetCode
      );
    }

    // 2. Fallback match by exact name ONLY when incoming has no code OR existing has no/system-auto code
    // (prevents colliding two distinct Express codes that share the same display name, while upgrading PAY-xxxx -> Express code)
    if (matchIndex === -1) {
      const targetName = incoming.name.trim().toLowerCase();
      matchIndex = result.findIndex(
        p =>
          (!incoming.code || isSystemAutoPayeeCode(p.code)) &&
          p.name.trim().toLowerCase() === targetName
      );
    }

    // 3. Fallback match by accountHolderName + bankAccount when incoming has no code OR existing has no/system-auto code
    if (matchIndex === -1 && incoming.accountHolderName && incoming.bankAccount) {
      const holder = incoming.accountHolderName.trim().toLowerCase();
      const acc = incoming.bankAccount.replace(/[\s-]/g, '');
      if (acc) {
        matchIndex = result.findIndex(
          p =>
            (!incoming.code || isSystemAutoPayeeCode(p.code)) &&
            (p.accountHolderName || p.name).trim().toLowerCase() === holder &&
            (p.bankAccount || '').replace(/[\s-]/g, '') === acc
        );
      }
    }

    if (matchIndex !== -1) {
      const existing = result[matchIndex];
      const sameCode = (existing.code || '').trim().toLowerCase() === (incoming.code || '').trim().toLowerCase();
      const merged: MasterPayee = {
        ...existing,
        code: incoming.code || existing.code,
        name: incoming.name,
        accountHolderName: incoming.accountHolderName || existing.accountHolderName,
        shopName: incoming.shopName ?? existing.shopName,
        taxId: incoming.taxId || existing.taxId,
        address: incoming.address || existing.address,
        branch: incoming.branch || existing.branch,
        entityType: existing.entityType || incoming.entityType,
        bankName: incoming.bankName || existing.bankName,
        bankAccount: incoming.bankAccount || existing.bankAccount,
        bankBranch: incoming.bankBranch || existing.bankBranch,
        accountType: incoming.accountType || existing.accountType,
        transferFee: incoming.transferFee || existing.transferFee,
        whtName: incoming.whtName || existing.whtName,
        phone: incoming.phone || existing.phone,
        notes: incoming.notes || existing.notes,
        category: sameCode ? (existing.category || incoming.category) : (incoming.category || existing.category),
        isActive: existing.isActive !== false,
        updatedAt: incoming.updatedAt || new Date().toISOString().slice(0, 10)
      };

      const changed =
        existing.name !== merged.name ||
        existing.code !== merged.code ||
        existing.accountHolderName !== merged.accountHolderName ||
        existing.shopName !== merged.shopName ||
        existing.bankName !== merged.bankName ||
        existing.bankAccount !== merged.bankAccount ||
        existing.bankBranch !== merged.bankBranch ||
        existing.accountType !== merged.accountType ||
        existing.transferFee !== merged.transferFee ||
        existing.whtName !== merged.whtName ||
        existing.phone !== merged.phone ||
        existing.notes !== merged.notes ||
        existing.category !== merged.category ||
        existing.taxId !== merged.taxId ||
        existing.address !== merged.address ||
        existing.branch !== merged.branch ||
        existing.entityType !== merged.entityType;

      if (changed) {
        result[matchIndex] = merged;
        updated++;
        updatedCodes.push(merged.code || merged.name);
      } else {
        unchanged++;
      }
    } else {
      result.push({
        ...incoming,
        id: incoming.id || `payee-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      });
      added++;
      addedCodes.push(incoming.code || incoming.name);
    }
  }

  return {
    added,
    updated,
    unchanged,
    total: incomingPayees.length,
    result,
    addedCodes,
    updatedCodes
  };
}
