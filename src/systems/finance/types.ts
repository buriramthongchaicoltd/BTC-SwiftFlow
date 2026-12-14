export interface Transaction {
  id: string;
  company: string;
  date: string; // e.g. "12/11/2568"
  isoDate: string; // "2025-11-12"
  docNo: string;
  description: string;
  account: string;
  project: string;
  category: string;
  debit: number; // รายรับ (Dr.)
  credit: number; // รายจ่าย (Cr.)
  remarks: string;
  runningBalance?: number;
  tags?: string[];
  status?: 'cleared' | 'pending' | 'reconciled';
  createdAt?: string;

  // PV & Bank Statement Reconciliation Links
  sourceType?: 'pv' | 'manual' | 'import' | 'billing';
  disbursementId?: string;
  pvNo?: string;
  dbmNo?: string;
  refDocNo?: string;
  payeeName?: string;
  paymentSlipUrl?: string;
  paymentSlipName?: string;
  auditCertificateId?: string;
  reconciledAt?: string;
  reconciledBy?: string;
  recordedBy?: string;
  reconciliationNotes?: string;
  statementMatchId?: string;

  // Statutory Tax & Express Handoff Fields
  subTotalAmount?: number;
  vatAmount?: number;
  whtAmount?: number;
  retentionAmount?: number;
  taxInvoiceType?: 'full_tax_invoice' | 'receipt_no_vat' | 'abbreviated' | 'non_deductible_vat' | 'none';
  taxInvoiceNo?: string;
  taxInvoiceDate?: string;
  whtFormType?: 'pnd1' | 'pnd3' | 'pnd53' | 'none';
  whtIncomeType?: string;
  whtRate?: number;
  whtBookNo?: string;
  whtCertNo?: string;
  payeeTaxId?: string;
  payeeAddress?: string;
  payeeBranch?: string;
  payeeEntityType?: 'individual' | 'juristic';
  expressPosted?: boolean;
  expressPostedAt?: string;
  expressBatchRef?: string;
  auditFingerprint?: string;
  voidReason?: string;
  voidedAt?: string;
  voidedBy?: string;
  reversedFromId?: string;
  plannedTaskId?: string;
  planLinkMode?: 'close_plan' | 'deduct_balance';
}

export interface TodoTask {
  id: string;
  title: string;
  description?: string;
  dueDate: string; // YYYY-MM-DD
  priority: 'urgent' | 'high' | 'medium' | 'low';
  category: 'tax' | 'payroll' | 'contractor' | 'banking' | 'retention' | 'billing' | 'general';
  completed: boolean;
  type?: 'expense' | 'income'; // default expense
  project?: string;
  company?: string;
  amount?: number;
  relatedDocNo?: string;
  createdAt: string;
  createdBy?: string;
  updatedBy?: string;
  updatedAt?: string;
  deletedBy?: string;
  deletedAt?: string;
  assignedTo?: string;
  rescheduleReason?: string;
  originalDueDate?: string;
  remindBeforeDays?: number;
}

export interface ProjectStats {
  projectName: string;
  cleanName: string;
  code: string;
  totalIncome: number;
  totalExpense: number;
  netMargin: number;
  expenseByCategory: { category: string; amount: number; percentage: number }[];
  incomeByCategory: { category: string; amount: number }[];
  transactionCount: number;
  estimatedBudget?: number;
}

export interface AccountBalance {
  accountName: string;
  bankCode: string;
  accountNumber: string;
  company: string;
  type: string;
  totalIncome: number;
  totalExpense: number;
  calculatedBalance: number;
  latestBalance: number;
  isOverdraft?: boolean;
}

export interface MonthlyFinancialSummary {
  monthKey: string; // YYYY-MM
  displayMonth: string; // "พ.ย. 2568"
  income: number;
  expense: number;
  netCashFlow: number;
  interTransfer: number;
  runningBalance: number;
}

export interface DisbursementAttachment {
  id: string;
  name: string;
  url: string; // Local Data URL or legacy external link
  type: 'image' | 'pdf' | 'document';
  size?: number;
  uploadedAt: string;
  driveFileId?: string; // Legacy attachment identifier retained for saved records
  storageProvider?: 'drive' | 'local';
}

