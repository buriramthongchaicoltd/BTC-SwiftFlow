import { useEffect, useState } from 'react';
import { PROCUREMENT_WORKSPACE_STORAGE_KEY } from '../systems/procurement/services/repository';
import type {
  BillingAuditDoc,
  IpcPaymentDoc,
  NavigationSection,
  ProjectWorkspaceData,
} from '../systems/procurement/types/procurement';
import type { Disbursement, ViewTab } from '../systems/finance/types';
import { parseThaiDate } from '../systems/finance/utils/csvParser';
import type { Database as FuelDatabase } from '../systems/fuel/services/db';
import {
  getAllProcurementHandoffs,
  reopenProcurementHandoff,
  type ProcurementHandoffMode,
} from './billingToDisbursement';
import {
  getAllFuelHandoffs,
  reopenFuelHandoff,
  syncFuelReceiptsBillingPayment,
} from './fuelToFinance';
import { syncRepairAndPartsBillingPayment } from './repairToProcurement';

export const FUEL_WORKSPACE_STORAGE_KEY = 'btc_fuel_workspace_v1';
export const CROSS_LINKS_STORAGE_KEY = 'btc_swiftflow_cross_links_v1';
export const CROSS_SYSTEM_LINKS_EVENT = 'btc-swiftflow:cross-links-updated';
export const CROSS_SYSTEM_NAVIGATE_EVENT = 'btc-swiftflow:cross-navigate';
export const PROCUREMENT_WORKSPACE_SYNC_EVENT = 'btc-swiftflow:procurement-workspace-updated';
export const FUEL_WORKSPACE_SYNC_EVENT = 'btc-swiftflow:fuel-workspace-updated';

export type CrossSystemSourceType =
  | 'billing'
  | 'ipc'
  | 'fuel_receipt'
  | 'fuel_disbursement';

export interface CrossSystemDocumentLink {
  handoffId: string;
  sourceSystem: 'procurement' | 'fuel';
  sourceType: CrossSystemSourceType;
  sourceDocumentId: string;
  sourceDocumentNo: string;
  projectId?: string;
  projectName: string;
  dbmId: string;
  dbmNo: string;
  dbmStatus: Disbursement['status'];
  pvNo?: string;
  paidDate?: string;
  updatedAt: string;
}

export type CrossSystemNavIntent =
  | {
      targetWorkspace: 'finance';
      handoffId?: string;
      dbmId?: string;
      tab?: ViewTab;
      nonce?: number;
    }
  | {
      targetWorkspace: 'project';
      projectId?: string;
      section: NavigationSection;
      docId?: string;
      nonce?: number;
    }
  | {
      targetWorkspace: 'procurement';
      projectId?: string;
      section: NavigationSection;
      docId?: string;
      billingTrack?: 'concrete' | 'general' | 'stone_material' | 'fuel';
      nonce?: number;
    }
  | {
      targetWorkspace: 'fuel';
      tab: 'receipts' | 'disbursements' | 'repair' | 'parts';
      recordId?: string;
      nonce?: number;
    }
  | {
      targetWorkspace: 'master_data';
      masterTab?:
        | 'companies'
        | 'partners'
        | 'projects'
        | 'bank_accounts'
        | 'expense_categories'
        | 'tanks'
        | 'vehicles'
        | 'drivers'
        | 'mechanics'
        | 'spareparts'
        | 'prices'
        | 'users';
      nonce?: number;
    };

let pendingNavigationIntent: (CrossSystemNavIntent & { nonce: number }) | null = null;
let navNonceCounter = 1;

export function requestCrossSystemNavigation(intent: CrossSystemNavIntent): void {
  const stamped = {
    ...intent,
    nonce: intent.nonce ?? navNonceCounter++,
  } as CrossSystemNavIntent & { nonce: number };
  pendingNavigationIntent = stamped;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<CrossSystemNavIntent & { nonce: number }>(
        CROSS_SYSTEM_NAVIGATE_EVENT,
        { detail: stamped }
      )
    );
  }
}

