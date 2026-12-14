/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from "react";
import { exportElementToPdf } from "../lib/pdfExporter";
import {
  BarChart3,
  CalendarRange,
  Wallet,
  Truck,
  Building2,
  Filter,
  Download,
  TrendingUp,
  LineChart as LineChartIcon,
  Fuel,
  Package,
  Store,
  ChevronLeft,
  ChevronRight,
  Search,
  ArrowUpDown,
  FileText,
  CheckCircle2,
  Layers,
  PieChart as PieIcon,
  Sparkles,
  Loader2,
  Eye,
  SlidersHorizontal,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  Legend,
  Cell,
  CartesianGrid,
  AreaChart,
  Area,
  LabelList,
} from "recharts";
import {
  Tank,
  Receipt,
  Disbursement,
  Project,
  Vehicle,
  Driver,
  RelocationRequest,
  RepairTicket,
  SparePart,
} from "../types";
import { ProjectFleetCostView } from "./ProjectFleetCostView";
import { MachineryDashboardView } from "./MachineryDashboardView";

interface ReportsAnalyticsViewProps {
  tanks: Tank[];
  receipts: Receipt[];
  disbursements: Disbursement[];
  projects: Project[];
  vehicles: Vehicle[];
  drivers: Driver[];
  relocationRequests: RelocationRequest[];
  repairTickets: RepairTicket[];
  spareParts: SparePart[];
  partTransactions?: any[];
  initialReportSubTab?: "purchases" | "projects" | "machinery";
  onFilterDisbursementsByProject?: (projectName: string) => void;
  onFilterDisbursementsByVehicle?: (licensePlate: string) => void;
  onOpenReceiptModalWithTank?: (tankId: string) => void;
  onOpenDisbursementModalWithTank?: (tankId: string) => void;
  onOpenRepairModal?: (vehiclePlate?: string, projectName?: string) => void;
  onOpenRelocationModal?: (vehiclePlate?: string) => void;
  onNavigateToTab?: (tabName: string) => void;
}

const MONTHS_TH = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
];

const FULL_MONTHS_TH = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน",
  "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม",
  "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
];

