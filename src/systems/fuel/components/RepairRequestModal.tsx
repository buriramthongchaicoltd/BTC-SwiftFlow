/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Wrench,
  Camera,
  MapPin,
  QrCode,
  AlertTriangle,
  FileText,
  Upload,
  Trash2,
  Navigation,
  CheckCircle2,
  Clock,
  Car,
  UserCheck,
} from "lucide-react";
import { Vehicle, Driver, Project, RepairTicket, RepairCategory, RepairPriority } from "../types";
import QrScannerModal from "./QrScannerModal";

interface RepairRequestModalProps {
  show: boolean;
  onClose: () => void;
  onSubmit: (ticket: RepairTicket) => void;
  vehicles: Vehicle[];
  drivers: Driver[];
  projects: Project[];
  currentUser: string;
  initialVehiclePlate?: string;
}

const CATEGORY_OPTIONS: { category: RepairCategory; icon: string; desc: string }[] = [
  { category: "ระบบเครื่องยนต์", icon: "⚙️", desc: "เครื่องสะดุด, กำลังตก, มีเสียงดัง, ควันขาว/ดำ" },
  { category: "ระบบเบรก", icon: "🛑", desc: "เบรกลึก, มีเสียงดัง, น้ำมันเบรกรั่ว, เบรกไม่อยู่" },
  { category: "ระบบส่งกำลัง/เกียร์", icon: "🔄", desc: "เข้าเกียร์ยาก, เกียร์กระตุก, คลัตช์ลื่น" },
  { category: "ระบบช่วงล่าง/พวงมาลัย", icon: "🔩", desc: "พวงมาลัยสั่น, รถดึงซ้าย/ขวา, โช้ครั่ว" },
  { category: "ระบบไฟฟ้า/แบตเตอรี่", icon: "⚡", desc: "สตาร์ทไม่ติด, ไฟหน้าดับ, แบตเตอรี่เสื่อม" },
  { category: "ยาง/ล้อ", icon: "🛞", desc: "ยางแตก/รั่ว, ดอกยางหมด, ล้อส่าย, เติมลมไม่อยู่" },
  { category: "ระบบแอร์/ห้องโดยสาร", icon: "❄️", desc: "แอร์ไม่เย็น, มีกลิ่นเหม็นอับ, พัดลมไม่หมุน" },
  { category: "ระบบไฮดรอลิก", icon: "🏗️", desc: "กระบอกไฮดรอลิกรั่ว, ดั๊มพ์ไม่ขึ้น, สายแตก" },
  { category: "ตัวถัง/สี/ไฟส่องสว่าง", icon: "🚗", desc: "ชนเฉี่ยว, กระจกแตก, ไฟเลี้ยว/ไฟท้ายไม่ติด" },
  { category: "เช็กระยะ/PM", icon: "⏱️", desc: "ครบกำหนดถ่ายน้ำมันเครื่อง & ตรวจเช็กระยะ" },
  { category: "อื่นๆ", icon: "📝", desc: "อาการผิดปกติอื่นๆ นอกเหนือจากข้างต้น" },
];

