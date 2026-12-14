import { Transaction, Disbursement, ProjectStats, AccountBalance, MonthlyFinancialSummary, MasterCompany } from '../types';
import { getMasterDataStore, findMasterProject, findMasterExpenseCategory, isCompanyVatRegistered } from '../services/masterDataService';
import { formatThaiDateDisplay } from '../services/btcFlowWorkspaceService';
import { csvCell } from './disbursementExport';

export function formatCurrency(amount: number | undefined | null): string {
  if (amount === undefined || amount === null || isNaN(amount)) return '0.00';
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatNumber(amount: number | undefined | null): string {
  if (amount === undefined || amount === null || isNaN(amount)) return '0.00';
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function isInitialBalanceTransaction(tx: Transaction): boolean {
  const desc = (tx.description || '').toLowerCase();
  const cat = (tx.category || '').toLowerCase();
  return cat.includes('ยอดตั้งต้น') || desc.includes('ยอดตั้งต้น');
}

export function isTransferTransaction(tx: Transaction): boolean {
  const desc = (tx.description || '').toLowerCase();
  const catRaw = (tx.category || '').trim();
  const cat = catRaw.toLowerCase();
  if (catRaw) {
    const masterMatch = findMasterExpenseCategory(getMasterDataStore().expenseCategories, catRaw, { includeInactive: true });
    if (masterMatch?.parentCategory === 'โอนระหว่างบัญชี' || masterMatch?.parentCategory === 'โอนเงินระหว่างบัญชี') {
      return true;
    }
  }
  return (
    cat.includes('โอนระหว่างบัญชี') ||
    cat.includes('โอนเงินระหว่างบัญชี') ||
    cat.includes('ผิดบัญชี') ||
    desc.includes('โอนระหว่างบัญชี') ||
    desc.includes('โอนเงินระหว่างบัญชี') ||
    desc.includes('โอนมาจาก') ||
    desc.includes('โอนไป') ||
    desc.includes('รับจาก ktb') ||
    desc.includes('รับจาก bbl')
  );
}

export function isLoanOrFinancingTransaction(tx: Transaction): boolean {
  const desc = (tx.description || '').toLowerCase();
  const catRaw = (tx.category || '').trim();
  const cat = catRaw.toLowerCase();
  if (catRaw) {
    const masterMatch = findMasterExpenseCategory(getMasterDataStore().expenseCategories, catRaw, { includeInactive: true });
    if (masterMatch?.parentCategory === 'เงินกู้ยืมและเงินหมุนเวียน') {
      return true;
    }
  }
  return (
    cat.includes('เงินยืม') ||
    cat.includes('กู้ยืม') ||
    cat.includes('คืนเงินยืม') ||
    cat.includes('ตั้งวงเงินสดย่อย') ||
    cat.includes('เบิกเงินล่วงหน้า') ||
    cat.includes('สำรองโครงการ') ||
    cat.includes('เบิกสำรองค่าใช้จ่าย') ||
    cat.includes('ลูกหนี้เงินยืม') ||
    desc.includes('เงินยืม') ||
    desc.includes('กู้ยืม') ||
    desc.includes('คืนเงินยืม') ||
    desc.includes('ยืมเงิน') ||
    desc.includes('เงินทดรอง') ||
    desc.includes('ตั้งวงเงินสดย่อย') ||
    cat.includes('กองทุน') ||
    desc.includes('ซื้อ/ขายกองทุน')
  );
}

export const STANDARD_EXPENSE_CATEGORIES = [
  'ภาษี',
  'ประกันสังคม',
  'เงินเดือนพนักงาน',
  'ค่าผลงานผู้รับเหมา',
  'คืนประกันผลงานผู้รับเหมา',
  'ค่าขนส่ง / บรรทุก',
  'ค่าเช่าเครื่องจักรและอุปกรณ์',
  'วัสดุก่อสร้างหลัก',
  'เชื้อเพลิง / น้ำมัน',
  'อะไหล่',
  'วัสดุก่อสร้างทั่วไป',
  'สาธารณูปโภค',
  'ค่าประกันภัยและค่าธรรมเนียม',
  'ทั่วไป',
] as const;

export const NON_PL_BALANCE_SHEET_CATEGORIES = [
  'ทรัพย์สินถาวรและยานพาหนะ',
  'เงินมัดจำและเงินประกันรับคืน',
  'เงินหักนำส่ง (Clearing)',
  'เงินกู้ยืมและเงินหมุนเวียน',
  'โอนระหว่างบัญชี',
  'โอนเงินระหว่างบัญชี',
  'ยอดตั้งต้น',
] as const;

export function isTaxClearingOrNonDeductibleTransaction(tx: Transaction): boolean {
  const fullText = `${tx.description || ''} ${tx.category || ''}`.toLowerCase();
  // คืนเงินประกันผลงานผู้รับเหมา = จ่ายคืนเจ้าหนี้เงินประกันผลงาน (Balance Sheet Liability) ไม่ใช่ต้นทุนโครงการ
  if (fullText.includes('คืนประกัน') || fullText.includes('ประกันผลงาน')) {
    return true;
  }
  // นำส่ง ภ.พ.30 (VAT) หรือ ภาษีเงินได้นิติบุคคล (ภ.ง.ด.50/51) ไม่ใช่ค่าใช้จ่ายดำเนินงาน (มาตรา 65 ตรี / Balance Sheet Clearing)
  if (
    fullText.includes('ภ.พ.30') ||
    fullText.includes('ภพ.30') ||
    fullText.includes('ภพ30') ||
    fullText.includes('ภาษีมูลค่าเพิ่ม') ||
    fullText.includes('ภ.ง.ด.50') ||
    fullText.includes('ภงด.50') ||
    fullText.includes('ภ.ง.ด.51') ||
    fullText.includes('ภงด.51') ||
    fullText.includes('ภาษีเงินได้นิติบุคคล')
  ) {
    return true;
  }
  return false;
}

/**
 * ต้นทุน/ค่าใช้จ่ายสุทธิทางบัญชีและภาษี:
 * - หากบันทึกยอดก่อน VAT (subTotalAmount) และบริษัทจดทะเบียน VAT และเป็นใบกำกับภาษีซื้อขอคืนได้ -> ใช้ยอดไม่รวมภาษีซื้อ (ถือเป็นลูกหนี้ภาษีซื้อ)
 * - หากเป็นภาษีซื้อต้องห้าม หรือบริษัทไม่ได้จด VAT -> รวม VAT เป็นต้นทุนค่าใช้จ่ายตามประมวลรัษฎากร
 * - ยอด Statement ธนาคาร (computeAccountBalances) ยังคงใช้ tx.debit / tx.credit จริง 100%
 */
export function getEffectiveOperatingCost(tx: Transaction): number {
  const credit = tx.credit || 0;
  if (credit <= 0) return 0;

  const subTotal = tx.subTotalAmount || 0;
  const vat = tx.vatAmount || 0;
  const isVatDeductible =
    isCompanyVatRegistered(tx.company) &&
    tx.taxInvoiceType !== 'non_deductible_vat' &&
    tx.taxInvoiceType !== 'none' &&
    tx.taxInvoiceType !== 'receipt_no_vat';

  if (subTotal > 0) {
    return isVatDeductible ? subTotal : subTotal + vat;
  }

  if (vat > 0 && isVatDeductible) {
    const wht = tx.whtAmount || 0;
    const ret = tx.retentionAmount || 0;
    return Math.max(0, credit + wht + ret - vat);
  }

  return credit;
}

export function isBalanceSheetNonOperatingTransaction(
  tx: Transaction
): 'fixed_asset' | 'deposit' | 'clearing' | null {
  const catRaw = (tx.category || '').trim();
  const masterMatch = catRaw
    ? findMasterExpenseCategory(getMasterDataStore().expenseCategories, catRaw, { includeInactive: true })
    : undefined;
  const resolvedParent = masterMatch?.parentCategory || categorizeTransaction(tx);

  if (resolvedParent === 'ทรัพย์สินถาวรและยานพาหนะ') return 'fixed_asset';
  if (resolvedParent === 'เงินมัดจำและเงินประกันรับคืน') return 'deposit';
  if (resolvedParent === 'เงินหักนำส่ง (Clearing)' || resolvedParent === 'คืนประกันผลงานผู้รับเหมา') return 'clearing';
  if (isTaxClearingOrNonDeductibleTransaction(tx)) return 'clearing';

  // Safety net: any category marked internal in Master Data that isn't initial/transfer/loan must NEVER enter P&L
  if (
    masterMatch?.kind === 'internal' &&
    !isInitialBalanceTransaction(tx) &&
    !isTransferTransaction(tx) &&
    !isLoanOrFinancingTransaction(tx)
  ) {
    return 'clearing';
  }
  return null;
}

export function categorizeTransaction(tx: Transaction): string {
  const desc = (tx.description || '').toLowerCase();
  const catRaw = (tx.category || '').trim();
  const cat = catRaw.toLowerCase();
  const fullText = `${desc} ${cat}`;

  if (fullText.includes('ยอดตั้งต้น')) return 'ยอดตั้งต้น';
  if (fullText.includes('โอนเงินระหว่างบัญชี') || fullText.includes('โอนระหว่างบัญชี') || fullText.includes('โอนมาจาก') || fullText.includes('รับจาก') || cat.includes('ผิดบัญชี')) return 'โอนเงินระหว่างบัญชี';
  if (fullText.includes('กองทุน')) return 'ซื้อ/ขายกองทุน';
  if (fullText.includes('เงินยืม') || fullText.includes('กู้ยืม') || fullText.includes('คืนเงินยืม') || fullText.includes('ตั้งวงเงินสดย่อย') || fullText.includes('เบิกเงินล่วงหน้า') || fullText.includes('สำรองโครงการ') || fullText.includes('เบิกสำรองค่าใช้จ่าย')) return 'เงินกู้ยืมและเงินหมุนเวียน';

  // Exact standard or balance-sheet category match takes precedence
  if (
    (STANDARD_EXPENSE_CATEGORIES as readonly string[]).includes(catRaw) ||
    (NON_PL_BALANCE_SHEET_CATEGORIES as readonly string[]).includes(catRaw)
  ) {
    return catRaw;
  }

  // Consult registered Master Expense Categories (sub-expense -> parent category mapping)
  if (catRaw) {
    const masterMatch = findMasterExpenseCategory(getMasterDataStore().expenseCategories, catRaw, { includeInactive: true });
    if (masterMatch && masterMatch.parentCategory) {
      return masterMatch.parentCategory;
    }
  }

  // Balance Sheet CapEx / Deposits / Payroll Clearing (TFRS & Sec. 65 ter)
  if (fullText.includes('ซื้อรถ') || fullText.includes('รถตรวจการ')) return 'ทรัพย์สินถาวรและยานพาหนะ';
  if (fullText.includes('มัดจำ')) return 'เงินมัดจำและเงินประกันรับคืน';
  if (fullText.includes('กยศ')) return 'เงินหักนำส่ง (Clearing)';

  // Must check retention refund BEFORE subcontractor/contractor match (contains 'ผู้รับเหมา')
  if (fullText.includes('คืนประกัน') || fullText.includes('ประกันผลงาน')) return 'คืนประกันผลงานผู้รับเหมา';
  // Must check social security BEFORE tax
  if (fullText.includes('ประกันสังคม') || fullText.includes('สปส')) return 'ประกันสังคม';
  if (fullText.includes('เงินเดือน') || fullText.includes('สำรองเงินเดือน') || fullText.includes('ค่าแรง')) return 'เงินเดือนพนักงาน';
  if (fullText.includes('ภงด') || fullText.includes('ภ.ง.ด') || fullText.includes('ภพ.30') || fullText.includes('ภ.พ.30') || fullText.includes('ภ.พ') || fullText.includes('สรรพากร') || fullText.includes('ภาษี') || fullText.includes('อากรแสตมป์') || fullText.includes('อส.9') || fullText.includes('อ.ส.9')) return 'ภาษี';
  if (fullText.includes('เบี้ยประกัน') || fullText.includes('ประกันภัย') || fullText.includes('พรบ') || fullText.includes('พ.ร.บ') || fullText.includes('จดทะเบียนรถ') || fullText.includes('ตรวจสภาพรถ')) return 'ค่าประกันภัยและค่าธรรมเนียม';
  if (fullText.includes('ขนส่ง') || fullText.includes('ขนย้าย') || fullText.includes('บรรทุก') || fullText.includes('ค่าเที่ยว') || fullText.includes('รถบรรทุก') || fullText.includes('สิบล้อ') || fullText.includes('เทรลเลอร์')) return 'ค่าขนส่ง / บรรทุก';
  if (fullText.includes('ค่าเช่า')) return 'ค่าเช่าเครื่องจักรและอุปกรณ์';
  if (fullText.includes('น้ำมัน') || fullText.includes('เชื้อเพลิง') || fullText.includes('fleet card') || fullText.includes('ดีเซล') || fullText.includes('เบนซิน') || fullText.includes('ไฮดรอลิค') || fullText.includes('หล่อลื่น')) return 'เชื้อเพลิง / น้ำมัน';
  if (fullText.includes('สาธารณูปโภค') || fullText.includes('ไฟฟ้า') || fullText.includes('น้ำประปา') || fullText.includes('น้ำบาดาล') || fullText.includes('ประปา') || fullText.includes('โทรศัพท์') || fullText.includes('3bb') || fullText.includes('อินเทอร์เน็ต') || fullText.includes('อินเตอร์เน็ต') || fullText.includes('เน็ทเวอร์ค')) return 'สาธารณูปโภค';
  if (fullText.includes('ค่าผลงาน') || fullText.includes('รับเหมา') || fullText.includes('ผู้รับเหมา') || fullText.includes('ตอกเสาเข็ม') || fullText.includes('แบริเออร์') || fullText.includes('กำแพงกันดิน') || fullText.includes('mse wall') || fullText.includes('box culvert') || fullText.includes('สะพาน') || fullText.includes('pavement') || fullText.includes('เทถนน') || fullText.includes('ขุดดิน') || fullText.includes('บดอัดดิน') || fullText.includes('ตีเส้น')) return 'ค่าผลงานผู้รับเหมา';
  if (fullText.includes('อะไหล่') || fullText.includes('ซ่อม') || fullText.includes('อู่ซ่อม') || fullText.includes('ยางรถ') || fullText.includes('บำรุงรักษา')) return 'อะไหล่';
  if (fullText.includes('วัสดุก่อสร้างหลัก') || fullText.includes('คอนกรีต') || fullText.includes('เหล็ก') || fullText.includes('ท่อ') || fullText.includes('บ่อพัก') || fullText.includes('box beam') || fullText.includes('หินคลุก') || fullText.includes('ยางมะตอย') || fullText.includes('แอสฟัลต์') || fullText.includes('asphalt') || fullText.includes('ปูนผง') || fullText.includes('ปูนซีเมนต์') || fullText.includes('ไวร์เมช')) return 'วัสดุก่อสร้างหลัก';
  if (fullText.includes('วัสดุก่อสร้าง') || fullText.includes('วัสดุ') || fullText.includes('ทราย') || fullText.includes('หิน') || fullText.includes('ปูน')) return 'วัสดุก่อสร้างทั่วไป';
  if (fullText.includes('ธรรมเนียม') || fullText.includes('com.l/g') || fullText.includes('com lg') || fullText.includes('aval') || fullText.includes('เช็ค') || fullText.includes('ค้ำประกัน') || fullText.includes('ดอกเบี้ย od') || fullText.includes('ดอกเบี้ย')) return 'ค่าธรรมเนียมธนาคารและดอกเบี้ย';
  if (fullText.includes('รับชำระ') || fullText.includes('รับค่า') || fullText.includes('รับเงิน') || fullText.includes('ตั๋ว p/n') || fullText.includes('ค่างวด')) return 'รายรับค่างวดงาน/บริการ';
  return catRaw || 'ทั่วไป';
}

export function computeOverallStats(transactions: Transaction[]) {
  let totalIncome = 0;
  let totalExpense = 0;
  let interTransferIn = 0;
  let interTransferOut = 0;
  let initialBalance = 0;
  let totalLoanIn = 0;
  let totalLoanOut = 0;
  let totalFixedAssetOut = 0;
  let totalDepositNet = 0;
  let totalClearingNet = 0;

  transactions.forEach(t => {
    const isInitial = isInitialBalanceTransaction(t);
    const isTransfer = isTransferTransaction(t);
    const isLoan = isLoanOrFinancingTransaction(t);
    const bsNature = !isInitial && !isTransfer && !isLoan ? isBalanceSheetNonOperatingTransaction(t) : null;
    
    if (isInitial) {
      initialBalance += t.debit;
    } else if (isTransfer) {
      interTransferIn += t.debit;
      interTransferOut += t.credit;
    } else if (isLoan) {
      totalLoanIn += t.debit;
      totalLoanOut += t.credit;
    } else if (bsNature === 'fixed_asset') {
      totalFixedAssetOut += (t.credit || 0) - (t.debit || 0);
    } else if (bsNature === 'deposit') {
      totalDepositNet += (t.credit || 0) - (t.debit || 0);
    } else if (bsNature === 'clearing') {
      totalClearingNet += (t.credit || 0) - (t.debit || 0);
    } else {
      totalIncome += t.debit;
      totalExpense += getEffectiveOperatingCost(t);
    }
  });

  const netOperatingProfit = totalIncome - totalExpense;
  
  return {
    totalIncome,
    totalExpense,
    netOperatingProfit,
    initialBalance,
    interTransferIn,
    interTransferOut,
    totalLoanIn,
    totalLoanOut,
    totalFixedAssetOut,
    totalDepositNet,
    totalClearingNet,
    totalTransactions: transactions.length,
  };
}

export function computeProjectSummaries(transactions: Transaction[]): ProjectStats[] {
  const projectMap = new Map<string, {
    totalIncome: number;
    totalExpense: number;
    categories: Map<string, number>;
    incomeCategories: Map<string, number>;
    txCount: number;
  }>();

  transactions.forEach(t => {
    let pName = (t.project || '(00)บุรีรัมย์').trim();
    if (!pName) pName = '(00)บุรีรัมย์';

    if (!projectMap.has(pName)) {
      projectMap.set(pName, {
        totalIncome: 0,
        totalExpense: 0,
        categories: new Map(),
        incomeCategories: new Map(),
        txCount: 0,
      });
    }

    const current = projectMap.get(pName)!;
    const isInitial = isInitialBalanceTransaction(t);
    const isTransfer = isTransferTransaction(t);
    const isLoan = isLoanOrFinancingTransaction(t);
    const bsNature = isBalanceSheetNonOperatingTransaction(t);

    // Only genuine construction income and costs are counted in project P&L summaries
    if (!isInitial && !isTransfer && !isLoan && !bsNature) {
      const effectiveCost = getEffectiveOperatingCost(t);
      current.totalIncome += t.debit;
      current.totalExpense += effectiveCost;

      const group = categorizeTransaction(t);
      if (effectiveCost > 0) {
        current.categories.set(group, (current.categories.get(group) || 0) + effectiveCost);
      }
      if (t.debit > 0) {
        current.incomeCategories.set(group, (current.incomeCategories.get(group) || 0) + t.debit);
      }
    }
    current.txCount += 1;
  });

  const list: ProjectStats[] = [];

  projectMap.forEach((val, pName) => {
    let code = '00';
    let cleanName = pName;
    const match = pName.match(/\((\d+)\)(.*)/);
    if (match) {
      code = match[1];
      cleanName = match[2].trim() || pName;
    }

    const expenseArray = Array.from(val.categories.entries()).map(([category, amount]) => ({
      category,
      amount,
      percentage: val.totalExpense > 0 ? (amount / val.totalExpense) * 100 : 0,
    })).sort((a, b) => b.amount - a.amount);

    const incomeArray = Array.from(val.incomeCategories.entries()).map(([category, amount]) => ({
      category,
      amount,
    })).sort((a, b) => b.amount - a.amount);

    list.push({
      projectName: pName,
      cleanName,
      code,
      totalIncome: val.totalIncome,
      totalExpense: val.totalExpense,
      netMargin: val.totalIncome - val.totalExpense,
      expenseByCategory: expenseArray,
      incomeByCategory: incomeArray,
      transactionCount: val.txCount,
    });
  });

  return list.sort((a, b) => b.totalExpense - a.totalExpense);
}

export function computeAccountBalances(transactions: Transaction[]): AccountBalance[] {
  const accountMap = new Map<string, {
    company: string;
    totalIn: number;
    totalOut: number;
    latestBal: number;
  }>();

  transactions.forEach(t => {
    const acc = (t.account || 'บัญชีเงินสด/ทั่วไป').trim();
    if (!accountMap.has(acc)) {
      accountMap.set(acc, {
        company: t.company,
        totalIn: 0,
        totalOut: 0,
        latestBal: 0,
      });
    }

    const current = accountMap.get(acc)!;
    current.totalIn += t.debit;
    current.totalOut += t.credit;
    if (t.runningBalance !== undefined && t.runningBalance !== null) {
      current.latestBal = t.runningBalance;
    }
  });

  const list: AccountBalance[] = [];

  accountMap.forEach((val, accName) => {
    let bankCode = 'ธนาคาร';
    let accNum = '';
    let accType = 'ออมทรัพย์';

    if (accName.includes('KTB')) bankCode = 'กรุงไทย (KTB)';
    else if (accName.includes('BBL')) bankCode = 'กรุงเทพ (BBL)';

    if (accName.includes('กองทุน')) accType = 'กองทุนเปิด KTSV';
    else if (accName.includes('กระแส')) accType = 'กระแสรายวัน / OD';

    const numMatch = accName.match(/(\d{3,4}-\d{1,2}-\d{4,6}-\d{1})/);
    if (numMatch) {
      accNum = numMatch[1];
    }

    const calculatedBalance = val.totalIn - val.totalOut;

    list.push({
      accountName: accName,
      bankCode,
      accountNumber: accNum || accName.substring(0, 15),
      company: val.company,
      type: accType,
      totalIncome: val.totalIn,
      totalExpense: val.totalOut,
      calculatedBalance,
      latestBalance: calculatedBalance,
      isOverdraft: calculatedBalance < 0,
    });
  });

  return list.sort((a, b) => b.totalIncome - a.totalIncome);
}

/**
 * Computes true chronological per-account running balance for every transaction.
 * Sorts oldest-to-newest per bank account so executives can verify line-by-line against a bank statement.
 */
export function computePerAccountRunningBalanceMap(transactions: Transaction[]): Map<string, number> {
  const map = new Map<string, number>();
  if (!transactions || transactions.length === 0) return map;

  const chronological = [...transactions].sort((a, b) => {
    const scoreA = parseDateScore(a.isoDate || a.date, a.docNo || a.id);
    const scoreB = parseDateScore(b.isoDate || b.date, b.docNo || b.id);
    if (scoreA !== scoreB) return scoreA - scoreB;

    const initA = isInitialBalanceTransaction(a) ? 0 : 1;
    const initB = isInitialBalanceTransaction(b) ? 0 : 1;
    if (initA !== initB) return initA - initB;

    return (a.docNo || a.id || '').localeCompare(b.docNo || b.id || '', undefined, { numeric: true });
  });

  const runningByAccount = new Map<string, number>();
  chronological.forEach(t => {
    const acc = (t.account || 'บัญชีเงินสด/ทั่วไป').trim();
    const prev = runningByAccount.get(acc) || 0;
    const next = prev + (t.debit || 0) - (t.credit || 0);
    runningByAccount.set(acc, next);
    map.set(t.id, next);
  });

  return map;
}

export function computeMonthlyFinancials(transactions: Transaction[]): MonthlyFinancialSummary[] {
  const monthMap = new Map<string, {
    income: number;
    expense: number;
    transfer: number;
    displayMonth: string;
  }>();

  const thaiMonths = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

  transactions.forEach(t => {
    if (!t.isoDate) return;
    const parts = t.isoDate.split('-');
    if (parts.length < 2) return;
    const yearCE = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10);
    const yearBE = yearCE + 543;
    const monthKey = `${yearCE}-${parts[1]}`;
    const displayMonth = `${thaiMonths[month]} ${yearBE.toString().slice(-2)}`;

    if (!monthMap.has(monthKey)) {
      monthMap.set(monthKey, {
        income: 0,
        expense: 0,
        transfer: 0,
        displayMonth,
      });
    }

    const m = monthMap.get(monthKey)!;
    const isInitial = isInitialBalanceTransaction(t);
    const isTransfer = isTransferTransaction(t);
    const isLoan = isLoanOrFinancingTransaction(t);
    const bsNature = isBalanceSheetNonOperatingTransaction(t);

    if (isTransfer) {
      m.transfer += t.debit;
    } else if (!isInitial && !isLoan && !bsNature) {
      m.income += t.debit;
      m.expense += getEffectiveOperatingCost(t);
    }
  });

  const sortedKeys = Array.from(monthMap.keys()).sort();
  let cumulative = 0;

  return sortedKeys.map(key => {
    const data = monthMap.get(key)!;
    const net = data.income - data.expense;
    cumulative += net;
    return {
      monthKey: key,
      displayMonth: data.displayMonth,
      income: data.income,
      expense: data.expense,
      netCashFlow: net,
      interTransfer: data.transfer,
      runningBalance: cumulative,
    };
  });
}

export function computeExpenseCategories(transactions: Transaction[]) {
  const catMap = new Map<string, number>();

  transactions.forEach(t => {
    const isTransfer = isTransferTransaction(t);
    const isInitial = isInitialBalanceTransaction(t);
    const isLoan = isLoanOrFinancingTransaction(t);
    const bsNature = isBalanceSheetNonOperatingTransaction(t);
    const effectiveCost = getEffectiveOperatingCost(t);
    if (effectiveCost > 0 && !isTransfer && !isInitial && !isLoan && !bsNature) {
      const group = categorizeTransaction(t);
      catMap.set(group, (catMap.get(group) || 0) + effectiveCost);
    }
  });

  const total = Array.from(catMap.values()).reduce((sum, v) => sum + v, 0);

  return Array.from(catMap.entries()).map(([category, amount]) => ({
    category,
    amount,
    percentage: total > 0 ? (amount / total) * 100 : 0,
  })).sort((a, b) => b.amount - a.amount);
}

export function calculateFinancialSummary(transactions: Transaction[]) {
  const stats = computeOverallStats(transactions);
  const accounts = computeAccountBalances(transactions);
  const finalBalance = accounts.reduce((sum, a) => sum + a.calculatedBalance, 0);

  return {
    ...stats,
    finalBalance,
  };
}

export function exportTransactionsToCSV(transactions: Transaction[], filename: string = 'ledger_export.csv') {
  const headers = ['วันที่', 'เลขที่เอกสาร', 'บริษัท', 'บัญชีธนาคาร', 'รายละเอียดรายการ', 'โครงการ', 'หมวดหมู่', 'รายรับ (Dr.)', 'รายจ่าย (Cr.)', 'คงเหลือ', 'หมายเหตุ'];

  const rows = transactions.map(t => [
    csvCell(formatThaiDateDisplay(t.isoDate || t.date, t.date || '')),
    csvCell(t.docNo || ''),
    csvCell(t.company || ''),
    csvCell(t.account || ''),
    csvCell(t.description || ''),
    csvCell(t.project || ''),
    csvCell(t.category || ''),
    csvCell(t.debit || 0),
    csvCell(t.credit || 0),
    t.runningBalance !== undefined && t.runningBalance !== null ? csvCell(t.runningBalance) : csvCell(''),
    csvCell((t.voidReason ? `[Void: ${t.voidReason}] ` : '') + (t.remarks || ''))
  ]);

  const csvContent = '\uFEFF' + [headers.map(csvCell).join(','), ...rows.map(e => e.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Parse any date string (ISO 'YYYY-MM-DD', Thai Buddhist era 'D/M/2568' or 'D/M/YYYY', etc.)
 * into a comparable numeric timestamp or sort score.
 */
export function parseDateScore(dateStr?: string, fallbackKey?: string): number {
  if (!dateStr && !fallbackKey) return 0;
  
  if (dateStr) {
    const s = dateStr.trim();
    if (s && s !== '-') {
      // 1. Dash format: "YYYY-MM-DD" or "DD-MM-YYYY"
      if (s.includes('-')) {
        const parts = s.split(/[-T\s]/);
        if (parts.length >= 3) {
          let p0 = parseInt(parts[0], 10);
          let p1 = parseInt(parts[1], 10);
          let p2 = parseInt(parts[2], 10);

          if (!isNaN(p0) && !isNaN(p1) && !isNaN(p2)) {
            let year = p0;
            let month = p1 - 1;
            let day = p2;

            // If format is DD-MM-YYYY
            if (p2 > 1000 || (p0 <= 31 && p2 > 31)) {
              day = p0;
              month = p1 - 1;
              year = p2;
            }

            if (year > 2400) year -= 543;
            else if (year < 100) year += 2000;

            const d = new Date(year, month, day);
            if (!isNaN(d.getTime())) return d.getTime();
          }
        }
      }

      // 2. Slash format: "D/M/YYYY" or "DD/MM/YYYY" or "YYYY/MM/DD"
      if (s.includes('/')) {
        const parts = s.split('/');
        if (parts.length === 3) {
          let p0 = parseInt(parts[0], 10);
          let p1 = parseInt(parts[1], 10);
          let p2 = parseInt(parts[2], 10);

          if (!isNaN(p0) && !isNaN(p1) && !isNaN(p2)) {
            let day = p0;
            let month = p1 - 1;
            let year = p2;

            // If format is YYYY/MM/DD
            if (p0 > 1000 || (p0 > 31 && p2 <= 31)) {
              year = p0;
              month = p1 - 1;
              day = p2;
            }

            if (year > 2400) year -= 543;
            else if (year < 100) year += 2000;

            const d = new Date(year, month, day);
            if (!isNaN(d.getTime())) return d.getTime();
          }
        }
      }

      // 3. JavaScript Date.toString() (e.g. "Wed Nov 25 2026 00:00:00 GMT+0700 (เวลาอินโดจีน)")
      const jsMatch = s.match(
        /^(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*[,\s]+)?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?[,\s]+(\d{4})\b/i
      );
      if (jsMatch) {
        const months: Record<string, number> = {
          jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
          jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
        };
        const mIdx = months[jsMatch[1].toLowerCase()];
        const day = parseInt(jsMatch[2], 10);
        let year = parseInt(jsMatch[3], 10);
        if (year > 2400) year -= 543;
        if (mIdx !== undefined && !isNaN(day) && !isNaN(year)) {
          const d = new Date(year, mIdx, day);
          if (!isNaN(d.getTime())) return d.getTime();
        }
      }

      // 4. Direct Date parse (strip trailing localized parenthesized timezone if present)
      const cleaned = s.replace(/\s*\([^)]*\)\s*$/, '').trim();
      const parsed = Date.parse(cleaned);
      if (!isNaN(parsed)) return parsed;
    }
  }

  // 4. Fallback using document sequence number e.g. "DBM25010098" -> 25010098 or "tx-123"
  if (fallbackKey) {
    const num = fallbackKey.replace(/\D/g, '');
    if (num) return parseInt(num, 10);
  }

  return 0;
}

/**
 * Compare two disbursement items from newest to oldest.
 */
export function compareDisbursementsDesc(
  a: { entryDate?: string; paymentDate?: string; dueDate?: string; dbmNo?: string; id?: string },
  b: { entryDate?: string; paymentDate?: string; dueDate?: string; dbmNo?: string; id?: string }
): number {
  const dateA = a.entryDate || a.paymentDate || a.dueDate || '';
  const dateB = b.entryDate || b.paymentDate || b.dueDate || '';
  const scoreA = parseDateScore(dateA, a.dbmNo || a.id);
  const scoreB = parseDateScore(dateB, b.dbmNo || b.id);
  
  if (scoreB !== scoreA) {
    return scoreB - scoreA;
  }
  // Secondary sort by document number descending (e.g. DBM25010098 > DBM25010002)
  return (b.dbmNo || b.id || '').localeCompare(a.dbmNo || a.id || '', undefined, { numeric: true });
}

/**
 * Compare two transactions from newest to oldest.
 */
export function compareTransactionsDesc(
  a: { isoDate?: string; date?: string; docNo?: string; id?: string },
  b: { isoDate?: string; date?: string; docNo?: string; id?: string }
): number {
  const scoreA = parseDateScore(a.isoDate || a.date, a.docNo || a.id);
  const scoreB = parseDateScore(b.isoDate || b.date, b.docNo || b.id);
  
  if (scoreB !== scoreA) {
    return scoreB - scoreA;
  }
  return (b.docNo || b.id || '').localeCompare(a.docNo || a.id || '', undefined, { numeric: true });
}

/**
 * Extract meaningful line-item descriptions from a Disbursement (DBM),
 * excluding negative WHT / retention deduction lines when summarizing what is actually being paid.
 */
export function getDisbursementItemDescriptions(
  dbm: Pick<Disbursement, 'items' | 'expenseType'>
): string[] {
  const expenseTypeNorm = (dbm.expenseType || '').trim();
  const seen = new Set<string>();
  const list: string[] = [];

  (dbm.items || []).forEach(it => {
    const desc = (it?.description || '').trim();
    if (!desc) return;
    const isNegative = (it.amount ?? 0) < 0;
    const isDeductionText =
      desc === 'หัก' ||
      desc.startsWith('หัก') ||
      desc.includes('ภาษี') ||
      desc.includes('หัก ณ') ||
      desc.includes('ประกันผลงาน') ||
      desc.includes('ค้ำประกัน');
    if (isNegative && isDeductionText) {
      return;
    }
    if (!seen.has(desc)) {
      seen.add(desc);
      list.push(desc);
    }
  });

  if (list.length === 0 && expenseTypeNorm) {
    return [expenseTypeNorm];
  }
  return list;
}

export function formatDisbursementItemsSummary(
  dbm: Pick<Disbursement, 'items' | 'expenseType'>,
  maxItems = 2
): string {
  const list = getDisbursementItemDescriptions(dbm);
  if (list.length === 0) return 'ค่าใช้จ่าย';
  if (list.length <= maxItems) return list.join(', ');
  return `${list.slice(0, maxItems).join(', ')} (+อีก ${list.length - maxItems} รายการ)`;
}

/**
 * Map a disbursement's expenseType/description to the standardized 12 GL expense categories.
 * Used for automated sync from Disbursement / Payment Voucher to General Ledger (Transactions).
 */
export function mapDisbursementToAccountingCategory(expenseType: string = '', description: string = ''): string {
  const trimmedType = expenseType.trim();
  if (
    (STANDARD_EXPENSE_CATEGORIES as readonly string[]).includes(trimmedType) ||
    (NON_PL_BALANCE_SHEET_CATEGORIES as readonly string[]).includes(trimmedType)
  ) {
    return trimmedType;
  }

  // Consult registered Master Expense Categories (sub-expense -> parent category mapping)
  if (trimmedType) {
    const masterMatch = findMasterExpenseCategory(getMasterDataStore().expenseCategories, trimmedType, { includeInactive: true });
    if (masterMatch && masterMatch.parentCategory) {
      return masterMatch.parentCategory;
    }
  }

  const combined = `${expenseType} ${description}`.toLowerCase();

  if (combined.includes('โอนระหว่างบัญชี') || combined.includes('โอนเงินระหว่าง') || combined.includes('ผิดบัญชี')) {
    return 'โอนระหว่างบัญชี';
  }
  if (combined.includes('ซื้อรถ') || combined.includes('รถตรวจการ')) {
    return 'ทรัพย์สินถาวรและยานพาหนะ';
  }
  if (combined.includes('มัดจำ')) {
    return 'เงินมัดจำและเงินประกันรับคืน';
  }
  if (combined.includes('กยศ')) {
    return 'เงินหักนำส่ง (Clearing)';
  }
  // Check retention refund BEFORE contractor
  if (combined.includes('คืนประกัน') || combined.includes('ประกันผลงาน')) {
    return 'คืนประกันผลงานผู้รับเหมา';
  }
  // Check social security BEFORE tax
  if (combined.includes('ประกันสังคม') || combined.includes('สปส')) {
    return 'ประกันสังคม';
  }
  if (combined.includes('ภาษี') || combined.includes('ภ.ง.ด') || combined.includes('ภงด') || combined.includes('ภ.พ') || combined.includes('ภพ.') || combined.includes('สรรพากร') || combined.includes('ต่อภาษีรถ') || combined.includes('อากรแสตมป์') || combined.includes('อส.9') || combined.includes('อ.ส.9')) {
    return 'ภาษี';
  }
  if (combined.includes('เบี้ยประกัน') || combined.includes('ประกันภัย') || combined.includes('พรบ') || combined.includes('พ.ร.บ') || combined.includes('จดทะเบียนรถ') || combined.includes('ตรวจสภาพรถ')) {
    return 'ค่าประกันภัยและค่าธรรมเนียม';
  }
  if (combined.includes('เงินเดือน') || combined.includes('สำรองเงินเดือน') || combined.includes('แรงงาน') || combined.includes('ค่าจ้างแรงงาน') || combined.includes('ค่าข้าว') || combined.includes('ค่าอาหาร')) {
    return 'เงินเดือนพนักงาน';
  }
  if (combined.includes('ผู้รับเหมา') || combined.includes('ซับคอนแทรค') || combined.includes('งวดงาน') || combined.includes('ค่าผลงาน') || combined.includes('ค่าจ้างเหมา') || combined.includes('r.c.u') || combined.includes('งานทาง') || combined.includes('ตีเส้น')) {
    return 'ค่าผลงานผู้รับเหมา';
  }
  if (combined.includes('ขนส่ง') || combined.includes('ขนย้าย') || combined.includes('บรรทุก') || combined.includes('ค่าเที่ยว') || combined.includes('รถบรรทุก') || combined.includes('สิบล้อ') || combined.includes('เทรลเลอร์')) {
    return 'ค่าขนส่ง / บรรทุก';
  }
  if (combined.includes('ค่าเช่า')) {
    return 'ค่าเช่าเครื่องจักรและอุปกรณ์';
  }
  if (combined.includes('น้ำมัน') || combined.includes('เชื้อเพลิง') || combined.includes('ดีเซล') || combined.includes('เบนซิน') || combined.includes('ไฮดรอลิค') || combined.includes('หล่อลื่น')) {
    return 'เชื้อเพลิง / น้ำมัน';
  }
  if (combined.includes('อะไหล่') || combined.includes('ซ่อม') || combined.includes('ยางรถ') || combined.includes('บำรุงรักษา')) {
    return 'อะไหล่';
  }
  if (combined.includes('สาธารณูปโภค') || combined.includes('ไฟฟ้า') || combined.includes('ประปา') || combined.includes('น้ำบาดาล') || combined.includes('โทรศัพท์') || combined.includes('อินเตอร์เน็ต') || combined.includes('อินเทอร์เน็ต') || combined.includes('สื่อสาร') || combined.includes('3bb') || combined.includes('ais')) {
    return 'สาธารณูปโภค';
  }
  if (combined.includes('วัสดุก่อสร้างหลัก') || combined.includes('คอนกรีต') || combined.includes('เหล็ก') || combined.includes('ท่อ') || combined.includes('หินคลุก') || combined.includes('แอสฟัลต์') || combined.includes('asphalt') || combined.includes('ยางมะตอย') || combined.includes('ไวร์เมช')) {
    return 'วัสดุก่อสร้างหลัก';
  }
  if (combined.includes('วัสดุก่อสร้างทั่วไป') || combined.includes('วัสดุ') || combined.includes('ปูน') || combined.includes('หิน') || combined.includes('ทราย')) {
    return 'วัสดุก่อสร้างทั่วไป';
  }

  return 'ทั่วไป';
}

function matchMasterCompanyEntry(val: string, companies: MasterCompany[]): MasterCompany | undefined {
  const clean = val.trim();
  if (!clean) return undefined;
  const upper = clean.toUpperCase();
  const lower = clean.toLowerCase();

  return companies.find(
    mc =>
      mc.code.trim().toUpperCase() === upper ||
      mc.name.trim().toLowerCase() === lower ||
      (mc.nameEn && mc.nameEn.trim().toLowerCase() === lower)
  );
}

export function matchesCompanyFilter(companyValue: string | undefined, filterValue: string): boolean {
  if (!filterValue || filterValue === 'all') return true;
  const c = (companyValue || '').trim();
  const f = filterValue.trim();
  if (!c) return false;
  if (c === f) return true;

  const upperC = c.toUpperCase();
  const upperF = f.toUpperCase();
  if (upperC === upperF) return true;

  // จับคู่รหัสย่อกับชื่อนิติบุคคลจริงในระบบจาก Master Data แบบไดนามิก
  const masterCompanies = getMasterDataStore().companies;
  const matchedC = matchMasterCompanyEntry(c, masterCompanies);
  const matchedF = matchMasterCompanyEntry(f, masterCompanies);
  if (matchedC && matchedF) {
    return matchedC.code.trim().toUpperCase() === matchedF.code.trim().toUpperCase();
  }

  // Fallback สำหรับข้อมูล Legacy ในอดีต (กรณียังไม่เคยเพิ่มใน Master Data)
  if (upperF === 'BTCP' || f.includes('บีทีซีพี')) {
    return upperC === 'BTCP' || c.includes('บีทีซีพี');
  }
  if (upperF === 'BTC-PC' || (f.includes('บีทีซี') && f.includes('พีซี'))) {
    return upperC === 'BTC-PC' || (c.includes('บีทีซี') && c.includes('พีซี'));
  }
  if (upperF === 'TBTC' || f.includes('ทีบีทีซี')) {
    return upperC === 'TBTC' || c.includes('ทีบีทีซี');
  }
  if (upperF === 'BTC' || f.includes('บุรีรัมย์ธงชัยก่อสร้าง')) {
    return upperC === 'BTC' || c.includes('บุรีรัมย์ธงชัยก่อสร้าง');
  }

  return c.toLowerCase().includes(f.toLowerCase()) || f.toLowerCase().includes(c.toLowerCase());
}

export interface RealCompanyOption {
  key: string;
  label: string;
  tag: string;
}

export function extractRealCompanyOptions(
  transactions: Transaction[] = [],
  disbursements: Disbursement[] = []
): RealCompanyOption[] {
  const groups = new Map<string, Set<string>>();
  const masterCompanies = getMasterDataStore().companies;

  const addRaw = (rawVal: string | undefined) => {
    const val = (rawVal || '').trim();
    if (!val) return;
    const upper = val.toUpperCase();

    const matchedMaster = matchMasterCompanyEntry(val, masterCompanies);
    let key = matchedMaster ? matchedMaster.code.trim().toUpperCase() : val;

    if (!matchedMaster) {
      if (upper === 'BTCP' || val.includes('บีทีซีพี')) key = 'BTCP';
      else if (upper === 'BTC-PC' || (val.includes('บีทีซี') && val.includes('พีซี'))) key = 'BTC-PC';
      else if (upper === 'TBTC' || val.includes('ทีบีทีซี')) key = 'TBTC';
      else if (upper === 'BTC' || val.includes('บุรีรัมย์ธงชัยก่อสร้าง')) key = 'BTC';
    }

    if (!groups.has(key)) groups.set(key, new Set());
    groups.get(key)!.add(matchedMaster ? matchedMaster.name : val);
  };

  transactions.forEach(t => addRaw(t.company));
  disbursements.forEach(d => addRaw(d.company));

  return Array.from(groups.entries()).map(([key, rawSet]) => {
    const names = Array.from(rawSet).sort((a, b) => b.length - a.length);
    const displayName = names[0] || key;
    const isLimitedCompany = displayName.startsWith('บริษัท') || key === 'TBTC' || key === 'BTC';
    const tag = !isLimitedCompany && (displayName.includes('กิจการร่วมค้า') || key === 'BTCP' || key === 'BTC-PC')
      ? 'กิจการร่วมค้า (JV)'
      : 'บริษัท';
    return { key, label: displayName, tag };
  });
}

export interface ProjectBalanceSheetItem {
  projectName: string;
  cleanName: string;
  code: string;
  totalIncome: number;
  paidExpense: number;
  cashMargin: number;
  approvedUnpaidCount: number;
  approvedUnpaidAmount: number;
  pendingReviewCount: number;
  pendingReviewAmount: number;
  retentionHeld: number;
  totalCommitments: number;
  netProjectPosition: number;
  unreconciledCount: number;
  unreconciledAmount: number;
  transactionCount: number;
}

export interface BalanceSheetSummary {
  // Assets (สินทรัพย์หมุนเวียน ถาวร และสภาพคล่อง)
  cashBankAccounts: AccountBalance[];
  totalCashInBanks: number;
  shortTermFundAccounts: AccountBalance[];
  totalShortTermFunds: number;
  intercompanyReceivable: number;
  fixedAssetsValue: number;
  depositsReceivable: number;
  clearingNetReceivable: number;
  totalAssets: number;

  // Liabilities & Commitments (หนี้สินและภาระผูกพัน)
  overdraftAccounts: AccountBalance[];
  totalOverdraft: number;
  approvedUnpaidCount: number;
  approvedUnpaidAmount: number;
  pendingReviewCount: number;
  pendingReviewAmount: number;
  retentionPayable: number;
  intercompanyPayable: number;
  clearingPayable: number;
  totalLiabilities: number;

  // Net Position / Equity (ส่วนของทุนและฐานะสุทธิเบื้องต้น)
  openingBalances: number;
  retainedOperatingProfit: number;
  interTransferNet: number;
  accrualCommitmentsAdjustment: number;
  netWorth: number;

  // Reconciliation Coverage
  totalTransactionsCount: number;
  reconciledCount: number;
  pendingReconcileCount: number;
  pendingReconcileAmount: number;
}

export function normalizeProjectKey(projectName?: string): string {
  const raw = (projectName || '(00)บุรีรัมย์').trim();
  if (!raw) return '00';

  const masterProjects = getMasterDataStore().projects;
  const matchedMaster = findMasterProject(masterProjects, raw);
  if (matchedMaster?.code) {
    return matchedMaster.code.trim().toLowerCase();
  }

  const prefixCodeMatch = raw.match(/^\(([a-zA-Z0-9_-]{1,15})\)/);
  if (prefixCodeMatch) return prefixCodeMatch[1].trim().toLowerCase();

  const bracketPrefixMatch = raw.match(/^\[([a-zA-Z0-9_-]{1,15})\]/);
  if (bracketPrefixMatch) return bracketPrefixMatch[1].trim().toLowerCase();

  const suffixCodeMatch = raw.match(/\((\d{1,3})\)\s*$/);
  if (suffixCodeMatch) return suffixCodeMatch[1].trim().toLowerCase();

  if (raw.includes('สำนักงานใหญ่') || raw.includes('บุรีรัมย์')) return '00';
  return raw.toLowerCase();
}

export function matchesProjectFilter(projectValue: string | undefined, filterValue: string): boolean {
  if (!filterValue || filterValue === 'all') return true;
  const rawVal = (projectValue || '(00)บุรีรัมย์').trim();
  const rawFilter = filterValue.trim();
  if (!rawFilter) return true;
  if (rawVal.toLowerCase() === rawFilter.toLowerCase()) return true;

  const masterProjects = getMasterDataStore().projects;
  const mpVal = findMasterProject(masterProjects, rawVal);
  const mpFilter = findMasterProject(masterProjects, rawFilter);
  if (mpVal && mpFilter) {
    return mpVal.id === mpFilter.id || (Boolean(mpVal.code) && mpVal.code.trim().toLowerCase() === mpFilter.code.trim().toLowerCase());
  }
  if (mpFilter && findMasterProject([mpFilter], rawVal)) {
    return true;
  }

  return normalizeProjectKey(rawVal) === normalizeProjectKey(rawFilter);
}

export interface RealProjectOption {
  key: string;
  code: string;
  name: string;
  label: string;
  rawName: string;
  companyCode?: string;
}

export function extractRealProjectOptions(
  transactions: Transaction[] = [],
  disbursements: Disbursement[] = [],
  companyFilter: string = 'all'
): RealProjectOption[] {
  const masterData = getMasterDataStore();
  const map = new Map<string, RealProjectOption>();

  const parseCodeAndName = (raw: string): { code: string; name: string } => {
    const prefixMatch = raw.match(/^\(([^)]+)\)(.*)$/);
    if (prefixMatch) {
      return { code: prefixMatch[1].trim(), name: (prefixMatch[2] || raw).trim() };
    }
    const bracketMatch = raw.match(/^\[([^\]]+)\]\s*(.*)$/);
    if (bracketMatch) {
      return { code: bracketMatch[1].trim(), name: (bracketMatch[2] || raw).trim() };
    }
    const suffixMatch = raw.match(/^(.*)\((\d{1,3})\)\s*$/);
    if (suffixMatch) {
      return { code: suffixMatch[2].trim(), name: (suffixMatch[1] || raw).trim() };
    }
    return { code: '', name: raw };
  };

  const registerProject = (rawVal?: string, fallbackCompanyCode?: string) => {
    const raw = (rawVal || '').trim();
    if (!raw) return;
    const key = normalizeProjectKey(raw);
    const mp = findMasterProject(masterData.projects, raw);
    const parsed = parseCodeAndName(raw);
    const code = (mp?.code || parsed.code || (key === '00' ? '00' : '')).trim();
    const name = (mp?.name || parsed.name || raw).trim();
    const label = code ? `[${code}] ${name}` : name;
    const canonicalRaw = mp ? (mp.code ? `(${mp.code})${mp.name}` : mp.name) : raw;

    if (!map.has(key)) {
      map.set(key, {
        key,
        code: code || '-',
        name,
        label,
        rawName: canonicalRaw,
        companyCode: mp?.companyCode || fallbackCompanyCode
      });
    } else if (mp) {
      const prev = map.get(key)!;
      map.set(key, {
        ...prev,
        code: mp.code || prev.code,
        name: mp.name || prev.name,
        label: mp.code ? `[${mp.code}] ${mp.name}` : mp.name,
        rawName: canonicalRaw,
        companyCode: mp.companyCode || prev.companyCode
      });
    }
  };

  masterData.projects.forEach(mp => {
    if (companyFilter !== 'all' && mp.companyCode && !matchesCompanyFilter(mp.companyCode, companyFilter)) {
      return;
    }
    const raw = mp.code ? `(${mp.code})${mp.name}` : mp.name;
    registerProject(raw, mp.companyCode);
  });

  transactions.forEach(t => {
    if (companyFilter !== 'all' && !matchesCompanyFilter(t.company, companyFilter)) return;
    if (t.project) registerProject(t.project, t.company);
  });

  disbursements.forEach(d => {
    if (companyFilter !== 'all' && !matchesCompanyFilter(d.company, companyFilter)) return;
    if (d.project) registerProject(d.project, d.company);
  });

  return Array.from(map.values()).sort((a, b) => {
    if (a.code === '00' && b.code !== '00') return -1;
    if (b.code === '00' && a.code !== '00') return 1;
    return a.label.localeCompare(b.label, 'th', { numeric: true });
  });
}

export function computeProjectBalanceSheetList(
  transactions: Transaction[],
  disbursements: Disbursement[] = []
): ProjectBalanceSheetItem[] {
  const summaries = computeProjectSummaries(transactions);
  const byKey = new Map<string, ProjectBalanceSheetItem>();

  summaries.forEach(p => {
    const key = normalizeProjectKey(p.projectName);
    const existing = byKey.get(key);
    if (existing) {
      existing.totalIncome += p.totalIncome;
      existing.paidExpense += p.totalExpense;
      existing.cashMargin = existing.totalIncome - existing.paidExpense;
      existing.transactionCount += p.transactionCount;
    } else {
      byKey.set(key, {
        projectName: p.projectName,
        cleanName: p.cleanName,
        code: p.code,
        totalIncome: p.totalIncome,
        paidExpense: p.totalExpense,
        cashMargin: p.netMargin,
        approvedUnpaidCount: 0,
        approvedUnpaidAmount: 0,
        pendingReviewCount: 0,
        pendingReviewAmount: 0,
        retentionHeld: 0,
        totalCommitments: 0,
        netProjectPosition: p.netMargin,
        unreconciledCount: 0,
        unreconciledAmount: 0,
        transactionCount: p.transactionCount,
      });
    }
  });

  // Track unreconciled GL items per project
  transactions.forEach(t => {
    const isReconciled = t.status === 'reconciled' || t.status === 'cleared';
    if (isReconciled) return;
    const key = normalizeProjectKey(t.project);
    const item = byKey.get(key);
    if (item) {
      item.unreconciledCount += 1;
      item.unreconciledAmount += (t.credit > 0 ? t.credit : t.debit) || 0;
    }
  });

  // Track unpaid disbursements & retention held per project
  disbursements.forEach(d => {
    if (d.status === 'rejected' || d.status === 'cancelled') return;
    const rawName = (d.project || '(00)บุรีรัมย์').trim();
    const key = normalizeProjectKey(rawName);
    if (!byKey.has(key)) {
      const match = rawName.match(/\((\d+)\)(.*)/);
      byKey.set(key, {
        projectName: rawName,
        cleanName: match ? (match[2].trim() || rawName) : rawName,
        code: match ? match[1] : '00',
        totalIncome: 0,
        paidExpense: 0,
        cashMargin: 0,
        approvedUnpaidCount: 0,
        approvedUnpaidAmount: 0,
        pendingReviewCount: 0,
        pendingReviewAmount: 0,
        retentionHeld: 0,
        totalCommitments: 0,
        netProjectPosition: 0,
        unreconciledCount: 0,
        unreconciledAmount: 0,
        transactionCount: 0,
      });
    }

    const item = byKey.get(key)!;
    const amt = d.totalAmount || 0;
    if (d.status === 'approved' || d.status === 'pending') {
      item.approvedUnpaidCount += 1;
      item.approvedUnpaidAmount += amt;
    } else if (d.status === 'pending_review') {
      item.pendingReviewCount += 1;
      item.pendingReviewAmount += amt;
    }

    if (d.retentionTotalAmount && d.retentionTotalAmount > 0) {
      item.retentionHeld += d.retentionTotalAmount;
    }
  });

  const list = Array.from(byKey.values()).map(item => {
    const totalCommitments = item.approvedUnpaidAmount + item.pendingReviewAmount + item.retentionHeld;
    return {
      ...item,
      totalCommitments,
      netProjectPosition: item.cashMargin - totalCommitments,
    };
  });

  return list.sort((a, b) => (b.paidExpense + b.totalCommitments) - (a.paidExpense + a.totalCommitments));
}

export function computeBalanceSheetSummary(
  transactions: Transaction[],
  disbursements: Disbursement[] = []
): BalanceSheetSummary {
  const stats = computeOverallStats(transactions);
  const accounts = computeAccountBalances(transactions);

  const cashBankAccounts: AccountBalance[] = [];
  const shortTermFundAccounts: AccountBalance[] = [];
  const overdraftAccounts: AccountBalance[] = [];

  accounts.forEach(acc => {
    if (acc.calculatedBalance < 0) {
      overdraftAccounts.push(acc);
    } else if (acc.type.includes('กองทุน') || acc.accountName.includes('กองทุน')) {
      shortTermFundAccounts.push(acc);
    } else {
      cashBankAccounts.push(acc);
    }
  });

  const totalCashInBanks = cashBankAccounts.reduce((s, a) => s + a.calculatedBalance, 0);
  const totalShortTermFunds = shortTermFundAccounts.reduce((s, a) => s + a.calculatedBalance, 0);
  const totalOverdraft = overdraftAccounts.reduce((s, a) => s + Math.abs(a.calculatedBalance), 0);

  // Intercompany / Loan net position: credit = loaned out (receivable), debit = borrowed in (payable)
  const netLoanFlow = stats.totalLoanOut - stats.totalLoanIn;
  const intercompanyReceivable = netLoanFlow > 0 ? netLoanFlow : 0;
  const intercompanyPayable = netLoanFlow < 0 ? Math.abs(netLoanFlow) : 0;

  let approvedUnpaidCount = 0;
  let approvedUnpaidAmount = 0;
  let pendingReviewCount = 0;
  let pendingReviewAmount = 0;
  let totalRetentionHeld = 0;

  disbursements.forEach(d => {
    if (d.status === 'rejected' || d.status === 'cancelled') return;
    if (d.status === 'approved' || d.status === 'pending') {
      approvedUnpaidCount += 1;
      approvedUnpaidAmount += d.totalAmount || 0;
    } else if (d.status === 'pending_review') {
      pendingReviewCount += 1;
      pendingReviewAmount += d.totalAmount || 0;
    }
    if (d.retentionTotalAmount && d.retentionTotalAmount > 0) {
      totalRetentionHeld += d.retentionTotalAmount;
    }
  });

  // Deduct retention refunds already paid out in GL
  let retentionRefundedInGl = 0;
  transactions.forEach(t => {
    const cat = categorizeTransaction(t);
    if (t.credit > 0 && (cat === 'คืนประกันผลงานผู้รับเหมา' || cat === 'คืนเงินประกันผลงาน (Retention)')) {
      retentionRefundedInGl += t.credit;
    }
  });
  const retentionPayable = Math.max(0, totalRetentionHeld - retentionRefundedInGl);

  const fixedAssetsValue = stats.totalFixedAssetOut > 0 ? stats.totalFixedAssetOut : 0;
  const depositsReceivable = stats.totalDepositNet > 0 ? stats.totalDepositNet : 0;
  const clearingNetReceivable = stats.totalClearingNet > 0 ? stats.totalClearingNet : 0;
  const clearingPayable = stats.totalClearingNet < 0 ? Math.abs(stats.totalClearingNet) : 0;

  const totalAssets =
    totalCashInBanks +
    totalShortTermFunds +
    intercompanyReceivable +
    fixedAssetsValue +
    depositsReceivable +
    clearingNetReceivable;
  const totalLiabilities =
    totalOverdraft +
    approvedUnpaidAmount +
    pendingReviewAmount +
    retentionPayable +
    intercompanyPayable +
    clearingPayable;
  const accrualCommitmentsAdjustment = -(approvedUnpaidAmount + pendingReviewAmount + retentionPayable);
  const interTransferNet = stats.interTransferIn - stats.interTransferOut;
  const netWorth = totalAssets - totalLiabilities;

  let reconciledCount = 0;
  let pendingReconcileCount = 0;
  let pendingReconcileAmount = 0;
  transactions.forEach(t => {
    if (t.status === 'reconciled' || t.status === 'cleared') {
      reconciledCount += 1;
    } else {
      pendingReconcileCount += 1;
      pendingReconcileAmount += (t.credit > 0 ? t.credit : t.debit) || 0;
    }
  });

  return {
    cashBankAccounts,
    totalCashInBanks,
    shortTermFundAccounts,
    totalShortTermFunds,
    intercompanyReceivable,
    fixedAssetsValue,
    depositsReceivable,
    clearingNetReceivable,
    totalAssets,
    overdraftAccounts,
    totalOverdraft,
    approvedUnpaidCount,
    approvedUnpaidAmount,
    pendingReviewCount,
    pendingReviewAmount,
    retentionPayable,
    intercompanyPayable,
    clearingPayable,
    totalLiabilities,
    openingBalances: stats.initialBalance,
    retainedOperatingProfit: stats.netOperatingProfit,
    interTransferNet,
    accrualCommitmentsAdjustment,
    netWorth,
    totalTransactionsCount: transactions.length,
    reconciledCount,
    pendingReconcileCount,
    pendingReconcileAmount,
  };
}


