import { 
  Menu, 
  Activity, 
  History,
  LogOut
} from 'lucide-react';
import { ViewTab, UserRole, AppUser } from '../types';
import { useActiveUser } from '../services/userService';
import { useMasterData } from '../services/masterDataService';
import { DOCUMENT_LABELS } from '../../../documentTerminology';

interface HeaderProps {
  currentTab: ViewTab;
  onOpenMobileMenu: () => void;
  onOpenAI: () => void;
  onOpenTrashAudit?: (tab?: 'trash' | 'audit') => void;
  totalTransactionsCount?: number;
  userRole?: UserRole;
  currentUser?: AppUser | null;
  onLogout?: () => void;
  onOpenUserProfile?: () => void;
}

export type DepartmentZone = 'accounting_finance' | 'executive' | 'system';

interface TabMeta {
  department: DepartmentZone;
  departmentName: string;
  badgeColor: string;
  title: string;
  subtitle: string;
}

const TAB_METADATA: Record<ViewTab, TabMeta> = {
  // ส่วนของผู้บริหาร
  dashboard: {
    department: 'executive',
    departmentName: 'ส่วนของผู้บริหาร',
    badgeColor: 'bg-amber-50 text-amber-900 border-amber-300',
    title: 'แดชบอร์ดภาพรวมผู้บริหาร',
    subtitle: 'สรุปสภาพคล่อง, บริษัท / กิจการร่วมค้า, บัญชีธนาคาร และสถานะกระแสเงินสด'
  },
  pending_approvals: {
    department: 'executive',
    departmentName: 'ส่วนของผู้บริหาร',
    badgeColor: 'bg-amber-50 text-amber-900 border-amber-300',
    title: 'อนุมัติ & กำหนดจ่าย',
    subtitle: `คิวอนุมัติ${DOCUMENT_LABELS.DBM} (ดิจิทัล/เซ็นสด), ตัดจ่ายเงิน, เลื่อนกำหนดจ่าย, รายจ่ายนอกใบขอตั้งเบิก และตารางกระแสเงินสด 12 เดือน`
  },

  // บัญชี / การเงิน
  disbursements: {
    department: 'accounting_finance',
    departmentName: 'บัญชี / การเงิน',
    badgeColor: 'bg-emerald-50 text-[#009540] border-emerald-200',
    title: DOCUMENT_LABELS.DBM,
    subtitle: `สร้าง${DOCUMENT_LABELS.DBM}จากคิวชุดวางบิลและงวดงานที่ตรวจผ่านแล้ว เพื่อส่งอนุมัติ โอนจ่าย และส่งต่อโปรแกรมบัญชี (เช่น Express หรือโปรแกรมบัญชีอื่น)`
  },
  payment: {
    department: 'accounting_finance',
    departmentName: 'บัญชี / การเงิน',
    badgeColor: 'bg-emerald-50 text-[#009540] border-emerald-200',
    title: 'โอนจ่าย & บันทึกจ่ายเงิน (PV)',
    subtitle: `โอนจ่ายตามใบขอตั้งเบิกที่อนุมัติแล้ว แล้วกลับมาบันทึกยอดจ่ายจริง เลขที่${DOCUMENT_LABELS.PV} สำหรับส่งออกเข้าโปรแกรมบัญชี (เช่น Express หรือโปรแกรมบัญชีอื่น) และแนบสลิป`
  },
  transactions: {
    department: 'executive',
    departmentName: 'ส่วนของผู้บริหาร',
    badgeColor: 'bg-amber-50 text-amber-900 border-amber-300',
    title: DOCUMENT_LABELS.GL,
    subtitle: 'สมุดรายวันทั่วไป, บัญชีแยกประเภท, บันทึกเดบิต/เครดิต และกระทบยอดสเตทเมนต์'
  },
  todoist: {
    department: 'executive',
    departmentName: 'ส่วนของผู้บริหาร',
    badgeColor: 'bg-amber-50 text-amber-900 border-amber-300',
    title: 'แผนรายจ่าย & รายรับ',
    subtitle: `วางแผนรายจ่ายล่วงหน้า, คาดการณ์รายรับ, เตรียมสร้าง${DOCUMENT_LABELS.DBM} / บันทึกบัญชี และดูตารางกระแสเงินสด 12 เดือน`
  },
  document_templates: {
    department: 'system',
    departmentName: 'ตั้งค่าระบบ & ข้อมูล',
    badgeColor: 'bg-purple-50 text-purple-800 border-purple-200',
    title: 'แบบฟอร์มเอกสารมาตรฐาน',
    subtitle: 'ศูนย์รวมแบบฟอร์มเอกสารมาตรฐานฝ่ายการเงินและฝ่ายบัญชี & ภาษี พร้อมสั่งพิมพ์ A4'
  },

  // ส่วนของผู้บริหาร
  accounts: {
    department: 'executive',
    departmentName: 'ส่วนของผู้บริหาร',
    badgeColor: 'bg-emerald-50 text-[#009540] border-emerald-200',
    title: 'บัญชีธนาคาร & ชนสเตทเมนต์',
    subtitle: 'ตรวจยอดเงินฝากรับ-จ่ายคงเหลือแต่ละบัญชี และชนรายการกับสเตทเมนต์ธนาคารด้วยมือ'
  },
  tax_summary: {
    department: 'executive',
    departmentName: 'ส่วนของผู้บริหาร',
    badgeColor: 'bg-slate-100 text-slate-800 border-slate-300',
    title: 'สรุปภาษี & ประกันสังคม',
    subtitle: 'ภ.ง.ด. 1, 3, 53, ภาษีมูลค่าเพิ่ม (ภ.พ.30) และเงินสมทบ สปส.'
  },
  projects: {
    department: 'executive',
    departmentName: 'ส่วนของผู้บริหาร',
    badgeColor: 'bg-amber-50 text-amber-900 border-amber-300',
    title: 'ต้นทุน & กำไรโครงการ',
    subtitle: 'ภาพรวมกำไรขั้นต้น, สรุปรายรับ-รายจ่ายจริงเทียบโครงการ และภาระใบตั้งเบิกรอจ่าย'
  },
  reports: {
    department: 'executive',
    departmentName: 'ส่วนของผู้บริหาร',
    badgeColor: 'bg-amber-50 text-amber-900 border-amber-300',
    title: 'งบการเงิน, โครงการ & ภาษี',
    subtitle: 'งบกำไรขาดทุน (P&L), งบดุล, กระแสเงินสด, ต้นทุนโครงการ และสรุปภาษี (กรองแยกบริษัท & โครงการได้)'
  },
  ai_analysis: {
    department: 'executive',
    departmentName: 'ส่วนของผู้บริหาร',
    badgeColor: 'bg-amber-50 text-amber-900 border-amber-300',
    title: 'วิเคราะห์งบการเงิน & สภาพคล่อง',
    subtitle: 'สรุปกระแสเงินสดจากการดำเนินงาน, เฝ้าระวังโครงการขาดทุน และคำนวณ Cash Runway จากข้อมูลจริง'
  },

  // ตั้งค่าระบบ & ข้อมูล
  master_data: {
    department: 'system',
    departmentName: 'ตั้งค่าระบบ & ข้อมูล',
    badgeColor: 'bg-purple-50 text-purple-800 border-purple-200',
    title: 'ข้อมูลหลักองค์กร (Master Data)',
    subtitle: 'จัดการหัวบิลบริษัท, โลโก้, โครงการก่อสร้าง, บัญชีธนาคาร และฐานข้อมูลคู่ค้า'
  },
  user_management: {
    department: 'system',
    departmentName: 'ตั้งค่าระบบ & ข้อมูล',
    badgeColor: 'bg-purple-50 text-purple-800 border-purple-200',
    title: 'ผู้ใช้งาน & สิทธิ์ระบบ (User Management & RBAC)',
    subtitle: 'บริหารจัดการผู้ใช้งานในระบบ, กำหนดบทบาท Admin / Manager / User และควบคุมสิทธิ์การเข้าถึงเมนู'
  }
};