export function peekCrossSystemNavigation(
  targetWorkspace: CrossSystemNavIntent['targetWorkspace']
): (CrossSystemNavIntent & { nonce: number }) | null {
  if (!pendingNavigationIntent) return null;
  if (pendingNavigationIntent.targetWorkspace !== targetWorkspace) return null;
  return pendingNavigationIntent;
}

export function consumeCrossSystemNavigation(
  targetWorkspace: CrossSystemNavIntent['targetWorkspace'],
  nonce?: number
): (CrossSystemNavIntent & { nonce: number }) | null {
  if (!pendingNavigationIntent) return null;
  if (pendingNavigationIntent.targetWorkspace !== targetWorkspace) return null;
  if (nonce !== undefined && pendingNavigationIntent.nonce !== nonce) return null;
  const matched = pendingNavigationIntent;
  pendingNavigationIntent = null;
  return matched;
}

function readCrossLinks(): Record<string, CrossSystemDocumentLink> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CROSS_LINKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCrossLinks(links: Record<string, CrossSystemDocumentLink>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CROSS_LINKS_STORAGE_KEY, JSON.stringify(links));
  } catch {
    // ignore storage quota errors cleanly
  }
  window.dispatchEvent(new Event(CROSS_SYSTEM_LINKS_EVENT));
}

export function getCrossSystemLinkMap(): Record<string, CrossSystemDocumentLink> {
  return readCrossLinks();
}

export function getCrossSystemLinkByHandoffId(
  handoffId: string
): CrossSystemDocumentLink | undefined {
  return readCrossLinks()[handoffId];
}

