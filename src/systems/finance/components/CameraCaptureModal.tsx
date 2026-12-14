import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Camera, RefreshCw, X, Check, RotateCcw, AlertCircle, ImagePlus } from 'lucide-react';

interface CameraCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (file: File) => Promise<void> | void;
  docNo?: string;
}

export function CameraCaptureModal({
  isOpen,
  onClose,
  onCapture,
  docNo
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeFallbackInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [isStarting, setIsStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => {
        try {
          track.stop();
        } catch {
          // ignore track stop error
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async (mode: 'environment' | 'user') => {
    stopCameraStream();
    setCameraError(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('เบราว์เซอร์นี้ไม่รองรับการเปิดกล้องโดยตรง กรุณาใช้ปุ่ม "เปิดกล้องอุปกรณ์ / เลือกรูป" ด้านล่าง');
      return;
    }

    setIsStarting(true);
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 }
          },
          audio: false
        });
      } catch {
        // Fallback to any available video device if ideal constraints fail
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
    } catch (err: any) {
      const errName = err?.name || '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraError('ไม่ได้รับอนุญาตให้เข้าถึงกล้อง กรุณากดอนุญาตสิทธิ์กล้องในเบราว์เซอร์ หรือใช้ปุ่ม "เปิดกล้องอุปกรณ์ / เลือกรูป" ด้านล่าง');
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setCameraError('ไม่พบอุปกรณ์กล้องบนเครื่องนี้ กรุณาใช้ปุ่ม "เลือกรูปภาพ" หรือเสียบกล้องเว็บแคม');
      } else {
        setCameraError('ไม่สามารถเปิดกล้องได้ในขณะนี้ กรุณาลองใหม่หรือใช้ปุ่ม "เปิดกล้องอุปกรณ์ / เลือกรูป"');
      }
    } finally {
      setIsStarting(false);
    }
  }, [stopCameraStream]);

  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      if (capturedPreviewUrl) {
        URL.revokeObjectURL(capturedPreviewUrl);
      }
      setCapturedPreviewUrl(null);
      setCapturedBlob(null);
      setCameraError(null);
      setIsConfirming(false);
      return;
    }

    if (!capturedPreviewUrl) {
      startCamera(facingMode);
    }

    return () => {
      stopCameraStream();
    };
  }, [isOpen, facingMode, capturedPreviewUrl, startCamera, stopCameraStream]);

  useEffect(() => {
    return () => {
      if (capturedPreviewUrl) {
        URL.revokeObjectURL(capturedPreviewUrl);
      }
    };
  }, [capturedPreviewUrl]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isConfirming) {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, isConfirming, onClose]);

  if (!isOpen) return null;

  const handleTakePhoto = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth || !video.videoHeight) return;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      blob => {
        if (!blob) return;
        stopCameraStream();
        const previewUrl = URL.createObjectURL(blob);
        setCapturedBlob(blob);
        setCapturedPreviewUrl(previewUrl);
      },
      'image/jpeg',
      0.92
    );
  };

  const handleRetake = () => {
    if (capturedPreviewUrl) {
      URL.revokeObjectURL(capturedPreviewUrl);
    }
    setCapturedPreviewUrl(null);
    setCapturedBlob(null);
  };

  const handleConfirmPhoto = async () => {
    if (!capturedBlob || isConfirming) return;
    setIsConfirming(true);
    try {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const ss = String(now.getSeconds()).padStart(2, '0');
      const safeDoc = (docNo || 'DOC').replace(/[^a-zA-Z0-9_-]/g, '_');
      const fileName = `ภาพถ่าย_${safeDoc}_${hh}-${mm}-${ss}.jpg`;
      const file = new File([capturedBlob], fileName, { type: 'image/jpeg' });
      onClose();
      await onCapture(file);
    } finally {
      setIsConfirming(false);
    }
  };

  const handleNativeFallbackChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (nativeFallbackInputRef.current) nativeFallbackInputRef.current.value = '';
    if (!file) return;
    onClose();
    await onCapture(file);
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-capture-modal-title"
    >
      <div
        className="bg-white rounded-2xl max-w-xl w-full border border-slate-300 shadow-2xl overflow-hidden flex flex-col max-h-[92vh] motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#005aa9] text-white flex items-center justify-center shrink-0">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <h3 id="camera-capture-modal-title" className="text-xs font-bold text-slate-900">ถ่ายรูปเอกสารจากกล้อง</h3>
              <p className="text-[11px] text-slate-500">
                ถ่ายภาพใบเสร็จ ใบตั้งเบิกเซ็นสด หรือสลิป เพื่ออัปโหลดเข้า Drive ทันที
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดกล้อง"
            className="w-8 h-8 flex items-center justify-center text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-200/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Viewport / Preview */}
        <div className="p-4 bg-slate-950 flex-1 flex flex-col items-center justify-center min-h-[280px] relative overflow-hidden">
          {capturedPreviewUrl ? (
            <img
              src={capturedPreviewUrl}
              alt="Captured Document"
              className="max-h-[58vh] w-auto object-contain rounded-lg border border-slate-700"
            />
          ) : cameraError ? (
            <div className="text-center space-y-3 max-w-sm px-3">
              <div className="w-11 h-11 rounded-full bg-rose-500/20 text-rose-300 flex items-center justify-center mx-auto">
                <AlertCircle className="w-6 h-6" />
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{cameraError}</p>
              <button
                type="button"
                onClick={() => nativeFallbackInputRef.current?.click()}
                className="px-4 py-2 bg-[#005aa9] hover:bg-[#004887] text-white rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <ImagePlus className="w-4 h-4" />
                <span>เปิดกล้องอุปกรณ์ / เลือกรูป</span>
              </button>
            </div>
          ) : (
            <div className="relative w-full flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="max-h-[58vh] w-full object-contain rounded-lg bg-black"
              />
              {isStarting && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-white text-xs font-medium">
                  กำลังเปิดกล้อง...
                </div>
              )}
            </div>
          )}

          <canvas ref={canvasRef} className="hidden" />
          <input
            ref={nativeFallbackInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleNativeFallbackChange}
            className="hidden"
          />
        </div>

        {/* Footer Controls */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {capturedPreviewUrl ? (
            <>
              <button
                type="button"
                onClick={handleRetake}
                disabled={isConfirming}
                className="px-3.5 py-2 min-h-[36px] rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>ถ่ายใหม่</span>
              </button>
              <button
                type="button"
                onClick={handleConfirmPhoto}
                disabled={isConfirming}
                className="px-4 py-2 min-h-[36px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
              >
                <Check className="w-4 h-4" />
                <span>{isConfirming ? 'กำลังอัปโหลด...' : 'ใช้ภาพนี้และแนบไฟล์'}</span>
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFacingMode(prev => (prev === 'environment' ? 'user' : 'environment'))}
                  disabled={isStarting || Boolean(cameraError)}
                  className="px-3 py-2 min-h-[36px] rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>สลับกล้อง</span>
                </button>
                <button
                  type="button"
                  onClick={() => nativeFallbackInputRef.current?.click()}
                  className="px-3 py-2 min-h-[36px] rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/50"
                  title="เปิดแอปกล้องของมือถือหรือเลือกภาพ"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">กล้องอุปกรณ์</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleTakePhoto}
                disabled={isStarting || Boolean(cameraError)}
                className="px-5 py-2 min-h-[36px] rounded-xl bg-[#005aa9] hover:bg-[#004887] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/50"
              >
                <Camera className="w-4 h-4" />
                <span>ถ่ายภาพ</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
