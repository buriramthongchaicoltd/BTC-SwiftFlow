/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from "react";
import { QrCode, X, Copy, Check, Download, Printer } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import QRCode from "qrcode";

export interface QrItem {
  title: string;
  qrValue: string;
  subtitle?: string;
}

interface QrCodeModalProps {
  show: boolean;
  onClose: () => void;
  title: string;
  qrValue: string;
  subtitle?: string;
  batchItems?: QrItem[];
  categoryName?: string;
}

function escapeHtml(str: string): string {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function printBatchQrCodes(items: QrItem[], categoryName: string) {
  if (!items || items.length === 0) return;
  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    alert("ไม่สามารถเปิดหน้าพิมพ์ได้ โปรดอนุญาตป๊อปอัปสำหรับเว็บไซต์นี้");
    return;
  }

  try {
    const qrImageUrls = await Promise.all(
      items.map((item) => QRCode.toDataURL(item.qrValue, { width: 250, margin: 1 }))
    );
    if (printWindow.closed) return;

    const cardsHtml = items
      .map((item, index) => {
      return `
        <div class="card">
          <div class="card-title">${escapeHtml(item.title)}</div>
          ${item.subtitle ? `<div class="card-subtitle">${escapeHtml(item.subtitle)}</div>` : ""}
          <img class="qr-img" src="${qrImageUrls[index]}" alt="QR Code" />
          <div class="code-tag">${escapeHtml(item.qrValue)}</div>
        </div>
      `;
      })
      .join("");

    printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>พิมพ์ QR Code ทั้งหมด - ${categoryName}</title>
        <style>
          body {
            font-family: 'Sarabun', sans-serif;
            margin: 0;
            padding: 24px;
            background: #ffffff;
            color: #0f172a;
          }
          .header-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 20px;
            padding-bottom: 12px;
            border-bottom: 3px solid #002b66;
          }
          .header-title {
            font-size: 20px;
            font-weight: 800;
            color: #002b66;
          }
          .header-sub {
            font-size: 13px;
            font-weight: 600;
            color: #64748b;
          }
          .print-btn {
            background-color: #002b66;
            color: #ffffff;
            border: none;
            padding: 9px 20px;
            border-radius: 10px;
            font-size: 13px;
            font-weight: 700;
            cursor: pointer;
            box-shadow: 0 2px 6px rgba(0,0,0,0.15);
          }
          .grid-container {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 16px;
          }
          .card {
            border: 2px solid #cbd5e1;
            border-radius: 12px;
            padding: 14px 10px;
            text-align: center;
            box-sizing: border-box;
            background: #ffffff;
            page-break-inside: avoid;
            break-inside: avoid;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
          }
          .card-title {
            font-weight: 800;
            font-size: 14px;
            color: #002b66;
            margin-bottom: 2px;
            line-height: 1.2;
            word-break: break-word;
          }
          .card-subtitle {
            font-size: 11px;
            color: #475569;
            margin-bottom: 8px;
            word-break: break-word;
          }
          .qr-img {
            width: 150px;
            height: 150px;
            object-fit: contain;
          }
          .code-tag {
            font-family: monospace;
            font-size: 11px;
            font-weight: 700;
            margin-top: 8px;
            background: #f1f5f9;
            padding: 3px 8px;
            border-radius: 6px;
            border: 1px solid #e2e8f0;
            color: #334155;
          }
          @media print {
            body { padding: 0; }
            .no-print { display: none !important; }
            .grid-container {
              grid-template-columns: repeat(3, 1fr);
              gap: 12px;
            }
          }
        </style>
      </head>
      <body>
        <div class="header-bar no-print">
          <div>
            <div class="header-title">พิมพ์ QR Code ทั้งหมด — ${escapeHtml(categoryName)}</div>
            <div class="header-sub">จำนวนทั้งหมด ${items.length} รายการ</div>
          </div>
          <button class="print-btn" onclick="window.print()">🖨️ พิมพ์ป้าย QR ทั้งหมด</button>
        </div>
        <div class="grid-container">
          ${cardsHtml}
        </div>
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 600);
          }
        </script>
      </body>
    </html>
    `);
    printWindow.document.close();
  } catch (error) {
    printWindow.close();
    alert(error instanceof Error ? `สร้าง QR Code ไม่สำเร็จ: ${error.message}` : "สร้าง QR Code ไม่สำเร็จ");
  }
}

export default function QrCodeModal({
  show,
  onClose,
  title,
  qrValue,
  subtitle,
  batchItems = [],
  categoryName = "รายการทั้งหมด",
}: QrCodeModalProps) {
  const [copied, setCopied] = useState(false);
  const [qrImageUrl, setQrImageUrl] = useState("");
  const [qrError, setQrError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setQrImageUrl("");
    setQrError(null);
    if (!show || !qrValue) return;

    QRCode.toDataURL(qrValue, { width: 300, margin: 1 })
      .then((dataUrl) => {
        if (!cancelled) setQrImageUrl(dataUrl);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setQrError(error instanceof Error ? error.message : "สร้าง QR Code ไม่สำเร็จ");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [show, qrValue]);

  if (!show) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(qrValue);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!qrImageUrl) return;
    const link = document.createElement("a");
    link.href = qrImageUrl;
    link.download = `QR-${title.replace(/[^a-zA-Z0-9ก-๙]/g, "_")}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrintSingle = () => {
    printBatchQrCodes([{ title, qrValue, subtitle }], title);
  };

  const handlePrintBatch = () => {
    if (batchItems && batchItems.length > 0) {
      printBatchQrCodes(batchItems, categoryName);
    } else {
      handlePrintSingle();
    }
  };

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="qr-code-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            key="qr-code-modal-card"
            initial={{ opacity: 0, scale: 0.9, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 15 }}
          transition={{ duration: 0.2 }}
          className="bg-white border border-slate-200 shadow-2xl w-full max-w-sm rounded-3xl overflow-hidden flex flex-col"
        >
          {/* Header */}
          <div className="bg-slate-900 text-white px-5 py-4 flex justify-between items-center border-b border-slate-800">
            <div className="flex items-center space-x-2.5">
              <div className="p-1.5 bg-indigo-500/20 text-indigo-400 rounded-lg">
                <QrCode className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-black text-white">QR Code ประจำรายการ</h3>
            </div>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1 rounded-full transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 flex flex-col items-center text-center space-y-4">
            <div className="space-y-1">
              <h4 className="text-base font-black text-slate-900">{title}</h4>
              {subtitle && <p className="text-xs text-slate-500 font-medium">{subtitle}</p>}
            </div>

            {/* QR Code Container */}
            <div className="p-4 bg-slate-50 rounded-2xl border-2 border-indigo-100 shadow-sm relative group">
              {qrImageUrl ? (
                <img
                  src={qrImageUrl}
                  alt={`QR Code for ${title}`}
                  className="w-56 h-56 object-contain rounded-lg"
                />
              ) : (
                <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-500">
                  {qrError || "กำลังสร้าง QR Code..."}
                </div>
              )}
            </div>

            <div className="bg-slate-100 px-3 py-1.5 rounded-xl text-xs font-mono font-bold text-slate-700 max-w-full truncate border border-slate-200">
              {qrValue}
            </div>

            {/* Actions */}
            <div className="grid grid-cols-3 gap-2 w-full pt-2">
              <button
                type="button"
                onClick={handleCopy}
                className="flex flex-col items-center justify-center p-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-slate-700 text-[11px] font-bold transition cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600 mb-1" /> : <Copy className="w-4 h-4 text-slate-500 mb-1" />}
                <span>{copied ? "คัดลอกแล้ว" : "คัดลอก"}</span>
              </button>

              <button
                type="button"
                onClick={handleDownload}
                disabled={!qrImageUrl}
                className="flex flex-col items-center justify-center p-2.5 bg-indigo-50 hover:bg-indigo-100 border border-indigo-100 rounded-xl text-indigo-700 text-[11px] font-bold transition cursor-pointer"
              >
                <Download className="w-4 h-4 text-indigo-600 mb-1" />
                <span>ดาวน์โหลด</span>
              </button>

              <button
                type="button"
                onClick={handlePrintSingle}
                className="flex flex-col items-center justify-center p-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-xl text-white text-[11px] font-bold transition cursor-pointer"
              >
                <Printer className="w-4 h-4 text-amber-400 mb-1" />
                <span>พิมพ์ป้ายนี้</span>
              </button>
            </div>

            {batchItems.length > 1 && (
              <button
                type="button"
                onClick={handlePrintBatch}
                className="w-full mt-2 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl shadow-md transition flex items-center justify-center space-x-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-emerald-200" />
                <span>พิมพ์ QR Code ทั้งหมด ({batchItems.length} รายการ)</span>
              </button>
            )}
          </div>

          {/* Footer */}
          <div className="bg-slate-50 p-3 border-t border-slate-200 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="w-full text-xs font-bold text-slate-600 hover:text-slate-800 py-2 border border-slate-300 rounded-xl hover:bg-slate-100 transition cursor-pointer"
            >
              ปิดหน้าต่าง
            </button>
          </div>
        </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
