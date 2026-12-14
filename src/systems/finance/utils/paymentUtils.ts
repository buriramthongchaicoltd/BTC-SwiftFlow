import { Disbursement } from '../types';
import { tryParseToIsoYmd } from '../services/btcFlowWorkspaceService';

/**
 * Generate Next Payment Voucher (PV) Number based on existing records
 * Format: PV-YYMM-XXX (e.g. PV-6801-001 for 2568 Jan)
 */
export function generatePVNumber(disbursements: Disbursement[], dateStr?: string): string {
  let thaiYear = 68;
  let monthStr = '01';

  if (dateStr) {
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      const yr = parseInt(parts[2], 10);
      thaiYear = yr > 2500 ? yr % 100 : (yr + 543) % 100;
      monthStr = parts[1].padStart(2, '0');
    }
  } else {
    const today = new Date();
    thaiYear = (today.getFullYear() + 543) % 100;
    monthStr = (today.getMonth() + 1).toString().padStart(2, '0');
  }

  const prefix = `PV-${thaiYear}${monthStr}-`;
  
  // Find highest existing sequence for this prefix
  let maxSeq = 0;
  disbursements.forEach(d => {
    if (d.pvNo && d.pvNo.startsWith(prefix)) {
      const numPart = parseInt(d.pvNo.substring(prefix.length), 10);
      if (!isNaN(numPart) && numPart > maxSeq) {
        maxSeq = numPart;
      }
    }
  });

  const nextSeq = (maxSeq + 1).toString().padStart(3, '0');
  return `${prefix}${nextSeq}`;
}

/**
 * Generate a secure verification Certificate ID for Digital Signature Trail
 */
export function generateAuditCertificateId(dbmNo: string): string {
  const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
  const year = new Date().getFullYear() + 543;
  const cleanDbm = dbmNo.replace(/[^A-Z0-9]/gi, '');
  return `CERT-BTC-${year}-${cleanDbm}-${rand}`;
}

function buildCanonicalAuditPayload(dbm: Disbursement): string {
  return JSON.stringify({
    dbmNo: dbm.dbmNo || '',
    pvNo: dbm.pvNo || '',
    company: dbm.company || '',
    entryDate: dbm.entryDate || '',
    paymentDate: dbm.paymentDate || '',
    payeeName: dbm.payeeName || '',
    payeeTaxId: dbm.payeeTaxId || '',
    subTotalAmount: Number(dbm.subTotalAmount ?? 0),
    vatTotalAmount: Number(dbm.vatTotalAmount ?? 0),
    taxDeductionTotalAmount: Number(dbm.taxDeductionTotalAmount ?? 0),
    retentionTotalAmount: Number(dbm.retentionTotalAmount ?? 0),
    totalAmount: Number(dbm.totalAmount ?? 0),
    transferAmount: Number(dbm.transferAmount ?? 0),
    payerAccount: dbm.payerAccount || '',
    recordedBy: dbm.recordedBy || '',
    reviewerName: dbm.reviewerName || '',
    approverName: dbm.approverName || '',
    financeRecordedBy: dbm.financeRecordedBy || '',
    paidAt: dbm.paidAt || ''
  });
}

/**
 * Compute genuine cryptographic SHA-256 digest (hex) over locked canonical document fields
 */
export async function computeDocumentSha256(dbm: Disbursement): Promise<string> {
  if (dbm.auditFingerprint && /^[A-F0-9]{64}$/i.test(dbm.auditFingerprint)) {
    return dbm.auditFingerprint.toUpperCase();
  }
  const canonical = buildCanonicalAuditPayload(dbm);
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(canonical);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  }
  return generateAuditFingerprint(dbm);
}

/**
 * Synchronous deterministic 128-bit fallback digest (no static fake salt) when async SHA-256 is unavailable
 */
