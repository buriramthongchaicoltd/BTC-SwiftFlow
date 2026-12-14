/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { Printer, Truck, X } from "lucide-react";
import { RelocationRequest } from "../types";
import { formatThaiDate } from "../lib/dateUtils";
import { getCentralMasterDataStore } from "../../../integrations/sharedMasterData";
import { AssetRelocationSlipTemplate } from "../../finance/components/documents/FleetAndProcurementForms";
import { getDocumentCompanyInfo } from "../../finance/components/documents/types";

interface RelocationSlipModalProps {
  show: boolean;
  onClose: () => void;
  relocation: RelocationRequest | null;
}

export default function RelocationSlipModal({
  show,
  onClose,
  relocation,
}: RelocationSlipModalProps) {
  useEffect(() => {
    if (!show || !relocation) return;
    document.body.classList.add("printing-voucher");
    return () => {
      document.body.classList.remove("printing-voucher");
    };
  }, [show, relocation]);

  const company = useMemo(() => {
    const projectName = relocation?.fromProject || relocation?.toProject || "";
    const central = getCentralMasterDataStore();
    const matchedProj = central.projects.find(
      (p) => p.name === projectName || p.code === projectName
    );
    return getDocumentCompanyInfo(matchedProj?.companyCode || matchedProj?.companyName);
  }, [relocation?.fromProject, relocation?.toProject]);

  if (!show || !relocation) return null;

  return createPortal(
    <div
      className="print-voucher-modal fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="print-voucher-toolbar bg-slate-900 text-white px-5 py-3 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Truck className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="font-black text-sm truncate">
                ใบส่งมอบ-รับมอบเคลื่อนย้ายเครื่องจักร ({relocation.relocationNo || relocation.id})
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                แบบฟอร์มมาตรฐานเดียวกับคลังแบบฟอร์มกลาง (REL) ขนาด A4
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-xs transition cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>พิมพ์เอกสาร (Print / PDF)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-300 hover:text-white rounded-xl hover:bg-white/10 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="print-voucher-scroll flex-1 overflow-y-auto bg-slate-200 p-4 sm:p-6">
          <div className="print-a4-page mx-auto w-full max-w-[210mm] bg-white shadow-sm">
            <AssetRelocationSlipTemplate
              company={company}
              relocationNo={relocation.relocationNo || relocation.id}
              requestDate={formatThaiDate(relocation.requestDate)}
              vehiclePlate={relocation.vehiclePlate}
              vehicleBrand={relocation.vehicleBrand}
              vehicleType={relocation.vehicleType}
              fromProject={relocation.fromProject}
              toProject={relocation.toProject}
              fromDriver={relocation.fromDriver}
              toDriver={relocation.toDriver}
              odometerAtMove={relocation.odometerAtMove}
              transportMethod={relocation.transportMethod}
              transportCost={relocation.transportCost}
              status={relocation.status}
              reason={relocation.reason}
              senderName={relocation.senderName}
              receiverName={relocation.receiverName}
              dispatchDate={relocation.dispatchDate ? formatThaiDate(relocation.dispatchDate) : ""}
              receivedDate={relocation.receivedDate ? formatThaiDate(relocation.receivedDate) : ""}
              inspectionNotes={relocation.inspectionNotes}
              createdBy={relocation.createdBy}
              senderSignature={relocation.senderSignature}
              receiverSignature={relocation.receiverSignature}
            />
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
