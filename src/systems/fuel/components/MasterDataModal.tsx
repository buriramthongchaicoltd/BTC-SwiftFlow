/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { X } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { MasterDataType } from "../types";

interface MasterDataModalProps {
  show: boolean;
  subTab: MasterDataType;
  editIndex: number | null;
  activeData: any; // Pre-filled data in edit mode
  onClose: () => void;
  onSubmit: (data: any) => void;
  generateNextId: (subTab: MasterDataType) => string;
}

export default function MasterDataModal({
  show,
  subTab,
  editIndex,
  activeData,
  onClose,
  onSubmit,
  generateNextId,
}: MasterDataModalProps) {
  // We'll declare states for all possible form fields
  // Tanks Fields
  const [tankId, setTankId] = useState("");
  const [tankName, setTankName] = useState("");
  const [tankMaterial, setTankMaterial] = useState("");
  const [tankMax, setTankMax] = useState<number | "">("");
  const [tankCurrent, setTankCurrent] = useState<number | "">("");
  const [tankThreshold, setTankThreshold] = useState<number | "">("");
  const [tankPrice, setTankPrice] = useState<number | "">("");
  const [tankUnit, setTankUnit] = useState("");

  // Vehicles Fields
  const [vehicleId, setVehicleId] = useState("");
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [vehicleDriver, setVehicleDriver] = useState("");

  // Drivers Fields
  const [driverId, setDriverId] = useState("");
  const [driverName, setDriverName] = useState("");

  // Projects Fields
  const [projectName, setProjectName] = useState("");
  const [projectStatus, setProjectStatus] = useState("กำลังดำเนินการ");

  // Merchants Fields
  const [merchantId, setMerchantId] = useState("");
  const [merchantName, setMerchantName] = useState("");
  const [merchantAccountName, setMerchantAccountName] = useState("");
  const [merchantCompanyName, setMerchantCompanyName] = useState("");
  const [merchantBank, setMerchantBank] = useState("");
  const [merchantBranch, setMerchantBranch] = useState("");
  const [merchantAccountNo, setMerchantAccountNo] = useState("");
  const [merchantAccountType, setMerchantAccountType] = useState("");
  const [merchantNote, setMerchantNote] = useState("");
  const [merchantWht, setMerchantWht] = useState("");
  const [merchantContact, setMerchantContact] = useState("");

  // Users Fields
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<"ผู้ดูแลระบบสูงสุด" | "ผู้ตรวจสอบ" | "ผู้บันทึกข้อมูล">("ผู้บันทึกข้อมูล");
  const [userStatus, setUserStatus] = useState<"active" | "inactive">("active");
  const [userPhone, setUserPhone] = useState("");
  const [userEmail, setUserEmail] = useState("");

  // Mechanics Fields
  const [mechanicId, setMechanicId] = useState("");
  const [mechanicName, setMechanicName] = useState("");
  const [mechanicPhone, setMechanicPhone] = useState("");
  const [mechanicSpecialty, setMechanicSpecialty] = useState("");
  const [mechanicStatus, setMechanicStatus] = useState<"พร้อมปฏิบัติงาน" | "กำลังปฏิบัติงาน" | "ลาพัก">("พร้อมปฏิบัติงาน");

  // Spare Parts Fields
  const [partId, setPartId] = useState("");
  const [partCode, setPartCode] = useState("");
  const [partName, setPartName] = useState("");
  const [partCategory, setPartCategory] = useState("ไส้กรอง");
  const [partWarehouse, setPartWarehouse] = useState("คลังกลาง (HQ)");
  const [partUnit, setPartUnit] = useState("ชิ้น");
  const [partStock, setPartStock] = useState<number | "">(0);
  const [partMinStock, setPartMinStock] = useState<number | "">(2);
  const [partCostPrice, setPartCostPrice] = useState<number | "">(0);
  const [partStandardPrice, setPartStandardPrice] = useState<number | "">(0);
  const [partLocationBin, setPartLocationBin] = useState("");
  const [partSupplierMerchant, setPartSupplierMerchant] = useState("");
  const [partCompatibleVehicles, setPartCompatibleVehicles] = useState("");
  const [partNotes, setPartNotes] = useState("");

  useEffect(() => {
    if (show) {
      const editMode = editIndex !== null;
      if (subTab === "tanks") {
        setTankId(editMode ? activeData.IDถัง : generateNextId("tanks"));
        setTankName(editMode ? activeData["ชื่อคลัง/ถังเก็บ"] : "");
        setTankMaterial(editMode ? activeData.ประเภทวัสดุ : "");
        setTankMax(editMode ? activeData.ความจุสูงสุด : "");
        setTankCurrent(editMode ? activeData.ปริมาณคงเหลือปัจจุบัน : "");
        setTankThreshold(editMode ? activeData.เกณฑ์แจ้งเตือนต่ำวิกฤต : "");
        setTankPrice(editMode ? activeData.ราคาน้ำมันอ้างอิง : "");
        setTankUnit(editMode ? (activeData.หน่วยนับ && activeData.หน่วยนับ.trim() !== "" ? activeData.หน่วยนับ.trim() : "ลิตร") : "ลิตร");
      } else if (subTab === "vehicles") {
        setVehicleId(editMode ? activeData.IDรถ : generateNextId("vehicles"));
        setVehiclePlate(editMode ? activeData["ทะเบียน/รหัสเครื่องจักร"] : "");
        setVehicleDriver("");
      } else if (subTab === "drivers") {
        setDriverId(editMode ? (activeData.IDพนักงาน || activeData.IDรถ || "") : generateNextId("drivers"));
        setDriverName(editMode ? (activeData.ชื่อพนักงานขับรถ || activeData.พนักงานขับรถ || activeData.พนักงานขับรถประจำคัน || "") : "");
      } else if (subTab === "projects") {
        setProjectName(editMode ? activeData["ชื่อโครงการ/ไซต์งาน"] : "");
        setProjectStatus(editMode ? (activeData.สถานะ || "กำลังดำเนินการ") : "กำลังดำเนินการ");
      } else if (subTab === "merchants") {
        setMerchantId(editMode ? activeData.IDผู้ค้า : generateNextId("merchants"));
        setMerchantName(editMode ? activeData["ชื่อร้านค้า/ผู้ให้บริการ"] : "");
        setMerchantAccountName(editMode ? (activeData.ชื่อบัญชี || "") : "");
        setMerchantCompanyName(editMode ? (activeData.ชื่อบริษัท_ร้านค้า || "") : "");
        setMerchantBank(editMode ? (activeData.ธนาคาร || "") : "");
        setMerchantBranch(editMode ? (activeData.สาขา || "") : "");
        setMerchantAccountNo(editMode ? (activeData.เลขบัญชี || "") : "");
        setMerchantAccountType(editMode ? (activeData.ประเภทบัญชี || "") : "");
        setMerchantNote(editMode ? (activeData.หมายเหตุ || "") : "");
        setMerchantWht(editMode ? (activeData.ชื่อใช้ออก_WHT || "") : "");
        setMerchantContact(editMode ? (activeData.ข้อมูลติดต่อ || "") : "");
      } else if (subTab === "users") {
        setUsername(editMode ? activeData.Username : "");
        setPassword(editMode ? activeData.Password || "" : "");
        setFullName(editMode ? activeData.Name : "");
        setRole(editMode ? activeData.Role : "ผู้บันทึกข้อมูล");
        setUserStatus(editMode ? (activeData.status || "active") : "active");
        setUserPhone(editMode ? (activeData.phone || "") : "");
        setUserEmail(editMode ? (activeData.email || "") : "");
      } else if (subTab === "mechanics") {
        setMechanicId(editMode ? activeData.id : generateNextId("mechanics"));
        setMechanicName(editMode ? (activeData.name || "") : "");
        setMechanicPhone(editMode ? (activeData.phone || "") : "");
        setMechanicSpecialty(editMode ? (activeData.specialty || "") : "");
        setMechanicStatus(editMode ? (activeData.status || "พร้อมปฏิบัติงาน") : "พร้อมปฏิบัติงาน");
      } else if (subTab === "spareparts") {
        setPartId(editMode ? activeData.id : generateNextId("spareparts"));
        setPartCode(editMode ? (activeData.partCode || "") : "");
        setPartName(editMode ? (activeData.name || "") : "");
        setPartCategory(editMode ? (activeData.category || "ทั่วไป") : "ไส้กรอง");
        setPartWarehouse(editMode ? (activeData.warehouse || "คลังกลาง (HQ)") : "คลังกลาง (HQ)");
        setPartUnit(editMode ? (activeData.unit || "ชิ้น") : "ชิ้น");
        setPartStock(editMode ? (activeData.currentStock ?? 0) : 0);
        setPartMinStock(editMode ? (activeData.minStock ?? 2) : 2);
        setPartCostPrice(editMode ? (activeData.costPrice ?? 0) : 0);
        setPartStandardPrice(editMode ? (activeData.standardPrice ?? 0) : 0);
        setPartLocationBin(editMode ? (activeData.locationBin || "") : "");
        setPartSupplierMerchant(editMode ? (activeData.supplierMerchant || "") : "");
        setPartCompatibleVehicles(editMode ? (activeData.compatibleVehicles || "") : "");
        setPartNotes(editMode ? (activeData.notes || "") : "");
      }
    }
  }, [show, subTab, editIndex, activeData]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let data: any = {};

    if (subTab === "tanks") {
      data = {
        IDถัง: tankId,
        "ชื่อคลัง/ถังเก็บ": tankName,
        ประเภทวัสดุ: tankMaterial,
        ความจุสูงสุด: Number(tankMax) || 0,
        ปริมาณคงเหลือปัจจุบัน: Number(tankCurrent) || 0,
        เกณฑ์แจ้งเตือนต่ำวิกฤต: Number(tankThreshold) || 0,
        ราคาน้ำมันอ้างอิง: Number(tankPrice) || 0,
        หน่วยนับ: tankUnit,
      };
    } else if (subTab === "vehicles") {
      data = {
        IDรถ: vehicleId,
        "ทะเบียน/รหัสเครื่องจักร": vehiclePlate,
      };
    } else if (subTab === "drivers") {
      data = {
        IDพนักงาน: driverId,
        ชื่อพนักงานขับรถ: driverName,
      };
    } else if (subTab === "projects") {
      data = {
        "ชื่อโครงการ/ไซต์งาน": projectName,
        สถานะ: projectStatus,
      };
    } else if (subTab === "merchants") {
      data = {
        IDผู้ค้า: merchantId,
        "ชื่อร้านค้า/ผู้ให้บริการ": merchantName,
        ชื่อบัญชี: merchantAccountName || undefined,
        ชื่อบริษัท_ร้านค้า: merchantCompanyName || undefined,
        ธนาคาร: merchantBank || undefined,
        สาขา: merchantBranch || undefined,
        เลขบัญชี: merchantAccountNo || undefined,
        ประเภทบัญชี: merchantAccountType || undefined,
        หมายเหตุ: merchantNote || undefined,
        ชื่อใช้ออก_WHT: merchantWht || undefined,
        ข้อมูลติดต่อ: merchantContact || undefined,
      };
    } else if (subTab === "users") {
      data = {
        Username: username,
        Password: password,
        Name: fullName,
        Role: role,
        status: userStatus,
        phone: userPhone || undefined,
        email: userEmail || undefined,
      };
    } else if (subTab === "mechanics") {
      data = {
        id: mechanicId,
        name: mechanicName.trim(),
        phone: mechanicPhone.trim() || undefined,
        specialty: mechanicSpecialty.trim() || undefined,
        status: mechanicStatus,
      };
    } else if (subTab === "spareparts") {
      const nowIso = new Date().toISOString();
      data = {
        ...(editIndex !== null && activeData ? activeData : {}),
        id: partId,
        partCode: partCode.trim(),
        name: partName.trim(),
        category: partCategory.trim() || "ทั่วไป",
        warehouse: partWarehouse.trim() || "คลังกลาง (HQ)",
        unit: partUnit.trim() || "ชิ้น",
        currentStock: Number(partStock) || 0,
        minStock: Number(partMinStock) || 0,
        costPrice: Number(partCostPrice) || 0,
        standardPrice: Number(partStandardPrice) || Number(partCostPrice) || 0,
        locationBin: partLocationBin.trim() || undefined,
        supplierMerchant: partSupplierMerchant.trim() || undefined,
        compatibleVehicles: partCompatibleVehicles.trim() || undefined,
        notes: partNotes.trim() || undefined,
        createdAt: editIndex !== null && activeData?.createdAt ? activeData.createdAt : nowIso,
        updatedAt: nowIso,
      };
    }

    onSubmit(data);
  };

  const getTitle = () => {
    const act = editIndex !== null ? "แก้ไข" : "เพิ่ม";
    switch (subTab) {
      case "tanks":
        return `${act}ข้อมูลถังจัดเก็บ / บัตรคลัง`;
      case "vehicles":
        return `${act}ข้อมูลเครื่องจักร / ทะเบียนรถ`;
      case "drivers":
        return `${act}ข้อมูลพนักงานขับรถ`;
      case "projects":
        return `${act}ข้อมูลโครงการ / ไซต์งาน`;
      case "merchants":
        return `${act}ข้อมูลผู้ส่งพัสดุคู่ค้า`;
      case "mechanics":
        return `${act}ทะเบียนช่างซ่อมบำรุง`;
      case "spareparts":
        return `${act}ทะเบียนอะไหล่กลาง`;
      case "users":
        return `${act}บัญชีพนักงานเข้าระบบ`;
    }
  };

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="master-data-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            key="master-data-modal-card"
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ duration: 0.2 }}
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
          >
            {/* Header */}
            <div className="bg-slate-900 text-white px-6 py-4 flex justify-between items-center">
              <h3 className="text-xs font-black">{getTitle()}</h3>
              <button onClick={onClose} className="text-slate-400 hover:text-white transition">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="space-y-3.5">
                {subTab === "tanks" && (
                  <>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ID ถังพัสดุ</label>
                      <input
                        type="text"
                        readOnly
                        value={tankId}
                        className="w-full bg-slate-200 text-slate-600 rounded-xl px-3 py-2 text-xs font-mono font-bold focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ชื่อเรียกถังจัดเก็บ / บัตรเติมเงิน</label>
                      <input
                        type="text"
                        required
                        placeholder="เช่น ถังดีเซล แคมป์ประโคนชัย"
                        value={tankName}
                        onChange={(e) => setTankName(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ประเภทวัสดุผลิตภัณฑ์</label>
                      <input
                        type="text"
                        required
                        placeholder="เช่น น้ำมันดีเซลหมุนเร็ว, ยางมะตอย AC-20"
                        value={tankMaterial}
                        onChange={(e) => setTankMaterial(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">ความจุพิกัดสูงสุด</label>
                        <input
                          type="number"
                          required
                          placeholder="0.00"
                          value={tankMax}
                          onChange={(e) => setTankMax(e.target.value === "" ? "" : parseFloat(e.target.value))}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">ปริมาณคงเหลือปัจจุบัน</label>
                        <input
                          type="number"
                          required
                          placeholder="0.00"
                          value={tankCurrent}
                          onChange={(e) => setTankCurrent(e.target.value === "" ? "" : parseFloat(e.target.value))}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold font-mono"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">เกณฑ์เตือนสต๊อกต่ำ</label>
                        <input
                          type="number"
                          required
                          placeholder="0.00"
                          value={tankThreshold}
                          onChange={(e) => setTankThreshold(e.target.value === "" ? "" : parseFloat(e.target.value))}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold font-mono text-rose-600"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">ราคาน้ำมันอ้างอิง</label>
                        <input
                          type="number"
                          step="any"
                          required
                          placeholder="0.00"
                          value={tankPrice}
                          onChange={(e) => setTankPrice(e.target.value === "" ? "" : parseFloat(e.target.value))}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold font-mono text-amber-600"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">หน่วยนับปริมาณ</label>
                      <input
                        type="text"
                        required
                        placeholder="เช่น ลิตร, กิโลกรัม, บาท"
                        value={tankUnit}
                        onChange={(e) => setTankUnit(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>
                  </>
                )}

                {subTab === "vehicles" && (
                  <>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ID รถในสังกัด</label>
                      <input
                        type="text"
                        readOnly
                        value={vehicleId}
                        className="w-full bg-slate-200 text-slate-600 rounded-xl px-3 py-2 text-xs font-mono font-bold focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ทะเบียน/รหัสเครื่องจักร</label>
                      <input
                        type="text"
                        required
                        placeholder="เช่น 83-1234 บุรีรัมย์"
                        value={vehiclePlate}
                        onChange={(e) => setVehiclePlate(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold"
                      />
                    </div>
                  </>
                )}

                {subTab === "drivers" && (
                  <>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">รหัสพนักงานขับรถ (ID)</label>
                      <input
                        type="text"
                        readOnly
                        value={driverId}
                        className="w-full bg-slate-200 text-slate-600 rounded-xl px-3 py-2 text-xs font-mono font-bold focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ชื่อ-นามสกุล พนักงานขับรถ</label>
                      <input
                        type="text"
                        required
                        placeholder="ระบุชื่อ-สกุลพนักงานขับรถ"
                        value={driverName}
                        onChange={(e) => setDriverName(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold"
                      />
                    </div>
                  </>
                )}

                {subTab === "projects" && (
                  <>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ชื่อโครงการ / แคมป์ไซต์ก่อสร้าง</label>
                      <input
                        type="text"
                        required
                        placeholder="เช่น โครงการถนนสายหลัก บุรีรัมย์"
                        value={projectName}
                        onChange={(e) => setProjectName(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">สถานะการดำเนินงานโครงการ</label>
                      <select
                        value={projectStatus}
                        onChange={(e) => setProjectStatus(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 focus:ring-1 focus:ring-indigo-500 font-bold cursor-pointer"
                      >
                        <option value="กำลังดำเนินการ">🟢 กำลังดำเนินการ (โครงการที่ทำงานอยู่)</option>
                        <option value="ปิดโครงการแล้ว">🔴 ปิดโครงการแล้ว (ปิดจบโครงการแล้ว)</option>
                      </select>
                    </div>
                  </>
                )}

                {subTab === "merchants" && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">ID ร้านค้าคู่ค้า</label>
                        <input
                          type="text"
                          readOnly
                          value={merchantId}
                          className="w-full bg-slate-200 text-slate-600 rounded-xl px-3 py-2 text-xs font-mono font-bold focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">ชื่อบัญชีรับโอนเงิน (ตามสมุด)</label>
                        <input
                          type="text"
                          placeholder="ชื่อตามหน้าสมุดบัญชี"
                          value={merchantAccountName}
                          onChange={(e) => setMerchantAccountName(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ชื่อร้านค้า / ผู้ให้บริการคู่สัญญา *</label>
                      <input
                        type="text"
                        required
                        placeholder="เช่น บจก.บุรีรัมย์ธงชัยก่อสร้าง, ปตท. พาร์ทเนอร์"
                        value={merchantName}
                        onChange={(e) => setMerchantName(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ชื่อบริษัท / ร้านค้า / ผู้รับเหมา</label>
                      <input
                        type="text"
                        placeholder="ชื่อนิติบุคคลหรือชื่อร้านค้าทางการ"
                        value={merchantCompanyName}
                        onChange={(e) => setMerchantCompanyName(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">ธนาคาร</label>
                        <input
                          type="text"
                          placeholder="เช่น กรุงเทพ, กสิกรไทย, กรุงไทย"
                          value={merchantBank}
                          onChange={(e) => setMerchantBank(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">สาขา</label>
                        <input
                          type="text"
                          placeholder="เช่น บุรีรัมย์, สาขาหลัก"
                          value={merchantBranch}
                          onChange={(e) => setMerchantBranch(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">เลขที่บัญชี</label>
                        <input
                          type="text"
                          placeholder="เช่น 297-4-731818"
                          value={merchantAccountNo}
                          onChange={(e) => setMerchantAccountNo(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">ประเภทบัญชี</label>
                        <input
                          type="text"
                          placeholder="เช่น ออมทรัพย์, กระแสรายวัน"
                          value={merchantAccountType}
                          onChange={(e) => setMerchantAccountType(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">หมายเหตุ / ค่าใช้จ่าย</label>
                        <input
                          type="text"
                          placeholder="เช่น ค่าน้ำมันเครื่อง, ค่าอะไหล่"
                          value={merchantNote}
                          onChange={(e) => setMerchantNote(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">ข้อมูลติดต่อ / โทรศัพท์</label>
                        <input
                          type="text"
                          placeholder="เบอร์โทรหรือช่องทางติดต่อ"
                          value={merchantContact}
                          onChange={(e) => setMerchantContact(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                    </div>
                  </>
                )}

                {subTab === "users" && (
                  <>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">บัญชีเข้าใช้งาน (Username)</label>
                      <input
                        type="text"
                        required
                        disabled={editIndex !== null}
                        placeholder="เช่น anucha.k"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold disabled:bg-slate-100 disabled:text-slate-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">รหัสความปลอดภัย (Password)</label>
                      <input
                        type="password"
                        required
                        placeholder="ระบุรหัสผ่านของคุณ"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ชื่อจริงพนักงาน (Full name)</label>
                      <input
                        type="text"
                        required
                        placeholder="เช่น นายอภิสิทธิ์ ใจกล้า"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">สิทธิ์ในการตรวจสอบข้อมูล (Role)</label>
                      <select
                        value={role}
                        onChange={(e) => setRole(e.target.value as any)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold"
                      >
                        <option value="ผู้บันทึกข้อมูล">ผู้บันทึกข้อมูล (Operator / เสมียนคลัง)</option>
                        <option value="ผู้ตรวจสอบ">ผู้ตรวจสอบ (Inspector / วิศวกรโครงการ)</option>
                        <option value="ผู้ดูแลระบบสูงสุด">ผู้ดูแลระบบสูงสุด (Administrator)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">สถานะการใช้งานบัญชี (Status)</label>
                      <select
                        value={userStatus}
                        onChange={(e) => setUserStatus(e.target.value as "active" | "inactive")}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold"
                      >
                        <option value="active">🟢 เปิดใช้งานปกติ (Active)</option>
                        <option value="inactive">🔴 ระงับการใช้งาน (Inactive / Suspended)</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">เบอร์โทรศัพท์ (ถ้ามี)</label>
                        <input
                          type="tel"
                          placeholder="เช่น 081-234-5678"
                          value={userPhone}
                          onChange={(e) => setUserPhone(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">อีเมลพนักงาน (ถ้ามี)</label>
                        <input
                          type="email"
                          placeholder="user@example.com"
                          value={userEmail}
                          onChange={(e) => setUserEmail(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                    </div>
                  </>
                )}

                {subTab === "mechanics" && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">รหัสช่าง (Mechanic ID)</label>
                        <input
                          type="text"
                          readOnly
                          value={mechanicId}
                          className="w-full bg-slate-200 text-slate-600 rounded-xl px-3 py-2 text-xs font-mono font-bold focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">สถานะปฏิบัติงาน</label>
                        <select
                          value={mechanicStatus}
                          onChange={(e) => setMechanicStatus(e.target.value as any)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold"
                        >
                          <option value="พร้อมปฏิบัติงาน">พร้อมปฏิบัติงาน</option>
                          <option value="กำลังปฏิบัติงาน">กำลังปฏิบัติงาน</option>
                          <option value="ลาพัก">ลาพัก</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ชื่อ-สกุล ช่าง / ทีมช่างซ่อมบำรุง</label>
                      <input
                        type="text"
                        required
                        placeholder="เช่น ช่างสมชาย เครื่องยนต์-ไฮดรอลิก"
                        value={mechanicName}
                        onChange={(e) => setMechanicName(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500 font-bold"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">ความเชี่ยวชาญเฉพาะทาง</label>
                        <input
                          type="text"
                          placeholder="เช่น เครื่องยนต์ดีเซล, ไฮดรอลิก, ช่วงล่าง"
                          value={mechanicSpecialty}
                          onChange={(e) => setMechanicSpecialty(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">เบอร์ติดต่อ</label>
                        <input
                          type="tel"
                          placeholder="เช่น 089-123-4567"
                          value={mechanicPhone}
                          onChange={(e) => setMechanicPhone(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                    </div>
                  </>
                )}

                {subTab === "spareparts" && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">ID อะไหล่</label>
                        <input
                          type="text"
                          readOnly
                          value={partId}
                          className="w-full bg-slate-200 text-slate-600 rounded-xl px-3 py-2 text-xs font-mono font-bold focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">รหัสอะไหล่ (Part Code) *</label>
                        <input
                          type="text"
                          required
                          placeholder="เช่น FLT-OIL-001"
                          value={partCode}
                          onChange={(e) => setPartCode(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 font-mono font-bold focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">ชื่อรายการอะไหล่ *</label>
                      <input
                        type="text"
                        required
                        placeholder="เช่น ไส้กรองน้ำมันเครื่อง Isuzu D-Max / PC200"
                        value={partName}
                        onChange={(e) => setPartName(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 font-bold focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">หมวดหมู่</label>
                        <input
                          type="text"
                          required
                          placeholder="ไส้กรอง / ยาง / ทั่วไป"
                          value={partCategory}
                          onChange={(e) => setPartCategory(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">คลังจัดเก็บ</label>
                        <input
                          type="text"
                          value={partWarehouse}
                          onChange={(e) => setPartWarehouse(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">หน่วยนับ *</label>
                        <input
                          type="text"
                          required
                          placeholder="ชิ้น / ลูก / ลิตร"
                          value={partUnit}
                          onChange={(e) => setPartUnit(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-750 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">คงเหลือ</label>
                        <input
                          type="number"
                          step="any"
                          value={partStock}
                          onChange={(e) => setPartStock(e.target.value === "" ? "" : Number(e.target.value))}
                          className="w-full border border-slate-200 rounded-xl px-2.5 py-2 text-xs bg-white font-mono text-right"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">ขั้นต่ำ (Min)</label>
                        <input
                          type="number"
                          step="any"
                          value={partMinStock}
                          onChange={(e) => setPartMinStock(e.target.value === "" ? "" : Number(e.target.value))}
                          className="w-full border border-slate-200 rounded-xl px-2.5 py-2 text-xs bg-white font-mono text-right"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">ราคาทุน</label>
                        <input
                          type="number"
                          step="any"
                          value={partCostPrice}
                          onChange={(e) => setPartCostPrice(e.target.value === "" ? "" : Number(e.target.value))}
                          className="w-full border border-slate-200 rounded-xl px-2.5 py-2 text-xs bg-white font-mono text-right"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">ราคากลาง</label>
                        <input
                          type="number"
                          step="any"
                          value={partStandardPrice}
                          onChange={(e) => setPartStandardPrice(e.target.value === "" ? "" : Number(e.target.value))}
                          className="w-full border border-slate-200 rounded-xl px-2.5 py-2 text-xs bg-white font-mono text-right"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">จุดเก็บ / ชั้นวาง</label>
                        <input
                          type="text"
                          placeholder="เช่น แร็ค A ชั้น 2"
                          value={partLocationBin}
                          onChange={(e) => setPartLocationBin(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">รุ่นรถ/เครื่องจักรที่ใช้ร่วมได้</label>
                        <input
                          type="text"
                          placeholder="เช่น PC200, Isuzu D-Max"
                          value={partCompatibleVehicles}
                          onChange={(e) => setPartCompatibleVehicles(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">ร้านค้าคู่ค้าประจำ</label>
                        <input
                          type="text"
                          value={partSupplierMerchant}
                          onChange={(e) => setPartSupplierMerchant(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">หมายเหตุ</label>
                        <input
                          type="text"
                          value={partNotes}
                          onChange={(e) => setPartNotes(e.target.value)}
                          className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white"
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="flex justify-end space-x-2 border-t pt-4 border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="text-xs text-slate-600 hover:text-slate-800 border px-4 py-2 rounded-xl font-bold cursor-pointer transition"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="text-xs text-white bg-slate-900 hover:bg-slate-800 px-5 py-2.5 rounded-xl font-black shadow-md cursor-pointer transition"
                >
                  บันทึกข้อมูลแกนกลาง
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
