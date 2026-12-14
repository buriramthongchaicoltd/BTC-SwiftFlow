/**
 * src/components/documents/AdditionalDocumentForms.tsx
 * รหัสแบบฟอร์มเอกสารมาตรฐานเพิ่มเติม 5 ฉบับ
 * ครบวงจรการเงิน บัญชี ภาษี และหักหนี้ช่างเหมา
 */

import {
  CheckCircle2,
  Eye
} from 'lucide-react';
import { thaiBahtText, fmtNum, formatDocDate, CompanyInfo, DEFAULT_COMPANY_INFO } from './types';
import { DBMTemplate } from './DBMTemplate';
import { UnifiedDocumentHeader, UnifiedSignatureGrid } from './DocumentSharedLayout';
import { getCompanyDocumentTheme } from '../../utils/thaiBahtText';
import { formatSignerDisplay } from '../../utils/paymentUtils';
import { normalizeGoogleDriveImageUrl } from '../../utils/imageUtils';
import { formatThaiDateDisplay } from '../../services/btcFlowWorkspaceService';

export { DBMTemplate };

// -------------------------------------------------------------------------
// 10. ใบสำคัญจ่าย (PV - Payment Voucher)
// -------------------------------------------------------------------------
export interface PaymentVoucherItem {
  description: string;
  quantity?: number;
  unitPrice?: number;
  amount: number;
}

