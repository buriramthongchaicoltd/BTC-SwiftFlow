import { AppUser, AuditLogEntry, Disbursement, MasterDataStore, TodoTask, Transaction, TrashItemEntry } from '../types';

export type AtomicRecordOperation =
  | { type: 'upsert'; record: UnifiedFlowRecord; skipVersionCheck?: boolean }
  | { type: 'softDelete'; recordId: string; fiscalYear: number; skipVersionCheck?: boolean };

export type FlowRecordType = 'DISBURSEMENT' | 'INCOME' | 'EXPENSE' | 'TRANSFER';

export interface FiscalYearIndex {
  fiscal_year: number;
  sheet_id: string;
  sheet_name: string;
  drive_folder_id: string;
  drive_folder_name: string;
  status: 'ACTIVE' | 'ARCHIVED' | 'LOCKED';
  record_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface FlowAttachmentMeta {
  drive_file_id: string;
  standard_name: string;
  direct_url: string;
  bill_date: string;
  fiscal_year: number;
  mime_type: string;
  size: number;
}

export interface UnifiedFlowRecord {
  record_id: string;
  fiscal_year: number;
  record_type: FlowRecordType;
  doc_no: string;
  ref_doc_no: string;
  bill_date: string; // YYYY-MM-DD
  due_date: string;
  payment_date: string;
  company_code: string;
  project_code: string;
  category: string;
  payee_name: string;
  bank_account: string;
  payment_method: string;
  description: string;
  subtotal_amount: number;
  vat_amount: number;
  wht_amount: number;
  retention_amount: number;
  debit: number;
  credit: number;
  net_amount: number;
  status: string;
  linked_record_id: string;
  items_json: string;
  approvals_json: string;
  drive_file_id: string;
  direct_url: string;
  attachments_json: string;
  remarks: string;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
  version: number;
  is_deleted: boolean;
}

export interface WorkspaceConfig {
  rootFolderId: string;
  masterIndexSheetId: string;
  templateSheetId: string;
  gasWebAppUrl?: string;
}

const WORKSPACE_CONFIG_STORAGE_KEY = 'btc_flow_workspace_config_v1';
const ROOT_FOLDER_NAME = 'BTC_Flow_Root';
const MASTER_INDEX_NAME = 'BTC_Flow_Master_Index';
const TEMPLATE_SHEET_NAME = 'BTC_Flow_Template';

const TAB_YEAR_INDEX = 'Year_Index';
const TAB_TODO_TASKS = 'Todo_Tasks';
const TAB_MASTER_DATA = 'Master_Data';
const TAB_APP_USERS = 'App_Users';
const TAB_RECORDS = 'BTC_Flow_Records';

export const UNIFIED_RECORD_HEADERS: (keyof UnifiedFlowRecord)[] = [
  'record_id', 'fiscal_year', 'record_type', 'doc_no', 'ref_doc_no',
  'bill_date', 'due_date', 'payment_date', 'company_code', 'project_code',
  'category', 'payee_name', 'bank_account', 'payment_method', 'description',
  'subtotal_amount', 'vat_amount', 'wht_amount', 'retention_amount',
  'debit', 'credit', 'net_amount', 'status', 'linked_record_id',
  'items_json', 'approvals_json', 'drive_file_id', 'direct_url',
  'attachments_json', 'remarks', 'created_by', 'updated_by',
  'created_at', 'updated_at', 'version', 'is_deleted'
];

const YEAR_INDEX_HEADERS = [
  'fiscal_year', 'sheet_id', 'sheet_name', 'drive_folder_id',
  'drive_folder_name', 'status', 'record_count', 'created_at', 'updated_at'
];

// ============================================================================
// DATE & CELL UTILITIES
// ============================================================================
const ENGLISH_MONTH_MAP: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12
};

