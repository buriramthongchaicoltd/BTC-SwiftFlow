import {
  Activity,
  Archive,
  Banknote,
  BarChart3,
  Boxes,
  BriefcaseBusiness,
  Building2,
  Calculator,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  FileCheck2,
  FileClock,
  FileInput,
  FileOutput,
  FilePlus2,
  FileSignature,
  FileSpreadsheet,
  Files,
  HardHat,
  Landmark,
  PackageCheck,
  PackageSearch,
  Receipt,
  ReceiptText,
  Scale,
  ShieldCheck,
  Truck,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { ModuleId } from '../types';

export interface ModuleDefinition {
  id: ModuleId;
  label: string;
  description: string;
  group: string;
  icon: LucideIcon;
  createLabel?: string;
}

export const moduleDefinitions: ModuleDefinition[] = [
  { id: 'dashboard', label: 'ภาพรวมระบบ', description: 'สถานะโครงการ จัดซื้อ และการเงินในหน้าจอเดียว', group: 'ภาพรวม', icon: BarChart3 },
  { id: 'projects', label: 'โครงการ', description: 'งบประมาณ ความคืบหน้า และต้นทุนของแต่ละโครงการ', group: 'แผนและจัดซื้อ', icon: BriefcaseBusiness, createLabel: 'สร้างโครงการ' },
  { id: 'boq', label: 'แผน BOQ', description: 'รายการงาน ปริมาณตามสัญญา และยอดใช้จริง', group: 'แผนและจัดซื้อ', icon: FileSpreadsheet, createLabel: 'เพิ่มรายการ BOQ' },
  { id: 'requisitions', label: 'ใบขอสั่งซื้อ (PR)', description: 'คำขอวัสดุจากหน้างานและรายการรอออก PO', group: 'แผนและจัดซื้อ', icon: FilePlus2, createLabel: 'สร้างใบขอสั่งซื้อ' },
  { id: 'express_po', label: 'ลงเลข PO', description: 'บันทึกเลขใบสั่งซื้อที่ออกจากระบบบัญชี', group: 'แผนและจัดซื้อ', icon: FileInput, createLabel: 'ลงเลข PO' },
  { id: 'purchase_orders', label: 'ใบสั่งซื้อ (PO)', description: 'วงเงินสั่งซื้อ คู่ค้า และสถานะอนุมัติ', group: 'แผนและจัดซื้อ', icon: ClipboardList, createLabel: 'สร้างใบสั่งซื้อ' },
  { id: 'po_matrix', label: 'ตรวจยอดตาม PO', description: 'เปรียบเทียบยอดสั่งซื้อ รับของ และวางบิล', group: 'แผนและจัดซื้อ', icon: Scale },
  { id: 'daily_checklists', label: 'รายการตรวจหน้างาน', description: 'บันทึกตรวจงานประจำวันและประเด็นติดตาม', group: 'หน้างานและรับของ', icon: ClipboardCheck, createLabel: 'เพิ่มรายการตรวจ' },
  { id: 'delivery_concrete', label: 'รับคอนกรีต (DO)', description: 'รับคอนกรีตและตรวจปริมาณตามใบสั่งซื้อ', group: 'หน้างานและรับของ', icon: PackageCheck, createLabel: 'บันทึกรับคอนกรีต' },
  { id: 'delivery_general', label: 'รับ-เบิกวัสดุ (DO)', description: 'รับเข้าและเบิกวัสดุทั่วไปของโครงการ', group: 'หน้างานและรับของ', icon: Boxes, createLabel: 'บันทึกรับ-เบิกวัสดุ' },
  { id: 'delivery_stone', label: 'รับหินและทราย (DO)', description: 'ปริมาณหิน ทราย น้ำหนักชั่ง และค่าขนส่ง', group: 'หน้างานและรับของ', icon: Truck, createLabel: 'บันทึกรับหินและทราย' },
  { id: 'subcontracts', label: 'สัญญาผู้รับเหมาช่วง', description: 'วงเงินสัญญา งวดงาน และผู้รับเหมาที่เกี่ยวข้อง', group: 'ผู้รับเหมาและงวดงาน', icon: FileSignature, createLabel: 'เพิ่มสัญญา' },
  { id: 'inspections', label: 'ตรวจรับงาน (QC)', description: 'รายการตรวจรับและผลการตรวจงานหน้างาน', group: 'ผู้รับเหมาและงวดงาน', icon: HardHat, createLabel: 'บันทึกตรวจรับงาน' },
  { id: 'deductions', label: 'หักผู้รับเหมา (DED)', description: 'ค่าใช้จ่ายวัสดุและงานแก้ไขที่หักจากงวดงาน', group: 'ผู้รับเหมาและงวดงาน', icon: ReceiptText, createLabel: 'สร้างรายการหัก' },
  { id: 'ipc_payments', label: 'เบิกงวดงาน (IPC)', description: 'ยอดเบิกงวด ประกันผลงาน และยอดคงเหลือ', group: 'ผู้รับเหมาและงวดงาน', icon: FileClock, createLabel: 'บันทึกเบิกงวด' },
  { id: 'billing_materials', label: 'วางบิลค่าวัสดุ (VR)', description: 'ใบวางบิลค่าวัสดุที่รอตรวจและจับคู่ PO กับ DO', group: 'วางบิลและการเงิน', icon: Receipt, createLabel: 'รับวางบิลวัสดุ' },
  { id: 'billing_freight', label: 'วางบิลค่าขนส่ง (FRT)', description: 'ตรวจใบวางบิลค่าบรรทุกและรายการขนส่ง', group: 'วางบิลและการเงิน', icon: Truck, createLabel: 'รับวางบิลขนส่ง' },
  { id: 'billing_audit', label: 'ตรวจชุดวางบิล', description: 'ตรวจสอบ PO + ใบรับของ + ใบแจ้งหนี้ ก่อนส่งการเงิน', group: 'วางบิลและการเงิน', icon: FileCheck2 },
  { id: 'express_rr', label: 'ลงเลข RR', description: 'อ้างอิงเลขรับวางบิลจากระบบบัญชี', group: 'วางบิลและการเงิน', icon: FileOutput, createLabel: 'ลงเลข RR' },
  { id: 'disbursements', label: 'ใบขอตั้งเบิก (DBM)', description: 'รายการขอเบิก ภาษี และเอกสารประกอบ', group: 'วางบิลและการเงิน', icon: FilePlus2, createLabel: 'สร้างใบขอตั้งเบิก' },
  { id: 'approvals', label: 'ตรวจและอนุมัติ', description: 'คิวเอกสารที่ต้องตรวจสอบ อนุมัติ หรือส่งกลับแก้ไข', group: 'วางบิลและการเงิน', icon: ShieldCheck },
  { id: 'payments', label: 'จ่ายเงิน (PV)', description: 'บันทึกการจ่ายและสร้างรายการลงบัญชีแยกประเภท', group: 'วางบิลและการเงิน', icon: Banknote, createLabel: 'บันทึกการจ่าย' },
  { id: 'monthly_expenses', label: 'ค่าใช้จ่ายรายเดือน', description: 'ติดตามค่าใช้จ่ายประจำและรายการตามรอบ', group: 'วางบิลและการเงิน', icon: Wallet, createLabel: 'เพิ่มค่าใช้จ่าย' },
  { id: 'accounts', label: 'บัญชีธนาคาร', description: 'ยอดตั้งต้น ยอดเคลื่อนไหว และเงินยืม', group: 'บัญชีและรายงาน', icon: Landmark, createLabel: 'เพิ่มบัญชี' },
  { id: 'ledger', label: 'สมุดรายวัน (GL)', description: 'รายรับ รายจ่าย โอนเงิน และรายการกระทบยอด', group: 'บัญชีและรายงาน', icon: FileSpreadsheet, createLabel: 'เพิ่มรายการบัญชี' },
  { id: 'reports', label: 'รายงานการเงิน', description: 'สรุปรายรับ รายจ่าย กระแสเงินสด และผลโครงการ', group: 'บัญชีและรายงาน', icon: BarChart3 },
  { id: 'tax', label: 'สรุปภาษี', description: 'VAT ภาษีหัก ณ ที่จ่าย และรายการที่ต้องยื่น', group: 'บัญชีและรายงาน', icon: Calculator },
  { id: 'tasks', label: 'กำหนดจ่ายและงานติดตาม', description: 'งานค้าง ภาระผูกพัน และกำหนดชำระ', group: 'บัญชีและรายงาน', icon: CalendarDays, createLabel: 'เพิ่มงานติดตาม' },
  { id: 'ai_analysis', label: 'วิเคราะห์กระแสเงินสด', description: 'สรุปแนวโน้มจากข้อมูลทดลองในเครื่อง', group: 'บัญชีและรายงาน', icon: Activity },
  { id: 'companies', label: 'บริษัทและสาขา', description: 'ข้อมูลบริษัทและหน่วยงานในกลุ่ม', group: 'ข้อมูลกลางและเอกสาร', icon: Building2, createLabel: 'เพิ่มบริษัท' },
  { id: 'partners', label: 'คู่ค้าและผู้รับเหมา', description: 'ทะเบียนผู้ขาย ผู้รับเหมา และผู้รับเงิน', group: 'ข้อมูลกลางและเอกสาร', icon: Users, createLabel: 'เพิ่มคู่ค้า' },
  { id: 'prices', label: 'ราคากลาง', description: 'ราคาวัสดุ ค่าขนส่ง และประวัติราคา', group: 'ข้อมูลกลางและเอกสาร', icon: PackageSearch, createLabel: 'เพิ่มราคากลาง' },
  { id: 'documents', label: 'แบบฟอร์มเอกสาร', description: 'แบบพิมพ์ PR, PO, DO, DBM, PV, IPC และเอกสารประกอบ', group: 'ข้อมูลกลางและเอกสาร', icon: Files },
  { id: 'audit_log', label: 'ประวัติรายการ', description: 'บันทึกการเปลี่ยนแปลงในพื้นที่ทำงานนี้', group: 'ข้อมูลกลางและเอกสาร', icon: Archive },
  { id: 'data_settings', label: 'ข้อมูลในเครื่อง', description: 'สำรอง นำเข้า และล้างข้อมูลทดลองในเบราว์เซอร์นี้', group: 'ข้อมูลกลางและเอกสาร', icon: FileSpreadsheet },
];

export const moduleById = Object.fromEntries(
  moduleDefinitions.map((definition) => [definition.id, definition]),
) as Record<ModuleId, ModuleDefinition>;
