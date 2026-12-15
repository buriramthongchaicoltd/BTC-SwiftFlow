import { lazy, Suspense, useEffect, useState } from 'react';
import { ClipboardList, Database, FileText, FolderKanban, Fuel, Landmark, LayoutDashboard } from 'lucide-react';
import { useActiveUser } from './systems/finance/services/userService';
import type { User as FuelUser } from './systems/fuel/types';
import {
  BILLING_HANDOFF_EVENT,
  getPendingProcurementHandoffs
} from './integrations/billingToDisbursement';
import {
  FUEL_HANDOFF_EVENT,
  getPendingFuelHandoffs,
  resolveProcurementProjectIdForFuelProject,
} from './integrations/fuelToFinance';
import { PROCUREMENT_WORKSPACE_STORAGE_KEY } from './systems/procurement/services/repository';
import {
  getCentralMasterDataStore,
  UNIFIED_MASTER_DATA_EVENT,
  type CentralMasterDataStore,
} from './integrations/sharedMasterData';
import {
  CROSS_SYSTEM_NAVIGATE_EVENT,
  requestCrossSystemNavigation,
  type CrossSystemNavIntent,
} from './integrations/crossSystemWorkflow';
import { DOCUMENT_LABELS } from './documentTerminology';
import { SystemOverviewDashboard } from './components/SystemOverviewDashboard';

const loadFinanceApp = () => import('./systems/finance/App');
const loadProcurementApp = () => import('./systems/procurement/App');
const loadFuelApp = () => import('./systems/fuel/SDMSApp');
const loadDocumentTemplatesView = () =>
  import('./systems/finance/components/DocumentTemplatesView').then((module) => ({
    default: module.DocumentTemplatesView,
  }));

const FinanceApp = lazy(loadFinanceApp);
const ProcurementApp = lazy(loadProcurementApp);
const FuelApp = lazy(loadFuelApp);
const DocumentTemplatesView = lazy(loadDocumentTemplatesView);

type Workspace = 'overview' | 'project' | 'procurement' | 'finance' | 'fuel' | 'master_data' | 'document_templates';

const WORKSPACE_LOADING_FALLBACK = (
  <div className="p-6 text-sm text-slate-600" role="status">
    กำลังเปิดระบบงาน...
  </div>
);

