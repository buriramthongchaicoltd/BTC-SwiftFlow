import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FileImage,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Table2,
  Trash2,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import {
  BillingAuditDoc,
  ContractorDeductionDoc,
  DeliveryOrder,
  IpcPaymentDoc,
  ManualExpenseCategory,
  MonthlyExpenseEntry,
  PartnerMasterEntry,
  PartnerRole,
  Project,
  SubcontractEntry,
  UserRole,
} from '../types/procurement';
import {
  formatCurrency,
  formatThaiDate,
  getDoFreightTotal,
  getDoTotalExclVat,
  getTodayIso,
  round2,
} from '../utils/formatters';
import { CompactDocAttachField, DocRefBadge } from '../contexts/DocAttachmentContext';
import { ImagePreviewPane } from './ImagePreviewPane';
import {
  findPartnerByName,
  getPartnerPndFormLabel,
  getPartnerTaxComplianceIssues,
} from '../utils/partnerUtils';
import { PartnerSelectControl } from './PartnerSelectControl';
import { useCrossSystemLinks } from '../../../integrations/crossSystemWorkflow';

interface MonthlyExpenseModuleProps {
  project: Project;
  role?: UserRole;
  isReadOnly?: boolean;
  deliveryOrders: DeliveryOrder[];
  billingDocs: BillingAuditDoc[];
  deductionDocs: ContractorDeductionDoc[];
  manualExpenses: MonthlyExpenseEntry[];
  ipcDocs?: IpcPaymentDoc[];
  subcontracts?: SubcontractEntry[];
  partners?: PartnerMasterEntry[];
  onQuickAddPartner?: (payload: {
    name: string;
    roles: PartnerRole[];
    creditDays?: number;
    source: 'MASTER' | 'SITE_QUICK';
  }) => void;
  onAddExpense: (entry: Omit<MonthlyExpenseEntry, 'id' | 'createdAt'>) => void;
  onUpdateExpense: (id: string, entry: Omit<MonthlyExpenseEntry, 'id' | 'createdAt'>) => void;
  onDeleteExpense: (id: string) => void;
  onDeferBillingDoc: (billingDocId: string, newPayDate: string, reason: string) => void;
  onResetBillingDefer: (billingDocId: string) => void;
  onDeferIpcDoc?: (ipcDocId: string, newPayDate: string, reason: string) => void;
  onResetIpcDefer?: (ipcDocId: string) => void;
  onDeferManualExpense: (id: string, newPayDate: string, reason: string) => void;
  onResetManualDefer: (id: string) => void;
  onMarkManualExpensePaid: (id: string, paidDate: string) => void;
  onOpenBillingDoc?: (doc: BillingAuditDoc) => void;
  onGoToFinance?: (target?: { handoffId?: string; dbmId?: string }) => void;
}

const MANUAL_CATEGORY_LABELS: Record<ManualExpenseCategory, string> = {
  LABOR: 'ค่าแรง / งวดงานช่าง',
  FUEL: 'ค่าน้ำมัน / เชื้อเพลิง',
  EQUIPMENT_RENT: 'ค่าเช่าเครื่องจักร / แบบ',
  SITE_UTILITY: 'สาธารณูปโภค / แคมป์',
  SUBCONTRACT: 'จ้างเหมาช่วง / ซ่อมบำรุง',
  PETTY_CASH: 'เงินสดย่อยหน้างาน',
  OTHER: 'ค่าใช้จ่ายอื่นๆ',
};

const MANUAL_CATEGORY_ORDER: ManualExpenseCategory[] = [
  'LABOR',
  'FUEL',
  'EQUIPMENT_RENT',
  'SITE_UTILITY',
  'SUBCONTRACT',
  'PETTY_CASH',
  'OTHER',
];

const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

function formatThaiMonth(ym: string): string {
  if (!ym || ym.length < 7) return ym || '-';
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return ym;
  return `${THAI_MONTHS_SHORT[m - 1]} ${String(y + 543).slice(-2)}`;
}

function formatThaiMonthLong(ym: string): string {
  if (!ym || ym.length < 7) return ym || '-';
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return ym;
  return `${THAI_MONTHS_SHORT[m - 1]} ${y + 543}`;
}

