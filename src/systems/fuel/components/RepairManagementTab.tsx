/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from "react";
import {
  Wrench,
  Plus,
  Search,
  Clock,
  AlertTriangle,
  FileText,
  Printer,
  TrendingUp,
  Truck,
  Car,
  DollarSign,
  Trash2,
  ChevronDown,
  X,
  Layers,
  CheckCircle2,
  Calendar,
  Sparkles,
  ExternalLink,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  RepairTicket,
  Vehicle,
  Driver,
  Project,
  SparePart,
  Mechanic,
  PMScheduleItem,
  WorkOrderStatus,
  Merchant,
  User,
  RepairBudgetConfig,
} from "../types";
import RepairRequestModal from "./RepairRequestModal";
import WorkOrderModal from "./WorkOrderModal";
import WorkOrderSlipModal from "./WorkOrderSlipModal";
import {
  useProcurementPrStatusMap,
  useRepairAndPartsBillingMap,
} from "../../../integrations/repairToProcurement";

interface RepairManagementTabProps {
  repairTickets: RepairTicket[];
  spareParts: SparePart[];
  pmSchedules: PMScheduleItem[];
  mechanics: Mechanic[];
  vehicles: Vehicle[];
  drivers: Driver[];
  projects: Project[];
  merchants?: Merchant[];
  currentUser: string;
  currentUserRole?: User["Role"];
  repairBudgetConfig?: RepairBudgetConfig;
  onAddRepairTicket: (ticket: RepairTicket) => void;
  onUpdateRepairTicket: (ticket: RepairTicket) => void;
  onDeleteRepairTicket: (ticketId: string) => void;
  onCreatePrFromWorkOrder?: (
    ticket: RepairTicket,
    items: Array<{ itemCode: string; description: string; unit: string; requestedQty: number }>,
    suggestedSupplier?: string
  ) => void;
  onOpenFinance?: (target?: { handoffId?: string; dbmId?: string }) => void;
  onOpenProcurementBilling?: (target?: {
    projectName?: string;
    billingDocId?: string;
    docId?: string;
    section?: "pr" | "po" | "billing_vr";
    billingTrack?: "concrete" | "general" | "stone_material" | "fuel";
  }) => void;
  onTriggerToast: (title: string, desc: string, type?: "success" | "error") => void;
}

const STATUS_PILLS: { label: string; status: WorkOrderStatus | "ทั้งหมด" }[] = [
  { label: "ทั้งหมด", status: "ทั้งหมด" },
  { label: "รอตรวจสอบ", status: "รอตรวจสอบ" },
  { label: "อนุมัติแล้ว", status: "อนุมัติแล้ว" },
  { label: "กำลังซ่อม", status: "กำลังซ่อม" },
  { label: "รออะไหล่", status: "รออะไหล่" },
  { label: "เสร็จสิ้น", status: "เสร็จสิ้น" },
  { label: "ยกเลิก", status: "ยกเลิก" },
];

