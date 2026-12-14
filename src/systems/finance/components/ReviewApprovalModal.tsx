import React, { useEffect, useState } from 'react';
import { Disbursement } from '../types';
import { 
  X, CheckCircle2, XCircle, UserCheck, ShieldCheck, 
  Paperclip, Eye, Lock, AlertTriangle, ExternalLink
} from 'lucide-react';
import { SignatureActionModal } from './SignatureActionModal';
import { BTCLogo } from './BTCLogo';
import { numberToThaiBaht, getCompanyProfile, getCompanyDocumentTheme } from '../utils/thaiBahtText';
import { getActiveUserName, useActiveUser } from '../services/userService';
import { normalizeGoogleDriveImageUrl, toDrivePdfPreviewUrl, toDriveViewerUrl } from '../utils/imageUtils';
import { formatThaiDateDisplay } from '../services/btcFlowWorkspaceService';

interface ReviewApprovalModalProps {
  isOpen: boolean;
  onClose: () => void;
  disbursement: Disbursement | null;
  onApprove: (id: string, reviewerData: {
    role: 'reviewer' | 'approver';
    name: string;
    signature: string;
    notes: string;
    status: 'pending_review' | 'approved' | 'rejected' | 'pending';
  }) => void;
}

export function ReviewApprovalModal({
  isOpen,
  onClose,
  disbursement,
  onApprove
}: ReviewApprovalModalProps) {
  const { currentUser, activeUserName, userRole } = useActiveUser();
  const officerName = (activeUserName || getActiveUserName()).trim();
  const activeRole = currentUser?.role || userRole || 'user';
  const canActAsApprover = activeRole === 'admin' || activeRole === 'manager' || activeRole === 'executive';

  const [role, setRole] = useState<'reviewer' | 'approver'>('reviewer');
  const [signature, setSignature] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<{ url: string; name?: string; isPdf?: boolean } | null>(null);
  const [showSignModal, setShowSignModal] = useState<boolean>(false);

  React.useEffect(() => {
    if (isOpen && disbursement) {
      setSignature('');
      setNotes('');
      setFormError(null);
      if (canActAsApprover && disbursement.reviewerName) {
        setRole('approver');
      } else {
        setRole('reviewer');
      }
    }
  }, [isOpen, disbursement?.id, disbursement?.reviewerName, canActAsApprover]);

  useEffect(() => {
    if (!isOpen || showSignModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (previewAttachment) {
        setPreviewAttachment(null);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, showSignModal, previewAttachment, onClose]);

  if (!isOpen || !disbursement) return null;

  const normalizeIdentity = (v?: string) => (v || '').trim().toLowerCase();
  const isSelfRequested =
    Boolean(officerName) &&
    Boolean(disbursement.recordedBy) &&
    normalizeIdentity(disbursement.recordedBy) === normalizeIdentity(officerName);
  const isSameReviewerApproving =
    role === 'approver' &&
    Boolean(disbursement.reviewerName) &&
    normalizeIdentity(disbursement.reviewerName) === normalizeIdentity(officerName);
  const isRoleForbidden = role === 'approver' && !canActAsApprover;
  const sodBlockReason = isSelfRequested
    ? 'ผิดหลักควบคุมภายใน (Segregation of Duties): ผู้ขอเบิกไม่สามารถตรวจสอบหรืออนุมัติใบขอตั้งเบิกของตนเองได้'
    : isRoleForbidden
      ? 'เฉพาะผู้จัดการ / ผู้บริหาร / Admin เท่านั้นที่สามารถลงนามในฐานะ "ผู้อนุมัติจ่าย (Approver)" ได้'
      : isSameReviewerApproving
        ? 'ผู้ตรวจสอบและผู้อนุมัติควรเป็นคนละบุคคลเพื่อความสมบูรณ์ของการควบคุมภายใน (หรือเลือกตรวจทานใหม่ในฐานะผู้ตรวจสอบ)'
        : null;

  const totalAmount = disbursement.totalAmount || 0;
  const thaiBahtText = numberToThaiBaht(totalAmount);
  const companyProfile = getCompanyProfile(disbursement.company);
  const companyTheme = getCompanyDocumentTheme(disbursement.company);

  const handleApproveButtonClick = () => {
    setFormError(null);
    if (!officerName.trim()) {
      setFormError('กรุณาระบุชื่อผู้ตรวจสอบ/ผู้อนุมัติ');
      return;
    }
    if (sodBlockReason) {
      setFormError(sodBlockReason);
      return;
    }
    // Open dedicated signature action modal
    setShowSignModal(true);
  };

  const handleConfirmSignatureAndSubmit = (signedUrl: string) => {
    setSignature(signedUrl);
    onApprove(disbursement.id, {
      role,
      name: officerName.trim(),
      signature: signedUrl,
      notes: notes.trim(),
      status: role === 'approver' ? 'approved' : 'pending_review'
    });
    setShowSignModal(false);
    onClose();
  };

  const handleSubmit = (action: 'approved' | 'rejected') => {
    setFormError(null);
    if (!officerName.trim()) {
      setFormError('กรุณาระบุชื่อผู้ตรวจสอบ/ผู้อนุมัติ');
      return;
    }
    if (action === 'approved') {
      handleApproveButtonClick();
      return;
    }
    if (!notes.trim()) {
      setFormError('กรุณาระบุเหตุผลในการตีกลับ / ไม่อนุมัติในช่องความเห็นเพิ่มเติมเพื่อบันทึก Audit Trail');
      return;
    }

    onApprove(disbursement.id, {
      role,
      name: officerName.trim(),
      signature,
      notes: notes.trim(),
      status: 'rejected'
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-approval-modal-title"
    >
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[95vh] flex flex-col border border-slate-300 shadow-2xl overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150">
        
        {/* Modal Top Control Bar */}
        <div className="bg-slate-50 text-slate-900 px-5 py-3 flex items-center justify-between shrink-0 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#005aa9] text-white flex items-center justify-center font-bold shrink-0 shadow-xs">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 id="review-approval-modal-title" className="text-sm font-bold text-slate-900 tracking-wide">
                  แบบฟอร์มเอกสารตรวจสอบและอนุมัติใบขอเบิกเงิน (Review & Approval Sheet)
                </h3>
                <span className="px-2 py-0.5 bg-blue-50 text-[#005aa9] border border-blue-200 text-[10px] font-bold rounded flex items-center gap-1 font-mono">
                  {disbursement.dbmNo}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 font-normal">
                ตรวจสอบรายละเอียดรายการเบิกจ่าย, หลักฐานที่แนบ, ลายเซ็นสดผู้ขอเบิก ก่อนอนุมัติส่งฝ่ายการเงิน
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-200/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body - Full Document Canvas (No Awkward Grey Border) */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-8 bg-white text-xs space-y-4 text-slate-900">
          
          {/* 1. DOCUMENT LETTERHEAD & METADATA */}
          <div className={`border-t-4 ${companyTheme.borderAccentClass} border-b-2 border-b-slate-800 pt-3 pb-3 flex flex-col sm:flex-row sm:items-start justify-between gap-4`}>
              
              {/* Left: Company Details */}
              <div className="flex items-start gap-3">
                {companyProfile.logoUrl ? (
                  <BTCLogo
                    size="md"
                    showText={false}
                    logoUrl={companyProfile.logoUrl}
                    companyCode={companyProfile.name}
                    companyName={companyProfile.fullName}
                  />
                ) : (
                  <div className={`w-10 h-10 rounded-xl ${companyTheme.topBarBgClass} text-white flex items-center justify-center font-black text-xs shrink-0`}>
                    {companyProfile.logoText}
                  </div>
                )}
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`px-1.5 py-0.2 rounded font-mono font-bold text-[10px] ${companyTheme.badgeClass}`}>
                      {companyProfile.name}
                    </span>
                    <h2 className="text-sm sm:text-base font-black text-slate-900 tracking-tight">
                      {companyProfile.fullName}
                    </h2>
                  </div>
                  {companyProfile.nameEn && (
                    <p className="text-[11px] font-semibold text-slate-600">
                      {companyProfile.nameEn}
                    </p>
                  )}
                  {companyProfile.taxId !== '-' && (
                    <p className="text-[10px] text-slate-500">
                      เลขประจำตัวผู้เสียภาษี {companyProfile.taxId} • {companyProfile.branch || 'สำนักงานใหญ่'}
                    </p>
                  )}
                  {(companyProfile.address !== '-' || companyProfile.phone !== '-' || companyProfile.email) && (
                    <p className="text-[10px] text-slate-500">
                      {[
                        companyProfile.address !== '-' ? companyProfile.address : '',
                        companyProfile.phone !== '-' ? `โทร. ${companyProfile.phone}` : '',
                        companyProfile.email ? `E-Mail: ${companyProfile.email}` : ''
                      ].filter(Boolean).join(' • ')}
                    </p>
                  )}
                </div>
              </div>

              {/* Right: Official Document Metadata Box */}
              <div className="sm:w-72 bg-blue-50/50 border-2 border-slate-700 rounded-lg p-2.5 shadow-xs space-y-1.5 shrink-0">
                <div className="text-center font-bold text-slate-900 border-b border-slate-300 pb-1 text-xs">
                  ใบขอเบิกเงิน (DISBURSEMENT REQUEST)
                </div>
                
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div>
                    <span className="text-slate-500 block text-[10px] font-medium">เลขที่ใบขอเบิก (DBM)</span>
                    <div className="px-1.5 py-0.5 bg-white border border-slate-300 rounded font-mono font-black text-[#005aa9] text-xs truncate">
                      {disbursement.dbmNo}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px] font-medium">วันที่ขอเบิก</span>
                    <div className="px-1.5 py-0.5 bg-white border border-slate-300 rounded font-semibold text-slate-800 text-xs truncate">
                      {formatThaiDateDisplay(disbursement.entryDate, '-')}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px] font-medium">ผู้ขอเบิก</span>
                    <div className="px-1.5 py-0.5 bg-white border border-slate-300 rounded font-bold text-slate-800 text-[11px] truncate">
                      {disbursement.recordedBy}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px] font-medium">เลขที่อ้างอิง</span>
                    <div className="px-1.5 py-0.5 bg-white border border-slate-300 rounded font-mono text-slate-700 text-[11px] truncate">
                      {disbursement.refDocNo || '-'}
                    </div>
                  </div>
                </div>
              </div>

            </div>

            {/* 2. PROJECT & PAYEE SUMMARY */}
            <div className="border border-slate-300 rounded-lg overflow-hidden bg-white">
              <div className="bg-slate-100 px-3 py-1.5 border-b border-slate-300 font-bold text-slate-800 text-xs flex items-center justify-between">
                <span>ข้อมูลโครงการและผู้รับเงิน (Project & Payee Particulars)</span>
                <span className="text-[10px] text-slate-500 font-normal">บริษัท: {disbursement.company}</span>
              </div>

              <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="text-[10px] text-slate-500 block font-medium">โครงการก่อสร้าง (Project)</span>
                  <div className="text-sm font-black text-slate-900">{disbursement.project}</div>
                  <div className="text-[10px] text-slate-600 mt-0.5">
                    หมวดค่าใช้จ่าย: <strong className="text-slate-800">{disbursement.expenseType}</strong>
                  </div>
                </div>

                <div>
                  <span className="text-[10px] text-slate-500 block font-medium">สั่งจ่ายให้แก่ (Payee)</span>
                  <div className="text-sm font-black text-slate-900">{disbursement.payeeName}</div>
                  <div className="text-[11px] text-slate-600 font-mono mt-0.5">
                    เลขบัญชีปลายทาง: {disbursement.payeeBankAccount || 'ไม่มีระบุ'}
                  </div>
                </div>
              </div>
            </div>

            {/* 3. LINE ITEMS TABLE */}
            <div className="border border-slate-300 rounded-lg overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 border-b border-slate-300 font-bold">
                  <tr>
                    <th className="py-2 px-3 w-12 text-center">ลำดับ</th>
                    <th className="py-2 px-3">รายการขอเบิกจ่ายและรายละเอียด</th>
                    <th className="py-2 px-3 text-right w-36">จำนวนเงิน (บาท)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {disbursement.items?.map((item, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/50">
                      <td className="py-2 px-3 text-center text-slate-400 font-mono text-[11px]">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 text-slate-800 font-medium">
                        {item.description}
                      </td>
                      <td className={`py-2 px-3 text-right font-mono font-bold ${item.amount < 0 ? 'text-red-600' : 'text-slate-900'}`}>
                        {item.amount.toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-emerald-50/60 border-t-2 border-slate-300 font-bold text-slate-900">
                    <td colSpan={2} className="py-2.5 px-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-emerald-950">ยอดรวมสุทธิทั้งสิ้น (Net Total):</span>
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-medium text-slate-600">
                          {disbursement.subTotalAmount ? <span>ฐาน: {disbursement.subTotalAmount.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span> : null}
                          {disbursement.vatTotalAmount ? <span>• VAT: {disbursement.vatTotalAmount.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span> : null}
                          {disbursement.taxDeductionTotalAmount ? <span className="text-rose-700">• หัก ณ ที่จ่าย: ({disbursement.taxDeductionTotalAmount.toLocaleString('th-TH', { minimumFractionDigits: 2 })})</span> : null}
                          {disbursement.retentionTotalAmount ? <span className="text-amber-700">• ประกันผลงาน: ({disbursement.retentionTotalAmount.toLocaleString('th-TH', { minimumFractionDigits: 2 })})</span> : null}
                          <span className="text-xs text-emerald-900 font-medium">({thaiBahtText})</span>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-black text-emerald-950 text-sm">
                      {totalAmount.toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* 4. ATTACHED PROOFS & DOCUMENTS */}
            <div className="border border-slate-300 rounded-lg overflow-hidden bg-white">
              <div className="bg-slate-100 px-3 py-1.5 border-b border-slate-300 font-bold text-slate-800 text-xs flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5 text-blue-600" />
                  <span>เอกสารแนบประกอบการพิจารณา ({disbursement.attachments?.length || 0} ไฟล์)</span>
                </span>
                <span className="text-[10px] text-slate-500 font-normal">คลิกเพื่อเปิดดูหลักฐานขยายใหญ่</span>
              </div>

              <div className="p-3">
                {disbursement.attachments && disbursement.attachments.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {disbursement.attachments.map((att) => (
                      <div 
                        key={att.id} 
                        className="flex items-center justify-between bg-slate-50 p-2 rounded-lg border border-slate-200 text-xs"
                      >
                        <span className="truncate flex-1 font-medium text-slate-800">{att.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewAttachment({
                              url: att.url,
                              name: att.name,
                              isPdf: att.type === 'pdf' || att.name.toLowerCase().endsWith('.pdf')
                            })
                          }
                          className="px-2 py-0.5 bg-white hover:bg-slate-100 text-[#005aa9] border border-slate-200 rounded text-[10px] font-bold ml-2 shrink-0 flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          เปิดดู
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-slate-400 text-xs text-center py-2">
                    ไม่มีไฟล์แนบในระบบ
                  </div>
                )}
              </div>
            </div>

            {/* 5. OFFICIAL 4-BLOCK SIGNATURES (สอดคล้องกับเอกสาร DBM จริง) */}
            <div className="border border-slate-300 rounded-lg overflow-hidden bg-white">
              <div className="bg-slate-100 text-slate-800 border-b border-slate-300 px-3 py-1.5 text-center font-bold text-xs tracking-wider">
                ผู้มีอำนาจลงนามในเอกสาร (OFFICIAL DOCUMENT SIGNATURES)
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-slate-300 text-center">
                
                {/* 1. ผู้ขอเบิก (Requester) */}
                <div className="p-2.5 flex flex-col justify-between space-y-1.5 bg-slate-50/50">
                  <div className="font-bold text-slate-700 text-[10.5px]">1. ผู้ขอเบิก (Requester)</div>
                  
                  <div className="min-h-[55px] flex items-center justify-center border-b border-dashed border-slate-300 pb-1">
                    {disbursement.requesterSignature ? (
                      <img 
                        src={disbursement.requesterSignature} 
                        alt="Requester Signature" 
                        className="max-h-11 object-contain bg-white rounded border border-slate-200 p-0.5" 
                      />
                    ) : (
                      <div className="text-[10px] text-slate-400">(ลงนามในเอกสารแล้ว)</div>
                    )}
                  </div>

                  <div className="text-[10.5px] text-slate-700 space-y-0.5">
                    <div className="font-bold truncate">({disbursement.recordedBy})</div>
                    <div className="text-[9.5px] text-slate-500">วันที่: {formatThaiDateDisplay(disbursement.entryDate, '-')}</div>
                  </div>
                </div>

                {/* 2. ผู้ตรวจสอบ (Reviewer) */}
                <div className={`p-2.5 flex flex-col justify-between space-y-1.5 ${role === 'reviewer' ? 'bg-blue-50/40' : 'bg-slate-50/50'}`}>
                  <div className="font-bold text-slate-700 text-[10.5px]">2. ผู้ตรวจสอบ (Reviewer)</div>
                  
                  <div className="min-h-[55px] flex flex-col items-center justify-center border-b border-dashed border-slate-300 pb-1">
                    {((role === 'reviewer' && signature) || disbursement.reviewerSignature) ? (
                      <img src={(role === 'reviewer' && signature) ? signature : disbursement.reviewerSignature} alt="Reviewer Sign" className="max-h-10 object-contain bg-white rounded border border-slate-200 p-0.5" />
                    ) : role === 'reviewer' ? (
                      <div className="text-[10px] text-blue-700 font-medium leading-snug px-1">
                        ส่วนลงนามจะแสดงหลังกดยืนยัน
                      </div>
                    ) : (
                      <div className="text-[10px] text-slate-400">(รอการตรวจสอบ)</div>
                    )}
                  </div>

                  <div className="text-[10.5px] text-slate-700 space-y-0.5">
                    <div className="font-bold truncate">
                      ({role === 'reviewer' ? officerName : (disbursement.reviewerName || '................................')})
                    </div>
                    <div className="text-[9.5px] text-slate-500">
                      วันที่: {disbursement.reviewedAt ? new Date(disbursement.reviewedAt).toLocaleDateString('th-TH') : formatThaiDateDisplay(disbursement.entryDate, '-')}
                    </div>
                  </div>
                </div>

                {/* 3. ผู้อนุมัติ (Approver) */}
                <div className={`p-2.5 flex flex-col justify-between space-y-1.5 ${role === 'approver' ? 'bg-emerald-50/40' : 'bg-slate-50/50'}`}>
                  <div className="font-bold text-slate-700 text-[10.5px]">3. ผู้อนุมัติ (Approver)</div>
                  
                  <div className="min-h-[55px] flex flex-col items-center justify-center border-b border-dashed border-slate-300 pb-1">
                    {((role === 'approver' && signature) || disbursement.approverSignature) ? (
                      <img src={(role === 'approver' && signature) ? signature : disbursement.approverSignature} alt="Approver Sign" className="max-h-10 object-contain bg-white rounded border border-slate-200 p-0.5" />
                    ) : role === 'approver' ? (
                      <div className="text-[10px] text-emerald-700 font-medium leading-snug px-1">
                        ส่วนลงนามจะแสดงหลังกดอนุมัติ
                      </div>
                    ) : (
                      <div className="text-[10px] text-slate-400">(รอการอนุมัติ)</div>
                    )}
                  </div>

                  <div className="text-[10.5px] text-slate-700 space-y-0.5">
                    <div className="font-bold truncate">
                      ({role === 'approver' ? officerName : (disbursement.approverName || '................................')})
                    </div>
                    <div className="text-[9.5px] text-slate-500">
                      วันที่: {disbursement.approvedAt ? new Date(disbursement.approvedAt).toLocaleDateString('th-TH') : formatThaiDateDisplay(disbursement.entryDate, '-')}
                    </div>
                  </div>
                </div>

                {/* 4. ผู้จ่ายเงิน (Finance Officer) */}
                <div className="p-2.5 flex flex-col justify-between space-y-1.5 bg-slate-50/50">
                  <div className="font-bold text-slate-700 text-[10.5px]">4. ผู้จ่ายเงิน (Finance)</div>
                  
                  <div className="min-h-[55px] flex items-center justify-center border-b border-dashed border-slate-300 pb-1">
                    <div className="text-[10px] text-slate-400">(รอฝ่ายการเงินสั่งจ่าย)</div>
                  </div>

                  <div className="text-[10.5px] text-slate-700 space-y-0.5">
                    <div className="font-bold">({disbursement.status === 'paid' ? disbursement.financeRecordedBy || 'ฝ่ายการเงิน' : 'รอจ่ายเงิน'})</div>
                    <div className="text-[9.5px] text-slate-500">วันที่: {disbursement.paidAt ? disbursement.paidAt.split(' ')[0] : '-'}</div>
                  </div>
                </div>

              </div>
            </div>

            {/* 6. APPROVAL CONTROLS & NOTES ENTRY */}
            <div className="border border-blue-200 rounded-lg p-3 bg-blue-50/40 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-blue-900 text-xs flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-blue-700" />
                  <span>กำหนดตำแหน่งและบันทึกการพิจารณา (Approval Particulars)</span>
                </span>
                
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-slate-700 text-xs">
                    <input
                      type="radio"
                      name="role"
                      checked={role === 'reviewer'}
                      onChange={() => { setRole('reviewer'); setFormError(null); }}
                      className="text-[#005aa9]"
                    />
                    <span>ผู้ตรวจสอบ (Reviewer)</span>
                  </label>
                  <label className={`flex items-center gap-1.5 font-bold text-xs ${canActAsApprover ? 'cursor-pointer text-slate-700' : 'cursor-not-allowed text-slate-400'}`}>
                    <input
                      type="radio"
                      name="role"
                      disabled={!canActAsApprover}
                      checked={role === 'approver'}
                      onChange={() => { setRole('approver'); setFormError(null); }}
                      className="text-[#005aa9]"
                    />
                    <span>ผู้อนุมัติ (Approver){!canActAsApprover ? ' 🔒' : ''}</span>
                  </label>
                </div>
              </div>

              {(formError || sodBlockReason) && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-semibold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{formError || sodBlockReason}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-slate-700 text-[11px] block mb-1">ชื่อ-สกุล ผู้ลงนาม (ล็อกตามบัญชีที่เข้าสู่ระบบ)</label>
                  <div className="w-full px-2.5 py-1.5 bg-slate-100 border border-slate-300 rounded-lg font-bold text-slate-800 text-xs flex items-center justify-between gap-2">
                    <span>{officerName || '-'}</span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#005aa9]">
                      <Lock className="w-3 h-3" />
                      ยืนยันตัวตนแล้ว
                    </span>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 text-[11px] block mb-1">
                    ความเห็นเพิ่มเติม / บันทึกเงื่อนไข (Notes)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="เช่น ตรวจสอบบิลและใบสั่งซื้อครบถ้วน อนุมัติเบิกจ่ายได้"
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>
            </div>

          </div>

        {/* Sticky Bottom Actions Bar */}
        <div className="shrink-0 px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between flex-wrap gap-3 text-slate-900">
          <button
            type="button"
            onClick={() => handleSubmit('rejected')}
            className="px-4 py-2 min-h-[38px] bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
          >
            <XCircle className="w-4 h-4" />
            <span>ตีกลับ / ไม่อนุมัติ</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 min-h-[38px] rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 font-bold text-xs cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/50"
            >
              ปิดหน้าต่าง
            </button>
            <button
              type="button"
              disabled={Boolean(sodBlockReason)}
              onClick={handleApproveButtonClick}
              className="px-5 py-2 min-h-[38px] bg-linear-to-r from-emerald-600 to-[#005aa9] hover:from-emerald-700 hover:to-[#004887] text-white rounded-xl font-extrabold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer transition-all hover:scale-[1.01] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{role === 'approver' ? 'อนุมัติจ่ายและส่งต่อฝ่ายการเงิน' : 'ลงนามผู้ตรวจสอบ (รอผู้อนุมัติ)'}</span>
            </button>
          </div>
        </div>

      </div>

      {/* Lightbox Preview */}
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

      {/* Dedicated Signature Action Modal on Approve */}
      <SignatureActionModal
        isOpen={showSignModal}
        onClose={() => setShowSignModal(false)}
        onConfirm={handleConfirmSignatureAndSubmit}
        title={role === 'reviewer' ? 'ยืนยันลงนามผู้ตรวจสอบใบตั้งเบิก' : 'ยืนยันลงนามผู้อนุมัติใบตั้งเบิก'}
        subtitle="เลือกยืนยันใช้ลายเซ็นประจำตัว หรือเซ็นสดใหม่เพื่อส่งต่อดำเนินการ"
        signerName={officerName}
        signerRole={role === 'reviewer' ? 'ผู้ตรวจสอบ (Reviewer)' : 'ผู้อนุมัติ (Approver)'}
        docNo={disbursement.dbmNo}
        docTitle={`${disbursement.expenseType || 'ใบตั้งเบิก'} - โครงการ ${disbursement.project}`}
        amount={totalAmount}
        actionType="approve"
        confirmButtonText="ยืนยันลายเซ็นและอนุมัติ"
        initialSignature={signature}
      />

    </div>
  );
}
