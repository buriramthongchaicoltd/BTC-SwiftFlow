/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef } from "react";
import {
  Fuel,
  Wrench,
  Package,
  Truck,
  LayoutDashboard,
  ArrowDownToLine,
  ArrowUpFromLine,
  Settings2,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  Plus,
  ShieldCheck,
  HardHat,
  Sparkles,
  BarChart3,
  Sliders,
  ClipboardList,
} from "lucide-react";

import {
  getDatabase,
  DEFAULT_SYSTEM_SETTINGS,
  adjustStockForTransaction,
  findTank,
  deductSparePartsStock,
  rollbackSparePartsStock,
  recalculatePMSchedules,
  syncVehicleState,
  Database
} from "./services/db";
import {
  User,
  Tank,
  Vehicle,
  Driver,
  Project,
  Merchant,
  Receipt,
  Disbursement,
  RelocationRequest,
  TabType,
  MasterDataType,
  RepairTicket,
  SparePart,
  PartTransaction,
  AuditLogItem,
  AuditActionType,
  AuditCategoryType,
  SystemSettings
} from "./types";
import { parseNum } from "./components/machineryTypes";

import Sidebar from "./components/Sidebar";
import DashboardTab from "./components/DashboardTab";
import ReceiptsTab from "./components/ReceiptsTab";
import DisbursementsTab from "./components/DisbursementsTab";
import MasterDataTab from "./components/MasterDataTab";
import AssetRelocationTab from "./components/AssetRelocationTab";
import RepairManagementTab from "./components/RepairManagementTab";
import SparePartsInventoryTab from "./components/SparePartsInventoryTab";
import { CombinedHistoryTab } from "./components/CombinedHistoryTab";
import SystemSettingsTab from "./components/SystemSettingsTab";

import ReceiptModal from "./components/ReceiptModal";
import DisbursementModal from "./components/DisbursementModal";
import MasterDataModal from "./components/MasterDataModal";
import CsvImportModal from "./components/CsvImportModal";
import DetailModal from "./components/DetailModal";
import ConfirmModal from "./components/ConfirmModal";
import Toast from "./components/Toast";
import type { CentralMasterDataStore } from "../../integrations/sharedMasterData";
import {
  getCentralMasterDataStore,
  syncFuelDatabaseToCentral,
  UNIFIED_MASTER_DATA_EVENT,
} from "../../integrations/sharedMasterData";
import {
  getFuelReceiptBillingMap,
  getPendingFuelHandoffs,
} from "../../integrations/fuelToFinance";
import {
  consumeCrossSystemNavigation,
  CROSS_SYSTEM_NAVIGATE_EVENT,
  FUEL_WORKSPACE_SYNC_EVENT,
  peekCrossSystemNavigation,
  type CrossSystemNavIntent,
} from "../../integrations/crossSystemWorkflow";
import { createProcurementPrFromRepairOrParts } from "../../integrations/repairToProcurement";

const DEFAULT_DEMO_USER: User = {
  Username: "demo",
  Name: "ผู้ใช้งานตัวอย่าง",
  Role: "ผู้ดูแลระบบสูงสุด",
};

function mergeSharedMasterData(
  database: Database,
  central: CentralMasterDataStore,
  options: { syncOperationalMaster?: boolean } = {}
): Database {
  const primaryCompany =
    central.companies.find((company) => company.isPrimary && company.isActive !== false) ||
    central.companies.find((company) => company.isActive !== false) ||
    central.companies[0];

  const existingSettings = database.systemSettings || DEFAULT_SYSTEM_SETTINGS;
  // Only update operational fleet/tank/inventory master tables when explicitly edited in Central Master Data
  // or when local database has none yet; never let Finance/Procurement events overwrite live tank stocks or vehicle statuses.
  const syncOperational = options.syncOperationalMaster === true;

  return {
    ...database,
    projects: central.projects.map((project) => ({
        "ชื่อโครงการ/ไซต์งาน": project.name,
        สถานะ: project.status === "ปิดโครงการ" ? "ปิดโครงการแล้ว" : "กำลังดำเนินการ",
        รหัสโครงการ: project.code,
        sourceId: project.id,
        companyCode: project.companyCode,
        companyName: project.companyName,
      })),
    merchants: central.merchants.map((merchant) => ({
        IDผู้ค้า: merchant.id,
        "ชื่อร้านค้า/ผู้ให้บริการ": merchant.name,
        ชื่อบัญชี: merchant.accountName || merchant.name,
        ธนาคาร: merchant.bankName,
        สาขา: merchant.branch,
        เลขบัญชี: merchant.bankAccount,
        ข้อมูลติดต่อ: merchant.phone,
      })),
    tanks: syncOperational || database.tanks.length === 0 ? central.tanks : database.tanks,
    vehicles: syncOperational || database.vehicles.length === 0 ? central.vehicles : database.vehicles,
    drivers: syncOperational || (database.drivers || []).length === 0 ? central.drivers : database.drivers,
    mechanics:
      syncOperational || (database.mechanics || []).length === 0
        ? central.mechanics || database.mechanics || []
        : database.mechanics || [],
    spareParts:
      syncOperational || (database.spareParts || []).length === 0
        ? central.spareParts || database.spareParts || []
        : database.spareParts || [],
    users: syncOperational || database.users.length === 0 ? central.users : database.users,
    systemSettings: {
      ...existingSettings,
      company: {
        ...existingSettings.company,
        companyName: primaryCompany?.name || existingSettings.company.companyName,
        companyBranch: primaryCompany?.branch || existingSettings.company.companyBranch,
        taxId: primaryCompany?.taxId || existingSettings.company.taxId,
        phone: primaryCompany?.phone || existingSettings.company.phone,
        address: primaryCompany?.address || existingSettings.company.address,
      },
    },
  };
}

const FUEL_WORKSPACE_STORAGE_KEY = "btc_fuel_workspace_v1";

function loadPersistedFuelDatabase(): Database {
  const base = getDatabase();
  if (typeof window === "undefined") return base;
  try {
    const raw = window.localStorage.getItem(FUEL_WORKSPACE_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<Database>;
    if (!parsed || typeof parsed !== "object") return base;
    return {
      ...base,
      ...parsed,
      tanks: Array.isArray(parsed.tanks) ? parsed.tanks : base.tanks,
      vehicles: Array.isArray(parsed.vehicles) ? parsed.vehicles : base.vehicles,
      drivers: Array.isArray(parsed.drivers) ? parsed.drivers : base.drivers,
      projects: Array.isArray(parsed.projects) ? parsed.projects : base.projects,
      merchants: Array.isArray(parsed.merchants) ? parsed.merchants : base.merchants,
      users: Array.isArray(parsed.users) ? parsed.users : base.users,
      receipts: Array.isArray(parsed.receipts) ? parsed.receipts : base.receipts,
      disbursements: Array.isArray(parsed.disbursements) ? parsed.disbursements : base.disbursements,
      relocationRequests: Array.isArray(parsed.relocationRequests) ? parsed.relocationRequests : base.relocationRequests,
      repairTickets: Array.isArray(parsed.repairTickets) ? parsed.repairTickets : base.repairTickets,
      spareParts: Array.isArray(parsed.spareParts) ? parsed.spareParts : base.spareParts,
      partTransactions: Array.isArray(parsed.partTransactions) ? parsed.partTransactions : base.partTransactions,
      pmSchedules: Array.isArray(parsed.pmSchedules) ? parsed.pmSchedules : base.pmSchedules,
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : base.auditLogs,
      systemSettings: parsed.systemSettings || base.systemSettings,
    };
  } catch {
    return base;
  }
}

function persistFuelWorkspaceToLocal(database: Database): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FUEL_WORKSPACE_STORAGE_KEY, JSON.stringify(database));
  } catch (err) {
    console.error("Failed to persist fuel workspace to localStorage:", err);
  }
}

interface FuelAppProps {
  unifiedUser?: User;
  centralMasterData?: CentralMasterDataStore;
  onOpenFinance?: (target?: { handoffId?: string; dbmId?: string }) => void;
  onOpenProcurementBilling?: (target?: {
    projectName?: string;
    billingDocId?: string;
    docId?: string;
    section?: "pr" | "po" | "billing_vr";
    billingTrack?: "concrete" | "general" | "stone_material" | "fuel";
  }) => void;
  onOpenMasterData?: (masterTab?: 'companies' | 'tanks') => void;
}

