/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Tank {
  IDถัง: string;
  "ชื่อคลัง/ถังเก็บ": string;
  ประเภทวัสดุ: string;
  ความจุสูงสุด: number;
  ปริมาณคงเหลือปัจจุบัน: number;
  เกณฑ์แจ้งเตือนต่ำวิกฤต: number;
  ราคาน้ำมันอ้างอิง: number;
  หน่วยนับ: string;
}

export interface Vehicle {
  IDรถ: string;
  "ทะเบียน/รหัสเครื่องจักร": string;
  ยี่ห้อ?: string;
  ประเภทรถ?: string;
  currentProject?: string; // ไซต์งาน/สถานที่ประจำการปัจจุบัน (ซิงค์จากระบบแจ้งย้าย)
  currentDriver?: string; // ผู้ดูแล/คนขับรับผิดชอบปัจจุบัน
  currentOdometer?: number; // เลขไมล์ล่าสุด
  status?: "พร้อมใช้งาน" | "กำลังปฏิบัติงาน" | "อยู่ระหว่างย้ายไซต์" | "กำลังซ่อมแซม" | "รอตรวจสอบ";
  lastRelocatedAt?: string;
  lastRepairedAt?: string;
}

export interface Driver {
  IDพนักงาน: string;
  ชื่อพนักงานขับรถ: string;
}

export interface Project {
  "ชื่อโครงการ/ไซต์งาน": string;
  สถานะ?: "กำลังดำเนินการ" | "ปิดโครงการแล้ว" | string;
  รหัสโครงการ?: string;
  sourceId?: string;
  companyCode?: string;
  companyName?: string;
}

export interface Merchant {
  IDผู้ค้า: string;
  "ชื่อร้านค้า/ผู้ให้บริการ": string;
  ชื่อบัญชี?: string;
  ชื่อบริษัท_ร้านค้า?: string;
  หมายเหตุ?: string;
  ชื่อใช้ออก_WHT?: string;
  ธนาคาร?: string;
  ค่าธรรมเนียม?: string;
  สาขา?: string;
  เลขบัญชี?: string;
  ประเภทบัญชี?: string;
  ข้อมูลติดต่อ?: string;
}

