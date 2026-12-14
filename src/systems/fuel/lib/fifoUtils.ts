/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Receipt, Disbursement } from "../types";

export interface FuelLot {
  receiptId: string;
  receiptDate: string;
  merchantName: string;
  originalQty: number;
  remainingQty: number;
  unitPrice: number;
  unit: string;
}

export interface LotUsage {
  receiptId: string;
  receiptDate: string;
  merchantName: string;
  qtyUsed: number;
  unitPrice: number;
  subtotal: number;
}

export interface FifoCostResult {
  effectiveUnitPrice: number;
  totalCost: number;
  lotsUsed: LotUsage[];
  activeLots: FuelLot[];
  availableStockInLots: number;
  hasSufficientStock: boolean;
}

/**
 * Calculates current active fuel lots remaining in stock for a given tank name using FIFO.
 */
export function getActiveFuelLots(
  tankName: string,
  receipts: Receipt[],
  disbursements: Disbursement[],
  excludeDisbursementId?: string
): FuelLot[] {
  if (!tankName || tankName.trim() === "") return [];

  // Filter valid receipts for this tank (ignore non-approved or rejected if status is set, or include all non-rejected)
  const tankReceipts = receipts
    .filter((r) => r["ชื่อสินค้า (คลัง)"] === tankName && r.สถานะ !== "ไม่อนุมัติ")
    .map((r) => ({
      receiptId: r.IDรายการ,
      receiptDate: r.วันที่รับเข้า || "",
      merchantName: r.ร้านค้า || "-",
      originalQty: Number(r.จำนวนที่ซื้อ) || 0,
      remainingQty: Number(r.จำนวนที่ซื้อ) || 0,
      unitPrice: Number(r.ราคา) || 0,
      unit: r.หน่วยนับ || "ลิตร",
    }))
    .sort((a, b) => {
      const dateA = new Date(a.receiptDate).getTime() || 0;
      const dateB = new Date(b.receiptDate).getTime() || 0;
      if (dateA !== dateB) return dateA - dateB; // Oldest receipts first
      return a.receiptId.localeCompare(b.receiptId);
    });

  // Filter disbursements for this tank to deduct stock chronologically
  const tankDisbursements = disbursements
    .filter((d) => d["ชื่อสินค้า (คลัง)"] === tankName && d.สถานะ !== "ไม่อนุมัติ")
    .filter((d) => !excludeDisbursementId || d.IDรายการ !== excludeDisbursementId)
    .sort((a, b) => {
      const dateA = new Date(a.วันที่).getTime() || 0;
      const dateB = new Date(b.วันที่).getTime() || 0;
      if (dateA !== dateB) return dateA - dateB;
      return a.IDรายการ.localeCompare(b.IDรายการ);
    });

  // Deduct disbursement quantities sequentially from oldest available receipts (FIFO)
  for (const d of tankDisbursements) {
    let needed = Number(d.จำนวนที่จ่าย) || 0;

    for (const lot of tankReceipts) {
      if (needed <= 0) break;
      if (lot.remainingQty <= 0) continue;

      const take = Math.min(lot.remainingQty, needed);
      lot.remainingQty -= take;
      needed -= take;
    }
  }

  // Filter out exhausted lots (remainingQty > 0)
  return tankReceipts.filter((lot) => lot.remainingQty > 0.0001);
}

/**
 * Calculates the FIFO cost, average price per unit, and lot breakdown for a requested disbursement quantity.
 */
export function calculateFifoDisbursementCost(
  tankName: string,
  requestQty: number,
  receipts: Receipt[],
  disbursements: Disbursement[],
  fallbackPrice: number = 0,
  excludeDisbursementId?: string
): FifoCostResult {
  const activeLots = getActiveFuelLots(tankName, receipts, disbursements, excludeDisbursementId);
  const totalAvailableInLots = activeLots.reduce((sum, lot) => sum + lot.remainingQty, 0);

  const qtyToDisburse = Math.max(0, requestQty || 0);
  if (qtyToDisburse <= 0) {
    const defaultPrice = activeLots.length > 0 ? activeLots[0].unitPrice : fallbackPrice;
    return {
      effectiveUnitPrice: defaultPrice,
      totalCost: 0,
      lotsUsed: [],
      activeLots,
      availableStockInLots: totalAvailableInLots,
      hasSufficientStock: totalAvailableInLots >= qtyToDisburse,
    };
  }

  let remainingToFulfill = qtyToDisburse;
  let totalCost = 0;
  const lotsUsed: LotUsage[] = [];

  for (const lot of activeLots) {
    if (remainingToFulfill <= 0) break;

    const qtyFromThisLot = Math.min(lot.remainingQty, remainingToFulfill);
    const subtotal = qtyFromThisLot * lot.unitPrice;

    totalCost += subtotal;
    remainingToFulfill -= qtyFromThisLot;

    lotsUsed.push({
      receiptId: lot.receiptId,
      receiptDate: lot.receiptDate,
      merchantName: lot.merchantName,
      qtyUsed: qtyFromThisLot,
      unitPrice: lot.unitPrice,
      subtotal,
    });
  }

  // If requestQty exceeds available stock in lots, price the excess at fallback or latest lot price
  if (remainingToFulfill > 0) {
    const defaultUncoveredPrice =
      activeLots.length > 0
        ? activeLots[activeLots.length - 1].unitPrice
        : fallbackPrice;
    const excessCost = remainingToFulfill * defaultUncoveredPrice;
    totalCost += excessCost;
  }

  const effectiveUnitPrice = qtyToDisburse > 0 ? totalCost / qtyToDisburse : fallbackPrice;

  return {
    effectiveUnitPrice,
    totalCost,
    lotsUsed,
    activeLots,
    availableStockInLots: totalAvailableInLots,
    hasSufficientStock: totalAvailableInLots >= qtyToDisburse,
  };
}

/**
 * Gets the active current reference price for a tank based on its oldest remaining lot in stock.
 */
export function getActiveTankFifoPrice(
  tankName: string,
  receipts: Receipt[],
  disbursements: Disbursement[],
  fallbackPrice: number = 0
): number {
  const activeLots = getActiveFuelLots(tankName, receipts, disbursements);
  if (activeLots.length > 0) {
    return activeLots[0].unitPrice;
  }
  return fallbackPrice;
}
