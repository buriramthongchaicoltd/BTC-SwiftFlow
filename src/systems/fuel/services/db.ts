/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Tank,
  Vehicle,
  Driver,
  Project,
  Merchant,
  User,
  Receipt,
  Disbursement,
  RelocationRequest,
  RepairTicket,
  SparePart,
  PartTransaction,
  PMScheduleItem,
  Mechanic,
  UsedPartItem,
  AuditLogItem,
  SystemSettings,
  FuelEfficiencyRule,
  CostCalculationConfig,
  PMTemplateRule,
  InventoryAlertConfig,
  GeneralCompanyConfig,
} from "../types";

export interface Database {
  tanks: Tank[];
  vehicles: Vehicle[];
  drivers: Driver[];
  projects: Project[];
  merchants: Merchant[];
  users: User[];
  receipts: Receipt[];
  disbursements: Disbursement[];
  relocationRequests: RelocationRequest[];
  repairTickets: RepairTicket[];
  spareParts: SparePart[];
  partTransactions: PartTransaction[];
  pmSchedules: PMScheduleItem[];
  mechanics: Mechanic[];
  auditLogs?: AuditLogItem[];
  systemSettings?: SystemSettings;
  expenseCategories?: string[];
}

export const DEFAULT_USERS: User[] = [
  { Username: "admin", Password: "123", Name: "ผู้ดูแลระบบสูงสุด (Admin)", Role: "ผู้ดูแลระบบสูงสุด" }
];

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  company: {
    companyName: "บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด",
    companyBranch: "สำนักงานใหญ่",
    taxId: "0315548000123",
    phone: "044-611835",
    address: "จังหวัดบุรีรัมย์",
    currencySymbol: "฿",
    dateFormat: "DD/MM/YYYY",
    fuelUnitDefault: "ลิตร",
  },
  efficiency: {
    excellentThreshold: 7.0, // >= 7 km/L ถือว่าประหยัดดีเยี่ยม
    normalThreshold: 4.0, // 4.0 - 6.9 km/L ถือว่าปกติ
    warningThreshold: 4.0, // < 4.0 km/L ถือว่าสิ้นเปลืองสูง/ผิดปกติ
  },
  costing: {
    defaultPricingMethod: "FIFO",
    vatPercentage: 7.0,
    withholdingTaxPercentage: 1.0,
    autoCalculateFifo: true,
    warnOnNegativeMargin: true,
  },
  pmRules: [
    { id: "pm-1", taskName: "เปลี่ยนถ่ายน้ำมันเครื่อง & ไส้กรอง", intervalKm: 10000, intervalDays: 180, dueSoonKmThreshold: 1000, dueSoonDaysThreshold: 14, enabled: true },
    { id: "pm-2", taskName: "เปลี่ยนไส้กรองอากาศ & เช็กหม้อน้ำ", intervalKm: 20000, intervalDays: 180, dueSoonKmThreshold: 1500, dueSoonDaysThreshold: 14, enabled: true },
    { id: "pm-3", taskName: "ตรวจเช็กผ้าเบรก & จานเบรก", intervalKm: 15000, intervalDays: 90, dueSoonKmThreshold: 1000, dueSoonDaysThreshold: 14, enabled: true },
    { id: "pm-4", taskName: "สลับยาง & ตรวจเช็กศูนย์ล้อ", intervalKm: 20000, intervalDays: 120, dueSoonKmThreshold: 1500, dueSoonDaysThreshold: 14, enabled: true },
    { id: "pm-5", taskName: "ถ่ายน้ำมันไฮดรอลิก & กรองไฮดรอลิก", intervalKm: 40000, intervalDays: 365, dueSoonKmThreshold: 2000, dueSoonDaysThreshold: 30, enabled: true },
    { id: "pm-6", taskName: "ตรวจเช็กแบตเตอรี่ & ระบบไฟส่องสว่าง", intervalKm: 10000, intervalDays: 90, dueSoonKmThreshold: 1000, dueSoonDaysThreshold: 14, enabled: true },
  ],
  inventoryAlerts: {
    fuelCriticalAlertPercent: 20, // เตือนเมื่อเหลือน้อยกว่า 20%
    sparePartMinStockMultiplier: 1.0,
    enableLowStockEmail: false,
    enableLowStockLine: true,
  },
  repairBudget: {
    standardApprovalLimit: 10000,
    requireExecutiveAboveLimit: true,
    requirePoForExternalService: true,
    autoSyncToProcurementBilling: true,
  },
};