function App() {
  const [workspace, setWorkspace] = useState<Workspace>('overview');
  const [visitedWorkspaces, setVisitedWorkspaces] = useState<Set<Workspace>>(() => new Set(['overview']));
  const [sharedProjectId, setSharedProjectId] = useState<string>('');
  const [pendingFinanceHandoffs, setPendingFinanceHandoffs] = useState(0);
  const [handoffReadError, setHandoffReadError] = useState('');
  const [sharedMasterDataReadError, setSharedMasterDataReadError] = useState('');
  const [centralMasterData, setCentralMasterData] = useState<CentralMasterDataStore>(
    () => getCentralMasterDataStore()
  );
  const { currentUser } = useActiveUser();
  const fuelUser: FuelUser = {
    Username: currentUser?.username || 'btc-swiftflow',
    Name: currentUser?.name || 'ผู้ใช้งาน BTC SwiftFlow',
    Role: 'ผู้ดูแลระบบสูงสุด',
    status: 'active',
    email: currentUser?.email,
  };

  useEffect(() => {
    setVisitedWorkspaces((prev) => {
      if (prev.has(workspace)) return prev;
      const next = new Set(prev);
      next.add(workspace);
      return next;
    });
  }, [workspace]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadProcurementApp();
      void loadFuelApp();
      void loadDocumentTemplatesView();
    }, 250);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const refreshPendingHandoffs = () => {
      try {
        setPendingFinanceHandoffs(
          getPendingProcurementHandoffs().length + getPendingFuelHandoffs().length
        );
        setHandoffReadError('');
      } catch (error) {
        setPendingFinanceHandoffs(0);
        setHandoffReadError(error instanceof Error ? error.message : 'อ่านคิวส่งต่อจากจัดซื้อไม่สำเร็จ');
      }
    };

    refreshPendingHandoffs();
    window.addEventListener(BILLING_HANDOFF_EVENT, refreshPendingHandoffs);
    window.addEventListener(FUEL_HANDOFF_EVENT, refreshPendingHandoffs);
    return () => {
      window.removeEventListener(BILLING_HANDOFF_EVENT, refreshPendingHandoffs);
      window.removeEventListener(FUEL_HANDOFF_EVENT, refreshPendingHandoffs);
    };
  }, []);

  useEffect(() => {
    const refreshSharedMasterData = () => {
      try {
        setCentralMasterData(getCentralMasterDataStore());
        setSharedMasterDataReadError('');
      } catch (error) {
        setSharedMasterDataReadError(
          error instanceof Error ? error.message : 'อ่านข้อมูลหลักร่วมไม่สำเร็จ'
        );
      }
    };

    refreshSharedMasterData();
    window.addEventListener(UNIFIED_MASTER_DATA_EVENT, refreshSharedMasterData);
    return () => window.removeEventListener(UNIFIED_MASTER_DATA_EVENT, refreshSharedMasterData);
  }, []);

  useEffect(() => {
    const handleCrossNavigate = (event: Event) => {
      const intent = (event as CustomEvent<CrossSystemNavIntent>).detail;
      if (!intent?.targetWorkspace) return;
      if (intent.targetWorkspace === 'finance') {
        setWorkspace('finance');
      } else if (intent.targetWorkspace === 'project') {
        if (intent.projectId) setSharedProjectId(intent.projectId);
        setWorkspace('project');
      } else if (intent.targetWorkspace === 'procurement') {
        if (intent.projectId) setSharedProjectId(intent.projectId);
        setWorkspace('procurement');
      } else if (intent.targetWorkspace === 'fuel') {
        setWorkspace('fuel');
      } else if (intent.targetWorkspace === 'master_data') {
        setWorkspace('master_data');
      }
    };
    window.addEventListener(CROSS_SYSTEM_NAVIGATE_EVENT, handleCrossNavigate);
    return () => window.removeEventListener(CROSS_SYSTEM_NAVIGATE_EVENT, handleCrossNavigate);
  }, []);

  const handleOpenFinanceTarget = (target?: { handoffId?: string; dbmId?: string }) => {
    if (target?.handoffId || target?.dbmId) {
      requestCrossSystemNavigation({
        targetWorkspace: 'finance',
        handoffId: target.handoffId,
        dbmId: target.dbmId,
      });
      return;
    }
    setWorkspace('finance');
  };

  const handleSwitchWorkspace = (
    target: 'project' | 'procurement' | 'finance' | 'fuel',
    intent?: CrossSystemNavIntent
  ) => {
    if (intent) {
      requestCrossSystemNavigation(intent);
      return;
    }
    setWorkspace(target);
  };

  return (
    <div className="unified-shell">
      <header className="unified-header">
        <a
          className="unified-brand"
          href="#"
          aria-label="BTC SwiftFlow หน้าหลัก"
          onClick={(e) => {
            e.preventDefault();
            setWorkspace('overview');
          }}
        >
          <span className="unified-brand-mark">B</span>
          <span>BTC SwiftFlow</span>
        </a>
        <nav className="unified-nav" aria-label="ระบบงาน">
          <button
            type="button"
            aria-current={workspace === 'overview' ? 'page' : undefined}
            onClick={() => {
              setWorkspace('overview');
            }}
          >
            <LayoutDashboard className="unified-nav-icon" aria-hidden="true" />
            <span className="unified-nav-label-desktop">ภาพรวมทั้งระบบ</span>
            <span className="unified-nav-label-mobile">ภาพรวม</span>
          </button>
          <button
            type="button"
            aria-current={workspace === 'project' ? 'page' : undefined}
            onClick={() => {
              setWorkspace('project');
            }}
          >
            <FolderKanban className="unified-nav-icon" aria-hidden="true" />
            <span className="unified-nav-label-desktop">โครงการ</span>
            <span className="unified-nav-label-mobile">โครงการ</span>
          </button>
          <button
            type="button"
            aria-current={workspace === 'fuel' ? 'page' : undefined}
            onClick={() => {
              setWorkspace('fuel');
            }}
          >
            <Fuel className="unified-nav-icon" aria-hidden="true" />
            <span className="unified-nav-label-desktop">น้ำมันและเครื่องจักร</span>
            <span className="unified-nav-label-mobile">น้ำมัน</span>
          </button>
          <button
            type="button"
            aria-current={workspace === 'procurement' ? 'page' : undefined}
            onClick={() => {
              setWorkspace('procurement');
            }}
          >
            <ClipboardList className="unified-nav-icon" aria-hidden="true" />
            <span className="unified-nav-label-desktop">จัดซื้อ &amp; รับวางบิล</span>
            <span className="unified-nav-label-mobile">จัดซื้อ</span>
          </button>
          <button
            type="button"
            aria-current={workspace === 'finance' ? 'page' : undefined}
            aria-label={
              handoffReadError || sharedMasterDataReadError
                ? `การเงินและบัญชี: ${handoffReadError || sharedMasterDataReadError}`
                : pendingFinanceHandoffs > 0
                  ? `การเงินและบัญชี มีชุดวางบิลและงวดเบิกตรวจผ่านแล้วรอสร้าง${DOCUMENT_LABELS.DBM} ${pendingFinanceHandoffs} รายการ`
                  : undefined
            }
            onClick={() => {
              setWorkspace('finance');
            }}
          >
            <Landmark className="unified-nav-icon" aria-hidden="true" />
            <span className="unified-nav-label-desktop">การเงินและบัญชี</span>
            <span className="unified-nav-label-mobile">การเงิน</span>
            {handoffReadError || sharedMasterDataReadError ? (
              <span className="font-mono text-[11px] font-semibold text-rose-700" title={handoffReadError || sharedMasterDataReadError}>
                (!)
              </span>
            ) : pendingFinanceHandoffs > 0 ? (
              <span className="font-mono text-[11px] font-semibold tabular-nums text-amber-700" aria-hidden="true">
                {pendingFinanceHandoffs}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            aria-current={workspace === 'master_data' ? 'page' : undefined}
            onClick={() => {
              setWorkspace('master_data');
            }}
          >
            <Database className="unified-nav-icon" aria-hidden="true" />
            <span className="unified-nav-label-desktop">ข้อมูลหลัก</span>
            <span className="unified-nav-label-mobile">ข้อมูล</span>
          </button>
          <button
            type="button"
            aria-current={workspace === 'document_templates' ? 'page' : undefined}
            onClick={() => {
              setWorkspace('document_templates');
            }}
          >
            <FileText className="unified-nav-icon" aria-hidden="true" />
            <span className="unified-nav-label-desktop">แบบฟอร์ม</span>
            <span className="unified-nav-label-mobile">ฟอร์ม</span>
          </button>
        </nav>
      </header>
      <main className="unified-workspace">
        {visitedWorkspaces.has('overview') && (
          <div
            className={workspace === 'overview' ? 'h-full min-h-0 [&>*]:h-full [&>*]:min-h-0' : 'hidden'}
            hidden={workspace !== 'overview'}
            aria-hidden={workspace !== 'overview'}
          >
            <SystemOverviewDashboard
              onOpenProjectWorkspace={(projectId) => {
                if (projectId) setSharedProjectId(projectId);
                setWorkspace('project');
              }}
              onOpenProcurementWorkspace={(projectId) => {
                if (projectId) setSharedProjectId(projectId);
                setWorkspace('procurement');
              }}
              onOpenFinanceWorkspace={() => setWorkspace('finance')}
              onOpenFuelWorkspace={() => setWorkspace('fuel')}
            />
          </div>
        )}

        {visitedWorkspaces.has('finance') && (
          <div
            className={workspace === 'finance' ? 'h-full min-h-0 [&>*]:h-full [&>*]:min-h-0' : 'hidden'}
            hidden={workspace !== 'finance'}
            aria-hidden={workspace !== 'finance'}
          >
            <Suspense fallback={WORKSPACE_LOADING_FALLBACK}>
              <FinanceApp />
            </Suspense>
          </div>
        )}

        {visitedWorkspaces.has('master_data') && (
          <div
            className={workspace === 'master_data' ? 'h-full min-h-0 [&>*]:h-full [&>*]:min-h-0' : 'hidden'}
            hidden={workspace !== 'master_data'}
            aria-hidden={workspace !== 'master_data'}
          >
            <Suspense fallback={WORKSPACE_LOADING_FALLBACK}>
              <ProcurementApp
                key="master_data"
                workspaceMode="master_data"
                initialSection="master_data"
              />
            </Suspense>
          </div>
        )}

        {visitedWorkspaces.has('document_templates') && (
          <div
            className={workspace === 'document_templates' ? 'h-full min-h-0 [&>*]:h-full [&>*]:min-h-0' : 'hidden'}
            hidden={workspace !== 'document_templates'}
            aria-hidden={workspace !== 'document_templates'}
          >
            <Suspense fallback={WORKSPACE_LOADING_FALLBACK}>
              <section className="h-full overflow-y-auto bg-slate-50 p-4 sm:p-6 print:h-auto print:overflow-visible print:bg-white print:p-0">
                <div className="mx-auto max-w-[1440px] print:max-w-none">
                  <DocumentTemplatesView />
                </div>
              </section>
            </Suspense>
          </div>
        )}

        {visitedWorkspaces.has('fuel') && (
          <div
            className={workspace === 'fuel' ? 'h-full min-h-0 [&>*]:h-full [&>*]:min-h-0' : 'hidden'}
            hidden={workspace !== 'fuel'}
            aria-hidden={workspace !== 'fuel'}
          >
            <Suspense fallback={WORKSPACE_LOADING_FALLBACK}>
              <FuelApp
                unifiedUser={fuelUser}
                centralMasterData={centralMasterData}
                onOpenFinance={handleOpenFinanceTarget}
                onOpenProcurementBilling={(target?: {
                  projectName?: string;
                  billingDocId?: string;
                  docId?: string;
                  section?: 'pr' | 'po' | 'billing_vr';
                  billingTrack?: 'concrete' | 'general' | 'stone_material' | 'fuel';
                }) => {
                  let resolvedProjectId = sharedProjectId || undefined;
                  if (typeof window !== 'undefined') {
                    try {
                      const rawProc = window.localStorage.getItem(PROCUREMENT_WORKSPACE_STORAGE_KEY);
                      const rawFuel = window.localStorage.getItem('btc_fuel_workspace_v1');
                      const procProjects = rawProc ? (JSON.parse(rawProc)?.projects || []) : [];
                      const fuelProjects = rawFuel ? (JSON.parse(rawFuel)?.projects || []) : [];
                      if (Array.isArray(procProjects) && procProjects.length > 0) {
                        resolvedProjectId =
                          resolveProcurementProjectIdForFuelProject(
                            target?.projectName,
                            procProjects,
                            Array.isArray(fuelProjects) ? fuelProjects : []
                          ) || resolvedProjectId;
                      }
                    } catch {
                      // fallback to current sharedProjectId
                    }
                  }
                  const targetSection = target?.section || 'billing_vr';
                  requestCrossSystemNavigation({
                    targetWorkspace: 'procurement',
                    projectId: resolvedProjectId,
                    section: targetSection,
                    docId: target?.docId || target?.billingDocId,
                    billingTrack:
                      targetSection === 'billing_vr'
                        ? target?.billingTrack || 'fuel'
                        : undefined,
                  });
                }}
                onOpenMasterData={(masterTab = 'companies') =>
                  requestCrossSystemNavigation({
                    targetWorkspace: 'master_data',
                    masterTab,
                  })
                }
              />
            </Suspense>
          </div>
        )}

        {visitedWorkspaces.has('project') && (
          <div
            className={workspace === 'project' ? 'h-full min-h-0 [&>*]:h-full [&>*]:min-h-0' : 'hidden'}
            hidden={workspace !== 'project'}
            aria-hidden={workspace !== 'project'}
          >
            <Suspense fallback={WORKSPACE_LOADING_FALLBACK}>
              <ProcurementApp
                key="project"
                workspaceMode="project"
                initialSection="overview"
                selectedProjectId={sharedProjectId}
                onSelectedProjectIdChange={setSharedProjectId}
                onSwitchWorkspace={handleSwitchWorkspace}
                onOpenFinance={handleOpenFinanceTarget}
              />
            </Suspense>
          </div>
        )}

        {visitedWorkspaces.has('procurement') && (
          <div
            className={workspace === 'procurement' ? 'h-full min-h-0 [&>*]:h-full [&>*]:min-h-0' : 'hidden'}
            hidden={workspace !== 'procurement'}
            aria-hidden={workspace !== 'procurement'}
          >
            <Suspense fallback={WORKSPACE_LOADING_FALLBACK}>
              <ProcurementApp
                key="procurement"
                workspaceMode="procurement"
                initialSection="admin_approval"
                selectedProjectId={sharedProjectId}
                onSelectedProjectIdChange={setSharedProjectId}
                onSwitchWorkspace={handleSwitchWorkspace}
                onOpenFinance={handleOpenFinanceTarget}
              />
            </Suspense>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
