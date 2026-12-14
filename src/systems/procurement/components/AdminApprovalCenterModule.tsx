import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  BillingAuditDoc,
  DeliveryOrder,
  IpcPaymentDoc,
  NavigationSection,
  PartnerMasterEntry,
  PurchaseOrder,
  PurchaseRequisition,
  UserRole,
} from '../types/procurement';
import {
  computeBillingPoAudit,
  formatCurrency,
  formatThaiDate,
  getDoVerificationStatus,
  getTodayIso,
  resolvePrChainForDos,
  round2,
} from '../utils/formatters';
import {
  findPartnerByNameOrTaxId,
  getPartnerTaxComplianceIssues,
} from '../utils/partnerUtils';
import { DocRefBadge } from '../contexts/DocAttachmentContext';

interface AdminApprovalCenterModuleProps {
  role: UserRole;
  isReadOnly?: boolean;
  purchaseRequisitions: PurchaseRequisition[];
  purchaseOrders: PurchaseOrder[];
  deliveryOrders: DeliveryOrder[];
  billingDocs: BillingAuditDoc[];
  ipcDocs: IpcPaymentDoc[];
  partners: PartnerMasterEntry[];
  onApproveBillingDoc: (billingDocId: string, poAuditOverrideNote?: string) => void;
  onRequestBillingRevision: (billingDocId: string, reason: string) => void;
  onApproveIpcDoc: (ipcId: string) => void;
  onRequestIpcRevision: (ipcId: string, reason: string) => void;
  onOpenBillingInAudit: (billingDocId: string) => void;
  onNavigateSection: (section: NavigationSection, docId?: string) => void;
}

type ApprovalTab = 'ALL' | 'BILLING' | 'IPC';
type HealthFilter = 'ALL' | 'CLEAN_ONLY' | 'FLAGGED_ONLY';