export const DEFAULT_MECHANICS: Mechanic[] = [
  { id: "MCH-DEMO-01", name: "ช่างตัวอย่าง 01", specialty: "เครื่องยนต์และระบบเชื้อเพลิง", status: "พร้อมปฏิบัติงาน" },
  { id: "MCH-DEMO-02", name: "ช่างตัวอย่าง 02", specialty: "ระบบไฟฟ้าและแบตเตอรี่", status: "พร้อมปฏิบัติงาน" },
];
export const DEFAULT_SPARE_PARTS: SparePart[] = [
  {
    id: "PRT-DEMO-01",
    partCode: "FLT-DEMO-01",
    name: "ไส้กรองน้ำมันเครื่อง (ตัวอย่าง)",
    category: "ไส้กรอง",
    warehouse: "คลังกลาง (ตัวอย่าง)",
    unit: "ชิ้น",
    currentStock: 8,
    minStock: 3,
    costPrice: 280,
    standardPrice: 350,
    locationBin: "A-01",
    supplierMerchant: "ร้านอะไหล่ตัวอย่าง",
  },
  {
    id: "PRT-DEMO-02",
    partCode: "OIL-DEMO-01",
    name: "น้ำมันเครื่อง 15W-40 (ตัวอย่าง)",
    category: "น้ำมันหล่อลื่นและของเหลว",
    warehouse: "คลังกลาง (ตัวอย่าง)",
    unit: "ลิตร",
    currentStock: 42,
    minStock: 10,
    costPrice: 115,
    standardPrice: 145,
    locationBin: "B-02",
    supplierMerchant: "ร้านอะไหล่ตัวอย่าง",
  },
];
export const DEFAULT_RELOCATIONS: RelocationRequest[] = [
  {
    id: "REL-DEMO-01",
    relocationNo: "REL-DEMO-001",
    requestDate: "2026-12-10 09:00",
    vehiclePlate: "รถขุดตัวอย่าง 01",
    vehicleType: "รถขุด",
    vehicleBrand: "CAT",
    fromProject: "โครงการตัวอย่าง A",
    toProject: "โครงการตัวอย่าง B",
    fromDriver: "ผู้ควบคุมเครื่องจักรตัวอย่าง 01",
    toDriver: "ผู้ควบคุมเครื่องจักรตัวอย่าง 02",
    reason: "ย้ายเครื่องจักรไปสนับสนุนงานอีกพื้นที่",
    odometerAtMove: 4300,
    status: "รอส่งมอบ",
    transportMethod: "ขับเคลื่อนย้ายเอง",
    senderName: "พนักงานตัวอย่าง",
    createdAt: "2026-12-10T09:00:00.000Z",
    createdBy: "ข้อมูลตัวอย่าง",
  },
];
export const DEFAULT_TANKS: Tank[] = [
  {
    IDถัง: "TANK-DEMO-DIESEL",
    "ชื่อคลัง/ถังเก็บ": "ถังน้ำมันดีเซล (ตัวอย่าง)",
    ประเภทวัสดุ: "น้ำมันดีเซล",
    ความจุสูงสุด: 10000,
    ปริมาณคงเหลือปัจจุบัน: 7600,
    เกณฑ์แจ้งเตือนต่ำวิกฤต: 1000,
    ราคาน้ำมันอ้างอิง: 32.5,
    หน่วยนับ: "ลิตร",
  },
  {
    IDถัง: "TANK-DEMO-GASOHOL",
    "ชื่อคลัง/ถังเก็บ": "ถังน้ำมันเบนซิน (ตัวอย่าง)",
    ประเภทวัสดุ: "แก๊สโซฮอล์ 95",
    ความจุสูงสุด: 5000,
    ปริมาณคงเหลือปัจจุบัน: 3200,
    เกณฑ์แจ้งเตือนต่ำวิกฤต: 500,
    ราคาน้ำมันอ้างอิง: 34.8,
    หน่วยนับ: "ลิตร",
  },
];
export const DEFAULT_VEHICLES: Vehicle[] = [
  {
    IDรถ: "VEH-DEMO-01",
    "ทะเบียน/รหัสเครื่องจักร": "รถบรรทุกตัวอย่าง 01",
    ยี่ห้อ: "Hino",
    ประเภทรถ: "รถบรรทุก",
    currentProject: "โครงการตัวอย่าง A",
    currentDriver: "พนักงานขับรถตัวอย่าง 01",
    currentOdometer: 125000,
    status: "กำลังปฏิบัติงาน",
  },
  {
    IDรถ: "VEH-DEMO-02",
    "ทะเบียน/รหัสเครื่องจักร": "รถขุดตัวอย่าง 01",
    ยี่ห้อ: "CAT",
    ประเภทรถ: "รถขุด",
    currentProject: "โครงการตัวอย่าง A",
    currentDriver: "ผู้ควบคุมเครื่องจักรตัวอย่าง 01",
    currentOdometer: 4300,
    status: "กำลังปฏิบัติงาน",
  },
];
export const DEFAULT_DRIVERS: Driver[] = [
  { IDพนักงาน: "DRV-DEMO-01", ชื่อพนักงานขับรถ: "พนักงานขับรถตัวอย่าง 01" },
  { IDพนักงาน: "DRV-DEMO-02", ชื่อพนักงานขับรถ: "ผู้ควบคุมเครื่องจักรตัวอย่าง 01" },
];
export const DEFAULT_PROJECTS: Project[] = [
  { "ชื่อโครงการ/ไซต์งาน": "โครงการตัวอย่าง A", สถานะ: "กำลังดำเนินการ" },
  { "ชื่อโครงการ/ไซต์งาน": "โครงการตัวอย่าง B", สถานะ: "กำลังดำเนินการ" },
];
export const DEFAULT_MERCHANTS: Merchant[] = [
  {
    IDผู้ค้า: "MRC-DEMO-01",
    "ชื่อร้านค้า/ผู้ให้บริการ": "ผู้จำหน่ายน้ำมันตัวอย่าง",
    ชื่อบัญชี: "ผู้จำหน่ายน้ำมันตัวอย่าง",
    หมายเหตุ: "ข้อมูลสำหรับทดลอง Workflow เท่านั้น",
  },
  {
    IDผู้ค้า: "MRC-DEMO-02",
    "ชื่อร้านค้า/ผู้ให้บริการ": "ร้านอะไหล่ตัวอย่าง",
    ชื่อบัญชี: "ร้านอะไหล่ตัวอย่าง",
    หมายเหตุ: "ข้อมูลสำหรับทดลอง Workflow เท่านั้น",
  },
];
export const DEFAULT_RECEIPTS: Receipt[] = [
  {
    IDรายการ: "REC-DEMO-001",
    วันที่รับเข้า: "2026-12-08",
    ร้านค้า: "ผู้จำหน่ายน้ำมันตัวอย่าง",
    "ชื่อสินค้า (คลัง)": "ถังน้ำมันดีเซล (ตัวอย่าง)",
    ประเภทวัสดุ: "น้ำมันดีเซล",
    ราคา: 32.5,
    หน่วยนับ: "ลิตร",
    จำนวนที่ซื้อ: 1500,
    ต้นทุนอื่นๆ: 0,
    มูลค่ารวม: 48750,
    หมายเหตุ: "ข้อมูลตัวอย่าง: รับน้ำมันเข้าคลัง",
    โครงการ: "โครงการตัวอย่าง A",
    "เลขที่ใบสั่งชื้อ (PO)": "PO-DEMO-001",
    เลขที่ใบส่งสินค้า: "DN-DEMO-001",
    สถานที่ส่ง: "คลังกลาง (ตัวอย่าง)",
    วันที่ครบกำหนดจ่าย: "2026-12-20",
    วันที่จ่าย: "",
    ผู้บันทึก: "พนักงานตัวอย่าง",
    ผู้ตรวจสอบ: "ผู้ตรวจสอบตัวอย่าง",
    สถานะ: "อนุมัติแล้ว",
  },
  {
    IDรายการ: "REC-DEMO-002",
    วันที่รับเข้า: "2026-12-11",
    ร้านค้า: "ร้านอะไหล่ตัวอย่าง",
    "ชื่อสินค้า (คลัง)": "ไส้กรองน้ำมันเครื่อง (ตัวอย่าง)",
    ประเภทวัสดุ: "อะไหล่",
    ราคา: 280,
    หน่วยนับ: "ชิ้น",
    จำนวนที่ซื้อ: 5,
    ต้นทุนอื่นๆ: 0,
    มูลค่ารวม: 1400,
    หมายเหตุ: "ข้อมูลตัวอย่าง: รอตรวจรับ",
    โครงการ: "โครงการตัวอย่าง A",
    "เลขที่ใบสั่งชื้อ (PO)": "PO-DEMO-002",
    เลขที่ใบส่งสินค้า: "DN-DEMO-002",
    สถานที่ส่ง: "คลังกลาง (ตัวอย่าง)",
    วันที่ครบกำหนดจ่าย: "2026-12-25",
    วันที่จ่าย: "",
    ผู้บันทึก: "พนักงานตัวอย่าง",
    ผู้ตรวจสอบ: "",
    สถานะ: "รอตรวจสอบ",
  },
];
export const DEFAULT_DISBURSEMENTS: Disbursement[] = [
  {
    IDรายการ: "DIS-DEMO-001",
    วันที่: "2026-12-09",
    "ชื่อสินค้า (คลัง)": "ถังน้ำมันดีเซล (ตัวอย่าง)",
    ราคา: 32.5,
    หน่วยนับ: "ลิตร",
    จำนวนที่จ่าย: 300,
    มูลค่ารวม: 9750,
    หมายเหตุ: "ข้อมูลตัวอย่าง: เบิกใช้ในงาน",
    โครงการ: "โครงการตัวอย่าง A",
    "ผู้เบิก/คนขับ": "พนักงานขับรถตัวอย่าง 01",
    ทะเบียน: "รถบรรทุกตัวอย่าง 01",
    "เลขไมล์/ชั่วโมงการทำงาน": 125000,
    เลขไมล์: 125000,
    ผู้บันทึก: "พนักงานตัวอย่าง",
    ผู้ตรวจสอบ: "ผู้ตรวจสอบตัวอย่าง",
    สถานะ: "อนุมัติแล้ว",
  },
  {
    IDรายการ: "DIS-DEMO-002",
    วันที่: "2026-12-12",
    "ชื่อสินค้า (คลัง)": "ถังน้ำมันดีเซล (ตัวอย่าง)",
    ราคา: 32.5,
    หน่วยนับ: "ลิตร",
    จำนวนที่จ่าย: 120,
    มูลค่ารวม: 3900,
    หมายเหตุ: "ข้อมูลตัวอย่าง: รออนุมัติเบิก",
    โครงการ: "โครงการตัวอย่าง B",
    "ผู้เบิก/คนขับ": "พนักงานขับรถตัวอย่าง 01",
    ทะเบียน: "รถบรรทุกตัวอย่าง 01",
    "เลขไมล์/ชั่วโมงการทำงาน": 125500,
    เลขไมล์: 125500,
    ผู้บันทึก: "พนักงานตัวอย่าง",
    ผู้ตรวจสอบ: "",
    สถานะ: "รอตรวจสอบ",
  },
];
export const DEFAULT_REPAIR_TICKETS: RepairTicket[] = [
  {
    id: "REP-DEMO-001",
    ticketNo: "REP-DEMO-001",
    requestDate: "2026-12-11 08:30",
    vehicleId: "VEH-DEMO-01",
    vehiclePlate: "รถบรรทุกตัวอย่าง 01",
    driverName: "พนักงานขับรถตัวอย่าง 01",
    currentMileage: 125000,
    project: "โครงการตัวอย่าง A",
    category: "ระบบเบรก",
    symptomDescription: "ตัวอย่าง: ต้องการตรวจเช็กระบบเบรกก่อนใช้งาน",
    urgency: "ด่วน",
    status: "รอตรวจสอบ",
    createdAt: "2026-12-11T08:30:00.000Z",
    createdBy: "พนักงานตัวอย่าง",
  },
];
export const DEFAULT_PART_TRANSACTIONS: PartTransaction[] = [
  {
    id: "TX-DEMO-001",
    date: "2026-12-08",
    partId: "PRT-DEMO-01",
    partCode: "FLT-DEMO-01",
    partName: "ไส้กรองน้ำมันเครื่อง (ตัวอย่าง)",
    type: "IN",
    warehouse: "คลังกลาง (ตัวอย่าง)",
    quantity: 5,
    unit: "ชิ้น",
    unitPrice: 280,
    totalPrice: 1400,
    referenceNo: "PO-DEMO-002",
    supplierMerchant: "ร้านอะไหล่ตัวอย่าง",
    recordedBy: "พนักงานตัวอย่าง",
  },
];
export const DEFAULT_PM_SCHEDULES: PMScheduleItem[] = [
  {
    id: "PM-DEMO-001",
    vehiclePlate: "รถบรรทุกตัวอย่าง 01",
    taskName: "เปลี่ยนถ่ายน้ำมันเครื่องและไส้กรอง",
    intervalKm: 10000,
    intervalDays: 180,
    lastServiceKm: 118000,
    lastServiceDate: "2026-06-01",
    nextDueKm: 128000,
    nextDueDate: "2026-12-01",
    status: "due_soon",
    notes: "กำหนดการตัวอย่าง",
  },
];

