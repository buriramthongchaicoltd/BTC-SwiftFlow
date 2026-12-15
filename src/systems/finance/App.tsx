import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { DOCUMENT_LABELS } from '../../documentTerminology';
import { BillingHandoffSnapshot, IpcHandoffSnapshot } from '../../integrations/billingToDisbursement';
import { Transaction, TodoTask, ViewTab, Disbursement, UserRole } from './types';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { DashboardView } from './components/DashboardView';
import { DisbursementsView } from './components/DisbursementsView';
import { PaymentView } from './components/PaymentView';
import { TransactionsView } from './components/TransactionsView';
import { ProjectsView } from './components/ProjectsView';
import { AccountsView } from './components/AccountsView';
import { TaxSummaryView } from './components/TaxSummaryView';
import { ReportsView, ReportSubTab } from './components/ReportsView';
import { TodoistView } from './components/TodoistView';
import { NewTransactionModal } from './components/NewTransactionModal';
import { NewDisbursementModal } from './components/NewDisbursementModal';
import { RecordPaymentModal } from './components/RecordPaymentModal';
import { DisbursementDetailModal } from './components/DisbursementDetailModal';
import { ReviewApprovalModal } from './components/ReviewApprovalModal';
import { PaperApprovalSubmission } from './components/PaperApprovalModal';
import { AIAssistantModal } from './components/AIAssistantModal';
import { AIAnalysisView } from './components/AIAnalysisView';
import { CSVImportModal, ImportTarget } from './components/CSVImportModal';
import { TransactionCSVExportModal } from './components/TransactionCSVExportModal';
import { cleanupOrphanedDriveAttachments, deleteFileFromDrive } from './services/googleDriveService';
import { extractDriveFileId } from './utils/imageUtils';
import { TrashAndAuditModal } from './components/TrashAndAuditModal';
import { logoutUser, hasTabPermission, hydrateUsersFromIndexedDb, syncUsersFromWorkspace, resetUsersToSingleAdmin, saveStoredUsers, setCurrentUser as setStoredCurrentUser, resetUserServiceRuntime } from './services/userService';
import { getMasterDataStore, hydrateMasterDataFromIndexedDb, resetMasterDataRuntime, saveMasterDataStore, syncMasterDataFromWorkspace, useMasterData } from './services/masterDataService';
import { AppUser } from './types';
import { UpsertResult, parseThaiDate } from './utils/csvParser';
import { exportTransactionsToCSV, calculateFinancialSummary, compareDisbursementsDesc, compareTransactionsDesc, formatDisbursementItemsSummary, mapDisbursementToAccountingCategory, STANDARD_EXPENSE_CATEGORIES } from './utils/accounting';
import {
  computeDocumentSha256,
  generateCombinedPVNumber,
  generateRVNumber,
  generateSequentialDbmNo,
  generateTRNumber,
  generateWhtCertNumber,
  stripActingSuffix
} from './utils/paymentUtils';
import {
  AtomicRecordOperation,
  btcFlowWorkspace,
  disbursementToUnifiedRecord,
  extractFiscalYearFromDate,
  formatThaiDateDisplay,
  flowCache,
  getSavedWorkspaceConfig,
  hasEnvWorkspaceConfig,
  isDemoModeSession,
  isWorkspaceReady,
  setDemoModeSession,
  transactionToUnifiedRecord
} from './services/btcFlowWorkspaceService';
import { createDemoDataset } from './services/demoModeService';
import { computeAllPlanSummaries, isActiveDirectGlForPlan } from './utils/planForecastUtils';
import {
  BILLING_HANDOFF_EVENT,
  getAllProcurementHandoffs,
  getBillingHandoffDbmPrefill,
  getIpcHandoffDbmPrefill,
  getPendingProcurementHandoffs,
  markProcurementHandoffLinked,
  mergeBillingHandoffMasterData,
  type ProcurementHandoffSnapshot
} from '../../integrations/billingToDisbursement';
import {
  FUEL_HANDOFF_EVENT,
  getAllFuelHandoffs,
  getFuelHandoffDbmPrefill,
  getPendingFuelHandoffs,
  markFuelHandoffLinked,
  mergeFuelHandoffMasterData,
  type FuelHandoffSnapshot,
} from '../../integrations/fuelToFinance';
import {
  buildSourceNavIntentForDbm,
  consumeCrossSystemNavigation,
  CROSS_SYSTEM_NAVIGATE_EVENT,
  handleDbmDeletedOrVoidedInSources,
  peekCrossSystemNavigation,
  reconcileCrossLinksWithDisbursements,
  requestCrossSystemNavigation,
  syncDbmLifecycleToSources,
  type CrossSystemNavIntent,
} from '../../integrations/crossSystemWorkflow';
import { AlertTriangle, ArrowRight, CheckCircle2, Database, FileText, Info, Loader2, LogOut, ShieldAlert } from 'lucide-react';
import { DatabaseSuggestionsProvider } from './context/DatabaseSuggestionsContext';

const LOCAL_OPERATOR: AppUser = {
  id: 'local-operator',
  username: 'local',
  name: 'ผู้ใช้งานในเครื่อง',
  roleTitle: 'ผู้ใช้งานในเครื่อง',
  department: 'องค์กร',
  role: 'admin',
  isActive: true,
  approvalStatus: 'approved',
  createdAt: '2025-01-01T00:00:00.000Z'
};

