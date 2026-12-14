/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from "react";
import {
  Gauge,
  MapPin,
  Calendar,
  RotateCw,
  Droplets,
  Fuel,
  Wrench,
  Tractor,
  Boxes,
  CircleCheck,
  AlertTriangle,
  AlertCircle,
  Plus,
  ArrowUpFromLine,
  ChevronDown,
  CheckCircle2,
  Clock,
  ArrowRight,
  TrendingUp,
  ShieldCheck,
  PackageCheck
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip
} from "recharts";
import {
  Tank,
  Receipt,
  Disbursement,
  Project,
  Vehicle,
  Driver,
  RepairTicket,
  SparePart,
  TabType
} from "../types";

interface PetroMachDashboardViewProps {
  tanks: Tank[];
  receipts: Receipt[];
  disbursements: Disbursement[];
  projects: Project[];
  vehicles?: Vehicle[];
  drivers?: Driver[];
  repairTickets?: RepairTicket[];
  spareParts?: SparePart[];
  onOpenReceiptModalWithTank?: (tankId?: string) => void;
  onOpenDisbursementModalWithTank?: (tankId?: string, defaultProject?: string, defaultVehicle?: string) => void;
  onNavigateToTab?: (tab: TabType) => void;
}

// Robust helper to parse dates from various formats (ISO, DD/MM/YYYY, YYYY-MM-DD, Buddhist Era)
function parseDateObj(dateVal: any): { year: number; month: number; day: number; timestamp: number } | null {
  if (!dateVal) return null;
  const str = String(dateVal).trim();
  if (!str) return null;

  // Pattern 1: DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})/);
  if (dmyMatch) {
    let year = parseInt(dmyMatch[3], 10);
    if (year > 2400) year -= 543;
    const month = parseInt(dmyMatch[2], 10) - 1;
    const day = parseInt(dmyMatch[1], 10);
    const d = new Date(year, month, day);
    return { year, month, day, timestamp: d.getTime() };
  }

  // Pattern 2: YYYY-MM-DD or YYYY/MM/DD
  const ymdMatch = str.match(/^(\d{4})[/\-](\d{1,2})[/\-](\d{1,2})/);
  if (ymdMatch) {
    let year = parseInt(ymdMatch[1], 10);
    if (year > 2400) year -= 543;
    const month = parseInt(ymdMatch[2], 10) - 1;
    const day = parseInt(ymdMatch[3], 10);
    const d = new Date(year, month, day);
    return { year, month, day, timestamp: d.getTime() };
  }

  const d = new Date(str);
  if (!isNaN(d.getTime())) {
    let year = d.getFullYear();
    if (year > 2400) year -= 543;
    return { year, month: d.getMonth(), day: d.getDate(), timestamp: d.getTime() };
  }
  return null;
}

// Clean number parsing helper
function parseNum(val: any, fallback = 0): number {
  if (val === null || val === undefined || val === "") return fallback;
  if (typeof val === "number") return isNaN(val) ? fallback : val;
  const cleaned = String(val).replace(/,/g, "").trim();
  const num = parseFloat(cleaned);
  return isNaN(num) ? fallback : num;
}