export function getDatabase(): Database {
  return {
    tanks: [...DEFAULT_TANKS],
    vehicles: [...DEFAULT_VEHICLES],
    drivers: [...DEFAULT_DRIVERS],
    projects: [...DEFAULT_PROJECTS],
    merchants: [...DEFAULT_MERCHANTS],
    users: [...DEFAULT_USERS],
    receipts: [...DEFAULT_RECEIPTS],
    disbursements: [...DEFAULT_DISBURSEMENTS],
    relocationRequests: [...DEFAULT_RELOCATIONS],
    repairTickets: [...DEFAULT_REPAIR_TICKETS],
    spareParts: [...DEFAULT_SPARE_PARTS],
    partTransactions: [...DEFAULT_PART_TRANSACTIONS],
    pmSchedules: [...DEFAULT_PM_SCHEDULES],
    mechanics: [...DEFAULT_MECHANICS],
    auditLogs: [],
    systemSettings: { ...DEFAULT_SYSTEM_SETTINGS },
  };
}

export function saveDatabase(_db: Database): void {
  // Prototype changes stay in memory and reset on page reload.
}

export function resetDatabase(): Database {
  return getDatabase();
}


// Helper to parse numbers safely with comma cleaning
export function parseNum(val: any): number {
  if (val === null || val === undefined || val === "") return 0;
  if (typeof val === "number") return isNaN(val) ? 0 : val;
  const str = String(val).replace(/,/g, "").trim();
  const num = parseFloat(str);
  return isNaN(num) ? 0 : num;
}

