import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  BoqItem,
  DeliveryOrder,
  IpcPaymentDoc,
  SiteInspectionEntry,
  SubcontractEntry,
  UserRole,
} from '../types/procurement';
import {
  computeBoqStats,
  formatCurrency,
  formatNumber,
  parseBoqTabularText,
  round2,
} from '../utils/formatters';

interface BoqModuleProps {
  projectId: string;
  role: UserRole;
  isReadOnly?: boolean;
  boqItems: BoqItem[];
  deliveryOrders: DeliveryOrder[];
  subcontracts?: SubcontractEntry[];
  siteInspections?: SiteInspectionEntry[];
  ipcDocs?: IpcPaymentDoc[];
  onAddBoqItem: (item: Omit<BoqItem, 'id'>) => void;
  onImportBoq: (items: Omit<BoqItem, 'id'>[], replaceExisting: boolean) => void;
  onDeleteBoqItem: (id: string) => void;
}

export const BoqModule: React.FC<BoqModuleProps> = ({
  projectId,
  role,
  isReadOnly = false,
  boqItems,
  deliveryOrders,
  subcontracts = [],
  siteInspections = [],
  ipcDocs = [],
  onAddBoqItem,
  onImportBoq,
  onDeleteBoqItem,
}) => {
  const showFinancials = role !== 'site';
  const canEdit = role !== 'site' && !isReadOnly;
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);

  // Single add form state
  const [category, setCategory] = useState('งานคอนกรีตโครงสร้าง');
  const [itemCode, setItemCode] = useState('');
  const [description, setDescription] = useState('');
  const [unit, setUnit] = useState('คิว');
  const [contractQty, setContractQty] = useState('');
  const [actualSiteQty, setActualSiteQty] = useState('');
  const [unitPrice, setUnitPrice] = useState('');

  // Import state
  const [rawImport, setRawImport] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(false);

  const categories = useMemo(() => {
    const set = new Set<string>();
    boqItems.forEach((b) => {
      if (b.category) set.add(b.category);
    });
    return Array.from(set);
  }, [boqItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return boqItems.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.itemCode.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [boqItems, categoryFilter, search]);

  const parsedPreview = useMemo(
    () => parseBoqTabularText(rawImport, projectId),
    [rawImport, projectId]
  );

  const totalContractValue = useMemo(
    () => boqItems.reduce((s, b) => s + b.contractQty * b.unitPrice, 0),
    [boqItems]
  );

  const subcontractUsageByBoqId = useMemo(() => {
    const lineToBoqId = new Map<string, string>();
    const map = new Map<
      string,
      {
        contractCount: number;
        contractQty: number;
        inspectedQty: number;
        ipcWorkExclVat: number;
      }
    >();
    const ensure = (boqId: string) => {
      let rec = map.get(boqId);
      if (!rec) {
        rec = { contractCount: 0, contractQty: 0, inspectedQty: 0, ipcWorkExclVat: 0 };
        map.set(boqId, rec);
      }
      return rec;
    };

    const contractPerBoq = new Map<string, Set<string>>();
    subcontracts.forEach((sub) => {
      if (sub.status === 'DRAFT') return;
      sub.lines.forEach((l) => {
        if (!l.boqItemId) return;
        lineToBoqId.set(l.id, l.boqItemId);
        const rec = ensure(l.boqItemId);
        rec.contractQty = round2(rec.contractQty + Number(l.contractQty || 0));
        let set = contractPerBoq.get(l.boqItemId);
        if (!set) {
          set = new Set();
          contractPerBoq.set(l.boqItemId, set);
        }
        set.add(sub.id);
      });
    });
    contractPerBoq.forEach((set, boqId) => {
      ensure(boqId).contractCount = set.size;
    });

    siteInspections.forEach((insp) => {
      if (insp.status !== 'APPROVED' && insp.status !== 'CLAIMED_IPC') return;
      insp.lines.forEach((l) => {
        const boqId = lineToBoqId.get(l.subcontractLineId);
        if (!boqId) return;
        const rec = ensure(boqId);
        rec.inspectedQty = round2(rec.inspectedQty + Number(l.acceptedQty || 0));
      });
    });

    const subVatById = new Map(subcontracts.map((s) => [s.id, s.vatMode]));
    ipcDocs.forEach((ipc) => {
      if (ipc.status !== 'APPROVED' && ipc.status !== 'PAID') return;
      const vatMode = subVatById.get(ipc.subcontractId) || ipc.vatMode;
      ipc.workLines.forEach((l) => {
        const boqId = lineToBoqId.get(l.subcontractLineId);
        if (!boqId) return;
        const rec = ensure(boqId);
        const excl =
          vatMode === 'INCL_VAT'
            ? round2((Number(l.lineTotal || 0) * 100) / 107)
            : round2(Number(l.lineTotal || 0));
        rec.ipcWorkExclVat = round2(rec.ipcWorkExclVat + excl);
      });
    });

    return map;
  }, [subcontracts, siteInspections, ipcDocs]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemCode.trim() || !description.trim()) return;
    const cQty = Number(contractQty) || 0;
    const aQty = actualSiteQty ? Number(actualSiteQty) : cQty;
    onAddBoqItem({
      projectId,
      category: category.trim() || 'งานทั่วไป',
      itemCode: itemCode.trim(),
      description: description.trim(),
      unit: unit.trim() || 'หน่วย',
      contractQty: cQty,
      actualSiteQty: aQty,
      unitPrice: Number(unitPrice) || 0,
    });
    setItemCode('');
    setDescription('');
    setContractQty('');
    setActualSiteQty('');
    setUnitPrice('');
    setShowAddModal(false);
  };

  return (
    <div className="space-y-4">
      {/* Clean Single-Row Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหารหัสหรือรายการปริมาณงานและราคา (BOQ)..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <select
            aria-label="กรองตามหมวดงาน"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          >
            <option value="ALL">หมวดงานทั้งหมด ({boqItems.length})</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          {showFinancials && (
            <div className="text-xs text-slate-500 pl-1">
              มูลค่ารวม BOQ{' '}
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {formatCurrency(totalContractValue, true)}
              </span>
            </div>
          )}
        </div>

        {canEdit && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>นำเข้า Excel / CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>เพิ่มรายการปริมาณและราคา (BOQ)</span>
            </button>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700">ยังไม่มีรายการปริมาณและราคา (BOQ) ที่ตรงกับเงื่อนไข</p>
            <p className="text-xs text-slate-500">
              นำเข้าข้อมูล BOQ จาก Excel/CSV หรือเพิ่มรายการงานเพื่อควบคุมปริมาณจัดซื้อและรับเข้าวัสดุ
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>นำเข้ารายการปริมาณและราคา (BOQ) ตั้งต้น</span>
              </button>
            )}
          </div>
        ) : (
          <div className="max-h-[calc(100vh-200px)] overflow-auto ledger-scroll">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-20">
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="px-4 py-2.5 font-semibold">รหัสรายการ</th>
                  <th className="px-4 py-2.5 font-semibold">หมวด / รายการงานก่อสร้าง</th>
                  <th className="px-4 py-2.5 font-semibold text-center">หน่วย</th>
                  <th className="px-4 py-2.5 font-semibold text-right">ตามสัญญา</th>
                  <th className="px-4 py-2.5 font-semibold text-right">คำนวณหน้างาน</th>
                  {showFinancials && (
                    <th className="px-4 py-2.5 font-semibold text-right">ราคา/หน่วย</th>
                  )}
                  <th className="px-4 py-2.5 font-semibold text-right">รับวัสดุสะสม (เอกสารรับ-เบิก DO)</th>
                  <th className="px-4 py-2.5 font-semibold text-right">คงเหลือจัดซื้อวัสดุ</th>
                  <th className="px-4 py-2.5 font-semibold text-right">งานรับเหมา (ตรวจรับ / ใบเบิกงวด IPC)</th>
                  <th className="px-4 py-2.5 font-semibold text-right">% ใช้ไป</th>
                  <th className="px-4 py-2.5 font-semibold">สถานะ</th>
                  {role === 'admin' && !isReadOnly && (
                    <th className="px-3 py-2.5 text-center w-12">ลบ</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((item) => {
                  const stats = computeBoqStats(item, deliveryOrders);
                  const subUsage = subcontractUsageByBoqId.get(item.id);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {item.itemCode}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">{item.description}</div>
                        <div className="text-[11px] text-slate-500">{item.category}</div>
                      </td>
                      <td className="px-4 py-2.5 text-center text-slate-600 whitespace-nowrap">
                        {item.unit}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatNumber(item.contractQty)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900 font-medium">
                        {formatNumber(item.actualSiteQty)}
                      </td>
                      {showFinancials && (
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                          {formatCurrency(item.unitPrice)}
                        </td>
                      )}
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-blue-700">
                        {formatNumber(stats.receivedQty)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold ${
                          stats.remainingQty < 0 ? 'text-rose-700' : 'text-slate-900'
                        }`}
                      >
                        {formatNumber(stats.remainingQty)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {subUsage && (subUsage.contractQty > 0 || subUsage.inspectedQty > 0) ? (
                          <div>
                            <div className="font-semibold text-indigo-700">
                              {formatNumber(subUsage.inspectedQty)} / {formatNumber(subUsage.contractQty)}
                            </div>
                            {showFinancials && subUsage.ipcWorkExclVat > 0 && (
                              <div className="text-[10px] text-slate-500">
                                IPC {formatCurrency(subUsage.ipcWorkExclVat)} บ.
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatNumber(stats.percentUsed, 1)}%
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {stats.status === 'ปกติ' && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" /> ปกติ
                          </span>
                        )}
                        {stats.status === 'ใกล้เต็มงบ' && (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" /> ใกล้เต็มแผน
                          </span>
                        )}
                        {stats.status === 'เกิน BOQ' && (
                          <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" /> เกิน BOQ
                          </span>
                        )}
                      </td>
                      {role === 'admin' && !isReadOnly && (
                        <td className="px-3 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => onDeleteBoqItem(item.id)}
                            title="ลบรายการปริมาณและราคา (BOQ)"
                            className="p-1 text-slate-400 hover:text-rose-700 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Single BOQ Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">เพิ่มรายการปริมาณและราคา (BOQ)</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddSubmit} className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">หมวดงาน</label>
                  <input
                    type="text"
                    required
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    รหัสรายการ <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={itemCode}
                    onChange={(e) => setItemCode(e.target.value)}
                    placeholder="เช่น CON-240"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">
                    รายการงานก่อสร้าง <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="เช่น งานเทคอนกรีตโครงสร้าง 240 KSC"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">หน่วย</label>
                  <input
                    type="text"
                    required
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ราคาต่อหน่วย (บาท)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ปริมาณตามสัญญา</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={contractQty}
                    onChange={(e) => setContractQty(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ปริมาณคำนวณหน้างาน</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={actualSiteQty}
                    onChange={(e) => setActualSiteQty(e.target.value)}
                    placeholder="เว้นว่าง = เท่ากับสัญญา"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-2 text-slate-700 border border-slate-300 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  บันทึกรายการ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import BOQ Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">นำเข้ารายการปริมาณและราคา (BOQ) ของโครงการ (CSV / Excel)</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  ลำดับคอลัมน์: หมวดงาน · รหัสรายการ · รายการงาน · หน่วย · ปริมาณสัญญา · ปริมาณหน้างาน · ราคาต่อหน่วย
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <label className="font-medium text-slate-700">เลือกไฟล์ .csv หรือวางตารางจาก Excel:</label>
                <input
                  type="file"
                  accept=".csv,.tsv,.txt"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const reader = new FileReader();
                    reader.onload = () => setRawImport(String(reader.result || ''));
                    reader.readAsText(f, 'utf-8');
                  }}
                  className="text-[11px] text-slate-600"
                />
              </div>

              <textarea
                rows={6}
                value={rawImport}
                onChange={(e) => setRawImport(e.target.value)}
                placeholder={'งานโครงสร้าง\tCON-280\tคอนกรีตฐานราก 280 KSC\tคิว\t180\t195\t2550'}
                className="w-full p-3 font-mono text-[11px] bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />

              {parsedPreview.length > 0 && (
                <div className="border border-slate-200 rounded-lg overflow-hidden max-h-40 overflow-y-auto">
                  <table className="w-full text-[11px] text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="p-2">รหัส</th>
                        <th className="p-2">รายการงาน</th>
                        <th className="p-2 text-right">ปริมาณสัญญา</th>
                        <th className="p-2 text-right">ราคา/หน่วย</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parsedPreview.map((row, idx) => (
                        <tr key={idx}>
                          <td className="p-2 font-mono">{row.itemCode}</td>
                          <td className="p-2">{row.description}</td>
                          <td className="p-2 text-right font-mono tabular-nums">
                            {formatNumber(row.contractQty)} {row.unit}
                          </td>
                          <td className="p-2 text-right font-mono tabular-nums">
                            {formatCurrency(row.unitPrice)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                <span>เขียนทับรายการปริมาณและราคา (BOQ) เดิมทั้งหมดของโครงการนี้ ({boqItems.length} รายการ)</span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="px-3.5 py-2 text-slate-700 border border-slate-300 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={parsedPreview.length === 0}
                  onClick={() => {
                    onImportBoq(parsedPreview, replaceExisting);
                    setRawImport('');
                    setShowImportModal(false);
                  }}
                  className="px-4 py-2 font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-40"
                >
                  นำเข้า {parsedPreview.length} รายการ
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
