/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from "react";
import { Camera, X, RefreshCw, Upload, CheckCircle2, AlertCircle, Gauge, RotateCcw, Sparkles } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface MileageGaugeCameraModalProps {
  show: boolean;
  onClose: () => void;
  onCaptureSuccess: (photoDataUrl: string) => void;
  title?: string;
  subtitle?: string;
}

export default function MileageGaugeCameraModal({
  show,
  onClose,
  onCaptureSuccess,
  title = "ถ่ายภาพเรือนไมล์ / หน้าปัดวัดระยะทาง",
  subtitle = "ถ่ายรูปหน้าปัดเรือนไมล์หรือชั่วโมงการทำงานของยานพาหนะ/เครื่องจักร ณ เวลาเติมน้ำมัน",
}: MileageGaugeCameraModalProps) {
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsStreaming(false);
  };

  const startCamera = async (deviceId?: string) => {
    stopStream();
    setErrorMsg(null);

    try {
      const constraints: MediaStreamConstraints = {
        video: deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
          : { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setIsStreaming(true);
      }

      // Enumerate cameras if not done yet
      if (navigator.mediaDevices.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = devices.filter((d) => d.kind === "videoinput");
        setCameras(videoDevices);

        if (!deviceId && videoDevices.length > 0) {
          const currentTrack = stream.getVideoTracks()[0];
          const settings = currentTrack.getSettings ? currentTrack.getSettings() : null;
          if (settings && settings.deviceId) {
            setSelectedDeviceId(settings.deviceId);
          }
        }
      }
    } catch (err: any) {
      console.warn("Error starting video stream:", err);
      setIsStreaming(false);
      setErrorMsg(
        "ไม่สามารถเปิดกล้องถ่ายรูปได้ โปรดตรวจสอบการอนุญาตใช้งานกล้องบนเว็บบราวเซอร์ หรือใช้วิธีแนบไฟล์ภาพถ่ายแทน"
      );
    }
  };

  useEffect(() => {
    if (show) {
      setCapturedImage(null);
      setErrorMsg(null);
      startCamera();
    } else {
      stopStream();
    }

    return () => {
      stopStream();
    };
  }, [show]);

  const handleCameraSwitch = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const devId = e.target.value;
    setSelectedDeviceId(devId);
    setCapturedImage(null);
    if (devId) {
      startCamera(devId);
    }
  };

  const handleTakeSnap = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current || document.createElement("canvas");
    canvasRef.current = canvas;

    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
    setCapturedImage(dataUrl);
    stopStream();
  };

  const handleConfirmImage = () => {
    if (!capturedImage) return;
    onCaptureSuccess(capturedImage);
    onClose();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (result) {
        setCapturedImage(result);
        stopStream();
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="mileage-camera-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
        >
          <motion.div
            key="mileage-camera-modal-card"
            initial={{ opacity: 0, scale: 0.92, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 20 }}
            transition={{ duration: 0.2 }}
            className="bg-white border border-slate-200 shadow-2xl w-full max-w-lg rounded-3xl overflow-hidden flex flex-col"
          >
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-slate-900 via-amber-950 to-slate-900 text-white px-5 py-4 flex justify-between items-center border-b border-amber-500/20">
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="p-2 bg-amber-500/20 border border-amber-400/30 rounded-xl text-amber-400">
                  <Gauge className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-black text-white leading-tight truncate">{title}</h3>
                  <p className="text-[11px] text-amber-200/80 font-medium truncate">{subtitle}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopStream();
                  onClose();
                }}
                className="text-amber-100/70 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition cursor-pointer"
                aria-label="ปิด"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 space-y-4">
              {/* Camera Selector */}
              {cameras.length > 1 && !capturedImage && (
                <div className="flex items-center justify-between gap-2 bg-slate-50 p-2.5 rounded-2xl border border-slate-200">
                  <span className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                    <Camera className="w-4 h-4 text-amber-600" />
                    สลับกล้อง:
                  </span>
                  <select
                    value={selectedDeviceId}
                    onChange={handleCameraSwitch}
                    className="bg-white border border-slate-200 text-xs font-bold text-slate-800 rounded-xl px-2.5 py-1.5 focus:ring-2 focus:ring-amber-500 cursor-pointer max-w-[200px] truncate"
                  >
                    {cameras.map((c, idx) => (
                      <option key={`gauge-cam-${c.deviceId || idx}-${idx}`} value={c.deviceId}>
                        {c.label || `กล้อง (${c.deviceId.slice(0, 6)})`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Viewport Box */}
              <div className="relative bg-slate-950 rounded-2xl overflow-hidden min-h-[300px] max-h-[420px] flex items-center justify-center border-2 border-slate-800 shadow-inner">
                {!capturedImage ? (
                  <>
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover max-h-[380px]"
                    />

                    {/* Gauge Alignment Overlay Guide */}
                    {isStreaming && (
                      <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-4">
                        <div className="w-64 h-40 border-2 border-amber-400/90 rounded-2xl relative shadow-[0_0_25px_rgba(245,158,11,0.4)] flex flex-col items-center justify-between p-3 bg-amber-950/10 backdrop-blur-[1px]">
                          <div className="absolute -top-1 -left-1 w-5 h-5 border-t-4 border-l-4 border-amber-400 rounded-tl-lg" />
                          <div className="absolute -top-1 -right-1 w-5 h-5 border-t-4 border-r-4 border-amber-400 rounded-tr-lg" />
                          <div className="absolute -bottom-1 -left-1 w-5 h-5 border-b-4 border-l-4 border-amber-400 rounded-bl-lg" />
                          <div className="absolute -bottom-1 -right-1 w-5 h-5 border-b-4 border-r-4 border-amber-400 rounded-br-lg" />

                          <div className="flex items-center space-x-1.5 bg-slate-900/80 px-2.5 py-1 rounded-full border border-amber-400/40 text-[10px] text-amber-300 font-bold">
                            <Gauge className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
                            <span>กรอบวางตำแหน่งเรือนไมล์/หน้าปัด</span>
                          </div>

                          <div className="text-[10px] text-slate-200 font-medium bg-slate-950/70 px-2 py-0.5 rounded-md">
                            กม. / ชั่วโมงการทำงาน
                          </div>
                        </div>
                      </div>
                    )}

                    {!isStreaming && !errorMsg && (
                      <div className="text-center p-6 space-y-2">
                        <Camera className="w-10 h-10 text-amber-500 mx-auto animate-pulse" />
                        <p className="text-xs text-slate-300 font-bold">กำลังเชื่อมต่อกล้องถ่ายรูป...</p>
                      </div>
                    )}
                  </>
                ) : (
                  /* Captured Preview Frame */
                  <div className="relative w-full h-full flex items-center justify-center bg-slate-900">
                    <img
                      src={capturedImage}
                      alt="รูปถ่ายเรือนไมล์"
                      referrerPolicy="no-referrer"
                      className="max-h-[380px] w-full object-contain"
                    />
                    <div className="absolute top-3 left-3 bg-emerald-500 text-slate-950 text-[10px] font-black px-2.5 py-1 rounded-full flex items-center space-x-1 shadow-lg">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>บันทึกภาพถ่ายเรือนไมล์แล้ว</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Error Message */}
              {errorMsg && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl flex items-start space-x-2 text-rose-700 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                  <div>
                    <span className="font-bold block">ไม่สามารถใช้งานกล้องสดได้</span>
                    <span>{errorMsg}</span>
                  </div>
                </div>
              )}

              {/* Shutter / Action Controls */}
              {!capturedImage ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={handleTakeSnap}
                      disabled={!isStreaming}
                      className="w-full sm:w-auto flex-1 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 disabled:opacity-50 text-slate-950 font-black py-3 px-6 rounded-2xl shadow-lg flex items-center justify-center space-x-2 transition cursor-pointer active:scale-98"
                    >
                      <Camera className="w-5 h-5 text-slate-950" />
                      <span className="text-sm">กดถ่ายรูปเรือนไมล์</span>
                    </button>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-xs font-bold text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 px-3.5 py-2 rounded-xl flex items-center space-x-1.5 transition cursor-pointer"
                    >
                      <Upload className="w-4 h-4 text-slate-500" />
                      <span>เลือกภาพจากอัลบั้ม / แกลเลอรี</span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={handleFileUpload}
                    />

                    {selectedDeviceId && !isStreaming && (
                      <button
                        type="button"
                        onClick={() => startCamera(selectedDeviceId)}
                        className="text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-3 py-2 rounded-xl flex items-center space-x-1 transition cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>ลองเปิดกล้องใหม่</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                /* Retake or Confirm Action buttons */
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCapturedImage(null);
                      startCamera(selectedDeviceId);
                    }}
                    className="w-full text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 py-3 rounded-xl flex items-center justify-center space-x-1.5 transition cursor-pointer active:scale-98"
                  >
                    <RotateCcw className="w-4 h-4 text-slate-500" />
                    <span>ถ่ายรูปใหม่</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleConfirmImage}
                    className="w-full text-xs font-black text-slate-950 bg-amber-500 hover:bg-amber-600 border border-amber-400 py-3 rounded-xl shadow-md flex items-center justify-center space-x-1.5 transition cursor-pointer active:scale-98"
                  >
                    <CheckCircle2 className="w-4 h-4 text-slate-950" />
                    <span>ใช้รูปนี้สำหรับใบบันทึก</span>
                  </button>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="bg-slate-50 p-4 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  stopStream();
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
