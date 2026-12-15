import { useEffect, useState } from 'react';
import type { Disbursement, MasterDataStore } from '../systems/finance/types';
import type {
  Merchant,
  Project,
  Receipt,
  Disbursement as FuelDisbursement,
} from '../systems/fuel/types';
import type {
  BillingAuditDoc,
  DeliveryOrder,
  Project as ProcurementProject,
} from '../systems/procurement/types/procurement';
import {
  mergeBillingHandoffMasterData,
  type BillingHandoffSnapshot,
  publishFuelHandoff,
  type FuelHandoffInput,
  getPendingFuelHandoffsUnified,
} from './billingToDisbursement';
import { getCentralMasterDataStore } from './sharedMasterData';

const STORAGE_KEY = 'btc_swiftflow_fuel_handoffs_v1';
const FUEL_WORKSPACE_KEY = 'btc_fuel_workspace_v1';
const PROCUREMENT_WORKSPACE_KEY = 'conmat_control_workspace_v2';
const CROSS_LINKS_KEY = 'btc_swiftflow_cross_links_v1';
const FUEL_SYNC_EVENT = 'btc-swiftflow:fuel-workspace-updated';
const PROCUREMENT_SYNC_EVENT = 'btc-swiftflow:procurement-workspace-updated';
const CROSS_LINKS_EVENT = 'btc-swiftflow:cross-links-updated';

export const FUEL_HANDOFF_EVENT = 'btc-swiftflow:fuel-handoffs-updated';
export const FUEL_DO_ID_PREFIX = 'fuel-rec:';

export function makeFuelDoId(receiptId: string): string {
  return `${FUEL_DO_ID_PREFIX}${receiptId}`;
}

export function parseFuelDoId(doId: string): string | null {
  return doId.startsWith(FUEL_DO_ID_PREFIX) ? doId.slice(FUEL_DO_ID_PREFIX.length) : null;
}

export interface FuelHandoffSnapshot {
  id: string;
  status: 'pending' | 'linked';
  sourceType: 'receipt' | 'disbursement';
  sourceDocumentId: string;
  sourceDocumentNo: string;
  billDate: string;
  dueDate: string;
  project: {
    id: string;
    code: string;
    name: string;
    companyCode: string;
    companyName: string;
  };
  company: {
    id: string;
    code: string;
    name: string;
    taxId: string;
    address: string;
    phone?: string;
    isActive: boolean;
  };
  supplier: {
    id?: string;
    name: string;
    taxId?: string;
    branch?: string;
    address?: string;
    phone?: string;
    bankName?: string;
    bankBranch?: string;
    accountNo?: string;
    accountName?: string;
  };
  totalPreVat: number;
  vatAmount: number;
  whtAmount: number;
  totalNet: number;
  remarks: string;
  createdAt: string;
  linkedDisbursementId?: string;
}

function normalizeDate(value?: string): string {
  const trimmed = (value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function readHandoffs(): FuelHandoffSnapshot[] {
  if (typeof window === 'undefined') return [];
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error();
    return parsed as FuelHandoffSnapshot[];
  } catch {
    throw new Error('คิวส่งต่อจากน้ำมันเสียหาย ไม่สามารถอ่านข้อมูลได้');
  }
}

function writeHandoffs(handoffs: FuelHandoffSnapshot[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(handoffs));
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ';
    throw new Error(`บันทึกคิวส่งต่อจากน้ำมันไม่สำเร็จ: ${detail}`);
  }
  window.dispatchEvent(new Event(FUEL_HANDOFF_EVENT));
}

function purgePendingLegacyFuelHandoffs(): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readHandoffs();
    const linkedOnly = current.filter((h) => h.status === 'linked');
    if (linkedOnly.length !== current.length) {
      writeHandoffs(linkedOnly);
    }
  } catch {
    // ignore storage errors cleanly
  }
}

