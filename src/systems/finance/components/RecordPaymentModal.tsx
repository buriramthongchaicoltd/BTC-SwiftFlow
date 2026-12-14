import { useState, useEffect, useRef, FormEvent, DragEvent } from 'react';
import { Disbursement } from '../types';
import {
  X, CheckCircle2, Link, Building2,
  CreditCard, Banknote, FileCheck, Upload, Image,
  Eye, Trash2, AlertCircle, ShieldCheck,
  Loader2, ExternalLink, ChevronDown, ChevronRight, Lock
} from 'lucide-react';
import QRCode from 'qrcode';
import { SignatureActionModal } from './SignatureActionModal';
import { numberToThaiBaht, getCompanyProfile } from '../utils/thaiBahtText';
import { formatSignerDisplay, generateAuditCertificateId } from '../utils/paymentUtils';
import { formatDisbursementItemsSummary, getDisbursementItemDescriptions } from '../utils/accounting';
import { getActiveUserName, useActiveUser } from '../services/userService';
import { deleteFileFromDrive, uploadFileToDrive } from '../services/googleDriveService';
import { formatThaiDateDisplay, normalizeToIsoYmd } from '../services/btcFlowWorkspaceService';
import {
  extractDriveFileId,
  normalizeGoogleDriveImageUrl,
  prepareImageBlobForDriveUpload,
  toDrivePdfPreviewUrl,
  toDriveViewerUrl
} from '../utils/imageUtils';
import {
  detectPayeeEntityType,
  findMasterBankAccountByLabel,
  findMasterPayee,
  getBankAccountsForCompany,
  isValidThaiTaxId,
  resolveBankAccountLabel,
  useMasterData
} from '../services/masterDataService';

interface RecordPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  disbursement: Disbursement | null;
  disbursements?: Disbursement[];
  onConfirmPayment: (
    id: string,
    paymentData: {
      payerAccount: string;
      chequeNo: string;
      paymentDate: string;
      transferAmount: number;
      fee: number;
      paymentMethod: string;
      documentLink: string;
      paymentSlipUrl?: string;
      paymentSlipName?: string;
      financeRecordedBy: string;
      financeSignature?: string;
      pvNo: string;
      paidAt: string;
      auditCertificateId: string;
      status: 'paid';
      payeeTaxId?: string;
      payeeAddress?: string;
      payeeBranch?: string;
      payeeEntityType?: 'individual' | 'juristic';
      taxInvoiceType?: Disbursement['taxInvoiceType'];
      taxInvoiceNo?: string;
      taxInvoiceDate?: string;
      whtFormType?: Disbursement['whtFormType'];
      whtIncomeType?: string;
      whtBookNo?: string;
      whtCertNo?: string;
    }
  ) => void;
  accountsList: string[];
}