export const PetroMachDashboardView: React.FC<PetroMachDashboardViewProps> = ({
  tanks = [],
  receipts = [],
  disbursements = [],
  projects = [],
  vehicles = [],
  drivers = [],
  repairTickets = [],
  spareParts = [],
  onOpenReceiptModalWithTank,
  onOpenDisbursementModalWithTank,
  onNavigateToTab
}) => {
  // Global Filters & View States
  const [siteFilter, setSiteFilter] = useState<string>("all");
  const [dateRangeFilter, setDateRangeFilter] = useState<"all" | "today" | "yesterday" | "7days" | "30days">("7days");
  const [fuelTrendPeriod, setFuelTrendPeriod] = useState<"month" | "30days" | "7days">("7days");
  const [activityTab, setActivityTab] = useState<"dispense" | "low_stock">("dispense");
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lastUpdated, setLastUpdated] = useState<string>(() => new Date().toLocaleTimeString("th-TH"));
  const [toast, setToast] = useState<{ show: boolean; message: string }>({ show: false, message: "" });

  const showToast = (message: string) => {
    setToast({ show: true, message });
    setTimeout(() => {
      setToast({ show: false, message: "" });
    }, 3000);
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => {
      setLastUpdated(new Date().toLocaleTimeString("th-TH"));
      setIsRefreshing(false);
      showToast("อัปเดตข้อมูลล่าสุดเรียบร้อยแล้ว");
    }, 350);
  };

  // Site options derived strictly from real database records (projects, tanks, disbursements, vehicles)
  const siteOptions = useMemo(() => {
    const list: string[] = [];

    projects.forEach((p) => {
      const name = (p["ชื่อโครงการ/ไซต์งาน"] || (p as any)["ชื่อโครงการ"] || (p as any).name || "").trim();
      if (name) list.push(name);
    });

    disbursements.forEach((d) => {
      const proj = (d.โครงการ || "").trim();
      if (proj && !list.includes(proj)) list.push(proj);
    });

    vehicles.forEach((v) => {
      const proj = (v.currentProject || (v as any).assignedProject || "").trim();
      if (proj && !list.includes(proj)) list.push(proj);
    });

    const unique = Array.from(new Set(list)).filter(Boolean);
    return unique.sort((a, b) => a.localeCompare(b, "th"));
  }, [projects, disbursements, vehicles]);

  // Helper date checker matching user-selected range
  const isDateInSelectedRange = (dateStr?: string): boolean => {
    if (!dateStr) return false;
    if (dateRangeFilter === "all") return true;

    const parsed = parseDateObj(dateStr);
    if (!parsed) return false;

    const now = new Date();
    const todayParsed = {
      year: now.getFullYear(),
      month: now.getMonth(),
      day: now.getDate()
    };

    if (dateRangeFilter === "today") {
      return (
        parsed.year === todayParsed.year &&
        parsed.month === todayParsed.month &&
        parsed.day === todayParsed.day
      );
    }

    if (dateRangeFilter === "yesterday") {
      const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      return (
        parsed.year === yesterday.getFullYear() &&
        parsed.month === yesterday.getMonth() &&
        parsed.day === yesterday.getDate()
      );
    }

    if (dateRangeFilter === "7days") {
      const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
      return parsed.timestamp >= cutoff;
    }

    if (dateRangeFilter === "30days") {
      const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29).getTime();
      return parsed.timestamp >= cutoff;
    }

    return true;
  };

  // 1. KPI 1: Real Fuel Stock & Capacity (from tanks)
  const fuelStockStats = useMemo(() => {
    if (tanks.length === 0) {
      return { totalStock: 0, maxCapacity: 0, pct: 0 };
    }
    const totalStock = tanks.reduce(
      (acc, t) => acc + parseNum(t.ปริมาณคงเหลือปัจจุบัน ?? (t as any).ปริมาณคงเหลือจริง),
      0
    );
    const maxCapacity = tanks.reduce(
      (acc, t) => acc + parseNum(t.ความจุสูงสุด ?? (t as any).ความจุถัง),
      0
    );
    const pct = maxCapacity > 0 ? Number(((totalStock / maxCapacity) * 100).toFixed(1)) : 0;
    return {
      totalStock,
      maxCapacity,
      pct
    };
  }, [tanks]);

  // 2. KPI 2: Real Dispensed Fuel Stats (Filtered by site & date range)
  const dispensedStats = useMemo(() => {
    let filtered = disbursements;
    if (siteFilter !== "all") {
      filtered = filtered.filter((d) => (d.โครงการ || "").trim() === siteFilter.trim());
    }

    const rangeFiltered = filtered.filter((d) => isDateInSelectedRange(d.วันที่));
    const totalLiters = rangeFiltered.reduce((acc, d) => acc + parseNum(d.จำนวนที่จ่าย), 0);
    const count = rangeFiltered.length;
    const avg = count > 0 ? (totalLiters / count).toFixed(1) : "0.0";

    return {
      liters: totalLiters,
      count,
      avg
    };
  }, [disbursements, siteFilter, dateRangeFilter]);

  // 3. KPI 3: Real Machinery Availability (Filtered by site)
  const machineryStats = useMemo(() => {
    let list = vehicles;
    if (siteFilter !== "all") {
      list = list.filter(
        (v) =>
          (v.currentProject || "").trim() === siteFilter.trim() ||
          (v as any).assignedProject === siteFilter
      );
    }

    const total = list.length;
    const ready = list.filter(
      (v) => v.status === "พร้อมใช้งาน" || v.status === "กำลังปฏิบัติงาน" || !v.status
    ).length;
    const repairing = list.filter((v) => v.status === "กำลังซ่อมแซม").length;
    const broken = list.filter((v) => v.status === "รอตรวจสอบ" || v.status === "อยู่ระหว่างย้ายไซต์").length;
    const rate = total > 0 ? Number(((ready / total) * 100).toFixed(1)) : 0;

    return {
      rate,
      total,
      ready,
      repairing,
      broken
    };
  }, [vehicles, siteFilter]);

  // 4. KPI 4: Action Required (Urgent repairs + low stock parts & low tanks)
  const actionRequiredStats = useMemo(() => {
    let rList = repairTickets;
    if (siteFilter !== "all") {
      rList = rList.filter((r) => (r.project || "").trim() === siteFilter.trim());
    }
    const activeRepairs = rList.filter((r) => r.status !== "เสร็จสิ้น" && r.status !== "ยกเลิก");
    const urgentRepairs = activeRepairs.filter(
      (r) => r.urgency === "ด่วน" || r.urgency === "ฉุกเฉิน" || r.urgency === "ฉุกเฉิน (Breakdown)"
    );

    const lowStockParts = spareParts.filter((p) => parseNum(p.currentStock) <= parseNum(p.minStock));
    const lowTanks = tanks.filter((t) => {
      const curr = parseNum(t.ปริมาณคงเหลือปัจจุบัน ?? (t as any).ปริมาณคงเหลือจริง);
      const cap = parseNum(t.ความจุสูงสุด ?? (t as any).ความจุถัง, 1);
      const threshold = parseNum(t.เกณฑ์แจ้งเตือนต่ำวิกฤต, 0);
      return (threshold > 0 && curr <= threshold) || (cap > 0 && (curr / cap) < 0.3);
    });

    return {
      totalAction: activeRepairs.length + lowStockParts.length + lowTanks.length,
      urgentRepairsCount: urgentRepairs.length,
      activeRepairsCount: activeRepairs.length,
      lowStockPartsCount: lowStockParts.length,
      lowTanksCount: lowTanks.length
    };
  }, [repairTickets, spareParts, tanks, siteFilter]);

  // Tanks data formatted for card views
  const tanksDataList = useMemo(() => {
    return tanks.map((t) => {
      const current = parseNum(t.ปริมาณคงเหลือปัจจุบัน ?? (t as any).ปริมาณคงเหลือจริง);
      const max = parseNum(t.ความจุสูงสุด ?? (t as any).ความจุถัง, 1);
      const pct = max > 0 ? Math.round((current / max) * 100) : 0;
      const alertThreshold = parseNum(t.เกณฑ์แจ้งเตือนต่ำวิกฤต, 0);

      let status: "normal" | "warning" | "critical" = "normal";
      if (alertThreshold > 0 && current <= alertThreshold) {
        status = "critical";
      } else if (pct < 30) {
        status = "critical";
      } else if (pct <= 50) {
        status = "warning";
      }

      return {
        id: t.IDถัง,
        name: t["ชื่อคลัง/ถังเก็บ"] || t.IDถัง,
        location: (t as any).สถานที่ตั้ง || t.ประเภทวัสดุ || "คลังน้ำมัน",
        current_liters: current,
        max_liters: max,
        unit: t.หน่วยนับ || "ลิตร",
        pct,
        status
      };
    });
  }, [tanks]);

  // Fuel Trend Chart Data
  const fuelTrendData = useMemo(() => {
    const now = new Date();
    const thaiMonths = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();

    const targetDates: { year: number; month: number; day: number; label: string }[] = [];

    if (fuelTrendPeriod === "month") {
      const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
      for (let day = 1; day <= daysInMonth; day++) {
        targetDates.push({
          year: currentYear,
          month: currentMonth,
          day,
          label: `${day} ${thaiMonths[currentMonth]}`
        });
      }
    } else {
      const days = fuelTrendPeriod === "30days" ? 30 : 7;
      for (let i = days - 1; i >= 0; i--) {
        const targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const y = targetDate.getFullYear();
        const m = targetDate.getMonth();
        const d = targetDate.getDate();
        targetDates.push({
          year: y,
          month: m,
          day: d,
          label: `${d} ${thaiMonths[m]}`
        });
      }
    }

    let totalDisbursedPeriod = 0;
    let totalReceivedPeriod = 0;

    const data = targetDates.map(({ year, month, day, label }) => {
      const dayDisbursed = disbursements
        .filter((item) => {
          if (siteFilter !== "all" && (item.โครงการ || "").trim() !== siteFilter.trim()) return false;
          const parsed = parseDateObj(item.วันที่);
          return (
            parsed &&
            parsed.year === year &&
            parsed.month === month &&
            parsed.day === day
          );
        })
        .reduce((sum, item) => sum + parseNum(item.จำนวนที่จ่าย), 0);

      const dayReceived = receipts
        .filter((item) => {
          if (siteFilter !== "all" && (item.โครงการ || "").trim() !== siteFilter.trim()) return false;
          const parsed = parseDateObj(item.วันที่รับเข้า);
          return (
            parsed &&
            parsed.year === year &&
            parsed.month === month &&
            parsed.day === day
          );
        })
        .reduce((sum, item) => sum + parseNum(item.จำนวนที่ซื้อ), 0);

      totalDisbursedPeriod += dayDisbursed;
      totalReceivedPeriod += dayReceived;

      return {
        label,
        dispensed: dayDisbursed,
        received: dayReceived
      };
    });

    return {
      points: data,
      totalDisbursedPeriod,
      totalReceivedPeriod
    };
  }, [disbursements, receipts, siteFilter, fuelTrendPeriod]);

  // Recent Dispense Logs (top 5)
  const recentDispenseLogs = useMemo(() => {
    let list = disbursements;
    if (siteFilter !== "all") {
      list = list.filter((d) => (d.โครงการ || "").trim() === siteFilter.trim());
    }

    const sorted = [...list].sort((a, b) => {
      const ta = parseDateObj(a.วันที่)?.timestamp || 0;
      const tb = parseDateObj(b.วันที่)?.timestamp || 0;
      return tb - ta;
    });

    return sorted.slice(0, 5).map((d) => {
      let time = d.วันที่ || "-";
      const parsed = parseDateObj(d.วันที่);
      if (parsed) {
        time = `${parsed.day}/${parsed.month + 1}`;
      }

      return {
        id: d.IDรายการ,
        time,
        machine: d.ทะเบียน || (d as any)["ทะเบียน/รหัสเครื่องจักร"] || "ทั่วไป",
        tank: d["ชื่อสินค้า (คลัง)"] || "คลังน้ำมัน",
        volume: parseNum(d.จำนวนที่จ่าย),
        unit: d.หน่วยนับ || "ลิตร",
        driver: d["ผู้เบิก/คนขับ"] || d.ผู้บันทึก || "-"
      };
    });
  }, [disbursements, siteFilter]);

  // Top Urgent & Pending Repairs
  const urgentRepairsQueue = useMemo(() => {
    let list = repairTickets;
    if (siteFilter !== "all") {
      list = list.filter((r) => (r.project || "").trim() === siteFilter.trim());
    }

    const active = list.filter((r) => r.status !== "เสร็จสิ้น" && r.status !== "ยกเลิก");

    const priorityWeight: Record<string, number> = {
      "ฉุกเฉิน (Breakdown)": 4,
      "ฉุกเฉิน": 3,
      "ด่วน": 2,
      "ปกติ": 1
    };

    const sorted = [...active].sort((a, b) => {
      const wa = priorityWeight[a.urgency] || 0;
      const wb = priorityWeight[b.urgency] || 0;
      if (wb !== wa) return wb - wa;
      const ta = parseDateObj(a.requestDate)?.timestamp || 0;
      const tb = parseDateObj(b.requestDate)?.timestamp || 0;
      return tb - ta;
    });

    return sorted.slice(0, 4);
  }, [repairTickets, siteFilter]);

  // Critical Low Stock Items (Spare parts and low tanks)
  const criticalStockWatch = useMemo(() => {
    const list: Array<{
      id: string;
      title: string;
      subtitle: string;
      current: number;
      min: number;
      unit: string;
      type: "part" | "tank";
    }> = [];

    // Check low tanks
    tanks.forEach((t) => {
      const curr = parseNum(t.ปริมาณคงเหลือปัจจุบัน ?? (t as any).ปริมาณคงเหลือจริง);
      const cap = parseNum(t.ความจุสูงสุด ?? (t as any).ความจุถัง, 1);
      const pct = cap > 0 ? (curr / cap) * 100 : 100;
      if (pct <= 30) {
        list.push({
          id: t.IDถัง,
          title: t["ชื่อคลัง/ถังเก็บ"] || t.IDถัง,
          subtitle: `คลังน้ำมัน (${pct.toFixed(0)}% ของความจุ)`,
          current: curr,
          min: Math.round(cap * 0.3),
          unit: t.หน่วยนับ || "ลิตร",
          type: "tank"
        });
      }
    });

    // Check low spare parts
    spareParts
      .filter((p) => parseNum(p.currentStock) <= parseNum(p.minStock))
      .slice(0, 5)
      .forEach((p) => {
        list.push({
          id: p.id || p.partCode,
          title: p.name,
          subtitle: `${p.partCode} • ${p.category || "อะไหล่ทั่วไป"}`,
          current: parseNum(p.currentStock),
          min: parseNum(p.minStock),
          unit: p.unit || "ชิ้น",
          type: "part"
        });
      });

    return list;
  }, [tanks, spareParts]);

  return (
    <div className="space-y-5 text-slate-800 font-sans antialiased">
      {/* 1. COMPACT FILTER BAR */}
      <div className="bg-white px-4 py-3 rounded-xl border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            สรุปคลังน้ำมันและเครื่องจักร
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            คุมสต็อกรับเข้าน้ำมันลงถัง เบิกจ่ายจากถังเพื่อคิดต้นทุนเครื่องจักร และคิวซ่อมบำรุง (ยังไม่ตั้งเบิก)
          </p>
        </div>

        {/* Action Controls & Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <MapPin className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <select
              id="dashboard-site-filter"
              value={siteFilter}
              onChange={(e) => {
                setSiteFilter(e.target.value);
                showToast("ปรับตัวกรองตามไซต์งานแล้ว");
              }}
              className="bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs text-slate-700 font-medium rounded-lg pl-8 pr-7 py-1.5 focus:ring-2 focus:ring-[#0F4C81]/30 focus:outline-none cursor-pointer appearance-none transition"
            >
              <option value="all">ทุกไซต์งาน ({siteOptions.length > 0 ? `${siteOptions.length} ไซต์` : "ทั้งหมด"})</option>
              {siteOptions.map((site) => (
                <option key={site} value={site}>
                  {site}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>

          <div className="relative">
            <Calendar className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <select
              id="dashboard-date-filter"
              value={dateRangeFilter}
              onChange={(e) => {
                setDateRangeFilter(e.target.value as any);
                showToast("อัปเดตช่วงเวลาแสดงผลแล้ว");
              }}
              className="bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs text-slate-700 font-medium rounded-lg pl-8 pr-7 py-1.5 focus:ring-2 focus:ring-[#0F4C81]/30 focus:outline-none cursor-pointer appearance-none transition"
            >
              <option value="7days">7 วันล่าสุด</option>
              <option value="today">วันนี้</option>
              <option value="yesterday">เมื่อวานนี้</option>
              <option value="30days">30 วันล่าสุด</option>
              <option value="all">ข้อมูลทั้งหมด</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>

          <button
            id="dashboard-refresh-btn"
            onClick={handleRefresh}
            className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 px-3 py-1.5 rounded-lg text-xs font-medium transition flex items-center gap-1.5 cursor-pointer"
            title={`อัปเดตล่าสุด: ${lastUpdated}`}
          >
            <RotateCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-emerald-600" : "text-slate-500"}`} />
            <span className="hidden sm:inline">รีเฟรช</span>
          </button>
        </div>
      </div>

      {/* 2. 4 CLEAN KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Fuel Stock */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between">
          <div className="flex justify-between items-start gap-2">
            <div>
              <p className="text-xs font-medium text-slate-500">น้ำมันคงเหลือรวม</p>
              <h3 className="text-2xl font-semibold text-slate-900 mt-1.5 font-mono tabular-nums">
                {fuelStockStats.totalStock.toLocaleString()}
                <span className="text-xs font-sans font-normal text-slate-500 ml-1">ลิตร</span>
              </h3>
            </div>
            <Droplets className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100">
            <div className="flex justify-between text-[11px] text-slate-500 mb-1.5 tabular-nums">
              <span>ความจุรวม {fuelStockStats.maxCapacity.toLocaleString()} ลิตร</span>
              <span className="font-medium text-emerald-700">{fuelStockStats.pct}%</span>
            </div>
            <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-emerald-600 h-1.5 rounded-full transition-all duration-300"
                style={{ width: `${Math.min(fuelStockStats.pct, 100)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Card 2: Fuel Dispensed */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between">
          <div className="flex justify-between items-start gap-2">
            <div>
              <p className="text-xs font-medium text-slate-500">
                จ่ายน้ำมัน ({dateRangeFilter === "today" ? "วันนี้" : dateRangeFilter === "7days" ? "7 วัน" : dateRangeFilter === "30days" ? "30 วัน" : "ทั้งหมด"})
              </p>
              <h3 className="text-2xl font-semibold text-slate-900 mt-1.5 font-mono tabular-nums">
                {dispensedStats.liters.toLocaleString()}
                <span className="text-xs font-sans font-normal text-slate-500 ml-1">ลิตร</span>
              </h3>
            </div>
            <ArrowUpFromLine className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
            <span>จ่าย {dispensedStats.count} ครั้ง</span>
            <span>เฉลี่ย {dispensedStats.avg} ลิตร/ครั้ง</span>
          </div>
        </div>

        {/* Card 3: Fleet Readiness */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between">
          <div className="flex justify-between items-start gap-2">
            <div>
              <p className="text-xs font-medium text-slate-500">ความพร้อมเครื่องจักร</p>
              <h3 className="text-2xl font-semibold text-slate-900 mt-1.5 font-mono tabular-nums">
                {machineryStats.rate}%
                <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">
                  ({machineryStats.ready}/{machineryStats.total} คัน)
                </span>
              </h3>
            </div>
            <Tractor className="w-4 h-4 text-[#0F4C81] shrink-0 mt-0.5" />
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center gap-3 text-[11px] font-medium tabular-nums">
            <span className="text-emerald-700">พร้อม {machineryStats.ready}</span>
            <span className="text-slate-300">·</span>
            <span className="text-amber-700">ซ่อม {machineryStats.repairing}</span>
            <span className="text-slate-300">·</span>
            <span className="text-rose-700">จอด {machineryStats.broken}</span>
          </div>
        </div>

        {/* Card 4: Action Required */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col justify-between">
          <div className="flex justify-between items-start gap-2">
            <div>
              <p className="text-xs font-medium text-slate-500">งานต้องติดตาม</p>
              <h3 className="text-2xl font-semibold text-slate-900 mt-1.5 font-mono tabular-nums">
                {actionRequiredStats.totalAction}
                <span className="text-xs font-sans font-normal text-slate-500 ml-1">รายการ</span>
              </h3>
            </div>
            <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${actionRequiredStats.totalAction > 0 ? "text-rose-600" : "text-slate-400"}`} />
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] font-medium tabular-nums">
            <span className="text-rose-700">ซ่อมด่วน {actionRequiredStats.urgentRepairsCount}</span>
            <span className="text-slate-600">อะไหล่ต่ำ {actionRequiredStats.lowStockPartsCount}</span>
          </div>
        </div>
      </div>

      {/* 3. CORE FUEL OPERATIONS & ANALYTICS (2 BALANCED COLUMNS) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column (5 Cols): Storage Tanks Status */}
        <div className="lg:col-span-5 bg-white p-5 rounded-xl border border-slate-200 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3.5 pb-3 border-b border-slate-100">
            <h2 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
              <Fuel className="w-4 h-4 text-emerald-700" />
              <span>สถานะถังน้ำมัน</span>
            </h2>
            <span className="text-[11px] text-slate-500">{tanksDataList.length} ถัง</span>
          </div>

          {tanksDataList.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center bg-slate-50 rounded-lg border border-dashed border-slate-200">
              <Droplets className="w-7 h-7 text-slate-300 mb-2" />
              <p className="text-xs font-medium text-slate-700">ยังไม่มีข้อมูลถังน้ำมัน</p>
              {onNavigateToTab && (
                <button
                  onClick={() => onNavigateToTab("masterdata")}
                  className="mt-2 text-xs font-medium text-[#0F4C81] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>เพิ่มถังน้ำมัน</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 flex-1">
              {tanksDataList.map((tank) => {
                let barColor = "bg-emerald-600";
                let statusColor = "text-emerald-700";
                let statusLabel = "ปกติ";

                if (tank.status === "critical") {
                  barColor = "bg-rose-600";
                  statusColor = "text-rose-700";
                  statusLabel = "ต่ำกว่าเกณฑ์";
                } else if (tank.status === "warning") {
                  barColor = "bg-amber-500";
                  statusColor = "text-amber-700";
                  statusLabel = "ควรเติมเพิ่ม";
                }

                return (
                  <div key={tank.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="font-semibold text-xs text-slate-900 truncate">{tank.name}</h4>
                        <p className="text-[11px] text-slate-500 truncate">{tank.location}</p>
                      </div>
                      <span className={`text-[11px] font-medium shrink-0 ${statusColor}`}>
                        {statusLabel}
                      </span>
                    </div>

                    <div>
                      <div className="flex justify-between items-baseline text-xs font-mono tabular-nums mb-1">
                        <span className="font-semibold text-slate-900">
                          {tank.current_liters.toLocaleString()} <span className="text-[10px] text-slate-500 font-sans font-normal">{tank.unit}</span>
                        </span>
                        <span className="text-slate-500 text-[11px]">
                          {tank.pct}% ({tank.max_liters.toLocaleString()})
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                        <div
                          className={`${barColor} h-1.5 rounded-full transition-all duration-300`}
                          style={{ width: `${Math.min(tank.pct, 100)}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-3 text-[11px]">
                      {onOpenReceiptModalWithTank && (
                        <button
                          onClick={() => onOpenReceiptModalWithTank(tank.id)}
                          className="font-medium text-emerald-700 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>รับเข้า</span>
                        </button>
                      )}
                      {onOpenDisbursementModalWithTank && (
                        <button
                          onClick={() => onOpenDisbursementModalWithTank(tank.id)}
                          className="font-medium text-[#0F4C81] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <ArrowUpFromLine className="w-3 h-3" />
                          <span>เบิกจ่าย</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column (7 Cols): Fuel Trend Area Chart */}
        <div className="lg:col-span-7 bg-white p-5 rounded-xl border border-slate-200 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
              <div>
                <h2 className="font-extrabold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-amber-600" />
                  <span>แนวโน้มการใช้น้ำมัน & การรับเข้า</span>
                </h2>
                <p className="text-[11px] text-slate-500">เปรียบเทียบปริมาณจ่ายหน้างานและปริมาณรับเข้าคลัง</p>
              </div>

              {/* Period Selector Tabs */}
              <div className="inline-flex p-0.5 bg-slate-100 rounded-xl border border-slate-200 text-xs">
                <button
                  type="button"
                  onClick={() => setFuelTrendPeriod("7days")}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                    fuelTrendPeriod === "7days"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  7 วัน
                </button>
                <button
                  type="button"
                  onClick={() => setFuelTrendPeriod("30days")}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                    fuelTrendPeriod === "30days"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  30 วัน
                </button>
                <button
                  type="button"
                  onClick={() => setFuelTrendPeriod("month")}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                    fuelTrendPeriod === "month"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  ทั้งเดือนนี้
                </button>
              </div>
            </div>

            {/* Recharts Area Chart */}
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={fuelTrendData.points} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorDispensed" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="colorReceived" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={{ stroke: "#e2e8f0" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <RechartsTooltip
                    formatter={(value: any, name: any) => [
                      `${parseNum(value).toLocaleString()} ลิตร`,
                      name === "dispensed" ? "จ่ายน้ำมัน" : "รับเข้าน้ำมัน"
                    ]}
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      borderRadius: "12px",
                      border: "1px solid #e2e8f0",
                      boxShadow: "0 4px 12px rgba(0,0,0,0.06)",
                      fontSize: "12px"
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="dispensed"
                    stroke="#f59e0b"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#colorDispensed)"
                    name="dispensed"
                  />
                  <Area
                    type="monotone"
                    dataKey="received"
                    stroke="#10b981"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    fillOpacity={1}
                    fill="url(#colorReceived)"
                    name="received"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Quick Metrics Summary Strip */}
          <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-3 text-xs">
            <div className="bg-amber-50/50 p-2.5 rounded-xl border border-amber-100 flex items-center justify-between">
              <span className="text-amber-900 font-bold flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></span>
                ยอดจ่ายรวมงวดนี้
              </span>
              <span className="font-black text-amber-700 font-mono">
                {fuelTrendData.totalDisbursedPeriod.toLocaleString()} ลิตร
              </span>
            </div>
            <div className="bg-emerald-50/50 p-2.5 rounded-xl border border-emerald-100 flex items-center justify-between">
              <span className="text-emerald-900 font-bold flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span>
                ยอดรับเข้ารวมงวดนี้
              </span>
              <span className="font-black text-emerald-700 font-mono">
                {fuelTrendData.totalReceivedPeriod.toLocaleString()} ลิตร
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 4. MAINTENANCE QUEUE & RECENT DISPENSE WATCH */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Box A: Active Repair Tickets & Maintenance */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-slate-100">
              <h3 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
                <Wrench className="w-4 h-4 text-rose-600" />
                <span>งานซ่อมที่ต้องดำเนินการ</span>
              </h3>
              {onNavigateToTab && (
                <button
                  onClick={() => onNavigateToTab("repair")}
                  className="text-xs text-[#0F4C81] hover:underline font-medium flex items-center gap-1 cursor-pointer"
                >
                  <span>ดูทั้งหมด</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-100">
              {urgentRepairsQueue.length === 0 ? (
                <div className="py-8 text-center text-slate-400">
                  <CheckCircle2 className="w-6 h-6 mx-auto mb-1.5 text-emerald-600" />
                  <p className="text-xs font-medium text-slate-700">ไม่มีงานซ่อมค้าง</p>
                </div>
              ) : (
                urgentRepairsQueue.map((item) => {
                  const statusTone =
                    item.status === "กำลังซ่อม"
                      ? "text-amber-700"
                      : item.status === "รออะไหล่"
                      ? "text-purple-700"
                      : item.status === "รอตรวจสอบ"
                      ? "text-rose-700"
                      : "text-slate-600";

                  return (
                    <div
                      key={item.id}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-slate-500">
                            {item.ticketNo || item.id}
                          </span>
                          <span className="font-semibold text-xs text-slate-900 truncate">
                            {item.vehiclePlate}
                          </span>
                          {(item.urgency === "ฉุกเฉิน (Breakdown)" || item.urgency === "ฉุกเฉิน") && (
                            <span className="text-[11px] text-rose-700 font-medium shrink-0">
                              · ด่วน
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">{item.symptomDescription}</p>
                      </div>
                      <span className={`text-xs font-medium shrink-0 ${statusTone}`}>
                        {item.status}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
            <span>เครื่องจักรพร้อมงาน {machineryStats.ready} คัน</span>
            <span>ค้างซ่อม {actionRequiredStats.activeRepairsCount} คัน</span>
          </div>
        </div>

        {/* Box B: Activity & Low Stock Watch */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3 pb-2.5 border-b border-slate-100">
              <div className="inline-flex p-0.5 bg-slate-100 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setActivityTab("dispense")}
                  className={`px-3 py-1 rounded-md font-medium transition cursor-pointer ${
                    activityTab === "dispense"
                      ? "bg-white text-slate-900 font-semibold shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  จ่ายน้ำมันล่าสุด
                </button>
                <button
                  type="button"
                  onClick={() => setActivityTab("low_stock")}
                  className={`px-3 py-1 rounded-md font-medium transition cursor-pointer tabular-nums ${
                    activityTab === "low_stock"
                      ? "bg-white text-slate-900 font-semibold shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  สต็อกต่ำกว่าเกณฑ์ ({criticalStockWatch.length})
                </button>
              </div>

              {onNavigateToTab && (
                <button
                  onClick={() => onNavigateToTab(activityTab === "dispense" ? "disbursements" : "parts")}
                  className="text-xs text-[#0F4C81] hover:underline font-medium flex items-center gap-1 cursor-pointer"
                >
                  <span>ดูทั้งหมด</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {activityTab === "dispense" ? (
              <div className="divide-y divide-slate-100">
                {recentDispenseLogs.length === 0 ? (
                  <div className="py-8 text-center text-slate-500 text-xs">
                    ไม่มีรายการจ่ายน้ำมันในช่วงนี้
                  </div>
                ) : (
                  recentDispenseLogs.map((log) => (
                    <div
                      key={log.id}
                      className="py-2.5 flex items-center justify-between text-xs gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">{log.time}</span>
                          <span className="font-semibold text-slate-900 truncate">{log.machine}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {log.tank} · {log.driver}
                        </p>
                      </div>
                      <div className="text-right shrink-0 font-mono tabular-nums">
                        <span className="font-semibold text-slate-900">
                          {log.volume.toLocaleString()}
                        </span>
                        <span className="text-[11px] text-slate-500 font-sans ml-1">{log.unit}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {criticalStockWatch.length === 0 ? (
                  <div className="py-8 text-center text-slate-500 text-xs">
                    สต็อกทุกรายการอยู่ในระดับปกติ
                  </div>
                ) : (
                  criticalStockWatch.map((item) => (
                    <div
                      key={item.id}
                      className="py-2.5 flex items-center justify-between text-xs gap-3"
                    >
                      <div className="min-w-0">
                        <h4 className="font-semibold text-slate-900 truncate">{item.title}</h4>
                        <p className="text-[11px] text-slate-500 truncate">{item.subtitle}</p>
                      </div>
                      <div className="text-right shrink-0 font-mono tabular-nums">
                        <span className="font-semibold text-rose-700">
                          {item.current.toLocaleString()}
                        </span>
                        <span className="text-[11px] text-slate-500 font-sans ml-1">
                          / เกณฑ์ {item.min} {item.unit}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Toast Notification */}
      {toast.show && (
        <div className="fixed bottom-5 right-5 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl z-50 flex items-center gap-2.5 border border-slate-800 animate-in slide-in-from-bottom-2 duration-200">
          <CircleCheck className="w-4 h-4 text-emerald-400" />
          <span className="text-xs font-bold">{toast.message}</span>
        </div>
      )}
    </div>
  );
};
