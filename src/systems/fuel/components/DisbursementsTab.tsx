/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from "react";
import {
  Search,
  Eye,
  FileSpreadsheet,
  PlusCircle,
  ArrowUpFromLine,
  X,
  Building2,
  Warehouse,
  TrendingUp,
  Fuel,
  ChevronDown,
  Gauge,
  User,
} from "lucide-react";
import { Tank, Project, Disbursement } from "../types";
import { formatThaiDate } from "../lib/dateUtils";

interface DisbursementsTabProps {
  disbursements: Disbursement[];
  tanks: Tank[];
  projects: Project[];
  onOpenForm: () => void;
  onOpenImport: () => void;
  onViewDetails: (id: string) => void;
  filterProject: string;
}

function formatNumber(num: number, decimals = 2) {
  if (num === null || num === undefined || isNaN(num)) return "0.00";
  return Number(num).toLocaleString("th-TH", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function getValidUnit(unit?: string, tankName?: string, tanks: Tank[] = []): string {
  if (tankName && tanks && tanks.length > 0) {
    const nameClean = String(tankName).trim().toLowerCase();
    const matched = tanks.find(
      (t) =>
        String(t["ชื่อคลัง/ถังเก็บ"]).trim().toLowerCase() === nameClean ||
        String(t.IDถัง).trim().toLowerCase() === nameClean
    );
    if (matched && matched.หน่วยนับ && String(matched.หน่วยนับ).trim() !== "" && String(matched.หน่วยนับ).trim() !== "undefined") {
      return String(matched.หน่วยนับ).trim();
    }
  }
  if (unit && typeof unit === "string" && unit.trim() !== "" && unit.trim() !== "undefined" && unit.trim() !== "null") {
    return unit.trim();
  }
  return "ลิตร";
}

function formatDateTh(dateStr: string) {
  return formatThaiDate(dateStr);
}

export default function DisbursementsTab({
  disbursements,
  tanks,
  projects,
  onOpenForm,
  onOpenImport,
  onViewDetails,
  filterProject,
}: DisbursementsTabProps) {
  const [search, setSearch] = useState("");
  const [tankFilter, setTankFilter] = useState("all");
  const [projectFilter, setProjectFilter] = useState(filterProject || "all");
  const [statusFilter, setStatusFilter] = useState<"all" | "approved" | "pending" | "rejected">("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(20);

  // Keep project filter synchronized when parent passes a project
  useMemo(() => {
    if (filterProject) {
      setProjectFilter(filterProject);
    }
  }, [filterProject]);

  // Status counts for quick filter pills
  const statusCounts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    disbursements.forEach((d) => {
      if (d.สถานะ === "รอตรวจสอบ") pending++;
      else if (d.สถานะ === "อนุมัติแล้ว") approved++;
      else rejected++;
    });
    return { all: disbursements.length, pending, approved, rejected };
  }, [disbursements]);

  const filteredDisbursements = useMemo(() => {
    const list = disbursements.filter((d) => {
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        String(d["ผู้เบิก/คนขับ"] || "").toLowerCase().includes(q) ||
        String(d.ทะเบียน || "").toLowerCase().includes(q) ||
        String(d["เลขไมล์/ชั่วโมงการทำงาน"] || (d as any).เลขไมล์ || "").toLowerCase().includes(q) ||
        String(d.ผู้บันทึก || "").toLowerCase().includes(q) ||
        String(d.IDรายการ || "").toLowerCase().includes(q) ||
        String(d.โครงการ || "").toLowerCase().includes(q) ||
        String(d["ชื่อสินค้า (คลัง)"] || "").toLowerCase().includes(q);

      const matchTank = tankFilter === "all" || d["ชื่อสินค้า (คลัง)"] === tankFilter;
      const matchProject = projectFilter === "all" || d.โครงการ === projectFilter;

      let matchStatus = true;
      if (statusFilter === "pending") matchStatus = d.สถานะ === "รอตรวจสอบ";
      else if (statusFilter === "approved") matchStatus = d.สถานะ === "อนุมัติแล้ว";
      else if (statusFilter === "rejected") matchStatus = d.สถานะ === "ไม่อนุมัติ";

      return matchSearch && matchTank && matchProject && matchStatus;
    });

    // Sort by Date Descending, then ID Descending as fallback
    const parseDateStringToMs = (dateStr: any): number => {
      if (!dateStr) return 0;
      const str = String(dateStr).trim();
      const match = str.match(/^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})$/);
      if (match) {
        const day = parseInt(match[1], 10);
        const month = parseInt(match[2], 10);
        let year = parseInt(match[3], 10);
        if (year > 2400) {
          year -= 543;
        }
        return new Date(year, month - 1, day).getTime();
      }
      const parsed = new Date(str).getTime();
      return isNaN(parsed) ? 0 : parsed;
    };

    return list.sort((a, b) => {
      const timeA = parseDateStringToMs(a.วันที่);
      const timeB = parseDateStringToMs(b.วันที่);
      if (timeA !== timeB) {
        return timeB - timeA;
      }
      return String(b.IDรายการ || "").localeCompare(String(a.IDรายการ || ""), undefined, { numeric: true, sensitivity: "base" });
    });
  }, [disbursements, search, tankFilter, projectFilter, statusFilter]);

  // Capping current page safely within totalPages
  const totalPages = Math.ceil(filteredDisbursements.length / itemsPerPage) || 1;
  const activePage = Math.min(currentPage, totalPages);

  const paginatedDisbursements = useMemo(() => {
    const startIndex = (activePage - 1) * itemsPerPage;
    return filteredDisbursements.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredDisbursements, activePage, itemsPerPage]);

  const grandTotals = useMemo(() => {
    return filteredDisbursements.reduce(
      (acc, d) => {
        acc.qty += Number(d.จำนวนที่จ่าย) || 0;
        acc.val += Number(d.มูลค่ารวม) || 0;
        return acc;
      },
      { qty: 0, val: 0 }
    );
  }, [filteredDisbursements]);

  const hasActiveFilters = search !== "" || tankFilter !== "all" || projectFilter !== "all" || statusFilter !== "all";

  const clearAllFilters = () => {
    setSearch("");
    setTankFilter("all");
    setProjectFilter("all");
    setStatusFilter("all");
    setCurrentPage(1);
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* Mobile Floating Action Button (FAB) */}
      <button
        onClick={onOpenForm}
        className="fixed bottom-20 right-4 sm:right-6 z-40 md:hidden bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-xl shadow-amber-500/30 flex items-center space-x-2 px-4 py-3 rounded-full font-bold text-xs active:scale-95 transition-transform cursor-pointer border border-amber-300"
      >
        <PlusCircle className="w-5 h-5 text-slate-950" />
        <span>บันทึกจ่าย</span>
      </button>

      {/* 1. Header Bar: สะอาด โปร่ง ชัดเจน (Clean Header) */}
      <div className="bg-white px-5 py-4 sm:py-5 rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
              <ArrowUpFromLine className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                เบิกจ่ายน้ำมันจากถัง
              </h2>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                ตัดสต็อกถังน้ำมันและบันทึกต้นทุนเครื่องจักรรายคัน (คุมสต็อกภายใน — ยังไม่สร้างใบขอตั้งเบิก)
              </p>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
          <button
            onClick={onOpenImport}
            className="hidden sm:inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition cursor-pointer"
            title="นำเข้าไฟล์ CSV"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>นำเข้า CSV</span>
          </button>
          <button
            onClick={onOpenForm}
            className="w-full sm:w-auto inline-flex items-center justify-center space-x-2 bg-amber-500 hover:bg-amber-600 active:scale-[0.98] text-slate-950 px-4 py-2 rounded-xl text-xs font-bold shadow-sm transition cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 text-slate-950" />
            <span>+ บันทึกเบิกจ่ายน้ำมัน</span>
          </button>
        </div>
      </div>

      {/* 2. สรุปสถิติ 3 การ์ดแบบโมเดิร์น สบายตา (Modern Light KPI Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* รายการเบิกจ่ายทั้งหมด */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">รายการเบิกจ่ายทั้งหมด</span>
            <div className="flex items-baseline space-x-1.5 mt-0.5">
              <span className="text-xl font-bold font-mono text-slate-900">
                {filteredDisbursements.length.toLocaleString()}
              </span>
              <span className="text-xs text-slate-400 font-medium">รายการ</span>
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600">
            <Fuel className="w-5 h-5" />
          </div>
        </div>

        {/* ปริมาณลิตรที่จ่ายรวม */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">ปริมาณน้ำมันจ่ายรวม</span>
            <div className="flex items-baseline space-x-1.5 mt-0.5">
              <span className="text-xl font-bold font-mono text-amber-600">
                {formatNumber(grandTotals.qty, 2)}
              </span>
              <span className="text-xs text-amber-500 font-medium">ลิตร</span>
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
            <Warehouse className="w-5 h-5" />
          </div>
        </div>

        {/* มูลค่าเบิกรวม */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">มูลค่าเบิกจ่ายรวม</span>
            <div className="flex items-baseline space-x-1.5 mt-0.5">
              <span className="text-xl font-bold font-mono text-emerald-600">
                ฿{formatNumber(grandTotals.val, 2)}
              </span>
              <span className="text-xs text-emerald-500 font-medium">บาท</span>
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 3. แถบตัวกรอง & ค้นหาอัจฉริยะ (Smart Clean Filter Bar) */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
        {/* Status Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => { setStatusFilter("all"); setCurrentPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                statusFilter === "all"
                  ? "bg-slate-900 text-white shadow-2xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              ทั้งหมด ({statusCounts.all})
            </button>
            <button
              onClick={() => { setStatusFilter("approved"); setCurrentPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center space-x-1 ${
                statusFilter === "approved"
                  ? "bg-emerald-600 text-white shadow-2xs"
                  : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/60"
              }`}
            >
              <span>อนุมัติแล้ว</span>
              <span className="text-[10px] font-mono px-1 rounded bg-black/10">
                {statusCounts.approved}
              </span>
            </button>
            <button
              onClick={() => { setStatusFilter("pending"); setCurrentPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center space-x-1 ${
                statusFilter === "pending"
                  ? "bg-amber-600 text-white shadow-2xs"
                  : "bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200/60"
              }`}
            >
              <span>รอตรวจสอบ</span>
              <span className="text-[10px] font-mono px-1 rounded bg-black/10">
                {statusCounts.pending}
              </span>
            </button>
            {statusCounts.rejected > 0 && (
              <button
                onClick={() => { setStatusFilter("rejected"); setCurrentPage(1); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center space-x-1 ${
                  statusFilter === "rejected"
                    ? "bg-rose-600 text-white shadow-2xs"
                    : "bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200/60"
                }`}
              >
                <span>ปฏิเสธ</span>
                <span className="text-[10px] font-mono px-1 rounded bg-black/10">
                  {statusCounts.rejected}
                </span>
              </button>
            )}
          </div>

          {hasActiveFilters && (
            <button
              onClick={clearAllFilters}
              className="inline-flex items-center space-x-1 text-xs text-rose-600 hover:text-rose-700 font-semibold px-2 py-1 rounded-lg hover:bg-rose-50 transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>ล้างตัวกรองทั้งหมด</span>
            </button>
          )}
        </div>

        {/* Search & Dropdown Filters Grid */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          {/* Main Search Input */}
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              placeholder="ค้นหา ทะเบียนรถ, พนักงานขับรถ, โครงการ หรือ ID..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full bg-slate-50 border border-slate-200 text-slate-800 rounded-xl pl-10 pr-8 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white transition"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Destination Tank Filter */}
          <div className="md:col-span-3 relative">
            <select
              value={tankFilter}
              onChange={(e) => {
                setTankFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full appearance-none bg-slate-50 border border-slate-200 text-slate-700 rounded-xl px-3 py-2 pr-8 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white transition"
            >
              <option value="all">คลังสิทธิ์ตัดจ่ายทั้งหมด</option>
              {tanks.map((t, idx) => (
                <option key={`dt-tank-${idx}-${t.IDถัง || 'no-id'}`} value={t["ชื่อคลัง/ถังเก็บ"]}>
                  {t["ชื่อคลัง/ถังเก็บ"]}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-3 pointer-events-none" />
          </div>

          {/* Project Filter */}
          <div className="md:col-span-3 relative">
            <select
              value={projectFilter}
              onChange={(e) => {
                setProjectFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full appearance-none bg-slate-50 border border-slate-200 text-slate-700 rounded-xl px-3 py-2 pr-8 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white transition"
            >
              <option value="all">โครงการก่อสร้างทั้งหมด</option>
              {projects.map((p, idx) => (
                <option key={`dt-proj-${idx}-${p["ชื่อโครงการ/ไซต์งาน"] || 'no-proj'}`} value={p["ชื่อโครงการ/ไซต์งาน"]}>
                  {p["ชื่อโครงการ/ไซต์งาน"]}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-3 pointer-events-none" />
          </div>
        </div>
      </div>

      {/* 4. ตารางข้อมูลที่สะอาดและอ่านง่าย (Scannable Clean Table) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        {/* Mobile View: Cards */}
        <div className="block md:hidden divide-y divide-slate-100">
          {paginatedDisbursements.length > 0 ? (
            paginatedDisbursements.map((d, idx) => {
              const isApproved = d.สถานะ === "อนุมัติแล้ว";
              const isPending = d.สถานะ === "รอตรวจสอบ";
              const odo = d["เลขไมล์/ชั่วโมงการทำงาน"] || (d as any).เลขไมล์;

              return (
                <div key={`disb-mcard-${idx}-${d.IDรายการ || 'no-id'}`} className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <span className="font-mono font-bold text-xs text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                        🚗 {d.ทะเบียน || "ไม่ระบุทะเบียน"}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        {d.IDรายการ}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                        isApproved
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : isPending
                          ? "bg-amber-50 text-amber-700 border-amber-200"
                          : "bg-rose-50 text-rose-700 border-rose-200"
                      }`}
                    >
                      {isApproved ? "อนุมัติแล้ว" : isPending ? "รอตรวจ" : "ไม่อนุมัติ"}
                    </span>
                  </div>

                  <div className="flex justify-between items-baseline text-xs">
                    <div>
                      <span className="text-slate-400 text-[10px] block">วันที่เบิก</span>
                      <span className="font-medium text-slate-800">{formatDateTh(d.วันที่)}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-400 text-[10px] block">คนขับ/ผู้เบิก</span>
                      <span className="font-semibold text-slate-800">{d["ผู้เบิก/คนขับ"] || "-"}</span>
                    </div>
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-150 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-slate-400 block">{d["ชื่อสินค้า (คลัง)"]}</span>
                      <span className="text-xs font-bold font-mono text-amber-700">
                        {formatNumber(d.จำนวนที่จ่าย, 2)} {getValidUnit(d.หน่วยนับ, d["ชื่อสินค้า (คลัง)"], tanks)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-slate-400 block">มูลค่ารวม</span>
                      <span className="text-xs font-bold font-mono text-slate-900">
                        ฿{formatNumber(d.มูลค่ารวม, 2)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center space-x-2 text-[11px] text-slate-500">
                      <span>🏗️ {d.โครงการ || "ทั่วไป"}</span>
                      {odo && (
                        <span className="text-[10px] text-slate-400 font-mono">
                          ({odo})
                        </span>
                      )}
                    </div>
                    <button
                      onClick={() => onViewDetails(d.IDรายการ)}
                      className="text-xs font-bold text-amber-800 hover:text-amber-950 bg-amber-50 hover:bg-amber-100 px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center space-x-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>ดูรายละเอียด</span>
                    </button>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="py-12 text-center text-slate-400 text-xs">
              ไม่พบรายการเบิกจ่ายน้ำมันตามตัวกรอง
            </div>
          )}
        </div>

        {/* Desktop View: Clean Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 text-slate-600 font-bold border-b border-slate-200">
                <th className="py-3 px-4 w-12 text-center text-slate-400">#</th>
                <th className="py-3 px-4 whitespace-nowrap">วันที่เบิก / ID</th>
                <th className="py-3 px-4 whitespace-nowrap">ทะเบียนเครื่องจักร</th>
                <th className="py-3 px-4">พนักงานขับรถ / ผู้เบิก</th>
                <th className="py-3 px-4">คลังตัดจ่าย</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">ปริมาณที่จ่าย</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">มูลค่ารวม</th>
                <th className="py-3 px-4">โครงการปลายทาง</th>
                <th className="py-3 px-4 text-center">สถานะ</th>
                <th className="py-3 px-4 text-center w-24">การจัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {paginatedDisbursements.length > 0 ? (
                paginatedDisbursements.map((d, idx) => {
                  const rowNumber = (activePage - 1) * itemsPerPage + idx + 1;
                  const isApproved = d.สถานะ === "อนุมัติแล้ว";
                  const isPending = d.สถานะ === "รอตรวจสอบ";
                  const odo = d["เลขไมล์/ชั่วโมงการทำงาน"] || (d as any).เลขไมล์;

                  return (
                    <tr
                      key={`disb-tr-${idx}-${d.IDรายการ || 'no-id'}`}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3 px-4 text-center font-mono text-slate-400">
                        {rowNumber}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-medium text-slate-800 block">
                          {formatDateTh(d.วันที่)}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">
                          {d.IDรายการ}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {d.ทะเบียน ? (
                          <div className="inline-flex items-center space-x-1.5 bg-slate-100 text-slate-800 px-2 py-0.5 rounded font-mono font-bold text-xs border border-slate-200">
                            <span>🚗</span>
                            <span>{d.ทะเบียน}</span>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic text-xs">- ไม่ระบุ -</span>
                        )}
                        {odo && (
                          <div className="text-[10px] text-slate-500 font-mono mt-0.5 flex items-center space-x-1">
                            <Gauge className="w-3 h-3 text-slate-400" />
                            <span>{odo}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center space-x-1.5 font-medium text-slate-800">
                          <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[140px]" title={d["ผู้เบิก/คนขับ"]}>
                            {d["ผู้เบิก/คนขับ"] || "-"}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        <div className="flex items-center space-x-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                          <span>{d["ชื่อสินค้า (คลัง)"]}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-amber-700 whitespace-nowrap">
                        {formatNumber(d.จำนวนที่จ่าย, 2)}{" "}
                        <span className="text-[10px] text-slate-400 font-sans font-normal">
                          {getValidUnit(d.หน่วยนับ, d["ชื่อสินค้า (คลัง)"], tanks)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        ฿{formatNumber(d.มูลค่ารวม, 2)}
                      </td>
                      <td className="py-3 px-4 text-slate-500 max-w-[140px] truncate font-medium" title={d.โครงการ}>
                        {d.โครงการ || "-"}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                            isApproved
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : isPending
                              ? "bg-amber-50 text-amber-700 border-amber-200"
                              : "bg-rose-50 text-rose-700 border-rose-200"
                          }`}
                        >
                          {isApproved ? "อนุมัติแล้ว" : isPending ? "รอตรวจสอบ" : "ไม่อนุมัติ"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => onViewDetails(d.IDรายการ)}
                            className="inline-flex items-center space-x-1 text-slate-600 hover:text-amber-800 hover:bg-amber-50 px-2.5 py-1 rounded-lg transition font-medium cursor-pointer"
                            title="ดูเอกสารฉบับเต็ม"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>เปิดดู</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400 font-medium">
                    ไม่พบรายการเบิกจ่ายน้ำมันตามเงื่อนไขที่ค้นหา
                  </td>
                </tr>
              )}
            </tbody>
            {/* Clean Accounting Subtotal Footer */}
            {paginatedDisbursements.length > 0 && (
              <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold text-xs text-slate-700">
                <tr>
                  <td colSpan={5} className="py-3 px-4 text-right font-bold text-slate-600">
                    ยอดรวมเบิกจ่ายทั้งหมด ({filteredDisbursements.length.toLocaleString()} รายการ):
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-amber-700">
                    {formatNumber(grandTotals.qty, 2)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                    ฿{formatNumber(grandTotals.val, 2)}
                  </td>
                  <td colSpan={3} className="py-3 px-4"></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* 5. Pagination Controls: เรียบง่าย ได้มาตรฐาน */}
        {filteredDisbursements.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 bg-white">
            <div className="flex items-center space-x-2 text-slate-500 text-xs">
              <span>แสดง</span>
              <select
                value={itemsPerPage}
                onChange={(e) => {
                  setItemsPerPage(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="bg-slate-50 border border-slate-200 text-slate-700 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-amber-500 font-medium cursor-pointer"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
              <span>รายการ จากทั้งหมด {filteredDisbursements.length.toLocaleString()} รายการ</span>
            </div>

            <div className="flex items-center space-x-1.5">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={activePage === 1}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 disabled:hover:bg-transparent font-medium transition text-xs cursor-pointer"
              >
                ก่อนหน้า
              </button>

              <span className="text-xs text-slate-600 px-2 font-mono">
                หน้า {activePage} / {totalPages}
              </span>

              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={activePage === totalPages}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 disabled:hover:bg-transparent font-medium transition text-xs cursor-pointer"
              >
                ถัดไป
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
