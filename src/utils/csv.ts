import type { ModuleRecord } from '../types';

function parseCsvLine(line: string): string[] {
  const values: string[] = [];
  let value = '';
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"' && line[index + 1] === '"' && quoted) {
      value += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === ',' && !quoted) {
      values.push(value);
      value = '';
    } else {
      value += character;
    }
  }
  values.push(value);
  return values;
}

export function parseCsv(text: string): ModuleRecord[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) throw new Error('ไฟล์ CSV ต้องมีหัวตารางและข้อมูลอย่างน้อย 1 แถว');

  const headers = parseCsvLine(lines[0]).map((header) => header.trim().toLowerCase());
  const column = (names: string[]) => headers.findIndex((header) => names.includes(header));
  const referenceIndex = column(['เลขที่', 'เลขเอกสาร', 'reference', 'ref']);
  const nameIndex = column(['รายการ', 'ชื่อรายการ', 'name', 'รายการค้า']);
  const projectIndex = column(['โครงการ', 'project']);
  const partnerIndex = column(['คู่ค้า', 'ผู้ขาย', 'partner', 'supplier']);
  const amountIndex = column(['จำนวนเงิน', 'ยอดเงิน', 'amount']);
  const statusIndex = column(['สถานะ', 'status']);
  const dateIndex = column(['วันที่', 'date']);
  const missing = [
    referenceIndex < 0 && 'เลขที่',
    nameIndex < 0 && 'รายการ',
  ].filter(Boolean);
  if (missing.length) throw new Error(`ไม่พบคอลัมน์ที่จำเป็น: ${missing.join(', ')}`);

  return lines.slice(1).map((line, index) => {
    const cells = parseCsvLine(line);
    const amount = amountIndex < 0 ? 0 : Number(cells[amountIndex]?.replace(/[,\s฿]/g, '') || 0);
    if (!Number.isFinite(amount)) throw new Error(`ยอดเงินแถวที่ ${index + 2} ไม่ใช่ตัวเลข`);
    return {
      id: crypto.randomUUID(),
      reference: cells[referenceIndex] || `IMP-${Date.now()}-${index + 1}`,
      name: cells[nameIndex] || 'รายการนำเข้า',
      project: projectIndex < 0 ? 'ไม่ระบุโครงการ' : cells[projectIndex] || 'ไม่ระบุโครงการ',
      partner: partnerIndex < 0 ? 'ไม่ระบุคู่ค้า' : cells[partnerIndex] || 'ไม่ระบุคู่ค้า',
      date: dateIndex < 0 ? new Date().toISOString().slice(0, 10) : cells[dateIndex] || new Date().toISOString().slice(0, 10),
      amount,
      status: statusIndex < 0 ? 'นำเข้าแล้ว' : cells[statusIndex] || 'นำเข้าแล้ว',
      category: 'นำเข้าจาก CSV',
      description: 'นำเข้าจากไฟล์ CSV',
    };
  });
}

export function downloadCsv(records: ModuleRecord[], filename: string): void {
  const headers = ['เลขที่', 'รายการ', 'โครงการ', 'คู่ค้า', 'วันที่', 'จำนวนเงิน', 'สถานะ', 'หมวดหมู่'];
  const values = records.map((record) => [
    record.reference,
    record.name,
    record.project,
    record.partner,
    record.date,
    String(record.amount),
    record.status,
    record.category,
  ]);
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
  const csv = [headers, ...values].map((row) => row.map(escape).join(',')).join('\r\n');
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
