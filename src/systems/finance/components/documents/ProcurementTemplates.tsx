import React from 'react';
import { CompanyInfo, DEFAULT_COMPANY_INFO, fmtNum, formatDocDate, thaiBahtText } from './types';
import { UnifiedDocumentHeader, UnifiedSignatureGrid } from './DocumentSharedLayout';

// -------------------------------------------------------------------------
// 1. ใบขอสอบราคา (RFQ)
// -------------------------------------------------------------------------
export function RFQFormTemplate({
  company = DEFAULT_COMPANY_INFO,
  docNo = '',
  docDate = '',
  dueDate = '',
  projectName = '',
  projectCode = '',
  deliveryLocation = '',
  items = []
}: {
  company?: CompanyInfo;
  docNo?: string;
  docDate?: string;
  dueDate?: string;
  projectName?: string;
  projectCode?: string;
  deliveryLocation?: string;
  items?: Array<{ description: string; spec?: string; qty: number | string; unit: string }>;
}) {
  return (
    <div className="space-y-4 text-slate-900 text-xs leading-relaxed bg-white p-6 border border-slate-300 print:border-none print:p-0">
      <UnifiedDocumentHeader
        company={company}
        tagText="เอกสารส่งภายนอก / Official RFQ"
        tagClass="border-slate-900 bg-slate-100 text-slate-900"
        titleTh="ใบขอสอบราคา"
        titleEn="(REQUEST FOR QUOTATION : RFQ)"
        subDepartment="ฝ่ายจัดซื้อและบริหารสัญญา"
        docNo={docNo || '-'}
        docDateLabel="วันที่ออกเอกสาร"
        docDate={docDate}
      />

      {/* Document Meta Information */}
      <div className="grid grid-cols-12 gap-2">
        <div className="col-span-7 border border-slate-900 p-2 space-y-1 bg-white">
          <p className="font-bold text-slate-900 text-[11px] border-b border-slate-200 pb-1">ข้อมูลโครงการ &amp; หน่วยงานสอบราคา:</p>
          <p><strong className="text-slate-800">โครงการ:</strong> {projectName || '-'}</p>
          <p><strong className="text-slate-800">รหัสโครงการ:</strong> <span className="font-mono tabular-nums">{projectCode || '-'}</span></p>
          <p><strong className="text-slate-800">ผู้ขอสอบราคา:</strong> ฝ่ายจัดซื้อและบริหารสัญญา</p>
          <p><strong className="text-slate-800">สถานที่ส่งมอบ:</strong> {deliveryLocation || '-'}</p>
        </div>
        <div className="col-span-5 border border-slate-900 p-2 space-y-1 bg-white">
          <p className="font-bold text-slate-900 text-[11px] border-b border-slate-200 pb-1">รายละเอียดเอกสาร &amp; กำหนดเวลา:</p>
          <p><strong className="text-slate-800">เลขที่เอกสาร:</strong> <span className="font-mono tabular-nums font-bold">{docNo || '-'}</span></p>
          <p><strong className="text-slate-800">วันที่ออกเอกสาร:</strong> <span className="tabular-nums">{formatDocDate(docDate, '-')}</span></p>
          <p className="text-rose-700 font-bold"><strong>กำหนดส่งข้อเสนอ:</strong> <span className="tabular-nums">{formatDocDate(dueDate, '-')}</span></p>
          <p><strong className="text-slate-800">สถานะ:</strong> เปิดรับข้อเสนอราคา (Active)</p>
        </div>
      </div>

      {/* Vendor Instruction Banner */}
      <div className="border border-amber-300 bg-amber-50/70 p-2.5 rounded-xs space-y-1 text-[10px]">
        <p className="font-extrabold text-amber-950">คำชี้แจงสำหรับผู้เสนอราคา / ร้านค้า (Vendor Instruction):</p>
        <p className="text-slate-800 leading-relaxed">
          โปรดกรอกราคาต่อหน่วย (Unit Price), จำนวนเงินรวม (Total Amount), ระยะเวลายืนราคา, เงื่อนไขเครดิตเทอม และกำหนดส่งมอบลงในตาราง แล้วลงนามพร้อมประทับตราบริษัทส่งกลับมายังฝ่ายจัดซื้อของ <strong>{company.name}</strong> ภายในวันกำหนด
        </p>
      </div>

      {/* Items Table */}
      <table className="w-full text-[10px] border-collapse border border-slate-900">
        <thead>
          <tr className="bg-slate-100 font-bold border-b border-slate-900 text-slate-900 text-center">
            <th className="border-r border-slate-900 p-1.5 w-10">ลำดับ</th>
            <th className="border-r border-slate-900 p-1.5 text-left">รายการสินค้า / วัสดุก่อสร้าง / งานเหมา</th>
            <th className="border-r border-slate-900 p-1.5 w-16">จำนวน</th>
            <th className="border-r border-slate-900 p-1.5 w-14">หน่วย</th>
            <th className="border-r border-slate-900 p-1.5 w-28 bg-slate-200/60">ราคาต่อหน่วย (เสนอ)</th>
            <th className="border-r border-slate-900 p-1.5 w-28 bg-slate-200/60">จำนวนเงินรวม (บาท)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-300">
          {items.length > 0 ? (
            items.map((item, idx) => (
              <tr key={idx} className="border-b border-slate-300">
                <td className="border-r border-slate-900 p-2 text-center font-mono tabular-nums font-bold">{idx + 1}</td>
                <td className="border-r border-slate-900 p-2 font-bold text-slate-950">
                  {item.description}
                  {item.spec && <span className="block text-[9.5px] font-normal text-slate-600">{item.spec}</span>}
                </td>
                <td className="border-r border-slate-900 p-2 text-center font-mono tabular-nums font-bold">{item.qty}</td>
                <td className="border-r border-slate-900 p-2 text-center">{item.unit}</td>
                <td className="border-r border-slate-900 p-2 text-center text-slate-400 font-mono">....................</td>
                <td className="border-r border-slate-900 p-2 text-center text-slate-400 font-mono">....................</td>
              </tr>
            ))
          ) : (
            [1, 2, 3].map((rowNo) => (
              <tr key={rowNo} className="border-b border-slate-300">
                <td className="border-r border-slate-900 p-2.5 text-center text-slate-400">{rowNo}</td>
                <td className="border-r border-slate-900 p-2.5">&nbsp;</td>
                <td className="border-r border-slate-900 p-2.5">&nbsp;</td>
                <td className="border-r border-slate-900 p-2.5">&nbsp;</td>
                <td className="border-r border-slate-900 p-2.5 text-center text-slate-400 font-mono">....................</td>
                <td className="border-r border-slate-900 p-2.5 text-center text-slate-400 font-mono">....................</td>
              </tr>
            ))
          )}
        </tbody>
        <tfoot>
          <tr className="bg-slate-50 font-bold border-t border-slate-900">
            <td colSpan={4} className="p-2 border-r border-slate-900 text-right">รวมเงินค่าสินค้า / วัสดุก่อนภาษี:</td>
            <td colSpan={2} className="p-2 text-center text-slate-400 font-mono">........................................ บาท</td>
          </tr>
          <tr className="bg-slate-50 font-bold border-t border-slate-300">
            <td colSpan={4} className="p-1.5 border-r border-slate-900 text-right">ภาษีมูลค่าเพิ่ม 7% (VAT 7%):</td>
            <td colSpan={2} className="p-1.5 text-center text-slate-400 font-mono">........................................ บาท</td>
          </tr>
          <tr className="bg-slate-200/80 font-black border-t border-slate-900 text-slate-950">
            <td colSpan={4} className="p-2 border-r border-slate-900 text-right text-[11px]">จำนวนเงินรวมทั้งสิ้น (Grand Total):</td>
            <td colSpan={2} className="p-2 text-center text-slate-500 font-mono text-[11px]">........................................ บาท</td>
          </tr>
        </tfoot>
      </table>

      {/* Commercial Conditions Fillable Section */}
      <div className="border border-slate-900 bg-white p-2.5 space-y-1.5 text-[10px]">
        <p className="font-bold text-slate-900 border-b border-slate-200 pb-1">เงื่อนไขทางการค้าที่ผู้เสนอราคาต้องระบุ (Commercial Conditions):</p>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <p>1. กำหนดยืนราคา: ................................. วัน (นับจากวันยื่นซองเสนอราคา)</p>
            <p>2. เงื่อนไขการชำระเงิน: เครดิตเทอม .................... วัน (หรือระบุเงื่อนไขอื่น)</p>
          </div>
          <div className="space-y-1">
            <p>3. กำหนดเวลาจัดส่งถึงหน้างาน: ภายใน .................... วัน หลังได้รับใบสั่งซื้อ (PO)</p>
            <p>4. การรับประกันสินค้า / วัสดุ: ................................. ปี/เดือน</p>
          </div>
        </div>
      </div>

      <UnifiedSignatureGrid
        columns={2}
        slots={[
          {
            roleLabel: 'เจ้าหน้าที่จัดซื้อผู้ขอสอบราคา',
            subtitle: `เจ้าหน้าที่จัดซื้อโครงการ · ${company.name}`,
            date: docDate,
          },
          {
            roleLabel: 'ผู้เสนอราคา / ผู้มีอำนาจลงนามและประทับตรา',
            subtitle: 'ชื่อบริษัท/ร้านค้า: ........................................',
            dateFallback: '......../......../........ (พร้อมประทับตราสำคัญ)',
            cellBgClass: 'bg-slate-50/50',
          },
        ]}
      />
    </div>
  );
}

