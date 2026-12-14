import React, { useState, useMemo, useEffect } from 'react';
import { 
  UserPlus, Shield, ShieldCheck, UserCheck, 
  Search, Edit3, Trash2, Power, CheckCircle2, 
  X, AlertCircle, Check, Clock, XCircle, ShieldAlert, RotateCcw, ChevronDown, Lock
} from 'lucide-react';
import { AppUser, UserRole, ViewTab } from '../types';
import { 
  getStoredUsers, 
  saveStoredUsers, 
  DEFAULT_ROLE_TABS,
  syncUsersFromWorkspace,
  syncAppUserUpsert,
  syncAppUserDelete,
  resetUsersToSingleAdmin,
  hashCredential
} from '../services/userService';

interface UserManagementViewProps {
  currentUser: AppUser | null;
  onUserListChange?: () => void;
  onSystemReset?: (options: { clearBusinessData: boolean; clearOtherUsers: boolean }) => Promise<{ success: boolean; message: string }>;
  businessDataCounts?: { transactions: number; disbursements: number; todoTasks: number };
}

const DEPARTMENTS_LIST = [
  'บัญชี / การเงิน',
  'ส่วนของผู้บริหาร'
];

interface TabInfo {
  id: ViewTab;
  name: string;
  department: string;
}

const ALL_SYSTEM_TABS: TabInfo[] = [
  // บัญชี / การเงิน
  { id: 'disbursements', name: 'ใบขอตั้งเบิก (DBM)', department: 'บัญชี / การเงิน' },
  { id: 'payment', name: 'บันทึกจ่ายเงิน & PV', department: 'บัญชี / การเงิน' },

  // ส่วนของผู้บริหาร
  { id: 'dashboard', name: 'แดชบอร์ดภาพรวม', department: 'ส่วนของผู้บริหาร' },
  { id: 'pending_approvals', name: 'อนุมัติ & กำหนดจ่าย (DBM)', department: 'ส่วนของผู้บริหาร' },
  { id: 'todoist', name: 'แผนรายจ่าย & รายรับ (ล่วงหน้า)', department: 'ส่วนของผู้บริหาร' },
  { id: 'transactions', name: 'สมุดรายรับ-รายจ่าย (GL)', department: 'ส่วนของผู้บริหาร' },
  { id: 'accounts', name: 'บัญชี & ชนสเตทเมนต์', department: 'ส่วนของผู้บริหาร' },
  { id: 'reports', name: 'งบการเงิน, โครงการ & ภาษี', department: 'ส่วนของผู้บริหาร' },

  // ตั้งค่าระบบ & ข้อมูล
  { id: 'master_data', name: 'ข้อมูลหลักองค์กร', department: 'ตั้งค่าระบบ & ข้อมูล' },
  { id: 'document_templates', name: 'แบบฟอร์มเอกสาร', department: 'ตั้งค่าระบบ & ข้อมูล' },
  { id: 'user_management', name: 'ผู้ใช้งาน & สิทธิ์ระบบ', department: 'ตั้งค่าระบบ & ข้อมูล' },
];

