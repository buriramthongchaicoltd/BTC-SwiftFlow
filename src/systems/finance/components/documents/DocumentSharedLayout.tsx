import React from 'react';
import { CompanyInfo, DEFAULT_COMPANY_INFO, formatDocDate } from './types';
import { getCompanyDocumentTheme } from '../../utils/thaiBahtText';

export interface UnifiedDocumentHeaderProps {
  company?: CompanyInfo;
  titleTh: string;
  titleEn?: string;
  tagText?: string;
  tagClass?: string;
  subDepartment?: string;
  projectLine?: React.ReactNode;
  docNoLabel?: string;
  docNo?: string;
  docDateLabel?: string;
  docDate?: string;
  statusText?: string;
  rightExtra?: React.ReactNode;
  rightPaddingClass?: string;
  borderAccentClass?: string;
  bottomBorderClass?: string;
  compact?: boolean;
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
  tagClass = 'border-slate-800 bg-slate-100 text-slate-900',
  subDepartment,
  projectLine,
  docNoLabel = 'เลขที่',
  docNo,
  docDateLabel = 'วันที่',
  docDate,
  statusText,
  rightExtra,
  rightPaddingClass = '',
  borderAccentClass,
  bottomBorderClass = 'border-b-slate-900',
  compact = false,
}: UnifiedDocumentHeaderProps) {
  const companyTheme = getCompanyDocumentTheme(company.logoText || company.name);
  const topAccent = borderAccentClass || companyTheme.borderAccentClass;
  const branchText = company.branch || (company.branchCode ? `สาขา ${company.branchCode}` : 'สำนักงานใหญ่');

  return (
    <div
      className={`border-t-4 ${topAccent} border-b-2 ${bottomBorderClass} ${
        compact ? 'pt-2.5 pb-2.5' : 'pt-3 pb-3'
      } flex justify-between items-start gap-4 bg-white`}
    >
      {/* Left: Company Identity */}
      <div className="flex items-start gap-3 min-w-0 flex-1">
        {company.logo ? (
          <img
            src={company.logo}
            alt={company.name}
            referrerPolicy="no-referrer"
            className={`${
              compact ? 'w-12 h-12' : 'w-14 h-14'
            } object-contain bg-white border border-slate-200 rounded-md p-0.5 shrink-0`}
            onError={(e) => {
              (e.target as HTMLElement).style.display = 'none';
            }}
          />
        ) : (
          <div
            className={`${compact ? 'w-12 h-12 text-xs' : 'w-14 h-14 text-sm'} ${
              companyTheme.topBarBgClass
            } text-white rounded-md flex items-center justify-center font-black shrink-0`}
          >
            {company.logoText || 'CO'}
          </div>
        )}

        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            {company.logoText && (
              <span
                className={`px-1.5 py-0.5 rounded-xs font-mono font-bold text-[9.5px] leading-none ${companyTheme.badgeClass}`}
              >
                {company.logoText}
              </span>
            )}
            <h1 className={`${compact ? 'text-[13px]' : 'text-sm'} font-extrabold text-slate-950 leading-tight`}>
              {company.name}
            </h1>
            {branchText && (
              <span className="text-[9.5px] font-medium text-slate-600">({branchText})</span>
            )}
          </div>

          {company.nameEn && (
            <p className="text-[9.5px] font-semibold text-slate-600 leading-tight">{company.nameEn}</p>
          )}

          {subDepartment && (
            <p className="text-[9.5px] font-semibold text-slate-700 leading-tight">{subDepartment}</p>
          )}

          <p className="text-[9.5px] text-slate-700 leading-snug">
            {company.address || '-'}
          </p>

          <p className="text-[9.5px] text-slate-700 leading-snug">
            เลขประจำตัวผู้เสียภาษี:{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-950">
              {company.taxId || '-'}
            </span>
            {company.phone ? ` · โทร. ${company.phone}` : ''}
            {company.email ? ` · E-Mail: ${company.email}` : ''}
          </p>

          {projectLine && (
            <div className="text-[10px] font-semibold text-slate-800 pt-0.5">{projectLine}</div>
          )}
        </div>
      </div>

      {/* Right: Document Title & Reference */}
      <div className={`text-right shrink-0 border-l border-slate-300 pl-4 space-y-0.5 min-w-[195px] ${rightPaddingClass}`}>
        {tagText && (
          <div>
            <span
              className={`inline-block px-2 py-0.5 text-[8.5px] font-black border rounded-xs uppercase tracking-wider ${tagClass}`}
            >
              {tagText}
            </span>
          </div>
        )}
        <h2 className={`${compact ? 'text-base' : 'text-lg'} font-black text-slate-950 tracking-tight leading-tight pt-0.5`}>
          {titleTh}
        </h2>
        {titleEn && (
          <div className="text-[9.5px] font-mono font-bold text-slate-600 tracking-wide">{titleEn}</div>
        )}
        {docNo !== undefined && (
          <div className="text-[11px] font-mono tabular-nums font-bold text-slate-900 pt-0.5">
            {docNoLabel}: {docNo || '-'}
          </div>
        )}
        {docDate !== undefined && (
          <div className="text-[10px] text-slate-700">
            {docDateLabel}: <span className="font-semibold tabular-nums">{formatDocDate(docDate, '-')}</span>
          </div>
        )}
        {statusText !== undefined && (
          <div className="text-[9.5px] text-slate-600">
            สถานะ: <strong className="text-slate-900">{statusText || '-'}</strong>
          </div>
        )}
        {rightExtra}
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
    <div className={`border ${borderColorClass} bg-white overflow-hidden`}>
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
                compact ? 'min-h-[86px]' : 'min-h-[104px]'
              } ${slot.cellBgClass || 'bg-white'}`}
            >
              <div
                className={`${
                  slot.headerBgClass
                    ? `${slot.headerBgClass} px-1.5 py-1 text-[9.5px] font-bold border-b border-slate-900`
                    : `${compact ? 'px-2 pt-2' : 'px-2.5 pt-2.5'} text-[9.5px] font-bold text-slate-800`
                }`}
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
                <p className="font-bold text-slate-900 text-[9.5px] truncate">
                  ( {slot.signerName || '........................................'} )
                </p>
                {slot.subtitle && (
                  <p className="text-slate-600 text-[8.5px] truncate">{slot.subtitle}</p>
                )}
                {showDate && (
                  <p className="text-slate-500 text-[8.5px] tabular-nums">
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
