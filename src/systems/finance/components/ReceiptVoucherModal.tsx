import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Transaction } from '../types';
import { X, Printer, CheckCircle2, Clock, FileText } from 'lucide-react';
import QRCode from 'qrcode';
import { getDocumentCompanyInfo } from './documents/types';
import { ReceiptVoucherTemplate } from './documents/ReceiptVoucherTemplates';
import { normalizeGoogleDriveImageUrl } from '../utils/imageUtils';
import { generateRVNumber } from '../utils/paymentUtils';

interface ReceiptVoucherModalProps {
  isOpen: boolean;
  onClose: () => void;
  transaction: Transaction | null;
}

export function ReceiptVoucherModal({
  isOpen,
  onClose,
  transaction
}: ReceiptVoucherModalProps) {
  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
  const [previewAttachmentUrl, setPreviewAttachmentUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!transaction) {
      setQrCodeUrl('');
      return;
    }
    const targetLink =
      transaction.paymentSlipUrl && transaction.paymentSlipUrl.startsWith('http')
        ? transaction.paymentSlipUrl.trim()
        : `RV:${transaction.docNo || transaction.id}|AMT:${transaction.debit || 0}|DATE:${transaction.date}`;

    QRCode.toDataURL(targetLink, { width: 120, margin: 1 })
      .then(url => setQrCodeUrl(url))
      .catch(() => setQrCodeUrl(''));
  }, [transaction]);

  useEffect(() => {
    if (!isOpen || !transaction) return;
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
  }, [isOpen, transaction, previewAttachmentUrl, onClose]);

  if (!isOpen || !transaction) return null;

  const companyInfo = getDocumentCompanyInfo(transaction.company);
  const isReconciled = transaction.status === 'reconciled' || transaction.status === 'cleared';
  const amount = transaction.debit || transaction.credit || 0;
  const rvNo =
    transaction.docNo && transaction.docNo.trim()
      ? transaction.docNo.trim()
      : generateRVNumber([], transaction.isoDate || transaction.date);

  const payerName =
    transaction.payeeName ||
    transaction.description ||
    transaction.category ||
    '-';

  const isInterTransfer =
    (transaction.category || '').includes('โอนระหว่างบัญชี') ||
    (transaction.category || '').includes('ย้ายเงินสด');

  const paymentMethod = isInterTransfer
    ? 'โอนเงินระหว่างบัญชีภายในกิจการ'
    : 'โอนเงินเข้าบัญชีธนาคาร';

  return createPortal(
    <div
      className="print-voucher-modal fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden print:static print:inset-auto print:z-auto print:bg-white print:p-0 print:block print:overflow-visible"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-voucher-modal-title"
    >
      <div className="bg-white rounded-2xl sm:rounded-3xl max-w-4xl w-full max-h-[92vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150 print:max-w-none print:max-h-none print:rounded-none print:border-none print:shadow-none print:overflow-visible">
        {/* Top Control Bar */}
        <div className="print-voucher-toolbar print:hidden bg-linear-to-r from-blue-50 via-white to-emerald-50 border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-100 text-[#005aa9] flex items-center justify-center font-black shadow-xs shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span id="receipt-voucher-modal-title" className="text-base font-black text-slate-900 font-mono">{rvNo}</span>
                {isReconciled ? (
                  <span className="px-2 py-0.5 bg-emerald-100 text-[#009540] border border-emerald-300 font-black text-[10px] rounded-md flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    RECEIVED · RECONCILED
                  </span>
                ) : (
                  <span className="px-2 py-0.5 bg-amber-100 text-amber-800 border border-amber-300 font-black text-[10px] rounded-md flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    รอตรวจ Statement
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 font-medium">
                {companyInfo.name} · บัญชีรับเงิน: <strong className="font-mono text-slate-700">{transaction.account}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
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

        {/* Printable A4 Container */}
        <div className="print-voucher-scroll p-4 sm:p-8 flex-1 overflow-y-auto print:max-h-none print:overflow-visible print:p-0 bg-slate-50/50 print:bg-white">
          <div className="print-a4-page max-w-[210mm] mx-auto space-y-4">
            <ReceiptVoucherTemplate
              company={companyInfo}
              rvNo={rvNo}
              rvDate={transaction.date}
              refDocNo={transaction.refDocNo || transaction.docNo || '-'}
              payerName={payerName}
              payerTaxId={transaction.payeeTaxId || ''}
              projectName={transaction.project}
              depositAccount={transaction.account}
              category={transaction.category}
              description={transaction.description}
              paymentMethod={paymentMethod}
              grossAmount={
                transaction.subTotalAmount && transaction.subTotalAmount > 0
                  ? transaction.subTotalAmount
                  : Math.max(0, amount + (transaction.whtAmount || 0) - (transaction.vatAmount || 0))
              }
              vatAmount={transaction.vatAmount || 0}
              whtAmount={transaction.whtAmount || 0}
              netReceived={amount}
              glCodeCash="1112-01"
              glCodeRevenue={isInterTransfer ? '1119-00' : '4110-01'}
              isReconciled={isReconciled}
              reconciledAt={
                transaction.reconciledAt
                  ? new Date(transaction.reconciledAt).toLocaleDateString('th-TH')
                  : undefined
              }
              remarks={transaction.remarks}
              signerOfficer={transaction.recordedBy || transaction.reconciledBy || 'เจ้าหน้าที่การเงิน'}
              signerAuditor="สมุห์บัญชี / ผู้ตรวจสอบ"
              signerManager="ผู้อำนวยการฝ่ายบัญชี/MD"
              signerReconciler={isReconciled ? transaction.reconciledBy || 'ผู้กระทบยอด' : 'รอกระทบยอด'}
            />

            {/* Attached Slip & QR Verification Strip */}
            <div className="bg-white border border-slate-300 p-3 rounded-lg flex items-center justify-between gap-3 text-[10.5px] print:rounded-none">
              <div className="space-y-1">
                <div className="font-bold text-slate-800 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#005aa9]" />
                  <span>หลักฐานอ้างอิงการรับเงินเข้าบัญชี (Statement Evidence)</span>
                </div>
                <p className="text-slate-600">
                  ผู้บันทึกรายการ: <strong>{transaction.recordedBy || transaction.reconciledBy || 'ฝ่ายการเงิน'}</strong>
                  {transaction.reconciledBy && ` · ผู้ยืนยันยอด Statement: ${transaction.reconciledBy}`}
                </p>
                {transaction.paymentSlipUrl && (
                  <div className="pt-1 flex items-center gap-2">
                    <img
                      src={normalizeGoogleDriveImageUrl(transaction.paymentSlipUrl, 300)}
                      alt="Deposit Evidence"
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 object-cover rounded border border-slate-300 cursor-pointer"
                      onClick={() => setPreviewAttachmentUrl(transaction.paymentSlipUrl!)}
                    />
                    <span className="text-[10px] text-blue-700 font-medium">แนบไฟล์หลักฐานรับเงินแล้ว</span>
                  </div>
                )}
              </div>

              {qrCodeUrl && (
                <div className="border border-slate-300 rounded bg-white p-1 text-center shrink-0">
                  <img src={qrCodeUrl} alt="RV QR" className="w-14 h-14 object-contain mx-auto" />
                  <span className="text-[8px] text-slate-500 font-mono block">RV Verify</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Attachment Lightbox */}
      {previewAttachmentUrl && (
        <div
          className="fixed inset-0 z-60 bg-black/80 flex items-center justify-center p-4 print:hidden"
          onClick={() => setPreviewAttachmentUrl(null)}
          role="dialog"
          aria-modal="true"
          aria-label="พรีวิวหลักฐานการรับเงิน"
        >
          <div className="bg-white rounded-2xl p-4 max-w-xl w-full motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-2">
              <span className="font-bold text-xs">พรีวิวหลักฐานการรับเงิน</span>
              <button
                type="button"
                onClick={() => setPreviewAttachmentUrl(null)}
                aria-label="ปิดตัวอย่างหลักฐาน"
                className="w-8 h-8 flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={normalizeGoogleDriveImageUrl(previewAttachmentUrl, 1200)}
              alt="Evidence"
              referrerPolicy="no-referrer"
              className="max-h-[70vh] object-contain mx-auto rounded-lg"
            />
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
