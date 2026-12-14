import { AlertTriangle } from 'lucide-react';

interface UnsavedChangesDialogProps {
  isOpen: boolean;
  onStay: () => void;
  onDiscard: () => void;
}

export function UnsavedChangesDialog({ isOpen, onStay, onDiscard }: UnsavedChangesDialogProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-60 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="unsaved-confirm-title"
        className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150"
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-3 bg-amber-50/70">
          <div className="w-9 h-9 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h4 id="unsaved-confirm-title" className="text-sm font-bold text-slate-900">
              ยังไม่ได้บันทึกรายการ
            </h4>
            <p className="text-xs text-slate-600">มีข้อมูลที่กรอกหรือแก้ไขค้างอยู่ในฟอร์ม</p>
          </div>
        </div>
        <div className="p-5 text-xs text-slate-700 leading-relaxed">
          หากปิดหน้าต่างนี้ตอนนี้ ข้อมูลที่ยังไม่ได้บันทึกจะหายไป ต้องการออกโดยไม่บันทึกใช่หรือไม่?
        </div>
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onStay}
            className="px-4 min-h-[38px] bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
          >
            อยู่แก้ไขต่อ
          </button>
          <button
            type="button"
            onClick={onDiscard}
            className="px-4 min-h-[38px] bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            ออกโดยไม่บันทึก
          </button>
        </div>
      </div>
    </div>
  );
}
