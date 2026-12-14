import {
  BillingAuditDoc,
  BoqItem,
  ConcretePriceEntry,
  ContractorDeductionDoc,
  ContractorPriceEntry,
  DeliveryOrder,
  DeliveryOrderLine,
  DoVerificationStatus,
  FreightPriceEntry,
  FreightWeightBasis,
  MaterialIssueRecord,
  PoApprovalStatus,
  PoVatMode,
  ProjectWorkspaceData,
  PurchaseOrder,
  PurchaseOrderLine,
  PurchaseRequisition,
  StonePriceEntry,
  SubcontractEntry,
  UserRole,
} from '../types/procurement';

export function round2(val: number): number {
  return Math.round((Number(val || 0) + Number.EPSILON) * 100) / 100;
}

export function formatCurrency(value: number | null | undefined, withSymbol = false): string {
  const num = Number.isFinite(Number(value)) ? Number(value) : 0;
  const formatted = num.toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return withSymbol ? `฿${formatted}` : formatted;
}

export function formatNumber(value: number | null | undefined, maxDecimals = 2): string {
  const num = Number.isFinite(Number(value)) ? Number(value) : 0;
  return num.toLocaleString('th-TH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
}

export function formatThaiDate(isoDate: string | undefined): string {
  if (!isoDate) return '-';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return isoDate;
  const yearBe = Number(match[1]) + 543;
  return `${match[3]}/${match[2]}/${yearBe}`;
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(isoDate: string, days: number): string {
  const base = isoDate ? new Date(`${isoDate}T00:00:00`) : new Date();
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function thaiBahtText(amount: number): string {
  const value = Math.round((Number(amount) || 0) * 100) / 100;
  const fixedAmount = Math.abs(value).toFixed(2);
  const parts = fixedAmount.split('.');
  const digits = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];

  function readInteger(numberText: string): string {
    if (!numberText || /^0+$/.test(numberText)) return 'ศูนย์';
    let result = '';
    for (let i = 0; i < numberText.length; i++) {
      const digit = Number(numberText[i]);
      const position = (numberText.length - i - 1) % 6;
      if (digit) {
        if (position === 1 && digit === 1) result += 'สิบ';
        else if (position === 1 && digit === 2) result += 'ยี่สิบ';
        else if (
          position === 0 &&
          digit === 1 &&
          numberText.length > 1 &&
          numberText[i - 1] !== '0'
        ) {
          result += 'เอ็ด';
        } else {
          result += digits[digit] + ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'][position];
        }
      }
      if (position === 0 && numberText.length - i - 1 >= 6) result += 'ล้าน';
    }
    return result;
  }

  const prefix = value < 0 ? 'ลบ' : '';
  return (
    '(' +
    prefix +
    readInteger(parts[0]) +
    'บาท' +
    (parts[1] === '00' ? 'ถ้วน' : readInteger(parts[1]) + 'สตางค์') +
    ')'
  );
}

export function resolveEffectiveConcretePrice(
  prices: ConcretePriceEntry[],
  projectId: string,
  strength: string,
  supplier: string,
  deliveryDate: string
): ConcretePriceEntry | null {
  const normStr = strength.trim().toLowerCase();
  const normSup = supplier.trim().toLowerCase();
  if (!normStr || !normSup) return null;
  const matches = prices.filter(
    (p) =>
      p.projectId === projectId &&
      p.strength.trim().toLowerCase() === normStr &&
      p.supplier.trim().toLowerCase() === normSup
  );
  if (!matches.length) return null;
  const validOnOrBefore = matches
    .filter((p) => !deliveryDate || p.effectiveDate <= deliveryDate)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  return validOnOrBefore.length ? validOnOrBefore[0] : null;
}

export function resolveEffectiveContractorPrice(
  prices: ContractorPriceEntry[],
  projectId: string,
  strength: string,
  job: string,
  deliveryDate: string
): ContractorPriceEntry | null {
  const normStr = strength.trim().toLowerCase();
  const normJob = job.trim().toLowerCase();
  if (!normStr || !normJob) return null;
  const matches = prices.filter(
    (p) =>
      p.projectId === projectId &&
      p.strength.trim().toLowerCase() === normStr &&
      p.job.trim().toLowerCase() === normJob
  );
  if (!matches.length) return null;
  const validOnOrBefore = matches
    .filter((p) => !deliveryDate || p.effectiveDate <= deliveryDate)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  return validOnOrBefore.length ? validOnOrBefore[0] : null;
}

export function formatFreightWeightBasis(basis?: FreightWeightBasis): string {
  if (basis === 'SCALE') return 'ตามชั่ง';
  if (basis === 'INCLUDED_IN_MATERIAL') return 'ค่าบรรทุกรวมวัสดุ';
  return 'ตาม DO';
}

export function resolveEffectiveFreightPrice(
  prices: FreightPriceEntry[],
  projectId: string,
  route: string,
  distanceKm: number | undefined,
  deliveryDate: string
): FreightPriceEntry | null {
  const normRoute = route.trim().toLowerCase();
  if (!normRoute) return null;
  const hasDistance =
    distanceKm !== undefined && Number.isFinite(distanceKm) && distanceKm > 0;
  const matches = prices.filter((p) => {
    if (p.projectId !== projectId) return false;
    if (p.route.trim().toLowerCase() !== normRoute) return false;
    if (hasDistance && Math.abs(p.distanceKm - distanceKm) >= 0.01) return false;
    return true;
  });
  if (!matches.length) return null;
  const validOnOrBefore = matches
    .filter((p) => !deliveryDate || p.effectiveDate <= deliveryDate)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  return validOnOrBefore.length ? validOnOrBefore[0] : null;
}

export function resolveEffectiveStonePrice(
  prices: StonePriceEntry[],
  projectId: string,
  supplier: string,
  stoneType: string,
  deliveryDate: string,
  opts?: {
    includeFreightOnly?: boolean;
    routeOrDropLocation?: string;
    unit?: string;
  }
): StonePriceEntry | null {
  const normSup = supplier.trim().toLowerCase();
  const normType = stoneType.trim().toLowerCase();
  if (!normSup || !normType) return null;

  const isIncludedMode = Boolean(opts?.includeFreightOnly);
  const normRoute = (opts?.routeOrDropLocation || '').trim().toLowerCase();
  if (isIncludedMode && !normRoute) return null;

  const baseMatches = prices.filter((p) => {
    if (p.projectId !== projectId) return false;
    if (p.supplier.trim().toLowerCase() !== normSup) return false;
    if (p.stoneType.trim().toLowerCase() !== normType) return false;
    if (isIncludedMode) {
      if (p.pricingMode !== 'INCLUDED_FREIGHT') return false;
      if (p.routeOrDropLocation.trim().toLowerCase() !== normRoute) return false;
    } else {
      if (p.pricingMode !== 'EX_QUARRY') return false;
    }
    return true;
  });
  if (!baseMatches.length) return null;

  const normUnit = (opts?.unit || '').trim().toLowerCase();
  const unitFiltered =
    normUnit && baseMatches.some((p) => p.unit.trim().toLowerCase() === normUnit)
      ? baseMatches.filter((p) => p.unit.trim().toLowerCase() === normUnit)
      : baseMatches;

  const validOnOrBefore = unitFiltered
    .filter((p) => !deliveryDate || p.effectiveDate <= deliveryDate)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  return validOnOrBefore.length ? validOnOrBefore[0] : null;
}

export function getLineTotalExclVat(line: DeliveryOrderLine): number {
  const gross = round2(Number(line.quantity || 0) * Number(line.unitPriceExclVat || 0));
  return round2(Math.max(0, gross - Number(line.discount || 0)));
}

export function getDoTotalExclVat(doItem: DeliveryOrder): number {
  if (doItem.materialTrack === 'stone' && doItem.stoneInfo) {
    return round2(doItem.stoneInfo.stoneTotal);
  }
  return round2(doItem.lines.reduce((sum, line) => sum + getLineTotalExclVat(line), 0));
}

export function getDoFreightTotal(doItem: DeliveryOrder, useActualScaleWeight = false): number {
  if (doItem.materialTrack !== 'stone' || !doItem.stoneInfo) return 0;
  if (
    doItem.stoneInfo.transportMode === 'SELF_HAUL' ||
    doItem.stoneInfo.freightWeightBasis === 'INCLUDED_IN_MATERIAL'
  ) {
    return 0;
  }
  const useScale =
    useActualScaleWeight || doItem.stoneInfo.freightWeightBasis === 'SCALE';
  const baseQty = useScale ? doItem.stoneInfo.netScale : doItem.stoneInfo.netBill;
  return round2(Math.max(0, baseQty * doItem.stoneInfo.freightRate));
}

export function getDoTotalQty(doItem: DeliveryOrder): number {
  if (doItem.materialTrack === 'stone' && doItem.stoneInfo) {
    return round2(doItem.stoneInfo.netScale || doItem.stoneInfo.netBill);
  }
  return round2(doItem.lines.reduce((sum, line) => sum + Number(line.quantity || 0), 0));
}

export function getDoDeductTotal(doItem: DeliveryOrder): number {
  if (doItem.deductDocNo && doItem.deductSnapshotTotal !== undefined) {
    return round2(doItem.deductSnapshotTotal);
  }
  if (doItem.materialTrack === 'stone' && doItem.stoneInfo) {
    // หักผู้รับเหมาตามน้ำหนักชั่งจริงที่ลงไซต์งาน (รวม VAT 7%)
    const stoneVal = round2(doItem.stoneInfo.netScale * doItem.stoneInfo.stoneUnitPrice);
    const freightRateEffective =
      doItem.stoneInfo.transportMode === 'SELF_HAUL' ||
      doItem.stoneInfo.freightWeightBasis === 'INCLUDED_IN_MATERIAL'
        ? 0
        : doItem.stoneInfo.freightRate;
    const freightVal = round2(doItem.stoneInfo.netScale * freightRateEffective);
    return round2((stoneVal + freightVal) * 1.07);
  }
  return round2(
    doItem.lines.reduce((sum, line) => {
      const unitExcl = line.unitPriceExclVat;
      const rate =
        line.contractorRateInclVat > 0
          ? line.contractorRateInclVat
          : round2(unitExcl * 1.07);
      return sum + round2(line.quantity * rate);
    }, 0)
  );
}

export interface DeductVarianceInfo {
  hasVariance: boolean;
  status: 'MATCH' | 'SHORT' | 'OVER';
  diffAmount: number; // expectedTotal - deductedTotal (+ = หักขาด/หักเพิ่ม, - = หักเกิน/ทำคืน)
  deductedTotal: number;
  expectedTotal: number;
}

export function getDoDeductVariance(doItem: DeliveryOrder): DeductVarianceInfo {
  const deductedTotal = getDoDeductTotal(doItem);
  if (!doItem.deductDocNo || doItem.deductSnapshotTotal === undefined) {
    return {
      hasVariance: false,
      status: 'MATCH',
      diffAmount: 0,
      deductedTotal,
      expectedTotal: deductedTotal,
    };
  }

  let expectedTotal = deductedTotal;
  if (doItem.materialTrack === 'stone' && doItem.stoneInfo) {
    if (doItem.stoneInfo.destination === 'PLANT_A') {
      return {
        hasVariance: false,
        status: 'MATCH',
        diffAmount: 0,
        deductedTotal,
        expectedTotal: deductedTotal,
      };
    }
    const stoneVal = round2(doItem.stoneInfo.netScale * doItem.stoneInfo.stoneUnitPrice);
    const effFreight =
      doItem.stoneInfo.transportMode === 'SELF_HAUL' ||
      doItem.stoneInfo.freightWeightBasis === 'INCLUDED_IN_MATERIAL'
        ? 0
        : doItem.stoneInfo.freightRate;
    const freightVal = round2(doItem.stoneInfo.netScale * effFreight);
    expectedTotal = round2((stoneVal + freightVal) * 1.07);
  } else {
    const currentBuyPreVat = getDoTotalExclVat(doItem);
    const snapBuyPreVat = doItem.deductBuyPreVatSnapshot ?? currentBuyPreVat;
    const ratio = snapBuyPreVat > 0 ? deductedTotal / snapBuyPreVat : 1.07;
    const vatFactor = Math.abs(ratio - 1) < 0.02 ? 1 : 1.07;
    const delta = round2((currentBuyPreVat - snapBuyPreVat) * vatFactor);
    expectedTotal = round2(deductedTotal + delta);
  }

  const diffAmount = round2(expectedTotal - deductedTotal);
  if (Math.abs(diffAmount) < 0.01) {
    return {
      hasVariance: false,
      status: 'MATCH',
      diffAmount: 0,
      deductedTotal,
      expectedTotal: deductedTotal,
    };
  }
  return {
    hasVariance: true,
    status: diffAmount > 0 ? 'SHORT' : 'OVER',
    diffAmount,
    deductedTotal,
    expectedTotal,
  };
}

export function getMaterialIssueDeductVariance(iss: MaterialIssueRecord): DeductVarianceInfo {
  const deductedTotal = round2(iss.deductAmountInclVat);
  if (!iss.deductDocNo || iss.deductSnapshotCostExclVat === undefined) {
    return {
      hasVariance: false,
      status: 'MATCH',
      diffAmount: 0,
      deductedTotal,
      expectedTotal: deductedTotal,
    };
  }
  const snapBase = round2(iss.issuedQty * iss.deductSnapshotCostExclVat);
  const vatFactor = snapBase > 0 && Math.abs(deductedTotal - snapBase) < 0.05 ? 1 : 1.07;
  const delta = round2(
    (iss.unitCostExclVat - iss.deductSnapshotCostExclVat) * iss.issuedQty * vatFactor
  );
  const expectedTotal = round2(deductedTotal + delta);
  const diffAmount = round2(expectedTotal - deductedTotal);
  if (Math.abs(diffAmount) < 0.01) {
    return {
      hasVariance: false,
      status: 'MATCH',
      diffAmount: 0,
      deductedTotal,
      expectedTotal: deductedTotal,
    };
  }
  return {
    hasVariance: true,
    status: diffAmount > 0 ? 'SHORT' : 'OVER',
    diffAmount,
    deductedTotal,
    expectedTotal,
  };
}

export function isDoMaterialLocked(
  d: DeliveryOrder,
  billingDocs?: BillingAuditDoc[]
): boolean {
  if (d.paidDate) return true;
  if (d.billingDocNo && billingDocs) {
    const doc = billingDocs.find(
      (b) => b.docNo === d.billingDocNo && b.billingLeg !== 'freight'
    );
    if (doc) {
      return (
        doc.status === 'จ่ายแล้ว' ||
        (doc.status === 'ตรวจครบแล้ว' && Boolean(doc.rrNo && doc.rrNo.trim()))
      );
    }
  }
  if (d.materialPriceLocked) return true;
  if (d.materialPriceLocked === undefined && d.priceSnapshotLocked && d.billingDocNo) {
    return true;
  }
  return false;
}

export function isDoFreightLocked(
  d: DeliveryOrder,
  billingDocs?: BillingAuditDoc[]
): boolean {
  if (d.materialTrack !== 'stone' || !d.stoneInfo) return true;
  if (d.stoneInfo.freightPaidDate) return true;
  if (d.stoneInfo.freightBillingDocNo && billingDocs) {
    const doc = billingDocs.find(
      (b) =>
        b.docNo === d.stoneInfo?.freightBillingDocNo && b.billingLeg === 'freight'
    );
    if (doc) {
      return (
        doc.status === 'จ่ายแล้ว' ||
        (doc.status === 'ตรวจครบแล้ว' && Boolean(doc.rrNo && doc.rrNo.trim()))
      );
    }
  }
  if (d.freightPriceLocked) return true;
  return false;
}

export function isDoDeletable(d: DeliveryOrder): boolean {
  return Boolean(
    !d.billingDocNo &&
      !d.stoneInfo?.freightBillingDocNo &&
      !d.deductDocNo &&
      !d.rrNo &&
      !d.paidDate &&
      !d.stoneInfo?.freightRrNo &&
      !d.stoneInfo?.freightPaidDate &&
      !d.isLocked
  );
}

export function getPoApprovalStatus(po: PurchaseOrder): PoApprovalStatus {
  return po.approvalStatus ?? 'APPROVED';
}

export function isPoPendingOfficeReview(po: PurchaseOrder): boolean {
  return (
    getPoApprovalStatus(po) === 'PENDING_APPROVAL' &&
    po.createdByRole === 'site' &&
    !po.officeReviewedBy
  );
}

export function getPoRevisionTargetRole(po: PurchaseOrder): 'office' | 'site' {
  if (po.revisionTargetRole) return po.revisionTargetRole;
  return po.createdByRole === 'site' && !po.officeReviewedBy ? 'site' : 'office';
}

export function canEditPoByRole(
  po: PurchaseOrder,
  role: UserRole,
  billCount: number,
  isReadOnly = false
): boolean {
  if (isReadOnly) return false;
  if (role === 'admin' || role === 'office') return true;
  if (role !== 'site') return false;
  if (po.createdByRole !== 'site') return false;
  const appStatus = getPoApprovalStatus(po);
  if (appStatus === 'APPROVED') return false;
  if (billCount > 0) return false;
  if (appStatus === 'REVISION_REQUIRED') {
    return getPoRevisionTargetRole(po) === 'site';
  }
  return !po.officeReviewedBy;
}

export function getDoVerificationStatus(d: DeliveryOrder): DoVerificationStatus {
  return d.verificationStatus ?? 'VERIFIED';
}

export function isDoEditable(
  d: DeliveryOrder,
  billingDocs?: BillingAuditDoc[],
  role?: UserRole
): boolean {
  if (role === 'site') {
    const vStatus = getDoVerificationStatus(d);
    if (vStatus === 'VERIFIED') return false;
    if (d.billingDocNo || d.stoneInfo?.freightBillingDocNo || d.deductDocNo || d.isLocked) {
      return false;
    }
    return !isDoMaterialLocked(d, billingDocs) && !isDoFreightLocked(d, billingDocs);
  }
  const matLocked = isDoMaterialLocked(d, billingDocs);
  if (d.materialTrack === 'stone') {
    const frtLocked = isDoFreightLocked(d, billingDocs);
    const dedLocked =
      Boolean(d.deductDocNo) || d.stoneInfo?.destination === 'PLANT_A';
    return !matLocked || !frtLocked || !dedLocked;
  }
  const dedLocked =
    Boolean(d.deductDocNo) ||
    d.allocationMode === 'CENTRAL_STORE' ||
    d.allocationMode === 'MULTI';
  return !matLocked || !dedLocked;
}

export function isStoneWeightShortAlert(doItem: DeliveryOrder): boolean {
  if (doItem.materialTrack !== 'stone' || !doItem.stoneInfo) return false;
  return doItem.stoneInfo.weightDiffPct < -1;
}

export function computeStoneMetrics(params: {
  inBill: number;
  outBill: number;
  inScale: number;
  outScale: number;
  stoneUnitPrice: number;
  freightRate: number;
  freightWeightBasis?: FreightWeightBasis;
}) {
  const netBill = round2(Math.max(0, params.inBill - params.outBill));
  const netScale = round2(Math.max(0, params.inScale - params.outScale));
  const weightDiff = round2(netScale - netBill);
  const weightDiffPct = netBill > 0 ? round2((weightDiff / netBill) * 100) : 0;
  const stoneTotal = round2(netBill * params.stoneUnitPrice);
  const freightTotal =
    params.freightWeightBasis === 'INCLUDED_IN_MATERIAL'
      ? 0
      : params.freightWeightBasis === 'SCALE'
      ? round2(netScale * params.freightRate)
      : round2(netBill * params.freightRate);
  return { netBill, netScale, weightDiff, weightDiffPct, stoneTotal, freightTotal };
}

export function computeSiteYardBalances(
  deliveryOrders: DeliveryOrder[],
  materialIssues: MaterialIssueRecord[]
) {
  const map = new Map<
    string,
    {
      key: string;
      itemDescription: string;
      unit: string;
      receivedQty: number;
      issuedQty: number;
      remainingQty: number;
      avgUnitCost: number;
    }
  >();

  deliveryOrders
    .filter(
      (d) =>
        d.materialTrack === 'general' &&
        (d.allocationMode === 'CENTRAL_STORE' || d.allocationMode === 'MULTI')
    )
    .forEach((d) => {
      d.lines.forEach((line) => {
        const key = `${line.description.trim().toLowerCase()}__${line.unit.trim().toLowerCase()}`;
        const existing = map.get(key);
        if (!existing) {
          map.set(key, {
            key,
            itemDescription: line.description,
            unit: line.unit,
            receivedQty: line.quantity,
            issuedQty: 0,
            remainingQty: line.quantity,
            avgUnitCost: line.unitPriceExclVat,
          });
        } else {
          existing.receivedQty = round2(existing.receivedQty + line.quantity);
          existing.remainingQty = round2(existing.receivedQty - existing.issuedQty);
        }
      });
    });

  materialIssues.forEach((iss) => {
    const key = `${iss.itemDescription.trim().toLowerCase()}__${iss.unit.trim().toLowerCase()}`;
    const existing = map.get(key);
    if (existing) {
      existing.issuedQty = round2(existing.issuedQty + iss.issuedQty);
      existing.remainingQty = round2(existing.receivedQty - existing.issuedQty);
    }
  });

  return Array.from(map.values());
}

export function computePlantStoneStock(deliveryOrders: DeliveryOrder[]) {
  const map = new Map<
    string,
    {
      key: string;
      dropLocation: string;
      stoneType: string;
      unit: string;
      ticketCount: number;
      totalNetBill: number;
      totalNetScale: number;
    }
  >();
  deliveryOrders
    .filter(
      (d) =>
        d.materialTrack === 'stone' &&
        d.stoneInfo &&
        d.stoneInfo.destination === 'PLANT_A'
    )
    .forEach((d) => {
      const s = d.stoneInfo!;
      const dropLocation = d.kmRange?.trim() || 'ไม่ระบุจุดลง';
      const stoneType = s.stoneType.trim() || 'ไม่ระบุประเภท';
      const unit = s.unit?.trim() || d.lines[0]?.unit?.trim() || 'ตัน';
      const key = `${dropLocation}__${stoneType}__${unit}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          dropLocation,
          stoneType,
          unit,
          ticketCount: 1,
          totalNetBill: s.netBill,
          totalNetScale: s.netScale,
        });
      } else {
        existing.ticketCount += 1;
        existing.totalNetBill = round2(existing.totalNetBill + s.netBill);
        existing.totalNetScale = round2(existing.totalNetScale + s.netScale);
      }
    });
  return Array.from(map.values()).sort(
    (a, b) =>
      a.dropLocation.localeCompare(b.dropLocation, 'th') ||
      a.stoneType.localeCompare(b.stoneType, 'th') ||
      a.unit.localeCompare(b.unit, 'th')
  );
}

export function getPoVatMode(
  po: Pick<PurchaseOrder, 'hasVat' | 'vatMode'>
): PoVatMode {
  if (po.vatMode) return po.vatMode;
  return po.hasVat === false ? 'NO_VAT' : 'EXCL_VAT';
}

export function getPoLineUnitPriceExclVat(
  line: Pick<PurchaseOrderLine, 'unitPriceExclVat' | 'unitPriceInclVat'>,
  vatMode: PoVatMode
): number {
  const excl = Number(line.unitPriceExclVat || 0);
  const incl = Number(line.unitPriceInclVat || 0);
  if (vatMode === 'INCL_VAT' && incl > 0) {
    return excl > 0 ? excl : Math.round((incl / 1.07 + Number.EPSILON) * 10000) / 10000;
  }
  return excl;
}

export function computePoOrderedTotals(po: PurchaseOrder): {
  vatMode: PoVatMode;
  hasVat: boolean;
  vatFactor: number;
  orderedSubtotalExclVat: number;
  orderedVatAmount: number;
  orderedGrandTotal: number;
} {
  const vatMode = getPoVatMode(po);
  const hasVat = vatMode !== 'NO_VAT';
  const vatFactor = hasVat ? 1.07 : 1;

  if (vatMode === 'INCL_VAT') {
    const orderedGrandTotal = round2(
      po.lines.reduce((s, l) => {
        const inclUnit =
          Number(l.unitPriceInclVat || 0) > 0
            ? Number(l.unitPriceInclVat || 0)
            : round2(Number(l.unitPriceExclVat || 0) * 1.07);
        return s + round2(Number(l.orderedQty || 0) * inclUnit);
      }, 0)
    );
    const orderedVatAmount = round2((orderedGrandTotal * 7) / 107);
    const orderedSubtotalExclVat = round2(orderedGrandTotal - orderedVatAmount);
    return {
      vatMode,
      hasVat: true,
      vatFactor: 1.07,
      orderedSubtotalExclVat,
      orderedVatAmount,
      orderedGrandTotal,
    };
  }

  const orderedSubtotalExclVat = round2(
    po.lines.reduce(
      (s, l) => s + round2(Number(l.orderedQty || 0) * Number(l.unitPriceExclVat || 0)),
      0
    )
  );
  const orderedVatAmount = vatMode === 'EXCL_VAT' ? round2(orderedSubtotalExclVat * 0.07) : 0;
  const orderedGrandTotal = round2(orderedSubtotalExclVat + orderedVatAmount);
  return {
    vatMode,
    hasVat,
    vatFactor,
    orderedSubtotalExclVat,
    orderedVatAmount,
    orderedGrandTotal,
  };
}

export function isDoLinkedToPo(d: DeliveryOrder, po: PurchaseOrder): boolean {
  if (d.poId && d.poId === po.id) return true;
  return (
    d.materialTrack === po.materialTrack &&
    d.orderNo.trim().toLowerCase() === po.orderNo.trim().toLowerCase()
  );
}

export function isDoLinkedToPr(d: DeliveryOrder, pr: PurchaseRequisition): boolean {
  if (d.prId && d.prId === pr.id) return true;
  const cleanDoPrNo = (d.prNo || '').trim().toLowerCase();
  const cleanPrNo = pr.prNo.trim().toLowerCase();
  return Boolean(cleanDoPrNo && cleanPrNo && d.materialTrack === pr.materialTrack && cleanDoPrNo === cleanPrNo);
}

export interface PrPoTraceSummary {
  linkedPos: PurchaseOrder[];
  linkedPrs: PurchaseRequisition[];
  earlyDoCountWithoutPo: number;
}

export function resolvePrChainForDos(
  dos: DeliveryOrder[],
  purchaseOrders: PurchaseOrder[],
  purchaseRequisitions: PurchaseRequisition[] = []
): PrPoTraceSummary {
  const poMap = new Map<string, PurchaseOrder>();
  const prMap = new Map<string, PurchaseRequisition>();
  let earlyDoCountWithoutPo = 0;

  dos.forEach((d) => {
    const matchedPos = purchaseOrders.filter((po) => isDoLinkedToPo(d, po));
    if (matchedPos.length === 0) {
      earlyDoCountWithoutPo += 1;
    }
    matchedPos.forEach((po) => {
      poMap.set(po.id, po);
      const poPrIdSet = new Set(po.prIds || []);
      const poPrNoSet = new Set((po.prNos || []).map((n) => n.trim().toLowerCase()).filter(Boolean));
      purchaseRequisitions.forEach((pr) => {
        if (
          poPrIdSet.has(pr.id) ||
          poPrNoSet.has(pr.prNo.trim().toLowerCase()) ||
          pr.linkedPoId === po.id
        ) {
          prMap.set(pr.id, pr);
        }
      });
    });

    purchaseRequisitions.forEach((pr) => {
      if (isDoLinkedToPr(d, pr)) {
        prMap.set(pr.id, pr);
      }
    });
  });

  return {
    linkedPos: Array.from(poMap.values()),
    linkedPrs: Array.from(prMap.values()),
    earlyDoCountWithoutPo,
  };
}

export function matchDoLineToPoLine(
  doLine: DeliveryOrderLine,
  poLines: PurchaseOrderLine[]
): PurchaseOrderLine | undefined {
  if (doLine.poLineId) {
    const byId = poLines.find((pl) => pl.id === doLine.poLineId);
    if (byId) return byId;
  }
  const cleanCode = (doLine.itemCode || '').trim().toLowerCase();
  if (cleanCode) {
    const byCode = poLines.find(
      (pl) => pl.itemCode && pl.itemCode.trim().toLowerCase() === cleanCode
    );
    if (byCode) return byCode;
  }
  const cleanDesc = (doLine.description || '').trim().toLowerCase();
  if (cleanDesc) {
    return poLines.find((pl) => pl.description.trim().toLowerCase() === cleanDesc);
  }
  return undefined;
}

export function computePoStats(
  po: PurchaseOrder,
  projectDos: DeliveryOrder[],
  billingDocs: BillingAuditDoc[] = []
) {
  const vatTotals = computePoOrderedTotals(po);
  const orderedQty = round2(po.lines.reduce((s, l) => s + Number(l.orderedQty || 0), 0));
  const distinctUnits = new Set(
    po.lines.map((l) => (l.unit || '').trim()).filter(Boolean)
  );
  const hasMixedUnits = distinctUnits.size > 1;
  const linkedDos = projectDos.filter((d) => isDoLinkedToPo(d, po));
  const receivedQty = round2(linkedDos.reduce((s, d) => s + getDoTotalQty(d), 0));
  const remainingQty = round2(Math.max(0, orderedQty - receivedQty));
  const diffQty = round2(receivedQty - orderedQty);

  // Per-line check: catch hidden imbalance (e.g., 12mm short 50 & 20mm over 50) & price variance
  const receivedByLine = new Map<string, number>();
  let unmatchedQty = 0;
  let hasPriceVariance = false;
  linkedDos.forEach((d) => {
    d.lines.forEach((dl) => {
      const matched = matchDoLineToPoLine(dl, po.lines);
      const qty =
        d.materialTrack === 'stone' && d.stoneInfo
          ? d.stoneInfo.netScale || d.stoneInfo.netBill
          : Number(dl.quantity || 0);
      if (matched) {
        receivedByLine.set(matched.id, round2((receivedByLine.get(matched.id) || 0) + qty));
        const poUnit = getPoLineUnitPriceExclVat(matched, vatTotals.vatMode);
        if (poUnit > 0 && dl.unitPriceExclVat > 0) {
          const effUnit = q_effUnit(dl, qty);
          if (Math.abs(effUnit - poUnit) > 0.05 && Math.abs(dl.unitPriceExclVat - poUnit) > 0.05) {
            hasPriceVariance = true;
          }
        }
      } else {
        unmatchedQty = round2(unmatchedQty + qty);
      }
    });
  });

  let hasLineOver = false;
  let hasLineShort = false;
  let completedLinesCount = 0;
  po.lines.forEach((pl) => {
    const rec = receivedByLine.get(pl.id) || 0;
    const d = round2(rec - Number(pl.orderedQty || 0));
    if (d > 0.001) hasLineOver = true;
    if (d < -0.001) hasLineShort = true;
    if (d >= -0.001) completedLinesCount += 1;
  });
  const hasLineMismatch =
    linkedDos.length > 0 &&
    (unmatchedQty > 0.001 || (hasLineOver && hasLineShort));

  const orderedAmountExclVat = vatTotals.orderedSubtotalExclVat;
  const orderedGrandTotal = vatTotals.orderedGrandTotal;
  const receivedAmountExclVat = round2(
    linkedDos.reduce((s, d) => s + getDoTotalExclVat(d), 0)
  );
  const billedCount = linkedDos.filter((d) => Boolean(d.billingDocNo)).length;
  const paidCount = linkedDos.filter((d) => {
    if (d.paidDate) return true;
    if (!d.billingDocNo) return false;
    const bill = billingDocs.find((b) => b.docNo === d.billingDocNo);
    return bill?.status === 'จ่ายแล้ว';
  }).length;

  let status: 'ครบ' | 'ขาด' | 'เกิน' | 'รอรับเข้า' | 'ปิดจบขาด' | 'ยกเลิก' = 'รอรับเข้า';
  if (po.poStatus === 'CANCELLED') status = 'ยกเลิก';
  else if (po.poStatus === 'CLOSED_SHORT') status = 'ปิดจบขาด';
  else if (linkedDos.length === 0) status = 'รอรับเข้า';
  else if (hasLineOver && !hasLineShort && unmatchedQty <= 0.001) status = 'เกิน';
  else if (Math.abs(diffQty) < 0.001 && !hasLineMismatch && !hasLineOver) status = 'ครบ';
  else if (diffQty > 0.001 || hasLineOver) status = 'เกิน';
  else status = 'ขาด';

  return {
    orderedQty,
    receivedQty,
    remainingQty,
    diffQty,
    hasMixedUnits,
    totalLinesCount: po.lines.length,
    completedLinesCount,
    billCount: linkedDos.length,
    billedCount,
    paidCount,
    vatMode: vatTotals.vatMode,
    orderedAmountExclVat,
    orderedGrandTotal,
    receivedAmountExclVat,
    hasLineMismatch,
    hasPriceVariance,
    unmatchedQty,
    status,
  };
}

function q_effUnit(dl: DeliveryOrderLine, qty: number): number {
  return qty > 0 ? getLineTotalExclVat(dl) / qty : Number(dl.unitPriceExclVat || 0);
}

export interface PoDeliveryRound {
  roundNo: number;
  doItem: DeliveryOrder;
  billingDoc?: BillingAuditDoc;
  effectiveRrNo: string;
  effectivePaidDate: string;
  doSubtotalExclVat: number;
  doTotalInclVat: number;
  hasPriceDiff: boolean;
}

export interface PoLineDeductEntry {
  id: string;
  sourceType: 'DO' | 'ISSUE';
  date: string;
  contractor: string;
  job: string;
  qty: number;
  amountInclVat: number;
  deductDocNo: string;
  deductPeriod: string;
  isDeducted: boolean;
}

export interface PoLineCellByRound {
  roundNo: number;
  doId: string;
  receiptNo: string;
  qty: number;
  amountExclVat: number;
  unitPriceExclVat: number;
  hasPriceDiff: boolean;
  priceDiffPerUnit: number;
}

export interface PoLineControlRow {
  poLine: PurchaseOrderLine;
  orderedQty: number;
  orderedUnitPrice: number;
  orderedUnitPriceInclVat: number;
  orderedAmountExclVat: number;
  cellsByRound: PoLineCellByRound[];
  totalReceivedQty: number;
  remainingToReceiveQty: number;
  totalReceivedAmountExclVat: number;
  deductEntries: PoLineDeductEntry[];
  deductedQty: number;
  pendingDeductQty: number;
  remainingUnallocatedQty: number;
  deductedAmountInclVat: number;
  hasPriceVariance: boolean;
}

export interface PoUnmatchedDoLine {
  roundNo: number;
  doId: string;
  receiptNo: string;
  deliveryDate: string;
  line: DeliveryOrderLine;
  amountExclVat: number;
}

export interface PoDeductColumnMeta {
  key: string;
  contractor: string;
  deductDocNo: string;
  deductPeriod: string;
  date: string;
  isDeducted: boolean;
}

export interface PoControlMatrix {
  po: PurchaseOrder;
  vatMode: PoVatMode;
  hasVat: boolean;
  vatFactor: number;
  rounds: PoDeliveryRound[];
  lineRows: PoLineControlRow[];
  unmatchedDoLines: PoUnmatchedDoLine[];
  deductColumns: PoDeductColumnMeta[];
  deductColumnTotals: Record<string, number>;
  totalOrderedQty: number;
  totalReceivedQty: number;
  totalRemainingToReceiveQty: number;
  totalRemainingUnallocatedQty: number;
  orderedSubtotalExclVat: number;
  orderedVatAmount: number;
  orderedGrandTotal: number;
  receivedSubtotalExclVat: number;
  receivedVatAmount: number;
  receivedGrandTotal: number;
  totalDeductedInclVat: number;
  hasAnyPoPrice: boolean;
  hasPriceVariance: boolean;
  hasLineMismatch: boolean;
}

export function computePoControlMatrix(
  po: PurchaseOrder,
  projectDos: DeliveryOrder[],
  billingDocs: BillingAuditDoc[],
  materialIssues: MaterialIssueRecord[],
  deductionDocs: ContractorDeductionDoc[]
): PoControlMatrix {
  const poTotals = computePoOrderedTotals(po);
  const { vatMode, hasVat, vatFactor } = poTotals;

  const linkedDos = projectDos
    .filter((d) => isDoLinkedToPo(d, po))
    .sort(
      (a, b) =>
        (a.deliveryDate || '').localeCompare(b.deliveryDate || '') ||
        (a.savedAt || '').localeCompare(b.savedAt || '') ||
        a.receiptNo.localeCompare(b.receiptNo, 'th')
    );

  const rounds: PoDeliveryRound[] = linkedDos.map((doItem, idx) => {
    const bill = doItem.billingDocNo
      ? billingDocs.find(
          (b) => b.docNo === doItem.billingDocNo && b.billingLeg !== 'freight'
        )
      : undefined;
    const doSub = getDoTotalExclVat(doItem);
    const billFactor = bill ? (bill.hasVat ? 1.07 : 1) : vatFactor;
    let hasPriceDiff = false;
    doItem.lines.forEach((dl) => {
      const matched = matchDoLineToPoLine(dl, po.lines);
      const poPrice = matched ? getPoLineUnitPriceExclVat(matched, vatMode) : 0;
      if (matched && poPrice > 0 && dl.unitPriceExclVat > 0) {
        const effUnit =
          dl.quantity > 0 ? getLineTotalExclVat(dl) / dl.quantity : dl.unitPriceExclVat;
        if (Math.abs(effUnit - poPrice) > 0.05 && Math.abs(dl.unitPriceExclVat - poPrice) > 0.05) {
          hasPriceDiff = true;
        }
      }
    });
    return {
      roundNo: idx + 1,
      doItem,
      billingDoc: bill,
      effectiveRrNo: doItem.rrNo || bill?.rrNo || '',
      effectivePaidDate: doItem.paidDate || bill?.paidDate || '',
      doSubtotalExclVat: doSub,
      doTotalInclVat: round2(doSub * billFactor),
      hasPriceDiff,
    };
  });

  const unmatchedDoLines: PoUnmatchedDoLine[] = [];
  const lineRows: PoLineControlRow[] = po.lines.map((poLine) => {
    const orderedQty = round2(Number(poLine.orderedQty || 0));
    const orderedUnitPrice = getPoLineUnitPriceExclVat(poLine, vatMode);
    const orderedUnitPriceInclVat =
      vatMode === 'INCL_VAT'
        ? round2(Number(poLine.unitPriceInclVat || orderedUnitPrice * 1.07))
        : round2(orderedUnitPrice * vatFactor);
    const orderedAmountExclVat = round2(orderedQty * orderedUnitPrice);

    const cellsByRound: PoLineCellByRound[] = [];
    const deductEntries: PoLineDeductEntry[] = [];
    let totalReceivedQty = 0;
    let totalReceivedAmountExclVat = 0;
    let hasPriceVariance = false;

    rounds.forEach((round) => {
      const { doItem } = round;
      let cellQty = 0;
      let cellAmount = 0;
      let weightedUnitPrice = 0;
      let cellHasPriceDiff = false;
      let cellPriceDiff = 0;

      doItem.lines.forEach((dl) => {
        const matched = matchDoLineToPoLine(dl, po.lines);
        if (!matched || matched.id !== poLine.id) return;

        const q =
          doItem.materialTrack === 'stone' && doItem.stoneInfo
            ? doItem.stoneInfo.netScale || doItem.stoneInfo.netBill
            : Number(dl.quantity || 0);
        const amt = getLineTotalExclVat(dl);
        cellQty = round2(cellQty + q);
        cellAmount = round2(cellAmount + amt);

        const dlEffUnit = q > 0 ? amt / q : Number(dl.unitPriceExclVat || 0);
        if (orderedUnitPrice > 0 && dl.unitPriceExclVat > 0) {
          const diffRaw = round2(dl.unitPriceExclVat - orderedUnitPrice);
          const diffEff = round2(dlEffUnit - orderedUnitPrice);
          if (Math.abs(diffRaw) > 0.05 && Math.abs(diffEff) > 0.05) {
            cellHasPriceDiff = true;
            hasPriceVariance = true;
            cellPriceDiff = diffEff;
          }
        }

        // Contractor deductions attributable to this DO line
        const isSingleContractorDo =
          doItem.allocationMode !== 'CENTRAL_STORE' &&
          doItem.allocationMode !== 'MULTI' &&
          !(doItem.materialTrack === 'stone' && doItem.stoneInfo?.destination === 'PLANT_A') &&
          Boolean(doItem.contractor);

        if (isSingleContractorDo) {
          const dedDoc = doItem.deductDocNo
            ? deductionDocs.find((dd) => dd.docNo === doItem.deductDocNo)
            : undefined;
          const rateIncl =
            dl.contractorRateInclVat > 0
              ? dl.contractorRateInclVat
              : round2(dlEffUnit * vatFactor);
          deductEntries.push({
            id: `ded-do-${doItem.id}-${dl.id}`,
            sourceType: 'DO',
            date: dedDoc?.deductDate || doItem.deductDate || doItem.deliveryDate,
            contractor: doItem.contractor,
            job: doItem.job || '',
            qty: round2(q),
            amountInclVat: round2(q * rateIncl),
            deductDocNo: doItem.deductDocNo || '',
            deductPeriod: dedDoc?.deductPeriod || doItem.deductPeriod || '',
            isDeducted: Boolean(doItem.deductDocNo),
          });
        } else {
          // MULTI / CENTRAL_STORE material issues linked to this DO line
          const issues = materialIssues.filter(
            (m) => m.deliveryOrderId === doItem.id && m.deliveryOrderLineId === dl.id
          );
          issues.forEach((iss) => {
            const dedDoc = iss.deductDocNo
              ? deductionDocs.find((dd) => dd.docNo === iss.deductDocNo)
              : undefined;
            deductEntries.push({
              id: `ded-iss-${iss.id}`,
              sourceType: 'ISSUE',
              date: iss.issueDate,
              contractor: iss.contractor,
              job: iss.job || iss.kmRange || '',
              qty: round2(iss.issuedQty),
              amountInclVat: round2(iss.deductAmountInclVat),
              deductDocNo: iss.deductDocNo || '',
              deductPeriod: dedDoc?.deductPeriod || '',
              isDeducted: Boolean(iss.deductDocNo),
            });
          });
        }
      });

      if (cellQty > 0) {
        weightedUnitPrice = round2(cellAmount / cellQty);
      }

      totalReceivedQty = round2(totalReceivedQty + cellQty);
      totalReceivedAmountExclVat = round2(totalReceivedAmountExclVat + cellAmount);

      cellsByRound.push({
        roundNo: round.roundNo,
        doId: doItem.id,
        receiptNo: doItem.receiptNo,
        qty: cellQty,
        amountExclVat: cellAmount,
        unitPriceExclVat: weightedUnitPrice,
        hasPriceDiff: cellHasPriceDiff,
        priceDiffPerUnit: cellPriceDiff,
      });
    });

    const deductedQty = round2(
      deductEntries.filter((e) => e.isDeducted).reduce((s, e) => s + e.qty, 0)
    );
    const pendingDeductQty = round2(
      deductEntries.filter((e) => !e.isDeducted).reduce((s, e) => s + e.qty, 0)
    );
    const deductedAmountInclVat = round2(
      deductEntries.filter((e) => e.isDeducted).reduce((s, e) => s + e.amountInclVat, 0)
    );
    const remainingUnallocatedQty = round2(
      totalReceivedQty - deductedQty - pendingDeductQty
    );

    return {
      poLine,
      orderedQty,
      orderedUnitPrice,
      orderedUnitPriceInclVat,
      orderedAmountExclVat,
      cellsByRound,
      totalReceivedQty,
      remainingToReceiveQty: round2(orderedQty - totalReceivedQty),
      totalReceivedAmountExclVat,
      deductEntries,
      deductedQty,
      pendingDeductQty,
      remainingUnallocatedQty,
      deductedAmountInclVat,
      hasPriceVariance,
    };
  });

  // Collect unmatched DO lines
  rounds.forEach((round) => {
    round.doItem.lines.forEach((dl) => {
      const matched = matchDoLineToPoLine(dl, po.lines);
      if (!matched) {
        unmatchedDoLines.push({
          roundNo: round.roundNo,
          doId: round.doItem.id,
          receiptNo: round.doItem.receiptNo,
          deliveryDate: round.doItem.deliveryDate,
          line: dl,
          amountExclVat: getLineTotalExclVat(dl),
        });
      }
    });
  });

  // Build unique contractor deduction columns for Excel-style matrix
  const deductColMap = new Map<string, PoDeductColumnMeta>();
  lineRows.forEach((row) => {
    row.deductEntries.forEach((ent) => {
      const key = `${ent.contractor}__${ent.deductDocNo || 'PENDING'}__${ent.deductPeriod || ''}`;
      if (!deductColMap.has(key)) {
        deductColMap.set(key, {
          key,
          contractor: ent.contractor,
          deductDocNo: ent.deductDocNo,
          deductPeriod: ent.deductPeriod,
          date: ent.date,
          isDeducted: ent.isDeducted,
        });
      }
    });
  });
  const deductColumns = Array.from(deductColMap.values()).sort(
    (a, b) =>
      Number(b.isDeducted) - Number(a.isDeducted) ||
      (a.date || '').localeCompare(b.date || '') ||
      a.contractor.localeCompare(b.contractor, 'th')
  );

  const deductColumnTotals: Record<string, number> = {};
  deductColumns.forEach((dc) => {
    deductColumnTotals[dc.key] = round2(
      lineRows.reduce(
        (sum, r) =>
          sum +
          r.deductEntries
            .filter(
              (ent) =>
                `${ent.contractor}__${ent.deductDocNo || 'PENDING'}__${
                  ent.deductPeriod || ''
                }` === dc.key
            )
            .reduce((s, ent) => s + ent.qty, 0),
        0
      )
    );
  });

  const totalOrderedQty = round2(lineRows.reduce((s, r) => s + r.orderedQty, 0));
  const totalReceivedQty = round2(lineRows.reduce((s, r) => s + r.totalReceivedQty, 0));
  const totalRemainingToReceiveQty = round2(
    lineRows.reduce((s, r) => s + r.remainingToReceiveQty, 0)
  );
  const totalRemainingUnallocatedQty = round2(
    lineRows.reduce((s, r) => s + r.remainingUnallocatedQty, 0)
  );

  const orderedSubtotalExclVat = poTotals.orderedSubtotalExclVat;
  const orderedVatAmount = poTotals.orderedVatAmount;
  const orderedGrandTotal = poTotals.orderedGrandTotal;

  const receivedSubtotalExclVat = round2(
    rounds.reduce((s, r) => s + r.doSubtotalExclVat, 0)
  );
  const receivedVatAmount = hasVat ? round2(receivedSubtotalExclVat * 0.07) : 0;
  const receivedGrandTotal = round2(
    rounds.reduce((s, r) => s + r.doTotalInclVat, 0)
  );
  const totalDeductedInclVat = round2(
    lineRows.reduce((s, r) => s + r.deductedAmountInclVat, 0)
  );

  const hasAnyPoPrice = lineRows.some((r) => r.orderedUnitPrice > 0);
  const hasPriceVariance = lineRows.some((r) => r.hasPriceVariance);
  const stats = computePoStats(po, projectDos, billingDocs);

  return {
    po,
    vatMode,
    hasVat,
    vatFactor,
    rounds,
    lineRows,
    unmatchedDoLines,
    deductColumns,
    deductColumnTotals,
    totalOrderedQty,
    totalReceivedQty,
    totalRemainingToReceiveQty,
    totalRemainingUnallocatedQty,
    orderedSubtotalExclVat,
    orderedVatAmount,
    orderedGrandTotal,
    receivedSubtotalExclVat,
    receivedVatAmount,
    receivedGrandTotal,
    totalDeductedInclVat,
    hasAnyPoPrice,
    hasPriceVariance,
    hasLineMismatch: stats.hasLineMismatch,
  };
}

export interface BillingPoLineAudit {
  poLineId: string;
  description: string;
  unit: string;
  poOrderedQty: number;
  cumulativeReceivedQty: number;
  currentBillQty: number;
  poUnitPriceExclVat: number;
  currentBillAvgUnitPrice: number;
  qtyOverPo: number;
  priceDiffPerUnit: number;
  isPriceOverPo: boolean;
  isQtyOverPo: boolean;
}

export interface BillingPoAuditGroup {
  po: PurchaseOrder;
  linkedSelectedDos: DeliveryOrder[];
  poOrderedGrandTotal: number;
  cumulativeReceivedExclVat: number;
  currentBillExclVat: number;
  lineAudits: BillingPoLineAudit[];
  unmatchedSelectedLines: Array<{
    receiptNo: string;
    description: string;
    qty: number;
    unit: string;
  }>;
  hasClosedOrCancelledPo: boolean;
  hasAnyIssue: boolean;
}

export interface BillingPoAuditSummary {
  poGroups: BillingPoAuditGroup[];
  dosWithoutPo: DeliveryOrder[];
  dosWithUnknownPoNo: DeliveryOrder[];
  hasCriticalVariance: boolean;
  issues: string[];
}

export function computeBillingPoAudit(
  selectedDos: DeliveryOrder[],
  allDos: DeliveryOrder[],
  purchaseOrders: PurchaseOrder[]
): BillingPoAuditSummary {
  const dosWithoutPo: DeliveryOrder[] = [];
  const dosWithUnknownPoNo: DeliveryOrder[] = [];
  const groupMap = new Map<string, { po: PurchaseOrder; selected: DeliveryOrder[] }>();

  selectedDos.forEach((d) => {
    const matchedPo =
      (d.poId ? purchaseOrders.find((p) => p.id === d.poId) : undefined) ||
      (d.orderNo.trim()
        ? purchaseOrders.find(
            (p) =>
              p.materialTrack === d.materialTrack &&
              p.orderNo.trim().toLowerCase() === d.orderNo.trim().toLowerCase()
          )
        : undefined);

    if (!matchedPo) {
      if (!d.orderNo.trim()) dosWithoutPo.push(d);
      else dosWithUnknownPoNo.push(d);
      return;
    }

    const existing = groupMap.get(matchedPo.id);
    if (existing) {
      existing.selected.push(d);
    } else {
      groupMap.set(matchedPo.id, { po: matchedPo, selected: [d] });
    }
  });

  const issues: string[] = [];
  if (dosWithoutPo.length > 0) {
    issues.push(
      `มี DO ยังไม่ได้อ้างอิงเลขที่ PO (${dosWithoutPo.map((d) => d.receiptNo).join(', ')})`
    );
  }
  if (dosWithUnknownPoNo.length > 0) {
    issues.push(
      `เลขที่ PO ยังไม่มีในทะเบียน PO (${Array.from(
        new Set(dosWithUnknownPoNo.map((d) => d.orderNo))
      ).join(', ')})`
    );
  }

  const poGroups: BillingPoAuditGroup[] = [];
  let hasCriticalVariance = false;

  groupMap.forEach(({ po, selected }) => {
    const vatTotals = computePoOrderedTotals(po);
    const allPoDos = allDos.filter((d) => isDoLinkedToPo(d, po));
    const selectedIdSet = new Set(selected.map((d) => d.id));
    const hasClosedOrCancelledPo =
      po.poStatus === 'CLOSED_SHORT' || po.poStatus === 'CANCELLED';

    const lineAudits: BillingPoLineAudit[] = po.lines.map((pl) => {
      const poUnitPriceExclVat = getPoLineUnitPriceExclVat(pl, vatTotals.vatMode);
      let cumulativeReceivedQty = 0;
      let currentBillQty = 0;
      let currentBillAmount = 0;

      allPoDos.forEach((d) => {
        const isCurrent = selectedIdSet.has(d.id);
        d.lines.forEach((dl) => {
          const matched = matchDoLineToPoLine(dl, po.lines);
          if (!matched || matched.id !== pl.id) return;
          const q =
            d.materialTrack === 'stone' && d.stoneInfo
              ? d.stoneInfo.netScale || d.stoneInfo.netBill
              : Number(dl.quantity || 0);
          cumulativeReceivedQty = round2(cumulativeReceivedQty + q);
          if (isCurrent) {
            currentBillQty = round2(currentBillQty + q);
            currentBillAmount = round2(currentBillAmount + getLineTotalExclVat(dl));
          }
        });
      });

      const currentBillAvgUnitPrice =
        currentBillQty > 0 ? round2(currentBillAmount / currentBillQty) : 0;
      const qtyOverPo = round2(Math.max(0, cumulativeReceivedQty - Number(pl.orderedQty || 0)));
      const isQtyOverPo = qtyOverPo > 0.001 && currentBillQty > 0;
      const priceDiffPerUnit =
        poUnitPriceExclVat > 0 && currentBillAvgUnitPrice > 0
          ? round2(currentBillAvgUnitPrice - poUnitPriceExclVat)
          : 0;
      const isPriceOverPo = priceDiffPerUnit > 0.05;

      return {
        poLineId: pl.id,
        description: pl.description,
        unit: pl.unit,
        poOrderedQty: round2(Number(pl.orderedQty || 0)),
        cumulativeReceivedQty,
        currentBillQty,
        poUnitPriceExclVat,
        currentBillAvgUnitPrice,
        qtyOverPo,
        priceDiffPerUnit,
        isPriceOverPo,
        isQtyOverPo,
      };
    });

    const unmatchedSelectedLines: Array<{
      receiptNo: string;
      description: string;
      qty: number;
      unit: string;
    }> = [];
    selected.forEach((d) => {
      d.lines.forEach((dl) => {
        if (!matchDoLineToPoLine(dl, po.lines)) {
          unmatchedSelectedLines.push({
            receiptNo: d.receiptNo,
            description: dl.description,
            qty: Number(dl.quantity || 0),
            unit: dl.unit,
          });
        }
      });
    });

    const priceOverLines = lineAudits.filter((l) => l.isPriceOverPo);
    const qtyOverLines = lineAudits.filter((l) => l.isQtyOverPo);
    const hasAnyIssue =
      hasClosedOrCancelledPo ||
      priceOverLines.length > 0 ||
      qtyOverLines.length > 0 ||
      unmatchedSelectedLines.length > 0;

    if (hasClosedOrCancelledPo) {
      hasCriticalVariance = true;
      issues.push(
        `PO ${po.orderNo} มีสถานะ "${po.poStatus === 'CANCELLED' ? 'ยกเลิก' : 'ปิดจบยอดขาด'}" แล้ว`
      );
    }
    if (priceOverLines.length > 0) {
      hasCriticalVariance = true;
      issues.push(
        `PO ${po.orderNo}: ราคาใน DO/บิล สูงกว่า PO (${priceOverLines
          .map((l) => `${l.description} +${formatCurrency(l.priceDiffPerUnit)}`)
          .join(', ')})`
      );
    }
    if (qtyOverLines.length > 0) {
      hasCriticalVariance = true;
      issues.push(
        `PO ${po.orderNo}: จำนวนรับสะสมเกินสั่งใน PO (${qtyOverLines
          .map((l) => `${l.description} เกิน +${formatNumber(l.qtyOverPo)}`)
          .join(', ')})`
      );
    }
    if (unmatchedSelectedLines.length > 0) {
      hasCriticalVariance = true;
      issues.push(
        `PO ${po.orderNo}: พบรายการใน DO ที่ไม่มีในใบ PO (${unmatchedSelectedLines.length} รายการ)`
      );
    }

    poGroups.push({
      po,
      linkedSelectedDos: selected,
      poOrderedGrandTotal: vatTotals.orderedGrandTotal,
      cumulativeReceivedExclVat: round2(
        allPoDos.reduce((s, d) => s + getDoTotalExclVat(d), 0)
      ),
      currentBillExclVat: round2(selected.reduce((s, d) => s + getDoTotalExclVat(d), 0)),
      lineAudits,
      unmatchedSelectedLines,
      hasClosedOrCancelledPo,
      hasAnyIssue,
    });
  });

  if (dosWithUnknownPoNo.length > 0) {
    hasCriticalVariance = true;
  }

  return {
    poGroups,
    dosWithoutPo,
    dosWithUnknownPoNo,
    hasCriticalVariance,
    issues,
  };
}

export function computeBoqStats(boq: BoqItem, projectDos: DeliveryOrder[]) {
  const variance = round2(boq.actualSiteQty - boq.contractQty);
  const contractTotal = round2(boq.contractQty * boq.unitPrice);
  const matchedDos = projectDos.filter((d) => {
    if (d.boqItemId && d.boqItemId === boq.id) return true;
    const label = d.boqCodeOrLabel.trim().toLowerCase();
    return (
      label !== '' &&
      (label === boq.itemCode.trim().toLowerCase() ||
        label === boq.description.trim().toLowerCase())
    );
  });
  const receivedQty = round2(matchedDos.reduce((sum, d) => sum + getDoTotalQty(d), 0));
  const baseQty = boq.actualSiteQty > 0 ? boq.actualSiteQty : boq.contractQty;
  const remainingQty = round2(baseQty - receivedQty);
  const percentUsed = baseQty > 0 ? Math.min(999, round2((receivedQty / baseQty) * 100)) : 0;

  let status: 'ปกติ' | 'ใกล้เต็มงบ' | 'เกิน BOQ' = 'ปกติ';
  if (remainingQty < 0) status = 'เกิน BOQ';
  else if (percentUsed >= 85) status = 'ใกล้เต็มงบ';

  return {
    variance,
    contractTotal,
    receivedQty,
    remainingQty,
    percentUsed,
    status,
  };
}

export function generateNextDocNo(prefix: string, existingDocNos: string[]): string {
  const now = new Date();
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const fullPrefix = `${prefix}-${ym}-`;
  let maxSeq = 0;
  existingDocNos.forEach((docNo) => {
    if (docNo.startsWith(fullPrefix)) {
      const seq = Number(docNo.slice(fullPrefix.length));
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  });
  return `${fullPrefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export function generateNextFreightBillingPeriod(
  supplier: string,
  billingDocs: BillingAuditDoc[],
  excludeDocId?: string,
  referenceDateIso?: string
): { nextPeriod: string; lastPeriod: string; existingCount: number } {
  const cleanSupplier = supplier.trim().toLowerCase();
  const baseDate = referenceDateIso ? new Date(`${referenceDateIso}T00:00:00`) : new Date();
  const safeYear = Number.isNaN(baseDate.getTime())
    ? new Date().getFullYear()
    : baseDate.getFullYear();
  const yearBe2 = String(safeYear + 543).slice(-2);

  if (!cleanSupplier) {
    return { nextPeriod: `งวด 1/${yearBe2}`, lastPeriod: '', existingCount: 0 };
  }

  const transporterDocs = billingDocs
    .filter(
      (doc) =>
        doc.billingLeg === 'freight' &&
        doc.id !== excludeDocId &&
        doc.supplier.trim().toLowerCase() === cleanSupplier &&
        Boolean(doc.billingPeriod?.trim())
    )
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  if (transporterDocs.length === 0) {
    return { nextPeriod: `งวด 1/${yearBe2}`, lastPeriod: '', existingCount: 0 };
  }

  const lastPeriod = (transporterDocs[0].billingPeriod || '').trim();
  let maxSeqSameYear = 0;
  let maxSeqNoSlash = 0;
  let hasSlashFormat = false;

  transporterDocs.forEach((doc) => {
    const period = (doc.billingPeriod || '').trim();
    const slashMatch = period.match(/(\d+)\s*\/\s*(\d{2,4})/);
    if (slashMatch) {
      hasSlashFormat = true;
      const seq = Number(slashMatch[1]);
      const yr = slashMatch[2].slice(-2);
      if (yr === yearBe2 && seq > maxSeqSameYear) {
        maxSeqSameYear = seq;
      }
      return;
    }
    const numMatch = period.match(/(\d+)/);
    if (numMatch) {
      const seq = Number(numMatch[1]);
      if (seq > maxSeqNoSlash) maxSeqNoSlash = seq;
    }
  });

  const nextPeriod = hasSlashFormat
    ? `งวด ${maxSeqSameYear + 1}/${yearBe2}`
    : maxSeqNoSlash > 0
    ? `งวด ${maxSeqNoSlash + 1}`
    : `งวด ${transporterDocs.length + 1}/${yearBe2}`;

  return {
    nextPeriod,
    lastPeriod,
    existingCount: transporterDocs.length,
  };
}

export function parsePaymentTermDays(paymentTermText?: string): number | null {
  const clean = (paymentTermText || '').trim().toLowerCase();
  if (!clean) return null;
  if (clean.includes('เงินสด') || clean.includes('cash') || clean.includes('cod')) {
    return 0;
  }
  const match = clean.match(/(\d+)\s*(วัน|day)/i) || clean.match(/credit\s*(\d+)/i);
  if (match) {
    const days = Number(match[1]);
    return Number.isFinite(days) && days >= 0 && days <= 365 ? days : null;
  }
  return null;
}

export const DEFAULT_PENDING_DEDUCT_PERIOD = 'รอตัดในงวดงาน (IPC)';

export function formatSettledDeductPeriod(ipcPeriod: string, ipcDocNo: string): string {
  const cleanPeriod = (ipcPeriod || '').trim() || 'งวดงาน';
  const cleanDocNo = (ipcDocNo || '').trim();
  return cleanDocNo ? `${cleanPeriod} (${cleanDocNo})` : cleanPeriod;
}

export function generateNextDeductPeriod(
  contractor: string,
  deductionDocs: ContractorDeductionDoc[],
  excludeDocId?: string
): string {
  const clean = contractor.trim().toLowerCase();
  if (!clean) return 'งวดที่ 1';
  const contractorDocs = deductionDocs.filter(
    (d) =>
      d.id !== excludeDocId &&
      d.contractor.trim().toLowerCase() === clean &&
      Boolean(d.deductPeriod?.trim())
  );
  if (contractorDocs.length === 0) return 'งวดที่ 1';
  let maxSeq = 0;
  contractorDocs.forEach((d) => {
    const m = d.deductPeriod.match(/(\d+)/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  });
  return `งวดที่ ${maxSeq > 0 ? maxSeq + 1 : contractorDocs.length + 1}`;
}

export function parseBoqTabularText(raw: string, projectId: string): Omit<BoqItem, 'id'>[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return [];

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const rows: Omit<BoqItem, 'id'>[] = [];

  lines.forEach((line, idx) => {
    const cols = line.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 3) return;
    if (
      idx === 0 &&
      (cols[0].includes('หมวด') || cols[1].includes('รหัส') || cols[2].includes('รายการ'))
    ) {
      return;
    }
    const cleanNum = (s: string) => {
      const n = Number(String(s || '').replace(/,/g, ''));
      return Number.isFinite(n) ? n : 0;
    };
    const contractQty = cleanNum(cols[4]);
    const actualSiteQty = cols[5] ? cleanNum(cols[5]) : contractQty;
    rows.push({
      projectId,
      category: cols[0] || 'งานโครงสร้าง',
      itemCode: cols[1] || `BOQ-${String(rows.length + 1).padStart(3, '0')}`,
      description: cols[2] || 'รายการไม่ระบุชื่อ',
      unit: cols[3] || 'หน่วย',
      contractQty,
      actualSiteQty,
      unitPrice: cleanNum(cols[6] || cols[7]),
    });
  });

  return rows;
}

export function isSubcontractPendingOfficeReview(s: SubcontractEntry): boolean {
  return s.status === 'PENDING_APPROVAL' && !s.officeReviewedBy;
}

export function getSubcontractRevisionTargetRole(s: SubcontractEntry): 'office' | 'site' {
  if (s.revisionTargetRole === 'office' || s.revisionTargetRole === 'site') {
    return s.revisionTargetRole;
  }
  return s.createdByRole === 'site' ? 'site' : 'office';
}

export function canEditSubcontractByRole(
  s: SubcontractEntry,
  role: UserRole,
  isReadOnly = false
): boolean {
  if (isReadOnly) return false;
  if (role === 'admin' || role === 'office') return true;
  // Site can edit their own contracts only while DRAFT, unreviewed PENDING_APPROVAL, or REVISION_REQUIRED sent to site
  if (s.createdByRole !== 'site') return false;
  if (s.status === 'DRAFT') return true;
  if (s.status === 'PENDING_APPROVAL') return !s.officeReviewedBy;
  if (s.status === 'REVISION_REQUIRED') {
    return getSubcontractRevisionTargetRole(s) === 'site';
  }
  return false;
}

export function canPrintSubcontract(s: SubcontractEntry, role: UserRole): boolean {
  if (s.status !== 'ACTIVE' && s.status !== 'CLOSED') return false;
  return role !== 'site' || s.createdByRole === 'site';
}

export function canViewSubcontractPrices(s: SubcontractEntry, role: UserRole): boolean {
  return role !== 'site' || s.createdByRole === 'site';
}

export interface ProjectDeletionEligibility {
  canDelete: boolean;
  totalTxCount: number;
  boqCount: number;
  priceCatalogCount: number;
  localPartnerCount: number;
  blockingReasons: string[];
}

export function getProjectDeletionEligibility(
  projectId: string,
  workspace: ProjectWorkspaceData
): ProjectDeletionEligibility {
  const prCount = (workspace.purchaseRequisitions || []).filter(
    (x) => x.projectId === projectId
  ).length;
  const poCount = (workspace.purchaseOrders || []).filter(
    (x) => x.projectId === projectId
  ).length;
  const doCount = (workspace.deliveryOrders || []).filter(
    (x) => x.projectId === projectId
  ).length;
  const issueCount = (workspace.materialIssues || []).filter(
    (x) => x.projectId === projectId
  ).length;
  const billingCount = (workspace.billingDocs || []).filter(
    (x) => x.projectId === projectId
  ).length;
  const deductCount = (workspace.deductionDocs || []).filter(
    (x) => x.projectId === projectId
  ).length;
  const expenseCount = (workspace.manualExpenses || []).filter(
    (x) => x.projectId === projectId
  ).length;
  const subcontractCount = (workspace.subcontracts || []).filter(
    (x) => x.projectId === projectId
  ).length;
  const inspectionCount = (workspace.siteInspections || []).filter(
    (x) => x.projectId === projectId
  ).length;
  const ipcCount = (workspace.ipcDocs || []).filter(
    (x) => x.projectId === projectId
  ).length;
  const retentionCount = (workspace.retentionEntries || []).filter(
    (x) => x.projectId === projectId
  ).length;

  const totalTxCount =
    prCount +
    poCount +
    doCount +
    issueCount +
    billingCount +
    deductCount +
    expenseCount +
    subcontractCount +
    inspectionCount +
    ipcCount +
    retentionCount;

  const blockingReasons: string[] = [];
  if (prCount > 0) blockingReasons.push(`ใบขอสั่งซื้อ PR (${prCount})`);
  if (poCount > 0) blockingReasons.push(`ใบสั่งซื้อ PO (${poCount})`);
  if (doCount > 0) blockingReasons.push(`บิลส่งของ DO (${doCount})`);
  if (issueCount > 0) blockingReasons.push(`ใบเบิกคลัง (${issueCount})`);
  if (billingCount > 0) blockingReasons.push(`ชุดวางบิล VR/FRT (${billingCount})`);
  if (deductCount > 0) blockingReasons.push(`ใบหักผู้รับเหมา DED (${deductCount})`);
  if (expenseCount > 0) blockingReasons.push(`ค่าใช้จ่ายรายเดือน (${expenseCount})`);
  if (subcontractCount > 0) blockingReasons.push(`สัญญาผู้รับเหมาช่วง (${subcontractCount})`);
  if (inspectionCount > 0) blockingReasons.push(`ใบตรวจรับงาน QC (${inspectionCount})`);
  if (ipcCount > 0) blockingReasons.push(`ใบเบิกงวด IPC (${ipcCount})`);
  if (retentionCount > 0) blockingReasons.push(`รายการเงินประกัน (${retentionCount})`);

  const boqCount = (workspace.boqItems || []).filter(
    (x) => x.projectId === projectId
  ).length;
  const priceCatalogCount =
    (workspace.concretePrices || []).filter((x) => x.projectId === projectId).length +
    (workspace.contractorPrices || []).filter((x) => x.projectId === projectId).length +
    (workspace.freightPrices || []).filter((x) => x.projectId === projectId).length +
    (workspace.stonePrices || []).filter((x) => x.projectId === projectId).length;
  const localPartnerCount = (workspace.partners || []).filter((p) => {
    const isLocalScope =
      p.scope === 'PROJECT' || (p.scope === undefined && p.source === 'SITE_QUICK');
    const origin = p.originProjectId || p.projectId;
    return isLocalScope && origin === projectId;
  }).length;

  return {
    canDelete: totalTxCount === 0,
    totalTxCount,
    boqCount,
    priceCatalogCount,
    localPartnerCount,
    blockingReasons,
  };
}


