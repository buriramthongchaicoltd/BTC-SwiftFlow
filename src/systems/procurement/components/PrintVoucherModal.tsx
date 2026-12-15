import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import {
  BillingAuditDoc,
  ContractorDeductionDoc,
  DeliveryOrder,
  MaterialIssueRecord,
  PartnerMasterEntry,
  Project,
} from '../types/procurement';
import {
  formatNumber,
  formatThaiDate,
  getDoDeductTotal,
  getDoFreightTotal,
  getDoTotalExclVat,
  getDoTotalQty,
} from '../utils/formatters';
import {
  findPartnerByNameOrTaxId,
  getPartnerBranchDisplay,
  getPartnerPndFormLabel,
  getPrimaryBankAccount,
} from '../utils/partnerUtils';
import { useCompanyMaster } from '../contexts/CompanyMasterContext';
import { PrintCompanyOverrideSelect } from './CompanyLetterhead';
import {
  BackchargeVoucherItem,
  MaterialBackchargeTemplate,
  SupplierBillingSlipItem,
  SupplierBillingSlipTemplate,
} from '../../finance/components/documents/AdditionalDocumentForms';
import { toDocumentCompanyInfo } from '../../finance/components/documents/types';

interface PrintVoucherModalProps {
  mode: 'billing' | 'deduct';
  project: Project;
  billingDoc?: BillingAuditDoc;
  deductDoc?: ContractorDeductionDoc;
  linkedDos: DeliveryOrder[];
  linkedIssues?: MaterialIssueRecord[];
  allDeliveryOrders?: DeliveryOrder[];
  partners?: PartnerMasterEntry[];
  onClose: () => void;
}