export const AdminApprovalCenterModule: React.FC<AdminApprovalCenterModuleProps> = ({
  role,
  isReadOnly = false,
  purchaseRequisitions,
  purchaseOrders,
  deliveryOrders,
  billingDocs,
  ipcDocs,
  partners,
  onApproveBillingDoc,
  onRequestBillingRevision,
  onApproveIpcDoc,
  onRequestIpcRevision,
  onOpenBillingInAudit,
  onNavigateSection,
}) => {
  const isAdmin = role === 'admin';
  const todayIso = getTodayIso();

  const [activeTab, setActiveTab] = useState<ApprovalTab>('ALL');
  const [healthFilter, setHealthFilter] = useState<HealthFilter>('ALL');
  const [search, setSearch] = useState('');
  const [revisionModal, setRevisionModal] = useState<{
    kind: 'BILLING' | 'IPC';
    id: string;
    docNo: string;
    title: string;
  } | null>(null);
  const [revisionReason, setRevisionReason] = useState('');
  const [overrideModal, setOverrideModal] = useState<{
    billId: string;
    docNo: string;
    issues: string[];
  } | null>(null);
  const [overrideNoteInput, setOverrideNoteInput] = useState('');
  const [actionError, setActionError] = useState('');

  const billingReviews = useMemo(() => {
    const doById = new Map<string, DeliveryOrder>();
    deliveryOrders.forEach((d) => doById.set(d.id, d));

    return billingDocs
      .filter((b) => b.status === 'รอตรวจ (มี RR)')
      .map((bill) => {
        const matchedDos = bill.deliveryOrderIds
          .map((id) => doById.get(id))
          .filter((d): d is DeliveryOrder => Boolean(d));
        const trace = resolvePrChainForDos(matchedDos, purchaseOrders, purchaseRequisitions);
        const poAudit =
          bill.billingLeg === 'material' && bill.materialTrack !== 'fuel'
            ? computeBillingPoAudit(matchedDos, deliveryOrders, purchaseOrders)
            : null;
        const partner = findPartnerByNameOrTaxId(partners, bill.supplier);
        const compliance = getPartnerTaxComplianceIssues(partner, {
          hasVat: bill.hasVat,
          whtRate: bill.whtRate,
          paymentMethod: bill.paymentMethod,
        });
        const unverifiedDos = matchedDos.filter(
          (d) => getDoVerificationStatus(d) !== 'VERIFIED'
        );
        const hasDiff = Math.abs(Number(bill.diffAmount || 0)) >= 0.01;
        const netPay = round2(Number(bill.totalNet || 0) - Number(bill.whtAmount || 0));

        const flagReasons: string[] = [];
        if (poAudit?.hasCriticalVariance) {
          flagReasons.push('พบส่วนต่างราคา/จำนวนเกิน PO');
        } else if (poAudit && poAudit.issues.length > 0) {
          flagReasons.push('มี DO ยังไม่ผูก PO');
        }
        if (unverifiedDos.length > 0) {
          flagReasons.push(`มี DO ${unverifiedDos.length} ใบยังรอ Office ตรวจรับ`);
        }
        if (hasDiff) {
          flagReasons.push(`ยอดระบบ ≠ หน้าบิล (${formatCurrency(bill.diffAmount)})`);
        }
        if (compliance.warnings.length > 0) {
          flagReasons.push('ข้อมูลภาษี/บัญชีคู่ค้าไม่ครบ');
        }
        if (trace.earlyDoCountWithoutPo > 0 && (!poAudit || poAudit.issues.length === 0)) {
          flagReasons.push(`มี DO ${trace.earlyDoCountWithoutPo} ใบยังไม่ผูก PO`);
        }

        const isClean = flagReasons.length === 0;
        const dueTarget = bill.scheduledPayDate || bill.dueDate;
        const isOverdue = Boolean(dueTarget && dueTarget < todayIso);

        return {
          bill,
          matchedDos,
          trace,
          poAudit,
          unverifiedDos,
          compliance,
          hasDiff,
          netPay,
          flagReasons,
          isClean,
          isOverdue,
          dueTarget,
        };
      })
      .sort((a, b) => (a.bill.rrDate || a.bill.billDate).localeCompare(b.bill.rrDate || b.bill.billDate));
  }, [billingDocs, deliveryOrders, purchaseOrders, purchaseRequisitions, partners, todayIso]);

  const ipcReviews = useMemo(
    () =>
      ipcDocs
        .filter((ipc) => ipc.status === 'DRAFT' || ipc.status === 'REVISION_REQUIRED')
        .map((ipc) => {
          const flagReasons: string[] = [];
          if (!ipc.isPrintVerified) {
            flagReasons.push('ยังไม่ติ๊กตรวจ Pre-Print Audit');
          }
          if (ipc.status === 'REVISION_REQUIRED') {
            flagReasons.push('อยู่ในสถานะแจ้งแก้ไข (รอปรับ)');
          }
          const isClean = flagReasons.length === 0;
          const dueTarget = ipc.scheduledPayDate || ipc.dueDate;
          const isOverdue = Boolean(dueTarget && dueTarget < todayIso);
          return { ipc, flagReasons, isClean, isOverdue, dueTarget };
        })
        .sort((a, b) => a.ipc.ipcDate.localeCompare(b.ipc.ipcDate)),
    [ipcDocs, todayIso]
  );

  const summary = useMemo(() => {
    const billTotal = round2(billingReviews.reduce((s, r) => s + r.netPay, 0));
    const ipcTotal = round2(ipcReviews.reduce((s, r) => s + Number(r.ipc.netPayable || 0), 0));
    const cleanBillCount = billingReviews.filter((r) => r.isClean).length;
    const flaggedBillCount = billingReviews.length - cleanBillCount;
    return {
      totalAmount: round2(billTotal + ipcTotal),
      totalCount: billingReviews.length + ipcReviews.length,
      billCount: billingReviews.length,
      billTotal,
      cleanBillCount,
      flaggedBillCount,
      ipcCount: ipcReviews.length,
      ipcTotal,
    };
  }, [billingReviews, ipcReviews]);

  const q = search.trim().toLowerCase();

  const visibleBills = useMemo(
    () =>
      billingReviews.filter((r) => {
        if (healthFilter === 'CLEAN_ONLY' && !r.isClean) return false;
        if (healthFilter === 'FLAGGED_ONLY' && r.isClean) return false;
        if (!q) return true;
        return (
          r.bill.docNo.toLowerCase().includes(q) ||
          (r.bill.rrNo || '').toLowerCase().includes(q) ||
          r.bill.supplier.toLowerCase().includes(q) ||
          r.bill.invoiceNo.toLowerCase().includes(q) ||
          r.trace.linkedPos.some((po) => po.orderNo.toLowerCase().includes(q)) ||
          r.trace.linkedPrs.some((pr) => pr.prNo.toLowerCase().includes(q))
        );
      }),
    [billingReviews, healthFilter, q]
  );

  const visibleIpcs = useMemo(
    () =>
      ipcReviews.filter((r) => {
        if (healthFilter === 'CLEAN_ONLY' && !r.isClean) return false;
        if (healthFilter === 'FLAGGED_ONLY' && r.isClean) return false;
        if (!q) return true;
        return (
          r.ipc.docNo.toLowerCase().includes(q) ||
          r.ipc.contractNo.toLowerCase().includes(q) ||
          r.ipc.contractor.toLowerCase().includes(q) ||
          r.ipc.payeeName.toLowerCase().includes(q)
        );
      }),
    [ipcReviews, healthFilter, q]
  );

  const handleClickApproveBill = (item: (typeof billingReviews)[number]) => {
    setActionError('');
    if (
      item.bill.materialTrack === 'general' &&
      item.poAudit?.hasCriticalVariance &&
      !(item.bill.poAuditOverrideNote || '').trim()
    ) {
      setOverrideModal({
        billId: item.bill.id,
        docNo: item.bill.docNo,
        issues: item.poAudit.issues,
      });
      setOverrideNoteInput('');
      return;
    }
    try {
      onApproveBillingDoc(item.bill.id, item.bill.poAuditOverrideNote);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'ไม่สามารถอนุมัติวางบิลได้');
    }
  };

  return (
    <div className="space-y-4">
      {!isAdmin && (
        <div className="px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            โหมดดูข้อมูล — เฉพาะสิทธิ์ <strong>Admin / ผู้บริหาร</strong> เท่านั้นที่ตรวจและอนุมัติเอกสารจัดซื้อจากหน้านี้ได้
          </span>
        </div>
      )}

      {actionError && (
        <div className="px-4 py-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-center justify-between gap-2">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError('')} className="p-0.5">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3 KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="px-4 py-3.5 space-y-1">
          <div className="text-[11px] font-medium text-slate-500">ยอดเอกสารจัดซื้อรอตรวจ</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-slate-900">
            {formatCurrency(summary.totalAmount, true)}
          </div>
          <div className="text-[11px] text-slate-500">
            รวมทั้งหมด {summary.totalCount} รายการ
          </div>
        </div>

        <div className="px-4 py-3.5 space-y-1">
          <div className="text-[11px] font-medium text-slate-500">
            วางบิล VR/FRT (มี RR รอตรวจ)
          </div>
          <div className="text-xl font-semibold font-mono tabular-nums text-blue-800">
            {formatCurrency(summary.billTotal, true)}
          </div>
          <div className="text-[11px] flex items-center gap-2">
            <span className="text-emerald-700 font-medium">ปกติ {summary.cleanBillCount}</span>
            <span className="text-slate-300">·</span>
            <span className={summary.flaggedBillCount > 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'}>
              มีประเด็น {summary.flaggedBillCount}
            </span>
          </div>
        </div>

        <div className="px-4 py-3.5 space-y-1">
          <div className="text-[11px] font-medium text-slate-500">ใบเบิกงวดผู้รับเหมา (IPC) รอตรวจ</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-indigo-800">
            {formatCurrency(summary.ipcTotal, true)}
          </div>
          <div className="text-[11px] text-slate-500">
            {summary.ipcCount} งวด (ร่าง / รอปรับแก้)
          </div>
        </div>

      </div>

      {/* Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-0.5 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                { id: 'ALL', label: `ทั้งหมด (${summary.totalCount})` },
                { id: 'BILLING', label: `ใบวางบิลค่าวัสดุ/ขนส่ง (VR / FRT) (${summary.billCount})` },
                { id: 'IPC', label: `ใบเบิกงวดผู้รับเหมา (IPC) (${summary.ipcCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-0.5 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                { id: 'ALL', label: 'ทุกสถานะ' },
                { id: 'CLEAN_ONLY', label: 'พร้อมอนุมัติ (ไม่พบประเด็น)' },
                { id: 'FLAGGED_ONLY', label: 'พบประเด็น / เลยกำหนด' },
              ] as const
            ).map((hf) => (
              <button
                key={hf.id}
                type="button"
                onClick={() => setHealthFilter(hf.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  healthFilter === hf.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {hf.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาเลขที่ใบวางบิล, เลขรับเอกสาร (RR), ใบสั่งซื้อ (PO), ใบขอสั่งซื้อ (PR), คู่ค้า, ผู้รับเหมา..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>
      </div>

      {/* Section 1: Billing VR/FRT (with RR) */}
      {(activeTab === 'ALL' || activeTab === 'BILLING') && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
              1. ชุดวางบิลค่าวัสดุ / ค่าบรรทุก (ลง RR แล้ว รอตรวจเอกสารจัดซื้อ)
            </h2>
            <button
              type="button"
              onClick={() => onNavigateSection('billing_audit')}
              className="text-[11px] text-blue-700 hover:underline inline-flex items-center gap-1"
            >
              <span>เปิดหน้าตรวจวางบิลเต็มรูปแบบ</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>

          {visibleBills.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-6 text-center text-xs text-slate-500">
              ไม่มีชุดวางบิล VR/FRT ที่รอ Admin อนุมัติในเงื่อนไขที่เลือก
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleBills.map((item) => {
                const { bill, trace, netPay, isClean, flagReasons, isOverdue, dueTarget } = item;
                return (
                  <div
                    key={bill.id}
                    className={`bg-white border rounded-lg p-4 space-y-3 text-xs ${
                      isClean ? 'border-slate-200' : 'border-amber-300'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <DocRefBadge kind="billing" docNo={bill.docNo} docId={bill.id} />
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-semibold">
                            RR: <DocRefBadge kind="payment" docNo={bill.rrNo || '-'} docId={bill.id} />
                          </span>
                          <span className="font-semibold text-slate-900">{bill.supplier}</span>
                          {bill.invoiceNo && (
                            <span className="text-slate-500 font-mono text-[11px]">
                              (บิลคู่ค้า: {bill.invoiceNo})
                            </span>
                          )}
                          {isClean ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-medium">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>ตรวจสอบครบ · พร้อมอนุมัติ</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-medium">
                              <AlertTriangle className="w-3 h-3" />
                              <span>พบประเด็น ({flagReasons.length})</span>
                            </span>
                          )}
                        </div>

                        {/* Upstream PR -> PO Express -> DO Trace */}
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5">
                          <span className="font-semibold text-slate-700">สายเอกสาร:</span>
                          {trace.linkedPrs.length > 0 ? (
                            trace.linkedPrs.map((pr, idx) => (
                              <React.Fragment key={pr.id}>
                                {idx > 0 && <span className="text-slate-300">,</span>}
                                <span className="inline-flex items-center gap-1">
                                  <DocRefBadge kind="pr" docNo={pr.prNo} docId={pr.id} />
                                  <span className="text-slate-500">({pr.requester || '-'})</span>
                                </span>
                              </React.Fragment>
                            ))
                          ) : (
                            <span className="text-slate-400">PO ตรง (ไม่มี PR)</span>
                          )}
                          <ArrowRight className="w-3 h-3 text-slate-400" />
                          {trace.linkedPos.length > 0 ? (
                            trace.linkedPos.map((po, idx) => (
                              <React.Fragment key={po.id}>
                                {idx > 0 && <span className="text-slate-300">,</span>}
                                <span className="inline-flex items-center gap-1">
                                  <DocRefBadge kind="po" docNo={po.orderNo} docId={po.id} />
                                  <span className="text-slate-500">
                                    ({formatThaiDate(po.expressPoDate || po.orderDate)})
                                  </span>
                                </span>
                              </React.Fragment>
                            ))
                          ) : (
                            <span className="text-amber-700 font-medium">ยังไม่ผูก PO</span>
                          )}
                          <ArrowRight className="w-3 h-3 text-slate-400" />
                          <span className="inline-flex flex-wrap items-center gap-1">
                            <span>รับ DO ({item.matchedDos.length}):</span>
                            {item.matchedDos.slice(0, 4).map((d) => (
                              <DocRefBadge key={d.id} kind="do" docNo={d.receiptNo} docId={d.id} />
                            ))}
                            {item.matchedDos.length > 4 && (
                              <span className="text-slate-500">+{item.matchedDos.length - 4}</span>
                            )}
                          </span>
                          <ArrowRight className="w-3 h-3 text-slate-400" />
                          <span className="font-mono font-semibold text-blue-800">{bill.docNo}</span>
                        </div>

                        {!isClean && (
                          <div className="flex flex-wrap gap-1.5 text-[11px] text-amber-900">
                            {flagReasons.map((reason, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200"
                              >
                                • {reason}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Right Money + Decision Buttons */}
                      <div className="flex flex-col sm:flex-row lg:flex-col lg:items-end justify-between gap-2 shrink-0">
                        <div className="text-left lg:text-right">
                          <div className="text-[11px] text-slate-500">
                            ยอดสุทธิโอนจ่ายจริง{' '}
                            {dueTarget ? (
                              <span className={isOverdue ? 'text-rose-700 font-semibold' : ''}>
                                · ครบกำหนด {formatThaiDate(dueTarget)}
                              </span>
                            ) : null}
                          </div>
                          <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                            {formatCurrency(netPay, true)}
                          </div>
                          {bill.whtAmount > 0 && (
                            <div className="text-[10.5px] font-mono text-slate-500">
                              รวม VAT {formatCurrency(bill.totalNet)} − WHT {formatCurrency(bill.whtAmount)}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenBillingInAudit(bill.id)}
                            className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg"
                          >
                            เปิดดูรายละเอียด
                          </button>
                          {isAdmin && !isReadOnly && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setRevisionReason('');
                                  setRevisionModal({
                                    kind: 'BILLING',
                                    id: bill.id,
                                    docNo: bill.docNo,
                                    title: `แจ้งแก้ไขวางบิล ${bill.docNo}`,
                                  });
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>แจ้งแก้ไข</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleClickApproveBill(item)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>อนุมัติส่ง Finance</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Section 2: IPC Approvals */}
      {(activeTab === 'ALL' || activeTab === 'IPC') && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
              2. ใบเบิกงวดผู้รับเหมา (IPC) รอตรวจสอบ / อนุมัติส่งต่อ
            </h2>
            <button
              type="button"
              onClick={() => onNavigateSection('ipc_payments')}
              className="text-[11px] text-blue-700 hover:underline inline-flex items-center gap-1"
            >
              <span>เปิดหน้าใบเบิกงวดผู้รับเหมา (IPC)</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>

          {visibleIpcs.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-6 text-center text-xs text-slate-500">
              ไม่มีใบเบิกงวด (IPC) ค้างรออนุมัติในเงื่อนไขที่เลือก
            </div>
          ) : (
            <div className="space-y-2">
              {visibleIpcs.map(({ ipc, flagReasons, isClean, isOverdue, dueTarget }) => (
                <div
                  key={ipc.id}
                  className={`bg-white border rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 text-xs ${
                    isClean ? 'border-slate-200' : 'border-amber-300'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900">{ipc.docNo}</span>
                      <span className="text-slate-500 font-mono">
                        สัญญา {ipc.contractNo} · {ipc.ipcPeriod}
                      </span>
                      <span className="font-semibold text-slate-900">ผู้รับเงิน: {ipc.payeeName}</span>
                      {isClean ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-medium">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Pre-Print ครบ · พร้อมอนุมัติ</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 text-[11px]">
                          <AlertTriangle className="w-3 h-3" />
                          <span>{flagReasons.join(' · ')}</span>
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-600 font-mono flex flex-wrap gap-3">
                      <span>มูลค่างาน {formatCurrency(ipc.workExclVat)}</span>
                      <span>หักวัสดุ/อื่นๆ -{formatCurrency(ipc.deductMaterialTotal)}</span>
                      <span>ประกันผลงาน -{formatCurrency(ipc.retentionWithheld)}</span>
                      {dueTarget && (
                        <span className={isOverdue ? 'text-rose-700 font-semibold' : ''}>
                          กำหนดจ่าย {formatThaiDate(dueTarget)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="text-right mr-2">
                      <div className="text-[10.5px] text-slate-500">สุทธิเบิกจ่าย</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        {formatCurrency(ipc.netPayable, true)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigateSection('ipc_payments', ipc.id)}
                      className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg"
                    >
                      เปิดหน้า IPC
                    </button>
                    {isAdmin && !isReadOnly && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setRevisionReason('');
                            setRevisionModal({
                              kind: 'IPC',
                              id: ipc.id,
                              docNo: ipc.docNo,
                              title: `แจ้งแก้ไขใบเบิกงวด ${ipc.docNo}`,
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>แจ้งแก้ไข</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onApproveIpcDoc(ipc.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>อนุมัติใบเบิกงวดผู้รับเหมา (IPC)</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Modal: Request Revision */}
      {revisionModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setRevisionModal(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-3 shadow-xl text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">{revisionModal.title}</h3>
              <button
                type="button"
                onClick={() => setRevisionModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-600">
              ระบุจุดที่ต้องปรับแก้ไขเพื่อส่งกลับให้ฝ่ายจัดซื้อ/บัญชีแก้ไขใหม่
            </p>
            <textarea
              rows={3}
              value={revisionReason}
              onChange={(e) => setRevisionReason(e.target.value)}
              placeholder="เช่น ยอดในใบวางบิลไม่ตรงกับเอกสารรับ-เบิกวัสดุ / ราคาเกินใบสั่งซื้อ / เอกสารแนบไม่ครบ"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevisionModal(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={!revisionReason.trim()}
                onClick={() => {
                  const reason = revisionReason.trim();
                  if (!reason) return;
                  if (revisionModal.kind === 'BILLING') {
                    onRequestBillingRevision(revisionModal.id, reason);
                  } else {
                    onRequestIpcRevision(revisionModal.id, reason);
                  }
                  setRevisionModal(null);
                }}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg disabled:opacity-40"
              >
                ยืนยันส่งกลับแก้ไข
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: PO Critical Variance Override Note */}
      {overrideModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setOverrideModal(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-3 shadow-xl text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-rose-900">
                ยืนยันอนุมัติส่วนต่างเทียบ PO ({overrideModal.docNo})
              </h3>
              <button
                type="button"
                onClick={() => setOverrideModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-rose-800 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
              {overrideModal.issues.map((msg, i) => (
                <li key={i}>{msg}</li>
              ))}
            </ul>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                เหตุผลอนุมัติส่วนต่างเทียบ PO <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={overrideNoteInput}
                onChange={(e) => setOverrideNoteInput(e.target.value)}
                placeholder="เช่น อนุมัติรับเกินหน้างาน / ราคาเหล็กปรับตามตลาด"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOverrideModal(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={!overrideNoteInput.trim()}
                onClick={() => {
                  const note = overrideNoteInput.trim();
                  if (!note) return;
                  onApproveBillingDoc(overrideModal.billId, note);
                  setOverrideModal(null);
                }}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-40"
              >
                ยืนยันอนุมัติส่ง Finance
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