export interface DisbursementItem {
  description: string;
  amount: number;
  unitPrice?: number;
  quantity?: number;
  withholdingTaxRate?: number; // 0, 0.01, 0.02, 0.03, 0.05
  withholdingTaxAmount?: number;
  vatRate?: number; // 0 or 0.07
  vatAmount?: number;
}

export interface Disbursement {
  id: string;
  recordedBy: string; // ผู้บันทึก / ผู้ขอเบิก
  dbmNo: string; // เลขที่เอกสาร DBM
  refDocNo: string; // เลขที่เอกสารอ้างอิง (OE, PS, PV, AE, DP, BT)
  company: string; // BTC, BTCP, BTC-PC, TBTC
  entryDate: string; // วันที่ลงข้อมูล
  dueDate: string; // วันครบกำหนดจ่าย
  expenseType: string; // ประเภทงาน/รายจ่าย
  boqType?: string; // ประเภทงาน BOQ
  payeeName: string; // ชื่อผู้รับเงิน
  payeeBankAccount: string; // บัญชีธนาคารผู้รับ
  payeeBankName?: string; // ธนาคารปลายทาง
  payeeBankBranch?: string; // สาขาธนาคารปลายทาง
  project: string; // โครงการ
  paymentMethod: string; // รูปแบบการจ่าย (โอน, เงินสด, บริษัท, อื่นๆ)
  remarks: string; // หมายเหตุ
  items: DisbursementItem[]; // รายการ 1-10
  subTotalAmount?: number; // ยอดรวมก่อนภาษี
  vatTotalAmount?: number; // ยอดภาษีมูลค่าเพิ่ม 7%
  taxDeductionTotalAmount?: number; // ยอดหัก ณ ที่จ่ายรวม
  retentionTotalAmount?: number; // ยอดหักประกันผลงาน
  totalAmount: number; // ยอดเงินสุทธิตามใบตั้งเบิก

  // Requester Signature & Documents
  requesterSignature?: string; // Data URL of signature
  requesterSignedAt?: string;
  attachments?: DisbursementAttachment[]; // แนบหลักฐาน ใบเสนอราคา/ใบแจ้งหนี้/รูปถ่าย

  // Review & Approval Workflow
  reviewerName?: string; // ผู้ตรวจสอบ
  reviewerIsActing?: boolean; // ลงนามแทนผู้ตรวจสอบ (แสดง "(แทน)")
  reviewerActualSigner?: string; // ชื่อผู้เซ็นแทนจริง (กรณีระบุเพิ่ม)
  reviewerSignature?: string;
  reviewedAt?: string;
  reviewerNotes?: string;
  approverName?: string; // ผู้อนุมติ
  approverIsActing?: boolean; // ลงนามแทนผู้อนุมัติ (แสดง "(แทน)")
  approverActualSigner?: string; // ชื่อผู้เซ็นแทนจริง (กรณีระบุเพิ่ม)
  approverSignature?: string;
  approvedAt?: string;
  approverNotes?: string;
  approvalMode?: 'digital' | 'paper_signed'; // รูปแบบการอนุมัติ (ดิจิทัล หรือ เอกสารเซ็นสด)
  paperSignedEvidenceUrl?: string; // ลิงก์ไฟล์สแกน/รูปเอกสารที่เซ็นสดจริง
  paperSignedEvidenceName?: string; // ชื่อไฟล์หลักฐานเอกสารเซ็นสด
  paperApprovalRecordedBy?: string; // ผู้บันทึกผลอนุมัติจากเอกสารเซ็นสดเข้าระบบ
  paperApprovalRecordedAt?: string; // วันเวลาที่บันทึกผลอนุมัติจากเอกสารเซ็นสดเข้าระบบ

