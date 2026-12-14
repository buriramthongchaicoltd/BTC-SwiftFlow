import { MasterProject } from '../types';
import { detectDelimiter, parseCSVLine, parseMoney, parseThaiDate } from './csvParser';
import { normalizeThaiText } from './payeeCsvParser';

export interface ParsedProjectRow {
  rowKey: string;
  rawLabel: string;
  code: string;
  name: string;
  companyCode: string;
  location?: string;
  contractValue?: number;
  startKm?: string;
  endKm?: string;
  startDate?: string;
  endDate?: string;
  status: MasterProject['status'];
  isInternalAccountTag: boolean;
  hadTemplateRemarkCleaned: boolean;
}

export interface ParsedProjectCSVResult {
  projects: ParsedProjectRow[];
  totalDataLines: number;
  skippedPlaceholderRows: number;
  internalTagCount: number;
  cleanedTemplateRemarkCount: number;
  duplicatePrefixList: string[];
}

export interface ProjectUpsertDiffItem {
  rowKey: string;
  action: 'add' | 'update' | 'unchanged';
  changedFields: string[];
  existingId?: string;
}

export interface ProjectUpsertResult {
  added: number;
  updated: number;
  unchanged: number;
  total: number;
  result: MasterProject[];
  addedCodes: string[];
  updatedCodes: string[];
  diffs: Record<string, ProjectUpsertDiffItem>;
}

const INTERNAL_ACCOUNT_TAG_NAMES = new Set([
  'ส่วนตัว',
  'โอนเงินระหว่างบัญชี',
  'เงินยืม',
  'เงินคืน',
  'เงินทดรองจ่าย',
  'เบิกเงินสดย่อย'
]);

function isExpressPlaceholderRow(rawName: string, remark: string): boolean {
  const cleanName = normalizeThaiText(rawName);
  const cleanRemark = normalizeThaiText(remark);
  if (!cleanName || cleanName === '-' || cleanName === '--') return true;
  if (cleanName === '-' && cleanRemark.includes('ห้ามลบ')) return true;
  if (/^[-_=*.]+$/.test(cleanName)) return true;
  return false;
}

function cleanExpressRemark(rawRemark: string): { text?: string; wasTemplate: boolean } {
  const clean = normalizeThaiText(rawRemark);
  if (!clean || clean === '-' || clean === 'ห้ามลบ') {
    return { text: undefined, wasTemplate: false };
  }
  if (
    clean.includes('ข้อมูล สามารถปรับเปลี่ยนได้') ||
    clean.includes('แฟ้ม (ข้อมูลร้านค้า/ผู้รับเหมา)')
  ) {
    return { text: undefined, wasTemplate: true };
  }
  return { text: clean, wasTemplate: false };
}

function extractKmRangeFromText(text?: string): { startKm?: string; endKm?: string } {
  if (!text) return {};
  const match = text.match(/กม\.?\s*([0-9]+\+[0-9]+(?:\.[0-9]+)?)\s*[-–ถึง]+\s*(?:กม\.?\s*)?([0-9]+\+[0-9]+(?:\.[0-9]+)?)/i);
  if (!match) return {};
  return {
    startKm: match[1],
    endKm: match[2]
  };
}

function splitProjectPrefix(rawLabel: string): { prefix?: string; cleanName: string } {
  const normalized = normalizeThaiText(rawLabel);
  const m = normalized.match(/^\(([^)]+)\)\s*(.+)$/);
  if (m) {
    return {
      prefix: m[1].trim(),
      cleanName: normalizeThaiText(m[2])
    };
  }
  return {
    prefix: undefined,
    cleanName: normalized
  };
}

function parseProjectStatus(rawStatus: string): MasterProject['status'] {
  const s = normalizeThaiText(rawStatus).toLowerCase();
  if (!s) return 'active';
  if (
    s === 'completed' ||
    s === 'closed' ||
    s.includes('ปิด') ||
    s.includes('เสร็จ') ||
    s.includes('สิ้นสุด')
  ) {
    return 'completed';
  }
  if (
    s === 'paused' ||
    s.includes('พัก') ||
    s.includes('ระงับ') ||
    s.includes('ชั่วคราว')
  ) {
    return 'paused';
  }
  return 'active';
}

