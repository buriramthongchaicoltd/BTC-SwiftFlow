import { useState, useEffect, useMemo, useRef, FormEvent } from 'react';
import { Transaction, Disbursement, TodoTask } from '../../types';
import { PlanLinkSelectorCard } from '../PlanLinkSelectorCard';
import {
  findCandidatePlansForEntry,
  mapTodoCategoryToExpenseType,
  PlanLinkMode
} from '../../utils/planForecastUtils';
import {
  X,
  Save,
  ArrowDownLeft,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  AlertTriangle,
  Lock,
  ChevronDown,
  ChevronRight,
  HelpCircle
} from 'lucide-react';
import { SearchableCombobox } from '../SearchableCombobox';
import { numberToThaiBaht, getCompanyProfile } from '../../utils/thaiBahtText';
import { mapDisbursementToAccountingCategory } from '../../utils/accounting';
import { generateCombinedPVNumber } from '../../utils/paymentUtils';
import { getActiveUserName, useActiveUser } from '../../services/userService';
import { useDatabaseSuggestions } from '../../context/DatabaseSuggestionsContext';
import {
  detectPayeeEntityType,
  findMasterBankAccountByLabel,
  findMasterCompany,
  findMasterExpenseCategory,
  findMasterPayee,
  findMasterProject,
  getBankAccountsForCompany,
  isBankAccountBelongingToCompany,
  isFundBankAccount,
  isValidThaiTaxId,
  resolveBankAccountLabel,
  useMasterData
} from '../../services/masterDataService';
import {
  EXPENSE_ONLY_CATEGORIES,
  INCOME_ONLY_CATEGORIES,
  formatThaiDateFromIso,
  getScopedProjectsForCompany,
  matchProjectForCompany,
  parseToIsoDate
} from './ledgerFormShared';
import { UnsavedChangesDialog } from './UnsavedChangesDialog';

export interface ExpenseTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    tx: Omit<Transaction, 'id' | 'createdAt'>,
    existingId?: string,
    pairedTx?: Omit<Transaction, 'id' | 'createdAt'>
  ) => void;
  editingTransaction?: Transaction | null;
  disbursements?: Disbursement[];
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

