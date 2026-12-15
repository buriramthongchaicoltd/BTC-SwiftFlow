import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileSignature,
  Lock,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  BoqItem,
  IpcPaymentDoc,
  PartnerMasterEntry,
  PartnerRole,
  Project,
  RetentionLedgerEntry,
  SiteInspectionEntry,
  SubcontractAuthorizedPayee,
  SubcontractBoqLine,
  SubcontractCategory,
  SubcontractDeductionRule,
  SubcontractEntry,
  SubcontractStatus,
  SubcontractVatMode,
  UserRole,
} from '../types/procurement';
import {
  getRetentionRemaining,
  isValidThaiTaxId,
  normalizeTaxIdDigits,
  resolveSubcontractAuthorizedPayees,
} from '../utils/ipcCalculations';
import {
  canEditSubcontractByRole,
  canPrintSubcontract,
  canViewSubcontractPrices,
  formatCurrency,
  formatNumber,
  formatThaiDate,
  generateNextDocNo,
  getSubcontractRevisionTargetRole,
  getTodayIso,
  isSubcontractPendingOfficeReview,
  round2,
} from '../utils/formatters';
import {
  findPartnerByName,
  findPartnerByNameOrTaxId,
  getPrimaryBankAccount,
  normalizePartnerKey,
} from '../utils/partnerUtils';
import { PartnerSelectControl } from './PartnerSelectControl';
import { useCompanyMaster } from '../contexts/CompanyMasterContext';
import { PrintCompanyOverrideSelect } from './CompanyLetterhead';
import { SubcontractorContractTemplate } from '../../finance/components/documents/SubcontractTemplates';
import { toDocumentCompanyInfo } from '../../finance/components/documents/types';

interface SubcontractModuleProps {
  project: Project;
  role: UserRole;
  isReadOnly?: boolean;
  subcontracts: SubcontractEntry[];
  siteInspections?: SiteInspectionEntry[];
  ipcDocs?: IpcPaymentDoc[];
  retentionEntries?: RetentionLedgerEntry[];
  boqItems: BoqItem[];
  partners: PartnerMasterEntry[];
  onQuickAddPartner: (payload: {
    name: string;
    roles: PartnerRole[];
    creditDays?: number;
    source: 'MASTER' | 'SITE_QUICK';
  }) => void;
  onSaveSubcontract: (
    payload: Omit<SubcontractEntry, 'id' | 'createdAt' | 'version'>
  ) => void;
  onUpdateSubcontract: (
    id: string,
    payload: Omit<SubcontractEntry, 'id' | 'createdAt' | 'version'>
  ) => void;
  onVerifySubcontract?: (id: string) => void;
  onApproveSubcontract?: (id: string) => void;
  onRequestSubcontractRevision?: (
    id: string,
    reason: string,
    targetRole?: 'office' | 'site'
  ) => void;
  onDeleteSubcontract: (id: string) => void;
  externalDocId?: string | null;
  externalDocSignal?: number;
}

