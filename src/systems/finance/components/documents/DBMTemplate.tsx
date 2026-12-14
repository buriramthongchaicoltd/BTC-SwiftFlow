/**
 * src/components/documents/DBMTemplate.tsx
 * เอกสารขอเบิกและบันทึกจ่าย (DBM - Disbursement & Payment Voucher Form)
 * ออกแบบตามโครงสร้างต้นฉบับ HTML 100%
 * ประกอบด้วย:
 * 1. ส่วนบน: ใบตั้งเบิกเงิน (Reimbursement Form)
 * 2. เส้นประคั่น: ตัดตามรอยปรุ (Tear Here)
 * 3. ส่วนล่าง: ใบบันทึกจ่าย (Payment Record)
 */

import { useEffect, useState } from 'react';
import { CompanyInfo, DEFAULT_COMPANY_INFO } from './types';
import { Disbursement } from '../../types';
import { getCompanyDocumentTheme, numberToThaiBaht } from '../../utils/thaiBahtText';
import { formatSignerDisplay } from '../../utils/paymentUtils';
import {
  Printer,
  Scissors,
  FileText,
  CheckCircle2,
  Wallet,
  Paperclip,
  Eye,
  ExternalLink,
  QrCode
} from 'lucide-react';
import QRCode from 'qrcode';
import { formatThaiDateDisplay } from '../../services/btcFlowWorkspaceService';

export interface DBMItem {
  index?: number;
  description: string;
  quantity?: number;
  unitPrice?: number;
  amount: number;
}

export type DBMPrintMode = 'both' | 'phase1' | 'phase2';

export interface DBMTemplateProps {
  disbursement?: Disbursement;
  company?: CompanyInfo;
  docNo?: string;
  pvNo?: string;
  docDate?: string;
  refDocNo?: string;
  dueDate?: string;
  originalDueDate?: string;
  rescheduleReason?: string;
  rescheduledBy?: string;
  rescheduledAt?: string;
  projectName?: string;
  expenseType?: string;
  boqType?: string;
  payeeName?: string;
  payeeTaxId?: string;
  payeeBranch?: string;
  payeeBankAccount?: string;
  paymentMethod?: string;
  taxInvoiceNo?: string;
  taxInvoiceDate?: string;
  whtCertNo?: string;
  whtFormType?: string;
  items?: DBMItem[];
  totalAmount?: number;
  bahtText?: string;
  remarks?: string;
  attachments?: Array<{ id: string; name: string; url: string; type?: string }>;
  onPreviewAttachment?: (att: { url: string; name?: string; isPdf?: boolean }) => void;
  // Signatures
  recordedBy?: string;
  recordedDate?: string;
  reviewedBy?: string;
  reviewedDate?: string;
  approvedBy?: string;
  approvedDate?: string;
  isApproved?: boolean;
  isPaid?: boolean;
  approvalMode?: 'digital' | 'paper_signed' | string;
  paperApprovalRecordedBy?: string;
  payeeSignName?: string;
  payeeSignDate?: string;
  requesterSignature?: string;
  reviewerSignature?: string;
  approverSignature?: string;
  financeSignature?: string;
  // Payment record section
  payerAccount?: string;
  chequeNo?: string;
  paymentDate?: string;
  transferAmount?: number;
  transferFee?: number;
  slipUrl?: string;
  documentLink?: string;
  financeOfficer?: string;
  financeDate?: string;
  verifyQrCode?: string;
  slipQrCode?: string;
  // Display mode & Print mode
  hidePaymentRecord?: boolean;
  printMode?: DBMPrintMode;
  onPrintModeChange?: (mode: DBMPrintMode) => void;
  showControlBar?: boolean;
  showPrintButton?: boolean;
  embedded?: boolean;
}

