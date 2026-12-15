/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Calculator,
  Container,
  FolderKanban,
  Landmark,
  Lock,
  Menu,
  Package,
  Search,
  Shield,
  Tags,
  Truck,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  AppSettings,
  BillingAuditDoc,
  BillingPaymentMethod,
  BoqItem,
  CompanyProfile,
  ConcretePriceEntry,
  ContractorDeductionDoc,
  ContractorPriceEntry,
  DeliveryOrder,
  FreightPriceEntry,
  FreightWeightBasis,
  IpcPaymentDoc,
  MaterialIssueRecord,
  MonthlyExpenseEntry,
  NavigationSection,
  PartnerMasterEntry,
  PartnerRole,
  PaymentPartnerSnapshot,
  PoLifecycleStatus,
  PoMatrixAuditState,
  Project,
  ProjectWorkspaceData,
  PurchaseOrder,
  PurchaseRequisition,
  RetentionLedgerEntry,
  SiteInspectionEntry,
  SiteInspectionPhoto,
  StonePriceEntry,
  SubcontractAuthorizedPayee,
  SubcontractEntry,
  UserProfile,
  UserRole,
} from './types/procurement';
import { procurementRepo, PROCUREMENT_WORKSPACE_STORAGE_KEY } from './services/repository';
import {
  createBillingHandoffSnapshot,
  createIpcHandoffSnapshot,
  publishIpcHandoff,
  publishBillingHandoff,
  retractProcurementHandoff,
  syncProcurementMasterDataToFinance
} from '../../integrations/billingToDisbursement';
import {
  UNIFIED_MASTER_DATA_EVENT,
  syncCentralMasterDataToProcurementWorkspace,
  syncProcurementWorkspaceToCentral,
  getCentralMasterDataStore,
  updateCentralMasterDataStore,
  type CentralMasterDataStore,
} from '../../integrations/sharedMasterData';
import {
  consumeCrossSystemNavigation,
  CROSS_SYSTEM_NAVIGATE_EVENT,
  FUEL_WORKSPACE_SYNC_EVENT,
  getCrossSystemLinkByHandoffId,
  getCrossSystemLinkMap,
  peekCrossSystemNavigation,
  PROCUREMENT_WORKSPACE_SYNC_EVENT,
  type CrossSystemNavIntent,
} from '../../integrations/crossSystemWorkflow';
import {
  loadApprovedFuelReceiptsAsDos,
  syncFuelReceiptsBillingPayment,
} from '../../integrations/fuelToFinance';
import {
  loadRepairAndPartsAsDos,
  syncRepairAndPartsBillingPayment,
} from '../../integrations/repairToProcurement';
import {
  DOCUMENT_LABELS,
} from '../../documentTerminology';
import {
  canEditPoByRole,
  canEditSubcontractByRole,
  computeStoneMetrics,
  DEFAULT_PENDING_DEDUCT_PERIOD,
  formatSettledDeductPeriod,
  generateNextDocNo,
  getDoDeductTotal,
  getDoFreightTotal,
  getDoTotalExclVat,
  getDoVerificationStatus,
  getLineTotalExclVat,
  getPoApprovalStatus,
  getPoRevisionTargetRole,
  getProjectDeletionEligibility,
  getSubcontractRevisionTargetRole,
  getTodayIso,
  isDoDeletable,
  isDoEditable,
  isDoFreightLocked,
  isDoMaterialLocked,
  matchDoLineToPoLine,
  round2,
} from './utils/formatters';
import {
  DoImportPayload,
  PartnerCsvImportRow,
  PoImportPayload,
} from './utils/csvImportUtils';
import { isDedDocVerified } from './utils/deductUtils';
import { normalizeTaxIdDigits } from './utils/ipcCalculations';
import {
  countCompanyProjectReferences,
  formatCompanySnapshotForProject,
  normalizeCompanyNameKey,
} from './utils/companyUtils';
import {
  cascadeRenamePartnerInWorkspace,
  createPartnerPaymentSnapshot,
  findPartnerByNameOrTaxId,
  getPartnersForProjectScope,
  normalizeExpressVendorCode,
  normalizePartnerKey,
  normalizeTaxDigits,
  seedMissingPartnersFromWorkspace,
  upsertCoPayeePartnerInList,
} from './utils/partnerUtils';
import { Sidebar } from './components/Sidebar';
import { ProjectHubModule } from './components/ProjectHubModule';
import { CreateProjectModal } from './components/CreateProjectModal';
import { OverviewModule } from './components/OverviewModule';
import { BoqModule } from './components/BoqModule';
import { PurchaseOrderModule } from './components/PurchaseOrderModule';
import { PoMatrixAuditModule } from './components/PoMatrixAuditModule';
import {
  BillingAuditModule,
  BillingSaveActionMode,
  type VrModeTab,
} from './components/BillingAuditModule';
import { ContractorDeductModule } from './components/ContractorDeductModule';
import { DeliveryOrderModule, TrackSubTab } from './components/DeliveryOrderModule';
import { ExpressRrModule } from './components/ExpressRrModule';
import { PaymentRecordModule } from './components/PaymentRecordModule';
import { MonthlyExpenseModule } from './components/MonthlyExpenseModule';
import { CompanyMasterModule } from './components/CompanyMasterModule';
import { PartnerFormPayload, PartnerMasterModule } from './components/PartnerMasterModule';
import { MasterDataView, type MasterTab } from '../finance/components/MasterDataView';
import { UserManagementView } from '../finance/components/UserManagementView';
import MasterDataTab from '../fuel/components/MasterDataTab';
import MasterDataModal from '../fuel/components/MasterDataModal';
import type {
  MasterDataType as FuelMasterDataType,
  User as FuelUser,
} from '../fuel/types';
import { SubcontractModule } from './components/SubcontractModule';
import { SiteInspectionModule } from './components/SiteInspectionModule';
import { IpcPaymentModule } from './components/IpcPaymentModule';
import { PriceCatalogModule } from './components/PriceCatalogModule';
import { DocAttachmentProvider } from './contexts/DocAttachmentContext';
import { CompanyMasterProvider } from './contexts/CompanyMasterContext';
import { QuickJumpModal } from './components/QuickJumpModal';
import { ActionInboxBell } from './components/ActionInboxBell';
import { PurchaseRequisitionModule } from './components/PurchaseRequisitionModule';
import { ExpressPoModule } from './components/ExpressPoModule';
import { AdminApprovalCenterModule } from './components/AdminApprovalCenterModule';
import {
  ActionCenterItem,
  buildActionCenterData,
  buildProjectDailyStandup,
  computeRoleSectionBadges,
} from './utils/actionCenterUtils';

const SECTION_TITLES: Record<NavigationSection, string> = {
  overview: 'ภาพรวมโครงการ',
  admin_approval: 'ตรวจเอกสารจัดซื้อ',
  boq: DOCUMENT_LABELS.BOQ,
  pr: DOCUMENT_LABELS.PR,
  express_po: `ลงเลข ${DOCUMENT_LABELS.PO} (ระบบบัญชี)`,
  po: DOCUMENT_LABELS.PO,
  billing_vr: 'วางบิลวัสดุ & น้ำมัน (VR)',
  billing_frt: DOCUMENT_LABELS.FRT,
  express_rr: DOCUMENT_LABELS.RR,
  contractor_deduct: DOCUMENT_LABELS.DED,
  po_matrix: `ตารางคุมยอดตาม ${DOCUMENT_LABELS.PO}`,
  billing_audit: 'ตรวจชุดวางบิล (VR / FRT)',
  do_concrete: `รับเข้าคอนกรีต · ${DOCUMENT_LABELS.DO}`,
  do_general: `รับ-เบิกวัสดุทั่วไป · ${DOCUMENT_LABELS.DO}`,
  do_stone: `รับหิน-ทรายและตั๋วชั่ง · ${DOCUMENT_LABELS.DO}`,
  payment: 'บันทึกการจ่ายเงิน',
  expenses: 'ค่าใช้จ่ายรายเดือน',
  master_data: 'ข้อมูลหลักร่วม',
  companies: 'ข้อมูลบริษัท & บริษัทในเครือ',
  partners: 'ทะเบียนคู่ค้า & ผู้รับเหมา',
  subcontracts: 'สัญญาผู้รับเหมาช่วง',
  site_inspections: 'ตรวจรับงานผู้รับเหมา (QC)',
  ipc_payments: `${DOCUMENT_LABELS.IPC} และเงินประกัน`,
  prices: 'ราคากลาง',
};

type SharedMasterTab =
  | MasterTab
  | 'partners'
  | 'prices'
  | 'tanks'
  | 'vehicles'
  | 'drivers'
  | 'mechanics'
  | 'spareparts'
  | 'users';

export type ProcurementWorkspaceMode = 'project' | 'procurement' | 'master_data';

const PROJECT_WORKSPACE_SECTIONS = new Set<NavigationSection>([
  'overview',
  'boq',
  'pr',
  'do_concrete',
  'do_general',
  'do_stone',
  'subcontracts',
  'site_inspections',
  'contractor_deduct',
  'po',
]);

const PROCUREMENT_WORKSPACE_SECTIONS = new Set<NavigationSection>([
  'admin_approval',
  'pr',
  'express_po',
  'po',
  'po_matrix',
  'billing_vr',
  'billing_frt',
  'express_rr',
  'billing_audit',
  'ipc_payments',
  'contractor_deduct',
  'prices',
]);