// Robust tank lookup helper matching ID, Name, or partial strings (e.g. TANK-02 vs ถังน้ำมัน TANK-02)
export function findTank(tanks: Tank[], nameOrId: string | undefined | null): Tank | undefined {
  if (!nameOrId || !tanks || tanks.length === 0) return undefined;
  const target = String(nameOrId).trim().toLowerCase();
  if (!target) return undefined;

  // 1. Direct exact match by ID or Name
  let found = tanks.find((t) => {
    const tName = String(t["ชื่อคลัง/ถังเก็บ"] || "").trim().toLowerCase();
    const tId = String(t.IDถัง || "").trim().toLowerCase();
    return tName === target || tId === target;
  });

  if (found) return found;

  // 2. Partial/Sub-string match
  found = tanks.find((t) => {
    const tName = String(t["ชื่อคลัง/ถังเก็บ"] || "").trim().toLowerCase();
    const tId = String(t.IDถัง || "").trim().toLowerCase();
    return (
      (tName && (tName.includes(target) || target.includes(tName))) ||
      (tId && (tId.includes(target) || target.includes(tId)))
    );
  });

  return found;
}

export function isSameTank(tank: Tank, nameOrId: string | undefined | null): boolean {
  if (!tank || !nameOrId) return false;
  return findTank([tank], nameOrId) !== undefined;
}

