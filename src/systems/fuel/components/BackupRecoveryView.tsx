import React, { useState, useRef } from "react";
import {
  Download,
  Upload,
  Database as DatabaseIcon,
  ShieldCheck,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  HardDrive,
  Clock,
  Layers,
  FileCode,
} from "lucide-react";
import { Database } from "../services/db";
import { User, AuditActionType, AuditCategoryType } from "../types";

interface BackupRecoveryViewProps {
  fullDatabase: Database;
  currentUser?: User | null;
  onRestoreDatabase?: (restoredDb: Database) => Promise<void> | void;
  onLogAuditEvent?: (
    action: AuditActionType,
    category: AuditCategoryType,
    target: string,
    details: string
  ) => void;
  onTriggerToast?: (title: string, desc: string, type: "success" | "error" | "info") => void;
}

export default function BackupRecoveryView({
  fullDatabase,
  currentUser,
  onRestoreDatabase,
  onLogAuditEvent,
  onTriggerToast,
}: BackupRecoveryViewProps) {
  const [isRestoring, setIsRestoring] = useState(false);
  const [restorePreview, setRestorePreview] = useState<any | null>(null);
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Download full JSON backup
  const handleDownloadBackup = () => {
    try {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, "0");
      const dateStr = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(
        now.getHours()
      )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

      const backupData = {
        app: "PETRO-MACH BTC SDMS",
        version: "3.2.0",
        exportedAt: now.toISOString(),
        exportedBy: currentUser?.Name || "ผู้ดูแลระบบ",
        summary: {
          tanksCount: fullDatabase.tanks?.length || 0,
          vehiclesCount: fullDatabase.vehicles?.length || 0,
          driversCount: fullDatabase.drivers?.length || 0,
          projectsCount: fullDatabase.projects?.length || 0,
          merchantsCount: fullDatabase.merchants?.length || 0,
          usersCount: fullDatabase.users?.length || 0,
          receiptsCount: fullDatabase.receipts?.length || 0,
          disbursementsCount: fullDatabase.disbursements?.length || 0,
          repairTicketsCount: fullDatabase.repairTickets?.length || 0,
          sparePartsCount: fullDatabase.spareParts?.length || 0,
          auditLogsCount: fullDatabase.auditLogs?.length || 0,
        },
        data: fullDatabase,
      };

      const jsonStr = JSON.stringify(backupData, null, 2);
      const blob = new Blob([jsonStr], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `petromach_system_backup_${dateStr}.json`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      if (onLogAuditEvent) {
        onLogAuditEvent(
          "BACKUP",
          "SYSTEM",
          `ไฟล์สำรอง: petromach_system_backup_${dateStr}.json`,
          `ดาวน์โหลดข้อมูลสำรองทั้งระบบเรียบร้อย (รวม ${fullDatabase.receipts?.length || 0} ใบรับ, ${
            fullDatabase.disbursements?.length || 0
          } ใบจ่าย, ${fullDatabase.repairTickets?.length || 0} ใบแจ้งซ่อม)`
        );
      }

      if (onTriggerToast) {
        onTriggerToast("สำรองข้อมูลสำเร็จ", "ดาวน์โหลดไฟล์สำรองข้อมูล JSON เรียบร้อยแล้ว", "success");
      }
    } catch (err: any) {
      if (onTriggerToast) {
        onTriggerToast("สำรองข้อมูลไม่สำเร็จ", err?.message || "เกิดข้อผิดพลาด", "error");
      }
    }
  };

  // Handle selected backup file
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const parsed = JSON.parse(text);

        // Normalize data if encapsulated in .data
        const targetDb = parsed.data || parsed;

        if (
          !targetDb ||
          (!Array.isArray(targetDb.tanks) &&
            !Array.isArray(targetDb.receipts) &&
            !Array.isArray(targetDb.users))
        ) {
          throw new Error("ไฟล์ที่เลือกไม่ใช่รูปแบบไฟล์สำรองระบบ PETRO-MACH ที่ถูกต้อง");
        }

        setRestorePreview({
          filename: file.name,
          fileSize: (file.size / 1024).toFixed(1) + " KB",
          exportedAt: parsed.exportedAt || "ไม่ระบุ",
          exportedBy: parsed.exportedBy || "ไม่ระบุ",
          tanksCount: Array.isArray(targetDb.tanks) ? targetDb.tanks.length : 0,
          vehiclesCount: Array.isArray(targetDb.vehicles) ? targetDb.vehicles.length : 0,
          usersCount: Array.isArray(targetDb.users) ? targetDb.users.length : 0,
          receiptsCount: Array.isArray(targetDb.receipts) ? targetDb.receipts.length : 0,
          disbursementsCount: Array.isArray(targetDb.disbursements) ? targetDb.disbursements.length : 0,
          repairTicketsCount: Array.isArray(targetDb.repairTickets) ? targetDb.repairTickets.length : 0,
          sparePartsCount: Array.isArray(targetDb.spareParts) ? targetDb.spareParts.length : 0,
          auditLogsCount: Array.isArray(targetDb.auditLogs) ? targetDb.auditLogs.length : 0,
          parsedDb: targetDb,
        });

        setShowRestoreModal(true);
      } catch (err: any) {
        if (onTriggerToast) {
          onTriggerToast("ไฟล์ไม่ถูกต้อง", err?.message || "ไม่สามารถอ่านไฟล์สำรองได้", "error");
        }
      }
    };
    reader.readAsText(file);

    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  // Confirm restore
  const handleConfirmRestore = async () => {
    if (!restorePreview?.parsedDb || !onRestoreDatabase) return;
    setIsRestoring(true);
    try {
      await onRestoreDatabase(restorePreview.parsedDb);

      if (onLogAuditEvent) {
        onLogAuditEvent(
          "RESTORE",
          "SYSTEM",
          `กู้คืนจากไฟล์: ${restorePreview.filename}`,
          `กู้คืนฐานข้อมูลสำเร็จ (ประกอบด้วย ${restorePreview.receiptsCount} ใบรับ, ${restorePreview.disbursementsCount} ใบจ่าย, ${restorePreview.usersCount} ผู้ใช้)`
        );
      }

      setShowRestoreModal(false);
      setRestorePreview(null);

      if (onTriggerToast) {
        onTriggerToast("กู้คืนข้อมูลสำเร็จ", "ระบบได้ปรับปรุงและบันทึกข้อมูลจากไฟล์สำรองแล้ว", "success");
      }
    } catch (err: any) {
      if (onTriggerToast) {
        onTriggerToast("กู้คืนข้อมูลไม่สำเร็จ", err?.message || "เกิดข้อผิดพลาดในการกู้คืนข้อมูล", "error");
      }
    } finally {
      setIsRestoring(false);
    }
  };

  // CSV Exporter helper
  const exportCsv = (filename: string, headers: string[], rows: (string | number)[][]) => {
    const csvContent =
      "\uFEFF" +
      [
        headers.join(","),
        ...rows.map((row) =>
          row
            .map((val) => {
              const str = String(val ?? "").replace(/"/g, '""');
              return `"${str}"`;
            })
            .join(",")
        ),
      ].join("\r\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    if (onLogAuditEvent) {
      onLogAuditEvent("EXPORT", "SYSTEM", filename, `ส่งออกรายงาน ${filename} จำนวน ${rows.length} รายการ`);
    }
  };

  // Export Specific Tables
  const exportReceipts = () => {
    const headers = ["IDรายการ", "วันที่รับเข้า", "ชื่อสินค้า_คลัง", "จำนวนที่ซื้อ", "ราคาต่อหน่วย", "มูลค่ารวม", "ร้านค้า", "เลขที่PO_ใบสั่งซื้อ", "เลขที่ใบส่งของ", "สถานะ", "ผู้บันทึก", "ผู้ตรวจสอบ"];
    const rows = (fullDatabase.receipts || []).map((r) => [
      r.IDรายการ,
      r.วันที่รับเข้า,
      r["ชื่อสินค้า (คลัง)"],
      r.จำนวนที่ซื้อ,
      r.ราคา,
      r.มูลค่ารวม,
      r.ร้านค้า,
      r["เลขที่ใบสั่งชื้อ (PO)"] || "",
      r.เลขที่ใบส่งสินค้า || "",
      r.สถานะ,
      r.ผู้บันทึก,
      r.ผู้ตรวจสอบ,
    ]);
    exportCsv(`sdms_receipts_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const exportDisbursements = () => {
    const headers = ["IDรายการ", "วันที่", "ชื่อสินค้า_คลัง", "จำนวนที่จ่าย", "ราคาต่อหน่วย", "มูลค่ารวม", "ทะเบียน_เครื่องจักร", "ผู้เบิก_คนขับ", "โครงการ", "เลขไมล์_ชั่วโมง", "สถานะ", "ผู้บันทึก", "ผู้ตรวจสอบ"];
    const rows = (fullDatabase.disbursements || []).map((d) => [
      d.IDรายการ,
      d.วันที่,
      d["ชื่อสินค้า (คลัง)"],
      d.จำนวนที่จ่าย,
      d.ราคา,
      d.มูลค่ารวม,
      d.ทะเบียน || "",
      d["ผู้เบิก/คนขับ"] || "",
      d.โครงการ || "",
      d["เลขไมล์/ชั่วโมงการทำงาน"] || d.เลขไมล์ || "",
      d.สถานะ,
      d.ผู้บันทึก,
      d.ผู้ตรวจสอบ,
    ]);
    exportCsv(`sdms_disbursements_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const exportTanks = () => {
    const headers = ["IDถัง", "ชื่อคลัง_ถังเก็บ", "ความจุสูงสุด", "ปริมาณคงเหลือปัจจุบัน", "เกณฑ์แจ้งเตือนต่ำวิกฤต", "ราคาน้ำมันอ้างอิง", "หน่วยนับ"];
    const rows = (fullDatabase.tanks || []).map((t) => [
      t.IDถัง,
      t["ชื่อคลัง/ถังเก็บ"],
      t.ความจุสูงสุด,
      t.ปริมาณคงเหลือปัจจุบัน,
      t.เกณฑ์แจ้งเตือนต่ำวิกฤต,
      t.ราคาน้ำมันอ้างอิง,
      t.หน่วยนับ || "ลิตร",
    ]);
    exportCsv(`sdms_tanks_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const exportVehicles = () => {
    const headers = ["IDรถ", "ทะเบียน_รหัสเครื่องจักร"];
    const rows = (fullDatabase.vehicles || []).map((v) => [v.IDรถ, v["ทะเบียน/รหัสเครื่องจักร"]]);
    exportCsv(`sdms_vehicles_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const exportRepairTickets = () => {
    const headers = ["IDใบสั่งซ่อม", "ทะเบียนเครื่องจักร", "วันที่แจ้ง", "อาการชำรุด", "ระดับความสำคัญ", "สถานะ", "ค่าแรงช่าง", "ค่าอะไหล่", "ค่าใช้จ่ายรวม", "ช่างผู้รับผิดชอบ", "ผู้ตรวจสอบ"];
    const rows = (fullDatabase.repairTickets || []).map((rt) => [
      rt.id,
      rt.vehiclePlate,
      rt.requestDate,
      rt.symptomDescription || "",
      rt.urgency || "",
      rt.status,
      rt.laborCost || 0,
      rt.partsCost || 0,
      rt.totalCost || 0,
      rt.assignedMechanic || "",
      rt.approvedBy || "",
    ]);
    exportCsv(`sdms_repairs_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const exportSpareParts = () => {
    const headers = ["รหัสอะไหล่", "ชื่ออะไหล่", "หมวดหมู่", "คงเหลือ", "ขั้นต่ำ", "ราคาต่อหน่วย", "หน่วยนับ"];
    const rows = (fullDatabase.spareParts || []).map((sp) => [
      sp.partCode,
      sp.name,
      sp.category || "",
      sp.currentStock,
      sp.minStock,
      sp.costPrice,
      sp.unit,
    ]);
    exportCsv(`sdms_spare_parts_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const exportUsers = () => {
    const headers = ["ชื่อผู้ใช้", "ชื่อจริงพนักงาน", "สิทธิ์", "สถานะ", "เบอร์โทร", "อีเมล", "เข้าสู่ระบบล่าสุด"];
    const rows = (fullDatabase.users || []).map((u) => [
      u.Username,
      u.Name,
      u.Role,
      u.status || "active",
      u.phone || "",
      u.email || "",
      u.lastLogin || "",
    ]);
    exportCsv(`sdms_users_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  return (
    <div className="space-y-6">
      {/* 1. Database Overview Banner */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white rounded-3xl p-6 shadow-md relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30 text-xs font-bold">
              <DatabaseIcon className="w-3.5 h-3.5" /> ข้อมูลในเบราว์เซอร์ (100%)
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
              ศูนย์สำรองและกู้คืนข้อมูลระบบ (Backup & Disaster Recovery)
            </h2>
            <p className="text-slate-300 text-xs sm:text-sm max-w-2xl leading-relaxed">
              เครื่องมือสำรองข้อมูลฉุกเฉินระดับองค์กร สามารถดาวน์โหลดสำเนาข้อมูลทั้งระบบเก็บไว้แบบออฟไลน์
              และกู้คืนระบบกลับมาได้ทันทีเมื่อเกิดเหตุฉุกเฉิน พร้อมระบบตรวจสอบย้อนหลังทุกกิจกรรม
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 shrink-0">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold text-xs shadow-lg transition transform active:scale-95 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              สำรองข้อมูลทั้งระบบ (.json)
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-extrabold text-xs transition transform active:scale-95 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              กู้คืนจากไฟล์สำรอง
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        </div>
      </div>

      {/* 2. System Current Record Summary */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
        <h3 className="text-xs font-black text-slate-800 uppercase tracking-wider mb-3 flex items-center gap-2">
          <Layers className="w-4 h-4 text-indigo-600" />
          สรุปปริมาณข้อมูลที่จัดเก็บอยู่ในระบบปัจจุบัน
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-bold text-slate-500">ใบรับเข้าน้ำมัน</div>
            <div className="text-lg font-black text-slate-800 mt-0.5">{fullDatabase.receipts?.length || 0} รายการ</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-bold text-slate-500">ใบเบิกจ่ายน้ำมัน</div>
            <div className="text-lg font-black text-slate-800 mt-0.5">{fullDatabase.disbursements?.length || 0} รายการ</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-bold text-slate-500">ถัง/คลังน้ำมัน</div>
            <div className="text-lg font-black text-slate-800 mt-0.5">{fullDatabase.tanks?.length || 0} ถัง</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-bold text-slate-500">เครื่องจักร & ทะเบียน</div>
            <div className="text-lg font-black text-slate-800 mt-0.5">{fullDatabase.vehicles?.length || 0} คัน</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-bold text-slate-500">ใบสั่งซ่อมบำรุง</div>
            <div className="text-lg font-black text-slate-800 mt-0.5">{fullDatabase.repairTickets?.length || 0} ใบ</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-bold text-slate-500">รายการอะไหล่ในคลัง</div>
            <div className="text-lg font-black text-slate-800 mt-0.5">{fullDatabase.spareParts?.length || 0} รายการ</div>
          </div>
        </div>
      </div>

      {/* 3. Multi-Module Report Export Center */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div>
          <h3 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            ส่งออกรายงานข้อมูลรายระบบ (Export Excel / CSV)
          </h3>
          <p className="text-slate-500 text-xs mt-1">
            ดาวน์โหลดไฟล์รายงานตารางข้อมูลพร้อมจัดรูปแบบ UTF-8 BOM แสดงภาษาไทยได้อย่างสมบูรณ์ในโปรแกรม Microsoft Excel
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 transition flex items-center justify-between">
            <div>
              <div className="font-bold text-xs text-slate-900">1. รายการรับเข้าน้ำมัน (PO & Receipts)</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{fullDatabase.receipts?.length || 0} รายการบันทึก</div>
            </div>
            <button
              type="button"
              onClick={exportReceipts}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-emerald-700 hover:bg-emerald-50 text-xs font-bold shadow-2xs transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 transition flex items-center justify-between">
            <div>
              <div className="font-bold text-xs text-slate-900">2. รายการเบิกจ่ายน้ำมัน (Disbursements)</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{fullDatabase.disbursements?.length || 0} รายการบันทึก</div>
            </div>
            <button
              type="button"
              onClick={exportDisbursements}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-emerald-700 hover:bg-emerald-50 text-xs font-bold shadow-2xs transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 transition flex items-center justify-between">
            <div>
              <div className="font-bold text-xs text-slate-900">3. คลังและถังน้ำมัน (Fuel Tanks)</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{fullDatabase.tanks?.length || 0} ถังจัดเก็บ</div>
            </div>
            <button
              type="button"
              onClick={exportTanks}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-emerald-700 hover:bg-emerald-50 text-xs font-bold shadow-2xs transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 transition flex items-center justify-between">
            <div>
              <div className="font-bold text-xs text-slate-900">4. ทะเบียนเครื่องจักร & รถ (Vehicles)</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{fullDatabase.vehicles?.length || 0} คัน</div>
            </div>
            <button
              type="button"
              onClick={exportVehicles}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-emerald-700 hover:bg-emerald-50 text-xs font-bold shadow-2xs transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 transition flex items-center justify-between">
            <div>
              <div className="font-bold text-xs text-slate-900">5. ใบสั่งซ่อมและประวัติซ่อม (Repairs)</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{fullDatabase.repairTickets?.length || 0} รายการ</div>
            </div>
            <button
              type="button"
              onClick={exportRepairTickets}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-emerald-700 hover:bg-emerald-50 text-xs font-bold shadow-2xs transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 transition flex items-center justify-between">
            <div>
              <div className="font-bold text-xs text-slate-900">6. สต็อกอะไหล่ข้ามคลัง (Spare Parts)</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{fullDatabase.spareParts?.length || 0} รายการ</div>
            </div>
            <button
              type="button"
              onClick={exportSpareParts}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-emerald-700 hover:bg-emerald-50 text-xs font-bold shadow-2xs transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 transition flex items-center justify-between">
            <div>
              <div className="font-bold text-xs text-slate-900">7. บัญชีผู้ใช้งานระบบ (User Accounts)</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{fullDatabase.users?.length || 0} บัญชี</div>
            </div>
            <button
              type="button"
              onClick={exportUsers}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-emerald-700 hover:bg-emerald-50 text-xs font-bold shadow-2xs transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </div>
        </div>
      </div>

      {/* 4. Restore Confirmation Modal */}
      {showRestoreModal && restorePreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl p-6 w-full max-w-lg space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900">ยืนยันการกู้คืนข้อมูลระบบ</h3>
                <p className="text-xs text-slate-500">
                  โปรดตรวจสอบข้อมูลในไฟล์สำรองก่อนดำเนินการ
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900 leading-relaxed space-y-1">
              <div className="font-bold">⚠️ ข้อควรระวัง:</div>
              <div>
                การกู้คืนข้อมูลจะทำการแทนที่ข้อมูลในระบบด้วยข้อมูลจากไฟล์สำรอง 
                แนะนำให้กดปุ่ม <strong>"สำรองข้อมูลทั้งระบบ"</strong> เก็บสำรองไว้ก่อนดำเนินการ
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">ชื่อไฟล์:</span>
                <span className="font-bold font-mono text-slate-800">{restorePreview.filename}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">ขนาดไฟล์:</span>
                <span className="font-bold text-slate-800">{restorePreview.fileSize}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">วันที่ส่งออก:</span>
                <span className="font-bold text-slate-800">{restorePreview.exportedAt}</span>
              </div>
              <div className="border-t border-slate-200 pt-2 grid grid-cols-2 gap-2 text-[11px]">
                <div>• ถังน้ำมัน: <strong>{restorePreview.tanksCount}</strong> ถัง</div>
                <div>• เครื่องจักร: <strong>{restorePreview.vehiclesCount}</strong> คัน</div>
                <div>• ผู้ใช้: <strong>{restorePreview.usersCount}</strong> บัญชี</div>
                <div>• ใบรับ: <strong>{restorePreview.receiptsCount}</strong> ใบ</div>
                <div>• ใบจ่าย: <strong>{restorePreview.disbursementsCount}</strong> ใบ</div>
                <div>• งานซ่อม: <strong>{restorePreview.repairTicketsCount}</strong> ใบ</div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isRestoring}
                onClick={() => {
                  setShowRestoreModal(false);
                  setRestorePreview(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-100 transition cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={isRestoring}
                onClick={handleConfirmRestore}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black shadow-sm transition cursor-pointer disabled:opacity-50"
              >
                {isRestoring ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    กำลังกู้คืนข้อมูล...
                  </>
                ) : (
                  "ยืนยันกู้คืนข้อมูล"
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
