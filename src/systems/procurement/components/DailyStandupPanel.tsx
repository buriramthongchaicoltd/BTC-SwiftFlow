import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ListChecks,
  Search,
} from 'lucide-react';
import { Project, UserRole } from '../types/procurement';
import { DOCUMENT_LABELS } from '../../../documentTerminology';
import {
  ActionCenterItem,
  DailyStandupSummary,
  copyTextToClipboard,
  formatDailyStandupText,
} from '../utils/actionCenterUtils';
import { formatThaiDate } from '../utils/formatters';

interface DailyStandupPanelProps {
  project: Project;
  role: UserRole;
  digest: DailyStandupSummary;
  onSelectActionItem: (item: ActionCenterItem) => void;
}

type OwnerFilter = 'ALL' | UserRole | 'WAITING_OFFICE_ADMIN';

const DOC_KIND_STYLES: Record<ActionCenterItem['docKind'], { label: string; cls: string }> = {
  PR: { label: DOCUMENT_LABELS.PR, cls: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
  SUB: { label: 'สัญญา', cls: 'bg-rose-50 text-rose-800 border-rose-300' },
  PO: { label: DOCUMENT_LABELS.PO, cls: 'bg-slate-100 text-slate-800 border-slate-300' },
  DO: { label: DOCUMENT_LABELS.DO, cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  DED: { label: DOCUMENT_LABELS.DED, cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  QC: { label: DOCUMENT_LABELS.QC, cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  BILLING: { label: 'ใบวางบิลวัสดุ/ขนส่ง (VR / FRT)', cls: 'bg-violet-50 text-violet-800 border-violet-200' },
  IPC: { label: DOCUMENT_LABELS.IPC, cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  PAYMENT: { label: 'จ่ายเงิน', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  PARTNER: { label: 'คู่ค้า', cls: 'bg-teal-50 text-teal-800 border-teal-200' },
  BOQ: { label: DOCUMENT_LABELS.BOQ, cls: 'bg-rose-50 text-rose-800 border-rose-200' },
  EXPENSE: { label: 'รายจ่าย', cls: 'bg-orange-50 text-orange-800 border-orange-200' },
};

const OWNER_BADGE_STYLES: Record<UserRole, { label: string; cls: string }> = {
  site: { label: 'Site', cls: 'bg-amber-50 text-amber-900 border-amber-300' },
  office: { label: 'Office', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  admin: { label: 'Admin', cls: 'bg-violet-50 text-violet-800 border-violet-200' },
};

export const DailyStandupPanel: React.FC<DailyStandupPanelProps> = ({
  project,
  role,
  digest,
  onSelectActionItem,
}) => {
  const [ownerFilter, setOwnerFilter] = useState<OwnerFilter>('ALL');
  const [searchText, setSearchText] = useState('');
  const [showAllRows, setShowAllRows] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [copied, setCopied] = useState(false);

  const filteredItems = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return digest.queueItems.filter((item) => {
      if (ownerFilter === 'WAITING_OFFICE_ADMIN') {
        if (item.ownerRole === 'site') return false;
      } else if (ownerFilter !== 'ALL' && item.ownerRole !== ownerFilter) {
        return false;
      }
      if (!q) return true;
      const hay = [
        item.docNo,
        item.title,
        item.subtitle,
        item.stageLabel,
        item.actorSummary || '',
        item.note || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [digest.queueItems, ownerFilter, searchText]);

  const displayedItems = showAllRows ? filteredItems : filteredItems.slice(0, 8);
  const waitingOfficeAdminCount = digest.ownerCounts.office + digest.ownerCounts.admin;

  const handleCopyDigest = async () => {
    const text = formatDailyStandupText({
      projectCode: project.code,
      projectName: project.name,
      role,
      digest,
    });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const renderAgingBadge = (item: ActionCenterItem) => {
    if (item.isOverdue) {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold bg-rose-50 text-rose-800 border-rose-200 whitespace-nowrap">
          <Clock className="w-2.5 h-2.5" />
          เลยกำหนด{item.agingDays && item.agingDays > 0 ? ` (${item.agingDays} วัน)` : ''}
        </span>
      );
    }
    if (item.agingDays === undefined) {
      return <span className="text-[11px] text-slate-400 font-mono">-</span>;
    }
    if (item.agingDays >= 3) {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold bg-rose-50 text-rose-800 border-rose-200 whitespace-nowrap">
          ค้าง {item.agingDays} วัน
        </span>
      );
    }
    if (item.agingDays >= 1) {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold bg-amber-50 text-amber-800 border-amber-200 whitespace-nowrap">
          ค้าง {item.agingDays} วัน
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-mono font-medium bg-slate-50 text-slate-600 border-slate-200 whitespace-nowrap">
        วันนี้
      </span>
    );
  };

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
          <ListChecks className="w-4 h-4 text-blue-600 shrink-0" />
          <h2 className="text-sm font-semibold text-slate-900">
            สรุปคิวงานค้างประจำวัน (ใครถือคิว / ค้างกี่วัน)
          </h2>
          <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
            {formatThaiDate(digest.todayIso)}
          </span>
          {digest.agedThreePlusCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-rose-50 text-rose-800 border border-rose-200">
              <AlertTriangle className="w-3 h-3 text-rose-600" />
              ค้าง ≥ 3 วัน / เลยกำหนด {digest.agedThreePlusCount} รายการ
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!collapsed && digest.totalQueueCount > 0 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="ค้นหาเลขที่เอกสาร / ผู้รับผิดชอบ..."
                className="h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-md w-52 focus:outline-none focus:bg-white focus:border-blue-500"
              />
            </div>
          )}

          <button
            type="button"
            onClick={handleCopyDigest}
            title="คัดลอกสรุปคิวงานค้างประจำวันสำหรับส่งในกลุ่ม LINE"
            className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              copied
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
            }`}
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>คัดลอกสรุปแล้ว</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-500" />
                <span>คัดลอกสรุปส่ง LINE</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="inline-flex items-center gap-1 h-8 px-2.5 text-xs text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap"
          >
            {collapsed ? (
              <>
                <span>กางดูตาราง</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                <span>ย่อ</span>
                <ChevronUp className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Bottleneck Owner Filter Strip */}
      <div
        className={`grid ${
          role === 'site' ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 lg:grid-cols-4'
        } divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200`}
      >
        <button
          type="button"
          onClick={() => setOwnerFilter('ALL')}
          className={`px-5 py-3 text-left transition-colors ${
            ownerFilter === 'ALL' ? 'bg-slate-100' : 'bg-white hover:bg-slate-50'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-600">
              {role === 'site' ? 'งานค้างฝั่งหน้างานทั้งหมด' : 'คิวงานค้างทั้งหมดในระบบ'}
            </span>
            {ownerFilter === 'ALL' && (
              <span className="text-[10px] font-semibold text-slate-700">กำลังกรอง</span>
            )}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
              {digest.totalQueueCount}
            </span>
            <span className="text-xs text-slate-500">รายการ</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setOwnerFilter('site')}
          className={`px-5 py-3 text-left transition-colors ${
            ownerFilter === 'site' ? 'bg-amber-50' : 'bg-white hover:bg-slate-50'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500">
              {role === 'site' ? 'ค้างฝั่ง Site (ต้องแก้ไขเอง)' : 'ค้างฝั่ง Site (รอหน้างานแก้)'}
            </span>
            {ownerFilter === 'site' && (
              <span className="text-[10px] font-semibold text-amber-800">กำลังกรอง</span>
            )}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span
              className={`text-xl font-semibold font-mono tabular-nums ${
                digest.ownerCounts.site > 0 ? 'text-amber-700' : 'text-slate-900'
              }`}
            >
              {digest.ownerCounts.site}
            </span>
            <span className="text-xs text-slate-500">เอกสารรับ-เบิก / ใบหักผู้รับเหมา / งานตรวจรับที่พบปัญหา</span>
          </div>
        </button>

        {role === 'site' ? (
          <button
            type="button"
            onClick={() => setOwnerFilter('WAITING_OFFICE_ADMIN')}
            className={`px-5 py-3 text-left transition-colors ${
              ownerFilter === 'WAITING_OFFICE_ADMIN'
                ? 'bg-blue-50'
                : 'bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-500">
                ส่งแล้ว · รอ Office / Admin ตรวจ
              </span>
              {ownerFilter === 'WAITING_OFFICE_ADMIN' && (
                <span className="text-[10px] font-semibold text-blue-800">กำลังกรอง</span>
              )}
            </div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span
                className={`text-xl font-semibold font-mono tabular-nums ${
                  waitingOfficeAdminCount > 0 ? 'text-blue-700' : 'text-slate-900'
                }`}
              >
                {waitingOfficeAdminCount}
              </span>
              <span className="text-xs text-slate-500">เอกสารรับ-เบิก / ใบหัก / งานตรวจรับ รอตรวจ</span>
            </div>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setOwnerFilter('office')}
              className={`px-5 py-3 text-left transition-colors ${
                ownerFilter === 'office' ? 'bg-blue-50' : 'bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-500">ค้างฝั่ง Office</span>
                {ownerFilter === 'office' && (
                  <span className="text-[10px] font-semibold text-blue-800">กำลังกรอง</span>
                )}
              </div>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span
                  className={`text-xl font-semibold font-mono tabular-nums ${
                    digest.ownerCounts.office > 0 ? 'text-blue-700' : 'text-slate-900'
                  }`}
                >
                  {digest.ownerCounts.office}
                </span>
                <span className="text-xs text-slate-500">ตรวจรับ / ลงเลขรับเอกสาร / เบิกงวด / จ่ายเงิน</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setOwnerFilter('admin')}
              className={`px-5 py-3 text-left transition-colors ${
                ownerFilter === 'admin' ? 'bg-violet-50' : 'bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-500">รอ Admin อนุมัติ</span>
                {ownerFilter === 'admin' && (
                  <span className="text-[10px] font-semibold text-violet-800">กำลังกรอง</span>
                )}
              </div>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span
                  className={`text-xl font-semibold font-mono tabular-nums ${
                    digest.ownerCounts.admin > 0 ? 'text-violet-700' : 'text-slate-900'
                  }`}
                >
                  {digest.ownerCounts.admin}
                </span>
                <span className="text-xs text-slate-500">อนุมัติใบสั่งซื้อ / ตรวจรับ / วางบิล / เบิกงวดผู้รับเหมา</span>
              </div>
            </button>
          </>
        )}
      </div>

      {/* Table Body */}
      {!collapsed && (
        <>
          {filteredItems.length === 0 ? (
            <div className="px-5 py-7 flex items-center justify-center gap-2 text-xs text-emerald-700">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                {searchText.trim()
                  ? 'ไม่พบรายการค้างที่ตรงกับคำค้นหา'
                  : 'คิวงานประจำวันโล่ง ไม่มีเอกสารค้างในกลุ่มนี้'}
              </span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">อายุค้าง</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">
                      ผู้ถือคิว &amp; ขั้นตอน
                    </th>
                    <th className="px-4 py-2.5 font-semibold">เอกสาร</th>
                    <th className="px-4 py-2.5 font-semibold">ผู้บันทึก / ผู้ตรวจในเอกสาร</th>
                    <th className="px-4 py-2.5 font-semibold">รายละเอียด / คอขวด</th>
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                      จัดการ
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {displayedItems.map((item) => {
                    const kindStyle = DOC_KIND_STYLES[item.docKind];
                    const ownerStyle = OWNER_BADGE_STYLES[item.ownerRole];
                    const isReadOnlyForViewer =
                      role === 'site' && item.ownerRole !== 'site';

                    return (
                      <tr key={item.id} className="hover:bg-slate-50/90 align-top">
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <div className="space-y-1">
                            {renderAgingBadge(item)}
                            {item.dateLabel && (
                              <div className="text-[10px] font-mono text-slate-400">
                                {item.dateLabel}
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.2 rounded border text-[10px] font-semibold ${ownerStyle.cls}`}
                            >
                              {ownerStyle.label}
                            </span>
                            <span className="font-medium text-slate-800">
                              {item.stageLabel}
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-2.5 min-w-[200px]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-1.5 py-0.2 text-[10px] font-mono font-semibold rounded border ${kindStyle.cls}`}
                            >
                              {kindStyle.label}
                            </span>
                            <span className="font-mono font-semibold text-slate-900">
                              {item.docNo}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5 truncate max-w-[240px]">
                            {item.subtitle}
                          </div>
                        </td>

                        <td className="px-4 py-2.5 text-[11px] text-slate-700 min-w-[160px]">
                          {item.actorSummary || (
                            <span className="text-slate-400">ตามขั้นตอนระบบ</span>
                          )}
                        </td>

                        <td className="px-4 py-2.5 min-w-[210px] max-w-[300px]">
                          <span
                            className={`text-[11px] leading-snug ${
                              item.category === 'REVISION'
                                ? 'text-rose-700 font-medium'
                                : 'text-slate-600'
                            }`}
                          >
                            {item.note || item.title}
                          </span>
                        </td>

                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onSelectActionItem(item)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline"
                          >
                            <span>
                              {isReadOnlyForViewer ? 'เปิดดู' : 'เปิดเอกสาร'}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Footer: expand/collapse more rows + anomaly note */}
          {(filteredItems.length > 8 || digest.anomalyItems.length > 0) && (
            <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
              <div className="flex items-center gap-2">
                {digest.anomalyItems.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-amber-800">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>
                      พบเอกสารผิดปกติแยกไว้ {digest.anomalyItems.length} รายการ
                      (ดูได้ในกระดิ่งคิวงานแท็บ “ผิดปกติ” หรือกล่องตรวจด้านล่าง)
                    </span>
                  </span>
                )}
              </div>

              {filteredItems.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowAllRows((v) => !v)}
                  className="font-medium text-blue-700 hover:underline whitespace-nowrap"
                >
                  {showAllRows
                    ? 'ย่อเหลือ 8 รายการแรก'
                    : `แสดงทั้งหมด (${filteredItems.length} รายการ)`}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
};