// -------------------------------------------------------------------------
// 2. ตารางเปรียบเทียบราคา (Price Comparison Matrix)
// -------------------------------------------------------------------------
export function ComparisonMatrixTemplate({
  company = DEFAULT_COMPANY_INFO,
  docNo = '',
  docDate = '',
  projectName = '',
  projectCode = '',
  categoryLabel = '',
  budget = 0,
  vendors = ['ผู้เสนอราคารายที่ 1', 'ผู้เสนอราคารายที่ 2', 'ผู้เสนอราคารายที่ 3'],
  summaryText = ''
}: {
  company?: CompanyInfo;
  docNo?: string;
  docDate?: string;
  projectName?: string;
  projectCode?: string;
  categoryLabel?: string;
  budget?: number;
  vendors?: string[];
  summaryText?: string;
}) {
  return (
    <div className="space-y-4 text-slate-900 text-xs leading-relaxed bg-white p-6 border border-slate-300 print:border-none print:p-0">
      <UnifiedDocumentHeader
        company={company}
        tagText="เอกสารควบคุมภายใน / Internal Matrix"
        tagClass="border-purple-900 bg-purple-100 text-purple-950"
        titleTh="ตารางเปรียบเทียบราคา"
        titleEn="(QUOTATION COMPARISON MATRIX)"
        subDepartment="ฝ่ายจัดซื้อและบริหารสัญญา · รายงานวิเคราะห์คัดเลือกผู้ขาย"
        docNoLabel="เลขที่เปรียบเทียบ"
        docNo={docNo || '-'}
        docDateLabel="วันที่จัดทำ"
        docDate={docDate}
      />

      {/* Project & Doc Details Grid */}
      <div className="grid grid-cols-12 gap-2 text-[10px]">
        <div className="col-span-8 border border-slate-900 p-2 space-y-1 bg-white">
          <p><strong className="text-slate-800">โครงการ:</strong> {projectName || '-'}</p>
          <p><strong className="text-slate-800">รหัสโครงการ:</strong> <span className="font-mono tabular-nums">{projectCode || '-'}</span> | <strong className="text-slate-800">หมวดงาน:</strong> {categoryLabel || '-'}</p>
          <p><strong className="text-slate-800">งบประมาณที่ได้รับอนุมัติ (Budget):</strong> <span className="font-mono tabular-nums font-bold">{budget > 0 ? `${fmtNum(budget)} บาท` : '-'}</span></p>
        </div>
        <div className="col-span-4 border border-slate-900 p-2 space-y-1 bg-white">
          <p><strong className="text-slate-800">เลขที่เปรียบเทียบ:</strong> <span className="font-mono tabular-nums font-bold">{docNo || '-'}</span></p>
          <p><strong className="text-slate-800">วันที่จัดทำ:</strong> <span className="tabular-nums">{formatDocDate(docDate, '-')}</span></p>
          <p><strong className="text-slate-800">จำนวนผู้เสนอราคา:</strong> <span className="tabular-nums">{vendors.length} ราย</span></p>
        </div>
      </div>

      {/* Comparison Matrix Table */}
      <table className="w-full text-[10px] border-collapse border border-slate-900">
        <thead>
          <tr className="bg-slate-100 font-bold border-b border-slate-900 text-slate-900 text-center">
            <th rowSpan={2} className="border-r border-slate-900 p-1.5 w-8">ลำดับ</th>
            <th rowSpan={2} className="border-r border-slate-900 p-1.5 text-left min-w-[130px]">รายการวัสดุ / สเปก</th>
            <th rowSpan={2} className="border-r border-slate-900 p-1.5 w-12">จำนวน</th>
            <th rowSpan={2} className="border-r border-slate-900 p-1.5 w-12">หน่วย</th>
            <th colSpan={2} className="border-r border-slate-900 p-1 bg-emerald-100/90 text-emerald-950 font-black border-b">
              {vendors[0] || 'ผู้เสนอราคารายที่ 1'}
            </th>
            <th colSpan={2} className="border-r border-slate-900 p-1 bg-slate-200 border-b">
              {vendors[1] || 'ผู้เสนอราคารายที่ 2'}
            </th>
            <th colSpan={2} className="p-1 bg-slate-200 border-b">
              {vendors[2] || 'ผู้เสนอราคารายที่ 3'}
            </th>
          </tr>
          <tr className="bg-slate-100 font-bold border-b border-slate-900 text-slate-900 text-center text-[9.5px]">
            <th className="border-r border-slate-900 p-1 w-16 bg-emerald-50">หน่วยละ</th>
            <th className="border-r border-slate-900 p-1 w-20 bg-emerald-50 text-emerald-950 font-black">รวมเงิน</th>
            <th className="border-r border-slate-900 p-1 w-16">หน่วยละ</th>
            <th className="border-r border-slate-900 p-1 w-20">รวมเงิน</th>
            <th className="border-r border-slate-900 p-1 w-16">หน่วยละ</th>
            <th className="p-1 w-20">รวมเงิน</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-300">
          {[1, 2, 3].map((rowNo) => (
            <tr key={rowNo}>
              <td className="border-r border-slate-900 p-2 text-center text-slate-400">{rowNo}</td>
              <td className="border-r border-slate-900 p-2">&nbsp;</td>
              <td className="border-r border-slate-900 p-2">&nbsp;</td>
              <td className="border-r border-slate-900 p-2">&nbsp;</td>
              <td className="border-r border-slate-900 p-2 bg-emerald-50/30">&nbsp;</td>
              <td className="border-r border-slate-900 p-2 bg-emerald-50/30">&nbsp;</td>
              <td className="border-r border-slate-900 p-2">&nbsp;</td>
              <td className="border-r border-slate-900 p-2">&nbsp;</td>
              <td className="border-r border-slate-900 p-2">&nbsp;</td>
              <td className="p-2">&nbsp;</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-slate-100 font-bold border-t border-slate-900">
            <td colSpan={4} className="p-1.5 border-r border-slate-900 text-right">รวมเงินก่อน VAT:</td>
            <td colSpan={2} className="p-1.5 border-r border-slate-900 text-right font-mono tabular-nums bg-emerald-100/70">0.00</td>
            <td colSpan={2} className="p-1.5 border-r border-slate-900 text-right font-mono tabular-nums">0.00</td>
            <td colSpan={2} className="p-1.5 text-right font-mono tabular-nums">0.00</td>
          </tr>
          <tr className="bg-slate-100 font-bold border-t border-slate-300">
            <td colSpan={4} className="p-1.5 border-r border-slate-900 text-right">ภาษีมูลค่าเพิ่ม 7%:</td>
            <td colSpan={2} className="p-1.5 border-r border-slate-900 text-right font-mono tabular-nums bg-emerald-100/70">0.00</td>
            <td colSpan={2} className="p-1.5 border-r border-slate-900 text-right font-mono tabular-nums">0.00</td>
            <td colSpan={2} className="p-1.5 text-right font-mono tabular-nums">0.00</td>
          </tr>
          <tr className="bg-slate-200/90 font-black border-t border-slate-900 text-slate-950">
            <td colSpan={4} className="p-2 border-r border-slate-900 text-right text-[10.5px]">ยอดรวมสุทธิ (Grand Total):</td>
            <td colSpan={2} className="p-2 border-r border-slate-900 text-right font-mono tabular-nums text-[11px] bg-emerald-200 text-emerald-950">0.00</td>
            <td colSpan={2} className="p-2 border-r border-slate-900 text-right font-mono tabular-nums text-[10.5px]">0.00</td>
            <td colSpan={2} className="p-2 text-right font-mono tabular-nums text-[10.5px]">0.00</td>
          </tr>
        </tfoot>
      </table>

      {/* Commercial & Technical Evaluation */}
      <div className="border border-slate-900 bg-white p-2.5 space-y-1.5 text-[10px]">
        <p className="font-bold text-slate-900 border-b border-slate-200 pb-1">ผลการประเมินเงื่อนไขทางการค้าและการจัดส่ง (Commercial Evaluation):</p>
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="p-1.5 bg-slate-50 border border-slate-300 rounded space-y-0.5">
              <p className="font-bold text-slate-900">{idx + 1}. {vendors[idx] || '........................................'}</p>
              <p>• เครดิตเทอม: .................... วัน</p>
              <p>• กำหนดส่ง: ภายใน ............ วัน</p>
              <p>• การรับประกัน: ................................</p>
            </div>
          ))}
        </div>
      </div>

      {/* Reason for Selection & Committee Signatures */}
      <div className="border border-slate-900 bg-white p-2 text-[10px] space-y-1">
        <p className="font-bold text-slate-900">สรุปความเห็นของคณะกรรมการจัดซื้อ:</p>
        <p className="text-slate-700 leading-normal">
          {summaryText || '................................................................................................................................................................................'}
        </p>
      </div>

      <UnifiedSignatureGrid
        columns={3}
        slots={[
          {
            roleLabel: 'ผู้จัดทำตารางเปรียบเทียบ',
            subtitle: 'เจ้าหน้าที่จัดซื้อโครงการ',
            date: docDate,
          },
          {
            roleLabel: 'ผู้ตรวจสอบด้านวิศวกรรม',
            subtitle: 'วิศวกรประจำโครงการ',
            cellBgClass: 'bg-slate-50/50',
          },
          {
            roleLabel: 'ผู้อนุมัติผลการคัดเลือก',
            subtitle: 'กรรมการผู้จัดการ / ผู้มีอำนาจ',
          },
        ]}
      />
    </div>
  );
}

