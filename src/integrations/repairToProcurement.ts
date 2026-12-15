import { useEffect, useState } from 'react';
import type { Disbursement } from '../systems/finance/types';
import type {
  PartTransaction,
  Project as FuelProject,
  RepairTicket,
  SystemSettings,
} from '../systems/fuel/types';
import {
  createWorkflowSampleWorkspace,
  PROCUREMENT_WORKSPACE_STORAGE_KEY,
} from '../systems/procurement/services/repository';
import type {
  BillingAuditDoc,
  DeliveryOrder,
  Project as ProcurementProject,
  ProjectWorkspaceData,
  PurchaseRequisition,
  PurchaseRequisitionLine,
} from '../systems/procurement/types/procurement';
import { generateNextDocNo } from '../systems/procurement/utils/formatters';
import { resolveProcurementProjectIdForFuelProject } from './fuelToFinance';

const FUEL_WORKSPACE_KEY = 'btc_fuel_workspace_v1';
const CROSS_LINKS_KEY = 'btc_swiftflow_cross_links_v1';
const FUEL_SYNC_EVENT = 'btc-swiftflow:fuel-workspace-updated';
const PROCUREMENT_SYNC_EVENT = 'btc-swiftflow:procurement-workspace-updated';
const CROSS_LINKS_EVENT = 'btc-swiftflow:cross-links-updated';

export const PARTS_IN_DO_ID_PREFIX = 'parts-in:';
export const REPAIR_EXT_DO_ID_PREFIX = 'repair-ext:';

export function makePartsInDoId(txId: string): string {
  return `${PARTS_IN_DO_ID_PREFIX}${txId}`;
}

export function parsePartsInDoId(doId: string): string | null {
  return doId.startsWith(PARTS_IN_DO_ID_PREFIX) ? doId.slice(PARTS_IN_DO_ID_PREFIX.length) : null;
}

export function makeRepairExtDoId(ticketId: string): string {
  return `${REPAIR_EXT_DO_ID_PREFIX}${ticketId}`;
}

export function parseRepairExtDoId(doId: string): string | null {
  return doId.startsWith(REPAIR_EXT_DO_ID_PREFIX)
    ? doId.slice(REPAIR_EXT_DO_ID_PREFIX.length)
    : null;
}

function normalizeDate(value?: string): string {
  const trimmed = (value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

interface StoredFuelWorkspace {
  projects?: FuelProject[];
  partTransactions?: PartTransaction[];
  repairTickets?: RepairTicket[];
  systemSettings?: SystemSettings;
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

function readOrInitProcurementWorkspace(): ProjectWorkspaceData | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PROCUREMENT_WORKSPACE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ProjectWorkspaceData;
      if (parsed && Array.isArray(parsed.projects)) return parsed;
    }
    const sample = createWorkflowSampleWorkspace();
    window.localStorage.setItem(PROCUREMENT_WORKSPACE_STORAGE_KEY, JSON.stringify(sample));
    window.localStorage.setItem('conmat_workflow_sample_seeded_v1', 'true');
    return sample;
  } catch {
    return null;
  }
}

export interface CreateProcurementPrInput {
  projectName?: string;
  neededDate?: string;
  suggestedSupplier?: string;
  requester: string;
  notes: string;
  lines: Array<{
    itemCode: string;
    description: string;
    unit: string;
    requestedQty: number;
  }>;
  sourceRef: {
    system: 'repair' | 'parts';
    ticketId?: string;
    partId?: string;
    docNo: string;
  };
}

export interface CreatedProcurementPrResult {
  prId: string;
  prNo: string;
  projectId: string;
  projectName: string;
}

