import React, { useState, useMemo } from "react";
import {
  Truck,
  Search,
  ArrowUpDown,
  CheckCircle2,
  ChevronRight,
  BarChart3,
  X,
  Gauge,
  Fuel,
  Building2,
} from "lucide-react";
import { AggregatedMachine, formatNumber } from "./machineryTypes";
import { Project } from "../types";

interface MachineryListViewProps {
  machinery: AggregatedMachine[];
  selectedPlate: string | null;
  onSelectMachine: (plate: string | null) => void;
  projects?: Project[];
  totalMachinesCount: number;
  readyCount: number;
  repairCount: number;
  relocateCount: number;
}

export const MachineryListView: React.FC<MachineryListViewProps> = ({
  machinery,
  selectedPlate,
  onSelectMachine,
  projects = [],
  totalMachinesCount,
  readyCount,
  repairCount,
  relocateCount,
}) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "ready" | "repair" | "relocate">("all");
  const [projectFilter, setProjectFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"cost-desc" | "cost-asc" | "qty-desc" | "efficiency-desc" | "name-asc">("cost-desc");

  // Filter & Sort
  const filteredList = useMemo(() => {
    let list = machinery;

    // Search filter
    if (searchTerm.trim() !== "") {
      const term = searchTerm.toLowerCase();
      list = list.filter(
        (m) =>
          m.plate.toLowerCase().includes(term) ||
          m.vehicleType.toLowerCase().includes(term) ||
          m.brand.toLowerCase().includes(term) ||
          m.currentDriver.toLowerCase().includes(term) ||
          m.currentProject.toLowerCase().includes(term)
      );
    }

    // Status filter
    if (statusFilter === "ready") list = list.filter((m) => m.realTimeStatus === "พร้อมใช้งาน");
    if (statusFilter === "repair") list = list.filter((m) => m.realTimeStatus === "กำลังซ่อมบำรุง");
    if (statusFilter === "relocate") list = list.filter((m) => m.realTimeStatus === "อยู่ระหว่างแจ้งย้าย");

    // Project filter
    if (projectFilter !== "all") {
      list = list.filter((m) => m.currentProject === projectFilter);
    }

    // Sort
    return [...list].sort((a, b) => {
      if (sortBy === "cost-desc") return b.totalFuelCost - a.totalFuelCost;
      if (sortBy === "cost-asc") return a.totalFuelCost - b.totalFuelCost;
      if (sortBy === "qty-desc") return b.totalFuelLiters - a.totalFuelLiters;
      if (sortBy === "efficiency-desc") return (b.avgKmPerLiter || 0) - (a.avgKmPerLiter || 0);
      if (sortBy === "name-asc") return a.plate.localeCompare(b.plate, "th");
      return 0;
    });
  }, [machinery, searchTerm, statusFilter, projectFilter, sortBy]);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col h-full overflow-hidden">
      {/* 1. Header with Count */}
      <div className="p-4 border-b border-slate-100 space-y-3 bg-slate-50/50">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="p-1.5 bg-emerald-50 text-emerald-700 rounded-lg border border-emerald-200/60">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">รายการเครื่องจักร</h3>
              <p className="text-[11px] text-slate-500 font-medium">คลิกเพื่อดูข้อมูลและประวัติรายคัน</p>
            </div>
          </div>
          <span className="text-xs font-black px-2.5 py-1 bg-white text-slate-700 rounded-lg border border-slate-200 shadow-2xs">
            {filteredList.length} / {totalMachinesCount} คัน
          </span>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="ค้นหาทะเบียน, รุ่น, คนขับ, ไซต์งาน..."
            className="w-full pl-8 pr-8 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-medium transition shadow-2xs"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm("")}
              className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Status Filters */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 scrollbar-none text-[11px]">
          <button
            onClick={() => setStatusFilter("all")}
            className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer shrink-0 ${
              statusFilter === "all"
                ? "bg-slate-900 text-white shadow-xs"
                : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
            }`}
          >
            ทั้งหมด ({totalMachinesCount})
          </button>
          <button
            onClick={() => setStatusFilter("ready")}
            className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer shrink-0 flex items-center gap-1 ${
              statusFilter === "ready"
                ? "bg-emerald-600 text-white shadow-xs"
                : "bg-white text-emerald-700 hover:bg-emerald-50 border border-slate-200"
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            พร้อม ({readyCount})
          </button>
          <button
            onClick={() => setStatusFilter("repair")}
            className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer shrink-0 flex items-center gap-1 ${
              statusFilter === "repair"
                ? "bg-amber-500 text-slate-950 shadow-xs font-black"
                : "bg-white text-amber-800 hover:bg-amber-50 border border-slate-200"
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            ซ่อม ({repairCount})
          </button>
          <button
            onClick={() => setStatusFilter("relocate")}
            className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer shrink-0 flex items-center gap-1 ${
              statusFilter === "relocate"
                ? "bg-blue-600 text-white shadow-xs"
                : "bg-white text-blue-700 hover:bg-blue-50 border border-slate-200"
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
            ย้าย ({relocateCount})
          </button>
        </div>

        {/* Secondary Filters: Project & Sort */}
        <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
          <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1 shadow-2xs">
            <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer w-full truncate"
            >
              <option value="all">ทุกโครงการ</option>
              {projects.map((p, idx) => (
                <option key={`p-${idx}`} value={p["ชื่อโครงการ/ไซต์งาน"]}>
                  {p["ชื่อโครงการ/ไซต์งาน"]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1 shadow-2xs">
            <ArrowUpDown className="w-3 h-3 text-slate-400 shrink-0" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer w-full truncate"
            >
              <option value="cost-desc">ค่าน้ำมันมากสุด</option>
              <option value="cost-asc">ค่าน้ำมันน้อยสุด</option>
              <option value="qty-desc">ปริมาณลิตรมากสุด</option>
              <option value="efficiency-desc">KM/L ประหยัดสุด</option>
              <option value="name-asc">ทะเบียน (ก-ฮ)</option>
            </select>
          </div>
        </div>
      </div>

      {/* 2. Top Pinned Default Item: "ภาพรวมเครื่องจักร (Fleet Overview)" */}
      <div className="p-3 bg-slate-50/80 border-b border-slate-200/80">
        <button
          type="button"
          onClick={() => onSelectMachine(null)}
          className={`w-full text-left p-3 rounded-xl border transition-all duration-150 cursor-pointer flex items-center justify-between ${
            selectedPlate === null
              ? "bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-600/20 ring-2 ring-emerald-600/30"
              : "bg-white hover:bg-slate-100/80 border-slate-200 text-slate-800 shadow-2xs"
          }`}
        >
          <div className="flex items-center space-x-2.5 min-w-0">
            <div
              className={`p-2 rounded-lg shrink-0 ${
                selectedPlate === null ? "bg-white/20 text-white" : "bg-emerald-50 text-emerald-700 border border-emerald-200/60"
              }`}
            >
              <BarChart3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-black text-xs block">📊 ภาพรวมเครื่องจักร</span>
                {selectedPlate === null && (
                  <span className="text-[9px] font-black uppercase tracking-wider bg-white/25 text-white px-1.5 py-0.2 rounded">
                    กำลังแสดง
                  </span>
                )}
              </div>
              <span
                className={`text-[10.5px] font-medium block truncate ${
                  selectedPlate === null ? "text-emerald-100" : "text-slate-500"
                }`}
              >
                สถิติรวม {totalMachinesCount} คัน • สัดส่วนน้ำมัน • ประสิทธิภาพ
              </span>
            </div>
          </div>
          {selectedPlate === null ? (
            <CheckCircle2 className="w-4 h-4 text-white shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>
      </div>

      {/* 3. Scrollable List of Machinery */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[calc(100vh-360px)] min-h-[320px] divide-y-0">
        {filteredList.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-xs font-medium space-y-1">
            <Truck className="w-8 h-8 mx-auto text-slate-300 stroke-1" />
            <p>ไม่พบเครื่องจักรตามเงื่อนไขที่ค้นหา</p>
          </div>
        ) : (
          filteredList.map((m) => {
            const isSelected = selectedPlate === m.plate;
            return (
              <button
                key={`m-list-${m.plate}`}
                type="button"
                onClick={() => onSelectMachine(m.plate)}
                className={`w-full text-left p-3 rounded-xl border transition-all duration-150 cursor-pointer flex flex-col space-y-2 group ${
                  isSelected
                    ? "bg-emerald-50/90 border-2 border-emerald-500 shadow-sm ring-1 ring-emerald-500/20 text-emerald-950"
                    : "bg-white hover:bg-slate-50/90 border-slate-200/80 text-slate-800 shadow-2xs"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center space-x-1.5">
                      <span className="font-black text-xs sm:text-sm text-slate-900 group-hover:text-emerald-700 transition block truncate">
                        {m.plate}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 font-medium block truncate">
                      {m.vehicleType} {m.brand !== "-" ? `• ${m.brand}` : ""}
                    </span>
                  </div>
                  <span
                    className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                      m.realTimeStatus === "พร้อมใช้งาน"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : m.realTimeStatus === "กำลังซ่อมบำรุง"
                        ? "bg-amber-50 text-amber-800 border border-amber-200"
                        : "bg-blue-50 text-blue-700 border border-blue-200"
                    }`}
                  >
                    {m.realTimeStatus}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                  <span className="truncate max-w-[130px] font-medium" title={m.currentProject}>
                    📍 {m.currentProject}
                  </span>
                  <span className="font-mono font-bold text-emerald-700">
                    ฿{formatNumber(m.totalFuelCost, 0)}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span>เบิก {m.refillCount} ครั้ง ({formatNumber(m.totalFuelLiters, 0)} ลิตร)</span>
                  {m.avgKmPerLiter ? (
                    <span className="font-mono font-bold text-slate-700 bg-slate-100 px-1.5 py-0.2 rounded">
                      {m.avgKmPerLiter.toFixed(2)} KM/L
                    </span>
                  ) : (
                    <span>-</span>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* 4. Footer info */}
      <div className="p-2.5 bg-slate-50 border-t border-slate-200 text-center text-[10.5px] text-slate-500 font-medium">
        แสดง {filteredList.length} รายการจากทั้งหมด {totalMachinesCount} คัน
      </div>
    </div>
  );
};
