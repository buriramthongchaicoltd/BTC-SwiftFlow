/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from "react";
import { motion } from "motion/react";
import {
  Truck,
  MapPin,
  Car,
  Search,
  Plus,
  ArrowRight,
  CheckCircle2,
  Clock,
  Printer,
  QrCode,
  Wrench,
  ShieldCheck,
  Send,
  Building,
  RefreshCw,
  X,
  FileText,
  Layers,
  ChevronDown,
} from "lucide-react";
import { RelocationRequest, RelocationStatus, Vehicle, Driver, Project } from "../types";
import RelocationModal from "./RelocationModal";
import RelocationSlipModal from "./RelocationSlipModal";
import QrScannerModal from "./QrScannerModal";

interface AssetRelocationTabProps {
  relocations: RelocationRequest[];
  vehicles: Vehicle[];
  drivers: Driver[];
  projects: Project[];
  currentUser: string;
  onAddRelocation: (relocation: RelocationRequest) => void;
  onUpdateRelocation: (id: string, updated: Partial<RelocationRequest>) => void;
  onDeleteRelocation: (id: string) => void;
  onRequestRepairForVehicle?: (plate: string) => void;
  onTriggerToast?: (title: string, message: string, type?: "success" | "error" | "info") => void;
}

export default function AssetRelocationTab({
  relocations = [],
  vehicles = [],
  drivers = [],
  projects = [],
  currentUser,
  onAddRelocation,
  onUpdateRelocation,
  onDeleteRelocation,
  onRequestRepairForVehicle,
  onTriggerToast,
}: AssetRelocationTabProps) {
  const [activeSubTab, setActiveSubTab] = useState<"requests" | "fleet_sites" | "timeline">("requests");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedProjectFilter, setSelectedProjectFilter] = useState("ALL");
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<"ALL" | RelocationStatus>("ALL");

  // Modal controls
  const [showRelocationModal, setShowRelocationModal] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "dispatch" | "receive" | "view">("create");
  const [selectedRelocation, setSelectedRelocation] = useState<RelocationRequest | null>(null);
  const [initialPlateForModal, setInitialPlateForModal] = useState<string>("");

  const [showSlipModal, setShowSlipModal] = useState(false);
  const [slipRelocation, setSlipRelocation] = useState<RelocationRequest | null>(null);
  const [showQrScanner, setShowQrScanner] = useState(false);

  // Statistics KPIs
  const stats = useMemo(() => {
    const total = relocations.length;
    const pendingDispatch = relocations.filter((r) => r.status === "รอส่งมอบ").length;
    const inTransit = relocations.filter((r) => r.status === "อยู่ระหว่างเคลื่อนย้าย").length;
    const completed = relocations.filter((r) => r.status === "ยืนยันรับมอบแล้ว").length;
    const totalVehicles = vehicles.length;
    const readyVehicles = vehicles.filter(
      (v) => v.status !== "กำลังซ่อมแซม" && v.status !== "อยู่ระหว่างย้ายไซต์"
    ).length;

    return {
      total,
      pendingDispatch,
      inTransit,
      completed,
      totalVehicles,
      readyVehicles,
    };
  }, [relocations, vehicles]);

  // Filtered Relocations
  const filteredRelocations = useMemo(() => {
    return relocations.filter((r) => {
      const q = searchTerm.trim().toLowerCase();
      const matchSearch =
        !q ||
        r.vehiclePlate.toLowerCase().includes(q) ||
        r.fromProject.toLowerCase().includes(q) ||
        r.toProject.toLowerCase().includes(q) ||
        (r.relocationNo && r.relocationNo.toLowerCase().includes(q)) ||
        (r.fromDriver && r.fromDriver.toLowerCase().includes(q)) ||
        (r.toDriver && r.toDriver.toLowerCase().includes(q));

      const matchStatus = selectedStatusFilter === "ALL" || r.status === selectedStatusFilter;
      const matchProject =
        selectedProjectFilter === "ALL" ||
        r.fromProject.includes(selectedProjectFilter) ||
        r.toProject.includes(selectedProjectFilter);

      return matchSearch && matchStatus && matchProject;
    });
  }, [relocations, searchTerm, selectedStatusFilter, selectedProjectFilter]);

  // Group vehicles by project
  const fleetByProject = useMemo(() => {
    const map = new Map<string, Vehicle[]>();
    vehicles.forEach((v) => {
      const proj = v.currentProject || "คลังกลาง & ศูนย์ซ่อม (HQ)";
      if (!map.has(proj)) {
        map.set(proj, []);
      }
      map.get(proj)!.push(v);
    });
    return Array.from(map.entries());
  }, [vehicles]);

  // Handlers
  const handleOpenCreate = (plate?: string) => {
    setSelectedRelocation(null);
    setInitialPlateForModal(plate || "");
    setModalMode("create");
    setShowRelocationModal(true);
  };

  const handleOpenEdit = (reloc: RelocationRequest, mode: "dispatch" | "receive" | "view") => {
    setSelectedRelocation(reloc);
    setModalMode(mode);
    setShowRelocationModal(true);
  };

  const handleOpenSlip = (reloc: RelocationRequest) => {
    setSlipRelocation(reloc);
    setShowSlipModal(true);
  };

  const handleQrScanSuccess = (decoded: string) => {
    setShowQrScanner(false);
    setSearchTerm(decoded);
  };

  const hasActiveFilters = searchTerm !== "" || selectedProjectFilter !== "ALL" || selectedStatusFilter !== "ALL";

  const clearAllFilters = () => {
    setSearchTerm("");
    setSelectedProjectFilter("ALL");
    setSelectedStatusFilter("ALL");
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* 1. Clean Header Bar */}
      <div className="bg-white px-5 py-4 sm:py-5 rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-700 shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
              แจ้งย้ายสถานที่ใช้งานเครื่องจักร
            </h2>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              บันทึกโยกย้ายไซต์งาน สับเปลี่ยนผู้รับผิดชอบรถ และติดตามตำแหน่งประจำการ
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
          <button
            type="button"
            onClick={() => setShowQrScanner(true)}
            className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition cursor-pointer"
            title="สแกน QR ตรวจสอบรถ"
          >
            <QrCode className="w-4 h-4 text-slate-600" />
            <span className="hidden sm:inline">สแกน QR</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenCreate()}
            className="w-full sm:w-auto inline-flex items-center justify-center space-x-2 bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white px-4 py-2 rounded-xl text-xs font-bold shadow-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ บันทึกแจ้งย้ายรถใหม่</span>
          </button>
        </div>
      </div>

      {/* 2. สรุปสถิติ 4 การ์ดแบบโมเดิร์น สบายตา (Modern Light KPI Cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* เครื่องจักรทั้งหมด */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">ยานพาหนะในระบบ</span>
            <div className="flex items-baseline space-x-1.5 mt-0.5">
              <span className="text-xl font-bold font-mono text-slate-900">{stats.totalVehicles}</span>
              <span className="text-xs text-slate-400 font-medium">คัน</span>
            </div>
            <span className="text-[10px] text-emerald-600 font-medium">
              พร้อมใช้ {stats.readyVehicles} คัน
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600">
            <Car className="w-5 h-5" />
          </div>
        </div>

        {/* รอส่งมอบ */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">รอส่งมอบต้นทาง</span>
            <div className="flex items-baseline space-x-1.5 mt-0.5">
              <span className="text-xl font-bold font-mono text-amber-600">{stats.pendingDispatch}</span>
              <span className="text-xs text-amber-500 font-medium">รายการ</span>
            </div>
            <span className="text-[10px] text-amber-600 font-medium">รอต้นทางลงนาม</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        {/* อยู่ระหว่างเดินทาง */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">อยู่ระหว่างเดินทาง</span>
            <div className="flex items-baseline space-x-1.5 mt-0.5">
              <span className="text-xl font-bold font-mono text-blue-600">{stats.inTransit}</span>
              <span className="text-xs text-blue-500 font-medium">คัน/เที่ยว</span>
            </div>
            <span className="text-[10px] text-blue-600 font-medium">รอปลายทางรับมอบ</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
            <Truck className="w-5 h-5" />
          </div>
        </div>

        {/* รับมอบสำเร็จ */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">รับมอบสำเร็จแล้ว</span>
            <div className="flex items-baseline space-x-1.5 mt-0.5">
              <span className="text-xl font-bold font-mono text-emerald-600">{stats.completed}</span>
              <span className="text-xs text-emerald-500 font-medium">รายการ</span>
            </div>
            <span className="text-[10px] text-emerald-600 font-medium">อัปเดตตำแหน่งแล้ว</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 3. Sub-Navigation Tabs & Search/Filters Combined Box */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
        {/* Sub-tabs header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveSubTab("requests")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center space-x-1.5 ${
                activeSubTab === "requests"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileText className="w-3.5 h-3.5 text-blue-600" />
              <span>ใบแจ้งย้าย ({filteredRelocations.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab("fleet_sites")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center space-x-1.5 ${
                activeSubTab === "fleet_sites"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Building className="w-3.5 h-3.5 text-emerald-600" />
              <span>ประจำการตามไซต์ ({fleetByProject.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab("timeline")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center space-x-1.5 ${
                activeSubTab === "timeline"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              <span>ไทม์ไลน์</span>
            </button>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex items-center space-x-1 text-xs text-rose-600 hover:text-rose-700 font-semibold px-2 py-1 rounded-lg hover:bg-rose-50 transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>ล้างตัวกรอง</span>
            </button>
          )}
        </div>

        {/* Search & Filter Bar */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          {/* Main Search Input */}
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ค้นหาทะเบียน, ไซต์งาน, ผู้รับมอบ หรือเลขที่ใบแจ้งย้าย..."
              className="w-full bg-slate-50 border border-slate-200 text-slate-800 rounded-xl pl-10 pr-8 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm("")}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Project Filter */}
          <div className="md:col-span-3 relative">
            <select
              value={selectedProjectFilter}
              onChange={(e) => setSelectedProjectFilter(e.target.value)}
              className="w-full appearance-none bg-slate-50 border border-slate-200 text-slate-700 rounded-xl px-3 py-2 pr-8 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition cursor-pointer"
            >
              <option value="ALL">ทุกไซต์งาน / ทุกแผนก</option>
              {projects.map((p, i) => (
                <option key={i} value={p["ชื่อโครงการ/ไซต์งาน"]}>
                  {p["ชื่อโครงการ/ไซต์งาน"]}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-3 pointer-events-none" />
          </div>

          {/* Status Filter (Active in requests tab) */}
          <div className="md:col-span-3 relative">
            <select
              value={selectedStatusFilter}
              onChange={(e) => setSelectedStatusFilter(e.target.value as any)}
              disabled={activeSubTab !== "requests"}
              className="w-full appearance-none bg-slate-50 border border-slate-200 text-slate-700 rounded-xl px-3 py-2 pr-8 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition cursor-pointer disabled:opacity-50"
            >
              <option value="ALL">ทุกสถานะการย้าย</option>
              <option value="รอส่งมอบ">⏳ รอส่งมอบ</option>
              <option value="อยู่ระหว่างเคลื่อนย้าย">🛣️ อยู่ระหว่างเคลื่อนย้าย</option>
              <option value="ยืนยันรับมอบแล้ว">✅ ยืนยันรับมอบแล้ว</option>
              <option value="ยกเลิก">❌ ยกเลิก</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-3 pointer-events-none" />
          </div>
        </div>
      </div>

      {/* 4. Tab Content Panels */}

      {/* SUB-TAB 1: Compact Clean Relocation Cards */}
      {activeSubTab === "requests" && (
        <div className="space-y-3">
          {filteredRelocations.length === 0 ? (
            <div className="bg-white rounded-2xl p-10 border border-slate-200 text-center space-y-3 shadow-2xs">
              <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center mx-auto">
                <Truck className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-slate-800">ไม่พบรายการแจ้งย้ายสินทรัพย์</h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                สามารถคลิกปุ่ม &quot;+ บันทึกแจ้งย้ายรถใหม่&quot; เพื่อสร้างใบแจ้งย้ายเครื่องจักร
              </p>
            </div>
          ) : (
            filteredRelocations.map((reloc) => {
              const isPending = reloc.status === "รอส่งมอบ";
              const isInTransit = reloc.status === "อยู่ระหว่างเคลื่อนย้าย";
              const isConfirmed = reloc.status === "ยืนยันรับมอบแล้ว";

              return (
                <div
                  key={reloc.id}
                  className="bg-white rounded-2xl border border-slate-200 hover:border-blue-300 shadow-2xs transition-all overflow-hidden p-4 space-y-3"
                >
                  {/* Top line: Plate + Status + Main Action */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100">
                    <div className="flex items-center space-x-3">
                      <span className="font-mono font-bold text-sm text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200">
                        🚗 {reloc.vehiclePlate}
                      </span>
                      <span className="text-xs text-slate-500 font-medium">
                        {reloc.vehicleBrand} {reloc.vehicleType}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                          isConfirmed
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : isInTransit
                            ? "bg-blue-50 text-blue-700 border-blue-200"
                            : isPending
                            ? "bg-amber-50 text-amber-700 border-amber-200"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                        }`}
                      >
                        {reloc.status}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={() => handleOpenSlip(reloc)}
                        className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                        title="พิมพ์ใบส่งมอบ"
                      >
                        <Printer className="w-4 h-4" />
                      </button>

                      {isPending && (
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(reloc, "dispatch")}
                          className="px-3 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-xs shadow-2xs flex items-center space-x-1 transition cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>ลงนามส่งมอบ</span>
                        </button>
                      )}

                      {isInTransit && (
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(reloc, "receive")}
                          className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs shadow-2xs flex items-center space-x-1 transition cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>ยืนยันรับมอบ</span>
                        </button>
                      )}

                      {onRequestRepairForVehicle && (
                        <button
                          type="button"
                          onClick={() => onRequestRepairForVehicle(reloc.vehiclePlate)}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                          title="แจ้งซ่อมรถคันนี้"
                        >
                          <Wrench className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleOpenEdit(reloc, "view")}
                        className="px-2.5 py-1 bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 font-medium rounded-lg text-xs transition cursor-pointer"
                      >
                        รายละเอียด
                      </button>
                    </div>
                  </div>

                  {/* Route Visualizer: เรียบง่ายบรรทัดเดียว (Single-Row Route) */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs bg-slate-50/70 p-3 rounded-xl border border-slate-150">
                    {/* Origin */}
                    <div className="flex items-center space-x-2">
                      <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0"></span>
                      <div>
                        <span className="text-[10px] text-slate-400 block leading-tight">ต้นทาง</span>
                        <span className="font-semibold text-slate-800">{reloc.fromProject}</span>
                      </div>
                    </div>

                    {/* Arrow / Method */}
                    <div className="hidden sm:flex items-center space-x-1 text-slate-400">
                      <span className="h-px w-10 bg-slate-200"></span>
                      <span className="text-[10px] font-mono text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200">
                        {reloc.transportMethod || "ขนย้าย"}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    </div>

                    {/* Destination */}
                    <div className="flex items-center space-x-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                      <div>
                        <span className="text-[10px] text-slate-400 block leading-tight">ปลายทาง</span>
                        <span className="font-semibold text-emerald-900">{reloc.toProject}</span>
                      </div>
                    </div>

                    {/* Meta info */}
                    <div className="sm:text-right text-[11px] text-slate-500 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200">
                      <div>วันที่แจ้ง: <span className="font-medium text-slate-700">{reloc.requestDate}</span></div>
                      {reloc.odometerAtMove > 0 && (
                        <div>ไมล์: <span className="font-mono text-slate-700">{Number(reloc.odometerAtMove).toLocaleString()} กม.</span></div>
                      )}
                    </div>
                  </div>

                  {/* Optional Reason Note */}
                  {reloc.reason && (
                    <div className="text-xs text-slate-500 flex items-center space-x-1.5 px-1">
                      <span className="text-slate-400">เหตุผล:</span>
                      <span className="text-slate-700">{reloc.reason}</span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SUB-TAB 2: Fleet by Sites (Clean Card Accordion) */}
      {activeSubTab === "fleet_sites" && (
        <div className="space-y-4">
          {fleetByProject.map(([projectName, vehicleList]) => (
            <div
              key={projectName}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden"
            >
              {/* Site Header */}
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center space-x-2.5">
                  <Building className="w-4 h-4 text-slate-500" />
                  <h3 className="text-sm font-bold text-slate-900">{projectName}</h3>
                  <span className="text-xs font-mono text-slate-500 bg-white px-2 py-0.5 rounded-md border border-slate-200">
                    {vehicleList.length} คัน
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => handleOpenCreate()}
                  className="px-2.5 py-1 text-xs font-bold text-blue-700 hover:bg-blue-50 rounded-lg transition cursor-pointer"
                >
                  + แจ้งย้ายรถจากไซต์นี้
                </button>
              </div>

              {/* Vehicles Grid */}
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {vehicleList.map((v) => {
                  const isUnderRepair = v.status === "กำลังซ่อมแซม";
                  const isInTransit = v.status === "อยู่ระหว่างย้ายไซต์";

                  return (
                    <div
                      key={v["ทะเบียน/รหัสเครื่องจักร"]}
                      className="bg-slate-50/70 border border-slate-200 rounded-xl p-3 space-y-2 hover:bg-white hover:border-blue-300 transition"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-xs text-slate-900">
                          {v["ทะเบียน/รหัสเครื่องจักร"]}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                            isUnderRepair
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : isInTransit
                              ? "bg-blue-50 text-blue-700 border-blue-200"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200"
                          }`}
                        >
                          {v.status || "พร้อมใช้"}
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-500 space-y-0.5">
                        <div className="truncate font-medium text-slate-700">{v.ยี่ห้อ || ""} {v.ประเภทรถ || ""}</div>
                        <div>คนขับ: {v.currentDriver || "-"}</div>
                        <div>ไมล์: {Number(v.currentOdometer || 0).toLocaleString()} กม.</div>
                      </div>

                      <div className="flex items-center gap-1.5 pt-1 border-t border-slate-200">
                        <button
                          type="button"
                          onClick={() => handleOpenCreate(v["ทะเบียน/รหัสเครื่องจักร"])}
                          className="flex-1 py-1 bg-white hover:bg-blue-50 text-blue-700 border border-slate-200 text-[11px] font-semibold rounded-lg transition cursor-pointer"
                        >
                          แจ้งย้าย
                        </button>
                        {onRequestRepairForVehicle && (
                          <button
                            type="button"
                            onClick={() => onRequestRepairForVehicle(v["ทะเบียน/รหัสเครื่องจักร"])}
                            className="p-1 bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 rounded-lg transition cursor-pointer"
                            title="แจ้งซ่อม"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SUB-TAB 3: Movement Timeline */}
      {activeSubTab === "timeline" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-2xs space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">ไทม์ไลน์ประวัติการโยกย้ายสินทรัพย์</h3>
            <p className="text-xs text-slate-500">ลำดับเหตุการณ์การเคลื่อนย้ายสถานที่ใช้งานและคนขับ</p>
          </div>

          <div className="relative border-l-2 border-slate-200 ml-3 pl-5 space-y-4">
            {relocations
              .slice()
              .sort((a, b) => new Date(b.requestDate).getTime() - new Date(a.requestDate).getTime())
              .map((reloc, idx) => (
                <div key={reloc.id || idx} className="relative">
                  <div
                    className={`absolute -left-[27px] top-1.5 w-3.5 h-3.5 rounded-full border-2 border-white shadow-2xs ${
                      reloc.status === "ยืนยันรับมอบแล้ว"
                        ? "bg-emerald-600"
                        : reloc.status === "อยู่ระหว่างเคลื่อนย้าย"
                        ? "bg-blue-600"
                        : "bg-amber-500"
                    }`}
                  />
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-slate-900">{reloc.vehiclePlate}</span>
                      <span className="text-[10px] text-slate-400">
                        {reloc.receivedDate || reloc.dispatchDate || reloc.requestDate}
                      </span>
                    </div>
                    <div className="flex items-center space-x-1.5 text-slate-700">
                      <span className="font-medium text-rose-700">{reloc.fromProject}</span>
                      <ArrowRight className="w-3 h-3 text-slate-400" />
                      <span className="font-medium text-emerald-700">{reloc.toProject}</span>
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Relocation Modal */}
      {showRelocationModal && (
        <RelocationModal
          show={true}
          onClose={() => setShowRelocationModal(false)}
          onSubmit={(reloc) => {
            onAddRelocation(reloc);
            setShowRelocationModal(false);
          }}
          onUpdateStatus={(id, updated) => {
            onUpdateRelocation(id, updated);
            setShowRelocationModal(false);
          }}
          relocationToEdit={selectedRelocation}
          mode={modalMode}
          vehicles={vehicles}
          drivers={drivers}
          projects={projects}
          currentUser={currentUser}
          initialVehiclePlate={initialPlateForModal}
        />
      )}

      {/* Slip Print Modal */}
      {showSlipModal && (
        <RelocationSlipModal
          show={true}
          onClose={() => setShowSlipModal(false)}
          relocation={slipRelocation}
        />
      )}

      {/* QR Scanner */}
      {showQrScanner && (
        <QrScannerModal
          show={true}
          onClose={() => setShowQrScanner(false)}
          onScanSuccess={handleQrScanSuccess}
        />
      )}
    </div>
  );
}
