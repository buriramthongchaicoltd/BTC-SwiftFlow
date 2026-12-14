import { useState, useEffect } from 'react';
import { AppUser, UserRole, ViewTab } from '../types';
import { btcFlowWorkspace, flowCache, isDemoModeSession, isWorkspaceReady } from './btcFlowWorkspaceService';

export interface StaffMember {
  id: string;
  name: string;
  roleTitle: string;
  department: string;
  email?: string;
  defaultRole: 'executive' | 'staff';
}

export const VALID_VIEW_TABS: ViewTab[] = [
  'dashboard',
  'pending_approvals',
  'disbursements',
  'payment',
  'transactions',
  'todoist',
  'document_templates',
  'master_data',
  'accounts',
  'tax_summary',
  'projects',
  'reports',
  'ai_analysis',
  'user_management'
];

export const DEFAULT_ROLE_TABS: Record<'admin' | 'manager' | 'user', ViewTab[]> = {
  admin: [
    'dashboard',
    'pending_approvals',
    'disbursements',
    'payment',
    'transactions',
    'todoist',
    'document_templates',
    'master_data',
    'accounts',
    'reports',
    'user_management'
  ],
  manager: [
    'dashboard',
    'pending_approvals',
    'disbursements',
    'payment',
    'transactions',
    'todoist',
    'document_templates',
    'master_data',
    'accounts',
    'reports'
  ],
  user: [
    'disbursements',
    'document_templates'
  ]
};

export const INITIAL_APP_USERS: AppUser[] = [];

export const BTC_STAFF_MEMBERS: StaffMember[] = [];

const USERS_STORAGE_KEY = 'btc_app_users_v2';
const CURRENT_USER_STORAGE_KEY = 'btc_current_user_v2';
const HASH_PREFIX = 'sha256$';

export const isHashedCredential = (val?: string): boolean =>
  Boolean(val && val.startsWith(HASH_PREFIX) && val.split('$').length === 3);

async function sha256Hex(input: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const bytes = new TextEncoder().encode(input);
    const digest = await window.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback when Web Crypto is unavailable
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function hashCredential(plain?: string): Promise<string | undefined> {
  const trimmed = (plain || '').trim();
  if (!trimmed) return undefined;
  if (isHashedCredential(trimmed)) return trimmed;
  const saltArr = new Uint8Array(8);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(saltArr);
  } else {
    for (let i = 0; i < saltArr.length; i++) saltArr[i] = Math.floor(Math.random() * 256);
  }
  const salt = Array.from(saltArr).map(b => b.toString(16).padStart(2, '0')).join('');
  const hash = await sha256Hex(`${salt}:${trimmed}`);
  return `${HASH_PREFIX}${salt}$${hash}`;
}

export async function verifyCredential(plain: string, stored?: string): Promise<boolean> {
  if (!stored) return false;
  const candidate = plain.trim();
  if (!candidate) return false;
  if (!isHashedCredential(stored)) {
    return stored === candidate;
  }
  const [, salt, expectedHash] = stored.split('$');
  if (!salt || !expectedHash) return false;
  const actualHash = await sha256Hex(`${salt}:${candidate}`);
  return actualHash === expectedHash;
}

export function stripUserCredentials(user: AppUser): AppUser {
  const { password: _pwd, pin: _pin, ...safe } = user;
  return safe as AppUser;
}

const normalizeDepartment = (dept: string, role: AppUser['role']): string => {
  if (dept === 'ส่วนของผู้บริหาร') return 'ส่วนของผู้บริหาร';
  if (dept === 'บัญชี / การเงิน' || dept === 'ฝ่ายการเงิน') return 'บัญชี / การเงิน';
  if (dept === 'ฝ่ายบัญชี & ผู้บริหาร') {
    return role === 'admin' ? 'ส่วนของผู้บริหาร' : 'บัญชี / การเงิน';
  }
  return 'บัญชี / การเงิน';
};

const sanitizeUsers = (users: AppUser[]): AppUser[] => {
  return users.map(u => {
    const approvalStatus = u.approvalStatus || 'approved';
    const filteredTabs = (u.allowedTabs || []).filter(t => VALID_VIEW_TABS.includes(t));
    const isApproved = approvalStatus === 'approved';
    return {
      ...u,
      approvalStatus,
      isActive: isApproved ? u.isActive : false,
      department: normalizeDepartment(u.department, u.role),
      allowedTabs: isApproved
        ? (filteredTabs.length > 0 ? filteredTabs : [...DEFAULT_ROLE_TABS[u.role]])
        : filteredTabs
    };
  });
};

