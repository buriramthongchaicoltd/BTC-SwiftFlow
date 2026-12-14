import { useState, useEffect, useRef, FormEvent } from 'react';
import { Disbursement } from '../types';
import { X, CheckCircle2, Link, Building2, Lock, AlertCircle, ChevronDown, QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import { getActiveUserName, useActiveUser } from '../services/userService';
import {
  findMasterBankAccountByLabel,
  getBankAccountsForCompany,
  resolveBankAccountLabel,
  useMasterData
} from '../services/masterDataService';
import { getCompanyProfile, numberToThaiBaht } from '../utils/thaiBahtText';
import { formatThaiDateDisplay } from '../services/btcFlowWorkspaceService';
import { formatDisbursementItemsSummary } from '../utils/accounting';

interface RecordTransferModalProps {
  isOpen: boolean;
  onClose: () => void;
  disbursement: Disbursement | null;
  onSaveTransfer: (
    id: string,
    transferData: {
      payerAccount: string;
      chequeNo: string;
      paymentDate: string;
      transferAmount: number;
      fee: number;
      documentLink: string;
      financeRecordedBy: string;
      status: 'paid' | 'pending';
    }
  ) => void;
  accountsList: string[];
}

export function RecordTransferModal({
  isOpen,
  onClose,
  disbursement,
  onSaveTransfer,
  accountsList
}: RecordTransferModalProps) {
  const [payerAccount, setPayerAccount] = useState('');
  const [chequeNo, setChequeNo] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [transferAmount, setTransferAmount] = useState<string>('');
  const [fee, setFee] = useState<string>('');
  const [documentLink, setDocumentLink] = useState('');
  const { activeUserName } = useActiveUser();
  const financeRecordedBy = (activeUserName || getActiveUserName()).trim();
  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const formAlertRef = useRef<HTMLDivElement | null>(null);

  const masterData = useMasterData();

  useEffect(() => {
    if (formError) {
      formAlertRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [formError]);

  useEffect(() => {
    if (disbursement && isOpen) {
      setFormError(null);
      const ownAccounts = getBankAccountsForCompany(
        masterData.bankAccounts,
        disbursement.company,
        { excludeFunds: true }
      );
      const matchedExisting = findMasterBankAccountByLabel(ownAccounts, disbursement.payerAccount);
      const existingValid = matchedExisting
        ? (disbursement.payerAccount || resolveBankAccountLabel(matchedExisting))
        : '';

      setPayerAccount(existingValid || '');
      setChequeNo(disbursement.chequeNo || '');
      
      const existingPayDate = formatThaiDateDisplay(disbursement.paymentDate, '');
      if (existingPayDate) {
        setPaymentDate(existingPayDate);
      } else {
        const today = new Date();
        const thaiYear = today.getFullYear() + 543;
        setPaymentDate(`${today.getDate().toString().padStart(2, '0')}/${(today.getMonth() + 1).toString().padStart(2, '0')}/${thaiYear}`);
      }

      setTransferAmount(
        disbursement.transferAmount && disbursement.transferAmount > 0
          ? disbursement.transferAmount.toString()
          : disbursement.totalAmount.toString()
      );
      setFee(disbursement.fee ? disbursement.fee.toString() : '');
      setDocumentLink(disbursement.documentLink || '');
    }
  }, [disbursement, isOpen, accountsList, masterData.bankAccounts]);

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

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !disbursement) return null;

  const companyProfile = getCompanyProfile(disbursement.company);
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

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (ownCompanyAccountLabels.length === 0) {
      setFormError(
        `ยังไม่มีบัญชีธนาคารของบริษัท ${companyProfile.name} ในข้อมูลหลัก กรุณาเพิ่มบัญชีธนาคารของบริษัทนี้ก่อนบันทึกการโอน`
      );
      return;
    }
    if (!hasSelectedOwnBank) {
      setFormError(`กรุณาเลือกบัญชีธนาคารที่สังกัดบริษัท ${companyProfile.name} เท่านั้น`);
      return;
    }

    const finalAmount = parseFloat(transferAmount) || disbursement.totalAmount;
    const finalFee = parseFloat(fee) || 0;

    onSaveTransfer(disbursement.id, {
      payerAccount: payerAccount.trim(),
      chequeNo: chequeNo.trim(),
      paymentDate: paymentDate.trim(),
      transferAmount: finalAmount,
      fee: finalFee,
      documentLink: documentLink.trim(),
      financeRecordedBy: financeRecordedBy.trim(),
      status: 'paid'
    });

    onClose();
  };

  const resolvedAmountNum = parseFloat(transferAmount) || disbursement.totalAmount;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-transfer-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden"
    >
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150">
        {/* Clean Header */}
        <div className="bg-white border-b border-slate-200 px-5 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 text-[#005aa9] flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 id="record-transfer-modal-title" className="text-base font-bold text-slate-900 tracking-tight truncate">
                บันทึกการโอนเงิน (ฝ่ายการเงิน)
              </h3>
              <p className="text-xs text-slate-600 truncate mt-0.5">
                {companyProfile.name} · เลขที่ {disbursement.dbmNo} · บันทึกยอดโอนจริงและบัญชีตัดจ่าย
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
          >
            <X className="w-5 h-5" />
          </button>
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

            {/* Zone 1: Focal Reference Summary Band */}
            <div className="px-5 sm:px-6 py-4 bg-slate-50/70 border-b border-slate-200 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                <div className="sm:col-span-7 space-y-0.5 min-w-0">
                  <div className="text-[11px] font-semibold text-slate-500">ผู้รับเงินและบัญชีปลายทาง</div>
                  <div className="text-sm font-bold text-slate-900 truncate">{disbursement.payeeName}</div>
                  <div className="font-mono text-xs text-slate-600 truncate">
                    {disbursement.payeeBankAccount || 'ไม่ระบุเลขที่บัญชีปลายทาง'}
                  </div>
                </div>
                <div className="sm:col-span-5 sm:text-right">
                  <div className="text-[11px] font-semibold text-slate-500">ยอดขอเบิกตามใบตั้งเบิก</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-[#005aa9]">
                    {disbursement.totalAmount.toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                    <span className="text-xs font-sans font-semibold text-slate-500 ml-1">บาท</span>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-12 gap-2 text-[11px] text-slate-600">
                <div className="sm:col-span-5 truncate" title={disbursement.project}>
                  <span className="text-slate-500">โครงการ: </span>
                  <span className="font-semibold text-slate-800">{disbursement.project}</span>
                </div>
                <div className="sm:col-span-7 sm:text-right truncate" title={formatDisbursementItemsSummary(disbursement, 5)}>
                  <span className="text-slate-500">รายการ: </span>
                  <span className="font-semibold text-slate-800">{formatDisbursementItemsSummary(disbursement, 3)}</span>
                </div>
              </div>
            </div>

            {/* Zone 2 & 3 Container */}
            <div className="p-5 sm:p-6 space-y-5">
              {/* Zone 2: Primary Transfer Amounts, Date & Bank Account */}
              <div className="space-y-3.5">
                <div className="text-xs font-semibold text-slate-600">
                  ข้อมูลการโอนเงินจริงและบัญชีตัดจ่าย
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-start">
                  <div className="sm:col-span-5">
                    <label htmlFor="rt-transfer-amount" className="font-semibold text-slate-700 block mb-1">
                      ยอดเงินโอนจริง (บาท) <span className="text-rose-600">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="rt-transfer-amount"
                        type="number"
                        step="any"
                        required
                        value={transferAmount}
                        onChange={(e) => setTransferAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full h-[42px] pl-3 pr-11 bg-emerald-50/40 border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#009540]/30 focus:border-[#009540] font-mono tabular-nums font-bold text-right text-emerald-800 text-lg"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 pointer-events-none">
                        บาท
                      </span>
                    </div>
                  </div>

                  <div className="sm:col-span-4">
                    <label htmlFor="rt-payment-date" className="font-semibold text-slate-700 block mb-1">
                      วันที่โอนเงินจริง <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="rt-payment-date"
                      type="text"
                      required
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      placeholder="วว/ดด/ปปปป"
                      className="w-full h-[42px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-medium tabular-nums"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label htmlFor="rt-fee" className="font-semibold text-slate-700 block mb-1">
                      ค่าธรรมเนียม (บาท)
                    </label>
                    <input
                      id="rt-fee"
                      type="number"
                      step="any"
                      value={fee}
                      onChange={(e) => setFee(e.target.value)}
                      placeholder="0.00"
                      className="w-full h-[42px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-mono tabular-nums text-right"
                    />
                  </div>
                </div>

                <div className="text-[11px] text-slate-600">
                  <span className="text-slate-500 mr-1">จำนวนเงินตัวอักษร:</span>
                  <span className="font-semibold text-slate-800">({numberToThaiBaht(resolvedAmountNum)})</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-start">
                  <div className="sm:col-span-7">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label htmlFor="rt-payer-account" className="font-semibold text-slate-700">
                        บัญชีธนาคารผู้สั่งจ่าย ({companyProfile.name}) <span className="text-rose-600">*</span>
                      </label>
                      <span className="text-[11px] text-emerald-700 font-medium">
                        เฉพาะบัญชี {companyProfile.name}
                      </span>
                    </div>
                    {ownCompanyAccountLabels.length > 0 ? (
                      <>
                        <div className="relative">
                          <select
                            id="rt-payer-account"
                            required
                            aria-label={`บัญชีธนาคารผู้สั่งจ่าย (${companyProfile.name})`}
                            value={payerAccount}
                            onChange={(e) => {
                              setPayerAccount(e.target.value);
                              setFormError(null);
                            }}
                            className="w-full h-[38px] appearance-none pl-3 pr-8 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-mono text-xs font-semibold text-slate-900 cursor-pointer"
                          >
                            <option value="">-- เลือกบัญชีธนาคารผู้สั่งจ่าย --</option>
                            {ownCompanyAccountLabels.map((acc, i) => (
                              <option key={`own-${i}`} value={acc}>{acc}</option>
                            ))}
                          </select>
                          <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                        </div>
                        {hasFundAccountsOnlyExcluded && (
                          <p className="text-[11px] text-slate-500 mt-1">
                            บัญชีกองทุน (KTSV) ไม่ใช้โอนจ่ายคู่ค้าโดยตรง ต้องไถ่ถอนเข้าบัญชีออมทรัพย์ก่อน
                          </p>
                        )}
                      </>
                    ) : (
                      <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 text-xs font-medium flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-bold">ไม่พบบัญชีธนาคารของบริษัท {companyProfile.name}</div>
                          <div className="text-[11px] text-rose-700 mt-0.5">
                            กรุณาเพิ่มบัญชีในเมนูข้อมูลหลักก่อนบันทึกการโอน
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="sm:col-span-5">
                    <label htmlFor="rt-cheque-no" className="font-semibold text-slate-700 block mb-1">
                      เลขที่เช็ค / เลขสลิป / Ref
                    </label>
                    <input
                      id="rt-cheque-no"
                      type="text"
                      value={chequeNo}
                      onChange={(e) => setChequeNo(e.target.value)}
                      placeholder="ระบุเลขที่เช็ค / เลขสลิป / Ref"
                      className="w-full h-[38px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Zone 3: Evidence Link, QR Preview & Finance Signer */}
              <div className="pt-4 border-t border-slate-200 space-y-3.5">
                <div className="text-xs font-semibold text-slate-600">
                  หลักฐานสลิปโอนและผู้บันทึกรายการ
                </div>

                <div>
                  <label htmlFor="rt-document-link" className="font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                    <Link className="w-3.5 h-3.5 text-[#005aa9]" />
                    <span>ลิงก์เอกสารการโอนเงิน / สลิปโอน (ไม่บังคับ)</span>
                  </label>
                  <input
                    id="rt-document-link"
                    type="url"
                    value={documentLink}
                    onChange={(e) => setDocumentLink(e.target.value)}
                    placeholder="https://..."
                    className="w-full h-[38px] px-3 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] text-xs font-mono"
                  />
                </div>

                {qrCodeUrl && (
                  <div className="flex items-center gap-3.5 p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <img src={qrCodeUrl} alt="QR Code เอกสารสลิปโอนเงิน" className="w-16 h-16 rounded border border-slate-200 p-0.5 bg-white shrink-0" />
                    <div className="text-[11px] text-slate-600 space-y-0.5">
                      <div className="font-semibold text-emerald-700 flex items-center gap-1">
                        <QrCode className="w-3.5 h-3.5" />
                        <span>สร้าง QR Code สำหรับสแกนดูสลิปเรียบร้อย</span>
                      </div>
                      <p>QR Code นี้จะแสดงบนใบสำคัญจ่ายท้ายเอกสารเพื่อให้ผู้ตรวจสอบสแกนดูจากมือถือได้ทันที</p>
                    </div>
                  </div>
                )}

                <div className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600 font-medium">ผู้บันทึกรายการฝ่ายการเงิน</span>
                  <div className="flex items-center gap-2 font-semibold text-slate-900">
                    <span>{financeRecordedBy || '-'}</span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                      <Lock className="w-3 h-3 text-[#005aa9]" />
                      บัญชีปัจจุบัน
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Sticky Bottom Actions */}
          <div className="shrink-0 px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-200/70 font-semibold cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="min-h-[38px] px-5 py-2 rounded-lg bg-[#005aa9] hover:bg-[#004887] text-white font-semibold shadow-sm flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
              title="บันทึกจ่ายเงินและส่งต่อเข้าสมุดรายรับ-รายจ่าย (GL) อัตโนมัติ"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>บันทึกการโอนเงิน & ส่งเข้าสมุดบัญชี</span>
            </button>
          </div>

        </form>
      </div>
    </div>
  );
}