  // Finance Payment (Workflow 2 / Step 3-4)
  payerAccount: string; // บัญชีธนาคารที่จ่าย (เลขที่บัญชี)
  chequeNo: string; // เลขที่เช็ค / เลขสลิป / Ref
  paymentDate: string; // วันที่จ่ายเงิน
  transferAmount: number; // ยอดเงินโอน
  fee: number; // ค่าธรรมเนียม
  documentLink?: string; // ลิงก์เอกสารการโอน (ข้อมูลเดิม)
  paymentSlipUrl?: string; // สลิปโอนเงิน (Data URL หรือ URL รูปภาพ)
  paymentSlipName?: string;
  financeRecordedBy?: string; // ผู้บันทึกรายการฝ่ายการเงิน / ผู้จ่ายเงิน
  financeSignature?: string; // ลายเซ็นสดผู้จ่ายเงิน (Payer Live Signature)
  pvNo?: string; // เลขที่ใบสำคัญจ่าย เช่น PV-6801-001
  paidAt?: string; // วันที่และเวลากดบันทึกจ่าย
  auditCertificateId?: string; // รหัสใบรับรองดิจิทัล เช่น CERT-BTC-2025-XXXX
  
  // Status flow: draft -> pending_review -> approved / rejected -> paid -> cancelled
  status: 'pending_review' | 'approved' | 'paid' | 'rejected' | 'pending' | 'cancelled';
  isSyncedToLedger?: boolean;

  // Postponed & Reschedule Tracking (การเลื่อนจ่าย)
  originalDueDate?: string; // กำหนดจ่ายเดิมก่อนเลื่อน
  rescheduleReason?: string; // เหตุผลที่ขอเลื่อน เช่น รอตรวจรับงาน, รอใบเสร็จ, หมุนเงินสด
  rescheduledAt?: string; // วันที่ทำการเลื่อน
  rescheduledBy?: string; // ผู้สั่งเลื่อน

  // Statutory Tax, Audit Integrity, Void & Express Handoff
  taxInvoiceType?: 'full_tax_invoice' | 'receipt_no_vat' | 'abbreviated' | 'non_deductible_vat' | 'none';
  taxInvoiceNo?: string;
  taxInvoiceDate?: string;
  procurementBillingSourceId?: string;
  procurementIpcSourceId?: string;
  fuelSourceId?: string;
  whtFormType?: 'pnd1' | 'pnd3' | 'pnd53' | 'none';
  whtIncomeType?: string;
  whtRate?: number;
  whtBookNo?: string;
  whtCertNo?: string;
  whtCondition?: 'withhold' | 'employer_pays_once' | 'employer_pays_forever';
  payeeTaxId?: string;
  payeeAddress?: string;
  payeeBranch?: string;
  payeeEntityType?: 'individual' | 'juristic';
  auditFingerprint?: string;
  expressPosted?: boolean;
  expressPostedAt?: string;
  expressBatchRef?: string;
  voidReason?: string;
  voidedAt?: string;
  voidedBy?: string;
  plannedTaskId?: string;
  planLinkMode?: 'close_plan' | 'deduct_balance';
}

export type ViewTab = 
  | 'dashboard' 
  | 'pending_approvals'
  | 'payment' 
  | 'disbursements' 
  | 'projects' 
  | 'transactions' 
  | 'reports' 
  | 'accounts' 
  | 'tax_summary' 
  | 'todoist' 
  | 'ai_analysis' 
  | 'document_templates'
  | 'master_data'
  | 'user_management';

export type CompanyThemeColor = 'blue' | 'emerald' | 'amber' | 'indigo' | 'rose' | 'slate';

