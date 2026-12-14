/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from "react";
import {
  Package,
  Plus,
  Search,
  AlertTriangle,
  ArrowDownLeft,
  ArrowRightLeft,
  DollarSign,
  Truck,
  Edit2,
  Trash2,
  History,
  X,
  SlidersHorizontal,
  ChevronDown,
  Layers,
  ArrowUpRight,
  Filter,
  ExternalLink,
  ShoppingCart,
} from "lucide-react";
import { SparePart, PartTransaction, PartCategory, Merchant, Project } from "../types";
import { useRepairAndPartsBillingMap } from "../../../integrations/repairToProcurement";

interface SparePartsInventoryTabProps {
  spareParts: SparePart[];
  partTransactions: PartTransaction[];
  merchants: Merchant[];
  projects?: Project[];
  currentUser: string;
  onAddSparePart: (part: SparePart) => void;
  onUpdateSparePart: (part: SparePart) => void;
  onDeleteSparePart: (partId: string) => void;
  onAddPartTransaction: (tx: PartTransaction) => void;
  onCreatePrFromParts?: (
    part: SparePart,
    qty: number,
    supplier?: string,
    projectName?: string
  ) => void;
  onOpenFinance?: (target?: { handoffId?: string; dbmId?: string }) => void;
  onOpenProcurementBilling?: (target?: {
    projectName?: string;
    billingDocId?: string;
    docId?: string;
    section?: "pr" | "po" | "billing_vr";
    billingTrack?: "concrete" | "general" | "stone_material" | "fuel";
  }) => void;
  onTriggerToast: (title: string, desc: string, type?: "success" | "error") => void;
}

const WAREHOUSES = [
  "คลังกลาง (HQ บุรีรัมย์)",
  "คลังไซต์งาน สาย 24",
  "คลังไซต์งาน 226",
  "คลังเหมืองหินประโคนชัย",
  "คลังซ่อมเคลื่อนที่ (Service Truck)",
];

const CATEGORIES: PartCategory[] = [
  "ไส้กรอง",
  "น้ำมันหล่อลื่น & ของเหลว",
  "ระบบเบรก",
  "แบตเตอรี่ & ระบบไฟ",
  "ยางและล้อ",
  "ระบบช่วงล่าง & บังคับเลี้ยว",
  "ระบบเครื่องยนต์ & ส่งกำลัง",
  "ระบบไฮดรอลิก",
  "ระบบแอร์ & ระบายความร้อน",
  "น็อต สลัก & ซีลยาง",
  "อุปกรณ์สิ้นเปลือง & เครื่องมือ",
  "อื่นๆ",
];

