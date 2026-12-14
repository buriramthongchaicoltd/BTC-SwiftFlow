import { useState, useEffect, useMemo, useRef, FormEvent } from 'react';
import { Transaction, TodoTask } from '../../types';
import { PlanLinkSelectorCard } from '../PlanLinkSelectorCard';
import { findCandidatePlansForEntry, PlanLinkMode } from '../../utils/planForecastUtils';
import {
  X,
  Save,
  ArrowUpRight,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  Lock,
  ChevronDown
} from 'lucide-react';
import { SearchableCombobox } from '../SearchableCombobox';
import { numberToThaiBaht, getCompanyProfile } from '../../utils/thaiBahtText';
import { generateRVNumber } from '../../utils/paymentUtils';
import { getActiveUserName, useActiveUser } from '../../services/userService';
import { useDatabaseSuggestions } from '../../context/DatabaseSuggestionsContext';
import {
  findMasterBankAccountByLabel,
  findMasterCompany,
  findMasterProject,
  getBankAccountsForCompany,
  resolveBankAccountLabel,
  useMasterData
} from '../../services/masterDataService';
import {
  EXPENSE_ONLY_CATEGORIES,
  INCOME_ONLY_CATEGORIES,
  formatThaiDateFromIso,
  getScopedProjectsForCompany
} from './ledgerFormShared';
import { UnsavedChangesDialog } from './UnsavedChangesDialog';

export interface IncomeTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    tx: Omit<Transaction, 'id' | 'createdAt'>,
    existingId?: string,
    pairedTx?: Omit<Transaction, 'id' | 'createdAt'>
  ) => void;
  editingTransaction?: Transaction | null;
  existingTransactions?: Transaction[];
  todoTasks?: TodoTask[];
  projectsList: string[];
  initialCompany?: string;
  initialAccount?: string;
  initialDescription?: string;
  initialAmount?: number;
  initialDate?: string;
  initialPlanTaskId?: string;
  layoutMode?: 'modal' | 'inline';
  onDirtyChange?: (isDirty: boolean) => void;
}

