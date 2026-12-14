import React, { createContext, useContext, useMemo, ReactNode } from 'react';
import { 
  Transaction, 
  Disbursement, 
  TodoTask 
} from '../types';
import { buildFrequentSuggestions, findMostFrequentBankForPayee, cleanPayeeName, toCanonicalKey } from '../utils/databaseDatalist';
import { useMasterData } from '../services/masterDataService';

export interface DatabaseSuggestionsData {
  payees: string[];
  bankAccounts: string[];
  bankNames: string[];
  itemDescriptions: string[];
  projects: string[];
  companies: string[];
  expenseTypes: string[];
  boqTypes: string[];
  txCategories: string[];
  requesters: string[];
  inspectors: string[];
  receivers: string[];
  refDocNos: string[];
  expressPoNos: string[];
  deliveryOrderNos: string[];
  invoiceNos: string[];
  units: string[];
  remarks: string[];
  taxIds: string[];
  addresses: string[];
  positions: string[];
  locations: string[];
  todoTitles: string[];
  todoAssignees: string[];
  getBankForPayee: (payeeName: string) => string | null;
}

const DatabaseSuggestionsContext = createContext<DatabaseSuggestionsData | null>(null);

export interface DatabaseSuggestionsProviderProps {
  children: ReactNode;
  transactions?: Transaction[];
  disbursements?: Disbursement[];
  todoTasks?: TodoTask[];
}