const STATUS_BADGE: Record<SubcontractStatus, { label: string; cls: string }> = {
  DRAFT: {
    label: 'แบบร่าง',
    cls: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  PENDING_APPROVAL: {
    label: 'รออนุมัติ (ด่วน)',
    cls: 'bg-rose-50 text-rose-800 border-rose-300',
  },
  REVISION_REQUIRED: {
    label: 'แจ้งแก้ไข',
    cls: 'bg-orange-50 text-orange-800 border-orange-300',
  },
  ACTIVE: {
    label: 'ใช้งานอยู่',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  CLOSED: {
    label: 'ปิดสัญญาแล้ว',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
};

const SUBCONTRACT_STATUS_ORDER: Record<SubcontractStatus, number> = {
  PENDING_APPROVAL: 0,
  REVISION_REQUIRED: 1,
  DRAFT: 2,
  ACTIVE: 3,
  CLOSED: 4,
};

function computeContractTotal(lines: SubcontractBoqLine[]): number {
  return round2(
    lines.reduce(
      (sum, l) => sum + Number(l.contractQty || 0) * Number(l.unitPrice || 0),
      0
    )
  );
}

/**
 * อากรแสตมป์สัญญาจ้างทำของ (ประมวลรัษฎากร บัญชีอัตราอากรแสตมป์ ลักษณะตราสาร 4):
 * 1 บาท ต่อสินจ้างทุก 1,000 บาท หรือเศษของ 1,000 บาท (เฉพาะสัญญาจ้างทำของ; งานขนส่งไม่เสียอากรลักษณะ 4)
 */
function computeStampDuty(
  contractTotal: number,
  category: SubcontractCategory = 'construction'
): number {
  if (category === 'transport' || contractTotal <= 0) return 0;
  return Math.ceil(contractTotal / 1000);
}

interface PrintSubcontractModalProps {
  project: Project;
  contract: SubcontractEntry;
  partner?: PartnerMasterEntry;
  partners?: PartnerMasterEntry[];
  onClose: () => void;
}

const PrintSubcontractModal: React.FC<PrintSubcontractModalProps> = ({
  project,
  contract,
  partner,
  partners = [],
  onClose,
}) => {
  useEffect(() => {
    document.body.classList.add('printing-voucher');
    return () => {
      document.body.classList.remove('printing-voucher');
    };
  }, []);

  const isConstruction = contract.category === 'construction';
  const resolvedPayees = resolveSubcontractAuthorizedPayees(contract, partners);

  const { companies, resolveCompany } = useCompanyMaster();
  const [overrideCompanyId, setOverrideCompanyId] = useState('');
  const projectCompany = resolveCompany(project);
  const activeCompany = resolveCompany(project, overrideCompanyId || undefined);

  const missingEmployerLegal =
    !activeCompany.taxId || !activeCompany.address || !activeCompany.signatory;
  const missingPartnerLegal = !partner?.taxId || !partner?.address;

  return createPortal(
    <div
      className="print-voucher-modal fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-xl w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden border border-slate-200 shadow-xl">
        <div className="print-voucher-toolbar flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-slate-200 bg-slate-50">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 truncate">
              {isConstruction ? 'สัญญาจ้างเหมาช่วงงานก่อสร้าง' : 'สัญญาจ้างเหมาขนส่ง'} ({contract.contractNo})
            </h2>
            <p className="text-xs text-slate-500 truncate">
              รูปแบบสัญญาทางกฎหมาย (ป.พ.พ.) พร้อมเอกสารแนบท้ายหมายเลข 1 (BOQ) ขนาด A4 แนวตั้ง
              {(missingEmployerLegal || missingPartnerLegal) && (
                <span className="text-amber-700 font-medium ml-1.5">
                  · ข้อมูลบางส่วนเว้นเส้นประไว้ให้เติม (ตั้งค่าถาวรได้ที่ฐานข้อมูลบริษัท/คู่ค้า)
                </span>
              )}
            </p>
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
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>พิมพ์ / บันทึก PDF</span>
            </button>
          </div>
        </div>

        <div className="print-voucher-scroll flex-1 overflow-y-auto p-6 bg-slate-100">
          <SubcontractorContractTemplate
            company={toDocumentCompanyInfo(activeCompany)}
            contractNo={contract.contractNo}
            deductionRules={contract.deductionRules}
            category={contract.category}
            projectCode={project.code}
            projectName={project.name}
            contractDate={contract.contractDate}
            employerName={activeCompany.name}
            employerBranchLabel={activeCompany.branchLabel}
            employerTaxId={activeCompany.taxId}
            employerPhone={activeCompany.phone}
            employerRep={activeCompany.signatory}
            employerAddress={activeCompany.address}
            contractorName={contract.contractor}
            contractorTaxId={partner?.taxId}
            contractorRep={contract.contractorSignatory}
            contractorAddress={partner?.address}
            title={contract.title}
            kmRange={contract.kmRange}
            vatMode={contract.vatMode}
            creditDays={contract.creditDays}
            advancePct={contract.advancePct}
            retentionPercent={contract.retentionRatePct}
            startDate={contract.workStartDate}
            endDate={contract.workEndDate || project.endDate}
            penaltyRatePct={contract.penaltyRatePct}
            warrantyMonths={contract.warrantyMonths}
            notes={contract.notes}
            authorizedPayees={resolvedPayees}
            boqLines={contract.lines}
            showControlBar={false}
            embedded
          />
        </div>
      </div>
    </div>,
    document.body
  );
};

export const SubcontractModule: React.FC<SubcontractModuleProps> = ({
  project,
  role,
  isReadOnly = false,
  subcontracts,
  siteInspections = [],
  ipcDocs = [],
  retentionEntries = [],
  boqItems,
  partners,
  onQuickAddPartner,
  onSaveSubcontract,
  onUpdateSubcontract,
  onVerifySubcontract,
  onApproveSubcontract,
  onRequestSubcontractRevision,
  onDeleteSubcontract,
  externalDocId,
  externalDocSignal,
}) => {
  const showFinancials = role !== 'site';
  const canCreate = !isReadOnly;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | SubcontractStatus>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | SubcontractCategory>('ALL');

  // Form Modal (Create / Edit)
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingContract, setEditingContract] = useState<SubcontractEntry | null>(null);
  const [contractNo, setContractNo] = useState('');
  const [contractDate, setContractDate] = useState(getTodayIso());
  const [contractor, setContractor] = useState('');
  const [category, setCategory] = useState<SubcontractCategory>('construction');
  const [vatMode, setVatMode] = useState<SubcontractVatMode>('NO_VAT');
  const [title, setTitle] = useState('');
  const [kmRange, setKmRange] = useState('');
  const [retentionRatePct, setRetentionRatePct] = useState('5');
  const [advancePct, setAdvancePct] = useState('0');
  const [creditDays, setCreditDays] = useState('');
  const [workStartDate, setWorkStartDate] = useState('');
  const [workEndDate, setWorkEndDate] = useState('');
  const [penaltyRatePct, setPenaltyRatePct] = useState('0.1');
  const [warrantyMonths, setWarrantyMonths] = useState('12');
  const [contractorSignatory, setContractorSignatory] = useState('');
  const [status, setStatus] = useState<SubcontractStatus>('PENDING_APPROVAL');
  const [notes, setNotes] = useState('');
  const [authorizedPayees, setAuthorizedPayees] = useState<SubcontractAuthorizedPayee[]>([]);
  const [deductionRules, setDeductionRules] = useState<SubcontractDeductionRule[]>([]);
  const [lines, setLines] = useState<SubcontractBoqLine[]>([]);
  const [formError, setFormError] = useState('');

  // Detail Drawer / Modal
  const [viewingContract, setViewingContract] = useState<SubcontractEntry | null>(null);
  // Print A4 Modal (Pre-Print Lock: ACTIVE / CLOSED only)
  const [printingContract, setPrintingContract] = useState<SubcontractEntry | null>(null);
  // Revision Modal (Office / Admin sends contract back with reason)
  const [revisionModalTarget, setRevisionModalTarget] = useState<SubcontractEntry | null>(null);
  const [revisionModalReason, setRevisionModalReason] = useState('');
  const [revisionModalTargetRole, setRevisionModalTargetRole] = useState<'site' | 'office'>('site');

  const nextContractNo = useMemo(
    () =>
      generateNextDocNo(
        'SUB',
        subcontracts.map((s) => s.contractNo)
      ),
    [subcontracts]
  );

  const contractUsageMap = useMemo(() => {
    const map = new Map<
      string,
      {
        inspCount: number;
        pendingInspCount: number;
        ipcCount: number;
        unpaidIpcCount: number;
        paidIpcCount: number;
        hasFinalPaidIpc: boolean;
        remainingRetention: number;
        progressPct: number;
        hasDocs: boolean;
        readyToClose: boolean;
        closeBlockReason: string;
        lineUsedQty: Map<string, number>;
        referencedLineIds: Set<string>;
      }
    >();
    const totalQtyMap = new Map<string, number>();
    subcontracts.forEach((s) => {
      totalQtyMap.set(
        s.id,
        s.lines.reduce((sum, l) => sum + Number(l.contractQty || 0), 0)
      );
      map.set(s.id, {
        inspCount: 0,
        pendingInspCount: 0,
        ipcCount: 0,
        unpaidIpcCount: 0,
        paidIpcCount: 0,
        hasFinalPaidIpc: false,
        remainingRetention: 0,
        progressPct: 0,
        hasDocs: false,
        readyToClose: false,
        closeBlockReason: '',
        lineUsedQty: new Map(),
        referencedLineIds: new Set(),
      });
    });
    siteInspections.forEach((insp) => {
      const rec = map.get(insp.subcontractId);
      if (!rec) return;
      rec.inspCount += 1;
      rec.hasDocs = true;
      if (
        insp.status === 'DRAFT' ||
        insp.status === 'PENDING_APPROVAL' ||
        insp.status === 'REVISION_REQUIRED' ||
        insp.status === 'APPROVED'
      ) {
        rec.pendingInspCount += 1;
      }
      insp.lines.forEach((l) => {
        rec.referencedLineIds.add(l.subcontractLineId);
        if (insp.status !== 'DEFECT' && insp.status !== 'DRAFT') {
          rec.lineUsedQty.set(
            l.subcontractLineId,
            round2((rec.lineUsedQty.get(l.subcontractLineId) || 0) + Number(l.acceptedQty || 0))
          );
        }
      });
    });
    ipcDocs.forEach((ipc) => {
      const rec = map.get(ipc.subcontractId);
      if (!rec) return;
      rec.ipcCount += 1;
      rec.hasDocs = true;
      if (ipc.status === 'PAID') {
        rec.paidIpcCount += 1;
        if (ipc.isFinalPeriod) rec.hasFinalPaidIpc = true;
      } else {
        rec.unpaidIpcCount += 1;
      }
      ipc.workLines.forEach((l) => {
        rec.referencedLineIds.add(l.subcontractLineId);
      });
    });
    retentionEntries.forEach((ret) => {
      const rec = map.get(ret.subcontractId);
      if (!rec) return;
      rec.hasDocs = true;
      rec.remainingRetention = round2(rec.remainingRetention + getRetentionRemaining(ret));
    });

    subcontracts.forEach((s) => {
      const rec = map.get(s.id);
      if (!rec) return;
      const totalQty = totalQtyMap.get(s.id) || 0;
      let acceptedQtySum = 0;
      rec.lineUsedQty.forEach((qty) => {
        acceptedQtySum += qty;
      });
      rec.progressPct =
        totalQty > 0 ? Math.min(100, Math.round((acceptedQtySum / totalQty) * 100)) : 0;

      const blocks: string[] = [];
      if (rec.pendingInspCount > 0) {
        blocks.push(`ใบตรวจรับค้างเบิก/รออนุมัติ ${rec.pendingInspCount} ใบ`);
      }
      if (rec.unpaidIpcCount > 0) {
        blocks.push(`IPC รออนุมัติ/รอจ่าย ${rec.unpaidIpcCount} ฉบับ`);
      }
      if (rec.remainingRetention > 0.01) {
        blocks.push(`เงินประกันค้างคืน ${formatCurrency(rec.remainingRetention)} บ.`);
      }
      rec.closeBlockReason = blocks.join(' · ');
      rec.readyToClose =
        s.status === 'ACTIVE' && rec.hasFinalPaidIpc && blocks.length === 0;
    });

    return map;
  }, [subcontracts, siteInspections, ipcDocs, retentionEntries]);

  const editingUsage = useMemo(
    () => (editingContract ? contractUsageMap.get(editingContract.id) || null : null),
    [editingContract, contractUsageMap]
  );

  const lockedPayeeKeysForEditing = useMemo(() => {
    const set = new Set<string>();
    if (!editingContract) return set;
    ipcDocs
      .filter((ipc) => ipc.subcontractId === editingContract.id)
      .forEach((ipc) => set.add(normalizePartnerKey(ipc.payeeName)));
    retentionEntries
      .filter((ret) => ret.subcontractId === editingContract.id)
      .forEach((ret) => set.add(normalizePartnerKey(ret.payeeName)));
    return set;
  }, [editingContract, ipcDocs, retentionEntries]);

  const summary = useMemo(() => {
    const active = subcontracts.filter((s) => s.status === 'ACTIVE');
    const pendingApproval = subcontracts.filter((s) => s.status === 'PENDING_APPROVAL');
    const pendingOfficeReview = pendingApproval.filter((s) =>
      isSubcontractPendingOfficeReview(s)
    );
    const pendingAdminApproval = pendingApproval.filter(
      (s) => !isSubcontractPendingOfficeReview(s)
    );
    const revisionAll = subcontracts.filter((s) => s.status === 'REVISION_REQUIRED');
    const revisionForSite = revisionAll.filter(
      (s) => getSubcontractRevisionTargetRole(s) === 'site'
    );
    const revisionForOffice = revisionAll.filter(
      (s) => getSubcontractRevisionTargetRole(s) === 'office'
    );
    const totalValue = round2(
      active.reduce((sum, s) => sum + computeContractTotal(s.lines), 0)
    );
    return {
      totalCount: subcontracts.length,
      activeCount: active.length,
      pendingApprovalCount: pendingApproval.length,
      pendingOfficeReviewCount: pendingOfficeReview.length,
      pendingAdminApprovalCount: pendingAdminApproval.length,
      revisionCount: revisionAll.length,
      revisionForSiteCount: revisionForSite.length,
      revisionForOfficeCount: revisionForOffice.length,
      totalActiveValue: totalValue,
    };
  }, [subcontracts]);

  const hasAnyVisiblePrices = useMemo(
    () => subcontracts.some((s) => canViewSubcontractPrices(s, role)),
    [subcontracts, role]
  );

  const liveViewingContract = useMemo(
    () =>
      viewingContract
        ? subcontracts.find((s) => s.id === viewingContract.id) || null
        : null,
    [viewingContract, subcontracts]
  );

  const filteredContracts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subcontracts
      .filter((s) => {
        if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
        if (categoryFilter !== 'ALL' && s.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          s.contractNo.toLowerCase().includes(q) ||
          s.contractor.toLowerCase().includes(q) ||
          s.title.toLowerCase().includes(q) ||
          s.kmRange.toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          (SUBCONTRACT_STATUS_ORDER[a.status] ?? 9) -
            (SUBCONTRACT_STATUS_ORDER[b.status] ?? 9) ||
          Number(Boolean(b.isUrgent || b.createdByRole === 'site')) -
            Number(Boolean(a.isUrgent || a.createdByRole === 'site')) ||
          b.contractNo.localeCompare(a.contractNo)
      );
  }, [subcontracts, statusFilter, categoryFilter, search]);

  const openCreateModal = () => {
    if (!canCreate) return;
    setEditingContract(null);
    setContractNo(nextContractNo);
    setContractDate(getTodayIso());
    setContractor('');
    setCategory('construction');
    setVatMode('NO_VAT');
    setTitle('');
    setKmRange('');
    setRetentionRatePct('5');
    setAdvancePct('0');
    setCreditDays('');
    setWorkStartDate(getTodayIso());
    setWorkEndDate('');
    setPenaltyRatePct('0.1');
    setWarrantyMonths('12');
    setContractorSignatory('');
    setStatus(role === 'admin' ? 'ACTIVE' : 'PENDING_APPROVAL');
    setNotes('');
    setAuthorizedPayees([]);
    setDeductionRules([]);
    setLines([
      {
        id: `subl-${Date.now()}-1`,
        itemCode: '',
        description: '',
        unit: 'คิว',
        contractQty: 0,
        unitPrice: 0,
      },
    ]);
    setFormError('');
    setShowFormModal(true);
  };

  const openEditModal = (contract: SubcontractEntry) => {
    if (!canEditSubcontractByRole(contract, role, isReadOnly)) return;
    setEditingContract(contract);
    setContractNo(contract.contractNo);
    setContractDate(contract.contractDate);
    setContractor(contract.contractor);
    setCategory(contract.category);
    setVatMode(contract.vatMode);
    setTitle(contract.title);
    setKmRange(contract.kmRange);
    setRetentionRatePct(String(contract.retentionRatePct ?? 5));
    setAdvancePct(String(contract.advancePct ?? 0));
    setCreditDays(contract.creditDays ? String(contract.creditDays) : '');
    setWorkStartDate(contract.workStartDate || contract.contractDate || '');
    setWorkEndDate(contract.workEndDate || '');
    setPenaltyRatePct(
      contract.penaltyRatePct !== undefined ? String(contract.penaltyRatePct) : '0.1'
    );
    setWarrantyMonths(
      contract.warrantyMonths !== undefined
        ? String(contract.warrantyMonths)
        : contract.category === 'construction'
        ? '12'
        : '0'
    );
    setContractorSignatory(contract.contractorSignatory || '');
    if (role === 'site') {
      setStatus(contract.status === 'DRAFT' ? 'DRAFT' : 'PENDING_APPROVAL');
    } else if (role === 'office') {
      setStatus(
        contract.status === 'ACTIVE' || contract.status === 'CLOSED'
          ? contract.status
          : contract.status === 'DRAFT'
          ? 'DRAFT'
          : 'PENDING_APPROVAL'
      );
    } else {
      setStatus(
        contract.status === 'REVISION_REQUIRED' ? 'PENDING_APPROVAL' : contract.status
      );
    }
    setNotes(contract.notes);
    setDeductionRules(contract.deductionRules || []);
    setAuthorizedPayees(
      (contract.authorizedPayees || [])
        .filter(
          (ap) =>
            !ap.isPrimary &&
            normalizePartnerKey(ap.payeeName) !== normalizePartnerKey(contract.contractor)
        )
        .map((ap) => ({ ...ap }))
    );
    setLines(
      contract.lines.length > 0
        ? contract.lines.map((l) => ({ ...l }))
        : [
            {
              id: `subl-${Date.now()}-1`,
              itemCode: '',
              description: '',
              unit: 'หน่วย',
              contractQty: 0,
              unitPrice: 0,
            },
          ]
    );
    setFormError('');
    setShowFormModal(true);
  };

  useEffect(() => {
    if (!externalDocId) return;
    const target = subcontracts.find((s) => s.id === externalDocId);
    if (!target) return;
    setStatusFilter('ALL');
    setCategoryFilter('ALL');
    setSearch('');
    if (
      target.status === 'REVISION_REQUIRED' &&
      canEditSubcontractByRole(target, role, isReadOnly)
    ) {
      openEditModal(target);
    } else {
      setViewingContract(target);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDocId, externalDocSignal]);

  const openRevisionModal = (contract: SubcontractEntry) => {
    setRevisionModalTarget(contract);
    setRevisionModalReason('');
    setRevisionModalTargetRole(
      role === 'office' ? 'site' : getSubcontractRevisionTargetRole(contract)
    );
  };

  const handleContractorSelect = (nextName: string) => {
    setContractor(nextName);
    const matched = findPartnerByName(partners, nextName);
    if (matched?.creditDays && !creditDays) {
      setCreditDays(String(matched.creditDays));
    }
  };

  const handleCategoryChange = (nextCat: SubcontractCategory) => {
    setCategory(nextCat);
    if (nextCat === 'transport') {
      setRetentionRatePct('0');
      if (warrantyMonths === '12') setWarrantyMonths('0');
    } else {
      if (retentionRatePct === '0') setRetentionRatePct('5');
      if (warrantyMonths === '0') setWarrantyMonths('12');
    }
  };

  const handleLineBoqLink = (lineId: string, boqId: string) => {
    const boq = boqItems.find((b) => b.id === boqId);
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== lineId) return l;
        if (!boq) return { ...l, boqItemId: undefined };
        return {
          ...l,
          boqItemId: boq.id,
          itemCode: l.itemCode || boq.itemCode,
          description: l.description || boq.description,
          unit: boq.unit || l.unit,
        };
      })
    );
  };

  const formTotals = useMemo(() => {
    const total = computeContractTotal(lines);
    const exclVat = vatMode === 'INCL_VAT' ? round2((total * 100) / 107) : total;
    const vat = vatMode === 'INCL_VAT' ? round2(total - exclVat) : 0;
    const stampDuty = computeStampDuty(exclVat, category);
    return { total, exclVat, vat, stampDuty };
  }, [lines, vatMode, category]);

  const submitContract = (overrideStatus?: SubcontractStatus) => {
    setFormError('');
    const targetStatus: SubcontractStatus =
      overrideStatus ||
      (role === 'site' ? 'PENDING_APPROVAL' : status);
    const cleanNo = contractNo.trim();
    const cleanContractor = contractor.trim();
    const cleanTitle = title.trim();
    if (!cleanNo) {
      setFormError('กรุณาระบุเลขที่สัญญา');
      return;
    }
    if (!cleanContractor) {
      setFormError('กรุณาเลือกผู้รับเหมา / คู่สัญญา');
      return;
    }
    if (!cleanTitle) {
      setFormError('กรุณาระบุชื่องาน / ขอบเขตสัญญา');
      return;
    }
    const validLines = lines
      .map((l) => ({
        ...l,
        itemCode: l.itemCode.trim(),
        description: l.description.trim(),
        unit: l.unit.trim() || 'หน่วย',
        contractQty: Number(l.contractQty || 0),
        unitPrice: Number(l.unitPrice || 0),
      }))
      .filter((l) => l.description && l.contractQty > 0);

    if (validLines.length === 0) {
      setFormError('กรุณาระบุรายการงานและปริมาณตามสัญญาอย่างน้อย 1 รายการ');
      return;
    }

    const dupNo = subcontracts.find(
      (s) =>
        s.id !== editingContract?.id &&
        s.contractNo.trim().toLowerCase() === cleanNo.toLowerCase()
    );
    if (dupNo) {
      setFormError(`เลขที่สัญญา "${cleanNo}" ซ้ำกับสัญญาที่มีอยู่แล้ว`);
      return;
    }

    if (editingContract && editingUsage?.hasDocs) {
      const missingRefLine = editingContract.lines.find(
        (orig) =>
          editingUsage.referencedLineIds.has(orig.id) &&
          !validLines.some((vl) => vl.id === orig.id)
      );
      if (missingRefLine) {
        setFormError(
          `ไม่สามารถลบรายการ "${missingRefLine.description}" ได้ เนื่องจากมีใบตรวจรับงาน/ใบเบิกงวดอ้างอิงอยู่`
        );
        return;
      }
      const underQtyLine = validLines.find((vl) => {
        const usedQty = editingUsage.lineUsedQty.get(vl.id) || 0;
        return usedQty > 0 && vl.contractQty + 0.001 < usedQty;
      });
      if (underQtyLine) {
        const usedQty = editingUsage.lineUsedQty.get(underQtyLine.id) || 0;
        setFormError(
          `ปริมาณสัญญาของ "${underQtyLine.description}" ต้องไม่น้อยกว่ายอดตรวจรับไปแล้ว (${formatNumber(
            usedQty
          )} ${underQtyLine.unit})`
        );
        return;
      }
      if (targetStatus === 'DRAFT' || targetStatus === 'PENDING_APPROVAL') {
        setFormError(
          'ไม่สามารถย้อนสถานะกลับได้ เนื่องจากมีเอกสารตรวจรับหรือใบเบิกงวดผูกอยู่แล้ว'
        );
        return;
      }
      if (targetStatus === 'CLOSED' && editingUsage.closeBlockReason) {
        setFormError(
          `ยังไม่สามารถปิดสัญญาได้ เนื่องจากยังมีรายการค้าง: ${editingUsage.closeBlockReason}`
        );
        return;
      }
    }

    let cleanSubPayees: SubcontractAuthorizedPayee[] = [];
    if (showFinancials) {
      cleanSubPayees = authorizedPayees
        .map((ap) => ({
          ...ap,
          payeeName: ap.payeeName.trim(),
          payeeTaxId: normalizeTaxIdDigits(ap.payeeTaxId),
          payeeAddress: ap.payeeAddress?.trim() || undefined,
          relationshipNote: ap.relationshipNote?.trim() || undefined,
          isPrimary: false,
        }))
        .filter((ap) => ap.payeeName || ap.payeeTaxId || ap.payeeAddress);

      const invalidActiveSubPayee = cleanSubPayees.find(
        (ap) => ap.isActive && (!ap.payeeName || !isValidThaiTaxId(ap.payeeTaxId))
      );
      if (invalidActiveSubPayee) {
        setFormError(
          `ผู้รับเงินร่วม "${invalidActiveSubPayee.payeeName || '(ยังไม่ระบุชื่อ)'}" ต้องระบุชื่อและเลขประจำตัวผู้เสียภาษี/บัตรประชาชน 13 หลักให้ครบถ้วน เพื่อออก 50 ทวิ`
        );
        return;
      }

      const seenSubPayeeKeys = new Set<string>([normalizePartnerKey(cleanContractor)]);
      for (const ap of cleanSubPayees) {
        const nKey = normalizePartnerKey(ap.payeeName);
        if (seenSubPayeeKeys.has(nKey)) {
          setFormError(
            `ชื่อผู้รับเงินร่วม "${ap.payeeName}" ซ้ำกับผู้รับเหมาหลักหรือผู้รับเงินอื่นในสัญญาเดียวกัน`
          );
          return;
        }
        seenSubPayeeKeys.add(nKey);
      }
    }

    const payload: Omit<SubcontractEntry, 'id' | 'createdAt' | 'version'> = {
      projectId: project.id,
      contractNo: cleanNo,
      contractDate: contractDate || getTodayIso(),
      contractor: cleanContractor,
      category,
      vatMode,
      title: cleanTitle,
      kmRange: kmRange.trim(),
      retentionRatePct: Math.max(0, Number(retentionRatePct || 0)),
      advancePct: Math.max(0, Number(advancePct || 0)),
      creditDays: Number(creditDays) > 0 ? Math.round(Number(creditDays)) : undefined,
      workStartDate: workStartDate || undefined,
      workEndDate: workEndDate || undefined,
      penaltyRatePct:
        penaltyRatePct !== '' ? Math.max(0, Number(penaltyRatePct)) : undefined,
      warrantyMonths:
        warrantyMonths !== '' ? Math.max(0, Math.round(Number(warrantyMonths))) : undefined,
      contractorSignatory: contractorSignatory.trim() || undefined,
      authorizedPayees:
        showFinancials && cleanSubPayees.length > 0 ? cleanSubPayees : undefined,
      deductionRules: deductionRules
        .filter((rule) => rule.description.trim())
        .map((rule) => ({
          ...rule,
          description: rule.description.trim(),
          contractClause: rule.contractClause?.trim() || undefined,
        })),
      status: targetStatus,
      lines: validLines,
      notes: notes.trim(),
    };

    if (editingContract) {
      onUpdateSubcontract(editingContract.id, payload);
    } else {
      onSaveSubcontract(payload);
    }
    setShowFormModal(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitContract(role === 'site' ? 'PENDING_APPROVAL' : undefined);
  };

  return (
    <div className="space-y-4">
      {/* Top KPI Strip (RBAC-safe: hides project total from site) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            สัญญาผู้รับเหมาทั้งหมด
          </div>
          <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-0.5">
            {summary.totalCount} <span className="text-xs font-normal text-slate-500">สัญญา</span>
          </div>
        </div>
        <div
          className={`rounded-xl px-4 py-3 border ${
            summary.pendingApprovalCount > 0 || summary.revisionCount > 0
              ? 'bg-rose-50/70 border-rose-300'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-rose-800">
            <span>คิวตรวจยืนยัน &amp; อนุมัติ (ด่วน #1)</span>
            {(summary.pendingApprovalCount > 0 || summary.revisionCount > 0) && (
              <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px]">
                ด่วน #1
              </span>
            )}
          </div>
          <div className="text-lg font-bold text-rose-700 font-mono tabular-nums mt-0.5">
            {summary.pendingApprovalCount}{' '}
            <span className="text-xs font-normal text-slate-600">
              รออนุมัติ (Office {summary.pendingOfficeReviewCount} · Admin{' '}
              {summary.pendingAdminApprovalCount})
            </span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            อนุมัติใช้งานแล้ว (พิมพ์ A4 ได้)
          </div>
          <div className="text-lg font-bold text-emerald-700 font-mono tabular-nums mt-0.5">
            {summary.activeCount}{' '}
            <span className="text-xs font-normal text-slate-500">สัญญา</span>
          </div>
        </div>
        {showFinancials ? (
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500">
              มูลค่าสัญญาที่ใช้งานรวม
            </div>
            <div className="text-lg font-bold text-blue-700 font-mono tabular-nums mt-0.5">
              {formatCurrency(summary.totalActiveValue)}{' '}
              <span className="text-xs font-normal text-slate-500">บาท</span>
            </div>
          </div>
        ) : (
          <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex items-start gap-2 text-[11px] text-slate-600">
            <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <span>
              สิทธิ์หน้างาน (Site): บันทึกสัญญาและราคาที่ตกลงหน้างานส่งตรวจได้ (ต้องรอ Office &amp; Admin ยืนยันก่อนพิมพ์ A4 · สัญญาจากส่วนกลางซ่อนราคา)
            </span>
          </div>
        )}
      </div>

      {/* Priority #1 Urgent Alert Banner */}
      {((role === 'office' &&
        (summary.pendingOfficeReviewCount > 0 || summary.revisionForOfficeCount > 0)) ||
        (role === 'admin' && summary.pendingApprovalCount > 0) ||
        (role === 'site' &&
          (summary.revisionForSiteCount > 0 || summary.pendingApprovalCount > 0))) && (
        <div className="bg-rose-50 border border-rose-300 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-start gap-2.5 text-xs text-rose-950">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold flex flex-wrap items-center gap-1.5">
                <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px]">
                  ด่วนอันดับ 1
                </span>
                {role === 'office' && (
                  <span>
                    มีสัญญาจากหน้างานรอ Office ตรวจยืนยัน {summary.pendingOfficeReviewCount} ฉบับ
                    {summary.revisionForOfficeCount > 0
                      ? ` และถูก Admin ส่งกลับแก้ไข ${summary.revisionForOfficeCount} ฉบับ`
                      : ''}
                  </span>
                )}
                {role === 'admin' && (
                  <span>
                    มีสัญญารออนุมัติเปิดงาน &amp; ปลดล็อกพิมพ์ A4 รวม {summary.pendingApprovalCount}{' '}
                    ฉบับ (ผ่าน Office แล้ว {summary.pendingAdminApprovalCount} ฉบับ)
                  </span>
                )}
                {role === 'site' && summary.revisionForSiteCount > 0 && (
                  <span>
                    มีสัญญาที่หน้างานเสนอถูกส่งกลับแก้ไข {summary.revisionForSiteCount} ฉบับ
                    กรุณาแก้ไขส่งตรวจซ้ำ
                  </span>
                )}
                {role === 'site' &&
                  summary.revisionForSiteCount === 0 &&
                  summary.pendingApprovalCount > 0 && (
                    <span>
                      มีสัญญาหน้างานรออนุมัติ {summary.pendingApprovalCount} ฉบับ (ต้องรอ Office
                      ตรวจยืนยัน + Admin อนุมัติก่อนพิมพ์ A4 และเริ่มตรวจรับ QC)
                    </span>
                  )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {role === 'site' && summary.revisionForSiteCount > 0 ? (
              <button
                type="button"
                onClick={() => setStatusFilter('REVISION_REQUIRED')}
                className="px-3 py-1.5 text-[11px] font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg"
              >
                ดูรายการต้องแก้ไข ({summary.revisionForSiteCount})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStatusFilter('PENDING_APPROVAL')}
                className="px-3 py-1.5 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
              >
                ดูคิวด่วน #1 ({summary.pendingApprovalCount})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center gap-0.5 p-1 bg-slate-200/70 rounded-lg text-xs">
            {(
              [
                { id: 'ALL', label: 'ทุกสถานะ' },
                {
                  id: 'PENDING_APPROVAL',
                  label:
                    summary.pendingApprovalCount > 0
                      ? `รออนุมัติ (${summary.pendingApprovalCount})`
                      : 'รออนุมัติ',
                  urgent: summary.pendingApprovalCount > 0,
                },
                {
                  id: 'REVISION_REQUIRED',
                  label:
                    summary.revisionCount > 0
                      ? `แจ้งแก้ไข (${summary.revisionCount})`
                      : 'แจ้งแก้ไข',
                },
                { id: 'ACTIVE', label: 'ใช้งานอยู่' },
                { id: 'DRAFT', label: 'แบบร่าง' },
                { id: 'CLOSED', label: 'ปิดสัญญา' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusFilter(t.id)}
                className={`px-2.5 py-1 font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === t.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'urgent' in t && t.urgent
                    ? 'text-rose-700 font-semibold hover:bg-rose-50'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as 'ALL' | SubcontractCategory)
            }
            className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="ALL">ทุกประเภทสัญญา</option>
            <option value="construction">งานจ้างเหมา (WHT 3% + ประกัน 5%)</option>
            <option value="transport">งานขนส่ง (WHT 1%)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาเลขที่สัญญา / ผู้รับเหมา / งาน..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {role === 'site'
                  ? 'บันทึกสัญญาหน้างาน (ส่งตรวจด่วน)'
                  : 'สร้างสัญญาผู้รับเหมา'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Main Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <FileSignature className="w-4 h-4 text-blue-700" />
            <span>ทะเบียนสัญญาผู้รับเหมาช่วง (Subcontract Master)</span>
          </div>
          <span className="text-[11px] text-slate-500">
            แสดง {filteredContracts.length} สัญญา (เรียงงานด่วน #1 ขึ้นบนสุด)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-3 font-semibold">เลขที่สัญญา / วันที่</th>
                <th className="py-2.5 px-3 font-semibold">ผู้รับเหมา (คู่สัญญา)</th>
                <th className="py-2.5 px-3 font-semibold">ประเภท &amp; เงื่อนไข</th>
                <th className="py-2.5 px-3 font-semibold">ขอบเขตงาน / ช่วง กม.</th>
                <th className="py-2.5 px-3 font-semibold text-center">รายการ</th>
                {(showFinancials || hasAnyVisiblePrices) && (
                  <th className="py-2.5 px-3 font-semibold text-right">
                    มูลค่าสัญญา (บาท)
                  </th>
                )}
                <th className="py-2.5 px-3 font-semibold">สถานะ &amp; การยืนยัน</th>
                <th className="py-2.5 px-3 font-semibold text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredContracts.length === 0 ? (
                <tr>
                  <td
                    colSpan={showFinancials || hasAnyVisiblePrices ? 8 : 7}
                    className="py-8 text-center text-slate-400"
                  >
                    ไม่พบสัญญาผู้รับเหมาช่วงตามเงื่อนไขที่เลือก
                  </td>
                </tr>
              ) : (
                filteredContracts.map((contract) => {
                  const total = computeContractTotal(contract.lines);
                  const exclVat =
                    contract.vatMode === 'INCL_VAT'
                      ? round2((total * 100) / 107)
                      : total;
                  const stampDuty = computeStampDuty(exclVat, contract.category);
                  const partner = findPartnerByName(partners, contract.contractor);
                  const st = STATUS_BADGE[contract.status] || STATUS_BADGE.DRAFT;
                  const canSeeRowPrices = canViewSubcontractPrices(contract, role);
                  const canEditRow = canEditSubcontractByRole(contract, role, isReadOnly);
                  const canPrintRow = canPrintSubcontract(contract, role);
                  const usage = contractUsageMap.get(contract.id);
                  const isPendingOffice = isSubcontractPendingOfficeReview(contract);
                  const isSiteOriginated =
                    contract.createdByRole === 'site' || Boolean(contract.isUrgent);
                  const canOfficeVerify =
                    !isReadOnly &&
                    role === 'office' &&
                    contract.status === 'PENDING_APPROVAL' &&
                    !contract.officeReviewedBy &&
                    Boolean(onVerifySubcontract);
                  const canAdminApprove =
                    !isReadOnly &&
                    role === 'admin' &&
                    (contract.status === 'PENDING_APPROVAL' ||
                      contract.status === 'DRAFT' ||
                      contract.status === 'REVISION_REQUIRED') &&
                    Boolean(onApproveSubcontract);
                  const canRequestRevision =
                    !isReadOnly &&
                    ((role === 'office' &&
                      contract.status === 'PENDING_APPROVAL' &&
                      !contract.officeReviewedBy) ||
                      (role === 'admin' &&
                        (contract.status === 'PENDING_APPROVAL' ||
                          contract.status === 'DRAFT'))) &&
                    Boolean(onRequestSubcontractRevision);
                  const canSiteSubmitDraft =
                    !isReadOnly &&
                    role === 'site' &&
                    contract.createdByRole === 'site' &&
                    contract.status === 'DRAFT';
                  const canDeleteRow =
                    !isReadOnly &&
                    !usage?.hasDocs &&
                    (role === 'admin' ||
                      (role === 'site' &&
                        contract.createdByRole === 'site' &&
                        contract.status === 'DRAFT'));

                  return (
                    <tr
                      key={contract.id}
                      className={`hover:bg-slate-50/70 ${
                        contract.status === 'PENDING_APPROVAL'
                          ? 'bg-rose-50/30'
                          : contract.status === 'REVISION_REQUIRED'
                          ? 'bg-orange-50/30'
                          : ''
                      }`}
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-900">
                            {contract.contractNo}
                          </span>
                          {isSiteOriginated && contract.status === 'PENDING_APPROVAL' && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9.5px] font-bold">
                              ด่วน #1
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {formatThaiDate(contract.contractDate)}
                          {contract.createdByRole === 'site' && (
                            <span className="ml-1 text-blue-700 font-medium">· หน้างาน</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">
                          {contract.contractor}
                        </div>
                        {showFinancials && (
                          <div className="text-[10px] text-slate-500 font-mono">
                            {partner?.taxId ? (
                              <span>Tax ID: {partner.taxId}</span>
                            ) : (
                              <span className="text-amber-700">
                                ยังไม่ระบุเลขผู้เสียภาษีในทะเบียนคู่ค้า
                              </span>
                            )}
                          </div>
                        )}
                        {(() => {
                          const extraPayees = (contract.authorizedPayees || []).filter(
                            (ap) =>
                              ap.isActive !== false &&
                              !ap.isPrimary &&
                              normalizePartnerKey(ap.payeeName) !==
                                normalizePartnerKey(contract.contractor)
                          );
                          if (!showFinancials || extraPayees.length === 0) return null;
                          return (
                            <div className="mt-0.5 inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[10px] font-medium text-indigo-800">
                              + ผู้รับเงินร่วมใต้สัญญา {extraPayees.length} ราย (50 ทวิ)
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 text-[10px] font-semibold rounded border ${
                            contract.category === 'construction'
                              ? 'bg-blue-50 text-blue-800 border-blue-200'
                              : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                          }`}
                        >
                          {contract.category === 'construction'
                            ? 'งานจ้างเหมา (3%)'
                            : 'งานขนส่ง (1%)'}
                        </span>
                        {canSeeRowPrices && (
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {contract.vatMode === 'INCL_VAT' ? 'รวม VAT 7%' : 'ไม่มี VAT'}
                            {contract.retentionRatePct > 0
                              ? ` · ประกัน ${contract.retentionRatePct}%`
                              : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 max-w-xs">
                        <div className="font-medium text-slate-800 truncate" title={contract.title}>
                          {contract.title}
                        </div>
                        {contract.kmRange && (
                          <div className="text-[10px] text-slate-500 truncate">
                            {contract.kmRange}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono">
                        {contract.lines.length}
                      </td>
                      {(showFinancials || hasAnyVisiblePrices) && (
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {canSeeRowPrices ? (
                            <>
                              <div className="font-mono font-semibold text-slate-900 tabular-nums">
                                {formatCurrency(total)}
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono">
                                {contract.category === 'transport'
                                  ? 'ไม่เสียอากร (ขนส่ง)'
                                  : `อากร ~${formatNumber(stampDuty, 0)} บ.`}
                              </div>
                            </>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                              <Lock className="w-3 h-3" />
                              <span>ซ่อนราคาส่วนกลาง</span>
                            </span>
                          )}
                        </td>
                      )}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded border ${st.cls}`}
                            >
                              {contract.status === 'ACTIVE' && (
                                <CheckCircle2 className="w-3 h-3" />
                              )}
                              {contract.status === 'PENDING_APPROVAL' && (
                                <Clock className="w-3 h-3" />
                              )}
                              {contract.status === 'REVISION_REQUIRED' && (
                                <RotateCcw className="w-3 h-3" />
                              )}
                              {st.label}
                            </span>
                            {contract.status === 'PENDING_APPROVAL' && (
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium rounded border ${
                                  isPendingOffice
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                }`}
                              >
                                {isPendingOffice
                                  ? 'รอ Office ตรวจยืนยัน'
                                  : '✓ Office ตรวจแล้ว · รอ Admin'}
                              </span>
                            )}
                            {usage?.readyToClose && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-emerald-100 text-emerald-900 border border-emerald-300">
                                พร้อมปิดสัญญา
                              </span>
                            )}
                          </div>
                          {contract.status === 'REVISION_REQUIRED' && contract.revisionNote && (
                            <div
                              className="text-[10px] text-orange-800 max-w-[220px] truncate"
                              title={contract.revisionNote}
                            >
                              ส่งแก้ (
                              {getSubcontractRevisionTargetRole(contract) === 'site'
                                ? 'Site'
                                : 'Office'}
                              ): {contract.revisionNote}
                            </div>
                          )}
                          {usage &&
                            (contract.status === 'ACTIVE' || contract.status === 'CLOSED') && (
                              <div className="text-[10px] text-slate-500 font-mono">
                                ตรวจรับ {usage.progressPct}%
                                {showFinancials && usage.paidIpcCount > 0
                                  ? ` · จ่ายแล้ว ${usage.paidIpcCount} งวด`
                                  : ''}
                                {showFinancials && usage.remainingRetention > 0.01
                                  ? ` · ประกันค้าง ${formatCurrency(usage.remainingRetention)} บ.`
                                  : ''}
                              </div>
                            )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1">
                          {canOfficeVerify && (
                            <button
                              type="button"
                              onClick={() => onVerifySubcontract?.(contract.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded"
                            >
                              <ShieldCheck className="w-3 h-3" />
                              <span>ตรวจยืนยัน → ส่ง Admin</span>
                            </button>
                          )}
                          {canAdminApprove && (
                            <button
                              type="button"
                              onClick={() => onApproveSubcontract?.(contract.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>อนุมัติสัญญา</span>
                            </button>
                          )}
                          {canRequestRevision && (
                            <button
                              type="button"
                              onClick={() => openRevisionModal(contract)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-orange-800 bg-orange-50 hover:bg-orange-100 border border-orange-300 rounded"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>ส่งแก้</span>
                            </button>
                          )}
                          {canSiteSubmitDraft && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateSubcontract(contract.id, {
                                  projectId: contract.projectId,
                                  contractNo: contract.contractNo,
                                  contractDate: contract.contractDate,
                                  contractor: contract.contractor,
                                  category: contract.category,
                                  vatMode: contract.vatMode,
                                  title: contract.title,
                                  kmRange: contract.kmRange,
                                  retentionRatePct: contract.retentionRatePct,
                                  advancePct: contract.advancePct,
                                  creditDays: contract.creditDays,
                                  workStartDate: contract.workStartDate,
                                  workEndDate: contract.workEndDate,
                                  penaltyRatePct: contract.penaltyRatePct,
                                  warrantyMonths: contract.warrantyMonths,
                                  contractorSignatory: contract.contractorSignatory,
                                  status: 'PENDING_APPROVAL',
                                  lines: contract.lines,
                                  notes: contract.notes,
                                  attachmentDataUrl: contract.attachmentDataUrl,
                                  attachmentName: contract.attachmentName,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded"
                            >
                              <Send className="w-3 h-3" />
                              <span>ส่งตรวจ (ด่วน)</span>
                            </button>
                          )}
                          {showFinancials && !isReadOnly && usage?.readyToClose && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateSubcontract(contract.id, {
                                  projectId: contract.projectId,
                                  contractNo: contract.contractNo,
                                  contractDate: contract.contractDate,
                                  contractor: contract.contractor,
                                  category: contract.category,
                                  vatMode: contract.vatMode,
                                  title: contract.title,
                                  kmRange: contract.kmRange,
                                  retentionRatePct: contract.retentionRatePct,
                                  advancePct: contract.advancePct,
                                  creditDays: contract.creditDays,
                                  workStartDate: contract.workStartDate,
                                  workEndDate: contract.workEndDate,
                                  penaltyRatePct: contract.penaltyRatePct,
                                  warrantyMonths: contract.warrantyMonths,
                                  contractorSignatory: contract.contractorSignatory,
                                  authorizedPayees: contract.authorizedPayees,
                                  status: 'CLOSED',
                                  lines: contract.lines,
                                  notes: contract.notes,
                                  attachmentDataUrl: contract.attachmentDataUrl,
                                  attachmentName: contract.attachmentName,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>ปิดสัญญา</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setViewingContract(contract)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded"
                          >
                            <Eye className="w-3 h-3" />
                            <span>ดู</span>
                          </button>
                          {canPrintRow ? (
                            <button
                              type="button"
                              onClick={() => setPrintingContract(contract)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded"
                            >
                              <Printer className="w-3 h-3" />
                              <span>พิมพ์สัญญา</span>
                            </button>
                          ) : (showFinancials || contract.createdByRole === 'site') ? (
                            <span
                              title="ล็อกพิมพ์: ต้องผ่าน Office ตรวจยืนยันและ Admin อนุมัติเป็น ACTIVE ก่อนพิมพ์สัญญา A4"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-medium text-slate-400 bg-slate-100 border border-slate-200 rounded cursor-not-allowed"
                            >
                              <Lock className="w-3 h-3" />
                              <span>ล็อกพิมพ์</span>
                            </span>
                          ) : null}
                          {canEditRow && (
                            <button
                              type="button"
                              onClick={() => openEditModal(contract)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>แก้</span>
                            </button>
                          )}
                          {usage?.hasDocs && !isReadOnly && canEditRow ? (
                            <span
                              title={`ล็อกการลบ: มีเอกสารผูกอยู่ (${
                                usage.inspCount || 0
                              } QC / ${usage.ipcCount || 0} IPC)`}
                              className="inline-flex items-center p-1 text-slate-300 cursor-not-allowed"
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </span>
                          ) : canDeleteRow ? (
                            <button
                              type="button"
                              onClick={() => onDeleteSubcontract(contract.id)}
                              title="ลบสัญญา"
                              className="p-1 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View Detail Modal */}
      {liveViewingContract && (() => {
        const vc = liveViewingContract;
        const canSeeViewingPrices = canViewSubcontractPrices(vc, role);
        const canPrintViewing = canPrintSubcontract(vc, role);
        const canEditViewing = canEditSubcontractByRole(vc, role, isReadOnly);
        const isVcPendingOffice = isSubcontractPendingOfficeReview(vc);
        const vcTotal = computeContractTotal(vc.lines);
        const vcBadge = STATUS_BADGE[vc.status] || STATUS_BADGE.DRAFT;
        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
            onClick={() => setViewingContract(null)}
          >
            <div
              className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl text-xs"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      รายละเอียดสัญญา {vc.contractNo}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded border ${vcBadge.cls}`}
                    >
                      {vcBadge.label}
                    </span>
                    {(vc.createdByRole === 'site' || vc.isUrgent) &&
                      vc.status === 'PENDING_APPROVAL' && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                          ด่วน #1
                        </span>
                      )}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    ผู้รับเหมา: {vc.contractor} · วันที่ {formatThaiDate(vc.contractDate)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingContract(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {/* Approval Pipeline Bar */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                  <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50">
                    <div className="text-slate-500">1. ผู้จัดทำ &amp; เสนอสัญญา</div>
                    <div className="font-semibold text-slate-900 mt-0.5">
                      {vc.createdByRole === 'site'
                        ? 'วิศวกรหน้างาน (Site)'
                        : vc.createdByRole === 'admin'
                        ? 'ผู้บริหาร / Admin'
                        : 'ฝ่ายจัดซื้อ-บัญชี (Office)'}
                    </div>
                    {vc.submittedAt && (
                      <div className="text-[10px] text-slate-500">
                        ส่งเมื่อ {formatThaiDate(vc.submittedAt)}
                      </div>
                    )}
                  </div>
                  <div
                    className={`p-2.5 rounded-lg border ${
                      vc.officeReviewedBy
                        ? 'border-indigo-200 bg-indigo-50/70'
                        : vc.status === 'PENDING_APPROVAL'
                        ? 'border-amber-300 bg-amber-50'
                        : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="text-slate-500">2. Office ตรวจยืนยัน</div>
                    <div className="font-semibold text-slate-900 mt-0.5">
                      {vc.officeReviewedBy || 'รอ Office ตรวจยืนยัน'}
                    </div>
                    {vc.officeReviewedAt && (
                      <div className="text-[10px] text-slate-500">
                        ยืนยันเมื่อ {formatThaiDate(vc.officeReviewedAt)}
                      </div>
                    )}
                  </div>
                  <div
                    className={`p-2.5 rounded-lg border ${
                      vc.status === 'ACTIVE' || vc.status === 'CLOSED'
                        ? 'border-emerald-200 bg-emerald-50/70'
                        : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="text-slate-500">3. Admin อนุมัติ &amp; พิมพ์ A4</div>
                    <div className="font-semibold text-slate-900 mt-0.5">
                      {vc.status === 'ACTIVE' || vc.status === 'CLOSED'
                        ? vc.approvedBy || 'อนุมัติใช้งานแล้ว'
                        : 'รออนุมัติ (ล็อกการพิมพ์)'}
                    </div>
                    {vc.approvedAt && (
                      <div className="text-[10px] text-slate-500">
                        อนุมัติเมื่อ {formatThaiDate(vc.approvedAt)}
                      </div>
                    )}
                  </div>
                </div>

                {vc.status === 'REVISION_REQUIRED' && vc.revisionNote && (
                  <div className="p-3 bg-orange-50 border border-orange-300 rounded-lg text-[11px] text-orange-950">
                    <div className="font-bold">
                      ส่งกลับแก้ไข (ผู้รับผิดชอบ:{' '}
                      {getSubcontractRevisionTargetRole(vc) === 'site'
                        ? 'หน้างาน (Site)'
                        : 'Office'}
                      ):
                    </div>
                    <div className="mt-0.5">{vc.revisionNote}</div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div>
                    <div className="text-[11px] text-slate-500">ขอบเขตงาน</div>
                    <div className="font-semibold text-slate-900 mt-0.5">{vc.title}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">พื้นที่ / ช่วง กม.</div>
                    <div className="font-medium text-slate-800 mt-0.5">
                      {vc.kmRange || '-'}
                    </div>
                  </div>
                  {canSeeViewingPrices && (
                    <div className="sm:col-span-2 flex flex-wrap gap-4 pt-2 border-t border-slate-200 text-[11px] text-slate-700">
                      <span>
                        ประกันผลงาน: <strong>{vc.retentionRatePct}%</strong>
                      </span>
                      <span>
                        เครดิตจ่าย: <strong>{vc.creditDays || '-'} วัน</strong>
                      </span>
                      <span>
                        ค่าปรับล่าช้า:{' '}
                        <strong>{vc.penaltyRatePct ?? 0.1}%/วัน</strong>
                      </span>
                      <span>
                        มูลค่ารวม:{' '}
                        <strong className="font-mono text-blue-700">
                          {formatCurrency(vcTotal)} บาท
                        </strong>{' '}
                        ({vc.vatMode === 'INCL_VAT' ? 'รวม VAT 7%' : 'ไม่มี VAT'})
                      </span>
                    </div>
                  )}
                </div>

                {showFinancials &&
                  (vc.authorizedPayees || []).some((ap) => !ap.isPrimary) && (
                    <div className="p-3 bg-indigo-50/60 border border-indigo-200 rounded-lg space-y-1.5">
                      <div className="font-semibold text-indigo-950 text-[11px]">
                        ผู้รับเงินที่เชื่อมโยงภายใต้ผู้รับจ้างหลักตามสัญญา (Multi-Payee 50 ทวิ)
                      </div>
                      <div className="space-y-1">
                        {resolveSubcontractAuthorizedPayees(vc, partners).map((ap) => {
                          const pMatch = findPartnerByNameOrTaxId(
                            partners,
                            ap.payeeName,
                            ap.payeeTaxId
                          );
                          const pBank = getPrimaryBankAccount(pMatch);
                          return (
                            <div
                              key={ap.id}
                              className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white border border-indigo-100 rounded px-2.5 py-1.5"
                            >
                              <div>
                                <span className="font-semibold text-slate-900">
                                  {ap.payeeName}
                                </span>
                                <span className="ml-2 text-slate-500">
                                  ({ap.isPrimary ? 'ผู้รับจ้างหลัก' : ap.relationshipNote || 'ผู้รับเงินร่วม'})
                                </span>
                                <div className="text-[10.5px] text-slate-600 mt-0.5">
                                  {pBank ? (
                                    <span className="font-mono text-blue-900">
                                      {pBank.bankName} · {pBank.accountNo} ({pBank.accountName})
                                    </span>
                                  ) : (
                                    <span className="text-amber-700">
                                      ยังไม่มีบัญชีธนาคารในทะเบียนคู่ค้ากลาง
                                    </span>
                                  )}
                                  {pMatch && (
                                    <span className="ml-2 text-slate-500">
                                      {pMatch.taxDocAttachmentDataUrl ? '✓ บัตร/ภ.พ.20' : '• ไม่มีบัตร/ภ.พ.20'}{' '}
                                      {pMatch.bankBookAttachmentDataUrl ? '✓ Bookbank' : '• ไม่มี Bookbank'}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <span className="font-mono text-slate-700">
                                Tax ID: {ap.payeeTaxId || 'ยังไม่ระบุ'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2 px-3 w-12 text-center">#</th>
                        <th className="py-2 px-3">รหัส</th>
                        <th className="py-2 px-3">รายการงานตามสัญญา</th>
                        <th className="py-2 px-3 text-center">หน่วย</th>
                        <th className="py-2 px-3 text-right">ปริมาณสัญญา</th>
                        {canSeeViewingPrices && (
                          <>
                            <th className="py-2 px-3 text-right">ราคา/หน่วย</th>
                            <th className="py-2 px-3 text-right">รวมเงิน</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {vc.lines.map((l, idx) => (
                        <tr key={l.id}>
                          <td className="py-2 px-3 text-center text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-600">
                            {l.itemCode || '-'}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-900">
                            {l.description}
                          </td>
                          <td className="py-2 px-3 text-center">{l.unit}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                            {formatNumber(l.contractQty, 2)}
                          </td>
                          {canSeeViewingPrices && (
                            <>
                              <td className="py-2 px-3 text-right font-mono tabular-nums">
                                {formatCurrency(l.unitPrice)}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                                {formatCurrency(round2(l.contractQty * l.unitPrice))}
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {vc.notes && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-700">
                    <strong>หมายเหตุสัญญา:</strong> {vc.notes}
                  </div>
                )}
              </div>

              <div className="px-5 py-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
                <div className="flex flex-wrap items-center gap-2">
                  {!isReadOnly &&
                    role === 'office' &&
                    vc.status === 'PENDING_APPROVAL' &&
                    isVcPendingOffice &&
                    onVerifySubcontract && (
                      <button
                        type="button"
                        onClick={() => onVerifySubcontract(vc.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>ตรวจยืนยัน → ส่ง Admin อนุมัติ</span>
                      </button>
                    )}
                  {!isReadOnly &&
                    role === 'admin' &&
                    (vc.status === 'PENDING_APPROVAL' ||
                      vc.status === 'DRAFT' ||
                      vc.status === 'REVISION_REQUIRED') &&
                    onApproveSubcontract && (
                      <button
                        type="button"
                        onClick={() => onApproveSubcontract(vc.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>อนุมัติใช้งาน &amp; ปลดล็อกพิมพ์ A4</span>
                      </button>
                    )}
                  {!isReadOnly &&
                    ((role === 'office' &&
                      vc.status === 'PENDING_APPROVAL' &&
                      isVcPendingOffice) ||
                      (role === 'admin' &&
                        (vc.status === 'PENDING_APPROVAL' || vc.status === 'DRAFT'))) &&
                    onRequestSubcontractRevision && (
                      <button
                        type="button"
                        onClick={() => {
                          setViewingContract(null);
                          openRevisionModal(vc);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-orange-800 bg-orange-50 hover:bg-orange-100 border border-orange-300 rounded-lg"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>ส่งกลับแก้ไข</span>
                      </button>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2 ml-auto">
                  {canEditViewing && (
                    <button
                      type="button"
                      onClick={() => {
                        setViewingContract(null);
                        openEditModal(vc);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>แก้ไขสัญญา</span>
                    </button>
                  )}
                  {canPrintViewing ? (
                    <button
                      type="button"
                      onClick={() => {
                        setViewingContract(null);
                        setPrintingContract(vc);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>พิมพ์สัญญา A4</span>
                    </button>
                  ) : (showFinancials || vc.createdByRole === 'site') ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-slate-500 bg-slate-100 border border-slate-200 rounded-lg">
                      <Lock className="w-3.5 h-3.5 text-amber-600" />
                      <span>รอ Office ตรวจยืนยัน + Admin อนุมัติก่อนพิมพ์ A4</span>
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setViewingContract(null)}
                    className="px-4 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    ปิด
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Revision Modal (Office -> Site, Admin -> Site or Office) */}
      {revisionModalTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setRevisionModalTarget(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="font-semibold text-slate-900">
                ส่งกลับแก้ไขสัญญา {revisionModalTarget.contractNo}
              </div>
              <button
                type="button"
                onClick={() => setRevisionModalTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              {role === 'admin' && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    ส่งกลับให้ใครแก้ไข
                  </label>
                  <select
                    value={revisionModalTargetRole}
                    onChange={(e) =>
                      setRevisionModalTargetRole(e.target.value as 'site' | 'office')
                    }
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="site">วิศวกรหน้างาน (Site) แก้ไขแล้วส่งตรวจใหม่</option>
                    <option value="office">ฝ่ายจัดซื้อ-บัญชี (Office) ตรวจแก้เพิ่มเติม</option>
                  </select>
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  ระบุเหตุผล / จุดที่ต้องแก้ไข <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={3}
                  value={revisionModalReason}
                  onChange={(e) => setRevisionModalReason(e.target.value)}
                  placeholder="เช่น ราคาต่อหน่วยสูงกว่างบรายการปริมาณและราคา (BOQ), แก้เงื่อนไขประกันผลงานเป็น 5%..."
                  className="w-full p-2.5 border border-slate-300 rounded-lg focus:outline-none focus:border-orange-500"
                />
              </div>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevisionModalTarget(null)}
                className="px-3.5 py-1.5 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={!revisionModalReason.trim()}
                onClick={() => {
                  onRequestSubcontractRevision?.(
                    revisionModalTarget.id,
                    revisionModalReason.trim(),
                    revisionModalTargetRole
                  );
                  setRevisionModalTarget(null);
                }}
                className="px-3.5 py-1.5 font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 rounded-lg"
              >
                ยืนยันส่งกลับแก้ไข
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Modal (Site + Office + Admin) */}
      {showFormModal && canCreate && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setShowFormModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingContract
                  ? `แก้ไขสัญญา ${editingContract.contractNo}`
                  : role === 'site'
                  ? 'บันทึกสัญญาผู้รับเหมาหน้างานใหม่ (ด่วน #1)'
                  : 'สร้างสัญญาผู้รับเหมาช่วงใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="flex-1 overflow-y-auto p-5 space-y-4"
            >
              {editingContract?.status === 'REVISION_REQUIRED' &&
                editingContract.revisionNote && (
                  <div className="p-3 bg-orange-50 border border-orange-300 text-orange-950 rounded-lg">
                    <div className="font-bold">คำชี้แจงส่งกลับแก้ไข:</div>
                    <div className="mt-0.5">{editingContract.revisionNote}</div>
                  </div>
                )}

              {editingContract && editingUsage?.hasDocs && (
                <div className="p-3 bg-amber-50 border border-amber-200 text-amber-950 rounded-lg flex items-start gap-2">
                  <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>ล็อกโครงสร้างสัญญาบางส่วน:</strong> สัญญานี้มีใบตรวจรับ ({editingUsage.inspCount} ใบ)
                    {editingUsage.ipcCount > 0 ? ` และใบเบิกงวด IPC (${editingUsage.ipcCount} ใบ)` : ''} ผูกอยู่แล้ว
                    ระบบจึงล็อกเลขที่สัญญา ผู้รับเหมา ประเภท/VAT และรายการที่ถูกตรวจรับแล้วไม่ให้ลบหรือลดปริมาณต่ำกว่ายอดตรวจรับ
                  </span>
                </div>
              )}

              {formError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    เลขที่สัญญา <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingUsage?.hasDocs)}
                    value={contractNo}
                    onChange={(e) => setContractNo(e.target.value)}
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg font-mono disabled:bg-slate-100 disabled:text-slate-600"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    วันที่ทำสัญญา <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={contractDate}
                    onChange={(e) => setContractDate(e.target.value)}
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    สถานะสัญญา
                  </label>
                  {role === 'site' ? (
                    <div className="w-full h-9 px-3 border border-rose-200 rounded-lg bg-rose-50 text-rose-900 flex items-center font-semibold">
                      ส่งตรวจยืนยัน Office &amp; Admin (งานด่วน #1)
                    </div>
                  ) : role === 'office' ? (
                    editingContract &&
                    (editingContract.status === 'ACTIVE' ||
                      editingContract.status === 'CLOSED') ? (
                      <select
                        value={status}
                        onChange={(e) => setStatus(e.target.value as SubcontractStatus)}
                        className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="ACTIVE">ใช้งานอยู่ (เปิดเบิก-พิมพ์ A4 ได้)</option>
                        <option value="CLOSED">ปิดสัญญาแล้ว</option>
                      </select>
                    ) : (
                      <select
                        value={status}
                        onChange={(e) => setStatus(e.target.value as SubcontractStatus)}
                        className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="DRAFT">แบบร่าง (ยังไม่ส่ง Admin)</option>
                        <option value="PENDING_APPROVAL">
                          ตรวจยืนยันแล้ว → ส่ง Admin อนุมัติ (ด่วน #1)
                        </option>
                      </select>
                    )
                  ) : (
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as SubcontractStatus)}
                      className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="DRAFT">แบบร่าง (ยังไม่เริ่มตรวจรับ)</option>
                      <option value="PENDING_APPROVAL">
                        รออนุมัติ (ด่วน #1 · ยังล็อกพิมพ์)
                      </option>
                      <option value="ACTIVE">
                        ใช้งานอยู่ (อนุมัติแล้ว · ปลดล็อกพิมพ์ A4 &amp; QC)
                      </option>
                      <option value="CLOSED">ปิดสัญญาแล้ว</option>
                    </select>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    ผู้รับเหมา / คู่สัญญา <span className="text-rose-600">*</span>
                  </label>
                  {editingUsage?.hasDocs ? (
                    <div className="w-full h-9 px-3 border border-slate-300 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-between">
                      <span className="truncate font-medium">{contractor}</span>
                      <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </div>
                  ) : (
                    <PartnerSelectControl
                      value={contractor}
                      onChange={handleContractorSelect}
                      partners={partners}
                      partnerRole="CONTRACTOR"
                      role={role}
                      required
                      placeholder="เลือกหรือพิมพ์ค้นหาผู้รับเหมา..."
                      onQuickAddPartner={onQuickAddPartner}
                    />
                  )}
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    ช่วง กม. / พื้นที่ปฏิบัติงาน
                  </label>
                  <input
                    type="text"
                    value={kmRange}
                    onChange={(e) => setKmRange(e.target.value)}
                    placeholder="เช่น กม.14+000 - กม.19+000"
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  ชื่องาน / ขอบเขตสัญญาโดยย่อ <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="เช่น จ้างเหมาค่าแรงเทคอนกรีตฐานรากและตอม่อ"
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">
                    ประเภทสัญญา &amp; เกณฑ์ภาษี
                  </label>
                  <select
                    disabled={Boolean(editingUsage?.hasDocs)}
                    value={category}
                    onChange={(e) =>
                      handleCategoryChange(e.target.value as SubcontractCategory)
                    }
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600"
                  >
                    <option value="construction">
                      งานจ้างเหมาก่อสร้าง (WHT 3% + ประกัน 5%)
                    </option>
                    <option value="transport">
                      งานจ้างขนส่ง (WHT 1% / ไม่หักประกัน)
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    สถานะ VAT 7%
                  </label>
                  <select
                    disabled={Boolean(editingUsage?.hasDocs)}
                    value={vatMode}
                    onChange={(e) =>
                      setVatMode(e.target.value as SubcontractVatMode)
                    }
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600"
                  >
                    <option value="NO_VAT">ไม่มี VAT (บุคคล/ไม่จด VAT)</option>
                    <option value="INCL_VAT">ราคารวม VAT 7%</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    ประกันผลงาน (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="20"
                    step="0.5"
                    disabled={Boolean(editingUsage && editingUsage.ipcCount > 0)}
                    value={retentionRatePct}
                    onChange={(e) => setRetentionRatePct(e.target.value)}
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg font-mono text-right disabled:bg-slate-100 disabled:text-slate-600"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    เครดิตจ่าย (วัน)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={creditDays}
                    onChange={(e) => setCreditDays(e.target.value)}
                    placeholder="เช่น 15 / 30"
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg font-mono text-right"
                  />
                </div>
              </div>

              {/* Legal Terms for Printable Contract */}
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 bg-slate-50/70 border border-slate-200 rounded-lg p-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    วันเริ่มงานตามสัญญา
                  </label>
                  <input
                    type="date"
                    value={workStartDate}
                    onChange={(e) => setWorkStartDate(e.target.value)}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    กำหนดแล้วเสร็จ
                  </label>
                  <input
                    type="date"
                    value={workEndDate}
                    onChange={(e) => setWorkEndDate(e.target.value)}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    ค่าปรับล่าช้า (%/วัน)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="5"
                    step="0.01"
                    value={penaltyRatePct}
                    onChange={(e) => setPenaltyRatePct(e.target.value)}
                    placeholder="0.10"
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg font-mono text-right bg-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    รับประกันผลงาน (เดือน)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="60"
                    step="1"
                    value={warrantyMonths}
                    onChange={(e) => setWarrantyMonths(e.target.value)}
                    placeholder="12"
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg font-mono text-right bg-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    ผู้ลงนามฝั่งผู้รับจ้าง
                  </label>
                  <input
                    type="text"
                    value={contractorSignatory}
                    onChange={(e) => setContractorSignatory(e.target.value)}
                    placeholder="ชื่อผู้มีอำนาจเซ็น"
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              <div className="border border-amber-200 bg-amber-50/60 rounded-lg p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-amber-950">รายการหักตามสัญญา</div>
                    <p className="text-[11px] text-amber-900">
                      บันทึกรายการตามสัญญาที่ลงนามแล้ว รายการเหล่านี้จะถูกนำไปตั้งต้นใน IPC และกรอกยอดหักแยกตามงวด
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDeductionRules((prev) => [
                        ...prev,
                        {
                          id: `sub-ded-${Date.now()}-${prev.length + 1}`,
                          category: 'other',
                          description: '',
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950 bg-white hover:bg-amber-100 border border-amber-300 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มรายการตามสัญญา</span>
                  </button>
                </div>
                {deductionRules.length > 0 ? (
                  <div className="space-y-2">
                    {deductionRules.map((rule, index) => (
                      <div
                        key={rule.id}
                        className="grid grid-cols-1 sm:grid-cols-[150px_minmax(0,1fr)_180px_auto] gap-2 items-end bg-white border border-amber-100 rounded-lg p-2"
                      >
                        <div>
                          <label className="block text-[10px] font-medium text-slate-600 mb-1">
                            หมวดรายการ
                          </label>
                          <select
                            value={rule.category}
                            onChange={(e) =>
                              setDeductionRules((prev) =>
                                prev.map((item) =>
                                  item.id === rule.id
                                    ? { ...item, category: e.target.value as SubcontractDeductionRule['category'] }
                                    : item
                                )
                              )
                            }
                            className="w-full h-9 px-2 border border-slate-300 rounded-lg bg-white text-xs"
                          >
                            <option value="reserve">เงินสำรอง / ประกันเพิ่ม</option>
                            <option value="advance">เงินเบิกล่วงหน้า</option>
                            <option value="other">รายการอื่นตามสัญญา</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-medium text-slate-600 mb-1">
                            รายการตามสัญญา
                          </label>
                          <input
                            type="text"
                            value={rule.description}
                            onChange={(e) =>
                              setDeductionRules((prev) =>
                                prev.map((item) =>
                                  item.id === rule.id
                                    ? { ...item, description: e.target.value }
                                    : item
                                )
                              )
                            }
                            placeholder="ระบุชื่อตามสัญญาหรือข้อตกลง"
                            className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-medium text-slate-600 mb-1">
                            ข้อสัญญา / เอกสารอ้างอิง
                          </label>
                          <input
                            type="text"
                            value={rule.contractClause || ''}
                            onChange={(e) =>
                              setDeductionRules((prev) =>
                                prev.map((item) =>
                                  item.id === rule.id
                                    ? { ...item, contractClause: e.target.value }
                                    : item
                                )
                              )
                            }
                            placeholder="เช่น ข้อ 5.2"
                            className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-xs"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setDeductionRules((prev) => prev.filter((item) => item.id !== rule.id))
                          }
                          aria-label={`ลบรายการหักตามสัญญา ${index + 1}`}
                          className="h-9 w-9 inline-flex items-center justify-center text-rose-700 hover:bg-rose-50 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    ยังไม่มีรายการหักเพิ่มเติมที่บันทึกจากสัญญานี้
                  </p>
                )}
              </div>

              {/* Multi-Payee Authorization Under Main Contractor (Legal & 50 Tawi) */}
              {showFinancials ? (
                <div className="border border-indigo-200 bg-indigo-50/40 rounded-lg p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-indigo-950">
                        ผู้รับเงินที่เชื่อมโยงภายใต้ผู้รับจ้างหลักตามสัญญา (Multi-Payee · ป.พ.พ. &amp; 50 ทวิ)
                      </div>
                      <p className="text-[11px] text-indigo-800">
                        ผู้รับเงินทุกคนในใบเบิกงวด (IPC) ต้องผูกอยู่ใต้ผู้รับจ้างหลักของสัญญานี้ เพื่อพิมพ์ข้อตกลงยินยอมลงสัญญา ออก 50 ทวิ ตรงตัว และคืนเงินประกันตรงผู้ถูกหักเดิม (เพิ่ม/เปิด-ปิดภายหลังได้ตลอด)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setAuthorizedPayees((prev) => [
                          ...prev,
                          {
                            id: `auth-${Date.now()}-${prev.length + 1}`,
                            payeeName: '',
                            payeeTaxId: '',
                            payeeAddress: '',
                            relationshipNote: 'หัวหน้าชุดงาน / ผู้รับมอบอำนาจรับเงินแทน',
                            isPrimary: false,
                            isActive: true,
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-900 bg-white hover:bg-indigo-100 border border-indigo-300 rounded-lg shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>เพิ่มผู้รับเงินร่วมใต้สัญญา</span>
                    </button>
                  </div>

                  {/* Primary Contractor Card */}
                  {(() => {
                    const mainPartner = findPartnerByName(partners, contractor);
                    return (
                      <div className="p-2.5 bg-white border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-semibold">
                              ผู้รับจ้างหลัก
                            </span>
                            <span className="font-semibold text-slate-900">
                              {contractor.trim() || '(กรุณาเลือกผู้รับเหมา / คู่สัญญาด้านบน)'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {mainPartner?.address || 'ใช้ที่อยู่จากทะเบียนคู่ค้า'}
                          </div>
                        </div>
                        <div className="text-[11px] font-mono">
                          {isValidThaiTaxId(mainPartner?.taxId) ? (
                            <span className="text-emerald-700 font-semibold">
                              Tax ID: {mainPartner?.taxId}
                            </span>
                          ) : (
                            <span className="text-amber-700">
                              Tax ID: {mainPartner?.taxId || 'ยังไม่ได้ระบุครบ 13 หลักในทะเบียนคู่ค้า'}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  <datalist id="contractSubPayeeSuggest">
                    {partners
                      .filter((p) => p.isActive)
                      .map((p) => (
                        <option key={p.id} value={p.name} />
                      ))}
                  </datalist>

                  {authorizedPayees.length > 0 && (
                    <div className="space-y-2">
                      {authorizedPayees.map((ap, idx) => {
                        const isPayeeLocked = Boolean(
                          ap.payeeName &&
                            lockedPayeeKeysForEditing.has(normalizePartnerKey(ap.payeeName))
                        );
                        const validDigits = isValidThaiTaxId(ap.payeeTaxId);
                        return (
                          <div
                            key={ap.id}
                            className="p-2.5 bg-white border border-indigo-200 rounded-lg space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-indigo-900">
                                ผู้รับเงินร่วม #{idx + 1} (เชื่อมใต้ {contractor.trim() || 'ผู้รับจ้างหลัก'})
                              </span>
                              <div className="flex items-center gap-3">
                                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={ap.isActive}
                                    onChange={(e) =>
                                      setAuthorizedPayees((prev) =>
                                        prev.map((item) =>
                                          item.id === ap.id
                                            ? { ...item, isActive: e.target.checked }
                                            : item
                                        )
                                      )
                                    }
                                    className="rounded border-slate-300 text-indigo-700"
                                  />
                                  <span>เปิดให้เบิกงวดได้</span>
                                </label>
                                {isPayeeLocked ? (
                                  <span
                                    title="มีประวัติใบเบิกงวด (IPC) หรือเงินประกัน (RET) ในชื่อนี้แล้ว ห้ามลบ (สามารถติ๊กปิดใช้งานแทนได้)"
                                    className="inline-flex items-center gap-1 text-[10px] text-slate-500"
                                  >
                                    <Lock className="w-3 h-3" />
                                    <span>มีประวัติงวด/RET</span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setAuthorizedPayees((prev) =>
                                        prev.filter((item) => item.id !== ap.id)
                                      )
                                    }
                                    className="p-1 text-slate-400 hover:text-rose-700 rounded"
                                    title="ลบผู้รับเงินร่วม"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                              <div className="sm:col-span-4">
                                <label className="block text-[10.5px] font-medium text-slate-600 mb-0.5">
                                  ชื่อ-สกุล / นิติบุคคลผู้รับเงิน (50 ทวิ) *
                                </label>
                                <input
                                  type="text"
                                  list="contractSubPayeeSuggest"
                                  disabled={isPayeeLocked}
                                  value={ap.payeeName}
                                  onChange={(e) => {
                                    const nextName = e.target.value;
                                    const matched = findPartnerByName(partners, nextName);
                                    setAuthorizedPayees((prev) =>
                                      prev.map((item) =>
                                        item.id === ap.id
                                          ? {
                                              ...item,
                                              payeeName: nextName,
                                              payeeTaxId: matched?.taxId || item.payeeTaxId,
                                              payeeAddress: matched?.address || item.payeeAddress,
                                            }
                                          : item
                                      )
                                    );
                                  }}
                                  placeholder="เช่น นายสมชาย ใจดี"
                                  className="w-full h-8 px-2.5 border border-slate-300 rounded bg-white disabled:bg-slate-100"
                                />
                              </div>
                              <div className="sm:col-span-3">
                                <label className="block text-[10.5px] font-medium text-slate-600 mb-0.5">
                                  เลขบัตร / ผู้เสียภาษี 13 หลัก *
                                </label>
                                <input
                                  type="text"
                                  value={ap.payeeTaxId}
                                  onChange={(e) =>
                                    setAuthorizedPayees((prev) =>
                                      prev.map((item) =>
                                        item.id === ap.id
                                          ? {
                                              ...item,
                                              payeeTaxId: normalizeTaxIdDigits(e.target.value),
                                            }
                                          : item
                                      )
                                    )
                                  }
                                  placeholder="13 หลัก"
                                  className={`w-full h-8 px-2.5 border rounded font-mono bg-white ${
                                    validDigits ? 'border-emerald-300' : 'border-amber-300'
                                  }`}
                                />
                              </div>
                              <div className="sm:col-span-5">
                                <label className="block text-[10.5px] font-medium text-slate-600 mb-0.5">
                                  ความสัมพันธ์ / อำนาจรับเงินใต้ผู้รับจ้างหลัก
                                </label>
                                <input
                                  type="text"
                                  value={ap.relationshipNote || ''}
                                  onChange={(e) =>
                                    setAuthorizedPayees((prev) =>
                                      prev.map((item) =>
                                        item.id === ap.id
                                          ? { ...item, relationshipNote: e.target.value }
                                          : item
                                      )
                                    )
                                  }
                                  placeholder="เช่น หัวหน้าชุดงานเหล็ก / ผู้รับมอบอำนาจรับเงินแทน"
                                  className="w-full h-8 px-2.5 border border-slate-300 rounded bg-white"
                                />
                              </div>
                              <div className="sm:col-span-12">
                                <input
                                  type="text"
                                  value={ap.payeeAddress || ''}
                                  onChange={(e) =>
                                    setAuthorizedPayees((prev) =>
                                      prev.map((item) =>
                                        item.id === ap.id
                                          ? { ...item, payeeAddress: e.target.value }
                                          : item
                                      )
                                    )
                                  }
                                  placeholder="ที่อยู่สำหรับออกหนังสือรับรอง 50 ทวิ (ตามบัตรประชาชน / ภ.พ.20)"
                                  className="w-full h-8 px-2.5 border border-slate-200 rounded bg-slate-50/70"
                                />
                              </div>
                              {(() => {
                                const synced = findPartnerByNameOrTaxId(
                                  partners,
                                  ap.payeeName,
                                  ap.payeeTaxId
                                );
                                const pb = getPrimaryBankAccount(synced);
                                return (
                                  <div className="sm:col-span-12 text-[10.5px] text-slate-600 flex flex-wrap items-center justify-between gap-2 px-1">
                                    {synced ? (
                                      <span>
                                        <strong className="text-emerald-700">
                                          ✓ เชื่อมทะเบียนคู่ค้ากลางแล้ว:
                                        </strong>{' '}
                                        {pb
                                          ? `${pb.bankName} · ${pb.accountNo} (${pb.accountName})`
                                          : 'ยังไม่มีบัญชีรับเงิน — เพิ่มได้ที่เมนู ทะเบียนคู่ค้า & ผู้รับเหมา'}
                                      </span>
                                    ) : (
                                      <span className="text-indigo-800">
                                        ℹ เมื่อบันทึกสัญญา ระบบจะสร้างรายชื่อนี้เข้าทะเบียนคู่ค้ากลางให้อัตโนมัติ (เพิ่มบัญชีและแนบ Bookbank/บัตร ปชช. ได้ที่เมนูทะเบียนคู่ค้าฯ หรือหน้าสร้าง IPC)
                                      </span>
                                    )}
                                    {synced && (
                                      <span className="text-slate-500">
                                        {synced.taxDocAttachmentDataUrl
                                          ? '✓ มีบัตร/ภ.พ.20'
                                          : '• รอแนบบัตร/ภ.พ.20'}{' '}
                                        ·{' '}
                                        {synced.bankBookAttachmentDataUrl
                                          ? '✓ มี Bookbank'
                                          : '• รอแนบ Bookbank'}
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-3 bg-indigo-50/50 border border-indigo-200 rounded-lg text-[11px] text-indigo-900">
                  <strong>ข้อมูลผู้รับเงินร่วม &amp; ภาษี 50 ทวิ:</strong> หน้างานระบุราคาและเงื่อนไขการจ้างที่ตกลงหน้างานให้ครบถ้วน ส่วนเลขผู้เสียภาษี ภ.พ.20 / บัญชีธนาคาร และรายชื่อผู้รับเงินร่วม (Multi-Payee) ฝ่าย Office จะตรวจยืนยันเพิ่มเติมก่อนส่ง Admin อนุมัติและพิมพ์สัญญา A4
                </div>
              )}

              {/* Lines Editor */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="font-semibold text-slate-800">
                    รายการปริมาณงานและราคาตามสัญญา
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setLines((prev) => [
                        ...prev,
                        {
                          id: `subl-${Date.now()}-${prev.length + 1}`,
                          itemCode: '',
                          description: '',
                          unit: 'หน่วย',
                          contractQty: 0,
                          unitPrice: 0,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มรายการงาน</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50/70 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-2 w-40">ผูก BOQ โครงการ</th>
                        <th className="py-2 px-2 w-24">รหัส</th>
                        <th className="py-2 px-2 min-w-[200px]">รายละเอียดงาน</th>
                        <th className="py-2 px-2 w-20">หน่วย</th>
                        <th className="py-2 px-2 w-24 text-right">ปริมาณสัญญา</th>
                        <th className="py-2 px-2 w-28 text-right">ราคา/หน่วย</th>
                        <th className="py-2 px-2 w-28 text-right">รวมเงิน</th>
                        <th className="py-2 px-2 w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lines.map((line) => {
                        const rowSum = round2(
                          Number(line.contractQty || 0) * Number(line.unitPrice || 0)
                        );
                        return (
                          <tr key={line.id}>
                            <td className="p-1.5">
                              <select
                                value={line.boqItemId || ''}
                                onChange={(e) =>
                                  handleLineBoqLink(line.id, e.target.value)
                                }
                                className="w-full h-8 px-1.5 border border-slate-200 rounded bg-white text-[11px]"
                              >
                                <option value="">-- ไม่ผูก BOQ --</option>
                                {boqItems.map((b) => (
                                  <option key={b.id} value={b.id}>
                                    [{b.itemCode}] {b.description}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="p-1.5">
                              <input
                                type="text"
                                value={line.itemCode}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((item) =>
                                      item.id === line.id
                                        ? { ...item, itemCode: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                placeholder="รหัส"
                                className="w-full h-8 px-2 border border-slate-200 rounded font-mono"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="text"
                                required
                                value={line.description}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((item) =>
                                      item.id === line.id
                                        ? { ...item, description: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                placeholder="ระบุรายการงาน..."
                                className="w-full h-8 px-2 border border-slate-200 rounded"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="text"
                                required
                                value={line.unit}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((item) =>
                                      item.id === line.id
                                        ? { ...item, unit: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                className="w-full h-8 px-2 border border-slate-200 rounded text-center"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                required
                                value={line.contractQty || ''}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((item) =>
                                      item.id === line.id
                                        ? {
                                            ...item,
                                            contractQty: Number(e.target.value || 0),
                                          }
                                        : item
                                    )
                                  )
                                }
                                className="w-full h-8 px-2 border border-slate-200 rounded text-right font-mono"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                required
                                value={line.unitPrice || ''}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((item) =>
                                      item.id === line.id
                                        ? {
                                            ...item,
                                            unitPrice: Number(e.target.value || 0),
                                          }
                                        : item
                                    )
                                  )
                                }
                                className="w-full h-8 px-2 border border-slate-200 rounded text-right font-mono"
                              />
                            </td>
                            <td className="p-1.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {formatCurrency(rowSum)}
                            </td>
                            <td className="p-1.5 text-center">
                              {editingUsage?.referencedLineIds.has(line.id) ? (
                                <span
                                  title="รายการนี้มีใบตรวจรับ/เบิกงวดอ้างอิงอยู่ ลบไม่ได้"
                                  className="inline-flex p-1 text-slate-300 cursor-not-allowed"
                                >
                                  <Lock className="w-3.5 h-3.5" />
                                </span>
                              ) : lines.length > 1 ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLines((prev) =>
                                      prev.filter((item) => item.id !== line.id)
                                    )
                                  }
                                  className="p-1 text-slate-400 hover:text-rose-700 rounded"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ) : null}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-slate-50 border-t border-slate-200">
                      <tr>
                        <td colSpan={6} className="py-2 px-3 text-right font-semibold">
                          รวมมูลค่าสัญญา (
                          {vatMode === 'INCL_VAT' ? 'รวม VAT 7%' : 'ไม่มี VAT'})
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-blue-700 text-sm tabular-nums">
                          {formatCurrency(formTotals.total)}
                        </td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">
                    หมายเหตุสัญญา / เงื่อนไขเพิ่มเติม
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="เช่น เงื่อนไขงวดงาน หักคืนล่วงหน้า ฯลฯ"
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="bg-blue-50/70 border border-blue-200 rounded-lg px-3 py-2 text-[11px] text-blue-900">
                  {category === 'transport' ? (
                    <>
                      <div>
                        อากรแสตมป์:{' '}
                        <strong className="font-mono">ไม่เสียอากร</strong>
                      </div>
                      <div className="text-[10px] text-blue-700 mt-0.5">
                        สัญญาขนส่งไม่เข้าข่ายลักษณะตราสาร 4 (จ้างทำของ)
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        อากรแสตมป์ (1 บ. / 1,000 บ.):{' '}
                        <strong className="font-mono">
                          {formatNumber(formTotals.stampDuty, 0)} บาท
                        </strong>
                      </div>
                      <div className="text-[10px] text-blue-700 mt-0.5">
                        ผู้รับจ้างรับผิดชอบตามยอดก่อน VAT ({formatCurrency(formTotals.exclVat)} บ.)
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="px-4 py-2 text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                {role === 'site' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => submitContract('DRAFT')}
                      className="px-4 py-2 font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      บันทึกแบบร่าง
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>ส่งตรวจยืนยัน (ด่วน #1)</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="submit"
                    className="px-4 py-2 font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    {editingContract ? 'บันทึกการแก้ไขสัญญา' : 'บันทึกสัญญาผู้รับเหมา'}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable A4 Subcontract Agreement (Pre-Print Lock: ACTIVE / CLOSED only) */}
      {printingContract && canPrintSubcontract(printingContract, role) && (
        <PrintSubcontractModal
          project={project}
          contract={printingContract}
          partner={findPartnerByName(partners, printingContract.contractor)}
          partners={partners}
          onClose={() => setPrintingContract(null)}
        />
      )}
    </div>
  );
};
