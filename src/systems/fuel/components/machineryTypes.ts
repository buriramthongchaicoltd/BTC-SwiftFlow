import { Vehicle, RepairTicket, RelocationRequest } from "../types";

export interface FuelLogItem {
  id: string;
  date: string;
  project: string;
  driver: string;
  odometer: number;
  deltaKm: number;
  liters: number;
  cost: number;
  kmPerLiter: number | null;
  litersPerHour: number | null;
  fuelName: string;
  slipNo: string;
}

export interface AggregatedMachine {
  plate: string;
  vehicleObj?: Vehicle;
  vehicleType: string;
  brand: string;
  isHeavyMachine: boolean;
  currentProject: string;
  currentDriver: string;
  currentOdometer: number;
  realTimeStatus: "พร้อมใช้งาน" | "กำลังซ่อมบำรุง" | "อยู่ระหว่างแจ้งย้าย";
  statusDetails: string;
  activeTicket?: RepairTicket;
  activeRelocation?: RelocationRequest;
  totalFuelCost: number;
  totalFuelLiters: number;
  refillCount: number;
  firstFuelDate: string;
  latestFuelDate: string;
  activeDaysSpan: number;
  fuelLogs: FuelLogItem[];
  totalDeltaKm: number;
  totalLitersWithDelta: number;
  avgKmPerLiter: number | null;
  avgLitersPerHour: number | null;
  totalRepairCost: number;
  repairTicketCount: number;
  latestTicket: RepairTicket | null;
  machineTickets: RepairTicket[];
}

export interface FleetKPIs {
  totalCount: number;
  readyCount: number;
  repairCount: number;
  relocateCount: number;
  totalFuelCost: number;
  totalFuelLiters: number;
  totalRefillTrans: number;
  activeMachinesCount: number;
  fleetAvgKmPerLiter: number | null;
  totalRepairCost: number;
  totalRepairTickets: number;
}

export interface ProjectMachinerySummary {
  name: string;
  machineCount: number;
  readyCount: number;
  repairCount: number;
  relocateCount: number;
  fuelCost: number;
  fuelLiters: number;
}

// Helpers
export function parseDateObj(dateVal: any): { year: number; month: number; day: number } | null {
  if (!dateVal) return null;
  const str = String(dateVal).trim();
  if (!str) return null;

  const dmyMatch = str.match(/^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})/);
  if (dmyMatch) {
    let year = parseInt(dmyMatch[3], 10);
    if (year > 2400) year -= 543;
    return { year, month: parseInt(dmyMatch[2], 10) - 1, day: parseInt(dmyMatch[1], 10) };
  }

  const ymdMatch = str.match(/^(\d{4})[/\-](\d{1,2})[/\-](\d{1,2})/);
  if (ymdMatch) {
    let year = parseInt(ymdMatch[1], 10);
    if (year > 2400) year -= 543;
    return { year, month: parseInt(ymdMatch[2], 10) - 1, day: parseInt(ymdMatch[3], 10) };
  }

  const d = new Date(str);
  if (!isNaN(d.getTime())) {
    let year = d.getFullYear();
    if (year > 2400) year -= 543;
    return { year, month: d.getMonth(), day: d.getDate() };
  }
  return null;
}

export function parseNum(val: any): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === "number") return isNaN(val) ? 0 : val;
  const str = String(val).replace(/,/g, "").trim();
  const num = parseFloat(str);
  return isNaN(num) ? 0 : num;
}

export function formatNumber(num: number, decimals = 2) {
  if (num === null || num === undefined || isNaN(num)) return "0.00";
  return Number(num).toLocaleString("th-TH", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatDateTh(dateStr: string) {
  if (!dateStr) return "-";
  const p = parseDateObj(dateStr);
  if (!p) return dateStr;
  const day = String(p.day).padStart(2, "0");
  const month = String(p.month + 1).padStart(2, "0");
  const year = p.year + 543;
  return `${day}/${month}/${year}`;
}

export const PALETTE = [
  "#059669", // Emerald
  "#2563eb", // Blue
  "#d97706", // Amber
  "#7c3aed", // Violet
  "#0891b2", // Cyan
  "#db2777", // Pink
  "#4f46e5", // Indigo
  "#ea580c", // Orange
  "#65a30d", // Lime
  "#64748b", // Slate
];