export function DatabaseSuggestionsProvider({
  children,
  transactions = [],
  disbursements = [],
  todoTasks = []
}: DatabaseSuggestionsProviderProps) {

  const masterData = useMasterData();

  const suggestions: DatabaseSuggestionsData = useMemo(() => {
    const activeCompanies = masterData.companies.filter(c => c.isActive !== false);
    const activeProjects = masterData.projects.filter(p => p.status === 'active');
    const activeBankAccounts = masterData.bankAccounts.filter(b => b.isActive !== false);
    const activePayees = masterData.payees.filter(p => p.isActive !== false);

    // 100% Real Database Records + Master Data (ไม่มีข้อมูลตัวอย่างฝังในโค้ด)
    const allDisbursements = disbursements || [];

    // 1. รวบรวมข้อมูลผู้รับเงิน / ร้านค้า / คู่ค้า จากฐานข้อมูลจริง + ข้อมูลหลัก
    const rawPayees: string[] = [
      ...activePayees.map(p => p.name),
      ...allDisbursements.map(d => cleanPayeeName(d.payeeName)),
      ...allDisbursements.map(d => d.payeeName),
      ...transactions.map(t => t.payeeName || '')
    ];

    const payees = buildFrequentSuggestions(rawPayees, {
      minLength: 2,
      limit: 1000
    });

    // 2. รวบรวมบัญชีธนาคารปลายทางและต้นทางจากฐานข้อมูลจริง + ข้อมูลหลัก
    const rawBankAccounts: string[] = [
      ...activeBankAccounts.map(b => b.accountName || `${b.bankName} ${b.accountNumber}`.trim()),
      ...activePayees.map(p => p.bankAccount || ''),
      ...allDisbursements.map(d => d.payeeBankAccount),
      ...transactions.map(t => t.account),
      ...allDisbursements.map(d => d.payerAccount)
    ];

    const bankAccounts = buildFrequentSuggestions(rawBankAccounts, {
      minLength: 4,
      limit: 100
    });

    // 3. รวบรวมชื่อธนาคาร (ธนาคารพาณิชย์มาตรฐาน + จากฐานข้อมูลจริง + ข้อมูลหลัก)
    const rawBankNames: string[] = [
      ...activeBankAccounts.map(b => b.bankName),
      ...activePayees.map(p => p.bankName || ''),
      ...allDisbursements.map(d => d.payeeBankName || ''),
      'ธนาคารกรุงเทพ (BBL)',
      'ธนาคารกสิกรไทย (KBANK)',
      'ธนาคารไทยพาณิชย์ (SCB)',
      'ธนาคารกรุงไทย (KTB)',
      'ธนาคารกรุงศรีอยุธยา (BAY)',
      'ธนาคารทหารไทยธนชาต (TTB)',
      'ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร (ธ.ก.ส.)',
      'ธนาคารออมสิน (GSB)'
    ];

    const bankNames = buildFrequentSuggestions(rawBankNames, {
      minLength: 2,
      limit: 30
    });

    // 4. รวบรวมรายละเอียดรายการค่าใช้จ่าย / พัสดุ / บริการ จากฐานข้อมูลจริง
    const rawItemDescriptions: string[] = [
      ...allDisbursements.flatMap(d => d.items?.map(it => it.description) || []),
      ...transactions.map(t => t.description)
    ];

    const itemDescriptions = buildFrequentSuggestions(rawItemDescriptions, {
      minLength: 2,
      limit: 200
    });

    // 5. รวบรวมโครงการก่อสร้าง จากข้อมูลหลัก + ฐานข้อมูลจริง
    const rawProjects: string[] = [
      ...activeProjects.map(p => (p.code ? `${p.name} (${p.code})` : p.name)),
      ...allDisbursements.map(d => d.project),
      ...transactions.map(t => t.project),
      ...todoTasks.map(t => t.project || '')
    ];

    const projects = buildFrequentSuggestions(rawProjects, {
      minLength: 2,
      limit: 50
    });

    // 6. รวบรวมชื่อบริษัท / กิจการร่วมค้า จากข้อมูลหลัก + ฐานข้อมูลจริง
    const rawCompanies: string[] = [
      ...activeCompanies.map(c => c.name || c.code),
      ...allDisbursements.map(d => d.company),
      ...transactions.map(t => t.company),
      ...todoTasks.map(t => t.company || '')
    ];

    const companies = buildFrequentSuggestions(rawCompanies, {
      minLength: 2,
      limit: 30
    });

    const activeExpenseCategories = (masterData.expenseCategories || []).filter(e => e.isActive !== false);

    // 7. หมวดหมู่ค่าใช้จ่าย DBM จากข้อมูลหลัก + ฐานข้อมูลจริง
    const rawExpenseTypes: string[] = [
      ...activeExpenseCategories.filter(e => e.kind === 'expense').map(e => e.name),
      ...allDisbursements.map(d => d.expenseType)
    ];

    const expenseTypes = buildFrequentSuggestions(rawExpenseTypes, {
      minLength: 2,
      limit: 250
    });

    // 8. หมวดงาน BOQ จากข้อมูลหลัก + ฐานข้อมูลจริง
    const rawBoqTypes: string[] = [
      ...activeExpenseCategories.filter(e => e.kind === 'boq').map(e => e.name),
      ...allDisbursements.map(d => d.boqType || '')
    ];

    const boqTypes = buildFrequentSuggestions(rawBoqTypes, {
      minLength: 2,
      limit: 120
    });

    // 9. ผังบัญชี / หมวดหมู่ GL จากข้อมูลหลัก + ฐานข้อมูลจริง
    const rawTxCategories: string[] = [
      ...activeExpenseCategories.filter(e => e.kind !== 'boq').map(e => e.name),
      ...transactions.map(t => t.category)
    ];

    const txCategories = buildFrequentSuggestions(rawTxCategories, {
      minLength: 2,
      limit: 250
    });

    // 10. บุคลากร / ผู้ขอเบิก / ผู้บันทึก จากฐานข้อมูลจริง
    const rawRequesters: string[] = [
      ...allDisbursements.map(d => d.recordedBy),
      ...allDisbursements.map(d => d.reviewerName || ''),
      ...allDisbursements.map(d => d.approverName || ''),
      ...allDisbursements.map(d => d.financeRecordedBy || ''),
      ...transactions.map(t => t.reconciledBy || ''),
      ...todoTasks.map(t => t.assignedTo || '')
    ];

    const requesters = buildFrequentSuggestions(rawRequesters, {
      minLength: 2,
      limit: 40
    });

    const inspectors: string[] = [];
    const receivers: string[] = [];

    // 13. เลขที่เอกสารอ้างอิง / Prefix จากฐานข้อมูลจริง
    const rawRefDocs: string[] = [
      ...allDisbursements.map(d => d.refDocNo),
      ...transactions.map(t => t.refDocNo || ''),
      ...transactions.map(t => t.docNo)
    ];

    const refDocNos = buildFrequentSuggestions(rawRefDocs, {
      minLength: 2,
      limit: 50
    });

    const expressPoNos: string[] = [];
    const deliveryOrderNos: string[] = [];
    const invoiceNos: string[] = [];

    // 17. หน่วยนับมาตรฐาน
    const units = [
      'ตร.ม.',
      'ลบ.ม.',
      'ตัน',
      'เที่ยว',
      'ชุด',
      'เมตร',
      'กม.',
      'จุด',
      'ต้น',
      'ท่อน',
      'แผ่น',
      'เส้น',
      'ลิตร',
      'กิโลกรัม',
      'คัน',
      'งวด'
    ];

    // 18. หมายเหตุที่ใช้บ่อย จากฐานข้อมูลจริง
    const rawRemarks: string[] = [
      ...allDisbursements.map(d => d.remarks),
      ...transactions.map(t => t.remarks)
    ];

    const remarks = buildFrequentSuggestions(rawRemarks, {
      minLength: 2,
      limit: 50
    });

    const taxIds: string[] = buildFrequentSuggestions([
      ...activeCompanies.map(c => c.taxId || ''),
      ...activePayees.map(p => p.taxId || '')
    ], { minLength: 5, limit: 50 });
    const addresses: string[] = buildFrequentSuggestions([
      ...activeCompanies.map(c => c.address || ''),
      ...activeProjects.map(p => p.location || '')
    ], { minLength: 5, limit: 50 });

    // 21. ตำแหน่งผู้มีอำนาจลงนามมาตรฐาน
    const positions = [
      'กรรมการผู้จัดการ',
      'กรรมการผู้มีอำนาจลงนาม',
      'หัวหน้าฝ่ายบัญชี',
      'เจ้าหน้าที่การเงินอาวุโส'
    ];

    const locations: string[] = buildFrequentSuggestions([
      ...activeProjects.map(p =>
        p.startKm || p.endKm
          ? `กม. ${p.startKm || '?'} - ${p.endKm || '?'}`
          : ''
      ),
      ...activeProjects.map(p => p.location || '')
    ], { minLength: 2, limit: 50 });

    // 23. ชื่องานภาระผูกพัน จากฐานข้อมูลจริง
    const rawTodoTitles: string[] = [
      ...todoTasks.map(t => t.title)
    ];

    const todoTitles = buildFrequentSuggestions(rawTodoTitles, {
      minLength: 3,
      limit: 40
    });

    // 24. ผู้รับผิดชอบงาน Todoist จากฐานข้อมูลจริง
    const rawTodoAssignees: string[] = [
      ...todoTasks.map(t => t.assignedTo || '')
    ];

    const todoAssignees = buildFrequentSuggestions(rawTodoAssignees, {
      minLength: 2,
      limit: 30
    });

    // ฟังก์ชันจับคู่บัญชีธนาคารของผู้รับเงิน (ฐานข้อมูลจริง + ข้อมูลหลักคู่ค้า)
    const getBankForPayee = (payeeName: string) => {
      const fromHistory = findMostFrequentBankForPayee(payeeName, allDisbursements);
      if (fromHistory) return fromHistory;
      const clean = cleanPayeeName(payeeName).toLowerCase();
      const targetKey = toCanonicalKey(clean);
      if (!clean) return null;

      const payeesWithBank = activePayees.filter(p => Boolean(p.bankAccount && p.bankAccount.trim()));
      const masterMatch =
        payeesWithBank.find(p => cleanPayeeName(p.name).toLowerCase() === clean) ||
        payeesWithBank.find(p => {
          const candidates = [p.name, p.shopName, p.accountHolderName, p.whtName]
            .filter(Boolean)
            .map(s => toCanonicalKey(cleanPayeeName(s!)));
          return candidates.some(c => c && (c === targetKey || c.includes(targetKey) || targetKey.includes(c)));
        });

      if (!masterMatch || !masterMatch.bankAccount) return null;
      return masterMatch.bankName
        ? `${masterMatch.bankName} ${masterMatch.bankAccount}`.trim()
        : masterMatch.bankAccount;
    };

    return {
      payees,
      bankAccounts,
      bankNames,
      itemDescriptions,
      projects,
      companies,
      expenseTypes,
      boqTypes,
      txCategories,
      requesters,
      inspectors,
      receivers,
      refDocNos,
      expressPoNos,
      deliveryOrderNos,
      invoiceNos,
      units,
      remarks,
      taxIds,
      addresses,
      positions,
      locations,
      todoTitles,
      todoAssignees,
      getBankForPayee
    };
  }, [
    transactions,
    disbursements,
    todoTasks,
    masterData
  ]);

  return (
    <DatabaseSuggestionsContext.Provider value={suggestions}>
      {children}
      {/* HTML5 Datalists ลงทะเบียนไว้ในระดับ Root DOM เพื่อให้ทุก <input list="..."> เรียกใช้ได้ทันที */}
      <GlobalDatabaseDatalists suggestions={suggestions} />
    </DatabaseSuggestionsContext.Provider>
  );
}

