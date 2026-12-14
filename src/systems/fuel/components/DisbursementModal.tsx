/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo } from "react";
import { ArrowUpFromLine, X, QrCode, Scan, CheckCircle2, Camera, Paperclip, Trash2, Eye, FileText, Image as ImageIcon, PenTool, Gauge, RotateCcw, Layers, Info, Check, Calculator } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Tank, Vehicle, Driver, Project, User, Disbursement, Receipt } from "../types";
import QrScannerModal from "./QrScannerModal";
import SignaturePadModal from "./SignaturePadModal";
import MileageGaugeCameraModal from "./MileageGaugeCameraModal";
import { calculateFifoDisbursementCost } from "../lib/fifoUtils";
import { formatThaiDate } from "../lib/dateUtils";
import { fileToDataUrl } from "../utils/fileToDataUrl";

interface DisbursementModalProps {
  show: boolean;
  editMode: boolean;
  editingDisbursement: Disbursement | null;
  initialTankId?: string;
  tanks: Tank[];
  receipts?: Receipt[];
  disbursements?: Disbursement[];
  vehicles: Vehicle[];
  drivers?: Driver[];
  projects: Project[];
  users: User[];
  currentUser: User | null;
  onClose: () => void;
  onSubmit: (data: Disbursement) => void;
  generateNextId: () => string;
}

