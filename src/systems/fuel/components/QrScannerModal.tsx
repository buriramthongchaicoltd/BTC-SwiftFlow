/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { Camera, X, RefreshCw, Upload, CheckCircle2, AlertCircle, Scan, Sparkles } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface QrScannerModalProps {
  show: boolean;
  onClose: () => void;
  onScanSuccess: (decodedText: string) => void;
  title?: string;
  subtitle?: string;
}

export default function QrScannerModal({
  show,
  onClose,
  onScanSuccess,
  title = "สแกน QR Code ถังเก็บ / ทะเบียนรถ",
  subtitle = "นำกล้องส่องที่ QR Code ของถังคลัง หรือ ทะเบียนรถยนต์/เครื่องจักร เพื่อดึงข้อมูลอัตโนมัติ",
}: QrScannerModalProps) {
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
  const [isScanning, setIsScanning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scannedResult, setScannedResult] = useState<string | null>(null);
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const elementId = "qr-reader-viewport";

  const stopScanning = async () => {
    if (html5QrCodeRef.current && html5QrCodeRef.current.isScanning) {
      try {
        await html5QrCodeRef.current.stop();
        html5QrCodeRef.current.clear();
      } catch (err) {
        console.warn("Failed to stop html5Qrcode scanner:", err);
      }
    }
    setIsScanning(false);
  };

  const startScanningWithCamera = async (cameraId: string) => {
    setErrorMsg(null);
    setScannedResult(null);

    try {
      if (!html5QrCodeRef.current) {
        html5QrCodeRef.current = new Html5Qrcode(elementId);
      } else if (html5QrCodeRef.current.isScanning) {
        await html5QrCodeRef.current.stop();
      }

      setIsScanning(true);

      await html5QrCodeRef.current.start(
        cameraId,
        {
          fps: 10,
          qrbox: { width: 220, height: 220 },
          aspectRatio: 1.0,
        },
        (decodedText) => {
          setScannedResult(decodedText);
          stopScanning();
          onScanSuccess(decodedText);
        },
        (_errorMessage) => {
          // ignore frame scan errors
        }
      );
    } catch (err: any) {
      console.error("Error starting camera scan:", err);
      setIsScanning(false);
      setErrorMsg("ไม่สามารถเปิดกล้องได้ โปรดตรวจสอบการอนุญาตใช้งานกล้องถ่ายรูป หรือลองเลือกกล้องอื่น");
    }
  };

  useEffect(() => {
    if (show) {
      setErrorMsg(null);
      setScannedResult(null);

      // Fetch cameras
      Html5Qrcode.getCameras()
        .then((devices) => {
          if (devices && devices.length > 0) {
            setCameras(devices);
            // Prefer back camera if available
            const backCamera = devices.find(
              (d) => d.label.toLowerCase().includes("back") || d.label.toLowerCase().includes("rear") || d.label.toLowerCase().includes("environment")
            );
            const initialId = backCamera ? backCamera.id : devices[0].id;
            setSelectedCameraId(initialId);
            setTimeout(() => {
              startScanningWithCamera(initialId);
            }, 300);
          } else {
            setErrorMsg("ไม่พบกล้องถ่ายรูปในอุปกรณ์นี้ คุณสามารถใช้วิธีอัปโหลดภาพ QR Code แทนได้");
          }
        })
        .catch((err) => {
          console.warn("Error getting cameras:", err);
          setErrorMsg("ไม่สามารถเข้าถึงกล้องได้ หรือสิทธิ์ถูกปฏิเสธ ท่านสามารถใช้การอัปโหลดไฟล์ภาพ QR Code ได้");
        });
    } else {
      stopScanning();
    }

    return () => {
      stopScanning();
    };
  }, [show]);

  const handleCameraChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const camId = e.target.value;
    setSelectedCameraId(camId);
    if (camId) {
      startScanningWithCamera(camId);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMsg(null);
    try {
      await stopScanning();
      const html5Qr = new Html5Qrcode("qr-reader-file-temp");
      const result = await html5Qr.scanFile(file, true);
      setScannedResult(result);
      onScanSuccess(result);
    } catch (err) {
      console.error("Error scanning file:", err);
      setErrorMsg("ไม่พบ QR Code ในรูปภาพที่อัปโหลด กรุณาลองใช้รูปภาพอื่นที่มี QR Code ชัดเจน");
    }
  };

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="qr-scanner-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
        >
          <motion.div
            key="qr-scanner-modal-card"
            initial={{ opacity: 0, scale: 0.92, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 20 }}
            transition={{ duration: 0.2 }}
            className="bg-white border border-slate-200 shadow-2xl w-full max-w-lg rounded-3xl overflow-hidden flex flex-col"
          >
            {/* Modal Header */}
            <div className="bg-slate-900 text-white px-5 py-4 flex justify-between items-center border-b border-slate-800">
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="p-2 bg-indigo-600/30 border border-indigo-500/40 rounded-xl text-indigo-400">
                  <Scan className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white leading-tight truncate">{title}</h3>
                  <p className="text-[11px] text-slate-400 font-medium truncate">{subtitle}</p>
                </div>
              </div>
              <button
                onClick={() => {
                  stopScanning();
                  onClose();
                }}
                className="text-slate-400 hover:text-white p-1.5 rounded-full hover:bg-slate-800 transition cursor-pointer"
                aria-label="ปิด"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Camera Controls & Camera Viewport */}
            <div className="p-5 space-y-4">
              {cameras.length > 1 && (
                <div className="flex items-center justify-between gap-2 bg-slate-50 p-2.5 rounded-2xl border border-slate-200">
                  <span className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                    <Camera className="w-4 h-4 text-indigo-600" />
                    เลือกกล้อง:
                  </span>
                  <select
                    value={selectedCameraId}
                    onChange={handleCameraChange}
                    className="bg-white border border-slate-200 text-xs font-bold text-slate-800 rounded-xl px-2.5 py-1.5 focus:ring-2 focus:ring-indigo-500 cursor-pointer max-w-[200px] truncate"
                  >
                    {cameras.map((c, idx) => (
                      <option key={`cam-${c.id || idx}-${idx}`} value={c.id}>
                        {c.label || `กล้อง (${c.id.slice(0, 6)})`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Viewport Box */}
              <div className="relative bg-slate-900 rounded-2xl overflow-hidden min-h-[260px] flex items-center justify-center border-2 border-dashed border-indigo-200/50 shadow-inner">
                {/* Visual Viewport HTML Target */}
                <div id={elementId} className="w-full h-full max-w-[320px] max-h-[320px] mx-auto rounded-xl overflow-hidden" />

                {/* Hidden File Scanner Element */}
                <div id="qr-reader-file-temp" className="hidden" />

                {/* Success Overlay */}
                {scannedResult && (
                  <div className="absolute inset-0 bg-slate-900/90 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center space-y-3 z-20">
                    <CheckCircle2 className="w-12 h-12 text-emerald-400 animate-bounce" />
                    <div className="space-y-1">
                      <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider block">
                        สแกน QR Code สำเร็จ!
                      </span>
                      <p className="text-sm font-black text-white bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-700 font-mono break-all">
                        {scannedResult}
                      </p>
                    </div>
                  </div>
                )}

                {/* Scanning overlay helper frame when active */}
                {isScanning && !scannedResult && (
                  <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                    <div className="w-48 h-48 border-2 border-indigo-400/80 rounded-2xl relative shadow-[0_0_20px_rgba(99,102,241,0.3)]">
                      <div className="absolute -top-1 -left-1 w-4 h-4 border-t-4 border-l-4 border-indigo-500 rounded-tl-lg" />
                      <div className="absolute -top-1 -right-1 w-4 h-4 border-t-4 border-r-4 border-indigo-500 rounded-tr-lg" />
                      <div className="absolute -bottom-1 -left-1 w-4 h-4 border-b-4 border-l-4 border-indigo-500 rounded-bl-lg" />
                      <div className="absolute -bottom-1 -right-1 w-4 h-4 border-b-4 border-r-4 border-indigo-500 rounded-br-lg" />
                      <div className="w-full h-0.5 bg-indigo-500/80 shadow-[0_0_8px_#6366f1] animate-pulse relative top-1/2 -translate-y-1/2" />
                    </div>
                  </div>
                )}
              </div>

              {/* Error Message */}
              {errorMsg && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl flex items-start space-x-2 text-rose-700 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Alternative File Upload Option */}
              <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full sm:w-auto text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 px-3.5 py-2 rounded-xl flex items-center justify-center space-x-2 transition cursor-pointer"
                >
                  <Upload className="w-4 h-4 text-slate-500" />
                  <span>เลือกไฟล์ภาพ QR Code</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFileUpload}
                />

                {selectedCameraId && (
                  <button
                    type="button"
                    onClick={() => startScanningWithCamera(selectedCameraId)}
                    className="w-full sm:w-auto text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-100 px-3.5 py-2 rounded-xl flex items-center justify-center space-x-1.5 transition cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>เริ่มสแกนใหม่</span>
                  </button>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="bg-slate-50 p-4 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  stopScanning();
                  onClose();
                }}
                className="w-full sm:w-auto text-xs font-bold text-slate-600 hover:text-slate-800 border border-slate-300 px-5 py-2 rounded-xl hover:bg-slate-100 transition cursor-pointer"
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