export interface User {
  Username: string;
  Password?: string;
  Name: string;
  Role: "ผู้ดูแลระบบสูงสุด" | "ผู้ตรวจสอบ" | "ผู้บันทึกข้อมูล";
  status?: "active" | "inactive";
  email?: string;
  phone?: string;
  lastLogin?: string;
  createdAt?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export type AuditActionType =
  | "LOGIN"
  | "LOGOUT"
  | "CREATE"
  | "UPDATE"
  | "DELETE"
  | "STATUS_CHANGE"
  | "APPROVE"
  | "REJECT"
  | "BACKUP"
  | "RESTORE"
  | "EXPORT";

export type AuditCategoryType =
  | "AUTH"
  | "USER"
  | "FUEL"
  | "TANK"
  | "VEHICLE"
  | "REPAIR"
  | "PARTS"
  | "RELOCATION"
  | "MASTER"
  | "SYSTEM";

export interface AuditLogItem {
  id: string; // e.g. "LOG-20260907-001"
  timestamp: string; // YYYY-MM-DD HH:mm:ss
  user: string; // Username or Full Name
  role?: string; // Role of user at the time
  action: AuditActionType;
  category: AuditCategoryType;
  target: string; // Target record or entity, e.g. "ผู้ใช้ anucha.k", "ใบรับน้ำมัน REC-2026-001"
  details: string; // Detailed description of the operation
  ipOrDevice?: string;
}

export interface Receipt {
  IDรายการ: string;
  วันที่รับเข้า: string;
  ร้านค้า: string;
  "ชื่อสินค้า (คลัง)": string;
  ประเภทวัสดุ: string;
  ราคา: number;
  หน่วยนับ: string;
  จำนวนที่ซื้อ: number;
  ต้นทุนอื่นๆ: number;
  มูลค่ารวม: number;
  หมายเหตุ: string;
  โครงการ: string;
  "เลขที่ใบสั่งชื้อ (PO)": string;
  เลขที่ใบส่งสินค้า: string;
  สถานที่ส่ง: string;
  วันที่ครบกำหนดจ่าย: string;
  วันที่จ่าย: string;
  ผู้บันทึก: string;
  ผู้ตรวจสอบ: string;
  สถานะ: "อนุมัติแล้ว" | "รอตรวจสอบ" | "ไม่อนุมัติ";
  เอกสารแนบ?: string[];
  ลายเซ็น?: string;
  ลายเซ็นผู้ส่งสินค้า?: string;
  createdBy?: string;
  createdAt?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface Disbursement {
  IDรายการ: string;
  วันที่: string;
  "ชื่อสินค้า (คลัง)": string;
  ราคา: number;
  หน่วยนับ: string;
  จำนวนที่จ่าย: number;
  มูลค่ารวม: number;
  หมายเหตุ: string;
  โครงการ: string;
  "ผู้เบิก/คนขับ": string;
  ทะเบียน: string;
  "เลขไมล์/ชั่วโมงการทำงาน"?: string | number;
  เลขไมล์?: string | number;
  ผู้บันทึก: string;
  ผู้ตรวจสอบ: string;
  สถานะ: "อนุมัติแล้ว" | "รอตรวจสอบ" | "ไม่อนุมัติ";
  เอกสารแนบ?: string[];
  ลายเซ็น?: string;
  ลายเซ็นผู้เบิก?: string;
  createdBy?: string;
  createdAt?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export type MasterDataType = "tanks" | "vehicles" | "drivers" | "projects" | "merchants" | "users" | "mechanics" | "spareparts";
export type TabType = "dashboard" | "reports" | "receipts" | "disbursements" | "relocation" | "repair" | "parts" | "inventory" | "masterdata" | "settings" | "history";

export type RelocationStatus = "รอส่งมอบ" | "อยู่ระหว่างเคลื่อนย้าย" | "ยืนยันรับมอบแล้ว" | "ยกเลิก";

export interface RelocationRequest {
  id: string; // e.g. REL-2026-001
  relocationNo: string;
  requestDate: string; // YYYY-MM-DD HH:mm
  vehiclePlate: string;
  vehicleType?: string;
  vehicleBrand?: string;
  fromProject: string; // ไซต์งาน/แผนกต้นทาง
  toProject: string; // ไซต์งาน/แผนกปลายทาง
  fromDriver: string; // ผู้ดูแล/คนขับเดิม
  toDriver: string; // ผู้ดูแล/คนขับใหม่
  reason: string; // สาเหตุการย้าย
  odometerAtMove: number; // เลขไมล์ ณ วันส่งมอบ
  status: RelocationStatus;
  transportMethod?: string; // e.g. "ขับเคลื่อนย้ายเอง", "ขนส่งด้วยเทรลเลอร์/โลว์เบด", "รถยก"
  transportCost?: number;
  dispatchDate?: string;
  senderName: string;
  senderSignature?: string;
  receivedDate?: string;
  receiverName?: string;
  receiverSignature?: string;
  inspectionNotes?: string;
  photos?: string[];
  createdAt: string;
  createdBy: string;
  updatedAt?: string;
  updatedBy?: string;
}

export type RepairStatus = "รอตรวจสอบ" | "อนุมัติแล้ว" | "กำลังซ่อม" | "รออะไหล่" | "เสร็จสิ้น" | "ยกเลิก";
export type WorkOrderStatus = RepairStatus;
export type RepairPriority = "ปกติ" | "ด่วน" | "ฉุกเฉิน" | "ฉุกเฉิน (Breakdown)";
export type RepairCategory =
  | "ระบบเครื่องยนต์"
  | "ระบบเบรก"
  | "ระบบส่งกำลัง/เกียร์"
  | "ระบบช่วงล่าง/พวงมาลัย"
  | "ระบบไฟฟ้า/แบตเตอรี่"
  | "ยาง/ล้อ"
  | "ระบบแอร์/ห้องโดยสาร"
  | "ระบบไฮดรอลิก"
  | "ตัวถัง/สี/ไฟส่องสว่าง"
  | "เช็กระยะ/PM"
  | "อื่นๆ";
export type PartCategory = string;

export interface UsedPartItem {
  partId: string;
  partCode: string;
  partName: string;
  category?: string;
  warehouse?: string; // e.g. คลังกลาง (HQ) หรือ คลังไซต์งาน
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
}

export interface RepairTicket {
  id: string; // e.g. REP-2026-001
  ticketNo: string;
  requestDate: string; // YYYY-MM-DD HH:mm
  vehicleId?: string;
  vehiclePlate: string;
  driverName: string;
  currentMileage: number;
  project: string;
  location?: string;
  gpsCoords?: string;
  category: RepairCategory;
  repairType?: string;
  symptomDescription: string;
  urgency: RepairPriority;
  photos?: string[];
  repairPhotosAfter?: string[];
  status: RepairStatus;

  // Approval & Work Order Info
  approvedBy?: string;
  approvedAt?: string;
  workOrderNo?: string; // e.g. WO-2026-001
  assignedMechanic?: string;
  isExternalService?: boolean;
  externalVendorName?: string;
  targetCompletionDate?: string;
  estimatedCost?: number;

  // Repair execution & Parts
  usedParts?: UsedPartItem[];
  partsCost?: number;
  laborCost?: number;
  externalServiceCost?: number;
  otherCost?: number;
  totalCost?: number;
  repairActionTaken?: string;

  // Completion & Inspection
  completedDate?: string;
  completionOdometer?: number;
  mechanicNotes?: string;
  technicianSignature?: string;
  inspectorSignature?: string;
  closedBy?: string;
  closedAt?: string;

  // Budget Approval & Cross-System Procurement / Billing Linkage
  budgetApprovalStatus?: "PENDING_BUDGET" | "APPROVED_BUDGET" | "REJECTED_BUDGET";
  budgetApprovalLevel?: "SITE_MANAGER" | "EXECUTIVE_ADMIN";
  budgetApprovedBy?: string;
  budgetApprovedAt?: string;
  budgetRejectedReason?: string;
  linkedPrIds?: string[];
  linkedPrNos?: string[];
  externalPoNo?: string;
  externalBillingPaidDate?: string;

  // Notification Status
  lineNotified?: boolean;

  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface SparePart {
  id: string; // e.g. PRT-001
  partCode: string; // e.g. FLT-OIL-01
  name: string; // e.g. ไส้กรองน้ำมันเครื่อง Isuzu D-Max
  category: string; // e.g. ไส้กรอง, น้ำมันหล่อลื่น & ของเหลว, ระบบเบรก, ยางและล้อ, แบตเตอรี่ & ระบบไฟ, ระบบช่วงล่าง, เครื่องยนต์, ทั่วไป
  warehouse?: string; // e.g. คลังกลาง (HQ), ไซต์งานบุรีรัมย์, ไซต์งานโครงการ A
  unit: string; // e.g. ลูก, ลิตร, ชุด, เส้น, ชิ้น, อัน
  currentStock: number;
  minStock: number;
  costPrice: number;
  standardPrice: number;
  locationBin?: string; // e.g. แร็ค A ชั้น 2
  supplierMerchant?: string;
  compatibleVehicles?: string; // e.g. Isuzu D-Max, Hino 500
  notes?: string;
  photoUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type PartTransactionType = "IN" | "OUT" | "TRANSFER" | "ADJUST";

export interface PartTransaction {
  id: string; // e.g. TX-PRT-001
  date: string;
  partId: string;
  partCode: string;
  partName: string;
  type: PartTransactionType; // IN = รับเข้า, OUT = เบิกใช้ในงานซ่อม, TRANSFER = ย้ายระหว่างคลัง, ADJUST = ปรับยอด
  warehouse?: string; // คลังต้นทาง/คลังที่ทำรายการ
  toWarehouse?: string; // คลังปลายทาง (กรณีย้ายสต็อก)
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
  referenceNo?: string; // e.g. WO-2026-001 or PO-001
  poNo?: string; // เลขที่ใบสั่งซื้อ (PO) เมื่อรับเข้าจากการจัดซื้อ
  linkedPrId?: string;
  linkedPrNo?: string;
  supplierMerchant?: string;
  merchantName?: string;
  vehiclePlate?: string; // ทะเบียนรถที่นำไปใส่ (สำหรับ Traceability)
  project?: string; // ไซต์งานที่นำไปใช้
  technicianName?: string; // ช่างผู้เบิก
  paidDate?: string; // ซิงค์จากระบบการเงินเมื่อจ่ายชำระบิลวางบิล (VR) แล้ว
  recordedBy: string;
  notes?: string;
  createdAt?: string;
}

export interface PMScheduleItem {
  id: string;
  vehiclePlate: string;
  taskName: string; // e.g. "เปลี่ยนถ่ายน้ำมันเครื่อง & กรอง"
  intervalKm: number; // e.g. 10000
  intervalDays: number; // e.g. 180
  lastServiceKm: number;
  lastServiceDate: string;
  nextDueKm: number;
  nextDueDate: string;
  status: "good" | "due_soon" | "overdue";
  notes?: string;
}

export interface Mechanic {
  id: string;
  name: string;
  phone?: string;
  specialty?: string;
  status: "พร้อมปฏิบัติงาน" | "กำลังปฏิบัติงาน" | "ลาพัก";
}

// -------------------------------------------------------------
// System Settings & Calculation Engine Configuration (No-Code)
// -------------------------------------------------------------

export interface FuelEfficiencyRule {
  excellentThreshold: number; // e.g. 7.0 km/L
  normalThreshold: number; // e.g. 4.0 km/L
  warningThreshold: number; // < normalThreshold is warning
}

export interface CostCalculationConfig {
  defaultPricingMethod: "FIFO" | "AVERAGE" | "REFERENCE_PRICE";
  vatPercentage: number; // e.g. 7%
  withholdingTaxPercentage: number; // e.g. 1% or 3%
  autoCalculateFifo: boolean;
  warnOnNegativeMargin: boolean;
}

export interface PMTemplateRule {
  id: string;
  taskName: string;
  intervalKm: number;
  intervalDays: number;
  dueSoonKmThreshold: number; // e.g. 1000 km
  dueSoonDaysThreshold: number; // e.g. 14 days
  enabled: boolean;
}

export interface InventoryAlertConfig {
  fuelCriticalAlertPercent: number; // e.g. 20% of tank capacity
  sparePartMinStockMultiplier: number; // e.g. 1.0x
  enableLowStockEmail: boolean;
  enableLowStockLine: boolean;
}

export interface GeneralCompanyConfig {
  companyName: string;
  companyBranch: string;
  taxId: string;
  phone: string;
  address: string;
  currencySymbol: string;
  dateFormat: string;
  fuelUnitDefault: string;
}

export interface RepairBudgetConfig {
  standardApprovalLimit: number; // วงเงินอนุมัติซ่อมระดับหัวหน้าหน้างาน/ผู้จัดการฟลีท (เกินวงเงินนี้ต้องให้ Admin อนุมัติ)
  requireExecutiveAboveLimit: boolean;
  requirePoForExternalService: boolean;
  autoSyncToProcurementBilling: boolean;
}

export interface SystemSettings {
  company: GeneralCompanyConfig;
  efficiency: FuelEfficiencyRule;
  costing: CostCalculationConfig;
  pmRules: PMTemplateRule[];
  inventoryAlerts: InventoryAlertConfig;
  repairBudget?: RepairBudgetConfig;
  updatedAt?: string;
  updatedBy?: string;
}

