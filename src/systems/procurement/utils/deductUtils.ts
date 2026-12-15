import {
  ContractorDeductStatus,
  ContractorDeductionDoc,
  DeliveryOrder,
  IpcDeductPullItem,
  MaterialIssueRecord,
  MaterialTrack,
} from '../types/procurement';
import { getDoDeductTotal, round2 } from './formatters';
import { normalizePartnerKey } from './partnerUtils';

export function isDedDocDraft(
  doc?: Pick<ContractorDeductionDoc, 'status'> | null
): boolean {
  if (!doc) return false;
  return doc.status === 'DRAFT' || doc.status === 'DRAFT_SITE';
}

export function isDedDocVerified(doc?: Pick<ContractorDeductionDoc, 'status'> | null): boolean {
  if (!doc) return false;
  return doc.status === 'VERIFIED' || doc.status === 'บันทึกแล้ว';
}

export function getDedDocStatusMeta(status: ContractorDeductStatus): {
  label: string;
  cls: string;
} {
  if (status === 'DRAFT') {
    return {
      label: 'แบบร่าง',
      cls: 'bg-slate-100 text-slate-700 border-slate-300',
    };
  }
  if (status === 'DRAFT_SITE') {
    return {
      label: 'แบบร่าง (รอ Office ตรวจยอด)',
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  if (status === 'REVISION_REQUIRED') {
    return {
      label: 'แจ้งแก้ไข (หน้างาน)',
      cls: 'bg-rose-50 text-rose-800 border-rose-200',
    };
  }
  return {
    label: status === 'VERIFIED' ? 'ยืนยันยอดแล้ว' : 'บันทึกแล้ว',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  };
}

export function isDoEligibleForDeduct(
  d: DeliveryOrder,
  contractorName?: string
): boolean {
  if (d.allocationMode === 'CENTRAL_STORE' || d.allocationMode === 'MULTI') {
    return false;
  }
  if (d.materialTrack === 'stone' && d.stoneInfo?.destination === 'PLANT_A') {
    return false;
  }
  if (!d.contractor || !d.contractor.trim()) {
    return false;
  }
  if (contractorName !== undefined) {
    return normalizePartnerKey(d.contractor) === normalizePartnerKey(contractorName);
  }
  return true;
}

export function isIssueEligibleForDeduct(
  iss: MaterialIssueRecord,
  contractorName?: string
): boolean {
  if (!iss.contractor || !iss.contractor.trim()) {
    return false;
  }
  if (contractorName !== undefined) {
    return normalizePartnerKey(iss.contractor) === normalizePartnerKey(contractorName);
  }
  return true;
}

export function getPendingDeductSources(
  deliveryOrders: DeliveryOrder[],
  materialIssues: MaterialIssueRecord[],
  contractorName: string
): {
  pendingDos: DeliveryOrder[];
  pendingIssues: MaterialIssueRecord[];
  pendingTotal: number;
} {
  if (!contractorName || !contractorName.trim()) {
    return { pendingDos: [], pendingIssues: [], pendingTotal: 0 };
  }
  const pendingDos = deliveryOrders.filter(
    (d) => !d.deductDocNo && isDoEligibleForDeduct(d, contractorName)
  );
  const pendingIssues = materialIssues.filter(
    (iss) => !iss.deductDocNo && isIssueEligibleForDeduct(iss, contractorName)
  );
  const pendingTotal = round2(
    pendingDos.reduce((sum, d) => sum + getDoDeductTotal(d), 0) +
      pendingIssues.reduce((sum, iss) => sum + Number(iss.deductAmountInclVat || 0), 0)
  );
  return { pendingDos, pendingIssues, pendingTotal };
}

export function resolveDeductMaterialTrack(
  selectedDos: DeliveryOrder[],
  selectedIssues: MaterialIssueRecord[]
): MaterialTrack | 'mixed' {
  const trackSet = new Set<MaterialTrack>();
  selectedDos.forEach((d) => trackSet.add(d.materialTrack));
  if (selectedIssues.length > 0) {
    trackSet.add('general');
  }
  if (trackSet.size > 1) return 'mixed';
  if (trackSet.size === 1) return Array.from(trackSet)[0];
  return 'general';
}

const DEDUCT_TRACK_LABEL: Record<MaterialTrack | 'mixed', string> = {
  concrete: 'คอนกรีต',
  stone: 'หิน-ทราย',
  fuel: 'น้ำมันเชื้อเพลิง',
  general: 'วัสดุ/น้ำมัน/ค่าใช้จ่าย',
  mixed: 'วัสดุผสมหลายหมวด',
};

export interface EnrichedIpcPulledDeduction extends IpcDeductPullItem {
  refSummary?: string;
  itemSummary?: string;
  notes?: string;
}

export function enrichIpcPulledDeductions(
  pulledDeductions: IpcDeductPullItem[],
  deductionDocs: ContractorDeductionDoc[],
  deliveryOrders: DeliveryOrder[],
  materialIssues: MaterialIssueRecord[]
): EnrichedIpcPulledDeduction[] {
  const dedById = new Map(deductionDocs.map((d) => [d.id, d]));
  const dedByNo = new Map(deductionDocs.map((d) => [d.docNo, d]));
  const doById = new Map(deliveryOrders.map((d) => [d.id, d]));
  const issueById = new Map(materialIssues.map((m) => [m.id, m]));

  return pulledDeductions.map((item) => {
    const matchedDed = dedById.get(item.deductDocId) || dedByNo.get(item.docNo);
    if (!matchedDed) {
      return { ...item };
    }

    const doCount = matchedDed.deliveryOrderIds.length;
    const issueCount = (matchedDed.materialIssueIds || []).length;
    const refParts: string[] = [];
    if (doCount > 0) refParts.push(`${doCount} DO`);
    if (issueCount > 0) refParts.push(`${issueCount} คลัง`);
    const refSummary = refParts.join(' + ') || undefined;

    const itemLabels: string[] = [];
    const seenLabels = new Set<string>();
    const pushLabel = (raw?: string) => {
      const clean = (raw || '').trim();
      if (!clean || seenLabels.has(clean)) return;
      seenLabels.add(clean);
      itemLabels.push(clean);
    };

    matchedDed.deliveryOrderIds.forEach((id) => {
      const doItem = doById.get(id);
      if (!doItem) return;
      if (doItem.materialTrack === 'stone' && doItem.stoneInfo?.stoneType) {
        pushLabel(doItem.stoneInfo.stoneType);
      } else {
        doItem.lines.forEach((l) => pushLabel(l.description));
      }
    });
    (matchedDed.materialIssueIds || []).forEach((id) => {
      const iss = issueById.get(id);
      if (iss?.itemDescription) pushLabel(iss.itemDescription);
    });

    const trackLabel = DEDUCT_TRACK_LABEL[matchedDed.materialTrack] || 'ค่าวัสดุ';
    let itemSummary = '';
    if (itemLabels.length > 0) {
      const shown = itemLabels.slice(0, 3).join(', ');
      itemSummary =
        itemLabels.length > 3
          ? `[${trackLabel}] ${shown} (+อีก ${itemLabels.length - 3} รายการ)`
          : `[${trackLabel}] ${shown}`;
    } else {
      itemSummary = `ใบหักผู้รับเหมา (${trackLabel})`;
    }

    return {
      ...item,
      refSummary,
      itemSummary,
      notes: matchedDed.notes?.trim() || undefined,
    };
  });
}
