import {
  AllocationMode,
  BoqItem,
  ConcretePriceEntry,
  ContractorPriceEntry,
  DeliveryOrder,
  DeliveryOrderLine,
  FreightPriceEntry,
  FreightWeightBasis,
  MaterialIssueRecord,
  MaterialTrack,
  PartnerBankAccount,
  PartnerMasterEntry,
  PartnerRole,
  PartnerTaxEntityType,
  PoVatMode,
  PurchaseOrder,
  PurchaseOrderLine,
  StoneDestination,
  StonePriceEntry,
  StonePricingMode,
  StoneTransportMode,
  UserRole,
} from '../types/procurement';
import {
  computeStoneMetrics,
  getLineTotalExclVat,
  matchDoLineToPoLine,
  resolveEffectiveConcretePrice,
  resolveEffectiveContractorPrice,
  resolveEffectiveFreightPrice,
  resolveEffectiveStonePrice,
  round2,
} from './formatters';
import {
  cleanDuplicateThaiCombiningMarks,
  doesBankNameMatchPartner,
  normalizeExpressVendorCode,
  normalizePartnerKey,
  normalizeTaxDigits,
  normalizeThaiBankName,
} from './partnerUtils';

export type DoImportPayload = Omit<
  DeliveryOrder,
  | 'id'
  | 'savedAt'
  | 'dailyCheckNo'
  | 'billingDocNo'
  | 'vendorInvoiceNo'
  | 'rrNo'
  | 'paidDate'
  | 'deductDocNo'
  | 'deductPeriod'
  | 'deductDate'
  | 'isLocked'
  | 'priceSnapshotLocked'
  | 'materialPriceLocked'
  | 'freightPriceLocked'
  | 'deductSnapshotTotal'
  | 'deductBuyPreVatSnapshot'
  | 'deductFreightPreVatSnapshot'
  | 'version'
>;

export interface CsvParseResult<T> {
  rows: T[];
  errors: string[];
  warnings: string[];
  totalInputRows: number;
}

function stripBom(text: string): string {
  return text.replace(/^\uFEFF/, '');
}

/**
 * RFC-4180 compliant CSV + TSV (Excel copy-paste) parser.
 */
export function parseDelimitedGrid(rawText: string): {
  delimiter: ',' | '\t';
  grid: string[][];
} {
  const clean = stripBom(rawText || '').trim();
  if (!clean) return { delimiter: ',', grid: [] };

  const firstNewline = clean.search(/\r?\n/);
  const firstLine = firstNewline >= 0 ? clean.slice(0, firstNewline) : clean;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter: ',' | '\t' = tabCount > commaCount ? '\t' : ',';

  const grid: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"' && currentCell === '') {
      inQuotes = true;
      continue;
    }

    if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = '';
      continue;
    }

    if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((c) => c !== '')) grid.push(currentRow);
      currentRow = [];
      currentCell = '';
      i++;
      continue;
    }

    if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((c) => c !== '')) grid.push(currentRow);
      currentRow = [];
      currentCell = '';
      continue;
    }

    currentCell += ch;
  }

  currentRow.push(currentCell.trim());
  if (currentRow.some((c) => c !== '')) {
    grid.push(currentRow);
  }

  return { delimiter, grid };
}

function normHeaderKey(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .replace(/[\s_\-.*()/|=]+/g, '');
}

/**
 * Maps header row (if matched against known keys) or falls back to positional columns.
 */
function buildRowExtractor(
  grid: string[][],
  canonicalColumns: string[],
  aliases: Record<string, string[]>
): {
  hasHeader: boolean;
  dataRows: { rowNumber: number; get: (colKey: string) => string }[];
} {
  if (grid.length === 0) return { hasHeader: false, dataRows: [] };

  const headerNorms = grid[0].map(normHeaderKey);
  const aliasToCanonical = new Map<string, string>();
  canonicalColumns.forEach((canon) => {
    aliasToCanonical.set(normHeaderKey(canon), canon);
    (aliases[canon] || []).forEach((a) => aliasToCanonical.set(normHeaderKey(a), canon));
  });

  const colIndexByCanonical = new Map<string, number>();
  let matchedHeaderCount = 0;
  headerNorms.forEach((h, idx) => {
    const canon = aliasToCanonical.get(h);
    if (canon && !colIndexByCanonical.has(canon)) {
      colIndexByCanonical.set(canon, idx);
      matchedHeaderCount++;
    }
  });

  const hasHeader = matchedHeaderCount >= 2;
  const startIdx = hasHeader ? 1 : 0;

  if (!hasHeader) {
    canonicalColumns.forEach((canon, idx) => {
      colIndexByCanonical.set(canon, idx);
    });
  }

  const dataRows = grid.slice(startIdx).map((cells, offset) => ({
    rowNumber: startIdx + offset + 1,
    get: (colKey: string) => {
      const idx = colIndexByCanonical.get(colKey);
      if (idx === undefined || idx < 0 || idx >= cells.length) return '';
      return (cells[idx] ?? '').trim();
    },
  }));

  return { hasHeader, dataRows };
}

export function normalizeDateIso(raw: string): string | null {
  const clean = (raw || '').trim();
  if (!clean) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  let m = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    let year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (year > 2400) year -= 543;
    return validateYmd(year, month, day);
  }

  // DD/MM/YYYY or DD-MM-YYYY (Thai Excel format, supports พ.ศ.)
  m = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    let year = Number(m[3]);
    if (year > 2400) year -= 543;
    return validateYmd(year, month, day);
  }

  return null;
}