let demoUsersMemory: AppUser[] = [];
let demoCurrentUserMemory: AppUser | null = null;

export const resetUserServiceRuntime = (): void => {
  demoUsersMemory = [];
  demoCurrentUserMemory = null;
  if (typeof window !== 'undefined') {
    localStorage.removeItem(USERS_STORAGE_KEY);
    localStorage.removeItem(CURRENT_USER_STORAGE_KEY);
    localStorage.removeItem('btc_active_user_name');
    localStorage.removeItem('btc_user_role');
    window.dispatchEvent(new CustomEvent('btc_users_updated', { detail: [] }));
    window.dispatchEvent(new CustomEvent('btc_user_logout'));
  }
};

export const getStoredUsers = (): AppUser[] => {
  if (isDemoModeSession()) {
    return demoUsersMemory;
  }
  if (typeof window === 'undefined') return [];
  try {
    if (localStorage.getItem('btc_manual_logout_v1')) {
      localStorage.removeItem('btc_manual_logout_v1');
    }
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const filtered = parsed.filter((u: AppUser) => u?.id !== 'admin-btc-primary');
      const sanitized = sanitizeUsers(filtered);
      if (filtered.length !== parsed.length) {
        localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(sanitized));
      }
      return sanitized;
    }
    return [];
  } catch (err) {
    console.error('Failed to parse stored users:', err);
    return [];
  }
};

export const saveStoredUsers = (users: AppUser[]): void => {
  if (typeof window === 'undefined') return;
  try {
    if (isDemoModeSession()) {
      demoUsersMemory = sanitizeUsers(users);
      window.dispatchEvent(new CustomEvent('btc_users_updated', { detail: demoUsersMemory }));
      return;
    }
    void flowCache.setCollection('app_users', users);
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
    window.dispatchEvent(new CustomEvent('btc_users_updated', { detail: users }));
  } catch (err) {
    console.error('Failed to save users:', err);
  }
};

export const hydrateUsersFromIndexedDb = async (): Promise<AppUser[]> => {
  if (typeof window === 'undefined') return [];
  if (isDemoModeSession()) return demoUsersMemory;
  try {
    const cached = await flowCache.getCollection<AppUser[]>('app_users');
    if (Array.isArray(cached) && cached.length > 0) {
      const sanitized = sanitizeUsers(cached.filter((u) => u?.id !== 'admin-btc-primary'));
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(sanitized));
      window.dispatchEvent(new CustomEvent('btc_users_updated', { detail: sanitized }));
      return sanitized;
    }
    const existing = getStoredUsers();
    if (existing.length > 0) {
      void flowCache.setCollection('app_users', existing);
    }
    return existing;
  } catch (err) {
    console.error('Failed to hydrate users from IndexedDB:', err);
    return getStoredUsers();
  }
};

export const syncAppUserUpsert = (user: AppUser): void => {
  void btcFlowWorkspace.upsertAppUser(user).catch(console.error);
};

export const syncAppUserDelete = (id: string): void => {
  void btcFlowWorkspace.deleteAppUser(id).catch(console.error);
};

export const syncUsersFromWorkspace = async (): Promise<AppUser[]> => {
  const localUsers = getStoredUsers();
  if (!(await isWorkspaceReady())) {
    return localUsers;
  }
  try {
    const remoteUsers = await btcFlowWorkspace.fetchAppUsers();
    if (!remoteUsers) {
      return localUsers;
    }

    const sanitizedRemote = sanitizeUsers(remoteUsers);
    if (JSON.stringify(sanitizedRemote) !== JSON.stringify(localUsers)) {
      saveStoredUsers(sanitizedRemote);
    }
    return sanitizedRemote;
  } catch {
    return localUsers;
  }
};

