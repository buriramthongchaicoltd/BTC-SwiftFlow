import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  History,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X
} from 'lucide-react';
import { AuditLogEntry, MasterDataStore, TrashItemEntry } from '../types';
import { btcFlowWorkspace } from '../services/btcFlowWorkspaceService';

interface TrashAndAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'trash' | 'audit';
  userRole: string;
  onRestored: () => Promise<void> | void;
  onNotify?: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const MODULE_LABELS: Record<string, string> = {
  master_data: 'ข้อมูลหลัก (Master)',
  record: 'เบิกจ่าย / บัญชี GL',
  todo: 'กำหนดการ (Todo)',
  user: 'ผู้ใช้งาน (Users)',
  system: 'ระบบ'
};

const ACTION_COLORS: Record<string, string> = {
  CREATE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  UPDATE: 'bg-blue-50 text-blue-700 border-blue-200',
  ATOMIC_TX: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  BATCH_UPSERT: 'bg-sky-50 text-sky-700 border-sky-200',
  SOFT_DELETE: 'bg-amber-50 text-amber-800 border-amber-200',
  BATCH_SOFT_DELETE: 'bg-amber-50 text-amber-800 border-amber-200',
  RESTORE: 'bg-teal-50 text-teal-700 border-teal-200',
  PURGE: 'bg-rose-50 text-rose-700 border-rose-200',
  RESET_USERS: 'bg-rose-50 text-rose-700 border-rose-200',
  CLEAR_BUSINESS_DATA: 'bg-rose-50 text-rose-700 border-rose-200'
};