export function UserManagementView({
  currentUser,
  onUserListChange,
  onSystemReset,
  businessDataCounts
}: UserManagementViewProps) {
  const isAdmin = !currentUser || currentUser.role === 'admin';
  const [users, setUsers] = useState<AppUser[]>(() => getStoredUsers());
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'pending' | 'rejected'>('all');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [isApprovingPending, setIsApprovingPending] = useState(false);
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<AppUser | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Clean System Reset Modal State
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [resetBusinessData, setResetBusinessData] = useState(true);
  const [resetOtherUsers, setResetOtherUsers] = useState(true);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    username: '',
    roleTitle: '',
    department: '',
    email: '',
    role: '' as 'admin' | 'manager' | 'user' | '',
    pin: '',
    password: '',
    isActive: true,
    allowedTabs: [] as ViewTab[]
  });

  const [notification, setNotification] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3500);
  };

  useEffect(() => {
    let mounted = true;
    syncUsersFromWorkspace().then(synced => {
      if (mounted) setUsers(synced);
    });
    const handleUsersUpdated = () => {
      if (mounted) setUsers(getStoredUsers());
    };
    window.addEventListener('btc_users_updated', handleUsersUpdated);
    return () => {
      mounted = false;
      window.removeEventListener('btc_users_updated', handleUsersUpdated);
    };
  }, []);

  useEffect(() => {
    if (!isModalOpen && !deleteConfirmUser && !isResetModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deleteConfirmUser) {
        setDeleteConfirmUser(null);
      } else if (isResetModalOpen) {
        if (!isResetting) setIsResetModalOpen(false);
      } else if (isModalOpen) {
        setIsModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isModalOpen, deleteConfirmUser, isResetModalOpen, isResetting]);

  const handleOpenAddModal = () => {
    setEditingUser(null);
    setIsApprovingPending(false);
    setFormError(null);
    setFormData({
      name: '',
      username: '',
      roleTitle: '',
      department: '',
      email: '',
      role: '',
      pin: '',
      password: '',
      isActive: true,
      allowedTabs: []
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (user: AppUser, approveMode = false) => {
    const defaultTabsForRole = [...DEFAULT_ROLE_TABS[user.role]];
    const isPendingOrRejected = approveMode || user.approvalStatus === 'pending' || user.approvalStatus === 'rejected';
    setEditingUser(user);
    setIsApprovingPending(isPendingOrRejected);
    setFormError(null);
    setFormData({
      name: user.name,
      username: user.username,
      roleTitle: user.roleTitle,
      department: user.department,
      email: user.email || '',
      role: user.role,
      pin: '',
      password: '',
      isActive: isPendingOrRejected ? true : user.isActive,
      allowedTabs: user.allowedTabs && user.allowedTabs.length > 0 
        ? [...user.allowedTabs] 
        : defaultTabsForRole
    });
    setIsModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!formData.name.trim()) {
      setFormError('กรุณาระบุชื่อ-นามสกุล');
      return;
    }
    if (!formData.username.trim()) {
      setFormError('กรุณาระบุชื่อผู้ใช้งาน (Username)');
      return;
    }
    if (!formData.department.trim()) {
      setFormError('กรุณาเลือกแผนกที่สังกัด');
      return;
    }
    if (!formData.role) {
      setFormError('กรุณาเลือกระดับสิทธิ์หลัก (Role)');
      return;
    }

    const usernameLower = editingUser
      ? editingUser.username.trim().toLowerCase()
      : formData.username.trim().toLowerCase();

    const trimmedPin = formData.pin.trim();
    if (!editingUser && trimmedPin.length < 4) {
      setFormError('กรุณากำหนดรหัส PIN เข้าใช้งานอย่างน้อย 4 หลัก');
      return;
    }
    if (trimmedPin && trimmedPin.length < 4) {
      setFormError('รหัส PIN ต้องมีความยาวอย่างน้อย 4 หลัก');
      return;
    }

    if (editingUser) {
      if (editingUser.id === currentUser?.id && !formData.isActive) {
        setFormError('ไม่สามารถปิดการใช้งานบัญชีของตัวเองที่กำลังเข้าสู่ระบบอยู่ได้');
        return;
      }
      const activeAdminsCount = users.filter(
        u => u.role === 'admin' && u.isActive && u.approvalStatus !== 'rejected'
      ).length;
      const isEditingActiveAdmin =
        editingUser.role === 'admin' && editingUser.isActive && editingUser.approvalStatus !== 'rejected';
      if (isEditingActiveAdmin && activeAdminsCount <= 1 && (formData.role !== 'admin' || !formData.isActive)) {
        setFormError('ต้องมีผู้ดูแลระบบ (Admin) ที่เปิดใช้งานอย่างน้อย 1 คนเสมอ');
        return;
      }
    }
    
    // Check duplicate username
    const duplicate = users.find(u => 
      u.username.toLowerCase() === usernameLower && 
      (!editingUser || u.id !== editingUser.id)
    );
    if (duplicate) {
      setFormError(`ชื่อผู้ใช้งาน "${formData.username}" มีอยู่ในระบบแล้ว กรุณาใช้ชื่ออื่น`);
      return;
    }

    const nowIso = new Date().toISOString();
    const newPinHash = trimmedPin ? await hashCredential(trimmedPin) : undefined;
    const newPwdHash = formData.password.trim() ? await hashCredential(formData.password.trim()) : undefined;
    let updatedList: AppUser[];
    let savedRecord: AppUser;

    if (editingUser) {
      const wasPendingOrRejected = editingUser.approvalStatus === 'pending' || editingUser.approvalStatus === 'rejected';
      savedRecord = {
        ...editingUser,
        name: formData.name.trim(),
        username: usernameLower,
        roleTitle: formData.roleTitle.trim(),
        department: formData.department,
        email: formData.email.trim() || undefined,
        role: formData.role,
        pin: newPinHash || editingUser.pin,
        password: newPwdHash || editingUser.password,
        isActive: formData.isActive,
        approvalStatus: 'approved',
        approvedBy: wasPendingOrRejected ? (currentUser?.name || 'Admin') : (editingUser.approvedBy || currentUser?.name || 'Admin'),
        approvedAt: wasPendingOrRejected ? nowIso : (editingUser.approvedAt || nowIso),
        allowedTabs: formData.allowedTabs
      };
      updatedList = users.map(u => (u.id === editingUser.id ? savedRecord : u));
      showNotice(
        wasPendingOrRejected
          ? `อนุมัติและกำหนดสิทธิ์ให้ "${formData.name}" เรียบร้อยแล้ว`
          : `แก้ไขข้อมูลผู้ใช้งาน "${formData.name}" เรียบร้อยแล้ว`
      );
    } else {
      savedRecord = {
        id: `user-${Date.now()}`,
        name: formData.name.trim(),
        username: usernameLower,
        roleTitle: formData.roleTitle.trim(),
        department: formData.department,
        email: formData.email.trim() || undefined,
        role: formData.role,
        pin: newPinHash,
        password: newPwdHash,
        isActive: formData.isActive,
        approvalStatus: 'approved',
        approvedBy: currentUser?.name || 'Admin',
        approvedAt: nowIso,
        allowedTabs: formData.allowedTabs,
        createdAt: nowIso.split('T')[0]
      };
      updatedList = [savedRecord, ...users];
      showNotice(`เพิ่มผู้ใช้งานใหม่ "${formData.name}" เรียบร้อยแล้ว`);
    }

    setUsers(updatedList);
    saveStoredUsers(updatedList);
    syncAppUserUpsert(savedRecord);
    if (onUserListChange) onUserListChange();
    setIsModalOpen(false);
    setIsApprovingPending(false);
  };

  const handleRejectUser = (user: AppUser) => {
    const rejectedUser: AppUser = {
      ...user,
      isActive: false,
      approvalStatus: 'rejected',
      approvedBy: currentUser?.name || 'Admin',
      approvedAt: new Date().toISOString()
    };
    const updated = users.map(u => (u.id === user.id ? rejectedUser : u));
    setUsers(updated);
    saveStoredUsers(updated);
    syncAppUserUpsert(rejectedUser);
    if (onUserListChange) onUserListChange();
    showNotice(`ปฏิเสธคำขอลงทะเบียนของ "${user.name}" แล้ว`);
  };

  const handleToggleActive = (user: AppUser) => {
    if (currentUser && user.id === currentUser.id) {
      showNotice('ไม่สามารถปิดการใช้งานบัญชีที่คุณกำลังล็อกอินอยู่ในขณะนี้ได้');
      return;
    }

    if (user.approvalStatus === 'pending' || user.approvalStatus === 'rejected') {
      handleOpenEditModal(user, true);
      return;
    }

    const nextActive = !user.isActive;
    const updatedUser = { ...user, isActive: nextActive };
    const updated = users.map(u => (u.id === user.id ? updatedUser : u));
    setUsers(updated);
    saveStoredUsers(updated);
    syncAppUserUpsert(updatedUser);
    if (onUserListChange) onUserListChange();
    showNotice(nextActive ? `เปิดการใช้งาน "${user.name}" แล้ว` : `ปิดการใช้งาน "${user.name}" ชั่วคราวแล้ว`);
  };

  const handleDeleteUser = (user: AppUser) => {
    if (currentUser && user.id === currentUser.id) {
      showNotice('ไม่สามารถลบบัญชีที่คุณกำลังใช้งานอยู่ในขณะนี้ได้');
      return;
    }

    // Prevent deleting last admin
    const adminCount = users.filter(u => u.role === 'admin').length;
    if (user.role === 'admin' && adminCount <= 1) {
      showNotice('ไม่สามารถลบ Admin คนสุดท้ายของระบบได้ ต้องมีผู้ดูแลระบบอย่างน้อย 1 คน');
      return;
    }

    const updated = users.filter(u => u.id !== user.id);
    setUsers(updated);
    saveStoredUsers(updated);
    syncAppUserDelete(user.id);
    if (onUserListChange) onUserListChange();
    setDeleteConfirmUser(null);
    showNotice(`ลบผู้ใช้งาน "${user.name}" ออกจากระบบแล้ว`);
  };

  // Permission selection helpers in Form
  const handleRoleChangeInForm = (newRole: 'admin' | 'manager' | 'user') => {
    setFormData(prev => ({
      ...prev,
      role: newRole,
      allowedTabs: [...DEFAULT_ROLE_TABS[newRole]]
    }));
  };

  const toggleTabInForm = (tabId: ViewTab) => {
    setFormData(prev => {
      const exists = prev.allowedTabs.includes(tabId);
      return {
        ...prev,
        allowedTabs: exists 
          ? prev.allowedTabs.filter(t => t !== tabId)
          : [...prev.allowedTabs, tabId]
      };
    });
  };

  const handleSelectAllTabs = () => {
    setFormData(prev => ({
      ...prev,
      allowedTabs: ALL_SYSTEM_TABS.map(t => t.id)
    }));
  };

  const handleResetRoleTabs = () => {
    setFormData(prev => {
      if (!prev.role) return prev;
      return {
        ...prev,
        allowedTabs: [...DEFAULT_ROLE_TABS[prev.role]]
      };
    });
  };

  const pendingUsers = useMemo(
    () => users.filter(u => u.approvalStatus === 'pending'),
    [users]
  );

  // Metrics
  const stats = useMemo(() => {
    const total = users.length;
    const pending = users.filter(u => u.approvalStatus === 'pending').length;
    const rejected = users.filter(u => u.approvalStatus === 'rejected').length;
    const active = users.filter(u => u.isActive && (!u.approvalStatus || u.approvalStatus === 'approved')).length;
    const inactive = users.filter(u => !u.isActive && (!u.approvalStatus || u.approvalStatus === 'approved')).length;
    const admin = users.filter(u => u.role === 'admin').length;
    const manager = users.filter(u => u.role === 'manager').length;
    const userRoleCount = users.filter(u => u.role === 'user').length;
    return { total, pending, rejected, active, inactive, admin, manager, userRoleCount };
  }, [users]);

  // Filtered Users
  const filteredUsers = useMemo(() => {
    return users.filter(u => {
      // Search
      const q = searchQuery.trim().toLowerCase();
      if (q) {
        const matchesName = u.name.toLowerCase().includes(q);
        const matchesUsername = u.username.toLowerCase().includes(q);
        const matchesDept = u.department.toLowerCase().includes(q);
        const matchesRoleTitle = u.roleTitle.toLowerCase().includes(q);
        if (!matchesName && !matchesUsername && !matchesDept && !matchesRoleTitle) {
          return false;
        }
      }

      // Role filter
      if (roleFilter !== 'all' && u.role !== roleFilter) {
        return false;
      }

      // Status filter
      if (statusFilter === 'pending' && u.approvalStatus !== 'pending') return false;
      if (statusFilter === 'rejected' && u.approvalStatus !== 'rejected') return false;
      if (statusFilter === 'active' && (!u.isActive || u.approvalStatus === 'pending' || u.approvalStatus === 'rejected')) return false;
      if (statusFilter === 'inactive' && (u.isActive || u.approvalStatus === 'pending' || u.approvalStatus === 'rejected')) return false;

      return true;
    });
  }, [users, searchQuery, roleFilter, statusFilter]);

  const getRoleBadge = (role: AppUser['role']) => {
    switch (role) {
      case 'admin':
        return (
          <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-purple-100 text-purple-900 border border-purple-200 flex items-center gap-1 shrink-0">
            <Shield className="w-3 h-3 text-purple-700" />
            Admin (สิทธิ์สูงสุด)
          </span>
        );
      case 'manager':
        return (
          <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-blue-100 text-blue-900 border border-blue-200 flex items-center gap-1 shrink-0">
            <ShieldCheck className="w-3 h-3 text-blue-700" />
            Manager (ผู้จัดการ)
          </span>
        );
      case 'user':
      default:
        return (
          <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-200 flex items-center gap-1 shrink-0">
            <UserCheck className="w-3 h-3 text-emerald-700" />
            User (พนักงาน)
          </span>
        );
    }
  };

  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto my-14 p-8 bg-white border border-slate-200 rounded-2xl shadow-xs text-center space-y-3">
        <div className="w-12 h-12 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto text-rose-600">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h3 className="text-sm font-bold text-slate-900">สงวนสิทธิ์เฉพาะ Admin (สิทธิ์สูงสุด)</h3>
        <p className="text-xs text-slate-500 leading-relaxed">
          เฉพาะผู้ดูแลระบบระดับ <strong>Admin (สิทธิ์สูงสุด)</strong> เท่านั้นที่สามารถอนุมัติคำขอลงทะเบียนและกำหนดสิทธิ์ผู้ใช้งานได้
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      
      {/* Toast Notification */}
      {notification && (
        <div className="fixed bottom-6 right-6 z-50 bg-white text-slate-900 px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2 border border-emerald-200 ring-1 ring-emerald-100 text-xs font-bold animate-in fade-in slide-in-from-bottom-2 duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{notification}</span>
        </div>
      )}

      {/* Pending Registrations Queue (Admin Approval) */}
      {pendingUsers.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-amber-950">
                  คำขอลงทะเบียนรออนุมัติจาก Admin ({pendingUsers.length})
                </h3>
                <p className="text-[11px] text-amber-800">
                  ผู้ลงทะเบียนใหม่จะยังไม่สามารถเข้าสู่ระบบได้ จนกว่า Admin (สิทธิ์สูงสุด) จะกดอนุมัติและกำหนดสิทธิ์เมนู
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            {pendingUsers.map(pu => (
              <div
                key={pu.id}
                className="bg-white border border-amber-200/90 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-slate-900 truncate">{pu.name}</span>
                    <span className="text-[11px] font-mono text-slate-500">@{pu.username}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">
                      รออนุมัติ
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 truncate">
                    {pu.roleTitle} · {pu.department}{pu.email ? ` · ${pu.email}` : ''}
                  </div>
                  {pu.createdAt && (
                    <div className="text-[10px] text-slate-400">
                      ส่งคำขอเมื่อ: {pu.createdAt}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleOpenEditModal(pu, true)}
                    className="px-3 py-1.5 bg-[#005aa9] hover:bg-[#004887] text-white text-[11px] font-semibold rounded-lg flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>อนุมัติ & กำหนดสิทธิ์</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRejectUser(pu)}
                    className="px-2.5 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-semibold rounded-lg flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>ปฏิเสธ</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Compact Unified Control Card: Status Tabs, Actions, Role Filter & Search */}
      <div className="bg-white rounded-xl border border-slate-200/90 divide-y divide-slate-100">
        {/* Row 1: Status Tabs & Admin Actions */}
        <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
              }`}
            >
              ทั้งหมด
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('pending')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === 'pending'
                  ? 'bg-amber-600 text-white'
                  : stats.pending > 0
                  ? 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              รออนุมัติ
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('active')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === 'active'
                  ? 'bg-[#009540] text-white'
                  : 'bg-emerald-50 text-[#009540] hover:bg-emerald-100'
              }`}
            >
              ใช้งานอยู่
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('inactive')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === 'inactive'
                  ? 'bg-rose-600 text-white'
                  : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
              }`}
            >
              ปิดใช้งาน
            </button>

            {(stats.rejected > 0 || statusFilter === 'rejected') && (
              <button
                type="button"
                onClick={() => setStatusFilter('rejected')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  statusFilter === 'rejected'
                    ? 'bg-slate-800 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                }`}
              >
                ไม่อนุมัติ
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap text-xs">
            {currentUser?.role === 'admin' && (
              <button
                type="button"
                onClick={() => {
                  setResetBusinessData(true);
                  setResetOtherUsers(true);
                  setResetConfirmText('');
                  setResetError(null);
                  setIsResetModalOpen(true);
                }}
                className="px-2.5 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>ล้างข้อมูลตัวอย่าง &amp; เหลือ Admin 1 คน</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="px-3 py-1.5 bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>เพิ่มผู้ใช้งานใหม่</span>
            </button>
          </div>
        </div>

        {/* Row 2: Role Filter, Summary & Search */}
        <div className="px-3.5 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as any)}
                aria-label="กรองตามระดับสิทธิ์"
                className="appearance-none pl-2.5 pr-7 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
              >
                <option value="all">ทุกระดับสิทธิ์</option>
                <option value="admin">Admin</option>
                <option value="manager">Manager</option>
                <option value="user">User</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          <div className="relative w-full lg:w-72 shrink-0">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อ, username, ตำแหน่ง หรือแผนก..."
              aria-label="ค้นหาผู้ใช้งาน"
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 focus:border-[#005aa9] focus:bg-white transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="ล้างคำค้นหา"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 cursor-pointer"
                title="ล้างคำค้น"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                <th className="py-3 px-4">ผู้ใช้งาน (User Profile)</th>
                <th className="py-3 px-3">ตำแหน่ง & แผนก</th>
                <th className="py-3 px-3">ระดับสิทธิ์ (Role)</th>
                <th className="py-3 px-3 text-center">สิทธิ์เมนูที่เข้าได้</th>
                <th className="py-3 px-3 text-center">สถานะ</th>
                <th className="py-3 px-4 text-right">การจัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    ไม่พบผู้ใช้งานที่ตรงตามเงื่อนไขการค้นหา
                  </td>
                </tr>
              ) : (
                filteredUsers.map(user => {
                  const isCurrent = currentUser?.id === user.id;
                  const isPending = user.approvalStatus === 'pending';
                  const isRejected = user.approvalStatus === 'rejected';
                  const activeTabIds = new Set(ALL_SYSTEM_TABS.map(t => t.id));
                  const userTabs = isPending || isRejected
                    ? (user.allowedTabs || [])
                    : (user.allowedTabs && user.allowedTabs.length > 0
                        ? user.allowedTabs
                        : (DEFAULT_ROLE_TABS[user.role] || []));
                  const allowedTabsCount = userTabs.filter(t => activeTabIds.has(t)).length;

                  return (
                    <tr 
                      key={user.id}
                      className={`hover:bg-slate-50/80 transition-colors ${isPending ? 'bg-amber-50/40' : !user.isActive ? 'bg-slate-50/50 opacity-75' : ''}`}
                    >
                      {/* Name & Avatar */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className={`w-9 h-9 rounded-full font-bold flex items-center justify-center text-xs shrink-0 ${
                            isPending
                              ? 'bg-amber-100 text-amber-800'
                              : user.role === 'admin'
                                ? 'bg-purple-700 text-white'
                                : user.role === 'manager'
                                  ? 'bg-[#005aa9] text-white'
                                  : 'bg-slate-200 text-slate-800'
                          }`}>
                            {user.name.charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 flex items-center gap-1.5">
                              <span className="truncate">{user.name}</span>
                              {isCurrent && (
                                <span className="px-1.5 py-0.5 rounded text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-200 shrink-0">
                                  คุณกำลังใช้อยู่
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              @{user.username} {user.email && `• ${user.email}`}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Position & Department */}
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-800">{user.roleTitle}</div>
                        <div className="text-[11px] text-slate-500">{user.department}</div>
                      </td>

                      {/* Role */}
                      <td className="py-3 px-3">
                        {isPending ? (
                          <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-200 inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-amber-700" />
                            รอ Admin กำหนดสิทธิ์
                          </span>
                        ) : (
                          getRoleBadge(user.role)
                        )}
                      </td>

                      {/* Allowed Tabs */}
                      <td className="py-3 px-3 text-center">
                        {isPending || isRejected ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                            ยังไม่กำหนดสิทธิ์
                          </span>
                        ) : (
                          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold ${
                            allowedTabsCount >= 8
                              ? 'bg-purple-50 text-purple-700 border border-purple-200'
                              : allowedTabsCount >= 5
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}>
                            {allowedTabsCount} / {ALL_SYSTEM_TABS.length} เมนู
                          </span>
                        )}
                      </td>

                      {/* Active Status */}
                      <td className="py-3 px-3 text-center">
                        {isPending ? (
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(user, true)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-100 text-amber-900 hover:bg-amber-200 transition-colors cursor-pointer"
                            title="คลิกเพื่ออนุมัติและกำหนดสิทธิ์"
                          >
                            <Clock className="w-3 h-3 text-amber-700" />
                            <span>รออนุมัติจาก Admin</span>
                          </button>
                        ) : isRejected ? (
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(user, true)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-rose-100 text-rose-800 hover:bg-rose-200 transition-colors cursor-pointer"
                            title="คลิกเพื่อพิจารณาอนุมัติใหม่"
                          >
                            <XCircle className="w-3 h-3 text-rose-700" />
                            <span>ไม่อนุมัติ</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleToggleActive(user)}
                            disabled={isCurrent}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                              user.isActive
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                            } ${isCurrent ? 'cursor-not-allowed opacity-80' : ''}`}
                            title={isCurrent ? 'บัญชีปัจจุบัน' : 'คลิกเพื่อเปิด/ปิดการใช้งาน'}
                          >
                            <Power className={`w-3 h-3 ${user.isActive ? 'text-emerald-700' : 'text-slate-500'}`} />
                            <span>{user.isActive ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}</span>
                          </button>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {isPending && (
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(user, true)}
                              className="px-2.5 py-1 rounded-lg bg-[#005aa9] hover:bg-[#004887] text-white text-[11px] font-semibold cursor-pointer transition-colors"
                            >
                              อนุมัติ
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(user)}
                            aria-label={`แก้ไขผู้ใช้งาน ${user.name}`}
                            className="p-1.5 rounded-lg text-slate-600 hover:text-[#005aa9] hover:bg-blue-50 transition-colors cursor-pointer"
                            title="แก้ไขข้อมูล & สิทธิ์เมนู"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeleteConfirmUser(user)}
                            disabled={isCurrent}
                            aria-label={`ลบผู้ใช้งาน ${user.name}`}
                            className={`p-1.5 rounded-lg transition-colors ${
                              isCurrent 
                                ? 'text-slate-400 cursor-not-allowed opacity-60' 
                                : 'text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer'
                            }`}
                            title={isCurrent ? 'ไม่สามารถลบบัญชีตนเองได้' : 'ลบผู้ใช้งาน'}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ADD / EDIT USER MODAL */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-mgmt-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden motion-safe:animate-in fade-in zoom-in-95 duration-150">
            
            {/* Modal Header */}
            <div className="bg-slate-50 text-slate-900 border-b border-slate-200 px-5 py-3.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#005aa9] text-white flex items-center justify-center font-bold">
                  {editingUser ? <Edit3 className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                </div>
                <div>
                  <h3 id="user-mgmt-modal-title" className="text-sm font-bold text-slate-900">
                    {isApprovingPending && editingUser
                      ? `อนุมัติคำขอลงทะเบียน & กำหนดสิทธิ์: ${editingUser.name}`
                      : editingUser
                        ? `แก้ไขผู้ใช้งาน: ${editingUser.name}`
                        : 'เพิ่มผู้ใช้งานใหม่ในระบบ (Add New User)'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isApprovingPending
                      ? 'เลือกระดับสิทธิ์ (Role) แผนก และเมนูที่อนุญาตก่อนกดอนุมัติเปิดใช้งาน'
                      : 'กำหนดข้อมูลประจำตัว สิทธิ์บทบาท และเมนูที่อนุญาตให้เข้าถึง'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="ปิดหน้าต่าง"
                onClick={() => setIsModalOpen(false)}
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Form Body */}
            <form onSubmit={handleSaveUser} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 flex items-start gap-2 text-xs text-rose-700">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="font-medium">{formError}</span>
                </div>
              )}
              
              {/* Row 1: Name & Username */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    ชื่อ-นามสกุล *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="ระบุชื่อ-นามสกุลจริง"
                    className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#005aa9]"
                  />
                </div>

                <div>
                  <label className="flex items-center gap-1 font-bold text-slate-700 mb-1">
                    {editingUser && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
                    <span>ชื่อผู้ใช้งาน (Username สำหรับล็อกอิน) *</span>
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingUser)}
                    value={formData.username}
                    onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                    placeholder="ระบุชื่อผู้ใช้งานภาษาอังกฤษ (ตัวพิมพ์เล็ก)"
                    className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#005aa9] font-mono disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                  />
                  {editingUser && (
                    <span className="text-[11px] text-slate-500 mt-0.5 block">
                      ล็อก Username ถาวรหลังสร้างบัญชี เพื่อคงความต่อเนื่องของประวัติการทำงาน
                    </span>
                  )}
                </div>
              </div>

              {/* Row 2: Role Title & Department */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    ตำแหน่งงาน
                  </label>
                  <input
                    type="text"
                    value={formData.roleTitle}
                    onChange={(e) => setFormData({ ...formData, roleTitle: e.target.value })}
                    placeholder="เช่น เจ้าหน้าที่การเงิน, พนักงานบัญชี"
                    className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#005aa9]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    แผนกที่สังกัด *
                  </label>
                  <div className="relative">
                    <select
                      required
                      value={formData.department}
                      onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                      aria-label="แผนกที่สังกัด"
                      className="appearance-none w-full pl-3 pr-8 py-1.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#005aa9] cursor-pointer"
                    >
                      <option value="">-- เลือกแผนกที่สังกัด --</option>
                      {DEPARTMENTS_LIST.map(d => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </div>

              {/* Row 3: Email & PIN */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    อีเมล (Email)
                  </label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="name@company.com"
                    className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#005aa9]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {editingUser ? 'เปลี่ยนรหัส PIN ใหม่ (4-6 หลัก)' : 'รหัส PIN เข้าใช้งาน (4-6 หลัก) *'}
                  </label>
                  <input
                    type="password"
                    required={!editingUser}
                    maxLength={6}
                    value={formData.pin}
                    onChange={(e) => setFormData({ ...formData, pin: e.target.value })}
                    placeholder={editingUser ? 'เว้นว่างไว้หากใช้รหัสเดิม' : 'กำหนดรหัส PIN 4-6 หลัก'}
                    className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#005aa9] font-mono font-bold"
                  />
                </div>
              </div>

              {/* Role Selection */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <label className="block font-bold text-slate-800 text-xs">
                  ระดับสิทธิ์หลัก (Primary Role):
                </label>
                
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleRoleChangeInForm('admin')}
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                      formData.role === 'admin'
                        ? 'bg-purple-50 border-purple-500 ring-2 ring-purple-500/20'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="font-bold text-purple-900 flex items-center gap-1">
                      <Shield className="w-3.5 h-3.5" />
                      <span>Admin</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      เข้าถึงทุกเมนู 100% รวมทั้งจัดการผู้ใช้งาน
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRoleChangeInForm('manager')}
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                      formData.role === 'manager'
                        ? 'bg-blue-50 border-blue-500 ring-2 ring-blue-500/20'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="font-bold text-blue-900 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Manager</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      ดูแดชบอร์ด, อนุมัติเบิกจ่าย, ดูรายงาน P&L
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRoleChangeInForm('user')}
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                      formData.role === 'user'
                        ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/20'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="font-bold text-emerald-900 flex items-center gap-1">
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>User (Staff)</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      ทำใบขอเบิก DBM, ดูภาระผูกพัน (ซ่อนยอดบัญชี)
                    </div>
                  </button>
                </div>
              </div>

              {/* Granular Menu Permissions Matrix */}
              <div className="border border-slate-200 rounded-xl p-3 bg-white space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <label className="block font-bold text-slate-800 text-xs">
                      สิทธิ์การเข้าถึงรายเมนู (Granular Menu Permissions):
                    </label>
                    <span className="text-[11px] text-slate-500">
                      อนุญาตเข้าถึง {formData.allowedTabs.filter(t => ALL_SYSTEM_TABS.some(s => s.id === t)).length} จาก {ALL_SYSTEM_TABS.length} เมนู
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleSelectAllTabs}
                      className="px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                    >
                      เลือกทั้งหมด
                    </button>
                    <button
                      type="button"
                      onClick={handleResetRoleTabs}
                      className="px-2 py-0.5 rounded text-[11px] font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 cursor-pointer"
                    >
                      คืนค่าตาม Role
                    </button>
                  </div>
                </div>

                <div className="max-h-[210px] overflow-y-auto p-2 bg-slate-50/50 rounded-lg border border-slate-200 space-y-2.5">
                  {(['บัญชี / การเงิน', 'ส่วนของผู้บริหาร', 'ตั้งค่าระบบ & ข้อมูล'] as const).map(groupName => {
                    const groupTabs = ALL_SYSTEM_TABS.filter(t => t.department === groupName);
                    return (
                      <div key={groupName} className="space-y-1">
                        <div className="text-[11px] font-semibold text-slate-500 px-0.5">
                          {groupName}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {groupTabs.map(tab => {
                            const isChecked = formData.allowedTabs.includes(tab.id);
                            return (
                              <label
                                key={tab.id}
                                className={`flex items-center gap-2 p-1.5 rounded-lg border cursor-pointer select-none transition-colors ${
                                  isChecked
                                    ? 'bg-blue-50/80 border-blue-300 text-blue-900 font-semibold'
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleTabInForm(tab.id)}
                                  className="rounded text-[#005aa9] focus:ring-[#005aa9]"
                                />
                                <span className="truncate text-[11px]">{tab.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Active Toggle */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <div className="font-bold text-slate-800 text-xs">สถานะเปิดใช้งาน (Active)</div>
                  <div className="text-[11px] text-slate-500">
                    {editingUser && editingUser.id === currentUser?.id
                      ? 'ไม่สามารถปิดใช้งานบัญชีของตัวเองที่กำลังเข้าสู่ระบบอยู่ได้'
                      : 'หากปิดสวิตช์ ผู้ใช้นี้จะไม่สามารถล็อกอินเข้าสู่ระบบได้'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  disabled={Boolean(editingUser && editingUser.id === currentUser?.id)}
                  checked={formData.isActive}
                  onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                  className="w-5 h-5 rounded text-[#005aa9] focus:ring-[#005aa9] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                />
              </div>

              {/* Modal Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="min-h-[36px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="min-h-[36px] px-5 py-2 bg-[#005aa9] hover:bg-[#004887] text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-blue-900/20 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {isApprovingPending
                      ? 'ยืนยันอนุมัติและเปิดใช้งาน'
                      : editingUser
                        ? 'บันทึกการแก้ไข'
                        : 'บันทึกผู้ใช้งานใหม่'}
                  </span>
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteConfirmUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-delete-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4 motion-safe:animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 text-red-600">
              <div className="w-10 h-10 rounded-xl bg-red-100 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <h4 id="user-delete-modal-title" className="text-sm font-bold text-slate-900">ยืนยันการลบผู้ใช้งาน</h4>
                <p className="text-xs text-slate-500">การดำเนินการนี้ไม่สามารถเรียกคืนข้อมูลได้</p>
              </div>
            </div>

            <div className="p-3 bg-red-50/70 border border-red-200 rounded-xl text-xs text-red-800 space-y-1">
              <div>คุณกำลังจะลบผู้ใช้: <strong>{deleteConfirmUser.name}</strong> (@{deleteConfirmUser.username})</div>
              <div className="text-[11px] text-red-600">ตำแหน่ง: {deleteConfirmUser.roleTitle} • แผนก: {deleteConfirmUser.department}</div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmUser(null)}
                className="min-h-[36px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => handleDeleteUser(deleteConfirmUser)}
                className="min-h-[36px] px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-red-900/20 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>ยืนยันการลบ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CLEAN RESET TO SINGLE ADMIN MODAL */}
      {isResetModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-reset-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg p-5 space-y-4 motion-safe:animate-in fade-in zoom-in-95 duration-150 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 flex items-center justify-center shrink-0">
                  <RotateCcw className="w-5 h-5 text-rose-600" />
                </div>
                <div>
                  <h4 id="user-reset-modal-title" className="text-sm font-bold text-slate-900">ล้างข้อมูลตัวอย่าง & เหลือ Admin 1 คน</h4>
                  <p className="text-[11px] text-slate-500">
                    ดำเนินการได้เฉพาะ Admin (สิทธิ์สูงสุด) และไม่สามารถย้อนกลับได้
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="ปิดหน้าต่าง"
                onClick={() => setIsResetModalOpen(false)}
                className="w-9 h-9 inline-flex items-center justify-center text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {resetError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{resetError}</span>
              </div>
            )}

            <div className="space-y-2.5">
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={resetOtherUsers}
                  onChange={(e) => setResetOtherUsers(e.target.checked)}
                  className="mt-0.5 rounded text-rose-600 focus:ring-rose-500"
                />
                <div className="space-y-0.5">
                  <div className="font-bold text-slate-900">
                    ล้างผู้ใช้งาน (User Profile) อื่นทั้งหมด ({users.filter(u => u.id !== currentUser?.id).length} บัญชี)
                  </div>
                  <div className="text-[11px] text-slate-600">
                    คงเหลือเฉพาะบัญชี Admin ปัจจุบัน: <strong>{currentUser?.name}</strong> (@{currentUser?.username}) เพียง 1 คน
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={resetBusinessData}
                  onChange={(e) => setResetBusinessData(e.target.checked)}
                  className="mt-0.5 rounded text-rose-600 focus:ring-rose-500"
                />
                <div className="space-y-0.5">
                  <div className="font-bold text-slate-900">
                    ล้างข้อมูลตัวอย่าง/รายการในระบบทั้งหมด (รวมถึงแคชและฐานข้อมูล)
                  </div>
                  <div className="text-[11px] text-slate-600">
                    สมุดบัญชี GL ({businessDataCounts?.transactions ?? 0} รายการ) · ใบขอเบิก DBM ({businessDataCounts?.disbursements ?? 0} ใบ) · ภาระงาน ({businessDataCounts?.todoTasks ?? 0} งาน)
                  </div>
                </div>
              </label>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                พิมพ์คำว่า <span className="font-mono text-rose-600">RESET</span> เพื่อยืนยันการล้างข้อมูล
              </label>
              <input
                type="text"
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder="RESET"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-rose-500/30"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                disabled={isResetting}
                onClick={() => setIsResetModalOpen(false)}
                className="min-h-[36px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={isResetting || resetConfirmText.trim().toUpperCase() !== 'RESET' || (!resetBusinessData && !resetOtherUsers)}
                onClick={async () => {
                  setResetError(null);
                  setIsResetting(true);
                  try {
                    const res = onSystemReset
                      ? await onSystemReset({ clearBusinessData: resetBusinessData, clearOtherUsers: resetOtherUsers })
                      : currentUser
                        ? await resetUsersToSingleAdmin(currentUser).then(r => ({
                            success: r.success,
                            message: r.message || 'ล้างผู้ใช้งานเรียบร้อยแล้ว'
                          }))
                        : { success: false, message: 'ไม่พบข้อมูล Admin ปัจจุบัน' };

                    if (!res.success) {
                      setResetError(res.message);
                      return;
                    }
                    setUsers(getStoredUsers());
                    if (onUserListChange) onUserListChange();
                    setIsResetModalOpen(false);
                    showNotice(res.message);
                  } finally {
                    setIsResetting(false);
                  }
                }}
                className="min-h-[36px] px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isResetting ? 'กำลังล้างข้อมูล...' : 'ยืนยันล้างข้อมูลทั้งหมด'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