export function createProcurementPrFromRepairOrParts(
  input: CreateProcurementPrInput
): CreatedProcurementPrResult {
  if (typeof window === 'undefined') {
    throw new Error('ไม่สามารถสร้างใบขอซื้อได้นอกเบราว์เซอร์');
  }

  const ws = readOrInitProcurementWorkspace();
  if (!ws || !Array.isArray(ws.projects) || ws.projects.length === 0) {
    throw new Error('ยังไม่มีข้อมูลโครงการในระบบจัดซื้อ กรุณาสร้างโครงการก่อน');
  }

  const fuelDb = readFuelWorkspaceRaw();
  const fuelProjects = Array.isArray(fuelDb.projects) ? fuelDb.projects : [];
  const cleanProjectName = (input.projectName || '').trim();
  if (!cleanProjectName) {
    throw new Error('กรุณาระบุโครงการให้ตรงกับระบบจัดซื้อก่อนสร้างใบขอซื้อ (PR)');
  }
  const projectId = resolveProcurementProjectIdForFuelProject(
    cleanProjectName,
    ws.projects,
    fuelProjects,
    { allowFallbackToFirstActive: false }
  );
  const targetProject = projectId ? ws.projects.find((p) => p.id === projectId) : undefined;
  if (!targetProject) {
    throw new Error(
      `ไม่พบโครงการ "${cleanProjectName}" ในระบบจัดซื้อ กรุณาเชื่อมโยงหรือเลือกชื่อโครงการให้ตรงกันก่อนสร้าง PR`
    );
  }

  const existingPrNos = (ws.purchaseRequisitions || [])
    .filter((p) => p.projectId === targetProject.id)
    .map((p) => p.prNo);
  const prNo = generateNextDocNo('PR', existingPrNos);
  const nowIso = new Date().toISOString();
  const prId = `pr-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  const lines: PurchaseRequisitionLine[] = input.lines
    .filter((l) => l.description.trim() && l.requestedQty > 0)
    .map((l, idx) => ({
      id: `prl-${Date.now()}-${idx}`,
      materialTrack: 'general',
      itemCode: l.itemCode.trim() || 'SPARE',
      description: l.description.trim(),
      unit: l.unit.trim() || 'ชิ้น',
      requestedQty: Number(l.requestedQty),
    }));

  if (lines.length === 0) {
    throw new Error('กรุณาระบุรายการอะไหล่/งานซ่อมและจำนวนอย่างน้อย 1 รายการ');
  }

  const newPr: PurchaseRequisition = {
    id: prId,
    projectId: targetProject.id,
    prNo,
    requestDate: nowIso.slice(0, 10),
    neededDate: input.neededDate || undefined,
    materialTrack: 'general',
    suggestedSupplier: (input.suggestedSupplier || '').trim(),
    requester: input.requester.trim() || 'ฝ่ายซ่อมบำรุง',
    lines,
    notes: input.notes.trim(),
    status: 'PENDING_PO',
    sourceRef: input.sourceRef,
    createdByRole: 'site',
    createdAt: nowIso,
    updatedAt: nowIso,
    version: 1,
  };

  const nextWs: ProjectWorkspaceData = {
    ...ws,
    purchaseRequisitions: [newPr, ...(ws.purchaseRequisitions || [])],
  };

  try {
    window.localStorage.setItem(PROCUREMENT_WORKSPACE_STORAGE_KEY, JSON.stringify(nextWs));
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ';
    throw new Error(`บันทึกใบขอซื้อไปยังระบบจัดซื้อไม่สำเร็จ: ${detail}`);
  }

  window.dispatchEvent(new Event(PROCUREMENT_SYNC_EVENT));
  return {
    prId,
    prNo,
    projectId: targetProject.id,
    projectName: targetProject.name,
  };
}

export interface ProcurementPrStatusInfo {
  prId: string;
  prNo: string;
  projectId: string;
  status: PurchaseRequisition['status'];
  linkedPoId?: string;
  linkedPoNo?: string;
}

export function getProcurementPrStatusMap(): Record<string, ProcurementPrStatusInfo> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PROCUREMENT_WORKSPACE_STORAGE_KEY);
    if (!raw) return {};
    const ws = JSON.parse(raw) as Partial<ProjectWorkspaceData>;
    const prs = Array.isArray(ws?.purchaseRequisitions) ? ws.purchaseRequisitions : [];
    const map: Record<string, ProcurementPrStatusInfo> = {};
    prs.forEach((pr) => {
      map[pr.id] = {
        prId: pr.id,
        prNo: pr.prNo,
        projectId: pr.projectId,
        status: pr.status,
        linkedPoId: pr.linkedPoId,
        linkedPoNo: pr.linkedPoNo,
      };
    });
    return map;
  } catch {
    return {};
  }
}

export function useProcurementPrStatusMap(): Record<string, ProcurementPrStatusInfo> {
  const [map, setMap] = useState<Record<string, ProcurementPrStatusInfo>>(() =>
    getProcurementPrStatusMap()
  );

  useEffect(() => {
    const refresh = () => setMap(getProcurementPrStatusMap());
    window.addEventListener(PROCUREMENT_SYNC_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(PROCUREMENT_SYNC_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  return map;
}

export function loadRepairAndPartsAsDos(
  project: ProcurementProject,
  billingDocs: BillingAuditDoc[],
  allProjects: ProcurementProject[] = [project]
): DeliveryOrder[] {
  const fuelDb = readFuelWorkspaceRaw();
  if (fuelDb.systemSettings?.repairBudget?.autoSyncToProcurementBilling === false) {
    return [];
  }

  const partTxs = Array.isArray(fuelDb.partTransactions) ? fuelDb.partTransactions : [];
  const tickets = Array.isArray(fuelDb.repairTickets) ? fuelDb.repairTickets : [];
  const fuelProjects = Array.isArray(fuelDb.projects) ? fuelDb.projects : [];
  const projectList = allProjects.length > 0 ? allProjects : [project];

  const billByDoId = new Map<string, BillingAuditDoc>();
  billingDocs.forEach((b) => {
    if (b.billingLeg !== 'material') return;
    (b.deliveryOrderIds || []).forEach((id) => {
      if (id.startsWith(PARTS_IN_DO_ID_PREFIX) || id.startsWith(REPAIR_EXT_DO_ID_PREFIX)) {
        billByDoId.set(id, b);
      }
    });
  });

  const result: DeliveryOrder[] = [];

  // 1. Spare Parts Stock-In (PartTransaction type === 'IN' with positive cost)
  partTxs.forEach((tx) => {
    if (tx.type !== 'IN' || Number(tx.totalPrice || 0) <= 0) return;
    const targetProjectId = resolveProcurementProjectIdForFuelProject(
      tx.project,
      projectList,
      fuelProjects,
      { allowFallbackToFirstActive: false }
    );
    if (targetProjectId !== project.id) return;

    const doId = makePartsInDoId(tx.id);
    const linkedBill = billByDoId.get(doId);
    const hasRr = Boolean(linkedBill?.rrNo && linkedBill.rrNo.trim());
    const isLockedByBill =
      Boolean(linkedBill) &&
      (linkedBill!.status === 'จ่ายแล้ว' ||
        (linkedBill!.status === 'ตรวจครบแล้ว' && hasRr));

    const refNo = (tx.referenceNo || '').trim();
    const receiptNo = refNo ? `${tx.id} · ${refNo}` : tx.id;
    const normalizedDate = normalizeDate(tx.date);

    result.push({
      id: doId,
      projectId: project.id,
      materialTrack: 'general',
      receiptNo,
      deliveryDate: normalizedDate,
      savedAt: normalizeDate(tx.createdAt || tx.date) || normalizedDate,
      orderNo: (tx.poNo || '').trim(),
      supplier: (tx.supplierMerchant || tx.merchantName || '').trim() || 'ร้านค้าอะไหล่',
      contractor: '',
      job: (tx.warehouse || '').trim() || 'คลังอะไหล่',
      company: project.companyName || '',
      kmRange: '',
      boqCodeOrLabel: 'อะไหล่ซ่อมบำรุง',
      lines: [
        {
          id: `${doId}-line-1`,
          itemCode: tx.partCode || 'PART',
          description: `อะไหล่: ${tx.partName}`,
          unit: (tx.unit || 'ชิ้น').trim() || 'ชิ้น',
          quantity: Number(tx.quantity || 0),
          unitPriceExclVat: Number(tx.unitPrice || 0),
          discount: 0,
          contractorRateInclVat: 0,
        },
      ],
      dailyCheckNo: '',
      billingDocNo: linkedBill?.docNo || '',
      vendorInvoiceNo: linkedBill?.invoiceNo || refNo || '',
      rrNo: linkedBill?.rrNo || '',
      paidDate: linkedBill?.paidDate || tx.paidDate || '',
      deductDocNo: '',
      deductPeriod: '',
      deductDate: '',
      notes: (tx.notes || '').trim(),
      isLocked: linkedBill?.status === 'จ่ายแล้ว',
      priceSnapshotLocked: isLockedByBill,
      materialPriceLocked: isLockedByBill,
      verificationStatus: 'VERIFIED',
      createdByRole: 'office',
      verifiedBy: tx.recordedBy || 'คลังอะไหล่',
      verifiedAt: tx.createdAt || normalizedDate,
      version: 1,
    });
  });

  // 2. Completed External Repair Services (RepairTicket with externalServiceCost > 0)
  tickets.forEach((t) => {
    const extCost = Number(t.externalServiceCost || 0);
    if (t.status !== 'เสร็จสิ้น' || extCost <= 0) return;

    const targetProjectId = resolveProcurementProjectIdForFuelProject(
      t.project,
      projectList,
      fuelProjects,
      { allowFallbackToFirstActive: false }
    );
    if (targetProjectId !== project.id) return;

    const doId = makeRepairExtDoId(t.id);
    const linkedBill = billByDoId.get(doId);
    const hasRr = Boolean(linkedBill?.rrNo && linkedBill.rrNo.trim());
    const isLockedByBill =
      Boolean(linkedBill) &&
      (linkedBill!.status === 'จ่ายแล้ว' ||
        (linkedBill!.status === 'ตรวจครบแล้ว' && hasRr));

    const woNo = (t.workOrderNo || t.ticketNo || t.id).trim();
    const normalizedDate = normalizeDate(t.completedDate || t.closedAt || t.requestDate);

    result.push({
      id: doId,
      projectId: project.id,
      materialTrack: 'general',
      receiptNo: woNo,
      deliveryDate: normalizedDate,
      savedAt: normalizeDate(t.closedAt || t.createdAt || t.requestDate) || normalizedDate,
      orderNo: (t.externalPoNo || '').trim(),
      supplier: (t.externalVendorName || '').trim() || 'อู่ซ่อมภายนอก',
      contractor: '',
      job: `ซ่อมเครื่องจักร ${t.vehiclePlate}`,
      company: project.companyName || '',
      kmRange: t.vehiclePlate || '',
      boqCodeOrLabel: 'ค่าจ้างซ่อมอู่นอก',
      lines: [
        {
          id: `${doId}-line-1`,
          itemCode: woNo,
          description: `งานซ่อมอู่นอก ${t.vehiclePlate} (${t.category}): ${t.repairActionTaken || t.symptomDescription}`,
          unit: 'งาน',
          quantity: 1,
          unitPriceExclVat: extCost,
          discount: 0,
          contractorRateInclVat: 0,
        },
      ],
      dailyCheckNo: '',
      billingDocNo: linkedBill?.docNo || '',
      vendorInvoiceNo: linkedBill?.invoiceNo || woNo,
      rrNo: linkedBill?.rrNo || '',
      paidDate: linkedBill?.paidDate || t.externalBillingPaidDate || '',
      deductDocNo: '',
      deductPeriod: '',
      deductDate: '',
      notes: (t.repairActionTaken || t.symptomDescription || '').trim(),
      isLocked: linkedBill?.status === 'จ่ายแล้ว',
      priceSnapshotLocked: isLockedByBill,
      materialPriceLocked: isLockedByBill,
      verificationStatus: 'VERIFIED',
      createdByRole: 'office',
      verifiedBy: t.closedBy || t.approvedBy || 'ฝ่ายซ่อมบำรุง',
      verifiedAt: t.closedAt || normalizedDate,
      version: 1,
    });
  });

  return result;
}

export function syncRepairAndPartsBillingPayment(
  billingDoc: Pick<BillingAuditDoc, 'deliveryOrderIds' | 'paidDate' | 'status'>,
  options: { clearPaidDate?: boolean } = {}
): void {
  if (typeof window === 'undefined') return;
  const partTxIds = new Set(
    (billingDoc.deliveryOrderIds || [])
      .map(parsePartsInDoId)
      .filter((id): id is string => Boolean(id))
  );
  const ticketIds = new Set(
    (billingDoc.deliveryOrderIds || [])
      .map(parseRepairExtDoId)
      .filter((id): id is string => Boolean(id))
  );
  if (partTxIds.size === 0 && ticketIds.size === 0) return;

  const raw = window.localStorage.getItem(FUEL_WORKSPACE_KEY);
  if (!raw) return;

  try {
    const fuelDb = JSON.parse(raw) as StoredFuelWorkspace;
    const nextPaidDate = options.clearPaidDate
      ? ''
      : billingDoc.status === 'จ่ายแล้ว'
      ? (billingDoc.paidDate || '').trim()
      : '';

    let changed = false;

    const nextPartTxs = Array.isArray(fuelDb.partTransactions)
      ? fuelDb.partTransactions.map((tx) => {
          if (!partTxIds.has(tx.id)) return tx;
          if (options.clearPaidDate) {
            if (!tx.paidDate) return tx;
            changed = true;
            return { ...tx, paidDate: '' };
          }
          if (nextPaidDate && tx.paidDate !== nextPaidDate) {
            changed = true;
            return { ...tx, paidDate: nextPaidDate };
          }
          return tx;
        })
      : fuelDb.partTransactions;

    const nextTickets = Array.isArray(fuelDb.repairTickets)
      ? fuelDb.repairTickets.map((t) => {
          if (!ticketIds.has(t.id)) return t;
          if (options.clearPaidDate) {
            if (!t.externalBillingPaidDate) return t;
            changed = true;
            return { ...t, externalBillingPaidDate: '', updatedAt: new Date().toISOString() };
          }
          if (nextPaidDate && t.externalBillingPaidDate !== nextPaidDate) {
            changed = true;
            return {
              ...t,
              externalBillingPaidDate: nextPaidDate,
              updatedAt: new Date().toISOString(),
            };
          }
          return t;
        })
      : fuelDb.repairTickets;

    if (changed) {
      window.localStorage.setItem(
        FUEL_WORKSPACE_KEY,
        JSON.stringify({
          ...fuelDb,
          partTransactions: nextPartTxs,
          repairTickets: nextTickets,
        })
      );
      window.dispatchEvent(new Event(FUEL_SYNC_EVENT));
    }
  } catch {
    // ignore storage errors cleanly
  }
}

export interface RepairAndPartsBillingInfo {
  sourceId: string;
  sourceKind: 'parts_in' | 'repair_ext';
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

export function getRepairAndPartsBillingMap(): Record<string, RepairAndPartsBillingInfo> {
  if (typeof window === 'undefined') return {};
  try {
    const rawProc = window.localStorage.getItem(PROCUREMENT_WORKSPACE_STORAGE_KEY);
    if (!rawProc) return {};
    const procWs = JSON.parse(rawProc) as { billingDocs?: BillingAuditDoc[] };
    const billingDocs = Array.isArray(procWs?.billingDocs) ? procWs.billingDocs : [];

    let crossLinks: Record<
      string,
      { dbmId: string; dbmNo: string; dbmStatus: Disbursement['status']; pvNo?: string }
    > = {};
    try {
      const rawLinks = window.localStorage.getItem(CROSS_LINKS_KEY);
      if (rawLinks) {
        const parsed = JSON.parse(rawLinks);
        if (parsed && typeof parsed === 'object') crossLinks = parsed;
      }
    } catch {
      // ignore cross links parse error
    }

    const map: Record<string, RepairAndPartsBillingInfo> = {};
    billingDocs.forEach((doc) => {
      if (doc.billingLeg !== 'material') return;
      const hasRr = Boolean(doc.rrNo && doc.rrNo.trim());
      const isLocked =
        doc.status === 'จ่ายแล้ว' || (doc.status === 'ตรวจครบแล้ว' && hasRr);
      const link = crossLinks[`billing:${doc.id}`];

      (doc.deliveryOrderIds || []).forEach((doId) => {
        const partTxId = parsePartsInDoId(doId);
        if (partTxId) {
          map[`parts:${partTxId}`] = {
            sourceId: partTxId,
            sourceKind: 'parts_in',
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
          return;
        }
        const ticketId = parseRepairExtDoId(doId);
        if (ticketId) {
          map[`repair:${ticketId}`] = {
            sourceId: ticketId,
            sourceKind: 'repair_ext',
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
        }
      });
    });

    return map;
  } catch {
    return {};
  }
}

export function useRepairAndPartsBillingMap(): Record<string, RepairAndPartsBillingInfo> {
  const [map, setMap] = useState<Record<string, RepairAndPartsBillingInfo>>(() =>
    getRepairAndPartsBillingMap()
  );

  useEffect(() => {
    const refresh = () => setMap(getRepairAndPartsBillingMap());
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