function formatDateTimeTh(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('th-TH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatJsonPretty(raw?: string): string {
  if (!raw) return '-';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export const TrashAndAuditModal: React.FC<TrashAndAuditModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'trash',
  userRole,
  onRestored,
  onNotify
}) => {
  const [activeTab, setActiveTab] = useState<'trash' | 'audit'>(initialTab);
  const [trashItems, setTrashItems] = useState<TrashItemEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [trashModuleFilter, setTrashModuleFilter] = useState<string>('ALL');
  const [trashSearch, setTrashSearch] = useState('');
  const [trashPage, setTrashPage] = useState(1);

  const [auditModuleFilter, setAuditModuleFilter] = useState<string>('ALL');
  const [auditActionFilter, setAuditActionFilter] = useState<string>('ALL');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditPage, setAuditPage] = useState(1);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmPurgeItem, setConfirmPurgeItem] = useState<TrashItemEntry | null>(null);

  const isAdmin = userRole === 'admin';

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const loadData = useCallback(async (tabToLoad: 'trash' | 'audit') => {
    setLoading(true);
    setErrorMsg('');
    try {
      if (tabToLoad === 'trash') {
        const items = await btcFlowWorkspace.fetchTrashItems();
        setTrashItems(items);
        setTrashPage(1);
      } else {
        const res = await btcFlowWorkspace.fetchAuditLogs(300);
        setAuditLogs(res.logs);
        setAuditPage(1);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'ไม่สามารถโหลดข้อมูลถังขยะ/ประวัติการแก้ไขในเครื่องได้');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void loadData(activeTab);
    }
  }, [isOpen, activeTab, loadData]);

  const filteredTrash = useMemo(() => {
    const q = trashSearch.trim().toLowerCase();
    return trashItems.filter((item) => {
      if (trashModuleFilter !== 'ALL' && item.module !== trashModuleFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.deletedBy.toLowerCase().includes(q) ||
        item.recordId.toLowerCase().includes(q)
      );
    });
  }, [trashItems, trashModuleFilter, trashSearch]);

  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditModuleFilter !== 'ALL' && log.module !== auditModuleFilter) return false;
      if (auditActionFilter !== 'ALL' && log.action !== auditActionFilter) return false;
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        log.actor.toLowerCase().includes(q) ||
        log.recordId.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditModuleFilter, auditActionFilter, auditSearch]);

  const PAGE_SIZE = 20;
  const trashTotalPages = Math.max(1, Math.ceil(filteredTrash.length / PAGE_SIZE));
  const pagedTrash = filteredTrash.slice((trashPage - 1) * PAGE_SIZE, trashPage * PAGE_SIZE);

  const auditTotalPages = Math.max(1, Math.ceil(filteredAudit.length / PAGE_SIZE));
  const pagedAudit = filteredAudit.slice((auditPage - 1) * PAGE_SIZE, auditPage * PAGE_SIZE);

  const getItemKey = (item: TrashItemEntry) => `${item.module}::${item.subType}::${item.recordId}`;

  const handleRestore = async (item: TrashItemEntry) => {
    const key = getItemKey(item);
    if (busyKey) return;
    setBusyKey(key);
    setErrorMsg('');
    try {
      if (item.module === 'master_data') {
        const res = await btcFlowWorkspace.restoreMasterDataItem(
          item.subType as keyof MasterDataStore,
          item.recordId
        );
        if (!res.success) throw new Error(res.error || 'กู้คืนข้อมูลหลักไม่สำเร็จ');
      } else if (item.module === 'record') {
        await btcFlowWorkspace.restoreUnifiedRecord(
          item.recordId,
          item.fiscalYear || new Date().getFullYear()
        );
      } else if (item.module === 'todo') {
        await btcFlowWorkspace.restoreTodoTask(item.recordId);
      } else if (item.module === 'user') {
        await btcFlowWorkspace.restoreAppUser(item.recordId);
      }
      setTrashItems((prev) => prev.filter((x) => getItemKey(x) !== key));
      await onRestored();
      onNotify?.('success', `กู้คืน "${item.code ? `${item.code} - ` : ''}${item.title}" สำเร็จแล้ว`);
    } catch (err: any) {
      const msg = err?.message || 'กู้คืนรายการไม่สำเร็จ';
      setErrorMsg(msg);
      onNotify?.('error', msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handlePurge = async (item: TrashItemEntry) => {
    if (!isAdmin || busyKey) return;
    const key = getItemKey(item);
    setBusyKey(key);
    setErrorMsg('');
    try {
      if (item.module === 'master_data') {
        const res = await btcFlowWorkspace.purgeMasterDataItem(
          item.subType as keyof MasterDataStore,
          item.recordId
        );
        if (!res.success) throw new Error(res.error || 'ลบถาวรไม่สำเร็จ');
      } else if (item.module === 'record') {
        await btcFlowWorkspace.purgeUnifiedRecord(
          item.recordId,
          item.fiscalYear || new Date().getFullYear()
        );
      } else if (item.module === 'todo') {
        await btcFlowWorkspace.purgeTodoTask(item.recordId);
      } else if (item.module === 'user') {
        await btcFlowWorkspace.purgeAppUser(item.recordId);
      }
      setTrashItems((prev) => prev.filter((x) => getItemKey(x) !== key));
      setConfirmPurgeItem(null);
      onNotify?.('info', `ลบรายการ "${item.title}" ออกจากระบบถาวรเรียบร้อยแล้ว`);
    } catch (err: any) {
      const msg = err?.message || 'ลบข้อมูลถาวรไม่สำเร็จ';
      setErrorMsg(msg);
      onNotify?.('error', msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleExportAuditCsv = () => {
    const headers = ['Timestamp', 'Actor', 'Role', 'Action', 'Module', 'RecordID', 'FiscalYear', 'Summary'];
    const esc = (v: any) => `"${String(v || '').replace(/"/g, '""')}"`;
    const lines = [
      headers.map(esc).join(','),
      ...filteredAudit.map((l) =>
        [l.timestamp, l.actor, l.actorRole, l.action, l.module, l.recordId, l.fiscalYear, l.summary].map(esc).join(',')
      )
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `btc-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busyKey) return;
      if (confirmPurgeItem) {
        setConfirmPurgeItem(null);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, busyKey, confirmPurgeItem, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trash-audit-modal-title"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-blue-50 text-[#005aa9] border border-blue-200">
              {activeTab === 'trash' ? <Trash2 className="w-5 h-5" /> : <History className="w-5 h-5" />}
            </div>
            <div>
              <h3 id="trash-audit-modal-title" className="text-lg font-bold text-slate-900">
                ศูนย์กู้คืนข้อมูล (Recycle Bin) &amp; ประวัติการแก้ไข (Audit Log)
              </h3>
              <p className="text-xs text-slate-500">
                รายการที่ถูกลบจะถูกเก็บแบบ Soft Delete ในเบราว์เซอร์เพื่อให้สามารถกู้คืนได้ หรือให้ Admin ลบถาวร
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="w-9 h-9 flex items-center justify-center text-slate-500 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
            title="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3 border-b border-slate-200 flex items-center justify-between bg-white">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('trash')}
              className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40 rounded-t-lg ${
                activeTab === 'trash'
                  ? 'border-[#005aa9] text-[#005aa9]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Trash2 className="w-4 h-4" />
              ถังขยะ &amp; กู้คืน ({trashItems.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40 rounded-t-lg ${
                activeTab === 'audit'
                  ? 'border-[#005aa9] text-[#005aa9]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <History className="w-4 h-4" />
              ประวัติการแก้ไข (Audit Log)
            </button>
          </div>
          <div className="flex items-center gap-2 pb-2">
            {activeTab === 'audit' && filteredAudit.length > 0 && (
              <button
                type="button"
                onClick={handleExportAuditCsv}
                className="px-3 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/50"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadData(activeTab)}
              disabled={loading}
              className="px-3 py-1.5 min-h-[36px] text-xs font-medium text-[#005aa9] bg-blue-50 hover:bg-blue-100 rounded-lg flex items-center gap-1.5 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              รีเฟรชข้อมูล
            </button>
          </div>
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span className="flex-1">{errorMsg}</span>
          </div>
        )}

        {/* Purge Confirmation Banner (No window.confirm) */}
        {confirmPurgeItem && (
          <div className="mx-6 mt-4 p-4 rounded-xl bg-rose-50 border-2 border-rose-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-rose-900">
              <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-bold text-sm">ยืนยันลบรายการถาวรออกจากระบบ?</p>
                <p className="mt-0.5 text-rose-700">
                  รายการ <strong>"{confirmPurgeItem.code ? `${confirmPurgeItem.code} - ` : ''}{confirmPurgeItem.title}"</strong> จะถูกลบถาวรและ <strong>ไม่สามารถกู้คืนได้อีก</strong>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmPurgeItem(null)}
                disabled={Boolean(busyKey)}
                className="px-3 py-1.5 min-h-[36px] text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => void handlePurge(confirmPurgeItem)}
                disabled={Boolean(busyKey)}
                className="px-3.5 py-1.5 min-h-[36px] text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 flex items-center gap-1.5 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50"
              >
                {busyKey === getItemKey(confirmPurgeItem) ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                ยืนยันลบถาวร
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {activeTab === 'trash' ? (
            <>
              <div className="p-3 rounded-xl bg-blue-50/80 border border-blue-200 text-blue-900 text-xs flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#005aa9] shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">คลังเก็บรักษาเอกสารทางบัญชีตามกฎหมาย (พ.ร.บ. การบัญชี พ.ศ. 2543):</span>{' '}
                  เอกสารเบิกจ่ายและรายการบัญชี GL จะถูกเก็บในระบบอย่างน้อย 5 ปี (ไม่สามารถลบถาวรจากหน้าจอได้ สามารถกู้คืนได้ตลอดเวลา)
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={trashSearch}
                    onChange={(e) => { setTrashSearch(e.target.value); setTrashPage(1); }}
                    placeholder="ค้นหาชื่อรายการ, รหัส, ผู้ลบ..."
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
                <div className="relative">
                  <select
                    aria-label="กรองตามโมดูลในถังขยะ"
                    value={trashModuleFilter}
                    onChange={(e) => { setTrashModuleFilter(e.target.value); setTrashPage(1); }}
                    className="appearance-none pl-3 pr-8 py-2 min-h-[38px] text-sm border border-slate-200 rounded-xl bg-white text-slate-800 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  >
                    <option value="ALL">ทุกโมดูล ({trashItems.length})</option>
                    <option value="master_data">ข้อมูลหลัก (Master)</option>
                    <option value="record">เบิกจ่าย / บัญชี GL</option>
                    <option value="todo">กำหนดการ (Todo)</option>
                    <option value="user">ผู้ใช้งาน (Users)</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              {loading ? (
                <div className="py-16 flex flex-col items-center justify-center text-slate-500 gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-[#005aa9]" />
                  <span className="text-sm">กำลังโหลดรายการในถังขยะ...</span>
                </div>
              ) : pagedTrash.length === 0 ? (
                <div className="py-16 text-center text-slate-500 text-sm border border-dashed border-slate-200 rounded-2xl">
                  ไม่มีรายการที่ถูกลบในถังขยะ
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
                      <tr>
                        <th className="py-3 px-4 font-semibold">โมดูล</th>
                        <th className="py-3 px-4 font-semibold">รหัส / รายการ</th>
                        <th className="py-3 px-4 font-semibold">ผู้ลบ / วันเวลา</th>
                        <th className="py-3 px-4 font-semibold text-right">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pagedTrash.map((item) => {
                        const key = getItemKey(item);
                        const isBusy = busyKey === key;
                        return (
                          <tr key={key} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4 align-top">
                              <span className="inline-block px-2 py-0.5 text-[11px] font-medium rounded bg-slate-100 text-slate-700 border border-slate-200">
                                {MODULE_LABELS[item.module] || item.module}
                              </span>
                            </td>
                            <td className="py-3 px-4 align-top">
                              <div className="font-semibold text-slate-900">
                                {item.code ? <span className="text-[#005aa9] mr-1.5 font-mono">[{item.code}]</span> : null}
                                {item.title}
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5">{item.subtitle}</div>
                            </td>
                            <td className="py-3 px-4 align-top text-xs text-slate-600">
                              <div className="font-medium text-slate-800">{item.deletedBy || 'System'}</div>
                              <div className="text-slate-500 mt-0.5">{formatDateTimeTh(item.deletedAt)}</div>
                            </td>
                            <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleRestore(item)}
                                  disabled={Boolean(busyKey)}
                                  className="px-3 py-1.5 min-h-[36px] text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
                                >
                                  {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                                  กู้คืน
                                </button>
                                {isAdmin && item.module !== 'record' ? (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmPurgeItem(item)}
                                    disabled={Boolean(busyKey)}
                                    className="px-3 py-1.5 min-h-[36px] text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
                                    title="ลบรายการถาวร (Admin เท่านั้น)"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    ลบถาวร
                                  </button>
                                ) : isAdmin && item.module === 'record' ? (
                                  <span
                                    className="px-2.5 py-1.5 text-[11px] font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-lg inline-flex items-center gap-1"
                                    title="พ.ร.บ. การบัญชี พ.ศ. 2543 ห้ามลบเอกสารทางการเงินและบัญชีถาวร"
                                  >
                                    <Lock className="w-3 h-3 text-slate-500" />
                                    สงวน 5 ปี
                                  </span>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {filteredTrash.length > PAGE_SIZE && (
                <div className="flex items-center justify-between text-xs text-slate-600 pt-2">
                  <span>แสดง {pagedTrash.length} จาก {filteredTrash.length} รายการ</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTrashPage((p) => Math.max(1, p - 1))}
                      disabled={trashPage === 1}
                      aria-label="หน้าก่อนหน้า"
                      className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="px-2">หน้า {trashPage} / {trashTotalPages}</span>
                    <button
                      type="button"
                      onClick={() => setTrashPage((p) => Math.min(trashTotalPages, p + 1))}
                      disabled={trashPage >= trashTotalPages}
                      aria-label="หน้าถัดไป"
                      className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={auditSearch}
                    onChange={(e) => { setAuditSearch(e.target.value); setAuditPage(1); }}
                    placeholder="ค้นหาชื่อผู้ทำรายการ, สรุปเหตุการณ์, รหัสเอกสาร..."
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
                <div className="relative">
                  <select
                    aria-label="กรองตามโมดูลใน Audit Log"
                    value={auditModuleFilter}
                    onChange={(e) => { setAuditModuleFilter(e.target.value); setAuditPage(1); }}
                    className="appearance-none pl-3 pr-8 py-2 min-h-[38px] text-sm border border-slate-200 rounded-xl bg-white text-slate-800 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  >
                    <option value="ALL">ทุกโมดูล</option>
                    <option value="record">record (เบิกจ่าย / GL)</option>
                    <option value="master_data">master_data</option>
                    <option value="todo">todo</option>
                    <option value="user">user</option>
                    <option value="system">system</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
                <div className="relative">
                  <select
                    aria-label="กรองตามประเภทการกระทำ"
                    value={auditActionFilter}
                    onChange={(e) => { setAuditActionFilter(e.target.value); setAuditPage(1); }}
                    className="appearance-none pl-3 pr-8 py-2 min-h-[38px] text-sm border border-slate-200 rounded-xl bg-white text-slate-800 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  >
                    <option value="ALL">ทุกการกระทำ</option>
                    <option value="CREATE">CREATE</option>
                    <option value="UPDATE">UPDATE</option>
                    <option value="ATOMIC_TX">ATOMIC_TX</option>
                    <option value="BATCH_UPSERT">BATCH_UPSERT</option>
                    <option value="SOFT_DELETE">SOFT_DELETE</option>
                    <option value="RESTORE">RESTORE</option>
                    <option value="PURGE">PURGE</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              {loading ? (
                <div className="py-16 flex flex-col items-center justify-center text-slate-500 gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-[#005aa9]" />
                  <span className="text-sm">กำลังดึงประวัติการแก้ไข...</span>
                </div>
              ) : pagedAudit.length === 0 ? (
                <div className="py-16 text-center text-slate-500 text-sm border border-dashed border-slate-200 rounded-2xl">
                  ยังไม่มีประวัติการแก้ไขในระบบ
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
                      <tr>
                        <th className="py-3 px-4 font-semibold">วันเวลา</th>
                        <th className="py-3 px-4 font-semibold">ผู้ดำเนินการ</th>
                        <th className="py-3 px-4 font-semibold">กิจกรรม</th>
                        <th className="py-3 px-4 font-semibold">รายละเอียด</th>
                        <th className="py-3 px-4 font-semibold text-right">Diff</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pagedAudit.map((log) => {
                        const isExpanded = expandedLogId === log.logId;
                        const badgeCls = ACTION_COLORS[log.action] || 'bg-slate-100 text-slate-700 border-slate-200';
                        return (
                          <React.Fragment key={log.logId}>
                            <tr className="hover:bg-slate-50/70">
                              <td className="py-3 px-4 align-top text-xs text-slate-500 whitespace-nowrap">
                                {formatDateTimeTh(log.timestamp)}
                              </td>
                              <td className="py-3 px-4 align-top">
                                <div className="font-semibold text-slate-900 text-xs">{log.actor}</div>
                                <div className="text-[11px] text-slate-500">{log.actorRole || '-'}</div>
                              </td>
                              <td className="py-3 px-4 align-top whitespace-nowrap">
                                <span className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded border ${badgeCls}`}>
                                  {log.action}
                                </span>
                                <div className="text-[11px] text-slate-500 mt-1">{log.module}</div>
                              </td>
                              <td className="py-3 px-4 align-top text-xs text-slate-800">
                                <p className="font-medium">{log.summary}</p>
                                <p className="text-[11px] text-slate-500 font-mono mt-0.5">{log.recordId}</p>
                              </td>
                              <td className="py-3 px-4 align-top text-right">
                                {(log.beforeJson || log.afterJson) && (
                                  <button
                                    type="button"
                                    onClick={() => setExpandedLogId(isExpanded ? null : log.logId)}
                                    className="px-2.5 py-1.5 min-h-[32px] text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
                                  >
                                    <FileText className="w-3.5 h-3.5" />
                                    {isExpanded ? 'ซ่อน' : 'Before/After'}
                                  </button>
                                )}
                              </td>
                            </tr>
                            {isExpanded && (
                              <tr className="bg-slate-50/90">
                                <td colSpan={5} className="p-4 border-t border-slate-200">
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                                    <div>
                                      <p className="font-semibold text-slate-600 mb-1">ก่อนแก้ไข (Before):</p>
                                      <pre className="p-2.5 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-700 overflow-x-auto max-h-48">
                                        {formatJsonPretty(log.beforeJson)}
                                      </pre>
                                    </div>
                                    <div>
                                      <p className="font-semibold text-slate-600 mb-1">หลังแก้ไข (After):</p>
                                      <pre className="p-2.5 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-700 overflow-x-auto max-h-48">
                                        {formatJsonPretty(log.afterJson)}
                                      </pre>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {filteredAudit.length > PAGE_SIZE && (
                <div className="flex items-center justify-between text-xs text-slate-600 pt-2">
                  <span>แสดง {pagedAudit.length} จาก {filteredAudit.length} รายการล่าสุด</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                      disabled={auditPage === 1}
                      aria-label="หน้าก่อนหน้า"
                      className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="px-2">หน้า {auditPage} / {auditTotalPages}</span>
                    <button
                      type="button"
                      onClick={() => setAuditPage((p) => Math.min(auditTotalPages, p + 1))}
                      disabled={auditPage >= auditTotalPages}
                      aria-label="หน้าถัดไป"
                      className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
