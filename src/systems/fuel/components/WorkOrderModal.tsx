/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Wrench,
  CheckCircle2,
  AlertCircle,
  Package,
  Plus,
  Trash2,
  DollarSign,
  UserCheck,
  Calendar,
  Camera,
  Upload,
  FileCheck,
  Truck,
  Layers,
  ChevronRight,
  ShieldCheck,
  ExternalLink,
  ShoppingCart,
  AlertTriangle,
  XCircle,
} from "lucide-react";
import {
  RepairTicket,
  SparePart,
  Mechanic,
  UsedPartItem,
  WorkOrderStatus,
  Merchant,
  User,
  RepairBudgetConfig,
} from "../types";
import { fileToDataUrl } from "../utils/fileToDataUrl";
import {
  useProcurementPrStatusMap,
  useRepairAndPartsBillingMap,
} from "../../../integrations/repairToProcurement";

interface WorkOrderModalProps {
  show: boolean;
  onClose: () => void;
  ticket: RepairTicket;
  spareParts: SparePart[];
  mechanics: Mechanic[];
  merchants?: Merchant[];
  currentUser: string;
  currentUserRole?: User["Role"];
  repairBudgetConfig?: RepairBudgetConfig;
  onApproveWorkOrder: (updatedTicket: RepairTicket) => void;
  onSaveWorkOrderProgress: (updatedTicket: RepairTicket) => void;
  onCloseWorkOrder: (updatedTicket: RepairTicket) => void;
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

export default function WorkOrderModal({
  show,
  onClose,
  ticket,
  spareParts,
  mechanics,
  merchants = [],
  currentUser,
  currentUserRole,
  repairBudgetConfig,
  onApproveWorkOrder,
  onSaveWorkOrderProgress,
  onCloseWorkOrder,
  onCreatePrFromWorkOrder,
  onOpenFinance,
  onOpenProcurementBilling,
  onTriggerToast,
}: WorkOrderModalProps) {
  const prStatusMap = useProcurementPrStatusMap();
  const billingMap = useRepairAndPartsBillingMap();
  const ticketBilling = billingMap[`repair:${ticket.id}`];

  // Tabs for Manager / Technician / Closeout
  const [activeTab, setActiveTab] = useState<"approve" | "maintenance" | "closeout">(
    ticket.status === "รอตรวจสอบ" ? "approve" : ticket.status === "เสร็จสิ้น" ? "closeout" : "maintenance"
  );

  // Approval Form State
  const [workOrderNo, setWorkOrderNo] = useState(
    ticket.workOrderNo || `WO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`
  );
  const [repairType, setRepairType] = useState<RepairTicket["repairType"]>(
    ticket.repairType || (ticket.urgency === "ฉุกเฉิน" ? "ซ่อมฉุกเฉิน (Breakdown)" : "ซ่อมทั่วไป (General)")
  );
  const [assignedMechanic, setAssignedMechanic] = useState(ticket.assignedMechanic || mechanics[0]?.name || "");
  const [targetCompletionDate, setTargetCompletionDate] = useState(
    ticket.targetCompletionDate || new Date(Date.now() + 86400000).toISOString().split("T")[0]
  );
  const [estimatedCost, setEstimatedCost] = useState(ticket.estimatedCost || 0);
  const [showRejectInput, setShowRejectInput] = useState(false);
  const [budgetRejectReason, setBudgetRejectReason] = useState(ticket.budgetRejectedReason || "");

  // Maintenance & Parts State
  const [usedParts, setUsedParts] = useState<UsedPartItem[]>(ticket.usedParts || []);
  const [selectedPartId, setSelectedPartId] = useState("");
  const [selectedPartQty, setSelectedPartQty] = useState(1);
  const [repairActionTaken, setRepairActionTaken] = useState(ticket.repairActionTaken || "");
  const [laborCost, setLaborCost] = useState(ticket.laborCost || 0);
  const [externalServiceCost, setExternalServiceCost] = useState(ticket.externalServiceCost || 0);
  const [externalVendorName, setExternalVendorName] = useState(ticket.externalVendorName || "");
  const [externalPoNo, setExternalPoNo] = useState(ticket.externalPoNo || "");
  const [repairPhotosAfter, setRepairPhotosAfter] = useState<string[]>(ticket.repairPhotosAfter || []);
  const [status, setStatus] = useState<WorkOrderStatus>(ticket.status);

  // Inline PR Request State
  const [showPrComposer, setShowPrComposer] = useState(false);
  const [prPartId, setPrPartId] = useState("");
  const [prCustomItemName, setPrCustomItemName] = useState("");
  const [prQty, setPrQty] = useState(1);
  const [prUnit, setPrUnit] = useState("ชิ้น");
  const [prSupplier, setPrSupplier] = useState(ticket.externalVendorName || "");

  // Closeout State
  const [completionOdometer, setCompletionOdometer] = useState(
    ticket.completionOdometer || ticket.currentMileage || 0
  );
  const [inspectionPassed, setInspectionPassed] = useState(true);

  if (!show) return null;

  const standardLimit = repairBudgetConfig?.standardApprovalLimit ?? 10000;
  const requireExecutive = repairBudgetConfig?.requireExecutiveAboveLimit ?? true;
  const requirePoForExternal = repairBudgetConfig?.requirePoForExternalService ?? true;
  const isExecutive = !currentUserRole || currentUserRole === "ผู้ดูแลระบบสูงสุด";
  const exceedsLimit = requireExecutive && Number(estimatedCost || 0) > standardLimit;
  const isBudgetPendingOrRejected =
    ticket.status === "รอตรวจสอบ" &&
    (ticket.budgetApprovalStatus === "PENDING_BUDGET" ||
      ticket.budgetApprovalStatus === "REJECTED_BUDGET");

  // Calculate Subtotals
  const totalPartsCost = usedParts.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const grandTotalCost = totalPartsCost + Number(laborCost || 0) + Number(externalServiceCost || 0);

  // Add Part to List
  const handleAddPart = () => {
    if (!selectedPartId) {
      onTriggerToast("โปรดเลือกอะไหล่", "เลือกรายการอะไหล่ที่ต้องการเบิกใช้", "error");
      return;
    }
    const partObj = spareParts.find((p) => p.id === selectedPartId);
    if (!partObj) return;

    if (partObj.currentStock < selectedPartQty) {
      onTriggerToast("สต็อกไม่เพียงพอ", `คงเหลือในคลังเพียง ${partObj.currentStock} ${partObj.unit}`, "error");
      return;
    }

    const existingIdx = usedParts.findIndex((item) => item.partId === partObj.id);
    if (existingIdx !== -1) {
      const updated = [...usedParts];
      updated[existingIdx].quantity += selectedPartQty;
      updated[existingIdx].totalPrice = updated[existingIdx].quantity * updated[existingIdx].unitPrice;
      setUsedParts(updated);
    } else {
      const newItem: UsedPartItem = {
        partId: partObj.id,
        partCode: partObj.partCode,
        partName: partObj.name,
        quantity: selectedPartQty,
        unit: partObj.unit,
        unitPrice: partObj.costPrice || partObj.standardPrice || 0,
        totalPrice: selectedPartQty * (partObj.costPrice || partObj.standardPrice || 0),
      };
      setUsedParts([...usedParts, newItem]);
    }

    setSelectedPartQty(1);
    setSelectedPartId("");
  };

  const handleRemovePart = (idx: number) => {
    setUsedParts(usedParts.filter((_, i) => i !== idx));
  };

  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [uploadStatusMsg, setUploadStatusMsg] = useState<string | null>(null);

  // Upload After-Repair Photos
  const handleAfterPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploadingPhoto(true);

    try {
      setUploadStatusMsg("กำลังอ่านรูปภาพในเครื่อง...");
      const localPhotos = await Promise.all(Array.from(files, fileToDataUrl));
      setRepairPhotosAfter((prev) => [...prev, ...localPhotos]);
      setUploadStatusMsg(null);
    } catch (error) {
      setUploadStatusMsg(error instanceof Error ? error.message : "อ่านรูปภาพไม่สำเร็จ");
    } finally {
      setIsUploadingPhoto(false);
      e.target.value = "";
    }
  };