export function publishFuelReceiptHandoff(
  record: Receipt,
  project?: Project,
  merchant?: Merchant
): void {
  if (!project || !merchant) {
    purgePendingLegacyFuelHandoffs();
    return;
  }
  const projectName = project['ชื่อโครงการ/ไซต์งาน'] || '';
  const input: FuelHandoffInput = {
    sourceType: 'fuel_receipt',
    sourceDocumentId: record.IDรายการ,
    sourceDocumentNo: record.เลขที่ใบส่งสินค้า || record.IDรายการ,
    billDate: normalizeDate(record.วันที่รับเข้า),
    dueDate: normalizeDate(record.วันที่รับเข้า),
    project: {
      id: project.sourceId || record.IDรายการ,
      code: project.รหัสโครงการ || '',
      name: projectName,
      companyCode: project.companyCode || '',
      companyName: project.companyName || '',
    },
    company: {
      id: '',
      code: project.companyCode || '',
      name: project.companyName || '',
      taxId: '',
      address: '',
      isActive: true,
    },
    supplier: {
      name: (record.ร้านค้า || '').trim() || 'ผู้จำหน่ายน้ำมัน',
      taxId: undefined,
      address: undefined,
      bankName: undefined,
      bankBranch: undefined,
      accountNo: undefined,
      accountName: undefined,
    },
    totalPreVat: round2(Number(record.จำนวนที่ซื้อ || 0) * Number(record.ราคา || 0)),
    vatAmount: 0,
    whtAmount: 0,
    totalNet: Number(record.มูลค่ารวม || 0),
    remarks: (record.หมายเหตุ || '').trim() || `ส่งต่อจากใบรับน้ำมัน ${record.IDรายการ}`,
  };
  publishFuelHandoff(input);
}

export function publishFuelDisbursementHandoff(
  record: FuelDisbursement,
  project?: Project
): void {
  if (!project) {
    purgePendingLegacyFuelHandoffs();
    return;
  }
  const projectName = project['ชื่อโครงการ/ไซต์งาน'] || '';
  const input: FuelHandoffInput = {
    sourceType: 'fuel_disbursement',
    sourceDocumentId: record.IDรายการ,
    sourceDocumentNo: record.IDรายการ,
    billDate: normalizeDate(record.วันที่),
    dueDate: normalizeDate(record.วันที่),
    project: {
      id: project.sourceId || record.IDรายการ,
      code: project.รหัสโครงการ || '',
      name: projectName,
      companyCode: project.companyCode || '',
      companyName: project.companyName || '',
    },
    company: {
      id: '',
      code: project.companyCode || '',
      name: project.companyName || '',
      taxId: '',
      address: '',
      isActive: true,
    },
    supplier: {
      name: (record['ผู้เบิก/คนขับ'] || '').trim() || 'ผู้จำหน่ายน้ำมัน',
      taxId: undefined,
      address: undefined,
      bankName: undefined,
      bankBranch: undefined,
      accountNo: undefined,
      accountName: undefined,
    },
    totalPreVat: Number(record.มูลค่ารวม || 0),
    vatAmount: 0,
    whtAmount: 0,
    totalNet: Number(record.มูลค่ารวม || 0),
    remarks: (record.หมายเหตุ || '').trim() || `ส่งต่อจากใบเบิกน้ำมัน ${record.IDรายการ}`,
  };
  publishFuelHandoff(input);
}

export function getPendingFuelHandoffs(): FuelHandoffSnapshot[] {
  const unified = getPendingFuelHandoffsUnified('live');
  return unified.map((h) => ({
    id: h.id,
    status: h.status,
    sourceType: h.sourceType === 'fuel_disbursement' ? 'disbursement' : 'receipt',
    sourceDocumentId: h.sourceDocumentId,
    sourceDocumentNo: h.sourceDocumentNo,
    billDate: h.billDate,
    dueDate: h.dueDate,
    project: {
      id: h.project.id,
      code: h.project.code,
      name: h.project.name,
      companyCode: h.project.companyId || '',
      companyName: '',
    },
    company: {
      id: h.company.id,
      code: h.company.code,
      name: h.company.name,
      taxId: h.company.taxId,
      address: h.company.address,
      phone: h.company.phone,
      isActive: h.company.isActive,
    },
    supplier: {
      id: h.supplier.id,
      name: h.supplier.name,
      taxId: h.supplier.taxId,
      branch: h.supplier.branch,
      address: h.supplier.address,
      bankName: h.supplier.bankName,
      bankBranch: h.supplier.bankBranch,
      accountNo: h.supplier.accountNo,
      accountName: h.supplier.accountName,
    },
    totalPreVat: h.totalPreVat,
    vatAmount: h.vatAmount,
    whtAmount: h.whtAmount,
    totalNet: h.totalNet,
    remarks: h.remarks,
    createdAt: h.createdAt,
    linkedDisbursementId: h.linkedDisbursementId,
  }));
}

export function getAllFuelHandoffs(): FuelHandoffSnapshot[] {
  return readHandoffs();
}

