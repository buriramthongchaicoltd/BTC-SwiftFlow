import { AppUser, Disbursement, MasterDataStore, TodoTask, Transaction } from '../types';
import { DEFAULT_ROLE_TABS } from './userService';

export interface DemoDataset {
  adminUser: AppUser;
  users: AppUser[];
  masterData: MasterDataStore;
  disbursements: Disbursement[];
  transactions: Transaction[];
  todoTasks: TodoTask[];
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toThaiDate(date: Date): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear() + 543;
  return `${d}/${m}/${y}`;
}

function addDays(base: Date, days: number): Date {
  const dt = new Date(base.getTime());
  dt.setDate(dt.getDate() + days);
  return dt;
}

export function createDemoDataset(): DemoDataset {
  const today = new Date();
  const nowIso = today.toISOString();
  const yy = String((today.getFullYear() + 543) % 100).padStart(2, '0');
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const ymTag = `${yy}${mm}`;

  const dMinus18 = addDays(today, -18);
  const dMinus12 = addDays(today, -12);
  const dMinus8 = addDays(today, -8);
  const dMinus4 = addDays(today, -4);
  const dMinus2 = addDays(today, -2);
  const dPlus3 = addDays(today, 3);
  const dPlus4 = addDays(today, 4);
  const dPlus7 = addDays(today, 7);

  const adminUser: AppUser = {
    id: 'demo-user-admin',
    username: 'demo.executive',
    name: 'ธนกร วัฒนากูล (โหมดทดลอง)',
    roleTitle: 'กรรมการผู้จัดการ (Demo)',
    department: 'ส่วนของผู้บริหาร',
    email: 'demo-exec@btc-sample.local',
    role: 'admin',
    isActive: true,
    approvalStatus: 'approved',
    approvedBy: 'Demo Sandbox',
    approvedAt: nowIso,
    allowedTabs: [...DEFAULT_ROLE_TABS.admin],
    createdAt: toIsoDate(dMinus18),
    lastLoginAt: nowIso
  };

  const users: AppUser[] = [
    adminUser,
    {
      id: 'demo-user-manager',
      username: 'demo.accounting',
      name: 'ศิริพร ใจดี (โหมดทดลอง)',
      roleTitle: 'ผู้จัดการฝ่ายบัญชีและการเงิน',
      department: 'บัญชี / การเงิน',
      email: 'demo-acc@btc-sample.local',
      role: 'manager',
      isActive: true,
      approvalStatus: 'approved',
      approvedBy: adminUser.name,
      approvedAt: nowIso,
      allowedTabs: [...DEFAULT_ROLE_TABS.manager],
      createdAt: toIsoDate(dMinus18)
    },
    {
      id: 'demo-user-staff',
      username: 'demo.site',
      name: 'สมชาย วิศวกร (โหมดทดลอง)',
      roleTitle: 'วิศวกรโครงการ',
      department: 'บัญชี / การเงิน',
      role: 'user',
      isActive: true,
      approvalStatus: 'approved',
      approvedBy: adminUser.name,
      approvedAt: nowIso,
      allowedTabs: [...DEFAULT_ROLE_TABS.user],
      createdAt: toIsoDate(dMinus18)
    }
  ];

  const masterData: MasterDataStore = {
    companies: [
      {
        id: 'demo-co-btc',
        code: 'BTC',
        name: 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด (ข้อมูลตัวอย่าง)',
        nameEn: 'Buriram Thongchai Construction Co., Ltd. (Demo)',
        branch: 'สำนักงานใหญ่',
        address: '999 หมู่ 1 ต.อิสาณ อ.เมืองบุรีรัมย์ จ.บุรีรัมย์ 31000',
        taxId: '0315554000123',
        phone: '044-601-999',
        email: 'demo@btc-sample.local',
        themeColor: 'blue',
        vatRegistered: true,
        isPrimary: true,
        isActive: true
      },
      {
        id: 'demo-co-btcp',
        code: 'BTCP',
        name: 'กิจการร่วมค้า บีทีซี-พี (ข้อมูลตัวอย่าง)',
        nameEn: 'BTC-P Joint Venture (Demo)',
        branch: 'สำนักงานใหญ่',
        address: '88/1 ถ.จิระ ต.ในเมือง อ.เมืองบุรีรัมย์ จ.บุรีรัมย์ 31000',
        taxId: '0994000112233',
        phone: '044-601-888',
        themeColor: 'emerald',
        vatRegistered: true,
        isPrimary: false,
        isActive: true
      }
    ],
    projects: [
      {
        id: 'demo-prj-1',
        code: 'HW-304',
        name: 'งานก่อสร้างขยาย 4 ช่องจราจร ทางหลวงสาย 304',
        companyCode: 'BTC',
        location: 'จ.นครราชสีมา - บุรีรัมย์',
        contractValue: 48500000,
        startKm: '12+000',
        endKm: '20+500',
        startDate: toIsoDate(addDays(today, -120)),
        endDate: toIsoDate(addDays(today, 240)),
        status: 'active'
      },
      {
        id: 'demo-prj-2',
        code: 'BR-012',
        name: 'งานก่อสร้างสะพานคอนกรีตข้ามลำน้ำมูล',
        companyCode: 'BTCP',
        location: 'อ.สตึก จ.บุรีรัมย์',
        contractValue: 26800000,
        startKm: '0+000',
        endKm: '1+200',
        startDate: toIsoDate(addDays(today, -90)),
        endDate: toIsoDate(addDays(today, 180)),
        status: 'active'
      },
      {
        id: 'demo-prj-3',
        code: 'RD-088',
        name: 'งานปรับปรุงผิวจราจรแอสฟัลต์คอนกรีต สาย ทล.226',
        companyCode: 'BTC',
        location: 'อ.ลำปลายมาศ จ.บุรีรัมย์',
        contractValue: 15200000,
        startKm: '4+000',
        endKm: '11+000',
        startDate: toIsoDate(addDays(today, -60)),
        endDate: toIsoDate(addDays(today, 120)),
        status: 'active'
      }
    ],
    bankAccounts: [
      {
        id: 'demo-bank-1',
        accountName: '308-0-60049-5 KTB BTC กระแสรายวัน (Demo)',
        bankName: 'ธนาคารกรุงไทย',
        accountNumber: '308-0-60049-5',
        branch: 'สาขาบุรีรัมย์',
        accountType: 'กระแสรายวัน (OD)',
        companyCode: 'BTC',
        isActive: true
      },
      {
        id: 'demo-bank-2',
        accountName: '412-2-88901-3 KBANK BTC ออมทรัพย์ (Demo)',
        bankName: 'ธนาคารกสิกรไทย',
        accountNumber: '412-2-88901-3',
        branch: 'สาขาบุรีรัมย์',
        accountType: 'ออมทรัพย์',
        companyCode: 'BTC',
        isActive: true
      },
      {
        id: 'demo-bank-3',
        accountName: '605-3-11420-8 SCB BTCP ออมทรัพย์ (Demo)',
        bankName: 'ธนาคารไทยพาณิชย์',
        accountNumber: '605-3-11420-8',
        branch: 'สาขาบุรีรัมย์',
        accountType: 'ออมทรัพย์',
        companyCode: 'BTCP',
        isActive: true
      }
    ],
    payees: [
      {
        id: 'demo-payee-1',
        code: 'V-001',
        name: 'บริษัท ปูนซีเมนต์อีสาน จำกัด',
        entityType: 'juristic',
        taxId: '0105545001122',
        branch: 'สำนักงานใหญ่',
        address: '123 ถ.มิตรภาพ อ.เมือง จ.นครราชสีมา',
        bankName: 'ธนาคารกรุงไทย',
        bankAccount: '301-6-01928-4',
        category: 'วัสดุก่อสร้างหลัก',
        isActive: true
      },
      {
        id: 'demo-payee-2',
        code: 'V-002',
        name: 'หจก. ศิริชัยวัสดุก่อสร้างและขนส่ง',
        entityType: 'juristic',
        taxId: '0313550004455',
        branch: 'สำนักงานใหญ่',
        address: '45/2 ถ.บุรีรัมย์-ประโคนชัย อ.เมือง จ.บุรีรัมย์',
        bankName: 'ธนาคารกสิกรไทย',
        bankAccount: '412-2-77331-0',
        category: 'ค่าขนส่ง / บรรทุก',
        isActive: true
      },
      {
        id: 'demo-payee-3',
        code: 'V-003',
        name: 'บริษัท สยามปิโตรเลียม บุรีรัมย์ จำกัด',
        entityType: 'juristic',
        taxId: '0315559007788',
        branch: 'สาขา 00002',
        address: '210 หมู่ 5 ต.เสม็ด อ.เมือง จ.บุรีรัมย์',
        bankName: 'ธนาคารไทยพาณิชย์',
        bankAccount: '605-2-99012-1',
        category: 'เชื้อเพลิง / น้ำมัน',
        isActive: true
      },
      {
        id: 'demo-payee-4',
        code: 'V-004',
        name: 'นายสมศักดิ์ ช่างก่อสร้าง (ผู้รับเหมาช่วง)',
        entityType: 'individual',
        taxId: '3310100456789',
        address: '77 หมู่ 8 ต.บ้านบัว อ.เมือง จ.บุรีรัมย์',
        bankName: 'ธนาคารกรุงไทย',
        bankAccount: '308-1-55432-9',
        category: 'ค่าผลงานผู้รับเหมา',
        isActive: true
      },
      {
        id: 'demo-payee-5',
        code: 'V-005',
        name: 'บริษัท ไทยเครื่องจักรกลหนัก จำกัด',
        entityType: 'juristic',
        taxId: '0105558099881',
        branch: 'สำนักงานใหญ่',
        address: '55 ถ.บางนา-ตราด จ.สมุทรปราการ',
        bankName: 'ธนาคารกสิกรไทย',
        bankAccount: '004-8-11223-6',
        category: 'ค่าเช่าเครื่องจักรและอุปกรณ์',
        isActive: true
      }
    ],
    expenseCategories: [
      { id: 'demo-cat-1', code: 'EXP-001', name: 'วัสดุก่อสร้างหลัก', parentCategory: 'วัสดุก่อสร้างหลัก', kind: 'expense', defaultVatRate: 0.07, defaultWhtRate: 0, isActive: true },
      { id: 'demo-cat-2', code: 'EXP-002', name: 'ค่าผลงานผู้รับเหมา', parentCategory: 'ค่าผลงานผู้รับเหมา', kind: 'expense', defaultVatRate: 0, defaultWhtRate: 0.03, isActive: true },
      { id: 'demo-cat-3', code: 'EXP-003', name: 'เชื้อเพลิง / น้ำมัน', parentCategory: 'เชื้อเพลิง / น้ำมัน', kind: 'expense', defaultVatRate: 0.07, defaultWhtRate: 0, isActive: true },
      { id: 'demo-cat-4', code: 'EXP-004', name: 'ค่าเช่าเครื่องจักรและอุปกรณ์', parentCategory: 'ค่าเช่าเครื่องจักรและอุปกรณ์', kind: 'expense', defaultVatRate: 0.07, defaultWhtRate: 0.05, isActive: true },
      { id: 'demo-cat-5', code: 'EXP-005', name: 'ค่าขนส่ง / บรรทุก', parentCategory: 'ค่าขนส่ง / บรรทุก', kind: 'expense', defaultVatRate: 0, defaultWhtRate: 0.01, isActive: true }
    ]
  };

  const bankBtcMain = masterData.bankAccounts[0].accountName;
  const bankBtcSaving = masterData.bankAccounts[1].accountName;
  const bankBtcp = masterData.bankAccounts[2].accountName;

  const prj1 = 'งานก่อสร้างขยาย 4 ช่องจราจร ทางหลวงสาย 304 (HW-304)';
  const prj2 = 'งานก่อสร้างสะพานคอนกรีตข้ามลำน้ำมูล (BR-012)';
  const prj3 = 'งานปรับปรุงผิวจราจรแอสฟัลต์คอนกรีต สาย ทล.226 (RD-088)';

  const disbursements: Disbursement[] = [
    {
      id: 'demo-dbm-1',
      recordedBy: 'ศิริพร ใจดี (โหมดทดลอง)',
      dbmNo: `DBM-BTC-${ymTag}-001`,
      refDocNo: `PO-${ymTag}-101`,
      company: 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด (ข้อมูลตัวอย่าง)',
      entryDate: toThaiDate(dMinus12),
      dueDate: toThaiDate(dMinus8),
      expenseType: 'วัสดุก่อสร้างหลัก',
      payeeName: 'บริษัท ปูนซีเมนต์อีสาน จำกัด',
      payeeBankAccount: '301-6-01928-4',
      payeeBankName: 'ธนาคารกรุงไทย',
      payeeTaxId: '0105545001122',
      payeeEntityType: 'juristic',
      project: prj1,
      paymentMethod: 'โอนเงินธนาคาร',
      remarks: 'งวดปูนซีเมนต์ผสมเสร็จฐานราก กม.12+400',
      items: [
        { description: 'คอนกรีตผสมเสร็จ 280 KSC จำนวน 120 คิว', amount: 240000, vatRate: 0.07, vatAmount: 16800 }
      ],
      subTotalAmount: 240000,
      vatTotalAmount: 16800,
      taxDeductionTotalAmount: 0,
      retentionTotalAmount: 0,
      totalAmount: 256800,
      payerAccount: bankBtcMain,
      chequeNo: `REF-KTB-${ymTag}08`,
      paymentDate: toThaiDate(dMinus8),
      transferAmount: 256800,
      fee: 0,
      pvNo: `PV-BTC-${ymTag}-001`,
      paidAt: dMinus8.toISOString(),
      financeRecordedBy: 'ศิริพร ใจดี (โหมดทดลอง)',
      reviewerName: 'ธนกร วัฒนากูล (โหมดทดลอง)',
      reviewedAt: dMinus12.toISOString(),
      approverName: 'ธนกร วัฒนากูล (โหมดทดลอง)',
      approvedAt: dMinus12.toISOString(),
      taxInvoiceType: 'full_tax_invoice',
      taxInvoiceNo: `INV-${ymTag}-8801`,
      taxInvoiceDate: toThaiDate(dMinus12),
      status: 'paid',
      isSyncedToLedger: true
    },
    {
      id: 'demo-dbm-2',
      recordedBy: 'ศิริพร ใจดี (โหมดทดลอง)',
      dbmNo: `DBM-BTCP-${ymTag}-001`,
      refDocNo: `SC-${ymTag}-014`,
      company: 'กิจการร่วมค้า บีทีซี-พี (ข้อมูลตัวอย่าง)',
      entryDate: toThaiDate(dMinus8),
      dueDate: toThaiDate(dMinus4),
      expenseType: 'ค่าผลงานผู้รับเหมา',
      payeeName: 'นายสมศักดิ์ ช่างก่อสร้าง (ผู้รับเหมาช่วง)',
      payeeBankAccount: '308-1-55432-9',
      payeeBankName: 'ธนาคารกรุงไทย',
      payeeTaxId: '3310100456789',
      payeeEntityType: 'individual',
      project: prj2,
      paymentMethod: 'โอนเงินธนาคาร',
      remarks: 'งวดที่ 2 งานผูกเหล็กตอม่อสะพาน (หัก ณ ที่จ่าย 3% + ประกันผลงาน 5%)',
      items: [
        { description: 'ค่าแรงผูกเหล็กและเข้าแบบตอม่อสะพาน งวด 2', amount: 180000, withholdingTaxRate: 0.03, withholdingTaxAmount: 5400 }
      ],
      subTotalAmount: 180000,
      vatTotalAmount: 0,
      taxDeductionTotalAmount: 5400,
      retentionTotalAmount: 9000,
      totalAmount: 165600,
      payerAccount: bankBtcp,
      chequeNo: `REF-SCB-${ymTag}04`,
      paymentDate: toThaiDate(dMinus4),
      transferAmount: 165600,
      fee: 0,
      pvNo: `PV-BTCP-${ymTag}-001`,
      paidAt: dMinus4.toISOString(),
      financeRecordedBy: 'ศิริพร ใจดี (โหมดทดลอง)',
      reviewerName: 'ธนกร วัฒนากูล (โหมดทดลอง)',
      reviewedAt: dMinus8.toISOString(),
      approverName: 'ธนกร วัฒนากูล (โหมดทดลอง)',
      approvedAt: dMinus8.toISOString(),
      whtFormType: 'pnd3',
      whtIncomeType: '40(7) ค่าจ้างทำของ/รับเหมา',
      whtRate: 3,
      whtCertNo: `WHT-BTCP-${ymTag}-001`,
      status: 'paid',
      isSyncedToLedger: true
    },
    {
      id: 'demo-dbm-3',
      recordedBy: 'สมชาย วิศวกร (โหมดทดลอง)',
      dbmNo: `DBM-BTC-${ymTag}-002`,
      refDocNo: `EQ-${ymTag}-022`,
      company: 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด (ข้อมูลตัวอย่าง)',
      entryDate: toThaiDate(dMinus4),
      dueDate: toThaiDate(dPlus3),
      expenseType: 'ค่าเช่าเครื่องจักรและอุปกรณ์',
      payeeName: 'บริษัท ไทยเครื่องจักรกลหนัก จำกัด',
      payeeBankAccount: '004-8-11223-6',
      payeeBankName: 'ธนาคารกสิกรไทย',
      payeeTaxId: '0105558099881',
      payeeEntityType: 'juristic',
      project: prj3,
      paymentMethod: 'โอนเงินธนาคาร',
      remarks: 'ค่าเช่ารถปูยางแอสฟัลต์และรถบดล้อยาง ประจำสัปดาห์',
      items: [
        { description: 'เช่ารถปูยางแอสฟัลต์ + รถบด ประจำโครงการ RD-088', amount: 95000, vatRate: 0.07, vatAmount: 6650, withholdingTaxRate: 0.05, withholdingTaxAmount: 4750 }
      ],
      subTotalAmount: 95000,
      vatTotalAmount: 6650,
      taxDeductionTotalAmount: 4750,
      retentionTotalAmount: 0,
      totalAmount: 96900,
      payerAccount: '',
      chequeNo: '',
      paymentDate: '',
      transferAmount: 0,
      fee: 0,
      reviewerName: 'ธนกร วัฒนากูล (โหมดทดลอง)',
      reviewedAt: dMinus2.toISOString(),
      approverName: 'ธนกร วัฒนากูล (โหมดทดลอง)',
      approvedAt: dMinus2.toISOString(),
      whtFormType: 'pnd53',
      whtRate: 5,
      status: 'approved'
    },
    {
      id: 'demo-dbm-4',
      recordedBy: 'สมชาย วิศวกร (โหมดทดลอง)',
      dbmNo: `DBM-BTC-${ymTag}-003`,
      refDocNo: `FUEL-${ymTag}-009`,
      company: 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด (ข้อมูลตัวอย่าง)',
      entryDate: toThaiDate(dMinus2),
      dueDate: toThaiDate(today),
      expenseType: 'เชื้อเพลิง / น้ำมัน',
      payeeName: 'บริษัท สยามปิโตรเลียม บุรีรัมย์ จำกัด',
      payeeBankAccount: '605-2-99012-1',
      payeeBankName: 'ธนาคารไทยพาณิชย์',
      payeeTaxId: '0315559007788',
      payeeEntityType: 'juristic',
      project: prj1,
      paymentMethod: 'โอนเงินธนาคาร',
      remarks: 'บิลน้ำมันดีเซลเครื่องจักรหนักหน้างาน กม.15+000',
      items: [
        { description: 'น้ำมันดีเซล B7 จำนวน 4,000 ลิตร', amount: 124000, vatRate: 0.07, vatAmount: 8680 }
      ],
      subTotalAmount: 124000,
      vatTotalAmount: 8680,
      taxDeductionTotalAmount: 0,
      retentionTotalAmount: 0,
      totalAmount: 132680,
      payerAccount: '',
      chequeNo: '',
      paymentDate: '',
      transferAmount: 0,
      fee: 0,
      status: 'pending_review'
    },
    {
      id: 'demo-dbm-5',
      recordedBy: 'สมชาย วิศวกร (โหมดทดลอง)',
      dbmNo: `DBM-BTCP-${ymTag}-002`,
      refDocNo: `TRN-${ymTag}-004`,
      company: 'กิจการร่วมค้า บีทีซี-พี (ข้อมูลตัวอย่าง)',
      entryDate: toThaiDate(today),
      dueDate: toThaiDate(dPlus7),
      expenseType: 'ค่าขนส่ง / บรรทุก',
      payeeName: 'หจก. ศิริชัยวัสดุก่อสร้างและขนส่ง',
      payeeBankAccount: '412-2-77331-0',
      payeeBankName: 'ธนาคารกสิกรไทย',
      payeeTaxId: '0313550004455',
      payeeEntityType: 'juristic',
      project: prj2,
      paymentMethod: 'โอนเงินธนาคาร',
      remarks: 'ค่าขนส่งคานสะพานสำเร็จรูป (หัก ณ ที่จ่าย 1%)',
      items: [
        { description: 'ค่าขนส่งคานสะพาน Precast จำนวน 6 เที่ยว', amount: 68000, withholdingTaxRate: 0.01, withholdingTaxAmount: 680 }
      ],
      subTotalAmount: 68000,
      vatTotalAmount: 0,
      taxDeductionTotalAmount: 680,
      retentionTotalAmount: 0,
      totalAmount: 67320,
      payerAccount: '',
      chequeNo: '',
      paymentDate: '',
      transferAmount: 0,
      fee: 0,
      status: 'pending_review'
    }
  ];

  const transactions: Transaction[] = [
    {
      id: 'demo-tx-init-1',
      company: 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด (ข้อมูลตัวอย่าง)',
      date: toThaiDate(dMinus18),
      isoDate: toIsoDate(dMinus18),
      docNo: `OPN-BTC-${ymTag}-001`,
      description: 'ยอดตั้งต้นบัญชีกระแสรายวัน KTB BTC',
      account: bankBtcMain,
      project: '',
      category: 'ยอดตั้งต้นบัญชี',
      debit: 1850000,
      credit: 0,
      remarks: 'ยอดยกมาต้นงวดบัญชีตัวอย่าง',
      status: 'reconciled',
      reconciledAt: dMinus18.toISOString(),
      reconciledBy: adminUser.name,
      recordedBy: 'ศิริพร ใจดี (โหมดทดลอง)',
      createdAt: dMinus18.toISOString()
    },
    {
      id: 'demo-tx-init-2',
      company: 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด (ข้อมูลตัวอย่าง)',
      date: toThaiDate(dMinus18),
      isoDate: toIsoDate(dMinus18),
      docNo: `OPN-BTC-${ymTag}-002`,
      description: 'ยอดตั้งต้นบัญชีออมทรัพย์ KBANK BTC',
      account: bankBtcSaving,
      project: '',
      category: 'ยอดตั้งต้นบัญชี',
      debit: 920000,
      credit: 0,
      remarks: 'ยอดยกมาต้นงวดบัญชีตัวอย่าง',
      status: 'reconciled',
      reconciledAt: dMinus18.toISOString(),
      reconciledBy: adminUser.name,
      recordedBy: 'ศิริพร ใจดี (โหมดทดลอง)',
      createdAt: dMinus18.toISOString()
    },
    {
      id: 'demo-tx-init-3',
      company: 'กิจการร่วมค้า บีทีซี-พี (ข้อมูลตัวอย่าง)',
      date: toThaiDate(dMinus18),
      isoDate: toIsoDate(dMinus18),
      docNo: `OPN-BTCP-${ymTag}-001`,
      description: 'ยอดตั้งต้นบัญชีออมทรัพย์ SCB BTCP',
      account: bankBtcp,
      project: '',
      category: 'ยอดตั้งต้นบัญชี',
      debit: 1200000,
      credit: 0,
      remarks: 'ยอดยกมาต้นงวดบัญชีตัวอย่าง',
      status: 'reconciled',
      reconciledAt: dMinus18.toISOString(),
      reconciledBy: adminUser.name,
      recordedBy: 'ศิริพร ใจดี (โหมดทดลอง)',
      createdAt: dMinus18.toISOString()
    },
    {
      id: 'demo-tx-inc-1',
      company: 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด (ข้อมูลตัวอย่าง)',
      date: toThaiDate(dMinus12),
      isoDate: toIsoDate(dMinus12),
      docNo: `RV-BTC-${ymTag}-001`,
      description: 'รับเงินค่างวดงานที่ 3 โครงการทางหลวงสาย 304 (กรมทางหลวง)',
      account: bankBtcMain,
      project: prj1,
      category: 'รายรับค่างวดงานก่อสร้าง',
      debit: 1450000,
      credit: 0,
      remarks: 'รับชำระงวดงานที่ 3 หัก ณ ที่จ่าย 1% แล้ว',
      status: 'reconciled',
      sourceType: 'billing',
      reconciledAt: dMinus12.toISOString(),
      reconciledBy: adminUser.name,
      recordedBy: 'ศิริพร ใจดี (โหมดทดลอง)',
      createdAt: dMinus12.toISOString()
    },
    {
      id: 'demo-tx-inc-2',
      company: 'กิจการร่วมค้า บีทีซี-พี (ข้อมูลตัวอย่าง)',
      date: toThaiDate(dMinus8),
      isoDate: toIsoDate(dMinus8),
      docNo: `RV-BTCP-${ymTag}-001`,
      description: 'รับเงินค่างวดงานที่ 2 สะพานคอนกรีตข้ามลำน้ำมูล',
      account: bankBtcp,
      project: prj2,
      category: 'รายรับค่างวดงานก่อสร้าง',
      debit: 890000,
      credit: 0,
      remarks: 'เงินเข้าบัญชี SCB ตามใบแจ้งหนี้งวด 2',
      status: 'pending',
      sourceType: 'billing',
      recordedBy: 'ศิริพร ใจดี (โหมดทดลอง)',
      createdAt: dMinus8.toISOString()
    },
    {
      id: 'tx_pv_demo-dbm-1',
      company: 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด (ข้อมูลตัวอย่าง)',
      date: toThaiDate(dMinus8),
      isoDate: toIsoDate(dMinus8),
      docNo: `PV-BTC-${ymTag}-001`,
      description: `[PV-BTC-${ymTag}-001] คอนกรีตผสมเสร็จ 280 KSC จำนวน 120 คิว - บริษัท ปูนซีเมนต์อีสาน จำกัด`,
      category: 'วัสดุก่อสร้างหลัก',
      account: bankBtcMain,
      project: prj1,
      debit: 0,
      credit: 256800,
      remarks: `ใบขอเบิก DBM-BTC-${ymTag}-001 | จ่ายให้: บริษัท ปูนซีเมนต์อีสาน จำกัด`,
      status: 'reconciled',
      sourceType: 'pv',
      disbursementId: 'demo-dbm-1',
      pvNo: `PV-BTC-${ymTag}-001`,
      dbmNo: `DBM-BTC-${ymTag}-001`,
      payeeName: 'บริษัท ปูนซีเมนต์อีสาน จำกัด',
      payeeTaxId: '0105545001122',
      payeeEntityType: 'juristic',
      subTotalAmount: 240000,
      vatAmount: 16800,
      whtAmount: 0,
      taxInvoiceType: 'full_tax_invoice',
      taxInvoiceNo: `INV-${ymTag}-8801`,
      taxInvoiceDate: toThaiDate(dMinus12),
      reconciledAt: dMinus4.toISOString(),
      reconciledBy: adminUser.name,
      recordedBy: 'ศิริพร ใจดี (โหมดทดลอง)',
      createdAt: dMinus8.toISOString()
    },
    {
      id: 'tx_pv_demo-dbm-2',
      company: 'กิจการร่วมค้า บีทีซี-พี (ข้อมูลตัวอย่าง)',
      date: toThaiDate(dMinus4),
      isoDate: toIsoDate(dMinus4),
      docNo: `PV-BTCP-${ymTag}-001`,
      description: `[PV-BTCP-${ymTag}-001] ค่าแรงผูกเหล็กและเข้าแบบตอม่อสะพาน งวด 2 - นายสมศักดิ์ ช่างก่อสร้าง (ผู้รับเหมาช่วง)`,
      category: 'ค่าผลงานผู้รับเหมา',
      account: bankBtcp,
      project: prj2,
      debit: 0,
      credit: 165600,
      remarks: `ใบขอเบิก DBM-BTCP-${ymTag}-001 | จ่ายให้: นายสมศักดิ์ ช่างก่อสร้าง (ผู้รับเหมาช่วง)`,
      status: 'pending',
      sourceType: 'pv',
      disbursementId: 'demo-dbm-2',
      pvNo: `PV-BTCP-${ymTag}-001`,
      dbmNo: `DBM-BTCP-${ymTag}-001`,
      payeeName: 'นายสมศักดิ์ ช่างก่อสร้าง (ผู้รับเหมาช่วง)',
      payeeTaxId: '3310100456789',
      payeeEntityType: 'individual',
      subTotalAmount: 180000,
      vatAmount: 0,
      whtAmount: 5400,
      retentionAmount: 9000,
      whtFormType: 'pnd3',
      whtIncomeType: '40(7) ค่าจ้างทำของ/รับเหมา',
      whtRate: 3,
      whtCertNo: `WHT-BTCP-${ymTag}-001`,
      recordedBy: 'ศิริพร ใจดี (โหมดทดลอง)',
      createdAt: dMinus4.toISOString()
    },
    {
      id: 'demo-tx-exp-3',
      company: 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด (ข้อมูลตัวอย่าง)',
      date: toThaiDate(dMinus2),
      isoDate: toIsoDate(dMinus2),
      docNo: `PV-BTC-${ymTag}-002`,
      description: 'จ่ายเงินเดือนพนักงานสำนักงานและวิศวกรประจำเดือน',
      category: 'เงินเดือนพนักงาน',
      account: bankBtcSaving,
      project: prj3,
      debit: 0,
      credit: 315000,
      remarks: 'จ่ายเงินเดือนผ่านระบบ Payroll ธนาคารกสิกรไทย',
      status: 'reconciled',
      sourceType: 'manual',
      reconciledAt: dMinus2.toISOString(),
      reconciledBy: adminUser.name,
      recordedBy: 'ศิริพร ใจดี (โหมดทดลอง)',
      createdAt: dMinus2.toISOString()
    },
    {
      id: 'demo-tx-tr-out',
      company: 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด (ข้อมูลตัวอย่าง)',
      date: toThaiDate(dMinus4),
      isoDate: toIsoDate(dMinus4),
      docNo: `TR-BTC-${ymTag}-001`,
      description: 'โอนเงินระหว่างบัญชี จาก KTB กระแสรายวัน -> KBANK ออมทรัพย์ (สำรองจ่ายหน้างาน)',
      category: 'โอนระหว่างบัญชี',
      account: bankBtcMain,
      project: '',
      debit: 0,
      credit: 300000,
      remarks: 'โอนเสริมสภาพคล่องบัญชีจ่ายเงินเดือน',
      status: 'reconciled',
      reconciledAt: dMinus4.toISOString(),
      reconciledBy: adminUser.name,
      recordedBy: 'ศิริพร ใจดี (โหมดทดลอง)',
      createdAt: dMinus4.toISOString()
    },
    {
      id: 'demo-tx-tr-in',
      company: 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด (ข้อมูลตัวอย่าง)',
      date: toThaiDate(dMinus4),
      isoDate: toIsoDate(dMinus4),
      docNo: `TR-BTC-${ymTag}-001`,
      description: 'รับโอนเงินระหว่างบัญชี จาก KTB กระแสรายวัน -> KBANK ออมทรัพย์ (สำรองจ่ายหน้างาน)',
      category: 'โอนระหว่างบัญชี',
      account: bankBtcSaving,
      project: '',
      debit: 300000,
      credit: 0,
      remarks: 'โอนเสริมสภาพคล่องบัญชีจ่ายเงินเดือน',
      status: 'reconciled',
      reconciledAt: dMinus4.toISOString(),
      reconciledBy: adminUser.name,
      recordedBy: 'ศิริพร ใจดี (โหมดทดลอง)',
      createdAt: dMinus4.toISOString()
    }
  ];

  const todoTasks: TodoTask[] = [
    {
      id: 'demo-todo-1',
      title: 'ยื่นแบบ ภ.ง.ด. 3 / ภ.ง.ด. 53 และ ภ.พ. 30 ประจำเดือน',
      description: 'ตรวจสอบใบกำกับภาษีซื้อและหนังสือรับรองหัก ณ ที่จ่ายทั้งหมดก่อนยื่นกรมสรรพากรออนไลน์',
      dueDate: toIsoDate(dPlus7),
      remindBeforeDays: 7,
      priority: 'urgent',
      category: 'tax',
      completed: false,
      type: 'expense',
      company: 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด (ข้อมูลตัวอย่าง)',
      amount: 10830,
      createdAt: nowIso,
      createdBy: 'ศิริพร ใจดี (โหมดทดลอง)',
      assignedTo: 'ศิริพร ใจดี (โหมดทดลอง)'
    },
    {
      id: 'demo-todo-2',
      title: 'ติดตามรับเงินค่างวดที่ 4 โครงการทางหลวงสาย 304',
      description: 'ประสานงานตรวจรับงานกับผู้ควบคุมงานเพื่อวางบิลเบิกงวดที่ 4',
      dueDate: toIsoDate(dPlus3),
      remindBeforeDays: 5,
      priority: 'high',
      category: 'billing',
      completed: false,
      type: 'income',
      project: prj1,
      company: 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด (ข้อมูลตัวอย่าง)',
      amount: 1680000,
      createdAt: nowIso,
      createdBy: 'ธนกร วัฒนากูล (โหมดทดลอง)',
      assignedTo: 'สมชาย วิศวกร (โหมดทดลอง)'
    },
    {
      id: 'demo-todo-3',
      title: 'กระทบยอด Statement บัญชี SCB กิจการร่วมค้า BTCP',
      description: 'ตรวจสอบรายการรับงวดที่ 2 และยอดจ่ายผู้รับเหมาช่วงใน Statement',
      dueDate: toIsoDate(today),
      remindBeforeDays: 0,
      priority: 'medium',
      category: 'banking',
      completed: false,
      type: 'expense',
      project: prj2,
      company: 'กิจการร่วมค้า บีทีซี-พี (ข้อมูลตัวอย่าง)',
      createdAt: nowIso,
      createdBy: 'ศิริพร ใจดี (โหมดทดลอง)',
      assignedTo: 'ศิริพร ใจดี (โหมดทดลอง)'
    },
    {
      id: 'demo-todo-4',
      title: 'แผนจ่ายงวดงานผูกเหล็กและเทคอนกรีตฐานราก กม.16+200',
      description: 'เตรียมเปิดใบขอตั้งเบิก DBM (สามารถทยอยเปิดเบิกหลายงวดและหักยอดแผนคงเหลือได้)',
      dueDate: toIsoDate(dPlus4),
      remindBeforeDays: 7,
      priority: 'high',
      category: 'contractor',
      completed: false,
      type: 'expense',
      project: prj1,
      company: 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด (ข้อมูลตัวอย่าง)',
      amount: 320000,
      createdAt: nowIso,
      createdBy: 'ธนกร วัฒนากูล (โหมดทดลอง)',
      assignedTo: 'สมชาย วิศวกร (โหมดทดลอง)'
    }
  ];

  return {
    adminUser,
    users,
    masterData,
    disbursements,
    transactions,
    todoTasks
  };
}
