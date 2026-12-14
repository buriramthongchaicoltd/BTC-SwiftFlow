/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo, useEffect } from "react";
import { exportElementToPdf } from "../lib/pdfExporter";
import {
  BarChart2,
  BarChart3,
  CalendarRange,
  Layers,
  TrendingUp,
  Bell,
  CheckCheck,
  AlertTriangle,
  AlertOctagon,
  Sliders,
  PieChart as PieIcon,
  Wallet,
  ArrowRight,
  Info,
  Coins,
  ShieldAlert,
  Gauge,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  FileText,
  Printer,
  Download,
  Loader2,
  Smartphone,
  PlusCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Search,
  ChevronLeft,
  ChevronRight,
  Filter,
  Truck,
  Fuel,
  Wrench,
  Car,
  Clock,
  CheckCircle2,
  Zap,
  Activity,
  ChevronDown,
  Building2,
  Check,
  MoveRight,
  Calendar,
  X,
  Package,
  Store,
  ShoppingBag,
  Tag,
  Boxes,
  FileSpreadsheet,
  PieChart as PieChartIcon,
  LineChart as LineChartIcon
} from "lucide-react";

import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
  BarChart,
  Bar,
  AreaChart,
  Area,
  ReferenceLine,
  ComposedChart,
  LabelList
} from "recharts";
import { Tank, Receipt, Disbursement, Project, Vehicle, Driver, RelocationRequest, RepairTicket, SparePart, PartTransaction, TabType } from "../types";
import { findTank, isSameTank } from "../services/db";
import { ProjectFleetCostView } from "./ProjectFleetCostView";
import { MachineryDashboardView } from "./MachineryDashboardView";
import { SparePartsStockView } from "./SparePartsStockView";
import { PetroMachDashboardView } from "./PetroMachDashboardView";
import ReportsAnalyticsView from "./ReportsAnalyticsView";

interface DashboardTabProps {
  tanks: Tank[];
  receipts: Receipt[];
  disbursements: Disbursement[];
  projects: Project[];
  vehicles?: Vehicle[];
  drivers?: Driver[];
  relocationRequests?: RelocationRequest[];
  repairTickets?: RepairTicket[];
  spareParts?: SparePart[];
  partTransactions?: PartTransaction[];
  tabMode?: "dashboard" | "reports";
  initialReportSubTab?: "purchases" | "projects" | "machinery";
  initialStockCategory?: "all" | "fuel" | "parts";
  onFilterDisbursementsByProject: (projectName: string) => void;
  onFilterDisbursementsByVehicle?: (vehiclePlate: string) => void;
  onOpenReceiptModalWithTank?: (tankId?: string) => void;
  onOpenDisbursementModalWithTank?: (tankId?: string, defaultProject?: string, defaultVehicle?: string) => void;
  onNavigateToTab?: (tab: TabType) => void;
  onOpenRepairModal?: (vehiclePlate?: string, projectName?: string) => void;
  onOpenRelocationModal?: () => void;
}

// Robust helper to parse dates from various formats (e.g. ISO string, DD/MM/YYYY, YYYY-MM-DD, Buddhist Era)
function parseDateObj(dateVal: any): { year: number; month: number; day: number } | null {
  if (!dateVal) return null;
  const str = String(dateVal).trim();
  if (!str) return null;

  // Pattern 1: DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})/);
  if (dmyMatch) {
    let year = parseInt(dmyMatch[3], 10);
    if (year > 2400) year -= 543;
    return { year, month: parseInt(dmyMatch[2], 10) - 1, day: parseInt(dmyMatch[1], 10) };
  }

  // Pattern 2: YYYY-MM-DD or YYYY/MM/DD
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

// Robust helper to parse numbers with comma removing
function parseNum(val: any): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === "number") return isNaN(val) ? 0 : val;
  const str = String(val).replace(/,/g, "").trim();
  const num = parseFloat(str);
  return isNaN(num) ? 0 : num;
}

// Custom Liquid Tank visual colors - 16 distinct vibrant theme colors
const TANK_COLORS = [
  { hex: "#2563eb", gradient: "from-blue-600 to-blue-400", badge: "text-blue-600 bg-blue-50 border-blue-200", bgTailwind: "bg-blue-600" },
  { hex: "#059669", gradient: "from-emerald-600 to-emerald-400", badge: "text-emerald-600 bg-emerald-50 border-emerald-200", bgTailwind: "bg-emerald-600" },
  { hex: "#d97706", gradient: "from-amber-600 to-amber-400", badge: "text-amber-600 bg-amber-50 border-amber-200", bgTailwind: "bg-amber-600" },
  { hex: "#9333ea", gradient: "from-purple-600 to-purple-400", badge: "text-purple-600 bg-purple-50 border-purple-200", bgTailwind: "bg-purple-600" },
  { hex: "#0891b2", gradient: "from-cyan-600 to-cyan-400", badge: "text-cyan-600 bg-cyan-50 border-cyan-200", bgTailwind: "bg-cyan-600" },
  { hex: "#e11d48", gradient: "from-rose-600 to-rose-400", badge: "text-rose-600 bg-rose-50 border-rose-200", bgTailwind: "bg-rose-600" },
  { hex: "#4f46e5", gradient: "from-indigo-600 to-indigo-400", badge: "text-indigo-600 bg-indigo-50 border-indigo-200", bgTailwind: "bg-indigo-600" },
  { hex: "#ea580c", gradient: "from-orange-600 to-orange-400", badge: "text-orange-600 bg-orange-50 border-orange-200", bgTailwind: "bg-orange-600" },
  { hex: "#0d9488", gradient: "from-teal-600 to-teal-400", badge: "text-teal-600 bg-teal-50 border-teal-200", bgTailwind: "bg-teal-600" },
  { hex: "#c026d3", gradient: "from-fuchsia-600 to-fuchsia-400", badge: "text-fuchsia-600 bg-fuchsia-50 border-fuchsia-200", bgTailwind: "bg-fuchsia-600" },
  { hex: "#65a30d", gradient: "from-lime-600 to-lime-400", badge: "text-lime-700 bg-lime-50 border-lime-200", bgTailwind: "bg-lime-600" },
  { hex: "#0284c7", gradient: "from-sky-600 to-sky-400", badge: "text-sky-600 bg-sky-50 border-sky-200", bgTailwind: "bg-sky-600" },
  { hex: "#7c3aed", gradient: "from-violet-600 to-violet-400", badge: "text-violet-600 bg-violet-50 border-violet-200", bgTailwind: "bg-violet-600" },
  { hex: "#db2777", gradient: "from-pink-600 to-pink-400", badge: "text-pink-600 bg-pink-50 border-pink-200", bgTailwind: "bg-pink-600" },
  { hex: "#ca8a04", gradient: "from-yellow-600 to-yellow-400", badge: "text-yellow-700 bg-yellow-50 border-yellow-200", bgTailwind: "bg-yellow-600" },
  { hex: "#475569", gradient: "from-slate-600 to-slate-400", badge: "text-slate-600 bg-slate-50 border-slate-200", bgTailwind: "bg-slate-600" },
];

function getTankColorConfig(tankId: string, tankName: string, index: number) {
  if (typeof index === "number" && index >= 0) {
    return TANK_COLORS[index % TANK_COLORS.length];
  }
  let hash = 0;
  const str = String(tankId || "") + String(tankName || "");
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  const colorIndex = Math.abs(hash) % TANK_COLORS.length;
  return TANK_COLORS[colorIndex];
}