export default function App({ startInDemoMode = false }: { startInDemoMode?: boolean } = {}) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [disbursements, setDisbursements] = useState<Disbursement[]>([]);
  const [todoTasks, setTodoTasks] = useState<TodoTask[]>([]);
  const masterData = useMasterData();

  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);
  const [dbErrorMessage, setDbErrorMessage] = useState<string | null>(null);
  const [progressiveSyncStatus, setProgressiveSyncStatus] = useState<string | null>(null);

  useEffect(() => {
    // Purge legacy unused storage/seed keys from localStorage
    if (typeof window !== 'undefined') {
      localStorage.removeItem('btc_supabase_custom_credentials');
      localStorage.removeItem('btc_group_accounts_seeded_v1');
      localStorage.removeItem('btc_jv_tax_seeded_v2');
      localStorage.removeItem('btc_google_master_cache');
    }
  }, []);

  // Navigation and UI state
  const [currentTab, setCurrentTab] = useState<ViewTab>('dashboard');
  const [reportSubTab, setReportSubTab] = useState<ReportSubTab>('pl');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string>('all');
  const [txSearchFilter, setTxSearchFilter] = useState<string>('');
  
  // Modals & Inline Form Guard (GL Transactions)
  const [isNewTxModalOpen, setIsNewTxModalOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [newTxInitialType, setNewTxInitialType] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [newTxInitialCompany, setNewTxInitialCompany] = useState<string | undefined>(undefined);
  const [newTxInitialAccount, setNewTxInitialAccount] = useState<string | undefined>(undefined);
  const [newTxInitialDescription, setNewTxInitialDescription] = useState<string | undefined>(undefined);
  const [newTxInitialAmount, setNewTxInitialAmount] = useState<number | undefined>(undefined);
  const [newTxInitialDate, setNewTxInitialDate] = useState<string | undefined>(undefined);
  const [newTxInitialPlanTaskId, setNewTxInitialPlanTaskId] = useState<string | undefined>(undefined);
  const [isTxFormDirty, setIsTxFormDirty] = useState(false);

  const resetNewTxInitials = () => {
    setNewTxInitialCompany(undefined);
    setNewTxInitialAccount(undefined);
    setNewTxInitialDescription(undefined);
    setNewTxInitialAmount(undefined);
    setNewTxInitialDate(undefined);
    setNewTxInitialPlanTaskId(undefined);
  };

  const handleOpenNewTx = (
    type: 'expense' | 'income' | 'transfer' = 'expense',
    initialCompany?: string,
    initialAccount?: string,
    initialDescription?: string,
    initialAmount?: number,
    initialDate?: string,
    initialPlanTaskId?: string
  ) => {
    setEditingTransaction(null);
    setNewTxInitialType(type);
    setNewTxInitialCompany(initialCompany);
    setNewTxInitialAccount(initialAccount);
    setNewTxInitialDescription(initialDescription);
    setNewTxInitialAmount(initialAmount);
    setNewTxInitialDate(initialDate);
    setNewTxInitialPlanTaskId(initialPlanTaskId);
    setIsTxFormDirty(false);
    setIsNewTxModalOpen(true);
  };
  
  // Disbursement Modals & Inline Form Guard
  const [isNewDisbursementModalOpen, setIsNewDisbursementModalOpen] = useState(false);
  const [editingDisbursement, setEditingDisbursement] = useState<Disbursement | null>(null);
  const [preselectedPlanTask, setPreselectedPlanTask] = useState<TodoTask | null>(null);
  const [newDisbursementInitialData, setNewDisbursementInitialData] = useState<Partial<Disbursement> | null>(null);
  const [dbmFormOriginTab, setDbmFormOriginTab] = useState<ViewTab | null>(null);
  const [isDisbursementFormDirty, setIsDisbursementFormDirty] = useState(false);
  const [pendingTabExit, setPendingTabExit] = useState<ViewTab | null>(null);
  const [approvalsPresetFilter, setApprovalsPresetFilter] = useState<'all' | 'pending_review'>('all');
  const [pendingProcurementHandoffs, setPendingProcurementHandoffs] = useState<ProcurementHandoffSnapshot[]>([]);
  const [pendingFuelHandoffs, setPendingFuelHandoffs] = useState<FuelHandoffSnapshot[]>([]);
  const [showAllFuelHandoffs, setShowAllFuelHandoffs] = useState(false);
  const [showAllProcurementHandoffs, setShowAllProcurementHandoffs] = useState(false);
  const [showHandoffQueue, setShowHandoffQueue] = useState(true);
  const [workspaceHydrated, setWorkspaceHydrated] = useState(false);

  const getReturnTabLabel = (tab: ViewTab | null): string => {
    switch (tab) {
      case 'todoist':
        return 'กลับหน้าแผนรายจ่าย & รายรับ';
      case 'pending_approvals':
        return 'กลับหน้าอนุมัติ & กำหนดจ่าย';
      case 'disbursements':
        return 'กลับหน้ารายการ DBM';
      case 'transactions':
        return 'กลับหน้าสมุดบัญชี (GL)';
      case 'accounts':
        return 'กลับหน้าบัญชี & ชนสเตทเมนต์';
      case 'payment':
        return 'กลับหน้าบันทึกจ่ายเงิน';
      case 'tax_summary':
        return 'กลับหน้าสรุปภาษี';
      case 'projects':
        return 'กลับหน้าโครงการ';
      case 'reports':
        return 'กลับหน้ารายงาน';
      case 'dashboard':
        return 'กลับหน้าแดชบอร์ด';
      default:
        return 'กลับหน้ารายการ';
    }
  };

  const closeDbmInlineForm = () => {
    setIsNewDisbursementModalOpen(false);
    setEditingDisbursement(null);
    setPreselectedPlanTask(null);
    setNewDisbursementInitialData(null);
    setIsDisbursementFormDirty(false);
    if (dbmFormOriginTab) {
      setCurrentTab(dbmFormOriginTab);
    }
    setDbmFormOriginTab(null);
  };

  const handleOpenNewDbmFromPlan = (task: TodoTask) => {
    setEditingDisbursement(null);
    setPreselectedPlanTask(task);
    setNewDisbursementInitialData(null);
    setDbmFormOriginTab(currentTab);
    setIsDisbursementFormDirty(false);
    setIsNewDisbursementModalOpen(true);
  };

  const handleOpenProcurementHandoff = (handoff: ProcurementHandoffSnapshot) => {
    if (isNewTxModalOpen && isTxFormDirty) {
      showToast('กรุณาบันทึกหรือปิดรายการรับ-จ่ายที่กำลังแก้ไขก่อนเปิดร่าง DBM', 'info');
      return;
    }

    try {
      const masterStore = getMasterDataStore();
      const mergedMasterData = mergeBillingHandoffMasterData(handoff, masterStore);
      saveMasterDataStore({
        ...masterStore,
        companies: mergedMasterData.companies,
        projects: mergedMasterData.projects,
        payees: mergedMasterData.payees
      });

      setEditingDisbursement(null);
      setPreselectedPlanTask(null);
      setNewDisbursementInitialData({
        ...(handoff.sourceType === 'ipc'
          ? getIpcHandoffDbmPrefill(handoff as IpcHandoffSnapshot)
          : getBillingHandoffDbmPrefill(handoff as BillingHandoffSnapshot)),
        company: mergedMasterData.companyCode
      });
      setDbmFormOriginTab(currentTab);
      setIsDisbursementFormDirty(false);
      handleNavigateTab('disbursements');
      setIsNewDisbursementModalOpen(true);
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ';
      showToast(`เปิดร่าง DBM จากเอกสารจัดซื้อไม่สำเร็จ: ${detail}`, 'error');
    }
  };

  const handleOpenFuelHandoff = (handoff: FuelHandoffSnapshot) => {
    if (isNewTxModalOpen && isTxFormDirty) {
      showToast('กรุณาบันทึกหรือปิดรายการรับ-จ่ายที่กำลังแก้ไขก่อนเปิดร่าง DBM', 'info');
      return;
    }

    try {
      const masterStore = getMasterDataStore();
      const mergedMasterData = mergeFuelHandoffMasterData(handoff, masterStore);
      saveMasterDataStore({
        ...masterStore,
        companies: mergedMasterData.companies,
        projects: mergedMasterData.projects,
        payees: mergedMasterData.payees,
      });

      setEditingDisbursement(null);
      setPreselectedPlanTask(null);
      setNewDisbursementInitialData({
        ...getFuelHandoffDbmPrefill(handoff),
        company: mergedMasterData.companyCode,
      });
      setDbmFormOriginTab(currentTab);
      setIsDisbursementFormDirty(false);
      handleNavigateTab('disbursements');
      setIsNewDisbursementModalOpen(true);
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ';
      showToast(`เปิดร่าง DBM จากน้ำมันไม่สำเร็จ: ${detail}`, 'error');
    }
  };

  useEffect(() => {
    if (!pendingTabExit) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPendingTabExit(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingTabExit]);

  const [selectedDisbursement, setSelectedDisbursement] = useState<Disbursement | null>(null);
  const [isDisbursementDetailOpen, setIsDisbursementDetailOpen] = useState(false);
  const [isRecordTransferModalOpen, setIsRecordTransferModalOpen] = useState(false);
  const [transferDisbursement, setTransferDisbursement] = useState<Disbursement | null>(null);
  const [reviewingDisbursement, setReviewingDisbursement] = useState<Disbursement | null>(null);

  const handleNavigateTab = (nextTab: ViewTab) => {
    if (isNewDisbursementModalOpen) {
      if (isDisbursementFormDirty) {
        setPendingTabExit(nextTab);
        return;
      }
      setIsNewDisbursementModalOpen(false);
      setEditingDisbursement(null);
      setPreselectedPlanTask(null);
      setNewDisbursementInitialData(null);
      setDbmFormOriginTab(null);
      setIsDisbursementFormDirty(false);
    }
    if (isNewTxModalOpen) {
      if (isTxFormDirty) {
        setPendingTabExit(nextTab);
        return;
      }
      setIsNewTxModalOpen(false);
      setEditingTransaction(null);
      resetNewTxInitials();
      setIsTxFormDirty(false);
    }
    if (nextTab === 'pending_approvals') {
      setApprovalsPresetFilter('all');
    }
    setCurrentTab(nextTab);
  };

  const [isAIModalOpen, setIsAIModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importTarget, setImportTarget] = useState<ImportTarget>('auto');
  const [txExportModal, setTxExportModal] = useState<{
    open: boolean;
    scopedTransactions?: Transaction[];
    filenameSuffix?: string;
  }>({ open: false });
  const [trashAuditModal, setTrashAuditModal] = useState<{ open: boolean; tab: 'trash' | 'audit' }>({
    open: false,
    tab: 'trash'
  });

  // Authentication & Role-Based Access Control (RBAC)
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => isDemoModeSession());
  const startDemoModeOnMountRef = useRef(startInDemoMode);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(LOCAL_OPERATOR);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(true);
  const [pendingUsersCount, setPendingUsersCount] = useState<number>(0);

  const [userRole, setUserRole] = useState<UserRole>('admin');

  // Toast notification (supports success / error / info variants)
  const [toastState, setToastState] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const toastTimeoutRef = useRef<any>(null);

  const showToast = useCallback((msg: string, type: 'success' | 'error' | 'info' = 'success') => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastState({ message: msg, type });
    toastTimeoutRef.current = setTimeout(() => {
      setToastState(null);
    }, type === 'error' ? 5000 : 3500);
  }, []);

  const refreshPendingProcurementHandoffs = useCallback(() => {
    try {
      setPendingProcurementHandoffs(
        getPendingProcurementHandoffs(isDemoMode ? 'sandbox' : 'live')
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ';
      showToast(`อ่านคิวเอกสารที่ส่งต่อจากจัดซื้อไม่สำเร็จ: ${detail}`, 'error');
    }
  }, [isDemoMode, showToast]);

  const refreshPendingFuelHandoffs = useCallback(() => {
    try {
      setPendingFuelHandoffs(getPendingFuelHandoffs());
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ';
      showToast(`อ่านคิวเอกสารที่ส่งต่อจากน้ำมันไม่สำเร็จ: ${detail}`, 'error');
    }
  }, [showToast]);

  useEffect(() => {
    refreshPendingProcurementHandoffs();
    refreshPendingFuelHandoffs();
    window.addEventListener(BILLING_HANDOFF_EVENT, refreshPendingProcurementHandoffs);
    window.addEventListener(FUEL_HANDOFF_EVENT, refreshPendingFuelHandoffs);
    return () => {
      window.removeEventListener(BILLING_HANDOFF_EVENT, refreshPendingProcurementHandoffs);
      window.removeEventListener(FUEL_HANDOFF_EVENT, refreshPendingFuelHandoffs);
    };
  }, [refreshPendingProcurementHandoffs, refreshPendingFuelHandoffs]);

  const handleGoToSource = useCallback((dbm: Disbursement) => {
    const intent = buildSourceNavIntentForDbm(dbm, isDemoMode ? 'sandbox' : 'live');
    if (!intent) {
      showToast('ไม่พบเอกสารต้นทางที่เชื่อมโยงกับใบตั้งเบิกนี้', 'info');
      return;
    }
    requestCrossSystemNavigation(intent);
  }, [isDemoMode, showToast]);

  const processCrossSystemFinanceNav = useCallback(
    (intent: (CrossSystemNavIntent & { nonce?: number }) | null) => {
      if (!intent || intent.targetWorkspace !== 'finance') return;

      const mode = isDemoMode ? 'sandbox' : 'live';
      const findDbmByHandoff = (handoffId?: string) => {
        if (!handoffId) return undefined;
        if (handoffId.startsWith('billing:')) {
          const id = handoffId.slice('billing:'.length);
          return disbursements.find((d) => d.procurementBillingSourceId === id && d.status !== 'cancelled');
        }
        if (handoffId.startsWith('ipc:')) {
          const id = handoffId.slice('ipc:'.length);
          return disbursements.find((d) => d.procurementIpcSourceId === id && d.status !== 'cancelled');
        }
        if (handoffId.startsWith('fuel:')) {
          const id = handoffId.slice('fuel:'.length);
          return disbursements.find((d) => d.fuelSourceId === id && d.status !== 'cancelled');
        }
        return undefined;
      };

      const targetDbm =
        (intent.dbmId ? disbursements.find((d) => d.id === intent.dbmId) : undefined) ||
        findDbmByHandoff(intent.handoffId);

      if (targetDbm) {
        consumeCrossSystemNavigation('finance', intent.nonce);
        handleNavigateTab('disbursements');
        setSelectedDisbursement(targetDbm);
        setIsDisbursementDetailOpen(true);
        return;
      }

      if (intent.handoffId) {
        if (intent.handoffId.startsWith('billing:') || intent.handoffId.startsWith('ipc:')) {
          const snap = getAllProcurementHandoffs(mode).find((h) => h.id === intent.handoffId);
          if (snap) {
            consumeCrossSystemNavigation('finance', intent.nonce);
            handleOpenProcurementHandoff(snap);
            return;
          }
        } else if (intent.handoffId.startsWith('fuel:')) {
          const snap = getAllFuelHandoffs().find((h) => h.id === intent.handoffId);
          if (snap) {
            consumeCrossSystemNavigation('finance', intent.nonce);
            handleOpenFuelHandoff(snap);
            return;
          }
        }
      }

      if (intent.tab) {
        consumeCrossSystemNavigation('finance', intent.nonce);
        handleNavigateTab(intent.tab);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [disbursements, isDemoMode, currentTab, isNewTxModalOpen, isTxFormDirty]
  );

  useEffect(() => {
    if (!workspaceHydrated) return;
    reconcileCrossLinksWithDisbursements(disbursements, { isDemoMode });
    const pending = peekCrossSystemNavigation('finance');
    if (pending) {
      processCrossSystemFinanceNav(pending);
    }
  }, [workspaceHydrated, disbursements, isDemoMode, processCrossSystemFinanceNav]);

  useEffect(() => {
    const onCrossNavigate = (event: Event) => {
      const detail = (event as CustomEvent<CrossSystemNavIntent & { nonce?: number }>).detail;
      if (detail?.targetWorkspace === 'finance' && workspaceHydrated) {
        processCrossSystemFinanceNav(detail);
      }
    };
    window.addEventListener(CROSS_SYSTEM_NAVIGATE_EVENT, onCrossNavigate);
    return () => window.removeEventListener(CROSS_SYSTEM_NAVIGATE_EVENT, onCrossNavigate);
  }, [workspaceHydrated, processCrossSystemFinanceNav]);

  const handleRoleChange = (newRole: UserRole) => {
    setUserRole(newRole);
    if (!isDemoModeSession()) {
      localStorage.setItem('btc_user_role', newRole);
    }
    if (currentUser) {
      const updatedUser: AppUser = {
        ...currentUser,
        role: newRole === 'admin' ? 'admin' : newRole === 'manager' ? 'manager' : 'user'
      };
      setCurrentUser(updatedUser);
    }
    showToast(
      newRole === 'admin' 
        ? '👑 เข้าสู่โหมด Admin: สิทธิ์เต็มรูปแบบ 100%' 
        : newRole === 'manager' || newRole === 'executive'
          ? '💼 เข้าสู่โหมด Manager: สิทธิ์ผู้บริหารและอนุมัติเอกสาร'
          : '🔒 สลับเข้าสู่โหมด User: ซ่อนยอดเงินและบัญชีธนาคารแล้ว'
    );
  };

  const enterDemoMode = useCallback((options?: { silentToast?: boolean }) => {
    if (hasEnvWorkspaceConfig()) return;
    setDemoModeSession(true);
    setIsDemoMode(true);
    const dataset = createDemoDataset();
    saveStoredUsers(dataset.users);
    setStoredCurrentUser(dataset.adminUser);
    saveMasterDataStore(dataset.masterData);
    setTransactions([...dataset.transactions].sort(compareTransactionsDesc));
    setDisbursements([...dataset.disbursements].sort(compareDisbursementsDesc));
    setTodoTasks(dataset.todoTasks);
    setSelectedProjectFilter('all');
    setTxSearchFilter('');
    setDbErrorMessage(null);
    setCurrentUser(dataset.adminUser);
    setUserRole('admin');
    setIsLoggedIn(true);
    setCurrentTab('dashboard');
    setPendingUsersCount(0);
    setWorkspaceHydrated(true);
    if (!options?.silentToast) {
      showToast('เข้าสู่โหมดทดลองใช้งาน (Demo Sample Data) เรียบร้อยแล้ว', 'info');
    }
  }, [showToast]);

  const exitDemoModeToRealLogin = useCallback(async (options?: { connectedWorkspace?: boolean }) => {
    setIsNewDisbursementModalOpen(false);
    setEditingDisbursement(null);
    setPreselectedPlanTask(null);
    setNewDisbursementInitialData(null);
    setDbmFormOriginTab(null);
    setIsDisbursementFormDirty(false);
    setIsNewTxModalOpen(false);
    setEditingTransaction(null);
    resetNewTxInitials();
    setIsTxFormDirty(false);
    setPendingTabExit(null);

    setDemoModeSession(false);
    setIsDemoMode(false);
    await flowCache.clearAll();
    btcFlowWorkspace.resetRuntimeCaches();
    resetMasterDataRuntime();
    resetUserServiceRuntime();

    setTransactions([]);
    setDisbursements([]);
    setTodoTasks([]);
    setSelectedProjectFilter('all');
    setTxSearchFilter('');
    setDbErrorMessage(null);
    setCurrentUser(null);
    setIsLoggedIn(false);
    setPendingUsersCount(0);
    setCurrentTab('dashboard');

    const ready = options?.connectedWorkspace || (await isWorkspaceReady());
    if (ready) {
      await Promise.all([
        syncUsersFromWorkspace().catch(() => []),
        syncMasterDataFromWorkspace().catch(() => null)
      ]);
      showToast('ล้างข้อมูล Demo ทั้งหมดแล้ว กรุณาเข้าสู่ระบบด้วยบัญชีบริษัท', 'success');
    } else {
      showToast('ออกจากโหมดทดลองใช้งานและล้างข้อมูลตัวอย่างเรียบร้อยแล้ว', 'info');
    }
  }, [showToast]);

  const handleLogout = () => {
    if (isDemoMode || isDemoModeSession()) {
      void exitDemoModeToRealLogin();
      return;
    }
    logoutUser();
    setIsNewDisbursementModalOpen(false);
    setEditingDisbursement(null);
    setPreselectedPlanTask(null);
    setNewDisbursementInitialData(null);
    setDbmFormOriginTab(null);
    setIsDisbursementFormDirty(false);
    setIsNewTxModalOpen(false);
    setEditingTransaction(null);
    setNewTxInitialCompany(undefined);
    setIsTxFormDirty(false);
    setPendingTabExit(null);
    setCurrentUser(null);
    setIsLoggedIn(false);
    showToast('ออกจากระบบเรียบร้อยแล้ว');
  };

  const hasHydratedLocalRef = useRef(false);
  const lastBackgroundSyncAtRef = useRef<number>(0);

  // Load yearly records from the local IndexedDB cache without bloating localStorage.
  const loadAllData = useCallback(async (options?: { forceFullSync?: boolean; silent?: boolean }) => {
    if (isDemoModeSession()) {
      return;
    }
    const isSilent = Boolean(options?.silent);
    if (!isSilent) {
      setIsLoadingData(true);
      setDbErrorMessage(null);
    }

    try {
      // One-time cleanup & migration of legacy btc_local_* keys from localStorage -> IndexedDB
      if (!hasHydratedLocalRef.current && typeof window !== 'undefined') {
        const legacyTx = localStorage.getItem('btc_local_transactions_v1');
        const legacyDbm = localStorage.getItem('btc_local_disbursements_v1');
        const legacyTasks = localStorage.getItem('btc_local_todo_tasks_v1');

        const existingIdbRecords = await flowCache.getAllCachedYears();
        if (existingIdbRecords.length === 0) {
          if (legacyTx) {
            try { setTransactions(JSON.parse(legacyTx)); } catch { /* ignore */ }
          }
          if (legacyDbm) {
            try { setDisbursements(JSON.parse(legacyDbm)); } catch { /* ignore */ }
          }
        }
        if (legacyTasks) {
          try {
            const parsedTasks = JSON.parse(legacyTasks);
            if (Array.isArray(parsedTasks) && parsedTasks.length > 0) {
              const idbTasks = await flowCache.getCollection<TodoTask[]>('todo_tasks');
              if (!idbTasks || idbTasks.length === 0) {
                await flowCache.setCollection('todo_tasks', parsedTasks);
              }
            }
          } catch { /* ignore */ }
        }
        localStorage.removeItem('btc_local_transactions_v1');
        localStorage.removeItem('btc_local_disbursements_v1');
        localStorage.removeItem('btc_local_todo_tasks_v1');
      }

      const [, , cachedTasks] = await Promise.all([
        hydrateMasterDataFromIndexedDb(),
        hydrateUsersFromIndexedDb(),
        flowCache.getCollection<TodoTask[]>('todo_tasks')
      ]);
      if (Array.isArray(cachedTasks)) {
        setTodoTasks(cachedTasks);
      }
    } catch (err) {
      console.error('Failed to hydrate IndexedDB caches:', err);
    }
    hasHydratedLocalRef.current = true;

    const ready = await isWorkspaceReady();

    try {
      await btcFlowWorkspace.loadUnifiedWorkspaceProgressive(
        (data, meta) => {
          if (ready || data.transactions.length > 0 || meta.loadedYears.length > 0 || meta.isComplete) {
            setTransactions([...data.transactions].sort(compareTransactionsDesc));
            setDisbursements([...data.disbursements].sort(compareDisbursementsDesc));
          }
          if (!isSilent && meta.loadedYears.length > 0 && !meta.isComplete) {
            setProgressiveSyncStatus(`โหลดปี ${meta.loadedYears.join(', ')} แล้ว กำลังดึงปีก่อนหน้าในพื้นหลัง...`);
          } else {
            setProgressiveSyncStatus(null);
          }
        },
        { forceFullSync: options?.forceFullSync }
      );

      if (ready) {
        const [taskData, syncedUsers] = await Promise.all([
          btcFlowWorkspace.fetchTodoTasks(),
          syncUsersFromWorkspace(),
          syncMasterDataFromWorkspace()
        ]);
        setTodoTasks(taskData);
        setPendingUsersCount(syncedUsers.filter(u => u.approvalStatus === 'pending').length);
        lastBackgroundSyncAtRef.current = Date.now();
      }
    } catch (err: any) {
      console.error('Error loading local workspace data:', err);
      if (!isSilent) {
        setDbErrorMessage(err?.message || 'ไม่สามารถโหลดข้อมูลในเครื่องได้');
      }
    } finally {
      setWorkspaceHydrated(true);
      if (!isSilent) {
        setIsLoadingData(false);
      }
    }
  }, []);

  useEffect(() => {
    if (startDemoModeOnMountRef.current) {
      startDemoModeOnMountRef.current = false;
      if (!isDemoModeSession()) {
        enterDemoMode();
        return;
      }
    }
    if (isDemoModeSession()) {
      enterDemoMode({ silentToast: true });
      return;
    }
    loadAllData();
  }, [enterDemoMode, loadAllData]);

  // Persist TodoTasks in IndexedDB without blocking or bloating localStorage
  useEffect(() => {
    if (!hasHydratedLocalRef.current || isDemoModeSession()) return;
    void flowCache.setCollection('todo_tasks', todoTasks).catch((err) => {
      console.error('Failed to persist todoTasks to IndexedDB:', err);
    });
  }, [todoTasks]);

  const handleWorkspaceSyncError = useCallback((err: any, fallbackPrefix: string) => {
    const msg = err?.message || 'บันทึกข้อมูลไม่สำเร็จ';
    if (msg.includes('RECORD_VERSION_CONFLICT') || msg.toLowerCase().includes('conflict')) {
      showToast('ข้อมูลรายการนี้ถูกแก้ไขก่อนหน้า ระบบกำลังรีเฟรชข้อมูลล่าสุดให้...', 'info');
      void loadAllData({ silent: false });
      return;
    }
    showToast(`${fallbackPrefix} (${msg})`, 'error');
  }, [loadAllData, showToast]);

  // Keep flags in a ref so throttled visibility/focus listener doesn't re-bind on every modal open
  // Auto-sync all paid disbursements into the General Ledger (GL) automatically.
  // Completely eliminates the need for users to manually click any sync button.
  useEffect(() => {
    setTransactions(prevTransactions => {
      const unlinkedPaid = disbursements.filter(dbm => {
        if (dbm.status !== 'paid') return false;
        const amount = dbm.transferAmount || dbm.totalAmount;
        if (!amount || amount <= 0) return false;
        
        const alreadyInLedger = prevTransactions.some(t => 
          !t.reversedFromId &&
          t.id !== `tx_fee_${dbm.id}` &&
          ((t.disbursementId && t.disbursementId === dbm.id) ||
            (t.pvNo && dbm.pvNo && t.pvNo === dbm.pvNo) ||
            (t.docNo && t.docNo !== '-' && ((dbm.pvNo && t.docNo === dbm.pvNo) || (dbm.dbmNo && t.docNo === dbm.dbmNo))) ||
            (t.description && ((dbm.dbmNo && t.description.includes(dbm.dbmNo)) || (dbm.pvNo && t.description.includes(dbm.pvNo)))))
        );
        return !alreadyInLedger;
      });

      const unlinkedFees = disbursements.filter(dbm => {
        if (dbm.status !== 'paid' || !dbm.fee || dbm.fee <= 0) return false;
        return !prevTransactions.some(t => t.id === `tx_fee_${dbm.id}`);
      });

      if (unlinkedPaid.length === 0 && unlinkedFees.length === 0) return prevTransactions;

      const newTxs: Transaction[] = [];
      const todayThai = `${new Date().getDate()}/${new Date().getMonth() + 1}/${new Date().getFullYear() + 543}`;

      unlinkedPaid.forEach(dbm => {
        const expressPvNo = (dbm.pvNo || '').trim();
        const primaryDocNo = expressPvNo || dbm.dbmNo || '-';
        const payDateDisplay = dbm.paymentDate || dbm.entryDate || todayThai;
        const parsedPayDate = parseThaiDate(payDateDisplay);
        newTxs.push({
          id: `tx_pv_${dbm.id}`,
          company: dbm.company || '',
          date: payDateDisplay,
          isoDate: parsedPayDate.isoDate || new Date().toISOString().slice(0, 10),
          docNo: primaryDocNo,
          description: `[${primaryDocNo}] ${formatDisbursementItemsSummary(dbm, 2)} - ${dbm.payeeName || 'ผู้รับเงิน'}`,
          category: mapDisbursementToAccountingCategory(dbm.expenseType, `${formatDisbursementItemsSummary(dbm, 3)} ${dbm.payeeName}`),
          account: dbm.payerAccount || '',
          project: dbm.project || '',
          debit: 0,
          credit: dbm.transferAmount || dbm.totalAmount,
          remarks: `${expressPvNo ? `PV Express: ${expressPvNo} | ` : ''}ใบขอเบิก ${dbm.dbmNo || '-'} | เช็ค/Ref: ${dbm.chequeNo || '-'} | จ่ายให้: ${dbm.payeeName} ${dbm.documentLink ? `| แนบ: ${dbm.documentLink}` : ''}`,
          status: 'pending', // Pending Bank Statement Reconciliation
          sourceType: 'pv',
          disbursementId: dbm.id,
          pvNo: expressPvNo || undefined,
          dbmNo: dbm.dbmNo,
          refDocNo: dbm.refDocNo,
          payeeName: dbm.payeeName,
          payeeTaxId: dbm.payeeTaxId,
          payeeAddress: dbm.payeeAddress,
          payeeBranch: dbm.payeeBranch,
          payeeEntityType: dbm.payeeEntityType,
          subTotalAmount: dbm.subTotalAmount,
          vatAmount: dbm.vatTotalAmount,
          whtAmount: dbm.taxDeductionTotalAmount,
          retentionAmount: dbm.retentionTotalAmount,
          taxInvoiceType: dbm.taxInvoiceType,
          taxInvoiceNo: dbm.taxInvoiceNo,
          taxInvoiceDate: dbm.taxInvoiceDate,
          whtFormType: dbm.whtFormType,
          whtIncomeType: dbm.whtIncomeType,
          whtBookNo: dbm.whtBookNo,
          whtCertNo: dbm.whtCertNo,
          expressPosted: dbm.expressPosted,
          expressPostedAt: dbm.expressPostedAt,
          paymentSlipUrl: dbm.paymentSlipUrl || dbm.documentLink,
          auditCertificateId: dbm.auditCertificateId,
          auditFingerprint: dbm.auditFingerprint,
          createdAt: new Date().toISOString()
        });
      });

      unlinkedFees.forEach(dbm => {
        const expressPvNo = (dbm.pvNo || '').trim();
        const primaryDocNo = expressPvNo || dbm.dbmNo || '-';
        const payDateDisplay = dbm.paymentDate || dbm.entryDate || todayThai;
        const parsedPayDate = parseThaiDate(payDateDisplay);
        newTxs.push({
          id: `tx_fee_${dbm.id}`,
          company: dbm.company || '',
          date: payDateDisplay,
          isoDate: parsedPayDate.isoDate || new Date().toISOString().slice(0, 10),
          docNo: '-',
          description: `ค่าดำเนินการโอน [${primaryDocNo}] - ${dbm.payeeName || 'ผู้รับเงิน'}`,
          category: 'ค่าธรรมเนียมธนาคารและดอกเบี้ย',
          account: dbm.payerAccount || '',
          project: dbm.project || '',
          debit: 0,
          credit: dbm.fee,
          remarks: `ค่าธรรมเนียมโอนอ้างอิง ${primaryDocNo} (${dbm.dbmNo || '-'})`,
          status: 'pending',
          sourceType: 'pv',
          disbursementId: dbm.id,
          pvNo: expressPvNo || undefined,
          dbmNo: dbm.dbmNo,
          createdAt: new Date().toISOString()
        });
      });

      return [...newTxs, ...prevTransactions].sort(compareTransactionsDesc);
    });
  }, [disbursements]);


  // Compute pending counts (uses computed plan summaries so closed/fully-allocated plans are reflected accurately)
  const pendingTasksCount = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const summaries = computeAllPlanSummaries(todoTasks, disbursements, transactions, todayIso);
    let count = 0;
    todoTasks.forEach(t => {
      const ps = summaries.get(t.id);
      if (ps ? !ps.isEffectivelyCompleted : !t.completed) {
        count += 1;
      }
    });
    return count;
  }, [todoTasks, disbursements, transactions]);

  const pendingApprovalCount = useMemo(() => {
    return disbursements.filter(d => d.status === 'pending_review').length;
  }, [disbursements]);

  const pendingDisbursementsCount = useMemo(() => {
    return disbursements.filter(d => d.status === 'pending' || d.status === 'approved').length;
  }, [disbursements]);

  // Compute net balance
  const financialSummary = useMemo(() => {
    return calculateFinancialSummary(transactions);
  }, [transactions]);

  // Extract lists for dropdown selectors (merged with active Master Data)
  const projectsList = useMemo(() => {
    const pSet = new Set<string>();
    masterData.projects
      .filter(p => p.status === 'active')
      .forEach(p => pSet.add(p.code ? `${p.name} (${p.code})` : p.name));
    transactions.forEach(t => { if (t.project) pSet.add(t.project); });
    disbursements.forEach(d => { if (d.project) pSet.add(d.project); });
    return Array.from(pSet).sort();
  }, [masterData.projects, transactions, disbursements]);

  const accountsList = useMemo(() => {
    const aSet = new Set<string>();
    masterData.bankAccounts
      .filter(b => b.isActive !== false)
      .forEach(b => {
        const label = b.accountName || `${b.bankName} ${b.accountNumber}`.trim();
        if (label) aSet.add(label);
      });
    transactions.forEach(t => { if (t.account) aSet.add(t.account); });
    return Array.from(aSet).sort();
  }, [masterData.bankAccounts, transactions]);

  const companiesList = useMemo(() => {
    const cSet = new Set<string>();
    masterData.companies
      .filter(c => c.isActive !== false)
      .forEach(c => cSet.add(c.name || c.code));
    transactions.forEach(t => { if (t.company) cSet.add(t.company); });
    disbursements.forEach(d => { if (d.company) cSet.add(d.company); });
    return Array.from(cSet);
  }, [masterData.companies, transactions, disbursements]);

  // Auto-sync TodoTask completion when linked DBM / GL documents change
  const syncPlanTasksAfterMutation = async (
    nextDisbursements: Disbursement[],
    nextTransactions: Transaction[],
    affectedPlans: Array<{ taskId?: string; allowReopenIfUnclosed?: boolean }>
  ) => {
    const ruleMap = new Map<string, boolean>();
    affectedPlans.forEach(({ taskId, allowReopenIfUnclosed }) => {
      if (!taskId) return;
      ruleMap.set(taskId, Boolean(ruleMap.get(taskId) || allowReopenIfUnclosed));
    });
    if (ruleMap.size === 0) return;

    const actor = currentUser?.name || 'System';
    const nowIso = new Date().toISOString();
    const updatedTasks: TodoTask[] = [];

    for (const [taskId, allowReopen] of ruleMap.entries()) {
      const existingTask = todoTasks.find(t => t.id === taskId);
      if (!existingTask) continue;

      const closingDbm = nextDisbursements.find(
        d =>
          d.plannedTaskId === taskId &&
          d.planLinkMode === 'close_plan' &&
          d.status !== 'cancelled' &&
          d.status !== 'rejected'
      );
      const closingTx = nextTransactions.find(
        t =>
          t.plannedTaskId === taskId &&
          t.planLinkMode === 'close_plan' &&
          isActiveDirectGlForPlan(t, nextTransactions)
      );
      const hasActiveClosePlan = Boolean(closingDbm || closingTx);
      const closingDocNo = closingDbm?.dbmNo || (closingTx?.docNo && closingTx.docNo !== '-' ? closingTx.docNo : existingTask.relatedDocNo);

      if (hasActiveClosePlan && !existingTask.completed) {
        updatedTasks.push({
          ...existingTask,
          completed: true,
          relatedDocNo: closingDocNo,
          updatedBy: actor,
          updatedAt: nowIso
        });
      } else if (!hasActiveClosePlan && allowReopen && existingTask.completed) {
        updatedTasks.push({
          ...existingTask,
          completed: false,
          relatedDocNo: undefined,
          updatedBy: actor,
          updatedAt: nowIso
        });
      }
    }

    if (updatedTasks.length === 0) return;

    try {
      for (const taskToSave of updatedTasks) {
        await btcFlowWorkspace.upsertTodoTask(taskToSave);
      }
      const updatedMap = new Map(updatedTasks.map(t => [t.id, t]));
      setTodoTasks(prev => prev.map(t => updatedMap.get(t.id) || t));
    } catch (err: any) {
      console.error('Auto-sync plan task status failed:', err);
      showToast('บันทึกเอกสารสำเร็จ แต่ไม่สามารถอัปเดตสถานะแผนงานอัตโนมัติได้: ' + (err?.message || ''), 'error');
    }
  };

  // Disbursement Handlers (Remote-First Commit + Atomic Linked Writes)
  const handleSaveDisbursement = async (data: Omit<Disbursement, 'id'>, existingId?: string) => {
    const nowIso = new Date().toISOString();
    const actorName = currentUser?.name || data.recordedBy || 'System';
    const oldDbm = existingId ? disbursements.find(d => d.id === existingId) : undefined;
    const alreadyLinkedBillingDbm = data.procurementBillingSourceId
      ? disbursements.find((d) =>
          d.procurementBillingSourceId === data.procurementBillingSourceId && d.id !== existingId
        )
      : undefined;
    const alreadyLinkedIpcDbm = data.procurementIpcSourceId
      ? disbursements.find((d) =>
          d.procurementIpcSourceId === data.procurementIpcSourceId && d.id !== existingId
        )
      : undefined;
    const alreadyLinkedDbm = alreadyLinkedBillingDbm || alreadyLinkedIpcDbm;
    if (alreadyLinkedDbm) {
      showToast(
        `${data.procurementIpcSourceId ? 'ใบเบิกงวด IPC' : 'ใบวางบิล'}นี้มี DBM ${alreadyLinkedDbm.dbmNo} อยู่แล้ว`,
        'error'
      );
      return;
    }
    if (oldDbm && (oldDbm.status === 'approved' || oldDbm.status === 'paid' || oldDbm.status === 'cancelled')) {
      showToast('เอกสารถูกอนุมัติ/จ่ายแล้วหรือยกเลิกแล้ว ถูกล็อกห้ามแก้ไขโดยตรง (กรุณาใช้วิธี Void / กลับรายการ)', 'error');
      return;
    }

    const isNewDbmDuplicate =
      !existingId &&
      Boolean(data.dbmNo?.trim()) &&
      disbursements.some(d => (d.dbmNo || '').trim().toLowerCase() === data.dbmNo.trim().toLowerCase());
    const finalNewDbmNo =
      !existingId && (!data.dbmNo?.trim() || isNewDbmDuplicate)
        ? generateSequentialDbmNo(disbursements, data.company, data.entryDate)
        : data.dbmNo;

    const targetDbm: Disbursement = existingId
      ? {
          ...(oldDbm || {}),
          ...data,
          id: existingId
        }
      : {
          ...data,
          dbmNo: finalNewDbmNo,
          id: `dbm_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          recordedBy: data.recordedBy || actorName,
          requesterSignedAt: data.requesterSignedAt || nowIso
        };

    try {
      await btcFlowWorkspace.upsertUnifiedRecord(
        disbursementToUnifiedRecord(targetDbm, btcFlowWorkspace.getRecordVersion(targetDbm.id))
      );

      let handoffLinkError: string | null = null;
      const procurementHandoffId = data.procurementBillingSourceId
        ? `billing:${data.procurementBillingSourceId}`
        : data.procurementIpcSourceId
          ? `ipc:${data.procurementIpcSourceId}`
          : undefined;
      if (procurementHandoffId) {
        try {
          markProcurementHandoffLinked(
            procurementHandoffId,
            targetDbm.id,
            isDemoModeSession() ? 'sandbox' : 'live'
          );
          refreshPendingProcurementHandoffs();
        } catch (error) {
          handoffLinkError = error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ';
        }
      }

      if (data.fuelSourceId) {
        try {
          markFuelHandoffLinked(data.fuelSourceId, targetDbm.id);
          refreshPendingFuelHandoffs();
        } catch (error) {
          handoffLinkError = error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ';
        }
      }

      if (existingId && oldDbm?.attachments && oldDbm.attachments.length > 0) {
        const newAtts = data.attachments || [];
        cleanupOrphanedDriveAttachments(oldDbm.attachments, newAtts)
          .then(cleaned => {
            if (cleaned > 0) console.log(`[Local attachment cleanup] Cleaned up ${cleaned} orphaned files`);
          })
          .catch(console.error);
      }

      const nextDisbursements = existingId
        ? disbursements.map(item => (item.id === existingId ? targetDbm : item))
        : [targetDbm, ...disbursements].sort(compareDisbursementsDesc);

      setDisbursements(nextDisbursements);
      syncDbmLifecycleToSources(targetDbm, { isDemoMode });
      if (handoffLinkError) {
        showToast(`บันทึก DBM ${targetDbm.dbmNo} แล้ว แต่ปิดรายการส่งต่อไม่สำเร็จ: ${handoffLinkError}`, 'error');
      } else if (procurementHandoffId) {
        showToast(`สร้าง DBM ${targetDbm.dbmNo} และเชื่อมกับเอกสารจากจัดซื้อแล้ว`);
      } else if (existingId) {
        showToast('แก้ไขใบตั้งเบิกเรียบร้อยแล้ว');
      } else {
        showToast('สร้างใบขอตั้งเบิกสำเร็จ และส่งต่อไปยังขั้นตอนตรวจสอบแล้ว');
      }

      const affectedPlans: Array<{ taskId?: string; allowReopenIfUnclosed?: boolean }> = [];
      if (
        oldDbm?.plannedTaskId &&
        (oldDbm.plannedTaskId !== targetDbm.plannedTaskId ||
          (oldDbm.planLinkMode === 'close_plan' && targetDbm.planLinkMode !== 'close_plan'))
      ) {
        affectedPlans.push({
          taskId: oldDbm.plannedTaskId,
          allowReopenIfUnclosed: oldDbm.planLinkMode === 'close_plan'
        });
      }
      if (targetDbm.plannedTaskId) {
        affectedPlans.push({
          taskId: targetDbm.plannedTaskId,
          allowReopenIfUnclosed: false
        });
      }
      await syncPlanTasksAfterMutation(nextDisbursements, transactions, affectedPlans);

      setEditingDisbursement(null);
      setPreselectedPlanTask(null);
      setIsDisbursementFormDirty(false);
    } catch (e: any) {
      console.error('Save disbursement error:', e);
      handleWorkspaceSyncError(e, 'บันทึกใบขอตั้งเบิกไม่สำเร็จ');
    }
  };

  const handleDeleteDisbursement = async (id: string) => {
    const targetDbm = disbursements.find(d => d.id === id);
    if (!targetDbm) return;

    if (targetDbm.status === 'approved' || targetDbm.status === 'paid' || targetDbm.status === 'cancelled') {
      showToast('ห้ามลบเอกสารที่อนุมัติหรือจ่ายเงินแล้วตามกฎหมายบัญชี กรุณาใช้ปุ่มยกเลิก / กลับรายการ (Void)', 'error');
      return;
    }

    const linkedTxs = transactions.filter(
      t => t.disbursementId === id || t.id === `tx_pv_${id}` || t.id === `tx_dbm_${id}` || t.id === `tx_fee_${id}`
    );

    const ops: AtomicRecordOperation[] = [
      { type: 'softDelete', recordId: id, fiscalYear: extractFiscalYearFromDate(targetDbm.entryDate) },
      ...linkedTxs.map((ltx) => ({
        type: 'softDelete' as const,
        recordId: ltx.id,
        fiscalYear: extractFiscalYearFromDate(ltx.isoDate || ltx.date)
      }))
    ];

    try {
      await btcFlowWorkspace.atomicCommitRecords(ops);

      // Clean up attachment references only after the local database delete succeeds.
      const driveIdsToDelete = new Set<string>();
      (targetDbm.attachments || []).forEach(att => {
        const fid = att.driveFileId || extractDriveFileId(att.url);
        if (fid) driveIdsToDelete.add(fid);
      });
      const slipId = extractDriveFileId(targetDbm.paymentSlipUrl);
      if (slipId) driveIdsToDelete.add(slipId);
      const docLinkId = extractDriveFileId(targetDbm.documentLink);
      if (docLinkId) driveIdsToDelete.add(docLinkId);
      linkedTxs.forEach(ltx => {
        const txSlipId = extractDriveFileId(ltx.paymentSlipUrl);
        if (txSlipId) driveIdsToDelete.add(txSlipId);
      });
      driveIdsToDelete.forEach(fid => {
        deleteFileFromDrive(fid).catch(console.error);
      });

      const nextDisbursements = disbursements.filter(d => d.id !== id);
      const nextTransactions = transactions.filter(
        t => t.disbursementId !== id && t.id !== `tx_pv_${id}` && t.id !== `tx_dbm_${id}` && t.id !== `tx_fee_${id}`
      );
      setDisbursements(nextDisbursements);
      setTransactions(nextTransactions);
      handleDbmDeletedOrVoidedInSources(targetDbm, { isDemoMode, wasPaid: false });
      refreshPendingProcurementHandoffs();
      refreshPendingFuelHandoffs();
      showToast('ย้ายใบตั้งเบิกและรายการที่เชื่อมโยงลงถังขยะเรียบร้อยแล้ว (สามารถกู้คืนได้)');

      if (targetDbm.plannedTaskId) {
        await syncPlanTasksAfterMutation(nextDisbursements, nextTransactions, [
          {
            taskId: targetDbm.plannedTaskId,
            allowReopenIfUnclosed: targetDbm.planLinkMode === 'close_plan'
          }
        ]);
      }
    } catch (e: any) {
      console.error('Delete disbursement error:', e);
      handleWorkspaceSyncError(e, 'ลบใบตั้งเบิกไม่สำเร็จ');
    }
  };

  const handleVoidDisbursement = async (id: string, reason: string) => {
    if (userRole === 'user' || userRole === 'staff') {
      showToast('ไม่มีสิทธิ์ยกเลิกเอกสารหรือกลับรายการบัญชี (เฉพาะผู้จัดการ/ผู้บริหาร/Admin)', 'error');
      return;
    }
    const targetDbm = disbursements.find(d => d.id === id);
    if (!targetDbm) return;
    if (!reason.trim()) {
      showToast('กรุณาระบุเหตุผลในการยกเลิกเอกสาร', 'error');
      return;
    }
    if (targetDbm.status === 'cancelled') {
      showToast('เอกสารนี้ถูกยกเลิกไปแล้ว', 'info');
      return;
    }

    const nowIso = new Date().toISOString();
    const actor = currentUser?.name || 'System';
    const todayThai = `${new Date().getDate()}/${new Date().getMonth() + 1}/${new Date().getFullYear() + 543}`;
    const todayIso = nowIso.slice(0, 10);

    const voidedDbm: Disbursement = {
      ...targetDbm,
      status: 'cancelled',
      voidReason: reason.trim(),
      voidedAt: nowIso,
      voidedBy: actor
    };

    const linkedTxs = transactions.filter(
      t =>
        !t.reversedFromId &&
        (t.disbursementId === id || t.id === `tx_pv_${id}` || t.id === `tx_dbm_${id}` || t.id === `tx_fee_${id}`) &&
        !transactions.some(rev => rev.reversedFromId === t.id)
    );

    const reversalTxs: Transaction[] = linkedTxs.map((ltx, idx) => ({
      id: `tx_rev_${ltx.id}_${Date.now()}_${idx}`,
      company: ltx.company || targetDbm.company || '',
      date: todayThai,
      isoDate: todayIso,
      docNo: `REV-${ltx.docNo && ltx.docNo !== '-' ? ltx.docNo : targetDbm.pvNo || targetDbm.dbmNo}`,
      description: `[กลับรายการ/Void] ${ltx.description}`,
      category: ltx.category,
      account: ltx.account,
      project: ltx.project,
      debit: ltx.credit || 0,
      credit: ltx.debit || 0,
      remarks: `กลับรายการ (Void): ${reason.trim()} | อ้างอิง ${ltx.docNo || ltx.id} | โดย ${actor}`,
      status: 'cleared',
      sourceType: ltx.sourceType || 'pv',
      disbursementId: targetDbm.id,
      pvNo: ltx.pvNo,
      dbmNo: ltx.dbmNo,
      payeeName: ltx.payeeName,
      reversedFromId: ltx.id,
      voidReason: reason.trim(),
      voidedAt: nowIso,
      voidedBy: actor,
      createdAt: nowIso
    }));

    const ops: AtomicRecordOperation[] = [
      { type: 'upsert', record: disbursementToUnifiedRecord(voidedDbm, btcFlowWorkspace.getRecordVersion(voidedDbm.id)) },
      ...reversalTxs.map(rtx => ({
        type: 'upsert' as const,
        record: transactionToUnifiedRecord(rtx)
      }))
    ];

    try {
      await btcFlowWorkspace.atomicCommitRecords(ops);
      const nextDisbursements = disbursements.map(d => (d.id === id ? voidedDbm : d));
      const nextTransactions = reversalTxs.length > 0 ? [...reversalTxs, ...transactions].sort(compareTransactionsDesc) : transactions;
      setDisbursements(nextDisbursements);
      if (reversalTxs.length > 0) {
        setTransactions(nextTransactions);
      }
      handleDbmDeletedOrVoidedInSources(targetDbm, {
        isDemoMode,
        wasPaid: targetDbm.status === 'paid',
      });
      refreshPendingProcurementHandoffs();
      refreshPendingFuelHandoffs();
      showToast(
        reversalTxs.length > 0
          ? `ยกเลิกใบตั้งเบิก ${targetDbm.dbmNo} และสร้างรายการกลับบัญชี ${reversalTxs.length} รายการเรียบร้อยแล้ว`
          : `ยกเลิกใบตั้งเบิก ${targetDbm.dbmNo} (Void) เรียบร้อยแล้ว`
      );
      if (targetDbm.plannedTaskId) {
        await syncPlanTasksAfterMutation(nextDisbursements, nextTransactions, [
          {
            taskId: targetDbm.plannedTaskId,
            allowReopenIfUnclosed: targetDbm.planLinkMode === 'close_plan'
          }
        ]);
      }
    } catch (e: any) {
      console.error('Void disbursement error:', e);
      handleWorkspaceSyncError(e, 'ยกเลิกเอกสารไม่สำเร็จ');
    }
  };

  const handleTogglePaidDisbursement = async (id: string) => {
    const currentDbm = disbursements.find(d => d.id === id);
    if (!currentDbm) return;

    if (currentDbm.status === 'paid') {
      showToast('ห้ามปลดสถานะการจ่ายเงินโดยตรง กรุณาใช้ปุ่มยกเลิก / กลับรายการ (Void / Reversal) เพื่อเก็บร่องรอยบัญชี', 'error');
      return;
    }

    if (!currentDbm.payerAccount) {
      setTransferDisbursement(currentDbm);
      setIsRecordTransferModalOpen(true);
      showToast('กรุณาเลือกบัญชีธนาคารที่ตัดจ่ายเพื่อให้ยอดเข้าสมุดบัญชี GL และหน้าชนสเตทเมนต์ครบถ้วน', 'info');
      return;
    }

    const nextStatus = 'paid' as Disbursement['status'];
    const today = new Date();
    const thaiDate = `${today.getDate()}/${today.getMonth() + 1}/${today.getFullYear() + 543}`;
    const changedDbm: Disbursement = {
      ...currentDbm,
      status: nextStatus,
      paymentDate: currentDbm.paymentDate || thaiDate,
      transferAmount: currentDbm.transferAmount || currentDbm.totalAmount,
      isSyncedToLedger: true
    };

    const expressPvNo = (changedDbm.pvNo || '').trim();
    const primaryDocNo = expressPvNo || changedDbm.dbmNo || '-';
    const payDateDisplay = changedDbm.paymentDate || changedDbm.entryDate || thaiDate;
    const parsedPayDate = parseThaiDate(payDateDisplay);
    const isoDateValue = parsedPayDate.isoDate || new Date().toISOString().slice(0, 10);
    const payerAcc = changedDbm.payerAccount || '';
    const txId = `tx_pv_${id}`;
    const feeTxId = `tx_fee_${id}`;
    const amount = changedDbm.transferAmount || changedDbm.totalAmount || 0;

    const ops: AtomicRecordOperation[] = [
      { type: 'upsert', record: disbursementToUnifiedRecord(changedDbm, btcFlowWorkspace.getRecordVersion(changedDbm.id)) }
    ];
    const createdTxs: Transaction[] = [];

    if (amount > 0) {
      const autoTx: Transaction = {
        id: txId,
        company: changedDbm.company || '',
        date: payDateDisplay,
        isoDate: isoDateValue,
        docNo: primaryDocNo,
        description: `[${primaryDocNo}] ${formatDisbursementItemsSummary(changedDbm, 2)} - ${changedDbm.payeeName || 'ผู้รับเงิน'}`,
        category: mapDisbursementToAccountingCategory(changedDbm.expenseType, `${formatDisbursementItemsSummary(changedDbm, 3)} ${changedDbm.payeeName}`),
        account: payerAcc,
        project: changedDbm.project || '',
        debit: 0,
        credit: amount,
        remarks: `${expressPvNo ? `PV Express: ${expressPvNo} | ` : ''}ใบขอเบิก ${changedDbm.dbmNo || '-'} | เช็ค/Ref: ${changedDbm.chequeNo || '-'} | จ่ายให้: ${changedDbm.payeeName} ${changedDbm.documentLink ? `| แนบ: ${changedDbm.documentLink}` : ''}`,
        status: 'pending',
        sourceType: 'pv',
        disbursementId: id,
        pvNo: expressPvNo || undefined,
        dbmNo: changedDbm.dbmNo,
        refDocNo: changedDbm.refDocNo,
        payeeName: changedDbm.payeeName,
        paymentSlipUrl: changedDbm.paymentSlipUrl || changedDbm.documentLink,
        auditCertificateId: changedDbm.auditCertificateId,
        createdAt: new Date().toISOString()
      };
      createdTxs.push(autoTx);
      ops.push({ type: 'upsert', record: transactionToUnifiedRecord(autoTx, btcFlowWorkspace.getRecordVersion(autoTx.id)) });

      if (changedDbm.fee && changedDbm.fee > 0) {
        const feeTx: Transaction = {
          id: feeTxId,
          company: changedDbm.company || '',
          date: payDateDisplay,
          isoDate: isoDateValue,
          docNo: '-',
          description: `ค่าดำเนินการโอน [${primaryDocNo}] - ${changedDbm.payeeName || 'ผู้รับเงิน'}`,
          category: 'ค่าธรรมเนียมธนาคารและดอกเบี้ย',
          account: payerAcc,
          project: changedDbm.project || '',
          debit: 0,
          credit: changedDbm.fee,
          remarks: `ค่าธรรมเนียมโอนอ้างอิง ${primaryDocNo} (${changedDbm.dbmNo || '-'})`,
          status: 'pending',
          sourceType: 'pv',
          disbursementId: id,
          pvNo: expressPvNo || undefined,
          dbmNo: changedDbm.dbmNo,
          createdAt: new Date().toISOString()
        };
        createdTxs.push(feeTx);
        ops.push({ type: 'upsert', record: transactionToUnifiedRecord(feeTx, btcFlowWorkspace.getRecordVersion(feeTx.id)) });
      }
    }

    try {
      await btcFlowWorkspace.atomicCommitRecords(ops);
      setDisbursements(prev => prev.map(d => (d.id === id ? changedDbm : d)));
      syncDbmLifecycleToSources(changedDbm, { isDemoMode });
      if (createdTxs.length > 0) {
        setTransactions(prev => {
          const withoutDup = prev.filter(t => !createdTxs.some(nt => nt.id === t.id));
          return [...createdTxs, ...withoutDup].sort(compareTransactionsDesc);
        });
      }
      showToast('บันทึกสถานะจ่ายเงิน และลงสมุดบัญชีเรียบร้อยแล้ว');
    } catch (e: any) {
      console.error('Toggle paid error:', e);
      handleWorkspaceSyncError(e, 'อัปเดตสถานะการจ่ายไม่สำเร็จ');
    }
  };

  // Handler: Review and Approval Workflow (with Segregation of Duties enforcement)
  const handleApproveDisbursement = async (
    id: string,
    reviewerData: {
      role: 'reviewer' | 'approver';
      name: string;
      signature: string;
      notes: string;
      status: 'pending_review' | 'approved' | 'rejected' | 'pending';
    }
  ) => {
    const currentDbm = disbursements.find(d => d.id === id);
    if (!currentDbm) return;

    const requesterName = (currentDbm.recordedBy || '').trim().toLowerCase();
    const actorName = (reviewerData.name || currentUser?.name || '').trim().toLowerCase();
    if (requesterName && actorName && requesterName === actorName) {
      showToast('ผู้ขอเบิกไม่สามารถตรวจสอบหรืออนุมัติเอกสารของตนเองได้ (หลักการแบ่งแยกหน้าที่ SoD)', 'error');
      return;
    }

    if (reviewerData.role === 'approver' && userRole !== 'admin' && userRole !== 'manager' && userRole !== 'executive') {
      showToast('ไม่มีสิทธิ์อนุมัติจ่ายเงินขั้นสุดท้าย (เฉพาะ Manager / Executive / Admin)', 'error');
      return;
    }

    const updatedDbm: Disbursement =
      reviewerData.role === 'reviewer'
        ? {
            ...currentDbm,
            reviewerName: reviewerData.name,
            reviewerSignature: reviewerData.signature,
            reviewedAt: new Date().toISOString(),
            reviewerNotes: reviewerData.notes,
            status: reviewerData.status
          }
        : {
            ...currentDbm,
            approverName: reviewerData.name,
            approverSignature: reviewerData.signature,
            approvedAt: new Date().toISOString(),
            approverNotes: reviewerData.notes,
            status: reviewerData.status
          };

    try {
      await btcFlowWorkspace.upsertUnifiedRecord(
        disbursementToUnifiedRecord(updatedDbm, btcFlowWorkspace.getRecordVersion(updatedDbm.id))
      );
      const nextDisbursements = disbursements.map(d => (d.id === id ? updatedDbm : d));
      setDisbursements(nextDisbursements);
      syncDbmLifecycleToSources(updatedDbm, { isDemoMode });
      if (reviewerData.status === 'rejected') {
        showToast('ตีกลับใบตั้งเบิกแล้ว');
        if (updatedDbm.plannedTaskId) {
          await syncPlanTasksAfterMutation(nextDisbursements, transactions, [
            {
              taskId: updatedDbm.plannedTaskId,
              allowReopenIfUnclosed: updatedDbm.planLinkMode === 'close_plan'
            }
          ]);
        }
      } else if (reviewerData.status === 'pending_review') {
        showToast('บันทึกผลตรวจสอบแล้ว กำลังรอผู้อนุมัติขั้นสุดท้ายลงนาม');
      } else {
        showToast('อนุมัติใบตั้งเบิก และส่งต่อไปยังฝ่ายการเงินเรียบร้อยแล้ว');
      }
    } catch (e: any) {
      console.error('Approve disbursement error:', e);
      handleWorkspaceSyncError(e, 'บันทึกผลอนุมัติไม่สำเร็จ');
    }
  };

  // Handler: Record Wet-Ink Paper-Signed Approval from Payment View (with mandatory scan/photo evidence & Option B SoD check)
  const handleRecordPaperApproval = async (id: string, data: PaperApprovalSubmission) => {
    const currentDbm = disbursements.find(d => d.id === id);
    if (!currentDbm) return;

    if (currentDbm.status !== 'pending_review') {
      showToast('เอกสารถูกดำเนินการอนุมัติหรือเปลี่ยนแปลงสถานะไปแล้ว', 'error');
      return;
    }

    const trimmedApprover = stripActingSuffix(data.approverName);
    const trimmedApproverActual = stripActingSuffix(data.approverActualSigner);
    const trimmedReviewer = stripActingSuffix(data.reviewerName);
    const trimmedReviewerActual = stripActingSuffix(data.reviewerActualSigner);
    const recorderName = (data.recordedByOfficer || currentUser?.name || '').trim();
    const requesterLower = stripActingSuffix(currentDbm.recordedBy).toLowerCase();
    const recorderLower = stripActingSuffix(recorderName).toLowerCase();
    const approverLower = trimmedApprover.toLowerCase();
    const approverActualLower = trimmedApproverActual.toLowerCase();

    if (!trimmedApprover) {
      showToast('กรุณาระบุชื่อผู้อนุมัติจริงตามเอกสารเซ็นสด', 'error');
      return;
    }
    if (
      requesterLower &&
      recorderLower &&
      requesterLower === recorderLower &&
      (approverLower === recorderLower || (Boolean(data.approverIsActing) && approverActualLower === recorderLower))
    ) {
      showToast('ผู้ขอเบิกไม่สามารถระบุตนเองเป็นผู้อนุมัติหรือผู้ลงนามแทนบนเอกสารเซ็นสดได้', 'error');
      return;
    }
    if (!data.evidenceAttachments || data.evidenceAttachments.length === 0) {
      showToast('กรุณาแนบไฟล์รูปถ่ายหรือสแกนเอกสารที่เซ็นสดจริงอย่างน้อย 1 ไฟล์', 'error');
      return;
    }

    const existingAttachments = currentDbm.attachments || [];
    const existingIds = new Set(existingAttachments.map(a => a.id));
    const mergedAttachments = [
      ...existingAttachments,
      ...data.evidenceAttachments.filter(a => !existingIds.has(a.id))
    ];
    const primaryEvidence = data.evidenceAttachments[0];
    const nowIso = new Date().toISOString();
    const paperNote = data.notes
      ? `[อนุมัติจากเอกสารเซ็นสด • บันทึกโดย ${recorderName}] ${data.notes}`
      : `[อนุมัติจากเอกสารเซ็นสด • บันทึกโดย ${recorderName}]`;

    const updatedDbm: Disbursement = {
      ...currentDbm,
      status: 'approved',
      approvalMode: 'paper_signed',
      approverName: trimmedApprover,
      approverIsActing: Boolean(data.approverIsActing),
      approverActualSigner: data.approverIsActing ? (trimmedApproverActual || undefined) : undefined,
      approvedAt: data.paperApprovedDate,
      approverNotes: paperNote,
      reviewerName: trimmedReviewer || currentDbm.reviewerName,
      reviewerIsActing: trimmedReviewer ? Boolean(data.reviewerIsActing) : currentDbm.reviewerIsActing,
      reviewerActualSigner:
        trimmedReviewer && data.reviewerIsActing
          ? (trimmedReviewerActual || undefined)
          : trimmedReviewer
            ? undefined
            : currentDbm.reviewerActualSigner,
      reviewedAt: trimmedReviewer ? (currentDbm.reviewedAt || data.paperApprovedDate) : currentDbm.reviewedAt,
      attachments: mergedAttachments,
      paperSignedEvidenceUrl: primaryEvidence?.url || currentDbm.paperSignedEvidenceUrl,
      paperSignedEvidenceName: primaryEvidence?.name || currentDbm.paperSignedEvidenceName,
      paperApprovalRecordedBy: recorderName,
      paperApprovalRecordedAt: nowIso
    };

    try {
      await btcFlowWorkspace.upsertUnifiedRecord(
        disbursementToUnifiedRecord(updatedDbm, btcFlowWorkspace.getRecordVersion(updatedDbm.id))
      );
      setDisbursements(prev => prev.map(d => (d.id === id ? updatedDbm : d)));
      syncDbmLifecycleToSources(updatedDbm, { isDemoMode });
      showToast('บันทึกผลอนุมัติจากเอกสารเซ็นสดแล้ว สามารถกด "บันทึกจ่าย" ได้ทันที');
    } catch (e: any) {
      console.error('Paper approval error:', e);
      handleWorkspaceSyncError(e, 'บันทึกผลอนุมัติจากเอกสารเซ็นสดไม่สำเร็จ');
      throw e;
    }
  };

  // Handler: Save Finance Transfer Details (Workflow 2 / Steps 3-4)
  // Automatically posts the paid disbursement to the General Ledger (Transactions) atomically
  const handleConfirmPayment = async (
    id: string,
    paymentData: {
      payerAccount: string;
      chequeNo: string;
      paymentDate: string;
      transferAmount: number;
      fee: number;
      paymentMethod?: string;
      documentLink?: string;
      paymentSlipUrl?: string;
      paymentSlipName?: string;
      financeRecordedBy?: string;
      financeSignature?: string;
      pvNo?: string;
      paidAt?: string;
      auditCertificateId?: string;
      status: 'paid' | 'pending';
      payeeTaxId?: string;
      payeeAddress?: string;
      payeeBranch?: string;
      payeeEntityType?: 'individual' | 'juristic';
      taxInvoiceType?: Disbursement['taxInvoiceType'];
      taxInvoiceNo?: string;
      taxInvoiceDate?: string;
      whtFormType?: Disbursement['whtFormType'];
      whtIncomeType?: string;
      whtBookNo?: string;
      whtCertNo?: string;
    }
  ) => {
    const currentDbm = disbursements.find(d => d.id === id);
    if (!currentDbm) return;

    if (currentDbm.status === 'rejected' || currentDbm.status === 'cancelled' || currentDbm.status === 'pending_review') {
      showToast('ไม่สามารถบันทึกจ่ายเงินให้เอกสารที่ยังไม่ผ่านการอนุมัติหรือถูกยกเลิกได้', 'error');
      return;
    }

    const payDateDisplay =
      paymentData.paymentDate ||
      currentDbm.entryDate ||
      `${new Date().getDate()}/${new Date().getMonth() + 1}/${new Date().getFullYear() + 543}`;

    const hasWht = (currentDbm.taxDeductionTotalAmount || 0) > 0;
    const generatedWht =
      paymentData.status === 'paid' && hasWht && !(paymentData.whtCertNo || currentDbm.whtCertNo)
        ? generateWhtCertNumber(disbursements, transactions, payDateDisplay)
        : null;

    const draftDbm: Disbursement = {
      ...currentDbm,
      ...paymentData,
      whtBookNo: paymentData.whtBookNo || currentDbm.whtBookNo || generatedWht?.bookNo,
      whtCertNo: paymentData.whtCertNo || currentDbm.whtCertNo || generatedWht?.certNo,
      status: paymentData.status,
      isSyncedToLedger: paymentData.status === 'paid'
    };

    const auditFingerprint =
      paymentData.status === 'paid'
        ? await computeDocumentSha256({ ...draftDbm, auditFingerprint: undefined })
        : draftDbm.auditFingerprint;

    const targetDbm: Disbursement = {
      ...draftDbm,
      auditFingerprint
    };

    if (paymentData.status === 'paid') {
      const expressPvNo = (paymentData.pvNo || currentDbm.pvNo || '').trim();
      const primaryDocNo = expressPvNo || currentDbm.dbmNo || '-';
      const txId = `tx_pv_${id}`;
      const feeTxId = `tx_fee_${id}`;
      const parsedPayDate = parseThaiDate(payDateDisplay);
      const isoDateValue = parsedPayDate.isoDate || new Date().toISOString().slice(0, 10);
      const payerAcc = paymentData.payerAccount || currentDbm.payerAccount || '';
      const itemSummary = formatDisbursementItemsSummary(currentDbm, 2);
      const category = mapDisbursementToAccountingCategory(currentDbm.expenseType, `${formatDisbursementItemsSummary(currentDbm, 3)} ${currentDbm.payeeName}`);

      const autoTx: Transaction = {
        id: txId,
        company: currentDbm.company || '',
        date: payDateDisplay,
        isoDate: isoDateValue,
        docNo: primaryDocNo,
        description: `[${primaryDocNo}] ${itemSummary} - ${currentDbm.payeeName || 'ผู้รับเงิน'}`,
        category,
        account: payerAcc,
        project: currentDbm.project || '',
        debit: 0,
        credit: paymentData.transferAmount || currentDbm.totalAmount || 0,
        remarks: `${expressPvNo ? `PV Express: ${expressPvNo} | ` : ''}ใบขอเบิก ${currentDbm.dbmNo || '-'} | บัญชีผู้รับ: ${currentDbm.payeeBankAccount || '-'} | จ่ายโดย: ${paymentData.financeRecordedBy || '-'} | เช็ค/Ref: ${paymentData.chequeNo || '-'} | Cert: ${paymentData.auditCertificateId || '-'}`,
        status: 'pending',
        sourceType: 'pv',
        disbursementId: id,
        pvNo: expressPvNo || undefined,
        dbmNo: currentDbm.dbmNo,
        refDocNo: currentDbm.refDocNo,
        payeeName: targetDbm.payeeName,
        payeeTaxId: targetDbm.payeeTaxId,
        payeeAddress: targetDbm.payeeAddress,
        payeeBranch: targetDbm.payeeBranch,
        payeeEntityType: targetDbm.payeeEntityType,
        subTotalAmount: targetDbm.subTotalAmount,
        vatAmount: targetDbm.vatTotalAmount,
        whtAmount: targetDbm.taxDeductionTotalAmount,
        retentionAmount: targetDbm.retentionTotalAmount,
        taxInvoiceType: targetDbm.taxInvoiceType,
        taxInvoiceNo: targetDbm.taxInvoiceNo,
        taxInvoiceDate: targetDbm.taxInvoiceDate,
        whtFormType: targetDbm.whtFormType,
        whtIncomeType: targetDbm.whtIncomeType,
        whtBookNo: targetDbm.whtBookNo,
        whtCertNo: targetDbm.whtCertNo,
        expressPosted: targetDbm.expressPosted,
        expressPostedAt: targetDbm.expressPostedAt,
        paymentSlipUrl: paymentData.paymentSlipUrl || paymentData.documentLink,
        paymentSlipName: paymentData.paymentSlipName,
        auditCertificateId: paymentData.auditCertificateId,
        auditFingerprint,
        createdAt: new Date().toISOString()
      };

      const feeAmount = Number(paymentData.fee) || 0;
      const feeTx: Transaction | null = feeAmount > 0 ? {
        id: feeTxId,
        company: currentDbm.company || '',
        date: payDateDisplay,
        isoDate: isoDateValue,
        docNo: '-',
        description: `ค่าดำเนินการโอน [${primaryDocNo}] - ${currentDbm.payeeName || 'ผู้รับเงิน'}`,
        category: 'ค่าธรรมเนียมธนาคารและดอกเบี้ย',
        account: payerAcc,
        project: currentDbm.project || '',
        debit: 0,
        credit: feeAmount,
        remarks: `ค่าธรรมเนียมโอนอ้างอิง ${primaryDocNo} (${currentDbm.dbmNo || '-'})`,
        status: 'pending',
        sourceType: 'pv',
        disbursementId: id,
        pvNo: expressPvNo || undefined,
        dbmNo: currentDbm.dbmNo,
        createdAt: new Date().toISOString()
      } : null;

      const ops: AtomicRecordOperation[] = [
        { type: 'upsert', record: disbursementToUnifiedRecord(targetDbm, btcFlowWorkspace.getRecordVersion(targetDbm.id)) },
        { type: 'upsert', record: transactionToUnifiedRecord(autoTx, btcFlowWorkspace.getRecordVersion(autoTx.id)) }
      ];

      const existingFeeTx = transactions.find(t => t.id === feeTxId);
      if (feeTx) {
        ops.push({ type: 'upsert', record: transactionToUnifiedRecord(feeTx, btcFlowWorkspace.getRecordVersion(feeTx.id)) });
      } else if (existingFeeTx) {
        ops.push({ type: 'softDelete', recordId: feeTxId, fiscalYear: extractFiscalYearFromDate(existingFeeTx.isoDate || existingFeeTx.date) });
      }

      try {
        await btcFlowWorkspace.atomicCommitRecords(ops);
        setDisbursements(prev => prev.map(d => (d.id === id ? targetDbm : d)));
        syncDbmLifecycleToSources(targetDbm, { isDemoMode });
        setTransactions(prev => {
          let next = [...prev];
          const existingIdx = next.findIndex(
            t =>
              t.id === txId ||
              (t.disbursementId && t.disbursementId === id && t.id !== feeTxId) ||
              (expressPvNo && t.docNo === expressPvNo)
          );
          if (existingIdx >= 0) {
            next[existingIdx] = { ...next[existingIdx], ...autoTx };
          } else {
            next = [autoTx, ...next];
          }

          const existingFeeIdx = next.findIndex(t => t.id === feeTxId);
          if (feeTx) {
            if (existingFeeIdx >= 0) {
              next[existingFeeIdx] = { ...next[existingFeeIdx], ...feeTx };
            } else {
              next = [feeTx, ...next];
            }
          } else if (existingFeeIdx >= 0) {
            next = next.filter(t => t.id !== feeTxId);
          }

          return next.sort(compareTransactionsDesc);
        });
        showToast(`บันทึกจ่ายเงิน ${primaryDocNo} และลงสมุดบัญชี GL / รอชนสเตทเมนต์เรียบร้อยแล้ว! (SHA-256 Trail${targetDbm.whtCertNo ? ` + 50 ทวิ ${targetDbm.whtCertNo}` : ''})`);
      } catch (e: any) {
        console.error('Confirm payment error:', e);
        handleWorkspaceSyncError(e, 'บันทึกข้อมูลจ่ายเงินไม่สำเร็จ');
      }
    } else {
      try {
        await btcFlowWorkspace.upsertUnifiedRecord(
          disbursementToUnifiedRecord(targetDbm, btcFlowWorkspace.getRecordVersion(targetDbm.id))
        );
        setDisbursements(prev => prev.map(d => (d.id === id ? targetDbm : d)));
        syncDbmLifecycleToSources(targetDbm, { isDemoMode });
        showToast('บันทึกสถานะเรียบร้อยแล้ว');
      } catch (e: any) {
        console.error('Update status error:', e);
        handleWorkspaceSyncError(e, 'อัปเดตสถานะไม่สำเร็จ');
      }
    }
  };

  // Handler: Reconcile single transaction with Bank Statement
  const handleReconcileTransaction = async (
    id: string, 
    isReconciled: boolean, 
    auditorName?: string, 
    notes?: string
  ) => {
    if (userRole === 'user' || userRole === 'staff') {
      showToast('ไม่มีสิทธิ์ยืนยันหรือยกเลิกการกระทบยอด Statement', 'error');
      return;
    }
    const existingTx = transactions.find(t => t.id === id);
    if (!existingTx) return;

    const resolvedAuditor = (auditorName || '').trim() || currentUser?.name || '';
    if (isReconciled && !resolvedAuditor) {
      showToast('ไม่พบบัญชีผู้ใช้งานที่เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่อีกครั้ง', 'error');
      return;
    }

    const updatedTx: Transaction = {
      ...existingTx,
      status: isReconciled ? 'reconciled' : 'pending',
      reconciledAt: isReconciled ? new Date().toISOString() : undefined,
      reconciledBy: isReconciled ? resolvedAuditor : undefined,
      reconciliationNotes: notes !== undefined ? notes : existingTx.reconciliationNotes
    };

    try {
      await btcFlowWorkspace.upsertUnifiedRecord(
        transactionToUnifiedRecord(updatedTx, btcFlowWorkspace.getRecordVersion(updatedTx.id))
      );
      setTransactions(prev => prev.map(t => (t.id === id ? updatedTx : t)));
      showToast(isReconciled ? 'ยืนยันกระทบยอดตรงกับ Statement ธนาคารแล้ว ✓' : 'ยกเลิกการกระทบยอด (กลับสู่สถานะรอตรวจสอบ)');
    } catch (e: any) {
      console.error('Reconcile error:', e);
      handleWorkspaceSyncError(e, 'อัปเดตการกระทบยอดไม่สำเร็จ');
    }
  };

  // Handler: Batch Reconcile transactions
  const handleBatchReconcile = async (ids: string[], auditorName?: string) => {
    if (userRole === 'user' || userRole === 'staff') {
      showToast('ไม่มีสิทธิ์ยืนยันกระทบยอดแบบกลุ่ม', 'error');
      return;
    }
    if (ids.length === 0) return;
    const resolvedAuditor = (auditorName || '').trim() || currentUser?.name || '';
    if (!resolvedAuditor) {
      showToast('ไม่พบบัญชีผู้ใช้งานที่เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่อีกครั้ง', 'error');
      return;
    }
    const nowIso = new Date().toISOString();
    const reconciledList: Transaction[] = transactions
      .filter(t => ids.includes(t.id))
      .map(t => ({
        ...t,
        status: 'reconciled' as const,
        reconciledAt: nowIso,
        reconciledBy: resolvedAuditor
      }));

    if (reconciledList.length === 0) return;

    try {
      await btcFlowWorkspace.batchUpsertUnifiedRecords(
        reconciledList.map((tx) => transactionToUnifiedRecord(tx, btcFlowWorkspace.getRecordVersion(tx.id)))
      );
      const updatedMap = new Map(reconciledList.map(t => [t.id, t]));
      setTransactions(prev => prev.map(t => updatedMap.get(t.id) || t));
      showToast(`ยืนยันกระทบยอดกับ Statement สำเร็จ ${reconciledList.length} รายการ เรียบร้อยแล้ว ✓`);
    } catch (e: any) {
      console.error('Batch reconcile error:', e);
      handleWorkspaceSyncError(e, 'อัปเดตการกระทบยอดแบบกลุ่มไม่สำเร็จ');
    }
  };

  const handleSaveTransfer = (
    id: string,
    transferData: {
      payerAccount: string;
      chequeNo: string;
      paymentDate: string;
      transferAmount: number;
      fee: number;
      documentLink: string;
      financeRecordedBy: string;
      status: 'paid' | 'pending';
    }
  ) => {
    void handleConfirmPayment(id, transferData);
  };

  // Sync paid disbursements into transaction ledger
  const handleSyncDisbursementsToLedger = async (paidList: Disbursement[]) => {
    let syncedCount = 0;
    const newTxs: Transaction[] = [];

    paidList.forEach(dbm => {
      if (dbm.status !== 'paid') return;
      const alreadyInLedger = transactions.some(t => 
        !t.reversedFromId &&
        t.id !== `tx_fee_${dbm.id}` &&
        ((t.disbursementId && t.disbursementId === dbm.id) ||
          (t.pvNo && dbm.pvNo && t.pvNo === dbm.pvNo) ||
          (t.docNo && t.docNo !== '-' && ((dbm.pvNo && t.docNo === dbm.pvNo) || (dbm.dbmNo && t.docNo === dbm.dbmNo))) ||
          (t.description && ((dbm.dbmNo && t.description.includes(dbm.dbmNo)) || (dbm.pvNo && t.description.includes(dbm.pvNo)))))
      );

      if (!alreadyInLedger && (dbm.transferAmount || dbm.totalAmount) > 0) {
        syncedCount++;
        const expressPvNo = (dbm.pvNo || '').trim();
        const primaryDocNo = expressPvNo || dbm.dbmNo || '-';
        const payDateDisplay = dbm.paymentDate || dbm.entryDate || `${new Date().getDate()}/${new Date().getMonth() + 1}/${new Date().getFullYear() + 543}`;
        const parsedPayDate = parseThaiDate(payDateDisplay);
        const isoDateValue = parsedPayDate.isoDate || new Date().toISOString().slice(0, 10);
        const payerAcc = dbm.payerAccount || '';

        newTxs.push({
          id: `tx_pv_${dbm.id}`,
          company: dbm.company || '',
          date: payDateDisplay,
          isoDate: isoDateValue,
          docNo: primaryDocNo,
          description: `[${primaryDocNo}] ${formatDisbursementItemsSummary(dbm, 2)} - ${dbm.payeeName || 'ผู้รับเงิน'}`,
          category: mapDisbursementToAccountingCategory(dbm.expenseType, `${formatDisbursementItemsSummary(dbm, 3)} ${dbm.payeeName}`),
          account: payerAcc,
          project: dbm.project || '',
          debit: 0,
          credit: dbm.transferAmount || dbm.totalAmount,
          remarks: `${expressPvNo ? `PV Express: ${expressPvNo} | ` : ''}ใบขอเบิก ${dbm.dbmNo || '-'} | เช็ค/Ref: ${dbm.chequeNo || '-'} | จ่ายให้: ${dbm.payeeName} ${dbm.documentLink ? `| แนบ: ${dbm.documentLink}` : ''}`,
          status: 'pending',
          sourceType: 'pv',
          disbursementId: dbm.id,
          pvNo: expressPvNo || undefined,
          dbmNo: dbm.dbmNo,
          refDocNo: dbm.refDocNo,
          payeeName: dbm.payeeName,
          payeeTaxId: dbm.payeeTaxId,
          payeeAddress: dbm.payeeAddress,
          payeeBranch: dbm.payeeBranch,
          payeeEntityType: dbm.payeeEntityType,
          subTotalAmount: dbm.subTotalAmount,
          vatAmount: dbm.vatTotalAmount,
          whtAmount: dbm.taxDeductionTotalAmount,
          retentionAmount: dbm.retentionTotalAmount,
          taxInvoiceType: dbm.taxInvoiceType,
          taxInvoiceNo: dbm.taxInvoiceNo,
          taxInvoiceDate: dbm.taxInvoiceDate,
          whtFormType: dbm.whtFormType,
          whtIncomeType: dbm.whtIncomeType,
          whtBookNo: dbm.whtBookNo,
          whtCertNo: dbm.whtCertNo,
          expressPosted: dbm.expressPosted,
          expressPostedAt: dbm.expressPostedAt,
          paymentSlipUrl: dbm.paymentSlipUrl || dbm.documentLink,
          auditCertificateId: dbm.auditCertificateId,
          auditFingerprint: dbm.auditFingerprint,
          createdAt: new Date().toISOString()
        });

        if (dbm.fee && dbm.fee > 0 && !transactions.some(t => t.id === `tx_fee_${dbm.id}`)) {
          newTxs.push({
            id: `tx_fee_${dbm.id}`,
            company: dbm.company || '',
            date: payDateDisplay,
            isoDate: isoDateValue,
            docNo: '-',
            description: `ค่าดำเนินการโอน [${primaryDocNo}] - ${dbm.payeeName || 'ผู้รับเงิน'}`,
            category: 'ค่าธรรมเนียมธนาคารและดอกเบี้ย',
            account: payerAcc,
            project: dbm.project || '',
            debit: 0,
            credit: dbm.fee,
            remarks: `ค่าธรรมเนียมโอนอ้างอิง ${primaryDocNo} (${dbm.dbmNo || '-'})`,
            status: 'pending',
            sourceType: 'pv',
            disbursementId: dbm.id,
            pvNo: expressPvNo || undefined,
            dbmNo: dbm.dbmNo,
            createdAt: new Date().toISOString()
          });
        }
      }
    });

    if (syncedCount > 0) {
      try {
        await btcFlowWorkspace.batchUpsertUnifiedRecords(
          newTxs.map(tx => transactionToUnifiedRecord(tx))
        );
        setTransactions(prev => [...newTxs, ...prev].sort(compareTransactionsDesc));
        showToast(`เชื่อมโยงใบตั้งเบิก ${syncedCount} รายการ เข้าสู่สมุดบัญชีรายรับ-รายจ่ายเรียบร้อย!`);
      } catch (e: any) {
        console.error('Sync disbursements to ledger error:', e);
        handleWorkspaceSyncError(e, 'เชื่อมโยงลงสมุดบัญชีไม่สำเร็จ');
      }
    } else {
      showToast('รายการที่เลือกได้รับการเชื่อมโยงลงสมุดบัญชีครบถ้วนแล้ว', 'info');
    }
  };

  // Handler: Add or Update Transaction (including atomic paired inter-account transfer)
  const handleSaveTransaction = async (
    txData: Omit<Transaction, 'id' | 'createdAt'>,
    existingId?: string,
    pairedTxData?: Omit<Transaction, 'id' | 'createdAt'>
  ) => {
    const isPrivilegedRole = userRole === 'admin' || userRole === 'manager' || userRole === 'executive';
    const canCreateEntry =
      isPrivilegedRole ||
      (userRole !== 'staff' &&
        (!currentUser || hasTabPermission(currentUser, 'transactions') || hasTabPermission(currentUser, 'payment')));

    if (existingId && !isPrivilegedRole) {
      showToast('ไม่มีสิทธิ์แก้ไขรายการสมุดบัญชี GL', 'error');
      return;
    }
    if (!existingId && !canCreateEntry) {
      showToast('ไม่มีสิทธิ์บันทึกรายการเข้าสมุดบัญชี GL', 'error');
      return;
    }
    let entry: Transaction;
    let pairedEntry: Transaction | undefined;
    const nowIso = new Date().toISOString();
    const baseStamp = Date.now();

    let prevTxSnapshot: Transaction | undefined;
    if (existingId) {
      const prevTx = transactions.find(t => t.id === existingId);
      prevTxSnapshot = prevTx;
      if (
        prevTx &&
        (prevTx.sourceType === 'pv' ||
          prevTx.status === 'reconciled' ||
          prevTx.status === 'cleared' ||
          Boolean(prevTx.reversedFromId) ||
          Boolean(prevTx.expressPosted) ||
          transactions.some(t => t.reversedFromId === prevTx.id))
      ) {
        showToast('รายการที่ส่งจาก PV / กระทบยอด Statement แล้ว / กลับรายการแล้ว ถูกล็อกห้ามแก้ไขโดยตรง', 'error');
        return;
      }
      entry = {
        ...(prevTx || {}),
        ...txData,
        id: existingId
      };
    } else {
      const incomingDoc = (txData.docNo || '').trim();
      const isTxDocDuplicate =
        Boolean(incomingDoc) &&
        transactions.some(t => (t.docNo || '').trim().toUpperCase() === incomingDoc.toUpperCase());
      let resolvedDocNo = incomingDoc;
      if (!resolvedDocNo || isTxDocDuplicate) {
        const isTransfer = Boolean(
          pairedTxData ||
          (txData.category && (txData.category.includes('โอนระหว่างบัญชี') || txData.category.includes('ย้ายเงินสด')))
        );
        const dateRef = txData.isoDate || txData.date;
        if (isTransfer) {
          resolvedDocNo = generateTRNumber(transactions, dateRef);
        } else if ((txData.debit || 0) > 0 && (txData.credit || 0) === 0) {
          resolvedDocNo = generateRVNumber(transactions, dateRef);
        } else {
          resolvedDocNo = generateCombinedPVNumber(disbursements, transactions, dateRef);
        }
      }

      entry = {
        ...txData,
        docNo: resolvedDocNo,
        id: `tx_${baseStamp}_${Math.random().toString(36).substring(2, 7)}`,
        createdAt: nowIso
      };
      if (pairedTxData) {
        pairedEntry = {
          ...pairedTxData,
          docNo: resolvedDocNo,
          id: `tx_${baseStamp}_pair_${Math.random().toString(36).substring(2, 7)}`,
          createdAt: nowIso
        };
      }
    }

    try {
      if (pairedEntry) {
        await btcFlowWorkspace.atomicCommitRecords([
          { type: 'upsert', record: transactionToUnifiedRecord(entry, btcFlowWorkspace.getRecordVersion(entry.id)) },
          { type: 'upsert', record: transactionToUnifiedRecord(pairedEntry, btcFlowWorkspace.getRecordVersion(pairedEntry.id)) }
        ]);
      } else {
        await btcFlowWorkspace.upsertUnifiedRecord(
          transactionToUnifiedRecord(entry, btcFlowWorkspace.getRecordVersion(entry.id))
        );
      }

      const nextTransactions = existingId
        ? transactions.map(item => (item.id === existingId ? entry : item)).sort(compareTransactionsDesc)
        : pairedEntry
          ? [entry, pairedEntry, ...transactions].sort(compareTransactionsDesc)
          : [entry, ...transactions].sort(compareTransactionsDesc);

      setTransactions(nextTransactions);
      if (existingId) {
        showToast('แก้ไขรายการบัญชีเรียบร้อยแล้ว');
      } else if (pairedEntry) {
        showToast('บันทึกรายการโอนระหว่างบัญชีคู่ (Cr. ต้นทาง + Dr. ปลายทาง) สำเร็จ');
      } else {
        showToast('บันทึกรายการบัญชีใหม่สำเร็จ');
      }

      const affectedPlans: Array<{ taskId?: string; allowReopenIfUnclosed?: boolean }> = [];
      if (
        prevTxSnapshot?.plannedTaskId &&
        (prevTxSnapshot.plannedTaskId !== entry.plannedTaskId ||
          (prevTxSnapshot.planLinkMode === 'close_plan' && entry.planLinkMode !== 'close_plan'))
      ) {
        affectedPlans.push({
          taskId: prevTxSnapshot.plannedTaskId,
          allowReopenIfUnclosed: prevTxSnapshot.planLinkMode === 'close_plan'
        });
      }
      if (entry.plannedTaskId) {
        affectedPlans.push({
          taskId: entry.plannedTaskId,
          allowReopenIfUnclosed: false
        });
      }
      await syncPlanTasksAfterMutation(disbursements, nextTransactions, affectedPlans);

      setEditingTransaction(null);
      resetNewTxInitials();
      setIsTxFormDirty(false);
    } catch (e: any) {
      console.error('Save transaction error:', e);
      handleWorkspaceSyncError(e, 'บันทึกข้อมูลสมุดบัญชีไม่สำเร็จ');
    }
  };

  // Handler: Delete Transaction
  const handleDeleteTransaction = async (id: string) => {
    if (userRole === 'user' || userRole === 'staff') {
      showToast('ไม่มีสิทธิ์ลบรายการสมุดบัญชี GL', 'error');
      return;
    }
    const targetTx = transactions.find(t => t.id === id);
    if (!targetTx) return;

    if (
      targetTx.sourceType === 'pv' ||
      targetTx.status === 'reconciled' ||
      targetTx.status === 'cleared' ||
      Boolean(targetTx.reversedFromId) ||
      Boolean(targetTx.expressPosted) ||
      transactions.some(t => t.reversedFromId === targetTx.id)
    ) {
      showToast('ห้ามลบรายการที่ส่งจาก PV หรือกระทบยอด Statement แล้ว กรุณาใช้วิธีกลับรายการบัญชี (Reversal Entry)', 'error');
      return;
    }

    try {
      await btcFlowWorkspace.softDeleteRecord(
        id,
        extractFiscalYearFromDate(targetTx.isoDate || targetTx.date),
        currentUser?.name || 'System'
      );

      const nextTransactions = transactions.filter(t => t.id !== id);
      setTransactions(nextTransactions);
      showToast('ย้ายรายการบัญชีลงถังขยะเรียบร้อยแล้ว (สามารถกู้คืนได้)');

      if (targetTx.plannedTaskId) {
        await syncPlanTasksAfterMutation(disbursements, nextTransactions, [
          {
            taskId: targetTx.plannedTaskId,
            allowReopenIfUnclosed: targetTx.planLinkMode === 'close_plan'
          }
        ]);
      }

      const txSlipId = extractDriveFileId(targetTx.paymentSlipUrl);
      if (txSlipId) {
        const stillUsedByDbm = disbursements.some(
          d => extractDriveFileId(d.paymentSlipUrl) === txSlipId || extractDriveFileId(d.documentLink) === txSlipId
        );
        const stillUsedByOtherTx = transactions.some(
          t => t.id !== id && extractDriveFileId(t.paymentSlipUrl) === txSlipId
        );
        if (!stillUsedByDbm && !stillUsedByOtherTx) {
          deleteFileFromDrive(txSlipId).catch(console.error);
        }
      }
    } catch (e: any) {
      console.error('Delete transaction error:', e);
      handleWorkspaceSyncError(e, 'ลบรายการบัญชีไม่สำเร็จ');
    }
  };

  // Handler: Audited GL Reversal Entry
  const handleVoidTransaction = async (id: string, reason: string) => {
    if (userRole === 'user' || userRole === 'staff') {
      showToast('ไม่มีสิทธิ์กลับรายการสมุดบัญชี GL', 'error');
      return;
    }
    const targetTx = transactions.find(t => t.id === id);
    if (!targetTx) return;
    if (!reason.trim()) {
      showToast('กรุณาระบุเหตุผลการกลับรายการ', 'error');
      return;
    }
    if (targetTx.reversedFromId || transactions.some(t => t.reversedFromId === id)) {
      showToast('รายการนี้ถูกกลับรายการไปแล้ว', 'info');
      return;
    }

    const nowIso = new Date().toISOString();
    const actor = currentUser?.name || 'System';
    const todayThai = `${new Date().getDate()}/${new Date().getMonth() + 1}/${new Date().getFullYear() + 543}`;
    const reversalTx: Transaction = {
      id: `tx_rev_${id}_${Date.now()}`,
      company: targetTx.company || '',
      date: todayThai,
      isoDate: nowIso.slice(0, 10),
      docNo: `REV-${targetTx.docNo && targetTx.docNo !== '-' ? targetTx.docNo : id.slice(-6).toUpperCase()}`,
      description: `[กลับรายการ/Void] ${targetTx.description}`,
      category: targetTx.category,
      account: targetTx.account,
      project: targetTx.project,
      debit: targetTx.credit || 0,
      credit: targetTx.debit || 0,
      remarks: `กลับรายการ (Reversal): ${reason.trim()} | อ้างอิง ${targetTx.docNo || id} | โดย ${actor}`,
      status: 'cleared',
      sourceType: targetTx.sourceType,
      disbursementId: targetTx.disbursementId,
      pvNo: targetTx.pvNo,
      dbmNo: targetTx.dbmNo,
      payeeName: targetTx.payeeName,
      reversedFromId: id,
      voidReason: reason.trim(),
      voidedAt: nowIso,
      voidedBy: actor,
      createdAt: nowIso
    };

    try {
      await btcFlowWorkspace.upsertUnifiedRecord(transactionToUnifiedRecord(reversalTx));
      const nextTransactions = [reversalTx, ...transactions].sort(compareTransactionsDesc);
      setTransactions(nextTransactions);
      showToast(`สร้างรายการกลับบัญชี ${reversalTx.docNo} เรียบร้อยแล้ว`);

      if (targetTx.plannedTaskId) {
        await syncPlanTasksAfterMutation(disbursements, nextTransactions, [
          {
            taskId: targetTx.plannedTaskId,
            allowReopenIfUnclosed: targetTx.planLinkMode === 'close_plan'
          }
        ]);
      }
    } catch (e: any) {
      console.error('Void transaction error:', e);
      handleWorkspaceSyncError(e, 'สร้างรายการกลับบัญชีไม่สำเร็จ');
    }
  };

  // Handler: Mark records as posted to Express accounting software
  const handleMarkExpressPosted = async (ids: string[]) => {
    if (ids.length === 0) return;
    const nowIso = new Date().toISOString();
    const idSet = new Set(ids);

    const updatedDbms = disbursements
      .filter(d => idSet.has(d.id))
      .map(d => ({ ...d, expressPosted: true, expressPostedAt: nowIso }));
    const updatedTxs = transactions
      .filter(t => idSet.has(t.id) || (t.disbursementId && idSet.has(t.disbursementId)))
      .map(t => ({ ...t, expressPosted: true, expressPostedAt: nowIso }));

    if (updatedDbms.length === 0 && updatedTxs.length === 0) return;

    const ops: AtomicRecordOperation[] = [
      ...updatedDbms.map(d => ({
        type: 'upsert' as const,
        record: disbursementToUnifiedRecord(d, btcFlowWorkspace.getRecordVersion(d.id))
      })),
      ...updatedTxs.map(t => ({
        type: 'upsert' as const,
        record: transactionToUnifiedRecord(t, btcFlowWorkspace.getRecordVersion(t.id))
      }))
    ];

    try {
      await btcFlowWorkspace.atomicCommitRecords(ops);
      const dbmMap = new Map(updatedDbms.map(d => [d.id, d]));
      const txMap = new Map(updatedTxs.map(t => [t.id, t]));
      if (dbmMap.size > 0) {
        setDisbursements(prev => prev.map(d => dbmMap.get(d.id) || d));
      }
      if (txMap.size > 0) {
        setTransactions(prev => prev.map(t => txMap.get(t.id) || t));
      }
      showToast(`ทำเครื่องหมายส่งเข้าโปรแกรมบัญชี Express แล้ว (${updatedDbms.length + updatedTxs.length} รายการ)`);
    } catch (e: any) {
      console.error('Mark Express posted error:', e);
      handleWorkspaceSyncError(e, 'อัปเดตสถานะส่งเข้า Express ไม่สำเร็จ');
    }
  };

  // Handler: Tasks (Remote-First Commit + Clear Error Feedback)
  const handleToggleTask = async (id: string) => {
    const existing = todoTasks.find(t => t.id === id);
    if (!existing) return;
    const nextCompleted = !existing.completed;
    const updatedTask: TodoTask = {
      ...existing,
      completed: nextCompleted,
      updatedBy: currentUser?.name || 'System',
      updatedAt: new Date().toISOString()
    };

    try {
      await btcFlowWorkspace.upsertTodoTask(updatedTask);
      setTodoTasks(prev => prev.map(task => (task.id === id ? updatedTask : task)));
      showToast(nextCompleted ? 'ทำเครื่องหมายว่าเสร็จสิ้นแล้ว' : 'เปลี่ยนสถานะเป็นรอดำเนินการ');
    } catch (e: any) {
      console.error('Toggle task error:', e);
      handleWorkspaceSyncError(e, 'อัปเดตสถานะงานไม่สำเร็จ');
    }
  };

  const handleAddTask = async (newTask: Omit<TodoTask, 'id' | 'createdAt'>) => {
    const nowIso = new Date().toISOString();
    const actor = currentUser?.name || 'System';
    const task: TodoTask = {
      ...newTask,
      id: `task_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: nowIso,
      createdBy: actor,
      updatedBy: actor,
      updatedAt: nowIso
    };

    try {
      await btcFlowWorkspace.upsertTodoTask(task);
      setTodoTasks(prev => [task, ...prev]);
      showToast('เพิ่มงาน/กำหนดการใหม่สำเร็จ');
    } catch (e: any) {
      console.error('Add task error:', e);
      handleWorkspaceSyncError(e, 'เพิ่มกำหนดการไม่สำเร็จ');
    }
  };

  const handleUpdateTask = async (updatedTask: TodoTask) => {
    const stampedTask: TodoTask = {
      ...updatedTask,
      updatedBy: currentUser?.name || 'System',
      updatedAt: new Date().toISOString()
    };

    try {
      await btcFlowWorkspace.upsertTodoTask(stampedTask);
      setTodoTasks(prev => prev.map(t => (t.id === updatedTask.id ? stampedTask : t)));
      showToast('อัปเดตกำหนดการเรียบร้อยแล้ว');
    } catch (e: any) {
      console.error('Update task error:', e);
      handleWorkspaceSyncError(e, 'อัปเดตกำหนดการไม่สำเร็จ');
    }
  };

  const handleRescheduleDisbursement = async (id: string, newDueDate: string, reason?: string, rescheduledBy?: string) => {
    const currentDbm = disbursements.find(d => d.id === id);
    if (!currentDbm) return;

    const original = currentDbm.originalDueDate || currentDbm.dueDate || currentDbm.entryDate;
    const updatedDbm: Disbursement = {
      ...currentDbm,
      originalDueDate: original,
      dueDate: newDueDate,
      rescheduleReason: reason || 'ขอเลื่อนกำหนดจ่าย',
      rescheduledAt: new Date().toISOString(),
      rescheduledBy: rescheduledBy || currentUser?.name || 'ฝ่ายการเงิน / ผู้บริหาร',
      remarks: reason ? `${currentDbm.remarks || ''} (เลื่อนจ่ายเป็น ${newDueDate}: ${reason})`.trim() : currentDbm.remarks
    };

    try {
      await btcFlowWorkspace.upsertUnifiedRecord(
        disbursementToUnifiedRecord(updatedDbm, btcFlowWorkspace.getRecordVersion(updatedDbm.id))
      );
      setDisbursements(prev => prev.map(d => (d.id === id ? updatedDbm : d)));
      showToast(`เลื่อนกำหนดจ่ายใบเบิกเป็นวันที่ ${newDueDate} เรียบร้อยแล้ว (บันทึกประวัติการเลื่อน)`);
    } catch (e: any) {
      console.error('Reschedule disbursement error:', e);
      handleWorkspaceSyncError(e, 'บันทึกการเลื่อนกำหนดจ่ายไม่สำเร็จ');
    }
  };

  const handleDeleteTask = async (id: string) => {
    if (userRole === 'user' || userRole === 'staff') {
      showToast('ไม่มีสิทธิ์ลบกำหนดจ่ายหรือภาระงาน (ติดต่อผู้จัดการ/ผู้ดูแลระบบ)', 'error');
      return;
    }

    try {
      await btcFlowWorkspace.deleteTodoTask(id);
      setTodoTasks(prev => prev.filter(t => t.id !== id));
      showToast('ย้ายกำหนดการลงถังขยะเรียบร้อยแล้ว (สามารถกู้คืนได้)');
    } catch (e: any) {
      console.error('Delete task error:', e);
      handleWorkspaceSyncError(e, 'ลบกำหนดการไม่สำเร็จ');
    }
  };

  // Handler: Open GL Transactions CSV Export Modal (with date range picker)
  const handleExportCSV = (customTransactions?: Transaction[], filenameSuffix?: string) => {
    if (userRole === 'user' || userRole === 'staff') {
      showToast('ไม่มีสิทธิ์ส่งออกข้อมูลสมุดบัญชี CSV', 'error');
      return;
    }
    setTxExportModal({
      open: true,
      scopedTransactions: Array.isArray(customTransactions) ? customTransactions : undefined,
      filenameSuffix
    });
  };

  // Handler: Import Transactions with Smart Upsert
  const handleImportTransactions = async (
    newTxs: Transaction[], 
    stats: UpsertResult<Transaction>
  ) => {
    const sorted = [...newTxs].sort(compareTransactionsDesc);
    setTransactions(sorted);
    showToast(`นำเข้าสำเร็จ: อัปเดตรายการเดิม ${stats.updated} รายการ, เพิ่มใหม่ ${stats.added} รายการ`);

    try {
      await btcFlowWorkspace.batchUpsertUnifiedRecords(
        sorted.map((tx) => transactionToUnifiedRecord(tx))
      );
      if (await isWorkspaceReady()) {
        showToast(`บันทึกข้อมูล ${sorted.length} รายการเรียบร้อยแล้ว ✓`);
      }
    } catch (e: any) {
      console.error('Import transactions error:', e);
      showToast('นำเข้าสำเร็จ แต่บันทึกลงเครื่องไม่สำเร็จ: ' + e.message);
    }
  };

  // Handler: Import Disbursements with Smart Upsert
  const handleImportDisbursements = async (
    newDbms: Disbursement[], 
    stats: UpsertResult<Disbursement>
  ) => {
    const sorted = [...newDbms].sort(compareDisbursementsDesc);
    setDisbursements(sorted);
    showToast(`นำเข้าระบบเบิกจ่ายสำเร็จ: อัปเดตข้อมูลเดิม ${stats.updated} ใบ, เพิ่มใหม่ ${stats.added} ใบ`);

    try {
      await btcFlowWorkspace.batchUpsertUnifiedRecords(
        sorted.map((d) => disbursementToUnifiedRecord(d))
      );
      if (await isWorkspaceReady()) {
        showToast(`บันทึกใบตั้งเบิก ${sorted.length} รายการเรียบร้อยแล้ว ✓`);
      }
    } catch (e: any) {
      console.error('Import disbursements error:', e);
      showToast('นำเข้าสำเร็จ แต่บันทึกลงเครื่องไม่สำเร็จ: ' + e.message);
    }
  };

  // Handler: Admin-only system wipe (clear sample/business records & keep only 1 Admin)
  const handleSystemReset = async (options: {
    clearBusinessData: boolean;
    clearOtherUsers: boolean;
  }): Promise<{ success: boolean; message: string }> => {
    if (!currentUser || currentUser.role !== 'admin') {
      return { success: false, message: 'สงวนสิทธิ์เฉพาะ Admin (สิทธิ์สูงสุด) เท่านั้น' };
    }

    try {
      if (options.clearBusinessData) {
        setTransactions([]);
        setDisbursements([]);
        setTodoTasks([]);
        setSelectedProjectFilter('all');
        setTxSearchFilter('');
        if (typeof window !== 'undefined') {
          localStorage.removeItem('btc_google_master_cache');
          localStorage.removeItem('btc_transactions');
          localStorage.removeItem('btc_disbursements');
          localStorage.removeItem('btc_todo_tasks');
          localStorage.removeItem('btc_local_transactions_v1');
          localStorage.removeItem('btc_local_disbursements_v1');
          localStorage.removeItem('btc_local_todo_tasks_v1');
        }
        const wsDataRes = await btcFlowWorkspace.clearAllBusinessData();
        if (!wsDataRes.success) {
          return {
            success: false,
            message: `ล้างข้อมูลหน้าจอแล้ว แต่ล้างข้อมูลในระบบไม่สำเร็จ: ${wsDataRes.error}`
          };
        }
      }

      if (options.clearOtherUsers) {
        const userRes = await resetUsersToSingleAdmin(currentUser);
        if (userRes.user) {
          setCurrentUser(userRes.user);
          setUserRole('admin');
        }
        setPendingUsersCount(0);
        if (!userRes.success) {
          return {
            success: false,
            message: userRes.message || 'ไม่สามารถล้างรายชื่อผู้ใช้ได้'
          };
        }
      }

      const msg = options.clearBusinessData && options.clearOtherUsers
        ? 'ล้างข้อมูลตัวอย่างทั้งหมดและคงเหลือ Admin (สิทธิ์สูงสุด) 1 คนเรียบร้อยแล้ว'
        : options.clearOtherUsers
          ? 'ล้างผู้ใช้งานอื่นทั้งหมดและคงเหลือ Admin 1 คนเรียบร้อยแล้ว'
          : 'ล้างข้อมูลธุรกรรม/ใบเบิก/ภาระงานทั้งหมดเรียบร้อยแล้ว';
      showToast(msg);
      return { success: true, message: msg };
    } catch (err: any) {
      return { success: false, message: err?.message || 'เกิดข้อผิดพลาดระหว่างล้างข้อมูลระบบ' };
    }
  };

  return (
    <DatabaseSuggestionsProvider
      transactions={transactions}
      disbursements={disbursements}
      todoTasks={todoTasks}
    >
      <div className="flex h-screen bg-[#f8fafc] text-slate-900 overflow-hidden antialiased print:h-auto print:overflow-visible print:bg-white">
      
      {/* Toast Notification */}
      {toastState && (
        <div
          className={`fixed bottom-6 right-6 z-60 px-4 py-2.5 rounded-xl shadow-lg border flex items-center gap-2.5 print:hidden max-w-md bg-white text-slate-900 ${
            toastState.type === 'error'
              ? 'border-rose-200 ring-1 ring-rose-100'
              : toastState.type === 'info'
                ? 'border-sky-200 ring-1 ring-sky-100'
                : 'border-emerald-200 ring-1 ring-emerald-100'
          }`}
        >
          {toastState.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          ) : toastState.type === 'info' ? (
            <Info className="w-4 h-4 text-sky-600 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          )}
          <span className="text-xs font-medium leading-snug">{toastState.message}</span>
        </div>
      )}

      {/* Sidebar Navigation */}
      <Sidebar
        currentTab={currentTab}
        onSelectTab={handleNavigateTab}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onOpenAI={() => handleNavigateTab('ai_analysis')}
        onExportCSV={handleExportCSV}
        onImportCSVClick={() => {
          setImportTarget('auto');
          setIsImportModalOpen(true);
        }}
        userRole={userRole}
        currentUser={currentUser}
        totalTransactionsCount={transactions.length}
        pendingTasksCount={pendingTasksCount}
        disbursementsCount={disbursements.length}
        pendingDisbursementsCount={pendingDisbursementsCount}
        pendingApprovalCount={pendingApprovalCount}
        pendingUsersCount={pendingUsersCount}
        netBalance={financialSummary.finalBalance}
      />

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-y-auto print:h-auto print:overflow-visible">
        
        {/* Top Header Bar */}
        <Header
          currentTab={currentTab}
          onOpenMobileMenu={() => setIsMobileSidebarOpen(true)}
          onOpenAI={() => handleNavigateTab('ai_analysis')}
          onOpenTrashAudit={(tab) => setTrashAuditModal({ open: true, tab: tab || 'trash' })}
          userRole={userRole}
          currentUser={currentUser}
        />

        {(isLoadingData || progressiveSyncStatus) ? (
          <div className="bg-white border-b border-slate-200 px-3 sm:px-4 lg:px-5 py-1.5 flex items-center gap-2 text-xs text-slate-600 shrink-0 print:hidden">
            <Loader2 className="w-3.5 h-3.5 text-[#005aa9] animate-spin shrink-0" />
            <span>{progressiveSyncStatus || 'กำลังโหลดข้อมูลในเบราว์เซอร์...'}</span>
          </div>
        ) : null}

        {/* Main View Area */}
        <main className="flex-1 w-full px-3 sm:px-4 lg:px-5 py-4">
          {currentUser && !hasTabPermission(currentUser, currentTab) ? (
            <div className="max-w-md mx-auto my-16 p-8 bg-white border border-slate-200 rounded-2xl shadow-sm text-center">
              <div className="w-14 h-14 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto mb-4 text-rose-500">
                <ShieldAlert className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-slate-800">ไม่มีสิทธิ์เข้าถึงเมนูนี้</h3>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                บัญชีของคุณ (<strong>{currentUser.name}</strong> - บทบาท <span className="uppercase font-semibold">{currentUser.role}</span>) ไม่ได้รับอนุญาตให้เข้าถึงหน้านี้ กรุณาติดต่อผู้ดูแลระบบ (Admin) เพื่อขอสิทธิ์การใช้งาน
              </p>
              <div className="mt-6 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => handleNavigateTab(currentUser.role === 'user' ? 'disbursements' : 'dashboard')}
                  className="px-4 py-2 bg-[#005aa9] hover:bg-[#004a8c] text-white text-xs font-semibold rounded-lg shadow-sm transition-colors cursor-pointer"
                >
                  กลับสู่หน้าหลักที่ได้รับสิทธิ์
                </button>
              </div>
            </div>
          ) : (
            <>
              {!isNewDisbursementModalOpen && (pendingFuelHandoffs.length > 0 || pendingProcurementHandoffs.length > 0) && (
                <section
                  aria-label="คิวชุดวางบิลและงวดเบิกผู้รับเหมาที่ตรวจผ่านแล้ว"
                  className="mb-4 rounded-xl border border-slate-200 bg-white print:hidden"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="h-4 w-4 shrink-0 text-[#0F4C81]" aria-hidden="true" />
                      <span className="text-xs font-semibold text-slate-900">
                        คิวชุดวางบิลและงวดเบิกผู้รับเหมาที่ตรวจผ่านแล้ว ({pendingFuelHandoffs.length + pendingProcurementHandoffs.length} รายการ)
                      </span>
                      <span className="hidden sm:inline text-xs text-slate-500">
                        {[
                          (() => {
                            const c = pendingProcurementHandoffs.filter((h) => h.sourceType === 'billing' && h.materialTrack !== 'fuel' && h.billingLeg !== 'freight').length;
                            return c > 0 ? `วางบิลวัสดุ ${c}` : '';
                          })(),
                          (() => {
                            const c = pendingProcurementHandoffs.filter((h) => h.sourceType === 'billing' && h.materialTrack === 'fuel').length;
                            return c > 0 ? `ค่าน้ำมัน ${c}` : '';
                          })(),
                          (() => {
                            const c = pendingProcurementHandoffs.filter((h) => h.sourceType === 'billing' && h.billingLeg === 'freight').length;
                            return c > 0 ? `ขนส่ง ${c}` : '';
                          })(),
                          (() => {
                            const c = pendingProcurementHandoffs.filter((h) => h.sourceType === 'ipc').length;
                            return c > 0 ? `งวดงาน IPC ${c}` : '';
                          })(),
                        ].filter(Boolean).join(' · ') || 'รอสร้างใบขอตั้งเบิก (DBM)'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowHandoffQueue((prev) => !prev)}
                      className="text-xs font-medium text-[#0F4C81] hover:underline cursor-pointer"
                    >
                      {showHandoffQueue ? 'ซ่อนรายการ' : 'เปิดดูรายการ'}
                    </button>
                  </div>

                  {showHandoffQueue && (
                    <div className="border-t border-slate-100 divide-y divide-slate-100">
                      {(showAllProcurementHandoffs ? pendingProcurementHandoffs : pendingProcurementHandoffs.slice(0, 3)).map((handoff) => (
                        <div
                          key={handoff.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-50/70 transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono font-semibold text-slate-900">{handoff.sourceDocumentNo}</span>
                              <span className="text-slate-400">·</span>
                              <span className="text-[#0F4C81] font-medium">
                                {handoff.sourceType === 'ipc'
                                  ? DOCUMENT_LABELS.IPC
                                  : handoff.materialTrack === 'fuel'
                                    ? 'วางบิลค่าน้ำมัน (VR)'
                                    : handoff.billingLeg === 'freight'
                                      ? DOCUMENT_LABELS.FRT
                                      : DOCUMENT_LABELS.VR}
                              </span>
                              <span className="text-slate-400">·</span>
                              <span className="text-slate-700 truncate">{handoff.supplier.name}</span>
                            </div>
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              {handoff.project.name} · ครบกำหนด {formatThaiDateDisplay(handoff.dueDate)}
                            </p>
                          </div>
                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                            <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                              {handoff.totalNet.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท
                            </span>
                            <button
                              type="button"
                              onClick={() => handleOpenProcurementHandoff(handoff)}
                              className="inline-flex items-center justify-center rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0c3d68] transition-colors cursor-pointer whitespace-nowrap"
                            >
                              สร้างใบขอตั้งเบิก
                            </button>
                          </div>
                        </div>
                      ))}

                      {(showAllFuelHandoffs ? pendingFuelHandoffs : pendingFuelHandoffs.slice(0, 3)).map((handoff) => (
                        <div
                          key={handoff.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-50/70 transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono font-semibold text-slate-900">{handoff.sourceDocumentNo}</span>
                              <span className="text-slate-400">·</span>
                              <span className="text-emerald-700 font-medium">
                                {handoff.sourceType === 'receipt' ? 'รับเข้าน้ำมัน' : 'เบิกจ่ายน้ำมัน'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">{handoff.project.name}</p>
                          </div>
                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                            <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                              {handoff.totalNet.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท
                            </span>
                            <button
                              type="button"
                              onClick={() => handleOpenFuelHandoff(handoff)}
                              className="inline-flex items-center justify-center rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              สร้างใบเบิก
                            </button>
                          </div>
                        </div>
                      ))}

                      {(pendingProcurementHandoffs.length > 3 || pendingFuelHandoffs.length > 3) && (
                        <div className="px-4 py-2 bg-slate-50/60 flex items-center gap-4 text-xs">
                          {pendingProcurementHandoffs.length > 3 && (
                            <button
                              type="button"
                              onClick={() => setShowAllProcurementHandoffs((prev) => !prev)}
                              className="font-medium text-[#0F4C81] hover:underline cursor-pointer"
                            >
                              {showAllProcurementHandoffs ? 'ย่อรายการจัดซื้อ' : `ดูจัดซื้อทั้งหมด (${pendingProcurementHandoffs.length})`}
                            </button>
                          )}
                          {pendingFuelHandoffs.length > 3 && (
                            <button
                              type="button"
                              onClick={() => setShowAllFuelHandoffs((prev) => !prev)}
                              className="font-medium text-emerald-700 hover:underline cursor-pointer"
                            >
                              {showAllFuelHandoffs ? 'ย่อรายการน้ำมัน' : `ดูน้ำมันทั้งหมด (${pendingFuelHandoffs.length})`}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}
              {isNewDisbursementModalOpen && (
                <NewDisbursementModal
                  layoutMode="inline"
                  isOpen={true}
                  backLabel={getReturnTabLabel(dbmFormOriginTab || currentTab)}
                  onClose={closeDbmInlineForm}
                  onSave={handleSaveDisbursement}
                  onDirtyChange={setIsDisbursementFormDirty}
                  editingDisbursement={editingDisbursement}
                  disbursements={disbursements}
                  transactions={transactions}
                  todoTasks={todoTasks}
                  initialPlanTask={preselectedPlanTask}
                  initialDisbursement={newDisbursementInitialData}
                  projectsList={projectsList}
                  companiesList={companiesList}
                  accountsList={accountsList}
                />
              )}
              <div className={isNewDisbursementModalOpen ? 'hidden' : undefined}>
              {currentTab === 'dashboard' && (
            <DashboardView
              transactions={transactions}
              disbursements={disbursements}
              todoTasks={todoTasks}
              userRole={userRole}
              onNavigateTab={handleNavigateTab}
              onOpenPendingApprovals={() => {
                handleNavigateTab('pending_approvals');
                setApprovalsPresetFilter('pending_review');
              }}
              onOpenReportsTab={(sub) => {
                setReportSubTab(sub);
                handleNavigateTab('reports');
              }}
              onFilterProject={(p) => setSelectedProjectFilter(p)}
              onRescheduleDisbursement={handleRescheduleDisbursement}
            />
          )}

          {currentTab === 'pending_approvals' && (
            <TodoistView
              viewMode="approvals"
              tasks={todoTasks}
              disbursements={disbursements}
              transactions={transactions}
              projectsList={projectsList}
              companiesList={companiesList}
              userRole={userRole}
              initialWorkflowFilter={approvalsPresetFilter}
              onToggleTask={handleToggleTask}
              onAddTask={handleAddTask}
              onUpdateTask={handleUpdateTask}
              onDeleteTask={handleDeleteTask}
              onViewDisbursement={(d) => {
                setSelectedDisbursement(d);
                setIsDisbursementDetailOpen(true);
              }}
              onReviewDisbursement={(d) => {
                setReviewingDisbursement(d);
              }}
              onRecordPaperApproval={handleRecordPaperApproval}
              onTransferDisbursement={(d) => {
                setTransferDisbursement(d);
                setIsRecordTransferModalOpen(true);
              }}
              onRescheduleDisbursement={handleRescheduleDisbursement}
              onOpenNewDbmFromPlan={handleOpenNewDbmFromPlan}
              onOpenNewTx={handleOpenNewTx}
              onNavigateTab={handleNavigateTab}
            />
          )}

          {currentTab === 'todoist' && (
            <TodoistView
              viewMode="plans"
              tasks={todoTasks}
              disbursements={disbursements}
              transactions={transactions}
              projectsList={projectsList}
              companiesList={companiesList}
              userRole={userRole}
              initialWorkflowFilter="all"
              onToggleTask={handleToggleTask}
              onAddTask={handleAddTask}
              onUpdateTask={handleUpdateTask}
              onDeleteTask={handleDeleteTask}
              onViewDisbursement={(d) => {
                setSelectedDisbursement(d);
                setIsDisbursementDetailOpen(true);
              }}
              onReviewDisbursement={(d) => {
                setReviewingDisbursement(d);
              }}
              onRecordPaperApproval={handleRecordPaperApproval}
              onTransferDisbursement={(d) => {
                setTransferDisbursement(d);
                setIsRecordTransferModalOpen(true);
              }}
              onRescheduleDisbursement={handleRescheduleDisbursement}
              onOpenNewDbmFromPlan={handleOpenNewDbmFromPlan}
              onOpenNewTx={handleOpenNewTx}
              onNavigateTab={handleNavigateTab}
            />
          )}

          {currentTab === 'disbursements' && (
              <DisbursementsView
                disbursements={disbursements}
                transactions={transactions}
                userRole={userRole}
                onAddDisbursement={() => {
                  setEditingDisbursement(null);
                  setPreselectedPlanTask(null);
                  setNewDisbursementInitialData(null);
                  setDbmFormOriginTab('disbursements');
                  setIsDisbursementFormDirty(false);
                  setIsNewDisbursementModalOpen(true);
                }}
                onEditDisbursement={(d) => {
                  setEditingDisbursement(d);
                  setPreselectedPlanTask(null);
                  setNewDisbursementInitialData(null);
                  setDbmFormOriginTab('disbursements');
                  setIsDisbursementFormDirty(false);
                  setIsNewDisbursementModalOpen(true);
                }}
                onDeleteDisbursement={handleDeleteDisbursement}
                onVoidDisbursement={handleVoidDisbursement}
                onViewDisbursement={(d) => {
                  setSelectedDisbursement(d);
                  setIsDisbursementDetailOpen(true);
                }}
                onGoToSource={handleGoToSource}
                onOpenTransferModal={(d) => {
                  setTransferDisbursement(d);
                  setIsRecordTransferModalOpen(true);
                }}
                onTogglePaid={handleTogglePaidDisbursement}
                onSyncToLedger={handleSyncDisbursementsToLedger}
                onImportCSV={() => {
                  setImportTarget('disbursements');
                  setIsImportModalOpen(true);
                }}
                onApproveDisbursement={handleApproveDisbursement}
              />
          )}

          {currentTab === 'payment' && (
            <PaymentView
              disbursements={disbursements}
              transactions={transactions}
              onConfirmPayment={handleConfirmPayment}
              onRecordPaperApproval={handleRecordPaperApproval}
              onSyncToLedger={handleSyncDisbursementsToLedger}
              onOpenNewTx={handleOpenNewTx}
              accountsList={accountsList}
              userRole={userRole}
              onNavigateTab={handleNavigateTab}
              onViewTransactionInLedger={(searchDoc) => {
                setTxSearchFilter(searchDoc);
                handleNavigateTab('transactions');
              }}
            />
          )}


          {currentTab === 'transactions' && (
            <TransactionsView
              transactions={transactions}
              disbursements={disbursements}
              userRole={userRole}
              onOpenNewTx={handleOpenNewTx}
              onEditTx={(tx) => {
                setEditingTransaction(tx);
                resetNewTxInitials();
                setIsTxFormDirty(false);
                setIsNewTxModalOpen(true);
              }}
              onDeleteTx={handleDeleteTransaction}
              onVoidTx={handleVoidTransaction}
              onReconcileTx={handleReconcileTransaction}
              onBatchReconcile={handleBatchReconcile}
              onViewPV={(dbm) => {
                setSelectedDisbursement(dbm);
                setIsDisbursementDetailOpen(true);
              }}
              onExportCSV={handleExportCSV}
              initialProjectFilter={selectedProjectFilter}
              initialSearch={txSearchFilter}
              currentUserName={currentUser?.name}
            />
          )}

          {currentTab === 'projects' && (
            <ProjectsView
              transactions={transactions}
              disbursements={disbursements}
              selectedProjectName={selectedProjectFilter !== 'all' ? selectedProjectFilter : undefined}
              onSelectProject={(p) => setSelectedProjectFilter(p)}
            />
          )}

          {currentTab === 'accounts' && (
            <AccountsView
              transactions={transactions}
              disbursements={disbursements}
              userRole={userRole}
              currentUserName={currentUser?.name}
              onReconcileTx={handleReconcileTransaction}
              onBatchReconcile={handleBatchReconcile}
              onViewDisbursement={(dbm) => {
                setSelectedDisbursement(dbm);
                setIsDisbursementDetailOpen(true);
              }}
              onOpenNewTx={handleOpenNewTx}
            />
          )}

          {currentTab === 'tax_summary' && (
            <TaxSummaryView
              transactions={transactions}
              disbursements={disbursements}
              onMarkExpressPosted={handleMarkExpressPosted}
            />
          )}

          {currentTab === 'reports' && (
            <ReportsView
              transactions={transactions}
              disbursements={disbursements}
              onExportCSV={handleExportCSV}
              initialReportType={reportSubTab}
              selectedProjectName={selectedProjectFilter !== 'all' ? selectedProjectFilter : undefined}
              onSelectProject={(p) => setSelectedProjectFilter(p)}
            />
          )}

          {currentTab === 'ai_analysis' && (
            <AIAnalysisView
              transactions={transactions}
              userRole={userRole}
              onNavigateTab={handleNavigateTab}
              onFilterProject={(p) => setSelectedProjectFilter(p)}
            />
          )}

              </div>
            </>
          )}
        </main>
      </div>

      {/* Modals */}

      <DisbursementDetailModal
        isOpen={isDisbursementDetailOpen}
        onClose={() => {
          setIsDisbursementDetailOpen(false);
          setSelectedDisbursement(null);
        }}
        disbursement={selectedDisbursement}
        onEdit={(d) => {
          setIsDisbursementDetailOpen(false);
          setSelectedDisbursement(null);
          setEditingDisbursement(d);
          setPreselectedPlanTask(null);
          setNewDisbursementInitialData(null);
          setDbmFormOriginTab(currentTab);
          setIsDisbursementFormDirty(false);
          setIsNewDisbursementModalOpen(true);
        }}
        onOpenTransferModal={(d) => {
          setIsDisbursementDetailOpen(false);
          setTransferDisbursement(d);
          setIsRecordTransferModalOpen(true);
        }}
        onOpenReviewModal={(d) => {
          setIsDisbursementDetailOpen(false);
          setReviewingDisbursement(d);
        }}
        onGoToSource={handleGoToSource}
      />

      <ReviewApprovalModal
        isOpen={!!reviewingDisbursement}
        disbursement={reviewingDisbursement}
        onClose={() => setReviewingDisbursement(null)}
        onApprove={handleApproveDisbursement}
      />

      <RecordPaymentModal
        isOpen={isRecordTransferModalOpen}
        onClose={() => {
          setIsRecordTransferModalOpen(false);
          setTransferDisbursement(null);
        }}
        disbursement={transferDisbursement}
        disbursements={disbursements}
        onConfirmPayment={handleConfirmPayment}
        accountsList={accountsList}
      />

      {isNewTxModalOpen && (
        <NewTransactionModal
          layoutMode="modal"
          isOpen={true}
          onClose={() => {
            setIsNewTxModalOpen(false);
            setEditingTransaction(null);
            resetNewTxInitials();
            setIsTxFormDirty(false);
          }}
          onSave={handleSaveTransaction}
          onDirtyChange={setIsTxFormDirty}
          editingTransaction={editingTransaction}
          initialType={newTxInitialType}
          initialCompany={newTxInitialCompany}
          initialAccount={newTxInitialAccount}
          initialDescription={newTxInitialDescription}
          initialAmount={newTxInitialAmount}
          initialDate={newTxInitialDate}
          initialPlanTaskId={newTxInitialPlanTaskId}
          disbursements={disbursements}
          todoTasks={todoTasks}
          existingTransactions={transactions}
          projectsList={projectsList}
          accountsList={accountsList}
          companiesList={companiesList}
        />
      )}

      <AIAssistantModal
        isOpen={isAIModalOpen}
        onClose={() => setIsAIModalOpen(false)}
        transactions={transactions}
      />

      <CSVImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        transactions={transactions}
        disbursements={disbursements}
        onImportTransactions={handleImportTransactions}
        onImportDisbursements={handleImportDisbursements}
        defaultTarget={importTarget}
      />

      <TrashAndAuditModal
        isOpen={trashAuditModal.open}
        onClose={() => setTrashAuditModal(prev => ({ ...prev, open: false }))}
        initialTab={trashAuditModal.tab}
        userRole={userRole}
        onRestored={async () => {
          await loadAllData({ forceFullSync: true });
        }}
        onNotify={(type, msg) => showToast(msg, type)}
      />
      {pendingTabExit && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pending-tab-exit-title"
            className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-3 bg-amber-50/70">
              <div className="w-9 h-9 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4 id="pending-tab-exit-title" className="text-sm font-bold text-slate-900">
                  {isNewTxModalOpen ? 'ยังไม่ได้บันทึกรายการรับ-จ่าย' : 'ยังไม่ได้บันทึกใบขอตั้งเบิก'}
                </h4>
                <p className="text-xs text-slate-600">มีข้อมูลที่แก้ไขค้างอยู่ในฟอร์ม</p>
              </div>
            </div>
            <div className="p-5 text-xs text-slate-700 leading-relaxed">
              หากเปลี่ยนหน้าหรือกลับหน้ารายการตอนนี้ ข้อมูลที่กรอกไว้จะไม่ถูกบันทึก ต้องการออกจากหน้านี้โดยไม่บันทึกใช่หรือไม่?
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingTabExit(null)}
                className="px-4 min-h-[38px] bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
              >
                อยู่แก้ไขต่อ
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingTabExit;
                  setPendingTabExit(null);
                  setIsNewDisbursementModalOpen(false);
                  setEditingDisbursement(null);
                  setPreselectedPlanTask(null);
                  setNewDisbursementInitialData(null);
                  setDbmFormOriginTab(null);
                  setIsDisbursementFormDirty(false);
                  setIsNewTxModalOpen(false);
                  setEditingTransaction(null);
                  resetNewTxInitials();
                  setIsTxFormDirty(false);
                  setCurrentTab(target);
                }}
                className="px-4 min-h-[38px] bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                ออกโดยไม่บันทึก
              </button>
            </div>
          </div>
        </div>
      )}
      <TransactionCSVExportModal
        isOpen={txExportModal.open}
        onClose={() => setTxExportModal({ open: false })}
        allTransactions={transactions}
        scopedTransactions={txExportModal.scopedTransactions}
        scopeLabel={txExportModal.filenameSuffix}
        onExport={(txsToExport, rangeTag) => {
          const safeSuffix = txExportModal.filenameSuffix
            ? `_${txExportModal.filenameSuffix.replace(/[^a-zA-Z0-9ก-๙_-]+/g, '_').replace(/^_+|_+$/g, '')}`
            : '';
          exportTransactionsToCSV(txsToExport, `BTC_Ledger${safeSuffix}${rangeTag}.csv`);
          showToast(`ดาวน์โหลดไฟล์ CSV (${txsToExport.length} รายการ) เรียบร้อยแล้ว`);
        }}
      />
    </div>
    </DatabaseSuggestionsProvider>
  );
}
