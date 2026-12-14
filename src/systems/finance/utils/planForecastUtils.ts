import { Disbursement, TodoTask, Transaction } from '../types';
import { tryParseToIsoYmd } from '../services/btcFlowWorkspaceService';
import { findMasterCompany } from '../services/masterDataService';

export type PlanLinkMode = 'close_plan' | 'deduct_balance';

export interface PlanComputedSummary {
  task: TodoTask;
  txType: 'expense' | 'income';
  dueIso: string;
  remindBeforeDays: number;
  actionStartIso: string;
  daysUntilDue: number;
  originalAmount: number;
  linkedDbms: Disbursement[];
  linkedTransactions: Transaction[];
  hasClosePlanLink: boolean;
  allocatedAmount: number;
  remainingAmount: number;
  isEffectivelyCompleted: boolean;
  isOverdue: boolean;
  isDueToday: boolean;
  isInLeadWindow: boolean;
  isTodayQueue: boolean;
}

export function addDaysToIsoYmd(isoYmd: string, deltaDays: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoYmd)) return isoYmd;
  const [y, m, d] = isoYmd.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function diffIsoDays(fromIso: string, toIso: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromIso) || !/^\d{4}-\d{2}-\d{2}$/.test(toIso)) return 0;
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86400000);
}

export function isActiveDirectGlForPlan(tx: Transaction, allTransactions: Transaction[]): boolean {
  if (!tx.plannedTaskId) return false;
  if (tx.disbursementId) return false; // DBM already counts its own allocation
  if (tx.reversedFromId) return false;
  if (allTransactions.some(rev => rev.reversedFromId === tx.id)) return false;
  return true;
}

export function computePlanSummary(
  task: TodoTask,
  disbursements: Disbursement[],
  transactions: Transaction[],
  todayIso: string,
  excludeRecordId?: string
): PlanComputedSummary {
  const txType: 'expense' | 'income' = task.type === 'income' ? 'income' : 'expense';
  const dueIso = tryParseToIsoYmd(task.dueDate) || task.dueDate || todayIso;
  const remindBeforeDays = Math.max(0, Math.floor(Number(task.remindBeforeDays ?? 0)));
  const actionStartIso = remindBeforeDays > 0 ? addDaysToIsoYmd(dueIso, -remindBeforeDays) : dueIso;
  const daysUntilDue = diffIsoDays(todayIso, dueIso);

  const originalAmount = Math.max(0, Number(task.amount || 0));

  const linkedDbms =
    txType === 'expense'
      ? disbursements.filter(
          d =>
            d.id !== excludeRecordId &&
            d.plannedTaskId === task.id &&
            d.status !== 'cancelled' &&
            d.status !== 'rejected'
        )
      : [];

  const linkedTransactions = transactions.filter(
    t => t.id !== excludeRecordId && t.plannedTaskId === task.id && isActiveDirectGlForPlan(t, transactions)
  );

  const hasClosePlanLink =
    linkedDbms.some(d => d.planLinkMode === 'close_plan') ||
    linkedTransactions.some(t => t.planLinkMode === 'close_plan');

  const allocatedFromDbms = linkedDbms.reduce((sum, d) => sum + Number(d.totalAmount || 0), 0);
  const allocatedFromTxs = linkedTransactions.reduce(
    (sum, t) => sum + Number(txType === 'income' ? t.debit || 0 : t.credit || 0),
    0
  );
  const allocatedAmount = Number((allocatedFromDbms + allocatedFromTxs).toFixed(2));

  const remainingAmount =
    task.completed || hasClosePlanLink
      ? 0
      : originalAmount > 0
        ? Math.max(0, Number((originalAmount - allocatedAmount).toFixed(2)))
        : 0;

  const isEffectivelyCompleted =
    Boolean(task.completed) ||
    hasClosePlanLink ||
    (originalAmount > 0 && remainingAmount === 0);

  const isOverdue = !isEffectivelyCompleted && Boolean(dueIso) && dueIso < todayIso;
  const isDueToday = !isEffectivelyCompleted && dueIso === todayIso;
  const isInLeadWindow =
    !isEffectivelyCompleted &&
    remindBeforeDays > 0 &&
    Boolean(actionStartIso) &&
    todayIso >= actionStartIso &&
    todayIso < dueIso;
  const isTodayQueue = isDueToday || isInLeadWindow;

  return {
    task,
    txType,
    dueIso,
    remindBeforeDays,
    actionStartIso,
    daysUntilDue,
    originalAmount,
    linkedDbms,
    linkedTransactions,
    hasClosePlanLink,
    allocatedAmount,
    remainingAmount,
    isEffectivelyCompleted,
    isOverdue,
    isDueToday,
    isInLeadWindow,
    isTodayQueue
  };
}

