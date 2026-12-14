import React, { createContext, useContext, useMemo } from 'react';
import { CompanyProfile, Project } from '../types/procurement';
import { resolveProjectCompany } from '../utils/companyUtils';

interface CompanyMasterContextValue {
  companies: CompanyProfile[];
  resolveCompany: (project: Project, overrideCompanyId?: string) => CompanyProfile;
}

const FALLBACK_COMPANIES: CompanyProfile[] = [];

const CompanyMasterContext = createContext<CompanyMasterContextValue>({
  companies: FALLBACK_COMPANIES,
  resolveCompany: (project, overrideId) =>
    resolveProjectCompany(project, FALLBACK_COMPANIES, overrideId),
});

interface CompanyMasterProviderProps {
  companies?: CompanyProfile[];
  children: React.ReactNode;
}

export const CompanyMasterProvider: React.FC<CompanyMasterProviderProps> = ({
  companies,
  children,
}) => {
  const activeList = useMemo(
    () => companies ?? [],
    [companies]
  );

  const value = useMemo<CompanyMasterContextValue>(
    () => ({
      companies: activeList,
      resolveCompany: (project, overrideId) =>
        resolveProjectCompany(project, activeList, overrideId),
    }),
    [activeList]
  );

  return (
    <CompanyMasterContext.Provider value={value}>{children}</CompanyMasterContext.Provider>
  );
};

export function useCompanyMaster(): CompanyMasterContextValue {
  return useContext(CompanyMasterContext);
}