function validateYmd(year: number, month: number, day: number): string | null {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseNumericCell(raw: string): number | null {
  const clean = (raw || '').replace(/[,\s฿บาท]/g, '').trim();
  if (!clean) return null;
  const num = Number(clean);
  return Number.isFinite(num) ? num : null;
}

function parseBooleanCell(raw: string, defaultValue: boolean): boolean {
  const clean = (raw || '').trim().toLowerCase();
  if (!clean) return defaultValue;
  if (
    ['false', '0', 'no', 'n', 'ไม่มี', 'ไม่มี vat', 'ไม่มีvat', 'ไม่', 'novat', 'no_vat'].includes(
      clean
    )
  ) {
    return false;
  }
  if (['true', '1', 'yes', 'y', 'มี', 'มี vat', 'มีvat', 'ใช่', 'vat', 'คิดvat', 'คิด vat'].includes(clean)) {
    return true;
  }
  return defaultValue;
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function serializeCsv(headers: string[], rows: (string | number)[][]): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  rows.forEach((r) => lines.push(r.map(escapeCsvCell).join(',')));
  return lines.join('\r\n');
}

export function downloadCsvWithBom(filename: string, csvContent: string): void {
  const blob = new Blob([`\uFEFF${csvContent}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ============================================================================
// SAMPLE CSV TEMPLATES (Exact Raw Input Data Needed by System)
// ============================================================================

export const PRICE_CSV_SAMPLES: Record<
  'concrete' | 'contractor' | 'stone' | 'freight',
  { filename: string; columnsLabel: string; csv: string }
> = {
  concrete: {
    filename: 'ตัวอย่าง_ราคากลาง_คอนกรีต_ร้านค้า.csv',
    columnsLabel:
      'ซัพพลายเออร์* · กำลังอัด (str.)* · รหัสสินค้า · หน่วย · รายการสินค้า* · วันที่เริ่มใช้ราคา (YYYY-MM-DD)* · ราคาก่อน VAT*',
    csv: serializeCsv(
      [
        'ซัพพลายเออร์*',
        'กำลังอัด (str.)*',
        'รหัสสินค้า',
        'หน่วย',
        'รายการสินค้า*',
        'วันที่เริ่มใช้ราคา (YYYY-MM-DD)*',
        'ราคาก่อน VAT*',
      ],
      [
        [
          'ซีแพค (CPAC) นางรอง',
          '240 KSC',
          'CPAC-240',
          'คิว',
          'คอนกรีตผสมเสร็จ 240 KSC',
          '2026-06-01',
          1980,
        ],
        [
          'ซีแพค (CPAC) นางรอง',
          '240 KSC',
          'CPAC-240',
          'คิว',
          'คอนกรีตผสมเสร็จ 240 KSC (ปรับราคาน้ำมัน)',
          '2026-10-01',
          2050,
        ],
        [
          'คิวมิกซ์ (Q-Mix) บุรีรัมย์',
          '350 KSC',
          'QMIX-350',
          'คิว',
          'คอนกรีตถนน 350 KSC Flexural',
          '2026-06-01',
          2420,
        ],
      ]
    ),
  },
  contractor: {
    filename: 'ตัวอย่าง_ราคากลาง_คอนกรีต_หักช่าง.csv',
    columnsLabel:
      'งาน (งานจ้าง)* · กำลังอัด (str.)* · รหัสสินค้า · หน่วย · รายการ* · วันที่เริ่มใช้ราคา (YYYY-MM-DD)* · อัตราหัก (รวม VAT)*',
    csv: serializeCsv(
      [
        'งาน (งานจ้าง)*',
        'กำลังอัด (str.)*',
        'รหัสสินค้า',
        'หน่วย',
        'รายการ*',
        'วันที่เริ่มใช้ราคา (YYYY-MM-DD)*',
        'อัตราหัก (รวม VAT)*',
      ],
      [
        [
          'งานเทฐานรากและตอม่อ',
          '240 KSC',
          'DED-240-FDN',
          'คิว',
          'หักค่าคอนกรีตงานฐานรากและตอม่อ',
          '2026-06-01',
          2250,
        ],
        [
          'งานเทถนนคอนกรีต',
          '350 KSC',
          'DED-350-RD',
          'คิว',
          'หักค่าคอนกรีตงานผิวจราจร',
          '2026-06-01',
          2650,
        ],
      ]
    ),
  },
  stone: {
    filename: 'ตัวอย่าง_ราคากลาง_หินทราย_โรงโม่.csv',
    columnsLabel:
      'โรงโม่ / ผู้ขาย* · ประเภทหิน-ทราย* · หน่วย* · เงื่อนไขราคา (หน้าโม่ / รวมค่าบรรทุก)* · เส้นทาง / จุดลง (กรณีรวมค่าบรรทุก) · วันที่เริ่มใช้ราคา (YYYY-MM-DD)* · ราคาก่อน VAT*',
    csv: serializeCsv(
      [
        'โรงโม่ / ผู้ขาย*',
        'ประเภทหิน-ทราย*',
        'หน่วย*',
        'เงื่อนไขราคา (หน้าโม่ / รวมค่าบรรทุก)*',
        'เส้นทาง / จุดลง (กรณีรวมค่าบรรทุก)',
        'วันที่เริ่มใช้ราคา (YYYY-MM-DD)*',
        'ราคาก่อน VAT*',
      ],
      [
        ['โรงโม่ศิลาชัย บุรีรัมย์', 'หิน 3/4 นิ้ว', 'ตัน', 'ราคาหน้าโม่', '', '2026-06-01', 260],
        ['โรงโม่ศิลาชัย บุรีรัมย์', 'หินคลุกมาตรฐาน', 'ตัน', 'ราคาหน้าโม่', '', '2026-06-01', 240],
        [
          'โรงโม่ศิลาชัย บุรีรัมย์',
          'หิน 3/4 นิ้ว',
          'ตัน',
          'รวมค่าบรรทุก',
          'โรงโม่ศิลาชัย → หน้างาน (รวมค่าขนส่งในราคาหิน)',
          '2026-06-01',
          345,
        ],
        [
          'ท่าทรายมูล บุรีรัมย์',
          'ทรายหยาบ',
          'คิว',
          'รวมค่าบรรทุก',
          'แพลนต์คอนกรีต A (กม.15)',
          '2026-06-01',
          420,
        ],
      ]
    ),
  },
  freight: {
    filename: 'ตัวอย่าง_ราคากลาง_ค่าบรรทุก.csv',
    columnsLabel:
      'เส้นทาง* · ระยะทาง (กม.)* · ฐานน้ำหนัก (ตาม DO / ตามชั่ง / รวมวัสดุ)* · วันที่เริ่มใช้ราคา (YYYY-MM-DD)* · อัตราบาทต่อตัน*',
    csv: serializeCsv(
      [
        'เส้นทาง*',
        'ระยะทาง (กม.)*',
        'ฐานน้ำหนัก (ตาม DO / ตามชั่ง / รวมวัสดุ)*',
        'วันที่เริ่มใช้ราคา (YYYY-MM-DD)*',
        'อัตราบาทต่อตัน*',
      ],
      [
        ['โรงโม่ศิลาชัย → แพลนต์คอนกรีต A (กม.15)', 18, 'ตาม DO', '2026-06-01', 95],
        ['โรงโม่ศิลาชัย → กม.18+300', 22, 'ตามชั่ง', '2026-06-01', 100],
        [
          'โรงโม่ศิลาชัย → หน้างาน (รวมค่าขนส่งในราคาหิน)',
          15,
          'ค่าบรรทุกรวมวัสดุ',
          '2026-06-01',
          0,
        ],
      ]
    ),
  },
};

export const DO_CSV_SAMPLES: Record<
  'concrete' | 'general' | 'stone' | 'general_issue',
  { filename: string; columnsLabel: string; csv: string }
> = {
  concrete: {
    filename: 'ตัวอย่าง_รับเข้าคอนกรีต_DO.csv',
    columnsLabel:
      'เลขที่ DO / ใบส่งของ* · วันที่ในบิล (YYYY-MM-DD)* · เลขที่ PO · ผู้ขาย / แพลนต์คอนกรีต* · การจัดสรร (หักผู้รับเหมา / เข้ากองกลาง)* · ชื่อผู้รับเหมา (กรณีหักผู้รับเหมา) · งาน (งานจ้าง) · ช่วง กม. / จุดเท · รหัส BOQ · รหัสสินค้า · กำลังอัด (str.)* · จำนวน (คิว)* · ราคาต่อคิวก่อน VAT (เว้นว่าง=ดึงราคากลาง) · เรทหักช่างรวม VAT (เว้นว่าง=ดึงราคากลาง) · หมายเหตุ',
    csv: serializeCsv(
      [
        'เลขที่ DO / ใบส่งของ*',
        'วันที่ในบิล (YYYY-MM-DD)*',
        'เลขที่ PO',
        'ผู้ขาย / แพลนต์คอนกรีต*',
        'การจัดสรร (หักผู้รับเหมา / เข้ากองกลาง)*',
        'ชื่อผู้รับเหมา (กรณีหักผู้รับเหมา)',
        'งาน (งานจ้าง)',
        'ช่วง กม. / จุดเท',
        'รหัส BOQ',
        'รหัสสินค้า',
        'กำลังอัด (str.)*',
        'จำนวน (คิว)*',
        'ราคาต่อคิวก่อน VAT (เว้นว่าง=ดึงราคากลาง)',
        'เรทหักช่างรวม VAT (เว้นว่าง=ดึงราคากลาง)',
        'หมายเหตุ',
      ],
      [
        [
          'DO-CON-6911-001',
          '2026-11-05',
          'PO-CON-6911-01',
          'ซีแพค (CPAC) นางรอง',
          'หักผู้รับเหมา',
          'หจก. ชัยภูมิการช่าง',
          'งานเทฐานรากและตอม่อ',
          'กม.14+200 ฝั่งซ้าย',
          'CON-240',
          'CPAC-240',
          '240 KSC',
          12,
          '',
          '',
          'เทตอม่อสะพาน T1 (เว้นราคาเพื่อให้ระบบดึงราคากลาง)',
        ],
        [
          'DO-CON-6911-002',
          '2026-11-06',
          'PO-CON-6911-01',
          'ซีแพค (CPAC) นางรอง',
          'เข้ากองกลาง',
          '',
          'งานเทฐานรากและตอม่อ',
          'ลานกองกลาง กม.15+000',
          'CON-240',
          'CPAC-240',
          '240 KSC',
          6,
          2050,
          0,
          'เทพื้นลานเก็บวัสดุโครงการ',
        ],
      ]
    ),
  },
  general: {
    filename: 'ตัวอย่าง_รับเข้าวัสดุทั่วไป_DO.csv',
    columnsLabel:
      'เลขที่ DO / ใบส่งของ* · วันที่ในบิล (YYYY-MM-DD)* · เลขที่ PO · ผู้ขาย / ร้านค้า* · การจัดสรร (หักผู้รับเหมา / เข้าสโตร์ / แบ่งจ่ายหลายช่าง)* · ชื่อผู้รับเหมา (กรณีหักผู้รับเหมา) · งาน (งานจ้าง) · ช่วง กม. / จุดลง · คิด VAT 7% (มี / ไม่มี) · รหัส BOQ · รหัสสินค้า · รายการสินค้า* · หน่วย* · จำนวน* · หน่วยละ (ก่อน VAT)* · ส่วนลด (บาท) · เรทหักต่อหน่วย (เว้นว่าง=คำนวณอัตโนมัติ) · หมายเหตุ',
    csv: serializeCsv(
      [
        'เลขที่ DO / ใบส่งของ*',
        'วันที่ในบิล (YYYY-MM-DD)*',
        'เลขที่ PO',
        'ผู้ขาย / ร้านค้า*',
        'การจัดสรร (หักผู้รับเหมา / เข้าสโตร์ / แบ่งจ่ายหลายช่าง)*',
        'ชื่อผู้รับเหมา (กรณีหักผู้รับเหมา)',
        'งาน (งานจ้าง)',
        'ช่วง กม. / จุดลง',
        'คิด VAT 7% (มี / ไม่มี)',
        'รหัส BOQ',
        'รหัสสินค้า',
        'รายการสินค้า*',
        'หน่วย*',
        'จำนวน*',
        'หน่วยละ (ก่อน VAT)*',
        'ส่วนลด (บาท)',
        'เรทหักต่อหน่วย (เว้นว่าง=คำนวณอัตโนมัติ)',
        'หมายเหตุ',
      ],
      [
        [
          'DO-GEN-6911-001',
          '2026-11-07',
          'PO-GEN-6911-01',
          'ร้านไทวัสดุ สาขาบุรีรัมย์',
          'หักผู้รับเหมา',
          'ช่างสมศักดิ์ ก่อสร้าง',
          'งานเสริมเหล็กฐานราก',
          'กม.14+200',
          'มี VAT',
          'STL-DB16',
          'STL-DB16',
          'เหล็กข้ออ้อย DB16 SD40 (10 ม.)',
          'เส้น',
          100,
          295,
          0,
          '',
          'ส่งเข้าหน้างานชุดที่ 1',
        ],
        [
          'DO-GEN-6911-001',
          '2026-11-07',
          'PO-GEN-6911-01',
          'ร้านไทวัสดุ สาขาบุรีรัมย์',
          'หักผู้รับเหมา',
          'ช่างสมศักดิ์ ก่อสร้าง',
          'งานเสริมเหล็กฐานราก',
          'กม.14+200',
          'มี VAT',
          'STL-DB16',
          'WIRE-18',
          'ลวดผูกเหล็กเบอร์ 18',
          'กก.',
          50,
          42,
          100,
          '',
          'ส่วนลดท้ายรายการ 100 บาท',
        ],
        [
          'DO-GEN-6911-002',
          '2026-11-08',
          '',
          'ร้านไทวัสดุ สาขาบุรีรัมย์',
          'แบ่งจ่ายหลายช่าง',
          '',
          'งานสโตร์กลางโครงการ',
          'คลังสโตร์ กม.15',
          'มี VAT',
          'STL-DB16',
          'PLY-15',
          'ไม้อัดยาง 15 มม. เกรดงานแบบ',
          'แผ่น',
          40,
          480,
          0,
          '',
          'รับเข้าสโตร์รอแบ่งเบิกหลายช่าง',
        ],
      ]
    ),
  },
  general_issue: {
    filename: 'ตัวอย่าง_เบิกจ่ายวัสดุจากสโตร์.csv',
    columnsLabel:
      'เลขที่ DO อ้างอิง* · ผู้ขาย / ร้านค้า · รายการวัสดุ* · หน่วย · วันที่เบิก (YYYY-MM-DD)* · ผู้รับเหมา / ผู้เบิก* · ช่วง กม. / จุดใช้งาน · งาน (งานจ้าง) · จำนวนที่เบิก* · ยอดหักรวม VAT (เว้นว่าง=คำนวณอัตโนมัติ)',
    csv: serializeCsv(
      [
        'เลขที่ DO อ้างอิง*',
        'ผู้ขาย / ร้านค้า',
        'รายการวัสดุ*',
        'หน่วย',
        'วันที่เบิก (YYYY-MM-DD)*',
        'ผู้รับเหมา / ผู้เบิก*',
        'ช่วง กม. / จุดใช้งาน',
        'งาน (งานจ้าง)',
        'จำนวนที่เบิก*',
        'ยอดหักรวม VAT (เว้นว่าง=คำนวณอัตโนมัติ)',
      ],
      [
        [
          'DO-GEN-6911-002',
          'ร้านไทวัสดุ สาขาบุรีรัมย์',
          'ไม้อัดยาง 15 มม. เกรดงานแบบ',
          'แผ่น',
          '2026-11-10',
          'หจก. ชัยภูมิการช่าง',
          'กม.14+500',
          'งานแบบหล่อตอม่อ',
          15,
          '',
        ],
        [
          'DO-GEN-6911-002',
          'ร้านไทวัสดุ สาขาบุรีรัมย์',
          'ไม้อัดยาง 15 มม. เกรดงานแบบ',
          'แผ่น',
          '2026-11-11',
          'ช่างสมศักดิ์ ก่อสร้าง',
          'กม.16+100',
          'งานแบบท่อระบายน้ำ',
          10,
          5136,
        ],
      ]
    ),
  },
  stone: {
    filename: 'ตัวอย่าง_รับหินทราย_ตั๋วชั่ง_DO.csv',
    columnsLabel:
      'เลขที่ DO / ใบส่งของ* · วันที่ในบิล (YYYY-MM-DD)* · เลขที่ PO · โรงโม่ / ผู้ขาย* · การขนส่ง (จ้างขน / ขนเอง)* · ผู้รับจ้างขนส่ง / รถบรรทุก · ทะเบียนรถ · ประเภทหิน-ทราย* · หน่วย (ตัน / คิว / เที่ยว)* · นน.เข้า (บิล) หรือจำนวนสุทธิ* · นน.ออก (บิล) (0 ถ้าไม่ใช่ตัน) · ราคาหินต่อหน่วย (เว้นว่าง=ดึงราคากลาง) · เลขที่ตั๋วชั่ง · นน.เข้า (ชั่ง) · นน.ออก (ชั่ง) · เส้นทางขนส่ง · ระยะทาง (กม.) · ฐานน้ำหนัก (ตาม DO / ตามชั่ง / รวมวัสดุ) · ค่าบรรทุกต่อหน่วย (เว้นว่าง=ดึงราคากลาง) · ปลายทาง (สะสมสต็อก / ลงงานผู้รับเหมา)* · ชื่อผู้รับเหมา (กรณีลงงานผู้รับเหมา) · งาน (งานจ้าง) · ช่วง กม. / จุดลง* · รหัส BOQ · หมายเหตุ',
    csv: serializeCsv(
      [
        'เลขที่ DO / ใบส่งของ*',
        'วันที่ในบิล (YYYY-MM-DD)*',
        'เลขที่ PO',
        'โรงโม่ / ผู้ขาย*',
        'การขนส่ง (จ้างขน / ขนเอง)*',
        'ผู้รับจ้างขนส่ง / รถบรรทุก',
        'ทะเบียนรถ',
        'ประเภทหิน-ทราย*',
        'หน่วย (ตัน / คิว / เที่ยว)*',
        'นน.เข้า (บิล) หรือจำนวนสุทธิ*',
        'นน.ออก (บิล) (0 ถ้าไม่ใช่ตัน)',
        'ราคาหินต่อหน่วย (เว้นว่าง=ดึงราคากลาง)',
        'เลขที่ตั๋วชั่ง',
        'นน.เข้า (ชั่ง)',
        'นน.ออก (ชั่ง)',
        'เส้นทางขนส่ง',
        'ระยะทาง (กม.)',
        'ฐานน้ำหนัก (ตาม DO / ตามชั่ง / รวมวัสดุ)',
        'ค่าบรรทุกต่อหน่วย (เว้นว่าง=ดึงราคากลาง)',
        'ปลายทาง (สะสมสต็อก / ลงงานผู้รับเหมา)*',
        'ชื่อผู้รับเหมา (กรณีลงงานผู้รับเหมา)',
        'งาน (งานจ้าง)',
        'ช่วง กม. / จุดลง*',
        'รหัส BOQ',
        'หมายเหตุ',
      ],
      [
        [
          'DO-STN-6911-001',
          '2026-11-05',
          'PO-STN-6911-01',
          'โรงโม่ศิลาชัย บุรีรัมย์',
          'จ้างขน',
          'บจก. นางรองทรานสปอร์ต',
          '82-4511',
          'หิน 3/4 นิ้ว',
          'ตัน',
          43.8,
          15.2,
          '',
          'TKT-1105-01',
          43.65,
          15.2,
          'โรงโม่ศิลาชัย → แพลนต์คอนกรีต A (กม.15)',
          18,
          'ตาม DO',
          '',
          'สะสมสต็อก',
          '',
          'สะสมสต็อกหน้างาน',
          'แพลนต์คอนกรีต A (กม.15)',
          'AGG-CR34',
          'ลงกองสต็อกแพลนต์ A',
        ],
        [
          'DO-STN-6911-002',
          '2026-11-06',
          'PO-STN-6911-01',
          'โรงโม่ศิลาชัย บุรีรัมย์',
          'จ้างขน',
          'บจก. นางรองทรานสปอร์ต',
          '82-4512',
          'หิน 3/4 นิ้ว',
          'ตัน',
          44.1,
          15.3,
          '',
          'TKT-1106-02',
          43.5,
          15.3,
          'โรงโม่ศิลาชัย → กม.18+300',
          22,
          'ตามชั่ง',
          '',
          'ลงงานผู้รับเหมา',
          'หจก. ชัยภูมิการช่าง',
          'งานปูพื้นทาง กม.18',
          'กม.18+300',
          'AGG-CR34',
          'ชั่งหน้างานขาด 0.60 ตัน',
        ],
        [
          'DO-STN-6911-003',
          '2026-11-08',
          '',
          'ท่าทรายมูล บุรีรัมย์',
          'จ้างขน',
          'ผู้ขายจัดส่ง (รวมในค่าวัสดุ)',
          '81-9901',
          'ทรายหยาบ',
          'คิว',
          12,
          0,
          '',
          'TKT-1108-01',
          12,
          0,
          'แพลนต์คอนกรีต A (กม.15)',
          15,
          'ค่าบรรทุกรวมวัสดุ',
          0,
          'สะสมสต็อก',
          '',
          'สะสมสต็อกหน้างาน',
          'แพลนต์คอนกรีต A (กม.15)',
          'AGG-CR34',
          'ซื้อหน่วยคิวรวมค่าส่งแล้ว',
        ],
      ]
    ),
  },
};

// ============================================================================
// PRICE CATALOG PARSERS
// ============================================================================

export function parseConcretePricesCsv(
  rawText: string,
  projectId: string,
  existing: ConcretePriceEntry[]
): CsvParseResult<Omit<ConcretePriceEntry, 'id' | 'createdAt'>> {
  const { grid } = parseDelimitedGrid(rawText);
  const cols = [
    'supplier',
    'strength',
    'productCode',
    'unit',
    'itemName',
    'effectiveDate',
    'priceExclVat',
  ];
  const { dataRows } = buildRowExtractor(grid, cols, {
    supplier: ['ซัพพลายเออร์', 'ผู้ขาย', 'แพลนต์', 'โรงปูน'],
    strength: ['กำลังอัด (str.)*', 'กำลังอัด str', 'กำลังอัด', 'str', 'สเปค'],
    productCode: ['รหัสสินค้า', 'รหัส'],
    unit: ['หน่วย'],
    itemName: ['รายการสินค้า', 'รายการ'],
    effectiveDate: ['วันที่เริ่มใช้ราคา (YYYY-MM-DD)*', 'วันที่เริ่มใช้ราคา yyyymmdd', 'วันที่เริ่มใช้ราคา', 'วันที่เริ่มใช้', 'วันที่มีผล'],
    priceExclVat: ['ราคาก่อน VAT*', 'ราคาก่อนvat', 'ราคาไม่รวมvat', 'price'],
  });

  const rows: Omit<ConcretePriceEntry, 'id' | 'createdAt'>[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const seenKeys = new Set(
    existing.map(
      (p) =>
        `${p.supplier.trim().toLowerCase()}__${p.strength.trim().toLowerCase()}__${p.effectiveDate}`
    )
  );

  dataRows.forEach(({ rowNumber, get }) => {
    const supplier = get('supplier');
    const strength = get('strength');
    const productCode = get('productCode');
    const unit = get('unit') || 'คิว';
    const itemName = get('itemName') || (strength ? `คอนกรีตผสมเสร็จ ${strength}` : '');
    const effectiveDate = normalizeDateIso(get('effectiveDate'));
    const priceExclVat = parseNumericCell(get('priceExclVat'));

    if (!supplier || !strength || !itemName) {
      errors.push(`แถว ${rowNumber}: กรุณาระบุ ซัพพลายเออร์, กำลังอัด (str.) และ รายการสินค้า ให้ครบ`);
      return;
    }
    if (!effectiveDate) {
      errors.push(`แถว ${rowNumber}: วันที่เริ่มใช้ราคา "${get('effectiveDate')}" ไม่ถูกต้อง`);
      return;
    }
    if (priceExclVat === null || priceExclVat <= 0) {
      errors.push(`แถว ${rowNumber}: ราคาก่อน VAT ต้องมากกว่า 0`);
      return;
    }

    const key = `${supplier.toLowerCase()}__${strength.toLowerCase()}__${effectiveDate}`;
    if (seenKeys.has(key)) {
      errors.push(
        `แถว ${rowNumber}: มีราคา "${supplier} · ${strength} · ${effectiveDate}" อยู่แล้ว (Append-only)`
      );
      return;
    }
    seenKeys.add(key);

    rows.push({
      projectId,
      supplier,
      strength,
      productCode,
      unit,
      itemName,
      effectiveDate,
      priceExclVat: round2(priceExclVat),
      priceInclVat: round2(priceExclVat * 1.07),
    });
  });

  return { rows, errors, warnings, totalInputRows: dataRows.length };
}

export function parseContractorPricesCsv(
  rawText: string,
  projectId: string,
  existing: ContractorPriceEntry[]
): CsvParseResult<Omit<ContractorPriceEntry, 'id' | 'createdAt'>> {
  const { grid } = parseDelimitedGrid(rawText);
  const cols = ['job', 'strength', 'productCode', 'unit', 'itemName', 'effectiveDate', 'rateInclVat'];
  const { dataRows } = buildRowExtractor(grid, cols, {
    job: ['งาน (งานจ้าง)*', 'งาน', 'งานจ้าง', 'ชื่องานจ้าง'],
    strength: ['กำลังอัด (str.)*', 'กำลังอัด str', 'กำลังอัด', 'str', 'สเปค'],
    productCode: ['รหัสสินค้า', 'รหัส'],
    unit: ['หน่วย'],
    itemName: ['รายการ', 'รายละเอียด'],
    effectiveDate: ['วันที่เริ่มใช้ราคา (YYYY-MM-DD)*', 'วันที่เริ่มใช้ราคา yyyymmdd', 'วันที่เริ่มใช้ราคา', 'วันที่เริ่มใช้', 'วันที่มีผล'],
    rateInclVat: ['อัตราหัก (รวม VAT)*', 'อัตราหักรวมvat', 'อัตราหัก', 'เรทหัก'],
  });

  const rows: Omit<ContractorPriceEntry, 'id' | 'createdAt'>[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const seenKeys = new Set(
    existing.map(
      (p) => `${p.job.trim().toLowerCase()}__${p.strength.trim().toLowerCase()}__${p.effectiveDate}`
    )
  );

  dataRows.forEach(({ rowNumber, get }) => {
    const job = get('job');
    const strength = get('strength');
    const productCode = get('productCode');
    const unit = get('unit') || 'คิว';
    const itemName = get('itemName') || (job ? `หักค่าคอนกรีต${job}` : '');
    const effectiveDate = normalizeDateIso(get('effectiveDate'));
    const rateInclVat = parseNumericCell(get('rateInclVat'));

    if (!job || !strength || !itemName) {
      errors.push(`แถว ${rowNumber}: กรุณาระบุ งาน (งานจ้าง), กำลังอัด (str.) และ รายการ ให้ครบ`);
      return;
    }
    if (!effectiveDate) {
      errors.push(`แถว ${rowNumber}: วันที่เริ่มใช้ราคา "${get('effectiveDate')}" ไม่ถูกต้อง`);
      return;
    }
    if (rateInclVat === null || rateInclVat <= 0) {
      errors.push(`แถว ${rowNumber}: อัตราหัก (รวม VAT) ต้องมากกว่า 0`);
      return;
    }

    const key = `${job.toLowerCase()}__${strength.toLowerCase()}__${effectiveDate}`;
    if (seenKeys.has(key)) {
      errors.push(
        `แถว ${rowNumber}: มีเรทหัก "${job} · ${strength} · ${effectiveDate}" อยู่แล้ว`
      );
      return;
    }
    seenKeys.add(key);

    rows.push({
      projectId,
      job,
      strength,
      productCode,
      unit,
      itemName,
      effectiveDate,
      rateInclVat: round2(rateInclVat),
    });
  });

  return { rows, errors, warnings, totalInputRows: dataRows.length };
}

function parseStonePricingMode(raw: string): StonePricingMode | null {
  const clean = (raw || '').trim().toUpperCase();
  if (!clean || clean === 'EX_QUARRY' || clean.includes('หน้าโม่')) return 'EX_QUARRY';
  if (clean === 'INCLUDED_FREIGHT' || clean.includes('รวมค่าบรรทุก') || clean.includes('รวมขน')) {
    return 'INCLUDED_FREIGHT';
  }
  return null;
}

export function parseStonePricesCsv(
  rawText: string,
  projectId: string,
  existing: StonePriceEntry[]
): CsvParseResult<Omit<StonePriceEntry, 'id' | 'createdAt'>> {
  const { grid } = parseDelimitedGrid(rawText);
  const cols = [
    'supplier',
    'stoneType',
    'unit',
    'pricingMode',
    'routeOrDropLocation',
    'effectiveDate',
    'priceExclVat',
  ];
  const { dataRows } = buildRowExtractor(grid, cols, {
    supplier: ['โรงโม่ / ผู้ขาย*', 'โรงโม่', 'ผู้ขาย', 'โรงโม่ผู้ขาย'],
    stoneType: ['ประเภทหิน-ทราย*', 'ประเภทหินทราย', 'ประเภทหิน', 'ชนิดหิน'],
    unit: ['หน่วย'],
    pricingMode: ['เงื่อนไขราคา (หน้าโม่ / รวมค่าบรรทุก)*', 'เงื่อนไขราคา', 'โหมดราคา'],
    routeOrDropLocation: ['เส้นทาง / จุดลง (กรณีรวมค่าบรรทุก)', 'เส้นทางจุดลง', 'เส้นทาง', 'จุดลง'],
    effectiveDate: ['วันที่เริ่มใช้ราคา (YYYY-MM-DD)*', 'วันที่เริ่มใช้ราคา yyyymmdd', 'วันที่เริ่มใช้ราคา', 'วันที่เริ่มใช้', 'วันที่มีผล'],
    priceExclVat: ['ราคาก่อน VAT*', 'ราคาก่อนvat', 'ราคาไม่รวมvat'],
  });

  const rows: Omit<StonePriceEntry, 'id' | 'createdAt'>[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const seenKeys = new Set(
    existing.map(
      (p) =>
        `${p.supplier.trim().toLowerCase()}__${p.stoneType.trim().toLowerCase()}__${p.unit.trim().toLowerCase()}__${p.pricingMode}__${p.routeOrDropLocation.trim().toLowerCase()}__${p.effectiveDate}`
    )
  );

  dataRows.forEach(({ rowNumber, get }) => {
    const supplier = get('supplier');
    const stoneType = get('stoneType');
    const unit = get('unit') || 'ตัน';
    const pricingMode = parseStonePricingMode(get('pricingMode'));
    const rawRoute = get('routeOrDropLocation');
    const effectiveDate = normalizeDateIso(get('effectiveDate'));
    const priceExclVat = parseNumericCell(get('priceExclVat'));

    if (!supplier || !stoneType) {
      errors.push(`แถว ${rowNumber}: กรุณาระบุโรงโม่/ผู้ขาย และประเภทหิน-ทราย`);
      return;
    }
    if (!pricingMode) {
      errors.push(
        `แถว ${rowNumber}: เงื่อนไขราคา "${get('pricingMode')}" ต้องเป็น "ราคาหน้าโม่" หรือ "รวมค่าบรรทุก"`
      );
      return;
    }
    const routeOrDropLocation = pricingMode === 'INCLUDED_FREIGHT' ? rawRoute : '';
    if (pricingMode === 'INCLUDED_FREIGHT' && !routeOrDropLocation) {
      errors.push(`แถว ${rowNumber}: กรณี "รวมค่าบรรทุก" ต้องระบุ เส้นทาง / จุดลง`);
      return;
    }
    if (!effectiveDate) {
      errors.push(`แถว ${rowNumber}: วันที่เริ่มใช้ราคา "${get('effectiveDate')}" ไม่ถูกต้อง`);
      return;
    }
    if (priceExclVat === null || priceExclVat <= 0) {
      errors.push(`แถว ${rowNumber}: ราคาก่อน VAT ต้องมากกว่า 0`);
      return;
    }

    const key = `${supplier.toLowerCase()}__${stoneType.toLowerCase()}__${unit.toLowerCase()}__${pricingMode}__${routeOrDropLocation.toLowerCase()}__${effectiveDate}`;
    if (seenKeys.has(key)) {
      errors.push(
        `แถว ${rowNumber}: มีราคาหิน-ทราย "${supplier} · ${stoneType} · ${effectiveDate}" อยู่แล้ว`
      );
      return;
    }
    seenKeys.add(key);

    rows.push({
      projectId,
      supplier,
      stoneType,
      unit,
      pricingMode,
      routeOrDropLocation,
      effectiveDate,
      priceExclVat: round2(priceExclVat),
      priceInclVat: round2(priceExclVat * 1.07),
    });
  });

  return { rows, errors, warnings, totalInputRows: dataRows.length };
}

function parseFreightWeightBasisValue(raw: string): FreightWeightBasis | null {
  const clean = (raw || '').trim().toUpperCase();
  if (
    !clean ||
    clean === 'DO_BILL' ||
    clean === 'DO' ||
    clean.includes('ตาม DO') ||
    clean.includes('ตามDO')
  ) {
    return 'DO_BILL';
  }
  if (clean === 'SCALE' || clean.includes('ตามชั่ง') || clean.includes('ตั๋วชั่ง')) {
    return 'SCALE';
  }
  if (clean === 'INCLUDED_IN_MATERIAL' || clean.includes('รวมวัสดุ')) {
    return 'INCLUDED_IN_MATERIAL';
  }
  return null;
}

export function parseFreightPricesCsv(
  rawText: string,
  projectId: string,
  existing: FreightPriceEntry[]
): CsvParseResult<Omit<FreightPriceEntry, 'id' | 'createdAt'>> {
  const { grid } = parseDelimitedGrid(rawText);
  const cols = ['route', 'distanceKm', 'weightBasis', 'effectiveDate', 'ratePerTon'];
  const { dataRows } = buildRowExtractor(grid, cols, {
    route: ['เส้นทาง'],
    distanceKm: ['ระยะทาง (กม.)*', 'ระยะทางกม', 'ระยะทาง'],
    weightBasis: ['ฐานน้ำหนัก (ตาม DO / ตามชั่ง / รวมวัสดุ)*', 'ฐานน้ำหนัก (ตาม DO / ตามชั่ง / รวมวัสดุ)', 'ฐานน้ำหนัก'],
    effectiveDate: ['วันที่เริ่มใช้ราคา (YYYY-MM-DD)*', 'วันที่เริ่มใช้ราคา yyyymmdd', 'วันที่เริ่มใช้ราคา', 'วันที่เริ่มใช้', 'วันที่มีผล'],
    ratePerTon: ['อัตราบาทต่อตัน*', 'อัตราบาทต่อตัน', 'อัตราต่อตัน', 'ค่าบรรทุกต่อตัน'],
  });

  const rows: Omit<FreightPriceEntry, 'id' | 'createdAt'>[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const seenKeys = new Set(
    existing.map(
      (p) => `${p.route.trim().toLowerCase()}__${round2(p.distanceKm)}__${p.effectiveDate}`
    )
  );

  dataRows.forEach(({ rowNumber, get }) => {
    const route = get('route');
    const distanceKm = parseNumericCell(get('distanceKm'));
    const weightBasis = parseFreightWeightBasisValue(get('weightBasis'));
    const effectiveDate = normalizeDateIso(get('effectiveDate'));
    const rawRate = parseNumericCell(get('ratePerTon'));

    if (!route) {
      errors.push(`แถว ${rowNumber}: กรุณาระบุเส้นทาง`);
      return;
    }
    if (distanceKm === null || distanceKm <= 0) {
      errors.push(`แถว ${rowNumber}: ระยะทาง (กม.) ต้องมากกว่า 0`);
      return;
    }
    if (!weightBasis) {
      errors.push(
        `แถว ${rowNumber}: ฐานน้ำหนัก "${get('weightBasis')}" ต้องเป็น "ตาม DO", "ตามชั่ง" หรือ "ค่าบรรทุกรวมวัสดุ"`
      );
      return;
    }
    if (!effectiveDate) {
      errors.push(`แถว ${rowNumber}: วันที่เริ่มใช้ราคา "${get('effectiveDate')}" ไม่ถูกต้อง`);
      return;
    }
    const isIncluded = weightBasis === 'INCLUDED_IN_MATERIAL';
    const ratePerTon = isIncluded ? 0 : rawRate ?? 0;
    if (!isIncluded && ratePerTon <= 0) {
      errors.push(`แถว ${rowNumber}: อัตราบาทต่อตันต้องมากกว่า 0`);
      return;
    }

    const key = `${route.toLowerCase()}__${round2(distanceKm)}__${effectiveDate}`;
    if (seenKeys.has(key)) {
      errors.push(
        `แถว ${rowNumber}: มีค่าบรรทุก "${route} · ${round2(distanceKm)} กม. · ${effectiveDate}" อยู่แล้ว`
      );
      return;
    }
    seenKeys.add(key);

    rows.push({
      projectId,
      route,
      distanceKm: round2(distanceKm),
      weightBasis,
      ratePerTon: round2(ratePerTon),
      effectiveDate,
    });
  });

  return { rows, errors, warnings, totalInputRows: dataRows.length };
}

// ============================================================================
// DELIVERY ORDER PARSERS
// ============================================================================

export interface DoImportContext {
  projectId: string;
  companyName: string;
  role: UserRole;
  boqItems: BoqItem[];
  purchaseOrders: PurchaseOrder[];
  existingDos: DeliveryOrder[];
  concretePrices: ConcretePriceEntry[];
  contractorPrices: ContractorPriceEntry[];
  stonePrices: StonePriceEntry[];
  freightPrices: FreightPriceEntry[];
}

function findBoqItem(boqItems: BoqItem[], boqCodeRaw: string): BoqItem | undefined {
  const clean = (boqCodeRaw || '').trim().toLowerCase();
  if (!clean) return undefined;
  return boqItems.find(
    (b) =>
      b.itemCode.trim().toLowerCase() === clean ||
      b.description.trim().toLowerCase() === clean
  );
}

function resolvePoForTrack(
  purchaseOrders: PurchaseOrder[],
  track: 'concrete' | 'general' | 'stone',
  orderNoRaw: string,
  _role: UserRole
): { po?: PurchaseOrder; error?: string } {
  const clean = (orderNoRaw || '').trim().toLowerCase();
  if (!clean) return {};
  const sameTrack = purchaseOrders.find(
    (p) => p.materialTrack === track && p.orderNo.trim().toLowerCase() === clean
  );
  if (!sameTrack) {
    const otherTrack = purchaseOrders.find(
      (p) => p.materialTrack !== track && p.orderNo.trim().toLowerCase() === clean
    );
    if (otherTrack) {
      return {
        error: `เลขที่ PO "${otherTrack.orderNo}" อยู่ในหมวดงานอื่น`,
      };
    }
    return {};
  }
  return { po: sameTrack };
}

function parseAllocationValue(
  raw: string,
  allowMulti: boolean
): AllocationMode | null {
  const clean = (raw || '').trim().toUpperCase();
  if (!clean || clean === 'SINGLE' || clean.includes('หัก') || clean.includes('ผู้รับเหมา')) {
    return 'SINGLE';
  }
  if (
    clean === 'CENTRAL_STORE' ||
    clean.includes('กองกลาง') ||
    clean.includes('สโตร์กลาง') ||
    clean === 'STORE'
  ) {
    return 'CENTRAL_STORE';
  }
  if (allowMulti && (clean === 'MULTI' || clean.includes('แบ่งจ่าย'))) {
    return 'MULTI';
  }
  return null;
}

export function parseConcreteDoCsv(
  rawText: string,
  ctx: DoImportContext
): CsvParseResult<DoImportPayload> {
  const { grid } = parseDelimitedGrid(rawText);
  const cols = [
    'receiptNo',
    'deliveryDate',
    'orderNo',
    'supplier',
    'allocationMode',
    'contractor',
    'job',
    'kmRange',
    'boqCode',
    'productCode',
    'strength',
    'quantity',
    'unitPriceExclVat',
    'contractorRateInclVat',
    'notes',
  ];
  const { dataRows } = buildRowExtractor(grid, cols, {
    receiptNo: ['เลขที่ DO / ใบส่งของ*', 'เลขที่do', 'เลขที่บิล', 'do'],
    deliveryDate: ['วันที่ในบิล (YYYY-MM-DD)*', 'วันที่บิล', 'วันที่ในบิล', 'วันที่รับ'],
    orderNo: ['เลขที่ PO', 'เลขที่po', 'po'],
    supplier: ['ผู้ขาย / แพลนต์คอนกรีต*', 'ผู้ขาย', 'แพลนต์', 'ซัพพลายเออร์'],
    allocationMode: ['การจัดสรร (หักผู้รับเหมา / เข้ากองกลาง)*', 'การจัดสรร', 'รูปแบบจัดสรร', 'โหมด'],
    contractor: ['ชื่อผู้รับเหมา (กรณีหักผู้รับเหมา)', 'ผู้รับเหมา', 'ช่าง'],
    job: ['งาน (งานจ้าง)', 'งาน', 'งานจ้าง'],
    kmRange: ['ช่วง กม. / จุดเท', 'ช่วงกม', 'จุดเท', 'จุดลง'],
    boqCode: ['รหัส BOQ', 'รหัสboq', 'boq'],
    productCode: ['รหัสสินค้า'],
    strength: ['กำลังอัด (str.)*', 'กำลังอัด', 'สเปค', 'str'],
    quantity: ['จำนวน (คิว)*', 'จำนวนคิว', 'จำนวน', 'คิว'],
    unitPriceExclVat: ['ราคาต่อคิวก่อน VAT (เว้นว่าง=ดึงราคากลาง)', 'หน่วยละ', 'ราคาก่อนvat'],
    contractorRateInclVat: ['เรทหักช่างรวม VAT (เว้นว่าง=ดึงราคากลาง)', 'เรทหักช่าง', 'อัตราหัก', 'เรทหัก'],
    notes: ['หมายเหตุ'],
  });

  const rows: DoImportPayload[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const seenKeys = new Set(
    ctx.existingDos.map(
      (d) => `${d.receiptNo.trim().toLowerCase()}__${d.supplier.trim().toLowerCase()}`
    )
  );

  dataRows.forEach(({ rowNumber, get }, idx) => {
    const receiptNo = get('receiptNo');
    const deliveryDate = normalizeDateIso(get('deliveryDate'));
    const orderNo = get('orderNo');
    const supplier = get('supplier');
    const alloc = parseAllocationValue(get('allocationMode'), false);
    const contractor = get('contractor');
    const job = get('job');
    const kmRange = get('kmRange');
    const boqCode = get('boqCode');
    const productCode = get('productCode');
    const strength = get('strength');
    const qty = parseNumericCell(get('quantity'));
    const manualPrice = parseNumericCell(get('unitPriceExclVat'));
    const manualDeductRate = parseNumericCell(get('contractorRateInclVat'));
    const notes = get('notes');

    if (!receiptNo || !deliveryDate || !supplier) {
      errors.push(
        `แถว ${rowNumber}: กรุณาระบุ เลขที่ DO / ใบส่งของ, วันที่ในบิล และ ผู้ขาย / แพลนต์คอนกรีต ให้ครบ`
      );
      return;
    }
    if (!alloc) {
      errors.push(
        `แถว ${rowNumber}: การจัดสรร "${get('allocationMode')}" ต้องเป็น "หักผู้รับเหมา" หรือ "เข้ากองกลาง"`
      );
      return;
    }
    if (!strength || qty === null || qty <= 0) {
      errors.push(`แถว ${rowNumber}: กรุณาระบุ กำลังอัด (str.) และ จำนวน (คิว) มากกว่า 0`);
      return;
    }
    if (alloc === 'SINGLE' && !contractor) {
      errors.push(`แถว ${rowNumber}: กรณี "หักผู้รับเหมา" ต้องระบุ ชื่อผู้รับเหมา`);
      return;
    }
    if (alloc === 'CENTRAL_STORE' && !kmRange) {
      errors.push(`แถว ${rowNumber}: กรณี "เข้ากองกลาง" ต้องระบุ ช่วง กม. / จุดเท`);
      return;
    }

    const dupKey = `${receiptNo.toLowerCase()}__${supplier.toLowerCase()}`;
    if (seenKeys.has(dupKey)) {
      errors.push(`แถว ${rowNumber}: บิล "${receiptNo}" ของ "${supplier}" ซ้ำกับข้อมูลที่มีอยู่แล้ว`);
      return;
    }
    seenKeys.add(dupKey);

    const poCheck = resolvePoForTrack(ctx.purchaseOrders, 'concrete', orderNo, ctx.role);
    if (poCheck.error) {
      errors.push(`แถว ${rowNumber}: ${poCheck.error}`);
      return;
    }

    const boqMatch =
      findBoqItem(ctx.boqItems, boqCode) ||
      (poCheck.po?.lines[0]?.boqItemId
        ? ctx.boqItems.find((b) => b.id === poCheck.po!.lines[0].boqItemId)
        : undefined);

    const resolvedPrice = resolveEffectiveConcretePrice(
      ctx.concretePrices,
      ctx.projectId,
      strength,
      supplier,
      deliveryDate
    );
    const resolvedDeduct = resolveEffectiveContractorPrice(
      ctx.contractorPrices,
      ctx.projectId,
      strength,
      job,
      deliveryDate
    );

    const unitPriceExclVat =
      manualPrice !== null && manualPrice > 0
        ? round2(manualPrice)
        : resolvedPrice?.priceExclVat ?? 0;

    if (unitPriceExclVat <= 0) {
      warnings.push(
        `แถว ${rowNumber} (${receiptNo}): ไม่พบราคากลางและไม่ได้ระบุราคาใน CSV (บันทึกเป็น 0.00 บาท)`
      );
    }

    const deductRateInclVat =
      alloc === 'CENTRAL_STORE'
        ? 0
        : manualDeductRate !== null && manualDeductRate > 0
        ? round2(manualDeductRate)
        : resolvedDeduct?.rateInclVat ?? 0;

    rows.push({
      projectId: ctx.projectId,
      materialTrack: 'concrete',
      receiptNo,
      deliveryDate,
      poId: poCheck.po?.id,
      orderNo: poCheck.po ? poCheck.po.orderNo : orderNo,
      supplier,
      allocationMode: alloc,
      contractor: alloc === 'CENTRAL_STORE' ? 'เข้ากองกลางไซต์งาน' : contractor,
      job,
      company: ctx.companyName,
      kmRange,
      boqCodeOrLabel: boqMatch ? boqMatch.itemCode : '',
      boqItemId: boqMatch?.id,
      lines: [
        {
          id: `dol-imp-${Date.now()}-${idx}`,
          poLineId: poCheck.po?.lines[0]?.id,
          itemCode: productCode || resolvedPrice?.productCode || '',
          description: strength,
          unit: resolvedPrice?.unit || 'คิว',
          quantity: round2(qty),
          unitPriceExclVat,
          discount: 0,
          contractorRateInclVat: deductRateInclVat,
          boqItemId: boqMatch?.id,
        },
      ],
      notes,
    });
  });

  return { rows, errors, warnings, totalInputRows: dataRows.length };
}

export function parseGeneralDoCsv(
  rawText: string,
  ctx: DoImportContext
): CsvParseResult<DoImportPayload> {
  const { grid } = parseDelimitedGrid(rawText);
  const cols = [
    'receiptNo',
    'deliveryDate',
    'orderNo',
    'supplier',
    'allocationMode',
    'contractor',
    'job',
    'kmRange',
    'hasVat',
    'boqCode',
    'itemCode',
    'description',
    'unit',
    'quantity',
    'unitPriceExclVat',
    'discount',
    'contractorRateInclVat',
    'notes',
  ];
  const { dataRows } = buildRowExtractor(grid, cols, {
    receiptNo: ['เลขที่ DO / ใบส่งของ*', 'เลขที่do', 'เลขที่บิล', 'do'],
    deliveryDate: ['วันที่ในบิล (YYYY-MM-DD)*', 'วันที่บิล', 'วันที่ในบิล', 'วันที่รับ'],
    orderNo: ['เลขที่ PO', 'เลขที่po', 'po'],
    supplier: ['ผู้ขาย / ร้านค้า*', 'ผู้ขาย', 'ร้านค้า'],
    allocationMode: ['การจัดสรร (หักผู้รับเหมา / เข้าสโตร์ / แบ่งจ่ายหลายช่าง)*', 'การจัดสรร', 'รูปแบบจัดสรร', 'โหมด'],
    contractor: ['ชื่อผู้รับเหมา (กรณีหักผู้รับเหมา)', 'ผู้รับเหมา', 'ผู้เบิก'],
    job: ['งาน (งานจ้าง)', 'งาน', 'งานจ้าง'],
    kmRange: ['ช่วง กม. / จุดลง', 'ช่วงกม', 'จุดลง', 'จุดใช้งาน'],
    hasVat: ['คิด VAT 7% (มี / ไม่มี)', 'คิด VAT 7%', 'คิดvat', 'มีvat', 'vat'],
    boqCode: ['รหัส BOQ', 'รหัสboq', 'boq'],
    itemCode: ['รหัสสินค้า'],
    description: ['รายการสินค้า*', 'รายการสินค้า', 'รายการวัสดุ', 'ชื่อสินค้า'],
    unit: ['หน่วย'],
    quantity: ['จำนวน'],
    unitPriceExclVat: ['หน่วยละ (ก่อน VAT)*', 'หน่วยละ', 'ราคาต่อหน่วย', 'ราคาก่อนvat'],
    discount: ['ส่วนลด (บาท)', 'ส่วนลด'],
    contractorRateInclVat: ['เรทหักต่อหน่วย (เว้นว่าง=คำนวณอัตโนมัติ)', 'เรทหักต่อหน่วย', 'เรทหักช่าง', 'เรทหัก'],
    notes: ['หมายเหตุ'],
  });

  const existingKeys = new Set(
    ctx.existingDos.map(
      (d) => `${d.receiptNo.trim().toLowerCase()}__${d.supplier.trim().toLowerCase()}`
    )
  );

  interface GroupBucket {
    firstRowNumber: number;
    receiptNo: string;
    deliveryDate: string;
    orderNo: string;
    supplier: string;
    alloc: AllocationMode;
    contractor: string;
    job: string;
    kmRange: string;
    hasVat: boolean;
    boqCode: string;
    notes: string;
    po?: PurchaseOrder;
    boqItem?: BoqItem;
    lines: DeliveryOrderLine[];
  }

  const groups = new Map<string, GroupBucket>();
  const errors: string[] = [];
  const warnings: string[] = [];

  dataRows.forEach(({ rowNumber, get }, lineIdx) => {
    const receiptNo = get('receiptNo');
    const deliveryDate = normalizeDateIso(get('deliveryDate'));
    const orderNo = get('orderNo');
    const supplier = get('supplier');
    const alloc = parseAllocationValue(get('allocationMode'), true);
    const contractor = get('contractor');
    const job = get('job');
    const kmRange = get('kmRange');
    const hasVat = parseBooleanCell(get('hasVat'), true);
    const boqCode = get('boqCode');
    const itemCode = get('itemCode');
    const description = get('description');
    const unit = get('unit') || 'ชิ้น';
    const quantity = parseNumericCell(get('quantity'));
    const unitPriceExclVat = parseNumericCell(get('unitPriceExclVat')) ?? 0;
    const discount = parseNumericCell(get('discount')) ?? 0;
    const overrideRate = parseNumericCell(get('contractorRateInclVat'));
    const notes = get('notes');

    if (!receiptNo || !deliveryDate || !supplier) {
      errors.push(
        `แถว ${rowNumber}: กรุณาระบุ เลขที่ DO / ใบส่งของ, วันที่ในบิล และ ผู้ขาย / ร้านค้า ให้ครบ`
      );
      return;
    }
    if (!alloc) {
      errors.push(
        `แถว ${rowNumber}: การจัดสรร "${get('allocationMode')}" ต้องเป็น "หักผู้รับเหมา", "เข้าสโตร์" หรือ "แบ่งจ่ายหลายช่าง"`
      );
      return;
    }
    if (!description || quantity === null || quantity <= 0) {
      errors.push(`แถว ${rowNumber}: กรุณาระบุ รายการสินค้า และ จำนวน มากกว่า 0`);
      return;
    }
    if (alloc === 'SINGLE' && !contractor) {
      errors.push(`แถว ${rowNumber}: กรณี "หักผู้รับเหมา" ต้องระบุ ชื่อผู้รับเหมา`);
      return;
    }

    const groupKey = `${receiptNo.toLowerCase()}__${supplier.toLowerCase()}`;
    if (existingKeys.has(groupKey)) {
      errors.push(`แถว ${rowNumber}: บิล "${receiptNo}" ของ "${supplier}" มีในระบบแล้ว`);
      return;
    }

    let bucket = groups.get(groupKey);
    if (!bucket) {
      const poCheck = resolvePoForTrack(ctx.purchaseOrders, 'general', orderNo, ctx.role);
      if (poCheck.error) {
        errors.push(`แถว ${rowNumber}: ${poCheck.error}`);
        return;
      }
      const boqItem = findBoqItem(ctx.boqItems, boqCode);
      bucket = {
        firstRowNumber: rowNumber,
        receiptNo,
        deliveryDate,
        orderNo: poCheck.po ? poCheck.po.orderNo : orderNo,
        supplier,
        alloc,
        contractor:
          alloc === 'CENTRAL_STORE'
            ? 'เข้าสโตร์กลาง'
            : alloc === 'MULTI'
            ? 'แบ่งจ่ายหลายช่าง (สโตร์)'
            : contractor,
        job,
        kmRange,
        hasVat,
        boqCode,
        notes,
        po: poCheck.po,
        boqItem,
        lines: [],
      };
      groups.set(groupKey, bucket);
    } else if (bucket.deliveryDate !== deliveryDate || bucket.alloc !== alloc) {
      warnings.push(
        `แถว ${rowNumber} (${receiptNo}): หัวบิลแตกต่างจากแถว ${bucket.firstRowNumber} ระบบยึดหัวบิลจากแถวแรก`
      );
    }

    const tempLine: DeliveryOrderLine = {
      id: `dol-imp-${Date.now()}-${lineIdx}`,
      itemCode,
      description,
      unit,
      quantity: round2(quantity),
      unitPriceExclVat: round2(Math.max(0, unitPriceExclVat)),
      discount: round2(Math.max(0, discount)),
      contractorRateInclVat: 0,
    };
    const matchedPoLine = bucket.po
      ? matchDoLineToPoLine(tempLine, bucket.po.lines)
      : undefined;
    const netLine = getLineTotalExclVat(tempLine);
    const effectiveUnit = tempLine.quantity > 0 ? netLine / tempLine.quantity : tempLine.unitPriceExclVat;
    const contractorRateInclVat =
      overrideRate !== null && overrideRate >= 0
        ? round2(overrideRate)
        : round2(effectiveUnit * (bucket.hasVat ? 1.07 : 1));
    const lineBoq = findBoqItem(ctx.boqItems, boqCode);

    bucket.lines.push({
      ...tempLine,
      poLineId: matchedPoLine?.id,
      itemCode: itemCode || matchedPoLine?.itemCode || '',
      contractorRateInclVat,
      boqItemId: lineBoq?.id || matchedPoLine?.boqItemId || bucket.boqItem?.id,
    });
  });

  const rows: DoImportPayload[] = Array.from(groups.values()).map((g) => ({
    projectId: ctx.projectId,
    materialTrack: 'general',
    receiptNo: g.receiptNo,
    deliveryDate: g.deliveryDate,
    poId: g.po?.id,
    orderNo: g.orderNo,
    supplier: g.supplier,
    allocationMode: g.alloc,
    contractor: g.contractor,
    job: g.job,
    company: ctx.companyName,
    kmRange: g.kmRange,
    boqCodeOrLabel: g.boqItem ? g.boqItem.itemCode : '',
    boqItemId: g.boqItem?.id,
    lines: g.lines,
    notes: g.notes,
  }));

  return { rows, errors, warnings, totalInputRows: dataRows.length };
}

export function parseGeneralMaterialIssuesCsv(
  rawText: string,
  projectId: string,
  deliveryOrders: DeliveryOrder[],
  existingIssues: MaterialIssueRecord[]
): CsvParseResult<Omit<MaterialIssueRecord, 'id' | 'deductDocNo'>> {
  const { grid } = parseDelimitedGrid(rawText);
  const cols = [
    'receiptNo',
    'supplier',
    'itemDescription',
    'unit',
    'issueDate',
    'contractor',
    'kmRange',
    'job',
    'issuedQty',
    'deductAmountInclVat',
  ];
  const { dataRows } = buildRowExtractor(grid, cols, {
    receiptNo: ['เลขที่ DO อ้างอิง*', 'เลขที่do', 'เลขที่บิล', 'do'],
    supplier: ['ผู้ขาย / ร้านค้า', 'ผู้ขาย', 'ร้านค้า'],
    itemDescription: ['รายการวัสดุ*', 'รายการวัสดุ', 'รายการสินค้า', 'ชื่อสินค้า'],
    unit: ['หน่วย'],
    issueDate: ['วันที่เบิก (YYYY-MM-DD)*', 'วันที่เบิก', 'วันที่'],
    contractor: ['ผู้รับเหมา / ผู้เบิก*', 'ผู้รับเหมา', 'ผู้เบิก', 'ช่าง'],
    kmRange: ['ช่วง กม. / จุดใช้งาน', 'ช่วงกม', 'จุดใช้งาน', 'จุดลง'],
    job: ['งาน (งานจ้าง)', 'งาน', 'งานจ้าง'],
    issuedQty: ['จำนวนที่เบิก*', 'จำนวนที่เบิก', 'จำนวนเบิก', 'จำนวน'],
    deductAmountInclVat: ['ยอดหักรวม VAT (เว้นว่าง=คำนวณอัตโนมัติ)', 'ยอดหักรวมvat', 'ยอดหัก', 'จำนวนเงินหัก'],
  });

  const storeDos = deliveryOrders.filter(
    (d) =>
      d.materialTrack === 'general' &&
      (d.allocationMode === 'CENTRAL_STORE' || d.allocationMode === 'MULTI')
  );

  // Track already issued qty per DO line
  const issuedMap = new Map<string, number>();
  existingIssues.forEach((m) => {
    const k = `${m.deliveryOrderId}__${m.deliveryOrderLineId}`;
    issuedMap.set(k, round2((issuedMap.get(k) || 0) + Number(m.issuedQty || 0)));
  });

  const rows: Omit<MaterialIssueRecord, 'id' | 'deductDocNo'>[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];

  dataRows.forEach(({ rowNumber, get }) => {
    const receiptNo = get('receiptNo');
    const supplier = get('supplier');
    const itemDescription = get('itemDescription');
    const unit = get('unit');
    const issueDate = normalizeDateIso(get('issueDate'));
    const contractor = get('contractor');
    const kmRange = get('kmRange');
    const job = get('job');
    const issuedQty = parseNumericCell(get('issuedQty'));
    const manualDeduct = parseNumericCell(get('deductAmountInclVat'));

    if (!receiptNo || !itemDescription || !issueDate || !contractor) {
      errors.push(
        `แถว ${rowNumber}: กรุณาระบุ เลขที่ DO อ้างอิง, รายการวัสดุ, วันที่เบิก และ ผู้รับเหมา / ผู้เบิก ให้ครบ`
      );
      return;
    }
    if (issuedQty === null || issuedQty <= 0) {
      errors.push(`แถว ${rowNumber}: จำนวนที่เบิก ต้องมากกว่า 0`);
      return;
    }

    const doMatch = storeDos.find(
      (d) =>
        d.receiptNo.trim().toLowerCase() === receiptNo.toLowerCase() &&
        (!supplier || d.supplier.trim().toLowerCase() === supplier.toLowerCase())
    );
    if (!doMatch) {
      errors.push(
        `แถว ${rowNumber}: ไม่พบบิลวัสดุทั่วไปแบบสโตร์กลาง/แบ่งจ่ายหลายช่าง เลขที่ "${receiptNo}"`
      );
      return;
    }

    const lineMatch = doMatch.lines.find(
      (l) =>
        (l.description.trim().toLowerCase() === itemDescription.toLowerCase() ||
          (l.itemCode && l.itemCode.trim().toLowerCase() === itemDescription.toLowerCase())) &&
        (!unit || l.unit.trim().toLowerCase() === unit.toLowerCase())
    );
    if (!lineMatch) {
      errors.push(
        `แถว ${rowNumber}: ไม่พบรายการ "${itemDescription}" ในบิล "${doMatch.receiptNo}"`
      );
      return;
    }

    const balanceKey = `${doMatch.id}__${lineMatch.id}`;
    const alreadyIssued = issuedMap.get(balanceKey) || 0;
    const remaining = round2(lineMatch.quantity - alreadyIssued);
    if (issuedQty > remaining + 0.001) {
      errors.push(
        `แถว ${rowNumber}: เบิก "${lineMatch.description}" ${issuedQty} ${lineMatch.unit} เกินยอดคงเหลือในบิล (${remaining} ${lineMatch.unit})`
      );
      return;
    }
    issuedMap.set(balanceKey, round2(alreadyIssued + issuedQty));

    const lineNet = getLineTotalExclVat(lineMatch);
    const unitCostExclVat =
      lineMatch.quantity > 0
        ? round2(lineNet / lineMatch.quantity)
        : round2(lineMatch.unitPriceExclVat);
    const autoRateIncl =
      lineMatch.contractorRateInclVat > 0
        ? lineMatch.contractorRateInclVat
        : round2(unitCostExclVat * 1.07);
    const deductAmountInclVat =
      manualDeduct !== null && manualDeduct >= 0
        ? round2(manualDeduct)
        : round2(issuedQty * autoRateIncl);

    rows.push({
      projectId,
      deliveryOrderId: doMatch.id,
      deliveryOrderLineId: lineMatch.id,
      itemDescription: lineMatch.description,
      unit: lineMatch.unit,
      issueDate,
      contractor,
      kmRange,
      job,
      issuedQty: round2(issuedQty),
      unitCostExclVat,
      deductAmountInclVat,
    });
  });

  return { rows, errors, warnings, totalInputRows: dataRows.length };
}

function parseTransportModeValue(raw: string): StoneTransportMode | null {
  const clean = (raw || '').trim().toUpperCase();
  if (clean === 'HIRED' || clean.includes('จ้างขน')) return 'HIRED';
  if (clean === 'SELF_HAUL' || clean.includes('ขนเอง') || clean.includes('รถบริษัท')) {
    return 'SELF_HAUL';
  }
  return null;
}

function parseStoneDestValue(raw: string): StoneDestination | null {
  const clean = (raw || '').trim().toUpperCase();
  if (clean === 'PLANT_A' || clean.includes('สต็อก') || clean.includes('ไม่หัก')) {
    return 'PLANT_A';
  }
  if (clean === 'CONTRACTOR' || clean.includes('ผู้รับเหมา') || clean.includes('หักช่าง')) {
    return 'CONTRACTOR';
  }
  return null;
}

export function parseStoneDoCsv(
  rawText: string,
  ctx: DoImportContext
): CsvParseResult<DoImportPayload> {
  const { grid } = parseDelimitedGrid(rawText);
  const cols = [
    'receiptNo',
    'deliveryDate',
    'orderNo',
    'supplier',
    'transportMode',
    'transporter',
    'truckPlate',
    'stoneType',
    'unit',
    'inBill',
    'outBill',
    'stoneUnitPrice',
    'scaleTicketNo',
    'inScale',
    'outScale',
    'freightRoute',
    'freightDistanceKm',
    'freightWeightBasis',
    'freightRate',
    'destination',
    'contractor',
    'job',
    'kmRange',
    'boqCode',
    'notes',
  ];
  const { dataRows } = buildRowExtractor(grid, cols, {
    receiptNo: ['เลขที่ DO / ใบส่งของ*', 'เลขที่do', 'เลขที่บิล', 'do'],
    deliveryDate: ['วันที่ในบิล (YYYY-MM-DD)*', 'วันที่บิล', 'วันที่ในบิล', 'วันที่รับ'],
    orderNo: ['เลขที่ PO', 'เลขที่po', 'po'],
    supplier: ['โรงโม่ / ผู้ขาย*', 'โรงโม่', 'ผู้ขาย'],
    transportMode: ['การขนส่ง (จ้างขน / ขนเอง)*', 'รูปแบบขนส่ง', 'การขนส่ง'],
    transporter: ['ผู้รับจ้างขนส่ง / รถบรรทุก', 'ผู้รับจ้างขนส่ง', 'รถบรรทุก', 'ขนส่ง'],
    truckPlate: ['ทะเบียนรถ', 'ทะเบียน'],
    stoneType: ['ประเภทหิน-ทราย*', 'ประเภทหิน', 'ประเภทหินทราย', 'ชนิดหิน'],
    unit: ['หน่วย (ตัน / คิว / เที่ยว)*', 'หน่วย'],
    inBill: ['นน.เข้า (บิล) หรือจำนวนสุทธิ*', 'นนเข้าบิล', 'จำนวนตามบิล'],
    outBill: ['นน.ออก (บิล) (0 ถ้าไม่ใช่ตัน)', 'นนออกบิล'],
    stoneUnitPrice: ['ราคาหินต่อหน่วย (เว้นว่าง=ดึงราคากลาง)', 'ราคาหินต่อหน่วย', 'ราคาหิน'],
    scaleTicketNo: ['เลขที่ตั๋วชั่ง', 'ตั๋วชั่ง'],
    inScale: ['นน.เข้า (ชั่ง)', 'นนเข้าชั่ง', 'จำนวนชั่ง'],
    outScale: ['นน.ออก (ชั่ง)', 'นนออกชั่ง'],
    freightRoute: ['เส้นทางขนส่ง', 'เส้นทาง'],
    freightDistanceKm: ['ระยะทาง (กม.)', 'ระยะทางกม', 'ระยะทาง'],
    freightWeightBasis: ['ฐานน้ำหนัก (ตาม DO / ตามชั่ง / รวมวัสดุ)', 'ฐานน้ำหนัก'],
    freightRate: ['ค่าบรรทุกต่อหน่วย (เว้นว่าง=ดึงราคากลาง)', 'ค่าบรรทุกต่อหน่วย', 'ราคาบรรทุก'],
    destination: ['ปลายทาง (สะสมสต็อก / ลงงานผู้รับเหมา)*', 'ปลายทางลงของ', 'ปลายทาง'],
    contractor: ['ชื่อผู้รับเหมา (กรณีลงงานผู้รับเหมา)', 'ผู้รับเหมา', 'ช่าง'],
    job: ['งาน (งานจ้าง)', 'งาน', 'งานจ้าง'],
    kmRange: ['ช่วง กม. / จุดลง*', 'ช่วงกม', 'จุดเท', 'จุดลง'],
    boqCode: ['รหัส BOQ', 'รหัสboq', 'boq'],
    notes: ['หมายเหตุ'],
  });

  const rows: DoImportPayload[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const seenKeys = new Set(
    ctx.existingDos.map(
      (d) => `${d.receiptNo.trim().toLowerCase()}__${d.supplier.trim().toLowerCase()}`
    )
  );

  dataRows.forEach(({ rowNumber, get }, idx) => {
    const receiptNo = get('receiptNo');
    const deliveryDate = normalizeDateIso(get('deliveryDate'));
    const orderNo = get('orderNo');
    const supplier = get('supplier');
    const transportMode = parseTransportModeValue(get('transportMode'));
    const rawTransporter = get('transporter');
    const truckPlate = get('truckPlate');
    const stoneType = get('stoneType');
    const unitInput = get('unit') || 'ตัน';
    const inBill = parseNumericCell(get('inBill')) ?? 0;
    const outBillRaw = parseNumericCell(get('outBill')) ?? 0;
    const manualStonePrice = parseNumericCell(get('stoneUnitPrice'));
    const scaleTicketNo = get('scaleTicketNo');
    const rawInScale = parseNumericCell(get('inScale'));
    const outScaleRaw = parseNumericCell(get('outScale')) ?? 0;
    const freightRoute = get('freightRoute');
    const freightDistanceKm = parseNumericCell(get('freightDistanceKm'));
    const rawWeightBasis = parseFreightWeightBasisValue(get('freightWeightBasis'));
    const manualFreightRate = parseNumericCell(get('freightRate'));
    const destination = parseStoneDestValue(get('destination'));
    const contractor = get('contractor');
    const job = get('job');
    const kmRange = get('kmRange');
    const boqCode = get('boqCode');
    const notes = get('notes');

    if (!receiptNo || !deliveryDate || !supplier || !stoneType) {
      errors.push(
        `แถว ${rowNumber}: กรุณาระบุ เลขที่ DO / ใบส่งของ, วันที่ในบิล, โรงโม่ / ผู้ขาย และ ประเภทหิน-ทราย ให้ครบ`
      );
      return;
    }
    if (!transportMode) {
      errors.push(
        `แถว ${rowNumber}: การขนส่ง "${get('transportMode')}" ต้องเป็น "จ้างขน" หรือ "ขนเอง"`
      );
      return;
    }
    if (!destination) {
      errors.push(
        `แถว ${rowNumber}: ปลายทาง "${get('destination')}" ต้องเป็น "สะสมสต็อก" หรือ "ลงงานผู้รับเหมา"`
      );
      return;
    }
    if (destination === 'PLANT_A' && !kmRange) {
      errors.push(`แถว ${rowNumber}: กรณี "สะสมสต็อก" ต้องระบุ ช่วง กม. / จุดลง`);
      return;
    }
    if (destination === 'CONTRACTOR' && !contractor) {
      errors.push(`แถว ${rowNumber}: กรณี "ลงงานผู้รับเหมา" ต้องระบุ ชื่อผู้รับเหมา`);
      return;
    }

    const dupKey = `${receiptNo.toLowerCase()}__${supplier.toLowerCase()}`;
    if (seenKeys.has(dupKey)) {
      errors.push(`แถว ${rowNumber}: บิล "${receiptNo}" ของ "${supplier}" มีในระบบแล้ว`);
      return;
    }
    seenKeys.add(dupKey);

    const poCheck = resolvePoForTrack(ctx.purchaseOrders, 'stone', orderNo, ctx.role);
    if (poCheck.error) {
      errors.push(`แถว ${rowNumber}: ${poCheck.error}`);
      return;
    }

    const resolvedFreight =
      transportMode === 'HIRED'
        ? resolveEffectiveFreightPrice(
            ctx.freightPrices,
            ctx.projectId,
            freightRoute,
            freightDistanceKm && freightDistanceKm > 0 ? freightDistanceKm : undefined,
            deliveryDate
          )
        : null;

    const effectiveWeightBasis: FreightWeightBasis | undefined =
      transportMode === 'SELF_HAUL'
        ? undefined
        : resolvedFreight?.weightBasis || rawWeightBasis || 'DO_BILL';

    const isIncludedFreight =
      transportMode === 'HIRED' && effectiveWeightBasis === 'INCLUDED_IN_MATERIAL';

    if (transportMode === 'HIRED' && !isIncludedFreight && !rawTransporter) {
      errors.push(`แถว ${rowNumber}: กรณี "จ้างขน" ต้องระบุ ผู้รับจ้างขนส่ง / รถบรรทุก`);
      return;
    }

    const routeOrDrop = freightRoute || kmRange;
    const resolvedStone = resolveEffectiveStonePrice(
      ctx.stonePrices,
      ctx.projectId,
      supplier,
      stoneType,
      deliveryDate,
      {
        includeFreightOnly: isIncludedFreight,
        routeOrDropLocation: routeOrDrop,
        unit: unitInput,
      }
    );

    const effectiveUnit = resolvedStone ? resolvedStone.unit : unitInput;
    const isTon = effectiveUnit === 'ตัน';
    const effInBill = inBill;
    const effOutBill = isTon ? outBillRaw : 0;
    const effInScale = rawInScale !== null ? rawInScale : effInBill;
    const effOutScale = isTon ? outScaleRaw : 0;

    const effectiveStonePrice =
      manualStonePrice !== null && manualStonePrice > 0
        ? round2(manualStonePrice)
        : resolvedStone?.priceExclVat ?? 0;

    const effectiveFreightRate =
      transportMode === 'SELF_HAUL' || isIncludedFreight
        ? 0
        : manualFreightRate !== null && manualFreightRate > 0
        ? round2(manualFreightRate)
        : resolvedFreight?.ratePerTon ?? 0;

    const metrics = computeStoneMetrics({
      inBill: effInBill,
      outBill: effOutBill,
      inScale: effInScale,
      outScale: effOutScale,
      stoneUnitPrice: effectiveStonePrice,
      freightRate: effectiveFreightRate,
      freightWeightBasis: effectiveWeightBasis,
    });

    if (metrics.netBill <= 0) {
      errors.push(
        `แถว ${rowNumber}: ปริมาณสุทธิตามบิล (นน.เข้า - นน.ออก) ต้องมากกว่า 0`
      );
      return;
    }

    if (effectiveStonePrice <= 0) {
      warnings.push(
        `แถว ${rowNumber} (${receiptNo}): ไม่พบราคาหินกลางและไม่ได้กรอกราคาหินใน CSV`
      );
    }

    const boqMatch =
      findBoqItem(ctx.boqItems, boqCode) ||
      (poCheck.po?.lines[0]?.boqItemId
        ? ctx.boqItems.find((b) => b.id === poCheck.po!.lines[0].boqItemId)
        : undefined);

    const effectiveTransporter =
      transportMode === 'SELF_HAUL'
        ? rawTransporter
          ? `ขนเอง (${rawTransporter})`
          : 'ขนเอง (รถบริษัท)'
        : rawTransporter || (isIncludedFreight ? 'ผู้ขายจัดส่ง (รวมในค่าวัสดุ)' : '');

    rows.push({
      projectId: ctx.projectId,
      materialTrack: 'stone',
      receiptNo,
      deliveryDate,
      poId: poCheck.po?.id,
      orderNo: poCheck.po ? poCheck.po.orderNo : orderNo,
      supplier,
      contractor:
        destination === 'PLANT_A' ? 'สะสมสต็อก (ไม่หักช่าง)' : contractor,
      job: job || (destination === 'PLANT_A' ? 'สะสมสต็อกหน้างาน' : ''),
      company: ctx.companyName,
      kmRange,
      boqCodeOrLabel: boqMatch ? boqMatch.itemCode : '',
      boqItemId: boqMatch?.id,
      lines: [
        {
          id: `dol-imp-${Date.now()}-${idx}`,
          poLineId: poCheck.po?.lines[0]?.id,
          itemCode: boqMatch?.itemCode || 'STONE',
          description: stoneType,
          unit: effectiveUnit,
          quantity: metrics.netScale || metrics.netBill,
          unitPriceExclVat: effectiveStonePrice,
          discount: 0,
          contractorRateInclVat:
            destination === 'CONTRACTOR'
              ? round2((effectiveStonePrice + effectiveFreightRate) * 1.07)
              : 0,
          boqItemId: boqMatch?.id,
        },
      ],
      stoneInfo: {
        transportMode,
        transporter: effectiveTransporter,
        truckPlate,
        stoneType,
        unit: effectiveUnit,
        inBill: effInBill,
        outBill: effOutBill,
        netBill: metrics.netBill,
        stoneUnitPrice: effectiveStonePrice,
        stoneTotal: metrics.stoneTotal,
        scaleTicketNo,
        inScale: effInScale,
        outScale: effOutScale,
        netScale: metrics.netScale,
        weightDiff: metrics.weightDiff,
        weightDiffPct: metrics.weightDiffPct,
        freightRate: effectiveFreightRate,
        freightTotal: transportMode === 'SELF_HAUL' ? 0 : metrics.freightTotal,
        freightRoute: transportMode === 'HIRED' && freightRoute ? freightRoute : undefined,
        freightDistanceKm:
          transportMode === 'HIRED' && freightDistanceKm && freightDistanceKm > 0
            ? freightDistanceKm
            : resolvedFreight?.distanceKm,
        freightWeightBasis: effectiveWeightBasis,
        destination,
        freightBillingDocNo: '',
      },
      notes,
    });
  });

  return { rows, errors, warnings, totalInputRows: dataRows.length };
}

export type PartnerCsvCodeGroup =
  | 'STANDARD'
  | 'AFFILIATE'
  | 'GOV'
  | 'NON_EXPRESS'
  | 'CONTROL';

export type PartnerCsvAction = 'CREATE' | 'UPDATE' | 'UNCHANGED';

export interface PartnerCsvImportRow {
  rowNumber: number;
  vendorCode: string;
  codeGroup: PartnerCsvCodeGroup;
  name: string;
  accountHolderName: string;
  col4Raw: string;
  usedCol4AsName: boolean;
  roles: PartnerRole[];
  taxEntityType?: PartnerTaxEntityType;
  phone?: string;
  contactNote?: string;
  branchName?: string;
  bankAccount?: Omit<PartnerBankAccount, 'id'>;
  rawBankName?: string;
  matchedPartnerId?: string;
  matchedExistingName?: string;
  nameDiffersFromExisting?: boolean;
  action: PartnerCsvAction;
  diffLabels: string[];
}

export interface PartnerCsvSkippedRow {
  rowNumber: number;
  vendorCode?: string;
  reason: string;
}

export interface PartnerCsvParseResult extends CsvParseResult<PartnerCsvImportRow> {
  skippedRows: PartnerCsvSkippedRow[];
}

export const PARTNER_MASTER_SAMPLE_CSV = [
  'เลือกเจ้าหนี้ (สูตร),รหัส,ชื่อ บัญชี รับเงินโอน (ชื่อตามหน้าสมุดบัญชี),ชื่อ บริษัท / ร้านค้า / ผู้รับเหมา,หมายเหตุ,ชื่อใช้ออก-WHT,ธนาคาร,ค่าธรรมเนียม,สาขา,เลข/บัญชี,ประเภทบัญชี,ข้อมูลติดต่อ',
  '103-01-005 บจก.77 อะไหล่ยนต์,103-01-005,บจก.77 อะไหล่ยนต์,,,,กรุงไทย,,ถนนธานี,284-0-660091,ออมทรัพย์,',
  '102-01-002 นางปิ่นฤทัย อาจบัณฑิต (ร้านวงษ์พิเดช),102-01-002,นางปิ่นฤทัย อาจบัณฑิต,ร้านวงษ์พิเดช,,,กรุงไทย,,บรบือ,417-0-27516-0,ออมทรัพย์,081-999-0001',
  '101-01-021 บจก.พูนผลโลจิสติคส์ (ไทยแลนด์) (ขนส่ง),101-01-021,บจก.พูนผลโลจิสติคส์ (ไทยแลนด์),ขนส่ง,,,กรุงไทย,,,677-7-121595,ออมทรัพย์,',
  '103-01-034 บจก.ดำรงค์ อินเตอร์1979 (เช็คเงินสด),103-01-034,บจก.ดำรงค์ อินเตอร์1979,เช็คเงินสด,,,,,,,,',
].join('\n');

export function decodeCsvArrayBuffer(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    try {
      return new TextDecoder('windows-874').decode(buffer);
    } catch {
      return new TextDecoder('utf-8').decode(buffer);
    }
  }
}

const GENERAL_COL4_EXACT_TAGS = new Set([
  'เงินสด',
  '(เงินสด)',
  'เงินสดย่อย',
  'เช็คเงินสด',
  'เช็ค',
  'โอน',
  'แสกนจ่าย',
  'สแกนจ่าย',
  'ผู้รับเหมา',
  'ขนส่ง',
  'ค่าขนส่ง',
  'สำหรับคุม excel',
  'น้ำมันเตา',
  'วัสดุสิ้นเปลือง',
  'กล่องกระดาษ',
  'กรวยจราจร',
  'ณาปนกิจศพ',
  'ฌาปนกิจศพ',
]);

function stripTrailingCashMarker(raw: string): { clean: string; hadCashTag: boolean } {
  const cleaned = cleanDuplicateThaiCombiningMarks(raw);
  const stripped = cleaned
    .replace(/\s*\(\(เงินสด\)\)\s*$/g, '')
    .replace(/\s*\(เงินสด\)\s*$/g, '')
    .trim();
  return { clean: stripped, hadCashTag: stripped !== cleaned };
}

function isCol4GeneralTagOrNote(col4: string): boolean {
  const clean = cleanDuplicateThaiCombiningMarks(col4);
  if (!clean) return true;
  const lower = clean.toLowerCase();
  if (GENERAL_COL4_EXACT_TAGS.has(lower)) return true;
  if (/^\(?\s*(เงินสด|เงินสดย่อย|เช็คเงินสด)\s*\)?$/i.test(clean)) return true;
  if (/^(ค่า|จำหน่าย|สำหรับคุม)/i.test(clean)) return true;
  return false;
}

function classifyExpressCodeGroup(code: string): PartnerCsvCodeGroup {
  if (/^000-/i.test(code)) return 'AFFILIATE';
  if (/^100-/i.test(code)) return 'GOV';
  if (/^(111|120|121|130)-/i.test(code) || code === '131-000') return 'CONTROL';
  if (/^131-/i.test(code)) return 'NON_EXPRESS';
  return 'STANDARD';
}

function inferTaxEntityFromThaiName(name: string): PartnerTaxEntityType | undefined {
  const clean = cleanDuplicateThaiCombiningMarks(name);
  if (
    /^(บริษัท|บจก\.?|บจ\.?|บมจ\.?|ห้างหุ้นส่วนจำกัด|หจก\.?|ห\.จ\.ก\.?|หจ\.?|กิจการร่วมค้า|องค์การ)/i.test(
      clean
    ) ||
    /(จำกัด|co\.,?\s*ltd|limited|public company)/i.test(clean)
  ) {
    return 'JURISTIC';
  }
  if (/^(นาย|นางสาว|นาง|น\.ส\.?)\s*/i.test(clean)) {
    return 'INDIVIDUAL';
  }
  return undefined;
}

function inferPartnerRolesFromCsv(
  name: string,
  col4: string,
  memo: string,
  contact: string
): PartnerRole[] {
  const combined = `${name} ${col4} ${memo} ${contact}`.toLowerCase();
  const roles: PartnerRole[] = [];
  if (
    combined.includes('ขนส่ง') ||
    combined.includes('โลจิสติค') ||
    combined.includes('โลจิสติก') ||
    combined.includes('บรรทุก')
  ) {
    roles.push('TRANSPORTER');
  }
  if (
    /ผู้รับเหมา|งาน\s*retianing|งาน\s*retaining|^ช่าง[\s.]|\sช่าง[\s.]/i.test(
      `${name} ${col4} ${contact}`
    )
  ) {
    roles.push('CONTRACTOR');
  }
  if (roles.length === 0) {
    roles.push('SUPPLIER');
  }
  return roles;
}

function splitPhoneAndContactNote(rawContact: string): {
  phone?: string;
  contactNote?: string;
} {
  const clean = cleanDuplicateThaiCombiningMarks(rawContact);
  if (!clean) return {};
  const phoneMatches = clean.match(/0\d{1,2}(?:[-\s]?\d{3,4}){2}/g) || [];
  const phones = Array.from(
    new Set(
      phoneMatches
        .map((m) => m.replace(/\s+/g, '').trim())
        .filter((m) => normalizeTaxDigits(m).length >= 9)
    )
  );
  let leftover = clean;
  phoneMatches.forEach((m) => {
    leftover = leftover.replace(m, ' ');
  });
  leftover = leftover.replace(/[,/|]+/g, ' ').replace(/\s+/g, ' ').trim();
  return {
    phone: phones.length > 0 ? phones.join(', ') : undefined,
    contactNote: leftover || undefined,
  };
}

export function parsePartnerMasterCsv(
  rawText: string,
  existingPartners: PartnerMasterEntry[]
): PartnerCsvParseResult {
  const { grid } = parseDelimitedGrid(rawText);
  const rows: PartnerCsvImportRow[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const skippedRows: PartnerCsvSkippedRow[] = [];

  if (grid.length === 0) {
    return { rows, errors, warnings, skippedRows, totalInputRows: 0 };
  }

  // Detect whether first row is a header row and whether col 0 is the formula column or code column
  const firstRowJoined = grid[0].join(' ').toLowerCase();
  const hasHeader =
    firstRowJoined.includes('รหัส') ||
    firstRowJoined.includes('บัญชี') ||
    firstRowJoined.includes('ธนาคาร') ||
    firstRowJoined.includes('vendor');

  const headerNorms = hasHeader ? grid[0].map(normHeaderKey) : [];
  const findColIdx = (candidates: string[], fallbackIdx: number): number => {
    if (!hasHeader) return fallbackIdx;
    for (let i = 0; i < headerNorms.length; i++) {
      if (candidates.some((c) => headerNorms[i].includes(c))) return i;
    }
    return fallbackIdx;
  };

  // Detect shifted layout (when user removes col 0 formula column and starts directly with รหัส)
  const startsWithCode =
    hasHeader &&
    (headerNorms[0] === 'รหัส' || headerNorms[0] === 'vendorcode' || headerNorms[0] === 'code');

  const idxCode = findColIdx(['รหัส', 'vendorcode', 'code'], startsWithCode ? 0 : 1);
  const idxAccountName = findColIdx(['ชื่อบัญชี', 'รับเงินโอน', 'accountname'], startsWithCode ? 1 : 2);
  const idxPartnerName = findColIdx(['ชื่อบริษัท', 'ร้านค้า', 'ผู้รับเหมา', 'partnername'], startsWithCode ? 2 : 3);
  const idxMemo = findColIdx(['หมายเหตุ', 'note', 'memo'], startsWithCode ? 3 : 4);
  const idxWhtName = findColIdx(['wht', 'ชื่อใช้ออก'], startsWithCode ? 4 : 5);
  const idxBank = findColIdx(['ธนาคาร', 'bank'], startsWithCode ? 5 : 6);
  const idxFee = findColIdx(['ค่าธรรมเนียม', 'fee'], startsWithCode ? 6 : 7);
  const idxBranch = findColIdx(['สาขา', 'branch'], startsWithCode ? 7 : 8);
  const idxAccNo = findColIdx(['เลขบัญชี', 'เลข/บัญชี', 'accountno'], startsWithCode ? 8 : 9);
  const idxAccType = findColIdx(['ประเภทบัญชี', 'accounttype'], startsWithCode ? 9 : 10);
  const idxContact = findColIdx(['ข้อมูลติดต่อ', 'ติดต่อ', 'contact', 'phone'], startsWithCode ? 10 : 11);

  const dataGrid = hasHeader ? grid.slice(1) : grid;
  const seenCsvCodes = new Map<string, number>();

  const existingByCode = new Map<string, PartnerMasterEntry>();
  const existingUncodedByName = new Map<string, PartnerMasterEntry>();
  existingPartners.forEach((p) => {
    const c = normalizeExpressVendorCode(p.vendorCode);
    if (c) {
      existingByCode.set(c, p);
    } else {
      const nk = normalizePartnerKey(cleanDuplicateThaiCombiningMarks(p.name));
      if (nk && !existingUncodedByName.has(nk)) {
        existingUncodedByName.set(nk, p);
      }
    }
  });
  const claimedUncodedIds = new Set<string>();

  dataGrid.forEach((cols, i) => {
    const rowNumber = (hasHeader ? 2 : 1) + i;
    const cell = (idx: number) => cleanDuplicateThaiCombiningMarks(cols[idx] || '');

    const col0 = cell(0);
    const rawCode = normalizeExpressVendorCode(cell(idxCode));
    const col3Raw = cell(idxAccountName);
    const col4Raw = cell(idxPartnerName);
    const col5Memo = cell(idxMemo);
    const col6Wht = cell(idxWhtName);
    const col7Bank = cell(idxBank);
    const col8Fee = cell(idxFee);
    const col9Branch = cell(idxBranch);
    const col10AccNo = cell(idxAccNo);
    const col11AccType = cell(idxAccType);
    const col12Contact = cell(idxContact);

    // Skip completely empty rows
    if (!rawCode && !col3Raw && !col4Raw && !col0) {
      skippedRows.push({ rowNumber, reason: 'แถวว่าง' });
      return;
    }

    // Skip section divider text rows (e.g., "ตั้งแต่รายการด้านล่างนี้ไม่มีในระบบ EXPRESS...")
    if (
      (!rawCode || rawCode === col0.toUpperCase()) &&
      !col3Raw &&
      !col4Raw &&
      !col10AccNo
    ) {
      skippedRows.push({
        rowNumber,
        vendorCode: rawCode || undefined,
        reason: rawCode ? 'รหัสจองว่าง / ข้อความคั่นหัวข้อ' : 'ข้อความคั่นหัวข้อ',
      });
      return;
    }

    // Skip reserved code placeholders (e.g., 000-01-015..050, 100-01-016..050, 110-01-001..010)
    if (!col3Raw && !col4Raw) {
      skippedRows.push({
        rowNumber,
        vendorCode: rawCode || undefined,
        reason: 'รหัสจองว่าง (ไม่มีชื่อบัญชี/ชื่อร้าน)',
      });
      return;
    }

    if (!rawCode) {
      errors.push(`แถวที่ ${rowNumber} ("${col4Raw || col3Raw}"): ไม่พบรหัส Express`);
      return;
    }

    if (seenCsvCodes.has(rawCode)) {
      warnings.push(
        `แถวที่ ${rowNumber}: รหัส "${rawCode}" ซ้ำกับแถวที่ ${seenCsvCodes.get(rawCode)} ในไฟล์เดียวกัน — ข้ามแถวซ้ำนี้`
      );
      skippedRows.push({
        rowNumber,
        vendorCode: rawCode,
        reason: `รหัส ${rawCode} ซ้ำภายในไฟล์ CSV`,
      });
      return;
    }
    seenCsvCodes.set(rawCode, rowNumber);

    const { clean: cleanCol3, hadCashTag } = stripTrailingCashMarker(col3Raw);
    const useCol3AsPartner = !col4Raw || isCol4GeneralTagOrNote(col4Raw);
    const resolvedPartnerName = useCol3AsPartner
      ? cleanCol3 || col4Raw
      : col4Raw;
    const resolvedAccountHolder = cleanCol3 || resolvedPartnerName;

    if (!resolvedPartnerName) {
      skippedRows.push({
        rowNumber,
        vendorCode: rawCode,
        reason: 'ไม่มีชื่อคู่ค้าหลัก',
      });
      return;
    }

    const codeGroup = classifyExpressCodeGroup(rawCode);
    const { phone, contactNote } = splitPhoneAndContactNote(col12Contact);

    // Collect informative notes from general Col4 tag, Col5 memo, WHT column, non-phone contact
    const noteParts: string[] = [];
    if (useCol3AsPartner && col4Raw) noteParts.push(col4Raw);
    if (hadCashTag) noteParts.push('เงินสด');
    if (col5Memo) noteParts.push(col5Memo);
    if (col6Wht && col6Wht !== resolvedPartnerName) noteParts.push(`WHT: ${col6Wht}`);
    if (contactNote) noteParts.push(contactNote);

    let parsedBranchName: string | undefined;
    if (contactNote && /^สาขา\s*\d+/i.test(contactNote)) {
      parsedBranchName = contactNote;
    }

    // Parse bank account (ignore non-account strings like CompCode : 92535)
    const normalizedBank = normalizeThaiBankName(col7Bank);
    const cleanBranch =
      col9Branch && !/^\.+$/.test(col9Branch) ? col9Branch : undefined;
    const accDigits = normalizeTaxDigits(col10AccNo);
    const isCompCodeOrText =
      Boolean(col10AccNo) && /[a-zA-Zก-๙]/.test(col10AccNo) && !col10AccNo.includes('-');

    if (isCompCodeOrText) {
      noteParts.push(col10AccNo);
    }

    let bankAccount: Omit<PartnerBankAccount, 'id'> | undefined;
    if (!isCompCodeOrText && accDigits.length >= 6 && (normalizedBank || col10AccNo)) {
      const bankLabel = normalizedBank || col7Bank || 'ไม่ระบุธนาคาร';
      const matchesLegal = doesBankNameMatchPartner(
        resolvedAccountHolder,
        resolvedPartnerName
      );
      const authParts: string[] = [];
      if (!matchesLegal) {
        authParts.push(
          `ชื่อบัญชีรับโอนตามทะเบียน Express [${rawCode}]: ${resolvedAccountHolder}`
        );
      }
      if (col8Fee) authParts.push(`ค่าธรรมเนียม: ${col8Fee}`);
      if (useCol3AsPartner && col4Raw) authParts.push(col4Raw);
      if (col5Memo) authParts.push(col5Memo);

      bankAccount = {
        bankName: bankLabel,
        bankBranch: cleanBranch,
        accountType: col11AccType || undefined,
        accountNo: col10AccNo,
        accountName: resolvedAccountHolder,
        isPrimary: true,
        matchesLegalName: matchesLegal,
        authorizationNote:
          !matchesLegal || authParts.length > 0
            ? authParts.join(' · ')
            : undefined,
        isActive: true,
      };
    }

    const mergedContactNote = Array.from(new Set(noteParts.filter(Boolean))).join(' · ') || undefined;
    const roles = inferPartnerRolesFromCsv(
      resolvedPartnerName,
      col4Raw,
      col5Memo,
      col12Contact
    );
    const taxEntityType = inferTaxEntityFromThaiName(resolvedPartnerName);

    // Match against existing system partners (Express vendorCode FIRST, uncoded same name fallback)
    let matched = existingByCode.get(rawCode);
    let matchedByUncodedName = false;
    if (!matched) {
      const nk = normalizePartnerKey(resolvedPartnerName);
      const cand = existingUncodedByName.get(nk);
      if (cand && !claimedUncodedIds.has(cand.id)) {
        matched = cand;
        matchedByUncodedName = true;
        claimedUncodedIds.add(cand.id);
      }
    }

    const diffLabels: string[] = [];
    let action: PartnerCsvAction = 'CREATE';
    let nameDiffersFromExisting = false;

    if (matched) {
      if (matchedByUncodedName) {
        diffLabels.push(`เติมรหัส ${rawCode}`);
      }
      if (
        normalizePartnerKey(cleanDuplicateThaiCombiningMarks(matched.name)) !==
        normalizePartnerKey(resolvedPartnerName)
      ) {
        nameDiffersFromExisting = true;
        diffLabels.push(`ชื่อใน CSV ต่างจากระบบ`);
      }
      if (bankAccount) {
        const matchedBank = (matched.bankAccounts || []).find(
          (eb) =>
            normalizeTaxDigits(eb.accountNo) === normalizeTaxDigits(bankAccount!.accountNo)
        );
        if (!matchedBank) {
          diffLabels.push('+1 บัญชีธนาคาร');
        } else if (bankAccount.accountType && !matchedBank.accountType) {
          diffLabels.push('+ประเภทบัญชี');
        }
      }
      if (phone && !matched.phone) diffLabels.push('+เบอร์โทร');
      if (mergedContactNote && !matched.contactPerson) diffLabels.push('+หมายเหตุติดต่อ');
      if (parsedBranchName && !matched.branchName) diffLabels.push('+สาขา');
      if (taxEntityType && !matched.taxEntityType) diffLabels.push('+ประเภทภาษี');

      action = diffLabels.some((d) => d !== 'ชื่อใน CSV ต่างจากระบบ')
        ? 'UPDATE'
        : 'UNCHANGED';
      if (action === 'UNCHANGED' && diffLabels.length === 0) {
        diffLabels.push('ข้อมูลตรงเดิม');
      }
    } else {
      diffLabels.push('เพิ่มใหม่');
      if (bankAccount) diffLabels.push('1 บัญชี');
    }

    rows.push({
      rowNumber,
      vendorCode: rawCode,
      codeGroup,
      name: resolvedPartnerName,
      accountHolderName: resolvedAccountHolder,
      col4Raw,
      usedCol4AsName: !useCol3AsPartner,
      roles,
      taxEntityType,
      phone,
      contactNote: mergedContactNote,
      branchName: parsedBranchName,
      bankAccount,
      rawBankName: col7Bank || undefined,
      matchedPartnerId: matched?.id,
      matchedExistingName: matched?.name,
      nameDiffersFromExisting,
      action,
      diffLabels,
    });
  });

  return {
    rows,
    errors,
    warnings,
    skippedRows,
    totalInputRows: dataGrid.length,
  };
}

// ============================================================================
// PURCHASE ORDER (PO) CSV IMPORT & UNIFIED MIGRATION TEMPLATES
// ============================================================================

export type PoImportPayload = Omit<
  PurchaseOrder,
  | 'id'
  | 'createdAt'
  | 'isLocked'
  | 'approvalStatus'
  | 'createdByRole'
  | 'officeReviewedBy'
  | 'officeReviewedAt'
  | 'approvedBy'
  | 'approvedAt'
  | 'revisionNote'
  | 'revisionTargetRole'
>;

export const PO_CSV_SAMPLE: {
  filename: string;
  columnsLabel: string;
  csv: string;
} = {
  filename: 'ตัวอย่าง_ใบสั่งซื้อ_PO.csv',
  columnsLabel:
    'เลขที่ PO* · วันที่สั่งซื้อ (YYYY-MM-DD)* · หมวดวัสดุ (คอนกรีต / วัสดุทั่วไป / หิน-ทราย)* · ผู้ขาย / ซัพพลายเออร์* · ผู้ขอซื้อ / หน้างาน · วิธีคิด VAT (แยก VAT / รวม VAT / ไม่มี VAT) · เงื่อนไขชำระเงิน · รหัส BOQ · รหัสสินค้า · รายการสินค้า / กำลังอัด* · หน่วย* · จำนวนสั่ง* · ราคาต่อหน่วย (ตามโหมด VAT) · หมายเหตุ',
  csv: serializeCsv(
    [
      'เลขที่ PO*',
      'วันที่สั่งซื้อ (YYYY-MM-DD)*',
      'หมวดวัสดุ (คอนกรีต / วัสดุทั่วไป / หิน-ทราย)*',
      'ผู้ขาย / ซัพพลายเออร์*',
      'ผู้ขอซื้อ / หน้างาน',
      'วิธีคิด VAT (แยก VAT / รวม VAT / ไม่มี VAT)',
      'เงื่อนไขชำระเงิน',
      'รหัส BOQ',
      'รหัสสินค้า',
      'รายการสินค้า / กำลังอัด*',
      'หน่วย*',
      'จำนวนสั่ง*',
      'ราคาต่อหน่วย (ตามโหมด VAT)',
      'หมายเหตุ',
    ],
    [
      [
        'PO-CON-6911-01',
        '2026-11-01',
        'คอนกรีต',
        'ซีแพค (CPAC) นางรอง',
        'วิศวกรหน้างาน',
        'แยก VAT',
        'เครดิต 30 วัน',
        'CON-240',
        'CPAC-240',
        '240 KSC',
        'คิว',
        50,
        2050,
        'สั่งเทตอม่อสะพานและฐานราก (ตัวอย่าง PO คอนกรีต)',
      ],
      [
        'PO-GEN-6911-01',
        '2026-11-02',
        'วัสดุทั่วไป',
        'ร้านไทวัสดุ สาขาบุรีรัมย์',
        'โฟร์แมนสโตร์',
        'แยก VAT',
        'เครดิต 15 วัน',
        'STL-DB16',
        'STL-DB16',
        'เหล็กข้ออ้อย DB16 SD40 (10 ม.)',
        'เส้น',
        200,
        295,
        'ใช้เลขที่ PO เดียวกันในแถวถัดไปเพื่อรวมหลายรายการในใบเดียว',
      ],
      [
        'PO-GEN-6911-01',
        '2026-11-02',
        'วัสดุทั่วไป',
        'ร้านไทวัสดุ สาขาบุรีรัมย์',
        'โฟร์แมนสโตร์',
        'แยก VAT',
        'เครดิต 15 วัน',
        'STL-DB16',
        'WIRE-18',
        'ลวดผูกเหล็กเบอร์ 18',
        'กก.',
        100,
        42,
        'รายการที่ 2 ของ PO-GEN-6911-01',
      ],
      [
        'PO-STN-6911-01',
        '2026-11-03',
        'หิน-ทราย',
        'โรงโม่ศิลาชัย บุรีรัมย์',
        'จัดซื้อสำนักงาน',
        'แยก VAT',
        'วางบิลทุกสิ้นเดือน',
        'AGG-CR34',
        'AGG-34',
        'หิน 3/4 นิ้ว',
        'ตัน',
        300,
        295,
        'ส่งลงกองสต็อกแพลนต์ A',
      ],
    ]
  ),
};

function parsePoMaterialTrack(raw: string): MaterialTrack | null {
  const clean = (raw || '').trim().toLowerCase();
  if (!clean) return null;
  if (clean === 'concrete' || clean.includes('คอนกรีต') || clean.includes('ปูน')) {
    return 'concrete';
  }
  if (clean === 'general' || clean.includes('ทั่วไป') || clean.includes('วัสดุ')) {
    return 'general';
  }
  if (
    clean === 'stone' ||
    clean.includes('หิน') ||
    clean.includes('ทราย') ||
    clean.includes('ตั๋วชั่ง')
  ) {
    return 'stone';
  }
  return null;
}

function parsePoVatModeValue(raw: string): PoVatMode {
  const clean = (raw || '').trim().toUpperCase();
  if (!clean) return 'EXCL_VAT';
  if (
    clean === 'INCL_VAT' ||
    clean === 'INCL' ||
    clean.includes('รวม VAT') ||
    clean.includes('รวมvat') ||
    clean.includes('ในราคา')
  ) {
    return 'INCL_VAT';
  }
  if (
    clean === 'NO_VAT' ||
    clean === 'NONE' ||
    clean === 'ไม่มี' ||
    clean.includes('ไม่มี VAT') ||
    clean.includes('ไม่มีvat') ||
    clean.includes('ไม่คิด')
  ) {
    return 'NO_VAT';
  }
  return 'EXCL_VAT';
}

export function parsePurchaseOrdersCsv(
  rawText: string,
  ctx: {
    projectId: string;
    role: UserRole;
    boqItems: BoqItem[];
    existingPos: PurchaseOrder[];
  }
): CsvParseResult<PoImportPayload> {
  const { grid } = parseDelimitedGrid(rawText);
  const cols = [
    'orderNo',
    'orderDate',
    'materialTrack',
    'supplier',
    'requester',
    'vatMode',
    'paymentTermText',
    'boqCode',
    'itemCode',
    'description',
    'unit',
    'orderedQty',
    'unitPriceInput',
    'notes',
  ];
  const { dataRows } = buildRowExtractor(grid, cols, {
    orderNo: ['เลขที่ PO*', 'เลขที่po', 'เลขที่ใบสั่งซื้อ', 'เลขที่ใบสั่ง', 'po'],
    orderDate: ['วันที่สั่งซื้อ (YYYY-MM-DD)*', 'วันที่สั่งซื้อ', 'วันที่po', 'วันที่ออกpo', 'วันที่'],
    materialTrack: ['หมวดวัสดุ (คอนกรีต / วัสดุทั่วไป / หิน-ทราย)*', 'หมวดวัสดุ', 'สายวัสดุ', 'หมวดงาน', 'ประเภทวัสดุ'],
    supplier: ['ผู้ขาย / ซัพพลายเออร์*', 'ผู้ขาย', 'ซัพพลายเออร์', 'ร้านค้า', 'แพลนต์', 'โรงโม่'],
    requester: ['ผู้ขอซื้อ / หน้างาน', 'ผู้ขอซื้อ', 'ผู้เบิก', 'หน้างาน'],
    vatMode: ['วิธีคิด VAT (แยก VAT / รวม VAT / ไม่มี VAT)', 'วิธีคิดvat', 'vat', 'ภาษี'],
    paymentTermText: ['เงื่อนไขชำระเงิน', 'เครดิต', 'ชำระเงิน'],
    boqCode: ['รหัส BOQ', 'รหัสboq', 'boq'],
    itemCode: ['รหัสสินค้า'],
    description: ['รายการสินค้า / กำลังอัด*', 'รายการสินค้า', 'กำลังอัด', 'str', 'รายการ', 'รายละเอียด'],
    unit: ['หน่วย*', 'หน่วย'],
    orderedQty: ['จำนวนสั่ง*', 'จำนวนสั่ง', 'จำนวน', 'ปริมาณ'],
    unitPriceInput: ['ราคาต่อหน่วย (ตามโหมด VAT)', 'ราคาต่อหน่วย', 'หน่วยละ', 'ราคา'],
    notes: ['หมายเหตุ'],
  });

  const existingOrderNos = new Set(
    ctx.existingPos.map((p) => p.orderNo.trim().toLowerCase())
  );

  interface PoGroupBucket {
    firstRowNumber: number;
    orderNo: string;
    orderDate: string;
    materialTrack: MaterialTrack;
    supplier: string;
    requester: string;
    vatMode: PoVatMode;
    paymentTermText: string;
    notes: string;
    lines: PurchaseOrderLine[];
  }

  const groups = new Map<string, PoGroupBucket>();
  const errors: string[] = [];
  const warnings: string[] = [];
  const showPrices = ctx.role !== 'site';

  dataRows.forEach(({ rowNumber, get }, idx) => {
    const orderNo = get('orderNo');
    const orderDate = normalizeDateIso(get('orderDate'));
    const materialTrack = parsePoMaterialTrack(get('materialTrack'));
    const supplier = get('supplier');
    const requester = get('requester');
    const vatMode = parsePoVatModeValue(get('vatMode'));
    const paymentTermText = get('paymentTermText');
    const boqCode = get('boqCode');
    const itemCode = get('itemCode');
    const description = get('description');
    const defaultUnit =
      materialTrack === 'concrete' ? 'คิว' : materialTrack === 'stone' ? 'ตัน' : 'ชิ้น';
    const unit = get('unit') || defaultUnit;
    const orderedQty = parseNumericCell(get('orderedQty'));
    const rawUnitPrice = parseNumericCell(get('unitPriceInput'));
    const notes = get('notes');

    if (!orderNo || !orderDate || !supplier) {
      errors.push(
        `แถว ${rowNumber}: กรุณาระบุ เลขที่ PO, วันที่สั่งซื้อ และ ผู้ขาย / ซัพพลายเออร์ ให้ครบ`
      );
      return;
    }
    if (!materialTrack) {
      errors.push(
        `แถว ${rowNumber}: หมวดวัสดุ "${get('materialTrack')}" ต้องเป็น "คอนกรีต", "วัสดุทั่วไป" หรือ "หิน-ทราย"`
      );
      return;
    }
    if (!description || orderedQty === null || orderedQty <= 0) {
      errors.push(`แถว ${rowNumber}: กรุณาระบุ รายการสินค้า / กำลังอัด และ จำนวนสั่ง มากกว่า 0`);
      return;
    }

    const key = orderNo.toLowerCase();
    if (existingOrderNos.has(key)) {
      errors.push(`แถว ${rowNumber}: เลขที่ PO "${orderNo}" มีอยู่ในโครงการแล้ว`);
      return;
    }

    let bucket = groups.get(key);
    if (!bucket) {
      bucket = {
        firstRowNumber: rowNumber,
        orderNo,
        orderDate,
        materialTrack,
        supplier,
        requester,
        vatMode,
        paymentTermText,
        notes,
        lines: [],
      };
      groups.set(key, bucket);
    } else if (
      bucket.orderDate !== orderDate ||
      bucket.materialTrack !== materialTrack ||
      bucket.supplier.toLowerCase() !== supplier.toLowerCase()
    ) {
      warnings.push(
        `แถว ${rowNumber} (${orderNo}): หัว PO ต่างจากแถว ${bucket.firstRowNumber} ระบบยึดหัวเอกสารจากแถวแรก`
      );
    }

    const boqMatch = findBoqItem(ctx.boqItems, boqCode);
    const activeVatMode = bucket.vatMode;
    const unitPriceInclVat =
      showPrices && activeVatMode === 'INCL_VAT' && rawUnitPrice !== null && rawUnitPrice > 0
        ? round2(rawUnitPrice)
        : undefined;
    const unitPriceExclVat =
      showPrices && rawUnitPrice !== null && rawUnitPrice > 0
        ? activeVatMode === 'INCL_VAT'
          ? Math.round((rawUnitPrice / 1.07 + Number.EPSILON) * 10000) / 10000
          : round2(rawUnitPrice)
        : undefined;

    bucket.lines.push({
      id: `pol-imp-${Date.now()}-${idx}`,
      materialTrack: bucket.materialTrack,
      itemCode,
      description,
      unit,
      orderedQty: round2(orderedQty),
      unitPriceExclVat,
      unitPriceInclVat,
      boqItemId: boqMatch?.id,
    });
  });

  const rows: PoImportPayload[] = Array.from(groups.values()).map((g) => ({
    projectId: ctx.projectId,
    orderNo: g.orderNo,
    orderDate: g.orderDate,
    supplier: g.supplier,
    requester: g.requester,
    materialTrack: g.materialTrack,
    hasVat: g.vatMode !== 'NO_VAT',
    vatMode: g.vatMode,
    paymentTermText: showPrices ? g.paymentTermText : '',
    notes: g.notes,
    lines: g.lines,
  }));

  return { rows, errors, warnings, totalInputRows: dataRows.length };
}

export interface MigrationTemplateItem {
  id: 'po' | 'do_concrete' | 'do_general' | 'do_general_issue' | 'do_stone';
  stepLabel: string;
  title: string;
  description: string;
  targetMenu: string;
  filename: string;
  columnsLabel: string;
  csv: string;
}

export const MIGRATION_CSV_TEMPLATES: MigrationTemplateItem[] = [
  {
    id: 'po',
    stepLabel: 'ขั้นที่ 1 (นำเข้าก่อน)',
    title: 'ใบสั่งซื้อ (PO) — ครบทั้ง 3 หมวดวัสดุ',
    description: 'นำเข้าใบสั่งซื้อจากระบบเก่าก่อน เพื่อให้ใบ DO ที่นำเข้าทีหลังผูกเลข PO และตัดยอดคงเหลืออัตโนมัติ (รองรับหลายรายการต่อ 1 เลข PO)',
    targetMenu: 'ใบสั่งซื้อ (PO) → ปุ่ม นำเข้า CSV / Excel',
    filename: `1_${PO_CSV_SAMPLE.filename}`,
    columnsLabel: PO_CSV_SAMPLE.columnsLabel,
    csv: PO_CSV_SAMPLE.csv,
  },
  {
    id: 'do_concrete',
    stepLabel: 'ขั้นที่ 2',
    title: 'รับเข้าคอนกรีตผสมเสร็จ (DO)',
    description: 'สำหรับย้ายบิลคอนกรีต (CPAC, คิวมิกซ์ ฯลฯ) รองรับทั้งหักผู้รับเหมา และเข้ากองกลางไซต์งาน',
    targetMenu: 'รับเข้าคอนกรีต (DO) → ปุ่ม นำเข้า CSV / Excel',
    filename: `2_${DO_CSV_SAMPLES.concrete.filename}`,
    columnsLabel: DO_CSV_SAMPLES.concrete.columnsLabel,
    csv: DO_CSV_SAMPLES.concrete.csv,
  },
  {
    id: 'do_general',
    stepLabel: 'ขั้นที่ 2',
    title: 'รับเข้าวัสดุทั่วไป (DO)',
    description: 'สำหรับย้ายบิลร้านวัสดุก่อสร้าง/เหล็ก/แบบหล่อ (รวมหลายรายการสินค้าให้อยู่ในใบ DO เดียวอัตโนมัติ)',
    targetMenu: 'รับ-เบิกวัสดุทั่วไป (DO) → ปุ่ม นำเข้า CSV / Excel',
    filename: `3_${DO_CSV_SAMPLES.general.filename}`,
    columnsLabel: DO_CSV_SAMPLES.general.columnsLabel,
    csv: DO_CSV_SAMPLES.general.csv,
  },
  {
    id: 'do_general_issue',
    stepLabel: 'ขั้นที่ 3 (ถ้ามี)',
    title: 'เบิกจ่ายวัสดุจากสโตร์ (Material Issues)',
    description: 'ใช้กรณีมีบิลวัสดุที่ตั้งเป็น "แบ่งจ่ายหลายช่าง" ในขั้นที่ 2 แล้วต้องการนำเข้าประวัติการเบิกออกแยกช่าง',
    targetMenu: 'รับ-เบิกวัสดุทั่วไป (DO) → นำเข้า CSV / Excel → แท็บ เบิกจ่ายจากสโตร์',
    filename: `3_1_${DO_CSV_SAMPLES.general_issue.filename}`,
    columnsLabel: DO_CSV_SAMPLES.general_issue.columnsLabel,
    csv: DO_CSV_SAMPLES.general_issue.csv,
  },
  {
    id: 'do_stone',
    stepLabel: 'ขั้นที่ 2',
    title: 'รับหิน-ทราย & ตั๋วชั่ง (DO)',
    description: 'สำหรับย้ายบิลโรงโม่-ท่าทราย พร้อมน้ำหนักตั๋วชั่ง ค่าบรรทุก และปลายทาง (สะสมสต็อก / ลงงานผู้รับเหมา)',
    targetMenu: 'รับหิน-ทราย & ตั๋วชั่ง (DO) → ปุ่ม นำเข้า CSV / Excel',
    filename: `4_${DO_CSV_SAMPLES.stone.filename}`,
    columnsLabel: DO_CSV_SAMPLES.stone.columnsLabel,
    csv: DO_CSV_SAMPLES.stone.csv,
  },
];


