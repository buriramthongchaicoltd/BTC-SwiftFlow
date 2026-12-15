export type UserRole = 'admin' | 'office' | 'site';

export type MaterialTrack = 'concrete' | 'general' | 'stone' | 'fuel';

export type AllocationMode = 'SINGLE' | 'CENTRAL_STORE' | 'MULTI';

export type StoneDestination = 'PLANT_A' | 'CONTRACTOR';

export type StoneTransportMode = 'SELF_HAUL' | 'HIRED';

export type FreightWeightBasis = 'DO_BILL' | 'SCALE' | 'INCLUDED_IN_MATERIAL';

export type StonePricingMode = 'EX_QUARRY' | 'INCLUDED_FREIGHT';

export type NavigationSection =
  | 'overview'
  | 'admin_approval'
  | 'boq'
  | 'pr'
  | 'express_po'
  | 'po'
  | 'billing_vr'
  | 'billing_frt'
  | 'express_rr'
  | 'contractor_deduct'
  | 'po_matrix'
  | 'billing_audit'
  | 'do_concrete'
  | 'do_general'
  | 'do_stone'
  | 'payment'
  | 'expenses'
  | 'master_data'
  | 'companies'
  | 'partners'
  | 'subcontracts'
  | 'site_inspections'
  | 'ipc_payments'
  | 'prices';

export type CompanyRole = 'MAIN' | 'AFFILIATE';

