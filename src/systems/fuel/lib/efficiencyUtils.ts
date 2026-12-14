/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Disbursement, FuelEfficiencyRule } from "../types";

export interface EfficiencyResult {
  hasData: boolean;
  kmPerLiter?: number;
  kmDiff?: number;
  liters?: number;
  status: "excellent" | "normal" | "warning" | "unknown";
  label: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
}

/**
 * Calculate Km/L efficiency for a disbursement by comparing with previous entry for the same vehicle
 */
export function calculateFuelEfficiency(
  current: Disbursement,
  allDisbursements: Disbursement[] = [],
  customRule?: FuelEfficiencyRule
): EfficiencyResult {
  const vehicle = String(current.ทะเบียน || "").trim().toLowerCase();
  if (!vehicle) {
    return {
      hasData: false,
      status: "unknown",
      label: "ไม่ระบุทะเบียนรถ",
      badgeBg: "bg-slate-100",
      badgeText: "text-slate-500",
      badgeBorder: "border-slate-200"
    };
  }

  const rawCurrMileage = current["เลขไมล์/ชั่วโมงการทำงาน"] || (current as any).เลขไมล์;
  const currMileage = parseFloat(String(rawCurrMileage || "").replace(/,/g, ""));
  const liters = parseFloat(String(current.จำนวนที่จ่าย || 0).replace(/,/g, ""));

  if (isNaN(currMileage) || currMileage <= 0 || isNaN(liters) || liters <= 0) {
    return {
      hasData: false,
      status: "unknown",
      label: "ไม่มีเลขไมล์/ลิตร",
      badgeBg: "bg-slate-100",
      badgeText: "text-slate-500",
      badgeBorder: "border-slate-200"
    };
  }

  // Find previous entries for the same vehicle
  const vehicleEntries = allDisbursements
    .filter((d) => {
      const v = String(d.ทะเบียน || "").trim().toLowerCase();
      if (v !== vehicle) return false;
      if (d.IDรายการ === current.IDรายการ) return false;
      const m = parseFloat(String(d["เลขไมล์/ชั่วโมงการทำงาน"] || (d as any).เลขไมล์ || "").replace(/,/g, ""));
      return !isNaN(m) && m > 0 && m < currMileage;
    })
    .sort((a, b) => {
      const mA = parseFloat(String(a["เลขไมล์/ชั่วโมงการทำงาน"] || (a as any).เลขไมล์ || "").replace(/,/g, ""));
      const mB = parseFloat(String(b["เลขไมล์/ชั่วโมงการทำงาน"] || (b as any).เลขไมล์ || "").replace(/,/g, ""));
      return mB - mA; // Nearest lower mileage
    });

  if (vehicleEntries.length === 0) {
    return {
      hasData: true,
      kmPerLiter: 0,
      kmDiff: 0,
      liters,
      status: "normal",
      label: `เลขไมล์ตั้งต้น: ${currMileage.toLocaleString()} กม.`,
      badgeBg: "bg-sky-50",
      badgeText: "text-sky-700",
      badgeBorder: "border-sky-200"
    };
  }

  const prev = vehicleEntries[0];
  const prevMileage = parseFloat(String(prev["เลขไมล์/ชั่วโมงการทำงาน"] || (prev as any).เลขไมล์ || "").replace(/,/g, ""));
  const kmDiff = currMileage - prevMileage;

  if (kmDiff <= 0) {
    return {
      hasData: false,
      status: "unknown",
      label: "ระยะทางไม่เพิ่มขึ้น",
      badgeBg: "bg-slate-100",
      badgeText: "text-slate-500",
      badgeBorder: "border-slate-200"
    };
  }

  const kmPerLiter = kmDiff / liters;

  // Thresholds evaluation:
  // Using dynamic customRule if provided, otherwise default to 7.0 and 4.0 km/L
  const excellentThreshold = customRule?.excellentThreshold ?? 7.0;
  const normalThreshold = customRule?.normalThreshold ?? 4.0;

  if (kmPerLiter >= excellentThreshold) {
    return {
      hasData: true,
      kmPerLiter,
      kmDiff,
      liters,
      status: "excellent",
      label: `⚡ ${kmPerLiter.toFixed(1)} กม./ลิตร (วิ่งได้ ${kmDiff.toLocaleString()} กม.)`,
      badgeBg: "bg-emerald-50",
      badgeText: "text-emerald-700 font-extrabold",
      badgeBorder: "border-emerald-300"
    };
  } else if (kmPerLiter >= normalThreshold) {
    return {
      hasData: true,
      kmPerLiter,
      kmDiff,
      liters,
      status: "normal",
      label: `🚗 ${kmPerLiter.toFixed(1)} กม./ลิตร (วิ่งได้ ${kmDiff.toLocaleString()} กม.)`,
      badgeBg: "bg-amber-50",
      badgeText: "text-amber-800 font-extrabold",
      badgeBorder: "border-amber-300"
    };
  } else {
    return {
      hasData: true,
      kmPerLiter,
      kmDiff,
      liters,
      status: "warning",
      label: `⚠️ ${kmPerLiter.toFixed(1)} กม./ลิตร (ค่อนข้างสิ้นเปลือง)`,
      badgeBg: "bg-rose-50",
      badgeText: "text-rose-700 font-extrabold",
      badgeBorder: "border-rose-300"
    };
  }
}
