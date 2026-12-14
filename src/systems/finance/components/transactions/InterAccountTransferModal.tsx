import { useState, useEffect, useMemo, useRef, FormEvent } from 'react';
import { Transaction } from '../../types';
import {
  X,
  Save,
  ArrowLeftRight,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  Lock,
  ChevronDown
} from 'lucide-react';
import { SearchableCombobox } from '../SearchableCombobox';
import { numberToThaiBaht, getCompanyProfile } from '../../utils/thaiBahtText';
import { generateTRNumber } from '../../utils/paymentUtils';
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
import { formatThaiDateFromIso, getScopedProjectsForCompany } from './ledgerFormShared';
import { UnsavedChangesDialog } from './UnsavedChangesDialog';

export interface InterAccountTransferModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    tx: Omit<Transaction, 'id' | 'createdAt'>,
    existingId?: string,
    pairedTx?: Omit<Transaction, 'id' | 'createdAt'>
  ) => void;
  existingTransactions?: Transaction[];
  projectsList: string[];
  initialCompany?: string;
  initialSourceAccount?: string;
  initialDescription?: string;
  initialAmount?: number;
  initialDate?: string;
  layoutMode?: 'modal' | 'inline';
  onDirtyChange?: (isDirty: boolean) => void;
}

export function InterAccountTransferModal({
  isOpen,
  onClose,
  onSave,
  existingTransactions = [],
  projectsList,
  initialCompany,
  initialSourceAccount,
  initialDescription,
  initialAmount,
  initialDate,
  layoutMode = 'modal',
  onDirtyChange
}: InterAccountTransferModalProps) {
  const masterData = useMasterData();
  const suggestions = useDatabaseSuggestions();
  const { activeUserName } = useActiveUser();
  const recordedBy = (activeUserName || getActiveUserName() || '').trim();

  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [refDocNo, setRefDocNo] = useState('');
  const [company, setCompany] = useState('');
  const [sourceAccount, setSourceAccount] = useState('');
  const [destAccount, setDestAccount] = useState('');
  const [description, setDescription] = useState('');
  const [project, setProject] = useState('');
  const [amount, setAmount] = useState('');
  const [remarks, setRemarks] = useState('');
  const [reconcileStatus, setReconcileStatus] = useState<'pending' | 'reconciled'>('pending');
  const [formError, setFormError] = useState<string | null>(null);
  const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);
  const [savedNextNotice, setSavedNextNotice] = useState<string | null>(null);

  const saveAndContinueRef = useRef(false);
  const initialSnapshotRef = useRef<string>('');
  const formAlertRef = useRef<HTMLDivElement>(null);

  const activeMasterCompanies = masterData.companies.filter(c => c.isActive !== false);
  const selectedMasterCompany = company.trim() ? findMasterCompany(company) : null;
  const selectedCompanyCode = selectedMasterCompany ? selectedMasterCompany.code : '';

  const ownAllCompanyBanks = useMemo(
    () => (selectedCompanyCode ? getBankAccountsForCompany(masterData.bankAccounts, selectedCompanyCode) : []),
    [masterData.bankAccounts, selectedCompanyCode]
  );

  const ownAllAccountLabels = useMemo(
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

  const nextAutoDocNo = useMemo(
    () => generateTRNumber(existingTransactions, date),
    [existingTransactions, date]
  );

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setShowUnsavedConfirm(false);
    setSavedNextNotice(null);

    const resolvedInitComp =
      initialCompany && initialCompany !== 'all' && initialCompany !== 'ALL'
        ? findMasterCompany(initialCompany).code
        : '';
    const ownLabels = resolvedInitComp
      ? getBankAccountsForCompany(masterData.bankAccounts, resolvedInitComp)
          .map(resolveBankAccountLabel)
          .filter(Boolean)
      : [];
    const matchedSrc =
      resolvedInitComp && initialSourceAccount && initialSourceAccount !== 'all'
        ? ownLabels.find(
            lbl => lbl === initialSourceAccount || lbl.includes(initialSourceAccount) || initialSourceAccount.includes(lbl)
          )
        : undefined;
    const defSrc = matchedSrc || '';
    const todayIso =
      initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate)
        ? initialDate
        : new Date().toISOString().split('T')[0];
    const defDesc = (initialDescription || '').trim();
    const defAmt = initialAmount && initialAmount > 0 ? String(initialAmount) : '';

    setDate(todayIso);
    setRefDocNo('');
    setCompany(resolvedInitComp);
    setSourceAccount(defSrc);
    setDestAccount('');
    setDescription(defDesc);
    setProject('');
    setAmount(defAmt);
    setRemarks('');
    setReconcileStatus('pending');

    initialSnapshotRef.current = JSON.stringify({
      date: todayIso,
      refDocNo: '',
      company: resolvedInitComp,
      sourceAccount: defSrc,
      destAccount: '',
      description: defDesc,
      project: '',
      amount: defAmt,
      remarks: '',
      reconcileStatus: 'pending'
    });
    onDirtyChange?.(false);
  }, [isOpen, initialCompany, initialSourceAccount, initialDescription, initialAmount, initialDate]);

  useEffect(() => {
    if (destAccount && (destAccount === sourceAccount || !ownAllAccountLabels.includes(destAccount))) {
      setDestAccount('');
    }
  }, [sourceAccount, destAccount, ownAllAccountLabels]);

  const isDirty = useMemo(() => {
    if (!isOpen || !initialSnapshotRef.current) return false;
    try {
      const initObj = JSON.parse(initialSnapshotRef.current);
      const curObj: Record<string, string> = {
        date,
        refDocNo,
        company: selectedCompanyCode,
        sourceAccount,
        destAccount,
        description,
        project,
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
    refDocNo,
    selectedCompanyCode,
    sourceAccount,
    destAccount,
    description,
    project,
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
    setSourceAccount('');
    setDestAccount('');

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

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedCompanyCode) {
      setFormError('กรุณาเลือกบริษัท / กิจการร่วมค้า');
      return;
    }
    if (numAmount <= 0) {
      setFormError('กรุณาระบุจำนวนเงินที่โอนมากกว่า 0');
      return;
    }
    if (ownAllAccountLabels.length < 2) {
      setFormError(`บริษัท ${selectedCompanyCode} ต้องมีบัญชีธนาคารอย่างน้อย 2 บัญชีจึงจะโอนระหว่างบัญชีได้`);
      return;
    }
    if (!sourceAccount.trim() || !ownAllAccountLabels.includes(sourceAccount)) {
      setFormError(`กรุณาเลือกบัญชีต้นทางที่สังกัดบริษัท ${selectedCompanyCode}`);
      return;
    }
    if (!destAccount.trim() || !ownAllAccountLabels.includes(destAccount)) {
      setFormError(`กรุณาเลือกบัญชีปลายทางที่สังกัดบริษัท ${selectedCompanyCode}`);
      return;
    }
    if (sourceAccount === destAccount) {
      setFormError('บัญชีต้นทางและบัญชีปลายทางต้องเป็นคนละบัญชีกัน');
      return;
    }

    const matchedSrcBank = findMasterBankAccountByLabel(masterData.bankAccounts, sourceAccount);
    const matchedDstBank = findMasterBankAccountByLabel(masterData.bankAccounts, destAccount);
    if (
      (matchedSrcBank && findMasterCompany(matchedSrcBank.companyCode).code.toUpperCase() !== selectedCompanyCode.toUpperCase()) ||
      (matchedDstBank && findMasterCompany(matchedDstBank.companyCode).code.toUpperCase() !== selectedCompanyCode.toUpperCase())
    ) {
      setFormError(`บัญชีคู่โอนต้องสังกัดบริษัท ${selectedCompanyCode} เดียวกันเท่านั้น`);
      return;
    }

    const formattedThaiDate = formatThaiDateFromIso(date);
    if (!formattedThaiDate) {
      setFormError('รูปแบบวันที่ไม่ถูกต้อง');
      return;
    }

    const cleanDoc = nextAutoDocNo;
    const cleanRefDoc = refDocNo.trim();
    const cleanDesc = description.trim();
    const cleanRemarks = remarks.trim();
    const resolvedProject = project.trim() || '-';

    const basePayload = {
      date: formattedThaiDate,
      isoDate: date,
      docNo: cleanDoc,
      refDocNo: cleanRefDoc || undefined,
      company: selectedCompanyCode,
      project: resolvedProject,
      status: reconcileStatus,
      sourceType: 'manual' as const,
      recordedBy,
      reconciledAt: reconcileStatus === 'reconciled' ? new Date().toISOString() : undefined,
      reconciledBy: reconcileStatus === 'reconciled' ? recordedBy : undefined
    };

    const outgoingTx: Omit<Transaction, 'id' | 'createdAt'> = {
      ...basePayload,
      account: sourceAccount,
      description: cleanDesc,
      category: 'โอนระหว่างบัญชี',
      debit: 0,
      credit: numAmount,
      remarks: [cleanRemarks, `โอนเข้าบัญชี: ${destAccount}`].filter(Boolean).join(' | ')
    };

    const incomingTx: Omit<Transaction, 'id' | 'createdAt'> = {
      ...basePayload,
      account: destAccount,
      description: `[รับโอนระหว่างบัญชี] ${cleanDesc} (จาก ${sourceAccount})`,
      category: 'โอนระหว่างบัญชีธนาคาร (ย้ายเงินสด)',
      debit: numAmount,
      credit: 0,
      remarks: [cleanRemarks, `รายการคู่โอนจาก: ${sourceAccount}`].filter(Boolean).join(' | ')
    };

    const shouldKeepOpen = saveAndContinueRef.current;
    saveAndContinueRef.current = false;

    onDirtyChange?.(false);
    onSave(outgoingTx, undefined, incomingTx);

    if (shouldKeepOpen) {
      setRefDocNo('');
      setDescription('');
      setAmount('');
      setRemarks('');
      setSavedNextNotice(`บันทึกรายการโอน "${cleanDoc}" เรียบร้อย — พร้อมกรอกรายการถัดไป`);
      initialSnapshotRef.current = JSON.stringify({
        date,
        refDocNo: '',
        company: selectedCompanyCode,
        sourceAccount,
        destAccount,
        description: '',
        project,
        amount: '',
        remarks: '',
        reconcileStatus
      });
      return;
    }

    onClose();
  };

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
        aria-labelledby="transfer-modal-title"
        className={
          isInline
            ? 'bg-white rounded-2xl w-full flex flex-col border border-slate-200/90 shadow-sm overflow-hidden'
            : 'bg-white rounded-2xl max-w-4xl w-full border border-slate-200/90 shadow-2xl overflow-hidden max-h-[94vh] flex flex-col motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150'
        }
      >
        {/* Dedicated Transfer Header */}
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
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border bg-blue-50 text-[#005aa9] border-blue-200/80"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 id="transfer-modal-title" className="text-base font-bold text-slate-900 tracking-tight truncate">
                  โอนเงินระหว่างบัญชี (TR)
                </h3>
                {isDirty && <span className="text-xs font-semibold text-amber-800">· ยังไม่ได้บันทึก</span>}
              </div>
              <p className="text-xs text-slate-600 truncate mt-0.5">
                {companyProfile
                  ? `${companyProfile.logoText} · ${companyProfile.fullName} · ลงบัญชีคู่ Cr. ต้นทาง + Dr. ปลายทางอัตโนมัติ`
                  : 'ย้ายเงินระหว่างบัญชี / ไถ่ถอนกองทุน KTSV ภายในบริษัทเดียวกัน (ลงบัญชีคู่อัตโนมัติ)'}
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
          id="transfer-ledger-form"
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

          {/* Zone 1: Transfer Purpose & Amount */}
          <div className="px-5 sm:px-6 py-4 border-b space-y-2.5 bg-blue-50/40 border-blue-100">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-start">
              <div className="sm:col-span-7">
                <label htmlFor="tr-description" className="font-semibold text-slate-700 block mb-1">
                  วัตถุประสงค์ / รายละเอียดการโอน <span className="text-rose-600">*</span>
                </label>
                <input
                  id="tr-description"
                  type="text"
                  required
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="เช่น โอนเข้าบัญชีกระแสรายวัน / ไถ่ถอนกองทุน KTSV เข้า SA"
                  className="w-full h-[42px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] text-sm font-medium"
                />
              </div>

              <div className="sm:col-span-5">
                <label htmlFor="tr-amount" className="font-semibold text-slate-700 block mb-1">
                  จำนวนเงินที่โอน (บาท) <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <input
                    id="tr-amount"
                    type="number"
                    step="any"
                    required
                    value={amount}
                    onChange={e => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full h-[42px] pl-3 pr-12 bg-white border border-blue-300 text-[#005aa9] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/25 focus:border-[#005aa9] text-xl font-bold font-mono tabular-nums text-right [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 font-semibold text-xs text-slate-500 pointer-events-none">
                    บาท
                  </span>
                </div>
              </div>
            </div>

            <div className="text-right text-xs text-slate-600">
              <span className="text-slate-500 mr-1">ตัวอักษร:</span>
              <span className="font-semibold text-slate-800">{thaiBahtText}</span>
            </div>
          </div>

          {/* Zone 2 & 3 */}
          <div className="p-5 sm:p-6 space-y-5">
            <div className="space-y-3.5">
              <div className="text-xs font-semibold text-slate-600">ข้อมูลเอกสารและคู่บัญชีโอนเงิน</div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label htmlFor="tr-date" className="font-semibold text-slate-700 block mb-1">
                    วันที่โอนเงิน <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="tr-date"
                    type="date"
                    required
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    className="w-full h-[38px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-medium tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="tr-docno" className="font-semibold text-slate-700 flex items-center gap-1 mb-1">
                    <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>เลขที่เอกสารโอน (TR อัตโนมัติ)</span>
                  </label>
                  <input
                    id="tr-docno"
                    type="text"
                    readOnly
                    aria-readonly="true"
                    tabIndex={-1}
                    value={nextAutoDocNo}
                    title="เลขที่เอกสารออกโดยระบบอัตโนมัติ ห้ามแก้ไขเพื่อป้องกันเลขซ้ำหรือข้ามลำดับ"
                    className="w-full h-[38px] px-3 bg-slate-100 border border-slate-200 rounded-lg font-mono font-bold text-slate-700 cursor-not-allowed select-all focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="tr-ref-docno" className="font-semibold text-slate-700 block mb-1">
                    เลขอ้างอิงสลิป / รายการ (Ref)
                  </label>
                  <input
                    id="tr-ref-docno"
                    type="text"
                    value={refDocNo}
                    onChange={e => setRefDocNo(e.target.value)}
                    placeholder="เลขที่รายการโอน / สลิป (ถ้ามี)"
                    className="w-full h-[38px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-mono font-medium placeholder:font-sans placeholder:text-slate-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
                <div>
                  <label htmlFor="tr-company" className="font-semibold text-slate-700 block mb-1">
                    บริษัท / กิจการร่วมค้า <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <select
                      id="tr-company"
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
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>

                <SearchableCombobox
                  id="tr-project"
                  label={selectedCompanyCode ? `โครงการที่เกี่ยวข้อง (${selectedCompanyCode}) (ไม่บังคับ)` : 'โครงการที่เกี่ยวข้อง (ไม่บังคับ)'}
                  value={project}
                  onChange={val => setProject(val)}
                  options={scopedProjects}
                  placeholder={selectedCompanyCode ? `เลือกโครงการของ ${selectedCompanyCode} (หรือเว้นว่าง)` : 'เลือกหรือเว้นว่าง'}
                  allowCustom={true}
                  accentColor="blue"
                  inputClassName="min-h-[38px]"
                />
              </div>

              {/* Dedicated Source -> Destination Bank Pair */}
              <div className="p-3.5 rounded-xl bg-blue-50/50 border border-blue-200/80 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-blue-950 flex items-center gap-1.5">
                    <ArrowLeftRight className="w-3.5 h-3.5 text-[#005aa9]" />
                    <span>จับคู่บัญชีต้นทางและบัญชีปลายทาง (รวมบัญชีกองทุน KTSV)</span>
                  </span>
                  <span className="text-[11px] text-[#005aa9] font-medium">บันทึก Cr. ต้นทาง + Dr. ปลายทางพร้อมกัน</span>
                </div>

                {!selectedCompanyCode ? (
                  <div className="h-[38px] px-3 rounded-lg border border-blue-200/70 bg-white text-slate-500 text-xs flex items-center">
                    <span>กรุณาเลือกบริษัทก่อนเพื่อแสดงบัญชีธนาคารต้นทาง-ปลายทาง</span>
                  </div>
                ) : ownAllAccountLabels.length < 2 ? (
                  <div className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-medium flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>
                      บริษัท {selectedCompanyCode} มีบัญชีที่ใช้งานอยู่ {ownAllAccountLabels.length} บัญชี — ต้องมีอย่างน้อย 2 บัญชีจึงจะโอนระหว่างบัญชีได้
                    </span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label htmlFor="tr-source-account" className="font-semibold text-slate-700 block mb-1">
                        โอนออกจากบัญชีต้นทาง (Cr.) <span className="text-rose-600">*</span>
                      </label>
                      <div className="relative">
                        <select
                          id="tr-source-account"
                          required
                          value={sourceAccount}
                          onChange={e => {
                            setSourceAccount(e.target.value);
                            setFormError(null);
                          }}
                          className="w-full h-[38px] pl-3 pr-8 bg-white border border-rose-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-mono text-xs font-semibold text-slate-900 appearance-none cursor-pointer"
                        >
                          <option value="">-- เลือกบัญชีต้นทาง (เงินออก) --</option>
                          {ownAllAccountLabels.map((lbl, idx) => (
                            <option key={`src-${idx}`} value={lbl}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="tr-dest-account" className="font-semibold text-slate-700 block mb-1">
                        โอนเข้าบัญชีปลายทาง (Dr.) <span className="text-rose-600">*</span>
                      </label>
                      <div className="relative">
                        <select
                          id="tr-dest-account"
                          required
                          value={destAccount}
                          onChange={e => {
                            setDestAccount(e.target.value);
                            setFormError(null);
                          }}
                          className="w-full h-[38px] pl-3 pr-8 bg-white border border-emerald-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-mono text-xs font-semibold text-slate-900 appearance-none cursor-pointer"
                        >
                          <option value="">-- เลือกบัญชีปลายทาง (เงินเข้า) --</option>
                          {ownAllAccountLabels
                            .filter(lbl => lbl !== sourceAccount)
                            .map((lbl, idx) => (
                              <option key={`dst-${idx}`} value={lbl}>
                                {lbl}
                              </option>
                            ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Zone 3 */}
            <div className="pt-4 border-t border-slate-100 space-y-3.5">
              <div className="text-xs font-semibold text-slate-600">การตรวจสอบและข้อมูลเพิ่มเติม</div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                <div>
                  <span id="tr-reconcile-label" className="font-semibold text-slate-700 block mb-1">
                    สถานะกระทบยอด Statement
                  </span>
                  <div
                    role="radiogroup"
                    aria-labelledby="tr-reconcile-label"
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
                  <label htmlFor="tr-remarks" className="font-semibold text-slate-700 block mb-1">
                    หมายเหตุเพิ่มเติม
                  </label>
                  <input
                    id="tr-remarks"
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
          <div className="text-xs text-slate-600">
            ผู้บันทึก: <strong className="text-slate-800 font-semibold">{recordedBy}</strong>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={handleRequestClose}
              className="px-4 min-h-[38px] rounded-lg text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 font-semibold cursor-pointer transition-colors text-xs whitespace-nowrap"
            >
              {isInline ? 'กลับหน้ารายการ' : 'ยกเลิก'}
            </button>
            <button
              type="submit"
              form="transfer-ledger-form"
              onClick={() => {
                saveAndContinueRef.current = true;
              }}
              className="px-3.5 min-h-[38px] rounded-lg text-[#005aa9] bg-white border border-blue-200 hover:bg-blue-50 font-semibold cursor-pointer transition-colors text-xs whitespace-nowrap"
            >
              บันทึก &amp; เพิ่มต่อ
            </button>
            <button
              type="submit"
              form="transfer-ledger-form"
              onClick={() => {
                saveAndContinueRef.current = false;
              }}
              className="px-5 min-h-[38px] rounded-lg font-semibold text-white bg-[#005aa9] hover:bg-[#004887] shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors text-xs whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              <span>บันทึกรายการโอน</span>
            </button>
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