export function PaymentVoucherTemplate({
  company = DEFAULT_COMPANY_INFO,
  pvNo = '',
  pvDate = '',
  refDocNo = '',
  dbmNo = '',
  payeeName = '',
  payeeTaxId = '',
  payeeBranch = '',
  payeeAddress = '',
  payeeBank = '',
  projectName = '',
  expenseType = '',
  payerAccount = '',
  description = '',
  chequeNo = '',
  taxInvoiceNo = '',
  whtCertNo = '',
  glCodeGross = '-',
  glCodeVat = '-',
  glCodeWht = '-',
  glCodeRetention = '-',
  glCodeCash = '-',
  payerBankLabel = '',
  grossAmount = 0,
  vatAmount = 0,
  whtPercent = 0,
  whtAmount = 0,
  retentionAmount = 0,
  netPaid = 0,
  paymentMethod = '',
  items = [],
  isPaid = false,
  paidDate = '',
  financeRecordedBy = '',
  paymentSlipUrl = '',
  paymentSlipName = '',
  onPreviewSlip,
  qrCodeUrl = '',
  approvalMode = '',
  signerOfficer = '........................................',
  signerAuditor = '........................................',
  signerManager = '........................................',
  requesterDate = '',
  reviewerDate = '',
  approverDate = '',
  payerDate = '',
  reviewerIsActing = false,
  reviewerActualSigner = '',
  approverIsActing = false,
  approverActualSigner = '',
  requesterSignature = '',
  reviewerSignature = '',
  approverSignature = '',
  payerSignature = ''
}: {
  company?: CompanyInfo;
  pvNo?: string;
  pvDate?: string;
  refDocNo?: string;
  dbmNo?: string;
  payeeName?: string;
  payeeTaxId?: string;
  payeeBranch?: string;
  payeeAddress?: string;
  payeeBank?: string;
  projectName?: string;
  expenseType?: string;
  payerAccount?: string;
  description?: string;
  chequeNo?: string;
  taxInvoiceNo?: string;
  whtCertNo?: string;
  glCodeGross?: string;
  glCodeVat?: string;
  glCodeWht?: string;
  glCodeRetention?: string;
  glCodeCash?: string;
  payerBankLabel?: string;
  grossAmount?: number;
  vatAmount?: number;
  whtPercent?: number;
  whtAmount?: number;
  retentionAmount?: number;
  netPaid?: number;
  paymentMethod?: string;
  items?: PaymentVoucherItem[];
  isPaid?: boolean;
  paidDate?: string;
  financeRecordedBy?: string;
  paymentSlipUrl?: string;
  paymentSlipName?: string;
  onPreviewSlip?: (url: string) => void;
  qrCodeUrl?: string;
  approvalMode?: string;
  signerOfficer?: string;
  signerAuditor?: string;
  signerManager?: string;
  requesterDate?: string;
  reviewerDate?: string;
  approverDate?: string;
  payerDate?: string;
  reviewerIsActing?: boolean;
  reviewerActualSigner?: string;
  approverIsActing?: boolean;
  approverActualSigner?: string;
  requesterSignature?: string;
  reviewerSignature?: string;
  approverSignature?: string;
  payerSignature?: string;
}) {
  const showGlCol = [glCodeGross, glCodeVat, glCodeWht, glCodeRetention, glCodeCash].some(
    (code) => code && code !== '-'
  );
  const resolvedPaid = isPaid || (Boolean(pvNo) && netPaid > 0);
  const resolvedPaidDate = formatThaiDateDisplay(paidDate || pvDate, '-');
  const resolvedDbmNo = dbmNo || refDocNo;
  const hasAnySignature = Boolean(
    requesterSignature || reviewerSignature || approverSignature || payerSignature || approvalMode === 'paper_signed'
  );
  let rowNo = 1;

  return (
    <div className="space-y-4 text-slate-900 font-sans text-xs bg-white p-6 border border-slate-300 print:border-none print:p-4 relative overflow-hidden">
      {/* OFFICIAL "PAID" RUBBER STAMP */}
      {resolvedPaid && (
        <div className="absolute top-6 right-6 z-10 pointer-events-none select-none rotate-[-12deg] opacity-90">
          <div className="border-4 border-red-600 rounded-2xl px-4 py-1.5 text-center bg-red-50/20 backdrop-blur-2xs shadow-xs">
            <div className="text-2xl font-black font-mono tracking-widest text-red-600 uppercase">
              ★ PAID ★
            </div>
            <div className="text-[10px] font-black text-red-700 uppercase tracking-wider">
              ชำระเงินเรียบร้อยแล้ว
            </div>
            <div className="text-[9px] font-mono text-red-600 border-t border-red-400 mt-0.5 pt-0.5">
              {formatThaiDateDisplay(paidDate || pvDate, 'DATE PAID')}
            </div>
          </div>
        </div>
      )}

      <UnifiedDocumentHeader
        company={company}
        tagText="Official Payment Voucher"
        tagClass="border-emerald-800 bg-emerald-50 text-emerald-950"
        titleTh="ใบสำคัญจ่าย"
        titleEn={`PAYMENT VOUCHER (${company.logoText || 'CO'})`}
        rightPaddingClass={resolvedPaid ? 'pr-28 sm:pr-32' : ''}
      />

      {/* PV Info Bar */}
      <div className="grid grid-cols-12 gap-3 text-[11px] py-1 border-b border-slate-200">
        <div className="col-span-7 space-y-1">
          <div className="flex">
            <span className="font-bold text-slate-900 w-28 shrink-0">จ่ายให้ (Payee) :</span>
            <span className="text-slate-900 font-bold flex-1">
              {payeeName || '-'}
              {payeeTaxId && (
                <span className="ml-2 text-[10px] font-mono font-normal text-slate-600">
                  (Tax ID: {payeeTaxId}{payeeBranch ? ` · ${payeeBranch}` : ''})
                </span>
              )}
            </span>
          </div>
          {payeeAddress && (
            <div className="flex">
              <span className="font-bold text-slate-900 w-28 shrink-0">ที่อยู่ผู้รับเงิน :</span>
              <span className="text-slate-700 flex-1 text-[10px]">{payeeAddress}</span>
            </div>
          )}
          <div className="flex">
            <span className="font-bold text-slate-900 w-28 shrink-0">บัญชีรับเงิน :</span>
            <span className="font-mono text-slate-800 flex-1">{payeeBank || '-'}</span>
          </div>
          <div className="flex">
            <span className="font-bold text-slate-900 w-28 shrink-0">โครงการ :</span>
            <span className="text-slate-800 font-medium flex-1">{projectName || '-'}</span>
          </div>
          <div className="flex">
            <span className="font-bold text-slate-900 w-28 shrink-0">ประเภทรายจ่าย :</span>
            <span className="text-slate-800 flex-1">{expenseType || description || '-'}</span>
          </div>
          <div className="flex">
            <span className="font-bold text-slate-900 w-28 shrink-0">รูปแบบการชำระ :</span>
            <span className="text-emerald-800 font-bold flex-1">{paymentMethod || '-'}</span>
          </div>
          <div className="flex">
            <span className="font-bold text-slate-900 w-28 shrink-0">ตัดจ่ายจากบัญชี :</span>
            <span className="font-mono text-slate-800 flex-1">{payerAccount || '-'}</span>
          </div>
        </div>

        <div className="col-span-5 space-y-1 border-l border-slate-200 pl-3">
          <div className="flex justify-between">
            <span className="font-bold text-slate-900">เลขที่ PV :</span>
            <span className="font-mono font-black text-blue-900 text-xs">{pvNo || '-'}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-bold text-slate-900">เลขที่ใบขอเบิก :</span>
            <span className="font-mono font-bold text-slate-900">{resolvedDbmNo || '-'}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-bold text-slate-900">วันที่จ่ายเงิน :</span>
            <span className="text-slate-900 font-bold">{resolvedPaidDate}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-bold text-slate-900">เลขที่เช็ค/Ref :</span>
            <span className="font-mono text-slate-800">{chequeNo || '-'}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-bold text-slate-900">เอกสารอ้างอิง :</span>
            <span className="font-mono text-slate-800">{refDocNo || '-'}</span>
          </div>
          {taxInvoiceNo && (
            <div className="flex justify-between">
              <span className="font-bold text-slate-900">ใบกำกับภาษี :</span>
              <span className="font-mono text-slate-800">{taxInvoiceNo}</span>
            </div>
          )}
          {whtCertNo && (
            <div className="flex justify-between">
              <span className="font-bold text-slate-900">เลขที่ 50 ทวิ :</span>
              <span className="font-mono text-rose-800 font-bold">{whtCertNo}</span>
            </div>
          )}
        </div>
      </div>

      {/* Items Breakdown Table (when items exist) */}
      {items.length > 0 && (
        <div className="border border-slate-900 overflow-x-auto rounded-xs">
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr className="bg-slate-100 text-black border-b border-slate-900 text-center font-bold">
                <th className="py-1.5 px-2 border-r border-slate-900 w-12">ลำดับ</th>
                <th className="py-1.5 px-3 border-r border-slate-900 text-left">รายการ / Description</th>
                <th className="py-1.5 px-2 border-r border-slate-900 text-center w-16">จำนวน</th>
                <th className="py-1.5 px-2 border-r border-slate-900 text-right w-24">ราคา/หน่วย</th>
                <th className="py-1.5 px-3 text-right w-32">จำนวนเงิน (บาท)</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => (
                <tr key={idx} className="border-b border-slate-200">
                  <td className="py-1 px-2 border-r border-slate-900 text-center font-mono">{idx + 1}</td>
                  <td className="py-1 px-3 border-r border-slate-900 text-left">{item.description}</td>
                  <td className="py-1 px-2 border-r border-slate-900 text-center font-mono">{item.quantity || 1}</td>
                  <td className="py-1 px-2 border-r border-slate-900 text-right font-mono">
                    {item.unitPrice ? fmtNum(item.unitPrice) : '-'}
                  </td>
                  <td className="py-1 px-3 text-right font-mono font-medium">
                    {item.amount < 0 ? (
                      <span className="text-red-700 font-bold">({fmtNum(Math.abs(item.amount))})</span>
                    ) : (
                      fmtNum(item.amount)
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Double-Entry Accounting Summary (Dr. / Cr.) */}
      <div className="border border-slate-900 rounded-xs overflow-hidden text-[10.5px]">
        <div className="bg-slate-100 px-3 py-1 font-bold text-slate-900 border-b border-slate-900 flex justify-between">
          <span>สรุปการบันทึกคู่บัญชี (Accounting Journal Entry Dr. / Cr.)</span>
          <span className="font-mono text-[9.5px] text-slate-500">Tax &amp; Accounting Compliance</span>
        </div>
        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-slate-50 font-bold border-b border-slate-900 text-slate-900 text-center">
              <th className="border-r border-slate-900 p-1.5 w-10">ลำดับ</th>
              <th className="border-r border-slate-900 p-1.5 text-left">รายการบัญชี / วัตถุประสงค์</th>
              {showGlCol && (
                <th className="border-r border-slate-900 p-1.5 text-center w-24">รหัสบัญชี GL</th>
              )}
              <th className="border-r border-slate-900 p-1.5 text-right w-28">เดบิต Dr. (บาท)</th>
              <th className="p-1.5 text-right w-28">เครดิต Cr. (บาท)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-300">
            <tr>
              <td className="border-r border-slate-900 p-1.5 text-center">{rowNo++}</td>
              <td className="border-r border-slate-900 p-1.5 font-semibold">
                {description || expenseType || 'รายการค่าใช้จ่าย / ซื้อสินค้าหรือบริการ'}
              </td>
              {showGlCol && (
                <td className="border-r border-slate-900 p-1.5 text-center font-mono text-slate-600">{glCodeGross}</td>
              )}
              <td className="border-r border-slate-900 p-1.5 text-right font-mono font-bold">{fmtNum(grossAmount)}</td>
              <td className="p-1.5 text-right font-mono text-slate-400">-</td>
            </tr>
            {vatAmount > 0 && (
              <tr>
                <td className="border-r border-slate-900 p-1.5 text-center">{rowNo++}</td>
                <td className="border-r border-slate-900 p-1.5 font-semibold">
                  ภาษีซื้อ (Input VAT 7%)
                </td>
                {showGlCol && (
                  <td className="border-r border-slate-900 p-1.5 text-center font-mono text-slate-600">{glCodeVat}</td>
                )}
                <td className="border-r border-slate-900 p-1.5 text-right font-mono font-bold">{fmtNum(vatAmount)}</td>
                <td className="p-1.5 text-right font-mono text-slate-400">-</td>
              </tr>
            )}
            {whtAmount > 0 && (
              <tr className="bg-rose-50/30 text-rose-900">
                <td className="border-r border-slate-900 p-1.5 text-center">{rowNo++}</td>
                <td className="border-r border-slate-900 p-1.5">
                  ภาษีเงินได้หัก ณ ที่จ่ายค้างจ่าย (Withholding Tax{whtPercent > 0 ? ` ${whtPercent}%` : ''})
                </td>
                {showGlCol && (
                  <td className="border-r border-slate-900 p-1.5 text-center font-mono text-slate-600">{glCodeWht}</td>
                )}
                <td className="border-r border-slate-900 p-1.5 text-right font-mono text-slate-400">-</td>
                <td className="p-1.5 text-right font-mono font-bold text-rose-700">{fmtNum(whtAmount)}</td>
              </tr>
            )}
            {retentionAmount > 0 && (
              <tr className="bg-amber-50/40 text-amber-950">
                <td className="border-r border-slate-900 p-1.5 text-center">{rowNo++}</td>
                <td className="border-r border-slate-900 p-1.5">
                  เงินประกันผลงานหักไว้ (Retention Payable)
                </td>
                {showGlCol && (
                  <td className="border-r border-slate-900 p-1.5 text-center font-mono text-slate-600">{glCodeRetention}</td>
                )}
                <td className="border-r border-slate-900 p-1.5 text-right font-mono text-slate-400">-</td>
                <td className="p-1.5 text-right font-mono font-bold text-amber-800">{fmtNum(retentionAmount)}</td>
              </tr>
            )}
            <tr className="bg-emerald-50/40 text-emerald-950 font-bold">
              <td className="border-r border-slate-900 p-1.5 text-center">{rowNo}</td>
              <td className="border-r border-slate-900 p-1.5">
                {payerBankLabel || payerAccount || 'บัญชีเงินฝากธนาคาร / เงินสด'}
              </td>
              {showGlCol && (
                <td className="border-r border-slate-900 p-1.5 text-center font-mono text-slate-600">{glCodeCash}</td>
              )}
              <td className="border-r border-slate-900 p-1.5 text-right font-mono text-slate-400">-</td>
              <td className="p-1.5 text-right font-mono font-bold text-emerald-800">{fmtNum(netPaid)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr className="bg-slate-100 font-extrabold border-t-2 border-slate-900 text-[11px]">
              <td colSpan={showGlCol ? 3 : 2} className="border-r border-slate-900 p-2 text-right">
                ยอดรวมดุลบัญชี (Total Balanced Dr. = Cr.):
              </td>
              <td className="border-r border-slate-900 p-2 text-right text-indigo-950 font-mono">
                {fmtNum(grossAmount + vatAmount)}
              </td>
              <td className="p-2 text-right text-indigo-950 font-mono">
                {fmtNum(whtAmount + retentionAmount + netPaid)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Net Total & Thai Words */}
      <div className="border border-emerald-600 bg-emerald-50/40 p-2.5 rounded-lg flex items-center justify-between">
        <div className="flex-1 text-center font-bold text-xs text-slate-800">
          ({netPaid > 0 ? `-${thaiBahtText(netPaid)}-` : '-'})
        </div>
        <div className="text-right pl-4">
          <span className="text-xs font-bold text-slate-700 mr-3">ยอดเงินจ่ายสุทธิ (Net Total)</span>
          <span className="text-lg font-black font-mono text-emerald-950">
            {fmtNum(netPaid)} บาท
          </span>
        </div>
      </div>

      {/* Attached Slip & QR Code section */}
      {(paymentSlipUrl || qrCodeUrl || financeRecordedBy || chequeNo) && (
        <div className="grid grid-cols-4 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200 text-[11px]">
          <div className="col-span-3 space-y-1">
            <div className="font-bold text-slate-800 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#009540]" />
              <span>หลักฐานการชำระเงินที่บันทึกเข้าระบบ:</span>
            </div>
            <div className="text-[10px] text-slate-600">
              • ผู้จ่ายเงิน: <strong>{financeRecordedBy || 'ฝ่ายการเงิน'}</strong>
            </div>
            <div className="text-[10px] text-slate-600">
              • เลขที่ทำรายการ/เช็ค: <strong>{chequeNo || 'ชำระผ่านระบบอินเทอร์เน็ตแบงก์กิ้ง'}</strong>
            </div>
            {paymentSlipUrl && (
              <div className="pt-1 flex items-center gap-2">
                {paymentSlipName?.toLowerCase().endsWith('.pdf') ? (
                  <button
                    type="button"
                    onClick={() => onPreviewSlip?.(paymentSlipUrl)}
                    className="px-2 py-1 bg-red-50 border border-red-200 text-red-700 rounded text-[10px] font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <Eye className="w-3 h-3" />
                    <span>PDF สลิป</span>
                  </button>
                ) : (
                  <img
                    src={normalizeGoogleDriveImageUrl(paymentSlipUrl, 300)}
                    alt="Slip"
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 object-cover rounded border border-slate-300 cursor-pointer"
                    onClick={() => onPreviewSlip?.(paymentSlipUrl)}
                  />
                )}
                <span className="text-[10px] text-blue-700 font-medium">แนบไฟล์สลิปเรียบร้อยแล้ว</span>
              </div>
            )}
          </div>

          <div className="border border-slate-300 rounded-lg bg-white p-1 text-center flex flex-col items-center justify-center">
            {qrCodeUrl ? (
              <img src={qrCodeUrl} alt="QR Code" className="w-16 h-16 object-contain" />
            ) : (
              <div className="w-16 h-16 bg-slate-100 flex items-center justify-center text-[9px] text-slate-400">
                QR Code
              </div>
            )}
            <span className="text-[8px] text-slate-500 font-mono mt-0.5">สแกนตรวจสลิป</span>
          </div>
        </div>
      )}

      <UnifiedSignatureGrid
        columns={4}
        compact
        slots={[
          {
            roleLabel: 'ผู้ขอเบิก / จัดทำ',
            signerName: signerOfficer,
            date: requesterDate,
            dateFallback: '....................',
            signatureImage: requesterSignature || undefined,
            showDateLine: true,
          },
          {
            roleLabel: 'ผู้ตรวจสอบ',
            signerName: formatSignerDisplay(signerAuditor, reviewerIsActing, reviewerActualSigner) || signerAuditor || '-',
            date: reviewerDate,
            dateFallback: '....................',
            signatureImage: reviewerSignature || undefined,
          },
          {
            roleLabel: 'ผู้อนุมัติจ่าย (MD)',
            signerName: formatSignerDisplay(signerManager, approverIsActing, approverActualSigner) || signerManager || '-',
            date: approverDate,
            dateFallback: '....................',
            signatureImage: approverSignature || undefined,
            customStatusNode:
              !approverSignature && approvalMode === 'paper_signed' ? (
                <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[8.5px] font-bold">
                  อนุมัติจากเอกสารเซ็นสด
                </span>
              ) : undefined,
          },
          {
            roleLabel: 'ผู้จ่ายเงิน (Payer)',
            signerName: financeRecordedBy || 'ฝ่ายการเงิน',
            date: payerDate,
            dateFallback: '....................',
            signatureImage: payerSignature || undefined,
            cellBgClass: 'bg-emerald-50/20',
          },
        ]}
      />
    </div>
  );
}

// -------------------------------------------------------------------------
// 12. หนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ)
// -------------------------------------------------------------------------
export function WithholdingTax50TwiTemplate({
  company = DEFAULT_COMPANY_INFO,
  bookNo = '',
  docNo = '',
  docDate = '',
  payeeName = '',
  payeeTaxId = '',
  payeeBranch = '',
  payeeAddress = '',
  incomeType = '',
  incomeDescription = '',
  incomeAmount = 0,
  taxRate = 0,
  taxAmount = 0,
  taxFormType = '',
  taxCondition = '1'
}: {
  company?: CompanyInfo;
  bookNo?: string;
  docNo?: string;
  docDate?: string;
  payeeName?: string;
  payeeTaxId?: string;
  payeeBranch?: string;
  payeeAddress?: string;
  incomeType?: string;
  incomeDescription?: string;
  incomeAmount?: number;
  taxRate?: number;
  taxAmount?: number;
  taxFormType?: 'ภ.ง.ด.1ก' | 'ภ.ง.ด.2' | 'ภ.ง.ด.3' | 'ภ.ง.ด.53' | '';
  taxCondition?: '1' | '2' | '3' | '4';
}) {
  const companyTheme = getCompanyDocumentTheme(company.logoText || company.name);
  return (
    <div className="space-y-3 text-slate-900 font-sans text-xs bg-white p-6 border border-slate-300 print:border-none print:p-0">
      <div className={`border-t-4 ${companyTheme.borderAccentClass} pt-2.5 flex justify-between items-start border-b-2 border-slate-900 pb-2`}>
        <div>
          <span className="inline-block px-1.5 py-0.5 bg-slate-100 text-slate-900 border border-slate-400 text-[9px] font-black uppercase rounded-xs">แบบ 50 ทวิ</span>
          <h2 className="text-sm font-black mt-1">หนังสือรับรองการหักภาษี ณ ที่จ่าย</h2>
          <p className="text-[10px] text-slate-600">ตามมาตรา 50 ทวิ แห่งประมวลรัษฎากร</p>
        </div>
        <div className="text-right text-[10px]">
          <p><strong>เล่มที่:</strong> <span className="font-mono tabular-nums">{bookNo || '-'}</span></p>
          <p><strong>เลขที่:</strong> <span className="font-mono tabular-nums font-bold text-slate-950">{docNo || '-'}</span></p>
          <p><strong>วันที่ออกหนังสือ:</strong> <span className="tabular-nums">{formatDocDate(docDate, '-')}</span></p>
        </div>
      </div>

      {/* Payer */}
      <div className="border border-slate-900 p-2 space-y-0.5 text-[10px] bg-slate-50/40">
        <p className="font-bold text-slate-950 text-[10.5px]">1. ผู้มีหน้าที่หักภาษี ณ ที่จ่าย:</p>
        <p><strong>ชื่อ:</strong> {company.name}</p>
        <p><strong>เลขประจำตัวผู้เสียภาษีอากร:</strong> <span className="font-mono font-bold text-slate-950 tracking-wider">{company.taxId}</span></p>
        <p><strong>ที่อยู่:</strong> {company.address}</p>
      </div>

      {/* Payee */}
      <div className="border border-slate-900 p-2 space-y-0.5 text-[10px] bg-slate-50/40">
        <p className="font-bold text-slate-950 text-[10.5px]">2. ผู้ถูกหักภาษี ณ ที่จ่าย:</p>
        <p><strong>ชื่อ:</strong> <span className="font-bold">{payeeName || '-'}</span></p>
        <p>
          <strong>เลขประจำตัวประชาชน / ผู้เสียภาษี:</strong> <span className="font-mono font-bold text-slate-950 tracking-wider">{payeeTaxId || '-'}</span>
          {payeeBranch ? <span className="ml-2 text-slate-600">({payeeBranch})</span> : null}
        </p>
        <p><strong>ที่อยู่:</strong> {payeeAddress || '-'}</p>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[10px] font-bold p-1.5 bg-slate-100 border border-slate-300">
        <span>ลำดับที่ในแบบยื่นภาษี:</span>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={taxFormType === 'ภ.ง.ด.1ก'} readOnly />
          <span>(1) ภ.ง.ด.1ก</span>
        </label>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={taxFormType === 'ภ.ง.ด.2'} readOnly />
          <span>(2) ภ.ง.ด.2</span>
        </label>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={taxFormType === 'ภ.ง.ด.3'} readOnly />
          <span>(3) ภ.ง.ด.3 (บุคคลธรรมดา)</span>
        </label>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={taxFormType === 'ภ.ง.ด.53'} readOnly />
          <span>(4) ภ.ง.ด.53 (นิติบุคคล)</span>
        </label>
      </div>

      <table className="w-full text-[10px] border-collapse border border-slate-900">
        <thead>
          <tr className="bg-slate-100 font-bold border-b border-slate-900 text-center">
            <th className="border-r border-slate-900 p-1.5 text-left">ประเภทเงินได้พึงประเมินที่จ่าย</th>
            <th className="border-r border-slate-900 p-1.5 w-24">วัน เดือน ปี ที่จ่าย</th>
            <th className="border-r border-slate-900 p-1.5 text-right w-28">จำนวนเงินที่จ่าย</th>
            <th className="border-r border-slate-900 p-1.5 text-right w-28">ภาษีที่หักและนำส่ง ({taxRate > 0 ? `${taxRate}%` : incomeAmount > 0 && taxAmount > 0 ? `${((taxAmount / incomeAmount) * 100).toFixed(1).replace(/\.0$/, '')}%` : '0%'})</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border-r border-slate-900 p-2">
              <span className="font-bold">{incomeType}</span>
              {incomeDescription && (
                <span className="block text-[9px] text-slate-500">{incomeDescription}</span>
              )}
            </td>
            <td className="border-r border-slate-900 p-2 text-center tabular-nums">{formatDocDate(docDate, '-')}</td>
            <td className="border-r border-slate-900 p-2 text-right font-mono tabular-nums font-bold">{fmtNum(incomeAmount)}</td>
            <td className="border-r border-slate-900 p-2 text-right font-mono tabular-nums font-bold text-rose-800">{fmtNum(taxAmount)}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr className="bg-slate-100 font-bold border-t-2 border-slate-900">
            <td colSpan={2} className="border-r border-slate-900 p-1.5 text-right">รวมเงินที่จ่ายและภาษีที่หักนำส่ง:</td>
            <td className="border-r border-slate-900 p-1.5 text-right font-mono tabular-nums">{fmtNum(incomeAmount)}</td>
            <td className="border-r border-slate-900 p-1.5 text-right font-mono tabular-nums text-rose-800 font-extrabold">{fmtNum(taxAmount)}</td>
          </tr>
          <tr className="bg-emerald-50/50 border-t border-slate-300">
            <td colSpan={4} className="p-2 text-center font-bold text-indigo-950 text-[10.5px]">
              รวมเงินภาษีที่หักนำส่ง (ตัวอักษร): ({taxAmount > 0 ? `-${thaiBahtText(taxAmount)}-` : '-'})
            </td>
          </tr>
        </tfoot>
      </table>

      <div className="border border-slate-900 p-3 flex justify-between items-center text-[10px]">
        <div className="space-y-1">
          <p className="font-bold">ผู้จ่ายเงิน / เงื่อนไขการหักภาษี:</p>
          <p>[ {taxCondition === '1' ? '✓' : ' '} ] (1) หัก ณ ที่จ่าย</p>
          <p>[ {taxCondition === '2' ? '✓' : ' '} ] (2) ออกให้ตลอดไป &nbsp; [ {taxCondition === '3' ? '✓' : ' '} ] (3) ออกให้ครั้งเดียว</p>
        </div>
        <div className="text-center space-y-2 min-w-[220px]">
          <p className="font-bold">ลงชื่อ ..................................................... ผู้จ่ายเงิน</p>
          <p className="text-[9.5px]">({company.name})</p>
          <p className="text-[9px] text-slate-500">ประทับตรานิติบุคคล</p>
        </div>
      </div>
    </div>
  );
}

// -------------------------------------------------------------------------
// 13. ใบสำคัญหักค่าวัสดุผู้รับเหมา / Backcharge (DED - Material Backcharge)
// -------------------------------------------------------------------------
export interface BackchargeVoucherItem {
  description: string;
  refNo?: string;
  doNo?: string;
  poNo?: string;
  date?: string;
  qtyText?: string;
  qty?: number;
  unit?: string;
  unitPrice?: number;
  amount: number;
}

export function MaterialBackchargeTemplate({
  company = DEFAULT_COMPANY_INFO,
  backchargeNo = '',
  date = '',
  subcontractNo = '',
  contractorName = '',
  targetPayeeName = '',
  targetPayeeTaxId = '',
  deductPeriod = '',
  docCountText = '',
  projectName = '',
  items = [],
  calculatedTotal,
  diffAmount = 0,
  totalBackchargeAmount = 0,
  notes = ''
}: {
  company?: CompanyInfo;
  backchargeNo?: string;
  date?: string;
  subcontractNo?: string;
  contractorName?: string;
  targetPayeeName?: string;
  targetPayeeTaxId?: string;
  deductPeriod?: string;
  docCountText?: string;
  projectName?: string;
  items?: BackchargeVoucherItem[];
  calculatedTotal?: number;
  diffAmount?: number;
  totalBackchargeAmount?: number;
  notes?: string;
}) {
  const effectiveCalcTotal = calculatedTotal !== undefined ? calculatedTotal : totalBackchargeAmount;
  const effectivePeriod = deductPeriod || subcontractNo || '-';
  const effectiveCount = docCountText || (items.length > 0 ? `${items.length} รายการ` : '-');

  return (
    <div className="space-y-4 text-slate-900 font-sans text-[11px] leading-relaxed bg-white p-6 border border-slate-300 print:border-none print:p-0 flex flex-col justify-between">
      <div className="space-y-4">
        <UnifiedDocumentHeader
          company={company}
          tagText="ใบหักผู้รับเหมา / Backcharge"
          tagClass="border-rose-800 bg-rose-50 text-rose-950"
          titleTh="ใบสำคัญตัดหักค่าวัสดุผู้รับเหมา"
          titleEn="MATERIAL BACKCHARGE VOUCHER (DED)"
          projectLine={projectName ? `โครงการ: ${projectName}` : undefined}
          docNo={backchargeNo || '-'}
          docDateLabel="วันที่ตัดหัก"
          docDate={date}
        />

        {/* Meta Box */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 border border-slate-300 p-3 text-xs bg-slate-50/40">
          <div>
            <span className="text-slate-500">ผู้รับเหมา / ช่างผู้เบิก: </span>
            <span className="font-semibold">{contractorName || '-'}</span>
            {targetPayeeName && (
              <span className="ml-1.5 text-[11px] text-slate-700">
                (เฉพาะ: <strong>{targetPayeeName}</strong>
                {targetPayeeTaxId ? ` · ${targetPayeeTaxId}` : ''})
              </span>
            )}
          </div>
          <div>
            <span className="text-slate-500">งวดงานที่ตัดหัก: </span>
            <span className="font-semibold">{effectivePeriod}</span>
          </div>
          <div>
            <span className="text-slate-500">วันที่ตัดหักค่างวด: </span>
            <span className="font-mono tabular-nums">{formatDocDate(date, '-')}</span>
          </div>
          <div>
            <span className="text-slate-500">รายการประกอบ: </span>
            <span className="font-mono tabular-nums">{effectiveCount}</span>
          </div>
        </div>

        {/* Items Table (Unified 7-column layout matching Procurement DED voucher) */}
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-400 px-2 py-1.5 text-center w-9">ลำดับ</th>
              <th className="border border-slate-400 px-2 py-1.5 text-center w-24">เลขที่ DO</th>
              <th className="border border-slate-400 px-2 py-1.5 text-center w-24">เลขที่ PO</th>
              <th className="border border-slate-400 px-2 py-1.5 text-center w-20">วันที่รับ</th>
              <th className="border border-slate-400 px-2 py-1.5 text-left">รายการ / สเปค / งาน</th>
              <th className="border border-slate-400 px-2 py-1.5 text-right w-24">จำนวน</th>
              <th className="border border-slate-400 px-2 py-1.5 text-right w-24">มูลค่า (บาท)</th>
            </tr>
          </thead>
          <tbody>
            {items.length > 0 ? (
              items.map((item, idx) => {
                const resolvedDo = item.doNo || item.refNo || '-';
                const resolvedPo = item.poNo || '-';
                const resolvedQtyText =
                  item.qtyText ||
                  (item.qty !== undefined ? `${item.qty}${item.unit ? ` ${item.unit}` : ''}` : '-');
                return (
                  <tr key={idx}>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">
                      {resolvedDo}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">
                      {resolvedPo}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">
                      {item.date || '-'}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5">{item.description}</td>
                    <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums">
                      {resolvedQtyText}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums">
                      {fmtNum(item.amount)}
                    </td>
                  </tr>
                );
              })
            ) : (
              [1, 2].map((rowNo) => (
                <tr key={rowNo}>
                  <td className="border border-slate-300 px-2 py-2 text-center text-slate-400">{rowNo}</td>
                  <td className="border border-slate-300 px-2 py-2">&nbsp;</td>
                  <td className="border border-slate-300 px-2 py-2">&nbsp;</td>
                  <td className="border border-slate-300 px-2 py-2">&nbsp;</td>
                  <td className="border border-slate-300 px-2 py-2">&nbsp;</td>
                  <td className="border border-slate-300 px-2 py-2">&nbsp;</td>
                  <td className="border border-slate-300 px-2 py-2">&nbsp;</td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4} rowSpan={3} className="border border-slate-400 p-2 align-top">
                <strong>หมายเหตุการหักเงิน:</strong> {notes || '-'}
              </td>
              <td colSpan={2} className="border border-slate-400 px-2 py-1 text-right font-medium">
                ยอดรวมค่าวัสดุคำนวณ (รวม VAT)
              </td>
              <td className="border border-slate-400 px-2 py-1 text-right font-mono tabular-nums font-medium">
                {fmtNum(effectiveCalcTotal)}
              </td>
            </tr>
            <tr>
              <td colSpan={2} className="border border-slate-400 px-2 py-1 text-right font-medium">
                ผลต่าง (+/-)
              </td>
              <td className="border border-slate-400 px-2 py-1 text-right font-mono tabular-nums">
                {fmtNum(diffAmount)}
              </td>
            </tr>
            <tr className="bg-slate-100">
              <td colSpan={2} className="border border-slate-400 px-2 py-1.5 text-right font-bold">
                ยอดหักค่างวดสุทธิ
              </td>
              <td className="border border-slate-400 px-2 py-1.5 text-right font-mono tabular-nums font-bold text-rose-800">
                {fmtNum(totalBackchargeAmount)}
              </td>
            </tr>
            <tr>
              <td colSpan={7} className="border border-slate-400 px-2 py-1.5 text-center font-semibold">
                {totalBackchargeAmount > 0 ? thaiBahtText(totalBackchargeAmount) : '-'}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <UnifiedSignatureGrid
        columns={3}
        slots={[
          {
            roleLabel: 'ผู้จัดทำ / จัดซื้อโครงการ',
            date: date,
          },
          {
            roleLabel: 'ผู้รับเหมา / ผู้รับทราบยอดหัก',
            signerName: contractorName,
            cellBgClass: 'bg-slate-50/50',
          },
          {
            roleLabel: 'ผู้อนุมัติ / ผู้จัดการโครงการ',
            date: date,
          },
        ]}
      />
    </div>
  );
}

// -------------------------------------------------------------------------
// 14. ใบสรุปตรวจรับวางบิลร้านค้า/ค่าบรรทุก/น้ำมัน (SUPPLIER BILLING RECEIPT)
// -------------------------------------------------------------------------
export interface SupplierBillingSlipItem {
  date?: string;
  taxInvNo?: string;
  doNo?: string;
  poNo?: string;
  description: string;
  qtyText?: string;
  amount: number;
}

export function SupplierBillingSlipTemplate({
  company = DEFAULT_COMPANY_INFO,
  titleOverride = '',
  billingNo = '',
  invoiceNo = '',
  billingPeriod = '',
  billDate = '',
  receivedDate = '',
  dueDate = '',
  statusText = '',
  rrNo = '',
  paidDate = '',
  paymentMethod = '',
  instrumentNo = '',
  instrumentDueDate = '',
  vendorName = '',
  vendorTaxId = '',
  vendorBranch = '',
  vendorPnd = '',
  isVatRegistered,
  vendorBankText = '',
  hasBankMismatchWarning = false,
  isPartnerSnapshot = false,
  creditDays = 0,
  projectName = '',
  items = [],
  subTotal = 0,
  hasVat = true,
  vatAmount = 0,
  whtRate = 0,
  whtAmount = 0,
  grandTotal = 0,
  netPayable,
  notes = '',
  poAuditOverrideNote = '',
  isFreight = false
}: {
  company?: CompanyInfo;
  titleOverride?: string;
  billingNo?: string;
  invoiceNo?: string;
  billingPeriod?: string;
  billDate?: string;
  receivedDate?: string;
  dueDate?: string;
  statusText?: string;
  rrNo?: string;
  paidDate?: string;
  paymentMethod?: string;
  instrumentNo?: string;
  instrumentDueDate?: string;
  vendorName?: string;
  vendorTaxId?: string;
  vendorBranch?: string;
  vendorPnd?: string;
  isVatRegistered?: boolean;
  vendorBankText?: string;
  hasBankMismatchWarning?: boolean;
  isPartnerSnapshot?: boolean;
  creditDays?: number;
  projectName?: string;
  items?: SupplierBillingSlipItem[];
  subTotal?: number;
  hasVat?: boolean;
  vatAmount?: number;
  whtRate?: number;
  whtAmount?: number;
  grandTotal?: number;
  netPayable?: number;
  notes?: string;
  poAuditOverrideNote?: string;
  isFreight?: boolean;
}) {
  const effectiveNetPayable = netPayable !== undefined ? netPayable : Math.max(0, grandTotal - whtAmount);
  const effectiveTitle = titleOverride || 'ใบสรุปตรวจรับวางบิลสินค้า / คู่ค้า';

  return (
    <div className="space-y-4 text-slate-900 font-sans text-[11px] leading-relaxed bg-white p-6 border border-slate-300 print:border-none print:p-0 flex flex-col justify-between">
      <div className="space-y-4">
        <UnifiedDocumentHeader
          company={company}
          tagText={isFreight ? 'Freight Billing Summary' : 'Supplier Billing Summary'}
          tagClass="border-blue-800 bg-blue-50 text-blue-950"
          titleTh={effectiveTitle}
          titleEn={isFreight ? 'FREIGHT BILLING RECEIPT (FRT)' : 'SUPPLIER BILLING RECEIPT (VR)'}
          projectLine={projectName ? `โครงการ: ${projectName}` : undefined}
          docNo={billingNo || '-'}
          docDateLabel="วันที่รับวางบิล"
          docDate={receivedDate || billDate}
        />

        {/* Meta Box */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 border border-slate-300 p-3 text-xs bg-slate-50/40">
          <div>
            <span className="text-slate-500">ผู้ขาย / ร้านค้า: </span>
            <span className="font-semibold">{vendorName || '-'}</span>
          </div>
          <div>
            <span className="text-slate-500">
              {isFreight ? 'เลขที่บิลผู้รับจ้าง / งวดวางบิล: ' : 'เลขที่ใบวางบิลร้านค้า: '}
            </span>
            <span className="font-mono font-semibold">
              {invoiceNo || (isFreight ? 'ไม่มีเลขบิลคู่ค้า' : '-')}
            </span>
            {billingPeriod && (
              <span className="ml-2 font-semibold text-slate-800">({billingPeriod})</span>
            )}
          </div>
          <div>
            <span className="text-slate-500">วันที่เอกสารคู่ค้า: </span>
            <span className="font-mono tabular-nums">{formatDocDate(billDate, '-')}</span>
          </div>
          <div>
            <span className="text-slate-500">วันที่รับวางบิล: </span>
            <span className="font-mono tabular-nums">{formatDocDate(receivedDate, '-')}</span>
          </div>
          <div>
            <span className="text-slate-500">วันที่ครบกำหนดจ่าย: </span>
            <span className="font-mono tabular-nums font-semibold text-emerald-800">
              {formatDocDate(dueDate, '-')}
              {creditDays > 0 ? ` (เครดิต ${creditDays} วัน)` : ''}
            </span>
          </div>
          <div>
            <span className="text-slate-500">สถานะเอกสาร: </span>
            <span className="font-semibold">{statusText || '-'}</span>
          </div>
          <div>
            <span className="text-slate-500">เลขที่ RR / วันที่จ่าย: </span>
            <span className="font-mono tabular-nums">
              {rrNo
                ? paidDate
                  ? `${rrNo} (จ่าย ${formatDocDate(paidDate, paidDate)})`
                  : `${rrNo} (รอจ่ายเงิน)`
                : 'รอลง RR (Express)'}
            </span>
          </div>
          {(paymentMethod === 'AVAL' || paymentMethod === 'CHEQUE') && (
            <div>
              <span className="text-slate-500">วิธีชำระ / ตั๋ว-เช็ค: </span>
              <span className="font-mono">
                {paymentMethod === 'AVAL' ? 'ตั๋วอาวัล' : 'เช็ค'}
                {instrumentNo ? ` ${instrumentNo}` : ''}
                {instrumentDueDate ? ` · ครบ ${instrumentDueDate}` : ''}
              </span>
            </div>
          )}
          {(vendorTaxId || vendorBankText || isPartnerSnapshot) && (
            <div className="col-span-2 pt-1.5 mt-1 border-t border-slate-200 flex flex-wrap gap-x-5 gap-y-0.5 text-[10.5px]">
              <span>
                <span className="text-slate-500">Tax ID / ภ.พ.20: </span>
                <span className="font-mono font-semibold">{vendorTaxId || '-'}</span>
                {vendorBranch ? ` (${vendorBranch})` : ''}
                {vendorPnd ? ` · ${vendorPnd}` : ''}
                {isVatRegistered === true
                  ? ' · จด VAT'
                  : isVatRegistered === false
                  ? ' · ไม่จด VAT'
                  : ''}
              </span>
              {vendorBankText && (
                <span>
                  <span className="text-slate-500">บัญชีรับเงิน: </span>
                  <span className="font-semibold">{vendorBankText}</span>
                  {hasBankMismatchWarning ? ' [⚠ ตรวจชื่อบัญชี]' : ''}
                </span>
              )}
              {isPartnerSnapshot && (
                <span className="text-[9.5px] text-emerald-700 font-medium">[Snapshot ณ วันจ่าย]</span>
              )}
            </div>
          )}
        </div>

        {/* Items Table (7 Columns matching Procurement PrintVoucherModal) */}
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-400 px-2 py-1.5 text-center w-9">ลำดับ</th>
              <th className="border border-slate-400 px-2 py-1.5 text-center w-24">เลขที่ DO</th>
              <th className="border border-slate-400 px-2 py-1.5 text-center w-24">เลขที่ PO</th>
              <th className="border border-slate-400 px-2 py-1.5 text-center w-20">วันที่รับ</th>
              <th className="border border-slate-400 px-2 py-1.5 text-left">รายการ / สเปค / งาน</th>
              <th className="border border-slate-400 px-2 py-1.5 text-right w-24">จำนวน</th>
              <th className="border border-slate-400 px-2 py-1.5 text-right w-24">มูลค่า (บาท)</th>
            </tr>
          </thead>
          <tbody>
            {items.length > 0 ? (
              items.map((item, idx) => (
                <tr key={idx}>
                  <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">
                    {item.doNo || '-'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">
                    {item.poNo || item.taxInvNo || '-'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">
                    {item.date || '-'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5">
                    {item.description}
                    {item.poNo && item.taxInvNo ? (
                      <span className="text-slate-500 text-[9px] ml-1">(ใบกำกับฯ {item.taxInvNo})</span>
                    ) : null}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums">
                    {item.qtyText || '-'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums">
                    {fmtNum(item.amount)}
                  </td>
                </tr>
              ))
            ) : (
              [1, 2].map((rowNo) => (
                <tr key={rowNo}>
                  <td className="border border-slate-300 px-2 py-2 text-center text-slate-400">{rowNo}</td>
                  <td className="border border-slate-300 px-2 py-2">&nbsp;</td>
                  <td className="border border-slate-300 px-2 py-2">&nbsp;</td>
                  <td className="border border-slate-300 px-2 py-2">&nbsp;</td>
                  <td className="border border-slate-300 px-2 py-2">&nbsp;</td>
                  <td className="border border-slate-300 px-2 py-2">&nbsp;</td>
                  <td className="border border-slate-300 px-2 py-2">&nbsp;</td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4} rowSpan={4} className="border border-slate-400 p-2 align-top">
                <div>
                  <strong>หมายเหตุ:</strong> {notes || '-'}
                </div>
                {poAuditOverrideNote && (
                  <div className="mt-1">
                    <strong>ยืนยันเทียบ PO:</strong> {poAuditOverrideNote}
                  </div>
                )}
              </td>
              <td colSpan={2} className="border border-slate-400 px-2 py-1 text-right font-medium">
                รวมเป็นเงิน (ก่อน VAT)
              </td>
              <td className="border border-slate-400 px-2 py-1 text-right font-mono tabular-nums font-medium">
                {fmtNum(subTotal)}
              </td>
            </tr>
            <tr>
              <td colSpan={2} className="border border-slate-400 px-2 py-1 text-right font-medium">
                ภาษีมูลค่าเพิ่ม {hasVat && vatAmount > 0 ? '7%' : hasVat ? '0%' : '0%'}
              </td>
              <td className="border border-slate-400 px-2 py-1 text-right font-mono tabular-nums font-medium">
                {fmtNum(vatAmount)}
              </td>
            </tr>
            <tr>
              <td colSpan={2} className="border border-slate-400 px-2 py-1 text-right font-medium">
                หักภาษี ณ ที่จ่าย ({whtRate}%)
              </td>
              <td className="border border-slate-400 px-2 py-1 text-right font-mono tabular-nums font-medium">
                {fmtNum(whtAmount)}
              </td>
            </tr>
            <tr className="bg-slate-100">
              <td colSpan={2} className="border border-slate-400 px-2 py-1.5 text-right font-bold">
                ยอดจ่ายสุทธิทั้งสิ้น
              </td>
              <td className="border border-slate-400 px-2 py-1.5 text-right font-mono tabular-nums font-bold text-blue-950">
                {fmtNum(effectiveNetPayable)}
              </td>
            </tr>
            <tr>
              <td colSpan={7} className="border border-slate-400 px-2 py-1.5 text-center font-semibold">
                {effectiveNetPayable > 0 ? thaiBahtText(effectiveNetPayable) : '-'}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <UnifiedSignatureGrid
        columns={3}
        slots={[
          {
            roleLabel: 'ผู้จัดทำ / จัดซื้อโครงการ',
            date: receivedDate || billDate,
          },
          {
            roleLabel: 'ผู้ตรวจสอบ / วิศวกรโครงการ',
            cellBgClass: 'bg-slate-50/50',
          },
          {
            roleLabel: 'ผู้อนุมัติ / ผู้จัดการโครงการ',
            date: paidDate,
          },
        ]}
      />
    </div>
  );
}
