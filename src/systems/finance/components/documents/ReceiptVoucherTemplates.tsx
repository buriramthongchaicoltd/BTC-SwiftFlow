import { CheckCircle2, Clock } from 'lucide-react';
import { thaiBahtText, fmtNum, formatDocDate, CompanyInfo, DEFAULT_COMPANY_INFO } from './types';
import { UnifiedDocumentHeader, UnifiedSignatureGrid } from './DocumentSharedLayout';

export interface ReceiptVoucherTemplateProps {
  company?: CompanyInfo;
  rvNo?: string;
  rvDate?: string;
  refDocNo?: string;
  payerName?: string;
  payerTaxId?: string;
  projectName?: string;
  depositAccount?: string;
  category?: string;
  description?: string;
  paymentMethod?: string;
  grossAmount?: number;
  vatAmount?: number;
  whtAmount?: number;
  netReceived?: number;
  glCodeCash?: string;
  glCodeWht?: string;
  glCodeRevenue?: string;
  glCodeVat?: string;
  isReconciled?: boolean;
  reconciledAt?: string;
  remarks?: string;
  signerOfficer?: string;
  signerAuditor?: string;
  signerManager?: string;
  signerReconciler?: string;
}

/**
 * ใบสำคัญรับ (RV - Receipt Voucher)
 * เอกสารภายในฝ่ายบัญชีและกาารเงิน ประกอบการลงบัญชี Dr. เงินฝาก / Cr. รายได้-ลูกหนี้ และกระทบยอด Statement
 */