export function IncomeTransactionModal({
  isOpen,
  onClose,
  onSave,
  editingTransaction,
  existingTransactions = [],
  todoTasks = [],
  projectsList,
  initialCompany,
  initialAccount,
  initialDescription,
  initialAmount,
  initialDate,
  initialPlanTaskId,
  layoutMode = 'modal',
  onDirtyChange
}: IncomeTransactionModalProps) {
  const masterData = useMasterData();
  const suggestions = useDatabaseSuggestions();
  const { activeUserName } = useActiveUser();
  const activeSigner = (activeUserName || getActiveUserName() || '').trim();
  const recordedBy = editingTransaction?.recordedBy || editingTransaction?.reconciledBy || activeSigner;

  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [docNo, setDocNo] = useState('');
  const [refDocNo, setRefDocNo] = useState('');
  const [company, setCompany] = useState('');
  const [account, setAccount] = useState('');
  const [description, setDescription] = useState('');
  const [project, setProject] = useState('');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [payeeName, setPayeeName] = useState('');
  const [remarks, setRemarks] = useState('');
  const [reconcileStatus, setReconcileStatus] = useState<'pending' | 'reconciled'>('pending');
  const [formError, setFormError] = useState<string | null>(null);
  const [plannedTaskId, setPlannedTaskId] = useState('');
  const [planLinkMode, setPlanLinkMode] = useState<PlanLinkMode>('close_plan');
  const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);
  const [savedNextNotice, setSavedNextNotice] = useState<string | null>(null);

  const saveAndContinueRef = useRef(false);
  const initialSnapshotRef = useRef<string>('');
  const formAlertRef = useRef<HTMLDivElement>(null);

  const isLockedTransaction = Boolean(
    editingTransaction &&
      (editingTransaction.sourceType === 'pv' ||
        editingTransaction.status === 'reconciled' ||
        editingTransaction.status === 'cleared' ||
        editingTransaction.reversedFromId)
  );

  const activeMasterCompanies = masterData.companies.filter(c => c.isActive !== false);
  const selectedMasterCompany = company.trim() ? findMasterCompany(company) : null;
  const selectedCompanyCode = selectedMasterCompany ? selectedMasterCompany.code : '';

  // Income allows receiving into all company accounts (including KTSV)
  const ownAllCompanyBanks = useMemo(
    () => (selectedCompanyCode ? getBankAccountsForCompany(masterData.bankAccounts, selectedCompanyCode) : []),
    [masterData.bankAccounts, selectedCompanyCode]
  );

  const ownCompanyAccountLabels = useMemo(
    () => ownAllCompanyBanks.map(resolveBankAccountLabel).filter(Boolean),
    [ownAllCompanyBanks]
  );

  const scopedProjects = useMemo(
    () =>
      getScopedProjectsForCompany(
        masterData.projects,
        selectedCompanyCode,
        suggestions.projects,
        projectsList
      ),
    [masterData.projects, selectedCompanyCode, suggestions.projects, projectsList]
  );

  const payerOptions = useMemo(
    () =>
      suggestions.payees.map(name => ({
        value: name,
        label: name
      })),
    [suggestions.payees]
  );

  const nextAutoDocNo = useMemo(
    () => generateRVNumber(existingTransactions, date),
    [existingTransactions, date]
  );

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setShowUnsavedConfirm(false);
    setSavedNextNotice(null);

    let initState: Record<string, string>;

    if (editingTransaction) {
      const editIso = editingTransaction.isoDate || new Date().toISOString().split('T')[0];
      const editDoc = editingTransaction.docNo || '';
      const editComp = editingTransaction.company ? findMasterCompany(editingTransaction.company).code : '';
      const editAcc = editingTransaction.account || '';
      const editDesc = editingTransaction.description || '';
      const editProj = editingTransaction.project || '';
      const editCat = editingTransaction.category || '';
      const editAmt = (editingTransaction.debit || editingTransaction.credit || 0).toString();
      const editRem = editingTransaction.remarks || '';
      const editRec: 'pending' | 'reconciled' =
        editingTransaction.status === 'reconciled' || editingTransaction.status === 'cleared'
          ? 'reconciled'
          : 'pending';
      const editRefDoc = editingTransaction.refDocNo || '';

      setDate(editIso);
      setDocNo(editDoc);
      setRefDocNo(editRefDoc);
      setCompany(editComp);
      setAccount(editAcc);
      setDescription(editDesc);
      setProject(editProj);
      setCategory(editCat);
      setAmount(editAmt);
      setPayeeName(editingTransaction.payeeName || '');
      setRemarks(editRem);
      setReconcileStatus(editRec);
      setPlannedTaskId(editingTransaction.plannedTaskId || '');
      setPlanLinkMode(editingTransaction.planLinkMode || 'close_plan');

      initState = {
        date: editIso,
        docNo: editDoc,
        refDocNo: editRefDoc,
        company: editComp,
        account: editAcc,
        description: editDesc,
        project: editProj,
        category: editCat,
        amount: editAmt,
        payeeName: editingTransaction.payeeName || '',
        remarks: editRem,
        reconcileStatus: editRec
      };
    } else {
      const resolvedInitComp =
        initialCompany && initialCompany !== 'all' && initialCompany !== 'ALL'
          ? findMasterCompany(initialCompany).code
          : '';
      const ownEligibleLabels = resolvedInitComp
        ? getBankAccountsForCompany(masterData.bankAccounts, resolvedInitComp)
            .map(resolveBankAccountLabel)
            .filter(Boolean)
        : [];
      const matchedInitAcc =
        resolvedInitComp && initialAccount && initialAccount !== 'all'
          ? ownEligibleLabels.find(
              lbl => lbl === initialAccount || lbl.includes(initialAccount) || initialAccount.includes(lbl)
            )
          : undefined;
      const defAcc = matchedInitAcc || '';
      const todayIso =
        initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate)
          ? initialDate
          : new Date().toISOString().split('T')[0];
      const defDesc = (initialDescription || '').trim();
      const defAmt = initialAmount && initialAmount > 0 ? String(initialAmount) : '';

      const initPlanTask = initialPlanTaskId ? todoTasks.find(t => t.id === initialPlanTaskId) : undefined;
      const defProj = initPlanTask?.project || '';
      const defCat = initPlanTask?.category === 'billing' ? 'รับค่างวดงานตามสัญญา' : '';
      const defRem = initPlanTask?.description || '';

      setDate(todayIso);
      setDocNo('');
      setRefDocNo('');
      setCompany(resolvedInitComp);
      setAccount(defAcc);
      setDescription(defDesc);
      setProject(defProj);
      setAmount(defAmt);
      setPayeeName('');
      setRemarks(defRem);
      setReconcileStatus('pending');
      setCategory(defCat);
      setPlannedTaskId(initPlanTask?.id || '');
      setPlanLinkMode('close_plan');

      initState = {
        date: todayIso,
        docNo: '',
        refDocNo: '',
        company: resolvedInitComp,
        account: defAcc,
        description: defDesc,
        project: defProj,
        category: defCat,
        amount: defAmt,
        payeeName: '',
        remarks: defRem,
        reconcileStatus: 'pending'
      };
    }

    initialSnapshotRef.current = JSON.stringify(initState);
    onDirtyChange?.(false);
  }, [editingTransaction, isOpen, initialCompany, initialAccount, initialDescription, initialAmount, initialDate, initialPlanTaskId]);

  const isDirty = useMemo(() => {
    if (!isOpen || !initialSnapshotRef.current) return false;
    try {
      const initObj = JSON.parse(initialSnapshotRef.current);
      const curObj: Record<string, string> = {
        date,
        docNo,
        refDocNo,
        company: selectedCompanyCode,
        account,
        description,
        project,
        category,
        amount,
        payeeName,
        remarks,
        reconcileStatus
      };
      return Object.keys(initObj).some(k => (initObj[k] || '') !== (curObj[k] || ''));
    } catch {
      return false;
    }
  }, [
    isOpen,
    date,
    docNo,
    refDocNo,
    selectedCompanyCode,
    account,
    description,
    project,
    category,
    amount,
    payeeName,
    remarks,
    reconcileStatus
  ]);

  useEffect(() => {
    if (isOpen) {
      onDirtyChange?.(isDirty);
    }
  }, [isOpen, isDirty, onDirtyChange]);

  useEffect(() => {
    if (formError && formAlertRef.current) {
      formAlertRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [formError]);

  useEffect(() => {
    if (!isOpen || layoutMode === 'inline') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showUnsavedConfirm) {
        setShowUnsavedConfirm(false);
        return;
      }
      if (isDirty) {
        setShowUnsavedConfirm(true);
      } else {
        onDirtyChange?.(false);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, layoutMode, showUnsavedConfirm, isDirty, onDirtyChange, onClose]);

  if (!isOpen) return null;

  const handleRequestClose = () => {
    if (isDirty) {
      setShowUnsavedConfirm(true);
      return;
    }
    onDirtyChange?.(false);
    onClose();
  };

  const handleConfirmDiscardExit = () => {
    setShowUnsavedConfirm(false);
    onDirtyChange?.(false);
    onClose();
  };

  const handleCompanyChange = (nextCompanyCode: string) => {
    setCompany(nextCompanyCode);
    setFormError(null);
    setAccount('');

    if (!nextCompanyCode.trim()) {
      setProject('');
      return;
    }

    const currentProjMaster = findMasterProject(masterData.projects, project);
    if (currentProjMaster && currentProjMaster.companyCode.toUpperCase() !== nextCompanyCode.toUpperCase()) {
      setProject('');
    }
  };

  const numAmount = parseFloat(amount) || 0;

  const isLegacyUnchangedAccount = Boolean(
    editingTransaction &&
      editingTransaction.account === account &&
      account.trim() !== '' &&
      !ownCompanyAccountLabels.includes(account)
  );
  const matchedAnyMasterBank = findMasterBankAccountByLabel(masterData.bankAccounts, account);
  const belongsToOtherCompany = Boolean(
    selectedCompanyCode &&
      matchedAnyMasterBank &&
      findMasterCompany(matchedAnyMasterBank.companyCode).code.toUpperCase() !== selectedCompanyCode.toUpperCase()
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (isLockedTransaction) {
      setFormError('รายการที่กระทบยอด Statement แล้วไม่สามารถแก้ไขตรงได้ (ให้ใช้การกลับรายการแทน)');
      return;
    }
    if (!selectedCompanyCode) {
      setFormError('กรุณาเลือกบริษัท / กิจการร่วมค้า');
      return;
    }
    if (numAmount <= 0) {
      setFormError('กรุณาระบุจำนวนเงินรับที่มากกว่า 0');
      return;
    }

    if (belongsToOtherCompany && matchedAnyMasterBank) {
      setFormError(
        `บัญชี "${account}" สังกัดบริษัท ${matchedAnyMasterBank.companyCode} ไม่สามารถลงรายการในนาม ${selectedCompanyCode} ได้`
      );
      return;
    }

    if (ownCompanyAccountLabels.length === 0 && !isLegacyUnchangedAccount) {
      setFormError(
        `ยังไม่มีบัญชีธนาคารที่ใช้งานได้ของ ${selectedCompanyCode} ในข้อมูลหลัก กรุณาเพิ่มบัญชีก่อนบันทึกรายการ`
      );
      return;
    }

    if (!account.trim() || (!ownCompanyAccountLabels.includes(account) && !isLegacyUnchangedAccount)) {
      setFormError(`กรุณาเลือกบัญชีธนาคารที่สังกัดบริษัท ${selectedCompanyCode} เท่านั้น`);
      return;
    }

    const formattedThaiDate = formatThaiDateFromIso(date);
    if (!formattedThaiDate) {
      setFormError('รูปแบบวันที่ไม่ถูกต้อง');
      return;
    }

    const isOpeningBalance = category.includes('ยอดตั้งต้น') || description.includes('ยอดตั้งต้น');
    const effectiveStatus: 'pending' | 'reconciled' =
      isOpeningBalance && !editingTransaction ? 'reconciled' : reconcileStatus;

    const cleanDoc = editingTransaction ? docNo.trim() || nextAutoDocNo : nextAutoDocNo;

    const newTx: Omit<Transaction, 'id' | 'createdAt'> = {
      date: formattedThaiDate,
      isoDate: date,
      docNo: cleanDoc,
      refDocNo: refDocNo.trim() || undefined,
      company: selectedCompanyCode,
      project,
      category: category.trim(),
      status: effectiveStatus,
      sourceType: editingTransaction?.sourceType || 'manual',
      recordedBy,
      reconciledAt:
        effectiveStatus === 'reconciled' ? editingTransaction?.reconciledAt || new Date().toISOString() : undefined,
      reconciledBy: effectiveStatus === 'reconciled' ? editingTransaction?.reconciledBy || recordedBy : undefined,
      account,
      description: description.trim(),
      debit: numAmount,
      credit: 0,
      payeeName: payeeName.trim() || undefined,
      remarks: remarks.trim(),
      plannedTaskId: plannedTaskId || undefined,
      planLinkMode: plannedTaskId ? planLinkMode : undefined
    };

    const shouldKeepOpen = saveAndContinueRef.current && !editingTransaction;
    saveAndContinueRef.current = false;

    onDirtyChange?.(false);
    onSave(newTx, editingTransaction?.id);

    if (shouldKeepOpen) {
      setDocNo('');
      setRefDocNo('');
      setDescription('');
      setAmount('');
      setPayeeName('');
      setRemarks('');
      setPlannedTaskId('');
      setPlanLinkMode('close_plan');
      setSavedNextNotice(`บันทึกรายรับ "${cleanDoc}" เรียบร้อย — พร้อมกรอกรายการถัดไป`);
      initialSnapshotRef.current = JSON.stringify({
        date,
        docNo: '',
        refDocNo: '',
        company: selectedCompanyCode,
        account,
        description: '',
        project,
        category,
        amount: '',
        payeeName: '',
        remarks: '',
        reconcileStatus
      });
      return;
    }

    onClose();
  };

  const dynamicCategories = Array.from(
    new Set([
      ...INCOME_ONLY_CATEGORIES,
      ...suggestions.txCategories.filter(
        cat =>
          !EXPENSE_ONLY_CATEGORIES.includes(cat) &&
          !cat.includes('โอนระหว่างบัญชี') &&
          !cat.includes('ย้ายเงินสด')
      )
    ])
  ).filter(Boolean);

  const thaiBahtText = numberToThaiBaht(numAmount);
  const isInline = layoutMode === 'inline';
  const companyProfile = selectedCompanyCode ? getCompanyProfile(selectedCompanyCode) : null;

  return (
    <div
      className={
        isInline
          ? 'w-full max-w-4xl mx-auto motion-safe:animate-in motion-safe:fade-in duration-150'
          : 'fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden'
      }
    >
      <div
        role={!isInline ? 'dialog' : undefined}
        aria-modal={!isInline ? true : undefined}
        aria-labelledby="income-modal-title"
        className={
          isInline
            ? 'bg-white rounded-2xl w-full flex flex-col border border-slate-200/90 shadow-sm overflow-hidden'
            : 'bg-white rounded-2xl max-w-4xl w-full border border-slate-200/90 shadow-2xl overflow-hidden max-h-[94vh] flex flex-col motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150'
        }
      >
        {/* Dedicated Income Header */}
        <div className="bg-white text-slate-900 px-5 sm:px-6 py-3.5 flex items-center justify-between gap-3 shrink-0 border-b border-slate-200/80">
          <div className="flex items-center gap-3 min-w-0">
            {isInline && (
              <>
                <button
                  type="button"
                  onClick={handleRequestClose}
                  className="px-3 min-h-[36px] bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 border border-slate-200 whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>กลับหน้ารายการ</span>
                </button>
                <div className="h-5 w-px bg-slate-200 hidden sm:block shrink-0" />
              </>
            )}
            <div
              aria-hidden="true"
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border bg-emerald-50 text-[#009540] border-emerald-200/80"
            >
              <ArrowUpRight className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 id="income-modal-title" className="text-base font-bold text-slate-900 tracking-tight truncate">
                  {editingTransaction ? 'แก้ไขรายการรับเงิน (Dr.)' : 'บันทึกรายรับ (Dr.)'}
                </h3>
                {isDirty && <span className="text-xs font-semibold text-amber-800">· ยังไม่ได้บันทึก</span>}
              </div>
              <p className="text-xs text-slate-600 truncate mt-0.5">
                {companyProfile
                  ? `${companyProfile.logoText} · ${companyProfile.fullName}`
                  : 'บันทึกเงินเข้าบัญชี (รับค่างวดงาน / ดอกเบี้ย / คืนเงิน / เงินกู้)'}
              </p>
            </div>
          </div>

          {!isInline && (
            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="ปิดหน้าต่าง"
              className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Form Body */}
        <form
          id="income-ledger-form"
          onSubmit={handleSubmit}
          className={isInline ? 'bg-white text-xs text-slate-900' : 'flex-1 overflow-y-auto bg-white text-xs text-slate-900'}
        >
          {(savedNextNotice || formError) && (
            <div ref={formAlertRef} className="px-5 sm:px-6 pt-4 space-y-2">
              {formError && (
                <div
                  role="alert"
                  aria-live="polite"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {savedNextNotice && (
                <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#009540] shrink-0" />
                    <span>{savedNextNotice}</span>
                  </div>
                  <button
                    type="button"
                    aria-label="ปิดข้อความแจ้งเตือน"
                    onClick={() => setSavedNextNotice(null)}
                    className="w-7 h-7 flex items-center justify-center text-emerald-700 hover:text-emerald-950 rounded-md hover:bg-emerald-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Zone 1: What, Who, How Much */}
          <div className="px-5 sm:px-6 py-4 border-b space-y-3 bg-emerald-50/40 border-emerald-100">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-start">
              <div className="sm:col-span-7">
                <label htmlFor="inc-description" className="font-semibold text-slate-700 block mb-1">
                  รายละเอียดรายรับ / ที่มาเงินเข้า <span className="text-rose-600">*</span>
                </label>
                <input
                  id="inc-description"
                  type="text"
                  required
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="เช่น รับค่างวดงานที่ 1 / ดอกเบี้ยเงินฝาก / รับคืนเงินประกัน"
                  className="w-full h-[42px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#009540]/25 focus:border-[#009540] text-sm font-medium"
                />
              </div>

              <div className="sm:col-span-5">
                <label htmlFor="inc-amount" className="font-semibold text-slate-700 block mb-1">
                  จำนวนเงินรับสุทธิ (บาท) <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <input
                    id="inc-amount"
                    type="number"
                    step="any"
                    required
                    aria-invalid={Boolean(formError && formError.includes('จำนวนเงิน'))}
                    value={amount}
                    onChange={e => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full h-[42px] pl-3 pr-12 bg-white border border-emerald-300 text-emerald-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#009540]/25 focus:border-[#009540] text-xl font-bold font-mono tabular-nums text-right [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 font-semibold text-xs text-slate-500 pointer-events-none">
                    บาท
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-center">
              <div className="sm:col-span-7">
                <SearchableCombobox
                  id="inc-payer"
                  label="ผู้จ่ายเงิน / ผู้ว่าจ้าง / ลูกค้า"
                  value={payeeName}
                  onChange={setPayeeName}
                  options={payerOptions}
                  placeholder="พิมพ์ค้นหา หรือระบุชื่อหน่วยงานผู้จ่ายเงิน (ไม่บังคับ)"
                  searchPlaceholder="ค้นหาหรือพิมพ์ชื่อผู้จ่ายเงิน..."
                  allowCustom={true}
                  accentColor="emerald"
                  inputClassName="min-h-[38px]"
                />
              </div>

              <div className="sm:col-span-5 sm:self-end sm:pb-2 text-right text-xs text-slate-600">
                <span className="text-slate-500 mr-1">ตัวอักษร:</span>
                <span className="font-semibold text-slate-800">{thaiBahtText}</span>
              </div>
            </div>
          </div>

          {/* Zone 2 & 3 */}
          <div className="p-5 sm:p-6 space-y-5">
            <div className="space-y-3.5">
              <div className="text-xs font-semibold text-slate-600">บัญชีธนาคาร เอกสาร และหมวดหมู่รายรับ</div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label htmlFor="inc-date" className="font-semibold text-slate-700 block mb-1">
                    วันที่รับเงิน <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="inc-date"
                    type="date"
                    required
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    className="w-full h-[38px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-medium tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="inc-docno" className="font-semibold text-slate-700 flex items-center gap-1 mb-1">
                    <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>เลขที่ใบสำคัญรับ (RV อัตโนมัติ)</span>
                  </label>
                  <input
                    id="inc-docno"
                    type="text"
                    readOnly
                    aria-readonly="true"
                    tabIndex={-1}
                    value={editingTransaction ? docNo : nextAutoDocNo}
                    title="เลขที่เอกสารออกโดยระบบอัตโนมัติ ห้ามแก้ไขเพื่อป้องกันเลขซ้ำหรือข้ามลำดับ"
                    className="w-full h-[38px] px-3 bg-slate-100 border border-slate-200 rounded-lg font-mono font-bold text-slate-700 cursor-not-allowed select-all focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="inc-ref-docno" className="font-semibold text-slate-700 block mb-1">
                    เลขอ้างอิงภายนอก (Ref)
                  </label>
                  <input
                    id="inc-ref-docno"
                    type="text"
                    value={refDocNo}
                    onChange={e => setRefDocNo(e.target.value)}
                    placeholder="เลขงวดงาน / สัญญา / ใบแจ้งหนี้"
                    className="w-full h-[38px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-mono font-medium placeholder:font-sans placeholder:text-slate-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
                <div>
                  <label htmlFor="inc-company" className="font-semibold text-slate-700 block mb-1">
                    บริษัท / กิจการร่วมค้า <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <select
                      id="inc-company"
                      required
                      value={selectedCompanyCode}
                      onChange={e => handleCompanyChange(e.target.value)}
                      className="w-full h-[38px] pl-3 pr-8 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-semibold text-slate-900 appearance-none cursor-pointer"
                    >
                      <option value="">-- เลือกบริษัท / กิจการร่วมค้า --</option>
                      {activeMasterCompanies.map(mc => (
                        <option key={mc.id} value={mc.code}>
                          [{mc.code}] {mc.name}
                        </option>
                      ))}
                      {selectedCompanyCode &&
                        selectedMasterCompany &&
                        !activeMasterCompanies.some(
                          mc => mc.code.toUpperCase() === selectedCompanyCode.toUpperCase()
                        ) && (
                          <option value={selectedCompanyCode}>
                            [{selectedCompanyCode}] {selectedMasterCompany.name} (ข้อมูลเดิม)
                          </option>
                        )}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>

                <div>
                  <label htmlFor="inc-account" className="font-semibold text-slate-700 block mb-1">
                    นำฝากเข้าบัญชีธนาคาร (Dr.) <span className="text-rose-600">*</span>
                  </label>
                  {!selectedCompanyCode ? (
                    <div className="h-[38px] px-3 rounded-lg border border-slate-200 bg-slate-50 text-slate-500 text-xs flex items-center">
                      <span>กรุณาเลือกบริษัทก่อนเพื่อแสดงบัญชีธนาคาร</span>
                    </div>
                  ) : ownCompanyAccountLabels.length > 0 || isLegacyUnchangedAccount ? (
                    <div className="relative">
                      <select
                        id="inc-account"
                        required
                        aria-invalid={belongsToOtherCompany && Boolean(matchedAnyMasterBank)}
                        value={account}
                        onChange={e => {
                          setAccount(e.target.value);
                          setFormError(null);
                        }}
                        className="w-full h-[38px] pl-3 pr-8 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-mono text-xs font-semibold text-slate-900 appearance-none cursor-pointer"
                      >
                        <option value="">-- เลือกบัญชีธนาคารที่รับเงินเข้า --</option>
                        {ownCompanyAccountLabels.map((acc, i) => (
                          <option key={`own-${i}`} value={acc}>
                            {acc}
                          </option>
                        ))}
                        {isLegacyUnchangedAccount && <option value={account}>{account} (ข้อมูลเดิม)</option>}
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                    </div>
                  ) : (
                    <div className="h-[38px] px-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-medium flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span className="truncate">ยังไม่มีบัญชีธนาคารของ {selectedCompanyCode}</span>
                    </div>
                  )}
                  {belongsToOtherCompany && matchedAnyMasterBank && (
                    <p className="text-xs text-rose-700 font-semibold mt-1">
                      บัญชีนี้สังกัดบริษัท {matchedAnyMasterBank.companyCode} ไม่ตรงกับ {selectedCompanyCode}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <SearchableCombobox
                  id="inc-project"
                  label={selectedCompanyCode ? `โครงการ / หน่วยงาน (${selectedCompanyCode})` : 'โครงการ / หน่วยงาน'}
                  required
                  value={project}
                  onChange={val => setProject(val)}
                  options={scopedProjects}
                  placeholder={selectedCompanyCode ? `เลือกโครงการของ ${selectedCompanyCode}` : 'เลือกบริษัทก่อน หรือพิมพ์ชื่อโครงการ'}
                  allowCustom={true}
                  accentColor="emerald"
                  inputClassName="min-h-[38px]"
                />

                <SearchableCombobox
                  id="inc-category"
                  label="หมวดหมู่รายรับ"
                  required
                  value={category}
                  onChange={val => setCategory(val)}
                  options={dynamicCategories}
                  placeholder="เลือกหรือพิมพ์หมวดหมู่รายรับ"
                  allowCustom={true}
                  accentColor="emerald"
                  inputClassName="min-h-[38px]"
                />
              </div>

              {!isLockedTransaction && todoTasks.length > 0 && (() => {
                const todayIso = new Date().toISOString().slice(0, 10);
                const planMatches = findCandidatePlansForEntry({
                  tasks: todoTasks,
                  disbursements: [],
                  transactions: existingTransactions,
                  todayIso,
                  entryType: 'income',
                  company: selectedCompanyCode || company,
                  project,
                  selectedPlanId: plannedTaskId,
                  excludeRecordId: editingTransaction?.id
                });
                return (
                  <PlanLinkSelectorCard
                    entryType="income"
                    matches={planMatches}
                    selectedPlanId={plannedTaskId}
                    planLinkMode={planLinkMode}
                    currentAmount={parseFloat(amount) || 0}
                    onSelectPlan={(nextPlanId) => {
                      setPlannedTaskId(nextPlanId);
                      if (!nextPlanId) return;
                      const picked = planMatches.find(m => m.summary.task.id === nextPlanId)?.summary;
                      if (!picked) return;
                      if (!description.trim()) setDescription(picked.task.title);
                      if (!amount.trim() && (picked.remainingAmount > 0 || picked.originalAmount > 0)) {
                        setAmount(String(picked.remainingAmount > 0 ? picked.remainingAmount : picked.originalAmount));
                      }
                      if (!project.trim() && picked.task.project) setProject(picked.task.project);
                      if (!category.trim() && picked.task.category === 'billing') {
                        setCategory('รับค่างวดงานตามสัญญา');
                      }
                    }}
                    onChangeMode={setPlanLinkMode}
                  />
                );
              })()}
            </div>

            {/* Zone 3 */}
            <div className="pt-4 border-t border-slate-100 space-y-3.5">
              <div className="text-xs font-semibold text-slate-600">การตรวจสอบและข้อมูลเพิ่มเติม</div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                <div>
                  <span id="inc-reconcile-label" className="font-semibold text-slate-700 block mb-1">
                    สถานะกระทบยอด Statement
                  </span>
                  <div
                    role="radiogroup"
                    aria-labelledby="inc-reconcile-label"
                    className="bg-slate-100 p-1 rounded-lg grid grid-cols-2 gap-1 h-[38px]"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={reconcileStatus === 'pending'}
                      onClick={() => setReconcileStatus('pending')}
                      className={`rounded-md text-xs font-semibold flex items-center justify-center cursor-pointer transition-all whitespace-nowrap ${
                        reconcileStatus === 'pending'
                          ? 'bg-white text-amber-800 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      รอชนสเตทเมนต์
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={reconcileStatus === 'reconciled'}
                      onClick={() => setReconcileStatus('reconciled')}
                      className={`rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                        reconcileStatus === 'reconciled'
                          ? 'bg-white text-emerald-800 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>ตรงสเตทเมนต์แล้ว</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="inc-remarks" className="font-semibold text-slate-700 block mb-1">
                    หมายเหตุเพิ่มเติม
                  </label>
                  <input
                    id="inc-remarks"
                    type="text"
                    value={remarks}
                    onChange={e => setRemarks(e.target.value)}
                    placeholder="ระบุหมายเหตุ (ถ้ามี)"
                    className="w-full h-[38px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9]"
                  />
                </div>
              </div>
            </div>
          </div>
        </form>

        {/* Sticky Bottom Actions */}
        <div className="px-5 sm:px-6 py-3.5 bg-slate-50/90 border-t border-slate-200 flex items-center justify-between gap-3 flex-wrap shrink-0 text-slate-900">
          <div className="text-xs text-slate-600 flex items-center gap-2">
            {isLockedTransaction ? (
              <>
                <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span className="text-amber-800 font-semibold">รายการที่กระทบยอด Statement แล้วถูกล็อกห้ามแก้ไขตรง</span>
              </>
            ) : (
              <span>
                ผู้บันทึก: <strong className="text-slate-800 font-semibold">{recordedBy}</strong>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={handleRequestClose}
              className="px-4 min-h-[38px] rounded-lg text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 font-semibold cursor-pointer transition-colors text-xs whitespace-nowrap"
            >
              {isInline ? 'กลับหน้ารายการ' : 'ยกเลิก'}
            </button>
            {!editingTransaction && !isLockedTransaction && (
              <button
                type="submit"
                form="income-ledger-form"
                onClick={() => {
                  saveAndContinueRef.current = true;
                }}
                className="px-3.5 min-h-[38px] rounded-lg text-[#005aa9] bg-white border border-blue-200 hover:bg-blue-50 font-semibold cursor-pointer transition-colors text-xs whitespace-nowrap"
              >
                บันทึก &amp; เพิ่มต่อ
              </button>
            )}
            {!isLockedTransaction && (
              <button
                type="submit"
                form="income-ledger-form"
                onClick={() => {
                  saveAndContinueRef.current = false;
                }}
                className="px-5 min-h-[38px] rounded-lg font-semibold text-white bg-[#009540] hover:bg-[#007e36] shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors text-xs whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                <span>{editingTransaction ? 'บันทึกการแก้ไข' : 'บันทึกรายรับ'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <UnsavedChangesDialog
        isOpen={showUnsavedConfirm}
        onStay={() => setShowUnsavedConfirm(false)}
        onDiscard={handleConfirmDiscardExit}
      />
    </div>
  );
}
