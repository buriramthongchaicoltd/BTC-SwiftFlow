/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from "react";
import {
  Package,
  AlertTriangle,
  AlertOctagon,
  CheckCheck,
  Search,
  ChevronLeft,
  ChevronRight,
  Filter,
  ArrowUpDown,
  ArrowRight,
  Boxes,
  PieChart as PieChartIcon,
  Tag,
  Warehouse as WarehouseIcon,
  ShoppingBag,
  Clock,
  Sparkles,
  ExternalLink,
} from "lucide-react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
} from "recharts";
import { SparePart, PartTransaction, TabType } from "../types";

interface SparePartsStockViewProps {
  spareParts: SparePart[];
  partTransactions?: PartTransaction[];
  sparePartsSummary: {
    totalItems: number;
    totalQty: number;
    totalValue: number;
    criticalCount: number;
    warningCount: number;
    normalCount: number;
    categoryMap: { [cat: string]: { count: number; qty: number; value: number } };
    warehouseMap: { [wh: string]: { count: number; qty: number; value: number } };
    lowStockList: Array<{
      part: SparePart;
      deficit: number;
      pct: number;
    }>;
    topCategories: Array<{
      name: string;
      count: number;
      qty: number;
      value: number;
    }>;
  };
  filteredSpareParts: SparePart[];
  paginatedSpareParts: SparePart[];
  partSearchTerm: string;
  setPartSearchTerm: (val: string) => void;
  partCategoryFilter: string;
  setPartCategoryFilter: (val: string) => void;
  partWarehouseFilter: string;
  setPartWarehouseFilter: (val: string) => void;
  partStatusFilter: "all" | "critical" | "warning" | "normal";
  setPartStatusFilter: (val: "all" | "critical" | "warning" | "normal") => void;
  partSortBy: "status" | "value-desc" | "qty-asc" | "code" | "name";
  setPartSortBy: (val: "status" | "value-desc" | "qty-asc" | "code" | "name") => void;
  partCurrentPage: number;
  setPartCurrentPage: (page: number | ((prev: number) => number)) => void;
  partTotalPages: number;
  onNavigateToTab?: (tab: TabType) => void;
}

const CATEGORY_COLORS = [
  "#6366f1", // indigo
  "#8b5cf6", // purple
  "#ec4899", // pink
  "#f59e0b", // amber
  "#10b981", // emerald
  "#06b6d4", // cyan
  "#3b82f6", // blue
  "#f97316", // orange
  "#64748b", // slate
];

