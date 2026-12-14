/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import { ArrowDownToLine, X, QrCode, Scan, CheckCircle2, Camera, Paperclip, Trash2, Eye, FileText, Image as ImageIcon, PenTool } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Tank, Merchant, Project, User, Receipt } from "../types";
import QrScannerModal from "./QrScannerModal";
import SignaturePadModal from "./SignaturePadModal";
import { fileToDataUrl } from "../utils/fileToDataUrl";

interface ReceiptModalProps {
  show: boolean;
  editMode: boolean;
  editingReceipt: Receipt | null;
  initialTankId?: string;
  tanks: Tank[];
  merchants: Merchant[];
  projects: Project[];
  users: User[];
  currentUser: User | null;
  onClose: () => void;
  onSubmit: (data: Receipt) => void;
  generateNextId: () => string;
}

function formatNumber(num: number, decimals = 2) {
  if (num === null || num === undefined || isNaN(num)) return "0.00";
  return Number(num).toLocaleString("th-TH", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export default function ReceiptModal({
  show,
  editMode,
  editingReceipt,
  initialTankId,
  tanks,
  merchants,
  projects,
  users,
  currentUser,
  onClose,
  onSubmit,
  generateNextId,
}: ReceiptModalProps) {
  const [id, setId] = useState("");
  const [date, setDate] = useState("");
  const [merchant, setMerchant] = useState("");
  const [tankId, setTankId] = useState("");
  const [po, setPo] = useState("");
  const [delivery, setDelivery] = useState("");
  const [category, setCategory] = useState("");
  const [qty, setQty] = useState<number | "">("");
  const [unit, setUnit] = useState("");
  const [price, setPrice] = useState<number | "">("");
  const [otherCost, setOtherCost] = useState<number | "">("");
  const [project, setProject] = useState("");
  const [deliveryPlace, setDeliveryPlace] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [paymentDate, setPaymentDate] = useState("");
  const [checker, setChecker] = useState("");
  const [notes, setNotes] = useState("");
  const [showScanner, setShowScanner] = useState(false);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [signatureRecorder, setSignatureRecorder] = useState("");
  const [signatureDeliverer, setSignatureDeliverer] = useState("");
  const [activeSignatory, setActiveSignatory] = useState<"recorder" | "deliverer" | null>(null);

  const [attachments, setAttachments] = useState<string[]>([]);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [uploadStatusMsg, setUploadStatusMsg] = useState<string | null>(null);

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
          setUnit(matched.หน่วยนับ && matched.หน่วยนับ.trim() !== "" ? matched.หน่วยนับ.trim() : "ลิตร");
          setPrice(matched.ราคาน้ำมันอ้างอิง || 0);
          setCategory(matched.ประเภทวัสดุ || "ทั่วไป");
          matchedFields.push(`ถังเก็บ: ${matched["ชื่อคลัง/ถังเก็บ"]}`);
        }
      }

      const rawMerchant = parsed.merchant || parsed.ร้านค้า || parsed.ผู้ค้า || parsed.IDผู้ค้า;
      if (rawMerchant) {
        const matchedM = merchants.find(
          (m) =>
            m.IDผู้ค้า.toLowerCase().trim() === String(rawMerchant).toLowerCase().trim() ||
            m["ชื่อร้านค้า/ผู้ให้บริการ"].toLowerCase().trim() === String(rawMerchant).toLowerCase().trim()
        );
        if (matchedM) {
          setMerchant(matchedM["ชื่อร้านค้า/ผู้ให้บริการ"]);
          matchedFields.push(`ร้านค้า: ${matchedM["ชื่อร้านค้า/ผู้ให้บริการ"]}`);
        }
      }

      if (parsed.po || parsed["เลขที่ใบสั่งชื้อ (PO)"]) {
        const val = String(parsed.po || parsed["เลขที่ใบสั่งชื้อ (PO)"]);
        setPo(val);
        matchedFields.push(`PO: ${val}`);
      }
      if (parsed.delivery || parsed.เลขที่ใบส่งสินค้า) {
        const val = String(parsed.delivery || parsed.เลขที่ใบส่งสินค้า);
        setDelivery(val);
        matchedFields.push(`ใบส่งสินค้า: ${val}`);
      }
      if (parsed.qty || parsed.จำนวนที่ซื้อ || parsed.จำนวน) {
        const val = Number(parsed.qty || parsed.จำนวนที่ซื้อ || parsed.จำนวน);
        if (!isNaN(val)) {
          setQty(val);
          matchedFields.push(`จำนวน: ${val}`);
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
        setUnit(matchedTank.หน่วยนับ && matchedTank.หน่วยนับ.trim() !== "" ? matchedTank.หน่วยนับ.trim() : "ลิตร");
        setPrice(matchedTank.ราคาน้ำมันอ้างอิง || 0);
        setCategory(matchedTank.ประเภทวัสดุ || "ทั่วไป");
        matchedFields.push(`ถังเก็บ: ${matchedTank["ชื่อคลัง/ถังเก็บ"]}`);
      }

      const matchedMerchant = merchants.find(
        (m) =>
          m.IDผู้ค้า.toLowerCase().trim() === text.toLowerCase() ||
          m["ชื่อร้านค้า/ผู้ให้บริการ"].toLowerCase().trim() === text.toLowerCase()
      );
      if (matchedMerchant) {
        setMerchant(matchedMerchant["ชื่อร้านค้า/ผู้ให้บริการ"]);
        matchedFields.push(`ร้านค้า: ${matchedMerchant["ชื่อร้านค้า/ผู้ให้บริการ"]}`);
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
      setScanNotice(`สแกนพบข้อความ: "${text}" (ไม่ตรงกับรหัสถัง/ผู้ค้าในระบบ)`);
    }

    setTimeout(() => setScanNotice(null), 6000);
  };

  useEffect(() => {
    if (show) {
      if (editMode && editingReceipt) {
        setId(editingReceipt.IDรายการ);
        setDate(editingReceipt.วันที่รับเข้า);
        setMerchant(editingReceipt.ร้านค้า);
        
        const matchedTank = tanks.find((t) => t["ชื่อคลัง/ถังเก็บ"] === editingReceipt["ชื่อสินค้า (คลัง)"]);
        setTankId(matchedTank ? matchedTank.IDถัง : "");
        
        setPo(editingReceipt["เลขที่ใบสั่งชื้อ (PO)"] || "");
        setDelivery(editingReceipt.เลขที่ใบส่งสินค้า || "");
        setCategory(editingReceipt.ประเภทวัสดุ);
        setQty(editingReceipt.จำนวนที่ซื้อ);
        setUnit(matchedTank?.หน่วยนับ || (editingReceipt.หน่วยนับ && editingReceipt.หน่วยนับ.trim() !== "" ? editingReceipt.หน่วยนับ.trim() : "ลิตร"));
        setPrice(editingReceipt.ราคา);
        setOtherCost(editingReceipt.ต้นทุนอื่นๆ || 0);
        setProject(editingReceipt.โครงการ);
        setDeliveryPlace(editingReceipt.สถานที่ส่ง || "");
        setDueDate(editingReceipt.วันที่ครบกำหนดจ่าย || "");
        setPaymentDate(editingReceipt.วันที่จ่าย || "");
        setChecker(editingReceipt.ผู้ตรวจสอบ || "");
        setNotes(editingReceipt.หมายเหตุ || "");
        setAttachments(editingReceipt.เอกสารแนบ || []);
        setSignatureRecorder(editingReceipt.ลายเซ็น || "");
        setSignatureDeliverer(editingReceipt.ลายเซ็นผู้ส่งสินค้า || "");
      } else {
        setId(generateNextId());
        setDate(new Date().toISOString().slice(0, 10));
        setMerchant("");
        
        const targetTankId = initialTankId || "";
        setTankId(targetTankId);
        if (targetTankId) {
          const matched = tanks.find((t) => t.IDถัง === targetTankId);
          if (matched) {
            setCategory(matched.ประเภทวัสดุ || "");
            setPrice(matched.ราคาน้ำมันอ้างอิง || "");
            setUnit(matched.หน่วยนับ && matched.หน่วยนับ.trim() !== "" ? matched.หน่วยนับ.trim() : "ลิตร");
          } else {
            setCategory("");
            setPrice("");
            setUnit("");
          }
        } else {
          setCategory("");
          setPrice("");
          setUnit("");
        }

        setPo("");
        setDelivery("");
        setQty("");
        setOtherCost(0);
        setProject("");
        setDeliveryPlace("");
        setDueDate("");
        setPaymentDate("");
        setChecker(currentUser?.Name || users[0]?.Name || "");
        setNotes("");
        setAttachments([]);
        setSignatureRecorder("");
        setSignatureDeliverer("");
      }
    }
  }, [show, editMode, editingReceipt, initialTankId, tanks, currentUser, users]);

  const handleTankChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    setTankId(val);
    const matched = tanks.find((t) => t.IDถัง === val);
    if (matched) {
      setUnit(matched.หน่วยนับ && matched.หน่วยนับ.trim() !== "" ? matched.หน่วยนับ.trim() : "ลิตร");
      setPrice(matched.ราคาน้ำมันอ้างอิง || 0);
      setCategory(matched.ประเภทวัสดุ || "ทั่วไป");
    }
  };

  const calculatedTotal = ((Number(qty) || 0) * (Number(price) || 0)) + (Number(otherCost) || 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const matchedTank = tanks.find((t) => t.IDถัง === tankId);
    if (!matchedTank) return;

    const record: Receipt = {
      IDรายการ: id,
      วันที่รับเข้า: date,
      ร้านค้า: merchant,
      "ชื่อสินค้า (คลัง)": matchedTank["ชื่อคลัง/ถังเก็บ"],
      ประเภทวัสดุ: category || "ทั่วไป",
      ราคา: Number(price) || 0,
      หน่วยนับ: unit,
      จำนวนที่ซื้อ: Number(qty) || 0,
      ต้นทุนอื่นๆ: Number(otherCost) || 0,
      มูลค่ารวม: calculatedTotal,
      หมายเหตุ: notes,
      โครงการ: project,
      "เลขที่ใบสั่งชื้อ (PO)": po,
      เลขที่ใบส่งสินค้า: delivery,
      สถานที่ส่ง: deliveryPlace,
      วันที่ครบกำหนดจ่าย: dueDate,
      วันที่จ่าย: paymentDate,
      ผู้บันทึก: editMode && editingReceipt ? editingReceipt.ผู้บันทึก : (currentUser ? currentUser.Name : ""),
      ผู้ตรวจสอบ: checker,
      สถานะ: editMode && editingReceipt ? editingReceipt.สถานะ : "รอตรวจสอบ",
      เอกสารแนบ: attachments,
      ลายเซ็น: signatureRecorder,
      ลายเซ็นผู้ส่งสินค้า: signatureDeliverer,
    };

    onSubmit(record);
  };

  const checkers = users;

  return (
    <>
      <AnimatePresence>
        {show && (
          <motion.div
            key="receipt-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4"
          >
            <motion.div
              key="receipt-modal-card"
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ duration: 0.2 }}
              className="bg-white border-0 sm:border border-slate-200 shadow-2xl w-full max-w-5xl h-full sm:h-auto max-h-none sm:max-h-[90vh] rounded-none sm:rounded-3xl flex flex-col overflow-hidden"
            >
              {/* Sticky Header */}
            <div className="bg-gradient-to-r from-[#001d4a] via-[#003882] to-[#004b23] text-white px-5 sm:px-6 py-4 flex justify-between items-center sticky top-0 z-20 shrink-0 border-b border-emerald-900/50 shadow-md">
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="p-2 bg-emerald-500/20 text-emerald-300 rounded-xl border border-emerald-400/30">
                  <ArrowDownToLine className="w-5 h-5 shrink-0" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black tracking-tight text-white truncate">
                    {editMode ? `แก้ไขบันทึกรับวัสดุเข้าคลัง (${id})` : "ลงบันทึกรับวัสดุเข้าคลังพัสดุ (Receipt)"}
                  </h3>
                  <p className="text-[10px] text-emerald-200 font-medium">บจก.บุรีรัมย์รังชัยก่อสร้าง — ระบบคลังสินค้า BTC SDMS</p>
                </div>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setShowScanner(true)}
                  className="bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold px-3.5 py-2 rounded-xl shadow-md flex items-center space-x-1.5 transition cursor-pointer active:scale-95"
                >
                  <Scan className="w-4 h-4 text-white" />
                  <span className="hidden sm:inline">สแกน QR Code</span>
                </button>
                <button 
                  onClick={onClose} 
                  className="text-slate-300 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition cursor-pointer"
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
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* 1. Document Data */}
                <div className="space-y-3.5 bg-slate-50/80 p-4.5 rounded-2xl border border-slate-200/80 shadow-2xs">
                  <h4 className="text-xs font-black text-slate-800 border-b border-slate-200 pb-2 flex items-center space-x-2">
                    <span className="w-2 h-3.5 bg-blue-600 rounded-full"></span>
                    <span>1. เอกสารการสั่งซื้อ & คู่ค้า</span>
                  </h4>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">ID รายการ</label>
                    <input
                      type="text"
                      readOnly
                      value={id}
                      className="w-full bg-slate-200/70 text-slate-700 rounded-xl px-3 py-2 text-xs font-mono font-bold border border-slate-200 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">วันที่รับพัสดุเข้าคลัง</label>
                    <input
                      type="date"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">ร้านค้า / คู่ค้า</label>
                    <select
                      required
                      value={merchant}
                      onChange={(e) => setMerchant(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-medium"
                    >
                      <option value="" disabled>-- เลือกผู้ค้าจัดซื้อ --</option>
                      {merchants.map((m, idx) => (
                        <option key={`rcpt-mch-${idx}-${m.IDผู้ค้า || 'no-mch'}`} value={m["ชื่อร้านค้า/ผู้ให้บริการ"]}>
                          {m["ชื่อร้านค้า/ผู้ให้บริการ"]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">เลขที่ใบสั่งซื้อ (PO)</label>
                    <input
                      type="text"
                      placeholder="เช่น PO-2026-XXXX"
                      value={po}
                      onChange={(e) => setPo(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs uppercase bg-white text-slate-800 focus:ring-2 focus:ring-blue-500 font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">เลขที่บิล / ใบส่งของ</label>
                    <input
                      type="text"
                      placeholder="เช่น DO-XXXXXX"
                      value={delivery}
                      onChange={(e) => setDelivery(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-blue-500 font-medium"
                    />
                  </div>
                </div>

                {/* 2. Warehouse Cost */}
                <div className="space-y-3.5 bg-slate-50/80 p-4.5 rounded-2xl border border-slate-200/80 shadow-2xs">
                  <h4 className="text-xs font-black text-slate-800 border-b border-slate-200 pb-2 flex items-center space-x-2">
                    <span className="w-2 h-3.5 bg-emerald-600 rounded-full"></span>
                    <span>2. ข้อมูลพัสดุ & ราคากลาง</span>
                  </h4>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[10px] font-bold text-slate-500">เลือกถังเก็บ/สิทธิ์คลังปลายทาง</label>
                      <button
                        type="button"
                        onClick={() => setShowScanner(true)}
                        className="text-[10px] font-bold text-emerald-600 hover:text-emerald-800 flex items-center space-x-1 cursor-pointer"
                      >
                        <Scan className="w-3 h-3" />
                        <span>สแกน QR ถัง</span>
                      </button>
                    </div>
                    <select
                      required
                      value={tankId}
                      onChange={handleTankChange}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-emerald-500 font-medium"
                    >
                      <option value="" disabled>-- เลือกถังคลัง --</option>
                      {tanks.map((t, idx) => (
                        <option key={`rcpt-tank-${idx}-${t.IDถัง || 'no-id'}`} value={t.IDถัง}>
                          {t["ชื่อคลัง/ถังเก็บ"]} ({t.ประเภทวัสดุ})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">หมวดหมู่</label>
                    <input
                      type="text"
                      readOnly
                      placeholder="ดึงจากถังเก็บระบบอัตโนมัติ"
                      value={category}
                      className="w-full bg-slate-200/70 text-slate-700 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none border border-slate-200"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">จำนวนที่ซื้อ</label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        required
                        placeholder="0.00"
                        value={qty}
                        onChange={(e) => setQty(e.target.value === "" ? "" : parseFloat(e.target.value))}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-black bg-white text-slate-800 focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">หน่วยนับ</label>
                      <input
                        type="text"
                        readOnly
                        value={unit}
                        className="w-full bg-slate-200/70 text-slate-700 rounded-xl px-3 py-2 text-xs focus:outline-none border border-slate-200 font-bold"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ราคาต่อหน่วย (บาท)</label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        required
                        placeholder="0.00"
                        value={price}
                        onChange={(e) => setPrice(e.target.value === "" ? "" : parseFloat(e.target.value))}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-emerald-500 font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ค่าขนส่ง/บริการอื่น</label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        placeholder="0.00"
                        value={otherCost}
                        onChange={(e) => setOtherCost(e.target.value === "" ? "" : parseFloat(e.target.value))}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-emerald-500 font-medium"
                      />
                    </div>
                  </div>
                  <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 p-3.5 rounded-2xl shadow-2xs">
                    <span className="block text-[10px] font-bold text-emerald-800">ราคามูลค่าสุทธิสุทธิ (บาท):</span>
                    <span className="text-xl font-black text-emerald-900 font-mono">
                      {formatNumber(calculatedTotal, 2)} บาท
                    </span>
                  </div>
                </div>

                {/* 3. Site and Checker */}
                <div className="space-y-3.5 bg-slate-50/80 p-4.5 rounded-2xl border border-slate-200/80 shadow-2xs">
                  <h4 className="text-xs font-black text-slate-800 border-b border-slate-200 pb-2 flex items-center space-x-2">
                    <span className="w-2 h-3.5 bg-sky-600 rounded-full"></span>
                    <span>3. โครงการปลายทาง & ตรวจสอบ</span>
                  </h4>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">ไซต์โครงการที่ใช้</label>
                    <select
                      required
                      value={project}
                      onChange={(e) => setProject(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-sky-500 font-medium"
                    >
                      <option value="" disabled>-- เลือกโครงการก่อสร้าง --</option>
                      {projects.map((p, idx) => (
                        <option key={`rcpt-proj-${idx}-${p["ชื่อโครงการ/ไซต์งาน"] || 'no-proj'}`} value={p["ชื่อโครงการ/ไซต์งาน"]}>
                          {p["ชื่อโครงการ/ไซต์งาน"]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">จุดจัดส่งวัสดุจริง</label>
                    <input
                      type="text"
                      placeholder="ระบุชื่อไซต์งาน แคมป์เก็บย่อย"
                      value={deliveryPlace}
                      onChange={(e) => setDeliveryPlace(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-sky-500 font-medium"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">กำหนดชำระเงิน</label>
                      <input
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-sky-500 font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">วันที่จ่ายจริง</label>
                      <input
                        type="date"
                        value={paymentDate}
                        onChange={(e) => setPaymentDate(e.target.value)}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-sky-500 font-medium"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">เสมียนบันทึก</label>
                      <input
                        type="text"
                        readOnly
                        value={editMode && editingReceipt ? editingReceipt.ผู้บันทึก : (currentUser ? currentUser.Name : "")}
                        className="w-full bg-slate-200/70 text-slate-700 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ผู้ตรวจสอบหลัก</label>
                      <select
                        value={checker}
                        onChange={(e) => setChecker(e.target.value)}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-sky-500 font-medium"
                      >
                        <option value="">-- ไม่บังคับตรวจสอบ --</option>
                        {checkers.map((u, idx) => (
                          <option key={`rcpt-chk-${idx}-${u.Username || 'no-usr'}`} value={u.Name}>
                            {u.Name} ({u.Role})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">รายละเอียดเพิ่มเติม</label>
                    <textarea
                      rows={2}
                      placeholder="ใส่รายละเอียดสำคัญประกอบบิลรับพัสดุ..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-2 focus:ring-sky-500 font-medium"
                    />
                  </div>
                </div>

                {/* 4. Document Attachments & Photo Capture & Dual Signatures */}
                <div className="col-span-full lg:col-span-3 space-y-4 bg-slate-50/80 p-4.5 rounded-2xl border border-slate-200/80 shadow-2xs">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <h4 className="text-xs font-black text-slate-800 flex items-center space-x-2">
                      <span className="w-2 h-3.5 bg-emerald-500 rounded-full"></span>
                      <span>4. เอกสารแนบหลักฐาน & ลงนามลายเซ็น 2 ฝ่าย</span>
                    </h4>
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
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
                    <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-xl text-xs font-bold text-blue-800 flex items-center space-x-2 animate-pulse">
                      <div className="w-3.5 h-3.5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                      <span>{uploadStatusMsg}</span>
                    </div>
                  )}

                  {/* Attachment Actions */}
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold py-2.5 px-3 rounded-xl flex items-center justify-center space-x-2 shadow-xs transition cursor-pointer active:scale-98 whitespace-nowrap"
                    >
                      <Camera className="w-4 h-4 shrink-0" />
                      <span>ถ่ายรูปด้วยกล้องมือถือ</span>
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

                  {/* Dual Signature Cards (2 กรอบลงนามผ่านหน้าจอ) */}
                  <div className="space-y-2 bg-indigo-50/60 border border-indigo-200/90 rounded-2xl p-3.5">
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center space-x-1.5">
                        <PenTool className="w-4 h-4 text-indigo-700" />
                        <span className="text-xs font-black text-indigo-950">ส่วนลงนามผ่านหน้าจอ (Digital Signature 2 กรอบ)</span>
                      </div>
                      <span className="text-[10px] font-extrabold text-indigo-800 bg-indigo-100 border border-indigo-200 px-2.5 py-0.5 rounded-full">
                        {signatureRecorder && signatureDeliverer ? "✅ เซ็นครบ 2 ฝ่าย" : (signatureRecorder || signatureDeliverer ? "⏳ เซ็นแล้ว 1 ฝ่าย" : "⚠️ ยังไม่ได้ลงนาม")}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* กรอบ 1: ผู้บันทึกข้อมูล */}
                      <div className="bg-white border-2 border-indigo-100/90 hover:border-indigo-300 rounded-xl p-3 space-y-2 relative shadow-2xs transition">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                          <div>
                            <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">กรอบที่ 1: ผู้บันทึกข้อมูล</span>
                            <span className="text-xs font-black text-slate-800 truncate block">
                              👤 {editMode && editingReceipt ? editingReceipt.ผู้บันทึก : (currentUser ? currentUser.Name : "ผู้บันทึกข้อมูล")}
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

                      {/* กรอบ 2: ผู้ส่งสินค้า / ร้านค้าคู่ค้า */}
                      <div className="bg-white border-2 border-indigo-100/90 hover:border-indigo-300 rounded-xl p-3 space-y-2 relative shadow-2xs transition">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                          <div>
                            <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">กรอบที่ 2: ผู้ส่งสินค้า / ร้านค้าคู่ค้า</span>
                            <span className="text-xs font-black text-slate-800 truncate block">
                              🏬 {merchant || "ร้านค้าจัดส่ง / ตัวแทน"}
                            </span>
                          </div>
                          {signatureDeliverer ? (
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
                          {signatureDeliverer ? (
                            <img src={signatureDeliverer} alt="ลายเซ็นผู้ส่งสินค้า" referrerPolicy="no-referrer" className="max-h-full max-w-full object-contain p-1" />
                          ) : (
                            <div className="text-center p-2">
                              <PenTool className="w-5 h-5 text-slate-300 mx-auto mb-1" />
                              <span className="text-[10px] text-slate-400 font-bold block">กรอบเซ็นลายเซ็นผู้ส่งสินค้า</span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center space-x-1.5 pt-0.5">
                          <button
                            type="button"
                            onClick={() => setActiveSignatory("deliverer")}
                            className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold py-2 px-2.5 rounded-lg transition flex items-center justify-center space-x-1.5 cursor-pointer active:scale-95 shadow-2xs"
                          >
                            <PenTool className="w-3.5 h-3.5 text-indigo-200" />
                            <span>{signatureDeliverer ? "แก้ไขลายเซ็น" : "เซ็นชื่อผู้ส่งสินค้า"}</span>
                          </button>
                          {signatureDeliverer && (
                            <button
                              type="button"
                              onClick={() => setSignatureDeliverer("")}
                              className="text-xs text-rose-600 hover:text-rose-800 font-bold p-2 rounded-lg border border-rose-200 bg-rose-50 cursor-pointer"
                              title="ลบลายเซ็นผู้ส่งสินค้า"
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
                        สามารถถ่ายรูปใบส่งสินค้า บิลรับเงิน หรือเอกสารร้านค้าประกอบการบันทึกได้
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 pt-1">
                      {attachments.map((att, index) => {
                        const isImage = att.startsWith("data:image/");
                        const displaySrc = att;

                        return (
                          <div
                            key={`rcpt-modal-att-${index}`}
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
                                <FileText className="w-8 h-8 text-indigo-500 mx-auto mb-1" />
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
              <button type="submit" id="receipt-submit-hidden" className="hidden" />
            </form>

            {/* Sticky Action Footer */}
            <div className="sticky bottom-0 z-20 shrink-0 bg-white border-t border-slate-200 p-3 sm:p-4 shadow-lg flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 hidden sm:inline">
                {editMode ? "โหมดแก้ไขรายการ" : "บันทึกสร้างรายการใหม่"}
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
                    const btn = document.getElementById("receipt-submit-hidden");
                    if (btn) btn.click();
                  }}
                  className="flex-1 sm:flex-initial text-xs text-white bg-indigo-600 hover:bg-indigo-700 px-6 py-3 sm:py-2.5 rounded-xl font-black shadow-md cursor-pointer transition text-center active:scale-98"
                >
                  {editMode ? "บันทึกการแก้ไข" : "ลงทะเบียนจัดเก็บพัสดุ"}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}

        {/* Fullscreen Image Preview Lightbox */}
        {previewImage && (
          <motion.div
            key="receipt-preview-image-overlay"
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
        title="สแกน QR Code รับพัสดุเข้าคลัง"
        subtitle="สแกน QR Code ถังน้ำมัน หรือ เอกสารร้านค้า เพื่อดึงข้อมูลเข้าแบบฟอร์มอัตโนมัติ"
      />

      {/* Signature Pad Modal */}
      <SignaturePadModal
        show={activeSignatory !== null}
        title={activeSignatory === "recorder" ? "ลงนามดิจิทัล: กรอบที่ 1 ผู้บันทึกข้อมูล" : "ลงนามดิจิทัล: กรอบที่ 2 ผู้ส่งสินค้า / ร้านค้าคู่ค้า"}
        signatoryName={
          activeSignatory === "recorder"
            ? (editMode && editingReceipt ? editingReceipt.ผู้บันทึก : (currentUser ? currentUser.Name : "ผู้บันทึกข้อมูล"))
            : (merchant || "ผู้ส่งสินค้า / ร้านค้าคู่ค้า")
        }
        initialSignature={activeSignatory === "recorder" ? signatureRecorder : signatureDeliverer}
        onClose={() => setActiveSignatory(null)}
        onSave={(sigData) => {
          if (activeSignatory === "recorder") {
            setSignatureRecorder(sigData);
          } else if (activeSignatory === "deliverer") {
            setSignatureDeliverer(sigData);
          }
          setActiveSignatory(null);
        }}
      />
    </>
  );
}