// Helper functions
function parseNum(val: any): number {
  if (typeof val === "number") return isNaN(val) ? 0 : val;
  if (!val) return 0;
  const cleaned = String(val).replace(/,/g, "").trim();
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

function formatNumber(num: number, decimals: number = 0): string {
  if (isNaN(num) || num === null || num === undefined) return "0";
  return num.toLocaleString("th-TH", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function parseDateObj(dateStr: string | undefined | null): { year: number; month: number; day: number } | null {
  if (!dateStr) return null;
  const str = String(dateStr).trim();

  // YYYY-MM-DD
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    let year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10) - 1;
    const day = parseInt(isoMatch[3], 10);
    if (year > 2400) year -= 543;
    return { year, month, day };
  }

  // DD/MM/YYYY
  const thMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (thMatch) {
    const day = parseInt(thMatch[1], 10);
    const month = parseInt(thMatch[2], 10) - 1;
    let year = parseInt(thMatch[3], 10);
    if (year > 2400) year -= 543;
    return { year, month, day };
  }

  const d = new Date(str);
  if (!isNaN(d.getTime())) {
    let year = d.getFullYear();
    if (year > 2400) year -= 543;
    return { year, month: d.getMonth(), day: d.getDate() };
  }

  return null;
}

function findTank(tanks: Tank[], nameOrId: string | undefined): Tank | undefined {
  if (!nameOrId) return undefined;
  const term = String(nameOrId).trim().toLowerCase();
  return tanks.find(
    (t) =>
      (t.IDถัง && t.IDถัง.trim().toLowerCase() === term) ||
      (t["ชื่อคลัง/ถังเก็บ"] && t["ชื่อคลัง/ถังเก็บ"].trim().toLowerCase() === term)
  );
}

function isFuelReceiptItem(receipt: Receipt): boolean {
  const cat = (receipt.ประเภทวัสดุ || "").trim().toLowerCase();
  const name = (receipt["ชื่อสินค้า (คลัง)"] || "").trim().toLowerCase();
  return (
    cat.includes("น้ำมัน") ||
    cat.includes("ดีเซล") ||
    cat.includes("เบนซิน") ||
    cat.includes("ยางมะตอย") ||
    cat.includes("แก๊สโซฮอล์") ||
    name.includes("น้ำมัน") ||
    name.includes("ดีเซล") ||
    name.includes("เบนซิน") ||
    name.includes("ยางมะตอย") ||
    name.includes("ถัง")
  );
}

export default function ReportsAnalyticsView({
  tanks,
  receipts,
  disbursements,
  projects,
  vehicles,
  drivers,
  relocationRequests,
  repairTickets,
  spareParts,
  partTransactions,
  initialReportSubTab = "purchases",
  onFilterDisbursementsByProject,
  onFilterDisbursementsByVehicle,
  onOpenReceiptModalWithTank,
  onOpenDisbursementModalWithTank,
  onOpenRepairModal,
  onOpenRelocationModal,
  onNavigateToTab,
}: ReportsAnalyticsViewProps) {
  // Main Navigation Tab: 'purchases' | 'projects' | 'machinery'
  const [activeTab, setActiveTab] = useState<"purchases" | "projects" | "machinery">(initialReportSubTab);

  // Fiscal Year Selection
  const currentYear = new Date().getFullYear();
  const years = useMemo(() => {
    const yrSet = new Set<number>();
    yrSet.add(currentYear);
    yrSet.add(currentYear - 1);
    yrSet.add(currentYear - 2);

    receipts.forEach((r) => {
      const p = parseDateObj(r.วันที่รับเข้า);
      if (p) yrSet.add(p.year);
    });
    disbursements.forEach((d) => {
      const p = parseDateObj(d.วันที่);
      if (p) yrSet.add(p.year);
    });

    return Array.from(yrSet).sort((a, b) => b - a);
  }, [receipts, disbursements, currentYear]);

  const [selectedYear, setSelectedYear] = useState<number>(years[0] || currentYear);

  // Sub-filter for Procurement: 'all' | 'fuel' | 'parts'
  const [procurementCategoryMode, setProcurementCategoryMode] = useState<"all" | "fuel" | "parts">("all");

  // Procurement Table View Mode: 'monthly' (12 months) vs 'quarterly' (Q1 - Q4)
  const [procurementTableView, setProcurementTableView] = useState<"monthly" | "quarterly">("monthly");

  // Project Tab View Mode: 'overview' vs 'drilldown'
  const [projectsViewMode, setProjectsViewMode] = useState<"overview" | "drilldown">("overview");
  const [selectedProjectForDetail, setSelectedProjectForDetail] = useState<string>("");
  const [projectStatusFilter, setProjectStatusFilter] = useState<"all" | "active" | "closed">("all");
  const [projectSearchTerm, setProjectSearchTerm] = useState<string>("");
  const [projectSortBy, setProjectSortBy] = useState<"cost-desc" | "cost-asc" | "trans-desc" | "name-asc">("cost-desc");
  const [projectCurrentPage, setProjectCurrentPage] = useState<number>(1);
  const projectItemsPerPage = 9;

  // PDF Export State
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);

  // -------------------------------------------------------------
  // 1. DATA AGGREGATION: ANNUAL PROCUREMENT (น้ำมัน + อะไหล่)
  // -------------------------------------------------------------
  const procurementData = useMemo(() => {
    const monthlyList = MONTHS_TH.map((m) => ({
      name: m,
      fuelCost: 0,
      fuelQty: 0,
      partsCost: 0,
      partsCount: 0,
      totalCost: 0,
    }));

    let totalFuelCost = 0;
    let totalFuelQty = 0;
    let totalPartsCost = 0;
    let totalPartsCount = 0;

    const vendorMap: Record<string, { name: string; cost: number; count: number; isFuel: boolean }> = {};
    const partsCategoryMap: Record<string, number> = {};

    receipts.forEach((r) => {
      if (r.สถานะ === "ไม่อนุมัติ") return;
      const parsed = parseDateObj(r.วันที่รับเข้า);
      if (!parsed || parsed.year !== selectedYear) return;

      const mIdx = parsed.month;
      if (mIdx < 0 || mIdx >= 12) return;

      const cost = parseNum(r.มูลค่ารวม);
      const isFuel = isFuelReceiptItem(r);
      const vendorName = (r.ร้านค้า && r.ร้านค้า.trim()) ? r.ร้านค้า.trim() : "ไม่ระบุร้านค้า";

      if (!vendorMap[vendorName]) {
        vendorMap[vendorName] = { name: vendorName, cost: 0, count: 0, isFuel };
      }
      vendorMap[vendorName].cost += cost;
      vendorMap[vendorName].count += 1;

      if (isFuel) {
        let qty = parseNum(r.จำนวนที่ซื้อ);
        const rMat = (r.ประเภทวัสดุ || "").trim();
        const matchedTank = findTank(tanks, r["ชื่อสินค้า (คลัง)"]);
        const tankMat = (matchedTank?.ประเภทวัสดุ || "").trim();

        if (rMat.includes("ยาง") || tankMat.includes("ยาง") || r.หน่วยนับ === "กิโลกรัม") {
          qty = qty / 1000; // แปลงเป็นตัน
        }

        monthlyList[mIdx].fuelCost += cost;
        monthlyList[mIdx].fuelQty += qty;
        totalFuelCost += cost;
        totalFuelQty += qty;
      } else {
        const cat = (r.ประเภทวัสดุ && r.ประเภทวัสดุ.trim()) ? r.ประเภทวัสดุ.trim() : "อะไหล่ทั่วไป";
        partsCategoryMap[cat] = (partsCategoryMap[cat] || 0) + cost;

        monthlyList[mIdx].partsCost += cost;
        monthlyList[mIdx].partsCount += 1;
        totalPartsCost += cost;
        totalPartsCount += 1;
      }

      monthlyList[mIdx].totalCost += cost;
    });

    const grandTotalCost = totalFuelCost + totalPartsCost;
    const fuelSharePct = grandTotalCost > 0 ? (totalFuelCost / grandTotalCost) * 100 : 0;
    const partsSharePct = grandTotalCost > 0 ? (totalPartsCost / grandTotalCost) * 100 : 0;

    // Peak Month
    let peakMonth = { name: "-", totalCost: 0, fuelCost: 0, partsCost: 0 };
    monthlyList.forEach((m) => {
      if (m.totalCost > peakMonth.totalCost) {
        peakMonth = { name: m.name, totalCost: m.totalCost, fuelCost: m.fuelCost, partsCost: m.partsCost };
      }
    });

    // Top Vendors (Top 5)
    const topVendors = Object.values(vendorMap)
      .map((v) => ({
        ...v,
        pct: grandTotalCost > 0 ? (v.cost / grandTotalCost) * 100 : 0,
      }))
      .sort((a, b) => b.cost - a.cost);

    // Quarterly Summary
    const quarterlyData = [
      { name: "ไตรมาส 1 (ม.ค.-มี.ค.)", fuelCost: 0, partsCost: 0, totalCost: 0, fuelQty: 0 },
      { name: "ไตรมาส 2 (เม.ย.-มิ.ย.)", fuelCost: 0, partsCost: 0, totalCost: 0, fuelQty: 0 },
      { name: "ไตรมาส 3 (ก.ค.-ก.ย.)", fuelCost: 0, partsCost: 0, totalCost: 0, fuelQty: 0 },
      { name: "ไตรมาส 4 (ต.ค.-ธ.ค.)", fuelCost: 0, partsCost: 0, totalCost: 0, fuelQty: 0 },
    ];

    monthlyList.forEach((m, idx) => {
      const qIdx = Math.floor(idx / 3);
      quarterlyData[qIdx].fuelCost += m.fuelCost;
      quarterlyData[qIdx].partsCost += m.partsCost;
      quarterlyData[qIdx].totalCost += m.totalCost;
      quarterlyData[qIdx].fuelQty += m.fuelQty;
    });

    return {
      monthlyList,
      quarterlyData,
      totalFuelCost,
      totalFuelQty,
      totalPartsCost,
      totalPartsCount,
      grandTotalCost,
      fuelSharePct,
      partsSharePct,
      peakMonth,
      topVendors,
      partsCategoryMap,
    };
  }, [receipts, tanks, selectedYear]);

  // -------------------------------------------------------------
  // 2. DATA AGGREGATION: PROJECTS & FLEET COSTS
  // -------------------------------------------------------------
  const allProjectNames = useMemo(() => {
    const set = new Set<string>();
    projects.forEach((p) => {
      if (p["ชื่อโครงการ/ไซต์งาน"] && p["ชื่อโครงการ/ไซต์งาน"].trim()) {
        set.add(p["ชื่อโครงการ/ไซต์งาน"].trim());
      }
    });
    disbursements.forEach((d) => {
      if (d.โครงการ && d.โครงการ.trim()) set.add(d.โครงการ.trim());
    });
    receipts.forEach((r) => {
      if (r.โครงการ && r.โครงการ.trim()) set.add(r.โครงการ.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "th"));
  }, [projects, disbursements, receipts]);

  // Ensure selected project is valid
  useEffect(() => {
    if (!selectedProjectForDetail && allProjectNames.length > 0) {
      setSelectedProjectForDetail(allProjectNames[0]);
    }
  }, [allProjectNames, selectedProjectForDetail]);

  const projectCostSummary = useMemo(() => {
    const summary: Record<
      string,
      {
        name: string;
        status: string;
        totalCost: number;
        transCount: number;
        fuelCost: number;
        partsCost: number;
        latestDate: Date | null;
      }
    > = {};

    projects.forEach((p) => {
      const name = p["ชื่อโครงการ/ไซต์งาน"]?.trim();
      const status = p.สถานะ?.trim() || "กำลังดำเนินการ";
      if (name) {
        summary[name] = {
          name,
          status,
          totalCost: 0,
          transCount: 0,
          fuelCost: 0,
          partsCost: 0,
          latestDate: null,
        };
      }
    });

    disbursements.forEach((d) => {
      if (d.สถานะ === "ไม่อนุมัติ") return;
      const pName = d.โครงการ?.trim();
      if (!pName) return;

      const parsed = parseDateObj(d.วันที่);
      if (parsed && parsed.year !== selectedYear) return;

      if (!summary[pName]) {
        summary[pName] = {
          name: pName,
          status: "กำลังดำเนินการ",
          totalCost: 0,
          transCount: 0,
          fuelCost: 0,
          partsCost: 0,
          latestDate: null,
        };
      }

      const cost = parseNum(d.มูลค่ารวม);
      summary[pName].totalCost += cost;
      summary[pName].fuelCost += cost;
      summary[pName].transCount += 1;

      if (parsed) {
        const dDate = new Date(parsed.year, parsed.month, parsed.day);
        if (!summary[pName].latestDate || dDate > summary[pName].latestDate!) {
          summary[pName].latestDate = dDate;
        }
      }
    });

    receipts.forEach((r) => {
      if (r.สถานะ === "ไม่อนุมัติ") return;
      const pName = r.โครงการ?.trim();
      if (!pName) return;

      const parsed = parseDateObj(r.วันที่รับเข้า);
      if (parsed && parsed.year !== selectedYear) return;

      if (!summary[pName]) {
        summary[pName] = {
          name: pName,
          status: "กำลังดำเนินการ",
          totalCost: 0,
          transCount: 0,
          fuelCost: 0,
          partsCost: 0,
          latestDate: null,
        };
      }

      const cost = parseNum(r.มูลค่ารวม);
      summary[pName].totalCost += cost;
      summary[pName].partsCost += cost;
      summary[pName].transCount += 1;

      if (parsed) {
        const rDate = new Date(parsed.year, parsed.month, parsed.day);
        if (!summary[pName].latestDate || rDate > summary[pName].latestDate!) {
          summary[pName].latestDate = rDate;
        }
      }
    });

    return Object.values(summary).sort((a, b) => b.totalCost - a.totalCost);
  }, [projects, disbursements, receipts, selectedYear]);

  // Filtered project list by status and search
  const filteredProjects = useMemo(() => {
    let list = projectCostSummary;

    if (projectStatusFilter === "active") {
      list = list.filter(
        (p) =>
          p.status === "กำลังดำเนินการ" ||
          p.status === "เปิดใช้งาน" ||
          p.status === "ดําเนินการอยู่" ||
          !p.status
      );
    } else if (projectStatusFilter === "closed") {
      list = list.filter(
        (p) =>
          p.status === "ปิดโครงการแล้ว" ||
          p.status === "ปิดโครงการ" ||
          p.status === "เสร็จสิ้น"
      );
    }

    if (projectSearchTerm.trim()) {
      const term = projectSearchTerm.toLowerCase();
      list = list.filter((p) => p.name.toLowerCase().includes(term));
    }

    return [...list].sort((a, b) => {
      if (projectSortBy === "cost-desc") return b.totalCost - a.totalCost;
      if (projectSortBy === "cost-asc") return a.totalCost - b.totalCost;
      if (projectSortBy === "trans-desc") return b.transCount - a.transCount;
      if (projectSortBy === "name-asc") return a.name.localeCompare(b.name, "th");
      return 0;
    });
  }, [projectCostSummary, projectStatusFilter, projectSearchTerm, projectSortBy]);

  const projectTotalCostAll = useMemo(() => {
    return projectCostSummary.reduce((sum, p) => sum + p.totalCost, 0);
  }, [projectCostSummary]);

  const topProjectsChartData = useMemo(() => {
    const active = projectCostSummary.filter((p) => p.totalCost > 0).slice(0, 6);
    return active.map((p) => ({
      name: p.name,
      totalCost: p.totalCost,
      pctShare: projectTotalCostAll > 0 ? ((p.totalCost / projectTotalCostAll) * 100).toFixed(1) : "0",
    }));
  }, [projectCostSummary, projectTotalCostAll]);

  // Paginated Projects
  const totalPages = Math.ceil(filteredProjects.length / projectItemsPerPage) || 1;
  const paginatedProjects = useMemo(() => {
    const start = (projectCurrentPage - 1) * projectItemsPerPage;
    return filteredProjects.slice(start, start + projectItemsPerPage);
  }, [filteredProjects, projectCurrentPage, projectItemsPerPage]);

  // Detail data for selected project drilldown
  const selectedProjectDetailData = useMemo(() => {
    if (!selectedProjectForDetail) return null;

    const pName = selectedProjectForDetail;
    const projectObj = projects.find((p) => p["ชื่อโครงการ/ไซต์งาน"] === pName);

    const fleetMap = new Map<string, Vehicle>();
    vehicles.forEach((v) => {
      if (v.currentProject === pName) {
        fleetMap.set(v["ทะเบียน/รหัสเครื่องจักร"] || v.IDรถ, v);
      }
    });

    relocationRequests.forEach((rel) => {
      if (rel.toProject === pName && (rel.status === "ยืนยันรับมอบแล้ว" || rel.status === "อยู่ระหว่างเคลื่อนย้าย")) {
        const existing = vehicles.find((v) => v["ทะเบียน/รหัสเครื่องจักร"] === rel.vehiclePlate);
        if (existing) {
          fleetMap.set(existing["ทะเบียน/รหัสเครื่องจักร"] || existing.IDรถ, existing);
        }
      }
    });

    const fleetList = Array.from(fleetMap.values()).map((v) => {
      const plate = v["ทะเบียน/รหัสเครื่องจักร"] || v.IDรถ;
      const activeRepair = repairTickets.find(
        (r) => r.vehiclePlate === plate && r.status !== "เสร็จสิ้น" && r.status !== "ยกเลิก"
      );
      const activeRelocation = relocationRequests.find(
        (r) => r.vehiclePlate === plate && (r.status === "รอส่งมอบ" || r.status === "อยู่ระหว่างเคลื่อนย้าย")
      );

      let realTimeStatus: "พร้อมใช้งาน" | "กำลังซ่อมบำรุง" | "อยู่ระหว่างแจ้งย้าย" = "พร้อมใช้งาน";
      if (activeRepair) realTimeStatus = "กำลังซ่อมบำรุง";
      else if (activeRelocation) realTimeStatus = "อยู่ระหว่างแจ้งย้าย";

      return {
        ...v,
        plate,
        realTimeStatus,
        statusDetails: activeRepair ? `${activeRepair.ticketNo}: ${activeRepair.symptomDescription || ""}` : "",
        activeRepair,
        activeRelocation,
      };
    });

    const projectDisbursements = disbursements.filter(
      (d) => d.โครงการ === pName && d.สถานะ !== "ไม่อนุมัติ"
    );
    const totalFuelCost = projectDisbursements.reduce((sum, d) => sum + parseNum(d.มูลค่ารวม), 0);
    const totalFuelLiters = projectDisbursements.reduce((sum, d) => sum + parseNum(d.จำนวนที่จ่าย), 0);

    const projectTickets = repairTickets.filter(
      (r) => r.project === pName || fleetList.some((v) => v.plate === r.vehiclePlate)
    );
    const totalRepairCost = projectTickets.reduce((sum, t) => sum + parseNum(t.totalCost), 0);

    const directPurchases = receipts.filter(
      (r) => r.โครงการ === pName && r.สถานะ !== "ไม่อนุมัติ"
    );
    const totalDirectPurchasesCost = directPurchases.reduce((sum, r) => sum + parseNum(r.มูลค่ารวม), 0);

    return {
      projectName: pName,
      projectObj,
      status: projectObj?.สถานะ || "กำลังดำเนินการ",
      fleetList,
      totalVehicles: fleetList.length,
      readyCount: fleetList.filter((v) => v.realTimeStatus === "พร้อมใช้งาน").length,
      repairCount: fleetList.filter((v) => v.realTimeStatus === "กำลังซ่อมบำรุง").length,
      relocateCount: fleetList.filter((v) => v.realTimeStatus === "อยู่ระหว่างแจ้งย้าย").length,
      totalFuelCost,
      totalFuelLiters,
      totalFuelTransactions: projectDisbursements.length,
      projectTickets,
      totalRepairTickets: projectTickets.length,
      totalRepairCost,
      directPurchases,
      totalDirectPurchasesCost,
      grandTotalProjectCost: totalFuelCost + totalRepairCost + totalDirectPurchasesCost,
      fuelLogsWithEfficiency: [],
      vehicleFuelRanking: [],
      monthlyFuelData: [],
      overallAvgKmPerLiter: null,
      totalLaborCost: 0,
      totalExternalCost: 0,
      totalPartsCost: 0,
      partsDeductedList: [],
      totalPartsDeductedQty: 0,
      totalPartsDeductedValue: 0,
    };
  }, [selectedProjectForDetail, projects, vehicles, relocationRequests, repairTickets, disbursements, receipts]);

  // -------------------------------------------------------------
  // 3. PDF EXPORT HANDLER
  // -------------------------------------------------------------
  const handleExportPdf = async () => {
    try {
      setIsExportingPdf(true);
      const thaiYear = selectedYear + 543;
      let reportTitle = "สรุปรายงานการจัดซื้อและงบประมาณ";
      let fileName = `รายงานสรุป_${activeTab}_พ.ศ.${thaiYear}.pdf`;

      if (activeTab === "purchases") {
        reportTitle = `รายงานสรุปยอดจัดซื้อสะสมรายปี ประจำปี พ.ศ. ${thaiYear}`;
        fileName = `สรุปจัดซื้อสะสมรายปี_${thaiYear}.pdf`;
      } else if (activeTab === "projects") {
        reportTitle = `รายงานสรุปต้นทุนโครงการ ประจำปี พ.ศ. ${thaiYear}`;
        fileName = `สรุปต้นทุนโครงการ_${thaiYear}.pdf`;
      }

      await exportElementToPdf({
        elementId: "reports-analytics-content",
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

  return (
    <div className="space-y-5 animate-in fade-in duration-200" id="reports-analytics-root">
      {/* ============================================================== */}
      {/* 1. COMPACT UNIFIED CONTROL HEADER                              */}
      {/* ============================================================== */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-50 text-indigo-700 rounded-xl border border-indigo-100 shrink-0">
            <BarChart3 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-lg font-black text-slate-900">
                รายงานและสรุป (Reports & Analytics)
              </h1>
              <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                ปี พ.ศ. {selectedYear + 543}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              ระบบวิเคราะห์ข้อมูลยอดจัดซื้อสะสม, บริหารงบต้นทุนโครงการ และประสิทธิภาพเครื่องจักร
            </p>
          </div>
        </div>

        {/* Global Controls: Single Year Selector + Export PDF */}
        <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap shrink-0">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 shadow-2xs">
            <CalendarRange className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-slate-500">ปีงบประมาณ:</span>
            <select
              id="report-global-year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="bg-transparent font-black text-slate-900 focus:outline-none cursor-pointer pl-1"
            >
              {years.map((y) => (
                <option key={`rep-yr-${y}`} value={y}>
                  พ.ศ. {y + 543} ({y})
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={handleExportPdf}
            disabled={isExportingPdf}
            data-html2canvas-ignore="true"
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-2xs transition disabled:opacity-50 cursor-pointer"
            title="ดาวน์โหลดรายงานเป็นไฟล์ PDF รูปแบบทางการ"
          >
            {isExportingPdf ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>กำลังสร้าง PDF...</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5 text-amber-400" />
                <span>ดาวน์โหลด PDF</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 2. THREE TOP-LEVEL SEGMENTED REPORT TABS                       */}
      {/* ============================================================== */}
      <div className="bg-slate-100 p-1.5 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-1.5 shadow-2xs">
        <button
          id="btn-tab-purchases"
          onClick={() => setActiveTab("purchases")}
          className={`flex items-center justify-center space-x-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer ${
            activeTab === "purchases"
              ? "bg-white text-slate-900 shadow-xs border border-slate-200/80"
              : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
          }`}
        >
          <CalendarRange className={`w-4 h-4 shrink-0 ${activeTab === "purchases" ? "text-amber-500" : "text-slate-400"}`} />
          <span>1. สรุปจัดซื้อรายปี</span>
          <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-md bg-amber-50 text-amber-800 border border-amber-200/70 hidden md:inline-block">
            {formatNumber(procurementData.grandTotalCost / 1000000, 1)}M ฿
          </span>
        </button>

        <button
          id="btn-tab-projects"
          onClick={() => setActiveTab("projects")}
          className={`flex items-center justify-center space-x-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer ${
            activeTab === "projects"
              ? "bg-white text-slate-900 shadow-xs border border-slate-200/80"
              : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
          }`}
        >
          <Wallet className={`w-4 h-4 shrink-0 ${activeTab === "projects" ? "text-rose-500" : "text-slate-400"}`} />
          <span>2. ต้นทุนโครงการ</span>
          <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-md bg-rose-50 text-rose-800 border border-rose-200/70 hidden md:inline-block">
            {allProjectNames.length} ไซต์งาน
          </span>
        </button>

        <button
          id="btn-tab-machinery"
          onClick={() => setActiveTab("machinery")}
          className={`flex items-center justify-center space-x-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer ${
            activeTab === "machinery"
              ? "bg-white text-slate-900 shadow-xs border border-slate-200/80"
              : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
          }`}
        >
          <Truck className={`w-4 h-4 shrink-0 ${activeTab === "machinery" ? "text-emerald-600" : "text-slate-400"}`} />
          <span>3. รายงานเครื่องจักร</span>
          <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/70 hidden md:inline-block">
            {vehicles.length} คัน
          </span>
        </button>
      </div>

      {/* ============================================================== */}
      {/* 3. REPORT CONTENT CONTAINER                                    */}
      {/* ============================================================== */}
      <div id="reports-analytics-content" className="space-y-6">
        {/* ========================================================== */}
        {/* VIEW 1: ANNUAL PROCUREMENT DASHBOARD                       */}
        {/* ========================================================== */}
        {activeTab === "purchases" && (
          <div id="annual-purchase-matrix-card" className="space-y-5">
            {/* Filter Pill Controls: All vs Fuel vs Parts */}
            <div className="bg-white p-3 rounded-2xl border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs">
                <button
                  type="button"
                  onClick={() => setProcurementCategoryMode("all")}
                  className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 ${
                    procurementCategoryMode === "all"
                      ? "bg-white text-slate-900 shadow-2xs border border-slate-200/80 font-black"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 text-indigo-600" />
                  <span>ภาพรวมจัดซื้อทั้งหมด</span>
                </button>

                <button
                  type="button"
                  onClick={() => setProcurementCategoryMode("fuel")}
                  className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 ${
                    procurementCategoryMode === "fuel"
                      ? "bg-white text-amber-950 shadow-2xs border border-amber-200 font-black"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Fuel className="w-3.5 h-3.5 text-amber-500" />
                  <span>จัดซื้อน้ำมัน & คลังหลัก</span>
                </button>

                <button
                  type="button"
                  onClick={() => setProcurementCategoryMode("parts")}
                  className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 ${
                    procurementCategoryMode === "parts"
                      ? "bg-white text-indigo-950 shadow-2xs border border-indigo-200 font-black"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Package className="w-3.5 h-3.5 text-indigo-600" />
                  <span>จัดซื้ออะไหล่ & วัสดุ</span>
                </button>
              </div>

              {/* Table View Switcher: 12-Month vs Quarterly */}
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-400 font-medium">รูปแบบตาราง:</span>
                <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200/80 text-[11px]">
                  <button
                    onClick={() => setProcurementTableView("monthly")}
                    className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                      procurementTableView === "monthly" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
                    }`}
                  >
                    12 เดือนเต็ม
                  </button>
                  <button
                    onClick={() => setProcurementTableView("quarterly")}
                    className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                      procurementTableView === "quarterly" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
                    }`}
                  >
                    รายไตรมาส (Q1-Q4)
                  </button>
                </div>
              </div>
            </div>

            {/* 4 Clean Executive KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {/* Total Spend */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">
                      {procurementCategoryMode === "fuel"
                        ? "งบจัดซื้อน้ำมันทั้งปี"
                        : procurementCategoryMode === "parts"
                        ? "งบจัดซื้ออะไหล่ทั้งปี"
                        : "ยอดจัดซื้อสะสมรวมทั้งปี"}
                    </span>
                    <span className="p-1.5 bg-amber-50 text-amber-600 rounded-lg">
                      <Wallet className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="mt-2">
                    <strong className="text-2xl font-black text-slate-900 font-mono">
                      {formatNumber(
                        procurementCategoryMode === "fuel"
                          ? procurementData.totalFuelCost
                          : procurementCategoryMode === "parts"
                          ? procurementData.totalPartsCost
                          : procurementData.grandTotalCost,
                        0
                      )}
                    </strong>
                    <span className="text-xs font-bold text-slate-500 ml-1">บาท</span>
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 font-medium mt-3 pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span>ปีงบประมาณ {selectedYear + 543}</span>
                  <span className="text-slate-700 font-bold">
                    {procurementCategoryMode === "fuel"
                      ? `${formatNumber(procurementData.totalFuelQty, 0)} ลิตร`
                      : procurementCategoryMode === "parts"
                      ? `${procurementData.totalPartsCount} บิลจัดซื้อ`
                      : "น้ำมัน + อะไหล่"}
                  </span>
                </div>
              </div>

              {/* Fuel vs Parts Breakdown */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">
                      สัดส่วนงบ (น้ำมัน : อะไหล่)
                    </span>
                    <span className="p-1.5 bg-indigo-50 text-indigo-600 rounded-lg">
                      <PieIcon className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <strong className="text-lg font-black text-amber-600 font-mono">
                      {Math.round(procurementData.fuelSharePct)}%
                    </strong>
                    <span className="text-slate-300">/</span>
                    <strong className="text-lg font-black text-indigo-600 font-mono">
                      {Math.round(procurementData.partsSharePct)}%
                    </strong>
                  </div>
                </div>
                {/* Visual Ratio Bar */}
                <div className="mt-3 pt-2 border-t border-slate-100 space-y-1.5">
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden flex">
                    <div
                      className="h-full bg-amber-500 transition-all duration-300"
                      style={{ width: `${Math.max(0, Math.min(100, procurementData.fuelSharePct))}%` }}
                      title={`น้ำมัน ${procurementData.fuelSharePct.toFixed(1)}%`}
                    />
                    <div
                      className="h-full bg-indigo-600 transition-all duration-300"
                      style={{ width: `${Math.max(0, Math.min(100, procurementData.partsSharePct))}%` }}
                      title={`อะไหล่ ${procurementData.partsSharePct.toFixed(1)}%`}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                    <span className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                      <span>น้ำมัน</span>
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-indigo-600"></span>
                      <span>อะไหล่</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Peak Month */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">
                      เดือนที่จัดซื้อสูงสุด
                    </span>
                    <span className="p-1.5 bg-rose-50 text-rose-600 rounded-lg">
                      <TrendingUp className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="mt-2">
                    <strong className="text-xl font-black text-rose-900">
                      {procurementData.peakMonth.name} {selectedYear + 543}
                    </strong>
                    <span className="block text-xs font-bold text-rose-600 font-mono mt-0.5">
                      {formatNumber(procurementData.peakMonth.totalCost, 0)} บาท
                    </span>
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 font-medium mt-3 pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span>น้ำมัน: {formatNumber(procurementData.peakMonth.fuelCost, 0)} ฿</span>
                  <span>อะไหล่: {formatNumber(procurementData.peakMonth.partsCost, 0)} ฿</span>
                </div>
              </div>

              {/* Top Merchant */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">
                      ผู้ค้าหลักยอดจัดซื้อสูงสุด
                    </span>
                    <span className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg">
                      <Store className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="mt-2">
                    <strong className="text-sm font-black text-slate-900 truncate block" title={procurementData.topVendors[0]?.name || "-"}>
                      {procurementData.topVendors[0]?.name || "-"}
                    </strong>
                    <span className="text-xs font-bold text-emerald-700 font-mono mt-0.5 block">
                      {formatNumber(procurementData.topVendors[0]?.cost || 0, 0)} บาท ({procurementData.topVendors[0]?.pct.toFixed(1) || 0}%)
                    </span>
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 font-medium mt-3 pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span>จำนวนการจัดซื้อ</span>
                  <span className="text-slate-800 font-bold">{procurementData.topVendors[0]?.count || 0} ครั้ง</span>
                </div>
              </div>
            </div>

            {/* Visual Analytics: Monthly Comparison Chart + Top 5 Vendors List */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Monthly Procurement Trend Bar Chart (8 Cols) */}
              <div className="lg:col-span-8 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-indigo-600" />
                      <span>แนวโน้มมูลค่าการจัดซื้อรายเดือน ปี {selectedYear + 543}</span>
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      เปรียบเทียบงบประมาณจัดซื้อน้ำมันเชื้อเพลิง กับอะไหล่ & วัสดุอุปกรณ์
                    </p>
                  </div>
                </div>

                <div className="h-64 w-full pt-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={procurementData.monthlyList}
                      margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fontFamily: "Sarabun" }} stroke="#94a3b8" />
                      <YAxis
                        tick={{ fontSize: 10, fontFamily: "Sarabun" }}
                        stroke="#94a3b8"
                        tickFormatter={(v) => (v >= 1000000 ? `${(v / 1000000).toFixed(1)}M` : v >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`)}
                      />
                      <RechartsTooltip
                        formatter={(val: number, name: string) => [
                          `${formatNumber(val, 0)} บาท`,
                          name === "fuelCost" ? "จัดซื้อน้ำมัน" : "จัดซื้ออะไหล่",
                        ]}
                        contentStyle={{
                          backgroundColor: "#0f172a",
                          borderRadius: "12px",
                          border: "none",
                          color: "white",
                          fontSize: "12px",
                        }}
                      />
                      <Legend
                        wrapperStyle={{ fontSize: "11px", paddingTop: "8px" }}
                        formatter={(value) => (value === "fuelCost" ? "น้ำมันเชื้อเพลิง" : "อะไหล่ & วัสดุ")}
                      />
                      <Bar dataKey="fuelCost" stackId="a" fill="#f59e0b" radius={[0, 0, 0, 0]} name="fuelCost" />
                      <Bar dataKey="partsCost" stackId="a" fill="#6366f1" radius={[4, 4, 0, 0]} name="partsCost" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Top Vendors Ranking (4 Cols) */}
              <div className="lg:col-span-4 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                      <Store className="w-4 h-4 text-amber-500" />
                      <span>5 อันดับคู่ค้า / ร้านค้าหลัก</span>
                    </h3>
                    <span className="text-[10px] font-bold text-slate-400">
                      รวม {procurementData.topVendors.length} ร้าน
                    </span>
                  </div>

                  <div className="mt-3 space-y-2.5">
                    {procurementData.topVendors.slice(0, 5).map((v, idx) => (
                      <div key={`vend-top-${idx}-${v.name}`} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-800 truncate max-w-[170px]" title={v.name}>
                            #{idx + 1} {v.name}
                          </span>
                          <span className="font-mono font-black text-slate-900 text-[11px]">
                            {formatNumber(v.cost, 0)} ฿
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden flex">
                          <div
                            className={`h-full rounded-full ${idx === 0 ? "bg-amber-500" : "bg-indigo-500"}`}
                            style={{ width: `${Math.max(3, Math.min(100, v.pct))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/80 text-[11px] text-slate-600 flex items-center justify-between">
                  <span>ยอด 5 ร้านค้ารวม:</span>
                  <strong className="font-mono font-black text-slate-900">
                    {formatNumber(procurementData.topVendors.slice(0, 5).reduce((s, v) => s + v.cost, 0), 0)} ฿
                  </strong>
                </div>
              </div>
            </div>

            {/* Smart 12-Month Matrix Table (Clean & Compact) */}
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
              <div className="p-3.5 sm:p-4 bg-slate-50/70 border-b border-slate-200/80 flex items-center justify-between">
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-slate-600" />
                    <span>
                      {procurementTableView === "monthly"
                        ? `ตารางสรุปยอดจัดซื้อสะสม 12 เดือน (พ.ศ. ${selectedYear + 543})`
                        : `ตารางสรุปยอดจัดซื้อสะสมรายไตรมาส (พ.ศ. ${selectedYear + 543})`}
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    แยกรายการปริมาณน้ำมัน, มูลค่าน้ำมัน, บิลอะไหล่ และยอดรวมสุทธิ
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[700px]">
                  <thead>
                    <tr className="bg-slate-100/90 text-slate-700 font-black border-b border-slate-200 text-[11px]">
                      <th className="py-2.5 px-3 sticky left-0 bg-slate-100 z-10 w-[180px]">
                        หมวดการจัดซื้อ
                      </th>
                      {procurementTableView === "monthly" ? (
                        MONTHS_TH.map((m, idx) => (
                          <th key={`th-m-${idx}`} className="py-2 px-1 text-center font-bold text-slate-600">
                            {m}
                          </th>
                        ))
                      ) : (
                        procurementData.quarterlyData.map((q, idx) => (
                          <th key={`th-q-${idx}`} className="py-2 px-2 text-center font-bold text-slate-600">
                            {q.name}
                          </th>
                        ))
                      )}
                      <th className="py-2.5 px-3 text-center bg-slate-900 text-amber-300 font-black sticky right-0 z-10 w-[130px]">
                        รวมทั้งปี
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700 font-medium">
                    {/* Row 1: Fuel Volume */}
                    <tr className="hover:bg-amber-50/30">
                      <td className="py-2.5 px-3 font-bold text-amber-900 sticky left-0 bg-white z-10 flex items-center gap-1.5 whitespace-nowrap">
                        <Fuel className="w-3.5 h-3.5 text-amber-500" />
                        <span>ปริมาณน้ำมัน (ลิตร)</span>
                      </td>
                      {procurementTableView === "monthly"
                        ? procurementData.monthlyList.map((m, idx) => (
                            <td key={`f-qty-${idx}`} className="py-2 px-1 text-center font-mono text-slate-600 text-[11px]">
                              {m.fuelQty > 0 ? formatNumber(m.fuelQty, 0) : "-"}
                            </td>
                          ))
                        : procurementData.quarterlyData.map((q, idx) => (
                            <td key={`q-fqty-${idx}`} className="py-2 px-2 text-center font-mono text-slate-600 text-[11px]">
                              {q.fuelQty > 0 ? formatNumber(q.fuelQty, 0) : "-"}
                            </td>
                          ))}
                      <td className="py-2.5 px-3 text-center font-mono font-bold text-amber-950 bg-amber-50/60 sticky right-0 z-10 bg-white">
                        {formatNumber(procurementData.totalFuelQty, 0)}
                      </td>
                    </tr>

                    {/* Row 2: Fuel Spend */}
                    <tr className="hover:bg-amber-50/30 bg-amber-50/10">
                      <td className="py-2.5 px-3 font-bold text-amber-950 sticky left-0 bg-white z-10 flex items-center gap-1.5 whitespace-nowrap">
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        <span>จัดซื้อน้ำมัน (บาท)</span>
                      </td>
                      {procurementTableView === "monthly"
                        ? procurementData.monthlyList.map((m, idx) => (
                            <td key={`f-cost-${idx}`} className="py-2 px-1 text-center font-mono font-bold text-amber-900 text-[11px]">
                              {m.fuelCost > 0 ? formatNumber(m.fuelCost, 0) : "-"}
                            </td>
                          ))
                        : procurementData.quarterlyData.map((q, idx) => (
                            <td key={`q-fcost-${idx}`} className="py-2 px-2 text-center font-mono font-bold text-amber-900 text-[11px]">
                              {q.fuelCost > 0 ? formatNumber(q.fuelCost, 0) : "-"}
                            </td>
                          ))}
                      <td className="py-2.5 px-3 text-center font-mono font-black text-amber-950 bg-amber-100/70 sticky right-0 z-10 bg-white">
                        {formatNumber(procurementData.totalFuelCost, 0)}
                      </td>
                    </tr>

                    {/* Row 3: Spare Parts Spend */}
                    <tr className="hover:bg-indigo-50/30 bg-indigo-50/10">
                      <td className="py-2.5 px-3 font-bold text-indigo-950 sticky left-0 bg-white z-10 flex items-center gap-1.5 whitespace-nowrap">
                        <span className="w-2 h-2 rounded-full bg-indigo-600" />
                        <span>จัดซื้ออะไหล่ & วัสดุ (บาท)</span>
                      </td>
                      {procurementTableView === "monthly"
                        ? procurementData.monthlyList.map((m, idx) => (
                            <td key={`p-cost-${idx}`} className="py-2 px-1 text-center font-mono font-bold text-indigo-900 text-[11px]">
                              {m.partsCost > 0 ? formatNumber(m.partsCost, 0) : "-"}
                            </td>
                          ))
                        : procurementData.quarterlyData.map((q, idx) => (
                            <td key={`q-pcost-${idx}`} className="py-2 px-2 text-center font-mono font-bold text-indigo-900 text-[11px]">
                              {q.partsCost > 0 ? formatNumber(q.partsCost, 0) : "-"}
                            </td>
                          ))}
                      <td className="py-2.5 px-3 text-center font-mono font-black text-indigo-950 bg-indigo-100/70 sticky right-0 z-10 bg-white">
                        {formatNumber(procurementData.totalPartsCost, 0)}
                      </td>
                    </tr>

                    {/* Row 4: Total Combined Spend */}
                    <tr className="bg-slate-100 font-black">
                      <td className="py-2.5 px-3 font-black text-slate-900 sticky left-0 bg-slate-100 z-10 whitespace-nowrap">
                        ★ ยอดจัดซื้อรวมทั้งสิ้น (บาท)
                      </td>
                      {procurementTableView === "monthly"
                        ? procurementData.monthlyList.map((m, idx) => (
                            <td key={`tot-${idx}`} className="py-2 px-1 text-center font-mono font-black text-slate-900 text-[11px]">
                              {m.totalCost > 0 ? formatNumber(m.totalCost, 0) : "-"}
                            </td>
                          ))
                        : procurementData.quarterlyData.map((q, idx) => (
                            <td key={`q-tot-${idx}`} className="py-2 px-2 text-center font-mono font-black text-slate-900 text-[11px]">
                              {q.totalCost > 0 ? formatNumber(q.totalCost, 0) : "-"}
                            </td>
                          ))}
                      <td className="py-2.5 px-3 text-center font-mono font-black text-white bg-slate-900 sticky right-0 z-10">
                        {formatNumber(procurementData.grandTotalCost, 0)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Official Print Signatures (Hidden on Screen, Visible on Print/PDF) */}
            <div className="hidden print:grid grid-cols-3 gap-6 pt-6 mt-6 border-t-2 border-slate-900 text-center text-xs text-slate-800">
              <div>
                <div className="border-b border-dotted border-slate-500 pb-10 mb-2"></div>
                <p className="font-bold text-slate-900">ผู้จัดทำรายงาน</p>
                <p className="text-[11px] text-slate-500">(เจ้าหน้าที่พัสดุและคลังสินค้า)</p>
              </div>
              <div>
                <div className="border-b border-dotted border-slate-500 pb-10 mb-2"></div>
                <p className="font-bold text-slate-900">ผู้ตรวจสอบ</p>
                <p className="text-[11px] text-slate-500">(หัวหน้าแผนกจัดซื้อ / บัญชี)</p>
              </div>
              <div>
                <div className="border-b border-dotted border-slate-500 pb-10 mb-2"></div>
                <p className="font-bold text-slate-900">ผู้อนุมัติ</p>
                <p className="text-[11px] text-slate-500">(ผู้บริหาร / กรรมการผู้จัดการ)</p>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================== */}
        {/* VIEW 2: PROJECT & FLEET COSTS DASHBOARD                    */}
        {/* ========================================================== */}
        {activeTab === "projects" && (
          <div className="space-y-5">
            {/* Top Controls: Mode Switcher (Overview vs Drilldown) */}
            <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs">
                <button
                  type="button"
                  onClick={() => setProjectsViewMode("overview")}
                  className={`px-3.5 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 ${
                    projectsViewMode === "overview"
                      ? "bg-white text-slate-900 shadow-2xs border border-slate-200/80 font-black"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5 text-rose-500" />
                  <span>ภาพรวมทุกโครงการ ({allProjectNames.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setProjectsViewMode("drilldown")}
                  className={`px-3.5 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 ${
                    projectsViewMode === "drilldown"
                      ? "bg-slate-900 text-white shadow-2xs font-black"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>เจาะลึกรายโครงการ</span>
                </button>
              </div>

              {/* Project Dropdown Selector */}
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700">
                  <Building2 className="w-3.5 h-3.5 text-emerald-600" />
                  <select
                    value={selectedProjectForDetail}
                    onChange={(e) => {
                      setSelectedProjectForDetail(e.target.value);
                      setProjectsViewMode("drilldown");
                    }}
                    className="bg-transparent font-black text-slate-900 focus:outline-none cursor-pointer max-w-[200px] truncate"
                  >
                    {allProjectNames.map((pName, idx) => (
                      <option key={`proj-opt-${idx}`} value={pName}>
                        {idx + 1}. {pName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* OVERVIEW MODE */}
            {projectsViewMode === "overview" && (
              <div className="space-y-5">
                {/* 4 Project Executive KPIs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                    <div>
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">
                        งบเบิกใช้สะสมรวมทุกโครงการ
                      </span>
                      <strong className="text-2xl font-black text-rose-600 font-mono block mt-1">
                        {formatNumber(projectTotalCostAll, 0)} <span className="text-xs font-normal text-slate-500 font-sans">บาท</span>
                      </strong>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-2 pt-2 border-t border-slate-100">
                      ทั้งหมด {projectCostSummary.length} โครงการ
                    </div>
                  </div>

                  <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                    <div>
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">
                        โครงการที่ใช้งบสูงสุด
                      </span>
                      <strong className="text-sm font-black text-slate-900 truncate block mt-1" title={projectCostSummary[0]?.name || "-"}>
                        {projectCostSummary[0]?.name || "-"}
                      </strong>
                    </div>
                    <div className="text-[11px] text-rose-600 font-bold font-mono mt-2 pt-2 border-t border-slate-100 flex items-center justify-between">
                      <span>{formatNumber(projectCostSummary[0]?.totalCost || 0, 0)} ฿</span>
                      <span>
                        {projectTotalCostAll > 0
                          ? `${(((projectCostSummary[0]?.totalCost || 0) / projectTotalCostAll) * 100).toFixed(1)}%`
                          : "0%"}
                      </span>
                    </div>
                  </div>

                  <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                    <div>
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">
                        โครงการที่กำลังดำเนินงาน
                      </span>
                      <strong className="text-2xl font-black text-emerald-700 block mt-1">
                        {projectCostSummary.filter((p) => p.status !== "ปิดโครงการแล้ว" && p.status !== "เสร็จสิ้น").length}{" "}
                        <span className="text-xs font-normal text-slate-500">ไซต์งาน</span>
                      </strong>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-2 pt-2 border-t border-slate-100">
                      ปิดแล้ว {projectCostSummary.filter((p) => p.status === "ปิดโครงการแล้ว" || p.status === "เสร็จสิ้น").length} ไซต์งาน
                    </div>
                  </div>

                  <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                    <div>
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">
                        ยอดเบิกใช้เฉลี่ยต่อโครงการ
                      </span>
                      <strong className="text-2xl font-black text-slate-900 font-mono block mt-1">
                        {formatNumber(
                          projectCostSummary.length > 0 ? projectTotalCostAll / projectCostSummary.length : 0,
                          0
                        )}{" "}
                        <span className="text-xs font-normal text-slate-500 font-sans">บาท</span>
                      </strong>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-2 pt-2 border-t border-slate-100">
                      เฉลี่ยตามไซต์งานทั้งหมด
                    </div>
                  </div>
                </div>

                {/* Top Projects Horizontal Bar Chart */}
                {topProjectsChartData.length > 0 && (
                  <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3">
                    <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-rose-500" />
                      <span>ลำดับโครงการที่เบิกใช้งบประมาณสูงสุด (Top Projects)</span>
                    </h3>
                    <div className="h-52 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={topProjectsChartData}
                          layout="vertical"
                          margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                          <XAxis
                            type="number"
                            tick={{ fontSize: 10, fontFamily: "Sarabun" }}
                            tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`}
                          />
                          <YAxis
                            dataKey="name"
                            type="category"
                            width={140}
                            tick={{ fontSize: 11, fontFamily: "Sarabun", fontWeight: "bold" }}
                          />
                          <RechartsTooltip
                            formatter={(val: number) => [`${formatNumber(val, 0)} บาท`, "มูลค่าเบิกใช้"]}
                            contentStyle={{
                              backgroundColor: "#0f172a",
                              borderRadius: "12px",
                              border: "none",
                              color: "white",
                              fontSize: "12px",
                            }}
                          />
                          <Bar dataKey="totalCost" fill="#f43f5e" radius={[0, 6, 6, 0]}>
                            {topProjectsChartData.map((_, idx) => (
                              <Cell key={`cell-bar-${idx}`} fill={idx === 0 ? "#e11d48" : "#6366f1"} />
                            ))}
                            <LabelList
                              dataKey="totalCost"
                              position="right"
                              formatter={(v: number) => `${formatNumber(v, 0)} ฿`}
                              style={{ fontSize: "10px", fontWeight: "bold", fill: "#334155" }}
                            />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {/* Filter and Search Bar */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                  <div className="relative flex-1 max-w-sm w-full">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={projectSearchTerm}
                      onChange={(e) => {
                        setProjectSearchTerm(e.target.value);
                        setProjectCurrentPage(1);
                      }}
                      placeholder="ค้นหาชื่อไซต์งาน / โครงการ..."
                      className="w-full pl-9 pr-8 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                    />
                    {projectSearchTerm && (
                      <button
                        onClick={() => setProjectSearchTerm("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto text-xs">
                    <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-700">
                      <Filter className="w-3.5 h-3.5 text-slate-400" />
                      <select
                        value={projectStatusFilter}
                        onChange={(e) => {
                          setProjectStatusFilter(e.target.value as any);
                          setProjectCurrentPage(1);
                        }}
                        className="bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer"
                      >
                        <option value="all">ทุกสถานะ ({projectCostSummary.length})</option>
                        <option value="active">🟢 กำลังดำเนินการ</option>
                        <option value="closed">🔴 ปิดโครงการแล้ว</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-700">
                      <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                      <select
                        value={projectSortBy}
                        onChange={(e) => setProjectSortBy(e.target.value as any)}
                        className="bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer"
                      >
                        <option value="cost-desc">งบสูงสุด → ต่ำสุด</option>
                        <option value="cost-asc">งบน้อยสุด → สูงสุด</option>
                        <option value="trans-desc">รายการมากสุด</option>
                        <option value="name-asc">ชื่อ (ก-ฮ)</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Project Cards Grid */}
                {paginatedProjects.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {paginatedProjects.map((p, idx) => {
                      const isClosed = p.status === "ปิดโครงการแล้ว" || p.status === "เสร็จสิ้น";
                      const pctShare = projectTotalCostAll > 0 ? Math.round((p.totalCost / projectTotalCostAll) * 100) : 0;

                      return (
                        <div
                          key={`proj-c-${idx}-${p.name}`}
                          className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-md transition flex flex-col justify-between"
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded border ${
                                  isClosed ? "bg-slate-100 text-slate-600 border-slate-200" : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                }`}>
                                  {isClosed ? "🔴 ปิดโครงการ" : "🟢 กำลังดำเนินการ"}
                                </span>
                                <h4 className="text-xs font-black text-slate-900 truncate mt-1" title={p.name}>
                                  {p.name}
                                </h4>
                              </div>
                              <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-lg shrink-0">
                                {p.transCount} รายการ
                              </span>
                            </div>

                            <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 space-y-1">
                              <div className="flex items-baseline justify-between text-xs">
                                <span className="text-[10px] text-slate-500 font-bold">งบเบิกสะสม:</span>
                                <strong className="font-mono font-black text-rose-600 text-sm">
                                  {formatNumber(p.totalCost, 0)} <span className="text-[10px] font-normal text-rose-400">บาท</span>
                                </strong>
                              </div>
                              <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-rose-500 rounded-full"
                                  style={{ width: `${Math.max(2, Math.min(100, pctShare))}%` }}
                                />
                              </div>
                            </div>
                          </div>

                          <div className="pt-3 mt-3 border-t border-slate-100 flex items-center justify-between">
                            <span className="text-[10px] font-bold text-slate-400">
                              สัดส่วน: {pctShare}% ของงบรวม
                            </span>
                            <button
                              onClick={() => {
                                setSelectedProjectForDetail(p.name);
                                setProjectsViewMode("drilldown");
                              }}
                              className="text-xs font-bold text-rose-600 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
                            >
                              <span>เจาะดูไซต์งานนี้</span>
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="py-12 text-center bg-white border border-dashed border-slate-200 rounded-2xl text-slate-400 text-xs font-bold">
                    ไม่พบข้อมูลโครงการตามเงื่อนไขที่ระบุ
                  </div>
                )}

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-between pt-2 text-xs font-bold text-slate-500">
                    <span>
                      หน้า {projectCurrentPage} จาก {totalPages} ({filteredProjects.length} โครงการ)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        disabled={projectCurrentPage <= 1}
                        onClick={() => setProjectCurrentPage((prev) => Math.max(1, prev - 1))}
                        className="p-1 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        disabled={projectCurrentPage >= totalPages}
                        onClick={() => setProjectCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                        className="p-1 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* DRILLDOWN MODE */}
            {projectsViewMode === "drilldown" && (
              <div className="space-y-4">
                {selectedProjectDetailData ? (
                  <ProjectFleetCostView
                    isInline={true}
                    selectedProject={selectedProjectForDetail || allProjectNames[0] || ""}
                    projectDetailData={selectedProjectDetailData}
                    allProjects={allProjectNames}
                    projectIndex={allProjectNames.indexOf(selectedProjectForDetail || allProjectNames[0] || "")}
                    onSelectProject={(pName) => setSelectedProjectForDetail(pName)}
                    onPrevProject={() => {
                      if (allProjectNames.length === 0) return;
                      const curIdx = allProjectNames.indexOf(selectedProjectForDetail || allProjectNames[0] || "");
                      const prevIdx = curIdx <= 0 ? allProjectNames.length - 1 : curIdx - 1;
                      setSelectedProjectForDetail(allProjectNames[prevIdx]);
                    }}
                    onNextProject={() => {
                      if (allProjectNames.length === 0) return;
                      const curIdx = allProjectNames.indexOf(selectedProjectForDetail || allProjectNames[0] || "");
                      const nextIdx = curIdx >= allProjectNames.length - 1 ? 0 : curIdx + 1;
                      setSelectedProjectForDetail(allProjectNames[nextIdx]);
                    }}
                    onClose={() => setProjectsViewMode("overview")}
                    onOpenNewDisbursement={(pName, plate) => {
                      if (onOpenDisbursementModalWithTank) {
                        onOpenDisbursementModalWithTank(plate || pName);
                      }
                    }}
                    onOpenRepairModal={(plate, pName) => {
                      if (onOpenRepairModal) {
                        onOpenRepairModal(plate, pName);
                      } else if (onNavigateToTab) {
                        onNavigateToTab("repair");
                      }
                    }}
                    onOpenRelocationModal={() => {
                      if (onOpenRelocationModal) {
                        onOpenRelocationModal();
                      } else if (onNavigateToTab) {
                        onNavigateToTab("relocation");
                      }
                    }}
                    onNavigateToTab={onNavigateToTab as any}
                  />
                ) : (
                  <div className="py-12 text-center bg-white border border-slate-200 rounded-2xl text-xs text-slate-500">
                    กรุณาเลือกโครงการที่ต้องการเจาะลึก
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ========================================================== */}
        {/* VIEW 3: MACHINERY PERFORMANCE & FUEL AUDIT                */}
        {/* ========================================================== */}
        {activeTab === "machinery" && (
          <MachineryDashboardView
            vehicles={vehicles}
            disbursements={disbursements}
            repairTickets={repairTickets}
            relocationRequests={relocationRequests}
            spareParts={spareParts}
            projects={projects}
            drivers={drivers}
            selectedYear={selectedYear}
            onFilterDisbursementsByVehicle={onFilterDisbursementsByVehicle}
            onFilterDisbursementsByProject={onFilterDisbursementsByProject}
            onOpenDisbursementModal={onOpenDisbursementModalWithTank}
            onOpenRepairModal={onOpenRepairModal}
            onOpenRelocationModal={onOpenRelocationModal}
            onNavigateToTab={onNavigateToTab}
          />
        )}
      </div>
    </div>
  );
}