export function computeAllPlanSummaries(
  tasks: TodoTask[],
  disbursements: Disbursement[],
  transactions: Transaction[],
  todayIso: string,
  excludeRecordId?: string
): Map<string, PlanComputedSummary> {
  const map = new Map<string, PlanComputedSummary>();
  tasks.forEach(task => {
    map.set(task.id, computePlanSummary(task, disbursements, transactions, todayIso, excludeRecordId));
  });
  return map;
}

export function mapTodoCategoryToExpenseType(category: TodoTask['category']): string {
  switch (category) {
    case 'tax':
      return 'ภาษี';
    case 'payroll':
      return 'เงินเดือนพนักงาน';
    case 'contractor':
      return 'ค่าผลงานผู้รับเหมา';
    case 'banking':
      return 'ค่าธรรมเนียมธนาคารและดอกเบี้ย';
    case 'retention':
      return 'คืนเงินประกันผลงาน';
    default:
      return '';
  }
}

export interface CandidatePlanMatch {
  summary: PlanComputedSummary;
  matchTier: 'project' | 'company' | 'other';
}

export function findCandidatePlansForEntry(params: {
  tasks: TodoTask[];
  disbursements: Disbursement[];
  transactions: Transaction[];
  todayIso: string;
  entryType: 'expense' | 'income';
  company?: string;
  project?: string;
  selectedPlanId?: string;
  excludeRecordId?: string;
}): CandidatePlanMatch[] {
  const {
    tasks,
    disbursements,
    transactions,
    todayIso,
    entryType,
    company = '',
    project = '',
    selectedPlanId,
    excludeRecordId
  } = params;

  const targetCompanyCode = company.trim() ? findMasterCompany(company).code.toUpperCase() : '';
  const targetProjectNorm = project.trim().toLowerCase();

  const matches: CandidatePlanMatch[] = [];

  tasks.forEach(task => {
    const taskType: 'expense' | 'income' = task.type === 'income' ? 'income' : 'expense';
    if (taskType !== entryType) return;

    const summary = computePlanSummary(task, disbursements, transactions, todayIso, excludeRecordId);
    const isCurrentlySelected = Boolean(selectedPlanId && task.id === selectedPlanId);
    if (summary.isEffectivelyCompleted && !isCurrentlySelected) return;

    const planCompanyCode = task.company?.trim() ? findMasterCompany(task.company).code.toUpperCase() : '';
    if (targetCompanyCode && planCompanyCode && planCompanyCode !== targetCompanyCode && !isCurrentlySelected) {
      return;
    }

    const planProjNorm = (task.project || '').trim().toLowerCase();
    const projMatch =
      Boolean(targetProjectNorm && planProjNorm) &&
      (planProjNorm === targetProjectNorm ||
        planProjNorm.includes(targetProjectNorm) ||
        targetProjectNorm.includes(planProjNorm));

    const matchTier: CandidatePlanMatch['matchTier'] = projMatch
      ? 'project'
      : targetCompanyCode && planCompanyCode === targetCompanyCode
        ? 'company'
        : 'other';

    matches.push({ summary, matchTier });
  });

  const tierRank: Record<CandidatePlanMatch['matchTier'], number> = {
    project: 0,
    company: 1,
    other: 2
  };

  return matches.sort((a, b) => {
    if (tierRank[a.matchTier] !== tierRank[b.matchTier]) {
      return tierRank[a.matchTier] - tierRank[b.matchTier];
    }
    return a.summary.dueIso.localeCompare(b.summary.dueIso);
  });
}
