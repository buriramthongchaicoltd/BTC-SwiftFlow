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
  headerBgClass?: string;
  cellBgClass?: string;
  showDateLine?: boolean;
}

export interface UnifiedSignatureGridProps {
  slots: SignatureSlot[];
  columns?: 2 | 3 | 4 | 5;
  borderColorClass?: string;
  compact?: boolean;
}

const GRID_COL_CLASSES: Record<2 | 3 | 4 | 5, string> = {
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
  borderColorClass = 'border-slate-900',
  compact = false,
}: UnifiedSignatureGridProps) {
  const colCount = columns || ((slots.length <= 2 ? 2 : slots.length >= 5 ? 5 : slots.length) as 2 | 3 | 4 | 5);
  const gridColsClass = GRID_COL_CLASSES[colCount] || 'grid-cols-3';

  return (
    <div className={`doc-signature-grid border ${borderColorClass} bg-white overflow-hidden`}>
      <div className={`grid ${gridColsClass} divide-x divide-slate-900 text-center`}>
        {slots.map((slot, idx) => {
          const showDate = slot.showDateLine !== false;
          const dateText = slot.date
            ? formatDocDate(slot.date, slot.dateFallback || '......../......../........')
            : slot.dateFallback || '......../......../........';

          return (
            <div
              key={`${slot.roleLabel}-${idx}`}
              className={`flex flex-col justify-between ${
                compact ? 'min-h-[96px]' : 'min-h-[112px]'
              } ${slot.cellBgClass || 'bg-white'}`}
            >
              <div
                className={`${
                  slot.headerBgClass
                    ? `${slot.headerBgClass} px-1.5 py-1 text-sm font-bold border-b border-slate-900`
                    : `${compact ? 'px-2 pt-2' : 'px-2.5 pt-2.5'} text-sm font-bold text-slate-800`
                } doc-signature-heading`}
              >
                {slot.roleLabel}
              </div>

              <div className={`flex-1 flex items-center justify-center ${compact ? 'px-2 py-1' : 'px-2.5 py-1.5'}`}>
                {slot.signatureImage ? (
                  <img
                    src={slot.signatureImage}
                    alt={slot.roleLabel}
                    referrerPolicy="no-referrer"
                    className={`${compact ? 'max-h-8' : 'max-h-10'} max-w-full object-contain`}
                  />
                ) : slot.customStatusNode ? (
                  slot.customStatusNode
                ) : (
                  <div className="border-b border-dotted border-slate-500 w-4/5 mx-auto mt-6" />
                )}
              </div>

              <div className={`${compact ? 'px-1.5 pb-2' : 'px-2.5 pb-2.5'} space-y-0.5`}>
                <p className="font-bold text-slate-900 text-sm truncate">
                  ( {slot.signerName || '........................................'} )
                </p>
                {slot.subtitle && (
                  <p className="text-slate-600 text-xs truncate">{slot.subtitle}</p>
                )}
                {showDate && (
                  <p className="text-slate-500 text-xs tabular-nums">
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
