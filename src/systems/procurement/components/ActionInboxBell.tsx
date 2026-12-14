import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Eye,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Project, UserRole } from '../types/procurement';
import { DOCUMENT_LABELS } from '../../../documentTerminology';
import {
  ActionCategory,
  ActionCenterItem,
  ActionCenterSummary,
  DailyStandupSummary,
  buildDailyStandupDigest,
  copyTextToClipboard,
  formatDailyStandupText,
} from '../utils/actionCenterUtils';

interface ActionInboxBellProps {
  role: UserRole;
  project: Project;
  summary: ActionCenterSummary;
  standupDigest?: DailyStandupSummary;
  onSelectItem: (item: ActionCenterItem) => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin / ผู้บริหาร',
  office: 'Office (จัดซื้อ / บัญชี)',
  site: 'Site (หน้างาน)',
};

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

export const ActionInboxBell: React.FC<ActionInboxBellProps> = ({
  role,
  project,
  summary,
  standupDigest,
  onSelectItem,
}) => {
  const [open, setOpen] = useState(false);
  const [copiedDigest, setCopiedDigest] = useState(false);

  const tabs = useMemo(() => {
    if (role === 'site') {
      return [
        {
          id: 'REVISION' as ActionCategory,
          label: 'ต้องแก้ไข',
          icon: RotateCcw,
          isWatch: false,
        },
        {
          id: 'VERIFY' as ActionCategory,
          label: 'ส่งรอ Office ตรวจ',
          icon: Eye,
          isWatch: true,
        },
        {
          id: 'ANOMALY' as ActionCategory,
          label: 'ผิดปกติ',
          icon: AlertTriangle,
          isWatch: false,
        },
      ];
    }
    if (role === 'office') {
      return [
        {
          id: 'REVISION' as ActionCategory,
          label: 'ต้องแก้ไข',
          icon: RotateCcw,
          isWatch: false,
        },
        {
          id: 'VERIFY' as ActionCategory,
          label: 'รอตรวจ & ดำเนินการ',
          icon: ClipboardCheck,
          isWatch: false,
        },
        {
          id: 'APPROVAL' as ActionCategory,
          label: 'รอ Admin อนุมัติ',
          icon: Clock,
          isWatch: true,
        },
        {
          id: 'ANOMALY' as ActionCategory,
          label: 'ผิดปกติ',
          icon: AlertTriangle,
          isWatch: false,
        },
      ];
    }
    return [
      {
        id: 'APPROVAL' as ActionCategory,
        label: 'รออนุมัติ',
        icon: ShieldCheck,
        isWatch: false,
      },
      {
        id: 'VERIFY' as ActionCategory,
        label: 'ค้างฝั่ง Office',
        icon: ClipboardCheck,
        isWatch: true,
      },
      {
        id: 'REVISION' as ActionCategory,
        label: 'ค้างแก้ไข',
        icon: RotateCcw,
        isWatch: true,
      },
      {
        id: 'ANOMALY' as ActionCategory,
        label: 'ผิดปกติ',
        icon: AlertTriangle,
        isWatch: false,
      },
    ];
  }, [role]);

  const defaultTab = useMemo<ActionCategory>(() => {
    const firstWithAction = tabs.find(
      (t) => !t.isWatch && t.id !== 'ANOMALY' && summary.countsByCategory[t.id] > 0
    );
    if (firstWithAction) return firstWithAction.id;
    const firstAny = tabs.find((t) => summary.countsByCategory[t.id] > 0);
    return firstAny ? firstAny.id : tabs[0].id;
  }, [tabs, summary.countsByCategory]);

  const [activeTab, setActiveTab] = useState<ActionCategory>(defaultTab);

  useEffect(() => {
    if (!tabs.some((t) => t.id === activeTab)) {
      setActiveTab(defaultTab);
    }
  }, [tabs, activeTab, defaultTab]);

  useEffect(() => {
    if (!open) return;
    setActiveTab(defaultTab);
  }, [open, role]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const activeTabMeta = tabs.find((t) => t.id === activeTab) || tabs[0];
  const visibleItems = useMemo(
    () => summary.items.filter((it) => it.category === activeTab),
    [summary.items, activeTab]
  );

  const effectiveDigest = useMemo(
    () => standupDigest || buildDailyStandupDigest(summary),
    [standupDigest, summary]
  );

  const handleCopyDailyDigest = async () => {
    const text = formatDailyStandupText({
      projectCode: project.code,
      projectName: project.name,
      role,
      digest: effectiveDigest,
    });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedDigest(true);
      window.setTimeout(() => setCopiedDigest(false), 2200);
    }
  };

  const urgentRevCount = summary.actionableCountsByCategory.REVISION;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="ศูนย์แจ้งเตือน & คิวงานตามสิทธิ์ (แก้ไข / ตรวจสอบ / อนุมัติ / ผิดปกติ)"
        className={`relative inline-flex items-center gap-1.5 h-8 px-2.5 text-xs border rounded-md transition-colors whitespace-nowrap shrink-0 ${
          urgentRevCount > 0
            ? 'bg-rose-50/90 hover:bg-rose-100 text-rose-800 border-rose-200 font-medium'
            : summary.actionableQueueTotal > 0 || summary.anomalyCount > 0
            ? 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200 font-medium'
            : 'bg-slate-50 hover:bg-slate-100 text-slate-500 border-slate-200'
        }`}
      >
        <Bell
          className={`w-3.5 h-3.5 ${
            urgentRevCount > 0
              ? 'text-rose-600'
              : summary.actionableQueueTotal > 0
              ? 'text-blue-600'
              : 'text-slate-400'
          }`}
        />
        <span className="hidden sm:inline">คิวงาน</span>
        {summary.actionableQueueTotal > 0 && (
          <span
            className={`px-1.5 py-0.2 rounded font-mono text-[10px] font-semibold tabular-nums ${
              urgentRevCount > 0
                ? 'bg-rose-600 text-white'
                : 'bg-blue-600 text-white'
            }`}
          >
            {summary.actionableQueueTotal}
          </span>
        )}
        {summary.anomalyCount > 0 && (
          <span
            title={`พบเอกสารผิดปกติ ${summary.anomalyCount} รายการ`}
            className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded font-mono text-[10px] font-semibold tabular-nums bg-amber-100 text-amber-900 border border-amber-300"
          >
            <AlertTriangle className="w-2.5 h-2.5 text-amber-700" />
            <span>{summary.anomalyCount}</span>
          </span>
        )}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/70">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-blue-600 shrink-0" />
                  <h2 className="text-sm font-semibold text-slate-900 truncate">
                    ศูนย์ติดตามงาน &amp; เอกสารค้าง
                  </h2>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                  <span className="font-mono font-semibold text-slate-700">
                    {project.code}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>สิทธิ์: {ROLE_LABELS[role]}</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyDailyDigest}
                  title="คัดลอกสรุปคิวงานค้างประจำวันสำหรับส่งใน LINE"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                    copiedDigest
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {copiedDigest ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600" />
                      <span>คัดลอกแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3 text-slate-500" />
                      <span>สรุปส่ง LINE</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="ปิดหน้าต่างแจ้งเตือน"
                  className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-200/60 rounded-md"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Category Tabs */}
            <div className="px-4 pt-3 pb-2 border-b border-slate-200 flex flex-wrap gap-1.5 bg-white">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const count = summary.countsByCategory[tab.id] || 0;
                const isActive = activeTab === tab.id;
                const badgeCls =
                  tab.id === 'REVISION' && !tab.isWatch && count > 0
                    ? 'bg-rose-100 text-rose-800'
                    : tab.id === 'ANOMALY' && count > 0
                    ? 'bg-amber-100 text-amber-900'
                    : !tab.isWatch && count > 0
                    ? 'bg-blue-100 text-blue-800'
                    : 'bg-slate-100 text-slate-600';

                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-blue-50 text-blue-800 border-blue-300 font-semibold'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded font-mono text-[10px] font-semibold tabular-nums ${badgeCls}`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Tab Scope Banner */}
            <div className="px-5 py-2 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 flex items-center justify-between gap-2">
              <span>
                {activeTab === 'ANOMALY'
                  ? 'เฉพาะรายการผิดปกติระดับ Exception ที่กระทบจำนวน/ต้นทุน/กำหนดจ่าย (แยกจากคิวงานหลัก)'
                  : activeTabMeta.isWatch
                  ? 'โหมดติดตามสถานะ (Watch): ดูรายการที่ค้างอยู่อีกฝ่ายเพื่อไม่ให้งานตกหล่น'
                  : 'คิวงานที่ถึงขั้นตอนของคุณ: คลิกเพื่อเปิดตรงเข้าเอกสารทันที'}
              </span>
            </div>

            {/* Item List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {visibleItems.length === 0 ? (
                <div className="py-16 px-6 text-center space-y-2 text-slate-500">
                  <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
                  <div className="text-xs font-medium text-slate-700">
                    ไม่มีรายการค้างในหมวดนี้
                  </div>
                  <div className="text-[11px] text-slate-400">
                    เอกสารทั้งหมดในขั้นตอนนี้ถูกดำเนินการเรียบร้อยแล้ว
                  </div>
                </div>
              ) : (
                visibleItems.map((item) => {
                  const kindStyle = DOC_KIND_STYLES[item.docKind];
                  const borderAccent =
                    item.category === 'REVISION'
                      ? 'border-l-rose-500'
                      : item.category === 'ANOMALY'
                      ? 'border-l-amber-500'
                      : item.audience === 'WATCH'
                      ? 'border-l-slate-300'
                      : 'border-l-blue-600';

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectItem(item);
                        setOpen(false);
                      }}
                      className={`w-full px-5 py-3.5 text-left hover:bg-slate-50 transition-colors flex items-start justify-between gap-3 border-l-3 ${borderAccent} group`}
                    >
                      <div className="min-w-0 space-y-1 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-1.5 py-0.2 text-[10px] font-mono font-semibold rounded border ${kindStyle.cls}`}
                          >
                            {kindStyle.label}
                          </span>
                          <span className="font-semibold text-slate-900 truncate">
                            {item.title}
                          </span>
                          {item.audience === 'WATCH' && (
                            <span className="px-1.5 py-0.2 text-[10px] font-medium rounded bg-slate-100 text-slate-600">
                              ติดตาม
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-600 truncate">
                          {item.subtitle}
                        </div>
                        {item.note && (
                          <div
                            className={`text-[11px] leading-snug ${
                              item.category === 'REVISION'
                                ? 'text-rose-700 font-medium'
                                : item.category === 'ANOMALY'
                                ? 'text-amber-800 font-medium'
                                : 'text-slate-500'
                            }`}
                          >
                            {item.note}
                          </div>
                        )}
                      </div>

                      <div className="shrink-0 flex flex-col items-end gap-1.5 pt-0.5">
                        <div className="flex items-center gap-1">
                          {item.agingDays !== undefined && item.agingDays >= 1 && (
                            <span
                              className={`px-1 py-0.2 rounded text-[10px] font-mono font-semibold ${
                                item.agingDays >= 3 || item.isOverdue
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {item.agingDays}ว.
                            </span>
                          )}
                          {item.dateLabel && (
                            <span className="text-[10px] font-mono text-slate-400">
                              {item.dateLabel}
                            </span>
                          )}
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 group-hover:translate-x-0.5 transition-transform">
                          <span>{item.audience === 'WATCH' ? 'เปิดดู' : 'จัดการ'}</span>
                          <ArrowRight className="w-3 h-3" />
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
