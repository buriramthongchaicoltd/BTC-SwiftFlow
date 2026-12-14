/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from "react";
import {
  Settings2,
  Container,
  Truck,
  UserCheck,
  Building,
  Store,
  Users,
  Plus,
  QrCode,
  Printer,
  Search,
  FileSpreadsheet,
  Wrench,
  Package,
} from "lucide-react";
import { Tank, Vehicle, Driver, Project, Merchant, User, Mechanic, SparePart, MasterDataType } from "../types";
import MerchantCsvImportModal from "./MerchantCsvImportModal";
import QrCodeModal, { printBatchQrCodes, QrItem } from "./QrCodeModal";

interface MasterDataTabProps {
  tanks: Tank[];
  vehicles: Vehicle[];
  drivers?: Driver[];
  projects: Project[];
  merchants: Merchant[];
  users: User[];
  mechanics?: Mechanic[];
  spareParts?: SparePart[];
  onAdd: (subTab: MasterDataType) => void;
  onEdit: (subTab: MasterDataType, index: number) => void;
  onDelete: (subTab: MasterDataType, index: number) => void;
  onToggleUserStatus?: (index: number) => void;
  onImportMerchants?: (merchants: Merchant[], mode: "append" | "replace") => void;
  showToast?: (title: string, desc: string, type: "success" | "error") => void;
  initialSubTab?: MasterDataType;
  visibleSubTabs?: MasterDataType[];
}

