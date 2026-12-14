import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Clock,
  FileCheck2,
  Pencil,
  Printer,
  RotateCcw,
  Search,
  Truck,
  X,
} from 'lucide-react';
import {
  BillingAuditDoc,
  BillingPaymentMethod,
  ContractorDeductionDoc,
  DeliveryOrder,
  IpcPaymentDoc,
  MaterialIssueRecord,
  PartnerMasterEntry,
  PaymentPartnerSnapshot,
  Project,
  SiteInspectionEntry,
  SubcontractEntry,
} from '../types/procurement';
import {
  formatCurrency,
  formatThaiDate,
  getTodayIso,
  round2,
} from '../utils/formatters';
import {
  createPartnerPaymentSnapshot,
  findPartnerBankCandidates,
  findPartnerByNameOrTaxId,
  getPartnerBranchDisplay,
  getPartnerPndFormLabel,
  getPrimaryBankAccount,
} from '../utils/partnerUtils';
import { CompactDocAttachField, DocRefBadge } from '../contexts/DocAttachmentContext';
import { PrintVoucherModal } from './PrintVoucherModal';
import { PrintIpcModal } from './IpcPaymentModule';

interface PaymentRecordModuleProps {
  project: Project;
  isReadOnly?: boolean;
  billingDocs: BillingAuditDoc[];
  deliveryOrders: DeliveryOrder[];
  ipcDocs?: IpcPaymentDoc[];
  subcontracts?: SubcontractEntry[];
  siteInspections?: SiteInspectionEntry[];
  deductionDocs?: ContractorDeductionDoc[];
  materialIssues?: MaterialIssueRecord[];
  partners?: PartnerMasterEntry[];
  onRecordPayment: (
    billingDocId: string,
    rrNo: string,
    paidDate: string,
    paymentAttachmentDataUrl?: string,
    paymentAttachmentName?: string,
    selectedSnapshot?: PaymentPartnerSnapshot
  ) => void;
  onRecordIpcPayment?: (
    ipcDocId: string,
    paidDate: string,
    paymentMethod: BillingPaymentMethod,
    rrNo?: string,
    paymentAttachmentDataUrl?: string,
    paymentAttachmentName?: string,
    selectedSnapshot?: PaymentPartnerSnapshot
  ) => void;
  externalDocId?: string;
  externalDocSignal?: number;
}

type PaymentStatusFilter = 'READY' | 'PAID';
type PaymentTypeFilter = 'ALL' | 'concrete' | 'general' | 'stone_material' | 'fuel' | 'stone_freight';

