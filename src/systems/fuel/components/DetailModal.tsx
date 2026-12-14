/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from "react";
import { FileText, Package, MapPin, Database, Truck, RotateCcw, CheckSquare, XSquare, Edit, Trash2, X, Info, History, Clock, Paperclip, Eye, Image as ImageIcon, PenTool, Printer, Gauge, FolderGit2, ExternalLink } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Receipt, Disbursement, User, Tank } from "../types";
import { formatThaiDate } from "../lib/dateUtils";
import DisbursementSlipModal from "./DisbursementSlipModal";
import { calculateFuelEfficiency } from "../lib/efficiencyUtils";
import {
  formatCrossLinkBadgeLabel,
  useCrossSystemLinks,
} from "../../../integrations/crossSystemWorkflow";
import { useFuelReceiptBillingMap } from "../../../integrations/fuelToFinance";

interface DetailModalProps {
  show: boolean;
  type: "receipt" | "disbursement";
  record: any | null; // Receipt or Disbursement
  tanks?: Tank[];
  onClose: () => void;
  onVerify: (status: "อนุมัติแล้ว" | "ไม่อนุมัติ") => void;
  onResetVerify: () => void;
  onOpenEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onOpenFinance?: (target?: { handoffId?: string; dbmId?: string }) => void;
  onOpenProcurementBilling?: (target?: {
    projectName?: string;
    billingDocId?: string;
  }) => void;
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

function formatDateTimeTh(dateStr?: string) {
  return formatThaiDate(dateStr, true);
}

export default function DetailModal({
  show,
  type,
  record,
  tanks = [],
  onClose,
  onVerify,
  onResetVerify,
  onOpenEdit,
  onDelete,
  onOpenFinance,
  onOpenProcurementBilling,
}: DetailModalProps) {
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [showSlipModal, setShowSlipModal] = useState(false);
  const crossLinks = useCrossSystemLinks();
  const receiptBillingMap = useFuelReceiptBillingMap();

  if (!record) return null;

  const isReceipt = type === "receipt";
  const r = record as Receipt;
  const d = record as Disbursement;
  const billingInfo = isReceipt ? receiptBillingMap[record.IDรายการ] : undefined;
  const financeLink = isReceipt
    ? billingInfo
      ? crossLinks[`billing:${billingInfo.billingDocId}`]
      : crossLinks[`fuel:${record.IDรายการ}`]
    : undefined;
  const financeBadge = financeLink ? formatCrossLinkBadgeLabel(financeLink) : null;

  const currentStatus = record.สถานะ || "รอตรวจสอบ";
  const isVerified = currentStatus === "อนุมัติแล้ว" || currentStatus === "ไม่อนุมัติ";

  const efficiencyInfo = !isReceipt ? calculateFuelEfficiency(d, []) : null;

  return (
    <>
      <AnimatePresence>
      {show && (
        <motion.div
          key="detail-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4"
        >
          <motion.div
            key="detail-modal-card"
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ duration: 0.2 }}
            className="bg-white border-0 sm:border border-slate-200 shadow-2xl w-full max-w-4xl h-full sm:h-auto max-h-none sm:max-h-[90vh] rounded-none sm:rounded-3xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="bg-slate-900 text-white px-4 sm:px-6 py-3.5 sm:py-4 flex justify-between items-center sticky top-0 z-20 shrink-0 border-b border-slate-800">
              <h3 className="text-xs sm:text-sm font-black truncate max-w-[65%]">
                {isReceipt ? `รายละเอียดบิลจัดหาเข้าคลัง: ${r.IDรายการ}` : `รายละเอียดใบเบิกจ่ายพัสดุ: ${d.IDรายการ}`}
              </h3>
              <div className="flex items-center space-x-2">
                {!isReceipt && (
                  <button
                    onClick={() => setShowSlipModal(true)}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs px-3 py-1.5 rounded-xl flex items-center space-x-1.5 shadow-sm transition cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>พิมพ์ใบเบิก (Slip)</span>
                  </button>
                )}
                <button 
                  onClick={onClose} 
                  className="text-slate-400 hover:text-white p-1 rounded-full transition cursor-pointer"
                  aria-label="ปิด"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
              {/* Main Info Blocks */}
              <div className="max-h-[55vh] overflow-y-auto pr-1 space-y-4 text-xs font-semibold text-slate-700">
                {isReceipt ? (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Block 1 */}
                    <div className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200 shadow-sm">
                      <h4 className="text-xs font-black text-slate-800 border-b pb-1.5 flex items-center space-x-1.5">
                        <FileText className="w-4 h-4 text-indigo-600" />
                        <span>1. ข้อมูลบิล & เอกสารคู่ค้า</span>
                      </h4>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">ID รายการ</span>
                        <span className="font-mono font-black text-slate-900 text-sm">{r.IDรายการ}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">วันที่จัดรับเข้า</span>
                        <span className="font-bold text-slate-900">{formatDateTh(r.วันที่รับเข้า)}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">ผู้ค้าจัดหา</span>
                        <span className="font-bold text-slate-900">{r.ร้านค้า || "-"}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">เลขที่สั่งซื้อ (PO)</span>
                        <span className="font-mono font-bold text-slate-900 text-xs">{r["เลขที่ใบสั่งชื้อ (PO)"] || "-"}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">เลขที่บิลส่งสินค้า</span>
                        <span className="font-mono font-bold text-slate-900 text-xs">{r.เลขที่ใบส่งสินค้า || "-"}</span>
                      </div>
                    </div>

                    {/* Block 2 */}
                    <div className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200 shadow-sm">
                      <h4 className="text-xs font-black text-slate-800 border-b pb-1.5 flex items-center space-x-1.5">
                        <Package className="w-4 h-4 text-indigo-600" />
                        <span>2. หมวดวัสดุ & มูลค่าสุทธิ</span>
                      </h4>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">ชื่อคลังจัดเก็บปลายทาง</span>
                        <span className="font-bold text-slate-900">{r["ชื่อสินค้า (คลัง)"]}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">หมวดหมู่</span>
                        <span className="font-bold text-slate-900">{r.ประเภทวัสดุ}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="block text-[10px] font-bold text-slate-400 uppercase">จำนวนที่รับเข้า</span>
                          <span className="font-mono font-black text-slate-900">{formatNumber(r.จำนวนที่ซื้อ, 2)}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-bold text-slate-400 uppercase">หน่วยนับ</span>
                          <span className="font-bold text-slate-900">{getValidUnit(r.หน่วยนับ, r["ชื่อสินค้า (คลัง)"], tanks)}</span>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="block text-[10px] font-bold text-slate-400 uppercase">ราคาซื้อเฉลี่ย</span>
                          <span className="font-mono font-bold text-slate-900">{formatNumber(r.ราคา, 2)} บาท</span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-bold text-slate-400 uppercase">ค่าบริการอื่นๆ</span>
                          <span className="font-mono font-bold text-slate-900">{formatNumber(r.ต้นทุนอื่นๆ, 2)} บาท</span>
                        </div>
                      </div>
                      <div className="bg-indigo-50 border border-indigo-100 p-2.5 rounded-xl">
                        <span className="block text-[9px] font-bold text-indigo-700">ราคาสุทธิจัดหากลาง:</span>
                        <span className="text-sm font-black text-indigo-900 font-mono">
                          {formatNumber(r.มูลค่ารวม, 2)} บาท
                        </span>
                      </div>
                    </div>

                    {/* Block 3 */}
                    <div className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200 shadow-sm">
                      <h4 className="text-xs font-black text-slate-800 border-b pb-1.5 flex items-center space-x-1.5">
                        <MapPin className="w-4 h-4 text-indigo-600" />
                        <span>3. ปลายทางโครงการ & บันทึก</span>
                      </h4>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">แคมป์โครงการปลายทาง</span>
                        <span className="font-bold text-slate-900">{r.โครงการ}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">สถานที่ส่งรับจริง</span>
                        <span className="font-bold text-slate-900">{r.สถานที่ส่ง || "-"}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="block text-[10px] font-bold text-slate-400 uppercase">ดิวชำระเงิน</span>
                          <span className="font-bold text-slate-900">{r.วันที่ครบกำหนดจ่าย ? formatDateTh(r.วันที่ครบกำหนดจ่าย) : "-"}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-bold text-slate-400 uppercase">จ่ายจริงเมื่อ</span>
                          <span className="font-bold text-slate-900">{r.วันที่จ่าย ? formatDateTh(r.วันที่จ่าย) : "-"}</span>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="block text-[10px] font-bold text-slate-400 uppercase">เสมียนผู้คีย์</span>
                          <span className="font-bold text-slate-700">{r.ผู้บันทึก}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-bold text-slate-400 uppercase">วิศวกรผู้เช็คสิทธิ์</span>
                          <span className="font-bold text-slate-700">{r.ผู้ตรวจสอบ || "-"}</span>
                        </div>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">บันทึกเพิ่มเติม</span>
                        <span className="font-medium text-slate-600 block max-h-16 overflow-y-auto bg-white p-2 border border-slate-100 rounded-lg">
                          {r.หมายเหตุ || "-"}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Disbursement Left */}
                    <div className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200 shadow-sm">
                      <h4 className="text-xs font-black text-slate-800 border-b pb-1.5 flex items-center space-x-1.5">
                        <Database className="w-4 h-4 text-amber-600" />
                        <span>1. ข้อมูลบัญชีตัดจ่ายสิทธิ์คลัง</span>
                      </h4>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">ID รายการเบิกจ่าย</span>
                        <span className="font-mono font-black text-slate-900 text-sm">{d.IDรายการ}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">ตัดจ่ายพัสดุจากคลังถัง</span>
                        <span className="font-bold text-slate-900">{d["ชื่อสินค้า (คลัง)"]}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="block text-[10px] font-bold text-slate-400 uppercase">ราคาน้ำมันอ้างอิง (FIFO Lot)</span>
                          <span className="font-mono font-bold text-slate-900">{formatNumber(d.ราคา, 2)} บาท</span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-bold text-slate-400 uppercase">หน่วยนับ</span>
                          <span className="font-bold text-slate-900">{getValidUnit(d.หน่วยนับ, d["ชื่อสินค้า (คลัง)"], tanks)}</span>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 bg-amber-500/10 border border-amber-200 p-2.5 rounded-xl">
                        <div>
                          <span className="block text-[9px] font-black text-amber-800 uppercase">จำนวนที่เบิกเบิก</span>
                          <span className="font-mono font-black text-slate-900 text-sm">{formatNumber(d.จำนวนที่จ่าย, 2)} {getValidUnit(d.หน่วยนับ, d["ชื่อสินค้า (คลัง)"], tanks)}</span>
                        </div>
                        <div>
                          <span className="block text-[9px] font-black text-amber-800 uppercase">ยอดประเมินรวมสุทธิ</span>
                          <span className="font-mono font-black text-slate-950 text-sm">{formatNumber(d.มูลค่ารวม, 2)} บาท</span>
                        </div>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">หมายเหตุวัตถุประสงค์เบิก</span>
                        <span className="font-medium text-slate-600 block max-h-20 overflow-y-auto bg-white p-2 border border-slate-100 rounded-lg">
                          {d.หมายเหตุ || "-"}
                        </span>
                      </div>
                    </div>

                    {/* Disbursement Right */}
                    <div className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200 shadow-sm">
                      <h4 className="text-xs font-black text-slate-800 border-b pb-1.5 flex items-center space-x-1.5">
                        <Truck className="w-4 h-4 text-amber-600" />
                        <span>2. ข้อมูลพนักงานขับขี่ & ยานพาหนะ</span>
                      </h4>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">วันที่เริ่มดึงเบิก</span>
                        <span className="font-bold text-slate-900">{formatDateTh(d.วันที่)}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">ทะเบียนรถ / เบอร์จักรกล</span>
                        <span className="font-bold text-slate-900 text-sm">{d.ทะเบียน || "-"}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">คนขับผู้เบิกสิทธิ์</span>
                        <span className="font-bold text-slate-900">{d["ผู้เบิก/คนขับ"]}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">เลขไมล์ / ชั่วโมงการทำงาน</span>
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-slate-900 font-mono">{d["เลขไมล์/ชั่วโมงการทำงาน"] || (d as any).เลขไมล์ || "-"}</span>
                          {efficiencyInfo && efficiencyInfo.hasData && (
                            <span className={`text-[10px] px-2 py-0.5 rounded-full border ${efficiencyInfo.badgeBg} ${efficiencyInfo.badgeText} ${efficiencyInfo.badgeBorder}`}>
                              {efficiencyInfo.label}
                            </span>
                          )}
                        </div>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">แคมป์งานปลายทาง</span>
                        <span className="font-bold text-slate-900">{d.โครงการ}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="block text-[10px] font-bold text-slate-400 uppercase">พนักงานบันทึกคลัง</span>
                          <span className="font-bold text-slate-700">{d.ผู้บันทึก}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-bold text-slate-400 uppercase">วิศวกรผู้เช็คสิทธิ์</span>
                          <span className="font-bold text-slate-700">{d.ผู้ตรวจสอบ || "-"}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Digital Signature Badge (แสดงทั้ง 2 กรอบลายเซ็น หากมี) */}
                {(record.ลายเซ็น || record.ลายเซ็นผู้ส่งสินค้า || record.ลายเซ็นผู้เบิก) && (
                  <div className="mt-4 bg-indigo-50/70 border border-indigo-200/80 rounded-2xl p-4 space-y-3 shadow-2xs">
                    <div className="flex items-center space-x-2 border-b border-indigo-100 pb-2">
                      <div className="p-1.5 bg-indigo-100 text-indigo-700 rounded-lg shrink-0">
                        <PenTool className="w-4 h-4" />
                      </div>
                      <h4 className="text-xs font-black text-indigo-950">ลายเซ็นดิจิทัลประจำรายการ (Digital Signature 2 ฝ่าย)</h4>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Signature 1: ผู้บันทึก */}
                      <div className="bg-white border border-indigo-200 rounded-xl p-3 flex items-center justify-between shadow-xs">
                        <div>
                          <span className="text-[9px] font-extrabold text-indigo-500 uppercase block">กรอบที่ 1: ผู้บันทึกข้อมูล</span>
                          <span className="text-xs font-black text-slate-800 block truncate">{r.ผู้บันทึก || d.ผู้บันทึก || "ผู้บันทึก"}</span>
                          <span className="text-[9px] font-bold text-emerald-600 block mt-0.5">
                            {record.ลายเซ็น ? "✅ ลงนามแล้ว" : "⏳ ไม่มีลายเซ็น"}
                          </span>
                        </div>
                        {record.ลายเซ็น ? (
                          <div className="bg-slate-50 border border-indigo-100 rounded-lg p-1 h-14 w-28 flex items-center justify-center overflow-hidden">
                            <img src={record.ลายเซ็น} alt="ลายเซ็นผู้บันทึก" referrerPolicy="no-referrer" className="max-h-full max-w-full object-contain" />
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-400 font-bold">-</span>
                        )}
                      </div>

                      {/* Signature 2: ผู้ส่งสินค้า / ผู้เบิก */}
                      <div className="bg-white border border-indigo-200 rounded-xl p-3 flex items-center justify-between shadow-xs">
                        <div>
                          <span className="text-[9px] font-extrabold text-indigo-500 uppercase block">
                            {isReceipt ? "กรอบที่ 2: ผู้ส่งสินค้า/ร้านค้า" : "กรอบที่ 2: ผู้เบิก/พนักงานขับรถ"}
                          </span>
                          <span className="text-xs font-black text-slate-800 block truncate">
                            {isReceipt ? (r.ร้านค้า || "ผู้ส่งสินค้า") : (d["ผู้เบิก/คนขับ"] || "ผู้เบิก")}
                          </span>
                          <span className="text-[9px] font-bold text-emerald-600 block mt-0.5">
                            {(isReceipt ? r.ลายเซ็นผู้ส่งสินค้า : d.ลายเซ็นผู้เบิก) ? "✅ ลงนามแล้ว" : "⏳ ไม่มีลายเซ็น"}
                          </span>
                        </div>
                        {(isReceipt ? r.ลายเซ็นผู้ส่งสินค้า : d.ลายเซ็นผู้เบิก) ? (
                          <div className="bg-slate-50 border border-indigo-100 rounded-lg p-1 h-14 w-28 flex items-center justify-center overflow-hidden">
                            <img src={isReceipt ? r.ลายเซ็นผู้ส่งสินค้า : d.ลายเซ็นผู้เบิก} alt="ลายเซ็นฝ่ายที่ 2" referrerPolicy="no-referrer" className="max-h-full max-w-full object-contain" />
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-400 font-bold">-</span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Attached Documents & Photos Section */}
                {record.เอกสารแนบ && record.เอกสารแนบ.length > 0 && (
                  <div className="mt-4 bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                      <h4 className="text-xs font-black text-slate-800 flex items-center space-x-1.5">
                        <Paperclip className="w-4 h-4 text-emerald-600" />
                        <span>เอกสารหลักฐานแนบ ({record.เอกสารแนบ.length} ไฟล์)</span>
                      </h4>
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                        แนบสมบูรณ์
                      </span>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 pt-1">
                      {record.เอกสารแนบ.map((att: string, index: number) => {
                        const isImage = att.startsWith("data:image/");
                        const displaySrc = att;

                        return (
                          <div
                            key={`att-item-${index}`}
                            className="relative group rounded-xl overflow-hidden border border-slate-200 bg-white aspect-square flex flex-col items-center justify-center shadow-xs cursor-pointer"
                            onClick={() => isImage && setPreviewImage(displaySrc)}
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

                            <div className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold space-x-2">
                              {isImage && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPreviewImage(displaySrc);
                                  }}
                                  className="p-1.5 bg-white/20 hover:bg-white text-white hover:text-slate-900 rounded-lg transition"
                                  title="ขยายดู"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Audit Log / History Track Section */}
                <div className="mt-4 bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                  <h4 className="text-xs font-black text-slate-800 flex items-center space-x-1.5 border-b border-slate-200 pb-1.5">
                    <History className="w-4 h-4 text-indigo-600" />
                    <span>ประวัติบันทึกและตรวจสอบเอกสาร (System Audit Trail)</span>
                  </h4>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[11px]">
                    {/* Created Log */}
                    <div className="flex items-start space-x-2.5">
                      <div className="bg-indigo-100 text-indigo-700 p-1.5 rounded-lg">
                        <Clock className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <span className="block font-black text-slate-500 uppercase tracking-wide text-[9px]">ผู้สร้างเอกสารเริ่มต้น</span>
                        <span className="font-bold text-slate-800">
                          {record.createdBy || record.ผู้บันทึก || "ระบบอัตโนมัติ"}
                        </span>
                        <span className="block text-slate-400 mt-0.5 text-[10px]">
                          เมื่อ {record.createdAt ? formatDateTimeTh(record.createdAt) : formatDateTh(isReceipt ? r.วันที่รับเข้า : d.วันที่)}
                        </span>
                      </div>
                    </div>

                    {/* Updated Log */}
                    <div className="flex items-start space-x-2.5 border-t md:border-t-0 md:border-l border-slate-200 pt-3 md:pt-0 md:pl-4">
                      <div className="bg-emerald-100 text-emerald-700 p-1.5 rounded-lg">
                        <Edit className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <span className="block font-black text-slate-500 uppercase tracking-wide text-[9px]">ปรับปรุงล่าสุดโดย</span>
                        <span className="font-bold text-slate-800">
                          {record.updatedBy ? record.updatedBy : (record.createdBy || record.ผู้บันทึก || "ระบบอัตโนมัติ")}
                        </span>
                        <span className="block text-slate-400 mt-0.5 text-[10px]">
                          เมื่อ {record.updatedAt ? formatDateTimeTh(record.updatedAt) : "ยังไม่มีการแก้ไขหลังจากคีย์ตั้งต้น"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Verification Status Trace */}
                  {record.สถานะ && (
                    <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-[11px]">
                      <span className="text-slate-400 font-bold">สถานะความถูกต้อง:</span>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full font-black text-[10px] ${
                        record.สถานะ === "อนุมัติแล้ว"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : record.สถานะ === "ไม่อนุมัติ"
                          ? "bg-rose-50 text-rose-750 border border-rose-200"
                          : "bg-amber-50 text-amber-700 border border-amber-200"
                      }`}>
                        ● {record.สถานะ} {record.ผู้ตรวจสอบ ? `(โดย ${record.ผู้ตรวจสอบ})` : ""}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Status Warning Panel */}
              {isVerified && (
                <div className="p-3.5 bg-amber-50 border border-amber-250 text-amber-900 rounded-2xl text-xs flex items-start space-x-2.5">
                  <Info className="w-5 h-5 text-amber-500 mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="font-black">สัญลักษณ์ตรวจสอบเสร็จสิ้น: ล็อกสถานะความปลอดภัย</p>
                    <p className="text-[10px] text-amber-700 mt-1 font-medium leading-relaxed">
                      เอกสารฉบับนี้ได้รับการลงนามความถูกต้องเป็นที่เรียบร้อย ปริมาณพัสดุในคลังได้รับปรับสมดุลคงคลังตามบัญชีจริงแล้ว
                      หากต้องการทำการ **แก้ไข** หรือ **ลบรายการ** กรุณาแจ้งผู้ตรวจสอบสิทธิ์โครงการ (Inspector / Admin) เพื่อทำการกดปลดล็อกก่อน
                    </p>
                  </div>
                </div>
              )}

              {/* Action Panels */}
              <div className="border-t border-slate-150 pt-4 space-y-3.5">
                <h4 className="text-xs font-black text-slate-900 flex items-center">
                  <span className="w-1.5 h-3.5 bg-slate-900 rounded-full mr-2"></span>
                  แผงควบคุมและประมวลผลคำสั่ง (Execution Actions Panel)
                </h4>

                <div className="grid grid-cols-2 gap-3">
                  {isVerified ? (
                      <button
                        onClick={onResetVerify}
                        className="col-span-2 bg-slate-200 hover:bg-slate-350 text-slate-750 font-black py-2.5 rounded-xl text-xs flex items-center justify-center space-x-1.5 border border-slate-300 transition cursor-pointer"
                      >
                        <RotateCcw className="w-4.5 h-4.5 text-slate-600" />
                        <span>ยกเลิกการเช็คสิทธิ์ (Reset Verification Code)</span>
                      </button>
                  ) : (
                    <>
                      <button
                        onClick={() => onVerify("อนุมัติแล้ว")}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-2.5 rounded-xl text-xs flex items-center justify-center space-x-1.5 transition shadow-md shadow-emerald-600/10 cursor-pointer"
                      >
                        <CheckSquare className="w-4.5 h-4.5" />
                        <span>ตรวจสอบอนุมัติสมดุลคงคลัง</span>
                      </button>
                      <button
                        onClick={() => onVerify("ไม่อนุมัติ")}
                        className="bg-rose-600 hover:bg-rose-700 text-white font-extrabold py-2.5 rounded-xl text-xs flex items-center justify-center space-x-1.5 transition shadow-md shadow-rose-600/10 cursor-pointer"
                      >
                        <XSquare className="w-4.5 h-4.5" />
                        <span>ปฏิเสธคำขอเบิกสิทธิ์พัสดุ</span>
                      </button>
                    </>
                  )}

                  {/* Operator Action Buttons (Only allowed if unlocked) */}
                  {!isVerified ? (
                    <>
                      <button
                        onClick={() => onOpenEdit(record.IDรายการ)}
                        className="bg-indigo-50 hover:bg-indigo-100 text-indigo-750 border border-indigo-200 font-extrabold py-2.5 rounded-xl text-xs flex items-center justify-center space-x-1.5 transition cursor-pointer"
                      >
                        <Edit className="w-4 h-4" />
                        <span>แก้ไขข้อมูลพัสดุ</span>
                      </button>
                      <button
                          onClick={() => onDelete(record.IDรายการ)}
                          className="bg-rose-50 hover:bg-rose-100 text-rose-750 border border-rose-200 font-extrabold py-2.5 rounded-xl text-xs flex items-center justify-center space-x-1.5 transition cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>สั่งลบรายการใบงาน</span>
                      </button>
                    </>
                  ) : null}
                </div>

                {isReceipt && currentStatus === "อนุมัติแล้ว" && (onOpenProcurementBilling || (financeLink && onOpenFinance)) && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs">
                      <div className="font-bold text-slate-900">
                        เชื่อมโยงรับวางบิลจัดซื้อ (VR) และการเงิน
                      </div>
                      <div className="text-[11px] text-slate-700 mt-0.5">
                        {financeBadge
                          ? `${billingInfo ? `${billingInfo.billingDocNo} · ` : ""}${financeBadge.text}`
                          : billingInfo
                          ? `${billingInfo.billingDocNo} · ${billingInfo.billingStatus}`
                          : "พร้อมส่งเข้าคิวรับวางบิลค่าน้ำมัน (VR) ในระบบจัดซื้อ"}
                      </div>
                    </div>
                    {financeLink && onOpenFinance ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenFinance({
                            handoffId: financeLink.handoffId,
                            dbmId: financeLink.dbmId,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 py-2 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>เปิด {financeLink.dbmNo} ที่การเงิน →</span>
                      </button>
                    ) : onOpenProcurementBilling ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenProcurementBilling({
                            projectName: r.โครงการ,
                            billingDocId: billingInfo?.billingDocId,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] hover:bg-[#0c3d68] px-3 py-2 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>
                          {billingInfo
                            ? `เปิด ${billingInfo.billingDocNo} ที่จัดซื้อ →`
                            : "ส่งรับวางบิล (VR) ที่จัดซื้อ →"}
                        </span>
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}

      {/* Lightbox Preview Modal */}
      {previewImage && (
        <motion.div
          key="detail-preview-image-overlay"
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

    {/* Disbursement Printable Slip Voucher Modal */}
    {showSlipModal && !isReceipt && (
      <DisbursementSlipModal
        show={showSlipModal}
        disbursement={d}
        tanks={tanks}
        onClose={() => setShowSlipModal(false)}
      />
    )}
    </>
  );
}