export function Header({
  currentTab,
  onOpenMobileMenu,
  onOpenAI,
  onOpenTrashAudit,
  userRole = 'executive',
  currentUser,
  onLogout,
  onOpenUserProfile,
}: HeaderProps) {
  const { activeUserName } = useActiveUser();
  const masterData = useMasterData();
  const primaryCompany =
    masterData.companies.find(c => c.isPrimary && c.isActive) ||
    masterData.companies[0];
  const isPrivileged = userRole === 'admin' || userRole === 'manager' || userRole === 'executive';
  const currentMeta = TAB_METADATA[currentTab] || {
    department: 'accounting_executive',
    departmentName: 'ฝ่ายบัญชี & ผู้บริหาร',
    badgeColor: 'bg-amber-50 text-amber-900 border-amber-300',
    title: 'ระบบบริหารงานก่อสร้าง & บัญชี',
    subtitle: primaryCompany?.name || 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด'
  };

  return (
    <header className="app-page-header bg-white border-b border-slate-200/80 sticky top-0 z-30 min-h-14 py-2 flex items-center shrink-0 print:hidden">
      <div className="w-full px-3 sm:px-4 lg:px-5">
        <div className="flex items-center justify-between gap-4">
          
          {/* Left: Mobile Menu Toggle & Current Page */}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={onOpenMobileMenu}
              className="lg:hidden w-9 h-9 flex items-center justify-center rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
              aria-label="เปิดเมนู"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="min-w-0 flex-1">
              <h1 className="text-sm sm:text-[15px] font-semibold text-slate-900 truncate leading-tight">
                {currentMeta.title}
              </h1>
            </div>
          </div>

          {/* Right: Financial Analytics & History */}
          <div className="flex items-center gap-1.5 shrink-0">
            {isPrivileged && (
              <>
                {onOpenTrashAudit && (
                  <button
                    type="button"
                    onClick={() => onOpenTrashAudit('trash')}
                    className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C81]/40"
                    title="ถังขยะ กู้คืน & ประวัติการแก้ไข"
                  >
                    <History className="w-4 h-4" />
                    <span className="hidden lg:inline">ประวัติ &amp; ถังขยะ</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onOpenAI}
                  className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-xs font-medium transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C81]/40 ${
                    currentTab === 'ai_analysis'
                      ? 'bg-slate-100 text-[#0F4C81] font-semibold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                  title="วิเคราะห์งบการเงิน & สภาพคล่อง"
                >
                  <Activity className="w-4 h-4" />
                  <span className="hidden md:inline">วิเคราะห์สภาพคล่อง</span>
                </button>
              </>
            )}

            {/* User Profile Control (shown only when interactive profile or logout is wired) */}
            {(onOpenUserProfile || onLogout) && (
              <div className="flex items-center gap-1 pl-2 ml-1 border-l border-slate-200">
                {onOpenUserProfile && (
                  <button
                    type="button"
                    onClick={onOpenUserProfile}
                    className="inline-flex items-center gap-2 px-2 h-8 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                    title="ดูหรือเปลี่ยนโปรไฟล์ผู้ใช้งาน"
                  >
                    <div className="w-6 h-6 rounded-full bg-[#0F4C81] text-white font-semibold text-[11px] flex items-center justify-center shrink-0">
                      {(currentUser?.name || activeUserName || 'U').charAt(0)}
                    </div>
                    <span className="max-w-[120px] truncate hidden sm:inline font-medium text-slate-900">
                      {currentUser?.name || activeUserName || 'ผู้ใช้งาน'}
                    </span>
                  </button>
                )}

                {onLogout && (
                  <button
                    type="button"
                    onClick={onLogout}
                    aria-label="ออกจากระบบ"
                    className="w-8 h-8 flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer shrink-0"
                    title="ออกจากระบบ"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
