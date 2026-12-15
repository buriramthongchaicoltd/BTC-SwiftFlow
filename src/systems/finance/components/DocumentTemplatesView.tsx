import { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Printer,
  ShieldCheck,
  CreditCard,
  FileSpreadsheet,
  FileCheck2,
  Receipt,
  UserCheck,
  Search,
  Building,
  ChevronRight,
  AlertCircle,
  Fuel,
  Wrench,
  Truck,
  ShoppingCart,
  ClipboardList,
} from 'lucide-react';
import {
  CompanyInfo,
  getDocumentCompanyInfo,
} from './documents/types';
import { detectPayeeEntityType, findMasterCompany, useMasterData } from '../services/masterDataService';
import {
  FINANCE_RECORDS_SYNC_EVENT,
  flowCache,
  unifiedRecordToDisbursement,
  unifiedRecordToTransaction,
} from '../services/btcFlowWorkspaceService';
import { computeDocumentSha256 } from '../utils/paymentUtils';
import { Disbursement, Transaction } from '../types';
import {
  FUEL_WORKSPACE_STORAGE_KEY,
  FUEL_WORKSPACE_SYNC_EVENT,
  PROCUREMENT_WORKSPACE_SYNC_EVENT,
} from '../../../integrations/crossSystemWorkflow';
import { PROCUREMENT_WORKSPACE_STORAGE_KEY } from '../../procurement/services/repository';
import {
  findPartnerByNameOrTaxId,
  getPartnerBranchDisplay,
  getPartnerPndFormLabel,
  getPrimaryBankAccount,
} from '../../procurement/utils/partnerUtils';
import { enrichIpcPulledDeductions } from '../../procurement/utils/deductUtils';
import type {
  ProjectWorkspaceData,
  PurchaseOrder,
  PurchaseRequisition,
  DeliveryOrder,
  BillingAuditDoc,
  ContractorDeductionDoc,
  SubcontractEntry,
  IpcPaymentDoc,
} from '../../procurement/types/procurement';
import type { Database as FuelDatabase } from '../../fuel/services/db';
import type {
  Disbursement as FuelDisbursement,
  RelocationRequest,
  RepairTicket,
} from '../../fuel/types';
import {
  MaterialBackchargeTemplate,
  PaymentVoucherTemplate,
  SupplierBillingSlipTemplate,
  WithholdingTax50TwiTemplate,
  DBMPrintModeSelector,
  DBMTemplate,
} from './documents/AdditionalDocumentForms';
import type { DBMPrintMode } from './documents/AdditionalDocumentForms';
import {
  ReceiptVoucherTemplate,
  IndividualCashReceiptTemplate,
} from './documents/ReceiptVoucherTemplates';
import {
  RFQFormTemplate,
  ComparisonMatrixTemplate,
  PAApprovalTemplate,
  SAApprovalTemplate,
  SubcontractorContractTemplate,
  DeliveryNoteTemplate,
  SubcontractorBillingTemplate,
  ProjectBOQTemplate,
  DigitalCertificateTemplate,
} from './documents/StandardDocumentForms';
import type { BOQSection } from './documents/AuditAndBOQTemplates';
import {
  PurchaseRequisitionTemplate,
  PurchaseOrderTemplate,
  FuelDisbursementSlipTemplate,
  WorkOrderSlipTemplate,
  AssetRelocationSlipTemplate,
} from './documents/FleetAndProcurementForms';

export type DocumentCategory =
  | 'all'
  | 'finance'
  | 'accounting_legal'
  | 'procurement'
  | 'subcontract'
  | 'fuel_fleet';

export interface DocumentMeta {
  id: string;
  code: string;
  title: string;
  category: DocumentCategory;
  categoryName: string;
  icon: any;
  purpose: string;
  department: string;
  standardRef: string;
  recommendedUse: string;
}

export const DOCUMENT_CATALOG: DocumentMeta[] = [
  // ฝ่ายการเงิน (Finance & Treasury)
  {
    id: 'disbursement_voucher',
    code: 'DBM',
    title: 'ใบเบิกจ่าย',
    category: 'finance',
    categoryName: 'ฝ่ายการเงิน',
    icon: FileSpreadsheet,
    purpose: 'ขออนุมัติเบิกเงินสด/โอนจ่ายค่าใช้จ่ายและค่าดำเนินงาน',
    department: 'ฝ่ายการเงิน / ผู้ตรวจสอบ / ผู้อนุมัติ',
    standardRef: 'DBM Workflow Form v2.0',
    recommendedUse: 'ก่อนตั้งเบิกและส่งต่อให้ฝ่ายการเงินจัดทำ PV',
  },
  {
    id: 'payment_voucher',
    code: 'PV',
    title: 'ใบสำคัญจ่าย',
    category: 'finance',
    categoryName: 'ฝ่ายการเงิน',
    icon: CreditCard,
    purpose: 'เอกสารหลักฐานการจ่ายเงิน บันทึกบัญชี Dr./Cr. หักภาษี ณ ที่จ่าย และตัดบัญชีธนาคาร',
    department: 'ฝ่ายการเงิน & ฝ่ายบัญชี',
    standardRef: 'Accounting Voucher Form PV-Standard',
    recommendedUse: 'ออกคู่กับการโอนเงิน/สั่งจ่ายเช็คทุกรายการ',
  },
  {
    id: 'receipt_voucher',
    code: 'RV',
    title: 'ใบสำคัญรับ',
    category: 'finance',
    categoryName: 'ฝ่ายการเงิน',
    icon: Receipt,
    purpose: 'ใบปะหน้าเอกสารฝั่งเงินเข้าบัญชี (ค่างวดงาน/ขายคืนกองทุน/รับโอน) บันทึก Dr. เงินฝาก / Cr. รายได้',
    department: 'ฝ่ายการเงิน & ฝ่ายบัญชี',
    standardRef: 'Accounting Voucher Form RV-Standard',
    recommendedUse: 'ออกเฉพาะรายการรับเงินหลักที่ต้องการใบปะหน้าเข้าแฟ้ม Statement',
  },
  {
    id: 'individual_cash_receipt',
    code: 'REC-IND',
    title: 'ใบรับรองแทนบิล',
    category: 'finance',
    categoryName: 'ฝ่ายการเงิน',
    icon: UserCheck,
    purpose: 'เฉพาะจ่ายบุคคลธรรมดาที่ไม่มีใบเสร็จร้านค้า ให้เซ็นรับ + แนบสำเนาบัตร ปชช. (มีบิลแล้วไม่ต้องใช้)',
    department: 'ฝ่ายการเงิน & ฝ่ายจัดซื้อหน้างาน',
    standardRef: 'Revenue Code Sec. 65 Ter Substantiation Form',
    recommendedUse: 'แนบคู่ PV เฉพาะรายการที่ผู้ขาย/ผู้รับจ้างไม่มีใบเสร็จรับเงิน',
  },

  // ฝ่ายบัญชี & กฎหมาย (Accounting & Legal)
  {
    id: 'wht_50_twi',
    code: '50 ทวิ',
    title: 'หนังสือรับรองหัก ณ ที่จ่าย',
    category: 'accounting_legal',
    categoryName: 'ฝ่ายบัญชี & ภาษี',
    icon: FileCheck2,
    purpose: 'ออกให้ผู้รับจ้าง/ผู้ให้บริการ ตามมาตรา 50 ทวิ (ภ.ง.ด.3 / ภ.ง.ด.53)',
    department: 'ฝ่ายบัญชีและภาษีอากร',
    standardRef: 'Revenue Department Standard Form 50 Twi',
    recommendedUse: 'ส่งมอบให้คู่ค้าทุกครั้งที่มีการหักภาษี ณ ที่จ่าย',
  },
  {
    id: 'digital_certificate',
    code: 'CERT',
    title: 'ใบรับรองการอนุมัติ',
    category: 'accounting_legal',
    categoryName: 'ฝ่ายบัญชี & ระบบ',
    icon: ShieldCheck,
    purpose: 'รับรองความถูกต้องของการอนุมัติแบบไร้กระดาษ พร้อมรหัส Checksum SHA-256',
    department: 'ฝ่ายบริหาร / ระบบสารสนเทศไอที',
    standardRef: 'พ.ร.บ. ธุรกรรมทางอิเล็กทรอนิกส์ พ.ศ. 2544 (SHA-256)',
    recommendedUse: 'แนบท้ายเอกสารอนุมัติทางอิเล็กทรอนิกส์',
  },
  {
    id: 'material_backcharge',
    code: 'BACKCHARGE',
    title: 'ใบแจ้งหักเงิน',
    category: 'subcontract',
    categoryName: 'ฝ่ายจ้างเหมา',
    icon: Receipt,
    purpose: 'แจ้งหักเงินค่างานงวดสำหรับวัสดุ เครื่องจักร หรือค่าใช้จ่ายที่ช่างเหมาเป็นผู้รับผิดชอบ',
    department: 'ฝ่ายควบคุมงาน / จ้างเหมา',
    standardRef: 'MaterialBackchargeTemplate',
    recommendedUse: 'แนบกับใบหักผู้รับเหมาและเอกสารอนุมัติ',
  },
  {
    id: 'supplier_billing_slip',
    code: 'BILLING-SLIP',
    title: 'ใบรับวางบิล',
    category: 'procurement',
    categoryName: 'ฝ่ายจัดซื้อ',
    icon: FileCheck2,
    purpose: 'รับและลงทะเบียนเอกสารวางบิลจากร้านค้า หรือคู่ค้าก่อนส่งตรวจ',
    department: 'ฝ่ายจัดซื้อ / ฝ่ายบัญชี',
    standardRef: 'SupplierBillingSlipTemplate',
    recommendedUse: 'ใช้ตอนรับวางบิลจากคู่ค้า',
  },
  {
    id: 'rfq_form',
    code: 'RFQ',
    title: 'ใบขอราคา',
    category: 'procurement',
    categoryName: 'ฝ่ายจัดซื้อ',
    icon: FileCheck2,
    purpose: 'ขอราคาวัสดุและบริการจากผู้เสนอราคา',
    department: 'ฝ่ายจัดซื้อ',
    standardRef: 'RFQFormTemplate',
    recommendedUse: 'ออกก่อนเปรียบเทียบราคา',
  },
  {
    id: 'comparison_matrix',
    code: 'COMPARE',
    title: 'ใบเทียบราคา',
    category: 'procurement',
    categoryName: 'ฝ่ายจัดซื้อ',
    icon: FileSpreadsheet,
    purpose: 'เปรียบเทียบราคาจากผู้เสนอหลายราย',
    department: 'ฝ่ายจัดซื้อ',
    standardRef: 'ComparisonMatrixTemplate',
    recommendedUse: 'ใช้ก่อนขออนุมัติสั่งซื้อ',
  },
  {
    id: 'pa_approval',
    code: 'PA',
    title: 'ใบอนุมัติซื้อ',
    category: 'procurement',
    categoryName: 'ฝ่ายจัดซื้อ',
    icon: UserCheck,
    purpose: 'ขออนุมัติสั่งซื้อวัสดุและบริการ',
    department: 'ฝ่ายจัดซื้อ / ผู้อนุมัติ',
    standardRef: 'PAApprovalTemplate',
    recommendedUse: 'ใช้ก่อนออกใบสั่งซื้อ',
  },
  {
    id: 'sa_approval',
    code: 'SA',
    title: 'ใบอนุมัติจ้าง',
    category: 'subcontract',
    categoryName: 'ฝ่ายจ้างเหมา',
    icon: UserCheck,
    purpose: 'ขออนุมัติสั่งจ้างเหมาช่วง',
    department: 'ฝ่ายจ้างเหมา / ผู้อนุมัติ',
    standardRef: 'SAApprovalTemplate',
    recommendedUse: 'ใช้ก่อนทำสัญญาจ้างเหมาช่วง',
  },
  {
    id: 'subcontractor_contract',
    code: 'SA-CONTRACT',
    title: 'สัญญาจ้างเหมา',
    category: 'subcontract',
    categoryName: 'ฝ่ายจ้างเหมา',
    icon: FileCheck2,
    purpose: 'สัญญาจ้างเหมาช่วงและเงื่อนไขการชำระเงิน',
    department: 'ฝ่ายจ้างเหมา / กฎหมาย',
    standardRef: 'SubcontractorContractTemplate',
    recommendedUse: 'ใช้เมื่ออนุมัติสั่งจ้างแล้ว',
  },
  {
    id: 'delivery_note',
    code: 'GRN',
    title: 'ใบตรวจรับพัสดุ',
    category: 'procurement',
    categoryName: 'ฝ่ายจัดซื้อ',
    icon: Building,
    purpose: 'บันทึกสินค้าที่ส่งมาถึงและผลตรวจรับ',
    department: 'ฝ่ายจัดซื้อ / หน้างาน',
    standardRef: 'DeliveryNoteTemplate',
    recommendedUse: 'ใช้ตอนรับวัสดุหน้างาน',
  },
  {
    id: 'subcontractor_billing',
    code: 'IPC',
    title: 'ใบเบิกค่าผลงานผู้รับเหมา',
    category: 'subcontract',
    categoryName: 'ฝ่ายจ้างเหมา',
    icon: Receipt,
    purpose: 'ขอเบิกค่างวดงานผู้รับเหมาและคำนวณหัก',
    department: 'ฝ่ายจ้างเหมา / การเงิน',
    standardRef: 'SubcontractorBillingTemplate',
    recommendedUse: 'ใช้ตอนเบิกงวดงาน',
  },
  {
    id: 'project_boq',
    code: 'BOQ',
    title: 'ใบปริมาณงาน',
    category: 'procurement',
    categoryName: 'ฝ่ายจัดซื้อ',
    icon: FileSpreadsheet,
    purpose: 'สรุปปริมาณงานและต้นทุนโครงการ',
    department: 'ฝ่ายควบคุมงาน / จัดซื้อ',
    standardRef: 'ProjectBOQTemplate',
    recommendedUse: 'ใช้สำหรับตรวจปริมาณงานและต้นทุน',
  },
  {
    id: 'purchase_requisition',
    code: 'PR',
    title: 'ใบขอซื้อ',
    category: 'procurement',
    categoryName: 'ฝ่ายจัดซื้อ',
    icon: ClipboardList,
    purpose: 'คำขอสั่งซื้อวัสดุหน้างานหรืออะไหล่ซ่อมบำรุงเพื่อส่งต่อให้จัดซื้อออก PO',
    department: 'ฝ่ายหน้างาน / ซ่อมบำรุง / จัดซื้อ',
    standardRef: 'PurchaseRequisitionTemplate (PR)',
    recommendedUse: 'ออกเมื่อหน้างานหรือฝ่ายซ่อมต้องการขอสั่งซื้อวัสดุ/อะไหล่',
  },
  {
    id: 'purchase_order',
    code: 'PO',
    title: 'ใบสั่งซื้อ',
    category: 'procurement',
    categoryName: 'ฝ่ายจัดซื้อ',
    icon: ShoppingCart,
    purpose: 'ใบสั่งซื้อทางการถึงร้านค้า พร้อมคำนวณ VAT 7% และเงื่อนไขเครดิตเทอม',
    department: 'ฝ่ายจัดซื้อ / ผู้อนุมัติสั่งซื้อ',
    standardRef: 'PurchaseOrderTemplate (PO)',
    recommendedUse: 'ส่งมอบให้ร้านค้าคู่ค้าหลังอนุมัติคำสั่งซื้อ',
  },
  {
    id: 'fuel_disbursement_slip',
    code: 'FUEL-OUT',
    title: 'ใบเบิกน้ำมัน',
    category: 'fuel_fleet',
    categoryName: 'น้ำมัน & เครื่องจักร',
    icon: Fuel,
    purpose: 'บันทึกและเซ็นรับการจ่ายน้ำมันเชื้อเพลิงจากถังเข้าเครื่องจักร/ยานพาหนะ',
    department: 'ฝ่ายคลังน้ำมัน / หน้างาน',
    standardRef: 'FuelDisbursementSlipTemplate',
    recommendedUse: 'พิมพ์แนบหลักฐานการเบิกจ่ายน้ำมันหน้างาน',
  },
  {
    id: 'work_order_slip',
    code: 'WO',
    title: 'ใบสั่งซ่อม',
    category: 'fuel_fleet',
    categoryName: 'น้ำมัน & เครื่องจักร',
    icon: Wrench,
    purpose: 'ใบสั่งซ่อมเครื่องจักร บันทึกอะไหล่ที่เบิกใช้ ค่าแรง ค่าซ่อมอู่นอก และผู้อนุมัติงบซ่อม',
    department: 'ฝ่ายซ่อมบำรุงเครื่องจักร',
    standardRef: 'WorkOrderSlipTemplate (WO)',
    recommendedUse: 'ใช้คุมงานซ่อม ตรวจสอบงบ และปิดงานซ่อมเครื่องจักร',
  },
  {
    id: 'asset_relocation_slip',
    code: 'REL',
    title: 'ใบย้ายเครื่องจักร',
    category: 'fuel_fleet',
    categoryName: 'น้ำมัน & เครื่องจักร',
    icon: Truck,
    purpose: 'เอกสารส่งมอบ-ตรวจรับเครื่องจักรระหว่างไซต์งาน พร้อมบันทึกเลขไมล์และผู้ดูแลใหม่',
    department: 'ฝ่ายบริหารเครื่องจักรกลและขนส่ง',
    standardRef: 'AssetRelocationSlipTemplate (REL)',
    recommendedUse: 'ใช้ตอนย้ายเครื่องจักรข้ามโครงการหรือเปลี่ยนผู้ดูแล',
  },
];

