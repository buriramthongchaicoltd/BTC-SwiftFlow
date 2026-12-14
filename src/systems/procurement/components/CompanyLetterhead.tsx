import React, { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { CompanyProfile, Project } from '../types/procurement';

interface CompanyLetterheadProps {
  company: CompanyProfile;
  project?: Project;
  documentTitle?: string;
  rightContent?: React.ReactNode;
  borderClass?: string;
  compact?: boolean;
  showProjectLine?: boolean;
}

export const CompanyLetterhead: React.FC<CompanyLetterheadProps> = ({
  company,
  project,
  documentTitle,
  rightContent,
  borderClass = 'border-slate-900',
  compact = false,
  showProjectLine = true,
}) => {
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [company.logoDataUrl]);

  const showLogo = Boolean(company.logoDataUrl) && !logoFailed;

  return (
    <div className={`flex items-start justify-between gap-3 border-b-2 ${compact ? 'pb-2' : 'pb-3'} ${borderClass}`}>
      <div className="flex items-start gap-3 min-w-0">
        {showLogo && (
          <img
            src={company.logoDataUrl}
            alt={company.name}
            onError={() => setLogoFailed(true)}
            className={`${
              compact ? 'max-h-[11.5mm] max-w-[34mm]' : 'max-h-[14mm] max-w-[42mm]'
            } w-auto object-contain shrink-0`}
          />
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-1.5">
            <span className={`${compact ? 'text-[12.5px]' : 'text-[14px]'} font-bold text-slate-900 leading-tight`}>
              {company.name}
            </span>
            {(company.branchLabel || company.branchCode) && (
              <span className="text-[9.5px] font-medium text-slate-600">
                ({company.branchLabel || 'สาขา'}
                {company.branchCode ? ` · สาขา ${company.branchCode}` : ''})
              </span>
            )}
          </div>

          {company.address && (
            <div className="text-[9px] text-slate-700 mt-0.5 leading-snug">
              ที่อยู่: {company.address}
            </div>
          )}

          {(company.taxId || company.phone || company.email) && (
            <div className="text-[9px] text-slate-700 mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 leading-snug">
              {company.taxId && (
                <span>
                  เลขประจำตัวผู้เสียภาษี <strong className="font-mono text-slate-900">{company.taxId}</strong>
                </span>
              )}
              {company.phone && <span>โทร. {company.phone}</span>}
              {company.email && <span>E-Mail: {company.email}</span>}
            </div>
          )}

          {showProjectLine && project && (
            <div className="text-[9.5px] text-slate-600 mt-0.5">
              โครงการ: <span className="font-mono font-semibold text-slate-800">[{project.code}]</span> {project.name}
            </div>
          )}

          {documentTitle && (
            <div className={`${compact ? 'text-[11px]' : 'text-[12px]'} font-bold text-slate-900 mt-1`}>
              {documentTitle}
            </div>
          )}
        </div>
      </div>

      {rightContent && <div className="text-right shrink-0">{rightContent}</div>}
    </div>
  );
};

interface PrintCompanyOverrideSelectProps {
  companies: CompanyProfile[];
  projectCompany: CompanyProfile;
  overrideCompanyId: string;
  onChange: (companyId: string) => void;
}

export const PrintCompanyOverrideSelect: React.FC<PrintCompanyOverrideSelectProps> = ({
  companies,
  projectCompany,
  overrideCompanyId,
  onChange,
}) => {
  const activeCompanies = companies.filter((c) => c.isActive || c.id === projectCompany.id);
  if (activeCompanies.length <= 1) return null;

  return (
    <div className="inline-flex items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-[11px]">
      <Building2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
      <span className="text-slate-600 whitespace-nowrap">หัวบิล:</span>
      <select
        aria-label="เลือกบริษัทออกหัวบิลสำหรับพิมพ์"
        value={overrideCompanyId}
        onChange={(e) => onChange(e.target.value)}
        className="bg-transparent text-slate-900 font-medium focus:outline-none max-w-[230px]"
      >
        <option value="">
          ตามโครงการ ({projectCompany.code || projectCompany.name})
        </option>
        {activeCompanies.map((c) => (
          <option key={c.id} value={c.id}>
            {c.companyRole === 'MAIN' ? '[บริษัทแม่] ' : '[ในเครือ] '}
            {c.name}
            {c.branchLabel || c.branchCode
              ? ` (${c.branchLabel || 'สาขา'}${c.branchCode ? ` ${c.branchCode}` : ''})`
              : ''}
          </option>
        ))}
      </select>
    </div>
  );
};
