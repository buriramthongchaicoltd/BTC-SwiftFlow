import { ExpenseCategoryKind, MasterExpenseCategory } from '../types';
import { STANDARD_EXPENSE_CATEGORIES, NON_PL_BALANCE_SHEET_CATEGORIES } from './accounting';

export const EXPENSE_PARENT_CATEGORY_OPTIONS: string[] = [
  ...STANDARD_EXPENSE_CATEGORIES,
  'ค่าธรรมเนียมธนาคารและดอกเบี้ย',
  ...NON_PL_BALANCE_SHEET_CATEGORIES.filter(c => c !== 'โอนเงินระหว่างบัญชี')
];

export interface ParsedExpenseCategoryRow {
  rowKey: string;
  rawLabel: string;
  cleanName: string;
  code: string;
  hasExplicitCode: boolean;
  codeHint?: string;
  parentCategory: string;
  kind: ExpenseCategoryKind;
  defaultWhtRate?: number;
  defaultVatRate?: number;
  confidence: 'high' | 'review';
  taxRuleNote?: string;
  aliases: string[];
  notes?: string;
}

export interface ParsedExpenseCategoriesCsvResult {
  rows: ParsedExpenseCategoryRow[];
  totalRawLines: number;
  duplicateInFileCount: number;
  skippedEmptyCount: number;
  expenseCount: number;
  boqCount: number;
  internalCount: number;
  reviewCount: number;
}

export interface ExpenseCategoryUpsertDiff {
  rowKey: string;
  action: 'add' | 'update' | 'unchanged' | 'skip';
  changedFields: string[];
  assignedCode?: string;
}

export interface ExpenseCategoryUpsertResult {
  added: number;
  updated: number;
  unchanged: number;
  skipped: number;
  result: MasterExpenseCategory[];
  diffs: Record<string, ExpenseCategoryUpsertDiff>;
}

const KNOWN_TYPO_FIXES: Array<[RegExp, string]> = [
  [/^จ่ายนชำระ\s+/u, 'จ่ายชำระ '],
  [/อบรมสัมนา/gu, 'อบรมสัมมนา']
];

export function cleanExpenseCategoryLabel(raw: string): string {
  let s = (raw || '')
    .replace(/\uFEFF/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [pattern, replacement] of KNOWN_TYPO_FIXES) {
    s = s.replace(pattern, replacement);
  }
  return s.replace(/\s+/g, ' ').trim();
}