interface DocumentTemplatesViewProps {
  disbursements?: Disbursement[];
  transactions?: Transaction[];
  companiesList?: string[];
}

export function DocumentTemplatesView({
  disbursements: propDisbursements = [],
  transactions: propTransactions = [],
  companiesList = [],
}: DocumentTemplatesViewProps) {
  const [activeDocId, setActiveDocId] = useState<string>(DOCUMENT_CATALOG[0].id);
  const [selectedCategory, setSelectedCategory] = useState<DocumentCategory>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCompanyKey, setSelectedCompanyKey] = useState<string>('');
  const [syncError, setSyncError] = useState<string | null>(null);

  // Live fallback caches for standalone DocumentTemplatesView usage
  const [cachedDisbursements, setCachedDisbursements] = useState<Disbursement[]>([]);
  const [cachedTransactions, setCachedTransactions] = useState<Transaction[]>([]);
  const [procurementWorkspace, setProcurementWorkspace] = useState<Partial<ProjectWorkspaceData>>({});
  const [fuelWorkspace, setFuelWorkspace] = useState<Partial<FuelDatabase>>({});

  // Selected document IDs (default to blank form)
  const [selectedDisbursementId, setSelectedDisbursementId] = useState<string>('blank');
  const [dbmPrintMode, setDbmPrintMode] = useState<DBMPrintMode>('both');
  const [selectedIncomeTxId, setSelectedIncomeTxId] = useState<string>('blank');
  const [selectedPrId, setSelectedPrId] = useState<string>('blank');
  const [selectedPoId, setSelectedPoId] = useState<string>('blank');
  const [selectedDoId, setSelectedDoId] = useState<string>('blank');
  const [selectedBillingId, setSelectedBillingId] = useState<string>('blank');
  const [selectedDeductId, setSelectedDeductId] = useState<string>('blank');
  const [selectedSubcontractId, setSelectedSubcontractId] = useState<string>('blank');
  const [selectedIpcId, setSelectedIpcId] = useState<string>('blank');
  const [selectedBoqProjectId, setSelectedBoqProjectId] = useState<string>('blank');
  const [selectedFuelDisbId, setSelectedFuelDisbId] = useState<string>('blank');
  const [selectedRepairId, setSelectedRepairId] = useState<string>('blank');
  const [selectedRelocationId, setSelectedRelocationId] = useState<string>('blank');

  const masterData = useMasterData();

  useEffect(() => {
    let active = true;
    const loadFinanceCache = async () => {
      try {
        const records = await flowCache.getAllCachedYears();
        if (!active) return;
        setCachedDisbursements(
          records
            .filter((r) => r.record_type === 'DISBURSEMENT' && !r.is_deleted)
            .map(unifiedRecordToDisbursement)
        );
        setCachedTransactions(
          records
            .filter((r) => r.record_type !== 'DISBURSEMENT' && !r.is_deleted)
            .map(unifiedRecordToTransaction)
        );
      } catch (err) {
        if (active) {
          setSyncError(
            err instanceof Error
              ? `ไม่สามารถโหลดข้อมูลเอกสารการเงินจากแคชได้: ${err.message}`
              : 'ไม่สามารถโหลดข้อมูลเอกสารการเงินจากแคชได้'
          );
        }
      }
    };

    void loadFinanceCache();
    window.addEventListener(FINANCE_RECORDS_SYNC_EVENT, loadFinanceCache);
    return () => {
      active = false;
      window.removeEventListener(FINANCE_RECORDS_SYNC_EVENT, loadFinanceCache);
    };
  }, []);

  useEffect(() => {
    const loadProcurementWorkspace = () => {
      if (typeof window === 'undefined') return;
      try {
        const raw = window.localStorage.getItem(PROCUREMENT_WORKSPACE_STORAGE_KEY);
        if (!raw) {
          setProcurementWorkspace({});
          return;
        }
        const parsed = JSON.parse(raw) as Partial<ProjectWorkspaceData>;
        setProcurementWorkspace(parsed && typeof parsed === 'object' ? parsed : {});
      } catch (err) {
        setSyncError(
          err instanceof Error
            ? `ไม่สามารถอ่านข้อมูลระบบจัดซื้อหน้างานได้: ${err.message}`
            : 'ไม่สามารถอ่านข้อมูลระบบจัดซื้อหน้างานได้'
        );
      }
    };

    const loadFuelWorkspace = () => {
      if (typeof window === 'undefined') return;
      try {
        const raw = window.localStorage.getItem(FUEL_WORKSPACE_STORAGE_KEY);
        if (!raw) {
          setFuelWorkspace({});
          return;
        }
        const parsed = JSON.parse(raw) as Partial<FuelDatabase>;
        setFuelWorkspace(parsed && typeof parsed === 'object' ? parsed : {});
      } catch (err) {
        setSyncError(
          err instanceof Error
            ? `ไม่สามารถอ่านข้อมูลระบบน้ำมันและเครื่องจักรได้: ${err.message}`
            : 'ไม่สามารถอ่านข้อมูลระบบน้ำมันและเครื่องจักรได้'
        );
      }
    };

    loadProcurementWorkspace();
    loadFuelWorkspace();

    const handleStorage = (e: StorageEvent) => {
      if (e.key === PROCUREMENT_WORKSPACE_STORAGE_KEY) loadProcurementWorkspace();
      if (e.key === FUEL_WORKSPACE_STORAGE_KEY) loadFuelWorkspace();
    };

    window.addEventListener(PROCUREMENT_WORKSPACE_SYNC_EVENT, loadProcurementWorkspace);
    window.addEventListener(FUEL_WORKSPACE_SYNC_EVENT, loadFuelWorkspace);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(PROCUREMENT_WORKSPACE_SYNC_EVENT, loadProcurementWorkspace);
      window.removeEventListener(FUEL_WORKSPACE_SYNC_EVENT, loadFuelWorkspace);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const disbursements = propDisbursements.length > 0 ? propDisbursements : cachedDisbursements;
  const transactions = propTransactions.length > 0 ? propTransactions : cachedTransactions;

  const procurementProjects = procurementWorkspace.projects || [];
  const purchaseRequisitions = procurementWorkspace.purchaseRequisitions || [];
  const purchaseOrders = procurementWorkspace.purchaseOrders || [];
  const deliveryOrders = procurementWorkspace.deliveryOrders || [];
  const materialIssues = procurementWorkspace.materialIssues || [];
  const billingDocs = procurementWorkspace.billingDocs || [];
  const deductionDocs = procurementWorkspace.deductionDocs || [];
  const subcontracts = procurementWorkspace.subcontracts || [];
  const ipcDocs = procurementWorkspace.ipcDocs || [];
  const boqItems = procurementWorkspace.boqItems || [];
  const procurementPartners = procurementWorkspace.partners || [];

  const fuelDisbursements = fuelWorkspace.disbursements || [];
  const repairTickets = fuelWorkspace.repairTickets || [];
  const relocationRequests = fuelWorkspace.relocationRequests || [];

  const selectedDbm = useMemo(
    () => disbursements.find((d) => d.id === selectedDisbursementId),
    [disbursements, selectedDisbursementId]
  );

  const incomeTransactions = useMemo(
    () => transactions.filter((t) => t.debit > 0),
    [transactions]
  );

  const selectedIncomeTx = useMemo(
    () => incomeTransactions.find((t) => t.id === selectedIncomeTxId),
    [incomeTransactions, selectedIncomeTxId]
  );

  const whtDisbursements = useMemo(
    () => disbursements.filter((d) => (d.taxDeductionTotalAmount || 0) > 0),
    [disbursements]
  );

  const selectedPr: PurchaseRequisition | undefined = useMemo(
    () => purchaseRequisitions.find((p) => p.id === selectedPrId),
    [purchaseRequisitions, selectedPrId]
  );
  const selectedPo: PurchaseOrder | undefined = useMemo(
    () => purchaseOrders.find((p) => p.id === selectedPoId),
    [purchaseOrders, selectedPoId]
  );
  const selectedDo: DeliveryOrder | undefined = useMemo(
    () => deliveryOrders.find((d) => d.id === selectedDoId),
    [deliveryOrders, selectedDoId]
  );
  const selectedBilling: BillingAuditDoc | undefined = useMemo(
    () => billingDocs.find((b) => b.id === selectedBillingId),
    [billingDocs, selectedBillingId]
  );
  const selectedDeduct: ContractorDeductionDoc | undefined = useMemo(
    () => deductionDocs.find((d) => d.id === selectedDeductId),
    [deductionDocs, selectedDeductId]
  );
  const selectedSubcontract: SubcontractEntry | undefined = useMemo(
    () => subcontracts.find((s) => s.id === selectedSubcontractId),
    [subcontracts, selectedSubcontractId]
  );
  const selectedIpc: IpcPaymentDoc | undefined = useMemo(
    () => ipcDocs.find((i) => i.id === selectedIpcId),
    [ipcDocs, selectedIpcId]
  );
  const selectedBoqProject = useMemo(
    () => procurementProjects.find((p) => p.id === selectedBoqProjectId),
    [procurementProjects, selectedBoqProjectId]
  );
  const selectedFuelDisb: FuelDisbursement | undefined = useMemo(
    () => fuelDisbursements.find((f) => f.IDรายการ === selectedFuelDisbId),
    [fuelDisbursements, selectedFuelDisbId]
  );
  const selectedRepair: RepairTicket | undefined = useMemo(
    () => repairTickets.find((r) => r.id === selectedRepairId),
    [repairTickets, selectedRepairId]
  );
  const selectedRelocation: RelocationRequest | undefined = useMemo(
    () => relocationRequests.find((r) => r.id === selectedRelocationId),
    [relocationRequests, selectedRelocationId]
  );

  const resolveProjectName = useCallback(
    (projectId?: string, fallbackName = ''): string => {
      if (!projectId) return fallbackName;
      const hit =
        procurementProjects.find((p) => p.id === projectId) ||
        masterData.projects.find((p) => p.id === projectId);
      return hit?.name || fallbackName;
    },
    [procurementProjects, masterData.projects]
  );

  const applyCompanyByProject = useCallback(
    (projectId?: string, projectName?: string) => {
      const hitProc =
        (projectId && procurementProjects.find((p) => p.id === projectId)) ||
        (projectName && procurementProjects.find((p) => p.name === projectName));
      const hitMaster =
        (projectId && masterData.projects.find((p) => p.id === projectId)) ||
        (projectName && masterData.projects.find((p) => p.name === projectName));
      const hint = hitProc?.companyName || hitProc?.companyId || hitMaster?.companyCode;
      if (hint) {
        const matched = findMasterCompany(hint);
        if (matched.code) setSelectedCompanyKey(matched.code);
      }
    },
    [procurementProjects, masterData.projects]
  );

  const companyOptions = useMemo(() => {
    const set = new Set<string>();
    masterData.companies
      .filter((c) => c.isActive)
      .forEach((c) => {
        set.add(c.code || c.name);
      });
    (procurementWorkspace.companies || [])
      .filter((c) => c.isActive)
      .forEach((c) => {
        set.add(c.code || c.name);
      });
    companiesList.forEach((c) => {
      if (c) set.add(c);
    });
    disbursements.forEach((d) => {
      if (d.company) set.add(d.company);
    });
    if (set.size === 0) set.add('BTC');
    return Array.from(set);
  }, [masterData.companies, procurementWorkspace.companies, companiesList, disbursements]);

  const defaultCompanyKey = useMemo(() => {
    const company =
      masterData.companies.find((c) => c.isPrimary && c.isActive) ||
      masterData.companies.find((c) => c.isPrimary) ||
      masterData.companies.find((c) => c.isActive) ||
      masterData.companies[0];
    return company?.code || company?.name || '';
  }, [masterData.companies]);
  const effectiveCompanyKey = selectedCompanyKey || defaultCompanyKey;

  const currentCompany: CompanyInfo = useMemo(() => {
    return getDocumentCompanyInfo(effectiveCompanyKey);
  }, [effectiveCompanyKey, masterData]);

  const handleSelectDisbursement = (dbmId: string) => {
    setSelectedDisbursementId(dbmId);
    const hit = disbursements.find((d) => d.id === dbmId);
    if (hit?.company) {
      const code = findMasterCompany(hit.company).code;
      if (code) setSelectedCompanyKey(code);
    }
  };

  const handleSelectIncomeTx = (txId: string) => {
    setSelectedIncomeTxId(txId);
    const hit = incomeTransactions.find((t) => t.id === txId);
    if (hit?.company) {
      const code = findMasterCompany(hit.company).code;
      if (code) setSelectedCompanyKey(code);
    }
  };

  const handleSelectPr = (prId: string) => {
    setSelectedPrId(prId);
    const hit = purchaseRequisitions.find((p) => p.id === prId);
    if (hit) applyCompanyByProject(hit.projectId);
  };

  const handleSelectPo = (poId: string) => {
    setSelectedPoId(poId);
    const hit = purchaseOrders.find((p) => p.id === poId);
    if (hit) applyCompanyByProject(hit.projectId);
  };

  const handleSelectDo = (doId: string) => {
    setSelectedDoId(doId);
    const hit = deliveryOrders.find((d) => d.id === doId);
    if (hit) {
      if (hit.company) {
        const code = findMasterCompany(hit.company).code;
        if (code) {
          setSelectedCompanyKey(code);
          return;
        }
      }
      applyCompanyByProject(hit.projectId);
    }
  };

  const handleSelectBilling = (billId: string) => {
    setSelectedBillingId(billId);
    const hit = billingDocs.find((b) => b.id === billId);
    if (hit) applyCompanyByProject(hit.projectId);
  };

  const handleSelectDeduct = (dedId: string) => {
    setSelectedDeductId(dedId);
    const hit = deductionDocs.find((d) => d.id === dedId);
    if (hit) applyCompanyByProject(hit.projectId);
  };

  const handleSelectSubcontract = (subId: string) => {
    setSelectedSubcontractId(subId);
    const hit = subcontracts.find((s) => s.id === subId);
    if (hit) applyCompanyByProject(hit.projectId);
  };

  const handleSelectIpc = (ipcId: string) => {
    setSelectedIpcId(ipcId);
    const hit = ipcDocs.find((i) => i.id === ipcId);
    if (hit) applyCompanyByProject(hit.projectId);
  };

  const handleSelectBoqProject = (projId: string) => {
    setSelectedBoqProjectId(projId);
    applyCompanyByProject(projId);
  };

  const handleSelectFuelDisb = (fuelId: string) => {
    setSelectedFuelDisbId(fuelId);
    const hit = fuelDisbursements.find((f) => f.IDรายการ === fuelId);
    if (hit) applyCompanyByProject(undefined, hit.โครงการ);
  };

  const handleSelectRepair = (repId: string) => {
    setSelectedRepairId(repId);
    const hit = repairTickets.find((r) => r.id === repId);
    if (hit) applyCompanyByProject(undefined, hit.project);
  };

  const handleSelectRelocation = (relId: string) => {
    setSelectedRelocationId(relId);
    const hit = relocationRequests.find((r) => r.id === relId);
    if (hit) applyCompanyByProject(undefined, hit.toProject || hit.fromProject);
  };

  // Filter documents based on category and search
  const filteredDocs = useMemo(() => {
    return DOCUMENT_CATALOG.filter((doc) => {
      const matchCat = selectedCategory === 'all' || doc.category === selectedCategory;
      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        doc.title.toLowerCase().includes(q) ||
        doc.code.toLowerCase().includes(q) ||
        doc.purpose.toLowerCase().includes(q) ||
        doc.department.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [selectedCategory, searchQuery]);

  const activeDocMeta = useMemo(() => {
    return DOCUMENT_CATALOG.find((d) => d.id === activeDocId) || DOCUMENT_CATALOG[0];
  }, [activeDocId]);
  const hasOwnA4Page = activeDocId === 'disbursement_voucher' || activeDocId === 'subcontractor_contract';

  const handlePrint = () => {
    try {
      window.print();
    } catch (err) {
      setSyncError(
        err instanceof Error ? `ไม่สามารถสั่งพิมพ์เอกสารได้: ${err.message}` : 'ไม่สามารถสั่งพิมพ์เอกสารได้'
      );
    }
  };

  const selectedDbmPayee = useMemo(() => {
    if (!selectedDbm) return undefined;
    const target = (selectedDbm.payeeName || '').trim().toLowerCase();
    if (!target) return undefined;
    return masterData.payees.find(
      (p) =>
        p.name.trim().toLowerCase() === target ||
        (p.shopName && p.shopName.trim().toLowerCase() === target) ||
        (p.accountHolderName && p.accountHolderName.trim().toLowerCase() === target)
    );
  }, [selectedDbm, masterData.payees]);

  const [certSha256, setCertSha256] = useState<string>('');
  useEffect(() => {
    let active = true;
    if (!selectedDbm) {
      setCertSha256('');
      return;
    }
    computeDocumentSha256(selectedDbm)
      .then((hash) => {
        if (active) setCertSha256(hash);
      })
      .catch(() => {
        if (active) setCertSha256(selectedDbm.auditFingerprint || '');
      });
    return () => {
      active = false;
    };
  }, [selectedDbm]);

  return (
    <div className="space-y-4 pb-8 print:pb-0">
      {syncError && (
        <div className="print:hidden flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{syncError}</span>
          </div>
          <button
            type="button"
            onClick={() => setSyncError(null)}
            className="text-rose-700 font-semibold hover:underline cursor-pointer shrink-0"
          >
            ปิดแจ้งเตือน
          </button>
        </div>
      )}

      {/* Single Compact Top Control Bar */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
          {(
            [
              { id: 'all', label: 'ทั้งหมด' },
              { id: 'finance', label: 'ฝ่ายการเงิน' },
              { id: 'accounting_legal', label: 'ฝ่ายบัญชี & ภาษี' },
              { id: 'procurement', label: 'ฝ่ายจัดซื้อ' },
              { id: 'subcontract', label: 'ฝ่ายจ้างเหมา' },
              { id: 'fuel_fleet', label: 'น้ำมัน & เครื่องจักร' },
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                selectedCategory === cat.id
                  ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
          <div className="relative w-full sm:w-52">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="ค้นหาชื่อหรือรหัสเอกสาร..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 h-8 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
            />
          </div>

          <div className="flex items-center gap-1.5 bg-white border border-slate-200 px-2.5 h-8 rounded-lg text-xs max-w-[240px]">
            <Building className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="text-slate-500 hidden xl:inline shrink-0">บริษัท:</span>
            <select
              value={effectiveCompanyKey}
              onChange={(e) => setSelectedCompanyKey(e.target.value)}
              aria-label="เลือกหัวกระดาษบริษัท"
              className="bg-transparent font-medium text-slate-800 outline-none cursor-pointer truncate min-w-0"
            >
              <option value="">-- เลือกหัวกระดาษบริษัท --</option>
              {companyOptions.map((comp) => {
                const matchedMaster = masterData.companies.find(
                  (c) => c.code.toLowerCase() === comp.toLowerCase() || c.name === comp
                );
                const label =
                  matchedMaster && matchedMaster.name !== comp
                    ? `${comp} (${matchedMaster.name})`
                    : comp;
                return (
                  <option key={comp} value={comp}>
                    {label}
                  </option>
                );
              })}
            </select>
          </div>

          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-3.5 h-8 bg-[#009540] hover:bg-[#007f36] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>พิมพ์เอกสาร (Print A4)</span>
          </button>
        </div>
      </div>

      {/* Main Workspace Layout */}
      <div className="flex flex-col lg:flex-row gap-4 items-start">
        {/* Left Document Selector Sidebar */}
        <div className="w-full lg:w-72 shrink-0 bg-white border border-slate-200/90 rounded-xl p-2 space-y-1 print:hidden max-h-[820px] overflow-y-auto">
          <div className="px-2.5 py-1 text-[11px] font-medium text-slate-400">
            เลือกแบบฟอร์ม ({filteredDocs.length})
          </div>

          {filteredDocs.length === 0 ? (
            <div className="py-6 px-3 text-center text-xs text-slate-400 space-y-2">
              <div>ไม่พบแบบฟอร์มที่ค้นหา</div>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-[#005aa9] font-medium hover:underline cursor-pointer"
                >
                  ล้างคำค้นหา
                </button>
              )}
            </div>
          ) : (
            filteredDocs.map((doc) => {
              const Icon = doc.icon;
              const isActive = activeDocId === doc.id;
              return (
                <button
                  key={doc.id}
                  onClick={() => setActiveDocId(doc.id)}
                  className={`w-full flex items-start gap-2.5 p-2.5 rounded-lg text-left transition-colors cursor-pointer border ${
                    isActive
                      ? 'bg-blue-50/90 text-[#005aa9] border-blue-200 shadow-2xs'
                      : 'bg-white hover:bg-slate-50 text-slate-700 border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      isActive ? 'text-[#005aa9]' : 'text-slate-400'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-[11px] font-mono font-semibold shrink-0 ${
                          isActive ? 'text-[#005aa9]' : 'text-slate-500'
                        }`}
                      >
                        {doc.code}
                      </span>
                      <span className="text-xs font-semibold truncate">{doc.title}</span>
                    </div>
                    <p
                      className={`text-[11px] line-clamp-1 mt-0.5 ${
                        isActive ? 'text-slate-600' : 'text-slate-500'
                      }`}
                    >
                      {doc.purpose}
                    </p>
                  </div>
                  {isActive && (
                    <ChevronRight className="w-4 h-4 text-[#005aa9] shrink-0 self-center" />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Right Preview Sheet Area */}
        <div className="flex-1 w-full space-y-3 min-w-0">
          {/* Active Document Info Strip */}
          <div className="bg-white border border-slate-200/90 rounded-xl p-3 flex flex-col md:flex-row md:items-center justify-between gap-3 print:hidden">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-semibold text-[#005aa9] shrink-0">
                  {activeDocMeta.code}
                </span>
                <span className="text-slate-300">·</span>
                <h2 className="text-sm font-semibold text-slate-900 truncate">
                  {activeDocMeta.title}
                </h2>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {activeDocMeta.department} · {activeDocMeta.standardRef}
              </p>
            </div>

            {/* Real Data Linkage Selectors */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {(activeDocId === 'disbursement_voucher' ||
                activeDocId === 'payment_voucher' ||
                activeDocId === 'individual_cash_receipt' ||
                activeDocId === 'wht_50_twi' ||
                activeDocId === 'digital_certificate') && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500 whitespace-nowrap">
                    ดึงข้อมูลจากใบขอตั้งเบิก / ใบสำคัญจ่าย (PV):
                  </span>
                  <select
                    value={selectedDisbursementId}
                    onChange={(e) => handleSelectDisbursement(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-8 font-medium text-slate-800 text-xs outline-none cursor-pointer max-w-[240px] truncate"
                  >
                    <option value="blank">แบบฟอร์มเปล่า (Blank Form)</option>
                    {(activeDocId === 'wht_50_twi' && whtDisbursements.length > 0
                      ? whtDisbursements
                      : disbursements
                    )
                      .slice(0, 60)
                      .map((dbm) => (
                        <option key={dbm.id} value={dbm.id}>
                          {dbm.pvNo ? `${dbm.pvNo} · ` : ''}
                          {dbm.dbmNo} - {dbm.payeeName}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {activeDocId === 'receipt_voucher' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500 whitespace-nowrap">
                    ดึงข้อมูลรายรับจากสมุดรายรับ-รายจ่าย (GL):
                  </span>
                  <select
                    value={selectedIncomeTxId}
                    onChange={(e) => handleSelectIncomeTx(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-8 font-medium text-slate-800 text-xs outline-none cursor-pointer max-w-[260px] truncate"
                  >
                    <option value="blank">แบบฟอร์มเปล่า (Blank Form)</option>
                    {incomeTransactions.slice(0, 60).map((tx) => (
                      <option key={tx.id} value={tx.id}>
                        {tx.docNo || tx.date} - {tx.description} ({tx.debit.toLocaleString('th-TH')} บ.)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(activeDocId === 'purchase_requisition' || activeDocId === 'rfq_form') && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500 whitespace-nowrap">ดึงข้อมูลใบขอสั่งซื้อ (PR):</span>
                  <select
                    value={selectedPrId}
                    onChange={(e) => handleSelectPr(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-8 font-medium text-slate-800 text-xs outline-none cursor-pointer max-w-[260px] truncate"
                  >
                    <option value="blank">แบบฟอร์มเปล่า (Blank Form)</option>
                    {purchaseRequisitions.slice(0, 60).map((pr) => (
                      <option key={pr.id} value={pr.id}>
                        {pr.prNo} - {pr.requester} ({resolveProjectName(pr.projectId, pr.projectId)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(activeDocId === 'purchase_order' ||
                activeDocId === 'pa_approval' ||
                activeDocId === 'comparison_matrix') && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500 whitespace-nowrap">ดึงข้อมูลใบสั่งซื้อ (PO):</span>
                  <select
                    value={selectedPoId}
                    onChange={(e) => handleSelectPo(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-8 font-medium text-slate-800 text-xs outline-none cursor-pointer max-w-[260px] truncate"
                  >
                    <option value="blank">แบบฟอร์มเปล่า (Blank Form)</option>
                    {purchaseOrders.slice(0, 60).map((po) => (
                      <option key={po.id} value={po.id}>
                        {po.orderNo} - {po.supplier}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeDocId === 'delivery_note' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500 whitespace-nowrap">ดึงข้อมูลใบส่งของหน้างาน (DO):</span>
                  <select
                    value={selectedDoId}
                    onChange={(e) => handleSelectDo(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-8 font-medium text-slate-800 text-xs outline-none cursor-pointer max-w-[260px] truncate"
                  >
                    <option value="blank">แบบฟอร์มเปล่า (Blank Form)</option>
                    {deliveryOrders.slice(0, 60).map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.receiptNo} - {d.supplier} ({d.deliveryDate})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeDocId === 'supplier_billing_slip' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500 whitespace-nowrap">ดึงข้อมูลใบรับวางบิล (VR/FRT):</span>
                  <select
                    value={selectedBillingId}
                    onChange={(e) => handleSelectBilling(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-8 font-medium text-slate-800 text-xs outline-none cursor-pointer max-w-[260px] truncate"
                  >
                    <option value="blank">แบบฟอร์มเปล่า (Blank Form)</option>
                    {billingDocs.slice(0, 60).map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.docNo} - {b.supplier} ({b.totalNet.toLocaleString('th-TH')} บ.)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeDocId === 'material_backcharge' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500 whitespace-nowrap">ดึงข้อมูลใบหักผู้รับเหมา (DED):</span>
                  <select
                    value={selectedDeductId}
                    onChange={(e) => handleSelectDeduct(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-8 font-medium text-slate-800 text-xs outline-none cursor-pointer max-w-[260px] truncate"
                  >
                    <option value="blank">แบบฟอร์มเปล่า (Blank Form)</option>
                    {deductionDocs.slice(0, 60).map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.docNo} - {d.contractor} ({d.agreedTotal.toLocaleString('th-TH')} บ.)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(activeDocId === 'sa_approval' || activeDocId === 'subcontractor_contract') && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500 whitespace-nowrap">ดึงข้อมูลสัญญาจ้างเหมา (SA):</span>
                  <select
                    value={selectedSubcontractId}
                    onChange={(e) => handleSelectSubcontract(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-8 font-medium text-slate-800 text-xs outline-none cursor-pointer max-w-[260px] truncate"
                  >
                    <option value="blank">แบบฟอร์มเปล่า (Blank Form)</option>
                    {subcontracts.slice(0, 60).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.contractNo} - {s.contractor}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeDocId === 'subcontractor_billing' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500 whitespace-nowrap">ดึงข้อมูลใบเบิกงวด (IPC):</span>
                  <select
                    value={selectedIpcId}
                    onChange={(e) => handleSelectIpc(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-8 font-medium text-slate-800 text-xs outline-none cursor-pointer max-w-[260px] truncate"
                  >
                    <option value="blank">แบบฟอร์มเปล่า (Blank Form)</option>
                    {ipcDocs.slice(0, 60).map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.docNo} - {i.contractor} ({i.netPayable.toLocaleString('th-TH')} บ.)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeDocId === 'project_boq' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500 whitespace-nowrap">ดึงข้อมูล BOQ โครงการ:</span>
                  <select
                    value={selectedBoqProjectId}
                    onChange={(e) => handleSelectBoqProject(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-8 font-medium text-slate-800 text-xs outline-none cursor-pointer max-w-[260px] truncate"
                  >
                    <option value="blank">แบบฟอร์มเปล่า (Blank Form)</option>
                    {procurementProjects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} - {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeDocId === 'fuel_disbursement_slip' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500 whitespace-nowrap">ดึงข้อมูลใบเบิกน้ำมัน:</span>
                  <select
                    value={selectedFuelDisbId}
                    onChange={(e) => handleSelectFuelDisb(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-8 font-medium text-slate-800 text-xs outline-none cursor-pointer max-w-[260px] truncate"
                  >
                    <option value="blank">แบบฟอร์มเปล่า (Blank Form)</option>
                    {fuelDisbursements.slice(0, 60).map((f) => (
                      <option key={f.IDรายการ} value={f.IDรายการ}>
                        {f.IDรายการ} - {f.ทะเบียน} ({f.จำนวนที่จ่าย} {f.หน่วยนับ})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeDocId === 'work_order_slip' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500 whitespace-nowrap">ดึงข้อมูลใบสั่งซ่อม (WO):</span>
                  <select
                    value={selectedRepairId}
                    onChange={(e) => handleSelectRepair(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-8 font-medium text-slate-800 text-xs outline-none cursor-pointer max-w-[260px] truncate"
                  >
                    <option value="blank">แบบฟอร์มเปล่า (Blank Form)</option>
                    {repairTickets.slice(0, 60).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.workOrderNo || r.ticketNo} - {r.vehiclePlate} ({r.status})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeDocId === 'asset_relocation_slip' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500 whitespace-nowrap">ดึงข้อมูลใบย้ายเครื่องจักร (REL):</span>
                  <select
                    value={selectedRelocationId}
                    onChange={(e) => handleSelectRelocation(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 h-8 font-medium text-slate-800 text-xs outline-none cursor-pointer max-w-[260px] truncate"
                  >
                    <option value="blank">แบบฟอร์มเปล่า (Blank Form)</option>
                    {relocationRequests.slice(0, 60).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.relocationNo} - {r.vehiclePlate} ({r.fromProject} → {r.toProject})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Document Sheet Display (Simulated A4 Paper) */}
          <div className="form-preview-stage p-2 sm:p-5 rounded-xl border overflow-x-auto print:p-0 print:border-none print:shadow-none">
            {activeDocId === 'disbursement_voucher' && (
              <div className="print:hidden mb-3 flex justify-center">
                <div className="max-w-full rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-xs">
                  <DBMPrintModeSelector mode={dbmPrintMode} onChange={setDbmPrintMode} />
                </div>
              </div>
            )}
            <div
              className={`doc-print-sheet form-paper-frame${
                hasOwnA4Page ? ' form-paper-frame--own-page' : ''
              } mx-auto bg-white rounded-sm overflow-x-auto print:overflow-visible print:shadow-none print:max-w-none print:rounded-none`}
            >
              {/* 1. DBM */}
              {activeDocId === 'disbursement_voucher' && (
                <DBMTemplate
                  company={currentCompany}
                  disbursement={selectedDbm || undefined}
                  embedded
                  printMode={dbmPrintMode}
                  onPrintModeChange={setDbmPrintMode}
                  showControlBar={false}
                  showPrintButton={false}
                />
              )}

              {/* 2. PV */}
              {activeDocId === 'payment_voucher' && (
                <PaymentVoucherTemplate
                  company={currentCompany}
                  pvNo={selectedDbm?.pvNo || ''}
                  pvDate={selectedDbm?.paymentDate || selectedDbm?.entryDate || ''}
                  dbmNo={selectedDbm?.dbmNo || ''}
                  refDocNo={selectedDbm?.refDocNo || ''}
                  payeeName={selectedDbm?.payeeName || ''}
                  payeeTaxId={selectedDbm?.payeeTaxId || selectedDbmPayee?.taxId || ''}
                  payeeBranch={selectedDbm?.payeeBranch || selectedDbmPayee?.branch || ''}
                  payeeAddress={selectedDbm?.payeeAddress || selectedDbmPayee?.address || ''}
                  payeeBank={
                    selectedDbm?.payeeBankAccount
                      ? `${selectedDbm.payeeBankName || ''} ${selectedDbm.payeeBankAccount}`.trim()
                      : ''
                  }
                  projectName={selectedDbm?.project || ''}
                  expenseType={selectedDbm?.expenseType || ''}
                  payerAccount={selectedDbm?.payerAccount || ''}
                  chequeNo={selectedDbm?.chequeNo || ''}
                  taxInvoiceNo={selectedDbm?.taxInvoiceNo || ''}
                  whtCertNo={selectedDbm?.whtCertNo || ''}
                  description={
                    selectedDbm?.items && selectedDbm.items.length > 0
                      ? selectedDbm.items.map((i) => i.description).filter(Boolean).join(', ')
                      : selectedDbm?.expenseType || ''
                  }
                  items={
                    selectedDbm?.items?.map((i) => ({
                      description: i.description,
                      quantity: i.quantity || 1,
                      unitPrice: i.unitPrice,
                      amount: i.amount,
                    })) || []
                  }
                  grossAmount={
                    selectedDbm
                      ? selectedDbm.subTotalAmount && selectedDbm.subTotalAmount > 0
                        ? selectedDbm.subTotalAmount
                        : Math.max(0, selectedDbm.totalAmount - (selectedDbm.vatTotalAmount || 0))
                      : 0
                  }
                  vatAmount={selectedDbm?.vatTotalAmount || 0}
                  whtAmount={selectedDbm?.taxDeductionTotalAmount || 0}
                  retentionAmount={selectedDbm?.retentionTotalAmount || 0}
                  netPaid={selectedDbm ? selectedDbm.transferAmount || selectedDbm.totalAmount || 0 : 0}
                  paymentMethod={selectedDbm?.paymentMethod || ''}
                  isPaid={selectedDbm?.status === 'paid'}
                  paidDate={selectedDbm?.paymentDate || ''}
                  financeRecordedBy={selectedDbm?.financeRecordedBy || ''}
                  approvalMode={selectedDbm?.approvalMode || ''}
                  signerOfficer={selectedDbm?.recordedBy || '........................................'}
                  signerAuditor={selectedDbm?.reviewerName || '........................................'}
                  signerManager={selectedDbm?.approverName || '........................................'}
                  requesterDate={selectedDbm?.entryDate || ''}
                  reviewerDate={selectedDbm?.reviewedAt || ''}
                  approverDate={selectedDbm?.approvedAt || ''}
                  payerDate={selectedDbm?.paymentDate || ''}
                  reviewerIsActing={selectedDbm?.reviewerIsActing}
                  reviewerActualSigner={selectedDbm?.reviewerActualSigner}
                  approverIsActing={selectedDbm?.approverIsActing}
                  approverActualSigner={selectedDbm?.approverActualSigner}
                  requesterSignature={selectedDbm?.requesterSignature || ''}
                  reviewerSignature={selectedDbm?.reviewerSignature || ''}
                  approverSignature={selectedDbm?.approverSignature || ''}
                  payerSignature={selectedDbm?.financeSignature || ''}
                />
              )}

              {/* 3. RV */}
              {activeDocId === 'receipt_voucher' && (
                <ReceiptVoucherTemplate
                  company={currentCompany}
                  rvNo={selectedIncomeTx?.docNo || ''}
                  rvDate={selectedIncomeTx?.date || ''}
                  refDocNo={selectedIncomeTx?.refDocNo || ''}
                  payerName={selectedIncomeTx?.payeeName || selectedIncomeTx?.description || ''}
                  projectName={selectedIncomeTx?.project || ''}
                  depositAccount={selectedIncomeTx?.account || ''}
                  category={selectedIncomeTx?.category || ''}
                  description={selectedIncomeTx?.description || ''}
                  netReceived={selectedIncomeTx?.debit || 0}
                  grossAmount={selectedIncomeTx?.debit || 0}
                  isReconciled={
                    selectedIncomeTx
                      ? selectedIncomeTx.status === 'reconciled' || selectedIncomeTx.status === 'cleared'
                      : false
                  }
                  reconciledAt={
                    selectedIncomeTx?.reconciledAt
                      ? new Date(selectedIncomeTx.reconciledAt).toLocaleDateString('th-TH')
                      : ''
                  }
                  remarks={selectedIncomeTx?.remarks || ''}
                  signerOfficer={selectedIncomeTx?.recordedBy || '........................................'}
                  signerReconciler={selectedIncomeTx?.reconciledBy || '........................................'}
                />
              )}

              {/* 4. REC-IND */}
              {activeDocId === 'individual_cash_receipt' && (
                <IndividualCashReceiptTemplate
                  company={currentCompany}
                  docNo={selectedDbm?.pvNo || selectedDbm?.dbmNo || ''}
                  refPvNo={selectedDbm?.pvNo || ''}
                  refDbmNo={selectedDbm?.dbmNo || ''}
                  receiptDate={selectedDbm?.paymentDate || selectedDbm?.entryDate || ''}
                  projectName={selectedDbm?.project || ''}
                  payeeName={selectedDbm?.payeeName || ''}
                  payeeIdCard={selectedDbmPayee?.taxId || ''}
                  payeeBankAccount={
                    selectedDbm?.payeeBankAccount
                      ? `${selectedDbm.payeeBankName || ''} ${selectedDbm.payeeBankAccount}`.trim()
                      : ''
                  }
                  items={
                    selectedDbm?.items?.map((i) => ({
                      description: i.description,
                      quantity: i.quantity || 1,
                      unitPrice: i.unitPrice || i.amount,
                      amount: i.amount,
                    })) || []
                  }
                  grossAmount={selectedDbm?.totalAmount || 0}
                  whtAmount={selectedDbm?.taxDeductionTotalAmount || 0}
                  netPaid={selectedDbm ? selectedDbm.transferAmount || selectedDbm.totalAmount || 0 : 0}
                  payerOfficerName={selectedDbm?.financeRecordedBy || '........................................'}
                  approverName={selectedDbm?.approverName || '........................................'}
                  payerSignature={selectedDbm?.financeSignature}
                  approverSignature={selectedDbm?.approverSignature}
                />
              )}

              {/* 5. 50 ทวิ */}
              {activeDocId === 'wht_50_twi' &&
                (() => {
                  const resolvedTaxId = selectedDbm?.payeeTaxId || selectedDbmPayee?.taxId || '';
                  const resolvedEntityType =
                    selectedDbm?.payeeEntityType ||
                    selectedDbmPayee?.entityType ||
                    detectPayeeEntityType(selectedDbm?.payeeName, resolvedTaxId);
                  const resolvedFormType = selectedDbm
                    ? selectedDbm.whtFormType === 'pnd3'
                      ? 'ภ.ง.ด.3'
                      : selectedDbm.whtFormType === 'pnd53'
                      ? 'ภ.ง.ด.53'
                      : resolvedEntityType === 'individual'
                      ? 'ภ.ง.ด.3'
                      : 'ภ.ง.ด.53'
                    : '';
                  const resolvedIncomeAmount = selectedDbm
                    ? selectedDbm.subTotalAmount && selectedDbm.subTotalAmount > 0
                      ? selectedDbm.subTotalAmount
                      : selectedDbm.totalAmount
                    : 0;
                  const resolvedWht = selectedDbm?.taxDeductionTotalAmount || 0;
                  const computedRate =
                    resolvedIncomeAmount > 0 && resolvedWht > 0
                      ? Number(((resolvedWht / resolvedIncomeAmount) * 100).toFixed(2))
                      : 0;
                  return (
                    <WithholdingTax50TwiTemplate
                      company={currentCompany}
                      bookNo={selectedDbm?.whtBookNo || ''}
                      docNo={selectedDbm?.whtCertNo || selectedDbm?.pvNo || selectedDbm?.dbmNo || ''}
                      docDate={selectedDbm?.paymentDate || selectedDbm?.entryDate || ''}
                      payeeName={selectedDbm?.payeeName || ''}
                      payeeTaxId={resolvedTaxId}
                      payeeBranch={selectedDbm?.payeeBranch || selectedDbmPayee?.branch || ''}
                      payeeAddress={selectedDbm?.payeeAddress || selectedDbmPayee?.address || ''}
                      incomeType={selectedDbm?.whtIncomeType || ''}
                      incomeDescription={selectedDbm?.expenseType || ''}
                      incomeAmount={resolvedIncomeAmount}
                      taxRate={computedRate}
                      taxAmount={resolvedWht}
                      taxFormType={resolvedFormType}
                    />
                  );
                })()}

              {/* 6. CERT */}
              {activeDocId === 'digital_certificate' && (
                <DigitalCertificateTemplate
                  company={currentCompany}
                  envelopeId={selectedDbm?.auditCertificateId || selectedDbm?.pvNo || selectedDbm?.dbmNo || ''}
                  docTitle={
                    selectedDbm
                      ? `${selectedDbm.dbmNo}${selectedDbm.pvNo ? ` / ${selectedDbm.pvNo}` : ''} - ${selectedDbm.payeeName}`
                      : ''
                  }
                  createdTime={selectedDbm?.requesterSignedAt || selectedDbm?.entryDate || ''}
                  completedTime={selectedDbm?.paidAt || selectedDbm?.approvedAt || selectedDbm?.paymentDate || ''}
                  sha256={certSha256}
                  creatorName={selectedDbm?.recordedBy || ''}
                  statusLabel={
                    selectedDbm
                      ? selectedDbm.status === 'paid'
                        ? 'VERIFIED & PAID (SHA-256)'
                        : selectedDbm.status === 'approved'
                        ? 'APPROVED'
                        : selectedDbm.status.toUpperCase()
                      : ''
                  }
                  signers={
                    selectedDbm
                      ? [
                          ...(selectedDbm.recordedBy
                            ? [
                                {
                                  name: selectedDbm.recordedBy,
                                  role: 'ผู้ขอตั้งเบิก (Requester)',
                                  status: selectedDbm.requesterSignature
                                    ? '✓ ลงลายมือชื่ออิเล็กทรอนิกส์แล้ว'
                                    : 'บันทึกคำขอเบิก',
                                  timestamp: selectedDbm.requesterSignedAt || selectedDbm.entryDate,
                                  method: selectedDbm.requesterSignature ? 'Canvas Signature' : 'System Auth',
                                  hash: certSha256 ? certSha256.slice(0, 16) : '-',
                                },
                              ]
                            : []),
                          ...(selectedDbm.reviewerName
                            ? [
                                {
                                  name: selectedDbm.reviewerName,
                                  role: 'ผู้ตรวจสอบ (Reviewer)',
                                  status: '✓ ตรวจสอบแล้ว',
                                  timestamp: selectedDbm.reviewedAt,
                                  method: selectedDbm.reviewerSignature ? 'Canvas Signature' : 'System Auth',
                                  hash: certSha256 ? certSha256.slice(0, 16) : '-',
                                },
                              ]
                            : []),
                          ...(selectedDbm.approverName
                            ? [
                                {
                                  name: selectedDbm.approverName,
                                  role: 'ผู้อนุมัติ (Approver)',
                                  status: '✓ อนุมัติสั่งจ่ายแล้ว',
                                  timestamp: selectedDbm.approvedAt,
                                  method: selectedDbm.approverSignature ? 'Canvas Signature' : 'System Auth',
                                  hash: certSha256 ? certSha256.slice(0, 16) : '-',
                                },
                              ]
                            : []),
                          ...(selectedDbm.financeRecordedBy
                            ? [
                                {
                                  name: selectedDbm.financeRecordedBy,
                                  role: 'ฝ่ายการเงิน (Treasury)',
                                  status: '✓ บันทึกโอนจ่าย & ลง GL แล้ว',
                                  timestamp: selectedDbm.paidAt || selectedDbm.paymentDate,
                                  method: selectedDbm.financeSignature ? 'Canvas Signature' : 'Bank Slip / PV',
                                  hash: certSha256 ? certSha256.slice(0, 16) : '-',
                                },
                              ]
                            : []),
                        ]
                      : []
                  }
                />
              )}

              {/* 7. Backcharge */}
              {activeDocId === 'material_backcharge' && (() => {
                const matchedDos = selectedDeduct
                  ? deliveryOrders.filter((d) => selectedDeduct.deliveryOrderIds.includes(d.id))
                  : [];
                const backchargeItems = matchedDos.flatMap((d) =>
                  d.lines.map((l) => ({
                    doNo: d.receiptNo,
                    poNo: d.orderNo || '-',
                    deliveryDate: d.deliveryDate,
                    description: l.description,
                    refNo: `${d.receiptNo}${d.orderNo ? ` / ${d.orderNo}` : ''}`,
                    qty: l.quantity,
                    unit: l.unit,
                    unitPrice: l.contractorRateInclVat || l.unitPriceExclVat,
                    amount: l.quantity * (l.contractorRateInclVat || l.unitPriceExclVat),
                  }))
                );
                const subRef = selectedDeduct
                  ? subcontracts.find((s) => s.contractor === selectedDeduct.contractor && s.projectId === selectedDeduct.projectId)?.contractNo || ''
                  : '';
                const agreedTotal = selectedDeduct?.agreedTotal || selectedDeduct?.calculatedTotal || 0;
                const calcTotal = selectedDeduct?.calculatedTotal || agreedTotal;
                return (
                  <MaterialBackchargeTemplate
                    company={currentCompany}
                    backchargeNo={selectedDeduct?.docNo || ''}
                    date={selectedDeduct?.deductDate || ''}
                    subcontractNo={subRef || selectedDeduct?.deductPeriod || ''}
                    deductPeriod={selectedDeduct?.deductPeriod || ''}
                    docCountText={matchedDos.length > 0 ? `${matchedDos.length} บิลส่งของ (${backchargeItems.length} รายการ)` : undefined}
                    contractorName={selectedDeduct?.contractor || ''}
                    targetPayeeName={selectedDeduct?.targetPayeeName || ''}
                    projectName={selectedDeduct ? resolveProjectName(selectedDeduct.projectId) : ''}
                    items={backchargeItems}
                    calculatedTotal={calcTotal}
                    diffAmount={agreedTotal - calcTotal}
                    totalBackchargeAmount={agreedTotal}
                    notes={selectedDeduct?.notes || ''}
                  />
                );
              })()}

              {/* 8. Supplier Billing Slip */}
              {activeDocId === 'supplier_billing_slip' && (() => {
                const matchedDos = selectedBilling
                  ? deliveryOrders.filter((d) => selectedBilling.deliveryOrderIds.includes(d.id))
                  : [];
                const supplierPartner = selectedBilling
                  ? procurementPartners.find((p) => p.name === selectedBilling.supplier)
                  : undefined;
                const creditDays = supplierPartner?.creditDays || 0;
                const billingItems = matchedDos.map((d) => {
                  const preVat = d.lines.reduce(
                    (sum, l) => sum + l.quantity * l.unitPriceExclVat - (l.discount || 0),
                    0
                  );
                  return {
                    date: d.deliveryDate,
                    taxInvNo: selectedBilling?.invoiceNo || d.vendorInvoiceNo || '',
                    doNo: d.receiptNo,
                    poNo: d.orderNo || '-',
                    description: d.lines.map((l) => l.description).join(', ') || d.boqCodeOrLabel || '-',
                    amount: preVat,
                  };
                });
                const isFreight = selectedBilling?.billingLeg === 'freight' || selectedBilling?.docNo?.startsWith('FRT-');
                const resolvedVendorBranch =
                  selectedBilling?.partnerSnapshot?.branchName ||
                  selectedBilling?.partnerSnapshot?.branchCode ||
                  supplierPartner?.branchName ||
                  supplierPartner?.branchCode ||
                  '';
                const resolvedVendorPnd =
                  selectedBilling?.partnerSnapshot?.pndForm ||
                  (supplierPartner?.taxEntityType === 'INDIVIDUAL'
                    ? 'ภ.ง.ด.3'
                    : supplierPartner?.taxEntityType
                    ? 'ภ.ง.ด.53'
                    : '');
                return (
                  <SupplierBillingSlipTemplate
                    company={currentCompany}
                    billingNo={selectedBilling?.docNo || ''}
                    invoiceNo={selectedBilling?.invoiceNo || ''}
                    billingPeriod={selectedBilling?.billingPeriod || ''}
                    billDate={selectedBilling?.billDate || ''}
                    receivedDate={selectedBilling?.receivedDate || selectedBilling?.billDate || ''}
                    dueDate={selectedBilling?.scheduledPayDate || selectedBilling?.dueDate || ''}
                    statusText={selectedBilling?.status || ''}
                    rrNo={selectedBilling?.rrNo || ''}
                    paidDate={selectedBilling?.paidDate || ''}
                    paymentMethod={selectedBilling?.paymentMethod || ''}
                    instrumentNo={selectedBilling?.instrumentNo || ''}
                    instrumentDueDate={selectedBilling?.instrumentDueDate || ''}
                    vendorName={selectedBilling?.supplier || ''}
                    vendorTaxId={selectedBilling?.partnerSnapshot?.taxId || supplierPartner?.taxId || ''}
                    vendorBranch={resolvedVendorBranch}
                    vendorPnd={resolvedVendorPnd}
                    isVatRegistered={selectedBilling?.partnerSnapshot?.isVatRegistered ?? supplierPartner?.isVatRegistered}
                    isPartnerSnapshot={Boolean(selectedBilling?.partnerSnapshot)}
                    creditDays={creditDays}
                    projectName={selectedBilling ? resolveProjectName(selectedBilling.projectId) : ''}
                    items={billingItems}
                    subTotal={selectedBilling?.totalPreVat || 0}
                    hasVat={selectedBilling?.hasVat ?? true}
                    vatAmount={selectedBilling?.vatAmount || 0}
                    whtRate={selectedBilling?.whtRate || 0}
                    whtAmount={selectedBilling?.whtAmount || 0}
                    grandTotal={selectedBilling?.totalNet || 0}
                    netPayable={
                      selectedBilling
                        ? Math.max(0, (selectedBilling.totalNet || 0) - (selectedBilling.whtAmount || 0))
                        : 0
                    }
                    notes={selectedBilling?.notes || ''}
                    poAuditOverrideNote={selectedBilling?.poAuditOverrideNote || ''}
                    isFreight={isFreight}
                  />
                );
              })()}

              {/* 10. RFQ */}
              {activeDocId === 'rfq_form' && (
                <RFQFormTemplate
                  company={currentCompany}
                  docNo={selectedPr ? `RFQ-${selectedPr.prNo}` : ''}
                  docDate={selectedPr?.requestDate || ''}
                  dueDate={selectedPr?.neededDate || ''}
                  projectName={selectedPr ? resolveProjectName(selectedPr.projectId) : ''}
                  projectCode={
                    selectedPr
                      ? procurementProjects.find((p) => p.id === selectedPr.projectId)?.code || ''
                      : ''
                  }
                  deliveryLocation={selectedPr ? resolveProjectName(selectedPr.projectId) : ''}
                  items={
                    selectedPr?.lines.map((l) => ({
                      description: l.description,
                      spec: l.itemCode ? `รหัส: ${l.itemCode}` : undefined,
                      qty: l.requestedQty,
                      unit: l.unit,
                    })) || []
                  }
                />
              )}

              {/* 11. Comparison Matrix */}
              {activeDocId === 'comparison_matrix' && (() => {
                const proj = selectedPo
                  ? procurementProjects.find((p) => p.id === selectedPo.projectId)
                  : undefined;
                return (
                  <ComparisonMatrixTemplate
                    company={currentCompany}
                    docNo={selectedPo ? `CMP-${selectedPo.orderNo}` : ''}
                    docDate={selectedPo?.orderDate || ''}
                    projectName={proj?.name || ''}
                    projectCode={proj?.code || ''}
                    categoryLabel={selectedPo?.materialTrack || ''}
                    budget={proj?.budgetTotal || 0}
                    vendors={
                      selectedPo
                        ? [selectedPo.supplier, 'ผู้เสนอราคารายที่ 2', 'ผู้เสนอราคารายที่ 3']
                        : ['ผู้เสนอราคารายที่ 1', 'ผู้เสนอราคารายที่ 2', 'ผู้เสนอราคารายที่ 3']
                    }
                    summaryText={selectedPo?.notes || ''}
                  />
                );
              })()}

              {/* 12. PA Approval */}
              {activeDocId === 'pa_approval' && (() => {
                const paItems =
                  selectedPo?.lines.map((l) => {
                    const price = l.unitPriceExclVat ?? (l.unitPriceInclVat ? l.unitPriceInclVat / 1.07 : 0);
                    return {
                      description: l.description,
                      qty: l.orderedQty,
                      unit: l.unit,
                      unitPrice: price,
                      amount: l.orderedQty * price,
                    };
                  }) || [];
                const subTotal = paItems.reduce((s, it) => s + it.amount, 0);
                const vatAmount = selectedPo?.vatMode === 'NO_VAT' ? 0 : subTotal * 0.07;
                return (
                  <PAApprovalTemplate
                    company={currentCompany}
                    paNo={selectedPo ? `PA-${selectedPo.orderNo}` : ''}
                    docDate={selectedPo?.orderDate || ''}
                    vendorName={selectedPo?.supplier || ''}
                    projectName={selectedPo ? resolveProjectName(selectedPo.projectId) : ''}
                    comparisonRef={selectedPo?.prNos?.join(', ') || ''}
                    deliveryLocation={selectedPo ? resolveProjectName(selectedPo.projectId) : ''}
                    creditTerm={selectedPo?.paymentTermText || ''}
                    items={paItems}
                    subTotal={subTotal}
                    vatAmount={vatAmount}
                    grandTotal={subTotal + vatAmount}
                  />
                );
              })()}

              {/* 13. SA Approval */}
              {activeDocId === 'sa_approval' && (() => {
                const subTotal =
                  selectedSubcontract?.lines.reduce(
                    (sum, l) => sum + l.contractQty * l.unitPrice,
                    0
                  ) || 0;
                const retPct = selectedSubcontract?.retentionRatePct || 0;
                const installments = selectedSubcontract
                  ? selectedSubcontract.lines.map((l, idx) => {
                      const amt = l.contractQty * l.unitPrice;
                      const ret = (amt * retPct) / 100;
                      const pct = subTotal > 0 ? `${((amt / subTotal) * 100).toFixed(1)}%` : '-';
                      return {
                        no: idx + 1,
                        description: l.description,
                        percent: pct,
                        amount: amt,
                        retention: ret,
                        net: amt - ret,
                      };
                    })
                  : [];
                return (
                  <SAApprovalTemplate
                    company={currentCompany}
                    saNo={selectedSubcontract?.contractNo || ''}
                    docDate={selectedSubcontract?.contractDate || ''}
                    contractorName={selectedSubcontract?.contractor || ''}
                    projectName={
                      selectedSubcontract ? resolveProjectName(selectedSubcontract.projectId) : ''
                    }
                    workDescription={selectedSubcontract?.title || ''}
                    workDuration={
                      selectedSubcontract?.workStartDate && selectedSubcontract?.workEndDate
                        ? `${selectedSubcontract.workStartDate} ถึง ${selectedSubcontract.workEndDate}`
                        : ''
                    }
                    installments={installments}
                  />
                );
              })()}

              {/* 13. Subcontractor Contract */}
              {activeDocId === 'subcontractor_contract' && (() => {
                const contractorPartner = selectedSubcontract
                  ? procurementPartners.find((p) => p.name === selectedSubcontract.contractor)
                  : undefined;
                const proj = selectedSubcontract
                  ? procurementProjects.find((p) => p.id === selectedSubcontract.projectId)
                  : undefined;
                const totalAmount =
                  selectedSubcontract?.lines.reduce(
                    (sum, l) => sum + l.contractQty * l.unitPrice,
                    0
                  ) || 0;
                const dailyPenalty =
                  selectedSubcontract?.penaltyRatePct && totalAmount > 0
                    ? Math.round((totalAmount * selectedSubcontract.penaltyRatePct) / 100)
                    : 0;
                return (
                  <SubcontractorContractTemplate
                    company={currentCompany}
                    contractNo={selectedSubcontract?.contractNo || ''}
                    category={selectedSubcontract?.category || 'construction'}
                    projectCode={proj?.code || ''}
                    projectName={proj?.name || ''}
                    contractDate={selectedSubcontract?.contractDate || ''}
                    employerName={currentCompany.name}
                    employerAddress={currentCompany.address}
                    contractorName={selectedSubcontract?.contractor || ''}
                    contractorTaxId={contractorPartner?.taxId || ''}
                    contractorRep={
                      selectedSubcontract?.contractorSignatory || contractorPartner?.contactPerson || ''
                    }
                    contractorAddress={contractorPartner?.address || ''}
                    title={selectedSubcontract?.title || ''}
                    workScope={selectedSubcontract?.title || ''}
                    kmRange={selectedSubcontract?.kmRange || ''}
                    vatMode={selectedSubcontract?.vatMode || 'NO_VAT'}
                    contractAmount={totalAmount}
                    creditDays={selectedSubcontract?.creditDays || 0}
                    advancePct={selectedSubcontract?.advancePct || 0}
                    paymentDueDay={selectedSubcontract?.creditDays || 0}
                    retentionPercent={selectedSubcontract?.retentionRatePct || 0}
                    retentionReturnMonths={selectedSubcontract?.warrantyMonths || 0}
                    warrantyMonths={selectedSubcontract?.warrantyMonths}
                    startDate={selectedSubcontract?.workStartDate || ''}
                    endDate={selectedSubcontract?.workEndDate || ''}
                    penaltyRatePct={selectedSubcontract?.penaltyRatePct}
                    dailyPenalty={dailyPenalty}
                    notes={selectedSubcontract?.notes || ''}
                    boqLines={
                      selectedSubcontract?.lines.map((l) => ({
                        itemCode: l.itemCode,
                        description: l.description,
                        unit: l.unit,
                        contractQty: l.contractQty,
                        unitPrice: l.unitPrice,
                      })) || []
                    }
                    showControlBar={false}
                    embedded
                  />
                );
              })()}

              {/* 15. Delivery Note (GRN) */}
              {activeDocId === 'delivery_note' && (() => {
                const linkedPo = selectedDo
                  ? purchaseOrders.find(
                      (p) => p.id === selectedDo.poId || p.orderNo === selectedDo.orderNo
                    )
                  : undefined;
                const grnItems =
                  selectedDo?.lines.map((line) => {
                    const poLine = linkedPo?.lines.find(
                      (pl) => pl.id === line.poLineId || pl.description === line.description
                    );
                    return {
                      description: line.description,
                      orderedQty: poLine ? poLine.orderedQty : line.quantity,
                      receivedQty: line.quantity,
                      unit: line.unit,
                      status:
                        selectedDo.verificationStatus === 'VERIFIED'
                          ? 'ตรวจรับครบ'
                          : selectedDo.verificationStatus === 'REVISION_REQUIRED'
                          ? 'รอแก้ไข'
                          : 'รอตรวจ',
                      qcNote: selectedDo.notes || '-',
                    };
                  }) || [];
                return (
                  <DeliveryNoteTemplate
                    company={currentCompany}
                    grnNo={selectedDo?.receiptNo || ''}
                    docDate={selectedDo?.deliveryDate || ''}
                    vendorName={selectedDo?.supplier || ''}
                    projectName={selectedDo ? resolveProjectName(selectedDo.projectId) : ''}
                    location={selectedDo?.kmRange || ''}
                    truckNo={selectedDo?.stoneInfo?.truckPlate || ''}
                    driverName={selectedDo?.stoneInfo?.transporter || selectedDo?.contractor || ''}
                    poRef={selectedDo?.orderNo || ''}
                    invRef={selectedDo?.vendorInvoiceNo || ''}
                    items={grnItems}
                  />
                );
              })()}

              {/* 15. IPC */}
              {activeDocId === 'subcontractor_billing' && (() => {
                const linkedSub = selectedIpc
                  ? subcontracts.find((s) => s.id === selectedIpc.subcontractId)
                  : undefined;
                const proj = selectedIpc
                  ? procurementProjects.find((p) => p.id === selectedIpc.projectId)
                  : undefined;
                const contractorPartner = selectedIpc
                  ? findPartnerByNameOrTaxId(
                      procurementPartners,
                      selectedIpc.payeeName || selectedIpc.contractor,
                      selectedIpc.partnerSnapshot?.taxId || selectedIpc.payeeTaxId
                    )
                  : undefined;
                const payeeSnap = selectedIpc?.partnerSnapshot;
                const contractSum =
                  linkedSub?.lines.reduce((s, l) => s + l.contractQty * l.unitPrice, 0) || 0;
                const claimPct =
                  selectedIpc && contractSum > 0
                    ? Number(((selectedIpc.workTotal / contractSum) * 100).toFixed(2))
                    : 0;
                const resolvedPayeeTaxId =
                  payeeSnap?.taxId || selectedIpc?.payeeTaxId || contractorPartner?.taxId || '';
                const resolvedPayeeAddress =
                  payeeSnap?.address || selectedIpc?.payeeAddress || contractorPartner?.address || '';
                const resolvedPayeeBranch = payeeSnap
                  ? getPartnerBranchDisplay({
                      taxId: payeeSnap.taxId,
                      branchCode: payeeSnap.branchCode,
                      branchName: payeeSnap.branchName,
                    })
                  : getPartnerBranchDisplay(contractorPartner);
                const resolvedPayeePnd =
                  payeeSnap?.pndForm ||
                  getPartnerPndFormLabel(
                    contractorPartner || (resolvedPayeeTaxId ? { taxId: resolvedPayeeTaxId } : undefined)
                  );
                const resolvedPayeeBank =
                  payeeSnap?.bankName && payeeSnap?.accountNo
                    ? {
                        bankName: payeeSnap.bankName,
                        bankBranch: payeeSnap.bankBranch,
                        accountType: payeeSnap.accountType,
                        accountNo: payeeSnap.accountNo,
                        accountName: payeeSnap.accountName || '',
                        matchesLegalName: payeeSnap.matchesLegalName !== false,
                        authorizationNote: payeeSnap.authorizationNote,
                      }
                    : getPrimaryBankAccount(contractorPartner);
                const resolvedPayeeBankSummary = selectedIpc
                  ? resolvedPayeeBank
                    ? `${resolvedPayeeBank.bankName} ${resolvedPayeeBank.accountNo} (${resolvedPayeeBank.accountName})${
                        !resolvedPayeeBank.matchesLegalName
                          ? ` [⚠ ${resolvedPayeeBank.authorizationNote || 'ตรวจชื่อบัญชี'}]`
                          : ''
                      }`
                    : '— ยังไม่ได้ผูกบัญชีธนาคารในทะเบียนคู่ค้ากลาง (ตรวจสอบวิธีจ่ายก่อนโอน) —'
                  : '';
                return (
                  <SubcontractorBillingTemplate
                    company={currentCompany}
                    ipcNo={selectedIpc?.docNo || ''}
                    category={selectedIpc?.category || linkedSub?.category || 'construction'}
                    statusText={selectedIpc?.status || ''}
                    docDate={selectedIpc?.ipcDate || ''}
                    payDate={selectedIpc?.scheduledPayDate || selectedIpc?.dueDate || ''}
                    paidDate={selectedIpc?.paidDate || ''}
                    rrNo={selectedIpc?.rrNo || ''}
                    paymentMethod={selectedIpc?.paymentMethod || 'TRANSFER'}
                    projectCode={proj?.code || ''}
                    projectName={proj?.name || ''}
                    contractorName={selectedIpc?.contractor || ''}
                    payeeName={selectedIpc?.payeeName || selectedIpc?.contractor || ''}
                    payeeTaxId={resolvedPayeeTaxId}
                    payeeBranch={resolvedPayeeBranch}
                    payeePnd={resolvedPayeePnd}
                    payeeAddress={resolvedPayeeAddress}
                    payeeBankSummary={resolvedPayeeBankSummary}
                    payeeBankName={resolvedPayeeBank?.bankName}
                    payeeBankBranch={resolvedPayeeBank?.bankBranch}
                    payeeBankAccountType={resolvedPayeeBank?.accountType}
                    payeeBankAccountNo={resolvedPayeeBank?.accountNo}
                    payeeBankAccountName={resolvedPayeeBank?.accountName}
                    payeeBankMatchesLegalName={resolvedPayeeBank?.matchesLegalName}
                    payeeBankAuthNote={resolvedPayeeBank?.authorizationNote}
                    hasPayeeSnapshot={Boolean(payeeSnap)}
                    contractRef={selectedIpc?.contractNo || ''}
                    contractTitle={linkedSub?.title || ''}
                    contractKmRange={linkedSub?.kmRange || ''}
                    advancePct={linkedSub?.advancePct || 0}
                    vatMode={selectedIpc?.vatMode || linkedSub?.vatMode || 'NO_VAT'}
                    installmentNo={1}
                    installmentDesc={selectedIpc?.ipcPeriod || ''}
                    claimPercent={claimPct}
                    claimAmount={selectedIpc?.workTotal || 0}
                    workExclVat={selectedIpc?.workExclVat}
                    workVat={selectedIpc?.workVat || 0}
                    retentionClaimAmount={selectedIpc?.retentionClaimAmount || 0}
                    contractDeductionItems={selectedIpc?.contractDeductionItems}
                    retentionPercent={selectedIpc?.retentionRatePct || 0}
                    retentionWithheld={selectedIpc?.retentionWithheld}
                    whtPercent={selectedIpc?.whtRate}
                    whtAmount={selectedIpc?.whtAmount}
                    deductContractReserve={selectedIpc?.deductContractReserve || 0}
                    deductAdvance={selectedIpc?.deductAdvance || 0}
                    deductOther={selectedIpc?.deductOther || 0}
                    deductMaterialTotal={selectedIpc?.deductMaterialTotal}
                    netPayable={selectedIpc?.netPayable}
                    notes={selectedIpc?.notes || ''}
                    workLines={selectedIpc?.workLines || []}
                    retentionClaims={selectedIpc?.retentionClaims || []}
                    pulledDeductions={enrichIpcPulledDeductions(
                      selectedIpc?.pulledDeductions || [],
                      deductionDocs,
                      deliveryOrders,
                      materialIssues
                    )}
                  />
                );
              })()}

              {/* 17. Project BOQ */}
              {activeDocId === 'project_boq' && (() => {
                const projectBoqs = selectedBoqProject
                  ? boqItems.filter((b) => b.projectId === selectedBoqProject.id)
                  : [];
                const byCategory = new Map<string, typeof projectBoqs>();
                projectBoqs.forEach((item) => {
                  const key = item.category || 'งานทั่วไป';
                  if (!byCategory.has(key)) byCategory.set(key, []);
                  byCategory.get(key)!.push(item);
                });
                const sections: BOQSection[] = Array.from(byCategory.entries()).map(
                  ([categoryTitle, items], idx) => {
                    const contractTotal = items.reduce(
                      (s, it) => s + it.contractQty * it.unitPrice,
                      0
                    );
                    const actualTotal = items.reduce(
                      (s, it) => s + it.actualSiteQty * it.unitPrice,
                      0
                    );
                    const variance = contractTotal - actualTotal;
                    return {
                      code: `${idx + 1}.0`,
                      title: categoryTitle,
                      contractTotal,
                      actualTotal,
                      variance,
                      variancePct:
                        contractTotal > 0
                          ? `${((variance / contractTotal) * 100).toFixed(1)}%`
                          : '-',
                      items: items.map((it) => {
                        const cAmt = it.contractQty * it.unitPrice;
                        const aAmt = it.actualSiteQty * it.unitPrice;
                        const diff = cAmt - aAmt;
                        return {
                          code: it.itemCode,
                          description: it.description,
                          unit: it.unit,
                          contractQty: it.contractQty,
                          contractPrice: it.unitPrice,
                          contractAmount: cAmt,
                          actualQty: it.actualSiteQty,
                          actualPrice: it.unitPrice,
                          actualAmount: aAmt,
                          variance: diff,
                          variancePct: cAmt > 0 ? `${((diff / cAmt) * 100).toFixed(1)}%` : '-',
                        };
                      }),
                    };
                  }
                );
                return (
                  <ProjectBOQTemplate
                    company={currentCompany}
                    boqNo={selectedBoqProject ? `BOQ-${selectedBoqProject.code}` : ''}
                    docDate={selectedBoqProject?.startDate || ''}
                    projectName={selectedBoqProject?.name || ''}
                    location={
                      selectedBoqProject?.startKm || selectedBoqProject?.endKm
                        ? `กม. ${selectedBoqProject.startKm || '-'} - ${selectedBoqProject.endKm || '-'}`
                        : ''
                    }
                    sections={sections}
                  />
                );
              })()}

              {/* 18. Purchase Requisition (PR) */}
              {activeDocId === 'purchase_requisition' && (
                <PurchaseRequisitionTemplate
                  company={currentCompany}
                  prNo={selectedPr?.prNo || ''}
                  requestDate={selectedPr?.requestDate || ''}
                  neededDate={selectedPr?.neededDate || ''}
                  projectName={selectedPr ? resolveProjectName(selectedPr.projectId) : ''}
                  materialTrack={selectedPr?.materialTrack || ''}
                  suggestedSupplier={selectedPr?.suggestedSupplier || ''}
                  requester={selectedPr?.requester || ''}
                  status={selectedPr?.status || ''}
                  notes={selectedPr?.notes || ''}
                  sourceRepairRef={selectedPr?.sourceRef?.docNo || ''}
                  lines={
                    selectedPr?.lines.map((l) => ({
                      itemCode: l.itemCode,
                      description: l.description,
                      unit: l.unit,
                      requestedQty: l.requestedQty,
                    })) || []
                  }
                />
              )}

              {/* 19. Purchase Order (PO) */}
              {activeDocId === 'purchase_order' && (() => {
                const supplierPartner = selectedPo
                  ? procurementPartners.find((p) => p.name === selectedPo.supplier)
                  : undefined;
                return (
                  <PurchaseOrderTemplate
                    company={currentCompany}
                    orderNo={selectedPo?.orderNo || ''}
                    orderDate={selectedPo?.orderDate || ''}
                    expressPoDate={selectedPo?.expressPoDate || ''}
                    projectName={selectedPo ? resolveProjectName(selectedPo.projectId) : ''}
                    supplier={selectedPo?.supplier || ''}
                    supplierTaxId={supplierPartner?.taxId || ''}
                    supplierAddress={supplierPartner?.address || ''}
                    requester={selectedPo?.requester || ''}
                    paymentTermText={selectedPo?.paymentTermText || ''}
                    vatMode={selectedPo?.vatMode || 'EXCL_VAT'}
                    approvalStatus={selectedPo?.approvalStatus || ''}
                    approvedBy={selectedPo?.approvedBy || ''}
                    prNos={selectedPo?.prNos || []}
                    notes={selectedPo?.notes || ''}
                    lines={
                      selectedPo?.lines.map((l) => ({
                        itemCode: l.itemCode,
                        description: l.description,
                        unit: l.unit,
                        quantity: l.orderedQty,
                        unitPrice:
                          selectedPo.vatMode === 'INCL_VAT'
                            ? l.unitPriceInclVat ?? (l.unitPriceExclVat || 0) * 1.07
                            : l.unitPriceExclVat ?? (l.unitPriceInclVat ? l.unitPriceInclVat / 1.07 : 0),
                      })) || []
                    }
                  />
                );
              })()}

              {/* 20. Fuel Disbursement Slip */}
              {activeDocId === 'fuel_disbursement_slip' && (
                <FuelDisbursementSlipTemplate
                  company={currentCompany}
                  docNo={selectedFuelDisb?.IDรายการ || ''}
                  date={selectedFuelDisb?.วันที่ || ''}
                  projectName={selectedFuelDisb?.โครงการ || ''}
                  tankName={selectedFuelDisb?.['ชื่อคลัง/ถังเก็บ'] || ''}
                  vehiclePlate={selectedFuelDisb?.ทะเบียน || ''}
                  driverName={selectedFuelDisb?.['ผู้เบิก/คนขับ'] || ''}
                  mileage={selectedFuelDisb?.['เลขไมล์/ชั่วโมงการทำงาน'] || selectedFuelDisb?.เลขไมล์ || ''}
                  quantity={selectedFuelDisb?.จำนวนที่จ่าย || 0}
                  unit={selectedFuelDisb?.หน่วยนับ || 'ลิตร'}
                  unitPrice={selectedFuelDisb?.ราคา || 0}
                  totalAmount={selectedFuelDisb?.มูลค่ารวม || 0}
                  status={selectedFuelDisb?.สถานะ || ''}
                  recorder={selectedFuelDisb?.ผู้บันทึก || ''}
                  approver={selectedFuelDisb?.ผู้ตรวจสอบ || ''}
                  notes={selectedFuelDisb?.หมายเหตุ || ''}
                />
              )}

              {/* 21. Maintenance Work Order */}
              {activeDocId === 'work_order_slip' && (
                <WorkOrderSlipTemplate
                  company={currentCompany}
                  ticketNo={selectedRepair?.ticketNo || ''}
                  workOrderNo={selectedRepair?.workOrderNo || ''}
                  requestDate={selectedRepair?.requestDate || ''}
                  vehiclePlate={selectedRepair?.vehiclePlate || ''}
                  driverName={selectedRepair?.driverName || ''}
                  projectName={selectedRepair?.project || ''}
                  currentMileage={selectedRepair?.currentMileage || ''}
                  category={selectedRepair?.category || ''}
                  urgency={selectedRepair?.urgency || ''}
                  status={selectedRepair?.status || ''}
                  symptomDescription={selectedRepair?.symptomDescription || ''}
                  assignedMechanic={selectedRepair?.assignedMechanic || ''}
                  externalVendorName={selectedRepair?.externalVendorName || ''}
                  usedParts={selectedRepair?.usedParts || []}
                  partsCost={selectedRepair?.partsCost || 0}
                  laborCost={selectedRepair?.laborCost || 0}
                  externalServiceCost={selectedRepair?.externalServiceCost || 0}
                  otherCost={selectedRepair?.otherCost || 0}
                  totalCost={selectedRepair?.totalCost || selectedRepair?.estimatedCost || 0}
                  budgetApprovalStatus={selectedRepair?.budgetApprovalStatus || ''}
                  budgetApprovedBy={selectedRepair?.budgetApprovedBy || ''}
                  repairActionTaken={selectedRepair?.repairActionTaken || ''}
                  completedDate={selectedRepair?.completedDate || ''}
                  linkedPrNos={selectedRepair?.linkedPrNos || []}
                  externalPoNo={selectedRepair?.externalPoNo || ''}
                />
              )}

              {/* 22. Asset Relocation Slip */}
              {activeDocId === 'asset_relocation_slip' && (
                <AssetRelocationSlipTemplate
                  company={currentCompany}
                  relocationNo={selectedRelocation?.relocationNo || ''}
                  requestDate={selectedRelocation?.requestDate || ''}
                  vehiclePlate={selectedRelocation?.vehiclePlate || ''}
                  vehicleType={selectedRelocation?.vehicleType || ''}
                  fromProject={selectedRelocation?.fromProject || ''}
                  toProject={selectedRelocation?.toProject || ''}
                  fromDriver={selectedRelocation?.fromDriver || ''}
                  toDriver={selectedRelocation?.toDriver || ''}
                  odometerAtMove={selectedRelocation?.odometerAtMove || ''}
                  transportMethod={selectedRelocation?.transportMethod || ''}
                  transportCost={selectedRelocation?.transportCost || 0}
                  status={selectedRelocation?.status || ''}
                  reason={selectedRelocation?.reason || ''}
                  senderName={selectedRelocation?.senderName || ''}
                  receiverName={selectedRelocation?.receiverName || ''}
                  dispatchDate={selectedRelocation?.dispatchDate || ''}
                  receivedDate={selectedRelocation?.receivedDate || ''}
                  inspectionNotes={selectedRelocation?.inspectionNotes || ''}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

