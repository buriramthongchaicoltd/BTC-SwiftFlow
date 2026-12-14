import React, { useRef, useState, useEffect } from 'react';
import {
  PenTool,
  RotateCcw,
  Check,
  UserCheck,
  X,
  ShieldCheck,
  FileText,
  CreditCard,
  AlertCircle,
  Sparkles
} from 'lucide-react';
import { useActiveUser } from '../services/userService';
import { exportCompactSignatureDataUrl } from '../utils/signatureUtils';

export interface SignatureActionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (signatureDataUrl: string) => void;
  title?: string;
  subtitle?: string;
  signerName: string;
  signerRole?: string;
  docNo?: string;
  docTitle?: string;
  amount?: number;
  actionType?: 'save' | 'approve' | 'review' | 'pay' | 'sign';
  confirmButtonText?: string;
  initialSignature?: string;
}

export function SignatureActionModal({
  isOpen,
  onClose,
  onConfirm,
  title = 'ยืนยันการลงนามเอกสาร (Electronic Signature)',
  subtitle = 'เลือกยืนยันใช้ลายเซ็นประจำตัวที่ตั้งค่าไว้ หรือเซ็นสดใหม่เฉพาะเอกสารนี้',
  signerName,
  signerRole = 'ผู้มีอำนาจลงนาม',
  docNo,
  docTitle,
  amount,
  actionType = 'sign',
  confirmButtonText,
  initialSignature = ''
}: SignatureActionModalProps) {
  const { currentUser } = useActiveUser();
  const lockedSignerName = currentUser?.name?.trim() || signerName?.trim() || 'ผู้มีอำนาจลงนาม';
  const savedProfileSignature = currentUser?.signatureUrl || '';
  const hasSavedProfileSignature = Boolean(savedProfileSignature);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [signMode, setSignMode] = useState<'saved' | 'live'>(() =>
    savedProfileSignature ? 'saved' : 'live'
  );
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [liveSignature, setLiveSignature] = useState<string>(initialSignature);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Reset mode when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setLiveSignature(initialSignature || '');
    setHasDrawn(Boolean(initialSignature));
    setSignMode(savedProfileSignature ? 'saved' : 'live');
  }, [isOpen, savedProfileSignature, initialSignature]);

  // Initialize drawing canvas when in 'live' mode
  useEffect(() => {
    if (!isOpen || signMode !== 'live') return;

    const timer = setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      canvas.width = rect.width * 2;
      canvas.height = rect.height * 2;
      ctx.scale(2, 2);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.8;

      if (liveSignature) {
        const img = new Image();
        img.onload = () => {
          ctx.drawImage(img, 0, 0, rect.width, rect.height);
          setHasDrawn(true);
        };
        img.src = liveSignature;
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        setHasDrawn(false);
      }
    }, 50);

    return () => clearTimeout(timer);
  }, [isOpen, signMode]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setIsDrawing(true);
    setHasDrawn(true);
    setErrorMsg(null);

    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    ctx.beginPath();
    ctx.moveTo(clientX - rect.left, clientY - rect.top);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if ('touches' in e) {
      e.preventDefault();
    }

    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    ctx.lineTo(clientX - rect.left, clientY - rect.top);
    ctx.stroke();
  };

  const stopDrawing = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    const canvas = canvasRef.current;
    if (canvas) {
      const compactUrl = exportCompactSignatureDataUrl(canvas);
      setLiveSignature(compactUrl);
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
    setLiveSignature('');
    setErrorMsg(null);
  };

  const handleConfirm = () => {
    try {
      setErrorMsg(null);

      if (signMode === 'saved') {
        if (!savedProfileSignature) {
          setErrorMsg('ยังไม่มีลายเซ็นประจำตัวในโปรไฟล์ กรุณาสลับไปเซ็นสดใหม่');
          setSignMode('live');
          return;
        }
        onConfirm(savedProfileSignature);
        onClose();
        return;
      }

      if (!hasDrawn && !liveSignature) {
        setErrorMsg('กรุณาเซ็นลายมือชื่อสดลงในกรอบก่อนกดยืนยัน');
        return;
      }

      let finalUrl = liveSignature;
      if (!finalUrl && canvasRef.current) {
        finalUrl = exportCompactSignatureDataUrl(canvasRef.current);
      }
      if (!finalUrl) {
        setErrorMsg('ไม่สามารถสร้างไฟล์ลายเซ็นได้ กรุณาลองเซ็นใหม่อีกครั้ง');
        return;
      }

      onConfirm(finalUrl);
      onClose();
    } catch (err: any) {
      console.error('Signature confirmation error:', err);
      setErrorMsg(err?.message || 'เกิดข้อผิดพลาดในการยืนยันลายเซ็น');
    }
  };

  const getDefaultActionLabel = () => {
    switch (actionType) {
      case 'approve':
        return 'และอนุมัติ';
      case 'review':
        return 'และรับรอง';
      case 'pay':
        return 'และบันทึกจ่ายเงิน';
      case 'save':
        return 'และบันทึกเอกสาร';
      default:
        return '';
    }
  };

  const finalConfirmText =
    signMode === 'saved'
      ? `ยืนยันใช้ลายเซ็นประจำตัว${getDefaultActionLabel() ? ' ' + getDefaultActionLabel() : ''}`
      : confirmButtonText || `ยืนยันเซ็นสดใหม่${getDefaultActionLabel() ? ' ' + getDefaultActionLabel() : ''}`;

  const getHeaderIcon = () => {
    switch (actionType) {
      case 'approve':
      case 'review':
        return <ShieldCheck className="w-5 h-5 text-emerald-600" />;
      case 'pay':
        return <CreditCard className="w-5 h-5 text-blue-600" />;
      default:
        return <PenTool className="w-5 h-5 text-[#005aa9]" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-70 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="signature-action-modal-title"
    >
      <div
        className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-linear-to-r from-slate-50 via-blue-50/40 to-slate-50 border-b border-slate-200 px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 shadow-xs flex items-center justify-center shrink-0">
              {getHeaderIcon()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 id="signature-action-modal-title" className="text-sm font-bold text-slate-900">{title}</h3>
                {docNo && (
                  <span className="px-2 py-0.5 bg-blue-100 text-blue-800 text-[10px] font-bold rounded-md font-mono">
                    {docNo}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 space-y-4 text-xs">
          {/* Summary Details Strip */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <span className="text-[10.5px] text-slate-500 block">ผู้ลงนาม (Signer)</span>
                <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-[#005aa9]" />
                  <span>{lockedSignerName}</span>
                  <span className="text-[10px] font-normal text-slate-500">({signerRole})</span>
                </span>
              </div>
              {amount !== undefined && amount > 0 && (
                <div className="text-right">
                  <span className="text-[10.5px] text-slate-500 block">ยอดเงินที่เกี่ยวข้อง</span>
                  <span className="font-black text-emerald-700 text-sm font-mono">
                    {amount.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท
                  </span>
                </div>
              )}
            </div>

            {docTitle && (
              <div className="pt-1.5 border-t border-slate-200/70 text-[11px] text-slate-600 truncate flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">{docTitle}</span>
              </div>
            )}
          </div>

          {/* 2-Mode Switcher: Saved Personal Signature vs Fresh Live Sign */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl border border-slate-200">
            <button
              type="button"
              disabled={!hasSavedProfileSignature}
              onClick={() => {
                setSignMode('saved');
                setErrorMsg(null);
              }}
              className={`py-2 px-3 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition-all ${
                !hasSavedProfileSignature
                  ? 'text-slate-400 cursor-not-allowed opacity-60'
                  : signMode === 'saved'
                  ? 'bg-white text-[#005aa9] shadow-xs border border-blue-200 cursor-pointer'
                  : 'text-slate-600 hover:text-slate-900 cursor-pointer'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>ใช้ลายเซ็นประจำตัว</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSignMode('live');
                setErrorMsg(null);
              }}
              className={`py-2 px-3 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                signMode === 'live'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-300'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>เซ็นสดใหม่</span>
            </button>
          </div>

          {errorMsg && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-[11px] font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Mode A: Saved Personal Signature Preview */}
          {signMode === 'saved' && hasSavedProfileSignature && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700 flex items-center gap-1.5 text-xs">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>ลายเซ็นอิเล็กทรอนิกส์ประจำตัว ({currentUser?.name})</span>
                </span>
                <span className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-semibold">
                  พร้อมยืนยันลงนาม
                </span>
              </div>

              <div className="bg-white border-2 border-emerald-200 rounded-xl p-4 flex flex-col items-center justify-center min-h-[152px] relative shadow-inner">
                <img
                  src={savedProfileSignature}
                  alt="Saved Personal Signature"
                  className="max-h-24 max-w-full object-contain"
                />
                <div className="w-3/4 border-b border-slate-200 mt-2" />
                <div className="text-[10.5px] text-slate-500 mt-1.5">
                  ({lockedSignerName})
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-[11px] text-slate-600 bg-blue-50/70 border border-blue-100 rounded-lg px-3 py-2">
                <Check className="w-3.5 h-3.5 text-[#005aa9] shrink-0" />
                <span>กดปุ่มยืนยันด้านล่างเพื่อประทับลายเซ็นประจำตัวลงในเอกสารฉบับนี้ทันที</span>
              </div>
            </div>
          )}

          {/* Mode B: Live Draw Canvas */}
          {signMode === 'live' && (
            <div className="space-y-2">
              {!hasSavedProfileSignature && (
                <div className="p-2.5 bg-amber-50/80 border border-amber-200 rounded-lg text-[11px] text-amber-900">
                  บัญชีนี้ยังไม่ได้วาด <strong>ลายเซ็นประจำตัว</strong> ไว้ในหน้า <strong>โปรไฟล์ผู้ใช้งาน</strong> — กรุณาเซ็นสดด้านล่าง หรือไปตั้งค่าที่โปรไฟล์มุมขวาบนเพื่อใช้ยืนยันได้ทันทีในครั้งถัดไป
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700 flex items-center gap-1.5 text-xs">
                  <PenTool className="w-3.5 h-3.5 text-[#005aa9]" />
                  <span>เซ็นสดใหม่เฉพาะเอกสารนี้</span>
                </span>

                <button
                  type="button"
                  onClick={clearCanvas}
                  className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>ล้างช่องเซ็น</span>
                </button>
              </div>

              <div className="relative bg-white border-2 border-dashed border-blue-300 rounded-xl overflow-hidden touch-none group shadow-inner">
                <canvas
                  ref={canvasRef}
                  onMouseDown={startDrawing}
                  onMouseMove={draw}
                  onMouseUp={stopDrawing}
                  onMouseLeave={stopDrawing}
                  onTouchStart={startDrawing}
                  onTouchMove={draw}
                  onTouchEnd={stopDrawing}
                  className="w-full h-40 cursor-crosshair bg-white"
                />

                <div className="absolute left-6 right-6 bottom-8 border-b border-slate-200/80 pointer-events-none" />

                {!hasDrawn && !liveSignature && (
                  <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center text-slate-400 gap-1.5 p-4 text-center">
                    <PenTool className="w-6 h-6 opacity-40 text-[#005aa9]" />
                    <span className="text-xs font-bold text-slate-600">
                      ใช้ปากกาสไตลัส นิ้วมือ หรือเมาส์ เซ็นสดในกรอบนี้
                    </span>
                  </div>
                )}

                <div className="absolute bottom-1 right-2 pointer-events-none text-[8.5px] text-slate-300 font-mono tracking-wider">
                  LIVE HANDWRITTEN SIGNATURE
                </div>
              </div>

              {hasDrawn || liveSignature ? (
                <div className="flex items-center gap-1.5 text-[10.5px] text-emerald-700 font-medium">
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>ตรวจพบลายมือชื่อสดเรียบร้อยแล้ว พร้อมประทับลงในเอกสาร</span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-[10.5px] text-amber-700 font-medium">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>กรุณาเซ็นลายมือชื่อสดให้เรียบร้อยก่อนกดยืนยัน</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 min-h-[36px] text-slate-600 hover:bg-slate-200 rounded-xl font-bold text-xs cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/50"
          >
            ยกเลิก
          </button>

          <button
            type="button"
            onClick={handleConfirm}
            className={`px-5 py-2 min-h-[38px] rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md transition-all cursor-pointer hover:scale-[1.01] focus-visible:outline-none focus-visible:ring-2 ${
              actionType === 'approve'
                ? 'bg-[#009540] hover:bg-[#007e36] text-white shadow-emerald-700/20 focus-visible:ring-emerald-500/50'
                : 'bg-[#005aa9] hover:bg-[#004887] text-white shadow-blue-700/20 focus-visible:ring-[#005aa9]/50'
            }`}
          >
            <Check className="w-4 h-4" />
            <span>{finalConfirmText}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default SignatureActionModal;