export function ExpenseTransactionModal({
  isOpen,
  onClose,
  onSave,
  editingTransaction,
  disbursements = [],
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
}: ExpenseTransactionModalProps) {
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
  const [remarks, setRemarks] = useState('');
  const [reconcileStatus, setReconcileStatus] = useState<'pending' | 'reconciled'>('pending');
  const [formError, setFormError] = useState<string | null>(null);
  const [matchedDisbursement, setMatchedDisbursement] = useState<Disbursement | null>(null);
  const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);
  const [showTaxDetails, setShowTaxDetails] = useState(false);
  const [payeeName, setPayeeName] = useState('');
  const [payeeTaxId, setPayeeTaxId] = useState('');
  const [payeeAddress, setPayeeAddress] = useState('');
  const [payeeBranch, setPayeeBranch] = useState('');
  const [payeeEntityType, setPayeeEntityType] = useState<'individual' | 'juristic' | ''>('');
  const [subTotalAmount, setSubTotalAmount] = useState('');
  const [vatAmount, setVatAmount] = useState('');
  const [whtAmount, setWhtAmount] = useState('');
  const [retentionAmount, setRetentionAmount] = useState('');
  const [taxInvoiceType, setTaxInvoiceType] = useState<
    'full_tax_invoice' | 'abbreviated' | 'receipt_no_vat' | 'non_deductible_vat' | 'none'
  >('none');
  const [taxInvoiceNo, setTaxInvoiceNo] = useState('');
  const [taxInvoiceDate, setTaxInvoiceDate] = useState('');
  const [whtFormType, setWhtFormType] = useState<'pnd3' | 'pnd53' | 'pnd1' | 'none'>('none');
  const [whtIncomeType, setWhtIncomeType] = useState('');
  const [plannedTaskId, setPlannedTaskId] = useState('');
  const [planLinkMode, setPlanLinkMode] = useState<PlanLinkMode>('close_plan');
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

  const allowFundAccounts = Boolean(editingTransaction);

  const ownAllCompanyBanks = useMemo(
    () => (selectedCompanyCode ? getBankAccountsForCompany(masterData.bankAccounts, selectedCompanyCode) : []),
    [masterData.bankAccounts, selectedCompanyCode]
  );

  const ownEligibleCompanyBanks = useMemo(
    () =>
      selectedCompanyCode
        ? getBankAccountsForCompany(masterData.bankAccounts, selectedCompanyCode, {
            excludeFunds: !allowFundAccounts
          })
        : [],
    [masterData.bankAccounts, selectedCompanyCode, allowFundAccounts]
  );

  const ownCompanyAccountLabels = useMemo(
    () => ownEligibleCompanyBanks.map(resolveBankAccountLabel).filter(Boolean),
    [ownEligibleCompanyBanks]
  );

  const hasHiddenFundAccounts =
    !allowFundAccounts && ownAllCompanyBanks.some(b => isFundBankAccount(b));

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

  const payeeOptions = useMemo(
    () =>
      suggestions.payees.map(name => {
        const bank = suggestions.getBankForPayee(name);
        return {
          value: name,
          label: name,
          subLabel: bank ? `บัญชีเดิม: ${bank}` : undefined,
          badge: bank ? 'มีประวัติบัญชี' : undefined
        };
      }),
    [suggestions]
  );

  const duplicateGlWarning = useMemo(() => {
    const cleanRef = refDocNo.trim().toLowerCase();
    if (!cleanRef || cleanRef.length < 3) return null;

    const hit = existingTransactions.find(t => {
      if (editingTransaction && t.id === editingTransaction.id) return false;
      if (t.id.startsWith('tx_fee_')) return false;
      const tDoc = (t.docNo || '').trim().toLowerCase();
      const tPv = (t.pvNo || '').trim().toLowerCase();
      const tDbm = (t.dbmNo || '').trim().toLowerCase();
      if (tDoc === cleanRef || tPv === cleanRef || tDbm === cleanRef) return true;
      if (matchedDisbursement) {
        if (t.disbursementId && t.disbursementId === matchedDisbursement.id) return true;
        if (matchedDisbursement.pvNo && tPv === matchedDisbursement.pvNo.toLowerCase()) return true;
        if (matchedDisbursement.dbmNo && tDbm === matchedDisbursement.dbmNo.toLowerCase()) return true;
      }
      return false;
    });

    if (hit) {
      return `พบรายการเอกสาร "${hit.docNo || hit.pvNo || hit.dbmNo || refDocNo}" บันทึกไว้ในสมุดบัญชี GL แล้วเมื่อ ${hit.date} (${(hit.credit || hit.debit).toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท) — หากมาจากใบขอตั้งเบิก ไม่ต้องบันทึกซ้ำครับ`;
    }

    if (matchedDisbursement && !editingTransaction && matchedDisbursement.status !== 'paid') {
      return `ใบขอตั้งเบิก "${matchedDisbursement.dbmNo}" อยู่ในระบบขอตั้งเบิกแล้ว — แนะนำให้กดจ่ายที่เมนู "บันทึกจ่ายเงิน & PV" เพื่อให้ระบบออกเลข PV และซิงก์เข้า GL อัตโนมัติ`;
    }

    return null;
  }, [refDocNo, existingTransactions, editingTransaction, matchedDisbursement]);

  const nextAutoDocNo = useMemo(
    () => generateCombinedPVNumber(disbursements, existingTransactions, date),
    [disbursements, existingTransactions, date]
  );

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setShowUnsavedConfirm(false);
    setMatchedDisbursement(null);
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
      const editAmt = (editingTransaction.credit || editingTransaction.debit || 0).toString();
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
      setRemarks(editRem);
      setReconcileStatus(editRec);
      setPayeeName(editingTransaction.payeeName || '');
      setPayeeTaxId(editingTransaction.payeeTaxId || '');
      setPayeeAddress(editingTransaction.payeeAddress || '');
      setPayeeBranch(editingTransaction.payeeBranch || '');
      setPayeeEntityType(editingTransaction.payeeEntityType || '');
      setSubTotalAmount(editingTransaction.subTotalAmount ? editingTransaction.subTotalAmount.toString() : '');
      setVatAmount(editingTransaction.vatAmount ? editingTransaction.vatAmount.toString() : '');
      setWhtAmount(editingTransaction.whtAmount ? editingTransaction.whtAmount.toString() : '');
      setRetentionAmount(editingTransaction.retentionAmount ? editingTransaction.retentionAmount.toString() : '');
      setTaxInvoiceType(
        editingTransaction.taxInvoiceType ||
          ((editingTransaction.vatAmount || 0) > 0 ? 'full_tax_invoice' : 'none')
      );
      setTaxInvoiceNo(editingTransaction.taxInvoiceNo || '');
      setTaxInvoiceDate(editingTransaction.taxInvoiceDate || '');
      setWhtFormType(editingTransaction.whtFormType || 'none');
      setWhtIncomeType(editingTransaction.whtIncomeType || '');
      setShowTaxDetails(
        Boolean(
          editingTransaction.vatAmount ||
            editingTransaction.whtAmount ||
            editingTransaction.taxInvoiceNo ||
            editingTransaction.payeeTaxId
        )
      );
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
        remarks: editRem,
        reconcileStatus: editRec
      };
    } else {
      const resolvedInitComp =
        initialCompany && initialCompany !== 'all' && initialCompany !== 'ALL'
          ? findMasterCompany(initialCompany).code
          : '';
      const ownEligibleLabels = resolvedInitComp
        ? getBankAccountsForCompany(masterData.bankAccounts, resolvedInitComp, { excludeFunds: true })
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
      const defCat = initPlanTask ? mapTodoCategoryToExpenseType(initPlanTask.category) : '';
      const defRem = initPlanTask?.description || '';

      setDate(todayIso);
      setDocNo('');
      setRefDocNo('');
      setCompany(resolvedInitComp);
      setAccount(defAcc);
      setDescription(defDesc);
      setProject(defProj);
      setAmount(defAmt);
      setRemarks(defRem);
      setReconcileStatus('pending');
      setCategory(defCat);
      setPayeeName('');
      setPayeeTaxId('');
      setPayeeAddress('');
      setPayeeBranch('');
      setPayeeEntityType('');
      setSubTotalAmount('');
      setVatAmount('');
      setWhtAmount('');
      setRetentionAmount('');
      setTaxInvoiceType('none');
      setTaxInvoiceNo('');
      setTaxInvoiceDate('');
      setWhtFormType('none');
      setWhtIncomeType('');
      setShowTaxDetails(false);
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

  const handleRefDocNoChange = (newRefDocNo: string) => {
    setRefDocNo(newRefDocNo);
    setMatchedDisbursement(null);

    if (newRefDocNo.trim().length >= 3 && disbursements.length > 0) {
      const clean = newRefDocNo.trim().toLowerCase();
      const matched = disbursements.find(
        d =>
          d.dbmNo.toLowerCase() === clean ||
          (d.pvNo && d.pvNo.toLowerCase() === clean) ||
          (d.refDocNo && d.refDocNo.toLowerCase() === clean) ||
          (d.chequeNo && d.chequeNo.toLowerCase() === clean)
      );

      if (matched) {
        setMatchedDisbursement(matched);
        const rawDate = matched.paymentDate || matched.entryDate;
        if (rawDate) setDate(parseToIsoDate(rawDate));

        const targetCompanyCode = matched.company ? findMasterCompany(matched.company).code : selectedCompanyCode;
        if (matched.company) setCompany(targetCompanyCode);

        const ownForMatched = targetCompanyCode
          ? getBankAccountsForCompany(masterData.bankAccounts, targetCompanyCode, { excludeFunds: true })
          : [];
        if (
          targetCompanyCode &&
          matched.payerAccount &&
          isBankAccountBelongingToCompany(masterData.bankAccounts, matched.payerAccount, targetCompanyCode)
        ) {
          const matchedBank = findMasterBankAccountByLabel(ownForMatched, matched.payerAccount);
          setAccount(matchedBank ? resolveBankAccountLabel(matchedBank) : '');
        } else {
          setAccount('');
        }

        const pvText = matched.pvNo ? ` / PV: ${matched.pvNo}` : '';
        const itemDesc =
          matched.items && matched.items.length > 0
            ? matched.items.map(i => i.description).filter(Boolean).join(', ')
            : '';
        const detailPart = itemDesc || matched.expenseType || 'ค่าใช้จ่ายตามใบตั้งเบิก';
        setDescription(`[ใบตั้งเบิก ${matched.dbmNo}${pvText}] ${matched.payeeName} - ${detailPart}`);

        if (matched.project) {
          const nextScoped = getScopedProjectsForCompany(
            masterData.projects,
            targetCompanyCode,
            suggestions.projects,
            projectsList
          );
          setProject(matchProjectForCompany(masterData.projects, matched.project, targetCompanyCode, nextScoped));
        }

        setCategory(mapDisbursementToAccountingCategory(matched.expenseType, matched.boqType || ''));
        if (matched.payeeName) {
          setPayeeName(matched.payeeName);
          if (matched.payeeTaxId) setPayeeTaxId(matched.payeeTaxId);
          if (matched.payeeAddress) setPayeeAddress(matched.payeeAddress);
          if (matched.payeeBranch) setPayeeBranch(matched.payeeBranch);
          if (matched.payeeEntityType) setPayeeEntityType(matched.payeeEntityType);
        }

        const netAmount =
          matched.transferAmount && matched.transferAmount > 0
            ? matched.transferAmount
            : matched.totalAmount - (matched.taxDeductionTotalAmount || 0) - (matched.retentionTotalAmount || 0);
        setAmount(netAmount > 0 ? netAmount.toString() : (matched.totalAmount || 0).toString());

        const whtText =
          matched.taxDeductionTotalAmount && matched.taxDeductionTotalAmount > 0
            ? `หัก ณ ที่จ่าย: ${matched.taxDeductionTotalAmount.toLocaleString()}`
            : '';
        const bankText = matched.payeeBankAccount
          ? `บช.ผู้รับ: ${matched.payeeBankName || ''} ${matched.payeeBankAccount}`
          : '';
        const chqText = matched.chequeNo ? `เช็ค/Ref: ${matched.chequeNo}` : '';
        setRemarks([matched.remarks, bankText, whtText, chqText].filter(Boolean).join(' | '));
      }
    }
  };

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

  const applyQuickWhtRate = (ratePct: number) => {
    if (ratePct <= 0) {
      setWhtAmount('');
      setWhtFormType('none');
      return;
    }
    const parsedSub = parseFloat(subTotalAmount) || 0;
    const parsedVat = parseFloat(vatAmount) || 0;
    const base =
      parsedSub > 0
        ? parsedSub
        : parsedVat > 0 && numAmount > parsedVat
          ? Number((numAmount - parsedVat).toFixed(2))
          : numAmount;
    if (base > 0) {
      if (parsedSub <= 0) setSubTotalAmount(base.toFixed(2));
      setWhtAmount(((base * ratePct) / 100).toFixed(2));
    }
    setWhtFormType(payeeEntityType === 'individual' ? 'pnd3' : 'pnd53');
    setShowTaxDetails(true);
  };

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

  const applyPayeeSelection = (val: string) => {
    setPayeeName(val);
    if (!val.trim()) {
      setPayeeTaxId('');
      setPayeeAddress('');
      setPayeeBranch('');
      setPayeeEntityType('');
      return;
    }
    const mp = findMasterPayee(masterData.payees, val, { includeInactive: true });
    if (mp) {
      setPayeeTaxId(mp.taxId || '');
      setPayeeAddress(mp.address || '');
      setPayeeBranch(mp.branch || '');
      setPayeeEntityType(detectPayeeEntityType(mp.name, mp.taxId, mp.entityType));
    } else {
      setPayeeTaxId('');
      setPayeeAddress('');
      setPayeeBranch('');
      setPayeeEntityType('');
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (isLockedTransaction) {
      setFormError(
        'รายการที่มาจากใบสำคัญจ่าย (PV) หรือกระทบยอด Statement แล้วไม่สามารถแก้ไขตรงได้ (ให้ใช้การกลับรายการแทน)'
      );
      return;
    }
    if (!selectedCompanyCode) {
      setFormError('กรุณาเลือกบริษัท / กิจการร่วมค้า');
      return;
    }
    if (numAmount <= 0) {
      setFormError('กรุณาระบุจำนวนเงินจ่ายที่มากกว่า 0');
      return;
    }

    const cleanPayeeTax = payeeTaxId.replace(/[\s-]/g, '').trim();
    if (cleanPayeeTax && !isValidThaiTaxId(cleanPayeeTax)) {
      setFormError('เลขประจำตัวผู้เสียภาษี 13 หลักไม่ถูกต้องตามหลักเกณฑ์กรมสรรพากร');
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

    const matchedPrimaryBank = findMasterBankAccountByLabel(ownAllCompanyBanks, account);
    if (!editingTransaction && matchedPrimaryBank && isFundBankAccount(matchedPrimaryBank)) {
      setFormError(
        'ห้ามตัดจ่ายค่าใช้จ่ายทั่วไปตรงจากบัญชีกองทุน KTSV — กรุณาใช้เมนู "โอนระหว่างบัญชี" เพื่อไถ่ถอนเข้าบัญชีออมทรัพย์ (SA) ก่อน'
      );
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
    const cleanRefDoc = refDocNo.trim();
    const cleanDesc = description.trim();
    const cleanRemarks = remarks.trim();

    const parsedVat = parseFloat(vatAmount) || 0;
    const parsedWht = parseFloat(whtAmount) || 0;
    const parsedRet = parseFloat(retentionAmount) || 0;
    const parsedSub =
      parseFloat(subTotalAmount) || Math.max(0, Number((numAmount + parsedWht + parsedRet - parsedVat).toFixed(2)));
    const effectiveWhtForm =
      parsedWht > 0
        ? whtFormType !== 'none'
          ? whtFormType
          : payeeEntityType === 'individual'
            ? 'pnd3'
            : 'pnd53'
        : 'none';

    const newTx: Omit<Transaction, 'id' | 'createdAt'> = {
      date: formattedThaiDate,
      isoDate: date,
      docNo: cleanDoc,
      refDocNo: cleanRefDoc || undefined,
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
      description: cleanDesc,
      debit: 0,
      credit: numAmount,
      subTotalAmount: parsedSub > 0 ? parsedSub : undefined,
      vatAmount: parsedVat > 0 ? parsedVat : undefined,
      whtAmount: parsedWht > 0 ? parsedWht : undefined,
      retentionAmount: parsedRet > 0 ? parsedRet : undefined,
      taxInvoiceType:
        parsedVat > 0 ? taxInvoiceType : taxInvoiceNo.trim() && taxInvoiceType !== 'none' ? taxInvoiceType : undefined,
      taxInvoiceNo: taxInvoiceNo.trim() || undefined,
      taxInvoiceDate: taxInvoiceDate.trim() || undefined,
      whtFormType: effectiveWhtForm,
      whtIncomeType: whtIncomeType.trim() || undefined,
      payeeName: payeeName.trim() || undefined,
      payeeTaxId: cleanPayeeTax || undefined,
      payeeAddress: payeeAddress.trim() || undefined,
      payeeBranch: payeeBranch.trim() || undefined,
      payeeEntityType: payeeEntityType || undefined,
      remarks: cleanRemarks,
      plannedTaskId: !matchedDisbursement && plannedTaskId ? plannedTaskId : undefined,
      planLinkMode: !matchedDisbursement && plannedTaskId ? planLinkMode : undefined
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
      setRemarks('');
      setMatchedDisbursement(null);
      setPayeeName('');
      setPayeeTaxId('');
      setPayeeAddress('');
      setPayeeBranch('');
      setPayeeEntityType('');
      setSubTotalAmount('');
      setVatAmount('');
      setWhtAmount('');
      setRetentionAmount('');
      setTaxInvoiceType('none');
      setTaxInvoiceNo('');
      setTaxInvoiceDate('');
      setWhtFormType('none');
      setWhtIncomeType('');
      setShowTaxDetails(false);
      setPlannedTaskId('');
      setPlanLinkMode('close_plan');
      setSavedNextNotice(`บันทึกรายจ่าย "${cleanDoc}" เรียบร้อย — พร้อมกรอกรายการถัดไป`);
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
        remarks: '',
        reconcileStatus
      });
      return;
    }

    onClose();
  };

  const masterExpenseNames = (masterData.expenseCategories || [])
    .filter(e => e.isActive !== false && e.kind !== 'boq')
    .map(e => e.name);

  const dynamicCategories = Array.from(
    new Set([
      ...EXPENSE_ONLY_CATEGORIES,
      ...masterExpenseNames,
      ...suggestions.txCategories.filter(
        cat =>
          !INCOME_ONLY_CATEGORIES.includes(cat) &&
          !cat.includes('โอนระหว่างบัญชี') &&
          !cat.includes('ย้ายเงินสด')
      )
    ])
  ).filter(Boolean);

  const matchedMasterCategory = findMasterExpenseCategory(masterData.expenseCategories || [], category);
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
        aria-labelledby="expense-modal-title"
        className={
          isInline
            ? 'bg-white rounded-2xl w-full flex flex-col border border-slate-200/90 shadow-sm overflow-hidden'
            : 'bg-white rounded-2xl max-w-4xl w-full border border-slate-200/90 shadow-2xl overflow-hidden max-h-[94vh] flex flex-col motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150'
        }
      >
        {/* Dedicated Expense Header */}
        <div className="bg-white text-slate-900 px-5 sm:px-6 py-3.5 flex items-center justify-between gap-3 shrink-0 border-b border-slate-200/80">
          <div className="flex items-center gap-3 min-w-0">
            {isInline && (
              <>
                <button
                  type="button"
                  onClick={handleRequestClose}
                  className="px-3 min-h-[36px] bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 border border-slate-200 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>กลับหน้ารายการ</span>
                </button>
                <div className="h-5 w-px bg-slate-200 hidden sm:block shrink-0" />
              </>
            )}
            <div
              aria-hidden="true"
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border bg-rose-50 text-rose-600 border-rose-200/80"
            >
              <ArrowDownLeft className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 id="expense-modal-title" className="text-base font-bold text-slate-900 tracking-tight truncate">
                  {editingTransaction ? 'แก้ไขรายการจ่ายเงิน (Cr.)' : 'บันทึกรายจ่าย (Cr.)'}
                </h3>
                {isDirty && <span className="text-xs font-semibold text-amber-800">· ยังไม่ได้บันทึก</span>}
              </div>
              <p className="text-xs text-slate-600 truncate mt-0.5">
                {companyProfile
                  ? `${companyProfile.logoText} · ${companyProfile.fullName}`
                  : 'ตัดจ่ายค่าใช้จ่ายนอกใบเบิก / ค่าธรรมเนียม / ดอกเบี้ยเข้าสมุดบัญชี GL'}
              </p>
            </div>
          </div>

          {!isInline && (
            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="ปิดหน้าต่าง"
              className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Form Body */}
        <form
          id="expense-ledger-form"
          onSubmit={handleSubmit}
          className={isInline ? 'bg-white text-xs text-slate-900' : 'flex-1 overflow-y-auto bg-white text-xs text-slate-900'}
        >
          {(savedNextNotice || duplicateGlWarning || formError) && (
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

              {duplicateGlWarning && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{duplicateGlWarning}</span>
                </div>
              )}
            </div>
          )}

          {/* Zone 1: What, Who, How Much */}
          <div className="px-5 sm:px-6 py-4 border-b space-y-3 bg-rose-50/40 border-rose-100">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-start">
              <div className="sm:col-span-7">
                <label htmlFor="exp-description" className="font-semibold text-slate-700 block mb-1">
                  รายละเอียดค่าใช้จ่าย / วัตถุประสงค์ <span className="text-rose-600">*</span>
                </label>
                <input
                  id="exp-description"
                  type="text"
                  required
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="เช่น ค่าวัสดุก่อสร้าง / ค่าธรรมเนียมธนาคาร / จ่ายค่าบริการ"
                  className="w-full h-[42px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/25 focus:border-rose-500 text-sm font-medium"
                />
              </div>

              <div className="sm:col-span-5">
                <label htmlFor="exp-amount" className="font-semibold text-slate-700 block mb-1">
                  จำนวนเงินจ่ายสุทธิ (บาท) <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <input
                    id="exp-amount"
                    type="number"
                    step="any"
                    required
                    aria-invalid={Boolean(formError && formError.includes('จำนวนเงิน'))}
                    value={amount}
                    onChange={e => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full h-[42px] pl-3 pr-12 bg-white border border-rose-300 text-rose-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/25 focus:border-rose-500 text-xl font-bold font-mono tabular-nums text-right [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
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
                  id="exp-payee"
                  label="ผู้รับเงิน / ร้านค้า / คู่ค้า"
                  value={payeeName}
                  onChange={applyPayeeSelection}
                  onSelectOption={opt => applyPayeeSelection(opt.value)}
                  options={payeeOptions}
                  placeholder="พิมพ์ค้นหา หรือเลือกชื่อร้านค้า/คู่ค้า (ไม่บังคับ)"
                  searchPlaceholder="ค้นหาหรือพิมพ์ชื่อร้านค้า/คู่ค้า..."
                  allowCustom={true}
                  accentColor="rose"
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
              <div className="text-xs font-semibold text-slate-600">บัญชีธนาคาร เอกสาร และงบประมาณรายจ่าย</div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label htmlFor="exp-date" className="font-semibold text-slate-700 block mb-1">
                    วันที่จ่ายเงิน <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="exp-date"
                    type="date"
                    required
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    className="w-full h-[38px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-medium tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="exp-docno" className="font-semibold text-slate-700 flex items-center gap-1 mb-1">
                    <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>เลขที่เอกสารจ่าย (PV อัตโนมัติ)</span>
                  </label>
                  <input
                    id="exp-docno"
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
                  <label htmlFor="exp-ref-docno" className="font-semibold text-slate-700 block mb-1">
                    เลขอ้างอิง / ดึงใบขอเบิก (Ref)
                  </label>
                  <input
                    id="exp-ref-docno"
                    type="text"
                    value={refDocNo}
                    onChange={e => handleRefDocNoChange(e.target.value)}
                    placeholder="ใบสั่งซื้อ (PO) / ใบแจ้งหนี้ / ใบขอตั้งเบิก (DBM) (ถ้ามี)"
                    className="w-full h-[38px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-mono font-medium placeholder:font-sans placeholder:text-slate-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
                <div>
                  <label htmlFor="exp-company" className="font-semibold text-slate-700 block mb-1">
                    บริษัท / กิจการร่วมค้า <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <select
                      id="exp-company"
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
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label htmlFor="exp-account" className="font-semibold text-slate-700">
                      ตัดจ่ายจากบัญชีธนาคาร (Cr.) <span className="text-rose-600">*</span>
                    </label>
                    {hasHiddenFundAccounts && (
                      <span
                        title='กองทุน KTSV ใช้เมนู "โอนระหว่างบัญชี" เพื่อไถ่ถอนเข้าบัญชีออมทรัพย์ (SA) ก่อน'
                        className="inline-flex items-center gap-1 text-[11px] text-slate-600 cursor-help"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">ไม่แสดงกองทุน</span>
                      </span>
                    )}
                  </div>
                  {!selectedCompanyCode ? (
                    <div className="h-[38px] px-3 rounded-lg border border-slate-200 bg-slate-50 text-slate-500 text-xs flex items-center">
                      <span>กรุณาเลือกบริษัทก่อนเพื่อแสดงบัญชีธนาคาร</span>
                    </div>
                  ) : ownCompanyAccountLabels.length > 0 || isLegacyUnchangedAccount ? (
                    <div className="relative">
                      <select
                        id="exp-account"
                        required
                        aria-invalid={belongsToOtherCompany && Boolean(matchedAnyMasterBank)}
                        value={account}
                        onChange={e => {
                          setAccount(e.target.value);
                          setFormError(null);
                        }}
                        className="w-full h-[38px] pl-3 pr-8 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-mono text-xs font-semibold text-slate-900 appearance-none cursor-pointer"
                      >
                        <option value="">-- เลือกบัญชีธนาคารที่ตัดจ่าย --</option>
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
                  id="exp-project"
                  label={selectedCompanyCode ? `โครงการ / หน่วยงาน (${selectedCompanyCode})` : 'โครงการ / หน่วยงาน'}
                  required
                  value={project}
                  onChange={val => setProject(val)}
                  options={scopedProjects}
                  placeholder={selectedCompanyCode ? `เลือกโครงการของ ${selectedCompanyCode}` : 'เลือกบริษัทก่อน หรือพิมพ์ชื่อโครงการ'}
                  allowCustom={true}
                  accentColor="rose"
                  inputClassName="min-h-[38px]"
                />

                <SearchableCombobox
                  id="exp-category"
                  label="หมวดหมู่ค่าใช้จ่าย"
                  required
                  value={category}
                  onChange={val => setCategory(val)}
                  options={dynamicCategories}
                  placeholder="เลือกหรือพิมพ์หมวดหมู่ค่าใช้จ่าย"
                  allowCustom={true}
                  accentColor="rose"
                  inputClassName="min-h-[38px]"
                />
              </div>

              {!isLockedTransaction && todoTasks.length > 0 && (() => {
                const todayIso = new Date().toISOString().slice(0, 10);
                const planMatches = findCandidatePlansForEntry({
                  tasks: todoTasks,
                  disbursements,
                  transactions: existingTransactions,
                  todayIso,
                  entryType: 'expense',
                  company: selectedCompanyCode || company,
                  project,
                  selectedPlanId: plannedTaskId,
                  excludeRecordId: editingTransaction?.id
                });
                return (
                  <PlanLinkSelectorCard
                    entryType="expense"
                    matches={planMatches}
                    selectedPlanId={plannedTaskId}
                    planLinkMode={planLinkMode}
                    currentAmount={parseFloat(amount) || 0}
                    disabledReason={
                      matchedDisbursement
                        ? `อ้างอิงใบขอตั้งเบิก ${matchedDisbursement.dbmNo} แล้ว (การตัดยอดแผนอิงตาม DBM เพื่อไม่ให้หักซ้ำ)`
                        : undefined
                    }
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
                      if (!category.trim()) {
                        const mappedCat = mapTodoCategoryToExpenseType(picked.task.category);
                        if (mappedCat) setCategory(mappedCat);
                      }
                    }}
                    onChangeMode={setPlanLinkMode}
                  />
                );
              })()}

              {matchedMasterCategory && (
                <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs flex items-center justify-between flex-wrap gap-2 text-slate-600">
                  <span>
                    หมวดหลัก: <strong className="text-slate-800">{matchedMasterCategory.parentCategory}</strong> ·{' '}
                    <span className="font-mono text-[#005aa9] font-semibold tabular-nums">
                      VAT {Math.round((matchedMasterCategory.defaultVatRate ?? 0) * 100)}% / WHT{' '}
                      {Math.round((matchedMasterCategory.defaultWhtRate ?? 0) * 100)}%
                    </span>
                  </span>
                  {(matchedMasterCategory.defaultWhtRate ?? 0) > 0 && !remarks.includes('WHT') && (
                    <button
                      type="button"
                      onClick={() => {
                        const whtPct = Math.round((matchedMasterCategory.defaultWhtRate ?? 0) * 100);
                        const vatPct = Math.round((matchedMasterCategory.defaultVatRate ?? 0) * 100);
                        const tag = `เกณฑ์ภาษี: WHT ${whtPct}% / VAT ${vatPct}%`;
                        setRemarks(prev => (prev.trim() ? `${prev.trim()} | ${tag}` : tag));
                      }}
                      className="text-[#005aa9] hover:underline font-semibold cursor-pointer whitespace-nowrap"
                    >
                      + แนบเกณฑ์ภาษี
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Zone 3 */}
            <div className="pt-4 border-t border-slate-100 space-y-3.5">
              <div className="text-xs font-semibold text-slate-600">การตรวจสอบและข้อมูลเพิ่มเติม</div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                <div>
                  <span id="exp-reconcile-label" className="font-semibold text-slate-700 block mb-1">
                    สถานะกระทบยอด Statement
                  </span>
                  <div
                    role="radiogroup"
                    aria-labelledby="exp-reconcile-label"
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
                  <label htmlFor="exp-remarks" className="font-semibold text-slate-700 block mb-1">
                    หมายเหตุเพิ่มเติม
                  </label>
                  <input
                    id="exp-remarks"
                    type="text"
                    value={remarks}
                    onChange={e => setRemarks(e.target.value)}
                    placeholder="ระบุหมายเหตุ (ถ้ามี)"
                    className="w-full h-[38px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9]"
                  />
                </div>
              </div>
            </div>

            {/* Expense Tax Strip (VAT ซื้อ & หัก ณ ที่จ่าย ภ.ง.ด.) */}
            <div className="pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <button
                  type="button"
                  aria-expanded={showTaxDetails}
                  onClick={() => setShowTaxDetails(prev => !prev)}
                  className="inline-flex items-center gap-1.5 py-1 text-xs font-semibold text-[#005aa9] hover:text-blue-800 cursor-pointer rounded"
                >
                  {showTaxDetails ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  <span>ข้อมูลภาษีฝั่งจ่าย (VAT ซื้อ / หัก ณ ที่จ่าย ภ.ง.ด.)</span>
                  {(parseFloat(vatAmount) > 0 || parseFloat(whtAmount) > 0) && (
                    <span className="text-[11px] font-mono text-slate-600 tabular-nums ml-1">
                      · {parseFloat(vatAmount) > 0 ? `VAT ${Number(vatAmount).toLocaleString()} ` : ''}
                      {parseFloat(whtAmount) > 0 ? `WHT ${Number(whtAmount).toLocaleString()}` : ''}
                    </span>
                  )}
                </button>

                {numAmount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const base = Number((numAmount / 1.07).toFixed(2));
                      const vat = Number((numAmount - base).toFixed(2));
                      setSubTotalAmount(base.toFixed(2));
                      setVatAmount(vat.toFixed(2));
                      setTaxInvoiceType('full_tax_invoice');
                      setShowTaxDetails(true);
                    }}
                    className="text-xs font-semibold text-[#005aa9] hover:underline cursor-pointer whitespace-nowrap py-1 rounded"
                  >
                    ถอด VAT 7% จากยอดสุทธิ
                  </button>
                )}
              </div>

              {showTaxDetails && (
                <div className="mt-3 pt-3 border-t border-slate-100 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-semibold text-slate-600">คำนวณหัก ณ ที่จ่ายด่วน</span>
                    <div className="flex items-center gap-1.5">
                      {[0, 1, 3, 5].map(pct => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => applyQuickWhtRate(pct)}
                          className="px-2.5 min-h-[30px] rounded-md bg-slate-50 border border-slate-200 hover:border-[#005aa9] hover:text-[#005aa9] font-mono font-semibold text-xs cursor-pointer transition-colors"
                        >
                          {pct === 0 ? 'ไม่หัก' : `${pct}%`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label htmlFor="exp-sub-total" className="block font-semibold text-slate-700 mb-1">
                        ยอดก่อน VAT
                      </label>
                      <input
                        id="exp-sub-total"
                        type="number"
                        step="any"
                        value={subTotalAmount}
                        onChange={e => setSubTotalAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full h-[38px] px-2.5 bg-white border border-slate-300 rounded-lg font-mono tabular-nums text-right focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="exp-vat" className="block font-semibold text-slate-700 mb-1">
                        ภาษีซื้อ VAT 7%
                      </label>
                      <input
                        id="exp-vat"
                        type="number"
                        step="any"
                        value={vatAmount}
                        onChange={e => setVatAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full h-[38px] px-2.5 bg-white border border-slate-300 rounded-lg font-mono tabular-nums text-right focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="exp-wht" className="block font-semibold text-slate-700 mb-1">
                        หัก ณ ที่จ่าย (WHT)
                      </label>
                      <input
                        id="exp-wht"
                        type="number"
                        step="any"
                        value={whtAmount}
                        onChange={e => setWhtAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full h-[38px] px-2.5 bg-white border border-slate-300 rounded-lg font-mono tabular-nums text-right focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="exp-wht-form" className="block font-semibold text-slate-700 mb-1">
                        แบบยื่น ภ.ง.ด.
                      </label>
                      <div className="relative">
                        <select
                          id="exp-wht-form"
                          value={whtFormType}
                          onChange={e => setWhtFormType(e.target.value as typeof whtFormType)}
                          className="w-full h-[38px] pl-2.5 pr-7 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 appearance-none cursor-pointer"
                        >
                          <option value="none">ไม่หัก ณ ที่จ่าย</option>
                          <option value="pnd53">ภ.ง.ด.53</option>
                          <option value="pnd3">ภ.ง.ด.3</option>
                          <option value="pnd1">ภ.ง.ด.1</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="exp-tax-type" className="block font-semibold text-slate-700 mb-1">
                        ประเภทใบกำกับภาษีซื้อ
                      </label>
                      <div className="relative">
                        <select
                          id="exp-tax-type"
                          value={taxInvoiceType}
                          onChange={e => setTaxInvoiceType(e.target.value as typeof taxInvoiceType)}
                          className="w-full h-[38px] pl-2.5 pr-7 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 appearance-none cursor-pointer"
                        >
                          <option value="full_tax_invoice">ใบกำกับภาษีเต็มรูป</option>
                          <option value="non_deductible_vat">ภาษีซื้อต้องห้าม</option>
                          <option value="receipt_no_vat">ไม่มี VAT / ใบเสร็จ</option>
                          <option value="none">ไม่มีเอกสาร</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="exp-tax-no" className="block font-semibold text-slate-700 mb-1">
                        เลขที่ใบกำกับภาษี
                      </label>
                      <input
                        id="exp-tax-no"
                        type="text"
                        value={taxInvoiceNo}
                        onChange={e => setTaxInvoiceNo(e.target.value)}
                        placeholder="เลขที่เอกสาร"
                        className="w-full h-[38px] px-2.5 bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                      />
                    </div>
                    <div>
                      <label htmlFor="exp-tax-date" className="block font-semibold text-slate-700 mb-1">
                        วันที่ใบกำกับภาษี
                      </label>
                      <input
                        id="exp-tax-date"
                        type="text"
                        value={taxInvoiceDate}
                        onChange={e => setTaxInvoiceDate(e.target.value)}
                        placeholder="วว/ดด/ปปปป"
                        className="w-full h-[38px] px-2.5 bg-white border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                    <div>
                      <label htmlFor="exp-payee-taxid" className="block font-semibold text-slate-700 mb-1">
                        เลขผู้เสียภาษี 13 หลัก
                      </label>
                      <input
                        id="exp-payee-taxid"
                        type="text"
                        aria-invalid={Boolean(payeeTaxId.trim() && !isValidThaiTaxId(payeeTaxId))}
                        value={payeeTaxId}
                        onChange={e => setPayeeTaxId(e.target.value)}
                        placeholder="0xxxxxxxxxxxx"
                        className={`w-full h-[38px] px-2.5 bg-white border rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 ${
                          payeeTaxId.trim() && !isValidThaiTaxId(payeeTaxId) ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                        }`}
                      />
                      {payeeTaxId.trim() && !isValidThaiTaxId(payeeTaxId) && (
                        <p className="text-[11px] text-rose-700 font-medium mt-1">
                          กรุณากรอกเลขผู้เสียภาษี 13 หลักให้ถูกต้อง
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="exp-payee-entity" className="block font-semibold text-slate-700 mb-1">
                        ประเภทผู้เสียภาษี
                      </label>
                      <div className="relative">
                        <select
                          id="exp-payee-entity"
                          value={payeeEntityType}
                          onChange={e => setPayeeEntityType(e.target.value as 'juristic' | 'individual' | '')}
                          className="w-full h-[38px] pl-2.5 pr-7 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 appearance-none cursor-pointer"
                        >
                          <option value="">-- เลือกประเภทผู้เสียภาษี --</option>
                          <option value="juristic">นิติบุคคล (ภ.ง.ด.53)</option>
                          <option value="individual">บุคคลธรรมดา (ภ.ง.ด.3)</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="exp-wht-income" className="block font-semibold text-slate-700 mb-1">
                        ประเภทเงินได้ (50 ทวิ)
                      </label>
                      <input
                        id="exp-wht-income"
                        type="text"
                        value={whtIncomeType}
                        onChange={e => setWhtIncomeType(e.target.value)}
                        placeholder="ค่าจ้างทำของ / บริการ"
                        className="w-full h-[38px] px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </form>

        {/* Sticky Bottom Actions */}
        <div className="px-5 sm:px-6 py-3.5 bg-slate-50/90 border-t border-slate-200 flex items-center justify-between gap-3 flex-wrap shrink-0 text-slate-900">
          <div className="text-xs text-slate-600 flex items-center gap-2">
            {isLockedTransaction ? (
              <>
                <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span className="text-amber-800 font-semibold">
                  รายการที่กระทบยอด Statement แล้ว หรือมาจาก PV ถูกล็อกห้ามแก้ไขตรง
                </span>
              </>
            ) : (
              <span>
                ผู้บันทึก: <strong className="text-slate-800 font-semibold">{recordedBy}</strong>
                {!editingTransaction && (
                  <span className="hidden sm:inline text-slate-500"> · รายการจากใบเบิก DBM ให้จ่ายที่หน้า PV</span>
                )}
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
                form="expense-ledger-form"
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
                form="expense-ledger-form"
                onClick={() => {
                  saveAndContinueRef.current = false;
                }}
                className="px-5 min-h-[38px] rounded-lg font-semibold text-white bg-rose-600 hover:bg-rose-700 shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors text-xs whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                <span>{editingTransaction ? 'บันทึกการแก้ไข' : 'บันทึกรายจ่าย'}</span>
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