export interface MasterCompany {
  id: string;
  sharedSourceId?: string;
  code: string; // เช่น BTC
  name: string; // ชื่อภาษาไทยเต็ม เช่น บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด
  nameEn?: string;
  branch?: string; // สำนักงานใหญ่ / สาขาที่ ...
  address: string;
  taxId: string;
  phone: string;
  email?: string;
  logoUrl?: string;
  themeColor?: CompanyThemeColor;
  vatRegistered?: boolean; // จดทะเบียนภาษีมูลค่าเพิ่ม (ภ.พ.20)
  isPrimary?: boolean;
  isActive: boolean;
  createdBy?: string;
  createdAt?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface MasterProject {
  id: string;
  code: string; // รหัสโครงการ (ชื่อย่อ)
  name: string; // ชื่อโครงการเต็ม
  companyCode: string;
  location?: string;
  contractValue?: number; // งบประมาณรวม (บาท)
  startKm?: string; // จุดเริ่มต้น (กม.) เช่น 0+000
  endKm?: string; // จุดสิ้นสุด (กม.) เช่น 12+500
  startDate?: string; // วันที่เริ่มต้น (YYYY-MM-DD)
  endDate?: string; // วันที่สิ้นสุด (YYYY-MM-DD)
  status: 'active' | 'completed' | 'paused';
  createdBy?: string;
  createdAt?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface MasterBankAccount {
  id: string;
  accountName: string; // ชื่อแสดงในระบบ เช่น 308-0-60049-5 KTB BTC SA
  bankName: string;
  accountNumber: string;
  branch?: string;
  accountType: 'ออมทรัพย์' | 'กระแสรายวัน (OD)' | 'เงินสดย่อย' | 'กองทุนเปิด (KTSV / ตลาดเงิน)' | 'อื่นๆ';
  companyCode: string;
  isActive: boolean;
  snapshotBalance?: number; // ยอดคงเหลืออ้างอิงจากไฟล์สรุปบัญชีล่าสุด (ไม่อ้างอิงเป็นยอดเดินบัญชี GL)
  snapshotAsOf?: string; // วันที่/เวลาอ้างอิงของยอดสรุปในไฟล์ CSV
  createdBy?: string;
  createdAt?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface MasterPayee {
  id: string;
  sharedSourceId?: string;
  code?: string;
  name: string;
  accountHolderName?: string;
  shopName?: string;
  taxId?: string;
  address?: string;
  branch?: string;
  entityType?: 'individual' | 'juristic';
  bankName?: string;
  bankAccount?: string;
  bankBranch?: string;
  accountType?: string;
  transferFee?: string;
  whtName?: string;
  phone?: string;
  notes?: string;
  category?: string;
  isActive: boolean;
  createdBy?: string;
  createdAt?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export type ExpenseCategoryKind = 'expense' | 'boq' | 'internal';

export interface MasterExpenseCategory {
  id: string;
  code: string; // เช่น EXP-001, BOQ-1.10, INT-001
  name: string; // ชื่อประเภทค่าใช้จ่ายย่อย เช่น จ่ายชำระ ค่าน้ำมันดีเซล
  parentCategory: string; // หมวดหมู่หลัก (1 ใน 12 หมวดหมู่หลัก หรือหมวดพิเศษ)
  kind: ExpenseCategoryKind; // 'expense' (ค่าใช้จ่ายดำเนินงาน) | 'boq' (งาน BOQ) | 'internal' (งบดุล/โอนเงิน)
  defaultWhtRate?: number; // 0, 0.01, 0.02, 0.03, 0.05
  defaultVatRate?: number; // 0, 0.07
  aliases?: string[]; // รูปสะกดเดิมจากไฟล์ CSV ที่จับคู่เข้าตัวนี้
  notes?: string;
  needsReview?: boolean; // true หากเป็นรายการกำกวม/ต้องให้ฝ่ายบัญชีตรวจยืนยันตามบิลจริง
  isActive: boolean;
  createdBy?: string;
  createdAt?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface MasterDataStore {
  companies: MasterCompany[];
  projects: MasterProject[];
  bankAccounts: MasterBankAccount[];
  payees: MasterPayee[];
  expenseCategories: MasterExpenseCategory[];
}

export type UserRole = 'admin' | 'manager' | 'user' | 'executive' | 'staff';

export interface AppUser {
  id: string;
  username: string;
  name: string;
  roleTitle: string;
  department: string;
  email?: string;
  role: 'admin' | 'manager' | 'user';
  password?: string;
  pin?: string;
  isActive: boolean;
  approvalStatus?: 'approved' | 'pending' | 'rejected';
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  allowedTabs?: ViewTab[];
  avatar?: string;
  signatureUrl?: string;
  signatureUpdatedAt?: string;
  lastLoginAt?: string;
  createdAt: string;
}

export interface TrashItemEntry {
  module: 'master_data' | 'record' | 'todo' | 'user';
  subType: string;
  recordId: string;
  fiscalYear?: number;
  code: string;
  title: string;
  subtitle: string;
  deletedBy: string;
  deletedAt: string;
}

export interface AuditLogEntry {
  logId: string;
  timestamp: string;
  actor: string;
  actorRole: string;
  action: string;
  module: string;
  recordId: string;
  fiscalYear: string;
  summary: string;
  beforeJson: string;
  afterJson: string;
}