export function useCrossSystemLinks(): Record<string, CrossSystemDocumentLink> {
  const [links, setLinks] = useState<Record<string, CrossSystemDocumentLink>>(() =>
    readCrossLinks()
  );

  useEffect(() => {
    const refresh = () => setLinks(readCrossLinks());
    window.addEventListener(CROSS_SYSTEM_LINKS_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(CROSS_SYSTEM_LINKS_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  return links;
}

export function getHandoffIdForDbm(
  dbm: Pick<
    Disbursement,
    'procurementBillingSourceId' | 'procurementIpcSourceId' | 'fuelSourceId'
  >
): string | null {
  if (dbm.procurementBillingSourceId) return `billing:${dbm.procurementBillingSourceId}`;
  if (dbm.procurementIpcSourceId) return `ipc:${dbm.procurementIpcSourceId}`;
  if (dbm.fuelSourceId) return `fuel:${dbm.fuelSourceId}`;
  return null;
}

export interface DbmsSourceDescriptor {
  handoffId: string;
  sourceSystem: 'procurement' | 'fuel';
  sourceType: CrossSystemSourceType;
  sourceDocumentId: string;
  sourceDocumentNo: string;
  label: string;
  projectId?: string;
}

export function getSourceDescriptorForDbm(
  dbm: Disbursement,
  mode: ProcurementHandoffMode = 'live'
): DbmsSourceDescriptor | null {
  const handoffId = getHandoffIdForDbm(dbm);
  if (!handoffId) return null;

  const existingLink = readCrossLinks()[handoffId];
  if (existingLink) {
    return {
      handoffId,
      sourceSystem: existingLink.sourceSystem,
      sourceType: existingLink.sourceType,
      sourceDocumentId: existingLink.sourceDocumentId,
      sourceDocumentNo: existingLink.sourceDocumentNo,
      projectId: existingLink.projectId,
      label:
        existingLink.sourceType === 'ipc'
          ? `งวดงาน IPC ${existingLink.sourceDocumentNo}`
          : existingLink.sourceType === 'billing'
          ? `วางบิลจัดซื้อ ${existingLink.sourceDocumentNo}`
          : existingLink.sourceType === 'fuel_receipt'
          ? `บิลรับน้ำมัน ${existingLink.sourceDocumentNo}`
          : `ใบเบิกน้ำมัน ${existingLink.sourceDocumentNo}`,
    };
  }

  if (dbm.procurementBillingSourceId || dbm.procurementIpcSourceId) {
    const snap = getAllProcurementHandoffs(mode).find((h) => h.id === handoffId);
    const sourceType: CrossSystemSourceType = dbm.procurementIpcSourceId ? 'ipc' : 'billing';
    const docNo = snap?.sourceDocumentNo || dbm.refDocNo || dbm.dbmNo;
    return {
      handoffId,
      sourceSystem: 'procurement',
      sourceType,
      sourceDocumentId: dbm.procurementIpcSourceId || dbm.procurementBillingSourceId || '',
      sourceDocumentNo: docNo,
      projectId: snap?.project.id,
      label:
        sourceType === 'ipc'
          ? `งวดงาน IPC ${docNo}`
          : `วางบิลจัดซื้อ ${docNo}`,
    };
  }

  if (dbm.fuelSourceId) {
    const snap = getAllFuelHandoffs().find((h) => h.id === handoffId);
    const sourceType: CrossSystemSourceType =
      snap?.sourceType === 'disbursement' ? 'fuel_disbursement' : 'fuel_receipt';
    const docNo = snap?.sourceDocumentNo || dbm.fuelSourceId;
    return {
      handoffId,
      sourceSystem: 'fuel',
      sourceType,
      sourceDocumentId: dbm.fuelSourceId,
      sourceDocumentNo: docNo,
      label:
        sourceType === 'fuel_receipt'
          ? `บิลรับน้ำมัน ${docNo}`
          : `ใบเบิกน้ำมัน ${docNo}`,
    };
  }

  return null;
}

export function buildSourceNavIntentForDbm(
  dbm: Disbursement,
  mode: ProcurementHandoffMode = 'live'
): CrossSystemNavIntent | null {
  const desc = getSourceDescriptorForDbm(dbm, mode);
  if (!desc) return null;

  if (desc.sourceSystem === 'procurement') {
    let section: NavigationSection = desc.sourceType === 'ipc' ? 'ipc_payments' : 'billing_audit';
    let projectId = desc.projectId;
    let billingTrack: 'concrete' | 'general' | 'stone_material' | 'fuel' | undefined;
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(PROCUREMENT_WORKSPACE_STORAGE_KEY);
        if (raw) {
          const ws = JSON.parse(raw) as ProjectWorkspaceData;
          if (desc.sourceType === 'ipc') {
            const ipc = ws.ipcDocs?.find((d) => d.id === desc.sourceDocumentId);
            if (ipc) projectId = ipc.projectId;
            section = 'ipc_payments';
          } else {
            const bill = ws.billingDocs?.find((d) => d.id === desc.sourceDocumentId);
            if (bill) {
              projectId = bill.projectId;
              section = bill.billingLeg === 'freight' ? 'billing_frt' : 'billing_vr';
              if (bill.billingLeg === 'material') {
                billingTrack =
                  bill.materialTrack === 'stone' ? 'stone_material' : bill.materialTrack;
              }
            }
          }
        }
      } catch {
        // fallback cleanly
      }
    }
    return {
      targetWorkspace: 'procurement',
      projectId,
      section,
      docId: desc.sourceDocumentId,
      billingTrack,
    };
  }

  return {
    targetWorkspace: 'fuel',
    tab: desc.sourceType === 'fuel_disbursement' ? 'disbursements' : 'receipts',
    recordId: desc.sourceDocumentId,
  };
}

function resolveDbmIsoPaidDate(dbm: Disbursement): string {
  if (dbm.paymentDate) {
    const parsed = parseThaiDate(dbm.paymentDate);
    if (parsed.isoDate) return parsed.isoDate;
  }
  if (dbm.paidAt && /^\d{4}-\d{2}-\d{2}/.test(dbm.paidAt)) {
    return dbm.paidAt.slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function updateProcurementDocFromDbm(
  dbm: Disbursement,
  options: { reopenUnpaid?: boolean } = {}
): { projectId?: string; docNo?: string } | null {
  if (typeof window === 'undefined') return null;
  if (!dbm.procurementBillingSourceId && !dbm.procurementIpcSourceId) return null;

  const raw = window.localStorage.getItem(PROCUREMENT_WORKSPACE_STORAGE_KEY);
  if (!raw) return null;

  try {
    const ws = JSON.parse(raw) as ProjectWorkspaceData;
    const isPaid = dbm.status === 'paid' && !options.reopenUnpaid;
    const isoPaidDate = isPaid ? resolveDbmIsoPaidDate(dbm) : '';
    const refVoucher = (dbm.pvNo || dbm.dbmNo || '').trim();
    let changed = false;
    let foundProjectId: string | undefined;
    let foundDocNo: string | undefined;

    if (dbm.procurementBillingSourceId) {
      const targetBill = ws.billingDocs.find((b) => b.id === dbm.procurementBillingSourceId);
      if (targetBill) {
        foundProjectId = targetBill.projectId;
        foundDocNo = targetBill.docNo;
        const doSet = new Set(targetBill.deliveryOrderIds || []);
        const isFreightLeg = targetBill.billingLeg === 'freight';

        if (isPaid) {
          if (targetBill.status !== 'จ่ายแล้ว' || targetBill.paidDate !== isoPaidDate) {
            const nextBills: BillingAuditDoc[] = ws.billingDocs.map((b) =>
              b.id === targetBill.id
                ? {
                    ...b,
                    status: 'จ่ายแล้ว' as const,
                    paidDate: isoPaidDate,
                    rrNo: b.rrNo || refVoucher,
                    version: b.version + 1,
                  }
                : b
            );
            const nextDos = ws.deliveryOrders.map((d) => {
              if (d.projectId !== targetBill.projectId || !doSet.has(d.id)) return d;
              if (isFreightLeg && d.stoneInfo) {
                return {
                  ...d,
                  stoneInfo: {
                    ...d.stoneInfo,
                    freightPaidDate: isoPaidDate,
                    freightRrNo: d.stoneInfo.freightRrNo || targetBill.rrNo || refVoucher,
                  },
                  freightPriceLocked: true,
                  isLocked: true,
                  version: d.version + 1,
                };
              }
              return {
                ...d,
                paidDate: isoPaidDate,
                rrNo: d.rrNo || targetBill.rrNo || refVoucher,
                materialPriceLocked: true,
                priceSnapshotLocked: true,
                isLocked: true,
                version: d.version + 1,
              };
            });
            ws.billingDocs = nextBills;
            ws.deliveryOrders = nextDos;
            if (targetBill.materialTrack === 'fuel') {
              syncFuelReceiptsBillingPayment({
                deliveryOrderIds: targetBill.deliveryOrderIds,
                paidDate: isoPaidDate,
                status: 'จ่ายแล้ว',
              });
            }
            syncRepairAndPartsBillingPayment({
              deliveryOrderIds: targetBill.deliveryOrderIds,
              paidDate: isoPaidDate,
              status: 'จ่ายแล้ว',
            });
            changed = true;
          }
        } else if (options.reopenUnpaid && targetBill.status === 'จ่ายแล้ว') {
          ws.billingDocs = ws.billingDocs.map((b) =>
            b.id === targetBill.id
              ? {
                  ...b,
                  status: 'ตรวจครบแล้ว' as const,
                  paidDate: '',
                  version: b.version + 1,
                }
              : b
          );
          ws.deliveryOrders = ws.deliveryOrders.map((d) => {
            if (d.projectId !== targetBill.projectId || !doSet.has(d.id)) return d;
            if (isFreightLeg && d.stoneInfo) {
              return {
                ...d,
                stoneInfo: { ...d.stoneInfo, freightPaidDate: '' },
                isLocked: Boolean(d.paidDate),
                version: d.version + 1,
              };
            }
            return {
              ...d,
              paidDate: '',
              isLocked: Boolean(d.stoneInfo?.freightPaidDate),
              version: d.version + 1,
            };
          });
          if (targetBill.materialTrack === 'fuel') {
            syncFuelReceiptsBillingPayment(
              {
                deliveryOrderIds: targetBill.deliveryOrderIds,
                paidDate: '',
                status: 'ตรวจครบแล้ว',
              },
              { clearPaidDate: true }
            );
          }
          syncRepairAndPartsBillingPayment(
            {
              deliveryOrderIds: targetBill.deliveryOrderIds,
              paidDate: '',
              status: 'ตรวจครบแล้ว',
            },
            { clearPaidDate: true }
          );
          changed = true;
        }
      }
    }

    if (dbm.procurementIpcSourceId && Array.isArray(ws.ipcDocs)) {
      const targetIpc = ws.ipcDocs.find((i) => i.id === dbm.procurementIpcSourceId);
      if (targetIpc) {
        foundProjectId = targetIpc.projectId;
        foundDocNo = targetIpc.docNo;
        if (isPaid) {
          if (targetIpc.status !== 'PAID' || targetIpc.paidDate !== isoPaidDate) {
            const nextIpcs: IpcPaymentDoc[] = ws.ipcDocs.map((i) =>
              i.id === targetIpc.id
                ? {
                    ...i,
                    status: 'PAID' as const,
                    paidDate: isoPaidDate,
                    rrNo: i.rrNo || refVoucher,
                    updatedAt: new Date().toISOString(),
                    version: i.version + 1,
                  }
                : i
            );
            ws.ipcDocs = nextIpcs;
            changed = true;
          }
        } else if (options.reopenUnpaid && targetIpc.status === 'PAID') {
          ws.ipcDocs = ws.ipcDocs.map((i) =>
            i.id === targetIpc.id
              ? {
                  ...i,
                  status: 'APPROVED' as const,
                  paidDate: undefined,
                  updatedAt: new Date().toISOString(),
                  version: i.version + 1,
                }
              : i
          );
          changed = true;
        }
      }
    }

    if (changed) {
      window.localStorage.setItem(PROCUREMENT_WORKSPACE_STORAGE_KEY, JSON.stringify(ws));
      window.dispatchEvent(new Event(PROCUREMENT_WORKSPACE_SYNC_EVENT));
    }

    return foundProjectId || foundDocNo
      ? { projectId: foundProjectId, docNo: foundDocNo }
      : null;
  } catch {
    return null;
  }
}

function updateFuelDocFromDbm(
  dbm: Disbursement,
  options: { reopenUnpaid?: boolean } = {}
): { docNo?: string } | null {
  if (typeof window === 'undefined' || !dbm.fuelSourceId) return null;

  const raw = window.localStorage.getItem(FUEL_WORKSPACE_STORAGE_KEY);
  if (!raw) return null;

  try {
    const fuelDb = JSON.parse(raw) as Partial<FuelDatabase>;
    const isPaid = dbm.status === 'paid' && !options.reopenUnpaid;
    const isoPaidDate = isPaid ? resolveDbmIsoPaidDate(dbm) : '';
    let changed = false;

    if (Array.isArray(fuelDb.receipts)) {
      const idx = fuelDb.receipts.findIndex((r) => r.IDรายการ === dbm.fuelSourceId);
      if (idx >= 0) {
        const existing = fuelDb.receipts[idx];
        if (isPaid && existing.วันที่จ่าย !== isoPaidDate) {
          fuelDb.receipts[idx] = {
            ...existing,
            วันที่จ่าย: isoPaidDate,
            updatedAt: new Date().toISOString(),
          };
          changed = true;
        } else if (options.reopenUnpaid && existing.วันที่จ่าย) {
          fuelDb.receipts[idx] = {
            ...existing,
            วันที่จ่าย: '',
            updatedAt: new Date().toISOString(),
          };
          changed = true;
        }
      }
    }

    if (changed) {
      window.localStorage.setItem(FUEL_WORKSPACE_STORAGE_KEY, JSON.stringify(fuelDb));
      window.dispatchEvent(new Event(FUEL_WORKSPACE_SYNC_EVENT));
    }
    return { docNo: dbm.fuelSourceId };
  } catch {
    return null;
  }
}

export function syncDbmLifecycleToSources(
  dbm: Disbursement,
  options: { isDemoMode?: boolean } = {}
): void {
  const handoffId = getHandoffIdForDbm(dbm);
  if (!handoffId) return;

  const mode: ProcurementHandoffMode = options.isDemoMode ? 'sandbox' : 'live';
  const desc = getSourceDescriptorForDbm(dbm, mode);
  if (!desc) return;

  const procMeta = updateProcurementDocFromDbm(dbm);
  updateFuelDocFromDbm(dbm);

  const links = readCrossLinks();
  links[handoffId] = {
    handoffId,
    sourceSystem: desc.sourceSystem,
    sourceType: desc.sourceType,
    sourceDocumentId: desc.sourceDocumentId,
    sourceDocumentNo: procMeta?.docNo || desc.sourceDocumentNo,
    projectId: procMeta?.projectId || desc.projectId,
    projectName: dbm.project || '',
    dbmId: dbm.id,
    dbmNo: dbm.dbmNo,
    dbmStatus: dbm.status,
    pvNo: dbm.pvNo || undefined,
    paidDate: dbm.status === 'paid' ? resolveDbmIsoPaidDate(dbm) : undefined,
    updatedAt: new Date().toISOString(),
  };
  writeCrossLinks(links);
}

export function reconcileCrossLinksWithDisbursements(
  disbursements: Disbursement[],
  options: { isDemoMode?: boolean } = {}
): void {
  const links = readCrossLinks();
  let changed = false;

  for (const dbm of disbursements) {
    const handoffId = getHandoffIdForDbm(dbm);
    if (!handoffId || dbm.status === 'cancelled') continue;
    const existing = links[handoffId];
    if (
      !existing ||
      existing.dbmId !== dbm.id ||
      existing.dbmStatus !== dbm.status ||
      existing.pvNo !== (dbm.pvNo || undefined) ||
      existing.dbmNo !== dbm.dbmNo
    ) {
      syncDbmLifecycleToSources(dbm, options);
      changed = true;
    }
  }

  if (changed) {
    window.dispatchEvent(new Event(CROSS_SYSTEM_LINKS_EVENT));
  }
}

export function handleDbmDeletedOrVoidedInSources(
  dbm: Disbursement,
  options: { isDemoMode?: boolean; wasPaid?: boolean } = {}
): void {
  const handoffId = getHandoffIdForDbm(dbm);
  if (!handoffId) return;

  const mode: ProcurementHandoffMode = options.isDemoMode ? 'sandbox' : 'live';

  if (options.wasPaid) {
    updateProcurementDocFromDbm(dbm, { reopenUnpaid: true });
    updateFuelDocFromDbm(dbm, { reopenUnpaid: true });
  }

  // Reopen handoff queue so user can issue a replacement DBM cleanly
  if (dbm.procurementBillingSourceId || dbm.procurementIpcSourceId) {
    reopenProcurementHandoff(handoffId, mode);
  }
  if (dbm.fuelSourceId) {
    reopenFuelHandoff(dbm.fuelSourceId);
  }

  const links = readCrossLinks();
  if (links[handoffId]?.dbmId === dbm.id) {
    delete links[handoffId];
    writeCrossLinks(links);
  }
}

export function formatCrossLinkBadgeLabel(link: CrossSystemDocumentLink): {
  text: string;
  tone: 'emerald' | 'blue' | 'amber' | 'rose' | 'slate';
} {
  if (link.dbmStatus === 'paid') {
    const pv = link.pvNo ? ` (${link.pvNo})` : '';
    return {
      text: `การเงินจ่ายแล้ว ${link.dbmNo}${pv}`,
      tone: 'emerald',
    };
  }
  if (link.dbmStatus === 'approved' || link.dbmStatus === 'pending') {
    return {
      text: `${link.dbmNo} · อนุมัติแล้ว รอโอน`,
      tone: 'blue',
    };
  }
  if (link.dbmStatus === 'rejected') {
    return {
      text: `${link.dbmNo} · ถูกตีกลับในบัญชี`,
      tone: 'rose',
    };
  }
  if (link.dbmStatus === 'cancelled') {
    return {
      text: `${link.dbmNo} · ยกเลิก (Void)`,
      tone: 'slate',
    };
  }
  return {
    text: `${link.dbmNo} · รออนุมัติการเงิน`,
    tone: 'amber',
  };
}
