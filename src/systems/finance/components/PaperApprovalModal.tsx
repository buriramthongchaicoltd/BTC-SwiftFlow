import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AppUser, Disbursement, DisbursementAttachment } from '../types';
import {
  X, FileCheck2, ShieldCheck, AlertTriangle, Lock, Paperclip, Eye, ExternalLink, Info, Calendar, UserCheck, ChevronDown
} from 'lucide-react';
import { FileUploadZone } from './FileUploadZone';
import { formatThaiDateDisplay } from '../services/btcFlowWorkspaceService';
import { getActiveUserName, getStoredUsers, syncUsersFromWorkspace, useActiveUser } from '../services/userService';
import { deleteFileFromDrive } from '../services/googleDriveService';
import { normalizeGoogleDriveImageUrl, toDrivePdfPreviewUrl, toDriveViewerUrl } from '../utils/imageUtils';
import { formatSignerDisplay, stripActingSuffix } from '../utils/paymentUtils';
import { formatDisbursementItemsSummary } from '../utils/accounting';

export interface PaperApprovalSubmission {
  approverName: string;
  approverIsActing?: boolean;
  approverActualSigner?: string;
  paperApprovedDate: string; // YYYY-MM-DD
  reviewerName?: string;
  reviewerIsActing?: boolean;
  reviewerActualSigner?: string;
  notes?: string;
  recordedByOfficer: string;
  evidenceAttachments: DisbursementAttachment[];
}

interface PaperApprovalModalProps {
  isOpen: boolean;
  onClose: () => void;
  disbursement: Disbursement | null;
  onConfirmPaperApproval: (id: string, data: PaperApprovalSubmission) => Promise<void> | void;
}

const getTodayIsoYmd = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const hasActingSuffix = (name?: string) => /\(\s*แทน(?:\s+[^)]*)?\)\s*$/i.test(name || '');

