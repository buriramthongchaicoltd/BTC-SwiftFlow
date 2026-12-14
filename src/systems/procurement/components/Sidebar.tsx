import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Boxes,
  Calculator,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FileCheck2,
  FilePlus2,
  FileSignature,
  FileSpreadsheet,
  LayoutDashboard,
  Lock,
  PackageCheck,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  Scale,
  ShieldCheck,
  Table2,
  Truck,
} from 'lucide-react';
import { NavigationSection, Project, UserRole } from '../types/procurement';
import { DOCUMENT_LABELS } from '../../../documentTerminology';

interface SidebarProps {
  workspaceMode?: 'project' | 'procurement';
  activeProject: Project;
  allProjects?: Project[];
  onSelectProject?: (projectId: string) => void;
  onBackToHub: () => void;
  onOpenCounterpartWorkspace?: () => void;
  activeSection: NavigationSection;
  onSelectSection: (section: NavigationSection) => void;
  role: UserRole;
  sectionBadges?: Partial<Record<NavigationSection, number>>;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavGroup {
  id: string;
  label: string;
  items: {
    id: NavigationSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[];
}

const getNavGroupsForMode = (
  workspaceMode: 'project' | 'procurement',
  role: UserRole
): NavGroup[] => {
  if (workspaceMode === 'procurement' && role !== 'site') {
    return [
      {
        id: 'proc_buying',
        label: 'จัดซื้อ & ออกใบสั่งซื้อ (PO)',
        items: [
          ...(role === 'admin'
            ? [{ id: 'admin_approval' as NavigationSection, label: 'ตรวจเอกสารจัดซื้อ', icon: ShieldCheck }]
            : []),
          { id: 'pr', label: 'คิวใบขอซื้อ (PR)', icon: FilePlus2 },
          { id: 'express_po', label: 'ลงเลขใบสั่งซื้อ (PO)', icon: FileSpreadsheet },
          { id: 'po', label: 'ใบสั่งซื้อ (PO)', icon: ClipboardList },
          { id: 'po_matrix', label: 'คุมยอดสั่งซื้อ', icon: Table2 },
        ],
      },
      {
        id: 'proc_ap',
        label: 'รับวางบิล & ตรวจชุดวางบิล',
        items: [
          { id: 'billing_vr', label: 'วางบิลวัสดุ & น้ำมัน (VR)', icon: FileCheck2 },
          { id: 'billing_frt', label: 'วางบิลขนส่ง (FRT)', icon: Truck },
          { id: 'express_rr', label: 'ลงเลขรับบัญชี (RR)', icon: FileSpreadsheet },
          { id: 'billing_audit', label: 'ตรวจชุดวางบิล', icon: FileCheck2 },
          { id: 'ipc_payments', label: 'เบิกงวดผู้รับเหมา (IPC)', icon: ReceiptText },
          { id: 'contractor_deduct', label: 'ยืนยันหักผู้รับเหมา (DED)', icon: ReceiptText },
        ],
      },
      {
        id: 'proc_master',
        label: 'ฐานข้อมูลอ้างอิง',
        items: [{ id: 'prices', label: 'ราคากลาง', icon: Calculator }],
      },
    ];
  }

  if (role === 'site') {
    return [
      {
        id: 'site_daily',
        label: 'งานหน้างาน',
        items: [
          { id: 'overview', label: 'ภาพรวมโครงการ', icon: LayoutDashboard },
          { id: 'pr', label: DOCUMENT_LABELS.PR, icon: FilePlus2 },
          { id: 'do_concrete', label: 'รับคอนกรีต', icon: PackageCheck },
          { id: 'do_general', label: 'รับ-เบิกวัสดุทั่วไป', icon: Boxes },
          { id: 'do_stone', label: 'รับหิน-ทราย', icon: Scale },
        ],
      },
      {
        id: 'site_subcontract',
        label: 'ตรวจรับ & ผู้รับเหมา',
        items: [
          { id: 'subcontracts', label: 'สัญญาผู้รับเหมา', icon: FileSignature },
          { id: 'site_inspections', label: 'ตรวจรับงาน (QC)', icon: ClipboardCheck },
          { id: 'contractor_deduct', label: DOCUMENT_LABELS.DED, icon: ReceiptText },
        ],
      },
      {
        id: 'site_ref',
        label: 'ข้อมูลอ้างอิง',
        items: [
          { id: 'po', label: 'ใบสั่งซื้อ (PO)', icon: ClipboardList },
          { id: 'boq', label: 'ปริมาณและราคา (BOQ)', icon: FileSpreadsheet },
        ],
      },
    ];
  }

  return [
    {
      id: 'proj_ops',
      label: 'แผนงาน & หน้างาน',
      items: [
        { id: 'overview', label: 'ภาพรวมโครงการ', icon: LayoutDashboard },
        { id: 'boq', label: 'ปริมาณและราคา (BOQ)', icon: FileSpreadsheet },
        { id: 'pr', label: 'ใบขอซื้อ (PR)', icon: FilePlus2 },
        { id: 'do_concrete', label: 'รับคอนกรีต', icon: PackageCheck },
        { id: 'do_general', label: 'รับ-เบิกวัสดุทั่วไป', icon: Boxes },
        { id: 'do_stone', label: 'รับหิน-ทราย', icon: Scale },
      ],
    },
    {
      id: 'proj_subcontract',
      label: 'ผู้รับเหมา & ตรวจรับ',
      items: [
        { id: 'subcontracts', label: 'สัญญาผู้รับเหมา', icon: FileSignature },
        { id: 'site_inspections', label: 'ตรวจรับงาน (QC)', icon: ClipboardCheck },
        { id: 'contractor_deduct', label: 'หักเงินผู้รับเหมา', icon: ReceiptText },
      ],
    },
    {
      id: 'proj_ref',
      label: 'ข้อมูลอ้างอิง',
      items: [
        { id: 'po', label: 'ใบสั่งซื้อ (PO)', icon: ClipboardList },
      ],
    },
  ];
};

export const Sidebar: React.FC<SidebarProps> = ({
  workspaceMode = 'project',
  activeProject,
  allProjects = [],
  onSelectProject,
  onBackToHub,
  onOpenCounterpartWorkspace,
  activeSection,
  onSelectSection,
  role,
  sectionBadges,
  mobileOpen,
  onCloseMobile,
}) => {
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const navGroups = getNavGroupsForMode(workspaceMode, role);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    site_daily: true,
    site_subcontract: true,
    site_ref: false,
    proj_ops: true,
    proj_subcontract: true,
    proj_ref: true,
    proc_buying: true,
    proc_ap: true,
    proc_master: true,
  });