  const handleRemoveAfterPhoto = (idx: number) => {
    setRepairPhotosAfter((prev) => prev.filter((_, i) => i !== idx));
  };

  // 1. Submit Approval / Request Executive Budget / Reject Budget
  const handleApprove = () => {
    const now = new Date().toISOString();
    const isRequestingExecutive = exceedsLimit && !isExecutive;
    const updated: RepairTicket = {
      ...ticket,
      workOrderNo: workOrderNo.trim(),
      repairType: repairType,
      assignedMechanic: assignedMechanic.trim(),
      targetCompletionDate: targetCompletionDate,
      estimatedCost: Number(estimatedCost),
      externalVendorName: externalVendorName.trim() || ticket.externalVendorName,
      externalPoNo: externalPoNo.trim() || ticket.externalPoNo,
      isExternalService: repairType === "ส่งซ่อมอู่ภายนอก (Outsource)" || ticket.isExternalService,
      budgetApprovalStatus: isRequestingExecutive ? "PENDING_BUDGET" : "APPROVED_BUDGET",
      budgetApprovalLevel: exceedsLimit ? "EXECUTIVE_ADMIN" : "SITE_MANAGER",
      budgetApprovedBy: isRequestingExecutive ? undefined : currentUser || "ผู้ดูแลระบบ",
      budgetApprovedAt: isRequestingExecutive ? undefined : now,
      budgetRejectedReason: undefined,
      approvedBy: isRequestingExecutive ? ticket.approvedBy : currentUser || "ผู้จัดการฟลีท",
      approvedAt: isRequestingExecutive ? ticket.approvedAt : now,
      status: isRequestingExecutive ? "รอตรวจสอบ" : "อนุมัติแล้ว",
    };
    onApproveWorkOrder(updated);
  };

  const handleRejectBudget = () => {
    if (!budgetRejectReason.trim()) {
      onTriggerToast("โปรดระบุเหตุผล", "กรุณาระบุเหตุผลที่ไม่อนุมัติงบประมาณซ่อม", "error");
      return;
    }
    const updated: RepairTicket = {
      ...ticket,
      workOrderNo: workOrderNo.trim(),
      repairType: repairType,
      assignedMechanic: assignedMechanic.trim(),
      targetCompletionDate: targetCompletionDate,
      estimatedCost: Number(estimatedCost),
      budgetApprovalStatus: "REJECTED_BUDGET",
      budgetApprovalLevel: exceedsLimit ? "EXECUTIVE_ADMIN" : "SITE_MANAGER",
      budgetRejectedReason: budgetRejectReason.trim(),
      status: "รอตรวจสอบ",
    };
    onApproveWorkOrder(updated);
  };

