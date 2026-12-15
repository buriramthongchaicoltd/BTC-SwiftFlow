import React from 'react';
import { Building2 } from 'lucide-react';
import { CompanyProfile, Project } from '../types/procurement';
import { UnifiedDocumentHeader } from '../../finance/components/documents/DocumentSharedLayout';
import { toDocumentCompanyInfo } from '../../finance/components/documents/types';

interface CompanyLetterheadProps {
  company: CompanyProfile;
  project?: Project;
  documentTitle?: string;
  rightContent?: React.ReactNode;
  showProjectLine?: boolean;
}

export const CompanyLetterhead: React.FC<CompanyLetterheadProps> = ({
  company,
  project,
  documentTitle,
  rightContent,
  showProjectLine = true,
}) => {
  const documentCompany = toDocumentCompanyInfo(company);
  const branch = company.branchLabel
    ? `${company.branchLabel}${company.branchCode ? ` · สาขา ${company.branchCode}` : ''}`
    : documentCompany.branch;

  return (
    <UnifiedDocumentHeader
      company={{ ...documentCompany, branch }}
      titleTh={documentTitle || ''}
      projectLine={
        showProjectLine && project ? (
          <>
            โครงการ: <span className="font-mono font-semibold">[{project.code}]</span> {project.name}
          </>
        ) : undefined
      }
      rightExtra={rightContent}
    />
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