// Helper to handle stock balance of a Tank based on transaction states
export function recalculateTankStocks(db: Database): Database {
  if (!db || !Array.isArray(db.tanks)) return db;

  db.tanks.forEach((tank) => {
    // If tank current stock is 0 or uninitialized, calculate from approved receipts & disbursements
    let receiptsTotal = 0;
    let receiptsCount = 0;
    if (Array.isArray(db.receipts)) {
      db.receipts.forEach((r) => {
        if (r.สถานะ === "อนุมัติแล้ว" && isSameTank(tank, r["ชื่อสินค้า (คลัง)"])) {
          receiptsTotal += parseNum(r.จำนวนที่ซื้อ);
          receiptsCount++;
        }
      });
    }

    let disbursementsTotal = 0;
    let disbursementsCount = 0;
    if (Array.isArray(db.disbursements)) {
      db.disbursements.forEach((d) => {
        if (d.สถานะ === "อนุมัติแล้ว" && isSameTank(tank, d["ชื่อสินค้า (คลัง)"])) {
          disbursementsTotal += parseNum(d.จำนวนที่จ่าย);
          disbursementsCount++;
        }
      });
    }

    // If there are transactions for this tank and current balance is 0 or missing
    if ((receiptsCount > 0 || disbursementsCount > 0) && parseNum(tank.ปริมาณคงเหลือปัจจุบัน) === 0) {
      tank.ปริมาณคงเหลือปัจจุบัน = receiptsTotal - disbursementsTotal;
    } else {
      tank.ปริมาณคงเหลือปัจจุบัน = parseNum(tank.ปริมาณคงเหลือปัจจุบัน);
    }

    tank.ความจุสูงสุด = parseNum(tank.ความจุสูงสุด) || 10000;
    tank.เกณฑ์แจ้งเตือนต่ำวิกฤต = parseNum(tank.เกณฑ์แจ้งเตือนต่ำวิกฤต);
    tank.ราคาน้ำมันอ้างอิง = parseNum(tank.ราคาน้ำมันอ้างอิง);
  });

  return db;
}

// Incrementally updates tank stock upon approval or disapproval
export function adjustStockForTransaction(
  db: Database,
  type: "receipt" | "disbursement",
  tankName: string,
  qty: number,
  direction: "add" | "subtract"
): Database {
  const targetTank = findTank(db.tanks, tankName);
  if (targetTank) {
    const tankIndex = db.tanks.findIndex(
      (t) => t.IDถัง === targetTank.IDถัง && t["ชื่อคลัง/ถังเก็บ"] === targetTank["ชื่อคลัง/ถังเก็บ"]
    );
    if (tankIndex !== -1) {
      const tank = db.tanks[tankIndex];
      const change = direction === "add" ? parseNum(qty) : -parseNum(qty);
      const currentStock = parseNum(tank.ปริมาณคงเหลือปัจจุบัน);
      const nextStock = currentStock + change;
      // Allow negative stock balance if disbursements exceed receipts
      tank.ปริมาณคงเหลือปัจจุบัน = Math.min(parseNum(tank.ความจุสูงสุด) || 999999, nextStock);
      db.tanks[tankIndex] = tank;
    }
  }
  return db;
}

/**
 * Deduct spare parts stock when used in a repair work order
 * Creates PartTransaction logs for full traceability.
 */