export function PaperApprovalModal({
  isOpen,
  onClose,
  disbursement,
  onConfirmPaperApproval
}: PaperApprovalModalProps) {
  const { activeUserName } = useActiveUser();
  const officerName = (activeUserName || getActiveUserName()).trim();

  const [systemUsers, setSystemUsers] = useState<AppUser[]>(() => getStoredUsers());

  const [approverName, setApproverName] = useState('');
  const [approverIsActing, setApproverIsActing] = useState(false);

  const [paperApprovedDate, setPaperApprovedDate] = useState(getTodayIsoYmd);

  const [reviewerName, setReviewerName] = useState('');
  const [reviewerIsActing, setReviewerIsActing] = useState(false);

  const [notes, setNotes] = useState('');
  const [paperAttachments, setPaperAttachments] = useState<DisbursementAttachment[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<{ url: string; name?: string; isPdf?: boolean } | null>(null);

  const sessionDriveIdsRef = useRef<string[]>([]);

  useEffect(() => {
    const refresh = () => setSystemUsers(getStoredUsers());
    refresh();
    window.addEventListener('btc_users_updated', refresh);
    if (isOpen) {
      syncUsersFromWorkspace().then(list => {
        if (Array.isArray(list) && list.length > 0) setSystemUsers(list);
      }).catch(() => undefined);
    }
    return () => window.removeEventListener('btc_users_updated', refresh);
  }, [isOpen]);

  const activeUsers = useMemo(() => {
    const seen = new Set<string>();
    return systemUsers
      .filter(u => u.isActive !== false && u.approvalStatus !== 'rejected' && u.approvalStatus !== 'pending' && Boolean(u.name?.trim()))
      .filter(u => {
        const key = u.name.trim().toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }, [systemUsers]);

  const executiveUsers = useMemo(
    () => activeUsers.filter(u => u.role === 'admin' || u.role === 'manager'),
    [activeUsers]
  );

  const staffUsers = useMemo(
    () => activeUsers.filter(u => u.role !== 'admin' && u.role !== 'manager'),
    [activeUsers]
  );

  const allUserNameSet = useMemo(
    () => new Set(activeUsers.map(u => u.name.trim())),
    [activeUsers]
  );

  useEffect(() => {
    if (isOpen && disbursement) {
      const initApprover = stripActingSuffix(disbursement.approverName || '');
      const initReviewer = stripActingSuffix(disbursement.reviewerName || '');
      setApproverName(initApprover);
      setApproverIsActing(Boolean(disbursement.approverIsActing));

      setPaperApprovedDate(getTodayIsoYmd());

      setReviewerName(initReviewer);
      setReviewerIsActing(Boolean(disbursement.reviewerIsActing));

      setNotes('');
      setPaperAttachments([]);
      setFormError(null);
      setIsSubmitting(false);
      sessionDriveIdsRef.current = [];
    }
  }, [isOpen, disbursement?.id]);

  const handleCloseSafely = () => {
    // Clean up any unsaved uploaded Drive files if user cancels
    if (sessionDriveIdsRef.current.length > 0) {
      const idsToClean = [...sessionDriveIdsRef.current];
      sessionDriveIdsRef.current = [];
      idsToClean.forEach(fid => {
        deleteFileFromDrive(fid).catch(console.error);
      });
    }
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (previewAttachment) {
        setPreviewAttachment(null);
      } else if (!isSubmitting) {
        if (sessionDriveIdsRef.current.length > 0) {
          const idsToClean = [...sessionDriveIdsRef.current];
          sessionDriveIdsRef.current = [];
          idsToClean.forEach(fid => {
            deleteFileFromDrive(fid).catch(console.error);
          });
        }
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, previewAttachment, onClose]);

  if (!isOpen || !disbursement) return null;

  const normalizeIdentity = (v?: string) => stripActingSuffix(v).toLowerCase();
  const isSelfRequested =
    Boolean(officerName) &&
    Boolean(disbursement.recordedBy) &&
    normalizeIdentity(disbursement.recordedBy) === normalizeIdentity(officerName);

  const isApproverSameAsRecorder =
    Boolean(officerName) &&
    Boolean(approverName.trim()) &&
    normalizeIdentity(approverName) === normalizeIdentity(officerName);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedApprover = stripActingSuffix(approverName);
    const trimmedReviewer = stripActingSuffix(reviewerName);
    const effectiveApproverActing = Boolean(trimmedApprover) && (approverIsActing || hasActingSuffix(approverName));
    const effectiveReviewerActing = Boolean(trimmedReviewer) && (reviewerIsActing || hasActingSuffix(reviewerName));

    if (!officerName) {
      setFormError('ไม่พบข้อมูลผู้ใช้งานที่เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
      return;
    }
    if (!trimmedApprover) {
      setFormError('กรุณาเลือกหรือระบุชื่อผู้อนุมัติจริงตามเอกสารที่เซ็นสด (เช่น กรรมการผู้จัดการ / ผู้จัดการ)');
      return;
    }
    if (isSelfRequested && isApproverSameAsRecorder) {
      setFormError(
        'ผิดหลักควบคุมภายใน: คุณเป็นผู้ขอเบิกใบนี้ จึงไม่สามารถระบุชื่อตนเองเป็นผู้อนุมัติบนเอกสารเซ็นสดได้'
      );
      return;
    }
    if (reviewerIsActing && !trimmedReviewer) {
      setFormError('กรุณาพิมพ์ชื่อผู้ตรวจสอบที่ลงนามแทน หรือยกเลิกติ๊ก "ลงนามแทน"');
      return;
    }
    if (!paperApprovedDate) {
      setFormError('กรุณาระบุวันที่อนุมัติตามเอกสารเซ็นสด');
      return;
    }
    if (paperAttachments.length === 0) {
      setFormError('กรุณาแนบรูปถ่ายหรือไฟล์สแกนเอกสาร DBM ที่มีลายเซ็นสดของผู้อนุมัติอย่างน้อย 1 ไฟล์');
      return;
    }

    setIsSubmitting(true);
    try {
      sessionDriveIdsRef.current = [];
      await onConfirmPaperApproval(disbursement.id, {
        approverName: trimmedApprover,
        approverIsActing: effectiveApproverActing,
        approverActualSigner: undefined,
        paperApprovedDate,
        reviewerName: trimmedReviewer || undefined,
        reviewerIsActing: effectiveReviewerActing,
        reviewerActualSigner: undefined,
        notes: notes.trim() || undefined,
        recordedByOfficer: officerName,
        evidenceAttachments: paperAttachments
      });
      onClose();
    } catch (err: any) {
      setFormError(err?.message || 'บันทึกผลอนุมัติจากเอกสารเซ็นสดไม่สำเร็จ');
    } finally {
      setIsSubmitting(false);
    }
  };

  const existingAttachments = disbursement.attachments || [];
  const effectiveApproverPreviewFlag = approverIsActing || hasActingSuffix(approverName);
  const effectiveReviewerPreviewFlag = reviewerIsActing || hasActingSuffix(reviewerName);
  const approverDisplayPreview = formatSignerDisplay(approverName, effectiveApproverPreviewFlag);
  const reviewerDisplayPreview = formatSignerDisplay(reviewerName, effectiveReviewerPreviewFlag);
  const quickPickExecutives = executiveUsers.filter(
    u => !isSelfRequested || normalizeIdentity(u.name) !== normalizeIdentity(officerName)
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="paper-approval-modal-title"
    >
      <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[94vh] flex flex-col border border-slate-300 shadow-2xl overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150">
        {/* Header */}
        <div className="bg-slate-50 px-5 py-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#005aa9] text-white flex items-center justify-center shrink-0 shadow-xs">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 id="paper-approval-modal-title" className="text-sm font-bold text-slate-900">
                  บันทึกผลอนุมัติจากเอกสารเซ็นสด (Paper-Signed Approval)
                </h3>
                <span className="px-2 py-0.5 bg-blue-50 text-[#005aa9] border border-blue-200 text-[10px] font-bold rounded font-mono">
                  {disbursement.dbmNo}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                แนบภาพ/สแกนใบตั้งเบิกที่ผู้บริหารเซ็นสดเรียบร้อยแล้ว เพื่อปลดล็อกไปขั้นตอนบันทึกจ่ายเงิน
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCloseSafely}
            disabled={isSubmitting}
            aria-label="ปิดหน้าต่าง"
            className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-200/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs text-slate-900">
          {/* Document Summary Card */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <span className="text-[10px] text-slate-500 block">ผู้ขอเบิก (Requester)</span>
              <span className="font-bold text-slate-900">{disbursement.recordedBy || '-'}</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">วันที่ขอเบิก</span>
              <span className="font-semibold text-slate-800">{formatThaiDateDisplay(disbursement.entryDate, '-')}</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">ผู้รับเงิน</span>
              <span className="font-bold text-slate-900 truncate block" title={disbursement.payeeName}>
                {disbursement.payeeName}
              </span>
            </div>
            <div className="text-left sm:text-right">
              <span className="text-[10px] text-slate-500 block">ยอดสุทธิขอเบิก</span>
              <span className="font-mono font-black text-sm text-[#005aa9]">
                {(disbursement.totalAmount || 0).toLocaleString('th-TH', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2
                })}{' '}
                บาท
              </span>
            </div>
            <div className="col-span-2 sm:col-span-4 pt-2 border-t border-slate-200 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
              <span>
                บริษัท: <strong className="text-slate-800">{disbursement.company}</strong>
              </span>
              <span>
                โครงการ: <strong className="text-slate-800">{disbursement.project || '-'}</strong>
              </span>
              <span>
                ประเภท: <strong className="text-slate-800">{disbursement.expenseType || '-'}</strong>
              </span>
              <span className="basis-full text-slate-700">
                รายการเบิกจริง: <strong className="text-slate-900">{formatDisbursementItemsSummary(disbursement, 3)}</strong>
              </span>
            </div>
          </div>

          {/* Option B Notice when requester === logged-in recorder */}
          {isSelfRequested && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">ผู้ขอเบิกและผู้บันทึกผลเป็นบุคคลเดียวกัน ({officerName})</div>
                <div className="text-amber-800 mt-0.5">
                  ระบบอนุญาตแบบผ่อนปรนเฉพาะเอกสารเซ็นสด แต่ <strong>ต้องแนบภาพเอกสารที่เซ็นสดจริง</strong> และ{' '}
                  <strong>ต้องระบุชื่อผู้อนุมัติจริงบนกระดาษที่ไม่ใช่ตนเอง</strong>
                </div>
              </div>
            </div>
          )}

          {/* Existing attachments reference */}
          {existingAttachments.length > 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
              <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5 text-slate-500" />
                <span>เอกสารแนบเดิมของใบขอเบิก ({existingAttachments.length} ไฟล์)</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {existingAttachments.map(att => (
                  <button
                    key={att.id}
                    type="button"
                    onClick={() =>
                      setPreviewAttachment({
                        url: att.url,
                        name: att.name,
                        isPdf: att.type === 'pdf' || att.name.toLowerCase().endsWith('.pdf')
                      })
                    }
                    className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-[10px] text-[#005aa9] hover:bg-blue-50 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    <span className="max-w-[180px] truncate">{att.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Approver & Reviewer Details from Paper */}
          <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-4 space-y-3">
            <div className="font-bold text-blue-950 text-xs flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#005aa9]" />
              <span>ข้อมูลการลงนามตามเอกสารกระดาษ</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* 1. Approver */}
              <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                <label className="font-bold text-slate-800 text-[11px] block">
                  ชื่อผู้อนุมัติจริงบนกระดาษ (Approver) <span className="text-rose-600">*</span>
                </label>

                {!approverIsActing ? (
                  <div className="relative">
                    <select
                      aria-label="เลือกชื่อผู้อนุมัติจริงบนกระดาษ"
                      required
                      value={allUserNameSet.has(approverName) ? approverName : ''}
                      onChange={e => {
                        setApproverName(e.target.value);
                        setFormError(null);
                      }}
                      className="appearance-none w-full pl-3 pr-8 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9]"
                    >
                      <option value="">-- เลือกผู้อนุมัติจากผู้ใช้งานในระบบ --</option>
                      {executiveUsers.length > 0 && (
                        <optgroup label="ผู้บริหาร / ผู้มีอำนาจอนุมัติ">
                          {executiveUsers.map(u => {
                            const uname = u.name.trim();
                            const blockedSelf = isSelfRequested && normalizeIdentity(uname) === normalizeIdentity(officerName);
                            return (
                              <option key={u.id} value={uname} disabled={blockedSelf}>
                                {uname} {u.roleTitle ? `(${u.roleTitle})` : ''}{blockedSelf ? ' [ผู้ขอเบิก]' : ''}
                              </option>
                            );
                          })}
                        </optgroup>
                      )}
                      {staffUsers.length > 0 && (
                        <optgroup label="ผู้ใช้งานอื่นในระบบ">
                          {staffUsers.map(u => {
                            const uname = u.name.trim();
                            const blockedSelf = isSelfRequested && normalizeIdentity(uname) === normalizeIdentity(officerName);
                            return (
                              <option key={u.id} value={uname} disabled={blockedSelf}>
                                {uname} {u.roleTitle ? `(${u.roleTitle})` : ''}{blockedSelf ? ' [ผู้ขอเบิก]' : ''}
                              </option>
                            );
                          })}
                        </optgroup>
                      )}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                ) : (
                  <input
                    type="text"
                    required
                    autoFocus
                    value={approverName}
                    onChange={e => {
                      setApproverName(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="พิมพ์ชื่อผู้ลงนามแทนบนกระดาษ..."
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9]"
                  />
                )}

                {!approverIsActing && quickPickExecutives.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {quickPickExecutives.slice(0, 4).map(u => {
                      const uname = u.name.trim();
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            setApproverName(uname);
                            setFormError(null);
                          }}
                          className={`px-2 py-0.5 rounded border text-[10px] font-medium cursor-pointer transition-colors ${
                            stripActingSuffix(approverName) === uname
                              ? 'bg-[#005aa9] text-white border-[#005aa9]'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {uname}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] font-medium text-slate-700 select-none">
                    <input
                      type="checkbox"
                      checked={approverIsActing}
                      onChange={e => {
                        const checked = e.target.checked;
                        setApproverIsActing(checked);
                        if (checked && allUserNameSet.has(approverName.trim())) {
                          setApproverName('');
                        } else if (!checked && !allUserNameSet.has(approverName.trim())) {
                          setApproverName('');
                        }
                        setFormError(null);
                      }}
                      className="rounded border-slate-300 text-[#005aa9] focus:ring-[#005aa9]"
                    />
                    <span>ลงนามแทน <strong className="text-[#005aa9]">(แทน)</strong></span>
                  </label>

                  {effectiveApproverPreviewFlag && approverDisplayPreview && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-blue-50 text-[#005aa9] font-semibold truncate max-w-[165px]" title={approverDisplayPreview}>
                      {approverDisplayPreview}
                    </span>
                  )}
                </div>
              </div>

              {/* 2. Reviewer */}
              <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                <label className="font-bold text-slate-800 text-[11px] block">
                  ผู้ตรวจสอบบนกระดาษ (Reviewer — ถ้ามี)
                </label>

                {!reviewerIsActing ? (
                  <div className="relative">
                    <select
                      aria-label="เลือกผู้ตรวจสอบบนกระดาษ"
                      value={allUserNameSet.has(reviewerName) ? reviewerName : ''}
                      onChange={e => {
                        setReviewerName(e.target.value);
                        setFormError(null);
                      }}
                      className="appearance-none w-full pl-3 pr-8 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9]"
                    >
                      <option value="">-- ไม่ระบุผู้ตรวจสอบ (เว้นว่าง) --</option>
                      {executiveUsers.length > 0 && (
                        <optgroup label="ผู้จัดการ / ผู้บริหาร">
                          {executiveUsers.map(u => (
                            <option key={u.id} value={u.name.trim()}>
                              {u.name.trim()} {u.roleTitle ? `(${u.roleTitle})` : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {staffUsers.length > 0 && (
                        <optgroup label="ฝ่ายบัญชี / การเงิน / หน้างาน">
                          {staffUsers.map(u => (
                            <option key={u.id} value={u.name.trim()}>
                              {u.name.trim()} {u.roleTitle ? `(${u.roleTitle})` : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                ) : (
                  <input
                    type="text"
                    autoFocus
                    value={reviewerName}
                    onChange={e => {
                      setReviewerName(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="พิมพ์ชื่อผู้ตรวจสอบที่ลงนามแทน..."
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9]"
                  />
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] font-medium text-slate-700 select-none">
                    <input
                      type="checkbox"
                      checked={reviewerIsActing}
                      onChange={e => {
                        const checked = e.target.checked;
                        setReviewerIsActing(checked);
                        if (checked && allUserNameSet.has(reviewerName.trim())) {
                          setReviewerName('');
                        } else if (!checked && !allUserNameSet.has(reviewerName.trim())) {
                          setReviewerName('');
                        }
                        setFormError(null);
                      }}
                      className="rounded border-slate-300 text-[#005aa9] focus:ring-[#005aa9]"
                    />
                    <span>ลงนามแทน <strong className="text-[#005aa9]">(แทน)</strong></span>
                  </label>

                  {effectiveReviewerPreviewFlag && reviewerDisplayPreview && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-blue-50 text-[#005aa9] font-semibold truncate max-w-[165px]" title={reviewerDisplayPreview}>
                      {reviewerDisplayPreview}
                    </span>
                  )}
                </div>
              </div>

              {/* 3. Date */}
              <div>
                <label className="font-bold text-slate-700 text-[11px] block mb-1">
                  วันที่เซ็นอนุมัติตามเอกสาร <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    required
                    value={paperApprovedDate}
                    onChange={e => setPaperApprovedDate(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9]"
                  />
                </div>
              </div>

              {/* 4. Locked Officer */}
              <div>
                <label className="font-bold text-slate-700 text-[11px] block mb-1">
                  ผู้บันทึกผลเข้าระบบ (ล็อกตามบัญชีที่เข้าสู่ระบบ)
                </label>
                <div className="w-full px-3 py-2 bg-slate-100 border border-slate-300 rounded-lg font-bold text-slate-800 text-xs flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 truncate">
                    <UserCheck className="w-3.5 h-3.5 text-[#005aa9] shrink-0" />
                    <span className="truncate">{officerName || '-'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#005aa9] shrink-0">
                    <Lock className="w-3 h-3" />
                    ยืนยันตัวตนแล้ว
                  </span>
                </div>
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-700 text-[11px] block mb-1">
                หมายเหตุเพิ่มเติมจากเอกสารเซ็นสด (ถ้ามี)
              </label>
              <input
                type="text"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="เช่น ผู้บริหารเซ็นอนุมัติเอกสารฉบับจริงแล้ว"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9]"
              />
            </div>
          </div>

          {/* Mandatory Wet-Ink Signed Paper Upload */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800 text-xs">
                แนบภาพถ่าย / ไฟล์สแกนเอกสาร DBM ที่มีลายเซ็นสด <span className="text-rose-600">* (บังคับอย่างน้อย 1 ไฟล์)</span>
              </span>
            </div>
            <FileUploadZone
              attachments={paperAttachments}
              onChange={setPaperAttachments}
              docNo={`${disbursement.dbmNo}_SIGNED`}
              projectName={disbursement.project}
              billDate={paperApprovedDate || disbursement.entryDate}
              onSessionDriveIdsChange={ids => {
                sessionDriveIdsRef.current = ids;
              }}
            />
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-semibold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Footer Actions (NO Reject button as designed) */}
          <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleCloseSafely}
              disabled={isSubmitting}
              className="px-4 py-2 min-h-[38px] rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-bold text-xs cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 min-h-[38px] bg-linear-to-r from-emerald-600 to-[#005aa9] hover:from-emerald-700 hover:to-[#004887] text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer transition-all disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/50"
            >
              <FileCheck2 className="w-4 h-4" />
              <span>{isSubmitting ? 'กำลังบันทึก...' : 'ยืนยันอนุมัติจากเอกสารเซ็นสด'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Existing Attachment Lightbox */}
      {previewAttachment && (
        <div
          className="fixed inset-0 z-60 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setPreviewAttachment(null)}
          role="dialog"
          aria-modal="true"
          aria-label="ดูตัวอย่างเอกสารแนบ"
        >
          <div className="bg-white rounded-2xl p-4 max-w-2xl w-full space-y-2 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center gap-2">
              <span className="font-bold text-xs truncate">{previewAttachment.name || 'ภาพเอกสารแนบ'}</span>
              <div className="flex items-center gap-2 shrink-0">
                {previewAttachment.url.startsWith('http') && (
                  <a
                    href={toDriveViewerUrl(previewAttachment.url) || previewAttachment.url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 bg-blue-50 text-[#005aa9] rounded text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>เปิดใน Drive</span>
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
            {previewAttachment.isPdf ? (
              <iframe
                src={toDrivePdfPreviewUrl(previewAttachment.url)}
                title={previewAttachment.name || 'PDF Preview'}
                className="w-full h-[65vh] rounded-lg border border-slate-200"
              />
            ) : (
              <img
                src={normalizeGoogleDriveImageUrl(previewAttachment.url, 1200)}
                alt="Attached Proof"
                referrerPolicy="no-referrer"
                className="max-h-[70vh] object-contain mx-auto rounded-lg"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
