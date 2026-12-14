import React, { useRef, useState } from 'react';
import { Download, ImagePlus, RotateCw, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { useResolvedMediaUrl } from '../hooks/useResolvedMediaUrl';

interface ImagePreviewPaneProps {
  dataUrl?: string;
  fileName?: string;
  onChange: (dataUrl: string | undefined, fileName: string | undefined) => void;
  readOnly?: boolean;
  emptyTitle?: string;
  emptyHelp?: string;
}

export const ImagePreviewPane: React.FC<ImagePreviewPaneProps> = ({
  dataUrl,
  fileName,
  onChange,
  readOnly = false,
  emptyTitle = 'คลิกเลือก หรือลากรูปใบส่งของมาวาง',
  emptyHelp = 'รองรับ JPG, PNG, WEBP ไม่เกิน 15 MB (บีบอัดอัตโนมัติ)',
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const { resolvedUrl, isLoading: mediaLoading, error: mediaError } = useResolvedMediaUrl(dataUrl);

  const compressFile = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      img.onload = () => {
        try {
          const maxDim = 1280;
          const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('ไม่สามารถประมวลผล Canvas ได้');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const result = canvas.toDataURL('image/jpeg', 0.72);
          URL.revokeObjectURL(objUrl);
          resolve(result);
        } catch (err) {
          URL.revokeObjectURL(objUrl);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้'));
      };
      img.src = objUrl;
    });

  const processFile = async (file: File) => {
    if (readOnly) return;
    setErrorMsg('');
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      setErrorMsg('รองรับเฉพาะไฟล์ JPG, PNG หรือ WEBP');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg('ไฟล์รูปต้องมีขนาดไม่เกิน 15 MB');
      return;
    }
    setIsBusy(true);
    try {
      const compressed = await compressFile(file);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      onChange(compressed, file.name);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'เตรียมรูปภาพไม่สำเร็จ');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRotate = async () => {
    if (readOnly || !resolvedUrl || isBusy) return;
    setIsBusy(true);
    setErrorMsg('');
    try {
      const rotated = await new Promise<string>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = img.height;
          canvas.height = img.width;
          const ctx = canvas.getContext('2d');
          if (!ctx) return reject(new Error('Canvas error'));
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.translate(canvas.width / 2, canvas.height / 2);
          ctx.rotate(Math.PI / 2);
          ctx.drawImage(img, -img.width / 2, -img.height / 2);
          resolve(canvas.toDataURL('image/jpeg', 0.72));
        };
        img.onerror = () => reject(new Error('หมุนรูปไม่สำเร็จ'));
        img.src = resolvedUrl;
      });
      onChange(rotated, fileName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'หมุนรูปไม่สำเร็จ');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDownload = () => {
    if (!resolvedUrl) return;
    const link = document.createElement('a');
    link.href = resolvedUrl;
    link.download = fileName || 'document-attachment.jpg';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex flex-col h-full min-h-[280px] bg-slate-100 border border-slate-200 rounded-lg p-3 gap-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) processFile(f);
        }}
      />

      <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-md px-3 py-1.5">
        <div className="flex items-center gap-2 min-w-0 text-xs text-slate-600">
          <span className="font-semibold text-slate-800 whitespace-nowrap">พรีวิวเอกสารแนบ</span>
          {fileName && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate font-mono text-[11px] text-slate-500 max-w-[160px]">
                {fileName}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {resolvedUrl && (
            <button
              type="button"
              onClick={handleDownload}
              title="ดาวน์โหลดไฟล์แนบ"
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>โหลด</span>
            </button>
          )}
          {!readOnly && (
            <>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={isBusy}
                className="px-2.5 py-1 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {dataUrl ? 'เปลี่ยนรูป' : 'เลือกไฟล์'}
              </button>
              <button
                type="button"
                onClick={handleRotate}
                disabled={!resolvedUrl || isBusy}
                title="หมุนภาพ 90 องศา"
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>หมุน</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                  onChange(undefined, undefined);
                }}
                disabled={!dataUrl || isBusy}
                title="ลบรูปแนบ"
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>ล้าง</span>
              </button>
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="px-3 py-1.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded">
          {errorMsg}
        </div>
      )}

      <div
        onClick={() => {
          if (!readOnly && !dataUrl && !isBusy) inputRef.current?.click();
        }}
        onDragOver={(e) => {
          if (readOnly) return;
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          if (readOnly) return;
          e.preventDefault();
          setIsDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) processFile(f);
        }}
        onWheel={(e) => {
          if (!dataUrl) return;
          e.preventDefault();
          setZoom((prev) => Math.min(3.5, Math.max(0.5, prev + (e.deltaY < 0 ? 0.15 : -0.15))));
        }}
        onMouseDown={(e) => {
          if (!dataUrl) return;
          setDragging(true);
          dragStart.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
        }}
        onMouseMove={(e) => {
          if (!dragging) return;
          setPan({ x: e.clientX - dragStart.current.x, y: e.clientY - dragStart.current.y });
        }}
        onMouseUp={() => setDragging(false)}
        onMouseLeave={() => setDragging(false)}
        className={`relative flex-1 min-h-[220px] rounded-lg border-2 border-dashed bg-checkerboard flex items-center justify-center overflow-hidden select-none transition-colors ${
          isDragOver ? 'border-blue-500 bg-blue-50' : 'border-slate-300 hover:border-slate-400'
        } ${!dataUrl ? 'cursor-pointer' : dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
      >
        {dataUrl ? (
          resolvedUrl ? (
            <img
              src={resolvedUrl}
              alt="ภาพเอกสารแนบ"
              draggable={false}
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              }}
              className="max-w-full max-h-full object-contain transition-transform duration-75"
            />
          ) : (
            <div className="p-6 text-center text-xs text-slate-600">
              {mediaLoading
                ? 'กำลังโหลดไฟล์แนบ...'
                : mediaError || 'ไม่สามารถแสดงภาพเอกสารได้'}
            </div>
          )
        ) : (
          <div className="flex flex-col items-center gap-2 p-6 text-center pointer-events-none">
            <div className="w-11 h-11 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-blue-700">
              <ImagePlus className="w-5 h-5" />
            </div>
            <p className="text-xs font-semibold text-slate-700">{emptyTitle}</p>
            <p className="text-[11px] text-slate-500">{emptyHelp}</p>
          </div>
        )}

        {isBusy && (
          <div className="absolute inset-0 bg-white/85 flex items-center justify-center text-xs font-medium text-slate-700">
            กำลังประมวลผลภาพ...
          </div>
        )}
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
        <span>ลากภาพเพื่อเลื่อนตำแหน่ง · Scroll เพื่อซูม</span>
        <div className="flex items-center gap-2 font-mono tabular-nums">
          <button
            type="button"
            disabled={!dataUrl}
            onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
            className="p-0.5 hover:text-slate-900 disabled:opacity-40"
            aria-label="ย่อภาพ"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span>{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            disabled={!dataUrl}
            onClick={() => setZoom((z) => Math.min(3.5, z + 0.25))}
            className="p-0.5 hover:text-slate-900 disabled:opacity-40"
            aria-label="ขยายภาพ"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
