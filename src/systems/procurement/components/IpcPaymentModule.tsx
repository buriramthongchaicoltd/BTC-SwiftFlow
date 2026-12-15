import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileImage,
  Landmark,
  Lock,
  MessageSquareWarning,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  ReceiptText,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  X,
  XCircle,
} from 'lucide-react';
import {
  ContractorDeductionDoc,
  DeliveryOrder,
  IpcContractDeductionItem,
  IpcDeductPullItem,
  IpcPaymentDoc,
  IpcPaymentStatus,
  IpcRetentionClaimItem,
  IpcWorkLine,
  MaterialIssueRecord,
  PartnerMasterEntry,
  Project,
  RetentionLedgerEntry,
  SiteInspectionEntry,
  SubcontractAuthorizedPayee,
  SubcontractCategory,
  SubcontractDeductionCategory,
  SubcontractEntry,
  UserRole,
} from '../types/procurement';
import { ResolvedAttachmentImage } from '../hooks/useResolvedMediaUrl';
import {
  addDaysIso,
  formatCurrency,
  formatNumber,
  formatThaiDate,
  generateNextDocNo,
  getDoDeductTotal,
  getDoTotalQty,
  getTodayIso,
  round2,
  thaiBahtText,
} from '../utils/formatters';
import {
  calculateIpcFinancials,
  computeSubcontractIpcUsage,
  doesDedMatchPayee,
  generateNextIpcPeriod,
  getRetentionRemaining,
  isSameTaxPayee,
  isValidThaiTaxId,
  normalizeTaxIdDigits,
  resolveSubcontractAuthorizedPayees,
  validateIpcPrePrintAudit,
} from '../utils/ipcCalculations';
import {
  THAI_BANKS,
  doesBankNameMatchPartner,
  findPartnerByName,
  findPartnerByNameOrTaxId,
  getPartnerBranchDisplay,
  getPartnerPndFormLabel,
  getPrimaryBankAccount,
  isValidThaiTaxChecksum,
  normalizePartnerKey,
} from '../utils/partnerUtils';
import {
  CompactDocAttachField,
  DocRefBadge,
  useDocAttachment,
} from '../contexts/DocAttachmentContext';
import { useCompanyMaster } from '../contexts/CompanyMasterContext';
import { CompanyLetterhead, PrintCompanyOverrideSelect } from './CompanyLetterhead';
import { SubcontractorBillingTemplate } from '../../finance/components/documents/SubcontractTemplates';
import { toDocumentCompanyInfo } from '../../finance/components/documents/types';
import { ImagePreviewPane } from './ImagePreviewPane';
import { PrintVoucherModal } from './PrintVoucherModal';
import { QuickDeductStudioModal } from './QuickDeductStudioModal';
import {
  enrichIpcPulledDeductions,
  getDedDocStatusMeta,
  getPendingDeductSources,
  isDedDocVerified,
} from '../utils/deductUtils';
import {
  formatCrossLinkBadgeLabel,
  useCrossSystemLinks,
} from '../../../integrations/crossSystemWorkflow';

interface IpcPaymentModuleProps {
  project: Project;
  role: UserRole;
  isReadOnly?: boolean;
  subcontracts: SubcontractEntry[];
  siteInspections: SiteInspectionEntry[];
  deductionDocs: ContractorDeductionDoc[];
  deliveryOrders?: DeliveryOrder[];
  materialIssues?: MaterialIssueRecord[];
  partners: PartnerMasterEntry[];
  ipcDocs: IpcPaymentDoc[];
  retentionEntries: RetentionLedgerEntry[];
  onSaveIpcDoc: (
    payload: Omit<IpcPaymentDoc, 'id' | 'createdAt' | 'version'>
  ) => IpcPaymentDoc | undefined;
  onUpdateIpcDoc: (
    id: string,
    payload: Omit<IpcPaymentDoc, 'id' | 'createdAt' | 'version'>
  ) => void;
  onApproveIpcDoc: (id: string) => void;
  onRequestIpcRevision?: (ipcId: string, reason: string) => void;
  onDeleteIpcDoc: (id: string) => void;
  onSaveDeductDoc?: (
    doc: Omit<ContractorDeductionDoc, 'id' | 'createdAt' | 'version'> & { id?: string }
  ) => ContractorDeductionDoc | undefined;
  onAddContractAuthorizedPayee?: (
    subcontractId: string,
    payload: Omit<SubcontractAuthorizedPayee, 'id'> & {
      taxDocAttachmentDataUrl?: string;
      taxDocAttachmentName?: string;
      bankAccount?: {
        bankName: string;
        bankBranch?: string;
        accountNo: string;
        accountName: string;
        authorizationNote?: string;
      };
      bankBookAttachmentDataUrl?: string;
      bankBookAttachmentName?: string;
    }
  ) => SubcontractAuthorizedPayee | undefined;
  onGoToFinance?: (target?: { handoffId?: string; dbmId?: string }) => void;
  prefillInspectionId?: string;
  prefillExistingIpcId?: string;
  prefillSignal?: number;
  onConsumePrefill?: () => void;
}

type IpcModuleTab = 'DOCUMENTS' | 'RETENTION';

