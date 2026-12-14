import { useEffect, useRef, type FormEvent, type RefObject } from 'react';
import { Check, X } from 'lucide-react';
import { moduleById } from '../data/modules';
import { formatBaht, formatDate, nextAction, statusClass } from '../utils/presentation';
import type { ModuleId, ModuleRecord, ProjectRecord } from '../types';

function useDialogFocus(
  dialogRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  initialFocusRef?: RefObject<HTMLElement | null>,
) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const getFocusableElements = () =>
      Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => !element.hidden);
    const firstFocusable = initialFocusRef?.current ?? getFocusableElements()[0] ?? dialog;
    firstFocusable.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusableElements = getFocusableElements();
      const first = focusableElements[0] ?? dialog;
      const last = focusableElements[focusableElements.length - 1] ?? dialog;
      if (!focusableElements.length) event.preventDefault();
      else if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [dialogRef, initialFocusRef]);
}

export function RecordForm({
  module,
  projects,
  record,
  onClose,
  onSubmit,
}: {
  module: ModuleId;
  projects: ProjectRecord[];
  record: ModuleRecord | null;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const definition = moduleById[module];
  const dialogRef = useRef<HTMLElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const firstInputRef = useRef<HTMLInputElement>(null);
  useDialogFocus(dialogRef, onClose, firstInputRef);

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={dialogRef} className="modal" role="dialog" aria-modal="true" aria-labelledby="record-form-title" tabIndex={-1}>
        <div className="modal-head"><div><span className="modal-kicker">{definition.group}</span><h2 id="record-form-title">{record ? 'แก้ไขรายการ' : definition.createLabel ?? `เพิ่ม${definition.label}`}</h2></div><button className="icon-button" aria-label="ปิดหน้าต่าง" onClick={onClose}><X size={19} /></button></div>
        <form ref={formRef} onSubmit={onSubmit}>
          <div className="form-grid">
            <label>เลขที่เอกสาร<input ref={firstInputRef} name="reference" defaultValue={record?.reference ?? `${module.toUpperCase()}-${new Date().getFullYear().toString().slice(-2)}-${String(Date.now()).slice(-4)}`} required autoFocus /></label>
            <label>วันที่<input name="date" type="date" defaultValue={record?.date ?? new Date().toISOString().slice(0, 10)} required /></label>
            <label className="form-span-2">ชื่อรายการ<input name="name" defaultValue={record?.name} required placeholder="ระบุชื่อรายการ" /></label>
            <label>โครงการ<select name="project" defaultValue={record?.project ?? projects[0]?.name ?? 'ส่วนกลาง'}>{projects.map((project) => <option key={project.id}>{project.name}</option>)}<option>ส่วนกลาง</option></select></label>
            <label>คู่ค้า / ผู้รับผิดชอบ<input name="partner" defaultValue={record?.partner} placeholder="ระบุชื่อคู่ค้า" /></label>
            <label>จำนวนเงิน (บาท)<input name="amount" type="number" min="0" step="0.01" defaultValue={record?.amount ?? 0} /></label>
            <label>หมวดหมู่<input name="category" defaultValue={record?.category ?? definition.label} /></label>
            <label className="form-span-2">รายละเอียด<textarea name="description" rows={3} defaultValue={record?.description} placeholder="บันทึกรายละเอียดหรือเอกสารอ้างอิง" /></label>
          </div>
          <div className="modal-foot"><span>ข้อมูลจัดเก็บในเบราว์เซอร์นี้</span><div><button type="button" className="button button--secondary" onClick={onClose}>ยกเลิก</button><button type="submit" className="button button--primary"><Check size={16} />บันทึกรายการ</button></div></div>
        </form>
      </section>
    </div>
  );
}

export function RecordDetail({
  module,
  record,
  onClose,
  onEdit,
  onAdvance,
}: {
  module: ModuleId;
  record: ModuleRecord;
  onClose: () => void;
  onEdit: () => void;
  onAdvance: () => void;
}) {
  const definition = moduleById[module];
  const dialogRef = useRef<HTMLElement>(null);
  useDialogFocus(dialogRef, onClose);

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={dialogRef} className="modal detail-modal" role="dialog" aria-modal="true" aria-labelledby="record-detail-title" tabIndex={-1}>
        <div className="modal-head"><div><span className="modal-kicker">{definition.label} · {record.reference}</span><h2 id="record-detail-title">{record.name}</h2></div><button className="icon-button" aria-label="ปิดรายละเอียด" onClick={onClose}><X size={19} /></button></div>
        <div className="detail-status"><span className={statusClass(record.status)}><i />{record.status}</span><span className="detail-date">{formatDate(record.date)}</span></div>
        <dl className="detail-grid"><div><dt>เลขที่เอกสาร</dt><dd>{record.reference}</dd></div><div><dt>โครงการ</dt><dd>{record.project}</dd></div><div><dt>คู่ค้า / ผู้รับผิดชอบ</dt><dd>{record.partner}</dd></div><div><dt>หมวดหมู่</dt><dd>{record.category}</dd></div><div><dt>จำนวนเงิน</dt><dd className="detail-amount">{formatBaht(record.amount)}</dd></div><div><dt>เอกสารที่เชื่อมโยง</dt><dd>{record.linkedReference || 'ไม่มีรายการอ้างอิง'}</dd></div><div className="detail-full"><dt>รายละเอียด</dt><dd>{record.description || 'ไม่มีรายละเอียดเพิ่มเติม'}</dd></div></dl>
        <div className="modal-foot"><span>ข้อมูลในเครื่อง · ไม่มีผู้ใช้งานหรือสิทธิ์แยก</span><div><button className="button button--secondary" onClick={onEdit}>แก้ไข</button><button className="button button--primary" onClick={onAdvance}>{nextAction(module, record.status)}</button></div></div>
      </section>
    </div>
  );
}

