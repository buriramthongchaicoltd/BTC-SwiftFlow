/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";
import { Disbursement, Tank, Project } from "../types";
import { formatThaiDate } from "../lib/dateUtils";
import { getCentralMasterDataStore } from "../../../integrations/sharedMasterData";
import { FuelDisbursementSlipTemplate } from "../../finance/components/documents/FleetAndProcurementForms";
import { getDocumentCompanyInfo } from "../../finance/components/documents/types";

interface DisbursementSlipModalProps {
  show: boolean;
  disbursement: Disbursement | null;
  tanks?: Tank[];
  projects?: Project[];
  onClose: () => void;
}

export default function DisbursementSlipModal({
  show,
  disbursement: d,
  tanks = [],
  projects = [],
  onClose,
}: DisbursementSlipModalProps) {
  useEffect(() => {
    if (!show || !d) return;
    document.body.classList.add("printing-voucher");
    return () => {
      document.body.classList.remove("printing-voucher");
    };
  }, [show, d]);

  const company = useMemo(() => {
    const projectName = d?.โครงการ || "";
    const matchedLocalProject = projects.find(
      (p) => p["ชื่อโครงการ/ไซต์งาน"] === projectName || p.รหัสโครงการ === projectName
    );
    const central = getCentralMasterDataStore();
    const matchedCentralProject = central.projects.find(
      (p) => p.name === projectName || p.code === projectName
    );
    const companyKey =
      matchedLocalProject?.companyCode ||
      matchedLocalProject?.companyName ||
      matchedCentralProject?.companyCode ||
      matchedCentralProject?.companyName;
    return getDocumentCompanyInfo(companyKey);
  }, [d?.โครงการ, projects]);

  if (!show || !d) return null;

  const matchedTank = tanks.find(
    (t) => t["ชื่อคลัง/ถังเก็บ"] === d["ชื่อสินค้า (คลัง)"] || t.IDถัง === d["ชื่อสินค้า (คลัง)"]
  );
  const unit = matchedTank?.หน่วยนับ || d.หน่วยนับ || "ลิตร";
  const mileage = d["เลขไมล์/ชั่วโมงการทำงาน"] ?? d.เลขไมล์ ?? "";

  return createPortal(
    <div
      className="print-voucher-modal fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="print-voucher-toolbar bg-slate-900 text-white px-5 py-3 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Printer className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-black truncate">
                ใบเบิกจ่ายน้ำมันเชื้อเพลิง ({d.IDรายการ})
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                แบบฟอร์มมาตรฐานเดียวกับคลังแบบฟอร์มกลาง (FUEL-OUT) ขนาด A4
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-black px-4 py-1.5 rounded-xl text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>พิมพ์เอกสาร / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-300 hover:text-white p-1.5 rounded-xl hover:bg-white/10 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="print-voucher-scroll flex-1 overflow-y-auto bg-slate-200 p-4 sm:p-6">
          <div className="print-a4-page mx-auto w-full max-w-[210mm] bg-white shadow-sm">
            <FuelDisbursementSlipTemplate
              company={company}
              docNo={d.IDรายการ}
              date={formatThaiDate(d.วันที่)}
              projectName={d.โครงการ || "-"}
              tankName={d["ชื่อสินค้า (คลัง)"]}
              vehiclePlate={d.ทะเบียน}
              driverName={d["ผู้เบิก/คนขับ"]}
              mileage={mileage}
              quantity={d.จำนวนที่จ่าย}
              unit={unit}
              unitPrice={d.ราคา}
              totalAmount={d.มูลค่ารวม}
              status={d.สถานะ || "อนุมัติแล้ว"}
              recorder={d.ผู้บันทึก}
              approver={d.ผู้ตรวจสอบ}
              notes={d.หมายเหตุ}
              driverSignature={d.ลายเซ็นผู้เบิก}
              officerSignature={d.ลายเซ็น}
            />
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
