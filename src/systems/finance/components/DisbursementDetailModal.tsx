import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Disbursement } from '../types';
import {
  X, Printer, ExternalLink, FileText,
  CheckCircle2, Clock, AlertCircle,
  ShieldCheck, Edit3, Wallet
} from 'lucide-react';
import { normalizeGoogleDriveImageUrl, toDrivePdfPreviewUrl, toDriveViewerUrl } from '../utils/imageUtils';
import { isDemoModeSession } from '../services/btcFlowWorkspaceService';
import { getSourceDescriptorForDbm } from '../../../integrations/crossSystemWorkflow';
import { DBMTemplate } from './documents/DBMTemplate';
import { getDocumentCompanyInfo } from './documents/types';

interface DisbursementDetailModalProps {
  disbursement: Disbursement | null;
  isOpen: boolean;
  onClose: () => void;
  onEdit: (disbursement: Disbursement) => void;
  onOpenTransferModal?: (disbursement: Disbursement) => void;
  onOpenReviewModal?: (disbursement: Disbursement) => void;
  onGoToSource?: (disbursement: Disbursement) => void;
}

export function DisbursementDetailModal({
  disbursement,
  isOpen,
  onClose,
  onEdit,
  onOpenTransferModal,
  onOpenReviewModal,
  onGoToSource,
}: DisbursementDetailModalProps) {
  const isPaid = disbursement?.status === 'paid';
  // Default to phase 1 (Disbursement Request Voucher) so it is never mixed up
  const [printMode, setPrintMode] = useState<'phase1' | 'phase2' | 'both'>('phase1');
  const [previewAttachment, setPreviewAttachment] = useState<{ url: string; name?: string; isPdf?: boolean } | null>(null);

  // Reset to phase1 whenever a new disbursement is opened
  useEffect(() => {
    if (disbursement) {
      setPrintMode('phase1');
    }
  }, [disbursement?.id]);

  useEffect(() => {
    if (!isOpen || !disbursement) return;
    document.body.classList.add('printing-voucher');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (previewAttachment) {
        setPreviewAttachment(null);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.classList.remove('printing-voucher');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, disbursement, previewAttachment, onClose]);

  if (!isOpen || !disbursement) return null;

  const companyDocInfo = getDocumentCompanyInfo(disbursement.company);
  const sourceDescriptor = getSourceDescriptorForDbm(
    disbursement,
    isDemoModeSession() ? 'sandbox' : 'live'
  );

  const handlePrint = () => {
    window.print();
  };

  return createPortal(
    <div
      className="print-voucher-modal fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden print:p-0 print:bg-white print:static print:z-auto print:block print:overflow-visible"
      role="dialog"
      aria-modal="true"
      aria-labelledby="disbursement-detail-modal-title"
    >
      <div className="bg-white rounded-2xl sm:rounded-3xl max-w-4xl w-full max-h-[92vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150 print:border-none print:shadow-none print:max-w-none print:max-h-none print:rounded-none print:overflow-visible">
        
        {/* Top Control Bar (Hidden on Print) */}
        <div className="print-voucher-toolbar print:hidden bg-white border-b border-slate-200 shrink-0">
          {/* Tier 1: Document Identity, Workflow Actions & Close */}
          <div className="px-5 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200/80 text-[#005aa9] flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 id="disbursement-detail-modal-title" className="text-sm font-bold text-slate-900 font-mono tabular-nums tracking-tight whitespace-nowrap">
                    {disbursement.dbmNo}
                  </h3>
                  <span aria-hidden="true" className="text-slate-300 text-xs">·</span>
                  {isPaid ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      โอนเงินแล้ว
                    </span>
                  ) : disbursement.status === 'pending_review' ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 whitespace-nowrap">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      รอตรวจ/อนุมัติ
                    </span>
                  ) : disbursement.status === 'rejected' ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 whitespace-nowrap">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      ไม่อนุมัติ
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#005aa9] whitespace-nowrap">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      อนุมัติแล้ว (รอโอน)
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {disbursement.project}
                  {disbursement.refDocNo ? ` · อ้างอิง ${disbursement.refDocNo}` : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
              {sourceDescriptor && onGoToSource && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToSource(disbursement);
                  }}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200/80 border border-slate-200 text-slate-800 rounded-lg font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#005aa9]"
                  title={`เปิดเอกสารต้นทาง: ${sourceDescriptor.label}`}
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[#005aa9]" />
                  <span>เปิดต้นทาง: {sourceDescriptor.label}</span>
                </button>
              )}

              {disbursement.status === 'pending_review' && onOpenReviewModal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenReviewModal(disbursement);
                  }}
                  className="px-3.5 py-1.5 bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#005aa9]"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>ตรวจ/อนุมัติ</span>
                </button>
              )}

              {(disbursement.status === 'approved' || disbursement.status === 'pending') && onOpenTransferModal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTransferModal(disbursement);
                  }}
                  className="px-3.5 py-1.5 bg-[#009540] hover:bg-emerald-700 text-white rounded-lg font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009540]"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>บันทึกโอน</span>
                </button>
              )}

              {disbursement.status !== 'approved' && disbursement.status !== 'paid' && disbursement.status !== 'cancelled' && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEdit(disbursement);
                  }}
                  className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400"
                >
                  <Edit3 className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                  <span>แก้ไข</span>
                </button>
              )}

              <div className="h-5 w-px bg-slate-200 mx-0.5" aria-hidden="true" />

              <button
                type="button"
                onClick={onClose}
                aria-label="ปิดหน้าต่าง"
                className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Tier 2: Print Mode Segmented Control & Single Print CTA */}
          <div className="px-5 py-2 bg-slate-50/80 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
                รูปแบบการพิมพ์
              </span>
              <div
                role="tablist"
                aria-label="เลือกรูปแบบหน้าพิมพ์"
                className="inline-flex flex-wrap items-center gap-0.5 p-0.5 bg-slate-200/70 rounded-lg border border-slate-200/80 text-xs"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={printMode === 'phase1'}
                  onClick={() => setPrintMode('phase1')}
                  className={`px-3 py-1 rounded-md font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    printMode === 'phase1'
                      ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="พิมพ์เฉพาะใบตั้งเบิก (ครึ่งบนของ A4) เพื่อเสนอตรวจและอนุมัติ"
                >
                  <FileText className={`w-3.5 h-3.5 shrink-0 ${printMode === 'phase1' ? 'text-[#005aa9]' : 'text-slate-400'}`} />
                  <span>รอบ 1: ใบตั้งเบิก</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={printMode === 'phase2'}
                  onClick={() => setPrintMode('phase2')}
                  className={`px-3 py-1 rounded-md font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    printMode === 'phase2'
                      ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="ใส่กระดาษแผ่นเดิมจากรอบที่ 1 แล้วพิมพ์เฉพาะบันทึกจ่ายเงินต่อลงครึ่งล่าง"
                >
                  <Wallet className={`w-3.5 h-3.5 shrink-0 ${printMode === 'phase2' ? 'text-amber-600' : 'text-slate-400'}`} />
                  <span>รอบ 2: บันทึกจ่ายเงิน</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={printMode === 'both'}
                  onClick={() => setPrintMode('both')}
                  className={`px-3 py-1 rounded-md font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    printMode === 'both'
                      ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="พิมพ์ทั้ง 2 ส่วนพร้อมกันในหน้าเดียว A4"
                >
                  <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${printMode === 'both' ? 'text-[#009540]' : 'text-slate-400'}`} />
                  <span>พิมพ์รวมรอบเดียว</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
              title="สั่งพิมพ์เอกสารตามรูปแบบที่เลือก หรือบันทึกเป็น PDF"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>สั่งพิมพ์ / PDF</span>
            </button>
          </div>
        </div>

        {/* =========================================================================
            SHARED A4 DOCUMENT TEMPLATE (2/3 VOUCHER + 1/3 TRANSFER SECTION)
            ========================================================================= */}
        <div
          id="official-a4-disbursement"
          className="print-voucher-scroll p-4 sm:p-8 flex-1 overflow-y-auto print:max-h-none print:overflow-visible print:p-0 bg-slate-100/70 print:bg-white text-black font-['Sarabun',sans-serif]"
        >
          <div className="print-a4-page max-w-[210mm] mx-auto border border-slate-300 shadow-sm bg-white overflow-hidden print:border-none print:shadow-none">
            <DBMTemplate
              disbursement={disbursement}
              company={companyDocInfo}
              printMode={printMode}
              onPrintModeChange={setPrintMode}
              showControlBar={false}
              showPrintButton={false}
              embedded
              onPreviewAttachment={setPreviewAttachment}
            />
          </div>
        </div>

      </div>

      {/* Lightbox for attached proof preview */}
      {previewAttachment && (
        <div
          className="fixed inset-0 z-60 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setPreviewAttachment(null)}
          role="dialog"
          aria-modal="true"
          aria-label="ดูตัวอย่างเอกสารหลักฐาน"
        >
          <div className="bg-white rounded-2xl p-4 max-w-2xl w-full space-y-2 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center gap-2">
              <span className="font-bold text-xs truncate">{previewAttachment.name || 'ภาพเอกสารหลักฐาน'}</span>
              <div className="flex items-center gap-2 shrink-0">
                {previewAttachment.url.startsWith('http') && (
                  <a
                    href={toDriveViewerUrl(previewAttachment.url) || previewAttachment.url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 bg-blue-50 text-[#005aa9] rounded text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>เปิดใน Drive</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  aria-label="ปิดตัวอย่างเอกสาร"
                  className="w-8 h-8 flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {previewAttachment.isPdf ? (
              <iframe
                src={toDrivePdfPreviewUrl(previewAttachment.url)}
                title={previewAttachment.name || 'PDF Preview'}
                className="w-full h-[65vh] rounded-lg border border-slate-200"
              />
            ) : (
              <img
                src={normalizeGoogleDriveImageUrl(previewAttachment.url, 1200)}
                alt="Proof"
                referrerPolicy="no-referrer"
                className="max-h-[70vh] object-contain mx-auto rounded-lg"
              />
            )}
          </div>
        </div>
      )}

    </div>,
    document.body
  );
}
