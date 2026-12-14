import React, { useState, useMemo } from "react";
import {
  ShieldCheck,
  Search,
  Filter,
  Download,
  Calendar,
  User as UserIcon,
  Activity,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Clock,
  RotateCcw,
} from "lucide-react";
import { AuditLogItem, AuditActionType, AuditCategoryType } from "../types";

interface AuditLogViewProps {
  logs: AuditLogItem[];
  currentUser?: string;
  onClearOldLogs?: () => void;
}

export default function AuditLogView({ logs = [], currentUser }: AuditLogViewProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedAction, setSelectedAction] = useState<string>("all");
  const [timeRange, setTimeRange] = useState<"all" | "today" | "7days" | "30days">("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Time filter logic
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const sevenDaysAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const thirtyDaysAgo = now.getTime() - 30 * 24 * 60 * 60 * 1000;

  // Filtered logs
  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      // Category filter
      if (selectedCategory !== "all" && log.category !== selectedCategory) {
        return false;
      }

      // Action filter
      if (selectedAction !== "all" && log.action !== selectedAction) {
        return false;
      }

      // Time range filter
      if (timeRange !== "all") {
        const logTime = new Date(log.timestamp.replace(" ", "T")).getTime();
        if (!isNaN(logTime)) {
          if (timeRange === "today" && logTime < startOfToday) return false;
          if (timeRange === "7days" && logTime < sevenDaysAgo) return false;
          if (timeRange === "30days" && logTime < thirtyDaysAgo) return false;
        }
      }

      // Text search
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const matchUser = (log.user || "").toLowerCase().includes(q);
        const matchRole = (log.role || "").toLowerCase().includes(q);
        const matchTarget = (log.target || "").toLowerCase().includes(q);
        const matchDetails = (log.details || "").toLowerCase().includes(q);
        const matchAction = (log.action || "").toLowerCase().includes(q);
        const matchCategory = (log.category || "").toLowerCase().includes(q);
        return matchUser || matchRole || matchTarget || matchDetails || matchAction || matchCategory;
      }

      return true;
    });
  }, [logs, selectedCategory, selectedAction, timeRange, searchTerm, startOfToday, sevenDaysAgo, thirtyDaysAgo]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const paginatedLogs = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredLogs.slice(start, start + pageSize);
  }, [filteredLogs, currentPage, pageSize]);

  // Statistics calculation
  const stats = useMemo(() => {
    const total = logs.length;
    const logins = logs.filter((l) => l.action === "LOGIN").length;
    const updates = logs.filter((l) => l.action === "UPDATE" || l.action === "CREATE").length;
    const security = logs.filter(
      (l) => l.action === "STATUS_CHANGE" || l.action === "DELETE" || l.category === "AUTH" || l.category === "USER"
    ).length;
    return { total, logins, updates, security };
  }, [logs]);

  // Export to CSV
  const handleExportCsv = () => {
    if (filteredLogs.length === 0) return;

    const headers = ["รหัส Log", "วันที่เวลา", "ผู้ดำเนินการ", "สิทธิ์", "การกระทำ (Action)", "หมวดหมู่ (Category)", "ข้อมูลเป้าหมาย", "รายละเอียด"];
    const rows = filteredLogs.map((l) => [
      `"${l.id || ""}"`,
      `"${l.timestamp || ""}"`,
      `"${l.user || ""}"`,
      `"${l.role || ""}"`,
      `"${l.action || ""}"`,
      `"${l.category || ""}"`,
      `"${(l.target || "").replace(/"/g, '""')}"`,
      `"${(l.details || "").replace(/"/g, '""')}"`,
    ]);

    const csvContent = "\uFEFF" + [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const dateStr = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.setAttribute("download", `sdms_audit_log_${dateStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getActionBadge = (action: AuditActionType) => {
    switch (action) {
      case "LOGIN":
        return <span className="bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold px-2 py-0.5 rounded text-[10px]">เข้าสู่ระบบ</span>;
      case "LOGOUT":
        return <span className="bg-slate-100 text-slate-700 border border-slate-300 font-bold px-2 py-0.5 rounded text-[10px]">ออกจากระบบ</span>;
      case "CREATE":
        return <span className="bg-sky-100 text-sky-800 border border-sky-300 font-bold px-2 py-0.5 rounded text-[10px]">เพิ่มข้อมูลใหม่</span>;
      case "UPDATE":
        return <span className="bg-amber-100 text-amber-800 border border-amber-300 font-bold px-2 py-0.5 rounded text-[10px]">แก้ไขข้อมูล</span>;
      case "DELETE":
        return <span className="bg-rose-100 text-rose-800 border border-rose-300 font-bold px-2 py-0.5 rounded text-[10px]">ลบข้อมูล</span>;
      case "STATUS_CHANGE":
        return <span className="bg-purple-100 text-purple-800 border border-purple-300 font-bold px-2 py-0.5 rounded text-[10px]">เปลี่ยนสถานะ</span>;
      case "APPROVE":
        return <span className="bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold px-2 py-0.5 rounded text-[10px]">อนุมัติรายการ</span>;
      case "REJECT":
        return <span className="bg-rose-100 text-rose-800 border border-rose-300 font-bold px-2 py-0.5 rounded text-[10px]">ปฏิเสธรายการ</span>;
      case "BACKUP":
        return <span className="bg-indigo-100 text-indigo-800 border border-indigo-300 font-bold px-2 py-0.5 rounded text-[10px]">สำรองข้อมูล</span>;
      case "RESTORE":
        return <span className="bg-red-100 text-red-900 border border-red-400 font-bold px-2 py-0.5 rounded text-[10px]">กู้คืนข้อมูล</span>;
      case "EXPORT":
        return <span className="bg-teal-100 text-teal-800 border border-teal-300 font-bold px-2 py-0.5 rounded text-[10px]">ส่งออกรายงาน</span>;
      default:
        return <span className="bg-slate-100 text-slate-800 border border-slate-300 font-bold px-2 py-0.5 rounded text-[10px]">{action}</span>;
    }
  };

  const getCategoryLabel = (cat: AuditCategoryType) => {
    switch (cat) {
      case "AUTH":
        return { label: "ยืนยันตัวตน", color: "text-slate-600 bg-slate-100 border-slate-200" };
      case "USER":
        return { label: "จัดการผู้ใช้", color: "text-purple-700 bg-purple-50 border-purple-200" };
      case "FUEL":
        return { label: "น้ำมัน & คลัง", color: "text-blue-700 bg-blue-50 border-blue-200" };
      case "VEHICLE":
        return { label: "เครื่องจักร & ทะเบียน", color: "text-amber-700 bg-amber-50 border-amber-200" };
      case "REPAIR":
        return { label: "งานซ่อมบำรุง", color: "text-orange-700 bg-orange-50 border-orange-200" };
      case "PARTS":
        return { label: "คลังอะไหล่", color: "text-emerald-700 bg-emerald-50 border-emerald-200" };
      case "RELOCATION":
        return { label: "ย้ายเครื่องจักร", color: "text-cyan-700 bg-cyan-50 border-cyan-200" };
      case "MASTER":
        return { label: "ทะเบียนระบบ", color: "text-indigo-700 bg-indigo-50 border-indigo-200" };
      case "SYSTEM":
        return { label: "ระบบ & ฐานข้อมูล", color: "text-rose-700 bg-rose-50 border-rose-200" };
      default:
        return { label: cat, color: "text-slate-600 bg-slate-50 border-slate-200" };
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Header Overview & Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[11px] font-bold">บันทึกกิจกรรมทั้งหมด</span>
            <Activity className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-xl font-black text-slate-800 mt-1">
            {stats.total} <span className="text-xs font-normal text-slate-400">รายการ</span>
          </div>
        </div>

        <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3 shadow-xs">
          <div className="flex items-center justify-between text-emerald-700">
            <span className="text-[11px] font-bold">เข้าสู่ระบบ (Login)</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-xl font-black text-emerald-700 mt-1">
            {stats.logins} <span className="text-xs font-normal text-emerald-600">ครั้ง</span>
          </div>
        </div>

        <div className="bg-sky-50/60 border border-sky-200 rounded-xl p-3 shadow-xs">
          <div className="flex items-center justify-between text-sky-700">
            <span className="text-[11px] font-bold">สร้าง & แก้ไขข้อมูล</span>
            <FileText className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-xl font-black text-sky-700 mt-1">
            {stats.updates} <span className="text-xs font-normal text-sky-600">รายการ</span>
          </div>
        </div>

        <div className="bg-purple-50/60 border border-purple-200 rounded-xl p-3 shadow-xs">
          <div className="flex items-center justify-between text-purple-700">
            <span className="text-[11px] font-bold">บัญชี & ความปลอดภัย</span>
            <ShieldCheck className="w-4 h-4 text-purple-500" />
          </div>
          <div className="text-xl font-black text-purple-700 mt-1">
            {stats.security} <span className="text-xs font-normal text-purple-600">รายการ</span>
          </div>
        </div>
      </div>

      {/* 2. Filter & Action Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Search bar */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="ค้นหาชื่อผู้ดำเนินการ, สิทธิ์, กิจกรรม, หรือรายละเอียดเป้าหมาย..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-9 pr-8 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium transition"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
              >
                ✕
              </button>
            )}
          </div>

          {/* Export CSV button */}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredLogs.length === 0}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            ส่งออก Audit Log (Excel/CSV)
          </button>
        </div>

        {/* Dropdown Filters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-[10px] font-bold text-slate-500 mb-1">หมวดหมู่ระบบ</label>
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50 font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">ทั้งหมด ทุกหมวดหมู่</option>
              <option value="AUTH">ยืนยันตัวตน (AUTH)</option>
              <option value="USER">จัดการผู้ใช้ (USER)</option>
              <option value="FUEL">น้ำมัน & คลัง (FUEL)</option>
              <option value="VEHICLE">เครื่องจักร & ทะเบียน (VEHICLE)</option>
              <option value="REPAIR">งานซ่อมบำรุง (REPAIR)</option>
              <option value="PARTS">คลังอะไหล่ (PARTS)</option>
              <option value="RELOCATION">ย้ายเครื่องจักร (RELOCATION)</option>
              <option value="MASTER">ทะเบียนข้อมูลหลัก (MASTER)</option>
              <option value="SYSTEM">ระบบ & สำรองข้อมูล (SYSTEM)</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-500 mb-1">ประเภทการกระทำ</label>
            <select
              value={selectedAction}
              onChange={(e) => {
                setSelectedAction(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50 font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">ทั้งหมด ทุกการกระทำ</option>
              <option value="LOGIN">เข้าสู่ระบบ (LOGIN)</option>
              <option value="LOGOUT">ออกจากระบบ (LOGOUT)</option>
              <option value="CREATE">สร้างข้อมูลใหม่ (CREATE)</option>
              <option value="UPDATE">แก้ไขข้อมูล (UPDATE)</option>
              <option value="DELETE">ลบข้อมูล (DELETE)</option>
              <option value="STATUS_CHANGE">เปลี่ยนสถานะ (STATUS_CHANGE)</option>
              <option value="BACKUP">สำรองข้อมูล (BACKUP)</option>
              <option value="RESTORE">กู้คืนข้อมูล (RESTORE)</option>
              <option value="EXPORT">ส่งออกข้อมูล (EXPORT)</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-500 mb-1">ช่วงเวลา</label>
            <select
              value={timeRange}
              onChange={(e) => {
                setTimeRange(e.target.value as any);
                setCurrentPage(1);
              }}
              className="w-full text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50 font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">ประวัติทั้งหมด</option>
              <option value="today">เฉพาะวันนี้ (Today)</option>
              <option value="7days">7 วันล่าสุด</option>
              <option value="30days">30 วันล่าสุด</option>
            </select>
          </div>

          <div className="flex items-end">
            {(searchTerm || selectedCategory !== "all" || selectedAction !== "all" || timeRange !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm("");
                  setSelectedCategory("all");
                  setSelectedAction("all");
                  setTimeRange("all");
                  setCurrentPage(1);
                }}
                className="w-full inline-flex items-center justify-center gap-1 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 font-bold py-1.5 px-3 rounded-lg transition"
              >
                <RotateCcw className="w-3 h-3" /> ล้างตัวกรอง
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 3. Audit Logs Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs font-sans">
            <thead>
              <tr className="bg-slate-100 text-slate-800 font-black text-[11px] uppercase tracking-wider border-b border-slate-300">
                <th className="py-2.5 px-3 text-center border-r border-slate-200 w-12 bg-slate-200/70">#</th>
                <th className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">วัน-เวลา (Timestamp)</th>
                <th className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">ผู้ดำเนินการ (User)</th>
                <th className="py-2.5 px-3 border-r border-slate-200 text-center whitespace-nowrap">การกระทำ (Action)</th>
                <th className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">หมวดหมู่</th>
                <th className="py-2.5 px-3 border-r border-slate-200">เป้าหมาย (Target)</th>
                <th className="py-2.5 px-3">รายละเอียด (Details)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-medium text-slate-700">
              {paginatedLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <ShieldCheck className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                    <div className="text-sm font-bold text-slate-600">ไม่พบประวัติกิจกรรมตามเงื่อนไข</div>
                    <div className="text-xs text-slate-400 mt-1">ลองเปลี่ยนคำค้นหา หรือปรับตัวกรองหมวดหมู่</div>
                  </td>
                </tr>
              ) : (
                paginatedLogs.map((log, idx) => {
                  const itemIndex = (currentPage - 1) * pageSize + idx + 1;
                  const catInfo = getCategoryLabel(log.category);
                  return (
                    <tr
                      key={log.id || `audit-${idx}-${log.timestamp}`}
                      className="hover:bg-sky-50/70 transition even:bg-slate-50/50"
                    >
                      <td className="py-2.5 px-3 text-center font-mono text-slate-400 font-bold border-r border-slate-200 bg-slate-50/60">
                        {itemIndex}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 border-r border-slate-200 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{log.timestamp}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-900">{log.user}</span>
                          {log.role && (
                            <span className="text-[9px] bg-slate-100 text-slate-600 border border-slate-200 rounded px-1.5 py-0.2 font-medium">
                              {log.role}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center border-r border-slate-200 whitespace-nowrap">
                        {getActionBadge(log.action)}
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">
                        <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold border ${catInfo.color}`}>
                          {catInfo.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-800 border-r border-slate-200">
                        {log.target || "-"}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        <div className="max-w-md break-words">{log.details || "-"}</div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination bar */}
        {filteredLogs.length > 0 && (
          <div className="p-3 bg-slate-50/70 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
            <div className="text-slate-500 font-medium">
              แสดงหน้า {currentPage} / {totalPages} (พบ {filteredLogs.length} รายการ จากทั้งหมด {logs.length} รายการ)
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 mr-2">
                <span className="text-slate-500 text-[11px]">แสดงแถว:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="text-[11px] border border-slate-200 rounded px-1.5 py-0.5 bg-white font-bold text-slate-700"
                >
                  <option value={15}>15</option>
                  <option value={20}>20</option>
                  <option value={30}>30</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white bg-slate-100 cursor-pointer transition"
                >
                  ก่อนหน้า
                </button>
                <span className="px-2 font-mono font-bold text-slate-700">{currentPage}</span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white bg-slate-100 cursor-pointer transition"
                >
                  ถัดไป
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
