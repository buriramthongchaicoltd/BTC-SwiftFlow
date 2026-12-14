import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Building2,
  FolderKanban,
  Landmark,
  Users,
  Plus,
  Edit3,
  Trash2,
  Check,
  X,
  Star,
  Upload,
  Search,
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Image as ImageIcon,
  ArrowRightLeft,
  Loader2,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  History,
  AlertTriangle,
  Tags,
  ChevronDown,
  Lock
} from 'lucide-react';
import { PayeeCSVImportModal } from './PayeeCSVImportModal';
import { PayeeUpsertResult, generateNextPayeeCode } from '../utils/payeeCsvParser';
import { ProjectCSVImportModal } from './ProjectCSVImportModal';
import { ProjectUpsertResult } from '../utils/projectCsvParser';
import { BankAccountCSVImportModal } from './BankAccountCSVImportModal';
import { BankAccountUpsertResult } from '../utils/bankAccountCsvParser';
import { ExpenseCategoryCSVImportModal } from './ExpenseCategoryCSVImportModal';
import {
  EXPENSE_PARENT_CATEGORY_OPTIONS,
  ExpenseCategoryUpsertResult,
  generateNextExpenseCategoryCode
} from '../utils/expenseCategoryCsvParser';
import { formatCurrency } from '../utils/accounting';
import {
  ensureCompactLogoUrl,
  extractDriveFileId,
  normalizeGoogleDriveImageUrl,
  prepareImageBlobForDriveUpload
} from '../utils/imageUtils';
import { deleteFileFromDrive, uploadFileToDrive } from '../services/googleDriveService';
import {
  CompanyThemeColor,
  Disbursement,
  ExpenseCategoryKind,
  MasterCompany,
  MasterProject,
  MasterBankAccount,
  MasterPayee,
  MasterExpenseCategory,
  TodoTask,
  Transaction,
  UserRole
} from '../types';
import {
  COMPANY_THEME_PRESETS,
  EXTERNAL_BTC_LOGO_URL,
  LOCAL_BTC_LOGO_PATH,
  computeProjectDurationDays,
  formatProjectKmRange,
  formatThaiShortDate,
  getBankAccountsForCompany,
  getCompanyThemePreset,
  getMasterDataStore,
  isValidThaiTaxId,
  detectPayeeEntityType,
  resolveCompanyThemeForValue,
  saveMasterCompanies,
  syncMasterDataFromWorkspace,
  upsertMasterCompanyItem,
  deleteMasterCompanyItem,
  upsertMasterProjectItem,
  deleteMasterProjectItem,
  batchUpsertMasterProjects,
  batchDeleteMasterProjects,
  upsertMasterBankAccountItem,
  deleteMasterBankAccountItem,
  batchUpsertMasterBankAccounts,
  batchDeleteMasterBankAccounts,
  upsertMasterPayeeItem,
  batchUpsertMasterPayees,
  deleteMasterPayeeItem,
  batchDeleteMasterPayees,
  upsertMasterExpenseCategoryItem,
  batchUpsertMasterExpenseCategories,
  deleteMasterExpenseCategoryItem,
  batchDeleteMasterExpenseCategories,
  useMasterData
} from '../services/masterDataService';

interface MasterDataViewProps {
  userRole?: UserRole;
  onOpenSharedMasterData?: () => void;
  availableTabs?: MasterTab[];
  initialTab?: MasterTab;
  hideCategoryTabs?: boolean;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
  transactions?: Transaction[];
  disbursements?: Disbursement[];
  todoTasks?: TodoTask[];
  onOpenTrashAudit?: (initialTab?: 'trash' | 'audit') => void;
}

export type MasterTab = 'companies' | 'projects' | 'bank_accounts' | 'payees' | 'expense_categories';