function shiftMonth(ym: string, deltaMonths: number): string {
  const [yStr, mStr] = ym.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function addDaysIso(iso: string, days: number): string {
  const base = iso && iso.length >= 10 ? new Date(`${iso.slice(0, 10)}T00:00:00`) : new Date();
  base.setDate(base.getDate() + days);
  return base.toISOString().slice(0, 10);
}

function addMonthsToIso(iso: string, months: number, fixedDay?: number): string {
  const base = iso && iso.length >= 10 ? new Date(`${iso.slice(0, 10)}T00:00:00`) : new Date();
  const targetYear = base.getFullYear();
  const targetMonth = base.getMonth() + months;
  const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  const day = Math.min(fixedDay ?? base.getDate(), maxDay);
  const res = new Date(targetYear, targetMonth, day);
  const y = res.getFullYear();
  const m = String(res.getMonth() + 1).padStart(2, '0');
  const d = String(res.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso.slice(0, 10)}T00:00:00`).getTime();
  const b = new Date(`${toIso.slice(0, 10)}T00:00:00`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

type ModuleTab = 'PAYABLES' | 'MATRIX' | 'UNBILLED';
type PayableStatusFilter = 'ALL' | 'UNPAID' | 'READY' | 'OVERDUE' | 'DEFERRED_IN' | 'PAID';
type PayableSourceFilter = 'ALL' | 'SYSTEM' | 'MANUAL';

type SummaryCategoryKey =
  | 'SYS_CONCRETE'
  | 'SYS_GENERAL'
  | 'SYS_STONE'
  | 'SYS_FREIGHT'
  | 'SYS_IPC'
  | ManualExpenseCategory;

const SYSTEM_CATEGORY_ORDER: SummaryCategoryKey[] = [
  'SYS_CONCRETE',
  'SYS_GENERAL',
  'SYS_STONE',
  'SYS_FREIGHT',
  'SYS_IPC',
];

const SUMMARY_CATEGORY_LABELS: Record<SummaryCategoryKey, string> = {
  SYS_CONCRETE: 'บิลคอนกรีต (VR)',
  SYS_GENERAL: 'บิลวัสดุทั่วไป (VR)',
  SYS_STONE: 'บิลหิน-ทราย (VR)',
  SYS_FREIGHT: 'บิลค่าบรรทุก (FRT)',
  SYS_IPC: 'ค่างวดผู้รับเหมา (IPC)',
  ...MANUAL_CATEGORY_LABELS,
};

interface PayableRow {
  id: string;
  kind: 'BILLING' | 'MANUAL' | 'IPC';
  billingDoc?: BillingAuditDoc;
  ipcDoc?: IpcPaymentDoc;
  manualEntry?: MonthlyExpenseEntry;
  categoryKey: SummaryCategoryKey;
  categoryLabel: string;
  docNo: string;
  title: string;
  subInfo: string;
  payee: string;
  originalDueDate: string;
  scheduledPayDate: string;
  effectiveMonthDate: string; // paidDate if paid, else scheduledPayDate
  isPaid: boolean;
  isDraftBilling: boolean;
  isReadyBilling: boolean;
  billingStatus?: BillingAuditDoc['status'];
  isOverdue: boolean;
  isDeferred: boolean;
  deferredFromMonth: string | null;
  deferReason: string;
  deferCount: number;
  amountNet: number;
  whtAmount: number;
  payableNet: number;
}

const DEFER_REASON_PRESETS = [
  'รอรับเงินงวดงานจากเจ้าของงาน',
  'ขอยืดเครดิตกับร้านค้า/ผู้รับเหมา',
  'รอตรวจรับงานแก้/เอกสารครบก่อนปล่อยจ่าย',
  'จัดสรรกระแสเงินสดข้ามเดือน',
];

export const MonthlyExpenseModule: React.FC<MonthlyExpenseModuleProps> = ({
  project,
  role = 'admin',
  isReadOnly = false,
  deliveryOrders,
  billingDocs,
  deductionDocs,
  manualExpenses,
  ipcDocs = [],
  subcontracts = [],
  partners = [],
  onQuickAddPartner,
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
  onDeferBillingDoc,
  onResetBillingDefer,
  onDeferIpcDoc,
  onResetIpcDefer,
  onDeferManualExpense,
  onResetManualDefer,
  onMarkManualExpensePaid,
  onOpenBillingDoc,
  onGoToFinance,
}) => {
  const crossLinks = useCrossSystemLinks();
  const today = getTodayIso();

  // Discover all relevant months (including scheduled future months from deferred items!)
  const selectableMonths = useMemo(() => {
    const set = new Set<string>();
    const thisYm = today.slice(0, 7);
    set.add(thisYm);
    set.add(shiftMonth(thisYm, 1));

    billingDocs.forEach((b) => {
      if (b.dueDate && b.dueDate.length >= 7) set.add(b.dueDate.slice(0, 7));
      if (b.scheduledPayDate && b.scheduledPayDate.length >= 7) {
        set.add(b.scheduledPayDate.slice(0, 7));
      }
      if (b.status === 'จ่ายแล้ว' && b.paidDate && b.paidDate.length >= 7) {
        set.add(b.paidDate.slice(0, 7));
      }
      if (b.billDate && b.billDate.length >= 7) set.add(b.billDate.slice(0, 7));
    });

    ipcDocs
      .filter((d) => d.status === 'APPROVED' || d.status === 'PAID')
      .forEach((d) => {
        if (d.dueDate && d.dueDate.length >= 7) set.add(d.dueDate.slice(0, 7));
        if (d.scheduledPayDate && d.scheduledPayDate.length >= 7) {
          set.add(d.scheduledPayDate.slice(0, 7));
        }
        if (d.status === 'PAID' && d.paidDate && d.paidDate.length >= 7) {
          set.add(d.paidDate.slice(0, 7));
        }
        if (d.ipcDate && d.ipcDate.length >= 7) set.add(d.ipcDate.slice(0, 7));
      });

    deliveryOrders.forEach((d) => {
      if (d.deliveryDate && d.deliveryDate.length >= 7) set.add(d.deliveryDate.slice(0, 7));
    });

    manualExpenses.forEach((e) => {
      if (e.expenseDate && e.expenseDate.length >= 7) set.add(e.expenseDate.slice(0, 7));
      if (e.dueDate && e.dueDate.length >= 7) set.add(e.dueDate.slice(0, 7));
      if (e.scheduledPayDate && e.scheduledPayDate.length >= 7) {
        set.add(e.scheduledPayDate.slice(0, 7));
      }
      if (e.paymentStatus === 'จ่ายแล้ว' && e.paidDate && e.paidDate.length >= 7) {
        set.add(e.paidDate.slice(0, 7));
      }
    });

    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [billingDocs, ipcDocs, deliveryOrders, manualExpenses, today]);

  const defaultMonth = useMemo(() => {
    const thisYm = today.slice(0, 7);
    if (selectableMonths.includes(thisYm)) return thisYm;
    return selectableMonths[selectableMonths.length - 1] || thisYm;
  }, [selectableMonths, today]);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    selectableMonths.forEach((ym) => {
      if (ym.length >= 4) set.add(ym.slice(0, 4));
    });
    if (set.size === 0) set.add(today.slice(0, 4));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [selectableMonths, today]);

  const [activeTab, setActiveTab] = useState<ModuleTab>('PAYABLES');
  const [selectedMonth, setSelectedMonth] = useState<string>(defaultMonth);
  const [statusFilter, setStatusFilter] = useState<PayableStatusFilter>('ALL');
  const [sourceFilter, setSourceFilter] = useState<PayableSourceFilter>('ALL');
  const [search, setSearch] = useState('');
  const [showMonthlyDoSubline, setShowMonthlyDoSubline] = useState(true);
  const [matrixColumnMode, setMatrixColumnMode] = useState<'FULL_YEAR' | 'ACTIVE_ONLY'>('FULL_YEAR');
  const [matrixYear, setMatrixYear] = useState<string>(() => defaultMonth.slice(0, 4));
  const [isMatrixFullscreen, setIsMatrixFullscreen] = useState(false);

  useEffect(() => {
    if (!isMatrixFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMatrixFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMatrixFullscreen]);

  // Defer modal state
  const [deferTarget, setDeferTarget] = useState<PayableRow | null>(null);
  const [deferDateInput, setDeferDateInput] = useState('');
  const [deferReasonInput, setDeferReasonInput] = useState('');

  // Quick mark paid modal for manual expenses
  const [markPaidTarget, setMarkPaidTarget] = useState<MonthlyExpenseEntry | null>(null);
  const [markPaidDateInput, setMarkPaidDateInput] = useState(today);

  // Manual expense Create/Edit modal state
  const [showManualModal, setShowManualModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expenseDate, setExpenseDate] = useState(today);
  const [dueDateInput, setDueDateInput] = useState(today);
  const [category, setCategory] = useState<ManualExpenseCategory>('LABOR');
  const [description, setDescription] = useState('');
  const [payee, setPayee] = useState('');
  const [refDocNo, setRefDocNo] = useState('');
  const [hasVat, setHasVat] = useState(true);
  const [amountExclVatInput, setAmountExclVatInput] = useState('');
  const [whtRate, setWhtRate] = useState<0 | 1 | 3 | 5>(0);
  const [paymentStatus, setPaymentStatus] = useState<'จ่ายแล้ว' | 'ค้างจ่าย'>('ค้างจ่าย');
  const [paidDate, setPaidDate] = useState(today);
  const [attachmentDataUrl, setAttachmentDataUrl] = useState<string | undefined>();
  const [attachmentName, setAttachmentName] = useState<string | undefined>();
  const [notes, setNotes] = useState('');

  const [previewAttachment, setPreviewAttachment] = useState<{
    title: string;
    dataUrl: string;
    fileName?: string;
  } | null>(null);

  const billingByDoId = useMemo(() => {
    const matMap = new Map<string, BillingAuditDoc>();
    const frtMap = new Map<string, BillingAuditDoc>();
    billingDocs.forEach((b) => {
      b.deliveryOrderIds.forEach((id) => {
        if (b.billingLeg === 'freight') frtMap.set(id, b);
        else matMap.set(id, b);
      });
    });
    return { matMap, frtMap };
  }, [billingDocs]);

  // Build normalized Payable items (STRICTLY billed VR/FRT + Manual Expenses; NO unbilled DOs!)
  const allPayableItems = useMemo<PayableRow[]>(() => {
    const items: PayableRow[] = [];

    billingDocs.forEach((b) => {
      const catKey: SummaryCategoryKey =
        b.materialTrack === 'stone' && b.billingLeg === 'freight'
          ? 'SYS_FREIGHT'
          : b.materialTrack === 'concrete'
          ? 'SYS_CONCRETE'
          : b.materialTrack === 'general'
          ? 'SYS_GENERAL'
          : 'SYS_STONE';
      const origDue = b.dueDate || b.billDate || b.receivedDate || today;
      const schedDue = b.scheduledPayDate || origDue;
      const isPaid = b.status === 'จ่ายแล้ว';
      const effectiveDate = isPaid ? b.paidDate || schedDue : schedDue;
      const isDeferred = Boolean(b.scheduledPayDate && b.scheduledPayDate !== origDue);
      const deferredFromMonth =
        isDeferred && origDue.slice(0, 7) !== schedDue.slice(0, 7) ? origDue.slice(0, 7) : null;
      const payableNet = round2(Math.max(0, (b.totalNet || 0) - (b.whtAmount || 0)));

      items.push({
        id: `bill-${b.id}`,
        kind: 'BILLING',
        billingDoc: b,
        categoryKey: catKey,
        categoryLabel: SUMMARY_CATEGORY_LABELS[catKey],
        docNo: b.docNo,
        title: `${b.docNo}${b.invoiceNo ? ` (บิล ${b.invoiceNo})` : ''}`,
        subInfo: `${b.deliveryOrderIds.length} DO${b.billingPeriod ? ` · ${b.billingPeriod}` : ''}`,
        payee: b.supplier,
        originalDueDate: origDue,
        scheduledPayDate: schedDue,
        effectiveMonthDate: effectiveDate,
        isPaid,
        isDraftBilling:
          b.status === 'แบบร่าง' ||
          (b.status === 'ตรวจครบแล้ว' && !(b.rrNo && b.rrNo.trim())),
        isReadyBilling: b.status === 'ตรวจครบแล้ว' && Boolean(b.rrNo && b.rrNo.trim()),
        billingStatus: b.status,
        isOverdue: !isPaid && Boolean(schedDue) && schedDue < today,
        isDeferred,
        deferredFromMonth,
        deferReason: b.deferReason || '',
        deferCount: b.deferCount || 0,
        amountNet: b.totalNet,
        whtAmount: b.whtAmount,
        payableNet,
      });
    });

    manualExpenses.forEach((e) => {
      const origDue = e.dueDate || e.expenseDate;
      const schedDue = e.scheduledPayDate || origDue;
      const isPaid = e.paymentStatus === 'จ่ายแล้ว';
      const effectiveDate = isPaid ? e.paidDate || schedDue : schedDue;
      const isDeferred = Boolean(e.scheduledPayDate && e.scheduledPayDate !== origDue);
      const deferredFromMonth =
        isDeferred && origDue.slice(0, 7) !== schedDue.slice(0, 7) ? origDue.slice(0, 7) : null;

      items.push({
        id: `man-${e.id}`,
        kind: 'MANUAL',
        manualEntry: e,
        categoryKey: e.category,
        categoryLabel: MANUAL_CATEGORY_LABELS[e.category],
        docNo: e.refDocNo || 'ค่าใช้จ่ายเอง',
        title: e.description,
        subInfo: e.refDocNo ? `เลขที่อ้างอิง ${e.refDocNo}` : 'บันทึกเพิ่มเติมหน้างาน',
        payee: e.payee || '-',
        originalDueDate: origDue,
        scheduledPayDate: schedDue,
        effectiveMonthDate: effectiveDate,
        isPaid,
        isDraftBilling: false,
        isReadyBilling: false,
        isOverdue: !isPaid && Boolean(schedDue) && schedDue < today,
        isDeferred,
        deferredFromMonth,
        deferReason: e.deferReason || '',
        deferCount: e.deferCount || 0,
        amountNet: e.amountNet,
        whtAmount: e.whtAmount,
        payableNet: e.payableNet,
      });
    });

    ipcDocs
      .filter((d) => d.status === 'APPROVED' || d.status === 'PAID')
      .forEach((d) => {
        const origDue = d.dueDate || d.ipcDate || today;
        const schedDue = d.scheduledPayDate || origDue;
        const isPaid = d.status === 'PAID';
        const effectiveDate = isPaid ? d.paidDate || schedDue : schedDue;
        const isDeferred = Boolean(d.scheduledPayDate && d.scheduledPayDate !== origDue);
        const deferredFromMonth =
          isDeferred && origDue.slice(0, 7) !== schedDue.slice(0, 7) ? origDue.slice(0, 7) : null;
        const preWhtNet = round2(d.netPayable + d.whtAmount);

        items.push({
          id: `ipc-${d.id}`,
          kind: 'IPC',
          ipcDoc: d,
          categoryKey: 'SYS_IPC',
          categoryLabel: SUMMARY_CATEGORY_LABELS.SYS_IPC,
          docNo: d.docNo,
          title: `${d.docNo} (${d.ipcPeriod} · ${d.contractNo})`,
          subInfo: `ผู้รับเหมา: ${d.contractor}${
            d.pulledDeductions.length > 0 ? ` · หัก DED ${d.pulledDeductions.length} ใบ` : ''
          }`,
          payee: `${d.payeeName} (${d.payeeTaxId})`,
          originalDueDate: origDue,
          scheduledPayDate: schedDue,
          effectiveMonthDate: effectiveDate,
          isPaid,
          isDraftBilling: false,
          isReadyBilling: d.status === 'APPROVED',
          isOverdue: !isPaid && Boolean(schedDue) && schedDue < today,
          isDeferred,
          deferredFromMonth,
          deferReason: d.deferReason || '',
          deferCount: d.deferCount || 0,
          amountNet: preWhtNet,
          whtAmount: d.whtAmount,
          payableNet: d.netPayable,
        });
      });

    return items.sort((a, b) => {
      if (a.isPaid !== b.isPaid) return a.isPaid ? 1 : -1;
      return a.scheduledPayDate.localeCompare(b.scheduledPayDate);
    });
  }, [billingDocs, ipcDocs, manualExpenses, today]);

  // Items scheduled or paid in the selected month
  const periodItems = useMemo(() => {
    if (selectedMonth === 'ALL') return allPayableItems;
    return allPayableItems.filter(
      (item) => item.effectiveMonthDate.slice(0, 7) === selectedMonth
    );
  }, [allPayableItems, selectedMonth]);

  // Items originally due in selectedMonth, but deferred OUT to another month
  const deferredOutItems = useMemo(() => {
    if (selectedMonth === 'ALL') return [];
    return allPayableItems.filter(
      (item) =>
        !item.isPaid &&
        item.originalDueDate.slice(0, 7) === selectedMonth &&
        item.scheduledPayDate.slice(0, 7) !== selectedMonth
    );
  }, [allPayableItems, selectedMonth]);

  // Unbilled DOs Watchlist (NOT included in monthly payable list!)
  const unbilledWatchlist = useMemo(() => {
    interface UnbilledRow {
      id: string;
      leg: 'MATERIAL' | 'FREIGHT';
      doId: string;
      receiptNo: string;
      deliveryDate: string;
      track: DeliveryOrder['materialTrack'];
      party: string;
      description: string;
      estimatedPreVat: number;
      estimatedNet: number;
      ageDays: number;
    }
    const rows: UnbilledRow[] = [];

    deliveryOrders.forEach((d) => {
      const matBilled = Boolean(d.billingDocNo) || billingByDoId.matMap.has(d.id);
      if (!matBilled) {
        const pre = getDoTotalExclVat(d);
        rows.push({
          id: `unb-mat-${d.id}`,
          leg: 'MATERIAL',
          doId: d.id,
          receiptNo: d.receiptNo,
          deliveryDate: d.deliveryDate,
          track: d.materialTrack,
          party: d.supplier,
          description: d.lines.map((l) => l.description).join(' · ') || '-',
          estimatedPreVat: pre,
          estimatedNet: round2(pre * 1.07),
          ageDays: Math.max(0, daysBetween(d.deliveryDate, today)),
        });
      }

      if (d.materialTrack === 'stone') {
        const frtPre = getDoFreightTotal(d, false);
        const frtBilled =
          Boolean(d.stoneInfo?.freightBillingDocNo) || billingByDoId.frtMap.has(d.id);
        if (frtPre > 0 && !frtBilled) {
          rows.push({
            id: `unb-frt-${d.id}`,
            leg: 'FREIGHT',
            doId: d.id,
            receiptNo: d.receiptNo,
            deliveryDate: d.deliveryDate,
            track: 'stone',
            party: d.stoneInfo?.transporter || '-',
            description: `ค่าบรรทุก ${d.stoneInfo?.freightRoute || d.receiptNo}`,
            estimatedPreVat: frtPre,
            estimatedNet: frtPre,
            ageDays: Math.max(0, daysBetween(d.deliveryDate, today)),
          });
        }
      }
    });

    return rows.sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate));
  }, [deliveryOrders, billingByDoId, today]);

  const unbilledSummary = useMemo(() => {
    const inMonth =
      selectedMonth === 'ALL'
        ? unbilledWatchlist
        : unbilledWatchlist.filter((r) => r.deliveryDate.slice(0, 7) === selectedMonth);
    return {
      monthCount: inMonth.length,
      monthEstNet: round2(inMonth.reduce((s, r) => s + r.estimatedNet, 0)),
      allCount: unbilledWatchlist.length,
      allEstNet: round2(unbilledWatchlist.reduce((s, r) => s + r.estimatedNet, 0)),
    };
  }, [unbilledWatchlist, selectedMonth]);

  // Period Payment KPIs
  const kpis = useMemo(() => {
    let unpaidReadyTotal = 0;
    let unpaidReadyCount = 0;
    let unpaidDraftTotal = 0;
    let unpaidDraftCount = 0;
    let overdueTotal = 0;
    let overdueCount = 0;
    let paidTotal = 0;
    let paidCount = 0;
    let deferredInTotal = 0;
    let deferredInCount = 0;

    periodItems.forEach((item) => {
      if (item.isPaid) {
        paidTotal = round2(paidTotal + item.payableNet);
        paidCount += 1;
      } else {
        const isUnreadyBilling =
          item.kind === 'BILLING' && !item.isReadyBilling;
        if (isUnreadyBilling) {
          unpaidDraftTotal = round2(unpaidDraftTotal + item.payableNet);
          unpaidDraftCount += 1;
        } else {
          unpaidReadyTotal = round2(unpaidReadyTotal + item.payableNet);
          unpaidReadyCount += 1;
        }
        if (item.isOverdue) {
          overdueTotal = round2(overdueTotal + item.payableNet);
          overdueCount += 1;
        }
        if (item.deferredFromMonth && item.deferredFromMonth !== selectedMonth) {
          deferredInTotal = round2(deferredInTotal + item.payableNet);
          deferredInCount += 1;
        }
      }
    });

    const deferredOutTotal = round2(
      deferredOutItems.reduce((s, i) => s + i.payableNet, 0)
    );

    return {
      unpaidTotal: round2(unpaidReadyTotal + unpaidDraftTotal),
      unpaidCount: unpaidReadyCount + unpaidDraftCount,
      unpaidReadyTotal,
      unpaidReadyCount,
      unpaidDraftTotal,
      unpaidDraftCount,
      overdueTotal,
      overdueCount,
      paidTotal,
      paidCount,
      deferredInTotal,
      deferredInCount,
      deferredOutTotal,
      deferredOutCount: deferredOutItems.length,
      totalScheduledInMonth: round2(unpaidReadyTotal + unpaidDraftTotal + paidTotal),
    };
  }, [periodItems, deferredOutItems, selectedMonth]);

  // Filtered rows for Payment List
  const filteredPeriodItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodItems.filter((item) => {
      if (sourceFilter === 'SYSTEM' && item.kind !== 'BILLING' && item.kind !== 'IPC') return false;
      if (sourceFilter === 'MANUAL' && item.kind !== 'MANUAL') return false;

      if (statusFilter === 'UNPAID' && item.isPaid) return false;
      if (
        statusFilter === 'READY' &&
        (item.isPaid ||
          (item.kind === 'BILLING' && !item.isReadyBilling) ||
          (item.kind === 'IPC' && !item.isReadyBilling))
      ) {
        return false;
      }
      if (statusFilter === 'OVERDUE' && !item.isOverdue) return false;
      if (
        statusFilter === 'DEFERRED_IN' &&
        !(item.deferredFromMonth && item.deferredFromMonth !== selectedMonth)
      ) {
        return false;
      }
      if (statusFilter === 'PAID' && !item.isPaid) return false;

      if (q) {
        const hit =
          item.title.toLowerCase().includes(q) ||
          item.docNo.toLowerCase().includes(q) ||
          item.payee.toLowerCase().includes(q) ||
          item.categoryLabel.toLowerCase().includes(q) ||
          item.deferReason.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [periodItems, sourceFilter, statusFilter, search, selectedMonth]);

  // Unified Comparative Category x Month Matrix data (Tab 2): Billed/Scheduled vs DO Accrual Cost
  const matrixData = useMemo(() => {
    const effectiveYear = availableYears.includes(matrixYear)
      ? matrixYear
      : availableYears[0] || today.slice(0, 4);
    const months =
      matrixColumnMode === 'FULL_YEAR'
        ? Array.from(
            { length: 12 },
            (_, idx) => `${effectiveYear}-${String(idx + 1).padStart(2, '0')}`
          )
        : [...selectableMonths];

    const getBilledCell = (cat: SummaryCategoryKey, ym: string): number => {
      // Uses amountNet (incl. VAT, before WHT) so 100%-billed DOs reconcile cleanly to 0.00 variance
      return round2(
        allPayableItems
          .filter(
            (item) =>
              item.categoryKey === cat && item.effectiveMonthDate.slice(0, 7) === ym
          )
          .reduce((s, item) => s + item.amountNet, 0)
      );
    };

    const getCashPayableCell = (cat: SummaryCategoryKey, ym: string): number => {
      return round2(
        allPayableItems
          .filter(
            (item) =>
              item.categoryKey === cat && item.effectiveMonthDate.slice(0, 7) === ym
          )
          .reduce((s, item) => s + item.payableNet, 0)
      );
    };

    const getAccrualCell = (cat: SummaryCategoryKey, ym: string): number => {
      if (cat === 'SYS_CONCRETE' || cat === 'SYS_GENERAL' || cat === 'SYS_STONE') {
        const track =
          cat === 'SYS_CONCRETE' ? 'concrete' : cat === 'SYS_GENERAL' ? 'general' : 'stone';
        return round2(
          deliveryOrders
            .filter((d) => d.materialTrack === track && d.deliveryDate.slice(0, 7) === ym)
            .reduce((s, d) => {
              const pre = getDoTotalExclVat(d);
              const bill = billingByDoId.matMap.get(d.id);
              return s + ((bill ? bill.hasVat : true) ? round2(pre * 1.07) : pre);
            }, 0)
        );
      }
      if (cat === 'SYS_FREIGHT') {
        return round2(
          deliveryOrders
            .filter((d) => d.materialTrack === 'stone' && d.deliveryDate.slice(0, 7) === ym)
            .reduce((s, d) => {
              const bill = billingByDoId.frtMap.get(d.id);
              const pre = getDoFreightTotal(d, Boolean(bill?.useActualScaleWeight));
              return s + ((bill ? bill.hasVat : false) ? round2(pre * 1.07) : pre);
            }, 0)
        );
      }
      if (cat === 'SYS_IPC') {
        return round2(
          ipcDocs
            .filter(
              (d) =>
                (d.status === 'APPROVED' || d.status === 'PAID') &&
                (d.ipcDate || d.dueDate).slice(0, 7) === ym
            )
            .reduce((s, d) => s + round2(d.netPayable + d.whtAmount), 0)
        );
      }
      return round2(
        manualExpenses
          .filter((e) => e.category === cat && e.expenseDate.slice(0, 7) === ym)
          .reduce((s, e) => s + e.amountNet, 0)
      );
    };

    const buildRow = (cat: SummaryCategoryKey) => {
      const cells = months.map((ym) => {
        const billed = getBilledCell(cat, ym);
        const accrual = getAccrualCell(cat, ym);
        const cashPayable = getCashPayableCell(cat, ym);
        const diff = round2(accrual - billed);
        return { ym, billed, accrual, cashPayable, diff };
      });
      const totalBilled = round2(cells.reduce((s, c) => s + c.billed, 0));
      const totalAccrual = round2(cells.reduce((s, c) => s + c.accrual, 0));
      const totalCashPayable = round2(cells.reduce((s, c) => s + c.cashPayable, 0));
      const totalDiff = round2(totalAccrual - totalBilled);
      return {
        cat,
        label: SUMMARY_CATEGORY_LABELS[cat],
        isSystem: SYSTEM_CATEGORY_ORDER.includes(cat),
        cells,
        totalBilled,
        totalAccrual,
        totalCashPayable,
        totalDiff,
      };
    };

    const systemRows = SYSTEM_CATEGORY_ORDER.map(buildRow);
    const manualRows = MANUAL_CATEGORY_ORDER.map(buildRow);
    const allRows = [...systemRows, ...manualRows];

    const sumGroup = (rows: typeof allRows) => {
      const byMonth = months.map((_, idx) => {
        const billed = round2(rows.reduce((s, r) => s + r.cells[idx].billed, 0));
        const accrual = round2(rows.reduce((s, r) => s + r.cells[idx].accrual, 0));
        const cashPayable = round2(rows.reduce((s, r) => s + r.cells[idx].cashPayable, 0));
        return { billed, accrual, cashPayable, diff: round2(accrual - billed) };
      });
      const totalBilled = round2(rows.reduce((s, r) => s + r.totalBilled, 0));
      const totalAccrual = round2(rows.reduce((s, r) => s + r.totalAccrual, 0));
      const totalCashPayable = round2(rows.reduce((s, r) => s + r.totalCashPayable, 0));
      return {
        byMonth,
        totalBilled,
        totalAccrual,
        totalCashPayable,
        totalDiff: round2(totalAccrual - totalBilled),
      };
    };

    const systemSub = sumGroup(systemRows);
    const manualSub = sumGroup(manualRows);
    const grand = sumGroup(allRows);

    const deductByMonth = months.map((ym) =>
      round2(
        deductionDocs
          .filter((ded) => ded.deductDate.slice(0, 7) === ym)
          .reduce((s, ded) => s + ded.agreedTotal, 0)
      )
    );
    const totalDeduct = round2(deductByMonth.reduce((s, v) => s + v, 0));

    const otherYearsSummary =
      matrixColumnMode === 'FULL_YEAR'
        ? availableYears
            .filter((y) => y !== effectiveYear)
            .map((y) => {
              const yMonths = Array.from(
                { length: 12 },
                (_, idx) => `${y}-${String(idx + 1).padStart(2, '0')}`
              );
              const cats = [...SYSTEM_CATEGORY_ORDER, ...MANUAL_CATEGORY_ORDER];
              const billed = round2(
                cats.reduce(
                  (sum, cat) =>
                    sum + yMonths.reduce((s, ym) => s + getBilledCell(cat, ym), 0),
                  0
                )
              );
              const accrual = round2(
                cats.reduce(
                  (sum, cat) =>
                    sum + yMonths.reduce((s, ym) => s + getAccrualCell(cat, ym), 0),
                  0
                )
              );
              return { year: y, billed, accrual };
            })
            .filter((x) => x.billed > 0 || x.accrual > 0)
        : [];

    return {
      effectiveYear,
      months,
      systemRows,
      manualRows,
      systemSub,
      manualSub,
      grand,
      deductByMonth,
      totalDeduct,
      otherYearsSummary,
    };
  }, [
    matrixColumnMode,
    matrixYear,
    availableYears,
    today,
    selectableMonths,
    allPayableItems,
    deliveryOrders,
    billingByDoId,
    ipcDocs,
    manualExpenses,
    deductionDocs,
  ]);

  const handleExportCsv = () => {
    const header = [
      'หมวดค่าใช้จ่าย',
      ...matrixData.months.flatMap((ym) => [
        `${formatThaiMonth(ym)} (วางบิล/ต้องจ่าย)`,
        `${formatThaiMonth(ym)} (ต้นทุน DO/เกิดจริง)`,
      ]),
      'รวมวางบิล/ต้องจ่าย',
      'รวมต้นทุน DO/เกิดจริง',
      'ส่วนต่าง (ค้างวางบิล/รอบิล)',
    ];

    const toCsvRow = (
      label: string,
      cells: Array<{ billed: number; accrual: number }>,
      totBilled: number,
      totAccrual: number,
      totDiff: number
    ) => [
      label,
      ...cells.flatMap((c) => [c.billed.toFixed(2), c.accrual.toFixed(2)]),
      totBilled.toFixed(2),
      totAccrual.toFixed(2),
      totDiff.toFixed(2),
    ];

    const csvRows = [
      ...matrixData.systemRows.map((r) =>
        toCsvRow(r.label, r.cells, r.totalBilled, r.totalAccrual, r.totalDiff)
      ),
      toCsvRow(
        'รวมย่อยในระบบ (VR/FRT vs DO)',
        matrixData.systemSub.byMonth,
        matrixData.systemSub.totalBilled,
        matrixData.systemSub.totalAccrual,
        matrixData.systemSub.totalDiff
      ),
      ...matrixData.manualRows.map((r) =>
        toCsvRow(r.label, r.cells, r.totalBilled, r.totalAccrual, r.totalDiff)
      ),
      toCsvRow(
        'รวมย่อยค่าใช้จ่ายเพิ่มเติม',
        matrixData.manualSub.byMonth,
        matrixData.manualSub.totalBilled,
        matrixData.manualSub.totalAccrual,
        matrixData.manualSub.totalDiff
      ),
      toCsvRow(
        'รวมทั้งหมดทุกหมวด',
        matrixData.grand.byMonth,
        matrixData.grand.totalBilled,
        matrixData.grand.totalAccrual,
        matrixData.grand.totalDiff
      ),
    ];

    const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const csv =
      '\uFEFF' + [header, ...csvRows].map((r) => r.map(escapeCsv).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `monthly-cost-vs-billed-${project.code}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Defer modal actions
  const openDeferModal = (row: PayableRow) => {
    if (isReadOnly || row.isPaid) return;
    setDeferTarget(row);
    setDeferDateInput(addMonthsToIso(row.scheduledPayDate, 1));
    setDeferReasonInput(row.deferReason || DEFER_REASON_PRESETS[0]);
  };

  const handleConfirmDefer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deferTarget || !deferDateInput || isReadOnly) return;
    if (deferTarget.kind === 'BILLING' && deferTarget.billingDoc) {
      onDeferBillingDoc(deferTarget.billingDoc.id, deferDateInput, deferReasonInput);
    } else if (deferTarget.kind === 'IPC' && deferTarget.ipcDoc && onDeferIpcDoc) {
      onDeferIpcDoc(deferTarget.ipcDoc.id, deferDateInput, deferReasonInput);
    } else if (deferTarget.kind === 'MANUAL' && deferTarget.manualEntry) {
      onDeferManualExpense(deferTarget.manualEntry.id, deferDateInput, deferReasonInput);
    }
    setDeferTarget(null);
  };

  // Manual modal helpers
  const openCreateModal = () => {
    setEditingId(null);
    const defaultDay =
      selectedMonth !== 'ALL' && selectedMonth !== today.slice(0, 7)
        ? `${selectedMonth}-15`
        : today;
    setExpenseDate(defaultDay);
    setDueDateInput(defaultDay);
    setCategory('LABOR');
    setDescription('');
    setPayee('');
    setRefDocNo('');
    setHasVat(true);
    setAmountExclVatInput('');
    setWhtRate(0);
    setPaymentStatus('ค้างจ่าย');
    setPaidDate(defaultDay);
    setAttachmentDataUrl(undefined);
    setAttachmentName(undefined);
    setNotes('');
    setShowManualModal(true);
  };

  const openEditModal = (entry: MonthlyExpenseEntry) => {
    setEditingId(entry.id);
    setExpenseDate(entry.expenseDate);
    setDueDateInput(entry.dueDate || entry.expenseDate);
    setCategory(entry.category);
    setDescription(entry.description);
    setPayee(entry.payee);
    setRefDocNo(entry.refDocNo);
    setHasVat(entry.hasVat);
    setAmountExclVatInput(String(entry.amountExclVat));
    setWhtRate(entry.whtRate);
    setPaymentStatus(entry.paymentStatus);
    setPaidDate(entry.paidDate || entry.expenseDate);
    setAttachmentDataUrl(entry.attachmentDataUrl);
    setAttachmentName(entry.attachmentName);
    setNotes(entry.notes);
    setShowManualModal(true);
  };

  const selectedPayeePartner = useMemo(
    () => findPartnerByName(partners, payee),
    [partners, payee]
  );

  const manualTaxCompliance = useMemo(
    () =>
      payee.trim()
        ? getPartnerTaxComplianceIssues(selectedPayeePartner, {
            hasVat,
            whtRate,
          })
        : { errors: [], warnings: [] },
    [payee, selectedPayeePartner, hasVat, whtRate]
  );

  const handleSelectPayee = (nextName: string) => {
    setPayee(nextName);
    if (!editingId) {
      const matched = findPartnerByName(partners, nextName);
      if (matched?.isVatRegistered === false) {
        setHasVat(false);
      } else if (matched?.isVatRegistered === true) {
        setHasVat(true);
      }
      if (
        matched?.defaultWhtRate === 0 ||
        matched?.defaultWhtRate === 1 ||
        matched?.defaultWhtRate === 3 ||
        matched?.defaultWhtRate === 5
      ) {
        setWhtRate(matched.defaultWhtRate);
      }
    }
  };

  const formPreVat = round2(Number(amountExclVatInput) || 0);
  const formVat = hasVat ? round2(formPreVat * 0.07) : 0;
  const formNet = round2(formPreVat + formVat);
  const formWht = whtRate > 0 ? round2((formPreVat * whtRate) / 100) : 0;
  const formPayable = round2(Math.max(0, formNet - formWht));

  const handleSubmitManualModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    if (!description.trim() || formPreVat <= 0) return;

    const payload: Omit<MonthlyExpenseEntry, 'id' | 'createdAt'> = {
      projectId: project.id,
      expenseDate,
      dueDate: dueDateInput || expenseDate,
      category,
      description: description.trim(),
      payee: payee.trim(),
      refDocNo: refDocNo.trim(),
      hasVat,
      amountExclVat: formPreVat,
      vatAmount: formVat,
      whtRate,
      whtAmount: formWht,
      amountNet: formNet,
      payableNet: formPayable,
      paymentStatus,
      paidDate: paymentStatus === 'จ่ายแล้ว' ? paidDate || expenseDate : '',
      attachmentDataUrl,
      attachmentName,
      notes: notes.trim(),
    };

    if (editingId) {
      onUpdateExpense(editingId, payload);
    } else {
      onAddExpense(payload);
    }
    const targetYm = (paymentStatus === 'จ่ายแล้ว' ? paidDate || expenseDate : dueDateInput || expenseDate).slice(
      0,
      7
    );
    if (selectedMonth !== 'ALL' && targetYm && targetYm !== selectedMonth) {
      setSelectedMonth(targetYm);
    }
    setShowManualModal(false);
  };

  return (
    <div className="space-y-4">
      {/* Top Bar: Tabs + Month Navigation + Add Manual Expense */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Primary Module Tabs */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('PAYABLES')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold whitespace-nowrap ${
                activeTab === 'PAYABLES'
                  ? 'bg-white text-blue-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>รายการต้องจ่ายเดือนนี้</span>
              {kpis.unpaidCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono bg-blue-100 text-blue-800 rounded">
                  {kpis.unpaidCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('MATRIX')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold whitespace-nowrap ${
                activeTab === 'MATRIX'
                  ? 'bg-white text-blue-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>สรุปรายหมวด × เดือน</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('UNBILLED')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold whitespace-nowrap ${
                activeTab === 'UNBILLED'
                  ? 'bg-white text-amber-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              <span>DO รอร้านวางบิล ({unbilledWatchlist.length})</span>
            </button>
          </div>

          <span className="hidden sm:inline-block h-5 w-px bg-slate-200" />

          {/* Month Selector with Prev / Next */}
          <div className="flex items-center gap-1 text-xs">
            <button
              type="button"
              title="เดือนก่อนหน้า"
              onClick={() =>
                setSelectedMonth((prev) =>
                  prev === 'ALL' ? defaultMonth : shiftMonth(prev, -1)
                )
              }
              className="p-1.5 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg text-slate-600"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <div className="relative flex items-center">
              <Calendar className="w-3.5 h-3.5 text-blue-700 absolute left-2.5 pointer-events-none" />
              <select
                aria-label="เลือกงวดเดือนที่ต้องจ่าย"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="h-8 pl-8 pr-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900"
              >
                <option value="ALL">ทุกเดือนรวมกัน</option>
                {selectableMonths.map((ym) => (
                  <option key={ym} value={ym}>
                    แผนจ่าย {formatThaiMonthLong(ym)}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              title="เดือนถัดไป"
              onClick={() =>
                setSelectedMonth((prev) =>
                  prev === 'ALL' ? shiftMonth(defaultMonth, 1) : shiftMonth(prev, 1)
                )
              }
              className="p-1.5 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg text-slate-600"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <input
              type="month"
              aria-label="เลือกเดือนปฏิทิน"
              value={selectedMonth === 'ALL' ? '' : selectedMonth}
              onChange={(e) => {
                if (e.target.value) setSelectedMonth(e.target.value);
              }}
              className="h-8 px-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-700 font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isReadOnly && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>เพิ่มรายการจ่ายประจำเดือน</span>
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: Monthly Payment Schedule & Deferral */}
      {activeTab === 'PAYABLES' && (
        <>
          {/* 4-Card Payment Plan KPI Strip (NO Unbilled DO mixed in!) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
            {/* Card 1: Unpaid To Pay in Month */}
            <div className="bg-white border border-blue-200 rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between text-blue-900 font-medium">
                <span>
                  ยอดต้องเตรียมจ่าย (
                  {selectedMonth === 'ALL' ? 'ทุกเดือน' : formatThaiMonthLong(selectedMonth)})
                </span>
                <Wallet className="w-4 h-4 text-blue-700" />
              </div>
              <div className="text-xl font-mono font-semibold text-slate-900 tabular-nums">
                {formatCurrency(kpis.unpaidTotal, true)}
              </div>
              <div className="text-[11px] text-slate-600 space-y-0.5">
                <div>
                  พร้อมจ่ายทันที:{' '}
                  <strong className="font-mono text-blue-800">
                    {formatCurrency(kpis.unpaidReadyTotal)}
                  </strong>{' '}
                  ({kpis.unpaidReadyCount} รายการ)
                </div>
                {kpis.unpaidDraftCount > 0 && (
                  <div className="text-amber-700">
                    รอยืนยัน / รอลง RR / แจ้งแก้ไข: {formatCurrency(kpis.unpaidDraftTotal)} ({kpis.unpaidDraftCount}{' '}
                    ชุด)
                  </div>
                )}
                {kpis.overdueCount > 0 && (
                  <div className="text-rose-700 font-semibold">
                    เกินกำหนดดิวแล้ว: {formatCurrency(kpis.overdueTotal)} ({kpis.overdueCount} รายการ)
                  </div>
                )}
              </div>
            </div>

            {/* Card 2: Paid in Month */}
            <div className="bg-white border border-emerald-200 rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between text-emerald-800 font-medium">
                <span>จ่ายออกไปแล้วในเดือนนี้</span>
                <Banknote className="w-4 h-4 text-emerald-700" />
              </div>
              <div className="text-xl font-mono font-semibold text-emerald-900 tabular-nums">
                {formatCurrency(kpis.paidTotal, true)}
              </div>
              <div className="text-[11px] text-emerald-800 space-y-0.5">
                <div>จ่ายแล้ว {kpis.paidCount} รายการ (RR + จ่ายเพิ่มเติม)</div>
                <div>
                  รวมยอดแผนจ่ายเดือนนี้ทั้งหมด:{' '}
                  <span className="font-mono">{formatCurrency(kpis.totalScheduledInMonth)}</span>
                </div>
              </div>
            </div>

            {/* Card 3: Deferred Out / Deferred In */}
            <div className="bg-white border border-amber-200 rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between text-amber-900 font-medium">
                <span>รายการเลื่อนจ่ายข้ามเดือน</span>
                <CalendarClock className="w-4 h-4 text-amber-700" />
              </div>
              <div className="text-xl font-mono font-semibold text-amber-900 tabular-nums">
                {formatCurrency(kpis.deferredOutTotal, true)}
              </div>
              <div className="text-[11px] text-slate-600 space-y-0.5">
                <div>
                  เลื่อนออกจากเดือนนี้ไปเดือนอื่น:{' '}
                  <strong className="text-amber-800">{kpis.deferredOutCount} รายการ</strong>
                </div>
                <div>
                  รับยกยอดเลื่อนมาจากเดือนก่อน:{' '}
                  <strong className="font-mono text-slate-900">
                    {formatCurrency(kpis.deferredInTotal)}
                  </strong>{' '}
                  ({kpis.deferredInCount} รายการ)
                </div>
              </div>
            </div>

            {/* Card 4: Unbilled DO Watchlist (Separated!) */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between text-slate-700 font-medium">
                <span>DO รอร้านวางบิล (ยังไม่นับจ่าย)</span>
                <AlertTriangle className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-xl font-mono font-semibold text-slate-700 tabular-nums">
                {unbilledSummary.allCount}{' '}
                <span className="text-xs font-sans font-normal text-slate-500">รายการ</span>
              </div>
              <div className="text-[11px] text-slate-500 space-y-0.5">
                <div>
                  มูลค่าประมาณการรอวางบิล ~{formatCurrency(unbilledSummary.allEstNet)}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('UNBILLED')}
                  className="inline-flex items-center gap-1 text-blue-700 font-medium hover:underline"
                >
                  <span>เปิดดูรายการ DO ที่ยังไม่วางบิล</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>

          {/* Main Payment Schedule Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
            <div className="px-4 py-3 border-b border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    รายการที่ต้องจ่ายประจำเดือน{' '}
                    {selectedMonth === 'ALL' ? '(ทุกเดือน)' : formatThaiMonthLong(selectedMonth)}{' '}
                    ({filteredPeriodItems.length})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    รวมเฉพาะใบวางบิลที่รับเข้าระบบแล้ว (VR/FRT) และค่าใช้จ่ายประจำเดือน (ค่าแรง/น้ำมัน/เช่า ฯลฯ) — สามารถเลื่อนกำหนดจ่ายข้ามเดือนได้
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="กรองแหล่งที่มา"
                    value={sourceFilter}
                    onChange={(e) => setSourceFilter(e.target.value as PayableSourceFilter)}
                    className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
                  >
                    <option value="ALL">ทุกแหล่ง (VR/FRT + นอกระบบ)</option>
                    <option value="SYSTEM">เฉพาะบิลวางหนี้ (VR / FRT)</option>
                    <option value="MANUAL">เฉพาะค่าใช้จ่ายที่เพิ่มเอง</option>
                  </select>

                  <div className="relative w-60">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="ค้นหาเลขใบวางบิลค่าวัสดุ (VR), คู่ค้า หรือเหตุผล..."
                      className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Status Filter Pills */}
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                {(
                  [
                    { id: 'ALL', label: `ทั้งหมด (${periodItems.length})` },
                    { id: 'UNPAID', label: `ต้องจ่าย/ค้างจ่าย (${kpis.unpaidCount})` },
                    { id: 'READY', label: `พร้อมจ่าย (${kpis.unpaidReadyCount})` },
                    { id: 'OVERDUE', label: `เกินกำหนดดิว (${kpis.overdueCount})` },
                    { id: 'DEFERRED_IN', label: `รับเลื่อนมาจากเดือนก่อน (${kpis.deferredInCount})` },
                    { id: 'PAID', label: `จ่ายแล้ว (${kpis.paidCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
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

            {filteredPeriodItems.length === 0 ? (
              <div className="p-10 text-center text-slate-500">
                ไม่มีรายการที่ต้องจ่ายในเดือน/เงื่อนไขที่เลือก
              </div>
            ) : (
              <div className="overflow-x-auto ledger-scroll">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">กำหนดจ่าย</th>
                      <th className="px-3.5 py-2.5 font-semibold">ประเภท / เอกสาร</th>
                      <th className="px-3.5 py-2.5 font-semibold">รายละเอียด / ผู้รับเงิน</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">
                        ยอดจ่ายสุทธิ
                      </th>
                      <th className="px-3.5 py-2.5 font-semibold">สถานะ</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">จัดการ / เลื่อนจ่าย</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredPeriodItems.map((row) => (
                      <tr
                        key={row.id}
                        className={
                          row.isOverdue
                            ? 'bg-rose-50/40 hover:bg-rose-50/70'
                            : row.isPaid
                            ? 'bg-slate-50/40 hover:bg-slate-50'
                            : 'hover:bg-slate-50'
                        }
                      >
                        {/* Scheduled Date & Defer Info */}
                        <td className="px-3.5 py-2.5 whitespace-nowrap align-top">
                          <div
                            className={`font-mono font-semibold ${
                              row.isOverdue
                                ? 'text-rose-700'
                                : row.isPaid
                                ? 'text-emerald-800'
                                : 'text-slate-900'
                            }`}
                          >
                            {formatThaiDate(row.effectiveMonthDate)}
                          </div>
                          {row.isPaid ? (
                            <div className="text-[10px] text-emerald-700">วันที่จ่ายจริง</div>
                          ) : row.isDeferred ? (
                            <div className="mt-0.5 space-y-0.5">
                              <span className="inline-block px-1.5 py-0.5 text-[10px] font-medium bg-amber-100 text-amber-900 rounded">
                                เลื่อนจาก {formatThaiDate(row.originalDueDate)}
                                {row.deferCount > 1 ? ` (ครั้งที่ ${row.deferCount})` : ''}
                              </span>
                            </div>
                          ) : (
                            <div className="text-[10px] text-slate-500">ครบกำหนดตามบิล</div>
                          )}
                        </td>

                        {/* Category & Document Badge */}
                        <td className="px-3.5 py-2.5 whitespace-nowrap align-top">
                          <div className="font-medium text-slate-900">{row.categoryLabel}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {row.billingDoc ? (
                              <DocRefBadge
                                kind="billing"
                                docNo={row.billingDoc.docNo}
                                docId={row.billingDoc.id}
                              />
                            ) : row.ipcDoc ? (
                              <DocRefBadge
                                kind="ipc"
                                docNo={row.ipcDoc.docNo}
                                docId={row.ipcDoc.id}
                              />
                            ) : (
                              <span className="font-mono text-[11px] text-slate-600">
                                {row.docNo}
                              </span>
                            )}
                            {row.manualEntry?.attachmentDataUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewAttachment({
                                    title: row.title,
                                    dataUrl: row.manualEntry!.attachmentDataUrl!,
                                    fileName: row.manualEntry!.attachmentName,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100"
                              >
                                <FileImage className="w-2.5 h-2.5" />
                                <span>บิลแนบ</span>
                              </button>
                            )}
                          </div>
                        </td>

                        {/* Description / Payee / Defer Reason */}
                        <td className="px-3.5 py-2.5 align-top">
                          <div className="font-medium text-slate-900">{row.payee}</div>
                          <div className="text-[11px] text-slate-600">{row.title}</div>
                          <div className="text-[10px] text-slate-500">{row.subInfo}</div>
                          {row.deferReason && (
                            <div className="mt-1 text-[11px] text-amber-800 bg-amber-50 border border-amber-200/80 rounded px-2 py-0.5 inline-block">
                              เหตุผลเลื่อน: {row.deferReason}
                            </div>
                          )}
                        </td>

                        {/* Net Payable */}
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap align-top">
                          <div className="font-semibold text-slate-900">
                            {formatCurrency(row.payableNet)}
                          </div>
                          {row.whtAmount > 0 && (
                            <div className="text-[10px] text-slate-500">
                              (หัก WHT -{formatCurrency(row.whtAmount)})
                            </div>
                          )}
                        </td>

                        {/* Status */}
                        <td className="px-3.5 py-2.5 whitespace-nowrap align-top">
                            {row.isPaid ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200">
                                <CheckCircle2 className="w-3 h-3" />
                                {row.billingDoc?.rrNo
                                  ? `จ่ายแล้ว (${row.billingDoc.rrNo})`
                                  : row.ipcDoc?.rrNo
                                  ? `จ่ายแล้ว (${row.ipcDoc.rrNo})`
                                  : 'จ่ายแล้ว'}
                              </span>
                            ) : row.billingStatus === 'แจ้งแก้ไข' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-50 text-rose-800 border border-rose-200">
                                <AlertTriangle className="w-3 h-3" />
                                แจ้งแก้ไข (รอลง RR ใหม่)
                              </span>
                            ) : row.billingStatus === 'รอตรวจ (มี RR)' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-50 text-indigo-800 border border-indigo-200">
                                <Clock className="w-3 h-3" />
                                รอตรวจ ({row.billingDoc?.rrNo || 'มี RR'})
                              </span>
                            ) : row.isDraftBilling ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                                <Clock className="w-3 h-3" />
                                แบบร่าง (รอ RR)
                              </span>
                            ) : row.isOverdue ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-50 text-rose-800 border border-rose-200">
                                <AlertTriangle className="w-3 h-3" />
                                เกินกำหนดดิว
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-800 border border-blue-200">
                                <Clock className="w-3 h-3" />
                                {row.kind === 'BILLING'
                                  ? 'พร้อมจ่าย (ยืนยันแล้ว)'
                                  : row.kind === 'IPC'
                                  ? 'อนุมัติพร้อมจ่าย (IPC)'
                                  : 'รอจ่ายตามกำหนด'}
                              </span>
                            )}
                          </td>

                          {/* Actions: Defer / Reset / Pay / Edit */}
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap align-top">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {!row.isPaid && !isReadOnly && (
                                <button
                                  type="button"
                                  onClick={() => openDeferModal(row)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-md"
                                >
                                  <CalendarClock className="w-3 h-3" />
                                  <span>เลื่อนจ่าย</span>
                                </button>
                              )}

                              {!row.isPaid && row.isDeferred && !isReadOnly && (
                                <button
                                  type="button"
                                  title="กลับไปใช้วันครบกำหนดเดิม"
                                  onClick={() => {
                                    if (row.kind === 'BILLING' && row.billingDoc) {
                                      onResetBillingDefer(row.billingDoc.id);
                                    } else if (row.kind === 'IPC' && row.ipcDoc && onResetIpcDefer) {
                                      onResetIpcDefer(row.ipcDoc.id);
                                    } else if (row.kind === 'MANUAL' && row.manualEntry) {
                                      onResetManualDefer(row.manualEntry.id);
                                    }
                                  }}
                                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 rounded-md"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                </button>
                              )}

                              {row.kind === 'IPC' && row.ipcDoc && !row.isPaid && onGoToFinance && (() => {
                                const link = crossLinks[`ipc:${row.ipcDoc!.id}`];
                                return (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onGoToFinance({
                                        handoffId: `ipc:${row.ipcDoc!.id}`,
                                        dbmId: link?.dbmId,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                                  >
                                    <Banknote className="w-3 h-3" />
                                    <span>{link ? `เปิด ${link.dbmNo}` : 'ไปสร้าง DBM'}</span>
                                  </button>
                                );
                              })()}

                              {row.kind === 'BILLING' && row.billingDoc && (
                                <>
                                  {!row.isPaid && row.isReadyBilling && onGoToFinance && (() => {
                                    const link = crossLinks[`billing:${row.billingDoc!.id}`];
                                    return (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onGoToFinance({
                                            handoffId: `billing:${row.billingDoc!.id}`,
                                            dbmId: link?.dbmId,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                                      >
                                        <Banknote className="w-3 h-3" />
                                        <span>{link ? `เปิด ${link.dbmNo}` : 'ไปสร้าง DBM'}</span>
                                      </button>
                                    );
                                  })()}
                                  {!row.isPaid && !row.isReadyBilling && onOpenBillingDoc && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenBillingDoc(row.billingDoc!)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                      <span>เปิดตรวจ VR/FRT</span>
                                    </button>
                                  )}
                                </>
                              )}

                            {row.kind === 'MANUAL' && row.manualEntry && !isReadOnly && (
                              <>
                                {!row.isPaid && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMarkPaidTarget(row.manualEntry!);
                                      setMarkPaidDateInput(today);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>บันทึกจ่าย</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditModal(row.manualEntry!)}
                                  title="แก้ไขรายการ"
                                  className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-md"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {role === 'admin' && (
                                  <button
                                    type="button"
                                    onClick={() => onDeleteExpense(row.manualEntry!.id)}
                                    title="ลบรายการ"
                                    className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Deferred-Out History Section for Selected Month */}
          {deferredOutItems.length > 0 && (
            <div className="bg-amber-50/60 border border-amber-200 rounded-xl overflow-hidden text-xs">
              <div className="px-4 py-2.5 border-b border-amber-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-amber-950">
                  <CalendarClock className="w-4 h-4 text-amber-700" />
                  <span>
                    รายการที่เดิมดิวเดือน {formatThaiMonthLong(selectedMonth)} แต่ถูกเลื่อนจ่ายไปเดือนอื่นแล้ว ({deferredOutItems.length})
                  </span>
                </div>
                <span className="font-mono font-semibold text-amber-900">
                  รวม {formatCurrency(kpis.deferredOutTotal, true)}
                </span>
              </div>
              <div className="divide-y divide-amber-200/70">
                {deferredOutItems.map((item) => (
                  <div
                    key={`out-${item.id}`}
                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900">
                        {item.payee} · <span className="text-slate-700">{item.title}</span>
                      </div>
                      <div className="text-[11px] text-amber-900">
                        ดิวเดิม {formatThaiDate(item.originalDueDate)} →{' '}
                        <strong>เลื่อนไปจ่าย {formatThaiDate(item.scheduledPayDate)}</strong>
                        {item.deferReason ? ` · เหตุผล: ${item.deferReason}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900">
                        {formatCurrency(item.payableNet, true)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedMonth(item.scheduledPayDate.slice(0, 7))}
                        className="px-2 py-1 text-[11px] font-medium text-blue-700 bg-white border border-blue-200 rounded hover:bg-blue-50"
                      >
                        ไปดูเดือน {formatThaiMonth(item.scheduledPayDate.slice(0, 7))}
                      </button>
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => {
                            if (item.kind === 'BILLING' && item.billingDoc) {
                              onResetBillingDefer(item.billingDoc.id);
                            } else if (item.kind === 'IPC' && item.ipcDoc && onResetIpcDefer) {
                              onResetIpcDefer(item.ipcDoc.id);
                            } else if (item.kind === 'MANUAL' && item.manualEntry) {
                              onResetManualDefer(item.manualEntry.id);
                            }
                          }}
                          className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                        >
                          ดึงกลับเดือนนี้
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 2: Unified Comparative Matrix (Billed/Payable vs Total DO Cost in ONE Table) */}
      {activeTab === 'MATRIX' &&
        (() => {
          const isFullYear = matrixColumnMode === 'FULL_YEAR';
          const renderMatrixPanel = (fullscreen: boolean) => {
            const catCellClass = isFullYear
              ? fullscreen
                ? 'px-2.5 py-2 text-[11px] truncate'
                : 'px-2 py-1.5 text-[10.5px] truncate'
              : 'px-3.5 py-2 text-xs';
            const numCellClass = isFullYear
              ? fullscreen
                ? 'px-1.5 py-2 text-right tabular-nums text-[10.5px] xl:text-[11px] leading-tight align-top'
                : 'px-1 py-1.5 text-right tabular-nums text-[9.5px] xl:text-[10px] leading-tight tracking-tight align-top'
              : 'px-3 py-2 text-right font-mono tabular-nums text-xs align-top';
            const sublineClass = isFullYear
              ? fullscreen
                ? 'text-[9px] leading-tight truncate'
                : 'text-[8.5px] leading-tight truncate'
              : 'text-[10px]';
            const totalCellClass = isFullYear
              ? fullscreen
                ? 'px-1.5 py-2 text-right tabular-nums font-semibold text-[11px] leading-tight whitespace-nowrap'
                : 'px-1 py-1.5 text-right tabular-nums font-semibold text-[10px] xl:text-[10.5px] leading-tight tracking-tight whitespace-nowrap'
              : 'px-3.5 py-2 text-right font-mono tabular-nums font-semibold text-xs whitespace-nowrap';

            return (
              <div
                className={`bg-white border border-slate-200 rounded-xl overflow-hidden text-xs ${
                  fullscreen ? 'flex flex-col h-full shadow-2xl' : ''
                }`}
              >
                <div className="px-3.5 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 shrink-0">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900">
                      ตารางสรุปรายหมวด × เดือน: เทียบยอดวางบิล/ต้องจ่ายจริง vs ต้นทุน DO ทั้งหมด
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      เปรียบเทียบในตารางเดียว (ยอดรวม VAT ก่อนหัก WHT เพื่อให้ชนยอด DO ได้ตรง) — ส่วนต่างฝั่งขวาคือต้นทุน DO ที่ร้านค้ายังไม่วางบิล VR/FRT
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {/* 12-Month Full Year vs Active Months Toggle */}
                    <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg text-[11px]">
                      <button
                        type="button"
                        onClick={() => setMatrixColumnMode('FULL_YEAR')}
                        className={`px-2 py-1 rounded-md font-medium whitespace-nowrap ${
                          isFullYear
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        ครบ 12 เดือน (รายปี)
                      </button>
                      <button
                        type="button"
                        onClick={() => setMatrixColumnMode('ACTIVE_ONLY')}
                        className={`px-2 py-1 rounded-md font-medium whitespace-nowrap ${
                          !isFullYear
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        เฉพาะเดือนที่มีข้อมูล ({selectableMonths.length})
                      </button>
                    </div>

                    {isFullYear && (
                      <select
                        aria-label="เลือกปี พ.ศ. สำหรับตาราง 12 เดือน"
                        value={matrixData.effectiveYear}
                        onChange={(e) => setMatrixYear(e.target.value)}
                        className="h-7.5 px-2 text-xs font-mono font-medium bg-white border border-slate-300 rounded-lg text-slate-800"
                      >
                        {availableYears.map((y) => (
                          <option key={y} value={y}>
                            ปี {Number(y) + 543}
                          </option>
                        ))}
                      </select>
                    )}

                    <label className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer select-none whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={showMonthlyDoSubline}
                        onChange={(e) => setShowMonthlyDoSubline(e.target.checked)}
                        className="rounded border-slate-300 text-blue-700"
                      />
                      <span>เทียบ DO</span>
                    </label>

                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="inline-flex items-center gap-1.5 h-7.5 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-500" />
                      <span>ส่งออก CSV</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsMatrixFullscreen(!fullscreen)}
                      title={
                        fullscreen
                          ? 'ย่อกลับสู่มุมมองปกติ (Esc)'
                          : 'ขยายตารางเต็มหน้าจอเพื่อดูตัวเลข 12 เดือนให้ชัดเจน'
                      }
                      className={`inline-flex items-center gap-1.5 h-7.5 px-2.5 text-xs font-medium rounded-lg whitespace-nowrap border ${
                        fullscreen
                          ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                          : 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                      }`}
                    >
                      {fullscreen ? (
                        <>
                          <Minimize2 className="w-3.5 h-3.5" />
                          <span>ย่อกลับ (Esc)</span>
                        </>
                      ) : (
                        <>
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>ขยายเต็มจอ</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {matrixData.otherYearsSummary.length > 0 && (
                  <div className="px-3.5 py-1.5 bg-amber-50/70 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-950 shrink-0">
                    <span>
                      หมายเหตุ: ตารางแสดงเฉพาะปี {Number(matrixData.effectiveYear) + 543} — พบรายการในปีอื่นด้วย:
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {matrixData.otherYearsSummary.map((o) => (
                        <button
                          key={o.year}
                          type="button"
                          onClick={() => setMatrixYear(o.year)}
                          className="px-2 py-0.5 bg-white border border-amber-300 rounded font-medium hover:bg-amber-100"
                        >
                          ปี {Number(o.year) + 543}: วางบิล {formatCurrency(o.billed)} / DO{' '}
                          {formatCurrency(o.accrual)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div
                  className={`overflow-x-auto ledger-scroll ${
                    fullscreen ? 'flex-1 overflow-y-auto' : ''
                  }`}
                >
                  <table
                    className={`w-full text-left border-collapse ${
                      isFullYear
                        ? fullscreen
                          ? 'table-fixed min-w-[960px] lg:min-w-0'
                          : 'table-fixed min-w-[1040px] xl:min-w-0'
                        : ''
                    }`}
                  >
                    {isFullYear && (
                      <colgroup>
                        <col style={{ width: '13.5%' }} />
                        {matrixData.months.map((ym) => (
                          <col key={ym} style={{ width: '5.35%' }} />
                        ))}
                        <col style={{ width: '7.5%' }} />
                        <col style={{ width: '7.5%' }} />
                        <col style={{ width: '7.3%' }} />
                      </colgroup>
                    )}
                    <thead className={fullscreen ? 'sticky top-0 z-20' : ''}>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                        <th
                          className={`${
                            isFullYear
                              ? fullscreen
                                ? 'px-2.5 py-2 text-[11px]'
                                : 'px-2 py-2 text-[10.5px]'
                              : 'px-3.5 py-2.5 min-w-[215px]'
                          } font-semibold sticky left-0 bg-slate-50 z-10 border-r border-slate-200 truncate`}
                        >
                          หมวดค่าใช้จ่าย
                        </th>
                        {matrixData.months.map((ym) => {
                          const mIdx = Number(ym.slice(5, 7)) - 1;
                          const shortHeader =
                            isFullYear && THAI_MONTHS_SHORT[mIdx]
                              ? THAI_MONTHS_SHORT[mIdx]
                              : formatThaiMonth(ym);
                          return (
                            <th
                              key={ym}
                              onClick={() => {
                                setSelectedMonth(ym);
                                setActiveTab('PAYABLES');
                                if (fullscreen) setIsMatrixFullscreen(false);
                              }}
                              title={`คลิกเพื่อเปิดดูลีสจ่ายของเดือน ${formatThaiMonthLong(ym)}`}
                              className={`${
                                isFullYear
                                  ? fullscreen
                                    ? 'px-1.5 py-2 text-[11px]'
                                    : 'px-1 py-2 text-[10px]'
                                  : 'px-3 py-2.5 min-w-[115px]'
                              } font-semibold text-right whitespace-nowrap cursor-pointer ${
                                selectedMonth === ym
                                  ? 'bg-blue-50 text-blue-800'
                                  : 'hover:bg-slate-100'
                              }`}
                            >
                              <div>{shortHeader}</div>
                              {showMonthlyDoSubline && (
                                <div
                                  className={`${
                                    isFullYear ? 'text-[8.5px]' : 'text-[9px]'
                                  } font-normal text-slate-500`}
                                >
                                  {isFullYear ? 'บิล/DO' : 'วางบิล / เทียบ DO'}
                                </div>
                              )}
                            </th>
                          );
                        })}
                        <th
                          className={`${
                            isFullYear
                              ? fullscreen
                                ? 'px-1.5 py-2 text-[10.5px]'
                                : 'px-1 py-2 text-[10px]'
                              : 'px-3.5 py-2.5 min-w-[130px]'
                          } font-semibold text-right whitespace-nowrap bg-blue-50/70 text-blue-950 border-l border-slate-300`}
                        >
                          <div className="truncate">
                            {isFullYear ? 'รวมวางบิล' : 'รวมวางบิล / ต้องจ่าย'}
                          </div>
                          <div className="text-[8.5px] font-normal text-blue-700 truncate">
                            {isFullYear
                              ? `VR/FRT (${Number(matrixData.effectiveYear) + 543})`
                              : 'ตามกำหนดบิล VR/FRT'}
                          </div>
                        </th>
                        <th
                          className={`${
                            isFullYear
                              ? fullscreen
                                ? 'px-1.5 py-2 text-[10.5px]'
                                : 'px-1 py-2 text-[10px]'
                              : 'px-3.5 py-2.5 min-w-[130px]'
                          } font-semibold text-right whitespace-nowrap bg-slate-100 text-slate-900`}
                        >
                          <div className="truncate">
                            {isFullYear ? 'ต้นทุน DO' : 'รวมต้นทุน DO / เกิดจริง'}
                          </div>
                          <div className="text-[8.5px] font-normal text-slate-500 truncate">
                            {isFullYear ? 'เกิดจริงทั้งปี' : 'ตามวันที่ส่งของ DO'}
                          </div>
                        </th>
                        <th
                          className={`${
                            isFullYear
                              ? fullscreen
                                ? 'px-1.5 py-2 text-[10.5px]'
                                : 'px-1 py-2 text-[10px]'
                              : 'px-3.5 py-2.5 min-w-[120px]'
                          } font-semibold text-right whitespace-nowrap bg-amber-50/70 text-amber-950`}
                        >
                          <div className="truncate">
                            {isFullYear ? 'ส่วนต่าง' : 'ส่วนต่าง (ค้างวางบิล)'}
                          </div>
                          <div className="text-[8.5px] font-normal text-amber-700 truncate">
                            DO − วางบิล
                          </div>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {/* Group 1: System DO / VR-FRT */}
                      <tr className="bg-slate-50/70">
                        <td
                          colSpan={matrixData.months.length + 4}
                          className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-600"
                        >
                          1. หมวดวัสดุและค่าบรรทุกในระบบ (เปรียบเทียบใบส่งของ DO กับใบวางบิล VR / FRT)
                        </td>
                      </tr>
                      {matrixData.systemRows.map((r) => (
                        <tr key={r.cat} className="hover:bg-slate-50">
                          <td
                            title={r.label}
                            className={`${catCellClass} font-medium text-slate-900 sticky left-0 bg-white border-r border-slate-200`}
                          >
                            {r.label}
                          </td>
                          {r.cells.map((c) => {
                            const hasGap = Math.abs(c.accrual - c.billed) > 0.01;
                            return (
                              <td
                                key={c.ym}
                                title={
                                  c.billed > 0 || c.accrual > 0
                                    ? `${formatThaiMonthLong(c.ym)} | วางบิล: ${formatCurrency(c.billed)} | ต้นทุน DO: ${formatCurrency(c.accrual)}`
                                    : undefined
                                }
                                className={`${numCellClass} ${
                                  selectedMonth === c.ym ? 'bg-blue-50/35' : ''
                                }`}
                              >
                                <div
                                  className={`truncate ${
                                    c.billed > 0 ? 'text-slate-900 font-medium' : 'text-slate-300'
                                  }`}
                                >
                                  {c.billed > 0 ? formatCurrency(c.billed) : '-'}
                                </div>
                                {showMonthlyDoSubline && (c.accrual > 0 || hasGap) && (
                                  <div
                                    className={`${sublineClass} ${
                                      hasGap ? 'text-amber-700' : 'text-slate-400'
                                    }`}
                                  >
                                    {isFullYear ? '' : 'DO '}
                                    {formatCurrency(c.accrual)}
                                  </div>
                                )}
                              </td>
                            );
                          })}
                          <td
                            title={formatCurrency(r.totalBilled)}
                            className={`${totalCellClass} text-blue-900 bg-blue-50/35 border-l border-slate-300`}
                          >
                            {r.totalBilled > 0 ? formatCurrency(r.totalBilled) : '-'}
                          </td>
                          <td
                            title={formatCurrency(r.totalAccrual)}
                            className={`${totalCellClass} text-slate-900 bg-slate-50/80`}
                          >
                            {r.totalAccrual > 0 ? formatCurrency(r.totalAccrual) : '-'}
                          </td>
                          <td
                            title={formatCurrency(r.totalDiff)}
                            className={`${totalCellClass} bg-amber-50/30 ${
                              r.totalDiff > 0.01
                                ? 'text-amber-700'
                                : r.totalDiff < -0.01
                                ? 'text-rose-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            {r.totalAccrual === 0 && r.totalBilled === 0
                              ? '-'
                              : Math.abs(r.totalDiff) <= 0.01
                              ? 'ครบ 0.00'
                              : formatCurrency(r.totalDiff)}
                          </td>
                        </tr>
                      ))}

                      {/* System Subtotal */}
                      <tr className="bg-slate-100/80 font-semibold">
                        <td
                          title="รวมย่อยในระบบ (เปรียบเทียบใบวางบิล VR/FRT กับใบส่งของ DO)"
                          className={`${catCellClass} text-slate-900 sticky left-0 bg-slate-100 border-r border-slate-200`}
                        >
                          รวมย่อยในระบบ (ใบวางบิล)
                        </td>
                        {matrixData.systemSub.byMonth.map((c, idx) => (
                          <td
                            key={matrixData.months[idx]}
                            title={
                              c.billed > 0 || c.accrual > 0
                                ? `วางบิล: ${formatCurrency(c.billed)} | DO: ${formatCurrency(c.accrual)}`
                                : undefined
                            }
                            className={numCellClass}
                          >
                            <div className="text-slate-900 truncate">
                              {c.billed > 0 ? formatCurrency(c.billed) : '-'}
                            </div>
                            {showMonthlyDoSubline && c.accrual > 0 && (
                              <div className={`${sublineClass} font-normal text-amber-800`}>
                                {isFullYear ? '' : 'DO '}
                                {formatCurrency(c.accrual)}
                              </div>
                            )}
                          </td>
                        ))}
                        <td className={`${totalCellClass} text-blue-950 bg-blue-100/50 border-l border-slate-300`}>
                          {formatCurrency(matrixData.systemSub.totalBilled)}
                        </td>
                        <td className={`${totalCellClass} text-slate-900 bg-slate-100`}>
                          {formatCurrency(matrixData.systemSub.totalAccrual)}
                        </td>
                        <td className={`${totalCellClass} text-amber-800 bg-amber-100/50`}>
                          {formatCurrency(matrixData.systemSub.totalDiff)}
                        </td>
                      </tr>

                      {/* Group 2: Manual Site Expenses */}
                      <tr className="bg-blue-50/40">
                        <td
                          colSpan={matrixData.months.length + 4}
                          className="px-2.5 py-1.5 text-[11px] font-semibold text-blue-900"
                        >
                          2. ค่าใช้จ่ายประจำเดือนเพิ่มเติม (ค่าแรง, น้ำมัน, เช่าเครื่องจักร, แคมป์ — เทียบวันเอกสาร vs วันนัดจ่าย)
                        </td>
                      </tr>
                      {matrixData.manualRows.map((r) => (
                        <tr key={r.cat} className="hover:bg-slate-50">
                          <td
                            title={r.label}
                            className={`${catCellClass} font-medium text-slate-900 sticky left-0 bg-white border-r border-slate-200`}
                          >
                            {r.label}
                          </td>
                          {r.cells.map((c) => {
                            const hasShift = Math.abs(c.accrual - c.billed) > 0.01;
                            return (
                              <td
                                key={c.ym}
                                title={
                                  c.billed > 0 || c.accrual > 0
                                    ? `${formatThaiMonthLong(c.ym)} | กำหนดจ่าย: ${formatCurrency(c.billed)} | วันเอกสาร: ${formatCurrency(c.accrual)}`
                                    : undefined
                                }
                                className={`${numCellClass} ${
                                  selectedMonth === c.ym ? 'bg-blue-50/35' : ''
                                }`}
                              >
                                <div
                                  className={`truncate ${
                                    c.billed > 0 ? 'text-slate-900 font-medium' : 'text-slate-300'
                                  }`}
                                >
                                  {c.billed > 0 ? formatCurrency(c.billed) : '-'}
                                </div>
                                {showMonthlyDoSubline && hasShift && (
                                  <div className={`${sublineClass} text-slate-500`}>
                                    {isFullYear ? '' : 'เอกสาร '}
                                    {formatCurrency(c.accrual)}
                                  </div>
                                )}
                              </td>
                            );
                          })}
                          <td className={`${totalCellClass} text-blue-900 bg-blue-50/35 border-l border-slate-300`}>
                            {r.totalBilled > 0 ? formatCurrency(r.totalBilled) : '-'}
                          </td>
                          <td className={`${totalCellClass} text-slate-900 bg-slate-50/80`}>
                            {r.totalAccrual > 0 ? formatCurrency(r.totalAccrual) : '-'}
                          </td>
                          <td className={`${totalCellClass} font-medium text-slate-500 bg-amber-50/30`}>
                            {r.totalAccrual === 0 && r.totalBilled === 0
                              ? '-'
                              : Math.abs(r.totalDiff) <= 0.01
                              ? '0.00'
                              : formatCurrency(r.totalDiff)}
                          </td>
                        </tr>
                      ))}

                      {/* Manual Subtotal */}
                      <tr className="bg-blue-50/60 font-semibold">
                        <td
                          title="รวมย่อยค่าใช้จ่ายเพิ่มเติม"
                          className={`${catCellClass} text-blue-950 sticky left-0 bg-blue-50 border-r border-slate-200`}
                        >
                          รวมย่อยเพิ่มเติม
                        </td>
                        {matrixData.manualSub.byMonth.map((c, idx) => (
                          <td key={matrixData.months[idx]} className={numCellClass}>
                            <div className="truncate">
                              {c.billed > 0 ? formatCurrency(c.billed) : '-'}
                            </div>
                          </td>
                        ))}
                        <td className={`${totalCellClass} text-blue-950 bg-blue-100/50 border-l border-slate-300`}>
                          {formatCurrency(matrixData.manualSub.totalBilled)}
                        </td>
                        <td className={`${totalCellClass} text-slate-900 bg-slate-100`}>
                          {formatCurrency(matrixData.manualSub.totalAccrual)}
                        </td>
                        <td className={`${totalCellClass} text-slate-600 bg-amber-100/40`}>
                          {Math.abs(matrixData.manualSub.totalDiff) <= 0.01
                            ? '0.00'
                            : formatCurrency(matrixData.manualSub.totalDiff)}
                        </td>
                      </tr>

                      {/* Bottom Reconciliation Summary Rows (3 Rows in Same Table!) */}
                      <tr className="bg-slate-900 text-white font-semibold border-t-2 border-slate-400">
                        <td
                          title="1. รวมตามยอดวางบิล / กำหนดจ่ายจริง"
                          className={`${catCellClass} sticky left-0 bg-slate-900 border-r border-slate-700`}
                        >
                          1. รวมวางบิล/จ่ายจริง
                        </td>
                        {matrixData.grand.byMonth.map((c, idx) => (
                          <td
                            key={matrixData.months[idx]}
                            title={c.billed > 0 ? formatCurrency(c.billed) : undefined}
                            className={`${numCellClass} align-middle`}
                          >
                            <div className="truncate">
                              {c.billed > 0 ? formatCurrency(c.billed) : '-'}
                            </div>
                          </td>
                        ))}
                        <td className={`${totalCellClass} bg-blue-900 border-l border-slate-700`}>
                          {formatCurrency(matrixData.grand.totalBilled)}
                        </td>
                        <td className={`${totalCellClass} bg-slate-800 text-slate-300`}>-</td>
                        <td className={`${totalCellClass} bg-slate-800 text-slate-300`}>-</td>
                      </tr>

                      <tr className="bg-slate-800 text-slate-100 font-semibold">
                        <td
                          title="2. เทียบ: ต้นทุนเกิดจริงทั้งหมด (DO + หน้างาน)"
                          className={`${catCellClass} sticky left-0 bg-slate-800 border-r border-slate-700`}
                        >
                          2. ต้นทุนเกิดจริง (DO)
                        </td>
                        {matrixData.grand.byMonth.map((c, idx) => (
                          <td
                            key={matrixData.months[idx]}
                            title={c.accrual > 0 ? formatCurrency(c.accrual) : undefined}
                            className={`${numCellClass} align-middle`}
                          >
                            <div className="truncate">
                              {c.accrual > 0 ? formatCurrency(c.accrual) : '-'}
                            </div>
                          </td>
                        ))}
                        <td className={`${totalCellClass} bg-slate-800 border-l border-slate-700 text-slate-400`}>
                          -
                        </td>
                        <td className={`${totalCellClass} bg-slate-700 text-white`}>
                          {formatCurrency(matrixData.grand.totalAccrual)}
                        </td>
                        <td className={`${totalCellClass} bg-amber-900/70 text-amber-200`}>
                          {formatCurrency(matrixData.grand.totalDiff)}
                        </td>
                      </tr>

                      <tr className="bg-amber-50 font-semibold text-amber-950">
                        <td
                          title="3. ส่วนต่าง (DO ค้างวางบิล / ข้ามงวดเลื่อนจ่าย)"
                          className={`${catCellClass} sticky left-0 bg-amber-50 border-r border-amber-200`}
                        >
                          3. ส่วนต่าง (ค้างบิล/เลื่อน)
                        </td>
                        {matrixData.grand.byMonth.map((c, idx) => (
                          <td
                            key={matrixData.months[idx]}
                            title={formatCurrency(c.diff)}
                            className={`${numCellClass} align-middle ${
                              c.diff > 0.01
                                ? 'text-amber-800'
                                : c.diff < -0.01
                                ? 'text-blue-800'
                                : 'text-emerald-700'
                            }`}
                          >
                            <div className="truncate">
                              {Math.abs(c.diff) <= 0.01 ? '0.00' : formatCurrency(c.diff)}
                            </div>
                          </td>
                        ))}
                        <td className={`${totalCellClass} border-l border-amber-200 text-slate-400`}>
                          -
                        </td>
                        <td className={`${totalCellClass} text-slate-400`}>-</td>
                        <td className={`${totalCellClass} text-amber-900 bg-amber-100`}>
                          {formatCurrency(matrixData.grand.totalDiff)}
                        </td>
                      </tr>

                      {matrixData.totalDeduct > 0 && (
                        <tr className="bg-violet-50/60 font-medium text-violet-900">
                          <td
                            title="หมายเหตุ: (-) ยอดหักคืนค่าวัสดุจากผู้รับเหมา (ใบหักผู้รับเหมา DED)"
                            className={`${catCellClass} sticky left-0 bg-violet-50 border-r border-violet-200`}
                          >
                            (-) หักคืนผู้รับเหมา (DED)
                          </td>
                          {matrixData.deductByMonth.map((val, idx) => (
                            <td
                              key={matrixData.months[idx]}
                              title={val > 0 ? `-${formatCurrency(val)}` : undefined}
                              className={numCellClass}
                            >
                              <div className="truncate">
                                {val > 0 ? `-${formatCurrency(val)}` : '-'}
                              </div>
                            </td>
                          ))}
                          <td className={`${totalCellClass} border-l border-violet-200 font-medium`}>
                            -{formatCurrency(matrixData.totalDeduct)}
                          </td>
                          <td className={`${totalCellClass} font-medium`}>
                            -{formatCurrency(matrixData.totalDeduct)}
                          </td>
                          <td className={`${totalCellClass} font-medium`}>-</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          };

          return (
            <>
              {!isMatrixFullscreen && renderMatrixPanel(false)}
              {isMatrixFullscreen && (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="ตารางสรุปรายหมวด 12 เดือน แบบเต็มจอ"
                  className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] p-2 sm:p-4 flex flex-col"
                >
                  {renderMatrixPanel(true)}
                </div>
              )}
            </>
          );
        })()}

      {/* TAB 3: Unbilled DO Watchlist (Separated from Payable List!) */}
      {activeTab === 'UNBILLED' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden text-xs">
          <div className="px-4 py-3 border-b border-slate-200 bg-amber-50/50 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                รายการส่งของ (DO) ที่ร้านค้า / ขนส่งยังไม่วางบิล ({unbilledWatchlist.length} รายการ)
              </h3>
              <p className="text-[11px] text-amber-900">
                รายการเหล่านี้รับของเข้าไซท์แล้ว แต่ยังไม่มีใบวางบิล (ค่าวัสดุ/ค่าบรรทุก) เข้ามา จึง<strong>ยังไม่นับเป็นยอดต้องจ่ายในแผนรายเดือน</strong> จนกว่าบัญชีจะรับวางบิล
              </p>
            </div>
            <div className="text-right font-mono">
              <div className="text-[10px] text-slate-500">มูลค่าประมาณการรวม</div>
              <div className="text-sm font-semibold text-slate-900">
                {formatCurrency(unbilledSummary.allEstNet, true)}
              </div>
            </div>
          </div>

          {unbilledWatchlist.length === 0 ? (
            <div className="p-10 text-center text-emerald-700 font-medium">
              ใบส่งของและค่าบรรทุกทั้งหมดถูกรับวางบิลครบแล้ว
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-3.5 py-2.5 font-semibold">วันที่ส่งของ</th>
                    <th className="px-3.5 py-2.5 font-semibold">ขาที่รอวางบิล</th>
                    <th className="px-3.5 py-2.5 font-semibold">เลขที่ DO</th>
                    <th className="px-3.5 py-2.5 font-semibold">ร้านค้า / ขนส่ง</th>
                    <th className="px-3.5 py-2.5 font-semibold">รายละเอียด</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">ประมาณการ (สุทธิ)</th>
                    <th className="px-3.5 py-2.5 font-semibold text-center">ค้างมาแล้ว</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {unbilledWatchlist.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="px-3.5 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {formatThaiDate(r.deliveryDate)}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        {r.leg === 'FREIGHT' ? (
                          <span
                            title="ยังไม่บันทึกใบวางบิลค่าบรรทุก (FRT)"
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium bg-indigo-50 text-indigo-800 border border-indigo-200 rounded"
                          >
                            <Truck className="w-2.5 h-2.5" /> รอวางบิลค่าบรรทุก
                          </span>
                        ) : (
                          <span
                            title="ยังไม่บันทึกใบวางบิลค่าวัสดุ (VR)"
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded"
                          >
                            <FileCheck2 className="w-2.5 h-2.5" /> รอวางบิลค่าวัสดุ
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono whitespace-nowrap">
                        <DocRefBadge kind="do" docNo={r.receiptNo} docId={r.doId} />
                      </td>
                      <td className="px-3.5 py-2.5 font-medium text-slate-900">{r.party}</td>
                      <td className="px-3.5 py-2.5 text-slate-600">{r.description}</td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(r.estimatedNet)}
                      </td>
                      <td className="px-3.5 py-2.5 text-center font-mono text-slate-600 whitespace-nowrap">
                        {r.ageDays} วัน
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Defer Payment Modal */}
      {deferTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden shadow-2xl text-xs">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">เลื่อนกำหนดจ่ายเงิน</h3>
                <p className="text-[11px] text-slate-500">
                  ระบบจะคงวันครบกำหนดเดิมไว้เป็นประวัติ และย้ายกำหนดนัดจ่ายไปยังวันที่ใหม่
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeferTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmDefer} className="p-5 space-y-4">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <div className="font-semibold text-slate-900">
                  {deferTarget.payee} — {deferTarget.title}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span>
                    ดิวเดิมตามบิล:{' '}
                    <strong className="font-mono text-slate-900">
                      {formatThaiDate(deferTarget.originalDueDate)}
                    </strong>
                    {deferTarget.deferCount > 0 &&
                      ` (เลื่อนมาแล้ว ${deferTarget.deferCount} ครั้ง)`}
                  </span>
                  <span className="font-mono font-semibold text-blue-800">
                    ยอดจ่าย {formatCurrency(deferTarget.payableNet, true)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1.5">
                  เลือกทางลัดเลื่อนกำหนดจ่าย
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    {
                      label: '+7 วัน',
                      val: addDaysIso(deferTarget.scheduledPayDate, 7),
                    },
                    {
                      label: '+15 วัน',
                      val: addDaysIso(deferTarget.scheduledPayDate, 15),
                    },
                    {
                      label: '+1 เดือน',
                      val: addMonthsToIso(deferTarget.scheduledPayDate, 1),
                    },
                    {
                      label: 'วันที่ 5 เดือนหน้า',
                      val: addMonthsToIso(deferTarget.scheduledPayDate, 1, 5),
                    },
                    {
                      label: 'วันที่ 25 เดือนหน้า',
                      val: addMonthsToIso(deferTarget.scheduledPayDate, 1, 25),
                    },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setDeferDateInput(preset.val)}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-medium ${
                        deferDateInput === preset.val
                          ? 'bg-blue-50 border-blue-300 text-blue-800'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  วันนัดจ่ายใหม่ <span className="text-rose-600">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={deferDateInput}
                  onChange={(e) => setDeferDateInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                />
                {deferDateInput && (
                  <p className="mt-1 text-[11px] text-blue-700">
                    รายการนี้จะถูกย้ายไปแสดงในแผนจ่ายของเดือน{' '}
                    <strong>{formatThaiMonthLong(deferDateInput.slice(0, 7))}</strong>
                  </p>
                )}
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  เหตุผลที่ขอเลื่อนจ่าย
                </label>
                <div className="flex flex-wrap gap-1 mb-1.5">
                  {DEFER_REASON_PRESETS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setDeferReasonInput(r)}
                      className="px-2 py-0.5 text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded"
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={deferReasonInput}
                  onChange={(e) => setDeferReasonInput(e.target.value)}
                  placeholder="ระบุเหตุผลการเลื่อนจ่าย (เช่น รอรับเงินงวด / คุยเครดิตกับร้านค้าแล้ว)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setDeferTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg"
                >
                  ยืนยันเลื่อนกำหนดจ่าย
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Mark Manual Expense Paid Modal */}
      {markPaidTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-2xl text-xs">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">บันทึกการจ่ายเงิน</h3>
              <button
                type="button"
                onClick={() => setMarkPaidTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!markPaidDateInput) return;
                onMarkManualExpensePaid(markPaidTarget.id, markPaidDateInput);
                setMarkPaidTarget(null);
              }}
              className="p-5 space-y-4"
            >
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <div className="font-semibold text-slate-900">{markPaidTarget.description}</div>
                <div className="text-[11px] text-slate-600">
                  ผู้รับเงิน: {markPaidTarget.payee || '-'} · ยอดจ่ายสุทธิ{' '}
                  <strong className="font-mono text-emerald-800">
                    {formatCurrency(markPaidTarget.payableNet, true)}
                  </strong>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  วันที่จ่ายเงินจริง <span className="text-rose-600">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={markPaidDateInput}
                  onChange={(e) => setMarkPaidDateInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setMarkPaidTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  ยืนยันจ่ายแล้ว
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Manual Expense Modal */}
      {showManualModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl text-xs">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {editingId ? 'แก้ไขรายการค่าใช้จ่ายประจำเดือน' : 'เพิ่มรายการค่าใช้จ่ายประจำเดือน'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  สำหรับรายการจ่ายที่ไม่ได้ออกผ่านใบส่งของ DO (เช่น ค่าแรง, น้ำมัน, ค่าเช่าเครื่องจักร, แคมป์)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitManualModal} className="overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    วันที่เอกสาร / บันทึก <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={expenseDate}
                    onChange={(e) => {
                      setExpenseDate(e.target.value);
                      if (!editingId) setDueDateInput(e.target.value);
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    วันครบกำหนดจ่าย (Due) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={dueDateInput}
                    onChange={(e) => setDueDateInput(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    หมวดค่าใช้จ่าย <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ManualExpenseCategory)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {(Object.keys(MANUAL_CATEGORY_LABELS) as ManualExpenseCategory[]).map((k) => (
                      <option key={k} value={k}>
                        {MANUAL_CATEGORY_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {category === 'SUBCONTRACT' && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-950 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>ระวังการลงซ้ำซ้อน:</strong> ผู้รับเหมาที่มีสัญญาในระบบให้เบิกผ่านเมนู{' '}
                    <strong>ใบเบิกงวด (IPC)</strong> (ยอดจะไหลเข้าตารางนี้ให้อัตโนมัติ) — หมวดนี้ใช้เฉพาะงานจ้างเหมา/ซ่อมแซมย่อยที่ไม่มีสัญญาเท่านั้น
                    {payee.trim() &&
                      subcontracts.some(
                        (s) =>
                          s.contractor.trim().toLowerCase() === payee.trim().toLowerCase() &&
                          s.status !== 'CLOSED'
                      ) && (
                        <span className="block mt-1 font-semibold text-rose-800">
                          ตรวจพบ: "{payee}" มีสัญญาผู้รับเหมาช่วงที่ใช้งานอยู่ในระบบแล้ว กรุณาตรวจสอบก่อนบันทึก
                        </span>
                      )}
                  </span>
                </div>
              )}

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  รายละเอียดค่าใช้จ่าย <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="เช่น ค่าน้ำมันดีเซลรถแบคโฮ / งวดค่าแรงทีมช่าง A"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    ผู้รับเงิน / ร้านค้า / ผู้รับเหมา
                  </label>
                  <PartnerSelectControl
                    value={payee}
                    onChange={handleSelectPayee}
                    partners={partners}
                    partnerRole="SUPPLIER"
                    includeAllRolesInDropdown
                    extraSuggestions={manualExpenses.map((e) => e.payee).filter(Boolean)}
                    role="office"
                    onQuickAddPartner={onQuickAddPartner}
                    placeholder="เลือกจากทะเบียน หรือพิมพ์ชื่อผู้รับเงิน"
                  />
                  {selectedPayeePartner && (
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-600">
                      <span className="font-mono">
                        Tax ID: {selectedPayeePartner.taxId || '-'}
                      </span>
                      {getPartnerPndFormLabel(selectedPayeePartner) && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-semibold text-slate-800">
                          {getPartnerPndFormLabel(selectedPayeePartner)}
                        </span>
                      )}
                      {selectedPayeePartner.isVatRegistered === false && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800">
                          ไม่จด VAT
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    เลขที่บิล / ใบสำคัญจ่ายอ้างอิง
                  </label>
                  <input
                    type="text"
                    value={refDocNo}
                    onChange={(e) => setRefDocNo(e.target.value)}
                    placeholder="เช่น OIL-6911-018"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    ยอดก่อน VAT (บาท) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amountExclVatInput}
                    onChange={(e) => setAmountExclVatInput(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono text-right"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ภาษี VAT 7%</label>
                  <label className="flex items-center gap-2 h-[38px] px-3 bg-white border border-slate-300 rounded-lg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasVat}
                      onChange={(e) => setHasVat(e.target.checked)}
                      className="rounded border-slate-300 text-blue-700"
                    />
                    <span>คิด VAT 7% ({formatCurrency(formVat)})</span>
                  </label>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">หัก ณ ที่จ่าย (WHT)</label>
                  <select
                    value={whtRate}
                    onChange={(e) => setWhtRate(Number(e.target.value) as 0 | 1 | 3 | 5)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                  >
                    <option value={0}>0% (ไม่หัก)</option>
                    <option value={1}>1% (ค่าขนส่ง)</option>
                    <option value={3}>3% (ค่าจ้าง/เช่า)</option>
                    <option value={5}>5% (ค่าเช่าสถานที่)</option>
                  </select>
                </div>
                <div className="sm:col-span-3 pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-600">
                    รวม VAT: <strong className="font-mono text-slate-900">{formatCurrency(formNet, true)}</strong>
                    {formWht > 0 ? ` · หัก ณ ที่จ่าย -${formatCurrency(formWht)}` : ''}
                  </span>
                  <span className="text-blue-800 font-semibold">
                    ยอดจ่ายสุทธิ: <span className="font-mono">{formatCurrency(formPayable, true)}</span>
                  </span>
                </div>
              </div>

              {manualTaxCompliance.warnings.length > 0 && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] space-y-1">
                  <div className="font-semibold flex items-center gap-1.5 text-amber-950">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>ข้อควรตรวจสอบด้านภาษี (ภ.พ.20 / 50 ทวิ)</span>
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[10.5px]">
                    {manualTaxCompliance.warnings.map((msg, i) => (
                      <li key={i}>{msg}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">สถานะการจ่ายเงิน</label>
                  <select
                    value={paymentStatus}
                    onChange={(e) =>
                      setPaymentStatus(e.target.value as 'จ่ายแล้ว' | 'ค้างจ่าย')
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="ค้างจ่าย">ค้างจ่าย (ตั้งแผนจ่ายตาม Due Date)</option>
                    <option value="จ่ายแล้ว">จ่ายแล้ว</option>
                  </select>
                </div>
                {paymentStatus === 'จ่ายแล้ว' && (
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">วันที่จ่ายเงินจริง</label>
                    <input
                      type="date"
                      value={paidDate}
                      onChange={(e) => setPaidDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                )}
              </div>

              <CompactDocAttachField
                label="แนบบิล / ใบเสร็จ / สลิปโอนเงิน"
                dataUrl={attachmentDataUrl}
                fileName={attachmentName}
                onChange={(url, name) => {
                  setAttachmentDataUrl(url);
                  setAttachmentName(name);
                }}
              />

              <div>
                <label className="block font-medium text-slate-700 mb-1">หมายเหตุ</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowManualModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  {editingId ? 'บันทึกการแก้ไข' : 'เพิ่มรายการจ่าย'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Attachment Preview Modal */}
      {previewAttachment && (
        <div
          className="fixed inset-0 z-[75] bg-slate-900/55 flex items-center justify-center p-4"
          onClick={() => setPreviewAttachment(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 truncate">
                {previewAttachment.title}
              </span>
              <button
                type="button"
                onClick={() => setPreviewAttachment(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 h-[58vh] min-h-[300px]">
              <ImagePreviewPane
                dataUrl={previewAttachment.dataUrl}
                fileName={previewAttachment.fileName}
                readOnly
                onChange={() => {}}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