function formatNumber(num: number, decimals = 2) {
  if (num === null || num === undefined || isNaN(num)) return "0.00";
  return Number(num).toLocaleString("th-TH", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export default function MasterDataTab({
  tanks,
  vehicles,
  drivers = [],
  projects,
  merchants,
  users,
  mechanics = [],
  spareParts = [],
  onAdd,
  onEdit,
  onDelete,
  onToggleUserStatus,
  onImportMerchants,
  showToast,
  initialSubTab,
  visibleSubTabs,
}: MasterDataTabProps) {
  const [subTab, setSubTab] = useState<string>(initialSubTab || "tanks");
  const [showMerchantCsvModal, setShowMerchantCsvModal] = useState<boolean>(false);
  const [merchantSearchTerm, setMerchantSearchTerm] = useState<string>("");
  const [userSearchTerm, setUserSearchTerm] = useState<string>("");
  const [userStatusFilter, setUserStatusFilter] = useState<"all" | "active" | "inactive">("all");

  const [qrModalData, setQrModalData] = useState<{
    show: boolean;
    title: string;
    qrValue: string;
    subtitle?: string;
    batchItems?: QrItem[];
    categoryName?: string;
  }>({
    show: false,
    title: "",
    qrValue: "",
    subtitle: "",
    batchItems: [],
    categoryName: "",
  });

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  const getSubTabBatchQrItems = (): { items: QrItem[]; categoryName: string } => {
    let items: QrItem[] = [];
    let name = "";
    if (subTab === "tanks") {
      name = "คลังจัดเก็บน้ำมันทั้งหมด";
      items = tanks.map((t) => ({
        title: t["ชื่อคลัง/ถังเก็บ"],
        qrValue: t.IDถัง,
        subtitle: `ประเภท: ${t.ประเภทวัสดุ} | ความจุ: ${formatNumber(t.ความจุสูงสุด, 0)} ${t.หน่วยนับ || "ลิตร"}`,
      }));
    } else if (subTab === "vehicles") {
      name = "ทะเบียนรถและเครื่องจักรทั้งหมด";
      items = vehicles
        .filter((v) => v["ทะเบียน/รหัสเครื่องจักร"] && v["ทะเบียน/รหัสเครื่องจักร"].trim())
        .map((v) => ({
          title: v["ทะเบียน/รหัสเครื่องจักร"],
          qrValue: v["ทะเบียน/รหัสเครื่องจักร"],
          subtitle: `รหัสยานพาหนะ: ${v.IDรถ || "-"}`,
        }));
    } else if (subTab === "drivers") {
      name = "พนักงานขับรถทั้งหมด";
      items = (drivers || []).map((d, idx) => {
        const nameVal = d.ชื่อพนักงานขับรถ || (d as any).พนักงานขับรถ || `พนักงาน ${idx + 1}`;
        const codeVal = d.IDพนักงาน || nameVal;
        return {
          title: nameVal,
          qrValue: codeVal,
          subtitle: `รหัสพนักงาน: ${d.IDพนักงาน || "-"}`,
        };
      });
    } else if (subTab === "projects") {
      name = "โครงการก่อสร้างทั้งหมด";
      items = projects.map((p) => ({
        title: p["ชื่อโครงการ/ไซต์งาน"],
        qrValue: p["ชื่อโครงการ/ไซต์งาน"],
        subtitle: `โครงการ/ไซต์งาน`,
      }));
    } else if (subTab === "merchants") {
      name = "ร้านค้าผู้ขายทั้งหมด";
      items = merchants.map((m) => ({
        title: m["ชื่อร้านค้า/ผู้ให้บริการ"],
        qrValue: m.IDผู้ค้า || m["ชื่อร้านค้า/ผู้ให้บริการ"],
        subtitle: `รหัสผู้ค้า: ${m.IDผู้ค้า || "-"}`,
      }));
    } else if (subTab === "mechanics") {
      name = "ทะเบียนช่างซ่อมบำรุงทั้งหมด";
      items = mechanics.map((m) => ({
        title: m.name,
        qrValue: m.id,
        subtitle: `${m.specialty || "ช่างซ่อมบำรุง"} (${m.status})`,
      }));
    } else if (subTab === "spareparts") {
      name = "ทะเบียนอะไหล่กลางทั้งหมด";
      items = spareParts.map((sp) => ({
        title: sp.name,
        qrValue: sp.partCode || sp.id,
        subtitle: `รหัส: ${sp.partCode} | คลัง: ${sp.warehouse || "คลังกลาง"}`,
      }));
    }
    return { items, categoryName: name };
  };

  const handlePrintAllSubTabQr = () => {
    const { items, categoryName } = getSubTabBatchQrItems();
    if (items.length > 0) {
      printBatchQrCodes(items, categoryName);
    }
  };

  const getSubTabTitle = () => {
    switch (subTab) {
      case "tanks":
        return "ตาราง: คลังจัดเก็บและบัตรเติมน้ำมัน (Tanks Registry)";
      case "vehicles":
        return "ตาราง: ทะเบียนรถและเครื่องจักรโครงการ (Vehicles Registry)";
      case "drivers":
        return "ตาราง: พนักงานขับรถและผู้บันทึกการขับขี่ (Drivers Registry)";
      case "projects":
        return "ตาราง: รายชื่อโครงการและไซต์งานก่อสร้าง (Projects)";
      case "merchants":
        return "ตาราง: ทะเบียนผู้จัดส่งและร้านค้าคู่ค้า (Merchants)";
      case "mechanics":
        return "ตาราง: ทะเบียนช่างซ่อมบำรุงเครื่องจักรและยานพาหนะ (Mechanics Registry)";
      case "spareparts":
        return "ตาราง: ทะเบียนอะไหล่กลางและจุดสั่งซื้อขั้นต่ำ (Spare Parts Catalog)";
      case "users":
        return "ตาราง: บัญชีพนักงานและสิทธิ์ผู้ใช้งาน (Users Registry)";
      default:
        return "ตารางข้อมูลแกนกลาง";
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-base font-black text-slate-900 flex items-center">
            <Settings2 className="w-5 h-5 mr-2 text-indigo-600 animate-spin-slow" />
            <span>จัดการข้อมูลระบบหลัก (Master Data Management)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            ระบบกำหนดระเบียบและควบคุมตัวแปรสารบบข้อมูลแกนกลางของบริษัทในเครือทั้งหมด (คลังน้ำมัน, รถ, คนขับ, ไซต์งาน, ร้านค้า, บัญชีพนักงาน)
          </p>
        </div>

      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        {/* Sub Tabs Bar */}
        <div className="flex border-b border-slate-200 bg-slate-50 overflow-x-auto whitespace-nowrap scrollbar-none">
          {(!visibleSubTabs || visibleSubTabs.includes("tanks")) && <button
            onClick={() => setSubTab("tanks")}
            className={`px-5 py-3.5 text-xs font-bold border-r border-slate-100 flex items-center space-x-2.5 transition cursor-pointer ${
              subTab === "tanks" ? "text-indigo-600 bg-white border-b-2 border-b-indigo-600 font-black" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Container className="w-4 h-4" />
            <span>1. คลัง & ถังเก็บ (Tanks)</span>
          </button>}
          {(!visibleSubTabs || visibleSubTabs.includes("vehicles")) && <button
            onClick={() => setSubTab("vehicles")}
            className={`px-5 py-3.5 text-xs font-bold border-r border-slate-100 flex items-center space-x-2.5 transition cursor-pointer ${
              subTab === "vehicles" ? "text-indigo-600 bg-white border-b-2 border-b-indigo-600 font-black" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Truck className="w-4 h-4" />
            <span>2. เครื่องจักร (Vehicles)</span>
          </button>}
          {(!visibleSubTabs || visibleSubTabs.includes("drivers")) && <button
            onClick={() => setSubTab("drivers")}
            className={`px-5 py-3.5 text-xs font-bold border-r border-slate-100 flex items-center space-x-2.5 transition cursor-pointer ${
              subTab === "drivers" ? "text-indigo-600 bg-white border-b-2 border-b-indigo-600 font-black" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <UserCheck className="w-4 h-4" />
            <span>3. พนักงานขับรถ (Drivers)</span>
          </button>}
          {(!visibleSubTabs || visibleSubTabs.includes("projects")) && <button
            onClick={() => setSubTab("projects")}
            className={`px-5 py-3.5 text-xs font-bold border-r border-slate-100 flex items-center space-x-2.5 transition cursor-pointer ${
              subTab === "projects" ? "text-indigo-600 bg-white border-b-2 border-b-indigo-600 font-black" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Building className="w-4 h-4" />
            <span>4. ไซต์งาน (Projects)</span>
          </button>}
          {(!visibleSubTabs || visibleSubTabs.includes("merchants")) && <button
            onClick={() => setSubTab("merchants")}
            className={`px-5 py-3.5 text-xs font-bold border-r border-slate-100 flex items-center space-x-2.5 transition cursor-pointer ${
              subTab === "merchants" ? "text-indigo-600 bg-white border-b-2 border-b-indigo-600 font-black" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Store className="w-4 h-4" />
            <span>5. ร้านค้าคู่ค้า (Merchants)</span>
          </button>}
          {(!visibleSubTabs || visibleSubTabs.includes("mechanics")) && <button
            onClick={() => setSubTab("mechanics")}
            className={`px-5 py-3.5 text-xs font-bold border-r border-slate-100 flex items-center space-x-2.5 transition cursor-pointer ${
              subTab === "mechanics" ? "text-indigo-600 bg-white border-b-2 border-b-indigo-600 font-black" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Wrench className="w-4 h-4" />
            <span>6. ช่างซ่อมบำรุง (Mechanics)</span>
          </button>}
          {(!visibleSubTabs || visibleSubTabs.includes("spareparts")) && <button
            onClick={() => setSubTab("spareparts")}
            className={`px-5 py-3.5 text-xs font-bold border-r border-slate-100 flex items-center space-x-2.5 transition cursor-pointer ${
              subTab === "spareparts" ? "text-indigo-600 bg-white border-b-2 border-b-indigo-600 font-black" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Package className="w-4 h-4" />
            <span>7. คลังอะไหล่กลาง (Parts)</span>
          </button>}
          {(!visibleSubTabs || visibleSubTabs.includes("users")) && <button
            onClick={() => setSubTab("users")}
            className={`px-[18px] py-3.5 text-xs font-bold flex items-center space-x-2.5 transition cursor-pointer ${
              subTab === "users" ? "text-indigo-600 bg-white border-b-2 border-b-indigo-600 font-black" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Users className="w-4 h-4" />
            <span>8. พนักงานสิทธิ์ (Users)</span>
          </button>}
        </div>

        {/* Content of Sub Tab */}
        <div className="p-6 space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <h4 className="text-xs font-black text-slate-800 tracking-tight flex items-center">
              <span>{getSubTabTitle()}</span>
            </h4>
            <div className="flex flex-wrap items-center gap-2">
              {subTab === "merchants" && (
                <button
                  onClick={() => setShowMerchantCsvModal(true)}
                  className="bg-amber-600 hover:bg-amber-700 text-white font-extrabold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 transition cursor-pointer shadow-sm"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>นำเข้าข้อมูลร้านค้า (CSV)</span>
                </button>
              )}
              {subTab !== "users" && getSubTabBatchQrItems().items.length > 0 && (
                <button
                  onClick={handlePrintAllSubTabQr}
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-black px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 transition cursor-pointer shadow-xs"
                >
                  <Printer className="w-4 h-4 text-slate-950" />
                  <span>พิมพ์ QR Code ทั้งหมด ({getSubTabBatchQrItems().items.length} รายการ)</span>
                </button>
              )}
              <button
                onClick={() => onAdd(subTab as MasterDataType)}
                className="bg-slate-900 hover:bg-slate-800 text-white font-extrabold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 transition cursor-pointer shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>เพิ่มรายการใหม่</span>
              </button>
            </div>
          </div>

          {/* Table renderings for normal sub-tabs */}
          {subTab === "tanks" && (
            <div className="overflow-x-auto rounded-xl border-2 border-slate-200 shadow-xs">
              <table className="w-full text-left border-collapse text-xs font-sans">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-black text-[11px] uppercase tracking-wider border-b-2 border-slate-300">
                    <th className="py-2.5 px-3 text-center border-r border-slate-300 w-12 bg-slate-200/80">#</th>
                    <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">IDถัง</th>
                    <th className="py-2.5 px-3 border-r border-slate-300">ชื่อคลัง/ถังเก็บ</th>
                    <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">ประเภทวัสดุ</th>
                    <th className="py-2.5 px-3 text-right border-r border-slate-300 whitespace-nowrap">ความจุสูงสุด</th>
                    <th className="py-2.5 px-3 text-right border-r border-slate-300 whitespace-nowrap bg-indigo-50/80 text-indigo-950">คงเหลือปัจจุบัน</th>
                    <th className="py-2.5 px-3 text-right border-r border-slate-300 whitespace-nowrap">เกณฑ์เตือนวิกฤต</th>
                    <th className="py-2.5 px-3 text-right border-r border-slate-300 whitespace-nowrap">ราคาน้ำมันอ้างอิง</th>
                    <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">หน่วยนับ</th>
                    <th className="py-2.5 px-3 text-center">ตัวเลือกจัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium text-slate-700">
                  {tanks.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-8 text-center text-slate-400 font-bold bg-slate-50/30">
                        📭 ไม่พบข้อมูลคลังจัดเก็บน้ำมันในสารบบหลัก (กรุณาลงทะเบียนถังเก็บเพื่อเริ่มต้นใช้งาน)
                      </td>
                    </tr>
                  ) : (
                    tanks
                      .map((t, idx) => ({ ...t, origIdx: idx }))
                      .sort((a, b) => String(b.IDถัง || "").localeCompare(String(a.IDถัง || ""), undefined, { numeric: true, sensitivity: "base" }))
                      .map((t, idx) => (
                        <tr key={`mst-tank-${idx}-${t.origIdx}-${t.IDถัง || 'none'}`} className="hover:bg-sky-50/80 even:bg-slate-50/50 transition border-b border-slate-200">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-500 font-bold border-r border-slate-200 bg-slate-50/80">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-800 font-bold border-r border-slate-200 whitespace-nowrap">{t.IDถัง}</td>
                          <td className="py-2.5 px-3 text-slate-900 font-black border-r border-slate-200">{t["ชื่อคลัง/ถังเก็บ"]}</td>
                          <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">{t.ประเภทวัสดุ}</td>
                          <td className="py-2.5 px-3 text-right font-mono border-r border-slate-200 whitespace-nowrap">{formatNumber(t.ความจุสูงสุด, 0)}</td>
                          <td className={`py-2.5 px-3 text-right font-mono font-black border-r border-slate-200 whitespace-nowrap bg-indigo-50/30 ${Number(t.ปริมาณคงเหลือปัจจุบัน) < 0 ? "text-rose-600 bg-rose-50" : "text-indigo-700"}`}>{formatNumber(t.ปริมาณคงเหลือปัจจุบัน, 2)}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-rose-600 font-bold border-r border-slate-200 whitespace-nowrap">{formatNumber(t.เกณฑ์แจ้งเตือนต่ำวิกฤต, 0)}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-amber-700 font-bold border-r border-slate-200 whitespace-nowrap">฿{formatNumber(t.ราคาน้ำมันอ้างอิง, 2)}</td>
                          <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">{(t.หน่วยนับ && String(t.หน่วยนับ).trim() !== "") ? String(t.หน่วยนับ).trim() : "ลิตร"}</td>
                          <td className="py-2.5 px-3 text-center space-x-1.5 whitespace-nowrap">
                            <button
                              onClick={() => {
                                const { items, categoryName } = getSubTabBatchQrItems();
                                setQrModalData({
                                  show: true,
                                  title: t["ชื่อคลัง/ถังเก็บ"],
                                  qrValue: t.IDถัง,
                                  subtitle: `ประเภท: ${t.ประเภทวัสดุ} | ความจุ: ${t.ความจุสูงสุด} ลิตร`,
                                  batchItems: items,
                                  categoryName,
                                });
                              }}
                              className="text-indigo-600 hover:text-indigo-900 font-bold bg-indigo-50 px-2.5 py-1 rounded-lg transition cursor-pointer inline-flex items-center space-x-1 border border-indigo-200"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                              <span>QR Code</span>
                            </button>
                            <button onClick={() => onEdit("tanks", t.origIdx)} className="text-slate-600 hover:text-slate-900 font-bold bg-slate-100 px-2.5 py-1 rounded-lg transition cursor-pointer border border-slate-200">แก้ไข</button>
                            <button onClick={() => onDelete("tanks", t.origIdx)} className="text-rose-600 hover:text-rose-900 font-bold bg-rose-50 px-2.5 py-1 rounded-lg transition cursor-pointer border border-rose-200">ลบ</button>
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {subTab === "vehicles" && (
            <div className="overflow-x-auto rounded-xl border-2 border-slate-200 shadow-xs">
              <table className="w-full text-left border-collapse text-xs font-sans">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-black text-[11px] uppercase tracking-wider border-b-2 border-slate-300">
                    <th className="py-2.5 px-3 text-center border-r border-slate-300 w-12 bg-slate-200/80">#</th>
                    <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">IDรถ</th>
                    <th className="py-2.5 px-3 border-r border-slate-300">ทะเบียน / รหัสเครื่องจักร</th>
                    <th className="py-2.5 px-3 text-center">ตัวเลือกจัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium text-slate-700">
                  {vehicles.filter((v) => v["ทะเบียน/รหัสเครื่องจักร"] && v["ทะเบียน/รหัสเครื่องจักร"].trim()).length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400 font-bold bg-slate-50/30">
                        📭 ไม่พบข้อมูลเครื่องจักร/รถยนต์ในสารบบระบบหลัก
                      </td>
                    </tr>
                  ) : (
                    vehicles
                      .map((v, idx) => ({ ...v, origIdx: idx }))
                      .filter((v) => v["ทะเบียน/รหัสเครื่องจักร"] && v["ทะเบียน/รหัสเครื่องจักร"].trim())
                      .sort((a, b) => String(b.IDรถ || "").localeCompare(String(a.IDรถ || ""), undefined, { numeric: true, sensitivity: "base" }))
                      .map((v, idx) => (
                        <tr key={`mst-veh-${idx}-${v.origIdx}-${v.IDรถ || 'none'}`} className="hover:bg-sky-50/80 even:bg-slate-50/50 transition border-b border-slate-200">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-500 font-bold border-r border-slate-200 bg-slate-50/80">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-500 font-bold border-r border-slate-200 whitespace-nowrap">{v.IDรถ || "-"}</td>
                          <td className="py-2.5 px-3 text-slate-900 font-black border-r border-slate-200">
                            <span className="inline-block bg-slate-900 text-amber-400 font-mono text-xs font-black px-2.5 py-0.5 rounded border border-slate-700">
                              🚗 {v["ทะเบียน/รหัสเครื่องจักร"]}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center space-x-1.5 whitespace-nowrap">
                            <button
                              onClick={() => {
                                const { items, categoryName } = getSubTabBatchQrItems();
                                setQrModalData({
                                  show: true,
                                  title: v["ทะเบียน/รหัสเครื่องจักร"],
                                  qrValue: v["ทะเบียน/รหัสเครื่องจักร"],
                                  subtitle: `รหัสยานพาหนะ: ${v.IDรถ || "-"}`,
                                  batchItems: items,
                                  categoryName,
                                });
                              }}
                              className="text-amber-700 hover:text-amber-900 font-bold bg-amber-50 px-2.5 py-1 rounded-lg transition cursor-pointer inline-flex items-center space-x-1 border border-amber-200"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                              <span>QR Code</span>
                            </button>
                            <button onClick={() => onEdit("vehicles", v.origIdx)} className="text-slate-600 hover:text-slate-900 font-bold bg-slate-100 px-2.5 py-1 rounded-lg transition cursor-pointer border border-slate-200">แก้ไข</button>
                            <button onClick={() => onDelete("vehicles", v.origIdx)} className="text-rose-600 hover:text-rose-900 font-bold bg-rose-50 px-2.5 py-1 rounded-lg transition cursor-pointer border border-rose-200">ลบ</button>
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {subTab === "drivers" && (
            <div className="overflow-x-auto rounded-xl border-2 border-slate-200 shadow-xs">
              <table className="w-full text-left border-collapse text-xs font-sans">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-black text-[11px] uppercase tracking-wider border-b-2 border-slate-300">
                    <th className="py-2.5 px-3 text-center border-r border-slate-300 w-12 bg-slate-200/80">#</th>
                    <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">ID / รหัสพนักงาน</th>
                    <th className="py-2.5 px-3 border-r border-slate-300">ชื่อ-นามสกุล พนักงานขับรถ</th>
                    <th className="py-2.5 px-3 text-center">ตัวเลือกจัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium text-slate-700">
                  {drivers.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400 font-bold bg-slate-50/30">
                        📭 ไม่พบรายชื่อพนักงานขับรถในสารบบหลัก
                      </td>
                    </tr>
                  ) : (
                    drivers.map((d, idx) => {
                      const nameVal = d.ชื่อพนักงานขับรถ || (d as any).พนักงานขับรถ || `พนักงาน ${idx + 1}`;
                      const codeVal = d.IDพนักงาน || nameVal;
                      return (
                        <tr key={`mst-drv-${idx}-${d.IDพนักงาน || 'none'}`} className="hover:bg-sky-50/80 even:bg-slate-50/50 transition border-b border-slate-200">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-500 font-bold border-r border-slate-200 bg-slate-50/80">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-500 font-bold border-r border-slate-200 whitespace-nowrap">{d.IDพนักงาน || `DRV-${String(idx + 1).padStart(3, "0")}`}</td>
                          <td className="py-2.5 px-3 text-slate-900 font-black border-r border-slate-200">{nameVal}</td>
                          <td className="py-2.5 px-3 text-center space-x-1.5 whitespace-nowrap">
                            <button
                              onClick={() => {
                                const { items, categoryName } = getSubTabBatchQrItems();
                                setQrModalData({
                                  show: true,
                                  title: nameVal,
                                  qrValue: codeVal,
                                  subtitle: `พนักงานขับรถ | ID: ${d.IDพนักงาน || "-"}`,
                                  batchItems: items,
                                  categoryName,
                                });
                              }}
                              className="text-emerald-700 hover:text-emerald-900 font-bold bg-emerald-50 px-2.5 py-1 rounded-lg transition cursor-pointer inline-flex items-center space-x-1 border border-emerald-200"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                              <span>QR Code</span>
                            </button>
                            <button onClick={() => onEdit("drivers", idx)} className="text-indigo-600 hover:text-indigo-900 font-bold bg-indigo-50 px-2.5 py-1 rounded-lg transition cursor-pointer border border-indigo-200">แก้ไข</button>
                            <button onClick={() => onDelete("drivers", idx)} className="text-rose-600 hover:text-rose-900 font-bold bg-rose-50 px-2.5 py-1 rounded-lg transition cursor-pointer border border-rose-200">ลบ</button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {subTab === "projects" && (
            <div className="overflow-x-auto rounded-xl border-2 border-slate-200 shadow-xs">
              <table className="w-full text-left border-collapse text-xs font-sans">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-black text-[11px] uppercase tracking-wider border-b-2 border-slate-300">
                    <th className="py-2.5 px-3 text-center border-r border-slate-300 w-12 bg-slate-200/80">#</th>
                    <th className="py-2.5 px-3 border-r border-slate-300">ชื่อโครงการ / ไซต์งานก่อสร้าง</th>
                    <th className="py-2.5 px-3 text-center border-r border-slate-300 whitespace-nowrap">สถานะโครงการ</th>
                    <th className="py-2.5 px-3 text-center">ตัวเลือกจัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium text-slate-700">
                  {projects.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400 font-bold bg-slate-50/30">
                        📭 ไม่พบรายชื่อโครงการก่อสร้างในสารบบหลัก
                      </td>
                    </tr>
                  ) : (
                    projects
                      .map((p, idx) => ({ ...p, origIdx: idx }))
                      .sort((a, b) => b.origIdx - a.origIdx)
                      .map((p, idx) => {
                        const isClosed = p.สถานะ === "ปิดโครงการแล้ว" || p.สถานะ === "ปิดโครงการ";
                        return (
                          <tr key={`mst-proj-${idx}-${p.origIdx}-${p["ชื่อโครงการ/ไซต์งาน"] || 'none'}`} className="hover:bg-sky-50/80 even:bg-slate-50/50 transition border-b border-slate-200">
                            <td className="py-2.5 px-3 text-center font-mono text-slate-500 font-bold border-r border-slate-200 bg-slate-50/80">{idx + 1}</td>
                            <td className="py-2.5 px-3 text-slate-900 font-black border-r border-slate-200">{p["ชื่อโครงการ/ไซต์งาน"]}</td>
                            <td className="py-2.5 px-3 text-center border-r border-slate-200 whitespace-nowrap">
                              {isClosed ? (
                                <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-600 px-2.5 py-0.5 rounded-full text-[11px] font-bold border border-slate-200">
                                  🔴 ปิดโครงการแล้ว
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 px-2.5 py-0.5 rounded-full text-[11px] font-bold border border-emerald-200">
                                  🟢 กำลังดำเนินการ
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center space-x-1.5 whitespace-nowrap">
                              <button
                                onClick={() => {
                                  const { items, categoryName } = getSubTabBatchQrItems();
                                  setQrModalData({
                                    show: true,
                                    title: p["ชื่อโครงการ/ไซต์งาน"],
                                    qrValue: p["ชื่อโครงการ/ไซต์งาน"],
                                    subtitle: `โครงการ/ไซต์งานปลายทาง`,
                                    batchItems: items,
                                    categoryName,
                                  });
                                }}
                                className="text-indigo-600 hover:text-indigo-900 font-bold bg-indigo-50 px-2.5 py-1 rounded-lg transition cursor-pointer inline-flex items-center space-x-1 border border-indigo-200"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                <span>QR Code</span>
                              </button>
                              <button onClick={() => onEdit("projects", p.origIdx)} className="text-indigo-600 hover:text-indigo-900 font-bold bg-indigo-50 px-2.5 py-1 rounded-lg transition cursor-pointer border border-indigo-200">แก้ไข</button>
                              <button onClick={() => onDelete("projects", p.origIdx)} className="text-rose-600 hover:text-rose-900 font-bold bg-rose-50 px-2.5 py-1 rounded-lg transition cursor-pointer border border-rose-200">ลบ</button>
                            </td>
                          </tr>
                        );
                      })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {subTab === "merchants" && (
            <div className="space-y-3">
              {/* Search and summary toolbar */}
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div className="flex items-center space-x-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="ค้นหาร้านค้า, รหัส, ธนาคาร, สาขา, เลขบัญชี..."
                      value={merchantSearchTerm}
                      onChange={(e) => setMerchantSearchTerm(e.target.value)}
                      className="pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 w-64 sm:w-80 text-slate-800"
                    />
                  </div>
                  {merchantSearchTerm && (
                    <button
                      onClick={() => setMerchantSearchTerm("")}
                      className="text-slate-400 hover:text-slate-600 text-xs font-bold px-2 py-1"
                    >
                      ล้างค้นหา
                    </button>
                  )}
                </div>

                <div className="flex items-center space-x-3 text-xs">
                  <span className="font-bold text-slate-600">
                    ร้านค้าทั้งหมด: <strong className="text-amber-800 font-mono text-sm">{merchants.length}</strong> รายการ
                  </span>
                  <button
                    onClick={() => setShowMerchantCsvModal(true)}
                    className="bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 font-bold px-2.5 py-1 rounded-lg text-xs flex items-center space-x-1 transition cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-amber-700" />
                    <span>นำเข้า CSV</span>
                  </button>
                </div>
              </div>

              {/* Enriched Merchants Table */}
              <div className="overflow-x-auto rounded-xl border-2 border-slate-200 shadow-xs">
                <table className="w-full text-left border-collapse text-xs font-sans">
                  <thead>
                    <tr className="bg-slate-100 text-slate-800 font-black text-[11px] uppercase tracking-wider border-b-2 border-slate-300">
                      <th className="py-2.5 px-3 text-center border-r border-slate-300 w-12 bg-slate-200/80">#</th>
                      <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">IDผู้ค้า</th>
                      <th className="py-2.5 px-3 border-r border-slate-300">ชื่อร้านค้า / ผู้จัดจำหน่ายคู่สัญญา</th>
                      <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">ธนาคาร & สาขา</th>
                      <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">เลขบัญชี / ประเภท</th>
                      <th className="py-2.5 px-3 border-r border-slate-300">หมายเหตุ / ข้อมูลติดต่อ</th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap">ตัวเลือกจัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-medium text-slate-700">
                    {merchants.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-400 font-bold bg-slate-50/30">
                          <div className="flex flex-col items-center justify-center space-y-2">
                            <Store className="w-8 h-8 text-slate-300" />
                            <span>📭 ไม่พบรายชื่อร้านค้าผู้ขายวัสดุในระบบหลัก</span>
                            <button
                              onClick={() => setShowMerchantCsvModal(true)}
                              className="mt-2 bg-amber-600 hover:bg-amber-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1.5 transition"
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5" />
                              <span>นำเข้าข้อมูลร้านค้า (CSV) ตอนนี้</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      merchants
                        .map((m, idx) => ({ ...m, origIdx: idx }))
                        .filter((m) => {
                          if (!merchantSearchTerm.trim()) return true;
                          const q = merchantSearchTerm.toLowerCase();
                          return (
                            (m.IDผู้ค้า && m.IDผู้ค้า.toLowerCase().includes(q)) ||
                            m["ชื่อร้านค้า/ผู้ให้บริการ"].toLowerCase().includes(q) ||
                            (m.ชื่อบัญชี && m.ชื่อบัญชี.toLowerCase().includes(q)) ||
                            (m.ชื่อบริษัท_ร้านค้า && m.ชื่อบริษัท_ร้านค้า.toLowerCase().includes(q)) ||
                            (m.ธนาคาร && m.ธนาคาร.toLowerCase().includes(q)) ||
                            (m.สาขา && m.สาขา.toLowerCase().includes(q)) ||
                            (m.เลขบัญชี && m.เลขบัญชี.toLowerCase().includes(q)) ||
                            (m.หมายเหตุ && m.หมายเหตุ.toLowerCase().includes(q))
                          );
                        })
                        .sort((a, b) => String(b.IDผู้ค้า || "").localeCompare(String(a.IDผู้ค้า || ""), undefined, { numeric: true, sensitivity: "base" }))
                        .map((m, idx) => (
                          <tr key={`mst-mch-${idx}-${m.origIdx}-${m.IDผู้ค้า || 'none'}`} className="hover:bg-amber-50/60 even:bg-slate-50/50 transition border-b border-slate-200">
                            <td className="py-2.5 px-3 text-center font-mono text-slate-500 font-bold border-r border-slate-200 bg-slate-50/80">{idx + 1}</td>
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                              <span className="bg-amber-100/70 text-amber-900 px-1.5 py-0.5 rounded border border-amber-200 font-mono">
                                {m.IDผู้ค้า}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-slate-900 font-black border-r border-slate-200">
                              <div>{m["ชื่อร้านค้า/ผู้ให้บริการ"]}</div>
                              {m.ชื่อบริษัท_ร้านค้า && m.ชื่อบริษัท_ร้านค้า !== m["ชื่อร้านค้า/ผู้ให้บริการ"] && (
                                <div className="text-[10px] text-slate-500 font-normal">
                                  บริษัท: {m.ชื่อบริษัท_ร้านค้า}
                                </div>
                              )}
                              {m.ชื่อบัญชี && m.ชื่อบัญชี !== m["ชื่อร้านค้า/ผู้ให้บริการ"] && (
                                <div className="text-[10px] text-slate-500 font-normal">
                                  ชื่อบัญชี: {m.ชื่อบัญชี}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">
                              {m.ธนาคาร ? (
                                <div>
                                  <span className="font-bold text-indigo-700">{m.ธนาคาร}</span>
                                  {m.สาขา && <span className="text-slate-500 text-[11px]"> ({m.สาขา})</span>}
                                </div>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap font-mono">
                              {m.เลขบัญชี ? (
                                <div>
                                  <span className="font-bold text-slate-900">{m.เลขบัญชี}</span>
                                  {m.ประเภทบัญชี && (
                                    <span className="text-[10px] text-slate-500 ml-1">({m.ประเภทบัญชี})</span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 border-r border-slate-200 text-slate-600 text-[11px]">
                              {m.หมายเหตุ || m.ข้อมูลติดต่อ ? (
                                <span>{[m.หมายเหตุ, m.ข้อมูลติดต่อ].filter(Boolean).join(" | ")}</span>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center space-x-1.5 whitespace-nowrap">
                              <button
                                onClick={() => {
                                  const { items, categoryName } = getSubTabBatchQrItems();
                                  setQrModalData({
                                    show: true,
                                    title: m["ชื่อร้านค้า/ผู้ให้บริการ"],
                                    qrValue: m.IDผู้ค้า || m["ชื่อร้านค้า/ผู้ให้บริการ"],
                                    subtitle: `ร้านค้าคู่สัญญา | ID: ${m.IDผู้ค้า || "-"}`,
                                    batchItems: items,
                                    categoryName,
                                  });
                                }}
                                className="text-amber-700 hover:text-amber-900 font-bold bg-amber-50 px-2.5 py-1 rounded-lg transition cursor-pointer inline-flex items-center space-x-1 border border-amber-200"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                <span>QR Code</span>
                              </button>
                              <button onClick={() => onEdit("merchants", m.origIdx)} className="text-indigo-600 hover:text-indigo-900 font-bold bg-indigo-50 px-2.5 py-1 rounded-lg transition cursor-pointer border border-indigo-200">แก้ไข</button>
                              <button onClick={() => onDelete("merchants", m.origIdx)} className="text-rose-600 hover:text-rose-900 font-bold bg-rose-50 px-2.5 py-1 rounded-lg transition cursor-pointer border border-rose-200">ลบ</button>
                            </td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {subTab === "mechanics" && (
            <div className="overflow-x-auto rounded-xl border-2 border-slate-200 shadow-xs">
              <table className="w-full text-left border-collapse text-xs font-sans">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-black text-[11px] uppercase tracking-wider border-b-2 border-slate-300">
                    <th className="py-2.5 px-3 text-center border-r border-slate-300 w-12 bg-slate-200/80">#</th>
                    <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">รหัสช่าง</th>
                    <th className="py-2.5 px-3 border-r border-slate-300">ชื่อ-สกุล / ทีมช่าง</th>
                    <th className="py-2.5 px-3 border-r border-slate-300">ความเชี่ยวชาญเฉพาะทาง</th>
                    <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">เบอร์ติดต่อ</th>
                    <th className="py-2.5 px-3 border-r border-slate-300 text-center whitespace-nowrap">สถานะพร้อมงาน</th>
                    <th className="py-2.5 px-3 text-center">ตัวเลือกจัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium text-slate-700">
                  {mechanics.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400 font-bold bg-slate-50/30">
                        ไม่พบข้อมูลช่างซ่อมบำรุงในทะเบียนกลาง (กดเพิ่มรายการใหม่เพื่อสร้างทีมช่าง)
                      </td>
                    </tr>
                  ) : (
                    mechanics.map((m, idx) => (
                      <tr key={`mst-mech-${m.id}-${idx}`} className="hover:bg-sky-50/80 even:bg-slate-50/50 transition border-b border-slate-200">
                        <td className="py-2.5 px-3 text-center font-mono text-slate-500 font-bold border-r border-slate-200 bg-slate-50/80">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-800 border-r border-slate-200 whitespace-nowrap">{m.id}</td>
                        <td className="py-2.5 px-3 font-black text-slate-900 border-r border-slate-200">{m.name}</td>
                        <td className="py-2.5 px-3 border-r border-slate-200 text-slate-600">{m.specialty || "-"}</td>
                        <td className="py-2.5 px-3 font-mono border-r border-slate-200 whitespace-nowrap">{m.phone || "-"}</td>
                        <td className="py-2.5 px-3 border-r border-slate-200 text-center whitespace-nowrap">
                          <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                            m.status === "พร้อมปฏิบัติงาน"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : m.status === "กำลังปฏิบัติงาน"
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : "bg-slate-100 text-slate-600 border-slate-200"
                          }`}>
                            {m.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center space-x-1.5 whitespace-nowrap">
                          <button onClick={() => onEdit("mechanics", idx)} className="text-slate-600 hover:text-slate-900 font-bold bg-slate-100 px-2.5 py-1 rounded-lg transition cursor-pointer border border-slate-200">แก้ไข</button>
                          <button onClick={() => onDelete("mechanics", idx)} className="text-rose-600 hover:text-rose-900 font-bold bg-rose-50 px-2.5 py-1 rounded-lg transition cursor-pointer border border-rose-200">ลบ</button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {subTab === "spareparts" && (
            <div className="overflow-x-auto rounded-xl border-2 border-slate-200 shadow-xs">
              <table className="w-full text-left border-collapse text-xs font-sans">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-black text-[11px] uppercase tracking-wider border-b-2 border-slate-300">
                    <th className="py-2.5 px-3 text-center border-r border-slate-300 w-12 bg-slate-200/80">#</th>
                    <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">รหัสอะไหล่</th>
                    <th className="py-2.5 px-3 border-r border-slate-300">ชื่อรายการอะไหล่</th>
                    <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">หมวดหมู่</th>
                    <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">คลัง/จุดเก็บ</th>
                    <th className="py-2.5 px-3 text-right border-r border-slate-300 whitespace-nowrap">คงเหลือ</th>
                    <th className="py-2.5 px-3 text-right border-r border-slate-300 whitespace-nowrap">ขั้นต่ำ</th>
                    <th className="py-2.5 px-3 text-right border-r border-slate-300 whitespace-nowrap">ราคากลาง</th>
                    <th className="py-2.5 px-3 text-center">ตัวเลือกจัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium text-slate-700">
                  {spareParts.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400 font-bold bg-slate-50/30">
                        ไม่พบข้อมูลทะเบียนอะไหล่กลาง (กดเพิ่มรายการใหม่เพื่อสร้างรหัสอะไหล่มาตรฐาน)
                      </td>
                    </tr>
                  ) : (
                    spareParts.map((sp, idx) => {
                      const isLow = Number(sp.currentStock || 0) <= Number(sp.minStock || 0);
                      return (
                        <tr key={`mst-part-${sp.id}-${idx}`} className="hover:bg-sky-50/80 even:bg-slate-50/50 transition border-b border-slate-200">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-500 font-bold border-r border-slate-200 bg-slate-50/80">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-800 border-r border-slate-200 whitespace-nowrap">{sp.partCode}</td>
                          <td className="py-2.5 px-3 border-r border-slate-200">
                            <div className="font-black text-slate-900">{sp.name}</div>
                            {sp.compatibleVehicles && (
                              <div className="text-[10px] text-slate-500">ใช้กับ: {sp.compatibleVehicles}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">{sp.category}</td>
                          <td className="py-2.5 px-3 border-r border-slate-200 text-slate-600">
                            <div>{sp.warehouse || "คลังกลาง (HQ)"}</div>
                            {sp.locationBin && <div className="text-[10px] text-slate-400">{sp.locationBin}</div>}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-mono font-black border-r border-slate-200 whitespace-nowrap ${isLow ? "text-rose-600 bg-rose-50/60" : "text-indigo-700"}`}>
                            {formatNumber(sp.currentStock || 0, 0)} {sp.unit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-600 border-r border-slate-200 whitespace-nowrap">
                            {formatNumber(sp.minStock || 0, 0)} {sp.unit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-amber-700 font-bold border-r border-slate-200 whitespace-nowrap">
                            ฿{formatNumber(sp.standardPrice || sp.costPrice || 0, 2)}
                          </td>
                          <td className="py-2.5 px-3 text-center space-x-1.5 whitespace-nowrap">
                            <button
                              onClick={() => {
                                const { items, categoryName } = getSubTabBatchQrItems();
                                setQrModalData({
                                  show: true,
                                  title: sp.name,
                                  qrValue: sp.partCode || sp.id,
                                  subtitle: `รหัส: ${sp.partCode} | จุดเก็บ: ${sp.locationBin || sp.warehouse || "-"}`,
                                  batchItems: items,
                                  categoryName,
                                });
                              }}
                              className="text-indigo-600 hover:text-indigo-900 font-bold bg-indigo-50 px-2.5 py-1 rounded-lg transition cursor-pointer inline-flex items-center space-x-1 border border-indigo-200"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                              <span>QR</span>
                            </button>
                            <button onClick={() => onEdit("spareparts", idx)} className="text-slate-600 hover:text-slate-900 font-bold bg-slate-100 px-2.5 py-1 rounded-lg transition cursor-pointer border border-slate-200">แก้ไข</button>
                            <button onClick={() => onDelete("spareparts", idx)} className="text-rose-600 hover:text-rose-900 font-bold bg-rose-50 px-2.5 py-1 rounded-lg transition cursor-pointer border border-rose-200">ลบ</button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {subTab === "users" && (
            <div className="space-y-4">
              {/* User Management Summary & Quick Filters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
                  <div className="text-[11px] font-bold text-slate-500">ผู้ใช้ทั้งหมด</div>
                  <div className="text-xl font-black text-slate-800 mt-0.5">{users.length} <span className="text-xs font-normal text-slate-400">บัญชี</span></div>
                </div>
                <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3 shadow-xs">
                  <div className="text-[11px] font-bold text-emerald-700">เปิดใช้งานปกติ (Active)</div>
                  <div className="text-xl font-black text-emerald-700 mt-0.5">
                    {users.filter((u) => u.status !== "inactive").length} <span className="text-xs font-normal text-emerald-600">บัญชี</span>
                  </div>
                </div>
                <div className="bg-rose-50/60 border border-rose-200 rounded-xl p-3 shadow-xs">
                  <div className="text-[11px] font-bold text-rose-700">ระงับการใช้งาน (Inactive)</div>
                  <div className="text-xl font-black text-rose-700 mt-0.5">
                    {users.filter((u) => u.status === "inactive").length} <span className="text-xs font-normal text-rose-600">บัญชี</span>
                  </div>
                </div>
                <div className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-3 shadow-xs">
                  <div className="text-[11px] font-bold text-indigo-700">ผู้ดูแลระบบ (Admin)</div>
                  <div className="text-xl font-black text-indigo-700 mt-0.5">
                    {users.filter((u) => u.Role === "ผู้ดูแลระบบสูงสุด").length} <span className="text-xs font-normal text-indigo-600">ท่าน</span>
                  </div>
                </div>
              </div>

              {/* Search and Status Filter Controls */}
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="ค้นหาชื่อผู้ใช้, ชื่อพนักงาน, บทบาท, อีเมล หรือเบอร์โทร..."
                    value={userSearchTerm}
                    onChange={(e) => setUserSearchTerm(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  />
                  {userSearchTerm && (
                    <button
                      onClick={() => setUserSearchTerm("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-500 whitespace-nowrap">สถานะ:</span>
                  <select
                    value={userStatusFilter}
                    onChange={(e) => setUserStatusFilter(e.target.value as any)}
                    className="text-xs border border-slate-300 rounded-lg px-3 py-2 bg-white font-bold text-slate-750 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="all">ทั้งหมด ({users.length})</option>
                    <option value="active">🟢 เฉพาะที่ใช้งานอยู่ ({users.filter(u => u.status !== 'inactive').length})</option>
                    <option value="inactive">🔴 เฉพาะที่ระงับใช้งาน ({users.filter(u => u.status === 'inactive').length})</option>
                  </select>
                </div>
              </div>

              {/* Users Table */}
              <div className="overflow-x-auto rounded-xl border-2 border-slate-200 shadow-xs bg-white">
                <table className="w-full text-left border-collapse text-xs font-sans">
                  <thead>
                    <tr className="bg-slate-100 text-slate-800 font-black text-[11px] uppercase tracking-wider border-b-2 border-slate-300">
                      <th className="py-2.5 px-3 text-center border-r border-slate-300 w-12 bg-slate-200/80">#</th>
                      <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">ชื่อผู้ใช้ (Username)</th>
                      <th className="py-2.5 px-3 border-r border-slate-300">พนักงานผู้ปฏิบัติการ</th>
                      <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">ข้อมูลติดต่อ</th>
                      <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">สิทธิ์การเข้าถึงระบบ</th>
                      <th className="py-2.5 px-3 border-r border-slate-300 text-center whitespace-nowrap">สถานะบัญชี</th>
                      <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">เข้าสู่ระบบล่าสุด</th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap">ตัวเลือกจัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-medium text-slate-700">
                    {users
                      .map((u, idx) => ({ ...u, origIdx: idx }))
                      .filter((u) => {
                        // Status filter
                        if (userStatusFilter === "active" && u.status === "inactive") return false;
                        if (userStatusFilter === "inactive" && u.status !== "inactive") return false;
                        // Search filter
                        if (userSearchTerm.trim()) {
                          const q = userSearchTerm.trim().toLowerCase();
                          const matchUser = (u.Username || "").toLowerCase().includes(q);
                          const matchName = (u.Name || "").toLowerCase().includes(q);
                          const matchRole = (u.Role || "").toLowerCase().includes(q);
                          const matchEmail = (u.email || "").toLowerCase().includes(q);
                          const matchPhone = (u.phone || "").toLowerCase().includes(q);
                          return matchUser || matchName || matchRole || matchEmail || matchPhone;
                        }
                        return true;
                      })
                      .sort((a, b) => b.origIdx - a.origIdx)
                      .map((u, idx) => {
                        const isPrimaryAdmin = String(u.Username || "").toLowerCase() === "admin";
                        const isInactive = u.status === "inactive";
                        return (
                          <tr
                            key={`mst-usr-${idx}-${u.origIdx}-${u.Username || 'none'}`}
                            className={`hover:bg-sky-50/80 transition border-b border-slate-200 ${isInactive ? "bg-rose-50/30 text-slate-500" : "even:bg-slate-50/50"}`}
                          >
                            <td className="py-2.5 px-3 text-center font-mono text-slate-500 font-bold border-r border-slate-200 bg-slate-50/80">{idx + 1}</td>
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-800 border-r border-slate-200 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span>{u.Username}</span>
                                {isPrimaryAdmin && (
                                  <span className="text-[9px] font-black bg-amber-100 text-amber-800 border border-amber-300 rounded px-1.5 py-0.2">
                                    หลัก
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-slate-900 font-black border-r border-slate-200">
                              <div className="flex flex-col">
                                <span>{u.Name}</span>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 border-r border-slate-200 text-slate-600 whitespace-nowrap">
                              <div className="text-[11px] leading-tight">
                                {u.phone && <div>📞 {u.phone}</div>}
                                {u.email && <div>✉️ {u.email}</div>}
                                {!u.phone && !u.email && <span className="text-slate-400 italic">-</span>}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold ${
                                  u.Role === "ผู้ดูแลระบบสูงสุด"
                                    ? "bg-rose-50 text-rose-700 border border-rose-200"
                                    : u.Role === "ผู้ตรวจสอบ"
                                    ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                    : "bg-slate-100 text-slate-700 border border-slate-200"
                                }`}
                              >
                                {u.Role}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 border-r border-slate-200 text-center whitespace-nowrap">
                              {isInactive ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300">
                                  <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
                                  ระงับใช้งาน
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                                  เปิดใช้งานปกติ
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 border-r border-slate-200 text-slate-500 whitespace-nowrap text-[11px]">
                              {u.lastLogin ? u.lastLogin : <span className="text-slate-400 italic">ยังไม่เคยเข้าระบบ</span>}
                            </td>
                            <td className="py-2.5 px-3 text-center space-x-1.5 whitespace-nowrap">
                                {!isPrimaryAdmin && onToggleUserStatus && (
                                  <button
                                    type="button"
                                    onClick={() => onToggleUserStatus(u.origIdx)}
                                    className={`text-[11px] font-bold px-2.5 py-1 rounded-lg transition cursor-pointer border ${
                                      isInactive
                                        ? "text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border-emerald-300"
                                        : "text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 border-amber-300"
                                    }`}
                                    title={isInactive ? "เปิดการใช้งานบัญชี" : "ระงับการใช้งานบัญชีชั่วคราว"}
                                  >
                                    {isInactive ? "ปลดระงับ" : "ระงับใช้งาน"}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onEdit("users", u.origIdx)}
                                  className="text-indigo-600 hover:text-indigo-900 font-bold bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-lg transition cursor-pointer border border-indigo-200"
                                >
                                  แก้ไข
                                </button>
                                {!isPrimaryAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => onDelete("users", u.origIdx)}
                                    className="text-rose-600 hover:text-rose-900 font-bold bg-rose-50 hover:bg-rose-100 px-2.5 py-1 rounded-lg transition cursor-pointer border border-rose-200"
                                  >
                                    ลบ
                                  </button>
                                )}
                              </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        </div>
      </div>

      {/* Merchant CSV Import Modal */}
      {showMerchantCsvModal && (
        <MerchantCsvImportModal
          show={showMerchantCsvModal}
          onClose={() => setShowMerchantCsvModal(false)}
          onImportComplete={(importedMerchants, mode) => {
            if (onImportMerchants) {
              onImportMerchants(importedMerchants, mode);
            }
          }}
          showToast={showToast || ((title, desc, type) => alert(`${title}: ${desc}`))}
          existingMerchants={merchants}
        />
      )}

      {/* QR Code Viewer Modal */}
      <QrCodeModal
        show={qrModalData.show}
        onClose={() => setQrModalData((prev) => ({ ...prev, show: false }))}
        title={qrModalData.title}
        qrValue={qrModalData.qrValue}
        subtitle={qrModalData.subtitle}
        batchItems={qrModalData.batchItems}
        categoryName={qrModalData.categoryName}
      />

    </div>
  );
}
