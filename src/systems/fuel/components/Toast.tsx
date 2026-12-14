/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from "react";
import { X, CheckCircle, AlertOctagon, Info } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface ToastProps {
  show: boolean;
  title: string;
  desc: string;
  type: "success" | "error" | "info";
  duration?: number;
  onClose: () => void;
}

export default function Toast({ show, title, desc, type, duration = 6000, onClose }: ToastProps) {
  useEffect(() => {
    if (!show) return;

    const timer = setTimeout(() => {
      onClose();
    }, duration);

    return () => clearTimeout(timer);
  }, [show, duration, onClose]);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="toast-popup"
          initial={{ opacity: 0, y: -20, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -20, scale: 0.95 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          className="fixed top-6 right-6 z-[9999] p-4 rounded-2xl border flex items-center space-x-3.5 shadow-2xl max-w-sm bg-white overflow-hidden"
          style={{
            borderColor:
              type === "success"
                ? "#e2f8f0"
                : type === "info"
                ? "#e0f2fe"
                : "#fbebeb",
          }}
        >
          <div
            className={`p-2.5 rounded-xl shadow-sm flex items-center justify-center flex-shrink-0 text-white ${
              type === "success"
                ? "bg-emerald-500"
                : type === "info"
                ? "bg-sky-500"
                : "bg-rose-500"
            }`}
          >
            {type === "success" ? (
              <CheckCircle className="w-5 h-5" />
            ) : type === "info" ? (
              <Info className="w-5 h-5" />
            ) : (
              <AlertOctagon className="w-5 h-5" />
            )}
          </div>
          <div className="flex-grow min-w-0 pr-2">
            <h4 className="text-xs font-black text-slate-900 truncate">{title}</h4>
            <p className="text-[10px] text-slate-500 mt-0.5 font-medium leading-relaxed break-words">{desc}</p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg transition duration-150 flex-shrink-0 cursor-pointer"
            title="ปิดการแจ้งเตือน"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Auto-close Progress Bar Indicator */}
          <motion.div
            initial={{ width: "100%" }}
            animate={{ width: "0%" }}
            transition={{ duration: duration / 1000, ease: "linear" }}
            className={`absolute bottom-0 left-0 h-1 ${
              type === "success"
                ? "bg-emerald-400/80"
                : type === "info"
                ? "bg-sky-400/80"
                : "bg-rose-400/80"
            }`}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
