import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Search } from 'lucide-react';
import { DeliveryOrder } from '../types/procurement';
import { formatNumber, formatThaiDate, getDoTotalQty } from '../utils/formatters';
import { DocRefBadge } from '../contexts/DocAttachmentContext';

interface DailyChecklistModuleProps {
  isReadOnly?: boolean;
  deliveryOrders: DeliveryOrder[];
  onSaveDailyCheckBatch: (
    checkNo: string,
    selectedIds: string[],
    visibleIds: string[]
  ) => void;
  onGoToBilling?: () => void;
}

export const DailyChecklistModule: React.FC<DailyChecklistModuleProps> = ({
  isReadOnly = false,
  deliveryOrders,
  onSaveDailyCheckBatch,
  onGoToBilling,
}) => {
  const [supplierFilter, setSupplierFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [checkStatusFilter, setCheckStatusFilter] = useState<'ALL' | 'UNCHECKED' | 'CHECKED'>('ALL');
  const [checkNo, setCheckNo] = useState('');
  const [quickSearch, setQuickSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [feedback, setFeedback] = useState('');

  // Concrete-only scope: daily vendor delivery sheet reconciliation applies to Concrete DOs
  const concreteDos = useMemo(
    () => deliveryOrders.filter((d) => d.materialTrack === 'concrete'),
    [deliveryOrders]
  );

  const suppliers = useMemo(
    () => Array.from(new Set(concreteDos.map((d) => d.supplier).filter(Boolean))).sort(),
    [concreteDos]
  );

  const existingCheckNos = useMemo(
    () => Array.from(new Set(concreteDos.map((d) => d.dailyCheckNo).filter(Boolean))).sort(),
    [concreteDos]
  );

  const filtered = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    return concreteDos.filter((d) => {
      if (supplierFilter && d.supplier !== supplierFilter) return false;
      if (dateFilter && d.deliveryDate !== dateFilter) return false;
      if (checkStatusFilter === 'UNCHECKED' && d.dailyCheckNo) return false;
      if (checkStatusFilter === 'CHECKED' && !d.dailyCheckNo) return false;
      if (!q) return true;
      return (
        d.receiptNo.toLowerCase().includes(q) ||
        d.orderNo.toLowerCase().includes(q) ||
        d.contractor.toLowerCase().includes(q) ||
        d.kmRange.toLowerCase().includes(q) ||
        d.dailyCheckNo.toLowerCase().includes(q) ||
        d.lines.some((l) => l.description.toLowerCase().includes(q))
      );
    });
  }, [concreteDos, supplierFilter, dateFilter, checkStatusFilter, quickSearch]);

  const handleLoadExistingCheckNo = (existingNo: string) => {
    setCheckNo(existingNo);
    setSupplierFilter('');
    setDateFilter('');
    setCheckStatusFilter('ALL');
    if (!existingNo) {
      setSelectedIds(new Set());
      return;
    }
    const matched = concreteDos
      .filter((d) => d.dailyCheckNo.toLowerCase() === existingNo.toLowerCase())
      .map((d) => d.id);
    setSelectedIds(new Set(matched));
  };

  const selectedQtyTotal = useMemo(() => {
    return concreteDos
      .filter((d) => selectedIds.has(d.id))
      .reduce((sum, d) => sum + getDoTotalQty(d), 0);
  }, [concreteDos, selectedIds]);

  const uncheckedCount = useMemo(
    () => concreteDos.filter((d) => !d.dailyCheckNo).length,
    [concreteDos]
  );

  const handleSave = () => {
    if (isReadOnly) return;
    const clean = checkNo.trim();
    if (!clean) {
      setFeedback('กรุณาระบุเลขที่ชุดตรวจก่อนบันทึก');
      return;
    }
    onSaveDailyCheckBatch(
      clean,
      Array.from(selectedIds),
      filtered.map((d) => d.id)
    );
    setFeedback(`บันทึกชุดตรวจ "${clean}" จำนวน ${selectedIds.size} บิลคอนกรีตแล้ว`);
  };

  return (
    <div className="space-y-4">
      {/* Filter & Batch Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              เช็คลิสต์บิลคอนกรีตประจำวัน (เทียบเอกสารส่งของจากแพลนต์/ผู้ขาย)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ใช้ตรวจเทียบรายการส่งคอนกรีตรายวันจากผู้ขายเพื่อเตรียมก่อนวางบิลคอนกรีต (VR) — ไม่บังคับ ตรวจหรือไม่ตรวจก็วางบิลได้
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="เลือกชุดตรวจเดิม"
              value=""
              onChange={(e) => handleLoadExistingCheckNo(e.target.value)}
              className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
            >
              <option value="">-- ดึงชุดตรวจเดิม ({existingCheckNos.length} ชุด) --</option>
              {existingCheckNos.map((ck) => (
                <option key={ck} value={ck}>
                  {ck}
                </option>
              ))}
            </select>

            {onGoToBilling && (
              <button
                type="button"
                onClick={onGoToBilling}
                className="inline-flex items-center gap-1 h-8 px-3 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap transition-colors"
              >
                <span>ไปวางบิล (VR)</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end text-xs">
          <div className="md:col-span-4">
            <label className="block font-medium text-slate-700 mb-1">
              แพลนต์คอนกรีต / ผู้ขาย
            </label>
            <select
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              className="w-full h-9 px-3 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">-- แพลนต์ทั้งหมด --</option>
              {suppliers.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block font-medium text-slate-700 mb-1">วันที่ในบิล</label>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="w-full h-9 px-2.5 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block font-medium text-slate-700 mb-1">สถานะเช็ค</label>
            <select
              value={checkStatusFilter}
              onChange={(e) =>
                setCheckStatusFilter(e.target.value as 'ALL' | 'UNCHECKED' | 'CHECKED')
              }
              className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">ทั้งหมด ({concreteDos.length})</option>
              <option value="UNCHECKED">ยังไม่เช็ค ({uncheckedCount})</option>
              <option value="CHECKED">
                เช็คแล้ว ({concreteDos.length - uncheckedCount})
              </option>
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block font-medium text-slate-700 mb-1">
              เลขที่ชุดตรวจ / อ้างอิงใบแจ้งส่งรายวัน
            </label>
            <input
              type="text"
              value={checkNo}
              onChange={(e) => setCheckNo(e.target.value)}
              placeholder="เช่น CHK-20261115-01"
              className="w-full h-9 px-3 border border-slate-300 rounded-lg font-mono font-semibold text-slate-900"
            />
          </div>

          <div className="md:col-span-1">
            <button
              type="button"
              onClick={() => {
                setSupplierFilter('');
                setDateFilter('');
                setCheckStatusFilter('ALL');
                setQuickSearch('');
              }}
              className="w-full h-9 px-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              ล้าง
            </button>
          </div>
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
          {feedback}
        </div>
      )}

      {/* Concrete DO Selection Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-3 text-slate-600">
            <span>
              พบ <strong className="font-mono tabular-nums text-slate-900">{filtered.length}</strong>{' '}
              บิลคอนกรีต
            </span>
            <span aria-hidden="true">·</span>
            <span>
              เลือก{' '}
              <strong className="font-mono tabular-nums text-blue-700">{selectedIds.size}</strong>{' '}
              บิล ({formatNumber(selectedQtyTotal)} คิว)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-48">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="ค้นหาเอกสารรับ-เบิกวัสดุ (DO), ใบสั่งซื้อ (PO), สเปก หรือกิโลเมตร..."
                className="w-full h-8 pl-8 pr-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set(filtered.map((d) => d.id)))}
              className="h-8 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap"
            >
              เลือกทั้งหมด
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="h-8 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap"
            >
              ล้างการเลือก
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            ไม่พบใบรับคอนกรีต (เอกสารรับ-เบิกวัสดุ DO) ที่ตรงกับตัวกรอง
          </div>
        ) : (
          <div className="max-h-[calc(100vh-360px)] overflow-auto ledger-scroll">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-20">
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="px-3 py-2.5 w-10 text-center">เลือก</th>
                  <th className="px-3 py-2.5 font-semibold">เลขที่เอกสารรับ-เบิกวัสดุ (DO)</th>
                  <th className="px-3 py-2.5 font-semibold">เลขที่ใบสั่งซื้อ (PO)</th>
                  <th className="px-3 py-2.5 font-semibold">วันที่ในบิล</th>
                  <th className="px-3 py-2.5 font-semibold">แพลนต์ / ผู้ขาย</th>
                  <th className="px-3 py-2.5 font-semibold">สเปค / ช่วง กม.</th>
                  <th className="px-3 py-2.5 font-semibold text-right">จำนวน (คิว)</th>
                  <th className="px-3 py-2.5 font-semibold">ชุดตรวจประจำวัน</th>
                  <th className="px-3 py-2.5 font-semibold">สถานะวางบิล (VR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((d) => {
                  const checked = selectedIds.has(d.id);
                  return (
                    <tr
                      key={d.id}
                      onClick={() => {
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(d.id)) next.delete(d.id);
                          else next.add(d.id);
                          return next;
                        });
                      }}
                      className={`cursor-pointer transition-colors ${
                        checked ? 'bg-blue-50/60 hover:bg-blue-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-3 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const isChecked = e.target.checked;
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (isChecked) next.add(d.id);
                              else next.delete(d.id);
                              return next;
                            });
                          }}
                          className="rounded border-slate-300 text-blue-700"
                        />
                      </td>
                      <td className="px-3 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        <DocRefBadge kind="do" docNo={d.receiptNo} docId={d.id} />
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                        <DocRefBadge kind="po" docNo={d.orderNo} />
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                        {formatThaiDate(d.deliveryDate)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-800">{d.supplier}</td>
                      <td className="px-3 py-2.5 text-slate-700">
                        <div>{d.lines.map((l) => l.description).join(' · ')}</div>
                        {(d.kmRange || d.contractor) && (
                          <div className="text-[11px] text-slate-500">
                            {[d.contractor, d.kmRange].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatNumber(getDoTotalQty(d))} {d.lines[0]?.unit || 'คิว'}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-800 whitespace-nowrap">
                        {d.dailyCheckNo || <span className="text-slate-400">ยังไม่เช็ค</span>}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {d.billingDocNo ? (
                          <DocRefBadge
                            kind="billing"
                            docNo={d.billingDocNo}
                            className="text-emerald-700"
                          />
                        ) : (
                          <span className="text-slate-400">รอวางบิล</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            เลขที่ชุดตรวจที่จะบันทึก:{' '}
            <strong className="font-mono text-slate-900">{checkNo || '-'}</strong>
            <span className="text-slate-400 ml-2">
              (ขั้นตอนเตรียมบิล — ไม่บังคับสำหรับวางบิลคอนกรีต)
            </span>
          </div>
          <button
            type="button"
            disabled={isReadOnly}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap disabled:opacity-40"
          >
            <Check className="w-3.5 h-3.5" />
            <span>บันทึกชุดตรวจ</span>
          </button>
        </div>
      </div>
    </div>
  );
};
