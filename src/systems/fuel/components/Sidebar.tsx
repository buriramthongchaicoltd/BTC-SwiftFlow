import React from "react";
import {
  LayoutDashboard,
  ArrowDownToLine,
  ArrowUpFromLine,
  Truck,
  Wrench,
  Package,
  ChevronLeft,
  ChevronRight,
  LogOut,
  X,
  BarChart3,
  Sliders,
  ClipboardList,
} from "lucide-react";
import { TabType, User } from "../types";

export interface NavItemConfig {
  id: TabType;
  title: string;
  shortTitle: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeCount?: number;
  badgeType?: "warning" | "danger" | "info" | "success";
}

export interface NavGroupConfig {
  id: string;
  groupTitle: string;
  items: NavItemConfig[];
}

interface SidebarProps {
  currentTab: TabType;
  onSelectTab: (tab: TabType) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  currentUser: User;
  onLogout?: () => void;
  pendingRelocationsCount: number;
  pendingRepairsCount: number;
  lowStockPartsCount: number;
  lowStockFuelCount?: number;
  frontendOnly?: boolean;
  onOpenNewReceipt: () => void;
  onOpenNewDisbursement: () => void;
  onOpenNewRepair: () => void;
}

export default function Sidebar({
  currentTab,
  onSelectTab,
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
  currentUser,
  onLogout,
  pendingRelocationsCount,
  pendingRepairsCount,
  lowStockPartsCount,
  lowStockFuelCount = 0,
  frontendOnly = false,
  onOpenNewReceipt,
  onOpenNewDisbursement,
  onOpenNewRepair,
}: SidebarProps) {
  // Navigation Menu Structure Divided Into Clear Functional Groups
  const navGroups: NavGroupConfig[] = [
    {
      id: "analytics",
      groupTitle: "ภาพรวม",
      items: [
        {
          id: "dashboard",
          title: "ภาพรวมสต็อก",
          shortTitle: "ภาพรวมสต็อก",
          description: "สรุปภาพรวมสต๊อกคงคลังน้ำมัน อะไหล่ และเครื่องจักร",
          icon: LayoutDashboard,
          badgeCount: (lowStockFuelCount || 0) + (lowStockPartsCount || 0),
          badgeType: "danger",
        },
        {
          id: "reports",
          title: "รายงาน & สรุป",
          shortTitle: "รายงาน & สรุป",
          description: "สรุปจัดซื้อรายปี ต้นทุนโครงการ และรายงานเครื่องจักร",
          icon: BarChart3,
        },
      ],
    },
    {
      id: "fuel_operations",
      groupTitle: "งานน้ำมัน",
      items: [
        {
          id: "receipts",
          title: "รับเข้าน้ำมัน",
          shortTitle: "รับเข้าน้ำมัน",
          description: "บันทึกซื้อน้ำมันเข้าคลังและใบส่งของ",
          icon: ArrowDownToLine,
        },
        {
          id: "disbursements",
          title: "เบิกจ่ายน้ำมัน",
          shortTitle: "เบิกจ่ายน้ำมัน",
          description: "บันทึกจ่ายน้ำมันรายคัน เลขไมล์ และไซต์งาน",
          icon: ArrowUpFromLine,
        },
        {
          id: "history",
          title: "บัญชีคุมน้ำมัน",
          shortTitle: "บัญชีคุมน้ำมัน",
          description: "ประวัติรับเข้า-เบิกจ่ายรวม และส่งออกรายงาน",
          icon: ClipboardList,
        },
      ],
    },
    {
      id: "fleet_operations",
      groupTitle: "เครื่องจักร & ซ่อมบำรุง",
      items: [
        {
          id: "relocation",
          title: "แจ้งย้ายเครื่องจักร",
          shortTitle: "แจ้งย้ายเครื่องจักร",
          description: "โอนย้ายไซต์งานและอัปเดตจุดประจำการ",
          icon: Truck,
          badgeCount: pendingRelocationsCount,
          badgeType: "warning",
        },
        {
          id: "repair",
          title: "แจ้งซ่อม & PM",
          shortTitle: "แจ้งซ่อม & PM",
          description: "เปิดใบสั่งซ่อมและรอบบำรุงรักษา",
          icon: Wrench,
          badgeCount: pendingRepairsCount,
          badgeType: "warning",
        },
        {
          id: "parts",
          title: "สต็อกอะไหล่",
          shortTitle: "สต็อกอะไหล่",
          description: "คลังอะไหล่ โอนย้าย และเบิกใช้งาน",
          icon: Package,
          badgeCount: lowStockPartsCount,
          badgeType: "danger",
        },
      ],
    },
    {
      id: "system_admin",
      groupTitle: "ตั้งค่า",
      items: [
        {
          id: "settings",
          title: "ตั้งค่าสูตร & เกณฑ์",
          shortTitle: "ตั้งค่าสูตร & เกณฑ์",
          description: "เกณฑ์อัตราสิ้นเปลือง สูตรต้นทุน และกฎ PM",
          icon: Sliders,
        },
      ],
    },
  ];

  const handleItemClick = (tabId: TabType) => {
    onSelectTab(tabId);
    onCloseMobile();
  };

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          className="md:hidden fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs transition-opacity"
          aria-hidden="true"
        />
      )}

      {/* Main Sidebar Container */}
      <aside
        id="fuel-sidebar"
        className={`
          app-sidebar fixed md:sticky top-0 left-0 z-50 h-screen
          bg-white text-slate-800 flex flex-col
          border-r border-slate-200 transition-[width,transform] duration-200 ease-in-out
          ${isMobileOpen ? "translate-x-0 w-72" : "-translate-x-full md:translate-x-0"}
          ${isCollapsed ? "md:w-[60px]" : "md:w-64"}
        `}
      >
        {/* Top Bar with Collapse Control */}
        <div className="h-[52px] px-3 flex items-center justify-between border-b border-slate-200 bg-white shrink-0">
          <div className="flex items-center space-x-2.5 min-w-0 overflow-hidden">
            <img
              src="/fuel/logo.png"
              alt="BTC Logo"
              width={28}
              height={28}
              className="h-7 w-7 object-contain rounded-md border border-slate-200 bg-white p-0.5 shrink-0"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />

            {!isCollapsed && (
              <span className="text-xs font-semibold text-slate-900 truncate">
                คลังน้ำมัน &amp; เครื่องจักร
              </span>
            )}
          </div>

          {/* Desktop Collapse Toggle / Mobile Close Button */}
          <div className="flex items-center">
            <button
              onClick={onCloseMobile}
              className="md:hidden text-slate-500 hover:text-slate-800 hover:bg-slate-100 p-1.5 rounded-lg transition"
              title="ปิดเมนู"
              aria-label="ปิดเมนู"
            >
              <X className="w-5 h-5" />
            </button>
            <button
              onClick={onToggleCollapse}
              className="hidden md:flex text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 p-1.5 rounded-lg transition border border-slate-200/80 cursor-pointer"
              title={isCollapsed ? "ขยายแถบเมนู (Expand)" : "ย่อแถบเมนู (Collapse)"}
              aria-label={isCollapsed ? "ขยายแถบเมนู" : "ย่อแถบเมนู"}
              aria-expanded={!isCollapsed}
            >
              {isCollapsed ? <ChevronRight className="w-4 h-4 text-emerald-600" /> : <ChevronLeft className="w-4 h-4 text-slate-600" />}
            </button>
          </div>
        </div>

        {/* Quick actions are shown in the mobile drawer; desktop uses the top header */}
        <div className="md:hidden p-3 border-b border-slate-200/80 bg-slate-50">
            <div className="text-[10.5px] font-black text-slate-500 mb-2">เมนูด่วน</div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                onClick={() => {
                  onOpenNewReceipt();
                  onCloseMobile();
                }}
                className="px-2 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-md text-slate-700 text-[11px] font-bold flex flex-col items-center justify-center transition cursor-pointer"
                title="บันทึกรับเข้าน้ำมัน"
              >
                <ArrowDownToLine aria-hidden="true" className="w-3.5 h-3.5 mb-0.5 text-emerald-700" />
                <span>+ รับเข้า</span>
              </button>

              <button
                onClick={() => {
                  onOpenNewDisbursement();
                  onCloseMobile();
                }}
                className="px-2 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-md text-slate-700 text-[11px] font-bold flex flex-col items-center justify-center transition cursor-pointer"
                title="บันทึกเบิกจ่ายน้ำมัน"
              >
                <ArrowUpFromLine aria-hidden="true" className="w-3.5 h-3.5 mb-0.5 text-blue-700" />
                <span>+ เบิกจ่าย</span>
              </button>

              <button
                onClick={() => {
                  onOpenNewRepair();
                  onCloseMobile();
                }}
                className="px-2 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-md text-slate-700 text-[11px] font-bold flex flex-col items-center justify-center transition cursor-pointer"
                title="บันทึกแจ้งซ่อมเครื่องจักร"
              >
                <Wrench aria-hidden="true" className="w-3.5 h-3.5 mb-0.5 text-amber-700" />
                <span>+ แจ้งซ่อม</span>
              </button>
            </div>
        </div>

        {/* Navigation Menu Groups (Scrollable) */}
        <div className="flex-1 overflow-y-auto py-3 px-2 space-y-3.5 scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-transparent">
          {navGroups.map((group) => (
            <div key={group.id} className="space-y-0.5">
              {/* Group Header */}
              {!isCollapsed ? (
                <div className="px-2.5 pt-1.5 pb-1">
                  <span className="text-[11px] font-semibold text-slate-500">
                    {group.groupTitle}
                  </span>
                </div>
              ) : (
                <div className="h-px bg-slate-200 my-2 mx-2" />
              )}

              {/* Group Items */}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = currentTab === item.id;
                  const Icon = item.icon;

                  return (
                    <button
                      key={item.id}
                      onClick={() => handleItemClick(item.id)}
                      title={isCollapsed ? `${item.title} - ${item.description}` : undefined}
                      aria-label={item.title}
                      aria-current={isActive ? "page" : undefined}
                      className={`
                        w-full group flex items-center rounded-lg transition-colors duration-150 cursor-pointer
                        ${isCollapsed ? "justify-center p-2.5" : "px-2.5 py-2 space-x-2.5 text-left"}
                        ${
                          isActive
                            ? "app-nav-active font-medium"
                            : "text-slate-700 hover:bg-slate-100 font-normal"
                        }
                      `}
                    >
                      <div className="relative shrink-0 flex items-center justify-center">
                        <Icon
                          aria-hidden="true"
                          className={`
                            w-4 h-4
                            ${isActive ? "text-white" : "text-slate-500 group-hover:text-slate-700"}
                          `}
                        />
                        {isCollapsed && item.badgeCount && item.badgeCount > 0 ? (
                          <span
                            className={`
                              absolute -top-1 -right-1 w-2 h-2 rounded-full
                              ${
                                item.badgeType === "danger"
                                  ? "bg-rose-600"
                                  : item.badgeType === "warning"
                                  ? "bg-amber-500"
                                  : "bg-[#0F4C81]"
                              }
                            `}
                          />
                        ) : null}
                      </div>

                      {!isCollapsed && (
                        <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
                          <span className="text-[13px] truncate">
                            {item.shortTitle}
                          </span>

                          {item.badgeCount && item.badgeCount > 0 ? (
                            <span
                              className={`
                                shrink-0 font-mono text-[11px] font-medium tabular-nums
                                ${
                                  isActive
                                    ? "text-amber-200"
                                    : item.badgeType === "danger"
                                    ? "text-rose-700"
                                    : item.badgeType === "warning"
                                    ? "text-amber-700"
                                    : "text-[#0F4C81]"
                                }
                              `}
                            >
                              {item.badgeCount}
                            </span>
                          ) : null}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* User Profile Footer (only shown when authentication/logout is active) */}
        {!frontendOnly && (
          <div className="p-3 border-t border-slate-200/90 bg-slate-50 flex items-center justify-between shrink-0">
            <div className="flex items-center space-x-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-slate-700 text-white flex items-center justify-center font-bold text-xs shrink-0">
                {currentUser.Name.substring(0, 2).toUpperCase()}
              </div>

              {!isCollapsed && (
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-slate-800 block truncate leading-tight">
                    {currentUser.Name}
                  </span>
                  <span className="text-[10px] text-slate-500 block truncate">
                    {currentUser.Role}
                  </span>
                </div>
              )}
            </div>

            {onLogout && (
              <button
                onClick={onLogout}
                className="text-slate-400 hover:text-rose-600 hover:bg-rose-50 p-1.5 rounded-lg transition cursor-pointer"
                title="ออกจากระบบ"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </aside>
    </>
  );
}