/**
 * Hook สำหรับเข้าถึงคำแนะนำจากฐานข้อมูล
 */
export function useDatabaseSuggestions(): DatabaseSuggestionsData {
  const context = useContext(DatabaseSuggestionsContext);
  if (!context) {
    // Fallback ปลอดภัยหากเรียกใช้นอก Provider
    return {
      payees: [],
      bankAccounts: [],
      bankNames: [],
      itemDescriptions: [],
      projects: [],
      companies: [],
      expenseTypes: [],
      boqTypes: [],
      txCategories: [],
      requesters: [],
      inspectors: [],
      receivers: [],
      refDocNos: [],
      expressPoNos: [],
      deliveryOrderNos: [],
      invoiceNos: [],
      units: [],
      remarks: [],
      taxIds: [],
      addresses: [],
      positions: [],
      locations: [],
      todoTitles: [],
      todoAssignees: [],
      getBankForPayee: () => null
    };
  }
  return context;
}

/**
 * Global Component ที่เรนเดอร์แท็ก <datalist> ทั้งหมดสู่ DOM
 * ทำให้ <input list="dl-..."> ทุกจุดในโปรแกรมสามารถใช้งาน autocomplete ได้อย่างแม่นยำ
 */
export function GlobalDatabaseDatalists({ suggestions }: { suggestions: DatabaseSuggestionsData }) {
  return (
    <div id="global-database-datalists-root" style={{ display: 'none' }} aria-hidden="true">
      {/* 1. ผู้รับเงิน / ร้านค้า / ช่างเหมา */}
      <datalist id="dl-payees">
        {suggestions.payees.map((val, idx) => (
          <option key={`payee-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 2. บัญชีธนาคาร */}
      <datalist id="dl-bank-accounts">
        {suggestions.bankAccounts.map((val, idx) => (
          <option key={`bank-acc-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 3. ชื่อธนาคาร */}
      <datalist id="dl-bank-names">
        {suggestions.bankNames.map((val, idx) => (
          <option key={`bank-name-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 4. รายละเอียดรายการค่าใช้จ่าย / พัสดุ (Item Descriptions) */}
      <datalist id="dl-item-descriptions">
        {suggestions.itemDescriptions.map((val, idx) => (
          <option key={`item-desc-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 5. โครงการก่อสร้าง */}
      <datalist id="dl-projects">
        {suggestions.projects.map((val, idx) => (
          <option key={`proj-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 6. บริษัทในเครือ */}
      <datalist id="dl-companies">
        {suggestions.companies.map((val, idx) => (
          <option key={`comp-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 7. หมวดค่าใช้จ่าย DBM */}
      <datalist id="dl-expense-types">
        {suggestions.expenseTypes.map((val, idx) => (
          <option key={`expense-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 8. หมวดงาน BOQ */}
      <datalist id="dl-boq-types">
        {suggestions.boqTypes.map((val, idx) => (
          <option key={`boq-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 9. หมวดบัญชี GL */}
      <datalist id="dl-tx-categories">
        {suggestions.txCategories.map((val, idx) => (
          <option key={`tx-cat-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 10. ผู้ขอเบิก / ผู้บันทึก */}
      <datalist id="dl-requesters">
        {suggestions.requesters.map((val, idx) => (
          <option key={`req-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 11. ผู้ตรวจงาน */}
      <datalist id="dl-inspectors">
        {suggestions.inspectors.map((val, idx) => (
          <option key={`insp-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 12. ผู้ตรวจรับพัสดุหน้างาน */}
      <datalist id="dl-receivers">
        {suggestions.receivers.map((val, idx) => (
          <option key={`rec-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 13. เลขที่เอกสารอ้างอิง */}
      <datalist id="dl-ref-doc-nos">
        {suggestions.refDocNos.map((val, idx) => (
          <option key={`ref-doc-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 14. เลขที่ PO Express */}
      <datalist id="dl-express-po">
        {suggestions.expressPoNos.map((val, idx) => (
          <option key={`express-po-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 15. เลขที่ใบส่งของ DO */}
      <datalist id="dl-delivery-orders">
        {suggestions.deliveryOrderNos.map((val, idx) => (
          <option key={`do-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 16. เลขที่ใบกำกับภาษี */}
      <datalist id="dl-invoices">
        {suggestions.invoiceNos.map((val, idx) => (
          <option key={`inv-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 17. หน่วยนับ */}
      <datalist id="dl-units">
        {suggestions.units.map((val, idx) => (
          <option key={`unit-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 18. หมายเหตุ */}
      <datalist id="dl-remarks">
        {suggestions.remarks.map((val, idx) => (
          <option key={`remark-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 19. เลขประจำตัวผู้เสียภาษี */}
      <datalist id="dl-tax-ids">
        {suggestions.taxIds.map((val, idx) => (
          <option key={`tax-id-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 20. ที่อยู่ */}
      <datalist id="dl-addresses">
        {suggestions.addresses.map((val, idx) => (
          <option key={`addr-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 21. ตำแหน่ง */}
      <datalist id="dl-positions">
        {suggestions.positions.map((val, idx) => (
          <option key={`pos-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 22. ช่วง กม. / สถานที่ */}
      <datalist id="dl-locations">
        {suggestions.locations.map((val, idx) => (
          <option key={`loc-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 23. ชื่องาน Todoist */}
      <datalist id="dl-todo-titles">
        {suggestions.todoTitles.map((val, idx) => (
          <option key={`todo-title-${idx}`} value={val} />
        ))}
      </datalist>

      {/* 24. ผู้รับผิดชอบ Todoist */}
      <datalist id="dl-todo-assignees">
        {suggestions.todoAssignees.map((val, idx) => (
          <option key={`todo-assignee-${idx}`} value={val} />
        ))}
      </datalist>
      <datalist id="dl-assignees">
        {suggestions.todoAssignees.map((val, idx) => (
          <option key={`assignee-${idx}`} value={val} />
        ))}
      </datalist>
    </div>
  );
}