export interface CompanyProfile {
  id: string;
  code: string;
  name: string;
  companyRole: CompanyRole;
  parentCompanyId?: string;
  branchCode?: string; // รหัสสาขา 5 หลัก เช่น 00000 สำนักงานใหญ่
  branchLabel?: string;
  taxId: string;
  address: string;
  phone?: string;
  email?: string;
  signatory?: string;
  logoDataUrl?: string;
  isDefault?: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface Project {
  id: string;
  code: string;
  name: string;
  companyId?: string;
  companyName: string;
  companyBranchCode?: string;
  companyBranch?: string;
  companyTaxId?: string;
  companyAddress?: string;
  companyPhone?: string;
  companyEmail?: string;
  companyLogoUrl?: string;
  companySignatory?: string;
  budgetTotal: number;
  startKm: string;
  endKm: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: 'กำลังดำเนินงาน' | 'ปิดโครงการ';
  isArchived?: boolean;
  archivedAt?: string;
  createdAt: string;
}

export interface BoqItem {
  id: string;
  projectId: string;
  category: string; // หมวดงาน
  itemCode: string; // รหัสรายการ
  description: string; // รายการงานก่อสร้าง / ประเภทงาน (BOQ)
  unit: string; // หน่วย
  contractQty: number; // ปริมาณตาม BOQ สัญญา
  actualSiteQty: number; // ปริมาณคำนวณจริงหน้างาน
  unitPrice: number; // ราคาต่อหน่วย (บาท)
}

export type PoVatMode = 'EXCL_VAT' | 'INCL_VAT' | 'NO_VAT';
export type PoLifecycleStatus = 'OPEN' | 'CLOSED_SHORT' | 'CANCELLED';
export type PoApprovalStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'REVISION_REQUIRED';
export type DoVerificationStatus = 'PENDING_OFFICE_CHECK' | 'VERIFIED' | 'REVISION_REQUIRED';
export type ContractorDeductStatus =
  | 'DRAFT'
  | 'DRAFT_SITE'
  | 'REVISION_REQUIRED'
  | 'VERIFIED'
  | 'บันทึกแล้ว';
export type BillingPaymentMethod = 'TRANSFER' | 'CHEQUE' | 'AVAL';

export interface PurchaseOrderLine {
  id: string;
  materialTrack: MaterialTrack;
  itemCode: string;
  description: string; // กำลังอัด (str.), รายการวัสดุ, หรือประเภทหิน
  unit: string;
  orderedQty: number;
  unitPriceExclVat?: number; // ราคาสั่งต่อหน่วยก่อน VAT (ใช้เทียบกับ DO เสมอ)
  unitPriceInclVat?: number; // ราคาสั่งต่อหน่วยรวม VAT (กรณี PO ระบุราคารวม VAT)
  boqItemId?: string;
}

export interface MatrixCheckRecord {
  checked: boolean;
  checkedBy: string;
  checkedAt: string;
  fingerprint: string;
}

export interface PoMatrixAuditState {
  poLines?: Record<string, MatrixCheckRecord>;
  roundLines?: Record<string, MatrixCheckRecord>;
  poVerified?: {
    checked: boolean;
    verifiedBy: string;
    verifiedAt: string;
    note?: string;
    fingerprint: string;
  };
}

export type PurchaseRequisitionStatus = 'PENDING_PO' | 'PO_ISSUED' | 'CANCELLED';

export interface PurchaseRequisitionLine {
  id: string;
  materialTrack: MaterialTrack;
  itemCode: string;
  description: string;
  unit: string;
  requestedQty: number;
  boqItemId?: string;
}

export interface PurchaseRequisition {
  id: string;
  projectId: string;
  prNo: string; // เลขใบขอสั่งซื้อ (พิมพ์เองตามเล่มหน้างาน หรือรันอัตโนมัติ)
  requestDate: string; // YYYY-MM-DD
  neededDate?: string; // วันที่ต้องการใช้ของ
  materialTrack: MaterialTrack;
  suggestedSupplier: string; // ร้านค้า/ซัพพลายเออร์เบื้องต้น (Office แก้ไขได้)
  requester: string; // ผู้ขอซื้อ / ชื่อโฟร์แมน / วิศวกร
  lines: PurchaseRequisitionLine[];
  attachmentDataUrl?: string;
  attachmentName?: string;
  notes: string;
  status: PurchaseRequisitionStatus;
  linkedPoId?: string;
  linkedPoNo?: string;
  sourceRef?: {
    system: 'repair' | 'parts';
    ticketId?: string;
    partId?: string;
    docNo: string;
  };
  createdByRole?: UserRole;
  revisionNote?: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface PurchaseOrder {
  id: string;
  projectId: string;
  orderNo: string; // เล่มที่/เลขที่ PO (รวมถึงเลข PO Express)
  orderDate: string; // YYYY-MM-DD
  expressPoDate?: string; // วันที่ออก PO ใน Express
  sourceType?: 'FROM_PR' | 'DIRECT_PO';
  prIds?: string[]; // PR IDs ที่รวมมาออกเป็น PO ใบนี้ (Many-to-One)
  prNos?: string[]; // PR Numbers ที่รวมมาออกเป็น PO ใบนี้
  supplier: string;
  requester: string;
  materialTrack: MaterialTrack;
  hasVat?: boolean; // คิด VAT 7% หรือไม่ (ค่าเริ่มต้น true สำหรับวัสดุทั่วไป)
  vatMode?: PoVatMode; // EXCL_VAT (+7% ท้ายบิล) | INCL_VAT (ถอด VAT 7/107) | NO_VAT (0%)
  poStatus?: PoLifecycleStatus; // OPEN | CLOSED_SHORT (ปิดจบยอดขาด) | CANCELLED
  approvalStatus?: PoApprovalStatus; // PENDING_APPROVAL | APPROVED | REVISION_REQUIRED (legacy undefined = APPROVED)
  createdByRole?: UserRole;
  officeReviewedBy?: string;
  officeReviewedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  revisionNote?: string;
  revisionTargetRole?: 'office' | 'site';
  closedReason?: string;
  closedAt?: string;
  paymentTermText?: string; // เงื่อนไขชำระเงิน เช่น เครดิต 30 วัน / วางตั๋วอาวัล 60 วัน
  lines: PurchaseOrderLine[];
  matrixAudit?: PoMatrixAuditState;
  attachmentDataUrl?: string;
  attachmentName?: string;
  notes: string;
  isLocked: boolean;
  createdAt: string;
}

export interface DeliveryOrderLine {
  id: string;
  poLineId?: string; // อ้างอิงบรรทัด PO ที่รับเข้า (ป้องกันชื่อสินค้าคลาดเคลื่อน)
  itemCode: string;
  description: string; // str. / ชื่อวัสดุ / ประเภทหิน
  unit: string;
  quantity: number;
  unitPriceExclVat: number; // หน่วยละ / ราคาไม่รวม VAT
  discount: number; // ส่วนลด (บาท) สำหรับหมวดวัสดุทั่วไป
  contractorRateInclVat: number; // subPrice เรทหักผู้รับเหมา
  boqItemId?: string;
}

export interface MaterialIssueRecord {
  id: string;
  projectId: string;
  deliveryOrderId: string;
  deliveryOrderLineId: string;
  itemDescription: string;
  unit: string;
  issueDate: string;
  contractor: string;
  kmRange: string;
  job: string;
  issuedQty: number;
  unitCostExclVat: number;
  deductAmountInclVat: number;
  deductDocNo: string; // DED-... when deducted
  deductSnapshotCostExclVat?: number; // ต้นทุนก่อน VAT ณ วันที่ออกใบหัก DED
}

export interface StoneTicketInfo {
  transportMode?: StoneTransportMode; // SELF_HAUL (ขนเอง) | HIRED (จ้างขน)
  transporter: string; // ผู้รับจ้างขนส่ง / รถบรรทุก
  truckPlate: string; // ทะเบียน
  stoneType: string; // ประเภทหิน
  unit?: string; // หน่วยซื้อขาย (ตัน / คิว / เที่ยว)
  inBill: number; // นน.เข้า (บิล)
  outBill: number; // นน.ออก (บิล)
  netBill: number; // สุทธิ (บิล)
  stoneUnitPrice: number; // ราคาหิน/หน่วย
  stoneTotal: number; // รวมเงินค่าหิน
  scaleTicketNo: string; // เลขที่ตั๋วชั่ง
  inScale: number; // นน.เข้า (ชั่ง)
  outScale: number; // นน.ออก (ชั่ง)
  netScale: number; // สุทธิ (ชั่ง)
  weightDiff: number; // ส่วนต่าง นน. (netScale - netBill)
  weightDiffPct: number; // % ส่วนต่าง
  freightRate: number; // ราคาบรรทุก/หน่วย
  freightTotal: number; // รวมค่าบรรทุก
  freightRoute?: string; // เส้นทางขนส่ง
  freightDistanceKm?: number; // ระยะทาง (กม.)
  freightWeightBasis?: FreightWeightBasis; // ฐานน้ำหนัก (ตามDO / ตามชั่ง / ค่าบรรทุกรวมวัสดุ)
  destination: StoneDestination; // PLANT_A | CONTRACTOR
  freightBillingDocNo: string; // FRT-...
  freightInvoiceNo?: string; // เลขที่ใบวางบิลค่าบรรทุก
  freightBillingPeriod?: string; // งวดวางบิลค่าบรรทุก
  freightRrNo?: string; // เลขที่ RR จ่ายค่าบรรทุก
  freightPaidDate?: string; // วันที่จ่ายค่าบรรทุก
  deductStoneUnitPrice?: number; // ราคาหิน/หน่วย ณ วันที่ออกใบหัก DED
  deductFreightRate?: number; // ค่าบรรทุก/หน่วย ณ วันที่ออกใบหัก DED
}

export interface DeliveryOrder {
  id: string;
  projectId: string;
  materialTrack: MaterialTrack;
  receiptNo: string; // เลขที่ DO
  deliveryDate: string; // วันที่บิล (YYYY-MM-DD)
  savedAt: string; // วันที่รับ (YYYY-MM-DD)
  poId?: string; // อ้างอิง ID ของ PO (ป้องกันกรณีแก้ไขเลขที่ PO ภายหลัง)
  orderNo: string; // เลขที่ PO
  prId?: string; // อ้างอิง PR กรณีรับของล่วงหน้าก่อนออก PO Express
  prNo?: string; // เลขที่ใบขอสั่งซื้อ (PR)
  supplier: string; // ผู้ขาย / ร้านค้า / โรงโม่
  allocationMode?: AllocationMode; // สำหรับ concrete (SINGLE/CENTRAL_STORE) และ general (SINGLE/CENTRAL_STORE/MULTI)
  contractor: string; // ผู้รับเหมา/ผู้เบิก
  job: string; // งาน (ชื่องานจ้าง)
  company: string; // บริษัท
  kmRange: string; // ช่วง กม. / จุดเท / จุดลง
  boqCodeOrLabel: string; // ประเภทงาน (BOQ)
  boqItemId?: string;
  lines: DeliveryOrderLine[];
  stoneInfo?: StoneTicketInfo;
  attachmentDataUrl?: string;
  attachmentName?: string;
  dailyCheckNo: string; // เลขที่ชุดตรวจ
  billingDocNo: string; // VR-...
  vendorInvoiceNo: string; // เลขที่ใบวางบิลร้านค้า
  rrNo: string; // เลขที่ RR
  paidDate: string; // วันที่จ่าย
  deductDocNo: string; // DED-...
  deductPeriod: string; // งวดงานที่หัก
  deductDate: string; // วันที่ตัดหัก
  notes: string;
  isLocked: boolean;
  priceSnapshotLocked: boolean;
  materialPriceLocked?: boolean; // ล็อกเฉพาะขาค่าวัสดุ (เมื่อ VR ปิดยอด / จ่าย RR)
  freightPriceLocked?: boolean; // ล็อกเฉพาะขาค่าบรรทุก (เมื่อ FRT ปิดยอด / จ่าย RR)
  deductSnapshotTotal?: number; // ยอดหักผู้รับเหมา (รวม VAT) ที่ Snapshot ไว้ตอนออก DED
  deductBuyPreVatSnapshot?: number; // ยอดซื้อค่าวัสดุก่อน VAT ณ ตอนออก DED
  deductFreightPreVatSnapshot?: number; // ยอดค่าบรรทุกก่อน VAT ณ ตอนออก DED
  verificationStatus?: DoVerificationStatus; // PENDING_OFFICE_CHECK | VERIFIED | REVISION_REQUIRED (legacy undefined = VERIFIED)
  createdByRole?: UserRole;
  verifiedBy?: string;
  verifiedAt?: string;
  revisionNote?: string;
  version: number;
}

export type BillingAuditStatus =
  | 'แบบร่าง'
  | 'รอตรวจ (มี RR)'
  | 'แจ้งแก้ไข'
  | 'ตรวจครบแล้ว'
  | 'จ่ายแล้ว';

export interface PaymentPartnerSnapshot {
  partnerId?: string;
  vendorCode?: string;
  name: string;
  taxId?: string;
  branchCode?: string;
  branchName?: string;
  address?: string;
  pndForm?: 'ภ.ง.ด.3' | 'ภ.ง.ด.53' | '';
  isVatRegistered?: boolean;
  bankAccountId?: string;
  bankName?: string;
  bankBranch?: string;
  accountType?: string;
  accountNo?: string;
  accountName?: string;
  matchesLegalName?: boolean;
  authorizationNote?: string;
  snapshottedAt: string;
}

export interface BillingAuditDoc {
  id: string;
  projectId: string;
  docNo: string; // VR-YYYYMM-XXXX | FRT-YYYYMM-XXXX
  billingLeg: 'material' | 'freight';
  materialTrack: MaterialTrack;
  supplier: string; // ร้านค้า / โรงโม่ / ผู้รับจ้างขนส่ง
  invoiceNo: string;
  billingPeriod?: string; // งวดวางบิล (เช่น งวด 1/69 สำหรับค่าบรรทุก)
  billDate: string; // วันที่เอกสารคู่ค้า / วันที่ใบวางบิล
  receivedDate?: string; // วันที่รับวางบิลเข้าระบบ
  dueDate: string; // วันที่ครบกำหนดจ่าย
  hasVat: boolean;
  whtRate: 0 | 1 | 3;
  useActualScaleWeight?: boolean; // สำหรับขาค่าบรรทุก FRT-... เมื่อน้ำหนักขาด
  vendorTotal: number;
  totalPreVat: number;
  vatAmount: number;
  whtAmount: number;
  totalNet: number;
  diffAmount: number;
  deliveryOrderIds: string[];
  status: BillingAuditStatus;
  rrNo: string; // เลขที่เอกสาร RR จากโปรแกรมบัญชี Express
  rrDate?: string; // วันที่เอกสาร RR จาก Express
  rrAttachmentDataUrl?: string; // ไฟล์แนบใบ RR (Express)
  rrAttachmentName?: string;
  paidDate: string; // วันที่จ่ายเงินจริง (กรอกตอนการเงินจ่ายเงิน)
  scheduledPayDate?: string; // วันที่นัดจ่ายใหม่กรณีเลื่อนจ่าย (ไม่แก้ทับ dueDate เดิม)
  deferReason?: string; // เหตุผลที่เลื่อนจ่าย
  deferCount?: number; // จำนวนครั้งที่เลื่อนจ่าย
  paymentMethod?: BillingPaymentMethod; // วิธีจ่าย: โอนเงิน / เช็ค / ตั๋วอาวัล (Aval)
  instrumentNo?: string; // เลขที่ตั๋วอาวัล / เลขที่เช็ค
  instrumentDueDate?: string; // วันครบกำหนดตั๋วอาวัล / เช็ค
  poAuditOverrideNote?: string; // เหตุผลยืนยันกรณีรับเกิน/ราคาเกิน PO
  revisionNote?: string; // เหตุผลที่ผู้ตรวจแจ้งแก้ไข / ตีกลับ
  revisionRequestedAt?: string;
  revisionRequestedBy?: string;
  verifiedAt?: string;
  verifiedBy?: string;
  attachmentDataUrl?: string;
  attachmentName?: string;
  paymentAttachmentDataUrl?: string;
  paymentAttachmentName?: string;
  partnerSnapshot?: PaymentPartnerSnapshot; // Snapshot ข้อมูลภาษีและบัญชี ณ วันจ่ายเงิน (Immutable Historical Snapshot)
  notes: string;
  createdAt: string;
  version: number;
}

export interface ContractorDeductionDoc {
  id: string;
  projectId: string;
  docNo: string; // DED-YYYYMM-XXXX
  materialTrack: MaterialTrack | 'mixed';
  contractor: string;
  deductPeriod: string;
  deductDate: string;
  agreedTotal: number;
  calculatedTotal: number;
  diffAmount: number;
  deductionItems?: ContractorDeductionItem[];
  deliveryOrderIds: string[];
  materialIssueIds?: string[]; // สำหรับหักบางส่วนของบิล MULTI วัสดุทั่วไป
  status: ContractorDeductStatus;
  createdByRole?: UserRole;
  verifiedBy?: string;
  verifiedAt?: string;
  revisionNote?: string;
  attachmentDataUrl?: string;
  attachmentName?: string;
  notes: string;
  preIpcDeductPeriod?: string; // งวด/สถานะเดิมก่อนถูกดึงไปปิดยอดใน IPC (ใช้กู้คืนเมื่อยกเลิก IPC)
  settledByIpcNo?: string; // เลขที่ IPC ที่นำใบ DED นี้ไปหักปิดยอดแล้ว (กันดึงซ้ำ)
  settledAt?: string; // วันที่ปิดยอดหักใน IPC
  targetPayeeName?: string; // ผู้รับเงินเฉพาะรายภายใต้ผู้รับเหมาหลักที่จะถูกหัก (ถ้าไม่ระบุ = หักได้ทุกงวดในสัญญา)
  targetPayeeTaxId?: string; // เลขประจำตัวผู้เสียภาษี 13 หลักของผู้รับเงินที่จะถูกหัก
  createdAt: string;
  version: number;
}

export interface ConcretePriceEntry {
  id: string;
  projectId: string;
  strength: string;
  productCode: string;
  unit: string;
  itemName: string;
  supplier: string;
  effectiveDate: string;
  priceExclVat: number;
  priceInclVat: number;
  createdAt: string;
}

export interface ContractorPriceEntry {
  id: string;
  projectId: string;
  strength: string;
  productCode: string;
  unit: string;
  itemName: string;
  job: string;
  effectiveDate: string;
  rateInclVat: number;
  createdAt: string;
}

export interface FreightPriceEntry {
  id: string;
  projectId: string;
  route: string; // เส้นทาง
  distanceKm: number; // ระยะทาง (กม.)
  weightBasis: FreightWeightBasis; // ฐานน้ำหนัก
  ratePerTon: number; // อัตราบาทต่อตัน
  effectiveDate: string; // วันที่เริ่มใช้ (YYYY-MM-DD)
  createdAt: string;
}

export interface StonePriceEntry {
  id: string;
  projectId: string;
  supplier: string; // โรงโม่ / ผู้ขาย
  stoneType: string; // ประเภทหิน-ทราย
  unit: string; // หน่วย (ตัน / คิว / เที่ยว)
  pricingMode: StonePricingMode; // EX_QUARRY (หน้าโม่) | INCLUDED_FREIGHT (รวมค่าบรรทุกตามเส้นทาง/จุดลง)
  routeOrDropLocation: string; // เส้นทาง / จุดลง (บังคับเมื่อ INCLUDED_FREIGHT)
  effectiveDate: string; // วันที่เริ่มใช้ราคา (YYYY-MM-DD)
  priceExclVat: number; // ราคาก่อน VAT
  priceInclVat: number; // ราคารวม VAT 7%
  createdAt: string;
}

export type ManualExpenseCategory =
  | 'LABOR'
  | 'FUEL'
  | 'EQUIPMENT_RENT'
  | 'SITE_UTILITY'
  | 'SUBCONTRACT'
  | 'PETTY_CASH'
  | 'OTHER';

export interface MonthlyExpenseEntry {
  id: string;
  projectId: string;
  expenseDate: string; // YYYY-MM-DD
  category: ManualExpenseCategory;
  description: string;
  payee: string; // ผู้รับเงิน / ร้านค้า / ผู้รับเหมา
  refDocNo: string; // เลขที่บิล / ใบเสร็จ / ใบสำคัญจ่าย
  hasVat: boolean;
  amountExclVat: number;
  vatAmount: number;
  whtRate: 0 | 1 | 3 | 5;
  whtAmount: number;
  amountNet: number; // รวม VAT ก่อนหัก WHT
  payableNet: number; // ยอดจ่ายจริงหลังหัก WHT (amountNet - whtAmount)
  paymentStatus: 'จ่ายแล้ว' | 'ค้างจ่าย';
  paidDate: string; // YYYY-MM-DD
  dueDate?: string; // วันครบกำหนดจ่ายเดิม (ถ้าว่างใช้ expenseDate)
  scheduledPayDate?: string; // วันที่นัดจ่ายใหม่กรณีเลื่อนจ่าย
  deferReason?: string;
  deferCount?: number;
  attachmentDataUrl?: string;
  attachmentName?: string;
  notes: string;
  createdAt: string;
}

export type PartnerRole = 'SUPPLIER' | 'TRANSPORTER' | 'CONTRACTOR';
export type PartnerScope = 'GLOBAL' | 'PROJECT';
export type PartnerTaxEntityType = 'INDIVIDUAL' | 'ORDINARY_PARTNERSHIP' | 'JURISTIC';

export interface PartnerBankAccount {
  id: string;
  bankName: string;
  bankBranch?: string;
  accountType?: string; // ประเภทบัญชี เช่น ออมทรัพย์ / กระแสรายวัน (ไม่บังคับ)
  accountNo: string;
  accountName: string;
  promptPayId?: string;
  isPrimary: boolean;
  matchesLegalName: boolean;
  authorizationNote?: string;
  isActive: boolean;
}

export interface PartnerProjectOverride {
  creditDays?: number;
  isActive?: boolean;
  notes?: string;
}

export interface PartnerMasterEntry {
  id: string;
  projectId?: string; // รองรับ Global Master (scope === 'GLOBAL') หรือผูกโครงการชั่วคราว (SITE_QUICK)
  scope?: PartnerScope;
  originProjectId?: string;
  linkedCompanyId?: string; // เชื่อมโยงกรณีบริษัทแม่/บริษัทในเครือเป็นผู้ขายหรือผู้รับจ้างร่วม
  name: string;
  vendorCode?: string; // รหัสคู่ค้าในโปรแกรมบัญชี Express
  roles: PartnerRole[];
  creditDays?: number;
  taxEntityType?: PartnerTaxEntityType; // INDIVIDUAL / ORDINARY_PARTNERSHIP (ภ.ง.ด.3) | JURISTIC (ภ.ง.ด.53)
  taxId?: string; // เลขประจำตัวผู้เสียภาษี 13 หลัก (สำหรับสัญญา / 50 ทวิ / ภ.พ.20)
  branchCode?: string; // รหัสสาขา 5 หลัก (เช่น 00000 สำนักงานใหญ่)
  branchName?: string; // ชื่อสาขา (เช่น สำนักงานใหญ่ / สาขานางรอง)
  isVatRegistered?: boolean; // สถานะจดทะเบียนภาษีมูลค่าเพิ่ม (ภ.พ.20)
  defaultWhtRate?: 0 | 1 | 3 | 5; // อัตราภาษีหัก ณ ที่จ่ายเริ่มต้น
  address?: string; // ที่อยู่คู่ค้า / ผู้รับเหมา (สำหรับสัญญา / 50 ทวิ / ใบกำกับภาษี)
  contactPerson?: string;
  phone?: string;
  email?: string;
  bankAccounts?: PartnerBankAccount[]; // บัญชีธนาคารรับเงิน (จำกัดสิทธิ์แก้ไขเฉพาะ Admin)
  taxDocAttachmentDataUrl?: string; // เอกสารยืนยันภาษี (ภ.พ.20 / บัตรประชาชน)
  taxDocAttachmentName?: string;
  bankBookAttachmentDataUrl?: string; // หน้าสมุดบัญชีธนาคาร (Bookbank / หนังสือมอบอำนาจ)
  bankBookAttachmentName?: string;
  bankUpdatedAt?: string;
  bankUpdatedBy?: string;
  projectOverrides?: Record<string, PartnerProjectOverride>; // ค่าปรับเฉพาะโครงการ (เช่น เครดิต/เปิดปิดใช้)
  isActive: boolean;
  source?: 'MASTER' | 'SITE_QUICK';
  createdAt: string;
  updatedAt?: string;
}


export type SubcontractCategory = 'construction' | 'transport';
export type SubcontractVatMode = 'INCL_VAT' | 'NO_VAT';
export type SubcontractStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'REVISION_REQUIRED'
  | 'ACTIVE'
  | 'CLOSED';

export interface SubcontractBoqLine {
  id: string;
  boqItemId?: string; // ผูกแผน BOQ โครงการ (ไม่บังคับ)
  itemCode: string;
  description: string;
  unit: string;
  contractQty: number;
  unitPrice: number; // ราคาต่อหน่วยตามสัญญา (รวมหรือไม่มี VAT ตาม vatMode ของสัญญา)
}

export interface SubcontractAuthorizedPayee {
  id: string;
  payeeName: string;
  payeeTaxId: string; // เลขประจำตัวผู้เสียภาษี 13 หลัก (50 ทวิ)
  payeeAddress?: string;
  relationshipNote?: string; // เช่น ผู้รับจ้างหลักตามสัญญา / หัวหน้าชุดงาน / ผู้รับมอบอำนาจรับเงิน
  isPrimary?: boolean;
  isActive: boolean;
}

export type SubcontractDeductionCategory = 'reserve' | 'advance' | 'other';

export interface ContractorDeductionItem {
  id: string;
  category: SubcontractDeductionCategory;
  description: string;
  contractClause?: string;
  amount: number;
}

export interface SubcontractDeductionRule {
  id: string;
  category: SubcontractDeductionCategory;
  description: string;
  contractClause?: string;
}

export interface SubcontractEntry {
  id: string;
  projectId: string;
  contractNo: string; // เช่น SUB-202611-0001 หรือ CON-24-01
  contractDate: string; // YYYY-MM-DD
  contractor: string; // ชื่อผู้รับเหมาหลัก (คู่สัญญา · เชื่อม PartnerMaster)
  authorizedPayees?: SubcontractAuthorizedPayee[]; // รายชื่อผู้รับเงินที่เชื่อมโยงภายใต้ผู้รับเหมาหลักตามสัญญา
  category: SubcontractCategory; // construction = WHT 3% + ประกัน 5% | transport = WHT 1%
  vatMode: SubcontractVatMode; // INCL_VAT | NO_VAT
  title: string; // ชื่องาน / ขอบเขตสัญญาโดยย่อ
  kmRange: string; // ช่วง กม. / พื้นที่งาน
  retentionRatePct: number; // ค่าเริ่มต้น 5 สำหรับ construction, 0 สำหรับ transport
  advancePct?: number; // % เงินเบิกล่วงหน้า (ถ้ามี เช่น 10)
  deductionRules?: SubcontractDeductionRule[];
  creditDays?: number; // เครดิตวันจ่ายหลังวางบิล
  workStartDate?: string; // YYYY-MM-DD วันเริ่มปฏิบัติงานตามสัญญา
  workEndDate?: string; // YYYY-MM-DD วันกำหนดแล้วเสร็จตามสัญญา
  penaltyRatePct?: number; // ค่าปรับส่งมอบล่าช้า (% ต่อวัน เช่น 0.1)
  warrantyMonths?: number; // ระยะเวลารับประกันความชำรุดบกพร่อง (เดือน)
  contractorSignatory?: string; // ชื่อผู้มีอำนาจลงนามฝ่ายผู้รับจ้าง
  status: SubcontractStatus;
  lines: SubcontractBoqLine[];
  notes: string;
  attachmentDataUrl?: string;
  attachmentName?: string;
  createdByRole?: UserRole;
  submittedAt?: string;
  officeReviewedBy?: string;
  officeReviewedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  revisionNote?: string;
  revisionRequestedBy?: string;
  revisionRequestedAt?: string;
  revisionTargetRole?: 'office' | 'site';
  isUrgent?: boolean;
  createdAt: string;
  updatedAt?: string;
  version: number;
}

export type SiteInspectionStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'REVISION_REQUIRED'
  | 'DEFECT'
  | 'APPROVED'
  | 'CLAIMED_IPC';

export interface SiteInspectionChecklistItem {
  id: string;
  label: string;
  passed: boolean;
}

export interface SiteInspectionLine {
  id: string;
  subcontractLineId: string;
  itemCode: string;
  description: string;
  unit: string;
  acceptedQty: number;
}

export interface SiteInspectionPhoto {
  id: string;
  dataUrl: string;
  fileName: string;
  caption?: string;
  uploadedAt?: string;
  uploadedByRole?: UserRole;
  isRetroactive?: boolean;
}

export interface SiteInspectionEntry {
  id: string;
  projectId: string;
  inspectionNo: string; // INSP-YYYYMM-XXXX
  inspectionDate: string; // YYYY-MM-DD
  subcontractId: string;
  contractNo: string;
  contractor: string;
  kmRange: string;
  inspectorName: string;
  status: SiteInspectionStatus;
  checklist: SiteInspectionChecklistItem[];
  lines: SiteInspectionLine[];
  engineeringDocDataUrl?: string; // เอกสารวิศวะ / ผลเทส (รูปสแกน)
  engineeringDocName?: string;
  engineeringDocUploadedAt?: string;
  engineeringDocUploadedByRole?: UserRole;
  engineeringDocIsRetroactive?: boolean;
  sitePhotos?: SiteInspectionPhoto[]; // ภาพถ่ายหน้างาน (แนะนำ 4-6 ภาพ สูงสุด 6 ภาพ)
  defectNote?: string;
  revisionNote?: string;
  revisionRequestedAt?: string;
  revisionRequestedBy?: string;
  attachmentRequestNote?: string; // คำขอแนบเอกสารวิศวะ/ภาพถ่ายเพิ่มเติม (ไม่ตีกลับทั้งใบ)
  attachmentRequestedAt?: string;
  attachmentRequestedBy?: string;
  attachmentRequestResolvedAt?: string;
  createdByRole?: UserRole;
  officeReviewedBy?: string;
  officeReviewedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  claimedIpcNo?: string; // ผูกเลขที่ใบเบิกงวด (Phase 3)
  notes: string;
  createdAt: string;
  updatedAt?: string;
  version: number;
}

export type IpcPaymentStatus = 'DRAFT' | 'REVISION_REQUIRED' | 'APPROVED' | 'PAID';

export interface IpcWorkLine {
  id: string;
  subcontractLineId: string;
  siteInspectionId?: string;
  inspectionNo?: string;
  itemCode: string;
  description: string;
  unit: string;
  acceptedQty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface IpcDeductPullItem {
  deductDocId: string;
  docNo: string;
  deductPeriod: string;
  deductDate: string;
  amountInclVat: number;
}

export interface IpcRetentionClaimItem {
  retentionEntryId: string;
  retentionNo: string;
  sourceIpcNo: string;
  payeeName: string;
  payeeTaxId: string;
  claimAmount: number;
}

export interface IpcContractDeductionItem {
  id: string;
  contractRuleId?: string;
  sourceDedDocId?: string;
  sourceDedDocNo?: string;
  category: SubcontractDeductionCategory;
  description: string;
  contractClause?: string;
  amount: number;
}

export interface IpcPaymentDoc {
  id: string;
  projectId: string;
  subcontractId: string;
  contractNo: string;
  contractor: string;
  payeeName: string;
  payeeTaxId: string;
  payeeAddress?: string;
  docNo: string; // IPC-YYYYMM-XXXX
  ipcPeriod: string;
  ipcDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  scheduledPayDate?: string;
  deferReason?: string;
  deferCount?: number;
  category: SubcontractCategory;
  vatMode: SubcontractVatMode;
  inspectionIds: string[];
  workLines: IpcWorkLine[];
  workTotal: number; // 1.1 รวมค่างานงวดใหม่ (ตาม vatMode ของสัญญา)
  workExclVat: number; // 1.1 มูลค่าก่อน VAT
  workVat: number; // 1.1 VAT (เฉพาะ INCL_VAT)
  retentionRatePct: number;
  retentionWithheld: number; // หักเงินประกันผลงานเฉพาะ 1.1 (ก่อน VAT)
  retentionClaims: IpcRetentionClaimItem[];
  retentionClaimAmount: number; // 1.2 ขอเบิกคืนเงินประกันสะสม
  contractDeductionItems?: IpcContractDeductionItem[];
  deductContractReserve: number; // 2.1 หักสำรอง/ค่าปรับตามสัญญา
  deductAdvance: number; // 2.1 หักคืนเงินเบิกล่วงหน้า (Advance)
  deductOther: number; // 2.1 หักอื่นๆ (ค่าไฟ/ซ่อมแซม/ค่าปรับ)
  pulledDeductions: IpcDeductPullItem[]; // 2.2 ดึงใบหักวัสดุ DED-...
  deductMaterialTotal: number; // 2.2 รวมยอดหักวัสดุ DED
  whtRate: 1 | 3;
  whtAmount: number;
  netPayable: number;
  excessDeduction: number;
  isFinalPeriod: boolean;
  status: IpcPaymentStatus;
  isPrintVerified: boolean;
  verifiedPrintAt?: string;
  verifiedPrintBy?: string;
  revisionNote?: string;
  revisionRequestedAt?: string;
  revisionRequestedBy?: string;
  paidDate?: string;
  rrNo?: string;
  paymentMethod?: BillingPaymentMethod;
  paymentAttachmentDataUrl?: string;
  paymentAttachmentName?: string;
  partnerSnapshot?: PaymentPartnerSnapshot; // Snapshot ข้อมูลผู้รับเงิน 50 ทวิ และบัญชีรับโอน ณ วันจ่าย
  notes: string;
  createdAt: string;
  updatedAt?: string;
  version: number;
}

export type RetentionLedgerStatus = 'HELD' | 'PARTIAL' | 'RELEASED';

export interface RetentionReleaseRecord {
  ipcDocId: string;
  ipcNo: string;
  releaseDate: string;
  amount: number;
}

export interface RetentionLedgerEntry {
  id: string;
  projectId: string;
  retentionNo: string; // RET-YYYYMM-XXXX
  subcontractId: string;
  contractNo: string;
  contractor: string;
  payeeName: string;
  payeeTaxId: string;
  ipcDocId: string;
  ipcNo: string;
  ipcPeriod: string;
  retainedDate: string;
  retainedAmount: number;
  releasedAmount: number;
  status: RetentionLedgerStatus;
  releaseHistory?: RetentionReleaseRecord[];
}

export type DriveFolderStructure = 'PROJECT_MONTH_TYPE' | 'PROJECT_TYPE' | 'FLAT_BY_TYPE';

export interface AppSettings {
  id: string;
  driveRootFolderId: string;
  driveFolderStructure: DriveFolderStructure;
  driveAutoRenameOnEdit: boolean;
  driveFolderCache?: Record<string, string>;
  updatedAt?: string;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  mustChangePassword?: boolean;
  emailConfirmedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface DriveAttachmentMeta {
  id: string;
  projectId: string;
  docKind: string;
  docId: string;
  docNo: string;
  docDate: string;
  driveFileId: string;
  driveFolderId: string;
  driveFolderPath: string;
  fileName: string;
  mimeType?: string;
  fileSizeBytes?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProjectWorkspaceData {
  projects: Project[];
  boqItems: BoqItem[];
  purchaseRequisitions?: PurchaseRequisition[];
  purchaseOrders: PurchaseOrder[];
  deliveryOrders: DeliveryOrder[];
  materialIssues: MaterialIssueRecord[];
  billingDocs: BillingAuditDoc[];
  deductionDocs: ContractorDeductionDoc[];
  concretePrices: ConcretePriceEntry[];
  contractorPrices: ContractorPriceEntry[];
  freightPrices: FreightPriceEntry[];
  stonePrices: StonePriceEntry[];
  manualExpenses?: MonthlyExpenseEntry[];
  companies?: CompanyProfile[];
  partners?: PartnerMasterEntry[];
  subcontracts?: SubcontractEntry[];
  siteInspections?: SiteInspectionEntry[];
  ipcDocs?: IpcPaymentDoc[];
  retentionEntries?: RetentionLedgerEntry[];
  appSettings?: AppSettings;
}
