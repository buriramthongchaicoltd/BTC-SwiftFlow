/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { Printer, X, Wrench } from "lucide-react";
import { RepairTicket } from "../types";
import { formatThaiDate } from "../lib/dateUtils";
import { getCentralMasterDataStore } from "../../../integrations/sharedMasterData";
import { WorkOrderSlipTemplate } from "../../finance/components/documents/FleetAndProcurementForms";
import { getDocumentCompanyInfo } from "../../finance/components/documents/types";

interface WorkOrderSlipModalProps {
  show: boolean;
  onClose: () => void;
  ticket: RepairTicket;
}

export default function WorkOrderSlipModal({ show, onClose, ticket }: WorkOrderSlipModalProps) {
  useEffect(() => {
    if (!show || !ticket) return;
    document.body.classList.add("printing-voucher");
    return () => {
      document.body.classList.remove("printing-voucher");
    };
  }, [show, ticket]);

  const company = useMemo(() => {
    const projectName = ticket?.project || "";
    const central = getCentralMasterDataStore();
    const matchedProj = central.projects.find(
      (p) => p.name === projectName || p.code === projectName
    );
    return getDocumentCompanyInfo(matchedProj?.companyCode || matchedProj?.companyName);
  }, [ticket?.project]);

  if (!show || !ticket) return null;

  const totalParts = (ticket.usedParts || []).reduce(
    (sum, p) => sum + Number(p.quantity || 0) * Number(p.unitPrice || 0),
    0
  );
  const resolvedPartsCost = ticket.partsCost ?? totalParts;
  const resolvedTotalCost =
    ticket.totalCost ||
    resolvedPartsCost +
      Number(ticket.laborCost || 0) +
      Number(ticket.externalServiceCost || 0) +
      Number(ticket.otherCost || 0);

  return createPortal(
    <div
      className="print-voucher-modal fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="print-voucher-toolbar bg-slate-900 px-5 py-3 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Wrench className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="font-bold text-sm truncate">
                ใบสั่งซ่อม / ใบปิดงานซ่อมเครื่องจักร ({ticket.workOrderNo || ticket.ticketNo || ticket.id})
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                แบบฟอร์มมาตรฐานเดียวกับคลังแบบฟอร์มกลาง (WO) ขนาด A4
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 shadow-xs transition cursor-pointer"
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
            <WorkOrderSlipTemplate
              company={company}
              ticketNo={ticket.ticketNo}
              workOrderNo={ticket.workOrderNo || ticket.ticketNo || ticket.id}
              requestDate={formatThaiDate(ticket.requestDate?.split(" ")[0] || "")}
              vehiclePlate={ticket.vehiclePlate}
              driverName={ticket.driverName}
              projectName={ticket.project}
              currentMileage={ticket.currentMileage}
              completionOdometer={ticket.completionOdometer}
              category={ticket.category}
              urgency={ticket.urgency}
              status={ticket.status}
              symptomDescription={ticket.symptomDescription}
              assignedMechanic={ticket.assignedMechanic}
              externalVendorName={ticket.externalVendorName}
              usedParts={ticket.usedParts}
              partsCost={resolvedPartsCost}
              laborCost={ticket.laborCost}
              externalServiceCost={ticket.externalServiceCost}
              otherCost={ticket.otherCost}
              totalCost={resolvedTotalCost}
              budgetApprovalStatus={ticket.budgetApprovalStatus}
              budgetApprovedBy={ticket.budgetApprovedBy}
              closedBy={ticket.closedBy || ticket.approvedBy}
              repairActionTaken={ticket.repairActionTaken}
              completedDate={ticket.completedDate ? formatThaiDate(ticket.completedDate) : ""}
              linkedPrNos={ticket.linkedPrNos}
              externalPoNo={ticket.externalPoNo}
              technicianSignature={ticket.technicianSignature}
              inspectorSignature={ticket.inspectorSignature}
            />
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