export function ReceiptVoucherTemplate({
  company = DEFAULT_COMPANY_INFO,
  rvNo = '',
  rvDate = '',
  refDocNo = '',
  payerName = '',
  payerTaxId = '',
  projectName = '',
  depositAccount = '',
  category = '',
  description = '',
  paymentMethod = 'โอนเงินเข้าบัญชีธนาคาร',
  grossAmount = 0,
  vatAmount = 0,
  whtAmount = 0,
  netReceived = 0,
  glCodeCash = '1112-XX',
  glCodeWht = '1154-01',
  glCodeRevenue = '4110-XX',
  glCodeVat = '2135-01',
  isReconciled = false,
  reconciledAt = '',
  remarks = '',
  signerOfficer = '........................................',
  signerAuditor = '........................................',
  signerManager = '........................................',
  signerReconciler = '........................................'
}: ReceiptVoucherTemplateProps) {
  const effectiveNet = netReceived > 0 ? netReceived : Math.max(0, grossAmount + vatAmount - whtAmount);
  const derivedGross = grossAmount > 0 ? grossAmount : Math.max(0, effectiveNet + whtAmount - vatAmount);
  const totalDebit = effectiveNet + whtAmount;
  const totalCredit = derivedGross + vatAmount;

  return (
    <div className="space-y-3.5 text-slate-900 font-sans text-xs bg-white p-6 border border-slate-300 print:border-none print:p-0 relative">
      {/* Stamp */}
      {effectiveNet > 0 && (
        <div className="flex justify-end -mb-2 pointer-events-none select-none">
          <div
            className={`border-2 rounded-lg px-3 py-1 text-center ${
              isReconciled
                ? 'border-emerald-700 bg-emerald-50/70 text-emerald-800'
                : 'border-amber-600 bg-amber-50/70 text-amber-800'
            }`}
          >
            <div className="text-[11px] font-black tracking-wider uppercase flex items-center gap-1 justify-center">
              {isReconciled ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
              <span>{isReconciled ? '★ RECEIVED & RECONCILED ★' : 'RECORDED · PENDING STATEMENT'}</span>
            </div>
            <div className="text-[9px] font-semibold">
              {isReconciled
                ? `ตรง Statement แล้ว${reconciledAt ? ` (${reconciledAt})` : ''}`
                : 'บันทึกรับเงินแล้ว · รอกระทบยอด Statement'}
            </div>
          </div>
        </div>
      )}

      <UnifiedDocumentHeader
        company={company}
        tagText="Official Receipt Voucher"
        tagClass="border-blue-800 bg-blue-50 text-blue-950"
        titleTh="ใบสำคัญรับ (RV)"
        titleEn="RECEIPT VOUCHER"
        docNoLabel="เลขที่ RV"
        docNo={rvNo || '-'}
        docDateLabel="วันที่รับเงิน"
        docDate={rvDate}
      />

      {/* Payer & Deposit Bank Info */}
      <div className="grid grid-cols-12 gap-2 text-[10.5px]">
        <div className="col-span-7 border border-slate-900 p-2.5 space-y-1 bg-slate-50/50">
          <p>
            <strong>รับเงินจาก (Payer / ผู้จ่าย):</strong>{' '}
            <span className="font-bold text-slate-950">{payerName || '-'}</span>
          </p>
          <p>
            <strong>เลขประจำตัวผู้เสียภาษีผู้จ่าย:</strong> <span className="font-mono">{payerTaxId || '-'}</span>
          </p>
          <p>
            <strong>โครงการ:</strong> {projectName || '-'}
          </p>
          <p>
            <strong>หมวดรายได้ / รายการ:</strong> {category || '-'}
          </p>
        </div>
        <div className="col-span-5 border border-slate-900 p-2.5 space-y-1 bg-slate-50/50">
          <p>
            <strong>เอกสารอ้างอิง (ใบแจ้งหนี้/งวดงาน):</strong>{' '}
            <span className="font-mono font-bold">{refDocNo || '-'}</span>
          </p>
          <p>
            <strong>นำฝากเข้าบัญชี (Dr.):</strong>{' '}
            <span className="font-mono font-semibold text-slate-900">{depositAccount || '-'}</span>
          </p>
          <p>
            <strong>วิธีรับเงิน:</strong> <span className="text-blue-900 font-bold">{paymentMethod}</span>
          </p>
          <p>
            <strong>สถานะทางบัญชี:</strong>{' '}
            <span className="text-slate-700 font-semibold">
              {effectiveNet > 0 ? '✓ บันทึกเดบิตบัญชี GL แล้ว' : 'แบบฟอร์มรอลงรายการ'}
            </span>
          </p>
        </div>
      </div>

      {/* Double-Entry Accounting Table */}
      <table className="w-full text-[10.5px] border-collapse border border-slate-900">
        <thead>
          <tr className="bg-slate-100 font-bold border-b border-slate-900 text-slate-900 text-center">
            <th className="border-r border-slate-900 p-1.5 w-10">ลำดับ</th>
            <th className="border-r border-slate-900 p-1.5 text-left">รายการบัญชี / คำอธิบายรายการรับเงิน</th>
            <th className="border-r border-slate-900 p-1.5 text-center w-24">รหัสบัญชี GL</th>
            <th className="border-r border-slate-900 p-1.5 text-right w-28">เดบิต Dr. (บาท)</th>
            <th className="p-1.5 text-right w-28">เครดิต Cr. (บาท)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-300">
          <tr className="bg-emerald-50/40 font-bold text-emerald-950">
            <td className="border-r border-slate-900 p-2 text-center">1</td>
            <td className="border-r border-slate-900 p-2">
              เงินฝากธนาคาร / เงินสดรับเข้า ({depositAccount || 'บัญชีที่รับเงิน'})
            </td>
            <td className="border-r border-slate-900 p-2 text-center font-mono text-slate-600">{glCodeCash}</td>
            <td className="border-r border-slate-900 p-2 text-right font-mono tabular-nums text-emerald-800">{fmtNum(effectiveNet)}</td>
            <td className="p-2 text-right font-mono tabular-nums text-slate-400">-</td>
          </tr>
          {whtAmount > 0 && (
            <tr className="bg-amber-50/40 text-amber-950">
              <td className="border-r border-slate-900 p-2 text-center">2</td>
              <td className="border-r border-slate-900 p-2">
                ภาษีเงินได้ถูกหัก ณ ที่จ่าย (รอเครดิตภาษี ภ.ง.ด.50/51)
              </td>
              <td className="border-r border-slate-900 p-2 text-center font-mono text-slate-600">{glCodeWht}</td>
              <td className="border-r border-slate-900 p-2 text-right font-mono tabular-nums font-bold text-amber-800">
                {fmtNum(whtAmount)}
              </td>
              <td className="p-2 text-right font-mono tabular-nums text-slate-400">-</td>
            </tr>
          )}
          <tr>
            <td className="border-r border-slate-900 p-2 text-center">{whtAmount > 0 ? 3 : 2}</td>
            <td className="border-r border-slate-900 p-2 font-semibold">
              {description || category || 'รายได้จากการรับจ้างก่อสร้าง / ลูกหนี้การค้า / รับโอน'}
            </td>
            <td className="border-r border-slate-900 p-2 text-center font-mono text-slate-600">{glCodeRevenue}</td>
            <td className="border-r border-slate-900 p-2 text-right font-mono tabular-nums text-slate-400">-</td>
            <td className="p-2 text-right font-mono tabular-nums font-bold text-slate-900">{fmtNum(derivedGross)}</td>
          </tr>
          {vatAmount > 0 && (
            <tr>
              <td className="border-r border-slate-900 p-2 text-center">{whtAmount > 0 ? 4 : 3}</td>
              <td className="border-r border-slate-900 p-2">ภาษีขาย (Output VAT 7%)</td>
              <td className="border-r border-slate-900 p-2 text-center font-mono text-slate-600">{glCodeVat}</td>
              <td className="border-r border-slate-900 p-2 text-right font-mono tabular-nums text-slate-400">-</td>
              <td className="p-2 text-right font-mono tabular-nums font-bold text-slate-900">{fmtNum(vatAmount)}</td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="bg-slate-100 font-extrabold border-t-2 border-slate-900 text-[11px]">
            <td colSpan={3} className="border-r border-slate-900 p-2 text-right">
              ยอดรวมดุลบัญชี (Total Balanced):
            </td>
            <td className="border-r border-slate-900 p-2 text-right font-mono tabular-nums text-blue-950">{fmtNum(totalDebit)}</td>
            <td className="p-2 text-right font-mono tabular-nums text-blue-950">{fmtNum(totalCredit)}</td>
          </tr>
          <tr className="bg-blue-50 border-t border-slate-300">
            <td colSpan={5} className="p-2 text-center text-blue-950 font-extrabold text-[11px]">
              จำนวนเงินรับเข้าบัญชีสุทธิ: {fmtNum(effectiveNet)} บาท ({effectiveNet > 0 ? `-${thaiBahtText(effectiveNet)}-` : '-'})
            </td>
          </tr>
        </tfoot>
      </table>

      {/* Remarks & Legal Note */}
      <div className="border border-slate-300 bg-slate-50/70 p-2.5 text-[10px] space-y-1">
        <p>
          <strong>หมายเหตุ / รายละเอียดเพิ่มเติม:</strong> {remarks || '-'}
        </p>
        <p className="text-slate-500">
          * เอกสารใบสำคัญรับ (RV) ใช้สำหรับประกอบการบันทึกบัญชีภายในและกระทบยอด Bank Statement (กรณีออกให้ผู้ว่าจ้างเพื่อเสียภาษีมูลค่าเพิ่ม ให้แนบคู่ใบเสร็จรับเงิน/ใบกำกับภาษีขาย)
        </p>
      </div>

      <UnifiedSignatureGrid
        columns={4}
        compact
        slots={[
          {
            roleLabel: 'ผู้จัดทำ / ผู้บันทึกรับ',
            signerName: signerOfficer,
            date: rvDate,
          },
          {
            roleLabel: 'ผู้ตรวจสอบ (บัญชี)',
            signerName: signerAuditor,
            cellBgClass: 'bg-slate-50/50',
          },
          {
            roleLabel: 'สมุห์บัญชี / ผู้อนุมัติ',
            signerName: signerManager,
          },
          {
            roleLabel: 'ผู้กระทบยอด Statement',
            signerName: signerReconciler,
            date: reconciledAt,
            cellBgClass: 'bg-emerald-50/20',
          },
        ]}
      />
    </div>
  );
}

export interface IndividualCashReceiptTemplateProps {
  company?: CompanyInfo;
  docNo?: string;
  refPvNo?: string;
  refDbmNo?: string;
  receiptDate?: string;
  projectName?: string;
  payeeName?: string;
  payeeIdCard?: string;
  payeeAddress?: string;
  payeeBankAccount?: string;
  items?: Array<{ description: string; quantity?: number; unitPrice?: number; amount: number }>;
  grossAmount?: number;
  whtAmount?: number;
  netPaid?: number;
  payerOfficerName?: string;
  approverName?: string;
  payeeSignature?: string;
  payerSignature?: string;
  approverSignature?: string;
}

/**
 * ใบสำคัญรับเงิน (สำหรับจ่ายบุคคลธรรมดาที่ไม่มีใบเสร็จรับเงิน / แนบสำเนาบัตรประชาชน)
 * ใช้แนบประกอบใบสำคัญจ่าย (PV) เพื่อให้เป็นรายจ่ายทางภาษีได้ตามมาตรา 65 ตรี แห่งประมวลรัษฎากร
 */
export function IndividualCashReceiptTemplate({
  company = DEFAULT_COMPANY_INFO,
  docNo = '',
  refPvNo = '',
  refDbmNo = '',
  receiptDate = '',
  projectName = '',
  payeeName = '',
  payeeIdCard = '',
  payeeAddress = '',
  payeeBankAccount = '',
  items = [],
  grossAmount = 0,
  whtAmount = 0,
  netPaid = 0,
  payerOfficerName = '........................................',
  approverName = '........................................',
  payeeSignature,
  payerSignature,
  approverSignature
}: IndividualCashReceiptTemplateProps) {
  const computedGross =
    grossAmount > 0
      ? grossAmount
      : items.reduce((s, it) => s + (Number(it.amount) || 0), 0);
  const computedNet = netPaid > 0 ? netPaid : Math.max(0, computedGross - whtAmount);

  return (
    <div className="space-y-4 text-slate-900 font-sans text-xs bg-white p-6 border border-slate-300 print:border-none print:p-0">
      <UnifiedDocumentHeader
        company={company}
        tagText="ใช้เฉพาะจ่ายบุคคลธรรมดาไม่มีบิล"
        tagClass="border-amber-800 bg-amber-50 text-amber-950"
        titleTh="ใบรับรองการรับเงินแทนบิล"
        titleEn="INDIVIDUAL CASH RECEIPT (SEC. 65 TER)"
        docNoLabel="เลขที่เอกสาร"
        docNo={docNo || refPvNo || '-'}
        docDateLabel="วันที่รับเงิน"
        docDate={receiptDate}
      />

      {/* Ref Strip */}
      <div className="grid grid-cols-3 gap-2 border border-slate-300 bg-slate-50 p-2.5 text-[10.5px]">
        <div>
          <strong>เลขที่เอกสาร:</strong> <span className="font-mono tabular-nums font-bold">{docNo || refPvNo || '-'}</span>
        </div>
        <div>
          <strong>อ้างอิง PV / DBM:</strong>{' '}
          <span className="font-mono tabular-nums font-bold">
            {[refPvNo, refDbmNo].filter(Boolean).join(' / ') || '-'}
          </span>
        </div>
        <div className="text-right">
          <strong>วันที่รับเงิน:</strong> <span className="font-bold tabular-nums">{formatDocDate(receiptDate, '......../......../........')}</span>
        </div>
        <div className="col-span-3 border-t border-slate-200 pt-1">
          <strong>โครงการ / หน่วยงาน:</strong> {projectName || '-'}
        </div>
      </div>

      {/* Payee Statement */}
      <div className="border border-slate-900 p-3.5 space-y-2 text-[11px] leading-relaxed bg-white">
        <p>
          ข้าพเจ้า (นาย / นาง / นางสาว){' '}
          <span className="font-bold underline decoration-dotted underline-offset-4 px-1">
            {payeeName || '..........................................................................................'}
          </span>
        </p>
        <p>
          เลขประจำตัวประชาชน 13 หลัก:{' '}
          <span className="font-mono font-bold underline decoration-dotted underline-offset-4 px-1">
            {payeeIdCard || '...............................................'}
          </span>{' '}
          (แนบสำเนาบัตรประชาชนรับรองสำเนาถูกต้องท้ายฉบับนี้)
        </p>
        <p>
          ที่อยู่ตามบัตรประชาชน:{' '}
          <span className="underline decoration-dotted underline-offset-4 px-1">
            {payeeAddress || '........................................................................................................................'}
          </span>
        </p>
        <p>
          บัญชีรับเงินโอน (ชื่อบัญชีต้องตรงกับผู้รับเงิน):{' '}
          <span className="font-mono font-semibold underline decoration-dotted underline-offset-4 px-1">
            {payeeBankAccount || '........................................................................... (หรือรับเงินสด)'}
          </span>
        </p>
        <p className="pt-1">
          ได้รับเงินจาก <strong>{company.name}</strong> เป็นค่าสินค้า / ค่าจ้าง / ค่าใช้จ่ายตามรายการดังต่อไปนี้เป็นการถูกต้องแล้ว:
        </p>
      </div>

      {/* Items Table */}
      <table className="w-full text-[10.5px] border-collapse border border-slate-900">
        <thead>
          <tr className="bg-slate-100 font-bold border-b border-slate-900 text-center">
            <th className="border-r border-slate-900 p-1.5 w-10">ลำดับ</th>
            <th className="border-r border-slate-900 p-1.5 text-left">รายละเอียดสินค้า / งานที่รับจ้าง / ค่าใช้จ่าย</th>
            <th className="border-r border-slate-900 p-1.5 w-16">จำนวน</th>
            <th className="border-r border-slate-900 p-1.5 text-right w-24">ราคา/หน่วย</th>
            <th className="p-1.5 text-right w-28">จำนวนเงิน (บาท)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-300">
          {items.length > 0 ? (
            items.map((item, idx) => (
              <tr key={idx}>
                <td className="border-r border-slate-900 p-2 text-center font-mono">{idx + 1}</td>
                <td className="border-r border-slate-900 p-2 font-medium">{item.description}</td>
                <td className="border-r border-slate-900 p-2 text-center font-mono">{item.quantity || 1}</td>
                <td className="border-r border-slate-900 p-2 text-right font-mono">
                  {item.unitPrice ? fmtNum(item.unitPrice) : '-'}
                </td>
                <td className="p-2 text-right font-mono font-bold">{fmtNum(item.amount)}</td>
              </tr>
            ))
          ) : (
            [1, 2, 3].map((rowNo) => (
              <tr key={rowNo}>
                <td className="border-r border-slate-900 p-2 text-center text-slate-400">{rowNo}</td>
                <td className="border-r border-slate-900 p-2">&nbsp;</td>
                <td className="border-r border-slate-900 p-2">&nbsp;</td>
                <td className="border-r border-slate-900 p-2">&nbsp;</td>
                <td className="p-2">&nbsp;</td>
              </tr>
            ))
          )}
        </tbody>
        <tfoot>
          <tr className="bg-slate-50 border-t border-slate-900 font-bold">
            <td colSpan={4} className="border-r border-slate-900 p-1.5 text-right">
              รวมเป็นเงินทั้งสิ้น (Gross Total):
            </td>
            <td className="p-1.5 text-right font-mono">{fmtNum(computedGross)}</td>
          </tr>
          {whtAmount > 0 && (
            <tr className="bg-rose-50/40 border-t border-slate-200 font-bold text-rose-900">
              <td colSpan={4} className="border-r border-slate-900 p-1.5 text-right">
                หัก ภาษีเงินได้ ณ ที่จ่าย (ภ.ง.ด.3):
              </td>
              <td className="p-1.5 text-right font-mono">({fmtNum(whtAmount)})</td>
            </tr>
          )}
          <tr className="bg-emerald-50 border-t-2 border-slate-900 font-extrabold text-[11px] text-emerald-950">
            <td colSpan={4} className="border-r border-slate-900 p-2 text-right">
              จำนวนเงินที่ผู้รับได้รับสุทธิ (Net Received):
            </td>
            <td className="p-2 text-right font-mono text-sm">{fmtNum(computedNet)}</td>
          </tr>
          <tr className="bg-slate-50 border-t border-slate-300">
            <td colSpan={5} className="p-2 text-center font-bold text-slate-900 text-[10.5px]">
              ตัวอักษร: ({computedNet > 0 ? `-${thaiBahtText(computedNet)}-` : '...............................................................................'})
            </td>
          </tr>
        </tfoot>
      </table>

      {/* Tax Compliance Checklist */}
      <div className="border border-slate-300 bg-amber-50/50 p-2.5 rounded text-[10px] space-y-1">
        <p className="font-bold text-amber-950">
          เอกสารแนบประกอบการลงรายจ่ายทางภาษี (ตามมาตรา 65 ตรี แห่งประมวลรัษฎากร):
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-slate-700">
          <span>[ &nbsp; ] สำเนาบัตรประชาชนผู้รับเงิน (ลงนามรับรองสำเนาถูกต้อง)</span>
          <span>[ &nbsp; ] หลักฐาน/สลิปโอนเงินเข้าบัญชีชื่อเดียวกับผู้รับเงิน</span>
          <span>[ &nbsp; ] หนังสือรับรองหัก ณ ที่จ่าย 50 ทวิ (กรณีค่าบริการ/ค่าแรง)</span>
        </div>
      </div>

      <UnifiedSignatureGrid
        columns={3}
        slots={[
          {
            roleLabel: 'ลงชื่อ ผู้รับเงิน (Payee)',
            signerName: payeeName,
            signatureImage: payeeSignature,
            date: receiptDate,
          },
          {
            roleLabel: 'ลงชื่อ ผู้จ่ายเงิน (ฝ่ายการเงิน)',
            signerName: payerOfficerName,
            signatureImage: payerSignature,
            date: receiptDate,
            cellBgClass: 'bg-slate-50/50',
          },
          {
            roleLabel: 'ลงชื่อ ผู้อนุมัติจ่าย (MD)',
            signerName: approverName,
            subtitle: 'ผู้มีอำนาจลงนาม',
            signatureImage: approverSignature,
            date: receiptDate,
            cellBgClass: 'bg-emerald-50/20',
          },
        ]}
      />
    </div>
  );
}