export default function App({
  workspaceMode = 'project',
  initialSection = 'overview',
  selectedProjectId,
  onSelectedProjectIdChange,
  onSwitchWorkspace,
  onOpenFinance,
}: {
  workspaceMode?: ProcurementWorkspaceMode;
  initialSection?: NavigationSection;
  selectedProjectId?: string;
  onSelectedProjectIdChange?: (projectId: string) => void;
  onSwitchWorkspace?: (
    target: 'project' | 'procurement' | 'finance' | 'fuel',
    intent?: CrossSystemNavIntent
  ) => void;
  onOpenFinance?: (target?: { handoffId?: string; dbmId?: string }) => void;
} = {}) {
  const [authProfile, setAuthProfile] = useState<UserProfile | null>(null);
  const [dbLoadError, setDbLoadError] = useState('');
  const [reloadSeq, setReloadSeq] = useState(0);

  const [workspace, setWorkspace] = useState<ProjectWorkspaceData | null>(null);
  const workspaceRef = useRef<ProjectWorkspaceData | null>(null);
  workspaceRef.current = workspace;
  const procurementInstanceIdRef = useRef<string>(
    `proc-${workspaceMode}-${Math.random().toString(36).slice(2, 8)}`
  );

  const [activeProjectId, setActiveProjectId] = useState<string>(selectedProjectId || '');
  const [activeSection, setActiveSection] = useState<NavigationSection>(initialSection);

  const updateActiveProjectId = (nextId: string) => {
    setActiveProjectId(nextId);
    onSelectedProjectIdChange?.(nextId);
  };
  const [masterDataTab, setMasterDataTab] = useState<SharedMasterTab>('companies');
  const [masterPriceProjectId, setMasterPriceProjectId] = useState<string>('');
  const [masterUserDirectory, setMasterUserDirectory] = useState<'sdms' | 'finance'>('sdms');
  const [centralMasterData, setCentralMasterData] = useState<CentralMasterDataStore>(
    () => getCentralMasterDataStore()
  );
  const [centralFuelModal, setCentralFuelModal] = useState<{
    show: boolean;
    subTab: FuelMasterDataType;
    editIndex: number | null;
    activeData: any;
  }>({
    show: false,
    subTab: 'tanks',
    editIndex: null,
    activeData: null,
  });
  const [trackSubTab, setTrackSubTab] = useState<TrackSubTab>('do');
  const [selectedMatrixPoId, setSelectedMatrixPoId] = useState<string>('');
  const [role, setRole] = useState<UserRole>('admin');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [createDoSignal, setCreateDoSignal] = useState(0);
  const [externalDocTarget, setExternalDocTarget] = useState<{
    docId: string;
    signal: number;
  }>({ docId: '', signal: 0 });
  const [externalBillingTrackTarget, setExternalBillingTrackTarget] = useState<{
    track?: VrModeTab;
    signal: number;
  }>({ signal: 0 });
  const [fuelWorkspaceRevision, setFuelWorkspaceRevision] = useState(0);
  const [prefillIpcTarget, setPrefillIpcTarget] = useState<{
    inspectionId?: string;
    existingIpcId?: string;
    signal: number;
  }>({ signal: 0 });
  const [guardNotice, setGuardNotice] = useState('');
  const [quickJumpOpen, setQuickJumpOpen] = useState(false);

  const sharedMasterSyncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const syncSharedMasterData = (data: ProjectWorkspaceData) => {
    const syncTask = sharedMasterSyncQueueRef.current
      .catch(() => undefined)
      .then(() => syncProcurementMasterDataToFinance(data));
    sharedMasterSyncQueueRef.current = syncTask;
    void syncTask.catch((error) => {
      const detail = error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ';
      setGuardNotice(`ซิงก์ข้อมูลหลักร่วมไปยังการเงินไม่สำเร็จ: ${detail}`);
    });
  };

  const openCentralFuelModal = (
    subTab: FuelMasterDataType,
    editIndex: number | null = null
  ) => {
    const source = subTab === 'tanks'
      ? centralMasterData.tanks
      : subTab === 'vehicles'
        ? centralMasterData.vehicles
        : subTab === 'drivers'
          ? centralMasterData.drivers
          : subTab === 'mechanics'
            ? centralMasterData.mechanics
            : subTab === 'spareparts'
              ? centralMasterData.spareParts
              : centralMasterData.users;
    setCentralFuelModal({
      show: true,
      subTab,
      editIndex,
      activeData: editIndex !== null ? source[editIndex] : null,
    });
  };

  const handleCentralFuelMasterSubmit = (data: any) => {
    try {
      const subTab = centralFuelModal.subTab;
      const editIndex = centralFuelModal.editIndex;

      if (subTab === 'users') {
        const duplicateUser = centralMasterData.users.some(
          (u, idx) =>
            idx !== editIndex
            && u.Username.trim().toLowerCase() === String(data.Username || '').trim().toLowerCase()
        );
        if (duplicateUser) {
          setGuardNotice(`ข้อผิดพลาด: ชื่อผู้ใช้งาน "${data.Username}" มีอยู่ในระบบแล้ว`);
          return;
        }
      }
      if (subTab === 'spareparts') {
        const duplicatePart = centralMasterData.spareParts.some(
          (sp, idx) =>
            idx !== editIndex
            && sp.partCode.trim().toLowerCase() === String(data.partCode || '').trim().toLowerCase()
        );
        if (duplicatePart) {
          setGuardNotice(`ข้อผิดพลาด: รหัสอะไหล่ "${data.partCode}" มีอยู่ในระบบแล้ว`);
          return;
        }
      }

      const next = updateCentralMasterDataStore((current) => {
        const updated = { ...current };
        if (subTab === 'tanks') {
          updated.tanks = [...current.tanks];
          if (editIndex !== null) updated.tanks[editIndex] = data;
          else updated.tanks.push(data);
        } else if (subTab === 'vehicles') {
          updated.vehicles = [...current.vehicles];
          if (editIndex !== null) updated.vehicles[editIndex] = data;
          else updated.vehicles.push(data);
        } else if (subTab === 'drivers') {
          updated.drivers = [...current.drivers];
          if (editIndex !== null) updated.drivers[editIndex] = data;
          else updated.drivers.push(data);
        } else if (subTab === 'mechanics') {
          updated.mechanics = [...current.mechanics];
          if (editIndex !== null) updated.mechanics[editIndex] = data;
          else updated.mechanics.push(data);
        } else if (subTab === 'spareparts') {
          updated.spareParts = [...current.spareParts];
          if (editIndex !== null) updated.spareParts[editIndex] = data;
          else updated.spareParts.push(data);
        } else if (subTab === 'users') {
          updated.users = [...current.users];
          if (editIndex !== null) updated.users[editIndex] = data;
          else updated.users.push(data);
        }
        return updated;
      }, 'central');
      setCentralMasterData(next);
      setCentralFuelModal((prev) => ({ ...prev, show: false }));
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ';
      setGuardNotice(`บันทึกข้อมูลหลักไม่สำเร็จ: ${detail}`);
    }
  };

  const handleCentralFuelMasterDelete = (
    subTab: FuelMasterDataType,
    index: number
  ) => {
    const source = subTab === 'tanks'
      ? centralMasterData.tanks
      : subTab === 'vehicles'
        ? centralMasterData.vehicles
        : subTab === 'drivers'
          ? centralMasterData.drivers
          : subTab === 'mechanics'
            ? centralMasterData.mechanics
            : subTab === 'spareparts'
              ? centralMasterData.spareParts
              : centralMasterData.users;
    const target = source[index];
    const targetName = subTab === 'tanks'
      ? (target as any)?.['ชื่อคลัง/ถังเก็บ']
      : subTab === 'vehicles'
        ? (target as any)?.['ทะเบียน/รหัสเครื่องจักร']
        : subTab === 'drivers'
          ? (target as any)?.ชื่อพนักงานขับรถ
          : subTab === 'mechanics' || subTab === 'spareparts'
            ? (target as any)?.name
            : (target as any)?.Name;
    if (!window.confirm(`ยืนยันลบข้อมูลหลัก "${targetName || subTab}" หรือไม่?`)) return;

    try {
      const next = updateCentralMasterDataStore((current) => {
        const updated = { ...current };
        if (subTab === 'tanks') updated.tanks = current.tanks.filter((_, i) => i !== index);
        else if (subTab === 'vehicles') updated.vehicles = current.vehicles.filter((_, i) => i !== index);
        else if (subTab === 'drivers') updated.drivers = current.drivers.filter((_, i) => i !== index);
        else if (subTab === 'mechanics') updated.mechanics = current.mechanics.filter((_, i) => i !== index);
        else if (subTab === 'spareparts') updated.spareParts = current.spareParts.filter((_, i) => i !== index);
        else if (subTab === 'users') updated.users = current.users.filter((_, i) => i !== index);
        return updated;
      }, 'central');
      setCentralMasterData(next);
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ';
      setGuardNotice(`ลบข้อมูลหลักไม่สำเร็จ: ${detail}`);
    }
  };

  const generateCentralFuelId = (subTab: FuelMasterDataType): string => {
    const length = subTab === 'tanks'
      ? centralMasterData.tanks.length
      : subTab === 'vehicles'
        ? centralMasterData.vehicles.length
        : subTab === 'drivers'
          ? centralMasterData.drivers.length
          : subTab === 'mechanics'
            ? centralMasterData.mechanics.length
            : subTab === 'spareparts'
              ? centralMasterData.spareParts.length
              : centralMasterData.users.length;
    const suffix = String(length + 1).padStart(3, '0');
    if (subTab === 'tanks') return `TANK-${suffix}`;
    if (subTab === 'vehicles') return `VEH-${suffix}`;
    if (subTab === 'drivers') return `DRV-${suffix}`;
    if (subTab === 'mechanics') return `MEC-${suffix}`;
    if (subTab === 'spareparts') return `PRT-${suffix}`;
    return `USR-${suffix}`;
  };

  useEffect(() => {
    const handleCentralMasterDataUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{
        source?: string;
        store?: CentralMasterDataStore;
      }>).detail;
      if (!detail?.store || detail.source === 'procurement') return;

      setCentralMasterData(detail.store);
      // saveCentralMasterDataStore already synced and wrote Procurement workspace for fuel/finance updates;
      // just reload the persisted snapshot instead of overwriting/saving a second time.
      if (detail.source === 'fuel' || detail.source === 'finance') {
        void procurementRepo.loadWorkspace().then((fresh) => {
          workspaceRef.current = fresh;
          setWorkspace(fresh);
        });
      }
    };

    window.addEventListener(UNIFIED_MASTER_DATA_EVENT, handleCentralMasterDataUpdate);
    return () => {
      window.removeEventListener(UNIFIED_MASTER_DATA_EVENT, handleCentralMasterDataUpdate);
    };
  }, []);

  useEffect(() => {
    const handleProcurementWorkspaceSync = (event: Event) => {
      const detail = (event as CustomEvent<{ originInstanceId?: string }>).detail;
      if (detail?.originInstanceId === procurementInstanceIdRef.current) return;
      void procurementRepo.loadWorkspace().then((fresh) => {
        workspaceRef.current = fresh;
        setWorkspace(fresh);
      });
    };
    const handleStorageSync = (event: StorageEvent) => {
      if (event.key !== PROCUREMENT_WORKSPACE_STORAGE_KEY) return;
      void procurementRepo.loadWorkspace().then((fresh) => {
        workspaceRef.current = fresh;
        setWorkspace(fresh);
      });
    };
    const handleFuelWorkspaceSync = () => {
      setFuelWorkspaceRevision((n) => n + 1);
    };
    window.addEventListener(PROCUREMENT_WORKSPACE_SYNC_EVENT, handleProcurementWorkspaceSync);
    window.addEventListener('storage', handleStorageSync);
    window.addEventListener(FUEL_WORKSPACE_SYNC_EVENT, handleFuelWorkspaceSync);
    return () => {
      window.removeEventListener(PROCUREMENT_WORKSPACE_SYNC_EVENT, handleProcurementWorkspaceSync);
      window.removeEventListener('storage', handleStorageSync);
      window.removeEventListener(FUEL_WORKSPACE_SYNC_EVENT, handleFuelWorkspaceSync);
    };
  }, []);

  const applyProcurementNavIntent = (intent: (CrossSystemNavIntent & { nonce?: number }) | null) => {
    if (!intent) return;
    if (workspaceMode === 'master_data') {
      if (intent.targetWorkspace !== 'master_data') return;
      consumeCrossSystemNavigation('master_data', intent.nonce);
      if (intent.masterTab) {
        setMasterDataTab(intent.masterTab);
      }
      setActiveSection('master_data');
      return;
    }

    const expectedTarget = workspaceMode === 'project' ? 'project' : 'procurement';
    if (intent.targetWorkspace !== expectedTarget || !workspaceRef.current) return;
    consumeCrossSystemNavigation(expectedTarget, intent.nonce);
    if (intent.projectId && workspaceRef.current.projects.some((p) => p.id === intent.projectId)) {
      updateActiveProjectId(intent.projectId);
    } else if (!activeProjectId && workspaceRef.current.projects.length > 0) {
      updateActiveProjectId(workspaceRef.current.projects[0].id);
    }

    if (intent.section === 'companies' || intent.section === 'partners') {
      setMasterDataTab(intent.section);
      setActiveSection('master_data');
      return;
    }

    if (intent.section === 'ipc_payments' && intent.docId) {
      setExternalDocTarget({ docId: '', signal: 0 });
      const isExistingIpc = (workspaceRef.current.ipcDocs || []).some(
        (i) => i.id === intent.docId
      );
      setPrefillIpcTarget((prev) => ({
        existingIpcId: isExistingIpc ? intent.docId : undefined,
        inspectionId: isExistingIpc ? undefined : intent.docId,
        signal: prev.signal + 1,
      }));
      setActiveSection('ipc_payments');
      setTrackSubTab('do');
      return;
    }

    setActiveSection(intent.section);
    setTrackSubTab('do');
    if ('billingTrack' in intent && intent.billingTrack) {
      const nextTrack = intent.billingTrack;
      setExternalBillingTrackTarget((prev) => ({
        track: nextTrack,
        signal: prev.signal + 1,
      }));
    } else {
      setExternalBillingTrackTarget({ track: undefined, signal: 0 });
    }
    if (intent.docId) {
      setExternalDocTarget((prev) => ({ docId: intent.docId || '', signal: prev.signal + 1 }));
    } else {
      setExternalDocTarget({ docId: '', signal: 0 });
    }
  };

  useEffect(() => {
    if (!workspace) return;
    const expectedTarget =
      workspaceMode === 'master_data'
        ? 'master_data'
        : workspaceMode === 'project'
          ? 'project'
          : 'procurement';
    const pending = peekCrossSystemNavigation(expectedTarget);
    if (pending) {
      applyProcurementNavIntent(pending);
      return;
    }
    if (workspaceMode === 'procurement' && !activeProjectId && workspace.projects.length > 0) {
      const preferred =
        (selectedProjectId && workspace.projects.find((p) => p.id === selectedProjectId)) ||
        workspace.projects.find((p) => !p.isArchived && p.status === 'กำลังดำเนินงาน') ||
        workspace.projects.find((p) => !p.isArchived) ||
        workspace.projects[0];
      if (preferred) {
        updateActiveProjectId(preferred.id);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace, workspaceMode]);

  useEffect(() => {
    if (!selectedProjectId || selectedProjectId === activeProjectId) return;
    if (workspace?.projects.some((p) => p.id === selectedProjectId)) {
      setActiveProjectId(selectedProjectId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProjectId, workspace]);

  useEffect(() => {
    const expectedTarget =
      workspaceMode === 'master_data'
        ? 'master_data'
        : workspaceMode === 'project'
          ? 'project'
          : 'procurement';
    const onCrossNavigate = (event: Event) => {
      const detail = (event as CustomEvent<CrossSystemNavIntent & { nonce?: number }>).detail;
      if (detail?.targetWorkspace !== expectedTarget) return;
      if (workspaceMode !== 'master_data' && !workspaceRef.current) return;
      applyProcurementNavIntent(detail);
    };
    window.addEventListener(CROSS_SYSTEM_NAVIGATE_EVENT, onCrossNavigate);
    return () => window.removeEventListener(CROSS_SYSTEM_NAVIGATE_EVENT, onCrossNavigate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceMode]);
  useEffect(() => {
    let mounted = true;
    setDbLoadError('');
    procurementRepo
      .loadWorkspace()
      .then((data) => {
        if (!mounted) return;
        try {
          const existingLinks = getCrossSystemLinkMap();
          data.billingDocs.forEach((doc) => {
            if (doc.status === 'ตรวจครบแล้ว' && doc.rrNo?.trim() && !existingLinks[`billing:${doc.id}`]) {
              const billingHandoff = createBillingHandoffSnapshot(doc, data);
              if (billingHandoff) publishBillingHandoff(billingHandoff);
            }
          });
          (data.ipcDocs || []).forEach((doc) => {
            if (doc.status === 'APPROVED' && doc.isPrintVerified && !existingLinks[`ipc:${doc.id}`]) {
              const ipcHandoff = createIpcHandoffSnapshot(doc, data);
              if (ipcHandoff) publishIpcHandoff(ipcHandoff);
            }
          });
        } catch (error) {
          const detail = error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ';
          setGuardNotice(`เตรียมเอกสารสำหรับ Finance ไม่สำเร็จ: ${detail}`);
        }
        setWorkspace(data);
        syncSharedMasterData(data);
      })
      .catch((err) => {
        if (!mounted) return;
        setDbLoadError(
          err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลในเบราว์เซอร์ได้'
        );
      });
    return () => {
      mounted = false;
    };
  }, [
    reloadSeq,
  ]);

  useEffect(() => {
    if (!guardNotice) return;
    const t = window.setTimeout(() => setGuardNotice(''), 6000);
    return () => window.clearTimeout(t);
  }, [guardNotice]);

  useEffect(() => {
    if (!activeProjectId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickJumpOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeProjectId]);

  const persist = (
    updater: (prev: ProjectWorkspaceData) => ProjectWorkspaceData,
    afterPersist?: (savedWorkspace: ProjectWorkspaceData) => void
  ) => {
    let scheduled = false;
    setWorkspace((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      if (!scheduled) {
        scheduled = true;
        queueMicrotask(() => {
          void procurementRepo
            .saveWorkspace(next)
            .then(() => {
              workspaceRef.current = next;
              syncSharedMasterData(next);
              window.dispatchEvent(
                new CustomEvent(PROCUREMENT_WORKSPACE_SYNC_EVENT, {
                  detail: { originInstanceId: procurementInstanceIdRef.current },
                })
              );
              window.dispatchEvent(new Event('btc-swiftflow:billing-status-updated'));
              try {
                afterPersist?.(next);
              } catch (error) {
                const detail = error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ';
                setGuardNotice(`บันทึกข้อมูลแล้ว แต่ส่งต่อ Finance ไม่สำเร็จ: ${detail}`);
              }
            })
            .catch((err) => {
              const rawMsg =
                err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลลงเครื่องได้';
              setGuardNotice(`บันทึกข้อมูลในเครื่องไม่สำเร็จ: ${rawMsg}`);
            });
        });
      }
      return next;
    });
  };

  const handleUpdateAppSettings = (nextSettings: AppSettings) => {
    persist((prev) => ({ ...prev, appSettings: nextSettings }));
  };

  const syncDriveField = (_params: object) => {};

  // Enforce RBAC & workspace-mode route guard
  useEffect(() => {
    if (workspaceMode === 'master_data') {
      if (activeSection !== 'master_data') {
        setActiveSection('master_data');
      }
      return;
    }
    if (role !== 'admin' && activeSection === 'admin_approval') {
      setActiveSection(workspaceMode === 'procurement' ? 'express_po' : 'overview');
      return;
    }
    if (role === 'site') {
      const allowedSubTab =
        trackSubTab === 'do' ||
        (activeSection === 'do_concrete' && trackSubTab === 'checklist');
      if (!allowedSubTab) {
        setTrackSubTab('do');
      }
      if (!PROJECT_WORKSPACE_SECTIONS.has(activeSection)) {
        setActiveSection('overview');
        return;
      }
    }
    if (workspaceMode === 'project' && activeSection !== 'master_data') {
      if (!PROJECT_WORKSPACE_SECTIONS.has(activeSection)) {
        setActiveSection('overview');
      }
    } else if (workspaceMode === 'procurement' && activeSection !== 'master_data') {
      if (!PROCUREMENT_WORKSPACE_SECTIONS.has(activeSection)) {
        setActiveSection(role === 'admin' ? 'admin_approval' : 'express_po');
      }
    }
  }, [role, activeSection, trackSubTab, workspaceMode]);

  const globalCompanies = useMemo(
    () =>
      workspace?.companies ?? [],
    [workspace?.companies]
  );

  const activeProject = useMemo(() => {
    if (!workspace || !activeProjectId) return null;
    return workspace.projects.find((p) => p.id === activeProjectId) || null;
  }, [workspace, activeProjectId]);

  const projectBoq = useMemo(
    () =>
      (workspace?.boqItems || []).filter((b) => b.projectId === activeProject?.id),
    [workspace, activeProject]
  );

  const projectPrs = useMemo(
    () =>
      (workspace?.purchaseRequisitions || []).filter(
        (pr) => pr.projectId === activeProject?.id
      ),
    [workspace, activeProject]
  );

  const projectPos = useMemo(
    () =>
      (workspace?.purchaseOrders || []).filter(
        (p) => p.projectId === activeProject?.id
      ),
    [workspace, activeProject]
  );

  const projectDos = useMemo(
    () =>
      (workspace?.deliveryOrders || []).filter(
        (d) => d.projectId === activeProject?.id
      ),
    [workspace, activeProject]
  );

  const projectBills = useMemo(
    () =>
      (workspace?.billingDocs || []).filter(
        (b) => b.projectId === activeProject?.id
      ),
    [workspace, activeProject]
  );

  const billingDeliveryOrders = useMemo(() => {
    if (!activeProject) return projectDos;
    const fuelDos = loadApprovedFuelReceiptsAsDos(
      activeProject,
      projectBills,
      workspace?.projects || [activeProject]
    );
    const repairAndPartsDos = loadRepairAndPartsAsDos(
      activeProject,
      projectBills,
      workspace?.projects || [activeProject]
    );
    const extraDos = [...fuelDos, ...repairAndPartsDos];
    return extraDos.length > 0 ? [...projectDos, ...extraDos] : projectDos;
  }, [activeProject, projectDos, projectBills, workspace?.projects, fuelWorkspaceRevision]);

  const projectDeducts = useMemo(
    () =>
      (workspace?.deductionDocs || []).filter(
        (d) => d.projectId === activeProject?.id
      ),
    [workspace, activeProject]
  );

  const projectIssues = useMemo(
    () =>
      (workspace?.materialIssues || []).filter(
        (m) => m.projectId === activeProject?.id
      ),
    [workspace, activeProject]
  );

  const projectConcretePrices = useMemo(
    () =>
      (workspace?.concretePrices || []).filter(
        (c) => c.projectId === activeProject?.id
      ),
    [workspace, activeProject]
  );

  const projectContractorPrices = useMemo(
    () =>
      (workspace?.contractorPrices || []).filter(
        (c) => c.projectId === activeProject?.id
      ),
    [workspace, activeProject]
  );

  const projectFreightPrices = useMemo(
    () =>
      (workspace?.freightPrices || []).filter(
        (f) => f.projectId === activeProject?.id
      ),
    [workspace, activeProject]
  );

  const projectStonePrices = useMemo(
    () =>
      (workspace?.stonePrices || []).filter(
        (s) => s.projectId === activeProject?.id
      ),
    [workspace, activeProject]
  );

  const projectExpenses = useMemo(
    () =>
      (workspace?.manualExpenses || []).filter(
        (e) => e.projectId === activeProject?.id
      ),
    [workspace, activeProject]
  );

  const hubGlobalPartners = useMemo(
    () =>
      getPartnersForProjectScope(workspace?.partners || [], undefined, {
        includeAllPendingSiteQuick: true,
      }),
    [workspace]
  );

  const projectPartners = useMemo(
    () => getPartnersForProjectScope(workspace?.partners || [], activeProject?.id),
    [workspace, activeProject]
  );

  const projectSubcontracts = useMemo(
    () =>
      (workspace?.subcontracts || []).filter(
        (s) => s.projectId === activeProject?.id
      ),
    [workspace, activeProject]
  );

  const projectInspections = useMemo(
    () =>
      (workspace?.siteInspections || []).filter(
        (i) => i.projectId === activeProject?.id
      ),
    [workspace, activeProject]
  );

  const projectIpcDocs = useMemo(
    () =>
      (workspace?.ipcDocs || []).filter(
        (ipc) => ipc.projectId === activeProject?.id
      ),
    [workspace, activeProject]
  );

  const projectRetentionEntries = useMemo(
    () =>
      (workspace?.retentionEntries || []).filter(
        (ret) => ret.projectId === activeProject?.id
      ),
    [workspace, activeProject]
  );

  const sectionBadges = useMemo<Partial<Record<NavigationSection, number>>>(() => {
    if (!activeProject) return {};
    return computeRoleSectionBadges({
      role,
      purchaseRequisitions: projectPrs,
      purchaseOrders: projectPos,
      deliveryOrders: projectDos,
      deductionDocs: projectDeducts,
      siteInspections: projectInspections,
      subcontracts: projectSubcontracts,
      billingDocs: projectBills,
      ipcDocs: projectIpcDocs,
      manualExpenses: projectExpenses,
      partners: projectPartners,
    });
  }, [
    activeProject,
    role,
    projectPrs,
    projectPos,
    projectDos,
    projectDeducts,
    projectInspections,
    projectSubcontracts,
    projectBills,
    projectIpcDocs,
    projectExpenses,
    projectPartners,
  ]);

  const actionCenterSummary = useMemo(
    () =>
      buildActionCenterData({
        role,
        purchaseRequisitions: projectPrs,
        purchaseOrders: projectPos,
        deliveryOrders: projectDos,
        materialIssues: projectIssues,
        deductionDocs: projectDeducts,
        billingDocs: projectBills,
        siteInspections: projectInspections,
        subcontracts: projectSubcontracts,
        ipcDocs: projectIpcDocs,
        manualExpenses: projectExpenses,
        boqItems: projectBoq,
        partners: projectPartners,
      }),
    [
      role,
      projectPrs,
      projectPos,
      projectDos,
      projectIssues,
      projectDeducts,
      projectBills,
      projectInspections,
      projectSubcontracts,
      projectIpcDocs,
      projectExpenses,
      projectBoq,
      projectPartners,
    ]
  );

  const dailyStandupDigest = useMemo(
    () =>
      buildProjectDailyStandup({
        role,
        purchaseRequisitions: projectPrs,
        purchaseOrders: projectPos,
        deliveryOrders: projectDos,
        materialIssues: projectIssues,
        deductionDocs: projectDeducts,
        billingDocs: projectBills,
        siteInspections: projectInspections,
        subcontracts: projectSubcontracts,
        ipcDocs: projectIpcDocs,
        manualExpenses: projectExpenses,
        boqItems: projectBoq,
        partners: projectPartners,
      }),
    [
      role,
      projectPrs,
      projectPos,
      projectDos,
      projectIssues,
      projectDeducts,
      projectBills,
      projectInspections,
      projectSubcontracts,
      projectIpcDocs,
      projectExpenses,
      projectBoq,
      projectPartners,
    ]
  );

  if (dbLoadError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-rose-200 rounded-xl p-6 space-y-4 shadow-sm">
          <div className="text-sm font-bold text-rose-800">
            ไม่สามารถโหลดข้อมูลในเครื่องได้
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">{dbLoadError}</p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setReloadSeq((n) => n + 1)}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              ลองโหลดใหม่
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!workspace) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-600">
        กำลังเตรียมพื้นที่ทำงานโครงการ...
      </div>
    );
  }

  const routeSectionTarget = (
    section: NavigationSection,
    subTab: TrackSubTab = 'do',
    matrixPoId?: string,
    docId?: string
  ) => {
    if (section === 'payment' || section === 'expenses') {
      if (onOpenFinance) {
        onOpenFinance();
      } else {
        setGuardNotice('งานบัญชีและการเงินอยู่ในพื้นที่ Finance ไม่ใช่ในโครงการและจัดซื้อ');
      }
      return;
    }

    if (
      workspaceMode === 'project' &&
      section !== 'master_data' &&
      !PROJECT_WORKSPACE_SECTIONS.has(section) &&
      onSwitchWorkspace
    ) {
      onSwitchWorkspace('procurement', {
        targetWorkspace: 'procurement',
        projectId: activeProject?.id,
        section,
        docId,
      });
      return;
    }

    if (
      workspaceMode === 'procurement' &&
      section !== 'master_data' &&
      !PROCUREMENT_WORKSPACE_SECTIONS.has(section) &&
      onSwitchWorkspace
    ) {
      onSwitchWorkspace('project', {
        targetWorkspace: 'project',
        projectId: activeProject?.id,
        section,
        docId,
      });
      return;
    }

    setExternalDocTarget(docId ? { docId, signal: Date.now() } : { docId: '', signal: 0 });
    if (section === 'companies' || section === 'partners') {
      setMasterDataTab(section);
      setActiveSection('master_data');
    } else {
      setActiveSection(section);
    }
    if (section === 'po_matrix') {
      setSelectedMatrixPoId(matrixPoId ?? '');
    }
    if (role === 'site') {
      setTrackSubTab(section === 'do_concrete' && subTab === 'checklist' ? 'checklist' : 'do');
    } else {
      setTrackSubTab(subTab);
    }
  };

  const handleNavigateSection = (
    section: NavigationSection,
    subTab: TrackSubTab = 'do',
    matrixPoId?: string
  ) => {
    routeSectionTarget(section, subTab, matrixPoId);
  };

  const handleSelectActionCenterItem = (item: ActionCenterItem) => {
    const safeSection: NavigationSection =
      role === 'site' && item.section === 'po_matrix' ? 'po' : item.section;

    if (safeSection === 'payment' || safeSection === 'expenses') {
      if (onOpenFinance) {
        onOpenFinance();
      } else {
        setGuardNotice('งานบัญชีและการเงินอยู่ในพื้นที่ Finance ไม่ใช่ในโครงการและจัดซื้อ');
      }
      return;
    }
    if (
      workspaceMode === 'project' &&
      !PROJECT_WORKSPACE_SECTIONS.has(safeSection) &&
      onSwitchWorkspace
    ) {
      onSwitchWorkspace('procurement', {
        targetWorkspace: 'procurement',
        projectId: activeProject?.id,
        section: safeSection,
        docId: item.docId,
      });
      return;
    }
    if (
      workspaceMode === 'procurement' &&
      !PROCUREMENT_WORKSPACE_SECTIONS.has(safeSection) &&
      onSwitchWorkspace
    ) {
      onSwitchWorkspace('project', {
        targetWorkspace: 'project',
        projectId: activeProject?.id,
        section: safeSection,
        docId: item.docId,
      });
      return;
    }
    if (safeSection === 'po_matrix') {
      handleNavigateSection('po_matrix', 'do', item.matrixPoId);
      return;
    }
    if (safeSection === 'ipc_payments' && item.docId) {
      setExternalDocTarget({ docId: '', signal: 0 });
      setPrefillIpcTarget((prev) => ({
        existingIpcId: item.docId,
        signal: prev.signal + 1,
      }));
      setActiveSection('ipc_payments');
      setTrackSubTab('do');
      return;
    }
    setActiveSection(safeSection);
    if (role === 'site') {
      setTrackSubTab(
        safeSection === 'do_concrete' && item.subTab === 'checklist' ? 'checklist' : 'do'
      );
    } else {
      setTrackSubTab(item.subTab || 'do');
    }
    if (item.docId) {
      setExternalDocTarget((prev) => ({ docId: item.docId || '', signal: prev.signal + 1 }));
    } else {
      setExternalDocTarget({ docId: '', signal: 0 });
    }
  };

  const handleOpenBillingDoc = (doc: BillingAuditDoc) => {
    if (role === 'site') return;
    routeSectionTarget(
      doc.billingLeg === 'freight' ? 'billing_frt' : 'billing_vr',
      'do',
      undefined,
      doc.id
    );
  };

  const handleOpenIpcFromInspection = (insp: SiteInspectionEntry) => {
    if (role === 'site') {
      setGuardNotice('สิทธิ์ Site ไม่สามารถเปิดหรือสร้างใบเบิกงวด (IPC) ได้');
      return;
    }
    if (insp.status === 'CLAIMED_IPC') {
      const matched = projectIpcDocs.find(
        (ipc) =>
          (insp.claimedIpcNo && ipc.docNo === insp.claimedIpcNo) ||
          ipc.inspectionIds.includes(insp.id)
      );
      if (matched) {
        if (workspaceMode === 'project' && onSwitchWorkspace) {
          onSwitchWorkspace('procurement', {
            targetWorkspace: 'procurement',
            projectId: activeProject?.id,
            section: 'ipc_payments',
            docId: matched.id,
          });
          return;
        }
        setPrefillIpcTarget((prev) => ({
          existingIpcId: matched.id,
          signal: prev.signal + 1,
        }));
        setActiveSection('ipc_payments');
      } else {
        setGuardNotice('ไม่พบใบเบิกงวด (IPC) ที่เชื่อมโยงกับใบตรวจรับงานนี้');
      }
      return;
    }
    if (insp.status !== 'APPROVED') {
      setGuardNotice(
        'ต้องรอ Admin อนุมัติใบตรวจรับงาน QC ก่อน จึงจะส่งไปสร้างแบบร่างใบเบิกงวด (IPC) ได้'
      );
      return;
    }
    const existingDraft = projectIpcDocs.find(
      (ipc) =>
        (ipc.status === 'DRAFT' || ipc.status === 'REVISION_REQUIRED') &&
        ipc.inspectionIds.includes(insp.id)
    );
    if (workspaceMode === 'project' && onSwitchWorkspace) {
      onSwitchWorkspace('procurement', {
        targetWorkspace: 'procurement',
        projectId: activeProject?.id,
        section: 'ipc_payments',
        docId: existingDraft?.id || insp.id,
      });
      return;
    }
    setPrefillIpcTarget((prev) => ({
      inspectionId: existingDraft ? undefined : insp.id,
      existingIpcId: existingDraft?.id,
      signal: prev.signal + 1,
    }));
    setActiveSection('ipc_payments');
  };

  const handleSelectProject = (projectId: string) => {
    updateActiveProjectId(projectId);
    if (workspaceMode === 'procurement') {
      if (!PROCUREMENT_WORKSPACE_SECTIONS.has(activeSection)) {
        setActiveSection(role === 'admin' ? 'admin_approval' : 'express_po');
      }
    } else {
      setActiveSection('overview');
    }
    setTrackSubTab('do');
    setSelectedMatrixPoId('');
    setGuardNotice('');
    setMobileMenuOpen(false);
  };

  const handleBackToHub = () => {
    updateActiveProjectId('');
    setTrackSubTab('do');
    setSelectedMatrixPoId('');
    setGuardNotice('');
    setMobileMenuOpen(false);
  };

  const handleCreateProject = (
    payload: Omit<Project, 'id' | 'createdAt' | 'status'>
  ) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถสร้างโครงการใหม่ได้');
      return;
    }
    const newProj: Project = {
      ...payload,
      id: `proj-${Date.now()}`,
      status: 'กำลังดำเนินงาน',
      createdAt: new Date().toISOString(),
    };
    persist((prev) => ({
      ...prev,
      projects: [newProj, ...prev.projects],
    }));
    updateActiveProjectId(newProj.id);
    setShowCreateProject(false);
    setEditingProject(null);
    setActiveSection(
      workspaceMode === 'procurement'
        ? role === 'admin'
          ? 'admin_approval'
          : 'express_po'
        : 'overview'
    );
  };

  const handleUpdateProject = (
    id: string,
    payload: Omit<Project, 'id' | 'createdAt'>
  ) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถแก้ไขข้อมูลโครงการได้');
      return;
    }
    persist((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === id ? { ...p, ...payload, id: p.id, createdAt: p.createdAt } : p
      ),
    }));
    setShowCreateProject(false);
    setEditingProject(null);
  };

  const handleToggleProjectStatus = (id: string) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถปิดหรือเปิดสถานะโครงการได้');
      return;
    }
    persist((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== id) return p;
        if (p.isArchived) return p;
        return {
          ...p,
          status: p.status === 'ปิดโครงการ' ? 'กำลังดำเนินงาน' : 'ปิดโครงการ',
        };
      }),
    }));
  };

  const handleToggleArchiveProject = (id: string) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถจัดเก็บหรือนำโครงการออกจากคลังได้');
      return;
    }
    const target = workspace.projects.find((p) => p.id === id);
    if (!target) return;
    const willArchive = !target.isArchived;

    persist((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== id) return p;
        if (!p.isArchived) {
          return {
            ...p,
            status: 'ปิดโครงการ',
            isArchived: true,
            archivedAt: getTodayIso(),
          };
        }
        return {
          ...p,
          status: 'ปิดโครงการ',
          isArchived: false,
          archivedAt: undefined,
        };
      }),
    }));

    if (willArchive) {
      if (activeProjectId === id) {
        setActiveProjectId('');
      }
      setGuardNotice(
        `จัดเก็บโครงการ [${target.code}] เข้าคลังเรียบร้อยแล้ว (สถานะ: ปิดโครงการ / อ่านอย่างเดียว)`
      );
    } else {
      setGuardNotice(
        `นำโครงการ [${target.code}] ออกจากคลังแล้ว (ยังคงสถานะปิดโครงการ หากต้องการใช้งานต่อให้กด "เปิดดำเนินงาน")`
      );
    }
  };

  const handleDeleteEmptyProject = (id: string) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถลบโครงการได้');
      return;
    }
    const target = workspace.projects.find((p) => p.id === id);
    if (!target) return;

    const eligibility = getProjectDeletionEligibility(id, workspace);
    if (!eligibility.canDelete) {
      setGuardNotice(
        `ไม่สามารถลบโครงการ [${target.code}] ได้ เนื่องจากมีธุรกรรมค้างอยู่: ${eligibility.blockingReasons.join(', ')} (กรุณาใช้ "จัดเก็บเข้าคลัง" แทน)`
      );
      return;
    }

    persist((prev) => {
      const innerElig = getProjectDeletionEligibility(id, prev);
      if (!innerElig.canDelete) return prev;

      return {
        ...prev,
        projects: prev.projects.filter((p) => p.id !== id),
        boqItems: prev.boqItems.filter((b) => b.projectId !== id),
        concretePrices: prev.concretePrices.filter((x) => x.projectId !== id),
        contractorPrices: prev.contractorPrices.filter((x) => x.projectId !== id),
        freightPrices: prev.freightPrices.filter((x) => x.projectId !== id),
        stonePrices: prev.stonePrices.filter((x) => x.projectId !== id),
        partners: (prev.partners || [])
          .filter((pt) => {
            const isLocalScope =
              pt.scope === 'PROJECT' || (pt.scope === undefined && pt.source === 'SITE_QUICK');
            const origin = pt.originProjectId || pt.projectId;
            return !(isLocalScope && origin === id);
          })
          .map((pt) => {
            const hasOverride = Boolean(pt.projectOverrides && pt.projectOverrides[id]);
            const hasProjectId = pt.projectId === id;
            if (!hasOverride && !hasProjectId) return pt;
            const nextOverrides = pt.projectOverrides
              ? { ...pt.projectOverrides }
              : undefined;
            if (nextOverrides) {
              delete nextOverrides[id];
            }
            return {
              ...pt,
              projectId: hasProjectId ? undefined : pt.projectId,
              projectOverrides:
                nextOverrides && Object.keys(nextOverrides).length > 0
                  ? nextOverrides
                  : undefined,
            };
          }),
      };
    });

    if (activeProjectId === id) {
      setActiveProjectId('');
    }
    setGuardNotice(`ลบโครงการเปล่า [${target.code}] ออกจากระบบถาวรเรียบร้อยแล้ว`);
  };

  const handleAddCompany = (
    payload: Omit<CompanyProfile, 'id' | 'createdAt' | 'updatedAt'>
  ) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถเพิ่มข้อมูลบริษัท & บริษัทในเครือได้');
      return;
    }
    const nowIso = new Date().toISOString();
    const newComp: CompanyProfile = {
      ...payload,
      id: `comp-${Date.now()}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    persist((prev) => {
      const base =
        prev.companies && prev.companies.length > 0
          ? prev.companies
          : [];
      const updatedExisting = base.map((c) => ({
        ...c,
        companyRole:
          payload.companyRole === 'MAIN' && c.companyRole === 'MAIN'
            ? ('AFFILIATE' as const)
            : c.companyRole,
        isDefault: payload.isDefault ? false : c.isDefault,
      }));
      return {
        ...prev,
        companies: [...updatedExisting, newComp],
      };
    });
  };

  const handleUpdateCompany = (
    id: string,
    payload: Omit<CompanyProfile, 'id' | 'createdAt' | 'updatedAt'>
  ) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถแก้ไขข้อมูลบริษัท & บริษัทในเครือได้');
      return;
    }
    const nowIso = new Date().toISOString();
    persist((prev) => {
      const base =
        prev.companies && prev.companies.length > 0
          ? prev.companies
          : [];
      const oldComp = base.find((c) => c.id === id);
      const updatedComp: CompanyProfile = {
        ...(oldComp || { id, createdAt: nowIso }),
        ...payload,
        id,
        updatedAt: nowIso,
      };
      const nextCompanies = base.map((c) => {
        if (c.id === id) return updatedComp;
        return {
          ...c,
          companyRole:
            payload.companyRole === 'MAIN' && c.companyRole === 'MAIN'
              ? ('AFFILIATE' as const)
              : c.companyRole,
          isDefault: payload.isDefault ? false : c.isDefault,
        };
      });

      const snap = formatCompanySnapshotForProject(updatedComp);
      const oldNameKey = oldComp ? normalizeCompanyNameKey(oldComp.name) : '';
      const nextProjects = prev.projects.map((p) => {
        if (p.status === 'ปิดโครงการ') return p;
        const matches =
          p.companyId === id ||
          (!p.companyId && oldNameKey && normalizeCompanyNameKey(p.companyName) === oldNameKey);
        if (!matches) return p;
        return {
          ...p,
          ...snap,
          companySignatory:
            p.companySignatory && p.companySignatory !== oldComp?.signatory
              ? p.companySignatory
              : snap.companySignatory,
        };
      });

      return {
        ...prev,
        companies: nextCompanies,
        projects: nextProjects,
      };
    });
  };

  const handleDeleteCompany = (id: string) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถลบข้อมูลบริษัทได้');
      return;
    }
    persist((prev) => {
      const base =
        prev.companies && prev.companies.length > 0
          ? prev.companies
          : [];
      const target = base.find((c) => c.id === id);
      if (!target) return prev;
      if (countCompanyProjectReferences(prev.projects, target).length > 0) {
        return prev;
      }
      const nextCompanies = base.filter((c) => c.id !== id);
      return {
        ...prev,
        companies: nextCompanies,
      };
    });
  };

  const handleAddPartner = (
    payload: Partial<PartnerFormPayload> & {
      name: string;
      roles: PartnerRole[];
      source: 'MASTER' | 'SITE_QUICK';
    }
  ) => {
    if (activeProject && activeProject.status === 'ปิดโครงการ') {
      setGuardNotice(
        `ไม่สามารถเพิ่มรายชื่อคู่ค้า/ผู้รับเหมาได้ เนื่องจากโครงการ [${activeProject.code}] มีสถานะ "ปิดโครงการ" (โหมดอ่านอย่างเดียว)`
      );
      return;
    }
    const cleanName = payload.name.trim();
    if (!cleanName) return;
    const key = normalizePartnerKey(cleanName);
    const nowIso = new Date().toISOString();
    const targetScope: 'GLOBAL' | 'PROJECT' =
      payload.source === 'SITE_QUICK' ? 'PROJECT' : payload.scope || 'GLOBAL';
    const isAdmin = role === 'admin';
    const allowedBanks = isAdmin ? payload.bankAccounts : undefined;
    const allowedBankBookUrl = isAdmin ? payload.bankBookAttachmentDataUrl : undefined;
    const allowedBankBookName = isAdmin ? payload.bankBookAttachmentName : undefined;

    const newPartnerId = `ptn-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const cleanCodeKey = normalizeExpressVendorCode(payload.vendorCode);
    const listSnapshot = workspace?.partners || [];
    const matchExistingPartner = (p: NonNullable<typeof workspace.partners>[number]) => {
      const pIsGlobal =
        p.scope === 'GLOBAL' || (p.scope === undefined && p.source !== 'SITE_QUICK');
      const scopeMatches =
        targetScope === 'GLOBAL'
          ? pIsGlobal
          : pIsGlobal || Boolean(activeProject?.id && (p.originProjectId || p.projectId) === activeProject.id);
      if (!scopeMatches) return false;
      const pCode = normalizeExpressVendorCode(p.vendorCode);
      if (cleanCodeKey) {
        if (pCode === cleanCodeKey) return true;
        if (!pCode && normalizePartnerKey(p.name) === key) return true;
        return false;
      }
      return normalizePartnerKey(p.name) === key;
    };
    const existingSnap = listSnapshot.find(matchExistingPartner);
    const targetPartnerIdForSync = existingSnap?.id || newPartnerId;
    const scopeProjId = activeProject?.id || 'GLOBAL';
    const scopeProjCode = activeProject?.code || 'GLOBAL_PARTNERS';

    persist((prev) => {
      const list = prev.partners || [];
      const existing = list.find(matchExistingPartner);

      if (existing) {
        const mergedRoles = Array.from(new Set([...existing.roles, ...payload.roles]));
        const nextBankAccounts =
          isAdmin && payload.bankAccounts !== undefined
            ? payload.bankAccounts
            : existing.bankAccounts;
        const bankChanged =
          isAdmin &&
          (payload.bankAccounts !== undefined ||
            payload.bankBookAttachmentDataUrl !== undefined);
        return {
          ...prev,
          partners: list.map((p) =>
            p.id === existing.id
              ? {
                  ...p,
                  scope:
                    payload.source === 'MASTER' || p.scope === 'GLOBAL'
                      ? 'GLOBAL'
                      : p.scope || 'PROJECT',
                  projectId:
                    payload.source === 'MASTER' || p.scope === 'GLOBAL'
                      ? undefined
                      : p.projectId || activeProject?.id,
                  originProjectId: p.originProjectId || p.projectId || activeProject?.id,
                  linkedCompanyId: payload.linkedCompanyId ?? p.linkedCompanyId,
                  vendorCode: payload.vendorCode?.trim() || p.vendorCode,
                  roles: mergedRoles,
                  isActive: payload.isActive ?? true,
                  creditDays: payload.creditDays ?? p.creditDays,
                  taxEntityType: payload.taxEntityType ?? p.taxEntityType,
                  taxId: payload.taxId?.trim() || p.taxId,
                  branchCode: payload.branchCode?.trim() || p.branchCode,
                  branchName: payload.branchName?.trim() || p.branchName,
                  isVatRegistered: payload.isVatRegistered ?? p.isVatRegistered,
                  defaultWhtRate: payload.defaultWhtRate ?? p.defaultWhtRate,
                  address: payload.address?.trim() || p.address,
                  contactPerson: payload.contactPerson?.trim() || p.contactPerson,
                  phone: payload.phone?.trim() || p.phone,
                  email: payload.email?.trim() || p.email,
                  bankAccounts: nextBankAccounts,
                  taxDocAttachmentDataUrl:
                    payload.taxDocAttachmentDataUrl ?? p.taxDocAttachmentDataUrl,
                  taxDocAttachmentName:
                    payload.taxDocAttachmentDataUrl !== undefined
                      ? payload.taxDocAttachmentName
                      : p.taxDocAttachmentName,
                  bankBookAttachmentDataUrl: isAdmin
                    ? payload.bankBookAttachmentDataUrl ?? p.bankBookAttachmentDataUrl
                    : p.bankBookAttachmentDataUrl,
                  bankBookAttachmentName: isAdmin
                    ? payload.bankBookAttachmentDataUrl !== undefined
                      ? payload.bankBookAttachmentName
                      : p.bankBookAttachmentName
                    : p.bankBookAttachmentName,
                  bankUpdatedAt: bankChanged ? nowIso : p.bankUpdatedAt,
                  bankUpdatedBy: bankChanged ? 'ผู้บริหาร (Admin)' : p.bankUpdatedBy,
                  projectOverrides: payload.projectOverrides ?? p.projectOverrides,
                  source:
                    payload.source === 'MASTER' || p.source === 'MASTER'
                      ? 'MASTER'
                      : 'SITE_QUICK',
                  updatedAt: nowIso,
                }
              : p
          ),
        };
      }

      const created: PartnerMasterEntry = {
        id: newPartnerId,
        scope: targetScope,
        originProjectId: activeProject?.id,
        projectId: targetScope === 'PROJECT' ? activeProject?.id : undefined,
        linkedCompanyId: payload.linkedCompanyId || undefined,
        name: cleanName,
        vendorCode: payload.vendorCode?.trim() || undefined,
        roles: payload.roles.length > 0 ? Array.from(new Set(payload.roles)) : ['SUPPLIER'],
        creditDays:
          payload.creditDays && payload.creditDays > 0 ? payload.creditDays : undefined,
        taxEntityType: payload.taxEntityType,
        taxId: payload.taxId?.trim() || undefined,
        branchCode: payload.branchCode?.trim() || undefined,
        branchName: payload.branchName?.trim() || undefined,
        isVatRegistered: payload.isVatRegistered,
        defaultWhtRate: payload.defaultWhtRate,
        address: payload.address?.trim() || undefined,
        contactPerson: payload.contactPerson?.trim() || undefined,
        phone: payload.phone?.trim() || undefined,
        email: payload.email?.trim() || undefined,
        bankAccounts: allowedBanks,
        taxDocAttachmentDataUrl: payload.taxDocAttachmentDataUrl || undefined,
        taxDocAttachmentName: payload.taxDocAttachmentDataUrl
          ? payload.taxDocAttachmentName
          : undefined,
        bankBookAttachmentDataUrl: allowedBankBookUrl || undefined,
        bankBookAttachmentName: allowedBankBookUrl ? allowedBankBookName : undefined,
        bankUpdatedAt: allowedBanks?.length || allowedBankBookUrl ? nowIso : undefined,
        bankUpdatedBy:
          allowedBanks?.length || allowedBankBookUrl ? 'ผู้บริหาร (Admin)' : undefined,
        projectOverrides: payload.projectOverrides,
        isActive: payload.isActive ?? true,
        source: payload.source,
        createdAt: nowIso,
      };
      return {
        ...prev,
        partners: [...list, created],
      };
    });

    if (payload.taxDocAttachmentDataUrl && payload.taxDocAttachmentDataUrl !== existingSnap?.taxDocAttachmentDataUrl) {
      syncDriveField({
        projectId: scopeProjId,
        projectCode: scopeProjCode,
        docKind: 'PARTNER_TAX',
        docId: `${targetPartnerIdForSync}-tax`,
        docNo: payload.vendorCode?.trim() || cleanName,
        docDate: nowIso.slice(0, 10),
        dataUrl: payload.taxDocAttachmentDataUrl,
        fileName: payload.taxDocAttachmentName,
        previousUrl: existingSnap?.taxDocAttachmentDataUrl,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            partners: (p.partners || []).map((ptn) =>
              ptn.id === targetPartnerIdForSync
                ? { ...ptn, taxDocAttachmentDataUrl: storedUrl, taxDocAttachmentName: storedName }
                : ptn
            ),
          }));
        },
      });
    }
    if (allowedBankBookUrl && allowedBankBookUrl !== existingSnap?.bankBookAttachmentDataUrl) {
      syncDriveField({
        projectId: scopeProjId,
        projectCode: scopeProjCode,
        docKind: 'PARTNER_BANK',
        docId: `${targetPartnerIdForSync}-bank`,
        docNo: payload.vendorCode?.trim() || cleanName,
        docDate: nowIso.slice(0, 10),
        dataUrl: allowedBankBookUrl,
        fileName: allowedBankBookName,
        previousUrl: existingSnap?.bankBookAttachmentDataUrl,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            partners: (p.partners || []).map((ptn) =>
              ptn.id === targetPartnerIdForSync
                ? { ...ptn, bankBookAttachmentDataUrl: storedUrl, bankBookAttachmentName: storedName }
                : ptn
            ),
          }));
        },
      });
    }
  };

  const handleUpdatePartner = (id: string, payload: PartnerFormPayload) => {
    if (role === 'site') return;
    if (activeProject && activeProject.status === 'ปิดโครงการ') {
      setGuardNotice(
        `ไม่สามารถแก้ไขทะเบียนคู่ค้า/ผู้รับเหมาได้ เนื่องจากโครงการ [${activeProject.code}] มีสถานะ "ปิดโครงการ" (โหมดอ่านอย่างเดียว)`
      );
      return;
    }
    const isAdmin = role === 'admin';
    const nowIso = new Date().toISOString();
    const targetSnap = (workspace?.partners || []).find((p) => p.id === id);
    persist((prev) => {
      const target = (prev.partners || []).find((p) => p.id === id);
      if (!target) return prev;

      const nextScope =
        payload.scope ??
        target.scope ??
        (target.source === 'SITE_QUICK' ? 'PROJECT' : 'GLOBAL');
      const cascadeScope =
        nextScope === 'GLOBAL'
          ? 'ALL_ACTIVE'
          : target.originProjectId || target.projectId || activeProject?.id || 'ALL_ACTIVE';

      const effBankAccounts = isAdmin ? payload.bankAccounts : target.bankAccounts;
      const effBankBookUrl = isAdmin
        ? payload.bankBookAttachmentDataUrl
        : target.bankBookAttachmentDataUrl;
      const effBankBookName = isAdmin
        ? payload.bankBookAttachmentName
        : target.bankBookAttachmentName;

      const bankModified =
        isAdmin &&
        (JSON.stringify(payload.bankAccounts || []) !==
          JSON.stringify(target.bankAccounts || []) ||
          (payload.bankBookAttachmentDataUrl || '') !==
            (target.bankBookAttachmentDataUrl || ''));

      return cascadeRenamePartnerInWorkspace(
        prev,
        cascadeScope,
        [target.name],
        payload.name,
        {
          targetPartnerId: id,
          scope: nextScope,
          originProjectId: target.originProjectId || target.projectId || activeProject?.id,
          linkedCompanyId: payload.linkedCompanyId,
          vendorCode: payload.vendorCode,
          mergedRoles: payload.roles,
          creditDays: payload.creditDays,
          taxEntityType: payload.taxEntityType,
          taxId: payload.taxId,
          branchCode: payload.branchCode,
          branchName: payload.branchName,
          isVatRegistered: payload.isVatRegistered,
          defaultWhtRate: payload.defaultWhtRate,
          address: payload.address,
          contactPerson: payload.contactPerson,
          phone: payload.phone,
          email: payload.email,
          bankAccounts: effBankAccounts,
          taxDocAttachmentDataUrl: payload.taxDocAttachmentDataUrl,
          taxDocAttachmentName: payload.taxDocAttachmentName,
          bankBookAttachmentDataUrl: effBankBookUrl,
          bankBookAttachmentName: effBankBookName,
          bankUpdatedAt: bankModified ? nowIso : target.bankUpdatedAt,
          bankUpdatedBy: bankModified ? 'ผู้บริหาร (Admin)' : target.bankUpdatedBy,
          projectOverrides: payload.projectOverrides,
          isActive: payload.isActive,
          sourceFlag: payload.source ?? target.source ?? 'MASTER',
          preserveOtherVendorCodes: true,
        }
      );
    });

    const scopeProjId = activeProject?.id || 'GLOBAL';
    const scopeProjCode = activeProject?.code || 'GLOBAL_PARTNERS';
    const docDateStr = nowIso.slice(0, 10);
    if (
      targetSnap &&
      (payload.taxDocAttachmentDataUrl !== targetSnap.taxDocAttachmentDataUrl ||
        payload.name !== targetSnap.name ||
        payload.vendorCode !== targetSnap.vendorCode)
    ) {
      if (payload.taxDocAttachmentDataUrl || targetSnap.taxDocAttachmentDataUrl) {
        syncDriveField({
          projectId: scopeProjId,
          projectCode: scopeProjCode,
          docKind: 'PARTNER_TAX',
          docId: `${id}-tax`,
          docNo: payload.vendorCode?.trim() || payload.name,
          docDate: docDateStr,
          dataUrl: payload.taxDocAttachmentDataUrl,
          fileName: payload.taxDocAttachmentName,
          previousUrl: targetSnap.taxDocAttachmentDataUrl,
          onSynced: (storedUrl, storedName) => {
            persist((p) => ({
              ...p,
              partners: (p.partners || []).map((ptn) =>
                ptn.id === id
                  ? { ...ptn, taxDocAttachmentDataUrl: storedUrl, taxDocAttachmentName: storedName }
                  : ptn
              ),
            }));
          },
        });
      }
    }
    if (
      targetSnap &&
      isAdmin &&
      (payload.bankBookAttachmentDataUrl !== targetSnap.bankBookAttachmentDataUrl ||
        payload.name !== targetSnap.name ||
        payload.vendorCode !== targetSnap.vendorCode)
    ) {
      if (payload.bankBookAttachmentDataUrl || targetSnap.bankBookAttachmentDataUrl) {
        syncDriveField({
          projectId: scopeProjId,
          projectCode: scopeProjCode,
          docKind: 'PARTNER_BANK',
          docId: `${id}-bank`,
          docNo: payload.vendorCode?.trim() || payload.name,
          docDate: docDateStr,
          dataUrl: payload.bankBookAttachmentDataUrl,
          fileName: payload.bankBookAttachmentName,
          previousUrl: targetSnap.bankBookAttachmentDataUrl,
          onSynced: (storedUrl, storedName) => {
            persist((p) => ({
              ...p,
              partners: (p.partners || []).map((ptn) =>
                ptn.id === id
                  ? { ...ptn, bankBookAttachmentDataUrl: storedUrl, bankBookAttachmentName: storedName }
                  : ptn
              ),
            }));
          },
        });
      }
    }
  };

  const handleApprovePartner = (id: string) => {
    if (role === 'site') return;
    if (activeProject && activeProject.status === 'ปิดโครงการ') {
      setGuardNotice(
        `ไม่สามารถรับรองรายชื่อคู่ค้าได้ เนื่องจากโครงการ [${activeProject.code}] มีสถานะ "ปิดโครงการ" (โหมดอ่านอย่างเดียว)`
      );
      return;
    }
    persist((prev) => ({
      ...prev,
      partners: (prev.partners || []).map((p) =>
        p.id === id
          ? {
              ...p,
              scope: 'GLOBAL',
              source: 'MASTER',
              projectId: undefined,
              originProjectId: p.originProjectId || p.projectId,
              updatedAt: new Date().toISOString(),
            }
          : p
      ),
    }));
  };

  const handleMergePartners = (
    sourceNames: string[],
    targetName: string,
    targetPartnerId?: string
  ) => {
    if (role === 'site') return;
    if (activeProject && activeProject.status === 'ปิดโครงการ') {
      setGuardNotice(
        `ไม่สามารถรวมชื่อคู่ค้าที่ซ้ำกันได้ เนื่องจากโครงการ [${activeProject.code}] มีสถานะ "ปิดโครงการ" (โหมดอ่านอย่างเดียว)`
      );
      return;
    }
    persist((prev) =>
      cascadeRenamePartnerInWorkspace(
        prev,
        'ALL_ACTIVE',
        sourceNames,
        targetName,
        {
          targetPartnerId,
          scope: 'GLOBAL',
          sourceFlag: 'MASTER',
          isActive: true,
        }
      )
    );
  };

  const handleReseedPartners = () => {
    if (role === 'site') return;
    if (activeProject && activeProject.status === 'ปิดโครงการ') {
      setGuardNotice(
        `ไม่สามารถดึงรายชื่อจากเอกสารเดิมได้ เนื่องจากโครงการ [${activeProject.code}] มีสถานะ "ปิดโครงการ" (โหมดอ่านอย่างเดียว)`
      );
      return;
    }
    persist((prev) => ({
      ...prev,
      partners: seedMissingPartnersFromWorkspace(prev),
    }));
  };

  const handleImportPartnersCsv = (
    rows: PartnerCsvImportRow[],
    options: { syncNameOnMatch: boolean }
  ) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin เท่านั้นที่สามารถนำเข้าทะเบียนคู่ค้าและบัญชีธนาคารได้');
      return;
    }
    if (activeProject && activeProject.status === 'ปิดโครงการ') {
      setGuardNotice(
        `ไม่สามารถนำเข้าคู่ค้าได้ เนื่องจากโครงการ [${activeProject.code}] มีสถานะ "ปิดโครงการ" (โหมดอ่านอย่างเดียว)`
      );
      return;
    }
    if (rows.length === 0) return;

    const nowIso = new Date().toISOString();
    const stamp = Date.now();

    const applyCsvImportToList = (existingList: PartnerMasterEntry[]) => {
      let created = 0;
      let updated = 0;
      const list = [...existingList];
      const byCode = new Map<string, number>();
      const uncodedByName = new Map<string, number>();
      list.forEach((p, idx) => {
        const c = normalizeExpressVendorCode(p.vendorCode);
        if (c) byCode.set(c, idx);
        else {
          const nk = normalizePartnerKey(p.name);
          if (nk && !uncodedByName.has(nk)) uncodedByName.set(nk, idx);
        }
      });

      rows.forEach((row, idx) => {
        const codeKey = normalizeExpressVendorCode(row.vendorCode);
        if (!codeKey || !row.name.trim()) return;

        let matchIdx = byCode.get(codeKey);
        if (matchIdx === undefined) {
          const nk = normalizePartnerKey(row.name);
          const uncodedIdx = uncodedByName.get(nk);
          if (uncodedIdx !== undefined) {
            matchIdx = uncodedIdx;
            uncodedByName.delete(nk);
          }
        }

        if (matchIdx !== undefined) {
          const target = list[matchIdx];
          const nextBanks = target.bankAccounts ? [...target.bankAccounts] : [];
          let bankAdded = false;

          if (row.bankAccount) {
            const incomingAccDigits = normalizeTaxDigits(row.bankAccount.accountNo);
            const existingBankIdx = nextBanks.findIndex(
              (eb) => normalizeTaxDigits(eb.accountNo) === incomingAccDigits
            );
            if (existingBankIdx === -1) {
              nextBanks.push({
                ...row.bankAccount,
                id: `bk-csv-${stamp}-${idx}`,
                isPrimary: nextBanks.length === 0,
              });
              bankAdded = true;
            } else {
              const eb = nextBanks[existingBankIdx];
              if (
                (!eb.bankBranch && row.bankAccount.bankBranch) ||
                (!eb.accountType && row.bankAccount.accountType) ||
                (!eb.authorizationNote && row.bankAccount.authorizationNote)
              ) {
                nextBanks[existingBankIdx] = {
                  ...eb,
                  bankBranch: eb.bankBranch || row.bankAccount.bankBranch,
                  accountType: eb.accountType || row.bankAccount.accountType,
                  authorizationNote:
                    eb.authorizationNote || row.bankAccount.authorizationNote,
                };
              }
            }
          }

          const nextName =
            options.syncNameOnMatch && row.name.trim() ? row.name.trim() : target.name;
          const nextVendorCode = target.vendorCode || codeKey;
          const nextPhone = target.phone || row.phone;
          const nextContact = target.contactPerson || row.contactNote;
          const nextBranchName = target.branchName || row.branchName;
          const nextTaxEntity = target.taxEntityType || row.taxEntityType;
          const nextRoles = target.roles.length > 0 ? target.roles : row.roles;

          list[matchIdx] = {
            ...target,
            scope: 'GLOBAL',
            source: 'MASTER',
            projectId: undefined,
            name: nextName,
            vendorCode: nextVendorCode,
            roles: nextRoles,
            taxEntityType: nextTaxEntity,
            phone: nextPhone,
            contactPerson: nextContact,
            branchName: nextBranchName,
            bankAccounts: nextBanks.length > 0 ? nextBanks : undefined,
            bankUpdatedAt: bankAdded ? nowIso : target.bankUpdatedAt,
            bankUpdatedBy: bankAdded ? 'ผู้บริหาร (Admin)' : target.bankUpdatedBy,
            updatedAt: nowIso,
          };
          byCode.set(codeKey, matchIdx);
          updated += 1;
          return;
        }

        const newBankAccounts = row.bankAccount
          ? [
              {
                ...row.bankAccount,
                id: `bk-csv-${stamp}-${idx}`,
                isPrimary: true,
              },
            ]
          : undefined;

        const createdEntry: PartnerMasterEntry = {
          id: `ptn-csv-${stamp}-${idx}`,
          scope: 'GLOBAL',
          originProjectId: activeProject?.id,
          name: row.name.trim(),
          vendorCode: codeKey,
          roles: row.roles.length > 0 ? row.roles : ['SUPPLIER'],
          taxEntityType: row.taxEntityType,
          branchName: row.branchName,
          contactPerson: row.contactNote,
          phone: row.phone,
          bankAccounts: newBankAccounts,
          bankUpdatedAt: newBankAccounts ? nowIso : undefined,
          bankUpdatedBy: newBankAccounts ? 'ผู้บริหาร (Admin)' : undefined,
          isActive: true,
          source: 'MASTER',
          createdAt: nowIso,
        };
        list.push(createdEntry);
        byCode.set(codeKey, list.length - 1);
        created += 1;
      });

      return { list, created, updated };
    };

    const previewSummary = applyCsvImportToList(
      workspaceRef.current?.partners || workspace?.partners || []
    );

    persist((prev) => ({
      ...prev,
      partners: applyCsvImportToList(prev.partners || []).list,
    }));

    setGuardNotice(
      `นำเข้าทะเบียนคู่ค้าสำเร็จ: เพิ่มใหม่ ${previewSummary.created} รายการ · อัปเดตเพิ่มเติม ${previewSummary.updated} รายการ (ข้อมูลเดิมในระบบคงอยู่ครบถ้วน)`
    );
  };

  if (activeSection === 'master_data' && role !== 'site') {
    const masterDataCategories: Array<{
      id: SharedMasterTab;
      label: string;
      shortLabel: string;
      icon: React.ComponentType<{ className?: string }>;
    }> = [
      { id: 'companies', label: 'บริษัทและบริษัทในเครือ', shortLabel: 'บริษัท', icon: Building2 },
      { id: 'partners', label: 'คู่ค้าและผู้รับเหมา', shortLabel: 'คู่ค้า', icon: Users },
      { id: 'projects', label: 'โครงการหลัก', shortLabel: 'โครงการ', icon: FolderKanban },
      { id: 'bank_accounts', label: 'บัญชีธนาคาร', shortLabel: 'บัญชี', icon: Landmark },
      { id: 'expense_categories', label: 'หมวดหมู่และประเภทรายจ่าย', shortLabel: 'หมวด', icon: Tags },
      { id: 'prices', label: 'ราคากลางวัสดุ & ค่าบรรทุก', shortLabel: 'ราคากลาง', icon: Calculator },
      { id: 'tanks', label: 'ถังและคลังน้ำมัน', shortLabel: 'ถัง', icon: Container },
      { id: 'vehicles', label: 'รถและเครื่องจักร', shortLabel: 'ยานพาหนะ', icon: Truck },
      { id: 'drivers', label: 'คนขับและผู้ควบคุม', shortLabel: 'คนขับ', icon: UserCheck },
      { id: 'mechanics', label: 'ช่างซ่อมบำรุง', shortLabel: 'ช่างซ่อม', icon: Wrench },
      { id: 'spareparts', label: 'คลังอะไหล่กลาง', shortLabel: 'อะไหล่', icon: Package },
      { id: 'users', label: 'ผู้ใช้งานและสิทธิ์ระบบ', shortLabel: 'ผู้ใช้', icon: Shield },
    ];
    const resolvedPriceProjectId =
      (masterPriceProjectId && workspace.projects.some((p) => p.id === masterPriceProjectId)
        ? masterPriceProjectId
        : workspace.projects.find((p) => !p.isArchived && p.status === 'กำลังดำเนินงาน')?.id ||
          workspace.projects[0]?.id) || '';
    const selectedPriceProject = workspace.projects.find((p) => p.id === resolvedPriceProjectId) || null;
    const isSelectedPriceProjectClosed = selectedPriceProject?.status === 'ปิดโครงการ';
    const priceProjectPartners = getPartnersForProjectScope(
      workspace.partners || [],
      resolvedPriceProjectId
    );
    const guardPriceProjectWritable = (actionLabel: string): boolean => {
      if (!selectedPriceProject) {
        setGuardNotice(`กรุณาสร้างหรือเลือกโครงการก่อน${actionLabel}`);
        return false;
      }
      if (selectedPriceProject.status === 'ปิดโครงการ') {
        setGuardNotice(
          `ไม่สามารถ${actionLabel}ได้ เนื่องจากโครงการ [${selectedPriceProject.code}] มีสถานะ "ปิดโครงการ"`
        );
        return false;
      }
      return true;
    };
    return (
      <CompanyMasterProvider companies={globalCompanies}>
        <div className="h-full overflow-hidden bg-slate-50">
          <div className="h-full flex flex-col">
            <nav
              className="flex shrink-0 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 lg:hidden"
              aria-label="หมวดข้อมูลหลัก"
            >
              <div className="mx-auto flex max-w-[1440px] gap-1">
                {masterDataCategories.map((category) => {
                  const Icon = category.icon;
                  const active = masterDataTab === category.id;
                  return (
                    <button
                      key={category.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setMasterDataTab(category.id)}
                      className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-xs font-semibold whitespace-nowrap ${
                        active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {category.label}
                    </button>
                  );
                })}
              </div>
            </nav>

            <div className="flex min-h-0 flex-1">
              <aside className="hidden w-[220px] shrink-0 border-r border-slate-200 bg-white p-3 lg:block overflow-y-auto">
                <nav className="space-y-1" aria-label="หมวดข้อมูลหลัก">
                  {masterDataCategories.map((category) => {
                    const Icon = category.icon;
                    const active = masterDataTab === category.id;
                    return (
                      <button
                        key={category.id}
                        type="button"
                        aria-current={active ? 'page' : undefined}
                        onClick={() => setMasterDataTab(category.id)}
                        className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold ${
                          active
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{category.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </aside>

              <main className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:pb-6">
                <div className="mx-auto max-w-[1440px]">
                  {guardNotice && (
                    <div role="alert" className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                      {guardNotice}
                    </div>
                  )}

                  {masterDataTab === 'companies' ? (
                    <CompanyMasterModule
                      companies={globalCompanies}
                      projects={workspace.projects}
                      isReadOnly={role !== 'admin'}
                      showSystemSettings={false}
                      role={role}
                      onAddCompany={handleAddCompany}
                      onUpdateCompany={handleUpdateCompany}
                      onDeleteCompany={handleDeleteCompany}
                    />
                  ) : masterDataTab === 'partners' ? (
                    <PartnerMasterModule
                      projectLabel="ทุกโครงการ"
                      role={role}
                      workspace={workspace}
                      partners={hubGlobalPartners}
                      companies={globalCompanies}
                      compactSharedView
                      onAddPartner={handleAddPartner}
                      onUpdatePartner={handleUpdatePartner}
                      onApprovePartner={handleApprovePartner}
                      onMergePartners={handleMergePartners}
                      onReseedFromDocs={handleReseedPartners}
                      onImportPartnersCsv={handleImportPartnersCsv}
                    />
                  ) : masterDataTab === 'prices' ? (
                    <div className="space-y-4">
                      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <h2 className="text-base font-bold text-slate-900">
                            ราคากลางวัสดุ & ค่าบรรทุกแยกตามโครงการ
                          </h2>
                          <p className="text-xs text-slate-500 mt-0.5">
                            ตั้งค่าราคาคอนกรีต ราคาหิน-ทราย ราคาค่าบรรทุก และราคาหักผู้รับเหมาจากศูนย์ข้อมูลหลัก
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="text-xs font-semibold text-slate-600 shrink-0">
                            โครงการ:
                          </label>
                          <select
                            value={resolvedPriceProjectId}
                            onChange={(e) => setMasterPriceProjectId(e.target.value)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 min-w-[240px]"
                          >
                            {workspace.projects.length === 0 ? (
                              <option value="">-- ยังไม่มีโครงการในระบบ --</option>
                            ) : (
                              workspace.projects.map((p) => (
                                <option key={p.id} value={p.id}>
                                  [{p.code}] {p.name} ({p.status})
                                </option>
                              ))
                            )}
                          </select>
                        </div>
                      </div>
                      {selectedPriceProject ? (
                        <PriceCatalogModule
                          projectId={selectedPriceProject.id}
                          role={role}
                          isReadOnly={isSelectedPriceProjectClosed}
                          partners={priceProjectPartners}
                          onQuickAddPartner={handleAddPartner}
                          concretePrices={workspace.concretePrices.filter((x) => x.projectId === selectedPriceProject.id)}
                          contractorPrices={workspace.contractorPrices.filter((x) => x.projectId === selectedPriceProject.id)}
                          freightPrices={(workspace.freightPrices || []).filter((x) => x.projectId === selectedPriceProject.id)}
                          stonePrices={(workspace.stonePrices || []).filter((x) => x.projectId === selectedPriceProject.id)}
                          onAddConcretePrice={(entry) => {
                            if (!guardPriceProjectWritable('เพิ่มราคากลางคอนกรีต')) return;
                            persist((prev) => ({
                              ...prev,
                              concretePrices: [
                                ...prev.concretePrices,
                                { ...entry, id: `cp-${Date.now()}`, createdAt: new Date().toISOString() },
                              ],
                            }));
                          }}
                          onAddContractorPrice={(entry) => {
                            if (!guardPriceProjectWritable('เพิ่มราคาหักผู้รับเหมา')) return;
                            persist((prev) => ({
                              ...prev,
                              contractorPrices: [
                                ...prev.contractorPrices,
                                { ...entry, id: `ctp-${Date.now()}`, createdAt: new Date().toISOString() },
                              ],
                            }));
                          }}
                          onAddFreightPrice={(entry) => {
                            if (!guardPriceProjectWritable('เพิ่มราคาค่าบรรทุก')) return;
                            persist((prev) => ({
                              ...prev,
                              freightPrices: [
                                ...(prev.freightPrices || []),
                                { ...entry, id: `fp-${Date.now()}`, createdAt: new Date().toISOString() },
                              ],
                            }));
                          }}
                          onAddStonePrice={(entry) => {
                            if (!guardPriceProjectWritable('เพิ่มราคาหิน-ทราย')) return;
                            persist((prev) => ({
                              ...prev,
                              stonePrices: [
                                ...(prev.stonePrices || []),
                                { ...entry, id: `sp-${Date.now()}`, createdAt: new Date().toISOString() },
                              ],
                            }));
                          }}
                          onImportConcretePrices={(entries) => {
                            if (!entries.length || !guardPriceProjectWritable('นำเข้าราคากลางคอนกรีต')) return;
                            const nowIso = new Date().toISOString();
                            const stampBase = Date.now();
                            persist((prev) => ({
                              ...prev,
                              concretePrices: [
                                ...prev.concretePrices,
                                ...entries.map((e, idx) => ({ ...e, id: `cp-${stampBase}-${idx}`, createdAt: nowIso })),
                              ],
                            }));
                          }}
                          onImportContractorPrices={(entries) => {
                            if (!entries.length || !guardPriceProjectWritable('นำเข้าราคาหักผู้รับเหมา')) return;
                            const nowIso = new Date().toISOString();
                            const stampBase = Date.now();
                            persist((prev) => ({
                              ...prev,
                              contractorPrices: [
                                ...prev.contractorPrices,
                                ...entries.map((e, idx) => ({ ...e, id: `ctp-${stampBase}-${idx}`, createdAt: nowIso })),
                              ],
                            }));
                          }}
                          onImportFreightPrices={(entries) => {
                            if (!entries.length || !guardPriceProjectWritable('นำเข้าราคาค่าบรรทุก')) return;
                            const nowIso = new Date().toISOString();
                            const stampBase = Date.now();
                            persist((prev) => ({
                              ...prev,
                              freightPrices: [
                                ...(prev.freightPrices || []),
                                ...entries.map((e, idx) => ({ ...e, id: `fp-${stampBase}-${idx}`, createdAt: nowIso })),
                              ],
                            }));
                          }}
                          onImportStonePrices={(entries) => {
                            if (!entries.length || !guardPriceProjectWritable('นำเข้าราคาหิน-ทราย')) return;
                            const nowIso = new Date().toISOString();
                            const stampBase = Date.now();
                            persist((prev) => ({
                              ...prev,
                              stonePrices: [
                                ...(prev.stonePrices || []),
                                ...entries.map((e, idx) => ({ ...e, id: `sp-${stampBase}-${idx}`, createdAt: nowIso })),
                              ],
                            }));
                          }}
                        />
                      ) : (
                        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                          ยังไม่มีโครงการในระบบ กรุณาเพิ่มโครงการหลักก่อนตั้งค่าราคากลาง
                        </div>
                      )}
                    </div>
                  ) : masterDataTab === 'users' ? (
                    <div className="space-y-4">
                      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setMasterUserDirectory('sdms')}
                            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                              masterUserDirectory === 'sdms'
                                ? 'bg-slate-900 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            บัญชีปฏิบัติการ (น้ำมัน / คลัง / แจ้งซ่อม)
                          </button>
                          <button
                            type="button"
                            onClick={() => setMasterUserDirectory('finance')}
                            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                              masterUserDirectory === 'finance'
                                ? 'bg-slate-900 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            บัญชีการเงิน & สิทธิ์ระบบ (Finance RBAC)
                          </button>
                        </div>
                        <span className="text-[11px] text-slate-500">
                          {masterUserDirectory === 'sdms'
                            ? 'ใช้บันทึกจ่ายน้ำมัน งานซ่อมบำรุง และทะเบียนคลังกลาง'
                            : 'ใช้กำหนดสิทธิ์แท็บ อนุมัติใบตั้งเบิก (DBM) และลงนามการเงิน'}
                        </span>
                      </div>
                      {masterUserDirectory === 'sdms' ? (
                        <MasterDataTab
                          tanks={centralMasterData.tanks}
                          vehicles={centralMasterData.vehicles}
                          drivers={centralMasterData.drivers}
                          mechanics={centralMasterData.mechanics}
                          spareParts={centralMasterData.spareParts}
                          projects={centralMasterData.projects.map((project) => ({
                            "ชื่อโครงการ/ไซต์งาน": project.name,
                            สถานะ: project.status === 'ปิดโครงการ'
                              ? 'ปิดโครงการแล้ว'
                              : 'กำลังดำเนินการ',
                          }))}
                          merchants={centralMasterData.merchants.map((merchant) => ({
                            IDผู้ค้า: merchant.id,
                            "ชื่อร้านค้า/ผู้ให้บริการ": merchant.name,
                            ชื่อบัญชี: merchant.accountName,
                            ธนาคาร: merchant.bankName,
                            สาขา: merchant.branch,
                            เลขบัญชี: merchant.bankAccount,
                            ข้อมูลติดต่อ: merchant.phone,
                          }))}
                          users={centralMasterData.users}
                          initialSubTab="users"
                          visibleSubTabs={['users']}
                          onAdd={(subTab) => openCentralFuelModal(subTab)}
                          onEdit={(subTab, index) => openCentralFuelModal(subTab, index)}
                          onDelete={handleCentralFuelMasterDelete}
                          showToast={(title, desc) =>
                            setGuardNotice(`${title}: ${desc}`)
                          }
                        />
                      ) : (
                        <UserManagementView currentUser={null} />
                      )}
                    </div>
                  ) : masterDataTab === 'tanks' ||
                    masterDataTab === 'vehicles' ||
                    masterDataTab === 'drivers' ||
                    masterDataTab === 'mechanics' ||
                    masterDataTab === 'spareparts' ? (
                    <MasterDataTab
                      tanks={centralMasterData.tanks}
                      vehicles={centralMasterData.vehicles}
                      drivers={centralMasterData.drivers}
                      mechanics={centralMasterData.mechanics}
                      spareParts={centralMasterData.spareParts}
                      projects={centralMasterData.projects.map((project) => ({
                        "ชื่อโครงการ/ไซต์งาน": project.name,
                        สถานะ: project.status === 'ปิดโครงการ'
                          ? 'ปิดโครงการแล้ว'
                          : 'กำลังดำเนินการ',
                      }))}
                      merchants={centralMasterData.merchants.map((merchant) => ({
                        IDผู้ค้า: merchant.id,
                        "ชื่อร้านค้า/ผู้ให้บริการ": merchant.name,
                        ชื่อบัญชี: merchant.accountName,
                        ธนาคาร: merchant.bankName,
                        สาขา: merchant.branch,
                        เลขบัญชี: merchant.bankAccount,
                        ข้อมูลติดต่อ: merchant.phone,
                      }))}
                      users={centralMasterData.users}
                      initialSubTab={masterDataTab}
                      visibleSubTabs={[masterDataTab]}
                      onAdd={(subTab) => openCentralFuelModal(subTab)}
                      onEdit={(subTab, index) => openCentralFuelModal(subTab, index)}
                      onDelete={handleCentralFuelMasterDelete}
                      showToast={(title, desc) =>
                        setGuardNotice(`${title}: ${desc}`)
                      }
                    />
                  ) : (
                    <MasterDataView
                      key={masterDataTab}
                      userRole={role === 'admin' ? 'admin' : 'staff'}
                      initialTab={masterDataTab}
                      availableTabs={[masterDataTab]}
                      hideCategoryTabs
                    />
                  )}
                </div>
              </main>
            </div>

          </div>
        </div>
        <MasterDataModal
          show={centralFuelModal.show}
          subTab={centralFuelModal.subTab}
          editIndex={centralFuelModal.editIndex}
          activeData={centralFuelModal.activeData}
          onClose={() =>
            setCentralFuelModal((prev) => ({ ...prev, show: false }))
          }
          onSubmit={handleCentralFuelMasterSubmit}
          generateNextId={generateCentralFuelId}
        />
      </CompanyMasterProvider>
    );
  }

  if (!activeProject) {
    return (
      <CompanyMasterProvider companies={globalCompanies}>
        <div className="min-h-screen flex flex-col">
          <ProjectHubModule
            workspace={workspace}
            role={role}
            onSelectProject={handleSelectProject}
            onOpenCreateProject={() => {
              setEditingProject(null);
              setShowCreateProject(true);
            }}
            onOpenEditProject={(proj) => {
              setEditingProject(proj);
              setShowCreateProject(true);
            }}
            onToggleProjectStatus={handleToggleProjectStatus}
            onToggleArchiveProject={handleToggleArchiveProject}
            onDeleteEmptyProject={handleDeleteEmptyProject}
          />
        </div>

        {showCreateProject && role === 'admin' && (
          <CreateProjectModal
            existingCodes={workspace.projects.map((p) => p.code)}
            companies={globalCompanies}
            editingProject={editingProject}
            onClose={() => {
              setShowCreateProject(false);
              setEditingProject(null);
            }}
            onCreate={handleCreateProject}
            onUpdate={handleUpdateProject}
          />
        )}

        {guardNotice && (
          <div className="fixed bottom-4 right-4 z-50 max-w-md bg-white text-slate-900 border border-amber-300 rounded-lg shadow-lg px-4 py-3 text-xs flex items-center gap-3">
            <span className="leading-relaxed">{guardNotice}</span>
            <button
              type="button"
              onClick={() => setGuardNotice('')}
              className="p-1 text-slate-400 hover:text-slate-800 rounded shrink-0"
              aria-label="ปิดข้อความแจ้งเตือน"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

      </CompanyMasterProvider>
    );
  }

  const isProjectClosed = activeProject.status === 'ปิดโครงการ';

  const ensureProjectWritable = (actionLabel: string): boolean => {
    if (activeProject.status === 'ปิดโครงการ') {
      setGuardNotice(
        `ไม่สามารถ${actionLabel}ได้ เนื่องจากโครงการ [${activeProject.code}] มีสถานะ "ปิดโครงการ" (โหมดอ่านอย่างเดียว)`
      );
      return false;
    }
    return true;
  };

  const handleAddBoqItem = (item: Omit<BoqItem, 'id'>) => {
    if (role === 'site') {
      setGuardNotice('สิทธิ์ Site สามารถดูแผน BOQ ได้อย่างเดียว ไม่สามารถเพิ่มรายการได้');
      return;
    }
    if (!ensureProjectWritable('เพิ่มรายการ BOQ')) return;
    persist((prev) => ({
      ...prev,
      boqItems: [...prev.boqItems, { ...item, id: `boq-${Date.now()}` }],
    }));
  };

  const handleImportBoq = (
    items: Omit<BoqItem, 'id'>[],
    replaceExisting: boolean
  ) => {
    if (role === 'site') {
      setGuardNotice('สิทธิ์ Site ไม่สามารถนำเข้าแผน BOQ ได้');
      return;
    }
    if (!ensureProjectWritable('นำเข้า BOQ')) return;
    const stamped: BoqItem[] = items.map((it, idx) => ({
      ...it,
      id: `boq-${Date.now()}-${idx}`,
    }));
    persist((prev) => ({
      ...prev,
      boqItems: replaceExisting
        ? [
            ...prev.boqItems.filter((b) => b.projectId !== activeProject.id),
            ...stamped,
          ]
        : [...prev.boqItems, ...stamped],
    }));
  };

  const handleDeleteBoqItem = (id: string) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถลบรายการ BOQ ได้');
      return;
    }
    if (!ensureProjectWritable('ลบรายการ BOQ')) return;
    persist((prev) => ({
      ...prev,
      boqItems: prev.boqItems.filter((b) => b.id !== id),
    }));
  };

  // Purchase Requisition (PR) & Express PO Handlers
  const handleSavePr = (
    payload: Omit<
      PurchaseRequisition,
      'id' | 'status' | 'linkedPoId' | 'linkedPoNo' | 'createdAt' | 'updatedAt' | 'version'
    >
  ) => {
    if (!ensureProjectWritable('สร้างใบขอสั่งซื้อ (PR)')) return;
    const dup = (workspace?.purchaseRequisitions || []).some(
      (p) =>
        p.projectId === payload.projectId &&
        p.prNo.trim().toLowerCase() === payload.prNo.trim().toLowerCase()
    );
    if (dup) {
      setGuardNotice(`เลขที่ใบขอสั่งซื้อ "${payload.prNo}" มีในโครงการนี้แล้ว`);
      return;
    }
    const nowIso = new Date().toISOString();
    const created: PurchaseRequisition = {
      ...payload,
      id: `pr-${Date.now()}`,
      status: 'PENDING_PO',
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
    };
    persist((prev) => ({
      ...prev,
      purchaseRequisitions: [created, ...(prev.purchaseRequisitions || [])],
    }));
    setGuardNotice(
      `บันทึกใบขอสั่งซื้อ ${created.prNo} สำเร็จ — รอฝ่ายจัดซื้อ/บัญชีออกใบสั่งซื้อ (PO)`
    );
    if (created.attachmentDataUrl) {
      syncDriveField({
        projectId: created.projectId,
        docKind: 'PR',
        docId: created.id,
        docNo: created.prNo,
        docDate: created.requestDate,
        dataUrl: created.attachmentDataUrl,
        fileName: created.attachmentName,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            purchaseRequisitions: (p.purchaseRequisitions || []).map((item) =>
              item.id === created.id
                ? { ...item, attachmentDataUrl: storedUrl, attachmentName: storedName }
                : item
            ),
          }));
        },
      });
    }
  };

  const handleUpdatePr = (
    id: string,
    payload: Omit<
      PurchaseRequisition,
      'id' | 'status' | 'linkedPoId' | 'linkedPoNo' | 'createdAt' | 'updatedAt' | 'version'
    >
  ) => {
    if (!ensureProjectWritable('แก้ไขใบขอสั่งซื้อ (PR)')) return;
    const oldPr = (workspace?.purchaseRequisitions || []).find((p) => p.id === id);
    if (!oldPr) return;
    if (oldPr.status !== 'PENDING_PO') {
      setGuardNotice('ไม่สามารถแก้ไข PR ที่ออกใบสั่งซื้อ (PO) หรือยกเลิกแล้วได้');
      return;
    }
    const nowIso = new Date().toISOString();
    persist((prev) => ({
      ...prev,
      purchaseRequisitions: (prev.purchaseRequisitions || []).map((p) =>
        p.id === id
          ? {
              ...p,
              ...payload,
              updatedAt: nowIso,
              version: p.version + 1,
            }
          : p
      ),
      deliveryOrders: prev.deliveryOrders.map((d) =>
        d.projectId === oldPr.projectId &&
        (d.prId === id ||
          (d.prNo || '').trim().toLowerCase() === oldPr.prNo.trim().toLowerCase())
          ? { ...d, prId: id, prNo: payload.prNo.trim(), version: d.version + 1 }
          : d
      ),
    }));
    if (
      payload.attachmentDataUrl !== oldPr.attachmentDataUrl ||
      payload.prNo !== oldPr.prNo ||
      payload.requestDate !== oldPr.requestDate
    ) {
      syncDriveField({
        projectId: oldPr.projectId,
        docKind: 'PR',
        docId: id,
        docNo: payload.prNo,
        docDate: payload.requestDate,
        dataUrl: payload.attachmentDataUrl,
        fileName: payload.attachmentName,
        previousUrl: oldPr.attachmentDataUrl,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            purchaseRequisitions: (p.purchaseRequisitions || []).map((item) =>
              item.id === id
                ? { ...item, attachmentDataUrl: storedUrl, attachmentName: storedName }
                : item
            ),
          }));
        },
      });
    }
  };

  const handleCancelPr = (id: string) => {
    if (!ensureProjectWritable('ยกเลิกใบขอสั่งซื้อ (PR)')) return;
    const oldPr = (workspace?.purchaseRequisitions || []).find((p) => p.id === id);
    if (!oldPr || oldPr.status !== 'PENDING_PO') return;
    const linkedDosCount = (workspace?.deliveryOrders || []).filter(
      (d) =>
        d.projectId === oldPr.projectId &&
        (d.prId === id ||
          (d.prNo || '').trim().toLowerCase() === oldPr.prNo.trim().toLowerCase())
    ).length;
    if (linkedDosCount > 0) {
      setGuardNotice(
        `ไม่สามารถยกเลิก ${oldPr.prNo} ได้ เนื่องจากมีบิล DO รับล่วงหน้าผูกอยู่ ${linkedDosCount} ใบ`
      );
      return;
    }
    const nowIso = new Date().toISOString();
    persist((prev) => ({
      ...prev,
      purchaseRequisitions: (prev.purchaseRequisitions || []).map((p) =>
        p.id === id
          ? { ...p, status: 'CANCELLED' as const, updatedAt: nowIso, version: p.version + 1 }
          : p
      ),
    }));
  };

  const handleDeletePr = (id: string) => {
    if (!ensureProjectWritable('ลบใบขอสั่งซื้อ (PR)')) return;
    const oldPr = (workspace?.purchaseRequisitions || []).find((p) => p.id === id);
    if (!oldPr) return;
    if (oldPr.status === 'PO_ISSUED') {
      setGuardNotice(`ไม่สามารถลบ ${oldPr.prNo} ที่ถูกออกเป็นใบสั่งซื้อ (${oldPr.linkedPoNo}) แล้วได้`);
      return;
    }
    const linkedDosCount = (workspace?.deliveryOrders || []).filter(
      (d) =>
        d.projectId === oldPr.projectId &&
        (d.prId === id ||
          (d.prNo || '').trim().toLowerCase() === oldPr.prNo.trim().toLowerCase())
    ).length;
    if (linkedDosCount > 0) {
      setGuardNotice(
        `ไม่สามารถลบ ${oldPr.prNo} ได้ เนื่องจากมีบิล DO รับล่วงหน้าผูกอยู่ ${linkedDosCount} ใบ`
      );
      return;
    }
    persist((prev) => ({
      ...prev,
      purchaseRequisitions: (prev.purchaseRequisitions || []).filter((p) => p.id !== id),
    }));
  };

  const handleUpdatePrAttachment = (
    id: string,
    dataUrl: string | undefined,
    fileName: string | undefined
  ) => {
    if (!ensureProjectWritable('แนบเอกสารใบขอสั่งซื้อ (PR)')) return;
    const prevPr = (workspace?.purchaseRequisitions || []).find(
      (p) => p.id === id && p.projectId === activeProject.id
    );
    if (!prevPr) return;
    const nowIso = new Date().toISOString();
    persist((prev) => ({
      ...prev,
      purchaseRequisitions: (prev.purchaseRequisitions || []).map((p) =>
        p.id === id
          ? {
              ...p,
              attachmentDataUrl: dataUrl,
              attachmentName: fileName,
              updatedAt: nowIso,
              version: p.version + 1,
            }
          : p
      ),
    }));
    syncDriveField({
      projectId: prevPr.projectId,
      docKind: 'PR',
      docId: id,
      docNo: prevPr.prNo,
      docDate: prevPr.requestDate,
      dataUrl,
      fileName,
      previousUrl: prevPr.attachmentDataUrl,
      onSynced: (storedUrl, storedName) => {
        persist((p) => ({
          ...p,
          purchaseRequisitions: (p.purchaseRequisitions || []).map((item) =>
            item.id === id
              ? { ...item, attachmentDataUrl: storedUrl, attachmentName: storedName }
              : item
          ),
        }));
      },
    });
  };

  const handleIssueExpressPoFromPrs = (
    payload: Omit<PurchaseOrder, 'id' | 'createdAt' | 'isLocked'>,
    selectedPrIds: string[]
  ) => {
    if (role === 'site') {
      setGuardNotice('เฉพาะฝ่ายจัดซื้อ/บัญชี (Office) หรือ Admin เท่านั้นที่ลงเลขใบสั่งซื้อ (PO) ได้');
      return;
    }
    if (!ensureProjectWritable('ลงเลขใบสั่งซื้อ (PO)')) return;
    if (!selectedPrIds.length) {
      setGuardNotice('กรุณาเลือกใบขอสั่งซื้อ (PR) อย่างน้อย 1 ใบ');
      return;
    }
    const orderNoClean = payload.orderNo.trim().toLowerCase();
    const dupPo = (workspace?.purchaseOrders || []).some(
      (p) =>
        p.projectId === payload.projectId &&
        p.orderNo.trim().toLowerCase() === orderNoClean
    );
    if (dupPo) {
      setGuardNotice(`เลขที่ PO "${payload.orderNo}" มีในโครงการนี้แล้ว กรุณาใช้เลขอื่น`);
      return;
    }

    const nowDay = getTodayIso();
    const nowIso = new Date().toISOString();
    const selectedIdSet = new Set(selectedPrIds);
    const matchingPrs = (workspace?.purchaseRequisitions || []).filter(
      (pr) => pr.projectId === payload.projectId && selectedIdSet.has(pr.id)
    );
    const prNos = matchingPrs.map((pr) => pr.prNo);
    const prNoSet = new Set(prNos.map((n) => n.trim().toLowerCase()));

    const isAdminUser = role === 'admin';
    const createdPo: PurchaseOrder = {
      ...payload,
      id: `po-${Date.now()}`,
      isLocked: false,
      createdAt: nowIso,
      expressPoDate: payload.expressPoDate || payload.orderDate || nowDay,
      sourceType: 'FROM_PR',
      prIds: selectedPrIds,
      prNos,
      approvalStatus: isAdminUser ? 'APPROVED' : 'PENDING_APPROVAL',
      createdByRole: role,
      officeReviewedBy:
        role === 'office' ? 'ฝ่ายจัดซื้อ-บัญชี (Office)' : undefined,
      officeReviewedAt: role === 'office' ? nowDay : undefined,
      approvedBy: isAdminUser ? 'ผู้บริหาร / Admin' : undefined,
      approvedAt: isAdminUser ? nowDay : undefined,
      revisionNote: undefined,
      revisionTargetRole: undefined,
    };

    let autoRelinkedCount = 0;
    persist((prev) => {
      const nextDos = prev.deliveryOrders.map((d) => {
        if (d.projectId !== createdPo.projectId || d.materialTrack !== createdPo.materialTrack) {
          return d;
        }
        const linkedByPr =
          selectedIdSet.has(d.prId || '') ||
          (d.prNo ? prNoSet.has(d.prNo.trim().toLowerCase()) : false);
        const linkedByOrderNo =
          !d.poId && orderNoClean && d.orderNo.trim().toLowerCase() === orderNoClean;
        if (!linkedByPr && !linkedByOrderNo) return d;
        autoRelinkedCount += 1;
        return {
          ...d,
          poId: createdPo.id,
          orderNo: createdPo.orderNo,
          lines: d.lines.map((dl) => ({
            ...dl,
            poLineId: dl.poLineId || matchDoLineToPoLine(dl, createdPo.lines)?.id,
          })),
          version: d.version + 1,
        };
      });

      return {
        ...prev,
        purchaseOrders: [createdPo, ...prev.purchaseOrders],
        purchaseRequisitions: (prev.purchaseRequisitions || []).map((pr) =>
          selectedIdSet.has(pr.id)
            ? {
                ...pr,
                status: 'PO_ISSUED' as const,
                linkedPoId: createdPo.id,
                linkedPoNo: createdPo.orderNo,
                updatedAt: nowIso,
                version: pr.version + 1,
              }
            : pr
        ),
        deliveryOrders: nextDos,
      };
    });

    setGuardNotice(
      `ลงเลขใบสั่งซื้อ (PO) "${createdPo.orderNo}" สำเร็จ (รวม ${prNos.length} PR)${
        autoRelinkedCount > 0 ? ` · จับคู่ DO รับล่วงหน้าให้อัตโนมัติ ${autoRelinkedCount} ใบ` : ''
      }`
    );

    if (createdPo.attachmentDataUrl) {
      syncDriveField({
        projectId: createdPo.projectId,
        docKind: 'PO',
        docId: createdPo.id,
        docNo: createdPo.orderNo,
        docDate: createdPo.orderDate,
        dataUrl: createdPo.attachmentDataUrl,
        fileName: createdPo.attachmentName,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            purchaseOrders: p.purchaseOrders.map((item) =>
              item.id === createdPo.id
                ? { ...item, attachmentDataUrl: storedUrl, attachmentName: storedName }
                : item
            ),
          }));
        },
      });
    }
  };

  const handleSavePo = (
    po: Omit<PurchaseOrder, 'id' | 'createdAt' | 'isLocked'>
  ) => {
    if (!ensureProjectWritable('บันทึกใบสั่งซื้อ PO')) return;
    if (role === 'site' && !po.attachmentDataUrl) {
      setGuardNotice('กรุณาแนบภาพถ่ายใบสั่งซื้อที่เขียนหน้างานก่อนบันทึก');
      return;
    }
    const nowDay = getTodayIso();
    const isAdmin = role === 'admin';
    const isSite = role === 'site';
    const sanitizedPo: Omit<PurchaseOrder, 'id' | 'createdAt' | 'isLocked'> = isSite
      ? {
          ...po,
          hasVat: po.materialTrack === 'general',
          vatMode: po.materialTrack === 'general' ? 'EXCL_VAT' : undefined,
          paymentTermText: '',
          lines: po.lines.map((l) => ({
            ...l,
            unitPriceExclVat: undefined,
            unitPriceInclVat: undefined,
          })),
        }
      : po;
    const canImmediateApprove = isAdmin;
    const created: PurchaseOrder = {
      ...sanitizedPo,
      id: `po-${Date.now()}`,
      isLocked: false,
      createdAt: new Date().toISOString(),
      sourceType: sanitizedPo.sourceType || 'DIRECT_PO',
      approvalStatus: canImmediateApprove ? 'APPROVED' : 'PENDING_APPROVAL',
      createdByRole: role,
      officeReviewedBy: role === 'office' ? 'ฝ่ายจัดซื้อ-บัญชี (Office)' : undefined,
      officeReviewedAt: role === 'office' ? nowDay : undefined,
      approvedBy: canImmediateApprove ? 'ผู้บริหาร / Admin' : undefined,
      approvedAt: canImmediateApprove ? nowDay : undefined,
      revisionNote: undefined,
      revisionTargetRole: undefined,
    };
    const orderNoClean = created.orderNo.trim().toLowerCase();
    persist((prev) => ({
      ...prev,
      purchaseOrders: [created, ...prev.purchaseOrders],
      deliveryOrders: orderNoClean
        ? prev.deliveryOrders.map((d) =>
            d.projectId === created.projectId &&
            !d.poId &&
            d.materialTrack === created.materialTrack &&
            d.orderNo.trim().toLowerCase() === orderNoClean
              ? { ...d, poId: created.id, orderNo: created.orderNo, version: d.version + 1 }
              : d
          )
        : prev.deliveryOrders,
    }));
    if (created.attachmentDataUrl) {
      syncDriveField({
        projectId: created.projectId,
        docKind: 'PO',
        docId: created.id,
        docNo: created.orderNo,
        docDate: created.orderDate,
        dataUrl: created.attachmentDataUrl,
        fileName: created.attachmentName,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            purchaseOrders: p.purchaseOrders.map((item) =>
              item.id === created.id
                ? { ...item, attachmentDataUrl: storedUrl, attachmentName: storedName }
                : item
            ),
          }));
        },
      });
    }
  };

  const handleImportPos = (payloads: PoImportPayload[]) => {
    if (!payloads.length) return;
    if (role !== 'admin' && role !== 'office') {
      setGuardNotice('เฉพาะสิทธิ์ Admin และ Office เท่านั้นที่สามารถนำเข้าใบสั่งซื้อ PO จาก CSV ได้');
      return;
    }
    if (!ensureProjectWritable('นำเข้าใบสั่งซื้อ PO จาก CSV')) return;

    const nowDay = getTodayIso();
    const nowIso = new Date().toISOString();
    const stampBase = Date.now();
    const isAdmin = role === 'admin';

    persist((prev) => {
      const createdList: PurchaseOrder[] = payloads.map((payload, idx) => ({
        ...payload,
        id: `po-${stampBase}-${idx}`,
        isLocked: false,
        createdAt: nowIso,
        sourceType: payload.sourceType || 'DIRECT_PO',
        approvalStatus: isAdmin ? 'APPROVED' : 'PENDING_APPROVAL',
        createdByRole: role,
        officeReviewedBy: role === 'office' ? 'ฝ่ายจัดซื้อ-บัญชี (Office)' : undefined,
        officeReviewedAt: role === 'office' ? nowDay : undefined,
        approvedBy: isAdmin ? 'ผู้บริหาร / Admin' : undefined,
        approvedAt: isAdmin ? nowDay : undefined,
        revisionNote: undefined,
        revisionTargetRole: undefined,
      }));

      const createdByKey = new Map<string, PurchaseOrder>();
      createdList.forEach((po) => {
        const key = `${po.projectId}__${po.materialTrack}__${po.orderNo.trim().toLowerCase()}`;
        createdByKey.set(key, po);
      });

      return {
        ...prev,
        purchaseOrders: [...createdList, ...prev.purchaseOrders],
        deliveryOrders: prev.deliveryOrders.map((d) => {
          if (d.poId || !d.orderNo.trim()) return d;
          const matchKey = `${d.projectId}__${d.materialTrack}__${d.orderNo.trim().toLowerCase()}`;
          const matchedPo = createdByKey.get(matchKey);
          return matchedPo
            ? { ...d, poId: matchedPo.id, orderNo: matchedPo.orderNo, version: d.version + 1 }
            : d;
        }),
      };
    });

    setGuardNotice(`นำเข้าใบสั่งซื้อ (PO) สำเร็จ ${payloads.length} ใบเรียบร้อยแล้ว`);
  };

  const handleUpdatePo = (
    id: string,
    po: Omit<PurchaseOrder, 'id' | 'createdAt' | 'isLocked'>
  ) => {
    if (!ensureProjectWritable('แก้ไขใบสั่งซื้อ PO')) return;
    const oldPoSnapshot = workspace?.purchaseOrders.find((p) => p.id === id);
    if (!oldPoSnapshot) return;
    const linkedBillCount = (workspace?.deliveryOrders || []).filter(
      (d) =>
        d.projectId === oldPoSnapshot.projectId &&
        (d.poId === id ||
          (d.materialTrack === oldPoSnapshot.materialTrack &&
            d.orderNo.trim().toLowerCase() === oldPoSnapshot.orderNo.trim().toLowerCase()))
    ).length;
    if (role === 'site') {
      if (!canEditPoByRole(oldPoSnapshot, role, linkedBillCount, isProjectClosed)) {
        setGuardNotice(
          'สิทธิ์ Site แก้ไขได้เฉพาะใบสั่งซื้อหน้างานที่ยังรอตรวจ/ถูกส่งกลับมาให้ Site แก้ และยังไม่มีการรับ DO เข้า'
        );
        return;
      }
      if (!po.attachmentDataUrl) {
        setGuardNotice('กรุณาแนบภาพถ่ายใบสั่งซื้อที่เขียนหน้างานก่อนบันทึกแก้ไข');
        return;
      }
    }
    const nowDay = getTodayIso();
    const isAdmin = role === 'admin';
    const isOffice = role === 'office';
    const isSite = role === 'site';
    persist((prev) => {
      const oldPo = prev.purchaseOrders.find((p) => p.id === id);
      const nextPos = prev.purchaseOrders.map((p) => {
        if (p.id !== id) return p;
        const safePayload: Omit<PurchaseOrder, 'id' | 'createdAt' | 'isLocked'> = isSite
          ? {
              ...po,
              hasVat: p.hasVat,
              vatMode: p.vatMode,
              paymentTermText: p.paymentTermText || '',
              lines: po.lines.map((l) => {
                const prevLine = p.lines.find((ol) => ol.id === l.id);
                return {
                  ...l,
                  unitPriceExclVat: prevLine?.unitPriceExclVat,
                  unitPriceInclVat: prevLine?.unitPriceInclVat,
                };
              }),
            }
          : po;
        return {
          ...p,
          ...safePayload,
          id: p.id,
          createdAt: p.createdAt,
          isLocked: p.isLocked,
          createdByRole: p.createdByRole,
          poStatus: po.poStatus ?? p.poStatus,
          closedReason: po.closedReason ?? p.closedReason,
          closedAt: po.closedAt ?? p.closedAt,
          officeReviewedBy: isSite
            ? undefined
            : isOffice
            ? 'ฝ่ายจัดซื้อ-บัญชี (Office)'
            : p.officeReviewedBy,
          officeReviewedAt: isSite ? undefined : isOffice ? nowDay : p.officeReviewedAt,
          approvalStatus: isAdmin ? ('APPROVED' as const) : ('PENDING_APPROVAL' as const),
          approvedBy: isAdmin ? 'ผู้บริหาร / Admin' : undefined,
          approvedAt: isAdmin ? nowDay : undefined,
          revisionNote: undefined,
          revisionTargetRole: undefined,
        };
      });
      if (!oldPo) return { ...prev, purchaseOrders: nextPos };

      const oldNoClean = oldPo.orderNo.trim().toLowerCase();
      const nextDos = prev.deliveryOrders.map((d) => {
        if (d.projectId !== oldPo.projectId) return d;
        const matchesOld =
          d.poId === id ||
          (d.materialTrack === oldPo.materialTrack &&
            d.orderNo.trim().toLowerCase() === oldNoClean);
        if (!matchesOld) return d;
        if (d.poId === id && d.orderNo === po.orderNo) return d;
        return {
          ...d,
          poId: id,
          orderNo: po.orderNo,
          version: d.version + 1,
        };
      });
      return { ...prev, purchaseOrders: nextPos, deliveryOrders: nextDos };
    });
    if (po.attachmentDataUrl !== oldPoSnapshot.attachmentDataUrl || po.orderNo !== oldPoSnapshot.orderNo || po.orderDate !== oldPoSnapshot.orderDate) {
      syncDriveField({
        projectId: oldPoSnapshot.projectId,
        docKind: 'PO',
        docId: id,
        docNo: po.orderNo,
        docDate: po.orderDate,
        dataUrl: po.attachmentDataUrl,
        fileName: po.attachmentName,
        previousUrl: oldPoSnapshot.attachmentDataUrl,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            purchaseOrders: p.purchaseOrders.map((item) =>
              item.id === id
                ? { ...item, attachmentDataUrl: storedUrl, attachmentName: storedName }
                : item
            ),
          }));
        },
      });
    }
  };

  const handleVerifySitePo = (id: string) => {
    if (role === 'site') {
      setGuardNotice('เฉพาะ Office หรือ Admin เท่านั้นที่สามารถยืนยันตรวจ PO หน้างานได้');
      return;
    }
    if (!ensureProjectWritable('ตรวจยืนยัน PO หน้างาน')) return;
    const targetPo = workspace?.purchaseOrders.find(
      (p) => p.id === id && p.projectId === activeProject.id
    );
    if (!targetPo) return;
    if (
      targetPo.materialTrack === 'general' &&
      targetPo.lines.some((l) => !(Number(l.unitPriceExclVat) > 0))
    ) {
      setGuardNotice(
        `PO ${targetPo.orderNo} (วัสดุทั่วไป) ยังไม่มีราคาต่อหน่วย — กรุณากดแก้ไขเพื่อลงราคาและ VAT ก่อนส่ง Admin อนุมัติ`
      );
      return;
    }
    const nowDay = getTodayIso();
    persist((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((p) =>
        p.id === id && p.projectId === activeProject.id
          ? {
              ...p,
              officeReviewedBy: 'ฝ่ายจัดซื้อ-บัญชี (Office)',
              officeReviewedAt: nowDay,
            }
          : p
      ),
    }));
  };

  const handleApprovePo = (id: string) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถอนุมัติใบสั่งซื้อ PO ได้');
      return;
    }
    if (!ensureProjectWritable('อนุมัติใบสั่งซื้อ PO')) return;
    const nowDay = getTodayIso();
    persist((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((p) =>
        p.id === id && p.projectId === activeProject.id
          ? {
              ...p,
              approvalStatus: 'APPROVED',
              approvedBy: 'ผู้บริหาร / Admin',
              approvedAt: nowDay,
              revisionNote: undefined,
              revisionTargetRole: undefined,
            }
          : p
      ),
    }));
  };

  const handleRequestPoRevision = (
    id: string,
    reason: string,
    targetRole?: 'office' | 'site'
  ) => {
    if (role === 'site') {
      setGuardNotice('สิทธิ์ Site ไม่สามารถส่งกลับแก้ไขใบสั่งซื้อ PO ได้');
      return;
    }
    const targetPo = workspace?.purchaseOrders.find(
      (p) => p.id === id && p.projectId === activeProject.id
    );
    if (!targetPo) return;
    if (role === 'office' && targetPo.createdByRole !== 'site') {
      setGuardNotice('Office สามารถส่งแก้ไขกลับหน้างานได้เฉพาะ PO ที่เปิดจาก Site เท่านั้น');
      return;
    }
    if (!ensureProjectWritable('ส่งแก้ไขใบสั่งซื้อ PO')) return;
    const cleanReason = reason.trim();
    if (!cleanReason) {
      setGuardNotice('กรุณาระบุเหตุผลในการส่งแก้ไขใบสั่งซื้อ PO');
      return;
    }
    const resolvedTarget: 'office' | 'site' =
      role === 'office'
        ? 'site'
        : targetPo.createdByRole === 'site'
        ? targetRole || getPoRevisionTargetRole(targetPo)
        : 'office';
    persist((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((p) =>
        p.id === id && p.projectId === activeProject.id
          ? {
              ...p,
              approvalStatus: 'REVISION_REQUIRED',
              revisionNote: cleanReason,
              revisionTargetRole: resolvedTarget,
              officeReviewedBy: resolvedTarget === 'site' ? undefined : p.officeReviewedBy,
              officeReviewedAt: resolvedTarget === 'site' ? undefined : p.officeReviewedAt,
              approvedBy: undefined,
              approvedAt: undefined,
            }
          : p
      ),
    }));
  };

  const handleSetPoStatus = (
    id: string,
    poStatus: PoLifecycleStatus,
    closedReason?: string
  ) => {
    if (role === 'site') {
      setGuardNotice('สิทธิ์ Site ไม่สามารถปิดจบใบสั่งซื้อ PO ได้');
      return;
    }
    if (!ensureProjectWritable('ปรับสถานะปิดจบใบสั่งซื้อ PO')) return;
    persist((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((p) =>
        p.id === id
          ? {
              ...p,
              poStatus,
              closedReason:
                poStatus === 'OPEN' ? undefined : closedReason?.trim() || p.closedReason,
              closedAt: poStatus === 'OPEN' ? undefined : getTodayIso(),
            }
          : p
      ),
    }));
  };

  const handleDeletePo = (id: string) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถลบใบสั่งซื้อ PO ได้');
      return;
    }
    if (!ensureProjectWritable('ลบใบสั่งซื้อ PO')) return;
    persist((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.filter((p) => p.id !== id),
    }));
  };

  const handleUpdatePoMatrixAudit = (
    poId: string,
    updater: (prev?: PoMatrixAuditState) => PoMatrixAuditState
  ) => {
    if (role === 'site') {
      setGuardNotice('สิทธิ์ Site ไม่สามารถบันทึกผลตรวจสอบรับตาม PO ได้');
      return;
    }
    if (!ensureProjectWritable('บันทึกผลตรวจสอบรับตาม PO')) return;
    persist((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((p) =>
        p.id === poId ? { ...p, matrixAudit: updater(p.matrixAudit) } : p
      ),
    }));
  };

  const handleSaveDo = (
    payload: Omit<
      DeliveryOrder,
      | 'id'
      | 'savedAt'
      | 'dailyCheckNo'
      | 'billingDocNo'
      | 'vendorInvoiceNo'
      | 'rrNo'
      | 'paidDate'
      | 'deductDocNo'
      | 'deductPeriod'
      | 'deductDate'
      | 'isLocked'
      | 'priceSnapshotLocked'
      | 'version'
    >
  ) => {
    if (!ensureProjectWritable('บันทึกบิล DO')) return;
    const nowDay = getTodayIso();
    const isVerifierRole = role !== 'site';
    const createdDoId = `do-${Date.now()}`;
    persist((prev) => {
      const matchedPo =
        (payload.poId
          ? prev.purchaseOrders.find((p) => p.id === payload.poId)
          : undefined) ||
        (payload.orderNo.trim()
          ? prev.purchaseOrders.find(
              (p) =>
                p.projectId === payload.projectId &&
                p.materialTrack === payload.materialTrack &&
                p.orderNo.trim().toLowerCase() === payload.orderNo.trim().toLowerCase()
            )
          : undefined);
      const created: DeliveryOrder = {
        ...payload,
        poId: matchedPo?.id || payload.poId,
        id: createdDoId,
        savedAt: nowDay,
        dailyCheckNo: '',
        billingDocNo: '',
        vendorInvoiceNo: '',
        rrNo: '',
        paidDate: '',
        deductDocNo: '',
        deductPeriod: '',
        deductDate: '',
        isLocked: false,
        priceSnapshotLocked: false,
        materialPriceLocked: false,
        freightPriceLocked: false,
        verificationStatus: isVerifierRole ? 'VERIFIED' : 'PENDING_OFFICE_CHECK',
        createdByRole: role,
        verifiedBy: isVerifierRole
          ? role === 'admin'
            ? 'Admin / ผู้บริหาร'
            : 'ฝ่ายจัดซื้อ-บัญชี (Office)'
          : undefined,
        verifiedAt: isVerifierRole ? nowDay : undefined,
        revisionNote: undefined,
        version: 1,
      };
      return {
        ...prev,
        deliveryOrders: [created, ...prev.deliveryOrders],
      };
    });
    if (payload.attachmentDataUrl) {
      syncDriveField({
        projectId: payload.projectId,
        docKind: 'DO',
        docId: createdDoId,
        docNo: payload.receiptNo,
        docDate: payload.deliveryDate,
        dataUrl: payload.attachmentDataUrl,
        fileName: payload.attachmentName,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            deliveryOrders: p.deliveryOrders.map((d) =>
              d.id === createdDoId
                ? { ...d, attachmentDataUrl: storedUrl, attachmentName: storedName }
                : d
            ),
          }));
        },
      });
    }
  };

  const handleImportDos = (payloads: DoImportPayload[]) => {
    if (!payloads.length) return;
    if (role !== 'admin' && role !== 'office') {
      setGuardNotice('เฉพาะสิทธิ์ Admin และ Office เท่านั้นที่สามารถนำเข้าข้อมูล DO จาก CSV ได้');
      return;
    }
    if (!ensureProjectWritable('นำเข้าบิล DO จาก CSV')) return;

    const nowDay = getTodayIso();
    const stampBase = Date.now();
    persist((prev) => {
      const createdList: DeliveryOrder[] = payloads.map((payload, idx) => {
        const matchedPo =
          (payload.poId
            ? prev.purchaseOrders.find((p) => p.id === payload.poId)
            : undefined) ||
          (payload.orderNo.trim()
            ? prev.purchaseOrders.find(
                (p) =>
                  p.projectId === payload.projectId &&
                  p.materialTrack === payload.materialTrack &&
                  p.orderNo.trim().toLowerCase() === payload.orderNo.trim().toLowerCase()
              )
            : undefined);
        return {
          ...payload,
          poId: matchedPo?.id || payload.poId,
          id: `do-${stampBase}-${idx}`,
          savedAt: nowDay,
          dailyCheckNo: '',
          billingDocNo: '',
          vendorInvoiceNo: '',
          rrNo: '',
          paidDate: '',
          deductDocNo: '',
          deductPeriod: '',
          deductDate: '',
          isLocked: false,
          priceSnapshotLocked: false,
          materialPriceLocked: false,
          freightPriceLocked: false,
          verificationStatus: 'VERIFIED',
          createdByRole: role,
          verifiedBy:
            role === 'admin' ? 'Admin / ผู้บริหาร' : 'ฝ่ายจัดซื้อ-บัญชี (Office)',
          verifiedAt: nowDay,
          revisionNote: undefined,
          version: 1,
        };
      });
      return {
        ...prev,
        deliveryOrders: [...createdList, ...prev.deliveryOrders],
      };
    });
  };

  const handleUpdateDo = (
    id: string,
    payload: Omit<
      DeliveryOrder,
      | 'id'
      | 'savedAt'
      | 'dailyCheckNo'
      | 'billingDocNo'
      | 'vendorInvoiceNo'
      | 'rrNo'
      | 'paidDate'
      | 'deductDocNo'
      | 'deductPeriod'
      | 'deductDate'
      | 'isLocked'
      | 'priceSnapshotLocked'
      | 'materialPriceLocked'
      | 'freightPriceLocked'
      | 'deductSnapshotTotal'
      | 'deductBuyPreVatSnapshot'
      | 'deductFreightPreVatSnapshot'
      | 'version'
    >
  ) => {
    if (!ensureProjectWritable('แก้ไขบิล DO')) return;
    const targetSnapshot = workspace.deliveryOrders.find((d) => d.id === id);
    if (!targetSnapshot || !isDoEditable(targetSnapshot, workspace.billingDocs, role)) {
      setGuardNotice(
        role === 'site'
          ? 'บิล DO นี้ผ่านการตรวจสอบจาก Office หรือผูกวางบิลแล้ว Site ไม่สามารถแก้ไขได้'
          : 'บิล DO นี้ถูกล็อกและไม่สามารถแก้ไขได้'
      );
      return;
    }
    const nowDay = getTodayIso();
    const isVerifierRole = role !== 'site';

    persist((prev) => {
      const target = prev.deliveryOrders.find((d) => d.id === id);
      if (!target || !isDoEditable(target, prev.billingDocs, role)) return prev;

      const matLocked = isDoMaterialLocked(target, prev.billingDocs);
      const frtLocked = isDoFreightLocked(target, prev.billingDocs);
      const dedLocked = Boolean(target.deductDocNo);

      const nextDos = prev.deliveryOrders.map((d) => {
        if (d.id !== id) return d;
        const resolvedLines = matLocked
          ? d.lines
          : dedLocked
          ? payload.lines.map((pl) => {
              const oldLine = d.lines.find((ol) => ol.id === pl.id || ol.description === pl.description);
              const frozenDeductRate =
                oldLine && oldLine.contractorRateInclVat > 0
                  ? oldLine.contractorRateInclVat
                  : oldLine
                  ? round2(oldLine.unitPriceExclVat * 1.07)
                  : pl.contractorRateInclVat;
              return { ...pl, contractorRateInclVat: frozenDeductRate };
            })
          : payload.lines;

        let resolvedStoneInfo = payload.stoneInfo;
        if (d.materialTrack === 'stone' && d.stoneInfo && payload.stoneInfo) {
          const baseStone = {
            ...payload.stoneInfo,
            ...(matLocked
              ? {
                  stoneType: d.stoneInfo.stoneType,
                  unit: d.stoneInfo.unit,
                  inBill: d.stoneInfo.inBill,
                  outBill: d.stoneInfo.outBill,
                  netBill: d.stoneInfo.netBill,
                  stoneUnitPrice: d.stoneInfo.stoneUnitPrice,
                  stoneTotal: d.stoneInfo.stoneTotal,
                }
              : {}),
            ...(frtLocked
              ? {
                  transportMode: d.stoneInfo.transportMode,
                  transporter: d.stoneInfo.transporter,
                  truckPlate: d.stoneInfo.truckPlate,
                  freightRoute: d.stoneInfo.freightRoute,
                  freightDistanceKm: d.stoneInfo.freightDistanceKm,
                  freightWeightBasis: d.stoneInfo.freightWeightBasis,
                  freightRate: d.stoneInfo.freightRate,
                  freightTotal: d.stoneInfo.freightTotal,
                }
              : {}),
            ...(dedLocked
              ? {
                  destination: d.stoneInfo.destination,
                  deductStoneUnitPrice: d.stoneInfo.deductStoneUnitPrice,
                  deductFreightRate: d.stoneInfo.deductFreightRate,
                }
              : {}),
            freightBillingDocNo:
              d.stoneInfo.freightBillingDocNo || payload.stoneInfo.freightBillingDocNo,
            freightInvoiceNo: d.stoneInfo.freightInvoiceNo,
            freightBillingPeriod: d.stoneInfo.freightBillingPeriod,
            freightRrNo: d.stoneInfo.freightRrNo,
            freightPaidDate: d.stoneInfo.freightPaidDate,
          };
          const recomputed = computeStoneMetrics({
            inBill: baseStone.inBill,
            outBill: baseStone.outBill,
            inScale: baseStone.inScale,
            outScale: baseStone.outScale,
            stoneUnitPrice: baseStone.stoneUnitPrice,
            freightRate: baseStone.freightRate,
            freightWeightBasis: baseStone.freightWeightBasis,
          });
          resolvedStoneInfo = {
            ...baseStone,
            netBill: recomputed.netBill,
            netScale: recomputed.netScale,
            weightDiff: recomputed.weightDiff,
            weightDiffPct: recomputed.weightDiffPct,
            stoneTotal: recomputed.stoneTotal,
            freightTotal:
              baseStone.transportMode === 'SELF_HAUL' ? 0 : recomputed.freightTotal,
          };
        }

        const dedSnapTotal =
          dedLocked && d.deductSnapshotTotal === undefined
            ? getDoDeductTotal(d)
            : d.deductSnapshotTotal;
        const dedBuySnap =
          dedLocked && d.deductBuyPreVatSnapshot === undefined
            ? getDoTotalExclVat(d)
            : d.deductBuyPreVatSnapshot;
        const dedFrtSnap =
          dedLocked && d.deductFreightPreVatSnapshot === undefined
            ? getDoFreightTotal(d)
            : d.deductFreightPreVatSnapshot;

        const nextOrderNo = matLocked ? d.orderNo : payload.orderNo;
        const resolvedPo =
          (!matLocked && payload.poId
            ? prev.purchaseOrders.find((p) => p.id === payload.poId)
            : undefined) ||
          (nextOrderNo.trim()
            ? prev.purchaseOrders.find(
                (p) =>
                  p.projectId === d.projectId &&
                  p.materialTrack === d.materialTrack &&
                  p.orderNo.trim().toLowerCase() === nextOrderNo.trim().toLowerCase()
              )
            : undefined);

        return {
          ...d,
          ...payload,
          id: d.id,
          savedAt: d.savedAt,
          deliveryDate: matLocked ? d.deliveryDate : payload.deliveryDate,
          poId: matLocked ? d.poId || resolvedPo?.id : resolvedPo?.id || payload.poId,
          orderNo: nextOrderNo,
          supplier: matLocked ? d.supplier : payload.supplier,
          allocationMode: dedLocked ? d.allocationMode : payload.allocationMode,
          contractor: dedLocked ? d.contractor : payload.contractor,
          lines: resolvedLines,
          stoneInfo: resolvedStoneInfo,
          dailyCheckNo: d.dailyCheckNo,
          billingDocNo: d.billingDocNo,
          vendorInvoiceNo: d.vendorInvoiceNo,
          rrNo: d.rrNo,
          paidDate: d.paidDate,
          deductDocNo: d.deductDocNo,
          deductPeriod: d.deductPeriod,
          deductDate: d.deductDate,
          isLocked: d.isLocked,
          priceSnapshotLocked: d.priceSnapshotLocked,
          materialPriceLocked: d.materialPriceLocked,
          freightPriceLocked: d.freightPriceLocked,
          deductSnapshotTotal: dedSnapTotal,
          deductBuyPreVatSnapshot: dedBuySnap,
          deductFreightPreVatSnapshot: dedFrtSnap,
          verificationStatus: isVerifierRole
            ? ('VERIFIED' as const)
            : ('PENDING_OFFICE_CHECK' as const),
          verifiedBy: isVerifierRole
            ? role === 'admin'
              ? 'Admin / ผู้บริหาร'
              : 'ฝ่ายจัดซื้อ-บัญชี (Office)'
            : undefined,
          verifiedAt: isVerifierRole ? nowDay : undefined,
          revisionNote: undefined,
          version: d.version + 1,
        };
      });

      const updatedDo = nextDos.find((d) => d.id === id);
      const nextIssues =
        updatedDo && updatedDo.materialTrack === 'general' && !matLocked
          ? prev.materialIssues.map((iss) => {
              if (iss.deliveryOrderId !== id || iss.deductDocNo) return iss;
              const matchedLine = updatedDo.lines.find(
                (l) => l.id === iss.deliveryOrderLineId
              );
              if (!matchedLine) return iss;
              const effectiveUnitExcl =
                matchedLine.quantity > 0
                  ? round2(getLineTotalExclVat(matchedLine) / matchedLine.quantity)
                  : matchedLine.unitPriceExclVat;
              const deductRate =
                matchedLine.contractorRateInclVat > 0
                  ? matchedLine.contractorRateInclVat
                  : round2(effectiveUnitExcl * 1.07);
              return {
                ...iss,
                itemDescription: matchedLine.description,
                unit: matchedLine.unit,
                unitCostExclVat: effectiveUnitExcl,
                deductAmountInclVat: round2(iss.issuedQty * deductRate),
              };
            })
          : prev.materialIssues;

      return {
        ...prev,
        deliveryOrders: nextDos,
        materialIssues: nextIssues,
      };
    });
    if (
      payload.attachmentDataUrl !== targetSnapshot.attachmentDataUrl ||
      payload.receiptNo !== targetSnapshot.receiptNo ||
      payload.deliveryDate !== targetSnapshot.deliveryDate
    ) {
      syncDriveField({
        projectId: targetSnapshot.projectId,
        docKind: 'DO',
        docId: id,
        docNo: payload.receiptNo,
        docDate: payload.deliveryDate,
        dataUrl: payload.attachmentDataUrl,
        fileName: payload.attachmentName,
        previousUrl: targetSnapshot.attachmentDataUrl,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            deliveryOrders: p.deliveryOrders.map((d) =>
              d.id === id
                ? { ...d, attachmentDataUrl: storedUrl, attachmentName: storedName }
                : d
            ),
          }));
        },
      });
    }
  };

  const handleVerifyDo = (id: string) => {
    if (role === 'site') {
      setGuardNotice('เฉพาะ Office หรือ Admin เท่านั้นที่สามารถตรวจยืนยันบิล DO ได้');
      return;
    }
    if (!ensureProjectWritable('ตรวจยืนยันบิล DO')) return;
    const nowDay = getTodayIso();
    const verifierLabel =
      role === 'admin' ? 'Admin / ผู้บริหาร' : 'ฝ่ายจัดซื้อ-บัญชี (Office)';
    persist((prev) => ({
      ...prev,
      deliveryOrders: prev.deliveryOrders.map((d) =>
        d.id === id && d.projectId === activeProject.id
          ? {
              ...d,
              verificationStatus: 'VERIFIED',
              verifiedBy: verifierLabel,
              verifiedAt: nowDay,
              revisionNote: undefined,
              version: d.version + 1,
            }
          : d
      ),
    }));
  };

  const handleRequestDoRevision = (id: string, reason: string) => {
    if (role === 'site') {
      setGuardNotice('เฉพาะ Office หรือ Admin เท่านั้นที่สามารถส่งแก้บิล DO ได้');
      return;
    }
    if (!ensureProjectWritable('ส่งแก้ไขบิล DO')) return;
    const cleanReason = reason.trim();
    if (!cleanReason) {
      setGuardNotice('กรุณาระบุเหตุผลในการส่งแก้บิล DO');
      return;
    }
    const targetDo = workspace.deliveryOrders.find(
      (d) => d.id === id && d.projectId === activeProject.id
    );
    if (!targetDo) return;
    const isBilled =
      Boolean(targetDo.billingDocNo) ||
      Boolean(targetDo.stoneInfo?.freightBillingDocNo) ||
      workspace.billingDocs.some((b) => b.deliveryOrderIds.includes(id));
    if (targetDo.isLocked || isBilled || targetDo.deductDocNo) {
      setGuardNotice('ไม่สามารถส่งแก้บิล DO ที่ผูกใบวางบิลหรือใบหักผู้รับเหมาแล้วได้');
      return;
    }
    persist((prev) => ({
      ...prev,
      deliveryOrders: prev.deliveryOrders.map((d) =>
        d.id === id && d.projectId === activeProject.id
          ? {
              ...d,
              verificationStatus: 'REVISION_REQUIRED',
              revisionNote: cleanReason,
              verifiedBy: undefined,
              verifiedAt: undefined,
              version: d.version + 1,
            }
          : d
      ),
    }));
  };

  const handleDeleteDo = (id: string) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถลบบิล DO ได้');
      return;
    }
    if (!ensureProjectWritable('ลบบิล DO')) return;
    persist((prev) => ({
      ...prev,
      deliveryOrders: prev.deliveryOrders.filter((d) => d.id !== id || !isDoDeletable(d)),
    }));
  };

  const handleAddMaterialIssue = (
    issue: Omit<MaterialIssueRecord, 'id' | 'deductDocNo'>
  ) => {
    if (!ensureProjectWritable('บันทึกเบิกจ่ายวัสดุ')) return;
    const created: MaterialIssueRecord = {
      ...issue,
      id: `iss-${Date.now()}`,
      deductDocNo: '',
    };
    persist((prev) => ({
      ...prev,
      materialIssues: [created, ...prev.materialIssues],
    }));
  };

  const handleImportMaterialIssues = (
    issues: Omit<MaterialIssueRecord, 'id' | 'deductDocNo'>[]
  ) => {
    if (!issues.length) return;
    if (role !== 'admin' && role !== 'office') {
      setGuardNotice(
        'เฉพาะสิทธิ์ Admin และ Office เท่านั้นที่สามารถนำเข้าประวัติเบิกจ่ายวัสดุจาก CSV ได้'
      );
      return;
    }
    if (!ensureProjectWritable('นำเข้าประวัติเบิกจ่ายวัสดุจาก CSV')) return;
    const stampBase = Date.now();
    const created: MaterialIssueRecord[] = issues.map((iss, idx) => ({
      ...iss,
      id: `iss-${stampBase}-${idx}`,
      deductDocNo: '',
    }));
    persist((prev) => ({
      ...prev,
      materialIssues: [...created, ...prev.materialIssues],
    }));
  };

  const handleSaveDailyCheckBatch = (
    checkNo: string,
    selectedIds: string[],
    visibleIds: string[]
  ) => {
    if (!ensureProjectWritable('บันทึกเช็คลิสต์ประจำวัน')) return;
    const selectedSet = new Set(selectedIds);
    const visibleSet = new Set(visibleIds);
    persist((prev) => ({
      ...prev,
      deliveryOrders: prev.deliveryOrders.map((d) => {
        if (d.projectId !== activeProject.id || d.materialTrack !== 'concrete') return d;
        if (selectedSet.has(d.id)) {
          return { ...d, dailyCheckNo: checkNo, version: d.version + 1 };
        }
        if (
          visibleSet.has(d.id) &&
          d.dailyCheckNo.toLowerCase() === checkNo.toLowerCase()
        ) {
          return { ...d, dailyCheckNo: '', version: d.version + 1 };
        }
        return d;
      }),
    }));
  };

  const handleBatchAdjustDoPrice = (
    doIds: string[],
    specName: string,
    newUnitPrice: number
  ) => {
    if (!ensureProjectWritable('ปรับราคาใน DO')) return;
    const targetIds = new Set(doIds);
    const normSpec = specName.trim().toLowerCase();
    persist((prev) => {
      const adjustedGeneralLineIds = new Set<string>();
      const nextDos = prev.deliveryOrders.map((d) => {
        if (!targetIds.has(d.id) || isDoMaterialLocked(d, prev.billingDocs)) return d;

        const hasDed = Boolean(d.deductDocNo);
        const dedSnapTotal =
          hasDed && d.deductSnapshotTotal === undefined
            ? getDoDeductTotal(d)
            : d.deductSnapshotTotal;
        const dedBuySnap =
          hasDed && d.deductBuyPreVatSnapshot === undefined
            ? getDoTotalExclVat(d)
            : d.deductBuyPreVatSnapshot;
        const dedFrtSnap =
          hasDed && d.deductFreightPreVatSnapshot === undefined
            ? getDoFreightTotal(d)
            : d.deductFreightPreVatSnapshot;

        if (d.materialTrack === 'stone' && d.stoneInfo) {
          const stoneMatch =
            (d.stoneInfo.stoneType || d.lines[0]?.description || '').trim().toLowerCase() ===
            normSpec;
          if (!stoneMatch) return d;
          const prevFreightEff =
            d.stoneInfo.transportMode === 'SELF_HAUL' ||
            d.stoneInfo.freightWeightBasis === 'INCLUDED_IN_MATERIAL'
              ? 0
              : d.stoneInfo.freightRate;
          const nextStoneTotal = round2(d.stoneInfo.netBill * newUnitPrice);
          return {
            ...d,
            lines: d.lines.map((l) => ({
              ...l,
              unitPriceExclVat: newUnitPrice,
            })),
            stoneInfo: {
              ...d.stoneInfo,
              stoneUnitPrice: newUnitPrice,
              stoneTotal: nextStoneTotal,
              deductStoneUnitPrice:
                hasDed && d.stoneInfo.deductStoneUnitPrice === undefined
                  ? d.stoneInfo.stoneUnitPrice
                  : d.stoneInfo.deductStoneUnitPrice,
              deductFreightRate:
                hasDed && d.stoneInfo.deductFreightRate === undefined
                  ? prevFreightEff
                  : d.stoneInfo.deductFreightRate,
            },
            deductSnapshotTotal: dedSnapTotal,
            deductBuyPreVatSnapshot: dedBuySnap,
            deductFreightPreVatSnapshot: dedFrtSnap,
            version: d.version + 1,
          };
        }

        let anyLineMatched = false;
        const nextLines = d.lines.map((l) => {
          if (l.description.trim().toLowerCase() !== normSpec) return l;
          anyLineMatched = true;
          if (d.materialTrack === 'general') {
            adjustedGeneralLineIds.add(l.id);
          }
          const oldNet = getLineTotalExclVat(l);
          const oldEff = l.quantity > 0 ? oldNet / l.quantity : l.unitPriceExclVat;
          const nextNet = Math.max(
            0,
            round2(l.quantity * newUnitPrice - Number(l.discount || 0))
          );
          const nextEff = l.quantity > 0 ? nextNet / l.quantity : newUnitPrice;

          let nextContractorRate = l.contractorRateInclVat;
          if (hasDed) {
            // Preserve frozen DED contractor rate
            if (nextContractorRate <= 0) {
              nextContractorRate = round2(oldEff * 1.07);
            }
          } else if (d.materialTrack === 'general' && nextContractorRate > 0) {
            const wasAutoVat = Math.abs(l.contractorRateInclVat - round2(oldEff * 1.07)) < 0.05;
            const wasAutoNoVat = Math.abs(l.contractorRateInclVat - round2(oldEff)) < 0.05;
            if (wasAutoVat) {
              nextContractorRate = round2(nextEff * 1.07);
            } else if (wasAutoNoVat) {
              nextContractorRate = round2(nextEff);
            }
          }

          return {
            ...l,
            unitPriceExclVat: newUnitPrice,
            contractorRateInclVat: nextContractorRate,
          };
        });

        if (!anyLineMatched) return d;
        return {
          ...d,
          lines: nextLines,
          deductSnapshotTotal: dedSnapTotal,
          deductBuyPreVatSnapshot: dedBuySnap,
          deductFreightPreVatSnapshot: dedFrtSnap,
          version: d.version + 1,
        };
      });

      const nextIssues =
        adjustedGeneralLineIds.size > 0
          ? prev.materialIssues.map((iss) => {
              if (!adjustedGeneralLineIds.has(iss.deliveryOrderLineId)) return iss;
              const updatedDo = nextDos.find((d) => d.id === iss.deliveryOrderId);
              const matchedLine = updatedDo?.lines.find(
                (l) => l.id === iss.deliveryOrderLineId
              );
              if (!matchedLine) return iss;
              const effectiveUnitExcl =
                matchedLine.quantity > 0
                  ? round2(getLineTotalExclVat(matchedLine) / matchedLine.quantity)
                  : matchedLine.unitPriceExclVat;
              if (iss.deductDocNo) {
                return {
                  ...iss,
                  deductSnapshotCostExclVat:
                    iss.deductSnapshotCostExclVat ?? iss.unitCostExclVat,
                  unitCostExclVat: effectiveUnitExcl,
                };
              }
              const deductRate =
                matchedLine.contractorRateInclVat > 0
                  ? matchedLine.contractorRateInclVat
                  : round2(effectiveUnitExcl * 1.07);
              return {
                ...iss,
                unitCostExclVat: effectiveUnitExcl,
                deductAmountInclVat: round2(iss.issuedQty * deductRate),
              };
            })
          : prev.materialIssues;

      return {
        ...prev,
        deliveryOrders: nextDos,
        materialIssues: nextIssues,
      };
    });
  };

  const handleBatchAdjustDoFreight = (
    updates: Array<{
      doId: string;
      freightRoute?: string;
      freightDistanceKm?: number;
      freightWeightBasis?: FreightWeightBasis;
      freightRate: number;
    }>
  ) => {
    if (!ensureProjectWritable('ปรับเส้นทาง/ค่าบรรทุกใน DO')) return;
    const updateMap = new Map(updates.map((u) => [u.doId, u]));
    persist((prev) => ({
      ...prev,
      deliveryOrders: prev.deliveryOrders.map((d) => {
        const upd = updateMap.get(d.id);
        if (
          !upd ||
          d.materialTrack !== 'stone' ||
          !d.stoneInfo ||
          d.stoneInfo.transportMode === 'SELF_HAUL' ||
          isDoFreightLocked(d, prev.billingDocs)
        ) {
          return d;
        }

        const hasDed = Boolean(d.deductDocNo);
        const dedSnapTotal =
          hasDed && d.deductSnapshotTotal === undefined
            ? getDoDeductTotal(d)
            : d.deductSnapshotTotal;
        const dedBuySnap =
          hasDed && d.deductBuyPreVatSnapshot === undefined
            ? getDoTotalExclVat(d)
            : d.deductBuyPreVatSnapshot;
        const dedFrtSnap =
          hasDed && d.deductFreightPreVatSnapshot === undefined
            ? getDoFreightTotal(d)
            : d.deductFreightPreVatSnapshot;
        const prevFreightEff =
          d.stoneInfo.freightWeightBasis === 'INCLUDED_IN_MATERIAL'
            ? 0
            : d.stoneInfo.freightRate;

        const nextBasis =
          upd.freightWeightBasis ?? d.stoneInfo.freightWeightBasis ?? 'DO_BILL';
        const metrics = computeStoneMetrics({
          inBill: d.stoneInfo.inBill,
          outBill: d.stoneInfo.outBill,
          inScale: d.stoneInfo.inScale,
          outScale: d.stoneInfo.outScale,
          stoneUnitPrice: d.stoneInfo.stoneUnitPrice,
          freightRate: upd.freightRate,
          freightWeightBasis: nextBasis,
        });

        return {
          ...d,
          stoneInfo: {
            ...d.stoneInfo,
            freightRoute:
              upd.freightRoute !== undefined ? upd.freightRoute : d.stoneInfo.freightRoute,
            freightDistanceKm:
              upd.freightDistanceKm !== undefined
                ? upd.freightDistanceKm
                : d.stoneInfo.freightDistanceKm,
            freightWeightBasis: nextBasis,
            freightRate: upd.freightRate,
            freightTotal: metrics.freightTotal,
            deductStoneUnitPrice:
              hasDed && d.stoneInfo.deductStoneUnitPrice === undefined
                ? d.stoneInfo.stoneUnitPrice
                : d.stoneInfo.deductStoneUnitPrice,
            deductFreightRate:
              hasDed && d.stoneInfo.deductFreightRate === undefined
                ? prevFreightEff
                : d.stoneInfo.deductFreightRate,
          },
          deductSnapshotTotal: dedSnapTotal,
          deductBuyPreVatSnapshot: dedBuySnap,
          deductFreightPreVatSnapshot: dedFrtSnap,
          version: d.version + 1,
        };
      }),
    }));
  };

  const blockIfLinkedToActiveDbm = (handoffId: string, docLabel: string): boolean => {
    const linkedDbm = getCrossSystemLinkByHandoffId(handoffId);
    if (linkedDbm && linkedDbm.dbmStatus !== 'cancelled') {
      setGuardNotice(
        `${docLabel} ถูกสร้างใบสำคัญจ่ายในระบบการเงิน (${linkedDbm.dbmNo}) แล้ว ไม่สามารถแก้ไข แจ้งแก้ไข หรือลบได้ กรุณายกเลิก (Void) เอกสารในระบบการเงินก่อน`
      );
      return true;
    }
    return false;
  };

  const handleSaveBillingDoc = (
    docPayload: Omit<BillingAuditDoc, 'id' | 'createdAt' | 'version'> & { id?: string },
    actionMode: BillingSaveActionMode
  ) => {
    if (role === 'site' || !ensureProjectWritable('บันทึกเอกสารวางบิล')) return;
    if (actionMode === 'APPROVE' && role !== 'admin') {
      setGuardNotice(
        'เฉพาะ Admin / ผู้บริหาร เท่านั้นที่อนุมัติส่งชุดวางบิลไป Finance ได้ (จัดซื้อบันทึก RR ส่งตรวจ และแจ้งแก้ไขได้)'
      );
      return;
    }
    const docId = docPayload.id || `bill-${Date.now()}`;
    const existingSnapshot = (workspace?.billingDocs || []).find((b) => b.id === docId);
    if (
      existingSnapshot &&
      blockIfLinkedToActiveDbm(
        `billing:${docId}`,
        `ชุดวางบิล ${existingSnapshot.docNo}`
      )
    ) {
      return;
    }
    const selectedSet = new Set(docPayload.deliveryOrderIds);
    persist((prev) => {
      const existing = prev.billingDocs.find((b) => b.id === docId);
      const nextDoc: BillingAuditDoc = existing
        ? {
            ...existing,
            ...docPayload,
            id: docId,
            version: existing.version + 1,
          }
        : {
            ...docPayload,
            id: docId,
            createdAt: new Date().toISOString(),
            version: 1,
          };

      const nextBills = existing
        ? prev.billingDocs.map((b) => (b.id === docId ? nextDoc : b))
        : [nextDoc, ...prev.billingDocs];

      const hasRr = Boolean(nextDoc.rrNo && nextDoc.rrNo.trim());
      const shouldLock =
        nextDoc.status === 'จ่ายแล้ว' ||
        ((actionMode === 'APPROVE' || nextDoc.status === 'ตรวจครบแล้ว') && hasRr);

      const nextDos = prev.deliveryOrders.map((d) => {
        if (d.projectId !== activeProject.id) return d;
        const isFreightLeg = nextDoc.billingLeg === 'freight';
        if (selectedSet.has(d.id)) {
          if (isFreightLeg && d.stoneInfo) {
            return {
              ...d,
              stoneInfo: {
                ...d.stoneInfo,
                freightBillingDocNo: nextDoc.docNo,
                freightInvoiceNo: nextDoc.invoiceNo,
                freightBillingPeriod: nextDoc.billingPeriod || '',
                freightRrNo: nextDoc.rrNo || '',
              },
              freightPriceLocked: shouldLock,
              isLocked: Boolean(d.paidDate || d.stoneInfo.freightPaidDate),
              version: d.version + 1,
            };
          }
          return {
            ...d,
            billingDocNo: nextDoc.docNo,
            vendorInvoiceNo: nextDoc.invoiceNo,
            rrNo: nextDoc.rrNo || '',
            materialPriceLocked: shouldLock,
            priceSnapshotLocked: shouldLock,
            isLocked: Boolean(d.paidDate || d.stoneInfo?.freightPaidDate),
            version: d.version + 1,
          };
        }
        if (isFreightLeg && d.stoneInfo?.freightBillingDocNo === nextDoc.docNo) {
          return {
            ...d,
            stoneInfo: {
              ...d.stoneInfo,
              freightBillingDocNo: '',
              freightInvoiceNo: '',
              freightBillingPeriod: '',
              freightRrNo: '',
              freightPaidDate: '',
            },
            freightPriceLocked: false,
            isLocked: Boolean(d.paidDate),
            version: d.version + 1,
          };
        }
        if (!isFreightLeg && d.billingDocNo === nextDoc.docNo) {
          return {
            ...d,
            billingDocNo: '',
            vendorInvoiceNo: '',
            rrNo: '',
            paidDate: '',
            materialPriceLocked: false,
            priceSnapshotLocked: false,
            isLocked: Boolean(d.stoneInfo?.freightPaidDate),
            version: d.version + 1,
          };
        }
        return d;
      });

      return { ...prev, billingDocs: nextBills, deliveryOrders: nextDos };
    }, (savedWorkspace) => {
      const savedDoc = savedWorkspace.billingDocs.find((bill) => bill.id === docId);
      if (!savedDoc) throw new Error('ไม่พบใบวางบิลหลังบันทึก');
      if (actionMode === 'REQUEST_REVISION' || savedDoc.status === 'แจ้งแก้ไข' || savedDoc.status === 'แบบร่าง') {
        retractProcurementHandoff(`billing:${savedDoc.id}`);
        syncRepairAndPartsBillingPayment(savedDoc, { clearPaidDate: true });
        return;
      }
      syncRepairAndPartsBillingPayment(savedDoc);
      const handoff = createBillingHandoffSnapshot(savedDoc, savedWorkspace);
      if (!handoff) return;
      publishBillingHandoff(handoff);
      setGuardNotice(`ส่งใบวางบิล ${savedDoc.docNo} เข้าคิวร่าง DBM ในการเงินแล้ว`);
    });
    const billKind = docPayload.billingLeg === 'freight' ? 'FRT' : 'VR';
    const billDate = docPayload.billDate || docPayload.dueDate;
    if (
      docPayload.attachmentDataUrl !== existingSnapshot?.attachmentDataUrl ||
      docPayload.docNo !== existingSnapshot?.docNo ||
      billDate !== (existingSnapshot?.billDate || existingSnapshot?.dueDate)
    ) {
      syncDriveField({
        projectId: docPayload.projectId,
        docKind: billKind,
        docId,
        docNo: docPayload.docNo,
        docDate: billDate,
        dataUrl: docPayload.attachmentDataUrl,
        fileName: docPayload.attachmentName,
        previousUrl: existingSnapshot?.attachmentDataUrl,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            billingDocs: p.billingDocs.map((b) =>
              b.id === docId
                ? { ...b, attachmentDataUrl: storedUrl, attachmentName: storedName }
                : b
            ),
          }));
        },
      });
    }
  };

  const handleApproveBillingDocById = (
    billingDocId: string,
    poAuditOverrideNote?: string
  ) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถอนุมัติชุดวางบิลได้');
      return;
    }
    const targetDoc = (workspace?.billingDocs || []).find(
      (b) => b.id === billingDocId && b.projectId === activeProject.id
    );
    if (!targetDoc) return;
    if (!targetDoc.rrNo || !targetDoc.rrNo.trim()) {
      setGuardNotice(`ชุดวางบิล ${targetDoc.docNo} ยังไม่มีเลขรับเอกสารบัญชี (RR) ไม่สามารถอนุมัติได้`);
      return;
    }
    const nowDay = getTodayIso();
    handleSaveBillingDoc(
      {
        ...targetDoc,
        status: 'ตรวจครบแล้ว',
        verifiedAt: nowDay,
        verifiedBy: 'ผู้บริหาร / Admin (ตรวจเอกสารจัดซื้อ)',
        poAuditOverrideNote: poAuditOverrideNote?.trim() || targetDoc.poAuditOverrideNote,
        revisionNote: undefined,
        revisionRequestedAt: undefined,
        revisionRequestedBy: undefined,
      },
      'APPROVE'
    );
    setGuardNotice(    `อนุมัติชุดวางบิล ${targetDoc.docNo} และส่งต่อ Finance เรียบร้อยแล้ว`);
  };

  const handleRequestBillingRevisionById = (billingDocId: string, reason: string) => {
    if (role !== 'admin') return;
    const cleanReason = reason.trim();
    if (!cleanReason) {
      setGuardNotice('กรุณาระบุสาเหตุที่แจ้งแก้ไข');
      return;
    }
    const targetDoc = (workspace?.billingDocs || []).find(
      (b) => b.id === billingDocId && b.projectId === activeProject.id
    );
    if (!targetDoc) return;
    if (blockIfLinkedToActiveDbm(`billing:${billingDocId}`, `ชุดวางบิล ${targetDoc.docNo}`)) {
      return;
    }
    const nowDay = getTodayIso();
    handleSaveBillingDoc(
      {
        ...targetDoc,
        status: 'แจ้งแก้ไข',
        verifiedAt: undefined,
        verifiedBy: undefined,
        revisionNote: cleanReason,
        revisionRequestedAt: nowDay,
        revisionRequestedBy: 'ผู้บริหาร / Admin',
      },
      'REQUEST_REVISION'
    );
    setGuardNotice(`ส่งแจ้งแก้ไขชุดวางบิล ${targetDoc.docNo} กลับไปยังบัญชีแล้ว`);
  };

  const handleRecordExpressRr = (
    billingDocId: string,
    rrNo: string,
    rrDate: string,
    rrAttachmentDataUrl?: string,
    rrAttachmentName?: string
  ) => {
    if (!ensureProjectWritable('บันทึกเลขที่รับวางบิลระบบบัญชี (RR)')) return;
    const targetSnap = workspace?.billingDocs.find((b) => b.id === billingDocId);
    if (
      targetSnap &&
      blockIfLinkedToActiveDbm(`billing:${billingDocId}`, `ชุดวางบิล ${targetSnap.docNo}`)
    ) {
      return;
    }
    persist((prev) => {
      const targetDoc = prev.billingDocs.find((b) => b.id === billingDocId);
      const hasExistingRr = Boolean(targetDoc?.rrNo && targetDoc.rrNo.trim());
      if (
        !targetDoc ||
        targetDoc.status === 'จ่ายแล้ว' ||
        (targetDoc.status === 'ตรวจครบแล้ว' && hasExistingRr)
      ) {
        return prev;
      }
      const linkedSet = new Set(targetDoc.deliveryOrderIds);
      return {
        ...prev,
        billingDocs: prev.billingDocs.map((b) =>
          b.id === billingDocId
            ? {
                ...b,
                rrNo,
                rrDate: rrDate || b.rrDate,
                status: 'รอตรวจ (มี RR)',
                revisionNote: undefined,
                revisionRequestedAt: undefined,
                revisionRequestedBy: undefined,
                verifiedAt: undefined,
                verifiedBy: undefined,
                rrAttachmentDataUrl:
                  rrAttachmentDataUrl !== undefined
                    ? rrAttachmentDataUrl
                    : b.rrAttachmentDataUrl,
                rrAttachmentName:
                  rrAttachmentName !== undefined ? rrAttachmentName : b.rrAttachmentName,
                version: b.version + 1,
              }
            : b
        ),
        deliveryOrders: prev.deliveryOrders.map((d) => {
          if (d.projectId !== activeProject.id) return d;
          const isMatched =
            linkedSet.has(d.id) ||
            (targetDoc.billingLeg === 'freight'
              ? d.stoneInfo?.freightBillingDocNo === targetDoc.docNo
              : d.billingDocNo === targetDoc.docNo);
          if (!isMatched) return d;
          if (targetDoc.billingLeg === 'freight' && d.stoneInfo) {
            return {
              ...d,
              stoneInfo: {
                ...d.stoneInfo,
                freightRrNo: rrNo,
              },
              freightPriceLocked: false,
              isLocked: Boolean(d.paidDate || d.stoneInfo.freightPaidDate),
              version: d.version + 1,
            };
          }
          return {
            ...d,
            rrNo,
            materialPriceLocked: false,
            priceSnapshotLocked: false,
            isLocked: Boolean(d.paidDate || d.stoneInfo?.freightPaidDate),
            version: d.version + 1,
          };
        }),
      };
    });
    if (targetSnap && (rrAttachmentDataUrl !== undefined || rrNo !== targetSnap.rrNo)) {
      const nextUrl = rrAttachmentDataUrl !== undefined ? rrAttachmentDataUrl : targetSnap.rrAttachmentDataUrl;
      const nextName = rrAttachmentName !== undefined ? rrAttachmentName : targetSnap.rrAttachmentName;
      if (nextUrl || targetSnap.rrAttachmentDataUrl) {
        syncDriveField({
          projectId: targetSnap.projectId,
          docKind: 'RR',
          docId: billingDocId,
          docNo: rrNo || targetSnap.docNo,
          docDate: rrDate || targetSnap.rrDate,
          dataUrl: nextUrl,
          fileName: nextName,
          previousUrl: targetSnap.rrAttachmentDataUrl,
          extraTag: 'RR',
          onSynced: (storedUrl, storedName) => {
            persist((p) => ({
              ...p,
              billingDocs: p.billingDocs.map((b) =>
                b.id === billingDocId
                  ? { ...b, rrAttachmentDataUrl: storedUrl, rrAttachmentName: storedName }
                  : b
              ),
            }));
          },
        });
      }
    }
  };

  const handleRecordPayment = (
    billingDocId: string,
    rrNo: string,
    paidDate: string,
    paymentAttachmentDataUrl?: string,
    paymentAttachmentName?: string,
    selectedSnapshot?: PaymentPartnerSnapshot
  ) => {
    if (role === 'site') {
      setGuardNotice('สิทธิ์ Site ไม่สามารถบันทึกการจ่ายเงินได้');
      return;
    }
    if (!ensureProjectWritable('บันทึกการจ่ายเงิน')) return;
    const targetSnapPay = workspace?.billingDocs.find((b) => b.id === billingDocId);
    persist((prev) => {
      const targetDoc = prev.billingDocs.find((b) => b.id === billingDocId);
      const hasExistingRr = Boolean(targetDoc?.rrNo && targetDoc.rrNo.trim());
      if (
        !targetDoc ||
        (targetDoc.status !== 'จ่ายแล้ว' &&
          !(targetDoc.status === 'ตรวจครบแล้ว' && hasExistingRr))
      ) {
        return prev;
      }
      const linkedSet = new Set(targetDoc.deliveryOrderIds);
      const matchedPartner = findPartnerByNameOrTaxId(
        prev.partners || [],
        targetDoc.supplier
      );
      const computedSnapshot = createPartnerPaymentSnapshot(matchedPartner, {
        name: targetDoc.supplier,
      });
      return {
        ...prev,
        billingDocs: prev.billingDocs.map((b) =>
          b.id === billingDocId
            ? {
                ...b,
                rrNo,
                paidDate,
                status: 'จ่ายแล้ว',
                partnerSnapshot: selectedSnapshot || b.partnerSnapshot || computedSnapshot,
                paymentAttachmentDataUrl:
                  paymentAttachmentDataUrl !== undefined
                    ? paymentAttachmentDataUrl
                    : b.paymentAttachmentDataUrl,
                paymentAttachmentName:
                  paymentAttachmentName !== undefined
                    ? paymentAttachmentName
                    : b.paymentAttachmentName,
                version: b.version + 1,
              }
            : b
        ),
        deliveryOrders: prev.deliveryOrders.map((d) => {
          if (d.projectId !== activeProject.id) return d;
          const isMatched =
            linkedSet.has(d.id) ||
            (targetDoc.billingLeg === 'freight'
              ? d.stoneInfo?.freightBillingDocNo === targetDoc.docNo
              : d.billingDocNo === targetDoc.docNo);
          if (!isMatched) return d;
          if (targetDoc.billingLeg === 'freight' && d.stoneInfo) {
            return {
              ...d,
              stoneInfo: {
                ...d.stoneInfo,
                freightRrNo: rrNo,
                freightPaidDate: paidDate,
              },
              freightPriceLocked: true,
              isLocked: true,
              version: d.version + 1,
            };
          }
          return {
            ...d,
            rrNo,
            paidDate,
            materialPriceLocked: true,
            priceSnapshotLocked: true,
            isLocked: true,
            version: d.version + 1,
          };
        }),
      };
    }, (savedWorkspace) => {
      const savedDoc = savedWorkspace.billingDocs.find((b) => b.id === billingDocId);
      if (savedDoc && savedDoc.materialTrack === 'fuel') {
        syncFuelReceiptsBillingPayment({
          deliveryOrderIds: savedDoc.deliveryOrderIds,
          paidDate: savedDoc.paidDate,
          status: savedDoc.status,
        });
      }
      if (savedDoc) {
        syncRepairAndPartsBillingPayment(savedDoc);
      }
    });
    if (targetSnapPay && (paymentAttachmentDataUrl !== undefined || rrNo !== targetSnapPay.rrNo || paidDate !== targetSnapPay.paidDate)) {
      const nextUrl = paymentAttachmentDataUrl !== undefined ? paymentAttachmentDataUrl : targetSnapPay.paymentAttachmentDataUrl;
      const nextName = paymentAttachmentName !== undefined ? paymentAttachmentName : targetSnapPay.paymentAttachmentName;
      if (nextUrl || targetSnapPay.paymentAttachmentDataUrl) {
        syncDriveField({
          projectId: targetSnapPay.projectId,
          docKind: 'RR',
          docId: billingDocId,
          docNo: rrNo || targetSnapPay.docNo,
          docDate: paidDate || targetSnapPay.paidDate,
          dataUrl: nextUrl,
          fileName: nextName,
          previousUrl: targetSnapPay.paymentAttachmentDataUrl,
          extraTag: 'PAY',
          onSynced: (storedUrl, storedName) => {
            persist((p) => ({
              ...p,
              billingDocs: p.billingDocs.map((b) =>
                b.id === billingDocId
                  ? { ...b, paymentAttachmentDataUrl: storedUrl, paymentAttachmentName: storedName }
                  : b
              ),
            }));
          },
        });
      }
    }
  };

  // Retroactive Attachment Handlers (safe: never modify prices, quantities, or lock flags)
  const handleUpdateDoAttachment = (
    id: string,
    dataUrl: string | undefined,
    fileName: string | undefined
  ) => {
    if (!ensureProjectWritable('แนบเอกสารใบส่งของ')) return;
    const prevDo = workspace?.deliveryOrders.find(
      (d) => d.id === id && d.projectId === activeProject.id
    );
    persist((prev) => ({
      ...prev,
      deliveryOrders: prev.deliveryOrders.map((d) =>
        d.id === id && d.projectId === activeProject.id
          ? { ...d, attachmentDataUrl: dataUrl, attachmentName: fileName, version: d.version + 1 }
          : d
      ),
    }));
    if (prevDo) {
      syncDriveField({
        projectId: prevDo.projectId,
        docKind: 'DO',
        docId: id,
        docNo: prevDo.receiptNo,
        docDate: prevDo.deliveryDate,
        dataUrl,
        fileName,
        previousUrl: prevDo.attachmentDataUrl,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            deliveryOrders: p.deliveryOrders.map((d) =>
              d.id === id ? { ...d, attachmentDataUrl: storedUrl, attachmentName: storedName } : d
            ),
          }));
        },
      });
    }
  };

  const handleUpdatePoAttachment = (
    id: string,
    dataUrl: string | undefined,
    fileName: string | undefined
  ) => {
    if (!ensureProjectWritable('แนบเอกสารใบสั่งซื้อ')) return;
    const targetPo = workspace?.purchaseOrders.find(
      (p) => p.id === id && p.projectId === activeProject.id
    );
    if (!targetPo) return;
    if (role === 'site') {
      const canSiteAttach =
        targetPo.createdByRole === 'site' &&
        getPoApprovalStatus(targetPo) !== 'APPROVED' &&
        !targetPo.officeReviewedBy;
      if (!canSiteAttach) {
        setGuardNotice(
          'สิทธิ์ Site แนบ/เปลี่ยนรูป PO ได้เฉพาะใบสั่งซื้อหน้างานที่ยังไม่ผ่านการตรวจราคาจาก Office หรือยังไม่รับอนุมัติเท่านั้น'
        );
        return;
      }
      if (!dataUrl) {
        setGuardNotice('PO หน้างานต้องมีภาพถ่ายใบสั่งซื้อแนบไว้ตลอดเวลา');
        return;
      }
    }
    persist((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.map((p) =>
        p.id === id && p.projectId === activeProject.id
          ? { ...p, attachmentDataUrl: dataUrl, attachmentName: fileName }
          : p
      ),
    }));
    syncDriveField({
      projectId: targetPo.projectId,
      docKind: 'PO',
      docId: id,
      docNo: targetPo.orderNo,
      docDate: targetPo.orderDate,
      dataUrl,
      fileName,
      previousUrl: targetPo.attachmentDataUrl,
      onSynced: (storedUrl, storedName) => {
        persist((p) => ({
          ...p,
          purchaseOrders: p.purchaseOrders.map((poItem) =>
            poItem.id === id
              ? { ...poItem, attachmentDataUrl: storedUrl, attachmentName: storedName }
              : poItem
          ),
        }));
      },
    });
  };

  const handleUpdateBillingAttachment = (
    id: string,
    dataUrl: string | undefined,
    fileName: string | undefined
  ) => {
    if (role === 'site' || !ensureProjectWritable('แนบเอกสารใบวางบิล')) return;
    const prevBill = workspace?.billingDocs.find(
      (b) => b.id === id && b.projectId === activeProject.id
    );
    persist((prev) => ({
      ...prev,
      billingDocs: prev.billingDocs.map((b) =>
        b.id === id && b.projectId === activeProject.id
          ? { ...b, attachmentDataUrl: dataUrl, attachmentName: fileName, version: b.version + 1 }
          : b
      ),
    }));
    if (prevBill) {
      syncDriveField({
        projectId: prevBill.projectId,
        docKind: prevBill.billingLeg === 'freight' ? 'FRT' : 'VR',
        docId: id,
        docNo: prevBill.docNo,
        docDate: prevBill.billDate || prevBill.dueDate,
        dataUrl,
        fileName,
        previousUrl: prevBill.attachmentDataUrl,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            billingDocs: p.billingDocs.map((b) =>
              b.id === id ? { ...b, attachmentDataUrl: storedUrl, attachmentName: storedName } : b
            ),
          }));
        },
      });
    }
  };

  const handleUpdatePaymentAttachment = (
    id: string,
    dataUrl: string | undefined,
    fileName: string | undefined
  ) => {
    if (role === 'site' || !ensureProjectWritable('แนบเอกสารจ่ายเงิน RR')) return;
    const prevBill = workspace?.billingDocs.find(
      (b) => b.id === id && b.projectId === activeProject.id
    );
    persist((prev) => ({
      ...prev,
      billingDocs: prev.billingDocs.map((b) =>
        b.id === id && b.projectId === activeProject.id
          ? {
              ...b,
              paymentAttachmentDataUrl: dataUrl,
              paymentAttachmentName: fileName,
              version: b.version + 1,
            }
          : b
      ),
    }));
    if (prevBill) {
      syncDriveField({
        projectId: prevBill.projectId,
        docKind: 'RR',
        docId: id,
        docNo: prevBill.rrNo || prevBill.docNo,
        docDate: prevBill.paidDate || prevBill.rrDate || prevBill.billDate,
        dataUrl,
        fileName,
        previousUrl: prevBill.paymentAttachmentDataUrl,
        extraTag: 'PAY',
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            billingDocs: p.billingDocs.map((b) =>
              b.id === id
                ? { ...b, paymentAttachmentDataUrl: storedUrl, paymentAttachmentName: storedName }
                : b
            ),
          }));
        },
      });
    }
  };

  const handleUpdateDeductAttachment = (
    id: string,
    dataUrl: string | undefined,
    fileName: string | undefined
  ) => {
    if (!ensureProjectWritable('แนบเอกสารหักผู้รับเหมา')) return;
    const targetDed = (workspace.deductionDocs || []).find(
      (d) => d.id === id && d.projectId === activeProject.id
    );
    if (targetDed && (targetDed.settledByIpcNo || isDedDocVerified(targetDed))) {
      setGuardNotice(
        `ใบหักผู้รับเหมา ${targetDed.docNo} ยืนยันยอดแล้ว ไม่สามารถแก้ไขไฟล์แนบได้`
      );
      return;
    }
    persist((prev) => ({
      ...prev,
      deductionDocs: prev.deductionDocs.map((d) =>
        d.id === id && d.projectId === activeProject.id
          ? { ...d, attachmentDataUrl: dataUrl, attachmentName: fileName, version: d.version + 1 }
          : d
      ),
    }));
    if (targetDed) {
      syncDriveField({
        projectId: targetDed.projectId,
        docKind: 'DED',
        docId: id,
        docNo: targetDed.docNo,
        docDate: targetDed.deductDate,
        dataUrl,
        fileName,
        previousUrl: targetDed.attachmentDataUrl,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            deductionDocs: p.deductionDocs.map((d) =>
              d.id === id ? { ...d, attachmentDataUrl: storedUrl, attachmentName: storedName } : d
            ),
          }));
        },
      });
    }
  };

  const handleUpdateIpcAttachment = (
    id: string,
    dataUrl: string | undefined,
    fileName: string | undefined
  ) => {
    if (role === 'site' || !ensureProjectWritable('แนบสลิป/เอกสารใบเบิกงวด (IPC)')) return;
    const prevIpc = (workspace.ipcDocs || []).find(
      (ipc) => ipc.id === id && ipc.projectId === activeProject.id
    );
    const nowIso = new Date().toISOString();
    persist((prev) => ({
      ...prev,
      ipcDocs: (prev.ipcDocs || []).map((ipc) =>
        ipc.id === id && ipc.projectId === activeProject.id
          ? {
              ...ipc,
              paymentAttachmentDataUrl: dataUrl,
              paymentAttachmentName: fileName,
              updatedAt: nowIso,
              version: ipc.version + 1,
            }
          : ipc
      ),
    }));
    if (prevIpc) {
      syncDriveField({
        projectId: prevIpc.projectId,
        docKind: 'IPC',
        docId: id,
        docNo: prevIpc.docNo,
        docDate: prevIpc.paidDate || prevIpc.ipcDate,
        dataUrl,
        fileName,
        previousUrl: prevIpc.paymentAttachmentDataUrl,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            ipcDocs: (p.ipcDocs || []).map((ipc) =>
              ipc.id === id
                ? { ...ipc, paymentAttachmentDataUrl: storedUrl, paymentAttachmentName: storedName }
                : ipc
            ),
          }));
        },
      });
    }
  };

  const handleSaveDeductDoc = (
    docPayload: Omit<ContractorDeductionDoc, 'id' | 'createdAt' | 'version'> & {
      id?: string;
    }
  ): ContractorDeductionDoc | undefined => {
    if (!ensureProjectWritable('บันทึกเอกสารตัดหักเงิน')) return undefined;
    const docId = docPayload.id || `deduct-${Date.now()}`;
    const existingSnapshot = (workspace.deductionDocs || []).find((d) => d.id === docId);
    if (existingSnapshot?.settledByIpcNo) {
      setGuardNotice(
        `เอกสาร ${existingSnapshot.docNo} ถูกปิดยอดในใบเบิกงวด ${existingSnapshot.settledByIpcNo} แล้ว ไม่สามารถแก้ไขได้`
      );
      return undefined;
    }
    if (existingSnapshot && isDedDocVerified(existingSnapshot)) {
      setGuardNotice(
        `เอกสาร ${existingSnapshot.docNo} ยืนยันยอดแล้ว ไม่สามารถแก้ไขได้`
      );
      return undefined;
    }

    const nowDay = getTodayIso();
    const isVerifierRole = role !== 'site';
    const nextStatus =
      !isVerifierRole
        ? ('DRAFT_SITE' as const)
        : docPayload.status === 'DRAFT'
        ? ('DRAFT' as const)
        : ('VERIFIED' as const);
    const verifierLabel =
      role === 'admin' ? 'Admin / ผู้บริหาร' : 'ฝ่ายจัดซื้อ-บัญชี (Office)';
    const resolvedCreatedByRole =
      existingSnapshot?.createdByRole || docPayload.createdByRole || role;
    const isNowVerified = isDedDocVerified({ status: nextStatus });

    const nextDocSnapshot: ContractorDeductionDoc = existingSnapshot
      ? {
          ...existingSnapshot,
          ...docPayload,
          id: docId,
          status: nextStatus,
          createdByRole: resolvedCreatedByRole,
          verifiedBy: isNowVerified ? verifierLabel : undefined,
          verifiedAt: isNowVerified ? nowDay : undefined,
          revisionNote: undefined,
          version: existingSnapshot.version + 1,
        }
      : {
          ...docPayload,
          id: docId,
          status: nextStatus,
          createdByRole: resolvedCreatedByRole,
          verifiedBy: isNowVerified ? verifierLabel : undefined,
          verifiedAt: isNowVerified ? nowDay : undefined,
          revisionNote: undefined,
          createdAt: new Date().toISOString(),
          version: 1,
        };

    const selectedSet = new Set(docPayload.deliveryOrderIds);
    persist((prev) => {
      const existing = prev.deductionDocs.find((d) => d.id === docId);
      if (existing?.settledByIpcNo) {
        return prev;
      }
      if (existing && isDedDocVerified(existing)) {
        return prev;
      }
      const wasAlreadyVerified = Boolean(existing && isDedDocVerified(existing));
      const nextDoc: ContractorDeductionDoc = existing
        ? {
            ...existing,
            ...docPayload,
            id: docId,
            status: nextStatus,
            createdByRole: existing.createdByRole || docPayload.createdByRole || role,
            verifiedBy: isNowVerified ? verifierLabel : undefined,
            verifiedAt: isNowVerified ? nowDay : undefined,
            revisionNote: undefined,
            version: existing.version + 1,
          }
        : nextDocSnapshot;

      const nextDeducts = existing
        ? prev.deductionDocs.map((d) => (d.id === docId ? nextDoc : d))
        : [nextDoc, ...prev.deductionDocs];

      const selectedIssueSet = new Set(docPayload.materialIssueIds || []);

      const nextDos = prev.deliveryOrders.map((d) => {
        if (d.projectId !== activeProject.id) return d;
        if (selectedSet.has(d.id)) {
          const alreadySameDoc = d.deductDocNo === nextDoc.docNo;
          const snapTotal = isNowVerified
            ? wasAlreadyVerified && alreadySameDoc && d.deductSnapshotTotal !== undefined
              ? d.deductSnapshotTotal
              : getDoDeductTotal(d)
            : undefined;
          const snapBuyPreVat = isNowVerified
            ? wasAlreadyVerified && alreadySameDoc && d.deductBuyPreVatSnapshot !== undefined
              ? d.deductBuyPreVatSnapshot
              : getDoTotalExclVat(d)
            : undefined;
          const snapFrtPreVat = isNowVerified
            ? wasAlreadyVerified && alreadySameDoc && d.deductFreightPreVatSnapshot !== undefined
              ? d.deductFreightPreVatSnapshot
              : getDoFreightTotal(d)
            : undefined;
          const effFreightRate =
            d.stoneInfo &&
            (d.stoneInfo.transportMode === 'SELF_HAUL' ||
              d.stoneInfo.freightWeightBasis === 'INCLUDED_IN_MATERIAL')
              ? 0
              : d.stoneInfo?.freightRate ?? 0;

          return {
            ...d,
            deductDocNo: nextDoc.docNo,
            deductPeriod: nextDoc.deductPeriod,
            deductDate: nextDoc.deductDate,
            deductSnapshotTotal: snapTotal,
            deductBuyPreVatSnapshot: snapBuyPreVat,
            deductFreightPreVatSnapshot: snapFrtPreVat,
            stoneInfo: d.stoneInfo
              ? {
                  ...d.stoneInfo,
                  deductStoneUnitPrice: isNowVerified
                    ? wasAlreadyVerified &&
                      alreadySameDoc &&
                      d.stoneInfo.deductStoneUnitPrice !== undefined
                      ? d.stoneInfo.deductStoneUnitPrice
                      : d.stoneInfo.stoneUnitPrice
                    : undefined,
                  deductFreightRate: isNowVerified
                    ? wasAlreadyVerified &&
                      alreadySameDoc &&
                      d.stoneInfo.deductFreightRate !== undefined
                      ? d.stoneInfo.deductFreightRate
                      : effFreightRate
                    : undefined,
                }
              : d.stoneInfo,
            version: d.version + 1,
          };
        }
        if (d.deductDocNo === nextDoc.docNo) {
          return {
            ...d,
            deductDocNo: '',
            deductPeriod: '',
            deductDate: '',
            deductSnapshotTotal: undefined,
            deductBuyPreVatSnapshot: undefined,
            deductFreightPreVatSnapshot: undefined,
            stoneInfo: d.stoneInfo
              ? {
                  ...d.stoneInfo,
                  deductStoneUnitPrice: undefined,
                  deductFreightRate: undefined,
                }
              : d.stoneInfo,
            version: d.version + 1,
          };
        }
        return d;
      });

      const nextIssues = prev.materialIssues.map((iss) => {
        if (iss.projectId !== activeProject.id) return iss;
        if (selectedIssueSet.has(iss.id)) {
          const alreadySameDoc = iss.deductDocNo === nextDoc.docNo;
          return {
            ...iss,
            deductDocNo: nextDoc.docNo,
            deductSnapshotCostExclVat: isNowVerified
              ? wasAlreadyVerified &&
                alreadySameDoc &&
                iss.deductSnapshotCostExclVat !== undefined
                ? iss.deductSnapshotCostExclVat
                : iss.unitCostExclVat
              : undefined,
          };
        }
        if (iss.deductDocNo === nextDoc.docNo) {
          return {
            ...iss,
            deductDocNo: '',
            deductSnapshotCostExclVat: undefined,
          };
        }
        return iss;
      });

      return {
        ...prev,
        deductionDocs: nextDeducts,
        deliveryOrders: nextDos,
        materialIssues: nextIssues,
      };
    });
    if (
      docPayload.attachmentDataUrl !== existingSnapshot?.attachmentDataUrl ||
      docPayload.docNo !== existingSnapshot?.docNo ||
      docPayload.deductDate !== existingSnapshot?.deductDate
    ) {
      syncDriveField({
        projectId: docPayload.projectId,
        docKind: 'DED',
        docId,
        docNo: docPayload.docNo,
        docDate: docPayload.deductDate,
        dataUrl: docPayload.attachmentDataUrl,
        fileName: docPayload.attachmentName,
        previousUrl: existingSnapshot?.attachmentDataUrl,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            deductionDocs: p.deductionDocs.map((d) =>
              d.id === docId ? { ...d, attachmentDataUrl: storedUrl, attachmentName: storedName } : d
            ),
          }));
        },
      });
    }
    return nextDocSnapshot;
  };

  const handleVerifyDeductDoc = (id: string) => {
    if (role === 'site') {
      setGuardNotice('เฉพาะ Office หรือ Admin เท่านั้นที่สามารถตรวจยืนยันยอดใบหัก (DED) ได้');
      return;
    }
    if (!ensureProjectWritable('ตรวจยืนยันยอดใบหักผู้รับเหมา')) return;
    const target = (workspace.deductionDocs || []).find(
      (d) => d.id === id && d.projectId === activeProject.id
    );
    if (!target) return;
    if (target.settledByIpcNo) {
      setGuardNotice(
        `เอกสาร ${target.docNo} ถูกปิดยอดในใบเบิกงวด ${target.settledByIpcNo} แล้ว`
      );
      return;
    }
    const nowDay = getTodayIso();
    const verifierLabel =
      role === 'admin' ? 'Admin / ผู้บริหาร' : 'ฝ่ายจัดซื้อ-บัญชี (Office)';

    persist((prev) => {
      const currentDoc = prev.deductionDocs.find(
        (d) => d.id === id && d.projectId === activeProject.id
      );
      if (!currentDoc || currentDoc.settledByIpcNo) return prev;

      const linkedDoSet = new Set(currentDoc.deliveryOrderIds || []);
      const linkedIssueSet = new Set(currentDoc.materialIssueIds || []);

      const nextDos = prev.deliveryOrders.map((d) => {
        if (d.projectId !== activeProject.id) return d;
        if (!linkedDoSet.has(d.id) && d.deductDocNo !== currentDoc.docNo) return d;
        const effFreightRate =
          d.stoneInfo &&
          (d.stoneInfo.transportMode === 'SELF_HAUL' ||
            d.stoneInfo.freightWeightBasis === 'INCLUDED_IN_MATERIAL')
            ? 0
            : d.stoneInfo?.freightRate ?? 0;
        return {
          ...d,
          deductDocNo: currentDoc.docNo,
          deductPeriod: currentDoc.deductPeriod,
          deductDate: currentDoc.deductDate,
          deductSnapshotTotal: getDoDeductTotal(d),
          deductBuyPreVatSnapshot: getDoTotalExclVat(d),
          deductFreightPreVatSnapshot: getDoFreightTotal(d),
          stoneInfo: d.stoneInfo
            ? {
                ...d.stoneInfo,
                deductStoneUnitPrice: d.stoneInfo.stoneUnitPrice,
                deductFreightRate: effFreightRate,
              }
            : d.stoneInfo,
          version: d.version + 1,
        };
      });

      const nextIssues = prev.materialIssues.map((iss) => {
        if (iss.projectId !== activeProject.id) return iss;
        if (!linkedIssueSet.has(iss.id) && iss.deductDocNo !== currentDoc.docNo) return iss;
        return {
          ...iss,
          deductDocNo: currentDoc.docNo,
          deductSnapshotCostExclVat: iss.unitCostExclVat,
        };
      });

      const recalcDoTotal = round2(
        nextDos
          .filter((d) => d.projectId === activeProject.id && (linkedDoSet.has(d.id) || d.deductDocNo === currentDoc.docNo))
          .reduce((sum, d) => sum + (d.deductSnapshotTotal ?? getDoDeductTotal(d)), 0)
      );
      const recalcIssueTotal = round2(
        nextIssues
          .filter((iss) => iss.projectId === activeProject.id && (linkedIssueSet.has(iss.id) || iss.deductDocNo === currentDoc.docNo))
          .reduce((sum, iss) => sum + iss.deductAmountInclVat, 0)
      );
      const nextCalculatedTotal = round2(recalcDoTotal + recalcIssueTotal);
      const shouldSyncAgreed =
        currentDoc.agreedTotal <= 0 ||
        Math.abs(currentDoc.agreedTotal - currentDoc.calculatedTotal) <= 0.01;
      const nextAgreedTotal = shouldSyncAgreed ? nextCalculatedTotal : currentDoc.agreedTotal;
      const nextDiffAmount = round2(nextCalculatedTotal - nextAgreedTotal);

      return {
        ...prev,
        deductionDocs: prev.deductionDocs.map((d) =>
          d.id === id
            ? {
                ...d,
                calculatedTotal: nextCalculatedTotal,
                agreedTotal: nextAgreedTotal,
                diffAmount: nextDiffAmount,
                status: 'VERIFIED',
                verifiedBy: verifierLabel,
                verifiedAt: nowDay,
                revisionNote: undefined,
                version: d.version + 1,
              }
            : d
        ),
        deliveryOrders: nextDos,
        materialIssues: nextIssues,
      };
    });
  };

  const handleRequestDeductRevision = (id: string, reason: string) => {
    if (role === 'site') {
      setGuardNotice('เฉพาะ Office หรือ Admin เท่านั้นที่สามารถส่งแก้ใบหัก (DED) ได้');
      return;
    }
    if (!ensureProjectWritable('ส่งแก้ไขใบหักผู้รับเหมา')) return;
    const cleanReason = reason.trim();
    if (!cleanReason) {
      setGuardNotice('กรุณาระบุเหตุผลในการส่งแก้ใบหักผู้รับเหมา');
      return;
    }
    const target = (workspace.deductionDocs || []).find(
      (d) => d.id === id && d.projectId === activeProject.id
    );
    if (!target) return;
    if (target.settledByIpcNo) {
      setGuardNotice(
        `เอกสาร ${target.docNo} ถูกปิดยอดในใบเบิกงวด ${target.settledByIpcNo} แล้ว ไม่สามารถส่งแก้ไขได้`
      );
      return;
    }
    if (isDedDocVerified(target)) {
      setGuardNotice(
        `เอกสาร ${target.docNo} ยืนยันยอดแล้ว ไม่สามารถแก้ไขหรือส่งแก้ได้`
      );
      return;
    }

    persist((prev) => {
      const currentDoc = prev.deductionDocs.find(
        (d) => d.id === id && d.projectId === activeProject.id
      );
      if (!currentDoc || currentDoc.settledByIpcNo || isDedDocVerified(currentDoc)) return prev;
      const linkedDoSet = new Set(currentDoc.deliveryOrderIds || []);
      const linkedIssueSet = new Set(currentDoc.materialIssueIds || []);

      return {
        ...prev,
        deductionDocs: prev.deductionDocs.map((d) =>
          d.id === id
            ? {
                ...d,
                status: 'REVISION_REQUIRED',
                revisionNote: cleanReason,
                verifiedBy: undefined,
                verifiedAt: undefined,
                version: d.version + 1,
              }
            : d
        ),
        deliveryOrders: prev.deliveryOrders.map((d) =>
          d.projectId === activeProject.id &&
          (linkedDoSet.has(d.id) || d.deductDocNo === currentDoc.docNo)
            ? {
                ...d,
                deductSnapshotTotal: undefined,
                deductBuyPreVatSnapshot: undefined,
                deductFreightPreVatSnapshot: undefined,
                stoneInfo: d.stoneInfo
                  ? {
                      ...d.stoneInfo,
                      deductStoneUnitPrice: undefined,
                      deductFreightRate: undefined,
                    }
                  : d.stoneInfo,
                version: d.version + 1,
              }
            : d
        ),
        materialIssues: prev.materialIssues.map((iss) =>
          iss.projectId === activeProject.id &&
          (linkedIssueSet.has(iss.id) || iss.deductDocNo === currentDoc.docNo)
            ? { ...iss, deductSnapshotCostExclVat: undefined }
            : iss
        ),
      };
    });
  };

  const handleAddConcretePrice = (
    entry: Omit<ConcretePriceEntry, 'id' | 'createdAt'>
  ) => {
    if (role === 'site' || !ensureProjectWritable('เพิ่มราคากลางคอนกรีต')) return;
    persist((prev) => ({
      ...prev,
      concretePrices: [
        ...prev.concretePrices,
        { ...entry, id: `cp-${Date.now()}`, createdAt: new Date().toISOString() },
      ],
    }));
  };

  const handleAddContractorPrice = (
    entry: Omit<ContractorPriceEntry, 'id' | 'createdAt'>
  ) => {
    if (role === 'site' || !ensureProjectWritable('เพิ่มราคาหักผู้รับเหมา')) return;
    persist((prev) => ({
      ...prev,
      contractorPrices: [
        ...prev.contractorPrices,
        { ...entry, id: `ctp-${Date.now()}`, createdAt: new Date().toISOString() },
      ],
    }));
  };

  const handleAddFreightPrice = (
    entry: Omit<FreightPriceEntry, 'id' | 'createdAt'>
  ) => {
    if (role === 'site' || !ensureProjectWritable('เพิ่มราคาค่าบรรทุก')) return;
    persist((prev) => ({
      ...prev,
      freightPrices: [
        ...(prev.freightPrices || []),
        { ...entry, id: `fp-${Date.now()}`, createdAt: new Date().toISOString() },
      ],
    }));
  };

  const handleAddStonePrice = (
    entry: Omit<StonePriceEntry, 'id' | 'createdAt'>
  ) => {
    if (role === 'site' || !ensureProjectWritable('เพิ่มราคาหิน-ทราย')) return;
    persist((prev) => ({
      ...prev,
      stonePrices: [
        ...(prev.stonePrices || []),
        { ...entry, id: `sp-${Date.now()}`, createdAt: new Date().toISOString() },
      ],
    }));
  };

  const handleImportConcretePrices = (
    entries: Omit<ConcretePriceEntry, 'id' | 'createdAt'>[]
  ) => {
    if (role === 'site' || !entries.length || !ensureProjectWritable('นำเข้าราคากลางคอนกรีต')) return;
    const nowIso = new Date().toISOString();
    const stampBase = Date.now();
    persist((prev) => ({
      ...prev,
      concretePrices: [
        ...prev.concretePrices,
        ...entries.map((e, idx) => ({ ...e, id: `cp-${stampBase}-${idx}`, createdAt: nowIso })),
      ],
    }));
  };

  const handleImportContractorPrices = (
    entries: Omit<ContractorPriceEntry, 'id' | 'createdAt'>[]
  ) => {
    if (role === 'site' || !entries.length || !ensureProjectWritable('นำเข้าราคาหักผู้รับเหมา')) return;
    const nowIso = new Date().toISOString();
    const stampBase = Date.now();
    persist((prev) => ({
      ...prev,
      contractorPrices: [
        ...prev.contractorPrices,
        ...entries.map((e, idx) => ({ ...e, id: `ctp-${stampBase}-${idx}`, createdAt: nowIso })),
      ],
    }));
  };

  const handleImportFreightPrices = (
    entries: Omit<FreightPriceEntry, 'id' | 'createdAt'>[]
  ) => {
    if (role === 'site' || !entries.length || !ensureProjectWritable('นำเข้าราคาค่าบรรทุก')) return;
    const nowIso = new Date().toISOString();
    const stampBase = Date.now();
    persist((prev) => ({
      ...prev,
      freightPrices: [
        ...(prev.freightPrices || []),
        ...entries.map((e, idx) => ({ ...e, id: `fp-${stampBase}-${idx}`, createdAt: nowIso })),
      ],
    }));
  };

  const handleImportStonePrices = (
    entries: Omit<StonePriceEntry, 'id' | 'createdAt'>[]
  ) => {
    if (role === 'site' || !entries.length || !ensureProjectWritable('นำเข้าราคาหิน-ทราย')) return;
    const nowIso = new Date().toISOString();
    const stampBase = Date.now();
    persist((prev) => ({
      ...prev,
      stonePrices: [
        ...(prev.stonePrices || []),
        ...entries.map((e, idx) => ({ ...e, id: `sp-${stampBase}-${idx}`, createdAt: nowIso })),
      ],
    }));
  };

  const handleAddManualExpense = (
    entry: Omit<MonthlyExpenseEntry, 'id' | 'createdAt'>
  ) => {
    if (role === 'site' || !ensureProjectWritable('เพิ่มรายการค่าใช้จ่ายประจำเดือน')) return;
    const newExpId = `exp-${Date.now()}`;
    persist((prev) => ({
      ...prev,
      manualExpenses: [
        ...(prev.manualExpenses || []),
        { ...entry, id: newExpId, createdAt: new Date().toISOString() },
      ],
    }));
    if (entry.attachmentDataUrl) {
      syncDriveField({
        projectId: entry.projectId,
        docKind: 'EXP',
        docId: newExpId,
        docNo: entry.refDocNo || entry.description,
        docDate: entry.expenseDate,
        dataUrl: entry.attachmentDataUrl,
        fileName: entry.attachmentName,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            manualExpenses: (p.manualExpenses || []).map((item) =>
              item.id === newExpId
                ? { ...item, attachmentDataUrl: storedUrl, attachmentName: storedName }
                : item
            ),
          }));
        },
      });
    }
  };

  const handleUpdateManualExpense = (
    id: string,
    entry: Omit<MonthlyExpenseEntry, 'id' | 'createdAt'>
  ) => {
    if (role === 'site' || !ensureProjectWritable('แก้ไขรายการค่าใช้จ่ายประจำเดือน')) return;
    const oldExp = (workspace?.manualExpenses || []).find((e) => e.id === id);
    persist((prev) => ({
      ...prev,
      manualExpenses: (prev.manualExpenses || []).map((item) =>
        item.id === id ? { ...item, ...entry } : item
      ),
    }));
    if (
      oldExp &&
      (entry.attachmentDataUrl !== oldExp.attachmentDataUrl ||
        (entry.refDocNo || entry.description) !== (oldExp.refDocNo || oldExp.description) ||
        entry.expenseDate !== oldExp.expenseDate)
    ) {
      syncDriveField({
        projectId: entry.projectId,
        docKind: 'EXP',
        docId: id,
        docNo: entry.refDocNo || entry.description,
        docDate: entry.expenseDate,
        dataUrl: entry.attachmentDataUrl,
        fileName: entry.attachmentName,
        previousUrl: oldExp.attachmentDataUrl,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            manualExpenses: (p.manualExpenses || []).map((item) =>
              item.id === id
                ? { ...item, attachmentDataUrl: storedUrl, attachmentName: storedName }
                : item
            ),
          }));
        },
      });
    }
  };

  const handleDeleteManualExpense = (id: string) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถลบรายการค่าใช้จ่ายได้');
      return;
    }
    if (!ensureProjectWritable('ลบรายการค่าใช้จ่ายประจำเดือน')) return;
    persist((prev) => ({
      ...prev,
      manualExpenses: (prev.manualExpenses || []).filter((item) => item.id !== id),
    }));
  };

  const handleDeferBillingDoc = (
    billingDocId: string,
    newPayDate: string,
    reason: string
  ) => {
    if (role === 'site' || !ensureProjectWritable('เลื่อนกำหนดจ่ายใบวางบิล')) return;
    persist((prev) => ({
      ...prev,
      billingDocs: prev.billingDocs.map((b) => {
        if (b.id !== billingDocId || b.projectId !== activeProject.id) return b;
        if (b.status === 'จ่ายแล้ว') return b;
        return {
          ...b,
          scheduledPayDate: newPayDate,
          deferReason: reason.trim(),
          deferCount: (b.deferCount || 0) + 1,
          version: b.version + 1,
        };
      }),
    }));
  };

  const handleResetBillingDefer = (billingDocId: string) => {
    if (role === 'site' || !ensureProjectWritable('ยกเลิกการเลื่อนจ่ายใบวางบิล')) return;
    persist((prev) => ({
      ...prev,
      billingDocs: prev.billingDocs.map((b) => {
        if (b.id !== billingDocId || b.projectId !== activeProject.id) return b;
        if (b.status === 'จ่ายแล้ว') return b;
        return {
          ...b,
          scheduledPayDate: undefined,
          deferReason: undefined,
          version: b.version + 1,
        };
      }),
    }));
  };

  const handleDeferManualExpense = (
    id: string,
    newPayDate: string,
    reason: string
  ) => {
    if (role === 'site' || !ensureProjectWritable('เลื่อนกำหนดจ่ายค่าใช้จ่ายเพิ่มเติม')) return;
    persist((prev) => ({
      ...prev,
      manualExpenses: (prev.manualExpenses || []).map((item) => {
        if (item.id !== id || item.projectId !== activeProject.id) return item;
        if (item.paymentStatus === 'จ่ายแล้ว') return item;
        return {
          ...item,
          dueDate: item.dueDate || item.expenseDate,
          scheduledPayDate: newPayDate,
          deferReason: reason.trim(),
          deferCount: (item.deferCount || 0) + 1,
        };
      }),
    }));
  };

  const handleResetManualDefer = (id: string) => {
    if (role === 'site' || !ensureProjectWritable('ยกเลิกการเลื่อนจ่ายค่าใช้จ่ายเพิ่มเติม')) return;
    persist((prev) => ({
      ...prev,
      manualExpenses: (prev.manualExpenses || []).map((item) => {
        if (item.id !== id || item.projectId !== activeProject.id) return item;
        if (item.paymentStatus === 'จ่ายแล้ว') return item;
        return {
          ...item,
          scheduledPayDate: undefined,
          deferReason: undefined,
        };
      }),
    }));
  };

  const handleMarkManualExpensePaid = (id: string, paidDate: string) => {
    if (role === 'site' || !ensureProjectWritable('บันทึกจ่ายค่าใช้จ่ายเพิ่มเติม')) return;
    persist((prev) => ({
      ...prev,
      manualExpenses: (prev.manualExpenses || []).map((item) =>
        item.id === id && item.projectId === activeProject.id
          ? { ...item, paymentStatus: 'จ่ายแล้ว', paidDate }
          : item
      ),
    }));
  };

  const handleSaveSubcontract = (
    payload: Omit<SubcontractEntry, 'id' | 'createdAt' | 'version'>
  ) => {
    if (!ensureProjectWritable('สร้างสัญญาผู้รับเหมาช่วง')) return;
    const nowIso = new Date().toISOString();
    const nowDay = getTodayIso();

    const safeStatus: SubcontractEntry['status'] =
      role === 'site'
        ? payload.status === 'DRAFT'
          ? 'DRAFT'
          : 'PENDING_APPROVAL'
        : role === 'office'
        ? payload.status === 'DRAFT'
          ? 'DRAFT'
          : 'PENDING_APPROVAL'
        : payload.status === 'ACTIVE'
        ? 'ACTIVE'
        : payload.status === 'DRAFT'
        ? 'DRAFT'
        : 'PENDING_APPROVAL';

    const sanitizedPayload: Omit<SubcontractEntry, 'id' | 'createdAt' | 'version'> = {
      ...payload,
      status: safeStatus,
      authorizedPayees: role === 'site' ? undefined : payload.authorizedPayees,
      createdByRole: role,
      isUrgent: role === 'site' || payload.isUrgent ? true : undefined,
      submittedAt: safeStatus === 'PENDING_APPROVAL' ? nowDay : undefined,
      officeReviewedBy:
        role === 'office' && safeStatus === 'PENDING_APPROVAL'
          ? 'ฝ่ายออฟฟิศ (Office)'
          : role === 'admin' && safeStatus === 'ACTIVE'
          ? 'ผู้บริหาร / Admin'
          : undefined,
      officeReviewedAt:
        (role === 'office' && safeStatus === 'PENDING_APPROVAL') ||
        (role === 'admin' && safeStatus === 'ACTIVE')
          ? nowDay
          : undefined,
      approvedBy: role === 'admin' && safeStatus === 'ACTIVE' ? 'ผู้บริหาร / Admin' : undefined,
      approvedAt: role === 'admin' && safeStatus === 'ACTIVE' ? nowDay : undefined,
    };

    const newSubId = `sub-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    persist((prev) => {
      let nextPartners = prev.partners || [];
      if (role !== 'site') {
        (sanitizedPayload.authorizedPayees || []).forEach((ap) => {
          if (ap.payeeName?.trim()) {
            nextPartners = upsertCoPayeePartnerInList(nextPartners, {
              name: ap.payeeName,
              taxId: ap.payeeTaxId,
              address: ap.payeeAddress,
              originProjectId: activeProject.id,
              isAdmin: role === 'admin',
            });
          }
        });
      }
      return {
        ...prev,
        partners: nextPartners,
        subcontracts: [
          ...(prev.subcontracts || []),
          {
            ...sanitizedPayload,
            id: newSubId,
            createdAt: nowIso,
            version: 1,
          },
        ],
      };
    });
    if (sanitizedPayload.attachmentDataUrl) {
      syncDriveField({
        projectId: sanitizedPayload.projectId,
        docKind: 'SUB',
        docId: newSubId,
        docNo: sanitizedPayload.contractNo,
        docDate: sanitizedPayload.contractDate,
        dataUrl: sanitizedPayload.attachmentDataUrl,
        fileName: sanitizedPayload.attachmentName,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            subcontracts: (p.subcontracts || []).map((s) =>
              s.id === newSubId
                ? { ...s, attachmentDataUrl: storedUrl, attachmentName: storedName }
                : s
            ),
          }));
        },
      });
    }
  };

  const handleUpdateSubcontract = (
    id: string,
    payload: Omit<SubcontractEntry, 'id' | 'createdAt' | 'version'>
  ) => {
    if (!ensureProjectWritable('แก้ไขสัญญาผู้รับเหมาช่วง')) return;
    const target = (workspace.subcontracts || []).find(
      (s) => s.id === id && s.projectId === activeProject.id
    );
    if (!target) return;
    if (!canEditSubcontractByRole(target, role, isProjectClosed)) {
      setGuardNotice(
        role === 'site'
          ? 'สัญญานี้ถูกส่งตรวจหรืออนุมัติแล้ว สิทธิ์ Site ไม่สามารถแก้ไขได้ (แก้ไขได้เฉพาะร่างหรือสัญญาที่ถูกส่งกลับ)'
          : 'ไม่สามารถแก้ไขสัญญานี้ได้ในสถานะปัจจุบัน'
      );
      return;
    }

    const currentInsp = (workspace.siteInspections || []).filter(
      (i) => i.projectId === activeProject.id && i.subcontractId === id
    );
    const currentIpcs = (workspace.ipcDocs || []).filter(
      (ipc) => ipc.projectId === activeProject.id && ipc.subcontractId === id
    );
    const currentRets = (workspace.retentionEntries || []).filter(
      (r) => r.projectId === activeProject.id && r.subcontractId === id
    );
    const hasCurrentRefs =
      currentInsp.length > 0 || currentIpcs.length > 0 || currentRets.length > 0;

    if (hasCurrentRefs && (payload.status === 'DRAFT' || payload.status === 'PENDING_APPROVAL')) {
      setGuardNotice(
        'ไม่สามารถย้อนสถานะสัญญาได้ เนื่องจากมีเอกสารตรวจรับงานหรือใบเบิกงวดผูกอยู่แล้ว'
      );
      return;
    }

    if (payload.status === 'CLOSED') {
      if (role === 'site') {
        setGuardNotice('สิทธิ์ Site ไม่สามารถปิดสัญญาผู้รับเหมาได้');
        return;
      }
      const pendingInsp = currentInsp.filter(
        (i) =>
          i.status === 'DRAFT' ||
          i.status === 'PENDING_APPROVAL' ||
          i.status === 'REVISION_REQUIRED' ||
          i.status === 'APPROVED'
      ).length;
      const unpaidIpc = currentIpcs.filter((ipc) => ipc.status !== 'PAID').length;
      const remRetention = round2(
        currentRets.reduce(
          (sum, r) => sum + Math.max(0, round2(r.retainedAmount - r.releasedAmount)),
          0
        )
      );
      if (pendingInsp > 0 || unpaidIpc > 0 || remRetention > 0.01) {
        setGuardNotice(
          `ยังไม่สามารถปิดสัญญาได้: มีงานค้าง (${pendingInsp} ใบตรวจรับรอเบิก, ${unpaidIpc} IPC รอจ่าย, เงินประกันค้างคืน ${remRetention.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บ.)`
        );
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const nowDay = getTodayIso();

    let nextStatus: SubcontractEntry['status'] = payload.status;
    if (role === 'site') {
      nextStatus = payload.status === 'DRAFT' ? 'DRAFT' : 'PENDING_APPROVAL';
    } else if (role === 'office') {
      if (target.status === 'ACTIVE' || target.status === 'CLOSED') {
        nextStatus = payload.status === 'CLOSED' ? 'CLOSED' : 'ACTIVE';
      } else {
        nextStatus = payload.status === 'DRAFT' ? 'DRAFT' : 'PENDING_APPROVAL';
      }
    }

    persist((prev) => {
      const hasInspRefs = (prev.siteInspections || []).some(
        (i) => i.projectId === activeProject.id && i.subcontractId === id
      );
      const hasIpcRefs = (prev.ipcDocs || []).some(
        (ipc) => ipc.projectId === activeProject.id && ipc.subcontractId === id
      );
      const hasRetRefs = (prev.retentionEntries || []).some(
        (r) => r.projectId === activeProject.id && r.subcontractId === id
      );
      const hasAnyRefs = hasInspRefs || hasIpcRefs || hasRetRefs;

      let nextPartners = prev.partners || [];
      if (role !== 'site') {
        (payload.authorizedPayees || []).forEach((ap) => {
          if (ap.payeeName?.trim()) {
            nextPartners = upsertCoPayeePartnerInList(nextPartners, {
              name: ap.payeeName,
              taxId: ap.payeeTaxId,
              address: ap.payeeAddress,
              originProjectId: activeProject.id,
              isAdmin: role === 'admin',
            });
          }
        });
      }

      return {
        ...prev,
        partners: nextPartners,
        subcontracts: (prev.subcontracts || []).map((s) => {
          if (s.id !== id || s.projectId !== activeProject.id) return s;
          const isResubmitting = nextStatus === 'PENDING_APPROVAL';
          const isApprovingToActive = role === 'admin' && nextStatus === 'ACTIVE';
          const lifecyclePatch: Partial<SubcontractEntry> = {
            status: nextStatus,
            createdByRole: s.createdByRole || role,
            isUrgent: s.isUrgent || s.createdByRole === 'site' || role === 'site' ? true : undefined,
            submittedAt: isResubmitting ? s.submittedAt || nowDay : s.submittedAt,
            officeReviewedBy:
              role === 'office' && isResubmitting
                ? 'ฝ่ายออฟฟิศ (Office)'
                : isApprovingToActive
                ? s.officeReviewedBy || 'ผู้บริหาร / Admin'
                : role === 'site'
                ? undefined
                : s.officeReviewedBy,
            officeReviewedAt:
              role === 'office' && isResubmitting
                ? nowDay
                : isApprovingToActive
                ? s.officeReviewedAt || nowDay
                : role === 'site'
                ? undefined
                : s.officeReviewedAt,
            approvedBy: isApprovingToActive ? s.approvedBy || 'ผู้บริหาร / Admin' : s.approvedBy,
            approvedAt: isApprovingToActive ? s.approvedAt || nowDay : s.approvedAt,
            revisionNote: isResubmitting || isApprovingToActive ? undefined : s.revisionNote,
            revisionRequestedBy:
              isResubmitting || isApprovingToActive ? undefined : s.revisionRequestedBy,
            revisionRequestedAt:
              isResubmitting || isApprovingToActive ? undefined : s.revisionRequestedAt,
            revisionTargetRole:
              isResubmitting || isApprovingToActive ? undefined : s.revisionTargetRole,
          };

          if (!hasAnyRefs) {
            return {
              ...s,
              ...payload,
              authorizedPayees: role === 'site' ? s.authorizedPayees : payload.authorizedPayees,
              ...lifecyclePatch,
              updatedAt: nowIso,
              version: s.version + 1,
            };
          }
          return {
            ...s,
            ...payload,
            authorizedPayees: role === 'site' ? s.authorizedPayees : payload.authorizedPayees,
            ...lifecyclePatch,
            contractNo: s.contractNo,
            contractor: s.contractor,
            category: s.category,
            vatMode: s.vatMode,
            retentionRatePct: hasIpcRefs ? s.retentionRatePct : payload.retentionRatePct,
            updatedAt: nowIso,
            version: s.version + 1,
          };
        }),
      };
    });
    if (
      payload.attachmentDataUrl !== target.attachmentDataUrl ||
      payload.contractNo !== target.contractNo ||
      payload.contractDate !== target.contractDate
    ) {
      syncDriveField({
        projectId: target.projectId,
        docKind: 'SUB',
        docId: id,
        docNo: payload.contractNo || target.contractNo,
        docDate: payload.contractDate,
        dataUrl: payload.attachmentDataUrl,
        fileName: payload.attachmentName,
        previousUrl: target.attachmentDataUrl,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            subcontracts: (p.subcontracts || []).map((s) =>
              s.id === id
                ? { ...s, attachmentDataUrl: storedUrl, attachmentName: storedName }
                : s
            ),
          }));
        },
      });
    }
  };

  const handleOfficeVerifySubcontract = (id: string) => {
    if (role === 'site') {
      setGuardNotice('เฉพาะ Office หรือ Admin เท่านั้นที่สามารถตรวจยืนยันสัญญาผู้รับเหมาช่วงได้');
      return;
    }
    if (!ensureProjectWritable('ตรวจยืนยันสัญญาผู้รับเหมาช่วง')) return;
    const nowIso = new Date().toISOString();
    const nowDay = getTodayIso();
    const reviewer = role === 'admin' ? 'ผู้บริหาร / Admin' : 'ฝ่ายออฟฟิศ (Office)';
    persist((prev) => ({
      ...prev,
      subcontracts: (prev.subcontracts || []).map((s) =>
        s.id === id && s.projectId === activeProject.id && s.status === 'PENDING_APPROVAL'
          ? {
              ...s,
              officeReviewedBy: reviewer,
              officeReviewedAt: nowDay,
              updatedAt: nowIso,
              version: s.version + 1,
            }
          : s
      ),
    }));
  };

  const handleApproveSubcontract = (id: string) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถอนุมัติสัญญาเพื่อปลดล็อกพิมพ์สัญญาและเปิดงานได้');
      return;
    }
    if (!ensureProjectWritable('อนุมัติสัญญาผู้รับเหมาช่วง')) return;
    const nowIso = new Date().toISOString();
    const nowDay = getTodayIso();
    persist((prev) => ({
      ...prev,
      subcontracts: (prev.subcontracts || []).map((s) =>
        s.id === id &&
        s.projectId === activeProject.id &&
        (s.status === 'PENDING_APPROVAL' || s.status === 'DRAFT' || s.status === 'REVISION_REQUIRED')
          ? {
              ...s,
              status: 'ACTIVE',
              officeReviewedBy: s.officeReviewedBy || 'ผู้บริหาร / Admin',
              officeReviewedAt: s.officeReviewedAt || nowDay,
              approvedBy: 'ผู้บริหาร / Admin',
              approvedAt: nowDay,
              revisionNote: undefined,
              revisionRequestedBy: undefined,
              revisionRequestedAt: undefined,
              revisionTargetRole: undefined,
              updatedAt: nowIso,
              version: s.version + 1,
            }
          : s
      ),
    }));
  };

  const handleRequestSubcontractRevision = (
    id: string,
    reason: string,
    targetRole?: 'office' | 'site'
  ) => {
    if (role === 'site') {
      setGuardNotice('เฉพาะ Office หรือ Admin เท่านั้นที่สามารถส่งสัญญากลับแก้ไขได้');
      return;
    }
    if (!ensureProjectWritable('ส่งกลับแก้ไขสัญญาผู้รับเหมาช่วง')) return;
    const target = (workspace.subcontracts || []).find(
      (s) => s.id === id && s.projectId === activeProject.id
    );
    if (!target) return;
    const cleanReason = reason.trim();
    if (!cleanReason) {
      setGuardNotice('กรุณาระบุเหตุผลหรือสิ่งที่ต้องแก้ไขก่อนส่งกลับ');
      return;
    }
    const resolvedTarget: 'office' | 'site' =
      role === 'office'
        ? 'site'
        : targetRole || getSubcontractRevisionTargetRole(target);
    const nowIso = new Date().toISOString();
    const nowDay = getTodayIso();
    const requester = role === 'admin' ? 'ผู้บริหาร / Admin' : 'ฝ่ายออฟฟิศ (Office)';
    persist((prev) => ({
      ...prev,
      subcontracts: (prev.subcontracts || []).map((s) =>
        s.id === id &&
        s.projectId === activeProject.id &&
        s.status !== 'CLOSED' &&
        s.status !== 'ACTIVE'
          ? {
              ...s,
              status: 'REVISION_REQUIRED',
              revisionNote: cleanReason,
              revisionRequestedBy: requester,
              revisionRequestedAt: nowDay,
              revisionTargetRole: resolvedTarget,
              officeReviewedBy: resolvedTarget === 'site' ? undefined : s.officeReviewedBy,
              officeReviewedAt: resolvedTarget === 'site' ? undefined : s.officeReviewedAt,
              updatedAt: nowIso,
              version: s.version + 1,
            }
          : s
      ),
    }));
  };

  const handleAddContractAuthorizedPayee = (
    subcontractId: string,
    payload: Omit<SubcontractAuthorizedPayee, 'id'> & {
      taxDocAttachmentDataUrl?: string;
      taxDocAttachmentName?: string;
      bankAccount?: {
        bankName: string;
        bankBranch?: string;
        accountNo: string;
        accountName: string;
        authorizationNote?: string;
      };
      bankBookAttachmentDataUrl?: string;
      bankBookAttachmentName?: string;
    }
  ): SubcontractAuthorizedPayee | undefined => {
    if (role === 'site' || !ensureProjectWritable('เพิ่มผู้รับเงินร่วมในสัญญา')) {
      return undefined;
    }
    const cleanName = payload.payeeName.trim();
    const cleanTax = normalizeTaxIdDigits(payload.payeeTaxId);
    if (!cleanName || cleanTax.length !== 13) return undefined;

    const targetContract = (workspace.subcontracts || []).find(
      (s) => s.id === subcontractId && s.projectId === activeProject.id
    );
    if (!targetContract) return undefined;

    const isAdmin = role === 'admin';
    const existingList = targetContract.authorizedPayees || [];
    const dupInList = existingList.find(
      (ap) => normalizePartnerKey(ap.payeeName) === normalizePartnerKey(cleanName)
    );
    if (dupInList) {
      const reactivated: SubcontractAuthorizedPayee = {
        ...dupInList,
        payeeTaxId: cleanTax || dupInList.payeeTaxId,
        payeeAddress: payload.payeeAddress?.trim() || dupInList.payeeAddress,
        relationshipNote: payload.relationshipNote?.trim() || dupInList.relationshipNote,
        isActive: true,
      };
      const nowIso = new Date().toISOString();
      persist((prev) => ({
        ...prev,
        partners: upsertCoPayeePartnerInList(prev.partners || [], {
          name: cleanName,
          taxId: cleanTax,
          address: reactivated.payeeAddress,
          originProjectId: activeProject.id,
          isAdmin,
          taxDocAttachmentDataUrl: payload.taxDocAttachmentDataUrl,
          taxDocAttachmentName: payload.taxDocAttachmentName,
          bankAccount: payload.bankAccount,
          bankBookAttachmentDataUrl: payload.bankBookAttachmentDataUrl,
          bankBookAttachmentName: payload.bankBookAttachmentName,
        }),
        subcontracts: (prev.subcontracts || []).map((s) =>
          s.id === subcontractId && s.projectId === activeProject.id
            ? {
                ...s,
                authorizedPayees: (s.authorizedPayees || []).map((ap) =>
                  ap.id === dupInList.id ? reactivated : ap
                ),
                updatedAt: nowIso,
                version: s.version + 1,
              }
            : s
        ),
      }));
      return reactivated;
    }

    const created: SubcontractAuthorizedPayee = {
      id: `auth-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      payeeName: cleanName,
      payeeTaxId: cleanTax,
      payeeAddress: payload.payeeAddress?.trim() || undefined,
      relationshipNote:
        payload.relationshipNote?.trim() || 'ผู้รับมอบอำนาจรับเงินใต้ผู้รับจ้างหลัก',
      isPrimary: false,
      isActive: true,
    };

    const nowIso = new Date().toISOString();
    persist((prev) => ({
      ...prev,
      partners: upsertCoPayeePartnerInList(prev.partners || [], {
        name: cleanName,
        taxId: cleanTax,
        address: created.payeeAddress,
        originProjectId: activeProject.id,
        isAdmin,
        taxDocAttachmentDataUrl: payload.taxDocAttachmentDataUrl,
        taxDocAttachmentName: payload.taxDocAttachmentName,
        bankAccount: payload.bankAccount,
        bankBookAttachmentDataUrl: payload.bankBookAttachmentDataUrl,
        bankBookAttachmentName: payload.bankBookAttachmentName,
      }),
      subcontracts: (prev.subcontracts || []).map((s) =>
        s.id === subcontractId && s.projectId === activeProject.id
          ? {
              ...s,
              authorizedPayees: [...(s.authorizedPayees || []), created],
              updatedAt: nowIso,
              version: s.version + 1,
            }
          : s
      ),
    }));
    return created;
  };

  const handleDeleteSubcontract = (id: string) => {
    if (!ensureProjectWritable('ลบสัญญาผู้รับเหมาช่วง')) return;
    const target = (workspace.subcontracts || []).find(
      (s) => s.id === id && s.projectId === activeProject.id
    );
    if (!target) return;
    const isSiteOwnDraft =
      role === 'site' && target.createdByRole === 'site' && target.status === 'DRAFT';
    if (role !== 'admin' && !isSiteOwnDraft) {
      setGuardNotice('เฉพาะ Admin หรือผู้เปิดร่างสัญญาหน้างาน (สถานะแบบร่าง) เท่านั้นที่สามารถลบได้');
      return;
    }
    const hasInspRefs = (workspace.siteInspections || []).some(
      (i) => i.projectId === activeProject.id && i.subcontractId === id
    );
    const hasIpcRefs = (workspace.ipcDocs || []).some(
      (ipc) => ipc.projectId === activeProject.id && ipc.subcontractId === id
    );
    const hasRetRefs = (workspace.retentionEntries || []).some(
      (r) => r.projectId === activeProject.id && r.subcontractId === id
    );
    if (hasInspRefs || hasIpcRefs || hasRetRefs) {
      setGuardNotice(
        'ไม่สามารถลบสัญญานี้ได้ เนื่องจากมีใบตรวจรับงาน (INSP), ใบเบิกงวด (IPC) หรือบัญชีเงินประกัน (RET) อ้างอิงอยู่แล้ว'
      );
      return;
    }

    persist((prev) => {
      const stillHasRefs =
        (prev.siteInspections || []).some(
          (i) => i.projectId === activeProject.id && i.subcontractId === id
        ) ||
        (prev.ipcDocs || []).some(
          (ipc) => ipc.projectId === activeProject.id && ipc.subcontractId === id
        ) ||
        (prev.retentionEntries || []).some(
          (r) => r.projectId === activeProject.id && r.subcontractId === id
        );
      if (stillHasRefs) return prev;
      return {
        ...prev,
        subcontracts: (prev.subcontracts || []).filter(
          (s) => !(s.id === id && s.projectId === activeProject.id)
        ),
      };
    });
  };

  const handleSaveInspection = (
    payload: Omit<SiteInspectionEntry, 'id' | 'createdAt' | 'version'>
  ) => {
    if (!ensureProjectWritable('บันทึกใบตรวจรับงานหน้างาน')) return;
    const nowIso = new Date().toISOString();
    const newInspId = `insp-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    persist((prev) => ({
      ...prev,
      siteInspections: [
        ...(prev.siteInspections || []),
        {
          ...payload,
          createdByRole: role,
          id: newInspId,
          createdAt: nowIso,
          version: 1,
        },
      ],
    }));
    if (payload.engineeringDocDataUrl) {
      syncDriveField({
        projectId: payload.projectId,
        docKind: 'QC',
        docId: newInspId,
        docNo: payload.inspectionNo,
        docDate: payload.inspectionDate,
        dataUrl: payload.engineeringDocDataUrl,
        fileName: payload.engineeringDocName,
        extraTag: 'ENG',
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            siteInspections: (p.siteInspections || []).map((insp) =>
              insp.id === newInspId
                ? { ...insp, engineeringDocDataUrl: storedUrl, engineeringDocName: storedName }
                : insp
            ),
          }));
        },
      });
    }
    (payload.sitePhotos || []).forEach((photo, idx) => {
      if (!photo.dataUrl) return;
      syncDriveField({
        projectId: payload.projectId,
        docKind: 'QC_PHOTO',
        docId: `${newInspId}-${photo.id}`,
        docNo: payload.inspectionNo,
        docDate: payload.inspectionDate,
        dataUrl: photo.dataUrl,
        fileName: photo.fileName,
        extraTag: `P${idx + 1}`,
        onSynced: (storedUrl, storedName) => {
          if (!storedUrl) return;
          persist((p) => ({
            ...p,
            siteInspections: (p.siteInspections || []).map((insp) =>
              insp.id === newInspId
                ? {
                    ...insp,
                    sitePhotos: (insp.sitePhotos || []).map((ph) =>
                      ph.id === photo.id
                        ? { ...ph, dataUrl: storedUrl, fileName: storedName || ph.fileName }
                        : ph
                    ),
                  }
                : insp
            ),
          }));
        },
      });
    });
  };

  const handleUpdateInspection = (
    id: string,
    payload: Omit<SiteInspectionEntry, 'id' | 'createdAt' | 'version'>
  ) => {
    if (!ensureProjectWritable('แก้ไขใบตรวจรับงานหน้างาน')) return;
    const current = (workspace.siteInspections || []).find(
      (insp) => insp.id === id && insp.projectId === activeProject.id
    );
    if (!current) return;
    if (
      current.status === 'PENDING_APPROVAL' ||
      current.status === 'APPROVED' ||
      current.status === 'CLAIMED_IPC'
    ) {
      setGuardNotice(
        current.status === 'PENDING_APPROVAL'
          ? 'ใบตรวจรับสถานะ "รอ Office / Admin ตรวจ" ถูกล็อกห้ามแก้ไขข้อมูลหลัก หากต้องการเพิ่มเฉพาะรูปถ่าย/เอกสารวิศวะให้ใช้โหมด "แนบไฟล์เพิ่ม (Append-Only)" หรือให้ Office/Admin กดแจ้งแก้ไขก่อน'
          : 'ใบตรวจรับที่อนุมัติหรือเบิกงวด IPC แล้วไม่สามารถแก้ไขข้อมูลหลักได้ (แนบเอกสารเพิ่มเติมได้เฉพาะช่องที่ยังว่าง)'
      );
      return;
    }
    const nowIso = new Date().toISOString();
    const todayIso = getTodayIso();
    const addedAttachment =
      Boolean(payload.engineeringDocDataUrl && !current.engineeringDocDataUrl) ||
      (payload.sitePhotos?.length || 0) > (current.sitePhotos?.length || 0);
    persist((prev) => ({
      ...prev,
      siteInspections: (prev.siteInspections || []).map((insp) => {
        if (insp.id !== id || insp.projectId !== activeProject.id) return insp;
        if (
          insp.status !== 'DRAFT' &&
          insp.status !== 'DEFECT' &&
          insp.status !== 'REVISION_REQUIRED'
        ) {
          return insp;
        }
        return {
          ...insp,
          ...payload,
          createdByRole: insp.createdByRole || role,
          engineeringDocUploadedAt: payload.engineeringDocDataUrl
            ? insp.engineeringDocUploadedAt || todayIso
            : undefined,
          engineeringDocUploadedByRole: payload.engineeringDocDataUrl
            ? insp.engineeringDocUploadedByRole || role
            : undefined,
          defectNote: payload.status === 'DEFECT' ? payload.defectNote : undefined,
          revisionNote: undefined,
          revisionRequestedAt: undefined,
          revisionRequestedBy: undefined,
          attachmentRequestNote:
            payload.status === 'PENDING_APPROVAL' || addedAttachment
              ? undefined
              : insp.attachmentRequestNote,
          attachmentRequestResolvedAt:
            insp.attachmentRequestNote && (payload.status === 'PENDING_APPROVAL' || addedAttachment)
              ? todayIso
              : insp.attachmentRequestResolvedAt,
          officeReviewedBy: undefined,
          officeReviewedAt: undefined,
          approvedAt: undefined,
          approvedBy: undefined,
          updatedAt: nowIso,
          version: insp.version + 1,
        };
      }),
    }));
    if (
      payload.engineeringDocDataUrl !== current.engineeringDocDataUrl ||
      payload.inspectionNo !== current.inspectionNo ||
      payload.inspectionDate !== current.inspectionDate
    ) {
      syncDriveField({
        projectId: current.projectId,
        docKind: 'QC',
        docId: id,
        docNo: payload.inspectionNo,
        docDate: payload.inspectionDate,
        dataUrl: payload.engineeringDocDataUrl,
        fileName: payload.engineeringDocName,
        previousUrl: current.engineeringDocDataUrl,
        extraTag: 'ENG',
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            siteInspections: (p.siteInspections || []).map((insp) =>
              insp.id === id
                ? { ...insp, engineeringDocDataUrl: storedUrl, engineeringDocName: storedName }
                : insp
            ),
          }));
        },
      });
    }
    const prevPhotoMap = new Map((current.sitePhotos || []).map((ph) => [ph.id, ph]));
    (payload.sitePhotos || []).forEach((photo, idx) => {
      const prevPh = prevPhotoMap.get(photo.id);
      if (
        photo.dataUrl !== prevPh?.dataUrl ||
        (photo.dataUrl &&
          (payload.inspectionNo !== current.inspectionNo ||
            payload.inspectionDate !== current.inspectionDate))
      ) {
        syncDriveField({
          projectId: current.projectId,
          docKind: 'QC_PHOTO',
          docId: `${id}-${photo.id}`,
          docNo: payload.inspectionNo,
          docDate: payload.inspectionDate,
          dataUrl: photo.dataUrl,
          fileName: photo.fileName,
          previousUrl: prevPh?.dataUrl,
          extraTag: `P${idx + 1}`,
          onSynced: (storedUrl, storedName) => {
            if (!storedUrl) return;
            persist((p) => ({
              ...p,
              siteInspections: (p.siteInspections || []).map((insp) =>
                insp.id === id
                  ? {
                      ...insp,
                      sitePhotos: (insp.sitePhotos || []).map((ph) =>
                        ph.id === photo.id
                          ? { ...ph, dataUrl: storedUrl, fileName: storedName || ph.fileName }
                          : ph
                      ),
                    }
                  : insp
              ),
            }));
          },
        });
      }
    });
  };

  const handleAppendInspectionAttachments = (
    id: string,
    payload: {
      engineeringDocDataUrl?: string;
      engineeringDocName?: string;
      newSitePhotos?: SiteInspectionPhoto[];
    }
  ) => {
    if (!ensureProjectWritable('แนบเอกสารวิศวะ/ภาพถ่าย QC เพิ่มเติม')) return;
    const current = (workspace.siteInspections || []).find(
      (insp) => insp.id === id && insp.projectId === activeProject.id
    );
    if (!current) return;

    if (
      current.status !== 'PENDING_APPROVAL' &&
      current.status !== 'APPROVED' &&
      current.status !== 'CLAIMED_IPC'
    ) {
      setGuardNotice('เอกสารอยู่ในสถานะแก้ไขได้ปกติ กรุณากดแก้ไขเอกสารโดยตรง');
      return;
    }

    if (current.status === 'CLAIMED_IPC' && role !== 'admin') {
      setGuardNotice('ใบตรวจรับที่เบิกงวด IPC แล้ว เฉพาะ Admin เท่านั้นที่แนบเอกสารวิศวะย้อนหลังได้');
      return;
    }

    const canAppendEngDoc =
      !current.engineeringDocDataUrl && Boolean(payload.engineeringDocDataUrl);
    const incomingPhotos =
      current.status === 'CLAIMED_IPC' ? [] : payload.newSitePhotos || [];
    const existingPhotoIds = new Set((current.sitePhotos || []).map((p) => p.id));
    const availableSlots = Math.max(0, 6 - (current.sitePhotos?.length || 0));
    const filteredNewPhotos = incomingPhotos
      .filter((p) => p.dataUrl && !existingPhotoIds.has(p.id))
      .slice(0, availableSlots);

    if (!canAppendEngDoc && filteredNewPhotos.length === 0) {
      setGuardNotice(
        current.status === 'CLAIMED_IPC'
          ? 'ไม่พบเอกสารวิศวะที่ว่างสำหรับแนบเพิ่ม (ภาพถ่ายถูกล็อกหลังเบิกงวด IPC แล้ว)'
          : 'ไม่พบไฟล์ใหม่ที่สามารถแนบเพิ่มได้ (ไฟล์เดิมถูกล็อกห้ามลบหรือเขียนทับ)'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const todayIso = getTodayIso();

    persist((prev) => ({
      ...prev,
      siteInspections: (prev.siteInspections || []).map((insp) => {
        if (insp.id !== id || insp.projectId !== activeProject.id) return insp;
        const mergedPhotos: SiteInspectionPhoto[] = [
          ...(insp.sitePhotos || []),
          ...filteredNewPhotos.map((p) => ({
            ...p,
            uploadedAt: p.uploadedAt || todayIso,
            uploadedByRole: role,
            isRetroactive: true,
          })),
        ].slice(0, 6);

        return {
          ...insp,
          engineeringDocDataUrl: canAppendEngDoc
            ? payload.engineeringDocDataUrl
            : insp.engineeringDocDataUrl,
          engineeringDocName: canAppendEngDoc
            ? payload.engineeringDocName
            : insp.engineeringDocName,
          engineeringDocUploadedAt: canAppendEngDoc
            ? todayIso
            : insp.engineeringDocUploadedAt,
          engineeringDocUploadedByRole: canAppendEngDoc
            ? role
            : insp.engineeringDocUploadedByRole,
          engineeringDocIsRetroactive: canAppendEngDoc
            ? true
            : insp.engineeringDocIsRetroactive,
          sitePhotos: mergedPhotos,
          attachmentRequestNote: undefined,
          attachmentRequestResolvedAt: insp.attachmentRequestNote
            ? todayIso
            : insp.attachmentRequestResolvedAt,
          updatedAt: nowIso,
          version: insp.version + 1,
        };
      }),
    }));

    if (canAppendEngDoc && payload.engineeringDocDataUrl) {
      syncDriveField({
        projectId: current.projectId,
        docKind: 'QC',
        docId: id,
        docNo: current.inspectionNo,
        docDate: current.inspectionDate,
        dataUrl: payload.engineeringDocDataUrl,
        fileName: payload.engineeringDocName,
        extraTag: 'ENG',
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            siteInspections: (p.siteInspections || []).map((insp) =>
              insp.id === id
                ? { ...insp, engineeringDocDataUrl: storedUrl, engineeringDocName: storedName }
                : insp
            ),
          }));
        },
      });
    }
    const basePhotoIdx = current.sitePhotos?.length || 0;
    filteredNewPhotos.forEach((photo, idx) => {
      syncDriveField({
        projectId: current.projectId,
        docKind: 'QC_PHOTO',
        docId: `${id}-${photo.id}`,
        docNo: current.inspectionNo,
        docDate: current.inspectionDate,
        dataUrl: photo.dataUrl,
        fileName: photo.fileName,
        extraTag: `P${basePhotoIdx + idx + 1}`,
        onSynced: (storedUrl, storedName) => {
          if (!storedUrl) return;
          persist((p) => ({
            ...p,
            siteInspections: (p.siteInspections || []).map((insp) =>
              insp.id === id
                ? {
                    ...insp,
                    sitePhotos: (insp.sitePhotos || []).map((ph) =>
                      ph.id === photo.id
                        ? { ...ph, dataUrl: storedUrl, fileName: storedName || ph.fileName }
                        : ph
                    ),
                  }
                : insp
            ),
          }));
        },
      });
    });
  };

  const handleRequestInspectionAttachment = (id: string, requestNote: string) => {
    if (role === 'site' || !ensureProjectWritable('ขอเอกสารวิศวะ/ภาพถ่าย QC เพิ่มเติม')) return;
    const cleanNote = requestNote.trim();
    if (!cleanNote) {
      setGuardNotice('กรุณาระบุรายการเอกสารหรือภาพถ่ายที่ต้องการให้แนบเพิ่ม');
      return;
    }
    const current = (workspace.siteInspections || []).find(
      (insp) => insp.id === id && insp.projectId === activeProject.id
    );
    if (!current) return;
    if (current.status !== 'PENDING_APPROVAL' && current.status !== 'APPROVED') {
      setGuardNotice(
        'สามารถขอแนบไฟล์เพิ่มได้เฉพาะใบตรวจรับสถานะ "รอตรวจ" หรือ "อนุมัติแล้ว (ยังไม่เบิก IPC)" เท่านั้น'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const todayIso = getTodayIso();
    const requesterLabel =
      role === 'admin' ? 'ผู้บริหาร / Admin' : 'ฝ่ายออฟฟิศ (Office)';

    persist((prev) => ({
      ...prev,
      siteInspections: (prev.siteInspections || []).map((insp) =>
        insp.id === id && insp.projectId === activeProject.id
          ? {
              ...insp,
              attachmentRequestNote: cleanNote,
              attachmentRequestedAt: todayIso,
              attachmentRequestedBy: requesterLabel,
              attachmentRequestResolvedAt: undefined,
              updatedAt: nowIso,
              version: insp.version + 1,
            }
          : insp
      ),
    }));
  };

  const handleRequestInspectionRevision = (id: string, revisionNote: string) => {
    if (role === 'site' || !ensureProjectWritable('แจ้งแก้ไขข้อมูลใบตรวจรับ QC')) return;
    const cleanNote = revisionNote.trim();
    if (!cleanNote) {
      setGuardNotice('กรุณาระบุข้อมูลที่ต้องการให้แก้ไขก่อนส่งกลับ');
      return;
    }
    const current = (workspace.siteInspections || []).find(
      (insp) => insp.id === id && insp.projectId === activeProject.id
    );
    if (!current) return;
    if (current.status !== 'PENDING_APPROVAL' && current.status !== 'APPROVED') {
      setGuardNotice('แจ้งแก้ไขได้เฉพาะใบตรวจรับที่ส่งตรวจแล้วและยังไม่เบิกงวด IPC เท่านั้น');
      return;
    }
    const linkedIpc = (workspace.ipcDocs || []).find(
      (ipc) => ipc.projectId === activeProject.id && ipc.inspectionIds.includes(id)
    );
    if (linkedIpc) {
      setGuardNotice(
        `ไม่สามารถแจ้งแก้ไขใบ QC นี้ได้ เนื่องจากถูกดึงไปสร้างใบเบิกงวด ${linkedIpc.docNo} แล้ว (หากต้องการเพิ่มไฟล์ให้ใช้ "ขอแนบไฟล์เพิ่ม" หรือนำออกจากร่าง IPC ก่อน)`
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const todayIso = getTodayIso();
    const requesterLabel =
      role === 'admin' ? 'ผู้บริหาร / Admin' : 'ฝ่ายออฟฟิศ (Office)';

    persist((prev) => ({
      ...prev,
      siteInspections: (prev.siteInspections || []).map((insp) =>
        insp.id === id && insp.projectId === activeProject.id
          ? {
              ...insp,
              status: 'REVISION_REQUIRED' as const,
              revisionNote: cleanNote,
              revisionRequestedAt: todayIso,
              revisionRequestedBy: requesterLabel,
              defectNote: undefined,
              officeReviewedBy: undefined,
              officeReviewedAt: undefined,
              approvedBy: undefined,
              approvedAt: undefined,
              updatedAt: nowIso,
              version: insp.version + 1,
            }
          : insp
      ),
    }));
  };

  const handleOfficeVerifyInspection = (id: string) => {
    if (role === 'site') {
      setGuardNotice('เฉพาะ Office หรือ Admin เท่านั้นที่สามารถตรวจรับ QC เบื้องต้นได้');
      return;
    }
    if (!ensureProjectWritable('ตรวจรับใบ QC เบื้องต้น')) return;
    const nowIso = new Date().toISOString();
    const nowDay = getTodayIso();
    const reviewerLabel =
      role === 'admin' ? 'ผู้บริหาร / Admin' : 'ฝ่ายออฟฟิศ (Office)';
    persist((prev) => ({
      ...prev,
      siteInspections: (prev.siteInspections || []).map((insp) =>
        insp.id === id &&
        insp.projectId === activeProject.id &&
        insp.status === 'PENDING_APPROVAL'
          ? {
              ...insp,
              officeReviewedBy: reviewerLabel,
              officeReviewedAt: nowDay,
              updatedAt: nowIso,
              version: insp.version + 1,
            }
          : insp
      ),
    }));
  };

  const handleApproveInspection = (id: string) => {
    if (role !== 'admin') {
      setGuardNotice(
        'เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถอนุมัติใบตรวจรับงาน QC เพื่อพร้อมเบิก IPC ได้'
      );
      return;
    }
    if (!ensureProjectWritable('อนุมัติใบตรวจรับงาน QC')) return;
    const nowIso = new Date().toISOString();
    const nowDay = getTodayIso();
    persist((prev) => ({
      ...prev,
      siteInspections: (prev.siteInspections || []).map((insp) =>
        insp.id === id &&
        insp.projectId === activeProject.id &&
        insp.status === 'PENDING_APPROVAL'
          ? {
              ...insp,
              status: 'APPROVED',
              defectNote: undefined,
              revisionNote: undefined,
              revisionRequestedAt: undefined,
              revisionRequestedBy: undefined,
              officeReviewedBy: insp.officeReviewedBy || 'ผู้บริหาร / Admin',
              officeReviewedAt: insp.officeReviewedAt || nowDay,
              approvedBy: 'ผู้บริหาร / Admin',
              approvedAt: nowDay,
              updatedAt: nowIso,
              version: insp.version + 1,
            }
          : insp
      ),
    }));
  };

  const handleMarkDefectInspection = (id: string, defectNote: string) => {
    if (role === 'site' || !ensureProjectWritable('ส่งกลับแก้ไขงาน Defect')) return;
    const cleanDefect = defectNote.trim();
    if (!cleanDefect) {
      setGuardNotice('กรุณาระบุรายละเอียดจุดบกพร่อง (Defect) ก่อนส่งกลับ');
      return;
    }
    const linkedIpc = (workspace.ipcDocs || []).find(
      (ipc) => ipc.projectId === activeProject.id && ipc.inspectionIds.includes(id)
    );
    if (linkedIpc) {
      setGuardNotice(
        `ไม่สามารถเปลี่ยนเป็น Defect ได้ เนื่องจากใบ QC นี้ถูกดึงไปสร้างใบเบิกงวด ${linkedIpc.docNo} แล้ว (กรุณานำออกจากร่าง IPC ก่อน)`
      );
      return;
    }
    const nowIso = new Date().toISOString();
    persist((prev) => ({
      ...prev,
      siteInspections: (prev.siteInspections || []).map((insp) =>
        insp.id === id &&
        insp.projectId === activeProject.id &&
        insp.status !== 'DRAFT' &&
        insp.status !== 'CLAIMED_IPC'
          ? {
              ...insp,
              status: 'DEFECT',
              defectNote: cleanDefect,
              revisionNote: undefined,
              revisionRequestedAt: undefined,
              revisionRequestedBy: undefined,
              officeReviewedBy: undefined,
              officeReviewedAt: undefined,
              approvedBy: undefined,
              approvedAt: undefined,
              updatedAt: nowIso,
              version: insp.version + 1,
            }
          : insp
      ),
    }));
  };

  const handleDeleteInspection = (id: string) => {
    const target = (workspace.siteInspections || []).find(
      (insp) => insp.id === id && insp.projectId === activeProject.id
    );
    if (!target) return;
    const canDeleteDraft = target.status === 'DRAFT';
    if (role !== 'admin' && !canDeleteDraft) {
      setGuardNotice(
        'เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถลบใบตรวจรับงานที่ส่งตรวจแล้วได้'
      );
      return;
    }
    if (!ensureProjectWritable('ลบใบตรวจรับงาน QC')) return;
    persist((prev) => ({
      ...prev,
      siteInspections: (prev.siteInspections || []).filter(
        (insp) =>
          !(
            insp.id === id &&
            insp.projectId === activeProject.id &&
            insp.status !== 'CLAIMED_IPC' &&
            (role === 'admin' || insp.status === 'DRAFT')
          )
      ),
    }));
  };

  const handleSaveIpcDoc = (
    payload: Omit<IpcPaymentDoc, 'id' | 'createdAt' | 'version'>
  ): IpcPaymentDoc | undefined => {
    if (role === 'site' || !ensureProjectWritable('สร้างใบเบิกงวด (IPC)')) return undefined;
    const nowIso = new Date().toISOString();
    const created: IpcPaymentDoc = {
      ...payload,
      status: 'DRAFT',
      isPrintVerified: false,
      verifiedPrintAt: undefined,
      verifiedPrintBy: undefined,
      revisionNote: undefined,
      revisionRequestedAt: undefined,
      revisionRequestedBy: undefined,
      id: `ipc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      createdAt: nowIso,
      version: 1,
    };
    persist((prev) => ({
      ...prev,
      ipcDocs: [...(prev.ipcDocs || []), created],
    }));
    if (created.paymentAttachmentDataUrl) {
      syncDriveField({
        projectId: created.projectId,
        docKind: 'IPC',
        docId: created.id,
        docNo: created.docNo,
        docDate: created.paidDate || created.ipcDate,
        dataUrl: created.paymentAttachmentDataUrl,
        fileName: created.paymentAttachmentName,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            ipcDocs: (p.ipcDocs || []).map((ipc) =>
              ipc.id === created.id
                ? { ...ipc, paymentAttachmentDataUrl: storedUrl, paymentAttachmentName: storedName }
                : ipc
            ),
          }));
        },
      });
    }
    return created;
  };

  const handleUpdateIpcDoc = (
    id: string,
    payload: Omit<IpcPaymentDoc, 'id' | 'createdAt' | 'version'>
  ) => {
    if (role === 'site' || !ensureProjectWritable('แก้ไขใบเบิกงวด (IPC)')) return;
    const oldIpc = (workspace.ipcDocs || []).find(
      (ipc) => ipc.id === id && ipc.projectId === activeProject.id
    );
    if (
      oldIpc &&
      blockIfLinkedToActiveDbm(`ipc:${id}`, `ใบเบิกงวด ${oldIpc.docNo}`)
    ) {
      return;
    }
    const nowIso = new Date().toISOString();
    persist((prev) => ({
      ...prev,
      ipcDocs: (prev.ipcDocs || []).map((ipc) => {
        if (ipc.id !== id || ipc.projectId !== activeProject.id) return ipc;
        if (ipc.status !== 'DRAFT' && ipc.status !== 'REVISION_REQUIRED') return ipc;
        return {
          ...ipc,
          ...payload,
          status: 'DRAFT' as const,
          isPrintVerified: false,
          verifiedPrintAt: undefined,
          verifiedPrintBy: undefined,
          revisionNote: undefined,
          revisionRequestedAt: undefined,
          revisionRequestedBy: undefined,
          updatedAt: nowIso,
          version: ipc.version + 1,
        };
      }),
    }));
    if (
      oldIpc &&
      (payload.paymentAttachmentDataUrl !== oldIpc.paymentAttachmentDataUrl ||
        payload.docNo !== oldIpc.docNo ||
        (payload.paidDate || payload.ipcDate) !== (oldIpc.paidDate || oldIpc.ipcDate))
    ) {
      syncDriveField({
        projectId: oldIpc.projectId,
        docKind: 'IPC',
        docId: id,
        docNo: payload.docNo,
        docDate: payload.paidDate || payload.ipcDate,
        dataUrl: payload.paymentAttachmentDataUrl,
        fileName: payload.paymentAttachmentName,
        previousUrl: oldIpc.paymentAttachmentDataUrl,
        onSynced: (storedUrl, storedName) => {
          persist((p) => ({
            ...p,
            ipcDocs: (p.ipcDocs || []).map((ipc) =>
              ipc.id === id
                ? { ...ipc, paymentAttachmentDataUrl: storedUrl, paymentAttachmentName: storedName }
                : ipc
            ),
          }));
        },
      });
    }
  };

  const handleRequestIpcRevision = (ipcId: string, reason: string) => {
    if (role === 'site' || !ensureProjectWritable('แจ้งแก้ไขใบเบิกงวด (IPC)')) return;
    const cleanReason = reason.trim();
    if (!cleanReason) {
      setGuardNotice('กรุณาระบุจุดที่ต้องแก้ไขก่อนกดแจ้งแก้ไขใบเบิกงวด');
      return;
    }
    const targetIpc = (workspace.ipcDocs || []).find(
      (ipc) => ipc.id === ipcId && ipc.projectId === activeProject.id
    );
    if (
      targetIpc &&
      blockIfLinkedToActiveDbm(`ipc:${ipcId}`, `ใบเบิกงวด ${targetIpc.docNo}`)
    ) {
      return;
    }
    const nowIso = new Date().toISOString();
    const todayIso = getTodayIso();
    const requestedBy =
      role === 'admin' ? 'ผู้บริหาร / Admin' : 'ฝ่ายจัดซื้อ-บัญชี (Office)';
    persist((prev) => ({
      ...prev,
      ipcDocs: (prev.ipcDocs || []).map((ipc) => {
        if (ipc.id !== ipcId || ipc.projectId !== activeProject.id) return ipc;
        if (ipc.status !== 'DRAFT' && ipc.status !== 'REVISION_REQUIRED') return ipc;
        return {
          ...ipc,
          status: 'REVISION_REQUIRED' as const,
          isPrintVerified: false,
          verifiedPrintAt: undefined,
          verifiedPrintBy: undefined,
          revisionNote: cleanReason,
          revisionRequestedAt: todayIso,
          revisionRequestedBy: requestedBy,
          updatedAt: nowIso,
          version: ipc.version + 1,
        };
      }),
    }));
    retractProcurementHandoff(`ipc:${ipcId}`);
  };

  const handleApproveIpcDoc = (ipcId: string) => {
    if (role !== 'admin') {
      setGuardNotice(
        'เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถยืนยันตรวจสอบและอนุมัติใบเบิกงวด (IPC) เข้าคิวจ่ายเงินได้'
      );
      return;
    }
    if (!ensureProjectWritable('อนุมัติใบเบิกงวด (IPC)')) return;
    const currentIpc = (workspace.ipcDocs || []).find(
      (i) => i.id === ipcId && i.projectId === activeProject.id
    );
    if (
      !currentIpc ||
      (currentIpc.status !== 'DRAFT' && currentIpc.status !== 'REVISION_REQUIRED')
    ) {
      return;
    }

    const dedConflict = currentIpc.pulledDeductions.find((p) => {
      const ded = (workspace.deductionDocs || []).find((d) => d.id === p.deductDocId);
      return Boolean(ded?.settledByIpcNo && ded.settledByIpcNo !== currentIpc.docNo);
    });
    if (dedConflict) {
      setGuardNotice(
        `ไม่สามารถอนุมัติได้ เนื่องจากใบหัก ${dedConflict.docNo} ถูกตัดชำระในใบเบิกงวดอื่นแล้ว`
      );
      return;
    }

    const inspConflict = currentIpc.inspectionIds.find((inspId) => {
      const insp = (workspace.siteInspections || []).find((i) => i.id === inspId);
      return !insp || insp.status !== 'APPROVED';
    });
    if (inspConflict) {
      setGuardNotice(
        'พบใบตรวจรับงาน QC บางฉบับที่ไม่ได้อยู่ในสถานะพร้อมเบิกหรือถูกดึงไปเบิกแล้ว กรุณาแก้ไขฉบับร่างก่อนอนุมัติ'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const todayIso = getTodayIso();

    persist((prev) => {
      const target = (prev.ipcDocs || []).find(
        (i) => i.id === ipcId && i.projectId === activeProject.id
      );
      if (
        !target ||
        (target.status !== 'DRAFT' && target.status !== 'REVISION_REQUIRED')
      ) {
        return prev;
      }

      const prevDeds = prev.deductionDocs || [];
      const hasDedConflict = target.pulledDeductions.some((p) => {
        const ded = prevDeds.find((d) => d.id === p.deductDocId);
        return Boolean(ded?.settledByIpcNo && ded.settledByIpcNo !== target.docNo);
      });
      if (hasDedConflict) return prev;

      const pulledDedIds = new Set(target.pulledDeductions.map((d) => d.deductDocId));
      const pulledInspIds = new Set(target.inspectionIds);
      const claimMap = new Map(
        target.retentionClaims.map((c) => [c.retentionEntryId, round2(c.claimAmount)])
      );
      const settledPeriodLabel = formatSettledDeductPeriod(target.ipcPeriod, target.docNo);

      const nextIpcDocs = (prev.ipcDocs || []).map((ipc) =>
        ipc.id === target.id
          ? {
              ...ipc,
              status: 'APPROVED' as const,
              isPrintVerified: true,
              verifiedPrintAt: nowIso,
              verifiedPrintBy: 'ผู้บริหาร / Admin',
              revisionNote: undefined,
              revisionRequestedAt: undefined,
              revisionRequestedBy: undefined,
              pulledDeductions: ipc.pulledDeductions.map((p) => ({
                ...p,
                deductPeriod: settledPeriodLabel,
              })),
              updatedAt: nowIso,
              version: ipc.version + 1,
            }
          : ipc
      );

      const settledDedDocNos = new Set<string>();
      const settledDoIds = new Set<string>();
      const nextDedDocs = prevDeds.map((d) => {
        if (d.projectId === activeProject.id && pulledDedIds.has(d.id)) {
          settledDedDocNos.add(d.docNo);
          d.deliveryOrderIds.forEach((doId) => settledDoIds.add(doId));
          return {
            ...d,
            preIpcDeductPeriod: d.preIpcDeductPeriod ?? d.deductPeriod,
            deductPeriod: settledPeriodLabel,
            settledByIpcNo: target.docNo,
            settledAt: todayIso,
            version: d.version + 1,
          };
        }
        return d;
      });

      const nextDeliveryOrders = prev.deliveryOrders.map((doItem) => {
        if (doItem.projectId !== activeProject.id) return doItem;
        const isMatched =
          settledDoIds.has(doItem.id) ||
          (Boolean(doItem.deductDocNo) && settledDedDocNos.has(doItem.deductDocNo));
        if (!isMatched) return doItem;
        return {
          ...doItem,
          deductPeriod: settledPeriodLabel,
          version: doItem.version + 1,
        };
      });

      const nextInspections = (prev.siteInspections || []).map((insp) =>
        insp.projectId === activeProject.id && pulledInspIds.has(insp.id)
          ? {
              ...insp,
              status: 'CLAIMED_IPC' as const,
              claimedIpcNo: target.docNo,
              updatedAt: nowIso,
              version: insp.version + 1,
            }
          : insp
      );

      let nextRetEntries: RetentionLedgerEntry[] = (prev.retentionEntries || []).map((ret) => {
        if (ret.projectId !== activeProject.id) return ret;
        const claimAmt = claimMap.get(ret.id);
        if (!claimAmt || claimAmt <= 0) return ret;
        const maxClaimable = Math.max(0, round2(ret.retainedAmount - ret.releasedAmount));
        const appliedClaim = Math.min(claimAmt, maxClaimable);
        const nextReleased = round2(ret.releasedAmount + appliedClaim);
        const remaining = round2(ret.retainedAmount - nextReleased);
        const nextStatus = remaining <= 0.01 ? ('RELEASED' as const) : ('PARTIAL' as const);
        return {
          ...ret,
          releasedAmount: nextReleased,
          status: nextStatus,
          releaseHistory: [
            ...(ret.releaseHistory || []),
            {
              ipcDocId: target.id,
              ipcNo: target.docNo,
              releaseDate: target.ipcDate,
              amount: appliedClaim,
            },
          ],
        };
      });

      if (target.retentionWithheld > 0) {
        const existingRetNos = nextRetEntries
          .filter((r) => r.projectId === activeProject.id)
          .map((r) => r.retentionNo);
        const retentionNo = generateNextDocNo('RET', existingRetNos);
        const newRetention: RetentionLedgerEntry = {
          id: `ret-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          projectId: activeProject.id,
          retentionNo,
          subcontractId: target.subcontractId,
          contractNo: target.contractNo,
          contractor: target.contractor,
          payeeName: target.payeeName,
          payeeTaxId: target.payeeTaxId,
          ipcDocId: target.id,
          ipcNo: target.docNo,
          ipcPeriod: target.ipcPeriod,
          retainedDate: target.ipcDate,
          retainedAmount: round2(target.retentionWithheld),
          releasedAmount: 0,
          status: 'HELD',
          releaseHistory: [],
        };
        nextRetEntries = [...nextRetEntries, newRetention];
      }

      return {
        ...prev,
        ipcDocs: nextIpcDocs,
        deductionDocs: nextDedDocs,
        deliveryOrders: nextDeliveryOrders,
        siteInspections: nextInspections,
        retentionEntries: nextRetEntries,
      };
    }, (savedWorkspace) => {
      const savedDoc = savedWorkspace.ipcDocs?.find((ipc) => ipc.id === ipcId);
      if (!savedDoc) throw new Error('ไม่พบใบเบิกงวดหลังบันทึก');
      const handoff = createIpcHandoffSnapshot(savedDoc, savedWorkspace);
      if (!handoff) throw new Error('ใบเบิกงวดยังไม่ผ่านเงื่อนไขส่งต่อ Finance');
      publishIpcHandoff(handoff);
      setGuardNotice(`อนุมัติ IPC ${savedDoc.docNo} และส่งต่อ Finance เพื่อจัดทำ DBM แล้ว`);
    });
  };

  const handleDeleteIpcDoc = (ipcId: string) => {
    if (role !== 'admin') {
      setGuardNotice('เฉพาะ Admin / ผู้บริหาร เท่านั้นที่สามารถลบใบเบิกงวด (IPC) ได้');
      return;
    }
    if (!ensureProjectWritable('ลบใบเบิกงวด (IPC)')) return;
    const currentIpc = (workspace.ipcDocs || []).find(
      (i) => i.id === ipcId && i.projectId === activeProject.id
    );
    if (!currentIpc) return;
    if (currentIpc.status === 'PAID') {
      setGuardNotice('ไม่สามารถลบใบเบิกงวดที่บันทึกจ่ายเงินแล้วได้');
      return;
    }
    if (blockIfLinkedToActiveDbm(`ipc:${ipcId}`, `ใบเบิกงวด ${currentIpc.docNo}`)) {
      return;
    }
    const hasDependentRelease = (workspace.retentionEntries || []).some(
      (r) =>
        r.projectId === activeProject.id &&
        r.ipcDocId === currentIpc.id &&
        r.releasedAmount > 0.01
    );
    if (hasDependentRelease) {
      setGuardNotice(
        'ไม่สามารถลบใบเบิกงวดนี้ได้ เนื่องจากมีงวดถัดไปเบิกคืนเงินประกันจากงวดนี้แล้ว'
      );
      return;
    }

    retractProcurementHandoff(`ipc:${ipcId}`);
    const nowIso = new Date().toISOString();
    persist((prev) => {
      const target = (prev.ipcDocs || []).find(
        (i) => i.id === ipcId && i.projectId === activeProject.id
      );
      if (!target || target.status === 'PAID') return prev;
      const stillDependent = (prev.retentionEntries || []).some(
        (r) =>
          r.projectId === activeProject.id &&
          r.ipcDocId === target.id &&
          r.releasedAmount > 0.01
      );
      if (stillDependent) return prev;

      const nextIpcDocs = (prev.ipcDocs || []).filter((i) => i.id !== target.id);
      if (target.status !== 'APPROVED') {
        return { ...prev, ipcDocs: nextIpcDocs };
      }

      const dedIds = new Set(target.pulledDeductions.map((d) => d.deductDocId));
      const inspIds = new Set(target.inspectionIds);

      const restoredPeriodByDocNo = new Map<string, string>();
      const restoredPeriodByDoId = new Map<string, string>();
      const nextDedDocs = (prev.deductionDocs || []).map((d) => {
        if (
          d.projectId === activeProject.id &&
          (dedIds.has(d.id) || d.settledByIpcNo === target.docNo)
        ) {
          const restoredPeriod = d.preIpcDeductPeriod || DEFAULT_PENDING_DEDUCT_PERIOD;
          restoredPeriodByDocNo.set(d.docNo, restoredPeriod);
          d.deliveryOrderIds.forEach((doId) => restoredPeriodByDoId.set(doId, restoredPeriod));
          return {
            ...d,
            deductPeriod: restoredPeriod,
            preIpcDeductPeriod: undefined,
            settledByIpcNo: undefined,
            settledAt: undefined,
            version: d.version + 1,
          };
        }
        return d;
      });

      const nextDeliveryOrders = prev.deliveryOrders.map((doItem) => {
        if (doItem.projectId !== activeProject.id) return doItem;
        const restoredPeriod =
          restoredPeriodByDoId.get(doItem.id) ??
          (doItem.deductDocNo ? restoredPeriodByDocNo.get(doItem.deductDocNo) : undefined);
        if (restoredPeriod === undefined) return doItem;
        return {
          ...doItem,
          deductPeriod: restoredPeriod,
          version: doItem.version + 1,
        };
      });

      const nextInspections = (prev.siteInspections || []).map((insp) =>
        insp.projectId === activeProject.id &&
        (inspIds.has(insp.id) || insp.claimedIpcNo === target.docNo)
          ? {
              ...insp,
              status: 'APPROVED' as const,
              claimedIpcNo: undefined,
              updatedAt: nowIso,
              version: insp.version + 1,
            }
          : insp
      );

      const nextRetEntries = (prev.retentionEntries || [])
        .filter((r) => !(r.projectId === activeProject.id && r.ipcDocId === target.id))
        .map((r) => {
          if (r.projectId !== activeProject.id) return r;
          const hadReleaseFromTarget = (r.releaseHistory || []).some(
            (h) => h.ipcDocId === target.id
          );
          if (!hadReleaseFromTarget) return r;
          const remainingHistory = (r.releaseHistory || []).filter(
            (h) => h.ipcDocId !== target.id
          );
          const nextReleased = round2(
            remainingHistory.reduce((sum, h) => sum + h.amount, 0)
          );
          const remaining = round2(r.retainedAmount - nextReleased);
          const nextStatus =
            nextReleased <= 0.01
              ? ('HELD' as const)
              : remaining <= 0.01
              ? ('RELEASED' as const)
              : ('PARTIAL' as const);
          return {
            ...r,
            releasedAmount: nextReleased,
            status: nextStatus,
            releaseHistory: remainingHistory,
          };
        });

      return {
        ...prev,
        ipcDocs: nextIpcDocs,
        deductionDocs: nextDedDocs,
        deliveryOrders: nextDeliveryOrders,
        siteInspections: nextInspections,
        retentionEntries: nextRetEntries,
      };
    });
  };

  const handleRecordIpcPayment = (
    ipcDocId: string,
    paidDate: string,
    paymentMethod: BillingPaymentMethod,
    rrNo?: string,
    paymentAttachmentDataUrl?: string,
    paymentAttachmentName?: string,
    selectedSnapshot?: PaymentPartnerSnapshot
  ) => {
    if (role === 'site' || !ensureProjectWritable('บันทึกการจ่ายเงินงวดงาน (IPC)')) return;
    const prevIpcPay = (workspace.ipcDocs || []).find(
      (ipc) => ipc.id === ipcDocId && ipc.projectId === activeProject.id
    );
    const nowIso = new Date().toISOString();
    persist((prev) => ({
      ...prev,
      ipcDocs: (prev.ipcDocs || []).map((ipc) => {
        if (ipc.id !== ipcDocId || ipc.projectId !== activeProject.id) return ipc;
        if (ipc.status === 'DRAFT') return ipc;
        const matchedPartner = findPartnerByNameOrTaxId(
          prev.partners || [],
          ipc.payeeName,
          ipc.payeeTaxId
        );
        const computedSnapshot = createPartnerPaymentSnapshot(matchedPartner, {
          name: ipc.payeeName,
          taxId: ipc.payeeTaxId,
          address: ipc.payeeAddress,
        });
        return {
          ...ipc,
          status: 'PAID' as const,
          paidDate,
          paymentMethod,
          rrNo: rrNo?.trim() || undefined,
          partnerSnapshot: selectedSnapshot || ipc.partnerSnapshot || computedSnapshot,
          paymentAttachmentDataUrl:
            paymentAttachmentDataUrl !== undefined
              ? paymentAttachmentDataUrl
              : ipc.paymentAttachmentDataUrl,
          paymentAttachmentName:
            paymentAttachmentName !== undefined
              ? paymentAttachmentName
              : ipc.paymentAttachmentName,
          updatedAt: nowIso,
          version: ipc.version + 1,
        };
      }),
    }));
    if (prevIpcPay && (paymentAttachmentDataUrl !== undefined || paidDate !== prevIpcPay.paidDate)) {
      const nextUrl = paymentAttachmentDataUrl !== undefined ? paymentAttachmentDataUrl : prevIpcPay.paymentAttachmentDataUrl;
      const nextName = paymentAttachmentName !== undefined ? paymentAttachmentName : prevIpcPay.paymentAttachmentName;
      if (nextUrl || prevIpcPay.paymentAttachmentDataUrl) {
        syncDriveField({
          projectId: prevIpcPay.projectId,
          docKind: 'IPC',
          docId: ipcDocId,
          docNo: prevIpcPay.docNo,
          docDate: paidDate || prevIpcPay.ipcDate,
          dataUrl: nextUrl,
          fileName: nextName,
          previousUrl: prevIpcPay.paymentAttachmentDataUrl,
          onSynced: (storedUrl, storedName) => {
            persist((p) => ({
              ...p,
              ipcDocs: (p.ipcDocs || []).map((ipc) =>
                ipc.id === ipcDocId
                  ? { ...ipc, paymentAttachmentDataUrl: storedUrl, paymentAttachmentName: storedName }
                  : ipc
              ),
            }));
          },
        });
      }
    }
  };

  const handleDeferIpcDoc = (ipcDocId: string, newPayDate: string, reason: string) => {
    if (role === 'site' || !ensureProjectWritable('เลื่อนกำหนดจ่ายใบเบิกงวด (IPC)')) return;
    const nowIso = new Date().toISOString();
    persist((prev) => ({
      ...prev,
      ipcDocs: (prev.ipcDocs || []).map((ipc) => {
        if (ipc.id !== ipcDocId || ipc.projectId !== activeProject.id) return ipc;
        if (ipc.status !== 'APPROVED') return ipc;
        return {
          ...ipc,
          scheduledPayDate: newPayDate,
          deferReason: reason.trim(),
          deferCount: (ipc.deferCount || 0) + 1,
          updatedAt: nowIso,
          version: ipc.version + 1,
        };
      }),
    }));
  };

  const handleResetIpcDefer = (ipcDocId: string) => {
    if (role === 'site' || !ensureProjectWritable('ยกเลิกการเลื่อนจ่ายใบเบิกงวด (IPC)')) {
      return;
    }
    const nowIso = new Date().toISOString();
    persist((prev) => ({
      ...prev,
      ipcDocs: (prev.ipcDocs || []).map((ipc) => {
        if (ipc.id !== ipcDocId || ipc.projectId !== activeProject.id) return ipc;
        if (ipc.status !== 'APPROVED') return ipc;
        return {
          ...ipc,
          scheduledPayDate: undefined,
          deferReason: undefined,
          updatedAt: nowIso,
          version: ipc.version + 1,
        };
      }),
    }));
  };

  return (
    <CompanyMasterProvider companies={globalCompanies}>
    <DocAttachmentProvider
      role={role}
      isReadOnly={isProjectClosed}
      purchaseRequisitions={projectPrs}
      deliveryOrders={projectDos}
      purchaseOrders={projectPos}
      billingDocs={projectBills}
      deductionDocs={projectDeducts}
      ipcDocs={projectIpcDocs}
      onUpdatePrAttachment={handleUpdatePrAttachment}
      onUpdateDoAttachment={handleUpdateDoAttachment}
      onUpdatePoAttachment={handleUpdatePoAttachment}
      onUpdateBillingAttachment={handleUpdateBillingAttachment}
      onUpdatePaymentAttachment={handleUpdatePaymentAttachment}
      onUpdateDeductAttachment={handleUpdateDeductAttachment}
      onUpdateIpcAttachment={handleUpdateIpcAttachment}
    >
      <div className="min-h-screen h-screen bg-[#F8FAFC] flex flex-col overflow-hidden">
      <div className="flex-1 flex min-h-0 overflow-hidden">
      <Sidebar
        workspaceMode={workspaceMode === 'procurement' ? 'procurement' : 'project'}
        activeProject={activeProject}
        allProjects={workspace.projects}
        onSelectProject={handleSelectProject}
        onBackToHub={handleBackToHub}
        onOpenCounterpartWorkspace={
          onSwitchWorkspace
            ? () => {
                if (workspaceMode === 'procurement') {
                  onSwitchWorkspace('project', {
                    targetWorkspace: 'project',
                    projectId: activeProject.id,
                    section: 'overview',
                  });
                } else {
                  onSwitchWorkspace('procurement', {
                    targetWorkspace: 'procurement',
                    projectId: activeProject.id,
                    section: role === 'admin' ? 'admin_approval' : 'express_po',
                  });
                }
              }
            : undefined
        }
        activeSection={activeSection}
        onSelectSection={(sec) => handleNavigateSection(sec, 'do')}
        role={role}
        sectionBadges={sectionBadges}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Clean 2-Zone Top Header Bar */}
        <header className="app-page-header h-13 bg-white border-b border-slate-200 px-3 sm:px-5 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="เปิดเมนูนำทาง"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md border border-slate-200"
            >
              <Menu className="w-4 h-4" />
            </button>
            {workspaceMode === 'project' && (
              <button
                type="button"
                onClick={handleBackToHub}
                title="เปลี่ยนโครงการ"
                className="lg:hidden inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>โครงการ</span>
              </button>
            )}
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="hidden sm:inline font-mono text-xs text-slate-500 shrink-0">
                {workspaceMode === 'procurement' ? 'จัดซื้อ & รับวางบิล' : 'โครงการ'} · {activeProject.code}
              </span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-900 truncate">
                {SECTION_TITLES[activeSection]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ActionInboxBell
              role={role}
              project={activeProject}
              summary={actionCenterSummary}
              standupDigest={dailyStandupDigest}
              onSelectItem={handleSelectActionCenterItem}
            />
            <button
              type="button"
              onClick={() => setQuickJumpOpen(true)}
              className="inline-flex items-center gap-2 h-8 px-2.5 text-xs text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 text-slate-400" />
              <span className="hidden sm:inline">ค้นหาด่วน</span>
              <kbd className="hidden md:inline-block font-mono text-[10px] text-slate-400 border border-slate-200 bg-white rounded px-1 py-0.5">
                ⌘K
              </kbd>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 overflow-y-auto px-3 py-4 sm:px-5 sm:py-5">
          <div className="w-full space-y-4">
            {isProjectClosed && (
              <div className="px-4 py-2 bg-amber-50/80 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>
                  <strong>โหมดอ่านอย่างเดียว (ปิดโครงการ):</strong> ดูและพิมพ์เอกสารย้อนหลังได้ตามปกติ (เปิดแก้ไขอีกครั้งได้ที่หน้าหลักโครงการ)
                </span>
              </div>
            )}

            {activeSection === 'overview' && (
              <OverviewModule
                project={activeProject}
                role={role}
                boqItems={projectBoq}
                purchaseRequisitions={projectPrs}
                purchaseOrders={projectPos}
                deliveryOrders={projectDos}
                billingDocs={projectBills}
                materialIssues={projectIssues}
                deductionDocs={projectDeducts}
                manualExpenses={projectExpenses}
                subcontracts={projectSubcontracts}
                siteInspections={projectInspections}
                ipcDocs={projectIpcDocs}
                retentionEntries={projectRetentionEntries}
                standupDigest={dailyStandupDigest}
                onNavigate={handleNavigateSection}
                onSelectActionItem={handleSelectActionCenterItem}
              />
            )}

            {activeSection === 'admin_approval' && role === 'admin' && (
              <AdminApprovalCenterModule
                role={role}
                isReadOnly={isProjectClosed}
                purchaseRequisitions={projectPrs}
                purchaseOrders={projectPos}
                deliveryOrders={billingDeliveryOrders}
                billingDocs={projectBills}
                ipcDocs={projectIpcDocs}
                partners={projectPartners}
                onApproveBillingDoc={handleApproveBillingDocById}
                onRequestBillingRevision={handleRequestBillingRevisionById}
                onApproveIpcDoc={handleApproveIpcDoc}
                onRequestIpcRevision={handleRequestIpcRevision}
                onOpenBillingInAudit={(billId) => {
                  const doc = projectBills.find((b) => b.id === billId);
                  if (doc) {
                    setActiveSection('billing_audit');
                    setTrackSubTab('do');
                    setExternalDocTarget((prev) => ({
                      docId: billId,
                      signal: prev.signal + 1,
                    }));
                  }
                }}
                onNavigateSection={(sec, docId) => {
                  if (sec === 'ipc_payments' && docId) {
                    setPrefillIpcTarget((prev) => ({
                      existingIpcId: docId,
                      signal: prev.signal + 1,
                    }));
                  }
                  handleNavigateSection(sec, 'do');
                }}
              />
            )}

            {activeSection === 'pr' && (
              <PurchaseRequisitionModule
                projectId={activeProject.id}
                role={role}
                isReadOnly={isProjectClosed}
                purchaseRequisitions={projectPrs}
                deliveryOrders={projectDos}
                boqItems={projectBoq}
                concretePrices={projectConcretePrices}
                partners={projectPartners}
                onQuickAddPartner={handleAddPartner}
                onSavePr={handleSavePr}
                onUpdatePr={handleUpdatePr}
                onCancelPr={handleCancelPr}
                onDeletePr={handleDeletePr}
                onGoToExpressPo={
                  role !== 'site'
                    ? () => handleNavigateSection('express_po')
                    : undefined
                }
                externalDocId={externalDocTarget.docId}
                externalDocSignal={externalDocTarget.signal}
              />
            )}

            {activeSection === 'express_po' && role !== 'site' && (
              <ExpressPoModule
                projectId={activeProject.id}
                role={role}
                isReadOnly={isProjectClosed}
                purchaseRequisitions={projectPrs}
                purchaseOrders={projectPos}
                deliveryOrders={projectDos}
                boqItems={projectBoq}
                partners={projectPartners}
                concretePrices={projectConcretePrices}
                stonePrices={projectStonePrices}
                onQuickAddPartner={handleAddPartner}
                onIssueExpressPoFromPrs={handleIssueExpressPoFromPrs}
                onNavigateSection={(sec, matrixPoId) =>
                  handleNavigateSection(sec, 'do', matrixPoId)
                }
                externalDocId={externalDocTarget.docId}
                externalDocSignal={externalDocTarget.signal}
              />
            )}

            {activeSection === 'boq' && (
              <BoqModule
                projectId={activeProject.id}
                role={role}
                isReadOnly={isProjectClosed}
                boqItems={projectBoq}
                deliveryOrders={projectDos}
                subcontracts={projectSubcontracts}
                siteInspections={projectInspections}
                ipcDocs={projectIpcDocs}
                onAddBoqItem={handleAddBoqItem}
                onImportBoq={handleImportBoq}
                onDeleteBoqItem={handleDeleteBoqItem}
              />
            )}

            {activeSection === 'po' && (
              <PurchaseOrderModule
                projectId={activeProject.id}
                role={role}
                isReadOnly={isProjectClosed}
                purchaseOrders={projectPos}
                deliveryOrders={projectDos}
                billingDocs={projectBills}
                boqItems={projectBoq}
                partners={projectPartners}
                onQuickAddPartner={handleAddPartner}
                onSavePo={handleSavePo}
                onImportPos={handleImportPos}
                onUpdatePo={handleUpdatePo}
                onVerifySitePo={handleVerifySitePo}
                onApprovePo={handleApprovePo}
                onRequestPoRevision={handleRequestPoRevision}
                onInspectPoMatrix={
                  role !== 'site'
                    ? (poId) => handleNavigateSection('po_matrix', 'do', poId)
                    : undefined
                }
                onDeletePo={handleDeletePo}
                onNavigateToPr={() => handleNavigateSection('pr')}
                externalDocId={externalDocTarget.docId}
                externalDocSignal={externalDocTarget.signal}
              />
            )}

            {(activeSection === 'billing_vr' ||
              activeSection === 'billing_frt' ||
              activeSection === 'billing_audit') &&
              role !== 'site' && (
                <BillingAuditModule
                  project={activeProject}
                  role={role}
                  isReadOnly={isProjectClosed}
                  workspaceRole={
                    activeSection === 'billing_vr'
                      ? 'vr_menu'
                      : activeSection === 'billing_frt'
                      ? 'frt_menu'
                      : 'inspector'
                  }
                  deliveryOrders={billingDeliveryOrders}
                  purchaseOrders={projectPos}
                  purchaseRequisitions={projectPrs}
                  billingDocs={projectBills}
                  freightPrices={projectFreightPrices}
                  partners={projectPartners}
                  onSaveBillingDoc={handleSaveBillingDoc}
                  onBatchAdjustDoPrice={handleBatchAdjustDoPrice}
                  onBatchAdjustDoFreight={handleBatchAdjustDoFreight}
                  onGoToFinance={onOpenFinance}
                  externalDocId={externalDocTarget.docId}
                  externalDocSignal={externalDocTarget.signal}
                  externalTrack={externalBillingTrackTarget.track}
                  externalTrackSignal={externalBillingTrackTarget.signal}
                />
              )}

            {activeSection === 'express_rr' && role !== 'site' && (
              <ExpressRrModule
                project={activeProject}
                isReadOnly={isProjectClosed}
                billingDocs={projectBills}
                deliveryOrders={billingDeliveryOrders}
                onRecordExpressRr={handleRecordExpressRr}
                externalDocId={externalDocTarget.docId}
                externalDocSignal={externalDocTarget.signal}
              />
            )}

            {activeSection === 'contractor_deduct' && (
              <ContractorDeductModule
                project={activeProject}
                role={role}
                isReadOnly={isProjectClosed}
                deliveryOrders={projectDos}
                materialIssues={projectIssues}
                deductionDocs={projectDeducts}
                ipcDocs={projectIpcDocs}
                subcontracts={projectSubcontracts}
                partners={projectPartners}
                onSaveDeductDoc={handleSaveDeductDoc}
                onVerifyDeductDoc={handleVerifyDeductDoc}
                onRequestDeductRevision={handleRequestDeductRevision}
                externalDocId={externalDocTarget.docId}
                externalDocSignal={externalDocTarget.signal}
              />
            )}

            {activeSection === 'po_matrix' && role !== 'site' && (
              <PoMatrixAuditModule
                role={role}
                isReadOnly={isProjectClosed}
                purchaseOrders={projectPos}
                deliveryOrders={projectDos}
                billingDocs={projectBills}
                materialIssues={projectIssues}
                deductionDocs={projectDeducts}
                selectedPoId={selectedMatrixPoId}
                onSelectPoId={setSelectedMatrixPoId}
                onSetPoStatus={handleSetPoStatus}
                onUpdatePoMatrixAudit={handleUpdatePoMatrixAudit}
              />
            )}

            {(activeSection === 'do_concrete' ||
              activeSection === 'do_general' ||
              activeSection === 'do_stone') && (
              <DeliveryOrderModule
                project={activeProject}
                projectId={activeProject.id}
                companyName={activeProject.companyName}
                role={role}
                isReadOnly={isProjectClosed}
                activeTrack={
                  activeSection === 'do_concrete'
                    ? 'concrete'
                    : activeSection === 'do_general'
                    ? 'general'
                    : 'stone'
                }
                activeSubTab={trackSubTab}
                onChangeSubTab={(tab) => {
                  setExternalDocTarget({ docId: '', signal: 0 });
                  setTrackSubTab(tab);
                }}
                onChangeTrack={(track) =>
                  handleNavigateSection(
                    track === 'concrete'
                      ? 'do_concrete'
                      : track === 'general'
                      ? 'do_general'
                      : 'do_stone',
                    'do'
                  )
                }
                onNavigateSection={(sec) => handleNavigateSection(sec, 'do')}
                deliveryOrders={projectDos}
                purchaseOrders={projectPos}
                purchaseRequisitions={projectPrs}
                boqItems={projectBoq}
                concretePrices={projectConcretePrices}
                contractorPrices={projectContractorPrices}
                freightPrices={projectFreightPrices}
                stonePrices={projectStonePrices}
                materialIssues={projectIssues}
                billingDocs={projectBills}
                deductionDocs={projectDeducts}
                partners={projectPartners}
                onQuickAddPartner={handleAddPartner}
                openCreateSignal={createDoSignal}
                onConsumeCreateSignal={() => setCreateDoSignal(0)}
                onSaveDo={handleSaveDo}
                onImportDos={handleImportDos}
                onUpdateDo={handleUpdateDo}
                onVerifyDo={handleVerifyDo}
                onRequestDoRevision={handleRequestDoRevision}
                onDeleteDo={handleDeleteDo}
                onAddMaterialIssue={handleAddMaterialIssue}
                onImportMaterialIssues={handleImportMaterialIssues}
                onSaveDailyCheckBatch={handleSaveDailyCheckBatch}
                externalDocId={externalDocTarget.docId}
                externalDocSignal={externalDocTarget.signal}
              />
            )}

            {activeSection === 'payment' && role !== 'site' && (
              <PaymentRecordModule
                project={activeProject}
                isReadOnly={isProjectClosed}
                billingDocs={projectBills}
                deliveryOrders={billingDeliveryOrders}
                ipcDocs={projectIpcDocs}
                subcontracts={projectSubcontracts}
                siteInspections={projectInspections}
                deductionDocs={projectDeducts}
                materialIssues={projectIssues}
                partners={projectPartners}
                onRecordPayment={handleRecordPayment}
                onRecordIpcPayment={handleRecordIpcPayment}
                externalDocId={externalDocTarget.docId}
                externalDocSignal={externalDocTarget.signal}
              />
            )}

            {activeSection === 'expenses' && role !== 'site' && (
              <MonthlyExpenseModule
                project={activeProject}
                role={role}
                isReadOnly={isProjectClosed}
                deliveryOrders={billingDeliveryOrders}
                billingDocs={projectBills}
                deductionDocs={projectDeducts}
                manualExpenses={projectExpenses}
                ipcDocs={projectIpcDocs}
                subcontracts={projectSubcontracts}
                partners={projectPartners}
                onQuickAddPartner={handleAddPartner}
                onAddExpense={handleAddManualExpense}
                onUpdateExpense={handleUpdateManualExpense}
                onDeleteExpense={handleDeleteManualExpense}
                onDeferBillingDoc={handleDeferBillingDoc}
                onResetBillingDefer={handleResetBillingDefer}
                onDeferIpcDoc={handleDeferIpcDoc}
                onResetIpcDefer={handleResetIpcDefer}
                onDeferManualExpense={handleDeferManualExpense}
                onResetManualDefer={handleResetManualDefer}
                onMarkManualExpensePaid={handleMarkManualExpensePaid}
                onOpenBillingDoc={handleOpenBillingDoc}
                onGoToFinance={onOpenFinance}
              />
            )}

            {activeSection === 'companies' && role !== 'site' && (
              <CompanyMasterModule
                companies={globalCompanies}
                projects={workspace.projects}
                isReadOnly={isProjectClosed || role !== 'admin'}
                role={role}
                appSettings={workspace.appSettings}
                onUpdateAppSettings={handleUpdateAppSettings}
                currentUserId={authProfile?.id}
                onSelfProfileUpdated={(updated) => setAuthProfile(updated)}
                onAddCompany={handleAddCompany}
                onUpdateCompany={handleUpdateCompany}
                onDeleteCompany={handleDeleteCompany}
              />
            )}

            {activeSection === 'partners' && role !== 'site' && (
              <PartnerMasterModule
                projectId={activeProject.id}
                projectLabel={activeProject.code}
                role={role}
                isReadOnly={isProjectClosed}
                workspace={workspace}
                partners={projectPartners}
                companies={globalCompanies}
                onAddPartner={handleAddPartner}
                onUpdatePartner={handleUpdatePartner}
                onApprovePartner={handleApprovePartner}
                onMergePartners={handleMergePartners}
                onReseedFromDocs={handleReseedPartners}
                onImportPartnersCsv={handleImportPartnersCsv}
                externalDocId={externalDocTarget.docId}
                externalDocSignal={externalDocTarget.signal}
              />
            )}

            {activeSection === 'subcontracts' && (
              <SubcontractModule
                project={activeProject}
                role={role}
                isReadOnly={isProjectClosed}
                subcontracts={projectSubcontracts}
                siteInspections={projectInspections}
                ipcDocs={projectIpcDocs}
                retentionEntries={projectRetentionEntries}
                boqItems={projectBoq}
                partners={projectPartners}
                onQuickAddPartner={handleAddPartner}
                onSaveSubcontract={handleSaveSubcontract}
                onUpdateSubcontract={handleUpdateSubcontract}
                onVerifySubcontract={handleOfficeVerifySubcontract}
                onApproveSubcontract={handleApproveSubcontract}
                onRequestSubcontractRevision={handleRequestSubcontractRevision}
                onDeleteSubcontract={handleDeleteSubcontract}
                externalDocId={externalDocTarget.docId}
                externalDocSignal={externalDocTarget.signal}
              />
            )}

            {activeSection === 'site_inspections' && (
              <SiteInspectionModule
                project={activeProject}
                role={role}
                isReadOnly={isProjectClosed}
                subcontracts={projectSubcontracts}
                siteInspections={projectInspections}
                ipcDocs={projectIpcDocs}
                onSaveInspection={handleSaveInspection}
                onUpdateInspection={handleUpdateInspection}
                onAppendInspectionAttachments={handleAppendInspectionAttachments}
                onRequestInspectionAttachment={handleRequestInspectionAttachment}
                onRequestInspectionRevision={handleRequestInspectionRevision}
                onOfficeVerifyInspection={handleOfficeVerifyInspection}
                onApproveInspection={handleApproveInspection}
                onMarkDefectInspection={handleMarkDefectInspection}
                onOpenIpcFromInspection={handleOpenIpcFromInspection}
                onDeleteInspection={handleDeleteInspection}
                externalDocId={externalDocTarget.docId}
                externalDocSignal={externalDocTarget.signal}
              />
            )}

            {activeSection === 'ipc_payments' && role !== 'site' && (
              <IpcPaymentModule
                project={activeProject}
                role={role}
                isReadOnly={isProjectClosed}
                subcontracts={projectSubcontracts}
                siteInspections={projectInspections}
                deductionDocs={projectDeducts}
                deliveryOrders={projectDos}
                materialIssues={projectIssues}
                partners={projectPartners}
                ipcDocs={projectIpcDocs}
                retentionEntries={projectRetentionEntries}
                onSaveIpcDoc={handleSaveIpcDoc}
                onUpdateIpcDoc={handleUpdateIpcDoc}
                onApproveIpcDoc={handleApproveIpcDoc}
                onRequestIpcRevision={handleRequestIpcRevision}
                onDeleteIpcDoc={handleDeleteIpcDoc}
                onSaveDeductDoc={handleSaveDeductDoc}
                onAddContractAuthorizedPayee={handleAddContractAuthorizedPayee}
                onGoToFinance={onOpenFinance}
                prefillInspectionId={prefillIpcTarget.inspectionId}
                prefillExistingIpcId={prefillIpcTarget.existingIpcId}
                prefillSignal={prefillIpcTarget.signal}
                onConsumePrefill={() => setPrefillIpcTarget({ signal: 0 })}
              />
            )}

            {activeSection === 'prices' && role !== 'site' && (
              <PriceCatalogModule
                projectId={activeProject.id}
                role={role}
                isReadOnly={isProjectClosed}
                partners={projectPartners}
                onQuickAddPartner={handleAddPartner}
                concretePrices={projectConcretePrices}
                contractorPrices={projectContractorPrices}
                freightPrices={projectFreightPrices}
                stonePrices={projectStonePrices}
                onAddConcretePrice={handleAddConcretePrice}
                onAddContractorPrice={handleAddContractorPrice}
                onAddFreightPrice={handleAddFreightPrice}
                onAddStonePrice={handleAddStonePrice}
                onImportConcretePrices={handleImportConcretePrices}
                onImportContractorPrices={handleImportContractorPrices}
                onImportFreightPrices={handleImportFreightPrices}
                onImportStonePrices={handleImportStonePrices}
              />
            )}
          </div>
        </main>
      </div>
      </div>

      {/* Floating Non-Shifting Notice Toast */}
      {guardNotice && (
        <div className="fixed bottom-4 right-4 z-50 max-w-md bg-white text-slate-900 border border-amber-300 rounded-lg shadow-lg px-4 py-3 text-xs flex items-center gap-3">
          <span className="leading-relaxed">{guardNotice}</span>
          <button
            type="button"
            onClick={() => setGuardNotice('')}
            className="p-1 text-slate-400 hover:text-slate-800 rounded shrink-0"
            aria-label="ปิดข้อความแจ้งเตือน"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <QuickJumpModal
        open={quickJumpOpen}
        onClose={() => setQuickJumpOpen(false)}
        workspaceMode={workspaceMode === 'procurement' ? 'procurement' : 'project'}
        role={role}
        activeProject={activeProject}
        allProjects={workspace.projects}
        deliveryOrders={projectDos}
        purchaseOrders={projectPos}
        purchaseRequisitions={projectPrs}
        billingDocs={projectBills}
        deductionDocs={projectDeducts}
        ipcDocs={projectIpcDocs}
        onSelectSection={(sec, subTab) => handleNavigateSection(sec, subTab || 'do')}
        onSelectProject={handleSelectProject}
        onBackToHub={handleBackToHub}
      />

    </div>
    </DocAttachmentProvider>
    </CompanyMasterProvider>
  );
}
