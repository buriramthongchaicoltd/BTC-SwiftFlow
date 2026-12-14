/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from "react";
import {
  Store,
  UploadCloud,
  SearchCheck,
  RefreshCw,
  X,
  Download,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  Layers,
  ClipboardPaste,
  Check,
  Info
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Merchant } from "../types";

interface MerchantCsvImportModalProps {
  show: boolean;
  onClose: () => void;
  onImportComplete: (merchants: Merchant[], mode: "append" | "replace") => void;
  showToast: (title: string, desc: string, type?: "success" | "error") => void;
  existingMerchants: Merchant[];
}

export default function MerchantCsvImportModal({
  show,
  onClose,
  onImportComplete,
  showToast,
  existingMerchants,
}: MerchantCsvImportModalProps) {
  const [importMode, setImportMode] = useState<"append" | "replace">("append");
  const [activeInputTab, setActiveInputTab] = useState<"file" | "paste">("file");
  const [fileName, setFileName] = useState<string>("");
  const [rawText, setRawText] = useState<string>("");
  const [parsedRows, setParsedRows] = useState<Merchant[]>([]);
  const [previewActive, setPreviewActive] = useState<boolean>(false);
  const [importing, setImporting] = useState<boolean>(false);
  const [searchFilter, setSearchFilter] = useState<string>("");
  const [emptyLinesCount, setEmptyLinesCount] = useState<number>(0);
  const [copySuccess, setCopySuccess] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const resetState = () => {
    setFileName("");
    setRawText("");
    setParsedRows([]);
    setPreviewActive(false);
    setImporting(false);
    setSearchFilter("");
    setEmptyLinesCount(0);
    setCopySuccess(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  // Robust CSV Line Splitter supporting quoted values with commas
  const parseCsvLine = (line: string, delimiter: string = ","): string[] => {
    const values: string[] = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        values.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    values.push(current.trim());
    return values;
  };

  const detectDelimiter = (text: string): string => {
    const firstLine = text.split(/\r\n|\n|\r/)[0] || "";
    if (firstLine.includes("\t")) return "\t";
    if (firstLine.includes(";")) return ";";
    return ",";
  };

  const parseMerchantCsvData = (text: string) => {
    if (!text.trim()) {
      showToast("ไม่พบข้อมูล", "กรุณาระบุข้อความหรืออัปโหลดไฟล์ CSV", "error");
      return;
    }

    const lines = text.split(/\r\n|\n|\r/);
    if (lines.length === 0) {
      showToast("ไฟล์ว่างเปล่า", "ไม่พบแถวข้อมูลในไฟล์ที่เลือก", "error");
      return;
    }

    const delimiter = detectDelimiter(text);
    let headerRowIdx = -1;
    let headerCols: string[] = [];

    // Find header row or assume standard order
    for (let i = 0; i < Math.min(lines.length, 5); i++) {
      const row = parseCsvLine(lines[i], delimiter);
      const rowText = row.join(" ").toLowerCase();
      if (
        rowText.includes("รหัส") ||
        rowText.includes("ชื่อ") ||
        rowText.includes("merchant") ||
        rowText.includes("ธนาคาร") ||
        rowText.includes("บัญชี") ||
        rowText.includes("เลือกเจ้าหนี้")
      ) {
        headerRowIdx = i;
        headerCols = row.map((h) => h.trim().toLowerCase());
        break;
      }
    }

    let codeIdx = -1;
    let nameIdx = -1;
    let accountNameIdx = -1;
    let companyNameIdx = -1;
    let noteIdx = -1;
    let whtIdx = -1;
    let bankIdx = -1;
    let feeIdx = -1;
    let branchIdx = -1;
    let accountNoIdx = -1;
    let accountTypeIdx = -1;
    let contactIdx = -1;
    let col0FormulaIdx = -1;

    if (headerRowIdx !== -1) {
      headerCols.forEach((col, idx) => {
        if (col.includes("เลือกเจ้าหนี้")) col0FormulaIdx = idx;
        else if (col === "รหัส" || col.includes("idผู้ค้า") || col.includes("รหัสผู้ค้า") || col === "code" || col === "id") codeIdx = idx;
        else if (col.includes("ชื่อ บัญชี") || col.includes("ชื่อตามหน้าสมุดบัญชี")) accountNameIdx = idx;
        else if (col.includes("ชื่อ บริษัท") || col.includes("ผู้รับเหมา") || col.includes("ชื่อบริษัท")) companyNameIdx = idx;
        else if (col.includes("ชื่อร้านค้า") || col.includes("ชื่อผู้ให้บริการ") || col === "ชื่อ" || col === "name") nameIdx = idx;
        else if (col.includes("ธนาคาร") || col === "bank") bankIdx = idx;
        else if (col.includes("สาขา") || col === "branch") branchIdx = idx;
        else if (col.includes("เลข/บัญชี") || col.includes("เลขบัญชี") || col.includes("เลขที่บัญชี") || col === "account_no") accountNoIdx = idx;
        else if (col.includes("ประเภทบัญชี") || col === "account_type") accountTypeIdx = idx;
        else if (col.includes("หมายเหตุ") || col === "note" || col === "remark") noteIdx = idx;
        else if (col.includes("wht") || col.includes("หัก") || col.includes("ชื่อใช้ออก")) whtIdx = idx;
        else if (col.includes("ค่าธรรมเนียม") || col === "fee") feeIdx = idx;
        else if (col.includes("ติดต่อ") || col.includes("เบอร์โทร") || col === "contact" || col === "phone") contactIdx = idx;
      });
    }

    // Default column fallback if indices not found from headers
    if (codeIdx === -1) codeIdx = 1;
    if (accountNameIdx === -1) accountNameIdx = 2;
    if (companyNameIdx === -1) companyNameIdx = 3;
    if (nameIdx === -1) nameIdx = 0;
    if (noteIdx === -1) noteIdx = 4;
    if (whtIdx === -1) whtIdx = 5;
    if (bankIdx === -1) bankIdx = 6;
    if (feeIdx === -1) feeIdx = 7;
    if (branchIdx === -1) branchIdx = 8;
    if (accountNoIdx === -1) accountNoIdx = 9;
    if (accountTypeIdx === -1) accountTypeIdx = 10;
    if (contactIdx === -1) contactIdx = 11;

    const startLine = headerRowIdx !== -1 ? headerRowIdx + 1 : 0;
    const results: Merchant[] = [];
    let emptyCount = 0;

    for (let i = startLine; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) {
        emptyCount++;
        continue;
      }

      const cols = parseCsvLine(line, delimiter);
      if (cols.length === 0 || cols.every((c) => !c.trim())) {
        emptyCount++;
        continue;
      }

      const col0 = cols[col0FormulaIdx >= 0 ? col0FormulaIdx : 0] || "";
      const code = (cols[codeIdx] || "").trim();
      const accountName = (cols[accountNameIdx] || "").trim();
      const companyName = (cols[companyNameIdx] || "").trim();
      const directName = (cols[nameIdx] || "").trim();
      const note = (cols[noteIdx] || "").trim();
      const whtName = (cols[whtIdx] || "").trim();
      const bank = (cols[bankIdx] || "").trim();
      const fee = (cols[feeIdx] || "").trim();
      const branch = (cols[branchIdx] || "").trim();
      const accountNo = (cols[accountNoIdx] || "").trim();
      const accountType = (cols[accountTypeIdx] || "").trim();
      const contact = (cols[contactIdx] || "").trim();

      // Extract best name
      let extractedName = "";
      if (code && col0.startsWith(code)) {
        extractedName = col0.substring(code.length).trim();
      } else if (directName && directName !== code) {
        extractedName = directName;
      } else if (accountName) {
        extractedName = companyName && companyName !== accountName ? `${accountName} (${companyName})` : accountName;
      } else if (companyName) {
        extractedName = companyName;
      }

      // Filter out empty placeholder lines
      if (!extractedName && !accountName && !companyName) {
        emptyCount++;
        continue;
      }

      if (
        (code && code.includes("ตั้งแต่รายการด้านล่างนี้ไม่มีในระบบ")) ||
        extractedName.includes("ตั้งแต่รายการด้านล่างนี้ไม่มีในระบบ")
      ) {
        continue;
      }

      const finalName = extractedName || accountName || companyName;
      const finalCode = code || `MER-${String(results.length + 1).padStart(3, "0")}`;

      const merchantObj: Merchant = {
        IDผู้ค้า: finalCode,
        "ชื่อร้านค้า/ผู้ให้บริการ": finalName,
        ชื่อบัญชี: accountName || undefined,
        ชื่อบริษัท_ร้านค้า: companyName || undefined,
        หมายเหตุ: note || undefined,
        ชื่อใช้ออก_WHT: whtName || undefined,
        ธนาคาร: bank || undefined,
        ค่าธรรมเนียม: fee || undefined,
        สาขา: branch || undefined,
        เลขบัญชี: accountNo || undefined,
        ประเภทบัญชี: accountType || undefined,
        ข้อมูลติดต่อ: contact || undefined,
      };

      results.push(merchantObj);
    }

    setEmptyLinesCount(emptyCount);
    setParsedRows(results);
    setPreviewActive(true);

    if (results.length === 0) {
      showToast("ไม่พบรายการร้านค้า", "โปรดตรวจสอบโครงสร้างหัวตาราง CSV", "error");
    } else {
      showToast(
        "ถอดรหัสข้อมูลเรียบร้อย",
        `พบข้อมูลร้านค้าทั้งหมด ${results.length} รายการ (ข้ามบรรทัดว่าง ${emptyCount} บรรทัด)`
      );
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      setRawText(content);
      parseMerchantCsvData(content);
    };
    reader.readAsText(file, "UTF-8");
  };

  const handlePasteProcess = () => {
    parseMerchantCsvData(rawText);
  };

  const handleDownloadSampleCsv = () => {
    const sampleHeaders = [
      "เลือกเจ้าหนี้ ( เป็นสูตร ห้ามพพิมพ์ หรือแก้ไข)",
      "รหัส",
      "ชื่อ บัญชี รับเงินโอน (ชื่อตามหน้าสมุดบัญชี)",
      "ชื่อ บริษัท / ร้านค้า / ผู้รับเหมา",
      "หมายเหตุ",
      "ชื่อใช้ออก-WHT",
      "ธนาคาร",
      "ค่าธรรมเนียม",
      "สาขา",
      "เลข/บัญชี",
      "ประเภทบัญชี",
      "ข้อมูลติดต่อ",
    ];
    const sampleRows = [
      '000-01-001 บจก.บุรีรัมย์ธงชัยก่อสร้าง,000-01-001,บจก.บุรีรัมย์ธงชัยก่อสร้าง,,,,กรุงเทพ,,บุรีรัมย์,297-4-731818,ออมทรัพย์,',
      '102-01-002 นางปิ่นฤทัย  อาจบัณฑิต  (ร้านวงษ์พิเดช),102-01-002,นางปิ่นฤทัย  อาจบัณฑิต ,ร้านวงษ์พิเดช,,,กรุงไทย,,บรบือ,417-0-27516-0,,',
      '103-01-030 บจก.เอส พี แอล ออยล์,103-01-030,บจก.เอส พี แอล ออยล์,,,,กรุงเทพ,,ตั้งงี่สุ่น,768-3-000546,ออมทรัพย์,ค่าน้ำมันเครื่อง',
    ];
    const csvContent = "\uFEFF" + [sampleHeaders.join(","), ...sampleRows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "ตัวอย่างนำเข้าร้านค้า_Merchants.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopySample = () => {
    const sample = `รหัส,ชื่อร้านค้า/ผู้ให้บริการ,ชื่อบัญชี,ชื่อบริษัท_ร้านค้า,ธนาคาร,สาขา,เลขบัญชี,ประเภทบัญชี,หมายเหตุ,ข้อมูลติดต่อ\n000-01-001,บจก.บุรีรัมย์ธงชัยก่อสร้าง,บจก.บุรีรัมย์ธงชัยก่อสร้าง,,กรุงเทพ,บุรีรัมย์,297-4-731818,ออมทรัพย์,,\n102-01-002,นางปิ่นฤทัย  อาจบัณฑิต  (ร้านวงษ์พิเดช),นางปิ่นฤทัย  อาจบัณฑิต ,ร้านวงษ์พิเดช,กรุงไทย,บรบือ,417-0-27516-0,,,\n103-01-030,บจก.เอส พี แอล ออยล์,บจก.เอส พี แอล ออยล์,,กรุงเทพ,ตั้งงี่สุ่น,768-3-000546,ออมทรัพย์,ค่าน้ำมันเครื่อง,`;
    navigator.clipboard.writeText(sample);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 3000);
  };

  const handleExecuteImport = () => {
    if (parsedRows.length === 0) {
      showToast("ไม่มีข้อมูล", "กรุณาตรวจสอบและประมวลผลข้อมูลก่อนนำเข้า", "error");
      return;
    }

    setImporting(true);

    setTimeout(() => {
      let finalMerchants: Merchant[] = [];

      if (importMode === "replace") {
        finalMerchants = [...parsedRows];
      } else {
        // Append / Merge mode by IDผู้ค้า or Name
        const map = new Map<string, Merchant>();

        // Put existing first
        existingMerchants.forEach((m) => {
          const key = (m.IDผู้ค้า || m["ชื่อร้านค้า/ผู้ให้บริการ"]).trim().toLowerCase();
          map.set(key, { ...m });
        });

        // Upsert new
        parsedRows.forEach((m) => {
          const keyById = (m.IDผู้ค้า || "").trim().toLowerCase();
          const keyByName = m["ชื่อร้านค้า/ผู้ให้บริการ"].trim().toLowerCase();

          if (keyById && map.has(keyById)) {
            const current = map.get(keyById)!;
            map.set(keyById, { ...current, ...m });
          } else if (map.has(keyByName)) {
            const current = map.get(keyByName)!;
            map.set(keyByName, { ...current, ...m });
          } else {
            const key = keyById || keyByName;
            map.set(key, m);
          }
        });

        finalMerchants = Array.from(map.values());
      }

      onImportComplete(finalMerchants, importMode);
      setImporting(false);
      handleClose();
      showToast(
        "นำเข้าข้อมูลร้านค้าสำเร็จ!",
        `บันทึกข้อมูลร้านค้าคู่ค้าเข้าสู่ระบบเรียบร้อย (${parsedRows.length} รายการนำเข้า -> รวมทั้งหมด ${finalMerchants.length} รายการ)`
      );
    }, 600);
  };

  if (!show) return null;

  // Filtered preview rows
  const filteredRows = parsedRows.filter((r) => {
    if (!searchFilter.trim()) return true;
    const query = searchFilter.toLowerCase();
    return (
      (r.IDผู้ค้า && r.IDผู้ค้า.toLowerCase().includes(query)) ||
      r["ชื่อร้านค้า/ผู้ให้บริการ"].toLowerCase().includes(query) ||
      (r.ธนาคาร && r.ธนาคาร.toLowerCase().includes(query)) ||
      (r.เลขบัญชี && r.เลขบัญชี.toLowerCase().includes(query)) ||
      (r.สาขา && r.สาขา.toLowerCase().includes(query)) ||
      (r.หมายเหตุ && r.หมายเหตุ.toLowerCase().includes(query))
    );
  });

  const duplicateInSystemCount = parsedRows.filter((r) =>
    existingMerchants.some(
      (em) =>
        (em.IDผู้ค้า && r.IDผู้ค้า && em.IDผู้ค้า.trim() === r.IDผู้ค้า.trim()) ||
        em["ชื่อร้านค้า/ผู้ให้บริการ"].trim() === r["ชื่อร้านค้า/ผู้ให้บริการ"].trim()
    )
  ).length;

  const newRecordsCount = parsedRows.length - duplicateInSystemCount;

  if (!show) return null;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="merchant-csv-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/70 backdrop-blur-sm overflow-y-auto"
        >
          <motion.div
            key="merchant-csv-modal-card"
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            className="bg-white w-full max-w-5xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-auto flex flex-col max-h-[92vh]"
          >
          {/* Header */}
          <div className="bg-gradient-to-r from-amber-700 via-amber-800 to-slate-900 px-6 py-4 text-white flex items-center justify-between shadow-sm">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center text-amber-300 shadow-inner">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black tracking-tight text-white flex items-center gap-2">
                  <span>นำเข้าข้อมูลหลัก 5. ร้านค้าคู่ค้า (Merchants CSV Import)</span>
                  <span className="bg-amber-500 text-slate-950 text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider">
                    BULK DATA
                  </span>
                </h3>
                <p className="text-xs text-amber-200/90 font-medium mt-0.5">
                  รองรับการอัปโหลดไฟล์ Excel/CSV หรือวางข้อความ CSV โดยตรง
                </p>
              </div>
            </div>
            <button
              onClick={handleClose}
              className="text-slate-300 hover:text-white p-2 rounded-xl hover:bg-white/10 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Main Body Content */}
          <div className="p-6 overflow-y-auto space-y-6 flex-1 text-slate-700 text-xs">
            {/* Input Selection Mode Tabs */}
            <div className="bg-slate-100 p-1.5 rounded-xl flex flex-wrap gap-1 border border-slate-200">
              <button
                onClick={() => setActiveInputTab("file")}
                className={`flex-1 min-w-[140px] py-2.5 px-3 rounded-lg font-black text-xs flex items-center justify-center space-x-2 transition cursor-pointer ${
                  activeInputTab === "file"
                    ? "bg-white text-amber-800 shadow-xs border border-slate-200"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                }`}
              >
                <UploadCloud className="w-4 h-4 text-amber-600" />
                <span>1. อัปโหลดไฟล์ (.csv / .txt)</span>
              </button>
              <button
                onClick={() => setActiveInputTab("paste")}
                className={`flex-1 min-w-[140px] py-2.5 px-3 rounded-lg font-black text-xs flex items-center justify-center space-x-2 transition cursor-pointer ${
                  activeInputTab === "paste"
                    ? "bg-white text-amber-800 shadow-xs border border-slate-200"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                }`}
              >
                <ClipboardPaste className="w-4 h-4 text-amber-600" />
                <span>2. วางข้อความ CSV / Excel</span>
              </button>
            </div>

            {/* Tab 1: File Upload */}
            {activeInputTab === "file" && (
              <div className="space-y-4">
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-amber-300 hover:border-amber-500 bg-amber-50/40 hover:bg-amber-50/80 rounded-2xl p-8 text-center cursor-pointer transition flex flex-col items-center justify-center space-y-3 group"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.txt"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <div className="w-14 h-14 rounded-2xl bg-amber-100 group-hover:bg-amber-200 text-amber-700 flex items-center justify-center transition shadow-sm">
                    <FileSpreadsheet className="w-7 h-7" />
                  </div>
                  <div>
                    <p className="text-sm font-black text-slate-800">
                      คลิกเพื่อเลือกไฟล์ หรือลากไฟล์ CSV มาวางที่นี่
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      รองรับไฟล์ CSV ที่ส่งออกจาก Excel, Google Sheets, หรือ Express (UTF-8 Encoding)
                    </p>
                  </div>
                  {fileName && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-600 text-white font-bold text-xs shadow-xs">
                      <Check className="w-3.5 h-3.5" />
                      ไฟล์ที่เลือก: {fileName}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={handleDownloadSampleCsv}
                      className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1.5 transition cursor-pointer border border-slate-200"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-600" />
                      <span>ดาวน์โหลดไฟล์ตัวอย่าง CSV</span>
                    </button>
                    <button
                      onClick={handleCopySample}
                      className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1.5 transition cursor-pointer border border-slate-200"
                    >
                      {copySuccess ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <ClipboardPaste className="w-3.5 h-3.5 text-slate-600" />}
                      <span>{copySuccess ? "คัดลอกแล้ว!" : "คัดลอกโครงสร้างหัวตาราง"}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Paste Raw CSV Text */}
            {activeInputTab === "paste" && (
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <label className="font-bold text-slate-700 text-xs">
                    วางข้อความ CSV หรือข้อมูลที่คัดลอกจาก Excel (รวมหัวตารางหรือไม่รวมก็ได้):
                  </label>
                  <button
                    onClick={handleCopySample}
                    className="text-amber-700 hover:text-amber-900 font-bold flex items-center space-x-1 text-[11px]"
                  >
                    <Download className="w-3 h-3" />
                    <span>{copySuccess ? "คัดลอกตัวอย่างแล้ว" : "ดูตัวอย่างรูปแบบ"}</span>
                  </button>
                </div>
                <textarea
                  rows={7}
                  placeholder={`เลือกเจ้าหนี้,รหัส,ชื่อ บัญชี รับเงินโอน,ชื่อ บริษัท / ร้านค้า,หมายเหตุ,ชื่อใช้ออก-WHT,ธนาคาร,ค่าธรรมเนียม,สาขา,เลข/บัญชี,ประเภทบัญชี,ข้อมูลติดต่อ\n000-01-001 บจก.บุรีรัมย์ธงชัยก่อสร้าง,000-01-001,บจก.บุรีรัมย์ธงชัยก่อสร้าง,,,,กรุงเทพ,,บุรีรัมย์,297-4-731818,ออมทรัพย์,\n102-01-002 นางปิ่นฤทัย  อาจบัณฑิต  (ร้านวงษ์พิเดช),102-01-002,นางปิ่นฤทัย  อาจบัณฑิต ,ร้านวงษ์พิเดช,,,กรุงไทย,,บรบือ,417-0-27516-0,,`}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  className="w-full border-2 border-slate-200 focus:border-amber-500 rounded-xl p-3 text-xs font-mono bg-slate-50 focus:bg-white text-slate-800 focus:outline-none transition leading-relaxed"
                />
                <div className="flex justify-end">
                  <button
                    onClick={handlePasteProcess}
                    disabled={!rawText.trim()}
                    className="bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-black px-4 py-2 rounded-xl text-xs flex items-center space-x-2 transition cursor-pointer shadow-sm"
                  >
                    <SearchCheck className="w-4 h-4" />
                    <span>ประมวลผลและตรวจสอบข้อมูล</span>
                  </button>
                </div>
              </div>
            )}

            {/* Import Strategy Options & Statistics */}
            {previewActive && parsedRows.length > 0 && (
              <div className="space-y-4 pt-2 border-t border-slate-200">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl flex items-center space-x-3">
                    <div className="w-9 h-9 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-black text-sm">
                      {parsedRows.length}
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 font-bold">รายการทั้งหมดที่ตรวจพบ</div>
                      <div className="text-xs font-black text-slate-800">{parsedRows.length} ร้านค้า/ผู้รับเหมา</div>
                    </div>
                  </div>

                  <div className="bg-emerald-50 border border-emerald-200 p-3.5 rounded-xl flex items-center space-x-3">
                    <div className="w-9 h-9 rounded-lg bg-emerald-200 text-emerald-800 flex items-center justify-center font-black text-sm">
                      {newRecordsCount}
                    </div>
                    <div>
                      <div className="text-[11px] text-emerald-700 font-bold">ร้านค้าใหม่ (ไม่เคยมี)</div>
                      <div className="text-xs font-black text-emerald-900">{newRecordsCount} รายการใหม่</div>
                    </div>
                  </div>

                  <div className="bg-amber-50 border border-amber-200 p-3.5 rounded-xl flex items-center space-x-3">
                    <div className="w-9 h-9 rounded-lg bg-amber-200 text-amber-900 flex items-center justify-center font-black text-sm">
                      {duplicateInSystemCount}
                    </div>
                    <div>
                      <div className="text-[11px] text-amber-700 font-bold">ร้านที่มีอยู่เดิมในสารบบ</div>
                      <div className="text-xs font-black text-amber-950">{duplicateInSystemCount} รายการผสานข้อมูล</div>
                    </div>
                  </div>
                </div>

                {/* Strategy Mode Select */}
                <div className="bg-slate-50 border-2 border-slate-200 p-4 rounded-xl space-y-2.5">
                  <span className="font-black text-slate-800 text-xs flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-amber-600" />
                    <span>เลือกรูปแบบการนำเข้าข้อมูล (Import Mode):</span>
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label
                      className={`p-3 rounded-xl border-2 cursor-pointer transition flex items-start space-x-3 ${
                        importMode === "append"
                          ? "bg-white border-amber-500 shadow-xs"
                          : "bg-slate-100/60 border-slate-200 hover:bg-white"
                      }`}
                    >
                      <input
                        type="radio"
                        name="importMode"
                        value="append"
                        checked={importMode === "append"}
                        onChange={() => setImportMode("append")}
                        className="mt-0.5 text-amber-600 focus:ring-amber-500"
                      />
                      <div>
                        <div className="font-black text-slate-900 text-xs">
                          🔄 อัปเดตและเพิ่มต่อท้าย (Merge & Upsert) - แนะนำ
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          เพิ่มร้านค้าใหม่เข้าไป และอัปเดตข้อมูลบัญชี/ธนาคารของร้านเดิมที่มีอยู่โดยไม่ลบรายการอื่น
                        </p>
                      </div>
                    </label>

                    <label
                      className={`p-3 rounded-xl border-2 cursor-pointer transition flex items-start space-x-3 ${
                        importMode === "replace"
                          ? "bg-rose-50 border-rose-400 shadow-xs"
                          : "bg-slate-100/60 border-slate-200 hover:bg-white"
                      }`}
                    >
                      <input
                        type="radio"
                        name="importMode"
                        value="replace"
                        checked={importMode === "replace"}
                        onChange={() => setImportMode("replace")}
                        className="mt-0.5 text-rose-600 focus:ring-rose-500"
                      />
                      <div>
                        <div className="font-black text-rose-900 text-xs">
                          🗑️ แทนที่ข้อมูลร้านค้าทั้งหมด (Replace All)
                        </div>
                        <p className="text-[11px] text-rose-700/80 mt-0.5">
                          ล้างตารางร้านค้าเดิมทั้งหมด และแทนที่ด้วยรายการในชุดนำเข้านี้ ({parsedRows.length} รายการ)
                        </p>
                      </div>
                    </label>
                  </div>
                </div>

                {/* Preview Table Header & Search */}
                <div className="space-y-2">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                    <span className="font-black text-slate-800 text-xs flex items-center gap-1.5">
                      <SearchCheck className="w-4 h-4 text-emerald-600" />
                      <span>ตัวอย่างข้อมูลที่พร้อมบันทึก ({filteredRows.length} / {parsedRows.length} รายการ):</span>
                    </span>
                    <input
                      type="text"
                      placeholder="ค้นหาชื่อ, รหัส, ธนาคาร, เลขบัญชี..."
                      value={searchFilter}
                      onChange={(e) => setSearchFilter(e.target.value)}
                      className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-amber-500 w-full sm:w-64"
                    />
                  </div>

                  {/* Table */}
                  <div className="overflow-x-auto rounded-xl border-2 border-slate-200 max-h-72 shadow-inner">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="bg-slate-100 sticky top-0 border-b-2 border-slate-300 text-slate-800 font-black">
                        <tr>
                          <th className="py-2 px-2.5 text-center border-r border-slate-200 w-10">#</th>
                          <th className="py-2 px-2.5 border-r border-slate-200 whitespace-nowrap">IDผู้ค้า</th>
                          <th className="py-2 px-2.5 border-r border-slate-200">ชื่อร้านค้า / ผู้ให้บริการ</th>
                          <th className="py-2 px-2.5 border-r border-slate-200 whitespace-nowrap">ธนาคาร & สาขา</th>
                          <th className="py-2 px-2.5 border-r border-slate-200 whitespace-nowrap">เลขบัญชี / ประเภท</th>
                          <th className="py-2 px-2.5 whitespace-nowrap">หมายเหตุ / ข้อมูลติดต่อ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 font-medium text-slate-700 bg-white">
                        {filteredRows.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-6 text-center text-slate-400 font-bold">
                              ไม่พบรายการที่ตรงกับคำค้นหา
                            </td>
                          </tr>
                        ) : (
                          filteredRows.slice(0, 100).map((row, idx) => {
                            const isExisting = existingMerchants.some(
                              (em) =>
                                (em.IDผู้ค้า && row.IDผู้ค้า && em.IDผู้ค้า.trim() === row.IDผู้ค้า.trim()) ||
                                em["ชื่อร้านค้า/ผู้ให้บริการ"].trim() === row["ชื่อร้านค้า/ผู้ให้บริการ"].trim()
                            );

                            return (
                              <tr key={`pvw-mch-${idx}-${row.IDผู้ค้า || 'none'}`} className="hover:bg-amber-50/60 even:bg-slate-50/40 transition">
                                <td className="py-2 px-2.5 text-center font-mono text-slate-500 font-bold border-r border-slate-200 bg-slate-50/80">
                                  {idx + 1}
                                </td>
                                <td className="py-2 px-2.5 font-mono font-bold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                                  <div className="flex items-center space-x-1.5">
                                    <span>{row.IDผู้ค้า}</span>
                                    {isExisting ? (
                                      <span className="bg-amber-100 text-amber-800 text-[9px] px-1.5 py-0.2 rounded font-bold">
                                        เดิม
                                      </span>
                                    ) : (
                                      <span className="bg-emerald-100 text-emerald-800 text-[9px] px-1.5 py-0.2 rounded font-bold">
                                        ใหม่
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2 px-2.5 font-black text-slate-900 border-r border-slate-200">
                                  <div>{row["ชื่อร้านค้า/ผู้ให้บริการ"]}</div>
                                  {row.ชื่อบริษัท_ร้านค้า && row.ชื่อบริษัท_ร้านค้า !== row["ชื่อร้านค้า/ผู้ให้บริการ"] && (
                                    <div className="text-[10px] text-slate-500 font-normal">
                                      บริษัท/ร้าน: {row.ชื่อบริษัท_ร้านค้า}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2 px-2.5 border-r border-slate-200 whitespace-nowrap">
                                  {row.ธนาคาร ? (
                                    <div>
                                      <span className="font-bold text-indigo-700">{row.ธนาคาร}</span>
                                      {row.สาขา && <span className="text-slate-500"> ({row.สาขา})</span>}
                                    </div>
                                  ) : (
                                    <span className="text-slate-400">-</span>
                                  )}
                                </td>
                                <td className="py-2 px-2.5 border-r border-slate-200 whitespace-nowrap font-mono">
                                  {row.เลขบัญชี ? (
                                    <div>
                                      <span className="font-bold text-slate-900">{row.เลขบัญชี}</span>
                                      {row.ประเภทบัญชี && (
                                        <span className="text-[10px] text-slate-500 ml-1">({row.ประเภทบัญชี})</span>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-slate-400">-</span>
                                  )}
                                </td>
                                <td className="py-2 px-2.5 text-slate-600">
                                  {row.หมายเหตุ || row.ข้อมูลติดต่อ ? (
                                    <span className="text-[10px]">
                                      {[row.หมายเหตุ, row.ข้อมูลติดต่อ].filter(Boolean).join(" | ")}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">-</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                  {filteredRows.length > 100 && (
                    <div className="text-center text-[10px] text-slate-500 font-bold py-1">
                      (แสดงตัวอย่าง 100 รายการแรก จากทั้งหมด {filteredRows.length} รายการ)
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="bg-slate-100 px-6 py-4 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-3">
            <div className="text-xs text-slate-500 font-medium">
              {parsedRows.length > 0 ? (
                <span className="flex items-center gap-1.5 text-emerald-700 font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>พร้อมนำเข้าข้อมูลร้านค้า {parsedRows.length} รายการ</span>
                </span>
              ) : (
                <span>กรุณาอัปโหลดหรือเลือกชุดข้อมูลร้านค้าคู่ค้าเพื่อเริ่มการนำเข้า</span>
              )}
            </div>

            <div className="flex items-center space-x-2.5 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={handleClose}
                disabled={importing}
                className="px-4 py-2.5 rounded-xl border border-slate-300 font-bold text-slate-700 hover:bg-slate-200 transition cursor-pointer text-xs"
              >
                ยกเลิก
              </button>

              <button
                type="button"
                onClick={handleExecuteImport}
                disabled={parsedRows.length === 0 || importing}
                className="bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-black px-6 py-2.5 rounded-xl text-xs flex items-center space-x-2 transition cursor-pointer shadow-md"
              >
                {importing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>กำลังบันทึกข้อมูล...</span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="w-4 h-4" />
                    <span>ยืนยันนำเข้าข้อมูลร้านค้า ({parsedRows.length})</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    )}
  </AnimatePresence>
);
}