export function markFuelHandoffLinked(sourceDocumentId: string, dbmId: string): void {
  const current = readHandoffs();
  const id = `fuel:${sourceDocumentId}`;
  const index = current.findIndex((handoff) => handoff.id === id);
  if (index < 0) return;

  current[index] = {
    ...current[index],
    status: 'linked',
    linkedDisbursementId: dbmId,
  };
  writeHandoffs(current);
}

export function reopenFuelHandoff(sourceDocumentId: string): void {
  const current = readHandoffs();
  const id = `fuel:${sourceDocumentId}`;
  const index = current.findIndex((handoff) => handoff.id === id);
  if (index < 0) return;

  writeHandoffs(current.filter((handoff) => handoff.id !== id));
}

export function retractFuelHandoff(sourceDocumentId: string): void {
  const current = readHandoffs();
  const id = `fuel:${sourceDocumentId}`;
  const existing = current.find((handoff) => handoff.id === id);
  if (!existing || existing.status === 'linked') return;

  writeHandoffs(current.filter((handoff) => handoff.id !== id));
}

interface StoredFuelWorkspace {
  receipts?: Receipt[];
  projects?: Project[];
}

function readFuelWorkspaceRaw(): StoredFuelWorkspace {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(FUEL_WORKSPACE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as StoredFuelWorkspace) : {};
  } catch {
    return {};
  }
}

function resolveFallbackPrimaryProjectId(allProjects: ProcurementProject[]): string {
  const active = allProjects.find((p) => p.status !== 'ปิดโครงการ');
  return active?.id || allProjects[0]?.id || '';
}

export function resolveProcurementProjectIdForFuelProject(
  fuelProjectName: string | undefined,
  allProjects: ProcurementProject[],
  fuelProjects: Project[] = [],
  options: { allowFallbackToFirstActive?: boolean } = {}
): string {
  if (allProjects.length === 0) return '';
  const needle = (fuelProjectName || '').trim().toLowerCase();
  if (needle) {
    const direct = allProjects.find(
      (p) =>
        p.name.trim().toLowerCase() === needle ||
        p.code.trim().toLowerCase() === needle ||
        p.id.trim().toLowerCase() === needle
    );
    if (direct) return direct.id;

    const matchedFuelProj = fuelProjects.find(
      (fp) =>
        (fp['ชื่อโครงการ/ไซต์งาน'] || '').trim().toLowerCase() === needle ||
        (fp.รหัสโครงการ || '').trim().toLowerCase() === needle
    );
    if (matchedFuelProj?.sourceId) {
      const bySourceId = allProjects.find((p) => p.id === matchedFuelProj.sourceId);
      if (bySourceId) return bySourceId.id;
    }
    if (matchedFuelProj?.รหัสโครงการ) {
      const codeNeedle = matchedFuelProj.รหัสโครงการ.trim().toLowerCase();
      const byCode = allProjects.find((p) => p.code.trim().toLowerCase() === codeNeedle);
      if (byCode) return byCode.id;
    }
  }
  return options.allowFallbackToFirstActive === false
    ? ''
    : resolveFallbackPrimaryProjectId(allProjects);
}

