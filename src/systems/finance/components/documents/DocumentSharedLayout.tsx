import React from 'react';
import { CompanyInfo, DEFAULT_COMPANY_INFO, formatDocDate } from './types';

export interface UnifiedDocumentHeaderProps {
  company?: CompanyInfo;
  titleTh: string;
  titleEn?: string;
  tagText?: string;
  subDepartment?: string;
  projectLine?: React.ReactNode;
  docNoLabel?: string;
  docNo?: string;
  docDateLabel?: string;
  docDate?: string;
  statusText?: string;
  rightExtra?: React.ReactNode;
  rightPaddingClass?: string;
}

/**
 * หัวกระดาษมาตรฐานกลางสำหรับแบบฟอร์มเอกสารทั้ง 21 แบบฟอร์ม
 * รวมโลโก้, ป้ายบริษัท, ชื่อไทย/อังกฤษ, ที่อยู่, Tax ID, สาขา, โทรศัพท์ และกล่องชื่อ/เลขที่เอกสารฝั่งขวา
 */
export function UnifiedDocumentHeader({
  company = DEFAULT_COMPANY_INFO,
  titleTh,
  titleEn,
  tagText,
  subDepartment,
  projectLine,
  docNoLabel = 'เลขที่เอกสาร',
  docNo,
  docDateLabel = 'วันที่',
  docDate,
  statusText,
  rightExtra,
  rightPaddingClass = '',
}: UnifiedDocumentHeaderProps) {
  const branchText = company.branch || (company.branchCode ? `สาขา ${company.branchCode}` : 'สำนักงานใหญ่');

  return (
    <div
      className="doc-unified-header flex flex-col sm:flex-row justify-between items-start gap-4 bg-white border-b border-slate-400 pb-5"
    >
      {/* Left: Company Identity */}
      <div className="flex items-start gap-3 min-w-0 flex-1">
        {company.logo && (
          <div className="w-[24mm] h-[22.5mm] shrink-0">
            <img
              src={company.logo}
              alt={company.name}
              width={92}
              height={86}
              referrerPolicy="no-referrer"
              className="h-full w-full object-contain object-left-top"
              onError={(e) => {
                e.currentTarget.parentElement?.setAttribute('hidden', 'true');
              }}
            />
          </div>
        )}

        <div className="doc-header-company-info min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h1 className="doc-header-company-name text-base font-bold text-slate-950 leading-tight sm:whitespace-nowrap">
              {company.name}
            </h1>
            {branchText && (
              <span className="text-xs font-medium text-slate-600">({branchText})</span>
            )}
          </div>

          {company.nameEn && (
            <p className="text-xs font-semibold text-slate-600 leading-tight">{company.nameEn}</p>
          )}

          <p className="doc-header-company-meta text-xs text-slate-700 leading-snug">
            {company.address || '-'}
          </p>

          <p className="doc-header-company-meta text-xs text-slate-700 leading-snug">
            เลขประจำตัวผู้เสียภาษี:{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-950">
              {company.taxId || '-'}
            </span>
          </p>

          {(company.phone && company.phone !== '-') || company.email ? (
            <div className="doc-header-company-meta flex flex-wrap text-xs text-slate-700 leading-snug">
              {company.phone && company.phone !== '-' && <span>โทร. {company.phone}</span>}
              {company.phone && company.phone !== '-' && company.email && (
                <span className="mx-1 text-slate-300" aria-hidden="true">|</span>
              )}
              {company.email && <span>อีเมล {company.email}</span>}
            </div>
          ) : null}

          {subDepartment && (
            <p className="text-xs font-semibold text-slate-700 leading-tight">{subDepartment}</p>
          )}

          {projectLine && (
            <div className="text-[10px] font-semibold text-slate-800 pt-0.5">{projectLine}</div>
          )}
        </div>
      </div>

      {/* Right: Document Title & Reference */}
      <div className={`doc-header-doc-col w-full sm:w-[36%] sm:min-w-[54mm] sm:max-w-[74mm] sm:shrink-0 text-right ${rightPaddingClass}`}>
        <h2 className="doc-header-title text-xl font-bold text-[#1e3a8a] tracking-normal leading-none">
          {titleTh}
        </h2>
        {titleEn && (
          <div className="doc-header-title-en mt-1 text-[10px] font-semibold text-slate-600 tracking-wide">{titleEn}</div>
        )}
        {tagText && <div className="text-[10px] text-slate-600 mt-1">{tagText}</div>}
        <div className="doc-header-meta-divider h-px bg-slate-300 my-2" />
        <div className="doc-header-meta-grid grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11.5px] leading-snug text-right">
          {docNo !== undefined && (
            <>
              <span className="doc-header-meta-label text-slate-500 font-medium text-left">{docNoLabel}</span>
              <span className="doc-header-meta-value text-slate-900 font-semibold tabular-nums doc-number">{docNo || '-'}</span>
            </>
          )}
          {docDate !== undefined && (
            <>
              <span className="doc-header-meta-label text-slate-500 font-medium text-left">{docDateLabel}</span>
              <span className="doc-header-meta-value text-slate-900 font-semibold tabular-nums">{formatDocDate(docDate, '-')}</span>
            </>
          )}
          {statusText !== undefined && (
            <>
              <span className="doc-header-meta-label text-slate-500 font-medium text-left print:hidden">สถานะ</span>
              <span className="doc-header-meta-value text-slate-900 font-semibold print:hidden">{statusText || '-'}</span>
            </>
          )}
          {rightExtra && <div className="col-span-2 text-right pt-1">{rightExtra}</div>}
        </div>
      </div>
    </div>
  );
}

export interface SignatureSlot {
  roleLabel: string;
  signerName?: string;
  subtitle?: string;
  date?: string;
  dateLabel?: string;
  dateFallback?: string;
  signatureImage?: string;
  customStatusNode?: React.ReactNode;
  showDateLine?: boolean;
}

export interface UnifiedSignatureGridProps {
  slots: SignatureSlot[];
  columns?: 1 | 2 | 3 | 4 | 5;
}

/**
 * บล็อกลายเซ็นมาตรฐานท้ายเอกสาร (Unified Signature Grid)
 * รองรับทั้งลายเซ็นสดบนกระดาษ และลายเซ็นดิจิทัลจากการอนุมัติหน้างานจริง
 */
export function UnifiedSignatureGrid({
  slots,
  columns,
}: UnifiedSignatureGridProps) {
  const colCount = columns ?? (Math.min(5, Math.max(1, slots.length)) as 1 | 2 | 3 | 4 | 5);
  const defaultDateFallback = '____ / ____ / ______';

  return (
    <table className="doc-signature-grid w-full table-fixed border-collapse border border-[#cbd5e1]">
      <colgroup>
        {Array.from({ length: colCount }, (_, idx) => (
          <col key={idx} style={{ width: `${100 / colCount}%` }} />
        ))}
      </colgroup>
      <thead>
        <tr>
          {slots.map((slot, idx) => (
            <th
              key={`${slot.roleLabel}-${idx}`}
              scope="col"
              className="doc-signature-heading border border-[#cbd5e1] border-b-[1.5px] border-b-[#a3b8a8] bg-[#edf2ee] px-1.5 py-[9px] text-center align-middle text-[13px] font-bold leading-[1.45] text-[#0b3c5d] whitespace-normal break-normal"
            >
              {slot.roleLabel}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr>
          {slots.map((slot, idx) => {
            const showDate = slot.showDateLine !== false;
            const dateFallback = slot.dateFallback || defaultDateFallback;
            const normalizedDateFallback = /^[.\s/_-]+$/.test(dateFallback)
              ? defaultDateFallback
              : dateFallback;
            const dateText =
              slot.date && slot.date !== '-'
                ? formatDocDate(slot.date, normalizedDateFallback)
                : normalizedDateFallback;
            const signerName =
              slot.signerName && slot.signerName !== '-' ? slot.signerName : undefined;

            return (
              <td
                key={`${slot.roleLabel}-${idx}`}
                className="border border-[#cbd5e1] bg-white px-2 pt-10 pb-3.5 text-center align-top whitespace-normal"
              >
                {slot.customStatusNode && (
                  <div className="mb-1 flex min-h-3 items-center justify-end">
                    {slot.customStatusNode}
                  </div>
                )}
                <div className="mx-auto mb-2 w-[88%] border-b-[1.5px] border-dotted border-[#1e3a5f]">
                  {slot.signatureImage && (
                    <img
                      src={slot.signatureImage}
                      alt={slot.roleLabel}
                      width={120}
                      height={32}
                      referrerPolicy="no-referrer"
                      className="mx-auto block max-h-8 max-w-full object-contain"
                    />
                  )}
                </div>

                <div className="mx-auto flex w-[88%] items-baseline justify-between text-[12.5px] font-bold leading-[1.45] text-[#0b3c5d]">
                  <span>(</span>
                  {signerName ? (
                    <span className="mx-1.5 min-w-0 flex-1 break-words">{signerName}</span>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="mx-1.5 mb-[3px] min-w-0 flex-1 border-b-[1.5px] border-dotted border-[#0b3c5d]"
                    />
                  )}
                  <span>)</span>
                </div>

                <div className="mt-0.5 min-h-[17px] text-[12px] leading-[1.45] text-slate-500">
                  {slot.subtitle || '\u00a0'}
                </div>
                {showDate && (
                  <div className="whitespace-nowrap text-[12px] leading-[1.45] text-slate-500">
                    {slot.dateLabel || 'วันที่'} {dateText}
                  </div>
                )}
              </td>
            );
          })}
        </tr>
      </tbody>
    </table>
  );
}
