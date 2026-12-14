import React, { useState, useMemo, useEffect } from 'react';
import { Disbursement } from '../types';
import {
  X,
  Printer,
  Calendar,
  ArrowLeft,
  Building2,
  Layers,
  Landmark,
  ShieldCheck,
  ChevronDown
} from 'lucide-react';
import { getCompanyDocumentTheme, getCompanyProfile } from '../utils/thaiBahtText';
import { compareDisbursementsDesc, extractRealCompanyOptions, matchesCompanyFilter } from '../utils/accounting';
import { getActiveUserName, useActiveUser } from '../services/userService';
import { findMasterCompany, resolveCompanyThemeForValue, useMasterData } from '../services/masterDataService';
import { tryParseToIsoYmd } from '../services/btcFlowWorkspaceService';

interface DailyTransferReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  disbursements: Disbursement[];
  layoutMode?: 'modal' | 'inline';
  initialCompany?: string;
}

type AllReportMode = 'consolidated' | 'split_by_company';

function getTodayThaiPadded(): string {
  const today = new Date();
  const thaiYear = today.getFullYear() + 543;
  const d = String(today.getDate()).padStart(2, '0');
  const m = String(today.getMonth() + 1).padStart(2, '0');
  return `${d}/${m}/${thaiYear}`;
}

function normalizeToAdYmd(raw?: string): string | null {
  return tryParseToIsoYmd(raw);
}

function formatMoney(amount?: number): string {
  if (amount === undefined || amount === null || Number.isNaN(amount)) return '0.00';
  return amount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

interface PayerAccountSummaryRow {
  companyCode: string;
  payerAccount: string;
  count: number;
  totalTransfer: number;
  totalFees: number;
  totalOutflow: number;
}

interface ProjectSummaryRow {
  companyCode: string;
  project: string;
  count: number;
  total: number;
}

interface CompanyGroupBucket {
  companyCode: string;
  companyName: string;
  taxId: string;
  vouchers: Disbursement[];
  totalTransfer: number;
  totalFees: number;
  totalOutflow: number;
}

function buildPayerAccountSummary(vouchers: Disbursement[]): PayerAccountSummaryRow[] {
  const map = new Map<string, PayerAccountSummaryRow>();
  vouchers.forEach(v => {
    const compCode = findMasterCompany(v.company).code || v.company || 'BTC';
    const payerAcc = (v.payerAccount || '').trim() || 'ไม่ระบุบัญชีผู้จ่าย';
    const key = `${compCode.toUpperCase()}||${payerAcc}`;
    const transfer = v.transferAmount || v.totalAmount || 0;
    const fee = v.fee || 0;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
      existing.totalTransfer += transfer;
      existing.totalFees += fee;
      existing.totalOutflow += transfer + fee;
    } else {
      map.set(key, {
        companyCode: compCode,
        payerAccount: payerAcc,
        count: 1,
        totalTransfer: transfer,
        totalFees: fee,
        totalOutflow: transfer + fee
      });
    }
  });
  return Array.from(map.values()).sort((a, b) =>
    a.companyCode.localeCompare(b.companyCode) || b.totalOutflow - a.totalOutflow
  );
}

function buildProjectSummary(vouchers: Disbursement[]): ProjectSummaryRow[] {
  const map = new Map<string, ProjectSummaryRow>();
  vouchers.forEach(v => {
    const compCode = findMasterCompany(v.company).code || v.company || 'BTC';
    const project = v.project || 'ไม่ระบุโครงการ';
    const key = `${compCode.toUpperCase()}||${project}`;
    const transfer = v.transferAmount || v.totalAmount || 0;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
      existing.total += transfer;
    } else {
      map.set(key, {
        companyCode: compCode,
        project,
        count: 1,
        total: transfer
      });
    }
  });
  return Array.from(map.values()).sort((a, b) => b.total - a.total);
}