  useEffect(() => {
    const activeGroup = navGroups.find((g) => g.items.some((it) => it.id === activeSection));
    if (activeGroup) {
      setOpenGroups((prev) => (prev[activeGroup.id] ? prev : { ...prev, [activeGroup.id]: true }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection, workspaceMode, role]);

  const toggleGroup = (groupId: string) => {
    setOpenGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const renderSidebarBody = (isMobile: boolean) => {
    const isCollapsed = !isMobile && desktopCollapsed;
    const isClosed = activeProject.status === 'ปิดโครงการ';
    const selectableProjects = allProjects.filter((p) => !p.isArchived || p.id === activeProject.id);

    return (
      <aside
        className={`app-sidebar ${
          isCollapsed ? 'w-[60px]' : 'w-[256px]'
        } shrink-0 bg-white text-slate-700 border-r border-slate-200 flex flex-col h-full select-none transition-[width] duration-150`}
      >
        {/* Active Project Identity & Switcher / Return to Project Hub */}
        {isCollapsed ? (
          <div className="p-2 border-b border-slate-200 flex flex-col items-center gap-1.5">
            {!isMobile && (
              <button
                type="button"
                onClick={() => setDesktopCollapsed(false)}
                title="ขยายแถบเมนูซ้าย"
                aria-label="ขยายแถบเมนูซ้าย"
                className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            )}
            <div
              title={`[${activeProject.code}] ${activeProject.name} (${activeProject.status})`}
              className={`w-full py-1.5 text-[10px] font-mono font-bold rounded text-center truncate px-1 ${
                isClosed
                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                  : 'bg-slate-100 text-slate-900 border border-slate-200'
              }`}
            >
              {activeProject.code.slice(0, 5)}
            </div>
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                if (workspaceMode === 'procurement' && onOpenCounterpartWorkspace) {
                  onOpenCounterpartWorkspace();
                } else {
                  onBackToHub();
                }
              }}
              title={workspaceMode === 'procurement' ? 'เปิดงานโครงการนี้' : 'กลับหน้าหลักจัดการโครงการ'}
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
            >
              {workspaceMode === 'procurement' ? (
                <ArrowUpRight className="w-4 h-4" />
              ) : (
                <ArrowLeft className="w-4 h-4" />
              )}
            </button>
          </div>
        ) : (
          <div className="px-3.5 py-3 border-b border-slate-200 space-y-2 bg-slate-50/50">
            <div title={activeProject.name} className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-bold text-slate-900 truncate">
                  {activeProject.code}
                </span>
                <div className="flex items-center gap-1">
                  {isClosed ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700 shrink-0">
                      <Lock className="w-2.5 h-2.5" />
                      <span>ปิดโครงการ</span>
                    </span>
                  ) : (
                    <span className="text-[10px] font-medium text-emerald-700 shrink-0">
                      ดำเนินงาน
                    </span>
                  )}
                  {!isMobile && (
                    <button
                      type="button"
                      onClick={() => setDesktopCollapsed(true)}
                      title="ย่อแถบเมนูซ้าย"
                      aria-label="ย่อแถบเมนูซ้าย"
                      className="p-1 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                    >
                      <PanelLeftClose className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
              {workspaceMode === 'procurement' && selectableProjects.length > 0 && onSelectProject ? (
                <select
                  aria-label="เลือกโครงการที่ดูแล"
                  value={activeProject.id}
                  onChange={(e) => {
                    onSelectProject(e.target.value);
                    onCloseMobile();
                  }}
                  className="w-full h-8 px-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 truncate"
                >
                  {selectableProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.code}] {p.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="text-xs font-medium text-slate-700 truncate">
                  {activeProject.name}
                </div>
              )}
            </div>
            {workspaceMode === 'procurement' ? (
              onOpenCounterpartWorkspace && (
                <button
                  type="button"
                  onClick={() => {
                    onCloseMobile();
                    onOpenCounterpartWorkspace();
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 hover:text-slate-900 rounded-md transition-colors whitespace-nowrap"
                >
                  <span>เปิดหน้างานโครงการนี้</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )
            ) : (
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onCloseMobile();
                    onBackToHub();
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 hover:text-slate-900 rounded-md transition-colors whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>เปลี่ยนโครงการ</span>
                </button>
                {role !== 'site' && onOpenCounterpartWorkspace && (
                  <button
                    type="button"
                    onClick={() => {
                      onCloseMobile();
                      onOpenCounterpartWorkspace();
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50/70 border border-blue-200 hover:bg-blue-100/80 rounded-md transition-colors whitespace-nowrap"
                  >
                    <span>เปิดงานจัดซื้อโครงการนี้</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Navigation Links */}
        <nav
          className={`flex-1 overflow-y-auto ${
            isCollapsed ? 'p-2 space-y-2.5' : 'px-2.5 py-2.5 space-y-3.5'
          }`}
        >
          {navGroups.map((group) => {
            const isOpen = isCollapsed || openGroups[group.id] !== false;
            const groupBadgeTotal = group.items.reduce(
              (sum, it) => sum + (sectionBadges?.[it.id] || 0),
              0
            );
            return (
              <div key={group.id} className="space-y-0.5">
                {!isCollapsed && (
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => toggleGroup(group.id)}
                    className="w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-900 rounded transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <span>{group.label}</span>
                      {!isOpen && groupBadgeTotal > 0 && (
                        <span className="font-mono text-[10px] text-amber-700 tabular-nums">
                          ({groupBadgeTotal})
                        </span>
                      )}
                    </span>
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </button>
                )}
                {isOpen &&
                  group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeSection === item.id;
                    const badgeCount = sectionBadges?.[item.id] || 0;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={
                          badgeCount > 0
                            ? `${item.label} (${badgeCount} รายการรอจัดการ)`
                            : item.label
                        }
                        onClick={() => {
                          onSelectSection(item.id);
                          onCloseMobile();
                        }}
                        className={`w-full flex items-center ${
                          isCollapsed
                            ? 'justify-center px-0 py-2 relative'
                            : 'justify-between gap-2 px-2.5 py-2'
                        } text-[13px] font-normal rounded-md transition-colors cursor-pointer ${
                          isActive
                            ? 'app-nav-active font-medium'
                            : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isActive ? 'text-white' : 'text-slate-500'
                            }`}
                          />
                          {!isCollapsed && (
                            <span className="min-w-0 truncate">{item.label}</span>
                          )}
                        </span>
                        {badgeCount > 0 &&
                          (isCollapsed ? (
                            <span
                              className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${
                                role === 'site' ? 'bg-rose-500' : 'bg-amber-500'
                              }`}
                            />
                          ) : (
                            <span
                              className={`font-mono text-[11px] font-medium tabular-nums shrink-0 ${
                                isActive
                                  ? 'text-amber-200'
                                  : role === 'site'
                                  ? 'text-rose-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {badgeCount}
                            </span>
                          ))}
                      </button>
                    );
                  })}
              </div>
            );
          })}
        </nav>

      </aside>
    );
  };

  return (
    <>
      <div className="hidden lg:block h-full">{renderSidebarBody(false)}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{renderSidebarBody(true)}</div>
        </div>
      )}
    </>
  );
};
