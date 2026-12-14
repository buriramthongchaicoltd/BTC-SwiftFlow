import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  FileText,
  FolderKanban,
  Search,
  X,
} from 'lucide-react';
import {
  BillingAuditDoc,
  ContractorDeductionDoc,
  DeliveryOrder,
  IpcPaymentDoc,
  NavigationSection,
  Project,
  PurchaseOrder,
  PurchaseRequisition,
  UserRole,
} from '../types/procurement';
import { useDocAttachment } from '../contexts/DocAttachmentContext';
import type { TrackSubTab } from './DeliveryOrderModule';

interface QuickJumpModalProps {
  open: boolean;
  onClose: () => void;
  workspaceMode?: 'project' | 'procurement';
  role: UserRole;
  activeProject: Project;
  allProjects: Project[];
  deliveryOrders: DeliveryOrder[];
  purchaseOrders: PurchaseOrder[];
  purchaseRequisitions?: PurchaseRequisition[];
  billingDocs: BillingAuditDoc[];
  deductionDocs: ContractorDeductionDoc[];
  ipcDocs?: IpcPaymentDoc[];
  onSelectSection: (section: NavigationSection, subTab?: TrackSubTab) => void;
  onSelectProject: (projectId: string) => void;
  onBackToHub: () => void;
}