function buildCompactSlug(cleanName: string, fallbackIdx: number): string {
  const words = cleanName
    .replace(/[()]/g, ' ')
    .replace(/[^\p{L}\p{M}\p{N}_-]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return String(fallbackIdx);
  const candidate = words.length === 1 ? words[0] : words[words.length - 1];
  return candidate.slice(0, 14);
}

function parseOptionalIsoDate(rawVal: string): string | undefined {
  const clean = normalizeThaiText(rawVal);
  if (!clean || clean === '-') return undefined;
  if (!/\d/.test(clean)) return undefined;
  const parsed = parseThaiDate(clean);
  return parsed.isoDate || undefined;
}

export function normalizeProjectNameKey(name: string): string {
  const { cleanName } = splitProjectPrefix(name);
  return cleanName.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function parseProjectsCSV(
  csvText: string,
  defaultCompanyCode = 'BTC'
): ParsedProjectCSVResult {
  let cleanText = csvText;
  if (cleanText.charCodeAt(0) === 0xfeff) {
    cleanText = cleanText.slice(1);
  }

  const delimiter = detectDelimiter(cleanText);
  const lines = cleanText.split(/\r?\n/);

  // Default column indices matching accounting export:
  // โครงการ,สถานะโครงการ,วันเริ่มต้น,กำหนดแล้วเสร็จ,วันปิดโครงการ,รายละเอียดเพิ่มเติม,งบประมาณโครงการ
  let colMap = {
    project: 0,
    code: -1,
    companyCode: -1,
    status: 1,
    startDate: 2,
    dueEndDate: 3,
    closeDate: 4,
    details: 5,
    budget: 6,
    startKm: -1,
    endKm: -1
  };

  let startIndex = 0;

  for (let h = 0; h < Math.min(5, lines.length); h++) {
    const rawLine = lines[h].trim();
    if (!rawLine) continue;
    const headerCols = parseCSVLine(rawLine, delimiter).map(c => normalizeThaiText(c).toLowerCase());
    const looksLikeHeader = headerCols.some(
      c =>
        c === 'โครงการ' ||
        c.includes('ชื่อโครงการ') ||
        c.includes('สถานะโครงการ') ||
        c.includes('งบประมาณ') ||
        c.includes('รหัสโครงการ')
    );

    if (looksLikeHeader) {
      const mapped = {
        project: -1,
        code: -1,
        companyCode: -1,
        status: -1,
        startDate: -1,
        dueEndDate: -1,
        closeDate: -1,
        details: -1,
        budget: -1,
        startKm: -1,
        endKm: -1
      };

      headerCols.forEach((col, idx) => {
        if (col === 'รหัสโครงการ' || col === 'รหัส' || col === 'code') {
          mapped.code = idx;
        } else if (col === 'บริษัท' || col === 'company' || col === 'company_code') {
          mapped.companyCode = idx;
        } else if (col.includes('สถานะ')) {
          mapped.status = idx;
        } else if (col.includes('วันเริ่มต้น') || col.includes('วันที่เริ่ม') || col === 'start_date') {
          mapped.startDate = idx;
        } else if (col.includes('กำหนดแล้วเสร็จ') || col.includes('วันที่สิ้นสุด') || col === 'end_date') {
          mapped.dueEndDate = idx;
        } else if (col.includes('วันปิดโครงการ')) {
          mapped.closeDate = idx;
        } else if (
          col.includes('รายละเอียด') ||
          col.includes('สถานที่') ||
          col.includes('location') ||
          col.includes('หมายเหตุ')
        ) {
          mapped.details = idx;
        } else if (col.includes('งบประมาณ') || col.includes('มูลค่าสัญญา') || col.includes('budget')) {
          mapped.budget = idx;
        } else if (col.includes('กม.เริ่ม')) {
          mapped.startKm = idx;
        } else if (col.includes('กม.สิ้นสุด')) {
          mapped.endKm = idx;
        } else if (col === 'โครงการ' || col.includes('ชื่อโครงการ') || col === 'name') {
          if (mapped.project === -1) mapped.project = idx;
        }
      });

      if (mapped.project !== -1) {
        colMap = mapped;
        startIndex = h + 1;
        break;
      }
    }
  }

  interface RawParsedItem {
    rawLabel: string;
    explicitCode?: string;
    prefix?: string;
    cleanName: string;
    companyCode: string;
    status: MasterProject['status'];
    startDate?: string;
    endDate?: string;
    location?: string;
    startKm?: string;
    endKm?: string;
    contractValue?: number;
    isInternalAccountTag: boolean;
    hadTemplateRemarkCleaned: boolean;
  }

  const rawItems: RawParsedItem[] = [];
  const prefixCounts = new Map<string, number>();
  let totalDataLines = 0;
  let skippedPlaceholderRows = 0;
  let internalTagCount = 0;
  let cleanedTemplateRemarkCount = 0;

  for (let i = startIndex; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine || !rawLine.trim()) continue;
    totalDataLines++;

    const cols = parseCSVLine(rawLine, delimiter);
    const getCol = (idx: number) => (idx >= 0 && idx < cols.length ? normalizeThaiText(cols[idx]) : '');

    const rawProject = getCol(colMap.project);
    const rawDetails = getCol(colMap.details);

    if (isExpressPlaceholderRow(rawProject, rawDetails)) {
      skippedPlaceholderRows++;
      continue;
    }

    const explicitCode = getCol(colMap.code);
    const { prefix, cleanName } = splitProjectPrefix(rawProject);
    const finalName = cleanName || rawProject;

    const effectivePrefix = explicitCode || prefix;
    if (effectivePrefix) {
      const pKey = effectivePrefix.toUpperCase();
      prefixCounts.set(pKey, (prefixCounts.get(pKey) || 0) + 1);
    }

    const remarkResult = cleanExpressRemark(rawDetails);
    if (remarkResult.wasTemplate) cleanedTemplateRemarkCount++;

    const kmExtracted = extractKmRangeFromText(remarkResult.text);
    const startKm = getCol(colMap.startKm) || kmExtracted.startKm;
    const endKm = getCol(colMap.endKm) || kmExtracted.endKm;

    const startDate = parseOptionalIsoDate(getCol(colMap.startDate));
    const dueEndDate = parseOptionalIsoDate(getCol(colMap.dueEndDate));
    const closeDate = parseOptionalIsoDate(getCol(colMap.closeDate));
    // Prefer กำหนดแล้วเสร็จ; if missing or inverted before startDate, pick valid fallback
    let endDate = dueEndDate || closeDate;
    if (startDate && endDate && endDate < startDate) {
      if (dueEndDate && dueEndDate >= startDate) {
        endDate = dueEndDate;
      } else if (closeDate && closeDate >= startDate) {
        endDate = closeDate;
      }
    }

    const rawBudget = getCol(colMap.budget);
    const parsedBudget = rawBudget ? parseMoney(rawBudget) : 0;
    const contractValue = parsedBudget > 0 ? parsedBudget : undefined;

    const isInternal = !effectivePrefix && INTERNAL_ACCOUNT_TAG_NAMES.has(finalName);
    if (isInternal) internalTagCount++;

    const rowCompany = getCol(colMap.companyCode) || defaultCompanyCode;

    rawItems.push({
      rawLabel: rawProject,
      explicitCode: explicitCode || undefined,
      prefix,
      cleanName: finalName,
      companyCode: rowCompany,
      status: parseProjectStatus(getCol(colMap.status)),
      startDate,
      endDate,
      location: remarkResult.text,
      startKm: startKm || undefined,
      endKm: endKm || undefined,
      contractValue,
      isInternalAccountTag: isInternal,
      hadTemplateRemarkCleaned: remarkResult.wasTemplate
    });
  }

  // Assign deterministic unique codes so duplicate prefixes like (00), (04), (05) never collide
  const usedCodes = new Set<string>();
  const duplicatePrefixList = Array.from(prefixCounts.entries())
    .filter(([, count]) => count > 1)
    .map(([p]) => p);

  const projects: ParsedProjectRow[] = rawItems.map((item, idx) => {
    const basePrefix = item.explicitCode || item.prefix;
    let code = '';

    if (basePrefix) {
      const pUpper = basePrefix.toUpperCase();
      if (!usedCodes.has(pUpper)) {
        code = basePrefix;
      } else {
        const subSlug = buildCompactSlug(item.cleanName, idx + 1);
        let candidate = `${basePrefix}-${subSlug}`;
        let n = 2;
        while (usedCodes.has(candidate.toUpperCase())) {
          candidate = `${basePrefix}-${n}`;
          n++;
        }
        code = candidate;
      }
    } else {
      const slug = buildCompactSlug(item.cleanName, idx + 1);
      let candidate = `ACC-${slug}`;
      let n = 2;
      while (usedCodes.has(candidate.toUpperCase())) {
        candidate = `ACC-${slug}-${n}`;
        n++;
      }
      code = candidate;
    }

    usedCodes.add(code.toUpperCase());

    return {
      rowKey: `${item.rawLabel.toLowerCase()}__${idx}`,
      rawLabel: item.rawLabel,
      code,
      name: item.cleanName,
      companyCode: item.companyCode,
      location: item.location,
      contractValue: item.contractValue,
      startKm: item.startKm,
      endKm: item.endKm,
      startDate: item.startDate,
      endDate: item.endDate,
      status: item.status,
      isInternalAccountTag: item.isInternalAccountTag,
      hadTemplateRemarkCleaned: item.hadTemplateRemarkCleaned
    };
  });

  return {
    projects,
    totalDataLines,
    skippedPlaceholderRows,
    internalTagCount,
    cleanedTemplateRemarkCount,
    duplicatePrefixList
  };
}

/**
 * Smart Idempotent Upsert for Projects (รองรับการนำเข้าซ้ำเรื่อยๆ):
 * 1) จับคู่ด้วยชื่อโครงการที่ normalize แล้วก่อน (ป้องกันรหัสซ้ำอย่าง 00, 04, 05 ชนกัน)
 * 2) หากไม่พบ จึงจับคู่ด้วย code (เฉพาะกรณีชื่อไม่ขัดแย้งกัน)
 * 3) คงข้อมูลที่ผู้ใช้กรอกเสริมไว้ในระบบ (เช่น companyCode, contractValue, location) เมื่อไฟล์ CSV ช่องนั้นว่าง
 */
export function upsertProjects(
  currentProjects: MasterProject[],
  incomingProjects: ParsedProjectRow[],
  options?: {
    updateExisting?: boolean;
    overwriteCompany?: boolean;
    selectedKeys?: Set<string>;
  }
): ProjectUpsertResult {
  const updateExisting = options?.updateExisting !== false;
  const overwriteCompany = Boolean(options?.overwriteCompany);
  const selectedKeys = options?.selectedKeys;

  const result: MasterProject[] = [...currentProjects];
  const usedExistingCodes = new Set(
    currentProjects.map(p => (p.code || '').trim().toUpperCase()).filter(Boolean)
  );

  let added = 0;
  let updated = 0;
  let unchanged = 0;
  const addedCodes: string[] = [];
  const updatedCodes: string[] = [];
  const diffs: Record<string, ProjectUpsertDiffItem> = {};
  const todayStr = new Date().toISOString().slice(0, 10);

  for (const incoming of incomingProjects) {
    if (selectedKeys && !selectedKeys.has(incoming.rowKey)) {
      continue;
    }

    const incomingNormName = normalizeProjectNameKey(incoming.name);
    const incomingRawNormName = normalizeProjectNameKey(incoming.rawLabel);

    // 1. Match by normalized name (handles repeated prefixes like (00), (04), (05) accurately)
    let matchIndex = result.findIndex(p => {
      const existingNorm = normalizeProjectNameKey(p.name);
      return (
        existingNorm === incomingNormName ||
        existingNorm === incomingRawNormName ||
        p.name.trim().toLowerCase() === incoming.rawLabel.trim().toLowerCase()
      );
    });

    // 2. Fallback match by exact code if existing project has no differing name collision
    if (matchIndex === -1 && incoming.code) {
      const targetCode = incoming.code.trim().toUpperCase();
      matchIndex = result.findIndex(
        p => (p.code || '').trim().toUpperCase() === targetCode
      );
    }

    if (matchIndex !== -1) {
      const existing = result[matchIndex];
      if (!updateExisting) {
        unchanged++;
        diffs[incoming.rowKey] = {
          rowKey: incoming.rowKey,
          action: 'unchanged',
          changedFields: [],
          existingId: existing.id
        };
        continue;
      }

      const merged: MasterProject = {
        ...existing,
        code: existing.code || incoming.code,
        name: incoming.name || existing.name,
        companyCode: overwriteCompany ? (incoming.companyCode || existing.companyCode) : (existing.companyCode || incoming.companyCode),
        location: incoming.location || existing.location,
        contractValue: incoming.contractValue ?? existing.contractValue,
        startKm: incoming.startKm || existing.startKm,
        endKm: incoming.endKm || existing.endKm,
        startDate: incoming.startDate || existing.startDate,
        endDate: incoming.endDate || existing.endDate,
        status: incoming.status || existing.status,
        updatedAt: todayStr
      };

      const changedFields: string[] = [];
      if (existing.name !== merged.name) changedFields.push('ชื่อโครงการ');
      if (existing.companyCode !== merged.companyCode) changedFields.push('บริษัท');
      if ((existing.contractValue ?? 0) !== (merged.contractValue ?? 0)) changedFields.push('งบประมาณ');
      if ((existing.startDate || '') !== (merged.startDate || '')) changedFields.push('วันเริ่มต้น');
      if ((existing.endDate || '') !== (merged.endDate || '')) changedFields.push('วันสิ้นสุด');
      if ((existing.location || '') !== (merged.location || '')) changedFields.push('รายละเอียด');
      if ((existing.startKm || '') !== (merged.startKm || '') || (existing.endKm || '') !== (merged.endKm || '')) {
        changedFields.push('ช่วง กม.');
      }
      if (existing.status !== merged.status) changedFields.push('สถานะ');

      if (changedFields.length > 0) {
        result[matchIndex] = merged;
        updated++;
        updatedCodes.push(merged.code || merged.name);
        diffs[incoming.rowKey] = {
          rowKey: incoming.rowKey,
          action: 'update',
          changedFields,
          existingId: existing.id
        };
      } else {
        unchanged++;
        diffs[incoming.rowKey] = {
          rowKey: incoming.rowKey,
          action: 'unchanged',
          changedFields: [],
          existingId: existing.id
        };
      }
    } else {
      // Ensure code doesn't collide with any pre-existing project code in DB
      let uniqueCode = incoming.code;
      let suffix = 2;
      while (usedExistingCodes.has(uniqueCode.toUpperCase())) {
        uniqueCode = `${incoming.code}-${suffix}`;
        suffix++;
      }
      usedExistingCodes.add(uniqueCode.toUpperCase());

      const safeSlug = uniqueCode.replace(/[^a-zA-Z0-9_-]/g, '-');
      const newProject: MasterProject = {
        id: `proj-csv-${safeSlug}-${Date.now().toString(36)}-${added}`,
        code: uniqueCode,
        name: incoming.name,
        companyCode: incoming.companyCode || 'BTC',
        location: incoming.location,
        contractValue: incoming.contractValue,
        startKm: incoming.startKm,
        endKm: incoming.endKm,
        startDate: incoming.startDate,
        endDate: incoming.endDate,
        status: incoming.status,
        updatedAt: todayStr
      };
      result.push(newProject);
      added++;
      addedCodes.push(uniqueCode);
      diffs[incoming.rowKey] = {
        rowKey: incoming.rowKey,
        action: 'add',
        changedFields: ['โครงการใหม่']
      };
    }
  }

  return {
    added,
    updated,
    unchanged,
    total: added + updated + unchanged,
    result,
    addedCodes,
    updatedCodes,
    diffs
  };
}