export function DailyTransferReportModal({
  isOpen,
  onClose,
  disbursements,
  layoutMode = 'modal',
  initialCompany = 'ALL'
}: DailyTransferReportModalProps) {
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayThaiPadded());
  const [selectedCompany, setSelectedCompany] = useState<string>(initialCompany || 'ALL');
  const [allReportMode, setAllReportMode] = useState<AllReportMode>('consolidated');

  useEffect(() => {
    if (isOpen) {
      setSelectedCompany(initialCompany || 'ALL');
    }
  }, [isOpen, initialCompany]);

  const { activeUserName } = useActiveUser();
  const recordedByName = (activeUserName || getActiveUserName()).trim();
  const masterData = useMasterData();

  const companyOptions = useMemo(() => {
    const fromRecords = extractRealCompanyOptions([], disbursements);
    const map = new Map(fromRecords.map(opt => [opt.key.toUpperCase(), opt]));
    masterData.companies
      .filter(c => c.isActive !== false)
      .forEach(c => {
        const key = c.code.trim().toUpperCase();
        if (!map.has(key)) {
          const isLimitedCompany = c.name.startsWith('บริษัท') || key === 'TBTC' || key === 'BTC';
          map.set(key, {
            key: c.code,
            label: `${c.code} · ${c.name}`,
            tag: !isLimitedCompany && (c.name.includes('กิจการร่วมค้า') || key === 'BTCP' || key === 'BTC-PC')
              ? 'กิจการร่วมค้า (JV)'
              : 'บริษัท'
          });
        }
      });
    return Array.from(map.values());
  }, [disbursements, masterData.companies]);

  // Strict paid-only & actual paymentDate filtering
  const paidVouchers = useMemo(() => {
    const cleanSelected = selectedDate.trim();
    const targetAdYmd = cleanSelected ? normalizeToAdYmd(cleanSelected) : null;

    return disbursements
      .filter(d => {
        if (d.status !== 'paid') return false;

        const matchCompany = selectedCompany === 'ALL' || matchesCompanyFilter(d.company, selectedCompany);
        if (!matchCompany) return false;

        if (!cleanSelected) return true;

        const dPaymentRaw = (d.paymentDate || '').trim();
        if (!dPaymentRaw) return false;

        if (targetAdYmd) {
          const rowAdYmd = normalizeToAdYmd(dPaymentRaw);
          if (rowAdYmd) return rowAdYmd === targetAdYmd;
        }
        return dPaymentRaw === cleanSelected;
      })
      .sort(compareDisbursementsDesc);
  }, [disbursements, selectedDate, selectedCompany]);

  // Group vouchers by company in master-data order
  const companyBuckets = useMemo<CompanyGroupBucket[]>(() => {
    const orderIndex = new Map<string, number>();
    masterData.companies.forEach((c, idx) => {
      orderIndex.set(c.code.trim().toUpperCase(), idx);
    });

    const groups = new Map<string, CompanyGroupBucket>();
    paidVouchers.forEach(v => {
      const compInfo = findMasterCompany(v.company);
      const code = (compInfo.code || v.company || 'BTC').trim().toUpperCase();
      const transfer = v.transferAmount || v.totalAmount || 0;
      const fee = v.fee || 0;
      const existing = groups.get(code);
      if (existing) {
        existing.vouchers.push(v);
        existing.totalTransfer += transfer;
        existing.totalFees += fee;
        existing.totalOutflow += transfer + fee;
      } else {
        groups.set(code, {
          companyCode: compInfo.code || code,
          companyName: compInfo.name,
          taxId: compInfo.taxId || '-',
          vouchers: [v],
          totalTransfer: transfer,
          totalFees: fee,
          totalOutflow: transfer + fee
        });
      }
    });

    return Array.from(groups.entries())
      .sort(([codeA], [codeB]) => {
        const idxA = orderIndex.has(codeA) ? (orderIndex.get(codeA) as number) : 999;
        const idxB = orderIndex.has(codeB) ? (orderIndex.get(codeB) as number) : 999;
        return idxA !== idxB ? idxA - idxB : codeA.localeCompare(codeB);
      })
      .map(([, bucket]) => bucket);
  }, [paidVouchers, masterData.companies]);

  const summary = useMemo(() => {
    let totalTransfer = 0;
    let totalFees = 0;
    paidVouchers.forEach(v => {
      totalTransfer += v.transferAmount || v.totalAmount || 0;
      totalFees += v.fee || 0;
    });
    return {
      count: paidVouchers.length,
      totalTransfer,
      totalFees,
      totalOutflow: totalTransfer + totalFees
    };
  }, [paidVouchers]);

  const payerAccountSummary = useMemo(() => buildPayerAccountSummary(paidVouchers), [paidVouchers]);
  const projectSummary = useMemo(() => buildProjectSummary(paidVouchers), [paidVouchers]);

  const isInline = layoutMode === 'inline';

  useEffect(() => {
    if (!isOpen || isInline) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isInline, onClose]);

  if (!isOpen) return null;

  const dateDisplayLabel = selectedDate.trim() ? `วันที่ ${selectedDate.trim()}` : 'ทุกวันที่โอนจ่าย (สะสมทั้งหมด)';

  const handlePrint = () => {
    window.print();
  };

  // Reusable Single-Entity Printable Report Sheet (100% Legal & Tax Compliant Header)
  const renderEntitySheet = (entityCode: string, entityVouchers: Disbursement[], addPageBreakAfter: boolean) => {
    const companyInfo = getCompanyProfile(entityCode);
    const companyTheme = getCompanyDocumentTheme(entityCode);
    const entityAccountRows = buildPayerAccountSummary(entityVouchers);
    const entityProjectRows = buildProjectSummary(entityVouchers);

    let entityTransfer = 0;
    let entityFees = 0;
    entityVouchers.forEach(v => {
      entityTransfer += v.transferAmount || v.totalAmount || 0;
      entityFees += v.fee || 0;
    });
    const entityOutflow = entityTransfer + entityFees;

    return (
      <div
        key={`sheet-${entityCode}`}
        className={`bg-white border border-slate-300 rounded-xl p-5 sm:p-7 shadow-xs print:border-none print:shadow-none print:rounded-none print:p-2 text-slate-900 font-['Sarabun',sans-serif] ${
          addPageBreakAfter ? 'mb-6 print:mb-0 break-after-page print:break-after-page' : ''
        }`}
      >
        {/* Entity Official Header */}
        <div className={`text-center pb-3 mb-4 pt-2 border-b-2 border-black ${companyTheme.borderAccentClass}`}>
          {companyInfo.logoUrl && (
            <img
              src={companyInfo.logoUrl}
              alt={companyInfo.name}
              referrerPolicy="no-referrer"
              className="h-11 w-auto object-contain mx-auto mb-1.5"
            />
          )}
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <span className={`px-2 py-0.5 rounded text-[10px] font-black font-mono ${companyTheme.badgeClass}`}>
              {companyInfo.logoText}
            </span>
            <h1 className="text-lg font-black text-slate-900 tracking-tight">
              {companyInfo.fullName}
            </h1>
          </div>
          {companyInfo.nameEn && (
            <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
              {companyInfo.nameEn}
            </p>
          )}
          <p className="text-xs text-slate-700 leading-relaxed mt-0.5">
            {companyInfo.address}
            {companyInfo.taxId !== '-'
              ? ` • เลขประจำตัวผู้เสียภาษี ${companyInfo.taxId} (${companyInfo.branch || 'สำนักงานใหญ่'})`
              : ''}
            {companyInfo.phone && companyInfo.phone !== '-' ? ` • โทรศัพท์ ${companyInfo.phone}` : ''}
            {companyInfo.email ? ` • E-Mail: ${companyInfo.email}` : ''}
          </p>
          <div className="inline-block mt-2 px-4 py-1 bg-slate-100 border border-slate-300 rounded-lg">
            <h2 className="text-sm font-bold text-slate-900">
              รายงานการโอนเงินประจำวัน (Daily Transfer Report) · {dateDisplayLabel}
            </h2>
          </div>
        </div>

        {/* 4 Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-xl text-center">
            <span className="text-[11px] font-bold text-emerald-800 block">จำนวนรายการโอน</span>
            <span className="text-xl font-black text-emerald-950 font-mono tabular-nums">{entityVouchers.length}</span>
          </div>
          <div className="p-3 bg-blue-50/80 border border-blue-200 rounded-xl text-center">
            <span className="text-[11px] font-bold text-blue-800 block">ยอดโอนจ่ายคู่ค้า (บาท)</span>
            <span className="text-xl font-black text-blue-950 font-mono tabular-nums">{formatMoney(entityTransfer)}</span>
          </div>
          <div className="p-3 bg-purple-50/80 border border-purple-200 rounded-xl text-center">
            <span className="text-[11px] font-bold text-purple-800 block">ค่าธรรมเนียม (บาท)</span>
            <span className="text-xl font-black text-purple-950 font-mono tabular-nums">{formatMoney(entityFees)}</span>
          </div>
          <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl text-center">
            <span className="text-[11px] font-bold text-amber-800 block">ยอดตัดบัญชีรวม (บาท)</span>
            <span className="text-xl font-black text-amber-950 font-mono tabular-nums">{formatMoney(entityOutflow)}</span>
          </div>
        </div>

        {/* Payer Bank Account Summary (Bank Reconciliation) */}
        <div className="mb-5 break-inside-avoid">
          <h3 className="text-xs font-bold text-slate-800 mb-1.5 flex items-center gap-1.5">
            <Landmark className="w-3.5 h-3.5 text-[#005aa9]" />
            <span>สรุปยอดตัดจ่ายแยกตามบัญชีธนาคารผู้จ่าย (สำหรับกระทบยอด Bank Statement)</span>
          </h3>
          <div className="border border-slate-300 rounded-lg overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-800 font-bold">
                  <th className="border border-slate-300 py-1.5 px-3 text-left">บัญชีธนาคารที่ตัดจ่าย ({companyInfo.logoText})</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-center w-20">จำนวน</th>
                  <th className="border border-slate-300 py-1.5 px-3 text-right w-32">ยอดโอน (บาท)</th>
                  <th className="border border-slate-300 py-1.5 px-3 text-right w-24">ค่าธรรมเนียม</th>
                  <th className="border border-slate-300 py-1.5 px-3 text-right w-36">รวมตัดบัญชี (บาท)</th>
                </tr>
              </thead>
              <tbody>
                {entityAccountRows.length > 0 ? (
                  entityAccountRows.map((acc, i) => (
                    <tr key={i} className={i % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                      <td className="border border-slate-300 py-1.5 px-3 font-mono font-semibold text-slate-900">
                        {acc.payerAccount}
                      </td>
                      <td className="border border-slate-300 py-1.5 px-2 text-center font-mono tabular-nums">{acc.count}</td>
                      <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums">
                        {formatMoney(acc.totalTransfer)}
                      </td>
                      <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums text-slate-600">
                        {formatMoney(acc.totalFees)}
                      </td>
                      <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatMoney(acc.totalOutflow)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="py-3 text-center text-slate-400">
                      ไม่มีรายการตัดบัญชีในวันที่เลือก
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Detailed Transfer Rows */}
        <div className="mb-5">
          <h3 className="text-xs font-bold text-slate-800 mb-1.5 flex items-center gap-1.5">
            <span>รายละเอียดรายการโอนจ่าย</span>
            <span className="text-[10px] text-slate-500 font-normal">({entityVouchers.length} รายการ)</span>
          </h3>
          <div className="border border-slate-300 rounded-lg overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-900 text-center font-bold">
                  <th className="border border-slate-300 py-1.5 px-1.5 w-9">ลำดับ</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-left">ใบสำคัญจ่าย (PV) / ใบขอตั้งเบิก (DBM)</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-left">ผู้รับเงิน &amp; บัญชีปลายทาง</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-left">บัญชีที่ตัดจ่าย / Ref</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-left">โครงการ</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-left">รายการ</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-right">ยอดโอน (บาท)</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-right">ค่าธรรมเนียม</th>
                </tr>
              </thead>
              <tbody>
                {entityVouchers.length > 0 ? (
                  entityVouchers.map((voucher, idx) => (
                    <tr key={voucher.id} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                      <td className="border border-slate-300 text-center py-1.5 font-mono">{idx + 1}</td>
                      <td className="border border-slate-300 py-1.5 px-2 font-mono text-[10px]">
                        <div className="font-bold text-slate-900">{voucher.pvNo || '-'}</div>
                        <div className="text-slate-500">{voucher.dbmNo}</div>
                        <div className="text-[9px] text-slate-400">จ่าย: {voucher.paymentDate || '-'}</div>
                      </td>
                      <td className="border border-slate-300 py-1.5 px-2">
                        <div className="font-bold text-slate-900">{voucher.payeeName}</div>
                        <div className="font-mono text-[10px] text-slate-600">{voucher.payeeBankAccount || '-'}</div>
                      </td>
                      <td className="border border-slate-300 py-1.5 px-2 font-mono text-[10px]">
                        <div className="font-semibold text-slate-800">{voucher.payerAccount || '-'}</div>
                        <div className="text-slate-500">
                          {voucher.paymentMethod || 'โอน'}
                          {voucher.chequeNo ? ` · Ref: ${voucher.chequeNo}` : ''}
                        </div>
                      </td>
                      <td className="border border-slate-300 py-1.5 px-2 text-slate-800 max-w-[140px] whitespace-normal">
                        {voucher.project}
                      </td>
                      <td className="border border-slate-300 py-1.5 px-2 text-slate-700 whitespace-normal">
                        {voucher.items && voucher.items.length > 0 ? (
                          voucher.items.map((it, i) => (
                            <div key={i} className="text-[10px]">
                              • {it.description} ({formatMoney(it.amount)})
                            </div>
                          ))
                        ) : (
                          <span className="text-[10px]">{voucher.expenseType}</span>
                        )}
                      </td>
                      <td className="border border-slate-300 py-1.5 px-2 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatMoney(voucher.transferAmount || voucher.totalAmount)}
                      </td>
                      <td className="border border-slate-300 py-1.5 px-2 text-right font-mono tabular-nums text-slate-600">
                        {formatMoney(voucher.fee || 0)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-400 font-medium">
                      ไม่พบรายการโอนจ่ายของ {companyInfo.logoText} ในเงื่อนไขวันที่ที่เลือก
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-black text-slate-900">
                  <td colSpan={6} className="border border-slate-300 py-2 px-3 text-right text-xs">
                    รวมยอดสุทธิ {companyInfo.logoText} ({entityVouchers.length} รายการ)
                  </td>
                  <td className="border border-slate-300 py-2 px-2 text-right font-mono tabular-nums text-xs">
                    {formatMoney(entityTransfer)}
                  </td>
                  <td className="border border-slate-300 py-2 px-2 text-right font-mono tabular-nums text-xs">
                    {formatMoney(entityFees)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Summary by Project */}
        <div className="mb-5 break-inside-avoid">
          <h3 className="text-xs font-bold text-slate-800 mb-1.5">สรุปยอดแยกตามโครงการ ({companyInfo.logoText})</h3>
          <div className="border border-slate-300 rounded-lg overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-800 text-center font-bold">
                  <th className="border border-slate-300 py-1.5 px-3 text-left w-3/5">โครงการ</th>
                  <th className="border border-slate-300 py-1.5 px-3 w-1/5">จำนวนรายการ</th>
                  <th className="border border-slate-300 py-1.5 px-3 text-right w-1/5">ยอดโอนรวม (บาท)</th>
                </tr>
              </thead>
              <tbody>
                {entityProjectRows.length > 0 ? (
                  entityProjectRows.map((p, idx) => (
                    <tr key={idx} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                      <td className="border border-slate-300 py-1.5 px-3 font-medium text-slate-900">{p.project}</td>
                      <td className="border border-slate-300 py-1.5 px-3 text-center font-mono tabular-nums">{p.count}</td>
                      <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatMoney(p.total)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={3} className="py-3 text-center text-slate-400">
                      ไม่มีข้อมูลสรุปโครงการ
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Signatures Block */}
        <div className="grid grid-cols-3 gap-4 mt-6 pt-4 border-t border-slate-200 break-inside-avoid">
          <div className="border border-slate-300 rounded-xl p-3 text-center">
            <div className="text-[10px] text-slate-500 mb-1">{dateDisplayLabel}</div>
            <div className="border-b border-slate-400 h-9 mb-2"></div>
            <div className="font-bold text-xs text-slate-900">ผู้จัดทำรายงาน</div>
            <div className="text-[11px] text-slate-700 mt-1 font-medium">{recordedByName}</div>
          </div>
          <div className="border border-slate-300 rounded-xl p-3 text-center">
            <div className="text-[10px] text-slate-500 mb-1">{dateDisplayLabel}</div>
            <div className="border-b border-slate-400 h-9 mb-2"></div>
            <div className="font-bold text-xs text-slate-900">ผู้ตรวจสอบ (บัญชี)</div>
            <div className="text-[11px] text-slate-400 mt-1">.................................................</div>
          </div>
          <div className="border border-slate-300 rounded-xl p-3 text-center">
            <div className="text-[10px] text-slate-500 mb-1">{dateDisplayLabel}</div>
            <div className="border-b border-slate-400 h-9 mb-2"></div>
            <div className="font-bold text-xs text-slate-900">ผู้อนุมัติ</div>
            <div className="text-[11px] text-slate-400 mt-1">.................................................</div>
          </div>
        </div>

        {/* Legal Footer */}
        <div className="mt-4 p-2.5 bg-slate-50 border-l-4 border-slate-700 rounded text-[10px] text-slate-600 break-inside-avoid">
          <strong>หมายเหตุ:</strong> เอกสารรายงานการโอนจ่ายประจำวันเฉพาะนิติบุคคล <strong>{companyInfo.fullName}</strong>
          {companyInfo.taxId !== '-' ? ` (Tax ID: ${companyInfo.taxId})` : ''} · ใช้ประกอบแฟ้มใบสำคัญจ่าย (PV) และกระทบยอด Bank Statement
        </div>
      </div>
    );
  };

  // Consolidated Group Executive Sheet (ALL companies, grouped by company + payer bank account, NO single-entity Tax ID)
  const renderConsolidatedGroupSheet = () => {
    const coveredCodes = companyBuckets.map(b => b.companyCode).join(', ');

    return (
      <div className="bg-white border border-slate-300 rounded-xl p-5 sm:p-7 shadow-xs print:border-none print:shadow-none print:rounded-none print:p-2 text-slate-900 font-['Sarabun',sans-serif]">
        {/* Group Consolidated Header (Never spoofs BTC's Tax ID) */}
        <div className="text-center pb-3 mb-4 pt-2 border-b-2 border-black border-t-4 border-t-slate-800">
          <div className="flex items-center justify-center gap-2 flex-wrap mb-1">
            <span className="px-2.5 py-0.5 rounded bg-blue-50 text-[#005aa9] border border-blue-200 text-[10px] font-black font-mono tracking-wide">
              GROUP CONSOLIDATED · บริหารภายใน
            </span>
          </div>
          <h1 className="text-lg font-black text-slate-900 tracking-tight">
            รายงานสรุปการโอนเงินประจำวันรวมทุกนิติบุคคลในเครือ
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            สรุปกระแสเงินสดจ่ายจริงสำหรับผู้บริหาร · ครอบคลุมนิติบุคคล: <strong>{coveredCodes || 'ทุกบริษัทในเครือ'}</strong>
          </p>
          <div className="inline-block mt-2 px-4 py-1 bg-amber-50 border border-amber-300 rounded-lg">
            <h2 className="text-sm font-bold text-amber-950">
              รายงานโอนจ่ายรวม (Group Cash Outflow Summary) · {dateDisplayLabel}
            </h2>
          </div>
          <p className="text-[10px] text-amber-800 mt-1.5 font-medium">
            * ใช้สำหรับผู้บริหารตรวจยอดเงินออกรวมทั้งเครือเท่านั้น · หากนำไปแนบแฟ้มภาษีรายบริษัท กรุณาสลับไปโหมด &quot;แยกชุดทีละบริษัท&quot;
          </p>
        </div>

        {/* 4 Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-xl text-center">
            <span className="text-[11px] font-bold text-emerald-800 block">จำนวนรายการรวม</span>
            <span className="text-xl font-black text-emerald-950 font-mono tabular-nums">{summary.count}</span>
          </div>
          <div className="p-3 bg-blue-50/80 border border-blue-200 rounded-xl text-center">
            <span className="text-[11px] font-bold text-blue-800 block">ยอดโอนจ่ายรวม (บาท)</span>
            <span className="text-xl font-black text-blue-950 font-mono tabular-nums">{formatMoney(summary.totalTransfer)}</span>
          </div>
          <div className="p-3 bg-purple-50/80 border border-purple-200 rounded-xl text-center">
            <span className="text-[11px] font-bold text-purple-800 block">ค่าธรรมเนียมรวม (บาท)</span>
            <span className="text-xl font-black text-purple-950 font-mono tabular-nums">{formatMoney(summary.totalFees)}</span>
          </div>
          <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl text-center">
            <span className="text-[11px] font-bold text-amber-800 block">เงินไหลออกรวมทั้งเครือ</span>
            <span className="text-xl font-black text-amber-950 font-mono tabular-nums">{formatMoney(summary.totalOutflow)}</span>
          </div>
        </div>

        {/* 2-Level Summary: Company -> Payer Bank Account */}
        <div className="mb-5 break-inside-avoid">
          <h3 className="text-xs font-bold text-slate-800 mb-1.5 flex items-center gap-1.5">
            <Landmark className="w-3.5 h-3.5 text-[#005aa9]" />
            <span>สรุปยอดเงินออกแยกตามนิติบุคคล และบัญชีธนาคารที่ตัดจ่าย</span>
          </h3>
          <div className="border border-slate-300 rounded-lg overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-900 font-bold">
                  <th className="border border-slate-300 py-1.5 px-3 text-left w-28">นิติบุคคล</th>
                  <th className="border border-slate-300 py-1.5 px-3 text-left">บัญชีธนาคารผู้จ่าย</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-center w-20">รายการ</th>
                  <th className="border border-slate-300 py-1.5 px-3 text-right w-32">ยอดโอน (บาท)</th>
                  <th className="border border-slate-300 py-1.5 px-3 text-right w-24">ค่าธรรมเนียม</th>
                  <th className="border border-slate-300 py-1.5 px-3 text-right w-36">รวมตัดบัญชี (บาท)</th>
                </tr>
              </thead>
              <tbody>
                {payerAccountSummary.length > 0 ? (
                  payerAccountSummary.map((row, idx) => {
                    const compTheme = resolveCompanyThemeForValue(row.companyCode);
                    return (
                      <tr key={idx} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                        <td className="border border-slate-300 py-1.5 px-3">
                          <span className={`px-1.5 py-0.5 rounded font-mono font-bold text-[10px] ${compTheme.badgeClass}`}>
                            {row.companyCode}
                          </span>
                        </td>
                        <td className="border border-slate-300 py-1.5 px-3 font-mono font-semibold text-slate-900">
                          {row.payerAccount}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 text-center font-mono tabular-nums">{row.count}</td>
                        <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums">
                          {formatMoney(row.totalTransfer)}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums text-slate-600">
                          {formatMoney(row.totalFees)}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                          {formatMoney(row.totalOutflow)}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-slate-400">
                      ไม่พบรายการโอนจ่ายในวันที่ที่เลือก
                    </td>
                  </tr>
                )}
              </tbody>
              {payerAccountSummary.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-100 font-black text-slate-900">
                    <td colSpan={2} className="border border-slate-300 py-2 px-3 text-right">
                      รวมยอดตัดบัญชีทุกนิติบุคคล ({summary.count} รายการ)
                    </td>
                    <td className="border border-slate-300 py-2 px-2 text-center font-mono tabular-nums">{summary.count}</td>
                    <td className="border border-slate-300 py-2 px-3 text-right font-mono tabular-nums">
                      {formatMoney(summary.totalTransfer)}
                    </td>
                    <td className="border border-slate-300 py-2 px-3 text-right font-mono tabular-nums">
                      {formatMoney(summary.totalFees)}
                    </td>
                    <td className="border border-slate-300 py-2 px-3 text-right font-mono tabular-nums">
                      {formatMoney(summary.totalOutflow)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* Grouped Transfer Detail Table (Per-Company Sections + Subtotals) */}
        <div className="mb-5">
          <h3 className="text-xs font-bold text-slate-800 mb-1.5 flex items-center gap-1.5">
            <span>รายละเอียดรายการโอนจ่าย (จัดกลุ่มแยกตามบริษัทพร้อมยอดรวมย่อย)</span>
            <span className="text-[10px] text-slate-500 font-normal">({paidVouchers.length} รายการ)</span>
          </h3>
          <div className="border border-slate-300 rounded-lg overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-blue-800 text-white text-center font-bold">
                  <th className="border border-slate-300 py-1.5 px-1.5 w-9">ลำดับ</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-left">ใบสำคัญจ่าย (PV) / ใบขอตั้งเบิก (DBM)</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-left">ผู้รับเงิน &amp; บัญชีปลายทาง</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-left">บัญชีที่ตัดจ่าย / Ref</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-left">โครงการ</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-left">รายการ</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-right">ยอดโอน (บาท)</th>
                  <th className="border border-slate-300 py-1.5 px-2 text-right">ค่าธรรมเนียม</th>
                </tr>
              </thead>
              <tbody>
                {companyBuckets.length > 0 ? (
                  companyBuckets.map(bucket => {
                    const compTheme = resolveCompanyThemeForValue(bucket.companyCode);
                    return (
                      <React.Fragment key={bucket.companyCode}>
                        <tr className="bg-slate-100 border-t-2 border-t-slate-400">
                          <td colSpan={8} className="border border-slate-300 py-1.5 px-3 font-bold text-slate-900">
                            <div className="flex items-center justify-between flex-wrap gap-2">
                              <div className="flex items-center gap-2">
                                <span className={`px-1.5 py-0.5 rounded font-mono font-bold text-[10px] ${compTheme.badgeClass}`}>
                                  {bucket.companyCode}
                                </span>
                                <span>{bucket.companyName}</span>
                                {bucket.taxId !== '-' && (
                                  <span className="text-[10px] font-mono text-slate-500 font-normal">
                                    (Tax ID: {bucket.taxId})
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] font-mono text-slate-600">
                                {bucket.vouchers.length} รายการ · รวม {formatMoney(bucket.totalTransfer)} บาท
                              </span>
                            </div>
                          </td>
                        </tr>
                        {bucket.vouchers.map((voucher, idx) => (
                          <tr key={voucher.id} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                            <td className="border border-slate-300 text-center py-1.5 font-mono">{idx + 1}</td>
                            <td className="border border-slate-300 py-1.5 px-2 font-mono text-[10px]">
                              <div className="font-bold text-slate-900">{voucher.pvNo || '-'}</div>
                              <div className="text-slate-500">{voucher.dbmNo}</div>
                              <div className="text-[9px] text-slate-400">จ่าย: {voucher.paymentDate || '-'}</div>
                            </td>
                            <td className="border border-slate-300 py-1.5 px-2">
                              <div className="font-bold text-slate-900">{voucher.payeeName}</div>
                              <div className="font-mono text-[10px] text-slate-600">{voucher.payeeBankAccount || '-'}</div>
                            </td>
                            <td className="border border-slate-300 py-1.5 px-2 font-mono text-[10px]">
                              <div className="font-semibold text-slate-800">{voucher.payerAccount || '-'}</div>
                              <div className="text-slate-500">
                                {voucher.paymentMethod || 'โอน'}
                                {voucher.chequeNo ? ` · Ref: ${voucher.chequeNo}` : ''}
                              </div>
                            </td>
                            <td className="border border-slate-300 py-1.5 px-2 text-slate-800 max-w-[140px] whitespace-normal">
                              {voucher.project}
                            </td>
                            <td className="border border-slate-300 py-1.5 px-2 text-slate-700 whitespace-normal">
                              {voucher.items && voucher.items.length > 0 ? (
                                voucher.items.map((it, i) => (
                                  <div key={i} className="text-[10px]">
                                    • {it.description} ({formatMoney(it.amount)})
                                  </div>
                                ))
                              ) : (
                                <span className="text-[10px]">{voucher.expenseType}</span>
                              )}
                            </td>
                            <td className="border border-slate-300 py-1.5 px-2 text-right font-mono tabular-nums font-bold text-slate-900">
                              {formatMoney(voucher.transferAmount || voucher.totalAmount)}
                            </td>
                            <td className="border border-slate-300 py-1.5 px-2 text-right font-mono tabular-nums text-slate-600">
                              {formatMoney(voucher.fee || 0)}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-blue-50/50 font-bold text-slate-800">
                          <td colSpan={6} className="border border-slate-300 py-1.5 px-3 text-right text-[11px]">
                            รวมย่อย {bucket.companyCode} ({bucket.vouchers.length} รายการ)
                          </td>
                          <td className="border border-slate-300 py-1.5 px-2 text-right font-mono tabular-nums">
                            {formatMoney(bucket.totalTransfer)}
                          </td>
                          <td className="border border-slate-300 py-1.5 px-2 text-right font-mono tabular-nums text-slate-600">
                            {formatMoney(bucket.totalFees)}
                          </td>
                        </tr>
                      </React.Fragment>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-400 font-medium">
                      ไม่พบรายการโอนจ่ายที่บันทึกจ่ายแล้วในวันที่ที่เลือก (กด &quot;ทุกวัน&quot; เพื่อดูรายการโอนสะสมทั้งหมด)
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="bg-blue-100 font-black text-blue-950">
                  <td colSpan={6} className="border border-slate-300 py-2 px-3 text-right text-xs">
                    รวมยอดโอนทั้งเครือ ({paidVouchers.length} รายการ)
                  </td>
                  <td className="border border-slate-300 py-2 px-2 text-right font-mono tabular-nums text-sm">
                    {formatMoney(summary.totalTransfer)}
                  </td>
                  <td className="border border-slate-300 py-2 px-2 text-right font-mono tabular-nums text-xs">
                    {formatMoney(summary.totalFees)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Summary by Project */}
        <div className="mb-5 break-inside-avoid">
          <h3 className="text-xs font-bold text-slate-800 mb-1.5">สรุปยอดตามโครงการ (ทุกนิติบุคคล)</h3>
          <div className="border border-slate-300 rounded-lg overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-800 text-center font-bold">
                  <th className="border border-slate-300 py-1.5 px-3 text-left w-24">บริษัท</th>
                  <th className="border border-slate-300 py-1.5 px-3 text-left">โครงการ</th>
                  <th className="border border-slate-300 py-1.5 px-3 w-24">จำนวนรายการ</th>
                  <th className="border border-slate-300 py-1.5 px-3 text-right w-36">ยอดโอนรวม (บาท)</th>
                </tr>
              </thead>
              <tbody>
                {projectSummary.length > 0 ? (
                  projectSummary.map((p, idx) => {
                    const compTheme = resolveCompanyThemeForValue(p.companyCode);
                    return (
                      <tr key={idx} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                        <td className="border border-slate-300 py-1.5 px-3">
                          <span className={`px-1.5 py-0.5 rounded font-mono font-bold text-[10px] ${compTheme.badgeClass}`}>
                            {p.companyCode}
                          </span>
                        </td>
                        <td className="border border-slate-300 py-1.5 px-3 font-medium text-slate-900">{p.project}</td>
                        <td className="border border-slate-300 py-1.5 px-3 text-center font-mono tabular-nums">{p.count}</td>
                        <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                          {formatMoney(p.total)}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={4} className="py-3 text-center text-slate-400">
                      ไม่มีข้อมูลสรุปโครงการ
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Signatures Block */}
        <div className="grid grid-cols-3 gap-4 mt-6 pt-4 border-t border-slate-200 break-inside-avoid">
          <div className="border border-slate-300 rounded-xl p-3 text-center">
            <div className="text-[10px] text-slate-500 mb-1">{dateDisplayLabel}</div>
            <div className="border-b border-slate-400 h-9 mb-2"></div>
            <div className="font-bold text-xs text-slate-900">ผู้จัดทำรายงาน</div>
            <div className="text-[11px] text-slate-700 mt-1 font-medium">{recordedByName}</div>
          </div>
          <div className="border border-slate-300 rounded-xl p-3 text-center">
            <div className="text-[10px] text-slate-500 mb-1">{dateDisplayLabel}</div>
            <div className="border-b border-slate-400 h-9 mb-2"></div>
            <div className="font-bold text-xs text-slate-900">ผู้ตรวจสอบ (บัญชี)</div>
            <div className="text-[11px] text-slate-400 mt-1">.................................................</div>
          </div>
          <div className="border border-slate-300 rounded-xl p-3 text-center">
            <div className="text-[10px] text-slate-500 mb-1">{dateDisplayLabel}</div>
            <div className="border-b border-slate-400 h-9 mb-2"></div>
            <div className="font-bold text-xs text-slate-900">ผู้อนุมัติ</div>
            <div className="text-[11px] text-slate-400 mt-1">.................................................</div>
          </div>
        </div>

        <div className="mt-4 p-2.5 bg-slate-50 border-l-4 border-amber-500 rounded text-[10px] text-slate-600 break-inside-avoid">
          <strong>หมายเหตุ:</strong> รายงานสรุปการโอนเงินประจำวันรวมทุกนิติบุคคล ({dateDisplayLabel}) · เฉพาะรายการที่บันทึกจ่ายจริง (`paid`) สำหรับผู้บริหารตรวจสอบกระแสเงินสดรวม
        </div>
      </div>
    );
  };

  const renderReportContent = () => {
    if (selectedCompany !== 'ALL') {
      return renderEntitySheet(selectedCompany, paidVouchers, false);
    }
    if (allReportMode === 'split_by_company') {
      if (companyBuckets.length === 0) {
        return (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
            <Calendar className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="text-sm font-bold text-slate-800">
              ไม่พบรายการโอนจ่ายที่บันทึกจ่ายแล้ว ({dateDisplayLabel})
            </h3>
            <p className="text-xs text-slate-500">
              ลองเปลี่ยนวันที่โอน หรือกดปุ่ม &quot;ทุกวัน&quot; เพื่อดูรายการโอนแยกชุดรายนิติบุคคลทั้งหมด
            </p>
          </div>
        );
      }
      return (
        <div className="space-y-6 print:space-y-0">
          {companyBuckets.map((bucket, idx) =>
            renderEntitySheet(bucket.companyCode, bucket.vouchers, idx < companyBuckets.length - 1)
          )}
        </div>
      );
    }
    return renderConsolidatedGroupSheet();
  };

  return (
    <div
      className={
        isInline
          ? 'w-full max-w-6xl mx-auto motion-safe:animate-in motion-safe:fade-in duration-150 print:max-w-none print:m-0'
          : 'fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden print:p-0 print:bg-white print:static print:overflow-visible'
      }
      {...(!isInline
        ? { role: 'dialog', 'aria-modal': true, 'aria-labelledby': 'daily-transfer-report-title' }
        : {})}
    >
      <div
        className={
          isInline
            ? 'bg-white rounded-2xl w-full flex flex-col border border-slate-200 shadow-sm overflow-hidden print:border-none print:shadow-none print:rounded-none print:overflow-visible'
            : 'bg-white rounded-2xl sm:rounded-3xl max-w-5xl w-full max-h-[92vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150 print:border-none print:shadow-none print:max-h-none print:max-w-none print:overflow-visible'
        }
      >
        {/* Top Bar matching Light Corporate Header Style */}
        <div className="print:hidden bg-slate-50 text-slate-900 px-5 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 border-b border-slate-200">
          <div className="flex items-center gap-3 min-w-0">
            {isInline && (
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 min-h-[36px] bg-white hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 border border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>กลับหน้ารายการ</span>
              </button>
            )}
            <div className="w-8 h-8 rounded-lg bg-[#005aa9] text-white flex items-center justify-center font-bold shrink-0 shadow-xs">
              <Calendar className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 id="daily-transfer-report-title" className="text-sm font-bold text-slate-900 tracking-wide">
                  รายงานการโอนประจำวัน (Daily Transfer Report)
                </h3>
                {selectedCompany !== 'ALL' ? (
                  <span className="px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold rounded flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    แยกนิติบุคคล ({selectedCompany}) · อ้างอิงภาษีได้
                  </span>
                ) : allReportMode === 'split_by_company' ? (
                  <span className="px-2 py-0.5 bg-blue-50 text-[#005aa9] border border-blue-200 text-[10px] font-bold rounded flex items-center gap-1">
                    <Layers className="w-3 h-3" />
                    แยกชุดทีละบริษัท ({companyBuckets.length} ชุด)
                  </span>
                ) : (
                  <span className="px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold rounded flex items-center gap-1">
                    <Building2 className="w-3 h-3" />
                    รวมทุกบริษัท · บริหารภายใน
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 font-normal truncate">
                นับเฉพาะรายการที่บันทึกจ่ายจริง (`paid`) · แยกยอดบัญชีตัดจ่ายเพื่อกระทบยอด Statement
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Date Control */}
            <div className="flex items-center gap-1 bg-white border border-slate-200 p-1 rounded-lg">
              <span className="text-[11px] font-semibold text-slate-600 pl-1.5">วันที่จ่าย:</span>
              <input
                type="text"
                value={selectedDate}
                onChange={e => setSelectedDate(e.target.value)}
                placeholder="วว/ดด/ปปปป"
                className="px-2 py-1 bg-slate-50 text-slate-900 border border-slate-200 rounded text-xs font-mono font-bold w-26 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:bg-white"
              />
              <button
                type="button"
                onClick={() => setSelectedDate(getTodayThaiPadded())}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[10px] font-semibold cursor-pointer"
                title="เลือกวันที่ปัจจุบัน"
              >
                วันนี้
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate('')}
                className={`px-2 py-1 rounded text-[10px] font-semibold cursor-pointer ${
                  selectedDate.trim() === ''
                    ? 'bg-[#005aa9] text-white'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
                title="แสดงรายการที่จ่ายแล้วทุกวัน"
              >
                ทุกวัน
              </button>
            </div>

            {/* Company Selector */}
            <div className="relative">
              <select
                aria-label="เลือกบริษัทในรายงานโอนเงิน"
                value={selectedCompany}
                onChange={e => setSelectedCompany(e.target.value)}
                className="appearance-none pl-2.5 pr-7 py-1.5 min-h-[34px] bg-white text-slate-900 border border-slate-300 rounded-lg text-xs font-bold cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-400"
              >
                <option value="ALL">ทุกบริษัทในเครือ (ALL)</option>
                {companyOptions.map(c => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>

            {/* Dual Mode Switcher when ALL */}
            {selectedCompany === 'ALL' && (
              <div className="flex items-center bg-slate-200/70 border border-slate-200 p-0.5 rounded-lg text-[11px]">
                <button
                  type="button"
                  onClick={() => setAllReportMode('consolidated')}
                  className={`px-2.5 py-1 rounded font-semibold cursor-pointer transition-colors ${
                    allReportMode === 'consolidated'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  รวมบริหารภายใน
                </button>
                <button
                  type="button"
                  onClick={() => setAllReportMode('split_by_company')}
                  className={`px-2.5 py-1 rounded font-semibold cursor-pointer transition-colors ${
                    allReportMode === 'split_by_company'
                      ? 'bg-white text-[#005aa9] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  แยกชุดทีละบริษัท
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handlePrint}
              className="px-3.5 py-1.5 min-h-[36px] bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>พิมพ์รายงาน A4</span>
            </button>

            {!isInline && (
              <button
                type="button"
                onClick={onClose}
                aria-label="ปิดหน้าต่าง"
                className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-200/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Report Body Canvas */}
        <div
          id="printable-daily-report"
          className={
            isInline
              ? 'p-4 sm:p-6 bg-slate-50/60 print:bg-white print:p-0'
              : 'p-4 sm:p-6 flex-1 overflow-y-auto print:max-h-none print:overflow-visible print:p-0 bg-slate-50/60 print:bg-white'
          }
        >
          {renderReportContent()}
        </div>
      </div>
    </div>
  );
}