export function deductSparePartsStock(
  db: Database,
  items: UsedPartItem[],
  workOrderNo: string,
  vehiclePlate: string,
  technicianName: string,
  recordedBy: string
): Database {
  if (!items || items.length === 0) return db;

  const updatedSpareParts = [...(db.spareParts || [])];
  const newTransactions: PartTransaction[] = [...(db.partTransactions || [])];
  const today = new Date().toISOString().split("T")[0];

  items.forEach((item) => {
    const partIdx = updatedSpareParts.findIndex((p) => p.id === item.partId || p.partCode === item.partCode);
    if (partIdx !== -1) {
      const p = { ...updatedSpareParts[partIdx] };
      const deductionQty = parseNum(item.quantity);
      p.currentStock = Math.max(0, parseNum(p.currentStock) - deductionQty);
      p.updatedAt = new Date().toISOString();
      updatedSpareParts[partIdx] = p;

      // Add to part transaction history (OUT)
      newTransactions.unshift({
        id: `TX-OUT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        date: today,
        partId: p.id,
        partCode: p.partCode,
        partName: p.name,
        type: "OUT",
        quantity: deductionQty,
        unit: p.unit,
        unitPrice: parseNum(item.unitPrice || p.costPrice),
        totalPrice: deductionQty * parseNum(item.unitPrice || p.costPrice),
        referenceNo: workOrderNo,
        vehiclePlate: vehiclePlate,
        technicianName: technicianName,
        recordedBy: recordedBy || "ระบบ",
        notes: `ตัดสต็อกอัตโนมัติจากใบสั่งซ่อม ${workOrderNo} (รถ ${vehiclePlate})`,
        createdAt: new Date().toISOString(),
      });
    }
  });

  return {
    ...db,
    spareParts: updatedSpareParts,
    partTransactions: newTransactions,
  };
}

/**
 * Rollback spare parts stock if repair ticket was cancelled or part was removed
 */
export function rollbackSparePartsStock(
  db: Database,
  itemsOrTicket: UsedPartItem[] | RepairTicket,
  workOrderNo?: string,
  recordedBy?: string
): Database {
  let items: UsedPartItem[] = [];
  let woNo = workOrderNo || "";
  let recBy = recordedBy || "ระบบ";

  if (Array.isArray(itemsOrTicket)) {
    items = itemsOrTicket;
  } else if (itemsOrTicket && typeof itemsOrTicket === "object") {
    items = itemsOrTicket.usedParts || [];
    woNo = woNo || itemsOrTicket.workOrderNo || itemsOrTicket.ticketNo || "";
  }

  if (!items || items.length === 0) return db;

  const updatedSpareParts = [...(db.spareParts || [])];
  const newTransactions: PartTransaction[] = [...(db.partTransactions || [])];
  const today = new Date().toISOString().split("T")[0];

  items.forEach((item) => {
    const partIdx = updatedSpareParts.findIndex((p) => p.id === item.partId || p.partCode === item.partCode);
    if (partIdx !== -1) {
      const p = { ...updatedSpareParts[partIdx] };
      const returnQty = parseNum(item.quantity);
      p.currentStock = parseNum(p.currentStock) + returnQty;
      p.updatedAt = new Date().toISOString();
      updatedSpareParts[partIdx] = p;

      // Add to part transaction history (ADJUST/IN)
      newTransactions.unshift({
        id: `TX-IN-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        date: today,
        partId: p.id,
        partCode: p.partCode,
        partName: p.name,
        type: "ADJUST",
        quantity: returnQty,
        unit: p.unit,
        unitPrice: parseNum(item.unitPrice || p.costPrice),
        totalPrice: returnQty * parseNum(item.unitPrice || p.costPrice),
        referenceNo: woNo,
        recordedBy: recBy || "ระบบ",
        notes: `คืนสต็อกจากการยกเลิกหรือแก้ไขรายการซ่อม ${woNo}`,
        createdAt: new Date().toISOString(),
      });
    }
  });

  return {
    ...db,
    spareParts: updatedSpareParts,
    partTransactions: newTransactions,
  };
}

/**
 * Standard PM Check Schedule Template
 */
export const DEFAULT_PM_TEMPLATES = [
  { taskName: "เปลี่ยนถ่ายน้ำมันเครื่อง & ไส้กรอง", intervalKm: 10000, intervalDays: 180 },
  { taskName: "เปลี่ยนไส้กรองอากาศ & เช็กหม้อน้ำ", intervalKm: 20000, intervalDays: 180 },
  { taskName: "ตรวจเช็กผ้าเบรก & จานเบรก", intervalKm: 15000, intervalDays: 90 },
  { taskName: "สลับยาง & ตรวจเช็กศูนย์ล้อ", intervalKm: 20000, intervalDays: 120 },
  { taskName: "ถ่ายน้ำมันไฮดรอลิก & กรองไฮดรอลิก", intervalKm: 40000, intervalDays: 365 },
  { taskName: "ตรวจเช็กแบตเตอรี่ & ระบบไฟส่องสว่าง", intervalKm: 10000, intervalDays: 90 },
];

/**
 * Recalculates PM schedule status based on vehicle current odometer and service records
 */