function getBillingCategoryMeta(doc: BillingAuditDoc): {
  label: string;
  isFreight: boolean;
  badgeClass: string;
} {
  if (doc.materialTrack === 'stone' && doc.billingLeg === 'freight') {
    return {
      label: 'ใบวางบิลค่าขนส่ง (FRT)',
      isFreight: true,
      badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    };
  }
  if (doc.materialTrack === 'concrete') {
    return {
      label: 'ใบวางบิลคอนกรีต (VR)',
      isFreight: false,
      badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    };
  }
  if (doc.materialTrack === 'general') {
    return {
      label: 'ใบวางบิลวัสดุทั่วไป (VR)',
      isFreight: false,
      badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    };
  }
  if (doc.materialTrack === 'fuel') {
    return {
      label: 'ใบวางบิลค่าน้ำมัน (VR)',
      isFreight: false,
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  return {
    label: 'ใบวางบิลหิน-ทราย (VR)',
    isFreight: false,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  };
}

function resolvePaymentDisplayPartner(
  partner: PartnerMasterEntry | undefined,
  snapshot: PaymentPartnerSnapshot | undefined,
  fallbackTaxId?: string
) {
  const taxId = snapshot?.taxId ?? partner?.taxId ?? fallbackTaxId ?? '';
  const branch = snapshot
    ? getPartnerBranchDisplay({
        taxId: snapshot.taxId,
        branchCode: snapshot.branchCode,
        branchName: snapshot.branchName,
      })
    : getPartnerBranchDisplay(partner);
  const pnd =
    snapshot?.pndForm ||
    getPartnerPndFormLabel(partner || (taxId ? { taxId } : undefined));
  const bank =
    snapshot?.bankName && snapshot?.accountNo
      ? {
          bankName: snapshot.bankName,
          accountType: snapshot.accountType,
          accountNo: snapshot.accountNo,
          accountName: snapshot.accountName || '',
          matchesLegalName: snapshot.matchesLegalName !== false,
          authorizationNote: snapshot.authorizationNote,
        }
      : getPrimaryBankAccount(partner);
  return {
    hasRecord: Boolean(snapshot || partner),
    isSnapshot: Boolean(snapshot),
    vendorCode: snapshot?.vendorCode || partner?.vendorCode,
    taxId,
    branch,
    pnd,
    bank,
  };
}

export const PaymentRecordModule: React.FC<PaymentRecordModuleProps> = ({
  project,
  isReadOnly = false,
  billingDocs,
  deliveryOrders,
  ipcDocs = [],
  subcontracts = [],
  siteInspections = [],
  deductionDocs = [],
  materialIssues = [],
  partners = [],
  onRecordPayment,
  onRecordIpcPayment,
  externalDocId,
  externalDocSignal = 0,
}) => {
  const [queueTab, setQueueTab] = useState<'BILLING' | 'IPC'>('BILLING');
  const [selectedDocId, setSelectedDocId] = useState('');
  const [rrNo, setRrNo] = useState('');
  const [paidDate, setPaidDate] = useState('');
  const [paymentAttachmentDataUrl, setPaymentAttachmentDataUrl] = useState<string | undefined>();
  const [paymentAttachmentName, setPaymentAttachmentName] = useState<string | undefined>();
  const [selectedBankCandidateKey, setSelectedBankCandidateKey] = useState('');
  const [feedback, setFeedback] = useState('');
  const [statusFilter, setStatusFilter] = useState<PaymentStatusFilter>('READY');
  const [typeFilter, setTypeFilter] = useState<PaymentTypeFilter>('ALL');
  const [search, setSearch] = useState('');
  const [printDoc, setPrintDoc] = useState<BillingAuditDoc | null>(null);
  const [printIpcDoc, setPrintIpcDoc] = useState<IpcPaymentDoc | null>(null);
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);

  // IPC payment modal state
  const [selectedIpcId, setSelectedIpcId] = useState('');
  const [ipcPaidDate, setIpcPaidDate] = useState(getTodayIso());
  const [ipcPayMethod, setIpcPayMethod] = useState<BillingPaymentMethod>('TRANSFER');
  const [ipcRrNo, setIpcRrNo] = useState('');
  const [ipcPayAttUrl, setIpcPayAttUrl] = useState<string | undefined>();
  const [ipcPayAttName, setIpcPayAttName] = useState<string | undefined>();
  const [selectedIpcBankCandidateKey, setSelectedIpcBankCandidateKey] = useState('');
  const [isIpcPayModalOpen, setIsIpcPayModalOpen] = useState(false);

  const doById = useMemo(() => {
    const map = new Map<string, DeliveryOrder>();
    deliveryOrders.forEach((d) => map.set(d.id, d));
    return map;
  }, [deliveryOrders]);

  const hasDocRr = (doc: BillingAuditDoc): boolean => Boolean(doc.rrNo && doc.rrNo.trim());

  const allDocsSorted = useMemo(() => {
    const rank = (doc: BillingAuditDoc): number => {
      const hasRr = hasDocRr(doc);
      if (doc.status === 'ตรวจครบแล้ว' && hasRr) return 0;
      if (doc.status === 'รอตรวจ (มี RR)') return 1;
      if (doc.status === 'แจ้งแก้ไข') return 2;
      if (doc.status === 'แบบร่าง' || (doc.status === 'ตรวจครบแล้ว' && !hasRr)) return 3;
      return 4;
    };
    return [...billingDocs].sort((a, b) => {
      const ra = rank(a);
      const rb = rank(b);
      if (ra !== rb) return ra - rb;
      return b.docNo.localeCompare(a.docNo);
    });
  }, [billingDocs]);

  const sortedDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allDocsSorted.filter((doc) => {
      const hasRr = hasDocRr(doc);
      const isStep4Doc = doc.status === 'จ่ายแล้ว' || (doc.status === 'ตรวจครบแล้ว' && hasRr);
      if (!isStep4Doc) return false;
      if (statusFilter === 'READY' && !(doc.status === 'ตรวจครบแล้ว' && hasRr)) return false;
      if (statusFilter === 'PAID' && doc.status !== 'จ่ายแล้ว') return false;
      if (typeFilter === 'concrete' && doc.materialTrack !== 'concrete') return false;
      if (typeFilter === 'general' && doc.materialTrack !== 'general') return false;
      if (typeFilter === 'fuel' && doc.materialTrack !== 'fuel') return false;
      if (
        typeFilter === 'stone_material' &&
        !(doc.materialTrack === 'stone' && doc.billingLeg !== 'freight')
      ) {
        return false;
      }
      if (
        typeFilter === 'stone_freight' &&
        !(doc.materialTrack === 'stone' && doc.billingLeg === 'freight')
      ) {
        return false;
      }
      if (q) {
        const doMatches = doc.deliveryOrderIds.some((id) => {
          const d = doById.get(id);
          return d ? d.receiptNo.toLowerCase().includes(q) : false;
        });
        const hit =
          doc.docNo.toLowerCase().includes(q) ||
          doc.supplier.toLowerCase().includes(q) ||
          (doc.invoiceNo || '').toLowerCase().includes(q) ||
          (doc.billingPeriod || '').toLowerCase().includes(q) ||
          (doc.rrNo || '').toLowerCase().includes(q) ||
          (doc.instrumentNo || '').toLowerCase().includes(q) ||
          doMatches;
        if (!hit) return false;
      }
      return true;
    });
  }, [allDocsSorted, statusFilter, typeFilter, search, doById]);

  const today = getTodayIso();
  const summary = useMemo(() => {
    const ready = billingDocs.filter((b) => b.status === 'ตรวจครบแล้ว' && hasDocRr(b));
    const awaitingAudit = billingDocs.filter((b) => b.status === 'รอตรวจ (มี RR)');
    const revision = billingDocs.filter((b) => b.status === 'แจ้งแก้ไข');
    const draft = billingDocs.filter(
      (b) => b.status === 'แบบร่าง' || (b.status === 'ตรวจครบแล้ว' && !hasDocRr(b))
    );
    const paid = billingDocs.filter((b) => b.status === 'จ่ายแล้ว');
    const overdue = billingDocs.filter((b) => {
      if (b.status === 'จ่ายแล้ว') return false;
      const effDue = b.scheduledPayDate || b.dueDate;
      return Boolean(effDue) && effDue < today;
    });
    const pendingGate = [...draft, ...awaitingAudit, ...revision];
    const readyAmount = round2(
      ready.reduce((s, b) => s + Math.max(0, b.totalNet - b.whtAmount), 0)
    );
    const pendingGateAmount = round2(
      pendingGate.reduce((s, b) => s + Math.max(0, b.totalNet - b.whtAmount), 0)
    );
    const paidAmount = round2(
      paid.reduce((s, b) => s + Math.max(0, b.totalNet - b.whtAmount), 0)
    );
    return {
      totalCount: billingDocs.length,
      readyCount: ready.length,
      readyAmount,
      awaitingAuditCount: awaitingAudit.length,
      revisionCount: revision.length,
      draftCount: draft.length,
      pendingGateAmount,
      paidCount: paid.length,
      paidAmount,
      overdueCount: overdue.length,
    };
  }, [billingDocs, today]);

  const selectedDoc = useMemo(
    () => billingDocs.find((d) => d.id === selectedDocId),
    [billingDocs, selectedDocId]
  );

  React.useEffect(() => {
    if (!selectedDoc) return;
    setPaymentAttachmentDataUrl(selectedDoc.paymentAttachmentDataUrl);
    setPaymentAttachmentName(selectedDoc.paymentAttachmentName);
  }, [
    selectedDoc?.id,
    selectedDoc?.paymentAttachmentDataUrl,
    selectedDoc?.paymentAttachmentName,
  ]);

  const billingBankCandidates = useMemo(
    () => (selectedDoc ? findPartnerBankCandidates(partners, selectedDoc.supplier) : []),
    [partners, selectedDoc]
  );

  const selectedBillingBankCandidate = useMemo(() => {
    if (billingBankCandidates.length === 0) return undefined;
    return (
      billingBankCandidates.find((c) => c.key === selectedBankCandidateKey) ||
      billingBankCandidates[0]
    );
  }, [billingBankCandidates, selectedBankCandidateKey]);

  const resolveInitialCandidateKey = (
    name: string,
    taxId: string | undefined,
    snap: PaymentPartnerSnapshot | undefined
  ): string => {
    const candidates = findPartnerBankCandidates(partners, name, taxId);
    if (candidates.length === 0) return '';
    if (snap) {
      const byExactIds =
        snap.partnerId && snap.bankAccountId
          ? candidates.find(
              (c) => c.partner.id === snap.partnerId && c.bank.id === snap.bankAccountId
            )
          : undefined;
      if (byExactIds) return byExactIds.key;
      if (snap.accountNo) {
        const byAcc = candidates.find(
          (c) =>
            c.bank.accountNo.replace(/\D/g, '') === snap.accountNo!.replace(/\D/g, '') &&
            (!snap.vendorCode || c.partner.vendorCode === snap.vendorCode)
        );
        if (byAcc) return byAcc.key;
      }
    }
    return candidates[0].key;
  };

  const handleSelectDoc = (id: string) => {
    setSelectedDocId(id);
    const doc = billingDocs.find((b) => b.id === id);
    if (doc) {
      setRrNo(doc.rrNo || '');
      setPaidDate(doc.paidDate || '');
      setPaymentAttachmentDataUrl(doc.paymentAttachmentDataUrl);
      setPaymentAttachmentName(doc.paymentAttachmentName);
      setSelectedBankCandidateKey(
        resolveInitialCandidateKey(doc.supplier, undefined, doc.partnerSnapshot)
      );
    } else {
      setRrNo('');
      setPaidDate('');
      setPaymentAttachmentDataUrl(undefined);
      setPaymentAttachmentName(undefined);
      setSelectedBankCandidateKey('');
    }
  };

  const handleOpenPayModal = (docId: string) => {
    setFeedback('');
    handleSelectDoc(docId);
    setIsPayModalOpen(true);
  };

  const handleClosePayModal = () => {
    setIsPayModalOpen(false);
  };

  const rrCollisionDocs = useMemo(() => {
    const normalized = rrNo.trim().toLowerCase();
    if (!normalized || !selectedDoc) return [];
    return billingDocs.filter(
      (b) => b.id !== selectedDoc.id && (b.rrNo || '').trim().toLowerCase() === normalized
    );
  }, [billingDocs, rrNo, selectedDoc]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !selectedDoc || !rrNo.trim() || !paidDate) return;
    if (
      selectedDoc.status !== 'จ่ายแล้ว' &&
      !(selectedDoc.status === 'ตรวจครบแล้ว' && hasDocRr(selectedDoc))
    ) {
      return;
    }
    const chosenSnapshot = selectedBillingBankCandidate
      ? createPartnerPaymentSnapshot(
          selectedBillingBankCandidate.partner,
          { name: selectedDoc.supplier },
          selectedBillingBankCandidate.bank
        )
      : undefined;
    onRecordPayment(
      selectedDoc.id,
      rrNo.trim(),
      paidDate,
      paymentAttachmentDataUrl,
      paymentAttachmentName,
      chosenSnapshot
    );
    const savedDocNo = selectedDoc.docNo;
    const savedRr = rrNo.trim();
    const wasPaid = selectedDoc.status === 'จ่ายแล้ว';
    setIsPayModalOpen(false);
    setFeedback(
      wasPaid
        ? `อัปเดตวันจ่ายเงิน / สลิปสำหรับ RR "${savedRr}" (ชุด ${savedDocNo}) แล้ว`
        : `บันทึกการจ่ายเงินชุดเอกสาร ${savedDocNo} (RR "${savedRr}") และอัปเดตลงตารางรับของแล้ว`
    );
  };

  const ipcQueueStats = useMemo(() => {
    const ready = ipcDocs.filter((d) => d.status === 'APPROVED');
    const paid = ipcDocs.filter((d) => d.status === 'PAID');
    const readyAmount = round2(ready.reduce((s, d) => s + d.netPayable, 0));
    const paidAmount = round2(paid.reduce((s, d) => s + d.netPayable, 0));
    const filtered = ipcDocs
      .filter((d) => {
        if (d.status === 'DRAFT') return false;
        if (statusFilter === 'READY' && d.status !== 'APPROVED') return false;
        if (statusFilter === 'PAID' && d.status !== 'PAID') return false;
        if (search.trim()) {
          const q = search.trim().toLowerCase();
          return (
            d.docNo.toLowerCase().includes(q) ||
            d.contractNo.toLowerCase().includes(q) ||
            d.contractor.toLowerCase().includes(q) ||
            d.payeeName.toLowerCase().includes(q) ||
            (d.rrNo || '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.docNo.localeCompare(a.docNo));
    return { ready, paid, readyAmount, paidAmount, filtered };
  }, [ipcDocs, statusFilter, search]);

  const selectedIpcDoc = useMemo(
    () => ipcDocs.find((d) => d.id === selectedIpcId) || null,
    [ipcDocs, selectedIpcId]
  );

  const ipcBankCandidates = useMemo(
    () =>
      selectedIpcDoc
        ? findPartnerBankCandidates(partners, selectedIpcDoc.payeeName, selectedIpcDoc.payeeTaxId)
        : [],
    [partners, selectedIpcDoc]
  );

  const selectedIpcBankCandidate = useMemo(() => {
    if (ipcBankCandidates.length === 0) return undefined;
    return (
      ipcBankCandidates.find((c) => c.key === selectedIpcBankCandidateKey) ||
      ipcBankCandidates[0]
    );
  }, [ipcBankCandidates, selectedIpcBankCandidateKey]);

  const handleOpenIpcPayModal = (doc: IpcPaymentDoc) => {
    setFeedback('');
    setSelectedIpcId(doc.id);
    setIpcPaidDate(doc.paidDate || getTodayIso());
    setIpcPayMethod(doc.paymentMethod || 'TRANSFER');
    setIpcRrNo(doc.rrNo || '');
    setIpcPayAttUrl(doc.paymentAttachmentDataUrl);
    setIpcPayAttName(doc.paymentAttachmentName);
    setSelectedIpcBankCandidateKey(
      resolveInitialCandidateKey(doc.payeeName, doc.payeeTaxId, doc.partnerSnapshot)
    );
    setIsIpcPayModalOpen(true);
  };

  const handleSubmitIpcPay = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !selectedIpcDoc || !ipcPaidDate || !onRecordIpcPayment) return;
    const chosenSnapshot = selectedIpcBankCandidate
      ? createPartnerPaymentSnapshot(
          selectedIpcBankCandidate.partner,
          {
            name: selectedIpcDoc.payeeName,
            taxId: selectedIpcDoc.payeeTaxId,
            address: selectedIpcDoc.payeeAddress,
          },
          selectedIpcBankCandidate.bank
        )
      : undefined;
    onRecordIpcPayment(
      selectedIpcDoc.id,
      ipcPaidDate,
      ipcPayMethod,
      ipcRrNo.trim() || undefined,
      ipcPayAttUrl,
      ipcPayAttName,
      chosenSnapshot
    );
    setIsIpcPayModalOpen(false);
    setFeedback(
      `บันทึกจ่ายเงินใบเบิกงวดผู้รับเหมา ${selectedIpcDoc.docNo} (${selectedIpcDoc.payeeName}) แล้ว`
    );
  };

  React.useEffect(() => {
    if (!externalDocId || externalDocSignal <= 0) return;
    const billTarget = billingDocs.find((b) => b.id === externalDocId);
    if (billTarget) {
      setQueueTab('BILLING');
      setStatusFilter(billTarget.status === 'จ่ายแล้ว' ? 'PAID' : 'READY');
      setTypeFilter('ALL');
      setSearch(billTarget.docNo);
      if (
        !isReadOnly &&
        billTarget.status === 'ตรวจครบแล้ว' &&
        Boolean((billTarget.rrNo || '').trim())
      ) {
        handleOpenPayModal(billTarget.id);
      }
      return;
    }
    const ipcTarget = ipcDocs.find((i) => i.id === externalDocId);
    if (ipcTarget) {
      setQueueTab('IPC');
      setStatusFilter(ipcTarget.status === 'PAID' ? 'PAID' : 'READY');
      setSearch(ipcTarget.docNo);
      if (!isReadOnly && ipcTarget.status === 'APPROVED') {
        handleOpenIpcPayModal(ipcTarget);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDocId, externalDocSignal]);

  return (
    <div className="space-y-4">
      {/* Queue Switcher: VR/FRT vs Subcontractor IPC */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
          <button
            type="button"
            onClick={() => setQueueTab('BILLING')}
            className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
              queueTab === 'BILLING'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            วางบิลวัสดุ / ค่าบรรทุก (VR / FRT)
            {summary.readyCount > 0 && (
              <span className="ml-1.5 px-1.5 py-0.5 text-[10px] rounded-full bg-blue-100 text-blue-800 font-mono">
                {summary.readyCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setQueueTab('IPC')}
            className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
              queueTab === 'IPC'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ใบเบิกงวดผู้รับเหมาช่วง (IPC)
            {ipcQueueStats.ready.length > 0 && (
              <span className="ml-1.5 px-1.5 py-0.5 text-[10px] rounded-full bg-amber-100 text-amber-800 font-mono">
                {ipcQueueStats.ready.length}
              </span>
            )}
          </button>
        </div>
        <span className="text-[11px] text-slate-500">
          {queueTab === 'BILLING'
            ? 'จ่ายบิลร้านค้าและผู้ขนส่งหลังผ่านผู้ตรวจ + RR'
            : 'จ่ายค่างวดผู้รับเหมาช่วงตามสัญญาหลังอนุมัติ IPC'}
        </span>
      </div>
      {/* Unified Summary Strip (VR / FRT) */}
      {queueTab === 'BILLING' && (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
        <div className="bg-white p-3.5 rounded-lg border border-slate-200">
          <div className="text-slate-500">เอกสารเข้าสู่ขั้นจ่ายเงินแล้ว</div>
          <div className="mt-1 text-lg font-mono font-semibold text-slate-900 tabular-nums">
            {summary.readyCount + summary.paidCount}{' '}
            <span className="text-xs font-sans font-normal text-slate-500">ชุด</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            วางบิล → ลง RR → ผู้ตรวจยืนยัน → จ่ายเงิน
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-lg border border-blue-200">
          <div className="text-blue-800 font-medium">พร้อมจ่าย (ผู้ตรวจยืนยันแล้ว)</div>
          <div className="mt-1 text-lg font-mono font-semibold text-blue-900 tabular-nums">
            {formatCurrency(summary.readyAmount, true)}
          </div>
          <div className="text-[11px] text-blue-700 mt-0.5">
            รอการเงินทำจ่าย {summary.readyCount} ชุด
            {summary.overdueCount > 0 ? ` · เกินกำหนด ${summary.overdueCount} ชุด` : ''}
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-lg border border-indigo-200">
          <div className="text-indigo-800 font-medium">รอ RR / รอผู้ตรวจยืนยัน</div>
          <div className="mt-1 text-lg font-mono font-semibold text-indigo-900 tabular-nums">
            {formatCurrency(summary.pendingGateAmount, true)}
          </div>
          <div className="text-[11px] text-indigo-700 mt-0.5">
            รอผู้ตรวจ {summary.awaitingAuditCount} · รอ RR {summary.draftCount}
            {summary.revisionCount > 0 ? ` · แจ้งแก้ไข ${summary.revisionCount}` : ''}
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-lg border border-emerald-200">
          <div className="text-emerald-800 font-medium">จ่ายเงินแล้ว</div>
          <div className="mt-1 text-lg font-mono font-semibold text-emerald-900 tabular-nums">
            {formatCurrency(summary.paidAmount, true)}
          </div>
          <div className="text-[11px] text-emerald-700 mt-0.5">
            ชำระเรียบร้อยแล้ว {summary.paidCount} ชุด
          </div>
        </div>
      </div>
      )}

      {feedback && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-medium">
          {feedback}
        </div>
      )}

      {queueTab === 'IPC' ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-white p-3.5 rounded-lg border border-blue-200">
              <div className="text-blue-800 font-medium">IPC อนุมัติแล้ว · รอจ่ายเงิน</div>
              <div className="mt-1 text-lg font-mono font-semibold text-blue-900 tabular-nums">
                {formatCurrency(ipcQueueStats.readyAmount, true)}
              </div>
              <div className="text-[11px] text-blue-700 mt-0.5">
                {ipcQueueStats.ready.length} งวด
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-lg border border-emerald-200">
              <div className="text-emerald-800 font-medium">IPC จ่ายเงินแล้ว</div>
              <div className="mt-1 text-lg font-mono font-semibold text-emerald-900 tabular-nums">
                {formatCurrency(ipcQueueStats.paidAmount, true)}
              </div>
              <div className="text-[11px] text-emerald-700 mt-0.5">
                {ipcQueueStats.paid.length} งวด
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-lg border border-slate-200">
              <div className="text-slate-500">แบบร่าง / แก้ไข IPC (ยังไม่เข้าคิว)</div>
              <div className="mt-1 text-lg font-mono font-semibold text-slate-900 tabular-nums">
                {ipcDocs.filter((d) => d.status === 'DRAFT' || d.status === 'REVISION_REQUIRED').length}{' '}
                <span className="text-xs font-sans font-normal text-slate-500">งวด</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                ต้องให้ Admin ยืนยันตรวจสอบ &amp; เข้าคิวจ่ายในหน้า IPC ก่อน
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1 p-0.5 bg-slate-100 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setStatusFilter('READY')}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                    statusFilter === 'READY'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  รอจ่าย ({ipcQueueStats.ready.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('PAID')}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                    statusFilter === 'PAID'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  จ่ายแล้ว ({ipcQueueStats.paid.length})
                </button>
              </div>
              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ค้นหาเลขใบเบิกงวดผู้รับเหมา (IPC), สัญญา หรือผู้รับเงิน..."
                  className="w-full h-8.5 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {ipcQueueStats.filtered.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                ไม่มีรายการใบเบิกงวดผู้รับเหมา (IPC) ตามเงื่อนไขที่เลือก
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-3.5 py-2.5 font-semibold">เลขที่ IPC / งวด</th>
                      <th className="px-3.5 py-2.5 font-semibold">สัญญา / ผู้รับเหมา / ผู้รับเงิน (50 ทวิ)</th>
                      <th className="px-3.5 py-2.5 font-semibold">ครบกำหนดจ่าย</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">ยอดจ่ายสุทธิ</th>
                      <th className="px-3.5 py-2.5 font-semibold">สถานะ &amp; วิธีจ่าย</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {ipcQueueStats.filtered.map((ipc) => {
                      const effDue = ipc.scheduledPayDate || ipc.dueDate;
                      const isOverdue = ipc.status !== 'PAID' && Boolean(effDue) && effDue < today;
                      const payeePartner = findPartnerByNameOrTaxId(
                        partners,
                        ipc.payeeName,
                        ipc.payeeTaxId
                      );
                      const resolvedPayee = resolvePaymentDisplayPartner(
                        payeePartner,
                        ipc.partnerSnapshot,
                        ipc.payeeTaxId
                      );
                      return (
                        <tr key={ipc.id} className="hover:bg-slate-50">
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            <DocRefBadge kind="ipc" docNo={ipc.docNo} docId={ipc.id} />
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {ipc.ipcPeriod} ·{' '}
                              <span
                                className={
                                  ipc.category === 'transport'
                                    ? 'text-amber-700 font-medium'
                                    : 'text-[#2d5a27] font-medium'
                                }
                              >
                                {ipc.category === 'transport' ? 'จ้างขนส่ง' : 'จ้างเหมา'}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              QC {ipc.inspectionIds.length} · DED {ipc.pulledDeductions.length}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium text-slate-900">{ipc.payeeName}</span>
                              {resolvedPayee.pnd && (
                                <span className="px-1.5 py-0.5 text-[9.5px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded">
                                  {resolvedPayee.pnd}
                                </span>
                              )}
                              {resolvedPayee.isSnapshot && (
                                <span className="px-1.5 py-0.5 text-[9px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                                  Snapshot ณ วันจ่าย
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              Tax: {resolvedPayee.taxId || ipc.payeeTaxId} · สัญญา {ipc.contractNo} ({ipc.contractor})
                            </div>
                            {resolvedPayee.bank ? (
                              <div className="mt-0.5 text-[10.5px] text-blue-900 font-mono">
                                โอน: {resolvedPayee.bank.bankName} {resolvedPayee.bank.accountNo} ({resolvedPayee.bank.accountName})
                                {!resolvedPayee.bank.matchesLegalName && (
                                  <span className="ml-1 text-amber-700 font-sans font-semibold">
                                    [⚠ ชื่อบัญชีไม่ตรง]
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div className="mt-0.5 text-[10px] text-amber-700">
                                ⚠ ยังไม่ลงบัญชีรับเงินของ {ipc.payeeName} ในทะเบียนกลาง
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-[11px] whitespace-nowrap">
                            <div className={isOverdue ? 'text-rose-700 font-semibold' : 'text-slate-800'}>
                              {formatThaiDate(effDue)}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-slate-900">
                              {formatCurrency(ipc.netPayable, true)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              WHT {ipc.whtRate}%: -{formatCurrency(ipc.whtAmount)}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            {ipc.status === 'PAID' ? (
                              <div>
                                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                  <CheckCircle2 className="w-3.5 h-3.5" /> จ่ายแล้ว ({formatThaiDate(ipc.paidDate || '')})
                                </span>
                                <div className="text-[10px] text-slate-500 font-mono">
                                  {ipc.paymentMethod || 'TRANSFER'}
                                  {ipc.rrNo ? ` · ${ipc.rrNo}` : ''}
                                </div>
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                                <Clock className="w-3.5 h-3.5" /> อนุมัติพร้อมจ่าย
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPrintIpcDoc(ipc)}
                                title="ดูชุดเอกสารแนบและสั่งพิมพ์ใบเบิกงวดผู้รับเหมา (IPC) ครบชุด"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded"
                              >
                                <Printer className="w-3 h-3" />
                                <span>ชุดเอกสาร / พิมพ์</span>
                              </button>
                              {!isReadOnly && onRecordIpcPayment && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenIpcPayModal(ipc)}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border ${
                                    ipc.status === 'PAID'
                                      ? 'text-slate-700 bg-white hover:bg-slate-100 border-slate-300'
                                      : 'text-white bg-blue-700 hover:bg-blue-800 border-blue-700'
                                  }`}
                                >
                                  <Banknote className="w-3 h-3" />
                                  <span>
                                    {ipc.status === 'PAID' ? 'แก้ไขวันจ่าย / สลิป' : 'บันทึกจ่ายค่างวด'}
                                  </span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        <>
      {/* Full-Width Billing Payment Status Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                สเต็บ 4: บันทึกการจ่ายเงิน —{' '}
                {statusFilter === 'READY' ? 'คิวพร้อมจ่าย (ผู้ตรวจยืนยันแล้ว)' : 'จ่ายเงินแล้ว'}{' '}
                ({sortedDocs.length})
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                แสดงเฉพาะเอกสารที่ลงเลข RR (Express) และผู้ตรวจยืนยันพร้อมจ่ายแล้วเท่านั้น — เอกสารที่ยังไม่ผ่านขั้นก่อนหน้าจะยังไม่แสดงในตารางนี้
              </p>
            </div>

            <div className="relative w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาเลขใบวางบิล, เลขรับเอกสารใน Express (RR), คู่ค้า หรือเอกสารรับ-เบิกวัสดุ (DO)..."
                className="w-full h-8.5 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'READY', label: `คิวขั้นนี้: พร้อมจ่าย (${summary.readyCount})` },
                  { id: 'PAID', label: `จ่ายแล้ว (${summary.paidCount})` },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
                    statusFilter === st.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <select
              aria-label="กรองตามหมวดและประเภทวางบิล"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as PaymentTypeFilter)}
              className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
            >
              <option value="ALL">ทุกหมวด (วัสดุ + น้ำมัน + ค่าบรรทุก)</option>
              <option value="concrete">คอนกรีต (VR)</option>
              <option value="general">วัสดุทั่วไป (VR)</option>
              <option value="stone_material">หิน-ทราย (VR)</option>
              <option value="fuel">ค่าน้ำมัน (VR)</option>
              <option value="stone_freight">ค่าบรรทุกหิน (FRT)</option>
            </select>
          </div>
        </div>

        {sortedDocs.length === 0 ? (
          <div className="p-10 text-center space-y-1.5 text-xs text-slate-500">
            <p className="text-sm font-medium text-slate-700">
              {statusFilter === 'READY' && !search.trim()
                ? 'ยังไม่มีเอกสารที่ผ่านผู้ตรวจและรอจ่ายเงินในขั้นตอนนี้'
                : 'ไม่พบเอกสารวางบิลตามเงื่อนไขที่เลือก'}
            </p>
            {statusFilter === 'READY' && !search.trim() && (
              <p>
                เอกสารที่กำลังรอลง RR หรือรอผู้ตรวจยืนยันจะถูกส่งมาแสดงในหน้านี้โดยอัตโนมัติเมื่อผู้ตรวจกด <strong>ยืนยัน (พร้อมจ่าย)</strong>
              </p>
            )}
          </div>
        ) : (
          <div className="max-h-[calc(100vh-270px)] overflow-auto ledger-scroll">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-20">
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="px-3.5 py-2.5 font-semibold">เลขที่ / หมวด</th>
                  <th className="px-3.5 py-2.5 font-semibold">ผู้ขาย / เลขบิล / ใบส่งของ</th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">รับวางบิล / ครบจ่าย</th>
                  <th className="px-3.5 py-2.5 font-semibold text-right">ยอดจ่ายสุทธิ</th>
                  <th className="px-3.5 py-2.5 font-semibold">เลขที่ RR (Express) &amp; สถานะ</th>
                  <th className="px-3.5 py-2.5 font-semibold text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sortedDocs.map((doc) => {
                  const effectiveDue = doc.scheduledPayDate || doc.dueDate;
                  const isOverdue =
                    doc.status !== 'จ่ายแล้ว' &&
                    Boolean(effectiveDue) &&
                    effectiveDue < today;
                  const meta = getBillingCategoryMeta(doc);
                  const payable = round2(Math.max(0, doc.totalNet - doc.whtAmount));
                  const linkedReceipts = doc.deliveryOrderIds
                    .map((id) => doById.get(id)?.receiptNo)
                    .filter((v): v is string => Boolean(v));
                  const hasRr = hasDocRr(doc);
                  const isPaid = doc.status === 'จ่ายแล้ว';
                  const isReady = doc.status === 'ตรวจครบแล้ว' && hasRr;
                  const isLegacyNoRr = doc.status === 'ตรวจครบแล้ว' && !hasRr;
                  const isAwaitingAudit = doc.status === 'รอตรวจ (มี RR)';
                  const isRevision = doc.status === 'แจ้งแก้ไข';
                  return (
                    <tr
                      key={doc.id}
                      onClick={() => {
                        if (!isReadOnly && (isReady || isPaid)) handleOpenPayModal(doc.id);
                      }}
                      className={`${
                        !isReadOnly && (isReady || isPaid) ? 'cursor-pointer hover:bg-blue-50/40' : 'hover:bg-slate-50'
                      } ${isPayModalOpen && selectedDocId === doc.id ? 'bg-blue-50/70' : ''}`}
                    >
                      <td
                        className="px-3.5 py-2.5 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="font-mono font-semibold text-slate-900">
                          <DocRefBadge kind="billing" docNo={doc.docNo} docId={doc.id} />
                        </div>
                        <span
                          className={`mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium border rounded ${meta.badgeClass}`}
                        >
                          {meta.isFreight ? (
                            <Truck className="w-2.5 h-2.5" />
                          ) : (
                            <FileCheck2 className="w-2.5 h-2.5" />
                          )}
                          <span>{meta.label}</span>
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        {(() => {
                          const vp = findPartnerByNameOrTaxId(partners, doc.supplier);
                          const resolved = resolvePaymentDisplayPartner(vp, doc.partnerSnapshot);
                          return (
                            <>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-medium text-slate-900">{doc.supplier}</span>
                                {resolved.pnd && (
                                  <span className="px-1.5 py-0.5 text-[9.5px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded">
                                    {resolved.pnd}
                                  </span>
                                )}
                                {resolved.isSnapshot && (
                                  <span className="px-1.5 py-0.5 text-[9px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                                    Snapshot ณ วันจ่าย
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                {doc.invoiceNo || doc.billingPeriod || '-'}
                                {doc.invoiceNo && doc.billingPeriod ? ` · ${doc.billingPeriod}` : ''}
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono">
                                {doc.deliveryOrderIds.length} DO
                                {linkedReceipts.length > 0
                                  ? ` (${linkedReceipts.slice(0, 3).join(', ')}${
                                      linkedReceipts.length > 3 ? ` +${linkedReceipts.length - 3}` : ''
                                    })`
                                  : ''}
                              </div>
                              {resolved.bank ? (
                                <div className="mt-0.5 text-[10.5px] text-blue-900 font-mono">
                                  โอน: {resolved.bank.bankName} {resolved.bank.accountNo} ({resolved.bank.accountName})
                                  {!resolved.bank.matchesLegalName && (
                                    <span className="ml-1 text-amber-700 font-sans">
                                      [⚠ ตรวจชื่อบัญชี]
                                    </span>
                                  )}
                                </div>
                              ) : resolved.hasRecord ? (
                                <div className="mt-0.5 text-[10px] text-amber-700">
                                  ⚠ ยังไม่ลงบัญชีรับเงินในทะเบียนคู่ค้า
                                </div>
                              ) : null}
                            </>
                          );
                        })()}
                        {isRevision && doc.revisionNote && (
                          <div className="mt-1 px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-[10px] text-rose-800">
                            ผู้ตรวจแจ้งแก้ไข: {doc.revisionNote}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] whitespace-nowrap">
                        <div className="text-slate-600">
                          รับ {doc.receivedDate ? formatThaiDate(doc.receivedDate) : '-'}
                        </div>
                        <div
                          className={
                            isOverdue ? 'text-rose-700 font-semibold' : 'text-slate-800'
                          }
                        >
                          {doc.scheduledPayDate
                            ? `นัดใหม่ ${formatThaiDate(doc.scheduledPayDate)}`
                            : `ครบ ${doc.dueDate ? formatThaiDate(doc.dueDate) : '-'}`}
                        </div>
                        {doc.scheduledPayDate && doc.dueDate && (
                          <div className="text-[10px] text-amber-700">
                            ดิวเดิม {formatThaiDate(doc.dueDate)}
                          </div>
                        )}
                        {(doc.paymentMethod === 'AVAL' || doc.paymentMethod === 'CHEQUE') && (
                          <div className="mt-0.5 text-[10px] text-indigo-700 font-sans">
                            {doc.paymentMethod === 'AVAL' ? 'ตั๋วอาวัล' : 'เช็ค'}
                            {doc.instrumentNo ? ` ${doc.instrumentNo}` : ''}
                            {doc.instrumentDueDate
                              ? ` (ครบ ${formatThaiDate(doc.instrumentDueDate)})`
                              : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {formatCurrency(payable)}
                        </div>
                        {doc.whtAmount > 0 && (
                          <div className="text-[10px] text-slate-500">
                            เต็ม {formatCurrency(doc.totalNet)} (หัก {formatCurrency(doc.whtAmount)})
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div>
                          {isPaid ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" /> จ่ายแล้ว
                            </span>
                          ) : isReady ? (
                            <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" /> ยืนยันพร้อมจ่าย
                            </span>
                          ) : isLegacyNoRr ? (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                              <Clock className="w-3.5 h-3.5" /> ปิดยอดเดิม (รอลง RR)
                            </span>
                          ) : isAwaitingAudit ? (
                            <span className="inline-flex items-center gap-1 text-indigo-700 font-medium">
                              <Clock className="w-3.5 h-3.5" /> รอตรวจ (มี RR)
                            </span>
                          ) : isRevision ? (
                            <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                              <RotateCcw className="w-3.5 h-3.5" /> แจ้งแก้ไข
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                              <Clock className="w-3.5 h-3.5" /> แบบร่าง (รอ RR)
                            </span>
                          )}
                        </div>
                        {doc.rrNo ? (
                          <div
                            className="mt-0.5 flex flex-wrap items-center gap-1 font-mono text-[11px] text-slate-700"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <DocRefBadge kind="payment" docNo={doc.rrNo} docId={doc.id} />
                            {doc.paidDate ? (
                              <span className="text-emerald-700">
                                (จ่าย {formatThaiDate(doc.paidDate)})
                              </span>
                            ) : doc.rrDate ? (
                              <span className="text-slate-500">
                                (RR {formatThaiDate(doc.rrDate)})
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <div className="mt-0.5 text-[11px] text-slate-400">ยังไม่มีเลข RR</div>
                        )}
                      </td>
                      <td
                        className="px-3.5 py-2.5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {!isReadOnly && (isReady || isPaid) ? (
                            <button
                              type="button"
                              onClick={() => handleOpenPayModal(doc.id)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border ${
                                isPaid
                                  ? 'text-slate-700 bg-white hover:bg-slate-100 border-slate-300'
                                  : 'text-white bg-blue-700 hover:bg-blue-800 border-blue-700'
                              }`}
                            >
                              {isPaid ? (
                                <>
                                  <Pencil className="w-3 h-3" />
                                  <span>แก้ไขวันจ่าย / สลิป</span>
                                </>
                              ) : (
                                <>
                                  <Banknote className="w-3 h-3" />
                                  <span>บันทึกการจ่ายเงิน</span>
                                </>
                              )}
                            </button>
                          ) : !isReadOnly ? (
                            <span
                              className={`px-2 py-1 text-[10px] font-medium rounded border ${
                                isRevision
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : isAwaitingAudit
                                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {isRevision
                                ? 'ติดแจ้งแก้ไข'
                                : isAwaitingAudit
                                ? 'รอผู้ตรวจยืนยัน'
                                : 'รอลง RR (Express)'}
                            </span>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setPrintDoc(doc)}
                            title="พิมพ์ใบรับวางบิล (A4)"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 rounded border border-slate-300"
                          >
                            <Printer className="w-3 h-3" />
                            <span>พิมพ์</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
        </>
      )}

      {/* IPC Payment Modal */}
      {isIpcPayModalOpen && selectedIpcDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg overflow-hidden text-xs"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  บันทึกการจ่ายเงินค่างวดผู้รับเหมา ({selectedIpcDoc.docNo})
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {selectedIpcDoc.payeeName} · Tax ID {selectedIpcDoc.payeeTaxId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsIpcPayModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitIpcPay} className="p-5 space-y-3.5">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-slate-900">{selectedIpcDoc.ipcPeriod}</div>
                    <div className="text-[11px] text-slate-500">
                      สัญญา {selectedIpcDoc.contractNo} · WHT ({selectedIpcDoc.whtRate}%):{' '}
                      {formatCurrency(selectedIpcDoc.whtAmount)}
                    </div>
                  </div>
                  <div className="text-right font-mono font-bold text-sm text-blue-900">
                    {formatCurrency(selectedIpcDoc.netPayable, true)}
                  </div>
                </div>
                {(() => {
                  const pInfo =
                    selectedIpcBankCandidate?.partner ||
                    findPartnerByNameOrTaxId(
                      partners,
                      selectedIpcDoc.payeeName,
                      selectedIpcDoc.payeeTaxId
                    );
                  const livePreviewSnap = selectedIpcBankCandidate
                    ? createPartnerPaymentSnapshot(
                        selectedIpcBankCandidate.partner,
                        {
                          name: selectedIpcDoc.payeeName,
                          taxId: selectedIpcDoc.payeeTaxId,
                          address: selectedIpcDoc.payeeAddress,
                        },
                        selectedIpcBankCandidate.bank
                      )
                    : selectedIpcDoc.partnerSnapshot;
                  const resolved = resolvePaymentDisplayPartner(
                    pInfo,
                    livePreviewSnap,
                    selectedIpcDoc.payeeTaxId
                  );
                  return (
                    <div className="pt-1.5 border-t border-slate-200 text-[11px] space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-slate-500">ออก 50 ทวิ:</span>
                        <strong>{selectedIpcDoc.payeeName}</strong>
                        {resolved.vendorCode && (
                          <span className="font-mono text-[10px] px-1 py-0.2 rounded bg-blue-50 text-blue-800 border border-blue-200">
                            {resolved.vendorCode}
                          </span>
                        )}
                        · Tax ID <span className="font-mono">{resolved.taxId || selectedIpcDoc.payeeTaxId}</span>
                        {resolved.branch ? ` · ${resolved.branch}` : ''}
                        {resolved.pnd ? ` (${resolved.pnd})` : ''}
                        {selectedIpcDoc.partnerSnapshot && !selectedIpcBankCandidate && (
                          <span className="px-1.5 py-0.5 text-[9.5px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                            Snapshot ณ วันจ่าย
                          </span>
                        )}
                      </div>

                      {ipcBankCandidates.length > 1 && (
                        <div>
                          <label className="block text-[10.5px] font-medium text-blue-900 mb-0.5">
                            เลือกบัญชีรับเงินโอน / รหัส Express ที่จ่ายจริง ({ipcBankCandidates.length} ตัวเลือก)
                          </label>
                          <select
                            value={selectedIpcBankCandidate?.key || ''}
                            onChange={(e) => setSelectedIpcBankCandidateKey(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-[11px] bg-white border border-blue-300 rounded-md"
                          >
                            {ipcBankCandidates.map((c) => (
                              <option key={c.key} value={c.key}>
                                {[
                                  c.partner.vendorCode ? `[${c.partner.vendorCode}]` : '',
                                  c.bank.bankName,
                                  c.bank.accountNo,
                                  c.bank.accountType ? `(${c.bank.accountType})` : '',
                                  `· ${c.bank.accountName}`,
                                  c.bank.isPrimary ? '(หลัก)' : '',
                                ]
                                  .filter(Boolean)
                                  .join(' ')}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {resolved.bank ? (
                        <div className="text-blue-900 font-mono">
                          บัญชีรับโอน: <strong>{resolved.bank.bankName}</strong> · {resolved.bank.accountNo}
                          {resolved.bank.accountType ? ` [${resolved.bank.accountType}]` : ''} (
                          {resolved.bank.accountName})
                          {!resolved.bank.matchesLegalName && (
                            <span className="ml-1 text-amber-700 font-sans font-semibold">
                              [⚠ {resolved.bank.authorizationNote || 'ชื่อบัญชีไม่ตรงคู่ค้า'}]
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="text-amber-700">
                          ⚠ ยังไม่มีข้อมูลบัญชีธนาคารของ {selectedIpcDoc.payeeName} ในทะเบียนกลาง
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    วันที่จ่ายเงินจริง <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={ipcPaidDate}
                    onChange={(e) => setIpcPaidDate(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">วิธีชำระ</label>
                  <select
                    value={ipcPayMethod}
                    onChange={(e) => setIpcPayMethod(e.target.value as BillingPaymentMethod)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="TRANSFER">โอนเงิน</option>
                    <option value="CHEQUE">เช็ค</option>
                    <option value="AVAL">ตั๋วอาวัล</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    เลขที่ใบสำคัญจ่าย / RR
                  </label>
                  <input
                    type="text"
                    value={ipcRrNo}
                    onChange={(e) => setIpcRrNo(e.target.value)}
                    placeholder="เลขใบสำคัญจ่าย (PV) เช่น PV-6911-01"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <CompactDocAttachField
                label="แนบสลิปโอนเงิน / หลักฐานการจ่าย + 50 ทวิ"
                dataUrl={ipcPayAttUrl}
                fileName={ipcPayAttName}
                disabled={isReadOnly}
                onChange={(url, name) => {
                  setIpcPayAttUrl(url);
                  setIpcPayAttName(name);
                }}
              />

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsIpcPayModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isReadOnly || !ipcPaidDate}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  <Banknote className="w-4 h-4" />
                  <span>ยืนยันบันทึกการจ่ายงวด IPC</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record / Edit Payment Popup Modal */}
      {isPayModalOpen && selectedDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rr-payment-modal-title"
            className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg overflow-hidden text-xs"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
              <div>
                <h3 id="rr-payment-modal-title" className="text-sm font-semibold text-slate-900">
                  {selectedDoc.status === 'จ่ายแล้ว'
                    ? 'แก้ไขวันที่จ่ายเงิน / แนบสลิปโอนเงิน'
                    : 'บันทึกการจ่ายเงิน'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  บันทึกวันที่จ่ายจริงและแนบสลิปโอนเงิน (อ้างอิงเลข RR จาก Express ที่ผ่านการตรวจแล้ว)
                </p>
              </div>
              <button
                type="button"
                onClick={handleClosePayModal}
                aria-label="ปิดหน้าต่างบันทึกการจ่ายเงิน"
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-3.5 max-h-[82vh] overflow-y-auto">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono font-semibold text-slate-900">
                      {selectedDoc.docNo}{' '}
                      <span className="font-sans font-medium text-slate-700">
                        · {selectedDoc.supplier}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      {selectedDoc.invoiceNo ? (
                        <>
                          บิลคู่ค้า: <span className="font-mono">{selectedDoc.invoiceNo}</span> ·{' '}
                        </>
                      ) : null}
                      {selectedDoc.billingPeriod ? `งวด ${selectedDoc.billingPeriod} · ` : ''}
                      จำนวน {selectedDoc.deliveryOrderIds.length} DO
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-sm font-bold text-blue-800">
                      {formatCurrency(Math.max(0, selectedDoc.totalNet - selectedDoc.whtAmount), true)}
                    </div>
                    {selectedDoc.whtAmount > 0 && (
                      <div className="text-[10px] text-slate-500">
                        ยอดเต็ม {formatCurrency(selectedDoc.totalNet)} · WHT{' '}
                        {formatCurrency(selectedDoc.whtAmount)}
                      </div>
                    )}
                  </div>
                </div>

                {selectedDoc.deliveryOrderIds.length > 0 && (
                  <div className="text-[11px] text-slate-600 font-mono">
                    ใบส่งของ:{' '}
                    {selectedDoc.deliveryOrderIds
                      .map((id) => doById.get(id)?.receiptNo || id)
                      .join(', ')}
                  </div>
                )}

                <div className="text-[11px] text-slate-600">
                  เอกสารคู่ค้า {formatThaiDate(selectedDoc.billDate)} · รับวางบิล{' '}
                  {selectedDoc.receivedDate ? formatThaiDate(selectedDoc.receivedDate) : '-'} ·
                  ครบจ่าย {formatThaiDate(selectedDoc.scheduledPayDate || selectedDoc.dueDate)}
                </div>

                {(selectedDoc.paymentMethod === 'AVAL' ||
                  selectedDoc.paymentMethod === 'CHEQUE') && (
                  <div className="text-[11px] text-indigo-800 font-medium">
                    วิธีชำระ: {selectedDoc.paymentMethod === 'AVAL' ? 'ตั๋วอาวัล (Aval)' : 'เช็ค'}
                    {selectedDoc.instrumentNo ? ` · เลขที่ ${selectedDoc.instrumentNo}` : ''}
                    {selectedDoc.instrumentDueDate
                      ? ` · ครบกำหนด ${formatThaiDate(selectedDoc.instrumentDueDate)}`
                      : ''}
                  </div>
                )}

                {selectedDoc.poAuditOverrideNote && (
                  <div className="text-[11px] text-amber-800">
                    หมายเหตุยืนยันเทียบ PO: {selectedDoc.poAuditOverrideNote}
                  </div>
                )}

                {(() => {
                  const vp =
                    selectedBillingBankCandidate?.partner ||
                    findPartnerByNameOrTaxId(partners, selectedDoc.supplier);
                  const livePreviewSnap = selectedBillingBankCandidate
                    ? createPartnerPaymentSnapshot(
                        selectedBillingBankCandidate.partner,
                        { name: selectedDoc.supplier },
                        selectedBillingBankCandidate.bank
                      )
                    : selectedDoc.partnerSnapshot;
                  const resolved = resolvePaymentDisplayPartner(vp, livePreviewSnap);
                  if (!resolved.hasRecord && billingBankCandidates.length === 0) return null;
                  return (
                    <div className="pt-1.5 border-t border-slate-200 text-[11px] space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-slate-700">
                        {resolved.vendorCode && (
                          <span className="font-mono text-[10px] px-1 py-0.2 rounded bg-blue-50 text-blue-800 border border-blue-200">
                            {resolved.vendorCode}
                          </span>
                        )}
                        <span>
                          Tax ID: <span className="font-mono font-semibold">{resolved.taxId || '-'}</span>
                          {resolved.branch ? ` · ${resolved.branch}` : ''}
                          {resolved.pnd ? ` · ${resolved.pnd}` : ''}
                        </span>
                        {selectedDoc.partnerSnapshot && !selectedBillingBankCandidate && (
                          <span className="px-1.5 py-0.5 text-[9.5px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                            Snapshot ณ วันจ่าย
                          </span>
                        )}
                      </div>

                      {billingBankCandidates.length > 1 && (
                        <div>
                          <label className="block text-[10.5px] font-medium text-blue-900 mb-0.5">
                            เลือกบัญชีรับเงินโอน / รหัส Express ที่จ่ายจริง ({billingBankCandidates.length} ตัวเลือก)
                          </label>
                          <select
                            value={selectedBillingBankCandidate?.key || ''}
                            onChange={(e) => setSelectedBankCandidateKey(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-[11px] bg-white border border-blue-300 rounded-md"
                          >
                            {billingBankCandidates.map((c) => (
                              <option key={c.key} value={c.key}>
                                {[
                                  c.partner.vendorCode ? `[${c.partner.vendorCode}]` : '',
                                  c.bank.bankName,
                                  c.bank.accountNo,
                                  c.bank.accountType ? `(${c.bank.accountType})` : '',
                                  `· ${c.bank.accountName}`,
                                  c.bank.isPrimary ? '(หลัก)' : '',
                                ]
                                  .filter(Boolean)
                                  .join(' ')}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {resolved.bank ? (
                        <div className="text-blue-900 font-mono">
                          บัญชีรับโอน: <strong>{resolved.bank.bankName}</strong> · {resolved.bank.accountNo}
                          {resolved.bank.accountType ? ` [${resolved.bank.accountType}]` : ''} (
                          {resolved.bank.accountName})
                          {!resolved.bank.matchesLegalName && (
                            <span className="ml-1 text-amber-700 font-sans font-semibold">
                              [⚠ {resolved.bank.authorizationNote || 'ชื่อบัญชีต่างจากคู่ค้า'}]
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="text-amber-700">
                          ⚠ ยังไม่มีบัญชีรับเงินของคู่ค้ารายนี้ในทะเบียนกลาง
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    เลขที่เอกสาร RR (Express) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={rrNo}
                    onChange={(e) => setRrNo(e.target.value)}
                    readOnly={Boolean(selectedDoc.rrNo)}
                    placeholder="เช่น เลขรับเอกสารใน Express RR-6911-055"
                    className={`w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-semibold ${
                      selectedDoc.rrNo ? 'bg-slate-100 text-slate-800' : 'bg-white'
                    }`}
                  />
                  {selectedDoc.rrNo && selectedDoc.rrDate && (
                    <div className="mt-1 text-[10px] text-slate-500 font-mono">
                      วันที่ RR (Express): {formatThaiDate(selectedDoc.rrDate)}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    วันที่จ่ายเงินจริง <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={paidDate}
                    onChange={(e) => setPaidDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {rrCollisionDocs.length > 0 && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    หมายเหตุ: เลขที่ RR นี้มีใช้งานแล้วในชุด{' '}
                    <strong className="font-mono">
                      {rrCollisionDocs.map((d) => d.docNo).join(', ')}
                    </strong>{' '}
                    (หากเป็นการจ่ายรวมใบสำคัญจ่ายเดียวกัน สามารถบันทึกต่อได้)
                  </span>
                </div>
              )}

              <CompactDocAttachField
                label="แนบสลิปโอนเงิน / หลักฐานการจ่าย"
                dataUrl={paymentAttachmentDataUrl}
                fileName={paymentAttachmentName}
                disabled={isReadOnly || !selectedDoc}
                onChange={(url, name) => {
                  setPaymentAttachmentDataUrl(url);
                  setPaymentAttachmentName(name);
                }}
              />

              <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleClosePayModal}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isReadOnly || !selectedDoc || !rrNo.trim() || !paidDate}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-40"
                >
                  <Banknote className="w-4 h-4" />
                  <span>
                    {selectedDoc.status === 'จ่ายแล้ว'
                      ? 'บันทึกการแก้ไขวันจ่าย / สลิป'
                      : 'ยืนยันบันทึกการจ่ายเงิน'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {printDoc && (
        <PrintVoucherModal
          mode="billing"
          project={project}
          billingDoc={printDoc}
          linkedDos={deliveryOrders.filter((d) => printDoc.deliveryOrderIds.includes(d.id))}
          partners={partners}
          onClose={() => setPrintDoc(null)}
        />
      )}

      {printIpcDoc && (
        <PrintIpcModal
          project={project}
          doc={printIpcDoc}
          subcontract={subcontracts.find((s) => s.id === printIpcDoc.subcontractId)}
          siteInspections={siteInspections}
          deductionDocs={deductionDocs}
          deliveryOrders={deliveryOrders}
          materialIssues={materialIssues}
          partners={partners}
          onClose={() => setPrintIpcDoc(null)}
        />
      )}
    </div>
  );
};
