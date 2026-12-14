import React, { useState, useMemo } from "react";
import {
  Truck,
  Fuel,
  Wrench,
  Calendar,
  Search,
  Plus,
  X,
  Building2,
  Gauge,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  Package,
  Layers,
  ArrowLeft,
  ExternalLink,
  Download,
  Filter,
} from "lucide-react";
import { TabType } from "../types";

interface ProjectFleetCostViewProps {
  selectedProject: string;
  projectDetailData: any;
  onClose: () => void;
  onOpenNewDisbursement?: (projectName: string, vehiclePlate?: string) => void;
  onOpenRepairModal?: (vehiclePlate?: string, projectName?: string) => void;
  onOpenRelocationModal?: () => void;
  onNavigateToTab?: (tab: TabType) => void;
  isInline?: boolean;
  allProjects?: string[];
  onSelectProject?: (projectName: string) => void;
  onPrevProject?: () => void;
  onNextProject?: () => void;
  projectIndex?: number;
}

export const ProjectFleetCostView: React.FC<ProjectFleetCostViewProps> = ({
  projectDetailData,
  onClose,
  onOpenNewDisbursement,
  onOpenRepairModal,
  onOpenRelocationModal,
  onNavigateToTab,
  isInline = false,
  allProjects = [],
  onSelectProject,
  onPrevProject,
  onNextProject,
  projectIndex,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<"vehicles" | "fuel" | "maintenance" | "materials">("vehicles");
  
  // Search & Filters
  const [vehicleSearch, setVehicleSearch] = useState("");
  const [vehicleStatusFilter, setVehicleStatusFilter] = useState<"all" | "ready" | "repair" | "relocate">("all");
  const [fuelSearch, setFuelSearch] = useState("");
  const [maintenanceSearch, setMaintenanceSearch] = useState("");
  const [maintenanceStatusFilter, setMaintenanceStatusFilter] = useState<"all" | "pending" | "in_progress" | "completed">("all");
  const [materialSearch, setMaterialSearch] = useState("");

  const data = projectDetailData;

  // Filtered vehicles
  const filteredVehicles = useMemo(() => {
    if (!data?.fleetList) return [];
    return data.fleetList.filter((v: any) => {
      const matchText =
        (v.plate || "").toLowerCase().includes(vehicleSearch.toLowerCase()) ||
        (v.ประเภทรถ || "").toLowerCase().includes(vehicleSearch.toLowerCase()) ||
        (v.currentDriver || "").toLowerCase().includes(vehicleSearch.toLowerCase());
      
      if (!matchText) return false;
      if (vehicleStatusFilter === "ready") return v.realTimeStatus === "พร้อมใช้งาน";
      if (vehicleStatusFilter === "repair") return v.realTimeStatus === "กำลังซ่อมบำรุง";
      if (vehicleStatusFilter === "relocate") return v.realTimeStatus === "อยู่ระหว่างแจ้งย้าย";
      return true;
    });
  }, [data?.fleetList, vehicleSearch, vehicleStatusFilter]);

  // Filtered fuel logs
  const filteredFuelLogs = useMemo(() => {
    if (!data?.fuelLogsWithEfficiency) return [];
    return data.fuelLogsWithEfficiency.filter((log: any) => {
      const matchText =
        (log.plate || "").toLowerCase().includes(fuelSearch.toLowerCase()) ||
        (log["ผู้เบิก/คนขับ"] || "").toLowerCase().includes(fuelSearch.toLowerCase()) ||
        (log.เลขที่ใบเบิก || "").toLowerCase().includes(fuelSearch.toLowerCase());
      return matchText;
    });
  }, [data?.fuelLogsWithEfficiency, fuelSearch]);

  // Filtered maintenance tickets
  const filteredTickets = useMemo(() => {
    if (!data?.projectTickets) return [];
    return data.projectTickets.filter((ticket: any) => {
      const matchText =
        (ticket.ticketNo || "").toLowerCase().includes(maintenanceSearch.toLowerCase()) ||
        (ticket.vehiclePlate || "").toLowerCase().includes(maintenanceSearch.toLowerCase()) ||
        (ticket.symptomDescription || "").toLowerCase().includes(maintenanceSearch.toLowerCase());
      
      if (!matchText) return false;
      if (maintenanceStatusFilter === "pending") return ticket.status === "รอตรวจสอบ";
      if (maintenanceStatusFilter === "in_progress") return ticket.status === "กำลังซ่อม" || ticket.status === "รออะไหล่" || ticket.status === "อนุมัติแล้ว";
      if (maintenanceStatusFilter === "completed") return ticket.status === "เสร็จสิ้น";
      return true;
    });
  }, [data?.projectTickets, maintenanceSearch, maintenanceStatusFilter]);

  if (!data) return null;

  const content = (
    <div className={`bg-white w-full rounded-2xl shadow-sm border border-slate-200 flex flex-col overflow-hidden ${!isInline ? "max-w-5xl max-h-[92vh] shadow-2xl" : ""}`}>
      {/* Header Bar */}
      <div className="px-5 py-4 bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
        <div className="flex items-center space-x-3 min-w-0">
          {isInline && (
            <button
              onClick={onClose}
              className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl border border-slate-700 transition cursor-pointer shrink-0 flex items-center gap-1 text-xs font-bold"
              title="กลับไปหน้าภาพรวมทุกโครงการ"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden md:inline">ภาพรวม</span>
            </button>
          )}
          <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl border border-emerald-500/30 shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center space-x-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                เจาะลึกกองรถ & ต้นทุนรายโครงการ
              </span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                data.status === "ปิดโครงการแล้ว" || data.status === "ปิดโครงการ" || data.status === "เสร็จสิ้น"
                  ? "bg-slate-800 text-slate-400 border border-slate-700"
                  : "bg-emerald-950 text-emerald-300 border border-emerald-700/60"
              }`}>
                {data.status || "กำลังดำเนินการ"}
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-black text-white truncate mt-0.5" title={data.projectName}>
              {data.projectName}
            </h2>
          </div>
        </div>

        {/* Project Switcher + Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Prev/Next Project Navigation */}
          {allProjects && allProjects.length > 1 && (
            <div className="flex items-center bg-slate-800/90 rounded-xl border border-slate-700/80 p-0.5">
              <button
                onClick={onPrevProject}
                className="p-1.5 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg transition cursor-pointer"
                title="โครงการก่อนหน้า"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              
              {onSelectProject ? (
                <select
                  value={data.projectName}
                  onChange={(e) => onSelectProject(e.target.value)}
                  className="bg-transparent text-white text-xs font-bold px-2 py-1 focus:outline-none cursor-pointer max-w-[150px] truncate"
                >
                  {allProjects.map((pName, idx) => (
                    <option key={`proj-opt-${idx}-${pName}`} value={pName} className="bg-slate-900 text-white">
                      {idx + 1}. {pName}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-[11px] font-bold text-slate-300 px-2">
                  {typeof projectIndex === "number" ? `${projectIndex + 1}/${allProjects.length}` : ""}
                </span>
              )}

              <button
                onClick={onNextProject}
                className="p-1.5 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg transition cursor-pointer"
                title="โครงการถัดไป"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          <button
            onClick={() => onOpenNewDisbursement && onOpenNewDisbursement(data.projectName)}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-xs"
          >
            <Fuel className="w-3.5 h-3.5" />
            <span>+ เติมน้ำมัน</span>
          </button>

          <button
            onClick={() => onOpenRepairModal && onOpenRepairModal("", data.projectName)}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-bold transition cursor-pointer shadow-xs"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>+ แจ้งซ่อม</span>
          </button>

          {!isInline && (
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition cursor-pointer"
              title="ปิดหน้าต่าง"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* 4 Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 bg-slate-50 border-b border-slate-200 shrink-0">
        {/* Card 1: Vehicles */}
        <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 block">เครื่องจักรในโครงการ</span>
            <div className="text-xl font-black text-slate-900 mt-0.5">
              {data.totalVehicles} <span className="text-xs font-normal text-slate-500">คัน</span>
            </div>
            <div className="text-[10px] font-medium text-slate-500 space-x-2 mt-0.5">
              <span className="text-emerald-700 font-bold">พร้อม {data.readyCount}</span>
              <span className="text-amber-700 font-bold">ซ่อม {data.repairCount}</span>
              <span className="text-blue-700 font-bold">ย้าย {data.relocateCount}</span>
            </div>
          </div>
          <div className="p-2.5 bg-blue-50 text-blue-700 rounded-xl">
            <Truck className="w-5 h-5" />
          </div>
        </div>

        {/* Card 2: Fuel */}
        <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 block">ค่าน้ำมันสะสม</span>
            <div className="text-xl font-black text-emerald-700 mt-0.5">
              ฿{data.totalFuelCost.toLocaleString("th-TH", { maximumFractionDigits: 0 })}
            </div>
            <div className="text-[10px] font-medium text-slate-500 mt-0.5">
              {data.totalFuelLiters.toLocaleString("th-TH")} ลิตร • เฉลี่ย {data.overallAvgKmPerLiter ? `${data.overallAvgKmPerLiter.toFixed(2)} KM/L` : "-"}
            </div>
          </div>
          <div className="p-2.5 bg-emerald-50 text-emerald-700 rounded-xl">
            <Fuel className="w-5 h-5" />
          </div>
        </div>

        {/* Card 3: Repair & Parts */}
        <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 block">ค่าซ่อมบำรุง & อะไหล่</span>
            <div className="text-xl font-black text-amber-700 mt-0.5">
              ฿{data.totalRepairCost.toLocaleString("th-TH", { maximumFractionDigits: 0 })}
            </div>
            <div className="text-[10px] font-medium text-slate-500 mt-0.5">
              {data.totalRepairTickets} ใบแจ้งซ่อม • ตัดอะไหล่ {data.totalPartsDeductedQty} ชิ้น
            </div>
          </div>
          <div className="p-2.5 bg-amber-50 text-amber-800 rounded-xl">
            <Wrench className="w-5 h-5" />
          </div>
        </div>

        {/* Card 4: Grand Total Project Cost */}
        <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 block">ต้นทุนโครงการรวม</span>
            <div className="text-xl font-black text-rose-700 mt-0.5">
              ฿{Number(data.grandTotalProjectCost || (data.totalFuelCost + data.totalRepairCost)).toLocaleString("th-TH", { maximumFractionDigits: 0 })}
            </div>
            <div className="text-[10px] font-medium text-slate-500 mt-0.5">
              เบิกจ่าย {data.totalFuelTransactions || 0} ครั้ง
            </div>
          </div>
          <div className="p-2.5 bg-rose-50 text-rose-700 rounded-xl">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Tab Controls */}
      <div className="flex border-b border-slate-200 bg-white px-4 shrink-0 overflow-x-auto">
        <button
          onClick={() => setActiveSubTab("vehicles")}
          className={`py-3 px-4 text-xs font-bold border-b-2 transition flex items-center space-x-1.5 cursor-pointer whitespace-nowrap ${
            activeSubTab === "vehicles"
              ? "border-emerald-600 text-emerald-800"
              : "border-transparent text-slate-500 hover:text-slate-900"
          }`}
        >
          <Truck className="w-3.5 h-3.5" />
          <span>1. รายการรถในโครงการ ({data.fleetList.length})</span>
        </button>

        <button
          onClick={() => setActiveSubTab("fuel")}
          className={`py-3 px-4 text-xs font-bold border-b-2 transition flex items-center space-x-1.5 cursor-pointer whitespace-nowrap ${
            activeSubTab === "fuel"
              ? "border-emerald-600 text-emerald-800"
              : "border-transparent text-slate-500 hover:text-slate-900"
          }`}
        >
          <Fuel className="w-3.5 h-3.5" />
          <span>2. ค่าน้ำมัน & อัตราสิ้นเปลือง ({data.fuelLogsWithEfficiency.length})</span>
        </button>

        <button
          onClick={() => setActiveSubTab("maintenance")}
          className={`py-3 px-4 text-xs font-bold border-b-2 transition flex items-center space-x-1.5 cursor-pointer whitespace-nowrap ${
            activeSubTab === "maintenance"
              ? "border-emerald-600 text-emerald-800"
              : "border-transparent text-slate-500 hover:text-slate-900"
          }`}
        >
          <Wrench className="w-3.5 h-3.5" />
          <span>3. งานซ่อม & ตัดสต็อกอะไหล่ ({data.projectTickets.length})</span>
        </button>
      </div>

      {/* Scrollable Content Body */}
      <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4 bg-slate-50/50">
        
        {/* TAB 1: VEHICLES */}
        {activeSubTab === "vehicles" && (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="relative flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={vehicleSearch}
                  onChange={(e) => setVehicleSearch(e.target.value)}
                  placeholder="ค้นหาทะเบียน/ประเภท/ผู้ดูแล..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 font-medium"
                />
              </div>

              <div className="flex items-center space-x-1 text-xs">
                <button
                  onClick={() => setVehicleStatusFilter("all")}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer text-xs ${
                    vehicleStatusFilter === "all" ? "bg-slate-800 text-white" : "bg-white text-slate-600 border border-slate-200"
                  }`}
                >
                  ทั้งหมด ({data.fleetList.length})
                </button>
                <button
                  onClick={() => setVehicleStatusFilter("ready")}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer text-xs ${
                    vehicleStatusFilter === "ready" ? "bg-emerald-600 text-white" : "bg-white text-emerald-700 border border-slate-200"
                  }`}
                >
                  พร้อม ({data.readyCount})
                </button>
                <button
                  onClick={() => setVehicleStatusFilter("repair")}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer text-xs ${
                    vehicleStatusFilter === "repair" ? "bg-amber-500 text-slate-950" : "bg-white text-amber-800 border border-slate-200"
                  }`}
                >
                  ซ่อม ({data.repairCount})
                </button>
                <button
                  onClick={() => setVehicleStatusFilter("relocate")}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer text-xs ${
                    vehicleStatusFilter === "relocate" ? "bg-blue-600 text-white" : "bg-white text-blue-700 border border-slate-200"
                  }`}
                >
                  แจ้งย้าย ({data.relocateCount})
                </button>
              </div>
            </div>

            {filteredVehicles.length === 0 ? (
              <div className="text-center py-8 bg-white rounded-xl border border-slate-200 text-slate-400 text-xs font-medium">
                ไม่พบเครื่องจักรตามเงื่อนไข
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredVehicles.map((v: any) => (
                  <div
                    key={v.plate}
                    className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs space-y-2.5 hover:border-slate-300 transition"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center space-x-1.5">
                          <span className="text-sm font-black text-slate-900">{v.plate}</span>
                          <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            {v.ประเภทรถ || "เครื่องจักร"}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">ผู้ดูแล: {v.currentDriver || "-"}</p>
                      </div>

                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          v.realTimeStatus === "พร้อมใช้งาน"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : v.realTimeStatus === "กำลังซ่อมบำรุง"
                            ? "bg-amber-50 text-amber-800 border border-amber-200"
                            : "bg-blue-50 text-blue-700 border border-blue-200"
                        }`}
                      >
                        {v.realTimeStatus}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-600 bg-slate-50 p-2 rounded-lg space-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-400">เลขไมล์ล่าสุด:</span>
                        <span className="font-mono font-bold text-slate-800">
                          {v.latestOdometer ? `${v.latestOdometer.toLocaleString()} กม.` : "-"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">ย้ายเข้า:</span>
                        <span>{v.moveInDate || "-"}</span>
                      </div>
                      {v.statusDetails && (
                        <div className="text-[10px] text-amber-800 font-bold truncate pt-0.5">
                          ⚠️ {v.statusDetails}
                        </div>
                      )}
                    </div>

                    <div className="flex gap-1.5 pt-0.5">
                      <button
                        onClick={() => onOpenNewDisbursement && onOpenNewDisbursement(data.projectName, v.plate)}
                        className="flex-1 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-lg text-[10.5px] font-bold transition cursor-pointer text-center"
                      >
                        เติมน้ำมัน
                      </button>
                      <button
                        onClick={() => onOpenRepairModal && onOpenRepairModal(v.plate, data.projectName)}
                        className="flex-1 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-lg text-[10.5px] font-bold transition cursor-pointer text-center"
                      >
                        แจ้งซ่อม
                      </button>
                      {onOpenRelocationModal && (
                        <button
                          onClick={onOpenRelocationModal}
                          className="py-1 px-2 bg-blue-50 hover:bg-blue-100 text-blue-800 rounded-lg text-[10.5px] font-bold transition cursor-pointer text-center"
                          title="แจ้งย้ายเครื่องจักร"
                        >
                          ย้าย
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: FUEL & KM/L */}
        {activeSubTab === "fuel" && (
          <div className="space-y-3">
            <div className="relative max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={fuelSearch}
                onChange={(e) => setFuelSearch(e.target.value)}
                placeholder="ค้นหาทะเบียน/เลขที่ใบเบิก/คนขับ..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 font-medium"
              />
            </div>

            {filteredFuelLogs.length === 0 ? (
              <div className="text-center py-8 bg-white rounded-xl border border-slate-200 text-slate-400 text-xs font-medium">
                ไม่พบรายการเบิกน้ำมันในโครงการนี้
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-100/80 text-slate-600 text-[11px] font-bold border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2.5">วันที่</th>
                        <th className="px-3 py-2.5">ทะเบียน</th>
                        <th className="px-3 py-2.5">ผู้เบิก/คนขับ</th>
                        <th className="px-3 py-2.5 text-right">จำนวน (ลิตร)</th>
                        <th className="px-3 py-2.5 text-right">มูลค่า (บาท)</th>
                        <th className="px-3 py-2.5 text-right">เลขไมล์/ชม.</th>
                        <th className="px-3 py-2.5 text-center">อัตราสิ้นเปลือง</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                      {filteredFuelLogs.map((log: any, idx: number) => (
                        <tr key={log.IDรายการ || idx} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 whitespace-nowrap text-slate-500">{log.วันที่ || "-"}</td>
                          <td className="px-3 py-2 whitespace-nowrap font-bold text-slate-900">{log.plate}</td>
                          <td className="px-3 py-2 whitespace-nowrap text-slate-600">{log["ผู้เบิก/คนขับ"] || "-"}</td>
                          <td className="px-3 py-2 whitespace-nowrap text-right font-mono font-bold">
                            {Number(log.จำนวนที่จ่าย || 0).toLocaleString()}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-right font-mono text-emerald-700 font-bold">
                            ฿{Number(log.มูลค่ารวม || 0).toLocaleString()}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-right font-mono text-slate-600">
                            {log.odo ? `${Number(log.odo).toLocaleString()}` : "-"}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-center">
                            {log.kmPerLiter ? (
                              <span className={`inline-flex items-center gap-1 font-mono font-bold px-2 py-0.5 rounded text-[11px] ${
                                log.efficiencyRating === "good"
                                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                  : log.efficiencyRating === "warning"
                                  ? "bg-rose-50 text-rose-800 border border-rose-200"
                                  : "bg-slate-100 text-slate-800"
                              }`}>
                                {log.kmPerLiter.toFixed(2)} KM/L
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[10px]">-</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: MAINTENANCE & SPARE PARTS */}
        {activeSubTab === "maintenance" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="relative flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={maintenanceSearch}
                  onChange={(e) => setMaintenanceSearch(e.target.value)}
                  placeholder="ค้นหาเลขที่/ทะเบียน/อาการเสีย..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 font-medium"
                />
              </div>

              <div className="flex items-center space-x-1 text-xs">
                <button
                  onClick={() => setMaintenanceStatusFilter("all")}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer text-xs ${
                    maintenanceStatusFilter === "all" ? "bg-slate-800 text-white" : "bg-white text-slate-600 border border-slate-200"
                  }`}
                >
                  ทั้งหมด ({data.projectTickets.length})
                </button>
                <button
                  onClick={() => setMaintenanceStatusFilter("pending")}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer text-xs ${
                    maintenanceStatusFilter === "pending" ? "bg-amber-500 text-slate-950" : "bg-white text-amber-800 border border-slate-200"
                  }`}
                >
                  รอตรวจ
                </button>
                <button
                  onClick={() => setMaintenanceStatusFilter("in_progress")}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer text-xs ${
                    maintenanceStatusFilter === "in_progress" ? "bg-blue-600 text-white" : "bg-white text-blue-700 border border-slate-200"
                  }`}
                >
                  กำลังซ่อม
                </button>
                <button
                  onClick={() => setMaintenanceStatusFilter("completed")}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer text-xs ${
                    maintenanceStatusFilter === "completed" ? "bg-emerald-600 text-white" : "bg-white text-emerald-700 border border-slate-200"
                  }`}
                >
                  เสร็จสิ้น
                </button>
              </div>
            </div>

            {/* Deducted Spare Parts Summary */}
            {data.partsDeductedList && data.partsDeductedList.length > 0 && (
              <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-amber-900">
                  <span className="flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-amber-700" />
                    <span>อะไหล่ที่ตัดสต็อกใช้ในโครงการ ({data.partsDeductedList.length} รายการ)</span>
                  </span>
                  <span className="font-mono font-bold">
                    มูลค่ารวม ฿{data.totalPartsDeductedValue.toLocaleString()}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {data.partsDeductedList.map((part: any, idx: number) => (
                    <div key={idx} className="bg-white p-2 rounded-lg border border-amber-200/60 text-xs flex justify-between items-center">
                      <div>
                        <div className="font-bold text-slate-800 truncate" title={part.partName}>{part.partName}</div>
                        <div className="text-[10px] text-slate-500">{part.partCode} • {part.quantity} {part.unit}</div>
                      </div>
                      <div className="font-mono font-bold text-amber-800 text-right">
                        ฿{part.totalPrice.toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {filteredTickets.length === 0 ? (
              <div className="text-center py-8 bg-white rounded-xl border border-slate-200 text-slate-400 text-xs font-medium">
                ไม่พบรายการแจ้งซ่อมในโครงการนี้
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredTickets.map((ticket: any) => (
                  <div
                    key={ticket.id || ticket.ticketNo}
                    className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs space-y-2"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="font-mono font-bold text-slate-900 text-xs">{ticket.ticketNo}</span>
                          <span className="font-bold text-slate-800 text-xs">• {ticket.vehiclePlate}</span>
                        </div>
                        <p className="text-xs text-slate-600 font-medium mt-0.5">{ticket.symptomDescription}</p>
                      </div>

                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          ticket.status === "เสร็จสิ้น"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : ticket.status === "กำลังซ่อม" || ticket.status === "รออะไหล่" || ticket.status === "อนุมัติแล้ว"
                            ? "bg-blue-50 text-blue-700 border border-blue-200"
                            : "bg-amber-50 text-amber-800 border border-amber-200"
                        }`}
                      >
                        {ticket.status}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                      <span>วันที่: {ticket.requestDate || "-"}</span>
                      <span className="font-bold text-slate-800">
                        รวม: ฿{(ticket.totalCost || 0).toLocaleString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

      </div>

      {/* Footer Bar */}
      <div className="px-5 py-3 bg-white border-t border-slate-200 flex items-center justify-between shrink-0">
        <div className="text-xs text-slate-500">
          <span>{data.projectName} • อัปเดตล่าสุดตามข้อมูลเบิกจ่ายและแจ้งซ่อมจริง</span>
        </div>
        <button
          onClick={onClose}
          className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg transition cursor-pointer"
        >
          {isInline ? "กลับไปหน้าภาพรวม" : "ปิด"}
        </button>
      </div>

    </div>
  );

  if (isInline) {
    return content;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150">
      {content}
    </div>
  );
};

