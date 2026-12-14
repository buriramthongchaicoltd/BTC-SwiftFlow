import { useState, useEffect, useMemo, useRef, FormEvent } from 'react';
import { Disbursement, DisbursementItem, DisbursementAttachment, TodoTask, Transaction } from '../types';
import { PlanLinkSelectorCard } from './PlanLinkSelectorCard';
import {
  computePlanSummary,
  findCandidatePlansForEntry,
  mapTodoCategoryToExpenseType,
  PlanLinkMode
} from '../utils/planForecastUtils';
import { 
  X, Plus, Trash2, FileText, Building2, ChevronDown,
  Send, CheckCircle2, Percent, Paperclip, AlertCircle, Lock,
  ArrowLeft, AlertTriangle
} from 'lucide-react';
import { SignatureActionModal } from './SignatureActionModal';
import { FileUploadZone } from './FileUploadZone';
import { SearchableCombobox } from './SearchableCombobox';
import { numberToThaiBaht } from '../utils/thaiBahtText';
import { getActiveUserName, useActiveUser } from '../services/userService';
import { useDatabaseSuggestions } from '../context/DatabaseSuggestionsContext';
import { deleteFileFromDrive } from '../services/googleDriveService';
import { STANDARD_EXPENSE_CATEGORIES } from '../utils/accounting';
import { generateSequentialDbmNo } from '../utils/paymentUtils';
import { formatThaiDateDisplay } from '../services/btcFlowWorkspaceService';
import {
  detectPayeeEntityType,
  findMasterCompany,
  findMasterExpenseCategory,
  findMasterPayee,
  findMasterProject,
  getCompanyThemePreset,
  isValidThaiTaxId,
  useMasterData
} from '../services/masterDataService';

interface NewDisbursementModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (disbursement: Omit<Disbursement, 'id'>, existingId?: string) => void;
  editingDisbursement?: Disbursement | null;
  disbursements?: Disbursement[];
  transactions?: Transaction[];
  todoTasks?: TodoTask[];
  initialPlanTask?: TodoTask | null;
  initialDisbursement?: Partial<Disbursement> | null;
  projectsList: string[];
  companiesList: string[];
  accountsList: string[];
  layoutMode?: 'modal' | 'inline';
  backLabel?: string;
  onDirtyChange?: (isDirty: boolean) => void;
}