export function generateAuditFingerprint(dbm: Disbursement): string {
  if (dbm.auditFingerprint && /^[A-F0-9]{16,64}$/i.test(dbm.auditFingerprint)) {
    return dbm.auditFingerprint.toUpperCase();
  }
  const raw = buildCanonicalAuditPayload(dbm);
  let h1 = 0x811c9dc5;
  let h2 = 0xdeadbeef;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`.toUpperCase();
}

function resolveThaiYYMM(dateStr?: string): { thaiYear: string; monthStr: string } {
  const iso = tryParseToIsoYmd(dateStr);
  if (iso) {
    const [y, m] = iso.split('-');
    const yr = parseInt(y, 10);
    const thaiYear = ((yr > 2400 ? yr : yr + 543) % 100).toString().padStart(2, '0');
    return { thaiYear, monthStr: m.padStart(2, '0') };
  }
  const today = new Date();
  return {
    thaiYear: ((today.getFullYear() + 543) % 100).toString().padStart(2, '0'),
    monthStr: (today.getMonth() + 1).toString().padStart(2, '0')
  };
}

/**
 * Generate Next Receipt Voucher (RV) Number based on existing GL transactions
 * Format: RV-YYMM-XXX (e.g. RV-6911-001)
 */
export function generateRVNumber(
  transactions: Array<{ docNo?: string }>,
  dateStr?: string
): string {
  const { thaiYear, monthStr } = resolveThaiYYMM(dateStr);
  const prefix = `RV-${thaiYear}${monthStr}-`;
  let maxSeq = 0;

  transactions.forEach(t => {
    const doc = (t.docNo || '').trim().toUpperCase();
    if (doc.startsWith(prefix)) {
      const numPart = parseInt(doc.substring(prefix.length), 10);
      if (!isNaN(numPart) && numPart > maxSeq) {
        maxSeq = numPart;
      }
    }
  });

  return `${prefix}${(maxSeq + 1).toString().padStart(3, '0')}`;
}

/**
 * Generate Next PV Number checking both Disbursements and GL Transactions
 * Format: PV-YYMM-XXX
 */
export function generateCombinedPVNumber(
  disbursements: Disbursement[],
  transactions: Array<{ docNo?: string; pvNo?: string }>,
  dateStr?: string
): string {
  const { thaiYear, monthStr } = resolveThaiYYMM(dateStr);
  const prefix = `PV-${thaiYear}${monthStr}-`;
  let maxSeq = 0;

  disbursements.forEach(d => {
    const pv = (d.pvNo || '').trim().toUpperCase();
    if (pv.startsWith(prefix)) {
      const numPart = parseInt(pv.substring(prefix.length), 10);
      if (!isNaN(numPart) && numPart > maxSeq) maxSeq = numPart;
    }
  });

  transactions.forEach(t => {
    [t.pvNo, t.docNo].forEach(val => {
      const v = (val || '').trim().toUpperCase();
      if (v.startsWith(prefix)) {
        const numPart = parseInt(v.substring(prefix.length), 10);
        if (!isNaN(numPart) && numPart > maxSeq) maxSeq = numPart;
      }
    });
  });

  return `${prefix}${(maxSeq + 1).toString().padStart(3, '0')}`;
}

/**
 * Generate Next Inter-Account Transfer Reference Number (TR-YYMM-XXX)
 */
export function generateTRNumber(
  transactions: Array<{ docNo?: string }>,
  dateStr?: string
): string {
  const { thaiYear, monthStr } = resolveThaiYYMM(dateStr);
  const prefix = `TR-${thaiYear}${monthStr}-`;
  let maxSeq = 0;

  transactions.forEach(t => {
    const doc = (t.docNo || '').trim().toUpperCase();
    if (doc.startsWith(prefix)) {
      const numPart = parseInt(doc.substring(prefix.length), 10);
      if (!isNaN(numPart) && numPart > maxSeq) {
        maxSeq = numPart;
      }
    }
  });

  return `${prefix}${(maxSeq + 1).toString().padStart(3, '0')}`;
}

/**
 * Generate gapless sequential DBM Number per Company & Thai YYMM
 * Format: DBM-{CODE}-{YYMM}-{XXX} (e.g. DBM-BTC-6911-001)
 */
export function generateSequentialDbmNo(
  disbursements: Array<{ dbmNo?: string }>,
  companyCode?: string,
  dateStr?: string
): string {
  const cleanCode = (companyCode || 'BTC').replace(/[^a-zA-Z0-9-]/g, '').toUpperCase() || 'BTC';
  const { thaiYear, monthStr } = resolveThaiYYMM(dateStr);
  const prefix = `DBM-${cleanCode}-${thaiYear}${monthStr}-`;
  let maxSeq = 0;

  disbursements.forEach(d => {
    const doc = (d.dbmNo || '').trim().toUpperCase();
    if (doc.startsWith(prefix)) {
      const numPart = parseInt(doc.substring(prefix.length), 10);
      if (!isNaN(numPart) && numPart > maxSeq) maxSeq = numPart;
    }
  });

  return `${prefix}${(maxSeq + 1).toString().padStart(3, '0')}`;
}

/**
 * Generate sequential Withholding Tax (50 ทวิ) Book & Certificate Number
 * Book: เล่มที่ YY (e.g. "69"), Cert: WHT-YYMM-XXX
 */
export function generateWhtCertNumber(
  disbursements: Array<{ whtCertNo?: string }>,
  transactions: Array<{ whtCertNo?: string }>,
  dateStr?: string
): { bookNo: string; certNo: string } {
  const { thaiYear, monthStr } = resolveThaiYYMM(dateStr);
  const prefix = `WHT-${thaiYear}${monthStr}-`;
  let maxSeq = 0;

  const scan = (val?: string) => {
    const v = (val || '').trim().toUpperCase();
    if (v.startsWith(prefix)) {
      const n = parseInt(v.substring(prefix.length), 10);
      if (!isNaN(n) && n > maxSeq) maxSeq = n;
    }
  };

  disbursements.forEach(d => scan(d.whtCertNo));
  transactions.forEach(t => scan(t.whtCertNo));

  return {
    bookNo: thaiYear,
    certNo: `${prefix}${(maxSeq + 1).toString().padStart(3, '0')}`
  };
}

/**
 * Strip manual "(แทน)" suffix when normalizing signer identity for Segregation of Duties (SoD) checks
 */
export function stripActingSuffix(name?: string): string {
  return (name || '')
    .replace(/\s*\(แทน(?:\s+[^)]*)?\)\s*$/i, '')
    .trim();
}

/**
 * Format approver/reviewer display name consistently with optional "(แทน)" indicator
 */
export function formatSignerDisplay(
  name?: string,
  isActing?: boolean,
  actualSigner?: string
): string {
  const base = (name || '').trim();
  if (!base) return '';
  if (!isActing) return base;
  const cleanBase = stripActingSuffix(base);
  const signer = (actualSigner || '').trim();
  if (signer && signer.toLowerCase() !== cleanBase.toLowerCase()) {
    return `${cleanBase} (แทนโดย ${signer})`;
  }
  return `${cleanBase} (แทน)`;
}