export function MasterDataView({
  userRole = 'admin',
  onOpenSharedMasterData,
  availableTabs,
  initialTab,
  hideCategoryTabs = false,
  onNotify,
  transactions = [],
  disbursements = [],
  todoTasks = [],
  onOpenTrashAudit
}: MasterDataViewProps) {
  const masterData = useMasterData();
  const canEdit = userRole === 'admin' || userRole === 'manager' || userRole === 'executive';

  const [activeTab, setActiveTab] = useState<MasterTab>(initialTab ?? 'companies');
  const visibleTabs = availableTabs ?? ['companies', 'projects', 'bank_accounts', 'payees', 'expense_categories'];
  const canEditCurrentTab = Boolean(
    canEdit && activeTab !== 'companies' && activeTab !== 'payees'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    tone?: 'danger' | 'primary';
    onConfirm: () => Promise<void> | void;
  } | null>(null);
  const [localNotice, setLocalNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const notify = (text: string, type: 'success' | 'error' = 'success') => {
    setLocalNotice({ type, text });
    if (onNotify) onNotify(text, type);
    setTimeout(() => setLocalNotice(null), type === 'error' ? 9000 : 3500);
  };

  // ==========================================
  // 1. Company Modal State
  // ==========================================
  const [isCompanyModalOpen, setIsCompanyModalOpen] = useState(false);
  const [companyModalError, setCompanyModalError] = useState<string | null>(null);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const initialCompanyLogoUrlRef = useRef<string>('');
  const sessionUploadedLogoIdsRef = useRef<string[]>([]);
  const [editingCompany, setEditingCompany] = useState<MasterCompany | null>(null);
  const [companyForm, setCompanyForm] = useState<Omit<MasterCompany, 'id'>>({
    code: '',
    name: '',
    nameEn: '',
    branch: '',
    address: '',
    taxId: '',
    phone: '',
    email: '',
    logoUrl: '',
    themeColor: 'blue',
    isPrimary: false,
    isActive: true,
    vatRegistered: true
  });

  const openCompanyModal = (company?: MasterCompany) => {
    sessionUploadedLogoIdsRef.current = [];
    if (company) {
      initialCompanyLogoUrlRef.current = company.logoUrl || '';
      setEditingCompany(company);
      setCompanyForm({
        code: company.code,
        name: company.name,
        nameEn: company.nameEn || '',
        branch: company.branch || '',
        address: company.address,
        taxId: company.taxId,
        phone: company.phone,
        email: company.email || '',
        logoUrl: company.logoUrl || '',
        themeColor: getCompanyThemePreset(company.themeColor, company.code).key,
        isPrimary: Boolean(company.isPrimary),
        isActive: company.isActive !== false,
        vatRegistered: company.vatRegistered !== false
      });
    } else {
      initialCompanyLogoUrlRef.current = '';
      const usedColors = new Set(
        masterData.companies.map(c => getCompanyThemePreset(c.themeColor, c.code).key)
      );
      const suggestedColor =
        (['emerald', 'amber', 'indigo', 'rose', 'slate', 'blue'] as CompanyThemeColor[]).find(
          color => !usedColors.has(color)
        ) || 'emerald';
      setEditingCompany(null);
      setCompanyForm({
        code: '',
        name: '',
        nameEn: '',
        branch: '',
        address: '',
        taxId: '',
        phone: '',
        email: '',
        logoUrl: '',
        themeColor: suggestedColor,
        isPrimary: masterData.companies.length === 0,
        isActive: true,
        vatRegistered: true
      });
    }
    setCompanyModalError(null);
    setIsCompanyModalOpen(true);
  };

  const closeCompanyModal = () => {
    // Discard any unsaved Drive logo uploads created during this cancelled modal session
    const unsavedIds = [...sessionUploadedLogoIdsRef.current];
    sessionUploadedLogoIdsRef.current = [];
    unsavedIds.forEach(fid => {
      deleteFileFromDrive(fid).catch(console.error);
    });
    setIsCompanyModalOpen(false);
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompanyModalError(null);

    if (file.size > 8 * 1024 * 1024) {
      const msg = 'ขนาดไฟล์รูปโลโก้ต้องไม่เกิน 8 MB';
      setCompanyModalError(msg);
      notify(msg, 'error');
      return;
    }

    setIsUploadingLogo(true);
    try {
      const prepared = await prepareImageBlobForDriveUpload(file, {
        maxWidth: 720,
        maxHeight: 320,
        maxBytes: 1.5 * 1024 * 1024,
        keepTransparency: true
      });
      const logoDocCode = `LOGO_${(companyForm.code || 'COMPANY').trim().toUpperCase()}`;
      const uploaded = await uploadFileToDrive(
        prepared.blob,
        prepared.fileName,
        logoDocCode,
        undefined,
        undefined,
        1,
        'logo'
      );

      // Clean up any previous unsaved upload made during this modal session
      const prevSessionIds = [...sessionUploadedLogoIdsRef.current];
      sessionUploadedLogoIdsRef.current = [uploaded.fileId];
      prevSessionIds.forEach(oldTmpId => {
        if (oldTmpId && oldTmpId !== uploaded.fileId) {
          deleteFileFromDrive(oldTmpId).catch(console.error);
        }
      });

      setCompanyForm(prev => ({ ...prev, logoUrl: uploaded.previewUrl }));
    } catch (err: any) {
      const msg = err?.message || 'ไม่สามารถอัปโหลดรูปโลโก้ได้';
      setCompanyModalError(msg);
      notify(msg, 'error');
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setCompanyModalError(null);
    const normalizedCode = (editingCompany ? editingCompany.code : companyForm.code).trim().toUpperCase();
    if (!normalizedCode || !companyForm.name.trim()) {
      setCompanyModalError('กรุณาระบุรหัสย่อและชื่อบริษัท');
      return;
    }

    const duplicateCompany = masterData.companies.find(
      c => c.id !== editingCompany?.id && c.code.trim().toUpperCase() === normalizedCode
    );
    if (duplicateCompany) {
      setCompanyModalError(`รหัสย่อ "${normalizedCode}" ซ้ำกับบริษัท "${duplicateCompany.name}" กรุณาใช้รหัสย่ออื่น`);
      return;
    }

    setSaving(true);
    try {
      if (companyForm.taxId.trim() && !isValidThaiTaxId(companyForm.taxId)) {
        setCompanyModalError('เลขประจำตัวผู้เสียภาษี 13 หลักไม่ถูกต้องตามหลักเกณฑ์กรมสรรพากร');
        return;
      }

      const compactCurrentLogo = await ensureCompactLogoUrl(companyForm.logoUrl);

      const now = new Date().toISOString().slice(0, 10);
      const nextItem: MasterCompany = {
        id: editingCompany?.id || `company-${Date.now()}`,
        code: normalizedCode,
        name: companyForm.name.trim(),
        nameEn: companyForm.nameEn?.trim() || undefined,
        branch: companyForm.branch?.trim() || undefined,
        address: companyForm.address.trim(),
        taxId: companyForm.taxId.replace(/[\s-]/g, '').trim(),
        phone: companyForm.phone.trim(),
        email: companyForm.email?.trim() || undefined,
        logoUrl: compactCurrentLogo,
        themeColor: companyForm.themeColor || getCompanyThemePreset(undefined, normalizedCode).key,
        isPrimary: companyForm.isPrimary,
        isActive: companyForm.isPrimary ? true : companyForm.isActive,
        vatRegistered: companyForm.vatRegistered !== false,
        updatedAt: now
      };

      // Save only the target company row instead of rewriting the entire category
      const res = await upsertMasterCompanyItem(nextItem);
      if (!res.success) {
        const errMsg = res.conflict
          ? 'ข้อมูลบริษัทในฐานข้อมูลกลางถูกแก้ไขโดยผู้ใช้อื่นระหว่างที่คุณกำลังแก้ไข ระบบได้ซิงค์ข้อมูลล่าสุดให้แล้ว กรุณาตรวจสอบและกดบันทึกอีกครั้ง'
          : (res.error || 'บันทึกข้อมูลในเครื่องไม่สำเร็จ');
        setCompanyModalError(errMsg);
        notify(errMsg, 'error');
        return;
      }

      // Garbage-collect replaced or intermediate Drive logo files only after save succeeded
      const nextCompaniesSnapshot = masterData.companies.some(c => c.id === nextItem.id)
        ? masterData.companies.map(c => (c.id === nextItem.id ? nextItem : c))
        : [...masterData.companies, nextItem];
      const activeDriveLogoIds = new Set(
        nextCompaniesSnapshot
          .map(c => extractDriveFileId(c.logoUrl))
          .filter((fid): fid is string => Boolean(fid))
      );
      const initialOldId = extractDriveFileId(initialCompanyLogoUrlRef.current);
      const toDeleteIds = new Set<string>();
      if (initialOldId && !activeDriveLogoIds.has(initialOldId)) {
        toDeleteIds.add(initialOldId);
      }
      sessionUploadedLogoIdsRef.current.forEach(fid => {
        if (fid && !activeDriveLogoIds.has(fid)) {
          toDeleteIds.add(fid);
        }
      });
      sessionUploadedLogoIdsRef.current = [];
      toDeleteIds.forEach(fid => {
        deleteFileFromDrive(fid).catch(console.error);
      });

      // Background cleanup if other cached companies still hold legacy large base64 logos
      const oversizedOthers = masterData.companies.filter(
        c => c.id !== nextItem.id && c.logoUrl && c.logoUrl.startsWith('data:image/') && c.logoUrl.length > 24000
      );
      if (oversizedOthers.length > 0) {
        void (async () => {
          const compacted = await Promise.all(
            masterData.companies.map(async c => {
              if (c.id === nextItem.id) return nextItem;
              if (c.logoUrl && c.logoUrl.startsWith('data:image/') && c.logoUrl.length > 24000) {
                return { ...c, logoUrl: await ensureCompactLogoUrl(c.logoUrl) };
              }
              return c;
            })
          );
          await saveMasterCompanies(compacted).catch(() => {});
        })();
      }

      notify(`บันทึกข้อมูลหัวบิล "${nextItem.name}" เรียบร้อยแล้ว`);
      setIsCompanyModalOpen(false);
    } catch (err: any) {
      const msg = err?.message || 'เกิดข้อผิดพลาดระหว่างบันทึกข้อมูลบริษัท';
      setCompanyModalError(msg);
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSetPrimaryCompany = async (id: string) => {
    if (busyItemId === id) return;
    const target = masterData.companies.find(c => c.id === id);
    if (!target) return;
    setBusyItemId(id);
    try {
      const res = await upsertMasterCompanyItem({
        ...target,
        isPrimary: true,
        isActive: true,
        updatedAt: new Date().toISOString().slice(0, 10)
      });
      notify(
        res.success
          ? 'ตั้งเป็นบริษัทหลักสำหรับหัวบิลเรียบร้อยแล้ว'
          : res.conflict
            ? 'ข้อมูลบริษัทถูกแก้ไขโดยผู้ใช้อื่น ระบบซิงค์ข้อมูลล่าสุดให้แล้ว กรุณาลองใหม่อีกครั้ง'
            : (res.error || 'บันทึกข้อมูลในเครื่องไม่สำเร็จ'),
        res.success ? 'success' : 'error'
      );
    } finally {
      setBusyItemId(null);
    }
  };

  const requestSetPrimaryCompany = (company: MasterCompany) => {
    setConfirmAction({
      title: 'ตั้งเป็นบริษัทหลัก (หัวบิลเริ่มต้น)',
      message: `ต้องการตั้ง "${company.code} - ${company.name}" เป็นบริษัทหลักของระบบใช่หรือไม่?`,
      confirmLabel: 'ตั้งเป็นบริษัทหลัก',
      tone: 'primary',
      onConfirm: () => handleSetPrimaryCompany(company.id)
    });
  };

  const handleDeleteCompany = async (company: MasterCompany) => {
    if (busyItemId === company.id) return;
    setBusyItemId(company.id);
    try {
      const res = await deleteMasterCompanyItem(company.id);
      if (res.success) {
        const remaining = masterData.companies.filter(c => c.id !== company.id);
        const oldDriveId = extractDriveFileId(company.logoUrl);
        const stillUsedElsewhere = oldDriveId && remaining.some(c => extractDriveFileId(c.logoUrl) === oldDriveId);
        if (oldDriveId && !stillUsedElsewhere) {
          deleteFileFromDrive(oldDriveId).catch(console.error);
        }
      }
      notify(
        res.success
          ? `ย้ายบริษัท "${company.name}" ไปยังถังขยะแล้ว`
          : res.conflict
            ? 'ข้อมูลบริษัทถูกแก้ไขโดยผู้ใช้อื่น ระบบซิงค์ข้อมูลล่าสุดให้แล้ว กรุณาลองใหม่อีกครั้ง'
            : (res.error || 'บันทึกข้อมูลในเครื่องไม่สำเร็จ'),
        res.success ? 'success' : 'error'
      );
    } finally {
      setBusyItemId(null);
    }
  };

  const requestDeleteCompany = (company: MasterCompany) => {
    const targetCode = company.code.trim().toUpperCase();
    const linkedProjects = masterData.projects.filter(
      p => (p.companyCode || '').trim().toUpperCase() === targetCode
    ).length;
    const linkedBanks = masterData.bankAccounts.filter(
      b => (b.companyCode || '').trim().toUpperCase() === targetCode
    ).length;
    if (linkedProjects > 0 || linkedBanks > 0) {
      notify(
        `ไม่สามารถลบบริษัท "${company.code}" ได้ เนื่องจากยังมีโครงการ (${linkedProjects}) และบัญชีธนาคาร (${linkedBanks}) ผูกอยู่ กรุณาย้ายหรือลบรายการที่ผูกอยู่ก่อน`,
        'error'
      );
      return;
    }
    setConfirmAction({
      title: 'ยืนยันการลบบริษัท',
      message: `ต้องการย้ายบริษัท "${company.code} - ${company.name}" ไปยังถังขยะใช่หรือไม่? (Admin สามารถกู้คืนได้ในภายหลัง)`,
      confirmLabel: 'ย้ายไปถังขยะ',
      tone: 'danger',
      onConfirm: () => handleDeleteCompany(company)
    });
  };

  // ==========================================
  // 2. Project Modal State
  // ==========================================
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<MasterProject | null>(null);
  const [projectForm, setProjectForm] = useState<Omit<MasterProject, 'id'>>({
    code: '',
    name: '',
    companyCode: '',
    location: '',
    contractValue: undefined,
    startKm: '',
    endKm: '',
    startDate: '',
    endDate: '',
    status: 'active'
  });

  const openProjectModal = (proj?: MasterProject) => {
    if (proj) {
      setEditingProject(proj);
      setProjectForm({
        code: proj.code,
        name: proj.name,
        companyCode: proj.companyCode || '',
        location: proj.location || '',
        contractValue: proj.contractValue,
        startKm: proj.startKm || '',
        endKm: proj.endKm || '',
        startDate: proj.startDate || '',
        endDate: proj.endDate || '',
        status: proj.status
      });
    } else {
      setEditingProject(null);
      setProjectForm({
        code: '',
        name: '',
        companyCode: '',
        location: '',
        contractValue: undefined,
        startKm: '',
        endKm: '',
        startDate: '',
        endDate: '',
        status: 'active'
      });
    }
    setIsProjectModalOpen(true);
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const preserveProjectKey = Boolean(editingProject && countProjectReferences(editingProject) > 0);
    const cleanCode = preserveProjectKey ? editingProject!.code.trim() : projectForm.code.trim();
    const cleanName = projectForm.name.trim();
    const cleanCompanyCode = preserveProjectKey
      ? editingProject!.companyCode.trim()
      : projectForm.companyCode.trim();
    if (!cleanCode) {
      notify('กรุณาระบุรหัสโครงการ (ชื่อย่อ)', 'error');
      return;
    }
    if (!cleanName) {
      notify('กรุณาระบุชื่อโครงการเต็ม', 'error');
      return;
    }
    if (!cleanCompanyCode) {
      notify('กรุณาเลือกบริษัทเจ้าของโครงการ', 'error');
      return;
    }
    const duplicateCode = masterData.projects.find(
      p => p.id !== editingProject?.id && p.code.trim().toLowerCase() === cleanCode.toLowerCase()
    );
    if (duplicateCode) {
      notify(`รหัสโครงการ "${cleanCode}" ซ้ำกับโครงการ "${duplicateCode.name}"`, 'error');
      return;
    }
    if (projectForm.startDate && projectForm.endDate && projectForm.endDate < projectForm.startDate) {
      notify('วันที่สิ้นสุดต้องไม่น้อยกว่าวันที่เริ่มต้น', 'error');
      return;
    }

    setSaving(true);
    try {
      const item: MasterProject = {
        id: editingProject?.id || `prj-${Date.now()}`,
        code: cleanCode,
        name: cleanName,
        companyCode: cleanCompanyCode,
        location: projectForm.location?.trim() || undefined,
        contractValue:
          projectForm.contractValue !== undefined && !Number.isNaN(projectForm.contractValue) && projectForm.contractValue > 0
            ? projectForm.contractValue
            : undefined,
        startKm: projectForm.startKm?.trim() || undefined,
        endKm: projectForm.endKm?.trim() || undefined,
        startDate: projectForm.startDate?.trim() || undefined,
        endDate: projectForm.endDate?.trim() || undefined,
        status: projectForm.status,
        updatedAt: new Date().toISOString().slice(0, 10)
      };
      const res = await upsertMasterProjectItem(item);
      if (!res.success) {
        notify(
          res.conflict
            ? 'ข้อมูลโครงการถูกแก้ไขโดยผู้ใช้อื่น ระบบซิงค์ข้อมูลล่าสุดให้แล้ว กรุณาตรวจสอบและกดบันทึกอีกครั้ง'
            : (res.error || 'ซิงค์ไม่สำเร็จ'),
          'error'
        );
        return;
      }
      notify(`บันทึกโครงการ "${item.code} - ${item.name}" แล้ว`);
      setIsProjectModalOpen(false);
    } catch (err: any) {
      notify(err?.message || 'เกิดข้อผิดพลาดในการบันทึกข้อมูลโครงการ', 'error');
    } finally {
      setSaving(false);
    }
  };

  const countProjectReferences = (proj: MasterProject): number => {
    const codeUpper = (proj.code || '').trim().toUpperCase();
    const nameUpper = (proj.name || '').trim().toUpperCase();
    const matchProjStr = (val?: string) => {
      const v = (val || '').trim().toUpperCase();
      if (!v) return false;
      if (codeUpper && (v === codeUpper || v.includes(`(${codeUpper})`))) return true;
      if (nameUpper && v === nameUpper) return true;
      return false;
    };
    let count = 0;
    transactions.forEach(t => { if (matchProjStr(t.project)) count++; });
    disbursements.forEach(d => { if (matchProjStr(d.project)) count++; });
    todoTasks.forEach(td => { if (matchProjStr(td.project)) count++; });
    return count;
  };

  const handleDeleteProject = async (id: string) => {
    if (busyItemId === id) return;
    setBusyItemId(id);
    try {
      const res = await deleteMasterProjectItem(id);
      notify(
        res.success ? 'ย้ายโครงการหลักไปยังถังขยะแล้ว' : (res.error || 'ลบข้อมูลไม่สำเร็จ'),
        res.success ? 'success' : 'error'
      );
      if (res.success) {
        setSelectedProjectIds(prev => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    } catch (err: any) {
      notify(err?.message || 'เกิดข้อผิดพลาดในการลบโครงการ', 'error');
    } finally {
      setBusyItemId(null);
    }
  };

  const [isProjectCsvModalOpen, setIsProjectCsvModalOpen] = useState(false);

  const handleConfirmProjectCsvImport = async (
    nextProjects: MasterProject[],
    stats: ProjectUpsertResult
  ): Promise<{ success: boolean; conflict?: boolean; error?: string }> => {
    const res = await batchUpsertMasterProjects(nextProjects);
    if (res.success) {
      notify(
        `นำเข้าโครงการหลักสำเร็จ: เพิ่มใหม่ ${stats.added} โครงการ, อัปเดต ${stats.updated} โครงการ (ซิงค์ฐานข้อมูลกลางแล้ว)`
      );
    }
    return res;
  };

  const requestDeleteProject = (proj: MasterProject) => {
    const refCount = countProjectReferences(proj);
    if (refCount > 0) {
      notify(
        `ไม่สามารถลบโครงการ "${proj.code}" ได้ เนื่องจากมีใบเบิกหรือรายการบัญชีอ้างอิงอยู่ ${refCount} รายการ (แนะนำให้แก้ไขสถานะเป็น "ปิดโครงการ" หรือ "พักชั่วคราว" แทน)`,
        'error'
      );
      return;
    }
    setConfirmAction({
      title: 'ยืนยันการลบโครงการหลัก',
      message: `ต้องการย้ายโครงการ "${proj.code} - ${proj.name}" ไปยังถังขยะใช่หรือไม่?`,
      confirmLabel: 'ย้ายไปถังขยะ',
      tone: 'danger',
      onConfirm: () => handleDeleteProject(proj.id)
    });
  };

  // ==========================================
  // 3. Bank Account Modal State
  // ==========================================
  const [isBankModalOpen, setIsBankModalOpen] = useState(false);
  const [editingBank, setEditingBank] = useState<MasterBankAccount | null>(null);
  const [bankForm, setBankForm] = useState<Omit<MasterBankAccount, 'id' | 'accountType'> & { accountType: MasterBankAccount['accountType'] | '' }>({
    accountName: '',
    bankName: '',
    accountNumber: '',
    branch: '',
    accountType: '',
    companyCode: '',
    isActive: true
  });

  const openBankModal = (bank?: MasterBankAccount) => {
    if (bank) {
      setEditingBank(bank);
      setBankForm({
        accountName: bank.accountName,
        bankName: bank.bankName,
        accountNumber: bank.accountNumber,
        branch: bank.branch || '',
        accountType: bank.accountType || '',
        companyCode: bank.companyCode || '',
        isActive: bank.isActive
      });
    } else {
      setEditingBank(null);
      setBankForm({
        accountName: '',
        bankName: '',
        accountNumber: '',
        branch: '',
        accountType: '',
        companyCode: '',
        isActive: true
      });
    }
    setIsBankModalOpen(true);
  };

  const normalizeAccDigits = (val?: string) => String(val || '').replace(/[\s-]/g, '').toLowerCase();

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankForm.bankName.trim()) {
      notify('กรุณาระบุชื่อธนาคาร', 'error');
      return;
    }
    if (!bankForm.accountName.trim() && !bankForm.accountNumber.trim()) {
      notify('กรุณาระบุชื่อเรียกบัญชี หรือเลขที่บัญชี', 'error');
      return;
    }
    if (!bankForm.accountType) {
      notify('กรุณาเลือกประเภทบัญชีธนาคาร', 'error');
      return;
    }
    const preserveBankCompany = Boolean(editingBank && countBankReferences(editingBank) > 0);
    const cleanCompanyCode = preserveBankCompany
      ? (editingBank!.companyCode || '').trim()
      : bankForm.companyCode.trim();
    if (!cleanCompanyCode) {
      notify('กรุณาเลือกบริษัทเจ้าของบัญชี', 'error');
      return;
    }
    const accDigits = normalizeAccDigits(bankForm.accountNumber);
    if (accDigits) {
      const dupBank = masterData.bankAccounts.find(
        b => b.id !== editingBank?.id && normalizeAccDigits(b.accountNumber) === accDigits
      );
      if (dupBank) {
        notify(`เลขที่บัญชี "${bankForm.accountNumber.trim()}" ซ้ำกับบัญชี "${dupBank.accountName}"`, 'error');
        return;
      }
    }
    setSaving(true);
    try {
      const displayAcc =
        bankForm.accountName.trim() ||
        `${bankForm.bankName} ${bankForm.accountNumber.trim()} (${cleanCompanyCode})`;
      const item: MasterBankAccount = {
        id: editingBank?.id || `bank-${Date.now()}`,
        accountName: displayAcc,
        bankName: bankForm.bankName.trim(),
        accountNumber: bankForm.accountNumber.trim(),
        branch: bankForm.branch?.trim() || undefined,
        accountType: bankForm.accountType as MasterBankAccount['accountType'],
        companyCode: cleanCompanyCode,
        isActive: bankForm.isActive,
        updatedAt: new Date().toISOString().slice(0, 10)
      };
      const res = await upsertMasterBankAccountItem(item);
      if (!res.success) {
        notify(
          res.conflict
            ? 'ข้อมูลบัญชีธนาคารถูกแก้ไขโดยผู้ใช้อื่น ระบบซิงค์ข้อมูลล่าสุดให้แล้ว กรุณาตรวจสอบและกดบันทึกอีกครั้ง'
            : (res.error || 'ซิงค์ไม่สำเร็จ'),
          'error'
        );
        return;
      }
      notify(`บันทึกบัญชี "${item.accountName}" แล้ว`);
      setIsBankModalOpen(false);
    } catch (err: any) {
      notify(err?.message || 'เกิดข้อผิดพลาดในการบันทึกบัญชีธนาคาร', 'error');
    } finally {
      setSaving(false);
    }
  };

  const countBankReferences = (bank: MasterBankAccount): number => {
    const accDigits = normalizeAccDigits(bank.accountNumber);
    const accName = (bank.accountName || '').trim().toLowerCase();
    const matchAcc = (val?: string) => {
      const v = (val || '').trim().toLowerCase();
      if (!v) return false;
      if (accName && v === accName) return true;
      if (accDigits && accDigits.length >= 6 && normalizeAccDigits(v).includes(accDigits)) return true;
      return false;
    };
    let count = 0;
    transactions.forEach(t => { if (matchAcc(t.account)) count++; });
    disbursements.forEach(d => { if (matchAcc(d.payerAccount)) count++; });
    return count;
  };

  const handleDeleteBank = async (id: string) => {
    if (busyItemId === id) return;
    setBusyItemId(id);
    try {
      const res = await deleteMasterBankAccountItem(id);
      notify(
        res.success ? 'ย้ายบัญชีธนาคารไปยังถังขยะแล้ว' : (res.error || 'ลบบัญชีธนาคารไม่สำเร็จ'),
        res.success ? 'success' : 'error'
      );
      if (res.success) {
        setSelectedBankIds(prev => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    } finally {
      setBusyItemId(null);
    }
  };

  const [isBankCsvModalOpen, setIsBankCsvModalOpen] = useState(false);

  const handleConfirmBankCsvImport = async (
    nextBanks: MasterBankAccount[],
    stats: BankAccountUpsertResult
  ): Promise<{ success: boolean; conflict?: boolean; error?: string }> => {
    const res = await batchUpsertMasterBankAccounts(nextBanks);
    if (res.success) {
      notify(
        `นำเข้าบัญชีธนาคารสำเร็จ: เพิ่มใหม่ ${stats.added} บัญชี, อัปเดต ${stats.updated} บัญชี (ซิงค์ฐานข้อมูลกลางแล้ว)`
      );
    }
    return res;
  };

  const requestDeleteBank = (bank: MasterBankAccount) => {
    const refCount = countBankReferences(bank);
    if (refCount > 0) {
      notify(
        `ไม่สามารถลบบัญชี "${bank.accountName}" ได้ เนื่องจากมีรายการบัญชีหรือใบเบิกอ้างอิงอยู่ ${refCount} รายการ`,
        'error'
      );
      return;
    }
    setConfirmAction({
      title: 'ยืนยันการลบบัญชีธนาคาร',
      message: `ต้องการย้ายบัญชี "${bank.accountName}" (${bank.accountNumber || '-'}) ไปยังถังขยะใช่หรือไม่?`,
      confirmLabel: 'ย้ายไปถังขยะ',
      tone: 'danger',
      onConfirm: () => handleDeleteBank(bank.id)
    });
  };

  // ==========================================
  // 4. Payee Modal State & CSV Import
  // ==========================================
  const [isPayeeModalOpen, setIsPayeeModalOpen] = useState(false);
  const [isPayeeCsvModalOpen, setIsPayeeCsvModalOpen] = useState(false);
  const [payeeFilter, setPayeeFilter] = useState<'all' | 'mismatched' | 'with_bank' | 'no_bank'>('all');
  const [editingPayee, setEditingPayee] = useState<MasterPayee | null>(null);
  const [payeeManualCode, setPayeeManualCode] = useState(false);
  const [payeeForm, setPayeeForm] = useState<Omit<MasterPayee, 'id' | 'entityType'> & { entityType?: 'individual' | 'juristic' | '' }>({
    code: '',
    name: '',
    accountHolderName: '',
    shopName: '',
    taxId: '',
    address: '',
    branch: '',
    entityType: '',
    bankName: '',
    bankAccount: '',
    bankBranch: '',
    accountType: '',
    transferFee: '',
    whtName: '',
    phone: '',
    notes: '',
    category: '',
    isActive: true
  });

  const openPayeeModal = (payee?: MasterPayee) => {
    if (payee) {
      setEditingPayee(payee);
      setPayeeManualCode(Boolean((payee.code || '').trim()));
      setPayeeForm({
        code: payee.code || '',
        name: payee.name,
        accountHolderName: payee.accountHolderName || '',
        shopName: payee.shopName || '',
        taxId: payee.taxId || '',
        address: payee.address || '',
        branch: payee.branch || '',
        entityType: payee.entityType || (payee.taxId ? detectPayeeEntityType(payee.name, payee.taxId, payee.entityType) : ''),
        bankName: payee.bankName || '',
        bankAccount: payee.bankAccount || '',
        bankBranch: payee.bankBranch || '',
        accountType: payee.accountType || '',
        transferFee: payee.transferFee || '',
        whtName: payee.whtName || '',
        phone: payee.phone || '',
        notes: payee.notes || '',
        category: payee.category || '',
        isActive: payee.isActive
      });
    } else {
      setEditingPayee(null);
      setPayeeManualCode(false);
      setPayeeForm({
        code: '',
        name: '',
        accountHolderName: '',
        shopName: '',
        taxId: '',
        address: '',
        branch: '',
        entityType: '',
        bankName: '',
        bankAccount: '',
        bankBranch: '',
        accountType: '',
        transferFee: '',
        whtName: '',
        phone: '',
        notes: '',
        category: '',
        isActive: true
      });
    }
    setIsPayeeModalOpen(true);
  };

  const handleSavePayee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payeeForm.name.trim()) {
      notify('กรุณาระบุชื่อคู่ค้า / ผู้รับเงิน', 'error');
      return;
    }
    const cleanTaxId = (payeeForm.taxId || '').replace(/[\s-]/g, '').trim();
    if (cleanTaxId && !isValidThaiTaxId(cleanTaxId)) {
      notify('เลขประจำตัวผู้เสียภาษี 13 หลักไม่ถูกต้องตามหลักเกณฑ์กรมสรรพากร', 'error');
      return;
    }

    const latestPayees = getMasterDataStore().payees.length > 0 ? getMasterDataStore().payees : masterData.payees;
    let resolvedCode = (payeeForm.code || '').trim();
    const isAutoMode = !editingPayee && (!resolvedCode || !payeeManualCode);

    if (!editingPayee) {
      if (isAutoMode) {
        const isTaken = resolvedCode
          ? latestPayees.some(p => (p.code || '').trim().toLowerCase() === resolvedCode.toLowerCase())
          : true;
        if (isTaken) {
          resolvedCode = generateNextPayeeCode(latestPayees);
        }
      } else if (resolvedCode) {
        const dupPayee = latestPayees.find(
          p => (p.code || '').trim().toLowerCase() === resolvedCode.toLowerCase()
        );
        if (dupPayee) {
          notify(`รหัสคู่ค้า "${resolvedCode}" ซ้ำกับ "${dupPayee.name}"`, 'error');
          return;
        }
      }
    } else if (resolvedCode) {
      const dupPayee = latestPayees.find(
        p => p.id !== editingPayee.id && (p.code || '').trim().toLowerCase() === resolvedCode.toLowerCase()
      );
      if (dupPayee) {
        notify(`รหัสคู่ค้า "${resolvedCode}" ซ้ำกับ "${dupPayee.name}"`, 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const item: MasterPayee = {
        id: editingPayee?.id || `payee-${Date.now()}`,
        code: resolvedCode || undefined,
        name: payeeForm.name.trim(),
        accountHolderName: payeeForm.accountHolderName?.trim() || undefined,
        shopName: payeeForm.shopName?.trim() || undefined,
        taxId: cleanTaxId || undefined,
        address: payeeForm.address?.trim() || undefined,
        branch: payeeForm.branch?.trim() || undefined,
        entityType: payeeForm.entityType
          ? (payeeForm.entityType as 'individual' | 'juristic')
          : cleanTaxId
            ? detectPayeeEntityType(payeeForm.name || payeeForm.shopName, cleanTaxId)
            : undefined,
        bankName: payeeForm.bankName?.trim() || undefined,
        bankAccount: payeeForm.bankAccount?.trim() || undefined,
        bankBranch: payeeForm.bankBranch?.trim() || undefined,
        accountType: payeeForm.accountType?.trim() || undefined,
        transferFee: payeeForm.transferFee?.trim() || undefined,
        whtName: payeeForm.whtName?.trim() || undefined,
        phone: payeeForm.phone?.trim() || undefined,
        notes: payeeForm.notes?.trim() || undefined,
        category: payeeForm.category?.trim() || undefined,
        isActive: payeeForm.isActive,
        updatedAt: new Date().toISOString().slice(0, 10)
      };

      let res = await upsertMasterPayeeItem(item);
      let finalSavedCode = item.code;

      if (!res.success && isAutoMode && (res.conflict || ((res.error || '').includes('รหัส') && (res.error || '').includes('ซ้ำ')))) {
        const freshStore = await syncMasterDataFromWorkspace().catch(() => getMasterDataStore());
        const retryCode = generateNextPayeeCode(
          freshStore.payees,
          resolvedCode ? [resolvedCode.toUpperCase()] : undefined
        );
        const retryRes = await upsertMasterPayeeItem({ ...item, code: retryCode });
        res = retryRes;
        if (retryRes.success) {
          finalSavedCode = retryCode;
          setPayeeForm(prev => ({ ...prev, code: retryCode }));
        }
      }

      if (!res.success) {
        notify(
          res.conflict
            ? 'ข้อมูลคู่ค้าถูกแก้ไขโดยผู้ใช้อื่น ระบบซิงค์ข้อมูลล่าสุดให้แล้ว กรุณาตรวจสอบและกดบันทึกอีกครั้ง'
            : (res.error || 'ซิงค์ไม่สำเร็จ'),
          'error'
        );
        return;
      }
      notify(`บันทึกคู่ค้า "${item.name}"${finalSavedCode ? ` (${finalSavedCode})` : ''} แล้ว`);
      setIsPayeeModalOpen(false);
    } catch (err: any) {
      notify(err?.message || 'เกิดข้อผิดพลาดในการบันทึกข้อมูลคู่ค้า', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmPayeeCsvImport = async (
    nextPayees: MasterPayee[],
    stats: PayeeUpsertResult
  ): Promise<{ success: boolean; conflict?: boolean; error?: string }> => {
    const res = await batchUpsertMasterPayees(nextPayees);
    if (res.success) {
      notify(`นำเข้าคู่ค้าสำเร็จ: เพิ่มใหม่ ${stats.added} ราย, อัปเดต ${stats.updated} ราย (ซิงค์ฐานข้อมูลกลางแล้ว)`);
    }
    return res;
  };

  const handleDeletePayee = async (id: string) => {
    if (busyItemId === id) return;
    setBusyItemId(id);
    try {
      const res = await deleteMasterPayeeItem(id);
      notify(
        res.success ? 'ย้ายรายชื่อคู่ค้าไปยังถังขยะแล้ว' : (res.error || 'ลบคู่ค้าไม่สำเร็จ'),
        res.success ? 'success' : 'error'
      );
      if (res.success) {
        setSelectedPayeeIds(prev => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    } finally {
      setBusyItemId(null);
    }
  };

  const countPayeeReferences = (payee: MasterPayee): number => {
    const payeeNorm = (payee.name || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!payeeNorm) return 0;
    let count = 0;
    disbursements.forEach(d => {
      if ((d.payeeName || '').replace(/\s+/g, ' ').trim().toLowerCase() === payeeNorm) {
        count++;
      }
    });
    return count;
  };

  const requestDeletePayee = (payee: MasterPayee) => {
    const refCount = countPayeeReferences(payee);
    if (refCount > 0) {
      notify(
        `ไม่สามารถลบคู่ค้า "${payee.name}" ได้ เนื่องจากมีใบขอตั้งเบิกอ้างอิงอยู่ ${refCount} รายการ (แนะนำให้แก้ไขสถานะเป็น "ปิดใช้งาน" แทน)`,
        'error'
      );
      return;
    }
    setConfirmAction({
      title: 'ยืนยันการลบคู่ค้า / ผู้รับเงิน',
      message: `ต้องการย้ายคู่ค้า "${payee.name}" ไปยังถังขยะใช่หรือไม่?`,
      confirmLabel: 'ย้ายไปถังขยะ',
      tone: 'danger',
      onConfirm: () => handleDeletePayee(payee.id)
    });
  };

  // Sort, Pagination & Multi-select States
  const [projStatusFilter, setProjStatusFilter] = useState<'all' | MasterProject['status']>('all');
  const [projSort, setProjSort] = useState<'code_asc' | 'code_desc' | 'name_asc' | 'updated_desc'>('code_asc');
  const [projPage, setProjPage] = useState(1);
  const projPageSize = 25;
  const [selectedProjectIds, setSelectedProjectIds] = useState<Set<string>>(new Set());

  const [bankSort, setBankSort] = useState<'company_asc' | 'name_asc' | 'updated_desc'>('company_asc');
  const [bankPage, setBankPage] = useState(1);
  const bankPageSize = 25;
  const [selectedBankIds, setSelectedBankIds] = useState<Set<string>>(new Set());

  const [payeeSort, setPayeeSort] = useState<'code_asc' | 'name_asc' | 'name_desc' | 'updated_desc'>('name_asc');
  const [payeePage, setPayeePage] = useState(1);
  const payeePageSize = 25;
  const [selectedPayeeIds, setSelectedPayeeIds] = useState<Set<string>>(new Set());

  // ==========================================
  // 5. Expense Category Modal & Filter States
  // ==========================================
  const [isExpenseCatModalOpen, setIsExpenseCatModalOpen] = useState(false);
  const [isExpenseCatCsvModalOpen, setIsExpenseCatCsvModalOpen] = useState(false);
  const [editingExpenseCat, setEditingExpenseCat] = useState<MasterExpenseCategory | null>(null);
  const [expenseCatForm, setExpenseCatForm] = useState<{
    code: string;
    name: string;
    parentCategory: string;
    kind: ExpenseCategoryKind | '';
    defaultWhtRate: string;
    defaultVatRate: string;
    notes: string;
    isActive: boolean;
  }>({
    code: '',
    name: '',
    parentCategory: '',
    kind: '',
    defaultWhtRate: '',
    defaultVatRate: '',
    notes: '',
    isActive: true
  });
  const [expCatKindFilter, setExpCatKindFilter] = useState<'all' | 'review' | ExpenseCategoryKind>('all');
  const [expCatParentFilter, setExpCatParentFilter] = useState<string>('all');
  const [expCatSort, setExpCatSort] = useState<'parent_asc' | 'name_asc' | 'code_asc' | 'updated_desc'>('parent_asc');
  const [expCatPage, setExpCatPage] = useState(1);
  const expCatPageSize = 30;
  const [selectedExpenseCatIds, setSelectedExpenseCatIds] = useState<Set<string>>(new Set());
  const [expenseCatManualCode, setExpenseCatManualCode] = useState(false);

  const isEditingReferencedProject = Boolean(editingProject && countProjectReferences(editingProject) > 0);
  const isEditingReferencedBank = Boolean(editingBank && countBankReferences(editingBank) > 0);

  useEffect(() => {
    if (
      !confirmAction &&
      !isCompanyModalOpen &&
      !isProjectModalOpen &&
      !isBankModalOpen &&
      !isPayeeModalOpen &&
      !isExpenseCatModalOpen
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isPayeeCsvModalOpen || isProjectCsvModalOpen || isBankCsvModalOpen || isExpenseCatCsvModalOpen) return;
      if (confirmAction) {
        if (!confirmBusy) setConfirmAction(null);
      } else if (isExpenseCatModalOpen) {
        if (!saving) setIsExpenseCatModalOpen(false);
      } else if (isPayeeModalOpen) {
        if (!saving) setIsPayeeModalOpen(false);
      } else if (isBankModalOpen) {
        if (!saving) setIsBankModalOpen(false);
      } else if (isProjectModalOpen) {
        if (!saving) setIsProjectModalOpen(false);
      } else if (isCompanyModalOpen) {
        if (!saving && !isUploadingLogo) closeCompanyModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    confirmAction,
    confirmBusy,
    isCompanyModalOpen,
    isProjectModalOpen,
    isBankModalOpen,
    isPayeeModalOpen,
    isExpenseCatModalOpen,
    isPayeeCsvModalOpen,
    isProjectCsvModalOpen,
    isBankCsvModalOpen,
    isExpenseCatCsvModalOpen,
    saving,
    isUploadingLogo
  ]);

  const openExpenseCatModal = (item?: MasterExpenseCategory) => {
    if (item) {
      setEditingExpenseCat(item);
      setExpenseCatManualCode(Boolean((item.code || '').trim()));
      setExpenseCatForm({
        code: item.code || '',
        name: item.name || '',
        parentCategory: item.parentCategory || '',
        kind: item.kind || '',
        defaultWhtRate: item.defaultWhtRate !== undefined ? String(item.defaultWhtRate) : '',
        defaultVatRate: item.defaultVatRate !== undefined ? String(item.defaultVatRate) : '',
        notes: item.notes || '',
        isActive: item.isActive !== false
      });
    } else {
      setEditingExpenseCat(null);
      setExpenseCatManualCode(false);
      setExpenseCatForm({
        code: '',
        name: '',
        parentCategory: '',
        kind: '',
        defaultWhtRate: '',
        defaultVatRate: '',
        notes: '',
        isActive: true
      });
    }
    setIsExpenseCatModalOpen(true);
  };

  const handleSaveExpenseCat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expenseCatForm.kind) {
      notify('กรุณาเลือกชนิดข้อมูลประเภทค่าใช้จ่าย', 'error');
      return;
    }
    if (!expenseCatForm.name.trim()) {
      notify('กรุณาระบุชื่อประเภทค่าใช้จ่ายย่อย', 'error');
      return;
    }
    if (!expenseCatForm.parentCategory.trim()) {
      notify('กรุณาเลือกหมวดหมู่หลัก (Parent Category)', 'error');
      return;
    }
    const targetKind = expenseCatForm.kind as ExpenseCategoryKind;
    const cleanName = expenseCatForm.name.replace(/\s+/g, ' ').trim();
    const latestCats =
      (getMasterDataStore().expenseCategories || []).length > 0
        ? getMasterDataStore().expenseCategories
        : (masterData.expenseCategories || []);

    const dupName = latestCats.find(
      c => c.id !== editingExpenseCat?.id && c.name.replace(/\s+/g, ' ').trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (dupName) {
      notify(`ชื่อประเภทค่าใช้จ่าย "${cleanName}" มีอยู่ในระบบแล้ว`, 'error');
      return;
    }

    let resolvedCode = (expenseCatForm.code || '').trim().toUpperCase();
    const isAutoMode = !editingExpenseCat && (!resolvedCode || !expenseCatManualCode);

    if (!editingExpenseCat) {
      if (isAutoMode) {
        const isTaken = resolvedCode
          ? latestCats.some(c => (c.code || '').trim().toUpperCase() === resolvedCode)
          : true;
        if (isTaken) {
          resolvedCode = generateNextExpenseCategoryCode(latestCats, targetKind);
        }
      } else {
        const dupCode = latestCats.find(
          c => (c.code || '').trim().toUpperCase() === resolvedCode
        );
        if (dupCode) {
          notify(`รหัส "${resolvedCode}" ซ้ำกับรายการ "${dupCode.name}"`, 'error');
          return;
        }
      }
    } else {
      if (!resolvedCode) {
        resolvedCode = generateNextExpenseCategoryCode(latestCats, targetKind);
      }
      const dupCode = latestCats.find(
        c => c.id !== editingExpenseCat.id && (c.code || '').trim().toUpperCase() === resolvedCode
      );
      if (dupCode) {
        notify(`รหัส "${resolvedCode}" ซ้ำกับรายการ "${dupCode.name}"`, 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const whtNum = parseFloat(expenseCatForm.defaultWhtRate);
      const vatNum = parseFloat(expenseCatForm.defaultVatRate);
      const item: MasterExpenseCategory = {
        id: editingExpenseCat?.id || `expcat-${Date.now()}`,
        code: resolvedCode,
        name: cleanName,
        parentCategory: expenseCatForm.parentCategory.trim(),
        kind: targetKind,
        defaultWhtRate: Number.isNaN(whtNum) ? undefined : whtNum,
        defaultVatRate: Number.isNaN(vatNum) ? undefined : vatNum,
        aliases: editingExpenseCat?.aliases,
        notes: expenseCatForm.notes.trim() || undefined,
        needsReview: undefined,
        isActive: expenseCatForm.isActive,
        createdAt: editingExpenseCat?.createdAt || today,
        updatedAt: today
      };

      let res = await upsertMasterExpenseCategoryItem(item);
      let finalSavedCode = item.code;

      if (!res.success && isAutoMode && (res.conflict || ((res.error || '').includes('รหัส') && (res.error || '').includes('ซ้ำ')))) {
        const freshStore = await syncMasterDataFromWorkspace().catch(() => getMasterDataStore());
        const retryCode = generateNextExpenseCategoryCode(
          freshStore.expenseCategories || [],
          targetKind,
          resolvedCode ? [resolvedCode] : undefined
        );
        const retryRes = await upsertMasterExpenseCategoryItem({ ...item, code: retryCode });
        res = retryRes;
        if (retryRes.success) {
          finalSavedCode = retryCode;
          setExpenseCatForm(prev => ({ ...prev, code: retryCode }));
        }
      }

      if (!res.success) {
        notify(
          res.conflict
            ? 'รายการหมวดหมู่นี้ถูกแก้ไขโดยผู้ใช้อื่น ระบบซิงค์ข้อมูลล่าสุดให้แล้ว กรุณาตรวจสอบและกดบันทึกอีกครั้ง'
            : (res.error || 'บันทึกประเภทค่าใช้จ่ายไม่สำเร็จ'),
          'error'
        );
        return;
      }
      notify(`บันทึกประเภทค่าใช้จ่าย "${item.name}" (${finalSavedCode}) → [${item.parentCategory}] แล้ว`);
      setIsExpenseCatModalOpen(false);
    } catch (err: any) {
      notify(err?.message || 'เกิดข้อผิดพลาดในการบันทึกประเภทค่าใช้จ่าย', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmExpenseCatCsvImport = async (
    nextCategories: MasterExpenseCategory[],
    stats: ExpenseCategoryUpsertResult
  ): Promise<{ success: boolean; conflict?: boolean; error?: string }> => {
    const res = await batchUpsertMasterExpenseCategories(nextCategories);
    if (res.success) {
      notify(`นำเข้าประเภทรายจ่ายสำเร็จ: เพิ่มใหม่ ${stats.added} รายการ, อัปเดต ${stats.updated} รายการ`);
    }
    return res;
  };

  const handleDeleteExpenseCat = async (id: string) => {
    if (busyItemId === id) return;
    setBusyItemId(id);
    try {
      const res = await deleteMasterExpenseCategoryItem(id);
      notify(
        res.success ? 'ย้ายประเภทค่าใช้จ่ายไปยังถังขยะแล้ว' : (res.error || 'ลบรายการไม่สำเร็จ'),
        res.success ? 'success' : 'error'
      );
      if (res.success) {
        setSelectedExpenseCatIds(prev => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    } finally {
      setBusyItemId(null);
    }
  };

  const requestDeleteExpenseCat = (item: MasterExpenseCategory) => {
    setConfirmAction({
      title: 'ยืนยันการลบประเภทค่าใช้จ่ายย่อย',
      message: `ต้องการย้าย "${item.name}" (หมวดหลัก: ${item.parentCategory}) ไปยังถังขยะใช่หรือไม่?`,
      confirmLabel: 'ย้ายไปถังขยะ',
      tone: 'danger',
      onConfirm: () => handleDeleteExpenseCat(item.id)
    });
  };

  const requestBatchDeleteExpenseCats = () => {
    if (selectedExpenseCatIds.size === 0) return;
    const count = selectedExpenseCatIds.size;
    setConfirmAction({
      title: `ยืนยันลบประเภทค่าใช้จ่ายที่เลือก (${count} รายการ)`,
      message: `ต้องการย้ายประเภทค่าใช้จ่ายที่เลือกทั้ง ${count} รายการไปยังถังขยะใช่หรือไม่?`,
      confirmLabel: `ลบ ${count} รายการ`,
      tone: 'danger',
      onConfirm: async () => {
        setIsBulkDeleting(true);
        try {
          const res = await batchDeleteMasterExpenseCategories(Array.from(selectedExpenseCatIds));
          if (res.success) {
            setSelectedExpenseCatIds(new Set());
            notify(`ย้ายประเภทค่าใช้จ่าย ${count} รายการไปยังถังขยะแล้ว`);
          } else {
            notify(res.error || 'ลบประเภทค่าใช้จ่ายแบบกลุ่มไม่สำเร็จ', 'error');
          }
        } finally {
          setIsBulkDeleting(false);
        }
      }
    });
  };

  const requestBatchDeleteProjects = () => {
    if (selectedProjectIds.size === 0) return;
    const selectedList = masterData.projects.filter(p => selectedProjectIds.has(p.id));
    const blocked = selectedList.filter(p => countProjectReferences(p) > 0);
    if (blocked.length > 0) {
      notify(
        `ไม่สามารถลบแบบกลุ่มได้ เพราะโครงการ ${blocked.map(b => b.code).join(', ')} ยังมีใบเบิกหรือรายการบัญชีอ้างอิงอยู่`,
        'error'
      );
      return;
    }
    setConfirmAction({
      title: `ยืนยันลบโครงการที่เลือก (${selectedProjectIds.size} รายการ)`,
      message: `ต้องการย้ายโครงการที่เลือกทั้ง ${selectedProjectIds.size} โครงการไปยังถังขยะใช่หรือไม่?`,
      confirmLabel: `ลบ ${selectedProjectIds.size} โครงการ`,
      tone: 'danger',
      onConfirm: async () => {
        setIsBulkDeleting(true);
        try {
          const res = await batchDeleteMasterProjects(Array.from(selectedProjectIds));
          if (res.success) {
            setSelectedProjectIds(new Set());
            notify(`ย้ายโครงการ ${selectedList.length} รายการไปยังถังขยะแล้ว`);
          } else {
            notify(res.error || 'ลบโครงการแบบกลุ่มไม่สำเร็จ', 'error');
          }
        } finally {
          setIsBulkDeleting(false);
        }
      }
    });
  };

  const requestBatchDeleteBanks = () => {
    if (selectedBankIds.size === 0) return;
    const selectedList = masterData.bankAccounts.filter(b => selectedBankIds.has(b.id));
    const blocked = selectedList.filter(b => countBankReferences(b) > 0);
    if (blocked.length > 0) {
      notify(
        `ไม่สามารถลบแบบกลุ่มได้ เพราะบัญชี ${blocked.map(b => b.accountNumber || b.accountName).join(', ')} ยังมีใบเบิกหรือรายการบัญชีอ้างอิงอยู่`,
        'error'
      );
      return;
    }
    setConfirmAction({
      title: `ยืนยันลบบัญชีธนาคารที่เลือก (${selectedBankIds.size} รายการ)`,
      message: `ต้องการย้ายบัญชีธนาคารที่เลือกทั้ง ${selectedBankIds.size} บัญชีไปยังถังขยะใช่หรือไม่?`,
      confirmLabel: `ลบ ${selectedBankIds.size} บัญชี`,
      tone: 'danger',
      onConfirm: async () => {
        setIsBulkDeleting(true);
        try {
          const res = await batchDeleteMasterBankAccounts(Array.from(selectedBankIds));
          if (res.success) {
            setSelectedBankIds(new Set());
            notify(`ย้ายบัญชีธนาคาร ${selectedList.length} บัญชีไปยังถังขยะแล้ว`);
          } else {
            notify(res.error || 'ลบบัญชีธนาคารแบบกลุ่มไม่สำเร็จ', 'error');
          }
        } finally {
          setIsBulkDeleting(false);
        }
      }
    });
  };

  const requestBatchDeletePayees = () => {
    if (selectedPayeeIds.size === 0) return;
    const selectedList = masterData.payees.filter(p => selectedPayeeIds.has(p.id));
    const blocked = selectedList.filter(p => countPayeeReferences(p) > 0);
    if (blocked.length > 0) {
      notify(
        `ไม่สามารถลบแบบกลุ่มได้ เพราะคู่ค้า ${blocked.map(b => b.name).slice(0, 3).join(', ')}${blocked.length > 3 ? ` และอีก ${blocked.length - 3} ราย` : ''} ยังมีใบขอตั้งเบิกอ้างอิงอยู่`,
        'error'
      );
      return;
    }
    const count = selectedPayeeIds.size;
    setConfirmAction({
      title: `ยืนยันลบคู่ค้าที่เลือก (${count} รายการ)`,
      message: `ต้องการย้ายรายชื่อคู่ค้าที่เลือกทั้ง ${count} รายไปยังถังขยะใช่หรือไม่?`,
      confirmLabel: `ลบ ${count} รายการ`,
      tone: 'danger',
      onConfirm: async () => {
        setIsBulkDeleting(true);
        try {
          const res = await batchDeleteMasterPayees(Array.from(selectedPayeeIds));
          if (res.success) {
            setSelectedPayeeIds(new Set());
            notify(`ย้ายคู่ค้า ${count} รายการไปยังถังขยะแล้ว`);
          } else {
            notify(res.error || 'ลบคู่ค้าแบบกลุ่มไม่สำเร็จ', 'error');
          }
        } finally {
          setIsBulkDeleting(false);
        }
      }
    });
  };

  const handleExportActiveTabCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    let headers: string[] = [];
    let rows: string[][] = [];
    let fileName = `BTC_Master_${activeTab}_${new Date().toISOString().slice(0, 10)}.csv`;

    if (activeTab === 'companies') {
      headers = ['รหัสย่อ', 'ชื่อบริษัท (ไทย)', 'ชื่อบริษัท (อังกฤษ)', 'สาขา', 'เลขผู้เสียภาษี', 'โทรศัพท์', 'อีเมล', 'ที่อยู่', 'บริษัทหลัก'];
      rows = filteredCompanies.map(c => [
        esc(c.code), esc(c.name), esc(c.nameEn), esc(c.branch), esc(c.taxId),
        esc(c.phone), esc(c.email), esc(c.address), esc(c.isPrimary ? 'TRUE' : 'FALSE')
      ]);
    } else if (activeTab === 'projects') {
      headers = ['รหัสโครงการ', 'บริษัท', 'ชื่อโครงการ', 'งบประมาณ', 'กม.เริ่มต้น', 'กม.สิ้นสุด', 'วันที่เริ่ม', 'วันที่สิ้นสุด', 'สถานะ', 'สถานที่'];
      rows = filteredProjects.map(p => [
        esc(p.code), esc(p.companyCode), esc(p.name), esc(p.contractValue ?? ''),
        esc(p.startKm), esc(p.endKm), esc(p.startDate), esc(p.endDate), esc(p.status), esc(p.location)
      ]);
    } else if (activeTab === 'bank_accounts') {
      headers = ['บริษัท', 'ชื่อเรียกบัญชี', 'ธนาคาร', 'เลขที่บัญชี', 'ประเภทบัญชี', 'สาขา', 'ยอดคงเหลืออ้างอิง', 'วันเวลาอ้างอิง'];
      rows = filteredBankAccounts.map(b => [
        esc(b.companyCode),
        esc(b.accountName),
        esc(b.bankName),
        esc(b.accountNumber),
        esc(b.accountType),
        esc(b.branch),
        esc(b.snapshotBalance !== undefined ? b.snapshotBalance : ''),
        esc(b.snapshotAsOf)
      ]);
    } else if (activeTab === 'payees') {
      headers = ['รหัสคู่ค้า', 'ชื่อแสดงผล', 'ชื่อร้าน/ช่าง', 'ชื่อหน้าบัญชี', 'ธนาคาร', 'เลขที่บัญชี', 'สาขา', 'ประเภทบัญชี', 'เลขผู้เสียภาษี', 'ชื่อ 50 ทวิ', 'เบอร์โทร', 'หมวดหมู่', 'หมายเหตุ'];
      rows = filteredPayees.map(p => [
        esc(p.code), esc(p.name), esc(p.shopName), esc(p.accountHolderName),
        esc(p.bankName), esc(p.bankAccount), esc(p.bankBranch), esc(p.accountType),
        esc(p.taxId), esc(p.whtName), esc(p.phone), esc(p.category), esc(p.notes)
      ]);
    } else {
      headers = ['รหัส', 'ประเภทรายจ่าย', 'หมวดหมู่หลัก', 'ชนิด', 'WHT (%)', 'VAT (%)', 'หมายเหตุ'];
      rows = filteredExpenseCategories.map(e => [
        esc(e.code),
        esc(e.name),
        esc(e.parentCategory),
        esc(e.kind === 'boq' ? 'งาน BOQ' : e.kind === 'internal' ? 'งบดุล/คุมภายใน' : 'รายจ่ายดำเนินงาน'),
        esc(e.defaultWhtRate !== undefined ? Math.round(e.defaultWhtRate * 100) : 0),
        esc(e.defaultVatRate !== undefined ? Math.round(e.defaultVatRate * 100) : 7),
        esc(e.notes)
      ]);
    }

    const csvContent = '\uFEFF' + [headers.map(esc).join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    notify(`ส่งออก CSV (${rows.length} รายการ) เรียบร้อยแล้ว`);
  };

  // Filtered Lists
  const q = searchQuery.trim().toLowerCase();
  const primaryCompany = useMemo(
    () => masterData.companies.find(c => c.isPrimary) || masterData.companies[0] || null,
    [masterData.companies]
  );

  const filteredCompanies = useMemo(() => {
    if (!q) return masterData.companies;
    return masterData.companies.filter(
      c =>
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.taxId.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
    );
  }, [masterData.companies, q]);

  const filteredProjects = useMemo(() => {
    const list = masterData.projects.filter(p => {
      if (projStatusFilter !== 'all' && p.status !== projStatusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        (p.location || '').toLowerCase().includes(q) ||
        (p.startKm || '').toLowerCase().includes(q) ||
        (p.endKm || '').toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (projSort === 'code_desc') return (b.code || '').localeCompare(a.code || '', 'th');
      if (projSort === 'name_asc') return (a.name || '').localeCompare(b.name || '', 'th');
      if (projSort === 'updated_desc') return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      return (a.code || '').localeCompare(b.code || '', 'th');
    });
  }, [masterData.projects, q, projStatusFilter, projSort]);

  const projTotalPages = Math.max(1, Math.ceil(filteredProjects.length / projPageSize));
  const safeProjPage = Math.min(projPage, projTotalPages);
  const paginatedProjects = useMemo(() => {
    const start = (safeProjPage - 1) * projPageSize;
    return filteredProjects.slice(start, start + projPageSize);
  }, [filteredProjects, safeProjPage]);

  const [bankCompanyFilter, setBankCompanyFilter] = useState<string>('all');

  const filteredBankAccounts = useMemo(() => {
    const list = masterData.bankAccounts.filter(b => {
      const matchComp =
        bankCompanyFilter === 'all' ||
        (b.companyCode || '').trim().toUpperCase() === bankCompanyFilter.toUpperCase();
      if (!matchComp) return false;
      if (!q) return true;
      return (
        b.accountName.toLowerCase().includes(q) ||
        b.bankName.toLowerCase().includes(q) ||
        b.accountNumber.toLowerCase().includes(q) ||
        b.companyCode.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (bankSort === 'name_asc') return (a.accountName || '').localeCompare(b.accountName || '', 'th');
      if (bankSort === 'updated_desc') return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      return (a.companyCode || '').localeCompare(b.companyCode || '', 'th') || (a.accountName || '').localeCompare(b.accountName || '', 'th');
    });
  }, [masterData.bankAccounts, q, bankCompanyFilter, bankSort]);

  const bankTotalPages = Math.max(1, Math.ceil(filteredBankAccounts.length / bankPageSize));
  const safeBankPage = Math.min(bankPage, bankTotalPages);
  const paginatedBankAccounts = useMemo(() => {
    const start = (safeBankPage - 1) * bankPageSize;
    return filteredBankAccounts.slice(start, start + bankPageSize);
  }, [filteredBankAccounts, safeBankPage]);

  const payeeFilterStats = useMemo(() => {
    const all = masterData.payees.length;
    const mismatched = masterData.payees.filter(p => Boolean(p.shopName)).length;
    const withBank = masterData.payees.filter(p => Boolean(p.bankAccount && p.bankAccount.trim())).length;
    const noBank = all - withBank;
    return { all, mismatched, withBank, noBank };
  }, [masterData.payees]);

  const filteredPayees = useMemo(() => {
    const list = masterData.payees.filter(p => {
      if (payeeFilter === 'mismatched' && !p.shopName) return false;
      if (payeeFilter === 'with_bank' && !(p.bankAccount && p.bankAccount.trim())) return false;
      if (payeeFilter === 'no_bank' && p.bankAccount && p.bankAccount.trim()) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.code || '').toLowerCase().includes(q) ||
        (p.accountHolderName || '').toLowerCase().includes(q) ||
        (p.shopName || '').toLowerCase().includes(q) ||
        (p.whtName || '').toLowerCase().includes(q) ||
        (p.bankAccount || '').toLowerCase().includes(q) ||
        (p.bankName || '').toLowerCase().includes(q) ||
        (p.taxId || '').toLowerCase().includes(q) ||
        (p.notes || '').toLowerCase().includes(q) ||
        (p.phone || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (payeeSort === 'code_asc') return (a.code || 'zzz').localeCompare(b.code || 'zzz', 'th');
      if (payeeSort === 'name_desc') return (b.name || '').localeCompare(a.name || '', 'th');
      if (payeeSort === 'updated_desc') return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      return (a.name || '').localeCompare(b.name || '', 'th');
    });
  }, [masterData.payees, q, payeeFilter, payeeSort]);

  const payeeTotalPages = Math.max(1, Math.ceil(filteredPayees.length / payeePageSize));
  const safePayeePage = Math.min(payeePage, payeeTotalPages);
  const paginatedPayees = useMemo(() => {
    const start = (safePayeePage - 1) * payeePageSize;
    return filteredPayees.slice(start, start + payeePageSize);
  }, [filteredPayees, safePayeePage]);

  const expenseCategoryStats = useMemo(() => {
    const all = masterData.expenseCategories || [];
    return {
      total: all.length,
      expense: all.filter(e => e.kind === 'expense').length,
      boq: all.filter(e => e.kind === 'boq').length,
      internal: all.filter(e => e.kind === 'internal').length,
      review: all.filter(e => e.needsReview === true).length
    };
  }, [masterData.expenseCategories]);

  const filteredExpenseCategories = useMemo(() => {
    const all = masterData.expenseCategories || [];
    const list = all.filter(item => {
      if (expCatKindFilter === 'review') {
        if (item.needsReview !== true) return false;
      } else if (expCatKindFilter !== 'all' && item.kind !== expCatKindFilter) {
        return false;
      }
      if (expCatParentFilter !== 'all' && item.parentCategory !== expCatParentFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.code || '').toLowerCase().includes(q) ||
        item.parentCategory.toLowerCase().includes(q) ||
        (item.notes || '').toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (expCatSort === 'name_asc') return a.name.localeCompare(b.name, 'th');
      if (expCatSort === 'code_asc') return (a.code || '').localeCompare(b.code || '', 'th');
      if (expCatSort === 'updated_desc') return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      return a.parentCategory.localeCompare(b.parentCategory, 'th') || a.name.localeCompare(b.name, 'th');
    });
  }, [masterData.expenseCategories, q, expCatKindFilter, expCatParentFilter, expCatSort]);

  const expCatTotalPages = Math.max(1, Math.ceil(filteredExpenseCategories.length / expCatPageSize));
  const safeExpCatPage = Math.min(expCatPage, expCatTotalPages);
  const paginatedExpenseCategories = useMemo(() => {
    const start = (safeExpCatPage - 1) * expCatPageSize;
    return filteredExpenseCategories.slice(start, start + expCatPageSize);
  }, [filteredExpenseCategories, safeExpCatPage]);

  const renderTableActionToolbar = () => (
    <div className="px-4 py-3 border-b border-slate-200 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
      <div className="relative w-full lg:w-64">
        <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={e => {
            setSearchQuery(e.target.value);
            setProjPage(1);
            setBankPage(1);
            setPayeePage(1);
            setExpCatPage(1);
          }}
          placeholder="ค้นหาข้อมูลหลัก..."
          aria-label="ค้นหาข้อมูลหลัก"
          className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50/70 focus:bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 transition-colors"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setProjPage(1);
              setBankPage(1);
              setPayeePage(1);
              setExpCatPage(1);
            }}
            aria-label="ล้างคำค้นหา"
            className="p-0.5 text-slate-500 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
            title="ล้างคำค้นหา"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleExportActiveTabCsv}
          className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          title="ส่งออกข้อมูลในแท็บนี้เป็นไฟล์ CSV"
        >
          <Download className="w-3.5 h-3.5 text-slate-500" />
          <span>Export CSV</span>
        </button>

        {onOpenTrashAudit && activeTab !== 'companies' && activeTab !== 'payees' && (
          <button
            type="button"
            onClick={() => onOpenTrashAudit('trash')}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            title="ดูถังขยะ กู้คืนข้อมูล และประวัติการแก้ไข (Audit Log)"
          >
            <History className="w-3.5 h-3.5 text-amber-600" />
            <span>ถังขยะ &amp; ประวัติ</span>
          </button>
        )}

        {canEdit && activeTab === 'projects' && (
          <button
            type="button"
            onClick={() => setIsProjectCsvModalOpen(true)}
            className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-[#005aa9] border border-blue-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>นำเข้า CSV โครงการ</span>
          </button>
        )}

        {canEdit && activeTab === 'bank_accounts' && (
          <button
            type="button"
            onClick={() => setIsBankCsvModalOpen(true)}
            className="px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>นำเข้า CSV บัญชีธนาคาร</span>
          </button>
        )}

        {canEditCurrentTab && activeTab === 'payees' && (
          <button
            type="button"
            onClick={() => setIsPayeeCsvModalOpen(true)}
            className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>นำเข้า CSV คู่ค้า</span>
          </button>
        )}

        {canEdit && activeTab === 'expense_categories' && (
          <button
            type="button"
            onClick={() => setIsExpenseCatCsvModalOpen(true)}
            className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>นำเข้า CSV ประเภทรายจ่าย</span>
          </button>
        )}

        {canEditCurrentTab && (
          <button
            type="button"
            onClick={() => {
              if (activeTab === 'companies') openCompanyModal();
              else if (activeTab === 'projects') openProjectModal();
              else if (activeTab === 'bank_accounts') openBankModal();
              else if (activeTab === 'payees') openPayeeModal();
              else openExpenseCatModal();
            }}
            className="px-3.5 py-1.5 bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              {activeTab === 'companies' && 'เพิ่มบริษัท / กิจการร่วมค้า'}
              {activeTab === 'projects' && 'เพิ่มโครงการหลัก'}
              {activeTab === 'bank_accounts' && 'เพิ่มบัญชีธนาคาร'}
              {activeTab === 'payees' && 'เพิ่มคู่ค้า / ผู้รับเงิน'}
              {activeTab === 'expense_categories' && 'เพิ่มประเภทรายจ่ายย่อย'}
            </span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Inline Feedback Notice */}
      {localNotice && (
        <div
          className={`p-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            localNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {localNotice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{localNotice.text}</span>
        </div>
      )}

      {(activeTab === 'companies' || activeTab === 'payees') && (
        <section className="flex flex-col gap-3 rounded-xl border border-orange-200 bg-orange-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">ทะเบียนกลางที่ใช้ร่วมกันทั้งระบบ</h2>
            <p className="mt-1 text-xs text-slate-700">
              แก้ไขบริษัทและคู่ค้าจากศูนย์ข้อมูลหลักร่วม เพื่อให้ข้อมูลจัดซื้อและการเงินตรงกัน
            </p>
          </div>
          {onOpenSharedMasterData && (
            <button
              type="button"
              onClick={onOpenSharedMasterData}
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-orange-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2"
            >
              เปิดศูนย์ข้อมูลหลักร่วม
            </button>
          )}
        </section>
      )}

      {!hideCategoryTabs && (
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs overflow-x-auto w-fit max-w-full">
        {visibleTabs.includes('companies') && (
        <button
          type="button"
          onClick={() => setActiveTab('companies')}
          className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'companies'
              ? 'bg-white text-slate-900 shadow-2xs font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>บริษัทและบริษัทในเครือ</span>
        </button>
        )}

        {visibleTabs.includes('projects') && (
        <button
          type="button"
          onClick={() => setActiveTab('projects')}
          className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'projects'
              ? 'bg-white text-slate-900 shadow-2xs font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FolderKanban className="w-3.5 h-3.5" />
          <span>โครงการหลัก</span>
        </button>
        )}

        {visibleTabs.includes('bank_accounts') && (
        <button
          type="button"
          onClick={() => setActiveTab('bank_accounts')}
          className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'bank_accounts'
              ? 'bg-white text-slate-900 shadow-2xs font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Landmark className="w-3.5 h-3.5" />
          <span>บัญชีธนาคาร</span>
        </button>
        )}

        {visibleTabs.includes('payees') && (
        <button
          type="button"
          onClick={() => setActiveTab('payees')}
          className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'payees'
              ? 'bg-white text-slate-900 shadow-2xs font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>คู่ค้าและผู้รับเหมา</span>
        </button>
        )}

        {visibleTabs.includes('expense_categories') && (
        <button
          type="button"
          onClick={() => setActiveTab('expense_categories')}
          className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'expense_categories'
              ? 'bg-white text-slate-900 shadow-2xs font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Tags className="w-3.5 h-3.5" />
          <span>หมวดหมู่ &amp; ประเภทรายจ่าย</span>
        </button>
        )}
      </div>
      )}

      {/* TAB 1: COMPANIES & BILL LETTERHEAD */}
      {activeTab === 'companies' && (
        <div className="space-y-4">
          {/* Live Letterhead Preview */}
          {primaryCompany && (
          <div className="bg-white rounded-xl border border-slate-200/90 p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  ตัวอย่างหัวบิลมาตรฐานที่ใช้แสดงผลจริงทั้งระบบ ({primaryCompany.code})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  ข้อมูลนี้เชื่อมต่ออัตโนมัติไปยังใบขอตั้งเบิก (DBM), ใบสำคัญจ่าย (PV), 50 ทวิ, รายงานการเงิน และหน้าแบบฟอร์มเอกสาร
                </p>
              </div>
            </div>

            {(() => {
              const primaryTheme = getCompanyThemePreset(primaryCompany.themeColor, primaryCompany.code);
              return (
            <div className={`p-4 rounded-lg border border-slate-300 ${primaryTheme.borderAccentClass} bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
              <div className="flex items-start gap-3.5 min-w-0">
                {primaryCompany.logoUrl ? (
                  <img
                    src={primaryCompany.logoUrl}
                    alt={primaryCompany.name}
                    referrerPolicy="no-referrer"
                    className="h-14 w-auto max-w-[140px] object-contain shrink-0"
                    onError={e => {
                      const img = e.currentTarget;
                      if (img.src !== window.location.origin + LOCAL_BTC_LOGO_PATH) {
                        img.src = LOCAL_BTC_LOGO_PATH;
                      } else {
                        img.style.display = 'none';
                      }
                    }}
                  />
                ) : (
                  <div className="w-14 h-14 rounded-lg bg-[#005aa9] text-white font-bold flex items-center justify-center text-sm shrink-0">
                    {primaryCompany.code}
                  </div>
                )}
                <div className="space-y-0.5 min-w-0">
                  <h3 className="text-base font-bold text-slate-900">
                    {primaryCompany.name}
                  </h3>
                  {primaryCompany.nameEn && (
                    <p className="text-[11px] font-medium text-slate-600">
                      {primaryCompany.nameEn}
                    </p>
                  )}
                  <p className="text-xs text-slate-700">
                    ที่อยู่ {primaryCompany.address}
                  </p>
                  <p className="text-xs text-slate-600 font-mono tabular-nums">
                    เลขประจำตัวผู้เสียภาษี {primaryCompany.taxId} ({primaryCompany.branch || 'สำนักงานใหญ่'}) · โทร. {primaryCompany.phone}
                    {primaryCompany.email ? ` · E-Mail. ${primaryCompany.email}` : ''}
                  </p>
                </div>
              </div>
              {canEditCurrentTab && (
                <button
                  type="button"
                  onClick={() => openCompanyModal(primaryCompany)}
                  className="px-3 py-1.5 text-xs font-medium text-[#005aa9] hover:bg-blue-50 border border-blue-200 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>แก้ไขบริษัทหลัก</span>
                </button>
              )}
            </div>
              );
            })()}
          </div>
          )}

          {/* Companies Directory Table */}
          <div className="bg-white rounded-xl border border-slate-200/90 overflow-hidden">
            {renderTableActionToolbar()}
            {filteredCompanies.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Building2 className="w-8 h-8 text-slate-300 mx-auto" />
                <h3 className="text-sm font-semibold text-slate-800">
                  {masterData.companies.length === 0
                    ? 'ยังไม่มีข้อมูลบริษัทในฐานข้อมูลหลัก'
                    : 'ไม่พบบริษัทที่ตรงกับคำค้นหา'}
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {masterData.companies.length === 0
                    ? 'เพิ่มข้อมูลบริษัทหรือกิจการร่วมค้าของคุณเพื่อใช้เป็นหัวบิลมาตรฐานในใบขอตั้งเบิก (DBM), ใบสำคัญจ่าย (PV) และรายงานต่างๆ'
                    : 'ลองเปลี่ยนคำค้นหาหรือล้างตัวกรองเพื่อแสดงรายชื่อบริษัททั้งหมด'}
                </p>
                {masterData.companies.length === 0 && canEditCurrentTab ? (
                  <button
                    type="button"
                    onClick={() => openCompanyModal()}
                    className="mt-2 px-4 py-2 bg-[#005aa9] hover:bg-[#004887] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มบริษัทแรก</span>
                  </button>
                ) : searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="mt-2 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>ล้างคำค้นหา</span>
                  </button>
                ) : null}
              </div>
            ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4">โลโก้ & รหัส</th>
                    <th className="py-2.5 px-4">ชื่อนิติบุคคล / บริษัท</th>
                    <th className="py-2.5 px-4">เลขผู้เสียภาษี & สาขา</th>
                    <th className="py-2.5 px-4">ที่อยู่ & ติดต่อ</th>
                    <th className="py-2.5 px-4 text-right">จัดการ</th>
                  </tr>
                </thead>
                    <tbody className="divide-y divide-slate-100">
                  {filteredCompanies.map(comp => {
                    const compTheme = getCompanyThemePreset(comp.themeColor, comp.code);
                    return (
                    <tr key={comp.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 align-top">
                        <div className="flex items-center gap-2.5">
                          <span className={`w-1.5 h-10 rounded-full shrink-0 ${compTheme.topBarBgClass}`} title={compTheme.label} />
                          {comp.logoUrl ? (
                            <img
                              src={comp.logoUrl}
                              alt={comp.code}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 object-contain rounded border border-slate-200 bg-white p-0.5 shrink-0"
                            />
                          ) : (
                            <div className={`w-10 h-10 rounded ${compTheme.topBarBgClass} text-white font-bold flex items-center justify-center text-xs shrink-0`}>
                              {comp.code.slice(0, 4)}
                            </div>
                          )}
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className={`px-1.5 py-0.5 rounded font-mono font-bold text-[11px] ${compTheme.badgeClass}`}>
                                {comp.code}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {comp.isPrimary ? 'บริษัทหลัก (หัวบิลเริ่มต้น)' : comp.isActive ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="font-semibold text-slate-900">{comp.name}</div>
                        {comp.nameEn && <div className="text-[11px] text-slate-500">{comp.nameEn}</div>}
                      </td>
                      <td className="py-3 px-4 align-top font-mono tabular-nums text-slate-700">
                        <div>{comp.taxId || '-'}</div>
                        <div className="font-sans text-[11px] text-slate-500">{comp.branch || 'สำนักงานใหญ่'}</div>
                        {(!isValidThaiTaxId(comp.taxId) || !comp.address.trim()) && (
                          <div className="font-sans text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 inline-block mt-1">
                            รอเติม Tax ID 13 หลัก/ที่อยู่
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top text-slate-600">
                        <div>{comp.address || '-'}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                          โทร. {comp.phone || '-'}{comp.email ? ` · ${comp.email}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        {canEditCurrentTab && (
                          <div className="inline-flex items-center gap-1">
                            {!comp.isPrimary && (
                              <button
                                type="button"
                                disabled={busyItemId === comp.id}
                                onClick={() => requestSetPrimaryCompany(comp)}
                                aria-label={`ตั้ง ${comp.code} เป็นบริษัทหลัก`}
                                className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg cursor-pointer disabled:opacity-40"
                                title="ตั้งเป็นบริษัทหลัก"
                              >
                                <Star className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyItemId === comp.id}
                              onClick={() => openCompanyModal(comp)}
                              aria-label={`แก้ไขบริษัท ${comp.code}`}
                              className="p-1.5 text-slate-500 hover:text-[#005aa9] hover:bg-blue-50 rounded-lg cursor-pointer disabled:opacity-40"
                              title="แก้ไข"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busyItemId === comp.id}
                              onClick={() => requestDeleteCompany(comp)}
                              aria-label={`ลบบริษัท ${comp.code}`}
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer disabled:opacity-40"
                              title="ลบ"
                            >
                              {busyItemId === comp.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MASTER PROJECTS */}
      {activeTab === 'projects' && (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-slate-200/90 overflow-hidden">
          {renderTableActionToolbar()}
          {masterData.projects.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/50 border-b border-slate-200 px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {(
                  [
                    { key: 'all', label: 'ทั้งหมด' },
                    { key: 'active', label: 'กำลังดำเนินการ' },
                    { key: 'paused', label: 'พักชั่วคราว' },
                    { key: 'completed', label: 'ปิดโครงการ' }
                  ] as const
                ).map(item => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => { setProjStatusFilter(item.key); setProjPage(1); }}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      projStatusFilter === item.key
                        ? 'bg-[#005aa9] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                {canEdit && selectedProjectIds.size > 0 && (
                  <button
                    type="button"
                    disabled={isBulkDeleting}
                    onClick={requestBatchDeleteProjects}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>ลบที่เลือก ({selectedProjectIds.size})</span>
                  </button>
                )}
                <div className="flex items-center gap-1 text-slate-600">
                  <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
                  <div className="relative">
                    <select
                      value={projSort}
                      onChange={e => { setProjSort(e.target.value as any); setProjPage(1); }}
                      aria-label="เรียงลำดับโครงการ"
                      className="appearance-none pl-2.5 pr-7 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-medium cursor-pointer"
                    >
                      <option value="code_asc">เรียง: รหัส A-Z</option>
                      <option value="code_desc">เรียง: รหัส Z-A</option>
                      <option value="name_asc">เรียง: ชื่อโครงการ ก-ฮ</option>
                      <option value="updated_desc">เรียง: อัปเดตล่าสุด</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>
            </div>
          )}

          {filteredProjects.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <FolderKanban className="w-8 h-8 text-slate-300 mx-auto" />
              <h3 className="text-sm font-semibold text-slate-800">
                {masterData.projects.length === 0 ? 'ยังไม่มีโครงการหลักในระบบ' : 'ไม่พบโครงการที่ตรงกับเงื่อนไข'}
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                เพิ่มรายชื่อโครงการก่อสร้างไว้ที่นี่ เพื่อให้เลือกใช้ได้ทันทีในหน้าใบขอตั้งเบิก (DBM) และสมุดรายรับ-รายจ่าย (GL)
              </p>
              {canEdit && masterData.projects.length === 0 && (
                <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsProjectCsvModalOpen(true)}
                    className="px-4 py-2 bg-blue-50 hover:bg-blue-100 text-[#005aa9] border border-blue-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>นำเข้า CSV โครงการ (ไฟล์บัญชี)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openProjectModal()}
                    className="px-4 py-2 bg-[#005aa9] hover:bg-[#004887] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มโครงการแรก</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    {canEdit && (
                      <th className="py-2.5 px-3 w-8 text-center">
                        <input
                          type="checkbox"
                          checked={paginatedProjects.length > 0 && paginatedProjects.every(p => selectedProjectIds.has(p.id))}
                          onChange={e => {
                            const next = new Set(selectedProjectIds);
                            if (e.target.checked) paginatedProjects.forEach(p => next.add(p.id));
                            else paginatedProjects.forEach(p => next.delete(p.id));
                            setSelectedProjectIds(next);
                          }}
                          className="rounded text-[#005aa9] cursor-pointer"
                        />
                      </th>
                    )}
                    <th className="py-2.5 px-3 whitespace-nowrap">รหัสโครงการ (ชื่อย่อ)</th>
                    <th className="py-2.5 px-3 min-w-[220px]">ชื่อโครงการเต็ม</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">งบประมาณรวม (บาท)</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">จุดเริ่มต้น – สิ้นสุด (กม.)</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">วันที่เริ่มต้น – สิ้นสุด</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">สถานะ</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedProjects.map(proj => {
                    const durationDays = computeProjectDurationDays(proj.startDate, proj.endDate);
                    const refCount = countProjectReferences(proj);
                    return (
                      <tr key={proj.id} className={`hover:bg-slate-50/70 ${selectedProjectIds.has(proj.id) ? 'bg-blue-50/40' : ''}`}>
                        {canEdit && (
                          <td className="py-2.5 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={selectedProjectIds.has(proj.id)}
                              onChange={e => {
                                const next = new Set(selectedProjectIds);
                                if (e.target.checked) next.add(proj.id);
                                else next.delete(proj.id);
                                setSelectedProjectIds(next);
                              }}
                              className="rounded text-[#005aa9] cursor-pointer"
                            />
                          </td>
                        )}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="inline-block px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono font-bold text-slate-800">
                            {proj.code || '-'}
                          </span>
                          <span className="block text-[11px] font-mono text-slate-500 mt-0.5">
                            {proj.companyCode}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{proj.name}</div>
                          {proj.location && (
                            <div className="text-[11px] text-slate-500 mt-0.5">{proj.location}</div>
                          )}
                          {(proj.updatedAt || proj.updatedBy || refCount > 0) && (
                            <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap gap-2">
                              {refCount > 0 && <span className="text-blue-600 font-medium">อ้างอิงในเอกสาร {refCount} รายการ</span>}
                              {proj.updatedAt && <span>อัปเดต {proj.updatedAt.slice(0, 10)}{proj.updatedBy ? ` (${proj.updatedBy})` : ''}</span>}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {proj.contractValue ? proj.contractValue.toLocaleString('th-TH', { minimumFractionDigits: 2 }) : '-'}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                          {formatProjectKmRange(proj.startKm, proj.endKm)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-mono text-slate-700">
                            {proj.startDate || proj.endDate
                              ? `${formatThaiShortDate(proj.startDate)} – ${formatThaiShortDate(proj.endDate)}`
                              : '-'}
                          </div>
                          {durationDays !== null && (
                            <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                              ระยะเวลา {durationDays.toLocaleString('th-TH')} วัน
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                              proj.status === 'active'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : proj.status === 'completed'
                                  ? 'bg-slate-100 text-slate-700 border border-slate-200'
                                  : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {proj.status === 'active' ? 'กำลังดำเนินการ' : proj.status === 'completed' ? 'ปิดโครงการ' : 'พักชั่วคราว'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {canEdit && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busyItemId === proj.id}
                                onClick={() => openProjectModal(proj)}
                                aria-label={`แก้ไขโครงการ ${proj.code}`}
                                className="p-1.5 text-slate-500 hover:text-[#005aa9] hover:bg-blue-50 rounded-lg cursor-pointer disabled:opacity-40"
                                title="แก้ไขโครงการ"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={busyItemId === proj.id}
                                onClick={() => requestDeleteProject(proj)}
                                aria-label={`ลบโครงการ ${proj.code}`}
                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer disabled:opacity-40"
                                title="ลบโครงการ"
                              >
                                {busyItemId === proj.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {projTotalPages > 1 && (
              <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-[11px] text-slate-600">
                <span>หน้า {safeProjPage} / {projTotalPages}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safeProjPage <= 1}
                    onClick={() => setProjPage(p => Math.max(1, p - 1))}
                    className="p-1.5 bg-white border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={safeProjPage >= projTotalPages}
                    onClick={() => setProjPage(p => Math.min(projTotalPages, p + 1))}
                    className="p-1.5 bg-white border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
            </>
          )}
          </div>
        </div>
      )}

      {/* TAB 3: MASTER BANK ACCOUNTS */}
      {activeTab === 'bank_accounts' && (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-slate-200/90 overflow-hidden">
          {renderTableActionToolbar()}
          {/* Per-Company Bank Coverage Strip */}
          <div className="bg-slate-50/50 border-b border-slate-200 px-4 py-2.5 flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => { setBankCompanyFilter('all'); setBankPage(1); }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                  bankCompanyFilter === 'all'
                    ? 'bg-[#005aa9] text-white border-[#005aa9]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                ทุกบริษัท
              </button>
              {masterData.companies
                .filter(c => c.isActive !== false)
                .map(c => {
                  const count = getBankAccountsForCompany(masterData.bankAccounts, c.code).length;
                  const cTheme = getCompanyThemePreset(c.themeColor, c.code);
                  const isActiveFilter = bankCompanyFilter.toUpperCase() === c.code.toUpperCase();
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => { setBankCompanyFilter(isActiveFilter ? 'all' : c.code); setBankPage(1); }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer flex items-center gap-1.5 transition-colors ${
                        isActiveFilter
                          ? 'bg-[#005aa9] text-white border-[#005aa9]'
                          : count === 0
                            ? 'bg-amber-50 text-amber-800 border-amber-300'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span className={`px-1 rounded text-[11px] font-mono font-bold ${cTheme.badgeClass}`}>
                        {c.code}
                      </span>
                      {count === 0 && <span>ยังไม่มีบัญชี (จ่ายไม่ได้)</span>}
                    </button>
                  );
                })}
              {(() => {
                const knownCodes = new Set(
                  masterData.companies.map(c => (c.code || '').trim().toUpperCase()).filter(Boolean)
                );
                const extraCodes = Array.from(
                  new Set(
                    masterData.bankAccounts
                      .map(b => (b.companyCode || '').trim().toUpperCase())
                      .filter(code => code && !knownCodes.has(code))
                  )
                );
                return extraCodes.map(code => {
                  const cTheme = getCompanyThemePreset(undefined, code);
                  const isActiveFilter = bankCompanyFilter.toUpperCase() === code;
                  return (
                    <button
                      key={`unreg-${code}`}
                      type="button"
                      onClick={() => { setBankCompanyFilter(isActiveFilter ? 'all' : code); setBankPage(1); }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer flex items-center gap-1.5 transition-colors ${
                        isActiveFilter
                          ? 'bg-[#005aa9] text-white border-[#005aa9]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                      title={`พบบัญชีของ "${code}" แต่ยังไม่ได้เพิ่มข้อมูลบริษัท & หัวบิล`}
                    >
                      <span className={`px-1 rounded text-[11px] font-mono font-bold ${cTheme.badgeClass}`}>
                        {code}
                      </span>
                    </button>
                  );
                });
              })()}
            </div>
            <div className="flex items-center gap-2">
              {canEdit && selectedBankIds.size > 0 && (
                <button
                  type="button"
                  disabled={isBulkDeleting}
                  onClick={requestBatchDeleteBanks}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>ลบที่เลือก ({selectedBankIds.size})</span>
                </button>
              )}
              <div className="flex items-center gap-1 text-[11px] text-slate-600">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
                <div className="relative">
                  <select
                    value={bankSort}
                    onChange={e => { setBankSort(e.target.value as any); setBankPage(1); }}
                    aria-label="เรียงลำดับบัญชีธนาคาร"
                    className="appearance-none pl-2.5 pr-7 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-medium cursor-pointer"
                  >
                    <option value="company_asc">เรียง: บริษัท</option>
                    <option value="name_asc">เรียง: ชื่อบัญชี ก-ฮ</option>
                    <option value="updated_desc">เรียง: อัปเดตล่าสุด</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                </div>
              </div>
            </div>
          </div>

          {filteredBankAccounts.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Landmark className="w-8 h-8 text-slate-300 mx-auto" />
              <h3 className="text-sm font-semibold text-slate-800">ยังไม่มีบัญชีธนาคารในข้อมูลหลัก</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                เพิ่มบัญชีธนาคารหรือนำเข้าไฟล์ CSV สรุปบัญชีของฝ่ายบัญชี เพื่อให้เลือกตัดจ่ายในใบสำคัญจ่าย (PV) และสมุดรายวัน (GL) ได้ทันที
              </p>
              {canEdit && (
                <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsBankCsvModalOpen(true)}
                    className="px-4 py-2 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>นำเข้า CSV บัญชีธนาคาร (Bank Summary)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openBankModal()}
                    className="px-4 py-2 bg-[#005aa9] hover:bg-[#004887] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มบัญชีธนาคารแรก</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    {canEdit && (
                      <th className="py-2.5 px-3 w-8 text-center">
                        <input
                          type="checkbox"
                          checked={paginatedBankAccounts.length > 0 && paginatedBankAccounts.every(b => selectedBankIds.has(b.id))}
                          onChange={e => {
                            const next = new Set(selectedBankIds);
                            if (e.target.checked) paginatedBankAccounts.forEach(b => next.add(b.id));
                            else paginatedBankAccounts.forEach(b => next.delete(b.id));
                            setSelectedBankIds(next);
                          }}
                          className="rounded text-[#005aa9] cursor-pointer"
                        />
                      </th>
                    )}
                    <th className="py-2.5 px-4">ชื่อบัญชีที่ใช้ในระบบ</th>
                    <th className="py-2.5 px-4">ธนาคาร</th>
                    <th className="py-2.5 px-4">เลขที่บัญชี</th>
                    <th className="py-2.5 px-4">ประเภท</th>
                    <th className="py-2.5 px-4">บริษัท</th>
                    <th className="py-2.5 px-4 text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedBankAccounts.map(bank => {
                    const bankCompTheme = resolveCompanyThemeForValue(bank.companyCode);
                    return (
                    <tr key={bank.id} className={`hover:bg-slate-50/70 ${selectedBankIds.has(bank.id) ? 'bg-blue-50/40' : ''}`}>
                      {canEdit && (
                        <td className="py-2.5 px-3 text-center align-top">
                          <input
                            type="checkbox"
                            checked={selectedBankIds.has(bank.id)}
                            onChange={e => {
                              const next = new Set(selectedBankIds);
                              if (e.target.checked) next.add(bank.id);
                              else next.delete(bank.id);
                              setSelectedBankIds(next);
                            }}
                            className="rounded text-[#005aa9] cursor-pointer mt-0.5"
                          />
                        </td>
                      )}
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`font-semibold ${bank.isActive === false ? 'text-slate-500 line-through' : 'text-slate-900'}`}>
                            {bank.accountName}
                          </span>
                          {bank.isActive === false && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-semibold text-[11px]">
                              ปิดใช้งาน
                            </span>
                          )}
                        </div>
                        {bank.snapshotBalance !== undefined && (
                          <div className="text-[11px] text-sky-700 font-mono mt-0.5">
                            ยอดอ้างอิงไฟล์สรุป: {formatCurrency(bank.snapshotBalance)}
                            {bank.snapshotAsOf ? ` (${bank.snapshotAsOf})` : ''}
                          </div>
                        )}
                        {bank.updatedAt && (
                          <div className="text-[11px] text-slate-500">อัปเดต {bank.updatedAt.slice(0, 10)}{bank.updatedBy ? ` (${bank.updatedBy})` : ''}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">{bank.bankName}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-800">{bank.accountNumber || '-'}</td>
                      <td className="py-2.5 px-4 text-slate-600">{bank.accountType}</td>
                      <td className="py-2.5 px-4">
                        <span className={`inline-block px-2 py-0.5 rounded font-mono font-bold text-[11px] ${bankCompTheme.badgeClass}`}>
                          {bank.companyCode}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {canEdit && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busyItemId === bank.id}
                              onClick={() => openBankModal(bank)}
                              aria-label={`แก้ไขบัญชี ${bank.accountName}`}
                              className="p-1.5 text-slate-500 hover:text-[#005aa9] hover:bg-blue-50 rounded-lg cursor-pointer disabled:opacity-40"
                              title="แก้ไขบัญชีธนาคาร"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busyItemId === bank.id}
                              onClick={() => requestDeleteBank(bank)}
                              aria-label={`ลบบัญชี ${bank.accountName}`}
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer disabled:opacity-40"
                              title="ลบบัญชีธนาคาร"
                            >
                              {busyItemId === bank.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {bankTotalPages > 1 && (
              <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-[11px] text-slate-600">
                <span>หน้า {safeBankPage} / {bankTotalPages}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safeBankPage <= 1}
                    onClick={() => setBankPage(p => Math.max(1, p - 1))}
                    className="p-1.5 bg-white border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={safeBankPage >= bankTotalPages}
                    onClick={() => setBankPage(p => Math.min(bankTotalPages, p + 1))}
                    className="p-1.5 bg-white border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
            </>
          )}
          </div>
        </div>
      )}

      {/* TAB 4: MASTER PAYEES */}
      {activeTab === 'payees' && (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-slate-200/90 overflow-hidden">
          {renderTableActionToolbar()}
          {masterData.payees.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/50 border-b border-slate-200 px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => { setPayeeFilter('all'); setPayeePage(1); }}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    payeeFilter === 'all'
                      ? 'bg-[#005aa9] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  ทั้งหมด
                </button>
                <button
                  type="button"
                  onClick={() => { setPayeeFilter('mismatched'); setPayeePage(1); }}
                  className={`px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1 cursor-pointer ${
                    payeeFilter === 'mismatched'
                      ? 'bg-amber-600 text-white'
                      : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  <ArrowRightLeft className="w-3 h-3" />
                  <span>ชื่อร้านไม่ตรงหน้าบัญชี</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setPayeeFilter('with_bank'); setPayeePage(1); }}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    payeeFilter === 'with_bank'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                  }`}
                >
                  มีเลขบัญชีแล้ว
                </button>
                <button
                  type="button"
                  onClick={() => { setPayeeFilter('no_bank'); setPayeePage(1); }}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    payeeFilter === 'no_bank'
                      ? 'bg-slate-700 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  ยังไม่มีเลขบัญชี
                </button>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                {canEditCurrentTab && selectedPayeeIds.size > 0 && (
                  <button
                    type="button"
                    disabled={isBulkDeleting}
                    onClick={requestBatchDeletePayees}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>ลบที่เลือก ({selectedPayeeIds.size})</span>
                  </button>
                )}
                <div className="flex items-center gap-1 text-slate-600">
                  <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
                  <div className="relative">
                    <select
                      value={payeeSort}
                      onChange={e => { setPayeeSort(e.target.value as any); setPayeePage(1); }}
                      aria-label="เรียงลำดับคู่ค้า"
                      className="appearance-none pl-2.5 pr-7 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-medium cursor-pointer"
                    >
                      <option value="name_asc">เรียง: ชื่อ ก-ฮ</option>
                      <option value="name_desc">เรียง: ชื่อ ฮ-ก</option>
                      <option value="code_asc">เรียง: รหัส</option>
                      <option value="updated_desc">เรียง: อัปเดตล่าสุด</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>
            </div>
          )}

            {filteredPayees.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Users className="w-8 h-8 text-slate-300 mx-auto" />
                <h3 className="text-sm font-semibold text-slate-800">
                  {masterData.payees.length === 0
                    ? 'ยังไม่มีรายชื่อคู่ค้า / ผู้รับเงินหลัก'
                    : 'ไม่พบรายชื่อคู่ค้าที่ตรงกับตัวกรอง'}
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  บันทึกรายชื่อร้านค้า ผู้รับเหมา และเลขที่บัญชีปลายทาง หรือนำเข้าจากไฟล์ CSV เพื่อดึงข้อมูลอัตโนมัติเวลาสร้างใบขอตั้งเบิก (DBM)
                </p>
                {canEditCurrentTab && masterData.payees.length === 0 && (
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsPayeeCsvModalOpen(true)}
                      className="px-4 py-2 bg-[#009540] hover:bg-[#007f36] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>นำเข้า CSV คู่ค้า (Excel / Sheets)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openPayeeModal()}
                      className="px-4 py-2 bg-[#005aa9] hover:bg-[#004887] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>เพิ่มคู่ค้า / ผู้รับเงินแรก</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      {canEditCurrentTab && (
                        <th className="py-2.5 px-3 w-8 text-center">
                          <input
                            type="checkbox"
                            checked={paginatedPayees.length > 0 && paginatedPayees.every(p => selectedPayeeIds.has(p.id))}
                            onChange={e => {
                              const next = new Set(selectedPayeeIds);
                              if (e.target.checked) paginatedPayees.forEach(p => next.add(p.id));
                              else paginatedPayees.forEach(p => next.delete(p.id));
                              setSelectedPayeeIds(next);
                            }}
                            className="rounded text-[#005aa9] cursor-pointer"
                          />
                        </th>
                      )}
                      <th className="py-2.5 px-4">รหัส</th>
                      <th className="py-2.5 px-4">ชื่อคู่ค้า / ผู้รับเงิน</th>
                      <th className="py-2.5 px-4">ธนาคาร &amp; เลขบัญชีรับเงิน</th>
                      <th className="py-2.5 px-4">หมวดหมู่ / ติดต่อ / หมายเหตุ</th>
                      <th className="py-2.5 px-4 text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedPayees.map(payee => (
                      <tr key={payee.id} className={`hover:bg-slate-50/70 ${selectedPayeeIds.has(payee.id) ? 'bg-blue-50/40' : ''}`}>
                        {canEditCurrentTab && (
                          <td className="py-2.5 px-3 text-center align-top">
                            <input
                              type="checkbox"
                              checked={selectedPayeeIds.has(payee.id)}
                              onChange={e => {
                                const next = new Set(selectedPayeeIds);
                                if (e.target.checked) next.add(payee.id);
                                else next.delete(payee.id);
                                setSelectedPayeeIds(next);
                              }}
                              className="rounded text-[#005aa9] cursor-pointer mt-0.5"
                            />
                          </td>
                        )}
                        <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap align-top">
                          {payee.code || '-'}
                        </td>
                        <td className="py-2.5 px-4 align-top">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`font-semibold ${payee.isActive === false ? 'text-slate-500 line-through' : 'text-slate-900'}`}>
                              {payee.name}
                            </span>
                            {payee.isActive === false && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-semibold text-[11px]">
                                ปิดใช้งาน
                              </span>
                            )}
                          </div>
                          {payee.shopName && payee.accountHolderName && (
                            <div className="text-[11px] text-amber-800 bg-amber-50/80 border border-amber-200/70 rounded px-1.5 py-0.5 inline-flex items-center gap-1 mt-1">
                              <span>ร้าน/ช่าง: {payee.shopName}</span>
                              <span>•</span>
                              <span>บัญชี: {payee.accountHolderName}</span>
                            </div>
                          )}
                          {(payee.taxId || payee.whtName) && (
                            <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                              {payee.taxId ? `Tax ID: ${payee.taxId}` : ''}
                              {payee.taxId && payee.whtName ? ' · ' : ''}
                              {payee.whtName ? `WHT: ${payee.whtName}` : ''}
                            </div>
                          )}
                          {payee.updatedAt && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              อัปเดต {payee.updatedAt.slice(0, 10)}{payee.updatedBy ? ` (${payee.updatedBy})` : ''}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 align-top">
                          <div>
                            {payee.bankName || '-'}
                            {payee.accountType && (
                              <span className="ml-1.5 text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                {payee.accountType}
                              </span>
                            )}
                          </div>
                          <div className="font-mono tabular-nums text-[11px] text-slate-500">
                            {payee.bankAccount || '-'}{payee.bankBranch ? ` (สาขา${payee.bankBranch})` : ''}
                          </div>
                          {payee.transferFee && (
                            <div className="text-[11px] text-slate-500">ค่าธรรมเนียม: {payee.transferFee}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 align-top">
                          <div>{payee.category || '-'}</div>
                          {payee.phone && <div className="text-[11px] text-slate-600 font-mono">{payee.phone}</div>}
                          {payee.notes && <div className="text-[11px] text-slate-500 mt-0.5">{payee.notes}</div>}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap align-top">
                          {canEditCurrentTab && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busyItemId === payee.id}
                                onClick={() => openPayeeModal(payee)}
                                aria-label={`แก้ไขคู่ค้า ${payee.name}`}
                                className="p-1.5 text-slate-500 hover:text-[#005aa9] hover:bg-blue-50 rounded-lg cursor-pointer disabled:opacity-40"
                                title="แก้ไขคู่ค้า"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={busyItemId === payee.id}
                                onClick={() => requestDeletePayee(payee)}
                                aria-label={`ลบคู่ค้า ${payee.name}`}
                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer disabled:opacity-40"
                                title="ลบคู่ค้า"
                              >
                                {busyItemId === payee.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {payeeTotalPages > 1 && (
                <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-[11px] text-slate-600">
                  <span>หน้า {safePayeePage} / {payeeTotalPages}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safePayeePage <= 1}
                      onClick={() => setPayeePage(p => Math.max(1, p - 1))}
                      className="p-1.5 bg-white border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={safePayeePage >= payeeTotalPages}
                      onClick={() => setPayeePage(p => Math.min(payeeTotalPages, p + 1))}
                      className="p-1.5 bg-white border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: EXPENSE CATEGORIES & SUB-TYPES */}
      {activeTab === 'expense_categories' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200/90 overflow-hidden">
          {renderTableActionToolbar()}
          {(masterData.expenseCategories || []).length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/50 border-b border-slate-200 px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => { setExpCatKindFilter('all'); setExpCatPage(1); }}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    expCatKindFilter === 'all'
                      ? 'bg-[#005aa9] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  ทั้งหมด
                </button>
                <button
                  type="button"
                  onClick={() => { setExpCatKindFilter('expense'); setExpCatPage(1); }}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    expCatKindFilter === 'expense'
                      ? 'bg-[#005aa9] text-white'
                      : 'bg-blue-50 text-[#005aa9] border border-blue-200 hover:bg-blue-100'
                  }`}
                >
                  รายจ่ายดำเนินงาน
                </button>
                <button
                  type="button"
                  onClick={() => { setExpCatKindFilter('boq'); setExpCatPage(1); }}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    expCatKindFilter === 'boq'
                      ? 'bg-indigo-700 text-white'
                      : 'bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100'
                  }`}
                >
                  งาน BOQ
                </button>
                <button
                  type="button"
                  onClick={() => { setExpCatKindFilter('internal'); setExpCatPage(1); }}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    expCatKindFilter === 'internal'
                      ? 'bg-amber-600 text-white'
                      : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  งบดุล/โอน/คุมภายใน
                </button>
                {expenseCategoryStats.review > 0 && (
                  <button
                    type="button"
                    onClick={() => { setExpCatKindFilter('review'); setExpCatPage(1); }}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      expCatKindFilter === 'review'
                        ? 'bg-rose-600 text-white'
                        : 'bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100'
                    }`}
                  >
                    ควรตรวจตามบิล
                  </button>
                )}

                <div className="relative ml-1">
                  <select
                    value={expCatParentFilter}
                    onChange={e => { setExpCatParentFilter(e.target.value); setExpCatPage(1); }}
                    aria-label="กรองตามหมวดหมู่หลัก"
                    className="appearance-none pl-2.5 pr-7 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-medium text-slate-700 cursor-pointer"
                  >
                    <option value="all">ทุกหมวดหมู่หลัก</option>
                    {EXPENSE_PARENT_CATEGORY_OPTIONS.map(opt => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                {canEdit && selectedExpenseCatIds.size > 0 && (
                  <button
                    type="button"
                    disabled={isBulkDeleting}
                    onClick={requestBatchDeleteExpenseCats}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>ลบที่เลือก ({selectedExpenseCatIds.size})</span>
                  </button>
                )}
                <div className="flex items-center gap-1 text-slate-600">
                  <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
                  <div className="relative">
                    <select
                      value={expCatSort}
                      onChange={e => { setExpCatSort(e.target.value as any); setExpCatPage(1); }}
                      aria-label="เรียงลำดับประเภทรายจ่าย"
                      className="appearance-none pl-2.5 pr-7 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-medium cursor-pointer"
                    >
                      <option value="parent_asc">เรียง: หมวดหมู่หลัก</option>
                      <option value="name_asc">เรียง: ชื่อ ก-ฮ</option>
                      <option value="code_asc">เรียง: รหัส</option>
                      <option value="updated_desc">เรียง: อัปเดตล่าสุด</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>
            </div>
          )}

            {filteredExpenseCategories.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Tags className="w-8 h-8 text-slate-300 mx-auto" />
                <h3 className="text-sm font-semibold text-slate-800">
                  {(masterData.expenseCategories || []).length === 0
                    ? 'ยังไม่มีประเภทค่าใช้จ่ายย่อยในข้อมูลหลัก'
                    : 'ไม่พบประเภทค่าใช้จ่ายที่ตรงกับตัวกรอง'}
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  นำเข้าไฟล์ CSV ประเภทรายจ่ายของฝ่ายบัญชีเพื่อจัดกลุ่มเข้าหมวดหมู่หลักทางบัญชี (P&amp;L / งบดุล) และหมวดงาน BOQ ตามหลักภาษีไทยอัตโนมัติ สำหรับใช้ในใบตั้งเบิก สมุดบัญชี และรายงานงบประมาณ
                </p>
                {canEdit && (masterData.expenseCategories || []).length === 0 && (
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsExpenseCatCsvModalOpen(true)}
                      className="px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>นำเข้า CSV ประเภทรายจ่าย (ฝ่ายบัญชี)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openExpenseCatModal()}
                      className="px-4 py-2 bg-[#005aa9] hover:bg-[#004887] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>เพิ่มประเภทค่าใช้จ่ายแรก</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        {canEdit && (
                          <th className="py-2.5 px-3 w-8 text-center">
                            <input
                              type="checkbox"
                              checked={
                                paginatedExpenseCategories.length > 0 &&
                                paginatedExpenseCategories.every(c => selectedExpenseCatIds.has(c.id))
                              }
                              onChange={e => {
                                const next = new Set(selectedExpenseCatIds);
                                if (e.target.checked) paginatedExpenseCategories.forEach(c => next.add(c.id));
                                else paginatedExpenseCategories.forEach(c => next.delete(c.id));
                                setSelectedExpenseCatIds(next);
                              }}
                              className="rounded text-[#005aa9] cursor-pointer"
                            />
                          </th>
                        )}
                        <th className="py-2.5 px-4">รหัส</th>
                        <th className="py-2.5 px-4">ชื่อประเภทค่าใช้จ่ายย่อย</th>
                        <th className="py-2.5 px-4">หมวดหมู่หลัก (Parent Category)</th>
                        <th className="py-2.5 px-4">ชนิด</th>
                        <th className="py-2.5 px-4 text-right" title="ภาษีหัก ณ ที่จ่าย / ภาษีมูลค่าเพิ่ม">ภาษี (%)</th>
                        <th className="py-2.5 px-4 text-right">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedExpenseCategories.map(item => (
                        <tr
                          key={item.id}
                          className={`hover:bg-slate-50/70 ${selectedExpenseCatIds.has(item.id) ? 'bg-blue-50/40' : ''}`}
                        >
                          {canEdit && (
                            <td className="py-2.5 px-3 text-center align-top">
                              <input
                                type="checkbox"
                                checked={selectedExpenseCatIds.has(item.id)}
                                onChange={e => {
                                  const next = new Set(selectedExpenseCatIds);
                                  if (e.target.checked) next.add(item.id);
                                  else next.delete(item.id);
                                  setSelectedExpenseCatIds(next);
                                }}
                                className="rounded text-[#005aa9] cursor-pointer mt-0.5"
                              />
                            </td>
                          )}
                          <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap align-top">
                            {item.code || '-'}
                          </td>
                          <td className="py-2.5 px-4 align-top">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`font-semibold ${item.isActive === false ? 'text-slate-500 line-through' : 'text-slate-900'}`}>
                                {item.name}
                              </span>
                              {item.isActive === false && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-semibold text-[11px]">
                                  ปิดใช้งาน
                                </span>
                              )}
                              {item.needsReview && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold text-[11px]">
                                  ตรวจตามบิล
                                </span>
                              )}
                            </div>
                            {item.notes && <div className="text-[11px] text-slate-500 mt-0.5">{item.notes}</div>}
                            {item.updatedAt && (
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                อัปเดต {item.updatedAt.slice(0, 10)}{item.updatedBy ? ` (${item.updatedBy})` : ''}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 align-top">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200 font-semibold text-[11px]">
                              {item.parentCategory}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 align-top whitespace-nowrap">
                            {item.kind === 'boq' ? (
                              <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold text-[11px]">
                                งาน BOQ
                              </span>
                            ) : item.kind === 'internal' ? (
                              <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold text-[11px]">
                                งบดุล/โอน/คุมภายใน
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-blue-50 text-[#005aa9] border border-blue-200 font-semibold text-[11px]">
                                รายจ่ายดำเนินงาน
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-[11px] text-slate-600 whitespace-nowrap align-top">
                            WHT {item.defaultWhtRate ? `${Math.round(item.defaultWhtRate * 100)}%` : '0%'}
                            {' · '}
                            VAT {item.defaultVatRate ? `${Math.round(item.defaultVatRate * 100)}%` : '0%'}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap align-top">
                            {canEdit && (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busyItemId === item.id}
                                  onClick={() => openExpenseCatModal(item)}
                                  aria-label={`แก้ไขประเภทค่าใช้จ่าย ${item.name}`}
                                  className="p-1.5 text-slate-500 hover:text-[#005aa9] hover:bg-blue-50 rounded-lg cursor-pointer disabled:opacity-40"
                                  title="แก้ไขประเภทค่าใช้จ่าย"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busyItemId === item.id}
                                  onClick={() => requestDeleteExpenseCat(item)}
                                  aria-label={`ลบประเภทค่าใช้จ่าย ${item.name}`}
                                  className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer disabled:opacity-40"
                                  title="ลบประเภทค่าใช้จ่าย"
                                >
                                  {busyItemId === item.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {expCatTotalPages > 1 && (
                  <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-[11px] text-slate-600">
                    <span>หน้า {safeExpCatPage} / {expCatTotalPages}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={safeExpCatPage <= 1}
                        onClick={() => setExpCatPage(p => Math.max(1, p - 1))}
                        className="p-1.5 bg-white border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={safeExpCatPage >= expCatTotalPages}
                        onClick={() => setExpCatPage(p => Math.min(expCatTotalPages, p + 1))}
                        className="p-1.5 bg-white border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: COMPANY / LETTERHEAD */}
      {isCompanyModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="md-company-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden motion-safe:animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="md-company-modal-title" className="text-sm font-bold text-slate-900">
                {editingCompany ? 'แก้ไขข้อมูลบริษัท & หัวบิล' : 'เพิ่มข้อมูลบริษัท / กิจการร่วมค้า'}
              </h3>
              <button
                type="button"
                aria-label="ปิดหน้าต่าง"
                onClick={closeCompanyModal}
                className="w-9 h-9 inline-flex items-center justify-center text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCompany} className="p-5 space-y-3.5 overflow-y-auto text-xs">
              {companyModalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{companyModalError}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">รหัสย่อ (Code) *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingCompany)}
                    value={companyForm.code}
                    onChange={e => setCompanyForm({ ...companyForm, code: e.target.value.toUpperCase() })}
                    placeholder="เช่น BTC"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                  />
                  {editingCompany && (
                    <span className="text-[11px] text-slate-500 mt-0.5 block">
                      ล็อกรหัสย่อเพื่อป้องกันโครงการ บัญชี และบิลเดิมหลุดการเชื่อมโยง
                    </span>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">ชื่อบริษัท (ภาษาไทย) *</label>
                  <input
                    type="text"
                    required
                    value={companyForm.name}
                    onChange={e => setCompanyForm({ ...companyForm, name: e.target.value })}
                    placeholder="บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ชื่อบริษัท (ภาษาอังกฤษ)</label>
                  <input
                    type="text"
                    value={companyForm.nameEn || ''}
                    onChange={e => setCompanyForm({ ...companyForm, nameEn: e.target.value })}
                    placeholder="BURIRAM THONGCHAI CONSTRUCTION CO., LTD."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">สำนักงาน / สาขา</label>
                  <input
                    type="text"
                    value={companyForm.branch || ''}
                    onChange={e => setCompanyForm({ ...companyForm, branch: e.target.value })}
                    placeholder="สำนักงานใหญ่"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">ที่อยู่สำหรับแสดงบนหัวบิล *</label>
                <textarea
                  rows={2}
                  required
                  value={companyForm.address}
                  onChange={e => setCompanyForm({ ...companyForm, address: e.target.value })}
                  placeholder="31/2 ถนนอินจันทร์ณรงค์ ต.ในเมือง อ.เมือง จ.บุรีรัมย์ 31000"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    เลขประจำตัวผู้เสียภาษี (13 หลัก) *
                  </label>
                  <input
                    type="text"
                    required
                    value={companyForm.taxId}
                    onChange={e => setCompanyForm({ ...companyForm, taxId: e.target.value })}
                    placeholder="0315559001144"
                    className={`w-full px-3 py-2 border rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 ${
                      companyForm.taxId.trim() && !isValidThaiTaxId(companyForm.taxId)
                        ? 'border-rose-400 bg-rose-50/40'
                        : 'border-slate-200'
                    }`}
                  />
                  {companyForm.taxId.trim() && !isValidThaiTaxId(companyForm.taxId) && (
                    <span className="text-[11px] text-rose-600 mt-0.5 block">
                      เลขประจำตัวผู้เสียภาษี 13 หลักไม่ถูกต้องตามหลักเกณฑ์กรมสรรพากร
                    </span>
                  )}
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">โทรศัพท์</label>
                  <input
                    type="text"
                    value={companyForm.phone}
                    onChange={e => setCompanyForm({ ...companyForm, phone: e.target.value })}
                    placeholder="044-611134,611835"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">E-Mail</label>
                  <input
                    type="email"
                    value={companyForm.email || ''}
                    onChange={e => setCompanyForm({ ...companyForm, email: e.target.value })}
                    placeholder="brtc2024@gmail.com"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                  />
                </div>
              </div>

              {/* Logo Configuration */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                    โลโก้สำหรับแสดงบนหัวบิล
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setCompanyForm(prev => ({ ...prev, logoUrl: LOCAL_BTC_LOGO_PATH }))}
                      className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 rounded-md text-[11px] font-medium text-slate-700 cursor-pointer"
                    >
                      ใช้ไฟล์โลโก้ BTC ในระบบ
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompanyForm(prev => ({ ...prev, logoUrl: EXTERNAL_BTC_LOGO_URL }))}
                      className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 rounded-md text-[11px] font-medium text-slate-700 cursor-pointer"
                    >
                      ใช้ลิงก์สำรองภายนอก
                    </button>
                    <label className={`px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 rounded-md text-[11px] font-medium text-[#005aa9] inline-flex items-center gap-1 ${isUploadingLogo ? 'opacity-60 cursor-wait' : 'cursor-pointer'}`}>
                      {isUploadingLogo ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                      <span>{isUploadingLogo ? 'กำลังอัปโหลดขึ้น Drive...' : 'อัปโหลดขึ้น Drive'}</span>
                      <input type="file" accept="image/*" onChange={handleLogoFileChange} disabled={isUploadingLogo} className="hidden" />
                    </label>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {companyForm.logoUrl && (
                    <img
                      src={normalizeGoogleDriveImageUrl(companyForm.logoUrl)}
                      alt="Logo Preview"
                      referrerPolicy="no-referrer"
                      className="h-12 w-auto max-w-[120px] object-contain bg-white border border-slate-200 rounded p-1 shrink-0"
                    />
                  )}
                  <input
                    type="text"
                    value={companyForm.logoUrl || ''}
                    onChange={e => setCompanyForm({ ...companyForm, logoUrl: e.target.value })}
                    onBlur={e => {
                      const normalized = normalizeGoogleDriveImageUrl(e.target.value);
                      if (normalized && normalized !== e.target.value) {
                        setCompanyForm(prev => ({ ...prev, logoUrl: normalized }));
                      }
                    }}
                    placeholder="/assets/aistudio/... หรือ https://..."
                    className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg font-mono text-[11px] focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  รูปและโลโก้จะถูกเก็บเป็นข้อมูลใน Browser Storage ของเครื่องนี้ โดยไม่ส่งไปยังบริการภายนอก
                </p>
              </div>

              {/* Document Theme Accent Color (Print-Safe Legal Standard) */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <span className="font-semibold text-slate-800 block">
                      สีแถบหัวเอกสารและป้ายระบุบริษัท (Preset มาตรฐานสำหรับพิมพ์)
                    </span>
                    <span className="text-[11px] text-slate-500">
                      เปลี่ยนเฉพาะแถบหัวบิลและป้ายรหัสบริษัท ส่วนตารางเอกสารคงพื้นขาว-ตัวเข้มให้อ่านชัดเวลาพิมพ์
                    </span>
                  </div>
                  <span className={`px-2 py-0.5 rounded font-mono font-bold text-[11px] ${getCompanyThemePreset(companyForm.themeColor, companyForm.code).badgeClass}`}>
                    {companyForm.code.trim().toUpperCase() || 'CODE'}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(Object.keys(COMPANY_THEME_PRESETS) as CompanyThemeColor[]).map(colorKey => {
                    const preset = COMPANY_THEME_PRESETS[colorKey];
                    const selected = (companyForm.themeColor || 'blue') === colorKey;
                    return (
                      <button
                        key={colorKey}
                        type="button"
                        onClick={() => setCompanyForm(prev => ({ ...prev, themeColor: colorKey }))}
                        className={`px-2.5 py-2 rounded-lg border text-left flex items-center gap-2 transition-all cursor-pointer ${
                          selected
                            ? 'bg-white border-slate-900 ring-2 ring-slate-900/15 font-semibold'
                            : 'bg-white/80 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <span className={`w-4 h-4 rounded-full shrink-0 ${preset.topBarBgClass}`} />
                        <span className="text-[11px] text-slate-800 truncate">{preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(companyForm.isPrimary)}
                    onChange={e =>
                      setCompanyForm({
                        ...companyForm,
                        isPrimary: e.target.checked,
                        isActive: e.target.checked ? true : companyForm.isActive
                      })
                    }
                    className="rounded text-[#005aa9]"
                  />
                  <span className="font-medium">ตั้งเป็นบริษัทหลัก (ค่าเริ่มต้นของระบบและหัวบิล)</span>
                </label>

                <label className={`flex items-center gap-2 ${companyForm.isPrimary ? 'text-slate-400 cursor-not-allowed' : 'text-slate-700 cursor-pointer'}`}>
                  <input
                    type="checkbox"
                    disabled={Boolean(companyForm.isPrimary)}
                    checked={companyForm.isPrimary ? true : companyForm.isActive !== false}
                    onChange={e => setCompanyForm({ ...companyForm, isActive: e.target.checked })}
                    className="rounded text-[#005aa9]"
                  />
                  <span className="font-medium">
                    เปิดใช้งานบริษัทนี้ในระบบ (หากปิด จะซ่อนจากตัวเลือกออกเอกสารใหม่)
                  </span>
                </label>

                <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={companyForm.vatRegistered !== false}
                    onChange={e => setCompanyForm({ ...companyForm, vatRegistered: e.target.checked })}
                    className="rounded text-[#005aa9]"
                  />
                  <span className="font-medium">จดทะเบียนภาษีมูลค่าเพิ่ม (ภ.พ.20) — สามารถใช้เครดิตภาษีซื้อได้</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={closeCompanyModal}
                  className="min-h-[36px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving || isUploadingLogo}
                  className="min-h-[36px] px-4 py-2 bg-[#005aa9] hover:bg-[#004887] disabled:opacity-60 text-white font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isUploadingLogo ? 'รออัปโหลดโลโก้...' : saving ? 'กำลังบันทึก...' : 'บันทึกข้อมูลหัวบิล'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: PROJECT */}
      {isProjectModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="md-project-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden motion-safe:animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="md-project-modal-title" className="text-sm font-bold text-slate-900">
                {editingProject ? 'แก้ไขโครงการหลัก' : 'เพิ่มโครงการหลัก'}
              </h3>
              <button
                type="button"
                aria-label="ปิดหน้าต่าง"
                onClick={() => setIsProjectModalOpen(false)}
                className="w-9 h-9 inline-flex items-center justify-center text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveProject} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="flex items-center gap-1 font-medium text-slate-700 mb-1">
                    {isEditingReferencedProject && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
                    <span>รหัสโครงการ (ชื่อย่อ) *</span>
                  </label>
                  <input
                    type="text"
                    required
                    disabled={isEditingReferencedProject}
                    value={projectForm.code}
                    onChange={e => setProjectForm({ ...projectForm, code: e.target.value })}
                    placeholder="เช่น HW-201 หรือ BR-01"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                    autoFocus={!isEditingReferencedProject}
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 font-medium text-slate-700 mb-1">
                    {isEditingReferencedProject && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
                    <span>บริษัทเจ้าของโครงการ *</span>
                  </label>
                  <div className="relative">
                    <select
                      required
                      disabled={isEditingReferencedProject}
                      value={projectForm.companyCode}
                      onChange={e => setProjectForm({ ...projectForm, companyCode: e.target.value })}
                      aria-label="บริษัทเจ้าของโครงการ"
                      className="appearance-none w-full pl-3 pr-8 py-2 border border-slate-200 rounded-lg bg-white cursor-pointer disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                    >
                      <option value="">-- เลือกบริษัทเจ้าของโครงการ --</option>
                      {masterData.companies
                        .filter(c => c.isActive !== false || c.code === projectForm.companyCode)
                        .map(c => (
                          <option key={c.id} value={c.code}>
                            {c.code} - {c.name}{c.isActive === false ? ' (ปิดใช้งาน)' : ''}
                          </option>
                        ))}
                      {projectForm.companyCode &&
                        !masterData.companies.some(c => c.code === projectForm.companyCode) && (
                          <option value={projectForm.companyCode}>{projectForm.companyCode}</option>
                        )}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>
              {isEditingReferencedProject && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                  <Lock className="w-3 h-3 text-amber-700 shrink-0" />
                  <span>ล็อกรหัสโครงการและบริษัทเจ้าของโครงการ เนื่องจากมีใบเบิกหรือรายการบัญชีอ้างอิงอยู่แล้ว</span>
                </p>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">ชื่อโครงการเต็ม *</label>
                <input
                  type="text"
                  required
                  value={projectForm.name}
                  onChange={e => setProjectForm({ ...projectForm, name: e.target.value })}
                  placeholder="ระบุชื่อโครงการเต็มตามสัญญา"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">งบประมาณรวม (บาท)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={projectForm.contractValue ?? ''}
                    onChange={e => setProjectForm({ ...projectForm, contractValue: e.target.value ? Number(e.target.value) : undefined })}
                    placeholder="0.00"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">สถานะโครงการ</label>
                  <div className="relative">
                    <select
                      value={projectForm.status}
                      onChange={e => setProjectForm({ ...projectForm, status: e.target.value as MasterProject['status'] })}
                      aria-label="สถานะโครงการ"
                      className="appearance-none w-full pl-3 pr-8 py-2 border border-slate-200 rounded-lg bg-white cursor-pointer"
                    >
                      <option value="active">กำลังดำเนินการ (Active)</option>
                      <option value="paused">พักชั่วคราว (Paused)</option>
                      <option value="completed">ปิดโครงการแล้ว (Completed)</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">จุดเริ่มต้น (กม.)</label>
                  <input
                    type="text"
                    value={projectForm.startKm || ''}
                    onChange={e => setProjectForm({ ...projectForm, startKm: e.target.value })}
                    placeholder="เช่น 0+000"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">จุดสิ้นสุด (กม.)</label>
                  <input
                    type="text"
                    value={projectForm.endKm || ''}
                    onChange={e => setProjectForm({ ...projectForm, endKm: e.target.value })}
                    placeholder="เช่น 12+500"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">วันที่เริ่มต้น</label>
                  <input
                    type="date"
                    value={projectForm.startDate || ''}
                    onChange={e => setProjectForm({ ...projectForm, startDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">วันที่สิ้นสุด</label>
                  <input
                    type="date"
                    value={projectForm.endDate || ''}
                    min={projectForm.startDate || undefined}
                    onChange={e => setProjectForm({ ...projectForm, endDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
              {projectForm.startDate && projectForm.endDate && (
                <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-center justify-between">
                  <span>ระยะเวลาโครงการ:</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {computeProjectDurationDays(projectForm.startDate, projectForm.endDate) !== null
                      ? `${computeProjectDurationDays(projectForm.startDate, projectForm.endDate)?.toLocaleString('th-TH')} วัน`
                      : 'วันที่สิ้นสุดน้อยกว่าวันที่เริ่มต้น'}
                  </span>
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">หมายเหตุสถานที่ / จังหวัด (ไม่บังคับ)</label>
                <input
                  type="text"
                  value={projectForm.location || ''}
                  onChange={e => setProjectForm({ ...projectForm, location: e.target.value })}
                  placeholder="เช่น จ.บุรีรัมย์"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setIsProjectModalOpen(false)} className="min-h-[36px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                  ยกเลิก
                </button>
                <button type="submit" disabled={saving} className="min-h-[36px] px-4 py-2 bg-[#005aa9] hover:bg-[#004887] disabled:opacity-60 text-white rounded-lg font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]">
                  {saving ? 'กำลังบันทึก...' : 'บันทึกโครงการ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: BANK ACCOUNT */}
      {isBankModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="md-bank-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden motion-safe:animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="md-bank-modal-title" className="text-sm font-bold text-slate-900">
                {editingBank ? 'แก้ไขบัญชีธนาคารบริษัท' : 'เพิ่มบัญชีธนาคารบริษัท'}
              </h3>
              <button
                type="button"
                aria-label="ปิดหน้าต่าง"
                onClick={() => setIsBankModalOpen(false)}
                className="w-9 h-9 inline-flex items-center justify-center text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveBank} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ธนาคาร *</label>
                  <input
                    type="text"
                    required
                    value={bankForm.bankName}
                    onChange={e => setBankForm({ ...bankForm, bankName: e.target.value })}
                    placeholder="เช่น ธนาคารกรุงไทย (KTB)"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">เลขที่บัญชี</label>
                  <input
                    type="text"
                    value={bankForm.accountNumber}
                    onChange={e => setBankForm({ ...bankForm, accountNumber: e.target.value })}
                    placeholder="xxx-x-xxxxx-x"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">ชื่อเรียกบัญชีในระบบ (เช่น KTB xxx-x-xxxxx-x)</label>
                <input
                  type="text"
                  value={bankForm.accountName}
                  onChange={e => setBankForm({ ...bankForm, accountName: e.target.value })}
                  placeholder="ปล่อยว่างได้ ระบบจะสร้างจากชื่อธนาคาร + เลขบัญชี"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ประเภทบัญชี *</label>
                  <div className="relative">
                    <select
                      required
                      value={bankForm.accountType}
                      onChange={e => setBankForm({ ...bankForm, accountType: e.target.value as MasterBankAccount['accountType'] | '' })}
                      aria-label="ประเภทบัญชีธนาคาร"
                      className="appearance-none w-full pl-3 pr-8 py-2 border border-slate-200 rounded-lg bg-white cursor-pointer"
                    >
                      <option value="">-- เลือกประเภทบัญชี --</option>
                      <option value="กระแสรายวัน (OD)">กระแสรายวัน (OD)</option>
                      <option value="ออมทรัพย์">ออมทรัพย์</option>
                      <option value="กองทุนเปิด (KTSV / ตลาดเงิน)">กองทุนเปิด (KTSV / ตลาดเงิน)</option>
                      <option value="เงินสดย่อย">เงินสดย่อย</option>
                      <option value="อื่นๆ">อื่นๆ</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
                <div>
                  <label className="flex items-center gap-1 font-medium text-slate-700 mb-1">
                    {isEditingReferencedBank && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
                    <span>บริษัทเจ้าของบัญชี *</span>
                  </label>
                  <div className="relative">
                    <select
                      required
                      disabled={isEditingReferencedBank}
                      value={bankForm.companyCode}
                      onChange={e => setBankForm({ ...bankForm, companyCode: e.target.value })}
                      aria-label="บริษัทเจ้าของบัญชี"
                      className="appearance-none w-full pl-3 pr-8 py-2 border border-slate-200 rounded-lg bg-white cursor-pointer disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                    >
                      <option value="">-- เลือกบริษัทเจ้าของบัญชี --</option>
                      {masterData.companies
                        .filter(c => c.isActive !== false || c.code === bankForm.companyCode)
                        .map(c => (
                          <option key={c.id} value={c.code}>
                            {c.code} - {c.name}{c.isActive === false ? ' (ปิดใช้งาน)' : ''}
                          </option>
                        ))}
                      {bankForm.companyCode &&
                        !masterData.companies.some(c => c.code === bankForm.companyCode) && (
                          <option value={bankForm.companyCode}>{bankForm.companyCode}</option>
                        )}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                  {isEditingReferencedBank && (
                    <span className="text-[11px] text-amber-700 mt-0.5 block">
                      ล็อกบริษัทเนื่องจากมีบัญชีนี้ในใบเบิกหรือรายการบัญชีแล้ว
                    </span>
                  )}
                </div>
              </div>
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={bankForm.isActive !== false}
                  onChange={e => setBankForm({ ...bankForm, isActive: e.target.checked })}
                  className="rounded text-[#005aa9]"
                />
                <span className="font-medium">เปิดใช้งานบัญชีนี้ (หากปิด จะซ่อนจากตัวเลือกรับ/จ่ายเงินใหม่ แต่ประวัติเก่ายังอยู่ครบ)</span>
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setIsBankModalOpen(false)} className="min-h-[36px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                  ยกเลิก
                </button>
                <button type="submit" disabled={saving} className="min-h-[36px] px-4 py-2 bg-[#005aa9] hover:bg-[#004887] disabled:opacity-60 text-white rounded-lg font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]">
                  {saving ? 'กำลังบันทึก...' : 'บันทึกบัญชีธนาคาร'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: PAYEE */}
      {isPayeeModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="md-payee-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden motion-safe:animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 id="md-payee-modal-title" className="text-sm font-bold text-slate-900">
                {editingPayee ? 'แก้ไขคู่ค้า / ผู้รับเงิน' : 'เพิ่มคู่ค้า / ผู้รับเงิน'}
              </h3>
              <button
                type="button"
                aria-label="ปิดหน้าต่าง"
                onClick={() => setIsPayeeModalOpen(false)}
                className="w-9 h-9 inline-flex items-center justify-center text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSavePayee} className="p-5 space-y-3 text-xs overflow-y-auto">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="block font-medium text-slate-700">รหัสคู่ค้า</label>
                    <button
                      type="button"
                      onClick={() => {
                        setPayeeManualCode(false);
                        setPayeeForm(prev => ({
                          ...prev,
                          code: generateNextPayeeCode(masterData.payees)
                        }));
                      }}
                      className="text-[11px] font-semibold text-[#005aa9] hover:underline cursor-pointer"
                    >
                      สร้างอัตโนมัติ
                    </button>
                  </div>
                  <input
                    type="text"
                    value={payeeForm.code || ''}
                    onChange={e => {
                      const val = e.target.value;
                      setPayeeManualCode(val.trim().length > 0);
                      setPayeeForm({ ...payeeForm, code: val });
                    }}
                    placeholder="เว้นว่างเพื่อรันอัตโนมัติ"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                  <span className="text-[11px] text-slate-500 mt-0.5 block">
                    รัน PAY-xxxx ต่อเนื่องอัตโนมัติ ไม่ชนรหัส Express
                  </span>
                </div>
                <div className="col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">ชื่อแสดงผลในใบเบิก *</label>
                  <input
                    type="text"
                    required
                    value={payeeForm.name}
                    onChange={e => setPayeeForm({ ...payeeForm, name: e.target.value })}
                    placeholder="เช่น ช่าง จัน (บัญชี: น.ส.ยุวดี สุขใจ)"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ชื่อร้านค้า / ช่าง / ผู้รับเหมา</label>
                  <input
                    type="text"
                    value={payeeForm.shopName || ''}
                    onChange={e => setPayeeForm({ ...payeeForm, shopName: e.target.value })}
                    placeholder="กรณีไม่ตรงกับชื่อหน้าบัญชี"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ชื่อตามหน้าสมุดบัญชีรับเงิน</label>
                  <input
                    type="text"
                    value={payeeForm.accountHolderName || ''}
                    onChange={e => setPayeeForm({ ...payeeForm, accountHolderName: e.target.value })}
                    placeholder="ชื่อเจ้าของบัญชีปลายทาง"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">เลขผู้เสียภาษี</label>
                  <input
                    type="text"
                    value={payeeForm.taxId || ''}
                    onChange={e => setPayeeForm({ ...payeeForm, taxId: e.target.value })}
                    placeholder="13 หลัก"
                    className={`w-full px-3 py-2 border rounded-lg font-mono ${
                      (payeeForm.taxId || '').trim() && !isValidThaiTaxId(payeeForm.taxId || '')
                        ? 'border-amber-400 bg-amber-50/40'
                        : 'border-slate-200'
                    }`}
                  />
                  {(payeeForm.taxId || '').trim() && !isValidThaiTaxId(payeeForm.taxId || '') && (
                    <span className="text-[11px] text-rose-600 mt-0.5 block">
                      เลขประจำตัวผู้เสียภาษี 13 หลักไม่ถูกต้องตามหลักเกณฑ์กรมสรรพากร
                    </span>
                  )}
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ชื่อในหนังสือรับรองหักภาษี ณ ที่จ่าย (50 ทวิ)</label>
                  <input
                    type="text"
                    value={payeeForm.whtName || ''}
                    onChange={e => setPayeeForm({ ...payeeForm, whtName: e.target.value })}
                    placeholder="ถ้าต่างจากชื่อคู่ค้า"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ประเภทผู้เสียภาษี (สำหรับ ภ.ง.ด.)</label>
                  <div className="relative">
                    <select
                      value={payeeForm.entityType || ''}
                      onChange={e => setPayeeForm({ ...payeeForm, entityType: e.target.value as 'juristic' | 'individual' | '' })}
                      aria-label="ประเภทผู้เสียภาษี"
                      className="appearance-none w-full pl-3 pr-8 py-2 border border-slate-200 rounded-lg bg-white cursor-pointer"
                    >
                      <option value="">-- เลือกประเภทผู้เสียภาษี --</option>
                      <option value="juristic">นิติบุคคล (ภ.ง.ด.53)</option>
                      <option value="individual">บุคคลธรรมดา / คณะบุคคล (ภ.ง.ด.3)</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">สำนักงาน / สาขาคู่ค้า</label>
                  <input
                    type="text"
                    value={payeeForm.branch || ''}
                    onChange={e => setPayeeForm({ ...payeeForm, branch: e.target.value })}
                    placeholder="สำนักงานใหญ่ หรือ 00001"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">ที่อยู่ตาม ภ.พ.20 / บัตรประชาชน (สำหรับ 50 ทวิ และ Express)</label>
                <input
                  type="text"
                  value={payeeForm.address || ''}
                  onChange={e => setPayeeForm({ ...payeeForm, address: e.target.value })}
                  placeholder="ที่อยู่สำหรับพิมพ์ในหนังสือรับรองหัก ณ ที่จ่าย (50 ทวิ)"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ธนาคารรับเงิน</label>
                  <input
                    type="text"
                    value={payeeForm.bankName || ''}
                    onChange={e => setPayeeForm({ ...payeeForm, bankName: e.target.value })}
                    placeholder="เช่น ธนาคารกสิกรไทย / ธนาคารกรุงไทย"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">เลขที่บัญชีรับเงิน</label>
                  <input
                    type="text"
                    value={payeeForm.bankAccount || ''}
                    onChange={e => setPayeeForm({ ...payeeForm, bankAccount: e.target.value })}
                    placeholder="xxx-x-xxxxx-x"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">สาขาธนาคาร</label>
                  <input
                    type="text"
                    value={payeeForm.bankBranch || ''}
                    onChange={e => setPayeeForm({ ...payeeForm, bankBranch: e.target.value })}
                    placeholder="เช่น บุรีรัมย์"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ประเภทบัญชี</label>
                  <input
                    type="text"
                    value={payeeForm.accountType || ''}
                    onChange={e => setPayeeForm({ ...payeeForm, accountType: e.target.value })}
                    placeholder="ออมทรัพย์ / กระแสรายวัน"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">เบอร์โทรติดต่อ</label>
                  <input
                    type="text"
                    value={payeeForm.phone || ''}
                    onChange={e => setPayeeForm({ ...payeeForm, phone: e.target.value })}
                    placeholder="08x-xxx-xxxx"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">หมวดหมู่คู่ค้า</label>
                  <input
                    type="text"
                    value={payeeForm.category || ''}
                    onChange={e => setPayeeForm({ ...payeeForm, category: e.target.value })}
                    placeholder="เช่น ร้านค้าวัสดุ / ผู้รับเหมา"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">หมายเหตุ / ข้อมูลเพิ่มเติม</label>
                  <input
                    type="text"
                    value={payeeForm.notes || ''}
                    onChange={e => setPayeeForm({ ...payeeForm, notes: e.target.value })}
                    placeholder="เช่น บริการรถเครน / สาขา 00002"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={payeeForm.isActive !== false}
                  onChange={e => setPayeeForm({ ...payeeForm, isActive: e.target.checked })}
                  className="rounded text-[#005aa9]"
                />
                <span className="font-medium">เปิดใช้งานคู่ค้านี้ (หากปิด จะไม่แสดงในตัวช่วยเลือกหน้าสร้างใบตั้งเบิกใหม่)</span>
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setIsPayeeModalOpen(false)} className="min-h-[36px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                  ยกเลิก
                </button>
                <button type="submit" disabled={saving} className="min-h-[36px] px-4 py-2 bg-[#005aa9] hover:bg-[#004887] disabled:opacity-60 text-white rounded-lg font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]">
                  {saving ? 'กำลังบันทึก...' : 'บันทึกคู่ค้า'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5: PAYEE CSV IMPORT */}
      <PayeeCSVImportModal
        isOpen={isPayeeCsvModalOpen}
        onClose={() => setIsPayeeCsvModalOpen(false)}
        existingPayees={masterData.payees}
        onConfirmImport={handleConfirmPayeeCsvImport}
      />

      {/* MODAL 5B: PROJECT CSV IMPORT */}
      <ProjectCSVImportModal
        isOpen={isProjectCsvModalOpen}
        onClose={() => setIsProjectCsvModalOpen(false)}
        existingProjects={masterData.projects}
        companies={masterData.companies}
        onConfirmImport={handleConfirmProjectCsvImport}
      />

      {/* MODAL 5B-2: BANK ACCOUNT CSV IMPORT */}
      <BankAccountCSVImportModal
        isOpen={isBankCsvModalOpen}
        onClose={() => setIsBankCsvModalOpen(false)}
        existingBankAccounts={masterData.bankAccounts}
        companies={masterData.companies}
        onConfirmImport={handleConfirmBankCsvImport}
      />

      {/* MODAL 5C: EXPENSE CATEGORY CSV IMPORT */}
      <ExpenseCategoryCSVImportModal
        isOpen={isExpenseCatCsvModalOpen}
        onClose={() => setIsExpenseCatCsvModalOpen(false)}
        existingCategories={masterData.expenseCategories || []}
        onConfirmImport={handleConfirmExpenseCatCsvImport}
      />

      {/* MODAL 5D: ADD/EDIT EXPENSE CATEGORY */}
      {isExpenseCatModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="md-expcat-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden motion-safe:animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="md-expcat-modal-title" className="text-sm font-bold text-slate-900">
                {editingExpenseCat ? 'แก้ไขประเภทค่าใช้จ่ายย่อย' : 'เพิ่มประเภทค่าใช้จ่ายย่อย'}
              </h3>
              <button
                type="button"
                aria-label="ปิดหน้าต่าง"
                onClick={() => setIsExpenseCatModalOpen(false)}
                className="w-9 h-9 inline-flex items-center justify-center text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveExpenseCat} className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="block font-medium text-slate-700">รหัส</label>
                    <button
                      type="button"
                      onClick={() => {
                        setExpenseCatManualCode(false);
                        setExpenseCatForm(prev => ({
                          ...prev,
                          code: generateNextExpenseCategoryCode(masterData.expenseCategories || [], prev.kind || 'expense')
                        }));
                      }}
                      className="text-[11px] font-semibold text-[#005aa9] hover:underline cursor-pointer"
                    >
                      สร้างอัตโนมัติ
                    </button>
                  </div>
                  <input
                    type="text"
                    value={expenseCatForm.code}
                    onChange={e => {
                      const val = e.target.value.toUpperCase();
                      setExpenseCatManualCode(val.trim().length > 0);
                      setExpenseCatForm({ ...expenseCatForm, code: val });
                    }}
                    placeholder="เว้นว่างเพื่อรันอัตโนมัติ"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">ชนิดข้อมูล *</label>
                  <div className="relative">
                    <select
                      required
                      value={expenseCatForm.kind}
                      onChange={e => {
                        const nextKind = e.target.value as ExpenseCategoryKind | '';
                        setExpenseCatForm(prev => ({
                          ...prev,
                          kind: nextKind,
                          code: !editingExpenseCat && !expenseCatManualCode
                            ? (nextKind ? generateNextExpenseCategoryCode(masterData.expenseCategories || [], nextKind) : '')
                            : prev.code
                        }));
                      }}
                      aria-label="ชนิดข้อมูลประเภทรายจ่าย"
                      className="appearance-none w-full pl-3 pr-8 py-2 border border-slate-200 rounded-lg bg-white cursor-pointer"
                    >
                      <option value="">-- เลือกชนิดข้อมูล --</option>
                      <option value="expense">รายจ่ายดำเนินงาน (ขึ้นช่องประเภทรายจ่าย)</option>
                      <option value="boq">งาน BOQ ก่อสร้าง (ขึ้นช่องประเภทงาน BOQ)</option>
                      <option value="internal">งบดุล / โอนเงิน / คุมภายใน</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">ชื่อประเภทค่าใช้จ่ายย่อย *</label>
                <input
                  type="text"
                  required
                  value={expenseCatForm.name}
                  onChange={e => {
                    const nextName = e.target.value;
                    setExpenseCatForm(prev => ({ ...prev, name: nextName }));
                  }}
                  placeholder="เช่น จ่ายชำระ ค่าน้ำมันดีเซล"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">หมวดหมู่หลัก (Parent Category) *</label>
                <div className="relative">
                  <select
                    required
                    value={expenseCatForm.parentCategory}
                    onChange={e => {
                      setExpenseCatForm({ ...expenseCatForm, parentCategory: e.target.value });
                    }}
                    aria-label="หมวดหมู่หลัก"
                    className="appearance-none w-full pl-3 pr-8 py-2 border border-slate-200 rounded-lg bg-white cursor-pointer"
                  >
                    <option value="">-- เลือกหมวดหมู่หลัก --</option>
                    {EXPENSE_PARENT_CATEGORY_OPTIONS.map(opt => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">อัตราภาษีหัก ณ ที่จ่าย (WHT) เริ่มต้น</label>
                  <div className="relative">
                    <select
                      value={expenseCatForm.defaultWhtRate}
                      onChange={e => {
                        setExpenseCatForm({ ...expenseCatForm, defaultWhtRate: e.target.value });
                      }}
                      aria-label="อัตราภาษีหัก ณ ที่จ่าย (WHT) เริ่มต้น"
                      className="appearance-none w-full pl-3 pr-8 py-2 border border-slate-200 rounded-lg bg-white cursor-pointer"
                    >
                      <option value="">-- ไม่ระบุ --</option>
                      <option value="0">0% (ไม่หัก)</option>
                      <option value="0.01">1% (ค่าขนส่ง / ประกันวินาศภัย)</option>
                      <option value="0.02">2% (ค่าโฆษณา)</option>
                      <option value="0.03">3% (ค่าจ้างทำของ / บริการ)</option>
                      <option value="0.05">5% (ค่าเช่าอสังหาฯ / เครื่องจักร)</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">อัตราภาษีมูลค่าเพิ่ม (VAT) เริ่มต้น</label>
                  <div className="relative">
                    <select
                      value={expenseCatForm.defaultVatRate}
                      onChange={e => {
                        setExpenseCatForm({ ...expenseCatForm, defaultVatRate: e.target.value });
                      }}
                      aria-label="อัตราภาษีมูลค่าเพิ่ม (VAT) เริ่มต้น"
                      className="appearance-none w-full pl-3 pr-8 py-2 border border-slate-200 rounded-lg bg-white cursor-pointer"
                    >
                      <option value="">-- ไม่ระบุ --</option>
                      <option value="0.07">7% (ภาษีมูลค่าเพิ่ม)</option>
                      <option value="0">0% (ยกเว้น VAT)</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">หมายเหตุ</label>
                <input
                  type="text"
                  value={expenseCatForm.notes}
                  onChange={e => setExpenseCatForm({ ...expenseCatForm, notes: e.target.value })}
                  placeholder="บันทึกเพิ่มเติม..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <label className="flex items-center gap-2 text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={expenseCatForm.isActive !== false}
                  onChange={e => setExpenseCatForm({ ...expenseCatForm, isActive: e.target.checked })}
                  className="rounded text-[#005aa9]"
                />
                <span className="font-medium">เปิดใช้งานประเภทรายจ่ายนี้ (หากปิด จะซ่อนจากตัวเลือกเอกสารใหม่ แต่รายงานเก่ายังจัดหมวดตามเดิม)</span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsExpenseCatModalOpen(false)}
                  className="min-h-[36px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[36px] px-4 py-2 bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg font-semibold cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
                >
                  {saving ? 'กำลังบันทึก...' : 'บันทึกประเภทรายจ่าย'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 6: IN-APP CONFIRMATION DIALOG (NO window.confirm) */}
      {confirmAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="md-confirm-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden motion-safe:animate-in fade-in zoom-in-95 duration-150">
            <div className={`px-5 py-3.5 border-b flex items-center gap-2.5 ${confirmAction.tone === 'danger' ? 'bg-rose-50 border-rose-200' : 'bg-blue-50 border-blue-200'}`}>
              <AlertTriangle className={`w-4 h-4 shrink-0 ${confirmAction.tone === 'danger' ? 'text-rose-600' : 'text-[#005aa9]'}`} />
              <h3 id="md-confirm-modal-title" className={`text-sm font-bold ${confirmAction.tone === 'danger' ? 'text-rose-900' : 'text-slate-900'}`}>
                {confirmAction.title}
              </h3>
            </div>
            <div className="p-5 text-xs text-slate-700 leading-relaxed">
              {confirmAction.message}
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmAction(null)}
                className="min-h-[36px] px-3.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true);
                  try {
                    await confirmAction.onConfirm();
                    setConfirmAction(null);
                  } finally {
                    setConfirmBusy(false);
                  }
                }}
                className={`min-h-[36px] px-4 py-1.5 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 ${
                  confirmAction.tone === 'danger' ? 'bg-rose-600 hover:bg-rose-700 focus-visible:ring-rose-500' : 'bg-[#005aa9] hover:bg-[#004887] focus-visible:ring-[#005aa9]'
                }`}
              >
                {confirmBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{confirmAction.confirmLabel}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