export default function RepairManagementTab({
  repairTickets = [],
  spareParts = [],
  pmSchedules = [],
  mechanics = [],
  vehicles = [],
  drivers = [],
  projects = [],
  merchants = [],
  currentUser,
  currentUserRole,
  repairBudgetConfig,
  onAddRepairTicket,
  onUpdateRepairTicket,
  onDeleteRepairTicket,
  onCreatePrFromWorkOrder,
  onOpenFinance,
  onOpenProcurementBilling,
  onTriggerToast,
}: RepairManagementTabProps) {
  const prStatusMap = useProcurementPrStatusMap();
  const billingMap = useRepairAndPartsBillingMap();
  // Main Sub-view Navigation
  const [activeSection, setActiveSection] = useState<"tickets" | "pm" | "history" | "analytics">("tickets");

  // Filters for Tickets
  const [selectedStatus, setSelectedStatus] = useState<WorkOrderStatus | "ทั้งหมด">("ทั้งหมด");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ทั้งหมด");
  const [selectedPriority, setSelectedPriority] = useState<string>("ทั้งหมด");

  // Selected Vehicle for Maintenance History Timeline
  const [selectedHistoryVehicle, setSelectedHistoryVehicle] = useState<string>(
    vehicles[0]?.["ทะเบียน/รหัสเครื่องจักร"] || ""
  );

  // PM Schedule Filter
  const [pmStatusFilter, setPmStatusFilter] = useState<"ทั้งหมด" | "overdue" | "due_soon" | "good">("ทั้งหมด");

  // Modals state
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [requestModalInitialPlate, setRequestModalInitialPlate] = useState("");
  const [selectedTicketForWorkOrder, setSelectedTicketForWorkOrder] = useState<RepairTicket | null>(null);
  const [selectedTicketForSlip, setSelectedTicketForSlip] = useState<RepairTicket | null>(null);

  // Filtered Tickets
  const filteredTickets = useMemo(() => {
    return repairTickets.filter((t) => {
      if (selectedStatus !== "ทั้งหมด" && t.status !== selectedStatus) return false;
      if (selectedCategory !== "ทั้งหมด" && t.category !== selectedCategory) return false;
      if (selectedPriority !== "ทั้งหมด" && t.urgency !== selectedPriority) return false;
      if (searchTerm.trim() !== "") {
        const query = searchTerm.toLowerCase();
        const matchPlate = (t.vehiclePlate || "").toLowerCase().includes(query);
        const matchNo = (t.workOrderNo || t.ticketNo || t.id || "").toLowerCase().includes(query);
        const matchDriver = (t.driverName || "").toLowerCase().includes(query);
        const matchDesc = (t.symptomDescription || "").toLowerCase().includes(query);
        const matchMech = (t.assignedMechanic || "").toLowerCase().includes(query);
        const matchProj = (t.project || t.location || "").toLowerCase().includes(query);
        if (!matchPlate && !matchNo && !matchDriver && !matchDesc && !matchMech && !matchProj) return false;
      }
      return true;
    });
  }, [repairTickets, selectedStatus, selectedCategory, selectedPriority, searchTerm]);

  // Status Counts
  const counts = useMemo(() => {
    const map: Record<string, number> = { ทั้งหมด: repairTickets.length };
    repairTickets.forEach((t) => {
      map[t.status] = (map[t.status] || 0) + 1;
    });
    return map;
  }, [repairTickets]);

  // Overall Financials
  const totalMaintenanceCost = useMemo(() => {
    return repairTickets.reduce((sum, t) => sum + (Number(t.totalCost) || 0), 0);
  }, [repairTickets]);

  const totalPartsCost = useMemo(() => {
    return repairTickets.reduce((sum, t) => sum + (Number(t.partsCost) || 0), 0);
  }, [repairTickets]);

  const totalLaborCost = useMemo(() => {
    return repairTickets.reduce((sum, t) => sum + (Number(t.laborCost) || 0), 0);
  }, [repairTickets]);

  // PM Stats
  const pmOverdueCount = useMemo(() => pmSchedules.filter((p) => p.status === "overdue").length, [pmSchedules]);
  const pmDueSoonCount = useMemo(() => pmSchedules.filter((p) => p.status === "due_soon").length, [pmSchedules]);

  // Handle New Ticket Submit
  const handleCreateRequest = (ticket: RepairTicket) => {
    onAddRepairTicket(ticket);
    setShowRequestModal(false);
    onTriggerToast("แจ้งซ่อมสำเร็จ", `เปิดใบแจ้งซ่อมเลขที่ ${ticket.ticketNo} เรียบร้อยแล้ว`, "success");
  };

  // Handle Work Order Approval
  const handleApproveWorkOrder = (updated: RepairTicket) => {
    onUpdateRepairTicket(updated);
    setSelectedTicketForWorkOrder(null);
    if (updated.budgetApprovalStatus === "PENDING_BUDGET") {
      onTriggerToast(
        "ส่งขออนุมัติงบผู้บริหารแล้ว",
        `ใบสั่งซ่อม ${updated.workOrderNo} รอผู้ดูแลระบบสูงสุดอนุมัติงบประมาณ`,
        "success"
      );
      return;
    }
    if (updated.budgetApprovalStatus === "REJECTED_BUDGET") {
      onTriggerToast(
        "บันทึกไม่อนุมัติงบซ่อม",
        `ใบสั่งซ่อม ${updated.workOrderNo}: ${updated.budgetRejectedReason || "ไม่อนุมัติงบ"}`,
        "error"
      );
      return;
    }
    onTriggerToast("อนุมัติเปิดใบสั่งซ่อมสำเร็จ", `ใบสั่งซ่อม ${updated.workOrderNo} สถานะ: อนุมัติแล้ว`, "success");
  };

  const activeWorkOrderTicket = useMemo(() => {
    if (!selectedTicketForWorkOrder) return null;
    return (
      repairTickets.find((r) => r.id === selectedTicketForWorkOrder.id) ||
      selectedTicketForWorkOrder
    );
  }, [selectedTicketForWorkOrder, repairTickets]);

  // Handle Work Order Progress Update
  const handleSaveProgress = (updated: RepairTicket) => {
    onUpdateRepairTicket(updated);
    setSelectedTicketForWorkOrder(null);
    onTriggerToast("บันทึกความคืบหน้าสำเร็จ", `อัปเดตงานซ่อม ${updated.workOrderNo} และตัดสต็อกอะไหล่แล้ว`, "success");
  };

  // Handle Work Order Closeout
  const handleCloseWorkOrder = (updated: RepairTicket) => {
    onUpdateRepairTicket(updated);
    setSelectedTicketForWorkOrder(null);
    onTriggerToast("ปิดงานซ่อมสมบูรณ์", `บันทึกประวัติเข้าสมุดรถ ${updated.vehiclePlate} เรียบร้อยแล้ว`, "success");
  };

  // Quick PM Creation trigger
  const handleQuickCreatePM = (pm: PMScheduleItem) => {
    setRequestModalInitialPlate(pm.vehiclePlate);
    setShowRequestModal(true);
  };

  // Analytics Data Preparations
  const categoryChartData = useMemo(() => {
    const map = new Map<string, { category: string; count: number; cost: number }>();
    repairTickets.forEach((t) => {
      const cat = t.category || "อื่นๆ";
      const existing = map.get(cat) || { category: cat, count: 0, cost: 0 };
      existing.count += 1;
      existing.cost += Number(t.totalCost) || 0;
      map.set(cat, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.cost - a.cost);
  }, [repairTickets]);

  const vehicleCostChartData = useMemo(() => {
    const map = new Map<string, { vehiclePlate: string; cost: number; count: number }>();
    repairTickets.forEach((t) => {
      const v = t.vehiclePlate;
      if (!v) return;
      const existing = map.get(v) || { vehiclePlate: v, cost: 0, count: 0 };
      existing.cost += Number(t.totalCost) || 0;
      existing.count += 1;
      map.set(v, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.cost - a.cost).slice(0, 8);
  }, [repairTickets]);

  // Filtered PM items
  const filteredPM = useMemo(() => {
    return pmSchedules.filter((p) => {
      if (pmStatusFilter !== "ทั้งหมด" && p.status !== pmStatusFilter) return false;
      return true;
    });
  }, [pmSchedules, pmStatusFilter]);

  // Selected Vehicle Timeline
  const vehicleHistoryTimeline = useMemo(() => {
    if (!selectedHistoryVehicle) return [];
    return repairTickets
      .filter((t) => t.vehiclePlate === selectedHistoryVehicle)
      .sort((a, b) => new Date(b.requestDate).getTime() - new Date(a.requestDate).getTime());
  }, [repairTickets, selectedHistoryVehicle]);

  const vehicleLifetimeCost = useMemo(() => {
    return vehicleHistoryTimeline.reduce((sum, t) => sum + (Number(t.totalCost) || 0), 0);
  }, [vehicleHistoryTimeline]);

  const hasActiveFilters =
    searchTerm !== "" ||
    selectedStatus !== "ทั้งหมด" ||
    selectedCategory !== "ทั้งหมด" ||
    selectedPriority !== "ทั้งหมด";

  const clearAllFilters = () => {
    setSearchTerm("");
    setSelectedStatus("ทั้งหมด");
    setSelectedCategory("ทั้งหมด");
    setSelectedPriority("ทั้งหมด");
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* 1. Header Bar: สะอาด โปร่ง ชัดเจน (Clean Modern Header) */}
      <div className="bg-white px-5 py-4 sm:py-5 rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
            <Wrench className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                แจ้งซ่อม & บำรุงรักษาเครื่องจักร (PM)
              </h2>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              ศูนย์รวมคำขอแจ้งซ่อม เปิดใบสั่งซ่อม ตัดสต็อกอะไหล่ และคำนวณรอบเช็กระยะเครื่องจักร
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
          <button
            type="button"
            onClick={() => {
              setRequestModalInitialPlate("");
              setShowRequestModal(true);
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center space-x-2 bg-amber-500 hover:bg-amber-600 active:scale-[0.98] text-slate-950 px-4 py-2 rounded-xl text-xs font-bold shadow-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4 text-slate-950" />
            <span>+ แจ้งซ่อมออนไลน์</span>
          </button>
        </div>
      </div>

      {/* 2. สรุปสถิติ 4 การ์ดแบบโมเดิร์น สบายตา (Modern Light KPI Cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* รอตรวจสอบ / รออนุมัติ */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">รอตรวจสอบ / อนุมัติ</span>
            <div className="flex items-baseline space-x-1.5 mt-0.5">
              <span className="text-xl font-bold font-mono text-amber-600">
                {counts["รอตรวจสอบ"] || 0}
              </span>
              <span className="text-xs text-slate-400 font-medium">รายการ</span>
            </div>
            <span className="text-[10px] text-amber-600 font-medium">รอเปิดใบสั่งซ่อม</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        {/* กำลังซ่อม */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">กำลังดำเนินการซ่อม</span>
            <div className="flex items-baseline space-x-1.5 mt-0.5">
              <span className="text-xl font-bold font-mono text-blue-600">
                {counts["กำลังซ่อม"] || 0}
              </span>
              <span className="text-xs text-slate-400 font-medium">คัน/งาน</span>
            </div>
            <span className="text-[10px] text-blue-600 font-medium">
              รออะไหล่ {counts["รออะไหล่"] || 0} รายการ
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
            <Wrench className="w-5 h-5" />
          </div>
        </div>

        {/* เตือนรอบ PM */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">เตือนเช็กระยะ PM</span>
            <div className="flex items-baseline space-x-1.5 mt-0.5">
              <span className="text-xl font-bold font-mono text-rose-600">
                {pmOverdueCount + pmDueSoonCount}
              </span>
              <span className="text-xs text-slate-400 font-medium">รายการ</span>
            </div>
            <span className="text-[10px] text-rose-600 font-medium">
              {pmOverdueCount > 0 ? `เกินกำหนด ${pmOverdueCount} คัน` : "ไม่มีค้างกำหนด"}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        {/* ค่าซ่อมสะสมรวม */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">ค่าซ่อมบำรุงสะสมรวม</span>
            <div className="flex items-baseline space-x-1.5 mt-0.5">
              <span className="text-xl font-bold font-mono text-emerald-600">
                ฿{Number(totalMaintenanceCost).toLocaleString()}
              </span>
            </div>
            <span className="text-[10px] text-emerald-600 font-medium">
              อะไหล่ ฿{Number(totalPartsCost).toLocaleString()}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 3. Sub-Navigation Tabs & Controls Box (กล่องแท็บและค้นหาแบบสะอาดตา) */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
        {/* Navigation Sub-Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveSection("tickets")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center space-x-1.5 ${
                activeSection === "tickets"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileText className="w-3.5 h-3.5 text-blue-600" />
              <span>ใบแจ้งซ่อม & งานซ่อม ({repairTickets.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection("pm")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center space-x-1.5 ${
                activeSection === "pm"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              <span>ตรวจเช็กตามระยะ PM</span>
              {pmOverdueCount > 0 && (
                <span className="bg-rose-500 text-white text-[10px] px-1.5 py-0.2 rounded-full font-mono">
                  {pmOverdueCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveSection("history")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center space-x-1.5 ${
                activeSection === "history"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Truck className="w-3.5 h-3.5 text-emerald-600" />
              <span>ประวัติแยกรายคัน</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection("analytics")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center space-x-1.5 ${
                activeSection === "analytics"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 text-purple-600" />
              <span>วิเคราะห์ค่าใช้จ่าย</span>
            </button>
          </div>

          {activeSection === "tickets" && hasActiveFilters && (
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

        {/* Filters for Tickets section */}
        {activeSection === "tickets" && (
          <div className="space-y-3">
            {/* Status Pills */}
            <div className="flex items-center space-x-1.5 overflow-x-auto pb-1">
              {STATUS_PILLS.map((pill) => {
                const isActive = selectedStatus === pill.status;
                const count = counts[pill.status] || (pill.status === "ทั้งหมด" ? repairTickets.length : 0);

                return (
                  <button
                    key={pill.status}
                    type="button"
                    onClick={() => setSelectedStatus(pill.status)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer flex items-center space-x-1.5 ${
                      isActive
                        ? "bg-slate-900 text-white shadow-2xs"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    <span>{pill.label}</span>
                    <span
                      className={`text-[10px] font-mono px-1 rounded ${
                        isActive ? "bg-white/20 text-white" : "bg-black/10 text-slate-700"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Search & Select Grid */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              {/* Main Search Input */}
              <div className="md:col-span-6 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="ค้นหาทะเบียน, เลขที่ใบซ่อม, ผู้แจ้ง, ช่าง หรืออาการเสีย..."
                  className="w-full bg-slate-50 border border-slate-200 text-slate-800 rounded-xl pl-10 pr-8 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white transition"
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

              {/* Category Select */}
              <div className="md:col-span-3 relative">
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="w-full appearance-none bg-slate-50 border border-slate-200 text-slate-700 rounded-xl px-3 py-2 pr-8 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white transition cursor-pointer"
                >
                  <option value="ทั้งหมด">ทุกหมวดหมู่อาการ</option>
                  <option value="ระบบเครื่องยนต์">ระบบเครื่องยนต์</option>
                  <option value="ระบบเบรก">ระบบเบรก</option>
                  <option value="ระบบส่งกำลัง/เกียร์">ระบบส่งกำลัง/เกียร์</option>
                  <option value="ระบบช่วงล่าง/พวงมาลัย">ระบบช่วงล่าง/พวงมาลัย</option>
                  <option value="ระบบไฟฟ้า/แบตเตอรี่">ระบบไฟฟ้า/แบตเตอรี่</option>
                  <option value="ยาง/ล้อ">ยาง/ล้อ</option>
                  <option value="ระบบไฮดรอลิก">ระบบไฮดรอลิก</option>
                  <option value="เช็กระยะ/PM">เช็กระยะ/PM</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-3 pointer-events-none" />
              </div>

              {/* Priority Select */}
              <div className="md:col-span-3 relative">
                <select
                  value={selectedPriority}
                  onChange={(e) => setSelectedPriority(e.target.value)}
                  className="w-full appearance-none bg-slate-50 border border-slate-200 text-slate-700 rounded-xl px-3 py-2 pr-8 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white transition cursor-pointer"
                >
                  <option value="ทั้งหมด">ทุกระดับความเร่งด่วน</option>
                  <option value="ฉุกเฉิน">🚨 ฉุกเฉิน</option>
                  <option value="ด่วน">⚡ ด่วน</option>
                  <option value="ปกติ">🟢 ปกติ</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-3 pointer-events-none" />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. Sub-Section Content Panels */}

      {/* ======================================================== */}
      {/* SECTION 1: TICKETS TABLE (Clean Scannable Table) */}
      {/* ======================================================== */}
      {activeSection === "tickets" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          {filteredTickets.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/80 text-slate-600 font-bold border-b border-slate-200">
                    <th className="py-3 px-4 whitespace-nowrap">เลขที่ / วันที่</th>
                    <th className="py-3 px-4 whitespace-nowrap">ทะเบียนเครื่องจักร</th>
                    <th className="py-3 px-4">อาการเสีย & หมวดหมู่</th>
                    <th className="py-3 px-4">ผู้แจ้ง / โครงการ</th>
                    <th className="py-3 px-4 text-center">ความเร่งด่วน</th>
                    <th className="py-3 px-4 text-center">ช่างผู้รับผิดชอบ</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">ยอดรวมค่าซ่อม</th>
                    <th className="py-3 px-4 text-center">สถานะ</th>
                    <th className="py-3 px-4 text-center w-24">การจัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredTickets.map((t, idx) => {
                    const isPending = t.status === "รอตรวจสอบ";
                    const isApproved = t.status === "อนุมัติแล้ว";
                    const isRepairing = t.status === "กำลังซ่อม";
                    const isWaitingParts = t.status === "รออะไหล่";
                    const isDone = t.status === "เสร็จสิ้น";

                    return (
                      <tr key={t.id || idx} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-mono font-bold text-slate-900 block">
                            {t.workOrderNo || t.ticketNo || t.id}
                          </span>
                          <span className="text-[10px] text-slate-400 font-medium">{t.requestDate}</span>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="inline-flex items-center space-x-1.5 bg-slate-100 text-slate-800 px-2 py-0.5 rounded font-mono font-bold text-xs border border-slate-200">
                            <span>🚗</span>
                            <span>{t.vehiclePlate}</span>
                          </div>
                          {t.currentMileage && (
                            <span className="text-[10px] text-slate-400 font-mono block mt-0.5">
                              {Number(t.currentMileage).toLocaleString()} กม.
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 max-w-xs">
                          <span className="font-semibold text-amber-800 text-[11px] block">
                            {t.category}
                          </span>
                          <p className="text-slate-600 line-clamp-1 text-xs mt-0.5">
                            {t.symptomDescription}
                          </p>
                          {t.photos && t.photos.length > 0 && (
                            <span className="text-[10px] text-slate-400 font-medium inline-block mt-0.5">
                              📷 มีรูป {t.photos.length} รูป
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 max-w-[130px] truncate">
                          <span className="font-semibold text-slate-800 block truncate">
                            {t.driverName || "-"}
                          </span>
                          <span className="text-[10px] text-slate-400 block truncate">
                            {t.project || t.location || "-"}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                              t.urgency === "ฉุกเฉิน"
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : t.urgency === "ด่วน"
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : "bg-slate-100 text-slate-600 border-slate-200"
                            }`}
                          >
                            {t.urgency}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <span className="font-medium text-slate-800 block text-xs">
                            {t.assignedMechanic || "-"}
                          </span>
                          {t.targetCompletionDate && (
                            <span className="text-[10px] text-slate-400 font-mono">
                              เป้า: {t.targetCompletionDate}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right font-mono font-bold whitespace-nowrap">
                          {t.totalCost ? (
                            <span className="text-emerald-700">฿{Number(t.totalCost).toLocaleString()}</span>
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <div className="flex flex-col items-center gap-1">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                isDone
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : isRepairing
                                  ? "bg-blue-50 text-blue-700 border-blue-200"
                                  : isApproved
                                  ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                  : isWaitingParts
                                  ? "bg-purple-50 text-purple-700 border-purple-200"
                                  : isPending
                                  ? "bg-amber-50 text-amber-700 border-amber-200"
                                  : "bg-slate-100 text-slate-600 border-slate-200"
                              }`}
                            >
                              {t.status}
                            </span>
                            {t.budgetApprovalStatus === "PENDING_BUDGET" && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                รออนุมัติงบผู้บริหาร
                              </span>
                            )}
                            {t.budgetApprovalStatus === "REJECTED_BUDGET" && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                                ไม่อนุมัติงบ
                              </span>
                            )}
                            {t.linkedPrIds && t.linkedPrIds.length > 0 && (() => {
                              const lastPrId = t.linkedPrIds[t.linkedPrIds.length - 1];
                              const prInfo = prStatusMap[lastPrId];
                              const prLabel = prInfo?.linkedPoNo
                                ? `PO: ${prInfo.linkedPoNo}`
                                : `${prInfo?.prNo || t.linkedPrNos?.[t.linkedPrNos.length - 1] || "PR"} (${t.linkedPrIds.length})`;
                              return (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenProcurementBilling?.({
                                      projectName: t.project,
                                      docId: prInfo?.linkedPoId || lastPrId,
                                      section: prInfo?.linkedPoId ? "po" : "pr",
                                    })
                                  }
                                  className="inline-flex items-center space-x-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100 cursor-pointer"
                                  title="เปิดดูใบขอซื้อ/ใบสั่งซื้อในระบบจัดซื้อ"
                                >
                                  <span>{prLabel}</span>
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </button>
                              );
                            })()}
                            {(() => {
                              const extBilling = billingMap[`repair:${t.id}`];
                              if (!extBilling && !(Number(t.externalServiceCost || 0) > 0 && isDone)) return null;
                              if (extBilling?.dbmId && onOpenFinance) {
                                return (
                                  <button
                                    type="button"
                                    onClick={() => onOpenFinance({ dbmId: extBilling.dbmId })}
                                    className="inline-flex items-center space-x-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                                  >
                                    <span>{extBilling.pvNo || extBilling.dbmNo}</span>
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </button>
                                );
                              }
                              return (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenProcurementBilling?.({
                                      projectName: t.project,
                                      billingDocId: extBilling?.billingDocId,
                                      section: "billing_vr",
                                      billingTrack: "general",
                                    })
                                  }
                                  className="inline-flex items-center space-x-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 cursor-pointer"
                                >
                                  <span>{extBilling ? `${extBilling.billingDocNo}` : "รอวางบิล VR"}</span>
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </button>
                              );
                            })()}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <div className="inline-flex items-center space-x-1">
                            {/* Open / Edit Work Order */}
                            <button
                              type="button"
                              onClick={() => setSelectedTicketForWorkOrder(t)}
                              className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg font-bold text-[11px] transition cursor-pointer flex items-center space-x-1"
                              title="เปิดใบสั่งซ่อม / บันทึกงานซ่อม"
                            >
                              <Wrench className="w-3 h-3" />
                              <span>{isPending ? "อนุมัติ" : "งานซ่อม"}</span>
                            </button>

                            {/* Print Slip */}
                            <button
                              type="button"
                              onClick={() => setSelectedTicketForSlip(t)}
                              className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                              title="พิมพ์ใบสั่งซ่อม"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>

                            {/* Delete */}
                            <button
                              type="button"
                              onClick={() => {
                                if (confirm(`คุณต้องการลบรายการแจ้งซ่อม ${t.workOrderNo || t.ticketNo} หรือไม่?`)) {
                                  onDeleteRepairTicket(t.id);
                                }
                              }}
                              className="p-1 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                              title="ลบรายการ"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-12 text-center text-slate-400 text-xs">
              ไม่พบรายการแจ้งซ่อมตามตัวกรองที่เลือก
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* SECTION 2: PM SCHEDULE (Clean Modern Grid) */}
      {/* ======================================================== */}
      {activeSection === "pm" && (
        <div className="space-y-3">
          {/* Status filter bar for PM */}
          <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">ตัวกรองสถานะระยะทาง PM:</span>
            <div className="flex items-center space-x-1.5">
              {(["ทั้งหมด", "overdue", "due_soon", "good"] as const).map((filterVal) => (
                <button
                  key={filterVal}
                  type="button"
                  onClick={() => setPmStatusFilter(filterVal)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    pmStatusFilter === filterVal
                      ? "bg-slate-900 text-white shadow-2xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {filterVal === "ทั้งหมด"
                    ? "ทั้งหมด"
                    : filterVal === "overdue"
                    ? `🔴 เกินกำหนด (${pmOverdueCount})`
                    : filterVal === "due_soon"
                    ? `🟡 ใกล้ถึงกำหนด (${pmDueSoonCount})`
                    : "🟢 ปกติ"}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredPM.map((pm) => {
              const isOverdue = pm.status === "overdue";
              const isDueSoon = pm.status === "due_soon";

              return (
                <div
                  key={pm.id}
                  className={`p-4 rounded-2xl border bg-white shadow-2xs space-y-3 transition ${
                    isOverdue
                      ? "border-rose-300 ring-1 ring-rose-200"
                      : isDueSoon
                      ? "border-amber-300 ring-1 ring-amber-200"
                      : "border-slate-200"
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="font-mono font-bold text-xs text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                        🚗 {pm.vehiclePlate}
                      </span>
                      <h4 className="text-xs font-bold text-slate-800 mt-1.5">{pm.taskName}</h4>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                        isOverdue
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : isDueSoon
                          ? "bg-amber-50 text-amber-700 border-amber-200"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200"
                      }`}
                    >
                      {isOverdue ? "เกินกำหนดแล้ว" : isDueSoon ? "ใกล้ถึงกำหนด" : "สถานะปกติ"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs p-2.5 bg-slate-50 rounded-xl border border-slate-150">
                    <div>
                      <span className="text-[10px] text-slate-400 block">เช็กล่าสุดเมื่อ:</span>
                      <span className="font-semibold text-slate-700">
                        {Number(pm.lastServiceKm).toLocaleString()} กม.
                      </span>
                      <span className="text-[10px] text-slate-400 block">{pm.lastServiceDate}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">รอบต่อไป:</span>
                      <span className="font-bold text-amber-700 font-mono">
                        {Number(pm.nextDueKm).toLocaleString()} กม.
                      </span>
                      <span className="text-[10px] text-slate-400 block">{pm.nextDueDate}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleQuickCreatePM(pm)}
                    className="w-full py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-xl text-xs font-bold transition cursor-pointer flex items-center justify-center space-x-1.5"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    <span>เปิดใบแจ้งซ่อมเช็กระยะ</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* SECTION 3: VEHICLE HISTORY TIMELINE */}
      {/* ======================================================== */}
      {activeSection === "history" && (
        <div className="space-y-4">
          {/* Vehicle Selector */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 bg-slate-100 text-slate-600 rounded-xl border border-slate-200">
                <Truck className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] font-semibold text-slate-500 block">เลือกทะเบียนรถเพื่อดูสมุดประวัติ</span>
                <select
                  value={selectedHistoryVehicle}
                  onChange={(e) => setSelectedHistoryVehicle(e.target.value)}
                  className="text-xs font-bold px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                >
                  {vehicles.map((v, idx) => (
                    <option key={idx} value={v["ทะเบียน/รหัสเครื่องจักร"]}>
                      {v["ทะเบียน/รหัสเครื่องจักร"]} {v.ประเภทรถ || v.ยี่ห้อ ? `(${v.ยี่ห้อ || ""} ${v.ประเภทรถ || ""})`.trim() : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center space-x-3 text-xs">
              <div className="bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
                <span className="text-slate-400 text-[10px] block">จำนวนครั้งที่ซ่อม:</span>
                <span className="font-bold text-slate-900">{vehicleHistoryTimeline.length} ครั้ง</span>
              </div>
              <div className="bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
                <span className="text-emerald-700 text-[10px] block font-medium">ค่าซ่อมสะสมตลอดอายุ:</span>
                <span className="font-bold text-emerald-800 font-mono">
                  ฿{vehicleLifetimeCost.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Timeline View */}
          {vehicleHistoryTimeline.length > 0 ? (
            <div className="relative pl-6 sm:pl-8 border-l-2 border-slate-200 ml-3 space-y-4">
              {vehicleHistoryTimeline.map((t) => (
                <div key={t.id} className="relative group">
                  <div className="absolute -left-[31px] sm:-left-[39px] top-2 w-3.5 h-3.5 rounded-full bg-amber-500 border-2 border-white shadow-2xs"></div>

                  <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-2.5 hover:border-amber-300 transition">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <div className="flex items-center space-x-2">
                        <span className="font-mono font-bold text-xs text-amber-900 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                          {t.workOrderNo || t.ticketNo}
                        </span>
                        <span className="text-xs font-semibold text-slate-800">{t.requestDate}</span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          (ไมล์: {Number(t.completionOdometer || t.currentMileage).toLocaleString()} กม.)
                        </span>
                      </div>

                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                          ฿{Number(t.totalCost || 0).toLocaleString()}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedTicketForSlip(t)}
                          className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition cursor-pointer"
                          title="พิมพ์ใบสั่งซ่อม"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-[10px] text-slate-400 block">อาการเสีย:</span>
                        <p className="font-semibold text-slate-800">{t.symptomDescription}</p>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">งานที่ทำ & ช่าง:</span>
                        <p className="text-slate-700">
                          {t.repairActionTaken || "ซ่อมบำรุงตามใบสั่งซ่อม"} (ช่าง: {t.assignedMechanic || "-"})
                        </p>
                      </div>
                    </div>

                    {t.usedParts && t.usedParts.length > 0 && (
                      <div className="pt-2 border-t border-slate-100">
                        <span className="text-[10px] font-semibold text-slate-400 block mb-1">อะไหล่ที่เปลี่ยน:</span>
                        <div className="flex flex-wrap gap-1">
                          {t.usedParts.map((p, pIdx) => (
                            <span
                              key={pIdx}
                              className="text-[10px] bg-slate-50 text-slate-600 font-medium px-2 py-0.5 rounded-md border border-slate-200"
                            >
                              {p.partName} x {p.quantity} {p.unit}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center space-y-2 shadow-2xs">
              <Truck className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs font-bold text-slate-600">ยังไม่มีประวัติการซ่อมสำหรับรถคันนี้</p>
              <p className="text-[11px] text-slate-400">เมื่อปิดงานซ่อม ข้อมูลจะถูกบันทึกเข้ามาอัตโนมัติ</p>
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* SECTION 4: ANALYTICS & COST REPORTS */}
      {/* ======================================================== */}
      {activeSection === "analytics" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Category Chart */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
              <h3 className="text-xs font-bold text-slate-700 flex items-center space-x-1.5">
                <TrendingUp className="w-4 h-4 text-amber-600" />
                <span>สัดส่วนค่าใช้จ่ายตามหมวดหมู่งานซ่อม</span>
              </h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryChartData} margin={{ top: 10, right: 10, left: 10, bottom: 25 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis
                      dataKey="category"
                      angle={-20}
                      textAnchor="end"
                      tick={{ fontSize: 10, fill: "#64748b" }}
                      interval={0}
                    />
                    <YAxis tick={{ fontSize: 10, fill: "#64748b" }} />
                    <Tooltip
                      formatter={(val: any) => [`฿${Number(val).toLocaleString()}`, "ยอดค่าใช้จ่าย"]}
                      contentStyle={{ borderRadius: "12px", fontSize: "11px" }}
                    />
                    <Bar dataKey="cost" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Top Spending Vehicles */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
              <h3 className="text-xs font-bold text-slate-700 flex items-center space-x-1.5">
                <Truck className="w-4 h-4 text-emerald-600" />
                <span>รถที่มีค่าซ่อมบำรุงสะสมสูงสุด (Top 8)</span>
              </h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={vehicleCostChartData} layout="vertical" margin={{ top: 10, right: 20, left: 30, bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                    <XAxis type="number" tick={{ fontSize: 10, fill: "#64748b" }} />
                    <YAxis dataKey="vehiclePlate" type="category" tick={{ fontSize: 11, fontWeight: "bold", fill: "#334155" }} />
                    <Tooltip
                      formatter={(val: any) => [`฿${Number(val).toLocaleString()}`, "ค่าซ่อมสะสม"]}
                      contentStyle={{ borderRadius: "12px", fontSize: "11px" }}
                    />
                    <Bar dataKey="cost" fill="#10b981" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Cost Composition Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-[11px] text-slate-500 font-semibold block">ค่าอะไหล่ & วัสดุ</span>
              <span className="text-lg font-bold text-emerald-600 font-mono mt-0.5 block">
                ฿{totalPartsCost.toLocaleString()}
              </span>
              <span className="text-[10px] text-slate-400">
                สัดส่วน {totalMaintenanceCost ? Math.round((totalPartsCost / totalMaintenanceCost) * 100) : 0}% ของค่าใช้จ่ายรวม
              </span>
            </div>

            <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-[11px] text-slate-500 font-semibold block">ค่าแรงช่างในศูนย์</span>
              <span className="text-lg font-bold text-blue-600 font-mono mt-0.5 block">
                ฿{totalLaborCost.toLocaleString()}
              </span>
              <span className="text-[10px] text-slate-400">
                สัดส่วน {totalMaintenanceCost ? Math.round((totalLaborCost / totalMaintenanceCost) * 100) : 0}% ของค่าใช้จ่ายรวม
              </span>
            </div>

            <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-[11px] text-slate-500 font-semibold block">ค่าบริการอู่ภายนอก</span>
              <span className="text-lg font-bold text-purple-600 font-mono mt-0.5 block">
                ฿{(totalMaintenanceCost - totalPartsCost - totalLaborCost).toLocaleString()}
              </span>
              <span className="text-[10px] text-slate-400">บริการเฉพาะทางภายนอก</span>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {showRequestModal && (
        <RepairRequestModal
          show={showRequestModal}
          onClose={() => setShowRequestModal(false)}
          onSubmit={handleCreateRequest}
          vehicles={vehicles}
          drivers={drivers}
          projects={projects}
          currentUser={currentUser}
          initialVehiclePlate={requestModalInitialPlate}
        />
      )}

      {activeWorkOrderTicket && (
        <WorkOrderModal
          show={!!activeWorkOrderTicket}
          onClose={() => setSelectedTicketForWorkOrder(null)}
          ticket={activeWorkOrderTicket}
          spareParts={spareParts}
          mechanics={mechanics}
          merchants={merchants}
          currentUser={currentUser}
          currentUserRole={currentUserRole}
          repairBudgetConfig={repairBudgetConfig}
          onApproveWorkOrder={handleApproveWorkOrder}
          onSaveWorkOrderProgress={handleSaveProgress}
          onCloseWorkOrder={handleCloseWorkOrder}
          onCreatePrFromWorkOrder={onCreatePrFromWorkOrder}
          onOpenFinance={onOpenFinance}
          onOpenProcurementBilling={onOpenProcurementBilling}
          onTriggerToast={onTriggerToast}
        />
      )}

      {selectedTicketForSlip && (
        <WorkOrderSlipModal
          show={!!selectedTicketForSlip}
          onClose={() => setSelectedTicketForSlip(null)}
          ticket={selectedTicketForSlip}
        />
      )}

    </div>
  );
}
