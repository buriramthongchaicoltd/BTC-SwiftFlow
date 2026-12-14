import React, { useState, useMemo } from "react";
import { Truck, BarChart3 } from "lucide-react";
import {
  Vehicle,
  Disbursement,
  RepairTicket,
  RelocationRequest,
  Project,
  Driver,
  SparePart,
  TabType,
} from "../types";
import {
  AggregatedMachine,
  FleetKPIs,
  ProjectMachinerySummary,
  parseDateObj,
  parseNum,
} from "./machineryTypes";
import { MachineryListView } from "./MachineryListView";
import { MachineryFleetOverview } from "./MachineryFleetOverview";
import { MachineryDetailView } from "./MachineryDetailView";

interface MachineryDashboardViewProps {
  vehicles?: Vehicle[];
  disbursements: Disbursement[];
  repairTickets?: RepairTicket[];
  relocationRequests?: RelocationRequest[];
  spareParts?: SparePart[];
  projects?: Project[];
  drivers?: Driver[];
  selectedYear?: number;
  selectedCategory?: string;
  onFilterDisbursementsByVehicle?: (vehiclePlate: string) => void;
  onFilterDisbursementsByProject?: (projectName: string) => void;
  onOpenDisbursementModal?: (tankId?: string, defaultProject?: string, defaultVehicle?: string) => void;
  onOpenRepairModal?: (vehiclePlate?: string, projectName?: string) => void;
  onOpenRelocationModal?: () => void;
  onNavigateToTab?: (tab: TabType) => void;
}