const IPC_STATUS_BADGE: Record<IpcPaymentStatus, { label: string; cls: string }> = {
  DRAFT: {
    label: 'แบบร่าง (รอตรวจสอบ)',
    cls: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  REVISION_REQUIRED: {
    label: 'แจ้งแก้ไข',
    cls: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  APPROVED: {
    label: 'อนุมัติแล้ว (เข้าคิวรอจ่าย)',
    cls: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  PAID: {
    label: 'จ่ายเงินแล้ว',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
};

const IPC_CATEGORY_THEME: Record<
  SubcontractCategory,
  {
    label: string;
    shortLabel: string;
    ruleHint: string;
    dotCls: string;
    rowAccentBorder: string;
    badgeCls: string;
    headerBarCls: string;
    cardBorderCls: string;
    summaryHeaderCls: string;
    totalHighlightCls: string;
    printHeaderBg: string;
    printSubHeaderBg: string;
    printBorder: string;
    printTotalBg: string;
  }
> = {
  construction: {
    label: 'งานจ้างเหมา',
    shortLabel: 'จ้างเหมา · WHT 3%',
    ruleHint: 'หัก ณ ที่จ่าย 3% · หักประกันผลงาน',
    dotCls: 'bg-[#2d5a27]',
    rowAccentBorder: 'border-l-4 border-l-[#2d5a27]',
    badgeCls: 'bg-[#eef5ea] text-[#1f4419] border-[#7aa866]',
    headerBarCls: 'bg-[#eef5ea] border-b border-[#9ec18c] text-[#1f4419]',
    cardBorderCls: 'border-[#7aa866]',
    summaryHeaderCls: 'bg-[#2d5a27] text-white',
    totalHighlightCls: 'text-[#1f4419]',
    printHeaderBg: 'bg-[#3b6629] text-white',
    printSubHeaderBg: 'bg-[#e8f0dc] text-[#1f3b14]',
    printBorder: 'border-[#3b6629]',
    printTotalBg: 'bg-[#e8f0dc] text-[#1a3310]',
  },
  transport: {
    label: 'งานจ้างขนส่ง',
    shortLabel: 'จ้างขนส่ง · WHT 1%',
    ruleHint: 'หัก ณ ที่จ่าย 1% · ไม่หักประกันผลงาน',
    dotCls: 'bg-amber-600',
    rowAccentBorder: 'border-l-4 border-l-amber-600',
    badgeCls: 'bg-amber-50 text-amber-900 border-amber-400',
    headerBarCls: 'bg-amber-50 border-b border-amber-300 text-amber-950',
    cardBorderCls: 'border-amber-400',
    summaryHeaderCls: 'bg-amber-700 text-white',
    totalHighlightCls: 'text-amber-900',
    printHeaderBg: 'bg-[#b45309] text-white',
    printSubHeaderBg: 'bg-[#fef3c7] text-[#78350f]',
    printBorder: 'border-[#b45309]',
    printTotalBg: 'bg-[#fef3c7] text-[#78350f]',
  },
};

export interface PrintIpcModalProps {
  project: Project;
  doc: IpcPaymentDoc;
  subcontract?: SubcontractEntry;
  siteInspections?: SiteInspectionEntry[];
  deductionDocs?: ContractorDeductionDoc[];
  deliveryOrders?: DeliveryOrder[];
  materialIssues?: MaterialIssueRecord[];
  partners?: PartnerMasterEntry[];
  onClose: () => void;
}

interface PacketScanItem {
  key: string;
  tag: string;
  title: string;
  subtitle: string;
  dataUrl: string;
}

export const PrintIpcModal: React.FC<PrintIpcModalProps> = ({
  project,
  doc,
  subcontract,
  siteInspections = [],
  deductionDocs = [],
  deliveryOrders = [],
  materialIssues = [],
  partners = [],
  onClose,
}) => {
  useEffect(() => {
    document.body.classList.add('printing-voucher');
    return () => {
      document.body.classList.remove('printing-voucher');
    };
  }, []);

  const [includeQc, setIncludeQc] = useState(true);
  const [includeDed, setIncludeDed] = useState(true);
  const [includeScans, setIncludeScans] = useState(true);
  const [includeContractScan, setIncludeContractScan] = useState(false);
  const [overrideCompanyId, setOverrideCompanyId] = useState('');

  const { companies, resolveCompany } = useCompanyMaster();
  const projectCompany = resolveCompany(project);
  const activeCompany = resolveCompany(project, overrideCompanyId || undefined);

  const theme = IPC_CATEGORY_THEME[doc.category] || IPC_CATEGORY_THEME.construction;
  const payeeSnap = doc.partnerSnapshot;
  const resolvedPayeePartner = findPartnerByNameOrTaxId(
    partners,
    doc.payeeName,
    doc.payeeTaxId
  );
  const resolvedPayeeTaxId = payeeSnap?.taxId || doc.payeeTaxId;
  const resolvedPayeeAddress = payeeSnap?.address || doc.payeeAddress;
  const resolvedPayeeBank =
    payeeSnap?.bankName && payeeSnap?.accountNo
      ? {
          bankName: payeeSnap.bankName,
          bankBranch: payeeSnap.bankBranch,
          accountType: payeeSnap.accountType,
          accountNo: payeeSnap.accountNo,
          accountName: payeeSnap.accountName || '',
          matchesLegalName: payeeSnap.matchesLegalName !== false,
          authorizationNote: payeeSnap.authorizationNote,
        }
      : getPrimaryBankAccount(resolvedPayeePartner);
  const resolvedPayeePnd =
    payeeSnap?.pndForm ||
    getPartnerPndFormLabel(resolvedPayeePartner || { taxId: resolvedPayeeTaxId });
  const resolvedPayeeBranch = payeeSnap
    ? getPartnerBranchDisplay({
        taxId: payeeSnap.taxId,
        branchCode: payeeSnap.branchCode,
        branchName: payeeSnap.branchName,
      })
    : getPartnerBranchDisplay(resolvedPayeePartner);

  const dedById = useMemo(() => {
    const map = new Map<string, ContractorDeductionDoc>();
    deductionDocs.forEach((d) => map.set(d.id, d));
    return map;
  }, [deductionDocs]);

  const linkedInspections = useMemo(() => {
    const byId = new Map(siteInspections.map((i) => [i.id, i]));
    return doc.inspectionIds
      .map((id) => byId.get(id))
      .filter((i): i is SiteInspectionEntry => Boolean(i));
  }, [doc.inspectionIds, siteInspections]);

  const doById = useMemo(
    () => new Map(deliveryOrders.map((d) => [d.id, d])),
    [deliveryOrders]
  );

  const linkedDedDetails = useMemo(() => {
    const issueById = new Map(materialIssues.map((m) => [m.id, m]));
    return doc.pulledDeductions.map((item) => {
      const fullDed = dedById.get(item.deductDocId) || null;
      const linkedDos = fullDed
        ? fullDed.deliveryOrderIds
            .map((id) => doById.get(id))
            .filter((d): d is DeliveryOrder => Boolean(d))
        : [];
      const linkedIssues = fullDed
        ? (fullDed.materialIssueIds || [])
            .map((id) => issueById.get(id))
            .filter((m): m is MaterialIssueRecord => Boolean(m))
        : [];
      return { item, fullDed, linkedDos, linkedIssues };
    });
  }, [doc.pulledDeductions, dedById, doById, materialIssues]);

  const operationalScans = useMemo<PacketScanItem[]>(() => {
    const scans: PacketScanItem[] = [];
    const seenDoIds = new Set<string>();

    if (doc.paymentAttachmentDataUrl) {
      scans.push({
        key: `ipc-pay-${doc.id}`,
        tag: 'หลักฐานจ่ายเงิน IPC',
        title: `${doc.docNo} · สลิป/หลักฐานการโอนจ่าย`,
        subtitle: [
          doc.rrNo ? `RR: ${doc.rrNo}` : '',
          doc.paidDate ? `จ่ายเมื่อ ${formatThaiDate(doc.paidDate)}` : '',
          doc.paymentAttachmentName || '',
        ]
          .filter(Boolean)
          .join(' · '),
        dataUrl: doc.paymentAttachmentDataUrl,
      });
    }

    linkedDedDetails.forEach(({ item, fullDed, linkedDos, linkedIssues }) => {
      if (fullDed?.attachmentDataUrl) {
        scans.push({
          key: `ded-scan-${fullDed.id}`,
          tag: 'ใบหักผู้รับเหมา (DED)',
          title: `${fullDed.docNo} · ${fullDed.deductPeriod}`,
          subtitle: `ตัดหัก ${formatThaiDate(fullDed.deductDate)} · ยอด -${formatCurrency(
            fullDed.agreedTotal,
            true
          )}`,
          dataUrl: fullDed.attachmentDataUrl,
        });
      }
      linkedDos.forEach((doDoc) => {
        if (!doDoc.attachmentDataUrl || seenDoIds.has(doDoc.id)) return;
        seenDoIds.add(doDoc.id);
        scans.push({
          key: `do-scan-${doDoc.id}`,
          tag: 'บิลส่งของ / ตั๋ว (DO)',
          title: `${doDoc.receiptNo} (อ้างอิงใน ${item.docNo})`,
          subtitle: `วันที่ ${formatThaiDate(doDoc.deliveryDate)} · ร้านค้า: ${
            doDoc.supplier
          } · หัก -${formatCurrency(getDoDeductTotal(doDoc), true)}`,
          dataUrl: doDoc.attachmentDataUrl,
        });
      });
      linkedIssues.forEach((iss) => {
        const sourceDo = doById.get(iss.deliveryOrderId);
        if (!sourceDo?.attachmentDataUrl || seenDoIds.has(sourceDo.id)) return;
        seenDoIds.add(sourceDo.id);
        scans.push({
          key: `do-scan-${sourceDo.id}`,
          tag: 'บิลส่งของต้นทาง (DO · เบิกคลัง)',
          title: `${sourceDo.receiptNo}${sourceDo.orderNo ? ` / PO ${sourceDo.orderNo}` : ''} (อ้างอิงใน ${item.docNo})`,
          subtitle: `วันที่รับ ${formatThaiDate(sourceDo.deliveryDate)} · ร้านค้า: ${sourceDo.supplier}`,
          dataUrl: sourceDo.attachmentDataUrl,
        });
      });
    });

    return scans;
  }, [doc, linkedDedDetails, doById]);

  const scanPages = useMemo<PacketScanItem[][]>(() => {
    const chunks: PacketScanItem[][] = [];
    for (let i = 0; i < operationalScans.length; i += 2) {
      chunks.push(operationalScans.slice(i, i + 2));
    }
    return chunks;
  }, [operationalScans]);

  const hasContractScan = Boolean(subcontract?.attachmentDataUrl);
  const qcCount = includeQc ? linkedInspections.length : 0;
  const dedCount = includeDed ? linkedDedDetails.length : 0;
  const scanPageCount = includeScans ? scanPages.length : 0;
  const contractScanPageCount = includeContractScan && hasContractScan ? 1 : 0;
  const hasAttachments =
    qcCount > 0 || dedCount > 0 || scanPageCount > 0 || contractScanPageCount > 0;

  const isDraftPrint = doc.status === 'DRAFT' || doc.status === 'REVISION_REQUIRED';

  return createPortal(
    <div
      className="print-voucher-modal fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-xl w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden border border-slate-200 shadow-xl">
        <div className="print-voucher-toolbar px-5 py-3 border-b border-slate-200 bg-slate-50 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex items-center gap-2.5">
              <span
                className={`px-2.5 py-0.5 rounded border text-[11px] font-semibold shrink-0 ${theme.badgeCls}`}
              >
                {theme.shortLabel}
              </span>
              {isDraftPrint && (
                <span className="px-2 py-0.5 rounded border border-amber-300 bg-amber-50 text-amber-900 text-[11px] font-semibold shrink-0">
                  ฉบับร่าง / เพื่อตรวจสอบ
                </span>
              )}
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 truncate">
                  {isDraftPrint ? '[ฉบับร่าง] ' : ''}ชุดเอกสารเบิกจ่ายค่างวดผู้รับเหมาช่วง ({doc.docNo} · {doc.ipcPeriod})
                </h2>
                <p className="text-xs text-slate-500">
                  {isDraftPrint
                    ? 'พิมพ์ฉบับร่างเพื่อตรวจสอบก่อนยืนยันเข้าคิวจ่าย — '
                    : hasAttachments
                      ? 'พิมพ์ IPC พร้อมเอกสารแนบ — '
                      : 'พิมพ์ IPC โดยไม่มีเอกสารแนบ — '}
                  {theme.label}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <PrintCompanyOverrideSelect
                companies={companies}
                projectCompany={projectCompany}
                overrideCompanyId={overrideCompanyId}
                onChange={setOverrideCompanyId}
              />
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>ปิด</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white rounded-lg whitespace-nowrap ${
                  doc.category === 'transport'
                    ? 'bg-amber-700 hover:bg-amber-800'
                    : 'bg-[#2d5a27] hover:bg-[#23471e]'
                }`}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>
                  {isDraftPrint
                    ? 'พิมพ์ฉบับร่าง / PDF'
                    : 'พิมพ์ทั้งชุด / PDF'}
                </span>
              </button>
            </div>
          </div>

          {/* Packet Attachment Toggles */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 border-t border-slate-200 text-[11px] text-slate-700">
            <span className="font-semibold text-slate-600">ชุดเอกสารแนบต่อท้ายใบปะหน้า:</span>
            <label
              className={`inline-flex items-center gap-1.5 ${
                linkedInspections.length === 0 ? 'opacity-50' : 'cursor-pointer'
              }`}
            >
              <input
                type="checkbox"
                disabled={linkedInspections.length === 0}
                checked={includeQc && linkedInspections.length > 0}
                onChange={(e) => setIncludeQc(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>ใบตรวจรับผลงาน QC ({linkedInspections.length})</span>
            </label>

            <label
              className={`inline-flex items-center gap-1.5 ${
                linkedDedDetails.length === 0 ? 'opacity-50' : 'cursor-pointer'
              }`}
            >
              <input
                type="checkbox"
                disabled={linkedDedDetails.length === 0}
                checked={includeDed && linkedDedDetails.length > 0}
                onChange={(e) => setIncludeDed(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>ใบสำคัญหักวัสดุ DED ({linkedDedDetails.length})</span>
            </label>

            <label
              className={`inline-flex items-center gap-1.5 ${
                operationalScans.length === 0 ? 'opacity-50' : 'cursor-pointer'
              }`}
            >
              <input
                type="checkbox"
                disabled={operationalScans.length === 0}
                checked={includeScans && operationalScans.length > 0}
                onChange={(e) => setIncludeScans(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>
                ภาพสแกน DED / DO / สลิป ({operationalScans.length} รูป · {scanPages.length} หน้า)
              </span>
            </label>

            {hasContractScan && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeContractScan}
                  onChange={(e) => setIncludeContractScan(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>ภาพสแกนสัญญา ({subcontract?.contractNo})</span>
              </label>
            )}
          </div>
        </div>

        <div className="print-voucher-scroll doc-print-sheet flex-1 overflow-y-auto p-6 bg-slate-200 space-y-6">
          {/* ==================== PAGE 1: IPC COVER SHEET (SHARED TEMPLATE) ==================== */}
          <div className="print-a4-page mx-auto w-[210mm] bg-white shadow-md">
            <SubcontractorBillingTemplate
              company={toDocumentCompanyInfo(activeCompany)}
              ipcNo={doc.docNo}
              category={doc.category}
              statusText={IPC_STATUS_BADGE[doc.status].label}
              isDraft={isDraftPrint}
              isFinalPeriod={doc.isFinalPeriod}
              docDate={doc.ipcDate}
              payDate={doc.scheduledPayDate || doc.dueDate}
              paidDate={doc.paidDate}
              rrNo={doc.rrNo}
              paymentMethod={doc.paymentMethod}
              projectCode={project.code}
              projectName={project.name}
              projectKmRange={
                project.startKm && project.endKm
                  ? `${project.startKm} – ${project.endKm}`
                  : ''
              }
              contractorName={doc.contractor}
              payeeName={doc.payeeName}
              payeeTaxId={resolvedPayeeTaxId}
              payeeBranch={resolvedPayeeBranch}
              payeePnd={resolvedPayeePnd}
              payeeAddress={resolvedPayeeAddress}
              payeeBankSummary={
                resolvedPayeeBank
                  ? `${resolvedPayeeBank.bankName} ${resolvedPayeeBank.accountNo} (${resolvedPayeeBank.accountName})${
                      !resolvedPayeeBank.matchesLegalName
                        ? ` [⚠ ${resolvedPayeeBank.authorizationNote || 'ตรวจชื่อบัญชี'}]`
                        : ''
                    }`
                  : '— ยังไม่ได้ผูกบัญชีธนาคารในทะเบียนคู่ค้ากลาง (ตรวจสอบวิธีจ่ายก่อนโอน) —'
              }
              payeeBankName={resolvedPayeeBank?.bankName}
              payeeBankBranch={resolvedPayeeBank?.bankBranch}
              payeeBankAccountType={resolvedPayeeBank?.accountType}
              payeeBankAccountNo={resolvedPayeeBank?.accountNo}
              payeeBankAccountName={resolvedPayeeBank?.accountName}
              payeeBankMatchesLegalName={resolvedPayeeBank?.matchesLegalName}
              payeeBankAuthNote={resolvedPayeeBank?.authorizationNote}
              hasPayeeSnapshot={Boolean(payeeSnap)}
              contractRef={doc.contractNo}
              contractTitle={subcontract?.title}
              contractKmRange={subcontract?.kmRange}
              advancePct={subcontract?.advancePct}
              vatMode={doc.vatMode}
              installmentDesc={doc.ipcPeriod}
              claimAmount={doc.workTotal}
              workExclVat={doc.workExclVat}
              workVat={doc.workVat}
              retentionClaimAmount={doc.retentionClaimAmount}
              retentionPercent={doc.retentionRatePct}
              retentionWithheld={doc.retentionWithheld}
              contractDeductionItems={doc.contractDeductionItems}
              whtPercent={doc.whtRate}
              whtAmount={doc.whtAmount}
              deductContractReserve={doc.deductContractReserve}
              deductAdvance={doc.deductAdvance}
              deductOther={doc.deductOther}
              deductMaterialTotal={doc.deductMaterialTotal}
              netPayable={doc.netPayable}
              notes={doc.notes}
              verifiedPrintAt={doc.verifiedPrintAt}
              verifiedPrintBy={doc.verifiedPrintBy}
              workLines={doc.workLines}
              retentionClaims={doc.retentionClaims}
              pulledDeductions={enrichIpcPulledDeductions(
                doc.pulledDeductions,
                deductionDocs,
                deliveryOrders,
                materialIssues
              )}
              packetSummary={{
                qcLabel:
                  qcCount > 0
                    ? linkedInspections.map((i) => i.inspectionNo).join(', ')
                    : '- ไม่มีใบตรวจรับ QC แนบ -',
                dedLabel:
                  dedCount > 0
                    ? linkedDedDetails.map((d) => d.item.docNo).join(', ')
                    : '- ไม่มีใบหัก DED แนบ -',
                scanLabel:
                  scanPageCount > 0 || contractScanPageCount > 0
                    ? `${operationalScans.length} รูป${
                        contractScanPageCount > 0 ? ' + สแกนสัญญา' : ''
                      }`
                    : '- ไม่มีภาพสแกนแนบท้าย -',
              }}
            />
          </div>

          {/* ==================== PACKET GROUP 1: LINKED SITE INSPECTIONS (QC) ==================== */}
          {includeQc &&
            linkedInspections.map((insp) => {
              const inspTotal = round2(
                insp.lines.reduce((s, il) => {
                  const cl = subcontract?.lines.find((x) => x.id === il.subcontractLineId);
                  return s + il.acceptedQty * (cl?.unitPrice || 0);
                }, 0)
              );
              return (
                <div
                  key={insp.id}
                  className="print-a4-page bg-white mx-auto w-[210mm] min-h-[297mm] p-[11mm] shadow-md border border-slate-200 text-slate-900 text-[10px] leading-snug flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className={`px-2.5 py-1 rounded-sm text-[9.5px] font-bold flex items-center justify-between ${theme.printHeaderBg}`}>
                      <span>
                        เอกสารแนบชุดที่ 1: ใบตรวจรับผลงานหน้างาน (QC) · อ้างอิงใบเบิกงวด {doc.docNo} ({doc.ipcPeriod})
                      </span>
                    </div>

                    <CompanyLetterhead
                      company={activeCompany}
                      project={project}
                      documentTitle="ใบตรวจรับงานผู้รับเหมา"
                      rightContent={
                        <div>
                          <div className="font-mono font-bold text-xs text-slate-900">
                            เลขที่: {insp.inspectionNo}
                          </div>
                          <div className="text-[9.5px] text-slate-600 mt-0.5">
                            วันที่ตรวจรับ: <span className="font-mono">{formatThaiDate(insp.inspectionDate)}</span>
                          </div>
                          <div className="text-[9.5px] text-slate-700 mt-0.5 font-semibold">
                            สถานะ: {insp.status === 'CLAIMED_IPC' ? `เบิกงวดแล้ว (${insp.claimedIpcNo || doc.docNo})` : 'อนุมัติพร้อมเบิกงวด'}
                          </div>
                        </div>
                      }
                    />

                    <div className={`grid grid-cols-2 gap-x-4 gap-y-1 border ${theme.printBorder} p-2.5 text-[9.5px]`}>
                      <div>
                        <span className="text-slate-600">สัญญาเลขที่: </span>
                        <span className="font-mono font-semibold">{insp.contractNo}</span>
                      </div>
                      <div>
                        <span className="text-slate-600">ผู้รับเหมาช่วง: </span>
                        <span className="font-semibold">{insp.contractor}</span>
                      </div>
                      <div>
                        <span className="text-slate-600">ช่วง กม. / พื้นที่ตรวจรับ: </span>
                        <span className="font-medium">{insp.kmRange || '-'}</span>
                      </div>
                      <div>
                        <span className="text-slate-600">วิศวกรผู้ตรวจหน้างาน: </span>
                        <span className="font-semibold">{insp.inspectorName || '-'}</span>
                      </div>
                      {insp.approvedBy && (
                        <div>
                          <span className="text-slate-600">ผู้อนุมัติตรวจรับ: </span>
                          <span className="font-semibold">{insp.approvedBy}</span>
                          {insp.approvedAt ? ` (${formatThaiDate(insp.approvedAt.slice(0, 10))})` : ''}
                        </div>
                      )}
                    </div>

                    {/* QC Checklist */}
                    <div>
                      <div className="font-bold text-[10px] text-slate-900 mb-1">
                        ผลการตรวจสอบคุณภาพหน้างาน (QC Checklist)
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[9.5px]">
                        {insp.checklist.map((chk) => (
                          <div
                            key={chk.id}
                            className={`border ${theme.printBorder} px-2.5 py-1.5 rounded-sm flex items-center justify-between gap-2`}
                          >
                            <span>{chk.label}</span>
                            <span className="font-mono font-bold shrink-0">
                              {chk.passed ? '[✓] ผ่าน' : '[ ] ไม่ผ่าน'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Accepted Lines */}
                    <div>
                      <div className="font-bold text-[10px] text-slate-900 mb-1">
                        ปริมาณผลงานที่ตรวจรับผ่านเกณฑ์คุณภาพ
                      </div>
                      <table className={`w-full border-collapse border ${theme.printBorder} text-[9.5px]`}>
                        <thead>
                          <tr className={theme.printHeaderBg}>
                            <th className={`border ${theme.printBorder} px-2 py-1 text-center w-10`}>ลำดับ</th>
                            <th className={`border ${theme.printBorder} px-2 py-1 text-left w-24`}>รหัสงาน</th>
                            <th className={`border ${theme.printBorder} px-2 py-1 text-left`}>รายการงานก่อสร้าง / ขนส่ง</th>
                            <th className={`border ${theme.printBorder} px-2 py-1 text-right w-20`}>ปริมาณผ่าน QC</th>
                            <th className={`border ${theme.printBorder} px-2 py-1 text-center w-14`}>หน่วย</th>
                            <th className={`border ${theme.printBorder} px-2 py-1 text-right w-20`}>ราคา/หน่วย</th>
                            <th className={`border ${theme.printBorder} px-2 py-1 text-right w-24`}>มูลค่างาน (บาท)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {insp.lines.map((il, lineIdx) => {
                            const cl = subcontract?.lines.find((x) => x.id === il.subcontractLineId);
                            const unitPrice = cl?.unitPrice || 0;
                            const lineVal = round2(il.acceptedQty * unitPrice);
                            return (
                              <tr key={il.id}>
                                <td className={`border ${theme.printBorder} px-2 py-1 text-center font-mono`}>
                                  {lineIdx + 1}
                                </td>
                                <td className={`border ${theme.printBorder} px-2 py-1 font-mono`}>
                                  {il.itemCode || '-'}
                                </td>
                                <td className={`border ${theme.printBorder} px-2 py-1`}>
                                  {il.description}
                                </td>
                                <td className={`border ${theme.printBorder} px-2 py-1 text-right font-mono tabular-nums font-semibold`}>
                                  {formatNumber(il.acceptedQty)}
                                </td>
                                <td className={`border ${theme.printBorder} px-2 py-1 text-center`}>
                                  {il.unit}
                                </td>
                                <td className={`border ${theme.printBorder} px-2 py-1 text-right font-mono tabular-nums`}>
                                  {formatCurrency(unitPrice)}
                                </td>
                                <td className={`border ${theme.printBorder} px-2 py-1 text-right font-mono tabular-nums font-semibold`}>
                                  {formatCurrency(lineVal)}
                                </td>
                              </tr>
                            );
                          })}
                          <tr className={`${theme.printTotalBg} font-bold`}>
                            <td colSpan={6} className={`border ${theme.printBorder} px-2 py-1 text-right`}>
                              รวมมูลค่าผลงานที่ตรวจรับในใบ {insp.inspectionNo}
                            </td>
                            <td className={`border ${theme.printBorder} px-2 py-1 text-right font-mono tabular-nums`}>
                              {formatCurrency(inspTotal)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {insp.notes && (
                      <div className="text-[9.5px] text-slate-700 border border-slate-300 p-2 rounded-sm">
                        <strong>หมายเหตุการตรวจรับ:</strong> {insp.notes}
                      </div>
                    )}
                  </div>

                  <div className="pt-4 mt-4">
                    <div className="grid grid-cols-3 gap-4 text-center text-[9.5px]">
                      {[
                        { title: 'วิศวกรสนาม / ผู้ตรวจรับหน้างาน', name: insp.inspectorName || '-' },
                        { title: 'ตัวแทนผู้รับเหมาช่วง / ผู้ส่งงาน', name: insp.contractor },
                        { title: 'ผู้อนุมัติใบตรวจรับ (PM / Office)', name: insp.approvedBy || 'รออนุมัติ' },
                      ].map((sig) => (
                        <div key={sig.title} className={`border ${theme.printBorder} p-2.5 rounded-sm`}>
                          <div className="font-bold text-slate-900">{sig.title}</div>
                          <div className="h-10 border-b border-dotted border-slate-400 my-2" />
                          <div className="text-slate-700 truncate">{sig.name}</div>
                          <div className="text-[8.5px] text-slate-500 mt-1">วันที่ ____/____/______</div>
                        </div>
                      ))}
                    </div>
                    <div className="text-right font-mono text-[8.5px] text-slate-500 mt-2">
                      ชุดเอกสาร {doc.docNo} · เอกสารแนบ QC: {insp.inspectionNo}
                    </div>
                  </div>
                </div>
              );
            })}

          {/* ==================== PACKET GROUP 2: LINKED DED VOUCHERS ==================== */}
          {includeDed &&
            linkedDedDetails.map(({ item, fullDed, linkedDos, linkedIssues }) => {
              const periodDisplay = fullDed?.deductPeriod || item.deductPeriod;
              const dateDisplay = fullDed?.deductDate || item.deductDate;
              const agreedAmt = fullDed?.agreedTotal ?? item.amountInclVat;
              const calcAmt = fullDed?.calculatedTotal ?? agreedAmt;
              const diffAmt = fullDed?.diffAmount ?? 0;
              const dedExtraItems = fullDed?.deductionItems || [];
              const dedExtraTotal = round2(
                dedExtraItems.reduce((sum, x) => sum + Number(x.amount || 0), 0)
              );
              const grandDedTotal = round2(agreedAmt + dedExtraTotal);

              return (
                <div
                  key={item.deductDocId}
                  className="print-a4-page bg-white mx-auto w-[210mm] min-h-[297mm] p-[11mm] shadow-md border border-slate-200 text-slate-900 text-[10px] leading-snug flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className={`px-2.5 py-1 rounded-sm text-[9.5px] font-bold flex items-center justify-between ${theme.printHeaderBg}`}>
                      <span>
                        เอกสารแนบชุดที่ 2: ใบแจ้งหักเงิน (DED) · อ้างอิง {doc.docNo} ({doc.ipcPeriod})
                      </span>
                    </div>

                    <CompanyLetterhead
                      company={activeCompany}
                      project={project}
                      documentTitle="ใบแจ้งหักเงิน"
                      rightContent={
                        <div>
                          <div className="font-mono font-bold text-xs text-slate-900">
                            เลขที่: {item.docNo}
                          </div>
                          <div className="text-[9.5px] text-slate-600 mt-0.5">
                            งวดที่ตัดหัก: <strong>{periodDisplay}</strong>
                          </div>
                        </div>
                      }
                    />

                    <div className={`grid grid-cols-2 gap-x-6 gap-y-1 border ${theme.printBorder} p-2.5 text-[9.5px]`}>
                      <div>
                        <span className="text-slate-600">ผู้รับเหมา / ช่างผู้เบิก: </span>
                        <span className="font-semibold">{fullDed?.contractor || doc.contractor}</span>
                      </div>
                      <div>
                        <span className="text-slate-600">งวดงานที่ตัดหัก: </span>
                        <span className="font-semibold">{periodDisplay}</span>
                      </div>
                      <div>
                        <span className="text-slate-600">วันที่ตัดหักค่างวด: </span>
                        <span className="font-mono">{formatThaiDate(dateDisplay)}</span>
                      </div>
                      <div>
                        <span className="text-slate-600">รายการประกอบ: </span>
                        <span className="font-mono">
                          {linkedDos.length} DO
                          {linkedIssues.length > 0 ? ` + ${linkedIssues.length} ใบเบิกคลัง` : ''}
                          {dedExtraItems.length > 0 ? ` + ${dedExtraItems.length} รายการ 2.1` : ''}
                        </span>
                      </div>
                    </div>

                    <table className={`w-full border-collapse border ${theme.printBorder} text-[9.5px]`}>
                      <thead>
                        <tr className={theme.printHeaderBg}>
                          <th className={`border ${theme.printBorder} px-1.5 py-1 text-center w-9`}>ลำดับ</th>
                          <th className={`border ${theme.printBorder} px-1.5 py-1 text-center w-24`}>เลขที่ DO</th>
                          <th className={`border ${theme.printBorder} px-1.5 py-1 text-center w-24`}>เลขที่ PO</th>
                          <th className={`border ${theme.printBorder} px-1.5 py-1 text-center w-20`}>วันที่รับ</th>
                          <th className={`border ${theme.printBorder} px-1.5 py-1 text-left`}>รายการ / สเปค / งาน</th>
                          <th className={`border ${theme.printBorder} px-1.5 py-1 text-right w-20`}>จำนวน</th>
                          <th className={`border ${theme.printBorder} px-1.5 py-1 text-right w-24`}>มูลค่า (บาท)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {linkedDos.length === 0 && linkedIssues.length === 0 && dedExtraItems.length === 0 ? (
                          <tr>
                            <td colSpan={7} className={`border ${theme.printBorder} px-2 py-3 text-center text-slate-500`}>
                              รายการหักตามใบ {item.docNo} (ยอดสุทธิ {formatCurrency(grandDedTotal, true)})
                            </td>
                          </tr>
                        ) : (
                          <>
                            {linkedDos.map((d, idx) => {
                              const trackLabel =
                                d.materialTrack === 'concrete'
                                  ? 'คอนกรีต'
                                  : d.materialTrack === 'general'
                                  ? 'วัสดุทั่วไป'
                                  : 'หิน-ทราย';
                              const specSummary =
                                d.materialTrack === 'stone' && d.stoneInfo
                                  ? d.stoneInfo.stoneType
                                  : d.lines.map((l) => l.description).join(', ');
                              const unit =
                                d.materialTrack === 'stone' && d.stoneInfo
                                  ? d.stoneInfo.unit || 'ตัน'
                                  : d.lines[0]?.unit || '';
                              return (
                                <tr key={d.id}>
                                  <td className={`border ${theme.printBorder} px-1.5 py-1 text-center font-mono`}>
                                    {idx + 1}
                                  </td>
                                  <td className={`border ${theme.printBorder} px-1.5 py-1 text-center font-mono`}>
                                    {d.receiptNo}
                                  </td>
                                  <td className={`border ${theme.printBorder} px-1.5 py-1 text-center font-mono`}>
                                    {d.orderNo || '-'}
                                  </td>
                                  <td className={`border ${theme.printBorder} px-1.5 py-1 text-center font-mono`}>
                                    {formatThaiDate(d.deliveryDate)}
                                  </td>
                                  <td className={`border ${theme.printBorder} px-1.5 py-1`}>
                                    <span className="font-semibold text-slate-700">[{trackLabel}] </span>
                                    {specSummary}
                                    {d.job ? ` (${d.job})` : ''}
                                  </td>
                                  <td className={`border ${theme.printBorder} px-1.5 py-1 text-right font-mono tabular-nums`}>
                                    {formatNumber(getDoTotalQty(d))} {unit}
                                  </td>
                                  <td className={`border ${theme.printBorder} px-1.5 py-1 text-right font-mono tabular-nums`}>
                                    {formatCurrency(getDoDeductTotal(d))}
                                  </td>
                                </tr>
                              );
                            })}
                            {linkedIssues.map((iss, idx) => {
                              const sourceDo = doById.get(iss.deliveryOrderId);
                              return (
                                <tr key={iss.id}>
                                  <td className={`border ${theme.printBorder} px-1.5 py-1 text-center font-mono`}>
                                    {linkedDos.length + idx + 1}
                                  </td>
                                  <td className={`border ${theme.printBorder} px-1.5 py-1 text-center font-mono`}>
                                    <div>{sourceDo?.receiptNo || '-'}</div>
                                    <div className="text-[8.5px] text-slate-500">(เบิกคลัง)</div>
                                  </td>
                                  <td className={`border ${theme.printBorder} px-1.5 py-1 text-center font-mono`}>
                                    {sourceDo?.orderNo || '-'}
                                  </td>
                                  <td className={`border ${theme.printBorder} px-1.5 py-1 text-center font-mono`}>
                                    {formatThaiDate(iss.issueDate)}
                                  </td>
                                  <td className={`border ${theme.printBorder} px-1.5 py-1`}>
                                    {iss.itemDescription} ({iss.job || iss.kmRange || 'แบ่งจ่าย'})
                                  </td>
                                  <td className={`border ${theme.printBorder} px-1.5 py-1 text-right font-mono tabular-nums`}>
                                    {formatNumber(iss.issuedQty)} {iss.unit}
                                  </td>
                                  <td className={`border ${theme.printBorder} px-1.5 py-1 text-right font-mono tabular-nums`}>
                                    {formatCurrency(iss.deductAmountInclVat)}
                                  </td>
                                </tr>
                              );
                            })}
                            {dedExtraItems.map((extra, idx) => (
                              <tr key={extra.id}>
                                <td className={`border ${theme.printBorder} px-1.5 py-1 text-center font-mono`}>
                                  {linkedDos.length + linkedIssues.length + idx + 1}
                                </td>
                                <td className={`border ${theme.printBorder} px-1.5 py-1 text-center font-mono`}>
                                  หัก 2.1
                                </td>
                                <td className={`border ${theme.printBorder} px-1.5 py-1 text-center font-mono`}>
                                  {extra.contractClause || '-'}
                                </td>
                                <td className={`border ${theme.printBorder} px-1.5 py-1 text-center font-mono`}>
                                  {formatThaiDate(dateDisplay)}
                                </td>
                                <td className={`border ${theme.printBorder} px-1.5 py-1`}>
                                  <span className="font-semibold text-slate-700">[ตามสัญญา/ข้อตกลง] </span>
                                  {extra.description}
                                </td>
                                <td className={`border ${theme.printBorder} px-1.5 py-1 text-right font-mono tabular-nums`}>
                                  1 รายการ
                                </td>
                                <td className={`border ${theme.printBorder} px-1.5 py-1 text-right font-mono tabular-nums`}>
                                  {formatCurrency(extra.amount)}
                                </td>
                              </tr>
                            ))}
                          </>
                        )}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={4} rowSpan={dedExtraTotal > 0 ? 4 : 3} className={`border ${theme.printBorder} p-2 align-top`}>
                            <strong>หมายเหตุการหักเงิน:</strong> {fullDed?.notes || '-'}
                          </td>
                          <td colSpan={2} className={`border ${theme.printBorder} px-2 py-1 text-right font-medium`}>
                            ยอดรวมค่าวัสดุคำนวณ (รวม VAT)
                          </td>
                          <td className={`border ${theme.printBorder} px-2 py-1 text-right font-mono tabular-nums font-medium`}>
                            {formatCurrency(calcAmt)}
                          </td>
                        </tr>
                        <tr>
                          <td colSpan={2} className={`border ${theme.printBorder} px-2 py-1 text-right font-medium`}>
                            ผลต่าง (+/-)
                          </td>
                          <td className={`border ${theme.printBorder} px-2 py-1 text-right font-mono tabular-nums`}>
                            {formatCurrency(diffAmt)}
                          </td>
                        </tr>
                        {dedExtraTotal > 0 && (
                          <tr>
                            <td colSpan={2} className={`border ${theme.printBorder} px-2 py-1 text-right font-medium`}>
                              รวมรายการหักตามสัญญา/ข้อตกลง (2.1)
                            </td>
                            <td className={`border ${theme.printBorder} px-2 py-1 text-right font-mono tabular-nums`}>
                              {formatCurrency(dedExtraTotal)}
                            </td>
                          </tr>
                        )}
                        <tr className={`${theme.printTotalBg} font-bold`}>
                          <td colSpan={2} className={`border ${theme.printBorder} px-2 py-1 text-right`}>
                            ยอดหักรวมทั้งใบ
                          </td>
                          <td className={`border ${theme.printBorder} px-2 py-1 text-right font-mono tabular-nums`}>
                            {formatCurrency(grandDedTotal)}
                          </td>
                        </tr>
                        <tr>
                          <td colSpan={7} className={`border ${theme.printBorder} px-2 py-1 text-center font-semibold`}>
                            ({thaiBahtText(grandDedTotal)})
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  <div className="pt-4 mt-4">
                    <div className="grid grid-cols-3 gap-4 text-center text-[9.5px]">
                      {[
                        'ผู้จัดทำ / จัดซื้อโครงการ',
                        'ผู้รับเหมา / ผู้รับทราบยอดหัก',
                        'ผู้อนุมัติ / ผู้จัดการโครงการ',
                      ].map((title) => (
                        <div key={title} className={`border ${theme.printBorder} p-2.5 rounded-sm`}>
                          <div className="font-bold text-slate-900">{title}</div>
                          <div className="h-10 border-b border-dotted border-slate-400 my-2" />
                          <div className="text-[8.5px] text-slate-500 mt-1">วันที่ ____/____/______</div>
                        </div>
                      ))}
                    </div>
                    <div className="text-right font-mono text-[8.5px] text-slate-500 mt-2">
                      ชุดเอกสาร {doc.docNo} · เอกสารแนบ DED: {item.docNo}
                    </div>
                  </div>
                </div>
              );
            })}

          {/* ==================== PACKET GROUP 3: SCANNED EVIDENCE IMAGES ==================== */}
          {includeScans &&
            scanPages.map((pair, pairIdx) => {
              return (
                <div
                  key={`scan-page-${pairIdx}`}
                  className="print-a4-page bg-white mx-auto w-[210mm] min-h-[297mm] p-[11mm] shadow-md border border-slate-200 text-slate-900 text-[10px] leading-snug flex flex-col justify-between"
                >
                  <div className="space-y-3 flex-1 flex flex-col">
                    <div className={`px-2.5 py-1 rounded-sm text-[9.5px] font-bold flex items-center justify-between ${theme.printHeaderBg}`}>
                      <span>
                        เอกสารแนบชุดที่ 3: หลักฐานภาพสแกนเอกสารประกอบ · อ้างอิง {doc.docNo} ({doc.ipcPeriod})
                      </span>
                    </div>

                    <div className="flex-1 grid grid-rows-2 gap-3">
                      {pair.map((scan) => (
                        <div
                          key={scan.key}
                          className={`border ${theme.printBorder} rounded-sm p-2 flex flex-col justify-between bg-slate-50/30`}
                        >
                          <div className="border-b border-slate-200 pb-1 mb-1.5 flex items-center justify-between gap-2">
                            <div>
                              <span className={`inline-block px-1.5 py-0.5 rounded text-[8.5px] font-bold mr-1.5 ${theme.printSubHeaderBg}`}>
                                {scan.tag}
                              </span>
                              <span className="font-bold text-slate-900 text-[10px]">{scan.title}</span>
                            </div>
                            <span className="text-[9px] text-slate-600 font-mono truncate">
                              {scan.subtitle}
                            </span>
                          </div>
                          <div className="flex-1 flex items-center justify-center overflow-hidden bg-white border border-slate-200 rounded-sm p-1">
                            <ResolvedAttachmentImage
                              src={scan.dataUrl}
                              alt={scan.title}
                              className="max-h-[106mm] max-w-full object-contain mx-auto"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="text-right font-mono text-[8.5px] text-slate-500 mt-2">
                    ชุดเอกสาร {doc.docNo} · หลักฐานภาพสแกนประกอบ
                  </div>
                </div>
              );
            })}

          {/* ==================== OPTIONAL CONTRACT SCAN PAGE ==================== */}
          {includeContractScan && subcontract?.attachmentDataUrl && (
            <div className="print-a4-page bg-white mx-auto w-[210mm] min-h-[297mm] p-[11mm] shadow-md border border-slate-200 text-slate-900 text-[10px] leading-snug flex flex-col justify-between">
              <div className="space-y-3 flex-1 flex flex-col">
                <div className={`px-2.5 py-1 rounded-sm text-[9.5px] font-bold flex items-center justify-between ${theme.printHeaderBg}`}>
                  <span>
                    เอกสารแนบชุดที่ 4: สำเนาสแกนสัญญาผู้รับเหมาช่วง ({subcontract.contractNo}) · อ้างอิง {doc.docNo}
                  </span>
                </div>
                <div className={`flex-1 border ${theme.printBorder} rounded-sm p-2 flex items-center justify-center bg-white`}>
                  <ResolvedAttachmentImage
                    src={subcontract.attachmentDataUrl}
                    alt={subcontract.attachmentName || subcontract.contractNo}
                    className="max-h-[245mm] max-w-full object-contain mx-auto"
                  />
                </div>
              </div>
              <div className="text-right font-mono text-[8.5px] text-slate-500 mt-2">
                ชุดเอกสาร {doc.docNo} · สแกนสัญญา {subcontract.contractNo}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export const IpcPaymentModule: React.FC<IpcPaymentModuleProps> = ({
  project,
  role,
  isReadOnly = false,
  subcontracts,
  siteInspections,
  deductionDocs,
  deliveryOrders = [],
  materialIssues = [],
  partners,
  ipcDocs,
  retentionEntries,
  onSaveIpcDoc,
  onUpdateIpcDoc,
  onApproveIpcDoc,
  onRequestIpcRevision,
  onDeleteIpcDoc,
  onSaveDeductDoc,
  onAddContractAuthorizedPayee,
  onGoToFinance,
  prefillInspectionId,
  prefillExistingIpcId,
  prefillSignal = 0,
  onConsumePrefill,
}) => {
  const crossLinks = useCrossSystemLinks();
  if (role === 'site') {
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-8 text-center space-y-2 text-xs">
        <Lock className="w-7 h-7 text-rose-600 mx-auto" />
        <h2 className="text-sm font-semibold text-slate-900">
          สงวนสิทธิ์เฉพาะฝ่ายออฟฟิศ / บัญชี / ผู้บริหาร
        </h2>
        <p className="text-slate-500">
          ผู้ใช้งานสิทธิ์หน้างาน (Site) สามารถตรวจรับผลงานและกรอกปริมาณผ่าน QC ได้ในเมนูตรวจรับงานหน้างาน (QC) เท่านั้น
        </p>
      </div>
    );
  }

  const docAttCtx = useDocAttachment();
  const [activeTab, setActiveTab] = useState<IpcModuleTab>('DOCUMENTS');
  const [viewMode, setViewMode] = useState<'list' | 'form'>('list');
  const [statusFilter, setStatusFilter] = useState<'ALL' | IpcPaymentStatus>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | SubcontractCategory>('ALL');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const [printDoc, setPrintDoc] = useState<IpcPaymentDoc | null>(null);
  const [printDedDoc, setPrintDedDoc] = useState<ContractorDeductionDoc | null>(null);
  const [hoverEvidence, setHoverEvidence] = useState<{
    title: string;
    subtitle?: string;
    dataUrl: string;
    top: number;
    left: number;
  } | null>(null);
  const [zoomEvidenceModal, setZoomEvidenceModal] = useState<{
    title: string;
    subtitle?: string;
    dataUrl: string;
    fileName?: string;
  } | null>(null);
  const [quickDedModal, setQuickDedModal] = useState<{
    open: boolean;
    editingDoc: ContractorDeductionDoc | null;
  } | null>(null);
  const [showAllSubcontracts, setShowAllSubcontracts] = useState(false);

  useEffect(() => {
    if (!hoverEvidence) return;
    const dismiss = () => setHoverEvidence(null);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [hoverEvidence]);

  const showEvidenceHover = (
    item: { title: string; subtitle?: string; dataUrl?: string },
    anchorEl: HTMLElement
  ) => {
    if (!item.dataUrl) return;
    const rect = anchorEl.getBoundingClientRect();
    const cardW = 272;
    const cardH = 236;
    const margin = 12;
    let left = rect.left;
    if (left + cardW > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - cardW - margin);
    }
    let top = rect.bottom + 8;
    if (top + cardH > window.innerHeight - margin) {
      top = Math.max(margin, rect.top - cardH - 8);
    }
    setHoverEvidence({
      title: item.title,
      subtitle: item.subtitle,
      dataUrl: item.dataUrl,
      top,
      left,
    });
  };

  // Quick-add authorized payee under selected contract
  const canEditQuickPayeeBank = role === 'admin' && !isReadOnly;
  const [showQuickAddPayee, setShowQuickAddPayee] = useState(false);
  const [quickPayeeName, setQuickPayeeName] = useState('');
  const [quickPayeeTaxId, setQuickPayeeTaxId] = useState('');
  const [quickPayeeAddress, setQuickPayeeAddress] = useState('');
  const [quickPayeeRelNote, setQuickPayeeRelNote] = useState('หัวหน้าชุดงาน / ผู้รับมอบอำนาจรับเงินแทน');
  const [quickPayeeBankName, setQuickPayeeBankName] = useState(THAI_BANKS[0]);
  const [quickPayeeBankBranch, setQuickPayeeBankBranch] = useState('');
  const [quickPayeeAccountNo, setQuickPayeeAccountNo] = useState('');
  const [quickPayeeAccountName, setQuickPayeeAccountName] = useState('');
  const [quickPayeeAuthNote, setQuickPayeeAuthNote] = useState('');
  const [quickPayeeTaxDocUrl, setQuickPayeeTaxDocUrl] = useState<string | undefined>();
  const [quickPayeeTaxDocName, setQuickPayeeTaxDocName] = useState<string | undefined>();
  const [quickPayeeBankBookUrl, setQuickPayeeBankBookUrl] = useState<string | undefined>();
  const [quickPayeeBankBookName, setQuickPayeeBankBookName] = useState<string | undefined>();
  const [quickPayeeError, setQuickPayeeError] = useState('');

  const resetQuickPayeeForm = () => {
    setQuickPayeeName('');
    setQuickPayeeTaxId('');
    setQuickPayeeAddress('');
    setQuickPayeeRelNote('หัวหน้าชุดงาน / ผู้รับมอบอำนาจรับเงินแทน');
    setQuickPayeeBankName(THAI_BANKS[0]);
    setQuickPayeeBankBranch('');
    setQuickPayeeAccountNo('');
    setQuickPayeeAccountName('');
    setQuickPayeeAuthNote('');
    setQuickPayeeTaxDocUrl(undefined);
    setQuickPayeeTaxDocName(undefined);
    setQuickPayeeBankBookUrl(undefined);
    setQuickPayeeBankBookName(undefined);
    setQuickPayeeError('');
  };

  // Form states
  const [editingId, setEditingId] = useState<string | null>(null);
  const [docNo, setDocNo] = useState('');
  const [subcontractId, setSubcontractId] = useState('');
  const [ipcPeriod, setIpcPeriod] = useState('งวดที่ 1');
  const [ipcDate, setIpcDate] = useState(getTodayIso());
  const [dueDate, setDueDate] = useState(addDaysIso(getTodayIso(), 15));
  const [payeeName, setPayeeName] = useState('');
  const [payeeTaxId, setPayeeTaxId] = useState('');
  const [payeeAddress, setPayeeAddress] = useState('');
  const [selectedInspIds, setSelectedInspIds] = useState<Set<string>>(new Set());
  const [workLines, setWorkLines] = useState<IpcWorkLine[]>([]);
  const [isFinalPeriod, setIsFinalPeriod] = useState(false);
  const [retentionClaims, setRetentionClaims] = useState<IpcRetentionClaimItem[]>([]);
  const [contractDeductionItems, setContractDeductionItems] = useState<IpcContractDeductionItem[]>([]);
  const [selectedDedIds, setSelectedDedIds] = useState<Set<string>>(new Set());
  const [acknowledgedPendingDeds, setAcknowledgedPendingDeds] = useState(false);
  const [notes, setNotes] = useState('');
  const [isPrintVerified, setIsPrintVerified] = useState(false);
  const [verifiedPrintAt, setVerifiedPrintAt] = useState<string | undefined>();
  const [verifiedPrintBy, setVerifiedPrintBy] = useState<string | undefined>();
  const [showRevisionBox, setShowRevisionBox] = useState(false);
  const [revisionOrigin, setRevisionOrigin] = useState<'top' | 'audit'>('top');
  const [revisionReasonInput, setRevisionReasonInput] = useState('');

  const editingDoc = useMemo(
    () => (editingId ? ipcDocs.find((d) => d.id === editingId) || null : null),
    [editingId, ipcDocs]
  );

  const isLockedApprovedOrPaid =
    editingDoc?.status === 'APPROVED' || editingDoc?.status === 'PAID';
  const formDisabled = isReadOnly || Boolean(isLockedApprovedOrPaid);

  const activeContract = useMemo(
    () => subcontracts.find((s) => s.id === subcontractId),
    [subcontracts, subcontractId]
  );

  const getContractDeductionItems = (contract?: SubcontractEntry) =>
    (contract?.deductionRules || []).map((rule) => ({
      id: rule.id,
      contractRuleId: rule.id,
      category: rule.category,
      description: rule.description,
      contractClause: rule.contractClause,
      amount: 0,
    }));

  const getLegacyContractDeductionItems = (doc: IpcPaymentDoc) =>
    [
      {
        id: 'legacy-reserve',
        contractRuleId: 'legacy-reserve',
        category: 'reserve' as const,
        description: 'หักเงินสำรอง / ประกันเพิ่มเติมตามสัญญา',
        amount: Number(doc.deductContractReserve || 0),
      },
      {
        id: 'legacy-advance',
        contractRuleId: 'legacy-advance',
        category: 'advance' as const,
        description: 'หักคืนเงินเบิกล่วงหน้า (Advance)',
        amount: Number(doc.deductAdvance || 0),
      },
      {
        id: 'legacy-other',
        contractRuleId: 'legacy-other',
        category: 'other' as const,
        description: 'หักอื่นๆ ตามสัญญา/ข้อตกลง',
        amount: Number(doc.deductOther || 0),
      },
    ].filter((item) => item.amount > 0);

  const contractAuthorizedPayees = useMemo(() => {
    if (!activeContract) return [];
    return resolveSubcontractAuthorizedPayees(
      activeContract,
      partners,
      ipcDocs,
      retentionEntries
    );
  }, [activeContract, partners, ipcDocs, retentionEntries]);

  const resolvedFormPayee = useMemo(() => {
    const snap = editingDoc?.partnerSnapshot;
    const matchedPartner =
      findPartnerByNameOrTaxId(partners, payeeName, payeeTaxId) ||
      (snap ? findPartnerByNameOrTaxId(partners, snap.name, snap.taxId) : undefined);
    const useSnapshot = Boolean(
      snap &&
        (isLockedApprovedOrPaid ||
          isSameTaxPayee(snap.name, snap.taxId, payeeName, payeeTaxId))
    );

    const taxId = (useSnapshot ? snap?.taxId : undefined) || payeeTaxId || matchedPartner?.taxId || '';
    const branchDisplay = useSnapshot && snap
      ? getPartnerBranchDisplay({
          taxId: snap.taxId,
          branchCode: snap.branchCode,
          branchName: snap.branchName,
        })
      : getPartnerBranchDisplay(matchedPartner || (taxId ? { taxId } : undefined));
    const pndForm =
      (useSnapshot ? snap?.pndForm : undefined) ||
      getPartnerPndFormLabel(matchedPartner || (taxId ? { taxId } : undefined));
    const isVatRegistered =
      useSnapshot && snap?.isVatRegistered !== undefined
        ? snap.isVatRegistered
        : matchedPartner?.isVatRegistered;
    const bank =
      useSnapshot && snap?.bankName && snap?.accountNo
        ? {
            bankName: snap.bankName,
            bankBranch: snap.bankBranch,
            accountNo: snap.accountNo,
            accountName: snap.accountName || '',
            matchesLegalName: snap.matchesLegalName !== false,
            authorizationNote: snap.authorizationNote,
          }
        : getPrimaryBankAccount(matchedPartner);

    return {
      isSnapshot: useSnapshot,
      matchedPartner,
      taxId,
      branchDisplay,
      pndForm,
      isVatRegistered,
      bank,
      hasTaxDoc: Boolean(matchedPartner?.taxDocAttachmentDataUrl),
      taxDocUrl: matchedPartner?.taxDocAttachmentDataUrl,
      taxDocName: matchedPartner?.taxDocAttachmentName,
      hasBankBook: Boolean(matchedPartner?.bankBookAttachmentDataUrl),
      bankBookUrl: matchedPartner?.bankBookAttachmentDataUrl,
      bankBookName: matchedPartner?.bankBookAttachmentName,
    };
  }, [editingDoc, isLockedApprovedOrPaid, partners, payeeName, payeeTaxId]);

  const subcontractReadinessMap = useMemo(() => {
    const map = new Map<
      string,
      {
        approvedCount: number;
        approvedWorkTotal: number;
        pendingApprovalCount: number;
        defectCount: number;
        retentionRemaining: number;
        isReadyToBill: boolean;
      }
    >();
    subcontracts.forEach((s) => {
      const priceByLineId = new Map<string, number>();
      s.lines.forEach((l) => priceByLineId.set(l.id, l.unitPrice));

      let approvedCount = 0;
      let approvedWorkTotal = 0;
      let pendingApprovalCount = 0;
      let defectCount = 0;

      siteInspections.forEach((insp) => {
        if (insp.subcontractId !== s.id) return;
        if (insp.status === 'APPROVED') {
          approvedCount += 1;
          const inspAmt = round2(
            insp.lines.reduce(
              (sum, il) =>
                sum +
                Number(il.acceptedQty || 0) *
                  (priceByLineId.get(il.subcontractLineId) || 0),
              0
            )
          );
          approvedWorkTotal = round2(approvedWorkTotal + inspAmt);
        } else if (insp.status === 'PENDING_APPROVAL') {
          pendingApprovalCount += 1;
        } else if (insp.status === 'DEFECT') {
          defectCount += 1;
        }
      });

      const retentionRemaining = round2(
        retentionEntries
          .filter((r) => r.subcontractId === s.id)
          .reduce((sum, r) => sum + getRetentionRemaining(r), 0)
      );

      const isReadyToBill =
        (approvedCount > 0 && approvedWorkTotal > 0.01) ||
        retentionRemaining > 0.01;

      map.set(s.id, {
        approvedCount,
        approvedWorkTotal,
        pendingApprovalCount,
        defectCount,
        retentionRemaining,
        isReadyToBill,
      });
    });
    return map;
  }, [subcontracts, siteInspections, retentionEntries]);

  const { readySubcontracts, hiddenSubcontracts } = useMemo(() => {
    const ready: SubcontractEntry[] = [];
    const hidden: SubcontractEntry[] = [];
    subcontracts.forEach((s) => {
      const info = subcontractReadinessMap.get(s.id);
      const hasClaimable = Boolean(info?.isReadyToBill);
      const hasRetention = (info?.retentionRemaining || 0) > 0.01;
      const isEligible =
        (s.status === 'ACTIVE' && hasClaimable) ||
        hasRetention ||
        s.id === subcontractId;
      if (isEligible) {
        ready.push(s);
      } else if (s.status === 'ACTIVE') {
        hidden.push(s);
      }
    });
    return { readySubcontracts: ready, hiddenSubcontracts: hidden };
  }, [subcontracts, subcontractReadinessMap, subcontractId]);

  const activeCategory: SubcontractCategory | null =
    activeContract?.category || editingDoc?.category || null;
  const activeCategoryTheme = activeCategory ? IPC_CATEGORY_THEME[activeCategory] : null;

  const invalidatePrintLock = () => {
    if (isPrintVerified) {
      setIsPrintVerified(false);
      setVerifiedPrintAt(undefined);
      setVerifiedPrintBy(undefined);
    }
  };

  const syncDedsForPayee = (
    contractContractor: string,
    targetPayeeName: string,
    targetPayeeTaxId: string
  ) => {
    const unsettled = deductionDocs.filter(
      (d) =>
        isDedDocVerified(d) &&
        normalizePartnerKey(d.contractor) === normalizePartnerKey(contractContractor) &&
        (!d.settledByIpcNo || d.settledByIpcNo === docNo) &&
        doesDedMatchPayee(d, targetPayeeName, targetPayeeTaxId)
    );
    setSelectedDedIds(new Set(unsettled.map((d) => d.id)));
  };

  const handleSelectContractPayee = (
    nextName: string,
    nextTaxId: string,
    nextAddr?: string
  ) => {
    if (formDisabled || !activeContract) return;
    invalidatePrintLock();
    setPayeeName(nextName);
    setPayeeTaxId(nextTaxId);
    if (nextAddr !== undefined) setPayeeAddress(nextAddr);
    setAcknowledgedPendingDeds(false);
    // Keep only DEDs matching the newly selected payee
    setSelectedDedIds((prev) => {
      const next = new Set<string>();
      prev.forEach((id) => {
        const found = deductionDocs.find((d) => d.id === id);
        if (found && doesDedMatchPayee(found, nextName, nextTaxId)) {
          next.add(id);
        }
      });
      return next;
    });
  };

  const handleSelectContract = (newContractId: string) => {
    invalidatePrintLock();
    setShowQuickAddPayee(false);
    resetQuickPayeeForm();
    setSubcontractId(newContractId);
    setContractDeductionItems([]);
    const c = subcontracts.find((s) => s.id === newContractId);
    if (!c) {
      setPayeeName('');
      setPayeeTaxId('');
      setPayeeAddress('');
      setSelectedInspIds(new Set());
      setWorkLines([]);
      setRetentionClaims([]);
      setSelectedDedIds(new Set());
      return;
    }
    setContractDeductionItems(getContractDeductionItems(c));

    const authPayees = resolveSubcontractAuthorizedPayees(
      c,
      partners,
      ipcDocs,
      retentionEntries
    );
    const primary = authPayees[0];
    const partner = findPartnerByName(partners, c.contractor);
    const initName = primary?.payeeName || partner?.name || c.contractor;
    const initTaxId = primary?.payeeTaxId || partner?.taxId || '';
    const initAddress = primary?.payeeAddress || partner?.address || '';
    setPayeeName(initName);
    setPayeeTaxId(initTaxId);
    setPayeeAddress(initAddress);

    const creditDays = c.creditDays ?? partner?.creditDays ?? 15;
    setDueDate(addDaysIso(ipcDate, creditDays));
    setIpcPeriod(generateNextIpcPeriod(c.id, ipcDocs, editingId || undefined));
    setSelectedInspIds(new Set());
    setWorkLines([]);
    setRetentionClaims([]);
    setIsFinalPeriod(false);
    setAcknowledgedPendingDeds(false);

    // Auto-select unsettled DEDs that apply to the primary payee
    syncDedsForPayee(c.contractor, initName, initTaxId);
  };

  // Eligible inspections for selected contract
  const availableInspections = useMemo(() => {
    if (!activeContract) return [];
    const linkedIds = new Set(editingDoc?.inspectionIds || []);
    return siteInspections.filter(
      (i) =>
        i.subcontractId === activeContract.id &&
        (i.status === 'APPROVED' || linkedIds.has(i.id))
    );
  }, [activeContract, siteInspections, editingDoc]);

  // Check if an inspection is referenced in another unapproved IPC
  const draftIpcByInspectionId = useMemo(() => {
    const map = new Map<string, string>();
    ipcDocs.forEach((doc) => {
      if (
        doc.id === editingId ||
        (doc.status !== 'DRAFT' && doc.status !== 'REVISION_REQUIRED')
      ) {
        return;
      }
      doc.inspectionIds.forEach((id) => map.set(id, doc.docNo));
    });
    return map;
  }, [ipcDocs, editingId]);

  // Eligible DED docs & unbilled pending DO / MaterialIssue items for this contractor
  const contractorDeds = useMemo(() => {
    if (!activeContract) return [];
    return deductionDocs.filter(
      (d) =>
        normalizePartnerKey(d.contractor) ===
        normalizePartnerKey(activeContract.contractor)
    );
  }, [activeContract, deductionDocs]);

  const pendingDedSources = useMemo(() => {
    if (!activeContract) {
      return { pendingDos: [], pendingIssues: [], pendingTotal: 0 };
    }
    return getPendingDeductSources(
      deliveryOrders,
      materialIssues,
      activeContract.contractor
    );
  }, [activeContract, deliveryOrders, materialIssues]);

  const pendingDedSourceCount =
    pendingDedSources.pendingDos.length + pendingDedSources.pendingIssues.length;

  const draftIpcByDedId = useMemo(() => {
    const map = new Map<string, string>();
    ipcDocs.forEach((doc) => {
      if (
        doc.id === editingId ||
        (doc.status !== 'DRAFT' && doc.status !== 'REVISION_REQUIRED')
      ) {
        return;
      }
      doc.pulledDeductions.forEach((p) => map.set(p.deductDocId, doc.docNo));
    });
    return map;
  }, [ipcDocs, editingId]);

  // Rebuild workLines whenever selectedInspIds changes (only when editable)
  const handleToggleInspection = (insp: SiteInspectionEntry) => {
    if (formDisabled || !activeContract) return;
    invalidatePrintLock();
    const next = new Set(selectedInspIds);
    if (next.has(insp.id)) next.delete(insp.id);
    else next.add(insp.id);
    setSelectedInspIds(next);

    const rebuilt: IpcWorkLine[] = [];
    siteInspections.forEach((item) => {
      if (!next.has(item.id)) return;
      item.lines.forEach((il) => {
        const contractLine = activeContract.lines.find(
          (cl) => cl.id === il.subcontractLineId
        );
        const unitPrice = contractLine?.unitPrice ?? 0;
        const qty = Number(il.acceptedQty || 0);
        if (qty <= 0) return;
        rebuilt.push({
          id: `iwl-${item.id}-${il.id}`,
          subcontractLineId: il.subcontractLineId,
          siteInspectionId: item.id,
          inspectionNo: item.inspectionNo,
          itemCode: il.itemCode || contractLine?.itemCode || '',
          description: il.description || contractLine?.description || '-',
          unit: il.unit || contractLine?.unit || '-',
          acceptedQty: qty,
          unitPrice,
          lineTotal: round2(qty * unitPrice),
        });
      });
    });
    setWorkLines(rebuilt);
  };

  // Available retention entries for this contract
  const contractRetentionEntries = useMemo(() => {
    if (!activeContract) return [];
    return retentionEntries.filter((r) => r.subcontractId === activeContract.id);
  }, [activeContract, retentionEntries]);

  const handleToggleRetentionEntry = (entry: RetentionLedgerEntry) => {
    if (formDisabled) return;
    invalidatePrintLock();
    const exists = retentionClaims.find((c) => c.retentionEntryId === entry.id);
    if (exists) {
      setRetentionClaims((prev) =>
        prev.filter((c) => c.retentionEntryId !== entry.id)
      );
      return;
    }
    const rem = getRetentionRemaining(entry);
    if (rem <= 0) return;
    setRetentionClaims((prev) => [
      ...prev,
      {
        retentionEntryId: entry.id,
        retentionNo: entry.retentionNo,
        sourceIpcNo: entry.ipcNo,
        payeeName: entry.payeeName,
        payeeTaxId: entry.payeeTaxId,
        claimAmount: rem,
      },
    ]);
  };

  const handleUpdateRetentionClaimAmount = (entryId: string, val: string) => {
    if (formDisabled) return;
    invalidatePrintLock();
    const num = round2(Math.max(0, Number(val || 0)));
    setRetentionClaims((prev) =>
      prev.map((c) => (c.retentionEntryId === entryId ? { ...c, claimAmount: num } : c))
    );
  };

  // Calculations
  const workTotal = useMemo(
    () => round2(workLines.reduce((s, l) => s + Number(l.lineTotal || 0), 0)),
    [workLines]
  );
  const retentionClaimAmount = useMemo(
    () => round2(retentionClaims.reduce((s, c) => s + Number(c.claimAmount || 0), 0)),
    [retentionClaims]
  );
  const pulledDeductions: IpcDeductPullItem[] = useMemo(
    () =>
      contractorDeds
        .filter((d) => selectedDedIds.has(d.id))
        .map((d) => ({
          deductDocId: d.id,
          docNo: d.docNo,
          deductPeriod: d.deductPeriod,
          deductDate: d.deductDate,
          amountInclVat: d.agreedTotal,
        })),
    [contractorDeds, selectedDedIds]
  );
  const selectedDeductionItems = useMemo<IpcContractDeductionItem[]>(
    () =>
      contractorDeds
        .filter((doc) => selectedDedIds.has(doc.id))
        .flatMap((doc) =>
          (doc.deductionItems || []).map((item) => ({
            ...item,
            id: `ded-${doc.id}-${item.id}`,
            sourceDedDocId: doc.id,
            sourceDedDocNo: doc.docNo,
          }))
        ),
    [contractorDeds, selectedDedIds]
  );
  const effectiveContractDeductionItems = useMemo<IpcContractDeductionItem[]>(() => {
    const snapshotItems = contractDeductionItems.filter(
      (item) => !item.sourceDedDocId || selectedDedIds.has(item.sourceDedDocId)
    );
    const snapshotKeys = new Set(
      snapshotItems
        .filter((item) => item.sourceDedDocId)
        .map((item) => `${item.sourceDedDocId}:${item.id}`)
    );
    return [
      ...snapshotItems,
      ...selectedDeductionItems.filter(
        (item) => !snapshotKeys.has(`${item.sourceDedDocId}:${item.id}`)
      ),
    ];
  }, [contractDeductionItems, selectedDedIds, selectedDeductionItems]);
  const deductMaterialTotal = useMemo(
    () =>
      round2(
        pulledDeductions.reduce((s, d) => s + Number(d.amountInclVat || 0), 0)
      ),
    [pulledDeductions]
  );

  const contractDeductionTotals = useMemo(
    () =>
      effectiveContractDeductionItems.reduce<Record<SubcontractDeductionCategory, number>>(
        (totals, item) => {
          totals[item.category] = round2(
            totals[item.category] + Math.max(0, Number(item.amount || 0))
          );
          return totals;
        },
        { reserve: 0, advance: 0, other: 0 }
      ),
    [effectiveContractDeductionItems]
  );
  const hasIncompleteAdditionalDeduction = contractDeductionItems.some(
    (item) =>
      !item.contractRuleId &&
      !item.sourceDedDocId &&
      (!item.description.trim() || !Number.isFinite(item.amount) || item.amount <= 0)
  );

  const calc = useMemo(
    () =>
      calculateIpcFinancials({
        category: activeContract?.category || 'construction',
        vatMode: activeContract?.vatMode || 'NO_VAT',
        retentionRatePct: activeContract?.retentionRatePct ?? 5,
        workTotal,
        retentionClaimAmount,
        deductContractReserve: contractDeductionTotals.reserve,
        deductAdvance: contractDeductionTotals.advance,
        deductOther: contractDeductionTotals.other,
        deductMaterialTotal,
      }),
    [
      activeContract,
      workTotal,
      retentionClaimAmount,
      contractDeductionTotals,
      deductMaterialTotal,
    ]
  );

  const lineUsage = useMemo(() => {
    if (!activeContract) return {};
    return computeSubcontractIpcUsage(
      activeContract,
      ipcDocs,
      workLines,
      editingId || undefined
    );
  }, [activeContract, ipcDocs, workLines, editingId]);

  const audit = useMemo(
    () =>
      validateIpcPrePrintAudit({
        contract: activeContract,
        docNo,
        payeeName,
        payeeTaxId,
        authorizedPayees: contractAuthorizedPayees,
        workLines,
        calc,
        lineUsage,
        retentionClaims,
        retentionEntries,
        pulledDedIds: Array.from(selectedDedIds),
        allContractorDeds: contractorDeds,
        acknowledgedPendingDeds,
        unbilledDedSourceCount: pendingDedSourceCount,
        unbilledDedSourceTotal: pendingDedSources.pendingTotal,
      }),
    [
      activeContract,
      docNo,
      payeeName,
      payeeTaxId,
      contractAuthorizedPayees,
      workLines,
      calc,
      lineUsage,
      retentionClaims,
      retentionEntries,
      selectedDedIds,
      contractorDeds,
      acknowledgedPendingDeds,
      pendingDedSourceCount,
      pendingDedSources.pendingTotal,
    ]
  );

  const openCreateForm = () => {
    setFeedback(null);
    setQuickDedModal(null);
    setShowAllSubcontracts(false);
    setShowQuickAddPayee(false);
    resetQuickPayeeForm();
    const today = getTodayIso();
    const nextNo = generateNextDocNo(
      'IPC',
      ipcDocs.map((d) => d.docNo)
    );
    setEditingId(null);
    setDocNo(nextNo);
    setIpcDate(today);
    setDueDate(addDaysIso(today, 15));
    setSubcontractId('');
    setIpcPeriod('งวดที่ 1');
    setPayeeName('');
    setPayeeTaxId('');
    setPayeeAddress('');
    setSelectedInspIds(new Set());
    setWorkLines([]);
    setIsFinalPeriod(false);
    setRetentionClaims([]);
    setContractDeductionItems([]);
    setSelectedDedIds(new Set());
    setAcknowledgedPendingDeds(false);
    setNotes('');
    setIsPrintVerified(false);
    setVerifiedPrintAt(undefined);
    setVerifiedPrintBy(undefined);
    setShowRevisionBox(false);
    setRevisionReasonInput('');
    setViewMode('form');
  };

  const openRetentionRefundIpc = (
    targetSubId: string,
    targetPayeeName: string,
    targetPayeeTaxId: string
  ) => {
    const c = subcontracts.find((s) => s.id === targetSubId);
    if (!c) return;
    const today = getTodayIso();
    const nextNo = generateNextDocNo(
      'IPC',
      ipcDocs.map((d) => d.docNo)
    );
    const resolved = resolveSubcontractAuthorizedPayees(
      c,
      partners,
      ipcDocs,
      retentionEntries
    );
    const matchedAuth = resolved.find((ap) =>
      isSameTaxPayee(ap.payeeName, ap.payeeTaxId, targetPayeeName, targetPayeeTaxId)
    );
    const partner = findPartnerByName(partners, c.contractor);
    const creditDays = c.creditDays ?? partner?.creditDays ?? 15;

    const matchingRetClaims: IpcRetentionClaimItem[] = retentionEntries
      .filter(
        (r) =>
          r.subcontractId === c.id &&
          getRetentionRemaining(r) > 0.01 &&
          isSameTaxPayee(r.payeeName, r.payeeTaxId, targetPayeeName, targetPayeeTaxId)
      )
      .map((r) => ({
        retentionEntryId: r.id,
        retentionNo: r.retentionNo,
        sourceIpcNo: r.ipcNo,
        payeeName: r.payeeName,
        payeeTaxId: r.payeeTaxId,
        claimAmount: getRetentionRemaining(r),
      }));

    const matchingDeds = deductionDocs.filter(
      (d) =>
        isDedDocVerified(d) &&
        normalizePartnerKey(d.contractor) === normalizePartnerKey(c.contractor) &&
        !d.settledByIpcNo &&
        doesDedMatchPayee(d, targetPayeeName, targetPayeeTaxId)
    );

    setActiveTab('DOCUMENTS');
    setFeedback({
      text: `เปิดแบบร่างเบิกคืนเงินประกันผลงานให้ "${targetPayeeName}" (${matchingRetClaims.length} ก้อนประกัน) เรียบร้อย`,
      ok: true,
    });
    setQuickDedModal(null);
    setShowAllSubcontracts(false);
    setShowQuickAddPayee(false);
    resetQuickPayeeForm();
    setEditingId(null);
    setDocNo(nextNo);
    setIpcDate(today);
    setDueDate(addDaysIso(today, creditDays));
    setSubcontractId(c.id);
    setIpcPeriod(`${generateNextIpcPeriod(c.id, ipcDocs)} (คืนประกัน)`);
    setPayeeName(matchedAuth?.payeeName || targetPayeeName);
    setPayeeTaxId(matchedAuth?.payeeTaxId || targetPayeeTaxId);
    setPayeeAddress(matchedAuth?.payeeAddress || '');
    setSelectedInspIds(new Set());
    setWorkLines([]);
    setIsFinalPeriod(true);
    setRetentionClaims(matchingRetClaims);
    setContractDeductionItems(getContractDeductionItems(c));
    setSelectedDedIds(new Set(matchingDeds.map((d) => d.id)));
    setAcknowledgedPendingDeds(false);
    setNotes(`เบิกคืนเงินประกันผลงานตรงตัวผู้รับเงิน ${targetPayeeName}`);
    setIsPrintVerified(false);
    setVerifiedPrintAt(undefined);
    setVerifiedPrintBy(undefined);
    setShowRevisionBox(false);
    setRevisionReasonInput('');
    setViewMode('form');
  };

  const openExistingForm = (doc: IpcPaymentDoc) => {
    setFeedback(null);
    setQuickDedModal(null);
    setShowAllSubcontracts(false);
    setShowRevisionBox(false);
    setRevisionReasonInput('');
    setEditingId(doc.id);
    setDocNo(doc.docNo);
    setSubcontractId(doc.subcontractId);
    setIpcPeriod(doc.ipcPeriod);
    setIpcDate(doc.ipcDate);
    setDueDate(doc.dueDate);
    setPayeeName(doc.payeeName);
    setPayeeTaxId(doc.payeeTaxId);
    setPayeeAddress(doc.payeeAddress || '');
    setSelectedInspIds(new Set(doc.inspectionIds));
    setWorkLines(doc.workLines);
    setIsFinalPeriod(doc.isFinalPeriod);
    setRetentionClaims(doc.retentionClaims);
    const savedContractDeductionItems =
      doc.contractDeductionItems ??
      (getLegacyContractDeductionItems(doc).length > 0
        ? getLegacyContractDeductionItems(doc)
        : getContractDeductionItems(subcontracts.find((contract) => contract.id === doc.subcontractId)));
    setContractDeductionItems(savedContractDeductionItems);
    setSelectedDedIds(new Set(doc.pulledDeductions.map((p) => p.deductDocId)));
    setAcknowledgedPendingDeds(true);
    setNotes(doc.notes || '');
    setIsPrintVerified(doc.isPrintVerified);
    setVerifiedPrintAt(doc.verifiedPrintAt);
    setVerifiedPrintBy(doc.verifiedPrintBy);
    setViewMode('form');
  };

  useEffect(() => {
    if (!prefillSignal) return;
    if (prefillExistingIpcId) {
      const targetIpc = ipcDocs.find((d) => d.id === prefillExistingIpcId);
      if (targetIpc) {
        setActiveTab('DOCUMENTS');
        openExistingForm(targetIpc);
        setFeedback({
          text: `เปิดเอกสารใบเบิกงวด ${targetIpc.docNo} ที่เชื่อมโยงกับใบตรวจรับงาน QC แล้ว`,
          ok: true,
        });
      }
      onConsumePrefill?.();
      return;
    }

    if (!prefillInspectionId) {
      onConsumePrefill?.();
      return;
    }

    const existingDraft = ipcDocs.find(
      (d) =>
        (d.status === 'DRAFT' || d.status === 'REVISION_REQUIRED') &&
        d.inspectionIds.includes(prefillInspectionId)
    );
    if (existingDraft) {
      setActiveTab('DOCUMENTS');
      openExistingForm(existingDraft);
      setFeedback({
        text: `พบแบบร่าง ${existingDraft.docNo} ที่เชื่อมใบตรวจรับงาน QC นี้อยู่แล้ว — เปิดแบบร่างให้ตรวจสอบต่อทันที`,
        ok: true,
      });
      onConsumePrefill?.();
      return;
    }

    const targetInsp = siteInspections.find(
      (i) => i.id === prefillInspectionId && i.status === 'APPROVED'
    );
    const targetContract = targetInsp
      ? subcontracts.find((s) => s.id === targetInsp.subcontractId)
      : undefined;

    if (!targetInsp || !targetContract) {
      onConsumePrefill?.();
      return;
    }

    const today = getTodayIso();
    const nextNo = generateNextDocNo(
      'IPC',
      ipcDocs.map((d) => d.docNo)
    );
    const authPayees = resolveSubcontractAuthorizedPayees(
      targetContract,
      partners,
      ipcDocs,
      retentionEntries
    );
    const primary = authPayees[0];
    const partner = findPartnerByName(partners, targetContract.contractor);
    const initName = primary?.payeeName || partner?.name || targetContract.contractor;
    const initTaxId = primary?.payeeTaxId || partner?.taxId || '';
    const initAddress = primary?.payeeAddress || partner?.address || '';
    const creditDays = targetContract.creditDays ?? partner?.creditDays ?? 15;

    const builtLines: IpcWorkLine[] = [];
    targetInsp.lines.forEach((il) => {
      const contractLine = targetContract.lines.find(
        (cl) => cl.id === il.subcontractLineId
      );
      const unitPrice = contractLine?.unitPrice ?? 0;
      const qty = Number(il.acceptedQty || 0);
      if (qty <= 0) return;
      builtLines.push({
        id: `iwl-${targetInsp.id}-${il.id}`,
        subcontractLineId: il.subcontractLineId,
        siteInspectionId: targetInsp.id,
        inspectionNo: targetInsp.inspectionNo,
        itemCode: il.itemCode || contractLine?.itemCode || '',
        description: il.description || contractLine?.description || '-',
        unit: il.unit || contractLine?.unit || '-',
        acceptedQty: qty,
        unitPrice,
        lineTotal: round2(qty * unitPrice),
      });
    });

    const verifiedDeds = deductionDocs.filter(
      (d) =>
        isDedDocVerified(d) &&
        normalizePartnerKey(d.contractor) ===
          normalizePartnerKey(targetContract.contractor) &&
        !d.settledByIpcNo &&
        doesDedMatchPayee(d, initName, initTaxId)
    );

    setActiveTab('DOCUMENTS');
    setQuickDedModal(null);
    setShowAllSubcontracts(false);
    setShowQuickAddPayee(false);
    resetQuickPayeeForm();
    setEditingId(null);
    setDocNo(nextNo);
    setIpcDate(today);
    setDueDate(addDaysIso(today, creditDays));
    setSubcontractId(targetContract.id);
    setIpcPeriod(generateNextIpcPeriod(targetContract.id, ipcDocs));
    setPayeeName(initName);
    setPayeeTaxId(initTaxId);
    setPayeeAddress(initAddress);
    setSelectedInspIds(new Set([targetInsp.id]));
    setWorkLines(builtLines);
    setIsFinalPeriod(false);
    setRetentionClaims([]);
    setContractDeductionItems(getContractDeductionItems(targetContract));
    setSelectedDedIds(new Set(verifiedDeds.map((d) => d.id)));
    setAcknowledgedPendingDeds(false);
    setNotes('');
    setIsPrintVerified(false);
    setVerifiedPrintAt(undefined);
    setVerifiedPrintBy(undefined);
    setShowRevisionBox(false);
    setRevisionReasonInput('');
    setViewMode('form');
    setFeedback({
      text: `ดึงใบตรวจรับ ${targetInsp.inspectionNo} (${targetContract.contractNo}) มาสร้างร่าง ${nextNo} และดึงใบหัก DED ที่ยืนยันแล้ว ${verifiedDeds.length} ใบ — กรุณาตรวจ Payee, ยอดหัก และ Pre-Print Audit ก่อนบันทึก/อนุมัติ`,
      ok: true,
    });
    onConsumePrefill?.();
  }, [prefillSignal]);

  const buildIpcPayload = (
    overrideVerified?: {
      isPrintVerified: boolean;
      verifiedPrintAt?: string;
      verifiedPrintBy?: string;
    }
  ): Omit<IpcPaymentDoc, 'id' | 'createdAt' | 'version'> | null => {
    if (!activeContract) return null;
    return {
      projectId: project.id,
      subcontractId: activeContract.id,
      contractNo: activeContract.contractNo,
      contractor: activeContract.contractor,
      payeeName: payeeName.trim(),
      payeeTaxId: normalizeTaxIdDigits(payeeTaxId),
      payeeAddress: payeeAddress.trim() || undefined,
      docNo: docNo.trim(),
      ipcPeriod: ipcPeriod.trim() || 'งวดที่ 1',
      ipcDate,
      dueDate: dueDate || ipcDate,
      scheduledPayDate: editingDoc?.scheduledPayDate,
      deferReason: editingDoc?.deferReason,
      deferCount: editingDoc?.deferCount,
      category: activeContract.category,
      vatMode: activeContract.vatMode,
      inspectionIds: Array.from(selectedInspIds),
      workLines,
      workTotal: calc.workTotal,
      workExclVat: calc.workExclVat,
      workVat: calc.workVat,
      retentionRatePct:
        activeContract.category === 'construction'
          ? activeContract.retentionRatePct
          : 0,
      retentionWithheld: calc.retentionWithheld,
      retentionClaims,
      retentionClaimAmount: calc.retentionClaimAmount,
      contractDeductionItems: effectiveContractDeductionItems.map((item) => ({
        ...item,
        amount: round2(Math.max(0, Number(item.amount || 0))),
      })),
      deductContractReserve: contractDeductionTotals.reserve,
      deductAdvance: contractDeductionTotals.advance,
      deductOther: contractDeductionTotals.other,
      pulledDeductions,
      deductMaterialTotal: calc.totalDeductMaterial,
      whtRate: calc.whtRate,
      whtAmount: calc.whtAmount,
      netPayable: calc.netPayable,
      excessDeduction: calc.excessDeduction,
      isFinalPeriod,
      status:
        editingDoc?.status === 'APPROVED' || editingDoc?.status === 'PAID'
          ? editingDoc.status
          : 'DRAFT',
      isPrintVerified: overrideVerified
        ? overrideVerified.isPrintVerified
        : isPrintVerified,
      verifiedPrintAt: overrideVerified
        ? overrideVerified.verifiedPrintAt
        : verifiedPrintAt,
      verifiedPrintBy: overrideVerified
        ? overrideVerified.verifiedPrintBy
        : verifiedPrintBy,
      paidDate: editingDoc?.paidDate,
      rrNo: editingDoc?.rrNo,
      paymentMethod: editingDoc?.paymentMethod,
      paymentAttachmentDataUrl: editingDoc?.paymentAttachmentDataUrl,
      paymentAttachmentName: editingDoc?.paymentAttachmentName,
      partnerSnapshot: editingDoc?.partnerSnapshot,
      notes: notes.trim(),
    };
  };

  const handleSaveDraft = () => {
    setFeedback(null);
    if (formDisabled) return;
    if (hasIncompleteAdditionalDeduction) {
      setFeedback({
        text: 'กรุณาระบุชื่อรายการและยอดหักมากกว่า 0 บาท หรือ ลบรายการเพิ่มเติมที่ยังไม่สมบูรณ์',
        ok: false,
      });
      return;
    }
    const payload = buildIpcPayload({
      isPrintVerified: false,
      verifiedPrintAt: undefined,
      verifiedPrintBy: undefined,
    });
    if (!payload) {
      setFeedback({ text: 'กรุณาเลือกสัญญาผู้รับเหมาช่วงก่อนบันทึก', ok: false });
      return;
    }
    const wasRevision = editingDoc?.status === 'REVISION_REQUIRED';
    if (editingId) {
      onUpdateIpcDoc(editingId, payload);
      setIsPrintVerified(false);
      setVerifiedPrintAt(undefined);
      setVerifiedPrintBy(undefined);
      setShowRevisionBox(false);
      setFeedback({
        text: wasRevision
          ? `แก้ไขและส่งแบบร่างใบเบิกงวด ${payload.docNo} กลับรอตรวจสอบเรียบร้อย`
          : `บันทึกแบบร่างใบเบิกงวด ${payload.docNo} แล้ว`,
        ok: true,
      });
    } else {
      const created = onSaveIpcDoc(payload);
      if (created) setEditingId(created.id);
      setFeedback({ text: `สร้างแบบร่างใบเบิกงวด ${payload.docNo} แล้ว`, ok: true });
    }
  };

  const handleConfirmRequestRevision = () => {
    setFeedback(null);
    if (formDisabled || !editingId || !onRequestIpcRevision) return;
    const reason = revisionReasonInput.trim();
    if (!reason) {
      setFeedback({ text: 'กรุณาระบุจุดที่ต้องแก้ไขก่อนกดแจ้งแก้ไข', ok: false });
      return;
    }
    onRequestIpcRevision(editingId, reason);
    setShowRevisionBox(false);
    setRevisionReasonInput('');
    setIsPrintVerified(false);
    setVerifiedPrintAt(undefined);
    setVerifiedPrintBy(undefined);
    setFeedback({
      text: `ส่งแจ้งแก้ไขใบเบิกงวด ${docNo} เรียบร้อย (${reason})`,
      ok: true,
    });
  };

  const handleApproveCurrent = () => {
    setFeedback(null);
    if (role !== 'admin') {
      setFeedback({
        text: 'สงวนสิทธิ์เฉพาะ Admin / ผู้บริหาร สำหรับยืนยันตรวจสอบและส่งเข้าคิวจ่ายเงิน',
        ok: false,
      });
      return;
    }
    if (formDisabled || !audit.canUnlockPrint) return;
    if (hasIncompleteAdditionalDeduction) {
      setFeedback({
        text: 'กรุณาระบุชื่อรายการและยอดหักมากกว่า 0 บาท หรือ ลบรายการเพิ่มเติมที่ยังไม่สมบูรณ์',
        ok: false,
      });
      return;
    }
    const verAt = new Date().toISOString();
    const verBy = 'ผู้บริหาร / Admin';
    const payload = buildIpcPayload({
      isPrintVerified: true,
      verifiedPrintAt: verAt,
      verifiedPrintBy: verBy,
    });
    if (!payload) return;

    let targetId = editingId;
    if (targetId) {
      onUpdateIpcDoc(targetId, payload);
    } else {
      const created = onSaveIpcDoc(payload);
      if (!created) return;
      targetId = created.id;
      setEditingId(created.id);
    }
    setIsPrintVerified(true);
    setVerifiedPrintAt(verAt);
    setVerifiedPrintBy(verBy);
    setShowRevisionBox(false);
    onApproveIpcDoc(targetId);
    setFeedback({
      text: `ยืนยันตรวจสอบใบเบิกงวด ${docNo} แล้ว — ปลดล็อกพิมพ์ A4 จริง, ส่งเข้าคิวจ่ายเงิน, งบประมาณโครงการ และล็อกบิล DED/เงินประกันเรียบร้อย`,
      ok: true,
    });
  };

  // List & Retention Summaries
  const listSummary = useMemo(() => {
    const approvedOrPaid = ipcDocs.filter(
      (d) => d.status === 'APPROVED' || d.status === 'PAID'
    );
    const approvedPending = ipcDocs.filter((d) => d.status === 'APPROVED');
    const paid = ipcDocs.filter((d) => d.status === 'PAID');
    const draftCount = ipcDocs.filter((d) => d.status === 'DRAFT').length;
    const revisionCount = ipcDocs.filter((d) => d.status === 'REVISION_REQUIRED').length;
    const totalRetentionRemaining = round2(
      retentionEntries.reduce((s, r) => s + getRetentionRemaining(r), 0)
    );
    return {
      totalWorkExclVat: round2(
        approvedOrPaid.reduce((s, d) => s + d.workExclVat, 0)
      ),
      readyCount: approvedPending.length,
      readyNetPayable: round2(
        approvedPending.reduce((s, d) => s + d.netPayable, 0)
      ),
      paidCount: paid.length,
      paidNetPayable: round2(paid.reduce((s, d) => s + d.netPayable, 0)),
      draftCount,
      revisionCount,
      totalRetentionRemaining,
    };
  }, [ipcDocs, retentionEntries]);

  const categoryCounts = useMemo(() => {
    return {
      construction: ipcDocs.filter((d) => d.category === 'construction').length,
      transport: ipcDocs.filter((d) => d.category === 'transport').length,
    };
  }, [ipcDocs]);

  const filteredIpcs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...ipcDocs]
      .filter((d) => {
        if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
        if (categoryFilter !== 'ALL' && d.category !== categoryFilter) return false;
        if (q) {
          return (
            d.docNo.toLowerCase().includes(q) ||
            d.contractNo.toLowerCase().includes(q) ||
            d.contractor.toLowerCase().includes(q) ||
            d.payeeName.toLowerCase().includes(q) ||
            d.ipcPeriod.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.docNo.localeCompare(a.docNo));
  }, [ipcDocs, statusFilter, categoryFilter, search]);

  const packetInspectionDetails = useMemo(() => {
    const byId = new Map(siteInspections.map((i) => [i.id, i]));
    return Array.from(selectedInspIds)
      .map((id) => byId.get(id))
      .filter((i): i is SiteInspectionEntry => Boolean(i));
  }, [selectedInspIds, siteInspections]);

  const savedAttachedDedDetails = useMemo(() => {
    const dedById = new Map(deductionDocs.map((d) => [d.id, d]));
    const doById = new Map(deliveryOrders.map((d) => [d.id, d]));
    const issueById = new Map(materialIssues.map((m) => [m.id, m]));
    const sourcePulls =
      editingDoc && isLockedApprovedOrPaid ? editingDoc.pulledDeductions : pulledDeductions;

    return sourcePulls.map((item) => {
      const fullDed = dedById.get(item.deductDocId) || null;
      const linkedDos = fullDed
        ? fullDed.deliveryOrderIds
            .map((id) => doById.get(id))
            .filter((d): d is DeliveryOrder => Boolean(d))
        : [];
      const linkedIssues = fullDed
        ? (fullDed.materialIssueIds || [])
            .map((id) => issueById.get(id))
            .filter((m): m is MaterialIssueRecord => Boolean(m))
        : [];
      return {
        item,
        fullDed,
        linkedDos,
        linkedIssues,
      };
    });
  }, [
    editingDoc,
    isLockedApprovedOrPaid,
    pulledDeductions,
    deductionDocs,
    deliveryOrders,
    materialIssues,
  ]);

  const retentionSummary = useMemo(() => {
    const retained = round2(
      retentionEntries.reduce((s, r) => s + r.retainedAmount, 0)
    );
    const released = round2(
      retentionEntries.reduce((s, r) => s + r.releasedAmount, 0)
    );
    const remaining = round2(retained - released);
    const activePayees = new Set(
      retentionEntries
        .filter((r) => getRetentionRemaining(r) > 0.01)
        .map((r) => `${normalizePartnerKey(r.payeeName)}::${normalizeTaxIdDigits(r.payeeTaxId)}`)
    ).size;
    return { retained, released, remaining, activePayees };
  }, [retentionEntries]);

  const retentionByPayeeGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        subcontractId: string;
        contractNo: string;
        contractor: string;
        payeeName: string;
        payeeTaxId: string;
        retained: number;
        released: number;
        remaining: number;
        entryCount: number;
        openEntryCount: number;
      }
    >();
    retentionEntries.forEach((r) => {
      const tax = normalizeTaxIdDigits(r.payeeTaxId);
      const key = `${r.subcontractId}::${normalizePartnerKey(r.payeeName)}::${tax}`;
      const rem = getRetentionRemaining(r);
      const ex = groups.get(key) || {
        key,
        subcontractId: r.subcontractId,
        contractNo: r.contractNo,
        contractor: r.contractor,
        payeeName: r.payeeName,
        payeeTaxId: tax || r.payeeTaxId,
        retained: 0,
        released: 0,
        remaining: 0,
        entryCount: 0,
        openEntryCount: 0,
      };
      ex.retained = round2(ex.retained + r.retainedAmount);
      ex.released = round2(ex.released + r.releasedAmount);
      ex.remaining = round2(ex.remaining + rem);
      ex.entryCount += 1;
      if (rem > 0.01) ex.openEntryCount += 1;
      groups.set(key, ex);
    });
    return Array.from(groups.values()).sort(
      (a, b) => b.remaining - a.remaining || a.contractNo.localeCompare(b.contractNo)
    );
  }, [retentionEntries]);

  const approvedInspWaitingCount = siteInspections.filter(
    (i) => i.status === 'APPROVED'
  ).length;

  return (
    <div className="space-y-4">
      {/* Top Sub-tabs */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('DOCUMENTS')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
              activeTab === 'DOCUMENTS'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ReceiptText className="w-3.5 h-3.5" />
            <span>ใบเบิกงวดผู้รับเหมา (IPC) ({ipcDocs.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('RETENTION');
              setViewMode('list');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
              activeTab === 'RETENTION'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>
              บัญชีเงินประกันผลงาน Multi-Payee ({retentionEntries.length})
            </span>
          </button>
        </div>

        {activeTab === 'DOCUMENTS' && viewMode === 'list' && !isReadOnly && (
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>สร้างใบเบิกงวดใหม่ (IPC)</span>
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 text-xs font-medium rounded-lg border flex items-center justify-between gap-2 ${
            feedback.ok
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          {feedback.ok && onGoToFinance && (() => {
            const link = editingId ? crossLinks[`ipc:${editingId}`] : undefined;
            return (
              <button
                type="button"
                onClick={() =>
                  onGoToFinance(
                    editingId
                      ? { handoffId: `ipc:${editingId}`, dbmId: link?.dbmId }
                      : undefined
                  )
                }
                className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-emerald-300 text-emerald-800 rounded hover:bg-emerald-100 shrink-0"
              >
                {link ? `เปิด ${link.dbmNo} ที่การเงิน →` : 'ไปสร้าง DBM ที่การเงิน →'}
              </button>
            );
          })()}
        </div>
      )}

      {activeTab === 'DOCUMENTS' && viewMode === 'list' && (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-slate-500">มูลค่างานผู้รับเหมาที่อนุมัติแล้ว (ก่อน VAT)</div>
              <div className="mt-1 text-lg font-mono font-semibold text-slate-900 tabular-nums">
                {formatCurrency(listSummary.totalWorkExclVat, true)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                ไหลเข้างบโครงการอัตโนมัติ (หักทอน DED แล้วไม่ซ้ำซ้อน)
              </div>
            </div>
            <div className="bg-white border border-blue-200 rounded-xl p-3.5">
              <div className="text-blue-800 font-medium">อนุมัติแล้ว · รอจ่ายเงิน (Net)</div>
              <div className="mt-1 text-lg font-mono font-semibold text-blue-900 tabular-nums">
                {formatCurrency(listSummary.readyNetPayable, true)}
              </div>
              <div className="text-[11px] text-blue-700 mt-0.5">
                ค้างจ่ายในคิว {listSummary.readyCount} งวด
              </div>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3.5">
              <div className="text-emerald-800 font-medium">จ่ายเงินผู้รับเหมาแล้ว (Net)</div>
              <div className="mt-1 text-lg font-mono font-semibold text-emerald-900 tabular-nums">
                {formatCurrency(listSummary.paidNetPayable, true)}
              </div>
              <div className="text-[11px] text-emerald-700 mt-0.5">
                จ่ายแล้ว {listSummary.paidCount} งวด
              </div>
            </div>
            <div className="bg-white border border-amber-200 rounded-xl p-3.5">
              <div className="text-amber-800 font-medium">เงินประกันผลงานสะสมคงเหลือ</div>
              <div className="mt-1 text-lg font-mono font-semibold text-amber-900 tabular-nums">
                {formatCurrency(listSummary.totalRetentionRemaining, true)}
              </div>
              <div className="text-[11px] text-amber-700 mt-0.5">
                {approvedInspWaitingCount > 0
                  ? `มีใบตรวจรับ QC รอเบิกงวด ${approvedInspWaitingCount} ใบ`
                  : 'คุมยอดแยกตามสัญญาและ Tax ID ผู้รับเงิน'}
              </div>
            </div>
          </div>

          {approvedInspWaitingCount > 0 && (
            <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl text-xs text-sky-950 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-sky-700 shrink-0" />
                <span>
                  มีใบตรวจรับงานหน้างาน (QC) ที่ผ่านการอนุมัติและรอออกใบเบิกงวด IPC อยู่{' '}
                  <strong>{approvedInspWaitingCount} ฉบับ</strong>
                </span>
              </div>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="px-3 py-1 bg-sky-700 hover:bg-sky-800 text-white font-semibold rounded-lg text-[11px]"
                >
                  + ดึงเข้าใบเบิกงวดใหม่
                </button>
              )}
            </div>
          )}

          {/* Filter & Search Bar */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                  {(
                    [
                      { id: 'ALL', label: `ทั้งหมด (${ipcDocs.length})` },
                      { id: 'DRAFT', label: `แบบร่าง (${listSummary.draftCount})` },
                      {
                        id: 'REVISION_REQUIRED',
                        label: `แจ้งแก้ไข (${listSummary.revisionCount})`,
                      },
                      { id: 'APPROVED', label: `อนุมัติ/รอจ่าย (${listSummary.readyCount})` },
                      { id: 'PAID', label: `จ่ายแล้ว (${listSummary.paidCount})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStatusFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
                        statusFilter === tab.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : tab.id === 'REVISION_REQUIRED' && listSummary.revisionCount > 0
                          ? 'text-rose-700 hover:bg-rose-50'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Category Color Filter Pills */}
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('ALL')}
                    className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
                      categoryFilter === 'ALL'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    ทุกประเภท
                  </button>
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('construction')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
                      categoryFilter === 'construction'
                        ? 'bg-[#2d5a27] text-white shadow-xs'
                        : 'text-[#1f4419] hover:bg-[#eef5ea]'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        categoryFilter === 'construction' ? 'bg-white' : 'bg-[#2d5a27]'
                      }`}
                    />
                    <span>จ้างเหมา ({categoryCounts.construction})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('transport')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
                      categoryFilter === 'transport'
                        ? 'bg-amber-700 text-white shadow-xs'
                        : 'text-amber-900 hover:bg-amber-50'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        categoryFilter === 'transport' ? 'bg-white' : 'bg-amber-600'
                      }`}
                    />
                    <span>จ้างขนส่ง ({categoryCounts.transport})</span>
                  </button>
                </div>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ค้นหาเลขใบเบิกงวดผู้รับเหมา (IPC), สัญญา, ผู้รับเหมา หรือผู้รับเงิน..."
                  className="w-full h-8.5 pl-8 pr-3 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {filteredIpcs.length === 0 ? (
              <div className="p-10 text-center space-y-1.5 text-xs text-slate-500">
                <p className="text-sm font-medium text-slate-700">
                  ยังไม่มีใบเบิกงวดผู้รับเหมาช่วง (IPC) ในเงื่อนไขที่เลือก
                </p>
                <p>
                  กดปุ่ม <strong>+ สร้างใบเบิกงวดใหม่ (IPC)</strong> เพื่อดึงผลงานที่ผ่านตรวจรับ QC และใบหักวัสดุ (DED)
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">เลขที่ / ประเภท / งวด</th>
                      <th className="px-3.5 py-2.5 font-semibold">สัญญา / ผู้รับเหมา / ผู้รับเงิน (50 ทวิ)</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">ค่างาน 1.1 + คืนประกัน 1.2</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">ประกัน &amp; WHT</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">หัก DED &amp; สัญญา</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">ยอดจ่ายสุทธิ</th>
                      <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">สถานะ &amp; Pre-Print Lock</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredIpcs.map((doc) => {
                      const st = IPC_STATUS_BADGE[doc.status];
                      const catTheme =
                        IPC_CATEGORY_THEME[doc.category] || IPC_CATEGORY_THEME.construction;
                      const contractDedSum = round2(
                        doc.deductContractReserve + doc.deductAdvance + doc.deductOther
                      );
                      return (
                        <tr
                          key={doc.id}
                          onClick={() => openExistingForm(doc)}
                          className={`cursor-pointer hover:bg-slate-50 ${catTheme.rowAccentBorder}`}
                        >
                          <td className="px-3.5 py-2.5 whitespace-nowrap align-top space-y-1">
                            <div className="font-mono font-semibold text-slate-900">
                              <DocRefBadge kind="ipc" docNo={doc.docNo} docId={doc.id} />
                            </div>
                            <div>
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${catTheme.badgeCls}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${catTheme.dotCls}`} />
                                {catTheme.shortLabel}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-600">
                              {doc.ipcPeriod} · {formatThaiDate(doc.ipcDate)}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 align-top">
                            <div className="font-mono text-[11px] font-semibold text-blue-800">
                              {doc.contractNo}
                            </div>
                            <div className="font-medium text-slate-900">{doc.contractor}</div>
                            <div className="text-[11px] text-slate-500">
                              ผู้รับเงิน: {doc.payeeName} ({doc.payeeTaxId})
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap align-top">
                            <div className="font-medium text-slate-900">
                              {formatCurrency(doc.workTotal)}
                            </div>
                            {doc.retentionClaimAmount > 0 && (
                              <div className="text-[10px] text-emerald-700">
                                +คืนประกัน {formatCurrency(doc.retentionClaimAmount)}
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap align-top">
                            <div className="text-rose-700">
                              WHT({doc.whtRate}%): -{formatCurrency(doc.whtAmount)}
                            </div>
                            {doc.retentionWithheld > 0 && (
                              <div className="text-[10px] text-amber-700">
                                ประกัน {doc.retentionRatePct}%: -{formatCurrency(doc.retentionWithheld)}
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap align-top">
                            <div className="text-rose-700">
                              DED({doc.pulledDeductions.length}): -{formatCurrency(doc.deductMaterialTotal)}
                            </div>
                            {contractDedSum > 0 && (
                              <div className="text-[10px] text-slate-500">
                                สัญญา: -{formatCurrency(contractDedSum)}
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap align-top">
                            <div className={`font-bold ${catTheme.totalHighlightCls}`}>
                              {formatCurrency(doc.netPayable, true)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              ครบจ่าย {formatThaiDate(doc.scheduledPayDate || doc.dueDate)}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap align-top space-y-1">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-medium ${st.cls}`}
                            >
                              {st.label}
                            </span>
                            {doc.status === 'REVISION_REQUIRED' && doc.revisionNote ? (
                              <div className="text-[10px] text-rose-700 max-w-[190px] whitespace-normal leading-tight font-medium">
                                แจ้งแก้: {doc.revisionNote}
                              </div>
                            ) : doc.status === 'APPROVED' || doc.status === 'PAID' ? (() => {
                              const financeLink = crossLinks[`ipc:${doc.id}`];
                              const financeBadge = financeLink
                                ? formatCrossLinkBadgeLabel(financeLink)
                                : null;
                              return (
                                <>
                                  <div className="text-[10px] flex items-center gap-1 text-emerald-700 font-medium">
                                    <Unlock className="w-3 h-3" /> ยืนยัน &amp; ปลดล็อกพิมพ์ A4 แล้ว
                                  </div>
                                  {financeBadge && (
                                    <div
                                      className={`text-[10px] font-medium ${
                                        financeBadge.tone === 'emerald'
                                          ? 'text-emerald-700'
                                          : financeBadge.tone === 'rose'
                                          ? 'text-rose-700'
                                          : financeBadge.tone === 'blue'
                                          ? 'text-blue-700'
                                          : 'text-amber-700'
                                      }`}
                                    >
                                      {financeBadge.text}
                                    </div>
                                  )}
                                </>
                              );
                            })() : (
                              <div className="text-[10px] flex items-center gap-1 text-slate-500 font-medium">
                                <Lock className="w-3 h-3" /> พิมพ์ฉบับร่างได้ · รอ Admin ยืนยัน
                              </div>
                            )}
                          </td>
                          <td
                            className="px-3.5 py-2.5 text-right whitespace-nowrap align-top"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1">
                              {onGoToFinance &&
                                (doc.status === 'APPROVED' || doc.status === 'PAID') && (() => {
                                  const link = crossLinks[`ipc:${doc.id}`];
                                  return (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onGoToFinance({
                                          handoffId: `ipc:${doc.id}`,
                                          dbmId: link?.dbmId,
                                        })
                                      }
                                      title={
                                        link
                                          ? `เปิด ${link.dbmNo} ในการเงิน`
                                          : 'สร้างร่าง DBM จากใบเบิกงวดนี้ในระบบการเงิน'
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded"
                                    >
                                      <span>{link ? link.dbmNo : 'สร้าง DBM'}</span>
                                    </button>
                                  );
                                })()}
                              <button
                                type="button"
                                onClick={() => setPrintDoc(doc)}
                                title={
                                  doc.status === 'APPROVED' || doc.status === 'PAID'
                                    ? 'พิมพ์ใบเบิกงวด A4'
                                    : 'พิมพ์ฉบับร่างเพื่อตรวจสอบ'
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded"
                              >
                                <Printer className="w-3 h-3" />
                                <span>
                                  {doc.status === 'APPROVED' || doc.status === 'PAID'
                                    ? 'พิมพ์'
                                    : 'พิมพ์ร่าง'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openExistingForm(doc)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>
                                  {doc.status === 'DRAFT' || doc.status === 'REVISION_REQUIRED'
                                    ? 'แก้ไข'
                                    : 'เปิดดู'}
                                </span>
                              </button>
                              {role === 'admin' && !isReadOnly && doc.status !== 'PAID' && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteIpcDoc(doc.id)}
                                  title={
                                    doc.status === 'APPROVED'
                                      ? 'ลบและปลดล็อก DED / QC / เงินประกันกลับคืน'
                                      : 'ลบแบบร่าง IPC'
                                  }
                                  className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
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
      )}

      {activeTab === 'DOCUMENTS' && viewMode === 'form' && (
        <div className="space-y-4">
          {/* Clean Top Action Header (non-sticky so scrolling stays unobstructed) */}
          <div
            className={`bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 ${
              activeCategoryTheme ? activeCategoryTheme.rowAccentBorder : ''
            }`}
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>กลับหน้ารายการ IPC</span>
              </button>
              {editingDoc ? (
                <span className="font-mono text-sm font-bold text-slate-900">
                  <DocRefBadge kind="ipc" docNo={editingDoc.docNo} docId={editingDoc.id} />
                </span>
              ) : (
                <span className="font-mono text-sm font-bold text-slate-900">{docNo}</span>
              )}
              {activeCategoryTheme && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border text-[11px] font-semibold ${activeCategoryTheme.badgeCls}`}
                >
                  <span className={`w-2 h-2 rounded-full ${activeCategoryTheme.dotCls}`} />
                  <span>{activeCategoryTheme.label}</span>
                  <span>·</span>
                  <span>{activeCategoryTheme.ruleHint}</span>
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded border text-[11px] font-medium ${
                  IPC_STATUS_BADGE[editingDoc?.status || 'DRAFT'].cls
                }`}
              >
                {IPC_STATUS_BADGE[editingDoc?.status || 'DRAFT'].label}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {editingDoc &&
                onGoToFinance &&
                (editingDoc.status === 'APPROVED' || editingDoc.status === 'PAID') && (() => {
                  const link = crossLinks[`ipc:${editingDoc.id}`];
                  return (
                    <button
                      type="button"
                      onClick={() =>
                        onGoToFinance({
                          handoffId: `ipc:${editingDoc.id}`,
                          dbmId: link?.dbmId,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                    >
                      <span>
                        {link ? `เปิด ${link.dbmNo} ที่การเงิน →` : 'เปิด/สร้าง DBM ที่การเงิน →'}
                      </span>
                    </button>
                  );
                })()}
              {activeContract && (
                <button
                  type="button"
                  onClick={() => {
                    const snap = buildIpcPayload();
                    if (!snap) return;
                    setPrintDoc({
                      ...snap,
                      id: editingId || 'preview',
                      createdAt: editingDoc?.createdAt || new Date().toISOString(),
                      version: editingDoc?.version || 1,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>
                    {isLockedApprovedOrPaid
                      ? 'พิมพ์ใบเบิกงวด A4 (5 ช่องลงนาม)'
                      : 'พิมพ์ฉบับร่าง (เพื่อตรวจสอบ)'}
                  </span>
                </button>
              )}

              {!formDisabled && (
                <>
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg"
                  >
                    <span>บันทึกแบบร่าง</span>
                  </button>
                  {editingId && onRequestIpcRevision && (
                    <button
                      type="button"
                      onClick={() => {
                        setRevisionOrigin('top');
                        setShowRevisionBox((v) =>
                          v && revisionOrigin === 'top' ? false : true
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-300 rounded-lg"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>แจ้งแก้ไข</span>
                    </button>
                  )}
                  {role === 'admin' ? (
                    <button
                      type="button"
                      disabled={!audit.canUnlockPrint}
                      onClick={handleApproveCurrent}
                      title={
                        !audit.canUnlockPrint
                          ? 'กรุณาแก้รายการตรวจสอบ Pre-Print Audit ในส่วนที่ 5 ให้ครบก่อน'
                          : 'ยืนยันตรวจสอบ ปลดล็อกพิมพ์ A4 จริง และเข้าคิวจ่ายเงินทันที'
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-40"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>ยืนยันตรวจสอบ &amp; เข้าคิวจ่ายเงิน</span>
                    </button>
                  ) : (
                    <span className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-900">
                      รอ Admin / ผู้บริหาร ยืนยันตรวจสอบ &amp; เข้าคิวจ่ายเงิน
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          {showRevisionBox && revisionOrigin === 'top' && !formDisabled && editingId && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl space-y-2.5 text-xs">
              <div className="flex items-center gap-2 font-semibold text-rose-900">
                <MessageSquareWarning className="w-4 h-4 text-rose-700 shrink-0" />
                <span>ระบุจุดที่ต้องแก้ไขในใบเบิกงวด {docNo}</span>
              </div>
              <textarea
                rows={2}
                value={revisionReasonInput}
                onChange={(e) => setRevisionReasonInput(e.target.value)}
                placeholder="เช่น ปริมาณงวดไม่ตรงกับเอกสารตรวจรับงาน, ลืมดึงใบหักผู้รับเหมา (DED), หรือข้อมูลบัญชีผู้รับเงินไม่ตรง..."
                className="w-full px-3 py-2 text-xs bg-white border border-rose-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/20"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRevisionBox(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleConfirmRequestRevision}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg"
                >
                  ยืนยันส่งกลับแจ้งแก้ไข
                </button>
              </div>
            </div>
          )}

          {editingDoc?.status === 'REVISION_REQUIRED' && editingDoc.revisionNote && (
            <div className="p-3.5 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-950 flex items-start gap-2.5">
              <MessageSquareWarning className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-semibold">
                  เอกสารนี้ถูกแจ้งให้แก้ไข ({editingDoc.revisionRequestedBy || 'ผู้ตรวจสอบ'}
                  {editingDoc.revisionRequestedAt
                    ? ` · ${formatThaiDate(editingDoc.revisionRequestedAt.slice(0, 10))}`
                    : ''}
                  ):
                </div>
                <div className="text-rose-900 font-medium">{editingDoc.revisionNote}</div>
                <div className="text-[11px] text-rose-700">
                  กรุณาแก้ไขรายการให้เรียบร้อยแล้วกด <strong>&ldquo;บันทึกแบบร่าง&rdquo;</strong> เพื่อส่งกลับรอตรวจสอบอีกครั้ง
                </div>
              </div>
            </div>
          )}

          {isLockedApprovedOrPaid && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 flex items-center gap-2">
              <Lock className="w-4 h-4 text-blue-700 shrink-0" />
              <span>
                ใบเบิกงวดนี้อยู่ในสถานะ <strong>{IPC_STATUS_BADGE[editingDoc!.status].label}</strong>{' '}
                (ล็อกบิล DED, ใบตรวจรับ QC และบัญชีเงินประกันผลงานแล้ว ไม่สามารถแก้ไขตัวเลขย้อนหลังได้)
              </span>
            </div>
          )}

          <div className="space-y-4">
            {/* Sections 1-4: Full-Width Data Entry */}
              {/* 1. Contract & Multi-Payee */}
              <div
                className={`bg-white border rounded-xl overflow-hidden text-xs ${
                  activeCategoryTheme ? activeCategoryTheme.cardBorderCls : 'border-slate-200'
                }`}
              >
                <div
                  className={`px-4 py-2.5 font-semibold flex flex-wrap items-center justify-between gap-2 ${
                    activeCategoryTheme
                      ? activeCategoryTheme.headerBarCls
                      : 'bg-slate-50/70 border-b border-slate-200 text-slate-900'
                  }`}
                >
                  <span>1. เลือกสัญญาผู้รับเหมาช่วง &amp; ข้อมูลผู้รับเงินประจำงวด (Multi-Payee 50 ทวิ)</span>
                  {activeCategoryTheme && (
                    <span className="text-[11px] font-semibold">
                      {activeCategoryTheme.shortLabel}
                    </span>
                  )}
                </div>
                <div className="p-4 space-y-3">

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <label className="font-medium text-slate-700">
                        สัญญาผู้รับเหมาช่วง <span className="text-rose-600">*</span>
                      </label>
                      {!editingDoc && !formDisabled && hiddenSubcontracts.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowAllSubcontracts((v) => !v)}
                          className="text-[11px] font-medium text-blue-700 hover:underline"
                        >
                          {showAllSubcontracts
                            ? 'ซ่อนสัญญาที่ยังไม่มียอดรับ'
                            : `แสดงสัญญาที่ยังไม่มียอด QC ด้วย (+${hiddenSubcontracts.length})`}
                        </button>
                      )}
                    </div>
                    <select
                      disabled={formDisabled || Boolean(editingDoc)}
                      value={subcontractId}
                      onChange={(e) => handleSelectContract(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    >
                      <option value="">
                        {readySubcontracts.length > 0
                          ? `-- เลือกสัญญาที่มียอดพร้อมเบิก (${readySubcontracts.length} สัญญา) --`
                          : showAllSubcontracts
                          ? '-- เลือกสัญญา (ยังไม่มีสัญญามียอด QC อนุมัติ) --'
                          : '-- ยังไม่มีสัญญาที่มียอดตรวจรับ QC หรือประกันค้างคืน --'}
                      </option>
                      {readySubcontracts.map((s) => {
                        const info = subcontractReadinessMap.get(s.id);
                        const tags: string[] = [];
                        if (info && info.approvedCount > 0 && info.approvedWorkTotal > 0.01) {
                          tags.push(
                            `QC พร้อมเบิก ${info.approvedCount} ใบ · ${formatCurrency(
                              info.approvedWorkTotal
                            )} บ.`
                          );
                        }
                        if (info && info.retentionRemaining > 0.01) {
                          tags.push(`มีประกันค้างคืน ${formatCurrency(info.retentionRemaining)} บ.`);
                        }
                        if (s.status === 'CLOSED' && tags.length === 0) {
                          tags.push('ปิดสัญญา');
                        }
                        return (
                          <option key={s.id} value={s.id}>
                            {s.contractNo} · {s.contractor} ({s.title})
                            {tags.length > 0 ? ` [${tags.join(' | ')}]` : ''}
                          </option>
                        );
                      })}
                      {showAllSubcontracts &&
                        !editingDoc &&
                        hiddenSubcontracts.length > 0 && (
                          <optgroup label="สัญญาที่ยังไม่มียอดพร้อมเบิกงวด (ยังไม่มี QC อนุมัติ)">
                            {hiddenSubcontracts.map((s) => {
                              const info = subcontractReadinessMap.get(s.id);
                              const waitTag =
                                info && info.pendingApprovalCount > 0
                                  ? `QC รออนุมัติ ${info.pendingApprovalCount} ใบ`
                                  : info && info.defectCount > 0
                                  ? `ติด Defect ${info.defectCount} ใบ`
                                  : 'ยังไม่มียอดตรวจรับ QC';
                              return (
                                <option key={s.id} value={s.id}>
                                  {s.contractNo} · {s.contractor} ({s.title}) [{waitTag}]
                                </option>
                              );
                            })}
                          </optgroup>
                        )}
                    </select>
                    {!editingDoc && !formDisabled && readySubcontracts.length === 0 && (
                      <p className="mt-1 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                        ขณะนี้ยังไม่มีสัญญาที่มีใบตรวจรับงาน QC อนุมัติหรือเงินประกันค้างคืน (กรุณาอนุมัติใบตรวจรับงานในเมนู{' '}
                        <strong>ตรวจรับงาน (QC)</strong> ก่อนตั้งเบิกงวด)
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">งวดที่เบิก</label>
                      <input
                        type="text"
                        disabled={formDisabled}
                        value={ipcPeriod}
                        onChange={(e) => {
                          invalidatePrintLock();
                          setIpcPeriod(e.target.value);
                        }}
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">วันที่ใบเบิก</label>
                      <input
                        type="date"
                        disabled={formDisabled}
                        value={ipcDate}
                        onChange={(e) => {
                          invalidatePrintLock();
                          setIpcDate(e.target.value);
                        }}
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">ครบกำหนดจ่าย</label>
                      <input
                        type="date"
                        disabled={formDisabled}
                        value={dueDate}
                        onChange={(e) => {
                          invalidatePrintLock();
                          setDueDate(e.target.value);
                        }}
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                      />
                    </div>
                  </div>
                </div>

                {activeContract && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                      <div className="text-[11px] text-slate-700">
                        ผู้รับจ้างหลักตามสัญญา: <strong>{activeContract.contractor}</strong>{' '}
                        <span className="text-slate-500">
                          (ผู้รับเงิน 50 ทวิ ต้องเชื่อมโยงอยู่ใต้สัญญานี้เสมอ — เลือกได้ 1 รายต่อ 1 ใบเบิกงวด)
                        </span>
                      </div>
                      {!formDisabled && onAddContractAuthorizedPayee && (
                        <button
                          type="button"
                          onClick={() => {
                            setQuickPayeeError('');
                            setShowQuickAddPayee((v) => !v);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-md"
                        >
                          <Plus className="w-3 h-3" />
                          <span>เพิ่มผู้รับเงินร่วมใต้สัญญา</span>
                        </button>
                      )}
                    </div>

                    {showQuickAddPayee && !formDisabled && onAddContractAuthorizedPayee && (() => {
                      const matchedExisting = findPartnerByNameOrTaxId(
                        partners,
                        quickPayeeName,
                        quickPayeeTaxId
                      );
                      const existingBank = getPrimaryBankAccount(matchedExisting);
                      const taxChecksumOk =
                        quickPayeeTaxId.length === 13 &&
                        isValidThaiTaxChecksum(quickPayeeTaxId);
                      const accNameForCheck =
                        quickPayeeAccountName.trim() || quickPayeeName.trim();
                      const bankMatchesPayee =
                        !accNameForCheck ||
                        !quickPayeeName.trim() ||
                        doesBankNameMatchPartner(accNameForCheck, quickPayeeName.trim());

                      return (
                        <div className="p-3.5 bg-indigo-50/70 border border-indigo-200 rounded-lg space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="font-semibold text-indigo-950 text-[11.5px]">
                                เพิ่มผู้รับเงินร่วมใต้ &ldquo;{activeContract.contractor}&rdquo; (สัญญา {activeContract.contractNo})
                              </div>
                              <div className="text-[10.5px] text-indigo-800">
                                ระบบจะบันทึกรายชื่อ เลขภาษี บัญชีรับเงิน และหลักฐาน KYC เข้า{' '}
                                <strong>ทะเบียนคู่ค้า &amp; ผู้รับเหมา (กลาง)</strong> ให้อัตโนมัติเพื่อใช้ออก 50 ทวิ
                              </div>
                            </div>
                            {matchedExisting && (
                              <span className="px-2 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-emerald-900 text-[10.5px] font-medium">
                                พบในทะเบียนกลางแล้ว
                                {existingBank
                                  ? ` · ${existingBank.bankName} ${existingBank.accountNo}`
                                  : ' · ยังไม่มีบัญชี'}
                              </span>
                            )}
                          </div>

                          {quickPayeeError && (
                            <div className="p-2 rounded bg-rose-50 border border-rose-200 text-[11px] text-rose-800 font-medium">
                              {quickPayeeError}
                            </div>
                          )}

                          <datalist id="ipcQuickPayeeSuggest">
                            {partners
                              .filter((p) => p.isActive)
                              .map((p) => (
                                <option key={p.id} value={p.name} />
                              ))}
                          </datalist>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                            <div className="sm:col-span-4">
                              <label className="block text-[10.5px] font-medium text-slate-700 mb-0.5">
                                ชื่อผู้รับเงินจริง (ออก 50 ทวิ) *
                              </label>
                              <input
                                type="text"
                                list="ipcQuickPayeeSuggest"
                                value={quickPayeeName}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setQuickPayeeName(val);
                                  const matched = findPartnerByName(partners, val);
                                  if (matched) {
                                    if (matched.taxId) setQuickPayeeTaxId(matched.taxId);
                                    if (matched.address) setQuickPayeeAddress(matched.address);
                                    const pb = getPrimaryBankAccount(matched);
                                    if (pb) {
                                      setQuickPayeeBankName(pb.bankName);
                                      setQuickPayeeBankBranch(pb.bankBranch || '');
                                      setQuickPayeeAccountNo(pb.accountNo);
                                      setQuickPayeeAccountName(pb.accountName);
                                      setQuickPayeeAuthNote(pb.authorizationNote || '');
                                    }
                                    if (matched.taxDocAttachmentDataUrl) {
                                      setQuickPayeeTaxDocUrl(matched.taxDocAttachmentDataUrl);
                                      setQuickPayeeTaxDocName(matched.taxDocAttachmentName);
                                    }
                                    if (matched.bankBookAttachmentDataUrl) {
                                      setQuickPayeeBankBookUrl(matched.bankBookAttachmentDataUrl);
                                      setQuickPayeeBankBookName(matched.bankBookAttachmentName);
                                    }
                                  } else if (!quickPayeeAccountName.trim()) {
                                    setQuickPayeeAccountName(val);
                                  }
                                }}
                                placeholder="พิมพ์ชื่อ หรือเลือกจากทะเบียนคู่ค้า *"
                                className="w-full h-8 px-2.5 border border-indigo-300 rounded bg-white"
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <label className="block text-[10.5px] font-medium text-slate-700 mb-0.5">
                                เลขบัตร ปชช. / ผู้เสียภาษี 13 หลัก *
                              </label>
                              <input
                                type="text"
                                value={quickPayeeTaxId}
                                onChange={(e) => setQuickPayeeTaxId(normalizeTaxIdDigits(e.target.value))}
                                placeholder="เลข 13 หลัก *"
                                className={`w-full h-8 px-2.5 border rounded font-mono bg-white ${
                                  quickPayeeTaxId.length === 13
                                    ? taxChecksumOk
                                      ? 'border-emerald-400'
                                      : 'border-amber-400'
                                    : 'border-indigo-300'
                                }`}
                              />
                              {quickPayeeTaxId.length === 13 && !taxChecksumOk && (
                                <div className="text-[10px] text-amber-800 mt-0.5">
                                  ⚠ Checksum ไม่ตรงมาตรฐานกรมสรรพากร
                                </div>
                              )}
                            </div>
                            <div className="sm:col-span-5">
                              <label className="block text-[10.5px] font-medium text-slate-700 mb-0.5">
                                ความสัมพันธ์ / สิทธิ์รับเงินแทนคู่สัญญาหลัก
                              </label>
                              <input
                                type="text"
                                value={quickPayeeRelNote}
                                onChange={(e) => setQuickPayeeRelNote(e.target.value)}
                                placeholder="เช่น หัวหน้าชุดงาน / ผู้รับมอบอำนาจรับเงินแทน"
                                className="w-full h-8 px-2.5 border border-indigo-300 rounded bg-white"
                              />
                            </div>
                            <div className="sm:col-span-12">
                              <label className="block text-[10.5px] font-medium text-slate-700 mb-0.5">
                                ที่อยู่ตามบัตรประชาชน / ภ.พ.20 (ใช้พิมพ์ 50 ทวิ)
                              </label>
                              <input
                                type="text"
                                value={quickPayeeAddress}
                                onChange={(e) => setQuickPayeeAddress(e.target.value)}
                                placeholder="ที่อยู่ตามบัตรประชาชน / ภ.พ.20"
                                className="w-full h-8 px-2.5 border border-indigo-300 rounded bg-white"
                              />
                            </div>
                          </div>

                          {/* Bank Account + KYC Documents Grid */}
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-2 border-t border-indigo-200/80">
                            <div className="p-2.5 rounded-lg bg-white border border-indigo-200 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-800 inline-flex items-center gap-1 text-[11px]">
                                  <Landmark className="w-3.5 h-3.5 text-blue-700" />
                                  <span>บัญชีรับโอนเงิน (เก็บในทะเบียนคู่ค้ากลาง)</span>
                                </span>
                                {!canEditQuickPayeeBank && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-semibold inline-flex items-center gap-1">
                                    <Lock className="w-2.5 h-2.5" />
                                    <span>เฉพาะ Admin</span>
                                  </span>
                                )}
                              </div>

                              {canEditQuickPayeeBank ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[10px] text-slate-600 mb-0.5">
                                      ธนาคาร
                                    </label>
                                    <select
                                      value={quickPayeeBankName}
                                      onChange={(e) => setQuickPayeeBankName(e.target.value)}
                                      className="w-full h-8 px-2 border border-slate-300 rounded bg-white text-[11px]"
                                    >
                                      {THAI_BANKS.map((bank) => (
                                        <option key={bank} value={bank}>
                                          {bank}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[10px] text-slate-600 mb-0.5">
                                      สาขา (ถ้ามี)
                                    </label>
                                    <input
                                      type="text"
                                      value={quickPayeeBankBranch}
                                      onChange={(e) => setQuickPayeeBankBranch(e.target.value)}
                                      placeholder="เช่น สาขาบุรีรัมย์"
                                      className="w-full h-8 px-2 border border-slate-300 rounded text-[11px]"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] text-slate-600 mb-0.5">
                                      เลขที่บัญชีรับเงิน
                                    </label>
                                    <input
                                      type="text"
                                      value={quickPayeeAccountNo}
                                      onChange={(e) => setQuickPayeeAccountNo(e.target.value)}
                                      placeholder="เช่น 045-8-12994-1"
                                      className="w-full h-8 px-2 border border-slate-300 rounded font-mono text-[11px]"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] text-slate-600 mb-0.5">
                                      ชื่อบัญชีธนาคาร
                                    </label>
                                    <input
                                      type="text"
                                      value={quickPayeeAccountName}
                                      onChange={(e) => setQuickPayeeAccountName(e.target.value)}
                                      placeholder={quickPayeeName.trim() || 'ชื่อเจ้าของบัญชี'}
                                      className="w-full h-8 px-2 border border-slate-300 rounded text-[11px]"
                                    />
                                  </div>
                                  {quickPayeeAccountNo.trim() && !bankMatchesPayee && (
                                    <div className="sm:col-span-2">
                                      <label className="block text-[10px] font-semibold text-amber-800 mb-0.5">
                                        ⚠ ชื่อบัญชีไม่ตรงชื่อผู้รับเงิน — ระบุหมายเหตุมอบอำนาจ
                                      </label>
                                      <input
                                        type="text"
                                        value={quickPayeeAuthNote}
                                        onChange={(e) => setQuickPayeeAuthNote(e.target.value)}
                                        placeholder="เช่น หนังสือมอบอำนาจรับเงินลงวันที่..."
                                        className="w-full h-8 px-2 border border-amber-300 rounded bg-amber-50/40 text-[11px]"
                                      />
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div className="p-2 rounded bg-amber-50/70 border border-amber-200 text-[10.5px] text-amber-950 space-y-1">
                                  <div>
                                    ตามสิทธิ์ระบบ (RBAC) เฉพาะ <strong>ผู้บริหาร (Admin)</strong>{' '}
                                    เท่านั้นที่เพิ่มหรือแก้เลขบัญชีรับโอนและหน้าสมุดบัญชีได้
                                  </div>
                                  <div className="text-amber-800">
                                    • คุณสามารถบันทึกรายชื่อ เลข 13 หลัก ที่อยู่ และแนบสำเนาบัตร ปชช. เข้าระบบกลางไว้ก่อน แล้วแจ้ง Admin เติมเลขบัญชีในเมนู{' '}
                                    <strong>ทะเบียนคู่ค้า &amp; ผู้รับเหมา</strong>
                                  </div>
                                </div>
                              )}
                            </div>

                            <div className="p-2.5 rounded-lg bg-white border border-indigo-200 space-y-2">
                              <div className="font-semibold text-slate-800 text-[11px]">
                                เอกสารยืนยันตัวตน &amp; การรับเงิน (KYC)
                              </div>
                              <CompactDocAttachField
                                label="สำเนาบัตรประชาชน / ภ.พ.20 / หนังสือมอบอำนาจ (ใช้ประกอบ 50 ทวิ)"
                                dataUrl={quickPayeeTaxDocUrl}
                                fileName={quickPayeeTaxDocName}
                                onChange={(url, name) => {
                                  setQuickPayeeTaxDocUrl(url);
                                  setQuickPayeeTaxDocName(name);
                                }}
                              />
                              <CompactDocAttachField
                                label="หน้าสมุดบัญชีธนาคาร (Bookbank) [เฉพาะ Admin]"
                                dataUrl={quickPayeeBankBookUrl}
                                fileName={quickPayeeBankBookName}
                                disabled={!canEditQuickPayeeBank}
                                onChange={(url, name) => {
                                  setQuickPayeeBankBookUrl(url);
                                  setQuickPayeeBankBookName(name);
                                }}
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                resetQuickPayeeForm();
                                setShowQuickAddPayee(false);
                              }}
                              className="px-3 py-1.5 text-[11px] font-medium bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
                            >
                              ยกเลิก
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setQuickPayeeError('');
                                if (!quickPayeeName.trim()) {
                                  setQuickPayeeError('กรุณาระบุชื่อผู้รับเงิน');
                                  return;
                                }
                                if (!isValidThaiTaxId(quickPayeeTaxId)) {
                                  setQuickPayeeError('เลขประจำตัวผู้เสียภาษี/บัตรประชาชนต้องครบ 13 หลัก');
                                  return;
                                }
                                if (
                                  canEditQuickPayeeBank &&
                                  quickPayeeAccountNo.trim() &&
                                  !(quickPayeeAccountName.trim() || quickPayeeName.trim())
                                ) {
                                  setQuickPayeeError('กรุณาระบุชื่อบัญชีธนาคารรับเงิน');
                                  return;
                                }
                                const hasBank =
                                  canEditQuickPayeeBank && Boolean(quickPayeeAccountNo.trim());
                                const added = onAddContractAuthorizedPayee(activeContract.id, {
                                  payeeName: quickPayeeName.trim(),
                                  payeeTaxId: normalizeTaxIdDigits(quickPayeeTaxId),
                                  payeeAddress: quickPayeeAddress.trim() || undefined,
                                  relationshipNote: quickPayeeRelNote.trim() || undefined,
                                  isPrimary: false,
                                  isActive: true,
                                  taxDocAttachmentDataUrl: quickPayeeTaxDocUrl,
                                  taxDocAttachmentName: quickPayeeTaxDocName,
                                  bankAccount: hasBank
                                    ? {
                                        bankName: quickPayeeBankName,
                                        bankBranch: quickPayeeBankBranch.trim() || undefined,
                                        accountNo: quickPayeeAccountNo.trim(),
                                        accountName:
                                          quickPayeeAccountName.trim() || quickPayeeName.trim(),
                                        authorizationNote: quickPayeeAuthNote.trim() || undefined,
                                      }
                                    : undefined,
                                  bankBookAttachmentDataUrl: canEditQuickPayeeBank
                                    ? quickPayeeBankBookUrl
                                    : undefined,
                                  bankBookAttachmentName: canEditQuickPayeeBank
                                    ? quickPayeeBankBookName
                                    : undefined,
                                });
                                if (added) {
                                  handleSelectContractPayee(
                                    added.payeeName,
                                    added.payeeTaxId,
                                    added.payeeAddress || ''
                                  );
                                  resetQuickPayeeForm();
                                  setShowQuickAddPayee(false);
                                }
                              }}
                              className="px-3.5 py-1.5 text-[11px] font-semibold bg-indigo-700 hover:bg-indigo-800 text-white rounded"
                            >
                              บันทึกเข้าสัญญา + ทะเบียนคู่ค้ากลาง &amp; เลือกทันที
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          เลือกผู้รับเงินใต้สัญญานี้ (50 ทวิ) <span className="text-rose-600">*</span>
                        </label>
                        {(() => {
                          const matchedAuth = contractAuthorizedPayees.find((ap) =>
                            isSameTaxPayee(ap.payeeName, ap.payeeTaxId, payeeName, payeeTaxId)
                          );
                          const selectVal = matchedAuth
                            ? `${normalizePartnerKey(matchedAuth.payeeName)}::${normalizeTaxIdDigits(
                                matchedAuth.payeeTaxId
                              )}`
                            : '__UNLINKED__';
                          return (
                            <select
                              disabled={formDisabled}
                              value={selectVal}
                              onChange={(e) => {
                                const chosen = contractAuthorizedPayees.find(
                                  (ap) =>
                                    `${normalizePartnerKey(ap.payeeName)}::${normalizeTaxIdDigits(
                                      ap.payeeTaxId
                                    )}` === e.target.value
                                );
                                if (chosen) {
                                  handleSelectContractPayee(
                                    chosen.payeeName,
                                    chosen.payeeTaxId,
                                    chosen.payeeAddress || ''
                                  );
                                }
                              }}
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white disabled:bg-slate-100 font-medium"
                            >
                              {!matchedAuth && (
                                <option value="__UNLINKED__">
                                  ⚠ {payeeName || '(ยังไม่ระบุ)'} [ยังไม่ผูกใต้สัญญานี้]
                                </option>
                              )}
                              {contractAuthorizedPayees.map((ap) => {
                                const val = `${normalizePartnerKey(ap.payeeName)}::${normalizeTaxIdDigits(
                                  ap.payeeTaxId
                                )}`;
                                return (
                                  <option key={ap.id} value={val}>
                                    {ap.isPrimary ? '[หลัก] ' : '[ร่วม] '}
                                    {ap.payeeName}
                                    {ap.payeeTaxId ? ` · ${ap.payeeTaxId}` : ' · (รอเติม Tax ID)'}
                                  </option>
                                );
                              })}
                            </select>
                          );
                        })()}
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          เลขประจำตัวผู้เสียภาษี 13 หลัก <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          disabled={formDisabled}
                          value={payeeTaxId}
                          onChange={(e) => {
                            invalidatePrintLock();
                            setPayeeTaxId(normalizeTaxIdDigits(e.target.value));
                          }}
                          placeholder="เลข 13 หลัก"
                          className={`w-full px-2.5 py-1.5 border rounded font-mono bg-white disabled:bg-slate-100 ${
                            isValidThaiTaxId(payeeTaxId) ? 'border-emerald-300' : 'border-amber-300'
                          }`}
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          ที่อยู่ผู้รับเงิน (ออก 50 ทวิ)
                        </label>
                        <input
                          type="text"
                          disabled={formDisabled}
                          value={payeeAddress}
                          onChange={(e) => {
                            invalidatePrintLock();
                            setPayeeAddress(e.target.value);
                          }}
                          placeholder="ที่อยู่ตามบัตรประชาชน/ภ.พ.20"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white disabled:bg-slate-100"
                        />
                      </div>
                    </div>

                    <div className="mt-2 pt-2 border-t border-indigo-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5 text-slate-700">
                        {resolvedFormPayee.pndForm && (
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-white border border-slate-300 rounded">
                            แบบยื่น: {resolvedFormPayee.pndForm}
                          </span>
                        )}
                        {resolvedFormPayee.branchDisplay && (
                          <span className="text-[10px] text-slate-600 font-mono">
                            {resolvedFormPayee.branchDisplay}
                          </span>
                        )}
                        {resolvedFormPayee.isVatRegistered !== undefined && (
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-medium rounded border ${
                              resolvedFormPayee.isVatRegistered
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {resolvedFormPayee.isVatRegistered ? 'จด VAT 7%' : 'ไม่จด VAT'}
                          </span>
                        )}
                        {resolvedFormPayee.isSnapshot && (
                          <span className="px-1.5 py-0.5 text-[10px] font-medium rounded border bg-emerald-50 text-emerald-800 border-emerald-200">
                            Snapshot ณ วันจ่าย
                          </span>
                        )}
                      </div>
                      {resolvedFormPayee.bank ? (
                        <div className="text-[11px] font-mono text-blue-900">
                          <span className="font-sans font-semibold text-slate-600">
                            บัญชีรับเงิน ({payeeName || '-'}):
                          </span>{' '}
                          {resolvedFormPayee.bank.bankName}
                          {resolvedFormPayee.bank.bankBranch ? ` ${resolvedFormPayee.bank.bankBranch}` : ''}{' '}
                          · <strong>{resolvedFormPayee.bank.accountNo}</strong> ({resolvedFormPayee.bank.accountName})
                          {!resolvedFormPayee.bank.matchesLegalName && (
                            <span className="ml-1 font-sans text-amber-800 font-semibold">
                              [⚠ {resolvedFormPayee.bank.authorizationNote || 'ชื่อบัญชีต่างจากผู้รับเงิน'}]
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="text-[10.5px] text-amber-800">
                          ℹ ยังไม่พบเลขบัญชีรับเงินของ &ldquo;{payeeName || '-'}&rdquo; ในทะเบียนคู่ค้ากลาง
                        </div>
                      )}
                    </div>
                  </div>
                )}
                </div>
              </div>

              {/* 2. Pull Approved Site Inspections (1.1) & Contract BOQ Control */}
              {activeContract && (
                <div
                  className={`bg-white border rounded-xl overflow-hidden text-xs ${
                    activeCategoryTheme ? activeCategoryTheme.cardBorderCls : 'border-slate-200'
                  }`}
                >
                  <div
                    className={`px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
                      activeCategoryTheme
                        ? activeCategoryTheme.headerBarCls
                        : 'border-b border-slate-200 bg-slate-50/70 text-slate-900'
                    }`}
                  >
                    <span className="font-semibold">
                      2. ดึงใบตรวจรับงาน QC (Phase 2) เข้าส่วน 1.1 ค่างานงวดใหม่
                    </span>
                    <span className="text-[11px] font-medium">
                      {activeCategoryTheme?.shortLabel} ·{' '}
                      {activeContract.vatMode === 'INCL_VAT' ? 'ราคารวม VAT 7%' : 'ไม่มี VAT'}
                    </span>
                  </div>

                  <div className="p-4 space-y-3">
                    {availableInspections.length === 0 ? (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-500 text-center">
                        ยังไม่มีใบตรวจรับงาน QC สถานะ "อนุมัติพร้อมเบิก IPC" สำหรับสัญญานี้ (สามารถใช้เบิกคืนเฉพาะเงินประกัน 1.2 ด้านล่างได้)
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {availableInspections.map((insp) => {
                          const checked = selectedInspIds.has(insp.id);
                          const otherDraftNo = draftIpcByInspectionId.get(insp.id);
                          const totalEst = round2(
                            insp.lines.reduce((s, il) => {
                              const cl = activeContract.lines.find(
                                (x) => x.id === il.subcontractLineId
                              );
                              return s + il.acceptedQty * (cl?.unitPrice || 0);
                            }, 0)
                          );
                          return (
                            <label
                              key={insp.id}
                              className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer ${
                                checked
                                  ? 'bg-blue-50/70 border-blue-300'
                                  : 'bg-white border-slate-200 hover:bg-slate-50'
                              } ${formDisabled ? 'opacity-75 cursor-not-allowed' : ''}`}
                            >
                              <input
                                type="checkbox"
                                disabled={formDisabled}
                                checked={checked}
                                onChange={() => handleToggleInspection(insp)}
                                className="mt-0.5 rounded border-slate-300 text-blue-700"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono font-semibold text-slate-900">
                                    {insp.inspectionNo}
                                  </span>
                                  <span className="font-mono font-semibold text-blue-800">
                                    {formatCurrency(totalEst)}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  วันที่ตรวจ {formatThaiDate(insp.inspectionDate)} ·{' '}
                                  {insp.kmRange || '-'} ({insp.lines.length} รายการ)
                                </div>
                                {otherDraftNo && (
                                  <div className="text-[10px] text-amber-700 font-medium mt-0.5">
                                    หมายเหตุ: ถูกดึงอยู่ในแบบร่าง {otherDraftNo} ด้วย
                                  </div>
                                )}
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {/* Contract BOQ Balance Table */}
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse text-[11px]">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                            <th className="px-3 py-2 font-semibold">รายการตามสัญญา BOQ</th>
                            <th className="px-3 py-2 font-semibold text-right">ตามสัญญา</th>
                            <th className="px-3 py-2 font-semibold text-right">เบิกสะสมเดิม</th>
                            <th className="px-3 py-2 font-semibold text-right">งวดนี้ (1.1)</th>
                            <th className="px-3 py-2 font-semibold text-right">คงเหลือ</th>
                            <th className="px-3 py-2 font-semibold text-right">ราคา/หน่วย</th>
                            <th className="px-3 py-2 font-semibold text-right">ค่างานงวดนี้</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {activeContract.lines.map((cl) => {
                            const usage = lineUsage[cl.id];
                            const currAmt = round2(
                              (usage?.currentIpcQty || 0) * cl.unitPrice
                            );
                            return (
                              <tr
                                key={cl.id}
                                className={usage?.isOverContract ? 'bg-rose-50' : ''}
                              >
                                <td className="px-3 py-2">
                                  <div className="font-medium text-slate-900">
                                    {cl.itemCode ? `[${cl.itemCode}] ` : ''}
                                    {cl.description}
                                  </div>
                                </td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums">
                                  {formatNumber(cl.contractQty)} {cl.unit}
                                </td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500">
                                  {formatNumber(usage?.priorIpcQty || 0)}
                                </td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-blue-800">
                                  {formatNumber(usage?.currentIpcQty || 0)}
                                </td>
                                <td
                                  className={`px-3 py-2 text-right font-mono tabular-nums font-semibold ${
                                    usage?.isOverContract
                                      ? 'text-rose-700'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  {formatNumber(usage?.remainingAfterCurrentQty || 0)}
                                </td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums">
                                  {formatCurrency(cl.unitPrice)}
                                </td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                                  {formatCurrency(currAmt)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* 3. Retention Release 1.2 (Multi-Payee) */}
              {activeContract && (
                <div
                  className={`bg-white border rounded-xl overflow-hidden text-xs ${
                    activeCategoryTheme ? activeCategoryTheme.cardBorderCls : 'border-slate-200'
                  }`}
                >
                  <div
                    className={`px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
                      activeCategoryTheme
                        ? activeCategoryTheme.headerBarCls
                        : 'border-b border-slate-200 bg-slate-50/70 text-slate-900'
                    }`}
                  >
                    <span className="font-semibold">
                      3. ส่วนที่ 1.2 ขอเบิกคืนเงินประกันผลงานสะสม (ไม่หักประกันซ้ำ)
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={formDisabled}
                        checked={isFinalPeriod}
                        onChange={(e) => {
                          invalidatePrintLock();
                          setIsFinalPeriod(e.target.checked);
                          if (!e.target.checked) setRetentionClaims([]);
                        }}
                        className="rounded border-slate-300 text-blue-700"
                      />
                      <span>เปิดโหมดขอคืนเงินประกันผลงาน (งวดส่งมอบงาน/ครบกำหนดประกัน)</span>
                    </label>
                  </div>
                  <div className="p-4 space-y-3">
                    <div className="p-2.5 bg-blue-50/60 border border-blue-200 rounded-lg text-[11px] text-blue-900">
                      <strong>หลักเกณฑ์ภาษีเงินประกันผลงาน (50 ทวิ):</strong> เงินประกันในส่วน <strong>1.1</strong> หักจากยอดก่อน VAT จึงไม่ถูกหัก ณ ที่จ่ายในงวดเดิม และจะมาคำนวณ WHT 3% เมื่อจ่ายคืนในส่วน <strong>1.2</strong> ตรงตัวเจ้าของยอดเดิมเท่านั้น (ห้ามตั้งหักประกันในข้อ 2.1 หลังภาษีแล้วมาเบิกคืนในข้อ 1.2 เพื่อป้องกันการถูกหัก ณ ที่จ่ายซ้ำซ้อน)
                    </div>

                  {!isFinalPeriod && retentionClaims.length === 0 ? (
                    <div className="text-[11px] text-slate-500">
                      ติ๊กเปิดด้านบนเมื่อถึงงวดขอคืนเงินประกันผลงานสะสมจากระบบ Multi-Payee Ledger
                    </div>
                  ) : contractRetentionEntries.filter((r) => getRetentionRemaining(r) > 0)
                      .length === 0 && retentionClaims.length === 0 ? (
                    <div className="text-[11px] text-slate-500">
                      สัญญานี้ยังไม่มีเงินประกันผลงานสะสมคงเหลือให้เบิกคืน
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {contractRetentionEntries
                        .filter(
                          (r) =>
                            getRetentionRemaining(r) > 0 ||
                            retentionClaims.some((c) => c.retentionEntryId === r.id)
                        )
                        .map((entry) => {
                          const rem = getRetentionRemaining(entry);
                          const claim = retentionClaims.find(
                            (c) => c.retentionEntryId === entry.id
                          );
                          const ownerMatches = isSameTaxPayee(
                            entry.payeeName,
                            entry.payeeTaxId,
                            payeeName,
                            payeeTaxId
                          );
                          return (
                            <div
                              key={entry.id}
                              className={`p-2.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                                claim
                                  ? 'bg-emerald-50/60 border-emerald-300'
                                  : ownerMatches
                                  ? 'bg-slate-50 border-slate-200'
                                  : 'bg-amber-50/40 border-amber-200'
                              }`}
                            >
                              <label className="flex items-start gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  disabled={formDisabled || (!ownerMatches && !claim)}
                                  checked={Boolean(claim)}
                                  onChange={() => handleToggleRetentionEntry(entry)}
                                  className="mt-0.5 rounded border-slate-300 text-emerald-700"
                                />
                                <div>
                                  <div className="font-mono font-semibold text-slate-900">
                                    {entry.retentionNo} (จาก {entry.ipcNo} · {entry.ipcPeriod})
                                  </div>
                                  <div className="text-[11px] text-slate-600">
                                    เจ้าของยอด: <strong>{entry.payeeName}</strong> ({entry.payeeTaxId})
                                    {!ownerMatches && (
                                      <span className="ml-1.5 text-rose-700 font-semibold">
                                        [ต้องคืนให้ตรงเจ้าของยอดเดิมเท่านั้น]
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </label>
                              <div className="flex items-center gap-2">
                                {!ownerMatches && !formDisabled && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const matchedAuth = contractAuthorizedPayees.find((ap) =>
                                        isSameTaxPayee(
                                          ap.payeeName,
                                          ap.payeeTaxId,
                                          entry.payeeName,
                                          entry.payeeTaxId
                                        )
                                      );
                                      handleSelectContractPayee(
                                        matchedAuth?.payeeName || entry.payeeName,
                                        matchedAuth?.payeeTaxId || entry.payeeTaxId,
                                        matchedAuth?.payeeAddress || ''
                                      );
                                    }}
                                    className="px-2 py-1 text-[10.5px] font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded"
                                  >
                                    สลับผู้รับเงินเป็น {entry.payeeName}
                                  </button>
                                )}
                                <span className="text-[11px] text-slate-500 font-mono">
                                  คงเหลือ {formatCurrency(rem)}
                                </span>
                                {claim && (
                                  <input
                                    type="number"
                                    step="0.01"
                                    max={rem}
                                    disabled={formDisabled}
                                    value={claim.claimAmount}
                                    onChange={(e) =>
                                      handleUpdateRetentionClaimAmount(
                                        entry.id,
                                        e.target.value
                                      )
                                    }
                                    className="w-28 px-2 py-1 border border-emerald-300 rounded font-mono text-right bg-white"
                                  />
                                )}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  )}
                  </div>
                </div>
              )}

              {/* 4. Deductions (2.1 Contract + 2.2 DED) */}
              {activeContract && (
                <div
                  className={`bg-white border rounded-xl overflow-hidden text-xs ${
                    activeCategoryTheme ? activeCategoryTheme.cardBorderCls : 'border-slate-200'
                  }`}
                >
                  <div
                    className={`px-4 py-2.5 font-semibold flex flex-wrap items-center justify-between gap-2 ${
                      activeCategoryTheme
                        ? activeCategoryTheme.headerBarCls
                        : 'border-b border-slate-200 bg-slate-50/70 text-slate-900'
                    }`}
                  >
                    <span>4. รายการหักหลังคำนวณภาษี (ไม่นำ DED ลดฐานภาษี 50 ทวิ)</span>
                    <span className="font-mono text-[11px]">
                      DED ที่เลือก: -{formatCurrency(deductMaterialTotal, true)}
                    </span>
                  </div>
                  <div className="p-4 space-y-4">

                  {/* 2.1 */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-slate-900">
                          2.1 รายการหักตามสัญญาและข้อตกลง
                        </span>
                        <span className="ml-2 text-[11px] text-slate-500">
                          (เพิ่มได้ไม่จำกัดรายการ ทั้งจากสัญญา, จากใบหัก DED หรือเฉพาะงวดนี้)
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {!formDisabled && (
                          <button
                            type="button"
                            onClick={() => {
                              invalidatePrintLock();
                              setContractDeductionItems((prev) => [
                                ...prev,
                                {
                                  id: `ipc-ded-${Date.now()}-${prev.length + 1}`,
                                  category: 'other',
                                  description: '',
                                  amount: 0,
                                },
                              ]);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-950 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-md"
                          >
                            <Plus className="w-3 h-3" />
                            <span>เพิ่มรายการ 2.1</span>
                          </button>
                        )}
                        <span className="font-mono text-[11px] font-semibold text-rose-700">
                          รวม -{formatCurrency(calc.totalDeductContract, true)}
                        </span>
                      </div>
                    </div>
                    {effectiveContractDeductionItems.length > 0 ? (
                      <div className="space-y-2">
                        {effectiveContractDeductionItems.map((item) => {
                          const isFromDed = Boolean(item.sourceDedDocId);
                          const isFromRule = Boolean(item.contractRuleId);
                          const isAdhoc = !isFromDed && !isFromRule;
                          return (
                            <div
                              key={item.id}
                              className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_180px_170px_auto] gap-2.5 items-end rounded-lg border border-slate-200 bg-slate-50/60 p-3"
                            >
                              {isAdhoc && !formDisabled ? (
                                <div className="space-y-1">
                                  <label className="block text-[10px] font-medium text-slate-600">
                                    รายการหักเฉพาะงวดนี้
                                  </label>
                                  <input
                                    type="text"
                                    value={item.description}
                                    onChange={(e) => {
                                      invalidatePrintLock();
                                      setContractDeductionItems((prev) =>
                                        prev.map((current) =>
                                          current.id === item.id
                                            ? { ...current, description: e.target.value }
                                            : current
                                        )
                                      );
                                    }}
                                    placeholder="เช่น ค่าไฟหน้างาน / ค่าปรับล่าช้า / ค่าซ่อมแซม"
                                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                                  />
                                  <input
                                    type="text"
                                    value={item.contractClause || ''}
                                    onChange={(e) => {
                                      invalidatePrintLock();
                                      setContractDeductionItems((prev) =>
                                        prev.map((current) =>
                                          current.id === item.id
                                            ? { ...current, contractClause: e.target.value }
                                            : current
                                        )
                                      );
                                    }}
                                    placeholder="อ้างอิงข้อสัญญา / หมายเหตุ (ถ้ามี)"
                                    className="w-full px-2.5 py-1 border border-slate-200 rounded-md bg-white text-[10px]"
                                  />
                                </div>
                              ) : (
                                <div>
                                  <div className="font-medium text-slate-900">
                                    {item.description}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    {item.sourceDedDocNo
                                      ? `ดึงจากใบหักผู้รับเหมา ${item.sourceDedDocNo}`
                                      : item.contractClause
                                      ? `อ้างอิง ${item.contractClause}`
                                      : isFromRule
                                      ? `รายการจากสัญญา ${activeContract.contractNo}`
                                      : 'รายการหักเฉพาะงวดนี้'}
                                  </div>
                                </div>
                              )}

                              <div>
                                {isAdhoc && !formDisabled ? (
                                  <>
                                    <label className="block text-[10px] font-medium text-slate-600 mb-1">
                                      ประเภท
                                    </label>
                                    <select
                                      value={item.category}
                                      onChange={(e) => {
                                        invalidatePrintLock();
                                        setContractDeductionItems((prev) =>
                                          prev.map((current) =>
                                            current.id === item.id
                                              ? {
                                                  ...current,
                                                  category: e.target
                                                    .value as SubcontractDeductionCategory,
                                                }
                                              : current
                                          )
                                        );
                                      }}
                                      className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                                    >
                                      <option value="other">ค่าใช้จ่าย / ค่าปรับ / อื่นๆ</option>
                                      <option value="advance">เงินเบิกล่วงหน้า</option>
                                      <option value="reserve">เงินสำรอง / ประกันเพิ่ม</option>
                                    </select>
                                  </>
                                ) : (
                                  <div className="text-[10px] text-slate-600 pb-2">
                                    {item.category === 'reserve'
                                      ? 'เงินสำรอง / ประกันเพิ่ม'
                                      : item.category === 'advance'
                                      ? 'เงินเบิกล่วงหน้า'
                                      : 'ค่าใช้จ่าย / ค่าปรับ / อื่นๆ'}
                                  </div>
                                )}
                              </div>

                              <div>
                                <div className="flex items-center justify-between gap-2 mb-1">
                                  <label
                                    htmlFor={`ipc-deduction-${item.id}`}
                                    className="text-[10px] font-medium text-slate-700"
                                  >
                                    ยอดหักงวดนี้ (บาท)
                                  </label>
                                  {!formDisabled &&
                                    !isFromDed &&
                                    item.category === 'advance' &&
                                    (activeContract.advancePct || 0) > 0 &&
                                    calc.workTotal > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          invalidatePrintLock();
                                          setContractDeductionItems((prev) =>
                                            prev.map((current) =>
                                              current.id === item.id
                                                ? {
                                                    ...current,
                                                    amount: round2(
                                                      calc.workTotal *
                                                        ((activeContract.advancePct || 0) / 100)
                                                    ),
                                                  }
                                                : current
                                            )
                                          );
                                        }}
                                        className="text-[10px] text-blue-700 hover:underline"
                                      >
                                        {activeContract.advancePct}% ของงาน
                                      </button>
                                    )}
                                </div>
                                <input
                                  id={`ipc-deduction-${item.id}`}
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  disabled={formDisabled || isFromDed}
                                  value={item.amount}
                                  onChange={(e) => {
                                    invalidatePrintLock();
                                    setContractDeductionItems((prev) =>
                                      prev.map((current) =>
                                        current.id === item.id
                                          ? { ...current, amount: Number(e.target.value || 0) }
                                          : current
                                      )
                                    );
                                  }}
                                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono text-right bg-white disabled:bg-slate-100"
                                />
                              </div>

                              {!formDisabled && !isFromDed ? (
                                <button
                                  type="button"
                                  title="ลบรายการนี้ออกจากงวด"
                                  aria-label="ลบรายการหัก 2.1"
                                  onClick={() => {
                                    invalidatePrintLock();
                                    setContractDeductionItems((prev) =>
                                      prev.filter((current) => current.id !== item.id)
                                    );
                                  }}
                                  className="h-8 w-8 inline-flex items-center justify-center text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <div className="w-8" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                        <span>
                          ยังไม่มีรายการหัก 2.1 ในงวดนี้ — กด &quot;เพิ่มรายการ 2.1&quot; เพื่อบันทึกค่าไฟ ค่าปรับ หรือรายการตามสัญญาได้ทันที
                        </span>
                        {!formDisabled && (
                          <button
                            type="button"
                            onClick={() => {
                              invalidatePrintLock();
                              setContractDeductionItems((prev) => [
                                ...prev,
                                {
                                  id: `ipc-ded-${Date.now()}-${prev.length + 1}`,
                                  category: 'other',
                                  description: '',
                                  amount: 0,
                                },
                              ]);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-950 bg-white hover:bg-amber-50 border border-amber-300 rounded-md"
                          >
                            <Plus className="w-3 h-3" />
                            <span>เพิ่มรายการเฉพาะงวดนี้</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 2.2 DED Picker (Hybrid: Pull Existing DEDs + Quick Create/Edit Inline) */}
                  <div className="space-y-2.5 border-t border-slate-200 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        2.2 ดึงใบหักวัสดุผู้รับเหมา (DED) ของ "{activeContract.contractor}"
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {!formDisabled && onSaveDeductDoc && pendingDedSourceCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setQuickDedModal({ open: true, editingDoc: null })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-md shadow-2xs"
                          >
                            <Plus className="w-3 h-3" />
                            <span>
                              สร้างใบ DED จาก DO ค้าง ({pendingDedSourceCount})
                            </span>
                          </button>
                        )}
                        <span className="font-mono font-semibold text-rose-700">
                          ยอดรวม DED ที่เลือก: -{formatCurrency(deductMaterialTotal, true)}
                        </span>
                      </div>
                    </div>

                    {!formDisabled && pendingDedSourceCount > 0 && (
                      <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg flex flex-wrap items-center justify-between gap-2.5">
                        <div className="space-y-0.5 text-[11px] text-sky-950">
                          <div className="font-semibold flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                            <span>
                              พบรายการรับของ/เบิกคลังที่ยังไม่ได้ออกใบ DED อีก{' '}
                              {pendingDedSources.pendingDos.length > 0
                                ? `${pendingDedSources.pendingDos.length} DO`
                                : ''}
                              {pendingDedSources.pendingDos.length > 0 &&
                              pendingDedSources.pendingIssues.length > 0
                                ? ' + '
                                : ''}
                              {pendingDedSources.pendingIssues.length > 0
                                ? `${pendingDedSources.pendingIssues.length} คลัง`
                                : ''}{' '}
                              (รวม {formatCurrency(pendingDedSources.pendingTotal, true)})
                            </span>
                          </div>
                          <p className="text-sky-800">
                            สามารถกดสร้างใบ DED แยกเลือกบางบิลได้ทันทีในหน้านี้ หรือติ๊กยืนยันยกยอดไปหักงวดถัดไปด้านล่าง
                          </p>
                        </div>
                        {onSaveDeductDoc && (
                          <button
                            type="button"
                            onClick={() => setQuickDedModal({ open: true, editingDoc: null })}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-sky-900 bg-white hover:bg-sky-100 border border-sky-300 rounded-lg shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5 text-rose-700" />
                            <span>สร้างใบ DED &amp; ดึงเข้างวดนี้</span>
                          </button>
                        )}
                      </div>
                    )}

                    {(() => {
                      const unverifiedDeds = contractorDeds.filter(
                        (d) => !d.settledByIpcNo && !isDedDocVerified(d)
                      );
                      if (unverifiedDeds.length === 0) return null;
                      return (
                        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-950 flex items-center gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          <span>
                            พบใบหักร่างจากหน้างานที่รอ Office ตรวจยืนยันยอด{' '}
                            <strong>{unverifiedDeds.length} ใบ</strong> (
                            {unverifiedDeds.map((d) => d.docNo).join(', ')}) — ต้องกดยืนยันยอดในเมนู{' '}
                            <strong>หักผู้รับเหมา (DED)</strong> ก่อนจึงจะดึงหักในใบเบิกงวดได้
                          </span>
                        </div>
                      );
                    })()}

                    {contractorDeds.length === 0 ? (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-500 text-center">
                        {pendingDedSourceCount > 0
                          ? 'ยังไม่มีเอกสารใบหักวัสดุ (DED) ที่สร้างไว้ — กดปุ่ม "สร้างใบ DED" ด้านบนเพื่อเลือกรายการ DO/เบิกคลังมาตัดในงวดนี้ได้เลย'
                          : 'ไม่มีเอกสารใบหักวัสดุ (DED) และไม่มีรายการรับของค้างหักของผู้รับเหมารายนี้'}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {contractorDeds.map((d) => {
                          const settledOther =
                            Boolean(d.settledByIpcNo) && d.settledByIpcNo !== docNo;
                          const notVerified = !isDedDocVerified(d);
                          const dedStatusMeta = getDedDocStatusMeta(d.status);
                          const payeeMatches = doesDedMatchPayee(d, payeeName, payeeTaxId);
                          const checked = selectedDedIds.has(d.id);
                          const checkboxLocked =
                            settledOther ||
                            (notVerified && !checked) ||
                            (!payeeMatches && !checked);
                          const otherDraftNo = draftIpcByDedId.get(d.id);
                          const canInlineEdit =
                            !formDisabled &&
                            Boolean(onSaveDeductDoc) &&
                            !d.settledByIpcNo &&
                            !isDedDocVerified(d);
                          return (
                            <label
                              key={d.id}
                              className={`flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border ${
                                checkboxLocked
                                  ? 'bg-slate-100 border-slate-200 opacity-65 cursor-not-allowed'
                                  : checked
                                  ? 'bg-rose-50/60 border-rose-300 cursor-pointer'
                                  : 'bg-white border-slate-200 hover:bg-slate-50 cursor-pointer'
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  disabled={formDisabled || checkboxLocked}
                                  checked={checked}
                                  onChange={() => {
                                    if (formDisabled || checkboxLocked) return;
                                    invalidatePrintLock();
                                    const next = new Set(selectedDedIds);
                                    if (next.has(d.id)) next.delete(d.id);
                                    else next.add(d.id);
                                    setSelectedDedIds(next);
                                  }}
                                  className="rounded border-slate-300 text-rose-700"
                                />
                                <div>
                                  <div className="font-mono font-semibold text-slate-900">
                                    {d.docNo} · {d.deductPeriod}
                                    {notVerified && (
                                      <span
                                        className={`ml-2 px-1.5 py-0.5 text-[10px] rounded border font-sans ${dedStatusMeta.cls}`}
                                      >
                                        {dedStatusMeta.label}
                                      </span>
                                    )}
                                    {d.targetPayeeName && (
                                      <span
                                        className={`ml-2 px-1.5 py-0.5 text-[10px] rounded font-sans ${
                                          payeeMatches
                                            ? 'bg-indigo-100 text-indigo-900'
                                            : 'bg-rose-100 text-rose-800'
                                        }`}
                                      >
                                        {payeeMatches
                                          ? `เฉพาะ: ${d.targetPayeeName}`
                                          : `ระบุหัก: ${d.targetPayeeName} (คนละผู้รับเงิน)`}
                                      </span>
                                    )}
                                    {settledOther && (
                                      <span className="ml-2 px-1.5 py-0.5 text-[10px] bg-slate-200 text-slate-700 rounded font-sans">
                                        ปิดยอดแล้วใน {d.settledByIpcNo}
                                      </span>
                                    )}
                                    {!settledOther && otherDraftNo && (
                                      <span className="ml-2 px-1.5 py-0.5 text-[10px] bg-amber-100 text-amber-800 rounded font-sans">
                                        อยู่ในแบบร่าง {otherDraftNo}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    วันที่ตัดหัก {formatThaiDate(d.deductDate)} ·{' '}
                                    {d.deliveryOrderIds.length} DO
                                    {(d.materialIssueIds || []).length > 0
                                      ? ` + ${d.materialIssueIds!.length} คลัง`
                                      : ''}
                                  </div>
                                </div>
                              </div>
                              <div
                                className="flex items-center gap-2"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {canInlineEdit && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setQuickDedModal({ open: true, editingDoc: d })
                                    }
                                    title="เลือก/ถอดรายการ DO หรือปรับยอดหักตกลงของใบ DED นี้"
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded"
                                  >
                                    <Pencil className="w-2.5 h-2.5" />
                                    <span>แก้ DO/ยอด</span>
                                  </button>
                                )}
                                <div className="font-mono font-semibold text-rose-800 tabular-nums">
                                  -{formatCurrency(d.agreedTotal, true)}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {(audit.unpulledPendingDeds.length > 0 || pendingDedSourceCount > 0) && (
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-1.5">
                        <div className="font-semibold text-amber-950 flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                          <span>
                            {audit.unpulledPendingDeds.length > 0 && pendingDedSourceCount > 0
                              ? `พบใบ DED ค้างหัก ${audit.unpulledPendingDeds.length} ใบ (${audit.unpulledPendingDeds.map((d) => d.docNo).join(', ')}) และ DO/เบิกคลังยังไม่ออก DED อีก ${pendingDedSourceCount} รายการ`
                              : audit.unpulledPendingDeds.length > 0
                              ? `พบใบ DED ของ "${activeContract.contractor}" ที่ยังค้างหักอยู่ ${audit.unpulledPendingDeds.length} ใบ (${audit.unpulledPendingDeds.map((d) => d.docNo).join(', ')})`
                              : `ยังมี DO/เบิกคลังของ "${activeContract.contractor}" รอออกใบ DED อีก ${pendingDedSourceCount} รายการ (${formatCurrency(pendingDedSources.pendingTotal, true)})`}
                          </span>
                        </div>
                        <label className="inline-flex items-center gap-2 text-[11px] font-medium text-amber-900 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={formDisabled}
                            checked={acknowledgedPendingDeds}
                            onChange={(e) => {
                              invalidatePrintLock();
                              setAcknowledgedPendingDeds(e.target.checked);
                            }}
                            className="rounded border-amber-400 text-amber-700"
                          />
                          <span>
                            ยืนยันรับทราบยอดค้างหักข้างต้น (ตั้งใจยกยอดที่เหลือไปหักในงวดถัดไป)
                          </span>
                        </label>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">หมายเหตุใบเบิกงวด</label>
                    <input
                      type="text"
                      disabled={formDisabled}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="ระบุหมายเหตุการเบิกจ่าย (ถ้ามี)"
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                    />
                  </div>
                  </div>
                </div>
              )}

              {/* 5. Unified IPC Review Package: Attachments + Tax Summary + Bank + Pre-Print Audit */}
              {(editingDoc || activeContract) && (
                <div
                  id="ipc-packet-section"
                  className={`bg-white border rounded-xl text-xs scroll-mt-4 ${
                    activeCategoryTheme ? activeCategoryTheme.cardBorderCls : 'border-slate-200'
                  }`}
                >
                  <div
                    className={`px-4 py-2.5 rounded-t-[11px] font-semibold flex flex-wrap items-center justify-between gap-2 ${
                      activeCategoryTheme
                        ? activeCategoryTheme.headerBarCls
                        : 'border-b border-slate-200 bg-slate-50/70 text-slate-900'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>
                        5. สรุปยอดคำนวณ (มาตรฐานสรรพากร), ชุดเอกสารแนบ &amp; ตรวจสอบก่อนพิมพ์ ({docNo}) — QC{' '}
                        {packetInspectionDetails.length} ฉบับ · DED {savedAttachedDedDetails.length} ใบ
                      </span>
                    </span>
                    <div className="flex items-center gap-2">
                      {editingDoc && (
                        <span className="font-mono text-[11px]">
                          <DocRefBadge kind="ipc" docNo={editingDoc.docNo} docId={editingDoc.id} />
                        </span>
                      )}
                      {activeContract && (
                        <button
                          type="button"
                          onClick={() => {
                            const snap = buildIpcPayload();
                            if (!snap) return;
                            setPrintDoc({
                              ...snap,
                              id: editingId || 'preview',
                              createdAt: editingDoc?.createdAt || new Date().toISOString(),
                              version: editingDoc?.version || 1,
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-900 bg-white border border-slate-300 hover:bg-slate-100 rounded-md shadow-2xs"
                        >
                          <Printer className="w-3 h-3" />
                          <span>
                            {isLockedApprovedOrPaid
                              ? 'พิมพ์ทั้งชุด (IPC + เอกสารแนบ)'
                              : 'พิมพ์ฉบับร่างทั้งชุด'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    {/* Left Inside Section 5: Payee/Bank/Attachments + QC + DED */}
                    <div className="lg:col-span-7 space-y-4">
                      {/* ก. Payee (50 ทวิ), Bank Account & Hover-Preview Evidence Strip */}
                      <div className="border border-slate-200 rounded-xl bg-slate-50/40 overflow-hidden">
                        <div className="px-3.5 py-2 bg-slate-100/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                            <Landmark className="w-3.5 h-3.5 text-blue-700" />
                            <span>ก. ผู้รับเงิน (50 ทวิ), บัญชีรับโอน &amp; เอกสารหลักฐานประกอบ</span>
                          </span>
                          <div className="flex flex-wrap items-center gap-1">
                            {resolvedFormPayee.pndForm && (
                              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-300 text-[10px] font-semibold text-slate-700">
                                {resolvedFormPayee.pndForm}
                              </span>
                            )}
                            {editingDoc?.paymentMethod && (
                              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-300 text-[10px] font-medium text-slate-700">
                                {editingDoc.paymentMethod === 'TRANSFER'
                                  ? 'โอนเงิน'
                                  : editingDoc.paymentMethod === 'AVAL'
                                  ? 'ตั๋วอาวัล'
                                  : 'เช็ค'}
                              </span>
                            )}
                            {resolvedFormPayee.isSnapshot && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-medium text-emerald-800">
                                Snapshot ณ วันจ่าย
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="p-3 bg-white space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {/* Legal Payee (50 ทวิ) */}
                            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1 text-[11px]">
                              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                คู่ค้าผู้รับเงินตามกฎหมาย (50 ทวิ)
                              </div>
                              <div className="font-semibold text-slate-900 text-xs">
                                {payeeName || '- ยังไม่ระบุผู้รับเงิน -'}
                              </div>
                              <div className="text-[10.5px] font-mono text-slate-600 flex flex-wrap gap-x-2">
                                <span>Tax ID: {resolvedFormPayee.taxId || '-'}</span>
                                {resolvedFormPayee.branchDisplay && (
                                  <span>· {resolvedFormPayee.branchDisplay}</span>
                                )}
                              </div>
                              {(payeeAddress || resolvedFormPayee.matchedPartner?.address) && (
                                <div className="text-[10.5px] text-slate-500 line-clamp-2">
                                  {payeeAddress || resolvedFormPayee.matchedPartner?.address}
                                </div>
                              )}
                            </div>

                            {/* Receiving Bank Account */}
                            <div className="p-2.5 rounded-lg bg-blue-50/40 border border-blue-200/80 space-y-1 text-[11px]">
                              <div className="text-[10px] font-semibold uppercase tracking-wide text-blue-800">
                                บัญชีธนาคารรับโอน (จากทะเบียนคู่ค้ากลาง)
                              </div>
                              {resolvedFormPayee.bank ? (
                                <>
                                  <div className="text-blue-950 font-medium">
                                    {resolvedFormPayee.bank.bankName}
                                    {resolvedFormPayee.bank.bankBranch
                                      ? ` (${resolvedFormPayee.bank.bankBranch})`
                                      : ''}
                                  </div>
                                  <div className="font-mono font-bold text-blue-900 text-xs tabular-nums">
                                    {resolvedFormPayee.bank.accountNo}
                                  </div>
                                  <div className="text-slate-700">
                                    ชื่อบัญชี: {resolvedFormPayee.bank.accountName}
                                  </div>
                                  {!resolvedFormPayee.bank.matchesLegalName && (
                                    <div className="mt-1 px-2 py-1 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[10.5px] flex items-start gap-1">
                                      <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                                      <span>
                                        ชื่อบัญชีต่างจากผู้รับเงินตามกฎหมาย
                                        {resolvedFormPayee.bank.authorizationNote
                                          ? ` (${resolvedFormPayee.bank.authorizationNote})`
                                          : ' — โปรดตรวจหนังสือมอบอำนาจ'}
                                      </span>
                                    </div>
                                  )}
                                </>
                              ) : (
                                <div className="text-amber-800 flex items-start gap-1 text-[10.5px] pt-0.5">
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                                  <span>
                                    ยังไม่พบบัญชีรับโอนในทะเบียนคู่ค้ากลาง (หากจ่ายโดยการโอน กรุณาเพิ่มบัญชีและ Bookbank ก่อนชำระเงิน)
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Compact Hover-Preview Attachment Strip */}
                          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2 text-[11px]">
                            <span className="text-slate-500 font-medium mr-1">
                              เอกสารแนบ (ชี้เพื่อดูภาพ / คลิกขยาย):
                            </span>

                            {resolvedFormPayee.taxDocUrl ? (
                              <button
                                type="button"
                                onMouseEnter={(e) =>
                                  showEvidenceHover(
                                    {
                                      title: `เอกสารภาษี / บัตร ปชช. / ภ.พ.20`,
                                      subtitle: payeeName || resolvedFormPayee.taxDocName,
                                      dataUrl: resolvedFormPayee.taxDocUrl,
                                    },
                                    e.currentTarget
                                  )
                                }
                                onMouseLeave={() => setHoverEvidence(null)}
                                onClick={() => {
                                  setHoverEvidence(null);
                                  setZoomEvidenceModal({
                                    title: `เอกสารภาษี (บัตร ปชช. / ภ.พ.20) — ${payeeName || '-'}`,
                                    subtitle: resolvedFormPayee.taxDocName,
                                    dataUrl: resolvedFormPayee.taxDocUrl!,
                                    fileName: resolvedFormPayee.taxDocName,
                                  });
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 font-medium transition-colors"
                              >
                                <FileImage className="w-3 h-3 text-emerald-700" />
                                <span>✓ บัตร/ภ.พ.20</span>
                              </button>
                            ) : (
                              <span className="inline-flex items-center px-2 py-1 rounded-md bg-amber-50/70 border border-amber-200/80 text-amber-800">
                                • ไม่มีบัตร/ภ.พ.20
                              </span>
                            )}

                            {resolvedFormPayee.bankBookUrl ? (
                              <button
                                type="button"
                                onMouseEnter={(e) =>
                                  showEvidenceHover(
                                    {
                                      title: 'หน้าสมุดบัญชีรับโอน (Bookbank)',
                                      subtitle: resolvedFormPayee.bank
                                        ? `${resolvedFormPayee.bank.bankName} ${resolvedFormPayee.bank.accountNo}`
                                        : payeeName,
                                      dataUrl: resolvedFormPayee.bankBookUrl,
                                    },
                                    e.currentTarget
                                  )
                                }
                                onMouseLeave={() => setHoverEvidence(null)}
                                onClick={() => {
                                  setHoverEvidence(null);
                                  setZoomEvidenceModal({
                                    title: `หน้าสมุดบัญชี (Bookbank) — ${payeeName || '-'}`,
                                    subtitle: resolvedFormPayee.bank
                                      ? `${resolvedFormPayee.bank.bankName} ${resolvedFormPayee.bank.accountNo}`
                                      : resolvedFormPayee.bankBookName,
                                    dataUrl: resolvedFormPayee.bankBookUrl!,
                                    fileName: resolvedFormPayee.bankBookName,
                                  });
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-900 font-medium transition-colors"
                              >
                                <FileImage className="w-3 h-3 text-blue-700" />
                                <span>✓ หน้า Bookbank</span>
                              </button>
                            ) : (
                              <span className="inline-flex items-center px-2 py-1 rounded-md bg-amber-50/70 border border-amber-200/80 text-amber-800">
                                • ไม่มี Bookbank
                              </span>
                            )}

                            {activeContract?.attachmentDataUrl && (
                              <button
                                type="button"
                                onMouseEnter={(e) =>
                                  showEvidenceHover(
                                    {
                                      title: `สำเนาสแกนสัญญา ${activeContract.contractNo}`,
                                      subtitle: activeContract.attachmentName || activeContract.contractor,
                                      dataUrl: activeContract.attachmentDataUrl,
                                    },
                                    e.currentTarget
                                  )
                                }
                                onMouseLeave={() => setHoverEvidence(null)}
                                onClick={() => {
                                  setHoverEvidence(null);
                                  setZoomEvidenceModal({
                                    title: `สำเนาสแกนสัญญา — ${activeContract.contractNo}`,
                                    subtitle: activeContract.contractor,
                                    dataUrl: activeContract.attachmentDataUrl!,
                                    fileName: activeContract.attachmentName,
                                  });
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-medium transition-colors"
                              >
                                <FileImage className="w-3 h-3 text-slate-600" />
                                <span>✓ สำเนาสัญญา ({activeContract.contractNo})</span>
                              </button>
                            )}

                            {editingDoc?.paymentAttachmentDataUrl && (
                              <button
                                type="button"
                                onMouseEnter={(e) =>
                                  showEvidenceHover(
                                    {
                                      title: `สลิปจ่ายเงิน (${editingDoc.docNo})`,
                                      subtitle: editingDoc.paidDate
                                        ? `จ่ายเมื่อ ${formatThaiDate(editingDoc.paidDate)}`
                                        : editingDoc.rrNo || editingDoc.paymentAttachmentName,
                                      dataUrl: editingDoc.paymentAttachmentDataUrl,
                                    },
                                    e.currentTarget
                                  )
                                }
                                onMouseLeave={() => setHoverEvidence(null)}
                                onClick={() => {
                                  setHoverEvidence(null);
                                  docAttCtx?.openViewer('ipc', editingDoc.docNo, editingDoc.id);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 font-semibold transition-colors"
                              >
                                <FileImage className="w-3 h-3 text-emerald-700" />
                                <span>
                                  ✓ สลิปโอน{editingDoc.rrNo ? ` (${editingDoc.rrNo})` : ''}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                    {/* ข. Linked Site Inspections (QC) */}
                    <div className="space-y-2 border-t border-slate-200 pt-3">
                      <div className="font-semibold text-slate-900 flex items-center justify-between">
                        <span>ข. ใบตรวจรับผลงานหน้างาน QC ที่เชื่อมโยง ({packetInspectionDetails.length} ฉบับ)</span>
                        <span className="text-[11px] text-slate-500">
                          พิมพ์ต่อเป็นเอกสารแนบชุดที่ 1 อัตโนมัติ
                        </span>
                      </div>
                      {packetInspectionDetails.length === 0 ? (
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-center text-slate-500">
                          ยังไม่มีใบตรวจรับผลงาน QC แนบในงวดนี้
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {packetInspectionDetails.map((insp) => {
                            const inspVal = round2(
                              insp.lines.reduce((s, il) => {
                                const cl = activeContract?.lines.find(
                                  (x) => x.id === il.subcontractLineId
                                );
                                return s + il.acceptedQty * (cl?.unitPrice || 0);
                              }, 0)
                            );
                            return (
                              <div
                                key={insp.id}
                                className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50/40"
                              >
                                <div className="px-3 py-2 bg-slate-100/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono font-bold text-slate-900">
                                      {insp.inspectionNo}
                                    </span>
                                    <span className="text-[11px] text-slate-600">
                                      วันที่ตรวจ {formatThaiDate(insp.inspectionDate)} ·{' '}
                                      {insp.kmRange || '-'}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[10px] font-semibold">
                                      ผู้ตรวจ: {insp.inspectorName || '-'}
                                      {insp.approvedBy ? ` · อนุมัติ: ${insp.approvedBy}` : ''}
                                    </span>
                                  </div>
                                  <span className="font-mono font-bold text-slate-900">
                                    {formatCurrency(inspVal, true)}
                                  </span>
                                </div>
                                <div className="p-2.5 bg-white space-y-2">
                                  <div className="flex flex-wrap gap-1.5">
                                    {insp.checklist.map((chk) => (
                                      <span
                                        key={chk.id}
                                        className={`px-2 py-0.5 rounded border text-[10.5px] ${
                                          chk.passed
                                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                            : 'bg-rose-50 border-rose-200 text-rose-800'
                                        }`}
                                      >
                                        {chk.passed ? '✓' : '✗'} {chk.label}
                                      </span>
                                    ))}
                                  </div>
                                  <div className="overflow-x-auto border border-slate-200 rounded">
                                    <table className="w-full text-left border-collapse text-[11px]">
                                      <thead>
                                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                          <th className="px-2.5 py-1 font-semibold">รายการผลงาน</th>
                                          <th className="px-2.5 py-1 font-semibold text-right">ปริมาณตรวจรับ</th>
                                          <th className="px-2.5 py-1 font-semibold text-right">มูลค่า (บาท)</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-200">
                                        {insp.lines.map((il) => {
                                          const cl = activeContract?.lines.find(
                                            (x) => x.id === il.subcontractLineId
                                          );
                                          return (
                                            <tr key={il.id}>
                                              <td className="px-2.5 py-1 text-slate-800">
                                                {il.itemCode ? `[${il.itemCode}] ` : ''}
                                                {il.description}
                                              </td>
                                              <td className="px-2.5 py-1 text-right font-mono tabular-nums whitespace-nowrap">
                                                {formatNumber(il.acceptedQty)} {il.unit}
                                              </td>
                                              <td className="px-2.5 py-1 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                                                {formatCurrency(
                                                  round2(il.acceptedQty * (cl?.unitPrice || 0))
                                                )}
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* ค. Linked DED Vouchers + DO Items + Scans */}
                    <div className="space-y-2 border-t border-slate-200 pt-3">
                      <div className="font-semibold text-slate-900 flex items-center justify-between">
                        <span>
                          ค. ใบหักผู้รับเหมา (DED) และบิล DO ประกอบ ({savedAttachedDedDetails.length} ใบ)
                        </span>
                        <span className="text-[11px] text-slate-500">
                          พิมพ์ต่อเป็นเอกสารแนบชุดที่ 2 และภาพสแกนชุดที่ 3 อัตโนมัติ
                        </span>
                      </div>

                      {savedAttachedDedDetails.length === 0 ? (
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-center text-slate-500">
                          งวดนี้ไม่มีเอกสารใบหักผู้รับเหมา (DED) แนบประกอบการหักเงิน
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {savedAttachedDedDetails.map(
                            ({ item, fullDed, linkedDos, linkedIssues }) => (
                              <div
                                key={item.deductDocId}
                                className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50/40"
                              >
                                <div className="px-3 py-2.5 bg-slate-100/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                                    <span className="font-mono font-bold text-slate-900">
                                      <DocRefBadge
                                        kind="deduct"
                                        docNo={item.docNo}
                                        docId={item.deductDocId}
                                      />
                                    </span>
                                    <span className="px-2 py-0.5 rounded bg-white border border-slate-300 text-[10.5px] font-medium text-slate-700">
                                      {fullDed?.deductPeriod || item.deductPeriod}
                                    </span>
                                    <span className="text-[11px] text-slate-600">
                                      วันที่ตัดหัก {formatThaiDate(fullDed?.deductDate || item.deductDate)}
                                    </span>
                                    {fullDed?.settledByIpcNo && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[10px] font-semibold">
                                        ปิดยอดใน {fullDed.settledByIpcNo}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="font-mono font-bold text-rose-800">
                                      -{formatCurrency(item.amountInclVat, true)}
                                    </span>
                                    {fullDed && (
                                      <button
                                        type="button"
                                        onClick={() => setPrintDedDoc(fullDed)}
                                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded"
                                      >
                                        <Printer className="w-3 h-3" />
                                        <span>พิมพ์/ดูใบ DED เดี่ยว</span>
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <div className="p-3 space-y-2.5 bg-white">
                                  {fullDed?.attachmentDataUrl && (
                                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-blue-50/50 border border-blue-200 rounded-lg">
                                      <button
                                        type="button"
                                        onMouseEnter={(e) =>
                                          showEvidenceHover(
                                            {
                                              title: `ไฟล์แนบใบหัก ${fullDed.docNo}`,
                                              subtitle: fullDed.attachmentName || fullDed.deductPeriod,
                                              dataUrl: fullDed.attachmentDataUrl,
                                            },
                                            e.currentTarget
                                          )
                                        }
                                        onMouseLeave={() => setHoverEvidence(null)}
                                        onClick={() => {
                                          setHoverEvidence(null);
                                          docAttCtx?.openViewer('deduct', fullDed.docNo, fullDed.id);
                                        }}
                                        className="inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-900 hover:underline min-w-0"
                                      >
                                        <FileImage className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                                        <span className="truncate">
                                          ไฟล์แนบใบหัก {fullDed.docNo}
                                          {fullDed.attachmentName ? ` (${fullDed.attachmentName})` : ''}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        onMouseEnter={(e) =>
                                          showEvidenceHover(
                                            {
                                              title: `ไฟล์แนบใบหัก ${fullDed.docNo}`,
                                              subtitle: fullDed.attachmentName || fullDed.deductPeriod,
                                              dataUrl: fullDed.attachmentDataUrl,
                                            },
                                            e.currentTarget
                                          )
                                        }
                                        onMouseLeave={() => setHoverEvidence(null)}
                                        onClick={() => {
                                          setHoverEvidence(null);
                                          docAttCtx?.openViewer('deduct', fullDed.docNo, fullDed.id);
                                        }}
                                        className="px-2 py-0.5 text-[10.5px] font-semibold text-blue-800 bg-white border border-blue-300 hover:bg-blue-100 rounded shrink-0"
                                      >
                                        ชี้ดู / ขยาย
                                      </button>
                                    </div>
                                  )}

                                  {(linkedDos.length > 0 || linkedIssues.length > 0) && (
                                    <div className="overflow-x-auto border border-slate-200 rounded">
                                      <table className="w-full text-left border-collapse text-[11px]">
                                        <thead>
                                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                            <th className="px-2.5 py-1.5 font-semibold">เลขที่บิล DO / คลัง</th>
                                            <th className="px-2.5 py-1.5 font-semibold">วันที่</th>
                                            <th className="px-2.5 py-1.5 font-semibold">รายการวัสดุ / สเปก</th>
                                            <th className="px-2.5 py-1.5 font-semibold text-right">ปริมาณ</th>
                                            <th className="px-2.5 py-1.5 font-semibold text-right">ยอดหัก (รวม VAT)</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-200">
                                          {linkedDos.map((doDoc) => (
                                            <tr key={doDoc.id}>
                                              <td className="px-2.5 py-1.5 font-mono whitespace-nowrap">
                                                <DocRefBadge
                                                  kind="do"
                                                  docNo={doDoc.receiptNo}
                                                  docId={doDoc.id}
                                                />
                                              </td>
                                              <td className="px-2.5 py-1.5 font-mono whitespace-nowrap text-slate-600">
                                                {formatThaiDate(doDoc.deliveryDate)}
                                              </td>
                                              <td className="px-2.5 py-1.5 text-slate-800">
                                                {doDoc.materialTrack === 'stone' && doDoc.stoneInfo
                                                  ? doDoc.stoneInfo.stoneType
                                                  : doDoc.lines
                                                      .map(
                                                        (l) =>
                                                          `${l.description} (${formatNumber(l.quantity)} ${l.unit})`
                                                      )
                                                      .join(', ')}
                                              </td>
                                              <td className="px-2.5 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                                                {formatNumber(getDoTotalQty(doDoc))}{' '}
                                                {doDoc.materialTrack === 'stone' && doDoc.stoneInfo
                                                  ? doDoc.stoneInfo.unit || 'ตัน'
                                                  : doDoc.lines[0]?.unit || ''}
                                              </td>
                                              <td className="px-2.5 py-1.5 text-right font-mono tabular-nums font-semibold text-rose-800 whitespace-nowrap">
                                                -{formatCurrency(getDoDeductTotal(doDoc))}
                                              </td>
                                            </tr>
                                          ))}
                                          {linkedIssues.map((iss) => {
                                            const sourceDo = deliveryOrders.find(
                                              (d) => d.id === iss.deliveryOrderId
                                            );
                                            return (
                                              <tr key={iss.id} className="bg-amber-50/30">
                                                <td className="px-2.5 py-1.5 font-mono text-amber-900 whitespace-nowrap">
                                                  {sourceDo ? (
                                                    <div className="space-y-0.5">
                                                      <div className="flex items-center gap-1">
                                                        <DocRefBadge
                                                          kind="do"
                                                          docNo={sourceDo.receiptNo}
                                                          docId={sourceDo.id}
                                                        />
                                                        <span className="text-[10px] text-amber-800">
                                                          (เบิกคลัง)
                                                        </span>
                                                      </div>
                                                      {sourceDo.orderNo && (
                                                        <div className="text-[10px] text-slate-600">
                                                          PO:{' '}
                                                          <DocRefBadge
                                                            kind="po"
                                                            docNo={sourceDo.orderNo}
                                                            docId={sourceDo.poId}
                                                          />
                                                        </div>
                                                      )}
                                                    </div>
                                                  ) : (
                                                    <span>เบิกคลัง ({iss.id.slice(0, 8)})</span>
                                                  )}
                                                </td>
                                                <td className="px-2.5 py-1.5 font-mono whitespace-nowrap text-slate-600">
                                                  {formatThaiDate(iss.issueDate)}
                                                </td>
                                                <td className="px-2.5 py-1.5 text-slate-800">
                                                  {iss.itemDescription}
                                                </td>
                                                <td className="px-2.5 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                                                  {formatNumber(iss.issuedQty)} {iss.unit}
                                                </td>
                                                <td className="px-2.5 py-1.5 text-right font-mono tabular-nums font-semibold text-rose-800 whitespace-nowrap">
                                                  -{formatCurrency(iss.deductAmountInclVat)}
                                                </td>
                                              </tr>
                                            );
                                          })}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}

                                  {fullDed?.notes && (
                                    <div className="text-[11px] text-slate-600">
                                      <strong>หมายเหตุใบ DED:</strong> {fullDed.notes}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )
                          )}
                        </div>
                      )}
                    </div>
                    </div>

                    {/* Right Inside Section 5: Tax Summary + Payee Bank + Pre-Print Lock Audit */}
                    <div className="lg:col-span-5 lg:sticky lg:top-4 space-y-3">
                      <div
                        className={`bg-white border rounded-xl overflow-hidden text-xs ${
                          activeCategoryTheme ? activeCategoryTheme.cardBorderCls : 'border-slate-200'
                        }`}
                      >
                <div
                  className={`px-4 py-2.5 font-semibold flex items-center justify-between gap-2 ${
                    activeCategoryTheme
                      ? activeCategoryTheme.summaryHeaderCls
                      : 'border-b border-slate-200 bg-slate-50 text-slate-900'
                  }`}
                >
                  <span>สรุปยอดคำนวณ (มาตรฐานสรรพากร)</span>
                  {activeCategoryTheme && (
                    <span className="text-[10.5px] font-medium opacity-95">
                      {activeCategoryTheme.label}
                    </span>
                  )}
                </div>

                <div className="p-4 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-600">1.1 ค่างานงวดใหม่</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatCurrency(calc.workTotal)}
                    </span>
                  </div>
                  {activeContract?.vatMode === 'INCL_VAT' && (
                    <div className="flex justify-between text-[11px] text-slate-500 pl-2">
                      <span>ก่อน VAT / VAT 7%</span>
                      <span className="font-mono">
                        {formatCurrency(calc.workExclVat)} + {formatCurrency(calc.workVat)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-amber-800">
                    <span>
                      หัก เงินประกันผลงาน{' '}
                      {activeContract?.category === 'construction'
                        ? `${activeContract.retentionRatePct}%`
                        : '0%'}{' '}
                      (เฉพาะ 1.1)
                    </span>
                    <span className="font-mono">-{formatCurrency(calc.retentionWithheld)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span>1.2 บวก ขอคืนเงินประกันสะสม</span>
                    <span className="font-mono">+{formatCurrency(calc.retentionClaimAmount)}</span>
                  </div>

                  <div className="border-t border-dashed border-slate-200 pt-1.5 flex justify-between text-[11px] text-slate-500">
                    <span>ฐานภาษี 50 ทวิ (ไม่หัก DED)</span>
                    <span className="font-mono">{formatCurrency(calc.taxBaseTotal)}</span>
                  </div>
                  <div className="flex justify-between text-rose-700">
                    <span>หัก ณ ที่จ่าย WHT ({calc.whtRate}%)</span>
                    <span className="font-mono">-{formatCurrency(calc.whtAmount)}</span>
                  </div>

                  <div className="border-t border-dashed border-slate-200 pt-1.5 flex justify-between text-rose-700">
                    <span>2.1 หักตามสัญญา</span>
                    <span className="font-mono">-{formatCurrency(calc.totalDeductContract)}</span>
                  </div>
                  <div className="flex justify-between text-rose-700">
                    <span>2.2 หักวัสดุผู้รับเหมา (DED)</span>
                    <span className="font-mono">-{formatCurrency(calc.totalDeductMaterial)}</span>
                  </div>

                  <div className="border-t-2 border-slate-800 pt-2 mt-2 flex justify-between items-baseline">
                    <span className="font-bold text-slate-900">ยอดจ่ายสุทธิ (Net)</span>
                    <span
                      className={`text-lg font-mono font-bold tabular-nums ${
                        activeCategoryTheme ? activeCategoryTheme.totalHighlightCls : 'text-blue-900'
                      }`}
                    >
                      {formatCurrency(calc.netPayable, true)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-right">
                    {thaiBahtText(calc.netPayable)}
                  </div>

                  {(activeContract || editingDoc) && (
                    <div className="mt-2 pt-2 border-t border-slate-200 text-[11px]">
                      <div className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                        <div className="min-w-0 flex items-center gap-1.5">
                          <Landmark className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                          <span className="font-semibold text-slate-900 truncate">
                            {payeeName || '- ยังไม่ระบุผู้รับเงิน -'}
                          </span>
                        </div>
                        {resolvedFormPayee.bank ? (
                          <span className="font-mono font-semibold text-blue-900 shrink-0">
                            {resolvedFormPayee.bank.bankName.split(' ')[0]} ·{' '}
                            {resolvedFormPayee.bank.accountNo}
                            {!resolvedFormPayee.bank.matchesLegalName && ' ⚠'}
                          </span>
                        ) : (
                          <span className="text-amber-800 font-medium shrink-0">
                            ⚠ ยังไม่มีบัญชีโอน
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {calc.excessDeduction > 0 && (
                    <div className="p-2.5 bg-rose-50 border border-rose-300 rounded-lg text-[11px] text-rose-900 flex items-start gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                      <span>
                        <strong>ยอดหักเกินค่างาน {formatCurrency(calc.excessDeduction, true)}:</strong>{' '}
                        ไม่สามารถปลดล็อกพิมพ์/อนุมัติได้ กรุณาลดบิล DED ที่ดึงมาในงวดนี้แล้วยกยอดที่เหลือไปหักงวดถัดไป
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* System Pre-Print Audit & 3-Action Decision Box */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                    {isLockedApprovedOrPaid ? (
                      <Unlock className="w-4 h-4 text-emerald-700" />
                    ) : audit.canUnlockPrint ? (
                      <FileCheck2 className="w-4 h-4 text-blue-700" />
                    ) : (
                      <Lock className="w-4 h-4 text-amber-700" />
                    )}
                    <span>System Pre-Print Audit &amp; ตัดสินใจ</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                      isLockedApprovedOrPaid
                        ? 'bg-emerald-100 text-emerald-800'
                        : audit.canUnlockPrint
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {isLockedApprovedOrPaid
                      ? 'APPROVED & UNLOCKED'
                      : audit.canUnlockPrint
                      ? 'พร้อมอนุมัติ'
                      : 'รอตรวจแก้'}
                  </span>
                </div>

                <ul className="space-y-2">
                  {audit.checks.map((chk) => (
                    <li key={chk.id} className="flex items-start gap-2">
                      {chk.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : chk.severity === 'warn' ? (
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900">{chk.label}</div>
                        <div
                          className={`text-[11px] ${
                            chk.passed
                              ? 'text-slate-500'
                              : chk.severity === 'warn'
                              ? 'text-amber-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {chk.detail}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>

                {isLockedApprovedOrPaid && verifiedPrintAt && (
                  <div className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1.5">
                    ยืนยัน &amp; เข้าคิวจ่ายเมื่อ {formatThaiDate(verifiedPrintAt.slice(0, 10))} โดย{' '}
                    {verifiedPrintBy || 'ผู้บริหาร / Admin'}
                  </div>
                )}

                {!formDisabled && (
                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    {role === 'admin' ? (
                      <button
                        type="button"
                        disabled={!audit.canUnlockPrint}
                        onClick={handleApproveCurrent}
                        className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-40"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>ยืนยันตรวจสอบ &amp; เข้าคิวจ่ายเงิน</span>
                      </button>
                    ) : (
                      <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
                        สิทธิ์ Office (จัดซื้อและบัญชี) สามารถบันทึกแบบร่าง, พิมพ์ฉบับร่าง และแจ้งแก้ไขได้ — เฉพาะ <strong>Admin / ผู้บริหาร</strong> เท่านั้นที่ยืนยันเข้าคิวจ่ายเงินได้
                      </div>
                    )}

                    <div
                      className={`grid gap-2 ${
                        editingId && onRequestIpcRevision ? 'grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={handleSaveDraft}
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg"
                      >
                        <span>บันทึกแบบร่าง</span>
                      </button>
                      {editingId && onRequestIpcRevision && (
                        <button
                          type="button"
                          onClick={() => {
                            setRevisionOrigin('audit');
                            setShowRevisionBox((v) =>
                              v && revisionOrigin === 'audit' ? false : true
                            );
                          }}
                          className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-300 rounded-lg"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>แจ้งแก้ไข</span>
                        </button>
                      )}
                    </div>

                    {showRevisionBox && revisionOrigin === 'audit' && editingId && (
                      <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg space-y-2">
                        <div className="text-[11px] font-semibold text-rose-900">
                          ระบุจุดที่ต้องแก้ไข ({docNo}):
                        </div>
                        <textarea
                          rows={2}
                          value={revisionReasonInput}
                          onChange={(e) => setRevisionReasonInput(e.target.value)}
                          placeholder="ระบุสิ่งที่ต้องแก้ก่อนยืนยันเข้าคิวจ่าย..."
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-rose-300 rounded-md"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setShowRevisionBox(false)}
                            className="px-2.5 py-1 text-[11px] text-slate-700 bg-white border border-slate-300 rounded"
                          >
                            ยกเลิก
                          </button>
                          <button
                            type="button"
                            onClick={handleConfirmRequestRevision}
                            className="px-2.5 py-1 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded"
                          >
                            ยืนยันแจ้งแก้ไข
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
        </div>
      )}

      {activeTab === 'RETENTION' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-slate-500">ยอดเงินประกันที่หักสะสมทั้งหมด</div>
              <div className="mt-1 text-lg font-mono font-semibold text-slate-900 tabular-nums">
                {formatCurrency(retentionSummary.retained, true)}
              </div>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3.5">
              <div className="text-emerald-800 font-medium">จ่ายคืนผู้รับเหมาแล้ว</div>
              <div className="mt-1 text-lg font-mono font-semibold text-emerald-900 tabular-nums">
                {formatCurrency(retentionSummary.released, true)}
              </div>
            </div>
            <div className="bg-white border border-amber-200 rounded-xl p-3.5">
              <div className="text-amber-800 font-medium">คงเหลือรอคืน (ตามสัญญา)</div>
              <div className="mt-1 text-lg font-mono font-semibold text-amber-900 tabular-nums">
                {formatCurrency(retentionSummary.remaining, true)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-slate-500">ผู้รับเงินเจ้าของประกันค้างคืน</div>
              <div className="mt-1 text-lg font-mono font-semibold text-slate-900 tabular-nums">
                {retentionSummary.activePayees}{' '}
                <span className="text-xs font-sans font-normal text-slate-500">ราย</span>
              </div>
            </div>
          </div>

          {retentionByPayeeGroups.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-indigo-50/50">
                <h3 className="text-xs font-semibold text-slate-900">
                  สรุปยอดเงินประกันผลงานแยกตาม สัญญา × ผู้รับเงินจริง (กดเปิด IPC คืนเงินประกันให้ตรงเจ้าของยอด)
                </h3>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  ป้องกันการคืนเงินประกันสลับคนในสัญญาที่มีผู้รับเงินหลายคน — กดปุ่มเปิด IPC ระบบจะล็อกผู้รับเงิน เลข Tax ID และดึงเฉพาะก้อนประกันที่คนคนนั้นถูกหักไว้ให้อัตโนมัติ
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-3.5 py-2 font-semibold">สัญญา / ผู้รับจ้างหลัก</th>
                      <th className="px-3.5 py-2 font-semibold">ผู้รับเงินเจ้าของยอดประกัน (50 ทวิ)</th>
                      <th className="px-3.5 py-2 font-semibold text-right">จำนวนก้อน RET</th>
                      <th className="px-3.5 py-2 font-semibold text-right">หักสะสมรวม</th>
                      <th className="px-3.5 py-2 font-semibold text-right">คืนแล้ว</th>
                      <th className="px-3.5 py-2 font-semibold text-right">คงเหลือรอคืน</th>
                      <th className="px-3.5 py-2 font-semibold text-right">จัดการคืนประกัน</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {retentionByPayeeGroups.map((g) => (
                      <tr key={g.key} className="hover:bg-slate-50">
                        <td className="px-3.5 py-2">
                          <div className="font-mono text-[11px] text-blue-800">{g.contractNo}</div>
                          <div className="font-medium text-slate-900">{g.contractor}</div>
                        </td>
                        <td className="px-3.5 py-2">
                          <div className="font-semibold text-slate-900">{g.payeeName}</div>
                          <div className="font-mono text-[11px] text-slate-500">Tax ID: {g.payeeTaxId}</div>
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono">
                          {g.openEntryCount} / {g.entryCount}
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono tabular-nums">
                          {formatCurrency(g.retained)}
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono tabular-nums text-emerald-700">
                          {formatCurrency(g.released)}
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono tabular-nums font-bold text-amber-800">
                          {formatCurrency(g.remaining)}
                        </td>
                        <td className="px-3.5 py-2 text-right whitespace-nowrap">
                          {g.remaining > 0.01 && !isReadOnly ? (
                            <button
                              type="button"
                              onClick={() =>
                                openRetentionRefundIpc(
                                  g.subcontractId,
                                  g.payeeName,
                                  g.payeeTaxId
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded"
                            >
                              <Plus className="w-3 h-3" />
                              <span>เปิด IPC คืนประกันรายนี้</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-emerald-700 font-medium">
                              คืนครบแล้ว
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
              <h3 className="text-xs font-semibold text-slate-900">
                บัญชีคุมเงินประกันผลงานแยกตามผู้รับเงินจริง (Multi-Payee Tax Lock)
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                เงินประกันแต่ละก้อนจะผูกชื่อผู้รับเงินและเลขประจำตัวผู้เสียภาษี 13 หลักจากงวดที่หักไว้ เพื่อป้องกันการจ่ายคืนผิดคนใน 50 ทวิ
              </p>
            </div>

            {retentionEntries.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                ยังไม่มีรายการเงินประกันผลงานสะสม — ระบบจะบันทึกอัตโนมัติเมื่ออนุมัติใบเบิกงวด (IPC) งานจ้างเหมา
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-3.5 py-2.5 font-semibold">เลขที่ RET / ต้นทาง IPC</th>
                      <th className="px-3.5 py-2.5 font-semibold">สัญญา / ผู้รับเหมา</th>
                      <th className="px-3.5 py-2.5 font-semibold">ผู้รับเงินเจ้าของประกัน (Tax ID)</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">ยอดหักไว้</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">คืนแล้ว</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">คงเหลือ</th>
                      <th className="px-3.5 py-2.5 font-semibold">สถานะ &amp; ประวัติคืน</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {retentionEntries.map((r) => {
                      const rem = getRetentionRemaining(r);
                      return (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            <div className="font-mono font-semibold text-slate-900">
                              {r.retentionNo}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {r.ipcNo} ({r.ipcPeriod}) · {formatThaiDate(r.retainedDate)}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5">
                            <div className="font-mono text-[11px] text-blue-800">{r.contractNo}</div>
                            <div className="font-medium text-slate-900">{r.contractor}</div>
                          </td>
                          <td className="px-3.5 py-2.5">
                            <div className="font-medium text-slate-900">{r.payeeName}</div>
                            <div className="font-mono text-[11px] text-slate-500">{r.payeeTaxId}</div>
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                            {formatCurrency(r.retainedAmount)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                            {formatCurrency(r.releasedAmount)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold text-amber-800">
                            {formatCurrency(rem)}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-medium ${
                                r.status === 'RELEASED'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : r.status === 'PARTIAL'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-300'
                              }`}
                            >
                              {r.status === 'RELEASED'
                                ? 'คืนครบแล้ว'
                                : r.status === 'PARTIAL'
                                ? 'คืนบางส่วน'
                                : 'ถือไว้ค้ำประกัน'}
                            </span>
                            {r.releaseHistory && r.releaseHistory.length > 0 && (
                              <div className="mt-1 text-[10px] text-slate-500 font-mono">
                                {r.releaseHistory
                                  .map((h) => `${h.ipcNo}: ${formatCurrency(h.amount)}`)
                                  .join(' · ')}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {printDoc && (
        <PrintIpcModal
          project={project}
          doc={printDoc}
          subcontract={subcontracts.find((s) => s.id === printDoc.subcontractId)}
          siteInspections={siteInspections}
          deductionDocs={deductionDocs}
          deliveryOrders={deliveryOrders}
          materialIssues={materialIssues}
          partners={partners}
          onClose={() => setPrintDoc(null)}
        />
      )}

      {printDedDoc &&
        createPortal(
          <PrintVoucherModal
            mode="deduct"
            project={project}
            deductDoc={printDedDoc}
            linkedDos={deliveryOrders.filter((d) =>
              printDedDoc.deliveryOrderIds.includes(d.id)
            )}
            linkedIssues={materialIssues.filter((m) =>
              (printDedDoc.materialIssueIds || []).includes(m.id)
            )}
            allDeliveryOrders={deliveryOrders}
            partners={partners}
            onClose={() => setPrintDedDoc(null)}
          />,
          document.body
        )}

      {quickDedModal?.open &&
        activeContract &&
        onSaveDeductDoc && (
          <QuickDeductStudioModal
            project={project}
            contractor={activeContract.contractor}
            editingDedDoc={quickDedModal.editingDoc}
            deductionDocs={deductionDocs}
            deliveryOrders={deliveryOrders}
            materialIssues={materialIssues}
            authorizedPayees={contractAuthorizedPayees}
            defaultTargetPayeeName={payeeName}
            defaultTargetPayeeTaxId={payeeTaxId}
            recommendedMaxTotal={round2(
              Math.max(
                0,
                calc.grossClaimTotal -
                  calc.retentionWithheld -
                  calc.whtAmount -
                  calc.totalDeductContract -
                  round2(
                    pulledDeductions
                      .filter((p) => p.deductDocId !== quickDedModal.editingDoc?.id)
                      .reduce((s, p) => s + Number(p.amountInclVat || 0), 0)
                  )
              )
            )}
            onSaveDeductDoc={onSaveDeductDoc}
            onSaved={(savedDoc) => {
              invalidatePrintLock();
              if (isDedDocVerified(savedDoc)) {
                setSelectedDedIds((prev) => {
                  const next = new Set(prev);
                  next.add(savedDoc.id);
                  return next;
                });
              }
              setQuickDedModal(null);
              setFeedback({
                text: isDedDocVerified(savedDoc)
                  ? `${
                      quickDedModal.editingDoc ? 'อัปเดตและยืนยันยอด' : 'สร้างและยืนยันยอด'
                    }ใบหักผู้รับเหมา ${savedDoc.docNo} (${formatCurrency(
                      savedDoc.agreedTotal,
                      true
                    )}) และดึงเข้าใบเบิกงวด ${docNo} เรียบร้อย`
                  : `บันทึกแบบร่างใบหักผู้รับเหมา ${savedDoc.docNo} แล้ว (ยังไม่ยืนยันยอด จึงยังไม่ดึงเข้า IPC)`,
                ok: true,
              });
            }}
            onClose={() => setQuickDedModal(null)}
          />
        )}
      {hoverEvidence &&
        createPortal(
          <div
            style={{ top: hoverEvidence.top, left: hoverEvidence.left }}
            className="fixed z-[75] w-[272px] bg-white border border-slate-300 rounded-xl shadow-2xl overflow-hidden pointer-events-none"
          >
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200">
              <div className="text-[11px] font-semibold text-slate-900 truncate">
                {hoverEvidence.title}
              </div>
              {hoverEvidence.subtitle && (
                <div className="text-[10px] text-slate-500 truncate">
                  {hoverEvidence.subtitle}
                </div>
              )}
            </div>
            <div className="h-[156px] bg-slate-100 flex items-center justify-center p-1.5">
              <ResolvedAttachmentImage
                src={hoverEvidence.dataUrl}
                alt={hoverEvidence.title}
                className="max-w-full max-h-full object-contain rounded"
              />
            </div>
            <div className="px-3 py-1 bg-slate-50 border-t border-slate-200 text-right text-[10px] font-semibold text-blue-700">
              คลิกเพื่อดูภาพขนาดเต็ม
            </div>
          </div>,
          document.body
        )}

      {zoomEvidenceModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[85] bg-slate-900/65 flex items-center justify-center p-3 sm:p-4"
            onClick={() => setZoomEvidenceModal(null)}
          >
            <div
              className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">
                    {zoomEvidenceModal.title}
                  </div>
                  {zoomEvidenceModal.subtitle && (
                    <div className="text-[11px] text-slate-500 truncate">
                      {zoomEvidenceModal.subtitle}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setZoomEvidenceModal(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                  aria-label="ปิดหน้าต่างดูเอกสาร"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 flex-1 min-h-0 flex flex-col overflow-hidden">
                <div className="h-[60vh] min-h-[300px]">
                  <ImagePreviewPane
                    dataUrl={zoomEvidenceModal.dataUrl}
                    fileName={zoomEvidenceModal.fileName}
                    readOnly
                    onChange={() => {}}
                  />
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
