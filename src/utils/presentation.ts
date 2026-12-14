import type { ModuleId } from '../types';

export const formatBaht = (amount: number) =>
  new Intl.NumberFormat('th-TH', {
    style: 'currency',
    currency: 'THB',
    maximumFractionDigits: 0,
  }).format(amount);

export const formatDate = (date: string) =>
  new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }).format(
    new Date(`${date}T00:00:00`),
  );

export function statusClass(status: string) {
  if (/อนุมัติ|ผ่าน|จ่ายแล้ว|รับครบ|กระทบยอดแล้ว|ตรวจแล้ว|ใช้งาน|สำเร็จ/.test(status)) return 'status status--green';
  if (/รอ|วันนี้|กำหนด|ดำเนินงาน/.test(status)) return 'status status--amber';
  if (/ส่งกลับ|ไม่ผ่าน|ยกเลิก|เกินกำหนด/.test(status)) return 'status status--red';
  return 'status status--neutral';
}

export function nextAction(module: ModuleId, status: string) {
  if (/อนุมัติแล้ว|ออก PO แล้ว|จ่ายแล้ว|รับครบแล้ว|กระทบยอดแล้ว|เสร็จแล้ว|ผ่าน|ดำเนินการแล้ว/.test(status)) {
    if (module === 'disbursements' && status === 'อนุมัติแล้ว') return 'สร้างรายการจ่าย';
    return 'เปิดรายการ';
  }
  if (module === 'requisitions') return status === 'รอออก PO' ? 'ออกใบสั่งซื้อ' : 'ตรวจคำขอ';
  if (module === 'approvals' || module === 'billing_audit') return 'อนุมัติรายการ';
  if (module === 'purchase_orders') return 'อนุมัติใบสั่งซื้อ';
  if (module === 'payments') return 'บันทึกจ่าย';
  if (module.startsWith('delivery_')) return 'ยืนยันรับของ';
  if (module === 'inspections') return 'ยืนยันผลตรวจ';
  if (module === 'disbursements') return 'ส่งตรวจอนุมัติ';
  if (module === 'tasks') return 'ทำเครื่องหมายเสร็จ';
  if (module === 'ledger') return 'กระทบยอด';
  return 'อัปเดตสถานะ';
}