function getLocalTodayIsoYmd(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function fixYearToChristianEra(rawYear: number): number {
  if (rawYear > 2400) return rawYear - 543;
  if (rawYear >= 0 && rawYear < 100) {
    return rawYear >= 40 ? 2500 + rawYear - 543 : 2000 + rawYear;
  }
  return rawYear;
}

export function tryParseToIsoYmd(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '...' || trimmed === '....') return null;

  // 1. ISO date or ISO datetime: YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss(.sss)(Z|+07:00)
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](.+))?$/);
  if (isoMatch) {
    const rawYear = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const timePart = isoMatch[4] || '';

    // If full UTC/offset timestamp (e.g. reviewedAt / created_at), convert to local calendar date
    if (timePart && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(timePart)) {
      const normalizedTs = rawYear > 2400
        ? `${rawYear - 543}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}T${timePart.replace(/^\s*/, '')}`
        : trimmed;
      const dt = new Date(normalizedTs);
      if (!Number.isNaN(dt.getTime())) {
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      }
    }

    const year = fixYearToChristianEra(rawYear);
    if (year > 1900 && year < 2200 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // 2. Slash or Dash DMY / YMD: "25/11/2569", "25/11/2026", "25-11-2569", "2569/11/25"
  const sepMatch = trimmed.match(/^(\d{1,4})[/-](\d{1,2})[/-](\d{1,4})$/);
  if (sepMatch) {
    const p0 = Number(sepMatch[1]);
    const p1 = Number(sepMatch[2]);
    const p2 = Number(sepMatch[3]);
    let year: number;
    let month: number;
    let day: number;
    if (sepMatch[1].length === 4 || p0 > 1000) {
      year = fixYearToChristianEra(p0);
      month = p1;
      day = p2;
    } else {
      day = p0;
      month = p1;
      year = fixYearToChristianEra(p2);
    }
    if (year > 1900 && year < 2200 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // 3. JavaScript Date.toString() from legacy workspace data:
  //    e.g. "Wed Nov 25 2026 00:00:00 GMT+0700 (เวลาอินโดจีน)" or "Nov 25 2026"
  const jsDateMatch = trimmed.match(
    /^(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*[,\s]+)?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?[,\s]+(\d{4})\b/i
  );
  if (jsDateMatch) {
    const month = ENGLISH_MONTH_MAP[jsDateMatch[1].toLowerCase()];
    const day = Number(jsDateMatch[2]);
    const year = fixYearToChristianEra(Number(jsDateMatch[3]));
    if (month && year > 1900 && year < 2200 && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // 4. Generic Date.parse fallback (strip localized parenthesized timezone like "(เวลาอินโดจีน)")
  const cleaned = trimmed.replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (cleaned) {
    const parsedMs = Date.parse(cleaned);
    if (!Number.isNaN(parsedMs)) {
      const dt = new Date(parsedMs);
      const year = fixYearToChristianEra(dt.getFullYear());
      if (year > 1900 && year < 2200) {
        return `${String(year).padStart(4, '0')}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      }
    }
  }

  return null;
}

export function normalizeToIsoYmd(raw?: string): string {
  return tryParseToIsoYmd(raw) || getLocalTodayIsoYmd();
}

export function tryNormalizeToIsoYmd(raw?: string): string {
  return tryParseToIsoYmd(raw) || '';
}

export function extractFiscalYearFromDate(raw?: string): number {
  const iso = normalizeToIsoYmd(raw);
  const yr = Number(iso.slice(0, 4));
  return Number.isFinite(yr) && yr >= 2000 && yr <= 2100 ? yr : new Date().getFullYear();
}

function formatIsoToThaiDisplay(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '';
  const [y, m, d] = iso.split('-');
  return `${String(Number(d)).padStart(2, '0')}/${String(Number(m)).padStart(2, '0')}/${Number(y) + 543}`;
}

export function formatThaiDateDisplay(raw?: string, emptyFallback = ''): string {
  if (!raw || typeof raw !== 'string') return emptyFallback;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '...' || trimmed === '....') {
    return emptyFallback;
  }
  const iso = tryParseToIsoYmd(trimmed);
  if (iso) {
    return formatIsoToThaiDisplay(iso);
  }
  return trimmed;
}

function safeCellJson(obj: unknown, fallback = '{}'): string {
  try {
    const raw = JSON.stringify(obj);
    return raw === undefined ? fallback : raw;
  } catch {
    return fallback;
  }
}

// ============================================================================
// WORKSPACE CONFIG PERSISTENCE
// ============================================================================
export function getSavedWorkspaceConfig(): WorkspaceConfig {
  return { rootFolderId: '', masterIndexSheetId: '', templateSheetId: '', gasWebAppUrl: '' };
}

export function saveWorkspaceConfig(_cfg: Partial<WorkspaceConfig>): WorkspaceConfig {
  return getSavedWorkspaceConfig();
}

export function clearWorkspaceConfig(): void {
}

export function hasEnvWorkspaceConfig(): boolean {
  return false;
}

const DEMO_MODE_SESSION_KEY = 'btc_demo_mode_active_v1';
let demoModeMemoryFlag = false;

export function isDemoModeSession(): boolean {
  return false;
}

export function setDemoModeSession(_active: boolean): void {
  demoModeMemoryFlag = false;
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem(DEMO_MODE_SESSION_KEY);
    } catch {
      // ignore
    }
  }
}

export async function isWorkspaceReady(): Promise<boolean> {
  return false;
}

// ============================================================================
// CLIENT-SIDE CACHE LAYER (IndexedDB v2 + In-Memory Cache)
// ============================================================================
export const FINANCE_RECORDS_SYNC_EVENT = 'btc-swiftflow:finance-records-updated';

function notifyFinanceRecordsUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(FINANCE_RECORDS_SYNC_EVENT));
  }
}

class FlowIndexedDbCache {
  private dbName = 'btc_flow_partition_cache_v1';
  private storeName = 'year_partitions';
  private collectionsStoreName = 'app_collections';
  private memory = new Map<number, { syncedAt: number; records: UnifiedFlowRecord[] }>();
  private collectionsMemory = new Map<string, { syncedAt: number; data: any }>();

  private openDb(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(this.dbName, 2);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(this.storeName)) {
            db.createObjectStore(this.storeName, { keyPath: 'fiscal_year' });
          }
          if (!db.objectStoreNames.contains(this.collectionsStoreName)) {
            db.createObjectStore(this.collectionsStoreName, { keyPath: 'key' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async getYear(fiscalYear: number): Promise<UnifiedFlowRecord[] | null> {
    const mem = this.memory.get(fiscalYear);
    if (mem) return mem.records;

    const db = await this.openDb();
    if (!db) return null;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readonly');
        const req = tx.objectStore(this.storeName).get(fiscalYear);
        req.onsuccess = () => {
          const val = req.result as { fiscal_year: number; syncedAt: number; records: UnifiedFlowRecord[] } | undefined;
          if (val) {
            this.memory.set(fiscalYear, { syncedAt: val.syncedAt, records: val.records });
            resolve(val.records);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async getAllCachedYears(): Promise<UnifiedFlowRecord[]> {
    if (isDemoModeSession()) {
      return Array.from(this.memory.values()).flatMap((v) => v.records);
    }
    const db = await this.openDb();
    if (!db) {
      return Array.from(this.memory.values()).flatMap((v) => v.records);
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readonly');
        const req = tx.objectStore(this.storeName).getAll();
        req.onsuccess = () => {
          const items = (req.result || []) as Array<{ fiscal_year: number; syncedAt: number; records: UnifiedFlowRecord[] }>;
          items.forEach((item) => {
            this.memory.set(item.fiscal_year, { syncedAt: item.syncedAt, records: item.records });
          });
          resolve(items.flatMap((i) => i.records));
        };
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }

  async getCachedYearKeys(): Promise<Set<number>> {
    const keys = new Set<number>(this.memory.keys());
    const db = await this.openDb();
    if (!db) return keys;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readonly');
        const req = tx.objectStore(this.storeName).getAllKeys();
        req.onsuccess = () => {
          const rawKeys = req.result || [];
          rawKeys.forEach((k) => {
            const yr = Number(k);
            if (Number.isFinite(yr)) keys.add(yr);
          });
          resolve(keys);
        };
        req.onerror = () => resolve(keys);
      } catch {
        resolve(keys);
      }
    });
  }

  async setYear(fiscalYear: number, records: UnifiedFlowRecord[]): Promise<void> {
    const payload = { fiscal_year: fiscalYear, syncedAt: Date.now(), records };
    this.memory.set(fiscalYear, { syncedAt: payload.syncedAt, records });

    if (isDemoModeSession()) {
      notifyFinanceRecordsUpdated();
      return;
    }
    const db = await this.openDb();
    if (!db) {
      notifyFinanceRecordsUpdated();
      return;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).put(payload);
        tx.oncomplete = () => {
          notifyFinanceRecordsUpdated();
          resolve();
        };
        tx.onerror = () => {
          notifyFinanceRecordsUpdated();
          resolve();
        };
      } catch {
        notifyFinanceRecordsUpdated();
        resolve();
      }
    });
  }

  async upsertLocalRecord(record: UnifiedFlowRecord): Promise<void> {
    const existing = (await this.getYear(record.fiscal_year)) || [];
    const idx = existing.findIndex((r) => r.record_id === record.record_id);
    const next = [...existing];
    if (record.is_deleted) {
      if (idx >= 0) next.splice(idx, 1);
    } else if (idx >= 0) {
      next[idx] = record;
    } else {
      next.unshift(record);
    }
    await this.setYear(record.fiscal_year, next);
  }

  async deleteYear(fiscalYear: number): Promise<void> {
    this.memory.delete(fiscalYear);
    if (isDemoModeSession()) {
      notifyFinanceRecordsUpdated();
      return;
    }
    const db = await this.openDb();
    if (!db) {
      notifyFinanceRecordsUpdated();
      return;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).delete(fiscalYear);
        tx.oncomplete = () => {
          notifyFinanceRecordsUpdated();
          resolve();
        };
        tx.onerror = () => {
          notifyFinanceRecordsUpdated();
          resolve();
        };
      } catch {
        notifyFinanceRecordsUpdated();
        resolve();
      }
    });
  }

  async getCollection<T>(key: string): Promise<T | null> {
    const mem = this.collectionsMemory.get(key);
    if (mem) return mem.data as T;
    if (isDemoModeSession()) return null;

    const db = await this.openDb();
    if (!db) return null;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.collectionsStoreName, 'readonly');
        const req = tx.objectStore(this.collectionsStoreName).get(key);
        req.onsuccess = () => {
          const val = req.result as { key: string; syncedAt: number; data: T } | undefined;
          if (val && val.data !== undefined) {
            this.collectionsMemory.set(key, { syncedAt: val.syncedAt, data: val.data });
            resolve(val.data);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async setCollection<T>(key: string, data: T): Promise<void> {
    const payload = { key, syncedAt: Date.now(), data };
    this.collectionsMemory.set(key, { syncedAt: payload.syncedAt, data });

    if (isDemoModeSession()) return;
    const db = await this.openDb();
    if (!db) return;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.collectionsStoreName, 'readwrite');
        tx.objectStore(this.collectionsStoreName).put(payload);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async deleteCollection(key: string): Promise<void> {
    this.collectionsMemory.delete(key);
    if (isDemoModeSession()) return;
    const db = await this.openDb();
    if (!db) return;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.collectionsStoreName, 'readwrite');
        tx.objectStore(this.collectionsStoreName).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async clearAll(): Promise<void> {
    this.memory.clear();
    this.collectionsMemory.clear();
    const db = await this.openDb();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const stores = [this.storeName];
        if (db.objectStoreNames.contains(this.collectionsStoreName)) {
          stores.push(this.collectionsStoreName);
        }
        const tx = db.transaction(stores, 'readwrite');
        tx.objectStore(this.storeName).clear();
        if (stores.includes(this.collectionsStoreName)) {
          tx.objectStore(this.collectionsStoreName).clear();
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export const flowCache = new FlowIndexedDbCache();

// ============================================================================
// DOMAIN <-> UNIFIED RECORD MAPPERS (Zero Data Loss)
// ============================================================================
export function disbursementToUnifiedRecord(d: Disbursement, existingVersion = 1): UnifiedFlowRecord {
  const billDate = normalizeToIsoYmd(d.entryDate);
  const fiscalYear = extractFiscalYearFromDate(billDate);
  const nowIso = new Date().toISOString();

  const primaryAtt = d.attachments?.find((a) => Boolean(a.driveFileId || a.url));
  const driveFileId = primaryAtt?.driveFileId || '';
  const directUrl = primaryAtt?.url || d.documentLink || '';

  const extraDisbursementPayload = {
    recordedBy: d.recordedBy,
    boqType: d.boqType,
    payeeBankAccount: d.payeeBankAccount,
    payeeBankName: d.payeeBankName,
    payeeBankBranch: d.payeeBankBranch,
    requesterSignature: d.requesterSignature,
    requesterSignedAt: d.requesterSignedAt,
    reviewerName: d.reviewerName,
    reviewerIsActing: d.reviewerIsActing,
    reviewerActualSigner: d.reviewerActualSigner,
    reviewerSignature: d.reviewerSignature,
    reviewedAt: d.reviewedAt,
    reviewerNotes: d.reviewerNotes,
    approverName: d.approverName,
    approverIsActing: d.approverIsActing,
    approverActualSigner: d.approverActualSigner,
    approverSignature: d.approverSignature,
    approvedAt: d.approvedAt,
    approverNotes: d.approverNotes,
    approvalMode: d.approvalMode,
    paperSignedEvidenceUrl: d.paperSignedEvidenceUrl,
    paperSignedEvidenceName: d.paperSignedEvidenceName,
    paperApprovalRecordedBy: d.paperApprovalRecordedBy,
    paperApprovalRecordedAt: d.paperApprovalRecordedAt,
    chequeNo: d.chequeNo,
    transferAmount: d.transferAmount,
    fee: d.fee,
    documentLink: d.documentLink,
    paymentSlipUrl: d.paymentSlipUrl,
    paymentSlipName: d.paymentSlipName,
    financeRecordedBy: d.financeRecordedBy,
    financeSignature: d.financeSignature,
    pvNo: d.pvNo,
    paidAt: d.paidAt,
    auditCertificateId: d.auditCertificateId,
    isSyncedToLedger: d.isSyncedToLedger,
    originalDueDate: d.originalDueDate,
    rescheduleReason: d.rescheduleReason,
    rescheduledAt: d.rescheduledAt,
    rescheduledBy: d.rescheduledBy,
    taxInvoiceType: d.taxInvoiceType,
    taxInvoiceNo: d.taxInvoiceNo,
    taxInvoiceDate: d.taxInvoiceDate,
    whtFormType: d.whtFormType,
    whtIncomeType: d.whtIncomeType,
    whtRate: d.whtRate,
    whtBookNo: d.whtBookNo,
    whtCertNo: d.whtCertNo,
    whtCondition: d.whtCondition,
    procurementBillingSourceId: d.procurementBillingSourceId,
    procurementIpcSourceId: d.procurementIpcSourceId,
    fuelSourceId: d.fuelSourceId,
    payeeTaxId: d.payeeTaxId,
    payeeAddress: d.payeeAddress,
    payeeBranch: d.payeeBranch,
    payeeEntityType: d.payeeEntityType,
    auditFingerprint: d.auditFingerprint,
    expressPosted: d.expressPosted,
    expressPostedAt: d.expressPostedAt,
    expressBatchRef: d.expressBatchRef,
    voidReason: d.voidReason,
    voidedAt: d.voidedAt,
    voidedBy: d.voidedBy,
    plannedTaskId: d.plannedTaskId,
    planLinkMode: d.planLinkMode
  };

  return {
    record_id: d.id,
    fiscal_year: fiscalYear,
    record_type: 'DISBURSEMENT',
    doc_no: d.dbmNo || '',
    ref_doc_no: d.refDocNo || '',
    bill_date: billDate,
    due_date: tryNormalizeToIsoYmd(d.dueDate),
    payment_date: tryNormalizeToIsoYmd(d.paymentDate),
    company_code: d.company || 'BTC',
    project_code: d.project || '',
    category: d.expenseType || '',
    payee_name: d.payeeName || '',
    bank_account: d.payerAccount || '',
    payment_method: d.paymentMethod || '',
    description: d.items?.[0]?.description || d.expenseType || d.payeeName || '',
    subtotal_amount: Number(d.subTotalAmount ?? 0),
    vat_amount: Number(d.vatTotalAmount ?? 0),
    wht_amount: Number(d.taxDeductionTotalAmount ?? 0),
    retention_amount: Number(d.retentionTotalAmount ?? 0),
    debit: 0,
    credit: Number(d.transferAmount || d.totalAmount || 0),
    net_amount: Number(d.totalAmount || 0),
    status: d.status || 'pending_review',
    linked_record_id: '',
    items_json: safeCellJson(d.items || [], '[]'),
    approvals_json: safeCellJson(extraDisbursementPayload, '{}'),
    drive_file_id: driveFileId,
    direct_url: directUrl,
    attachments_json: safeCellJson(d.attachments || [], '[]'),
    remarks: d.remarks || '',
    created_by: d.recordedBy || '',
    updated_by: d.financeRecordedBy || d.approverName || d.reviewerName || d.recordedBy || '',
    created_at: d.requesterSignedAt || nowIso,
    updated_at: nowIso,
    version: existingVersion,
    is_deleted: false
  };
}

export function unifiedRecordToDisbursement(r: UnifiedFlowRecord): Disbursement {
  let items = [];
  let extra: Record<string, any> = {};
  let attachments = [];

  try { items = JSON.parse(r.items_json || '[]'); } catch { items = []; }
  try { extra = JSON.parse(r.approvals_json || '{}'); } catch { extra = {}; }
  try { attachments = JSON.parse(r.attachments_json || '[]'); } catch { attachments = []; }

  return {
    id: r.record_id,
    recordedBy: extra.recordedBy || r.created_by || '',
    dbmNo: r.doc_no || '',
    refDocNo: r.ref_doc_no || '',
    company: r.company_code || 'BTC',
    entryDate: formatThaiDateDisplay(r.bill_date),
    dueDate: formatThaiDateDisplay(r.due_date),
    expenseType: r.category || '',
    boqType: extra.boqType,
    payeeName: r.payee_name || '',
    payeeBankAccount: extra.payeeBankAccount || '',
    payeeBankName: extra.payeeBankName,
    payeeBankBranch: extra.payeeBankBranch,
    project: r.project_code || '',
    paymentMethod: r.payment_method || 'โอน',
    remarks: r.remarks || '',
    items: Array.isArray(items) ? items : [],
    subTotalAmount: r.subtotal_amount || undefined,
    vatTotalAmount: r.vat_amount || undefined,
    taxDeductionTotalAmount: r.wht_amount || undefined,
    retentionTotalAmount: r.retention_amount || undefined,
    totalAmount: r.net_amount || r.credit || 0,
    requesterSignature: extra.requesterSignature,
    requesterSignedAt: extra.requesterSignedAt,
    attachments: Array.isArray(attachments) ? attachments : [],
    reviewerName: extra.reviewerName,
    reviewerIsActing: Boolean(extra.reviewerIsActing),
    reviewerActualSigner: extra.reviewerActualSigner,
    reviewerSignature: extra.reviewerSignature,
    reviewedAt: extra.reviewedAt,
    reviewerNotes: extra.reviewerNotes,
    approverName: extra.approverName,
    approverIsActing: Boolean(extra.approverIsActing),
    approverActualSigner: extra.approverActualSigner,
    approverSignature: extra.approverSignature,
    approvedAt: extra.approvedAt,
    approverNotes: extra.approverNotes,
    approvalMode: extra.approvalMode,
    paperSignedEvidenceUrl: extra.paperSignedEvidenceUrl,
    paperSignedEvidenceName: extra.paperSignedEvidenceName,
    paperApprovalRecordedBy: extra.paperApprovalRecordedBy,
    paperApprovalRecordedAt: extra.paperApprovalRecordedAt,
    payerAccount: r.bank_account || '',
    chequeNo: extra.chequeNo || '',
    paymentDate: formatThaiDateDisplay(r.payment_date),
    transferAmount: Number(extra.transferAmount ?? r.credit ?? r.net_amount ?? 0),
    fee: Number(extra.fee ?? 0),
    documentLink: extra.documentLink || r.direct_url || undefined,
    paymentSlipUrl: extra.paymentSlipUrl,
    paymentSlipName: extra.paymentSlipName,
    financeRecordedBy: extra.financeRecordedBy,
    financeSignature: extra.financeSignature,
    pvNo: extra.pvNo,
    paidAt: extra.paidAt,
    auditCertificateId: extra.auditCertificateId,
    status: (r.status as Disbursement['status']) || 'pending_review',
    isSyncedToLedger: extra.isSyncedToLedger,
    originalDueDate: extra.originalDueDate ? formatThaiDateDisplay(extra.originalDueDate) : undefined,
    rescheduleReason: extra.rescheduleReason,
    rescheduledAt: extra.rescheduledAt,
    rescheduledBy: extra.rescheduledBy,
    taxInvoiceType: extra.taxInvoiceType,
    taxInvoiceNo: extra.taxInvoiceNo,
    taxInvoiceDate: extra.taxInvoiceDate ? formatThaiDateDisplay(extra.taxInvoiceDate) : undefined,
    procurementBillingSourceId: extra.procurementBillingSourceId,
    procurementIpcSourceId: extra.procurementIpcSourceId,
    fuelSourceId: extra.fuelSourceId,
    whtFormType: extra.whtFormType,
    whtIncomeType: extra.whtIncomeType,
    whtRate: extra.whtRate,
    whtBookNo: extra.whtBookNo,
    whtCertNo: extra.whtCertNo,
    whtCondition: extra.whtCondition,
    payeeTaxId: extra.payeeTaxId,
    payeeAddress: extra.payeeAddress,
    payeeBranch: extra.payeeBranch,
    payeeEntityType: extra.payeeEntityType,
    auditFingerprint: extra.auditFingerprint,
    expressPosted: extra.expressPosted,
    expressPostedAt: extra.expressPostedAt,
    expressBatchRef: extra.expressBatchRef,
    voidReason: extra.voidReason,
    voidedAt: extra.voidedAt,
    voidedBy: extra.voidedBy,
    plannedTaskId: extra.plannedTaskId,
    planLinkMode: extra.planLinkMode
  };
}

export function transactionToUnifiedRecord(t: Transaction, existingVersion = 1): UnifiedFlowRecord {
  const billDate = normalizeToIsoYmd(t.isoDate || t.date);
  const fiscalYear = extractFiscalYearFromDate(billDate);
  const nowIso = new Date().toISOString();

  const isTransfer =
    t.category?.includes('โอนระหว่างบัญชี') ||
    t.category?.includes('ย้ายเงินสด');
  const recordType: FlowRecordType = isTransfer
    ? 'TRANSFER'
    : t.debit > 0
      ? 'INCOME'
      : 'EXPENSE';

  const extraTxPayload = {
    displayDate: t.date,
    runningBalance: t.runningBalance,
    tags: t.tags,
    sourceType: t.sourceType,
    pvNo: t.pvNo,
    dbmNo: t.dbmNo,
    paymentSlipName: t.paymentSlipName,
    auditCertificateId: t.auditCertificateId,
    reconciledAt: t.reconciledAt,
    reconciledBy: t.reconciledBy,
    reconciliationNotes: t.reconciliationNotes,
    statementMatchId: t.statementMatchId,
    taxInvoiceType: t.taxInvoiceType,
    taxInvoiceNo: t.taxInvoiceNo,
    taxInvoiceDate: t.taxInvoiceDate,
    whtFormType: t.whtFormType,
    whtIncomeType: t.whtIncomeType,
    whtRate: t.whtRate,
    whtBookNo: t.whtBookNo,
    whtCertNo: t.whtCertNo,
    payeeTaxId: t.payeeTaxId,
    payeeAddress: t.payeeAddress,
    payeeBranch: t.payeeBranch,
    payeeEntityType: t.payeeEntityType,
    expressPosted: t.expressPosted,
    expressPostedAt: t.expressPostedAt,
    expressBatchRef: t.expressBatchRef,
    voidReason: t.voidReason,
    voidedAt: t.voidedAt,
    voidedBy: t.voidedBy,
    reversedFromId: t.reversedFromId,
    plannedTaskId: t.plannedTaskId,
    planLinkMode: t.planLinkMode
  };

  return {
    record_id: t.id,
    fiscal_year: fiscalYear,
    record_type: recordType,
    doc_no: t.docNo || '',
    ref_doc_no: t.refDocNo || t.pvNo || t.dbmNo || '',
    bill_date: billDate,
    due_date: '',
    payment_date: billDate,
    company_code: t.company || 'BTC',
    project_code: t.project || '',
    category: t.category || '',
    payee_name: t.payeeName || '',
    bank_account: t.account || '',
    payment_method: '',
    description: t.description || '',
    subtotal_amount: Number(t.subTotalAmount ?? 0),
    vat_amount: Number(t.vatAmount ?? 0),
    wht_amount: Number(t.whtAmount ?? 0),
    retention_amount: Number(t.retentionAmount ?? 0),
    debit: Number(t.debit || 0),
    credit: Number(t.credit || 0),
    net_amount: Number(t.debit > 0 ? t.debit : t.credit || 0),
    status: t.status || 'pending',
    linked_record_id: t.disbursementId || '',
    items_json: '[]',
    approvals_json: safeCellJson(extraTxPayload, '{}'),
    drive_file_id: '',
    direct_url: t.paymentSlipUrl || '',
    attachments_json: '[]',
    remarks: t.remarks || '',
    created_by: t.recordedBy || t.reconciledBy || '',
    updated_by: t.reconciledBy || t.recordedBy || '',
    created_at: t.createdAt || nowIso,
    updated_at: nowIso,
    version: existingVersion,
    is_deleted: false
  };
}

export function unifiedRecordToTransaction(r: UnifiedFlowRecord): Transaction {
  let extra: Record<string, any> = {};
  try { extra = JSON.parse(r.approvals_json || '{}'); } catch { extra = {}; }

  const isoDate = normalizeToIsoYmd(r.bill_date || r.payment_date);
  return {
    id: r.record_id,
    company: r.company_code || 'BTC',
    date: (extra.displayDate ? formatThaiDateDisplay(extra.displayDate) : '') || formatIsoToThaiDisplay(isoDate),
    isoDate,
    docNo: r.doc_no || '-',
    description: r.description || '',
    account: r.bank_account || '',
    project: r.project_code || '',
    category: r.category || '',
    debit: Number(r.debit || 0),
    credit: Number(r.credit || 0),
    remarks: r.remarks || '',
    runningBalance: extra.runningBalance,
    tags: extra.tags,
    status: (r.status as Transaction['status']) || 'pending',
    createdAt: r.created_at,
    sourceType: extra.sourceType,
    disbursementId: r.linked_record_id || undefined,
    pvNo: extra.pvNo,
    dbmNo: extra.dbmNo,
    refDocNo: r.ref_doc_no || undefined,
    payeeName: r.payee_name || undefined,
    paymentSlipUrl: r.direct_url || undefined,
    paymentSlipName: extra.paymentSlipName,
    auditCertificateId: extra.auditCertificateId,
    reconciledAt: extra.reconciledAt,
    reconciledBy: extra.reconciledBy,
    recordedBy: r.created_by || undefined,
    reconciliationNotes: extra.reconciliationNotes,
    statementMatchId: extra.statementMatchId,
    subTotalAmount: r.subtotal_amount || undefined,
    vatAmount: r.vat_amount || undefined,
    whtAmount: r.wht_amount || undefined,
    retentionAmount: r.retention_amount || undefined,
    taxInvoiceType: extra.taxInvoiceType,
    taxInvoiceNo: extra.taxInvoiceNo,
    taxInvoiceDate: extra.taxInvoiceDate,
    whtFormType: extra.whtFormType,
    whtIncomeType: extra.whtIncomeType,
    whtRate: extra.whtRate,
    whtBookNo: extra.whtBookNo,
    whtCertNo: extra.whtCertNo,
    payeeTaxId: extra.payeeTaxId,
    payeeAddress: extra.payeeAddress,
    payeeBranch: extra.payeeBranch,
    payeeEntityType: extra.payeeEntityType,
    expressPosted: extra.expressPosted,
    expressPostedAt: extra.expressPostedAt,
    expressBatchRef: extra.expressBatchRef,
    voidReason: extra.voidReason,
    voidedAt: extra.voidedAt,
    voidedBy: extra.voidedBy,
    reversedFromId: extra.reversedFromId,
    plannedTaskId: extra.plannedTaskId,
    planLinkMode: extra.planLinkMode
  };
}

// ============================================================================
// Legacy workspace operations remain disabled; active data is stored locally.
// ============================================================================
class BtcFlowWorkspaceService {
  private indexCache: FiscalYearIndex[] | null = null;
  private provisioningLocks = new Map<number, Promise<FiscalYearIndex>>();
  private versionMap = new Map<string, number>();
  private masterDataRevisions: Partial<Record<keyof MasterDataStore, string>> = {};
  private masterItemRevisions = new Map<string, string>();
  private todoRevisions = new Map<string, string>();

  getRecordVersion(recordId: string): number | undefined {
    return this.versionMap.get(recordId);
  }

  resetRuntimeCaches(): void {
    this.indexCache = null;
    this.provisioningLocks.clear();
    this.versionMap.clear();
    this.masterDataRevisions = {};
    this.masterItemRevisions.clear();
    this.todoRevisions.clear();
  }

  private getAuthContext(): { userId: string; username: string; name: string; role: string } | undefined {
    if (typeof window === 'undefined') return undefined;
    try {
      const raw = localStorage.getItem('btc_current_user_v2');
      if (!raw) return undefined;
      const u = JSON.parse(raw);
      if (u && (u.id || u.username)) {
        return {
          userId: String(u.id || ''),
          username: String(u.username || ''),
          name: String(u.name || ''),
          role: String(u.role || '')
        };
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  private async callGasProxy<T>(_action: string, _payload: Record<string, any> = {}): Promise<T> {
    throw new Error('ปิดการเชื่อมต่อ Cloud แล้ว ระบบนี้จัดเก็บข้อมูลไว้ในเบราว์เซอร์');
  }

  async testCentralConnection(options?: { preserveLocalRootFolder?: boolean }): Promise<{
    ok: boolean;
    ownerEmail?: string;
    config?: Partial<WorkspaceConfig>;
  }> {
    const res = await this.callGasProxy<{
      ok: boolean;
      ownerEmail?: string;
      config?: Partial<WorkspaceConfig>;
    }>('ping');
    if (res.config) {
      const current = getSavedWorkspaceConfig();
      const shouldKeepLocalRoot = Boolean(options?.preserveLocalRootFolder && current.rootFolderId);
      saveWorkspaceConfig({
        rootFolderId: shouldKeepLocalRoot ? current.rootFolderId : (res.config.rootFolderId || current.rootFolderId || ''),
        masterIndexSheetId: res.config.masterIndexSheetId || '',
        templateSheetId: res.config.templateSheetId || ''
      });
    }
    return res;
  }

  // --------------------------------------------------------------------------
  // 1. Auto-Setup & Repeatable Idempotent Repair / Schema Migration (via Central GAS)
  // --------------------------------------------------------------------------
  async initializeWorkspaceStructure(options?: { pruneObsolete?: boolean }): Promise<{
    config: WorkspaceConfig;
    currentYearPartition: FiscalYearIndex;
    schemaVersion?: string;
    syncedYears?: number[];
    addedColumns?: string[];
    removedColumns?: string[];
    healedPartitions?: number[];
  }> {
    const currentCfg = getSavedWorkspaceConfig();
    const res = await this.callGasProxy<{
      config: Partial<WorkspaceConfig>;
      currentYearPartition: FiscalYearIndex;
      schemaVersion?: string;
      syncedYears?: number[];
      addedColumns?: string[];
      removedColumns?: string[];
      healedPartitions?: number[];
    }>('initializeWorkspaceStructure', {
      rootFolderId: currentCfg.rootFolderId,
      pruneObsolete: Boolean(options?.pruneObsolete)
    });

    const savedCfg = saveWorkspaceConfig({
      rootFolderId: res.config?.rootFolderId || currentCfg.rootFolderId,
      masterIndexSheetId: res.config?.masterIndexSheetId || currentCfg.masterIndexSheetId,
      templateSheetId: res.config?.templateSheetId || currentCfg.templateSheetId
    });

    this.indexCache = null;
    return {
      config: savedCfg,
      currentYearPartition: res.currentYearPartition,
      schemaVersion: res.schemaVersion,
      syncedYears: res.syncedYears,
      addedColumns: res.addedColumns,
      removedColumns: res.removedColumns,
      healedPartitions: res.healedPartitions
    };
  }

  async repairAndMigrateWorkspace(options?: { pruneObsolete?: boolean }): Promise<{
    ok: boolean;
    schemaVersion: string;
    config: WorkspaceConfig;
    syncedYears: number[];
    addedColumns: string[];
    removedColumns: string[];
    healedPartitions: number[];
  }> {
    const currentCfg = getSavedWorkspaceConfig();
    const res = await this.callGasProxy<{
      ok: boolean;
      schemaVersion: string;
      config: Partial<WorkspaceConfig>;
      syncedYears: number[];
      addedColumns: string[];
      removedColumns: string[];
      healedPartitions: number[];
    }>('repairAndMigrateWorkspace', {
      rootFolderId: currentCfg.rootFolderId,
      pruneObsolete: Boolean(options?.pruneObsolete)
    });

    const savedCfg = saveWorkspaceConfig({
      rootFolderId: res.config?.rootFolderId || currentCfg.rootFolderId,
      masterIndexSheetId: res.config?.masterIndexSheetId || currentCfg.masterIndexSheetId,
      templateSheetId: res.config?.templateSheetId || currentCfg.templateSheetId
    });

    this.indexCache = null;
    return {
      ok: Boolean(res.ok),
      schemaVersion: res.schemaVersion || '2.0.0',
      config: savedCfg,
      syncedYears: res.syncedYears || [],
      addedColumns: res.addedColumns || [],
      removedColumns: res.removedColumns || [],
      healedPartitions: res.healedPartitions || []
    };
  }

  // --------------------------------------------------------------------------
  // 2. Master Index & Idempotent Yearly Auto-Provisioning
  // --------------------------------------------------------------------------
  async fetchMasterIndex(forceRefresh = false): Promise<FiscalYearIndex[]> {
    if (this.indexCache && !forceRefresh) return this.indexCache;
    if (!(await isWorkspaceReady())) return [];

    const res = await this.callGasProxy<{
      index: FiscalYearIndex[];
      config?: Partial<WorkspaceConfig>;
    }>('getMasterIndex');

    if (res.config) {
      const current = getSavedWorkspaceConfig();
      saveWorkspaceConfig({
        rootFolderId: current.rootFolderId || res.config.rootFolderId || '',
        masterIndexSheetId: res.config.masterIndexSheetId || '',
        templateSheetId: res.config.templateSheetId || ''
      });
    }

    this.indexCache = (res.index || []).sort((a, b) => b.fiscal_year - a.fiscal_year);
    return this.indexCache;
  }

  async ensureFiscalYearPartition(fiscalYear: number): Promise<FiscalYearIndex> {
    const existingLock = this.provisioningLocks.get(fiscalYear);
    if (existingLock) return existingLock;

    const job = (async () => {
      const res = await this.callGasProxy<{ partition: FiscalYearIndex }>('ensureFiscalYearPartition', {
        fiscalYear
      });
      this.indexCache = null;
      await this.fetchMasterIndex(true).catch(() => []);
      return res.partition;
    })();

    this.provisioningLocks.set(fiscalYear, job);
    try {
      return await job;
    } finally {
      this.provisioningLocks.delete(fiscalYear);
    }
  }

  // --------------------------------------------------------------------------
  // 3. Progressive Loading Across Years + Unified View Merge
  // --------------------------------------------------------------------------
  async loadUnifiedWorkspaceProgressive(
    onChunk: (
      data: { transactions: Transaction[]; disbursements: Disbursement[] },
      meta: { loadedYears: number[]; allYears: number[]; isComplete: boolean }
    ) => void,
    options?: { forceFullSync?: boolean }
  ): Promise<{ transactions: Transaction[]; disbursements: Disbursement[] }> {
    const mergedMap = new Map<string, UnifiedFlowRecord>();

    const toDomainCollections = () => {
      const transactions: Transaction[] = [];
      const disbursements: Disbursement[] = [];
      mergedMap.forEach((rec) => {
        this.versionMap.set(rec.record_id, rec.version);
        if (rec.is_deleted) return;
        if (rec.record_type === 'DISBURSEMENT') {
          disbursements.push(unifiedRecordToDisbursement(rec));
        } else {
          transactions.push(unifiedRecordToTransaction(rec));
        }
      });
      return { transactions, disbursements };
    };

    // 1. Instant Paint from IndexedDB Cache
    const cachedRecords = await flowCache.getAllCachedYears();
    const cachedYearsPresent = await flowCache.getCachedYearKeys();
    if (cachedRecords.length > 0) {
      cachedRecords.forEach((r) => mergedMap.set(r.record_id, r));
      onChunk(toDomainCollections(), { loadedYears: [], allYears: [], isComplete: false });
    }

    const ready = await isWorkspaceReady();
    if (!ready) {
      return toDomainCollections();
    }

    // 2. Load Central Master Index
    const indexList = await this.fetchMasterIndex(true);
    const currentYear = new Date().getFullYear();
    const allYears = indexList.map((i) => i.fiscal_year);
    const validYearSet = new Set(allYears);
    const loadedYears: number[] = [];

    const replaceYearInMap = (fy: number, rows: UnifiedFlowRecord[]) => {
      for (const [id, rec] of mergedMap.entries()) {
        if (rec.fiscal_year === fy) {
          mergedMap.delete(id);
        }
      }
      rows.forEach((r) => mergedMap.set(r.record_id, r));
    };

    if (indexList.length === 0) {
      mergedMap.clear();
      this.versionMap.clear();
      await flowCache.clearAll();
      const emptyResult = { transactions: [], disbursements: [] };
      onChunk(emptyResult, { loadedYears: [], allYears: [], isComplete: true });
      return emptyResult;
    }

    // Prune any cached years no longer present in Central Year_Index
    const staleYears = new Set<number>();
    mergedMap.forEach((rec) => {
      if (!validYearSet.has(rec.fiscal_year)) {
        staleYears.add(rec.fiscal_year);
      }
    });
    if (staleYears.size > 0) {
      for (const [id, rec] of mergedMap.entries()) {
        if (staleYears.has(rec.fiscal_year)) {
          mergedMap.delete(id);
        }
      }
      await Promise.all(Array.from(staleYears).map((fy) => flowCache.deleteYear(fy)));
    }

    // Skip re-fetching LOCKED/ARCHIVED years already present in IndexedDB unless forceFullSync is requested
    const forceFullSync = Boolean(options?.forceFullSync);
    const yearsToFetch = indexList.filter((p) => {
      if (forceFullSync) return true;
      if ((p.status === 'LOCKED' || p.status === 'ARCHIVED') && cachedYearsPresent.has(p.fiscal_year)) {
        loadedYears.push(p.fiscal_year);
        return false;
      }
      return true;
    });

    if (yearsToFetch.length === 0) {
      const cachedComplete = toDomainCollections();
      onChunk(cachedComplete, { loadedYears: [...loadedYears], allYears, isComplete: true });
      return cachedComplete;
    }

    // 3. Foreground Fetch: Current Year first (or newest active partition)
    const primary = yearsToFetch.find((p) => p.fiscal_year === currentYear) || yearsToFetch[0];
    if (primary) {
      const primaryRows = await this.fetchYearRecords(primary);
      replaceYearInMap(primary.fiscal_year, primaryRows);
      loadedYears.push(primary.fiscal_year);
      await flowCache.setYear(primary.fiscal_year, primaryRows);
      onChunk(toDomainCollections(), {
        loadedYears: [...loadedYears],
        allYears,
        isComplete: yearsToFetch.length === 1
      });
    }

    // 4. Background Fetch: Remaining Years (parallel batches of 3)
    const remaining = yearsToFetch.filter((p) => p.fiscal_year !== primary?.fiscal_year);
    for (let i = 0; i < remaining.length; i += 3) {
      const batch = remaining.slice(i, i + 3);
      const batchResults = await Promise.all(batch.map((p) => this.fetchYearRecords(p)));
      batchResults.forEach((rows, idx) => {
        const fy = batch[idx].fiscal_year;
        replaceYearInMap(fy, rows);
        loadedYears.push(fy);
        void flowCache.setYear(fy, rows);
      });
      onChunk(toDomainCollections(), {
        loadedYears: [...loadedYears],
        allYears,
        isComplete: i + 3 >= remaining.length
      });
    }

    return toDomainCollections();
  }

  private async fetchYearRecords(part: FiscalYearIndex): Promise<UnifiedFlowRecord[]> {
    const res = await this.callGasProxy<{ records: UnifiedFlowRecord[] }>('fetchYearRecords', {
      fiscalYear: part.fiscal_year,
      sheetId: part.sheet_id
    });
    return res.records || [];
  }

  // --------------------------------------------------------------------------
  // 4. File Upload + Auto-Rename ([DocNo]_[YYYY-MM-DD].[ext]) + Year Folder
  // --------------------------------------------------------------------------
  async uploadFileToYearPartition(
    file: Blob,
    rawFileName: string,
    docNo: string,
    billDate?: string,
    sequence = 1,
    folderCategory?: 'attachment' | 'slip' | 'logo'
  ): Promise<FlowAttachmentMeta> {
    const normalizedBillDate = normalizeToIsoYmd(billDate);
    const fiscalYear = extractFiscalYearFromDate(normalizedBillDate);

    const safeDocNo = (docNo || 'DOC').trim().replace(/[^a-zA-Z0-9_-]/g, '-');
    const ext = rawFileName.includes('.') ? rawFileName.split('.').pop()!.toLowerCase() : 'bin';
    const seqSuffix = sequence > 1 ? `_${String(sequence).padStart(2, '0')}` : '';
    const standardName = `${safeDocNo}_${normalizedBillDate}${seqSuffix}.${ext}`;

    const arr = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < arr.byteLength; i += chunkSize) {
      binary += String.fromCharCode(...arr.subarray(i, i + chunkSize));
    }
    const base64 = btoa(binary);

    const res = await this.callGasProxy<{ fileId: string; webViewLink: string; standardName: string }>(
      'uploadAttachment',
      {
        fileName: standardName,
        mimeType: file.type || 'application/octet-stream',
        base64,
        docNo,
        billDate: normalizedBillDate,
        fiscalYear,
        folderCategory: folderCategory || 'attachment'
      }
    );

    return {
      drive_file_id: res.fileId,
      standard_name: res.standardName || standardName,
      direct_url: res.webViewLink,
      bill_date: normalizedBillDate,
      fiscal_year: fiscalYear,
      mime_type: file.type || 'application/octet-stream',
      size: file.size
    };
  }

  async deleteAttachmentFromDrive(fileId: string): Promise<boolean> {
    if (!fileId || !(await isWorkspaceReady())) return false;
    try {
      const res = await this.callGasProxy<{ ok: boolean }>('deleteAttachment', { fileId });
      return Boolean(res?.ok);
    } catch {
      return false;
    }
  }

  private sanitizeSnapshotForAudit(obj: unknown): string {
    try {
      return JSON.stringify(obj, (_key, val) => {
        if (typeof val === 'string' && val.startsWith('data:') && val.length > 500) {
          return '[local-file-data]';
        }
        return val;
      });
    } catch {
      return '';
    }
  }

  private async appendLocalAuditLog(entry: Omit<AuditLogEntry, 'logId' | 'timestamp' | 'actor' | 'actorRole'> & { actor?: string }): Promise<void> {
    try {
      const auth = this.getAuthContext();
      const existing = (await flowCache.getCollection<AuditLogEntry[]>('local_audit_logs')) || [];
      const nextEntry: AuditLogEntry = {
        logId: `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        actor: entry.actor || auth?.name || 'ผู้ใช้งานในระบบ',
        actorRole: auth?.role || 'admin',
        action: entry.action,
        module: entry.module,
        recordId: entry.recordId,
        fiscalYear: entry.fiscalYear,
        summary: entry.summary,
        beforeJson: entry.beforeJson,
        afterJson: entry.afterJson
      };
      await flowCache.setCollection('local_audit_logs', [nextEntry, ...existing].slice(0, 500));
    } catch {
      // ignore local audit write failures
    }
  }

  // --------------------------------------------------------------------------
  // 5. Targeted Write-Back (Upsert & Soft-Delete by fiscal_year + record_id)
  // --------------------------------------------------------------------------
  async upsertUnifiedRecord(
    record: UnifiedFlowRecord,
    options?: { skipVersionCheck?: boolean }
  ): Promise<UnifiedFlowRecord> {
    const ready = await isWorkspaceReady();
    if (!ready) {
      const cachedYear = (await flowCache.getYear(record.fiscal_year)) || [];
      const prev = cachedYear.find((r) => r.record_id === record.record_id);
      const nextVersion = (prev?.version || record.version || 0) + (prev ? 1 : 0);
      const nextRec: UnifiedFlowRecord = { ...record, version: Math.max(1, nextVersion), is_deleted: false };
      await flowCache.upsertLocalRecord(nextRec);
      this.versionMap.set(nextRec.record_id, nextRec.version);
      await this.appendLocalAuditLog({
        action: prev ? 'UPDATE' : 'CREATE',
        module: 'record',
        recordId: nextRec.record_id,
        fiscalYear: String(nextRec.fiscal_year),
        summary: `${prev ? 'แก้ไข' : 'สร้าง'}${nextRec.record_type === 'DISBURSEMENT' ? 'ใบขอตั้งเบิก' : 'รายการบัญชี'}: ${nextRec.doc_no || nextRec.description || nextRec.record_id}`,
        beforeJson: prev ? this.sanitizeSnapshotForAudit(prev) : '',
        afterJson: this.sanitizeSnapshotForAudit(nextRec)
      });
      return nextRec;
    }

    const expectedVersion = options?.skipVersionCheck ? undefined : this.versionMap.get(record.record_id);
    const res = await this.callGasProxy<{ record: UnifiedFlowRecord }>('upsertRecord', {
      record,
      expectedVersion
    });
    this.versionMap.set(res.record.record_id, res.record.version);
    await flowCache.upsertLocalRecord(res.record);
    return res.record;
  }

  async softDeleteRecord(
    recordId: string,
    fiscalYear: number,
    actor = 'System',
    options?: { skipVersionCheck?: boolean }
  ): Promise<void> {
    const ready = await isWorkspaceReady();
    if (ready) {
      const expectedVersion = options?.skipVersionCheck ? undefined : this.versionMap.get(recordId);
      await this.callGasProxy('softDeleteRecord', { recordId, fiscalYear, actor, expectedVersion });
      this.versionMap.delete(recordId);
      const cachedYear = (await flowCache.getYear(fiscalYear)) || [];
      await flowCache.setYear(
        fiscalYear,
        cachedYear.filter((r) => r.record_id !== recordId)
      );
      return;
    }

    const cachedYear = (await flowCache.getYear(fiscalYear)) || [];
    const target = cachedYear.find((r) => r.record_id === recordId);
    const nowIso = new Date().toISOString();
    const updatedYear = cachedYear.map((r) =>
      r.record_id === recordId
        ? { ...r, is_deleted: true, updated_at: nowIso, updated_by: actor }
        : r
    );
    await flowCache.setYear(fiscalYear, updatedYear);
    this.versionMap.delete(recordId);
    if (target) {
      await this.appendLocalAuditLog({
        actor,
        action: 'SOFT_DELETE',
        module: 'record',
        recordId,
        fiscalYear: String(fiscalYear),
        summary: `ย้ายลงถังขยะ: ${target.doc_no || target.description || recordId}`,
        beforeJson: this.sanitizeSnapshotForAudit(target),
        afterJson: ''
      });
    }
  }

  async atomicCommitRecords(operations: AtomicRecordOperation[]): Promise<void> {
    if (!operations || operations.length === 0) return;
    const ready = await isWorkspaceReady();
    if (!ready) {
      const auth = this.getAuthContext();
      const actor = auth?.name || 'System';
      const nowIso = new Date().toISOString();
      for (const op of operations) {
        if (op.type === 'softDelete') {
          const cachedYear = (await flowCache.getYear(op.fiscalYear)) || [];
          const target = cachedYear.find((r) => r.record_id === op.recordId);
          await flowCache.setYear(
            op.fiscalYear,
            cachedYear.map((r) =>
              r.record_id === op.recordId
                ? { ...r, is_deleted: true, updated_at: nowIso, updated_by: actor }
                : r
            )
          );
          if (target) {
            await this.appendLocalAuditLog({
              actor,
              action: 'SOFT_DELETE',
              module: 'record',
              recordId: op.recordId,
              fiscalYear: String(op.fiscalYear),
              summary: `ย้ายลงถังขยะ: ${target.doc_no || target.description || op.recordId}`,
              beforeJson: this.sanitizeSnapshotForAudit(target),
              afterJson: ''
            });
          }
        } else {
          const cachedYear = (await flowCache.getYear(op.record.fiscal_year)) || [];
          const prev = cachedYear.find((r) => r.record_id === op.record.record_id);
          const nextRec: UnifiedFlowRecord = { ...op.record, is_deleted: false };
          await flowCache.upsertLocalRecord(nextRec);
          await this.appendLocalAuditLog({
            actor,
            action: operations.length > 1 ? 'ATOMIC_TX' : prev ? 'UPDATE' : 'CREATE',
            module: 'record',
            recordId: nextRec.record_id,
            fiscalYear: String(nextRec.fiscal_year),
            summary: `${prev ? 'อัปเดต' : 'บันทึก'}รายการ: ${nextRec.doc_no || nextRec.description || nextRec.record_id}`,
            beforeJson: prev ? this.sanitizeSnapshotForAudit(prev) : '',
            afterJson: this.sanitizeSnapshotForAudit(nextRec)
          });
        }
      }
      return;
    }

    const gasOps = operations.map((op) => {
      if (op.type === 'softDelete') {
        return {
          type: 'softDelete',
          recordId: op.recordId,
          fiscalYear: op.fiscalYear,
          expectedVersion: op.skipVersionCheck ? undefined : this.versionMap.get(op.recordId)
        };
      }
      return {
        type: 'upsert',
        record: op.record,
        expectedVersion: op.skipVersionCheck ? undefined : this.versionMap.get(op.record.record_id)
      };
    });

    const res = await this.callGasProxy<{
      ok: boolean;
      results: Array<{ type: 'upsert'; record: UnifiedFlowRecord } | { type: 'softDelete'; recordId: string; fiscalYear: number }>;
    }>('atomicCommitRecords', { operations: gasOps });

    for (const item of res?.results || []) {
      if (item.type === 'softDelete') {
        this.versionMap.delete(item.recordId);
        const cachedYear = (await flowCache.getYear(item.fiscalYear)) || [];
        await flowCache.setYear(item.fiscalYear, cachedYear.filter((r) => r.record_id !== item.recordId));
      } else if (item.type === 'upsert' && item.record) {
        this.versionMap.set(item.record.record_id, item.record.version);
        await flowCache.upsertLocalRecord(item.record);
      }
    }
  }

  async restoreUnifiedRecord(recordId: string, fiscalYear: number): Promise<void> {
    if (await isWorkspaceReady()) {
      await this.callGasProxy('restoreRecord', { recordId, fiscalYear });
      return;
    }
    const nowIso = new Date().toISOString();
    const cachedYear = (await flowCache.getYear(fiscalYear)) || [];
    const target = cachedYear.find((r) => r.record_id === recordId);
    if (target) {
      await flowCache.setYear(
        fiscalYear,
        cachedYear.map((r) =>
          r.record_id === recordId ? { ...r, is_deleted: false, updated_at: nowIso } : r
        )
      );
      await this.appendLocalAuditLog({
        action: 'RESTORE',
        module: 'record',
        recordId,
        fiscalYear: String(fiscalYear),
        summary: `กู้คืนเอกสาร: ${target.doc_no || target.description || recordId}`,
        beforeJson: '',
        afterJson: this.sanitizeSnapshotForAudit(target)
      });
    }
  }

  async purgeUnifiedRecord(recordId: string, fiscalYear: number): Promise<void> {
    if (await isWorkspaceReady()) {
      await this.callGasProxy('purgeRecord', { recordId, fiscalYear });
      return;
    }
    const cachedYear = (await flowCache.getYear(fiscalYear)) || [];
    const target = cachedYear.find((r) => r.record_id === recordId);
    await flowCache.setYear(fiscalYear, cachedYear.filter((r) => r.record_id !== recordId));
    if (target) {
      await this.appendLocalAuditLog({
        action: 'PURGE',
        module: 'record',
        recordId,
        fiscalYear: String(fiscalYear),
        summary: `ลบเอกสารออกจากเครื่องถาวร: ${target.doc_no || target.description || recordId}`,
        beforeJson: this.sanitizeSnapshotForAudit(target),
        afterJson: ''
      });
    }
  }

  async batchUpsertUnifiedRecords(records: UnifiedFlowRecord[]): Promise<void> {
    if (records.length === 0) return;
    const ready = await isWorkspaceReady();
    if (ready) {
      // Chunk requests cleanly (50 records per batch) to avoid GAS payload/timeout limits
      const CHUNK_SIZE = 50;
      for (let i = 0; i < records.length; i += CHUNK_SIZE) {
        const chunk = records.slice(i, i + CHUNK_SIZE);
        await this.callGasProxy('batchUpsertRecords', { records: chunk });
      }
    }
    for (const r of records) {
      await flowCache.upsertLocalRecord(r);
    }
    if (!ready) {
      await this.appendLocalAuditLog({
        action: 'BATCH_UPSERT',
        module: 'record',
        recordId: records[0]?.record_id || 'batch',
        fiscalYear: String(records[0]?.fiscal_year || new Date().getFullYear()),
        summary: `นำเข้าข้อมูลจำนวน ${records.length} รายการลงในระบบ`,
        beforeJson: '',
        afterJson: ''
      });
    }
  }

  // --------------------------------------------------------------------------
  // 6. Todo Tasks, Master Data (Hybrid Rows), and App Users in BTC_Flow_Master_Index
  // --------------------------------------------------------------------------
  async fetchTodoTasks(): Promise<TodoTask[]> {
    if (!(await isWorkspaceReady())) {
      return (await flowCache.getCollection<TodoTask[]>('todo_tasks')) || [];
    }
    const res = await this.callGasProxy<{ tasks: TodoTask[]; revisions?: Record<string, string> }>('fetchTodoTasks');
    const tasks = res.tasks || [];
    this.todoRevisions.clear();
    if (res.revisions) {
      Object.entries(res.revisions).forEach(([id, rev]) => {
        if (typeof rev === 'string' && rev) this.todoRevisions.set(id, rev);
      });
    }
    await flowCache.setCollection('todo_tasks', tasks);
    return tasks;
  }

  async upsertTodoTask(task: TodoTask): Promise<void> {
    if (await isWorkspaceReady()) {
      const expectedUpdatedAt = this.todoRevisions.get(task.id);
      const res = await this.callGasProxy<{ ok?: boolean; updatedAt?: string }>('upsertTodoTask', {
        task,
        expectedUpdatedAt
      });
      if (res?.updatedAt) {
        this.todoRevisions.set(task.id, res.updatedAt);
      }
    }
    const existing = (await flowCache.getCollection<TodoTask[]>('todo_tasks')) || [];
    const idx = existing.findIndex((t) => t.id === task.id);
    const next = idx >= 0 ? existing.map((t) => (t.id === task.id ? task : t)) : [task, ...existing];
    await flowCache.setCollection('todo_tasks', next);
  }

  async deleteTodoTask(id: string): Promise<void> {
    if (await isWorkspaceReady()) {
      await this.callGasProxy('deleteTodoTask', { id });
      this.todoRevisions.delete(id);
      const existing = (await flowCache.getCollection<TodoTask[]>('todo_tasks')) || [];
      await flowCache.setCollection('todo_tasks', existing.filter((t) => t.id !== id));
      return;
    }
    this.todoRevisions.delete(id);
    const existing = (await flowCache.getCollection<TodoTask[]>('todo_tasks')) || [];
    const target = existing.find((t) => t.id === id);
    await flowCache.setCollection('todo_tasks', existing.filter((t) => t.id !== id));
    if (target) {
      const trashTodos = (await flowCache.getCollection<Array<TodoTask & { deletedAt: string; deletedBy: string }>>('local_trash_todos')) || [];
      const auth = this.getAuthContext();
      await flowCache.setCollection('local_trash_todos', [
        { ...target, deletedAt: new Date().toISOString(), deletedBy: auth?.name || 'System' },
        ...trashTodos.filter((t) => t.id !== id)
      ]);
      await this.appendLocalAuditLog({
        action: 'SOFT_DELETE',
        module: 'todo',
        recordId: id,
        fiscalYear: String(new Date().getFullYear()),
        summary: `ย้ายแผนรายจ่าย/รายรับลงถังขยะ: ${target.title}`,
        beforeJson: this.sanitizeSnapshotForAudit(target),
        afterJson: ''
      });
    }
  }

  async restoreTodoTask(id: string): Promise<void> {
    if (await isWorkspaceReady()) {
      await this.callGasProxy('restoreTodoTask', { id });
      return;
    }
    const trashTodos = (await flowCache.getCollection<Array<TodoTask & { deletedAt?: string; deletedBy?: string }>>('local_trash_todos')) || [];
    const target = trashTodos.find((t) => t.id === id);
    if (target) {
      const { deletedAt: _dAt, deletedBy: _dBy, ...cleanTask } = target;
      const existing = (await flowCache.getCollection<TodoTask[]>('todo_tasks')) || [];
      await flowCache.setCollection('todo_tasks', [cleanTask, ...existing.filter((t) => t.id !== id)]);
      await flowCache.setCollection('local_trash_todos', trashTodos.filter((t) => t.id !== id));
      await this.appendLocalAuditLog({
        action: 'RESTORE',
        module: 'todo',
        recordId: id,
        fiscalYear: String(new Date().getFullYear()),
        summary: `กู้คืนแผนรายจ่าย/รายรับ: ${target.title}`,
        beforeJson: '',
        afterJson: this.sanitizeSnapshotForAudit(cleanTask)
      });
    }
  }

  async purgeTodoTask(id: string): Promise<void> {
    if (await isWorkspaceReady()) {
      await this.callGasProxy('purgeTodoTask', { id });
      return;
    }
    const trashTodos = (await flowCache.getCollection<Array<TodoTask & { deletedAt?: string; deletedBy?: string }>>('local_trash_todos')) || [];
    const target = trashTodos.find((t) => t.id === id);
    await flowCache.setCollection('local_trash_todos', trashTodos.filter((t) => t.id !== id));
    if (target) {
      await this.appendLocalAuditLog({
        action: 'PURGE',
        module: 'todo',
        recordId: id,
        fiscalYear: String(new Date().getFullYear()),
        summary: `ลบแผนรายจ่าย/รายรับถาวร: ${target.title}`,
        beforeJson: this.sanitizeSnapshotForAudit(target),
        afterJson: ''
      });
    }
  }

  async fetchMasterData(): Promise<Partial<MasterDataStore> | null> {
    if (!(await isWorkspaceReady())) {
      return await flowCache.getCollection<MasterDataStore>('master_data');
    }
    const res = await this.callGasProxy<{
      masterData: Record<string, any> | null;
      revisions?: Record<string, string>;
      itemRevisions?: Record<string, string>;
      mode?: string;
    }>('fetchMasterData');
    const raw = res.masterData;
    if (!raw || typeof raw !== 'object' || Object.keys(raw).length === 0) {
      this.masterDataRevisions = {};
      this.masterItemRevisions.clear();
      return null;
    }

    const categories: (keyof MasterDataStore)[] = ['companies', 'projects', 'bankAccounts', 'payees', 'expenseCategories'];
    const reassembled: Partial<MasterDataStore> = {};

    this.masterItemRevisions.clear();
    if (res.itemRevisions && typeof res.itemRevisions === 'object') {
      Object.entries(res.itemRevisions).forEach(([k, v]) => {
        if (typeof v === 'string' && v) this.masterItemRevisions.set(k, v);
      });
    }

    for (const cat of categories) {
      if (res.revisions && typeof res.revisions[cat] === 'string') {
        this.masterDataRevisions[cat] = res.revisions[cat];
      } else {
        delete this.masterDataRevisions[cat];
      }

      const entry = raw[cat];
      if (!entry) continue;

      if (
        typeof entry === 'object' &&
        !Array.isArray(entry) &&
        entry.__chunked === true &&
        typeof entry.chunkCount === 'number'
      ) {
        const merged: any[] = [];
        for (let i = 0; i < entry.chunkCount; i++) {
          const part = raw[`${cat}__chunk_${i}`];
          if (Array.isArray(part)) {
            merged.push(...part);
          }
        }
        (reassembled as any)[cat] = merged;
      } else if (Array.isArray(entry)) {
        (reassembled as any)[cat] = entry;
      }
    }

    return Object.keys(reassembled).length > 0 ? reassembled : null;
  }

  async upsertMasterDataItem<K extends keyof MasterDataStore, T extends MasterDataStore[K][number]>(
    category: K,
    item: T,
    options?: { skipRevisionCheck?: boolean }
  ): Promise<{ success: boolean; conflict?: boolean; item?: T; error?: string }> {
    if (!(await isWorkspaceReady())) {
      return { success: true, item };
    }
    try {
      const key = `${String(category)}::${item.id}`;
      const expectedUpdatedAt = options?.skipRevisionCheck ? undefined : this.masterItemRevisions.get(key);
      const res = await this.callGasProxy<{ ok?: boolean; item?: T; updatedAt?: string }>('upsertMasterDataItem', {
        category,
        item,
        expectedUpdatedAt
      });
      if (res?.updatedAt) {
        this.masterItemRevisions.set(key, res.updatedAt);
        this.masterDataRevisions[category] = res.updatedAt;
      }
      return { success: true, item: res?.item || item };
    } catch (err: any) {
      const msg = err?.message || 'ไม่สามารถบันทึกลง Google Sheets กลางได้';
      return {
        success: false,
        conflict: msg.includes('MASTER_DATA_CONFLICT'),
        error: msg
      };
    }
  }

  async batchUpsertMasterDataItems<K extends keyof MasterDataStore, T extends MasterDataStore[K][number]>(
    category: K,
    items: T[]
  ): Promise<{ success: boolean; conflict?: boolean; inserted?: number; updated?: number; error?: string }> {
    if (items.length === 0 || !(await isWorkspaceReady())) {
      return { success: true, inserted: 0, updated: 0 };
    }
    try {
      const CHUNK_SIZE = 200;
      let totalInserted = 0;
      let totalUpdated = 0;

      for (let i = 0; i < items.length; i += CHUNK_SIZE) {
        const chunk = items.slice(i, i + CHUNK_SIZE);
        const res = await this.callGasProxy<{
          ok?: boolean;
          inserted?: number;
          updated?: number;
          updatedAt?: string;
          itemRevisions?: Record<string, string>;
        }>('batchUpsertMasterDataItems', {
          category,
          items: chunk
        });
        totalInserted += Number(res?.inserted || 0);
        totalUpdated += Number(res?.updated || 0);
        if (res?.updatedAt) {
          this.masterDataRevisions[category] = res.updatedAt;
        }
        if (res?.itemRevisions) {
          Object.entries(res.itemRevisions).forEach(([k, v]) => {
            if (typeof v === 'string' && v) this.masterItemRevisions.set(k, v);
          });
        }
      }

      return { success: true, inserted: totalInserted, updated: totalUpdated };
    } catch (err: any) {
      const msg = err?.message || 'ไม่สามารถบันทึกข้อมูลแบบกลุ่มลง Google Sheets กลางได้';
      return {
        success: false,
        conflict: msg.includes('MASTER_DATA_CONFLICT'),
        error: msg
      };
    }
  }

  async deleteMasterDataItem<K extends keyof MasterDataStore>(
    category: K,
    recordId: string,
    options?: { skipRevisionCheck?: boolean }
  ): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
    if (!(await isWorkspaceReady())) {
      return { success: true };
    }
    try {
      const key = `${String(category)}::${recordId}`;
      const expectedUpdatedAt = options?.skipRevisionCheck ? undefined : this.masterItemRevisions.get(key);
      const res = await this.callGasProxy<{ ok?: boolean; updatedAt?: string }>('deleteMasterDataItem', {
        category,
        recordId,
        expectedUpdatedAt
      });
      this.masterItemRevisions.delete(key);
      if (res?.updatedAt) {
        this.masterDataRevisions[category] = res.updatedAt;
      }
      return { success: true };
    } catch (err: any) {
      const msg = err?.message || 'ไม่สามารถลบข้อมูลใน Google Sheets กลางได้';
      return {
        success: false,
        conflict: msg.includes('MASTER_DATA_CONFLICT'),
        error: msg
      };
    }
  }

  async batchDeleteMasterDataItems<K extends keyof MasterDataStore>(
    category: K,
    recordIds: string[]
  ): Promise<{ success: boolean; deleted?: number; skipped?: string[]; error?: string }> {
    if (recordIds.length === 0 || !(await isWorkspaceReady())) {
      return { success: true, deleted: recordIds.length };
    }
    try {
      const res = await this.callGasProxy<{ ok?: boolean; deleted?: number; skipped?: string[] }>('batchDeleteMasterDataItems', {
        category,
        recordIds
      });
      recordIds.forEach((id) => this.masterItemRevisions.delete(`${String(category)}::${id}`));
      return { success: true, deleted: res?.deleted ?? recordIds.length, skipped: res?.skipped };
    } catch (err: any) {
      return { success: false, error: err?.message || 'ไม่สามารถลบข้อมูลแบบกลุ่มได้' };
    }
  }

  async restoreMasterDataItem<K extends keyof MasterDataStore>(
    category: K,
    recordId: string
  ): Promise<{ success: boolean; error?: string }> {
    if (!(await isWorkspaceReady())) return { success: true };
    try {
      await this.callGasProxy('restoreMasterDataItem', { category, recordId });
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'ไม่สามารถกู้คืนข้อมูลได้' };
    }
  }

  async purgeMasterDataItem<K extends keyof MasterDataStore>(
    category: K,
    recordId: string
  ): Promise<{ success: boolean; error?: string }> {
    if (!(await isWorkspaceReady())) return { success: true };
    try {
      await this.callGasProxy('purgeMasterDataItem', { category, recordId });
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'ไม่สามารถลบถาวรได้' };
    }
  }

  async fetchTrashItems(): Promise<TrashItemEntry[]> {
    if (!(await isWorkspaceReady())) {
      const allRecords = await flowCache.getAllCachedYears();
      const recordTrash: TrashItemEntry[] = allRecords
        .filter((rec) => rec.is_deleted)
        .map((rec) => ({
          module: 'record' as const,
          subType: rec.record_type,
          recordId: rec.record_id,
          fiscalYear: rec.fiscal_year,
          code: rec.doc_no || rec.ref_doc_no || '',
          title: rec.description || rec.payee_name || rec.doc_no || rec.record_id,
          subtitle: [
            rec.payee_name || '',
            rec.net_amount ? `${rec.net_amount.toLocaleString('th-TH')} บาท` : ''
          ].filter(Boolean).join(' · '),
          deletedBy: rec.updated_by || 'System',
          deletedAt: rec.updated_at || rec.created_at
        }));

      const trashTodos = (await flowCache.getCollection<Array<TodoTask & { deletedAt?: string; deletedBy?: string }>>('local_trash_todos')) || [];
      const todoTrash: TrashItemEntry[] = trashTodos.map((t) => ({
        module: 'todo' as const,
        subType: t.type || 'expense',
        recordId: t.id,
        code: '',
        title: t.title,
        subtitle: t.amount ? `${t.amount.toLocaleString('th-TH')} บาท · กำหนด ${t.dueDate || '-'}` : `กำหนด ${t.dueDate || '-'}`,
        deletedBy: t.deletedBy || 'System',
        deletedAt: t.deletedAt || t.createdAt
      }));

      return [...recordTrash, ...todoTrash].sort((a, b) =>
        String(b.deletedAt || '').localeCompare(String(a.deletedAt || ''))
      );
    }
    const res = await this.callGasProxy<{ items: TrashItemEntry[] }>('fetchTrash');
    return res.items || [];
  }

  async fetchAuditLogs(limit = 200): Promise<{ logs: AuditLogEntry[]; totalRows?: number }> {
    if (!(await isWorkspaceReady())) {
      const logs = (await flowCache.getCollection<AuditLogEntry[]>('local_audit_logs')) || [];
      return { logs: logs.slice(0, limit), totalRows: logs.length };
    }
    const res = await this.callGasProxy<{ logs: AuditLogEntry[]; totalRows?: number }>('fetchAuditLogs', { limit });
    return { logs: res.logs || [], totalRows: res.totalRows };
  }

  async upsertMasterDataCategory<K extends keyof MasterDataStore>(
    category: K,
    value: MasterDataStore[K],
    options?: { skipRevisionCheck?: boolean }
  ): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
    if (!(await isWorkspaceReady())) {
      return { success: true };
    }
    try {
      const expectedUpdatedAt = options?.skipRevisionCheck
        ? undefined
        : this.masterDataRevisions[category];

      const res = await this.callGasProxy<{ ok?: boolean; updatedAt?: string }>('upsertMasterDataCategory', {
        category,
        value,
        expectedUpdatedAt
      });
      if (res?.updatedAt) {
        this.masterDataRevisions[category] = res.updatedAt;
      }
      return { success: true };
    } catch (err: any) {
      const msg = err?.message || 'ไม่สามารถบันทึกลง Google Sheets กลางได้';
      return {
        success: false,
        conflict: msg.includes('MASTER_DATA_CONFLICT'),
        error: msg
      };
    }
  }

  async fetchAppUsers(): Promise<AppUser[] | null> {
    if (!(await isWorkspaceReady())) {
      return await flowCache.getCollection<AppUser[]>('app_users');
    }
    const res = await this.callGasProxy<{ users: AppUser[] }>('fetchAppUsers');
    const users = res.users || [];
    await flowCache.setCollection('app_users', users);
    return users;
  }

  async upsertAppUser(user: AppUser): Promise<void> {
    if (await isWorkspaceReady()) {
      await this.callGasProxy('upsertAppUser', { user });
    }
    const existing = (await flowCache.getCollection<AppUser[]>('app_users')) || [];
    const idx = existing.findIndex((u) => u.id === user.id);
    const next = idx >= 0 ? existing.map((u) => (u.id === user.id ? user : u)) : [user, ...existing];
    await flowCache.setCollection('app_users', next);
  }

  async deleteAppUser(id: string): Promise<void> {
    if (await isWorkspaceReady()) {
      await this.callGasProxy('deleteAppUser', { id });
    }
    const existing = (await flowCache.getCollection<AppUser[]>('app_users')) || [];
    await flowCache.setCollection('app_users', existing.filter((u) => u.id !== id));
  }

  async restoreAppUser(id: string): Promise<void> {
    if (await isWorkspaceReady()) {
      await this.callGasProxy('restoreAppUser', { id });
    }
  }

  async purgeAppUser(id: string): Promise<void> {
    if (await isWorkspaceReady()) {
      await this.callGasProxy('purgeAppUser', { id });
    }
  }

  async keepOnlySingleAdmin(adminUser: AppUser): Promise<{ success: boolean; error?: string }> {
    await flowCache.setCollection('app_users', [adminUser]);
    if (!(await isWorkspaceReady())) {
      return { success: true };
    }
    try {
      await this.callGasProxy('keepOnlySingleAdmin', { adminUser });
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'ไม่สามารถล้างรายชื่อผู้ใช้ใน Google Sheets กลางได้' };
    }
  }

  async clearAllBusinessData(): Promise<{ success: boolean; error?: string }> {
    const cachedMaster = await flowCache.getCollection<MasterDataStore>('master_data');
    const cachedUsers = await flowCache.getCollection<AppUser[]>('app_users');
    await flowCache.clearAll();
    if (cachedMaster) await flowCache.setCollection('master_data', cachedMaster);
    if (cachedUsers) await flowCache.setCollection('app_users', cachedUsers);
    if (!(await isWorkspaceReady())) {
      return { success: true };
    }
    try {
      await this.callGasProxy('clearAllBusinessData');
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'ไม่สามารถล้างข้อมูลใน Google Sheets กลางได้' };
    }
  }
}

export const btcFlowWorkspace = new BtcFlowWorkspaceService();