export default function SparePartsInventoryTab({
  spareParts,
  partTransactions,
  merchants,
  projects = [],
  currentUser,
  onAddSparePart,
  onUpdateSparePart,
  onDeleteSparePart,
  onAddPartTransaction,
  onCreatePrFromParts,
  onOpenFinance,
  onOpenProcurementBilling,
  onTriggerToast,
}: SparePartsInventoryTabProps) {
  const billingMap = useRepairAndPartsBillingMap();
  const [activeSubTab, setActiveSubTab] = useState<"catalog" | "history">("catalog");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ทั้งหมด");
  const [selectedWarehouse, setSelectedWarehouse] = useState<string>("ทั้งหมด");
  const [stockStatusFilter, setStockStatusFilter] = useState<"all" | "low" | "out">("all");

  // Modals
  const [showAddEditModal, setShowAddEditModal] = useState(false);
  const [editingPart, setEditingPart] = useState<SparePart | null>(null);

  const [showStockInModal, setShowStockInModal] = useState(false);
  const [stockInTargetPart, setStockInTargetPart] = useState<SparePart | null>(null);

  // Request PR Modal
  const [showPrModal, setShowPrModal] = useState(false);
  const [prTargetPart, setPrTargetPart] = useState<SparePart | null>(null);
  const [prQty, setPrQty] = useState(1);
  const [prSupplier, setPrSupplier] = useState("");
  const [prProject, setPrProject] = useState("");

  // Stock Transfer Modal
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferTargetPart, setTransferTargetPart] = useState<SparePart | null>(null);
  const [transferFromWarehouse, setTransferFromWarehouse] = useState(WAREHOUSES[0]);
  const [transferToWarehouse, setTransferToWarehouse] = useState(WAREHOUSES[1]);
  const [transferQty, setTransferQty] = useState(1);
  const [transferNotes, setTransferNotes] = useState("");

  // Stock Adjustment Modal
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [adjustTargetPart, setAdjustTargetPart] = useState<SparePart | null>(null);
  const [adjustedQty, setAdjustedQty] = useState(0);
  const [adjustReason, setAdjustReason] = useState("ตรวจนับสต็อกประจำเดือน");

  // Stock In Form State
  const [stockInQty, setStockInQty] = useState(1);
  const [stockInUnitPrice, setStockInUnitPrice] = useState<number | "">("");
  const [stockInSupplier, setStockInSupplier] = useState("");
  const [stockInRefNo, setStockInRefNo] = useState("");
  const [stockInPoNo, setStockInPoNo] = useState("");
  const [stockInProject, setStockInProject] = useState("");
  const [stockInWarehouse, setStockInWarehouse] = useState(WAREHOUSES[0]);
  const [stockInNotes, setStockInNotes] = useState("");

  // Part Form State
  const [partForm, setPartForm] = useState<Partial<SparePart>>({
    partCode: "",
    name: "",
    category: "ไส้กรอง",
    warehouse: WAREHOUSES[0],
    unit: "ชิ้น",
    currentStock: 0,
    minStock: 2,
    costPrice: 0,
    standardPrice: 0,
    locationBin: "",
    supplierMerchant: "",
    compatibleVehicles: "",
    notes: "",
  });

  // Low Stock Items
  const lowStockParts = useMemo(() => {
    return spareParts.filter((p) => Number(p.currentStock) <= Number(p.minStock));
  }, [spareParts]);

  const outOfStockParts = useMemo(() => {
    return spareParts.filter((p) => Number(p.currentStock) <= 0);
  }, [spareParts]);

  // Inventory Valuation
  const totalValuation = useMemo(() => {
    return spareParts.reduce((sum, p) => sum + Number(p.currentStock) * Number(p.costPrice || 0), 0);
  }, [spareParts]);

  // Filtered Parts
  const filteredParts = useMemo(() => {
    return spareParts.filter((p) => {
      if (stockStatusFilter === "low" && Number(p.currentStock) > Number(p.minStock)) return false;
      if (stockStatusFilter === "out" && Number(p.currentStock) > 0) return false;
      if (selectedCategory !== "ทั้งหมด" && p.category !== selectedCategory) return false;
      if (selectedWarehouse !== "ทั้งหมด" && (p.warehouse || WAREHOUSES[0]) !== selectedWarehouse) return false;
      if (searchTerm.trim() !== "") {
        const query = searchTerm.toLowerCase();
        const matchCode = (p.partCode || "").toLowerCase().includes(query);
        const matchName = (p.name || "").toLowerCase().includes(query);
        const matchLoc = (p.locationBin || "").toLowerCase().includes(query);
        const matchComp = (p.compatibleVehicles || "").toLowerCase().includes(query);
        const matchWh = (p.warehouse || "").toLowerCase().includes(query);
        if (!matchCode && !matchName && !matchLoc && !matchComp && !matchWh) return false;
      }
      return true;
    });
  }, [spareParts, stockStatusFilter, selectedCategory, selectedWarehouse, searchTerm]);

  // Handle Open Add Part Modal
  const handleOpenAdd = () => {
    setEditingPart(null);
    setPartForm({
      partCode: `PRT-${String(spareParts.length + 1).padStart(3, "0")}`,
      name: "",
      category: "ไส้กรอง",
      warehouse: WAREHOUSES[0],
      unit: "ชิ้น",
      currentStock: 0,
      minStock: 2,
      costPrice: 0,
      standardPrice: 0,
      locationBin: "A1-01",
      supplierMerchant: merchants[0]?.["ชื่อร้านค้า/ผู้ให้บริการ"] || "",
      compatibleVehicles: "",
      notes: "",
    });
    setShowAddEditModal(true);
  };

  // Handle Open Edit Part Modal
  const handleOpenEdit = (part: SparePart) => {
    setEditingPart(part);
    setPartForm({ ...part });
    setShowAddEditModal(true);
  };

  // Save Part Form (Add or Edit)
  const handleSavePart = (e: React.FormEvent) => {
    e.preventDefault();
    if (!partForm.partCode || !partForm.name) {
      onTriggerToast("ข้อมูลไม่ครบถ้วน", "โปรดระบุรหัสอะไหล่และชื่อรายการ", "error");
      return;
    }

    if (editingPart) {
      const updated: SparePart = {
        ...editingPart,
        partCode: partForm.partCode.trim(),
        name: partForm.name.trim(),
        category: (partForm.category as PartCategory) || "อื่นๆ",
        warehouse: partForm.warehouse || WAREHOUSES[0],
        unit: partForm.unit?.trim() || "ชิ้น",
        currentStock: Number(partForm.currentStock) || 0,
        minStock: Number(partForm.minStock) || 0,
        costPrice: Number(partForm.costPrice) || 0,
        standardPrice: Number(partForm.standardPrice) || 0,
        locationBin: partForm.locationBin?.trim() || "",
        supplierMerchant: partForm.supplierMerchant?.trim() || "",
        compatibleVehicles: partForm.compatibleVehicles?.trim() || "",
        notes: partForm.notes?.trim() || "",
        updatedAt: new Date().toISOString(),
      };
      onUpdateSparePart(updated);
      onTriggerToast("อัปเดตอะไหล่สำเร็จ", `บันทึกข้อมูล ${updated.name} แล้ว`, "success");
    } else {
      const newPart: SparePart = {
        id: `PRT-${Date.now()}`,
        partCode: partForm.partCode.trim(),
        name: partForm.name.trim(),
        category: (partForm.category as PartCategory) || "อื่นๆ",
        warehouse: partForm.warehouse || WAREHOUSES[0],
        unit: partForm.unit?.trim() || "ชิ้น",
        currentStock: Number(partForm.currentStock) || 0,
        minStock: Number(partForm.minStock) || 0,
        costPrice: Number(partForm.costPrice) || 0,
        standardPrice: Number(partForm.standardPrice) || 0,
        locationBin: partForm.locationBin?.trim() || "",
        supplierMerchant: partForm.supplierMerchant?.trim() || "",
        compatibleVehicles: partForm.compatibleVehicles?.trim() || "",
        notes: partForm.notes?.trim() || "",
        createdAt: new Date().toISOString(),
      };
      onAddSparePart(newPart);
      onTriggerToast("เพิ่มอะไหล่ใหม่สำเร็จ", `เพิ่ม ${newPart.name} เข้าระบบแล้ว`, "success");
    }
    setShowAddEditModal(false);
  };

  // Open Request PR Modal
  const handleOpenPrModal = (part: SparePart) => {
    setPrTargetPart(part);
    const suggestedQty = Math.max(1, Number(part.minStock || 2) * 2 - Number(part.currentStock || 0));
    setPrQty(suggestedQty);
    setPrSupplier(part.supplierMerchant || merchants[0]?.["ชื่อร้านค้า/ผู้ให้บริการ"] || "");
    setPrProject(projects[0]?.["ชื่อโครงการ/ไซต์งาน"] || "");
    setShowPrModal(true);
  };

  const handleExecutePrRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prTargetPart || !onCreatePrFromParts) return;
    const qty = Number(prQty);
    if (qty <= 0) {
      onTriggerToast("จำนวนไม่ถูกต้อง", "โปรดระบุจำนวนขอซื้ออย่างน้อย 1 หน่วย", "error");
      return;
    }
    onCreatePrFromParts(prTargetPart, qty, prSupplier.trim(), prProject.trim());
    setShowPrModal(false);
  };

  // Open Stock-In (Receive Parts) Modal
  const handleOpenStockIn = (part: SparePart) => {
    setStockInTargetPart(part);
    setStockInQty(1);
    setStockInUnitPrice(part.costPrice || 0);
    setStockInSupplier(part.supplierMerchant || merchants[0]?.["ชื่อร้านค้า/ผู้ให้บริการ"] || "");
    setStockInWarehouse(part.warehouse || WAREHOUSES[0]);
    setStockInRefNo(`INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`);
    setStockInPoNo("");
    setStockInProject(projects[0]?.["ชื่อโครงการ/ไซต์งาน"] || "");
    setStockInNotes("");
    setShowStockInModal(true);
  };

  // Execute Stock-In Submit
  const handleExecuteStockIn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockInTargetPart) return;

    const qty = Number(stockInQty);
    if (qty <= 0) {
      onTriggerToast("จำนวนไม่ถูกต้อง", "โปรดระบุจำนวนรับเข้าอย่างน้อย 1 หน่วย", "error");
      return;
    }

    const price = Number(stockInUnitPrice) || stockInTargetPart.costPrice || 0;
    const today = new Date().toISOString().split("T")[0];

    // 1. Update Part Stock & Cost
    const updatedPart: SparePart = {
      ...stockInTargetPart,
      currentStock: Number(stockInTargetPart.currentStock) + qty,
      costPrice: price,
      warehouse: stockInWarehouse || stockInTargetPart.warehouse,
      supplierMerchant: stockInSupplier || stockInTargetPart.supplierMerchant,
      updatedAt: new Date().toISOString(),
    };
    onUpdateSparePart(updatedPart);

    // 2. Create Audit Transaction (IN)
    const newTx: PartTransaction = {
      id: `TX-IN-${Date.now()}`,
      date: today,
      partId: stockInTargetPart.id,
      partCode: stockInTargetPart.partCode,
      partName: stockInTargetPart.name,
      type: "IN",
      warehouse: stockInWarehouse,
      quantity: qty,
      unit: stockInTargetPart.unit,
      unitPrice: price,
      totalPrice: qty * price,
      referenceNo: stockInRefNo.trim(),
      poNo: stockInPoNo.trim() || undefined,
      project: stockInProject.trim() || undefined,
      supplierMerchant: stockInSupplier.trim(),
      recordedBy: currentUser || "ผู้ดูแลคลัง",
      notes: stockInNotes.trim() || `รับเข้าคลัง ${stockInWarehouse} จาก ${stockInSupplier || "ร้านค้า"}`,
      createdAt: new Date().toISOString(),
    };
    onAddPartTransaction(newTx);

    onTriggerToast(
      "รับเข้าอะไหล่สำเร็จ",
      `รับเข้า ${stockInTargetPart.name} จำนวน +${qty} ${stockInTargetPart.unit}`,
      "success"
    );
    setShowStockInModal(false);
  };

  // Open Transfer Modal
  const handleOpenTransfer = (part: SparePart) => {
    setTransferTargetPart(part);
    setTransferFromWarehouse(part.warehouse || WAREHOUSES[0]);
    const nextWh = WAREHOUSES.find((w) => w !== (part.warehouse || WAREHOUSES[0])) || WAREHOUSES[1];
    setTransferToWarehouse(nextWh);
    setTransferQty(1);
    setTransferNotes("");
    setShowTransferModal(true);
  };

  // Execute Transfer Submit
  const handleExecuteTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferTargetPart) return;

    if (transferFromWarehouse === transferToWarehouse) {
      onTriggerToast("คลังซ้ำกัน", "คลังต้นทางและปลายทางต้องไม่เป็นคลังเดียวกัน", "error");
      return;
    }

    const qty = Number(transferQty);
    if (qty <= 0 || qty > Number(transferTargetPart.currentStock)) {
      onTriggerToast("จำนวนไม่ถูกต้อง", `ยอดโอนย้ายต้องไม่เกินคงเหลือ (${transferTargetPart.currentStock})`, "error");
      return;
    }

    const today = new Date().toISOString().split("T")[0];

    // 1. Update source part stock
    const updatedSource: SparePart = {
      ...transferTargetPart,
      currentStock: Number(transferTargetPart.currentStock) - qty,
      updatedAt: new Date().toISOString(),
    };
    onUpdateSparePart(updatedSource);

    // 2. Check or create destination part
    const existingDest = spareParts.find(
      (p) => p.partCode === transferTargetPart.partCode && p.warehouse === transferToWarehouse
    );

    if (existingDest) {
      const updatedDest: SparePart = {
        ...existingDest,
        currentStock: Number(existingDest.currentStock) + qty,
        updatedAt: new Date().toISOString(),
      };
      onUpdateSparePart(updatedDest);
    } else {
      const newDest: SparePart = {
        ...transferTargetPart,
        id: `PRT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        warehouse: transferToWarehouse,
        currentStock: qty,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      onAddSparePart(newDest);
    }

    // 3. Create Audit Transaction (TRANSFER)
    const newTx: PartTransaction = {
      id: `TX-TRF-${Date.now()}`,
      date: today,
      partId: transferTargetPart.id,
      partCode: transferTargetPart.partCode,
      partName: transferTargetPart.name,
      type: "TRANSFER",
      warehouse: `${transferFromWarehouse} ➔ ${transferToWarehouse}`,
      quantity: qty,
      unit: transferTargetPart.unit,
      unitPrice: transferTargetPart.costPrice || 0,
      totalPrice: qty * (transferTargetPart.costPrice || 0),
      referenceNo: `TRF-${Date.now().toString().slice(-6)}`,
      recordedBy: currentUser || "ผู้ดูแลคลัง",
      notes: `โอนย้ายจาก ${transferFromWarehouse} ไปยัง ${transferToWarehouse} ${
        transferNotes ? `(${transferNotes})` : ""
      }`,
      createdAt: new Date().toISOString(),
    };
    onAddPartTransaction(newTx);

    onTriggerToast(
      "โอนย้ายสต็อกสำเร็จ",
      `ย้าย ${transferTargetPart.name} จำนวน ${qty} ${transferTargetPart.unit} เรียบร้อยแล้ว`,
      "success"
    );
    setShowTransferModal(false);
  };

  // Open Stock Adjust Modal
  const handleOpenAdjust = (part: SparePart) => {
    setAdjustTargetPart(part);
    setAdjustedQty(part.currentStock);
    setAdjustReason("ตรวจนับสต็อกประจำเดือน");
    setShowAdjustModal(true);
  };

  // Execute Stock Adjust
  const handleExecuteAdjust = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTargetPart) return;

    const newQty = Number(adjustedQty);
    if (newQty < 0) {
      onTriggerToast("จำนวนไม่ถูกต้อง", "จำนวนสต็อกต้องไม่ติดลบ", "error");
      return;
    }

    const diff = newQty - Number(adjustTargetPart.currentStock);
    const today = new Date().toISOString().split("T")[0];

    const updatedPart: SparePart = {
      ...adjustTargetPart,
      currentStock: newQty,
      updatedAt: new Date().toISOString(),
    };
    onUpdateSparePart(updatedPart);

    // Create Audit Transaction (ADJUST)
    const newTx: PartTransaction = {
      id: `TX-ADJ-${Date.now()}`,
      date: today,
      partId: adjustTargetPart.id,
      partCode: adjustTargetPart.partCode,
      partName: adjustTargetPart.name,
      type: "ADJUST",
      warehouse: adjustTargetPart.warehouse || WAREHOUSES[0],
      quantity: Math.abs(diff),
      unit: adjustTargetPart.unit,
      unitPrice: adjustTargetPart.costPrice || 0,
      totalPrice: Math.abs(diff) * (adjustTargetPart.costPrice || 0),
      referenceNo: `ADJ-${Date.now().toString().slice(-6)}`,
      recordedBy: currentUser || "ผู้ดูแลคลัง",
      notes: `ปรับยอด (${diff >= 0 ? "+" : ""}${diff} ${adjustTargetPart.unit}) เหตุผล: ${adjustReason}`,
      createdAt: new Date().toISOString(),
    };
    onAddPartTransaction(newTx);

    onTriggerToast(
      "ปรับยอดสต็อกสำเร็จ",
      `ปรับยอด ${adjustTargetPart.name} เป็น ${newQty} ${adjustTargetPart.unit} เรียบร้อยแล้ว`,
      "success"
    );
    setShowAdjustModal(false);
  };

  const hasActiveFilters =
    searchTerm !== "" ||
    selectedCategory !== "ทั้งหมด" ||
    selectedWarehouse !== "ทั้งหมด" ||
    stockStatusFilter !== "all";

  const clearAllFilters = () => {
    setSearchTerm("");
    setSelectedCategory("ทั้งหมด");
    setSelectedWarehouse("ทั้งหมด");
    setStockStatusFilter("all");
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* 1. Header Bar: สะอาด โปร่ง ชัดเจน (Clean Modern Header) */}
      <div className="bg-white px-5 py-4 sm:py-5 rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 shrink-0">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                สต็อกอะไหล่ & คลังพัสดุซ่อมบำรุง
              </h2>
              {lowStockParts.length > 0 && (
                <span className="hidden sm:inline-flex items-center space-x-1 bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-md text-[10px] font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse"></span>
                  <span>ใกล้หมด {lowStockParts.length} รายการ</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              ระบบควบคุมพัสดุอะไหล่ รับเข้า โอนย้ายข้ามไซต์งาน และตัดสต็อกเชื่อมโยงใบสั่งซ่อม
            </p>
          </div>
        </div>

        {/* Action Button */}
        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <button
            type="button"
            onClick={handleOpenAdd}
            className="w-full sm:w-auto inline-flex items-center justify-center space-x-2 bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white px-4 py-2 rounded-xl text-xs font-bold shadow-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ เพิ่มอะไหล่ใหม่ (Add SKU)</span>
          </button>
        </div>
      </div>

      {/* 2. สรุปสถิติ 3 การ์ดแบบโมเดิร์น สบายตา (Modern Light KPI Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* รายการทั้งหมด */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">จำนวนรายการอะไหล่ทั้งหมด</span>
            <div className="flex items-baseline space-x-1.5 mt-0.5">
              <span className="text-xl font-bold font-mono text-slate-900">
                {spareParts.length}
              </span>
              <span className="text-xs text-slate-400 font-medium">SKUs</span>
            </div>
            <span className="text-[10px] text-slate-500 font-medium">ครอบคลุม 5 คลังจัดเก็บ</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
            <Package className="w-5 h-5" />
          </div>
        </div>

        {/* มูลค่าสต็อกคงคลัง */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">มูลค่าสต็อกคงคลังรวม</span>
            <div className="flex items-baseline space-x-1.5 mt-0.5">
              <span className="text-xl font-bold font-mono text-emerald-600">
                ฿{totalValuation.toLocaleString()}
              </span>
            </div>
            <span className="text-[10px] text-emerald-600 font-medium">ประเมินจากราคาต้นทุนซื้อล่าสุด</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>

        {/* เตือนสต็อกต่ำกว่าเกณฑ์ */}
        <div
          onClick={() => setStockStatusFilter(stockStatusFilter === "low" ? "all" : "low")}
          className={`p-4 rounded-2xl border shadow-2xs flex items-center justify-between cursor-pointer transition ${
            stockStatusFilter === "low"
              ? "bg-rose-50/80 border-rose-300 ring-2 ring-rose-200"
              : lowStockParts.length > 0
              ? "bg-white border-rose-200 hover:border-rose-300"
              : "bg-white border-slate-200"
          }`}
        >
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">สต็อกต่ำกว่าเกณฑ์ (Min Alert)</span>
            <div className="flex items-baseline space-x-1.5 mt-0.5">
              <span className="text-xl font-bold font-mono text-rose-600">
                {lowStockParts.length}
              </span>
              <span className="text-xs text-slate-400 font-medium">รายการ</span>
            </div>
            <span className="text-[10px] text-rose-600 font-medium">
              {outOfStockParts.length > 0 ? `หมดสต็อก ${outOfStockParts.length} รายการ` : "คลิกเพื่อกรองเฉพาะใกล้หมด"}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 3. Sub-Navigation Tabs & Controls Box (กล่องแท็บและค้นหาแบบสะอาดตา) */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
        {/* Navigation Sub-Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveSubTab("catalog")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center space-x-1.5 ${
                activeSubTab === "catalog"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Package className="w-3.5 h-3.5 text-blue-600" />
              <span>ทะเบียนและสต็อกอะไหล่ ({spareParts.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab("history")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center space-x-1.5 ${
                activeSubTab === "history"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <History className="w-3.5 h-3.5 text-emerald-600" />
              <span>ประวัติเบิกจ่าย / ตรวจสอบย้อนหลัง ({partTransactions.length})</span>
            </button>
          </div>

          {activeSubTab === "catalog" && hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex items-center space-x-1 text-xs text-rose-600 hover:text-rose-700 font-semibold px-2 py-1 rounded-lg hover:bg-rose-50 transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>ล้างตัวกรอง</span>
            </button>
          )}
        </div>

        {/* Filters for Catalog */}
        {activeSubTab === "catalog" && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            {/* Search Input */}
            <div className="md:col-span-5 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="ค้นหารหัส SKU, ชื่ออะไหล่, ชั้นวาง Bin, รุ่นรถ หรือคลัง..."
                className="w-full bg-slate-50 border border-slate-200 text-slate-800 rounded-xl pl-10 pr-8 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition"
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm("")}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Warehouse Select */}
            <div className="md:col-span-3 relative">
              <select
                value={selectedWarehouse}
                onChange={(e) => setSelectedWarehouse(e.target.value)}
                className="w-full appearance-none bg-slate-50 border border-slate-200 text-slate-700 rounded-xl px-3 py-2 pr-8 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition cursor-pointer"
              >
                <option value="ทั้งหมด">ทุกคลังจัดเก็บ</option>
                {WAREHOUSES.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-3 pointer-events-none" />
            </div>

            {/* Category Select */}
            <div className="md:col-span-2 relative">
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="w-full appearance-none bg-slate-50 border border-slate-200 text-slate-700 rounded-xl px-3 py-2 pr-8 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition cursor-pointer"
              >
                <option value="ทั้งหมด">ทุกหมวดหมู่</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-3 pointer-events-none" />
            </div>

            {/* Status Filter Dropdown / Quick Filter */}
            <div className="md:col-span-2 relative">
              <select
                value={stockStatusFilter}
                onChange={(e) => setStockStatusFilter(e.target.value as any)}
                className="w-full appearance-none bg-slate-50 border border-slate-200 text-slate-700 rounded-xl px-3 py-2 pr-8 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition cursor-pointer"
              >
                <option value="all">สถานะสต็อกทั้งหมด</option>
                <option value="low">⚠️ ใกล้หมดสต็อก ({lowStockParts.length})</option>
                <option value="out">🔴 สินค้าหมด (0)</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-3 pointer-events-none" />
            </div>
          </div>
        )}
      </div>

      {/* ======================================================== */}
      {/* 1. CATALOG & STOCK LEVELS (Scannable Clean Table) */}
      {/* ======================================================== */}
      {activeSubTab === "catalog" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          {filteredParts.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/80 text-slate-600 font-bold border-b border-slate-200">
                    <th className="py-3 px-4 whitespace-nowrap">รหัส SKU</th>
                    <th className="py-3 px-4">ชื่ออะไหล่ & หมวดหมู่</th>
                    <th className="py-3 px-4">คลัง & ชั้นวาง (Bin)</th>
                    <th className="py-3 px-4">รุ่นรถ/เครื่องจักร</th>
                    <th className="py-3 px-4 text-center whitespace-nowrap">คงเหลือ / Min</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">ต้นทุน / รวม</th>
                    <th className="py-3 px-4 text-center">สถานะ</th>
                    <th className="py-3 px-4 text-center w-28">การจัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredParts.map((p) => {
                    const isLow = Number(p.currentStock) <= Number(p.minStock);
                    const isOut = Number(p.currentStock) <= 0;

                    return (
                      <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-mono font-bold text-slate-900 block">
                            {p.partCode}
                          </span>
                        </td>

                        <td className="py-3 px-4 max-w-xs">
                          <span className="font-semibold text-slate-900 block">
                            {p.name}
                          </span>
                          <span className="text-[10px] text-blue-700 font-medium inline-block">
                            {p.category}
                          </span>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-medium text-slate-800 text-xs block">
                            {p.warehouse || WAREHOUSES[0]}
                          </span>
                          {p.locationBin && (
                            <span className="text-[10px] text-slate-400 font-mono">
                              Bin: {p.locationBin}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 max-w-[160px]">
                          <span className="text-slate-600 line-clamp-1 text-xs" title={p.compatibleVehicles}>
                            {p.compatibleVehicles || "-"}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <span
                            className={`font-mono font-bold text-sm block ${
                              isOut ? "text-rose-600" : isLow ? "text-amber-600" : "text-slate-900"
                            }`}
                          >
                            {p.currentStock} {p.unit}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            ขั้นต่ำ: {p.minStock}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <span className="font-mono font-bold text-slate-900 block">
                            ฿{(p.currentStock * p.costPrice).toLocaleString()}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            @฿{p.costPrice.toLocaleString()}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                              isOut
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : isLow
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            }`}
                          >
                            {isOut ? "หมดสต็อก" : isLow ? "ใกล้หมด" : "ปกติ"}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <div className="inline-flex items-center space-x-1">
                            {/* Request PR */}
                            {onCreatePrFromParts && (
                              <button
                                type="button"
                                onClick={() => handleOpenPrModal(p)}
                                className={`px-2 py-1 border rounded-lg font-bold text-[11px] transition cursor-pointer flex items-center space-x-0.5 ${
                                  isOut || isLow
                                    ? "bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600"
                                    : "bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-200"
                                }`}
                                title="เปิดใบขอซื้อ (PR) ส่งฝ่ายจัดซื้อ"
                              >
                                <ShoppingCart className="w-3 h-3" />
                                <span>ขอซื้อ</span>
                              </button>
                            )}

                            {/* Stock In */}
                            <button
                              type="button"
                              onClick={() => handleOpenStockIn(p)}
                              className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg font-bold text-[11px] transition cursor-pointer flex items-center space-x-0.5"
                              title="รับเข้าสต็อก"
                            >
                              <ArrowDownLeft className="w-3 h-3" />
                              <span>รับเข้า</span>
                            </button>

                            {/* Transfer */}
                            <button
                              type="button"
                              onClick={() => handleOpenTransfer(p)}
                              className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-lg font-bold text-[11px] transition cursor-pointer flex items-center space-x-0.5"
                              title="โอนย้ายข้ามคลัง"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              <span>ย้าย</span>
                            </button>

                            {/* Adjust */}
                            <button
                              type="button"
                              onClick={() => handleOpenAdjust(p)}
                              className="p-1 text-slate-400 hover:text-purple-700 hover:bg-purple-50 rounded-lg transition cursor-pointer"
                              title="ปรับยอดตรวจนับ"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                            </button>

                            {/* Edit */}
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(p)}
                              className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                              title="แก้ไขข้อมูล"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            {/* Delete */}
                            <button
                              type="button"
                              onClick={() => {
                                if (confirm(`คุณต้องการลบอะไหล่ [${p.partCode}] ${p.name} หรือไม่?`)) {
                                  onDeleteSparePart(p.id);
                                }
                              }}
                              className="p-1 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                              title="ลบ"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-12 text-center text-slate-400 text-xs">
              ไม่พบรายการอะไหล่ตามเงื่อนไขที่ค้นหา
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* 2. TRANSACTION HISTORY & TRACEABILITY AUDIT */}
      {/* ======================================================== */}
      {activeSubTab === "history" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold text-slate-900">
                ประวัติความเคลื่อนไหวสต็อก (Parts Traceability Log)
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                ประวัติการรับเข้า เบิกจ่ายติดตั้งใส่เครื่องจักร และโอนย้ายข้ามคลังอย่างโปร่งใส
              </p>
            </div>
          </div>

          {partTransactions.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/80 text-slate-600 font-bold border-b border-slate-200">
                    <th className="py-3 px-4 whitespace-nowrap">วันที่</th>
                    <th className="py-3 px-4 text-center whitespace-nowrap">ประเภท</th>
                    <th className="py-3 px-4">รหัส & รายการอะไหล่</th>
                    <th className="py-3 px-4 text-center whitespace-nowrap">จำนวน</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">ต้นทุน / รวม</th>
                    <th className="py-3 px-4">อ้างอิง / ทะเบียนรถ</th>
                    <th className="py-3 px-4">ผู้ดำเนินการ / คลัง</th>
                    <th className="py-3 px-4">หมายเหตุ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {partTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap font-mono text-slate-600">
                        {tx.date}
                      </td>

                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                            tx.type === "IN"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : tx.type === "OUT"
                              ? "bg-blue-50 text-blue-700 border-blue-200"
                              : tx.type === "TRANSFER"
                              ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                              : "bg-purple-50 text-purple-700 border-purple-200"
                          }`}
                        >
                          {tx.type === "IN"
                            ? "รับเข้า (IN)"
                            : tx.type === "OUT"
                            ? "เบิกจ่าย (OUT)"
                            : tx.type === "TRANSFER"
                            ? "โอนย้าย (TRF)"
                            : "ปรับยอด (ADJ)"}
                        </span>
                      </td>

                      <td className="py-3 px-4">
                        <span className="font-mono font-bold text-slate-900 block text-xs">
                          {tx.partCode}
                        </span>
                        <span className="text-slate-600 text-xs">{tx.partName}</span>
                      </td>

                      <td className="py-3 px-4 text-center font-bold text-slate-900 whitespace-nowrap font-mono">
                        {tx.quantity} {tx.unit}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <span className="font-mono font-bold text-slate-900 block">
                          ฿{tx.totalPrice.toLocaleString()}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          @฿{tx.unitPrice.toLocaleString()}
                        </span>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        {tx.vehiclePlate && (
                          <span className="font-bold text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 inline-block mr-1 text-[11px] font-mono">
                            🚗 {tx.vehiclePlate}
                          </span>
                        )}
                        {tx.poNo && (
                          <span className="font-mono text-[10px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200 inline-block mr-1">
                            PO: {tx.poNo}
                          </span>
                        )}
                        <span className="font-mono text-slate-400 text-[10px] block mt-0.5">
                          {tx.referenceNo || "-"}
                        </span>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-semibold text-slate-800 block text-xs">
                          {tx.technicianName || tx.recordedBy}
                        </span>
                        <span className="text-[10px] text-slate-400 block truncate max-w-[140px]">
                          {tx.project ? `${tx.project} · ` : ""}
                          {tx.warehouse || "-"}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-slate-500 max-w-xs text-xs">
                        <span className="block">{tx.notes || "-"}</span>
                        {tx.type === "IN" && Number(tx.totalPrice || 0) > 0 && (() => {
                          const info = billingMap[`parts:${tx.id}`];
                          if (info?.dbmId && onOpenFinance) {
                            return (
                              <button
                                type="button"
                                onClick={() => onOpenFinance({ dbmId: info.dbmId })}
                                className="mt-1 inline-flex items-center space-x-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                              >
                                <span>{info.pvNo || info.dbmNo} ({info.dbmStatus})</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </button>
                            );
                          }
                          return (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenProcurementBilling?.({
                                  projectName: tx.project,
                                  billingDocId: info?.billingDocId,
                                  section: "billing_vr",
                                  billingTrack: "general",
                                })
                              }
                              className="mt-1 inline-flex items-center space-x-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 cursor-pointer"
                            >
                              <span>{info ? `${info.billingDocNo} (${info.billingStatus})` : "ส่งรอวางบิล VR"}</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </button>
                          );
                        })()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-12 text-center text-slate-400 text-xs">
              ยังไม่มีประวัติการเบิกจ่ายหรือรับเข้าอะไหล่
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 1: ADD / EDIT SPARE PART */}
      {/* ======================================================== */}
      {showAddEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-2xs overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="p-1.5 bg-blue-50 text-blue-600 rounded-lg">
                  <Package className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-sm text-slate-900">
                  {editingPart ? "แก้ไขข้อมูลอะไหล่" : "เพิ่มรายการอะไหล่ใหม่"}
                </h3>
              </div>
              <button
                onClick={() => setShowAddEditModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePart} className="p-5 space-y-3.5 max-h-[75vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">รหัสอะไหล่ (SKU Code) *</label>
                  <input
                    type="text"
                    required
                    value={partForm.partCode || ""}
                    onChange={(e) => setPartForm({ ...partForm, partCode: e.target.value })}
                    className="w-full font-mono font-semibold px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">หมวดหมู่อะไหล่ *</label>
                  <select
                    value={partForm.category}
                    onChange={(e) => setPartForm({ ...partForm, category: e.target.value as PartCategory })}
                    className="w-full font-semibold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none cursor-pointer"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">คลังจัดเก็บประจำ (Warehouse Location) *</label>
                <select
                  value={partForm.warehouse || WAREHOUSES[0]}
                  onChange={(e) => setPartForm({ ...partForm, warehouse: e.target.value })}
                  className="w-full font-semibold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none cursor-pointer"
                >
                  {WAREHOUSES.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">ชื่อรายการอะไหล่ *</label>
                <input
                  type="text"
                  required
                  value={partForm.name || ""}
                  onChange={(e) => setPartForm({ ...partForm, name: e.target.value })}
                  placeholder="เช่น ไส้กรองน้ำมันเครื่อง Isuzu D-Max / Hino"
                  className="w-full font-semibold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">หน่วยนับ</label>
                  <input
                    type="text"
                    value={partForm.unit || "ชิ้น"}
                    onChange={(e) => setPartForm({ ...partForm, unit: e.target.value })}
                    placeholder="ลูก, ชุด, ถัง, เส้น"
                    className="w-full font-semibold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none text-center"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">คงเหลือปัจจุบัน</label>
                  <input
                    type="number"
                    value={partForm.currentStock ?? 0}
                    onChange={(e) => setPartForm({ ...partForm, currentStock: Number(e.target.value) })}
                    className="w-full font-semibold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none text-center font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">เกณฑ์ขั้นต่ำ (Min)</label>
                  <input
                    type="number"
                    value={partForm.minStock ?? 2}
                    onChange={(e) => setPartForm({ ...partForm, minStock: Number(e.target.value) })}
                    className="w-full font-semibold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none text-center font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">ราคาต้นทุน (บาท)</label>
                  <input
                    type="number"
                    value={partForm.costPrice ?? 0}
                    onChange={(e) => setPartForm({ ...partForm, costPrice: Number(e.target.value) })}
                    className="w-full font-semibold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">ตำแหน่งชั้นวาง (Location Bin)</label>
                  <input
                    type="text"
                    value={partForm.locationBin || ""}
                    onChange={(e) => setPartForm({ ...partForm, locationBin: e.target.value })}
                    placeholder="เช่น A1-02 หรือ RACK-TYRE"
                    className="w-full font-semibold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">รุ่นรถหรือเครื่องจักรที่รองรับ</label>
                <input
                  type="text"
                  value={partForm.compatibleVehicles || ""}
                  onChange={(e) => setPartForm({ ...partForm, compatibleVehicles: e.target.value })}
                  placeholder="เช่น Hino 500, Isuzu GXZ, รถขุด CAT 320"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddEditModal(false)}
                  className="px-3.5 py-1.5 border border-slate-200 text-slate-600 font-semibold rounded-xl hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-xs transition cursor-pointer"
                >
                  บันทึกข้อมูล
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 2: STOCK IN (PURCHASE RECEIVE) */}
      {/* ======================================================== */}
      {showStockInModal && stockInTargetPart && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-2xs overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg">
                  <ArrowDownLeft className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-sm text-slate-900">รับเข้าสต็อกอะไหล่ (Stock-In)</h3>
              </div>
              <button
                onClick={() => setShowStockInModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleExecuteStockIn} className="p-5 space-y-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <span className="text-[10px] text-slate-500 font-medium block">รายการอะไหล่:</span>
                <span className="font-bold text-slate-900 block mt-0.5">
                  [{stockInTargetPart.partCode}] {stockInTargetPart.name}
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 block">
                  คงเหลือปัจจุบัน: <span className="font-bold text-slate-800">{stockInTargetPart.currentStock}</span> {stockInTargetPart.unit}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">จำนวนที่รับเข้า *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={stockInQty}
                    onChange={(e) => setStockInQty(Number(e.target.value))}
                    className="w-full font-bold text-center px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">ราคาต้นทุนต่อหน่วย (฿)</label>
                  <input
                    type="number"
                    value={stockInUnitPrice}
                    onChange={(e) => setStockInUnitPrice(e.target.value === "" ? "" : Number(e.target.value))}
                    placeholder="0.00"
                    className="w-full font-semibold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">รับเข้าคลังจัดเก็บ *</label>
                <select
                  value={stockInWarehouse}
                  onChange={(e) => setStockInWarehouse(e.target.value)}
                  className="w-full font-semibold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  {WAREHOUSES.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">ร้านค้า / ผู้จัดจำหน่าย</label>
                <input
                  type="text"
                  list="merchants-list"
                  value={stockInSupplier}
                  onChange={(e) => setStockInSupplier(e.target.value)}
                  placeholder="เช่น บจก. อะไหล่ยนต์บริการ"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500"
                />
                <datalist id="merchants-list">
                  {merchants.map((m, idx) => (
                    <option key={idx} value={m["ชื่อร้านค้า/ผู้ให้บริการ"]} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">เลขที่ใบส่งของ / ใบกำกับภาษี</label>
                  <input
                    type="text"
                    value={stockInRefNo}
                    onChange={(e) => setStockInRefNo(e.target.value)}
                    className="w-full font-mono px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">เลขที่ใบสั่งซื้อ (PO) (ถ้ามี)</label>
                  <input
                    type="text"
                    value={stockInPoNo}
                    onChange={(e) => setStockInPoNo(e.target.value)}
                    placeholder="เช่น PO-2026-0001"
                    className="w-full font-mono px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {projects.length > 0 && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">โครงการ (สำหรับต้นทุน / วางบิล VR)</label>
                  <select
                    value={stockInProject}
                    onChange={(e) => setStockInProject(e.target.value)}
                    className="w-full font-semibold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                  >
                    <option value="">-- โครงการหลัก --</option>
                    {projects.map((proj, idx) => (
                      <option key={proj.sourceId || idx} value={proj["ชื่อโครงการ/ไซต์งาน"]}>
                        {proj["ชื่อโครงการ/ไซต์งาน"]}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowStockInModal(false)}
                  className="px-3.5 py-1.5 border border-slate-200 text-slate-600 font-semibold rounded-xl hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-xs transition cursor-pointer"
                >
                  ยืนยันการรับเข้า
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 3: STOCK TRANSFER BETWEEN WAREHOUSES */}
      {/* ======================================================== */}
      {showTransferModal && transferTargetPart && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-2xs overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="p-1.5 bg-blue-50 text-blue-600 rounded-lg">
                  <ArrowRightLeft className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-sm text-slate-900">โอนย้ายสต็อกข้ามคลัง (Transfer)</h3>
              </div>
              <button
                onClick={() => setShowTransferModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleExecuteTransfer} className="p-5 space-y-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <span className="text-[10px] text-slate-500 font-medium block">รายการอะไหล่:</span>
                <span className="font-bold text-slate-900 block mt-0.5">
                  [{transferTargetPart.partCode}] {transferTargetPart.name}
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 block">
                  คงเหลือ: <span className="font-bold text-slate-800">{transferTargetPart.currentStock}</span> {transferTargetPart.unit}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">คลังต้นทาง (From)</label>
                  <select
                    value={transferFromWarehouse}
                    onChange={(e) => setTransferFromWarehouse(e.target.value)}
                    className="w-full font-semibold px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700"
                  >
                    {WAREHOUSES.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">คลังปลายทาง (To) *</label>
                  <select
                    value={transferToWarehouse}
                    onChange={(e) => setTransferToWarehouse(e.target.value)}
                    className="w-full font-semibold px-3 py-2 bg-white border border-blue-300 rounded-xl focus:ring-2 focus:ring-blue-500 cursor-pointer"
                  >
                    {WAREHOUSES.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  จำนวนที่ต้องการโอนย้าย ({transferTargetPart.unit}) *
                </label>
                <input
                  type="number"
                  min={1}
                  max={transferTargetPart.currentStock}
                  required
                  value={transferQty}
                  onChange={(e) => setTransferQty(Number(e.target.value))}
                  className="w-full font-bold text-center px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">เหตุผลหรือหมายเหตุ</label>
                <input
                  type="text"
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  placeholder="เช่น สำรองให้อู่ซ่อมไซต์ 24 ด่วน"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowTransferModal(false)}
                  className="px-3.5 py-1.5 border border-slate-200 text-slate-600 font-semibold rounded-xl hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-xs transition cursor-pointer"
                >
                  ยืนยันการโอนย้าย
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 4: STOCK COUNT ADJUSTMENT */}
      {/* ======================================================== */}
      {showAdjustModal && adjustTargetPart && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-2xs overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="p-1.5 bg-purple-50 text-purple-600 rounded-lg">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-sm text-slate-900">ปรับปรุงยอดสต็อก (Stock Adjust)</h3>
              </div>
              <button
                onClick={() => setShowAdjustModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleExecuteAdjust} className="p-5 space-y-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <span className="text-[10px] text-slate-500 font-medium block">รายการอะไหล่:</span>
                <span className="font-bold text-slate-900 block mt-0.5">
                  [{adjustTargetPart.partCode}] {adjustTargetPart.name}
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 block">
                  ยอดเดิม: <span className="font-bold text-slate-800">{adjustTargetPart.currentStock}</span> {adjustTargetPart.unit}
                </span>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  ยอดตรวจนับจริง ({adjustTargetPart.unit}) *
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={adjustedQty}
                  onChange={(e) => setAdjustedQty(Number(e.target.value))}
                  className="w-full font-bold text-center px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-purple-500 font-mono"
                />
                <span className="text-[11px] text-purple-700 font-semibold block mt-1">
                  ผลต่าง: {adjustedQty - adjustTargetPart.currentStock >= 0 ? "+" : ""}
                  {adjustedQty - adjustTargetPart.currentStock} {adjustTargetPart.unit}
                </span>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">สาเหตุการปรับยอด *</label>
                <select
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="w-full font-semibold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-purple-500 cursor-pointer"
                >
                  <option value="ตรวจนับสต็อกประจำเดือน">ตรวจนับสต็อกประจำเดือน (Cycle Count)</option>
                  <option value="สินค้าชำรุด/แตกหัก/เสื่อมสภาพ">สินค้าชำรุด/แตกหัก/เสื่อมสภาพ</option>
                  <option value="สูญหายระหว่างใช้งาน">สูญหายระหว่างใช้งาน</option>
                  <option value="บันทึกรับเข้าตกหล่น">บันทึกรับเข้าตกหล่น</option>
                  <option value="อื่นๆ">อื่นๆ</option>
                </select>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAdjustModal(false)}
                  className="px-3.5 py-1.5 border border-slate-200 text-slate-600 font-semibold rounded-xl hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl shadow-xs transition cursor-pointer"
                >
                  บันทึกการปรับยอด
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 5: REQUEST PURCHASE REQUISITION (PR) */}
      {/* ======================================================== */}
      {showPrModal && prTargetPart && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-2xs overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="p-1.5 bg-indigo-50 text-indigo-600 rounded-lg">
                  <ShoppingCart className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-sm text-slate-900">เปิดใบขอซื้ออะไหล่ (PR → ระบบจัดซื้อ)</h3>
              </div>
              <button
                onClick={() => setShowPrModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleExecutePrRequest} className="p-5 space-y-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <span className="text-[10px] text-slate-500 font-medium block">รายการอะไหล่:</span>
                <span className="font-bold text-slate-900 block mt-0.5">
                  [{prTargetPart.partCode}] {prTargetPart.name}
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 block">
                  คงเหลือ: <span className="font-bold text-slate-800">{prTargetPart.currentStock}</span> / Min{" "}
                  {prTargetPart.minStock} {prTargetPart.unit}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">จำนวนที่ขอซื้อ ({prTargetPart.unit}) *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={prQty}
                    onChange={(e) => setPrQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full font-bold text-center px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">โครงการที่ขอซื้อ</label>
                  <select
                    value={prProject}
                    onChange={(e) => setPrProject(e.target.value)}
                    className="w-full font-semibold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="">-- โครงการหลัก --</option>
                    {projects.map((proj, idx) => (
                      <option key={proj.sourceId || idx} value={proj["ชื่อโครงการ/ไซต์งาน"]}>
                        {proj["ชื่อโครงการ/ไซต์งาน"]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">ร้านค้าที่แนะนำ (ถ้ามี)</label>
                <input
                  type="text"
                  list="merchants-list"
                  value={prSupplier}
                  onChange={(e) => setPrSupplier(e.target.value)}
                  placeholder="ระบุชื่อร้านค้าที่แนะนำ"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowPrModal(false)}
                  className="px-3.5 py-1.5 border border-slate-200 text-slate-600 font-semibold rounded-xl hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-xs transition cursor-pointer"
                >
                  ส่งคำขอซื้อ (PR)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