function formatNumber(num: number, decimals = 2) {
  if (num === null || num === undefined || isNaN(num)) return "0.00";
  return Number(num).toLocaleString("th-TH", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatQtyByUnit(qtyByUnit?: { [unit: string]: number }): string {
  if (!qtyByUnit) return "-";
  const entries = Object.entries(qtyByUnit).filter(([_, qty]) => qty > 0);
  if (entries.length === 0) return "-";
  return entries.map(([unit, qty]) => `${formatNumber(qty, 2)} ${unit}`).join(", ");
}

function formatDateTh(dateStr: string) {
  if (!dateStr) return "-";
  const p = parseDateObj(dateStr);
  if (!p) return dateStr;
  const day = String(p.day).padStart(2, "0");
  const month = String(p.month + 1).padStart(2, "0");
  const year = p.year + 543;
  return `${day}/${month}/${year}`;
}

const ALL_CAT_OPTION = "ทั้งหมด (ทุกประเภทวัสดุ)";
const months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

export default function DashboardTab({
  tanks,
  receipts,
  disbursements,
  projects,
  vehicles = [],
  drivers = [],
  relocationRequests = [],
  repairTickets = [],
  spareParts = [],
  partTransactions = [],
  tabMode = "dashboard",
  initialReportSubTab = "purchases",
  initialStockCategory = "all",
  onFilterDisbursementsByProject,
  onFilterDisbursementsByVehicle,
  onOpenReceiptModalWithTank,
  onOpenDisbursementModalWithTank,
  onNavigateToTab,
  onOpenRepairModal,
  onOpenRelocationModal,
}: DashboardTabProps) {
  // Years and categories filters
  const years = useMemo(() => {
    const list = new Set<number>();
    const currentYear = new Date().getFullYear();
    list.add(currentYear);

    receipts.forEach((r) => {
      const p = parseDateObj(r.วันที่รับเข้า);
      if (p) list.add(p.year);
    });
    disbursements.forEach((d) => {
      const p = parseDateObj(d.วันที่);
      if (p) list.add(p.year);
    });

    return Array.from(list).sort((a, b) => b - a);
  }, [receipts, disbursements]);

  const categories = useMemo(() => {
    const list = new Set<string>();
    tanks.forEach((t) => {
      if (t.ประเภทวัสดุ) list.add(t.ประเภทวัสดุ.trim());
    });
    receipts.forEach((r) => {
      if (r.ประเภทวัสดุ) list.add(r.ประเภทวัสดุ.trim());
    });
    const sorted = Array.from(list).sort();
    return [ALL_CAT_OPTION, ...sorted];
  }, [tanks, receipts]);

  const [selectedYear, setSelectedYear] = useState<number>(() => {
    return years.length > 0 ? years[0] : new Date().getFullYear();
  });
  const [selectedCategory, setSelectedCategory] = useState<string>(ALL_CAT_OPTION);

  useEffect(() => {
    if (years.length > 0 && !years.includes(selectedYear)) {
      setSelectedYear(years[0]);
    }
  }, [years, selectedYear]);

  const [activeReportSubTab, setActiveReportSubTab] = useState<"purchases" | "projects" | "machinery">(
    initialReportSubTab || "purchases"
  );

  useEffect(() => {
    if (initialReportSubTab) {
      setActiveReportSubTab(initialReportSubTab);
    }
  }, [initialReportSubTab]);

  const [activeSubTab, setActiveSubTab] = useState<"stocks" | "purchases" | "projects" | "machinery">("stocks");
  
  // Section 1: Stock Scope State (All Unified / Fuel Tanks / Spare Parts)
  const [stockCategoryTab, setStockCategoryTab] = useState<"all" | "fuel" | "parts">(initialStockCategory || "all");

  useEffect(() => {
    if (initialStockCategory) {
      setStockCategoryTab(initialStockCategory);
    }
  }, [initialStockCategory]);
  const [partSearchTerm, setPartSearchTerm] = useState<string>("");
  const [partCategoryFilter, setPartCategoryFilter] = useState<string>("all");
  const [partWarehouseFilter, setPartWarehouseFilter] = useState<string>("all");
  const [partStatusFilter, setPartStatusFilter] = useState<"all" | "critical" | "warning" | "normal">("all");
  const [partSortBy, setPartSortBy] = useState<"status" | "value-desc" | "qty-asc" | "code" | "name">("status");
  const [partCurrentPage, setPartCurrentPage] = useState<number>(1);
  const partItemsPerPage = 8;
  
  // Section 2: Dedicated Annual Procurement Views State (Overview / Fuel / Spare Parts)
  const [procurementViewMode, setProcurementViewMode] = useState<"overview" | "fuel" | "parts">("overview");
  const [overviewMatrixViewMode, setOverviewMatrixViewMode] = useState<"split" | "fuel" | "parts" | "combined">("split");
  const [procurementPartsCategoryFilter, setProcurementPartsCategoryFilter] = useState<string>("all");
  const [procurementPartsSearch, setProcurementPartsSearch] = useState<string>("");
  const [procurementPartsSortBy, setProcurementPartsSortBy] = useState<"cost-desc" | "cost-asc" | "qty-desc" | "name-asc">("cost-desc");

  const [stocksStatusFilter, setStocksStatusFilter] = useState<"all" | "critical" | "warning" | "normal">("all");
  const [stockSortField, setStockSortField] = useState<"id" | "status" | "current" | "percent" | "price" | "totalValue">("id");
  const [stockSortAsc, setStockSortAsc] = useState<boolean>(true);
  const [consumptionMetric, setConsumptionMetric] = useState<"cost" | "qty">("cost");
  const [trendSelectedTank, setTrendSelectedTank] = useState<string>("all");
  const [thirtyDaysTankFilter, setThirtyDaysTankFilter] = useState<string>("all");
  const [thirtyDaysMetric, setThirtyDaysMetric] = useState<"both" | "qty" | "cost">("both");
  const [projectSearchTerm, setProjectSearchTerm] = useState<string>("");
  const [projectStatusFilter, setProjectStatusFilter] = useState<"all" | "active" | "closed">("all");
  const [projectSortBy, setProjectSortBy] = useState<"cost-desc" | "cost-asc" | "trans-desc" | "date-desc" | "name-asc">("cost-desc");
  const [projectChartType, setProjectChartType] = useState<"line" | "bar">("bar");
  const [projectTopLimit, setProjectTopLimit] = useState<number>(5);
  const [projectCurrentPage, setProjectCurrentPage] = useState<number>(1);
  const [projectItemsPerPage, setProjectItemsPerPage] = useState<number>(6);

  // Dedicated Project Fleet & Cost Management State
  const [projectsViewMode, setProjectsViewMode] = useState<"overview" | "drilldown">("overview");
  const [selectedProjectForDetail, setSelectedProjectForDetail] = useState<string | null>(null);
  const [projectFleetSubTab, setProjectFleetSubTab] = useState<"vehicles" | "fuel" | "maintenance">("vehicles");
  const [projectVehicleSearch, setProjectVehicleSearch] = useState<string>("");
  const [projectVehicleStatusFilter, setProjectVehicleStatusFilter] = useState<"all" | "ready" | "repair" | "relocate">("all");
  const [projectFuelSearch, setProjectFuelSearch] = useState<string>("");
  const [projectFuelVehicleFilter, setProjectFuelVehicleFilter] = useState<string>("all");
  const [projectRepairSearch, setProjectRepairSearch] = useState<string>("");
  const [projectRepairStatusFilter, setProjectRepairStatusFilter] = useState<"all" | "pending" | "in_progress" | "completed">("all");

  // Machinery Sub-Tab States
  const [machinerySearchTerm, setMachinerySearchTerm] = useState<string>("");
  const [machineryProjectFilter, setMachineryProjectFilter] = useState<string>("all");
  const [machinerySortBy, setMachinerySortBy] = useState<"cost-desc" | "cost-asc" | "qty-desc" | "trans-desc" | "date-desc" | "name-asc">("cost-desc");
  const [machineryMetric, setMachineryMetric] = useState<"both" | "cost" | "qty">("both");
  const [machineryTopLimit, setMachineryTopLimit] = useState<number>(5);
  const [machineryCurrentPage, setMachineryCurrentPage] = useState<number>(1);
  const [machineryItemsPerPage, setMachineryItemsPerPage] = useState<number>(6);

  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Auto-reset page when search or filters change
  useEffect(() => {
    setProjectCurrentPage(1);
  }, [projectSearchTerm, projectStatusFilter, projectSortBy, projectItemsPerPage]);

  useEffect(() => {
    setMachineryCurrentPage(1);
  }, [machinerySearchTerm, machineryProjectFilter, machinerySortBy, machineryItemsPerPage]);

  useEffect(() => {
    setPartCurrentPage(1);
  }, [partSearchTerm, partCategoryFilter, partWarehouseFilter, partStatusFilter, partSortBy]);

  const handleExportAnnualPdf = async () => {
    try {
      setIsExportingPdf(true);
      const thaiYear = selectedYear + 543;
      let reportTitle = "สรุปยอดจัดซื้อสะสมรายปี ภาพรวมงบจัดซื้อรวม";
      let fileName = `สรุปยอดจัดซื้อสะสมรายปี_ภาพรวม_${thaiYear}.pdf`;

      if (procurementViewMode === "fuel") {
        const catLabel = selectedCategory === "ทั้งหมด (ทุกประเภทวัสดุ)" ? "ทุกประเภทน้ำมัน" : selectedCategory;
        reportTitle = `สรุปยอดจัดซื้อสะสมรายปี จัดซื้อน้ำมัน & ถังเก็บ (${catLabel})`;
        fileName = `สรุปยอดจัดซื้อสะสมรายปี_จัดซื้อน้ำมัน_${thaiYear}_${catLabel}.pdf`;
      } else if (procurementViewMode === "parts") {
        const partCatLabel = procurementPartsCategoryFilter === "all" ? "ทุกหมวดหมู่อะไหล่" : procurementPartsCategoryFilter;
        reportTitle = `สรุปยอดจัดซื้อสะสมรายปี จัดซื้ออะไหล่ & วัสดุ (${partCatLabel})`;
        fileName = `สรุปยอดจัดซื้อสะสมรายปี_จัดซื้ออะไหล่_${thaiYear}_${partCatLabel}.pdf`;
      }

      await exportElementToPdf({
        elementId: "annual-purchase-matrix-card",
        fileName,
        reportTitle,
        year: selectedYear,
        orientation: "landscape",
      });
    } catch (err) {
      console.error("Export PDF error:", err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleStockSort = (field: "id" | "status" | "current" | "percent" | "price" | "totalValue") => {
    if (stockSortField === field) {
      setStockSortAsc(!stockSortAsc);
    } else {
      setStockSortField(field);
      setStockSortAsc(field === "id" || field === "status");
    }
  };

  const activeUnit = useMemo(() => {
    if (trendSelectedTank !== "all") {
      const tank = findTank(tanks, trendSelectedTank);
      return (tank?.หน่วยนับ && tank.หน่วยนับ.trim() !== "") ? tank.หน่วยนับ.trim() : "ลิตร";
    }
    if (tanks.length > 0) {
      const uniqueUnits = Array.from(
        new Set(
          tanks
            .map((t) => (t.หน่วยนับ && t.หน่วยนับ.trim() !== "" ? t.หน่วยนับ.trim() : "ลิตร"))
            .filter(Boolean)
        )
      );
      if (uniqueUnits.length === 1) return uniqueUnits[0];
      if (uniqueUnits.length > 1) return "หน่วยรวม";
    }
    return "ลิตร";
  }, [trendSelectedTank, tanks]);

  // Summary Metrics of All Stock Tanks
  const stockSummaryStats = useMemo(() => {
    let totalTanks = tanks.length;
    let criticalCount = 0;
    let warningCount = 0;
    let normalCount = 0;
    let totalEstimatedValue = 0;
    const materialSummary: { [key: string]: { current: number; max: number; unit: string } } = {};
    const lowStockTanks: Array<{
      id: string;
      name: string;
      material: string;
      current: number;
      threshold: number;
      max: number;
      unit: string;
      status: "critical" | "warning";
    }> = [];

    tanks.forEach((t) => {
      const current = parseNum(t.ปริมาณคงเหลือปัจจุบัน);
      const max = parseNum(t.ความจุสูงสุด) || 1;
      const threshold = parseNum(t.เกณฑ์แจ้งเตือนต่ำวิกฤต);
      const price = parseNum(t.ราคาน้ำมันอ้างอิง);
      const mat = t.ประเภทวัสดุ || "ทั่วไป";
      const validUnit = (t.หน่วยนับ && t.หน่วยนับ.trim() !== "") ? t.หน่วยนับ.trim() : "ลิตร";

      totalEstimatedValue += current * price;

      if (!materialSummary[mat]) {
        materialSummary[mat] = { current: 0, max: 0, unit: validUnit };
      }
      materialSummary[mat].current += current;
      materialSummary[mat].max += max;

      if (current <= threshold) {
        criticalCount++;
        lowStockTanks.push({
          id: t.IDถัง,
          name: t["ชื่อคลัง/ถังเก็บ"],
          material: mat,
          current,
          threshold,
          max,
          unit: validUnit,
          status: "critical",
        });
      } else if (current <= threshold * 1.5) {
        warningCount++;
        lowStockTanks.push({
          id: t.IDถัง,
          name: t["ชื่อคลัง/ถังเก็บ"],
          material: mat,
          current,
          threshold,
          max,
          unit: validUnit,
          status: "warning",
        });
      } else {
        normalCount++;
      }
    });

    return {
      totalTanks,
      criticalCount,
      warningCount,
      normalCount,
      totalEstimatedValue,
      materialSummary,
      lowStockTanks,
    };
  }, [tanks]);

  // Today's Transaction & Stock KPI Summary Stats
  const todayStats = useMemo(() => {
    const now = new Date();
    const tYear = now.getFullYear();
    const tMonth = now.getMonth();
    const tDay = now.getDate();

    let receiptQty = 0;
    let receiptAmount = 0;
    let receiptCount = 0;

    receipts.forEach((r) => {
      if (r.สถานะ === "ไม่อนุมัติ") return;
      const p = parseDateObj(r.วันที่รับเข้า);
      if (p && p.year === tYear && p.month === tMonth && p.day === tDay) {
        receiptQty += parseNum(r.จำนวนที่ซื้อ);
        receiptAmount += parseNum(r.มูลค่ารวม);
        receiptCount += 1;
      }
    });

    let disbursementQty = 0;
    let disbursementAmount = 0;
    let disbursementCount = 0;

    disbursements.forEach((d) => {
      if (d.สถานะ === "ไม่อนุมัติ") return;
      const p = parseDateObj(d.วันที่);
      if (p && p.year === tYear && p.month === tMonth && p.day === tDay) {
        disbursementQty += parseNum(d.จำนวนที่จ่าย);
        disbursementAmount += parseNum(d.มูลค่ารวม);
        disbursementCount += 1;
      }
    });

    let totalStockQty = 0;
    tanks.forEach((t) => {
      totalStockQty += parseNum(t.ปริมาณคงเหลือปัจจุบัน);
    });

    return {
      receiptQty,
      receiptAmount,
      receiptCount,
      disbursementQty,
      disbursementAmount,
      disbursementCount,
      totalStockQty,
    };
  }, [receipts, disbursements, tanks]);

  // Spare Parts Summary & Inventory Health Stats
  const sparePartsSummary = useMemo(() => {
    const parts = spareParts || [];
    let totalItems = parts.length;
    let totalQty = 0;
    let totalValue = 0;
    let criticalCount = 0; // currentStock <= minStock
    let warningCount = 0; // currentStock > minStock && currentStock <= minStock * 1.5
    let normalCount = 0;

    const categoryMap: { [cat: string]: { count: number; qty: number; value: number } } = {};
    const warehouseMap: { [wh: string]: { count: number; qty: number; value: number } } = {};
    const lowStockList: Array<{
      part: SparePart;
      deficit: number;
      pct: number;
    }> = [];

    parts.forEach((p) => {
      const curr = parseNum(p.currentStock);
      const min = parseNum(p.minStock);
      const cost = parseNum(p.costPrice);
      const val = curr * cost;
      const cat = (p.category || "ทั่วไป").trim();
      const wh = (p.warehouse || "คลังกลาง (HQ บุรีรัมย์)").trim();

      totalQty += curr;
      totalValue += val;

      if (!categoryMap[cat]) {
        categoryMap[cat] = { count: 0, qty: 0, value: 0 };
      }
      categoryMap[cat].count += 1;
      categoryMap[cat].qty += curr;
      categoryMap[cat].value += val;

      if (!warehouseMap[wh]) {
        warehouseMap[wh] = { count: 0, qty: 0, value: 0 };
      }
      warehouseMap[wh].count += 1;
      warehouseMap[wh].qty += curr;
      warehouseMap[wh].value += val;

      if (curr <= min) {
        criticalCount++;
        lowStockList.push({
          part: p,
          deficit: Math.max(0, min - curr),
          pct: min > 0 ? Math.round((curr / min) * 100) : 0,
        });
      } else if (curr <= min * 1.5) {
        warningCount++;
      } else {
        normalCount++;
      }
    });

    lowStockList.sort((a, b) => b.deficit - a.deficit);

    const topCategories = Object.entries(categoryMap)
      .map(([name, data]) => ({
        name,
        count: data.count,
        qty: data.qty,
        value: data.value,
      }))
      .sort((a, b) => b.value - a.value);

    return {
      totalItems,
      totalQty,
      totalValue,
      criticalCount,
      warningCount,
      normalCount,
      categoryMap,
      warehouseMap,
      lowStockList,
      topCategories,
    };
  }, [spareParts]);

  // Today's Spare Parts Transactions Stats
  const todayPartsStats = useMemo(() => {
    const now = new Date();
    const tYear = now.getFullYear();
    const tMonth = now.getMonth();
    const tDay = now.getDate();

    let inQty = 0;
    let inAmount = 0;
    let inCount = 0;
    let outQty = 0;
    let outAmount = 0;
    let outCount = 0;

    (partTransactions || []).forEach((tx) => {
      const p = parseDateObj(tx.date);
      if (p && p.year === tYear && p.month === tMonth && p.day === tDay) {
        if (tx.type === "IN") {
          inQty += parseNum(tx.quantity);
          inAmount += parseNum(tx.totalPrice);
          inCount += 1;
        } else if (tx.type === "OUT") {
          outQty += parseNum(tx.quantity);
          outAmount += parseNum(tx.totalPrice);
          outCount += 1;
        }
      }
    });

    return {
      inQty,
      inAmount,
      inCount,
      outQty,
      outAmount,
      outCount,
    };
  }, [partTransactions]);

  // Combined Fuel + Spare Parts Inventory Stats
  const combinedInventoryStats = useMemo(() => {
    const fuelVal = stockSummaryStats.totalEstimatedValue;
    const partsVal = sparePartsSummary.totalValue;
    const totalVal = fuelVal + partsVal;

    const fuelShare = totalVal > 0 ? (fuelVal / totalVal) * 100 : 0;
    const partsShare = totalVal > 0 ? (partsVal / totalVal) * 100 : 0;

    const totalCriticalAlerts = stockSummaryStats.criticalCount + sparePartsSummary.criticalCount;
    const totalWarningAlerts = stockSummaryStats.warningCount + sparePartsSummary.warningCount;

    return {
      fuelVal,
      partsVal,
      totalVal,
      fuelShare,
      partsShare,
      totalCriticalAlerts,
      totalWarningAlerts,
    };
  }, [stockSummaryStats, sparePartsSummary]);

  // Filtered and sorted spare parts for Dashboard Tab display
  const filteredSpareParts = useMemo(() => {
    let list = spareParts || [];

    if (partSearchTerm.trim() !== "") {
      const q = partSearchTerm.toLowerCase();
      list = list.filter(
        (p) =>
          (p.partCode || "").toLowerCase().includes(q) ||
          (p.name || "").toLowerCase().includes(q) ||
          (p.category || "").toLowerCase().includes(q) ||
          (p.compatibleVehicles || "").toLowerCase().includes(q) ||
          (p.warehouse || "").toLowerCase().includes(q) ||
          (p.locationBin || "").toLowerCase().includes(q) ||
          (p.supplierMerchant || "").toLowerCase().includes(q)
      );
    }

    if (partCategoryFilter !== "all") {
      list = list.filter((p) => (p.category || "").trim() === partCategoryFilter.trim());
    }

    if (partWarehouseFilter !== "all") {
      list = list.filter((p) => (p.warehouse || "").trim() === partWarehouseFilter.trim());
    }

    if (partStatusFilter === "critical") {
      list = list.filter((p) => parseNum(p.currentStock) <= parseNum(p.minStock));
    } else if (partStatusFilter === "warning") {
      list = list.filter((p) => {
        const c = parseNum(p.currentStock);
        const m = parseNum(p.minStock);
        return c > m && c <= m * 1.5;
      });
    } else if (partStatusFilter === "normal") {
      list = list.filter((p) => {
        const c = parseNum(p.currentStock);
        const m = parseNum(p.minStock);
        return c > m * 1.5;
      });
    }

    return [...list].sort((a, b) => {
      const currA = parseNum(a.currentStock);
      const minA = parseNum(a.minStock);
      const currB = parseNum(b.currentStock);
      const minB = parseNum(b.minStock);
      const valA = currA * parseNum(a.costPrice);
      const valB = currB * parseNum(b.costPrice);

      const statusRankA = currA <= minA ? 1 : currA <= minA * 1.5 ? 2 : 3;
      const statusRankB = currB <= minB ? 1 : currB <= minB * 1.5 ? 2 : 3;

      if (partSortBy === "status") {
        if (statusRankA !== statusRankB) return statusRankA - statusRankB;
        return valB - valA;
      }
      if (partSortBy === "value-desc") return valB - valA;
      if (partSortBy === "qty-asc") return currA - currB;
      if (partSortBy === "code") return (a.partCode || "").localeCompare(b.partCode || "");
      if (partSortBy === "name") return (a.name || "").localeCompare(b.name || "", "th");
      return 0;
    });
  }, [spareParts, partSearchTerm, partCategoryFilter, partWarehouseFilter, partStatusFilter, partSortBy]);

  const partTotalPages = Math.ceil(filteredSpareParts.length / partItemsPerPage) || 1;
  const paginatedSpareParts = useMemo(() => {
    const start = (partCurrentPage - 1) * partItemsPerPage;
    return filteredSpareParts.slice(start, start + partItemsPerPage);
  }, [filteredSpareParts, partCurrentPage, partItemsPerPage]);

  // Active Category & Tanks Grouping
  const tanksByGroup = useMemo(() => {
    const groups: { [key: string]: Tank[] } = {};
    tanks.forEach((t) => {
      const cat = t.ประเภทวัสดุ || "ทั่วไป";
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(t);
    });
    return groups;
  }, [tanks]);

  // Aggregate cumulative disbursements per category group
  const totalDisbursedByGroup = useMemo(() => {
    const groupSums: { [key: string]: number } = {};
    disbursements.forEach((d) => {
      if (d.สถานะ !== "ไม่อนุมัติ") {
        const matchingTank = findTank(tanks, d["ชื่อสินค้า (คลัง)"]);
        if (matchingTank) {
          const cat = matchingTank.ประเภทวัสดุ || "ทั่วไป";
          groupSums[cat] = (groupSums[cat] || 0) + parseNum(d.จำนวนที่จ่าย);
        }
      }
    });
    return groupSums;
  }, [disbursements, tanks]);

  // Helper to identify fuel & bulk tank items
  const isFuelReceiptItem = (r: Receipt) => {
    const matchedTank = findTank(tanks, r["ชื่อสินค้า (คลัง)"]);
    if (matchedTank) return true;
    const mat = (r.ประเภทวัสดุ || "").toLowerCase();
    const name = (r["ชื่อสินค้า (คลัง)"] || "").toLowerCase();
    return (
      mat.includes("น้ำมัน") ||
      mat.includes("ดีเซล") ||
      mat.includes("เบนซิน") ||
      mat.includes("ยางมะตอย") ||
      mat.includes("แก๊สโซฮอล์") ||
      name.includes("น้ำมัน") ||
      name.includes("ดีเซล") ||
      name.includes("เบนซิน") ||
      name.includes("ยางมะตอย") ||
      name.includes("ถัง")
    );
  };

  // 1. Comprehensive Fuel Procurement Summary (จัดซื้อน้ำมัน & คลังหลัก)
  const fuelProcurementData = useMemo(() => {
    const list = months.map((m) => ({ name: m, qty: 0, cost: 0, avgPrice: 0 }));
    let totalQty = 0;
    let totalCost = 0;
    let activeMonthsCount = 0;

    receipts.forEach((r) => {
      if (r.สถานะ === "ไม่อนุมัติ") return;
      if (!isFuelReceiptItem(r)) return;

      const parsed = parseDateObj(r.วันที่รับเข้า);
      if (parsed && parsed.year === selectedYear) {
        const mIdx = parsed.month;
        if (mIdx >= 0 && mIdx < 12) {
          let qtyVal = parseNum(r.จำนวนที่ซื้อ);
          const costVal = parseNum(r.มูลค่ารวม);
          const rMat = r.ประเภทวัสดุ?.trim() || "";
          const matchedTank = findTank(tanks, r["ชื่อสินค้า (คลัง)"]);
          const tankMat = matchedTank?.ประเภทวัสดุ?.trim() || "";

          if (rMat.includes("ยาง") || tankMat.includes("ยาง") || r.หน่วยนับ === "กิโลกรัม") {
            if (r.หน่วยนับ === "กิโลกรัม" || matchedTank?.หน่วยนับ === "กิโลกรัม") {
              qtyVal = qtyVal / 1000;
            }
          }

          list[mIdx].qty += qtyVal;
          list[mIdx].cost += costVal;
          totalQty += qtyVal;
          totalCost += costVal;
        }
      }
    });

    list.forEach((m) => {
      m.avgPrice = m.qty > 0 ? m.cost / m.qty : 0;
      if (m.cost > 0) activeMonthsCount++;
    });

    const averagePrice = totalQty > 0 ? totalCost / totalQty : 0;

    let peakMonth = { name: "-", cost: 0, qty: 0, avgPrice: 0 };
    list.forEach((m) => {
      if (m.cost > peakMonth.cost) {
        peakMonth = m;
      }
    });

    // Breakdown per tank
    const tankBreakdown = tanks.map((t, idx) => {
      let qty = 0;
      let cost = 0;

      receipts.forEach((r) => {
        if (isSameTank(t, r["ชื่อสินค้า (คลัง)"]) && r.สถานะ !== "ไม่อนุมัติ") {
          const parsed = parseDateObj(r.วันที่รับเข้า);
          if (parsed && parsed.year === selectedYear) {
            qty += parseNum(r.จำนวนที่ซื้อ);
            cost += parseNum(r.มูลค่ารวม);
          }
        }
      });

      const avg = qty > 0 ? cost / qty : 0;
      const sharePct = totalCost > 0 ? Math.round((cost / totalCost) * 100) : 0;
      return {
        id: t.IDถัง,
        name: t["ชื่อคลัง/ถังเก็บ"],
        unit: t.หน่วยนับ && t.หน่วยนับ.trim() !== "" ? t.หน่วยนับ.trim() : "ลิตร",
        qty,
        cost,
        avg,
        sharePct,
        color: getTankColorConfig(t.IDถัง, t["ชื่อคลัง/ถังเก็บ"], idx),
      };
    });

    // Monthly Fuel Price Fluctuation Trend (บาท/ลิตร)
    const priceTrendData = list.map((m) => ({
      name: m.name,
      avgPrice: Number(m.avgPrice.toFixed(2)),
      cost: m.cost,
      qty: m.qty,
    }));

    return {
      list,
      totalQty,
      totalCost,
      averagePrice,
      peakMonth,
      activeMonthsCount,
      tankBreakdown,
      priceTrendData,
    };
  }, [receipts, tanks, selectedYear]);

  // 2. Comprehensive Spare Parts & Materials Procurement Summary (จัดซื้ออะไหล่ & วัสดุ)
  const partsProcurementData = useMemo(() => {
    const list = months.map((m) => ({ name: m, cost: 0, count: 0, percentage: 0 }));
    let totalCost = 0;
    let totalCount = 0;
    let activeMonthsCount = 0;

    const categoryMap: { [cat: string]: { name: string; cost: number; count: number; color: string } } = {};
    const partsMap: {
      [partName: string]: {
        name: string;
        category: string;
        totalQty: number;
        unit: string;
        totalCost: number;
        merchants: { [m: string]: number };
        count: number;
      };
    } = {};
    const vendorMap: { [v: string]: { name: string; cost: number; count: number; items: Set<string> } } = {};

    const CATEGORY_COLORS = [
      "#6366f1", "#06b6d4", "#10b981", "#f59e0b", "#ec4899",
      "#8b5cf6", "#14b8a6", "#f97316", "#3b82f6", "#84cc16", "#64748b"
    ];

    receipts.forEach((r) => {
      if (r.สถานะ === "ไม่อนุมัติ") return;
      if (isFuelReceiptItem(r)) return; // Only non-fuel / spare parts & maintenance items

      const parsed = parseDateObj(r.วันที่รับเข้า);
      if (parsed && parsed.year === selectedYear) {
        const mIdx = parsed.month;
        const costVal = parseNum(r.มูลค่ารวม);
        const qtyVal = parseNum(r.จำนวนที่ซื้อ) || 1;
        const catName = (r.ประเภทวัสดุ && r.ประเภทวัสดุ.trim() !== "" ? r.ประเภทวัสดุ.trim() : "อะไหล่ทั่วไป");
        const partName = (r["ชื่อสินค้า (คลัง)"] && r["ชื่อสินค้า (คลัง)"].trim() !== "" ? r["ชื่อสินค้า (คลัง)"].trim() : "อะไหล่/วัสดุไม่ระบุชื่อ");
        const unitName = r.หน่วยนับ && r.หน่วยนับ.trim() !== "" ? r.หน่วยนับ.trim() : "ชิ้น";
        const merchantName = r.ร้านค้า && r.ร้านค้า.trim() !== "" ? r.ร้านค้า.trim() : "ไม่ระบุร้านค้า";

        totalCost += costVal;
        totalCount += 1;

        if (mIdx >= 0 && mIdx < 12) {
          list[mIdx].cost += costVal;
          list[mIdx].count += 1;
        }

        // Category breakdown
        if (!categoryMap[catName]) {
          const colorIdx = Object.keys(categoryMap).length % CATEGORY_COLORS.length;
          categoryMap[catName] = { name: catName, cost: 0, count: 0, color: CATEGORY_COLORS[colorIdx] };
        }
        categoryMap[catName].cost += costVal;
        categoryMap[catName].count += 1;

        // Top Parts aggregation
        if (!partsMap[partName]) {
          partsMap[partName] = {
            name: partName,
            category: catName,
            totalQty: 0,
            unit: unitName,
            totalCost: 0,
            merchants: {},
            count: 0,
          };
        }
        partsMap[partName].totalQty += qtyVal;
        partsMap[partName].totalCost += costVal;
        partsMap[partName].count += 1;
        partsMap[partName].merchants[merchantName] = (partsMap[partName].merchants[merchantName] || 0) + costVal;

        // Top Vendors aggregation
        if (!vendorMap[merchantName]) {
          vendorMap[merchantName] = { name: merchantName, cost: 0, count: 0, items: new Set() };
        }
        vendorMap[merchantName].cost += costVal;
        vendorMap[merchantName].count += 1;
        vendorMap[merchantName].items.add(partName);
      }
    });

    list.forEach((m) => {
      m.percentage = totalCost > 0 ? (m.cost / totalCost) * 100 : 0;
      if (m.cost > 0) activeMonthsCount++;
    });

    let peakMonth = { name: "-", cost: 0, count: 0, percentage: 0 };
    list.forEach((m) => {
      if (m.cost > peakMonth.cost) {
        peakMonth = m;
      }
    });

    const categoryList = Object.values(categoryMap)
      .map((c) => ({
        ...c,
        percentage: totalCost > 0 ? (c.cost / totalCost) * 100 : 0,
      }))
      .sort((a, b) => b.cost - a.cost);

    const topPartsList = Object.values(partsMap)
      .map((p) => {
        let mainMerchant = "-";
        let maxMerchantCost = 0;
        Object.entries(p.merchants).forEach(([mName, mCost]) => {
          if (mCost > maxMerchantCost) {
            maxMerchantCost = mCost;
            mainMerchant = mName;
          }
        });
        const avgPrice = p.totalQty > 0 ? p.totalCost / p.totalQty : 0;
        return {
          name: p.name,
          category: p.category,
          totalQty: p.totalQty,
          unit: p.unit,
          totalCost: p.totalCost,
          avgPrice,
          mainMerchant,
          count: p.count,
        };
      })
      .sort((a, b) => b.totalCost - a.totalCost);

    const topVendorsList = Object.values(vendorMap)
      .map((v) => ({
        name: v.name,
        totalCost: v.cost,
        count: v.count,
        itemsCount: v.items.size,
        percentage: totalCost > 0 ? (v.cost / totalCost) * 100 : 0,
      }))
      .sort((a, b) => b.totalCost - a.totalCost);

    return {
      list,
      totalCost,
      totalCount,
      peakMonth,
      activeMonthsCount,
      categoryList,
      topPartsList,
      topVendorsList,
    };
  }, [receipts, tanks, selectedYear]);

  // 3. Combined Total Procurement Overview (ภาพรวมงบจัดซื้อรวม)
  const procurementOverviewSummary = useMemo(() => {
    const totalCost = fuelProcurementData.totalCost + partsProcurementData.totalCost;
    const fuelCost = fuelProcurementData.totalCost;
    const partsCost = partsProcurementData.totalCost;
    const fuelPercentage = totalCost > 0 ? (fuelCost / totalCost) * 100 : 0;
    const partsPercentage = totalCost > 0 ? (partsCost / totalCost) * 100 : 0;

    const monthlyComparisonList = months.map((m, mIdx) => {
      const fuelItem = fuelProcurementData.list[mIdx];
      const partsItem = partsProcurementData.list[mIdx];
      const mTotal = fuelItem.cost + partsItem.cost;
      return {
        name: m,
        fuelCost: fuelItem.cost,
        fuelQty: fuelItem.qty,
        partsCost: partsItem.cost,
        partsCount: partsItem.count,
        totalCost: mTotal,
        fuelSharePct: mTotal > 0 ? (fuelItem.cost / mTotal) * 100 : 0,
        partsSharePct: mTotal > 0 ? (partsItem.cost / mTotal) * 100 : 0,
      };
    });

    let peakMonth = { name: "-", totalCost: 0, fuelCost: 0, partsCost: 0 };
    monthlyComparisonList.forEach((m) => {
      if (m.totalCost > peakMonth.totalCost) {
        peakMonth = { name: m.name, totalCost: m.totalCost, fuelCost: m.fuelCost, partsCost: m.partsCost };
      }
    });

    const splitDonutData = [
      { name: "น้ำมัน & คลังหลัก", value: fuelCost, percentage: fuelPercentage, color: "#f59e0b" },
      { name: "อะไหล่ & วัสดุซ่อมบำรุง", value: partsCost, percentage: partsPercentage, color: "#6366f1" },
    ].filter((item) => item.value > 0);

    // Top merchants across all receipts
    const allMerchantsMap: { [m: string]: { name: string; cost: number; count: number } } = {};
    receipts.forEach((r) => {
      if (r.สถานะ === "ไม่อนุมัติ") return;
      const parsed = parseDateObj(r.วันที่รับเข้า);
      if (parsed && parsed.year === selectedYear) {
        const mName = r.ร้านค้า && r.ร้านค้า.trim() !== "" ? r.ร้านค้า.trim() : "ไม่ระบุร้านค้า";
        const costVal = parseNum(r.มูลค่ารวม);
        if (!allMerchantsMap[mName]) {
          allMerchantsMap[mName] = { name: mName, cost: 0, count: 0 };
        }
        allMerchantsMap[mName].cost += costVal;
        allMerchantsMap[mName].count += 1;
      }
    });

    const topMerchantsOverall = Object.values(allMerchantsMap)
      .map((m) => ({
        ...m,
        percentage: totalCost > 0 ? (m.cost / totalCost) * 100 : 0,
      }))
      .sort((a, b) => b.cost - a.cost);

    return {
      totalCost,
      fuelCost,
      partsCost,
      fuelPercentage,
      partsPercentage,
      peakMonth,
      monthlyComparisonList,
      splitDonutData,
      topMerchantsOverall,
    };
  }, [fuelProcurementData, partsProcurementData, receipts, selectedYear]);

  // Annual Procurement Matrix calculation (Category Filtered)
  const annualMatrixData = useMemo(() => {
    const list = months.map((m) => ({ name: m, qty: 0, cost: 0 }));
    const isAll = !selectedCategory || selectedCategory === ALL_CAT_OPTION || selectedCategory === "ทั้งหมด";

    let displayUnit = "ลิตร";
    if (!isAll) {
      const tanksInClass = tanks.filter((t) => t.ประเภทวัสดุ === selectedCategory);
      if (tanksInClass.length > 0) {
        const uniqueUnits = Array.from(
          new Set(
            tanksInClass
              .map((t) => (t.หน่วยนับ && t.หน่วยนับ.trim() !== "" ? t.หน่วยนับ.trim() : "ลิตร"))
              .filter(Boolean)
          )
        );
        if (uniqueUnits.length === 1) {
          const refUnit = uniqueUnits[0];
          displayUnit = (refUnit === "กิโลกรัม" && selectedCategory.includes("ยาง")) ? "ตัน" : refUnit;
        } else {
          displayUnit = "หน่วยรวม";
        }
      }
    } else {
      const uniqueUnits = Array.from(
        new Set(
          tanks
            .map((t) => (t.หน่วยนับ && t.หน่วยนับ.trim() !== "" ? t.หน่วยนับ.trim() : "ลิตร"))
            .filter(Boolean)
        )
      );
      if (uniqueUnits.length === 1) {
        displayUnit = uniqueUnits[0];
      } else {
        displayUnit = "หน่วยรวม";
      }
    }

    let totalQty = 0;
    let totalCost = 0;

    receipts.forEach((r) => {
      if (r.สถานะ === "ไม่อนุมัติ") return;

      const rMat = r.ประเภทวัสดุ?.trim() || "";
      const matchedTank = findTank(tanks, r["ชื่อสินค้า (คลัง)"]);
      const tankMat = matchedTank?.ประเภทวัสดุ?.trim() || "";

      const matchCategory = isAll || rMat === selectedCategory || tankMat === selectedCategory;

      if (matchCategory) {
        const parsed = parseDateObj(r.วันที่รับเข้า);
        if (parsed && parsed.year === selectedYear) {
          const mIdx = parsed.month;
          if (mIdx >= 0 && mIdx < 12) {
            let qtyVal = parseNum(r.จำนวนที่ซื้อ);
            const costVal = parseNum(r.มูลค่ารวม);

            totalCost += costVal;

            if (rMat.includes("ยาง") || tankMat.includes("ยาง") || r.หน่วยนับ === "กิโลกรัม") {
              if (r.หน่วยนับ === "กิโลกรัม" || matchedTank?.หน่วยนับ === "กิโลกรัม") {
                qtyVal = qtyVal / 1000;
              }
            }

            totalQty += qtyVal;
            list[mIdx].qty += qtyVal;
            list[mIdx].cost += costVal;
          }
        }
      }
    });

    const averagePrice = totalQty > 0 ? totalCost / totalQty : 0;

    return { list, displayUnit, totalQty, totalCost, averagePrice };
  }, [receipts, tanks, selectedCategory, selectedYear]);

  // Product breakdown calculation for the category
  const productBreakdown = useMemo(() => {
    const isAll = !selectedCategory || selectedCategory === ALL_CAT_OPTION || selectedCategory === "ทั้งหมด";
    const tanksInClass = isAll ? tanks : tanks.filter((t) => t.ประเภทวัสดุ === selectedCategory);

    return tanksInClass.map((t, idx) => {
      let qty = 0;
      let cost = 0;

      receipts.forEach((r) => {
        if (isSameTank(t, r["ชื่อสินค้า (คลัง)"]) && r.สถานะ !== "ไม่อนุมัติ") {
          const parsed = parseDateObj(r.วันที่รับเข้า);
          if (parsed && parsed.year === selectedYear) {
            qty += parseNum(r.จำนวนที่ซื้อ);
            cost += parseNum(r.มูลค่ารวม);
          }
        }
      });

      const avg = qty > 0 ? cost / qty : 0;
      return {
        id: t.IDถัง,
        name: t["ชื่อคลัง/ถังเก็บ"],
        unit: (t.หน่วยนับ && t.หน่วยนับ.trim() !== "") ? t.หน่วยนับ.trim() : "ลิตร",
        qty,
        cost,
        avg,
        color: getTankColorConfig(t.IDถัง, t["ชื่อคลัง/ถังเก็บ"], idx),
      };
    });
  }, [receipts, tanks, selectedCategory, selectedYear]);

  // Executive Insights for Section 2 Annual Purchases
  const annualPurchaseInsights = useMemo(() => {
    let peakMonth = { name: "-", cost: 0, qty: 0 };
    let activeMonthsCount = 0;

    annualMatrixData.list.forEach((m) => {
      if (m.cost > 0) activeMonthsCount++;
      if (m.cost > peakMonth.cost) {
        peakMonth = m;
      }
    });

    let topProduct = { id: "", name: "-", cost: 0, qty: 0, unit: "" };
    productBreakdown.forEach((p) => {
      if (p.cost > topProduct.cost) {
        topProduct = { id: p.id, name: p.name, cost: p.cost, qty: p.qty, unit: p.unit };
      }
    });

    return {
      peakMonth,
      activeMonthsCount,
      topProduct,
    };
  }, [annualMatrixData, productBreakdown]);

  // Recharts Doughnut data: Stock Allocation %
  const stockChartData = useMemo(() => {
    const totalStock = tanks.reduce((s, t) => s + parseNum(t.ปริมาณคงเหลือปัจจุบัน), 0);
    return tanks.map((t, idx) => {
      const color = getTankColorConfig(t.IDถัง, t["ชื่อคลัง/ถังเก็บ"], idx);
      const currentVal = parseNum(t.ปริมาณคงเหลือปัจจุบัน);
      const pct = totalStock > 0 ? (currentVal / totalStock) * 100 : 0;
      return {
        name: t["ชื่อคลัง/ถังเก็บ"],
        value: Math.max(0, currentVal),
        percentage: pct,
        color: color.hex,
        unit: (t.หน่วยนับ && t.หน่วยนับ.trim() !== "") ? t.หน่วยนับ.trim() : "ลิตร",
      };
    });
  }, [tanks]);

  // Recharts Line chart: Monthly purchase trend of all tanks
  const lineChartData = useMemo(() => {
    const trendList = months.map((m, mIdx) => {
      const item: { name: string; [key: string]: string | number } = { name: m };
      tanks.forEach((t, idx) => {
        const keyName = t["ชื่อคลัง/ถังเก็บ"] || `ถัง ${t.IDถัง || idx + 1}`;
        item[keyName] = 0;
      });

      receipts.forEach((r) => {
        if (r.สถานะ !== "ไม่อนุมัติ") {
          const parsed = parseDateObj(r.วันที่รับเข้า);
          if (parsed && parsed.year === selectedYear && parsed.month === mIdx) {
            const matchedTank = findTank(tanks, r["ชื่อสินค้า (คลัง)"]);
            if (matchedTank) {
              const matchedIdx = tanks.indexOf(matchedTank);
              const tankName = matchedTank["ชื่อคลัง/ถังเก็บ"] || `ถัง ${matchedTank.IDถัง || matchedIdx + 1}`;
              if (item[tankName] !== undefined) {
                item[tankName] = (item[tankName] as number) + parseNum(r.มูลค่ารวม);
              }
            }
          }
        }
      });

      return item;
    });
    return trendList;
  }, [receipts, tanks, selectedYear]);

  // Recharts Monthly disbursement/consumption trend data
  const disbursementTrendData = useMemo(() => {
    const trendList = months.map((m, mIdx) => {
      const item: {
        name: string;
        totalQty: number;
        totalCost: number;
        [key: string]: string | number;
      } = {
        name: m,
        totalQty: 0,
        totalCost: 0,
      };

      tanks.forEach((t) => {
        item[t["ชื่อคลัง/ถังเก็บ"]] = 0;
        item[t["ชื่อคลัง/ถังเก็บ"] + " (บาท)"] = 0;
      });

      disbursements.forEach((d) => {
        if (d.สถานะ !== "ไม่อนุมัติ" && d.วันที่) {
          const parsed = parseDateObj(d.วันที่);
          if (parsed && parsed.year === selectedYear && parsed.month === mIdx) {
            const matchedTank = findTank(tanks, d["ชื่อสินค้า (คลัง)"]);
            if (matchedTank) {
              const tankName = matchedTank["ชื่อคลัง/ถังเก็บ"];
              const qty = parseNum(d.จำนวนที่จ่าย);
              const cost = parseNum(d.มูลค่ารวม);

              item.totalQty += qty;
              item.totalCost += cost;

              if (item[tankName] !== undefined) {
                item[tankName] = (item[tankName] as number) + qty;
              }
              const costKey = tankName + " (บาท)";
              if (item[costKey] !== undefined) {
                item[costKey] = (item[costKey] as number) + cost;
              }
            }
          }
        }
      });

      return item;
    });
    return trendList;
  }, [disbursements, tanks, selectedYear]);

  // 30-day fuel consumption trend calculation from disbursement data
  const thirtyDaysTrendData = useMemo(() => {
    const THAI_MONTHS_SHORT = [
      "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
      "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
    ];

    const result: Array<{
      dateStr: string;
      displayDate: string;
      fullDateTh: string;
      totalQty: number;
      totalCost: number;
      [key: string]: any;
    }> = [];

    const today = new Date();
    const daysList: Date[] = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      daysList.push(d);
    }

    const validDisbursements = disbursements.filter((d) => d.สถานะ !== "ไม่อนุมัติ");

    daysList.forEach((dayObj) => {
      const y = dayObj.getFullYear();
      const m = dayObj.getMonth();
      const d = dayObj.getDate();

      const displayDate = `${d} ${THAI_MONTHS_SHORT[m]}`;
      const fullDateTh = `${String(d).padStart(2, "0")}/${String(m + 1).padStart(2, "0")}/${y + 543}`;
      const isoKey = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

      let totalQty = 0;
      let totalCost = 0;

      const tankQtyMap: { [tankName: string]: number } = {};
      const tankCostMap: { [tankName: string]: number } = {};

      tanks.forEach((t) => {
        tankQtyMap[t["ชื่อคลัง/ถังเก็บ"]] = 0;
        tankCostMap[t["ชื่อคลัง/ถังเก็บ"] + " (บาท)"] = 0;
      });

      validDisbursements.forEach((disb) => {
        if (!disb.วันที่) return;
        const parsed = parseDateObj(disb.วันที่);
        if (parsed && parsed.year === y && parsed.month === m && parsed.day === d) {
          const matchedTank = findTank(tanks, disb["ชื่อสินค้า (คลัง)"]);
          const qty = parseNum(disb.จำนวนที่จ่าย);
          const cost = parseNum(disb.มูลค่ารวม);

          if (thirtyDaysTankFilter === "all" || (matchedTank && isSameTank(matchedTank, thirtyDaysTankFilter))) {
            totalQty += qty;
            totalCost += cost;
          }

          if (matchedTank) {
            const tankName = matchedTank["ชื่อคลัง/ถังเก็บ"];
            if (tankQtyMap[tankName] !== undefined) {
              tankQtyMap[tankName] += qty;
              tankCostMap[tankName + " (บาท)"] += cost;
            }
          }
        }
      });

      result.push({
        dateStr: isoKey,
        displayDate,
        fullDateTh,
        totalQty,
        totalCost,
        ...tankQtyMap,
        ...tankCostMap,
      });
    });

    return result;
  }, [disbursements, tanks, thirtyDaysTankFilter]);

  const thirtyDaysInsights = useMemo(() => {
    let totalQty30Days = 0;
    let totalCost30Days = 0;
    let maxQtyDay = { displayDate: "-", fullDateTh: "-", qty: 0, cost: 0 };

    thirtyDaysTrendData.forEach((day) => {
      totalQty30Days += day.totalQty;
      totalCost30Days += day.totalCost;
      if (day.totalQty > maxQtyDay.qty) {
        maxQtyDay = {
          displayDate: day.displayDate,
          fullDateTh: day.fullDateTh,
          qty: day.totalQty,
          cost: day.totalCost,
        };
      }
    });

    const avgQtyPerDay = totalQty30Days / 30;
    const avgCostPerDay = totalCost30Days / 30;

    return {
      totalQty30Days,
      totalCost30Days,
      avgQtyPerDay,
      avgCostPerDay,
      maxQtyDay,
    };
  }, [thirtyDaysTrendData]);

  const thirtyDaysUnit = useMemo(() => {
    if (thirtyDaysTankFilter === "all") return "ลิตร";
    const matched = findTank(tanks, thirtyDaysTankFilter);
    return matched?.หน่วยนับ && matched.หน่วยนับ.trim() !== "" ? matched.หน่วยนับ.trim() : "ลิตร";
  }, [tanks, thirtyDaysTankFilter]);

  // Insights regarding consumption patterns & spikes
  const consumptionInsights = useMemo(() => {
    const FULL_MONTHS_TH = [
      "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน",
      "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม",
      "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
    ];

    let maxCost = 0;
    let maxCostMonthIndex = -1;
    let totalYearCost = 0;
    let totalYearQty = 0;
    const productUsageTotals: { [key: string]: number } = {};

    const selectedTankObj = trendSelectedTank === "all" ? null : findTank(tanks, trendSelectedTank);

    months.forEach((m, mIdx) => {
      const data = disbursementTrendData[mIdx];
      let monthlyCost = 0;
      let monthlyQty = 0;

      if (selectedTankObj) {
        const tankName = selectedTankObj["ชื่อคลัง/ถังเก็บ"];
        monthlyCost = parseNum(data[tankName + " (บาท)"]);
        monthlyQty = parseNum(data[tankName]);
      } else {
        monthlyCost = data.totalCost;
        monthlyQty = data.totalQty;
      }

      totalYearCost += monthlyCost;
      totalYearQty += monthlyQty;

      if (monthlyCost > maxCost) {
        maxCost = monthlyCost;
        maxCostMonthIndex = mIdx;
      }

      tanks.forEach((t) => {
        const tankName = t["ชื่อคลัง/ถังเก็บ"];
        const qty = parseNum(data[tankName]);
        productUsageTotals[tankName] = (productUsageTotals[tankName] || 0) + qty;
      });
    });

    const avgMonthlyCost = totalYearCost / 12;
    const avgMonthlyQty = totalYearQty / 12;

    let topProduct = "-";
    let maxProductQty = 0;

    if (selectedTankObj) {
      topProduct = selectedTankObj["ชื่อคลัง/ถังเก็บ"];
      maxProductQty = totalYearQty;
    } else {
      Object.entries(productUsageTotals).forEach(([pName, qty]) => {
        if (qty > maxProductQty) {
          maxProductQty = qty;
          topProduct = pName;
        }
      });
    }

    const maxCostMonthFull = maxCostMonthIndex >= 0
      ? `${FULL_MONTHS_TH[maxCostMonthIndex]} ${selectedYear + 543}`
      : "ไม่มีข้อมูล";

    return {
      maxCost,
      maxCostMonthFull,
      totalYearCost,
      totalYearQty,
      avgMonthlyCost,
      avgMonthlyQty,
      topProduct,
      maxProductQty
    };
  }, [disbursementTrendData, tanks, trendSelectedTank, selectedYear]);

  // Alerts calculations (critical level checking)
  const criticalAlerts = useMemo(() => {
    return tanks.filter((t) => {
      const current = parseNum(t.ปริมาณคงเหลือปัจจุบัน);
      const alertThreshold = parseNum(t.เกณฑ์แจ้งเตือนต่ำวิกฤต);
      return current <= alertThreshold;
    });
  }, [tanks]);

  // Project Cost Summary calculation (combining disbursements and receipts)
  const projectCostSummary = useMemo(() => {
    const summary: {
      [key: string]: {
        name: string;
        status: string;
        totalCost: number;
        transCount: number;
        materials: { [key: string]: number };
        latestDisbDate: Date | null;
      };
    } = {};

    // Standardize master projects first
    projects.forEach((p) => {
      const name = p["ชื่อโครงการ/ไซต์งาน"]?.trim();
      const status = p.สถานะ?.trim() || "กำลังดำเนินการ";
      if (name) {
        summary[name] = {
          name,
          status,
          totalCost: 0,
          transCount: 0,
          materials: {},
          latestDisbDate: null,
        };
      }
    });

    const isAllCat = !selectedCategory || selectedCategory === ALL_CAT_OPTION || selectedCategory === "ทั้งหมด";

    // Populate using disbursements
    disbursements.forEach((d) => {
      const pName = d.โครงการ?.trim();
      if (!pName) return;

      if (d.สถานะ !== "ไม่อนุมัติ") {
        const parsed = parseDateObj(d.วันที่);
        if (parsed && parsed.year !== selectedYear) return;

        if (!isAllCat) {
          const matchedTank = findTank(tanks, d["ชื่อสินค้า (คลัง)"]);
          const matType = matchedTank?.ประเภทวัสดุ?.trim() || (d as any).ประเภทวัสดุ?.trim();
          if (matType && matType !== selectedCategory) return;
        }

        if (!summary[pName]) {
          summary[pName] = {
            name: pName,
            status: "กำลังดำเนินการ",
            totalCost: 0,
            transCount: 0,
            materials: {},
            latestDisbDate: null,
          };
        }

        const cost = parseNum(d.มูลค่ารวม);
        summary[pName].totalCost += cost;
        summary[pName].transCount += 1;

        const tankName = d["ชื่อสินค้า (คลัง)"];
        const matchedTank = findTank(tanks, tankName);
        const matType = matchedTank ? matchedTank.ประเภทวัสดุ || "ทั่วไป" : "ทั่วไป";

        summary[pName].materials[matType] = (summary[pName].materials[matType] || 0) + cost;

        if (parsed) {
          const dDate = new Date(parsed.year, parsed.month, parsed.day);
          if (!summary[pName].latestDisbDate || dDate > summary[pName].latestDisbDate!) {
            summary[pName].latestDisbDate = dDate;
          }
        }
      }
    });

    // Populate using receipts (direct project purchases)
    receipts.forEach((r) => {
      const pName = r.โครงการ?.trim();
      if (!pName) return;

      if (r.สถานะ !== "ไม่อนุมัติ") {
        const parsed = parseDateObj(r.วันที่รับเข้า);
        if (parsed && parsed.year !== selectedYear) return;

        if (!isAllCat) {
          const matType = r.ประเภทวัสดุ?.trim();
          if (matType && matType !== selectedCategory) return;
        }

        if (!summary[pName]) {
          summary[pName] = {
            name: pName,
            status: "กำลังดำเนินการ",
            totalCost: 0,
            transCount: 0,
            materials: {},
            latestDisbDate: null,
          };
        }

        const cost = parseNum(r.มูลค่ารวม);
        summary[pName].totalCost += cost;
        summary[pName].transCount += 1;

        const matType = r.ประเภทวัสดุ?.trim() || "ทั่วไป";
        summary[pName].materials[matType] = (summary[pName].materials[matType] || 0) + cost;

        if (parsed) {
          const rDate = new Date(parsed.year, parsed.month, parsed.day);
          if (!summary[pName].latestDisbDate || rDate > summary[pName].latestDisbDate!) {
            summary[pName].latestDisbDate = rDate;
          }
        }
      }
    });

    return Object.values(summary).sort((a, b) => b.totalCost - a.totalCost);
  }, [disbursements, receipts, tanks, projects, selectedYear, selectedCategory]);

  const allProjectNames = useMemo(() => {
    const set = new Set<string>();
    projects.forEach((p) => {
      if (p["ชื่อโครงการ/ไซต์งาน"] && p["ชื่อโครงการ/ไซต์งาน"].trim()) set.add(p["ชื่อโครงการ/ไซต์งาน"].trim());
    });
    projectCostSummary.forEach((p) => {
      if (p.name && p.name.trim()) set.add(p.name.trim());
    });
    disbursements.forEach((d) => {
      if (d.โครงการ && d.โครงการ.trim()) set.add(d.โครงการ.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "th"));
  }, [projects, projectCostSummary, disbursements]);

  // Filtered Project Cost Summary by Status (applies to ALL Section 3 Insights, KPIs, Charts & Grid)
  const projectCostSummaryFilteredByStatus = useMemo(() => {
    if (projectStatusFilter === "active") {
      return projectCostSummary.filter(
        (p) =>
          p.status === "กำลังดำเนินการ" ||
          p.status === "เปิดใช้งาน" ||
          p.status === "ดําเนินการอยู่" ||
          !p.status
      );
    } else if (projectStatusFilter === "closed") {
      return projectCostSummary.filter(
        (p) =>
          p.status === "ปิดโครงการแล้ว" ||
          p.status === "ปิดโครงการ" ||
          p.status === "เสร็จสิ้น"
      );
    }
    return projectCostSummary;
  }, [projectCostSummary, projectStatusFilter]);

  // Executive Project Insights & Chart Data (based on Status Filtered Summary)
  const projectInsights = useMemo(() => {
    let totalCostAll = 0;
    let totalTransAll = 0;
    let activeCount = 0;
    let topProject = { name: "-", totalCost: 0, transCount: 0, pctShare: 0 };

    projectCostSummaryFilteredByStatus.forEach((p) => {
      totalCostAll += p.totalCost;
      totalTransAll += p.transCount;
      if (p.totalCost > 0 || p.transCount > 0) activeCount++;
      if (p.totalCost > topProject.totalCost) {
        topProject = {
          name: p.name,
          totalCost: p.totalCost,
          transCount: p.transCount,
          pctShare: 0,
        };
      }
    });

    if (totalCostAll > 0 && topProject.totalCost > 0) {
      topProject.pctShare = Math.round((topProject.totalCost / totalCostAll) * 100);
    }

    const activeProjects = projectCostSummaryFilteredByStatus.filter((p) => p.totalCost > 0);
    const topSlice = activeProjects.slice(0, projectTopLimit);
    const topNTotalCost = topSlice.reduce((sum, p) => sum + p.totalCost, 0);
    const topNPctShare = totalCostAll > 0 ? Math.round((topNTotalCost / totalCostAll) * 100) : 0;

    const chartData = topSlice.map((p) => ({
      name: p.name,
      fullName: p.name,
      totalCost: p.totalCost,
      transCount: p.transCount,
      pctShare: totalCostAll > 0 ? ((p.totalCost / totalCostAll) * 100).toFixed(1) : "0",
      isOthers: false,
    }));

    // Add "Others" bucket if there are remaining active projects
    const remainingProjects = activeProjects.slice(projectTopLimit);
    if (remainingProjects.length > 0) {
      const remainingCost = remainingProjects.reduce((sum, p) => sum + p.totalCost, 0);
      const remainingTrans = remainingProjects.reduce((sum, p) => sum + p.transCount, 0);
      if (remainingCost > 0) {
        chartData.push({
          name: `อื่นๆ (${remainingProjects.length} โครงการ)`,
          fullName: `โครงการอื่นๆ รวม ${remainingProjects.length} โครงการ`,
          totalCost: remainingCost,
          transCount: remainingTrans,
          pctShare: totalCostAll > 0 ? ((remainingCost / totalCostAll) * 100).toFixed(1) : "0",
          isOthers: true,
        });
      }
    }

    return {
      totalCostAll,
      totalTransAll,
      activeCount,
      totalProjectsInGroup: projectCostSummaryFilteredByStatus.length,
      topProject,
      topNTotalCost,
      topNPctShare,
      topProjectsChartData: chartData,
    };
  }, [projectCostSummaryFilteredByStatus, projectTopLimit]);

  // Filtered and Sorted Projects list for UI grid
  const filteredProjects = useMemo(() => {
    let list = projectCostSummaryFilteredByStatus;

    if (projectSearchTerm.trim() !== "") {
      const term = projectSearchTerm.toLowerCase();
      list = list.filter((p) => p.name.toLowerCase().includes(term));
    }

    return [...list].sort((a, b) => {
      if (projectSortBy === "cost-desc") return b.totalCost - a.totalCost;
      if (projectSortBy === "cost-asc") return a.totalCost - b.totalCost;
      if (projectSortBy === "trans-desc") return b.transCount - a.transCount;
      if (projectSortBy === "date-desc") {
        const timeA = a.latestDisbDate ? a.latestDisbDate.getTime() : 0;
        const timeB = b.latestDisbDate ? b.latestDisbDate.getTime() : 0;
        return timeB - timeA;
      }
      if (projectSortBy === "name-asc") return a.name.localeCompare(b.name, "th");
      return 0;
    });
  }, [projectCostSummaryFilteredByStatus, projectSearchTerm, projectSortBy]);

  // Pagination calculation for Project Grid
  const projectTotalPages = Math.ceil(filteredProjects.length / projectItemsPerPage) || 1;
  const paginatedProjects = useMemo(() => {
    const startIndex = (projectCurrentPage - 1) * projectItemsPerPage;
    return filteredProjects.slice(startIndex, startIndex + projectItemsPerPage);
  }, [filteredProjects, projectCurrentPage, projectItemsPerPage]);

  // Comprehensive Project Fleet & Cost Management Calculation for Selected Project
  const selectedProjectDetailData = useMemo(() => {
    if (!selectedProjectForDetail) return null;

    const pName = selectedProjectForDetail;
    const projectObj = projects.find((p) => p["ชื่อโครงการ/ไซต์งาน"] === pName);

    // 1. VEHICLE DIRECTORY & REAL-TIME STATUS
    const fleetMap = new Map<string, Vehicle>();

    // Vehicles explicitly assigned to this project
    vehicles.forEach((v) => {
      if (v.currentProject === pName) {
        fleetMap.set(v["ทะเบียน/รหัสเครื่องจักร"] || v.IDรถ, v);
      }
    });

    // Vehicles confirmed relocated to this project
    relocationRequests.forEach((rel) => {
      if (rel.toProject === pName && (rel.status === "ยืนยันรับมอบแล้ว" || rel.status === "อยู่ระหว่างเคลื่อนย้าย")) {
        const existing = vehicles.find((v) => v["ทะเบียน/รหัสเครื่องจักร"] === rel.vehiclePlate);
        if (existing) {
          fleetMap.set(existing["ทะเบียน/รหัสเครื่องจักร"] || existing.IDรถ, existing);
        } else if (!fleetMap.has(rel.vehiclePlate)) {
          fleetMap.set(rel.vehiclePlate, {
            IDรถ: rel.id || `V-${rel.vehiclePlate}`,
            "ทะเบียน/รหัสเครื่องจักร": rel.vehiclePlate,
            ประเภทรถ: rel.vehicleType || "รถบรรทุก/เครื่องจักร",
            ยี่ห้อ: rel.vehicleBrand || "-",
            currentProject: pName,
            currentDriver: rel.toDriver || rel.fromDriver || "-",
            currentOdometer: rel.odometerAtMove || 0,
            status: "พร้อมใช้งาน",
          });
        }
      }
    });

    // Vehicles with disbursements in this project
    disbursements.forEach((d) => {
      if (d.โครงการ === pName && d.ทะเบียน) {
        const plate = d.ทะเบียน.trim();
        if (plate && !fleetMap.has(plate)) {
          const matched = vehicles.find((v) => v["ทะเบียน/รหัสเครื่องจักร"] === plate || v.IDรถ === plate);
          if (matched) {
            fleetMap.set(matched["ทะเบียน/รหัสเครื่องจักร"] || matched.IDรถ, matched);
          } else {
            fleetMap.set(plate, {
              IDรถ: `V-${plate}`,
              "ทะเบียน/รหัสเครื่องจักร": plate,
              ประเภทรถ: "เครื่องจักร/รถร่วมโครงการ",
              ยี่ห้อ: "-",
              currentProject: pName,
              currentDriver: d["ผู้เบิก/คนขับ"] || "-",
              currentOdometer: parseNum(d["เลขไมล์/ชั่วโมงการทำงาน"] || d.เลขไมล์),
              status: "พร้อมใช้งาน",
            });
          }
        }
      }
    });

    // Enrich vehicle list with real-time status and relocation history
    const fleetList = Array.from(fleetMap.values()).map((v) => {
      const plate = v["ทะเบียน/รหัสเครื่องจักร"] || v.IDรถ;

      // Active Repair Check
      const activeRepair = repairTickets.find(
        (r) =>
          r.vehiclePlate === plate &&
          r.status !== "เสร็จสิ้น" &&
          r.status !== "ยกเลิก"
      );

      // Active Relocation Check
      const activeRelocation = relocationRequests.find(
        (r) =>
          r.vehiclePlate === plate &&
          (r.status === "รอส่งมอบ" || r.status === "อยู่ระหว่างเคลื่อนย้าย")
      );

      // Past Relocations for this vehicle
      const pastRelocations = relocationRequests
        .filter((r) => r.vehiclePlate === plate && (r.toProject === pName || r.fromProject === pName))
        .sort((a, b) => b.requestDate.localeCompare(a.requestDate));

      const moveInRecord = relocationRequests
        .filter((r) => r.vehiclePlate === plate && r.toProject === pName && r.status === "ยืนยันรับมอบแล้ว")
        .sort((a, b) => (b.receivedDate || b.requestDate).localeCompare(a.receivedDate || a.requestDate))[0];

      let realTimeStatus: "พร้อมใช้งาน" | "กำลังซ่อมบำรุง" | "อยู่ระหว่างแจ้งย้าย" = "พร้อมใช้งาน";
      let statusDetails = "";

      if (activeRepair) {
        realTimeStatus = "กำลังซ่อมบำรุง";
        statusDetails = `${activeRepair.ticketNo} (${activeRepair.status}): ${activeRepair.symptomDescription || activeRepair.category}`;
      } else if (activeRelocation) {
        realTimeStatus = "อยู่ระหว่างแจ้งย้าย";
        statusDetails = `กำลังย้ายไป: ${activeRelocation.toProject} (${activeRelocation.status})`;
      }

      // Find latest odometer from disbursements or vehicle
      let latestOdo = v.currentOdometer || 0;
      disbursements.forEach((d) => {
        if (d.ทะเบียน === plate) {
          const odo = parseNum(d["เลขไมล์/ชั่วโมงการทำงาน"] || d.เลขไมล์);
          if (odo > latestOdo) latestOdo = odo;
        }
      });

      return {
        ...v,
        plate,
        realTimeStatus,
        statusDetails,
        activeRepair,
        activeRelocation,
        pastRelocations,
        moveInRecord,
        moveInDate: moveInRecord?.receivedDate || moveInRecord?.requestDate || v.lastRelocatedAt || "-",
        moveFromProject: moveInRecord?.fromProject || "-",
        scheduledMoveOut: activeRelocation ? activeRelocation.requestDate : null,
        scheduledDestination: activeRelocation ? activeRelocation.toProject : null,
        latestOdometer: latestOdo,
      };
    });

    // Counts by Real-time Status
    const readyCount = fleetList.filter((v) => v.realTimeStatus === "พร้อมใช้งาน").length;
    const repairCount = fleetList.filter((v) => v.realTimeStatus === "กำลังซ่อมบำรุง").length;
    const relocateCount = fleetList.filter((v) => v.realTimeStatus === "อยู่ระหว่างแจ้งย้าย").length;

    // 2. FUEL MANAGEMENT & KM/L CALCULATION
    const projectDisbursementsRaw = disbursements.filter(
      (d) => d.โครงการ === pName && d.สถานะ !== "ไม่อนุมัติ"
    );

    // Sort disbursements chronologically
    const sortedDisbursements = [...projectDisbursementsRaw].sort((a, b) => {
      const pA = parseDateObj(a.วันที่);
      const pB = parseDateObj(b.วันที่);
      const tA = pA ? new Date(pA.year, pA.month, pA.day).getTime() : 0;
      const tB = pB ? new Date(pB.year, pB.month, pB.day).getTime() : 0;
      return tA - tB;
    });

    // Fuel Logs with KM/L auto-calculation
    const vehicleDisbHistory = new Map<string, Array<{ odo: number; date: string; liters: number }>>();

    const fuelLogsWithEfficiency = sortedDisbursements.map((d) => {
      const plate = d.ทะเบียน?.trim() || "-";
      const odo = parseNum(d["เลขไมล์/ชั่วโมงการทำงาน"] || d.เลขไมล์);
      const liters = parseNum(d.จำนวนที่จ่าย);
      const cost = parseNum(d.มูลค่ารวม);
      const unitPrice = parseNum(d.ราคา);

      let deltaKm = 0;
      let kmPerLiter: number | null = null;
      let efficiencyRating: "good" | "normal" | "warning" | "none" = "none";
      let prevOdo: number | null = null;

      const history = vehicleDisbHistory.get(plate) || [];

      if (odo > 0 && history.length > 0) {
        // Find immediate prior odo
        const lastRecord = history[history.length - 1];
        if (lastRecord.odo > 0 && odo > lastRecord.odo) {
          deltaKm = odo - lastRecord.odo;
          prevOdo = lastRecord.odo;
          if (liters > 0) {
            kmPerLiter = deltaKm / liters;
            if (kmPerLiter >= 8.0) {
              efficiencyRating = "good";
            } else if (kmPerLiter >= 4.5) {
              efficiencyRating = "normal";
            } else {
              efficiencyRating = "warning";
            }
          }
        }
      }

      if (odo > 0) {
        history.push({ odo, date: d.วันที่, liters });
        vehicleDisbHistory.set(plate, history);
      }

      return {
        ...d,
        plate,
        odo,
        prevOdo,
        liters,
        cost,
        unitPrice,
        deltaKm,
        kmPerLiter,
        efficiencyRating,
      };
    }).reverse(); // Display most recent first

    // Vehicle Fuel Summary (Rankings & Aggregate Consumption)
    const vehicleFuelAggregates: Record<
      string,
      {
        plate: string;
        vehicleType: string;
        driver: string;
        totalCost: number;
        totalLiters: number;
        transCount: number;
        totalDeltaKm: number;
        totalLitersWithDelta: number;
        avgKmPerLiter: number | null;
        latestOdo: number;
      }
    > = {};

    fuelLogsWithEfficiency.forEach((log) => {
      const plate = log.plate;
      if (!vehicleFuelAggregates[plate]) {
        const vInfo = fleetList.find((v) => v.plate === plate);
        vehicleFuelAggregates[plate] = {
          plate,
          vehicleType: vInfo?.ประเภทรถ || "-",
          driver: log["ผู้เบิก/คนขับ"] || vInfo?.currentDriver || "-",
          totalCost: 0,
          totalLiters: 0,
          transCount: 0,
          totalDeltaKm: 0,
          totalLitersWithDelta: 0,
          avgKmPerLiter: null,
          latestOdo: log.odo,
        };
      }

      vehicleFuelAggregates[plate].totalCost += log.cost;
      vehicleFuelAggregates[plate].totalLiters += log.liters;
      vehicleFuelAggregates[plate].transCount += 1;
      if (log.deltaKm > 0 && log.liters > 0) {
        vehicleFuelAggregates[plate].totalDeltaKm += log.deltaKm;
        vehicleFuelAggregates[plate].totalLitersWithDelta += log.liters;
      }
      if (log.odo > vehicleFuelAggregates[plate].latestOdo) {
        vehicleFuelAggregates[plate].latestOdo = log.odo;
      }
    });

    Object.values(vehicleFuelAggregates).forEach((item) => {
      if (item.totalDeltaKm > 0 && item.totalLitersWithDelta > 0) {
        item.avgKmPerLiter = item.totalDeltaKm / item.totalLitersWithDelta;
      }
    });

    const vehicleFuelRanking = Object.values(vehicleFuelAggregates).sort((a, b) => b.totalCost - a.totalCost);

    // Monthly Fuel Consumption
    const monthlyFuelMap: Record<string, { monthKey: string; monthLabel: string; cost: number; liters: number; count: number }> = {};
    const thMonthNames = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

    fuelLogsWithEfficiency.forEach((log) => {
      const p = parseDateObj(log.วันที่);
      if (p) {
        const key = `${p.year}-${String(p.month + 1).padStart(2, "0")}`;
        const label = `${thMonthNames[p.month]} ${p.year + 543}`;
        if (!monthlyFuelMap[key]) {
          monthlyFuelMap[key] = { monthKey: key, monthLabel: label, cost: 0, liters: 0, count: 0 };
        }
        monthlyFuelMap[key].cost += log.cost;
        monthlyFuelMap[key].liters += log.liters;
        monthlyFuelMap[key].count += 1;
      }
    });

    const monthlyFuelData = Object.values(monthlyFuelMap).sort((a, b) => a.monthKey.localeCompare(b.monthKey));

    const totalFuelCost = fuelLogsWithEfficiency.reduce((sum, l) => sum + l.cost, 0);
    const totalFuelLiters = fuelLogsWithEfficiency.reduce((sum, l) => sum + l.liters, 0);
    const totalFuelDeltaKm = fuelLogsWithEfficiency.reduce((sum, l) => sum + l.deltaKm, 0);
    const totalFuelLitersWithDelta = fuelLogsWithEfficiency.reduce((sum, l) => (l.deltaKm > 0 ? sum + l.liters : sum), 0);
    const overallAvgKmPerLiter = totalFuelDeltaKm > 0 && totalFuelLitersWithDelta > 0 ? totalFuelDeltaKm / totalFuelLitersWithDelta : null;

    // 3. MAINTENANCE & SPARE PARTS MANAGEMENT
    const projectTickets = repairTickets.filter(
      (r) => r.project === pName || fleetList.some((v) => v.plate === r.vehiclePlate)
    );

    let totalLaborCost = 0;
    let totalExternalCost = 0;
    let totalPartsCost = 0;
    let totalRepairCost = 0;

    const partsDeductedMap: Record<
      string,
      {
        partId: string;
        partCode: string;
        partName: string;
        category: string;
        warehouse: string;
        quantity: number;
        unit: string;
        unitPrice: number;
        totalPrice: number;
        usedInTickets: string[];
      }
    > = {};

    projectTickets.forEach((ticket) => {
      const labor = parseNum(ticket.laborCost);
      const ext = parseNum(ticket.externalServiceCost);
      const parts = parseNum(ticket.partsCost);
      const other = parseNum(ticket.otherCost);
      const total = parseNum(ticket.totalCost) || labor + ext + parts + other;

      totalLaborCost += labor;
      totalExternalCost += ext;
      totalPartsCost += parts;
      totalRepairCost += total;

      // Extract used parts
      if (ticket.usedParts && Array.isArray(ticket.usedParts)) {
        ticket.usedParts.forEach((part) => {
          const key = `${part.partCode || part.partId}-${part.partName}`;
          if (!partsDeductedMap[key]) {
            partsDeductedMap[key] = {
              partId: part.partId || key,
              partCode: part.partCode || "-",
              partName: part.partName || "อะไหล่ไม่ระบุชื่อ",
              category: part.category || "อะไหล่ทั่วไป",
              warehouse: part.warehouse || "คลังไซต์งาน",
              quantity: 0,
              unit: part.unit || "ชิ้น",
              unitPrice: parseNum(part.unitPrice),
              totalPrice: 0,
              usedInTickets: [],
            };
          }
          partsDeductedMap[key].quantity += parseNum(part.quantity);
          partsDeductedMap[key].totalPrice += parseNum(part.totalPrice);
          if (ticket.ticketNo && !partsDeductedMap[key].usedInTickets.includes(ticket.ticketNo)) {
            partsDeductedMap[key].usedInTickets.push(ticket.ticketNo);
          }
        });
      }
    });

    const partsDeductedList = Object.values(partsDeductedMap).sort((a, b) => b.totalPrice - a.totalPrice);

    // Direct Project Purchases (Receipts assigned to this project)
    const directPurchases = receipts.filter(
      (r) => r.โครงการ === pName && r.สถานะ !== "ไม่อนุมัติ"
    );
    const totalDirectPurchasesCost = directPurchases.reduce((sum, r) => sum + parseNum(r.มูลค่ารวม), 0);

    const grandTotalProjectCost = totalFuelCost + totalRepairCost + totalDirectPurchasesCost;

    return {
      projectName: pName,
      projectObj,
      status: projectObj?.สถานะ || "กำลังดำเนินการ",
      fleetList,
      totalVehicles: fleetList.length,
      readyCount,
      repairCount,
      relocateCount,
      fuelLogsWithEfficiency,
      vehicleFuelRanking,
      monthlyFuelData,
      totalFuelCost,
      totalFuelLiters,
      totalFuelTransactions: fuelLogsWithEfficiency.length,
      overallAvgKmPerLiter,
      projectTickets: [...projectTickets].sort((a, b) => (b.requestDate || "").localeCompare(a.requestDate || "")),
      totalLaborCost,
      totalExternalCost,
      totalPartsCost,
      totalRepairCost,
      partsDeductedList,
      totalPartsDeductedQty: partsDeductedList.reduce((sum, p) => sum + p.quantity, 0),
      totalPartsDeductedValue: partsDeductedList.reduce((sum, p) => sum + p.totalPrice, 0),
      totalRepairTickets: projectTickets.length,
      directPurchases,
      totalDirectPurchasesCost,
      grandTotalProjectCost,
    };
  }, [selectedProjectForDetail, projects, vehicles, relocationRequests, repairTickets, disbursements, receipts]);

  // Machinery Fuel Usage Summary
  const machineryFuelSummary = useMemo(() => {
    const summary: Record<
      string,
      {
        licensePlate: string;
        totalCost: number;
        qtyByUnit: { [unit: string]: number };
        transCount: number;
        drivers: Set<string>;
        projects: Set<string>;
        fuelTypes: Record<string, { cost: number; qty: number; unit: string }>;
        latestDate: Date | null;
      }
    > = {};

    // 1. Initialize from vehicles masterdata if available
    if (vehicles && vehicles.length > 0) {
      vehicles.forEach((v) => {
        const plate = v["ทะเบียน/รหัสเครื่องจักร"]?.trim();
        if (plate && !summary[plate]) {
          summary[plate] = {
            licensePlate: plate,
            totalCost: 0,
            qtyByUnit: {} as { [unit: string]: number },
            transCount: 0,
            drivers: new Set(),
            projects: new Set(),
            fuelTypes: {},
            latestDate: null,
          };
        }
      });
    }

    // 2. Populate from approved disbursements
    const isAllCat = !selectedCategory || selectedCategory === ALL_CAT_OPTION || selectedCategory === "ทั้งหมด";

    disbursements.forEach((d) => {
      if (d.สถานะ === "ไม่อนุมัติ") return;

      // Filter by selectedYear if available
      const parsedDate = parseDateObj(d.วันที่);
      if (parsedDate && parsedDate.year !== selectedYear) return;

      // Filter by selectedCategory if selected
      if (!isAllCat) {
        const fuelItem = d["ชื่อสินค้า (คลัง)"]?.trim();
        const matchedTank = findTank(tanks, fuelItem);
        const matType = matchedTank?.ประเภทวัสดุ?.trim() || (d as any).ประเภทวัสดุ?.trim();
        if (matType && matType !== selectedCategory) return;
      }

      const plate = d.ทะเบียน?.trim() || "ไม่ระบุทะเบียน";
      const cost = parseNum(d.มูลค่ารวม);
      const qty = parseNum(d.จำนวนที่จ่าย);
      const driverName = d["ผู้เบิก/คนขับ"]?.trim();
      const projName = d.โครงการ?.trim();
      const fuelItem = d["ชื่อสินค้า (คลัง)"]?.trim() || "น้ำมันเชื้อเพลิง";
      const unitStr = d.หน่วยนับ?.trim() || "ลิตร";

      if (!summary[plate]) {
        summary[plate] = {
          licensePlate: plate,
          totalCost: 0,
          qtyByUnit: {},
          transCount: 0,
          drivers: new Set(),
          projects: new Set(),
          fuelTypes: {},
          latestDate: null,
        };
      }

      summary[plate].totalCost += cost;
      summary[plate].qtyByUnit[unitStr] = (summary[plate].qtyByUnit[unitStr] || 0) + qty;
      summary[plate].transCount += 1;

      if (driverName) summary[plate].drivers.add(driverName);
      if (projName) summary[plate].projects.add(projName);

      if (!summary[plate].fuelTypes[fuelItem]) {
        summary[plate].fuelTypes[fuelItem] = { cost: 0, qty: 0, unit: unitStr };
      }
      summary[plate].fuelTypes[fuelItem].cost += cost;
      summary[plate].fuelTypes[fuelItem].qty += qty;

      if (parsedDate) {
        const dDate = new Date(parsedDate.year, parsedDate.month, parsedDate.day);
        if (!summary[plate].latestDate || dDate > summary[plate].latestDate) {
          summary[plate].latestDate = dDate;
        }
      }
    });

    const list = Object.values(summary).map((item) => {
      const projArray = Array.from(item.projects);
      const primaryProject = projArray.length > 0 ? projArray.join(", ") : "-";
      const driverList = Array.from(item.drivers).join(", ") || "-";

      return {
        ...item,
        primaryProject,
        driverList,
      };
    });

    return list.sort((a, b) => b.totalCost - a.totalCost);
  }, [disbursements, vehicles, tanks, selectedYear, selectedCategory]);

  // Filtered and sorted machinery list (used for both Insights and Grid Table)
  const filteredMachinery = useMemo(() => {
    let list = machineryFuelSummary;

    if (machinerySearchTerm.trim() !== "") {
      const term = machinerySearchTerm.toLowerCase();
      list = list.filter(
        (m) =>
          m.licensePlate.toLowerCase().includes(term) ||
          m.driverList.toLowerCase().includes(term) ||
          m.primaryProject.toLowerCase().includes(term)
      );
    }

    if (machineryProjectFilter !== "all") {
      list = list.filter((m) => m.projects.has(machineryProjectFilter));
    }

    return [...list].sort((a, b) => {
      if (machinerySortBy === "cost-desc") return b.totalCost - a.totalCost;
      if (machinerySortBy === "cost-asc") return a.totalCost - b.totalCost;
      if (machinerySortBy === "qty-desc") {
        const qtyA = a.qtyByUnit["ลิตร"] ?? Object.values(a.qtyByUnit || {}).reduce((s, q) => s + q, 0);
        const qtyB = b.qtyByUnit["ลิตร"] ?? Object.values(b.qtyByUnit || {}).reduce((s, q) => s + q, 0);
        return qtyB - qtyA;
      }
      if (machinerySortBy === "trans-desc") return b.transCount - a.transCount;
      if (machinerySortBy === "date-desc") {
        const timeA = a.latestDate ? a.latestDate.getTime() : 0;
        const timeB = b.latestDate ? b.latestDate.getTime() : 0;
        return timeB - timeA;
      }
      if (machinerySortBy === "name-asc") return a.licensePlate.localeCompare(b.licensePlate, "th");
      return 0;
    });
  }, [machineryFuelSummary, machinerySearchTerm, machineryProjectFilter, machinerySortBy]);

  // Executive Machinery Insights & Chart Data (strictly based on filtered dataset for 100% consistency)
  const machineryInsights = useMemo(() => {
    let totalFuelCostAll = 0;
    let totalRefillTransAll = 0;
    let activeMachineryCount = 0;
    const qtyByUnitAll: { [unit: string]: number } = {};
    const fuelTypesAll: { [fuelName: string]: { qty: number; unit: string; cost: number } } = {};

    filteredMachinery.forEach((m) => {
      totalFuelCostAll += m.totalCost;
      totalRefillTransAll += m.transCount;
      const hasQty = Object.values(m.qtyByUnit || {}).some((q) => q > 0);
      if (m.totalCost > 0 || hasQty || m.transCount > 0) {
        activeMachineryCount++;
      }

      if (m.qtyByUnit) {
        Object.entries(m.qtyByUnit).forEach(([unit, qty]) => {
          qtyByUnitAll[unit] = (qtyByUnitAll[unit] || 0) + qty;
        });
      }

      if (m.fuelTypes) {
        Object.entries(m.fuelTypes).forEach(([fuelName, info]) => {
          if (!fuelTypesAll[fuelName]) {
            fuelTypesAll[fuelName] = { qty: 0, unit: info.unit, cost: 0 };
          }
          fuelTypesAll[fuelName].qty += info.qty;
          fuelTypesAll[fuelName].cost += info.cost;
        });
      }
    });

    // Strictly sort active machinery by highest fuel consumption (Top Consumers)
    const sortedActiveList = [...filteredMachinery]
      .filter((m) => m.totalCost > 0 || Object.values(m.qtyByUnit || {}).some((q) => q > 0))
      .sort((a, b) => {
        if (machineryMetric === "qty") {
          const qtyA = a.qtyByUnit["ลิตร"] ?? Object.values(a.qtyByUnit || {}).reduce((s, q) => s + q, 0);
          const qtyB = b.qtyByUnit["ลิตร"] ?? Object.values(b.qtyByUnit || {}).reduce((s, q) => s + q, 0);
          if (qtyB !== qtyA) return qtyB - qtyA;
          return b.totalCost - a.totalCost;
        }
        if (b.totalCost !== a.totalCost) return b.totalCost - a.totalCost;
        const qtyA = a.qtyByUnit["ลิตร"] ?? Object.values(a.qtyByUnit || {}).reduce((s, q) => s + q, 0);
        const qtyB = b.qtyByUnit["ลิตร"] ?? Object.values(b.qtyByUnit || {}).reduce((s, q) => s + q, 0);
        return qtyB - qtyA;
      });

    let topMachine = {
      licensePlate: "-",
      totalCost: 0,
      qtyByUnit: {} as { [unit: string]: number },
      fuelTypes: {} as { [fuelName: string]: { qty: number; unit: string; cost: number } },
      transCount: 0,
      pctShare: 0,
    };

    if (sortedActiveList.length > 0) {
      const topM = sortedActiveList[0];
      topMachine = {
        licensePlate: topM.licensePlate,
        totalCost: topM.totalCost,
        qtyByUnit: { ...topM.qtyByUnit },
        fuelTypes: { ...topM.fuelTypes },
        transCount: topM.transCount,
        pctShare: totalFuelCostAll > 0 ? Math.round((topM.totalCost / totalFuelCostAll) * 100) : 0,
      };
    }

    const topSlice = sortedActiveList.slice(0, machineryTopLimit);
    const topNTotalCost = topSlice.reduce((sum, m) => sum + m.totalCost, 0);

    const topNQtyByUnit: { [unit: string]: number } = {};
    const topNFuelTypes: { [fuelName: string]: { qty: number; unit: string; cost: number } } = {};

    topSlice.forEach((m) => {
      if (m.qtyByUnit) {
        Object.entries(m.qtyByUnit).forEach(([unit, qty]) => {
          topNQtyByUnit[unit] = (topNQtyByUnit[unit] || 0) + qty;
        });
      }
      if (m.fuelTypes) {
        Object.entries(m.fuelTypes).forEach(([fuelName, info]) => {
          if (!topNFuelTypes[fuelName]) {
            topNFuelTypes[fuelName] = { qty: 0, unit: info.unit, cost: 0 };
          }
          topNFuelTypes[fuelName].qty += info.qty;
          topNFuelTypes[fuelName].cost += info.cost;
        });
      }
    });

    const topNPctShare = totalFuelCostAll > 0 ? Math.round((topNTotalCost / totalFuelCostAll) * 100) : 0;

    const chartData = topSlice.map((m) => {
      const primaryQty = m.qtyByUnit["ลิตร"] ?? (Object.values(m.qtyByUnit)[0] || 0);
      return {
        name: m.licensePlate,
        fullName: m.licensePlate,
        totalCost: m.totalCost,
        totalQty: primaryQty,
        qtyByUnit: m.qtyByUnit,
        fuelTypes: m.fuelTypes,
        transCount: m.transCount,
        pctShare: totalFuelCostAll > 0 ? ((m.totalCost / totalFuelCostAll) * 100).toFixed(1) : "0",
        isOthers: false,
      };
    });

    const remaining = sortedActiveList.slice(machineryTopLimit);
    if (remaining.length > 0) {
      const remCost = remaining.reduce((sum, m) => sum + m.totalCost, 0);
      const remTrans = remaining.reduce((sum, m) => sum + m.transCount, 0);
      const remQtyByUnit: { [unit: string]: number } = {};
      const remFuelTypes: { [fuelName: string]: { qty: number; unit: string; cost: number } } = {};

      remaining.forEach((m) => {
        if (m.qtyByUnit) {
          Object.entries(m.qtyByUnit).forEach(([unit, qty]) => {
            remQtyByUnit[unit] = (remQtyByUnit[unit] || 0) + qty;
          });
        }
        if (m.fuelTypes) {
          Object.entries(m.fuelTypes).forEach(([fuelName, info]) => {
            if (!remFuelTypes[fuelName]) {
              remFuelTypes[fuelName] = { qty: 0, unit: info.unit, cost: 0 };
            }
            remFuelTypes[fuelName].qty += info.qty;
            remFuelTypes[fuelName].cost += info.cost;
          });
        }
      });
      const remPrimaryQty = remQtyByUnit["ลิตร"] ?? (Object.values(remQtyByUnit)[0] || 0);

      if (remCost > 0 || Object.keys(remQtyByUnit).length > 0) {
        chartData.push({
          name: `อื่นๆ (${remaining.length} คัน)`,
          fullName: `เครื่องจักรอื่นๆ รวม ${remaining.length} คัน`,
          totalCost: remCost,
          totalQty: remPrimaryQty,
          qtyByUnit: remQtyByUnit,
          fuelTypes: remFuelTypes,
          transCount: remTrans,
          pctShare: totalFuelCostAll > 0 ? ((remCost / totalFuelCostAll) * 100).toFixed(1) : "0",
          isOthers: true,
        });
      }
    }

    return {
      totalFuelCostAll,
      qtyByUnitAll,
      fuelTypesAll,
      totalRefillTransAll,
      activeMachineryCount,
      totalMachineryInGroup: filteredMachinery.length,
      topMachine,
      topNTotalCost,
      topNQtyByUnit,
      topNFuelTypes,
      topNPctShare,
      chartData,
    };
  }, [filteredMachinery, machineryTopLimit, machineryMetric]);

  // Pagination calculation for Machinery Grid
  const machineryTotalPages = Math.ceil(filteredMachinery.length / machineryItemsPerPage) || 1;
  const paginatedMachinery = useMemo(() => {
    const startIndex = (machineryCurrentPage - 1) * machineryItemsPerPage;
    return filteredMachinery.slice(startIndex, startIndex + machineryItemsPerPage);
  }, [filteredMachinery, machineryCurrentPage, machineryItemsPerPage]);

  // Low Stock Tanks Alert Calculation
  const lowStockTanks = useMemo(() => {
    return tanks.filter((t) => {
      const curr = parseNum(t.ปริมาณคงเหลือปัจจุบัน || (t as any).ปริมาณคงเหลือจริง);
      const cap = parseNum(t.ความจุสูงสุด || (t as any).ความจุถัง);
      const pct = cap > 0 ? (curr / cap) * 100 : 100;
      return pct <= 25 || curr <= 1000;
    });
  }, [tanks]);

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200">
      {/* Petro-Mach Unified Operations Dashboard (Overview) */}
      {tabMode === "dashboard" && (
        <PetroMachDashboardView
          tanks={tanks}
          receipts={receipts}
          disbursements={disbursements}
          projects={projects}
          vehicles={vehicles}
          drivers={drivers}
          repairTickets={repairTickets}
          spareParts={spareParts}
          onOpenReceiptModalWithTank={onOpenReceiptModalWithTank}
          onOpenDisbursementModalWithTank={onOpenDisbursementModalWithTank}
          onNavigateToTab={onNavigateToTab}
        />
      )}
      {/* Reports and Analytics View */}
      {tabMode === "reports" && (
        <ReportsAnalyticsView
          tanks={tanks}
          receipts={receipts}
          disbursements={disbursements}
          projects={projects}
          vehicles={vehicles}
          drivers={drivers}
          relocationRequests={relocationRequests}
          repairTickets={repairTickets}
          spareParts={spareParts}
          partTransactions={partTransactions}
          initialReportSubTab={activeReportSubTab}
          onFilterDisbursementsByProject={onFilterDisbursementsByProject}
          onFilterDisbursementsByVehicle={onFilterDisbursementsByVehicle}
          onOpenReceiptModalWithTank={onOpenReceiptModalWithTank}
          onOpenDisbursementModalWithTank={onOpenDisbursementModalWithTank}
          onOpenRepairModal={onOpenRepairModal}
          onOpenRelocationModal={onOpenRelocationModal}
          onNavigateToTab={onNavigateToTab}
        />
      )}
    </div>
  );
}
