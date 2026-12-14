import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Disbursement } from '../types';
import {
  X, Printer, CheckCircle2, FileText
} from 'lucide-react';
import QRCode from 'qrcode';
import { computeDocumentSha256, formatSignerDisplay, generateAuditCertificateId, generateAuditFingerprint } from '../utils/paymentUtils';
import { useMasterData } from '../services/masterDataService';
import { getDocumentCompanyInfo } from './documents/types';
import { PaymentVoucherTemplate } from './documents/AdditionalDocumentForms';
import { DigitalCertificateTemplate } from './documents/AuditAndBOQTemplates';
import { IndividualCashReceiptTemplate } from './documents/ReceiptVoucherTemplates';
import { normalizeGoogleDriveImageUrl, toDrivePdfPreviewUrl } from '../utils/imageUtils';
import { formatThaiDateDisplay } from '../services/btcFlowWorkspaceService';

interface PaymentVoucherModalProps {
  isOpen: boolean;
  onClose: () => void;
  disbursement: Disbursement | null;
}

export function PaymentVoucherModal({
  isOpen,
  onClose,
  disbursement
}: PaymentVoucherModalProps) {
  const [printTab, setPrintTab] = useState<'voucher' | 'certificate' | 'both' | 'cash_receipt'>('both');
  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
  const [certQrCodeUrl, setCertQrCodeUrl] = useState<string>('');
  const [liveSha256, setLiveSha256] = useState<string>('');
  const [previewAttachmentUrl, setPreviewAttachmentUrl] = useState<string | null>(null);
  const masterData = useMasterData();

  const certId = disbursement?.auditCertificateId || (disbursement ? generateAuditCertificateId(disbursement.dbmNo) : '');
  const storedFingerprint = disbursement?.auditFingerprint?.trim().toUpperCase() || '';
  const fallbackFingerprint = disbursement ? generateAuditFingerprint({ ...disbursement, auditFingerprint: undefined }) : '';
  const activeDigest = liveSha256 || storedFingerprint || fallbackFingerprint;
  const integrityMatched =
    !storedFingerprint || !liveSha256 ? null : storedFingerprint === liveSha256;

  useEffect(() => {
    let cancelled = false;
    if (disbursement?.documentLink && disbursement.documentLink.trim().startsWith('http')) {
      QRCode.toDataURL(disbursement.documentLink.trim(), { width: 140, margin: 1 })
        .then(url => { if (!cancelled) setQrCodeUrl(url); })
        .catch(() => { if (!cancelled) setQrCodeUrl(''); });
    } else {
      setQrCodeUrl('');
    }

    if (disbursement) {
      computeDocumentSha256({ ...disbursement, auditFingerprint: undefined })
        .then(digest => {
          if (cancelled) return;
          setLiveSha256(digest);
          const verifyPayload = [
            `BTC-AUDIT|CERT:${certId}`,
            `DBM:${disbursement.dbmNo}`,
            `PV:${disbursement.pvNo || '-'}`,
            `DATE:${disbursement.paymentDate || disbursement.entryDate || '-'}`,
            `AMT:${(disbursement.transferAmount || disbursement.totalAmount || 0).toFixed(2)}`,
            `SHA256:${digest}`
          ].join('|');
          return QRCode.toDataURL(verifyPayload, { width: 140, margin: 1 });
        })
        .then(url => {
          if (!cancelled && url) setCertQrCodeUrl(url);
        })
        .catch(() => {
          if (!cancelled) setCertQrCodeUrl('');
        });
    } else {
      setLiveSha256('');
      setCertQrCodeUrl('');
    }
    return () => { cancelled = true; };
  }, [disbursement, certId]);

  useEffect(() => {
    if (!isOpen || !disbursement) return;
    document.body.classList.add('printing-voucher');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (previewAttachmentUrl) {
        setPreviewAttachmentUrl(null);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.classList.remove('printing-voucher');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, disbursement, previewAttachmentUrl, onClose]);

  if (!isOpen || !disbursement) return null;

  const companyDocInfo = getDocumentCompanyInfo(disbursement.company);
  const totalAmount = disbursement.transferAmount || disbursement.totalAmount || 0;
  const subTotal =
    disbursement.subTotalAmount !== undefined && disbursement.subTotalAmount > 0
      ? disbursement.subTotalAmount
      : Math.max(0, disbursement.totalAmount - (disbursement.vatTotalAmount || 0));
  const vatAmount = disbursement.vatTotalAmount || 0;
  const whtAmount = disbursement.taxDeductionTotalAmount || 0;
  const retentionAmount = disbursement.retentionTotalAmount || 0;
  const targetPayeeName = (disbursement.payeeName || '').trim().toLowerCase();
  const matchedMasterPayee = targetPayeeName
    ? masterData.payees.find(
        p =>
          p.name.trim().toLowerCase() === targetPayeeName ||
          (p.shopName && p.shopName.trim().toLowerCase() === targetPayeeName) ||
          (p.accountHolderName && p.accountHolderName.trim().toLowerCase() === targetPayeeName)
      )
    : undefined;

  const handlePrint = () => {
    window.print();
  };

  return createPortal(
    <div
      className="print-voucher-modal fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden print:static print:inset-auto print:z-auto print:bg-white print:p-0 print:block print:overflow-visible"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-voucher-modal-title"
    >
      <div className="bg-white rounded-2xl sm:rounded-3xl max-w-4xl w-full max-h-[92vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150 print:max-w-none print:max-h-none print:rounded-none print:border-none print:shadow-none print:overflow-visible">
        
        {/* Top Control Bar (Hidden when printing) */}
        <div className="print-voucher-toolbar print:hidden bg-linear-to-r from-emerald-50 via-white to-blue-50 border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-[#009540] flex items-center justify-center font-black shadow-xs shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span id="payment-voucher-modal-title" className="text-base font-black text-slate-900 font-mono">
                  {disbursement.pvNo || '-'}
                </span>
                <span className="px-2 py-0.5 bg-emerald-100 text-[#009540] border border-emerald-300 font-black text-[10px] rounded-md flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  PAID (ชำระเงินแล้ว)
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium">
                อ้างอิง DBM: <strong className="font-mono text-slate-700">{disbursement.dbmNo}</strong> • รหัสรับรอง: <span className="font-mono text-[10px] text-blue-700">{certId}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Tab switch */}
            <div className="flex items-center bg-slate-100 p-1 rounded-xl text-xs font-bold border border-slate-200">
              <button
                type="button"
                onClick={() => setPrintTab('both')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40 ${
                  printTab === 'both' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ทั้งใบสำคัญจ่าย & ใบรับรอง
              </button>
              <button
                type="button"
                onClick={() => setPrintTab('voucher')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40 ${
                  printTab === 'voucher' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                เฉพาะใบสำคัญจ่าย (PV)
              </button>
              <button
                type="button"
                onClick={() => setPrintTab('certificate')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40 ${
                  printTab === 'certificate' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                เฉพาะใบรับรองลายเซ็น
              </button>
              <button
                type="button"
                onClick={() => setPrintTab('cash_receipt')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40 ${
                  printTab === 'cash_receipt' ? 'bg-white text-amber-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
                title="ใช้เฉพาะกรณีผู้รับเงินเป็นบุคคลธรรมดาที่ไม่มีบิลร้านค้า (หากมีใบเสร็จแล้วไม่ต้องพิมพ์)"
              >
                ใบรับเงินแทนบิล (กรณีไม่มีบิล)
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 min-h-[36px] bg-[#005aa9] hover:bg-[#004887] text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md shadow-blue-700/20 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/50"
            >
              <Printer className="w-4 h-4" />
              <span>สั่งพิมพ์ / ออก PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่าง"
              className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* =========================================================================
            PRINTABLE CONTAINER (A4 STANDARD)
            ========================================================================= */}
        <div className="print-voucher-scroll p-4 sm:p-8 flex-1 overflow-y-auto print:max-h-none print:overflow-visible print:p-0 bg-slate-50/50 print:bg-white">
          
          <div className="max-w-[210mm] mx-auto space-y-6">

            {/* ==========================================
                DOCUMENT 1: OFFICIAL PAYMENT VOUCHER (PV)
                ========================================== */}
            {(printTab === 'both' || printTab === 'voucher') && (
              <div className="print-a4-page rounded-2xl shadow-xs overflow-hidden print:rounded-none print:shadow-none">
                <PaymentVoucherTemplate
                  company={companyDocInfo}
                  pvNo={disbursement.pvNo || '-'}
                  pvDate={disbursement.paymentDate || disbursement.entryDate}
                  dbmNo={disbursement.dbmNo}
                  refDocNo={disbursement.refDocNo || '-'}
                  payeeName={disbursement.payeeName}
                  payeeTaxId={disbursement.payeeTaxId || matchedMasterPayee?.taxId || ''}
                  payeeBranch={disbursement.payeeBranch || matchedMasterPayee?.branch || ''}
                  payeeAddress={disbursement.payeeAddress || matchedMasterPayee?.address || ''}
                  payeeBank={
                    disbursement.payeeBankAccount && disbursement.payeeBankAccount !== '-'
                      ? `${disbursement.payeeBankName || ''} ${disbursement.payeeBankAccount}`.trim()
                      : '-'
                  }
                  projectName={disbursement.project}
                  expenseType={disbursement.expenseType}
                  description={disbursement.expenseType}
                  payerAccount={disbursement.payerAccount || '-'}
                  chequeNo={disbursement.chequeNo || '-'}
                  taxInvoiceNo={disbursement.taxInvoiceNo || ''}
                  whtCertNo={disbursement.whtCertNo || ''}
                  grossAmount={subTotal}
                  vatAmount={vatAmount}
                  whtAmount={whtAmount}
                  retentionAmount={retentionAmount}
                  netPaid={totalAmount}
                  paymentMethod={disbursement.paymentMethod || 'โอนเงินผ่านธนาคาร'}
                  items={
                    disbursement.items && disbursement.items.length > 0
                      ? disbursement.items.map(it => ({
                          description: it.description,
                          quantity: it.quantity || 1,
                          unitPrice: it.unitPrice,
                          amount: it.amount
                        }))
                      : [{
                          description: disbursement.expenseType || 'ค่าสินค้า / บริการ',
                          quantity: 1,
                          unitPrice: disbursement.totalAmount,
                          amount: disbursement.totalAmount
                        }]
                  }
                  isPaid={disbursement.status === 'paid'}
                  paidDate={disbursement.paymentDate}
                  financeRecordedBy={disbursement.financeRecordedBy || 'ฝ่ายการเงิน'}
                  paymentSlipUrl={disbursement.paymentSlipUrl}
                  paymentSlipName={disbursement.paymentSlipName}
                  onPreviewSlip={setPreviewAttachmentUrl}
                  qrCodeUrl={qrCodeUrl || certQrCodeUrl}
                  approvalMode={disbursement.approvalMode}
                  signerOfficer={disbursement.recordedBy || '-'}
                  signerAuditor={disbursement.reviewerName || '-'}
                  signerManager={disbursement.approverName || '-'}
                  requesterDate={disbursement.entryDate}
                  reviewerDate={disbursement.reviewedAt}
                  approverDate={disbursement.approvedAt}
                  payerDate={disbursement.paymentDate}
                  reviewerIsActing={disbursement.reviewerIsActing}
                  reviewerActualSigner={disbursement.reviewerActualSigner}
                  approverIsActing={disbursement.approverIsActing}
                  approverActualSigner={disbursement.approverActualSigner}
                  requesterSignature={disbursement.requesterSignature}
                  reviewerSignature={disbursement.reviewerSignature}
                  approverSignature={disbursement.approverSignature}
                  payerSignature={disbursement.financeSignature}
                />
              </div>
            )}

            {/* ==========================================
                DOCUMENT 2: DIGITAL SIGNATURE CERTIFICATE & E-AUDIT TRAIL
                ========================================== */}
            {(printTab === 'both' || printTab === 'certificate') && (
              <div className="print-a4-page rounded-2xl shadow-xs overflow-hidden print:rounded-none print:shadow-none">
                <DigitalCertificateTemplate
                  company={companyDocInfo}
                  envelopeId={certId}
                  docTitle={`${disbursement.dbmNo}${disbursement.pvNo ? ` / ${disbursement.pvNo}` : ''}`}
                  pvNo={disbursement.pvNo || '-'}
                  dbmNo={disbursement.dbmNo}
                  netTotal={totalAmount}
                  createdTime={formatThaiDateDisplay(disbursement.entryDate, '-')}
                  completedTime={formatThaiDateDisplay(disbursement.paymentDate || disbursement.approvedAt, '-')}
                  sha256={activeDigest}
                  creatorName={disbursement.recordedBy || '-'}
                  statusLabel={integrityMatched === false ? 'HASH MISMATCH' : 'VERIFIED & IMMUTABLE'}
                  integrityMatched={integrityMatched}
                  qrCodeUrl={certQrCodeUrl || qrCodeUrl}
                  signers={[
                    {
                      role: 'สร้างใบขอตั้งเบิก & ผู้ขอเบิกลงนามสด',
                      badge: 'SIGNED',
                      name: disbursement.recordedBy || '-',
                      timestamp: formatThaiDateDisplay(disbursement.entryDate, '-'),
                      signatureImage: disbursement.requesterSignature
                    },
                    {
                      role: 'ตรวจสอบเอกสารความถูกต้อง (Review)',
                      badge: 'VERIFIED',
                      name: formatSignerDisplay(disbursement.reviewerName, disbursement.reviewerIsActing, disbursement.reviewerActualSigner) || '-',
                      timestamp: formatThaiDateDisplay(disbursement.reviewedAt, '-'),
                      signatureImage: disbursement.reviewerSignature
                    },
                    {
                      role: disbursement.approvalMode === 'paper_signed'
                        ? 'ผู้อนุมัติลงนามบนเอกสารเซ็นสด (Paper-Signed Approval)'
                        : 'กรรมการผู้จัดการอนุมัติจ่าย (Approval)',
                      badge: disbursement.approvalMode === 'paper_signed' ? 'PAPER-SIGNED' : 'APPROVED',
                      name: formatSignerDisplay(disbursement.approverName, disbursement.approverIsActing, disbursement.approverActualSigner) || '-',
                      timestamp: formatThaiDateDisplay(disbursement.approvedAt, '-'),
                      signatureImage: disbursement.approverSignature,
                      approvalMode: disbursement.approvalMode,
                      paperApprovalRecordedBy: disbursement.paperApprovalRecordedBy,
                      paperSignedEvidenceUrl: disbursement.paperSignedEvidenceUrl,
                      paperSignedEvidenceName: disbursement.paperSignedEvidenceName
                    },
                    {
                      role: 'ชำระเงินจริง & ผู้จ่ายเงินลงนามสด (Payment Execution)',
                      badge: 'PAID & CERTIFIED',
                      name: disbursement.financeRecordedBy || 'ฝ่ายการเงิน',
                      timestamp: formatThaiDateDisplay(disbursement.paymentDate, '-'),
                      extraText: `ช่องทาง: ${disbursement.paymentMethod || 'โอนเงิน'} • เลขอ้างอิง: ${disbursement.chequeNo || '-'}`,
                      signatureImage: disbursement.financeSignature
                    }
                  ]}
                />
              </div>
            )}

            {/* ==========================================
                DOCUMENT 3: INDIVIDUAL CASH RECEIPT (กรณีบุคคลธรรมดาไม่มีใบเสร็จ)
                ========================================== */}
            {printTab === 'cash_receipt' && (
              <div className="print-a4-page bg-white border border-slate-300 print:border-none p-4 rounded-2xl shadow-xs print:shadow-none print:p-0">
                <IndividualCashReceiptTemplate
                  company={companyDocInfo}
                  docNo={disbursement.pvNo || disbursement.dbmNo}
                  refPvNo={disbursement.pvNo || '-'}
                  refDbmNo={disbursement.dbmNo}
                  receiptDate={disbursement.paymentDate || disbursement.entryDate}
                  projectName={disbursement.project}
                  payeeName={disbursement.payeeName}
                  payeeIdCard={matchedMasterPayee?.taxId || ''}
                  payeeBankAccount={
                    disbursement.payeeBankAccount && disbursement.payeeBankAccount !== '-'
                      ? `${disbursement.payeeBankName || ''} ${disbursement.payeeBankAccount}`.trim()
                      : ''
                  }
                  items={
                    disbursement.items && disbursement.items.length > 0
                      ? disbursement.items.map(it => ({
                          description: it.description,
                          quantity: it.quantity || 1,
                          unitPrice: it.unitPrice || it.amount,
                          amount: it.amount
                        }))
                      : [{ description: disbursement.expenseType || 'ค่าจ้าง / ค่าสินค้า', quantity: 1, unitPrice: disbursement.totalAmount, amount: disbursement.totalAmount }]
                  }
                  grossAmount={disbursement.totalAmount}
                  whtAmount={whtAmount}
                  netPaid={totalAmount}
                  payerOfficerName={disbursement.financeRecordedBy || 'ฝ่ายการเงิน'}
                  approverName={disbursement.approverName || 'ผู้อนุมัติ'}
                  payerSignature={disbursement.financeSignature}
                  approverSignature={disbursement.approverSignature}
                />
              </div>
            )}

          </div>

        </div>

      </div>

      {/* Attachment Image Lightbox */}
      {previewAttachmentUrl && (
        <div 
          className="fixed inset-0 z-60 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPreviewAttachmentUrl(null)}
          role="dialog"
          aria-modal="true"
          aria-label="พรีวิวหลักฐานการชำระเงิน"
        >
          <div className="bg-white rounded-2xl p-4 max-w-xl w-full motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-2">
              <span className="font-bold text-xs">พรีวิวหลักฐานการชำระเงิน</span>
              <button
                type="button"
                onClick={() => setPreviewAttachmentUrl(null)}
                aria-label="ปิดตัวอย่างหลักฐาน"
                className="w-8 h-8 flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {disbursement.paymentSlipName?.toLowerCase().endsWith('.pdf') ? (
              <iframe
                src={toDrivePdfPreviewUrl(previewAttachmentUrl)}
                title="Slip PDF"
                className="w-full h-[65vh] rounded-lg border border-slate-200"
              />
            ) : (
              <img
                src={normalizeGoogleDriveImageUrl(previewAttachmentUrl, 1200)}
                alt="Slip"
                referrerPolicy="no-referrer"
                className="max-h-[70vh] object-contain mx-auto rounded-lg"
              />
            )}
          </div>
        </div>
      )}

    </div>,
    document.body
  );
}