export function NewDisbursementModal({
  isOpen,
  onClose,
  onSave,
  editingDisbursement,
  disbursements = [],
  transactions = [],
  todoTasks = [],
  initialPlanTask = null,
  initialDisbursement = null,
  projectsList,
  companiesList,
  accountsList,
  layoutMode = 'modal',
  backLabel = 'กลับหน้ารายการ',
  onDirtyChange
}: NewDisbursementModalProps) {
  const { activeUserName } = useActiveUser();
  const lockedRequesterName = (activeUserName || getActiveUserName()).trim();

  // Standard BOQ Work Categories
  const standardBoqCategories = [
    'งานโครงสร้างและวัสดุ',
    'งานผิวทางแอสฟัลต์ติกคอนกรีต',
    'งานทางเท้าและท่อระบายน้ำ',
    'งานสะพานและท่อเหลี่ยม',
    'งานกำแพงกันดิน MSE Wall',
    'งานไฟฟ้าส่องสว่างและป้ายจราจร',
    'งานบำรุงรักษาเครื่องจักรและยานพาหนะ',
    'งานเบ็ดเตล็ดและอำนวยความสะดวก'
  ];

  // Standard Expense Categories (12 core company categories)
  const standardExpenseCategories = [...STANDARD_EXPENSE_CATEGORIES];

  // Real database suggestions engine & Master Data store
  const suggestions = useDatabaseSuggestions();
  const masterData = useMasterData();

  const activeMasterCompanies = useMemo(
    () => masterData.companies.filter(c => c.isActive !== false),
    [masterData.companies]
  );

  const isLockedDisbursement = Boolean(
    editingDisbursement &&
    (editingDisbursement.status === 'approved' ||
      editingDisbursement.status === 'paid' ||
      editingDisbursement.status === 'cancelled')
  );

  const generateCompanyDbmNo = (companyCode: string, dateStr?: string) => {
    return generateSequentialDbmNo(disbursements, companyCode, dateStr);
  };

  const formatMasterProjectLabel = (p: { name: string; code?: string }) =>
    p.code ? `${p.name} (${p.code})` : p.name;

  // [ 2. กรอกข้อมูลเอกสาร ]
  const [recordedBy, setRecordedBy] = useState(() => lockedRequesterName);
  const [dbmNo, setDbmNo] = useState('');
  const [refDocNo, setRefDocNo] = useState('');
  const [company, setCompany] = useState('');
  const [entryDate, setEntryDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [expenseType, setExpenseType] = useState('');
  const [boqType, setBoqType] = useState('');
  const [payeeName, setPayeeName] = useState('');
  const [payeeBankAccount, setPayeeBankAccount] = useState('');
  const [payeeTaxId, setPayeeTaxId] = useState('');
  const [payeeAddress, setPayeeAddress] = useState('');
  const [payeeBranch, setPayeeBranch] = useState('');
  const [payeeEntityType, setPayeeEntityType] = useState<'individual' | 'juristic' | ''>('');
  const [taxInvoiceType, setTaxInvoiceType] = useState<NonNullable<Disbursement['taxInvoiceType']>>('none');
  const [taxInvoiceNo, setTaxInvoiceNo] = useState('');
  const [taxInvoiceDate, setTaxInvoiceDate] = useState('');
  const [whtFormType, setWhtFormType] = useState<'pnd3' | 'pnd53' | 'pnd1' | 'none'>('none');
  const [whtIncomeType, setWhtIncomeType] = useState('');
  const [project, setProject] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [remarks, setRemarks] = useState('');

  const selectedCompanyRecord = useMemo(() => {
    const cleanVal = company.trim();
    if (!cleanVal) return null;
    const exactActive = activeMasterCompanies.find(
      c => c.code.toUpperCase() === cleanVal.toUpperCase() || c.name.toLowerCase() === cleanVal.toLowerCase()
    );
    return exactActive || findMasterCompany(cleanVal);
  }, [company, activeMasterCompanies]);

  const selectedCompanyCode = selectedCompanyRecord?.code || '';
  const selectedCompanyTheme = getCompanyThemePreset(selectedCompanyRecord?.themeColor, selectedCompanyCode || undefined);
  const isSelectedCompanyRegistered = Boolean(
    selectedCompanyCode &&
    activeMasterCompanies.some(
      c => c.code.toUpperCase() === selectedCompanyCode.toUpperCase()
    )
  );

  // Scoped project suggestions: strictly exclude MasterProjects registered to a DIFFERENT company
  const mergedProjects = useMemo(() => {
    if (!selectedCompanyCode) return [];
    const ownMasterProjects = masterData.projects
      .filter(p => p.status === 'active' && p.companyCode.toUpperCase() === selectedCompanyCode.toUpperCase())
      .map(formatMasterProjectLabel);

    const otherCompanyProjects = new Set(
      masterData.projects
        .filter(p => p.companyCode.toUpperCase() !== selectedCompanyCode.toUpperCase())
        .map(p => formatMasterProjectLabel(p).toLowerCase())
    );

    const historicalFallback = (suggestions.projects.length > 0
      ? suggestions.projects
      : projectsList
    ).filter(label => {
      if (!label) return false;
      if (otherCompanyProjects.has(label.toLowerCase())) return false;
      const matched = findMasterProject(masterData.projects, label);
      if (matched && matched.companyCode.toUpperCase() !== selectedCompanyCode.toUpperCase()) {
        return false;
      }
      return true;
    });

    return Array.from(new Set([...ownMasterProjects, ...historicalFallback])).filter(Boolean);
  }, [masterData.projects, selectedCompanyCode, suggestions.projects, projectsList]);

  const matchedMasterProject = useMemo(
    () => findMasterProject(masterData.projects, project),
    [masterData.projects, project]
  );

  const hasProjectCompanyMismatch = Boolean(
    selectedCompanyCode &&
    matchedMasterProject &&
    matchedMasterProject.companyCode.toUpperCase() !== selectedCompanyCode.toUpperCase()
  );

  const mergedPayees = suggestions.payees;

  // ตัวเลือกผู้รับเงินพร้อมแสดงเลขบัญชีและสถานะประวัติใน Dropdown ทันที
  const payeeOptions = useMemo(() => {
    return mergedPayees.map(name => {
      const bank = suggestions.getBankForPayee(name);
      return {
        value: name,
        label: name,
        subLabel: bank ? `🏦 บัญชี: ${bank}` : undefined,
        badge: bank ? 'มีประวัติบัญชี' : undefined
      };
    });
  }, [mergedPayees, suggestions]);

  const matchedMasterPayee = useMemo(
    () => (payeeName.trim() ? findMasterPayee(masterData.payees, payeeName, { includeInactive: true }) : undefined),
    [masterData.payees, payeeName]
  );

  const hasRegisteredPayeeBank = Boolean(
    matchedMasterPayee?.bankAccount && matchedMasterPayee.bankAccount.trim()
  );

  const mergedExpenses = useMemo(() => {
    const merged = [
      ...standardExpenseCategories,
      ...suggestions.expenseTypes,
    ].map(item => item.trim()).filter(Boolean);
    return Array.from(new Set(merged));
  }, [suggestions.expenseTypes]);

  const mergedBoqs = useMemo(() => {
    return Array.from(new Set([...suggestions.boqTypes, ...standardBoqCategories].map(s => s.trim()).filter(Boolean)));
  }, [suggestions.boqTypes]);

  const matchedExpenseCategory = useMemo(
    () =>
      findMasterExpenseCategory(masterData.expenseCategories || [], expenseType) ||
      findMasterExpenseCategory(masterData.expenseCategories || [], boqType),
    [masterData.expenseCategories, expenseType, boqType]
  );

  // Structured Items: description, unitPrice, quantity, amount, vatRate, withholdingTaxRate
  const [items, setItems] = useState<DisbursementItem[]>([
    { description: '', quantity: 1, unitPrice: 0, amount: 0, vatRate: 0, withholdingTaxRate: 0 }
  ]);

  // Attachments
  const [attachments, setAttachments] = useState<DisbursementAttachment[]>([]);

  // [ 3. ลงนามสดผู้ขอเบิก (Requester Live Signature) ]
  const [requesterSignature, setRequesterSignature] = useState('');
  const [showSignModal, setShowSignModal] = useState(false);

  // Keep existing finance fields untouched if editing
  const [payerAccount, setPayerAccount] = useState('');
  const [chequeNo, setChequeNo] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [transferAmount, setTransferAmount] = useState<number | undefined>(undefined);
  const [fee, setFee] = useState<number>(0);
  const [documentLink, setDocumentLink] = useState<string | undefined>(undefined);
  const [financeRecordedBy, setFinanceRecordedBy] = useState<string | undefined>(undefined);
  const [status, setStatus] = useState<Disbursement['status']>('pending_review');
  const [plannedTaskId, setPlannedTaskId] = useState<string>('');
  const [planLinkMode, setPlanLinkMode] = useState<PlanLinkMode>('deduct_balance');
  const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);
  const [showZeroConfirm, setShowZeroConfirm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const initialSnapshotRef = useRef<string>('');
  const initializedForKeyRef = useRef<string>('');
  const sessionUploadedDriveIdsRef = useRef<string[]>([]);
  const formAlertRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (formError) {
      formAlertRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [formError]);

  const cleanupUnsavedSessionUploads = () => {
    const ids = [...sessionUploadedDriveIdsRef.current];
    sessionUploadedDriveIdsRef.current = [];
    ids.forEach(fid => {
      deleteFileFromDrive(fid).catch(console.error);
    });
  };

  const buildSnapshot = (s: {
    dbmNo: string;
    refDocNo: string;
    company: string;
    entryDate: string;
    dueDate: string;
    expenseType: string;
    boqType: string;
    payeeName: string;
    payeeBankAccount: string;
    project: string;
    paymentMethod: string;
    remarks: string;
    items: DisbursementItem[];
    attachments: DisbursementAttachment[];
    requesterSignature: string;
  }) => JSON.stringify(s);

  useEffect(() => {
    if (!isOpen) {
      initializedForKeyRef.current = '';
      initialSnapshotRef.current = '';
      sessionUploadedDriveIdsRef.current = [];
      setShowUnsavedConfirm(false);
      setShowZeroConfirm(false);
      setFormError(null);
      return;
    }

    const initKey = editingDisbursement
      ? `edit:${editingDisbursement.id}`
      : initialDisbursement?.procurementBillingSourceId
        ? `billing:${initialDisbursement.procurementBillingSourceId}`
        : initialDisbursement?.procurementIpcSourceId
          ? `ipc:${initialDisbursement.procurementIpcSourceId}`
      : initialPlanTask
        ? `plan:${initialPlanTask.id}`
        : 'new';
    if (initializedForKeyRef.current === initKey) {
      return;
    }
    initializedForKeyRef.current = initKey;
    setFormError(null);

    if (editingDisbursement) {
      const nextItems = editingDisbursement.items && editingDisbursement.items.length > 0
        ? editingDisbursement.items.map(it => ({
            description: it.description || '',
            quantity: it.quantity || 1,
            unitPrice: it.unitPrice || it.amount || 0,
            amount: it.amount || 0,
            vatRate: it.vatRate || 0,
            withholdingTaxRate: it.withholdingTaxRate || 0
          }))
        : [{ description: editingDisbursement.expenseType || '', quantity: 1, unitPrice: editingDisbursement.totalAmount, amount: editingDisbursement.totalAmount, vatRate: 0, withholdingTaxRate: 0 }];

      const nextDbmNo = editingDisbursement.dbmNo || '';
      const nextRefDocNo = editingDisbursement.refDocNo || '';
      const resolvedCompany = editingDisbursement.company ? findMasterCompany(editingDisbursement.company) : null;
      const nextCompany = resolvedCompany
        ? (activeMasterCompanies.some(c => c.code.toUpperCase() === resolvedCompany.code.toUpperCase())
            ? resolvedCompany.code
            : (editingDisbursement.company || ''))
        : '';
      const nextEntryDate = formatThaiDateDisplay(editingDisbursement.entryDate, '');
      const nextDueDate = formatThaiDateDisplay(editingDisbursement.dueDate, '');
      const nextExpenseType = editingDisbursement.expenseType || '';
      const nextBoqType = editingDisbursement.boqType || editingDisbursement.expenseType || '';
      const nextPayeeName = editingDisbursement.payeeName || '';
      const nextPayeeBankAccount = editingDisbursement.payeeBankAccount || '';
      const nextProject = editingDisbursement.project || '';
      const nextPaymentMethod = editingDisbursement.paymentMethod || '';
      const nextRemarks = editingDisbursement.remarks || '';
      const nextAttachments = editingDisbursement.attachments || [];
      const nextSig = editingDisbursement.requesterSignature || '';

      setRecordedBy(editingDisbursement.recordedBy || lockedRequesterName);
      setDbmNo(nextDbmNo);
      setRefDocNo(nextRefDocNo);
      setCompany(nextCompany);
      setEntryDate(nextEntryDate);
      setDueDate(nextDueDate);
      setExpenseType(nextExpenseType);
      setBoqType(nextBoqType);
      setPayeeName(nextPayeeName);
      setPayeeBankAccount(nextPayeeBankAccount);
      const matchedEditPayee = findMasterPayee(masterData.payees, nextPayeeName, { includeInactive: true });
      setPayeeTaxId(editingDisbursement.payeeTaxId || matchedEditPayee?.taxId || '');
      setPayeeAddress(editingDisbursement.payeeAddress || matchedEditPayee?.address || '');
      setPayeeBranch(editingDisbursement.payeeBranch || matchedEditPayee?.branch || '');
      setPayeeEntityType(
        editingDisbursement.payeeEntityType ||
        (matchedEditPayee ? detectPayeeEntityType(matchedEditPayee.name, matchedEditPayee.taxId, matchedEditPayee.entityType) : '')
      );
      setTaxInvoiceType(
        editingDisbursement.taxInvoiceType ||
        ((editingDisbursement.vatTotalAmount || 0) > 0 ? 'full_tax_invoice' : 'none')
      );
      setTaxInvoiceNo(editingDisbursement.taxInvoiceNo || '');
      setTaxInvoiceDate(editingDisbursement.taxInvoiceDate ? formatThaiDateDisplay(editingDisbursement.taxInvoiceDate, '') : '');
      setWhtFormType(
        editingDisbursement.whtFormType ||
        ((editingDisbursement.taxDeductionTotalAmount || 0) > 0
          ? (editingDisbursement.payeeEntityType === 'individual' ? 'pnd3' : 'pnd53')
          : 'none')
      );
      setWhtIncomeType(editingDisbursement.whtIncomeType || '');
      setProject(nextProject);
      setPaymentMethod(nextPaymentMethod);
      setRemarks(nextRemarks);
      setItems(nextItems);
      setAttachments(nextAttachments);
      setRequesterSignature(nextSig);
      setPayerAccount(editingDisbursement.payerAccount || '');
      setChequeNo(editingDisbursement.chequeNo || '');
      setPaymentDate(formatThaiDateDisplay(editingDisbursement.paymentDate, ''));
      setTransferAmount(editingDisbursement.transferAmount);
      setFee(editingDisbursement.fee || 0);
      setDocumentLink(editingDisbursement.documentLink);
      setFinanceRecordedBy(editingDisbursement.financeRecordedBy);
      setStatus(editingDisbursement.status || 'pending_review');
      setPlannedTaskId(editingDisbursement.plannedTaskId || '');
      setPlanLinkMode(editingDisbursement.planLinkMode || 'deduct_balance');

      initialSnapshotRef.current = buildSnapshot({
        dbmNo: nextDbmNo,
        refDocNo: nextRefDocNo,
        company: nextCompany,
        entryDate: nextEntryDate,
        dueDate: nextDueDate,
        expenseType: nextExpenseType,
        boqType: nextBoqType,
        payeeName: nextPayeeName,
        payeeBankAccount: nextPayeeBankAccount,
        project: nextProject,
        paymentMethod: nextPaymentMethod,
        remarks: nextRemarks,
        items: nextItems,
        attachments: nextAttachments,
        requesterSignature: nextSig
      });
    } else {
      // Initialize fresh new voucher (or prefill from initialPlanTask if triggered from Expense Plan)
      const today = new Date();
      const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const thaiYear = today.getFullYear() + 543;
      const formattedDate = `${today.getDate()}/${today.getMonth() + 1}/${thaiYear}`;

      let initCompany = '';
      let initDbmNo = '';
      let initEntryDate = formattedDate;
      let initDueDate = '';
      let initProject = '';
      let initExpenseType = '';
      let initRemarks = '';
      let initPlannedId = '';
      let initRefDocNo = '';
      let nextItems: DisbursementItem[] = [{ description: '', quantity: 1, unitPrice: 0, amount: 0, vatRate: 0, withholdingTaxRate: 0 }];

      if (initialPlanTask) {
        const planSummary = computePlanSummary(initialPlanTask, disbursements, transactions, todayIso);
        const targetAmt = planSummary.remainingAmount > 0 ? planSummary.remainingAmount : Number(initialPlanTask.amount || 0);
        if (initialPlanTask.company?.trim()) {
          const matchedComp = findMasterCompany(initialPlanTask.company);
          initCompany = matchedComp?.code || initialPlanTask.company;
          if (initCompany) {
            initDbmNo = generateSequentialDbmNo(disbursements, initCompany, formattedDate);
          }
        }
        initDueDate = formatThaiDateDisplay(initialPlanTask.dueDate, '');
        initProject = initialPlanTask.project || '';
        initExpenseType = mapTodoCategoryToExpenseType(initialPlanTask.category);
        initRemarks = initialPlanTask.description || '';
        initPlannedId = initialPlanTask.id;
        nextItems = [{
          description: initialPlanTask.title || '',
          quantity: 1,
          unitPrice: targetAmt,
          amount: targetAmt,
          vatRate: 0,
          withholdingTaxRate: 0
        }];
      }
      if (initialDisbursement) {
        initCompany = initialDisbursement.company || initCompany;
        initEntryDate = formatThaiDateDisplay(initialDisbursement.entryDate, formattedDate);
        initDbmNo = generateSequentialDbmNo(disbursements, initCompany, initEntryDate);
        initDueDate = formatThaiDateDisplay(initialDisbursement.dueDate, '');
        initProject = initialDisbursement.project || initProject;
        initExpenseType = initialDisbursement.expenseType || initExpenseType;
        initRemarks = initialDisbursement.remarks || initRemarks;
        initRefDocNo = initialDisbursement.refDocNo || '';
        nextItems = initialDisbursement.items?.length ? initialDisbursement.items : nextItems;
      }

      setRecordedBy(lockedRequesterName);
      setDbmNo(initDbmNo);
      setRefDocNo(initRefDocNo);
      setCompany(initCompany);
      setEntryDate(initEntryDate);
      setDueDate(initDueDate);
      setExpenseType(initExpenseType);
      setBoqType(initialDisbursement?.boqType || '');
      setPayeeName(initialDisbursement?.payeeName || '');
      setPayeeBankAccount(initialDisbursement?.payeeBankAccount || '');
      setPayeeTaxId(initialDisbursement?.payeeTaxId || '');
      setPayeeAddress(initialDisbursement?.payeeAddress || '');
      setPayeeBranch(initialDisbursement?.payeeBranch || '');
      setPayeeEntityType(initialDisbursement?.payeeEntityType || '');
      setTaxInvoiceType(initialDisbursement?.taxInvoiceType || 'none');
      setTaxInvoiceNo(initialDisbursement?.taxInvoiceNo || '');
      setTaxInvoiceDate(initialDisbursement?.taxInvoiceDate
        ? formatThaiDateDisplay(initialDisbursement.taxInvoiceDate, '')
        : '');
      setWhtFormType(initialDisbursement?.whtFormType || 'none');
      setWhtIncomeType(initialDisbursement?.whtIncomeType || '');
      setProject(initProject);
      setPaymentMethod(initialDisbursement?.paymentMethod || '');
      setRemarks(initRemarks);
      setItems(nextItems);
      setAttachments([]);
      setRequesterSignature('');
      setPayerAccount('');
      setChequeNo(initialDisbursement?.chequeNo || '');
      setPaymentDate('');
      setTransferAmount(initialDisbursement?.transferAmount);
      setFee(0);
      setDocumentLink(undefined);
      setFinanceRecordedBy(undefined);
      setStatus('pending_review');
      setPlannedTaskId(initPlannedId);
      setPlanLinkMode('deduct_balance');

      initialSnapshotRef.current = buildSnapshot({
        dbmNo: initDbmNo,
        refDocNo: initRefDocNo,
        company: initCompany,
        entryDate: initEntryDate,
        dueDate: initDueDate,
        expenseType: initExpenseType,
        boqType: initialDisbursement?.boqType || '',
        payeeName: initialDisbursement?.payeeName || '',
        payeeBankAccount: initialDisbursement?.payeeBankAccount || '',
        project: initProject,
        paymentMethod: initialDisbursement?.paymentMethod || '',
        remarks: initRemarks,
        items: nextItems,
        attachments: [],
        requesterSignature: ''
      });
    }
  }, [editingDisbursement, initialDisbursement, initialPlanTask, isOpen, accountsList, projectsList, companiesList, lockedRequesterName, activeMasterCompanies, masterData.projects]);

  const currentSnapshot = useMemo(
    () =>
      buildSnapshot({
        dbmNo,
        refDocNo,
        company,
        entryDate,
        dueDate,
        expenseType,
        boqType,
        payeeName,
        payeeBankAccount,
        project,
        paymentMethod,
        remarks,
        items,
        attachments,
        requesterSignature
      }),
    [
      dbmNo,
      refDocNo,
      company,
      entryDate,
      dueDate,
      expenseType,
      boqType,
      payeeName,
      payeeBankAccount,
      project,
      paymentMethod,
      remarks,
      items,
      attachments,
      requesterSignature
    ]
  );

  const isDirty = Boolean(
    isOpen &&
    initialSnapshotRef.current &&
    currentSnapshot !== initialSnapshotRef.current
  );

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isOpen || !isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isOpen, isDirty]);

  // เมื่อเปลี่ยนชื่อผู้รับเงิน (Payee) ดึงบัญชีธนาคารปลายทางจากประวัติขึ้นมาแสดงอัตโนมัติ
  useEffect(() => {
    if (payeeName && !payeeBankAccount) {
      const matched = suggestions.getBankForPayee(payeeName);
      if (matched) {
        setPayeeBankAccount(matched);
      }
    }
  }, [payeeName, suggestions]);

  const isInline = layoutMode === 'inline';

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (e.defaultPrevented) return;
      if (showSignModal) return;
      if (showZeroConfirm) {
        e.preventDefault();
        setShowZeroConfirm(false);
        return;
      }
      if (showUnsavedConfirm) {
        e.preventDefault();
        setShowUnsavedConfirm(false);
        return;
      }
      if (!isInline) {
        e.preventDefault();
        if (isDirty) {
          setShowUnsavedConfirm(true);
        } else {
          cleanupUnsavedSessionUploads();
          onDirtyChange?.(false);
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isInline, showSignModal, showZeroConfirm, showUnsavedConfirm, isDirty, onDirtyChange, onClose]);

  if (!isOpen) return null;

  const handleRequestClose = () => {
    if (isDirty) {
      setShowUnsavedConfirm(true);
      return;
    }
    cleanupUnsavedSessionUploads();
    onDirtyChange?.(false);
    onClose();
  };

  const handleConfirmDiscardExit = () => {
    cleanupUnsavedSessionUploads();
    setShowUnsavedConfirm(false);
    onDirtyChange?.(false);
    onClose();
  };

  // Calculate sum of items
  const calculatedTotal = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const thaiText = numberToThaiBaht(calculatedTotal);

  const handleAddItem = () => {
    if (items.length >= 10) {
      setFormError('สามารถเพิ่มรายการย่อยได้สูงสุด 10 รายการ');
      return;
    }
    setItems([...items, { description: '', quantity: 1, unitPrice: 0, amount: 0, vatRate: 0, withholdingTaxRate: 0 }]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length === 1) {
      setFormError('ต้องมีรายการเบิกอย่างน้อย 1 รายการ');
      return;
    }
    setFormError(null);
    setItems(items.filter((_, i) => i !== index));
  };

  const handleItemChange = (index: number, field: keyof DisbursementItem, value: any) => {
    const updated = [...items];
    const target = { ...updated[index] };

    if (field === 'quantity' || field === 'unitPrice') {
      const qty = field === 'quantity' ? Number(value) || 0 : target.quantity || 1;
      const price = field === 'unitPrice' ? Number(value) || 0 : target.unitPrice || 0;
      target[field] = Number(value) || 0;
      target.amount = Number((qty * price).toFixed(2));
    } else if (field === 'amount') {
      target.amount = typeof value === 'string' ? parseFloat(value) || 0 : Number(value) || 0;
      target.unitPrice = target.amount;
      target.quantity = 1;
    } else {
      (target as any)[field] = value;
    }

    updated[index] = target;
    setItems(updated);
  };

  const isVatLine = (desc?: string) => /vat|ภาษีมูลค่าเพิ่ม/i.test(desc || '');
  const isWhtLine = (desc?: string) => /หัก ณ ที่จ่าย|ภาษีหัก|wht/i.test(desc || '');
  const isRetentionLine = (desc?: string) => /ประกันผลงาน|ค้ำประกัน|retention/i.test(desc || '');

  const getTaxableBaseAmount = () =>
    items.reduce((sum, it) => {
      if (isVatLine(it.description) || isWhtLine(it.description) || isRetentionLine(it.description)) {
        return sum;
      }
      return sum + (Number(it.amount) || 0);
    }, 0);

  const taxSummaryBreakdown = useMemo(() => {
    let subTotal = 0;
    let vatTotal = 0;
    let whtTotal = 0;
    let retentionTotal = 0;
    items.forEach(it => {
      const amt = Number(it.amount) || 0;
      if (isVatLine(it.description)) {
        vatTotal += Math.max(0, amt);
      } else if (isWhtLine(it.description)) {
        whtTotal += Math.abs(amt);
      } else if (isRetentionLine(it.description)) {
        retentionTotal += Math.abs(amt);
      } else {
        subTotal += amt;
      }
    });
    return {
      subTotalAmount: Number(subTotal.toFixed(2)),
      vatTotalAmount: Number(vatTotal.toFixed(2)),
      taxDeductionTotalAmount: Number(whtTotal.toFixed(2)),
      retentionTotalAmount: Number(retentionTotal.toFixed(2))
    };
  }, [items]);

  // Helper auto tax deduction & VAT buttons (คำนวณจากยอดรวมสินค้า/บริการทั้งหมด)
  const applyTaxDeduction = (rate: number) => {
    const baseAmount = getTaxableBaseAmount();
    if (baseAmount <= 0) {
      setFormError('กรุณาระบุจำนวนเงินรายการสินค้า/บริการก่อนคำนวณภาษีหัก ณ ที่จ่าย');
      return;
    }
    setFormError(null);
    const taxAmt = -(baseAmount * rate);
    const taxDesc = `หัก ภาษีหัก ณ ที่จ่าย (${Math.round(rate * 100)}%)`;
    const filtered = items.filter(it => !isWhtLine(it.description));
    setItems([...filtered, { description: taxDesc, quantity: 1, unitPrice: Number(taxAmt.toFixed(2)), amount: Number(taxAmt.toFixed(2)) }]);
    if (whtFormType === 'none') {
      setWhtFormType(payeeEntityType === 'individual' ? 'pnd3' : 'pnd53');
    }
  };

  const applyVat7 = () => {
    const baseAmount = getTaxableBaseAmount();
    if (baseAmount <= 0) {
      setFormError('กรุณาระบุจำนวนเงินรายการสินค้า/บริการก่อนคำนวณ VAT 7%');
      return;
    }
    setFormError(null);
    const vatAmt = Number((baseAmount * 0.07).toFixed(2));
    const vatDesc = `ภาษีมูลค่าเพิ่ม VAT 7%`;
    const filtered = items.filter(it => !isVatLine(it.description));
    setItems([...filtered, { description: vatDesc, quantity: 1, unitPrice: vatAmt, amount: vatAmt }]);
    if (taxInvoiceType === 'receipt_no_vat' || taxInvoiceType === 'none') {
      setTaxInvoiceType('full_tax_invoice');
    }
  };

  const applyRetentionDeduction = (rate: number = 0.05) => {
    const baseAmount = getTaxableBaseAmount();
    if (baseAmount <= 0) {
      setFormError('กรุณาระบุจำนวนเงินรายการสินค้า/บริการก่อนคำนวณหักเงินประกันผลงาน');
      return;
    }
    setFormError(null);
    const retAmt = Number((-(baseAmount * rate)).toFixed(2));
    const retDesc = `หัก เงินประกันผลงาน (${Math.round(rate * 100)}%)`;
    const filtered = items.filter(it => !isRetentionLine(it.description));
    setItems([...filtered, { description: retDesc, quantity: 1, unitPrice: retAmt, amount: retAmt }]);
  };

  const applySuggestedCategoryTaxes = () => {
    if (!matchedExpenseCategory) return;
    const baseAmount = getTaxableBaseAmount();
    if (baseAmount <= 0) {
      setFormError('กรุณาระบุจำนวนเงินรายการสินค้า/บริการก่อนใช้เกณฑ์ภาษีแนะนำของหมวดนี้');
      return;
    }
    setFormError(null);
    const vatRate = Number(matchedExpenseCategory.defaultVatRate ?? 0);
    const whtRate = Number(matchedExpenseCategory.defaultWhtRate ?? 0);

    const nextItems = items.map((it, idx) =>
      idx === 0
        ? { ...it, vatRate, withholdingTaxRate: whtRate }
        : it
    );

    const hasVatRow = nextItems.some(it => isVatLine(it.description));
    const hasWhtRow = nextItems.some(it => isWhtLine(it.description));

    if (vatRate > 0 && !hasVatRow) {
      const vatAmt = Number((baseAmount * vatRate).toFixed(2));
      nextItems.push({
        description: `ภาษีมูลค่าเพิ่ม VAT ${Math.round(vatRate * 100)}%`,
        quantity: 1,
        unitPrice: vatAmt,
        amount: vatAmt
      });
    }
    if (whtRate > 0 && !hasWhtRow) {
      const whtAmt = Number((-(baseAmount * whtRate)).toFixed(2));
      nextItems.push({
        description: `หัก ภาษีหัก ณ ที่จ่าย (${Math.round(whtRate * 100)}%)`,
        quantity: 1,
        unitPrice: whtAmt,
        amount: whtAmt
      });
      if (whtFormType === 'none') {
        setWhtFormType(payeeEntityType === 'individual' ? 'pnd3' : 'pnd53');
      }
    }
    setItems(nextItems.slice(0, 10));
  };

  const handleCompanyChange = (nextCode: string) => {
    setCompany(nextCode);
    setFormError(null);

    if (!nextCode.trim()) {
      if (!editingDisbursement) {
        setDbmNo('');
      }
      setProject('');
      return;
    }

    if (!editingDisbursement) {
      setDbmNo(generateSequentialDbmNo(disbursements, nextCode, entryDate));
    }

    const currentProjMaster = findMasterProject(masterData.projects, project);
    if (currentProjMaster && currentProjMaster.companyCode.toUpperCase() !== nextCode.toUpperCase()) {
      setProject('');
    }
  };

  const executeSave = (signatureToUse?: string) => {
    if (isLockedDisbursement) {
      setFormError('ไม่สามารถแก้ไขใบขอตั้งเบิกที่อนุมัติหรือจ่ายเงินแล้วได้ เพื่อความถูกต้องตาม พ.ร.บ. การบัญชี');
      return;
    }

    const finalSig = signatureToUse !== undefined ? signatureToUse : requesterSignature;
    const cleanPayeeTax = payeeTaxId.replace(/[\s-]/g, '').trim();
    const detectedWhtRate =
      taxSummaryBreakdown.subTotalAmount > 0 && taxSummaryBreakdown.taxDeductionTotalAmount > 0
        ? Number(((taxSummaryBreakdown.taxDeductionTotalAmount / taxSummaryBreakdown.subTotalAmount) * 100).toFixed(2))
        : 0;
    const resolvedEntityType: Disbursement['payeeEntityType'] =
      payeeEntityType ||
      (cleanPayeeTax || taxSummaryBreakdown.taxDeductionTotalAmount > 0
        ? detectPayeeEntityType(payeeName, cleanPayeeTax)
        : undefined);
    const effectiveWhtForm =
      taxSummaryBreakdown.taxDeductionTotalAmount > 0
        ? (whtFormType !== 'none' ? whtFormType : (resolvedEntityType === 'individual' ? 'pnd3' : 'pnd53'))
        : 'none';

    const resolvedDbmNo = editingDisbursement
      ? (editingDisbursement.dbmNo || dbmNo.trim())
      : generateSequentialDbmNo(disbursements, selectedCompanyCode, entryDate);

    const data: Omit<Disbursement, 'id'> = {
      ...(editingDisbursement ? {
        reviewerName: editingDisbursement.reviewerName,
        reviewerSignature: editingDisbursement.reviewerSignature,
        reviewedAt: editingDisbursement.reviewedAt,
        reviewerNotes: editingDisbursement.reviewerNotes,
        approverName: editingDisbursement.approverName,
        approverSignature: editingDisbursement.approverSignature,
        approvedAt: editingDisbursement.approvedAt,
        approverNotes: editingDisbursement.approverNotes,
        pvNo: editingDisbursement.pvNo,
        paidAt: editingDisbursement.paidAt,
        financeSignature: editingDisbursement.financeSignature,
        paymentSlipUrl: editingDisbursement.paymentSlipUrl,
        paymentSlipName: editingDisbursement.paymentSlipName,
        auditCertificateId: editingDisbursement.auditCertificateId,
        auditFingerprint: editingDisbursement.auditFingerprint,
        whtBookNo: editingDisbursement.whtBookNo,
        whtCertNo: editingDisbursement.whtCertNo
      } : {}),
      recordedBy: recordedBy.trim(),
      dbmNo: resolvedDbmNo,
      refDocNo: refDocNo.trim(),
      company: selectedCompanyCode,
      entryDate: entryDate.trim(),
      dueDate: dueDate.trim(),
      expenseType: expenseType.trim(),
      boqType: boqType.trim(),
      payeeName: payeeName.trim(),
      payeeBankAccount: payeeBankAccount.trim(),
      payeeTaxId: cleanPayeeTax || undefined,
      payeeAddress: payeeAddress.trim() || undefined,
      payeeBranch: payeeBranch.trim() || undefined,
      payeeEntityType: resolvedEntityType,
      project,
      paymentMethod,
      remarks: remarks.trim(),
      items: items.filter(it => it.description.trim() !== '' || it.amount !== 0),
      subTotalAmount: taxSummaryBreakdown.subTotalAmount,
      vatTotalAmount: taxSummaryBreakdown.vatTotalAmount,
      taxDeductionTotalAmount: taxSummaryBreakdown.taxDeductionTotalAmount,
      retentionTotalAmount: taxSummaryBreakdown.retentionTotalAmount,
      totalAmount: calculatedTotal,
      taxInvoiceType:
        taxSummaryBreakdown.vatTotalAmount > 0
          ? taxInvoiceType
          : editingDisbursement?.taxInvoiceType || undefined,
      taxInvoiceNo: taxInvoiceNo.trim() || undefined,
      taxInvoiceDate: taxInvoiceDate.trim() || undefined,
      procurementBillingSourceId:
        editingDisbursement?.procurementBillingSourceId ||
        initialDisbursement?.procurementBillingSourceId,
      procurementIpcSourceId:
        editingDisbursement?.procurementIpcSourceId ||
        initialDisbursement?.procurementIpcSourceId,
      fuelSourceId:
        editingDisbursement?.fuelSourceId ||
        initialDisbursement?.fuelSourceId,
      whtFormType: effectiveWhtForm,
      whtIncomeType: whtIncomeType.trim() || undefined,
      whtRate: detectedWhtRate || undefined,
      whtCondition: taxSummaryBreakdown.taxDeductionTotalAmount > 0 ? 'withhold' : undefined,

      // Step 3: Requester Live Signature & Attachments
      requesterSignature: finalSig || undefined,
      requesterSignedAt: finalSig ? new Date().toISOString() : undefined,
      attachments: attachments,

      // Editing a previously rejected/pending item restarts review safely
      status: 'pending_review',

      payerAccount: payerAccount.trim(),
      chequeNo: chequeNo.trim(),
      paymentDate: paymentDate.trim(),
      transferAmount: transferAmount,
      fee: fee,
      documentLink: documentLink?.trim() || undefined,
      financeRecordedBy: financeRecordedBy?.trim() || undefined,
      isSyncedToLedger: editingDisbursement?.isSyncedToLedger || false,
      plannedTaskId: plannedTaskId || undefined,
      planLinkMode: plannedTaskId ? planLinkMode : undefined
    };

    sessionUploadedDriveIdsRef.current = [];
    onSave(data, editingDisbursement?.id);
    onDirtyChange?.(false);
    onClose();
  };

  // [ 4. บันทึกและส่งเอกสาร ]
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (isLockedDisbursement) {
      setFormError('เอกสารนี้อยู่ในสถานะอนุมัติแล้ว / จ่ายเงินแล้ว / ยกเลิกแล้ว ไม่สามารถแก้ไขได้');
      return;
    }
    if (!selectedCompanyCode) {
      setFormError('กรุณาเลือกนิติบุคคลผู้ขอเบิกจาก Master Data');
      return;
    }
    const checkDbmNo = editingDisbursement
      ? dbmNo.trim()
      : generateSequentialDbmNo(disbursements, selectedCompanyCode, entryDate);
    if (!checkDbmNo) {
      setFormError('ไม่สามารถออกเลขที่เอกสาร DBM อัตโนมัติได้ กรุณาตรวจสอบนิติบุคคลและวันที่');
      return;
    }
    if (!payeeName.trim()) {
      setFormError('กรุณาระบุชื่อผู้รับเงิน / บริษัทคู่ค้า');
      return;
    }
    const cleanPayeeTax = payeeTaxId.replace(/[\s-]/g, '').trim();
    if (cleanPayeeTax && !isValidThaiTaxId(cleanPayeeTax)) {
      setFormError('เลขประจำตัวผู้เสียภาษีของผู้รับเงินในทะเบียนคู่ค้า (13 หลัก) ไม่ถูกต้องตามหลักเกณฑ์กรมสรรพากร');
      return;
    }
    if (hasProjectCompanyMismatch && matchedMasterProject) {
      setFormError(
        `โครงการ "${project}" สังกัดบริษัท ${matchedMasterProject.companyCode} ไม่ตรงกับนิติบุคคลผู้ขอเบิก (${selectedCompanyCode}) กรุณาเลือกให้ตรงกันเพื่อความถูกต้องทางบัญชีและภาษี`
      );
      return;
    }
    if (!recordedBy.trim()) {
      setFormError('ไม่พบชื่อบัญชีผู้ขอเบิก (Requester)');
      return;
    }
    if (calculatedTotal <= 0) {
      setShowZeroConfirm(true);
      return;
    }

    // Always open signature modal AFTER pressing Save so the user can choose saved personal signature or draw a fresh signature
    setShowSignModal(true);
  };

  const handleConfirmSignatureAndSubmit = (signedUrl: string) => {
    setRequesterSignature(signedUrl);
    setShowSignModal(false);
    executeSave(signedUrl);
  };

  return (
    <div
      role={isInline ? undefined : 'dialog'}
      aria-modal={isInline ? undefined : true}
      aria-labelledby={isInline ? undefined : 'new-disbursement-modal-title'}
      className={isInline
        ? 'w-full max-w-5xl mx-auto motion-safe:animate-in motion-safe:fade-in duration-150'
        : 'fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden'
      }
    >
      <div className={isInline
        ? 'bg-white rounded-2xl w-full flex flex-col border border-slate-200 shadow-sm overflow-hidden'
        : 'bg-white rounded-2xl max-w-4xl w-full max-h-[95vh] flex flex-col border border-slate-300 shadow-2xl overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150'
      }>
        
        {/* Top Bar */}
        <div className="bg-white text-slate-900 px-5 py-3.5 flex items-center justify-between gap-3 shrink-0 border-b border-slate-200 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            {isInline && (
              <button
                type="button"
                onClick={handleRequestClose}
                className="min-h-[36px] px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 border border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{backLabel}</span>
              </button>
            )}
            <div className="w-9 h-9 rounded-xl bg-[#005aa9] text-white flex items-center justify-center font-bold shrink-0 shadow-xs">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 id="new-disbursement-modal-title" className="text-sm font-bold text-slate-900 tracking-tight">
                  {editingDisbursement ? 'แก้ไขใบขอตั้งเบิก (Disbursement Voucher)' : 'สร้างใบขอตั้งเบิกค่าใช้จ่าย (DBM)'}
                </h3>
                {isDirty && (
                  <span className="text-xs font-semibold text-rose-600">
                    · ยังไม่ได้บันทึก
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 font-normal truncate">
                เลือกนิติบุคคล &amp; เลขที่เอกสาร → คู่ค้า &amp; โครงการ → รายการขอเบิก → แนบเอกสารแล้วกดบันทึกเพื่อลงนาม
              </p>
            </div>
          </div>
          {!isInline && (
            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="ปิดหน้าต่าง"
              className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden bg-white">
          <div className={isInline ? 'p-5 sm:p-7 bg-white text-xs space-y-6 text-slate-900' : 'flex-1 overflow-y-auto p-5 sm:p-7 bg-white text-xs space-y-6 text-slate-900'}>
            {formError && (
              <div
                ref={formAlertRef}
                role="alert"
                aria-live="polite"
                className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* ZONE 1: นิติบุคคลผู้ขอเบิก & ข้อมูลเอกสาร (Company First -> Document Numbers) */}
            <section aria-label="นิติบุคคลและข้อมูลเอกสาร" className={`rounded-xl border border-slate-200 border-t-4 ${selectedCompanyTheme.borderAccentClass} bg-slate-50/70 p-4 space-y-3.5`}>
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <label htmlFor="dbm-company-select" className="text-xs font-bold text-slate-800 flex items-center gap-1.5 mb-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[#005aa9]" />
                    <span>นิติบุคคลผู้ขอตั้งเบิก / ออกหัวเอกสาร *</span>
                  </label>
                  {activeMasterCompanies.length > 0 ? (
                    <div className="relative">
                      <select
                        id="dbm-company-select"
                        required
                        value={selectedCompanyCode}
                        onChange={(e) => handleCompanyChange(e.target.value)}
                        className="w-full h-[38px] pl-3 pr-9 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-[#005aa9] focus:border-[#005aa9] cursor-pointer"
                      >
                        <option value="">-- เลือกนิติบุคคลผู้ขอตั้งเบิก --</option>
                        {!isSelectedCompanyRegistered && company && (
                          <option value={company}>
                            [ข้อมูลเดิม] {company} — กรุณาเลือกบริษัทใน Master Data
                          </option>
                        )}
                        {activeMasterCompanies.map(c => (
                          <option key={c.id} value={c.code}>
                            [{c.code}] {c.name}{c.branch ? ` (${c.branch})` : ''}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                    </div>
                  ) : (
                    <div className="h-[38px] px-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-semibold text-rose-700 flex items-center gap-2">
                      <span>ยังไม่มีบริษัทที่เปิดใช้งานใน Master Data</span>
                    </div>
                  )}
                </div>

                {selectedCompanyRecord && (
                  <div className="flex items-center gap-3 text-[11px] text-slate-600 shrink-0 pb-1">
                    <span>
                      Tax ID: <strong className="font-mono text-slate-900 tabular-nums">{selectedCompanyRecord.taxId || '-'}</strong>
                    </span>
                    <span className="text-slate-300">|</span>
                    <span>
                      สาขา: <strong className="text-slate-900">{selectedCompanyRecord.branch || '-'}</strong>
                    </span>
                  </div>
                )}
              </div>

              {selectedCompanyRecord && (!isValidThaiTaxId(selectedCompanyRecord.taxId) || !selectedCompanyRecord.address || selectedCompanyRecord.address === '-') && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    ข้อมูลนิติบุคคลของ <strong>{selectedCompanyCode}</strong> ยังไม่ครบ (ต้องมี Tax ID 13 หลักและที่อยู่จดทะเบียน) แนะนำให้อัปเดตที่เมนู <strong>ข้อมูลหลัก (Master Data)</strong>
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200/80">
                <div>
                  <label htmlFor="dbm-doc-no" className="flex items-center gap-1 text-[11px] font-bold text-slate-700 mb-1">
                    <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>เลขที่เอกสาร DBM (อัตโนมัติ)</span>
                  </label>
                  <input
                    id="dbm-doc-no"
                    type="text"
                    readOnly
                    aria-readonly="true"
                    tabIndex={-1}
                    value={dbmNo}
                    placeholder={editingDisbursement ? '-' : 'รันอัตโนมัติหลังเลือกนิติบุคคล'}
                    title="เลขที่เอกสาร DBM ออกโดยระบบอัตโนมัติ ห้ามแก้ไขเพื่อป้องกันเลขซ้ำหรือข้ามลำดับ"
                    className="w-full h-[38px] px-2.5 bg-slate-100 border border-slate-200 rounded-lg font-mono font-bold text-slate-700 text-xs cursor-not-allowed select-all focus:outline-none placeholder:font-sans placeholder:font-normal placeholder:text-slate-400"
                  />
                </div>
                <div>
                  <label htmlFor="dbm-entry-date" className="block text-[11px] font-bold text-slate-700 mb-1">
                    วันที่ขอเบิก *
                  </label>
                  <input
                    id="dbm-entry-date"
                    type="text"
                    required
                    value={entryDate}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      setEntryDate(nextDate);
                      if (!editingDisbursement && selectedCompanyCode) {
                        setDbmNo(generateSequentialDbmNo(disbursements, selectedCompanyCode, nextDate));
                      }
                    }}
                    placeholder="วว/ดด/ปปปป"
                    className="w-full h-[38px] px-2.5 bg-white border border-slate-300 rounded-lg font-mono text-slate-800 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-[#005aa9] focus:border-[#005aa9]"
                  />
                </div>
                <div>
                  <label htmlFor="dbm-due-date" className="block text-[11px] font-bold text-slate-700 mb-1">
                    กำหนดจ่าย
                  </label>
                  <input
                    id="dbm-due-date"
                    type="text"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    placeholder="วว/ดด/ปปปป"
                    className="w-full h-[38px] px-2.5 bg-white border border-slate-300 rounded-lg font-mono text-slate-800 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-[#005aa9] focus:border-[#005aa9]"
                  />
                </div>
                <div>
                  <label htmlFor="dbm-ref-no" className="block text-[11px] font-bold text-slate-700 mb-1">
                    เลขอ้างอิง (Ref)
                  </label>
                  <input
                    id="dbm-ref-no"
                    type="text"
                    value={refDocNo}
                    onChange={(e) => setRefDocNo(e.target.value)}
                    placeholder="ใบสั่งซื้อ (PO) / ใบแจ้งหนี้ (ถ้ามี)"
                    className="w-full h-[38px] px-2.5 bg-white border border-slate-300 rounded-lg font-mono text-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-[#005aa9] focus:border-[#005aa9]"
                  />
                </div>
              </div>

              {!isLockedDisbursement && todoTasks.length > 0 && (() => {
                const todayIso = new Date().toISOString().slice(0, 10);
                const planMatches = findCandidatePlansForEntry({
                  tasks: todoTasks,
                  disbursements,
                  transactions,
                  todayIso,
                  entryType: 'expense',
                  company: selectedCompanyCode || company,
                  project,
                  selectedPlanId: plannedTaskId,
                  excludeRecordId: editingDisbursement?.id
                });
                return (
                  <PlanLinkSelectorCard
                    entryType="expense"
                    matches={planMatches}
                    selectedPlanId={plannedTaskId}
                    planLinkMode={planLinkMode}
                    currentAmount={calculatedTotal}
                    onSelectPlan={(nextPlanId) => {
                      setPlannedTaskId(nextPlanId);
                      if (!nextPlanId) return;
                      const picked = planMatches.find(m => m.summary.task.id === nextPlanId)?.summary;
                      if (!picked) return;
                      if (!dueDate.trim() && picked.task.dueDate) {
                        setDueDate(formatThaiDateDisplay(picked.task.dueDate, ''));
                      }
                      if (!project.trim() && picked.task.project) {
                        setProject(picked.task.project);
                      }
                      if (!expenseType.trim()) {
                        const mappedCat = mapTodoCategoryToExpenseType(picked.task.category);
                        if (mappedCat) setExpenseType(mappedCat);
                      }
                      if (
                        items.length === 1 &&
                        !items[0].description.trim() &&
                        !(items[0].amount > 0)
                      ) {
                        const preAmt = picked.remainingAmount > 0 ? picked.remainingAmount : picked.originalAmount;
                        setItems([{
                          description: picked.task.title,
                          quantity: 1,
                          unitPrice: preAmt,
                          amount: preAmt,
                          vatRate: 0,
                          withholdingTaxRate: 0
                        }]);
                      }
                    }}
                    onChangeMode={setPlanLinkMode}
                  />
                );
              })()}
            </section>

            {/* ZONE 2: คู่ค้า โครงการ และหมวดค่าใช้จ่าย (ต้องไม่ใส่ overflow-hidden เพื่อไม่ให้ Combobox Dropdown ถูกตัด) */}
            <section aria-label="คู่ค้า โครงการ และหมวดค่าใช้จ่าย" className="space-y-3.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 flex-wrap">
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                  คู่ค้า โครงการ และหมวดค่าใช้จ่าย
                </h4>
                <span className="text-[11px] text-slate-500">
                  {selectedCompanyCode
                    ? `เชื่อมโยงโครงการในสังกัด ${selectedCompanyCode} และประวัติบัญชีผู้รับเงินอัตโนมัติ`
                    : 'กรุณาเลือกนิติบุคคลก่อนเพื่อเชื่อมโยงโครงการในสังกัด'}
                </span>
              </div>

              {/* Row 1: Payee + Bank Account */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
                <div className="md:col-span-7">
                  <SearchableCombobox
                    label="สั่งจ่ายให้ / ร้านค้า / ผู้รับเหมา (Payee)"
                    required
                    value={payeeName}
                    onChange={(val) => {
                      setPayeeName(val);
                      if (!val.trim()) {
                        setPayeeBankAccount('');
                        setPayeeTaxId('');
                        setPayeeAddress('');
                        setPayeeBranch('');
                        setPayeeEntityType('');
                        return;
                      }
                      const mp = findMasterPayee(masterData.payees, val, { includeInactive: true });
                      if (mp) {
                        const mpBank = mp.bankAccount?.trim()
                          ? (mp.bankName ? `${mp.bankName} ${mp.bankAccount}`.trim() : mp.bankAccount.trim())
                          : (suggestions.getBankForPayee(val) || '');
                        setPayeeBankAccount(mpBank);
                        setPayeeTaxId(mp.taxId || '');
                        setPayeeAddress(mp.address || '');
                        setPayeeBranch(mp.branch || '');
                        const et = detectPayeeEntityType(mp.name, mp.taxId, mp.entityType);
                        setPayeeEntityType(et);
                        if (taxSummaryBreakdown.taxDeductionTotalAmount > 0) {
                          setWhtFormType(et === 'individual' ? 'pnd3' : 'pnd53');
                        }
                      } else {
                        const matchedBank = suggestions.getBankForPayee(val);
                        setPayeeBankAccount(matchedBank || '');
                        setPayeeTaxId('');
                        setPayeeAddress('');
                        setPayeeBranch('');
                        setPayeeEntityType('');
                      }
                    }}
                    onSelectOption={(opt) => {
                      if (!opt.value.trim()) {
                        setPayeeBankAccount('');
                        setPayeeTaxId('');
                        setPayeeAddress('');
                        setPayeeBranch('');
                        setPayeeEntityType('');
                        return;
                      }
                      const mp = findMasterPayee(masterData.payees, opt.value, { includeInactive: true });
                      if (mp) {
                        const mpBank = mp.bankAccount?.trim()
                          ? (mp.bankName ? `${mp.bankName} ${mp.bankAccount}`.trim() : mp.bankAccount.trim())
                          : (suggestions.getBankForPayee(opt.value) || '');
                        setPayeeBankAccount(mpBank);
                        setPayeeTaxId(mp.taxId || '');
                        setPayeeAddress(mp.address || '');
                        setPayeeBranch(mp.branch || '');
                        const et = detectPayeeEntityType(mp.name, mp.taxId, mp.entityType);
                        setPayeeEntityType(et);
                        if (taxSummaryBreakdown.taxDeductionTotalAmount > 0) {
                          setWhtFormType(et === 'individual' ? 'pnd3' : 'pnd53');
                        }
                      } else {
                        const matchedBank = suggestions.getBankForPayee(opt.value);
                        setPayeeBankAccount(matchedBank || '');
                        setPayeeTaxId('');
                        setPayeeAddress('');
                        setPayeeBranch('');
                        setPayeeEntityType('');
                      }
                    }}
                    options={payeeOptions}
                    datalistId="dl-payees"
                    placeholder="พิมพ์ค้นหา หรือพิมพ์เพิ่มชื่อผู้รับเงิน"
                    searchPlaceholder="ค้นหาหรือพิมพ์ชื่อร้านค้า/ผู้รับเงิน..."
                    allowCustom={true}
                    accentColor="blue"
                  />
                  {payeeTaxId.trim() && (
                    <p className="text-[11px] text-emerald-700 font-medium mt-1">
                      ดึงเลขผู้เสียภาษีอัตโนมัติ: <span className="font-mono tabular-nums">{payeeTaxId}</span> ({(payeeEntityType || detectPayeeEntityType(payeeName, payeeTaxId)) === 'individual' ? 'บุคคลธรรมดา' : 'นิติบุคคล'})
                    </p>
                  )}
                </div>

                <div className="md:col-span-5">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label htmlFor="dbm-payee-bank" className="font-semibold text-slate-700 text-xs flex items-center gap-1">
                      {(!payeeName.trim() || hasRegisteredPayeeBank) && (
                        <Lock className={`w-3 h-3 shrink-0 ${hasRegisteredPayeeBank ? 'text-emerald-600' : 'text-slate-400'}`} />
                      )}
                      <span>บัญชีธนาคารปลายทาง</span>
                    </label>
                    {payeeName.trim() && (hasRegisteredPayeeBank || (payeeBankAccount && suggestions.getBankForPayee(payeeName) === payeeBankAccount)) && (
                      <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                        {hasRegisteredPayeeBank ? 'ล็อกตามข้อมูลคู่ค้า' : 'ดึงจากประวัติเดิม'}
                      </span>
                    )}
                  </div>
                  <input
                    id="dbm-payee-bank"
                    type="text"
                    disabled={!payeeName.trim()}
                    readOnly={Boolean(payeeName.trim() && hasRegisteredPayeeBank)}
                    aria-readonly={Boolean(payeeName.trim() && hasRegisteredPayeeBank)}
                    tabIndex={!payeeName.trim() || hasRegisteredPayeeBank ? -1 : undefined}
                    value={payeeName.trim() ? payeeBankAccount : ''}
                    onChange={(e) => setPayeeBankAccount(e.target.value)}
                    placeholder={
                      !payeeName.trim()
                        ? 'เลือกผู้รับเงิน (Payee) ก่อน'
                        : 'ระบุธนาคารและเลขที่บัญชีของคู่ค้านี้ (ถ้ามี)'
                    }
                    className={`w-full h-[38px] px-3 border rounded-lg font-mono text-xs focus:outline-none ${
                      !payeeName.trim()
                        ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed font-sans'
                        : hasRegisteredPayeeBank
                          ? 'bg-slate-100 border-slate-200 text-slate-800 font-semibold cursor-not-allowed'
                          : 'bg-white border-slate-300 text-slate-900 focus:ring-2 focus:ring-[#005aa9] focus:border-[#005aa9]'
                    }`}
                  />
                </div>
              </div>

              {/* Row 2: Project + Payment Method */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
                <div className="md:col-span-7">
                  <SearchableCombobox
                    label={selectedCompanyCode ? `โครงการก่อสร้าง (เฉพาะสังกัด ${selectedCompanyCode})` : 'โครงการก่อสร้าง'}
                    required
                    value={project}
                    onChange={(val) => setProject(val)}
                    options={mergedProjects}
                    datalistId="dl-projects"
                    placeholder={selectedCompanyCode ? `พิมพ์ค้นหาหรือเลือกโครงการของ ${selectedCompanyCode}` : 'กรุณาเลือกนิติบุคคลก่อนเลือกโครงการ'}
                    allowCustom={true}
                    accentColor="blue"
                  />
                  {hasProjectCompanyMismatch && matchedMasterProject && (
                    <p className="text-[11px] text-rose-600 font-semibold mt-1">
                      โครงการนี้สังกัดบริษัท {matchedMasterProject.companyCode} ไม่ตรงกับนิติบุคคลผู้ขอเบิก ({selectedCompanyCode})
                    </p>
                  )}
                </div>

                <div className="md:col-span-5">
                  <SearchableCombobox
                    label="วิธีการชำระเงิน"
                    value={paymentMethod}
                    onChange={(val) => setPaymentMethod(val)}
                    options={[
                      { value: 'โอน', label: 'โอนเงินเข้าบัญชี (Transfer)' },
                      { value: 'เงินสด', label: 'เงินสด (Cash)' },
                      { value: 'เช็ค', label: 'เช็คธนาคาร (Cheque)' },
                      { value: 'บริษัท', label: 'บัญชีบริษัท (Company Account)' },
                      { value: 'อื่นๆ', label: 'อื่นๆ' }
                    ]}
                    placeholder="เลือกวิธีการชำระเงิน"
                    allowCustom={true}
                    accentColor="blue"
                  />
                </div>
              </div>

              {/* Row 3: Expense Type + BOQ Category */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
                <div className="md:col-span-6">
                  <SearchableCombobox
                    label="ประเภทรายจ่าย (Expense Type)"
                    value={expenseType}
                    onChange={(val) => setExpenseType(val)}
                    options={mergedExpenses}
                    datalistId="dl-expense-types"
                    placeholder="เลือกหรือพิมพ์หมวดค่าใช้จ่าย"
                    allowCustom={true}
                    accentColor="blue"
                  />
                </div>

                <div className="md:col-span-6">
                  <SearchableCombobox
                    label="ประเภทงานตามรายการปริมาณและราคา (BOQ)"
                    value={boqType}
                    onChange={(val) => setBoqType(val)}
                    options={mergedBoqs}
                    datalistId="dl-boq-types"
                    placeholder="เลือกประเภทงานตามรายการปริมาณและราคา (BOQ)"
                    allowCustom={true}
                    accentColor="blue"
                  />
                </div>
              </div>
            </section>

            {/* ZONE 3: ตารางรายการขอเบิกจ่าย และสรุปยอดรวม/ภาษีสุทธิ */}
            <section aria-label="รายการขอเบิกจ่ายและยอดสุทธิ" className="space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                    รายการขอเบิกจ่าย
                  </h4>
                  <span className="text-[11px] text-slate-500 font-medium tabular-nums">
                    ({items.length} รายการ)
                  </span>
                </div>

                {/* Accounting Quick Action Buttons */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={applyVat7}
                    className="min-h-[30px] px-2.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
                    title="เพิ่มแถวภาษีมูลค่าเพิ่ม VAT 7%"
                  >
                    <Percent className="w-3 h-3 text-blue-600" />
                    <span>+ VAT 7%</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => applyTaxDeduction(0.01)}
                    className="min-h-[30px] px-2.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-[11px] font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                    title="หักภาษี ณ ที่จ่าย 1%"
                  >
                    - หัก 1%
                  </button>
                  <button
                    type="button"
                    onClick={() => applyTaxDeduction(0.03)}
                    className="min-h-[30px] px-2.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-[11px] font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                    title="หักภาษี ณ ที่จ่าย 3%"
                  >
                    - หัก 3%
                  </button>
                  <button
                    type="button"
                    onClick={() => applyTaxDeduction(0.05)}
                    className="min-h-[30px] px-2.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-[11px] font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                    title="หักภาษี ณ ที่จ่าย 5% (ค่าเช่าอสังหาฯ/เครื่องจักร)"
                  >
                    - หัก 5%
                  </button>
                  <button
                    type="button"
                    onClick={() => applyRetentionDeduction(0.05)}
                    className="min-h-[30px] px-2.5 bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 rounded-lg text-[11px] font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
                    title="หักเงินประกันผลงาน 5%"
                  >
                    - ค้ำประกัน 5%
                  </button>
                  <button
                    type="button"
                    onClick={handleAddItem}
                    className="min-h-[30px] px-3 bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มแถว</span>
                  </button>
                </div>
              </div>

              {matchedExpenseCategory && (
                <div className="px-3.5 py-2.5 rounded-xl bg-sky-50/80 border border-sky-200 flex items-center justify-between flex-wrap gap-2 text-[11px]">
                  <div className="flex items-center gap-2 flex-wrap text-sky-950">
                    <span className="font-bold text-[#005aa9]">เกณฑ์ภาษีจากหมวด Master Data:</span>
                    <span>
                      <strong>{matchedExpenseCategory.parentCategory}</strong>
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      · VAT {Math.round((matchedExpenseCategory.defaultVatRate ?? 0) * 100)}% / WHT {Math.round((matchedExpenseCategory.defaultWhtRate ?? 0) * 100)}%
                    </span>
                    {matchedExpenseCategory.notes && (
                      <span className="text-sky-800">({matchedExpenseCategory.notes})</span>
                    )}
                  </div>
                  {((matchedExpenseCategory.defaultVatRate ?? 0) > 0 || (matchedExpenseCategory.defaultWhtRate ?? 0) > 0) && (
                    <button
                      type="button"
                      onClick={applySuggestedCategoryTaxes}
                      className="min-h-[30px] px-3 rounded-lg bg-[#005aa9] hover:bg-[#004887] text-white font-bold text-[11px] cursor-pointer shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
                    >
                      ใช้เกณฑ์ภาษีหมวดนี้ (
                      {[
                        (matchedExpenseCategory.defaultVatRate ?? 0) > 0
                          ? `+VAT ${Math.round((matchedExpenseCategory.defaultVatRate ?? 0) * 100)}%`
                          : '',
                        (matchedExpenseCategory.defaultWhtRate ?? 0) > 0
                          ? `-WHT ${Math.round((matchedExpenseCategory.defaultWhtRate ?? 0) * 100)}%`
                          : ''
                      ].filter(Boolean).join(' / ')}
                      )
                    </button>
                  )}
                </div>
              )}

              <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-700">
                        <th className="py-2.5 px-2 text-center w-12 border-r border-slate-200">ลำดับ</th>
                        <th className="py-2.5 px-3 border-r border-slate-200">รายการและรายละเอียดค่าใช้จ่าย</th>
                        <th className="py-2.5 px-2 text-right w-24 border-r border-slate-200">จำนวน</th>
                        <th className="py-2.5 px-2 text-right w-28 border-r border-slate-200">ราคา/หน่วย</th>
                        <th className="py-2.5 px-3 text-right w-36 border-r border-slate-200">จำนวนเงิน (บาท)</th>
                        <th className="py-2.5 px-1.5 text-center w-12">ลบ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {items.map((item, index) => (
                        <tr key={index} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-1.5 px-2 text-center font-mono text-slate-500 font-bold border-r border-slate-200 text-xs tabular-nums">
                            {index + 1}
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-200">
                            <input
                              type="text"
                              required
                              aria-label={`รายละเอียดรายการที่ ${index + 1}`}
                              placeholder="ระบุรายละเอียดค่าใช้จ่าย"
                              value={item.description}
                              onChange={(e) => handleItemChange(index, 'description', e.target.value)}
                              className="w-full h-[34px] px-2.5 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#005aa9] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 text-xs text-slate-900"
                            />
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-200">
                            <input
                              type="number"
                              step="any"
                              aria-label={`จำนวนรายการที่ ${index + 1}`}
                              placeholder="1"
                              value={item.quantity || ''}
                              onChange={(e) => handleItemChange(index, 'quantity', e.target.value)}
                              className="w-full h-[34px] px-2 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#005aa9] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 font-mono text-right text-xs text-slate-800 tabular-nums"
                            />
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-200">
                            <input
                              type="number"
                              step="any"
                              aria-label={`ราคาต่อหน่วยรายการที่ ${index + 1}`}
                              placeholder="0.00"
                              value={item.unitPrice || ''}
                              onChange={(e) => handleItemChange(index, 'unitPrice', e.target.value)}
                              className="w-full h-[34px] px-2 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#005aa9] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 font-mono text-right text-xs text-slate-800 tabular-nums"
                            />
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-200">
                            <input
                              type="number"
                              step="any"
                              required
                              aria-label={`จำนวนเงินรายการที่ ${index + 1}`}
                              placeholder="0.00"
                              value={item.amount || ''}
                              onChange={(e) => handleItemChange(index, 'amount', e.target.value)}
                              className={`w-full h-[34px] px-2.5 border rounded-lg font-mono text-right font-bold text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 ${
                                item.amount < 0
                                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                                  : 'bg-white border-slate-200 hover:border-slate-300 focus:border-[#005aa9] text-slate-900'
                              }`}
                            />
                          </td>
                          <td className="py-1.5 px-1.5 text-center">
                            {items.length > 1 ? (
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(index)}
                                aria-label={`ลบแถวรายการที่ ${index + 1}`}
                                className="w-8 h-8 inline-flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                                title="ลบแถวรายการ"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span className="text-slate-300">-</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Unified Sub-total / Tax Breakdown & Grand Total Summary */}
                <div className="bg-slate-50/90 border-t border-slate-200 px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-3 flex-wrap text-xs text-slate-700 font-mono tabular-nums">
                      <span>
                        ก่อนภาษี: <strong className="text-slate-900">{taxSummaryBreakdown.subTotalAmount.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</strong>
                      </span>
                      {taxSummaryBreakdown.vatTotalAmount > 0 && (
                        <span className="text-[#005aa9]">
                          + VAT: <strong>{taxSummaryBreakdown.vatTotalAmount.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</strong>
                        </span>
                      )}
                      {taxSummaryBreakdown.taxDeductionTotalAmount > 0 && (
                        <span className="text-amber-700">
                          - หัก ณ ที่จ่าย: <strong>{taxSummaryBreakdown.taxDeductionTotalAmount.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</strong>
                        </span>
                      )}
                      {taxSummaryBreakdown.retentionTotalAmount > 0 && (
                        <span className="text-purple-700">
                          - ค้ำประกัน: <strong>{taxSummaryBreakdown.retentionTotalAmount.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</strong>
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      <span className="font-semibold text-slate-800">จำนวนเงินตัวอักษร:</span>{' '}
                      <span className="font-semibold text-[#005aa9]">({thaiText})</span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      รายละเอียดใบกำกับภาษี (ภ.พ.30) และ 50 ทวิ จะยืนยันอีกครั้งในขั้นตอนบันทึกจ่ายเงิน
                    </p>
                  </div>

                  <div className="text-left md:text-right shrink-0 md:border-l md:border-slate-200 md:pl-5">
                    <div className="text-[11px] font-bold text-slate-600 uppercase tracking-wide">
                      รวมเป็นเงินขอเบิกสุทธิ
                    </div>
                    <div className="font-mono font-bold text-emerald-800 text-2xl tabular-nums leading-tight mt-0.5">
                      ฿{calculatedTotal.toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* ZONE 4: เอกสารหลักฐานแนบ และหมายเหตุ */}
            <section aria-label="เอกสารแนบและหมายเหตุ" className="space-y-3.5">
              <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-slate-200">
                <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 uppercase tracking-wide">
                  <Paperclip className="w-3.5 h-3.5 text-[#005aa9]" />
                  <span>เอกสารหลักฐานแนบ (ใบแจ้งหนี้ / ใบเสนอราคา / ใบเสร็จ)</span>
                </span>
                <span className="text-[11px] text-slate-500">
                  ลากวางไฟล์, คลิกอัปโหลด หรือกด Ctrl+V วางภาพได้ทันที
                </span>
              </div>

              <FileUploadZone
                attachments={attachments}
                onChange={(newAtts) => setAttachments(newAtts)}
                docNo={dbmNo || refDocNo || 'DBM'}
                projectName={project}
                billDate={entryDate}
                onSessionDriveIdsChange={(ids) => {
                  sessionUploadedDriveIdsRef.current = ids;
                }}
              />

              <div>
                <label htmlFor="dbm-remarks" className="font-bold text-slate-700 block mb-1.5 text-xs">
                  หมายเหตุเพิ่มเติม / ข้อความชี้แจง
                </label>
                <textarea
                  id="dbm-remarks"
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="ระบุข้อความเพิ่มเติมหรือบันทึกชี้แจง"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9] focus:border-[#005aa9] text-xs"
                />
              </div>
            </section>

            {/* ZONE 5: ผู้ขอเบิกและลำดับอนุมัติถัดไป */}
            <section aria-label="ผู้ขอเบิกและลำดับอนุมัติ" className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                {requesterSignature && (
                  <img
                    src={requesterSignature}
                    alt="ลายเซ็นผู้ขอเบิก"
                    className="h-11 max-w-[110px] object-contain bg-white rounded-lg border border-slate-200 p-1 shrink-0"
                  />
                )}
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                    <Lock className="w-3 h-3 text-[#005aa9] shrink-0" />
                    <span>ผู้ขอเบิก (ล็อกตามบัญชีที่เข้าสู่ระบบ)</span>
                  </div>
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {recordedBy || '-'} · <span className="font-mono font-normal text-slate-600 tabular-nums">{entryDate || '-'}</span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {requesterSignature ? 'ยืนยันลงนามอีกครั้งเมื่อกดบันทึกเอกสาร' : 'หน้าต่างลงนามผู้ขอเบิกจะเปิดขึ้นทันทีเมื่อกดปุ่มบันทึก'}
                  </p>
                </div>
              </div>

              <div className="text-[11px] text-slate-600 md:text-right">
                <div className="font-semibold text-slate-700 mb-0.5">ลำดับขั้นตอนหลังส่งเอกสาร</div>
                <div className="text-slate-600">
                  <strong className="text-[#005aa9]">1. ผู้ขอเบิก</strong> → 2. ผู้ตรวจสอบ → 3. ผู้อนุมัติ → 4. การเงิน (PV)
                </div>
              </div>
            </section>

          </div>

          {/* Sticky Bottom Actions Bar */}
          <div className="shrink-0 px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between flex-wrap gap-3 text-slate-900">
            <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
              {isLockedDisbursement ? (
                <>
                  <Lock className="w-4 h-4 text-amber-600" />
                  <span className="text-amber-800 font-semibold">
                    เอกสารนี้ผ่านการอนุมัติ/จ่ายเงินแล้ว ถูกล็อกห้ามแก้ไขตาม พ.ร.บ. การบัญชี (หากผิดพลาดให้ใช้การยกเลิก/กลับรายการแทน)
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>เมื่อกดบันทึก เอกสารจะอยู่ในสถานะ <strong>"รอตรวจสอบ"</strong> และมีผลส่งต่อในระบบทันที</span>
                </>
              )}
            </div>
            
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRequestClose}
                className="min-h-[38px] px-4 py-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 font-bold cursor-pointer transition-colors text-xs flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
              >
                {isInline && <ArrowLeft className="w-3.5 h-3.5" />}
                <span>{isInline ? backLabel : 'ปิดหน้าต่าง'}</span>
              </button>
              {!isLockedDisbursement && (
                <button
                  type="submit"
                  className="min-h-[38px] px-5 py-2 rounded-xl bg-[#009540] hover:bg-[#007e36] text-white font-bold shadow-sm flex items-center gap-1.5 cursor-pointer transition-all hover:scale-[1.01] text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009540]"
                >
                  <Send className="w-4 h-4" />
                  <span>{editingDisbursement ? 'บันทึกการแก้ไขเอกสาร' : 'บันทึกและส่งขออนุมัติเอกสาร (Submit)'}</span>
                </button>
              )}
            </div>
          </div>

        </form>
      </div>

      {/* Unsaved Changes Confirmation Dialog */}
      {showUnsavedConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="unsaved-dbm-dialog-title"
          className="fixed inset-0 z-70 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150">
            <div className="p-5 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 id="unsaved-dbm-dialog-title" className="text-sm font-bold text-slate-900">ยังไม่ได้บันทึกใบขอตั้งเบิก</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  คุณมีการกรอกหรือแก้ไขข้อมูลในแบบฟอร์มค้างไว้ หากกลับหน้ารายการตอนนี้ ข้อมูลที่ยังไม่ได้บันทึกจะหายทั้งหมด
                </p>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowUnsavedConfirm(false)}
                className="min-h-[36px] px-4 py-2 rounded-xl bg-[#005aa9] hover:bg-[#004887] text-white text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
              >
                อยู่แก้ไขต่อ
              </button>
              <button
                type="button"
                onClick={handleConfirmDiscardExit}
                className="min-h-[36px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                ออกโดยไม่บันทึก
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Zero/Negative Total Confirmation Dialog */}
      {showZeroConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="zero-dbm-dialog-title"
          className="fixed inset-0 z-70 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150">
            <div className="p-5 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 id="zero-dbm-dialog-title" className="text-sm font-bold text-slate-900">ยอดรวมสุทธิเป็น 0 หรือติดลบ</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  ยอดรวมสุทธิของใบขอตั้งเบิกฉบับนี้คือ {calculatedTotal.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท คุณต้องการดำเนินการลงนามและบันทึกต่อหรือไม่?
                </p>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowZeroConfirm(false)}
                className="min-h-[36px] px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
              >
                กลับไปตรวจสอบ
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowZeroConfirm(false);
                  setShowSignModal(true);
                }}
                className="min-h-[36px] px-4 py-2 rounded-xl bg-[#009540] hover:bg-[#007e36] text-white text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009540]"
              >
                ยืนยันดำเนินการต่อ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Signature Action Modal on Save & Submit */}
      <SignatureActionModal
        isOpen={showSignModal}
        onClose={() => setShowSignModal(false)}
        onConfirm={handleConfirmSignatureAndSubmit}
        title="ยืนยันลงนามผู้ขอเบิกเงิน (Requester E-Signature)"
        subtitle="เลือกยืนยันใช้ลายเซ็นประจำตัว หรือเซ็นสดใหม่หลังกดบันทึกเอกสาร"
        signerName={lockedRequesterName || recordedBy}
        signerRole="ผู้ขอเบิก (Requester)"
        docNo={dbmNo || 'DBM'}
        docTitle={`${expenseType || 'รายการขอเบิก'} - โครงการ ${project}`}
        amount={calculatedTotal}
        actionType="save"
        confirmButtonText="ยืนยันลายเซ็นและบันทึกขอเบิก"
        initialSignature={requesterSignature}
      />
    </div>
  );
}