export const registerInitialAdmin = async (data: {
  name: string;
  username: string;
  pin: string;
  password?: string;
  roleTitle?: string;
  email?: string;
}): Promise<{ success: boolean; user?: AppUser; message?: string }> => {
  const existing = getStoredUsers();
  if (existing.length > 0) {
    return { success: false, message: 'มีบัญชีผู้ใช้งานในระบบอยู่แล้ว' };
  }

  const cleanName = data.name.trim();
  const cleanUsername = data.username.trim().toLowerCase();
  const cleanPin = data.pin.trim();
  const cleanPassword = data.password?.trim() || undefined;

  if (!cleanName || !cleanUsername) {
    return { success: false, message: 'กรุณาระบุชื่อ-นามสกุล และชื่อผู้ใช้งาน (Username)' };
  }
  if (!cleanPin && !cleanPassword) {
    return { success: false, message: 'กรุณากำหนดรหัส PIN หรือรหัสผ่านสำหรับผู้ดูแลระบบ' };
  }

  const nowIso = new Date().toISOString();
  const [hashedPassword, hashedPin] = await Promise.all([
    hashCredential(cleanPassword),
    hashCredential(cleanPin)
  ]);

  const newAdmin: AppUser = {
    id: `admin-${Date.now()}`,
    username: cleanUsername,
    name: cleanName,
    roleTitle: data.roleTitle?.trim() || 'ผู้ดูแลระบบ',
    department: 'ส่วนของผู้บริหาร',
    email: data.email?.trim() || undefined,
    role: 'admin',
    password: hashedPassword,
    pin: hashedPin,
    isActive: true,
    approvalStatus: 'approved',
    approvedBy: 'System (Initial Setup)',
    approvedAt: nowIso,
    allowedTabs: [...DEFAULT_ROLE_TABS.admin],
    createdAt: nowIso.split('T')[0],
    lastLoginAt: nowIso
  };

  saveStoredUsers([newAdmin]);
  syncAppUserUpsert(newAdmin);
  setCurrentUser(newAdmin);
  return { success: true, user: stripUserCredentials(newAdmin) };
};

export const registerUserRequest = async (data: {
  name: string;
  username: string;
  password: string;
  roleTitle?: string;
  department?: string;
  email?: string;
}): Promise<{ success: boolean; user?: AppUser; isFirstAdmin?: boolean; message?: string }> => {
  const existing = await syncUsersFromWorkspace();

  const cleanName = data.name.trim();
  const cleanUsername = data.username.trim().toLowerCase();
  const cleanPassword = data.password.trim();

  if (!cleanName || !cleanUsername) {
    return { success: false, message: 'กรุณาระบุชื่อ-นามสกุล และชื่อผู้ใช้งาน (Username)' };
  }
  if (!/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
    return { success: false, message: 'Username ต้องเป็นภาษาอังกฤษ ตัวเลข หรือ . _ - ความยาว 3-32 ตัวอักษร' };
  }
  if (cleanPassword.length < 4) {
    return { success: false, message: 'รหัสผ่านหรือ PIN ต้องมีความยาวอย่างน้อย 4 ตัวอักษร' };
  }

  const duplicate = existing.find(u => u.username.toLowerCase() === cleanUsername);
  if (duplicate) {
    return { success: false, message: `ชื่อผู้ใช้งาน "${cleanUsername}" มีอยู่ในระบบแล้ว` };
  }

  const nowIso = new Date().toISOString();
  const hashedPassword = await hashCredential(cleanPassword);
  const hashedPin = /^\d{4,6}$/.test(cleanPassword) ? await hashCredential(cleanPassword) : undefined;

  // First user ever in the system becomes initial Admin automatically
  if (existing.length === 0) {
    const firstAdmin: AppUser = {
      id: `admin-${Date.now()}`,
      username: cleanUsername,
      name: cleanName,
      roleTitle: data.roleTitle?.trim() || 'ผู้ดูแลระบบสูงสุด',
      department: 'ส่วนของผู้บริหาร',
      email: data.email?.trim() || undefined,
      role: 'admin',
      password: hashedPassword,
      pin: hashedPin,
      isActive: true,
      approvalStatus: 'approved',
      approvedBy: 'System (Initial Admin)',
      approvedAt: nowIso,
      allowedTabs: [...DEFAULT_ROLE_TABS.admin],
      createdAt: nowIso.split('T')[0],
      lastLoginAt: nowIso
    };
    saveStoredUsers([firstAdmin]);
    if (await isWorkspaceReady()) {
      await btcFlowWorkspace.upsertAppUser(firstAdmin).catch(console.error);
    }
    setCurrentUser(firstAdmin);
    return { success: true, user: stripUserCredentials(firstAdmin), isFirstAdmin: true };
  }

  // Subsequent registrations require Admin approval & role/permission assignment
  const pendingUser: AppUser = {
    id: `user-${Date.now()}`,
    username: cleanUsername,
    name: cleanName,
    roleTitle: data.roleTitle?.trim() || 'พนักงาน',
    department: normalizeDepartment(data.department || 'บัญชี / การเงิน', 'user'),
    email: data.email?.trim() || undefined,
    role: 'user',
    password: hashedPassword,
    pin: hashedPin,
    isActive: false,
    approvalStatus: 'pending',
    allowedTabs: [],
    createdAt: nowIso.split('T')[0]
  };

  const nextUsers = [pendingUser, ...existing];
  saveStoredUsers(nextUsers);
  if (await isWorkspaceReady()) {
    await btcFlowWorkspace.upsertAppUser(pendingUser).catch(console.error);
  }

  return { success: true, user: stripUserCredentials(pendingUser), isFirstAdmin: false };
};