  const handleSubmitPrFromModal = () => {
    if (!onCreatePrFromWorkOrder) return;
    let items: Array<{ itemCode: string; description: string; unit: string; requestedQty: number }> = [];
    if (prPartId) {
      const part = spareParts.find((p) => p.id === prPartId);
      if (part) {
        items.push({
          itemCode: part.partCode,
          description: `${part.name} (สำหรับรถ ${ticket.vehiclePlate})`,
          unit: part.unit || "ชิ้น",
          requestedQty: Math.max(1, Number(prQty) || 1),
        });
      }
    } else if (prCustomItemName.trim()) {
      items.push({
        itemCode: repairType === "ส่งซ่อมอู่ภายนอก (Outsource)" ? "EXT-REP" : "SPARE",
        description: `${prCustomItemName.trim()} (${ticket.vehiclePlate})`,
        unit: prUnit.trim() || "งาน",
        requestedQty: Math.max(1, Number(prQty) || 1),
      });
    }

    if (items.length === 0) {
      onTriggerToast("ยังไม่ได้เลือกรายการ", "โปรดเลือกอะไหล่หรือระบุรายการซ่อมภายนอกที่ต้องการขอซื้อ (PR)", "error");
      return;
    }

    onCreatePrFromWorkOrder(
      {
        ...ticket,
        workOrderNo: workOrderNo || ticket.workOrderNo,
        externalVendorName: externalVendorName.trim() || prSupplier.trim(),
      },
      items,
      (prSupplier || externalVendorName).trim()
    );
    setShowPrComposer(false);
    setPrPartId("");
    setPrCustomItemName("");
    setPrQty(1);
    setStatus("รออะไหล่");
  };

  // 2. Save Maintenance In-Progress
  const handleSaveProgress = () => {
    if (isBudgetPendingOrRejected) {
      onTriggerToast(
        "ยังไม่ผ่านอนุมัติงบซ่อม",
        "รายการนี้ยังรออนุมัติงบจากผู้บริหารสูงสุด หรือถูกตีกลับ กรุณาดำเนินการในขั้นตอนที่ 1 ก่อน",
        "error"
      );
      return;
    }
    const updated: RepairTicket = {
      ...ticket,
      workOrderNo: workOrderNo || ticket.workOrderNo,
      repairType: repairType,
      assignedMechanic: assignedMechanic,
      targetCompletionDate: targetCompletionDate,
      usedParts: usedParts,
      repairActionTaken: repairActionTaken,
      partsCost: totalPartsCost,
      laborCost: Number(laborCost),
      externalServiceCost: Number(externalServiceCost),
      externalVendorName: externalVendorName.trim(),
      externalPoNo: externalPoNo.trim(),
      isExternalService: Number(externalServiceCost) > 0 || repairType === "ส่งซ่อมอู่ภายนอก (Outsource)",
      totalCost: grandTotalCost,
      repairPhotosAfter: repairPhotosAfter,
      status: status === "รอตรวจสอบ" || status === "อนุมัติแล้ว" ? "กำลังซ่อม" : status,
    };
    onSaveWorkOrderProgress(updated);
  };

