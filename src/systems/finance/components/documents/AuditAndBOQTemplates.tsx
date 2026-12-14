import React from 'react';
import { Award, ShieldCheck, AlertTriangle, Lock } from 'lucide-react';
import { CompanyInfo, DEFAULT_COMPANY_INFO, fmtNum, formatDocDate } from './types';
import { UnifiedDocumentHeader, UnifiedSignatureGrid } from './DocumentSharedLayout';
import { getCompanyDocumentTheme, numberToThaiBaht } from '../../utils/thaiBahtText';

export interface BOQBomItem {
  description: string;
  unit?: string;
  actualQty?: number;
  actualPrice?: number;
  actualAmount?: number;
  note?: string;
}

export interface BOQWorkItem {
  code?: string;
  description: string;
  unit?: string;
  contractQty?: number;
  contractPrice?: number;
  contractAmount?: number;
  actualQty?: number;
  actualPrice?: number;
  actualAmount?: number;
  variance?: number;
  variancePct?: string;
  note?: string;
  bomItems?: BOQBomItem[];
}

export interface BOQSection {
  code?: string;
  title: string;
  contractTotal?: number;
  actualTotal?: number;
  variance?: number;
  variancePct?: string;
  items?: BOQWorkItem[];
}

export interface DigitalAuditSigner {
  name: string;
  role?: string;
  status?: string;
  badge?: string;
  timestamp?: string;
  method?: string;
  ip?: string;
  userAgent?: string;
  hash?: string;
  signatureImage?: string;
  approvalMode?: string;
  paperApprovalRecordedBy?: string;
  paperSignedEvidenceUrl?: string;
  paperSignedEvidenceName?: string;
  extraText?: string;
}