export function normalizeExpenseCategoryKey(value?: string): string {
  if (!value) return '';
  return cleanExpenseCategoryLabel(value)
    .toLowerCase()
    .replace(/^จ่ายชำระหนี้\s+/, 'จ่ายชำระหนี้ ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse a single CSV line safely supporting RFC-4180 quotes
 */
function parseCsvRow(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result.map(cell => cell.trim());
}

/**
 * Rule-based classifier compliant with Thai Financial Reporting Standards (TFRS for NPAEs)
 * and the Thai Revenue Code (ประมวลรัษฎากร: ท.ป.4/2528 WHT, ม.81/82 VAT, ม.65 ตรี Non-deductible/CapEx).
 */
export function classifyExpenseCategory(cleanName: string): {
  kind: ExpenseCategoryKind;
  parentCategory: string;
  defaultWhtRate?: number;
  defaultVatRate?: number;
  codeHint?: string;
  confidence: 'high' | 'review';
  taxRuleNote?: string;
} {
  const lower = cleanName.toLowerCase();

  // 1. BOQ numbered work items (e.g. "1.10 งาน ...", "6.3(7.4) งาน ...", "8.2.1 ...", "9 งาน ค่าใช้จ่ายพิเศษ")
  // Also standalone English BOQ item like "งาน PLAIN CONCRETE SLAB WITH SAWED JOINT"
  const boqPrefixMatch = cleanName.match(/^(\d+(?:\.\d+)*(?:\([^)]+\))?)\s*(?:งาน|TYPE|RETAINING|NEW\s+JERSEY|อุปกรณ์)/i);
  const isEnglishRoadworkBoq = /^งาน\s+[A-Z0-9\s().-]+$/i.test(cleanName);

  if (boqPrefixMatch || isEnglishRoadworkBoq) {
    const codeHint = boqPrefixMatch ? `BOQ-${boqPrefixMatch[1]}` : 'BOQ-SLAB';
    if (lower.includes('ไฟฟ้า')) {
      return {
        kind: 'boq',
        parentCategory: 'สาธารณูปโภค',
        defaultWhtRate: 0,
        defaultVatRate: 0.07,
        codeHint,
        confidence: 'high',
        taxRuleNote: 'งานไฟฟ้าในหมวด 9 (สาธารณูปโภค) — กรณีจ้างผู้รับเหมาเดินไฟให้หัก WHT 3%'
      };
    }
    if (lower.includes('ค่าเช่าเครื่องมือ') || lower.includes('ค่าเช่า จัดหา')) {
      const isPureRental = lower.includes('ค่าเช่าเครื่องมือ');
      return {
        kind: 'boq',
        parentCategory: 'ค่าเช่าเครื่องจักรและอุปกรณ์',
        defaultWhtRate: isPureRental ? 0.05 : 0.03,
        defaultVatRate: 0.07,
        codeHint,
        confidence: isPureRental ? 'high' : 'review',
        taxRuleNote: isPureRental
          ? 'ท.ป.4/2528 ข้อ 6: ค่าเช่าทรัพย์สิน/เครื่องมือ หัก WHT 5% + VAT 7%'
          : 'หากเช่าสำนักงานชั่วคราวหัก WHT 5% · หากจ้างก่อสร้างสำนักงานชั่วคราวหัก WHT 3%'
      };
    }
    if (lower.includes('ค่าใช้จ่าย') || lower.includes('ป้าย')) {
      return {
        kind: 'boq',
        parentCategory: 'ทั่วไป',
        defaultWhtRate: 0.03,
        defaultVatRate: 0.07,
        codeHint,
        confidence: 'review',
        taxRuleNote: 'รายการหมวด 9 (ค่าใช้จ่ายพิเศษ/ป้ายโครงการ) — ตรวจ WHT 3% หากเป็นค่าจ้างทำของ'
      };
    }
    return {
      kind: 'boq',
      parentCategory: 'ค่าผลงานผู้รับเหมา',
      defaultWhtRate: 0.03,
      defaultVatRate: 0.07,
      codeHint,
      confidence: 'high',
      taxRuleNote: 'งาน BOQ (จ้างผู้รับเหมาหัก WHT 3% · หากบริษัทซื้อวัสดุมาทำเองให้เลือกหมวดวัสดุ)'
    };
  }

  // 2. Balance Sheet / Internal Treasury / Deposits / Fixed Assets / Payroll Clearing
  // (TFRS & ม.65 ตรี: ห้ามนำไปหักเป็นค่าใช้จ่ายในงบกำไรขาดทุน P&L)
  if (lower.includes('คืนค่าประกันผลงาน')) {
    return {
      kind: 'expense',
      parentCategory: 'คืนประกันผลงานผู้รับเหมา',
      defaultWhtRate: 0,
      defaultVatRate: 0,
      confidence: 'high',
      taxRuleNote: 'คืนเงินประกันผลงาน (Retention) ไม่หัก WHT / ไม่มี VAT'
    };
  }

  if (lower.includes('ยอดตั้งต้น')) {
    return {
      kind: 'internal',
      parentCategory: 'ยอดตั้งต้น',
      defaultWhtRate: 0,
      defaultVatRate: 0,
      confidence: 'high',
      taxRuleNote: 'ยอดยกมาต้นงวด (งบดุล — ไม่นับในงบ P&L)'
    };
  }

  if (
    lower.includes('โอนเงินระหว่างบัญชี') ||
    lower.includes('โอนระหว่างบัญชี') ||
    lower.includes('ผิดบัญชี')
  ) {
    return {
      kind: 'internal',
      parentCategory: 'โอนระหว่างบัญชี',
      defaultWhtRate: 0,
      defaultVatRate: 0,
      confidence: 'high',
      taxRuleNote: 'โอนระหว่างบัญชี / คืนเงินโอนผิดบัญชี (งบดุล — ไม่นับในงบ P&L)'
    };
  }

  if (
    lower.includes('เงินยืม') ||
    lower.includes('กู้ยืม') ||
    lower.includes('ยืมเงิน') ||
    lower.includes('ลูกหนี้') ||
    lower.includes('สำรองโครงการ') ||
    lower.includes('การตั้งวงเงินสดย่อย') ||
    lower.includes('เบิกสำรองค่าใช้จ่าย') ||
    lower.includes('เบิกเงินล่วงหน้า')
  ) {
    const isPettyOrAdvance =
      lower.includes('วงเงินสดย่อย') ||
      lower.includes('เบิกสำรอง') ||
      lower.includes('เบิกเงินล่วงหน้า');
    return {
      kind: 'internal',
      parentCategory: 'เงินกู้ยืมและเงินหมุนเวียน',
      defaultWhtRate: 0,
      defaultVatRate: 0,
      confidence: 'high',
      taxRuleNote: isPettyOrAdvance
        ? 'เงินสดย่อย/เงินทดรองจ่าย (สินทรัพย์หมุนเวียนงบดุล — รับรู้ค่าใช้จ่ายจริงตอนเบิกคืนตามใบเสร็จ)'
        : 'เงินกู้ยืม/ลูกหนี้ระหว่างกิจการ (งบดุล — ไม่นับในงบ P&L)'
    };
  }

  // Payroll statutory clearing (กยศ. หักจากพนักงานนำส่ง — ไม่ใช่ค่าใช้จ่ายบริษัท)
  if (lower.includes('กยศ')) {
    return {
      kind: 'internal',
      parentCategory: 'เงินหักนำส่ง (Clearing)',
      defaultWhtRate: 0,
      defaultVatRate: 0,
      confidence: 'high',
      taxRuleNote: 'เงินหักจากพนักงานนำส่ง กยศ. (งบดุล Clearing — ไม่หักเป็นค่าใช้จ่ายบริษัท)'
    };
  }

  // Capital Assets / Vehicles (ม.65 ตรี (5) ห้ามตัดเป็นค่าใช้จ่ายทั้งก้อน ต้องลงสินทรัพย์ถาวรและคิดค่าเสื่อมราคา)
  if (lower.includes('ซื้อรถ') || lower.includes('รถตรวจการ')) {
    return {
      kind: 'expense',
      parentCategory: 'ทรัพย์สินถาวรและยานพาหนะ',
      defaultWhtRate: 0,
      defaultVatRate: 0.07,
      confidence: 'high',
      taxRuleNote: 'ม.65 ตรี (5): ซื้อทรัพย์สินถาวร (งบดุล ไม่หักใน P&L) · ตรวจ ม.82/5(6) กรณีรถยนต์นั่ง ≤10 ที่นั่งขอคืน VAT ไม่ได้'
    };
  }
  if (lower.includes('ค่ายานพาหนะ')) {
    return {
      kind: 'expense',
      parentCategory: 'ทรัพย์สินถาวรและยานพาหนะ',
      defaultWhtRate: 0,
      defaultVatRate: 0.07,
      confidence: 'review',
      taxRuleNote: 'ตั้งเป็นทรัพย์สินถาวร (งบดุล) หากเป็นการซื้อ/ผ่อนรถ — หากเป็นค่าใช้จ่ายรถรายครั้งให้ย้ายไปค่าขนส่ง/อะไหล่'
    };
  }

  // Refundable Deposits (งบดุล — เงินมัดจำไม่ใช่ค่าใช้จ่ายและไม่มี VAT)
  if (lower.includes('มัดจำ')) {
    return {
      kind: 'expense',
      parentCategory: 'เงินมัดจำและเงินประกันรับคืน',
      defaultWhtRate: 0,
      defaultVatRate: 0,
      confidence: 'high',
      taxRuleNote: 'เงินมัดจำ/ประกันรับคืน (สินทรัพย์งบดุล — ไม่นับเป็นค่าใช้จ่าย P&L และไม่มี VAT)'
    };
  }

  // 3. Operating expenses mapped to TFRS & Revenue Code categories
  if (lower.includes('ประกันสังคม')) {
    return {
      kind: 'expense',
      parentCategory: 'ประกันสังคม',
      defaultWhtRate: 0,
      defaultVatRate: 0,
      confidence: 'high',
      taxRuleNote: 'เงินสมทบประกันสังคม / กองทุนทดแทน (WHT 0% · ยกเว้น VAT)'
    };
  }

  if (
    lower.includes('ภงด') ||
    lower.includes('ภ.ง.ด') ||
    lower.includes('ภพ.30') ||
    lower.includes('ภ.พ.30') ||
    lower.includes('สรรพากร') ||
    lower.includes('อากรแสตมป์') ||
    lower.includes('อส.9') ||
    lower.includes('อ.ส.9') ||
    lower.includes('ต่อภาษีรถ') ||
    lower.includes('ภาษีที่ดิน')
  ) {
    const isGovTaxRemittance =
      lower.includes('ภงด') ||
      lower.includes('ภ.ง.ด') ||
      lower.includes('ภพ.30') ||
      lower.includes('ภ.พ.30') ||
      lower.includes('สรรพากร');
    return {
      kind: 'expense',
      parentCategory: 'ภาษี',
      defaultWhtRate: 0,
      defaultVatRate: 0,
      confidence: 'high',
      taxRuleNote: isGovTaxRemittance
        ? 'นำส่งภาษีสรรพากร (ภ.ง.ด./ภ.พ.30 — WHT 0% / VAT 0% · ภ.ง.ด.50/51 เป็นภาษีเงินได้ ม.65 ตรี (6))'
        : 'ภาษีธุรกิจ/ต่อภาษีรถ/อากรแสตมป์ (ค่าใช้จ่ายตามจริง WHT 0% / VAT 0%)'
    };
  }

  if (
    lower.includes('เงินเดือน') ||
    lower.includes('เบิกสำรองเงินเดือน') ||
    lower.includes('ค่าแรงงาน') ||
    lower.includes('ค่าข้าวพนักงาน') ||
    lower.includes('ค่าข้าวสาร') ||
    lower.includes('ค่าสวัสดิการ') ||
    lower.includes('ค่าแบบฟอร์มพนักงาน') ||
    lower.includes('ค่าอบรม')
  ) {
    const isTraining = lower.includes('อบรม');
    const isWelfareGoods = lower.includes('ข้าว') || lower.includes('แบบฟอร์ม');
    return {
      kind: 'expense',
      parentCategory: 'เงินเดือนพนักงาน',
      defaultWhtRate: isTraining ? 0.03 : 0,
      defaultVatRate: isTraining || lower.includes('แบบฟอร์ม') ? 0.07 : 0,
      confidence: 'high',
      taxRuleNote: isTraining
        ? 'ค่าอบรมสัมมนาพนักงาน (นิติบุคคลผู้จัดอบรมหัก WHT 3% + VAT 7%)'
        : isWelfareGoods
          ? 'สวัสดิการพนักงาน (WHT 0% · ตรวจภาษีซื้อต้องห้าม ม.82/5(4) หากไม่เข้าหลักเกณฑ์สวัสดิการทั่วไป)'
          : 'ค่าจ้างแรงงาน/เงินเดือน (หัก ณ ที่จ่าย ภ.ง.ด.1 ตามฐานเงินเดือน · ยกเว้น VAT)'
    };
  }

  if (
    lower.includes('ผู้รับเหมา') ||
    lower.includes('ค่าจ้างรับเหมา') ||
    lower.includes('ค่าผลงาน') ||
    lower.includes('ค่าจ้างและบริการ') ||
    lower.includes('ค่าการบริหารโครงการ') ||
    lower.includes('ค่าบริหารโครงการ')
  ) {
    const isCombinedService = lower.includes('ค่าจ้างและบริการ');
    return {
      kind: 'expense',
      parentCategory: 'ค่าผลงานผู้รับเหมา',
      defaultWhtRate: 0.03,
      defaultVatRate: 0.07,
      confidence: isCombinedService ? 'review' : 'high',
      taxRuleNote: isCombinedService
        ? 'ท.ป.4/2528 ข้อ 8: ค่าจ้างทำของ/บริการ หัก WHT 3% + VAT 7% (ตรวจว่าเป็นงานรับเหมาโครงการหรือบริการสำนักงาน)'
        : 'ท.ป.4/2528 ข้อ 8: ค่าจ้างทำของ/บริหารโครงการ หัก WHT 3% + VAT 7%'
    };
  }

  // Machine & Office Equipment Rental (ท.ป.4/2528 ข้อ 6: ค่าเช่าทรัพย์สิน ต้องหัก WHT 5% + VAT 7%)
  if (lower.includes('ค่าเช่า')) {
    return {
      kind: 'expense',
      parentCategory: 'ค่าเช่าเครื่องจักรและอุปกรณ์',
      defaultWhtRate: 0.05,
      defaultVatRate: 0.07,
      confidence: 'high',
      taxRuleNote: 'ท.ป.4/2528 ข้อ 6: ค่าเช่าเครื่องจักร/อุปกรณ์/เครื่องถ่ายเอกสาร หัก WHT 5% + VAT 7%'
    };
  }

  // Transport (ท.ป.4/2528 ข้อ 12/1: ค่าขนส่ง หัก WHT 1% · ม.81(1)(ณ): ขนส่งในราชอาณาจักรยกเว้น VAT 0%)
  if (lower.includes('ขนส่ง') || lower.includes('ขนย้าย')) {
    const isMovingService = lower.includes('ขนย้าย');
    return {
      kind: 'expense',
      parentCategory: 'ค่าขนส่ง / บรรทุก',
      defaultWhtRate: 0.01,
      defaultVatRate: isMovingService ? 0.07 : 0,
      confidence: 'high',
      taxRuleNote: isMovingService
        ? 'ขนย้าย (WHT 1% ถ้าจดทะเบียนขนส่ง / WHT 3% ถ้าเป็นบริการรับจ้างขนย้าย)'
        : 'ท.ป.4/2528 ข้อ 12/1 & ม.81(1)(ณ): ค่าขนส่ง หัก WHT 1% · ได้รับยกเว้น VAT 0%'
    };
  }

  if (
    lower.includes('น้ำมัน') ||
    lower.includes('ดีเซล') ||
    lower.includes('ไฮดรอลิค') ||
    lower.includes('หล่อลื่น') ||
    lower.includes('เชื้อเพลิง')
  ) {
    return {
      kind: 'expense',
      parentCategory: 'เชื้อเพลิง / น้ำมัน',
      defaultWhtRate: 0,
      defaultVatRate: 0.07,
      confidence: 'high',
      taxRuleNote: 'ซื้อน้ำมันเชื้อเพลิง/หล่อลื่น (WHT 0% + VAT 7% · ขอคืนภาษีซื้อได้เฉพาะรถกระบะ/เครื่องจักร)'
    };
  }

  if (
    lower.includes('อะไหล่') ||
    lower.includes('ซ่อมแซมเครื่องจักร') ||
    lower.includes('บำรุงรักษา') ||
    lower.includes('อุปกรณ์ gps')
  ) {
    const isRepair = lower.includes('ซ่อม') || lower.includes('บำรุงรักษา');
    return {
      kind: 'expense',
      parentCategory: 'อะไหล่',
      defaultWhtRate: isRepair ? 0.03 : 0,
      defaultVatRate: 0.07,
      confidence: 'high',
      taxRuleNote: isRepair
        ? 'ค่าซ่อมบำรุงเครื่องจักร (เฉพาะค่าแรงซ่อมหัก WHT 3% · ซื้ออะไหล่ล้วน 0%)'
        : 'ซื้ออะไหล่/อุปกรณ์ (WHT 0% + VAT 7%)'
    };
  }

  if (lower.includes('วัสดุก่อสร้าง')) {
    return {
      kind: 'expense',
      parentCategory: 'วัสดุก่อสร้างทั่วไป',
      defaultWhtRate: 0,
      defaultVatRate: 0.07,
      confidence: 'high',
      taxRuleNote: 'ซื้อวัสดุก่อสร้าง (สินค้า: WHT 0% + VAT 7%)'
    };
  }

  if (
    lower.includes('ไฟฟ้า') ||
    lower.includes('น้ำประปา') ||
    lower.includes('น้ำบาดาล') ||
    lower.includes('โทรศัพท์') ||
    lower.includes('สาธารณูปโภค')
  ) {
    const isPhonePostpaid = lower.includes('โทรศัพท์') && !lower.includes('เติมเงิน');
    return {
      kind: 'expense',
      parentCategory: 'สาธารณูปโภค',
      defaultWhtRate: isPhonePostpaid ? 0.03 : 0,
      defaultVatRate: 0.07,
      confidence: 'high',
      taxRuleNote: isPhonePostpaid
        ? 'ค่าบริการโทรศัพท์/สื่อสารรายเดือน (WHT 3% + VAT 7%)'
        : 'สาธารณูปโภค ไฟฟ้า/ประปา (WHT 0% + VAT 7%)'
    };
  }

  // Insurance & Compulsory Act (ท.ป.4/2528 ข้อ 12 ตรี: ประกันวินาศภัย หัก WHT 1% · ม.81(1)(ช) ยกเว้น VAT 0%)
  if (lower.includes('ประกันภัย') || lower.includes('พรบ') || lower.includes('พ.ร.บ')) {
    return {
      kind: 'expense',
      parentCategory: 'ค่าประกันภัยและค่าธรรมเนียม',
      defaultWhtRate: 0.01,
      defaultVatRate: 0,
      confidence: 'high',
      taxRuleNote: 'ท.ป.4/2528 ข้อ 12 ตรี & ม.81(1)(ช): เบี้ยประกันวินาศภัย/พ.ร.บ. หัก WHT 1% · ยกเว้น VAT 0%'
    };
  }

  // Gov Registration / Inspection / Stamp Fees
  if (lower.includes('จดทะเบียนรถ') || lower.includes('ตรวจสภาพรถ') || lower.includes('ค่าเอกสารและค่าธรรมเนียม')) {
    return {
      kind: 'expense',
      parentCategory: 'ค่าประกันภัยและค่าธรรมเนียม',
      defaultWhtRate: 0,
      defaultVatRate: 0,
      confidence: 'high',
      taxRuleNote: 'ค่าธรรมเนียมราชการ/ตรวจสภาพรถ (WHT 0% / VAT 0% ยกเว้นกรณีจ้างเอกชนดำเนินการหัก WHT 3%)'
    };
  }

  // Imprest Petty Cash Replenishment (เบิกคืนเงินสดย่อยตามใบเสร็จจริง = รับรู้ค่าใช้จ่าย P&L)
  if (lower.includes('เบิกคืนเงินสดย่อย') || lower.includes('เงินสดย่อยหน้าบ้าน')) {
    return {
      kind: 'expense',
      parentCategory: 'ทั่วไป',
      defaultWhtRate: 0,
      defaultVatRate: 0,
      confidence: 'review',
      taxRuleNote: 'ระบบ Imprest: เบิกคืนชดเชยใบเสร็จเงินสดย่อยที่จ่ายจริงแล้ว (ตรวจใบกำกับภาษีแนบ)'
    };
  }

  // Entertainment & Donations (มาตรา 65 ตรี (3),(4) & ม.82/5(4) — กฎหมายจำกัดสิทธิ์ทางภาษี!)
  if (lower.includes('ค่ารับรอง')) {
    return {
      kind: 'expense',
      parentCategory: 'ทั่วไป',
      defaultWhtRate: 0,
      defaultVatRate: 0,
      confidence: 'review',
      taxRuleNote: 'ม.82/5(4) & ม.65 ตรี (4): ภาษีซื้อค่ารับรองขอคืนไม่ได้ (ลง VAT 0%) และหักรายจ่ายได้ไม่เกิน 0.3% ของรายได้'
    };
  }
  if (lower.includes('บริจาค')) {
    return {
      kind: 'expense',
      parentCategory: 'ทั่วไป',
      defaultWhtRate: 0,
      defaultVatRate: 0,
      confidence: 'review',
      taxRuleNote: 'ม.65 ตรี (3): หักรายจ่ายได้เฉพาะบริจาคสาธารณกุศลที่กรมสรรพากรรับรอง (WHT 0% / VAT 0%)'
    };
  }

  // Office equipment vs supplies
  if (lower.includes('อุปกรณ์สำนักงาน')) {
    return {
      kind: 'expense',
      parentCategory: 'ทั่วไป',
      defaultWhtRate: 0,
      defaultVatRate: 0.07,
      confidence: 'review',
      taxRuleNote: 'ถ้ามูลค่าสูง/อายุ >1 ปี (โต๊ะ คอมฯ ซอฟต์แวร์) ให้ลงเป็นทรัพย์สินถาวร (งบดุล) หักค่าเสื่อมราคา'
    };
  }
  if (lower.includes('วัสดุสำนักงาน') || lower.includes('อุปกรณ์ความปลอดภัย')) {
    return {
      kind: 'expense',
      parentCategory: 'ทั่วไป',
      defaultWhtRate: 0,
      defaultVatRate: 0.07,
      confidence: 'high',
      taxRuleNote: 'วัสดุสิ้นเปลืองสำนักงาน/อุปกรณ์ความปลอดภัย (สินค้า: WHT 0% + VAT 7%)'
    };
  }

  // Services & Testing (ท.ป.4/2528 ข้อ 12/2: ค่าบริการ หัก WHT 3% + VAT 7%)
  if (lower.includes('ค่าบริการ') || lower.includes('ค่าทดลองและทดสอบ')) {
    return {
      kind: 'expense',
      parentCategory: 'ทั่วไป',
      defaultWhtRate: 0.03,
      defaultVatRate: 0.07,
      confidence: 'high',
      taxRuleNote: 'ค่าบริการ/ทดสอบวัสดุ (ท.ป.4/2528: จ่ายนิติบุคคล/บุคคลธรรมดา หัก WHT 3% + VAT 7%)'
    };
  }

  // Generic miscellaneous buckets require accounting review
  return {
    kind: 'expense',
    parentCategory: 'ทั่วไป',
    defaultWhtRate: 0,
    defaultVatRate: 0.07,
    confidence: 'review',
    taxRuleNote: 'หมวดเบ็ดเตล็ด/ทั่วไป — ตรวจเอกสารแนบว่าเป็นซื้อสินค้า (WHT 0%) หรือค่าบริการ (WHT 3%)'
  };
}

export function getExpenseCategoryCodePrefix(kind: ExpenseCategoryKind): 'EXP' | 'BOQ' | 'INT' {
  return kind === 'boq' ? 'BOQ' : kind === 'internal' ? 'INT' : 'EXP';
}

function collectExpenseCodeState(
  existingCategories: Array<Pick<MasterExpenseCategory, 'code'>>,
  extraUsedCodes?: Iterable<string>
): {
  usedCodes: Set<string>;
  counters: Record<ExpenseCategoryKind, number>;
} {
  const usedCodes = new Set<string>();
  const counters: Record<ExpenseCategoryKind, number> = { expense: 0, boq: 0, internal: 0 };

  const inspect = (raw?: string | null) => {
    const upper = (raw || '').trim().toUpperCase();
    if (!upper) return;
    usedCodes.add(upper);

    const expMatch = upper.match(/^EXP-(\d+)$/);
    if (expMatch) {
      const seq = Number(expMatch[1]);
      if (!Number.isNaN(seq) && seq > counters.expense) counters.expense = seq;
      return;
    }
    const boqMatch = upper.match(/^BOQ-(\d+)$/);
    if (boqMatch) {
      const seq = Number(boqMatch[1]);
      if (!Number.isNaN(seq) && seq > counters.boq) counters.boq = seq;
      return;
    }
    const intMatch = upper.match(/^INT-(\d+)$/);
    if (intMatch) {
      const seq = Number(intMatch[1]);
      if (!Number.isNaN(seq) && seq > counters.internal) counters.internal = seq;
    }
  };

  existingCategories.forEach(c => inspect(c.code));
  if (extraUsedCodes) {
    for (const c of extraUsedCodes) {
      inspect(c);
    }
  }

  return { usedCodes, counters };
}

export function generateNextExpenseCategoryCode(
  existingCategories: Array<Pick<MasterExpenseCategory, 'code'>>,
  kind: ExpenseCategoryKind,
  extraUsedCodes?: Iterable<string>
): string {
  const { usedCodes, counters } = collectExpenseCodeState(existingCategories, extraUsedCodes);
  const prefix = getExpenseCategoryCodePrefix(kind);
  let nextSeq = counters[kind] + 1;
  let candidate = `${prefix}-${String(nextSeq).padStart(3, '0')}`;
  while (usedCodes.has(candidate)) {
    nextSeq += 1;
    candidate = `${prefix}-${String(nextSeq).padStart(3, '0')}`;
  }
  return candidate;
}

function buildCategoryCode(
  kind: ExpenseCategoryKind,
  counters: Record<ExpenseCategoryKind, number>,
  usedCodes: Set<string>,
  codeHint?: string
): string {
  if (codeHint) {
    const normalizedHint = codeHint.replace(/[()]/g, '-').replace(/-+/g, '-').replace(/-$/, '').toUpperCase();
    if (!usedCodes.has(normalizedHint)) {
      usedCodes.add(normalizedHint);
      return normalizedHint;
    }
  }
  const prefix = getExpenseCategoryCodePrefix(kind);
  let candidate = '';
  do {
    counters[kind] += 1;
    candidate = `${prefix}-${String(counters[kind]).padStart(3, '0')}`;
  } while (usedCodes.has(candidate));
  usedCodes.add(candidate);
  return candidate;
}

/**
 * Parse Accounting Expense Type CSV (supports single-column "ประเภทรายจ่าย" and multi-column export CSV).
 */
export function parseExpenseCategoriesCSV(
  csvText: string,
  existingCategories: MasterExpenseCategory[] = []
): ParsedExpenseCategoriesCsvResult {
  const rawLines = (csvText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n');

  const rows: ParsedExpenseCategoryRow[] = [];
  const seenInFile = new Map<string, ParsedExpenseCategoryRow>();
  const { usedCodes, counters } = collectExpenseCodeState(existingCategories);
  const existingCodeByNormName = new Map<string, string>();
  existingCategories.forEach(item => {
    const existingCode = (item.code || '').trim().toUpperCase();
    if (!existingCode) return;
    const key = normalizeExpenseCategoryKey(item.name);
    if (key && !existingCodeByNormName.has(key)) existingCodeByNormName.set(key, existingCode);
    (item.aliases || []).forEach(al => {
      const alKey = normalizeExpenseCategoryKey(al);
      if (alKey && !existingCodeByNormName.has(alKey)) existingCodeByNormName.set(alKey, existingCode);
    });
  });

  let duplicateInFileCount = 0;
  let skippedEmptyCount = 0;
  let headerParsed = false;

  // Column indices for multi-column support
  let nameIdx = 0;
  let codeIdx = -1;
  let parentIdx = -1;
  let kindIdx = -1;
  let whtIdx = -1;
  let vatIdx = -1;
  let notesIdx = -1;

  for (let i = 0; i < rawLines.length; i++) {
    const rawLine = rawLines[i];
    if (!rawLine || !rawLine.trim()) {
      skippedEmptyCount++;
      continue;
    }

    const cells = parseCsvRow(rawLine);
    if (!headerParsed) {
      const lowerCells = cells.map(c => cleanExpenseCategoryLabel(c).toLowerCase());
      const looksLikeHeader =
        lowerCells.some(c =>
          c.includes('ประเภทรายจ่าย') ||
          c.includes('ประเภทค่าใช้จ่าย') ||
          c.includes('expense') ||
          c.includes('หมวดหมู่หลัก') ||
          c === 'รหัส'
        );

      if (looksLikeHeader) {
        headerParsed = true;
        lowerCells.forEach((col, idx) => {
          if (col.includes('ประเภทรายจ่าย') || col.includes('ประเภทค่าใช้จ่าย') || col === 'ชื่อ' || col.includes('ชื่อย่อย')) {
            nameIdx = idx;
          } else if (col === 'รหัส' || col === 'code') {
            codeIdx = idx;
          } else if (col.includes('หมวดหมู่หลัก') || col.includes('parent')) {
            parentIdx = idx;
          } else if (col === 'ชนิด' || col === 'กลุ่ม' || col === 'kind') {
            kindIdx = idx;
          } else if (col.includes('wht') || col.includes('หัก ณ')) {
            whtIdx = idx;
          } else if (col.includes('vat') || col.includes('ภาษีมูลค่าเพิ่ม')) {
            vatIdx = idx;
          } else if (col.includes('หมายเหตุ') || col.includes('notes')) {
            notesIdx = idx;
          }
        });
        continue;
      }
      headerParsed = true;
    }

    const rawLabel = (cells[nameIdx] ?? '').replace(/\uFEFF/g, '').trim();
    const cleanName = cleanExpenseCategoryLabel(rawLabel);
    if (!cleanName || cleanName === '-') {
      skippedEmptyCount++;
      continue;
    }

    const normKey = normalizeExpenseCategoryKey(cleanName);
    const existingRow = seenInFile.get(normKey);
    if (existingRow) {
      duplicateInFileCount++;
      if (rawLabel && rawLabel !== existingRow.cleanName && !existingRow.aliases.includes(rawLabel)) {
        existingRow.aliases.push(rawLabel);
      }
      continue;
    }

    const autoClassified = classifyExpenseCategory(cleanName);

    const explicitParent = parentIdx >= 0 ? cleanExpenseCategoryLabel(cells[parentIdx] || '') : '';
    const explicitKindRaw = kindIdx >= 0 ? cleanExpenseCategoryLabel(cells[kindIdx] || '').toLowerCase() : '';
    let kind: ExpenseCategoryKind = autoClassified.kind;
    if (explicitKindRaw === 'boq' || explicitKindRaw.includes('boq')) kind = 'boq';
    else if (explicitKindRaw === 'internal' || explicitKindRaw.includes('ภายใน') || explicitKindRaw.includes('งบดุล')) kind = 'internal';
    else if (explicitKindRaw === 'expense' || explicitKindRaw.includes('ดำเนินงาน') || explicitKindRaw.includes('รายจ่าย')) kind = 'expense';

    const parentCategory = explicitParent || autoClassified.parentCategory;
    const explicitCode = codeIdx >= 0 ? cleanExpenseCategoryLabel(cells[codeIdx] || '').toUpperCase() : '';
    const hasExplicitCode = Boolean(explicitCode);
    const matchedExistingCode =
      existingCodeByNormName.get(normKey) ||
      existingCodeByNormName.get(normalizeExpenseCategoryKey(rawLabel));

    let code = '';
    if (explicitCode && (!usedCodes.has(explicitCode) || explicitCode === matchedExistingCode)) {
      usedCodes.add(explicitCode);
      code = explicitCode;
    } else if (!explicitCode && matchedExistingCode) {
      usedCodes.add(matchedExistingCode);
      code = matchedExistingCode;
    } else {
      code = buildCategoryCode(kind, counters, usedCodes, autoClassified.codeHint);
    }

    let defaultWhtRate = autoClassified.defaultWhtRate;
    if (whtIdx >= 0 && cells[whtIdx]) {
      const n = parseFloat(cells[whtIdx].replace('%', '').trim());
      if (!Number.isNaN(n)) defaultWhtRate = n > 1 ? n / 100 : n;
    }

    let defaultVatRate = autoClassified.defaultVatRate;
    if (vatIdx >= 0 && cells[vatIdx]) {
      const n = parseFloat(cells[vatIdx].replace('%', '').trim());
      if (!Number.isNaN(n)) defaultVatRate = n > 1 ? n / 100 : n;
    }

    const aliases: string[] = [];
    if (rawLabel && rawLabel !== cleanName) {
      aliases.push(rawLabel);
    }

    const row: ParsedExpenseCategoryRow = {
      rowKey: `catrow-${normKey}`,
      rawLabel,
      cleanName,
      code,
      hasExplicitCode,
      codeHint: autoClassified.codeHint,
      parentCategory,
      kind,
      defaultWhtRate,
      defaultVatRate,
      confidence: explicitParent ? 'high' : autoClassified.confidence,
      taxRuleNote: autoClassified.taxRuleNote,
      aliases,
      notes: notesIdx >= 0 && cells[notesIdx] ? cleanExpenseCategoryLabel(cells[notesIdx]) : autoClassified.taxRuleNote
    };

    seenInFile.set(normKey, row);
    rows.push(row);
  }

  return {
    rows,
    totalRawLines: Math.max(0, rawLines.filter(l => l.trim()).length - 1),
    duplicateInFileCount,
    skippedEmptyCount,
    expenseCount: rows.filter(r => r.kind === 'expense').length,
    boqCount: rows.filter(r => r.kind === 'boq').length,
    internalCount: rows.filter(r => r.kind === 'internal').length,
    reviewCount: rows.filter(r => r.confidence === 'review').length
  };
}

/**
 * Idempotent upsert: matches by normalized name, aliases, or code.
 * Safe for repeated accounting CSV imports without duplicating rows or wiping manual mappings.
 */
export function upsertExpenseCategories(
  existing: MasterExpenseCategory[],
  parsedRows: ParsedExpenseCategoryRow[],
  options: {
    selectedKeys?: Set<string>;
    overrideMap?: Record<string, { parentCategory?: string; kind?: ExpenseCategoryKind }>;
    overwriteExistingParent?: boolean;
  } = {}
): ExpenseCategoryUpsertResult {
  const { selectedKeys, overrideMap = {}, overwriteExistingParent = false } = options;

  const result: MasterExpenseCategory[] = existing.map(item => ({
    ...item,
    aliases: Array.isArray(item.aliases) ? [...item.aliases] : undefined
  }));

  const byNormName = new Map<string, number>();
  const byCode = new Map<string, number>();
  const { usedCodes, counters } = collectExpenseCodeState(result);

  result.forEach((item, idx) => {
    const key = normalizeExpenseCategoryKey(item.name);
    if (key && !byNormName.has(key)) byNormName.set(key, idx);
    (item.aliases || []).forEach(al => {
      const alKey = normalizeExpenseCategoryKey(al);
      if (alKey && !byNormName.has(alKey)) byNormName.set(alKey, idx);
    });
    const codeUpper = (item.code || '').trim().toUpperCase();
    if (codeUpper) {
      byCode.set(codeUpper, idx);
    }
  });

  const diffs: Record<string, ExpenseCategoryUpsertDiff> = {};
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  let skipped = 0;
  const today = new Date().toISOString().slice(0, 10);

  for (const row of parsedRows) {
    if (selectedKeys && !selectedKeys.has(row.rowKey)) {
      skipped++;
      diffs[row.rowKey] = { rowKey: row.rowKey, action: 'skip', changedFields: [], assignedCode: row.code };
      continue;
    }

    const override = overrideMap[row.rowKey];
    const effectiveParent = override?.parentCategory || row.parentCategory;
    const effectiveKind = override?.kind || row.kind;

    const normKey = normalizeExpenseCategoryKey(row.cleanName);
    const rawNormKey = normalizeExpenseCategoryKey(row.rawLabel);
    const codeUpper = row.code.trim().toUpperCase();

    let matchIdx = byNormName.get(normKey);
    if (matchIdx === undefined && rawNormKey) {
      matchIdx = byNormName.get(rawNormKey);
    }
    // Only match by code when CSV actually contained an explicit code column;
    // auto-generated codes from single-column CSVs must never overwrite unrelated manual items.
    if (matchIdx === undefined && row.hasExplicitCode && codeUpper) {
      matchIdx = byCode.get(codeUpper);
    }

    if (matchIdx === undefined) {
      const expectedPrefix = getExpenseCategoryCodePrefix(effectiveKind);
      const canUseRowCode =
        Boolean(codeUpper) &&
        !usedCodes.has(codeUpper) &&
        (row.hasExplicitCode || effectiveKind === row.kind || codeUpper.startsWith(`${expectedPrefix}-`));

      let finalCode = '';
      if (canUseRowCode) {
        finalCode = codeUpper;
        usedCodes.add(finalCode);
        const seqMatch = finalCode.match(new RegExp(`^${expectedPrefix}-(\\d+)$`));
        if (seqMatch) {
          const seq = Number(seqMatch[1]);
          if (!Number.isNaN(seq) && seq > counters[effectiveKind]) {
            counters[effectiveKind] = seq;
          }
        }
      } else {
        finalCode = buildCategoryCode(
          effectiveKind,
          counters,
          usedCodes,
          effectiveKind === 'boq' ? row.codeHint : undefined
        );
      }

      const hasUserOverride = Boolean(override?.parentCategory || override?.kind);
      const newItem: MasterExpenseCategory = {
        id: `expcat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        code: finalCode,
        name: row.cleanName,
        parentCategory: effectiveParent,
        kind: effectiveKind,
        defaultWhtRate: row.defaultWhtRate,
        defaultVatRate: row.defaultVatRate,
        aliases: row.aliases.length > 0 ? [...row.aliases] : undefined,
        notes: row.notes || row.taxRuleNote,
        needsReview: !hasUserOverride && row.confidence === 'review' ? true : undefined,
        isActive: true,
        createdAt: today,
        updatedAt: today
      };

      const newIdx = result.length;
      result.push(newItem);
      byNormName.set(normKey, newIdx);
      if (rawNormKey) byNormName.set(rawNormKey, newIdx);
      byCode.set(finalCode, newIdx);

      added++;
      diffs[row.rowKey] = {
        rowKey: row.rowKey,
        action: 'add',
        changedFields: ['รายการใหม่'],
        assignedCode: finalCode
      };
      continue;
    }

    const current = result[matchIdx];
    const changedFields: string[] = [];
    const next: MasterExpenseCategory = { ...current };

    if (overwriteExistingParent && effectiveParent && current.parentCategory !== effectiveParent) {
      next.parentCategory = effectiveParent;
      changedFields.push('หมวดหมู่หลัก');
    } else if (!current.parentCategory && effectiveParent) {
      next.parentCategory = effectiveParent;
      changedFields.push('หมวดหมู่หลัก');
    }

    if (overwriteExistingParent && current.kind !== effectiveKind) {
      next.kind = effectiveKind;
      changedFields.push('ชนิด');
    }

    if (row.aliases.length > 0) {
      const mergedAliases = Array.from(new Set([...(current.aliases || []), ...row.aliases]));
      if (mergedAliases.length !== (current.aliases || []).length) {
        next.aliases = mergedAliases;
        changedFields.push('คำค้น/ตัวสะกดเดิม');
      }
    }

    if (current.defaultWhtRate === undefined && row.defaultWhtRate !== undefined) {
      next.defaultWhtRate = row.defaultWhtRate;
      changedFields.push('WHT');
    }
    if (current.defaultVatRate === undefined && row.defaultVatRate !== undefined) {
      next.defaultVatRate = row.defaultVatRate;
      changedFields.push('VAT');
    }
    if (!current.notes && (row.notes || row.taxRuleNote)) {
      next.notes = row.notes || row.taxRuleNote;
      changedFields.push('หลักเกณฑ์ภาษี');
    }

    if (changedFields.length > 0) {
      next.updatedAt = today;
      result[matchIdx] = next;
      updated++;
      diffs[row.rowKey] = {
        rowKey: row.rowKey,
        action: 'update',
        changedFields,
        assignedCode: current.code
      };
    } else {
      unchanged++;
      diffs[row.rowKey] = {
        rowKey: row.rowKey,
        action: 'unchanged',
        changedFields: [],
        assignedCode: current.code
      };
    }
  }

  return {
    added,
    updated,
    unchanged,
    skipped,
    result,
    diffs
  };
}