export function loadApprovedFuelReceiptsAsDos(
  project: ProcurementProject,
  billingDocs: BillingAuditDoc[],
  allProjects: ProcurementProject[] = [project]
): DeliveryOrder[] {
  const fuelDb = readFuelWorkspaceRaw();
  const receipts = Array.isArray(fuelDb.receipts) ? fuelDb.receipts : [];
  const fuelProjects = Array.isArray(fuelDb.projects) ? fuelDb.projects : [];
  const projectList = allProjects.length > 0 ? allProjects : [project];

  const billByDoId = new Map<string, BillingAuditDoc>();
  billingDocs.forEach((b) => {
    if (b.billingLeg !== 'material') return;
    (b.deliveryOrderIds || []).forEach((id) => {
      if (id.startsWith(FUEL_DO_ID_PREFIX)) {
        billByDoId.set(id, b);
      }
    });
  });

  const result: DeliveryOrder[] = [];
  receipts.forEach((r) => {
    if (r.สถานะ !== 'อนุมัติแล้ว') return;
    const targetProjectId = resolveProcurementProjectIdForFuelProject(
      r.โครงการ,
      projectList,
      fuelProjects,
      { allowFallbackToFirstActive: false }
    );
    if (targetProjectId !== project.id) return;

    const doId = makeFuelDoId(r.IDรายการ);
    const linkedBill = billByDoId.get(doId);
    const hasRr = Boolean(linkedBill?.rrNo && linkedBill.rrNo.trim());
    const isLockedByBill =
      Boolean(linkedBill) &&
      (linkedBill!.status === 'จ่ายแล้ว' ||
        (linkedBill!.status === 'ตรวจครบแล้ว' && hasRr));

    const qty = Number(r.จำนวนที่ซื้อ || 0);
    const unitPrice = Number(r.ราคา || 0);
    const otherCost = Number(r.ต้นทุนอื่นๆ || 0);
    const recordedTotal = Number(r.มูลค่ารวม || 0);
    const baseNet = round2(qty * unitPrice);
    const extraLineAmount =
      otherCost > 0
        ? otherCost
        : Math.abs(recordedTotal - baseNet) >= 0.01
        ? round2(recordedTotal - baseNet)
        : 0;

    const itemName = (r['ชื่อสินค้า (คลัง)'] || r.ประเภทวัสดุ || 'น้ำมันเชื้อเพลิง').trim();
    const lines: DeliveryOrder['lines'] = [
      {
        id: `${doId}-line-1`,
        itemCode: r.IDรายการ || 'FUEL',
        description: itemName,
        unit: (r.หน่วยนับ || 'ลิตร').trim() || 'ลิตร',
        quantity: qty,
        unitPriceExclVat: unitPrice,
        discount: 0,
        contractorRateInclVat: 0,
      },
    ];
    if (Math.abs(extraLineAmount) >= 0.01) {
      lines.push({
        id: `${doId}-line-2`,
        itemCode: `${r.IDรายการ || 'FUEL'}-ETC`,
        description: 'ค่าใช้จ่ายอื่น (รับน้ำมัน)',
        unit: 'รายการ',
        quantity: 1,
        unitPriceExclVat: extraLineAmount,
        discount: 0,
        contractorRateInclVat: 0,
      });
    }

    const deliveryNo = (r.เลขที่ใบส่งสินค้า || '').trim();
    const receiptNo = deliveryNo ? `${r.IDรายการ} · ${deliveryNo}` : r.IDรายการ;
    const normalizedDeliveryDate = normalizeDate(r.วันที่รับเข้า);

    result.push({
      id: doId,
      projectId: project.id,
      materialTrack: 'fuel',
      receiptNo,
      deliveryDate: normalizedDeliveryDate,
      savedAt: normalizeDate(r.createdAt || r.วันที่รับเข้า) || normalizedDeliveryDate,
      orderNo: (r['เลขที่ใบสั่งชื้อ (PO)'] || '').trim(),
      supplier: (r.ร้านค้า || '').trim() || 'ผู้จำหน่ายน้ำมัน',
      contractor: '',
      job: (r.สถานที่ส่ง || '').trim() || 'คลังน้ำมัน / เครื่องจักร',
      company: project.companyName || '',
      kmRange: (r.สถานที่ส่ง || '').trim() || '',
      boqCodeOrLabel: 'ค่าน้ำมันและเชื้อเพลิง',
      lines,
      dailyCheckNo: '',
      billingDocNo: linkedBill?.docNo || '',
      vendorInvoiceNo: linkedBill?.invoiceNo || deliveryNo || '',
      rrNo: linkedBill?.rrNo || '',
      paidDate: linkedBill?.paidDate || r.วันที่จ่าย || '',
      deductDocNo: '',
      deductPeriod: '',
      deductDate: '',
      notes: (r.หมายเหตุ || '').trim(),
      isLocked: linkedBill?.status === 'จ่ายแล้ว',
      priceSnapshotLocked: isLockedByBill,
      materialPriceLocked: isLockedByBill,
      verificationStatus: 'VERIFIED',
      createdByRole: 'office',
      verifiedBy: r.ผู้ตรวจสอบ || r.ผู้บันทึก || 'ระบบน้ำมัน',
      verifiedAt: r.updatedAt || r.createdAt || normalizedDeliveryDate,
      version: 1,
    });
  });

  return result;
}