// -------------------------------------------------------------------------
// 8. ใบแสดงปริมาณงาน ราคา และถอดรายการวัสดุ (BOQ & BOM)
// -------------------------------------------------------------------------
export function ProjectBOQTemplate({
  company = DEFAULT_COMPANY_INFO,
  boqNo = '',
  docDate = '',
  projectName = '',
  location = '',
  sections = [],
  contractDirectCost,
  actualDirectCost,
  factorFRate = 0,
  factorFAmount,
  vatAmount,
  grandTotal
}: {
  company?: CompanyInfo;
  boqNo?: string;
  docDate?: string;
  projectName?: string;
  location?: string;
  sections?: BOQSection[];
  contractDirectCost?: number;
  actualDirectCost?: number;
  factorFRate?: number;
  factorFAmount?: number;
  vatAmount?: number;
  grandTotal?: number;
}) {
  const computedContractDirect = contractDirectCost ?? sections.reduce((sum, s) => sum + (s.contractTotal || 0), 0);
  const computedActualDirect = actualDirectCost ?? sections.reduce((sum, s) => sum + (s.actualTotal || 0), 0);
  const directVariance = computedContractDirect - computedActualDirect;
  const computedFactorF = factorFAmount ?? (factorFRate > 0 ? computedActualDirect * (factorFRate - 1) : 0);
  const subTotalWithFactor = computedActualDirect + computedFactorF;
  const computedVat = vatAmount ?? (subTotalWithFactor > 0 ? subTotalWithFactor * 0.07 : 0);
  const computedGrandTotal = grandTotal ?? (subTotalWithFactor + computedVat);
  const bahtText = computedGrandTotal > 0 ? numberToThaiBaht(computedGrandTotal) : '........................................';

  return (
    <div className="space-y-3 text-slate-900 text-[9.5px] leading-tight bg-white p-6 border border-slate-300 print:border-none print:p-0">
      <UnifiedDocumentHeader
        compact
        company={company}
        tagText="เอกสารต้นฉบับ / Original BOQ"
        tagClass="border-slate-900 bg-slate-100 text-slate-900"
        titleTh="ใบแสดงปริมาณงาน ราคา และถอดรายการวัสดุ (BOQ & BOM)"
        titleEn="(CONTRACT BOQ, SITE ACTUAL, VARIANCE & BOM)"
        subDepartment="ฝ่ายวิศวกรรมประเมินราคาและควบคุมต้นทุนโครงการ"
        docNoLabel="เลขที่ BOQ"
        docNo={boqNo || '-'}
        docDateLabel="วันที่สำรวจ"
        docDate={docDate}
      />

      {/* Info Grid */}
      <div className="grid grid-cols-12 gap-2 mb-2">
        <div className="col-span-7 border border-slate-900 bg-white">
          <div className="bg-slate-100 text-slate-900 border-b border-slate-900 text-[10px] font-bold px-2 py-0.5">
            ส่วนที่ 1: ข้อมูลโครงการ (Project Details)
          </div>
          <div className="p-1.5 space-y-1">
            <p><strong className="w-28 inline-block">ชื่อโครงการ:</strong> {projectName || '-'}</p>
            <p><strong className="w-28 inline-block">สถานที่ก่อสร้าง:</strong> {location || '-'}</p>
            <p><strong className="w-28 inline-block">ผู้ว่าจ้าง:</strong> {company.name}</p>
          </div>
        </div>
        <div className="col-span-5 border border-slate-900 bg-white">
          <div className="bg-slate-100 text-slate-900 border-b border-slate-900 text-[10px] font-bold px-2 py-0.5">
            ส่วนที่ 2: อ้างอิงเอกสาร (Doc Reference)
          </div>
          <div className="p-1.5 space-y-1">
            <p><strong className="w-24 inline-block">เลขที่ BOQ:</strong> <span className="font-mono tabular-nums font-bold">{boqNo || '-'}</span></p>
            <p><strong className="w-24 inline-block">วันที่สำรวจ:</strong> <span className="tabular-nums">{formatDocDate(docDate, '-')}</span></p>
            <p><strong className="w-24 inline-block">สกุลเงิน:</strong> THB (บาทไทย)</p>
          </div>
        </div>
      </div>

      {/* BOQ Table */}
      <div className="border border-slate-900 mb-2 overflow-x-auto">
        <table className="w-full text-[9px] border-collapse">
          <thead>
            <tr className="bg-slate-100 font-bold border-b border-slate-900 text-slate-900 text-center">
              <th rowSpan={2} className="border-r border-slate-900 p-1 w-10">รหัส</th>
              <th rowSpan={2} className="border-r border-slate-900 p-1 text-left min-w-[170px]">รายการงานและถอดประกอบวัสดุ (BOM)</th>
              <th rowSpan={2} className="border-r border-slate-900 p-1 w-10">หน่วย</th>
              <th colSpan={3} className="border-r border-slate-900 p-0.5 bg-slate-200">ตามสัญญา (Contract BOQ)</th>
              <th colSpan={3} className="border-r border-slate-900 p-0.5 bg-indigo-100 text-indigo-950">หน้างานจริง (Site Actual)</th>
              <th colSpan={2} className="border-r border-slate-900 p-0.5 bg-amber-100 text-amber-950">ผลต่าง (Variance)</th>
              <th rowSpan={2} className="p-1 w-20 text-left">หมายเหตุ</th>
            </tr>
            <tr className="bg-slate-100 font-bold border-b border-slate-900 text-slate-900 text-center text-[8px]">
              <th className="border-r border-slate-900 p-0.5 w-10">ปริมาณ</th>
              <th className="border-r border-slate-900 p-0.5 w-12">ราคา</th>
              <th className="border-r border-slate-900 p-0.5 w-14">รวมเงิน</th>
              <th className="border-r border-slate-900 p-0.5 w-10 bg-indigo-50 text-indigo-950">ปริมาณ</th>
              <th className="border-r border-slate-900 p-0.5 w-12 bg-indigo-50 text-indigo-950">ราคา</th>
              <th className="border-r border-slate-900 p-0.5 w-14 bg-indigo-50 text-indigo-950">รวมเงิน</th>
              <th className="border-r border-slate-900 p-0.5 w-12 bg-amber-50 text-amber-950">เงินต่าง</th>
              <th className="border-r border-slate-900 p-0.5 w-8 bg-amber-50 text-amber-950">%</th>
            </tr>
          </thead>
          <tbody>
            {sections.length > 0 ? (
              sections.map((section, sIdx) => (
                <React.Fragment key={sIdx}>
                  <tr className="bg-slate-200/80 font-bold border-t border-b border-slate-900">
                    <td className="border-r border-slate-900 p-1 text-center font-mono tabular-nums">{section.code || `${sIdx + 1}.0`}</td>
                    <td colSpan={2} className="border-r border-slate-900 p-1 text-left font-black text-slate-950">{section.title}</td>
                    <td colSpan={2} className="border-r border-slate-900 p-1 text-right">รวมหมวดสัญญา:</td>
                    <td className="border-r border-slate-900 p-1 text-right font-mono tabular-nums font-black">{fmtNum(section.contractTotal || 0)}</td>
                    <td colSpan={2} className="border-r border-slate-900 p-1 text-right text-indigo-950">รวมหน้างาน:</td>
                    <td className="border-r border-slate-900 p-1 text-right font-mono tabular-nums font-black text-indigo-950">{fmtNum(section.actualTotal || 0)}</td>
                    <td className={`border-r border-slate-900 p-1 text-right font-mono tabular-nums font-black ${(section.variance || 0) >= 0 ? 'text-emerald-800' : 'text-rose-800'}`}>
                      {(section.variance || 0) > 0 ? `+${fmtNum(section.variance || 0)}` : fmtNum(section.variance || 0)}
                    </td>
                    <td className="border-r border-slate-900 p-1 text-center font-mono tabular-nums">{section.variancePct || '-'}</td>
                    <td className="p-1"></td>
                  </tr>
                  {(section.items || []).map((item, iIdx) => {
                    const variance = item.variance ?? ((item.contractAmount || 0) - (item.actualAmount || 0));
                    return (
                      <React.Fragment key={iIdx}>
                        <tr className="hover:bg-slate-50 border-b border-slate-200">
                          <td className="border-r border-slate-900 p-1 text-center font-mono tabular-nums font-medium">{item.code || `${sIdx + 1}.${iIdx + 1}`}</td>
                          <td className="border-r border-slate-900 p-1 text-left font-bold text-slate-900">{item.description}</td>
                          <td className="border-r border-slate-900 p-1 text-center">{item.unit || '-'}</td>
                          <td className="border-r border-slate-900 p-1 text-right font-mono tabular-nums">{fmtNum(item.contractQty || 0)}</td>
                          <td className="border-r border-slate-900 p-1 text-right font-mono tabular-nums">{fmtNum(item.contractPrice || 0)}</td>
                          <td className="border-r border-slate-900 p-1 text-right font-mono tabular-nums font-semibold">{fmtNum(item.contractAmount || 0)}</td>
                          <td className="border-r border-slate-900 p-1 text-right font-mono tabular-nums text-indigo-950 bg-indigo-50/40">{fmtNum(item.actualQty || 0)}</td>
                          <td className="border-r border-slate-900 p-1 text-right font-mono tabular-nums text-indigo-950 bg-indigo-50/40">{fmtNum(item.actualPrice || 0)}</td>
                          <td className="border-r border-slate-900 p-1 text-right font-mono tabular-nums font-bold text-indigo-950 bg-indigo-50/40">{fmtNum(item.actualAmount || 0)}</td>
                          <td className={`border-r border-slate-900 p-1 text-right font-mono tabular-nums font-bold ${variance >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                            {variance > 0 ? `+${fmtNum(variance)}` : fmtNum(variance)}
                          </td>
                          <td className="border-r border-slate-900 p-1 text-center font-mono tabular-nums text-[8px]">{item.variancePct || '-'}</td>
                          <td className="p-1 text-[8px] text-slate-600">{item.note || '-'}</td>
                        </tr>
                        {(item.bomItems || []).map((bom, bIdx) => (
                          <tr key={bIdx} className="bg-slate-50/70 text-[8px] italic text-slate-700 border-b border-slate-100">
                            <td className="border-r border-slate-900 p-0.5 text-center font-mono text-slate-400">└</td>
                            <td className="border-r border-slate-900 p-0.5 pl-4 text-left"><span className="text-slate-500 font-sans">BOM:</span> {bom.description}</td>
                            <td className="border-r border-slate-900 p-0.5 text-center">{bom.unit || '-'}</td>
                            <td colSpan={3} className="border-r border-slate-900 p-0.5 text-center text-slate-400 font-sans">ถอดปริมาณในไซต์</td>
                            <td className="border-r border-slate-900 p-0.5 text-right font-mono tabular-nums text-slate-600">{fmtNum(bom.actualQty || 0)}</td>
                            <td className="border-r border-slate-900 p-0.5 text-right font-mono tabular-nums text-slate-600">{fmtNum(bom.actualPrice || 0)}</td>
                            <td className="border-r border-slate-900 p-0.5 text-right font-mono tabular-nums text-slate-800">{fmtNum(bom.actualAmount || 0)}</td>
                            <td colSpan={2} className="border-r border-slate-900 p-0.5 text-center text-slate-400">-</td>
                            <td className="p-0.5 text-slate-500">{bom.note || '-'}</td>
                          </tr>
                        ))}
                      </React.Fragment>
                    );
                  })}
                </React.Fragment>
              ))
            ) : (
              [1, 2, 3, 4].map((rowNo) => (
                <tr key={rowNo} className="border-b border-slate-200">
                  <td className="border-r border-slate-900 p-1.5 text-center font-mono text-slate-400">{rowNo}</td>
                  <td className="border-r border-slate-900 p-1.5">&nbsp;</td>
                  <td className="border-r border-slate-900 p-1.5">&nbsp;</td>
                  <td className="border-r border-slate-900 p-1.5">&nbsp;</td>
                  <td className="border-r border-slate-900 p-1.5">&nbsp;</td>
                  <td className="border-r border-slate-900 p-1.5">&nbsp;</td>
                  <td className="border-r border-slate-900 p-1.5 bg-indigo-50/20">&nbsp;</td>
                  <td className="border-r border-slate-900 p-1.5 bg-indigo-50/20">&nbsp;</td>
                  <td className="border-r border-slate-900 p-1.5 bg-indigo-50/20">&nbsp;</td>
                  <td className="border-r border-slate-900 p-1.5 bg-amber-50/20">&nbsp;</td>
                  <td className="border-r border-slate-900 p-1.5 bg-amber-50/20">&nbsp;</td>
                  <td className="p-1.5">&nbsp;</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Variance & Grand Total Summary */}
      <div className="grid grid-cols-12 gap-2 mb-2">
        <div className="col-span-6 border border-slate-900 p-2 bg-white space-y-1">
          <div className="font-bold text-[10px] text-slate-950 border-b border-slate-200 pb-1">สรุปผลต่างต้นทุนตรง (Direct Cost Analysis):</div>
          <div className="flex justify-between"><span>1. ต้นทุนตรงตามสัญญา:</span><span className="font-mono tabular-nums font-bold">{fmtNum(computedContractDirect)} บาท</span></div>
          <div className="flex justify-between"><span>2. ต้นทุนตรงใช้จริงหน้างาน:</span><span className="font-mono tabular-nums font-bold text-indigo-950">{fmtNum(computedActualDirect)} บาท</span></div>
          <div className="flex justify-between border-t border-slate-200 pt-1 font-bold">
            <span>ผลต่างประหยัด / ส่วนเกิน:</span>
            <span className={`font-mono tabular-nums ${directVariance >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
              {directVariance > 0 ? `+${fmtNum(directVariance)}` : fmtNum(directVariance)} บาท
            </span>
          </div>
        </div>
        <div className="col-span-6 border border-slate-900 p-2 bg-amber-50/20 space-y-1">
          <div className="font-bold text-[10px] text-slate-950 border-b border-slate-200 pb-1">การคำนวณ Factor F และยอดรวมสุทธิ:</div>
          <div className="flex justify-between"><span>ต้นทุนตรงจริง:</span><span className="font-mono tabular-nums">{fmtNum(computedActualDirect)}</span></div>
          <div className="flex justify-between">
            <span>ค่าดำเนินการและกำไร {factorFRate > 0 ? `(Factor F ~ ${factorFRate})` : '(Factor F)'}:</span>
            <span className="font-mono tabular-nums">{computedFactorF > 0 ? `+${fmtNum(computedFactorF)}` : fmtNum(computedFactorF)}</span>
          </div>
          <div className="flex justify-between"><span>ภาษีมูลค่าเพิ่ม 7%:</span><span className="font-mono tabular-nums">{computedVat > 0 ? `+${fmtNum(computedVat)}` : fmtNum(computedVat)}</span></div>
          <div className="flex justify-between p-1.5 bg-slate-100 border border-slate-300 text-slate-900 font-black rounded-xs">
            <span>มูลค่างานรวมสุทธิทั้งสิ้น:</span>
            <span className="font-mono tabular-nums text-[#005aa9] text-xs">{fmtNum(computedGrandTotal)} บาท</span>
          </div>
          <p className="text-[8px] text-slate-600 text-right pt-0.5">({bahtText})</p>
        </div>
      </div>

      <UnifiedSignatureGrid
        columns={4}
        compact
        slots={[
          {
            roleLabel: 'ผู้สำรวจและถอดแบบ (QS)',
            date: docDate,
          },
          {
            roleLabel: 'วิศวกรผู้ควบคุมงาน',
            cellBgClass: 'bg-slate-50/50',
          },
          {
            roleLabel: 'ผู้ตรวจสอบงบประมาณ',
          },
          {
            roleLabel: 'ผู้อนุมัติ (MD)',
            cellBgClass: 'bg-slate-50/50',
          },
        ]}
      />
    </div>
  );
}

// -------------------------------------------------------------------------
// 9. ใบรับรองการลงนามอิเล็กทรอนิกส์ (Audit Trail)
// -------------------------------------------------------------------------
export function DigitalCertificateTemplate({
  company = DEFAULT_COMPANY_INFO,
  envelopeId = '',
  docTitle = '',
  pvNo = '',
  dbmNo = '',
  netTotal,
  createdTime = '',
  completedTime = '',
  sha256 = '',
  creatorName = '',
  statusLabel = '',
  integrityMatched = null,
  qrCodeUrl = '',
  signers = []
}: {
  company?: CompanyInfo;
  envelopeId?: string;
  docTitle?: string;
  pvNo?: string;
  dbmNo?: string;
  netTotal?: number;
  createdTime?: string;
  completedTime?: string;
  sha256?: string;
  creatorName?: string;
  statusLabel?: string;
  integrityMatched?: boolean | null;
  qrCodeUrl?: string;
  signers?: DigitalAuditSigner[];
}) {
  const companyTheme = getCompanyDocumentTheme(company.logoText || company.name);
  return (
    <div className="space-y-4 text-slate-900 text-[10.5px] leading-tight bg-white p-6 border border-slate-300 print:border-none print:p-4">
      {/* Header Box with Company Accent & Seal */}
      <div className={`border-t-4 ${companyTheme.borderAccentClass} pt-2.5 border-b border-blue-200 pb-3 flex items-start justify-between gap-4`}>
        <div className="flex items-center gap-3">
          {company.logo ? (
            <img
              src={company.logo}
              alt={company.name}
              referrerPolicy="no-referrer"
              className="w-12 h-12 object-contain bg-white border border-slate-200 rounded-lg p-0.5 shrink-0"
              onError={(e) => {
                (e.target as HTMLElement).style.display = 'none';
              }}
            />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-linear-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center font-black shadow-md shadow-blue-500/20 shrink-0">
              <Award className="w-6 h-6" />
            </div>
          )}
          <div>
            <div className="flex items-center gap-1.5 flex-wrap mb-1">
              {company.logoText && (
                <span className={`px-1.5 py-0.5 rounded-xs font-mono font-bold text-[9px] leading-none ${companyTheme.badgeClass}`}>
                  {company.logoText}
                </span>
              )}
              <span className="inline-block px-2 py-0.5 bg-blue-100 text-blue-900 font-black text-[9px] rounded-xs uppercase tracking-wider">
                E-SIGNATURE AUDIT TRAIL CERTIFICATE
              </span>
            </div>
            <h1 className="text-base font-black text-slate-900 tracking-tight">
              ใบรับรองการลงนามดิจิทัล &amp; ลำดับการอนุมัติการจ่ายเงิน
            </h1>
            <p className="text-[10px] text-slate-600">
              ออกให้ตามมาตรฐานธุรกรรมทางอิเล็กทรอนิกส์ · {company.name || '-'}
              {company.taxId ? <span className="font-mono tabular-nums"> (Tax ID: {company.taxId})</span> : null}
            </p>
          </div>
        </div>

        <div className="text-right max-w-xs shrink-0 space-y-1">
          <div className="font-mono tabular-nums font-black text-xs text-blue-900">
            {envelopeId || '-'}
          </div>
          {statusLabel && (
            <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-300 text-[8.5px] font-extrabold uppercase">
              {statusLabel}
            </span>
          )}
          {sha256 && (
            <div className="text-[9px] text-slate-500 break-all">
              SHA-256 Digest: <span className="font-mono font-semibold text-slate-700">{sha256}</span>
            </div>
          )}
          {integrityMatched === true && (
            <div className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded text-[9px] font-bold">
              <ShieldCheck className="w-3 h-3" />
              ยืนยันข้อมูลตรงตามต้นฉบับ SHA-256 ✓
            </div>
          )}
          {integrityMatched === false && (
            <div className="inline-flex items-center gap-1 px-2 py-0.5 bg-rose-100 text-rose-800 rounded text-[9px] font-bold">
              <AlertTriangle className="w-3 h-3" />
              คำเตือน: ข้อมูลมีการเปลี่ยนแปลงหลังรับรอง
            </div>
          )}
        </div>
      </div>

      {/* Document Info Quick Bar */}
      <div className="grid grid-cols-12 gap-3 bg-blue-50/50 p-3 rounded-xl border border-blue-100 text-[11px] items-center">
        <div className="col-span-4">
          <span className="text-slate-500 block text-[10px]">เลขที่ใบสำคัญจ่าย (PV No.):</span>
          <span className="font-bold text-slate-900 font-mono tabular-nums text-xs">{pvNo || '-'}</span>
        </div>
        <div className="col-span-4">
          <span className="text-slate-500 block text-[10px]">เลขที่เอกสารขอเบิก (DBM):</span>
          <span className="font-bold text-slate-900 font-mono tabular-nums text-xs">{dbmNo || '-'}</span>
        </div>
        <div className="col-span-4">
          <span className="text-slate-500 block text-[10px]">ยอดเงินชำระสุทธิ:</span>
          <span className="font-black text-emerald-800 font-mono tabular-nums text-xs">
            {netTotal !== undefined ? `${fmtNum(netTotal)} บาท` : '-'}
          </span>
        </div>
        {(docTitle || creatorName || createdTime || completedTime) && (
          <div className="col-span-12 border-t border-blue-100 pt-2 grid grid-cols-2 gap-2 text-[9.5px] text-slate-600">
            <div>
              <strong>เรื่อง/เอกสาร:</strong> {docTitle || '-'} · <strong>ผู้สร้าง:</strong> {creatorName || '-'}
            </div>
            <div className="text-right font-mono tabular-nums">
              สร้าง: {createdTime || '-'} · เสร็จสิ้น: {completedTime || '-'} (UTC+07:00)
            </div>
          </div>
        )}
      </div>

      {/* SHA-256 Digest & QR Verification */}
      <div className="border border-slate-300 bg-slate-50 p-2.5 rounded-xl font-mono text-[8.5px] flex items-center justify-between gap-3">
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex justify-between font-bold text-slate-900">
            <span className="font-sans">รหัสแฮชตรวจสอบความสมบูรณ์ของเอกสาร (Cryptographic Document Digest)</span>
            <span className="text-blue-700">SHA-256 Digest</span>
          </div>
          <div className="bg-white p-1.5 border border-slate-300 rounded break-all select-all font-bold text-slate-800">
            SHA-256: {sha256 || '-'}
          </div>
        </div>
        {qrCodeUrl && (
          <div className="shrink-0 bg-white border border-slate-300 rounded-lg p-1 text-center">
            <img src={qrCodeUrl} alt="Audit QR" className="w-14 h-14 object-contain" />
            <span className="text-[7.5px] text-slate-500 block">Verify QR</span>
          </div>
        )}
      </div>

      {/* Signers Audit Timeline */}
      <div className="space-y-2.5 pt-1">
        <h3 className="font-black text-xs text-slate-800 flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 text-blue-600" />
          <span>ลำดับการบันทึกและลงนามดิจิทัล (Signers Audit Trail)</span>
        </h3>

        {signers.length > 0 ? (
          <div className="relative pl-6 space-y-3 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-blue-200">
            {signers.map((signer, idx) => {
              const dotColors = [
                'bg-blue-600 ring-blue-100',
                'bg-purple-600 ring-purple-100',
                'bg-emerald-600 ring-emerald-100',
                'bg-[#009540] ring-emerald-200'
              ];
              const isPaper = signer.approvalMode === 'paper_signed';
              return (
                <div
                  key={idx}
                  className={`relative flex items-start justify-between p-2.5 rounded-xl border gap-2 ${
                    idx === signers.length - 1 && signers.length >= 4
                      ? 'bg-emerald-50/50 border-emerald-300'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div
                    className={`absolute -left-6 top-3 w-3 h-3 rounded-full border-2 border-white ring-2 ${
                      dotColors[idx % dotColors.length]
                    }`}
                  />
                  <div className="space-y-0.5 text-[11px] min-w-0 flex-1">
                    <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                      <span>
                        {idx + 1}. {signer.role || signer.name}
                      </span>
                      {(signer.badge || signer.status) && (
                        <span
                          className={`px-1.5 py-0.2 font-bold text-[9px] rounded ${
                            isPaper
                              ? 'bg-indigo-100 text-indigo-800'
                              : idx === signers.length - 1 && signers.length >= 4
                              ? 'bg-emerald-600 text-white'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {signer.badge || signer.status}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-600">
                      ผู้ดำเนินการ: <strong>{signer.name}</strong>
                      {signer.timestamp ? ` • วันที่: ${signer.timestamp}` : ''}
                    </div>
                    {(signer.extraText || signer.method || signer.hash) && (
                      <div className="text-[9px] text-slate-500 font-mono">
                        {signer.extraText ||
                          [signer.method, signer.ip ? `IP: ${signer.ip}` : '', signer.hash ? `Hash: ${signer.hash}` : '']
                            .filter(Boolean)
                            .join(' • ')}
                      </div>
                    )}
                    {isPaper && (
                      <div className="text-[9px] text-indigo-700 flex items-center gap-2 flex-wrap">
                        <span>
                          บันทึกหลักฐานเข้าระบบโดย: <strong>{signer.paperApprovalRecordedBy || '-'}</strong>
                        </span>
                        {signer.paperSignedEvidenceUrl && (
                          <a
                            href={signer.paperSignedEvidenceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#005aa9] underline font-semibold print:hidden"
                          >
                            ดูไฟล์ใบเซ็นสด ({signer.paperSignedEvidenceName || 'หลักฐาน'})
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                  {signer.signatureImage && (
                    <img
                      src={signer.signatureImage}
                      alt="Sig"
                      className="h-6 object-contain max-w-[80px] shrink-0"
                    />
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-4 text-center text-slate-400 border border-slate-200 rounded-xl bg-slate-50">
            ยังไม่มีบันทึกประวัติการลงนามอิเล็กทรอนิกส์ (โปรดเชื่อมโยงข้อมูลเอกสารจริงจากระบบ)
          </div>
        )}
      </div>

      {/* Verification Stamp Footer */}
      <div className="p-3 bg-slate-100 rounded-xl flex items-center justify-between text-[10px] text-slate-600">
        <div className="flex items-center gap-2">
          <Award className="w-4 h-4 text-blue-600 shrink-0" />
          <span>
            บันทึกหลักฐานอิเล็กทรอนิกส์ตาม พ.ร.บ. ธุรกรรมทางอิเล็กทรอนิกส์ พ.ศ. 2544 ({company.name || '-'})
          </span>
        </div>
        <div className="font-mono shrink-0">
          Status:{' '}
          <strong className={integrityMatched === false ? 'text-rose-600' : 'text-[#009540]'}>
            {integrityMatched === false ? 'HASH MISMATCH' : 'VERIFIED & IMMUTABLE'}
          </strong>
        </div>
      </div>
    </div>
  );
}