export function RecordPaymentModal({
  isOpen,
  onClose,
  disbursement,
  disbursements = [],
  onConfirmPayment,
  accountsList
}: RecordPaymentModalProps) {
  // Step 2 & 3 state
  const [payerAccount, setPayerAccount] = useState('');
  const [expressPvNo, setExpressPvNo] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'โอนเงินผ่านธนาคาร' | 'เช็คสั่งจ่าย' | 'เงินสด/เงินสดย่อย' | ''>('');
  const [chequeNo, setChequeNo] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [transferAmount, setTransferAmount] = useState<string>('');
  const [fee, setFee] = useState<string>('');
  const [documentLink, setDocumentLink] = useState('');
  const [paymentSlipUrl, setPaymentSlipUrl] = useState<string>('');
  const [paymentSlipName, setPaymentSlipName] = useState<string>('');
  const { activeUserName } = useActiveUser();
  const financeRecordedBy = (activeUserName || getActiveUserName()).trim();
  const [payerSignature, setPayerSignature] = useState<string>('');
  const [showSignModal, setShowSignModal] = useState<boolean>(false);
  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
  const [previewSlip, setPreviewSlip] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isUploadingSlip, setIsUploadingSlip] = useState<boolean>(false);
  const [showTaxPanel, setShowTaxPanel] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Statutory Tax & 50 ทวิ Verification (Confirmed at payment / Express handoff)
  const [payeeTaxId, setPayeeTaxId] = useState('');
  const [payeeAddress, setPayeeAddress] = useState('');
  const [payeeBranch, setPayeeBranch] = useState('');
  const [payeeEntityType, setPayeeEntityType] = useState<'individual' | 'juristic'>('juristic');
  const [taxInvoiceType, setTaxInvoiceType] = useState<NonNullable<Disbursement['taxInvoiceType']>>('none');
  const [taxInvoiceNo, setTaxInvoiceNo] = useState('');
  const [taxInvoiceDate, setTaxInvoiceDate] = useState('');
  const [whtFormType, setWhtFormType] = useState<NonNullable<Disbursement['whtFormType']>>('none');
  const [whtIncomeType, setWhtIncomeType] = useState('');
  const [whtBookNo, setWhtBookNo] = useState('');
  const [whtCertNo, setWhtCertNo] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const formAlertRef = useRef<HTMLDivElement | null>(null);
  const initialSlipDriveIdRef = useRef<string>('');
  const sessionUploadedSlipIdsRef = useRef<string[]>([]);

  const masterData = useMasterData();

  useEffect(() => {
    if (formError) {
      formAlertRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [formError]);

  // Initialize values when disbursement opens
  useEffect(() => {
    if (disbursement && isOpen) {
      setFormError(null);
      sessionUploadedSlipIdsRef.current = [];
      initialSlipDriveIdRef.current =
        extractDriveFileId(disbursement.paymentSlipUrl) ||
        extractDriveFileId(disbursement.documentLink) ||
        '';
      const ownCompanyAccounts = getBankAccountsForCompany(
        masterData.bankAccounts,
        disbursement.company,
        { excludeFunds: true }
      );
      const matchedExisting = findMasterBankAccountByLabel(ownCompanyAccounts, disbursement.payerAccount);
      const existingValid = matchedExisting
        ? (disbursement.payerAccount || resolveBankAccountLabel(matchedExisting))
        : '';

      setPayerAccount(existingValid || '');
      setExpressPvNo(disbursement.pvNo || '');
      
      // Carry over payment method from DBM only if specified
      if (disbursement.paymentMethod?.includes('เช็ค')) {
        setPaymentMethod('เช็คสั่งจ่าย');
      } else if (disbursement.paymentMethod?.includes('เงินสด')) {
        setPaymentMethod('เงินสด/เงินสดย่อย');
      } else if (disbursement.paymentMethod?.includes('โอน')) {
        setPaymentMethod('โอนเงินผ่านธนาคาร');
      } else {
        setPaymentMethod('');
      }

      setChequeNo(disbursement.chequeNo || '');
      
      const today = new Date();
      const thaiYear = today.getFullYear() + 543;
      const formattedToday = `${today.getDate().toString().padStart(2, '0')}/${(today.getMonth() + 1).toString().padStart(2, '0')}/${thaiYear}`;
      const existingPayDate = formatThaiDateDisplay(disbursement.paymentDate, '');
      setPaymentDate(existingPayDate || formattedToday);

      const netAmount = disbursement.transferAmount && disbursement.transferAmount > 0 
        ? disbursement.transferAmount 
        : disbursement.totalAmount;
      setTransferAmount(netAmount.toString());
      setFee(disbursement.fee ? disbursement.fee.toString() : '');
      setDocumentLink(disbursement.documentLink || '');
      setPaymentSlipUrl(disbursement.paymentSlipUrl || '');
      setPaymentSlipName(disbursement.paymentSlipName || '');
      setPayerSignature(disbursement.financeSignature || '');

      const matchedPayee = findMasterPayee(masterData.payees, disbursement.payeeName, { includeInactive: true });
      const resolvedTaxId = (disbursement.payeeTaxId || matchedPayee?.taxId || '').trim();
      const resolvedEntity = detectPayeeEntityType(
        disbursement.payeeName,
        resolvedTaxId,
        disbursement.payeeEntityType || matchedPayee?.entityType
      );
      const hasVat = (disbursement.vatTotalAmount || 0) > 0;
      const hasWht = (disbursement.taxDeductionTotalAmount || 0) > 0;

      setPayeeTaxId(resolvedTaxId);
      setPayeeAddress(disbursement.payeeAddress || matchedPayee?.address || '');
      setPayeeBranch(disbursement.payeeBranch || matchedPayee?.branch || '');
      setPayeeEntityType(resolvedEntity);
      setTaxInvoiceType(disbursement.taxInvoiceType || (hasVat ? 'full_tax_invoice' : 'none'));
      setTaxInvoiceNo(disbursement.taxInvoiceNo || '');
      setTaxInvoiceDate(formatThaiDateDisplay(disbursement.taxInvoiceDate, ''));
      setWhtFormType(
        disbursement.whtFormType && disbursement.whtFormType !== 'none'
          ? disbursement.whtFormType
          : hasWht
          ? resolvedEntity === 'individual'
            ? 'pnd3'
            : 'pnd53'
          : 'none'
      );
      setWhtIncomeType(disbursement.whtIncomeType || disbursement.expenseType || '');
      setWhtBookNo(disbursement.whtBookNo || '');
      setWhtCertNo(disbursement.whtCertNo || '');
      setShowTaxPanel(
        Boolean(
          hasVat ||
          hasWht ||
          disbursement.taxInvoiceNo ||
          (disbursement.whtFormType && disbursement.whtFormType !== 'none')
        )
      );
    }
  }, [disbursement, isOpen, accountsList, masterData.bankAccounts, masterData.payees]);

  // Generate QR Code dynamically whenever documentLink changes
  useEffect(() => {
    if (documentLink && documentLink.trim().startsWith('http')) {
      QRCode.toDataURL(documentLink.trim(), { width: 140, margin: 1 })
        .then(url => setQrCodeUrl(url))
        .catch(() => setQrCodeUrl(''));
    } else {
      setQrCodeUrl('');
    }
  }, [documentLink]);

  // Handle Paste (Ctrl+V) anywhere in the modal to save the slip locally.
  useEffect(() => {
    if (!isOpen) return;

    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            const pastedFile = new File(
              [file],
              `slip_${Date.now()}.png`,
              { type: file.type || 'image/png' }
            );
            handleFileUpload(pastedFile);
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isOpen, disbursement?.id, paymentDate, expressPvNo]);

  const handleCloseModal = () => {
    // Discard any unsaved slip uploads created during this cancelled modal session
    const unsavedIds = [...sessionUploadedSlipIdsRef.current];
    sessionUploadedSlipIdsRef.current = [];
    unsavedIds.forEach(fid => {
      deleteFileFromDrive(fid).catch(console.error);
    });
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showSignModal) return;
      if (previewSlip) {
        e.preventDefault();
        setPreviewSlip(false);
        return;
      }
      if (isUploadingSlip) return;
      e.preventDefault();
      handleCloseModal();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, showSignModal, previewSlip, isUploadingSlip, onClose]);

  if (!isOpen || !disbursement) return null;

  const companyProfile = getCompanyProfile(disbursement.company);
  const certId = disbursement.auditCertificateId || generateAuditCertificateId(disbursement.dbmNo);

  const ownCompanyAccounts = getBankAccountsForCompany(
    masterData.bankAccounts,
    disbursement.company,
    { excludeFunds: true }
  );
  const allCompanyAccounts = getBankAccountsForCompany(masterData.bankAccounts, disbursement.company);
  const hasFundAccountsOnlyExcluded = allCompanyAccounts.length > ownCompanyAccounts.length;
  const ownCompanyAccountLabels = ownCompanyAccounts.map(resolveBankAccountLabel).filter(Boolean);
  const hasSelectedOwnBank = Boolean(
    payerAccount &&
    ownCompanyAccountLabels.includes(payerAccount)
  );

  const handleFileUpload = async (file: File) => {
    if (!file) return;
    setFormError(null);

    if (file.size > 15 * 1024 * 1024) {
      setFormError('ขนาดไฟล์สลิปต้องไม่เกิน 15 MB');
      return;
    }

    const slipDate = normalizeToIsoYmd(paymentDate || disbursement.entryDate);
    const slipDocNo = expressPvNo.trim() || disbursement.dbmNo || 'PV';

    setIsUploadingSlip(true);
    try {
      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      const prepared = !isPdf && file.type.startsWith('image/')
        ? await prepareImageBlobForDriveUpload(file, { maxWidth: 1800, maxHeight: 1800, maxBytes: 1.8 * 1024 * 1024 })
        : { blob: file, fileName: file.name, mimeType: file.type || 'application/octet-stream' };

      const uploaded = await uploadFileToDrive(
        prepared.blob,
        prepared.fileName,
        slipDocNo,
        undefined,
        slipDate,
        1,
        'slip'
      );

      // Delete any previous unsaved slip upload from this modal session before keeping the new one
      const prevSessionIds = [...sessionUploadedSlipIdsRef.current];
      sessionUploadedSlipIdsRef.current = [uploaded.fileId];
      prevSessionIds.forEach(oldTmpId => {
        if (oldTmpId && oldTmpId !== uploaded.fileId) {
          deleteFileFromDrive(oldTmpId).catch(console.error);
        }
      });

      setDocumentLink(uploaded.webViewLink);
      setPaymentSlipName(uploaded.standardName);
      setPaymentSlipUrl(isPdf ? uploaded.webViewLink : uploaded.previewUrl);
    } catch (err: any) {
      console.error('Slip upload failed:', err);
      setFormError(err?.message || 'แนบสลิปไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setIsUploadingSlip(false);
    }
  };

  const handleRemoveSlip = () => {
    const currentSlipDriveId = extractDriveFileId(paymentSlipUrl) || extractDriveFileId(documentLink);

    // If user removes a file uploaded during this unsaved session, delete it from Drive immediately
    if (currentSlipDriveId && sessionUploadedSlipIdsRef.current.includes(currentSlipDriveId)) {
      sessionUploadedSlipIdsRef.current = sessionUploadedSlipIdsRef.current.filter(
        fid => fid !== currentSlipDriveId
      );
      deleteFileFromDrive(currentSlipDriveId).catch(console.error);
    }

    if (currentSlipDriveId && extractDriveFileId(documentLink) === currentSlipDriveId) {
      setDocumentLink('');
    }
    setPaymentSlipUrl('');
    setPaymentSlipName('');
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  const formatMoney = (amount?: number) => {
    if (amount === undefined || amount === null || isNaN(amount)) return '0.00';
    return amount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const executePayment = (signatureToUse?: string) => {
    const finalAmount = parseFloat(transferAmount) || disbursement.totalAmount;
    const finalFee = parseFloat(fee) || 0;
    const finalSig = signatureToUse !== undefined ? signatureToUse : payerSignature;

    const finalSlipDriveId =
      extractDriveFileId(paymentSlipUrl) || extractDriveFileId(documentLink) || '';
    const toDeleteIds = new Set<string>();
    if (initialSlipDriveIdRef.current && initialSlipDriveIdRef.current !== finalSlipDriveId) {
      toDeleteIds.add(initialSlipDriveIdRef.current);
    }
    sessionUploadedSlipIdsRef.current.forEach(fid => {
      if (fid && fid !== finalSlipDriveId) {
        toDeleteIds.add(fid);
      }
    });
    sessionUploadedSlipIdsRef.current = [];
    toDeleteIds.forEach(fid => {
      deleteFileFromDrive(fid).catch(console.error);
    });

    // Generate or retain PV No
    const nowIso = new Date().toISOString();

    const cleanTaxId = payeeTaxId.replace(/[\s-]/g, '').trim();

    onConfirmPayment(disbursement.id, {
      payerAccount: payerAccount.trim(),
      chequeNo: chequeNo.trim(),
      paymentDate: paymentDate.trim(),
      transferAmount: finalAmount,
      fee: finalFee,
      paymentMethod: paymentMethod || 'โอนเงินผ่านธนาคาร',
      documentLink: documentLink.trim(),
      paymentSlipUrl,
      paymentSlipName,
      financeRecordedBy: financeRecordedBy.trim(),
      financeSignature: finalSig,
      pvNo: expressPvNo.trim(),
      paidAt: nowIso,
      auditCertificateId: certId,
      status: 'paid',
      payeeTaxId: cleanTaxId || undefined,
      payeeAddress: payeeAddress.trim() || undefined,
      payeeBranch: payeeBranch.trim() || undefined,
      payeeEntityType,
      taxInvoiceType,
      taxInvoiceNo: taxInvoiceNo.trim() || undefined,
      taxInvoiceDate: taxInvoiceDate.trim() || undefined,
      whtFormType: (disbursement.taxDeductionTotalAmount || 0) > 0 || whtFormType !== 'none' ? whtFormType : 'none',
      whtIncomeType: whtIncomeType.trim() || undefined,
      whtBookNo: whtBookNo.trim() || undefined,
      whtCertNo: whtCertNo.trim() || undefined
    });

    onClose();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!paymentMethod) {
      setFormError('กรุณาเลือกวิธีการชำระเงิน');
      return;
    }
    if (ownCompanyAccountLabels.length === 0) {
      setFormError(
        `ยังไม่มีบัญชีธนาคารของบริษัท ${companyProfile.name} (${companyProfile.fullName}) ในข้อมูลหลัก กรุณาเพิ่มบัญชีธนาคารของบริษัทนี้ในเมนูข้อมูลหลักก่อนบันทึกจ่าย`
      );
      return;
    }
    if (!hasSelectedOwnBank) {
      setFormError(`กรุณาเลือกบัญชีธนาคารที่สังกัดบริษัท ${companyProfile.name} เท่านั้น`);
      return;
    }
    const cleanTaxId = payeeTaxId.replace(/[\s-]/g, '').trim();
    if (cleanTaxId && !isValidThaiTaxId(cleanTaxId)) {
      setShowTaxPanel(true);
      setFormError('เลขประจำตัวผู้เสียภาษีผู้รับเงิน 13 หลักไม่ถูกต้องตามหลักเกณฑ์กรมสรรพากร');
      return;
    }
    if ((disbursement.taxDeductionTotalAmount || 0) > 0 && !cleanTaxId) {
      setShowTaxPanel(true);
      setFormError('รายการนี้มีการหักภาษี ณ ที่จ่าย กรุณาระบุเลขประจำตัวผู้เสียภาษี 13 หลักของผู้รับเงินเพื่อออกหนังสือ 50 ทวิ');
      return;
    }
    // Always show signature modal AFTER pressing Save so user can choose saved personal signature or live draw
    setShowSignModal(true);
  };

  const handleConfirmSignatureAndPay = (signedUrl: string) => {
    setPayerSignature(signedUrl);
    setShowSignModal(false);
    executePayment(signedUrl);
  };

  const hasTaxData =
    (disbursement.vatTotalAmount || 0) > 0 ||
    (disbursement.taxDeductionTotalAmount || 0) > 0 ||
    (disbursement.retentionTotalAmount || 0) > 0;
  const resolvedPaidAmount = parseFloat(transferAmount) || disbursement.totalAmount;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-payment-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden"
    >
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[95vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150">
        {/* Clean Header */}
        <div className="bg-white text-slate-900 px-5 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0 border-b border-slate-200">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-[#009540] flex items-center justify-center shrink-0">
              <Banknote className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 id="record-payment-modal-title" className="text-base font-bold text-slate-900 tracking-tight truncate">
                  บันทึกการจ่ายเงิน &amp; ออกเลขใบสำคัญจ่าย (PV)
                </h3>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                  <FileCheck className="w-3.5 h-3.5" />
                  <span>ส่งต่อโปรแกรมบัญชี</span>
                </span>
              </div>
              <p className="text-xs text-slate-600 truncate mt-0.5">
                {companyProfile.name} · เลขที่ {disbursement.dbmNo} · อนุมัติโดย{' '}
                {formatSignerDisplay(disbursement.approverName, disbursement.approverIsActing, disbursement.approverActualSigner) || 'ฝ่ายบริหาร'}
                {disbursement.approvalMode === 'paper_signed' ? ' (เอกสารเซ็นสด)' : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {disbursement.approvalMode === 'paper_signed' && disbursement.paperSignedEvidenceUrl && (
              <a
                href={disbursement.paperSignedEvidenceUrl}
                target="_blank"
                rel="noreferrer"
                className="min-h-[34px] px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>ดูใบเซ็นสด</span>
              </a>
            )}
            <button
              type="button"
              onClick={handleCloseModal}
              aria-label="ปิดหน้าต่าง"
              className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden bg-white">
          <div className="flex-1 overflow-y-auto text-xs text-slate-900">
            {formError && (
              <div ref={formAlertRef} className="px-5 sm:px-6 pt-4">
                <div
                  role="alert"
                  aria-live="polite"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{formError}</span>
                </div>
              </div>
            )}

            {/* Zone 1: Approved Summary & Hero Payment Amount / PV */}
            <div className="px-5 sm:px-6 py-4 bg-emerald-50/35 border-b border-emerald-100 space-y-4">
              {/* Top Approved Context Row */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start pb-3 border-b border-emerald-200/70">
                <div className="sm:col-span-5 space-y-0.5 min-w-0">
                  <div className="text-[11px] font-semibold text-slate-500">สั่งจ่ายให้แก่ (Payee)</div>
                  <div className="text-sm font-bold text-slate-900 truncate">{disbursement.payeeName}</div>
                  <div className="text-[11px] text-slate-600 font-mono truncate">
                    บัญชีปลายทาง: {disbursement.payeeBankAccount || 'ไม่ระบุ'}
                  </div>
                </div>
                <div className="sm:col-span-4 space-y-0.5 min-w-0">
                  <div className="text-[11px] font-semibold text-slate-500">โครงการ และรายการขอเบิก</div>
                  <div className="text-xs font-semibold text-slate-800 truncate" title={disbursement.project}>
                    {disbursement.project}
                  </div>
                  <div
                    className="text-[11px] text-slate-600 truncate"
                    title={getDisbursementItemDescriptions(disbursement).join('\n')}
                  >
                    {disbursement.expenseType} · {formatDisbursementItemsSummary(disbursement, 2)}
                  </div>
                </div>
                <div className="sm:col-span-3 sm:text-right">
                  <div className="text-[11px] font-semibold text-slate-500">ยอดอนุมัติตามใบเบิก</div>
                  <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                    {formatMoney(disbursement.totalAmount)}
                    <span className="text-[11px] font-sans font-medium text-slate-500 ml-1">บาท</span>
                  </div>
                </div>
              </div>

              {/* Hero Actual Payment Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-start">
                <div className="sm:col-span-4">
                  <label htmlFor="rp-transfer-amount" className="font-semibold text-slate-700 block mb-1">
                    ยอดเงินจ่ายจริงสุทธิ (บาท) <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="rp-transfer-amount"
                      type="number"
                      step="any"
                      required
                      value={transferAmount}
                      onChange={(e) => setTransferAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full h-[42px] pl-3 pr-11 bg-white border border-emerald-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#009540]/30 focus:border-[#009540] font-mono tabular-nums font-bold text-right text-emerald-800 text-lg"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 pointer-events-none">
                      บาท
                    </span>
                  </div>
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor="rp-payment-date" className="font-semibold text-slate-700 block mb-1">
                    วันที่สั่งจ่ายจริง <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="rp-payment-date"
                    type="text"
                    required
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    placeholder="วว/ดด/ปปปป"
                    className="w-full h-[42px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#009540]/30 focus:border-[#009540] text-slate-900 font-semibold tabular-nums"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor="rp-express-pv" className="font-semibold text-slate-700 block mb-1">
                    เลขที่ PV (โปรแกรมบัญชี / Express)
                  </label>
                  <input
                    id="rp-express-pv"
                    type="text"
                    value={expressPvNo}
                    onChange={(e) => setExpressPvNo(e.target.value)}
                    placeholder="กรอกเลขใบสำคัญจ่าย (PV) ในโปรแกรมบัญชี"
                    className="w-full h-[42px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#009540]/30 focus:border-[#009540] font-mono font-bold text-emerald-800"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="rp-fee" className="font-semibold text-slate-700 block mb-1">
                    ค่าธรรมเนียม
                  </label>
                  <input
                    id="rp-fee"
                    type="number"
                    step="any"
                    value={fee}
                    onChange={(e) => setFee(e.target.value)}
                    placeholder="0.00"
                    className="w-full h-[42px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#009540]/30 focus:border-[#009540] font-mono tabular-nums text-right"
                  />
                </div>
              </div>

              <div className="text-[11px] text-slate-600">
                <span className="text-slate-500 mr-1">จำนวนเงินตัวอักษร:</span>
                <span className="font-semibold text-slate-800">({numberToThaiBaht(resolvedPaidAmount)})</span>
              </div>
            </div>

            {/* Body Zones 2-5 */}
            <div className="p-5 sm:p-6 space-y-6">
              {/* Zone 2: Payment Method & Bank Account */}
              <div className="space-y-3.5">
                <div className="text-xs font-semibold text-slate-600">
                  รูปแบบการชำระเงินและบัญชีธนาคารตัดจ่าย
                </div>

                <div>
                  <span id="rp-payment-method-label" className="font-semibold text-slate-700 block mb-1.5">
                    รูปแบบการชำระเงิน <span className="text-rose-600">*</span>
                  </span>
                  <div
                    role="radiogroup"
                    aria-labelledby="rp-payment-method-label"
                    className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                  >
                    {[
                      { id: 'โอนเงินผ่านธนาคาร', label: 'โอนเงินผ่านธนาคาร', icon: CreditCard },
                      { id: 'เช็คสั่งจ่าย', label: 'เช็คสั่งจ่าย', icon: Building2 },
                      { id: 'เงินสด/เงินสดย่อย', label: 'เงินสด / เงินสดย่อย', icon: Banknote }
                    ].map((item) => {
                      const Icon = item.icon;
                      const isSelected = paymentMethod === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => setPaymentMethod(item.id as typeof paymentMethod)}
                          className={`min-h-[38px] px-3 py-2 rounded-lg border flex items-center justify-center gap-2 font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9] ${
                            isSelected
                              ? 'bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                              : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-start">
                  <div className="sm:col-span-7">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label htmlFor="rp-payer-account" className="font-semibold text-slate-700">
                        จ่ายจากบัญชีธนาคารบริษัท ({companyProfile.name}) <span className="text-rose-600">*</span>
                      </label>
                      <span className="text-[11px] text-emerald-700 font-medium">
                        เฉพาะบัญชี {companyProfile.name}
                      </span>
                    </div>
                    {ownCompanyAccountLabels.length > 0 ? (
                      <>
                        <div className="relative">
                          <select
                            id="rp-payer-account"
                            required
                            aria-label={`จ่ายจากบัญชีธนาคารบริษัท (${companyProfile.name})`}
                            value={payerAccount}
                            onChange={(e) => {
                              setPayerAccount(e.target.value);
                              setFormError(null);
                            }}
                            className="w-full h-[38px] appearance-none pl-3 pr-8 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-mono text-xs font-semibold text-slate-900 cursor-pointer"
                          >
                            <option value="">-- เลือกบัญชีธนาคารที่จะตัดจ่าย --</option>
                            {ownCompanyAccountLabels.map((acc, i) => (
                              <option key={`own-${i}`} value={acc}>{acc}</option>
                            ))}
                          </select>
                          <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                        </div>
                        {hasFundAccountsOnlyExcluded && (
                          <p className="text-[11px] text-slate-500 mt-1">
                            บัญชีกองทุน (KTSV) ไม่ใช้จ่ายคู่ค้าโดยตรง ต้องโอนไถ่ถอนเข้าบัญชีออมทรัพย์ก่อน
                          </p>
                        )}
                      </>
                    ) : (
                      <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 text-xs font-medium flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-bold">ไม่พบบัญชีธนาคารของบริษัท {companyProfile.name}</div>
                          <div className="text-[11px] text-rose-700 mt-0.5">
                            กรุณาเพิ่มบัญชีธนาคารที่สังกัดรหัส {companyProfile.name} ในเมนูข้อมูลหลักก่อน
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="sm:col-span-5">
                    <label htmlFor="rp-cheque-no" className="font-semibold text-slate-700 block mb-1">
                      {paymentMethod === 'เช็คสั่งจ่าย' ? 'เลขที่เช็คสั่งจ่าย *' : 'เลขที่ทำรายการ / เลขอ้างอิงสลิป'}
                    </label>
                    <input
                      id="rp-cheque-no"
                      type="text"
                      value={chequeNo}
                      onChange={(e) => setChequeNo(e.target.value)}
                      placeholder={paymentMethod === 'เช็คสั่งจ่าย' ? 'ระบุเลขที่เช็คสั่งจ่าย' : 'ระบุเลขที่ทำรายการ / Ref สลิป'}
                      className="w-full h-[38px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Zone 3: Payment Slip Upload + Drive Link (Unified Evidence Zone) */}
              <div className="pt-5 border-t border-slate-200 space-y-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <Image className="w-3.5 h-3.5 text-[#009540]" />
                    <span>หลักฐานการโอนเงิน / สลิปธนาคาร</span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    ลากวางไฟล์ หรือกด <kbd className="font-mono font-semibold text-[#005aa9]">Ctrl+V</kbd> เพื่อวางภาพสลิปทันที
                  </span>
                </div>

                <div
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-3.5 text-center cursor-pointer transition-colors ${
                    isDragging
                      ? 'border-emerald-500 bg-emerald-50'
                      : paymentSlipUrl
                      ? 'border-emerald-300 bg-emerald-50/35'
                      : 'border-slate-300 hover:border-slate-400 bg-slate-50/40'
                  }`}
                >
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept="image/*,application/pdf"
                    className="hidden"
                    disabled={isUploadingSlip}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) {
                        handleFileUpload(file);
                      }
                    }}
                  />

                  {isUploadingSlip ? (
                    <div className="py-4 text-[#005aa9] flex flex-col items-center justify-center gap-1.5">
                      <Loader2 className="w-6 h-6 animate-spin" />
                      <span className="font-semibold text-xs">กำลังบันทึกสลิปในเครื่อง...</span>
                      <span className="text-[11px] text-slate-500">ไฟล์จะถูกจัดเก็บใน Browser Storage ของเครื่องนี้</span>
                    </div>
                  ) : paymentSlipUrl ? (
                    <div className="flex items-center justify-between gap-3 flex-wrap" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center gap-3 min-w-0">
                        {paymentSlipName.toLowerCase().endsWith('.pdf') ? (
                          <div className="w-12 h-12 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 flex items-center justify-center font-bold text-xs shrink-0">
                            PDF
                          </div>
                        ) : (
                          <img
                            src={normalizeGoogleDriveImageUrl(paymentSlipUrl, 300)}
                            alt="Payment Slip"
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 object-cover rounded-lg border border-emerald-300 shrink-0"
                          />
                        )}
                        <div className="text-left min-w-0">
                          <div className="font-semibold text-slate-900 truncate max-w-xs">{paymentSlipName || 'สลิปการโอนเงิน'}</div>
                          <div className="text-[11px] text-emerald-700">จัดเก็บในเครื่องนี้แล้ว</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="min-h-[32px] px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
                          title="อัปโหลดสลิปใหม่แทนของเดิม"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>เปลี่ยนไฟล์</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewSlip(true)}
                          className="min-h-[32px] px-2.5 py-1 bg-white hover:bg-slate-100 text-[#005aa9] border border-slate-200 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>ดูรูปสลิป</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleRemoveSlip}
                          aria-label="ลบสลิป"
                          className="w-8 h-8 flex items-center justify-center text-slate-500 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                          title="ลบสลิปที่แนบไว้"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="py-3 text-slate-600 flex flex-col items-center justify-center gap-1">
                      <Upload className="w-5 h-5 text-slate-500" />
                      <span className="font-semibold text-xs text-slate-700">
                        คลิกเพื่อเลือกไฟล์ หรือลากสลิปมาวางที่นี่ (จัดเก็บในเครื่องนี้)
                      </span>
                      <span className="text-[11px] text-slate-500">
                        รองรับ JPG, PNG, PDF หรือกด Ctrl+V เพื่อวางภาพสลิปทันที
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor="rp-document-link" className="font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                    <Link className="w-3.5 h-3.5 text-[#005aa9]" />
                    <span>ลิงก์เอกสารอ้างอิงออนไลน์ (ไม่บังคับ)</span>
                  </label>
                  <input
                    id="rp-document-link"
                    type="url"
                    value={documentLink}
                    onChange={(e) => setDocumentLink(e.target.value)}
                    placeholder="https://..."
                    className="w-full h-[38px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] text-xs font-mono"
                  />
                </div>
              </div>

              {/* Zone 4: Statutory Tax & 50 ทวิ Verification (Progressive Disclosure) */}
              <div className="pt-5 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <button
                    type="button"
                    aria-expanded={showTaxPanel}
                    onClick={() => setShowTaxPanel(prev => !prev)}
                    className="min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
                  >
                    {showTaxPanel ? (
                      <ChevronDown className="w-4 h-4 text-slate-600" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-600" />
                    )}
                    <span>ข้อมูลภาษีซื้อ (ภ.พ.30) และหัก ณ ที่จ่าย (50 ทวิ)</span>
                    {!hasTaxData && !showTaxPanel && (
                      <span className="text-[11px] font-normal text-slate-500">· ไม่มีรายการภาษี</span>
                    )}
                  </button>

                  {hasTaxData && (
                    <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-700">
                      {(disbursement.vatTotalAmount || 0) > 0 && (
                        <span>
                          VAT: <strong className="text-[#005aa9]">{formatMoney(disbursement.vatTotalAmount)}</strong>
                        </span>
                      )}
                      {(disbursement.taxDeductionTotalAmount || 0) > 0 && (
                        <span>
                          WHT: <strong className="text-amber-700">{formatMoney(disbursement.taxDeductionTotalAmount)}</strong>
                        </span>
                      )}
                      {(disbursement.retentionTotalAmount || 0) > 0 && (
                        <span>
                          ประกันผลงาน: <strong className="text-purple-700">{formatMoney(disbursement.retentionTotalAmount)}</strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {showTaxPanel && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2">
                    <div>
                      <label htmlFor="rp-payee-taxid" className="block font-semibold text-slate-700 mb-1">
                        เลขผู้เสียภาษีผู้รับเงิน (13 หลัก)
                        {(disbursement.taxDeductionTotalAmount || 0) > 0 && <span className="text-rose-600"> *</span>}
                      </label>
                      <input
                        id="rp-payee-taxid"
                        type="text"
                        value={payeeTaxId}
                        onChange={(e) => setPayeeTaxId(e.target.value)}
                        placeholder="0xxxxxxxxxxxx"
                        className={`w-full h-[38px] px-3 bg-white border rounded-lg font-mono focus:outline-none focus:ring-2 ${
                          payeeTaxId.trim() && !isValidThaiTaxId(payeeTaxId)
                            ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/30'
                            : 'border-slate-300 focus:ring-[#005aa9]/30 focus:border-[#005aa9]'
                        }`}
                      />
                      {payeeTaxId.trim() && !isValidThaiTaxId(payeeTaxId) && (
                        <p className="text-[11px] text-rose-600 mt-1">เลขประจำตัวผู้เสียภาษี 13 หลักไม่ถูกต้อง</p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="rp-payee-entity" className="block font-semibold text-slate-700 mb-1">
                        ประเภทผู้รับเงิน (ภ.ง.ด.)
                      </label>
                      <div className="relative">
                        <select
                          id="rp-payee-entity"
                          value={payeeEntityType}
                          onChange={(e) => {
                            const nextType = e.target.value as 'individual' | 'juristic';
                            setPayeeEntityType(nextType);
                            if ((disbursement.taxDeductionTotalAmount || 0) > 0 || whtFormType !== 'none') {
                              setWhtFormType(nextType === 'individual' ? 'pnd3' : 'pnd53');
                            }
                          }}
                          className="w-full h-[38px] appearance-none pl-3 pr-8 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] cursor-pointer"
                        >
                          <option value="juristic">นิติบุคคล (ภ.ง.ด.53)</option>
                          <option value="individual">บุคคลธรรมดา (ภ.ง.ด.3)</option>
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="rp-payee-branch" className="block font-semibold text-slate-700 mb-1">
                        สาขาผู้รับเงิน
                      </label>
                      <input
                        id="rp-payee-branch"
                        type="text"
                        value={payeeBranch}
                        onChange={(e) => setPayeeBranch(e.target.value)}
                        placeholder="สำนักงานใหญ่"
                        className="w-full h-[38px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9]"
                      />
                    </div>

                    <div>
                      <label htmlFor="rp-tax-inv-type" className="block font-semibold text-slate-700 mb-1">
                        ประเภทเอกสารภาษีซื้อ (ภ.พ.30)
                      </label>
                      <div className="relative">
                        <select
                          id="rp-tax-inv-type"
                          value={taxInvoiceType}
                          onChange={(e) => setTaxInvoiceType(e.target.value as typeof taxInvoiceType)}
                          className="w-full h-[38px] appearance-none pl-3 pr-8 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] cursor-pointer"
                        >
                          <option value="full_tax_invoice">ใบกำกับภาษีเต็มรูป (ขอคืนได้)</option>
                          <option value="non_deductible_vat">ใบกำกับภาษีซื้อต้องห้าม</option>
                          <option value="abbreviated">ใบกำกับภาษีอย่างย่อ (ขอคืนไม่ได้)</option>
                          <option value="receipt_no_vat">บิลเงินสด / ไม่มี VAT</option>
                          <option value="none">ไม่มีใบกำกับภาษี</option>
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="rp-tax-inv-no" className="block font-semibold text-slate-700 mb-1">
                        เลขที่ใบกำกับภาษีตัวจริง
                      </label>
                      <input
                        id="rp-tax-inv-no"
                        type="text"
                        value={taxInvoiceNo}
                        onChange={(e) => setTaxInvoiceNo(e.target.value)}
                        placeholder="ระบุเลขที่ใบกำกับภาษี (ถ้าได้รับแล้ว)"
                        className="w-full h-[38px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-mono"
                      />
                    </div>

                    <div>
                      <label htmlFor="rp-tax-inv-date" className="block font-semibold text-slate-700 mb-1">
                        วันที่บนใบกำกับภาษี
                      </label>
                      <input
                        id="rp-tax-inv-date"
                        type="text"
                        value={taxInvoiceDate}
                        onChange={(e) => setTaxInvoiceDate(e.target.value)}
                        placeholder="วว/ดด/ปปปป"
                        className="w-full h-[38px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] tabular-nums"
                      />
                    </div>

                    <div>
                      <label htmlFor="rp-wht-form" className="block font-semibold text-slate-700 mb-1">
                        แบบยื่นหัก ณ ที่จ่าย
                      </label>
                      <div className="relative">
                        <select
                          id="rp-wht-form"
                          value={whtFormType}
                          onChange={(e) => setWhtFormType(e.target.value as typeof whtFormType)}
                          className="w-full h-[38px] appearance-none pl-3 pr-8 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] cursor-pointer"
                        >
                          <option value="none">ไม่มีหัก ณ ที่จ่าย</option>
                          <option value="pnd53">ภ.ง.ด.53 (นิติบุคคล)</option>
                          <option value="pnd3">ภ.ง.ด.3 (บุคคลธรรมดา)</option>
                          <option value="pnd1">ภ.ง.ด.1 (เงินเดือน/ค่าจ้าง)</option>
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="rp-wht-income" className="block font-semibold text-slate-700 mb-1">
                        ประเภทเงินได้ (50 ทวิ)
                      </label>
                      <input
                        id="rp-wht-income"
                        type="text"
                        value={whtIncomeType}
                        onChange={(e) => setWhtIncomeType(e.target.value)}
                        placeholder="ค่าจ้างทำของ / ค่าเช่า / ค่าขนส่ง"
                        className="w-full h-[38px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9]"
                      />
                    </div>

                    <div>
                      <label htmlFor="rp-wht-cert" className="flex items-center gap-1 font-semibold text-slate-700 mb-1">
                        <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>เลขที่ 50 ทวิ (ระบบรันอัตโนมัติ)</span>
                      </label>
                      <input
                        id="rp-wht-cert"
                        type="text"
                        readOnly
                        aria-readonly="true"
                        tabIndex={-1}
                        value={whtCertNo}
                        placeholder={(disbursement.taxDeductionTotalAmount || 0) > 0 || whtFormType !== 'none' ? 'รันเลขลำดับอัตโนมัติเมื่อบันทึก' : '-'}
                        title="เลขที่หนังสือรับรองหัก ณ ที่จ่าย (50 ทวิ) ออกโดยระบบอัตโนมัติ ห้ามแก้ไขเพื่อป้องกันเลขซ้ำ"
                        className="w-full h-[38px] px-3 bg-slate-100 border border-slate-200 rounded-lg font-mono text-slate-700 cursor-not-allowed select-all focus:outline-none placeholder:font-sans placeholder:text-slate-400"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Zone 5: Compact Sign-off & Audit Verification Strip */}
              <div className="pt-5 border-t border-slate-200">
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                        <Banknote className="w-3.5 h-3.5 text-[#009540]" />
                        <span>เจ้าหน้าที่การเงินผู้สั่งจ่าย</span>
                      </div>
                      <div className="font-bold text-slate-900 truncate">{financeRecordedBy}</div>
                      <div className="text-[11px] text-slate-500">ลงนามยืนยันในขั้นตอนถัดไป · {paymentDate}</div>
                    </div>
                    {payerSignature && (
                      <img
                        src={payerSignature}
                        alt="ลายเซ็นผู้สั่งจ่าย"
                        className="h-11 max-w-[110px] object-contain bg-white rounded border border-slate-200 p-0.5 shrink-0"
                      />
                    )}
                  </div>

                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#005aa9]" />
                        <span>ผู้รับเงิน &amp; รหัสกำกับสิทธิ์</span>
                      </div>
                      <div className="font-bold text-slate-900 truncate">{disbursement.payeeName}</div>
                      <div className="text-[11px] font-mono text-slate-500 truncate" title={certId}>
                        Audit ID: {certId.slice(0, 14)}...
                      </div>
                    </div>
                    {qrCodeUrl && (
                      <img
                        src={qrCodeUrl}
                        alt="Audit QR"
                        className="w-11 h-11 rounded border border-slate-200 bg-white shrink-0"
                      />
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Sticky Bottom Confirmation Bar */}
          <div className="shrink-0 px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between flex-wrap gap-3 text-slate-900">
            <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#009540] shrink-0" />
              <span>บันทึกสถานะ <strong>&quot;จ่ายแล้ว&quot;</strong> และส่งเข้าสมุดบัญชีรอชน Statement</span>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={handleCloseModal}
                className="min-h-[38px] px-4 py-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 font-semibold cursor-pointer transition-colors text-xs whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
              >
                ปิดหน้าต่าง
              </button>
              <button
                type="submit"
                disabled={isUploadingSlip}
                className="min-h-[38px] px-5 py-2 rounded-lg bg-[#009540] hover:bg-[#007e36] disabled:opacity-60 text-white font-semibold text-xs shadow-sm flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009540]"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isUploadingSlip ? 'กำลังอัปโหลดสลิป...' : 'ลงนามและบันทึกจ่ายเงิน'}</span>
              </button>
            </div>
          </div>
        </form>

      </div>

      {/* Slip Lightbox */}
      {previewSlip && paymentSlipUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="record-payment-slip-title"
          className="fixed inset-0 z-60 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewSlip(false)}
        >
          <div
            className="bg-white rounded-2xl p-4 max-w-2xl w-full motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-200 gap-2">
              <span id="record-payment-slip-title" className="font-bold text-xs text-slate-800">พรีวิวหลักฐานการโอนเงิน (Payment Slip)</span>
              <div className="flex items-center gap-2">
                {documentLink && documentLink.startsWith('http') && (
                  <a
                    href={toDriveViewerUrl(documentLink) || documentLink}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 bg-blue-50 text-[#005aa9] rounded-md text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>เปิดใน Drive</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewSlip(false)}
                  aria-label="ปิดตัวอย่างสลิป"
                  className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            {paymentSlipName.toLowerCase().endsWith('.pdf') ? (
              <iframe
                src={toDrivePdfPreviewUrl(paymentSlipUrl)}
                title="Payment Slip PDF"
                className="w-full h-[65vh] rounded-xl border border-slate-200"
              />
            ) : (
              <img
                src={normalizeGoogleDriveImageUrl(paymentSlipUrl, 1200)}
                alt="Payment Slip Full"
                referrerPolicy="no-referrer"
                className="max-h-[75vh] w-auto mx-auto object-contain rounded-xl border border-slate-200 shadow-lg"
              />
            )}
          </div>
        </div>
      )}

      {/* Dedicated Signature Action Modal on Payment Confirm */}
      <SignatureActionModal
        isOpen={showSignModal}
        onClose={() => setShowSignModal(false)}
        onConfirm={handleConfirmSignatureAndPay}
        title="ยืนยันลงนามสั่งจ่ายเงิน (Payment Signature)"
        subtitle="เลือกยืนยันใช้ลายเซ็นประจำตัว หรือเซ็นสดใหม่หลังกดบันทึกจ่ายเงิน"
        signerName={financeRecordedBy}
        signerRole="ฝ่ายการเงิน (Treasury / Finance)"
        docNo={disbursement.dbmNo}
        docTitle={`จ่ายชำระ ${disbursement.payeeName} - โครงการ ${disbursement.project}`}
        amount={parseFloat(transferAmount) || disbursement.totalAmount}
        actionType="pay"
        confirmButtonText="ยืนยันลายเซ็นและบันทึกจ่ายเงิน"
        initialSignature={payerSignature}
      />

    </div>
  );
}
