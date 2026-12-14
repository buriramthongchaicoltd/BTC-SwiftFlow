import React from 'react';
import { CompanyInfo, DEFAULT_COMPANY_INFO, fmtNum, formatDocDate } from './types';
import { UnifiedDocumentHeader, UnifiedSignatureGrid } from './DocumentSharedLayout';
import { getCompanyDocumentTheme, numberToThaiBaht } from '../../utils/thaiBahtText';
import { formatThaiDateDisplay } from '../../services/btcFlowWorkspaceService';
import { Printer, FileText, ShieldCheck } from 'lucide-react';

// -------------------------------------------------------------------------
// 4. ใบขออนุมัติสั่งจ้าง (SA)
// -------------------------------------------------------------------------
export function SAApprovalTemplate({
  company = DEFAULT_COMPANY_INFO,
  saNo = '',
  docDate = '',
  contractorName = '',
  projectName = '',
  workDescription = '',
  workDuration = '',
  installments = []
}: {
  company?: CompanyInfo;
  saNo?: string;
  docDate?: string;
  contractorName?: string;
  projectName?: string;
  workDescription?: string;
  workDuration?: string;
  installments?: Array<{ no?: number | string; description: string; percent: string; amount: number; retention: number; net: number }>;
}) {
  const totalAmount = installments.reduce((sum, it) => sum + (it.amount || 0), 0);
  const totalRetention = installments.reduce((sum, it) => sum + (it.retention || 0), 0);
  const totalNet = installments.reduce((sum, it) => sum + (it.net || 0), 0);

  return (
    <div className="space-y-4 text-slate-900 text-xs leading-relaxed bg-white p-6 border border-slate-300 print:border-none print:p-0">
      <UnifiedDocumentHeader
        company={company}
        tagText="ใบขออนุมัติสั่งจ้าง / SA Note"
        tagClass="border-amber-900 bg-amber-100 text-amber-950"
        titleTh="ใบอนุมัติสั่งจ้างเหมา"
        titleEn="(SUBCONTRACT APPROVAL : SA)"
        subDepartment="ฝ่ายบริหารสัญญาและจ้างเหมาช่วงงานก่อสร้าง"
        docNoLabel="เลขที่ SA"
        docNo={saNo || '-'}
        docDateLabel="วันที่ขออนุมัติ"
        docDate={docDate}
      />

      <div className="grid grid-cols-12 gap-2 text-[10px]">
        <div className="col-span-7 border border-slate-900 p-2 space-y-1 bg-white">
          <p><strong className="text-slate-800">โครงการ:</strong> {projectName || '-'}</p>
          <p><strong className="text-slate-800">ผู้รับเหมาช่วงที่เสนอจ้าง:</strong> <span className="font-bold text-amber-950">{contractorName || '-'}</span></p>
          <p><strong className="text-slate-800">ลักษณะงานจ้าง:</strong> {workDescription || '-'}</p>
          <p><strong className="text-slate-800">ระยะเวลาปฏิบัติงาน:</strong> {workDuration || '-'}</p>
        </div>
        <div className="col-span-5 border border-slate-900 p-2 space-y-1 bg-white">
          <p><strong className="text-slate-800">เลขที่ SA:</strong> <span className="font-mono tabular-nums font-bold">{saNo || '-'}</span></p>
          <p><strong className="text-slate-800">วันที่ขออนุมัติ:</strong> <span className="tabular-nums">{formatDocDate(docDate, '-')}</span></p>
          <p><strong className="text-slate-800">การแบ่งงวดงาน:</strong> <span className="tabular-nums">{installments.length > 0 ? `${installments.length} งวดงาน` : 'ตามสัญญา'}</span></p>
          <p><strong className="text-slate-800">การหักเงินประกัน:</strong> ตามเงื่อนไขสัญญา</p>
        </div>
      </div>

      <table className="w-full text-[10px] border-collapse border border-slate-900">
        <thead>
          <tr className="bg-slate-100 font-bold border-b border-slate-900 text-slate-900 text-center">
            <th className="border-r border-slate-900 p-1.5 w-10">งวดที่</th>
            <th className="border-r border-slate-900 p-1.5 text-left">รายละเอียดผลงานที่ต้องส่งมอบในแต่ละงวด</th>
            <th className="border-r border-slate-900 p-1.5 w-16">สัดส่วน</th>
            <th className="border-r border-slate-900 p-1.5 w-28">มูลค่างาน (บาท)</th>
            <th className="border-r border-slate-900 p-1.5 w-24">หักประกันผลงาน</th>
            <th className="p-1.5 w-28">ยอดจ่ายสุทธิ (บาท)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-300">
          {installments.length > 0 ? (
            installments.map((inst, idx) => (
              <tr key={idx}>
                <td className="border-r border-slate-900 p-2 text-center font-mono tabular-nums font-bold">{inst.no ?? idx + 1}</td>
                <td className="border-r border-slate-900 p-2 font-semibold">{inst.description}</td>
                <td className="border-r border-slate-900 p-2 text-center font-mono tabular-nums">{inst.percent}</td>
                <td className="border-r border-slate-900 p-2 text-right font-mono tabular-nums font-bold">{fmtNum(inst.amount)}</td>
                <td className="border-r border-slate-900 p-2 text-right font-mono tabular-nums text-rose-700">{inst.retention ? `-${fmtNum(Math.abs(inst.retention))}` : '0.00'}</td>
                <td className="p-2 text-right font-mono tabular-nums font-bold text-amber-950">{fmtNum(inst.net)}</td>
              </tr>
            ))
          ) : (
            [1, 2, 3, 4].map((rowNo) => (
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
          <tr className="bg-slate-100 font-black text-slate-900 border-t-2 border-slate-900">
            <td colSpan={3} className="p-2 border-r border-slate-900 text-right text-slate-900 text-[11px]">มูลค่างานรวมทั้งสิ้น (สัญญาจ้าง):</td>
            <td className="p-2 border-r border-slate-900 text-right font-mono tabular-nums text-slate-900 font-black text-xs">{fmtNum(totalAmount)}</td>
            <td className="p-2 border-r border-slate-900 text-right font-mono tabular-nums text-rose-700 font-black text-xs">{totalRetention ? `-${fmtNum(Math.abs(totalRetention))}` : '0.00'}</td>
            <td className="p-2 text-right font-mono tabular-nums text-emerald-700 font-black text-xs">{fmtNum(totalNet)} บาท</td>
          </tr>
        </tfoot>
      </table>

      <div className="border border-slate-900 p-2 text-[10px] bg-slate-50 flex justify-between items-center">
        <span>หมายเหตุภาษี: หักภาษี ณ ที่จ่าย (WHT) ตามอัตราที่ประมวลรัษฎากรกำหนด</span>
        <span className="text-amber-800 font-bold">อัตราค่าปรับล่าช้า: ตามข้อกำหนดในสัญญา</span>
      </div>

      <UnifiedSignatureGrid
        columns={3}
        slots={[
          {
            roleLabel: 'วิศวกรผู้ขออนุมัติสั่งจ้าง',
            subtitle: 'วิศวกรควบคุมงาน',
            date: docDate,
          },
          {
            roleLabel: 'ผู้จัดการฝ่ายสัญญาและจัดจ้าง',
            subtitle: 'หัวหน้าฝ่ายบริหารสัญญา',
            cellBgClass: 'bg-slate-50/50',
          },
          {
            roleLabel: 'ผู้อนุมัติสั่งจ้าง (MD)',
            subtitle: 'กรรมการผู้จัดการ',
            cellBgClass: 'bg-amber-50/30',
          },
        ]}
      />
    </div>
  );
}

// -------------------------------------------------------------------------
// 5. สัญญาจ้างเหมา (Subcontract Agreement) - ตามต้นฉบับสัญญาจริงเป๊ะ 100%
// -------------------------------------------------------------------------
export interface SubcontractAuthorizedPayeeItem {
  id: string;
  payeeName: string;
  payeeTaxId?: string;
  isPrimary?: boolean;
  relationshipNote?: string;
}

export interface SubcontractBoqLineItem {
  id?: string;
  itemCode?: string;
  description: string;
  unit?: string;
  contractQty: number;
  unitPrice: number;
}

export interface SubcontractorContractTemplateProps {
  company?: CompanyInfo;
  contractNo?: string;
  category?: 'construction' | 'transport';
  projectCode?: string;
  projectName?: string;
  contractDate?: string;
  contractLocation?: string;
  contractLocationAddress?: string;
  // ผู้ว่าจ้าง (Employer)
  employerName?: string;
  employerBranchLabel?: string;
  employerTaxId?: string;
  employerPhone?: string;
  employerRep?: string;
  employerPosition?: string;
  employerAddress?: string;
  // ผู้รับจ้าง (Contractor)
  contractorName?: string;
  contractorTaxId?: string;
  contractorRep?: string;
  contractorPosition?: string;
  contractorAddress?: string;
  // รายละเอียดงาน
  title?: string;
  workScope?: string;
  kmRange?: string;
  // ค่าจ้างและเงื่อนไขการเงิน
  vatMode?: 'INCL_VAT' | 'NO_VAT' | 'EXCL_VAT';
  contractAmount?: number;
  contractAmountText?: string;
  creditDays?: number;
  advancePct?: number;
  paymentDueDay?: number;
  retentionPercent?: number;
  retentionReturnMonths?: number;
  // ระยะเวลาและค่าปรับ
  durationMonths?: number;
  startDate?: string;
  endDate?: string;
  penaltyRatePct?: number;
  dailyPenalty?: number;
  dailyPenaltyText?: string;
  warrantyMonths?: number;
  notes?: string;
  authorizedPayees?: SubcontractAuthorizedPayeeItem[];
  boqLines?: SubcontractBoqLineItem[];
  showControlBar?: boolean;
  embedded?: boolean;
}

export function SubcontractorContractTemplate({
  company = DEFAULT_COMPANY_INFO,
  contractNo = '',
  category = 'construction',
  projectCode = '',
  projectName = '',
  contractDate = '',
  employerName,
  employerBranchLabel,
  employerTaxId,
  employerPhone,
  employerRep,
  employerAddress,
  contractorName = '',
  contractorTaxId = '',
  contractorRep = '',
  contractorAddress = '',
  title,
  workScope = '',
  kmRange = '',
  vatMode = 'NO_VAT',
  contractAmount = 0,
  creditDays = 0,
  advancePct = 0,
  paymentDueDay = 0,
  retentionPercent = 0,
  retentionReturnMonths,
  startDate = '',
  endDate = '',
  penaltyRatePct,
  dailyPenalty = 0,
  warrantyMonths,
  notes = '',
  authorizedPayees = [],
  boqLines = [],
  showControlBar = true,
  embedded = false,
}: SubcontractorContractTemplateProps) {
  const isConstruction = category !== 'transport';
  const effectiveEmployerName = employerName || company?.name || '-';
  const effectiveBranch = employerBranchLabel || company?.branch || (company?.branchCode ? `สาขา ${company.branchCode}` : '');
  const effectiveTaxId = employerTaxId || company?.taxId || '';
  const effectivePhone = employerPhone || company?.phone || '';
  const effectiveEmployerAddress = employerAddress || company?.address || '';
  const effectiveEmployerSignatory = employerRep || company?.signatory || '';
  const effectiveTitle = title || workScope || '';
  const effectiveCreditDays = creditDays || paymentDueDay || 0;

  const boqTotal = boqLines.reduce((sum, l) => sum + Number(l.contractQty || 0) * Number(l.unitPrice || 0), 0);
  const totalAmount = boqLines.length > 0 ? boqTotal : Number(contractAmount || 0);
  const exclVatAmount =
    vatMode === 'INCL_VAT' ? Math.round(((totalAmount * 100) / 107) * 100) / 100 : totalAmount;
  const vatAmount =
    vatMode === 'INCL_VAT' ? Math.round((totalAmount - exclVatAmount) * 100) / 100 : 0;
  const stampDuty =
    category === 'transport' || exclVatAmount <= 0 ? 0 : Math.ceil(exclVatAmount / 1000);

  const whtPct = isConstruction ? 3 : 1;
  const effectivePenaltyPct =
    penaltyRatePct !== undefined
      ? penaltyRatePct
      : dailyPenalty > 0 && totalAmount > 0
      ? Math.round(((dailyPenalty / totalAmount) * 100) * 100) / 100
      : 0.1;
  const dailyPenaltyAmt =
    dailyPenalty > 0
      ? dailyPenalty
      : Math.round(((totalAmount * effectivePenaltyPct) / 100) * 100) / 100;
  const effectiveWarrantyMonths =
    warrantyMonths !== undefined
      ? warrantyMonths
      : retentionReturnMonths !== undefined
      ? retentionReturnMonths
      : isConstruction
      ? 12
      : 0;

  const formattedContractDate = contractDate ? formatThaiDateDisplay(contractDate, contractDate) : '....................';
  const workStartLabel = startDate ? formatThaiDateDisplay(startDate, startDate) : formattedContractDate;
  const workEndLabel = endDate
    ? formatThaiDateDisplay(endDate, endDate)
    : 'ตามกำหนดเวลาและแผนงานก่อสร้างของโครงการ';

  const subAuthorizedPayees = authorizedPayees.filter((p) => !p.isPrimary);
  const companyTheme = getCompanyDocumentTheme(company?.logoText || effectiveEmployerName);

  const renderLetterhead = (docTitle: string, rightContent: React.ReactNode) => (
    <div className={`flex items-start justify-between gap-3 border-t-4 ${companyTheme.borderAccentClass} pt-2 border-b-2 pb-2 border-b-slate-900`}>
      <div className="flex items-start gap-3 min-w-0">
        {company?.logo && (
          <img
            src={company.logo}
            alt={effectiveEmployerName}
            referrerPolicy="no-referrer"
            className="max-h-[11.5mm] max-w-[34mm] w-auto object-contain shrink-0"
            onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
          />
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {company?.logoText && (
              <span className={`px-1.5 py-0.5 rounded-xs font-mono font-bold text-[9px] leading-none ${companyTheme.badgeClass}`}>
                {company.logoText}
              </span>
            )}
            <span className="text-[12.5px] font-bold text-slate-900 leading-tight">
              {effectiveEmployerName}
            </span>
            {effectiveBranch && (
              <span className="text-[9.5px] font-medium text-slate-600">
                ({effectiveBranch})
              </span>
            )}
          </div>
          {effectiveEmployerAddress && (
            <div className="text-[9px] text-slate-700 mt-0.5 leading-snug">
              ที่อยู่: {effectiveEmployerAddress}
            </div>
          )}
          {(effectiveTaxId || effectivePhone || company?.email) && (
            <div className="text-[9px] text-slate-700 mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 leading-snug">
              {effectiveTaxId && (
                <span>
                  เลขประจำตัวผู้เสียภาษี <strong className="font-mono tabular-nums text-slate-900">{effectiveTaxId}</strong>
                </span>
              )}
              {effectivePhone && <span>โทร. {effectivePhone}</span>}
              {company?.email && <span>E-Mail: {company.email}</span>}
            </div>
          )}
          {(projectCode || projectName) && (
            <div className="text-[9.5px] text-slate-600 mt-0.5">
              โครงการ:{' '}
              {projectCode ? <span className="font-mono font-semibold text-slate-800">[{projectCode}] </span> : null}
              {projectName || '-'}
            </div>
          )}
          <div className="text-[11px] font-bold text-slate-900 mt-1">{docTitle}</div>
        </div>
      </div>
      <div className="text-right shrink-0">{rightContent}</div>
    </div>
  );

  const pageClass = embedded
    ? 'print-a4-page bg-white mx-auto w-[210mm] min-h-[297mm] p-[14mm] shadow-md border border-slate-200 text-slate-900 text-[10.5px] leading-[1.65]'
    : 'contract-page print-a4-page bg-white p-6 sm:p-[14mm] border border-slate-300 shadow-sm max-w-[210mm] mx-auto min-h-[297mm] text-slate-900 text-[10.5px] leading-[1.65] print:border-none print:shadow-none print:p-0 print:min-h-0 print:m-0';

  return (
    <div className="space-y-6 text-slate-900 font-sans leading-relaxed">
      {!embedded && (
        <style dangerouslySetInnerHTML={{ __html: `
          @media print {
            @page {
              size: A4 portrait;
              margin: 10mm;
            }
            .contract-page {
              page-break-after: always !important;
              break-after: page !important;
              border: none !important;
              box-shadow: none !important;
              padding: 0 !important;
              margin: 0 !important;
              min-height: 0 !important;
            }
            .contract-page:last-child {
              page-break-after: auto !important;
              break-after: auto !important;
            }
          }
        `}} />
      )}

      {showControlBar && (
        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs print:hidden flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="p-1.5 bg-[#005aa9] text-white rounded-lg">
              <FileText className="w-4 h-4" />
            </span>
            <div>
              <div className="flex items-center gap-1.5">
                <h4 className="text-xs font-bold text-slate-900">
                  {isConstruction ? 'สัญญาจ้างเหมาช่วงงานก่อสร้าง' : 'สัญญาจ้างเหมาขนส่ง'} (2 ส่วน A4 · ป.พ.พ. + แนบท้าย BOQ)
                </h4>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-bold bg-emerald-100 text-[#009540]">
                  <ShieldCheck className="w-3 h-3" /> มาตรฐานเดียวกับระบบจัดจ้าง 100%
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                รูปแบบสัญญาทางกฎหมาย (ป.พ.พ.) พร้อมข้อตกลง Multi-Payee, อากรแสตมป์ และเอกสารแนบท้ายหมายเลข 1 (BOQ)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#005aa9] hover:bg-blue-800 text-white rounded-lg text-xs font-bold shadow-xs transition cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>พิมพ์สัญญา / PDF</span>
          </button>
        </div>
      )}

      {/* PART 1: MAIN LEGAL AGREEMENT */}
      <div className={pageClass}>
        <div className="mb-4 space-y-2">
          {renderLetterhead(
            isConstruction
              ? 'สัญญาจ้างเหมาช่วงงานก่อสร้าง (SUBCONTRACT AGREEMENT)'
              : 'สัญญาจ้างเหมาขนส่ง (TRANSPORTATION AGREEMENT)',
            <div className="text-[10px] text-slate-700 space-y-0.5">
              <div>
                เลขที่สัญญา: <strong className="font-mono text-slate-900">{contractNo || '....................'}</strong>
              </div>
              <div>
                วันที่ทำสัญญา: <strong>{formattedContractDate}</strong>
              </div>
            </div>
          )}
        </div>

        {/* Recitals / Contracting Parties */}
        <div className="mb-3.5 text-justify">
          <p>
            สัญญาฉบับนี้ทำขึ้น ณ วันที่ <strong>{formattedContractDate}</strong> ระหว่าง
          </p>
          <div className="mt-2 border border-slate-300 rounded p-2.5 bg-slate-50/50 space-y-2">
            <div>
              <strong>ฝ่ายที่ 1 (ผู้ว่าจ้าง):</strong>{' '}
              <strong>{effectiveEmployerName}</strong>
              {effectiveBranch ? ` (${effectiveBranch})` : ''}{' '}
              เลขประจำตัวผู้เสียภาษีอากร{' '}
              <span className="font-mono">
                {effectiveTaxId || '........................................'}
              </span>{' '}
              สำนักงานตั้งอยู่เลขที่{' '}
              <span>
                {effectiveEmployerAddress ||
                  '.......................................................................................................'}
              </span>{' '}
              {effectivePhone ? `โทร. ${effectivePhone} ` : ''}
              โดย{' '}
              <strong>
                {effectiveEmployerSignatory || '......................................................'}
              </strong>{' '}
              ผู้มีอำนาจลงนามผูกพันนิติบุคคล ซึ่งต่อไปในสัญญานี้เรียกว่า{' '}
              <strong>&ldquo;ผู้ว่าจ้าง&rdquo;</strong> ฝ่ายหนึ่ง กับ
            </div>
            <div className="border-t border-slate-200 pt-2">
              <strong>ฝ่ายที่ 2 (ผู้รับจ้าง):</strong>{' '}
              <strong>{contractorName || '........................................'}</strong> เลขประจำตัวผู้เสียภาษี /
              เลขประจำตัวประชาชน{' '}
              <span className="font-mono">
                {contractorTaxId || '........................................'}
              </span>{' '}
              ที่อยู่ / ภูมิลำเนาตั้งอยู่เลขที่{' '}
              <span>
                {contractorAddress ||
                  '.......................................................................................................'}
              </span>{' '}
              โดย{' '}
              <strong>
                {contractorRep || contractorName || '......................................................'}
              </strong>{' '}
              ผู้มีอำนาจกระทำการและลงนาม ซึ่งต่อไปในสัญญานี้เรียกว่า{' '}
              <strong>&ldquo;ผู้รับจ้าง&rdquo;</strong> อีกฝ่ายหนึ่ง
            </div>
          </div>
          <p className="mt-2">
            คู่สัญญาทั้งสองฝ่ายได้ตกลงเข้าทำสัญญากันภายใต้บทบัญญัติแห่งประมวลกฎหมายแพ่งและพาณิชย์
            ลักษณะ{' '}
            {isConstruction
              ? '7 (จ้างทำของ มาตรา 587–607)'
              : '8 (รับขน มาตรา 608–633)'}{' '}
            โดยมีข้อความและเงื่อนไขข้อตกลงดังต่อไปนี้
          </p>
        </div>

        {/* Legal Clauses 1 - 10 */}
        <div className="space-y-2.5 text-justify">
          <div>
            <div className="font-bold text-slate-900">
              ข้อ 1. วัตถุประสงค์และขอบเขตของงานที่ว่าจ้าง
            </div>
            <p>
              ผู้ว่าจ้างตกลงว่าจ้าง และผู้รับจ้างตกลงรับจ้างดำเนินการงาน{' '}
              <strong>&ldquo;{effectiveTitle || '............................................................'}&rdquo;</strong>{' '}
              {kmRange ? `บริเวณพื้นที่ปฏิบัติงาน ${kmRange} ` : ''}
              ในโครงการ {projectCode ? `${projectCode} ` : ''}({projectName || '........................................'}) ตามรายละเอียดรายการ ปริมาณงาน
              และราคาต่อหน่วยที่ปรากฏใน{' '}
              <strong>เอกสารแนบท้ายหมายเลข 1 (บัญชีแสดงปริมาณงานและราคาตามสัญญา)</strong>{' '}
              ซึ่งคู่สัญญาทั้งสองฝ่ายได้ลงนามกำกับไว้และถือเป็นส่วนหนึ่งของสัญญานี้
            </p>
          </div>

          <div>
            <div className="font-bold text-slate-900">
              ข้อ 2. ค่าจ้าง ภาษีมูลค่าเพิ่ม และเกณฑ์คำนวณปริมาณงาน
            </div>
            <p>
              ผู้ว่าจ้างตกลงชำระค่าจ้างให้แก่ผู้รับจ้างตามปริมาณงานที่ส่งมอบและผ่านการตรวจรับจริงในราคาต่อหน่วยตามเอกสารแนบท้ายหมายเลข 1
              คิดเป็นมูลค่าประมาณการตามสัญญาทั้งสิ้น{' '}
              <strong className="font-mono">{fmtNum(totalAmount)} บาท</strong> (
              <strong>{totalAmount > 0 ? numberToThaiBaht(totalAmount) : '-'}</strong>){' '}
              {vatMode === 'INCL_VAT'
                ? `ซึ่งเป็นราคาที่รวมภาษีมูลค่าเพิ่ม (VAT 7%) แล้ว (มูลค่างานก่อนภาษีมูลค่าเพิ่ม ${fmtNum(
                    exclVatAmount
                  )} บาท และภาษีมูลค่าเพิ่ม ${fmtNum(vatAmount)} บาท)`
                : 'ซึ่งเป็นราคาที่ไม่คิดภาษีมูลค่าเพิ่ม (No VAT) เนื่องจากผู้รับจ้างมิได้จดทะเบียนภาษีมูลค่าเพิ่ม หรือตกลงคิดราคาสุทธิไม่มี VAT'}{' '}
              ทั้งนี้ ราคาต่อหน่วยตามสัญญาเป็นราคาคงที่ตลอดอายุสัญญา เว้นแต่คู่สัญญาจะตกลงแก้ไขเปลี่ยนแปลงเป็นหนังสือ
            </p>
          </div>

          <div>
            <div className="font-bold text-slate-900">
              ข้อ 3. ระยะเวลาปฏิบัติงานและการส่งมอบงาน
            </div>
            <p>
              ผู้รับจ้างต้องเริ่มเข้าปฏิบัติงานตั้งแต่วันที่{' '}
              <strong>{workStartLabel}</strong> และต้องดำเนินการให้แล้วเสร็จสมบูรณ์พร้อมส่งมอบงานทั้งหมดภายในวันที่{' '}
              <strong>{workEndLabel}</strong>{' '}
              หากมีเหตุสุดวิสัยหรือคำสั่งเปลี่ยนแปลงแก้ไขงานจากผู้ว่าจ้างอันมิใช่ความผิดของผู้รับจ้าง
              ผู้รับจ้างต้องยื่นคำร้องขอขยายระยะเวลาเป็นหนังสือต่อผู้ว่าจ้างภายใน 7 วันนับแต่วันเกิดเหตุ
              มิฉะนั้นจะถือว่าผู้รับจ้างสละสิทธิ์ในการขอขยายระยะเวลา
            </p>
          </div>

          <div>
            <div className="font-bold text-slate-900">
              ข้อ 4. มาตรฐานงาน การตรวจรับงานหน้างาน (QC) และการแก้ไขงานบกพร่อง
            </div>
            <p>
              ผู้รับจ้างต้องจัดเตรียมเครื่องมือ แรงงานที่มีฝีมือ และปฏิบัติงานให้ถูกต้องตามแบบรูป รายการประกอบแบบ
              และมาตรฐานทางวิศวกรรมของผู้ว่าจ้าง
              ทุกครั้งที่ขอเบิกค่างวดงานจะต้องผ่านการตรวจวัดปริมาณและรับรองคุณภาพเป็นลายลักษณ์อักษรจากผู้แทนหน้างานของผู้ว่าจ้าง
              (ใบตรวจรับงาน QC) หากงานส่วนใดไม่ถูกต้องตามแบบหรือมีความชำรุดบกพร่อง
              ผู้รับจ้างต้องดำเนินการรื้อถอนหรือแก้ไขด้วยทุนทรัพย์ของตนเองให้แล้วเสร็จภายในระยะเวลาที่ผู้ว่าจ้างกำหนด
              หากเพิกเฉยผู้ว่าจ้างมีสิทธิ์จัดจ้างบุคคลภายนอกเข้าดำเนินการแทนโดยหักค่าใช้จ่ายที่เกิดขึ้นจริงบวกค่าดำเนินการจากเงินค่างวดหรือเงินประกันผลงานได้ทันที
            </p>
          </div>

          <div>
            <div className="font-bold text-slate-900">
              ข้อ 5. การเบิกจ่ายค่างวด (IPC) การหักกลบค่าวัสดุ/ค่าใช้จ่าย (DED) และภาษีหัก ณ ที่จ่าย
            </div>
            <p>
              ผู้ว่าจ้างจะชำระเงินค่างวดตามใบเบิกงวดงาน (IPC) ที่ได้รับอนุมัติแล้วภายใน{' '}
              <strong>
                {effectiveCreditDays ? `${effectiveCreditDays} วัน` : 'กำหนดรอบจ่ายมาตรฐานโครงการ'}
              </strong>{' '}
              นับจากวันที่เอกสารเบิกงวดครบถ้วนถูกต้อง
              {advancePct > 0
                ? ` โดยจะหักคืนเงินเบิกล่วงหน้าร้อยละ ${advancePct}% ตามสัดส่วนค่างวด`
                : ''}{' '}
              ในกรณีที่ผู้ว่าจ้างได้จัดซื้อวัสดุ เชื้อเพลิง เครื่องจักร หรือชำระค่าใช้จ่ายหน้างานแทนผู้รับจ้างตามเอกสารหักบัญชี (DED)
              ผู้รับจ้างยินยอมให้ผู้ว่าจ้างหักกลบยอดหนี้ดังกล่าวออกจากยอดเงินสุทธิที่พึงชำระในใบเบิกงวดได้ทันที
              และในการจ่ายเงินทุกงวด ผู้ว่าจ้างจะหักภาษีเงินได้ ณ ที่จ่ายตามประมวลรัษฎากรในอัตราร้อยละ{' '}
              <strong>{whtPct}%</strong>{' '}
              {isConstruction ? '(งานจ้างทำของ)' : '(งานจ้างขนส่ง)'}{' '}
              จากยอดค่าจ้างก่อนภาษีมูลค่าเพิ่มและก่อนหักกลบค่าวัสดุ
            </p>
            {subAuthorizedPayees.length > 0 && (
              <div className="mt-1.5 border border-slate-300 rounded p-2 bg-slate-50/60 space-y-1.5">
                <p className="text-[10px]">
                  <strong>ข้อตกลงผู้รับเงินร่วมภายใต้สัญญา (Multi-Payee · ข้อ 8 ง):</strong>{' '}
                  ผู้ว่าจ้างและผู้รับจ้างตกลงยินยอมให้ระบุรายชื่อผู้มีสิทธิรับเงินแทน/ผู้รับเงินร่วมภายใต้ผู้รับจ้างหลักตามตารางท้ายข้อนี้
                  โดยใบเบิกงวด (IPC) แต่ละฉบับต้องระบุผู้รับเงินจริงเพียง 1 ราย เพื่อออกหนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ) ให้ตรงตามเลขประจำตัวผู้เสียภาษีของผู้รับเงินจริง
                  การชำระเงินแก่ผู้รับเงินที่เชื่อมโยงไว้ถือว่าผู้ว่าจ้างได้ชำระหนี้ตามสัญญาแก่ผู้รับจ้างโดยชอบด้วยกฎหมายแล้ว
                  และเงินประกันผลงานที่หักไว้จากผู้รับเงินรายใดต้องจ่ายคืนให้ตรงกับผู้รับเงินและเลขผู้เสียภาษีรายเดิมเท่านั้น
                </p>
                <table className="w-full border-collapse border border-slate-300 text-[9.5px] bg-white">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-300 px-1.5 py-0.5 text-center w-8">ที่</th>
                      <th className="border border-slate-300 px-1.5 py-0.5 text-left">ชื่อผู้รับเงิน (50 ทวิ)</th>
                      <th className="border border-slate-300 px-1.5 py-0.5 text-left w-32">เลขผู้เสียภาษี (13 หลัก)</th>
                      <th className="border border-slate-300 px-1.5 py-0.5 text-left">บทบาท / ความสัมพันธ์ภายใต้ผู้รับจ้างหลัก</th>
                    </tr>
                  </thead>
                  <tbody>
                    {authorizedPayees.map((ap, i) => (
                      <tr key={ap.id}>
                        <td className="border border-slate-300 px-1.5 py-0.5 text-center">{i + 1}</td>
                        <td className="border border-slate-300 px-1.5 py-0.5 font-semibold">{ap.payeeName}</td>
                        <td className="border border-slate-300 px-1.5 py-0.5 font-mono">
                          {ap.payeeTaxId || '................................'}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-0.5">
                          {ap.isPrimary
                            ? 'ผู้รับจ้างหลักตามสัญญา'
                            : ap.relationshipNote || 'ผู้รับมอบอำนาจรับเงินใต้ผู้รับจ้างหลัก'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div>
            <div className="font-bold text-slate-900">
              ข้อ 6. เงินประกันผลงาน (Retention) และการรับประกันความชำรุดบกพร่อง
            </div>
            <p>
              {retentionPercent > 0
                ? `เพื่อเป็นหลักประกันการปฏิบัติตามสัญญาและการแก้ไขความชำรุดบกพร่อง ผู้ว่าจ้างจะหักเงินประกันผลงานไว้ร้อยละ ${retentionPercent}% ของมูลค่างานก่อนภาษีมูลค่าเพิ่มในใบเบิกงวดทุกงวด`
                : 'สัญญานี้ไม่มีการหักเงินประกันผลงานจากใบเบิกงวด'}{' '}
              {effectiveWarrantyMonths > 0
                ? `ผู้รับจ้างตกลงรับประกันความชำรุดบกพร่องของงานที่จ้างเป็นระยะเวลา ${effectiveWarrantyMonths} เดือน นับแต่วันที่ผู้ว่าจ้างตรวจรับมอบงานงวดสุดท้ายครบถ้วนสมบูรณ์`
                : 'ผู้รับจ้างยังคงต้องรับผิดชอบในความชำรุดบกพร่องหรือความเสียหายอันเกิดจากความประมาทเลินเล่อในการปฏิบัติงานตามประมวลกฎหมายแพ่งและพาณิชย์'}{' '}
              {retentionPercent > 0 &&
                `เงินประกันผลงานสะสมจะคืนให้แก่ผู้รับจ้างเมื่อส่งมอบงานครบถ้วนและพ้นกำหนดระยะเวลารับประกันผลงาน (หรือตามที่คู่สัญญาตกลงเป็นหนังสือ) โดยหักภาษีเงินได้ ณ ที่จ่ายร้อยละ ${whtPct}% เฉพาะในงวดที่จ่ายคืนเงินประกันจริง`}
            </p>
          </div>

          <div>
            <div className="font-bold text-slate-900">ข้อ 7. ค่าปรับกรณีส่งมอบงานล่าช้า</div>
            <p>
              {effectivePenaltyPct > 0
                ? `หากผู้รับจ้างไม่สามารถส่งมอบงานให้แล้วเสร็จตามกำหนดเวลาในข้อ 3 โดยมิใช่ความผิดของผู้ว่าจ้างหรือเหตุสุดวิสัย ผู้รับจ้างยินยอมให้ผู้ว่าจ้างปรับเป็นรายวันในอัตราร้อยละ ${effectivePenaltyPct.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}% ของมูลค่าสัญญาต่อวัน (${fmtNum(dailyPenaltyAmt)} บาท/วัน) นับถัดจากวันครบกำหนดจนถึงวันที่งานแล้วเสร็จสมบูรณ์ ทั้งนี้ค่าปรับรวมกันไม่เกินร้อยละ 10 ของมูลค่าสัญญา และให้ผู้ว่าจ้างหักค่าปรับจากค่างวดหรือเงินประกันผลงานได้ทันที`
                : 'หากผู้รับจ้างส่งมอบงานล่าช้ากว่ากำหนดโดยมิใช่เหตุสุดวิสัย ผู้รับจ้างต้องรับผิดชอบชดใช้ความเสียหายที่เกิดขึ้นจริงให้แก่ผู้ว่าจ้าง'}
            </p>
          </div>

          <div>
            <div className="font-bold text-slate-900">
              ข้อ 8. ความปลอดภัย แรงงาน การห้ามโอนสิทธิ และความรับผิดต่อบุคคลภายนอก
            </div>
            <p>
              (ก) ผู้รับจ้างต้องจัดให้คนงานสวมใส่อุปกรณ์คุ้มครองความปลอดภัยส่วนบุคคล (PPE) และปฏิบัติตามกฎความปลอดภัยอาชีวอนามัยของโครงการอย่างเคร่งครัด{' '}
              (ข) ผู้รับจ้างต้องรับผิดชอบค่าจ้าง สวัสดิการ เงินสมทบประกันสังคม และการจัดจ้างแรงงานที่ถูกต้องตามกฎหมายแรงงานไทยแต่เพียงผู้เดียว{' '}
              (ค) หากเกิดอุบัติเหตุหรือความเสียหายต่อชีวิต ร่างกาย หรือทรัพย์สินของบุคคลภายนอกอันเกิดจากการปฏิบัติงานของผู้รับจ้าง
              ผู้รับจ้างต้องรับผิดชอบชดใช้ค่าสินไหมทดแทนทั้งหมดแทนผู้ว่าจ้าง{' '}
              (ง) ผู้รับจ้างห้ามโอนสิทธิเรียกร้องตามสัญญานี้หรือนำงานไปจ้างช่วงต่อให้แก่บุคคลอื่น
              เว้นแต่จะได้รับความยินยอมเป็นหนังสือจากผู้ว่าจ้างล่วงหน้า
            </p>
          </div>

          <div>
            <div className="font-bold text-slate-900">
              ข้อ 9. การบอกเลิกสัญญา อากรแสตมป์ และการระงับข้อพิพาท
            </div>
            <p>
              ผู้ว่าจ้างมีสิทธิ์บอกเลิกสัญญานี้ได้ทันทีหากผู้รับจ้างละทิ้งงาน หยุดงานติดต่อกันเกิน 5 วันโดยไม่มีเหตุอันควร
              ปฏิบัติงานล่าช้าจนเห็นได้ชัดว่าจะไม่แล้วเสร็จตามกำหนด หรือไม่แก้ไขงานบกพร่องภายในเวลาที่แจ้งเตือน
              โดยผู้ว่าจ้างจะชำระค่างานเฉพาะส่วนที่ตรวจรับผ่านจริงหักด้วยค่าปรับ ค่าวัสดุ DED และค่าเสียหายที่เกิดขึ้น{' '}
              <strong>สำหรับอากรแสตมป์:</strong>{' '}
              {isConstruction
                ? `สัญญาจ้างทำของฉบับนี้ต้องติดอากรแสตมป์ตามประมวลรัษฎากร บัญชีอัตราอากรแสตมป์ ลักษณะตราสาร 4 (1 บาท ต่อสินจ้างทุก 1,000 บาท) คำนวณจากมูลค่าก่อน VAT เป็นเงิน ${stampDuty.toLocaleString('th-TH')} บาท โดยผู้รับจ้างเป็นผู้มีหน้าที่เสียอากรแสตมป์ตามกฎหมายภายใน 15 วันนับแต่วันทำสัญญา`
                : 'สัญญาจ้างขนส่งฉบับนี้ไม่อยู่ในบังคับต้องเสียอากรแสตมป์ตามลักษณะตราสาร 4 แห่งประมวลรัษฎากร'}{' '}
              หากมีข้อพิพาทเกิดขึ้น คู่สัญญาตกลงเจรจาโดยสุจริตก่อน หากไม่อาจตกลงกันได้ให้เสนอข้อพิพาทต่อศาลไทยที่มีเขตอำนาจ
            </p>
          </div>

          <div>
            <div className="font-bold text-slate-900">ข้อ 10. เอกสารแนบท้ายและการทำสัญญา</div>
            <p>
              {notes && (
                <span>
                  <strong>เงื่อนไขเฉพาะเพิ่มเติม:</strong> {notes}{' '}
                </span>
              )}
              สัญญานี้ทำขึ้นเป็นสองฉบับมีข้อความถูกต้องตรงกันทุกประการ คู่สัญญาทั้งสองฝ่ายได้อ่านและเข้าใจข้อความในสัญญานี้โดยตลอดแล้ว
              จึงลงลายมือชื่อและประทับตราสำคัญ (ถ้ามี) ไว้เป็นหลักฐานต่อหน้าพยาน
              และยึดถือไว้ฝ่ายละหนึ่งฉบับ
            </p>
          </div>
        </div>

        {/* Signatures & 2 Witnesses */}
        <div className="break-inside-avoid mt-6 pt-3 border-t border-slate-300 space-y-4">
          <div className="grid grid-cols-2 gap-6">
            <div className="border border-slate-300 rounded p-3 text-center min-h-[108px] flex flex-col justify-between">
              <div className="text-[10.5px] font-bold">
                ลงชื่อ ...................................................... ผู้ว่าจ้าง
              </div>
              <div className="pt-4 text-[10px] text-slate-700 space-y-0.5">
                <div>
                  ( {effectiveEmployerSignatory || '......................................................'} )
                </div>
                <div className="font-medium">{effectiveEmployerName}</div>
                <div>วันที่ ............/............/............</div>
              </div>
            </div>
            <div className="border border-slate-300 rounded p-3 text-center min-h-[108px] flex flex-col justify-between">
              <div className="text-[10.5px] font-bold">
                ลงชื่อ ...................................................... ผู้รับจ้าง
              </div>
              <div className="pt-4 text-[10px] text-slate-700 space-y-0.5">
                <div>
                  ( {contractorRep || '......................................................'} )
                </div>
                <div className="font-medium">{contractorName || '-'}</div>
                <div>วันที่ ............/............/............</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6 text-center text-[10px] text-slate-700">
            <div className="space-y-1 pt-2">
              <div>ลงชื่อ ...................................................... พยาน (1)</div>
              <div>( ...................................................... )</div>
              <div>วันที่ ............/............/............</div>
            </div>
            <div className="space-y-1 pt-2">
              <div>ลงชื่อ ...................................................... พยาน (2)</div>
              <div>( ...................................................... )</div>
              <div>วันที่ ............/............/............</div>
            </div>
          </div>
        </div>
      </div>

      {/* PART 2: ANNEX 1 - BOQ SCHEDULE */}
      <div className={`${pageClass} flex flex-col justify-between`}>
        <div>
          <div className="mb-4">
            {renderLetterhead(
              'เอกสารแนบท้ายสัญญาหมายเลข 1 · บัญชีแสดงปริมาณงานและราคาต่อหน่วยตามสัญญา (BOQ Schedule)',
              <div className="text-[10px] text-slate-700 space-y-0.5">
                <div>
                  อ้างอิงสัญญาเลขที่:{' '}
                  <strong className="font-mono text-slate-900">{contractNo || '....................'}</strong>
                </div>
                <div>ลงวันที่: {formattedContractDate}</div>
                <div>คู่สัญญา: {contractorName || '-'}</div>
              </div>
            )}
          </div>

          <div className="mb-3 text-[10.5px]">
            <strong>ขอบเขตงานตามสัญญา:</strong> {effectiveTitle || '-'}
          </div>

          <table className="w-full border-collapse border border-slate-400 text-[10.5px] mb-4">
            <thead>
              <tr className="bg-slate-100 text-slate-800">
                <th className="border border-slate-400 px-2 py-1.5 text-center w-10">ลำดับ</th>
                <th className="border border-slate-400 px-2 py-1.5 text-left w-24">รหัสงาน</th>
                <th className="border border-slate-400 px-2 py-1.5 text-left">รายละเอียดงานตามสัญญา</th>
                <th className="border border-slate-400 px-2 py-1.5 text-center w-16">หน่วย</th>
                <th className="border border-slate-400 px-2 py-1.5 text-right w-22">ปริมาณ</th>
                <th className="border border-slate-400 px-2 py-1.5 text-right w-24">ราคา/หน่วย</th>
                <th className="border border-slate-400 px-2 py-1.5 text-right w-28">รวมเงิน (บาท)</th>
              </tr>
            </thead>
            <tbody>
              {boqLines.length > 0 ? (
                boqLines.map((line, idx) => {
                  const lineTotal = Math.round(Number(line.contractQty || 0) * Number(line.unitPrice || 0) * 100) / 100;
                  return (
                    <tr key={line.id || idx}>
                      <td className="border border-slate-400 px-2 py-1.5 text-center">{idx + 1}</td>
                      <td className="border border-slate-400 px-2 py-1.5 font-mono text-[10px]">
                        {line.itemCode || '-'}
                      </td>
                      <td className="border border-slate-400 px-2 py-1.5">{line.description}</td>
                      <td className="border border-slate-400 px-2 py-1.5 text-center">{line.unit || '-'}</td>
                      <td className="border border-slate-400 px-2 py-1.5 text-right font-mono tabular-nums">
                        {fmtNum(line.contractQty)}
                      </td>
                      <td className="border border-slate-400 px-2 py-1.5 text-right font-mono tabular-nums">
                        {fmtNum(line.unitPrice)}
                      </td>
                      <td className="border border-slate-400 px-2 py-1.5 text-right font-mono tabular-nums font-semibold">
                        {fmtNum(lineTotal)}
                      </td>
                    </tr>
                  );
                })
              ) : (
                [1, 2, 3].map((rowNo) => (
                  <tr key={rowNo}>
                    <td className="border border-slate-400 px-2 py-2 text-center text-slate-400">{rowNo}</td>
                    <td className="border border-slate-400 px-2 py-2">&nbsp;</td>
                    <td className="border border-slate-400 px-2 py-2">&nbsp;</td>
                    <td className="border border-slate-400 px-2 py-2">&nbsp;</td>
                    <td className="border border-slate-400 px-2 py-2">&nbsp;</td>
                    <td className="border border-slate-400 px-2 py-2">&nbsp;</td>
                    <td className="border border-slate-400 px-2 py-2">&nbsp;</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              {vatMode === 'INCL_VAT' && (
                <>
                  <tr>
                    <td colSpan={6} className="border border-slate-400 px-2 py-1 text-right">
                      มูลค่างานก่อนภาษีมูลค่าเพิ่ม (Excl. VAT)
                    </td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono tabular-nums">
                      {fmtNum(exclVatAmount)}
                    </td>
                  </tr>
                  <tr>
                    <td colSpan={6} className="border border-slate-400 px-2 py-1 text-right">
                      ภาษีมูลค่าเพิ่ม 7% (VAT)
                    </td>
                    <td className="border border-slate-400 px-2 py-1 text-right font-mono tabular-nums">
                      {fmtNum(vatAmount)}
                    </td>
                  </tr>
                </>
              )}
              <tr className="bg-slate-100 font-bold">
                <td colSpan={6} className="border border-slate-400 px-2 py-1.5 text-right">
                  มูลค่ารวมตามสัญญาทั้งสิ้น ({vatMode === 'INCL_VAT' ? 'รวม VAT 7%' : 'ไม่มี VAT 7%'})
                </td>
                <td className="border border-slate-400 px-2 py-1.5 text-right font-mono tabular-nums">
                  {fmtNum(totalAmount)}
                </td>
              </tr>
              <tr>
                <td colSpan={7} className="border border-slate-400 px-2 py-1.5 text-center font-semibold">
                  ({totalAmount > 0 ? numberToThaiBaht(totalAmount) : '-'})
                </td>
              </tr>
            </tfoot>
          </table>

          <div className="border border-slate-300 rounded p-3 bg-slate-50/50 text-[10px] space-y-1">
            <div>
              <strong>สรุปเงื่อนไขทางภาษีและการเงินประกอบ BOQ:</strong>
            </div>
            <div>
              • ประเภทสัญญา: {isConstruction ? 'จ้างเหมางานก่อสร้าง/บริการ (WHT 3%)' : 'จ้างเหมาขนส่ง (WHT 1%)'}
              {' · '}
              {retentionPercent > 0
                ? `หักประกันผลงาน ${retentionPercent}% ของค่างานก่อน VAT`
                : 'ไม่หักประกันผลงาน'}
              {' · '}
              เครดิตจ่าย{' '}
              {effectiveCreditDays ? `${effectiveCreditDays} วัน` : 'ตามรอบโครงการ'}
            </div>
            <div>
              • อากรแสตมป์ตามประมวลรัษฎากร:{' '}
              {isConstruction
                ? `${stampDuty.toLocaleString('th-TH')} บาท (ผู้รับจ้างรับผิดชอบตามลักษณะตราสาร 4)`
                : 'ไม่มี (สัญญาจ้างขนส่งไม่เข้าข่ายลักษณะตราสาร 4)'}
            </div>
            {notes && <div>• หมายเหตุ: {notes}</div>}
          </div>
        </div>

        <div className="break-inside-avoid grid grid-cols-2 gap-8 pt-6 border-t border-slate-300 text-center text-[10px] mt-6">
          <div className="space-y-1">
            <div>ลงชื่อ ...................................................... ผู้ว่าจ้าง</div>
            <div>({effectiveEmployerSignatory || effectiveEmployerName})</div>
            <div>วันที่ ............/............/............</div>
          </div>
          <div className="space-y-1">
            <div>ลงชื่อ ...................................................... ผู้รับจ้าง</div>
            <div>({contractorRep || contractorName || '-'})</div>
            <div>วันที่ ............/............/............</div>
          </div>
        </div>
      </div>
    </div>
  );
}

// -------------------------------------------------------------------------
// 6. ใบส่งของ / ตรวจรับพัสดุหน้างาน (GRN)
// -------------------------------------------------------------------------
export function DeliveryNoteTemplate({
  company = DEFAULT_COMPANY_INFO,
  grnNo = '',
  docDate = '',
  vendorName = '',
  projectName = '',
  location = '',
  truckNo = '',
  driverName = '',
  poRef = '',
  invRef = '',
  items = []
}: {
  company?: CompanyInfo;
  grnNo?: string;
  docDate?: string;
  vendorName?: string;
  projectName?: string;
  location?: string;
  truckNo?: string;
  driverName?: string;
  poRef?: string;
  invRef?: string;
  items?: Array<{
    description: string;
    orderedQty?: number | string;
    receivedQty?: number | string;
    unit?: string;
    status?: string;
    qcNote?: string;
  }>;
}) {
  return (
    <div className="space-y-4 text-slate-900 text-xs leading-relaxed bg-white p-6 border border-slate-300 print:border-none print:p-0">
      <UnifiedDocumentHeader
        company={company}
        tagText="ใบตรวจรับพัสดุ / GRN"
        tagClass="border-sky-900 bg-sky-100 text-sky-950"
        titleTh="ใบส่งของ / ตรวจรับพัสดุ"
        titleEn="(GOODS RECEIVING NOTE : GRN)"
        subDepartment="ฝ่ายคลังพัสดุและตรวจสอบคุณภาพหน้างาน (QC / Site Receiving)"
        docNoLabel="เลขที่ใบรับพัสดุ"
        docNo={grnNo || '-'}
        docDateLabel="วันที่ส่งของ"
        docDate={docDate}
      />

      {/* Info Grid */}
      <div className="grid grid-cols-12 gap-2 text-[10px]">
        <div className="col-span-7 border border-slate-900 p-2 space-y-1 bg-white">
          <p><strong className="text-slate-800">โครงการ:</strong> {projectName || '-'}</p>
          <p><strong className="text-slate-800">ผู้จัดส่ง / ร้านค้า:</strong> <span className="font-bold text-slate-900">{vendorName || '-'}</span></p>
          <p><strong className="text-slate-800">สถานที่ตรวจรับ:</strong> {location || '-'}</p>
          <p><strong className="text-slate-800">ทะเบียนรถขนส่ง:</strong> <span className="font-mono">{truckNo || '-'}</span> (พนักงานขับรถ: {driverName || '-'})</p>
        </div>
        <div className="col-span-5 border border-slate-900 p-2 space-y-1 bg-white">
          <p><strong className="text-slate-800">เลขที่ใบรับพัสดุ:</strong> <span className="font-mono tabular-nums font-bold">{grnNo || '-'}</span></p>
          <p><strong className="text-slate-800">วันที่ส่งของ:</strong> <span className="tabular-nums">{formatDocDate(docDate, '-')}</span></p>
          <p><strong className="text-slate-800">อ้างอิงใบสั่งซื้อ:</strong> <span className="font-mono tabular-nums">{poRef || '-'}</span></p>
          <p><strong className="text-slate-800">ใบกำกับภาษีร้านค้าเลขที่:</strong> <span className="font-mono tabular-nums">{invRef || '-'}</span></p>
        </div>
      </div>

      {/* Inspection Items Table */}
      <table className="w-full text-[10px] border-collapse border border-slate-900">
        <thead>
          <tr className="bg-slate-100 font-bold border-b border-slate-900 text-slate-900 text-center">
            <th className="border-r border-slate-900 p-1.5 w-10">ลำดับ</th>
            <th className="border-r border-slate-900 p-1.5 text-left">รายการพัสดุ / สเปกสินค้า</th>
            <th className="border-r border-slate-900 p-1.5 w-16">จน. สั่งซื้อ</th>
            <th className="border-r border-slate-900 p-1.5 w-16 bg-sky-50">จน. ส่งจริง</th>
            <th className="border-r border-slate-900 p-1.5 w-14">หน่วย</th>
            <th className="border-r border-slate-900 p-1.5 w-24">ผลตรวจสภาพ</th>
            <th className="p-1.5 w-32">บันทึกหน้างาน / QC</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-300">
          {items.length > 0 ? (
            items.map((item, idx) => (
              <tr key={idx}>
                <td className="border-r border-slate-900 p-2 text-center font-mono tabular-nums font-bold">{idx + 1}</td>
                <td className="border-r border-slate-900 p-2 font-bold text-slate-950">{item.description}</td>
                <td className="border-r border-slate-900 p-2 text-center font-mono tabular-nums">{item.orderedQty ?? '-'}</td>
                <td className="border-r border-slate-900 p-2 text-center font-mono tabular-nums font-bold bg-sky-50 text-sky-950">{item.receivedQty ?? '-'}</td>
                <td className="border-r border-slate-900 p-2 text-center">{item.unit || '-'}</td>
                <td className="border-r border-slate-900 p-2 text-center font-bold text-slate-800">{item.status || '-'}</td>
                <td className="p-2 text-slate-600 text-[9px]">{item.qcNote || '-'}</td>
              </tr>
            ))
          ) : (
            [1, 2, 3].map((rowNo) => (
              <tr key={rowNo}>
                <td className="border-r border-slate-900 p-2 text-center text-slate-400">{rowNo}</td>
                <td className="border-r border-slate-900 p-2">&nbsp;</td>
                <td className="border-r border-slate-900 p-2">&nbsp;</td>
                <td className="border-r border-slate-900 p-2 bg-sky-50/40">&nbsp;</td>
                <td className="border-r border-slate-900 p-2">&nbsp;</td>
                <td className="border-r border-slate-900 p-2">&nbsp;</td>
                <td className="p-2">&nbsp;</td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <div className="border border-slate-900 p-2 text-[10px] bg-slate-50 space-y-1">
        <p className="font-bold text-slate-900">สรุปผลการตรวจสอบพัสดุ:</p>
        <p className="text-slate-800">
          [ &nbsp; ] ได้รับพัสดุถูกต้องครบถ้วนตามใบสั่งซื้อ สินค้าอยู่ในสภาพสมบูรณ์ ไม่มีความเสียหาย และอนุญาตให้นำเข้าจัดเก็บในคลังพัสดุหน้างานได้
        </p>
      </div>

      <UnifiedSignatureGrid
        columns={3}
        slots={[
          {
            roleLabel: 'พนักงานขับรถผู้ส่งสินค้า',
            signerName: driverName || undefined,
            subtitle: vendorName || 'ผู้จัดส่ง / ร้านค้า',
            date: docDate,
          },
          {
            roleLabel: 'เจ้าหน้าที่คลังผู้ตรวจนับ',
            subtitle: 'เจ้าหน้าที่คลังหน้างาน',
            date: docDate,
            cellBgClass: 'bg-slate-50/50',
          },
          {
            roleLabel: 'วิศวกรผู้รับรองคุณภาพ (QC)',
            subtitle: 'วิศวกรโยธาควบคุมงาน',
            cellBgClass: 'bg-sky-50/30',
          },
        ]}
      />
    </div>
  );
}

// -------------------------------------------------------------------------
// 7. ใบเบิกค่างวดผู้รับเหมา (Payment Certificate : IPC)
// -------------------------------------------------------------------------
export interface IpcWorkLineItem {
  id?: string;
  itemCode?: string;
  description: string;
  inspectionNo?: string;
  acceptedQty: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
}

export interface IpcRetentionClaimItem {
  retentionEntryId?: string;
  retentionNo: string;
  sourceIpcNo: string;
  payeeName: string;
  claimAmount: number;
}

export interface IpcPulledDeductionItem {
  deductDocId?: string;
  docNo: string;
  deductPeriod: string;
  deductDate: string;
  amountInclVat: number;
  refSummary?: string;
  itemSummary?: string;
  notes?: string;
}

export interface SubcontractorBillingTemplateProps {
  company?: CompanyInfo;
  ipcNo?: string;
  category?: 'construction' | 'transport';
  statusText?: string;
  isDraft?: boolean;
  isFinalPeriod?: boolean;
  docDate?: string;
  payDate?: string;
  paidDate?: string;
  rrNo?: string;
  paymentMethod?: 'TRANSFER' | 'AVAL' | 'CHEQUE' | string;
  projectCode?: string;
  projectName?: string;
  projectKmRange?: string;
  contractorName?: string;
  payeeName?: string;
  payeeTaxId?: string;
  payeeBranch?: string;
  payeePnd?: string;
  payeeAddress?: string;
  payeeBankSummary?: string;
  payeeBankName?: string;
  payeeBankBranch?: string;
  payeeBankAccountType?: string;
  payeeBankAccountNo?: string;
  payeeBankAccountName?: string;
  payeeBankMatchesLegalName?: boolean;
  payeeBankAuthNote?: string;
  hasPayeeSnapshot?: boolean;
  contractRef?: string;
  contractTitle?: string;
  contractKmRange?: string;
  advancePct?: number;
  vatMode?: 'INCL_VAT' | 'NO_VAT' | string;
  installmentNo?: number;
  installmentDesc?: string;
  claimPercent?: number;
  claimAmount?: number;
  workExclVat?: number;
  workVat?: number;
  retentionClaimAmount?: number;
  retentionPercent?: number;
  retentionWithheld?: number;
  whtPercent?: number;
  whtAmount?: number;
  deductContractReserve?: number;
  deductAdvance?: number;
  deductOther?: number;
  deductMaterialTotal?: number;
  netPayable?: number;
  notes?: string;
  verifiedPrintAt?: string;
  verifiedPrintBy?: string;
  workLines?: IpcWorkLineItem[];
  retentionClaims?: IpcRetentionClaimItem[];
  pulledDeductions?: IpcPulledDeductionItem[];
  packetSummary?: {
    totalPages: number;
    qcLabel: string;
    dedLabel: string;
    scanLabel: string;
  };
}

export function SubcontractorBillingTemplate({
  company = DEFAULT_COMPANY_INFO,
  ipcNo = '',
  category = 'construction',
  statusText = '',
  isDraft = false,
  isFinalPeriod = false,
  docDate = '',
  payDate = '',
  paidDate = '',
  rrNo = '',
  paymentMethod = 'TRANSFER',
  projectCode = '',
  projectName = '',
  projectKmRange = '',
  contractorName = '',
  payeeName = '',
  payeeTaxId = '',
  payeeBranch = '',
  payeePnd = '',
  payeeAddress = '',
  payeeBankSummary = '',
  payeeBankName = '',
  payeeBankBranch = '',
  payeeBankAccountType = '',
  payeeBankAccountNo = '',
  payeeBankAccountName = '',
  payeeBankMatchesLegalName = true,
  payeeBankAuthNote = '',
  hasPayeeSnapshot = false,
  contractRef = '',
  contractTitle = '',
  contractKmRange = '',
  advancePct = 0,
  vatMode = 'NO_VAT',
  installmentNo = 1,
  installmentDesc = '',
  claimAmount = 0,
  workExclVat,
  workVat = 0,
  retentionClaimAmount = 0,
  retentionPercent = 0,
  retentionWithheld,
  whtPercent,
  whtAmount,
  deductContractReserve = 0,
  deductAdvance = 0,
  deductOther = 0,
  deductMaterialTotal,
  netPayable,
  notes = '',
  verifiedPrintAt = '',
  verifiedPrintBy = '',
  workLines = [],
  retentionClaims = [],
  pulledDeductions = [],
  packetSummary,
}: SubcontractorBillingTemplateProps) {
  const isTransport = category === 'transport';
  const theme = isTransport
    ? {
        label: 'งานจ้างขนส่ง',
        ruleHint: 'หัก ณ ที่จ่าย 1% · ไม่หักประกันผลงาน',
        printHeaderBg: 'bg-[#b45309] text-white',
        printSubHeaderBg: 'bg-[#fef3c7] text-[#78350f]',
        printBorder: 'border-[#b45309]',
        printTotalBg: 'bg-[#fef3c7] text-[#78350f]',
      }
    : {
        label: 'งานจ้างเหมาช่วงงานก่อสร้าง / บริการ',
        ruleHint: 'หัก ณ ที่จ่าย 3% · หักประกันผลงานตามเงื่อนไขสัญญา',
        printHeaderBg: 'bg-[#2d5a27] text-white',
        printSubHeaderBg: 'bg-[#e8f0dc] text-[#1f3b14]',
        printBorder: 'border-[#3b6629]',
        printTotalBg: 'bg-[#e8f0dc] text-[#1a3310]',
      };

  const printBox = (checked: boolean) => (checked ? '[✓]' : '[ ]');
  const effectiveWhtPct = whtPercent !== undefined ? whtPercent : isTransport ? 1 : 3;
  const effectiveWorkTotal =
    workLines.length > 0
      ? workLines.reduce((s, l) => s + Number(l.lineTotal || 0), 0)
      : Number(claimAmount || 0);
  const effectiveWorkExclVat =
    workExclVat !== undefined
      ? workExclVat
      : vatMode === 'INCL_VAT'
      ? Math.round(((effectiveWorkTotal * 100) / 107) * 100) / 100
      : effectiveWorkTotal;
  const effectiveWorkVat =
    workVat || (vatMode === 'INCL_VAT' ? Math.round((effectiveWorkTotal - effectiveWorkExclVat) * 100) / 100 : 0);
  const effectiveRetClaim =
    retentionClaims.length > 0
      ? retentionClaims.reduce((s, r) => s + Number(r.claimAmount || 0), 0)
      : Number(retentionClaimAmount || 0);
  const grossBeforeDeductions = Math.round((effectiveWorkTotal + effectiveRetClaim) * 100) / 100;
  const effectiveRetentionWithheld =
    retentionWithheld !== undefined
      ? retentionWithheld
      : !isTransport
      ? Math.round(((effectiveWorkExclVat * retentionPercent) / 100) * 100) / 100
      : 0;
  const taxBaseWork = Math.max(0, Math.round((effectiveWorkExclVat - effectiveRetentionWithheld) * 100) / 100);
  const taxBaseTotal = Math.round((taxBaseWork + effectiveRetClaim) * 100) / 100;
  const effectiveWhtAmount =
    whtAmount !== undefined
      ? whtAmount
      : Math.round(((taxBaseWork * effectiveWhtPct + effectiveRetClaim * 3) / 100) * 100) / 100;
  const effectiveDeductMaterial =
    deductMaterialTotal !== undefined
      ? deductMaterialTotal
      : pulledDeductions.reduce((s, d) => s + Number(d.amountInclVat || 0), 0);
  const totalDeductContract = Math.round((deductContractReserve + deductAdvance + deductOther) * 100) / 100;
  const totalAllDeduct = Math.round((totalDeductContract + effectiveDeductMaterial) * 100) / 100;
  const effectiveNetPayable =
    netPayable !== undefined
      ? netPayable
      : Math.max(0, Math.round((grossBeforeDeductions - effectiveRetentionWithheld - effectiveWhtAmount - totalAllDeduct) * 100) / 100);

  const effectivePayeeName = payeeName || contractorName;
  const periodDisplay = installmentDesc || `งวดที่ ${installmentNo}`;
  const totalPages = packetSummary?.totalPages || 1;

  return (
    <div className="doc-print-sheet space-y-2.5 text-slate-900 text-[10px] leading-snug bg-white p-5 sm:p-[11mm] border border-slate-200 print:border-none print:p-0 flex flex-col justify-between min-h-[270mm]">
      <div className="space-y-2.5">
        {isDraft && (
          <div className="border-2 border-dashed border-amber-500 bg-amber-50 px-3 py-1.5 rounded-sm flex items-center justify-between gap-2 text-amber-950">
            <span className="font-bold text-[10.5px] tracking-wide">
              [ ฉบับร่าง / เพื่อตรวจสอบ — DRAFT FOR REVIEW ]
            </span>
            <span className="text-[9px] font-medium">
              ยังไม่ยืนยันเข้าคิวจ่ายเงิน · ยังไม่ล็อกบิล DED / QC / เงินประกัน
            </span>
          </div>
        )}

        <UnifiedDocumentHeader
          compact
          company={company}
          borderAccentClass={theme.printBorder}
          bottomBorderClass={theme.printBorder}
          tagText={`ประเภท: ${theme.label} · WHT ${effectiveWhtPct}%`}
          tagClass={`${theme.printHeaderBg} ${theme.printBorder}`}
          titleTh="ใบแจ้งชำระเงินและหักผู้รับเหมา (IPC)"
          titleEn="INTERIM PAYMENT CERTIFICATE (COVER)"
          subDepartment="ใบปะหน้าหลัก · ฝ่ายบริหารสัญญาและจัดจ้าง"
          docNo={ipcNo || '-'}
          statusText={statusText || '-'}
        />

        {/* Project & Contract Terms Block */}
        <div className={`border ${theme.printBorder} rounded-sm overflow-hidden`}>
          <div className={`px-2.5 py-1 font-bold text-[10px] flex items-center justify-between ${theme.printHeaderBg}`}>
            <span>ข้อมูลโครงการและเงื่อนไขสัญญา</span>
            <span className="font-normal text-[9.5px]">{theme.ruleHint}</span>
          </div>
          <div className="p-2 grid grid-cols-12 gap-x-3 gap-y-1 text-[9.5px]">
            <div className="col-span-12 border-b border-slate-200 pb-1">
              <span className="font-semibold text-slate-600">โครงการ:</span>{' '}
              <span className="font-semibold text-slate-900">
                {projectCode ? `[${projectCode}] ` : ''}{projectName || '-'}
              </span>
              {projectKmRange ? ` (${projectKmRange})` : ''}
            </div>

            <div className="col-span-7 space-y-0.5">
              <div>
                <span className="font-semibold text-slate-600">คู่สัญญาผู้รับเหมาช่วง:</span>{' '}
                <span className="font-semibold text-slate-900">{contractorName || '-'}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-600">ผู้รับเงินจริง (50 ทวิ):</span>{' '}
                <span className="font-semibold text-slate-900">{effectivePayeeName || '-'}</span>{' '}
                {(payeeTaxId || payeeBranch || payeePnd) && (
                  <span className="font-mono text-slate-700">
                    (Tax ID: {payeeTaxId || '-'}
                    {payeeBranch ? ` · ${payeeBranch}` : ''}
                    {payeePnd ? ` · ${payeePnd}` : ''})
                  </span>
                )}
                {hasPayeeSnapshot && (
                  <span className="ml-1 text-[8.5px] text-emerald-700 font-medium">[Snapshot ณ วันจ่าย]</span>
                )}
              </div>
              {payeeAddress && (
                <div className="text-[9px] text-slate-600">
                  <span className="font-semibold">ที่อยู่ 50 ทวิ:</span> {payeeAddress}
                </div>
              )}
              <div>
                <span className="font-semibold text-slate-600">สัญญาเลขที่:</span>{' '}
                <span className="font-mono font-semibold text-slate-900">{contractRef || '-'}</span>
                {contractTitle ? ` · ${contractTitle}` : ''}
              </div>
              <div className="pt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                <span className="font-semibold text-slate-600">ประเภทการเบิก:</span>
                <span className="font-mono">
                  {printBox(workLines.length > 0 || effectiveWorkTotal > 0)} เบิกค่างานงวดปัจจุบัน
                </span>
                <span className="font-mono">
                  {printBox(retentionClaims.length > 0 || effectiveRetClaim > 0)} เบิกคืนประกันผลงาน (WHT 3%)
                </span>
              </div>
            </div>

            <div className="col-span-5 space-y-0.5 border-l border-slate-200 pl-2.5">
              <div>
                <span className="font-semibold text-slate-600">วันที่จัดทำเอกสาร:</span>{' '}
                <span className="font-mono">{docDate ? formatThaiDateDisplay(docDate, docDate) : '-'}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-600">ช่วงกิโลเมตร / พื้นที่:</span>{' '}
                <span>{contractKmRange || '-'}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-600">ประจำงวดที่:</span>{' '}
                <strong className="text-slate-900">{periodDisplay}</strong>
                {isFinalPeriod ? ' (งวดสุดท้าย/ส่งมอบ)' : ''}
              </div>
              <div>
                <span className="font-semibold text-slate-600">กำหนดจ่ายเงิน:</span>{' '}
                <span className="font-mono">{payDate ? formatThaiDateDisplay(payDate, payDate) : '-'}</span>
              </div>
              <div className="pt-0.5">
                <span className="font-semibold text-slate-600">วิธีการรับชำระเงิน:</span>{' '}
                <span className="font-mono">
                  {printBox(paymentMethod === 'TRANSFER')} โอน{' '}
                  {printBox(paymentMethod === 'AVAL')} ตั๋ว Aval{' '}
                  {printBox(paymentMethod === 'CHEQUE')} Cheque
                </span>
                {(paidDate || rrNo) && (
                  <div className="text-[9px] text-slate-600 font-mono">
                    {rrNo ? `RR: ${rrNo}` : ''}{' '}
                    {paidDate ? `· จ่ายเมื่อ ${formatThaiDateDisplay(paidDate, paidDate)}` : ''}
                  </div>
                )}
              </div>
            </div>

            <div className="col-span-12 border-t border-slate-200 bg-slate-50/80 px-2 py-1 mt-0.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 text-[9.5px]">
              {payeeBankName && payeeBankAccountNo ? (
                <>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-slate-900">
                    <span className="font-bold text-slate-700">บัญชีรับโอนเงิน:</span>
                    <span>
                      <span className="text-slate-600">ธนาคาร:</span>{' '}
                      <strong className="font-semibold">{payeeBankName}</strong>
                      {payeeBankBranch ? ` (${payeeBankBranch})` : ''}
                    </span>
                    <span>
                      <span className="text-slate-600">เลขที่บัญชี:</span>{' '}
                      <strong className="font-mono tabular-nums font-bold tracking-wide">{payeeBankAccountNo}</strong>
                    </span>
                    <span>
                      <span className="text-slate-600">ชื่อบัญชี:</span>{' '}
                      <strong className="font-semibold">{payeeBankAccountName || effectivePayeeName || '-'}</strong>
                      {payeeBankAccountType ? ` (${payeeBankAccountType})` : ''}
                    </span>
                  </div>
                  {(payeeBankMatchesLegalName === false || payeeBankAuthNote) && (
                    <span className="font-semibold text-amber-800 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded-sm text-[8.5px]">
                      ⚠ ชื่อบัญชีไม่ตรง 50 ทวิ{payeeBankAuthNote ? `: ${payeeBankAuthNote}` : ' · ตรวจสอบหนังสือมอบอำนาจก่อนโอน'}
                    </span>
                  )}
                </>
              ) : payeeBankSummary ? (
                <div className="text-slate-800">
                  <span className="font-bold text-slate-700">บัญชีรับโอนเงิน:</span>{' '}
                  <span className="font-medium">{payeeBankSummary}</span>
                </div>
              ) : ipcNo ? (
                <div className="text-amber-800">
                  <span className="font-bold">บัญชีรับโอนเงิน:</span>{' '}
                  <span>— ยังไม่ได้ผูกบัญชีธนาคารในทะเบียนคู่ค้ากลาง (ตรวจสอบวิธีจ่ายก่อนโอนเงิน) —</span>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-slate-700 w-full">
                  <span className="font-bold text-slate-800">บัญชีรับโอนเงิน:</span>
                  <span>ธนาคาร: ........................................</span>
                  <span>เลขที่บัญชี: ........................................</span>
                  <span>ชื่อบัญชี: ........................................</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Section 1: Work Value */}
        <div>
          <div className="flex items-center justify-between text-[10px] font-bold text-slate-900 mb-1">
            <span>1. มูลค่างานงวดปัจจุบัน (ตามผลงานที่ตรวจรับผ่าน QC)</span>
            <span className="font-mono font-normal text-[9.5px] text-slate-700">
              {printBox(isFinalPeriod)} งวดสุดท้าย &nbsp;{' '}
              {printBox(vatMode === 'INCL_VAT')} ราคารวม VAT 7% &nbsp;{' '}
              {printBox(vatMode === 'NO_VAT')} ราคาไม่มี VAT 7%
            </span>
          </div>
          <table className={`w-full table-fixed border-collapse border ${theme.printBorder} text-[9.5px]`}>
            <thead>
              <tr className={theme.printHeaderBg}>
                <th className={`border ${theme.printBorder} px-1 py-1 text-center w-[38px]`}>ลำดับ</th>
                <th className={`border ${theme.printBorder} px-1.5 py-1 text-left`}>รายการ (Description)</th>
                <th className={`border ${theme.printBorder} px-1 py-1 text-left w-[108px]`}>ใบตรวจรับ QC</th>
                <th className={`border ${theme.printBorder} px-1 py-1 text-right w-[62px]`}>ปริมาณงาน</th>
                <th className={`border ${theme.printBorder} px-1 py-1 text-center w-[40px]`}>หน่วย</th>
                <th className={`border ${theme.printBorder} px-1 py-1 text-right w-[68px]`}>ราคา/หน่วย</th>
                <th className={`border ${theme.printBorder} px-1.5 py-1 text-right w-[96px]`}>จำนวนเงิน (บาท)</th>
              </tr>
            </thead>
            <tbody>
              <tr className={theme.printSubHeaderBg}>
                <td className={`border ${theme.printBorder} px-1 py-0.5 text-center font-mono font-bold`}>1.1</td>
                <td colSpan={6} className={`border ${theme.printBorder} px-1.5 py-0.5 font-bold`}>
                  เบิกค่างานงวดปัจจุบัน (ตามผลงาน)
                </td>
              </tr>
              {workLines.length > 0 ? (
                workLines.map((line, idx) => (
                  <tr key={line.id || idx}>
                    <td className={`border ${theme.printBorder} px-1 py-0.5 text-center font-mono whitespace-nowrap`}>1.1.{idx + 1}</td>
                    <td className={`border ${theme.printBorder} px-1.5 py-0.5 break-words`}>
                      {line.itemCode ? `[${line.itemCode}] ` : ''}{line.description}
                    </td>
                    <td className={`border ${theme.printBorder} px-1 py-0.5 font-mono text-[8.5px] whitespace-nowrap`}>
                      {line.inspectionNo || '-'}
                    </td>
                    <td className={`border ${theme.printBorder} px-1 py-0.5 text-right font-mono tabular-nums whitespace-nowrap`}>
                      {fmtNum(line.acceptedQty)}
                    </td>
                    <td className={`border ${theme.printBorder} px-1 py-0.5 text-center`}>{line.unit || '-'}</td>
                    <td className={`border ${theme.printBorder} px-1 py-0.5 text-right font-mono tabular-nums whitespace-nowrap`}>
                      {fmtNum(line.unitPrice)}
                    </td>
                    <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap`}>
                      {fmtNum(line.lineTotal)}
                    </td>
                  </tr>
                ))
              ) : effectiveWorkTotal > 0 ? (
                <tr>
                  <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center font-mono`}>1.1.1</td>
                  <td className={`border ${theme.printBorder} px-1.5 py-0.5`}>ค่างานตามสัญญา ({periodDisplay})</td>
                  <td className={`border ${theme.printBorder} px-1.5 py-0.5 font-mono text-[9px]`}>-</td>
                  <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono`}>1.00</td>
                  <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center`}>งวด</td>
                  <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono`}>{fmtNum(effectiveWorkTotal)}</td>
                  <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono font-semibold`}>{fmtNum(effectiveWorkTotal)}</td>
                </tr>
              ) : (
                <tr>
                  <td className={`border ${theme.printBorder} px-1.5 py-1 text-center font-mono text-slate-400`}>1.1.1</td>
                  <td colSpan={6} className={`border ${theme.printBorder} px-1.5 py-1 text-center text-slate-500`}>
                    {ipcNo
                      ? '- งวดขอเบิกคืนเงินประกันสะสมอย่างเดียว (ไม่มีค่างานใหม่ในงวดนี้) -'
                      : '- รายการผลงานงวดปัจจุบัน (ตรวจรับผ่าน QC) -'}
                  </td>
                </tr>
              )}
              <tr className="bg-slate-50 font-semibold">
                <td colSpan={6} className={`border ${theme.printBorder} px-2 py-0.5 text-right`}>
                  รวมรายการค่างานงวดปัจจุบัน (ตามผลงาน)
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums`}>
                  {fmtNum(effectiveWorkTotal)}
                </td>
              </tr>

              <tr className={theme.printSubHeaderBg}>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center font-mono font-bold`}>1.2</td>
                <td colSpan={6} className={`border ${theme.printBorder} px-1.5 py-0.5 font-bold`}>
                  เบิกคืนประกันผลงานสะสม (หัก ณ ที่จ่าย 3% · ไม่หักประกันซ้ำ)
                </td>
              </tr>
              {retentionClaims.length === 0 ? (
                <tr>
                  <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center font-mono text-slate-400`}>1.2.1</td>
                  <td colSpan={5} className={`border ${theme.printBorder} px-1.5 py-0.5 text-slate-500`}>
                    - ไม่มีการขอเบิกคืนเงินประกันผลงานในงวดนี้ -
                  </td>
                  <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums`}>
                    0.00
                  </td>
                </tr>
              ) : (
                retentionClaims.map((rc, idx) => (
                  <tr key={rc.retentionEntryId || idx}>
                    <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center font-mono`}>1.2.{idx + 1}</td>
                    <td colSpan={2} className={`border ${theme.printBorder} px-1.5 py-0.5`}>
                      <span className="font-mono font-semibold">{rc.retentionNo}</span> (จากงวด {rc.sourceIpcNo}) · {rc.payeeName}
                    </td>
                    <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono`}>1</td>
                    <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center`}>รายการ</td>
                    <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums`}>
                      {fmtNum(rc.claimAmount)}
                    </td>
                    <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums font-semibold`}>
                      {fmtNum(rc.claimAmount)}
                    </td>
                  </tr>
                ))
              )}
              <tr className="bg-slate-50 font-semibold">
                <td colSpan={6} className={`border ${theme.printBorder} px-2 py-0.5 text-right`}>
                  รวมรายการเบิกคืนประกันผลงาน
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums`}>
                  {fmtNum(effectiveRetClaim)}
                </td>
              </tr>
              <tr className={`${theme.printTotalBg} font-bold`}>
                <td colSpan={6} className={`border ${theme.printBorder} px-2 py-1 text-right`}>
                  (A) รวมมูลค่างานก่อนรายการหัก (1.1 + 1.2)
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-1 text-right font-mono tabular-nums`}>
                  {fmtNum(grossBeforeDeductions)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Section 2: Deductions */}
        <div>
          <div className="flex items-center justify-between text-[10px] font-bold text-slate-900 mb-0.5">
            <span>2. รายการหัก (ไม่นำบิล DED ลดฐานภาษี 50 ทวิ)</span>
            <span className="font-mono font-normal text-[9.5px] text-slate-700">
              {printBox(totalAllDeduct > 0)} มีรายการหัก &nbsp;{' '}
              {printBox(totalAllDeduct === 0)} ไม่มีรายการหัก
            </span>
          </div>
          <table className={`w-full table-fixed border-collapse border ${theme.printBorder} text-[9.5px]`}>
            <thead>
              <tr className={theme.printHeaderBg}>
                <th className={`border ${theme.printBorder} px-1 py-0.5 text-center w-[38px]`}>ลำดับ</th>
                <th className={`border ${theme.printBorder} px-1.5 py-0.5 text-left`}>รายการหักตามสัญญา / ใบหักวัสดุผู้รับเหมา (DED)</th>
                <th className={`border ${theme.printBorder} px-1.5 py-0.5 text-left w-[132px]`}>เลขที่เอกสาร / งวด</th>
                <th className={`border ${theme.printBorder} px-1 py-0.5 text-center w-[74px]`}>วันที่ตัดหัก</th>
                <th className={`border ${theme.printBorder} px-1.5 py-0.5 text-right w-[96px]`}>จำนวนเงิน (บาท)</th>
              </tr>
            </thead>
            <tbody>
              <tr className={theme.printSubHeaderBg}>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center font-mono font-bold`}>2.1</td>
                <td colSpan={4} className={`border ${theme.printBorder} px-1.5 py-0.5 font-bold`}>
                  รายการหักตามสัญญาและข้อตกลง
                </td>
              </tr>
              <tr>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center font-mono`}>2.1.1</td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5`}>หักคืนเงินเบิกสำรอง / ประกันเพิ่มเติมตามสัญญา</td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 font-mono text-[9px]`}>{contractRef || '-'}</td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center`}>-</td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums`}>
                  {fmtNum(deductContractReserve)}
                </td>
              </tr>
              <tr>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center font-mono`}>2.1.2</td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5`}>หักคืนเงินเบิกล่วงหน้า (Advance)</td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 font-mono text-[9px]`}>
                  {advancePct ? `${advancePct}%` : '-'}
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center`}>-</td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums`}>
                  {fmtNum(deductAdvance)}
                </td>
              </tr>
              <tr>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center font-mono`}>2.1.3</td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5`}>หักอื่นๆ (ค่าไฟ / ค่าเช่าแบบ / ค่าปรับ / ความเสียหาย)</td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 font-mono text-[9px]`}>-</td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center`}>-</td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums`}>
                  {fmtNum(deductOther)}
                </td>
              </tr>
              <tr className="bg-slate-50 font-semibold">
                <td colSpan={4} className={`border ${theme.printBorder} px-2 py-0.5 text-right`}>
                  รวมรายการหักตามสัญญา (2.1)
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums`}>
                  {fmtNum(totalDeductContract)}
                </td>
              </tr>

              <tr className={theme.printSubHeaderBg}>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center font-mono font-bold`}>2.2</td>
                <td colSpan={4} className={`border ${theme.printBorder} px-1.5 py-0.5 font-bold`}>
                  การหักค่าวัสดุอุปกรณ์ / น้ำมันเชื้อเพลิง / ค่าใช้จ่ายผู้รับเหมา (DED · {pulledDeductions.length} ใบ)
                </td>
              </tr>
              {pulledDeductions.length === 0 ? (
                <tr>
                  <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center font-mono text-slate-400`}>2.2.1</td>
                  <td colSpan={3} className={`border ${theme.printBorder} px-1.5 py-0.5 text-slate-500`}>
                    - ไม่มีบิล DED หักในงวดนี้ -
                  </td>
                  <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums`}>0.00</td>
                </tr>
              ) : (
                pulledDeductions.map((d, idx) => (
                  <tr key={d.deductDocId || idx}>
                    <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center font-mono`}>2.2.{idx + 1}</td>
                    <td className={`border ${theme.printBorder} px-1.5 py-0.5`}>
                      <span className="font-medium text-slate-900">
                        {d.itemSummary || `ใบหักผู้รับเหมา (${d.deductPeriod || '-'})`}
                      </span>
                      {d.notes ? <span className="text-slate-600"> · {d.notes}</span> : null}
                    </td>
                    <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-[9px]`}>
                      <div className="font-mono font-semibold text-slate-900">{d.docNo}</div>
                      {(d.deductPeriod || d.refSummary) && (
                        <div className="text-[8.5px] text-slate-600">
                          {[d.deductPeriod, d.refSummary].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-center font-mono`}>
                      {d.deductDate ? formatThaiDateDisplay(d.deductDate, d.deductDate) : '-'}
                    </td>
                    <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums font-semibold text-rose-800`}>
                      -{fmtNum(d.amountInclVat)}
                    </td>
                  </tr>
                ))
              )}
              <tr className="bg-slate-50 font-semibold">
                <td colSpan={4} className={`border ${theme.printBorder} px-2 py-0.5 text-right`}>
                  (B) รวมรายการหักค่าใช้จ่ายและวัสดุอุปกรณ์ (2.2)
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums text-rose-800`}>
                  -{fmtNum(effectiveDeductMaterial)}
                </td>
              </tr>
              <tr className={`${theme.printTotalBg} font-bold`}>
                <td colSpan={4} className={`border ${theme.printBorder} px-2 py-1 text-right`}>
                  (C) รวมมูลค่ารายการหักทั้งหมด (2.1 + 2.2)
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-1 text-right font-mono tabular-nums text-rose-800`}>
                  -{fmtNum(totalAllDeduct)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Section 3: Tax & Net Summary */}
        <div>
          <div className="text-[10px] font-bold text-slate-900 mb-0.5">
            3. สรุปยอดเงินจ่ายสุทธิ (ตามมาตรฐานกรมสรรพากร · ไม่นำ DED ลดฐานภาษี 50 ทวิ)
          </div>
          <table className={`w-full table-fixed border-collapse border ${theme.printBorder} text-[9.5px]`}>
            <thead>
              <tr className={theme.printHeaderBg}>
                <th className={`border ${theme.printBorder} px-1.5 py-0.5 text-left w-[215px]`}>รายการคำนวณ</th>
                <th className={`border ${theme.printBorder} px-1.5 py-0.5 text-left`}>สูตร / รายละเอียดเกณฑ์สรรพากร</th>
                <th className={`border ${theme.printBorder} px-1.5 py-0.5 text-right w-[120px]`}>จำนวนเงิน (บาท)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 font-medium`}>
                  (A) มูลค่างานงวดปัจจุบัน + คืนประกัน
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-slate-600`}>
                  1.1 ค่างาน ({fmtNum(effectiveWorkTotal)}) + 1.2 คืนประกัน ({fmtNum(effectiveRetClaim)})
                  {vatMode === 'INCL_VAT'
                    ? ` · ถอดก่อน VAT: ${fmtNum(effectiveWorkExclVat)} + VAT: ${fmtNum(effectiveWorkVat)}`
                    : ''}
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums font-semibold`}>
                  {fmtNum(grossBeforeDeductions)}
                </td>
              </tr>
              <tr>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 font-medium`}>
                  หัก เงินประกันผลงาน ({retentionPercent}%)
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-slate-600`}>
                  {!isTransport
                    ? `คิดเฉพาะส่วน 1.1 มูลค่าก่อน VAT (${fmtNum(effectiveWorkExclVat)} × ${retentionPercent}%)`
                    : 'งานจ้างขนส่ง — ไม่หักเงินประกันผลงาน'}
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums text-rose-800`}>
                  -{fmtNum(effectiveRetentionWithheld)}
                </td>
              </tr>
              <tr>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 font-medium`}>
                  ฐานภาษีหัก ณ ที่จ่าย (50 ทวิ)
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-slate-600`}>
                  (1.1 ก่อน VAT {fmtNum(effectiveWorkExclVat)} - ประกัน {fmtNum(effectiveRetentionWithheld)}) + 1.2 คืนประกัน ({fmtNum(effectiveRetClaim)})
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums`}>
                  {fmtNum(taxBaseTotal)}
                </td>
              </tr>
              <tr>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 font-medium`}>
                  หัก ภาษีเงินได้ ณ ที่จ่าย (WHT {effectiveWhtPct}%)
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-slate-600`}>
                  {!isTransport
                    ? 'งานจ้างเหมา (3% ของฐานภาษี 50 ทวิ)'
                    : `งานขนส่ง (1% ของค่างาน ${fmtNum(taxBaseWork)}${effectiveRetClaim > 0 ? ` + 3% คืนประกัน ${fmtNum(effectiveRetClaim)}` : ''})`}
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums text-rose-800`}>
                  -{fmtNum(effectiveWhtAmount)}
                </td>
              </tr>
              <tr>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 font-medium`}>
                  (C) หัก รายการหักตามสัญญา (2.1) &amp; DED (2.2)
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-slate-600`}>
                  หักหลังคำนวณภาษี 50 ทวิ (สัญญา -{fmtNum(totalDeductContract)} + DED -{fmtNum(effectiveDeductMaterial)})
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-0.5 text-right font-mono tabular-nums text-rose-800`}>
                  -{fmtNum(totalAllDeduct)}
                </td>
              </tr>
              <tr className={`${theme.printTotalBg} font-bold text-[10.5px]`}>
                <td className={`border ${theme.printBorder} px-2 py-1`}>
                  ยอดเงินคงเหลือจ่ายสุทธิ (Net Payable)
                </td>
                <td className={`border ${theme.printBorder} px-2 py-1 text-right`}>
                  ({effectiveNetPayable > 0 ? numberToThaiBaht(effectiveNetPayable) : 'ศูนย์บาทถ้วน'})
                </td>
                <td className={`border ${theme.printBorder} px-1.5 py-1 text-right font-mono tabular-nums text-[10.5px] whitespace-nowrap`}>
                  {fmtNum(effectiveNetPayable)} บาท
                </td>
              </tr>
            </tbody>
          </table>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[9px] text-slate-600 mt-1">
            <div>
              {notes ? (
                <span>
                  <strong>หมายเหตุ:</strong> {notes}
                </span>
              ) : (
                <span>* ตรวจสอบรายการหักและภาษี ณ ที่จ่ายให้ครบก่อนอนุมัติส่งต่อ Finance</span>
              )}
            </div>
            <div className="font-mono">
              {isDraft
                ? 'สถานะ: ฉบับร่าง (ยังไม่ยืนยันเข้าคิวจ่าย)'
                : verifiedPrintAt
                ? `ยืนยัน & เข้าคิวจ่าย: ${formatThaiDateDisplay(verifiedPrintAt.slice(0, 10), verifiedPrintAt)} (${verifiedPrintBy || '-'})`
                : 'อนุมัติแล้ว'}
            </div>
          </div>
        </div>

        {/* Optional Packet Index Box */}
        {packetSummary && (
          <div className={`border ${theme.printBorder} rounded-sm p-2 bg-slate-50/70 text-[9px]`}>
            <div className="font-bold text-slate-900 mb-0.5 flex items-center justify-between">
              <span>สารบัญชุดเอกสารแนบในแฟ้มนี้ (IPC Document Packet Index)</span>
              <span className="font-mono">รวมทั้งชุด {packetSummary.totalPages} หน้า A4</span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-slate-700">
              <div>
                <strong>หน้า 1 (ใบปะหน้าหลัก):</strong> {ipcNo || '-'} ({periodDisplay})
              </div>
              <div>
                <strong>แนบชุดที่ 1 (ใบตรวจรับ QC):</strong> {packetSummary.qcLabel}
              </div>
              <div>
                <strong>แนบชุดที่ 2 (ใบสำคัญ DED):</strong> {packetSummary.dedLabel}
              </div>
              <div>
                <strong>แนบชุดที่ 3 (ภาพสแกนประกอบ):</strong> {packetSummary.scanLabel}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Section 4: Approval & Signatures (5 Boxes) */}
      <div className="pt-2 mt-2">
        <div className="flex items-center justify-between text-[10px] font-bold text-slate-900 mb-1">
          <span>4. การอนุมัติ การรับเงิน</span>
          <span className="font-mono font-normal text-[8.5px] text-slate-500">
            ชุดเอกสาร {ipcNo || '-'} · ใบปะหน้าหลัก · หน้า 1 / {totalPages}
          </span>
        </div>
        <UnifiedSignatureGrid
          columns={5}
          compact
          borderColorClass={theme.printBorder}
          slots={[
            {
              roleLabel: '1. ผู้จัดทำ',
              subtitle: 'จัดซื้อ / ควบคุมงบ',
              headerBgClass: theme.printHeaderBg,
              dateFallback: '____/____/______',
            },
            {
              roleLabel: '2. ผู้รับเหมาช่วง / ผู้รับเงิน',
              signerName: effectivePayeeName || undefined,
              headerBgClass: theme.printHeaderBg,
              dateFallback: '____/____/______',
            },
            {
              roleLabel: '3. ผู้ตรวจสอบ (หน้างาน)',
              subtitle: 'วิศวกรสนาม / QC',
              headerBgClass: theme.printHeaderBg,
              dateFallback: '____/____/______',
            },
            {
              roleLabel: '4. ผู้ตรวจสอบ (จัดซื้อ / บัญชี)',
              subtitle: 'ตรวจบิล DED · WHT 50 ทวิ',
              headerBgClass: theme.printHeaderBg,
              dateFallback: '____/____/______',
            },
            {
              roleLabel: '5. ผู้อนุมัติ',
              subtitle: 'PM / กรรมการผู้มีอำนาจ',
              headerBgClass: theme.printHeaderBg,
              dateFallback: '____/____/______',
            },
          ]}
        />
      </div>
    </div>
  );
}