export default function DisbursementModal({
  show,
  editMode,
  editingDisbursement,
  initialTankId,
  tanks,
  receipts = [],
  disbursements = [],
  vehicles,
  drivers = [],
  projects,
  users,
  currentUser,
  onClose,
  onSubmit,
  generateNextId,
}: DisbursementModalProps) {
  const [id, setId] = useState("");
  const [date, setDate] = useState("");
  const [tankId, setTankId] = useState("");
  const [price, setPrice] = useState<number | "">("");
  const [unit, setUnit] = useState("");
  const [qty, setQty] = useState<number | "">("");
  const [notes, setNotes] = useState("");
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [driver, setDriver] = useState("");
  const [mileageHours, setMileageHours] = useState<string | number>("");
  const [project, setProject] = useState("");
  const [checker, setChecker] = useState("");
  const [showScanner, setShowScanner] = useState(false);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [signatureRecorder, setSignatureRecorder] = useState("");
  const [signatureRequester, setSignatureRequester] = useState("");
  const [activeSignatory, setActiveSignatory] = useState<"recorder" | "requester" | null>(null);
  const [showGaugeCamera, setShowGaugeCamera] = useState(false);
  const [mileageGaugePhoto, setMileageGaugePhoto] = useState<string | null>(null);

  const [attachments, setAttachments] = useState<string[]>([]);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const mileageCameraInputRef = useRef<HTMLInputElement | null>(null);

  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [uploadStatusMsg, setUploadStatusMsg] = useState<string | null>(null);

  const handleGaugePhotoSuccess = (photoDataUrl: string) => {
    setMileageGaugePhoto(photoDataUrl);
    setAttachments((prev) => {
      if (!prev.includes(photoDataUrl)) {
        return [photoDataUrl, ...prev];
      }
      return prev;
    });
  };

  const handleNativeGaugeCameraUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingAttachment(true);

    try {
      setUploadStatusMsg("กำลังอ่านภาพเรือนไมล์ในเครื่อง...");
      handleGaugePhotoSuccess(await fileToDataUrl(file));
      setUploadStatusMsg(null);
    } catch (error) {
      setUploadStatusMsg(error instanceof Error ? error.message : "อ่านภาพเรือนไมล์ไม่สำเร็จ");
    } finally {
      setIsUploadingAttachment(false);
      e.target.value = "";
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploadingAttachment(true);

    try {
      setUploadStatusMsg("กำลังอ่านไฟล์แนบในเครื่อง...");
      const localFiles = await Promise.all(Array.from(files, fileToDataUrl));
      setAttachments((prev) => [...prev, ...localFiles]);
      setUploadStatusMsg(null);
    } catch (error) {
      setUploadStatusMsg(error instanceof Error ? error.message : "อ่านไฟล์แนบไม่สำเร็จ");
    } finally {
      setIsUploadingAttachment(false);
      e.target.value = "";
    }
  };

  const handleRemoveAttachment = (index: number) => {
    const targetUrl = attachments[index];
    if (mileageGaugePhoto === targetUrl) {
      setMileageGaugePhoto(null);
    }
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  };

  const handleQrScanSuccess = (scannedText: string) => {
    const text = scannedText.trim();
    setShowScanner(false);

    let parsed: any = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      // not JSON
    }

    const matchedFields: string[] = [];

    if (parsed && typeof parsed === "object") {
      const rawTank = parsed.tankId || parsed.IDถัง || parsed.tank || parsed.ชื่อคลัง || parsed["ชื่อสินค้า (คลัง)"];
      if (rawTank) {
        const matched = tanks.find(
          (t) =>
            t.IDถัง.toLowerCase().trim() === String(rawTank).toLowerCase().trim() ||
            t["ชื่อคลัง/ถังเก็บ"].toLowerCase().trim() === String(rawTank).toLowerCase().trim()
        );
        if (matched) {
          setTankId(matched.IDถัง);
          setPrice(matched.ราคาน้ำมันอ้างอิง || 0);
          setUnit(matched.หน่วยนับ && matched.หน่วยนับ.trim() !== "" ? matched.หน่วยนับ.trim() : "ลิตร");
          matchedFields.push(`ถังคลัง: ${matched["ชื่อคลัง/ถังเก็บ"]}`);
        }
      }

      const rawVehicle = parsed.vehicle || parsed.plate || parsed.ทะเบียน || parsed.IDรถ;
      if (rawVehicle) {
        const matchedV = vehicles.find(
          (v) =>
            v.IDรถ.toLowerCase().trim() === String(rawVehicle).toLowerCase().trim() ||
            v["ทะเบียน/รหัสเครื่องจักร"].toLowerCase().trim() === String(rawVehicle).toLowerCase().trim()
        );
        if (matchedV) {
          setVehiclePlate(matchedV["ทะเบียน/รหัสเครื่องจักร"]);
          matchedFields.push(`ทะเบียนรถ: ${matchedV["ทะเบียน/รหัสเครื่องจักร"]}`);

          const dMatch = drivers.find(
            (d) => d.IDพนักงาน === (matchedV as any).IDพนักงาน || d.IDพนักงาน === matchedV.IDรถ
          );
          if (dMatch) {
            setDriver(dMatch.ชื่อพนักงานขับรถ);
            matchedFields.push(`คนขับ: ${dMatch.ชื่อพนักงานขับรถ}`);
          }
        } else {
          setVehiclePlate(String(rawVehicle));
          matchedFields.push(`ทะเบียนรถ: ${rawVehicle}`);
        }
      }

      const rawDriver = parsed.driver || parsed.ผู้เบิก || parsed.คนขับ || parsed.IDพนักงาน;
      if (rawDriver) {
        const matchedD = drivers.find(
          (d) =>
            d.IDพนักงาน.toLowerCase().trim() === String(rawDriver).toLowerCase().trim() ||
            d.ชื่อพนักงานขับรถ.toLowerCase().trim() === String(rawDriver).toLowerCase().trim()
        );
        if (matchedD) {
          setDriver(matchedD.ชื่อพนักงานขับรถ);
          matchedFields.push(`ผู้เบิก: ${matchedD.ชื่อพนักงานขับรถ}`);
        } else {
          setDriver(String(rawDriver));
          matchedFields.push(`ผู้เบิก: ${rawDriver}`);
        }
      }

      if (parsed.qty || parsed.จำนวนที่จ่าย || parsed.จำนวน) {
        const val = Number(parsed.qty || parsed.จำนวนที่จ่าย || parsed.จำนวน);
        if (!isNaN(val)) {
          setQty(val);
          matchedFields.push(`จำนวนเบิก: ${val}`);
        }
      }

      if (parsed.project || parsed.โครงการ) {
        const val = String(parsed.project || parsed.โครงการ);
        const matchedP = projects.find(
          (p) => p["ชื่อโครงการ/ไซต์งาน"].toLowerCase().trim() === val.toLowerCase().trim()
        );
        if (matchedP) {
          setProject(matchedP["ชื่อโครงการ/ไซต์งาน"]);
          matchedFields.push(`โครงการ: ${matchedP["ชื่อโครงการ/ไซต์งาน"]}`);
        } else {
          setProject(val);
          matchedFields.push(`โครงการ: ${val}`);
        }
      }
    } else {
      // Direct text matching
      const matchedTank = tanks.find(
        (t) =>
          t.IDถัง.toLowerCase().trim() === text.toLowerCase() ||
          t["ชื่อคลัง/ถังเก็บ"].toLowerCase().trim() === text.toLowerCase() ||
          text.toLowerCase().includes(t["ชื่อคลัง/ถังเก็บ"].toLowerCase())
      );
      if (matchedTank) {
        setTankId(matchedTank.IDถัง);
        setPrice(matchedTank.ราคาน้ำมันอ้างอิง || 0);
        setUnit(matchedTank.หน่วยนับ && matchedTank.หน่วยนับ.trim() !== "" ? matchedTank.หน่วยนับ.trim() : "ลิตร");
        matchedFields.push(`ถังคลัง: ${matchedTank["ชื่อคลัง/ถังเก็บ"]}`);
      }

      const matchedVehicle = vehicles.find(
        (v) =>
          v.IDรถ.toLowerCase().trim() === text.toLowerCase() ||
          v["ทะเบียน/รหัสเครื่องจักร"].toLowerCase().trim() === text.toLowerCase()
      );
      if (matchedVehicle) {
        setVehiclePlate(matchedVehicle["ทะเบียน/รหัสเครื่องจักร"]);
        matchedFields.push(`ทะเบียนรถ: ${matchedVehicle["ทะเบียน/รหัสเครื่องจักร"]}`);

        const dMatch = drivers.find(
          (d) => d.IDพนักงาน === (matchedVehicle as any).IDพนักงาน || d.IDพนักงาน === matchedVehicle.IDรถ
        );
        if (dMatch) {
          setDriver(dMatch.ชื่อพนักงานขับรถ);
          matchedFields.push(`คนขับ: ${dMatch.ชื่อพนักงานขับรถ}`);
        }
      }

      const matchedDriver = drivers.find(
        (d) =>
          d.IDพนักงาน.toLowerCase().trim() === text.toLowerCase() ||
          d.ชื่อพนักงานขับรถ.toLowerCase().trim() === text.toLowerCase()
      );
      if (matchedDriver) {
        setDriver(matchedDriver.ชื่อพนักงานขับรถ);
        matchedFields.push(`คนขับ: ${matchedDriver.ชื่อพนักงานขับรถ}`);
      }

      const matchedProject = projects.find(
        (p) => p["ชื่อโครงการ/ไซต์งาน"].toLowerCase().trim() === text.toLowerCase()
      );
      if (matchedProject) {
        setProject(matchedProject["ชื่อโครงการ/ไซต์งาน"]);
        matchedFields.push(`โครงการ: ${matchedProject["ชื่อโครงการ/ไซต์งาน"]}`);
      }
    }

    if (matchedFields.length > 0) {
      setScanNotice(`สแกนสำเร็จ! เติมข้อมูล: ${matchedFields.join(" | ")}`);
    } else {
      setScanNotice(`สแกนพบข้อความ: "${text}" (ไม่ตรงกับทะเบียนรถหรือถังเก็บในระบบ)`);
    }

    setTimeout(() => setScanNotice(null), 6000);
  };

  useEffect(() => {
    if (show) {
      if (editMode && editingDisbursement) {
        setId(editingDisbursement.IDรายการ);
        setDate(editingDisbursement.วันที่);
        
        const matchedTank = tanks.find((t) => t["ชื่อคลัง/ถังเก็บ"] === editingDisbursement["ชื่อสินค้า (คลัง)"]);
        setTankId(matchedTank ? matchedTank.IDถัง : "");
        
        setPrice(editingDisbursement.ราคา);
        setUnit(matchedTank?.หน่วยนับ || (editingDisbursement.หน่วยนับ && editingDisbursement.หน่วยนับ.trim() !== "" ? editingDisbursement.หน่วยนับ.trim() : "ลิตร"));
        setQty(editingDisbursement.จำนวนที่จ่าย);
        setNotes(editingDisbursement.หมายเหตุ || "");
        setVehiclePlate(editingDisbursement.ทะเบียน || "");
        setDriver(editingDisbursement["ผู้เบิก/คนขับ"] || "");
        setMileageHours(editingDisbursement["เลขไมล์/ชั่วโมงการทำงาน"] || (editingDisbursement as any).เลขไมล์ || "");
        setProject(editingDisbursement.โครงการ || "");
        setChecker(editingDisbursement.ผู้ตรวจสอบ || "");
        setAttachments(editingDisbursement.เอกสารแนบ || []);
        setSignatureRecorder(editingDisbursement.ลายเซ็น || "");
        setSignatureRequester(editingDisbursement.ลายเซ็นผู้เบิก || "");
        setMileageGaugePhoto(editingDisbursement.เอกสารแนบ && editingDisbursement.เอกสารแนบ.length > 0 ? editingDisbursement.เอกสารแนบ[0] : null);
      } else {
        setId(generateNextId());
        setDate(new Date().toISOString().slice(0, 10));
        
        const targetTankId = initialTankId || "";
        setTankId(targetTankId);
        if (targetTankId) {
          const matched = tanks.find((t) => t.IDถัง === targetTankId);
          if (matched) {
            setPrice(matched.ราคาน้ำมันอ้างอิง || 0);
            setUnit(matched.หน่วยนับ && matched.หน่วยนับ.trim() !== "" ? matched.หน่วยนับ.trim() : "ลิตร");
          } else {
            setPrice("");
            setUnit("");
          }
        } else {
          setPrice("");
          setUnit("");
        }

        setQty("");
        setNotes("");
        setVehiclePlate("");
        setDriver("");
        setMileageHours("");
        setProject("");
        setChecker(currentUser?.Name || users[0]?.Name || "");
        setAttachments([]);
        setSignatureRecorder("");
        setSignatureRequester("");
        setMileageGaugePhoto(null);
      }
    }
  }, [show, editMode, editingDisbursement, initialTankId, tanks, currentUser, users]);

  const matchedTankObj = useMemo(() => tanks.find((t) => t.IDถัง === tankId), [tanks, tankId]);

  const fifoResult = useMemo(() => {
    if (!matchedTankObj) return null;
    return calculateFifoDisbursementCost(
      matchedTankObj["ชื่อคลัง/ถังเก็บ"],
      Number(qty) || 0,
      receipts,
      disbursements,
      matchedTankObj.ราคาน้ำมันอ้างอิง || 0,
      editMode && editingDisbursement ? editingDisbursement.IDรายการ : undefined
    );
  }, [matchedTankObj, qty, receipts, disbursements, editMode, editingDisbursement]);

  useEffect(() => {
    if (fifoResult && fifoResult.effectiveUnitPrice > 0) {
      setPrice(Number(fifoResult.effectiveUnitPrice.toFixed(4)));
    } else if (matchedTankObj) {
      setPrice(matchedTankObj.ราคาน้ำมันอ้างอิง || 0);
    }
  }, [fifoResult, matchedTankObj]);

  const handleTankChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    setTankId(val);
    const matched = tanks.find((t) => t.IDถัง === val);
    if (matched) {
      setUnit(matched.หน่วยนับ && matched.หน่วยนับ.trim() !== "" ? matched.หน่วยนับ.trim() : "ลิตร");
    }
  };

  const handleVehicleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setVehiclePlate(val);
    const matched = vehicles.find((v) => v["ทะเบียน/รหัสเครื่องจักร"] === val.trim());
    if (matched) {
      const dMatch = drivers.find((d) => d.IDพนักงาน === (matched as any).IDพนักงาน || d.IDพนักงาน === matched.IDรถ);
      if (dMatch) {
        setDriver(dMatch.ชื่อพนักงานขับรถ);
      }
    }
  };

  const calculatedTotal = (Number(qty) || 0) * (Number(price) || 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const matchedTank = tanks.find((t) => t.IDถัง === tankId);
    if (!matchedTank) return;

    const record: Disbursement = {
      IDรายการ: id,
      วันที่: date,
      "ชื่อสินค้า (คลัง)": matchedTank["ชื่อคลัง/ถังเก็บ"],
      ราคา: Number(price) || 0,
      หน่วยนับ: unit,
      จำนวนที่จ่าย: Number(qty) || 0,
      มูลค่ารวม: calculatedTotal,
      หมายเหตุ: notes,
      โครงการ: project,
      "ผู้เบิก/คนขับ": driver,
      ทะเบียน: vehiclePlate,
      "เลขไมล์/ชั่วโมงการทำงาน": mileageHours,
      ผู้บันทึก: editMode && editingDisbursement ? editingDisbursement.ผู้บันทึก : (currentUser ? currentUser.Name : ""),
      ผู้ตรวจสอบ: checker,
      สถานะ: editMode && editingDisbursement ? editingDisbursement.สถานะ : "รอตรวจสอบ",
      เอกสารแนบ: attachments,
      ลายเซ็น: signatureRecorder,
      ลายเซ็นผู้เบิก: signatureRequester,
    };

    onSubmit(record);
  };

  const checkers = users;

  return (
    <>
      <AnimatePresence>
        {show && (
          <motion.div
            key="disbursement-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4"
          >
            <motion.div
              key="disbursement-modal-card"
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ duration: 0.2 }}
            className="bg-white border-0 sm:border border-slate-200 shadow-2xl w-full max-w-4xl h-full sm:h-auto max-h-none sm:max-h-[90vh] rounded-none sm:rounded-3xl flex flex-col overflow-hidden"
          >
            {/* Sticky Header */}
            <div className="bg-gradient-to-r from-amber-600 via-amber-500 to-emerald-700 text-white px-5 sm:px-6 py-4 flex justify-between items-center sticky top-0 z-20 shrink-0 border-b border-amber-700/30 shadow-md">
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="p-2 bg-slate-950/20 text-white rounded-xl border border-white/20">
                  <ArrowUpFromLine className="w-5 h-5 shrink-0" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black tracking-tight text-white truncate">
                    {editMode ? `แก้ไขใบเบิกจ่ายพัสดุ (${id})` : "ลงทะเบียนเบิกจ่ายตัดสิทธิ์โควตาสต๊อก (Disbursement)"}
                  </h3>
                  <p className="text-[10px] text-amber-100 font-medium">บจก.บุรีรัมย์รังชัยก่อสร้าง — ระบบตัดจ่ายน้ำมัน & พัสดุ</p>
                </div>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setShowScanner(true)}
                  className="bg-slate-900 hover:bg-slate-800 text-amber-300 text-xs font-black px-3.5 py-2 rounded-xl shadow-md flex items-center space-x-1.5 transition cursor-pointer active:scale-95 border border-amber-400/30"
                >
                  <Scan className="w-4 h-4 text-amber-400" />
                  <span className="hidden sm:inline">สแกน QR Code</span>
                </button>
                <button 
                  onClick={onClose} 
                  className="text-amber-100 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition cursor-pointer"
                  aria-label="ปิด"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scan Notification Banner if scanned */}
            {scanNotice && (
              <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-2.5 flex items-center justify-between text-xs font-bold text-emerald-800">
                <div className="flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{scanNotice}</span>
                </div>
                <button
                  onClick={() => setScanNotice(null)}
                  className="text-emerald-600 hover:text-emerald-900 text-xs font-bold"
                >
                  ปิด
                </button>
              </div>
            )}

            {/* Scrollable Form Body */}
            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Left Column: Warehouse calculations */}
                <div className="space-y-3.5 bg-slate-50/80 p-4.5 rounded-2xl border border-slate-200/80 shadow-2xs">
                  <h4 className="text-xs font-black text-slate-800 border-b border-slate-200 pb-2 flex items-center space-x-2">
                    <span className="w-2 h-3.5 bg-amber-500 rounded-full"></span>
                    <span>1. ข้อมูลตัดจ่ายสิทธิ์คงคลัง</span>
                  </h4>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">ID รายการเบิกจ่าย</label>
                    <input
                      type="text"
                      readOnly
                      value={id}
                      className="w-full bg-slate-200/70 text-slate-700 rounded-xl px-3 py-2 text-xs font-mono font-bold border border-slate-200 focus:outline-none"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[10px] font-bold text-slate-500">ถังจัดเก็บ / บัตรเติมตัดพัสดุ</label>
                      <button
                        type="button"
                        onClick={() => setShowScanner(true)}
                        className="text-[10px] font-bold text-amber-600 hover:text-amber-800 flex items-center space-x-1 cursor-pointer"
                      >
                        <Scan className="w-3 h-3" />
                        <span>สแกน QR ถัง</span>
                      </button>
                    </div>
                    <select
                      required
                      value={tankId}
                      onChange={handleTankChange}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-amber-500 font-medium"
                    >
                      <option value="" disabled>-- เลือกถังเก็บตัดจ่าย --</option>
                      {tanks.map((t, idx) => (
                        <option key={`disb-tank-${idx}-${t.IDถัง || 'no-id'}`} value={t.IDถัง}>
                          {t["ชื่อคลัง/ถังเก็บ"]} ({t.ประเภทวัสดุ})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[10px] font-bold text-slate-500">ราคาน้ำมันอ้างอิง ({unit || "ลิตร"})</label>
                        <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300">
                          ⚡ FIFO อัตโนมัติ
                        </span>
                      </div>
                      <input
                        type="number"
                        step="any"
                        readOnly
                        value={price}
                        className="w-full bg-amber-50/70 text-amber-900 border border-amber-300/80 rounded-xl px-3 py-2 text-xs font-bold font-mono focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">หน่วยนับ</label>
                      <input
                        type="text"
                        readOnly
                        value={unit}
                        className="w-full bg-slate-200/70 text-slate-700 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">จำนวนที่เบิก ({unit || "ลิตร"})</label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        required
                        placeholder="0.00"
                        value={qty}
                        onChange={(e) => setQty(e.target.value === "" ? "" : parseFloat(e.target.value))}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-black bg-white text-slate-800 focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ยอดมูลค่ารวมทั้งสิ้น</label>
                      <input
                        type="text"
                        readOnly
                        value={calculatedTotal.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        className="w-full bg-amber-500 text-white border border-amber-600 rounded-xl px-3 py-2 text-xs font-black font-mono shadow-xs focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* FIFO LOT COSTING BREAKDOWN PANEL */}
                  {fifoResult && tankId && (
                    <div className="bg-gradient-to-br from-amber-50/90 to-slate-100 border border-amber-200/90 rounded-2xl p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between pb-1.5 border-b border-amber-200/70">
                        <div className="flex items-center space-x-1.5">
                          <Layers className="w-4 h-4 text-amber-600 shrink-0" />
                          <span className="font-extrabold text-slate-800 text-[11px]">
                            รายละเอียดล็อตคงเหลือ (คำนวณราคาแบบ FIFO)
                          </span>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          fifoResult.hasSufficientStock 
                            ? "bg-emerald-100 text-emerald-800 border-emerald-300" 
                            : "bg-rose-100 text-rose-800 border-rose-300"
                        }`}>
                          {fifoResult.hasSufficientStock 
                            ? `สต๊อกในล็อต: ${fifoResult.availableStockInLots.toLocaleString()} ${unit || "ลิตร"}` 
                            : `⚠️ สต๊อกไม่พอ (มี ${fifoResult.availableStockInLots.toLocaleString()} ${unit || "ลิตร"})`}
                        </span>
                      </div>

                      {/* Active Lots Summary */}
                      {fifoResult.activeLots.length === 0 ? (
                        <div className="text-[10px] text-slate-500 italic py-1 text-center bg-white/60 rounded-xl">
                          ยังไม่มีล็อตรับเข้าน้ำมันย้อนหลังในระบบ (ใช้อ้างอิงราคาตั้งต้นถัง)
                        </div>
                      ) : (
                        <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                          {fifoResult.activeLots.map((lot, idx) => {
                            const usedInThisDisbursement = fifoResult.lotsUsed.find((u) => u.receiptId === lot.receiptId);
                            return (
                              <div
                                key={`fifo-lot-${lot.receiptId}-${idx}`}
                                className={`p-2 rounded-xl border text-[10px] transition ${
                                  usedInThisDisbursement
                                    ? "bg-amber-100/80 border-amber-400 text-amber-950 shadow-2xs"
                                    : "bg-white/80 border-slate-200 text-slate-700"
                                }`}
                              >
                                <div className="flex items-center justify-between font-bold">
                                  <div className="flex items-center space-x-1">
                                    <span className="text-amber-700">ล็อตที่ {idx + 1}:</span>
                                    <span>{lot.receiptId}</span>
                                    {lot.merchantName && lot.merchantName !== "-" && (
                                      <span className="text-slate-500">({lot.merchantName})</span>
                                    )}
                                  </div>
                                  <span className="font-mono text-emerald-700 font-extrabold">
                                    ฿{lot.unitPrice.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / {unit || "ลิตร"}
                                  </span>
                                </div>

                                <div className="flex items-center justify-between text-[10px] mt-1 text-slate-600">
                                  <span>รับเข้า: {formatThaiDate(lot.receiptDate)}</span>
                                  <span>คงเหลือในล็อต: <strong>{lot.remainingQty.toLocaleString()}</strong> {unit || "ลิตร"}</span>
                                </div>

                                {usedInThisDisbursement && (
                                  <div className="mt-1 pt-1 border-t border-amber-300/60 flex items-center justify-between text-[10px] text-amber-900 font-black">
                                    <span className="flex items-center space-x-1">
                                      <Check className="w-3 h-3 text-amber-600" />
                                      <span>ดึงน้ำมันจากล็อตนี้:</span>
                                    </span>
                                    <span>
                                      {usedInThisDisbursement.qtyUsed.toLocaleString()} {unit || "ลิตร"} = ฿{usedInThisDisbursement.subtotal.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                                    </span>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Summary calculation highlight */}
                      {Number(qty) > 0 && (
                        <div className="pt-1.5 border-t border-amber-200/70 flex justify-between items-center text-[11px] font-black text-slate-800">
                          <span className="text-amber-800">ราคาเฉลี่ยสุทธิตามล็อต (FIFO):</span>
                          <span className="font-mono text-emerald-800 text-xs">
                            ฿{fifoResult.effectiveUnitPrice.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 4 })} / {unit || "ลิตร"}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">บันทึกเพิ่มเติม / หมายเหตุ</label>
                    <textarea
                      rows={2}
                      placeholder="เช่น ขนส่งดิน แคมป์สาม..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-amber-500 font-medium"
                    />
                  </div>
                </div>

                {/* Right Column: Driver & Vehicle */}
                <div className="space-y-3.5 bg-slate-50/80 p-4.5 rounded-2xl border border-slate-200/80 shadow-2xs">
                  <h4 className="text-xs font-black text-slate-800 border-b border-slate-200 pb-2 flex items-center space-x-2">
                    <span className="w-2 h-3.5 bg-amber-500 rounded-full"></span>
                    <span>2. ข้อมูลผู้เบิก & ทะเบียนรถ</span>
                  </h4>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">วันที่ทำรายการเบิก</label>
                    <input
                      type="date"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-amber-500 font-medium"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[10px] font-bold text-slate-500">ทะเบียนรถ / รหัสเครื่องจักร</label>
                      <button
                        type="button"
                        onClick={() => setShowScanner(true)}
                        className="text-[10px] font-bold text-amber-600 hover:text-amber-800 flex items-center space-x-1 cursor-pointer"
                      >
                        <Scan className="w-3 h-3" />
                        <span>สแกน QR ทะเบียน</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      list="vehicles-autocomplete"
                      placeholder="พิมพ์หรือเลือกทะเบียน เช่น 83-1234"
                      value={vehiclePlate}
                      onChange={handleVehicleChange}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-amber-500 font-bold"
                    />
                    <datalist id="vehicles-autocomplete">
                      {vehicles
                        .filter((v) => v["ทะเบียน/รหัสเครื่องจักร"] && v["ทะเบียน/รหัสเครื่องจักร"].trim())
                        .map((v, idx) => (
                          <option key={`disb-veh-${idx}-${v.IDรถ || 'no-id'}`} value={v["ทะเบียน/รหัสเครื่องจักร"]} />
                        ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">พนักงานขับรถ / ผู้เบิก</label>
                    <input
                      type="text"
                      required
                      list="drivers-autocomplete"
                      placeholder="พิมพ์หรือเลือกชื่อ-สกุลพนักงานขับขี่"
                      value={driver}
                      onChange={(e) => setDriver(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-amber-500 font-bold"
                    />
                    <datalist id="drivers-autocomplete">
                      {drivers && drivers.length > 0 ? (
                        drivers.map((d, idx) => (
                          <option key={`disb-drv-${idx}-${d.IDพนักงาน || 'no-id'}`} value={d.ชื่อพนักงานขับรถ || (d as any).พนักงานขับรถ} />
                        ))
                      ) : (
                        Array.from(
                          new Set(
                            vehicles
                              .map((v) => (v as any).พนักงานขับรถ || (v as any).พนักงานขับรถประจำคัน)
                              .filter((d): d is string => Boolean(d && d.trim()))
                          )
                        ).map((driverName, idx) => (
                          <option key={`disb-drvn-${idx}`} value={driverName} />
                        ))
                      )}
                    </datalist>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[10px] font-bold text-slate-500">เลขไมล์ / ชั่วโมงการทำงาน (กม. / ชม.)</label>
                      <div className="flex items-center space-x-1">
                        <button
                          type="button"
                          onClick={() => setShowGaugeCamera(true)}
                          className="text-[10px] font-bold text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-lg flex items-center space-x-1 cursor-pointer transition shadow-2xs"
                        >
                          <Gauge className="w-3 h-3 text-amber-600" />
                          <span>ถ่ายรูปเรือนไมล์</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => mileageCameraInputRef.current?.click()}
                          className="text-[10px] font-bold text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 px-2 py-0.5 rounded-lg flex items-center space-x-1 cursor-pointer transition sm:hidden"
                          title="กล้องถ่ายภาพเรือนไมล์"
                        >
                          <Camera className="w-3 h-3 text-slate-600" />
                        </button>
                      </div>
                    </div>
                    <input
                      ref={mileageCameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={handleNativeGaugeCameraUpload}
                    />
                    <input
                      type="text"
                      placeholder="เช่น 145,200 กม. หรือ 3,450 ชม."
                      value={mileageHours}
                      onChange={(e) => setMileageHours(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-amber-500 font-bold"
                    />

                    {/* Mileage Gauge Photo Badge Preview */}
                    {mileageGaugePhoto && (
                      <div className="mt-2 bg-amber-50/90 border border-amber-200 rounded-xl p-2 flex items-center justify-between gap-2 shadow-2xs">
                        <div className="flex items-center space-x-2.5 min-w-0">
                          <div className="w-11 h-11 bg-slate-900 rounded-lg overflow-hidden shrink-0 border border-amber-300">
                            <img
                              src={mileageGaugePhoto}
                              alt="ภาพหน้าปัดเรือนไมล์"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center space-x-1">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span className="text-xs font-black text-amber-950 truncate">แนบรูปเรือนไมล์แล้ว</span>
                            </div>
                            <span className="text-[10px] font-bold text-amber-700 block truncate">
                              รูปถ่ายหน้าปัด ณ เวลาเติมน้ำมัน
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center space-x-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPreviewImage(mileageGaugePhoto)}
                            className="p-1 bg-white hover:bg-amber-100 text-amber-800 rounded-lg border border-amber-200 transition cursor-pointer"
                            title="ขยายดูรูป"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowGaugeCamera(true)}
                            className="p-1 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg font-bold text-[10px] transition cursor-pointer px-1.5"
                            title="ถ่ายใหม่"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAttachments((prev) => prev.filter((item) => item !== mileageGaugePhoto));
                              setMileageGaugePhoto(null);
                            }}
                            className="p-1 bg-white hover:bg-rose-50 text-rose-600 rounded-lg border border-slate-200 transition cursor-pointer"
                            title="ลบรูปเรือนไมล์"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">แคมป์โครงการก่อสร้าง</label>
                    <select
                      required
                      value={project}
                      onChange={(e) => setProject(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-amber-500 font-medium"
                    >
                      <option value="" disabled>-- เลือกโครงการ --</option>
                      {projects.map((p, idx) => (
                        <option key={`disb-proj-${idx}-${p["ชื่อโครงการ/ไซต์งาน"] || 'no-proj'}`} value={p["ชื่อโครงการ/ไซต์งาน"]}>
                          {p["ชื่อโครงการ/ไซต์งาน"]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">พนักงานบันทึก</label>
                      <input
                        type="text"
                        readOnly
                        value={editMode && editingDisbursement ? editingDisbursement.ผู้บันทึก : (currentUser ? currentUser.Name : "")}
                        className="w-full bg-slate-200/70 text-slate-700 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ผู้ตรวจสอบสิทธิ์</label>
                      <select
                        value={checker}
                        onChange={(e) => setChecker(e.target.value)}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-amber-500 font-medium"
                      >
                        <option value="">-- ไม่บังคับตรวจสอบ --</option>
                        {checkers.map((u, idx) => (
                          <option key={`disb-chk-${idx}-${u.Username || 'no-usr'}`} value={u.Name}>
                            {u.Name} ({u.Role})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* 4. Document Attachments & Photo Capture (FULL WIDTH BOTTOM SPAN) */}
                <div className="col-span-full md:col-span-2 space-y-3.5 bg-slate-50/80 p-4.5 rounded-2xl border border-slate-200/80 shadow-2xs">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <h4 className="text-xs font-black text-slate-800 flex items-center space-x-2">
                      <span className="w-2 h-3.5 bg-amber-500 rounded-full"></span>
                      <span>4. เอกสารแนบหลักฐาน & ภาพถ่าย</span>
                    </h4>
                    <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                      {attachments.length} ไฟล์แนบ
                    </span>
                  </div>

                  {/* Hidden inputs for camera capture & file picker */}
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={handleFileUpload}
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,.pdf,.doc,.docx"
                    multiple
                    className="hidden"
                    onChange={handleFileUpload}
                  />

                  {uploadStatusMsg && (
                    <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-xs font-bold text-amber-900 flex items-center space-x-2 animate-pulse">
                      <div className="w-3.5 h-3.5 border-2 border-amber-600 border-t-transparent rounded-full animate-spin"></div>
                      <span>{uploadStatusMsg}</span>
                    </div>
                  )}

                  {/* Attachment Actions */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <button
                      type="button"
                      onClick={() => setShowGaugeCamera(true)}
                      className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold py-2.5 px-3 rounded-xl flex items-center justify-center space-x-2 shadow-xs transition cursor-pointer active:scale-98 whitespace-nowrap"
                    >
                      <Gauge className="w-4 h-4 shrink-0 text-amber-200" />
                      <span>ถ่ายรูปเรือนไมล์/หน้าปัด</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black py-2.5 px-3 rounded-xl flex items-center justify-center space-x-2 shadow-xs transition cursor-pointer active:scale-98 whitespace-nowrap"
                    >
                      <Camera className="w-4 h-4 shrink-0 text-slate-950" />
                      <span>ถ่ายรูปทั่วไปด้วยกล้อง</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold py-2.5 px-3 rounded-xl flex items-center justify-center space-x-2 shadow-2xs transition cursor-pointer active:scale-98 whitespace-nowrap"
                    >
                      <Paperclip className="w-4 h-4 shrink-0 text-slate-500" />
                      <span>เลือกไฟล์เอกสาร/รูปภาพ</span>
                    </button>
                  </div>

                  {/* Dual Signature Cards (2 กรอบลงนามผ่านหน้าจอ: ผู้บันทึก & ผู้เบิก) */}
                  <div className="space-y-2 bg-indigo-50/60 border border-indigo-200/90 rounded-2xl p-3.5">
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center space-x-1.5">
                        <PenTool className="w-4 h-4 text-indigo-700" />
                        <span className="text-xs font-black text-indigo-950">ส่วนลงนามผ่านหน้าจอ (Digital Signature 2 กรอบ)</span>
                      </div>
                      <span className="text-[10px] font-extrabold text-indigo-800 bg-indigo-100 border border-indigo-200 px-2.5 py-0.5 rounded-full">
                        {signatureRecorder && signatureRequester ? "✅ เซ็นครบ 2 ฝ่าย" : (signatureRecorder || signatureRequester ? "⏳ เซ็นแล้ว 1 ฝ่าย" : "⚠️ ยังไม่ได้ลงนาม")}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* กรอบ 1: ผู้บันทึกข้อมูล */}
                      <div className="bg-white border-2 border-indigo-100/90 hover:border-indigo-300 rounded-xl p-3 space-y-2 relative shadow-2xs transition">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                          <div>
                            <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">กรอบที่ 1: ผู้บันทึกข้อมูล</span>
                            <span className="text-xs font-black text-slate-800 truncate block">
                              👤 {editMode && editingDisbursement ? editingDisbursement.ผู้บันทึก : (currentUser ? currentUser.Name : "ผู้บันทึกข้อมูล")}
                            </span>
                          </div>
                          {signatureRecorder ? (
                            <span className="text-[9px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full shrink-0">
                              ✅ ลงนามแล้ว
                            </span>
                          ) : (
                            <span className="text-[9px] font-black bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full shrink-0">
                              ⏳ รอลายเซ็น
                            </span>
                          )}
                        </div>

                        <div className="h-20 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-center overflow-hidden relative">
                          {signatureRecorder ? (
                            <img src={signatureRecorder} alt="ลายเซ็นผู้บันทึก" referrerPolicy="no-referrer" className="max-h-full max-w-full object-contain p-1" />
                          ) : (
                            <div className="text-center p-2">
                              <PenTool className="w-5 h-5 text-slate-300 mx-auto mb-1" />
                              <span className="text-[10px] text-slate-400 font-bold block">กรอบเซ็นลายเซ็นผู้บันทึก</span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center space-x-1.5 pt-0.5">
                          <button
                            type="button"
                            onClick={() => setActiveSignatory("recorder")}
                            className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold py-2 px-2.5 rounded-lg transition flex items-center justify-center space-x-1.5 cursor-pointer active:scale-95 shadow-2xs"
                          >
                            <PenTool className="w-3.5 h-3.5 text-indigo-200" />
                            <span>{signatureRecorder ? "แก้ไขลายเซ็น" : "เซ็นชื่อผู้บันทึก"}</span>
                          </button>
                          {signatureRecorder && (
                            <button
                              type="button"
                              onClick={() => setSignatureRecorder("")}
                              className="text-xs text-rose-600 hover:text-rose-800 font-bold p-2 rounded-lg border border-rose-200 bg-rose-50 cursor-pointer"
                              title="ลบลายเซ็นผู้บันทึก"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* กรอบ 2: ผู้เบิก / พนักงานขับรถ */}
                      <div className="bg-white border-2 border-indigo-100/90 hover:border-indigo-300 rounded-xl p-3 space-y-2 relative shadow-2xs transition">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                          <div>
                            <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">กรอบที่ 2: ผู้เบิก / พนักงานขับรถ</span>
                            <span className="text-xs font-black text-slate-800 truncate block">
                              🚛 {driver || (editMode && editingDisbursement ? editingDisbursement["ผู้เบิก/คนขับ"] : "ผู้เบิก / พนักงานขับรถ")}
                            </span>
                          </div>
                          {signatureRequester ? (
                            <span className="text-[9px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full shrink-0">
                              ✅ ลงนามแล้ว
                            </span>
                          ) : (
                            <span className="text-[9px] font-black bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full shrink-0">
                              ⏳ รอลายเซ็น
                            </span>
                          )}
                        </div>

                        <div className="h-20 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-center overflow-hidden relative">
                          {signatureRequester ? (
                            <img src={signatureRequester} alt="ลายเซ็นผู้เบิก" referrerPolicy="no-referrer" className="max-h-full max-w-full object-contain p-1" />
                          ) : (
                            <div className="text-center p-2">
                              <PenTool className="w-5 h-5 text-slate-300 mx-auto mb-1" />
                              <span className="text-[10px] text-slate-400 font-bold block">กรอบเซ็นลายเซ็นผู้เบิก</span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center space-x-1.5 pt-0.5">
                          <button
                            type="button"
                            onClick={() => setActiveSignatory("requester")}
                            className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold py-2 px-2.5 rounded-lg transition flex items-center justify-center space-x-1.5 cursor-pointer active:scale-95 shadow-2xs"
                          >
                            <PenTool className="w-3.5 h-3.5 text-indigo-200" />
                            <span>{signatureRequester ? "แก้ไขลายเซ็น" : "เซ็นชื่อผู้เบิก"}</span>
                          </button>
                          {signatureRequester && (
                            <button
                              type="button"
                              onClick={() => setSignatureRequester("")}
                              className="text-xs text-rose-600 hover:text-rose-800 font-bold p-2 rounded-lg border border-rose-200 bg-rose-50 cursor-pointer"
                              title="ลบลายเซ็นผู้เบิก"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Attachment Thumbnails */}
                  {attachments.length === 0 ? (
                    <div className="border border-dashed border-slate-300 rounded-xl p-4 text-center bg-white">
                      <ImageIcon className="w-6 h-6 text-slate-300 mx-auto mb-1" />
                      <p className="text-xs font-bold text-slate-500">ยังไม่มีเอกสารหรือรูปถ่ายแนบ</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        สามารถถ่ายรูปใบเบิก, หัวจ่ายมิเตอร์ หรือรูปถ่ายการเติมพัสดุเข้าเครื่องจักรได้
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 pt-1">
                      {attachments.map((att, index) => {
                        const isImage = att.startsWith("data:image/");
                        const displaySrc = att;

                        return (
                          <div
                            key={`disb-modal-att-${index}`}
                            className="relative group rounded-xl overflow-hidden border border-slate-200 bg-white aspect-square flex flex-col items-center justify-center shadow-xs"
                          >
                            {isImage ? (
                              <img
                                src={displaySrc}
                                alt={`เอกสารแนบ ${index + 1}`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="p-2 text-center">
                                <FileText className="w-8 h-8 text-amber-500 mx-auto mb-1" />
                                <span className="text-[9px] font-bold text-slate-600 block truncate max-w-[70px]">
                                  เอกสาร #{index + 1}
                                </span>
                              </div>
                            )}

                            {/* Hover Overlay */}
                            <div className="absolute inset-0 bg-slate-900/70 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center space-x-2">
                              {isImage && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewImage(displaySrc)}
                                  className="p-1.5 bg-white/20 hover:bg-white text-white hover:text-slate-900 rounded-lg transition cursor-pointer"
                                  title="ขยายดูรูป"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleRemoveAttachment(index)}
                                className="p-1.5 bg-rose-500/80 hover:bg-rose-600 text-white rounded-lg transition cursor-pointer"
                                title="ลบไฟล์แนบ"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Submit trigger button inside form for accessibility */}
              <button type="submit" id="disbursement-submit-hidden" className="hidden" />
            </form>

            {/* Sticky Action Footer */}
            <div className="sticky bottom-0 z-20 shrink-0 bg-white border-t border-slate-200 p-3 sm:p-4 shadow-lg flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 hidden sm:inline">
                {editMode ? "โหมดแก้ไขรายการเบิก" : "บันทึกตัดจ่ายคงคลัง"}
              </span>
              <div className="flex items-center space-x-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 sm:flex-initial text-xs text-slate-600 hover:text-slate-800 border border-slate-300 px-4 py-3 sm:py-2.5 rounded-xl font-bold cursor-pointer transition text-center"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    const btn = document.getElementById("disbursement-submit-hidden");
                    if (btn) btn.click();
                  }}
                  className="flex-1 sm:flex-initial text-xs text-slate-950 bg-amber-500 hover:bg-amber-600 px-6 py-3 sm:py-2.5 rounded-xl font-black shadow-md cursor-pointer transition text-center active:scale-98"
                >
                  {editMode ? "บันทึกการแก้ไข" : "ลงบันทึกเบิกพัสดุและน้ำมัน"}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}

        {/* Fullscreen Image Preview Lightbox */}
        {previewImage && (
          <motion.div
            key="disbursement-preview-image-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div className="relative max-w-3xl max-h-[90vh] flex flex-col items-center justify-center">
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="absolute -top-10 right-0 text-white hover:text-amber-400 p-2 cursor-pointer transition"
              >
                <X className="w-6 h-6 text-white" />
              </button>
              <img
                src={previewImage}
                alt="ดูรูปแนบขนาดเต็ม"
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[80vh] rounded-2xl object-contain shadow-2xl border border-slate-800"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* QR Code Scanner Modal */}
      <QrScannerModal
        show={showScanner}
        onClose={() => setShowScanner(false)}
        onScanSuccess={handleQrScanSuccess}
        title="สแกน QR Code เบิกจ่ายพัสดุ"
        subtitle="สแกน QR Code ถังน้ำมัน ทะเบียนรถยนต์ หรือบัตรพนักงานเพื่อดึงข้อมูลอัตโนมัติ"
      />

      {/* Signature Pad Modal */}
      <SignaturePadModal
        show={activeSignatory !== null}
        title={activeSignatory === "recorder" ? "ลงนามดิจิทัล: กรอบที่ 1 ผู้บันทึกข้อมูล" : "ลงนามดิจิทัล: กรอบที่ 2 ผู้เบิก / พนักงานขับรถ"}
        signatoryName={
          activeSignatory === "recorder"
            ? (editMode && editingDisbursement ? editingDisbursement.ผู้บันทึก : (currentUser ? currentUser.Name : "ผู้บันทึกข้อมูล"))
            : (driver || (editMode && editingDisbursement ? editingDisbursement["ผู้เบิก/คนขับ"] : "ผู้เบิก / พนักงานขับรถ"))
        }
        initialSignature={activeSignatory === "recorder" ? signatureRecorder : signatureRequester}
        onClose={() => setActiveSignatory(null)}
        onSave={(sigData) => {
          if (activeSignatory === "recorder") {
            setSignatureRecorder(sigData);
          } else if (activeSignatory === "requester") {
            setSignatureRequester(sigData);
          }
          setActiveSignatory(null);
        }}
      />

      {/* Mileage Gauge Camera Modal */}
      <MileageGaugeCameraModal
        show={showGaugeCamera}
        onClose={() => setShowGaugeCamera(false)}
        onCaptureSuccess={handleGaugePhotoSuccess}
      />
    </>
  );
}