export function syncFuelReceiptsBillingPayment(
  billingDoc: Pick<BillingAuditDoc, 'deliveryOrderIds' | 'paidDate' | 'status'>,
  options: { clearPaidDate?: boolean } = {}
): void {
  if (typeof window === 'undefined') return;
  const targetIds = new Set(
    (billingDoc.deliveryOrderIds || [])
      .map(parseFuelDoId)
      .filter((id): id is string => Boolean(id))
  );
  if (targetIds.size === 0) return;

  const raw = window.localStorage.getItem(FUEL_WORKSPACE_KEY);
  if (!raw) return;

  try {
    const fuelDb = JSON.parse(raw) as StoredFuelWorkspace;
    if (!Array.isArray(fuelDb.receipts)) return;

    const nextPaidDate = options.clearPaidDate
      ? ''
      : billingDoc.status === 'จ่ายแล้ว'
      ? (billingDoc.paidDate || '').trim()
      : '';

    let changed = false;
    const nextReceipts = fuelDb.receipts.map((r) => {
      if (!targetIds.has(r.IDรายการ)) return r;
      if (options.clearPaidDate) {
        if (!r.วันที่จ่าย) return r;
        changed = true;
        return { ...r, วันที่จ่าย: '', updatedAt: new Date().toISOString() };
      }
      if (nextPaidDate && r.วันที่จ่าย !== nextPaidDate) {
        changed = true;
        return { ...r, วันที่จ่าย: nextPaidDate, updatedAt: new Date().toISOString() };
      }
      return r;
    });

    if (changed) {
      window.localStorage.setItem(
        FUEL_WORKSPACE_KEY,
        JSON.stringify({ ...fuelDb, receipts: nextReceipts })
      );
      window.dispatchEvent(new Event(FUEL_SYNC_EVENT));
    }
  } catch {
    // ignore storage errors cleanly
  }
}

export interface FuelReceiptBillingInfo {
  receiptId: string;
  projectId: string;
  billingDocId: string;
  billingDocNo: string;
  billingStatus: BillingAuditDoc['status'];
  rrNo?: string;
  paidDate?: string;
  isLocked: boolean;
  dbmId?: string;
  dbmNo?: string;
  dbmStatus?: Disbursement['status'];
  pvNo?: string;
}

export function getFuelReceiptBillingMap(): Record<string, FuelReceiptBillingInfo> {
  if (typeof window === 'undefined') return {};
  try {
    const rawProc = window.localStorage.getItem(PROCUREMENT_WORKSPACE_KEY);
    if (!rawProc) return {};
    const procWs = JSON.parse(rawProc) as { billingDocs?: BillingAuditDoc[] };
    const billingDocs = Array.isArray(procWs?.billingDocs) ? procWs.billingDocs : [];

    let crossLinks: Record<string, { dbmId: string; dbmNo: string; dbmStatus: Disbursement['status']; pvNo?: string }> = {};
    try {
      const rawLinks = window.localStorage.getItem(CROSS_LINKS_KEY);
      if (rawLinks) {
        const parsed = JSON.parse(rawLinks);
        if (parsed && typeof parsed === 'object') crossLinks = parsed;
      }
    } catch {
      // ignore cross links parse error
    }

    const map: Record<string, FuelReceiptBillingInfo> = {};
    billingDocs.forEach((doc) => {
      if (doc.billingLeg !== 'material') return;
      const hasRr = Boolean(doc.rrNo && doc.rrNo.trim());
      const isLocked =
        doc.status === 'จ่ายแล้ว' || (doc.status === 'ตรวจครบแล้ว' && hasRr);
      const link = crossLinks[`billing:${doc.id}`];

      (doc.deliveryOrderIds || []).forEach((doId) => {
        const recId = parseFuelDoId(doId);
        if (!recId) return;
        map[recId] = {
          receiptId: recId,
          projectId: doc.projectId,
          billingDocId: doc.id,
          billingDocNo: doc.docNo,
          billingStatus: doc.status,
          rrNo: doc.rrNo || undefined,
          paidDate: doc.paidDate || undefined,
          isLocked,
          dbmId: link?.dbmId,
          dbmNo: link?.dbmNo,
          dbmStatus: link?.dbmStatus,
          pvNo: link?.pvNo,
        };
      });
    });

    return map;
  } catch {
    return {};
  }
}

