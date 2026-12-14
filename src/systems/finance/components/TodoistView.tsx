import React, { useState, useMemo, useEffect, FormEvent } from 'react';
import { Disbursement, TodoTask, Transaction, UserRole, ViewTab } from '../types';
import { formatCurrency, formatDisbursementItemsSummary, getDisbursementItemDescriptions, matchesCompanyFilter } from '../utils/accounting';
import { formatSignerDisplay } from '../utils/paymentUtils';
import { computeAllPlanSummaries, PlanComputedSummary } from '../utils/planForecastUtils';
import { SearchableCombobox } from './SearchableCombobox';
import { RescheduleModal } from './RescheduleModal';
import { PaperApprovalModal, PaperApprovalSubmission } from './PaperApprovalModal';
import { formatThaiDateDisplay, tryParseToIsoYmd } from '../services/btcFlowWorkspaceService';
import { getActiveUserName, useActiveUser } from '../services/userService';
import { numberToThaiBaht } from '../utils/thaiBahtText';
import {
  findMasterCompany,
  findMasterProject,
  useMasterData
} from '../services/masterDataService';
import { 
  CheckSquare, 
  Square, 
  Plus, 
  Calendar, 
  Trash2, 
  CheckCircle2, 
  Search, 
  X,
  RotateCcw,
  Lock,
  AlertTriangle,
  Loader2,
  Eye,
  FileText,
  FileCheck2,
  CreditCard,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  ReceiptText,
  Paperclip,
  ShieldCheck,
  ChevronDown
} from 'lucide-react';

interface TodoistViewProps {
  tasks: TodoTask[];
  disbursements?: Disbursement[];
  transactions?: Transaction[];
  projectsList?: string[];
  companiesList?: string[];
  userRole?: UserRole;
  onToggleTask: (id: string) => Promise<void> | void;
  onAddTask: (task: Omit<TodoTask, 'id' | 'createdAt'>) => Promise<void> | void;
  onUpdateTask?: (task: TodoTask) => Promise<void> | void;
  onDeleteTask: (id: string) => Promise<void> | void;
  onViewDisbursement?: (disbursement: Disbursement) => void;
  onReviewDisbursement?: (disbursement: Disbursement) => void;
  onRecordPaperApproval?: (id: string, data: PaperApprovalSubmission) => Promise<void> | void;
  onTransferDisbursement?: (disbursement: Disbursement) => void;
  onRescheduleDisbursement?: (id: string, newDueDate: string, reason?: string, rescheduledBy?: string) => void;
  onOpenNewDbmFromPlan?: (task: TodoTask) => void;
  onOpenNewTx?: (
    type?: 'expense' | 'income' | 'transfer',
    initialCompany?: string,
    initialAccount?: string,
    initialDescription?: string,
    initialAmount?: number,
    initialDate?: string,
    initialPlanTaskId?: string
  ) => void;
  onNavigateTab?: (tab: ViewTab) => void;
  initialWorkflowFilter?: WorkflowStatusFilter;
  viewMode?: 'approvals' | 'plans';
}

export type WorkflowStatusFilter = 'all' | 'pending_review' | 'approved' | 'postponed';
type TimeHorizon = 'active' | 'today' | 'this_month' | 'overdue' | 'completed' | 'all';
type CategoryFilter = 'all' | 'tax' | 'payroll' | 'contractor' | 'banking' | 'retention' | 'billing' | 'general';

interface ScheduleItem {
  key: string;
  kind: 'task' | 'dbm';
  txType: 'expense' | 'income';
  title: string;
  description?: string;
  dueDate: string;
  originalDueDate?: string;
  rescheduleReason?: string;
  isPostponed: boolean;
  dbmStatus?: Disbursement['status'];
  priority: 'urgent' | 'high' | 'medium' | 'low';
  category: TodoTask['category'];
  completed: boolean;
  amount: number;
  project?: string;
  company?: string;
  assignedTo?: string;
  task?: TodoTask;
  dbm?: Disbursement;
  planSummary?: PlanComputedSummary;
  linkedPlanTitle?: string;
}