export function recalculatePMSchedules(
  vehicles: Vehicle[],
  disbursements: Disbursement[] = [],
  repairTickets: RepairTicket[] = [],
  currentSchedules: PMScheduleItem[] = [],
  customPmRules?: PMTemplateRule[]
): PMScheduleItem[] {
  const result: PMScheduleItem[] = [];
  const scheduleMap = new Map<string, PMScheduleItem>();

  (currentSchedules || []).forEach((s) => {
    scheduleMap.set(`${s.vehiclePlate}_${s.taskName}`, s);
  });

  // Calculate highest mileage for each vehicle from disbursements and repairs
  const vehicleLatestMileage = new Map<string, number>();
  (disbursements || []).forEach((d) => {
    const plate = d.ทะเบียน;
    const km = parseNum(d.เลขไมล์ ?? d["เลขไมล์/ชั่วโมงการทำงาน"]);
    if (plate && km > (vehicleLatestMileage.get(plate) || 0)) {
      vehicleLatestMileage.set(plate, km);
    }
  });
  (repairTickets || []).forEach((r) => {
    const plate = r.vehiclePlate;
    const km = Math.max(parseNum(r.currentMileage), parseNum(r.completionOdometer));
    if (plate && km > (vehicleLatestMileage.get(plate) || 0)) {
      vehicleLatestMileage.set(plate, km);
    }
  });

  const today = new Date();

  // Use customized PM rules if provided and active, otherwise fallback to defaults
  const activeRules = customPmRules && customPmRules.length > 0
    ? customPmRules.filter((r) => r.enabled !== false)
    : DEFAULT_SYSTEM_SETTINGS.pmRules.filter((r) => r.enabled !== false);

  (vehicles || []).forEach((v) => {
    const plate = v["ทะเบียน/รหัสเครื่องจักร"];
    if (!plate) return;

    const currKm = vehicleLatestMileage.get(plate) || 0;

    activeRules.forEach((tmpl, idx) => {
      const key = `${plate}_${tmpl.taskName}`;
      const existing = scheduleMap.get(key);

      const lastKm = existing ? parseNum(existing.lastServiceKm) : Math.max(0, currKm - 5000);
      const nextDueKm = existing ? parseNum(existing.nextDueKm) : lastKm + tmpl.intervalKm;
      
      const lastDate = existing?.lastServiceDate || new Date(Date.now() - 90 * 86400000).toISOString().split("T")[0];
      
      // Calculate next due date
      const lastDateTime = new Date(lastDate).getTime();
      const nextDueDateTime = lastDateTime + tmpl.intervalDays * 86400000;
      const nextDueDate = new Date(nextDueDateTime).toISOString().split("T")[0];

      // Determine status: "good" | "due_soon" | "overdue"
      const kmRemaining = nextDueKm - currKm;
      const daysRemaining = Math.ceil((nextDueDateTime - today.getTime()) / 86400000);

      const dueSoonKm = tmpl.dueSoonKmThreshold ?? 1000;
      const dueSoonDays = tmpl.dueSoonDaysThreshold ?? 14;

      let status: "good" | "due_soon" | "overdue" = "good";
      if (kmRemaining <= 0 || daysRemaining <= 0) {
        status = "overdue";
      } else if (kmRemaining <= dueSoonKm || daysRemaining <= dueSoonDays) {
        status = "due_soon";
      }

      result.push({
        id: existing?.id || `PM-${plate.replace(/[^a-zA-Z0-9ก-ฮ]/g, "")}-${idx + 1}`,
        vehiclePlate: plate,
        taskName: tmpl.taskName,
        intervalKm: tmpl.intervalKm,
        intervalDays: tmpl.intervalDays,
        lastServiceKm: lastKm,
        lastServiceDate: lastDate,
        nextDueKm: nextDueKm,
        nextDueDate: nextDueDate,
        status: status,
        notes: existing?.notes || "",
      });
    });
  });

  return result;
}

/**
 * Synchronizes vehicle's current location, responsible driver, and operational status
 * based on the unified timeline of Relocations, Disbursements, and Repair Work Orders.
 */