  // 3. Complete and Close Work Order
  const handleCloseTicket = () => {
    if (isBudgetPendingOrRejected) {
      onTriggerToast(
        "ยังไม่ผ่านอนุมัติงบซ่อม",
        "ไม่สามารถปิดงานได้จนกว่าจะผ่านการอนุมัติงบซ่อมในขั้นตอนที่ 1",
        "error"
      );
      return;
    }
    if (!repairActionTaken.trim()) {
      onTriggerToast("โปรดระบุงานที่ทำ", "กรุณาระบุรายละเอียดงานซ่อมที่ทำจริงก่อนปิดงาน", "error");
      return;
    }
    if (requirePoForExternal && Number(externalServiceCost || 0) > 0 && !externalPoNo.trim()) {
      onTriggerToast(
        "ต้องระบุเลขที่ PO อู่นอก",
        "ตั้งค่าระบบกำหนดให้ค่าบริการอู่นอกต้องอ้างอิงเลขที่ใบสั่งซื้อ (PO) ก่อนปิดงานและส่งวางบิล",
        "error"
      );
      return;
    }

    const now = new Date().toISOString();
    const updated: RepairTicket = {
      ...ticket,
      workOrderNo: workOrderNo || ticket.workOrderNo,
      repairType: repairType,
      assignedMechanic: assignedMechanic,
      usedParts: usedParts,
      repairActionTaken: repairActionTaken,
      partsCost: totalPartsCost,
      laborCost: Number(laborCost),
      externalServiceCost: Number(externalServiceCost),
      externalVendorName: externalVendorName.trim(),
      externalPoNo: externalPoNo.trim(),
      isExternalService: Number(externalServiceCost) > 0 || repairType === "ส่งซ่อมอู่ภายนอก (Outsource)",
      totalCost: grandTotalCost,
      repairPhotosAfter: repairPhotosAfter,
      completionOdometer: Number(completionOdometer) || ticket.currentMileage,
      closedBy: currentUser || "หัวหน้าช่าง/ผู้จัดการ",
      completedDate: now,
      closedAt: now,
      status: "เสร็จสิ้น",
    };
    onCloseWorkOrder(updated);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl overflow-hidden my-4 flex flex-col max-h-[94vh]"
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-[#002b66] to-[#0f172a] px-6 py-4 text-white flex items-center justify-between shadow-md shrink-0">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 bg-emerald-500/20 text-emerald-300 rounded-xl border border-emerald-400/30">
                <Wrench className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <h3 className="text-base sm:text-lg font-black tracking-tight">
                    ใบสั่งซ่อม & ดำเนินการซ่อม (Work Order Management)
                  </h3>
                  <span
                    className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${
                      ticket.status === "เสร็จสิ้น"
                        ? "bg-emerald-500 text-white"
                        : ticket.status === "กำลังซ่อม"
                        ? "bg-blue-500 text-white"
                        : ticket.status === "อนุมัติแล้ว"
                        ? "bg-indigo-500 text-white"
                        : "bg-amber-500 text-white"
                    }`}
                  >
                    {ticket.status}
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  ใบแจ้งเลขที่: <span className="font-bold text-amber-300">{ticket.ticketNo || ticket.id}</span> | ทะเบียน:{" "}
                  <span className="font-bold text-emerald-300">{ticket.vehiclePlate}</span> ({ticket.driverName})
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="text-white/80 hover:text-white p-2 rounded-xl hover:bg-white/10 transition cursor-pointer"
            >
              ✕
            </button>
          </div>

          {/* Stepper Tabs */}
          <div className="bg-slate-100 border-b border-slate-200 px-6 py-2 flex items-center space-x-2 shrink-0 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab("approve")}
              className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center space-x-1.5 ${
                activeTab === "approve"
                  ? "bg-white text-blue-900 shadow-sm border border-slate-200"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>1. อนุมัติ & เปิดใบสั่งซ่อม</span>
              {ticket.approvedBy && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
            </button>

            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />

            <button
              type="button"
              onClick={() => setActiveTab("maintenance")}
              className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center space-x-1.5 ${
                activeTab === "maintenance"
                  ? "bg-white text-blue-900 shadow-sm border border-slate-200"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>2. บันทึกงานซ่อม & เบิกอะไหล่</span>
              {usedParts.length > 0 && (
                <span className="bg-blue-100 text-blue-800 text-[10px] px-1.5 py-0.2 rounded-full font-bold">
                  {usedParts.length}
                </span>
              )}
            </button>

            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />

            <button
              type="button"
              onClick={() => setActiveTab("closeout")}
              className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center space-x-1.5 ${
                activeTab === "closeout"
                  ? "bg-white text-blue-900 shadow-sm border border-slate-200"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>3. สรุปค่าใช้จ่าย & ปิดงาน</span>
              {ticket.status === "เสร็จสิ้น" && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
            </button>
          </div>

          {/* Modal Content */}
          <div className="p-6 overflow-y-auto space-y-6 flex-grow max-h-[72vh]">
            {/* Quick Ticket Summary Card */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <span className="text-slate-500 font-medium block">อาการเสียที่แจ้ง:</span>
                <span className="font-bold text-slate-900">{ticket.symptomDescription}</span>
              </div>
              <div className="flex items-center space-x-4">
                <div>
                  <span className="text-slate-500 font-medium block">หมวดหมู่:</span>
                  <span className="font-bold text-blue-700">{ticket.category}</span>
                </div>
                <div>
                  <span className="text-slate-500 font-medium block">ความเร่งด่วน:</span>
                  <span
                    className={`font-black ${
                      ticket.urgency === "ฉุกเฉิน"
                        ? "text-rose-600"
                        : ticket.urgency === "ด่วน"
                        ? "text-amber-600"
                        : "text-emerald-600"
                    }`}
                  >
                    {ticket.urgency}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 font-medium block">เลขไมล์แจ้ง:</span>
                  <span className="font-bold text-slate-800">{Number(ticket.currentMileage).toLocaleString()} กม.</span>
                </div>
              </div>
            </div>

            {/* TAB 1: APPROVAL & WORK ORDER OPENING */}
            {activeTab === "approve" && (
              <div className="space-y-5">
                {ticket.budgetApprovalStatus === "REJECTED_BUDGET" && (
                  <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-900 flex items-start space-x-2.5">
                    <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-black block">งบประมาณซ่อมไม่ผ่านการอนุมัติ</span>
                      <span className="text-[11px] text-rose-700">
                        เหตุผล: {ticket.budgetRejectedReason || "-"} (สามารถปรับประมาณการงบแล้วส่งขออนุมัติใหม่ได้)
                      </span>
                    </div>
                  </div>
                )}

                {ticket.budgetApprovalStatus === "PENDING_BUDGET" && (
                  <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 flex items-start space-x-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-black block">รอผู้บริหารสูงสุดอนุมัติงบประมาณซ่อม</span>
                      <span className="text-[11px] text-amber-700">
                        ประมาณการ ฿{Number(estimatedCost || 0).toLocaleString()} เกินวงเงินมาตรฐาน ฿
                        {standardLimit.toLocaleString()}
                      </span>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">เลขที่ใบสั่งซ่อม (Work Order No.)</label>
                    <input
                      type="text"
                      value={workOrderNo}
                      onChange={(e) => setWorkOrderNo(e.target.value)}
                      className="w-full text-sm font-bold font-mono px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">ประเภทการซ่อมบำรุง</label>
                    <select
                      value={repairType}
                      onChange={(e) => setRepairType(e.target.value as any)}
                      className="w-full text-xs font-bold px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    >
                      <option value="ซ่อมทั่วไป (General)">ซ่อมทั่วไป (General Repair)</option>
                      <option value="ซ่อมฉุกเฉิน (Breakdown)">ซ่อมฉุกเฉิน (Breakdown / Accident)</option>
                      <option value="ซ่อมบำรุงตามระยะ (PM)">ซ่อมบำรุงตามระยะ (PM Routine)</option>
                      <option value="ส่งซ่อมอู่ภายนอก (Outsource)">ส่งซ่อมอู่ภายนอก (Outsource Service)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">ช่างผู้รับผิดชอบ / หัวหน้างาน</label>
                    <select
                      value={assignedMechanic}
                      onChange={(e) => setAssignedMechanic(e.target.value)}
                      className="w-full text-xs font-bold px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    >
                      {mechanics.map((m) => (
                        <option key={m.id} value={m.name}>
                          {m.name} ({m.specialty})
                        </option>
                      ))}
                      <option value="อู่ภายนอก / ศูนย์บริการ">อู่ภายนอก / ศูนย์บริการ</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">กำหนดแล้วเสร็จเป้าหมาย</label>
                    <input
                      type="date"
                      value={targetCompletionDate}
                      onChange={(e) => setTargetCompletionDate(e.target.value)}
                      className="w-full text-xs font-bold px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-bold text-slate-700">ประมาณการงบประมาณ (บาท)</label>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                          exceedsLimit
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-emerald-50 text-emerald-700 border-emerald-200"
                        }`}
                      >
                        {exceedsLimit
                          ? `เกินวงเงินมาตรฐาน ฿${standardLimit.toLocaleString()} (ต้องอนุมัติผู้บริหาร)`
                          : `อยู่ในวงเงินมาตรฐาน ≤ ฿${standardLimit.toLocaleString()}`}
                      </span>
                    </div>
                    <input
                      type="number"
                      value={estimatedCost || ""}
                      onChange={(e) => setEstimatedCost(Number(e.target.value))}
                      placeholder="0.00"
                      className="w-full text-xs font-bold px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  {repairType === "ส่งซ่อมอู่ภายนอก (Outsource)" && (
                    <>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">ชื่ออู่ภายนอก / ผู้ให้บริการ</label>
                        <input
                          type="text"
                          list="wo-merchants-list"
                          value={externalVendorName}
                          onChange={(e) => setExternalVendorName(e.target.value)}
                          placeholder="เลือกจากทะเบียนผู้ค้าหรือพิมพ์ชื่ออู่..."
                          className="w-full text-xs px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">เลขที่ใบสั่งซื้อ/จ้างอู่นอก (PO)</label>
                        <input
                          type="text"
                          value={externalPoNo}
                          onChange={(e) => setExternalPoNo(e.target.value)}
                          placeholder="เช่น PO-2026-0001 (ถ้าออกแล้ว)"
                          className="w-full text-xs font-mono px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                        />
                      </div>
                    </>
                  )}
                </div>

                {showRejectInput && isExecutive && (
                  <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl space-y-2">
                    <label className="block text-xs font-bold text-rose-900">ระบุเหตุผลที่ไม่อนุมัติงบประมาณ</label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={budgetRejectReason}
                        onChange={(e) => setBudgetRejectReason(e.target.value)}
                        placeholder="เช่น ให้ขอใบเสนอราคาเทียบเพิ่มอีก 1 เจ้า หรือเกินงบซ่อมประจำเดือน"
                        className="flex-1 text-xs px-3 py-2 bg-white border border-rose-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                      <button
                        type="button"
                        onClick={handleRejectBudget}
                        className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl cursor-pointer"
                      >
                        ยืนยันไม่อนุมัติงบ
                      </button>
                    </div>
                  </div>
                )}

                <div className="p-4 bg-blue-50 border border-blue-200 rounded-2xl flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-bold text-blue-900 block">
                      {exceedsLimit && !isExecutive
                        ? "ส่งขออนุมัติงบประมาณระดับผู้บริหารสูงสุด"
                        : "การอนุมัติงบ & เปิดใบสั่งซ่อม"}
                    </span>
                    <span className="text-[11px] text-blue-700">
                      {exceedsLimit && !isExecutive
                        ? `งบประมาณเกิน ฿${standardLimit.toLocaleString()} ระบบจะส่งคำขอให้ผู้ดูแลระบบสูงสุดอนุมัติก่อนเริ่มซ่อม`
                        : "เมื่ออนุมัติ ระบบจะเปลี่ยนสถานะเป็น \"อนุมัติแล้ว\" พร้อมเบิกอะไหล่หรือออกใบขอซื้อ (PR)"}
                    </span>
                  </div>
                  <div className="flex items-center space-x-2">
                    {isExecutive && ticket.status === "รอตรวจสอบ" && (
                      <button
                        type="button"
                        onClick={() => setShowRejectInput((v) => !v)}
                        className="px-3.5 py-2.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 font-bold text-xs rounded-xl transition cursor-pointer"
                      >
                        {showRejectInput ? "ยกเลิก" : "ไม่อนุมัติงบ"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleApprove}
                      className={`px-5 py-2.5 text-white font-extrabold text-xs rounded-xl shadow-md transition cursor-pointer flex items-center space-x-1.5 ${
                        exceedsLimit && !isExecutive
                          ? "bg-amber-600 hover:bg-amber-700 shadow-amber-600/20"
                          : "bg-blue-700 hover:bg-blue-800 shadow-blue-700/20"
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {exceedsLimit && !isExecutive
                          ? "ส่งขออนุมัติงบผู้บริหาร"
                          : exceedsLimit
                          ? "อนุมัติงบผู้บริหาร & เปิดใบสั่งซ่อม"
                          : "อนุมัติเปิดใบสั่งซ่อม"}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: MAINTENANCE & SPARE PARTS PICKING */}
            {activeTab === "maintenance" && (
              <div className="space-y-6">
                <datalist id="wo-merchants-list">
                  {merchants.map((m, idx) => (
                    <option key={m.IDผู้ค้า || idx} value={m["ชื่อร้านค้า/ผู้ให้บริการ"]} />
                  ))}
                </datalist>

                {isBudgetPendingOrRejected && (
                  <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 flex items-center justify-between gap-3">
                    <span>
                      ⚠️ รายการนี้ยังอยู่ระหว่างรออนุมัติงบซ่อมหรือยังไม่ผ่านอนุมัติ กรุณาดำเนินการอนุมัติในขั้นตอนที่ 1 ก่อนบันทึกงานซ่อม
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("approve")}
                      className="px-3 py-1.5 bg-amber-600 text-white font-bold rounded-lg text-[11px] shrink-0 cursor-pointer"
                    >
                      ไปหน้าอนุมัติงบ
                    </button>
                  </div>
                )}

                {/* Linked PR / PO & Procurement Request Section */}
                <div className="bg-indigo-50/60 border border-indigo-200 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black text-indigo-950 flex items-center space-x-1.5">
                      <ShoppingCart className="w-4 h-4 text-indigo-600" />
                      <span>ขอซื้ออะไหล่ / ขอจ้างอู่นอกผ่านระบบจัดซื้อกลาง (PR → PO → วางบิล VR)</span>
                    </span>
                    {onCreatePrFromWorkOrder && (
                      <button
                        type="button"
                        onClick={() => setShowPrComposer((v) => !v)}
                        className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold rounded-xl transition cursor-pointer flex items-center space-x-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{showPrComposer ? "ซ่อนฟอร์ม PR" : "เปิดใบขอซื้อ (PR)"}</span>
                      </button>
                    )}
                  </div>

                  {ticket.linkedPrIds && ticket.linkedPrIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ticket.linkedPrIds.map((prId, idx) => {
                        const info = prStatusMap[prId];
                        const prNo = info?.prNo || ticket.linkedPrNos?.[idx] || prId;
                        const label = info?.linkedPoNo
                          ? `${prNo} → PO: ${info.linkedPoNo}`
                          : `${prNo} · รอจัดซื้อออก PO`;
                        return (
                          <button
                            key={prId}
                            type="button"
                            onClick={() =>
                              onOpenProcurementBilling?.({
                                projectName: ticket.project,
                                docId: info?.linkedPoId || prId,
                                section: info?.linkedPoId ? "po" : "pr",
                              })
                            }
                            className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                              info?.linkedPoNo
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                                : "bg-white text-indigo-800 border-indigo-200 hover:bg-indigo-100"
                            }`}
                          >
                            <span>{label}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {showPrComposer && onCreatePrFromWorkOrder && (
                    <div className="p-3 bg-white border border-indigo-200 rounded-xl space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <div className="sm:col-span-6">
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">เลือกอะไหล่จากคลัง (รวมที่หมดสต็อก)</label>
                          <select
                            value={prPartId}
                            onChange={(e) => {
                              const id = e.target.value;
                              setPrPartId(id);
                              const part = spareParts.find((p) => p.id === id);
                              if (part) {
                                setPrUnit(part.unit || "ชิ้น");
                                if (part.supplierMerchant && !prSupplier) {
                                  setPrSupplier(part.supplierMerchant);
                                }
                              }
                            }}
                            className="w-full text-xs font-semibold px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                          >
                            <option value="">-- หรือระบุรายการสั่งซื้อ/จ้างซ่อมเองด้านขวา --</option>
                            {spareParts.map((p) => (
                              <option key={p.id} value={p.id}>
                                [{p.partCode}] {p.name} (คงเหลือ {p.currentStock} {p.unit})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-6">
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">หรือระบุรายการอะไหล่/ค่าจ้างอู่นอก</label>
                          <input
                            type="text"
                            disabled={Boolean(prPartId)}
                            value={prCustomItemName}
                            onChange={(e) => setPrCustomItemName(e.target.value)}
                            placeholder="เช่น จ้างอู่นอกโอเวอร์ฮอล์ปั๊มไฮดรอลิก / อะไหล่นอกคลัง"
                            className="w-full text-xs px-2.5 py-2 bg-white border border-slate-300 rounded-xl disabled:bg-slate-100"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">จำนวนขอซื้อ</label>
                          <input
                            type="number"
                            min={1}
                            value={prQty}
                            onChange={(e) => setPrQty(Math.max(1, Number(e.target.value) || 1))}
                            className="w-full text-xs font-bold text-center px-2.5 py-2 bg-white border border-slate-300 rounded-xl"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">หน่วย</label>
                          <input
                            type="text"
                            value={prUnit}
                            onChange={(e) => setPrUnit(e.target.value)}
                            className="w-full text-xs text-center px-2.5 py-2 bg-white border border-slate-300 rounded-xl"
                          />
                        </div>

                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">ร้านค้า/อู่ที่แนะนำ (ถ้ามี)</label>
                          <input
                            type="text"
                            list="wo-merchants-list"
                            value={prSupplier}
                            onChange={(e) => setPrSupplier(e.target.value)}
                            placeholder="ชื่อร้านค้า/อู่"
                            className="w-full text-xs px-2.5 py-2 bg-white border border-slate-300 rounded-xl"
                          />
                        </div>

                        <div className="sm:col-span-3 flex items-end">
                          <button
                            type="button"
                            onClick={handleSubmitPrFromModal}
                            className="w-full py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-extrabold rounded-xl cursor-pointer"
                          >
                            ส่ง PR ไปฝ่ายจัดซื้อ
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* 1. Parts Picker */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-800 flex items-center space-x-1.5">
                      <Package className="w-4 h-4 text-indigo-600" />
                      <span>เบิกอะไหล่จากคลังสต็อก (Auto Stock Deduction)</span>
                    </span>
                    <span className="text-[11px] text-slate-500">
                      * ตัดสต็อกอัตโนมัติเมื่อกดบันทึกความคืบหน้าหรือปิดงาน
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                    <div className="sm:col-span-7">
                      <select
                        value={selectedPartId}
                        onChange={(e) => setSelectedPartId(e.target.value)}
                        className="w-full text-xs font-bold px-3 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      >
                        <option value="">-- เลือกอะไหล่ที่ต้องการเบิก --</option>
                        {spareParts.map((p) => (
                          <option key={p.id} value={p.id} disabled={p.currentStock <= 0}>
                            [{p.partCode}] {p.name} (คงเหลือ {p.currentStock} {p.unit} - ฿
                            {p.costPrice.toLocaleString()})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-3 flex items-center space-x-1.5">
                      <input
                        type="number"
                        min={1}
                        value={selectedPartQty}
                        onChange={(e) => setSelectedPartQty(Math.max(1, Number(e.target.value)))}
                        className="w-full text-xs font-bold px-3 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 text-center"
                        placeholder="จำนวน"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        onClick={handleAddPart}
                        className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-xl shadow-xs transition cursor-pointer flex items-center justify-center space-x-1"
                      >
                        <Plus className="w-4 h-4" />
                        <span>เพิ่ม</span>
                      </button>
                    </div>
                  </div>

                  {/* Picked Parts Table */}
                  {usedParts.length > 0 ? (
                    <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                          <tr>
                            <th className="p-2.5">รหัส</th>
                            <th className="p-2.5">รายการอะไหล่</th>
                            <th className="p-2.5 text-center">จำนวน</th>
                            <th className="p-2.5 text-right">ราคา/หน่วย</th>
                            <th className="p-2.5 text-right">รวม (บาท)</th>
                            <th className="p-2.5 text-center">ลบ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {usedParts.map((item, idx) => (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="p-2.5 font-mono font-bold text-slate-600">{item.partCode}</td>
                              <td className="p-2.5 font-medium text-slate-800">{item.partName}</td>
                              <td className="p-2.5 text-center font-bold text-slate-800">
                                {item.quantity} {item.unit}
                              </td>
                              <td className="p-2.5 text-right font-medium text-slate-600">
                                ฿{item.unitPrice.toLocaleString()}
                              </td>
                              <td className="p-2.5 text-right font-bold text-indigo-700">
                                ฿{(item.quantity * item.unitPrice).toLocaleString()}
                              </td>
                              <td className="p-2.5 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleRemovePart(idx)}
                                  className="text-rose-500 hover:text-rose-700 p-1 rounded-lg hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="bg-indigo-50/50 border-t border-slate-200 font-extrabold text-slate-900">
                          <tr>
                            <td colSpan={4} className="p-2.5 text-right">
                              รวมค่าอะไหล่ทั้งสิ้น:
                            </td>
                            <td className="p-2.5 text-right text-indigo-700">฿{totalPartsCost.toLocaleString()}</td>
                            <td></td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  ) : (
                    <p className="text-center py-3 text-xs text-slate-400 italic">
                      ยังไม่มีรายการอะไหล่ที่เบิก (สามารถเพิ่มอะไหล่ที่ใช้จริงด้านบน)
                    </p>
                  )}
                </div>

                {/* 2. Action Taken & Expenses */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      รายละเอียดงานซ่อมที่ปฏิบัติจริง (Maintenance Action Taken) *
                    </label>
                    <textarea
                      rows={3}
                      value={repairActionTaken}
                      onChange={(e) => setRepairActionTaken(e.target.value)}
                      placeholder="เช่น ถอดเปลี่ยนชุดผ้าเบรกหน้า ซีลยาง ล้างทำความสะอาดจานเบรก และเติมน้ำมันเบรก DOT4 พร้อมทดสอบการทำงาน"
                      className="w-full text-xs px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">ค่าแรงช่าง (บาท)</label>
                      <input
                        type="number"
                        value={laborCost || ""}
                        onChange={(e) => setLaborCost(Number(e.target.value))}
                        placeholder="0.00"
                        className="w-full text-xs font-bold px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">ค่าบริการภายนอก/ค่าอู่ (บาท)</label>
                      <input
                        type="number"
                        value={externalServiceCost || ""}
                        onChange={(e) => setExternalServiceCost(Number(e.target.value))}
                        placeholder="0.00"
                        className="w-full text-xs font-bold px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">ชื่อร้าน/อู่ภายนอก (ถ้ามี)</label>
                      <input
                        type="text"
                        list="wo-merchants-list"
                        value={externalVendorName}
                        onChange={(e) => setExternalVendorName(e.target.value)}
                        placeholder="เช่น บจก.บุรีรัมย์ยนต์เซอร์วิส"
                        className="w-full text-xs px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        เลขที่ PO อู่นอก {requirePoForExternal && Number(externalServiceCost || 0) > 0 ? "*" : ""}
                      </label>
                      <input
                        type="text"
                        value={externalPoNo}
                        onChange={(e) => setExternalPoNo(e.target.value)}
                        placeholder="เช่น PO-2026-0001"
                        className="w-full text-xs font-mono px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  {(Number(externalServiceCost || 0) > 0 || ticketBilling) && (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-bold text-slate-800 block">
                          สถานะวางบิลค่าซ่อมอู่นอก (Procurement VR → Finance DBM)
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {ticketBilling
                            ? `${ticketBilling.billingDocNo} (${ticketBilling.billingStatus})${
                                ticketBilling.dbmNo ? ` → ${ticketBilling.dbmNo} (${ticketBilling.dbmStatus})` : ""
                              }${ticketBilling.pvNo ? ` → ${ticketBilling.pvNo}` : ""}`
                            : "เมื่อปิดงานซ่อมสมบูรณ์ ยอดค่าบริการอู่นอกจะปรากฏในหน้ารับวางบิลวัสดุทั่วไป (VR) อัตโนมัติ"}
                        </span>
                      </div>
                      <div className="flex items-center space-x-2">
                        {ticketBilling?.dbmId && onOpenFinance ? (
                          <button
                            type="button"
                            onClick={() => onOpenFinance({ dbmId: ticketBilling.dbmId })}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-[11px] flex items-center space-x-1 cursor-pointer"
                          >
                            <span>เปิด DBM การเงิน</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        ) : onOpenProcurementBilling ? (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenProcurementBilling({
                                projectName: ticket.project,
                                billingDocId: ticketBilling?.billingDocId,
                                section: "billing_vr",
                                billingTrack: "general",
                              })
                            }
                            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-lg text-[11px] flex items-center space-x-1 cursor-pointer"
                          >
                            <span>ไปหน้าวางบิล (VR)</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  )}

                  {/* Status Switcher for Technician */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">สถานะงานปัจจุบัน</label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as any)}
                      className="w-full text-xs font-bold px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="กำลังซ่อม">กำลังซ่อม (In Progress)</option>
                      <option value="รออะไหล่">รออะไหล่ (Waiting for Parts)</option>
                      <option value="เสร็จสิ้น">เสร็จสิ้น (Ready for Delivery / Inspection)</option>
                      <option value="ยกเลิก">ยกเลิก (Cancelled)</option>
                    </select>
                  </div>
                </div>

                {/* 3. Photos After Repair */}
                <div className="space-y-2">
                  {uploadStatusMsg && (
                    <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-xl text-xs font-bold text-blue-900 flex items-center space-x-2 animate-pulse">
                      <div className="w-3.5 h-3.5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                      <span>{uploadStatusMsg}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold text-slate-700 flex items-center space-x-1.5">
                      <Camera className="w-3.5 h-3.5 text-slate-600" />
                      <span>รูปถ่ายงานหลังซ่อมเสร็จ / อะไหล่เก่าที่ถอด ({repairPhotosAfter.length} รูป)</span>
                    </label>
                    <label className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold flex items-center space-x-1 cursor-pointer transition">
                      <Upload className="w-3.5 h-3.5" />
                      <span>+ แนบรูปหลังซ่อม</span>
                      <input type="file" accept="image/*" multiple onChange={handleAfterPhotoUpload} className="hidden" />
                    </label>
                  </div>

                  {repairPhotosAfter.length > 0 && (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                      {repairPhotosAfter.map((src, idx) => {
                        return (
                          <div key={idx} className="relative group rounded-xl overflow-hidden border border-slate-200 aspect-square">
                            <img src={src} alt="after" className="w-full h-full object-cover" />
                            <div className="absolute top-1 right-1 flex items-center space-x-1">
                              <button
                                type="button"
                                onClick={() => handleRemoveAfterPhoto(idx)}
                                className="p-1 bg-red-600 text-white rounded-lg opacity-80 hover:opacity-100 transition shadow-2xs"
                                title="ลบรูปภาพ"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Save Progress Button */}
                <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handleSaveProgress}
                    className="px-6 py-2.5 bg-blue-700 hover:bg-blue-800 text-white font-extrabold text-xs rounded-xl shadow-md transition cursor-pointer flex items-center space-x-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>บันทึกความคืบหน้า & ปรับปรุงสต็อก</span>
                  </button>
                </div>
              </div>
            )}

            {/* TAB 3: CLOSEOUT & VEHICLE HISTORY */}
            {activeTab === "closeout" && (
              <div className="space-y-6">
                {/* Cost Breakdown Summary Card */}
                <div className="bg-gradient-to-br from-slate-900 to-[#002b66] text-white p-6 rounded-2xl shadow-lg space-y-4">
                  <div className="flex items-center justify-between border-b border-white/15 pb-3">
                    <span className="text-xs uppercase tracking-wider text-slate-300 font-bold">
                      สรุปยอดค่าใช้จ่ายการซ่อมบำรุงทั้งหมด
                    </span>
                    <span className="text-xs font-mono text-emerald-400 font-extrabold">
                      {ticket.workOrderNo || workOrderNo}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div className="bg-white/10 p-3 rounded-xl backdrop-blur-xs">
                      <span className="text-[11px] text-slate-300 block">ค่าอะไหล่</span>
                      <span className="text-sm font-black text-white">฿{totalPartsCost.toLocaleString()}</span>
                    </div>

                    <div className="bg-white/10 p-3 rounded-xl backdrop-blur-xs">
                      <span className="text-[11px] text-slate-300 block">ค่าแรงช่าง</span>
                      <span className="text-sm font-black text-white">฿{Number(laborCost).toLocaleString()}</span>
                    </div>

                    <div className="bg-white/10 p-3 rounded-xl backdrop-blur-xs">
                      <span className="text-[11px] text-slate-300 block">ค่าบริการภายนอก</span>
                      <span className="text-sm font-black text-white">
                        ฿{Number(externalServiceCost).toLocaleString()}
                      </span>
                    </div>

                    <div className="bg-emerald-500/20 border border-emerald-400/40 p-3 rounded-xl">
                      <span className="text-[11px] text-emerald-200 block">ยอดรวมสุทธิ</span>
                      <span className="text-base font-black text-emerald-300">
                        ฿{grandTotalCost.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Handover Details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      เลขไมล์เมื่อส่งมอบงาน (Completion Odometer) *
                    </label>
                    <input
                      type="number"
                      value={completionOdometer || ""}
                      onChange={(e) => setCompletionOdometer(Number(e.target.value))}
                      className="w-full text-xs font-bold px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      * ระบบจะนำเลขไมล์นี้ไปคำนวณและตั้งรอบ PM ในการตรวจเช็กระยะครั้งต่อไป
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">ผู้ตรวจรับงาน / ปิดงาน</label>
                    <input
                      type="text"
                      disabled
                      value={currentUser || "หัวหน้าฝ่ายช่าง / ผู้จัดการ"}
                      className="w-full text-xs font-bold px-3.5 py-2.5 bg-slate-100 border border-slate-300 rounded-xl text-slate-600"
                    />
                  </div>
                </div>

                {/* Inspection Check */}
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <ShieldCheck className="w-6 h-6 text-emerald-600" />
                    <div>
                      <span className="text-xs font-bold text-slate-900 block">
                        ตรวจสอบสภาพและทดสอบการทำงานผ่านเกณฑ์ความปลอดภัย
                      </span>
                      <span className="text-[11px] text-slate-500">
                        ยืนยันการปิดงานซ่อมและบันทึกลงสมุดประวัติรถคันนี้ถาวร
                      </span>
                    </div>
                  </div>

                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={inspectionPassed}
                      onChange={(e) => setInspectionPassed(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>

                {/* Final Close Button */}
                <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 border border-slate-300 text-slate-700 font-bold text-xs rounded-xl hover:bg-slate-50 transition cursor-pointer"
                  >
                    ปิดหน้าต่าง
                  </button>
                  <button
                    type="button"
                    disabled={!inspectionPassed || isBudgetPendingOrRejected}
                    onClick={handleCloseTicket}
                    className="px-7 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white font-black text-xs rounded-xl shadow-lg shadow-emerald-600/25 transition cursor-pointer flex items-center space-x-2 disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>สรุปและปิดงานซ่อมสมบูรณ์ (Close Task)</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