export const resetUsersToSingleAdmin = async (
  adminUser: AppUser
): Promise<{ success: boolean; user?: AppUser; message?: string }> => {
  if (!adminUser || adminUser.role !== 'admin') {
    return { success: false, message: 'ต้องใช้บัญชี Admin (สิทธิ์สูงสุด) ในการล้างรายชื่อผู้ใช้งาน' };
  }

  const nowIso = new Date().toISOString();
  const cleanAdmin: AppUser = {
    ...adminUser,
    role: 'admin',
    department: 'ส่วนของผู้บริหาร',
    isActive: true,
    approvalStatus: 'approved',
    approvedBy: adminUser.approvedBy || adminUser.name,
    approvedAt: adminUser.approvedAt || nowIso,
    allowedTabs: [...DEFAULT_ROLE_TABS.admin]
  };

  if (typeof window !== 'undefined') {
    localStorage.removeItem('btc_app_users');
    localStorage.removeItem('btc_app_users_v1');
    localStorage.removeItem('btc_current_user');
    localStorage.removeItem('btc_active_user_name');
  }

  saveStoredUsers([cleanAdmin]);
  setCurrentUser(cleanAdmin);

  if (!(await isWorkspaceReady())) {
    return { success: true, user: cleanAdmin };
  }

  const wsRes = await btcFlowWorkspace.keepOnlySingleAdmin(cleanAdmin);
  if (!wsRes.success) {
    return {
      success: false,
      user: cleanAdmin,
      message: wsRes.error || 'ไม่สามารถล้างข้อมูลผู้ใช้ในเครื่องได้'
    };
  }

  return { success: true, user: cleanAdmin };
};

export const getCurrentUser = (): AppUser | null => {
  if (isDemoModeSession()) {
    return demoCurrentUserMemory ? stripUserCredentials(demoCurrentUserMemory) : null;
  }
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CURRENT_USER_STORAGE_KEY);
    if (raw) {
      const parsed: AppUser = JSON.parse(raw);
      // Verify user is still valid, approved and active in stored users
      const allUsers = getStoredUsers();
      const matched = allUsers.find(
        u => u.id === parsed.id || u.username.trim().toLowerCase() === (parsed.username || '').trim().toLowerCase()
      );
      if (matched && matched.isActive && (!matched.approvalStatus || matched.approvalStatus === 'approved')) {
        return stripUserCredentials(matched);
      }
      localStorage.removeItem(CURRENT_USER_STORAGE_KEY);
    }

    // Check if legacy user name is set
    const legacyName = localStorage.getItem('btc_active_user_name');
    if (legacyName) {
      const allUsers = getStoredUsers();
      const matched = allUsers.find(
        u => u.name === legacyName && u.isActive && (!u.approvalStatus || u.approvalStatus === 'approved')
      );
      if (matched) {
        setCurrentUser(matched);
        return stripUserCredentials(matched);
      }
      localStorage.removeItem('btc_active_user_name');
    }

    return null;
  } catch (err) {
    console.error('Failed to parse current user:', err);
    return null;
  }
};