export function syncVehicleState(
  vehicles: Vehicle[],
  relocations: RelocationRequest[] = [],
  repairTickets: RepairTicket[] = [],
  disbursements: Disbursement[] = []
): Vehicle[] {
  return (vehicles || []).map((v) => {
    const plate = v["ทะเบียน/รหัสเครื่องจักร"];
    if (!plate) return v;

    // Find all relocations for this vehicle sorted by date desc
    const vehRelocations = (relocations || [])
      .filter((r) => r.vehiclePlate === plate)
      .sort((a, b) => new Date(b.requestDate || b.createdAt).getTime() - new Date(a.requestDate || a.createdAt).getTime());

    const latestReloc = vehRelocations[0];

    // Find all repairs for this vehicle
    const vehRepairs = (repairTickets || [])
      .filter((r) => r.vehiclePlate === plate)
      .sort((a, b) => new Date(b.requestDate || b.createdAt || "").getTime() - new Date(a.requestDate || a.createdAt || "").getTime());

    const activeRepair = vehRepairs.find((r) => r.status === "กำลังซ่อม" || r.status === "รออะไหล่" || r.status === "อนุมัติแล้ว");
    const latestRepair = vehRepairs[0];

    // Find highest mileage
    let maxOdometer = v.currentOdometer || 0;
    (disbursements || []).forEach((d) => {
      if (d.ทะเบียน === plate) {
        const km = parseNum(d.เลขไมล์ ?? d["เลขไมล์/ชั่วโมงการทำงาน"]);
        if (km > maxOdometer) maxOdometer = km;
      }
    });
    (repairTickets || []).forEach((r) => {
      if (r.vehiclePlate === plate) {
        const km = Math.max(parseNum(r.currentMileage), parseNum(r.completionOdometer));
        if (km > maxOdometer) maxOdometer = km;
      }
    });
    (relocations || []).forEach((r) => {
      if (r.vehiclePlate === plate) {
        const km = parseNum(r.odometerAtMove);
        if (km > maxOdometer) maxOdometer = km;
      }
    });

    let currentProject = v.currentProject;
    let currentDriver = v.currentDriver;
    let status = v.status || "พร้อมใช้งาน";

    if (latestReloc) {
      if (latestReloc.status === "ยืนยันรับมอบแล้ว") {
        currentProject = latestReloc.toProject;
        currentDriver = latestReloc.toDriver;
        status = "พร้อมใช้งาน";
      } else if (latestReloc.status === "อยู่ระหว่างเคลื่อนย้าย") {
        status = "อยู่ระหว่างย้ายไซต์";
        currentProject = `${latestReloc.fromProject} ➔ ${latestReloc.toProject}`;
        currentDriver = latestReloc.toDriver || latestReloc.fromDriver;
      } else if (latestReloc.status === "รอส่งมอบ") {
        currentProject = latestReloc.fromProject;
        currentDriver = latestReloc.fromDriver;
      }
    }

    if (activeRepair) {
      status = "กำลังซ่อมแซม";
    }

    return {
      ...v,
      currentProject: currentProject || v.currentProject || "ศูนย์ซ่อมบำรุง & คลังกลาง (HQ)",
      currentDriver: currentDriver || v.currentDriver || "ไม่ได้ระบุผู้รับผิดชอบ",
      currentOdometer: maxOdometer,
      status: status,
      lastRelocatedAt: latestReloc ? latestReloc.receivedDate || latestReloc.requestDate : v.lastRelocatedAt,
      lastRepairedAt: latestRepair ? latestRepair.completedDate || latestRepair.requestDate : v.lastRepairedAt,
    };
  });
}

/**
 * Returns latest known location, driver, and mileage for a vehicle
 * Used for instant seamless pre-fill in Repair Requests & Transfers!
 */
export function getLatestVehicleLocationInfo(
  plate: string,
  vehicles: Vehicle[] = [],
  relocations: RelocationRequest[] = [],
  disbursements: Disbursement[] = []
): { project: string; driver: string; odometer: number; status: string; vehicleType: string; vehicleBrand: string } {
  const matchedVehicle = vehicles.find((v) => v["ทะเบียน/รหัสเครื่องจักร"] === plate);
  
  // Look at relocations
  const confirmedReloc = relocations
    .filter((r) => r.vehiclePlate === plate && r.status === "ยืนยันรับมอบแล้ว")
    .sort((a, b) => new Date(b.receivedDate || b.requestDate).getTime() - new Date(a.receivedDate || a.requestDate).getTime())[0];

  const pendingReloc = relocations
    .filter((r) => r.vehiclePlate === plate && (r.status === "รอส่งมอบ" || r.status === "อยู่ระหว่างเคลื่อนย้าย"))
    .sort((a, b) => new Date(b.requestDate).getTime() - new Date(a.requestDate).getTime())[0];

  let project = matchedVehicle?.currentProject || "";
  let driver = matchedVehicle?.currentDriver || "";

  if (confirmedReloc) {
    project = confirmedReloc.toProject || project;
    driver = confirmedReloc.toDriver || driver;
  } else if (pendingReloc) {
    project = pendingReloc.fromProject || project;
    driver = pendingReloc.fromDriver || driver;
  }

  // Fallback to recent disbursements if still empty
  if (!project || !driver) {
    const recentDisb = disbursements
      .filter((d) => d.ทะเบียน === plate)
      .sort((a, b) => new Date(b.วันที่).getTime() - new Date(a.วันที่).getTime())[0];
    if (recentDisb) {
      if (!project) project = recentDisb.โครงการ || "";
      if (!driver) driver = recentDisb["ผู้เบิก/คนขับ"] || "";
    }
  }

  return {
    project: project || "สำนักงานใหญ่ / ไซต์งานปัจจุบัน",
    driver: driver || "ผู้รับผิดชอบประจำรถ",
    odometer: matchedVehicle?.currentOdometer || 0,
    status: matchedVehicle?.status || "พร้อมใช้งาน",
    vehicleType: matchedVehicle?.ประเภทรถ || "รถบรรทุก/เครื่องจักรกล",
    vehicleBrand: matchedVehicle?.ยี่ห้อ || "มาตรฐาน",
  };
}