export default function App({
  unifiedUser = DEFAULT_DEMO_USER,
  centralMasterData,
  onOpenFinance,
  onOpenProcurementBilling,
  onOpenMasterData,
}: FuelAppProps) {
  // Database States (persisted locally in localStorage in frontend-only mode)
  const [db, setDb] = useState(() =>
    mergeSharedMasterData(
      loadPersistedFuelDatabase(),
      centralMasterData || getCentralMasterDataStore()
    )
  );
  const dbRef = useRef(db);
  dbRef.current = db;
  const currentUser = unifiedUser;
  const [currentTab, setCurrentTab] = useState<TabType>("dashboard");
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);

  const saveDbState = (updatedDb: Database) => {
    setDb(updatedDb);
    persistFuelWorkspaceToLocal(updatedDb);
    syncFuelDatabaseToCentral(updatedDb, 'fuel');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(FUEL_WORKSPACE_SYNC_EVENT));
    }
  };

  useEffect(() => {
    if (!centralMasterData) return;
    setDb((prev) => {
      const merged = mergeSharedMasterData(prev, centralMasterData);
      persistFuelWorkspaceToLocal(merged);
      return merged;
    });
  }, [centralMasterData]);

  useEffect(() => {
    const handleMasterUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ source?: string; store?: CentralMasterDataStore }>).detail;
      if (!detail?.store || detail.source === 'fuel') return;
      setDb((prev) => {
        const merged = mergeSharedMasterData(prev, detail.store!, {
          syncOperationalMaster: detail.source === 'central',
        });
        persistFuelWorkspaceToLocal(merged);
        return merged;
      });
    };
    const handleFuelWorkspaceSync = () => {
      const reloaded = mergeSharedMasterData(
        loadPersistedFuelDatabase(),
        getCentralMasterDataStore(),
        { syncOperationalMaster: false }
      );
      setDb(reloaded);
    };
    window.addEventListener(UNIFIED_MASTER_DATA_EVENT, handleMasterUpdate);
    window.addEventListener(FUEL_WORKSPACE_SYNC_EVENT, handleFuelWorkspaceSync);
    return () => {
      window.removeEventListener(UNIFIED_MASTER_DATA_EVENT, handleMasterUpdate);
      window.removeEventListener(FUEL_WORKSPACE_SYNC_EVENT, handleFuelWorkspaceSync);
    };
  }, []);

  useEffect(() => {
    try {
      // Purge any legacy pending direct Fuel -> Finance items; Fuel receipts enter Procurement VR first.
      getPendingFuelHandoffs();
    } catch {
      // ignore background cleanup error
    }
  }, []);

  // Project filter linking for Project Cost Summary
  const [filterProjectName, setFilterProjectName] = useState<string>("all");

  const handleFilterDisoutByProject = (proj: string) => {
    setFilterProjectName(proj);
    setCurrentTab("disbursements");
  };

  // Vehicle filter linking for Disbursement Summary
  const handleFilterDisoutByVehicle = (vehiclePlate: string) => {
    setFilterProjectName("all");
    setCurrentTab("disbursements");
  };

  // System Audit Logging Helper
  const logAuditEvent = (
    action: AuditActionType,
    category: AuditCategoryType,
    target: string,
    details: string,
    userOverride?: string,
    roleOverride?: string
  ) => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const timestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
      now.getHours()
    )}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

    const newLog: AuditLogItem = {
      id: `LOG-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp,
      user: userOverride || currentUser?.Name || currentUser?.Username || "ผู้ดูแลระบบ",
      role: roleOverride || currentUser?.Role || "ผู้ดูแลระบบสูงสุด",
      action,
      category,
      target,
      details,
    };

    setDb((prev) => {
      const updated = {
        ...prev,
        auditLogs: [newLog, ...(prev.auditLogs || [])].slice(0, 1000),
      };
      persistFuelWorkspaceToLocal(updated);
      return updated;
    });
  };

  // User Management: toggle active/inactive status
  const handleToggleUserStatus = (userIndex: number) => {
    const targetUser = db.users[userIndex];
    if (!targetUser) return;
    if (targetUser.Username.toLowerCase() === "admin") {
      triggerToast("ไม่อนุญาต", "ไม่สามารถระงับบัญชีผู้ดูแลระบบหลักได้", "error");
      return;
    }

    const newStatus = targetUser.status === "inactive" ? "active" : "inactive";
    const updatedUser: User = {
      ...targetUser,
      status: newStatus,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.Name || "ผู้ดูแลระบบ",
    };

    const newUsers = [...db.users];
    newUsers[userIndex] = updatedUser;

    const newDb = { ...db, users: newUsers };
    setDb(newDb);
    saveDbState(newDb);
    logAuditEvent(
      "STATUS_CHANGE",
      "USER",
      `บัญชี: ${targetUser.Username} (${targetUser.Name})`,
      `เปลี่ยนสถานะบัญชีเป็น ${newStatus === "active" ? "เปิดใช้งานปกติ (Active)" : "ระงับการใช้งาน (Inactive)"}`
    );
    triggerToast(
      newStatus === "active" ? "เปิดใช้งานสำเร็จ" : "ระงับใช้งานสำเร็จ",
      `บัญชี ${targetUser.Username} ${newStatus === "active" ? "สามารถเข้าใช้งานได้แล้ว" : "ถูกระงับการเข้าสู่ระบบ"}`
    );
  };

  // Modals Visibility
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [receiptEditMode, setReceiptEditMode] = useState(false);
  const [editingReceipt, setEditingReceipt] = useState<Receipt | null>(null);

  const [showDisbursementModal, setShowDisbursementModal] = useState(false);
  const [disbursementEditMode, setDisbursementEditMode] = useState(false);
  const [editingDisbursement, setEditingDisbursement] = useState<Disbursement | null>(null);

  const [initialTankForForm, setInitialTankForForm] = useState<string>("");

  const handleOpenNewReceiptModal = (tankId?: string) => {
    setInitialTankForForm(tankId || "");
    setReceiptEditMode(false);
    setEditingReceipt(null);
    setShowReceiptModal(true);
  };

  const handleOpenNewDisbursementModal = (tankId?: string) => {
    setInitialTankForForm(tankId || "");
    setDisbursementEditMode(false);
    setEditingDisbursement(null);
    setShowDisbursementModal(true);
  };

  const [showMasterModal, setShowMasterModal] = useState(false);
  const [masterSubTab, setMasterSubTab] = useState<MasterDataType>("tanks");
  const [masterEditIndex, setEditIndex] = useState<number | null>(null);

  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvType, setCsvType] = useState<"receipts" | "disbursements">("receipts");

  const [showDetailModal, setShowDetailModal] = useState(false);
  const [detailType, setDetailType] = useState<"receipt" | "disbursement">("receipt");
  const [selectedRecord, setSelectedRecord] = useState<any | null>(null);

  const applyFuelNavIntent = (intent: (CrossSystemNavIntent & { nonce?: number }) | null) => {
    if (!intent || intent.targetWorkspace !== 'fuel') return;
    consumeCrossSystemNavigation('fuel', intent.nonce);
    setCurrentTab(intent.tab);
    if (intent.recordId) {
      if (intent.tab === 'receipts') {
        const matched = dbRef.current.receipts.find((r) => r.IDรายการ === intent.recordId);
        if (matched) {
          setSelectedRecord(matched);
          setDetailType("receipt");
          setShowDetailModal(true);
        }
      } else if (intent.tab === 'disbursements') {
        const matched = dbRef.current.disbursements.find((d) => d.IDรายการ === intent.recordId);
        if (matched) {
          setSelectedRecord(matched);
          setDetailType("disbursement");
          setShowDetailModal(true);
        }
      }
    }
  };

  useEffect(() => {
    const pending = peekCrossSystemNavigation('fuel');
    if (pending) {
      applyFuelNavIntent(pending);
    }
    const onCrossNavigate = (event: Event) => {
      const detail = (event as CustomEvent<CrossSystemNavIntent & { nonce?: number }>).detail;
      if (detail?.targetWorkspace === 'fuel') {
        applyFuelNavIntent(detail);
      }
    };
    window.addEventListener(CROSS_SYSTEM_NAVIGATE_EVENT, onCrossNavigate);
    return () => window.removeEventListener(CROSS_SYSTEM_NAVIGATE_EVENT, onCrossNavigate);
  }, []);

  // Reusable Confirmation
  const [confirm, setConfirm] = useState<{
    show: boolean;
    title: string;
    message: string;
    isWarning: boolean;
    onOk: () => void;
  }>({
    show: false,
    title: "",
    message: "",
    isWarning: true,
    onOk: () => {},
  });

  // Reusable Toasts
  const [toast, setToast] = useState<{
    show: boolean;
    title: string;
    desc: string;
    type: "success" | "error" | "info";
  }>({
    show: false,
    title: "",
    desc: "",
    type: "success",
  });

  const triggerToast = (title: string, desc: string, type: "success" | "error" | "info" = "success") => {
    setToast({ show: true, title, desc, type });
  };

  const closeToast = () => {
    setToast((prev) => ({ ...prev, show: false }));
  };

  // Safe incremental IDs generator
  const getNextReceiptId = () => {
    let max = 0;
    db.receipts.forEach((r) => {
      const match = r.IDรายการ.match(/(\d+)$/);
      if (match) {
        const val = parseInt(match[1], 10);
        if (val > max) max = val;
      }
    });
    const year = new Date().getFullYear();
    return `REC-${year}-${String(max + 1).padStart(3, "0")}`;
  };

  const getNextDisbursementId = () => {
    let max = 0;
    db.disbursements.forEach((d) => {
      const match = d.IDรายการ.match(/(\d+)$/);
      if (match) {
        const val = parseInt(match[1], 10);
        if (val > max) max = val;
      }
    });
    const year = new Date().getFullYear();
    return `DISB-${year}-${String(max + 1).padStart(3, "0")}`;
  };

  const getNextMasterId = (type: MasterDataType) => {
    if (type === "tanks") {
      return `TANK-${String(db.tanks.length + 1).padStart(2, "0")}`;
    } else if (type === "vehicles") {
      return `VEH-${String(db.vehicles.length + 1).padStart(3, "0")}`;
    } else if (type === "drivers") {
      return `DRV-${String((db.drivers || []).length + 1).padStart(3, "0")}`;
    } else if (type === "merchants") {
      return `MER-${String(db.merchants.length + 1).padStart(2, "0")}`;
    } else if (type === "mechanics") {
      return `MEC-${String((db.mechanics || []).length + 1).padStart(3, "0")}`;
    } else if (type === "spareparts") {
      return `PRT-${String((db.spareParts || []).length + 1).padStart(3, "0")}`;
    }
    return "";
  };

  // Transaction Actions (Receipt CRUD & balance checks)
  const handleReceiptSubmit = (data: Receipt) => {
    let updatedReceipts = [...db.receipts];
    let updatedDb = { ...db };

    if (receiptEditMode && editingReceipt) {
      const idx = updatedReceipts.findIndex((r) => r.IDรายการ === editingReceipt.IDรายการ);
      if (idx !== -1) {
        // If it was already verified/approved, handle stock adjustments
        if (editingReceipt.สถานะ === "อนุมัติแล้ว") {
          updatedDb = adjustStockForTransaction(
            updatedDb,
            "receipt",
            editingReceipt["ชื่อสินค้า (คลัง)"],
            editingReceipt.จำนวนที่ซื้อ,
            "subtract"
          );
        }
        
        // Add audit metadata on edit
        const auditData = {
          ...data,
          createdAt: editingReceipt.createdAt || new Date().toISOString(),
          createdBy: editingReceipt.createdBy || editingReceipt.ผู้บันทึก || currentUser?.Name || "ระบบ",
          updatedAt: new Date().toISOString(),
          updatedBy: currentUser?.Name || "ระบบ",
        };
        updatedReceipts[idx] = auditData;

        if (data.สถานะ === "อนุมัติแล้ว") {
          updatedDb = adjustStockForTransaction(
            updatedDb,
            "receipt",
            data["ชื่อสินค้า (คลัง)"],
            data.จำนวนที่ซื้อ,
            "add"
          );
        }
      }
    } else {
      // Add audit metadata on create
      const auditData = {
        ...data,
        createdAt: new Date().toISOString(),
        createdBy: currentUser?.Name || data.ผู้บันทึก || "ระบบ",
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.Name || data.ผู้บันทึก || "ระบบ",
      };
      updatedReceipts.push(auditData);
      if (data.สถานะ === "อนุมัติแล้ว") {
        updatedDb = adjustStockForTransaction(
          updatedDb,
          "receipt",
          data["ชื่อสินค้า (คลัง)"],
          data.จำนวนที่ซื้อ,
          "add"
        );
      }
    }

    updatedDb.receipts = updatedReceipts;
    saveDbState(updatedDb);

    logAuditEvent(
      receiptEditMode ? "UPDATE" : "CREATE",
      "FUEL",
      `ใบรับเข้าน้ำมัน: ${data.IDรายการ}`,
      `${receiptEditMode ? "แก้ไข" : "บันทึก"}รับเข้า ${data["ชื่อสินค้า (คลัง)"]} จำนวน ${data.จำนวนที่ซื้อ} ${data.หน่วยนับ || "ลิตร"} จาก ${data.ร้านค้า || "-"}`
    );

    setShowReceiptModal(false);
    setReceiptEditMode(false);
    setEditingReceipt(null);
    triggerToast(
      receiptEditMode ? "แก้ไขเสร็จสมบูรณ์" : "บันทึกคลังพัสดุแล้ว",
      receiptEditMode
        ? `ปรับปรุงรายละเอียดใบนำส่ง ${data.IDรายการ} สำเร็จ`
        : `บันทึกจัดหาวัสดุ ${data.IDรายการ} เข้าระบบสำเร็จ`
    );
  };

  const handleDisbursementSubmit = (data: Disbursement) => {
    let updatedDisb = [...db.disbursements];
    let updatedDb = { ...db };

    // Check balance limits if creating or changing
    const targetTank = findTank(db.tanks, data["ชื่อสินค้า (คลัง)"]);
    if (targetTank) {
      let baselineStock = targetTank.ปริมาณคงเหลือปัจจุบัน;
      
      // If we are editing, temporarily restore original stock before checking limit
      if (disbursementEditMode && editingDisbursement && editingDisbursement.สถานะ === "อนุมัติแล้ว") {
        baselineStock += editingDisbursement.จำนวนที่จ่าย;
      }

      if (data.จำนวนที่จ่าย > baselineStock) {
        if (data.สถานะ === "อนุมัติแล้ว") {
          triggerToast(
            "ไม่อนุญาตให้เบิกน้ำมันเกินคงคลัง",
            `ถัง ${targetTank["ชื่อคลัง/ถังเก็บ"]} คงเหลือ ${baselineStock} ${targetTank.หน่วยนับ || "ลิตร"} ไม่เพียงพอให้เบิก ${data.จำนวนที่จ่าย} ${targetTank.หน่วยนับ || "ลิตร"}`,
            "error"
          );
          return;
        }
        triggerToast(
          "เตือนภัย: ยอดขอเบิกเกินคงคลัง",
          `คำขอเบิกเกินยอดที่มีอยู่ (${baselineStock} ${targetTank.หน่วยนับ || "ลิตร"}) จะไม่สามารถอนุมัติตัดสต็อกได้จนกว่าจะรับน้ำมันเข้าเพิ่ม`,
          "error"
        );
      }
    }

    // Auto register vehicle if not in registry
    const vehicleExists = db.vehicles.some((v) => v["ทะเบียน/รหัสเครื่องจักร"] === data.ทะเบียน.trim());
    if (data.ทะเบียน.trim() && !vehicleExists) {
      const nextVehId = `VEH-${String(db.vehicles.length + 1).padStart(3, "0")}`;
      updatedDb.vehicles.push({
        IDรถ: nextVehId,
        "ทะเบียน/รหัสเครื่องจักร": data.ทะเบียน.trim(),
      });
    }

    // Auto register driver if not in registry
    if (data["ผู้เบิก/คนขับ"] && data["ผู้เบิก/คนขับ"].trim()) {
      if (!updatedDb.drivers) updatedDb.drivers = [];
      const driverExists = updatedDb.drivers.some((d) => d.ชื่อพนักงานขับรถ === data["ผู้เบิก/คนขับ"].trim());
      if (!driverExists) {
        updatedDb.drivers.push({
          IDพนักงาน: `DRV-${String(updatedDb.drivers.length + 1).padStart(3, "0")}`,
          ชื่อพนักงานขับรถ: data["ผู้เบิก/คนขับ"].trim(),
        });
      }
    }

    if (disbursementEditMode && editingDisbursement) {
      const idx = updatedDisb.findIndex((d) => d.IDรายการ === editingDisbursement.IDรายการ);
      if (idx !== -1) {
        // Rollback original approved disbursement stock
        if (editingDisbursement.สถานะ === "อนุมัติแล้ว") {
          updatedDb = adjustStockForTransaction(
            updatedDb,
            "disbursement",
            editingDisbursement["ชื่อสินค้า (คลัง)"],
            editingDisbursement.จำนวนที่จ่าย,
            "add"
          );
        }

        // Add audit metadata on edit
        const auditData = {
          ...data,
          createdAt: editingDisbursement.createdAt || new Date().toISOString(),
          createdBy: editingDisbursement.createdBy || editingDisbursement.ผู้บันทึก || currentUser?.Name || "ระบบ",
          updatedAt: new Date().toISOString(),
          updatedBy: currentUser?.Name || "ระบบ",
        };
        updatedDisb[idx] = auditData;

        // Apply new approved stock deduction
        if (data.สถานะ === "อนุมัติแล้ว") {
          updatedDb = adjustStockForTransaction(
            updatedDb,
            "disbursement",
            data["ชื่อสินค้า (คลัง)"],
            data.จำนวนที่จ่าย,
            "subtract"
          );
        }
      }
    } else {
      // Add audit metadata on create
      const auditData = {
        ...data,
        createdAt: new Date().toISOString(),
        createdBy: currentUser?.Name || data.ผู้บันทึก || "ระบบ",
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.Name || data.ผู้บันทึก || "ระบบ",
      };
      updatedDisb.push(auditData);
      if (data.สถานะ === "อนุมัติแล้ว") {
        updatedDb = adjustStockForTransaction(
          updatedDb,
          "disbursement",
          data["ชื่อสินค้า (คลัง)"],
          data.จำนวนที่จ่าย,
          "subtract"
        );
      }
    }

    updatedDb.disbursements = updatedDisb;
    saveDbState(updatedDb);

    logAuditEvent(
      disbursementEditMode ? "UPDATE" : "CREATE",
      "FUEL",
      `ใบเบิกจ่ายน้ำมัน: ${data.IDรายการ}`,
      `${disbursementEditMode ? "แก้ไข" : "บันทึก"}เบิกจ่าย ${data["ชื่อสินค้า (คลัง)"]} จำนวน ${data.จำนวนที่จ่าย} ${data.หน่วยนับ || "ลิตร"} ทะเบียน: ${data.ทะเบียน} โครงการ: ${data.โครงการ || "-"}`
    );

    setShowDisbursementModal(false);
    setDisbursementEditMode(false);
    setEditingDisbursement(null);
    triggerToast(
      disbursementEditMode ? "แก้ไขเสร็จสมบูรณ์" : "บันทึกตัดโควตาคลังแล้ว",
      disbursementEditMode
        ? `ปรับปรุงข้อมูลใบเบิกพัสดุ ${data.IDรายการ} สำเร็จ`
        : `เบิกตัดดุลวัสดุ ${data.IDรายการ} และลงทะเบียนสิทธิ์เรียบร้อย`
    );
  };

  // Master Data Add/Edit/Delete
  const handleMasterSubmit = (data: any) => {
    try {
      const updatedDb = { ...db };
      const editMode = masterEditIndex !== null;

      if (masterSubTab === "tanks") {
        updatedDb.tanks = [...db.tanks];
        if (editMode) {
          updatedDb.tanks[masterEditIndex!] = data;
        } else {
          updatedDb.tanks.push(data);
        }
        logAuditEvent(
          editMode ? "UPDATE" : "CREATE",
          "TANK",
          `ถังน้ำมัน: ${data["ชื่อคลัง/ถังเก็บ"]}`,
          `${editMode ? "แก้ไข" : "เพิ่ม"}ถังน้ำมัน ความจุ ${data.ความจุสูงสุด} ลิตร`
        );
      } else if (masterSubTab === "vehicles") {
        updatedDb.vehicles = [...db.vehicles];
        if (editMode) {
          updatedDb.vehicles[masterEditIndex!] = {
            ...updatedDb.vehicles[masterEditIndex!],
            ...data,
          };
        } else {
          updatedDb.vehicles.push(data);
        }
        logAuditEvent(
          editMode ? "UPDATE" : "CREATE",
          "SYSTEM",
          `ยานพาหนะ/เครื่องจักร: ${data["ทะเบียน/รหัสเครื่องจักร"]}`,
          `${editMode ? "แก้ไข" : "เพิ่ม"}ยานพาหนะ/เครื่องจักรในระบบ`
        );
      } else if (masterSubTab === "drivers") {
        updatedDb.drivers = [...(db.drivers || [])];
        if (editMode) {
          updatedDb.drivers[masterEditIndex!] = data;
        } else {
          updatedDb.drivers.push(data);
        }
      } else if (masterSubTab === "projects") {
        updatedDb.projects = [...db.projects];
        if (editMode) {
          updatedDb.projects[masterEditIndex!] = data;
        } else {
          updatedDb.projects.push(data);
        }
      } else if (masterSubTab === "merchants") {
        updatedDb.merchants = [...db.merchants];
        if (editMode) {
          updatedDb.merchants[masterEditIndex!] = data;
        } else {
          updatedDb.merchants.push(data);
        }
      } else if (masterSubTab === "mechanics") {
        updatedDb.mechanics = [...(db.mechanics || [])];
        if (editMode) {
          updatedDb.mechanics[masterEditIndex!] = data;
        } else {
          updatedDb.mechanics.push(data);
        }
      } else if (masterSubTab === "spareparts") {
        updatedDb.spareParts = [...(db.spareParts || [])];
        const duplicatePart = updatedDb.spareParts.some(
          (sp, i) => i !== masterEditIndex && sp.partCode.trim().toLowerCase() === String(data.partCode || "").trim().toLowerCase()
        );
        if (duplicatePart) {
          triggerToast("รหัสอะไหล่ซ้ำ", `รหัสอะไหล่ "${data.partCode}" มีอยู่ในคลังกลางแล้ว`, "error");
          return;
        }
        if (editMode) {
          updatedDb.spareParts[masterEditIndex!] = data;
        } else {
          updatedDb.spareParts.push(data);
        }
      } else if (masterSubTab === "users") {
        updatedDb.users = [...db.users];
        if (editMode) {
          updatedDb.users[masterEditIndex!] = data;
        } else {
          const exists = db.users.some(
            (u) => u.Username.toLowerCase() === data.Username.trim().toLowerCase()
          );
          if (exists) {
            triggerToast("ข้อผิดพลาดระบบบัญชี", "ชื่อผู้ใช้งานนี้ถูกจองในสารบบแล้ว", "error");
            return;
          }
          updatedDb.users.push(data);
        }
        logAuditEvent(
          editMode ? "UPDATE" : "CREATE",
          "USER",
          `ผู้ใช้: ${data.Username} (${data.Name})`,
          `${editMode ? "แก้ไขข้อมูลผู้ใช้" : "สร้างบัญชีผู้ใช้ใหม่"} สิทธิ์ระดับ: ${data.Role}`
        );
      }

      saveDbState(updatedDb);
      setShowMasterModal(false);
      setEditIndex(null);
      triggerToast(
        editMode ? "บันทึกการแก้ไขแล้ว" : "เพิ่มสารบบสำเร็จ",
        `ปรับปรุงตารางข้อมูล ${masterSubTab.toUpperCase()} แกนกลางสำเร็จ`
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message : "ไม่ทราบสาเหตุ";
      triggerToast("บันทึกข้อมูลหลักไม่สำเร็จ", detail, "error");
    }
  };

  const handleMasterDelete = (type: MasterDataType, idx: number) => {
    let targetName = "";
    if (type === "tanks") targetName = db.tanks[idx]?.["ชื่อคลัง/ถังเก็บ"] || "";
    else if (type === "vehicles") targetName = db.vehicles[idx]?.["ทะเบียน/รหัสเครื่องจักร"] || "";
    else if (type === "drivers") targetName = (db.drivers || [])[idx]?.ชื่อพนักงานขับรถ || "พนักงานขับรถ";
    else if (type === "projects") targetName = db.projects[idx]?.["ชื่อโครงการ/ไซต์งาน"] || "";
    else if (type === "merchants") targetName = db.merchants[idx]?.["ชื่อร้านค้า/ผู้ให้บริการ"] || "";
    else if (type === "mechanics") targetName = (db.mechanics || [])[idx]?.name || "";
    else if (type === "spareparts") targetName = (db.spareParts || [])[idx]?.name || "";
    else if (type === "users") targetName = db.users[idx]?.Username || "";

    setConfirm({
      show: true,
      title: `ลบสิทธิ์พารามิเตอร์ระบบ (${type.toUpperCase()})`,
      message: `คำเตือน: คุณแน่ใจที่จะลบข้อมูล "${targetName}" ออกจากสารบบฐานข้อมูลหลักพัสดุหรือไม่?`,
      isWarning: true,
      onOk: () => {
        try {
          const updatedDb = { ...db };
          if (type === "tanks") updatedDb.tanks = db.tanks.filter((_, i) => i !== idx);
          else if (type === "vehicles") updatedDb.vehicles = db.vehicles.filter((_, i) => i !== idx);
          else if (type === "drivers") updatedDb.drivers = (db.drivers || []).filter((_, i) => i !== idx);
          else if (type === "projects") updatedDb.projects = db.projects.filter((_, i) => i !== idx);
          else if (type === "merchants") updatedDb.merchants = db.merchants.filter((_, i) => i !== idx);
          else if (type === "mechanics") updatedDb.mechanics = (db.mechanics || []).filter((_, i) => i !== idx);
          else if (type === "spareparts") updatedDb.spareParts = (db.spareParts || []).filter((_, i) => i !== idx);
          else if (type === "users") updatedDb.users = db.users.filter((_, i) => i !== idx);

          saveDbState(updatedDb);
          logAuditEvent(
            "DELETE",
            type === "users" ? "USER" : type === "tanks" ? "TANK" : "SYSTEM",
            `${type.toUpperCase()}: ${targetName}`,
            `ลบข้อมูล ${targetName} ออกจากข้อมูลหลัก`
          );
          setConfirm((prev) => ({ ...prev, show: false }));
          triggerToast("ลบข้อมูลสำเร็จ", "นำรายการออกจากข้อมูลหลักแล้ว");
        } catch (error) {
          const detail = error instanceof Error ? error.message : "ไม่ทราบสาเหตุ";
          setConfirm((prev) => ({ ...prev, show: false }));
          triggerToast("ลบข้อมูลไม่สำเร็จ", detail, "error");
        }
      },
    });
  };

  // Bulk Merchant CSV Import handler
  const handleImportMerchants = (importedMerchants: Merchant[], mode: "append" | "replace") => {
    const updatedDb = { ...db };
    if (mode === "replace") {
      updatedDb.merchants = importedMerchants;
    } else {
      const map = new Map<string, Merchant>();
      // Keep existing
      (updatedDb.merchants || []).forEach((m) => {
        const key = (m.IDผู้ค้า || m["ชื่อร้านค้า/ผู้ให้บริการ"]).trim().toLowerCase();
        map.set(key, { ...m });
      });
      // Upsert imported
      importedMerchants.forEach((m) => {
        const keyById = (m.IDผู้ค้า || "").trim().toLowerCase();
        const keyByName = m["ชื่อร้านค้า/ผู้ให้บริการ"].trim().toLowerCase();
        if (keyById && map.has(keyById)) {
          map.set(keyById, { ...map.get(keyById)!, ...m });
        } else if (map.has(keyByName)) {
          map.set(keyByName, { ...map.get(keyByName)!, ...m });
        } else {
          const key = keyById || keyByName;
          map.set(key, m);
        }
      });
      updatedDb.merchants = Array.from(map.values());
    }

    saveDbState(updatedDb);
    triggerToast(
      "นำเข้าข้อมูลร้านค้าสำเร็จ",
      `บันทึกข้อมูลร้านค้าคู่ค้า ${importedMerchants.length} รายการ (รวมมีในระบบ ${updatedDb.merchants.length} รายการ)`
    );
  };

  // CSV batches importing
  const handleCsvImportComplete = (
    importedRows: any[],
    masterRegUpdates?: {
      newTanks: Tank[];
      newProjects: Project[];
      newMerchants: Merchant[];
      newVehicles: Vehicle[];
      newDrivers?: Driver[];
    }
  ) => {
    const updatedDb = { ...db };

    // Register missing master data if any was auto-detected and registered (with duplicate check)
    if (masterRegUpdates) {
      if (masterRegUpdates.newTanks && masterRegUpdates.newTanks.length > 0) {
        const uniqueTanks = masterRegUpdates.newTanks.filter(
          (nt) => !updatedDb.tanks.some((t) => t["ชื่อคลัง/ถังเก็บ"].trim().toLowerCase() === nt["ชื่อคลัง/ถังเก็บ"].trim().toLowerCase())
        );
        updatedDb.tanks = [...updatedDb.tanks, ...uniqueTanks];
      }
      if (masterRegUpdates.newProjects && masterRegUpdates.newProjects.length > 0) {
        const uniqueProjects = masterRegUpdates.newProjects.filter(
          (np) => !updatedDb.projects.some((p) => p["ชื่อโครงการ/ไซต์งาน"].trim().toLowerCase() === np["ชื่อโครงการ/ไซต์งาน"].trim().toLowerCase())
        );
        updatedDb.projects = [...updatedDb.projects, ...uniqueProjects];
      }
      if (masterRegUpdates.newMerchants && masterRegUpdates.newMerchants.length > 0) {
        const uniqueMerchants = masterRegUpdates.newMerchants.filter(
          (nm) => !updatedDb.merchants.some((m) => m["ชื่อร้านค้า/ผู้ให้บริการ"].trim().toLowerCase() === nm["ชื่อร้านค้า/ผู้ให้บริการ"].trim().toLowerCase())
        );
        updatedDb.merchants = [...updatedDb.merchants, ...uniqueMerchants];
      }
      if (masterRegUpdates.newVehicles && masterRegUpdates.newVehicles.length > 0) {
        const uniqueVehicles = masterRegUpdates.newVehicles.filter(
          (nv) => !updatedDb.vehicles.some((v) => v["ทะเบียน/รหัสเครื่องจักร"].trim().toLowerCase() === nv["ทะเบียน/รหัสเครื่องจักร"].trim().toLowerCase())
        );
        updatedDb.vehicles = [...updatedDb.vehicles, ...uniqueVehicles];
      }
      if (masterRegUpdates.newDrivers && masterRegUpdates.newDrivers.length > 0) {
        if (!updatedDb.drivers) updatedDb.drivers = [];
        const uniqueDrivers = masterRegUpdates.newDrivers.filter(
          (nd) => !(updatedDb.drivers || []).some((d) => (d.ชื่อพนักงานขับรถ || (d as any).พนักงานขับรถ || "").trim().toLowerCase() === nd.ชื่อพนักงานขับรถ.trim().toLowerCase())
        );
        updatedDb.drivers = [...updatedDb.drivers, ...uniqueDrivers];
      }
    }

    if (csvType === "receipts") {
      const nextReceipts = [...db.receipts, ...importedRows];
      updatedDb.receipts = nextReceipts;

      importedRows.forEach((r) => {
        if (r.สถานะ === "อนุมัติแล้ว") {
          adjustStockForTransaction(updatedDb, "receipt", r["ชื่อสินค้า (คลัง)"], r.จำนวนที่ซื้อ, "add");
        }
      });
    } else {
      const nextDisb = [...db.disbursements, ...importedRows];
      updatedDb.disbursements = nextDisb;

      importedRows.forEach((d) => {
        if (d.สถานะ === "อนุมัติแล้ว") {
          adjustStockForTransaction(updatedDb, "disbursement", d["ชื่อสินค้า (คลัง)"], d.จำนวนที่จ่าย, "subtract");
        }
      });
    }

    saveDbState(updatedDb);
  };

  // Approver controls (Verify/Reject/Reset)
  const handleVerifyTransaction = (status: "อนุมัติแล้ว" | "ไม่อนุมัติ" | "รอตรวจสอบ") => {
    if (!selectedRecord) return;
    const isApproved = status === "อนุมัติแล้ว";

    if (detailType === "receipt" && !isApproved) {
      const billingInfo = getFuelReceiptBillingMap()[selectedRecord.IDรายการ];
      if (billingInfo?.isLocked) {
        triggerToast(
          "ไม่สามารถเปลี่ยนสถานะได้",
          `รายการนี้ถูกวางบิลใน ${billingInfo.billingDocNo} และอนุมัติ/จ่ายแล้ว กรุณาแจ้งแก้ไขในระบบจัดซื้อก่อน`,
          "error"
        );
        return;
      }
    }

    setConfirm({
      show: true,
      title: isApproved ? "ลงนามอนุมัติตราสารคงคลัง" : status === "รอตรวจสอบ" ? "รีเซ็ตสถานะเป็นรอตรวจสอบ" : "ปฏิเสธและยกเลิกใบเบิกสิทธิ์",
      message: isApproved
        ? `คุณยืนยันความถูกต้องของใบรายการนี้ เพื่อปรับสมดุลคงคลังตามสถิติจริงหรือไม่?`
        : `คำเตือน: หากกดเปลี่ยนสถานะ ยอดพัสดุที่เคยปรับสต๊อกชั่วคราวจะถูกยกเลิกการปรับทันที`,
      isWarning: !isApproved,
      onOk: () => {
        const latestDb = dbRef.current;
        let updatedDb: Database = {
          ...latestDb,
          tanks: [...latestDb.tanks],
          receipts: [...latestDb.receipts],
          disbursements: [...latestDb.disbursements],
        };
        if (detailType === "receipt") {
          const idx = updatedDb.receipts.findIndex((r) => r.IDรายการ === selectedRecord.IDรายการ);
          if (idx !== -1) {
            const currentRec = updatedDb.receipts[idx];
            const originalStatus = currentRec.สถานะ;
            if (status !== "อนุมัติแล้ว" && getFuelReceiptBillingMap()[selectedRecord.IDรายการ]?.isLocked) {
              triggerToast(
                "ไม่สามารถเปลี่ยนสถานะได้",
                "รายการนี้ถูกวางบิลและอนุมัติ/จ่ายแล้ว กรุณาแจ้งแก้ไขในระบบจัดซื้อก่อน",
                "error"
              );
              return;
            }
            updatedDb.receipts[idx] = {
              ...currentRec,
              สถานะ: status,
              ...(currentUser?.Name ? { ผู้ตรวจสอบ: currentUser.Name } : {}),
            };
            if (originalStatus !== "อนุมัติแล้ว" && status === "อนุมัติแล้ว") {
              updatedDb = adjustStockForTransaction(updatedDb, "receipt", currentRec["ชื่อสินค้า (คลัง)"], currentRec.จำนวนที่ซื้อ, "add");
            } else if (originalStatus === "อนุมัติแล้ว" && status !== "อนุมัติแล้ว") {
              updatedDb = adjustStockForTransaction(updatedDb, "receipt", currentRec["ชื่อสินค้า (คลัง)"], currentRec.จำนวนที่ซื้อ, "subtract");
            }
          }
        } else {
          const idx = updatedDb.disbursements.findIndex((d) => d.IDรายการ === selectedRecord.IDรายการ);
          if (idx !== -1) {
            const currentDisb = updatedDb.disbursements[idx];
            const originalStatus = currentDisb.สถานะ;
            if (originalStatus !== "อนุมัติแล้ว" && status === "อนุมัติแล้ว") {
              const targetTank = findTank(updatedDb.tanks, currentDisb["ชื่อสินค้า (คลัง)"]);
              const available = targetTank ? parseNum(targetTank.ปริมาณคงเหลือปัจจุบัน) : Infinity;
              if (targetTank && parseNum(currentDisb.จำนวนที่จ่าย) > available) {
                triggerToast(
                  "ไม่อนุญาตให้อนุมัติเบิกเกินคงคลัง",
                  `ถัง ${targetTank["ชื่อคลัง/ถังเก็บ"]} เหลือ ${available} ${targetTank.หน่วยนับ || "ลิตร"} ไม่พอสำหรับเบิก ${currentDisb.จำนวนที่จ่าย}`,
                  "error"
                );
                return;
              }
            }
            updatedDb.disbursements[idx] = {
              ...currentDisb,
              สถานะ: status,
              ...(currentUser?.Name ? { ผู้ตรวจสอบ: currentUser.Name } : {}),
            };
            if (originalStatus !== "อนุมัติแล้ว" && status === "อนุมัติแล้ว") {
              updatedDb = adjustStockForTransaction(updatedDb, "disbursement", currentDisb["ชื่อสินค้า (คลัง)"], currentDisb.จำนวนที่จ่าย, "subtract");
            } else if (originalStatus === "อนุมัติแล้ว" && status !== "อนุมัติแล้ว") {
              updatedDb = adjustStockForTransaction(updatedDb, "disbursement", currentDisb["ชื่อสินค้า (คลัง)"], currentDisb.จำนวนที่จ่าย, "add");
            }
          }
        }

        saveDbState(updatedDb);
        setShowDetailModal(false);
        setConfirm((prev) => ({ ...prev, show: false }));
        triggerToast("อัปเดตสถานะสำเร็จ", `เปลี่ยนสถานะเป็น ${status} เรียบร้อยแล้ว`);
      },
    });
  };

  const handleDeleteRecordFromDetail = (id: string) => {
    if (detailType === "receipt") {
      const billingInfo = getFuelReceiptBillingMap()[id];
      if (billingInfo) {
        triggerToast(
          "ไม่สามารถลบรายการได้",
          `รายการนี้ถูกผูกในใบวางบิล ${billingInfo.billingDocNo} แล้ว กรุณานำออกจากใบวางบิลในจัดซื้อก่อน`,
          "error"
        );
        return;
      }
    }

    setConfirm({
      show: true,
      title: "ยืนยันการลบรายการเอกสาร",
      message: "คุณแน่ใจหรือไม่ว่าต้องการลบรายการนี้ออกจากระบบ? (การกระทำนี้จะคืนยอดสต๊อกหากรายการได้รับการอนุมัติแล้ว)",
      isWarning: true,
      onOk: () => {
        const updatedDb = { ...db };
        if (detailType === "receipt") {
          const idx = updatedDb.receipts.findIndex((r) => r.IDรายการ === id);
          if (idx !== -1) {
            const r = updatedDb.receipts[idx];
            if (r.สถานะ === "อนุมัติแล้ว") {
              adjustStockForTransaction(updatedDb, "receipt", r["ชื่อสินค้า (คลัง)"], r.จำนวนที่ซื้อ, "subtract");
            }
            updatedDb.receipts.splice(idx, 1);
          }
        } else {
          const idx = updatedDb.disbursements.findIndex((d) => d.IDรายการ === id);
          if (idx !== -1) {
            const d = updatedDb.disbursements[idx];
            if (d.สถานะ === "อนุมัติแล้ว") {
              adjustStockForTransaction(updatedDb, "disbursement", d["ชื่อสินค้า (คลัง)"], d.จำนวนที่จ่าย, "add");
            }
            updatedDb.disbursements.splice(idx, 1);
          }
        }

        saveDbState(updatedDb);
        setShowDetailModal(false);
        setConfirm((prev) => ({ ...prev, show: false }));
        triggerToast("ลบสำเร็จ", `ลบเอกสารใบงาน ${id} เรียบร้อยแล้ว`);
      },
    });
  };

  const handleOpenEditInDetail = (id: string) => {
    setShowDetailModal(false);
    if (detailType === "receipt") {
      const match = db.receipts.find((r) => r.IDรายการ === id);
      if (match) {
        setEditingReceipt(match);
        setReceiptEditMode(true);
        setShowReceiptModal(true);
      }
    } else {
      const match = db.disbursements.find((d) => d.IDรายการ === id);
      if (match) {
        setEditingDisbursement(match);
        setDisbursementEditMode(true);
        setShowDisbursementModal(true);
      }
    }
  };

  // ==========================================
  // REPAIR & WORK ORDER HANDLERS
  // ==========================================
  const handleAddRepairTicket = (newTicket: RepairTicket) => {
    const updatedDb = { ...db };
    const tickets = [...(updatedDb.repairTickets || []), newTicket];
    updatedDb.repairTickets = tickets;

    // Recalculate PM schedules
    updatedDb.pmSchedules = recalculatePMSchedules(
      updatedDb.vehicles,
      updatedDb.disbursements || [],
      tickets,
      updatedDb.pmSchedules || [],
      updatedDb.systemSettings?.pmRules
    );

    saveDbState(updatedDb);
  };

  const handleUpdateRepairTicket = (updatedTicket: RepairTicket) => {
    let updatedDb = { ...db };
    const tickets = [...(updatedDb.repairTickets || [])];
    const idx = tickets.findIndex((t) => t.id === updatedTicket.id);

    if (idx !== -1) {
      const oldTicket = tickets[idx];

      // If parts were added or changed during maintenance, deduct stock
      if (
        (updatedTicket.status === "กำลังซ่อม" || updatedTicket.status === "เสร็จสิ้น") &&
        updatedTicket.usedParts &&
        updatedTicket.usedParts.length > 0
      ) {
        // Rollback previously recorded parts for this work order to prevent double deduction
        if (oldTicket.usedParts && oldTicket.usedParts.length > 0) {
          updatedDb = rollbackSparePartsStock(updatedDb, oldTicket);
        }
        // Deduct new parts
        updatedDb = deductSparePartsStock(
          updatedDb,
          updatedTicket.usedParts,
          updatedTicket.workOrderNo || updatedTicket.ticketNo,
          updatedTicket.vehiclePlate,
          updatedTicket.assignedMechanic || currentUser?.Name || "ช่างซ่อมบำรุง",
          currentUser?.Name || "Admin"
        );
      }

      tickets[idx] = updatedTicket;
    } else {
      tickets.push(updatedTicket);
    }

    updatedDb.repairTickets = tickets;
    updatedDb.pmSchedules = recalculatePMSchedules(
      updatedDb.vehicles,
      updatedDb.disbursements || [],
      tickets,
      updatedDb.pmSchedules || [],
      updatedDb.systemSettings?.pmRules
    );

    saveDbState(updatedDb);
  };

  const handleDeleteRepairTicket = (ticketId: string) => {
    let updatedDb = { ...db };
    const tickets = [...(updatedDb.repairTickets || [])];
    const idx = tickets.findIndex((t) => t.id === ticketId);

    if (idx !== -1) {
      const ticket = tickets[idx];
      // Rollback parts stock if work order had deducted parts
      if (ticket.usedParts && ticket.usedParts.length > 0) {
        updatedDb = rollbackSparePartsStock(updatedDb, ticket);
      }
      tickets.splice(idx, 1);
      updatedDb.repairTickets = tickets;
      updatedDb.pmSchedules = recalculatePMSchedules(
        updatedDb.vehicles,
        updatedDb.disbursements || [],
        tickets,
        updatedDb.pmSchedules || [],
        updatedDb.systemSettings?.pmRules
      );
      saveDbState(updatedDb);
      triggerToast("ลบรายการสำเร็จ", `ลบใบแจ้งซ่อม ${ticket.workOrderNo || ticket.ticketNo} เรียบร้อยแล้ว`);
    }
  };

  // ==========================================
  // SPARE PARTS & INVENTORY HANDLERS
  // ==========================================
  const handleAddSparePart = (newPart: SparePart) => {
    const updatedDb = { ...db };
    updatedDb.spareParts = [...(updatedDb.spareParts || []), newPart];
    saveDbState(updatedDb);
  };

  const handleUpdateSparePart = (updatedPart: SparePart) => {
    const updatedDb = { ...db };
    const parts = [...(updatedDb.spareParts || [])];
    const idx = parts.findIndex((p) => p.id === updatedPart.id);
    if (idx !== -1) {
      parts[idx] = updatedPart;
    } else {
      parts.push(updatedPart);
    }
    updatedDb.spareParts = parts;
    saveDbState(updatedDb);
  };

  const handleDeleteSparePart = (partId: string) => {
    const updatedDb = { ...db };
    updatedDb.spareParts = (updatedDb.spareParts || []).filter((p) => p.id !== partId);
    saveDbState(updatedDb);
    triggerToast("ลบอะไหล่สำเร็จ", "นำรายการอะไหล่ออกจากคลังแล้ว");
  };

  const handleAddPartTransaction = (tx: PartTransaction) => {
    const updatedDb = { ...db };
    updatedDb.partTransactions = [tx, ...(updatedDb.partTransactions || [])];
    saveDbState(updatedDb);
  };

  const handleCreatePrFromWorkOrder = (
    ticket: RepairTicket,
    items: Array<{ itemCode: string; description: string; unit: string; requestedQty: number }>,
    suggestedSupplier?: string
  ) => {
    try {
      const created = createProcurementPrFromRepairOrParts({
        projectName: ticket.project,
        suggestedSupplier,
        requester: currentUser?.Name || "ฝ่ายซ่อมบำรุง",
        notes: `ขอซื้อจากใบสั่งซ่อม ${ticket.workOrderNo || ticket.ticketNo} (รถ ${ticket.vehiclePlate})`,
        lines: items,
        sourceRef: {
          system: "repair",
          ticketId: ticket.id,
          docNo: ticket.workOrderNo || ticket.ticketNo,
        },
      });

      const updatedTickets = (dbRef.current.repairTickets || []).map((t) => {
        if (t.id !== ticket.id) return t;
        const nextPrIds = [...(t.linkedPrIds || []), created.prId];
        const nextPrNos = [...(t.linkedPrNos || []), created.prNo];
        const nextStatus =
          t.status === "อนุมัติแล้ว" || t.status === "กำลังซ่อม" ? "รออะไหล่" : t.status;
        return {
          ...t,
          externalVendorName: ticket.externalVendorName || t.externalVendorName,
          linkedPrIds: nextPrIds,
          linkedPrNos: nextPrNos,
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        };
      });

      saveDbState({
        ...dbRef.current,
        repairTickets: updatedTickets,
      });

      logAuditEvent(
        "CREATE",
        "REPAIR",
        `ใบขอซื้อ ${created.prNo} จากใบสั่งซ่อม ${ticket.workOrderNo || ticket.ticketNo}`,
        `ส่งรายการขอซื้ออะไหล่/งานซ่อมอู่นอก ${items.length} รายการ ไปยังระบบจัดซื้อกลาง (โครงการ ${created.projectName})`
      );

      triggerToast(
        `สร้างใบขอซื้อ ${created.prNo} สำเร็จ`,
        `ส่งคำขอซื้อไปยังระบบจัดซื้อกลาง (${created.projectName}) และเชื่อมกับใบสั่งซ่อมแล้ว`,
        "success"
      );
    } catch (error) {
      triggerToast(
        "สร้างใบขอซื้อ (PR) ไม่สำเร็จ",
        error instanceof Error ? error.message : "เกิดข้อผิดพลาดในการเชื่อมระบบจัดซื้อ",
        "error"
      );
    }
  };

  const handleCreatePrFromParts = (
    part: SparePart,
    qty: number,
    supplier?: string,
    projectName?: string
  ) => {
    try {
      const created = createProcurementPrFromRepairOrParts({
        projectName,
        suggestedSupplier: supplier || part.supplierMerchant,
        requester: currentUser?.Name || "คลังอะไหล่",
        notes: `ขอเติมสต็อกอะไหล่ ${part.partCode} ${part.name} (คลัง ${part.warehouse || "คลังกลาง"})`,
        lines: [
          {
            itemCode: part.partCode,
            description: part.name,
            unit: part.unit || "ชิ้น",
            requestedQty: Math.max(1, Number(qty) || 1),
          },
        ],
        sourceRef: {
          system: "parts",
          partId: part.id,
          docNo: part.partCode,
        },
      });

      logAuditEvent(
        "CREATE",
        "PARTS",
        `ใบขอซื้ออะไหล่ ${created.prNo} (${part.partCode})`,
        `ขอซื้อ ${part.name} จำนวน ${qty} ${part.unit} เข้าโครงการ ${created.projectName}`
      );

      triggerToast(
        `ส่งใบขอซื้อ ${created.prNo} แล้ว`,
        `ส่งขอซื้อ ${part.name} x ${qty} ${part.unit} ไปยังฝ่ายจัดซื้อ (${created.projectName}) เรียบร้อย`,
        "success"
      );
    } catch (error) {
      triggerToast(
        "สร้างใบขอซื้ออะไหล่ไม่สำเร็จ",
        error instanceof Error ? error.message : "เกิดข้อผิดพลาดในการเชื่อมระบบจัดซื้อ",
        "error"
      );
    }
  };

  // ==========================================
  // ASSET RELOCATION & FLEET MOVEMENT HANDLERS
  // ==========================================
  const handleAddRelocation = (newReloc: RelocationRequest) => {
    const updatedDb = { ...db };
    const relocs = [newReloc, ...(updatedDb.relocationRequests || [])];
    updatedDb.relocationRequests = relocs;

    // Recalculate live vehicle state across the fleet
    updatedDb.vehicles = syncVehicleState(
      updatedDb.vehicles,
      relocs,
      updatedDb.repairTickets || [],
      updatedDb.disbursements || []
    );

    saveDbState(updatedDb);
    triggerToast("สร้างใบแจ้งย้ายสำเร็จ", `บันทึกรายการแจ้งย้าย ${newReloc.vehiclePlate} เรียบร้อยแล้ว`);
  };

  const handleUpdateRelocation = (id: string, updated: Partial<RelocationRequest>) => {
    let updatedDb = { ...db };
    const relocs = [...(updatedDb.relocationRequests || [])];
    const idx = relocs.findIndex((r) => r.id === id);
    if (idx !== -1) {
      relocs[idx] = { ...relocs[idx], ...updated };
      updatedDb.relocationRequests = relocs;

      // Recalculate live vehicle state across the fleet
      updatedDb.vehicles = syncVehicleState(
        updatedDb.vehicles,
        relocs,
        updatedDb.repairTickets || [],
        updatedDb.disbursements || []
      );

      saveDbState(updatedDb);
      triggerToast("อัปเดตใบแจ้งย้ายสำเร็จ", `ปรับสถานะเป็น [${relocs[idx].status}] เรียบร้อยแล้ว`);
    }
  };

  const handleDeleteRelocation = (relocId: string) => {
    let updatedDb = { ...db };
    const relocs = (updatedDb.relocationRequests || []).filter((r) => r.id !== relocId);
    updatedDb.relocationRequests = relocs;

    // Recalculate live vehicle state
    updatedDb.vehicles = syncVehicleState(
      updatedDb.vehicles,
      relocs,
      updatedDb.repairTickets || [],
      updatedDb.disbursements || []
    );

    saveDbState(updatedDb);
    triggerToast("ลบรายการแจ้งย้ายแล้ว", "นำข้อมูลการแจ้งย้ายออกจากระบบเรียบร้อย");
  };

  // ==========================================
  // SYSTEM SETTINGS HANDLERS (No-Code Config)
  // ==========================================
  const handleSaveSystemSettings = (newSettings: SystemSettings) => {
    let updatedDb: Database = {
      ...db,
      systemSettings: newSettings,
    };

    // Immediately recalculate PM schedules with the new custom PM rules if defined
    if (newSettings.pmRules && newSettings.pmRules.length > 0) {
      updatedDb.pmSchedules = recalculatePMSchedules(
        updatedDb.vehicles,
        updatedDb.disbursements || [],
        updatedDb.repairTickets || [],
        updatedDb.pmSchedules || [],
        newSettings.pmRules
      );
    }

    // Immediately recalculate stock alert flags or sync vehicle states as needed
    if (updatedDb.relocationRequests) {
      updatedDb.vehicles = syncVehicleState(
        updatedDb.vehicles,
        updatedDb.relocationRequests,
        updatedDb.repairTickets || [],
        updatedDb.disbursements || []
      );
    }

    saveDbState(updatedDb);

    logAuditEvent(
      "UPDATE",
      "SYSTEM",
      "ตั้งค่าระบบ (System Settings)",
      `อัปเดตเกณฑ์การคำนวณและข้อมูลพื้นฐานโดยไม่ต้องแก้โค้ด โดย ${currentUser?.Name || "ผู้ดูแลระบบ"}`
    );

    triggerToast(
      "บันทึกการตั้งค่าระบบแล้ว",
      "บันทึกการตั้งค่าลงในเบราว์เซอร์เรียบร้อยแล้ว"
    );
  };

  const pendingRelocationsCount = (db.relocationRequests || []).filter(
    (r) => r.status === "รอส่งมอบ" || r.status === "อยู่ระหว่างเคลื่อนย้าย"
  ).length;

  const pendingRepairsCount = (db.repairTickets || []).filter(
    (t) => t.status === "รอตรวจสอบ"
  ).length;

  const lowStockPartsCount = (db.spareParts || []).filter(
    (p) => Number(p.currentStock) <= Number(p.minStock)
  ).length;

  const lowStockFuelCount = (db.tanks || []).filter(
    (t) => Number(t.ปริมาณคงเหลือปัจจุบัน) <= Number(t.เกณฑ์แจ้งเตือนต่ำวิกฤต)
  ).length;

  const getActiveTabInfo = () => {
    switch (currentTab) {
      case "dashboard":
        return {
          group: "ภาพรวม",
          title: "ภาพรวมสต็อกและความพร้อมใช้งาน",
          icon: LayoutDashboard,
        };
      case "reports":
        return {
          group: "ภาพรวม",
          title: "รายงานและสรุปค่าใช้จ่าย",
          icon: BarChart3,
        };
      case "receipts":
        return {
          group: "งานน้ำมัน",
          title: "จัดซื้อและรับเข้าน้ำมัน",
          icon: ArrowDownToLine,
        };
      case "disbursements":
        return {
          group: "งานน้ำมัน",
          title: "เบิกจ่ายน้ำมันไซต์งาน",
          icon: ArrowUpFromLine,
        };
      case "relocation":
        return {
          group: "เครื่องจักร",
          title: "แจ้งย้ายสถานที่ใช้งาน",
          icon: Truck,
        };
      case "repair":
        return {
          group: "ซ่อมบำรุง",
          title: "แจ้งซ่อมและบำรุงรักษา",
          icon: Wrench,
        };
      case "parts":
        return {
          group: "คลังอะไหล่",
          title: "สต็อกและเบิก-โอนอะไหล่",
          icon: Package,
        };
      case "masterdata":
        return {
          group: "ตั้งค่า",
          title: "ข้อมูลหลักคลังน้ำมัน",
          icon: Settings2,
        };
      case "settings":
        return {
          group: "ตั้งค่า",
          title: "ตั้งค่าสูตรคำนวณและเกณฑ์เตือน",
          icon: Sliders,
        };
      case "history":
        return {
          group: "งานน้ำมัน",
          title: "สมุดบัญชีคุมน้ำมัน",
          icon: ClipboardList,
        };
      default:
        return {
          group: "ภาพรวม",
          title: "ภาพรวมสต็อกน้ำมัน",
          icon: LayoutDashboard,
        };
    }
  };

  const activeTabInfo = getActiveTabInfo();
  const ActiveTabIcon = activeTabInfo.icon;

  return (
    <div className="min-h-full flex bg-slate-50 text-slate-800 antialiased">
      {/* 1. LEFT-HAND SIDEBAR (Desktop Fixed/Sticky + Mobile Responsive Drawer) */}
      <Sidebar
        currentTab={currentTab}
        onSelectTab={(tab) => {
          setCurrentTab(tab);
          if (tab === "dashboard" || tab === "reports") {
            setFilterProjectName("all");
          }
        }}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        currentUser={currentUser}
        frontendOnly
        pendingRelocationsCount={pendingRelocationsCount}
        pendingRepairsCount={pendingRepairsCount}
        lowStockPartsCount={lowStockPartsCount}
        lowStockFuelCount={lowStockFuelCount}
        onOpenNewReceipt={() => handleOpenNewReceiptModal()}
        onOpenNewDisbursement={() => handleOpenNewDisbursementModal()}
        onOpenNewRepair={() => setCurrentTab("repair")}
      />

      {/* 2. MAIN CONTENT WRAPPER */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen overflow-x-hidden">
        {/* Sticky Top Header bar with Breadcrumb, Quick Actions & User Context */}
        <header className="app-page-header h-13 bg-white border-b border-slate-200 sticky top-0 z-30">
          <div className="w-full h-full max-w-[1920px] mx-auto px-3 sm:px-5 flex items-center justify-between">
            {/* Left: Mobile Drawer Trigger & Breadcrumb */}
            <div className="flex items-center space-x-2 sm:space-x-3.5 min-w-0">
              <button
                onClick={() => setIsMobileMenuOpen(true)}
                className="md:hidden p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer border border-slate-200/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
                title="เปิดเมนูการใช้งาน"
                aria-label="เปิดเมนูการใช้งาน"
                aria-controls="fuel-sidebar"
                aria-expanded={isMobileMenuOpen}
              >
                <Menu aria-hidden="true" className="w-5 h-5" />
              </button>

              <div className="min-w-0">
                <div className="flex items-center space-x-2">
                  <h1 className="text-sm sm:text-base font-semibold text-slate-900 truncate flex items-center space-x-1.5">
                    <ActiveTabIcon aria-hidden="true" className="w-4 h-4 text-slate-500 inline-block shrink-0" />
                    <span>{activeTabInfo.title}</span>
                  </h1>
                </div>
              </div>
            </div>

            {/* Right: Quick Actions */}
            <div className="flex items-center space-x-2 shrink-0">
              <div className="hidden lg:flex items-center space-x-2">
                <button
                  onClick={() => setCurrentTab("repair")}
                  className="h-8 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium px-2.5 rounded-lg flex items-center space-x-1.5 transition cursor-pointer"
                >
                  <Wrench aria-hidden="true" className="w-3.5 h-3.5 text-slate-500" />
                  <span>แจ้งซ่อม</span>
                </button>
                <button
                  onClick={() => handleOpenNewReceiptModal()}
                  className="h-8 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium px-2.5 rounded-lg flex items-center space-x-1.5 transition cursor-pointer"
                >
                  <ArrowDownToLine aria-hidden="true" className="w-3.5 h-3.5 text-emerald-700" />
                  <span>รับเข้าน้ำมัน</span>
                </button>
                <button
                  onClick={() => handleOpenNewDisbursementModal()}
                  className="app-primary-button h-8 bg-[#0F4C81] hover:bg-[#0c3d68] text-white text-xs font-medium px-3 rounded-lg flex items-center space-x-1.5 transition cursor-pointer"
                >
                  <ArrowUpFromLine aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>+ เบิกจ่ายน้ำมัน</span>
                </button>
              </div>
            </div>
          </div>
        </header>

        {/* 3. MAIN TAB CONTENT */}
        <main className="flex-1 w-full max-w-[1920px] mx-auto px-3 py-4 sm:px-5 sm:py-5 space-y-4 pb-24 md:pb-8">
          {currentTab === "dashboard" && (
            <DashboardTab
              tanks={db.tanks}
              receipts={db.receipts}
              disbursements={db.disbursements}
              projects={db.projects}
              vehicles={db.vehicles}
              drivers={db.drivers}
              relocationRequests={db.relocationRequests}
              repairTickets={db.repairTickets}
              spareParts={db.spareParts}
              partTransactions={db.partTransactions}
              tabMode="dashboard"
              initialStockCategory="all"
              onFilterDisbursementsByProject={handleFilterDisoutByProject}
              onFilterDisbursementsByVehicle={handleFilterDisoutByVehicle}
              onOpenReceiptModalWithTank={handleOpenNewReceiptModal}
              onOpenDisbursementModalWithTank={handleOpenNewDisbursementModal}
              onNavigateToTab={(tab) => {
                if (tab === "masterdata" && onOpenMasterData) {
                  onOpenMasterData("tanks");
                  return;
                }
                setCurrentTab(tab);
              }}
              onOpenRepairModal={(vehiclePlate, projectName) => {
                setCurrentTab("repair");
              }}
              onOpenRelocationModal={() => {
                setCurrentTab("relocation");
              }}
            />
          )}

          {currentTab === "reports" && (
            <DashboardTab
              tanks={db.tanks}
              receipts={db.receipts}
              disbursements={db.disbursements}
              projects={db.projects}
              vehicles={db.vehicles}
              drivers={db.drivers}
              relocationRequests={db.relocationRequests}
              repairTickets={db.repairTickets}
              spareParts={db.spareParts}
              partTransactions={db.partTransactions}
              tabMode="reports"
              initialReportSubTab="purchases"
              onFilterDisbursementsByProject={handleFilterDisoutByProject}
              onFilterDisbursementsByVehicle={handleFilterDisoutByVehicle}
              onOpenReceiptModalWithTank={handleOpenNewReceiptModal}
              onOpenDisbursementModalWithTank={handleOpenNewDisbursementModal}
              onNavigateToTab={(tab) => {
                if (tab === "masterdata" && onOpenMasterData) {
                  onOpenMasterData("tanks");
                  return;
                }
                setCurrentTab(tab);
              }}
              onOpenRepairModal={(vehiclePlate, projectName) => {
                setCurrentTab("repair");
              }}
              onOpenRelocationModal={() => {
                setCurrentTab("relocation");
              }}
            />
          )}

        {currentTab === "receipts" && (
          <ReceiptsTab
            receipts={db.receipts}
            tanks={db.tanks}
            merchants={db.merchants}
            onOpenForm={() => handleOpenNewReceiptModal()}
            onOpenImport={() => {
              setCsvType("receipts");
              setShowCsvModal(true);
            }}
            onViewDetails={(id) => {
              const matched = db.receipts.find((r) => r.IDรายการ === id);
              if (matched) {
                setSelectedRecord(matched);
                setDetailType("receipt");
                setShowDetailModal(true);
              }
            }}
            onOpenFinance={onOpenFinance}
            onOpenProcurementBilling={onOpenProcurementBilling}
          />
        )}

        {currentTab === "disbursements" && (
          <DisbursementsTab
            disbursements={db.disbursements}
            tanks={db.tanks}
            projects={db.projects}
            filterProject={filterProjectName}
            onOpenForm={() => handleOpenNewDisbursementModal()}
            onOpenImport={() => {
              setCsvType("disbursements");
              setShowCsvModal(true);
            }}
            onViewDetails={(id) => {
              const matched = db.disbursements.find((d) => d.IDรายการ === id);
              if (matched) {
                setSelectedRecord(matched);
                setDetailType("disbursement");
                setShowDetailModal(true);
              }
            }}
          />
        )}

        {currentTab === "relocation" && (
          <AssetRelocationTab
            relocations={db.relocationRequests || []}
            vehicles={db.vehicles || []}
            drivers={db.drivers || []}
            projects={db.projects || []}
            currentUser={currentUser.Name}
            onAddRelocation={handleAddRelocation}
            onUpdateRelocation={handleUpdateRelocation}
            onDeleteRelocation={handleDeleteRelocation}
            onRequestRepairForVehicle={() => {
              setCurrentTab("repair");
            }}
            onTriggerToast={triggerToast}
          />
        )}

        {currentTab === "repair" && (
          <RepairManagementTab
            repairTickets={db.repairTickets || []}
            spareParts={db.spareParts || []}
            pmSchedules={db.pmSchedules || []}
            mechanics={db.mechanics || []}
            vehicles={db.vehicles || []}
            drivers={db.drivers || []}
            projects={db.projects || []}
            merchants={db.merchants || []}
            currentUser={currentUser.Name}
            currentUserRole={currentUser.Role}
            repairBudgetConfig={db.systemSettings?.repairBudget}
            onAddRepairTicket={handleAddRepairTicket}
            onUpdateRepairTicket={handleUpdateRepairTicket}
            onDeleteRepairTicket={handleDeleteRepairTicket}
            onCreatePrFromWorkOrder={handleCreatePrFromWorkOrder}
            onOpenFinance={onOpenFinance}
            onOpenProcurementBilling={onOpenProcurementBilling}
            onTriggerToast={triggerToast}
          />
        )}

        {currentTab === "parts" && (
          <SparePartsInventoryTab
            spareParts={db.spareParts || []}
            partTransactions={db.partTransactions || []}
            merchants={db.merchants || []}
            projects={db.projects || []}
            currentUser={currentUser.Name}
            onAddSparePart={handleAddSparePart}
            onUpdateSparePart={handleUpdateSparePart}
            onDeleteSparePart={handleDeleteSparePart}
            onAddPartTransaction={handleAddPartTransaction}
            onCreatePrFromParts={handleCreatePrFromParts}
            onOpenFinance={onOpenFinance}
            onOpenProcurementBilling={onOpenProcurementBilling}
            onTriggerToast={triggerToast}
          />
        )}

        {currentTab === "history" && (
          <CombinedHistoryTab
            receipts={db.receipts}
            disbursements={db.disbursements}
            tanks={db.tanks}
            onOpenReceiptModal={() => handleOpenNewReceiptModal()}
            onOpenDisbursementModal={() => handleOpenNewDisbursementModal()}
            onOpenImport={(type) => {
              setCsvType(type);
              setShowCsvModal(true);
            }}
            onViewDetails={(id, type) => {
              if (type === "receipt") {
                const matched = db.receipts.find((r) => r.IDรายการ === id);
                if (matched) {
                  setSelectedRecord(matched);
                  setDetailType("receipt");
                  setShowDetailModal(true);
                }
              } else {
                const matched = db.disbursements.find((d) => d.IDรายการ === id);
                if (matched) {
                  setSelectedRecord(matched);
                  setDetailType("disbursement");
                  setShowDetailModal(true);
                }
              }
            }}
          />
        )}

        {currentTab === "masterdata" && (
          <MasterDataTab
            tanks={db.tanks}
            vehicles={db.vehicles}
            drivers={db.drivers || []}
            projects={db.projects}
            merchants={db.merchants}
            mechanics={db.mechanics || []}
            spareParts={db.spareParts || []}
            users={db.users}
            onToggleUserStatus={handleToggleUserStatus}
            onAdd={(sub) => {
              setMasterSubTab(sub);
              setEditIndex(null);
              setShowMasterModal(true);
            }}
            onEdit={(sub, idx) => {
              setMasterSubTab(sub);
              setEditIndex(idx);
              let activeData = null;
              if (sub === "tanks") activeData = db.tanks[idx];
              else if (sub === "vehicles") activeData = db.vehicles[idx];
              else if (sub === "drivers") activeData = (db.drivers || [])[idx];
              else if (sub === "projects") activeData = db.projects[idx];
              else if (sub === "merchants") activeData = db.merchants[idx];
              else if (sub === "mechanics") activeData = (db.mechanics || [])[idx];
              else if (sub === "spareparts") activeData = (db.spareParts || [])[idx];
              else if (sub === "users") activeData = db.users[idx];

              setSelectedRecord(activeData);
              setShowMasterModal(true);
            }}
            onDelete={(sub, idx) => {
              handleMasterDelete(sub, idx);
            }}
            onImportMerchants={handleImportMerchants}
            showToast={triggerToast}
          />
        )}

        {currentTab === "settings" && (
          <SystemSettingsTab
            settings={db.systemSettings}
            currentUser={currentUser}
            onSaveSettings={handleSaveSystemSettings}
            onTriggerToast={triggerToast}
            onOpenCentralCompanies={onOpenMasterData ? () => onOpenMasterData("companies") : undefined}
          />
        )}
      </main>

      {/* FOOTER (BTC Light Brand Theme) */}
      <footer className="bg-white border-t border-slate-200 text-slate-600 py-4 text-center text-xs font-semibold mt-auto shadow-2xs">
        <p className="font-black text-[#003882]">
          © 2026 บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด (BTC) — ระบบสต็อกน้ำมัน & เคลื่อนย้าย & แจ้งซ่อมเครื่องจักร (BTC SDMS)
        </p>
        <div className="flex items-center justify-center space-x-2 mt-1">
          <span className="text-[10.5px] font-black text-white bg-emerald-600 px-2.5 py-0.5 rounded-md shadow-2xs">
            Tel. 044-611835
          </span>
          <span className="text-[10px] text-emerald-700 font-extrabold">
            ปลอดภัย SAFETY • คุณภาพ QUALITY • ซื่อสัตย์ INTEGRITY
          </span>
        </div>
      </footer>
    </div>

      {/* FORM MODAL 1: RECEIPTS */}
      <ReceiptModal
        show={showReceiptModal}
        editMode={receiptEditMode}
        editingReceipt={editingReceipt}
        initialTankId={initialTankForForm}
        tanks={db.tanks}
        merchants={db.merchants}
        projects={db.projects}
        users={db.users}
        currentUser={currentUser}
        onClose={() => setShowReceiptModal(false)}
        onSubmit={handleReceiptSubmit}
        generateNextId={getNextReceiptId}
      />

      {/* FORM MODAL 2: DISBURSEMENTS */}
      <DisbursementModal
        show={showDisbursementModal}
        editMode={disbursementEditMode}
        editingDisbursement={editingDisbursement}
        initialTankId={initialTankForForm}
        tanks={db.tanks}
        receipts={db.receipts}
        disbursements={db.disbursements}
        vehicles={db.vehicles}
        drivers={db.drivers || []}
        projects={db.projects}
        users={db.users}
        currentUser={currentUser}
        onClose={() => setShowDisbursementModal(false)}
        onSubmit={handleDisbursementSubmit}
        generateNextId={getNextDisbursementId}
      />

      {/* FORM MODAL 3: MASTER DATA ADD/EDIT */}
      <MasterDataModal
        show={showMasterModal}
        subTab={masterSubTab}
        editIndex={masterEditIndex}
        activeData={selectedRecord}
        onClose={() => {
          setShowMasterModal(false);
          setEditIndex(null);
        }}
        onSubmit={handleMasterSubmit}
        generateNextId={getNextMasterId}
      />

      {/* MODAL 4: CSV EXCEL IMPORTER */}
      <CsvImportModal
        show={showCsvModal}
        type={csvType}
        onClose={() => setShowCsvModal(false)}
        onImportComplete={handleCsvImportComplete}
        showToast={triggerToast}
        db={db}
      />

      {/* MODAL 5: DOCUMENT DETAILS VIEW & AUDITING */}
      <DetailModal
        show={showDetailModal}
        type={detailType}
        record={selectedRecord}
        tanks={db.tanks}
        onClose={() => setShowDetailModal(false)}
        onVerify={handleVerifyTransaction}
        onResetVerify={() => handleVerifyTransaction("รอตรวจสอบ")}
        onOpenEdit={handleOpenEditInDetail}
        onDelete={handleDeleteRecordFromDetail}
        onOpenFinance={onOpenFinance}
        onOpenProcurementBilling={onOpenProcurementBilling}
      />

      {/* REUSABLE CONFIRM DIALOG */}
      <ConfirmModal
        show={confirm.show}
        title={confirm.title}
        message={confirm.message}
        isWarning={confirm.isWarning}
        onConfirm={confirm.onOk}
        onCancel={() => setConfirm((prev) => ({ ...prev, show: false }))}
      />

      {/* FLOATING TOASTS SYSTEM */}
      <Toast
        show={toast.show}
        title={toast.title}
        desc={toast.desc}
        type={toast.type}
        onClose={closeToast}
      />

    </div>
  );
}
