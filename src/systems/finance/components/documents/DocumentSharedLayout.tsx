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
              <span className="doc-header-meta-label text-slate-500 font-medium text-left">สถานะ</span>
              <span className="doc-header-meta-value text-slate-900 font-semibold">{statusText || '-'}</span>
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

const GRID_COL_CLASSES: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
};

/**
 * บล็อกลายเซ็นมาตรฐานท้ายเอกสาร (Unified Signature Grid)
 * รองรับทั้งลายเซ็นสดบนกระดาษ และลายเซ็นดิจิทัลจากการอนุมัติหน้างานจริง
 */
export function UnifiedSignatureGrid({
  slots,
  columns,
}: UnifiedSignatureGridProps) {
  const colCount = columns ?? (Math.min(5, Math.max(1, slots.length)) as 1 | 2 | 3 | 4 | 5);
  const gridColsClass = GRID_COL_CLASSES[colCount];

  return (
    <div className="doc-signature-grid w-full border border-slate-400 bg-white overflow-hidden">
      <div className={`grid ${gridColsClass} divide-x divide-slate-300 text-center`}>
        {slots.map((slot, idx) => {
          const showDate = slot.showDateLine !== false;
          const dateText =
            slot.date && slot.date !== '-'
              ? formatDocDate(slot.date, slot.dateFallback || '......../......../........')
              : slot.dateFallback || '......../......../........';
          const signerName =
            slot.signerName && slot.signerName !== '-'
              ? slot.signerName
              : '........................................';

          return (
            <div
              key={`${slot.roleLabel}-${idx}`}
              className="flex min-w-0 flex-col justify-between min-h-[108px] bg-white"
            >
              <div
                className="doc-signature-heading flex min-h-8 items-center justify-center border-b border-slate-300 bg-slate-50 px-1.5 py-1 text-center text-[11px] font-semibold leading-snug text-slate-800"
              >
                {slot.roleLabel}
              </div>

              <div className="flex min-h-[34px] flex-1 flex-col items-center justify-center gap-1 px-2 py-1.5">
                {slot.signatureImage && (
                  <img
                    src={slot.signatureImage}
                    alt={slot.roleLabel}
                    width={120}
                    height={32}
                    referrerPolicy="no-referrer"
                    className="max-h-8 max-w-full object-contain"
                  />
                )}
                {slot.customStatusNode}
                {!slot.signatureImage && !slot.customStatusNode && (
                  <div className="border-b border-dotted border-slate-500 w-4/5 mx-auto mt-6" />
                )}
              </div>

              <div className="space-y-0.5 px-2 pb-2">
                <p className="break-words text-[10px] font-semibold leading-tight text-slate-900">
                  ( {signerName} )
                </p>
                {slot.subtitle && (
                  <p className="break-words text-[9.5px] leading-tight text-slate-600">{slot.subtitle}</p>
                )}
                {showDate && (
                  <p className="whitespace-nowrap text-[9.5px] tabular-nums text-slate-500">
                    {slot.dateLabel || 'วันที่'} {dateText}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