function formatNumber(num: number, decimals = 0): string {
  if (isNaN(num)) return "0";
  return num.toLocaleString("th-TH", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function SparePartsStockView({
  spareParts,
  partTransactions = [],
  sparePartsSummary,
  filteredSpareParts,
  paginatedSpareParts,
  partSearchTerm,
  setPartSearchTerm,
  partCategoryFilter,
  setPartCategoryFilter,
  partWarehouseFilter,
  setPartWarehouseFilter,
  partStatusFilter,
  setPartStatusFilter,
  partSortBy,
  setPartSortBy,
  partCurrentPage,
  setPartCurrentPage,
  partTotalPages,
  onNavigateToTab,
}: SparePartsStockViewProps) {
  // Extract unique categories & warehouses for dropdowns
  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    spareParts.forEach((p) => {
      if (p.category && p.category.trim()) set.add(p.category.trim());
    });
    return Array.from(set).sort();
  }, [spareParts]);

  const availableWarehouses = useMemo(() => {
    const set = new Set<string>();
    spareParts.forEach((p) => {
      if (p.warehouse && p.warehouse.trim()) set.add(p.warehouse.trim());
    });
    return Array.from(set).sort();
  }, [spareParts]);

  // Donut chart data for category share
  const categoryChartData = useMemo(() => {
    return sparePartsSummary.topCategories
      .filter((c) => c.value > 0)
      .map((c, idx) => ({
        name: c.name,
        value: Math.round(c.value),
        count: c.count,
        color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
      }));
  }, [sparePartsSummary.topCategories]);

  // Top 5 highest-value items
  const topValuedParts = useMemo(() => {
    return [...spareParts]
      .sort((a, b) => {
        const valA = (Number(a.currentStock) || 0) * (Number(a.costPrice) || 0);
        const valB = (Number(b.currentStock) || 0) * (Number(b.costPrice) || 0);
        return valB - valA;
      })
      .slice(0, 5);
  }, [spareParts]);

  return (
    <section
      id="section-spare-parts-inventory-overview"
      className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6"
    >
      {/* 1. Header with Title & Full-System Link */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 border-b border-slate-100 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-purple-100 text-purple-700 rounded-xl border border-purple-200/80 shadow-2xs">
              <Package className="w-5 h-5" />
            </div>
            <h2 className="text-base sm:text-lg font-black text-slate-900 leading-tight">
              รายละเอียดคลังและสต๊อกอะไหล่คงคลัง (Spare Parts & Hardware Inventory)
            </h2>
          </div>
          <p className="text-xs text-slate-500 pl-9">
            ตรวจสอบจำนวนคงคลัง จุดสั่งซื้อ (Min Stock) คลังจัดเก็บ และมูลค่าสต๊อกอะไหล่เครื่องจักรและยานพาหนะแบบเรียลไทม์
          </p>
        </div>

        {/* Action Button: Navigate to Full Parts Management */}
        {onNavigateToTab && (
          <button
            onClick={() => onNavigateToTab("parts")}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-black text-xs shadow-md shadow-purple-600/20 transition cursor-pointer self-stretch lg:self-auto justify-center"
          >
            <span>ไปยังระบบจัดการคลังอะไหล่เต็มรูปแบบ</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* 2. Mini KPI Highlights Bar for Spare Parts */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Total Items */}
        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[11px] font-extrabold uppercase">รายการอะไหล่ทั้งหมด</span>
            <Boxes className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2">
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-black font-mono text-slate-900">
                {formatNumber(sparePartsSummary.totalItems)}
              </span>
              <span className="text-xs font-bold text-slate-500">รายการ</span>
            </div>
            <p className="text-[10px] text-slate-400 font-semibold mt-0.5">
              รวม {formatNumber(sparePartsSummary.totalQty)} ชิ้น/หน่วย
            </p>
          </div>
        </div>

        {/* Low Stock (Critical) */}
        <div
          onClick={() => setPartStatusFilter("critical")}
          className={`p-4 rounded-xl border transition cursor-pointer flex flex-col justify-between ${
            sparePartsSummary.criticalCount > 0
              ? "bg-rose-50/80 border-rose-200 hover:bg-rose-100/70"
              : "bg-slate-50 border-slate-200 hover:bg-slate-100"
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-[11px] font-extrabold uppercase ${
                sparePartsSummary.criticalCount > 0 ? "text-rose-700" : "text-slate-500"
              }`}
            >
              ต่ำกว่าเกณฑ์สั่งซื้อ
            </span>
            <AlertTriangle
              className={`w-4 h-4 ${
                sparePartsSummary.criticalCount > 0
                  ? "text-rose-600 animate-pulse"
                  : "text-slate-400"
              }`}
            />
          </div>
          <div className="mt-2">
            <div className="flex items-baseline gap-1.5">
              <span
                className={`text-2xl font-black font-mono ${
                  sparePartsSummary.criticalCount > 0 ? "text-rose-700" : "text-slate-900"
                }`}
              >
                {formatNumber(sparePartsSummary.criticalCount)}
              </span>
              <span
                className={`text-xs font-bold ${
                  sparePartsSummary.criticalCount > 0 ? "text-rose-600" : "text-slate-500"
                }`}
              >
                รายการ
              </span>
            </div>
            <p
              className={`text-[10px] font-semibold mt-0.5 ${
                sparePartsSummary.criticalCount > 0 ? "text-rose-600 underline" : "text-slate-400"
              }`}
            >
              {sparePartsSummary.criticalCount > 0
                ? "⚠️ คลิกเพื่อดูรายการด่วน"
                : "ไม่มีรายการวิกฤต"}
            </p>
          </div>
        </div>

        {/* Warning Stock */}
        <div
          onClick={() => setPartStatusFilter("warning")}
          className="bg-amber-50/50 hover:bg-amber-100/60 p-4 rounded-xl border border-amber-200/80 transition cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-amber-800">
            <span className="text-[11px] font-extrabold uppercase">เฝ้าระวังเตือนสต๊อก</span>
            <AlertOctagon className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2">
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-black font-mono text-amber-900">
                {formatNumber(sparePartsSummary.warningCount)}
              </span>
              <span className="text-xs font-bold text-amber-700">รายการ</span>
            </div>
            <p className="text-[10px] text-amber-600 font-semibold mt-0.5">
              ใกล้ถึงจุดสั่งซื้อขั้นต่ำ
            </p>
          </div>
        </div>

        {/* Total Stock Value */}
        <div className="bg-purple-50/60 p-4 rounded-xl border border-purple-200/80 flex flex-col justify-between">
          <div className="flex items-center justify-between text-purple-800">
            <span className="text-[11px] font-extrabold uppercase">มูลค่าสต๊อกอะไหล่รวม</span>
            <ShoppingBag className="w-4 h-4 text-purple-600" />
          </div>
          <div className="mt-2">
            <div className="flex items-baseline gap-1">
              <span className="text-xl sm:text-2xl font-black font-mono text-purple-950 truncate">
                {formatNumber(sparePartsSummary.totalValue, 0)}
              </span>
              <span className="text-xs font-bold text-purple-700">บาท</span>
            </div>
            <p className="text-[10px] text-purple-600/90 font-semibold mt-0.5">
              คำนวณจากราคาต้นทุน × จำนวนคงคลัง
            </p>
          </div>
        </div>
      </div>

      {/* 3. Urgent Reorder Callout Alert (If any parts below min stock) */}
      {sparePartsSummary.criticalCount > 0 && (
        <div className="bg-gradient-to-r from-rose-50 via-rose-100/60 to-amber-50 p-4 rounded-2xl border border-rose-300 shadow-2xs space-y-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-rose-200/80 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping" />
              <h3 className="text-xs sm:text-sm font-black text-rose-950">
                🚨 อะไหล่ที่ต้องสั่งซื้อด่วนเนื่องจากสต๊อกต่ำกว่าเกณฑ์ขั้นต่ำ ({sparePartsSummary.criticalCount} รายการ)
              </h3>
            </div>
            <span className="text-[11px] font-bold text-rose-700">
              ควรเปิดใบสั่งซื้อเพื่อป้องกันงานซ่อมบำรุงเครื่องจักรหยุดชะงัก
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {sparePartsSummary.lowStockList.slice(0, 6).map(({ part, deficit, pct }, idx) => (
              <div
                key={`urgent-part-${idx}-${part.id}`}
                className="bg-white/95 p-3 rounded-xl border border-rose-200 shadow-2xs flex items-center justify-between gap-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-[10px] font-black bg-rose-100 text-rose-800 px-1.5 py-0.5 rounded">
                      {part.partCode}
                    </span>
                    <span className="text-[10px] font-extrabold text-slate-500">
                      {part.category}
                    </span>
                  </div>
                  <h4 className="text-xs font-bold text-slate-900 truncate">
                    {part.name}
                  </h4>
                  <p className="text-[10px] text-slate-500 truncate">
                    {part.warehouse || "คลังกลาง"} • {part.locationBin || "-"}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-xs font-black text-rose-600 font-mono">
                    เหลือ {formatNumber(Number(part.currentStock))} / Min {formatNumber(Number(part.minStock))} {part.unit}
                  </div>
                  <span className="inline-block text-[10px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full mt-0.5">
                    ขาดอีก {formatNumber(deficit)} {part.unit}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. Controls & Filters (Search, Category, Warehouse, Status, Sort) */}
      <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={partSearchTerm}
              onChange={(e) => setPartSearchTerm(e.target.value)}
              placeholder="ค้นหารหัสอะไหล่, ชื่อรายการ, หมวดหมู่, รุ่นรถที่รองรับ, คลัง..."
              className="w-full pl-9 pr-4 py-2 text-xs font-medium bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-purple-500 transition"
            />
          </div>

          {/* Quick Status Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200">
            <button
              onClick={() => setPartStatusFilter("all")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                partStatusFilter === "all"
                  ? "bg-slate-800 text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
              }`}
            >
              ทั้งหมด ({sparePartsSummary.totalItems})
            </button>
            <button
              onClick={() => setPartStatusFilter("critical")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                partStatusFilter === "critical"
                  ? "bg-rose-600 text-white shadow-xs"
                  : "text-rose-600 hover:bg-rose-50"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
              ต่ำกว่าเกณฑ์ ({sparePartsSummary.criticalCount})
            </button>
            <button
              onClick={() => setPartStatusFilter("warning")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                partStatusFilter === "warning"
                  ? "bg-amber-500 text-slate-900 shadow-xs"
                  : "text-amber-600 hover:bg-amber-50"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              เตือนภัย ({sparePartsSummary.warningCount})
            </button>
            <button
              onClick={() => setPartStatusFilter("normal")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                partStatusFilter === "normal"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-emerald-600 hover:bg-emerald-50"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              ปลอดภัย ({sparePartsSummary.normalCount})
            </button>
          </div>
        </div>

        {/* Secondary Filters (Category, Warehouse, Sort) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {/* Category Dropdown */}
            <div className="flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={partCategoryFilter}
                onChange={(e) => setPartCategoryFilter(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-700 focus:outline-none focus:ring-1 focus:ring-purple-500"
              >
                <option value="all">ทุกหมวดหมู่อะไหล่</option>
                {availableCategories.map((c) => (
                  <option key={`cat-opt-${c}`} value={c}>
                    {c} ({sparePartsSummary.categoryMap[c]?.count || 0})
                  </option>
                ))}
              </select>
            </div>

            {/* Warehouse Dropdown */}
            <div className="flex items-center gap-1.5">
              <WarehouseIcon className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={partWarehouseFilter}
                onChange={(e) => setPartWarehouseFilter(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-700 focus:outline-none focus:ring-1 focus:ring-purple-500"
              >
                <option value="all">ทุกคลังจัดเก็บ</option>
                {availableWarehouses.map((w) => (
                  <option key={`wh-opt-${w}`} value={w}>
                    {w} ({sparePartsSummary.warehouseMap[w]?.count || 0})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Sort By Dropdown */}
          <div className="flex items-center gap-2">
            <span className="text-slate-400 font-bold text-[11px]">เรียงตาม:</span>
            <select
              value={partSortBy}
              onChange={(e) => setPartSortBy(e.target.value as any)}
              className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-700 focus:outline-none focus:ring-1 focus:ring-purple-500"
            >
              <option value="status">สถานะเตือนภัยก่อน</option>
              <option value="value-desc">มูลค่าสต๊อกสูงสุด</option>
              <option value="qty-asc">จำนวนคงเหลือน้อยสุด</option>
              <option value="code">รหัสอะไหล่ (A-Z)</option>
              <option value="name">ชื่อรายการอะไหล่</option>
            </select>
          </div>
        </div>
      </div>

      {/* 5. Spare Parts Inventory Table (Desktop & Mobile View) */}
      <div className="space-y-4">
        {/* Mobile Cards View */}
        <div className="block md:hidden space-y-3">
          {paginatedSpareParts.length === 0 ? (
            <div className="bg-slate-50 border border-dashed border-slate-200 rounded-2xl p-8 text-center text-slate-400 font-bold text-xs">
              ไม่พบรายการอะไหล่ตรงตามเงื่อนไขตัวกรอง
            </div>
          ) : (
            paginatedSpareParts.map((part, idx) => {
              const current = Number(part.currentStock) || 0;
              const min = Number(part.minStock) || 1;
              const cost = Number(part.costPrice) || 0;
              const val = current * cost;
              const isCritical = current <= min;
              const isWarning = !isCritical && current <= min * 1.5;
              const pct = Math.round((current / (min * 2 || 1)) * 100);

              return (
                <div
                  key={`part-mob-card-${idx}-${part.id}`}
                  className={`p-4 rounded-2xl border shadow-2xs space-y-3 ${
                    isCritical
                      ? "bg-rose-50/40 border-rose-200"
                      : isWarning
                      ? "bg-amber-50/30 border-amber-200"
                      : "bg-white border-slate-200"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[10px] font-black bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                          {part.partCode}
                        </span>
                        <span className="bg-purple-50 text-purple-700 text-[10px] font-extrabold px-2 py-0.5 rounded border border-purple-200/60">
                          {part.category}
                        </span>
                        {isCritical ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300">
                            🔴 สั่งซื้อด่วน
                          </span>
                        ) : isWarning ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300">
                            🟡 เตือนภัย
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
                            🟢 ปกติ
                          </span>
                        )}
                      </div>
                      <h3 className="font-black text-slate-900 text-sm leading-tight">
                        {part.name}
                      </h3>
                      {part.compatibleVehicles && (
                        <p className="text-[10px] text-slate-500">
                          รองรับ: {part.compatibleVehicles}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-slate-400 font-extrabold uppercase block">
                        คงเหลือ / เกณฑ์ Min
                      </span>
                      <div className="flex items-baseline gap-1">
                        <span
                          className={`text-lg font-black font-mono ${
                            isCritical ? "text-rose-600" : "text-slate-900"
                          }`}
                        >
                          {formatNumber(current)}
                        </span>
                        <span className="text-xs font-bold text-slate-500">
                          / {formatNumber(min)} {part.unit}
                        </span>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-slate-400 font-extrabold uppercase block">
                        มูลค่ารวมคงคลัง
                      </span>
                      <span className="text-xs sm:text-sm font-black font-mono text-purple-700">
                        {formatNumber(val, 0)} บาท
                      </span>
                    </div>
                  </div>

                  <div className="text-[10px] text-slate-500 flex items-center justify-between">
                    <span>คลัง: {part.warehouse || "คลังกลาง"}</span>
                    <span>ตำแหน่ง: {part.locationBin || "-"}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200 shadow-2xs">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 text-slate-600 font-black text-[11px] border-b border-slate-200 select-none">
              <tr>
                <th className="py-3 px-3.5">รหัส & รายการอะไหล่</th>
                <th className="py-3 px-3">หมวดหมู่</th>
                <th className="py-3 px-3">คลังจัดเก็บ & ชั้นวาง</th>
                <th className="py-3 px-3 text-right">คงเหลือ / จุดสั่งซื้อ (Min)</th>
                <th className="py-3 px-3 text-right">ราคาต้นทุน</th>
                <th className="py-3 px-3 text-right">มูลค่ารวมคงคลัง</th>
                <th className="py-3 px-3 text-center">สถานะสต๊อก</th>
                <th className="py-3 px-3 text-center">การจัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedSpareParts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400 font-bold">
                    ไม่พบรายการอะไหล่ตรงตามเงื่อนไขตัวกรอง
                  </td>
                </tr>
              ) : (
                paginatedSpareParts.map((part, idx) => {
                  const current = Number(part.currentStock) || 0;
                  const min = Number(part.minStock) || 1;
                  const cost = Number(part.costPrice) || 0;
                  const val = current * cost;
                  const isCritical = current <= min;
                  const isWarning = !isCritical && current <= min * 1.5;
                  const pct = Math.min(100, Math.round((current / (min * 2 || 1)) * 100));

                  return (
                    <tr
                      key={`part-row-${idx}-${part.id}`}
                      className={`hover:bg-slate-50/80 transition ${
                        isCritical
                          ? "bg-rose-50/30"
                          : isWarning
                          ? "bg-amber-50/20"
                          : ""
                      }`}
                    >
                      {/* Code & Name */}
                      <td className="py-3 px-3.5">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] font-black bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200">
                              {part.partCode}
                            </span>
                            {part.compatibleVehicles && (
                              <span className="text-[10px] text-slate-500 font-semibold truncate max-w-[150px]">
                                {part.compatibleVehicles}
                              </span>
                            )}
                          </div>
                          <span className="font-extrabold text-slate-900 block">
                            {part.name}
                          </span>
                        </div>
                      </td>

                      {/* Category */}
                      <td className="py-3 px-3">
                        <span className="inline-block bg-purple-50 text-purple-700 text-[10px] font-extrabold px-2 py-0.5 rounded-md border border-purple-200/60">
                          {part.category}
                        </span>
                      </td>

                      {/* Warehouse & Bin */}
                      <td className="py-3 px-3 text-slate-600">
                        <div className="text-[11px] font-bold text-slate-800 truncate max-w-[140px]">
                          {part.warehouse || "คลังกลาง (HQ)"}
                        </div>
                        <span className="font-mono text-[10px] text-slate-400">
                          ชั้นวาง: {part.locationBin || "-"}
                        </span>
                      </td>

                      {/* Current vs Min Stock */}
                      <td className="py-3 px-3 text-right">
                        <div className="space-y-1">
                          <div className="flex items-baseline justify-end gap-1">
                            <span
                              className={`font-mono text-sm font-black ${
                                isCritical
                                  ? "text-rose-600"
                                  : isWarning
                                  ? "text-amber-700"
                                  : "text-slate-900"
                              }`}
                            >
                              {formatNumber(current)}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400 font-bold">
                              / Min {formatNumber(min)} {part.unit}
                            </span>
                          </div>
                          <div className="w-24 ml-auto h-1.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200/60">
                            <div
                              className={`h-full rounded-full ${
                                isCritical
                                  ? "bg-rose-500"
                                  : isWarning
                                  ? "bg-amber-500"
                                  : "bg-emerald-500"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Cost Price */}
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-700">
                        ฿{formatNumber(cost, 2)}
                      </td>

                      {/* Total Holding Value */}
                      <td className="py-3 px-3 text-right font-mono font-black text-slate-950">
                        ฿{formatNumber(val, 0)}
                      </td>

                      {/* Status Badge */}
                      <td className="py-3 px-3 text-center">
                        {isCritical ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300 animate-pulse">
                            🔴 สั่งซื้อด่วน
                          </span>
                        ) : isWarning ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300">
                            🟡 เตือนภัย
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
                            🟢 ปลอดภัย
                          </span>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-3 px-3 text-center">
                        {onNavigateToTab && (
                          <button
                            onClick={() => onNavigateToTab("parts")}
                            className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-purple-100 hover:text-purple-700 text-slate-600 text-[11px] font-bold transition cursor-pointer"
                          >
                            เบิก/รับเข้า
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {partTotalPages > 1 && (
          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-600">
            <span>
              แสดง {paginatedSpareParts.length} จากทั้งหมด {filteredSpareParts.length} รายการ (หน้า {partCurrentPage} จาก {partTotalPages})
            </span>
            <div className="flex items-center gap-1">
              <button
                disabled={partCurrentPage <= 1}
                onClick={() => setPartCurrentPage((prev) => Math.max(1, prev - 1))}
                className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              {Array.from({ length: Math.min(5, partTotalPages) }, (_, i) => {
                const pageNum = i + 1;
                return (
                  <button
                    key={`part-page-btn-${pageNum}`}
                    onClick={() => setPartCurrentPage(pageNum)}
                    className={`px-2.5 py-1 rounded-lg font-mono font-bold text-xs cursor-pointer ${
                      partCurrentPage === pageNum
                        ? "bg-purple-600 text-white"
                        : "border border-slate-200 hover:bg-slate-100 text-slate-700"
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}
              <button
                disabled={partCurrentPage >= partTotalPages}
                onClick={() => setPartCurrentPage((prev) => Math.min(partTotalPages, prev + 1))}
                className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 6. Spare Parts Analytics & Category Distribution Visuals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
        {/* Category Value Distribution Chart */}
        <div className="bg-slate-50/60 p-4 rounded-xl border border-slate-200/80 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200/70 pb-2">
            <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
              <PieChartIcon className="w-4 h-4 text-purple-600" />
              <span>สัดส่วนมูลค่าสต๊อกแยกตามหมวดหมู่อะไหล่</span>
            </h3>
            <span className="text-[10px] font-extrabold text-purple-700 bg-purple-100 px-2 py-0.5 rounded-md">
              {categoryChartData.length} หมวดหมู่
            </span>
          </div>

          {categoryChartData.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-slate-400 text-xs font-bold">
              ไม่มีข้อมูลมูลค่าสต๊อก
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={80}
                    innerRadius={45}
                    paddingAngle={3}
                  >
                    {categoryChartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: any) => [`฿${formatNumber(Number(val))} บาท`, "มูลค่าสต๊อก"]}
                    contentStyle={{
                      backgroundColor: "#0f172a",
                      color: "#fff",
                      borderRadius: "10px",
                      fontSize: "11px",
                      fontWeight: "bold",
                    }}
                  />
                  <Legend
                    layout="horizontal"
                    verticalAlign="bottom"
                    align="center"
                    wrapperStyle={{ fontSize: "10px", fontWeight: "bold" }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Top 5 High-Value Spare Parts in Stock */}
        <div className="bg-slate-50/60 p-4 rounded-xl border border-slate-200/80 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200/70 pb-2">
            <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>5 อันดับอะไหล่มูลค่าเงินทุนคงคลังสูงสุด (Top Inventory Assets)</span>
            </h3>
          </div>

          <div className="space-y-2.5 pt-1">
            {topValuedParts.map((p, idx) => {
              const current = Number(p.currentStock) || 0;
              const cost = Number(p.costPrice) || 0;
              const val = current * cost;
              const maxVal = (Number(topValuedParts[0]?.currentStock) || 1) * (Number(topValuedParts[0]?.costPrice) || 1);
              const barPct = maxVal > 0 ? Math.round((val / maxVal) * 100) : 0;

              return (
                <div
                  key={`top-part-${idx}-${p.id}`}
                  className="bg-white p-2.5 rounded-xl border border-slate-200/90 shadow-2xs space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 truncate">
                      <span className="font-mono text-[10px] font-black bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                        #{idx + 1}
                      </span>
                      <span className="font-bold text-slate-900 truncate">{p.name}</span>
                    </div>
                    <span className="font-mono font-black text-purple-700 shrink-0 ml-2">
                      ฿{formatNumber(val, 0)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span>
                      คงเหลือ {formatNumber(current)} {p.unit} @ ฿{formatNumber(cost, 0)}
                    </span>
                    <span>{p.category}</span>
                  </div>

                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-purple-500 to-indigo-600 rounded-full"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
