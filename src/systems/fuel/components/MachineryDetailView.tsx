import React, { useState } from "react";
import {
  Truck,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Fuel,
  Wrench,
  CheckCircle2,
  Clock,
  Gauge,
  Calendar,
  AlertTriangle,
  PlusCircle,
  TrendingUp,
} from "lucide-react";
import { AggregatedMachine, formatNumber, formatDateTh, parseNum } from "./machineryTypes";

interface MachineryDetailViewProps {
  machine: AggregatedMachine;
  currentIndex: number;
  totalMachines: number;
  onBackToOverview: () => void;
  onPrevMachine: () => void;
  onNextMachine: () => void;
  onOpenDisbursementModal?: (tankId?: string, defaultProject?: string, defaultVehicle?: string) => void;
  onOpenRepairModal?: (vehiclePlate?: string, projectName?: string) => void;
}

export const MachineryDetailView: React.FC<MachineryDetailViewProps> = ({
  machine,
  currentIndex,
  totalMachines,
  onBackToOverview,
  onPrevMachine,
  onNextMachine,
  onOpenDisbursementModal,
  onOpenRepairModal,
}) => {
  const [detailSubTab, setDetailSubTab] = useState<"fuel" | "maintenance">("fuel");
  const [efficiencyUnit, setEfficiencyUnit] = useState<"kml" | "lhr">("kml");

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* 1. Top Control Bar: Back Button & Prev/Next Navigator */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={onBackToOverview}
          className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>← กลับสู่ภาพรวมเครื่องจักร (Fleet Overview)</span>
        </button>

        <div className="flex items-center space-x-2">
          <span className="text-xs font-bold text-slate-500">
            คันที่ <strong className="text-slate-900">{currentIndex + 1}</strong> จาก{" "}
            <strong className="text-slate-900">{totalMachines}</strong>
          </span>

          <div className="flex items-center space-x-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
            <button
              onClick={onPrevMachine}
              className="p-1 text-slate-600 hover:text-slate-900 hover:bg-white rounded transition cursor-pointer"
              title="คันก่อนหน้า"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={onNextMachine}
              className="p-1 text-slate-600 hover:text-slate-900 hover:bg-white rounded transition cursor-pointer"
              title="คันถัดไป"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 2. Machine Profile Header Banner */}
      <div className="bg-slate-900 text-white p-5 sm:p-6 rounded-2xl border border-slate-800 shadow-md">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2 flex-wrap gap-y-1">
              <span className="bg-emerald-500/20 text-emerald-300 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded border border-emerald-500/30">
                {machine.vehicleType || "ไม่ระบุประเภท"}
              </span>

              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  machine.realTimeStatus === "พร้อมใช้งาน"
                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                    : machine.realTimeStatus === "กำลังซ่อมบำรุง"
                    ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                    : "bg-blue-500/20 text-blue-300 border-blue-500/40"
                }`}
              >
                ● {machine.realTimeStatus}
              </span>

              {machine.brand !== "-" && (
                <span className="text-xs text-slate-400 font-medium">
                  ยี่ห้อ: <strong className="text-slate-200">{machine.brand}</strong>
                </span>
              )}
            </div>

            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white flex items-center gap-2">
              <Truck className="w-6 h-6 text-emerald-400" />
              <span>{machine.plate}</span>
            </h2>

            <div className="flex items-center space-x-4 text-xs text-slate-300 flex-wrap gap-y-1 pt-1">
              <span>
                📍 ประจำการ: <strong className="text-white">{machine.currentProject}</strong>
              </span>
              <span>
                👤 ผู้ดูแล: <strong className="text-white">{machine.currentDriver}</strong>
              </span>
              {machine.currentOdometer > 0 && (
                <span>
                  ⏱️ ไมล์ล่าสุด:{" "}
                  <strong className="text-emerald-400 font-mono">
                    {machine.currentOdometer.toLocaleString()} {machine.isHeavyMachine ? "ชม." : "กม."}
                  </strong>
                </span>
              )}
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex items-center gap-2 self-start md:self-center">
            {onOpenDisbursementModal && (
              <button
                onClick={() => onOpenDisbursementModal(undefined, machine.currentProject, machine.plate)}
                className="flex items-center space-x-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span>+ เติมน้ำมัน</span>
              </button>
            )}

            {onOpenRepairModal && (
              <button
                onClick={() => onOpenRepairModal(machine.plate, machine.currentProject)}
                className="flex items-center space-x-1.5 px-3 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
              >
                <Wrench className="w-4 h-4" />
                <span>+ แจ้งซ่อม</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 3. 4 Machine KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: อัตราสิ้นเปลืองเชื้อเพลิงเฉลี่ย */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500">อัตราสิ้นเปลืองเฉลี่ย</span>
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg text-[10px] font-bold">
              <button
                onClick={() => setEfficiencyUnit("kml")}
                className={`px-1.5 py-0.5 rounded cursor-pointer ${
                  efficiencyUnit === "kml" ? "bg-white text-emerald-800 shadow-2xs" : "text-slate-500"
                }`}
              >
                KM/L
              </button>
              <button
                onClick={() => setEfficiencyUnit("lhr")}
                className={`px-1.5 py-0.5 rounded cursor-pointer ${
                  efficiencyUnit === "lhr" ? "bg-white text-emerald-800 shadow-2xs" : "text-slate-500"
                }`}
              >
                L/Hr
              </button>
            </div>
          </div>

          <div className="mt-2">
            <div className="flex items-baseline space-x-1">
              <span className="text-2xl font-black font-mono text-slate-900">
                {efficiencyUnit === "kml"
                  ? machine.avgKmPerLiter
                    ? machine.avgKmPerLiter.toFixed(2)
                    : "-"
                  : machine.avgLitersPerHour
                  ? machine.avgLitersPerHour.toFixed(2)
                  : "-"}
              </span>
              <span className="text-xs text-slate-500 font-medium">
                {efficiencyUnit === "kml" ? "กม./ลิตร" : "ลิตร/ชม."}
              </span>
            </div>
            <p className="text-[10px] text-slate-400 font-medium mt-1">
              คำนวณจากระยะวิ่ง {machine.totalDeltaKm.toLocaleString()} {machine.isHeavyMachine ? "ชม." : "กม."} (
              {formatNumber(machine.totalLitersWithDelta, 0)} ลิตร)
            </p>
          </div>
        </div>

        {/* KPI 2: ระยะเวลา & การใช้งานสะสม */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500">การใช้งานสะสม</span>
            <div className="p-1.5 bg-blue-50 text-blue-700 rounded-xl">
              <Calendar className="w-4 h-4" />
            </div>
          </div>

          <div className="mt-2">
            <div className="flex items-baseline space-x-1">
              <span className="text-2xl font-black font-mono text-slate-900">
                {machine.activeDaysSpan}
              </span>
              <span className="text-xs text-slate-500 font-medium">วันที่มีประวัติ</span>
            </div>
            <p className="text-[10px] text-slate-400 font-medium mt-1">
              เบิกน้ำมัน {machine.refillCount} ครั้ง ({formatNumber(machine.totalFuelLiters, 0)} ลิตร)
            </p>
          </div>
        </div>

        {/* KPI 3: ประวัติการซ่อมบำรุงล่าสุด */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500">ประวัติการซ่อมบำรุงล่าสุด</span>
            <div className="p-1.5 bg-amber-50 text-amber-800 rounded-xl">
              <Wrench className="w-4 h-4" />
            </div>
          </div>

          <div className="mt-2">
            {machine.latestTicket ? (
              <div>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-black font-mono text-slate-900 truncate">
                    {machine.latestTicket.ticketNo}
                  </span>
                  <span
                    className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full shrink-0 ${
                      machine.latestTicket.status === "เสร็จสิ้น"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : machine.latestTicket.status === "กำลังซ่อม" || machine.latestTicket.status === "รออะไหล่"
                        ? "bg-blue-50 text-blue-700 border border-blue-200"
                        : "bg-amber-50 text-amber-800 border border-amber-200"
                    }`}
                  >
                    {machine.latestTicket.status}
                  </span>
                </div>

                <p className="text-xs font-bold text-slate-800 truncate mt-0.5" title={machine.latestTicket.symptomDescription}>
                  {machine.latestTicket.symptomDescription || machine.latestTicket.category}
                </p>

                <div className="flex items-center justify-between text-[10px] text-slate-500 font-medium mt-1">
                  <span>{machine.latestTicket.requestDate ? formatDateTh(machine.latestTicket.requestDate) : "-"}</span>
                  <span className="font-mono font-bold text-amber-900">
                    ฿{formatNumber(parseNum(machine.latestTicket.totalCost) || 0, 0)}
                  </span>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-center space-x-1 text-emerald-700">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="text-sm font-bold">พร้อมใช้งาน 100%</span>
                </div>
                <p className="text-[10px] text-slate-400 font-medium mt-1">
                  ไม่พบประวัติการแจ้งซ่อม (สภาพสมบูรณ์)
                </p>
              </div>
            )}

            <p className="text-[10px] text-slate-400 font-medium mt-1 pt-1 border-t border-slate-100">
              ซ่อมสะสม: <strong className="text-slate-700">{machine.repairTicketCount} ใบ</strong> (รวม ฿{formatNumber(machine.totalRepairCost, 0)})
            </p>
          </div>
        </div>

        {/* KPI 4: ค่าน้ำมันสะสม & ไซต์งาน */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500">ค่าน้ำมันสะสม & ไซต์งาน</span>
            <div className="p-1.5 bg-emerald-50 text-emerald-700 rounded-xl">
              <Fuel className="w-4 h-4" />
            </div>
          </div>

          <div className="mt-2">
            <p className="text-2xl font-black font-mono text-emerald-700">
              ฿{formatNumber(machine.totalFuelCost, 0)}
            </p>
            <p className="text-xs font-bold text-slate-900 truncate mt-0.5" title={machine.currentProject}>
              {machine.currentProject}
            </p>
            <p className="text-[10px] text-slate-500 font-medium mt-0.5 truncate">
              ผู้ดูแล: {machine.currentDriver}
            </p>
          </div>
        </div>
      </div>

      {/* 4. Subtabs: Fuel History & Repair History */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="flex border-b border-slate-200 px-4 bg-slate-50">
          <button
            onClick={() => setDetailSubTab("fuel")}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition flex items-center space-x-1.5 cursor-pointer ${
              detailSubTab === "fuel"
                ? "border-emerald-600 text-emerald-800 bg-white"
                : "border-transparent text-slate-500 hover:text-slate-900"
            }`}
          >
            <Fuel className="w-3.5 h-3.5" />
            <span>1. ประวัติการเติมน้ำมัน & อัตราสิ้นเปลือง ({machine.fuelLogs.length})</span>
          </button>

          <button
            onClick={() => setDetailSubTab("maintenance")}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition flex items-center space-x-1.5 cursor-pointer ${
              detailSubTab === "maintenance"
                ? "border-emerald-600 text-emerald-800 bg-white"
                : "border-transparent text-slate-500 hover:text-slate-900"
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>2. ประวัติงานซ่อมบำรุง & รายละเอียด ({machine.machineTickets.length})</span>
          </button>
        </div>

        <div className="p-4 sm:p-5">
          {/* DETAIL TAB 1: FUEL LOGS */}
          {detailSubTab === "fuel" && (
            <div>
              {machine.fuelLogs.length === 0 ? (
                <div className="text-center py-10 text-slate-400 text-xs font-medium">
                  ไม่พบประวัติการเติมน้ำมันของเครื่องจักรนี้
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-100/80 text-slate-600 text-[11px] font-bold border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2.5">วันที่</th>
                        <th className="px-3 py-2.5">โครงการ</th>
                        <th className="px-3 py-2.5">ผู้เบิก</th>
                        <th className="px-3 py-2.5">ชนิดน้ำมัน</th>
                        <th className="px-3 py-2.5 text-right">จำนวน (ลิตร)</th>
                        <th className="px-3 py-2.5 text-right">มูลค่า (บาท)</th>
                        <th className="px-3 py-2.5 text-right">เลขไมล์/ชม.</th>
                        <th className="px-3 py-2.5 text-right">ระยะวิ่ง/ทำงาน</th>
                        <th className="px-3 py-2.5 text-center">อัตราสิ้นเปลือง (KM/L & L/Hr)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                      {machine.fuelLogs.map((log, idx) => (
                        <tr key={`log-${log.id || idx}`} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{formatDateTh(log.date)}</td>
                          <td className="px-3 py-2 text-slate-800 font-bold whitespace-nowrap">{log.project}</td>
                          <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{log.driver}</td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span className="bg-emerald-50 text-emerald-800 text-[10px] font-bold px-1.5 py-0.5 rounded border border-emerald-200">
                              {log.fuelName}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold">{formatNumber(log.liters, 2)}</td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700">
                            ฿{formatNumber(log.cost, 2)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-slate-600">
                            {log.odometer ? log.odometer.toLocaleString() : "-"}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-blue-700 font-bold">
                            {log.deltaKm > 0
                              ? `+${log.deltaKm.toLocaleString()} ${machine.isHeavyMachine ? "ชม." : "กม."}`
                              : "-"}
                          </td>
                          <td className="px-3 py-2 text-center">
                            {log.kmPerLiter ? (
                              <div className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                                <span className="font-bold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                                  {log.kmPerLiter.toFixed(2)} KM/L
                                </span>
                                {log.litersPerHour && (
                                  <span className="text-slate-500 bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200 text-[10px]">
                                    {log.litersPerHour.toFixed(2)} L/Hr
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400 text-[10px]">-</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* DETAIL TAB 2: MAINTENANCE */}
          {detailSubTab === "maintenance" && (
            <div className="space-y-4">
              {/* Latest Maintenance Spotlight */}
              {machine.latestTicket && (
                <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-4">
                  <div className="flex items-center space-x-2 text-amber-900 font-bold text-xs mb-2">
                    <Wrench className="w-4 h-4 text-amber-700" />
                    <span>การซ่อมบำรุงล่าสุด: {machine.latestTicket.ticketNo}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                    <div>
                      <span className="text-slate-500 text-[11px] block">วันที่แจ้งซ่อม:</span>
                      <span className="font-bold text-slate-800">
                        {formatDateTh(machine.latestTicket.requestDate)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 text-[11px] block">อาการ/หมวดหมู่งาน:</span>
                      <span className="font-bold text-slate-800">
                        {machine.latestTicket.symptomDescription || machine.latestTicket.category}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 text-[11px] block">ผู้รับผิดชอบ/ช่าง:</span>
                      <span className="font-bold text-slate-800">
                        {machine.latestTicket.assignedMechanic || machine.latestTicket.externalVendorName || "-"}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 text-[11px] block">รวมค่าใช้จ่ายงานซ่อม:</span>
                      <span className="font-bold font-mono text-emerald-800 text-sm">
                        ฿{(parseNum(machine.latestTicket.totalCost) || 0).toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {machine.machineTickets.length === 0 ? (
                <div className="text-center py-10 text-slate-400 text-xs font-medium">
                  ไม่พบประวัติการแจ้งซ่อมของเครื่องจักรนี้ (เครื่องจักรอยู่ในสถานะสมบูรณ์พร้อมใช้งาน)
                </div>
              ) : (
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    ประวัติงานซ่อมบำรุงทั้งหมด ({machine.machineTickets.length} รายการ)
                  </h4>
                  {machine.machineTickets.map((ticket) => (
                    <div
                      key={ticket.id || ticket.ticketNo}
                      className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 hover:border-slate-300 transition"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center space-x-2">
                            <span className="font-mono font-black text-slate-900 text-xs">{ticket.ticketNo}</span>
                            <span className="text-xs text-slate-500 font-medium">
                              ({ticket.requestDate ? formatDateTh(ticket.requestDate) : "-"})
                            </span>
                          </div>
                          <p className="text-xs font-bold text-slate-800 mt-1">
                            {ticket.symptomDescription || ticket.category}
                          </p>
                        </div>

                        <span
                          className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                            ticket.status === "เสร็จสิ้น"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : ticket.status === "กำลังซ่อม" || ticket.status === "รออะไหล่"
                              ? "bg-blue-50 text-blue-700 border border-blue-200"
                              : "bg-amber-50 text-amber-800 border border-amber-200"
                          }`}
                        >
                          {ticket.status}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between text-xs text-slate-600 pt-2 border-t border-slate-200">
                        <span>ผู้รับผิดชอบ: {ticket.assignedMechanic || ticket.externalVendorName || "-"}</span>
                        <span className="font-mono font-bold text-slate-900">
                          รวมค่าใช้จ่าย: ฿{(parseNum(ticket.totalCost) || 0).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