const SECTION_COMMANDS: Array<{
  id: NavigationSection;
  subTab?: TrackSubTab;
  label: string;
  hint: string;
  restrictedFromSite?: boolean;
  workspaces: Array<'project' | 'procurement'>;
}> = [
  { id: 'overview', label: 'ภาพรวมโครงการ', hint: 'สรุปยอดและคิวงานค้าง', workspaces: ['project'] },
  {
    id: 'admin_approval',
    label: 'ตรวจเอกสารจัดซื้อ (Admin)',
    hint: 'ตรวจ VR/FRT และ IPC ก่อนอนุมัติส่งต่อให้ Finance',
    restrictedFromSite: true,
    workspaces: ['procurement'],
  },
  { id: 'pr', label: 'ใบขอสั่งซื้อ (PR)', hint: 'หน้างานขอสั่งซื้อวัสดุ (ใส่เลขบิลเขียนเอง หรือรันเลขอัตโนมัติ)', workspaces: ['project', 'procurement'] },
  {
    id: 'express_po',
    label: 'ลงเลขใบสั่งซื้อ (PO) ระบบบัญชี',
    hint: 'หยิบใบขอสั่งซื้อ (PR) 1 หรือหลายใบรวมเป็น 1 PO (เช่น Express หรือโปรแกรมบัญชีอื่น) และผูก DO อัตโนมัติ',
    restrictedFromSite: true,
    workspaces: ['procurement'],
  },
  { id: 'boq', label: 'รายการปริมาณและราคา (BOQ)', hint: 'ควบคุมปริมาณตามสัญญา', workspaces: ['project'] },
  { id: 'po', label: 'ใบสั่งซื้อ (PO)', hint: 'ติดตามยอดสั่ง-ส่งครบ/ขาด และเอกสาร PO', workspaces: ['procurement', 'project'] },
  { id: 'do_concrete', label: 'รับเข้าคอนกรีต · ใบรับ-เบิกวัสดุ (DO)', hint: 'ใบส่งของและรับเข้าคอนกรีต', workspaces: ['project'] },
  {
    id: 'do_concrete',
    subTab: 'checklist',
    label: 'เช็คลิสต์บิลคอนกรีตประจำวัน (ไม่บังคับ)',
    hint: 'เทียบใบแจ้งส่งรายวันจากแพลนต์ก่อนวางบิล VR',
    workspaces: ['project'],
  },
  { id: 'do_general', label: 'รับ-เบิกวัสดุทั่วไป · ใบรับ-เบิกวัสดุ (DO)', hint: 'รับเข้าเหล็ก/วัสดุ และเบิกคลังสโตร์ไปหักผู้รับเหมา', workspaces: ['project'] },
  { id: 'do_stone', label: 'รับหิน-ทรายและตั๋วชั่ง · ใบรับ-เบิกวัสดุ (DO)', hint: 'บิลรับหิน-ทราย น้ำหนักชั่งจริง และค่าบรรทุก', workspaces: ['project'] },
  {
    id: 'contractor_deduct',
    label: 'ใบหักผู้รับเหมา (DED)',
    hint: 'รวมรายการค้างหักทุกหมวด + ใบเบิกคลัง เพื่อออกใบหักตามผู้รับเหมาในใบเดียว',
    workspaces: ['project', 'procurement'],
  },
  {
    id: 'po_matrix',
    label: 'ตารางคุมยอดตามใบสั่งซื้อ (PO)',
    hint: 'เทียบรอบรับของ วางบิล จ่ายเงิน และหักผู้รับเหมาในใบ PO เดียว',
    restrictedFromSite: true,
    workspaces: ['procurement'],
  },
  {
    id: 'subcontracts',
    label: 'สัญญาผู้รับเหมาช่วง',
    hint: 'หน้างานบันทึกสัญญา (ด่วน #1) · Office & Admin ตรวจยืนยันก่อนพิมพ์สัญญา A4',
    workspaces: ['project'],
  },
  {
    id: 'site_inspections',
    label: 'ตรวจรับงานผู้รับเหมา (QC)',
    hint: 'ตรวจรับผลงานตามสัญญาผู้รับเหมา QC Checklist และอนุมัติพร้อมเบิกงวด IPC',
    workspaces: ['project'],
  },
  {
    id: 'ipc_payments',
    label: 'ใบเบิกงวดผู้รับเหมา (IPC) และเงินประกัน',
    hint: 'คำนวณ WHT 3%/1%, ดึง QC & DED, คุมเงินประกัน Multi-Payee และ Pre-Print Lock',
    restrictedFromSite: true,
    workspaces: ['procurement'],
  },
  {
    id: 'billing_vr',
    label: 'วางบิลวัสดุ & น้ำมัน (VR)',
    hint: 'จัดทำใบวางบิลค่าวัสดุและค่าน้ำมันแยกตามร้านค้า (รวมรับเข้าน้ำมันที่อนุมัติแล้ว)',
    restrictedFromSite: true,
    workspaces: ['procurement'],
  },
  {
    id: 'billing_frt',
    label: 'ใบวางบิลค่าขนส่ง (FRT)',
    hint: 'จัดทำใบวางบิลค่าจ้างขนส่งแยกตามผู้รับจ้างขนส่ง / รถบรรทุก',
    restrictedFromSite: true,
    workspaces: ['procurement'],
  },
  {
    id: 'express_rr',
    label: 'ลงเลขรับวางบิลระบบบัญชี (RR)',
    hint: 'ลงเลขที่ใบรับสินค้า/ตั้งหนี้ (เช่น Express หรือโปรแกรมบัญชีอื่น) ให้ชุดวางบิล และโยนเลข RR กลับลง DO',
    restrictedFromSite: true,
    workspaces: ['procurement'],
  },
  {
    id: 'billing_audit',
    label: 'ตรวจชุดเอกสารวางบิล (VR / FRT)',
    hint: 'ตรวจชุดวางบิลที่ลง RR แล้ว ก่อนยืนยันส่งคิวการเงินสร้างใบขอตั้งเบิก (DBM)',
    restrictedFromSite: true,
    workspaces: ['procurement'],
  },
  { id: 'prices', label: 'ราคากลาง', hint: 'ราคากลางวัสดุและค่าบรรทุกตั้งต้นแยกซัพพลายเออร์', restrictedFromSite: true, workspaces: ['procurement'] },
];