export const MachineryDashboardView: React.FC<MachineryDashboardViewProps> = ({
  vehicles = [],
  disbursements = [],
  repairTickets = [],
  relocationRequests = [],
  projects = [],
  selectedYear,
  onOpenDisbursementModal,
  onOpenRepairModal,
}) => {
  // Selected Machine for Detail View (null = Default "ภาพรวมเครื่องจักร / Fleet Overview")
  const [selectedPlate, setSelectedPlate] = useState<string | null>(null);

  // Mobile navigation tab ("list" vs "detail")
  const [mobileTab, setMobileTab] = useState<"list" | "detail">("list");

  // Helper to check heavy machine types
  const checkIsHeavy = (typeStr: string) => {
    const t = (typeStr || "").toLowerCase();
    return (
      t.includes("ขุด") ||
      t.includes("ตัก") ||
      t.includes("แบคโฮ") ||
      t.includes("แม็คโคร") ||
      t.includes("บด") ||
      t.includes("แทรกเตอร์") ||
      t.includes("ปั่นไฟ") ||
      t.includes("เครน") ||
      t.includes("เครื่องจักร") ||
      t.includes("generator") ||
      t.includes("excavator") ||
      t.includes("loader") ||
      t.includes("roller") ||
      t.includes("tractor") ||
      t.includes("crane") ||
      t.includes("grader") ||
      t.includes("forklift") ||
      t.includes("ชั่วโมง") ||
      t.includes("ชม.")
    );
  };

  // 1. Comprehensive Machinery Aggregation & KPI Computation
  const machineryMap = useMemo(() => {
    const map: Record<string, AggregatedMachine> = {};

    // 1.1 Init from Master Vehicles
    vehicles.forEach((v) => {
      const plate = (v["ทะเบียน/รหัสเครื่องจักร"] || "").trim();
      if (!plate) return;

      const vType = v.ประเภทรถ || "เครื่องจักรทั่วไป";
      map[plate] = {
        plate,
        vehicleObj: v,
        vehicleType: vType,
        brand: v.ยี่ห้อ || "-",
        isHeavyMachine: checkIsHeavy(vType),
        currentProject: v.currentProject || "-",
        currentDriver: v.currentDriver || "-",
        currentOdometer: v.currentOdometer || 0,
        realTimeStatus: "พร้อมใช้งาน",
        statusDetails: "",
        totalFuelCost: 0,
        totalFuelLiters: 0,
        refillCount: 0,
        firstFuelDate: "",
        latestFuelDate: "",
        activeDaysSpan: 0,
        fuelLogs: [],
        totalDeltaKm: 0,
        totalLitersWithDelta: 0,
        avgKmPerLiter: null,
        avgLitersPerHour: null,
        totalRepairCost: 0,
        repairTicketCount: 0,
        latestTicket: null,
        machineTickets: [],
      };
    });

    // 1.2 Associate Active Repairs
    repairTickets.forEach((ticket) => {
      const plate = (ticket.vehiclePlate || "").trim();
      if (!plate) return;

      const vehicleMatch = vehicles.find((v) => (v["ทะเบียน/รหัสเครื่องจักร"] || "").trim() === plate);
      const vType = vehicleMatch?.ประเภทรถ || "เครื่องจักรทั่วไป";
      if (!map[plate]) {
        map[plate] = {
          plate,
          vehicleType: vType,
          brand: vehicleMatch?.ยี่ห้อ || "-",
          isHeavyMachine: checkIsHeavy(vType),
          currentProject: ticket.project || "-",
          currentDriver: "-",
          currentOdometer: 0,
          realTimeStatus: "พร้อมใช้งาน",
          statusDetails: "",
          totalFuelCost: 0,
          totalFuelLiters: 0,
          refillCount: 0,
          firstFuelDate: "",
          latestFuelDate: "",
          activeDaysSpan: 0,
          fuelLogs: [],
          totalDeltaKm: 0,
          totalLitersWithDelta: 0,
          avgKmPerLiter: null,
          avgLitersPerHour: null,
          totalRepairCost: 0,
          repairTicketCount: 0,
          latestTicket: null,
          machineTickets: [],
        };
      }

      const labor = parseNum(ticket.laborCost);
      const ext = parseNum(ticket.externalServiceCost);
      const parts = parseNum(ticket.partsCost);
      const other = parseNum(ticket.otherCost);
      const cost = parseNum(ticket.totalCost) || labor + ext + parts + other;

      map[plate].totalRepairCost += cost;
      map[plate].repairTicketCount += 1;
      map[plate].machineTickets.push(ticket);

      if (ticket.status === "กำลังซ่อม" || ticket.status === "รออะไหล่" || ticket.status === "รอตรวจสอบ") {
        map[plate].realTimeStatus = "กำลังซ่อมบำรุง";
        map[plate].statusDetails = `${ticket.ticketNo}: ${ticket.symptomDescription || ticket.status}`;
        map[plate].activeTicket = ticket;
      }
    });

    // 1.3 Associate Active Relocations
    relocationRequests.forEach((req) => {
      const plate = (req.vehiclePlate || "").trim();
      if (!plate) return;

      if (map[plate] && (req.status === "รอส่งมอบ" || req.status === "อยู่ระหว่างเคลื่อนย้าย")) {
        if (map[plate].realTimeStatus !== "กำลังซ่อมบำรุง") {
          map[plate].realTimeStatus = "อยู่ระหว่างแจ้งย้าย";
          map[plate].statusDetails = `ย้ายไป: ${req.toProject} (${req.status})`;
          map[plate].activeRelocation = req;
        }
      }
    });

    // 1.4 Associate Disbursements (Fuel Logs with delta mileage & KM/L / L/Hr)
    const sortedDisbursements = [...disbursements]
      .filter((d) => d.สถานะ !== "ไม่อนุมัติ" && (d.ทะเบียน || "").trim() !== "")
      .sort((a, b) => (a.วันที่ || "").localeCompare(b.วันที่ || ""));

    const prevOdoMap: Record<string, number> = {};

    sortedDisbursements.forEach((d) => {
      const plate = (d.ทะเบียน || "").trim();
      if (!plate) return;

      // Filter by selected year if active
      if (selectedYear) {
        const p = parseDateObj(d.วันที่);
        if (p && p.year !== selectedYear) return;
      }

      const vType = "เครื่องจักรทั่วไป";
      if (!map[plate]) {
        map[plate] = {
          plate,
          vehicleType: vType,
          brand: "-",
          isHeavyMachine: checkIsHeavy(vType),
          currentProject: d.โครงการ || "-",
          currentDriver: d["ผู้เบิก/คนขับ"] || "-",
          currentOdometer: 0,
          realTimeStatus: "พร้อมใช้งาน",
          statusDetails: "",
          totalFuelCost: 0,
          totalFuelLiters: 0,
          refillCount: 0,
          firstFuelDate: "",
          latestFuelDate: "",
          activeDaysSpan: 0,
          fuelLogs: [],
          totalDeltaKm: 0,
          totalLitersWithDelta: 0,
          avgKmPerLiter: null,
          avgLitersPerHour: null,
          totalRepairCost: 0,
          repairTicketCount: 0,
          latestTicket: null,
          machineTickets: [],
        };
      }

      const cost = parseNum(d.มูลค่ารวม);
      const liters = parseNum(d.จำนวนที่จ่าย);
      const odo = parseNum(d["เลขไมล์/ชั่วโมงการทำงาน"] || d.เลขไมล์);

      let deltaKm = 0;
      let kmPerLiter: number | null = null;
      let litersPerHour: number | null = null;

      if (odo > 0) {
        if (prevOdoMap[plate] !== undefined && odo > prevOdoMap[plate]) {
          deltaKm = odo - prevOdoMap[plate];
          if (liters > 0) {
            kmPerLiter = deltaKm / liters;
            litersPerHour = deltaKm > 0 ? liters / deltaKm : null;
            map[plate].totalDeltaKm += deltaKm;
            map[plate].totalLitersWithDelta += liters;
          }
        }
        prevOdoMap[plate] = odo;
        if (odo > map[plate].currentOdometer) {
          map[plate].currentOdometer = odo;
        }
      }

      map[plate].totalFuelCost += cost;
      map[plate].totalFuelLiters += liters;
      map[plate].refillCount += 1;
      if (!map[plate].firstFuelDate) {
        map[plate].firstFuelDate = d.วันที่;
      }
      map[plate].latestFuelDate = d.วันที่;

      if (d.โครงการ) map[plate].currentProject = d.โครงการ;
      if (d["ผู้เบิก/คนขับ"]) map[plate].currentDriver = d["ผู้เบิก/คนขับ"];

      map[plate].fuelLogs.push({
        id: d.IDรายการ,
        date: d.วันที่,
        project: d.โครงการ || "-",
        driver: d["ผู้เบิก/คนขับ"] || "-",
        odometer: odo,
        deltaKm,
        liters,
        cost,
        kmPerLiter,
        litersPerHour,
        fuelName: d["ชื่อสินค้า (คลัง)"] || "น้ำมันเชื้อเพลิง",
        slipNo: d.IDรายการ || "-",
      });
    });

    // 1.5 Calculate Final Averages, Spans, and Latest Ticket
    Object.values(map).forEach((m) => {
      if (m.totalDeltaKm > 0 && m.totalLitersWithDelta > 0) {
        m.avgKmPerLiter = m.totalDeltaKm / m.totalLitersWithDelta;
        m.avgLitersPerHour = m.totalLitersWithDelta / m.totalDeltaKm;
      }

      // Calculate active days span
      if (m.firstFuelDate && m.latestFuelDate) {
        const d1 = parseDateObj(m.firstFuelDate);
        const d2 = parseDateObj(m.latestFuelDate);
        if (d1 && d2) {
          const t1 = new Date(d1.year, d1.month, d1.day).getTime();
          const t2 = new Date(d2.year, d2.month, d2.day).getTime();
          const diffDays = Math.max(1, Math.round(Math.abs(t2 - t1) / (1000 * 60 * 60 * 24)) + 1);
          m.activeDaysSpan = diffDays;
        }
      }

      // Sort fuel logs desc
      m.fuelLogs.sort((a, b) => b.date.localeCompare(a.date));
      // Sort tickets desc
      m.machineTickets.sort((a, b) => (b.requestDate || "").localeCompare(a.requestDate || ""));
      if (m.machineTickets.length > 0) {
        m.latestTicket = m.machineTickets[0];
      }
    });

    return map;
  }, [vehicles, disbursements, repairTickets, relocationRequests, selectedYear]);

  // List of all machinery items
  const allMachinery = useMemo(() => {
    return Object.values(machineryMap);
  }, [machineryMap]);

  // Overall Fleet KPI Aggregates
  const fleetKPIs: FleetKPIs = useMemo(() => {
    const totalCount = allMachinery.length;
    const readyCount = allMachinery.filter((m) => m.realTimeStatus === "พร้อมใช้งาน").length;
    const repairCount = allMachinery.filter((m) => m.realTimeStatus === "กำลังซ่อมบำรุง").length;
    const relocateCount = allMachinery.filter((m) => m.realTimeStatus === "อยู่ระหว่างแจ้งย้าย").length;

    const totalFuelCost = allMachinery.reduce((sum, m) => sum + m.totalFuelCost, 0);
    const totalFuelLiters = allMachinery.reduce((sum, m) => sum + m.totalFuelLiters, 0);
    const totalRefillTrans = allMachinery.reduce((sum, m) => sum + m.refillCount, 0);
    const activeMachinesCount = allMachinery.filter((m) => m.refillCount > 0).length;

    const totalDeltaKmAll = allMachinery.reduce((sum, m) => sum + m.totalDeltaKm, 0);
    const totalLitersWithDeltaAll = allMachinery.reduce((sum, m) => sum + m.totalLitersWithDelta, 0);
    const fleetAvgKmPerLiter =
      totalDeltaKmAll > 0 && totalLitersWithDeltaAll > 0 ? totalDeltaKmAll / totalLitersWithDeltaAll : null;

    const totalRepairCost = allMachinery.reduce((sum, m) => sum + m.totalRepairCost, 0);
    const totalRepairTickets = allMachinery.reduce((sum, m) => sum + m.repairTicketCount, 0);

    return {
      totalCount,
      readyCount,
      repairCount,
      relocateCount,
      totalFuelCost,
      totalFuelLiters,
      totalRefillTrans,
      activeMachinesCount,
      fleetAvgKmPerLiter,
      totalRepairCost,
      totalRepairTickets,
    };
  }, [allMachinery]);

  // Project Machinery Summary
  const projectMachinerySummary: ProjectMachinerySummary[] = useMemo(() => {
    const pMap: Record<string, ProjectMachinerySummary> = {};

    allMachinery.forEach((m) => {
      const pName = m.currentProject || "ไม่ระบุโครงการ";
      if (!pMap[pName]) {
        pMap[pName] = {
          name: pName,
          machineCount: 0,
          readyCount: 0,
          repairCount: 0,
          relocateCount: 0,
          fuelCost: 0,
          fuelLiters: 0,
        };
      }
      pMap[pName].machineCount += 1;
      if (m.realTimeStatus === "พร้อมใช้งาน") pMap[pName].readyCount += 1;
      else if (m.realTimeStatus === "กำลังซ่อมบำรุง") pMap[pName].repairCount += 1;
      else if (m.realTimeStatus === "อยู่ระหว่างแจ้งย้าย") pMap[pName].relocateCount += 1;
      pMap[pName].fuelCost += m.totalFuelCost;
      pMap[pName].fuelLiters += m.totalFuelLiters;
    });

    return Object.values(pMap).sort((a, b) => b.fuelCost - a.fuelCost);
  }, [allMachinery]);

  // Active Selected Machine Object
  const selectedMachine = useMemo(() => {
    if (!selectedPlate) return null;
    return machineryMap[selectedPlate] || null;
  }, [selectedPlate, machineryMap]);

  // Current Machine Index for Prev/Next Navigation
  const currentMachineIndex = useMemo(() => {
    if (!selectedPlate) return -1;
    return allMachinery.findIndex((m) => m.plate === selectedPlate);
  }, [selectedPlate, allMachinery]);

  const handlePrevMachine = () => {
    if (allMachinery.length === 0) return;
    const newIdx = currentMachineIndex <= 0 ? allMachinery.length - 1 : currentMachineIndex - 1;
    setSelectedPlate(allMachinery[newIdx].plate);
  };

  const handleNextMachine = () => {
    if (allMachinery.length === 0) return;
    const newIdx = currentMachineIndex >= allMachinery.length - 1 ? 0 : currentMachineIndex + 1;
    setSelectedPlate(allMachinery[newIdx].plate);
  };

  const handleSelectMachine = (plate: string | null) => {
    setSelectedPlate(plate);
    setMobileTab("detail");
  };

  const handleBackToOverview = () => {
    setSelectedPlate(null);
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* Mobile Tab Switcher (< lg breakpoint) */}
      <div className="lg:hidden flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 shadow-2xs">
        <button
          onClick={() => setMobileTab("list")}
          className={`flex-1 py-2 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer ${
            mobileTab === "list"
              ? "bg-white text-emerald-800 shadow-xs border border-slate-200/60"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Truck className="w-3.5 h-3.5" />
          <span>ตารางเครื่องจักร ({allMachinery.length})</span>
        </button>
        <button
          onClick={() => setMobileTab("detail")}
          className={`flex-1 py-2 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer ${
            mobileTab === "detail"
              ? "bg-white text-emerald-800 shadow-xs border border-slate-200/60"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span className="truncate max-w-[150px]">
            {selectedPlate ? `คัน: ${selectedPlate}` : "📊 ภาพรวมเครื่องจักร"}
          </span>
        </button>
      </div>

      {/* Master-Detail Split Grid (Left: Table/List, Right: Details / Overview) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: ตารางรายการเครื่องจักร */}
        <div
          className={`lg:col-span-4 xl:col-span-4 lg:sticky lg:top-4 ${
            mobileTab === "list" ? "block" : "hidden lg:block"
          }`}
        >
          <MachineryListView
            machinery={allMachinery}
            selectedPlate={selectedPlate}
            onSelectMachine={handleSelectMachine}
            projects={projects}
            totalMachinesCount={fleetKPIs.totalCount}
            readyCount={fleetKPIs.readyCount}
            repairCount={fleetKPIs.repairCount}
            relocateCount={fleetKPIs.relocateCount}
          />
        </div>

        {/* Right Column: ส่วนแสดงข้อมูล (ค่าเริ่มต้นเป็น ภาพรวมเครื่องจักร) */}
        <div
          className={`lg:col-span-8 xl:col-span-8 min-w-0 ${
            mobileTab === "detail" ? "block" : "hidden lg:block"
          }`}
        >
          {selectedMachine ? (
            <MachineryDetailView
              machine={selectedMachine}
              currentIndex={currentMachineIndex}
              totalMachines={allMachinery.length}
              onBackToOverview={handleBackToOverview}
              onPrevMachine={handlePrevMachine}
              onNextMachine={handleNextMachine}
              onOpenDisbursementModal={onOpenDisbursementModal}
              onOpenRepairModal={onOpenRepairModal}
            />
          ) : (
            <MachineryFleetOverview
              machinery={allMachinery}
              fleetKPIs={fleetKPIs}
              projectSummary={projectMachinerySummary}
              onSelectMachine={handleSelectMachine}
            />
          )}
        </div>
      </div>
    </div>
  );
};
export default MachineryDashboardView;
