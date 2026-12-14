/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Truck,
  MapPin,
  Car,
  User,
  ArrowRight,
  CheckCircle2,
  Calendar,
  AlertCircle,
  FileText,
  Upload,
  Trash2,
  QrCode,
  PenTool,
  Clock,
  ShieldCheck,
  Send,
} from "lucide-react";
import { RelocationRequest, RelocationStatus, Vehicle, Driver, Project } from "../types";
import SignaturePadModal from "./SignaturePadModal";
import QrScannerModal from "./QrScannerModal";
import { fileToDataUrl } from "../utils/fileToDataUrl";

interface RelocationModalProps {
  show: boolean;
  onClose: () => void;
  onSubmit: (relocation: RelocationRequest) => void;
  onUpdateStatus?: (id: string, updated: Partial<RelocationRequest>) => void;
  relocationToEdit?: RelocationRequest | null;
  mode?: "create" | "dispatch" | "receive" | "view";
  vehicles: Vehicle[];
  drivers: Driver[];
  projects: Project[];
  currentUser: string;
  initialVehiclePlate?: string;
}

export default function RelocationModal({
  show,
  onClose,
  onSubmit,
  onUpdateStatus,
  relocationToEdit,
  mode = "create",
  vehicles,
  drivers,
  projects,
  currentUser,
  initialVehiclePlate,
}: RelocationModalProps) {
  const [vehiclePlate, setVehiclePlate] = useState(initialVehiclePlate || "");
  const [fromProject, setFromProject] = useState("");
  const [toProject, setToProject] = useState("");
  const [fromDriver, setFromDriver] = useState("");
  const [toDriver, setToDriver] = useState("");
  const [reason, setReason] = useState("โยกย้ายตามแผนงานก่อสร้างและปรับกำลังเครื่องจักร");
  const [odometerAtMove, setOdometerAtMove] = useState<number | "">("");
  const [transportMethod, setTransportMethod] = useState("ขับเคลื่อนย้ายเอง");
  const [transportCost, setTransportCost] = useState<number | "">("");
  const [status, setStatus] = useState<RelocationStatus>("รอส่งมอบ");
  const [inspectionNotes, setInspectionNotes] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  
  // Signatures & Dates
  const [senderName, setSenderName] = useState(currentUser || "");
  const [senderSignature, setSenderSignature] = useState<string>("");
  const [receiverName, setReceiverName] = useState("");
  const [receiverSignature, setReceiverSignature] = useState<string>("");
  const [dispatchDate, setDispatchDate] = useState("");
  const [receivedDate, setReceivedDate] = useState("");

  // Signature Pad Modal Trigger
  const [activeSignerType, setActiveSignerType] = useState<"sender" | "receiver" | null>(null);
  const [showQrScanner, setShowQrScanner] = useState(false);

  useEffect(() => {
    if (show) {
      if (relocationToEdit) {
        setVehiclePlate(relocationToEdit.vehiclePlate || "");
        setFromProject(relocationToEdit.fromProject || "");
        setToProject(relocationToEdit.toProject || "");
        setFromDriver(relocationToEdit.fromDriver || "");
        setToDriver(relocationToEdit.toDriver || "");
        setReason(relocationToEdit.reason || "");
        setOdometerAtMove(relocationToEdit.odometerAtMove || 0);
        setTransportMethod(relocationToEdit.transportMethod || "ขับเคลื่อนย้ายเอง");
        setTransportCost(relocationToEdit.transportCost || "");
        setStatus(relocationToEdit.status || "รอส่งมอบ");
        setInspectionNotes(relocationToEdit.inspectionNotes || "");
        setPhotos(relocationToEdit.photos || []);
        setSenderName(relocationToEdit.senderName || "");
        setSenderSignature(relocationToEdit.senderSignature || "");
        setReceiverName(relocationToEdit.receiverName || "");
        setReceiverSignature(relocationToEdit.receiverSignature || "");
        setDispatchDate(relocationToEdit.dispatchDate || "");
        setReceivedDate(relocationToEdit.receivedDate || "");
      } else {
        // Create new
        const plate = initialVehiclePlate || (vehicles[0] ? vehicles[0]["ทะเบียน/รหัสเครื่องจักร"] : "");
        setVehiclePlate(plate);
        
        // Auto pre-fill from vehicle current state
        const matched = vehicles.find((v) => v["ทะเบียน/รหัสเครื่องจักร"] === plate);
        if (matched) {
          setFromProject(matched.currentProject || projects[0]?.["ชื่อโครงการ/ไซต์งาน"] || "");
          setFromDriver(matched.currentDriver || drivers[0]?.ชื่อพนักงานขับรถ || "");
          setOdometerAtMove(matched.currentOdometer || "");
        } else {
          setFromProject(projects[0]?.["ชื่อโครงการ/ไซต์งาน"] || "");
          setFromDriver(drivers[0]?.ชื่อพนักงานขับรถ || "");
        }

        setToProject(projects[1]?.["ชื่อโครงการ/ไซต์งาน"] || projects[0]?.["ชื่อโครงการ/ไซต์งาน"] || "");
        setToDriver(drivers[1]?.ชื่อพนักงานขับรถ || drivers[0]?.ชื่อพนักงานขับรถ || "");
        setReason("โยกย้ายตามแผนงานก่อสร้างและปรับกำลังเครื่องจักร");
        setTransportMethod("ขับเคลื่อนย้ายเอง");
        setTransportCost("");
        setStatus("รอส่งมอบ");
        setInspectionNotes("");
        setPhotos([]);
        setSenderName(currentUser || "");
        setSenderSignature("");
        setReceiverName("");
        setReceiverSignature("");
        const nowStr = new Date().toISOString().slice(0, 16).replace("T", " ");
        setDispatchDate(nowStr);
        setReceivedDate("");
      }
    }
  }, [show, relocationToEdit, initialVehiclePlate, vehicles, projects, drivers, currentUser]);

  // When vehicle plate changes in create mode, auto update origin details
  const handleVehiclePlateChange = (plate: string) => {
    setVehiclePlate(plate);
    const matched = vehicles.find((v) => v["ทะเบียน/รหัสเครื่องจักร"] === plate);
    if (matched) {
      if (matched.currentProject) setFromProject(matched.currentProject);
      if (matched.currentDriver) setFromDriver(matched.currentDriver);
      if (matched.currentOdometer) setOdometerAtMove(matched.currentOdometer);
    }
  };

  if (!show) return null;

  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [uploadStatusMsg, setUploadStatusMsg] = useState<string | null>(null);

  // Handle Photo Attachment
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploadingPhoto(true);

    try {
      setUploadStatusMsg("กำลังอ่านรูปภาพในเครื่อง...");
      const localPhotos = await Promise.all(Array.from(files, fileToDataUrl));
      setPhotos((prev) => [...prev, ...localPhotos]);
      setUploadStatusMsg(null);
    } catch (error) {
      setUploadStatusMsg(error instanceof Error ? error.message : "อ่านรูปภาพไม่สำเร็จ");
    } finally {
      setIsUploadingPhoto(false);
      e.target.value = "";
    }
  };

  const handleRemovePhoto = (idx: number) => {
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
  };

  // Submit Handler
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!vehiclePlate) {
      alert("โปรดระบุทะเบียนหรือรหัสรถที่ต้องการย้าย");
      return;
    }
    if (!fromProject || !toProject) {
      alert("โปรดระบุไซต์งานต้นทางและปลายทาง");
      return;
    }
    if (fromProject === toProject) {
      if (!confirm("ไซต์งานต้นทางและปลายทางเป็นที่เดียวกัน คุณต้องการดำเนินการต่อหรือไม่?")) {
        return;
      }
    }

    const matchedVeh = vehicles.find((v) => v["ทะเบียน/รหัสเครื่องจักร"] === vehiclePlate);
    const now = new Date();
    const nowStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

    if (relocationToEdit) {
      // Updating existing
      const updated: RelocationRequest = {
        ...relocationToEdit,
        vehiclePlate: vehiclePlate.trim(),
        vehicleType: matchedVeh?.ประเภทรถ || relocationToEdit.vehicleType,
        vehicleBrand: matchedVeh?.ยี่ห้อ || relocationToEdit.vehicleBrand,
        fromProject: fromProject.trim(),
        toProject: toProject.trim(),
        fromDriver: fromDriver.trim(),
        toDriver: toDriver.trim(),
        reason: reason.trim(),
        odometerAtMove: Number(odometerAtMove) || 0,
        status: status,
        transportMethod: transportMethod,
        transportCost: transportCost ? Number(transportCost) : undefined,
        dispatchDate: dispatchDate || relocationToEdit.dispatchDate,
        senderName: senderName || relocationToEdit.senderName,
        senderSignature: senderSignature || relocationToEdit.senderSignature,
        receivedDate: receivedDate || (status === "ยืนยันรับมอบแล้ว" ? nowStr : undefined),
        receiverName: receiverName || relocationToEdit.receiverName,
        receiverSignature: receiverSignature || relocationToEdit.receiverSignature,
        inspectionNotes: inspectionNotes.trim(),
        photos: photos,
        updatedAt: now.toISOString(),
        updatedBy: currentUser,
      };

      if (onUpdateStatus) {
        onUpdateStatus(relocationToEdit.id, updated);
      } else {
        onSubmit(updated);
      }
    } else {
      // Create new
      const randomSuffix = Math.floor(1000 + Math.random() * 9000);
      const relocationId = `REL-${now.getFullYear()}-${randomSuffix}`;

      const newRelocation: RelocationRequest = {
        id: relocationId,
        relocationNo: relocationId,
        requestDate: nowStr,
        vehiclePlate: vehiclePlate.trim(),
        vehicleType: matchedVeh?.ประเภทรถ || "รถบรรทุก/เครื่องจักร",
        vehicleBrand: matchedVeh?.ยี่ห้อ || "-",
        fromProject: fromProject.trim(),
        toProject: toProject.trim(),
        fromDriver: fromDriver.trim() || "ผู้ดูแลเดิม",
        toDriver: toDriver.trim() || "ผู้ดูแลใหม่",
        reason: reason.trim(),
        odometerAtMove: Number(odometerAtMove) || 0,
        status: senderSignature ? "อยู่ระหว่างเคลื่อนย้าย" : "รอส่งมอบ",
        transportMethod: transportMethod,
        transportCost: transportCost ? Number(transportCost) : undefined,
        dispatchDate: dispatchDate || nowStr,
        senderName: senderName || currentUser,
        senderSignature: senderSignature,
        receivedDate: undefined,
        receiverName: receiverName,
        receiverSignature: receiverSignature,
        inspectionNotes: inspectionNotes.trim(),
        photos: photos,
        createdAt: now.toISOString(),
        createdBy: currentUser || "ระบบ",
      };

      onSubmit(newRelocation);
    }
  };

  // Quick action: Confirm Dispatch
  const handleConfirmDispatch = () => {
    if (!senderSignature) {
      alert("กรุณาลงลายเซ็นผู้ส่งมอบก่อนยืนยันการจัดส่ง");
      return;
    }
    const nowStr = new Date().toISOString().slice(0, 16).replace("T", " ");
    setStatus("อยู่ระหว่างเคลื่อนย้าย");
    setDispatchDate(nowStr);
  };

  // Quick action: Confirm Receive
  const handleConfirmReceive = () => {
    if (!receiverSignature) {
      alert("กรุณาลงลายเซ็นผู้รับมอบก่อนยืนยันการรับมอบสินทรัพย์");
      return;
    }
    const nowStr = new Date().toISOString().slice(0, 16).replace("T", " ");
    setStatus("ยืนยันรับมอบแล้ว");
    setReceivedDate(nowStr);
  };

  const isReadOnly = mode === "view";

  return (
    <>
      <AnimatePresence>
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 15 }}
            className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden my-6 flex flex-col max-h-[92vh]"
          >
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-[#002b66] via-[#004b23] to-[#1b4332] px-5 sm:px-7 py-4 text-white flex items-center justify-between shadow-md shrink-0">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 bg-white/15 rounded-xl backdrop-blur-xs border border-white/20">
                  <Truck className="w-5 h-5 text-emerald-300" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black tracking-tight flex items-center space-x-2">
                    <span>
                      {relocationToEdit
                        ? `จัดการการโยกย้ายสินทรัพย์ (${relocationToEdit.relocationNo})`
                        : "บันทึกแจ้งย้ายสถานที่ใช้งาน & ผู้ดูแลสินทรัพย์"}
                    </span>
                  </h3>
                  <p className="text-xs text-emerald-100 font-medium">
                    ย้ายประจำไซต์งานใหม่ สับเปลี่ยนผู้ดูแล และอัปเดตสถานะสินทรัพย์แบบ Real-time
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="text-white/80 hover:text-white p-2 rounded-xl hover:bg-white/10 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Form Body */}
            <form onSubmit={handleSubmit} className="p-5 sm:p-7 space-y-5 overflow-y-auto flex-grow">
              {/* 1. Vehicle Selection */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-slate-800 flex items-center space-x-1.5 uppercase tracking-wide">
                    <Car className="w-4 h-4 text-blue-600" />
                    <span>ยานพาหนะ / เครื่องจักรที่ต้องการย้าย *</span>
                  </label>
                  {!relocationToEdit && (
                    <button
                      type="button"
                      onClick={() => setShowQrScanner(true)}
                      className="px-3 py-1.5 bg-[#002b66] hover:bg-[#003882] text-emerald-300 rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-xs transition cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>สแกน QR รถ</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <input
                      type="text"
                      list="reloc-vehicles-list"
                      value={vehiclePlate}
                      onChange={(e) => handleVehiclePlateChange(e.target.value)}
                      placeholder="พิมพ์หรือเลือกทะเบียนรถ เช่น 84-1234 กทม."
                      disabled={isReadOnly || !!relocationToEdit}
                      className="w-full text-sm font-bold px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none disabled:bg-slate-100"
                      required
                    />
                    <datalist id="reloc-vehicles-list">
                      {vehicles.map((v, i) => (
                        <option key={i} value={v["ทะเบียน/รหัสเครื่องจักร"]}>
                          {v["ทะเบียน/รหัสเครื่องจักร"]} {v.ประเภทรถ || v.ยี่ห้อ ? `(${v.ยี่ห้อ || ""} ${v.ประเภทรถ || ""})` : ""}
                        </option>
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <input
                      type="number"
                      value={odometerAtMove}
                      onChange={(e) => setOdometerAtMove(e.target.value ? Number(e.target.value) : "")}
                      placeholder="เลขไมล์ / ชม. ทำงานตอนส่งมอบ"
                      disabled={isReadOnly}
                      className="w-full text-sm font-bold px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                {vehiclePlate && (
                  <div className="text-[11px] text-blue-700 bg-blue-50 p-2.5 rounded-xl border border-blue-200 flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-blue-600" />
                    <span>
                      สถานะปัจจุบัน: <strong>{fromProject || "คลังกลาง"}</strong> | ผู้ดูแลเดิม: <strong>{fromDriver || "ไม่ได้ระบุ"}</strong>
                    </span>
                  </div>
                )}
              </div>

              {/* 2. Route & Custodian Transfer (From -> To) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Origin */}
                <div className="bg-red-50/50 border border-red-200 rounded-2xl p-4 space-y-3">
                  <div className="text-xs font-black text-red-800 flex items-center space-x-1.5">
                    <MapPin className="w-4 h-4 text-red-600" />
                    <span>ต้นทาง (Origin)</span>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">ไซต์งาน / แผนกเดิม *</label>
                    <input
                      type="text"
                      list="projects-list-from"
                      value={fromProject}
                      onChange={(e) => setFromProject(e.target.value)}
                      placeholder="เลือกไซต์งานต้นทาง"
                      disabled={isReadOnly}
                      className="w-full text-xs font-bold px-3 py-2 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-red-400 focus:outline-none"
                      required
                    />
                    <datalist id="projects-list-from">
                      {projects.map((p, i) => (
                        <option key={i} value={p["ชื่อโครงการ/ไซต์งาน"]} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">ผู้ดูแล / พนักงานขับรถเดิม</label>
                    <input
                      type="text"
                      list="drivers-list-from"
                      value={fromDriver}
                      onChange={(e) => setFromDriver(e.target.value)}
                      placeholder="ระบุชื่อผู้ดูแลเดิม"
                      disabled={isReadOnly}
                      className="w-full text-xs font-medium px-3 py-2 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-red-400 focus:outline-none"
                    />
                    <datalist id="drivers-list-from">
                      {drivers.map((d, i) => (
                        <option key={i} value={d.ชื่อพนักงานขับรถ} />
                      ))}
                    </datalist>
                  </div>
                </div>

                {/* Destination */}
                <div className="bg-emerald-50/50 border border-emerald-200 rounded-2xl p-4 space-y-3">
                  <div className="text-xs font-black text-emerald-800 flex items-center space-x-1.5">
                    <ArrowRight className="w-4 h-4 text-emerald-600" />
                    <span>ปลายทาง (Destination)</span>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">ไซต์งาน / แผนกใหม่ *</label>
                    <input
                      type="text"
                      list="projects-list-to"
                      value={toProject}
                      onChange={(e) => setToProject(e.target.value)}
                      placeholder="เลือกไซต์งานปลายทาง"
                      disabled={isReadOnly}
                      className="w-full text-xs font-bold px-3 py-2 bg-white border border-emerald-400 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      required
                    />
                    <datalist id="projects-list-to">
                      {projects.map((p, i) => (
                        <option key={i} value={p["ชื่อโครงการ/ไซต์งาน"]} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">ผู้ดูแล / พนักงานขับรถใหม่ *</label>
                    <input
                      type="text"
                      list="drivers-list-to"
                      value={toDriver}
                      onChange={(e) => setToDriver(e.target.value)}
                      placeholder="ระบุชื่อผู้ดูแลรับมอบใหม่"
                      disabled={isReadOnly}
                      className="w-full text-xs font-medium px-3 py-2 bg-white border border-emerald-400 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      required
                    />
                    <datalist id="drivers-list-to">
                      {drivers.map((d, i) => (
                        <option key={i} value={d.ชื่อพนักงานขับรถ} />
                      ))}
                    </datalist>
                  </div>
                </div>
              </div>

              {/* 3. Reason, Logistics & Costs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">สาเหตุการโยกย้าย</label>
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    disabled={isReadOnly}
                    className="w-full text-xs font-medium px-3 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="โยกย้ายตามแผนงานก่อสร้างและปรับกำลังเครื่องจักร">โยกย้ายตามแผนงานก่อสร้างและปรับกำลังเครื่องจักร</option>
                    <option value="ส่งเข้าศูนย์ซ่อมบำรุงหลัก (HQ) เพื่อซ่อมใหญ่/โอเวอร์ฮอล">ส่งเข้าศูนย์ซ่อมบำรุงหลัก (HQ) เพื่อซ่อมใหญ่/โอเวอร์ฮอล</option>
                    <option value="สับเปลี่ยนเพื่อทดแทนเครื่องจักรชำรุดหน้างาน">สับเปลี่ยนเพื่อทดแทนเครื่องจักรชำรุดหน้างาน</option>
                    <option value="เสร็จสิ้นโครงการเดิม ย้ายกลับคลังพักเครื่องจักร">เสร็จสิ้นโครงการเดิม ย้ายกลับคลังพักเครื่องจักร</option>
                    <option value="โอนย้ายความรับผิดชอบประจำแผนก">โอนย้ายความรับผิดชอบประจำแผนก</option>
                    <option value="อื่นๆ">อื่นๆ</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">วิธีการขนย้าย</label>
                  <select
                    value={transportMethod}
                    onChange={(e) => setTransportMethod(e.target.value)}
                    disabled={isReadOnly}
                    className="w-full text-xs font-medium px-3 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="ขับเคลื่อนย้ายเอง">ขับเคลื่อนย้ายเอง (Self-Driven)</option>
                    <option value="ขนส่งด้วยรถเทรลเลอร์ / โลว์เบด">ขนส่งด้วยรถเทรลเลอร์ / โลว์เบด (Lowbed Trailer)</option>
                    <option value="รถยก / รถสไลด์">รถยก / รถสไลด์ (Slide Tow Truck)</option>
                    <option value="บริษัทขนส่งภายนอก">บริษัทขนส่งภายนอก (Third-Party Logistics)</option>
                  </select>
                </div>
              </div>

              {/* Status Selector & Workflow Controls */}
              {relocationToEdit && (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                  <label className="text-xs font-black text-slate-800 block uppercase tracking-wide">
                    สถานะการโยกย้าย (Relocation Workflow Status)
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(["รอส่งมอบ", "อยู่ระหว่างเคลื่อนย้าย", "ยืนยันรับมอบแล้ว", "ยกเลิก"] as RelocationStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatus(st)}
                        disabled={isReadOnly}
                        className={`px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer border ${
                          status === st
                            ? st === "ยืนยันรับมอบแล้ว"
                              ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                              : st === "อยู่ระหว่างเคลื่อนย้าย"
                              ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                              : st === "ยกเลิก"
                              ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                              : "bg-amber-500 text-white border-amber-500 shadow-xs"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 4. Inspection Notes & Photos */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 block">หมายเหตุการตรวจสภาพรถ & อุปกรณ์ติดรถ</label>
                <textarea
                  rows={2}
                  value={inspectionNotes}
                  onChange={(e) => setInspectionNotes(e.target.value)}
                  placeholder="บันทึกสภาพตัวถัง ยาง ระดับของเหลว หรืออุปกรณ์ที่ส่งมอบพร้อมรถ..."
                  disabled={isReadOnly}
                  className="w-full text-xs p-3 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              {/* Photos attachment */}
              <div className="space-y-2">
                {uploadStatusMsg && (
                  <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-xl text-xs font-bold text-blue-900 flex items-center space-x-2 animate-pulse">
                    <div className="w-3.5 h-3.5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                    <span>{uploadStatusMsg}</span>
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 flex items-center space-x-1">
                    <Upload className="w-3.5 h-3.5 text-blue-600" />
                    <span>รูปถ่ายสภาพรถก่อนย้าย / ขณะขนส่ง ({photos.length} รูป)</span>
                  </label>
                  {!isReadOnly && (
                    <label className="text-xs font-bold text-blue-600 hover:text-blue-800 cursor-pointer flex items-center space-x-1">
                      <span>+ เพิ่มรูปภาพ</span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handlePhotoUpload}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                {photos.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {photos.map((p, idx) => {
                      return (
                        <div key={idx} className="relative group rounded-xl overflow-hidden border border-slate-200 aspect-square">
                          <img src={p} alt="asset" className="w-full h-full object-cover" />
                          <div className="absolute top-1 right-1 flex items-center space-x-1">
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() => handleRemovePhoto(idx)}
                                className="p-1 bg-red-600 text-white rounded-lg opacity-80 hover:opacity-100 transition shadow-2xs"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 5. Dispatch & Receive Signatures */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                {/* Sender Signature Box */}
                <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 flex items-center space-x-1">
                      <PenTool className="w-3.5 h-3.5 text-blue-600" />
                      <span>ลายเซ็นผู้ส่งมอบ (ต้นทาง)</span>
                    </span>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => setActiveSignerType("sender")}
                        className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                      >
                        {senderSignature ? "เซ็นใหม่" : "คลิกเพื่อเซ็นชื่อ"}
                      </button>
                    )}
                  </div>
                  <div className="h-16 bg-white border border-slate-200 rounded-xl flex items-center justify-center overflow-hidden">
                    {senderSignature ? (
                      <img src={senderSignature} alt="Sender Sig" className="max-h-12 object-contain" referrerPolicy="no-referrer" />
                    ) : (
                      <span className="text-slate-300 text-xs italic">ยังไม่มีลายเซ็น</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>ชื่อ: {senderName || fromDriver}</span>
                    <span>{dispatchDate ? `ส่ง: ${dispatchDate}` : ""}</span>
                  </div>
                </div>

                {/* Receiver Signature Box */}
                <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 flex items-center space-x-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      <span>ลายเซ็นผู้รับมอบ (ปลายทาง)</span>
                    </span>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => setActiveSignerType("receiver")}
                        className="text-[11px] font-bold text-emerald-600 hover:underline cursor-pointer"
                      >
                        {receiverSignature ? "เซ็นใหม่" : "คลิกเพื่อเซ็นชื่อ"}
                      </button>
                    )}
                  </div>
                  <div className="h-16 bg-white border border-slate-200 rounded-xl flex items-center justify-center overflow-hidden">
                    {receiverSignature ? (
                      <img src={receiverSignature} alt="Receiver Sig" className="max-h-12 object-contain" referrerPolicy="no-referrer" />
                    ) : (
                      <span className="text-slate-300 text-xs italic">ยังไม่มีลายเซ็น</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>ชื่อ: {receiverName || toDriver}</span>
                    <span>{receivedDate ? `รับ: ${receivedDate}` : ""}</span>
                  </div>
                </div>
              </div>

              {/* Form Actions */}
              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-xs transition cursor-pointer"
                >
                  ปิดหน้าต่าง
                </button>

                {!isReadOnly && (
                  <div className="flex items-center space-x-2">
                    {relocationToEdit && status === "รอส่งมอบ" && (
                      <button
                        type="button"
                        onClick={handleConfirmDispatch}
                        className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-xs transition flex items-center space-x-1.5 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>ยืนยันเริ่มจัดส่ง</span>
                      </button>
                    )}

                    {relocationToEdit && status === "อยู่ระหว่างเคลื่อนย้าย" && (
                      <button
                        type="button"
                        onClick={handleConfirmReceive}
                        className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-xs transition flex items-center space-x-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>ยืนยันรับมอบเข้าไซต์</span>
                      </button>
                    )}

                    <button
                      type="submit"
                      className="px-5 py-2.5 bg-[#002b66] hover:bg-[#003882] text-white font-black rounded-xl text-xs shadow-md transition cursor-pointer flex items-center space-x-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span>{relocationToEdit ? "บันทึกการเปลี่ยนแปลง" : "บันทึกแจ้งย้ายสินทรัพย์"}</span>
                    </button>
                  </div>
                )}
              </div>
            </form>
          </motion.div>
        </div>
      </AnimatePresence>

      {/* Signature Modal */}
      {activeSignerType && (
        <SignaturePadModal
          show={true}
          title={activeSignerType === "sender" ? "ลงลายเซ็นผู้ส่งมอบ (ต้นทาง)" : "ลงลายเซ็นผู้รับมอบ (ปลายทาง)"}
          onClose={() => setActiveSignerType(null)}
          onSave={(dataUrl) => {
            if (activeSignerType === "sender") {
              setSenderSignature(dataUrl);
              if (!senderName) setSenderName(currentUser || fromDriver);
              if (!dispatchDate) setDispatchDate(new Date().toISOString().slice(0, 16).replace("T", " "));
            } else {
              setReceiverSignature(dataUrl);
              if (!receiverName) setReceiverName(toDriver || currentUser);
              if (!receivedDate) setReceivedDate(new Date().toISOString().slice(0, 16).replace("T", " "));
            }
            setActiveSignerType(null);
          }}
        />
      )}

      {/* QR Scanner */}
      {showQrScanner && (
        <QrScannerModal
          show={true}
          onClose={() => setShowQrScanner(false)}
          onScanSuccess={(decoded) => {
            setShowQrScanner(false);
            const matched = vehicles.find(
              (v) =>
                v["ทะเบียน/รหัสเครื่องจักร"].toLowerCase().includes(decoded.toLowerCase()) ||
                v.IDรถ.toLowerCase().includes(decoded.toLowerCase()) ||
                decoded.toLowerCase().includes(v["ทะเบียน/รหัสเครื่องจักร"].toLowerCase())
            );
            if (matched) {
              handleVehiclePlateChange(matched["ทะเบียน/รหัสเครื่องจักร"]);
            } else {
              handleVehiclePlateChange(decoded);
            }
          }}
        />
      )}
    </>
  );
}