export const setCurrentUser = (user: AppUser | null): void => {
  if (typeof window === 'undefined') return;
  if (isDemoModeSession()) {
    demoCurrentUserMemory = user ? stripUserCredentials(user) : null;
    if (demoCurrentUserMemory) {
      window.dispatchEvent(new CustomEvent('btc_user_changed', {
        detail: { name: demoCurrentUserMemory.name, role: demoCurrentUserMemory.role, user: demoCurrentUserMemory }
      }));
    } else {
      window.dispatchEvent(new CustomEvent('btc_user_logout'));
    }
    return;
  }
  try {
    if (user) {
      const safeUser = stripUserCredentials(user);
      localStorage.setItem(CURRENT_USER_STORAGE_KEY, JSON.stringify(safeUser));
      localStorage.setItem('btc_active_user_name', safeUser.name);
      localStorage.setItem('btc_user_role', safeUser.role === 'admin' ? 'admin' : safeUser.role === 'manager' ? 'manager' : 'user');
      window.dispatchEvent(new CustomEvent('btc_user_changed', { 
        detail: { name: safeUser.name, role: safeUser.role, user: safeUser } 
      }));
    } else {
      localStorage.removeItem(CURRENT_USER_STORAGE_KEY);
      localStorage.removeItem('btc_active_user_name');
      window.dispatchEvent(new CustomEvent('btc_user_logout'));
    }
  } catch (err) {
    console.error('Failed to set current user:', err);
  }
};

export const authenticateUser = async (
  usernameOrId: string, 
  credential?: string
): Promise<{ success: boolean; user?: AppUser; message?: string }> => {
  const allUsers = getStoredUsers();
  if (allUsers.length === 0) {
    return {
      success: false,
      message: 'ยังไม่มีบัญชีผู้ใช้งานในระบบ กรุณาลงทะเบียนสร้างผู้ดูแลระบบ (Admin) คนแรกในแท็บ "ลงทะเบียน"'
    };
  }

  const trimmed = usernameOrId.trim().toLowerCase();

  const user = allUsers.find(u => 
    u.username.trim().toLowerCase() === trimmed || 
    Boolean(u.email && u.email.trim().toLowerCase() === trimmed) ||
    u.id === usernameOrId.trim()
  );

  if (!user) {
    return {
      success: false,
      message: 'ไม่พบชื่อผู้ใช้งานหรืออีเมลนี้ในระบบ'
    };
  }

  if (user.approvalStatus === 'pending') {
    return {
      success: false,
      message: 'บัญชีนี้กำลังรอ Admin (สิทธิ์สูงสุด) อนุมัติและกำหนดสิทธิ์ก่อนเข้าใช้งาน'
    };
  }

  if (user.approvalStatus === 'rejected') {
    return {
      success: false,
      message: 'คำขอลงทะเบียนนี้ไม่ได้รับการอนุมัติจากผู้ดูแลระบบ'
    };
  }

  if (!user.isActive) {
    return { success: false, message: 'บัญชีผู้ใช้นี้ถูกระงับ/ปิดการใช้งาน กรุณาติดต่อผู้ดูแลระบบ' };
  }

  // Verify PIN or password (supports both salted SHA-256 and seamless upgrade of legacy plaintext)
  const hasStoredCredential = Boolean(user.pin || user.password);
  let upgradedPassword = user.password;
  let upgradedPin = user.pin;
  if (hasStoredCredential || credential !== undefined) {
    const credTrimmed = (credential ?? '').trim();
    const [pinMatch, pwdMatch] = await Promise.all([
      verifyCredential(credTrimmed, user.pin),
      verifyCredential(credTrimmed, user.password)
    ]);

    if (!pinMatch && !pwdMatch) {
      return { success: false, message: 'รหัสผ่านหรือ PIN ไม่ถูกต้อง' };
    }

    if (user.password && !isHashedCredential(user.password)) {
      upgradedPassword = await hashCredential(user.password);
    }
    if (user.pin && !isHashedCredential(user.pin)) {
      upgradedPin = await hashCredential(user.pin);
    }
  }

  // Update last login and transparently upgrade any legacy plaintext credential
  const updatedUser: AppUser = {
    ...user,
    password: upgradedPassword,
    pin: upgradedPin,
    lastLoginAt: new Date().toISOString()
  };
  const updatedUsers = allUsers.map(u => 
    u.id === user.id ? updatedUser : u
  );
  saveStoredUsers(updatedUsers);
  syncAppUserUpsert(updatedUser);
  setCurrentUser(updatedUser);

  return { success: true, user: stripUserCredentials(updatedUser) };
};

export const logoutUser = (): void => {
  setCurrentUser(null);
};