// -------------------------------------------------------------------------
// 3. ใบขออนุมัติสั่งซื้อ (PA)
// -------------------------------------------------------------------------
export function PAApprovalTemplate({
  company = DEFAULT_COMPANY_INFO,
  paNo = '',
  docDate = '',
  vendorName = '',
  projectName = '',
  comparisonRef = '',
  deliveryLocation = '',
  creditTerm = '',
  items = [],
  subTotal = 0,
  vatAmount = 0,
  grandTotal = 0
}: {
  company?: CompanyInfo;
  paNo?: string;
  docDate?: string;
  vendorName?: string;
  projectName?: string;
  comparisonRef?: string;
  deliveryLocation?: string;
  creditTerm?: string;
  items?: Array<{ description: string; qty: number | string; unit: string; unitPrice: number; amount: number }>;
  subTotal?: number;
  vatAmount?: number;
  grandTotal?: number;
}) {
  return (
    <div className="space-y-4 text-slate-900 text-xs leading-relaxed bg-white p-6 border border-slate-300 print:border-none print:p-0">
      <UnifiedDocumentHeader
        company={company}
        tagText="ใบขออนุมัติสั่งซื้อ / PA Note"
        tagClass="border-emerald-900 bg-emerald-100 text-emerald-950"
        titleTh="ใบอนุมัติสั่งซื้อวัสดุ"
        titleEn="(PROCUREMENT APPROVAL : PA)"
        subDepartment="ฝ่ายบริหารงานจัดซื้อและพัสดุโครงการ"
        docNoLabel="เลขที่ PA"
        docNo={paNo || '-'}
        docDateLabel="วันที่ขออนุมัติ"
        docDate={docDate}
      />

      {/* Info Grid */}
      <div className="grid grid-cols-12 gap-2 text-[10px]">
        <div className="col-span-7 border border-slate-900 p-2 space-y-1 bg-white">
          <p><strong className="text-slate-800">โครงการ:</strong> {projectName || '-'}</p>
          <p><strong className="text-slate-800">ผู้ขายที่เสนอสั่งซื้อ:</strong> <span className="font-bold text-emerald-900">{vendorName || '-'}</span></p>
          <p><strong className="text-slate-800">สถานที่ส่งมอบ:</strong> {deliveryLocation || '-'}</p>
          <p><strong className="text-slate-800">เงื่อนไขการชำระเงิน:</strong> {creditTerm || '-'}</p>
        </div>
        <div className="col-span-5 border border-slate-900 p-2 space-y-1 bg-white">
          <p><strong className="text-slate-800">เลขที่ PA:</strong> <span className="font-mono tabular-nums font-bold">{paNo || '-'}</span></p>
          <p><strong className="text-slate-800">วันที่ขออนุมัติ:</strong> <span className="tabular-nums">{formatDocDate(docDate, '-')}</span></p>
          <p><strong className="text-slate-800">อ้างอิงตารางเปรียบเทียบ:</strong> <span className="font-mono tabular-nums">{comparisonRef || '-'}</span></p>
          <p><strong className="text-slate-800">ประเภทงบประมาณ:</strong> งบประมาณตามโครงการ</p>
        </div>
      </div>

      {/* Items Table */}
      <table className="w-full text-[10px] border-collapse border border-slate-900">
        <thead>
          <tr className="bg-slate-100 font-bold border-b border-slate-900 text-slate-900 text-center">
            <th className="border-r border-slate-900 p-1.5 w-10">ลำดับ</th>
            <th className="border-r border-slate-900 p-1.5 text-left">รายการวัสดุที่ขออนุมัติสั่งซื้อ</th>
            <th className="border-r border-slate-900 p-1.5 w-16">จำนวน</th>
            <th className="border-r border-slate-900 p-1.5 w-14">หน่วย</th>
            <th className="border-r border-slate-900 p-1.5 w-24">ราคา/หน่วย</th>
            <th className="p-1.5 w-28">จำนวนเงิน (บาท)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-300">
          {items.length > 0 ? (
            items.map((item, idx) => (
              <tr key={idx}>
                <td className="border-r border-slate-900 p-2 text-center font-mono tabular-nums font-bold">{idx + 1}</td>
                <td className="border-r border-slate-900 p-2 font-bold text-slate-950">{item.description}</td>
                <td className="border-r border-slate-900 p-2 text-center font-mono tabular-nums">{item.qty}</td>
                <td className="border-r border-slate-900 p-2 text-center">{item.unit}</td>
                <td className="border-r border-slate-900 p-2 text-right font-mono tabular-nums">{fmtNum(item.unitPrice)}</td>
                <td className="p-2 text-right font-mono tabular-nums font-bold">{fmtNum(item.amount)}</td>
              </tr>
            ))
          ) : (
            [1, 2, 3].map((rowNo) => (
              <tr key={rowNo}>
                <td className="border-r border-slate-900 p-2 text-center text-slate-400">{rowNo}</td>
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
          <tr className="bg-slate-50 font-bold border-t border-slate-900">
            <td colSpan={4} className="p-1.5 border-r border-slate-900 text-right">รวมเงินก่อนภาษี:</td>
            <td colSpan={2} className="p-1.5 text-right font-mono tabular-nums">{fmtNum(subTotal)} บาท</td>
          </tr>
          <tr className="bg-slate-50 font-bold border-t border-slate-300">
            <td colSpan={4} className="p-1.5 border-r border-slate-900 text-right">ภาษีมูลค่าเพิ่ม 7%:</td>
            <td colSpan={2} className="p-1.5 text-right font-mono tabular-nums">{fmtNum(vatAmount)} บาท</td>
          </tr>
          <tr className="bg-slate-100 font-black border-t-2 border-slate-900 text-slate-900">
            <td colSpan={4} className="p-2 border-r border-slate-900 text-right text-slate-900 text-[11px]">ยอดรวมสุทธิที่ขออนุมัติ:</td>
            <td colSpan={2} className="p-2 text-right font-mono tabular-nums text-[#005aa9] font-black text-sm">{fmtNum(grandTotal)} บาท</td>
          </tr>
        </tfoot>
      </table>

      <div className="border border-slate-900 p-2 text-[10px] bg-slate-50 flex justify-between items-center">
        <span>จำนวนเงินตัวอักษร: <strong>{grandTotal > 0 ? thaiBahtText(grandTotal) : '-'}</strong></span>
        <span className="text-slate-600 font-semibold">ตามระเบียบจัดซื้อจัดจ้าง</span>
      </div>

      <UnifiedSignatureGrid
        columns={4}
        compact
        slots={[
          {
            roleLabel: 'ผู้ขออนุมัติ (จัดซื้อ)',
            subtitle: 'เจ้าหน้าที่จัดซื้อ',
            date: docDate,
          },
          {
            roleLabel: 'ผู้ตรวจสอบ (วิศวกร)',
            subtitle: 'วิศวกรโครงการ',
            cellBgClass: 'bg-slate-50/50',
          },
          {
            roleLabel: 'ผู้ตรวจสอบงบประมาณ',
            subtitle: 'ผู้จัดการฝ่ายบัญชี/การเงิน',
          },
          {
            roleLabel: 'ผู้อนุมัติสั่งซื้อ (MD)',
            subtitle: 'กรรมการผู้จัดการ',
            cellBgClass: 'bg-emerald-50/30',
          },
        ]}
      />
    </div>
  );
}
