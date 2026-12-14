/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo } from "react";
import {
  Search,
  Eye,
  ArrowDownToLine,
  ArrowUpFromLine,
  Filter,
  FileSpreadsheet,
  PlusCircle,
  Layers,
  Fuel,
} from "lucide-react";
import { Tank, Receipt, Disbursement } from "../types";
import { formatThaiDate } from "../lib/dateUtils";

interface CombinedHistoryTabProps {
  receipts: Receipt[];
  disbursements: Disbursement[];
  tanks: Tank[];
  onOpenReceiptModal: () => void;
  onOpenDisbursementModal: () => void;
  onOpenImport: (type: "receipts" | "disbursements") => void;
  onViewDetails: (id: string, type: "receipt" | "disbursement") => void;
}

type CombinedItem = {
  id: string;
  itemType: "receipt" | "disbursement";
  date: string;
  tankName: string;
  quantity: number;
  unit: string;
  price: number;
  totalValue: number;
  status: "อนุมัติแล้ว" | "รอตรวจสอบ" | "ไม่อนุมัติ";
  recorder: string;
  verifier: string;
  project: string;
  subDetail: string;
  raw: Receipt | Disbursement;
};

function formatNumber(num: number, decimals = 2) {
  if (num === null || num === undefined || isNaN(num)) return "0.00";
  return Number(num).toLocaleString("th-TH", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function CombinedHistoryTab({
  receipts,
  disbursements,
  tanks,
  onOpenReceiptModal,
  onOpenDisbursementModal,
  onOpenImport,
  onViewDetails,
}: CombinedHistoryTabProps) {
  const [filterType, setFilterType] = useState<"all" | "receipt" | "disbursement">("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [filterTank, setFilterTank] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(15);

  // Combine and normalize receipts and disbursements
  const combinedList = useMemo<CombinedItem[]>(() => {
    const rItems: CombinedItem[] = receipts.map((r) => ({
      id: r.IDรายการ,
      itemType: "receipt",
      date: r.วันที่รับเข้า || "",
      tankName: r["ชื่อสินค้า (คลัง)"] || "",
      quantity: Number(r.จำนวนที่ซื้อ) || 0,
      unit: r.หน่วยนับ || "ลิตร",
      price: Number(r.ราคา) || 0,
      totalValue: Number(r.มูลค่ารวม) || 0,
      status: r.สถานะ || "รอตรวจสอบ",
      recorder: r.ผู้บันทึก || "",
      verifier: r.ผู้ตรวจสอบ || "",
      project: r.โครงการ || "-",
      subDetail: r.ร้านค้า ? `ร้านค้า: ${r.ร้านค้า}` : "-",
      raw: r,
    }));

    const dItems: CombinedItem[] = disbursements.map((d) => ({
      id: d.IDรายการ,
      itemType: "disbursement",
      date: d.วันที่ || "",
      tankName: d["ชื่อสินค้า (คลัง)"] || "",
      quantity: Number(d.จำนวนที่จ่าย) || 0,
      unit: d.หน่วยนับ || "ลิตร",
      price: Number(d.ราคา) || 0,
      totalValue: Number(d.มูลค่ารวม) || 0,
      status: d.สถานะ || "รอตรวจสอบ",
      recorder: d.ผู้บันทึก || "",
      verifier: d.ผู้ตรวจสอบ || "",
      project: d.โครงการ || "-",
      subDetail: [d.ทะเบียน ? `รถ/เครื่อง: ${d.ทะเบียน}` : "", d["ผู้เบิก/คนขับ"] ? `ผู้เบิก: ${d["ผู้เบิก/คนขับ"]}` : ""]
        .filter(Boolean)
        .join(" • ") || "-",
      raw: d,
    }));

    const merged = [...rItems, ...dItems];

    return merged.sort((a, b) => {
      const dateA = new Date(a.date).getTime() || 0;
      const dateB = new Date(b.date).getTime() || 0;
      if (dateB !== dateA) return dateB - dateA;
      return b.id.localeCompare(a.id);
    });
  }, [receipts, disbursements]);

  // Filter items
  const filteredList = useMemo(() => {
    return combinedList.filter((item) => {
      if (filterType !== "all" && item.itemType !== filterType) return false;
      if (filterStatus !== "all" && item.status !== filterStatus) return false;
      if (filterTank !== "all" && item.tankName !== filterTank) return false;

      if (searchTerm.trim() !== "") {
        const query = searchTerm.trim().toLowerCase();
        const matchId = item.id.toLowerCase().includes(query);
        const matchTank = item.tankName.toLowerCase().includes(query);
        const matchProject = item.project.toLowerCase().includes(query);
        const matchSub = item.subDetail.toLowerCase().includes(query);
        const matchRec = item.recorder.toLowerCase().includes(query);
        return matchId || matchTank || matchProject || matchSub || matchRec;
      }

      return true;
    });
  }, [combinedList, filterType, filterStatus, filterTank, searchTerm]);

  // Stats
  const stats = useMemo(() => {
    let rCount = 0;
    let rQty = 0;
    let dCount = 0;
    let dQty = 0;

    filteredList.forEach((item) => {
      if (item.itemType === "receipt") {
        rCount++;
        rQty += item.quantity;
      } else {
        dCount++;
        dQty += item.quantity;
      }
    });

    return { total: filteredList.length, rCount, rQty, dCount, dQty };
  }, [filteredList]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredList.length / pageSize));
  const paginatedList = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredList.slice(start, start + pageSize);
  }, [filteredList, currentPage, pageSize]);

  // Page & Grand Totals for Excel Table
  const pageTotals = useMemo(() => {
    let rQty = 0, rVal = 0, dQty = 0, dVal = 0;
    paginatedList.forEach((item) => {
      if (item.itemType === "receipt") {
        rQty += item.quantity;
        rVal += item.totalValue;
      } else {
        dQty += item.quantity;
        dVal += item.totalValue;
      }
    });
    return { rQty, rVal, dQty, dVal };
  }, [paginatedList]);

  const grandTotals = useMemo(() => {
    let rQty = 0, rVal = 0, dQty = 0, dVal = 0;
    filteredList.forEach((item) => {
      if (item.itemType === "receipt") {
        rQty += item.quantity;
        rVal += item.totalValue;
      } else {
        dQty += item.quantity;
        dVal += item.totalValue;
      }
    });
    return { rQty, rVal, dQty, dVal };
  }, [filteredList]);

  return (
    <div className="space-y-4 pb-20 md:pb-6">
      <div className="space-y-3 sm:space-y-4">
        {/* Clean Header Bar */}
        <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-lg sm:text-xl font-black text-slate-900 flex items-center gap-2">
                📋 สมุดบัญชีคุมน้ำมัน (Fuel Ledger)
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                ระบบบัญชีคุมสต็อกบันทึกความเคลื่อนไหวพัสดุเชื้อเพลิง รับเข้า-เบิกจ่ายไซต์งาน แบบ Excel Table View
              </p>
            </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={onOpenReceiptModal}
                  className="flex-1 sm:flex-none px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition flex items-center justify-center space-x-1 cursor-pointer active:scale-95"
                >
                  <ArrowDownToLine className="w-3.5 h-3.5" />
                  <span>+ รับเข้า</span>
                </button>
                <button
                  onClick={onOpenDisbursementModal}
                  className="flex-1 sm:flex-none px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition flex items-center justify-center space-x-1 cursor-pointer active:scale-95"
                >
                  <ArrowUpFromLine className="w-3.5 h-3.5" />
                  <span>+ เบิกจ่าย</span>
                </button>
              </div>
            </div>

        {/* Clean Segmented Filter Pills */}
        <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-slate-100">
          <button
            onClick={() => {
              setFilterType("all");
              setCurrentPage(1);
            }}
            className={`p-2 rounded-xl text-center transition cursor-pointer border ${
              filterType === "all"
                ? "bg-slate-900 text-white border-slate-900 font-bold shadow-xs"
                : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
            }`}
          >
            <span className="text-[10px] uppercase font-semibold block text-slate-400">ทั้งหมด</span>
            <span className="text-xs sm:text-sm font-black">{stats.total} รายการ</span>
          </button>

          <button
            onClick={() => {
              setFilterType("receipt");
              setCurrentPage(1);
            }}
            className={`p-2 rounded-xl text-center transition cursor-pointer border ${
              filterType === "receipt"
                ? "bg-emerald-600 text-white border-emerald-600 font-bold shadow-xs"
                : "bg-emerald-50/60 text-emerald-800 border-emerald-200/80 hover:bg-emerald-100/60"
            }`}
          >
            <span className="text-[10px] uppercase font-semibold block opacity-80">📥 รับเข้า</span>
            <span className="text-xs sm:text-sm font-black">{stats.rCount} รายการ</span>
          </button>

          <button
            onClick={() => {
              setFilterType("disbursement");
              setCurrentPage(1);
            }}
            className={`p-2 rounded-xl text-center transition cursor-pointer border ${
              filterType === "disbursement"
                ? "bg-blue-600 text-white border-blue-600 font-bold shadow-xs"
                : "bg-blue-50/60 text-blue-800 border-blue-200/80 hover:bg-blue-100/60"
            }`}
          >
            <span className="text-[10px] uppercase font-semibold block opacity-80">📤 เบิกจ่าย</span>
            <span className="text-xs sm:text-sm font-black">{stats.dCount} รายการ</span>
          </button>
        </div>
      </div>

      {/* Search & Secondary Filters Bar */}
      <div className="bg-white rounded-2xl p-3 shadow-xs border border-slate-200">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          {/* Search bar */}
          <div className="relative sm:col-span-6">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="ค้นหาเลขรายการ, คลัง, โครงการ, ร้านค้า, ทะเบียน..."
              className="w-full pl-9 pr-3 py-2 text-xs font-medium rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500 bg-slate-50/50"
            />
          </div>

          {/* Filter Status */}
          <div className="sm:col-span-3">
            <select
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500 bg-slate-50/50 text-slate-700"
            >
              <option value="all">ทุกสถานะอนุมัติ</option>
              <option value="อนุมัติแล้ว">อนุมัติแล้ว</option>
              <option value="รอตรวจสอบ">รอตรวจสอบ</option>
              <option value="ไม่อนุมัติ">ไม่อนุมัติ</option>
            </select>
          </div>

          {/* Filter Tank */}
          <div className="sm:col-span-3">
            <select
              value={filterTank}
              onChange={(e) => {
                setFilterTank(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500 bg-slate-50/50 text-slate-700"
            >
              <option value="all">ทุกถัง/คลังน้ำมัน</option>
              {tanks.map((t, idx) => (
                <option key={`comb-tank-${idx}-${t.IDถัง}`} value={t["ชื่อคลัง/ถังเก็บ"]}>
                  {t["ชื่อคลัง/ถังเก็บ"]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Desktop Mode: Excel Accounting Table View */}
      <div className="hidden md:block bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 bg-slate-800 text-white flex items-center justify-between border-b border-slate-700">
          <div className="flex items-center space-x-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            <span className="font-black text-xs tracking-wide">สมุดบัญชีคุมสต็อกรวม (Combined Inventory Ledger - Excel View)</span>
            <span className="bg-slate-700 text-slate-200 border border-slate-600 px-2 py-0.5 rounded text-[10px] font-mono">
              {filteredList.length} รายการ
            </span>
          </div>
          <div className="text-xs font-mono text-emerald-300">
            แสดง {paginatedList.length} รายการในหน้านี้
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs font-sans">
            <thead>
              <tr className="bg-slate-100 text-slate-800 font-extrabold text-[11px] uppercase tracking-wider border-b-2 border-slate-300">
                <th className="py-2.5 px-3 text-center border-r border-slate-300 w-12 bg-slate-200/80">#</th>
                <th className="py-2.5 px-3 text-center border-r border-slate-300 whitespace-nowrap">ประเภท</th>
                <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">วันที่</th>
                <th className="py-2.5 px-3 border-r border-slate-300 whitespace-nowrap">ID รายการ</th>
                <th className="py-2.5 px-3 border-r border-slate-300">ชื่อคลัง / สินค้า</th>
                <th className="py-2.5 px-3 text-right border-r border-slate-300 whitespace-nowrap">จำนวน</th>
                <th className="py-2.5 px-3 text-right border-r border-slate-300 whitespace-nowrap">ราคา/หน่วย</th>
                <th className="py-2.5 px-3 text-right border-r border-slate-300 whitespace-nowrap bg-slate-200/60 text-slate-900">มูลค่ารวม (บาท)</th>
                <th className="py-2.5 px-3 border-r border-slate-300">โครงการ / คู่ค้า / ทะเบียน</th>
                <th className="py-2.5 px-3 border-r border-slate-300">ผู้บันทึก</th>
                <th className="py-2.5 px-3 text-center border-r border-slate-300 whitespace-nowrap">สถานะ</th>
                <th className="py-2.5 px-3 text-center">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-slate-700 font-medium">
              {paginatedList.length > 0 ? (
                paginatedList.map((item, idx) => {
                  const rowNumber = (currentPage - 1) * pageSize + idx + 1;
                  const isReceipt = item.itemType === "receipt";

                  return (
                    <tr
                      key={`comb-tr-${idx}-${item.itemType}-${item.id}`}
                      className="hover:bg-sky-50/80 even:bg-slate-50/50 transition border-b border-slate-200"
                    >
                      <td className="py-2.5 px-3 text-center font-mono text-slate-500 font-bold border-r border-slate-200 bg-slate-50/80">
                        {rowNumber}
                      </td>
                      <td className="py-2.5 px-3 text-center border-r border-slate-200 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${
                            isReceipt
                              ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                              : "bg-blue-100 text-blue-800 border border-blue-300"
                          }`}
                        >
                          {isReceipt ? "📥 รับเข้า" : "📤 เบิกจ่าย"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap border-r border-slate-200 font-bold">
                        {formatThaiDate(item.date)}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-black text-slate-900 border-r border-slate-200 whitespace-nowrap">
                        {item.id}
                      </td>
                      <td className="py-2.5 px-3 text-slate-900 font-black border-r border-slate-200">
                        {item.tankName}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-black font-mono border-r border-slate-200 ${isReceipt ? "text-emerald-700" : "text-blue-700"}`}>
                        {formatNumber(item.quantity, 2)}{" "}
                        <span className="text-[10px] font-sans text-slate-500 font-normal">{item.unit}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-600 border-r border-slate-200">
                        ฿{formatNumber(item.price, 2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-black text-slate-900 border-r border-slate-200 bg-slate-50/60">
                        ฿{formatNumber(item.totalValue, 2)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 border-r border-slate-200">
                        <div className="font-bold text-xs">{item.project !== "-" ? `🏗️ ${item.project}` : item.subDetail}</div>
                        {!isReceipt && (item.raw as Disbursement).ทะเบียน && (
                          <div className="inline-block mt-0.5 bg-slate-900 text-amber-400 font-mono text-[10px] font-black px-1.5 py-0.5 rounded">
                            🚗 {(item.raw as Disbursement).ทะเบียน}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 border-r border-slate-200 font-semibold">
                        {item.recorder || "-"}
                      </td>
                      <td className="py-2.5 px-3 text-center border-r border-slate-200 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-extrabold border ${
                            item.status === "อนุมัติแล้ว"
                              ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                              : item.status === "ไม่อนุมัติ"
                              ? "bg-rose-100 text-rose-800 border-rose-300"
                              : "bg-amber-100 text-amber-800 border-amber-300"
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <button
                          onClick={() => onViewDetails(item.id, item.itemType)}
                          className="text-slate-800 hover:text-slate-950 font-extrabold bg-slate-100 hover:bg-slate-200 border border-slate-300 px-2.5 py-1 rounded-lg transition inline-flex items-center space-x-1 cursor-pointer active:scale-95"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>รายละเอียด</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={12} className="py-12 text-center text-slate-400 font-bold bg-slate-50/30">
                    ไม่พบรายการตามเงื่อนไขที่ค้นหา
                  </td>
                </tr>
              )}
            </tbody>

            {/* Excel Summary Footer */}
            {paginatedList.length > 0 && (
              <tfoot className="border-t-2 border-slate-400 bg-slate-900 text-white font-extrabold text-xs">
                {/* Subtotal row */}
                <tr className="border-b border-slate-800">
                  <td colSpan={5} className="py-2.5 px-3 text-right font-black text-amber-300 border-r border-slate-800">
                    รวมตามหน้าที่แสดง (Subtotal):
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-amber-300 font-black border-r border-slate-800">
                    รับ {formatNumber(pageTotals.rQty, 2)} / จ่าย {formatNumber(pageTotals.dQty, 2)}
                  </td>
                  <td className="py-2.5 px-3 border-r border-slate-800"></td>
                  <td className="py-2.5 px-3 text-right font-mono text-emerald-300 font-black border-r border-slate-800 bg-slate-800">
                    ฿{formatNumber(pageTotals.rVal + pageTotals.dVal, 2)}
                  </td>
                  <td colSpan={4} className="py-2.5 px-3"></td>
                </tr>

                {/* Grand Total row */}
                <tr className="bg-slate-950">
                  <td colSpan={5} className="py-2.5 px-3 text-right font-black text-amber-400 border-r border-slate-800">
                    ยอดรวมทั้งหมด ({filteredList.length.toLocaleString("th-TH")} รายการ):
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-amber-400 font-black border-r border-slate-800">
                    รับ {formatNumber(grandTotals.rQty, 2)} / จ่าย {formatNumber(grandTotals.dQty, 2)}
                  </td>
                  <td className="py-2.5 px-3 border-r border-slate-800"></td>
                  <td className="py-2.5 px-3 text-right font-mono text-emerald-400 font-black border-r border-slate-800 bg-slate-900">
                    ฿{formatNumber(grandTotals.rVal + grandTotals.dVal, 2)}
                  </td>
                  <td colSpan={4} className="py-2.5 px-3"></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Mobile Mode: Transaction Cards List */}
      <div className="block md:hidden space-y-2.5">
        {paginatedList.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center border border-slate-200 space-y-2">
            <Filter className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="text-xs font-bold text-slate-700">ไม่พบรายการที่ตรงกับเงื่อนไข</h3>
            <p className="text-[11px] text-slate-400">ลองเปลี่ยนคำค้นหา หรือรีเซ็ตตัวกรอง</p>
          </div>
        ) : (
          paginatedList.map((item, idx) => {
            const isReceipt = item.itemType === "receipt";
            return (
              <div
                key={`comb-card-${idx}-${item.itemType}-${item.id}`}
                onClick={() => onViewDetails(item.id, item.itemType)}
                className="bg-white rounded-xl p-3 sm:p-3.5 border border-slate-200/90 transition-all hover:border-slate-400 hover:shadow-sm cursor-pointer space-y-2"
              >
                {/* Row 1: Type Badge, ID, Status & Clean Date */}
                <div className="flex items-center justify-between text-xs gap-2">
                  <div className="flex items-center space-x-2 min-w-0">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                        isReceipt
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-blue-50 text-blue-700 border border-blue-200"
                      }`}
                    >
                      {isReceipt ? "📥 รับเข้า" : "📤 เบิกจ่าย"}
                    </span>
                    <span className="font-mono font-bold text-slate-800 text-[11px] truncate">
                      {item.id}
                    </span>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0">
                    <span className="text-[11px] text-slate-500 font-medium">
                      {formatThaiDate(item.date)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        item.status === "อนุมัติแล้ว"
                          ? "bg-emerald-100/80 text-emerald-800"
                          : item.status === "ไม่อนุมัติ"
                          ? "bg-rose-100/80 text-rose-800"
                          : "bg-amber-100/80 text-amber-800"
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                </div>

                {/* Row 2: Tank Name, Driver & Vehicle Badges, Details, Quantity & Amount */}
                <div className="flex items-start justify-between gap-3 text-xs pt-0.5">
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="font-extrabold text-slate-900 truncate flex items-center gap-1.5">
                      <span>{item.tankName}</span>
                    </div>

                    {!isReceipt && (
                      <div className="flex flex-wrap items-center gap-1.5 py-0.5">
                        {(item.raw as Disbursement).ทะเบียน && (
                          <span className="bg-slate-900 text-amber-400 font-mono text-[11px] font-black px-2 py-0.5 rounded-md flex items-center space-x-1 border border-slate-800 shadow-2xs">
                            <span>🚗</span>
                            <span>{(item.raw as Disbursement).ทะเบียน}</span>
                          </span>
                        )}
                        {(item.raw as Disbursement)["ผู้เบิก/คนขับ"] && (
                          <span className="bg-sky-50 text-sky-900 text-[11px] font-extrabold px-2 py-0.5 rounded-md border border-sky-200/90 flex items-center space-x-1">
                            <span>👤</span>
                            <span>{(item.raw as Disbursement)["ผู้เบิก/คนขับ"]}</span>
                          </span>
                        )}
                      </div>
                    )}

                    <div className="text-[11px] text-slate-600 truncate">
                      {item.project !== "-" ? `🏗️ โครงการ: ${item.project}` : item.subDetail}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-mono font-extrabold text-sm text-slate-900">
                      {formatNumber(item.quantity, 2)}{" "}
                      <span className="text-[10px] font-sans text-slate-500 font-normal">
                        {item.unit}
                      </span>
                    </div>
                    {item.totalValue > 0 && (
                      <div className="text-[10px] text-slate-400 font-mono">
                        ฿{formatNumber(item.totalValue, 2)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Row 3: Footer line */}
                <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400">
                  <span>ผู้บันทึก: {item.recorder || "-"}</span>
                  <span className="text-sky-600 font-semibold flex items-center gap-1 hover:underline">
                    <Eye className="w-3 h-3" /> ดูรายละเอียด
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination Controls */}
      {filteredList.length > 0 && (
        <div className="bg-white rounded-xl p-3 border border-slate-200 flex items-center justify-between text-xs">
          <div className="text-slate-500 text-[11px]">
            {currentPage} / {totalPages} (รวม {filteredList.length} รายการ)
          </div>

          <div className="flex items-center space-x-1.5">
            <button
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
            >
              ก่อนหน้า
            </button>
            <button
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
            >
              ถัดไป
            </button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
