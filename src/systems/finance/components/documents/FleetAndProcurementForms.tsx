import { CompanyInfo, DEFAULT_COMPANY_INFO, fmtNum, formatDocDate, thaiBahtText } from './types';
import { UnifiedDocumentHeader, UnifiedSignatureGrid } from './DocumentSharedLayout';

// -------------------------------------------------------------------------
// 1. ใบขอสั่งซื้อวัสดุ / อะไหล่ (Purchase Requisition : PR)
// -------------------------------------------------------------------------
export function PurchaseRequisitionTemplate({
  company = DEFAULT_COMPANY_INFO,
  prNo = '',
  requestDate = '',
  neededDate = '',
  projectName = '',
  materialTrack = '',
  suggestedSupplier = '',
  requester = '',
  status = '',
  notes = '',
  sourceRepairRef = '',
  lines = [],
}: {
  company?: CompanyInfo;
  prNo?: string;
  requestDate?: string;
  neededDate?: string;
  projectName?: string;
  materialTrack?: string;
  suggestedSupplier?: string;
  requester?: string;
  status?: string;
  notes?: string;
  sourceRepairRef?: string;
  lines?: Array<{
    itemCode?: string;
    description: string;
    unit?: string;
    requestedQty?: number | string;
  }>;
}) {
  const isRepairOrigin =
    Boolean(sourceRepairRef) ||
    notes.includes('[ซ่อมบำรุง/อะไหล่]') ||
    notes.includes('WO-') ||
    notes.includes('REP-');

  return (
    <div className="space-y-4 text-slate-900 text-xs leading-relaxed bg-white p-6 border border-slate-300 print:border-none print:p-0">
      <UnifiedDocumentHeader
        company={company}
        tagText="ใบขอสั่งซื้อภายใน / Official PR"
        tagClass="border-amber-900 bg-amber-100 text-amber-950"
        titleTh="ใบขอสั่งซื้อวัสดุ / อะไหล่"
        titleEn="(PURCHASE REQUISITION : PR)"
        subDepartment="ฝ่ายหน้างาน / ฝ่ายซ่อมบำรุงและคลังพัสดุ"
        docNoLabel="เลขที่ PR"
        docNo={prNo || '-'}
        docDateLabel="วันที่ขอสั่งซื้อ"
        docDate={requestDate}
        statusText={status || undefined}
      />

      {isRepairOrigin && (
        <div className="border border-orange-300 bg-orange-50/80 px-3 py-1.5 rounded-xs text-[10px] font-bold text-orange-950 flex items-center justify-between">
          <span>[ซ่อมบำรุง/อะไหล่] คำขอสั่งซื้อจากระบบแจ้งซ่อมและคลังอะไหล่เครื่องจักร</span>
          {sourceRepairRef ? <span className="font-mono tabular-nums">อ้างอิง: {sourceRepairRef}</span> : null}
        </div>
      )}

      <div className="grid grid-cols-12 gap-2 text-[10px]">
        <div className="col-span-7 border border-slate-900 p-2.5 space-y-1 bg-white">
          <p>
            <strong className="text-slate-800">โครงการ / หน่วยงาน:</strong> {projectName || '-'}
          </p>
          <p>
            <strong className="text-slate-800">หมวดวัสดุ / สายงาน:</strong> {materialTrack || '-'}
          </p>
          <p>
            <strong className="text-slate-800">ร้านค้าแนะนำเบื้องต้น:</strong> {suggestedSupplier || '-'}
          </p>
          <p>
            <strong className="text-slate-800">ผู้ขอสั่งซื้อ:</strong> {requester || '-'}
          </p>
        </div>
        <div className="col-span-5 border border-slate-900 p-2.5 space-y-1 bg-white">
          <p>
            <strong className="text-slate-800">เลขที่ใบขอซื้อ (PR No.):</strong>{' '}
            <span className="font-mono tabular-nums font-bold text-slate-950">{prNo || '-'}</span>
          </p>
          <p>
            <strong className="text-slate-800">วันที่ขอสั่งซื้อ:</strong>{' '}
            <span className="tabular-nums">{formatDocDate(requestDate, '-')}</span>
          </p>
          <p>
            <strong className="text-slate-800">วันที่ต้องการใช้งาน:</strong>{' '}
            <span className="font-bold tabular-nums text-rose-700">{formatDocDate(neededDate, '-')}</span>
          </p>
          <p>
            <strong className="text-slate-800">สถานะเอกสาร:</strong> {status || '-'}
          </p>
        </div>
      </div>

      <table className="w-full text-[10px] border-collapse border border-slate-900">
        <thead>
          <tr className="bg-slate-100 font-bold border-b border-slate-900 text-slate-900 text-center">
            <th className="border-r border-slate-900 p-1.5 w-10">ลำดับ</th>
            <th className="border-r border-slate-900 p-1.5 w-28">รหัสวัสดุ/อะไหล่</th>
            <th className="border-r border-slate-900 p-1.5 text-left">รายการที่ขอสั่งซื้อ / รายละเอียดสเปก</th>
            <th className="border-r border-slate-900 p-1.5 w-20">จำนวนที่ขอ</th>
            <th className="p-1.5 w-16">หน่วยนับ</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-300">
          {lines.length > 0 ? (
            lines.map((line, idx) => (
              <tr key={idx}>
                <td className="border-r border-slate-900 p-2 text-center font-mono tabular-nums font-bold">{idx + 1}</td>
                <td className="border-r border-slate-900 p-2 text-center font-mono text-slate-700">
                  {line.itemCode || '-'}
                </td>
                <td className="border-r border-slate-900 p-2 font-semibold text-slate-950">
                  {line.description || '-'}
                </td>
                <td className="border-r border-slate-900 p-2 text-right font-mono tabular-nums font-bold">
                  {typeof line.requestedQty === 'number'
                    ? line.requestedQty.toLocaleString('th-TH', { maximumFractionDigits: 2 })
                    : line.requestedQty ?? '-'}
                </td>
                <td className="p-2 text-center">{line.unit || '-'}</td>
              </tr>
            ))
          ) : (
            [1, 2, 3, 4].map((rowNo) => (
              <tr key={rowNo}>
                <td className="border-r border-slate-900 p-2.5 text-center text-slate-400">{rowNo}</td>
                <td className="border-r border-slate-900 p-2.5">&nbsp;</td>
                <td className="border-r border-slate-900 p-2.5">&nbsp;</td>
                <td className="border-r border-slate-900 p-2.5">&nbsp;</td>
                <td className="p-2.5">&nbsp;</td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <div className="border border-slate-900 p-2.5 bg-slate-50/70 text-[10px] space-y-1">
        <p className="font-bold text-slate-900">วัตถุประสงค์การใช้งาน / หมายเหตุหน้างาน:</p>
        <p className="text-slate-800 whitespace-pre-line">{notes || '................................................................................................................................................'}</p>
      </div>

      <UnifiedSignatureGrid
        columns={3}
        slots={[
          {
            roleLabel: 'ผู้ขอสั่งซื้อ (หน้างาน / ช่างซ่อม)',
            signerName: requester || undefined,
            date: requestDate,
          },
          {
            roleLabel: 'ผู้ตรวจสอบความจำเป็น / วิศวกร',
            subtitle: 'ผู้จัดการโครงการ / หัวหน้าช่าง',
            cellBgClass: 'bg-slate-50/50',
          },
          {
            roleLabel: 'เจ้าหน้าที่จัดซื้อผู้รับเรื่องออก PO',
            subtitle: `ฝ่ายจัดซื้อกลาง · ${company.name}`,
            cellBgClass: 'bg-amber-50/30',
          },
        ]}
      />
    </div>
  );
}

// -------------------------------------------------------------------------
// 2. ใบสั่งซื้อ (Purchase Order : PO)
// -------------------------------------------------------------------------
export function PurchaseOrderTemplate({
  company = DEFAULT_COMPANY_INFO,
  orderNo = '',
  orderDate = '',
  expressPoDate = '',
  projectName = '',
  supplier = '',
  supplierTaxId = '',
  supplierAddress = '',
  requester = '',
  paymentTermText = '',
  vatMode = 'EXCL_VAT',
  approvalStatus = '',
  approvedBy = '',
  prNos = [],
  notes = '',
  lines = [],
}: {
  company?: CompanyInfo;
  orderNo?: string;
  orderDate?: string;
  expressPoDate?: string;
  projectName?: string;
  supplier?: string;
  supplierTaxId?: string;
  supplierAddress?: string;
  requester?: string;
  paymentTermText?: string;
  vatMode?: 'EXCL_VAT' | 'INCL_VAT' | 'NO_VAT';
  approvalStatus?: string;
  approvedBy?: string;
  prNos?: string[];
  notes?: string;
  lines?: Array<{
    itemCode?: string;
    description: string;
    unit?: string;
    quantity?: number;
    unitPrice?: number;
  }>;
}) {
  const rawSum = lines.reduce(
    (sum, line) => sum + Number(line.quantity || 0) * Number(line.unitPrice || 0),
    0
  );
  const subTotal = vatMode === 'INCL_VAT' ? rawSum / 1.07 : rawSum;
  const vatAmount =
    vatMode === 'NO_VAT'
      ? 0
      : vatMode === 'INCL_VAT'
      ? rawSum - subTotal
      : subTotal * 0.07;
  const grandTotal = vatMode === 'INCL_VAT' ? rawSum : subTotal + vatAmount;

  return (
    <div className="space-y-4 text-slate-900 text-xs leading-relaxed bg-white p-6 border border-slate-300 print:border-none print:p-0">
      <UnifiedDocumentHeader
        company={company}
        tagText="ใบสั่งซื้อทางการ / Official PO"
        tagClass="border-blue-900 bg-blue-100 text-blue-950"
        titleTh="ใบสั่งซื้อสินค้า / วัสดุ"
        titleEn="(PURCHASE ORDER : PO)"
        subDepartment="ฝ่ายจัดซื้อและบริหารสัญญาโครงการ"
        docNoLabel="เลขที่ PO"
        docNo={orderNo || '-'}
        docDateLabel="วันที่สั่งซื้อ"
        docDate={orderDate}
        statusText={approvalStatus || undefined}
      />

      <div className="grid grid-cols-12 gap-2 text-[10px]">
        <div className="col-span-7 border border-slate-900 p-2.5 space-y-1 bg-white">
          <p>
            <strong className="text-slate-800">ผู้ขาย / ร้านค้า:</strong>{' '}
            <span className="font-bold text-slate-950">{supplier || '-'}</span>
          </p>
          <p>
            <strong className="text-slate-800">เลขประจำตัวผู้เสียภาษี:</strong>{' '}
            <span className="font-mono tabular-nums">{supplierTaxId || '-'}</span>
          </p>
          <p>
            <strong className="text-slate-800">ที่อยู่ผู้ขาย:</strong> {supplierAddress || '-'}
          </p>
          <p>
            <strong className="text-slate-800">โครงการจัดส่ง:</strong> {projectName || '-'}
          </p>
        </div>
        <div className="col-span-5 border border-slate-900 p-2.5 space-y-1 bg-white">
          <p>
            <strong className="text-slate-800">เลขที่ใบสั่งซื้อ (PO No.):</strong>{' '}
            <span className="font-mono tabular-nums font-bold text-blue-950">{orderNo || '-'}</span>
          </p>
          <p>
            <strong className="text-slate-800">วันที่สั่งซื้อ:</strong>{' '}
            <span className="tabular-nums">{formatDocDate(orderDate, '-')}</span>
            {expressPoDate ? (
              <span className="tabular-nums"> (Express: {formatDocDate(expressPoDate, expressPoDate)})</span>
            ) : null}
          </p>
          <p>
            <strong className="text-slate-800">อ้างอิงใบขอซื้อ (PR):</strong>{' '}
            <span className="font-mono tabular-nums">{prNos.length > 0 ? prNos.join(', ') : '-'}</span>
          </p>
          <p>
            <strong className="text-slate-800">เงื่อนไขการชำระเงิน:</strong> {paymentTermText || '-'}
          </p>
          <p>
            <strong className="text-slate-800">สถานะอนุมัติ:</strong> {approvalStatus || '-'}
          </p>
        </div>
      </div>

      <table className="w-full text-[10px] border-collapse border border-slate-900">
        <thead>
          <tr className="bg-slate-100 font-bold border-b border-slate-900 text-slate-900 text-center">
            <th className="border-r border-slate-900 p-1.5 w-10">ลำดับ</th>
            <th className="border-r border-slate-900 p-1.5 w-24">รหัสสินค้า</th>
            <th className="border-r border-slate-900 p-1.5 text-left">รายการสินค้า / รายละเอียด</th>
            <th className="border-r border-slate-900 p-1.5 w-16">จำนวน</th>
            <th className="border-r border-slate-900 p-1.5 w-14">หน่วย</th>
            <th className="border-r border-slate-900 p-1.5 w-24 text-right">ราคา/หน่วย</th>
            <th className="p-1.5 w-28 text-right">จำนวนเงิน (บาท)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-300">
          {lines.length > 0 ? (
            lines.map((line, idx) => {
              const qty = Number(line.quantity || 0);
              const price = Number(line.unitPrice || 0);
              const total = qty * price;
              return (
                <tr key={idx}>
                  <td className="border-r border-slate-900 p-2 text-center font-mono tabular-nums font-bold">{idx + 1}</td>
                  <td className="border-r border-slate-900 p-2 text-center font-mono text-slate-700">
                    {line.itemCode || '-'}
                  </td>
                  <td className="border-r border-slate-900 p-2 font-semibold text-slate-950">
                    {line.description || '-'}
                  </td>
                  <td className="border-r border-slate-900 p-2 text-center font-mono tabular-nums">
                    {qty.toLocaleString('th-TH', { maximumFractionDigits: 2 })}
                  </td>
                  <td className="border-r border-slate-900 p-2 text-center">{line.unit || '-'}</td>
                  <td className="border-r border-slate-900 p-2 text-right font-mono tabular-nums">{fmtNum(price)}</td>
                  <td className="p-2 text-right font-mono tabular-nums font-bold">{fmtNum(total)}</td>
                </tr>
              );
            })
          ) : (
            [1, 2, 3].map((rowNo) => (
              <tr key={rowNo}>
                <td className="border-r border-slate-900 p-2.5 text-center text-slate-400">{rowNo}</td>
                <td className="border-r border-slate-900 p-2.5">&nbsp;</td>
                <td className="border-r border-slate-900 p-2.5">&nbsp;</td>
                <td className="border-r border-slate-900 p-2.5">&nbsp;</td>
                <td className="border-r border-slate-900 p-2.5">&nbsp;</td>
                <td className="border-r border-slate-900 p-2.5">&nbsp;</td>
                <td className="p-2.5">&nbsp;</td>
              </tr>
            ))
          )}
        </tbody>
        <tfoot>
          <tr className="bg-slate-50 font-bold border-t border-slate-900">
            <td colSpan={5} className="p-1.5 border-r border-slate-900 text-right">
              รวมเงินก่อนภาษีมูลค่าเพิ่ม ({vatMode}):
            </td>
            <td colSpan={2} className="p-1.5 text-right font-mono tabular-nums">
              {fmtNum(subTotal)} บาท
            </td>
          </tr>
          <tr className="bg-slate-50 font-bold border-t border-slate-300">
            <td colSpan={5} className="p-1.5 border-r border-slate-900 text-right">
              ภาษีมูลค่าเพิ่ม 7% (VAT):
            </td>
            <td colSpan={2} className="p-1.5 text-right font-mono tabular-nums">
              {fmtNum(vatAmount)} บาท
            </td>
          </tr>
          <tr className="bg-blue-50 font-black border-t-2 border-slate-900 text-slate-950">
            <td colSpan={5} className="p-2 border-r border-slate-900 text-right text-[11px]">
              ยอดเงินรวมทั้งสิ้นตามใบสั่งซื้อ (Grand Total):
            </td>
            <td colSpan={2} className="p-2 text-right font-mono tabular-nums text-[#005aa9] text-sm">
              {fmtNum(grandTotal)} บาท
            </td>
          </tr>
        </tfoot>
      </table>

      <div className="border border-slate-900 p-2 text-[10px] bg-slate-50 flex flex-wrap justify-between gap-2">
        <span>
          จำนวนเงินตัวอักษร: <strong>{grandTotal > 0 ? thaiBahtText(grandTotal) : '-'}</strong>
        </span>
        {notes ? <span className="text-slate-700">หมายเหตุ: {notes}</span> : null}
      </div>

      <UnifiedSignatureGrid
        columns={3}
        slots={[
          {
            roleLabel: 'ผู้จัดทำใบสั่งซื้อ (จัดซื้อ)',
            signerName: requester || undefined,
            subtitle: 'เจ้าหน้าที่จัดซื้อโครงการ',
            date: orderDate,
          },
          {
            roleLabel: 'ผู้อนุมัติสั่งซื้อ (ผู้มีอำนาจ)',
            signerName: approvedBy || undefined,
            subtitle: company.name,
            date: orderDate,
            cellBgClass: 'bg-slate-50/50',
          },
          {
            roleLabel: 'ผู้ขายรับทราบคำสั่งซื้อ',
            subtitle: supplier || 'ผู้ขาย / ร้านค้า',
            cellBgClass: 'bg-blue-50/20',
          },
        ]}
      />
    </div>
  );
}

// -------------------------------------------------------------------------
// 3. ใบเบิกจ่ายน้ำมันเชื้อเพลิง (Fuel Disbursement Slip : FUEL-OUT)
// -------------------------------------------------------------------------
export function FuelDisbursementSlipTemplate({
  company = DEFAULT_COMPANY_INFO,
  docNo = '',
  date = '',
  projectName = '',
  tankName = '',
  vehiclePlate = '',
  driverName = '',
  mileage = '',
  quantity = 0,
  unit = 'ลิตร',
  unitPrice = 0,
  totalAmount = 0,
  status = '',
  recorder = '',
  approver = '',
  notes = '',
  driverSignature = '',
  officerSignature = '',
  approverSignature = '',
}: {
  company?: CompanyInfo;
  docNo?: string;
  date?: string;
  projectName?: string;
  tankName?: string;
  vehiclePlate?: string;
  driverName?: string;
  mileage?: string | number;
  quantity?: number;
  unit?: string;
  unitPrice?: number;
  totalAmount?: number;
  status?: string;
  recorder?: string;
  approver?: string;
  notes?: string;
  driverSignature?: string;
  officerSignature?: string;
  approverSignature?: string;
}) {
  return (
    <div className="space-y-4 text-slate-900 text-xs leading-relaxed bg-white p-6 border border-slate-300 print:border-none print:p-0">
      <UnifiedDocumentHeader
        company={company}
        tagText="ใบเบิกน้ำมันหน้างาน / Fuel Slip"
        tagClass="border-emerald-900 bg-emerald-100 text-emerald-950"
        titleTh="ใบเบิกจ่ายน้ำมันเชื้อเพลิง"
        titleEn="(FUEL DISBURSEMENT SLIP : FUEL-OUT)"
        subDepartment="ฝ่ายบริหารคลังน้ำมันเชื้อเพลิงและเครื่องจักรกลหนัก"
        docNoLabel="เลขที่ใบเบิก"
        docNo={docNo || '-'}
        docDateLabel="วันที่ทำรายการ"
        docDate={date}
        statusText={status || undefined}
      />

      <div className="grid grid-cols-12 gap-2 text-[10px]">
        <div className="col-span-7 border border-slate-900 p-2.5 space-y-1 bg-white">
          <p>
            <strong className="text-slate-800">โครงการ / ไซต์งาน:</strong> {projectName || '-'}
          </p>
          <p>
            <strong className="text-slate-800">คลัง / ถังจ่ายน้ำมัน:</strong> {tankName || '-'}
          </p>
          <p>
            <strong className="text-slate-800">ทะเบียนรถ / รหัสเครื่องจักร:</strong>{' '}
            <span className="font-mono font-bold text-slate-950">{vehiclePlate || '-'}</span>
          </p>
          <p>
            <strong className="text-slate-800">ผู้เบิก / พนักงานขับรถ:</strong> {driverName || '-'}
          </p>
        </div>
        <div className="col-span-5 border border-slate-900 p-2.5 space-y-1 bg-white">
          <p>
            <strong className="text-slate-800">เลขที่ใบเบิก:</strong>{' '}
            <span className="font-mono tabular-nums font-bold text-emerald-950">{docNo || '-'}</span>
          </p>
          <p>
            <strong className="text-slate-800">วันที่ทำรายการ:</strong>{' '}
            <span className="tabular-nums">{formatDocDate(date, '-')}</span>
          </p>
          <p>
            <strong className="text-slate-800">เลขไมล์ / ชั่วโมงเครื่องจักร:</strong>{' '}
            <span className="font-mono tabular-nums">{mileage || '-'}</span>
          </p>
          <p>
            <strong className="text-slate-800">สถานะรายการ:</strong> {status || '-'}
          </p>
        </div>
      </div>

      <table className="w-full text-[10px] border-collapse border border-slate-900">
        <thead>
          <tr className="bg-slate-100 font-bold border-b border-slate-900 text-slate-900 text-center">
            <th className="border-r border-slate-900 p-1.5 w-10">ลำดับ</th>
            <th className="border-r border-slate-900 p-1.5 text-left">รายการน้ำมัน / คลังจ่าย</th>
            <th className="border-r border-slate-900 p-1.5 w-24 text-right">ปริมาณเบิก</th>
            <th className="border-r border-slate-900 p-1.5 w-16">หน่วย</th>
            <th className="border-r border-slate-900 p-1.5 w-24 text-right">ราคา/หน่วย (FIFO)</th>
            <th className="p-1.5 w-28 text-right">มูลค่ารวม (บาท)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border-r border-slate-900 p-2.5 text-center font-mono tabular-nums font-bold">1</td>
            <td className="border-r border-slate-900 p-2.5 font-semibold text-slate-950">
              {tankName || 'เบิกจ่ายน้ำมันเชื้อเพลิงเข้าเครื่องจักร/ยานพาหนะ'}
              {vehiclePlate ? ` (เครื่องจักร ${vehiclePlate})` : ''}
            </td>
            <td className="border-r border-slate-900 p-2.5 text-right font-mono tabular-nums font-bold">
              {fmtNum(quantity)}
            </td>
            <td className="border-r border-slate-900 p-2.5 text-center">{unit || 'ลิตร'}</td>
            <td className="border-r border-slate-900 p-2.5 text-right font-mono tabular-nums">{fmtNum(unitPrice)}</td>
            <td className="p-2.5 text-right font-mono tabular-nums font-bold text-emerald-950">
              {fmtNum(totalAmount)}
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr className="bg-emerald-50 font-black border-t-2 border-slate-900 text-[11px]">
            <td colSpan={5} className="p-2 border-r border-slate-900 text-right">
              มูลค่าน้ำมันที่เบิกจ่ายรวมทั้งสิ้น:
            </td>
            <td className="p-2 text-right font-mono tabular-nums text-emerald-900 text-sm">
              {fmtNum(totalAmount)} บาท
            </td>
          </tr>
        </tfoot>
      </table>

      <div className="border border-slate-900 p-2.5 text-[10px] bg-slate-50 flex justify-between gap-2">
        <span>
          จำนวนเงินตัวอักษร: <strong>{totalAmount > 0 ? thaiBahtText(totalAmount) : '-'}</strong>
        </span>
        <span>หมายเหตุ: {notes || '-'}</span>
      </div>

      <UnifiedSignatureGrid
        columns={3}
        slots={[
          {
            roleLabel: 'ผู้เบิก / พนักงานขับรถ',
            signerName: driverName || undefined,
            subtitle: 'ผู้รับน้ำมันเข้าเครื่องจักร',
            date: date,
            signatureImage: driverSignature || undefined,
          },
          {
            roleLabel: 'เจ้าหน้าที่คลังผู้จ่ายน้ำมัน',
            signerName: recorder || undefined,
            subtitle: 'ผู้บันทึกจ่ายหน้างาน',
            date: date,
            signatureImage: officerSignature || undefined,
            cellBgClass: 'bg-slate-50/50',
          },
          {
            roleLabel: 'ผู้ตรวจสอบ / อนุมัติรายการ',
            signerName: approver || undefined,
            subtitle: 'หัวหน้าไซต์งาน / ฝ่ายตรวจสอบ',
            signatureImage: approverSignature || undefined,
            cellBgClass: 'bg-emerald-50/20',
          },
        ]}
      />
    </div>
  );
}

// -------------------------------------------------------------------------
// 4. ใบสั่งซ่อม / ใบปิดงานซ่อมเครื่องจักร (Work Order : WO)
// -------------------------------------------------------------------------
export function WorkOrderSlipTemplate({
  company = DEFAULT_COMPANY_INFO,
  ticketNo = '',
  workOrderNo = '',
  requestDate = '',
  vehiclePlate = '',
  driverName = '',
  projectName = '',
  currentMileage = '',
  completionOdometer = '',
  category = '',
  urgency = '',
  status = '',
  symptomDescription = '',
  assignedMechanic = '',
  externalVendorName = '',
  usedParts = [],
  partsCost = 0,
  laborCost = 0,
  externalServiceCost = 0,
  otherCost = 0,
  totalCost = 0,
  budgetApprovalStatus = '',
  budgetApprovedBy = '',
  closedBy = '',
  repairActionTaken = '',
  completedDate = '',
  linkedPrNos = [],
  externalPoNo = '',
  technicianSignature = '',
  inspectorSignature = '',
}: {
  company?: CompanyInfo;
  ticketNo?: string;
  workOrderNo?: string;
  requestDate?: string;
  vehiclePlate?: string;
  driverName?: string;
  projectName?: string;
  currentMileage?: string | number;
  completionOdometer?: string | number;
  category?: string;
  urgency?: string;
  status?: string;
  symptomDescription?: string;
  assignedMechanic?: string;
  externalVendorName?: string;
  usedParts?: Array<{
    partCode?: string;
    partName: string;
    quantity: number;
    unit?: string;
    unitPrice?: number;
    totalPrice?: number;
  }>;
  partsCost?: number;
  laborCost?: number;
  externalServiceCost?: number;
  otherCost?: number;
  totalCost?: number;
  budgetApprovalStatus?: string;
  budgetApprovedBy?: string;
  closedBy?: string;
  repairActionTaken?: string;
  completedDate?: string;
  linkedPrNos?: string[];
  externalPoNo?: string;
  technicianSignature?: string;
  inspectorSignature?: string;
}) {
  const calculatedTotal =
    totalCost > 0
      ? totalCost
      : Number(partsCost || 0) +
        Number(laborCost || 0) +
        Number(externalServiceCost || 0) +
        Number(otherCost || 0);
  const effectiveApprover = budgetApprovedBy || closedBy || '';

  return (
    <div className="space-y-4 text-slate-900 text-xs leading-relaxed bg-white p-6 border border-slate-300 print:border-none print:p-0">
      <UnifiedDocumentHeader
        company={company}
        tagText="ใบสั่งซ่อมบำรุง / Work Order"
        tagClass="border-rose-900 bg-rose-100 text-rose-950"
        titleTh="ใบสั่งซ่อม / ใบปิดงานซ่อมเครื่องจักร"
        titleEn="(MAINTENANCE WORK ORDER : WO)"
        subDepartment="ฝ่ายซ่อมบำรุงเครื่องจักรกลและยานพาหนะ"
        docNoLabel="เลขที่ WO"
        docNo={workOrderNo || ticketNo || '-'}
        docDateLabel="วันที่แจ้ง"
        docDate={requestDate}
        statusText={status || undefined}
      />

      <div className="grid grid-cols-12 gap-2 text-[10px]">
        <div className="col-span-7 border border-slate-900 p-2.5 space-y-1 bg-white">
          <p>
            <strong className="text-slate-800">ทะเบียนรถ / เครื่องจักร:</strong>{' '}
            <span className="font-mono font-bold text-slate-950">{vehiclePlate || '-'}</span>
          </p>
          <p>
            <strong className="text-slate-800">โครงการที่ปฏิบัติงาน:</strong> {projectName || '-'}
          </p>
          <p>
            <strong className="text-slate-800">ผู้แจ้งซ่อม / คนขับ:</strong> {driverName || '-'} (เลขไมล์แจ้ง:{' '}
            <span className="font-mono tabular-nums">{currentMileage || '-'}</span>
            {completionOdometer ? (
              <span className="font-mono tabular-nums"> · เลขไมล์ส่งมอบ: {completionOdometer}</span>
            ) : null})
          </p>
          <p>
            <strong className="text-slate-800">ผู้รับผิดชอบซ่อม:</strong>{' '}
            {assignedMechanic || externalVendorName || '-'}
          </p>
        </div>
        <div className="col-span-5 border border-slate-900 p-2.5 space-y-1 bg-white">
          <p>
            <strong className="text-slate-800">เลขที่ใบสั่งซ่อม (WO):</strong>{' '}
            <span className="font-mono tabular-nums font-bold text-rose-950">{workOrderNo || ticketNo || '-'}</span>
          </p>
          <p>
            <strong className="text-slate-800">เลขที่ใบแจ้งซ่อม:</strong>{' '}
            <span className="font-mono tabular-nums">{ticketNo || '-'}</span> |{' '}
            <strong>วันที่:</strong> <span className="tabular-nums">{formatDocDate(requestDate, '-')}</span>
          </p>
          <p>
            <strong className="text-slate-800">หมวดงาน / ความเร่งด่วน:</strong> {category || '-'} ({urgency || '-'})
          </p>
          <p>
            <strong className="text-slate-800">สถานะงาน / งบซ่อม:</strong> {status || '-'}{' '}
            {budgetApprovalStatus ? `(${budgetApprovalStatus})` : ''}
          </p>
        </div>
      </div>

      <div className="border border-slate-900 p-2.5 bg-slate-50/70 text-[10px] space-y-1">
        <p>
          <strong className="text-slate-900">อาการชำรุดที่แจ้ง:</strong> {symptomDescription || '-'}
        </p>
        <p>
          <strong className="text-slate-900">การดำเนินการซ่อมแซม:</strong> {repairActionTaken || '-'}
        </p>
        {(linkedPrNos.length > 0 || externalPoNo) && (
          <p className="text-slate-700 font-mono">
            อ้างอิงจัดซื้ออะไหล่/ซ่อมนอก: {linkedPrNos.length > 0 ? `PR: ${linkedPrNos.join(', ')}` : ''}{' '}
            {externalPoNo ? `| PO: ${externalPoNo}` : ''}
          </p>
        )}
      </div>

      <table className="w-full text-[10px] border-collapse border border-slate-900">
        <thead>
          <tr className="bg-slate-100 font-bold border-b border-slate-900 text-slate-900 text-center">
            <th className="border-r border-slate-900 p-1.5 w-10">ลำดับ</th>
            <th className="border-r border-slate-900 p-1.5 w-24">รหัสอะไหล่</th>
            <th className="border-r border-slate-900 p-1.5 text-left">รายการอะไหล่ที่เบิกเปลี่ยน / งานบริการ</th>
            <th className="border-r border-slate-900 p-1.5 w-16">จำนวน</th>
            <th className="border-r border-slate-900 p-1.5 w-14">หน่วย</th>
            <th className="border-r border-slate-900 p-1.5 w-24 text-right">ราคา/หน่วย</th>
            <th className="p-1.5 w-28 text-right">รวมเงิน (บาท)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-300">
          {usedParts.length > 0 ? (
            usedParts.map((part, idx) => (
              <tr key={idx}>
                <td className="border-r border-slate-900 p-2 text-center font-mono tabular-nums font-bold">{idx + 1}</td>
                <td className="border-r border-slate-900 p-2 text-center font-mono text-slate-700">
                  {part.partCode || '-'}
                </td>
                <td className="border-r border-slate-900 p-2 font-semibold text-slate-950">
                  {part.partName}
                </td>
                <td className="border-r border-slate-900 p-2 text-center font-mono tabular-nums">{part.quantity}</td>
                <td className="border-r border-slate-900 p-2 text-center">{part.unit || '-'}</td>
                <td className="border-r border-slate-900 p-2 text-right font-mono tabular-nums">
                  {fmtNum(part.unitPrice || 0)}
                </td>
                <td className="p-2 text-right font-mono tabular-nums font-bold">
                  {fmtNum(part.totalPrice ?? Number(part.quantity || 0) * Number(part.unitPrice || 0))}
                </td>
              </tr>
            ))
          ) : (
            [1, 2].map((rowNo) => (
              <tr key={rowNo}>
                <td className="border-r border-slate-900 p-2 text-center text-slate-400">{rowNo}</td>
                <td className="border-r border-slate-900 p-2">&nbsp;</td>
                <td className="border-r border-slate-900 p-2">&nbsp;</td>
                <td className="border-r border-slate-900 p-2">&nbsp;</td>
                <td className="border-r border-slate-900 p-2">&nbsp;</td>
                <td className="border-r border-slate-900 p-2">&nbsp;</td>
                <td className="p-2">&nbsp;</td>
              </tr>
            ))
          )}
        </tbody>
        <tfoot>
          <tr className="bg-slate-50 font-semibold border-t border-slate-900">
            <td colSpan={5} className="p-1.5 border-r border-slate-900 text-right">
              ค่าอะไหล่เบิกคลัง + ค่าแรงช่าง + ค่าบริการอู่นอก + ค่าใช้จ่ายอื่น:
            </td>
            <td colSpan={2} className="p-1.5 text-right font-mono tabular-nums">
              {fmtNum(partsCost)} / {fmtNum(laborCost)} / {fmtNum(externalServiceCost)} / {fmtNum(otherCost)}
            </td>
          </tr>
          <tr className="bg-rose-50 font-black border-t-2 border-slate-900 text-[11px]">
            <td colSpan={5} className="p-2 border-r border-slate-900 text-right">
              ต้นทุนซ่อมบำรุงรวมทั้งสิ้น (Total Repair Cost):
            </td>
            <td colSpan={2} className="p-2 text-right font-mono tabular-nums text-rose-900 text-sm">
              {fmtNum(calculatedTotal)} บาท
            </td>
          </tr>
        </tfoot>
      </table>

      <div className="border border-slate-900 p-2 text-[10px] bg-slate-50 flex justify-between items-center">
        <span>
          จำนวนเงินตัวอักษร: <strong>{calculatedTotal > 0 ? thaiBahtText(calculatedTotal) : '-'}</strong>
        </span>
        <span className="tabular-nums">วันที่ปิดงานซ่อม: {formatDocDate(completedDate, '-')}</span>
      </div>

      <UnifiedSignatureGrid
        columns={3}
        slots={[
          {
            roleLabel: 'ช่างซ่อม / อู่นอกผู้ปฏิบัติงาน',
            signerName: assignedMechanic || externalVendorName || undefined,
            subtitle: 'ผู้ดำเนินการซ่อม',
            date: completedDate || requestDate,
            signatureImage: technicianSignature || undefined,
          },
          {
            roleLabel: 'ผู้อนุมัติงบประมาณ / ปิดงานซ่อม',
            signerName: effectiveApprover || undefined,
            subtitle: 'ผู้มีอำนาจอนุมัติงบซ่อม',
            date: completedDate,
            signatureImage: inspectorSignature || undefined,
            cellBgClass: 'bg-slate-50/50',
          },
          {
            roleLabel: 'ผู้ตรวจรับมอบเครื่องจักรคืน',
            signerName: driverName || undefined,
            subtitle: 'หัวหน้างาน / ผู้ควบคุมเครื่องจักร',
            cellBgClass: 'bg-rose-50/20',
          },
        ]}
      />
    </div>
  );
}

// -------------------------------------------------------------------------
// 5. ใบแจ้งส่งมอบ-รับมอบเคลื่อนย้ายเครื่องจักร (Asset Relocation : REL)
// -------------------------------------------------------------------------
export function AssetRelocationSlipTemplate({
  company = DEFAULT_COMPANY_INFO,
  relocationNo = '',
  requestDate = '',
  vehiclePlate = '',
  vehicleBrand = '',
  vehicleType = '',
  fromProject = '',
  toProject = '',
  fromDriver = '',
  toDriver = '',
  odometerAtMove = '',
  transportMethod = '',
  transportCost = 0,
  status = '',
  reason = '',
  senderName = '',
  receiverName = '',
  dispatchDate = '',
  receivedDate = '',
  inspectionNotes = '',
  createdBy = '',
  senderSignature = '',
  receiverSignature = '',
}: {
  company?: CompanyInfo;
  relocationNo?: string;
  requestDate?: string;
  vehiclePlate?: string;
  vehicleBrand?: string;
  vehicleType?: string;
  fromProject?: string;
  toProject?: string;
  fromDriver?: string;
  toDriver?: string;
  odometerAtMove?: string | number;
  transportMethod?: string;
  transportCost?: number;
  status?: string;
  reason?: string;
  senderName?: string;
  receiverName?: string;
  dispatchDate?: string;
  receivedDate?: string;
  inspectionNotes?: string;
  createdBy?: string;
  senderSignature?: string;
  receiverSignature?: string;
}) {
  const brandAndType = [vehicleBrand, vehicleType].filter(Boolean).join(' ').trim();

  return (
    <div className="space-y-4 text-slate-900 text-xs leading-relaxed bg-white p-6 border border-slate-300 print:border-none print:p-0">
      <UnifiedDocumentHeader
        company={company}
        tagText="ใบเคลื่อนย้ายเครื่องจักร / Relocation"
        tagClass="border-indigo-900 bg-indigo-100 text-indigo-950"
        titleTh="ใบแจ้งส่งมอบ-รับมอบเคลื่อนย้ายเครื่องจักร"
        titleEn="(ASSET RELOCATION HANDOVER SLIP : REL)"
        subDepartment="ฝ่ายบริหารทรัพย์สินเครื่องจักรกลและขนส่งระหว่างโครงการ"
        docNoLabel="เลขที่ REL"
        docNo={relocationNo || '-'}
        docDateLabel="วันที่แจ้งย้าย"
        docDate={requestDate}
        statusText={status || undefined}
      />

      <div className="grid grid-cols-12 gap-2 text-[10px]">
        <div className="col-span-7 border border-slate-900 p-2.5 space-y-1 bg-white">
          <p>
            <strong className="text-slate-800">ทะเบียนรถ / รหัสเครื่องจักร:</strong>{' '}
            <span className="font-mono font-bold text-indigo-950">{vehiclePlate || '-'}</span>{' '}
            {brandAndType ? `(${brandAndType})` : ''}
          </p>
          <p>
            <strong className="text-slate-800">ต้นทาง (ส่งออกจาก):</strong> {fromProject || '-'} (ผู้ดูแล:{' '}
            {fromDriver || '-'})
          </p>
          <p>
            <strong className="text-slate-800">ปลายทาง (รับเข้าสู่):</strong>{' '}
            <span className="font-bold text-slate-950">{toProject || '-'}</span> (ผู้ดูแลใหม่: {toDriver || '-'})
          </p>
          <p>
            <strong className="text-slate-800">วิธีการขนย้าย:</strong> {transportMethod || '-'}{' '}
            {transportCost > 0 ? (
              <span className="font-mono tabular-nums">(ค่าขนย้าย {fmtNum(transportCost)} บาท)</span>
            ) : null}
          </p>
        </div>
        <div className="col-span-5 border border-slate-900 p-2.5 space-y-1 bg-white">
          <p>
            <strong className="text-slate-800">เลขที่ใบย้าย (REL No.):</strong>{' '}
            <span className="font-mono tabular-nums font-bold text-indigo-950">{relocationNo || '-'}</span>
          </p>
          <p>
            <strong className="text-slate-800">วันที่แจ้งย้าย:</strong>{' '}
            <span className="tabular-nums">{formatDocDate(requestDate, '-')}</span>
          </p>
          <p>
            <strong className="text-slate-800">เลขไมล์ / ชั่วโมง ณ วันย้าย:</strong>{' '}
            <span className="font-mono tabular-nums">{odometerAtMove || '-'}</span>
          </p>
          <p>
            <strong className="text-slate-800">สถานะการย้าย:</strong> {status || '-'}
          </p>
        </div>
      </div>

      <table className="w-full text-[10px] border-collapse border border-slate-900">
        <thead>
          <tr className="bg-slate-100 font-bold border-b border-slate-900 text-slate-900 text-center">
            <th className="border-r border-slate-900 p-1.5 w-1/2 text-left">หัวข้อการส่งมอบต้นทาง</th>
            <th className="p-1.5 w-1/2 text-left">หัวข้อการตรวจรับมอบปลายทาง</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border-r border-slate-900 p-2.5 align-top space-y-1">
              <p><strong>วันเวลาปล่อยรถต้นทาง:</strong> <span className="tabular-nums">{formatDocDate(dispatchDate, '-')}</span></p>
              <p><strong>สาเหตุการเคลื่อนย้าย:</strong> {reason || '-'}</p>
              <p><strong>ผู้ส่งมอบต้นทาง:</strong> {senderName || fromDriver || '-'}</p>
            </td>
            <td className="p-2.5 align-top space-y-1">
              <p><strong>วันเวลารับมอบปลายทาง:</strong> <span className="tabular-nums">{formatDocDate(receivedDate, '-')}</span></p>
              <p><strong>ผลการตรวจสภาพเครื่องจักรเมื่อถึงไซต์:</strong> {inspectionNotes || '-'}</p>
              <p><strong>ผู้ตรวจรับมอบปลายทาง:</strong> {receiverName || toDriver || '-'}</p>
            </td>
          </tr>
        </tbody>
      </table>

      <div className="border border-slate-900 p-2.5 text-[10px] bg-slate-50 space-y-1">
        <p className="font-bold text-slate-900">รายการตรวจเช็กสภาพอุปกรณ์ประจำรถ (Handover Checklist):</p>
        <p className="text-slate-700">
          [ &nbsp; ] ตัวถังและกระจกรอบคันปกติ &nbsp; [ &nbsp; ] ระบบไฟ/สัญญาณเตือนทำงานครบ &nbsp; [ &nbsp; ] กุญแจสำรอง/เอกสารประจำรถครบถ้วน &nbsp; [ &nbsp; ] ระดับน้ำมันเชื้อเพลิงและของเหลวตามบันทึก
        </p>
      </div>

      <UnifiedSignatureGrid
        columns={3}
        slots={[
          {
            roleLabel: 'ผู้ส่งมอบเครื่องจักร (ต้นทาง)',
            signerName: senderName || fromDriver || undefined,
            date: dispatchDate,
            dateLabel: 'วันที่ส่งมอบ',
            signatureImage: senderSignature || undefined,
          },
          {
            roleLabel: 'ผู้ตรวจสอบ / ฝ่าย Fleet',
            signerName: createdBy || undefined,
            subtitle: transportMethod || 'ผู้ขนส่งระหว่างโครงการ',
            cellBgClass: 'bg-slate-50/50',
          },
          {
            roleLabel: 'ผู้ตรวจรับมอบเครื่องจักร (ปลายทาง)',
            signerName: receiverName || toDriver || undefined,
            date: receivedDate,
            dateLabel: 'วันที่รับมอบ',
            signatureImage: receiverSignature || undefined,
            cellBgClass: 'bg-indigo-50/20',
          },
        ]}
      />
    </div>
  );
}
