/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import {
  Sliders,
  Building2,
  Gauge,
  Calculator,
  CalendarClock,
  BellRing,
  RotateCcw,
  Save,
  CheckCircle2,
  Plus,
  Trash2,
  Info,
  ArrowUpRight,
  ShieldCheck,
} from "lucide-react";
import {
  SystemSettings,
  FuelEfficiencyRule,
  CostCalculationConfig,
  PMTemplateRule,
  InventoryAlertConfig,
  RepairBudgetConfig,
  User,
} from "../types";
import { DEFAULT_SYSTEM_SETTINGS } from "../services/db";

interface SystemSettingsTabProps {
  settings?: SystemSettings;
  currentUser: User | null;
  onSaveSettings: (newSettings: SystemSettings) => void;
  onTriggerToast: (title: string, desc: string, type: "success" | "error" | "info") => void;
  onOpenCentralCompanies?: () => void;
}

export default function SystemSettingsTab({
  settings,
  currentUser,
  onSaveSettings,
  onTriggerToast,
  onOpenCentralCompanies,
}: SystemSettingsTabProps) {
  const [activeSection, setActiveSection] = useState<
    "efficiency" | "costing" | "pm" | "inventory" | "repair_budget"
  >("efficiency");
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const centralCompany = settings?.company || DEFAULT_SYSTEM_SETTINGS.company;

  // Local editable copies of Fuel-specific formula & rule settings
  const [efficiency, setEfficiency] = useState<FuelEfficiencyRule>(
    settings?.efficiency || DEFAULT_SYSTEM_SETTINGS.efficiency
  );
  const [costing, setCosting] = useState<CostCalculationConfig>(
    settings?.costing || DEFAULT_SYSTEM_SETTINGS.costing
  );
  const [pmRules, setPmRules] = useState<PMTemplateRule[]>(
    settings?.pmRules && settings.pmRules.length > 0
      ? settings.pmRules
      : DEFAULT_SYSTEM_SETTINGS.pmRules
  );
  const [inventoryAlerts, setInventoryAlerts] = useState<InventoryAlertConfig>(
    settings?.inventoryAlerts || DEFAULT_SYSTEM_SETTINGS.inventoryAlerts
  );
  const [repairBudget, setRepairBudget] = useState<RepairBudgetConfig>(
    settings?.repairBudget || DEFAULT_SYSTEM_SETTINGS.repairBudget!
  );

  // Sync when props change
  useEffect(() => {
    if (settings) {
      if (settings.efficiency) setEfficiency(settings.efficiency);
      if (settings.costing) setCosting(settings.costing);
      if (settings.pmRules && settings.pmRules.length > 0) setPmRules(settings.pmRules);
      if (settings.inventoryAlerts) setInventoryAlerts(settings.inventoryAlerts);
      if (settings.repairBudget) setRepairBudget(settings.repairBudget);
    }
  }, [settings]);

  const [isSaved, setIsSaved] = useState(false);

  const handleSaveAll = () => {
    if (efficiency.excellentThreshold <= efficiency.normalThreshold) {
      onTriggerToast(
        "ค่าเกณฑ์อัตราสิ้นเปลืองไม่ถูกต้อง",
        "เกณฑ์ระดับประหยัดดีเยี่ยม (กม./ลิตร) ต้องมากกว่าเกณฑ์ระดับปกติ",
        "error"
      );
      return;
    }

    const newSettings: SystemSettings = {
      company: centralCompany,
      efficiency,
      costing,
      pmRules,
      inventoryAlerts,
      repairBudget,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.Name || "ผู้ดูแลระบบ",
    };

    onSaveSettings(newSettings);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 3000);
    onTriggerToast(
      "บันทึกการตั้งค่าสำเร็จ",
      "ระบบจะนำเกณฑ์และสูตรคำนวณใหม่ไปใช้ในการคำนวณทันทีทั่วทั้งระบบ",
      "success"
    );
  };

  const handleResetToDefaults = () => {
    setEfficiency(DEFAULT_SYSTEM_SETTINGS.efficiency);
    setCosting(DEFAULT_SYSTEM_SETTINGS.costing);
    setPmRules(DEFAULT_SYSTEM_SETTINGS.pmRules);
    setInventoryAlerts(DEFAULT_SYSTEM_SETTINGS.inventoryAlerts);
    setRepairBudget(DEFAULT_SYSTEM_SETTINGS.repairBudget!);

    const resetSettings: SystemSettings = {
      ...DEFAULT_SYSTEM_SETTINGS,
      company: centralCompany,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.Name || "ผู้ดูแลระบบ",
    };

    onSaveSettings(resetSettings);
    setConfirmResetOpen(false);
    onTriggerToast(
      "คืนค่ามาตรฐานเริ่มต้นเรียบร้อย",
      "ระบบคืนค่าสูตรคำนวณและเกณฑ์เตือนของระบบน้ำมันเป็นค่าตั้งต้นแล้ว",
      "info"
    );
  };

  // PM Rule Handlers
  const handleAddPmRule = () => {
    const newId = `pm-${Date.now()}`;
    const newRule: PMTemplateRule = {
      id: newId,
      taskName: "งานบำรุงรักษาใหม่",
      intervalKm: 10000,
      intervalDays: 180,
      dueSoonKmThreshold: 1000,
      dueSoonDaysThreshold: 14,
      enabled: true,
    };
    setPmRules([...pmRules, newRule]);
  };

  const handleUpdatePmRule = (
    index: number,
    field: keyof PMTemplateRule,
    value: any
  ) => {
    const updated = [...pmRules];
    updated[index] = { ...updated[index], [field]: value };
    setPmRules(updated);
  };

  const handleRemovePmRule = (index: number) => {
    if (pmRules.length <= 1) {
      onTriggerToast(
        "ไม่สามารถลบรายการสุดท้ายได้",
        "ต้องมีรอบบำรุงรักษาอย่างน้อย 1 รายการ",
        "error"
      );
      return;
    }
    setPmRules(pmRules.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-4">
      {/* Top Header Card */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-amber-50 border border-amber-200 rounded-xl text-amber-700">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                สูตรคำนวณและเกณฑ์ระบบน้ำมันและเครื่องจักร
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                กำหนดเกณฑ์วัดอัตราสิ้นเปลือง สูตรต้นทุน FIFO/ภาษี รอบบำรุงรักษา PM และเกณฑ์เตือนสต๊อกต่ำวิกฤต
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            {confirmResetOpen ? (
              <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs">
                <span className="font-semibold text-amber-900">คืนค่าสูตรมาตรฐาน?</span>
                <button
                  type="button"
                  onClick={handleResetToDefaults}
                  className="rounded-lg bg-slate-900 px-2.5 py-1 font-bold text-white hover:bg-slate-700 cursor-pointer"
                >
                  ยืนยัน
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  ยกเลิก
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition cursor-pointer"
                title="คืนค่ามาตรฐาน"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">คืนค่ามาตรฐาน</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSaveAll}
              className={`px-5 py-2 text-xs font-bold rounded-xl flex items-center space-x-2 transition cursor-pointer shadow-sm ${
                isSaved
                  ? "bg-emerald-600 text-white"
                  : "bg-[#0F4C81] hover:bg-[#0c3d68] text-white active:scale-95"
              }`}
            >
              {isSaved ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                  <span>บันทึกเรียบร้อยแล้ว</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>บันทึกการตั้งค่า</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Central Company Sync Notice */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-slate-700 min-w-0">
            <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="truncate">
              ข้อมูลบริษัทและหัวรายงานใช้ข้อมูลจากส่วนกลาง:{" "}
              <strong className="text-slate-900">
                {centralCompany.companyName}
                {centralCompany.companyBranch ? ` (${centralCompany.companyBranch})` : ""}
              </strong>
            </span>
          </div>
          {onOpenCentralCompanies && (
            <button
              type="button"
              onClick={onOpenCentralCompanies}
              className="inline-flex items-center gap-1 font-semibold text-[#0F4C81] hover:underline shrink-0 cursor-pointer"
            >
              <span>จัดการที่ ข้อมูลหลักส่วนกลาง</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Settings Navigation & Body */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 bg-slate-50 overflow-x-auto whitespace-nowrap scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveSection("efficiency")}
            className={`px-5 py-3.5 text-xs font-bold border-r border-slate-200 flex items-center space-x-2.5 transition cursor-pointer ${
              activeSection === "efficiency"
                ? "text-[#0F4C81] bg-white border-b-2 border-b-[#0F4C81] font-extrabold shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Gauge className="w-4 h-4" />
            <span>1. เกณฑ์คำนวณอัตราสิ้นเปลือง (Km/L)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection("costing")}
            className={`px-5 py-3.5 text-xs font-bold border-r border-slate-200 flex items-center space-x-2.5 transition cursor-pointer ${
              activeSection === "costing"
                ? "text-[#0F4C81] bg-white border-b-2 border-b-[#0F4C81] font-extrabold shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Calculator className="w-4 h-4" />
            <span>2. สูตรคำนวณต้นทุน & ภาษี (FIFO / VAT)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection("pm")}
            className={`px-5 py-3.5 text-xs font-bold border-r border-slate-200 flex items-center space-x-2.5 transition cursor-pointer ${
              activeSection === "pm"
                ? "text-[#0F4C81] bg-white border-b-2 border-b-[#0F4C81] font-extrabold shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <CalendarClock className="w-4 h-4" />
            <span>3. รอบบำรุงรักษาเชิงป้องกัน (PM Schedule)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection("inventory")}
            className={`px-5 py-3.5 text-xs font-bold border-r border-slate-200 flex items-center space-x-2.5 transition cursor-pointer ${
              activeSection === "inventory"
                ? "text-[#0F4C81] bg-white border-b-2 border-b-[#0F4C81] font-extrabold shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <BellRing className="w-4 h-4" />
            <span>4. เกณฑ์แจ้งเตือนสต๊อกต่ำวิกฤต</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection("repair_budget")}
            className={`px-5 py-3.5 text-xs font-bold flex items-center space-x-2.5 transition cursor-pointer ${
              activeSection === "repair_budget"
                ? "text-[#0F4C81] bg-white border-b-2 border-b-[#0F4C81] font-extrabold shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>5. อนุมัติงบซ่อม & เชื่อมจัดซื้อ</span>
          </button>
        </div>

        {/* Section Contents */}
        <div className="p-6">

          {/* 2. FUEL EFFICIENCY RULES */}
          {activeSection === "efficiency" && (
            <div className="space-y-6 max-w-3xl">
              <div>
                <h3 className="text-sm font-black text-slate-900 flex items-center space-x-2">
                  <Gauge className="w-4 h-4 text-indigo-600" />
                  <span>เกณฑ์ประเมินอัตราสิ้นเปลืองน้ำมัน (Km/L Efficiency Thresholds)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  กำหนดเกณฑ์เพื่อประเมินสถานะการใช้น้ำมันของรถแต่ละคันอัตโนมัติในใบเบิกจ่ายน้ำมันและรายงานวิเคราะห์
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-emerald-900">เกณฑ์ประหยัดดีเยี่ยม (Excellent)</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-black bg-emerald-200 text-emerald-900">
                      ⚡ สีเขียว
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-700">
                    อัตรากิโลเมตรต่อลิตร (Km/L) ที่มากกว่าหรือเท่ากับค่านี้ จะถูกติดป้ายกำกับว่าประหยัดน้ำมันดีเยี่ยม
                  </p>
                  <div className="flex items-center space-x-2 pt-1">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={efficiency.excellentThreshold}
                      onChange={(e) =>
                        setEfficiency({
                          ...efficiency,
                          excellentThreshold: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-32 px-3 py-2 bg-white border border-emerald-300 rounded-xl text-sm font-black text-emerald-950 focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                    <span className="text-xs font-bold text-emerald-800">กม./ลิตร ขึ้นไป</span>
                  </div>
                </div>

                <div className="p-4 bg-amber-50/60 border border-amber-200 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-amber-900">เกณฑ์อัตราปกติ (Normal)</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-black bg-amber-200 text-amber-900">
                      🚗 สีเหลือง
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-700">
                    อัตรากิโลเมตรต่อลิตรตั้งแต่ค่านี้จนถึงเกณฑ์ดีเยี่ยม จะถือว่าอัตราการเผาไหม้อยู่ในเกณฑ์มาตรฐาน
                  </p>
                  <div className="flex items-center space-x-2 pt-1">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={efficiency.normalThreshold}
                      onChange={(e) =>
                        setEfficiency({
                          ...efficiency,
                          normalThreshold: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-32 px-3 py-2 bg-white border border-amber-300 rounded-xl text-sm font-black text-amber-950 focus:ring-2 focus:ring-amber-500 outline-none"
                    />
                    <span className="text-xs font-bold text-amber-800">กม./ลิตร</span>
                  </div>
                </div>
              </div>

              {/* Threshold Range Diagram */}
              <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                <span className="text-xs font-black text-slate-800 flex items-center space-x-1.5">
                  <Info className="w-3.5 h-3.5 text-indigo-600" />
                  <span>แผนผังช่วงเกณฑ์การประเมินปัจจุบัน</span>
                </span>

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl">
                    <span className="font-bold text-emerald-900">
                      ⚡ ตั้งแต่ {efficiency.excellentThreshold} กม./ลิตร ขึ้นไป
                    </span>
                    <span className="font-extrabold text-emerald-800">ประหยัดดีเยี่ยม (Excellent)</span>
                  </div>
                  <div className="flex items-center justify-between p-2.5 bg-amber-50 border border-amber-200 rounded-xl">
                    <span className="font-bold text-amber-900">
                      🚗 ระหว่าง {efficiency.normalThreshold} ถึง {(efficiency.excellentThreshold - 0.1).toFixed(1)} กม./ลิตร
                    </span>
                    <span className="font-extrabold text-amber-800">อัตราปกติ (Standard)</span>
                  </div>
                  <div className="flex items-center justify-between p-2.5 bg-rose-50 border border-rose-200 rounded-xl">
                    <span className="font-bold text-rose-900">
                      ⚠️ ต่ำกว่า {efficiency.normalThreshold} กม./ลิตร
                    </span>
                    <span className="font-extrabold text-rose-800">สิ้นเปลืองสูง / ผิดปกติ (High Consumption Alert)</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. COSTING & VAT FORMULAS */}
          {activeSection === "costing" && (
            <div className="space-y-6 max-w-3xl">
              <div>
                <h3 className="text-sm font-black text-slate-900 flex items-center space-x-2">
                  <Calculator className="w-4 h-4 text-indigo-600" />
                  <span>สูตรคำนวณต้นทุนสินค้า & ภาษี (Inventory Costing & Tax Formula)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  กำหนดหลักการตัดยอดราคาต้นทุนน้ำมันในการเบิกจ่ายไซต์งาน และเปอร์เซ็นต์ภาษีมูลค่าเพิ่ม/หัก ณ ที่จ่าย
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                  <label className="block text-xs font-black text-slate-800">
                    วิธีคำนวณราคาต้นทุนน้ำมัน (Pricing Methodology)
                  </label>
                  <select
                    value={costing.defaultPricingMethod}
                    onChange={(e) =>
                      setCosting({
                        ...costing,
                        defaultPricingMethod: e.target.value as any,
                      })
                    }
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none cursor-pointer"
                  >
                    <option value="FIFO">FIFO (First-In, First-Out เข้าก่อน-ออกก่อน ตามล็อตจริง)</option>
                    <option value="REFERENCE_PRICE">ราคาอ้างอิงของถัง (Reference Tank Price)</option>
                    <option value="AVERAGE">ราคาเฉลี่ยถ่วงน้ำหนัก (Weighted Average)</option>
                  </select>
                  <p className="text-[11px] text-slate-500">
                    {costing.defaultPricingMethod === "FIFO"
                      ? "ระบบจะตัดต้นทุนตามล็อตที่รับเข้าจริงตามลำดับวันและเวลา (FIFO Lot-Based) ทำให้ต้นทุนโครงการแม่นยำ 100%"
                      : "ใช้ราคาฐานที่ระบุไว้ในตารางคลัง/ถังเก็บ"}
                  </p>
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                  <label className="block text-xs font-black text-slate-800">
                    การคำนวณ FIFO แบบอัตโนมัติ (Auto Calculate)
                  </label>
                  <div className="pt-2">
                    <label className="inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={costing.autoCalculateFifo}
                        onChange={(e) =>
                          setCosting({ ...costing, autoCalculateFifo: e.target.checked })
                        }
                        className="sr-only peer"
                      />
                      <div className="relative w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      <span className="ml-3 text-xs font-bold text-slate-700">
                        {costing.autoCalculateFifo ? "เปิดใช้งานอัตโนมัติ" : "ปิด (ระบุราคาเอง)"}
                      </span>
                    </label>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    เมื่อกรอกจำนวนลิตรในใบเบิกจ่าย ระบบจะคำนวณต้นทุนและแตกแสดงล็อต FIFO ให้ทันที
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    อัตราภาษีมูลค่าเพิ่ม (VAT %)
                  </label>
                  <div className="flex items-center space-x-2">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={costing.vatPercentage}
                      onChange={(e) =>
                        setCosting({
                          ...costing,
                          vatPercentage: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-32 px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                    <span className="text-xs font-bold text-slate-600">%</span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    อัตราภาษีหัก ณ ที่จ่าย ค่าบริการซ่อม/ขนส่ง (WHT %)
                  </label>
                  <div className="flex items-center space-x-2">
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="100"
                      value={costing.withholdingTaxPercentage}
                      onChange={(e) =>
                        setCosting({
                          ...costing,
                          withholdingTaxPercentage: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-32 px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                    <span className="text-xs font-bold text-slate-600">% (เช่น 1% หรือ 3%)</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 4. PM RULES & INTERVALS */}
          {activeSection === "pm" && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div>
                  <h3 className="text-sm font-black text-slate-900 flex items-center space-x-2">
                    <CalendarClock className="w-4 h-4 text-indigo-600" />
                    <span>เกณฑ์และรอบระยะเวลาบำรุงรักษาเชิงป้องกัน (PM Rules & Interval Matrix)</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    ปรับระยะทาง (กม.) หรือจำนวนวัน เพื่อให้ระบบคำนวณสถานะกำหนดการเช็กระยะของเครื่องจักรทุกคันในระบบอัตโนมัติ
                  </p>
                </div>
                <button
                    type="button"
                    onClick={handleAddPmRule}
                    className="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-extrabold flex items-center space-x-1.5 transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>เพิ่มรอบบำรุงรักษา</span>
                </button>
              </div>

              {/* PM Rules Table */}
              <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 font-black">
                    <tr>
                      <th className="px-4 py-3">ใช้งาน</th>
                      <th className="px-4 py-3">ชื่องานบำรุงรักษา (PM Task)</th>
                      <th className="px-4 py-3">รอบระยะทาง (กม.)</th>
                      <th className="px-4 py-3">รอบระยะเวลา (วัน)</th>
                      <th className="px-4 py-3">เตือนล่วงหน้า (กม.)</th>
                      <th className="px-4 py-3">เตือนล่วงหน้า (วัน)</th>
                      <th className="px-4 py-3 text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
                    {pmRules.map((rule, idx) => (
                      <tr key={rule.id || idx} className="hover:bg-slate-50/70 transition">
                        <td className="px-4 py-2.5">
                          <input
                            type="checkbox"
                            checked={rule.enabled}
                            onChange={(e) =>
                              handleUpdatePmRule(idx, "enabled", e.target.checked)
                            }
                            className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500 cursor-pointer"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            value={rule.taskName}
                            onChange={(e) =>
                              handleUpdatePmRule(idx, "taskName", e.target.value)
                            }
                            className="w-full min-w-[200px] px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900 focus:bg-white focus:ring-1 focus:ring-indigo-500 outline-none"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="number"
                            step="1000"
                            min="500"
                            value={rule.intervalKm}
                            onChange={(e) =>
                              handleUpdatePmRule(
                                idx,
                                "intervalKm",
                                parseInt(e.target.value) || 0
                              )
                            }
                            className="w-24 px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900 focus:bg-white focus:ring-1 focus:ring-indigo-500 outline-none text-right"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="number"
                            step="30"
                            min="1"
                            value={rule.intervalDays}
                            onChange={(e) =>
                              handleUpdatePmRule(
                                idx,
                                "intervalDays",
                                parseInt(e.target.value) || 0
                              )
                            }
                            className="w-20 px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900 focus:bg-white focus:ring-1 focus:ring-indigo-500 outline-none text-right"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="number"
                            step="100"
                            min="0"
                            value={rule.dueSoonKmThreshold ?? 1000}
                            onChange={(e) =>
                              handleUpdatePmRule(
                                idx,
                                "dueSoonKmThreshold",
                                parseInt(e.target.value) || 0
                              )
                            }
                            className="w-20 px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-amber-800 focus:bg-white focus:ring-1 focus:ring-indigo-500 outline-none text-right"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="number"
                            step="1"
                            min="1"
                            value={rule.dueSoonDaysThreshold ?? 14}
                            onChange={(e) =>
                              handleUpdatePmRule(
                                idx,
                                "dueSoonDaysThreshold",
                                parseInt(e.target.value) || 0
                              )
                            }
                            className="w-16 px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-amber-800 focus:bg-white focus:ring-1 focus:ring-indigo-500 outline-none text-right"
                          />
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemovePmRule(idx)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                            title="ลบงานนี้"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 5. INVENTORY ALERTS */}
          {activeSection === "inventory" && (
            <div className="space-y-6 max-w-3xl">
              <div>
                <h3 className="text-sm font-black text-slate-900 flex items-center space-x-2">
                  <BellRing className="w-4 h-4 text-indigo-600" />
                  <span>เกณฑ์แจ้งเตือนสต๊อกต่ำวิกฤต (Low Stock & Safety Stock Alerts)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  ตั้งค่าเปอร์เซ็นต์และตัวคูณเตือนภัยสำหรับถังเก็บน้ำมันและคลังอะไหล่
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                  <label className="block text-xs font-black text-slate-800">
                    เกณฑ์แจ้งเตือนน้ำมันต่ำวิกฤต (% ความจุถัง)
                  </label>
                  <p className="text-[11px] text-slate-500">
                    หากปริมาณคงเหลือในถังลดลงต่ำกว่า % นี้ ระบบจะแสดงป้ายเตือนสีแดงในแดชบอร์ด
                  </p>
                  <div className="flex items-center space-x-2 pt-1">
                    <input
                      type="number"
                      min="1"
                      max="90"
                      value={inventoryAlerts.fuelCriticalAlertPercent}
                      onChange={(e) =>
                        setInventoryAlerts({
                          ...inventoryAlerts,
                          fuelCriticalAlertPercent: parseInt(e.target.value) || 20,
                        })
                      }
                      className="w-24 px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                    <span className="text-xs font-bold text-slate-700">% ของความจุสูงสุด</span>
                  </div>
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                  <label className="block text-xs font-black text-slate-800">
                    ตัวคูณเกณฑ์จุดสั่งซื้ออะไหล่ (Min Stock Multiplier)
                  </label>
                  <p className="text-[11px] text-slate-500">
                    นำไปคูณกับค่า Min Stock ของอะไหล่แต่ละชิ้นเพื่อคำนวณระดับความเร่งด่วนในการสั่งซื้อ
                  </p>
                  <div className="flex items-center space-x-2 pt-1">
                    <input
                      type="number"
                      step="0.1"
                      min="0.5"
                      max="3.0"
                      value={inventoryAlerts.sparePartMinStockMultiplier}
                      onChange={(e) =>
                        setInventoryAlerts({
                          ...inventoryAlerts,
                          sparePartMinStockMultiplier: parseFloat(e.target.value) || 1.0,
                        })
                      }
                      className="w-24 px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                    <span className="text-xs font-bold text-slate-700">เท่า (x)</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 5. REPAIR BUDGET APPROVAL & PROCUREMENT SYNC */}
          {activeSection === "repair_budget" && (
            <div className="space-y-6 max-w-3xl">
              <div>
                <h3 className="text-sm font-black text-slate-900 flex items-center space-x-2">
                  <ShieldCheck className="w-4 h-4 text-[#0F4C81]" />
                  <span>เกณฑ์อนุมัติงบประมาณซ่อมบำรุง & การเชื่อมจัดซื้อ-บัญชี (Repair Governance)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  กำหนดวงเงินอนุมัติซ่อมระดับผู้จัดการฟลีท/ผู้ตรวจสอบ และเงื่อนไขส่งต่อใบขอซื้อ (PR) และวางบิล (VR) เข้าระบบจัดซื้อ-การเงิน
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                  <label className="block text-xs font-black text-slate-800">
                    วงเงินอนุมัติซ่อมมาตรฐาน (บาท / ใบสั่งซ่อม)
                  </label>
                  <p className="text-[11px] text-slate-500">
                    หากประมาณการงบซ่อมเกินวงเงินนี้ ระบบจะจัดระดับเป็น "ต้องอนุมัติระดับผู้บริหารสูงสุด (Admin)"
                  </p>
                  <div className="flex items-center space-x-2 pt-1">
                    <input
                      type="number"
                      min="0"
                      step="1000"
                      value={repairBudget.standardApprovalLimit}
                      onChange={(e) =>
                        setRepairBudget({
                          ...repairBudget,
                          standardApprovalLimit: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-36 px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold font-mono text-slate-900 focus:ring-2 focus:ring-[#0F4C81] outline-none"
                    />
                    <span className="text-xs font-bold text-slate-700">บาท</span>
                  </div>
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                  <label className="flex items-start space-x-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={repairBudget.requireExecutiveAboveLimit}
                      onChange={(e) =>
                        setRepairBudget({
                          ...repairBudget,
                          requireExecutiveAboveLimit: e.target.checked,
                        })
                      }
                      className="mt-0.5 rounded border-slate-300 text-[#0F4C81] focus:ring-[#0F4C81]"
                    />
                    <div>
                      <span className="block text-xs font-black text-slate-800">
                        บังคับอนุมัติระดับผู้บริหารเมื่อเกินวงเงินมาตรฐาน
                      </span>
                      <span className="text-[11px] text-slate-500">
                        ผู้บันทึก/ผู้ตรวจสอบทั่วไปจะส่งคำขออนุมัติให้ Admin ก่อนเปิดใบสั่งซ่อมได้
                      </span>
                    </div>
                  </label>

                  <label className="flex items-start space-x-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={repairBudget.requirePoForExternalService}
                      onChange={(e) =>
                        setRepairBudget({
                          ...repairBudget,
                          requirePoForExternalService: e.target.checked,
                        })
                      }
                      className="mt-0.5 rounded border-slate-300 text-[#0F4C81] focus:ring-[#0F4C81]"
                    />
                    <div>
                      <span className="block text-xs font-black text-slate-800">
                        แจ้งเตือนให้เปิด PR/อ้างอิง PO เมื่อส่งซ่อมอู่นอก
                      </span>
                      <span className="text-[11px] text-slate-500">
                        แสดงปุ่มสร้างใบขอซื้อ/ขอจ้าง (PR) ในใบสั่งซ่อมเมื่อเลือกส่งซ่อมอู่ภายนอก
                      </span>
                    </div>
                  </label>

                  <label className="flex items-start space-x-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={repairBudget.autoSyncToProcurementBilling}
                      onChange={(e) =>
                        setRepairBudget({
                          ...repairBudget,
                          autoSyncToProcurementBilling: e.target.checked,
                        })
                      }
                      className="mt-0.5 rounded border-slate-300 text-[#0F4C81] focus:ring-[#0F4C81]"
                    />
                    <div>
                      <span className="block text-xs font-black text-slate-800">
                        ส่งยอดรับอะไหล่ & งานอู่นอกเข้าคิววางบิล (VR) อัตโนมัติ
                      </span>
                      <span className="text-[11px] text-slate-500">
                        เชื่อมบิลรับเข้าอะไหล่ (IN) และค่าจ้างอู่นอกที่ปิดงานแล้วเข้าจัดซื้อ & การเงิน (DBM)
                      </span>
                    </div>
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
