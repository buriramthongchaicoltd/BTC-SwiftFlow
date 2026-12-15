/**
 * src/components/documents/StandardDocumentForms.tsx
 * รวมแบบฟอร์มเอกสารมาตรฐาน 9 ฉบับ ตรงตามต้นฉบับ HTML 100%
 * รองรับการแสดงผล พิมพ์ A4 และนำไปผูกข้อมูลระบบจริง
 */

import React, { useState } from 'react';
import { 
  FileText, 
  Printer, 
  CheckCircle2, 
  Award, 
  Building2, 
  DollarSign, 
  Layers, 
  ShieldCheck, 
  FileCheck, 
  BarChart2
} from 'lucide-react';
import { CompanyInfo, DEFAULT_COMPANY_INFO } from './types';

// Import all 9 standard templates
import {
  RFQFormTemplate,
  ComparisonMatrixTemplate,
  PAApprovalTemplate
} from './ProcurementTemplates';

import {
  SAApprovalTemplate,
  SubcontractorContractTemplate,
  DeliveryNoteTemplate,
  SubcontractorBillingTemplate
} from './SubcontractTemplates';

import {
  ProjectBOQTemplate,
  DigitalCertificateTemplate
} from './AuditAndBOQTemplates';

import { DBMTemplate } from './DBMTemplate';

// Re-export for system-wide consumption
export {
  DEFAULT_COMPANY_INFO,
  RFQFormTemplate,
  ComparisonMatrixTemplate,
  PAApprovalTemplate,
  SAApprovalTemplate,
  SubcontractorContractTemplate,
  DeliveryNoteTemplate,
  SubcontractorBillingTemplate,
  ProjectBOQTemplate,
  DigitalCertificateTemplate,
  DBMTemplate
};

// -------------------------------------------------------------------------
// Standalone Gallery สำหรับเรียกดูและสั่งพิมพ์ทั้ง 9 ฟอร์มมาตรฐาน
// -------------------------------------------------------------------------
export function StandardDocumentsGallery() {
  const [activeDoc, setActiveDoc] = useState<string>('rfq_form');

  const docList = [
    { id: 'rfq_form', title: 'ใบขอราคา', sub: 'QUOTATION REQUEST', icon: FileCheck },
    { id: 'comparison_matrix', title: 'ใบเทียบราคา', sub: 'PRICE COMPARISON', icon: BarChart2 },
    { id: 'pa_approval', title: 'ใบอนุมัติซื้อ', sub: 'PURCHASE APPROVAL', icon: CheckCircle2 },
    { id: 'sa_approval', title: 'ใบอนุมัติจ้าง', sub: 'SUBCONTRACT APPROVAL', icon: Award },
    { id: 'subcontractor_contract', title: 'สัญญาจ้างเหมา', sub: 'SUBCONTRACT AGREEMENT', icon: FileText },
    { id: 'delivery_note', title: 'ใบตรวจรับพัสดุ', sub: 'GOODS RECEIVED NOTE', icon: Building2 },
    { id: 'subcontractor_billing', title: 'ใบเบิกค่าผลงานผู้รับเหมา', sub: 'SUBCONTRACTOR PAYMENT CERTIFICATE', icon: DollarSign },
    { id: 'project_boq', title: 'ใบปริมาณงาน', sub: 'BILL OF QUANTITIES', icon: Layers },
    { id: 'digital_certificate', title: 'ใบรับรองการอนุมัติ', sub: 'APPROVAL CERTIFICATE', icon: ShieldCheck },
    { id: 'dbm_voucher', title: 'ใบเบิกจ่าย', sub: 'DISBURSEMENT SLIP', icon: DollarSign },
  ];

  return (
    <div className="flex flex-col lg:flex-row gap-5 items-start p-4 bg-slate-100 min-h-screen">
      {/* Sidebar Navigation */}
      <div className="w-full lg:w-80 shrink-0 bg-white border border-slate-200 p-4 rounded-xl text-slate-900 space-y-3 print:hidden shadow-xs">
        <div className="border-b border-slate-200 pb-2.5">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#005aa9]" />
            แบบฟอร์มเอกสารมาตรฐาน 9 ฉบับ
          </h3>
          <p className="text-[10px] text-slate-500 mt-0.5">
            ตรงตามมาตรฐานแบบฟอร์มจัดซื้อ-จ้างเหมา-ควบคุมงาน
          </p>
        </div>

        <div className="space-y-1">
          {docList.map((doc) => {
            const Icon = doc.icon;
            const isActive = activeDoc === doc.id;
            return (
              <button
                key={doc.id}
                onClick={() => setActiveDoc(doc.id)}
                className={`w-full flex items-start gap-2.5 px-3 py-2 rounded-lg text-left transition border cursor-pointer ${
                  isActive 
                    ? 'bg-blue-50 text-[#005aa9] border-blue-200 shadow-2xs' 
                    : 'text-slate-700 border-transparent hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${isActive ? 'text-[#005aa9]' : 'text-slate-400'}`} />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold leading-tight">{doc.title}</div>
                  <div className={`text-[9.5px] font-mono truncate ${isActive ? 'text-[#005aa9]/80' : 'text-slate-500'}`}>{doc.sub}</div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="pt-2 border-t border-slate-200">
          <button
            onClick={() => window.print()}
            className="w-full flex items-center justify-center gap-2 bg-[#009540] hover:bg-[#007e36] text-white font-bold py-2.5 rounded-lg text-xs transition shadow-xs cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            พิมพ์เอกสารฉบับนี้ (Print / PDF)
          </button>
        </div>
      </div>

      {/* Document View Preview Container */}
      <div className="flex-1 w-full max-w-5xl bg-white rounded-xl shadow-md overflow-hidden print:shadow-none print:m-0 print:max-w-none">
        {activeDoc === 'rfq_form' && <RFQFormTemplate />}
        {activeDoc === 'comparison_matrix' && <ComparisonMatrixTemplate />}
        {activeDoc === 'pa_approval' && <PAApprovalTemplate />}
        {activeDoc === 'sa_approval' && <SAApprovalTemplate />}
        {activeDoc === 'subcontractor_contract' && <SubcontractorContractTemplate />}
        {activeDoc === 'delivery_note' && <DeliveryNoteTemplate />}
        {activeDoc === 'subcontractor_billing' && <SubcontractorBillingTemplate />}
        {activeDoc === 'project_boq' && <ProjectBOQTemplate />}
        {activeDoc === 'digital_certificate' && <DigitalCertificateTemplate />}
        {activeDoc === 'dbm_voucher' && <DBMTemplate />}
      </div>
    </div>
  );
}

// Default export
export default StandardDocumentsGallery;