export function DBMTemplate({
  disbursement,
  company = DEFAULT_COMPANY_INFO,
  docNo = '',
  pvNo = '',
  docDate = '',
  refDocNo = '',
  dueDate = '',
  originalDueDate = '',
  rescheduleReason = '',
  rescheduledBy = '',
  rescheduledAt = '',
  projectName = '',
  expenseType = '',
  boqType = '',
  payeeName = '',
  payeeTaxId = '',
  payeeBranch = '',
  payeeBankAccount = '',
  paymentMethod = '',
  taxInvoiceNo = '',
  taxInvoiceDate = '',
  whtCertNo = '',
  whtFormType = '',
  items = [],
  totalAmount = 0,
  bahtText,
  remarks = '',
  attachments,
  onPreviewAttachment,
  recordedBy = '',
  recordedDate = '',
  reviewedBy = '',
  reviewedDate = '',
  approvedBy = '',
  approvedDate = '',
  isApproved = false,
  isPaid = false,
  approvalMode,
  paperApprovalRecordedBy,
  payeeSignName = '',
  payeeSignDate = '..............',
  payerAccount = '',
  chequeNo = '-',
  paymentDate = '',
  transferAmount = 0,
  transferFee = 0,
  slipUrl = '',
  documentLink = '',
  financeOfficer = '',
  financeDate = '',
  verifyQrCode,
  slipQrCode,
  hidePaymentRecord = false,
  printMode,
  onPrintModeChange,
  showControlBar = true,
  showPrintButton = true,
  embedded = false,
  requesterSignature,
  reviewerSignature,
  approverSignature,
  financeSignature
}: DBMTemplateProps) {
  const companyTheme = getCompanyDocumentTheme(disbursement?.company || company.logoText || company.name);

  // Auto-map from Disbursement model when provided
  const finalDocNo = disbursement?.dbmNo || docNo;
  const finalPvNo = disbursement?.pvNo || pvNo;
  const finalDocDate = disbursement?.entryDate ? formatThaiDateDisplay(disbursement.entryDate, docDate || '') : docDate;
  const finalRefDocNo = disbursement?.refDocNo || refDocNo;
  const finalDueDate = disbursement?.dueDate ? formatThaiDateDisplay(disbursement.dueDate, dueDate || '') : dueDate;
  const finalOriginalDueDate = disbursement?.originalDueDate
    ? formatThaiDateDisplay(disbursement.originalDueDate, '')
    : originalDueDate;
  const finalRescheduleReason = disbursement?.rescheduleReason || rescheduleReason;
  const finalRescheduledBy = disbursement?.rescheduledBy || rescheduledBy;
  const finalRescheduledAt = disbursement?.rescheduledAt
    ? formatThaiDateDisplay(disbursement.rescheduledAt, '')
    : rescheduledAt;
  const finalProjectName = disbursement?.project || projectName;
  const finalExpenseType = disbursement?.expenseType || expenseType;
  const finalBoqType = disbursement?.boqType || boqType || finalExpenseType;
  const finalPayeeName = disbursement?.payeeName || payeeName;
  const finalPayeeTaxId = disbursement?.payeeTaxId || payeeTaxId;
  const finalPayeeBranch = disbursement?.payeeBranch || payeeBranch;
  const finalPayeeBankAccount = disbursement?.payeeBankAccount || payeeBankAccount;
  const finalPaymentMethod = disbursement?.paymentMethod || paymentMethod;
  const finalTaxInvoiceNo = disbursement?.taxInvoiceNo || taxInvoiceNo;
  const finalTaxInvoiceDate = disbursement?.taxInvoiceDate
    ? formatThaiDateDisplay(disbursement.taxInvoiceDate, '')
    : taxInvoiceDate;
  const finalWhtCertNo = disbursement?.whtCertNo || whtCertNo;
  const finalWhtFormType = disbursement?.whtFormType || whtFormType;
  const finalItems: DBMItem[] =
    disbursement?.items && disbursement.items.length > 0
      ? disbursement.items.map((it, idx) => ({
          index: idx + 1,
          description: it.description,
          quantity: it.quantity || 1,
          unitPrice: it.unitPrice,
          amount: it.amount
        }))
      : items;
  const finalTotalAmount = disbursement?.totalAmount !== undefined ? disbursement.totalAmount : totalAmount;
  const finalBahtText =
    disbursement?.totalAmount !== undefined
      ? `( ${numberToThaiBaht(disbursement.totalAmount)} )`
      : bahtText || (finalTotalAmount > 0 ? `( ${numberToThaiBaht(finalTotalAmount)} )` : '-');
  const finalRemarks = disbursement?.remarks || remarks;
  const finalAttachments = disbursement?.attachments || attachments || [];
  const finalRecordedBy = disbursement?.recordedBy || recordedBy;
  const finalRecordedDate = disbursement?.entryDate
    ? formatThaiDateDisplay(disbursement.entryDate, recordedDate || '')
    : recordedDate;
  const finalReviewedBy = disbursement
    ? formatSignerDisplay(disbursement.reviewerName, disbursement.reviewerIsActing, disbursement.reviewerActualSigner)
    : reviewedBy;
  const finalReviewedDate = disbursement?.reviewedAt
    ? formatThaiDateDisplay(disbursement.reviewedAt, reviewedDate || '')
    : reviewedDate;
  const finalApprovedBy = disbursement
    ? formatSignerDisplay(disbursement.approverName, disbursement.approverIsActing, disbursement.approverActualSigner)
    : approvedBy;
  const finalApprovedDate = disbursement?.approvedAt
    ? formatThaiDateDisplay(disbursement.approvedAt, approvedDate || '')
    : approvedDate;
  const finalIsPaid = disbursement ? disbursement.status === 'paid' : isPaid;
  const finalIsApproved = disbursement ? (disbursement.status === 'approved' || disbursement.status === 'paid') : isApproved;
  const finalApprovalMode = disbursement?.approvalMode || approvalMode;
  const finalPaperApprovalBy = disbursement?.paperApprovalRecordedBy || paperApprovalRecordedBy;
  const finalPayeeSignName = disbursement?.payeeName || payeeSignName;
  const finalRequesterSig = disbursement?.requesterSignature || requesterSignature;
  const finalReviewerSig = disbursement?.reviewerSignature || reviewerSignature;
  const finalApproverSig = disbursement?.approverSignature || approverSignature;
  const finalFinanceSig = disbursement?.financeSignature || financeSignature;
  const finalPayerAccount = disbursement?.payerAccount || payerAccount;
  const finalChequeNo = disbursement?.chequeNo || chequeNo;
  const finalPaymentDate = disbursement?.paymentDate
    ? formatThaiDateDisplay(disbursement.paymentDate, paymentDate || '')
    : paymentDate;
  const finalTransferAmount =
    disbursement?.transferAmount !== undefined && disbursement.transferAmount > 0
      ? disbursement.transferAmount
      : disbursement?.status === 'paid'
        ? disbursement.totalAmount
        : transferAmount;
  const finalTransferFee = disbursement?.fee !== undefined ? disbursement.fee : transferFee;
  const finalFinanceOfficer = disbursement?.financeRecordedBy || financeOfficer;
  const finalFinanceDate = disbursement?.paymentDate
    ? formatThaiDateDisplay(disbursement.paymentDate, financeDate || '')
    : financeDate;
  const finalSlipUrl = disbursement?.paymentSlipUrl || slipUrl;
  const finalDocumentLink = disbursement?.documentLink || documentLink || finalSlipUrl;

  const [autoQrCode, setAutoQrCode] = useState<string>('');
  useEffect(() => {
    let cancelled = false;
    const link = (finalDocumentLink || '').trim();
    if (!verifyQrCode && !slipQrCode && link.startsWith('http')) {
      QRCode.toDataURL(link, { width: 140, margin: 1 })
        .then(url => {
          if (!cancelled) setAutoQrCode(url);
        })
        .catch(() => {
          if (!cancelled) setAutoQrCode('');
        });
    } else {
      setAutoQrCode('');
    }
    return () => {
      cancelled = true;
    };
  }, [finalDocumentLink, verifyQrCode, slipQrCode]);

  const effectiveVerifyQr = verifyQrCode || autoQrCode;
  const effectiveSlipQr = slipQrCode || autoQrCode || verifyQrCode;

  const [internalMode, setInternalMode] = useState<DBMPrintMode>(printMode || 'both');
  const activeMode = printMode || internalMode;

  const handleSelectMode = (m: DBMPrintMode) => {
    setInternalMode(m);
    if (onPrintModeChange) onPrintModeChange(m);
  };

  const handlePrint = () => {
    window.print();
  };

  const formatMoney = (val: number) => {
    return val.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const modeClass =
    activeMode === 'phase1' ? 'print-phase1' : activeMode === 'phase2' ? 'print-phase2' : 'print-both';

  return (
    <div
      className={
        embedded
          ? `w-full bg-white flex flex-col items-center text-slate-900 font-sans ${modeClass}`
          : `w-full bg-slate-100 py-4 print:py-0 print:bg-white flex flex-col items-center text-slate-900 font-sans ${modeClass}`
      }
    >
      {/* แถบควบคุมการพิมพ์ (Compact 1-row Segmented Control - Hidden on Print) */}
      {showControlBar && (
        <div
          className={
            embedded
              ? 'w-full px-3.5 py-2 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 print:hidden'
              : 'w-full max-w-[210mm] mb-2.5 bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-2 print:hidden'
          }
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1 whitespace-nowrap">
              <Printer className="w-3.5 h-3.5 text-[#005aa9]" />
              โหมดพิมพ์:
            </span>

            <div className="inline-flex flex-wrap items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200/80 text-[11px]">
              {/* Mode 1: Requisition Only */}
              <button
                type="button"
                onClick={() => handleSelectMode('phase1')}
                className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeMode === 'phase1'
                    ? 'bg-white text-[#005aa9] shadow-2xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="พิมพ์เฉพาะใบตั้งเบิกเงิน (ครึ่งบน A4) แล้วเว้นครึ่งล่างว่างไว้ สำหรับนำกลับมาพิมพ์รอบ 2"
              >
                <FileText className="w-3 h-3 shrink-0" />
                <span>รอบ 1: ใบตั้งเบิก (ครึ่งบน)</span>
              </button>

              {/* Mode 2: Payment Record Only */}
              <button
                type="button"
                onClick={() => handleSelectMode('phase2')}
                className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeMode === 'phase2'
                    ? 'bg-white text-amber-700 shadow-2xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="ใส่กระดาษแผ่นเดิมจากรอบที่ 1 แล้วพิมพ์เฉพาะใบบันทึกจ่ายต่อลงครึ่งล่าง"
              >
                <Wallet className="w-3 h-3 shrink-0" />
                <span>รอบ 2: ใบบันทึกจ่าย (ครึ่งล่าง)</span>
              </button>

              {/* Mode 3: Both */}
              <button
                type="button"
                onClick={() => handleSelectMode('both')}
                className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeMode === 'both'
                    ? 'bg-white text-[#009540] shadow-2xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="พิมพ์ทั้งใบตั้งเบิกเงินและใบบันทึกจ่ายพร้อมกันใน 1 หน้า A4"
              >
                <CheckCircle2 className="w-3 h-3 shrink-0" />
                <span>ครบทั้งชุด (1 หน้า A4)</span>
              </button>
            </div>
          </div>

          {/* Direct Print Button (Standalone only) */}
          {showPrintButton && (
            <button
              type="button"
              onClick={handlePrint}
              className="px-3 py-1 bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="พิมพ์เอกสารออกทางเครื่องพิมพ์ หรือบันทึกเป็น PDF"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>สั่งพิมพ์ (Print / PDF)</span>
            </button>
          )}
        </div>
      )}

      {/* แผ่นเอกสาร A4 (A4 Sheet Simulation) */}
      <div
        className={
          embedded
            ? 'dbm-paper-sheet w-full max-w-[210mm] min-h-[297mm] bg-white p-[8mm] sm:p-[10mm] print:p-[6mm] flex flex-col justify-between'
            : 'dbm-paper-sheet w-full max-w-[210mm] min-h-[297mm] bg-white p-[10mm] shadow-lg print:shadow-none print:p-[6mm] flex flex-col justify-between'
        }
        style={{ fontSize: '12px', lineHeight: 1.5 }}
      >
        {/* Phase 2: Top Spacer (160mm) - Preserves top section space for second pass */}
        {activeMode === 'phase2' && (
          <div
            className="phase2-spacer w-full h-[160mm] border-2 border-dashed border-blue-200 bg-blue-50/40 rounded-xl flex flex-col items-center justify-center p-6 text-center text-blue-900 print:border-none print:bg-transparent print:p-0 print:m-0"
            style={{ minHeight: '160mm', height: '160mm' }}
          >
            <div className="print:hidden flex flex-col items-center gap-2">
              <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center text-blue-700">
                <FileText className="w-6 h-6" />
              </div>
              <div className="font-bold text-sm text-blue-950">
                พื้นที่ครึ่งบน (เว้นว่างไว้สำหรับใบตั้งเบิกเงินเดิมที่มีลายเซ็นอนุมัติแล้ว)
              </div>
              <p className="text-xs text-blue-800 max-w-md">
                กรุณานำกระดาษ A4 แผ่นเดิมที่พิมพ์ <strong>&quot;ใบตั้งเบิกเงิน&quot;</strong> และได้รับการลงนามอนุมัติแล้ว ใส่กลับเข้าถาดกระดาษของเครื่องพิมพ์ เพื่อพิมพ์เฉพาะส่วน <strong>&quot;ใบบันทึกจ่าย&quot;</strong> ต่อที่ครึ่งล่างในเอกสารใบเดียวกัน
              </p>
            </div>
          </div>
        )}

        {/* =========================================================================
            ส่วนที่ 1: ใบตั้งเบิกเงิน (Reimbursement Form)
            ========================================================================= */}
        {(activeMode === 'phase1' || activeMode === 'both') && (
          <div className="voucher-section flex flex-col gap-2.5 relative">
            {/* PAID Stamp if paid */}
            {finalIsPaid && (
              <div className="absolute top-0 right-32 z-10 pointer-events-none select-none rotate-[-12deg] opacity-90">
                <div className="border-3 border-red-600 rounded-xl px-3 py-1 text-center bg-red-50/20 backdrop-blur-2xs">
                  <div className="text-xl font-black font-mono tracking-widest text-red-600 uppercase">
                    ★ PAID ★
                  </div>
                  <div className="text-[8px] font-bold text-red-700 uppercase">
                    ชำระเงินแล้ว {finalPaymentDate || ''}
                  </div>
                </div>
              </div>
            )}

            {/* Header */}
            <div className={`border-t-4 ${companyTheme.borderAccentClass} border-b-2 border-b-black pt-2.5 pb-2.5 flex justify-between items-center gap-4`}>
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {company.logo ? (
                  <img
                    src={company.logo}
                    alt={company.name}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 object-contain bg-white border border-slate-300 rounded-lg p-1 shrink-0"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                ) : (
                  <div className={`w-12 h-12 ${companyTheme.topBarBgClass} text-white rounded-lg flex items-center justify-center font-black text-xs shrink-0`}>
                    {company.logoText || 'CO'}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {company.logoText && (
                      <span className={`px-1.5 py-0.2 rounded font-mono font-bold text-[10px] ${companyTheme.badgeClass}`}>
                        {company.logoText}
                      </span>
                    )}
                    <div className="text-sm font-bold text-slate-900 leading-tight truncate">
                      {company.name}
                    </div>
                  </div>
                  {company.nameEn && (
                    <div className="text-[10px] font-semibold text-slate-600 truncate">{company.nameEn}</div>
                  )}
                  <div className="text-[10px] text-slate-700 mt-0.5 leading-snug">
                    {company.address}
                  </div>
                  <div className="text-[9.5px] text-slate-600 font-mono mt-0.5 flex flex-wrap gap-2">
                    <span className="whitespace-nowrap">
                      เลขผู้เสียภาษี: <strong className="text-slate-800">{company.taxId}</strong> ({company.branch || 'สำนักงานใหญ่'})
                    </span>
                    {company.phone && <span className="whitespace-nowrap">โทร. {company.phone}</span>}
                    {company.email && (
                      <span className="whitespace-nowrap">
                        E-Mail: <strong className="text-slate-700">{company.email}</strong>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="text-right shrink-0">
                  <h1 className="text-xl font-black tracking-normal leading-tight whitespace-nowrap text-slate-950">
                    ใบตั้งเบิก / ขออนุมัติจ่าย
                  </h1>
                  <span className="text-[10px] font-mono text-slate-700 whitespace-nowrap block">
                    DISBURSEMENT REQUEST
                  </span>
                  {finalPvNo && (
                    <div className="text-xs font-mono font-black text-blue-800 mt-0.5 whitespace-nowrap">
                      PV: {finalPvNo}
                    </div>
                  )}
                </div>

                {effectiveVerifyQr && (
                  <div className="pl-3 border-l-2 border-slate-200 flex flex-col items-center text-center shrink-0">
                    <img
                      src={effectiveVerifyQr}
                      alt="QR Verify"
                      className="w-13 h-13 object-contain border border-slate-300 p-0.5 bg-white rounded"
                    />
                    <div className="text-[7.5px] font-bold text-slate-800 mt-0.5 whitespace-nowrap">
                      สแกนตรวจเอกสาร
                    </div>
                    <div className="text-[7px] font-mono text-slate-500 whitespace-nowrap">
                      {finalDocNo}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Details Grid (7fr 5fr) */}
            <div className="grid grid-cols-12 gap-3 text-[11px] py-1 border-b border-slate-200">
              {/* Left 7 cols */}
              <div className="col-span-7 pr-2 border-r border-slate-200 flex flex-col gap-1">
                <div className="flex items-baseline">
                  <span className="font-bold text-slate-700 w-28 shrink-0">โครงการ / แผนก:</span>
                  <span className="flex-1 border-b border-dashed border-slate-300 pb-0.5 text-slate-900 font-bold">
                    {finalProjectName || '-'}
                  </span>
                </div>
                <div className="flex items-baseline">
                  <span className="font-bold text-slate-700 w-28 shrink-0">ประเภทรายจ่าย:</span>
                  <span className="flex-1 border-b border-dashed border-slate-300 pb-0.5 text-slate-900">
                    {finalExpenseType || '-'}
                  </span>
                </div>
                <div className="flex items-baseline">
                  <span className="font-bold text-slate-700 w-28 shrink-0">ประเภทงาน (BOQ):</span>
                  <span className="flex-1 border-b border-dashed border-slate-300 pb-0.5 text-slate-900">
                    {finalBoqType || '-'}
                  </span>
                </div>
                <div className="flex items-baseline">
                  <span className="font-bold text-slate-700 w-28 shrink-0">ชื่อผู้รับเงิน:</span>
                  <span className="flex-1 border-b border-dashed border-slate-300 pb-0.5 text-slate-900 font-bold">
                    {finalPayeeName || '-'}
                    {finalPayeeTaxId ? (
                      <span className="ml-2 text-[10px] font-mono font-normal text-slate-600">
                        (Tax ID: {finalPayeeTaxId}
                        {finalPayeeBranch ? ` · ${finalPayeeBranch}` : ''})
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="flex items-baseline">
                  <span className="font-bold text-slate-700 w-28 shrink-0">บัญชีธนาคาร:</span>
                  <span className="flex-1 border-b border-dashed border-slate-300 pb-0.5 text-slate-900 font-mono">
                    {finalPayeeBankAccount || '-'}
                  </span>
                </div>
                <div className="flex items-baseline">
                  <span className="font-bold text-slate-700 w-28 shrink-0">รูปแบบการจ่าย:</span>
                  <span className="flex-1 border-b border-dashed border-slate-300 pb-0.5 text-slate-900">
                    {finalPaymentMethod || 'โอนเงิน'}
                  </span>
                </div>
                {(finalTaxInvoiceNo || finalWhtCertNo) && (
                  <div className="flex items-baseline">
                    <span className="font-bold text-slate-700 w-28 shrink-0">เอกสารภาษี:</span>
                    <span className="flex-1 border-b border-dashed border-slate-300 pb-0.5 font-mono text-slate-700 text-[10px]">
                      {finalTaxInvoiceNo
                        ? `ใบกำกับฯ: ${finalTaxInvoiceNo}${finalTaxInvoiceDate ? ` (${finalTaxInvoiceDate})` : ''}`
                        : ''}
                      {finalTaxInvoiceNo && finalWhtCertNo ? ' · ' : ''}
                      {finalWhtCertNo ? `50 ทวิ: ${finalWhtCertNo} (${finalWhtFormType || 'ภ.ง.ด.53'})` : ''}
                    </span>
                  </div>
                )}
              </div>

              {/* Right 5 cols */}
              <div className="col-span-5 pl-1 flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-bold text-slate-700 shrink-0">เลขที่เอกสาร:</span>
                  <span className="border-b border-dashed border-slate-300 pb-0.5 font-bold font-mono tabular-nums text-xs text-slate-900 text-right flex-1">
                    {finalDocNo || '-'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-bold text-slate-700 shrink-0">วันที่เอกสาร:</span>
                  <span className="border-b border-dashed border-slate-300 pb-0.5 tabular-nums text-slate-900 text-right flex-1">
                    {finalDocDate || '-'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-bold text-slate-700 shrink-0">เอกสารอ้างอิง:</span>
                  <span className="border-b border-dashed border-slate-300 pb-0.5 text-slate-900 font-mono tabular-nums text-right flex-1">
                    {finalRefDocNo || '-'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-bold text-red-600 shrink-0">วันที่ต้องจ่าย:</span>
                  <span
                    className={`border-b border-dashed border-red-200 pb-0.5 font-bold font-mono tabular-nums text-right flex-1 ${
                      finalOriginalDueDate ? 'text-amber-700' : 'text-red-600'
                    }`}
                  >
                    {finalDueDate || '-'}
                  </span>
                </div>
                {finalOriginalDueDate && (
                  <div className="pt-1 border-t border-amber-200 bg-amber-50/60 p-1.5 rounded text-[10px] space-y-0.5 mt-0.5">
                    <div className="flex justify-between text-amber-900 font-semibold">
                      <span>กำหนดเดิม:</span>
                      <span className="line-through text-slate-500 font-mono">{finalOriginalDueDate}</span>
                    </div>
                    <div className="text-amber-800 text-[10px]">
                      <span className="font-bold">เหตุผลเลื่อน: </span>
                      <span>{finalRescheduleReason || 'ตามรอบเงินสด'}</span>
                    </div>
                    {finalRescheduledBy && (
                      <div className="text-slate-500 text-[9px]">
                        โดย: {finalRescheduledBy} {finalRescheduledAt ? `(${finalRescheduledAt})` : ''}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Table of items */}
            <div className="border border-black overflow-x-auto rounded-xs">
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-50 text-black font-bold border-b border-black text-center">
                    <th className="py-1 px-2 border-r border-black w-12">ลำดับ</th>
                    <th className="py-1 px-3 border-r border-black text-left">รายการ / Description</th>
                    <th className="py-1 px-2 border-r border-black text-center w-16">จำนวน</th>
                    <th className="py-1 px-2 border-r border-black text-right w-24">ราคา/หน่วย</th>
                    <th className="py-1 px-3 text-right w-32">จำนวนเงิน (บาท)</th>
                  </tr>
                </thead>
                <tbody>
                  {finalItems.length > 0 ? (
                    finalItems.map((item, idx) => (
                      <tr key={idx} className="border-b border-slate-200">
                        <td className="py-1 px-2 border-r border-black text-center text-slate-700 font-mono tabular-nums">
                          {item.index ?? idx + 1}
                        </td>
                        <td className="py-1 px-3 border-r border-black text-slate-900 text-left">
                          {item.description}
                        </td>
                        <td className="py-1 px-2 border-r border-black text-center font-mono tabular-nums">
                          {item.quantity ?? 1}
                        </td>
                        <td className="py-1 px-2 border-r border-black text-right font-mono tabular-nums">
                          {item.unitPrice ? formatMoney(item.unitPrice) : '-'}
                        </td>
                        <td className="py-1 px-3 text-right font-bold text-slate-900 font-mono tabular-nums">
                          {item.amount < 0 ? (
                            <span className="text-red-700">({formatMoney(Math.abs(item.amount))})</span>
                          ) : (
                            formatMoney(item.amount)
                          )}
                        </td>
                      </tr>
                    ))
                  ) : finalExpenseType && finalTotalAmount > 0 ? (
                    <tr className="border-b border-slate-200">
                      <td className="py-1 px-2 border-r border-black text-center font-mono tabular-nums">1</td>
                      <td className="py-1 px-3 border-r border-black text-left">{finalExpenseType}</td>
                      <td className="py-1 px-2 border-r border-black text-center font-mono tabular-nums">1</td>
                      <td className="py-1 px-2 border-r border-black text-right font-mono tabular-nums">{formatMoney(finalTotalAmount)}</td>
                      <td className="py-1 px-3 text-right font-mono tabular-nums font-bold">{formatMoney(finalTotalAmount)}</td>
                    </tr>
                  ) : (
                    [1, 2, 3].map((rowNo) => (
                      <tr key={rowNo} className="border-b border-slate-200">
                        <td className="py-1.5 px-2 border-r border-black text-center text-slate-400 font-mono">{rowNo}</td>
                        <td className="py-1.5 px-3 border-r border-black">&nbsp;</td>
                        <td className="py-1.5 px-2 border-r border-black">&nbsp;</td>
                        <td className="py-1.5 px-2 border-r border-black">&nbsp;</td>
                        <td className="py-1.5 px-3 text-right">&nbsp;</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Totals Grid */}
            <div className="border border-emerald-600 bg-emerald-50/40 p-2 rounded-lg flex items-center justify-between">
              <div className="flex-1 text-center font-bold text-xs text-slate-800">
                {finalBahtText}
              </div>
              <div className="text-right pl-4">
                <span className="text-xs font-bold text-slate-700 mr-3">รวมยอดสุทธิขอเบิก</span>
                <span className="text-base font-black font-mono tabular-nums text-slate-950">
                  {formatMoney(finalTotalAmount)} บาท
                </span>
              </div>
            </div>

            {/* Attached Proofs list if any */}
            {finalAttachments.length > 0 && (
              <div className="p-2 bg-slate-50 border border-slate-200 rounded-lg text-[10px] space-y-1">
                <span className="font-bold text-slate-700 flex items-center gap-1">
                  <Paperclip className="w-3 h-3 text-[#005aa9]" />
                  เอกสารหลักฐานแนบ ({finalAttachments.length} รายการ):
                </span>
                <div className="flex flex-wrap gap-2">
                  {finalAttachments.map((att) =>
                    onPreviewAttachment ? (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() =>
                          onPreviewAttachment({
                            url: att.url,
                            name: att.name,
                            isPdf: att.type === 'pdf' || att.name.toLowerCase().endsWith('.pdf')
                          })
                        }
                        className="px-2 py-0.5 bg-white border border-slate-300 rounded text-[10px] text-blue-700 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-2.5 h-2.5" />
                        <span>{att.name}</span>
                      </button>
                    ) : (
                      <span
                        key={att.id}
                        className="px-2 py-0.5 bg-white border border-slate-300 rounded text-[10px] text-slate-700 inline-flex items-center gap-1"
                      >
                        <FileText className="w-2.5 h-2.5 text-slate-500" />
                        <span>{att.name}</span>
                      </span>
                    )
                  )}
                </div>
              </div>
            )}

            {/* Note Box */}
            {finalRemarks && (
              <div className="text-[11px] bg-amber-50/70 border-l-4 border-amber-400 rounded p-2 text-slate-800">
                <strong>หมายเหตุ:</strong> {finalRemarks}
              </div>
            )}

            {/* 4 Signatures Grid (Live Signatures + Paper-Signed support) */}
            <div className="grid grid-cols-4 gap-2 text-center pt-1">
              {/* 1. ผู้ขอเบิก (Requester) */}
              <div className="border border-slate-300 rounded-lg p-2 bg-white flex flex-col justify-between min-h-[92px]">
                <div className="h-10 flex items-center justify-center">
                  {finalRequesterSig ? (
                    <img
                      src={finalRequesterSig}
                      alt="Requester Signature"
                      className="max-h-9 max-w-full object-contain"
                    />
                  ) : finalRecordedBy ? (
                    <span className="text-[10px] italic font-bold text-slate-700 truncate">{finalRecordedBy}</span>
                  ) : null}
                </div>
                <div className="border-t border-slate-200 pt-1">
                  <div className="text-[9px] text-slate-500">วันที่ {finalRecordedDate || '...'}</div>
                  <div className="text-[10px] font-bold text-slate-900">ผู้ขอเบิก (Requester)</div>
                  <div className="text-[9px] text-slate-600 truncate">{finalRecordedBy || '-'}</div>
                </div>
              </div>

              {/* 2. ผู้ตรวจสอบ (Reviewer) */}
              <div className="border border-slate-300 rounded-lg p-2 bg-white flex flex-col justify-between min-h-[92px]">
                <div className="h-10 flex items-center justify-center">
                  {finalReviewerSig ? (
                    <img
                      src={finalReviewerSig}
                      alt="Reviewer Signature"
                      className="max-h-9 max-w-full object-contain"
                    />
                  ) : finalReviewedBy ? (
                    <span className="text-[10px] italic font-bold text-purple-800 truncate">{finalReviewedBy}</span>
                  ) : null}
                </div>
                <div className="border-t border-slate-200 pt-1">
                  <div className="text-[9px] text-slate-500">วันที่ {finalReviewedDate || '...'}</div>
                  <div className="text-[10px] font-bold text-slate-900">ผู้ตรวจสอบ (Reviewer)</div>
                  <div className="text-[9px] text-slate-600 truncate">{finalReviewedBy || '........................'}</div>
                </div>
              </div>

              {/* 3. ผู้อนุมัติ (Approver) */}
              <div className="border border-slate-300 rounded-lg p-2 bg-white flex flex-col justify-between min-h-[92px] relative">
                {finalIsApproved && finalApprovalMode !== 'paper_signed' && (
                  <div className="absolute top-1 right-1 border border-emerald-600 bg-emerald-50 text-emerald-800 px-1 py-0.5 rounded text-[7px] font-black tracking-wide rotate-[-6deg]">
                    ✓ APPROVED DIGITAL
                  </div>
                )}
                <div className="h-10 flex items-center justify-center">
                  {finalApproverSig ? (
                    <img
                      src={finalApproverSig}
                      alt="Approver Signature"
                      className="max-h-9 max-w-full object-contain"
                    />
                  ) : finalApprovalMode === 'paper_signed' ? (
                    <span
                      className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[9px] font-bold"
                      title={
                        finalPaperApprovalBy
                          ? `บันทึกจากเอกสารเซ็นสดโดย ${finalPaperApprovalBy}`
                          : 'อนุมัติจากเอกสารเซ็นสด'
                      }
                    >
                      อนุมัติจากเอกสารเซ็นสด
                    </span>
                  ) : finalApprovedBy ? (
                    <span className="text-[10px] italic font-bold text-emerald-800 truncate">{finalApprovedBy}</span>
                  ) : null}
                </div>
                <div className="border-t border-slate-200 pt-1">
                  <div className="text-[9px] text-slate-500">วันที่ {finalApprovedDate || '...'}</div>
                  <div className="text-[10px] font-bold text-slate-900">ผู้อนุมัติ (Approver)</div>
                  <div className="text-[9px] text-slate-600 truncate">{finalApprovedBy || '........................'}</div>
                </div>
              </div>

              {/* 4. ผู้รับเงิน (Payee) */}
              <div className="border border-slate-300 rounded-lg p-2 bg-white flex flex-col justify-between min-h-[92px]">
                <div className="h-10 flex items-center justify-center" />
                <div className="border-t border-slate-200 pt-1">
                  <div className="text-[9px] text-slate-500">วันที่ {payeeSignDate || '....................'}</div>
                  <div className="text-[10px] font-bold text-slate-900">ผู้รับเงิน (Payee)</div>
                  <div className="text-[9px] text-slate-600 truncate">{finalPayeeSignName || '-'}</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Phase 1 Lower Guide Box (Screen preview only, completely blank in print) */}
        {activeMode === 'phase1' && (
          <div className="my-6 border-2 border-dashed border-emerald-300 bg-emerald-50/60 rounded-xl p-6 text-center print:hidden">
            <div className="flex flex-col items-center gap-2">
              <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-800">
                <Scissors className="w-5 h-5" />
              </div>
              <div className="font-bold text-sm text-emerald-950">
                พื้นที่ครึ่งล่างเว้นว่างไว้สำหรับรอบที่ 2 (ใบบันทึกจ่าย)
              </div>
              <p className="text-xs text-slate-600 max-w-md">
                ระบบจะพิมพ์เฉพาะ <strong>&quot;ใบตั้งเบิกเงิน&quot;</strong> บนครึ่งบนของกระดาษ A4 เพื่อนำไปเสนอตรวจและอนุมัติ <br />
                เมื่อฝ่ายการเงินจ่ายเงินเรียบร้อย ให้นำกระดาษแผ่นนี้ใส่กลับเข้าเครื่องพิมพ์แล้วเลือกโหมด{' '}
                <strong>&quot;รอบ 2: ใบบันทึกจ่าย&quot;</strong> เพื่อพิมพ์ต่อในกระดาษใบเดียวกัน
              </p>
            </div>
          </div>
        )}

        {/* =========================================================================
            เส้นประแบ่งรอยตัด (Tear Divider)
            ========================================================================= */}
        {(activeMode === 'both' || activeMode === 'phase2') && !hidePaymentRecord && (
          <div className="section-divider my-3 border-t-2 border-dashed border-slate-400 relative flex items-center justify-center">
            <span className="bg-white px-2.5 text-[10px] text-slate-500 font-mono flex items-center gap-1 relative -top-2.5">
              <Scissors className="w-3.5 h-3.5" /> ตัดตามรอยปรุ / Tear Here
            </span>
          </div>
        )}

        {/* =========================================================================
            ส่วนที่ 2: ใบบันทึกจ่าย (Payment Record / PV)
            ========================================================================= */}
        {(activeMode === 'phase2' || activeMode === 'both') && !hidePaymentRecord && (
          <div className="transfer-section pt-1">
            <div className="border-2 border-emerald-600 rounded-xl p-3 bg-white">
              <div className="flex items-center justify-between pb-2 border-b border-emerald-200 mb-2">
                <h3 className="font-bold text-xs text-emerald-800 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>ส่วนบันทึกรายการฝ่ายการเงิน (Finance Payment Record / PV)</span>
                </h3>
                {finalIsPaid ? (
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                    โอนเงินแล้ว (PAID)
                  </span>
                ) : (
                  <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded">
                    รอการบันทึกโอนเงิน
                  </span>
                )}
              </div>

              <div className="grid grid-cols-4 gap-4 items-start">
                {/* Finance Details Table (3 cols) */}
                <div className="col-span-3 space-y-2">
                  <table className="w-full text-[11px] border border-emerald-500 text-center border-collapse">
                    <thead>
                      <tr className="bg-emerald-50 text-emerald-950 font-bold border-b border-emerald-500">
                        <th className="p-1.5 border-r border-emerald-500 w-1/4">เลขที่บัญชีจ่าย</th>
                        <th className="p-1.5 border-r border-emerald-500 w-1/5">เลขที่เช็ค/Ref</th>
                        <th className="p-1.5 border-r border-emerald-500 w-1/5">วันที่โอน</th>
                        <th className="p-1.5 border-r border-emerald-500 w-1/5">จำนวนเงินโอน</th>
                        <th className="p-1.5 w-1/6">ค่าธรรมเนียม</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="p-2 border-r border-emerald-500 font-mono text-[10px]">
                          {finalPayerAccount || '-'}
                        </td>
                        <td className="p-2 border-r border-emerald-500 font-mono font-bold">
                          {finalChequeNo || '-'}
                        </td>
                        <td className="p-2 border-r border-emerald-500 tabular-nums">
                          {finalPaymentDate || '-'}
                        </td>
                        <td className="p-2 border-r border-emerald-500 font-mono tabular-nums font-bold text-emerald-900">
                          {formatMoney(finalTransferAmount)}
                        </td>
                        <td className="p-2 font-mono tabular-nums">{formatMoney(finalTransferFee)}</td>
                      </tr>
                    </tbody>
                  </table>

                  {/* External document link / payment slip */}
                  <div className="text-[11px] text-slate-700 flex items-center gap-1.5 pt-1">
                    <strong className="text-slate-900">ลิงก์ใบโอน / สลิป:</strong>
                    {finalDocumentLink ? (
                      finalDocumentLink.startsWith('http') ? (
                        <a
                          href={finalDocumentLink}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-600 hover:underline flex items-center gap-1 truncate max-w-[340px]"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{finalDocumentLink}</span>
                        </a>
                      ) : (
                        <span className="text-slate-600 font-mono truncate">{finalDocumentLink}</span>
                      )
                    ) : (
                      <span className="text-slate-400 italic">ไม่ได้ระบุลิงก์เอกสาร</span>
                    )}
                  </div>

                  {/* Finance Signature */}
                  <div className="pt-1 text-center w-52 mx-auto">
                    {finalFinanceSig ? (
                      <img
                        src={finalFinanceSig}
                        alt="Finance Signature"
                        className="h-9 max-w-[140px] object-contain mx-auto mb-1"
                      />
                    ) : (
                      <div className="border-b border-slate-700 h-6 mb-1" />
                    )}
                    <div className="text-[10px] text-slate-500">วันที่ {finalFinanceDate || '...'}</div>
                    <div className="text-[11px] font-bold text-slate-900">
                      {finalFinanceOfficer || 'ฝ่ายการเงิน'}
                    </div>
                  </div>
                </div>

                {/* QR Code Column (1 col) */}
                <div className="border border-dashed border-emerald-300 rounded-xl p-2.5 text-center bg-emerald-50/30 flex flex-col items-center justify-center">
                  <div className="text-[10px] font-bold text-emerald-800 mb-1 flex items-center gap-1">
                    <QrCode className="w-3 h-3" />
                    <span>QR Code สลิปโอน</span>
                  </div>
                  {effectiveSlipQr ? (
                    <img
                      src={effectiveSlipQr}
                      alt="QR Code"
                      className="w-24 h-24 border border-slate-300 bg-white p-1 rounded shadow-xs"
                    />
                  ) : (
                    <div className="w-24 h-24 border border-dashed border-slate-300 bg-white/60 rounded flex items-center justify-center text-[10px] text-slate-400 text-center p-2">
                      ไม่มี QR Code (ยังไม่แนบลิงก์)
                    </div>
                  )}
                  <div className="text-[9px] text-slate-500 mt-1 leading-tight">
                    สแกนเพื่อเปิดดูสลิปโอนเงินจริง
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default DBMTemplate;