export const PrintVoucherModal: React.FC<PrintVoucherModalProps> = ({
  mode,
  project,
  billingDoc,
  deductDoc,
  linkedDos,
  linkedIssues = [],
  allDeliveryOrders = [],
  partners = [],
  onClose,
}) => {
  useEffect(() => {
    document.body.classList.add('printing-voucher');
    return () => {
      document.body.classList.remove('printing-voucher');
    };
  }, []);

  const { companies, resolveCompany } = useCompanyMaster();
  const [overrideCompanyId, setOverrideCompanyId] = useState('');
  const projectCompany = resolveCompany(project);
  const activeCompany = resolveCompany(project, overrideCompanyId || undefined);

  const doById = useMemo(() => {
    const map = new Map<string, DeliveryOrder>();
    linkedDos.forEach((d) => map.set(d.id, d));
    allDeliveryOrders.forEach((d) => map.set(d.id, d));
    return map;
  }, [linkedDos, allDeliveryOrders]);

  const matchedPartner =
    mode === 'billing' && billingDoc
      ? findPartnerByNameOrTaxId(partners, billingDoc.supplier)
      : mode === 'deduct' && deductDoc
      ? findPartnerByNameOrTaxId(
          partners,
          deductDoc.targetPayeeName || deductDoc.contractor,
          deductDoc.targetPayeeTaxId
        )
      : undefined;
  const billingSnap = mode === 'billing' ? billingDoc?.partnerSnapshot : undefined;
  const partnerTaxId = billingSnap?.taxId ?? matchedPartner?.taxId;
  const partnerIsVat = billingSnap?.isVatRegistered ?? matchedPartner?.isVatRegistered;
  const partnerBank =
    billingSnap?.bankName && billingSnap?.accountNo
      ? {
          bankName: billingSnap.bankName,
          accountNo: billingSnap.accountNo,
          accountName: billingSnap.accountName || '',
          matchesLegalName: billingSnap.matchesLegalName !== false,
          authorizationNote: billingSnap.authorizationNote,
        }
      : getPrimaryBankAccount(matchedPartner);
  const partnerPnd = billingSnap?.pndForm || getPartnerPndFormLabel(matchedPartner);
  const partnerBranch = billingSnap
    ? getPartnerBranchDisplay({
        taxId: billingSnap.taxId,
        branchCode: billingSnap.branchCode,
        branchName: billingSnap.branchName,
      })
    : getPartnerBranchDisplay(matchedPartner);

  const title =
    mode === 'billing'
      ? `${
          billingDoc?.billingLeg === 'freight'
            ? 'ใบรับวางบิลค่าจ้างบรรทุก'
            : billingDoc?.materialTrack === 'fuel'
            ? 'ใบรับวางบิลค่าน้ำมันเชื้อเพลิง'
            : 'ใบรับวางบิลสินค้า'
        } (${billingDoc?.docNo || '-'})`
      : `ใบสำคัญหักค่าวัสดุผู้รับเหมา (${deductDoc?.docNo || '-'})`;

  const netPayable =
    billingDoc ? billingDoc.totalNet - billingDoc.whtAmount : 0;

  const docCompany = useMemo(
    () => toDocumentCompanyInfo(activeCompany),
    [activeCompany]
  );

  const isFreight = mode === 'billing' && billingDoc?.billingLeg === 'freight';

  const billingItems = useMemo<SupplierBillingSlipItem[]>(() => {
    if (mode !== 'billing') return [];
    return linkedDos.map((d) => {
      const specSummary = d.lines.map((l) => l.description).join(', ');
      const unit = d.lines[0]?.unit || '';
      const qty = isFreight
        ? billingDoc?.useActualScaleWeight
          ? d.stoneInfo?.netScale || 0
          : d.stoneInfo?.netBill || 0
        : getDoTotalQty(d);
      const amount = isFreight
        ? getDoFreightTotal(d, Boolean(billingDoc?.useActualScaleWeight))
        : getDoTotalExclVat(d);
      return {
        doNo: d.receiptNo,
        poNo: d.orderNo || '-',
        date: formatThaiDate(d.deliveryDate),
        description: `${specSummary}${
          isFreight && d.stoneInfo?.truckPlate
            ? ` (ทะเบียน ${d.stoneInfo.truckPlate})`
            : ''
        }`,
        qtyText: `${formatNumber(qty)} ${unit}`.trim(),
        amount,
      };
    });
  }, [mode, linkedDos, isFreight, billingDoc]);

  const deductItems = useMemo<BackchargeVoucherItem[]>(() => {
    if (mode !== 'deduct') return [];
    const trackLabel = (track: DeliveryOrder['materialTrack']) =>
      track === 'concrete'
        ? 'คอนกรีต'
        : track === 'general'
        ? 'วัสดุทั่วไป'
        : track === 'fuel'
        ? 'น้ำมันเชื้อเพลิง'
        : 'หิน-ทราย';

    const doItems: BackchargeVoucherItem[] = linkedDos.map((d) => {
      const specSummary = d.lines.map((l) => l.description).join(', ');
      const unit = d.lines[0]?.unit || '';
      return {
        doNo: d.receiptNo,
        poNo: d.orderNo || '-',
        date: formatThaiDate(d.deliveryDate),
        description: `[${trackLabel(d.materialTrack)}] ${specSummary}${d.job ? ` (${d.job})` : ''}`,
        qtyText: `${formatNumber(getDoTotalQty(d))} ${unit}`.trim(),
        amount: getDoDeductTotal(d),
      };
    });

    const issueItems: BackchargeVoucherItem[] = linkedIssues.map((iss) => {
      const sourceDo = doById.get(iss.deliveryOrderId);
      return {
        doNo: `${sourceDo?.receiptNo || '-'} (เบิกคลัง)`,
        poNo: sourceDo?.orderNo || '-',
        date: formatThaiDate(iss.issueDate),
        description: `${iss.itemDescription} (${iss.job || iss.kmRange || 'แบ่งจ่าย'})`,
        qtyText: `${formatNumber(iss.issuedQty)} ${iss.unit}`.trim(),
        amount: iss.deductAmountInclVat,
      };
    });

    const extraItems: BackchargeVoucherItem[] = (deductDoc?.deductionItems || []).map((item) => ({
      doNo: 'หัก 2.1',
      poNo: item.contractClause || '-',
      date: deductDoc ? formatThaiDate(deductDoc.deductDate) : '-',
      description: `[ตามสัญญา/ข้อตกลง] ${item.description}`,
      qtyText: '1 รายการ',
      amount: item.amount,
    }));

    return [...doItems, ...issueItems, ...extraItems];
  }, [mode, linkedDos, linkedIssues, doById, deductDoc]);

  const deductExtraTotal = useMemo(
    () =>
      (deductDoc?.deductionItems || []).reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [deductDoc]
  );

  const partnerBankText = partnerBank
    ? `${partnerBank.bankName} ${partnerBank.accountNo} (${partnerBank.accountName})`
    : '';

  return createPortal(
    <div
      className="print-voucher-modal fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-xl w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden border border-slate-200 shadow-xl">
        <div className="print-voucher-toolbar flex items-center justify-between gap-3 px-5 py-3 border-b border-slate-200 bg-slate-50">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 truncate">{title}</h2>
            <p className="text-xs text-slate-500">
              พรีวิวเอกสารขนาด A4 แนวตั้งสำหรับพิมพ์หรือบันทึก PDF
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

        <div className="print-voucher-scroll flex-1 overflow-auto bg-slate-200 p-6">
          <div className="print-a4-page mx-auto w-[210mm] min-h-[297mm] bg-white shadow-sm">
            {mode === 'billing' && billingDoc ? (
              <SupplierBillingSlipTemplate
                company={docCompany}
                billingNo={billingDoc.docNo}
                invoiceNo={billingDoc.invoiceNo}
                billingPeriod={billingDoc.billingPeriod}
                billDate={formatThaiDate(billingDoc.billDate)}
                receivedDate={billingDoc.receivedDate ? formatThaiDate(billingDoc.receivedDate) : '-'}
                dueDate={formatThaiDate(billingDoc.dueDate)}
                statusText={billingDoc.status}
                rrNo={billingDoc.rrNo}
                paidDate={billingDoc.paidDate ? formatThaiDate(billingDoc.paidDate) : ''}
                paymentMethod={billingDoc.paymentMethod}
                instrumentNo={billingDoc.instrumentNo}
                instrumentDueDate={
                  billingDoc.instrumentDueDate
                    ? formatThaiDate(billingDoc.instrumentDueDate)
                    : ''
                }
                vendorName={billingDoc.supplier}
                vendorTaxId={partnerTaxId}
                vendorBranch={partnerBranch}
                vendorPnd={partnerPnd}
                isVatRegistered={partnerIsVat}
                vendorBankText={partnerBankText}
                hasBankMismatchWarning={Boolean(partnerBank && !partnerBank.matchesLegalName)}
                isPartnerSnapshot={Boolean(billingSnap)}
                projectName={`${project.code} · ${project.name}`}
                items={billingItems}
                subTotal={billingDoc.totalPreVat}
                hasVat={billingDoc.hasVat}
                vatAmount={billingDoc.vatAmount}
                whtRate={billingDoc.whtRate}
                whtAmount={billingDoc.whtAmount}
                grandTotal={billingDoc.totalNet}
                netPayable={netPayable}
                notes={billingDoc.notes}
                poAuditOverrideNote={billingDoc.poAuditOverrideNote}
                isFreight={isFreight}
              />
            ) : mode === 'deduct' && deductDoc ? (
              <MaterialBackchargeTemplate
                company={docCompany}
                backchargeNo={deductDoc.docNo}
                date={formatThaiDate(deductDoc.deductDate)}
                contractorName={deductDoc.contractor}
                targetPayeeName={deductDoc.targetPayeeName}
                targetPayeeTaxId={deductDoc.targetPayeeTaxId}
                deductPeriod={deductDoc.deductPeriod}
                docCountText={`${linkedDos.length} ใบ DO${
                  linkedIssues.length > 0 ? ` + ${linkedIssues.length} เบิกคลัง` : ''
                }${
                  (deductDoc.deductionItems || []).length > 0
                    ? ` + ${deductDoc.deductionItems!.length} รายการ 2.1`
                    : ''
                }`}
                projectName={`${project.code} · ${project.name}`}
                items={deductItems}
                calculatedTotal={deductDoc.calculatedTotal + deductExtraTotal}
                diffAmount={deductDoc.diffAmount}
                totalBackchargeAmount={deductDoc.agreedTotal + deductExtraTotal}
                notes={deductDoc.notes}
              />
            ) : null}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