export function useFuelReceiptBillingMap(): Record<string, FuelReceiptBillingInfo> {
  const [map, setMap] = useState<Record<string, FuelReceiptBillingInfo>>(() =>
    getFuelReceiptBillingMap()
  );

  useEffect(() => {
    const refresh = () => setMap(getFuelReceiptBillingMap());
    window.addEventListener(PROCUREMENT_SYNC_EVENT, refresh);
    window.addEventListener('btc-swiftflow:billing-status-updated', refresh);
    window.addEventListener(CROSS_LINKS_EVENT, refresh);
    window.addEventListener(FUEL_SYNC_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(PROCUREMENT_SYNC_EVENT, refresh);
      window.removeEventListener('btc-swiftflow:billing-status-updated', refresh);
      window.removeEventListener(CROSS_LINKS_EVENT, refresh);
      window.removeEventListener(FUEL_SYNC_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  return map;
}

export function getFuelHandoffDbmPrefill(handoff: FuelHandoffSnapshot): Partial<Disbursement> {
  const description = handoff.sourceType === 'receipt'
    ? 'ซื้อน้ำมันและเชื้อเพลิง'
    : 'ค่าใช้จ่ายน้ำมันโครงการ';
  const items: Disbursement['items'] = [{
    description,
    quantity: 1,
    unitPrice: handoff.totalPreVat,
    amount: handoff.totalPreVat,
  }];

  return {
    company: handoff.company.code,
    project: handoff.project.name,
    entryDate: handoff.billDate,
    dueDate: handoff.dueDate,
    expenseType: description,
    boqType: 'เชื้อเพลิง / น้ำมัน',
    payeeName: handoff.supplier.name,
    payeeBankAccount: handoff.supplier.accountNo || '',
    payeeBankName: handoff.supplier.bankName,
    payeeBankBranch: handoff.supplier.bankBranch,
    payeeTaxId: handoff.supplier.taxId,
    payeeAddress: handoff.supplier.address,
    payeeBranch: handoff.supplier.branch,
    paymentMethod: '',
    remarks: handoff.remarks,
    items,
    subTotalAmount: handoff.totalPreVat,
    vatTotalAmount: handoff.vatAmount,
    taxDeductionTotalAmount: handoff.whtAmount,
    totalAmount: handoff.totalNet,
    transferAmount: handoff.totalNet,
    refDocNo: handoff.sourceDocumentNo,
    fuelSourceId: handoff.sourceDocumentId,
  };
}

export function mergeFuelHandoffMasterData(
  handoff: FuelHandoffSnapshot,
  store: Pick<MasterDataStore, 'companies' | 'projects' | 'payees'>
) {
  const converted: BillingHandoffSnapshot = {
    id: handoff.id,
    status: handoff.status,
    sourceType: 'billing',
    sourceDocumentId: handoff.sourceDocumentId,
    sourceDocumentNo: handoff.sourceDocumentNo,
    rrNo: handoff.sourceDocumentNo,
    verifiedAt: handoff.createdAt,
    invoiceNo: handoff.sourceDocumentNo,
    billDate: handoff.billDate,
    dueDate: handoff.dueDate,
    hasVat: handoff.vatAmount > 0,
    whtRate: 0,
    vendorTotal: handoff.totalNet,
    totalPreVat: handoff.totalPreVat,
    vatAmount: handoff.vatAmount,
    whtAmount: handoff.whtAmount,
    totalNet: handoff.totalNet,
    diffAmount: 0,
    materialTrack: 'fuel',
    billingLeg: 'material',
    project: {
      id: handoff.project.id,
      code: handoff.project.code,
      name: handoff.project.name,
      budgetTotal: 0,
      startKm: '',
      endKm: '',
      startDate: '',
      endDate: '',
      status: 'กำลังดำเนินงาน',
    },
    company: {
      id: handoff.company.id,
      code: handoff.company.code,
      name: handoff.company.name,
      taxId: handoff.company.taxId,
      address: handoff.company.address,
      phone: handoff.company.phone,
      isActive: handoff.company.isActive,
    },
    supplier: {
      id: handoff.supplier.id,
      name: handoff.supplier.name,
      taxId: handoff.supplier.taxId,
      branch: handoff.supplier.branch,
      address: handoff.supplier.address,
      bankName: handoff.supplier.bankName,
      bankBranch: handoff.supplier.bankBranch,
      accountNo: handoff.supplier.accountNo,
      accountName: handoff.supplier.accountName,
    },
    remarks: handoff.remarks,
    createdAt: handoff.createdAt,
    linkedDisbursementId: handoff.linkedDisbursementId,
  };

  const merged = mergeBillingHandoffMasterData(converted, store);
  const canonicalProject = merged.projects.find(
    (project) =>
      project.code.toUpperCase() === handoff.project.code.toUpperCase()
      && project.companyCode.toUpperCase() === merged.companyCode.toUpperCase()
  );
  const projects = canonicalProject
    ? merged.projects.filter(
        (project) =>
          project.code.toUpperCase() !== handoff.project.code.toUpperCase()
          || project.id === canonicalProject.id
      )
    : merged.projects;

  return {
    ...merged,
    projects,
  };
}