export default function RepairRequestModal({
  show,
  onClose,
  onSubmit,
  vehicles,
  drivers,
  projects,
  currentUser,
  initialVehiclePlate,
}: RepairRequestModalProps) {
  const [vehiclePlate, setVehiclePlate] = useState(initialVehiclePlate || "");
  const [driverName, setDriverName] = useState(currentUser || "");
  const [project, setProject] = useState(projects[0]?.["ชื่อโครงการ/ไซต์งาน"] || "");
  const [location, setLocation] = useState("");
  const [gpsCoords, setGpsCoords] = useState("");
  const [category, setCategory] = useState<RepairCategory>("ระบบเครื่องยนต์");
  const [symptomDescription, setSymptomDescription] = useState("");
  const [urgency, setUrgency] = useState<RepairPriority>("ปกติ");
  const [currentMileage, setCurrentMileage] = useState<number | "">("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [isGettingLocation, setIsGettingLocation] = useState(false);
  const [showQrScanner, setShowQrScanner] = useState(false);

  useEffect(() => {
    if (show) {
      if (initialVehiclePlate) {
        setVehiclePlate(initialVehiclePlate);
      } else if (vehicles.length > 0 && !vehiclePlate) {
        setVehiclePlate(vehicles[0]["ทะเบียน/รหัสเครื่องจักร"]);
      }
      if (!driverName) setDriverName(currentUser);
    }
  }, [show, initialVehiclePlate, vehicles, currentUser]);

  if (!show) return null;

  // Handle GPS Geolocation
  const handleFetchCurrentLocation = () => {
    if (!navigator.geolocation) {
      alert("เบราว์เซอร์ของคุณไม่รองรับการระบุตำแหน่ง GPS");
      return;
    }
    setIsGettingLocation(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`;
        setGpsCoords(coords);
        if (!location) {
          setLocation(`พิกัด GPS: ${coords}`);
        }
        setIsGettingLocation(false);
      },
      (err) => {
        console.warn("Geolocation error:", err.message);
        setIsGettingLocation(false);
        alert("ไม่สามารถดึงตำแหน่งพิกัดได้ โปรดตรวจสอบการอนุญาตสิทธิ์ Location ในเบราว์เซอร์");
      },
      { timeout: 10000, enableHighAccuracy: true }
    );
  };

  // Handle Photo Attachment
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = (loadEvt) => {
        if (loadEvt.target?.result) {
          setPhotos((prev) => [...prev, loadEvt.target!.result as string]);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleRemovePhoto = (idx: number) => {
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
  };

  // Handle QR Scan Result
  const handleScanSuccess = (decoded: string) => {
    setShowQrScanner(false);
    // Find matching vehicle
    const matched = vehicles.find(
      (v) =>
        v["ทะเบียน/รหัสเครื่องจักร"].toLowerCase().includes(decoded.toLowerCase()) ||
        v.IDรถ.toLowerCase().includes(decoded.toLowerCase()) ||
        decoded.toLowerCase().includes(v["ทะเบียน/รหัสเครื่องจักร"].toLowerCase())
    );
    if (matched) {
      setVehiclePlate(matched["ทะเบียน/รหัสเครื่องจักร"]);
    } else {
      setVehiclePlate(decoded);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehiclePlate) {
      alert("โปรดระบุทะเบียนหรือรหัสรถที่ต้องการแจ้งซ่อม");
      return;
    }
    if (!symptomDescription.trim()) {
      alert("โปรดระบุอาการเสียหรือปัญหาที่พบ");
      return;
    }

    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const ticketId = `REP-${now.getFullYear()}-${randomSuffix}`;

    const newTicket: RepairTicket = {
      id: ticketId,
      ticketNo: ticketId,
      requestDate: dateStr,
      vehiclePlate: vehiclePlate.trim(),
      driverName: driverName.trim() || currentUser || "พนักงานขับรถ",
      currentMileage: Number(currentMileage) || 0,
      project: project || "สำนักงานใหญ่ / ไซต์งาน",
      location: location.trim(),
      gpsCoords: gpsCoords.trim(),
      category: category,
      symptomDescription: symptomDescription.trim(),
      urgency: urgency,
      photos: photos,
      status: "รอตรวจสอบ",
      createdAt: now.toISOString(),
      createdBy: currentUser || driverName || "ระบบ",
    };

    onSubmit(newTicket);
  };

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
            <div className="bg-gradient-to-r from-[#002b66] via-[#003882] to-[#004b23] px-5 sm:px-7 py-4 text-white flex items-center justify-between shadow-md shrink-0">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 bg-white/15 rounded-xl backdrop-blur-xs border border-white/20">
                  <Wrench className="w-5 h-5 text-emerald-300" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black tracking-tight flex items-center space-x-2">
                    <span>แจ้งซ่อมรถ & เครื่องจักร (Repair Request)</span>
                  </h3>
                  <p className="text-xs text-blue-100 font-medium">
                    พนักงานขับรถระบุอาการเสีย แนบรูปถ่าย และเลขไมล์ปัจจุบัน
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
              {/* 1. Vehicle Selection & QR Scanner */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-slate-800 flex items-center space-x-1.5 uppercase tracking-wide">
                    <Car className="w-4 h-4 text-blue-600" />
                    <span>ทะเบียน / รหัสรถที่แจ้งซ่อม *</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowQrScanner(true)}
                    className="px-3 py-1.5 bg-[#002b66] hover:bg-[#003882] text-emerald-300 rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-xs transition cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>สแกน QR ประจำรถ</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <input
                      type="text"
                      list="vehicles-list"
                      value={vehiclePlate}
                      onChange={(e) => setVehiclePlate(e.target.value)}
                      placeholder="พิมพ์หรือเลือกทะเบียนรถ เช่น 84-1234 บร"
                      className="w-full text-sm font-bold px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                      required
                    />
                    <datalist id="vehicles-list">
                      {vehicles.map((v, i) => (
                        <option key={i} value={v["ทะเบียน/รหัสเครื่องจักร"]} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <input
                      type="number"
                      value={currentMileage}
                      onChange={(e) => setCurrentMileage(e.target.value === "" ? "" : Number(e.target.value))}
                      placeholder="เลขไมล์ปัจจุบัน (กม.) / ชม.ทำงาน"
                      className="w-full text-sm font-bold px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* 2. Driver & Project Location */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center space-x-1">
                    <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                    <span>ชื่อผู้แจ้ง / พนักงานขับรถ *</span>
                  </label>
                  <input
                    type="text"
                    list="drivers-list"
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    placeholder="ชื่อคนขับ"
                    className="w-full text-xs px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    required
                  />
                  <datalist id="drivers-list">
                    {drivers.map((d, i) => (
                      <option key={i} value={d.ชื่อพนักงานขับรถ} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center space-x-1">
                    <span>โครงการ / ไซต์งาน</span>
                  </label>
                  <select
                    value={project}
                    onChange={(e) => setProject(e.target.value)}
                    className="w-full text-xs px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none font-medium"
                  >
                    {projects.map((p, i) => (
                      <option key={i} value={p["ชื่อโครงการ/ไซต์งาน"]}>
                        {p["ชื่อโครงการ/ไซต์งาน"]}
                      </option>
                    ))}
                    <option value="สำนักงานใหญ่ / อู่กลาง">สำนักงานใหญ่ / อู่กลาง</option>
                    <option value="ไซต์งานภายนอก">ไซต์งานภายนอก</option>
                  </select>
                </div>
              </div>

              {/* 3. Location & GPS Button */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700 flex items-center space-x-1">
                    <MapPin className="w-3.5 h-3.5 text-rose-500" />
                    <span>สถานที่เกิดเหตุ / จุดจอดรถปัจจุบัน</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleFetchCurrentLocation}
                    disabled={isGettingLocation}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-700 flex items-center space-x-1 bg-blue-50 px-2 py-1 rounded-lg border border-blue-200 transition cursor-pointer"
                  >
                    <Navigation className={`w-3 h-3 ${isGettingLocation ? "animate-spin" : ""}`} />
                    <span>{isGettingLocation ? "กำลังดึงพิกัด..." : "ดึงพิกัด GPS ปัจจุบัน"}</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="เช่น ไซต์งานก่อสร้างทางหลวง ตอน 2 หรือ ริมถนนสาย 24 กม. 85"
                  className="w-full text-xs px-3.5 py-2 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
                {gpsCoords && (
                  <p className="text-[11px] text-emerald-600 font-mono mt-1 flex items-center space-x-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>พิกัด GPS: {gpsCoords}</span>
                  </p>
                )}
              </div>

              {/* 4. Priority Level */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center space-x-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  <span>ระดับความเร่งด่วน *</span>
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {(["ปกติ", "ด่วน", "ฉุกเฉิน"] as RepairPriority[]).map((prio) => (
                    <button
                      key={prio}
                      type="button"
                      onClick={() => setUrgency(prio)}
                      className={`py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center space-x-1.5 border transition cursor-pointer ${
                        urgency === prio
                          ? prio === "ฉุกเฉิน"
                            ? "bg-rose-500 text-white border-rose-600 shadow-md shadow-rose-500/20"
                            : prio === "ด่วน"
                            ? "bg-amber-500 text-white border-amber-600 shadow-md shadow-amber-500/20"
                            : "bg-emerald-500 text-white border-emerald-600 shadow-md shadow-emerald-500/20"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      <span>
                        {prio === "ฉุกเฉิน" ? "🚨 ฉุกเฉิน (จอดเสียทันที)" : prio === "ด่วน" ? "⚡ ด่วน (มีผลต่องาน)" : "🟢 ปกติ (แจ้งตามรอบ)"}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 5. Category Selection */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">หมวดหมู่ระบบที่ชำรุด *</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto p-1">
                  {CATEGORY_OPTIONS.map((item) => (
                    <button
                      key={item.category}
                      type="button"
                      onClick={() => setCategory(item.category)}
                      className={`p-2.5 rounded-xl text-left border transition cursor-pointer flex flex-col justify-between ${
                        category === item.category
                          ? "bg-blue-50 border-blue-500 ring-2 ring-blue-500/30 text-blue-900"
                          : "bg-white border-slate-200 hover:border-slate-300 text-slate-800"
                      }`}
                    >
                      <div className="flex items-center space-x-1.5 mb-1">
                        <span className="text-base">{item.icon}</span>
                        <span className="text-xs font-extrabold leading-tight">{item.category}</span>
                      </div>
                      <span className="text-[10px] text-slate-500 line-clamp-1">{item.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 6. Symptom Description */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center space-x-1">
                  <FileText className="w-3.5 h-3.5 text-blue-600" />
                  <span>รายละเอียดอาการเสีย / ปัญหาที่พบ *</span>
                </label>
                <textarea
                  rows={3}
                  value={symptomDescription}
                  onChange={(e) => setSymptomDescription(e.target.value)}
                  placeholder="อธิบายอาการอย่างละเอียด เช่น สตาร์ทติดยากช่วงเช้า ควันดำ และมีเสียงดังแกร๊กๆ จากใต้ท้องรถด้านขวา"
                  className="w-full text-xs px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  required
                />
              </div>

              {/* 7. Attach Photos */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-slate-700 flex items-center space-x-1.5">
                    <Camera className="w-3.5 h-3.5 text-slate-600" />
                    <span>แนบรูปถ่ายความเสียหาย / จุดที่เสีย</span>
                  </label>
                  <label className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 rounded-xl text-xs font-bold flex items-center space-x-1 cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5" />
                    <span>+ ถ่ายรูป / เลือกรูป</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                {photos.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 pt-1">
                    {photos.map((src, idx) => (
                      <div key={idx} className="relative group rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-square">
                        <img
                          src={src}
                          alt={`photo-${idx}`}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(idx)}
                          className="absolute top-1 right-1 p-1 bg-rose-600 text-white rounded-lg opacity-90 hover:opacity-100 transition cursor-pointer"
                          title="ลบรูป"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Submit Buttons */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-end space-x-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 border border-slate-300 text-slate-700 font-bold text-xs rounded-xl hover:bg-slate-50 transition cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white font-black text-xs rounded-xl shadow-lg shadow-emerald-600/25 transition cursor-pointer flex items-center space-x-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>ส่งคำขอแจ้งซ่อม (Submit Request)</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      </AnimatePresence>

      {/* Sub-modal QR Scanner */}
      {showQrScanner && (
        <QrScannerModal
          show={showQrScanner}
          onClose={() => setShowQrScanner(false)}
          onScanSuccess={handleScanSuccess}
        />
      )}
    </>
  );
}
