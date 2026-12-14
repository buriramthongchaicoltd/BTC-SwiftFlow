import { useMemo, useState } from 'react';
import { Transaction, Disbursement } from '../types';
import {
  formatCurrency,
  compareTransactionsDesc,
  matchesCompanyFilter,
  matchesProjectFilter,
  extractRealCompanyOptions,
  extractRealProjectOptions,
  formatDisbursementItemsSummary
} from '../utils/accounting';
import {
  useMasterData,
  isCompanyVatRegistered,
  detectPayeeEntityType
} from '../services/masterDataService';
import { formatThaiDateDisplay } from '../services/btcFlowWorkspaceService';
import {
  buildExportRangeTag,
  getDatePresetRange,
  getMonthPresetRange,
  isIsoDateInRange
} from '../utils/disbursementExport';
import {
  FileCheck2,
  Receipt,
  Landmark,
  ShieldCheck,
  Download,
  Search,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  ChevronDown
} from 'lucide-react';
import { BTCLogo } from './BTCLogo';

interface TaxSummaryViewProps {
  transactions: Transaction[];
  disbursements?: Disbursement[];
  onMarkExpressPosted?: (ids: string[]) => Promise<void> | void;
  embedded?: boolean;
  selectedCompanyLabel?: string;
  selectedProjectLabel?: string;
}

type TaxRegisterTab = 'remittance' | 'wht_register' | 'input_vat' | 'express_batch';