export function TodoistView({
  tasks,
  disbursements = [],
  transactions = [],
  projectsList = [],
  companiesList = [],
  userRole = 'executive',
  onToggleTask,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onViewDisbursement,
  onReviewDisbursement,
  onRecordPaperApproval,
  onTransferDisbursement,
  onRescheduleDisbursement,
  onOpenNewDbmFromPlan,
  onOpenNewTx,
  initialWorkflowFilter = 'all',
  viewMode = 'approvals'
}: TodoistViewProps) {
  const isPlansMode = viewMode === 'plans';
  const isPrivileged = userRole === 'admin' || userRole === 'manager' || userRole === 'executive';
  const { activeUserName } = useActiveUser();
  const lockedActorName = (activeUserName || getActiveUserName() || '').trim();
  // Current active date reference
  const todayStr = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }, []);

  // Filter States
  const [timeHorizon, setTimeHorizon] = useState<TimeHorizon>('active');
  const [workflowFilter, setWorkflowFilter] = useState<WorkflowStatusFilter>(initialWorkflowFilter);
  const [isDbmZoneCollapsed, setIsDbmZoneCollapsed] = useState(false);
  const [isExpensePlanCollapsed, setIsExpensePlanCollapsed] = useState(false);
  const [isIncomePlanCollapsed, setIsIncomePlanCollapsed] = useState(false);
  const [dbmRenderLimit, setDbmRenderLimit] = useState(50);
  const [expensePlanRenderLimit, setExpensePlanRenderLimit] = useState(30);
  const [incomePlanRenderLimit, setIncomePlanRenderLimit] = useState(30);
  const [companyFilter, setCompanyFilter] = useState<string>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => todayStr.slice(0, 7));
  const [forecastYear, setForecastYear] = useState<string>('rolling');

  useEffect(() => {
    setWorkflowFilter(initialWorkflowFilter);
    if (initialWorkflowFilter !== 'all') {
      setTimeHorizon('active');
    }
  }, [initialWorkflowFilter]);

  useEffect(() => {
    setDbmRenderLimit(50);
    setExpensePlanRenderLimit(30);
    setIncomePlanRenderLimit(30);
  }, [timeHorizon, workflowFilter, companyFilter, projectFilter, categoryFilter, searchQuery, selectedMonth]);

  const forecastYearOptions = useMemo(() => {
    const curY = Number(todayStr.slice(0, 4));
    const years = new Set<number>([curY - 1, curY, curY + 1, curY + 2]);
    tasks.forEach(t => {
      const iso = tryParseToIsoYmd(t.dueDate);
      if (iso) years.add(Number(iso.slice(0, 4)));
    });
    disbursements.forEach(d => {
      if (d.status === 'cancelled') return;
      const iso = tryParseToIsoYmd(d.dueDate || d.entryDate);
      if (iso) years.add(Number(iso.slice(0, 4)));
    });
    if (forecastYear !== 'rolling' && /^\d{4}$/.test(forecastYear)) {
      years.add(Number(forecastYear));
    }
    return Array.from(years)
      .filter(y => y > 2000 && y < 2200)
      .sort((a, b) => a - b)
      .map(y => ({
        value: String(y),
        label: `ปี ${y + 543}${y === curY ? ' (ปัจจุบัน)' : ''}`
      }));
  }, [tasks, disbursements, forecastYear, todayStr]);

  const monthOptions = useMemo(() => {
    const now = new Date();
    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const set = new Set<string>();
    for (let offset = -2; offset <= 4; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      set.add(ym);
    }
    tasks.forEach(t => {
      const iso = tryParseToIsoYmd(t.dueDate);
      if (iso) set.add(iso.slice(0, 7));
    });
    disbursements.forEach(d => {
      if (d.status === 'cancelled') return;
      const iso = tryParseToIsoYmd(d.dueDate || d.entryDate);
      if (iso) set.add(iso.slice(0, 7));
    });
    if (selectedMonth) set.add(selectedMonth);

    return Array.from(set).sort().map(ym => {
      const [yStr, mStr] = ym.split('-');
      const d = new Date(Number(yStr), Number(mStr) - 1, 1);
      const label = new Intl.DateTimeFormat('th-TH', { month: 'long', year: 'numeric' }).format(d);
      return {
        value: ym,
        label: ym === currentMonthKey ? `${label} (ปัจจุบัน)` : label
      };
    });
  }, [tasks, disbursements, selectedMonth, todayStr]);

  // New Task Form Modal State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [taskType, setTaskType] = useState<'expense' | 'income'>('expense');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<'urgent' | 'high' | 'medium' | 'low' | ''>('');
  const [category, setCategory] = useState<'tax' | 'payroll' | 'contractor' | 'banking' | 'retention' | 'billing' | 'general' | ''>('');
  const [amount, setAmount] = useState<string>('');
  const [project, setProject] = useState<string>('');
  const [company, setCompany] = useState<string>('');
  const [assignedTo, setAssignedTo] = useState<string>('');
  const [remindBeforeDays, setRemindBeforeDays] = useState<string>('5');
  const [planFormError, setPlanFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isFormOpen) return;
    setPlanFormError(null);
    setTitle('');
    setDescription('');
    setDueDate('');
    setPriority('');
    setCategory('');
    setAmount('');
    setProject('');
    setCompany('');
    setAssignedTo('');
    setRemindBeforeDays('5');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFormOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFormOpen]);

  const commonTaskTemplates = [
    'ยื่นแบบและชำระ ภ.ง.ด.1 (หัก ณ ที่จ่ายเงินเดือน)',
    'ยื่นแบบและชำระ ภ.ง.ด.3 (หัก ณ ที่จ่ายบุคคลธรรมดา)',
    'ยื่นแบบและชำระ ภ.ง.ด.53 (หัก ณ ที่จ่ายนิติบุคคล)',
    'ยื่นแบบและชำระ ภ.พ.30 (ภาษีมูลค่าเพิ่ม VAT)',
    'นำส่งเงินสมทบกองทุนประกันสังคม (สปส. 1-10)',
    'จ่ายเงินเดือนพนักงานประจำงวดสิ้นเดือน',
    'จ่ายค่าแรงงานรายวันคนงานไซต์ก่อสร้าง',
    'ตรวจรับค่างวดงานผู้รับเหมาช่วง (Subcontract)',
    'จ่ายค่างวดงานผู้รับเหมาช่วง',
    'ตัดจ่ายเช็คซัพพลายเออร์ค่าวัสดุก่อสร้าง',
    'ขอคืนเงินประกันผลงานสัญญาจ้าง (Retention)',
    'ต่ออายุหนังสือค้ำประกันสัญญา (Bank Guarantee)'
  ];

  const masterData = useMasterData();

  const modalCompanies = useMemo(() => {
    const active = masterData.companies.filter(c => c.isActive !== false);
    if (active.length > 0) {
      return active.map(c => ({ value: c.code, label: `[${c.code}] ${c.name}` }));
    }
    return companiesList.map(c => ({ value: c, label: c }));
  }, [masterData.companies, companiesList]);

  const selectedModalCompanyCode = useMemo(() => {
    if (!company.trim()) return '';
    return findMasterCompany(company).code;
  }, [company]);

  const uniqueProjects = useMemo(() => {
    const fromTasks = tasks.map(t => t.project).filter((p): p is string => Boolean(p));
    return Array.from(new Set([...projectsList, ...fromTasks])).filter(Boolean);
  }, [tasks, projectsList]);

  const scopedModalProjects = useMemo(() => {
    if (!selectedModalCompanyCode) return uniqueProjects;
    const ownMasterProjects = masterData.projects
      .filter(p => p.status === 'active' && p.companyCode.toUpperCase() === selectedModalCompanyCode.toUpperCase())
      .map(p => (p.code ? `${p.name} (${p.code})` : p.name));
    const otherCompanyProjectLabels = new Set(
      masterData.projects
        .filter(p => p.companyCode.toUpperCase() !== selectedModalCompanyCode.toUpperCase())
        .map(p => (p.code ? `${p.name} (${p.code})` : p.name).toLowerCase())
    );
    const fallback = uniqueProjects.filter(p => !otherCompanyProjectLabels.has(p.trim().toLowerCase()));
    return Array.from(new Set([...ownMasterProjects, ...fallback]));
  }, [masterData.projects, selectedModalCompanyCode, uniqueProjects]);

  const handleModalCompanyChange = (nextVal: string) => {
    setCompany(nextVal);
    if (!nextVal.trim()) {
      return;
    }
    const nextCode = findMasterCompany(nextVal).code;
    const curProjMaster = findMasterProject(masterData.projects, project);
    if (curProjMaster && curProjMaster.companyCode.toUpperCase() !== nextCode.toUpperCase()) {
      setProject('');
    }
  };

  const groupCompanies = useMemo(() => {
    const fromTasks = tasks.map(t => t.company).filter((c): c is string => Boolean(c));
    return Array.from(new Set([...companiesList, ...fromTasks])).filter(Boolean);
  }, [tasks, companiesList]);

  const commonAssignees = [
    'ฝ่ายการเงินและบัญชี',
    'ฝ่ายบุคคล (HR)',
    'ฝ่ายจัดซื้อ',
    'วิศวกรภาคสนาม',
    'ผู้จัดการโครงการ',
    'ฝ่ายนิติการ/สัญญา',
    'ผู้บริหาร'
  ];

  // Reschedule Task / DBM Modal State & Busy/Confirm Guards
  const [reschedulingTask, setReschedulingTask] = useState<TodoTask | null>(null);
  const [reschedulingDbm, setReschedulingDbm] = useState<Disbursement | null>(null);
  const [paperApprovingDbm, setPaperApprovingDbm] = useState<Disbursement | null>(null);
  const [newDueDate, setNewDueDate] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [rescheduleTaskError, setRescheduleTaskError] = useState<string | null>(null);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<TodoTask | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  useEffect(() => {
    if (!reschedulingTask && !confirmDeleteTask) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmDeleteTask) {
        if (!busyTaskId) setConfirmDeleteTask(null);
      } else if (reschedulingTask) {
        setReschedulingTask(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reschedulingTask, confirmDeleteTask, busyTaskId]);

  // 1. Submit New Task Form
  const handleSubmitNewTask = (e: FormEvent) => {
    e.preventDefault();
    setPlanFormError(null);
    if (!title.trim()) {
      setPlanFormError('กรุณาระบุชื่องานหรือรายการกำหนดจ่าย');
      return;
    }
    if (!dueDate) {
      setPlanFormError('กรุณาระบุกำหนดวันที่ (Due Date)');
      return;
    }
    if (!priority) {
      setPlanFormError('กรุณาเลือกความเร่งด่วน');
      return;
    }
    if (!category) {
      setPlanFormError('กรุณาเลือกหมวดหมู่งาน');
      return;
    }

    onAddTask({
      title: title.trim(),
      description: description.trim() || undefined,
      dueDate,
      priority,
      category,
      completed: false,
      type: taskType,
      amount: amount ? parseFloat(amount) : undefined,
      project: project.trim() || undefined,
      company: company.trim() || undefined,
      assignedTo: assignedTo.trim() || undefined,
      remindBeforeDays: Math.max(0, Number(remindBeforeDays) || 0)
    });

    // Reset Form
    setTitle('');
    setDescription('');
    setDueDate('');
    setPriority('');
    setCategory('');
    setAmount('');
    setProject('');
    setCompany('');
    setAssignedTo('');
    setRemindBeforeDays('5');
    setPlanFormError(null);
    setIsFormOpen(false);
  };

  // 3. Confirm Reschedule Task
  const handleConfirmReschedule = () => {
    if (!reschedulingTask) return;
    setRescheduleTaskError(null);
    if (!newDueDate) {
      setRescheduleTaskError('กรุณาเลือกกำหนดวันที่ใหม่');
      return;
    }
    const oldDueIso = tryParseToIsoYmd(reschedulingTask.dueDate) || reschedulingTask.dueDate;
    if (oldDueIso && newDueDate === oldDueIso) {
      setRescheduleTaskError('กำหนดวันที่ใหม่ต้องต่างจากกำหนดเดิม');
      return;
    }
    if (!rescheduleReason.trim()) {
      setRescheduleTaskError('กรุณาระบุเหตุผลในการเลื่อนกำหนด');
      return;
    }
    if (!lockedActorName) {
      setRescheduleTaskError('ไม่พบบัญชีผู้ใช้งานที่เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
      return;
    }
    if (onUpdateTask) {
      onUpdateTask({
        ...reschedulingTask,
        dueDate: newDueDate,
        originalDueDate: reschedulingTask.originalDueDate || reschedulingTask.dueDate,
        rescheduleReason: rescheduleReason.trim()
      });
    }
    setReschedulingTask(null);
    setNewDueDate('');
    setRescheduleReason('');
    setRescheduleTaskError(null);
  };

  // Unified Schedule Items (Manual Plans using non-double-counted remaining balance + Active DBM Documents)
  const planSummariesMap = useMemo(
    () => computeAllPlanSummaries(tasks, disbursements, transactions, todayStr),
    [tasks, disbursements, transactions, todayStr]
  );

  const scheduleItems = useMemo<ScheduleItem[]>(() => {
    const taskTitleById = new Map(tasks.map(t => [t.id, t.title]));

    const taskItems: ScheduleItem[] = tasks.map(t => {
      const ps = planSummariesMap.get(t.id);
      const due = ps?.dueIso || tryParseToIsoYmd(t.dueDate) || t.dueDate || todayStr;
      const origDue = t.originalDueDate ? (tryParseToIsoYmd(t.originalDueDate) || t.originalDueDate) : undefined;
      const isCompleted = ps ? ps.isEffectivelyCompleted : t.completed;
      const effectiveAmount = ps
        ? (isCompleted ? ps.originalAmount : ps.remainingAmount)
        : (t.amount || 0);
      return {
        key: `task_${t.id}`,
        kind: 'task',
        txType: t.type === 'income' ? 'income' : 'expense',
        title: t.title,
        description: t.description,
        dueDate: due,
        originalDueDate: origDue,
        rescheduleReason: t.rescheduleReason,
        isPostponed: !isCompleted && (Boolean(origDue && origDue !== due) || Boolean(t.rescheduleReason)),
        priority: t.priority,
        category: t.category,
        completed: isCompleted,
        amount: effectiveAmount,
        project: t.project,
        company: t.company,
        assignedTo: t.assignedTo,
        task: t,
        planSummary: ps
      };
    });

    const dbmItems: ScheduleItem[] = disbursements
      .filter(d => d.status !== 'cancelled' && d.status !== 'rejected')
      .map(d => {
        const effDue = tryParseToIsoYmd(d.dueDate || d.entryDate) || todayStr;
        const origDue = d.originalDueDate ? (tryParseToIsoYmd(d.originalDueDate) || d.originalDueDate) : undefined;
        const isPaid = d.status === 'paid';
        const isOverdue = !isPaid && effDue < todayStr;
        const isPostponed =
          !isPaid &&
          (Boolean(origDue) ||
            Boolean(d.rescheduleReason) ||
            Boolean(d.remarks && (d.remarks.includes('เลื่อน') || d.remarks.includes('รอตรวจรับ'))));
        return {
          key: `dbm_${d.id}`,
          kind: 'dbm',
          txType: 'expense',
          title: `${d.dbmNo} · ${d.payeeName}`,
          description: (() => {
            const itemSummary = formatDisbursementItemsSummary(d, 3);
            const cat = (d.expenseType || '').trim();
            const catPart = cat && cat !== itemSummary ? ` (หมวด: ${cat})` : '';
            const remPart = d.remarks ? ` — ${d.remarks}` : '';
            return `${itemSummary}${catPart}${remPart}`;
          })(),
          dueDate: effDue,
          originalDueDate: origDue,
          rescheduleReason: d.rescheduleReason,
          isPostponed,
          dbmStatus: d.status,
          priority: isOverdue || d.status === 'approved' ? 'urgent' : 'high',
          category: 'contractor',
          completed: isPaid,
          amount: d.totalAmount || 0,
          project: d.project,
          company: d.company,
          assignedTo: d.recordedBy,
          dbm: d,
          linkedPlanTitle: d.plannedTaskId ? taskTitleById.get(d.plannedTaskId) : undefined
        };
      });

    return [...dbmItems, ...taskItems];
  }, [tasks, disbursements, planSummariesMap, todayStr]);

  const isScheduleItemInTodayQueue = (item: ScheduleItem): boolean => {
    if (item.completed) return false;
    if (item.kind === 'dbm') {
      return item.dbmStatus === 'pending_review' || item.dueDate <= todayStr;
    }
    if (item.planSummary) {
      return item.planSummary.isTodayQueue || item.planSummary.isOverdue;
    }
    return item.dueDate <= todayStr;
  };

  // 4. Statistics & Month-by-Month Expense Breakdown
  const stats = useMemo(() => {
    const scopedItems = scheduleItems.filter(item => {
      if (companyFilter !== 'all' && !matchesCompanyFilter(item.company || '', companyFilter)) return false;
      if (projectFilter !== 'all' && (item.project || '') !== projectFilter) return false;
      return true;
    });
    const baseItems = scopedItems;

    const total = baseItems.length;
    const pending = baseItems.filter(t => !t.completed);
    const completed = baseItems.filter(t => t.completed);
    const urgent = pending.filter(t => t.priority === 'urgent');
    const overdue = pending.filter(t => t.dueDate < todayStr);
    const thisMonth = pending.filter(t => t.dueDate.startsWith(selectedMonth));

    const pendingReviewItems = pending.filter(i => i.kind === 'dbm' && i.dbmStatus === 'pending_review');
    const approvedToPayItems = pending.filter(
      i => i.kind === 'dbm' && (i.dbmStatus === 'approved' || i.dbmStatus === 'pending')
    );
    const postponedItems = pending.filter(i => i.isPostponed);

    const pendingReviewAmount = pendingReviewItems.reduce((sum, i) => sum + (i.amount || 0), 0);
    const approvedToPayAmount = approvedToPayItems.reduce((sum, i) => sum + (i.amount || 0), 0);
    const postponedAmount = postponedItems.reduce((sum, i) => sum + (i.amount || 0), 0);
    const totalRetentionAmount = disbursements
      .filter(d => d.status !== 'cancelled' && d.status !== 'rejected')
      .reduce((sum, d) => sum + (d.retentionTotalAmount || 0), 0);

    const thisMonthExpenseAmount = thisMonth
      .filter(t => t.txType === 'expense')
      .reduce((sum, t) => sum + (t.amount || 0), 0);
    const thisMonthIncomeAmount = thisMonth
      .filter(t => t.txType === 'income')
      .reduce((sum, t) => sum + (t.amount || 0), 0);
    const allPendingExpenseAmount = pending
      .filter(t => t.txType === 'expense')
      .reduce((sum, t) => sum + (t.amount || 0), 0);
    const allPendingIncomeAmount = pending
      .filter(t => t.txType === 'income')
      .reduce((sum, t) => sum + (t.amount || 0), 0);

    const monthMap = new Map<string, { ym: string; count: number; expenseAmount: number; incomeAmount: number }>();
    pending.forEach(item => {
      if (!item.dueDate || item.dueDate.length < 7) return;
      const ym = item.dueDate.slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym)) return;
      const cur = monthMap.get(ym) || { ym, count: 0, expenseAmount: 0, incomeAmount: 0 };
      cur.count += 1;
      if (item.txType === 'income') {
        cur.incomeAmount += item.amount || 0;
      } else {
        cur.expenseAmount += item.amount || 0;
      }
      monthMap.set(ym, cur);
    });

    // Build 12-month horizontal forecast table (selected calendar year Jan-Dec, or rolling 12 months)
    const nowRef = new Date();
    const currentYm = `${nowRef.getFullYear()}-${String(nowRef.getMonth() + 1).padStart(2, '0')}`;
    const targetYearNum = /^\d{4}$/.test(forecastYear) ? Number(forecastYear) : nowRef.getFullYear();
    const forecast12Months = Array.from({ length: 12 }, (_, idx) => {
      const d =
        forecastYear === 'rolling'
          ? new Date(nowRef.getFullYear(), nowRef.getMonth() + idx, 1)
          : new Date(targetYearNum, idx, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const bucket = monthMap.get(ym) || { ym, count: 0, expenseAmount: 0, incomeAmount: 0 };
      const shortMonth = new Intl.DateTimeFormat('th-TH', { month: 'short' }).format(d);
      const shortYear = String(d.getFullYear() + 543).slice(-2);
      return {
        ...bucket,
        label: `${shortMonth} ${shortYear}`,
        isCurrentMonth: ym === currentYm,
        isPastMonth: ym < currentYm
      };
    });

    const forecast12TotalExpense = forecast12Months.reduce((sum, m) => sum + m.expenseAmount, 0);
    const forecast12TotalCount = forecast12Months.reduce((sum, m) => sum + m.count, 0);
    const windowStartYm = forecast12Months[0]?.ym || currentYm;
    const priorWindowItems = pending.filter(
      item => item.dueDate && /^\d{4}-\d{2}/.test(item.dueDate) && item.dueDate.slice(0, 7) < windowStartYm
    );
    const priorWindowCount = priorWindowItems.length;
    const priorWindowExpenseAmount = priorWindowItems
      .filter(i => i.txType === 'expense')
      .reduce((sum, i) => sum + (i.amount || 0), 0);

    if (selectedMonth && !monthMap.has(selectedMonth)) {
      monthMap.set(selectedMonth, { ym: selectedMonth, count: 0, expenseAmount: 0, incomeAmount: 0 });
    }

    const monthlyBreakdown = Array.from(monthMap.values())
      .sort((a, b) => a.ym.localeCompare(b.ym))
      .map(entry => {
        const [yStr, mStr] = entry.ym.split('-');
        const label = new Intl.DateTimeFormat('th-TH', { month: 'short', year: 'numeric' }).format(
          new Date(Number(yStr), Number(mStr) - 1, 1)
        );
        return { ...entry, label };
      });

    return {
      total,
      pendingCount: pending.length,
      completedCount: completed.length,
      urgentCount: urgent.length,
      overdueCount: overdue.length,
      thisMonthCount: thisMonth.length,
      thisMonthAmount: thisMonthExpenseAmount,
      thisMonthIncomeAmount,
      totalAmount: allPendingExpenseAmount,
      allPendingIncomeAmount,
      monthlyBreakdown,
      forecast12Months,
      forecast12TotalExpense,
      forecast12TotalCount,
      priorWindowCount,
      priorWindowExpenseAmount,
      dbmPendingCount: scopedItems.filter(i => i.kind === 'dbm' && !i.completed).length,
      pendingReviewCount: pendingReviewItems.length,
      pendingReviewAmount,
      approvedToPayCount: approvedToPayItems.length,
      approvedToPayAmount,
      postponedCount: postponedItems.length,
      postponedAmount,
      totalRetentionAmount,
      todayQueueCount: scopedItems.filter(isScheduleItemInTodayQueue).length,
      dbmTodayQueueCount: scopedItems.filter(i => i.kind === 'dbm' && isScheduleItemInTodayQueue(i)).length,
      dbmOverdueCount: pending.filter(i => i.kind === 'dbm' && i.dueDate < todayStr).length,
      planTodayQueueCount: scopedItems.filter(i => i.kind === 'task' && isScheduleItemInTodayQueue(i)).length,
      planOverdueCount: pending.filter(i => i.kind === 'task' && i.dueDate < todayStr).length,
      expensePlanCount: scopedItems.filter(i => i.kind === 'task' && i.txType === 'expense' && !i.completed).length,
      incomePlanCount: scopedItems.filter(i => i.kind === 'task' && i.txType === 'income' && !i.completed).length
    };
  }, [scheduleItems, disbursements, companyFilter, projectFilter, todayStr, selectedMonth, forecastYear]);

  // 5. Filtered Items (Shared Horizon/Entity/Search -> 3 Independent Zones)
  const horizonMatchedItems = useMemo(() => {
    return scheduleItems.filter(item => {
      if (companyFilter !== 'all' && !matchesCompanyFilter(item.company || '', companyFilter)) return false;
      if (projectFilter !== 'all' && (item.project || '') !== projectFilter) return false;

      if (timeHorizon === 'active') {
        if (item.completed) return false;
      } else if (timeHorizon === 'today') {
        if (!isScheduleItemInTodayQueue(item)) return false;
      } else if (timeHorizon === 'this_month') {
        if (item.completed || !item.dueDate.startsWith(selectedMonth)) return false;
      } else if (timeHorizon === 'overdue') {
        if (item.completed || item.dueDate >= todayStr) return false;
      } else if (timeHorizon === 'completed') {
        if (!item.completed) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const itemsText = item.dbm?.items?.map(it => it.description || '').join(' ') || '';
        const fullText = `${item.title} ${item.description || ''} ${itemsText} ${item.project || ''} ${item.company || ''} ${item.assignedTo || ''} ${item.dbm?.refDocNo || ''}`.toLowerCase();
        if (!fullText.includes(q)) return false;
      }

      return true;
    }).sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return a.dueDate.localeCompare(b.dueDate);
    });
  }, [scheduleItems, companyFilter, projectFilter, timeHorizon, searchQuery, todayStr, selectedMonth]);

  const dbmZoneBaseItems = useMemo(
    () => horizonMatchedItems.filter(i => i.kind === 'dbm'),
    [horizonMatchedItems]
  );

  const dbmWorkflowCounts = useMemo(() => {
    return {
      all: dbmZoneBaseItems.length,
      pendingReview: dbmZoneBaseItems.filter(i => i.dbmStatus === 'pending_review').length,
      approved: dbmZoneBaseItems.filter(i => i.dbmStatus === 'approved' || i.dbmStatus === 'pending').length,
      postponed: dbmZoneBaseItems.filter(i => i.isPostponed).length
    };
  }, [dbmZoneBaseItems]);

  const filteredDbmItems = useMemo(() => {
    return dbmZoneBaseItems.filter(item => {
      if (workflowFilter === 'pending_review') return item.dbmStatus === 'pending_review';
      if (workflowFilter === 'approved') return item.dbmStatus === 'approved' || item.dbmStatus === 'pending';
      if (workflowFilter === 'postponed') return item.isPostponed;
      return true;
    });
  }, [dbmZoneBaseItems, workflowFilter]);

  const filteredExpensePlanItems = useMemo(() => {
    return horizonMatchedItems.filter(item => {
      if (item.kind !== 'task' || item.txType !== 'expense') return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      return true;
    });
  }, [horizonMatchedItems, categoryFilter]);

  const filteredIncomePlanItems = useMemo(() => {
    return horizonMatchedItems.filter(item => {
      if (item.kind !== 'task' || item.txType !== 'income') return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      return true;
    });
  }, [horizonMatchedItems, categoryFilter]);

  const dbmZoneAmount = useMemo(
    () => filteredDbmItems.reduce((sum, item) => sum + (item.amount || 0), 0),
    [filteredDbmItems]
  );
  const expensePlanZoneAmount = useMemo(
    () => filteredExpensePlanItems.reduce((sum, item) => sum + (item.amount || 0), 0),
    [filteredExpensePlanItems]
  );
  const incomePlanZoneAmount = useMemo(
    () => filteredIncomePlanItems.reduce((sum, item) => sum + (item.amount || 0), 0),
    [filteredIncomePlanItems]
  );

  const visibleDbmItems = useMemo(
    () => filteredDbmItems.slice(0, dbmRenderLimit),
    [filteredDbmItems, dbmRenderLimit]
  );
  const visibleExpensePlanItems = useMemo(
    () => filteredExpensePlanItems.slice(0, expensePlanRenderLimit),
    [filteredExpensePlanItems, expensePlanRenderLimit]
  );
  const visibleIncomePlanItems = useMemo(
    () => filteredIncomePlanItems.slice(0, incomePlanRenderLimit),
    [filteredIncomePlanItems, incomePlanRenderLimit]
  );

  const totalFilteredCount = isPlansMode
    ? filteredExpensePlanItems.length + filteredIncomePlanItems.length
    : filteredDbmItems.length;
  const filteredExpenseAmount = isPlansMode ? expensePlanZoneAmount : dbmZoneAmount;
  const filteredIncomeAmount = isPlansMode ? incomePlanZoneAmount : 0;
  const modeTodayQueueCount = isPlansMode ? stats.planTodayQueueCount : stats.dbmTodayQueueCount;
  const modeOverdueCount = isPlansMode ? stats.planOverdueCount : stats.dbmOverdueCount;

  const renderPlanZoneRow = (item: ScheduleItem) => {
    const task = item.task!;
    const ps = item.planSummary;
    const isToday = !item.completed && item.dueDate === todayStr;
    const isOverdue = !item.completed && item.dueDate < todayStr;
    const isIncome = task.type === 'income';
    const catLabel =
      task.category === 'tax' ? 'ภาษี' :
      task.category === 'payroll' ? 'เงินเดือน/สปส.' :
      task.category === 'contractor' ? 'ผู้รับเหมา' :
      task.category === 'banking' ? 'ธนาคาร' :
      task.category === 'billing' ? 'ค่างวด' :
      task.category === 'retention' ? 'เงินประกัน' : 'ทั่วไป';
    const leadLabel =
      isIncome
        ? `เตรียมวางบิล · อีก ${ps?.daysUntilDue ?? 0} วัน`
        : task.category === 'contractor' || task.category === 'retention'
          ? `เตรียมเปิด DBM · อีก ${ps?.daysUntilDue ?? 0} วัน`
          : `เตรียมดำเนินการ · อีก ${ps?.daysUntilDue ?? 0} วัน`;
    const linkedDocsList = [
      ...(ps?.linkedDbms.map(d => d.dbmNo) || []),
      ...(ps?.linkedTransactions.map(t => (t.docNo && t.docNo !== '-' ? t.docNo : 'GL')) || [])
    ].filter(Boolean);

    return (
      <div
        key={item.key}
        className={`px-3.5 py-3 hover:bg-slate-50/80 transition-colors ${item.completed ? 'opacity-65 bg-slate-50/40' : ''}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              disabled={busyTaskId === task.id || Boolean(ps?.hasClosePlanLink)}
              onClick={async () => {
                if (busyTaskId === task.id || ps?.hasClosePlanLink) return;
                setBusyTaskId(task.id);
                try {
                  await onToggleTask(task.id);
                } finally {
                  setBusyTaskId(null);
                }
              }}
              aria-label={item.completed ? `ทำเครื่องหมาย ${task.title} ว่ายังไม่เสร็จ` : `ทำเครื่องหมาย ${task.title} ว่าเสร็จแล้ว`}
              className="mt-0.5 text-slate-500 hover:text-[#009540] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
              title={
                ps?.hasClosePlanLink
                  ? 'ปิดแผนโดยเอกสาร DBM/GL ที่ผูกอยู่ (หากต้องการเปิดแผนใหม่ ให้แก้ไขหรือยกเลิกการผูกที่เอกสารต้นทาง)'
                  : item.completed
                    ? 'ทำเครื่องหมายว่ายังไม่เสร็จ'
                    : 'ทำเครื่องหมายว่าเสร็จแล้ว'
              }
            >
              {busyTaskId === task.id ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#005aa9]" />
              ) : item.completed ? (
                <CheckSquare className="w-4 h-4 text-[#009540]" />
              ) : (
                <Square className="w-4 h-4 text-slate-500 hover:text-slate-700" />
              )}
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                <span className={`font-mono font-bold tabular-nums ${
                  isOverdue ? 'text-rose-700' : isToday ? 'text-amber-700' : 'text-slate-800'
                }`}>
                  {formatThaiDateDisplay(item.dueDate, item.dueDate)}
                </span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="font-semibold text-slate-600">{catLabel}</span>
                {isToday && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-600 text-white font-bold whitespace-nowrap">
                    ครบกำหนดวันนี้
                  </span>
                )}
                {isOverdue && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-bold whitespace-nowrap">
                    เกินกำหนด
                  </span>
                )}
                {!isToday && !isOverdue && ps?.isInLeadWindow && (
                  <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#005aa9] border border-blue-200 font-semibold whitespace-nowrap">
                    {leadLabel}
                  </span>
                )}
                {task.priority === 'urgent' && !item.completed && (
                  <span className="font-bold text-rose-700">· ด่วนที่สุด</span>
                )}
                {item.completed && (
                  <span className="font-semibold text-emerald-700">
                    · {ps?.hasClosePlanLink ? 'ปิดแผน (อ้างอิงเอกสาร)' : ps && ps.originalAmount > 0 && ps.remainingAmount === 0 ? 'ครบยอดแล้ว' : 'เสร็จแล้ว'}
                  </span>
                )}
                {!item.completed && ps && ps.allocatedAmount > 0 && (
                  <span className="font-semibold text-[#005aa9]">
                    · {isIncome ? 'รับบางส่วนแล้ว' : 'ทยอยเปิด DBM'}
                  </span>
                )}
              </div>

              <div className={`text-xs font-semibold leading-snug mt-1 ${item.completed ? 'line-through text-slate-500' : 'text-slate-900'}`}>
                {task.title}
              </div>

              {task.description && (
                <div className="text-[11px] text-slate-500 line-clamp-1 mt-0.5" title={task.description}>
                  {task.description}
                </div>
              )}
            </div>
          </div>

          <div className="text-right shrink-0 font-mono tabular-nums">
            {ps && ps.originalAmount > 0 ? (
              <div>
                <div className={`text-xs sm:text-sm font-bold ${isIncome ? 'text-emerald-700' : 'text-slate-900'}`}>
                  {isPrivileged
                    ? `${isIncome ? '+' : ''}${formatCurrency(item.amount)}`
                    : '฿ ••••••'}
                </div>
                {isPrivileged && !item.completed && ps.allocatedAmount > 0 && ps.originalAmount > ps.remainingAmount && (
                  <div className="text-[11px] text-slate-500 font-sans">
                    คงเหลือจากแผน {formatCurrency(ps.originalAmount)}
                  </div>
                )}
              </div>
            ) : task.amount !== undefined && task.amount > 0 ? (
              <div className={`text-xs sm:text-sm font-bold ${isIncome ? 'text-emerald-700' : 'text-slate-900'}`}>
                {isPrivileged
                  ? `${isIncome ? '+' : ''}${formatCurrency(task.amount)}`
                  : '฿ ••••••'}
              </div>
            ) : (
              <span className="text-xs text-slate-400">-</span>
            )}
          </div>
        </div>

        <div className="mt-2 pl-6.5 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1 text-[11px] text-slate-500 space-y-0.5">
            <div className="truncate" title={[task.company, task.project, task.assignedTo].filter(Boolean).join(' · ')}>
              {[task.company, task.project, task.assignedTo ? `ผู้รับผิดชอบ: ${task.assignedTo}` : ''].filter(Boolean).join(' · ') || '-'}
            </div>
            {(linkedDocsList.length > 0 || (task.originalDueDate && task.originalDueDate !== task.dueDate) || (!item.completed && ps && ps.remindBeforeDays > 0)) && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {linkedDocsList.length > 0 && (
                  <span className="text-[#005aa9] font-medium">
                    เชื่อมโยง: {linkedDocsList.join(', ')}
                    {isPrivileged && ps && ps.allocatedAmount > 0 ? ` · ใช้ไป ${formatCurrency(ps.allocatedAmount)}` : ''}
                  </span>
                )}
                {task.originalDueDate && task.originalDueDate !== task.dueDate && (
                  <span className="text-amber-700 inline-flex items-center gap-0.5" title={task.rescheduleReason || 'เลื่อนกำหนด'}>
                    <RotateCcw className="w-2.5 h-2.5 shrink-0" />
                    <span>เดิม {formatThaiDateDisplay(task.originalDueDate)}</span>
                  </span>
                )}
                {!item.completed && ps && ps.remindBeforeDays > 0 && (
                  <span>เตือนล่วงหน้า {ps.remindBeforeDays} วัน</span>
                )}
              </div>
            )}
          </div>

          {isPrivileged && (
            <div className="flex items-center gap-1 shrink-0">
              {!item.completed && !isIncome && onOpenNewDbmFromPlan && (
                <button
                  type="button"
                  onClick={() => onOpenNewDbmFromPlan(task)}
                  className="px-2 py-1 bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="สร้างใบขอตั้งเบิกค่าใช้จ่าย (DBM) จากแผนรายจ่ายนี้"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>เปิด DBM</span>
                </button>
              )}
              {onOpenNewTx && !item.completed && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenNewTx(
                      isIncome ? 'income' : 'expense',
                      task.company,
                      undefined,
                      task.title,
                      ps ? ps.remainingAmount : task.amount,
                      isIncome ? undefined : (tryParseToIsoYmd(task.dueDate) || undefined),
                      task.id
                    )
                  }
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isIncome
                      ? 'bg-[#009540] hover:bg-[#007e36] text-white'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                  }`}
                  title={
                    isIncome
                      ? 'บันทึกรับเงินตามแผนนี้เข้าสมุดบัญชี GL'
                      : 'บันทึกรายจ่ายตรงเข้าสมุดบัญชี GL (กรณีไม่ผ่าน DBM เช่น ภาษี/เงินเดือน/ธนาคาร)'
                  }
                >
                  <ReceiptText className="w-3.5 h-3.5" />
                  <span>{isIncome ? 'บันทึกรับเงิน' : 'ลง GL'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setReschedulingTask(task);
                  setNewDueDate('');
                  setRescheduleReason('');
                  setRescheduleTaskError(null);
                }}
                aria-label={`เลื่อนกำหนด ${task.title}`}
                className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer shrink-0"
                title="เลื่อนกำหนดการ"
              >
                <Calendar className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={busyTaskId === task.id}
                onClick={() => setConfirmDeleteTask(task)}
                aria-label={`ลบ ${task.title}`}
                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer disabled:opacity-40 shrink-0"
                title="ลบแผนงานนี้"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3.5 pb-8">
      {/* Unified Single Control Card (Shared Horizon + 12-Month Forward Table + Filters + Actions) */}
      <div className="bg-white rounded-xl border border-slate-200/90 divide-y divide-slate-100">
        {/* Row 1: Shared Time Horizon & Mode-Specific Actions */}
        <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setTimeHorizon(prev => (prev === 'today' ? 'active' : 'today'));
              }}
              title={
                isPlansMode
                  ? 'รวมแผนที่ครบกำหนดวันนี้ แผนเกินกำหนด และแผนที่ถึงรอบเตรียมเปิด DBM หรือวางบิลล่วงหน้า'
                  : 'รวมเอกสาร DBM รออนุมัติและเอกสารถึงกำหนดจ่าย/เกินกำหนดวันนี้'
              }
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                timeHorizon === 'today'
                  ? 'bg-amber-600 text-white'
                  : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              <span>{isPlansMode ? 'คิวแผนวันนี้' : 'คิวงานวันนี้'}</span>
              {modeTodayQueueCount > 0 && (
                <span className={`font-mono tabular-nums text-[11px] font-bold ${
                  timeHorizon === 'today' ? 'text-amber-100' : 'text-amber-700'
                }`}>
                  ({modeTodayQueueCount})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTimeHorizon('active')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                timeHorizon === 'active'
                  ? 'bg-[#005aa9] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
              }`}
            >
              {isPlansMode ? 'แผนค้างดำเนินการ' : 'ค้างดำเนินการทั้งหมด'}
            </button>

            <button
              type="button"
              onClick={() => setTimeHorizon(prev => (prev === 'overdue' ? 'active' : 'overdue'))}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                timeHorizon === 'overdue'
                  ? 'bg-rose-600 text-white'
                  : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
              }`}
            >
              เกินกำหนด{modeOverdueCount > 0 ? ` (${modeOverdueCount})` : ''}
            </button>

            <button
              type="button"
              onClick={() => setTimeHorizon(prev => (prev === 'completed' ? 'active' : 'completed'))}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                timeHorizon === 'completed'
                  ? 'bg-slate-800 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
              }`}
            >
              {isPlansMode ? 'ปิดแผนแล้ว' : 'จ่ายแล้ว (PV)'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {!isPrivileged && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 text-slate-600 text-[11px] font-medium border border-slate-200">
                <Lock className="w-3 h-3 text-slate-500" />
                <span>ซ่อนยอดเงิน</span>
              </span>
            )}
            {!isPlansMode && onOpenNewTx && isPrivileged && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenNewTx('expense', companyFilter !== 'all' ? companyFilter : undefined)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="บันทึกรายจ่ายนอกเหนือจากใบขอตั้งเบิกเข้าสมุดรายรับ-รายจ่าย (GL) ทันที"
                >
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                  <span>รายจ่ายนอก DBM</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenNewTx('income', companyFilter !== 'all' ? companyFilter : undefined)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#009540] hover:bg-emerald-700 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="บันทึกรายรับเข้าสมุดรายรับ-รายจ่าย (GL) ทันที"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>บันทึกรายรับ</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenNewTx('transfer', companyFilter !== 'all' ? companyFilter : undefined)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#005aa9] hover:bg-[#004887] text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="โอนเงินระหว่างบัญชีภายในบริษัท (TR)"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>โอนระหว่างบัญชี</span>
                </button>
              </>
            )}
            {isPlansMode && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setTaskType('expense');
                    setIsFormOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="วางแผนรายการจ่ายเงินล่วงหน้า"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>วางแผนรายจ่าย</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTaskType('income');
                    setIsFormOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#009540] hover:bg-emerald-700 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="วางแผนรายการรับเงินล่วงหน้า"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>วางแผนรายรับ</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Row 2: 12-Month Horizontal Forward Expense Forecast Table */}
        <div className="px-3.5 py-2 bg-slate-50/50 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-slate-700">ตารางยอดค่าใช้จ่ายล่วงหน้า 12 เดือน</span>
              <div className="relative">
                <select
                  value={forecastYear}
                  onChange={(e) => {
                    const nextY = e.target.value;
                    setForecastYear(nextY);
                    if (timeHorizon === 'this_month' && /^\d{4}$/.test(nextY)) {
                      setSelectedMonth(`${nextY}-${selectedMonth.slice(5, 7)}`);
                    }
                  }}
                  aria-label="เลือกปีสำหรับตาราง 12 เดือน"
                  className="appearance-none bg-white border border-slate-200 rounded-md pl-2 pr-6 py-0.5 text-[11px] font-semibold text-[#005aa9] cursor-pointer"
                >
                  <option value="rolling">12 เดือนข้างหน้า (ต่อเนื่อง)</option>
                  {forecastYearOptions.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                <ChevronDown className="w-3 h-3 text-[#005aa9] pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2" />
              </div>
              <span className="text-slate-500">(คลิกช่องเดือนเพื่อกรองรายการ)</span>
              {timeHorizon === 'this_month' && (
                <button
                  type="button"
                  onClick={() => setTimeHorizon('active')}
                  className="text-[#005aa9] hover:underline font-semibold cursor-pointer"
                >
                  ดูรวมทุกเดือน
                </button>
              )}
              {stats.priorWindowCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTimeHorizon(prev => (prev === 'overdue' ? 'active' : 'overdue'));
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer transition-colors ${
                    timeHorizon === 'overdue'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                  }`}
                  title={
                    isPrivileged && stats.priorWindowExpenseAmount > 0
                      ? `มีรายการค้างชำระจากเดือนก่อนหน้าตาราง 12 เดือน (${formatCurrency(stats.priorWindowExpenseAmount)} บ.) — คลิกเพื่อกรอง`
                      : 'มีรายการค้างชำระจากเดือนก่อนหน้าตาราง 12 เดือน (คลิกเพื่อกรองดูรายการเกินกำหนด)'
                  }
                >
                  <span>ค้างก่อนหน้า</span>
                </button>
              )}
            </div>
            {isPrivileged && (
              <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-slate-600">
                <span>
                  {forecastYear === 'rolling'
                    ? 'รวม 12 เดือนข้างหน้า'
                    : `รวมค้างจ่ายปี ${Number(forecastYear) + 543}`}{' '}
                  ({stats.forecast12TotalCount} รายการ):{' '}
                  <strong className="text-slate-900">{formatCurrency(stats.forecast12TotalExpense)}</strong>
                </span>
                {stats.allPendingIncomeAmount > 0 && (
                  <span>
                    รายรับคาดการณ์: <strong className="text-emerald-700">+{formatCurrency(stats.allPendingIncomeAmount)}</strong>
                  </span>
                )}
                {stats.totalRetentionAmount > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#005aa9]" />
                    ประกันผลงาน: <strong className="text-[#005aa9]">{formatCurrency(stats.totalRetentionAmount)}</strong>
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
            <table className="w-full table-fixed min-w-[1140px] text-center border-collapse">
              <thead>
                <tr className="bg-slate-100/80 border-b border-slate-200">
                  {stats.forecast12Months.map(m => {
                    const isActive = timeHorizon === 'this_month' && selectedMonth === m.ym;
                    return (
                      <th
                        key={`h_${m.ym}`}
                        onClick={() => {
                          if (isActive) {
                            setTimeHorizon('active');
                          } else {
                            setSelectedMonth(m.ym);
                            setTimeHorizon('this_month');
                          }
                        }}
                        className={`py-1.5 px-1.5 text-[11px] font-bold border-r last:border-r-0 border-slate-200 cursor-pointer select-none transition-colors overflow-hidden truncate ${
                          isActive
                            ? 'bg-[#005aa9] text-white'
                            : m.isCurrentMonth
                            ? 'bg-blue-50 text-[#005aa9] hover:bg-blue-100/70'
                            : 'text-slate-600 hover:bg-slate-200/60'
                        }`}
                        title={`คลิกเพื่อกรองรายการเดือน ${m.label}`}
                      >
                        {m.label}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                <tr>
                  {stats.forecast12Months.map(m => {
                    const isActive = timeHorizon === 'this_month' && selectedMonth === m.ym;
                    const hasItems = m.count > 0;
                    const isUnpaidPast = m.isPastMonth && hasItems;
                    return (
                      <td
                        key={`d_${m.ym}`}
                        onClick={() => {
                          if (isActive) {
                            setTimeHorizon('active');
                          } else {
                            setSelectedMonth(m.ym);
                            setTimeHorizon('this_month');
                          }
                        }}
                        className={`py-1.5 px-1.5 border-r last:border-r-0 border-slate-200 cursor-pointer transition-colors align-middle overflow-hidden ${
                          isActive
                            ? 'bg-blue-50/90 ring-1 ring-inset ring-[#005aa9]'
                            : isUnpaidPast
                            ? 'bg-rose-50/50 hover:bg-rose-50'
                            : hasItems
                            ? 'bg-white hover:bg-blue-50/40'
                            : 'bg-slate-50/30 hover:bg-slate-100/60'
                        }`}
                        title={
                          hasItems
                            ? `${m.label}: ${m.count} รายการ${
                                isPrivileged
                                  ? ` · จ่าย ${formatCurrency(m.expenseAmount)} บ.${
                                      m.incomeAmount > 0 ? ` · รับ +${formatCurrency(m.incomeAmount)} บ.` : ''
                                    }`
                                  : ''
                              }`
                            : `${m.label}: ไม่มีรายการ`
                        }
                      >
                        <div className={`block truncate font-mono tabular-nums text-[11px] font-bold leading-tight ${
                          hasItems
                            ? isActive
                              ? 'text-[#005aa9]'
                              : isUnpaidPast
                              ? 'text-rose-700'
                              : 'text-slate-900'
                            : 'text-slate-400 font-normal'
                        }`}>
                          {isPrivileged
                            ? (m.expenseAmount > 0 ? formatCurrency(m.expenseAmount) : hasItems ? '0.00' : '-')
                            : (hasItems ? '••••' : '-')}
                        </div>
                        {isPrivileged && m.incomeAmount > 0 && (
                          <div className="block truncate font-mono tabular-nums text-[11px] font-semibold leading-tight mt-0.5 text-emerald-700">
                            +{formatCurrency(m.incomeAmount)}
                          </div>
                        )}
                        <div className={`block truncate text-[11px] leading-tight mt-0.5 tabular-nums ${
                          hasItems ? (isUnpaidPast ? 'text-rose-600 font-medium' : 'text-slate-500 font-medium') : 'text-slate-400'
                        }`}>
                          {hasItems ? `${m.count} รายการ` : '0'}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Row 3: Shared Entity, Month, Plan Category & Search Filters */}
        <div className="px-3.5 py-2 flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <select
                value={selectedMonth}
                onChange={(e) => {
                  const ym = e.target.value;
                  setSelectedMonth(ym);
                  setTimeHorizon('this_month');
                  const inRollingWindow = stats.forecast12Months.some(m => m.ym === ym);
                  if (ym.length >= 4 && (forecastYear !== 'rolling' || !inRollingWindow)) {
                    setForecastYear(ym.slice(0, 4));
                  }
                }}
                aria-label="เลือกรอบเดือน"
                title="เลือกรอบเดือนสำหรับกรองรายการ"
                className="appearance-none bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-7 py-1 text-slate-700 font-medium cursor-pointer"
              >
                {monthOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>

            {groupCompanies.length > 0 && (
              <div className="relative">
                <select
                  value={companyFilter}
                  onChange={(e) => setCompanyFilter(e.target.value)}
                  aria-label="กรองตามบริษัท"
                  className="appearance-none bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-7 py-1 text-slate-700 font-medium max-w-[170px] truncate cursor-pointer"
                >
                  <option value="all">ทุกบริษัท</option>
                  {groupCompanies.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
              </div>
            )}

            {uniqueProjects.length > 0 && (
              <div className="relative">
                <select
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  aria-label="กรองตามโครงการ"
                  className="appearance-none bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-7 py-1 text-slate-700 font-medium max-w-[190px] truncate cursor-pointer"
                >
                  <option value="all">ทุกโครงการ</option>
                  {uniqueProjects.map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
              </div>
            )}

            {isPlansMode && (
              <div className="relative">
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as any)}
                  aria-label="กรองตามหมวดหมู่งานแผน"
                  title="กรองหมวดหมู่แผนรายจ่าย/รายรับ"
                  className="appearance-none bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-7 py-1 text-slate-700 font-medium cursor-pointer"
                >
                  <option value="all">ทุกหมวดแผนงาน</option>
                  <option value="tax">ภาษี &amp; สรรพากร</option>
                  <option value="payroll">เงินเดือน &amp; สปส.</option>
                  <option value="contractor">ผู้รับเหมา &amp; ซัพพลายเออร์</option>
                  <option value="banking">ธนาคาร &amp; สินเชื่อ</option>
                  <option value="billing">ค่างวดงาน &amp; เรียกเก็บ</option>
                  <option value="retention">เงินประกันผลงาน</option>
                  <option value="general">งานทั่วไป / นิติการ</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
              </div>
            )}

            {isPrivileged && totalFilteredCount > 0 && (filteredExpenseAmount > 0 || filteredIncomeAmount > 0) && (
              <span className="text-xs font-mono tabular-nums text-[#005aa9] font-semibold">
                {isPlansMode ? 'แผนจ่าย' : 'รวม DBM'} {formatCurrency(filteredExpenseAmount)}
                {filteredIncomeAmount > 0 ? ` · แผนรับ +${formatCurrency(filteredIncomeAmount)}` : ''}
              </span>
            )}
          </div>

          <div className="relative w-full lg:w-64 shrink-0">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder={isPlansMode ? 'ค้นหาชื่อแผน, โครงการ, ผู้รับผิดชอบ...' : 'ค้นหาเลขใบขอตั้งเบิก (DBM), คู่ค้า หรือรายการ...'}
              aria-label="ค้นหารายการกำหนดจ่าย"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-7 py-1 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-[#005aa9]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="ล้างคำค้นหา"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* APPROVALS MODE: คิวอนุมัติ & รอจ่าย (เอกสาร DBM จริง) */}
      {!isPlansMode && (
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-[#005aa9] shrink-0" />
              <h2 className="text-xs sm:text-sm font-bold text-slate-900">
                คิวอนุมัติ &amp; รอจ่าย (ใบขอตั้งเบิก DBM)
              </h2>
            </div>

            <div className="inline-flex items-center gap-1 flex-wrap">
              <button
                type="button"
                onClick={() => setWorkflowFilter('all')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  workflowFilter === 'all'
                    ? 'bg-[#005aa9] text-white'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                ทั้งหมด ({dbmWorkflowCounts.all})
              </button>
              <button
                type="button"
                onClick={() => setWorkflowFilter(prev => (prev === 'pending_review' ? 'all' : 'pending_review'))}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  workflowFilter === 'pending_review'
                    ? 'bg-purple-700 text-white'
                    : 'bg-purple-50 text-purple-800 hover:bg-purple-100'
                }`}
              >
                รออนุมัติ ({dbmWorkflowCounts.pendingReview})
              </button>
              <button
                type="button"
                onClick={() => setWorkflowFilter(prev => (prev === 'approved' ? 'all' : 'approved'))}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  workflowFilter === 'approved'
                    ? 'bg-[#009540] text-white'
                    : 'bg-emerald-50 text-[#009540] hover:bg-emerald-100'
                }`}
              >
                อนุมัติรอจ่าย ({dbmWorkflowCounts.approved})
              </button>
              <button
                type="button"
                onClick={() => setWorkflowFilter(prev => (prev === 'postponed' ? 'all' : 'postponed'))}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  workflowFilter === 'postponed'
                    ? 'bg-amber-600 text-white'
                    : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                }`}
              >
                ขอเลื่อน ({dbmWorkflowCounts.postponed})
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isPrivileged && (
              <div className="text-xs font-mono tabular-nums text-slate-700">
                รวมโซน DBM ({filteredDbmItems.length} ใบ):{' '}
                <strong className="text-slate-900">{formatCurrency(dbmZoneAmount)}</strong>
              </div>
            )}
            <button
              type="button"
              onClick={() => setIsDbmZoneCollapsed(prev => !prev)}
              className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 rounded-md transition-colors cursor-pointer"
              title={isDbmZoneCollapsed ? 'กางตารางใบขอตั้งเบิก (DBM)' : 'ย่อตารางใบขอตั้งเบิก (DBM)'}
              aria-label={isDbmZoneCollapsed ? 'กางตารางใบขอตั้งเบิก (DBM)' : 'ย่อตารางใบขอตั้งเบิก (DBM)'}
            >
              <ChevronDown className={`w-4 h-4 transition-transform ${isDbmZoneCollapsed ? '-rotate-90' : ''}`} />
            </button>
          </div>
        </div>

        {!isDbmZoneCollapsed && (
          <>
            <div className="max-h-[680px] overflow-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_#e2e8f0]">
                  <tr className="text-slate-600 font-bold text-[11px]">
                    <th className="py-2.5 px-3">กำหนดจ่าย</th>
                    <th className="py-2.5 px-2.5">เลขที่ DBM / เอกสารแนบ</th>
                    <th className="py-2.5 px-2.5">ผู้รับเงิน (Payee)</th>
                    <th className="py-2.5 px-2.5">รายการค่าใช้จ่าย</th>
                    <th className="py-2.5 px-2.5">โครงการ / บริษัท</th>
                    <th className="py-2.5 px-2.5">สถานะ</th>
                    <th className="py-2.5 px-2.5 text-right">ยอดเงินสุทธิ</th>
                    <th className="py-2.5 px-3 text-center">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDbmItems.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center">
                        <CheckCircle2 className="w-7 h-7 text-slate-300 mx-auto mb-1.5" />
                        <p className="text-xs font-bold text-slate-700">ไม่มีใบขอตั้งเบิก (DBM) ในเงื่อนไขนี้</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          ลองปรับตัวกรองสถานะ DBM หรือตรวจสอบรายการแผนล่วงหน้าที่เมนู &quot;แผนรายจ่าย &amp; รายรับ&quot;
                        </p>
                      </td>
                    </tr>
                  ) : (
                    visibleDbmItems.map(item => {
                    const isToday = !item.completed && item.dueDate === todayStr;
                    const isOverdue = !item.completed && item.dueDate < todayStr;
                    const dbm = item.dbm!;
                    const itemSummary = formatDisbursementItemsSummary(dbm, 2);
                    const allItems = getDisbursementItemDescriptions(dbm);
                    const cat = (dbm.expenseType || '').trim();
                    const hasDistinctCat = Boolean(cat && cat !== itemSummary);
                    const statusLabel =
                      dbm.status === 'paid'
                        ? 'จ่ายแล้ว (PV)'
                        : dbm.status === 'approved' || dbm.status === 'pending'
                          ? 'อนุมัติรอจ่าย'
                          : dbm.status === 'rejected'
                            ? 'ถูกตีกลับ'
                            : 'รออนุมัติ';
                    const statusBadgeCls =
                      dbm.status === 'paid'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : dbm.status === 'approved' || dbm.status === 'pending'
                          ? 'bg-blue-50 text-[#005aa9] border-blue-200'
                          : dbm.status === 'rejected'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-purple-50 text-purple-700 border-purple-200';

                    return (
                      <tr
                        key={item.key}
                        className={`hover:bg-blue-50/30 transition-colors ${item.completed ? 'opacity-65 bg-slate-50/40' : ''}`}
                      >
                        {/* Due Date */}
                        <td className="py-2.5 px-3 whitespace-normal min-w-[115px]">
                          <div className={`font-mono font-bold text-xs ${
                            isOverdue ? 'text-rose-700' : isToday ? 'text-amber-700' : 'text-slate-800'
                          }`}>
                            {formatThaiDateDisplay(item.dueDate, item.dueDate)}
                          </div>
                          {isToday && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[11px] bg-amber-600 text-white font-bold">
                              วันนี้
                            </span>
                          )}
                          {isOverdue && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[11px] bg-rose-600 text-white font-bold">
                              เกินกำหนด
                            </span>
                          )}
                          {item.isPostponed && (
                            <div
                              className="text-[11px] text-amber-700 font-medium mt-0.5 flex items-center gap-0.5"
                              title={item.rescheduleReason || 'ขอเลื่อนกำหนดจ่าย'}
                            >
                              <RotateCcw className="w-2.5 h-2.5 shrink-0" />
                              <span>
                                {item.originalDueDate && item.originalDueDate !== item.dueDate
                                  ? `เดิม ${formatThaiDateDisplay(item.originalDueDate)}`
                                  : 'ขอเลื่อน'}
                              </span>
                            </div>
                          )}
                        </td>

                        {/* Document */}
                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onViewDisbursement && onViewDisbursement(dbm)}
                            className="font-mono font-bold text-[#005aa9] hover:underline cursor-pointer flex items-center gap-1"
                            title="เปิดดูใบขอตั้งเบิก"
                          >
                            <FileText className="w-3.5 h-3.5 shrink-0" />
                            <span>{dbm.dbmNo}</span>
                          </button>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                            <span>เอกสาร DBM</span>
                            {Boolean(dbm.attachments && dbm.attachments.length > 0) && (
                              <span className="inline-flex items-center gap-0.5 text-[#005aa9] font-medium">
                                <Paperclip className="w-2.5 h-2.5" />
                                {dbm.attachments!.length}
                              </span>
                            )}
                          </div>
                          {item.linkedPlanTitle && (
                            <div className="text-[11px] text-[#005aa9] font-medium mt-0.5 truncate max-w-[160px]" title={`ตัดยอดจากแผน: ${item.linkedPlanTitle}`}>
                              อ้างอิงแผน: {item.linkedPlanTitle}
                            </div>
                          )}
                        </td>

                        {/* Payee (Who) */}
                        <td className="py-2.5 px-2.5 min-w-[145px] max-w-[200px] whitespace-normal">
                          <div className={`font-bold leading-snug ${item.completed ? 'line-through text-slate-500' : 'text-slate-900'}`} title={dbm.payeeName}>
                            {dbm.payeeName}
                          </div>
                          {dbm.payeeBankAccount && (
                            <div className="text-[11px] text-slate-500 font-mono truncate mt-0.5" title={dbm.payeeBankAccount}>
                              {dbm.payeeBankAccount}
                            </div>
                          )}
                        </td>

                        {/* Expense Items (What) */}
                        <td className="py-2.5 px-2.5 min-w-[180px] max-w-[260px] whitespace-normal" title={allItems.join('\n')}>
                          <div className="font-semibold text-slate-800 leading-snug line-clamp-2">
                            {itemSummary}
                          </div>
                          {(hasDistinctCat || dbm.remarks) && (
                            <div className="text-[11px] text-slate-500 truncate mt-0.5">
                              {hasDistinctCat ? `หมวด: ${cat}` : ''}
                              {hasDistinctCat && dbm.remarks ? ' · ' : ''}
                              {dbm.remarks || ''}
                            </div>
                          )}
                        </td>

                        {/* Project & Company */}
                        <td className="py-2.5 px-2.5 min-w-[140px] max-w-[200px] whitespace-normal">
                          <div className="font-medium text-slate-800 leading-snug truncate" title={item.project}>
                            {item.project || '-'}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                            {item.company || '-'}
                            {item.assignedTo ? ` · ขอเบิก: ${item.assignedTo}` : ''}
                          </div>
                        </td>

                        {/* Status */}
                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold border ${statusBadgeCls}`}>
                            {statusLabel}
                          </span>
                          {dbm.approverName && (dbm.status === 'approved' || dbm.status === 'pending' || dbm.status === 'paid') && (
                            <div className="text-[11px] text-emerald-700 mt-0.5 truncate max-w-[140px]">
                              {formatSignerDisplay(dbm.approverName, dbm.approverIsActing, dbm.approverActualSigner)}
                            </div>
                          )}
                        </td>

                        {/* Amount */}
                        <td className="py-2.5 px-2.5 text-right whitespace-nowrap font-mono tabular-nums">
                          <div className="font-bold text-slate-900 text-xs sm:text-sm">
                            {isPrivileged ? formatCurrency(item.amount) : '฿ ••••••'}
                          </div>
                          {isPrivileged && (dbm.taxDeductionTotalAmount || dbm.retentionTotalAmount) ? (
                            <div className="text-[11px] text-slate-500 font-sans">
                              {dbm.taxDeductionTotalAmount
                                ? `หัก WHT -${formatCurrency(dbm.taxDeductionTotalAmount)}`
                                : `หักประกัน -${formatCurrency(dbm.retentionTotalAmount)}`}
                            </div>
                          ) : null}
                        </td>

                        {/* Actions */}
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            {onViewDisbursement && (
                              <button
                                type="button"
                                onClick={() => onViewDisbursement(dbm)}
                                className="px-2 py-1 text-slate-600 hover:text-[#005aa9] hover:bg-blue-50 border border-slate-200 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                title="ดูรายละเอียดค่าใช้จ่ายและเอกสารแนบ"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span className="hidden xl:inline">ดู</span>
                              </button>
                            )}
                            {isPrivileged && dbm.status === 'pending_review' && onReviewDisbursement && (
                              <button
                                type="button"
                                onClick={() => onReviewDisbursement(dbm)}
                                className="px-2 py-1 bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                title="ลงนามอนุมัติดิจิทัล"
                              >
                                <CheckSquare className="w-3.5 h-3.5" />
                                <span>อนุมัติ</span>
                              </button>
                            )}
                            {isPrivileged && dbm.status === 'pending_review' && onRecordPaperApproval && (
                              <button
                                type="button"
                                onClick={() => setPaperApprovingDbm(dbm)}
                                className="px-2 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                title="บันทึกผลอนุมัติจากเอกสารเซ็นสด"
                              >
                                <FileCheck2 className="w-3.5 h-3.5" />
                                <span>เซ็นสด</span>
                              </button>
                            )}
                            {isPrivileged && (dbm.status === 'approved' || dbm.status === 'pending') && onTransferDisbursement && (
                              <button
                                type="button"
                                onClick={() => onTransferDisbursement(dbm)}
                                className="px-2 py-1 bg-[#009540] hover:bg-[#007f36] text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                title="บันทึกจ่ายเงินเข้าสมุดรายรับ-รายจ่าย (GL) ทันที"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                <span>จ่ายเงิน</span>
                              </button>
                            )}
                            {isPrivileged && onRescheduleDisbursement && dbm.status !== 'paid' && (
                              <button
                                type="button"
                                onClick={() => setReschedulingDbm(dbm)}
                                className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                title="เลื่อนกำหนดจ่ายเงินเอกสารชุดนี้"
                              >
                                <Calendar className="w-3.5 h-3.5" />
                                <span className="hidden xl:inline">เลื่อน</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            {filteredDbmItems.length > visibleDbmItems.length && (
              <div className="p-2.5 text-center border-t border-slate-100 bg-slate-50/60">
                <button
                  type="button"
                  onClick={() => setDbmRenderLimit(prev => prev + 50)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#005aa9] bg-white hover:bg-blue-50 border border-blue-200 transition-colors cursor-pointer"
                >
                  โหลดเพิ่มอีก {Math.min(50, filteredDbmItems.length - visibleDbmItems.length)} รายการ (แสดง {visibleDbmItems.length} จาก {filteredDbmItems.length})
                </button>
              </div>
            )}
          </div>
          {filteredDbmItems.length > 10 && (
            <div className="px-4 py-1.5 bg-slate-50/80 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between gap-2">
              <span>เลื่อนลงภายในตารางเพื่อดูรายการทั้งหมด ({filteredDbmItems.length} ใบ)</span>
              {visibleDbmItems.length < filteredDbmItems.length && (
                <span className="font-mono tabular-nums text-[#005aa9] font-medium">
                  เรนเดอร์ {visibleDbmItems.length}/{filteredDbmItems.length}
                </span>
              )}
            </div>
          )}
        </>
        )}
      </div>
      )}

      {/* PLANS MODE (Side-by-Side): แผนรายจ่ายล่วงหน้า & แผนรายรับคาดการณ์ */}
      {isPlansMode && (
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5 items-start">
        {/* แผนรายจ่ายล่วงหน้า */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-2.5 bg-rose-50/45 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ArrowDownLeft className="w-4 h-4 text-rose-600 shrink-0" />
              <h2 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                แผนรายจ่ายล่วงหน้า ({filteredExpensePlanItems.length})
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isPrivileged && (
                <span className="text-xs font-mono tabular-nums font-bold text-rose-700">
                  {formatCurrency(expensePlanZoneAmount)}
                </span>
              )}
              <button
                type="button"
                onClick={() => setIsExpensePlanCollapsed(prev => !prev)}
                className="p-1 text-slate-500 hover:text-slate-800 hover:bg-rose-100/60 rounded-md transition-colors cursor-pointer"
                title={isExpensePlanCollapsed ? 'กางรายการแผนรายจ่าย' : 'ย่อรายการแผนรายจ่าย'}
                aria-label={isExpensePlanCollapsed ? 'กางรายการแผนรายจ่าย' : 'ย่อรายการแผนรายจ่าย'}
              >
                <ChevronDown className={`w-4 h-4 transition-transform ${isExpensePlanCollapsed ? '-rotate-90' : ''}`} />
              </button>
            </div>
          </div>

          {!isExpensePlanCollapsed && (
            <>
              <div className="max-h-[560px] overflow-y-auto divide-y divide-slate-100">
                {filteredExpensePlanItems.length === 0 ? (
                  <div className="py-10 px-4 text-center">
                    <CheckCircle2 className="w-7 h-7 text-slate-300 mx-auto mb-1.5" />
                    <p className="text-xs font-bold text-slate-700">ไม่มีแผนรายจ่ายล่วงหน้าในเงื่อนไขนี้</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      กด &quot;+ วางแผนรายจ่าย&quot; ด้านบนเพื่อบันทึกค่าใช้จ่ายคาดการณ์ล่วงหน้า
                    </p>
                  </div>
                ) : (
                  <>
                    {visibleExpensePlanItems.map(renderPlanZoneRow)}
                    {filteredExpensePlanItems.length > visibleExpensePlanItems.length && (
                      <div className="p-2.5 text-center bg-slate-50/60">
                        <button
                          type="button"
                          onClick={() => setExpensePlanRenderLimit(prev => prev + 30)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-700 bg-white hover:bg-rose-50 border border-rose-200 transition-colors cursor-pointer"
                        >
                          โหลดเพิ่มอีก {Math.min(30, filteredExpensePlanItems.length - visibleExpensePlanItems.length)} รายการ ({visibleExpensePlanItems.length}/{filteredExpensePlanItems.length})
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
              {filteredExpensePlanItems.length > 7 && (
                <div className="px-3.5 py-1.5 bg-slate-50/80 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between gap-2">
                  <span>เลื่อนลงในกรอบเพื่อดูทั้งหมด ({filteredExpensePlanItems.length} รายการ)</span>
                  {visibleExpensePlanItems.length < filteredExpensePlanItems.length && (
                    <span className="font-mono tabular-nums text-rose-700 font-medium">
                      เรนเดอร์ {visibleExpensePlanItems.length}/{filteredExpensePlanItems.length}
                    </span>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* แผนรายรับคาดการณ์ */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-2.5 bg-emerald-50/45 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ArrowUpRight className="w-4 h-4 text-[#009540] shrink-0" />
              <h2 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                แผนรายรับคาดการณ์ ({filteredIncomePlanItems.length})
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isPrivileged && (
                <span className="text-xs font-mono tabular-nums font-bold text-[#009540]">
                  +{formatCurrency(incomePlanZoneAmount)}
                </span>
              )}
              <button
                type="button"
                onClick={() => setIsIncomePlanCollapsed(prev => !prev)}
                className="p-1 text-slate-500 hover:text-slate-800 hover:bg-emerald-100/60 rounded-md transition-colors cursor-pointer"
                title={isIncomePlanCollapsed ? 'กางรายการแผนรายรับ' : 'ย่อรายการแผนรายรับ'}
                aria-label={isIncomePlanCollapsed ? 'กางรายการแผนรายรับ' : 'ย่อรายการแผนรายรับ'}
              >
                <ChevronDown className={`w-4 h-4 transition-transform ${isIncomePlanCollapsed ? '-rotate-90' : ''}`} />
              </button>
            </div>
          </div>

          {!isIncomePlanCollapsed && (
            <>
              <div className="max-h-[560px] overflow-y-auto divide-y divide-slate-100">
                {filteredIncomePlanItems.length === 0 ? (
                  <div className="py-10 px-4 text-center">
                    <CheckCircle2 className="w-7 h-7 text-slate-300 mx-auto mb-1.5" />
                    <p className="text-xs font-bold text-slate-700">ไม่มีแผนรายรับคาดการณ์ในเงื่อนไขนี้</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      กด &quot;+ วางแผนรายรับ&quot; ด้านบนเพื่อบันทึกงวดงานหรือรายรับที่คาดว่าจะเข้า
                    </p>
                  </div>
                ) : (
                  <>
                    {visibleIncomePlanItems.map(renderPlanZoneRow)}
                    {filteredIncomePlanItems.length > visibleIncomePlanItems.length && (
                      <div className="p-2.5 text-center bg-slate-50/60">
                        <button
                          type="button"
                          onClick={() => setIncomePlanRenderLimit(prev => prev + 30)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#009540] bg-white hover:bg-emerald-50 border border-emerald-200 transition-colors cursor-pointer"
                        >
                          โหลดเพิ่มอีก {Math.min(30, filteredIncomePlanItems.length - visibleIncomePlanItems.length)} รายการ ({visibleIncomePlanItems.length}/{filteredIncomePlanItems.length})
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
              {filteredIncomePlanItems.length > 7 && (
                <div className="px-3.5 py-1.5 bg-slate-50/80 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between gap-2">
                  <span>เลื่อนลงในกรอบเพื่อดูทั้งหมด ({filteredIncomePlanItems.length} รายการ)</span>
                  {visibleIncomePlanItems.length < filteredIncomePlanItems.length && (
                    <span className="font-mono tabular-nums text-[#009540] font-medium">
                      เรนเดอร์ {visibleIncomePlanItems.length}/{filteredIncomePlanItems.length}
                    </span>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      )}

      {/* 5. New Task Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="plan-modal-title"
            className="bg-white rounded-2xl border border-slate-200/90 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[92vh] motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150"
          >
            {/* Dedicated Plan Modal Header */}
            <div className="px-5 py-3.5 bg-white border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  aria-hidden="true"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                    taskType === 'expense'
                      ? 'bg-rose-50 text-rose-600 border-rose-200/80'
                      : 'bg-emerald-50 text-[#009540] border-emerald-200/80'
                  }`}
                >
                  <Calendar className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 id="plan-modal-title" className="text-base font-bold text-slate-900 tracking-tight truncate">
                    {taskType === 'expense' ? 'เพิ่มแผนกำหนดจ่าย (รายจ่าย)' : 'เพิ่มแผนรับเงิน (รายรับ)'}
                  </h3>
                  <p className="text-xs text-slate-600 truncate mt-0.5">
                    {taskType === 'expense' ? 'วางแผนรายจ่ายล่วงหน้าในตารางกำหนดการ' : 'วางแผนรับเงินล่วงหน้าในตารางกำหนดการ'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                aria-label="ปิดหน้าต่าง"
                className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form id="new-plan-task-form" onSubmit={handleSubmitNewTask} className="overflow-y-auto flex-1 bg-white">
              {planFormError && (
                <div className="px-5 pt-4">
                  <div
                    role="alert"
                    aria-live="polite"
                    className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{planFormError}</span>
                  </div>
                </div>
              )}

              {/* Zone 1: Hero Focal Band — What & How Much */}
              <div
                className={`px-5 py-4 border-b space-y-2.5 ${
                  taskType === 'expense'
                    ? 'bg-rose-50/40 border-rose-100'
                    : 'bg-emerald-50/40 border-emerald-100'
                }`}
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-start">
                  <div className="sm:col-span-7">
                    <SearchableCombobox
                      id="plan-title"
                      label="ชื่องาน / รายการกำหนดจ่าย"
                      required
                      value={title}
                      onChange={(val) => {
                        setTitle(val);
                        if (planFormError) setPlanFormError(null);
                      }}
                      options={commonTaskTemplates}
                      datalistId="dl-todo-titles"
                      placeholder="เลือกหรือพิมพ์รายการ เช่น จ่ายค่าแรง, ยื่น ภ.พ.30"
                      allowCustom={true}
                      accentColor={taskType === 'expense' ? 'rose' : 'emerald'}
                      inputClassName="min-h-[42px]"
                      textSizeClass="text-sm"
                    />
                  </div>

                  <div className="sm:col-span-5">
                    <label htmlFor="plan-amount" className="block text-xs font-semibold text-slate-700 mb-1">
                      ยอดเงินคาดการณ์ (บาท)
                    </label>
                    <div className="relative">
                      <input
                        id="plan-amount"
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className={`w-full h-[42px] text-xl pl-3 pr-12 rounded-lg border bg-white focus:outline-none focus:ring-2 font-mono font-bold text-right tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                          taskType === 'expense'
                            ? 'border-rose-300 text-rose-700 focus:ring-rose-500/25 focus:border-rose-500'
                            : 'border-emerald-300 text-emerald-700 focus:ring-[#009540]/25 focus:border-[#009540]'
                        }`}
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 pointer-events-none">
                        บาท
                      </span>
                    </div>
                  </div>
                </div>

                {parseFloat(amount) > 0 && (
                  <div className="text-right text-xs text-slate-600">
                    <span className="text-slate-500 mr-1">ตัวอักษร:</span>
                    <span className="font-semibold text-slate-800">
                      {numberToThaiBaht(parseFloat(amount) || 0)}
                    </span>
                  </div>
                )}
              </div>

              {/* Zone 2 & 3 Container */}
              <div className="p-5 space-y-5">
                {/* Zone 2: กำหนดการ องค์กร และความรับผิดชอบ */}
                <div className="space-y-3.5">
                  <div className="text-xs font-semibold text-slate-600">
                    กำหนดการ องค์กร และความรับผิดชอบ
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label htmlFor="plan-due-date" className="block text-xs font-semibold text-slate-700 mb-1">
                        กำหนดวันที่ (Due Date) <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="plan-due-date"
                        type="date"
                        required
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="w-full h-[38px] text-xs px-3 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-medium tabular-nums"
                      />
                    </div>

                    <div>
                      <label htmlFor="plan-priority" className="block text-xs font-semibold text-slate-700 mb-1">
                        ความเร่งด่วน <span className="text-rose-600">*</span>
                      </label>
                      <div className="relative">
                        <select
                          id="plan-priority"
                          required
                          value={priority}
                          onChange={(e) => setPriority(e.target.value as any)}
                          className="w-full h-[38px] text-xs pl-3 pr-8 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-medium appearance-none cursor-pointer"
                        >
                          <option value="">-- เลือกความเร่งด่วน --</option>
                          <option value="urgent">ด่วนที่สุด (Urgent)</option>
                          <option value="high">สูง (High)</option>
                          <option value="medium">ปานกลาง (Medium)</option>
                          <option value="low">ทั่วไป (Low)</option>
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <SearchableCombobox
                      id="plan-company"
                      label="บริษัทในเครือ"
                      value={company}
                      onChange={handleModalCompanyChange}
                      options={modalCompanies}
                      datalistId="dl-companies"
                      placeholder="เลือกบริษัท"
                      allowCustom={true}
                      accentColor="blue"
                      inputClassName="min-h-[38px]"
                    />

                    <SearchableCombobox
                      id="plan-project"
                      label={selectedModalCompanyCode ? `โครงการ (${selectedModalCompanyCode})` : 'โครงการที่เกี่ยวข้อง'}
                      value={project}
                      onChange={(val) => setProject(val)}
                      options={scopedModalProjects}
                      datalistId="dl-projects"
                      placeholder="เลือกหรือระบุโครงการ"
                      allowCustom={true}
                      accentColor="blue"
                      inputClassName="min-h-[38px]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label htmlFor="plan-category" className="block text-xs font-semibold text-slate-700 mb-1">
                        หมวดหมู่งาน <span className="text-rose-600">*</span>
                      </label>
                      <div className="relative">
                        <select
                          id="plan-category"
                          required
                          value={category}
                          onChange={(e) => setCategory(e.target.value as any)}
                          className="w-full h-[38px] text-xs pl-3 pr-8 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-medium appearance-none cursor-pointer"
                        >
                          <option value="">-- เลือกหมวดหมู่งาน --</option>
                          <option value="tax">ภาษี &amp; สรรพากร</option>
                          <option value="payroll">เงินเดือน &amp; สปส.</option>
                          <option value="contractor">ผู้รับเหมา &amp; ซัพพลายเออร์</option>
                          <option value="banking">ธนาคาร &amp; สินเชื่อ</option>
                          <option value="billing">ค่างวดงาน &amp; เรียกเก็บ</option>
                          <option value="retention">เงินประกันผลงาน</option>
                          <option value="general">งานทั่วไป / นิติการ</option>
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>

                    <SearchableCombobox
                      id="plan-assignee"
                      label="ผู้รับผิดชอบ"
                      value={assignedTo}
                      onChange={(val) => setAssignedTo(val)}
                      options={commonAssignees}
                      datalistId="dl-assignees"
                      placeholder="เลือกหรือระบุผู้รับผิดชอบ"
                      allowCustom={true}
                      accentColor="blue"
                      inputClassName="min-h-[38px]"
                    />
                  </div>
                </div>

                {/* Zone 3: การแจ้งเตือนล่วงหน้าและเอกสารอ้างอิง */}
                <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="plan-remind-days" className="block text-xs font-semibold text-slate-700 mb-1">
                      แจ้งเตือนเข้าคิววันนี้ล่วงหน้า (ก่อนครบกำหนด)
                    </label>
                    <div className="relative">
                      <select
                        id="plan-remind-days"
                        value={remindBeforeDays}
                        onChange={(e) => setRemindBeforeDays(e.target.value)}
                        className="w-full h-[38px] text-xs pl-3 pr-8 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-medium appearance-none cursor-pointer"
                      >
                        <option value="0">ไม่เตือนล่วงหน้า (แสดงในคิววันนี้เฉพาะวันครบกำหนด)</option>
                        <option value="3">3 วันก่อนครบกำหนด</option>
                        <option value="5">5 วันก่อนครบกำหนด (แนะนำสำหรับเตรียมเบิก)</option>
                        <option value="7">7 วันก่อนครบกำหนด</option>
                        <option value="14">14 วันก่อนครบกำหนด</option>
                        <option value="30">30 วันก่อนครบกำหนด</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="plan-remarks" className="block text-xs font-semibold text-slate-700 mb-1">
                      หมายเหตุ / เอกสารอ้างอิง
                    </label>
                    <input
                      id="plan-remarks"
                      type="text"
                      placeholder="เลขที่สัญญา / เอกสารอ้างอิง / หมายเหตุเพิ่มเติม (ถ้ามี)"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full h-[38px] text-xs px-3 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9]"
                    />
                  </div>
                </div>
              </div>
            </form>

            <div className="px-5 py-3.5 bg-slate-50/90 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="px-4 min-h-[38px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                form="new-plan-task-form"
                className={`px-5 min-h-[38px] text-xs font-semibold text-white rounded-lg shadow-xs cursor-pointer transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                  taskType === 'expense'
                    ? 'bg-rose-600 hover:bg-rose-700 focus-visible:ring-rose-500'
                    : 'bg-[#009540] hover:bg-[#007e36] focus-visible:ring-[#009540]'
                }`}
              >
                {taskType === 'expense' ? 'บันทึกแผนรายจ่าย' : 'บันทึกแผนรายรับ'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. Reschedule Task Modal */}
      {reschedulingTask && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="todoist-reschedule-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden motion-safe:animate-in fade-in zoom-in-95 duration-150">
            <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-amber-700" />
                <h3 id="todoist-reschedule-modal-title" className="text-sm font-bold text-amber-900">เลื่อนกำหนดการภาระงาน</h3>
              </div>
              <button
                type="button"
                aria-label="ปิดหน้าต่าง"
                onClick={() => setReschedulingTask(null)}
                className="w-8 h-8 inline-flex items-center justify-center text-slate-500 hover:text-slate-700 hover:bg-amber-100/70 rounded-lg cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div>
                <span className="text-xs text-slate-500 block">ภาระงาน:</span>
                <p className="text-xs font-bold text-slate-900 mt-0.5">{reschedulingTask.title}</p>
                <span className="text-[11px] text-slate-500">กำหนดเดิม: {reschedulingTask.dueDate}</span>
              </div>

              <div>
                <label htmlFor="todo-reschedule-date" className="block text-xs font-bold text-slate-700 mb-1">
                  กำหนดวันที่ใหม่ *
                </label>
                <input
                  id="todo-reschedule-date"
                  type="date"
                  value={newDueDate}
                  onChange={(e) => {
                    setNewDueDate(e.target.value);
                    if (rescheduleTaskError) setRescheduleTaskError(null);
                  }}
                  className="w-full text-xs px-3 py-1.5 rounded-lg border border-slate-200 focus:ring-2 focus:ring-amber-500 font-mono"
                />
              </div>

              <div>
                <label htmlFor="todo-reschedule-reason" className="block text-xs font-bold text-slate-700 mb-1">
                  เหตุผลในการเลื่อน *
                </label>
                <input
                  id="todo-reschedule-reason"
                  type="text"
                  placeholder="เช่น รอเอกสารประกอบจากสรรพากร, เลื่อนตามรอบเงินเดือน"
                  value={rescheduleReason}
                  onChange={(e) => {
                    setRescheduleReason(e.target.value);
                    if (rescheduleTaskError) setRescheduleTaskError(null);
                  }}
                  className="w-full text-xs px-3 py-1.5 rounded-lg border border-slate-200 focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                  <span>ผู้ดำเนินการเลื่อน (ล็อกตามบัญชีที่เข้าสู่ระบบ)</span>
                </span>
                <strong className="text-slate-800 font-semibold">{lockedActorName || '-'}</strong>
              </div>

              {rescheduleTaskError && (
                <div role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{rescheduleTaskError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setReschedulingTask(null)}
                  className="min-h-[36px] px-3.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReschedule}
                  className="min-h-[36px] px-4 py-1.5 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-xs cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                >
                  ยืนยันการเลื่อนกำหนด
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 7. In-App Delete Confirmation Modal */}
      {confirmDeleteTask && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="todoist-delete-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden motion-safe:animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-3.5 bg-rose-50 border-b border-rose-200 flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <h3 id="todoist-delete-modal-title" className="text-sm font-bold text-rose-900">ยืนยันการลบภาระงาน</h3>
            </div>
            <div className="p-5 text-xs text-slate-700 leading-relaxed space-y-2">
              <p>
                ต้องการย้ายภาระงาน <strong className="text-slate-900">"{confirmDeleteTask.title}"</strong> (กำหนดวันที่ {confirmDeleteTask.dueDate}) ไปยังถังขยะใช่หรือไม่?
              </p>
              {(() => {
                const delSummary = planSummariesMap.get(confirmDeleteTask.id);
                const linkedCount = (delSummary?.linkedDbms.length || 0) + (delSummary?.linkedTransactions.length || 0);
                if (linkedCount === 0) return null;
                return (
                  <p className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px]">
                    หมายเหตุ: แผนนี้มีเอกสาร DBM/GL เชื่อมโยงอยู่ {linkedCount} รายการ การย้ายแผนลงถังขยะจะไม่ลบเอกสาร DBM/GL ที่สร้างไว้แล้ว
                  </p>
                );
              })()}
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(busyTaskId)}
                onClick={() => setConfirmDeleteTask(null)}
                className="min-h-[36px] px-3.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={Boolean(busyTaskId)}
                onClick={async () => {
                  const target = confirmDeleteTask;
                  setBusyTaskId(target.id);
                  try {
                    await onDeleteTask(target.id);
                    setConfirmDeleteTask(null);
                  } finally {
                    setBusyTaskId(null);
                  }
                }}
                className="min-h-[36px] px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                {busyTaskId && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>ย้ายไปถังขยะ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. Reschedule DBM Payment Modal */}
      {reschedulingDbm && onRescheduleDisbursement && (
        <RescheduleModal
          isOpen={!!reschedulingDbm}
          onClose={() => setReschedulingDbm(null)}
          disbursement={reschedulingDbm}
          onConfirmReschedule={(id, newDate, reason, rescheduledBy) => {
            onRescheduleDisbursement(id, newDate, reason, rescheduledBy);
            setReschedulingDbm(null);
          }}
        />
      )}

      {/* 9. Wet-Ink Paper Approval Modal */}
      {onRecordPaperApproval && (
        <PaperApprovalModal
          isOpen={!!paperApprovingDbm}
          onClose={() => setPaperApprovingDbm(null)}
          disbursement={paperApprovingDbm}
          onConfirmPaperApproval={async (id, data) => {
            await onRecordPaperApproval(id, data);
            setPaperApprovingDbm(null);
          }}
        />
      )}

    </div>
  );
}
