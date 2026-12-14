import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowRight,
  Calendar,
  FolderPlus,
  Lock,
  LockOpen,
  MapPin,
  MoreHorizontal,
  Pencil,
  Search,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import {
  Project,
  ProjectWorkspaceData,
  UserRole,
} from '../types/procurement';
import {
  formatCurrency,
  formatThaiDate,
  getDoTotalExclVat,
  getProjectDeletionEligibility,
  ProjectDeletionEligibility,
} from '../utils/formatters';
import { useCompanyMaster } from '../contexts/CompanyMasterContext';

interface ProjectHubModuleProps {
  workspace: ProjectWorkspaceData;
  role: UserRole;
  onSelectProject: (projectId: string) => void;
  onOpenCreateProject: () => void;
  onOpenEditProject: (project: Project) => void;
  onToggleProjectStatus: (projectId: string) => void;
  onToggleArchiveProject?: (projectId: string) => void;
  onDeleteEmptyProject?: (projectId: string) => void;
}

export const ProjectHubModule: React.FC<ProjectHubModuleProps> = ({
  workspace,
  role,
  onSelectProject,
  onOpenCreateProject,
  onOpenEditProject,
  onToggleProjectStatus,
  onToggleArchiveProject,
  onDeleteEmptyProject,
}) => {
  const { resolveCompany } = useCompanyMaster();
  const showFinancials = role !== 'site';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | Project['status'] | 'ARCHIVED'>('ALL');
  const [confirmAction, setConfirmAction] = useState<{
    id: string;
    mode: 'toggle' | 'archive';
  } | null>(null);
  const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null);
  const [deleteModalTarget, setDeleteModalTarget] = useState<{
    project: Project;
    eligibility: ProjectDeletionEligibility;
  } | null>(null);
  const [confirmDeleteCode, setConfirmDeleteCode] = useState('');

  const projectStatsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        boqCount: number;
        poCount: number;
        doCount: number;
        pendingCheckCount: number;
        receivedExclVat: number;
      }
    >();

    workspace.projects.forEach((p) => {
      map.set(p.id, {
        boqCount: 0,
        poCount: 0,
        doCount: 0,
        pendingCheckCount: 0,
        receivedExclVat: 0,
      });
    });

    workspace.boqItems.forEach((b) => {
      const s = map.get(b.projectId);
      if (s) s.boqCount += 1;
    });

    workspace.purchaseOrders.forEach((po) => {
      const s = map.get(po.projectId);
      if (s) s.poCount += 1;
    });

    workspace.deliveryOrders.forEach((d) => {
      const s = map.get(d.projectId);
      if (!s) return;
      s.doCount += 1;
      if (d.materialTrack === 'concrete' && !d.dailyCheckNo) s.pendingCheckCount += 1;
      s.receivedExclVat += getDoTotalExclVat(d);
    });

    return map;
  }, [workspace]);

  const nonArchivedProjects = useMemo(
    () => workspace.projects.filter((p) => !p.isArchived),
    [workspace.projects]
  );
  const archivedCount = workspace.projects.length - nonArchivedProjects.length;
  const activeCount = useMemo(
    () => nonArchivedProjects.filter((p) => p.status === 'กำลังดำเนินงาน').length,
    [nonArchivedProjects]
  );
  const closedCount = nonArchivedProjects.length - activeCount;
  const totalBudget = useMemo(
    () => nonArchivedProjects.reduce((sum, p) => sum + (p.budgetTotal || 0), 0),
    [nonArchivedProjects]
  );

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.projects.filter((p) => {
      const isArch = Boolean(p.isArchived);
      if (statusFilter === 'ARCHIVED') {
        if (!isArch) return false;
      } else {
        if (isArch) return false;
        if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      }
      if (!q) return true;
      return (
        p.code.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.companyName.toLowerCase().includes(q)
      );
    });
  }, [workspace.projects, statusFilter, search]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {!showFinancials && (
          <div className="px-4 py-2.5 bg-slate-100 border border-slate-200 rounded-lg text-xs text-slate-700">
            <strong>สิทธิ์หน้างาน (Site · ลงข้อมูล):</strong> ซ่อนงบประมาณและตัวเลขการเงิน เห็นเฉพาะรหัส ชื่อ ช่วง กม. และเข้าลงรับ DO / ร่างใบหัก DED / ส่งตรวจ QC เพื่อส่งให้ Office ตรวจสอบ
          </div>
        )}

        {/* Unified 1px-Divided Summary Strip (No 4-card sandwich) */}
        <div
          className={`bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 ${
            showFinancials ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
          } divide-y sm:divide-y-0 sm:divide-x divide-slate-200`}
        >
          <div className="px-5 py-3.5">
            <div className="text-[11px] font-medium text-slate-500">โครงการหลัก (ไม่รวมคลัง)</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {nonArchivedProjects.length}
              <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">โครงการ</span>
            </div>
            {archivedCount > 0 && (
              <div className="text-[11px] text-slate-500 mt-0.5">
                + จัดเก็บในคลัง {archivedCount} โครงการ
              </div>
            )}
          </div>

          <div className="px-5 py-3.5">
            <div className="text-[11px] font-medium text-slate-500">กำลังดำเนินงาน</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-emerald-700 mt-1">
              {activeCount}
              <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">โครงการ</span>
            </div>
          </div>

          <div className="px-5 py-3.5">
            <div className="text-[11px] font-medium text-slate-500">ปิดโครงการ (อ่านอย่างเดียว)</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-amber-700 mt-1">
              {closedCount}
              <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">โครงการ</span>
            </div>
          </div>

          {showFinancials && (
            <div className="px-5 py-3.5">
              <div className="text-[11px] font-medium text-slate-500">งบประมาณสัญญา (หลัก)</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {formatCurrency(totalBudget, true)}
              </div>
            </div>
          )}
        </div>

        {/* Single-Row Search, Status Filter & Primary CTA */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหารหัส, ชื่อโครงการ, บริษัท..."
                className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="inline-flex flex-wrap items-center gap-0.5 p-1 bg-slate-200/70 rounded-lg">
              {(
                [
                  { id: 'ALL', label: `ทั้งหมด (${nonArchivedProjects.length})` },
                  { id: 'กำลังดำเนินงาน', label: `ดำเนินงาน (${activeCount})` },
                  { id: 'ปิดโครงการ', label: `ปิดแล้ว (${closedCount})` },
                  { id: 'ARCHIVED', label: `คลังเก็บ (${archivedCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {showFinancials && role === 'admin' && (
              <button
                type="button"
                onClick={onOpenCreateProject}
                className="app-primary-button inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <FolderPlus className="w-4 h-4" />
                <span>สร้างโครงการใหม่</span>
              </button>
            )}
          </div>
        </div>

        {/* Clean Flat Project List Grid */}
        {filteredProjects.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700">ไม่พบโครงการที่ตรงกับเงื่อนไข</p>
            {role === 'admin' && (
              <button
                type="button"
                onClick={onOpenCreateProject}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <FolderPlus className="w-4 h-4" />
                <span>สร้างโครงการใหม่</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredProjects.map((project) => {
              const isArchived = Boolean(project.isArchived);
              const isClosed = project.status === 'ปิดโครงการ' || isArchived;
              const stats = projectStatsMap.get(project.id) || {
                boqCount: 0,
                poCount: 0,
                doCount: 0,
                pendingCheckCount: 0,
                receivedExclVat: 0,
              };
              const eligibility =
                role === 'admin'
                  ? getProjectDeletionEligibility(project.id, workspace)
                  : null;
              const isConfirmingToggle =
                confirmAction?.id === project.id && confirmAction.mode === 'toggle';
              const isConfirmingArchive =
                confirmAction?.id === project.id && confirmAction.mode === 'archive';

              return (
                <article
                  key={project.id}
                  className={`app-surface bg-white border rounded-lg p-5 flex flex-col justify-between gap-4 transition-colors ${
                    isArchived
                      ? 'border-slate-300 bg-slate-50/70'
                      : isClosed
                      ? 'border-amber-300/80 bg-amber-50/15'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-3">
                    {/* Top Row: Code + Unboxed Status | Budget */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-slate-900">
                          {project.code}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        {isArchived ? (
                          <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                            <Archive className="w-3 h-3" />
                            <span>
                              จัดเก็บเข้าคลัง (อ่านอย่างเดียว
                              {project.archivedAt ? ` · ${formatThaiDate(project.archivedAt)}` : ''})
                            </span>
                          </span>
                        ) : isClosed ? (
                          <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                            <Lock className="w-3 h-3" />
                            <span>ปิดโครงการ (อ่านอย่างเดียว)</span>
                          </span>
                        ) : (
                          <span className="font-medium text-emerald-700">
                            กำลังดำเนินงาน
                          </span>
                        )}
                      </div>

                      {showFinancials && (
                        <div className="text-right shrink-0">
                          <div className="text-[11px] text-slate-400">งบประมาณสัญญา</div>
                          <div className="text-sm font-mono tabular-nums font-semibold text-slate-900">
                            {formatCurrency(project.budgetTotal, true)}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Name & Company */}
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 leading-snug">
                        {project.name}
                      </h2>
                      {(() => {
                        const comp = resolveCompany(project);
                        return (
                          <div className="mt-1 flex items-center gap-2 text-xs text-slate-600">
                            {comp.logoDataUrl && (
                              <img
                                src={comp.logoDataUrl}
                                alt={comp.name}
                                className="h-4 w-auto object-contain shrink-0"
                              />
                            )}
                            <span className="truncate">
                              {comp.name}
                              {comp.branchLabel ? ` (${comp.branchLabel})` : ''}
                            </span>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Metadata Line */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        <span>
                          กม./โซน {project.startKm || '-'} – {project.endKm || '-'}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        <span>
                          {formatThaiDate(project.startDate)} – {formatThaiDate(project.endDate)}
                        </span>
                      </span>
                    </div>

                    {/* Clean Horizontal Divided Metrics (Zero nested cards) */}
                    <div
                      className={`grid ${
                        showFinancials ? 'grid-cols-4' : 'grid-cols-3'
                      } divide-x divide-slate-200 border-y border-slate-100 py-2.5 text-xs`}
                    >
                      <div className="pr-3">
                        <div className="text-[11px] text-slate-500" title="รายการปริมาณและราคา (BOQ)">ปริมาณ/ราคา</div>
                        <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                          {stats.boqCount}
                        </div>
                      </div>
                      <div className="px-3">
                        <div className="text-[11px] text-slate-500" title="ใบสั่งซื้อ (PO)">สั่งซื้อ</div>
                        <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                          {stats.poCount}
                        </div>
                      </div>
                      <div className="px-3">
                        <div className="text-[11px] text-slate-500" title="เอกสารรับ-เบิกวัสดุ (DO)">รับ-เบิก</div>
                        <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                          {stats.doCount}
                        </div>
                      </div>
                      {showFinancials && (
                        <div className="pl-3 min-w-0">
                          <div className="text-[11px] text-slate-500">รับเข้าสะสม</div>
                          <div className="font-mono tabular-nums font-semibold text-blue-700 mt-0.5 truncate">
                            {formatCurrency(stats.receivedExclVat)}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Footer Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {role === 'admin' ? (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenActionMenuId((current) =>
                              current === project.id ? null : project.id
                            )
                          }
                          aria-expanded={openActionMenuId === project.id}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                          <span>จัดการ</span>
                        </button>

                        {openActionMenuId === project.id && (
                          <div className="absolute bottom-full left-0 z-20 mb-2 w-52 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg">
                            {isConfirmingToggle ? (
                              <div className="rounded-md bg-amber-50 p-2 text-xs text-amber-900">
                                <p className="font-medium">
                                  {isClosed ? 'เปิดงานอีกครั้ง?' : 'ยืนยันปิดโครงการ?'}
                                </p>
                                <div className="mt-2 flex gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmAction(null);
                                      setOpenActionMenuId(null);
                                      onToggleProjectStatus(project.id);
                                    }}
                                    className="rounded bg-amber-700 px-2.5 py-1 font-semibold text-white"
                                  >
                                    ยืนยัน
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmAction(null)}
                                    className="px-1 text-slate-600"
                                  >
                                    ยกเลิก
                                  </button>
                                </div>
                              </div>
                            ) : isConfirmingArchive ? (
                              <div className="rounded-md bg-slate-100 p-2 text-xs text-slate-800">
                                <p className="font-medium">
                                  {isArchived ? 'นำออกจากคลัง?' : 'ย้ายเข้าคลังเก็บ?'}
                                </p>
                                <div className="mt-2 flex gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmAction(null);
                                      setOpenActionMenuId(null);
                                      onToggleArchiveProject?.(project.id);
                                    }}
                                    className="rounded bg-slate-800 px-2.5 py-1 font-semibold text-white"
                                  >
                                    ยืนยัน
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmAction(null)}
                                    className="px-1 text-slate-600"
                                  >
                                    ยกเลิก
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                {!isArchived && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenActionMenuId(null);
                                      onOpenEditProject(project);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-100"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    แก้ไข
                                  </button>
                                )}

                                {!isArchived && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmAction({ id: project.id, mode: 'toggle' })
                                    }
                                    className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs ${
                                      isClosed
                                        ? 'text-emerald-700 hover:bg-emerald-50'
                                        : 'text-amber-800 hover:bg-amber-50'
                                    }`}
                                  >
                                    {isClosed ? (
                                      <LockOpen className="h-3.5 w-3.5" />
                                    ) : (
                                      <Lock className="h-3.5 w-3.5" />
                                    )}
                                    {isClosed ? 'เปิดดำเนินงาน' : 'ปิดโครงการ'}
                                  </button>
                                )}

                                {onToggleArchiveProject && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmAction({ id: project.id, mode: 'archive' })
                                    }
                                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-100"
                                  >
                                    {isArchived ? (
                                      <ArchiveRestore className="h-3.5 w-3.5" />
                                    ) : (
                                      <Archive className="h-3.5 w-3.5" />
                                    )}
                                    {isArchived ? 'นำออกจากคลัง' : 'จัดเก็บเข้าคลัง'}
                                  </button>
                                )}

                                {onDeleteEmptyProject && eligibility && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmAction(null);
                                      setOpenActionMenuId(null);
                                      setConfirmDeleteCode('');
                                      setDeleteModalTarget({ project, eligibility });
                                    }}
                                    className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs ${
                                      eligibility.canDelete
                                        ? 'text-rose-700 hover:bg-rose-50'
                                        : 'text-slate-400 hover:bg-rose-50/70'
                                    }`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    {eligibility.canDelete ? 'ลบโครงการเปล่า' : 'ลบ'}
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-500">
                        {showFinancials
                          ? `สิทธิ์จัดซื้อและบัญชี · รอเช็คลิสต์ ${stats.pendingCheckCount} ฉบับ`
                          : `รอเช็คลิสต์คอนกรีต ${stats.pendingCheckCount} ฉบับ`}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => onSelectProject(project.id)}
                      className={`inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        isClosed
                          ? 'text-slate-800 bg-slate-200/80 hover:bg-slate-200'
                          : 'text-white bg-blue-700 hover:bg-blue-800'
                      }`}
                    >
                      <span>{isClosed ? 'เปิดดูข้อมูล' : 'เข้าทำงานโครงการ'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Delete Empty Project / Archive-Instead Guard Modal */}
      {deleteModalTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setDeleteModalTarget(null)}
        >
          <div
            className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    deleteModalTarget.eligibility.canDelete
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {deleteModalTarget.eligibility.canDelete ? (
                    <Trash2 className="w-4 h-4" />
                  ) : (
                    <AlertTriangle className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    {deleteModalTarget.eligibility.canDelete
                      ? `ยืนยันลบโครงการเปล่า [${deleteModalTarget.project.code}]`
                      : `ไม่สามารถลบโครงการ [${deleteModalTarget.project.code}] ถาวรได้`}
                  </h3>
                  <p className="text-[11px] text-slate-500 truncate">
                    {deleteModalTarget.project.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteModalTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700">
              {deleteModalTarget.eligibility.canDelete ? (
                <>
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg space-y-1.5 text-rose-900">
                    <div className="font-semibold">
                      ตรวจพบ 0 ธุรกรรม — ผ่านเงื่อนไขลบโครงการเปล่าถาวร
                    </div>
                    <p className="text-[11px] leading-relaxed text-rose-800">
                      เหมาะสำหรับโครงการที่สร้างผิดพลาดหรือโครงการทดสอบที่ยังไม่มีเอกสาร PR / PO / DO / บัญชี / QC เกิดขึ้น
                    </p>
                  </div>

                  {(deleteModalTarget.eligibility.boqCount > 0 ||
                    deleteModalTarget.eligibility.priceCatalogCount > 0 ||
                    deleteModalTarget.eligibility.localPartnerCount > 0) && (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                      <div className="font-semibold text-slate-800">
                        ข้อมูลตั้งต้นที่จะถูกลบออกพร้อมโครงการ:
                      </div>
                      <ul className="list-disc list-inside text-[11px] text-slate-600 space-y-0.5">
                        {deleteModalTarget.eligibility.boqCount > 0 && (
                          <li>รายการ BOQ ({deleteModalTarget.eligibility.boqCount} รายการ)</li>
                        )}
                        {deleteModalTarget.eligibility.priceCatalogCount > 0 && (
                          <li>
                            ตารางราคากลางเฉพาะโครงการ ({deleteModalTarget.eligibility.priceCatalogCount} รายการ)
                          </li>
                        )}
                        {deleteModalTarget.eligibility.localPartnerCount > 0 && (
                          <li>
                            คู่ค้า/ผู้รับเหมาเฉพาะโครงการ ({deleteModalTarget.eligibility.localPartnerCount} ราย)
                          </li>
                        )}
                      </ul>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-800">
                      พิมพ์รหัสโครงการ{' '}
                      <span className="font-mono text-rose-700 select-all">
                        {deleteModalTarget.project.code}
                      </span>{' '}
                      เพื่อยืนยันการลบถาวร
                    </label>
                    <input
                      type="text"
                      value={confirmDeleteCode}
                      onChange={(e) => setConfirmDeleteCode(e.target.value)}
                      placeholder={deleteModalTarget.project.code}
                      autoFocus
                      className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-600/20 focus:border-rose-600"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-1.5 text-amber-950">
                    <div className="font-semibold">
                      ระบบบล็อกการลบถาวร (ตรวจพบ {deleteModalTarget.eligibility.totalTxCount} ธุรกรรม)
                    </div>
                    <p className="text-[11px] leading-relaxed text-amber-900">
                      ระบบอนุญาตให้ลบถาวรเฉพาะโครงการเปล่า (0 ธุรกรรม) เท่านั้น เพื่อป้องกันประวัติต้นทุน เอกสารบัญชี ภาษี และ QC สูญหาย หากเป็นโครงการที่จบงานแล้วแนะนำให้ใช้{' '}
                      <strong>&ldquo;จัดเก็บเข้าคลัง (Archive)&rdquo;</strong> แทน
                    </p>
                  </div>

                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                    <div className="font-semibold text-slate-800">รายการธุรกรรมที่มีอยู่:</div>
                    <ul className="list-disc list-inside text-[11px] text-slate-700 space-y-0.5">
                      {deleteModalTarget.eligibility.blockingReasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  </div>
                </>
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteModalTarget(null)}
                className="h-9 px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors"
              >
                ปิดหน้าต่าง
              </button>

              {deleteModalTarget.eligibility.canDelete ? (
                <button
                  type="button"
                  disabled={confirmDeleteCode.trim() !== deleteModalTarget.project.code}
                  onClick={() => {
                    const targetId = deleteModalTarget.project.id;
                    setDeleteModalTarget(null);
                    setConfirmDeleteCode('');
                    onDeleteEmptyProject?.(targetId);
                  }}
                  className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>ยืนยันลบโครงการถาวร</span>
                </button>
              ) : (
                !deleteModalTarget.project.isArchived &&
                onToggleArchiveProject && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = deleteModalTarget.project.id;
                      setDeleteModalTarget(null);
                      onToggleArchiveProject(targetId);
                    }}
                    className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded-lg transition-colors"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>จัดเก็บเข้าคลัง (Archive) แทน</span>
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