export const QuickJumpModal: React.FC<QuickJumpModalProps> = ({
  open,
  onClose,
  workspaceMode = 'project',
  role,
  activeProject,
  allProjects,
  deliveryOrders,
  purchaseOrders,
  purchaseRequisitions = [],
  billingDocs,
  deductionDocs,
  ipcDocs = [],
  onSelectSection,
  onSelectProject,
  onBackToHub,
}) => {
  const docCtx = useDocAttachment();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const visibleSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SECTION_COMMANDS.filter((sec) => {
      if (role === 'site' && sec.restrictedFromSite) return false;
      if (!q && !sec.workspaces.includes(workspaceMode)) return false;
      if (!q) return true;
      return sec.label.toLowerCase().includes(q) || sec.hint.toLowerCase().includes(q);
    }).sort((a, b) => {
      const aIn = a.workspaces.includes(workspaceMode) ? 0 : 1;
      const bIn = b.workspaces.includes(workspaceMode) ? 0 : 1;
      return aIn - bIn;
    });
  }, [query, role, workspaceMode]);

  const matchingDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{
      kind: 'pr' | 'do' | 'po' | 'billing' | 'payment' | 'deduct' | 'ipc';
      id: string;
      docNo: string;
      subtitle: string;
      tag: string;
    }> = [];

    purchaseRequisitions.forEach((pr) => {
      if (
        pr.prNo.toLowerCase().includes(q) ||
        (pr.suggestedSupplier || '').toLowerCase().includes(q) ||
        (pr.linkedPoNo || '').toLowerCase().includes(q) ||
        pr.requester.toLowerCase().includes(q)
      ) {
        results.push({
          kind: 'pr',
          id: pr.id,
          docNo: pr.prNo,
          subtitle: pr.suggestedSupplier || pr.requester || 'ใบขอสั่งซื้อ',
          tag: 'PR',
        });
      }
    });

    deliveryOrders.forEach((d) => {
      if (
        d.receiptNo.toLowerCase().includes(q) ||
        d.supplier.toLowerCase().includes(q) ||
        d.orderNo.toLowerCase().includes(q)
      ) {
        results.push({
          kind: 'do',
          id: d.id,
          docNo: d.receiptNo,
          subtitle: d.supplier,
          tag: 'DO',
        });
      }
    });

    purchaseOrders.forEach((p) => {
      if (p.orderNo.toLowerCase().includes(q) || p.supplier.toLowerCase().includes(q)) {
        results.push({
          kind: 'po',
          id: p.id,
          docNo: p.orderNo,
          subtitle: p.supplier,
          tag: 'PO',
        });
      }
    });

    if (role !== 'site') {
      billingDocs.forEach((b) => {
        if (
          b.docNo.toLowerCase().includes(q) ||
          b.invoiceNo.toLowerCase().includes(q) ||
          (b.billingPeriod || '').toLowerCase().includes(q) ||
          b.supplier.toLowerCase().includes(q)
        ) {
          results.push({
            kind: 'billing',
            id: b.id,
            docNo: b.docNo,
            subtitle: `${b.supplier} · ${b.invoiceNo ? `บิล ${b.invoiceNo}` : b.billingPeriod || '-'}`,
            tag: b.billingLeg === 'freight' ? 'FRT' : 'VR',
          });
        }
        if (b.rrNo && b.rrNo.toLowerCase().includes(q)) {
          results.push({
            kind: 'payment',
            id: b.id,
            docNo: b.rrNo,
            subtitle: `${b.supplier} · ${b.docNo}`,
            tag: 'RR',
          });
        }
      });
    }

    deductionDocs.forEach((ded) => {
      if (ded.docNo.toLowerCase().includes(q) || ded.contractor.toLowerCase().includes(q)) {
        results.push({
          kind: 'deduct',
          id: ded.id,
          docNo: ded.docNo,
          subtitle: ded.contractor,
          tag: 'DED',
        });
      }
    });

    if (role !== 'site') {
      ipcDocs.forEach((ipc) => {
        if (
          ipc.docNo.toLowerCase().includes(q) ||
          ipc.contractNo.toLowerCase().includes(q) ||
          ipc.contractor.toLowerCase().includes(q) ||
          ipc.payeeName.toLowerCase().includes(q)
        ) {
          results.push({
            kind: 'ipc',
            id: ipc.id,
            docNo: ipc.docNo,
            subtitle: `${ipc.contractor} (${ipc.ipcPeriod})`,
            tag: 'IPC',
          });
        }
      });
    }

    return results.slice(0, 8);
  }, [query, purchaseRequisitions, deliveryOrders, purchaseOrders, billingDocs, deductionDocs, ipcDocs, role]);

  const otherProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allProjects.filter((p) => {
      if (p.id === activeProject.id) return false;
      if (p.isArchived && !q) return false;
      if (!q) return true;
      return p.code.toLowerCase().includes(q) || p.name.toLowerCase().includes(q);
    });
  }, [allProjects, activeProject.id, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-start justify-center pt-[10vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="พิมพ์ชื่อเมนู, เลขใบขอสั่งซื้อ (PR), ใบสั่งซื้อ (PO), เอกสารรับ-เบิกวัสดุ (DO), ใบวางบิล (VR) หรือเลขรับเอกสาร (RR)..."
            className="w-full text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
            aria-label="ปิดหน้าต่างค้นหาด่วน"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100">
          {/* Matching Documents */}
          {matchingDocs.length > 0 && (
            <div className="p-2">
              <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400">
                เอกสารในโครงการ ({activeProject.code})
              </div>
              {matchingDocs.map((item) => (
                <button
                  key={`${item.kind}-${item.id}`}
                  type="button"
                  onClick={() => {
                    onClose();
                    if (item.kind === 'ipc') {
                      onSelectSection('ipc_payments');
                    } else {
                      docCtx?.openViewer(item.kind, item.docNo, item.id);
                    }
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 text-left text-xs rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    <span className="font-mono font-semibold text-slate-900">
                      {item.docNo}
                    </span>
                    <span className="text-slate-500 truncate">{item.subtitle}</span>
                  </div>
                  <span className="font-mono text-[10px] font-semibold text-slate-500 shrink-0">
                    {item.tag}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Sections */}
          {visibleSections.length > 0 && (
            <div className="p-2">
              <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400">
                ไปยังเมนูงาน
              </div>
              {visibleSections.map((sec) => {
                const isOtherWorkspace = !sec.workspaces.includes(workspaceMode);
                const otherLabel = sec.workspaces[0] === 'procurement' ? 'จัดซื้อ' : 'โครงการ';
                return (
                  <button
                    key={`${sec.id}-${sec.subTab || 'root'}`}
                    type="button"
                    onClick={() => {
                      onSelectSection(sec.id, sec.subTab || 'do');
                      onClose();
                    }}
                    className="w-full flex items-center justify-between gap-3 px-2.5 py-2 text-left text-xs rounded-lg hover:bg-slate-100 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 flex items-center gap-2">
                        <span>{sec.label}</span>
                        {isOtherWorkspace && (
                          <span className="text-[10px] font-normal text-blue-700">
                            · ไปที่หน้า{otherLabel}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{sec.hint}</div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          )}

          {/* Project Switcher */}
          <div className="p-2">
            <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400">
              โครงการ
            </div>
            <button
              type="button"
              onClick={() => {
                onBackToHub();
                onClose();
              }}
              className="w-full flex items-center justify-between gap-3 px-2.5 py-2 text-left text-xs rounded-lg hover:bg-slate-100 transition-colors"
            >
              <div className="flex items-center gap-2 text-slate-700 font-medium">
                <ArrowLeft className="w-3.5 h-3.5 text-slate-500" />
                <span>กลับหน้าหลักจัดการโครงการ (Project Hub)</span>
              </div>
            </button>
            {otherProjects.slice(0, 5).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  onSelectProject(p.id);
                  onClose();
                }}
                className="w-full flex items-center justify-between gap-3 px-2.5 py-2 text-left text-xs rounded-lg hover:bg-slate-100 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FolderKanban className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-mono font-semibold text-slate-900 shrink-0">
                    {p.code}
                  </span>
                  <span className="text-slate-600 truncate">{p.name}</span>
                </div>
                <span
                  className={`text-[10px] font-medium shrink-0 ${
                    p.isArchived
                      ? 'text-slate-500'
                      : p.status === 'ปิดโครงการ'
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {p.isArchived ? 'คลังเก็บ (ปิดแล้ว)' : p.status}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
          <span>คลิกเอกสารเพื่อเปิดดูไฟล์แนบได้ทันที</span>
          <span className="font-mono">ESC เพื่อปิด</span>
        </div>
      </div>
    </div>
  );
};