export function TaxSummaryView({
  transactions,
  disbursements = [],
  onMarkExpressPosted,
  embedded = false,
  selectedCompanyLabel,
  selectedProjectLabel
}: TaxSummaryViewProps) {
  const [activeRegisterTab, setActiveRegisterTab] = useState<TaxRegisterTab>('remittance');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedCompany, setSelectedCompany] = useState<string>('all');
  const [selectedProject, setSelectedProject] = useState<string>('all');
  const [whtFormFilter, setWhtFormFilter] = useState<'all' | 'pnd3' | 'pnd53' | 'pnd1'>('all');
  const [vatStatusFilter, setVatStatusFilter] = useState<'all' | 'claimable' | 'non_deductible'>('all');
  const [expressStatusFilter, setExpressStatusFilter] = useState<'all' | 'pending' | 'posted'>('all');
  const [taxMonthFilter, setTaxMonthFilter] = useState('');
  const [taxStartDate, setTaxStartDate] = useState('');
  const [taxEndDate, setTaxEndDate] = useState('');
  const [markingExpress, setMarkingExpress] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 12;

  const isInvalidTaxDateRange = Boolean(taxStartDate && taxEndDate && taxStartDate > taxEndDate);
  const taxRangeTag = buildExportRangeTag(taxStartDate, taxEndDate);

  const applyTaxDatePreset = (preset: 'all' | 'this_month' | 'last_month' | 'this_year') => {
    const range = getDatePresetRange(preset);
    setTaxStartDate(range.startDate);
    setTaxEndDate(range.endDate);
    setTaxMonthFilter(preset === 'this_month' || preset === 'last_month' ? range.startDate.slice(0, 7) : '');
    setCurrentPage(1);
  };

  const handleTaxMonthChange = (monthVal: string) => {
    setTaxMonthFilter(monthVal);
    if (!monthVal) {
      setTaxStartDate('');
      setTaxEndDate('');
    } else {
      const range = getMonthPresetRange(monthVal);
      setTaxStartDate(range.startDate);
      setTaxEndDate(range.endDate);
    }
    setCurrentPage(1);
  };

  const masterData = useMasterData();

  const payeeMapByName = useMemo(() => {
    const map = new Map<string, (typeof masterData.payees)[number]>();
    masterData.payees.forEach((p) => {
      const k = (p.name || '').trim().toLowerCase();
      if (k && !map.has(k)) map.set(k, p);
    });
    return map;
  }, [masterData.payees]);

  const companyOptions = useMemo(
    () => extractRealCompanyOptions(transactions, disbursements),
    [transactions, disbursements]
  );

  const projectOptions = useMemo(
    () => extractRealProjectOptions(transactions, disbursements, selectedCompany),
    [transactions, disbursements, selectedCompany]
  );

  const scopedTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (!embedded && selectedCompany !== 'all' && !matchesCompanyFilter(t.company, selectedCompany)) {
        return false;
      }
      if (!embedded && selectedProject !== 'all' && !matchesProjectFilter(t.project, selectedProject)) {
        return false;
      }
      return true;
    });
  }, [transactions, embedded, selectedCompany, selectedProject]);

  const scopedDisbursements = useMemo(() => {
    return disbursements.filter((d) => {
      if (!embedded && selectedCompany !== 'all' && !matchesCompanyFilter(d.company, selectedCompany)) {
        return false;
      }
      if (!embedded && selectedProject !== 'all' && !matchesProjectFilter(d.project, selectedProject)) {
        return false;
      }
      return true;
    });
  }, [disbursements, embedded, selectedCompany, selectedProject]);

  // Filter all tax and compliance transactions
  const taxRecords = useMemo(() => {
    return scopedTransactions.filter(t => {
      if (t.voidedAt) return false;
      if (!isIsoDateInRange(t.isoDate || t.date, taxStartDate, taxEndDate)) return false;
      const desc = (t.description || '').toLowerCase();
      const cat = (t.category || '').toLowerCase();
      return desc.includes('ภงด') || desc.includes('ภ.ง.ด') ||
             desc.includes('ภพ.30') || desc.includes('ภ.พ.30') ||
             desc.includes('ประกันสังคม') || desc.includes('กยศ') ||
             desc.includes('อากรแสตมป์') || desc.includes('อ.ส.9') ||
             desc.includes('ภาษี') || desc.includes('สรรพากร') ||
             cat.includes('ภาษี') || cat.includes('ประกันสังคม');
    }).map(t => {
      let taxType = 'ภาษีอื่นๆ';
      const desc = `${t.description || ''} ${t.category || ''}`;

      if (desc.includes('ภงด.1') || desc.includes('ภ.ง.ด.1')) taxType = 'ภ.ง.ด.1 (ภาษีเงินเดือน)';
      else if (desc.includes('ภงด.3') || desc.includes('ภ.ง.ด.3')) taxType = 'ภ.ง.ด.3 (หักบุคคลธรรมดา)';
      else if (desc.includes('ภงด.53') || desc.includes('ภ.ง.ด.53')) taxType = 'ภ.ง.ด.53 (หักนิติบุคคล)';
      else if (desc.includes('ภ.พ.30') || desc.includes('ภพ.30') || desc.includes('ภ.พ 30')) taxType = 'ภ.พ.30 (ภาษีมูลค่าเพิ่ม VAT)';
      else if (desc.includes('ประกันสังคม') || desc.includes('สปส')) taxType = 'เงินสมทบประกันสังคม (สปส.)';
      else if (desc.includes('กยศ')) taxType = 'เงินกู้ยืมเพื่อการศึกษา (กยศ.)';
      else if (desc.includes('ภงด.50') || desc.includes('ภ.ง.ด.50')) taxType = 'ภ.ง.ด.50 (ภาษีเงินได้นิติบุคคล)';
      else if (desc.includes('อากรแสตมป์') || desc.includes('อ.ส.9')) taxType = 'อากรแสตมป์สัญญา (อ.ส.9)';

      return {
        ...t,
        taxType
      };
    }).sort(compareTransactionsDesc);
  }, [scopedTransactions, taxStartDate, taxEndDate]);

  // Aggregate stats by tax type
  const taxGroupStats = useMemo(() => {
    const map = new Map<string, { totalPaid: number; totalRefund: number; count: number }>();
    taxRecords.forEach(t => {
      if (!map.has(t.taxType)) {
        map.set(t.taxType, { totalPaid: 0, totalRefund: 0, count: 0 });
      }
      const cur = map.get(t.taxType)!;
      cur.totalPaid += t.credit || 0;
      cur.totalRefund += t.debit || 0;
      cur.count += 1;
    });

    return Array.from(map.entries()).map(([taxType, val]) => ({
      taxType,
      totalPaid: val.totalPaid,
      totalRefund: val.totalRefund,
      netPaid: val.totalPaid - val.totalRefund,
      count: val.count
    })).sort((a, b) => b.totalPaid - a.totalPaid);
  }, [taxRecords]);

  // KPI Totals by Major Tax Group
  const kpiSummary = useMemo(() => {
    let totalPaid = 0;
    let totalRefund = 0;
    let whtTotal = 0;
    let vatTotal = 0;
    let ssoTotal = 0;

    taxRecords.forEach(t => {
      const paid = t.credit || 0;
      const refund = t.debit || 0;
      totalPaid += paid;
      totalRefund += refund;

      if (t.taxType.startsWith('ภ.ง.ด.1') || t.taxType.startsWith('ภ.ง.ด.3') || t.taxType.startsWith('ภ.ง.ด.53')) {
        whtTotal += paid;
      } else if (t.taxType.startsWith('ภ.พ.30')) {
        vatTotal += paid;
      } else if (t.taxType.includes('ประกันสังคม') || t.taxType.includes('กยศ')) {
        ssoTotal += paid;
      }
    });

    return { totalPaid, totalRefund, whtTotal, vatTotal, ssoTotal };
  }, [taxRecords]);

  // Filtered records for table
  const filteredRecords = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();

    return taxRecords.filter(t => {
      if (selectedCategory !== 'all' && t.taxType !== selectedCategory) return false;

      if (term) {
        const matchesDoc = t.docNo && t.docNo.toLowerCase().includes(term);
        const matchesDesc = t.description.toLowerCase().includes(term);
        const matchesProject = t.project && t.project.toLowerCase().includes(term);
        const matchesCompany = t.company && t.company.toLowerCase().includes(term);
        if (!matchesDoc && !matchesDesc && !matchesProject && !matchesCompany) return false;
      }

      return true;
    });
  }, [taxRecords, selectedCategory, searchTerm]);

  // Pagination
  const totalPages = Math.ceil(filteredRecords.length / itemsPerPage) || 1;
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredRecords.slice(start, start + itemsPerPage);
  }, [filteredRecords, currentPage, itemsPerPage]);

  // Export Tax CSV
  const handleExportTaxCSV = () => {
    if (filteredRecords.length === 0) return;

    const headers = [
      'วันที่',
      'เลขที่เอกสาร',
      'ประเภทภาษี',
      'บริษัท',
      'โครงการ',
      'รายละเอียด',
      'ยอดนำส่ง_Cr',
      'ยอดรับคืน_Dr'
    ];

    const rows = filteredRecords.map(r => [
      `"${formatThaiDateDisplay(r.isoDate || r.date, r.date || '')}"`,
      `"${(r.docNo || '').replace(/"/g, '""')}"`,
      `"${r.taxType}"`,
      `"${(r.company || '').replace(/"/g, '""')}"`,
      `"${(r.project || '').replace(/"/g, '""')}"`,
      `"${(r.description || '').replace(/\r\n|\r|\n/g, ' ').replace(/"/g, '""')}"`,
      r.credit || 0,
      r.debit || 0
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `tax_compliance_report${taxRangeTag}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // --- 1. Withholding Tax Register (ภ.ง.ด. 1 / 3 / 53) ---
  const whtRegisterRows = useMemo(() => {
    const rows: Array<{
      id: string;
      date: string;
      docNo: string;
      pvNo: string;
      whtBookNo: string;
      whtCertNo: string;
      whtFormType: 'pnd1' | 'pnd3' | 'pnd53';
      whtIncomeType: string;
      whtRate: number;
      payeeName: string;
      payeeTaxId: string;
      payeeBranch: string;
      payeeAddress: string;
      company: string;
      project: string;
      baseAmount: number;
      whtAmount: number;
      status: string;
      source: 'DBM' | 'GL';
    }> = [];

    const dbmIdsIncluded = new Set<string>();

    scopedDisbursements.forEach((d) => {
      if (d.status === 'cancelled' || d.status === 'rejected') return;
      const whtAmount = d.taxDeductionTotalAmount || 0;
      if (whtAmount <= 0) return;
      dbmIdsIncluded.add(d.id);

      const masterPayee = payeeMapByName.get((d.payeeName || '').trim().toLowerCase());
      const taxId = (d.payeeTaxId || masterPayee?.taxId || '').trim();
      const entityType = detectPayeeEntityType(d.payeeName, taxId, d.payeeEntityType || masterPayee?.entityType);
      const formType: 'pnd1' | 'pnd3' | 'pnd53' =
        d.whtFormType && d.whtFormType !== 'none'
          ? d.whtFormType
          : (d.expenseType || '').includes('เงินเดือน')
          ? 'pnd1'
          : entityType === 'juristic'
          ? 'pnd53'
          : 'pnd3';
      const baseAmount =
        d.subTotalAmount && d.subTotalAmount > 0
          ? d.subTotalAmount
          : Math.max(0, (d.totalAmount || 0) + whtAmount + (d.retentionTotalAmount || 0) - (d.vatTotalAmount || 0));
      const rate =
        d.whtRate && d.whtRate > 0
          ? d.whtRate
          : baseAmount > 0
          ? Math.round((whtAmount / baseAmount) * 1000) / 10
          : 0;

      rows.push({
        id: d.id,
        date: d.paymentDate || d.entryDate || '-',
        docNo: d.dbmNo || '-',
        pvNo: d.pvNo || '-',
        whtBookNo: d.whtBookNo || '-',
        whtCertNo: d.whtCertNo || '-',
        whtFormType: formType,
        whtIncomeType: d.whtIncomeType || d.expenseType || 'ค่าบริการ / จ้างทำของ',
        whtRate: rate,
        payeeName: d.payeeName || '-',
        payeeTaxId: taxId,
        payeeBranch: d.payeeBranch || masterPayee?.branch || '00000',
        payeeAddress: d.payeeAddress || masterPayee?.address || '-',
        company: d.company || '-',
        project: d.project || '-',
        baseAmount,
        whtAmount,
        status: d.status,
        source: 'DBM'
      });
    });

    scopedTransactions.forEach((t) => {
      if (t.voidedAt || t.reversedFromId) return;
      if ((t.credit || 0) <= 0 && (t.debit || 0) > 0) return;
      if (t.disbursementId && dbmIdsIncluded.has(t.disbursementId)) return;
      const whtAmount = t.whtAmount || 0;
      if (whtAmount <= 0) return;

      const masterPayee = payeeMapByName.get((t.payeeName || '').trim().toLowerCase());
      const taxId = (t.payeeTaxId || masterPayee?.taxId || '').trim();
      const entityType = detectPayeeEntityType(t.payeeName || t.description, taxId, t.payeeEntityType || masterPayee?.entityType);
      const formType: 'pnd1' | 'pnd3' | 'pnd53' =
        t.whtFormType && t.whtFormType !== 'none'
          ? t.whtFormType
          : (t.category || '').includes('เงินเดือน')
          ? 'pnd1'
          : entityType === 'juristic'
          ? 'pnd53'
          : 'pnd3';
      const baseAmount =
        t.subTotalAmount && t.subTotalAmount > 0
          ? t.subTotalAmount
          : Math.max(0, (t.credit || t.debit || 0) + whtAmount + (t.retentionAmount || 0) - (t.vatAmount || 0));
      const rate =
        t.whtRate && t.whtRate > 0
          ? t.whtRate
          : baseAmount > 0
          ? Math.round((whtAmount / baseAmount) * 1000) / 10
          : 0;

      rows.push({
        id: t.id,
        date: t.date || '-',
        docNo: t.docNo || '-',
        pvNo: t.pvNo || '-',
        whtBookNo: t.whtBookNo || '-',
        whtCertNo: t.whtCertNo || '-',
        whtFormType: formType,
        whtIncomeType: t.whtIncomeType || t.category || t.description || '-',
        whtRate: rate,
        payeeName: t.payeeName || t.description || '-',
        payeeTaxId: taxId,
        payeeBranch: t.payeeBranch || masterPayee?.branch || '00000',
        payeeAddress: t.payeeAddress || masterPayee?.address || '-',
        company: t.company || '-',
        project: t.project || '-',
        baseAmount,
        whtAmount,
        status: t.status || 'posted',
        source: 'GL'
      });
    });

    return rows.filter((r) => isIsoDateInRange(r.date, taxStartDate, taxEndDate));
  }, [scopedDisbursements, scopedTransactions, payeeMapByName, taxStartDate, taxEndDate]);

  const filteredWhtRows = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return whtRegisterRows.filter((r) => {
      if (whtFormFilter !== 'all' && r.whtFormType !== whtFormFilter) return false;
      if (!term) return true;
      return (
        r.payeeName.toLowerCase().includes(term) ||
        r.payeeTaxId.toLowerCase().includes(term) ||
        r.docNo.toLowerCase().includes(term) ||
        r.pvNo.toLowerCase().includes(term) ||
        r.whtCertNo.toLowerCase().includes(term) ||
        r.project.toLowerCase().includes(term)
      );
    });
  }, [whtRegisterRows, whtFormFilter, searchTerm]);

  const whtRegisterStats = useMemo(() => {
    let pnd3 = 0;
    let pnd53 = 0;
    let pnd1 = 0;
    let missingTaxId = 0;
    whtRegisterRows.forEach((r) => {
      if (r.whtFormType === 'pnd3') pnd3 += r.whtAmount;
      else if (r.whtFormType === 'pnd53') pnd53 += r.whtAmount;
      else pnd1 += r.whtAmount;
      if (!r.payeeTaxId || r.payeeTaxId === '-') missingTaxId += 1;
    });
    return {
      pnd3,
      pnd53,
      pnd1,
      total: pnd3 + pnd53 + pnd1,
      missingTaxId
    };
  }, [whtRegisterRows]);

  const handleExportWhtRegisterCSV = () => {
    if (filteredWhtRows.length === 0) return;
    const headers = [
      'วันที่จ่าย',
      'แบบ_ภงด',
      'เล่มที่_50ทวิ',
      'เลขที่_50ทวิ',
      'เลขที่_DBM',
      'เลขที่_PV',
      'ผู้ถูกหักภาษี',
      'เลขประจำตัวผู้เสียภาษี',
      'สาขา',
      'ที่อยู่',
      'ประเภทเงินได้',
      'ฐานเงินได้',
      'อัตรา_%',
      'ยอดภาษีหัก_ณ_ที่จ่าย',
      'บริษัท',
      'โครงการ'
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const formLabel = (f: 'pnd1' | 'pnd3' | 'pnd53') =>
      f === 'pnd1' ? 'ภ.ง.ด.1' : f === 'pnd3' ? 'ภ.ง.ด.3' : 'ภ.ง.ด.53';
    const csvRows = filteredWhtRows.map((r) =>
      [
        formatThaiDateDisplay(r.date, r.date),
        formLabel(r.whtFormType),
        r.whtBookNo,
        r.whtCertNo,
        r.docNo,
        r.pvNo,
        r.payeeName,
        r.payeeTaxId,
        r.payeeBranch,
        r.payeeAddress,
        r.whtIncomeType,
        r.baseAmount.toFixed(2),
        r.whtRate,
        r.whtAmount.toFixed(2),
        r.company,
        r.project
      ]
        .map(esc)
        .join(',')
    );
    const csvContent = '\uFEFF' + [headers.map(esc).join(','), ...csvRows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `BTC_WHT_Register${taxRangeTag}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // --- 2. Input VAT Report (รายงานภาษีซื้อ ภ.พ.30) ---
  const inputVatRows = useMemo(() => {
    const rows: Array<{
      id: string;
      taxInvoiceDate: string;
      taxInvoiceNo: string;
      docNo: string;
      pvNo: string;
      vendorName: string;
      vendorTaxId: string;
      vendorBranch: string;
      company: string;
      project: string;
      taxInvoiceType: string;
      isClaimable: boolean;
      reason: string;
      baseAmount: number;
      vatAmount: number;
    }> = [];

    const dbmIdsIncluded = new Set<string>();

    scopedDisbursements.forEach((d) => {
      if (d.status === 'cancelled' || d.status === 'rejected') return;
      const vatAmount = d.vatTotalAmount || 0;
      if (vatAmount <= 0) return;
      dbmIdsIncluded.add(d.id);

      const masterPayee = payeeMapByName.get((d.payeeName || '').trim().toLowerCase());
      const isVatCompany = isCompanyVatRegistered(d.company);
      const invType = d.taxInvoiceType || (isVatCompany ? 'full_tax_invoice' : 'non_deductible_vat');
      const isClaimable =
        isVatCompany &&
        invType !== 'non_deductible_vat' &&
        invType !== 'none' &&
        invType !== 'receipt_no_vat';
      const baseAmount =
        d.subTotalAmount && d.subTotalAmount > 0
          ? d.subTotalAmount
          : Math.round((vatAmount / 0.07) * 100) / 100;

      const reason = !isVatCompany
        ? 'บริษัทไม่ได้จดทะเบียน VAT'
        : invType === 'non_deductible_vat'
        ? 'ภาษีซื้อต้องห้าม (ม.82/5)'
        : invType === 'receipt_no_vat' || invType === 'none'
        ? 'ไม่มีใบกำกับภาษีเต็มรูป'
        : 'ภาษีซื้อขอคืนได้';

      rows.push({
        id: d.id,
        taxInvoiceDate: d.taxInvoiceDate || d.entryDate || '-',
        taxInvoiceNo: d.taxInvoiceNo || '',
        docNo: d.dbmNo || '-',
        pvNo: d.pvNo || '-',
        vendorName: d.payeeName || '-',
        vendorTaxId: (d.payeeTaxId || masterPayee?.taxId || '').trim(),
        vendorBranch: d.payeeBranch || masterPayee?.branch || '00000',
        company: d.company || '-',
        project: d.project || '-',
        taxInvoiceType: invType,
        isClaimable,
        reason,
        baseAmount,
        vatAmount
      });
    });

    scopedTransactions.forEach((t) => {
      if (t.voidedAt || t.reversedFromId) return;
      if ((t.credit || 0) <= 0 && (t.debit || 0) > 0) return;
      if (t.disbursementId && dbmIdsIncluded.has(t.disbursementId)) return;
      const vatAmount = t.vatAmount || 0;
      if (vatAmount <= 0) return;

      const masterPayee = payeeMapByName.get((t.payeeName || '').trim().toLowerCase());
      const isVatCompany = isCompanyVatRegistered(t.company);
      const invType = t.taxInvoiceType || (isVatCompany ? 'full_tax_invoice' : 'non_deductible_vat');
      const isClaimable =
        isVatCompany &&
        invType !== 'non_deductible_vat' &&
        invType !== 'none' &&
        invType !== 'receipt_no_vat';
      const baseAmount =
        t.subTotalAmount && t.subTotalAmount > 0
          ? t.subTotalAmount
          : Math.round((vatAmount / 0.07) * 100) / 100;

      const reason = !isVatCompany
        ? 'บริษัทไม่ได้จดทะเบียน VAT'
        : invType === 'non_deductible_vat'
        ? 'ภาษีซื้อต้องห้าม (ม.82/5)'
        : invType === 'receipt_no_vat' || invType === 'none'
        ? 'ไม่มีใบกำกับภาษีเต็มรูป'
        : 'ภาษีซื้อขอคืนได้';

      rows.push({
        id: t.id,
        taxInvoiceDate: t.taxInvoiceDate || t.date || '-',
        taxInvoiceNo: t.taxInvoiceNo || '',
        docNo: t.docNo || '-',
        pvNo: t.pvNo || '-',
        vendorName: t.payeeName || t.description || '-',
        vendorTaxId: (t.payeeTaxId || masterPayee?.taxId || '').trim(),
        vendorBranch: t.payeeBranch || masterPayee?.branch || '00000',
        company: t.company || '-',
        project: t.project || '-',
        taxInvoiceType: invType,
        isClaimable,
        reason,
        baseAmount,
        vatAmount
      });
    });

    return rows.filter((r) => isIsoDateInRange(r.taxInvoiceDate, taxStartDate, taxEndDate));
  }, [scopedDisbursements, scopedTransactions, payeeMapByName, taxStartDate, taxEndDate]);

  const filteredInputVatRows = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return inputVatRows.filter((r) => {
      if (vatStatusFilter === 'claimable' && !r.isClaimable) return false;
      if (vatStatusFilter === 'non_deductible' && r.isClaimable) return false;
      if (!term) return true;
      return (
        r.vendorName.toLowerCase().includes(term) ||
        r.vendorTaxId.toLowerCase().includes(term) ||
        r.taxInvoiceNo.toLowerCase().includes(term) ||
        r.docNo.toLowerCase().includes(term) ||
        r.project.toLowerCase().includes(term)
      );
    });
  }, [inputVatRows, vatStatusFilter, searchTerm]);

  const inputVatStats = useMemo(() => {
    let claimableVat = 0;
    let nonDeductibleVat = 0;
    let claimableBase = 0;
    let missingTaxInv = 0;
    inputVatRows.forEach((r) => {
      if (r.isClaimable) {
        claimableVat += r.vatAmount;
        claimableBase += r.baseAmount;
        if (!r.taxInvoiceNo) missingTaxInv += 1;
      } else {
        nonDeductibleVat += r.vatAmount;
      }
    });
    return { claimableVat, nonDeductibleVat, claimableBase, missingTaxInv };
  }, [inputVatRows]);

  const handleExportInputVatCSV = () => {
    if (filteredInputVatRows.length === 0) return;
    const headers = [
      'วันที่ใบกำกับภาษี',
      'เลขที่ใบกำกับภาษี',
      'อ้างอิงเอกสารระบบ',
      'ชื่อผู้ขายสินค้า/บริการ',
      'เลขประจำตัวผู้เสียภาษีผู้ขาย',
      'สาขา',
      'บริษัทผู้ซื้อ',
      'โครงการ',
      'มูลค่าสินค้าหรือบริการ',
      'จำนวนเงินภาษีมูลค่าเพิ่ม_7%',
      'สถานะภาษีซื้อ'
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvRows = filteredInputVatRows.map((r) =>
      [
        formatThaiDateDisplay(r.taxInvoiceDate, r.taxInvoiceDate),
        r.taxInvoiceNo || 'รอระบุเลขที่',
        r.pvNo !== '-' ? r.pvNo : r.docNo,
        r.vendorName,
        r.vendorTaxId,
        r.vendorBranch,
        r.company,
        r.project,
        r.baseAmount.toFixed(2),
        r.vatAmount.toFixed(2),
        r.reason
      ]
        .map(esc)
        .join(',')
    );
    const csvContent = '\uFEFF' + [headers.map(esc).join(','), ...csvRows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `BTC_Input_VAT_Report${taxRangeTag}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // --- 3. Express Accounting Software Batch Handoff ---
  const expressBatchRows = useMemo(() => {
    const rows: Array<{
      id: string;
      docType: 'PV' | 'RV' | 'JV' | 'REV';
      docNo: string;
      docDate: string;
      refDbm: string;
      company: string;
      project: string;
      payeeName: string;
      payeeTaxId: string;
      payeeBranch: string;
      taxInvoiceNo: string;
      taxInvoiceDate: string;
      subTotal: number;
      vatAmount: number;
      whtForm: string;
      whtCertNo: string;
      whtAmount: number;
      retentionAmount: number;
      netBankAmount: number;
      debit: number;
      credit: number;
      bankAccount: string;
      description: string;
      expressPosted: boolean;
      expressPostedAt?: string;
      auditHash: string;
    }> = [];

    const paidDbmIds = new Set<string>();

    scopedDisbursements.forEach((d) => {
      if (d.status !== 'paid') return;
      paidDbmIds.add(d.id);
      const masterPayee = payeeMapByName.get((d.payeeName || '').trim().toLowerCase());
      const paidAmt = d.transferAmount || d.totalAmount || 0;
      const whtAmt = d.taxDeductionTotalAmount || 0;
      const vatAmt = d.vatTotalAmount || 0;
      const retAmt = d.retentionTotalAmount || 0;
      const subTot =
        d.subTotalAmount && d.subTotalAmount > 0
          ? d.subTotalAmount
          : Math.max(0, paidAmt + whtAmt + retAmt - vatAmt);

      rows.push({
        id: d.id,
        docType: 'PV',
        docNo: d.pvNo || d.dbmNo || d.id,
        docDate: d.paymentDate || d.entryDate || '-',
        refDbm: d.dbmNo || '-',
        company: d.company || '-',
        project: d.project || '-',
        payeeName: d.payeeName || '-',
        payeeTaxId: (d.payeeTaxId || masterPayee?.taxId || '').trim(),
        payeeBranch: d.payeeBranch || masterPayee?.branch || '00000',
        taxInvoiceNo: d.taxInvoiceNo || '',
        taxInvoiceDate: d.taxInvoiceDate || '',
        subTotal: subTot,
        vatAmount: vatAmt,
        whtForm:
          d.whtFormType === 'pnd3'
            ? 'ภ.ง.ด.3'
            : d.whtFormType === 'pnd53'
            ? 'ภ.ง.ด.53'
            : d.whtFormType === 'pnd1'
            ? 'ภ.ง.ด.1'
            : '',
        whtCertNo: d.whtCertNo ? `${d.whtBookNo ? `${d.whtBookNo}/` : ''}${d.whtCertNo}` : '',
        whtAmount: whtAmt,
        retentionAmount: retAmt,
        netBankAmount: paidAmt,
        debit: 0,
        credit: paidAmt,
        bankAccount: d.payerAccount || '-',
        description: formatDisbursementItemsSummary(d, 3) || d.remarks || '-',
        expressPosted: Boolean(d.expressPosted),
        expressPostedAt: d.expressPostedAt,
        auditHash: d.auditFingerprint || d.auditCertificateId || ''
      });
    });

    scopedTransactions.forEach((t) => {
      if (t.disbursementId && paidDbmIds.has(t.disbursementId)) return;
      const masterPayee = payeeMapByName.get((t.payeeName || '').trim().toLowerCase());
      const docType: 'PV' | 'RV' | 'JV' | 'REV' = t.reversedFromId
        ? 'REV'
        : t.debit > 0
        ? 'RV'
        : t.pvNo
        ? 'PV'
        : 'JV';
      const whtAmt = t.whtAmount || 0;
      const vatAmt = t.vatAmount || 0;
      const retAmt = t.retentionAmount || 0;
      const bankAmt = t.debit > 0 ? t.debit : t.credit;
      const subTot =
        t.subTotalAmount && t.subTotalAmount > 0
          ? t.subTotalAmount
          : Math.max(0, bankAmt + whtAmt + retAmt - vatAmt);

      rows.push({
        id: t.id,
        docType,
        docNo: t.pvNo || t.docNo || t.id,
        docDate: t.date || '-',
        refDbm: t.dbmNo || t.refDocNo || '-',
        company: t.company || '-',
        project: t.project || '-',
        payeeName: t.payeeName || '-',
        payeeTaxId: (t.payeeTaxId || masterPayee?.taxId || '').trim(),
        payeeBranch: t.payeeBranch || masterPayee?.branch || '00000',
        taxInvoiceNo: t.taxInvoiceNo || '',
        taxInvoiceDate: t.taxInvoiceDate || '',
        subTotal: subTot,
        vatAmount: vatAmt,
        whtForm:
          t.whtFormType === 'pnd3'
            ? 'ภ.ง.ด.3'
            : t.whtFormType === 'pnd53'
            ? 'ภ.ง.ด.53'
            : t.whtFormType === 'pnd1'
            ? 'ภ.ง.ด.1'
            : '',
        whtCertNo: t.whtCertNo ? `${t.whtBookNo ? `${t.whtBookNo}/` : ''}${t.whtCertNo}` : '',
        whtAmount: whtAmt,
        retentionAmount: retAmt,
        netBankAmount: bankAmt,
        debit: t.debit || 0,
        credit: t.credit || 0,
        bankAccount: t.account || '-',
        description: t.description || '-',
        expressPosted: Boolean(t.expressPosted),
        expressPostedAt: t.expressPostedAt,
        auditHash: t.auditCertificateId || ''
      });
    });

    return rows.filter((r) => isIsoDateInRange(r.docDate, taxStartDate, taxEndDate));
  }, [scopedDisbursements, scopedTransactions, payeeMapByName, taxStartDate, taxEndDate]);

  const filteredExpressRows = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return expressBatchRows.filter((r) => {
      if (expressStatusFilter === 'pending' && r.expressPosted) return false;
      if (expressStatusFilter === 'posted' && !r.expressPosted) return false;
      if (!term) return true;
      return (
        r.docNo.toLowerCase().includes(term) ||
        r.refDbm.toLowerCase().includes(term) ||
        r.payeeName.toLowerCase().includes(term) ||
        r.description.toLowerCase().includes(term) ||
        r.project.toLowerCase().includes(term)
      );
    });
  }, [expressBatchRows, expressStatusFilter, searchTerm]);

  const expressStats = useMemo(() => {
    const total = expressBatchRows.length;
    const posted = expressBatchRows.filter((r) => r.expressPosted).length;
    const pendingIds = expressBatchRows.filter((r) => !r.expressPosted).map((r) => r.id);
    return { total, posted, pendingCount: total - posted, pendingIds };
  }, [expressBatchRows]);

  const handleExportExpressCSV = () => {
    if (filteredExpressRows.length === 0) return;
    const headers = [
      'DOC_TYPE',
      'DOC_NO',
      'DOC_DATE',
      'REF_DBM',
      'COMPANY',
      'PROJECT',
      'PAYEE_NAME',
      'PAYEE_TAX_ID',
      'PAYEE_BRANCH',
      'TAX_INV_NO',
      'TAX_INV_DATE',
      'SUBTOTAL',
      'VAT',
      'WHT_FORM',
      'WHT_CERT_NO',
      'WHT_AMT',
      'RETENTION',
      'NET_BANK_AMOUNT',
      'DEBIT',
      'CREDIT',
      'BANK_ACCOUNT',
      'DESCRIPTION',
      'EXPRESS_POSTED',
      'AUDIT_HASH'
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvRows = filteredExpressRows.map((r) =>
      [
        r.docType,
        r.docNo,
        formatThaiDateDisplay(r.docDate, r.docDate),
        r.refDbm,
        r.company,
        r.project,
        r.payeeName,
        r.payeeTaxId,
        r.payeeBranch,
        r.taxInvoiceNo,
        formatThaiDateDisplay(r.taxInvoiceDate, r.taxInvoiceDate),
        r.subTotal.toFixed(2),
        r.vatAmount.toFixed(2),
        r.whtForm,
        r.whtCertNo,
        r.whtAmount.toFixed(2),
        r.retentionAmount.toFixed(2),
        r.netBankAmount.toFixed(2),
        r.debit.toFixed(2),
        r.credit.toFixed(2),
        r.bankAccount,
        r.description,
        r.expressPosted ? 'YES' : 'NO',
        r.auditHash
      ]
        .map(esc)
        .join(',')
    );
    const csvContent = '\uFEFF' + [headers.map(esc).join(','), ...csvRows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `BTC_Express_Batch${taxRangeTag}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleConfirmExpressPosted = async () => {
    if (!onMarkExpressPosted || markingExpress) return;
    const idsToMark = filteredExpressRows.filter((r) => !r.expressPosted).map((r) => r.id);
    if (idsToMark.length === 0) return;
    setMarkingExpress(true);
    try {
      await onMarkExpressPosted(idsToMark);
    } finally {
      setMarkingExpress(false);
    }
  };

  return (
    <div className={embedded ? 'space-y-4' : 'space-y-4 pb-8'}>
      {/* 2. Clean 4-Card KPI Summary (Consistent with ReportsView & ProjectsView) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        <div className="bg-white p-4 rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium">นำส่งภาษี & สปส. รวม</span>
            <FileCheck2 className="w-4 h-4 text-rose-600" />
          </div>
          <div className="mt-2 text-lg sm:text-xl font-bold text-rose-600 font-mono tabular-nums">
            {formatCurrency(kpiSummary.totalPaid)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            ทั้งหมด {taxRecords.length} รายการ {kpiSummary.totalRefund > 0 ? `· รับคืน ${formatCurrency(kpiSummary.totalRefund)}` : ''}
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium">หัก ณ ที่จ่าย (ภ.ง.ด. 1, 3, 53)</span>
            <Receipt className="w-4 h-4 text-[#005aa9]" />
          </div>
          <div className="mt-2 text-lg sm:text-xl font-bold text-slate-900 font-mono tabular-nums">
            {formatCurrency(kpiSummary.whtTotal)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            ภาษีเงินเดือน บุคคลธรรมดา และนิติบุคคล
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium">ภาษีมูลค่าเพิ่ม (ภ.พ.30)</span>
            <Landmark className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 text-lg sm:text-xl font-bold text-[#005aa9] font-mono tabular-nums">
            {formatCurrency(kpiSummary.vatTotal)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            ยื่น ภ.พ.30 ภายในวันที่ 23 ของเดือนถัดไป
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium">ประกันสังคม (สปส.) & กยศ.</span>
            <ShieldCheck className="w-4 h-4 text-[#009540]" />
          </div>
          <div className="mt-2 text-lg sm:text-xl font-bold text-[#009540] font-mono tabular-nums">
            {formatCurrency(kpiSummary.ssoTotal)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            เงินสมทบกองทุนประกันสังคมและหักนำส่ง กยศ.
          </p>
        </div>
      </div>

      {/* 3. Main Unified Content Sheet (Same card & table pattern as ReportsView) */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-xs space-y-5 print:border-0 print:shadow-none print:p-0">
        {/* Print Only Header */}
        <div className="hidden print:flex flex-col items-center text-center gap-1 pb-3 mb-3 border-b border-slate-200">
          <BTCLogo size="lg" showText={true} showPhone={true} />
          <h1 className="text-base font-bold text-slate-900 mt-1">
            รายงานสรุปภาษีและประกันสังคม (Tax & SSO Compliance Summary)
          </h1>
          <p className="text-[11px] text-slate-500">
            {selectedCompanyLabel ? `บริษัท: ${selectedCompanyLabel} • ` : ''}
            {selectedProjectLabel ? `โครงการ: ${selectedProjectLabel} • ` : ''}
            ข้อมูลอ้างอิงจากสมุดรายวันบัญชีในระบบ • วันที่พิมพ์: {new Date().toLocaleDateString('th-TH')}
          </p>
        </div>

        {/* Register Sub-Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-xl no-print">
          <button
            type="button"
            onClick={() => { setActiveRegisterTab('remittance'); setCurrentPage(1); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeRegisterTab === 'remittance'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5 text-rose-600" />
            <span>รายการนำส่งภาษี (GL)</span>
          </button>

          <button
            type="button"
            onClick={() => { setActiveRegisterTab('wht_register'); setCurrentPage(1); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeRegisterTab === 'wht_register'
                ? 'bg-white text-[#005aa9] shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Receipt className="w-3.5 h-3.5 text-[#005aa9]" />
            <span>ทะเบียนหัก ณ ที่จ่าย (ภ.ง.ด.3/53)</span>
          </button>

          <button
            type="button"
            onClick={() => { setActiveRegisterTab('input_vat'); setCurrentPage(1); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeRegisterTab === 'input_vat'
                ? 'bg-white text-amber-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Landmark className="w-3.5 h-3.5 text-amber-600" />
            <span>รายงานภาษีซื้อ (VAT)</span>
          </button>

          <button
            type="button"
            onClick={() => { setActiveRegisterTab('express_batch'); setCurrentPage(1); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeRegisterTab === 'express_batch'
                ? 'bg-white text-[#009540] shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#009540]" />
            <span>ส่งออกโปรแกรมบัญชี</span>
          </button>
        </div>

        {/* Section Header + Secondary Export */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              {activeRegisterTab === 'remittance' && 'สรุปยอดแยกตามประเภทภาษี & ประกันสังคม'}
              {activeRegisterTab === 'wht_register' && 'ทะเบียนภาษีหัก ณ ที่จ่าย (หนังสือรับรอง 50 ทวิ / ภ.ง.ด.3 / ภ.ง.ด.53)'}
              {activeRegisterTab === 'input_vat' && 'รายงานภาษีซื้อเพื่อเตรียมยื่น ภ.พ.30 (Input VAT Register)'}
              {activeRegisterTab === 'express_batch' && 'ชุดส่งต่อข้อมูลเข้าโปรแกรมบัญชี (เช่น Express / โปรแกรมบัญชีอื่น · PV / RV / JV)'}
            </h2>
            {(selectedCompanyLabel || selectedProjectLabel) && (
              <p className="text-xs text-slate-600 mt-0.5">
                ขอบเขต: <span className="font-semibold text-slate-800">{selectedCompanyLabel || 'ทุกบริษัท'}</span>
                {selectedProjectLabel ? (
                  <> · โครงการ: <span className="font-semibold text-[#005aa9]">{selectedProjectLabel}</span></>
                ) : null}
              </p>
            )}
            <p className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>กำหนดยื่นแบบเดือนถัดไป: ภ.ง.ด.1/3/53 ยื่นกระดาษวันที่ 7 (e-Filing วันที่ 15) • สปส. วันที่ 15 • ภ.พ.30 กระดาษวันที่ 15 (e-Filing วันที่ 23)</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
            {!embedded && (
              <>
                <div className="relative">
                  <select
                    value={selectedCompany}
                    onChange={(e) => {
                      setSelectedCompany(e.target.value);
                      setSelectedProject('all');
                      setCurrentPage(1);
                    }}
                    aria-label="กรองตามบริษัท"
                    className="appearance-none pl-3 pr-8 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 cursor-pointer"
                  >
                    <option value="all">รวมทุกบริษัท & กิจการร่วมค้า</option>
                    {companyOptions.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label !== c.key ? `${c.label} (${c.key})` : c.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>

                <div className="relative">
                  <select
                    value={selectedProject}
                    onChange={(e) => {
                      setSelectedProject(e.target.value);
                      setCurrentPage(1);
                    }}
                    aria-label="กรองตามโครงการ"
                    className="appearance-none pl-3 pr-8 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 cursor-pointer max-w-[230px]"
                  >
                    <option value="all">รวมทุกโครงการ</option>
                    {projectOptions.map((p) => (
                      <option key={p.key} value={p.key}>{p.label}</option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </>
            )}

            {activeRegisterTab === 'remittance' && selectedCategory !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('all');
                  setCurrentPage(1);
                }}
                className="text-xs font-medium text-[#005aa9] hover:underline cursor-pointer"
              >
                แสดงทุกประเภท
              </button>
            )}

            <button
              type="button"
              onClick={
                activeRegisterTab === 'remittance'
                  ? handleExportTaxCSV
                  : activeRegisterTab === 'wht_register'
                  ? handleExportWhtRegisterCSV
                  : activeRegisterTab === 'input_vat'
                  ? handleExportInputVatCSV
                  : handleExportExpressCSV
              }
              className={embedded
                ? 'px-3 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 transition-colors flex items-center gap-1.5 cursor-pointer'
                : 'px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#009540] hover:bg-[#007f36] text-white transition-colors flex items-center gap-1.5 cursor-pointer'}
              title="ส่งออกรายงานตามแท็บที่เลือกเป็นไฟล์ CSV"
            >
              <Download className={embedded ? 'w-3.5 h-3.5 text-slate-500' : 'w-3.5 h-3.5'} />
              <span>
                {activeRegisterTab === 'remittance' && (embedded ? 'ส่งออก CSV ภาษี' : 'ส่งออก CSV')}
                {activeRegisterTab === 'wht_register' && 'ส่งออกทะเบียน ภ.ง.ด. (CSV)'}
                {activeRegisterTab === 'input_vat' && 'ส่งออกรายงานภาษีซื้อ (CSV)'}
                {activeRegisterTab === 'express_batch' && 'ส่งออก CSV เข้าโปรแกรมบัญชี'}
              </span>
            </button>
          </div>
        </div>

        {/* Tax Period / Date Range Filter Strip */}
        <div className="p-2.5 bg-slate-50/90 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2.5 text-xs no-print">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-700 inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#005aa9]" />
              <span>งวดเดือนภาษี / ช่วงวันที่:</span>
            </span>

              <input
                type="month"
                value={taxMonthFilter}
                onChange={(e) => handleTaxMonthChange(e.target.value)}
                aria-label="เลือกเดือนภาษี"
                className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                title="เลือกเดือนภาษีเพื่อกรองทั้งเดือนอัตโนมัติ"
              />

            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={taxStartDate}
                onChange={(e) => {
                  setTaxStartDate(e.target.value);
                  setTaxMonthFilter('');
                  setCurrentPage(1);
                }}
                className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                aria-label="วันที่เริ่มต้นรายงานภาษี"
              />
              <span className="text-slate-500">ถึง</span>
              <input
                type="date"
                value={taxEndDate}
                onChange={(e) => {
                  setTaxEndDate(e.target.value);
                  setTaxMonthFilter('');
                  setCurrentPage(1);
                }}
                className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                aria-label="วันที่สิ้นสุดรายงานภาษี"
              />
            </div>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => applyTaxDatePreset('all')}
              className={`px-2 py-1 rounded text-[11px] font-medium border cursor-pointer transition-colors ${
                !taxStartDate && !taxEndDate
                  ? 'bg-[#005aa9] text-white border-[#005aa9]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              ทุกงวดเวลา
            </button>
            <button
              type="button"
              onClick={() => applyTaxDatePreset('this_month')}
              className="px-2 py-1 rounded text-[11px] font-medium bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer"
            >
              เดือนนี้
            </button>
            <button
              type="button"
              onClick={() => applyTaxDatePreset('last_month')}
              className="px-2 py-1 rounded text-[11px] font-medium bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer"
            >
              เดือนที่แล้ว
            </button>
            <button
              type="button"
              onClick={() => applyTaxDatePreset('this_year')}
              className="px-2 py-1 rounded text-[11px] font-medium bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer"
            >
              ปีนี้
            </button>
          </div>

          {isInvalidTaxDateRange && (
            <div className="w-full text-[11px] text-rose-600 font-medium">
              ช่วงวันที่ไม่ถูกต้อง: วันเริ่มต้นต้องไม่มากกว่าวันสิ้นสุด
            </div>
          )}
        </div>

        {activeRegisterTab === 'remittance' && (
        <>

        {/* Tax Type Summary Table (Click row to filter detail table below) */}
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <th className="py-2.5 px-3">ประเภทภาษี / รายการนำส่ง</th>
                <th className="py-2.5 px-3 text-center whitespace-nowrap">จำนวนรายการ</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">ยอดนำส่ง (Cr.)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">ยอดรับคืน (Dr.)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">ยอดสุทธิ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              <tr
                onClick={() => {
                  setSelectedCategory('all');
                  setCurrentPage(1);
                }}
                className={`cursor-pointer transition-colors ${
                  selectedCategory === 'all'
                    ? 'bg-blue-50/60 font-semibold text-slate-900'
                    : 'hover:bg-slate-50'
                }`}
              >
                <td className="py-2.5 px-3">ทุกประเภทภาษีและประกันสังคม</td>
                <td className="py-2.5 px-3 text-center font-mono tabular-nums">{taxRecords.length}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-700">{formatCurrency(kpiSummary.totalPaid)}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                  {kpiSummary.totalRefund > 0 ? formatCurrency(kpiSummary.totalRefund) : '-'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                  {formatCurrency(kpiSummary.totalPaid - kpiSummary.totalRefund)}
                </td>
              </tr>

              {taxGroupStats.map((tg) => {
                const isSelected = selectedCategory === tg.taxType;
                return (
                  <tr
                    key={tg.taxType}
                    onClick={() => {
                      setSelectedCategory(isSelected ? 'all' : tg.taxType);
                      setCurrentPage(1);
                    }}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-50/80 font-semibold text-[#005aa9]'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2 px-3">
                      <span>{tg.taxType}</span>
                    </td>
                    <td className="py-2 px-3 text-center font-mono tabular-nums text-slate-500">{tg.count}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-600 font-medium">
                      {tg.totalPaid > 0 ? formatCurrency(tg.totalPaid) : '-'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-600 font-medium">
                      {tg.totalRefund > 0 ? formatCurrency(tg.totalRefund) : '-'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatCurrency(tg.netPaid)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Detail Ledger Toolbar & Header */}
        <div className="pt-1 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">
              รายการนำส่งภาษีและประกันสังคม
              {selectedCategory !== 'all' && (
                <span className="ml-1.5 text-slate-500 font-normal">
                  · {selectedCategory}
                </span>
              )}
            </h3>

            <div className="flex items-center gap-2 no-print">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="ค้นหาเลขที่เอกสาร, โครงการ..."
                  aria-label="ค้นหารายการนำส่งภาษี"
                  value={searchTerm}
                  onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:bg-white"
                />
              </div>

              {(searchTerm || selectedCategory !== 'all' || (!embedded && (selectedCompany !== 'all' || selectedProject !== 'all'))) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setSelectedCategory('all');
                    setSelectedCompany('all');
                    setSelectedProject('all');
                    setCurrentPage(1);
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 border border-slate-200 transition-colors cursor-pointer shrink-0"
                >
                  ล้างตัวกรอง
                </button>
              )}
            </div>
          </div>

          {/* Detail Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                  <th className="py-2.5 px-3 whitespace-nowrap">วันที่</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">เลขที่เอกสาร</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">ประเภทภาษี</th>
                  <th className="py-2.5 px-3 min-w-[240px]">รายละเอียดรายการ</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">บริษัท / โครงการ</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">ยอดนำส่ง (Cr.)</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">ยอดรับคืน (Dr.)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {paginatedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      ไม่พบรายการภาษีตามเงื่อนไขที่ระบุ
                    </td>
                  </tr>
                ) : (
                  paginatedRecords.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-slate-700">{tx.date}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-slate-600">
                        {tx.docNo && tx.docNo !== '-' ? tx.docNo : '-'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="inline-block px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700">
                          {tx.taxType.split(' ')[0]}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-800 leading-snug">
                        {tx.description}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-slate-500">
                        <div className="font-medium text-slate-800 text-[11px] truncate max-w-[160px]" title={tx.company}>
                          {tx.company}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[160px]" title={tx.project}>
                          {tx.project}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold font-mono tabular-nums text-rose-600 whitespace-nowrap">
                        {tx.credit > 0 ? formatCurrency(tx.credit) : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold font-mono tabular-nums text-emerald-600 whitespace-nowrap">
                        {tx.debit > 0 ? formatCurrency(tx.debit) : '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          {totalPages > 1 && (
            <div className="pt-1 flex items-center justify-between gap-2 text-xs no-print">
              <span className="text-slate-500 font-mono tabular-nums">
                หน้า {currentPage} / {totalPages}
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="หน้าก่อนหน้า"
                  onClick={() => setCurrentPage(p => Math.max(p - 1, 1))}
                  disabled={currentPage === 1}
                  className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4 text-slate-600" />
                </button>
                <button
                  type="button"
                  aria-label="หน้าถัดไป"
                  onClick={() => setCurrentPage(p => Math.min(p + 1, totalPages))}
                  disabled={currentPage === totalPages}
                  className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4 text-slate-600" />
                </button>
              </div>
            </div>
          )}
        </div>
        </>
        )}

        {/* TAB 2: WHT REGISTER (ภ.ง.ด. 1 / 3 / 53) */}
        {activeRegisterTab === 'wht_register' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                <div className="text-[11px] text-slate-500">ภ.ง.ด.3 (บุคคลธรรมดา)</div>
                <div className="text-sm font-bold font-mono text-slate-900 mt-1">{formatCurrency(whtRegisterStats.pnd3)}</div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                <div className="text-[11px] text-slate-500">ภ.ง.ด.53 (นิติบุคคล)</div>
                <div className="text-sm font-bold font-mono text-[#005aa9] mt-1">{formatCurrency(whtRegisterStats.pnd53)}</div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                <div className="text-[11px] text-slate-500">รวมยอดหัก ณ ที่จ่ายจากใบเบิก</div>
                <div className="text-sm font-bold font-mono text-rose-600 mt-1">{formatCurrency(whtRegisterStats.total)}</div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                <div className="text-[11px] text-slate-500">เทียบยอดนำส่ง ภ.ง.ด. ใน GL</div>
                <div className="text-sm font-bold font-mono text-emerald-700 mt-1">{formatCurrency(kpiSummary.whtTotal)}</div>
                {whtRegisterStats.missingTaxId > 0 && (
                  <div className="text-[11px] text-amber-700 mt-0.5 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>ขาด Tax ID {whtRegisterStats.missingTaxId} รายการ</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 no-print">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'pnd3', 'pnd53', 'pnd1'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setWhtFormFilter(f)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                      whtFormFilter === f
                        ? 'bg-[#005aa9] text-white border-[#005aa9]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {f === 'all' ? 'ทั้งหมด' : f === 'pnd3' ? 'ภ.ง.ด.3' : f === 'pnd53' ? 'ภ.ง.ด.53' : 'ภ.ง.ด.1'}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="ค้นหาชื่อผู้รับ, Tax ID, เลข 50 ทวิ..."
                  aria-label="ค้นหาทะเบียนภาษีหัก ณ ที่จ่าย"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:bg-white"
                />
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                    <th className="py-2.5 px-3 whitespace-nowrap">วันที่ / อ้างอิง</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">แบบ / เลข 50 ทวิ</th>
                    <th className="py-2.5 px-3 min-w-[200px]">ผู้ถูกหักภาษี &amp; Tax ID</th>
                    <th className="py-2.5 px-3">ประเภทเงินได้</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">ฐานเงินได้</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">อัตรา</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">ภาษีหัก ณ ที่จ่าย</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredWhtRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        ยังไม่มีรายการหักภาษี ณ ที่จ่ายในขอบเขตที่เลือก
                      </td>
                    </tr>
                  ) : (
                    filteredWhtRows.map((r) => (
                      <tr key={`${r.source}_${r.id}`} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-mono text-slate-800">{r.date}</div>
                          <div className="text-[11px] font-mono text-slate-500">{r.pvNo !== '-' ? r.pvNo : r.docNo}</div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${
                            r.whtFormType === 'pnd53'
                              ? 'bg-blue-50 text-[#005aa9]'
                              : r.whtFormType === 'pnd3'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}>
                            {r.whtFormType === 'pnd53' ? 'ภ.ง.ด.53' : r.whtFormType === 'pnd3' ? 'ภ.ง.ด.3' : 'ภ.ง.ด.1'}
                          </span>
                          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                            {r.whtCertNo !== '-' ? `${r.whtBookNo !== '-' ? `${r.whtBookNo}/` : ''}${r.whtCertNo}` : 'รอออกเลข 50 ทวิ'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{r.payeeName}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {r.payeeTaxId ? `Tax ID: ${r.payeeTaxId} (สาขา ${r.payeeBranch})` : (
                              <span className="text-amber-700 font-sans">ยังไม่มี Tax ID 13 หลัก</span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          <div>{r.whtIncomeType}</div>
                          <div className="text-[11px] text-slate-500">{r.company} · {r.project}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(r.baseAmount)}</td>
                        <td className="py-2.5 px-3 text-center font-mono text-slate-600">{r.whtRate}%</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-rose-600">
                          {formatCurrency(r.whtAmount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: INPUT VAT REPORT (รายงานภาษีซื้อ) */}
        {activeRegisterTab === 'input_vat' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                <div className="text-[11px] text-slate-500">ฐานภาษีซื้อขอคืนได้</div>
                <div className="text-sm font-bold font-mono text-slate-900 mt-1">{formatCurrency(inputVatStats.claimableBase)}</div>
              </div>
              <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/60">
                <div className="text-[11px] text-emerald-800">ภาษีซื้อขอคืนได้ (Input VAT 7%)</div>
                <div className="text-sm font-bold font-mono text-emerald-700 mt-1">{formatCurrency(inputVatStats.claimableVat)}</div>
              </div>
              <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/60">
                <div className="text-[11px] text-amber-800">ภาษีซื้อต้องห้าม / นอกระบบ VAT</div>
                <div className="text-sm font-bold font-mono text-amber-800 mt-1">{formatCurrency(inputVatStats.nonDeductibleVat)}</div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                <div className="text-[11px] text-slate-500">เอกสารยังไม่กรอกเลขใบกำกับฯ</div>
                <div className={`text-sm font-bold font-mono mt-1 ${inputVatStats.missingTaxInv > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                  {inputVatStats.missingTaxInv} รายการ
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 no-print">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'claimable', 'non_deductible'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setVatStatusFilter(f)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                      vatStatusFilter === f
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {f === 'all' ? 'ทั้งหมด' : f === 'claimable' ? 'ภาษีซื้อขอคืนได้' : 'ต้องห้าม / นอก VAT'}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="ค้นหาเลขใบกำกับฯ, ชื่อผู้ขาย, Tax ID..."
                  aria-label="ค้นหารายงานภาษีซื้อ"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:bg-white"
                />
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                    <th className="py-2.5 px-3 whitespace-nowrap">วันที่ / เลขใบกำกับฯ</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">เลขที่ระบบ</th>
                    <th className="py-2.5 px-3 min-w-[200px]">ผู้ขายสินค้า / Tax ID</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">บริษัท / โครงการ</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">มูลค่าก่อน VAT</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">VAT 7%</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">สิทธิขอคืนภาษีซื้อ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredInputVatRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        ยังไม่มีรายการภาษีซื้อ (VAT 7%) ในขอบเขตที่เลือก
                      </td>
                    </tr>
                  ) : (
                    filteredInputVatRows.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-mono text-slate-800">{r.taxInvoiceDate}</div>
                          <div className="text-[11px] font-mono">
                            {r.taxInvoiceNo ? (
                              <span className="text-[#005aa9] font-semibold">{r.taxInvoiceNo}</span>
                            ) : (
                              <span className="text-amber-700 font-sans">รอระบุเลขที่ใบกำกับฯ</span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-mono text-slate-600">
                          {r.pvNo !== '-' ? r.pvNo : r.docNo}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{r.vendorName}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {r.vendorTaxId ? `Tax ID: ${r.vendorTaxId} (สาขา ${r.vendorBranch})` : 'ยังไม่ระบุ Tax ID ผู้ขาย'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-800 text-[11px]">{r.company}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[160px]">{r.project}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(r.baseAmount)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#005aa9]">
                          {formatCurrency(r.vatAmount)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                            r.isClaimable
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}>
                            {r.reason}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: EXPRESS ACCOUNTING BATCH EXPORT */}
        {activeRegisterTab === 'express_batch' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <div className="text-xs text-emerald-950">
                <p className="font-bold">ส่งต่อรายการที่จ่ายเงินและลงบัญชีแล้วเข้าโปรแกรมบัญชี (เช่น Express หรือโปรแกรมบัญชีอื่น)</p>
                <p className="text-emerald-800 mt-0.5">
                  ทั้งหมด {expressStats.total} รายการ · ส่งเข้าโปรแกรมบัญชีแล้ว {expressStats.posted} · รอส่งออก {expressStats.pendingCount}
                </p>
              </div>
              {onMarkExpressPosted && expressStats.pendingCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleConfirmExpressPosted()}
                  disabled={markingExpress}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#009540] hover:bg-[#007f36] text-white transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {markingExpress
                      ? 'กำลังอัปเดตสถานะ...'
                      : `ยืนยันส่งเข้าโปรแกรมบัญชีแล้ว (${filteredExpressRows.filter((r) => !r.expressPosted).length})`}
                  </span>
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 no-print">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'pending', 'posted'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setExpressStatusFilter(f)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                      expressStatusFilter === f
                        ? 'bg-[#009540] text-white border-[#009540]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {f === 'all' ? 'ทั้งหมด' : f === 'pending' ? 'รอส่งเข้าบัญชี' : 'ส่งเข้าบัญชีแล้ว'}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="ค้นหาเลขใบสำคัญจ่าย (PV), ใบขอตั้งเบิก (DBM), คู่ค้า หรือรายละเอียด..."
                  aria-label="ค้นหารายการส่งออกโปรแกรมบัญชี"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:bg-white"
                />
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                    <th className="py-2.5 px-3 whitespace-nowrap">ประเภท / เลขเอกสาร</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">วันที่</th>
                    <th className="py-2.5 px-3 min-w-[150px]">คู่ค้า / ผู้รับเงิน</th>
                    <th className="py-2.5 px-3 min-w-[180px]">รายละเอียดรายการ</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">ฐานก่อน VAT</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">VAT / WHT</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">ยอดบัญชี (Dr./Cr.)</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">สถานะส่งบัญชี</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredExpressRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        ไม่มีรายการสำหรับส่งออกโปรแกรมบัญชีตามตัวกรองที่เลือก
                      </td>
                    </tr>
                  ) : (
                    filteredExpressRows.slice(0, 100).map((r) => (
                      <tr key={`${r.docType}_${r.id}`} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className={`inline-block px-1.5 py-0.5 rounded text-[11px] font-bold mr-1.5 ${
                            r.docType === 'RV'
                              ? 'bg-emerald-50 text-emerald-700'
                              : r.docType === 'REV'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-blue-50 text-[#005aa9]'
                          }`}>
                            {r.docType}
                          </span>
                          <span className="font-mono font-semibold text-slate-900">{r.docNo}</span>
                          {r.refDbm !== '-' && r.refDbm !== r.docNo && (
                            <div className="text-[11px] font-mono text-slate-500">Ref: {r.refDbm}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-mono">{r.docDate}</td>
                        <td className="py-2.5 px-3 min-w-[150px] max-w-[200px] whitespace-normal">
                          <div className="font-semibold text-slate-900 leading-snug">{r.payeeName !== '-' ? r.payeeName : '-'}</div>
                          <div className="text-[11px] text-slate-500">{r.company}</div>
                        </td>
                        <td className="py-2.5 px-3 min-w-[180px] max-w-[260px] whitespace-normal">
                          <div className="text-slate-700 leading-snug line-clamp-2" title={r.description}>
                            {r.description}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(r.subTotal)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[11px]">
                          {r.vatAmount > 0 ? <div className="text-[#005aa9]">+{formatCurrency(r.vatAmount)}</div> : null}
                          {r.whtAmount > 0 ? <div className="text-rose-600">-{formatCurrency(r.whtAmount)}</div> : null}
                          {r.vatAmount === 0 && r.whtAmount === 0 ? '-' : null}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                          {r.debit > 0 ? (
                            <span className="text-emerald-700">Dr. {formatCurrency(r.debit)}</span>
                          ) : (
                            <span className="text-rose-600">Cr. {formatCurrency(r.credit)}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          {r.expressPosted ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[11px] font-medium">
                              <CheckCircle2 className="w-3 h-3" />
                              ส่งเข้าแล้ว
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-medium">
                              รอส่งออก
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

