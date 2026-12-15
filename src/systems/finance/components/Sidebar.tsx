import { useState } from 'react';
import { 
  LayoutDashboard, 
  ReceiptText, 
  WalletCards, 
  FileSpreadsheet, 
  CheckSquare, 
  Calendar,
  Download, 
  Upload, 
  X, 
  TrendingUp, 
  CreditCard,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Users
} from 'lucide-react';
import { ViewTab, UserRole, AppUser } from '../types';
import { hasTabPermission } from '../services/userService';

interface SidebarProps {
  currentTab: ViewTab;
  onSelectTab: (tab: ViewTab) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onOpenAI: () => void;
  onExportCSV: () => void;
  onImportCSVClick: () => void;
  userRole?: UserRole;
  currentUser?: AppUser | null;
  totalTransactionsCount: number;
  pendingTasksCount: number;
  disbursementsCount?: number;
  pendingDisbursementsCount?: number;
  pendingApprovalCount?: number;
  pendingUsersCount?: number;
  netBalance: number;
}

export function Sidebar({
  currentTab,
  onSelectTab,
  isOpenMobile,
  onCloseMobile,
  onExportCSV,
  onImportCSVClick,
  userRole = 'executive',
  currentUser,
  totalTransactionsCount,
  pendingTasksCount,
  disbursementsCount = 0,
  pendingDisbursementsCount = 0,
  pendingApprovalCount = 0,
  pendingUsersCount = 0,
  netBalance
}: SidebarProps) {
  const isPrivileged = userRole === 'admin' || userRole === 'manager' || userRole === 'executive';
  const isAllowed = (tab: ViewTab) => {
    if (tab === 'user_management') return false;
    if (!currentUser) return true;
    return hasTabPermission(currentUser, tab);
  };
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({
    operations: false,
    summary: false
  });

  const toggleSection = (sectionKey: string) => {
    setCollapsedSections(prev => ({
      ...prev,
      [sectionKey]: !prev[sectionKey]
    }));
  };

  const handleSelect = (tab: ViewTab) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const formattedBalance = new Intl.NumberFormat('th-TH', {
    style: 'currency',
    currency: 'THB',
    maximumFractionDigits: 0
  }).format(netBalance);

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {isOpenMobile && (
        <div 
          onClick={onCloseMobile}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-40 lg:hidden transition-opacity print:hidden"
        />
      )}

      {/* Sidebar Container */}
      <aside 
        className={`app-sidebar
          fixed top-0 bottom-0 left-0 z-50 w-64 bg-white text-slate-800 flex flex-col border-r border-slate-200/80 shadow-xl lg:shadow-none transition-transform duration-200 ease-in-out shrink-0 print:hidden
          lg:translate-x-0 lg:static lg:z-auto
          ${isOpenMobile ? 'translate-x-0' : '-translate-x-full'}
        `}
      >
        {/* Mobile-only close control */}
        <div className="h-14 px-4 border-b border-slate-200/80 flex items-center justify-end shrink-0 lg:hidden">
          <button 
            type="button"
            onClick={onCloseMobile}
            aria-label="ปิดเมนู"
            className="lg:hidden w-9 h-9 flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Sections */}
        <div className="flex-1 overflow-y-auto py-3 px-3 space-y-3">

          {/* PRIMARY OVERVIEW */}
          {isAllowed('dashboard') && (
            <div className="space-y-0.5 pb-2 border-b border-slate-100">
              <button
                type="button"
                aria-current={currentTab === 'dashboard' ? 'page' : undefined}
                onClick={() => handleSelect('dashboard')}
                className={`w-full text-left flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C81]/40 ${
                  currentTab === 'dashboard'
                    ? 'app-nav-active text-white font-medium'
                    : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-900 font-normal'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <LayoutDashboard className={`w-4 h-4 shrink-0 ${currentTab === 'dashboard' ? 'text-white' : 'text-slate-500'}`} />
                  <span className="truncate">ภาพรวมการเงิน</span>
                </div>
              </button>
            </div>
          )}

          {/* ZONE 1: บัญชี / การเงิน (Accounting & Finance Operations) */}
          {([ 'disbursements', 'payment' ] as ViewTab[]).some(isAllowed) && (
            <div className="space-y-1">
              <button
                type="button"
                aria-expanded={!collapsedSections.operations}
                onClick={() => toggleSection('operations')}
                className="w-full flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 transition-colors cursor-pointer rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
              >
                <span>บัญชี / การเงิน</span>
                {collapsedSections.operations ? (
                  <ChevronRight className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {!collapsedSections.operations && (
                <div className="space-y-0.5">
                  {isAllowed('disbursements') && (
                    <button
                      type="button"
                      aria-current={currentTab === 'disbursements' ? 'page' : undefined}
                      onClick={() => handleSelect('disbursements')}
                      className={`w-full text-left flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C81]/40 ${
                        currentTab === 'disbursements'
                          ? 'app-nav-active text-white font-medium'
                          : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-900 font-normal'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileSpreadsheet className={`w-4 h-4 shrink-0 ${currentTab === 'disbursements' ? 'text-white' : 'text-slate-500'}`} />
                        <span className="truncate">ใบขอตั้งเบิก</span>
                      </div>
                    </button>
                  )}

                  {isAllowed('payment') && (
                    <button
                      type="button"
                      aria-current={currentTab === 'payment' ? 'page' : undefined}
                      onClick={() => handleSelect('payment')}
                      className={`w-full text-left flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C81]/40 ${
                        currentTab === 'payment'
                          ? 'app-nav-active text-white font-medium'
                          : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-900 font-normal'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CreditCard className={`w-4 h-4 shrink-0 ${currentTab === 'payment' ? 'text-white' : 'text-slate-500'}`} />
                        <span className="truncate">บันทึกจ่ายเงิน</span>
                      </div>
                      {pendingDisbursementsCount > 0 && (
                        <span className={`text-[11px] font-mono font-medium tabular-nums shrink-0 ${
                          currentTab === 'payment' ? 'text-amber-200' : 'text-amber-700'
                        }`}>
                          {pendingDisbursementsCount}
                        </span>
                      )}
                    </button>
                  )}

                </div>
              )}
            </div>
          )}

          {/* ZONE 2: บริหารและตรวจสอบ */}
          {([ 'pending_approvals', 'todoist', 'transactions', 'accounts', 'reports' ] as ViewTab[]).some(isAllowed) && (
            <div className={`space-y-1 ${([ 'disbursements', 'payment' ] as ViewTab[]).some(isAllowed) ? 'pt-2 border-t border-slate-100' : ''}`}>
              <button
                type="button"
                aria-expanded={!collapsedSections.summary}
                onClick={() => toggleSection('summary')}
                className="w-full flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 transition-colors cursor-pointer rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C81]/40"
              >
                <span>ตรวจสอบ &amp; รายงาน</span>
                {collapsedSections.summary ? (
                  <ChevronRight className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {!collapsedSections.summary && (
                <div className="space-y-0.5">
                  {isAllowed('pending_approvals') && (
                    <button
                      type="button"
                      aria-current={currentTab === 'pending_approvals' ? 'page' : undefined}
                      onClick={() => handleSelect('pending_approvals')}
                      className={`w-full text-left flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C81]/40 ${
                        currentTab === 'pending_approvals'
                          ? 'app-nav-active text-white font-medium'
                          : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-900 font-normal'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CheckSquare className={`w-4 h-4 shrink-0 ${currentTab === 'pending_approvals' ? 'text-white' : 'text-slate-500'}`} />
                        <span className="truncate">อนุมัติ &amp; กำหนดจ่าย</span>
                      </div>
                      {pendingApprovalCount > 0 && (
                        <span className={`text-[11px] font-mono font-medium tabular-nums shrink-0 ${
                          currentTab === 'pending_approvals' ? 'text-amber-200' : 'text-amber-700'
                        }`}>
                          {pendingApprovalCount}
                        </span>
                      )}
                    </button>
                  )}

                  {isAllowed('todoist') && (
                    <button
                      type="button"
                      aria-current={currentTab === 'todoist' ? 'page' : undefined}
                      onClick={() => handleSelect('todoist')}
                      className={`w-full text-left flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C81]/40 ${
                        currentTab === 'todoist'
                          ? 'app-nav-active text-white font-medium'
                          : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-900 font-normal'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Calendar className={`w-4 h-4 shrink-0 ${currentTab === 'todoist' ? 'text-white' : 'text-slate-500'}`} />
                        <span className="truncate">แผนรับ-จ่ายล่วงหน้า</span>
                      </div>
                      {pendingTasksCount > 0 && (
                        <span className={`text-[11px] font-mono font-medium tabular-nums shrink-0 ${
                          currentTab === 'todoist' ? 'text-amber-200' : 'text-[#0F4C81]'
                        }`}>
                          {pendingTasksCount}
                        </span>
                      )}
                    </button>
                  )}

                  {isAllowed('transactions') && (
                    <button
                      type="button"
                      aria-current={currentTab === 'transactions' ? 'page' : undefined}
                      onClick={() => handleSelect('transactions')}
                      className={`w-full text-left flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C81]/40 ${
                        currentTab === 'transactions'
                          ? 'app-nav-active text-white font-medium'
                          : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-900 font-normal'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ReceiptText className={`w-4 h-4 shrink-0 ${currentTab === 'transactions' ? 'text-white' : 'text-slate-500'}`} />
                        <span className="truncate">สมุดบัญชีรับ-จ่าย</span>
                      </div>
                    </button>
                  )}

                  {isAllowed('accounts') && (
                    <button
                      type="button"
                      aria-current={currentTab === 'accounts' ? 'page' : undefined}
                      onClick={() => handleSelect('accounts')}
                      className={`w-full text-left flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C81]/40 ${
                        currentTab === 'accounts'
                          ? 'app-nav-active text-white font-medium'
                          : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-900 font-normal'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <WalletCards className={`w-4 h-4 shrink-0 ${currentTab === 'accounts' ? 'text-white' : 'text-slate-500'}`} />
                        <span className="truncate">บัญชี &amp; ชนสเตทเมนต์</span>
                      </div>
                    </button>
                  )}

                  {isAllowed('reports') && (
                    <button
                      type="button"
                      aria-current={currentTab === 'reports' ? 'page' : undefined}
                      onClick={() => handleSelect('reports')}
                      className={`w-full text-left flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C81]/40 ${
                        currentTab === 'reports'
                          ? 'app-nav-active text-white font-medium'
                          : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-900 font-normal'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <BarChart3 className={`w-4 h-4 shrink-0 ${currentTab === 'reports' ? 'text-white' : 'text-slate-500'}`} />
                        <span className="truncate">รายงาน &amp; ภาษี</span>
                      </div>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ZONE 3: นำเข้า / ส่งออก CSV */}
          {(isAllowed('user_management') || isPrivileged) && (
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <div className="px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                นำเข้า / ส่งออกข้อมูล
              </div>

              {isAllowed('user_management') && (
                <button
                  type="button"
                  aria-current={currentTab === 'user_management' ? 'page' : undefined}
                  onClick={() => handleSelect('user_management')}
                  className={`w-full text-left flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C81]/40 ${
                    currentTab === 'user_management'
                      ? 'app-nav-active text-white font-medium'
                      : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-900 font-normal'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Users className={`w-4 h-4 shrink-0 ${currentTab === 'user_management' ? 'text-white' : 'text-slate-500'}`} />
                    <span className="truncate">ผู้ใช้งาน &amp; สิทธิ์</span>
                  </div>
                  {pendingUsersCount > 0 && (
                    <span
                      className={`text-[11px] font-mono font-semibold tabular-nums shrink-0 ${
                        currentTab === 'user_management' ? 'text-amber-200' : 'text-amber-700'
                      }`}
                      title="คำขอลงทะเบียนรออนุมัติ"
                    >
                      {pendingUsersCount}
                    </span>
                  )}
                </button>
              )}

              {isPrivileged && (
                <div className="grid grid-cols-2 gap-1.5 px-1">
                  <button
                    type="button"
                    onClick={() => {
                      onImportCSVClick();
                      onCloseMobile();
                    }}
                    className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80 transition-colors cursor-pointer"
                    title="นำเข้าไฟล์ CSV"
                  >
                    <Upload className="w-3.5 h-3.5 text-slate-500" />
                    <span>นำเข้า</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onExportCSV();
                      onCloseMobile();
                    }}
                    className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80 transition-colors cursor-pointer"
                    title="ส่งออกไฟล์ CSV"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-500" />
                    <span>ส่งออก</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sidebar Footer: ยอดเงินคงเหลือสุทธิ */}
        <div className="px-4 py-3 border-t border-slate-200/80 bg-slate-50/50 shrink-0 flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[11px] text-slate-500 block truncate">
              ยอดเงินคงเหลือสุทธิ
            </span>
            <p className="text-sm font-semibold text-slate-900 font-mono tabular-nums truncate mt-0.5">
              {userRole === 'user' || userRole === 'staff' ? '฿ ••••••••' : formattedBalance}
            </p>
          </div>
          <TrendingUp className="w-4 h-4 text-emerald-700 shrink-0" />
        </div>
      </aside>
    </>
  );
}