export const hasTabPermission = (user: AppUser | null | undefined, tab: ViewTab): boolean => {
  if (!user) return false;
  if (!user.isActive) return false;
  if (user.approvalStatus === 'pending' || user.approvalStatus === 'rejected') return false;

  // Admin has access to everything
  if (user.role === 'admin') return true;

  // Custom allowedTabs override if present
  if (user.allowedTabs && user.allowedTabs.length > 0) {
    return user.allowedTabs.includes(tab);
  }

  // Default role tab permissions
  const roleTabs = DEFAULT_ROLE_TABS[user.role] || DEFAULT_ROLE_TABS.user;
  return roleTabs.includes(tab);
};

export const updateCurrentUserSignature = async (
  userId: string,
  signatureUrl?: string
): Promise<{ success: boolean; user?: AppUser; message?: string }> => {
  try {
    if (!userId) {
      return { success: false, message: 'ไม่พบรหัสผู้ใช้งานสำหรับบันทึกลายเซ็น' };
    }

    const users = getStoredUsers();
    const target = users.find(u => u.id === userId);
    if (!target) {
      return { success: false, message: 'ไม่พบบัญชีผู้ใช้งานในระบบ' };
    }

    const cleanSignature = signatureUrl?.trim() || undefined;
    const nowIso = new Date().toISOString();

    const updatedUser: AppUser = {
      ...target,
      signatureUrl: cleanSignature,
      signatureUpdatedAt: cleanSignature ? nowIso : undefined
    };

    const nextUsers = users.map(u => (u.id === userId ? updatedUser : u));
    saveStoredUsers(nextUsers);

    const active = getCurrentUser();
    if (active && active.id === userId) {
      setCurrentUser(updatedUser);
    }

    if (await isWorkspaceReady()) {
      await btcFlowWorkspace.upsertAppUser(updatedUser).catch(console.error);
    }

    return { success: true, user: updatedUser };
  } catch (err: any) {
    console.error('updateCurrentUserSignature error:', err);
    return {
      success: false,
      message: err?.message || 'เกิดข้อผิดพลาดในการบันทึกลายเซ็นอิเล็กทรอนิกส์'
    };
  }
};

export const getActiveUserName = (): string => {
  if (typeof window === 'undefined') return '';

  const current = getCurrentUser();
  if (current) return current.name;

  // Fallback to legacy stored name
  const saved = localStorage.getItem('btc_active_user_name');
  if (saved && saved.trim()) return saved.trim();

  return '';
};

export const setActiveUserName = (name: string, role?: string): void => {
  const trimmed = name.trim();
  if (!trimmed) return;
  
  if (typeof window !== 'undefined') {
    const allUsers = getStoredUsers();
    const matched = allUsers.find(u => u.name === trimmed);
    if (matched) {
      setCurrentUser(matched);
      return;
    }

    localStorage.setItem('btc_active_user_name', trimmed);
    if (role) {
      localStorage.setItem('btc_user_role', role);
    }
    window.dispatchEvent(new CustomEvent('btc_user_changed', { 
      detail: { name: trimmed, role } 
    }));
  }
};

/**
 * Custom React Hook to consume and observe active user state across any component
 */
export function useActiveUser() {
  const [currentUser, setCurrentUserState] = useState<AppUser | null>(() => getCurrentUser());
  const [activeUserName, setActiveUserNameState] = useState<string>(() => getActiveUserName());

  useEffect(() => {
    const handleUpdate = () => {
      const user = getCurrentUser();
      setCurrentUserState(user);
      setActiveUserNameState(user ? user.name : getActiveUserName());
    };

    const handleLogout = () => {
      setCurrentUserState(null);
      setActiveUserNameState('');
    };

    window.addEventListener('btc_user_changed', handleUpdate);
    window.addEventListener('btc_users_updated', handleUpdate);
    window.addEventListener('btc_user_logout', handleLogout);
    window.addEventListener('storage', handleUpdate);

    return () => {
      window.removeEventListener('btc_user_changed', handleUpdate);
      window.removeEventListener('btc_users_updated', handleUpdate);
      window.removeEventListener('btc_user_logout', handleLogout);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  const changeActiveUser = (name: string, role?: string) => {
    setActiveUserName(name, role);
    const user = getCurrentUser();
    setCurrentUserState(user);
    setActiveUserNameState(name);
  };

  return {
    currentUser,
    activeUserName,
    userRole: (currentUser?.role || (localStorage.getItem('btc_user_role') as UserRole) || 'manager'),
    setActiveUser: changeActiveUser,
    logout: logoutUser,
    hasPermission: (tab: ViewTab) => hasTabPermission(currentUser, tab),
    staffList: getStoredUsers()
  };
}
