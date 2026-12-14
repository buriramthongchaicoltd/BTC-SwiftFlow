import React, { useRef, useState, useEffect } from 'react';
import { UploadCloud, Paperclip, X, Eye, HardDrive, CheckCircle2, Loader2, ExternalLink, AlertCircle, Camera } from 'lucide-react';
import { DisbursementAttachment } from '../types';
import { CameraCaptureModal } from './CameraCaptureModal';
import { uploadFileToDrive, deleteFileFromDrive } from '../services/googleDriveService';
import { normalizeToIsoYmd } from '../services/btcFlowWorkspaceService';
import {
  extractDriveFileId,
  normalizeGoogleDriveImageUrl,
  prepareImageBlobForDriveUpload,
  toDrivePdfPreviewUrl,
  toDriveViewerUrl
} from '../utils/imageUtils';

interface FileUploadZoneProps {
  attachments: DisbursementAttachment[];
  onChange: (attachments: DisbursementAttachment[]) => void;
  docNo?: string;
  projectName?: string;
  billDate?: string;
  onSessionDriveIdsChange?: (fileIds: string[]) => void;
}

export function FileUploadZone({
  attachments,
  onChange,
  docNo,
  projectName,
  billDate,
  onSessionDriveIdsChange
}: FileUploadZoneProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const latestAttachmentsRef = useRef<DisbursementAttachment[]>(attachments);
  latestAttachmentsRef.current = attachments;
  const sessionDriveIdsRef = useRef<Set<string>>(new Set());

  const [isDragging, setIsDragging] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<DisbursementAttachment | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isUploadingToDrive, setIsUploadingToDrive] = useState(false);
  const [uploadStatusMsg, setUploadStatusMsg] = useState<string | null>(null);
  const [uploadErrorMsg, setUploadErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!previewAttachment || isCameraOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        setPreviewAttachment(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [previewAttachment, isCameraOpen]);

  const syncSessionIds = () => {
    onSessionDriveIdsChange?.(Array.from(sessionDriveIdsRef.current));
  };

  const processFile = async (file: File, customName?: string) => {
    setUploadErrorMsg(null);
    const currentList = latestAttachmentsRef.current;
    if (currentList.length >= 10) {
      setUploadErrorMsg('สามารถแนบเอกสารได้สูงสุด 10 ไฟล์');
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setUploadErrorMsg(`ไฟล์ "${file.name}" มีขนาดเกิน 15 MB กรุณาย่อขนาดก่อนอัปโหลด`);
      return;
    }

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const attachmentType: 'pdf' | 'image' | 'document' = isPdf ? 'pdf' : file.type.startsWith('image/') ? 'image' : 'document';
    const ext = file.name.includes('.') ? file.name.split('.').pop() || 'png' : 'png';
    const originalName = customName ? `${customName}.${ext}` : file.name;
    const normalizedBillDate = normalizeToIsoYmd(billDate);
    const nextSequence = currentList.length + 1;

    try {
      setIsUploadingToDrive(true);
      setUploadStatusMsg(`กำลังบันทึก "${originalName}" ลงในระบบ...`);

      const prepared = file.type.startsWith('image/')
        ? await prepareImageBlobForDriveUpload(file, { maxWidth: 1800, maxHeight: 1800, maxBytes: 1.8 * 1024 * 1024 })
        : { blob: file, fileName: originalName, mimeType: file.type || 'application/octet-stream' };

      const uploadName = customName
        ? `${customName}.${prepared.fileName.split('.').pop() || ext}`
        : prepared.fileName;

      const driveResult = await uploadFileToDrive(
        prepared.blob,
        uploadName,
        docNo || 'DBM',
        projectName ? `โครงการ_${projectName.replace(/[^a-zA-Z0-9_\u0E00-\u0E7F-]/g, '_').substring(0, 30)}` : 'เอกสารแนบทั่วไป',
        normalizedBillDate,
        nextSequence,
        'attachment'
      );

      const isLocalFile = driveResult.fileId.startsWith('local_');
      const newAttachment: DisbursementAttachment = {
        id: `att_${isLocalFile ? 'local' : 'drive'}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        name: driveResult.standardName,
        url: driveResult.webViewLink,
        type: attachmentType,
        size: prepared.blob.size,
        uploadedAt: new Date().toISOString(),
        driveFileId: isLocalFile ? undefined : driveResult.fileId,
        storageProvider: isLocalFile ? 'local' : 'drive'
      };

      sessionDriveIdsRef.current.add(driveResult.fileId);
      syncSessionIds();

      const updatedList = [...latestAttachmentsRef.current, newAttachment];
      latestAttachmentsRef.current = updatedList;
      onChange(updatedList);

      setUploadStatusMsg(`แนบไฟล์สำเร็จ: ${driveResult.standardName}`);
      setTimeout(() => setUploadStatusMsg(null), 4000);
    } catch (err: any) {
      console.error('Attachment upload failed:', err);
      setUploadStatusMsg(null);
      setUploadErrorMsg(err?.message || 'แนบไฟล์ไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setIsUploadingToDrive(false);
    }
  };

  // Handle Clipboard Paste (Ctrl+V / Cmd+V)
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const clipboardItems = e.clipboardData?.items;
      if (!clipboardItems) return;

      for (let i = 0; i < clipboardItems.length; i++) {
        const item = clipboardItems[i];
        if (item.type.indexOf('image') !== -1) {
          const file = item.getAsFile();
          if (file) {
            processFile(file, `สลิป_หลักฐาน_${new Date().toLocaleTimeString('th-TH').replace(/:/g, '-')}`);
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [docNo, projectName, billDate]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = e.target.files ? Array.from<File>(e.target.files) : [];
    if (fileInputRef.current) fileInputRef.current.value = '';
    for (const file of files) {
      await processFile(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files: File[] = e.dataTransfer.files ? Array.from<File>(e.dataTransfer.files) : [];
    for (const file of files) {
      await processFile(file);
    }
  };

  const handleRemove = (id: string) => {
    const target = latestAttachmentsRef.current.find(a => a.id === id);
    const driveId = target?.driveFileId || extractDriveFileId(target?.url);

    // If this file was uploaded during the current unsaved session, delete it from Drive immediately.
    // Otherwise (already saved on an existing disbursement), let parent Save run cleanupOrphanedDriveAttachments so Cancel stays safe.
    if (driveId && sessionDriveIdsRef.current.has(driveId)) {
      sessionDriveIdsRef.current.delete(driveId);
      syncSessionIds();
      deleteFileFromDrive(driveId).catch(console.error);
      setUploadStatusMsg(`ลบไฟล์ "${target?.name}" ออกแล้ว`);
      setTimeout(() => setUploadStatusMsg(null), 3000);
    } else {
      setUploadStatusMsg(`นำ "${target?.name}" ออกแล้ว`);
      setTimeout(() => setUploadStatusMsg(null), 3000);
    }

    const updated = latestAttachmentsRef.current.filter(a => a.id !== id);
    latestAttachmentsRef.current = updated;
    onChange(updated);
  };

  const formatFileSize = (bytes?: number) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Paperclip className="w-4 h-4 text-[#005aa9]" />
          <span className="font-bold text-slate-800 text-xs">
            แนบเอกสารหลักฐาน / ใบเสนอราคา / ใบแจ้งหนี้ ({attachments.length} ไฟล์)
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-[#005aa9] text-[10px] font-bold border border-blue-200">
            <HardDrive className="w-3 h-3" /> จัดเก็บในเบราว์เซอร์ (Local)
          </span>
        </div>
        <span className="text-[10px] text-slate-500 font-medium hidden sm:inline">
          รองรับลากไฟล์ หรือกด <kbd className="px-1.5 py-0.5 bg-slate-200 text-slate-800 rounded font-mono font-bold">Ctrl+V</kbd> เพื่อวางรูป
        </span>
      </div>

      {uploadErrorMsg && (
        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{uploadErrorMsg}</span>
        </div>
      )}

      {uploadStatusMsg && (
        <div className="p-2 rounded-lg bg-blue-50 border border-blue-200 text-xs text-[#005aa9] font-medium flex items-center gap-2">
          {isUploadingToDrive ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
          <span>{uploadStatusMsg}</span>
        </div>
      )}

      {/* Dropzone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => !isUploadingToDrive && fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-all ${
          isDragging 
            ? 'border-[#005aa9] bg-blue-50/70 scale-[1.01]' 
            : 'border-slate-300 hover:border-slate-400 bg-white hover:bg-slate-50/50'
        } ${isUploadingToDrive ? 'opacity-60 cursor-not-allowed' : ''}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,application/pdf"
          onChange={handleFileSelect}
          className="hidden"
          disabled={isUploadingToDrive}
        />

        <div className="flex flex-col items-center justify-center gap-2 py-1">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#005aa9] flex items-center justify-center">
            {isUploadingToDrive ? <Loader2 className="w-5 h-5 animate-spin" /> : <UploadCloud className="w-5 h-5" />}
          </div>
          <div className="text-xs font-bold text-slate-700">
            {isUploadingToDrive ? 'กำลังบันทึกไฟล์...' : 'คลิกเพื่อเลือกไฟล์ หรือลากไฟล์มาวางที่นี่'}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
            <button
              type="button"
              disabled={isUploadingToDrive || attachments.length >= 10}
              onClick={e => {
                e.stopPropagation();
                if (!isUploadingToDrive) setIsCameraOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#005aa9] hover:bg-[#004887] text-white text-[11px] font-bold inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>ถ่ายรูปจากกล้อง</span>
            </button>
          </div>
          <div className="text-[10px] text-slate-400">
            ระบบจะตั้งชื่อไฟล์แนบอัตโนมัติตามเลขที่เอกสาร {docNo || ''} และบันทึกไว้ในเครื่อง
          </div>
        </div>
      </div>

      {/* Attachment List / Previews */}
      {attachments.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="flex items-center justify-between p-2 bg-white border border-slate-200 rounded-xl shadow-xs gap-2 group"
            >
              <div className="flex items-center gap-2 overflow-hidden flex-1 min-w-0">
                {att.type === 'image' ? (
                  <div className="w-8 h-8 rounded-lg bg-slate-100 overflow-hidden shrink-0 border border-slate-200 flex items-center justify-center">
                    <img
                      src={normalizeGoogleDriveImageUrl(att.url, 300)}
                      alt={att.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 shrink-0 flex items-center justify-center font-bold text-[10px]">
                    PDF
                  </div>
                )}
                <div className="overflow-hidden min-w-0">
                  <div className="text-xs font-bold text-slate-800 truncate" title={att.name}>
                    {att.name}
                  </div>
                  <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
                    <span>{formatFileSize(att.size)}</span>
                    {att.storageProvider === 'local' ? (
                      <span className="inline-flex items-center gap-0.5 text-[#005aa9] font-medium">
                        <HardDrive className="w-2.5 h-2.5" /> Local
                      </span>
                    ) : att.storageProvider === 'drive' ? (
                      <span className="inline-flex items-center gap-0.5 text-[#005aa9] font-medium">
                        <HardDrive className="w-2.5 h-2.5" /> Drive
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(att)}
                  className="p-1 text-slate-400 hover:text-blue-600 rounded-md hover:bg-blue-50 transition-colors cursor-pointer"
                  title="ดูตัวอย่าง"
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
                {att.url.startsWith('http') && (
                  <a
                    href={toDriveViewerUrl(att.url) || att.url}
                    target="_blank"
                    rel="noreferrer"
                    className="p-1 text-slate-400 hover:text-[#005aa9] rounded-md hover:bg-blue-50 transition-colors"
                    title="เปิดดูไฟล์ในหน้าต่างใหม่"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => handleRemove(att.id)}
                  className="p-1 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 transition-colors cursor-pointer"
                  title="ลบไฟล์แนบ"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Lightbox Preview Modal */}
      {previewAttachment && (
        <div
          className="fixed inset-0 z-60 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewAttachment(null)}
          role="dialog"
          aria-modal="true"
          aria-label="ดูตัวอย่างเอกสารแนบ"
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full p-4 space-y-3 max-h-[90vh] flex flex-col motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2 gap-2">
              <div className="font-bold text-slate-900 text-xs truncate">
                {previewAttachment.name}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {previewAttachment.url.startsWith('http') && (
                  <a
                    href={toDriveViewerUrl(previewAttachment.url) || previewAttachment.url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1.5 bg-blue-50 text-[#005aa9] rounded-md text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>เปิดไฟล์</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  aria-label="ปิดตัวอย่างเอกสาร"
                  className="w-8 h-8 flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto flex items-center justify-center bg-slate-50 rounded-xl p-2 min-h-[300px]">
              {previewAttachment.type === 'image' ? (
                <img
                  src={normalizeGoogleDriveImageUrl(previewAttachment.url, 1200)}
                  alt={previewAttachment.name}
                  referrerPolicy="no-referrer"
                  className="max-h-[70vh] object-contain rounded-lg shadow-md"
                />
              ) : (
                <iframe
                  src={toDrivePdfPreviewUrl(previewAttachment.url)}
                  title={previewAttachment.name}
                  className="w-full h-[60vh] rounded-lg border border-slate-200"
                />
              )}
            </div>
          </div>
        </div>
      )}
      <CameraCaptureModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        docNo={docNo}
        onCapture={async file => {
          await processFile(file);
        }}
      />
    </div>
  );
}

