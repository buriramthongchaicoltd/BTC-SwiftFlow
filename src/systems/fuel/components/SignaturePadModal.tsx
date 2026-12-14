/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState, useEffect } from "react";
import { X, RotateCcw, Check, PenTool, Eraser } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface SignaturePadModalProps {
  show: boolean;
  title?: string;
  signatoryName?: string;
  initialSignature?: string;
  onClose: () => void;
  onSave: (signatureDataUrl: string) => void;
}

export default function SignaturePadModal({
  show,
  title = "ลงนามลายเซ็นดิจิทัลผ่านหน้าจอ (Digital Signature)",
  signatoryName = "",
  initialSignature = "",
  onClose,
  onSave,
}: SignaturePadModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isEmpty, setIsEmpty] = useState(true);
  const [history, setHistory] = useState<ImageData[]>([]);

  // Setup canvas size and scale for retina displays
  useEffect(() => {
    if (!show) return;

    const timer = setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const rect = canvas.parentElement?.getBoundingClientRect();
      const width = rect?.width || 500;
      const height = 220;

      const scale = window.devicePixelRatio || 1;
      canvas.width = width * scale;
      canvas.height = height * scale;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.scale(scale, scale);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#0f172a"; // Dark navy signature ink
        ctx.lineWidth = 3;

        // Fill background white
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);

        // Draw guideline dotted line
        ctx.beginPath();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 1;
        ctx.moveTo(30, height - 45);
        ctx.lineTo(width - 30, height - 45);
        ctx.stroke();

        // Reset stroke styles for drawing
        ctx.setLineDash([]);
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 3;

        // Save initial blank canvas state to history
        const initialState = ctx.getImageData(0, 0, canvas.width, canvas.height);
        setHistory([initialState]);

        // If there's an existing signature, draw it
        if (initialSignature) {
          const img = new Image();
          img.onload = () => {
            ctx.drawImage(img, 0, 0, width, height);
            setIsEmpty(false);
            const loadedState = ctx.getImageData(0, 0, canvas.width, canvas.height);
            setHistory([initialState, loadedState]);
          };
          img.src = initialSignature;
        } else {
          setIsEmpty(true);
        }
      }
    }, 50);

    return () => clearTimeout(timer);
  }, [show, initialSignature]);

  const getCoordinates = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };

    const rect = canvas.getBoundingClientRect();
    let clientX = 0;
    let clientY = 0;

    if ("touches" in e) {
      if (e.touches.length > 0) {
        clientX = e.touches[0].clientX;
        clientY = e.touches[0].clientY;
      }
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }

    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  };

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { x, y } = getCoordinates(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
    setIsEmpty(false);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    e.preventDefault();

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { x, y } = getCoordinates(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = (e?: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    if (e) e.preventDefault();

    setIsDrawing(false);

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.closePath();

    // Save state to history for Undo
    const currentState = ctx.getImageData(0, 0, canvas.width, canvas.height);
    setHistory((prev) => [...prev, currentState]);
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = canvas.style.width ? parseInt(canvas.style.width, 10) : canvas.width;
    const height = canvas.style.height ? parseInt(canvas.style.height, 10) : canvas.height;

    // Clear and fill white
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    // Redraw baseline dotted line
    ctx.beginPath();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1;
    ctx.moveTo(30, height - 45);
    ctx.lineTo(width - 30, height - 45);
    ctx.stroke();

    // Reset stroke style
    ctx.setLineDash([]);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 3;

    setIsEmpty(true);
    const blankState = ctx.getImageData(0, 0, canvas.width, canvas.height);
    setHistory([blankState]);
  };

  const handleUndo = () => {
    if (history.length <= 1) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const newHistory = [...history];
    newHistory.pop(); // Remove current state

    const previousState = newHistory[newHistory.length - 1];
    ctx.putImageData(previousState, 0, 0);

    setHistory(newHistory);
    if (newHistory.length <= 1) {
      setIsEmpty(true);
    }
  };

  const handleSave = () => {
    if (isEmpty) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dataUrl = canvas.toDataURL("image/png");
    onSave(dataUrl);
    onClose();
  };

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="signature-pad-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
        >
          <motion.div
            key="signature-pad-modal-card"
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ duration: 0.2 }}
            className="bg-white border border-slate-200 shadow-2xl w-full max-w-lg rounded-3xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="bg-slate-900 text-white px-5 py-3.5 flex justify-between items-center border-b border-slate-800">
              <div className="flex items-center space-x-2.5">
                <div className="p-1.5 bg-indigo-500/20 text-indigo-400 rounded-xl border border-indigo-400/30">
                  <PenTool className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white tracking-tight">{title}</h3>
                  <p className="text-[10px] text-slate-300">ลากนิ้วหรือปากกา Stylus บนหน้าจอสัมผัสเพื่อเซ็นชื่อ</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="text-slate-400 hover:text-white p-1 rounded-full transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Signatory Info */}
            {signatoryName && (
              <div className="bg-indigo-50/70 border-b border-indigo-100 px-5 py-2 flex items-center justify-between text-xs">
                <span className="text-slate-600 font-bold">ผู้ลงนาม:</span>
                <span className="font-black text-indigo-900">{signatoryName}</span>
              </div>
            )}

            {/* Canvas Container */}
            <div className="p-4 sm:p-5 flex flex-col items-center bg-slate-50">
              <div className="relative w-full border-2 border-slate-300 rounded-2xl overflow-hidden bg-white shadow-inner select-none touch-none">
                <canvas
                  ref={canvasRef}
                  onMouseDown={startDrawing}
                  onMouseMove={draw}
                  onMouseUp={stopDrawing}
                  onMouseLeave={stopDrawing}
                  onTouchStart={startDrawing}
                  onTouchMove={draw}
                  onTouchEnd={stopDrawing}
                  className="w-full cursor-crosshair block touch-none"
                />

                <div className="absolute bottom-2 left-4 text-[10px] text-slate-400 font-medium pointer-events-none flex items-center space-x-1">
                  <span>✕ ลายเซ็นบนเส้นประ</span>
                </div>
              </div>

              {/* Tools Bar */}
              <div className="flex items-center justify-between w-full mt-3 px-1">
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={history.length <= 1}
                    className="bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center space-x-1 transition cursor-pointer disabled:opacity-40"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-slate-600" />
                    <span>ย้อนกลับ</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClear}
                    disabled={isEmpty}
                    className="bg-white hover:bg-rose-50 border border-slate-300 text-rose-600 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center space-x-1 transition cursor-pointer disabled:opacity-40"
                  >
                    <Eraser className="w-3.5 h-3.5 text-rose-500" />
                    <span>ล้างกระดาน</span>
                  </button>
                </div>

                <span className="text-[10px] font-bold text-slate-400">
                  {isEmpty ? "กรุณาเซ็นชื่อในช่อง" : "✓ พร้อมบันทึก"}
                </span>
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="bg-white border-t border-slate-200 p-3 sm:p-4 flex items-center justify-end space-x-2">
              <button
                type="button"
                onClick={onClose}
                className="text-xs text-slate-600 hover:text-slate-800 border border-slate-300 px-4 py-2.5 rounded-xl font-bold cursor-pointer transition"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isEmpty}
                className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black px-5 py-2.5 rounded-xl shadow-md flex items-center space-x-1.5 transition cursor-pointer active:scale-95 disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>ยืนยันใช้ลายเซ็นนี้</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
