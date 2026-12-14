import { CompanyProfile, Project } from '../types/procurement';

export const DEFAULT_MAIN_COMPANY_ID = 'comp-brtc-main';
export const DEFAULT_MAIN_COMPANY_LOGO = `${import.meta.env.BASE_URL}assets/aistudio/Screenshot_2025-03-08_083415_6a54c26a.png`;
export const FALLBACK_EXTERNAL_MAIN_LOGO =
  'https://img2.pic.in.th/pic/Screenshot-2025-03-03-132721e6cc77cbcea28f01.png';

export function normalizeCompanyNameKey(name: string): string {
  return (name || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function normalizeTaxId13(raw: string): string {
  return (raw || '').replace(/[^0-9]/g, '');
}

export function createDefaultCompanies(): CompanyProfile[] {
  return [
    {
      id: DEFAULT_MAIN_COMPANY_ID,
      code: 'BRTC',
      name: 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด',
      companyRole: 'MAIN',
      branchCode: '00000',
      branchLabel: 'สำนักงานใหญ่',
      taxId: '0315559001144',
      address: '31/2 ถนนอินจันทร์ณรงค์ ต.ในเมือง อ.เมือง จ.บุรีรัมย์ 31000',
      phone: '044-611134, 611835',
      email: 'brtc2024.pur@gmail.com',
      signatory: '',
      logoDataUrl: DEFAULT_MAIN_COMPANY_LOGO,
      isDefault: true,
      isActive: true,
      createdAt: '2026-01-01T00:00:00Z',
    },
  ];
}

export function formatCompanySnapshotForProject(company: CompanyProfile): Pick<
  Project,
  | 'companyId'
  | 'companyName'
  | 'companyBranchCode'
  | 'companyBranch'
  | 'companyTaxId'
  | 'companyAddress'
  | 'companyPhone'
  | 'companyEmail'
  | 'companyLogoUrl'
  | 'companySignatory'
> {
  return {
    companyId: company.id,
    companyName: company.name,
    companyBranchCode: company.branchCode || undefined,
    companyBranch: company.branchLabel || undefined,
    companyTaxId: company.taxId || undefined,
    companyAddress: company.address || undefined,
    companyPhone: company.phone || undefined,
    companyEmail: company.email || undefined,
    companyLogoUrl: company.logoDataUrl || undefined,
    companySignatory: company.signatory || undefined,
  };
}

export function resolveProjectCompany(
  project: Project,
  companies: CompanyProfile[],
  overrideCompanyId?: string
): CompanyProfile {
  const safeCompanies = companies;

  if (overrideCompanyId) {
    const overridden = safeCompanies.find((c) => c.id === overrideCompanyId);
    if (overridden) return overridden;
  }

  const matchedById = project.companyId
    ? safeCompanies.find((c) => c.id === project.companyId)
    : undefined;
  const matchedByName = !matchedById
    ? safeCompanies.find(
        (c) => normalizeCompanyNameKey(c.name) === normalizeCompanyNameKey(project.companyName)
      )
    : undefined;
  const master = matchedById || matchedByName;

  // For closed projects, preserve the historical snapshot recorded on the project when available
  if (project.status === 'ปิดโครงการ') {
    return {
      id: project.companyId || master?.id || 'proj-snapshot',
      code: master?.code || project.code,
      name: project.companyName || master?.name || 'บริษัท ก่อสร้าง จำกัด',
      companyRole: master?.companyRole || 'MAIN',
      parentCompanyId: master?.parentCompanyId,
      branchCode: project.companyBranchCode || master?.branchCode,
      branchLabel: project.companyBranch || master?.branchLabel,
      taxId: project.companyTaxId || master?.taxId || '',
      address: project.companyAddress || master?.address || '',
      phone: project.companyPhone || master?.phone || '',
      email: project.companyEmail || master?.email || '',
      signatory: project.companySignatory || master?.signatory || '',
      logoDataUrl: project.companyLogoUrl || master?.logoDataUrl,
      isDefault: master?.isDefault,
      isActive: true,
      createdAt: project.createdAt,
    };
  }

  if (master) {
    return {
      ...master,
      branchCode: master.branchCode || project.companyBranchCode,
      signatory: project.companySignatory || master.signatory,
    };
  }

  return {
    id: project.companyId || 'proj-custom',
    code: project.code,
    name: project.companyName || 'บริษัท ก่อสร้าง จำกัด',
    companyRole: 'MAIN',
    branchCode: project.companyBranchCode,
    branchLabel: project.companyBranch,
    taxId: project.companyTaxId || '',
    address: project.companyAddress || '',
    phone: project.companyPhone || '',
    email: project.companyEmail || '',
    signatory: project.companySignatory || '',
    logoDataUrl: project.companyLogoUrl,
    isActive: true,
    createdAt: project.createdAt,
  };
}

export function countCompanyProjectReferences(
  projects: Project[],
  company: CompanyProfile
): Project[] {
  const key = normalizeCompanyNameKey(company.name);
  return projects.filter(
    (p) =>
      p.companyId === company.id ||
      (!p.companyId && normalizeCompanyNameKey(p.companyName) === key)
  );
}

export function compressLogoImageFile(file: File, maxWidth = 480, maxHeight = 200): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        reject(new Error('ไฟล์รูปภาพไม่ถูกต้อง'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('รูปแบบไฟล์รูปภาพไม่รองรับ'));
      img.onload = () => {
        try {
          let w = img.width || maxWidth;
          let h = img.height || maxHeight;
          const ratio = Math.min(1, maxWidth / w, maxHeight / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(result);
            return;
          }
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          // Keep PNG if small for transparency; otherwise fallback to JPEG if too large
          const pngUrl = canvas.toDataURL('image/png');
          if (pngUrl.length <= 180000) {
            resolve(pngUrl);
          } else {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', 0.85));
          }
        } catch {
          resolve(result);
        }
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}
