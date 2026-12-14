import React, { useState, useEffect } from 'react';
import {
  ShieldCheck, Lock, User, KeyRound,
  ArrowRight, CheckCircle2, AlertCircle, Eye, EyeOff,
  UserCheck, UserPlus, Clock, PlayCircle
} from 'lucide-react';
import { BTCLogo } from './BTCLogo';
import { AppUser } from '../types';
import {
  getStoredUsers,
  authenticateUser,
  registerUserRequest
} from '../services/userService';
import { useMasterData } from '../services/masterDataService';

interface LoginViewProps {
  onLoginSuccess: (user: AppUser) => void;
  onEnterDemoMode?: () => void;
}

export function LoginView({
  onLoginSuccess,
  onEnterDemoMode
}: LoginViewProps) {
  const masterData = useMasterData();
  const primaryCompany =
    masterData.companies.find(c => c.isPrimary && c.isActive) ||
    masterData.companies[0];

  const [usersCount, setUsersCount] = useState<number>(() => getStoredUsers().length);
  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');

  // Login State
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Register State
  const [regName, setRegName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regRoleTitle, setRegRoleTitle] = useState('');
  const [regDepartment, setRegDepartment] = useState<'บัญชี / การเงิน' | 'ส่วนของผู้บริหาร' | ''>('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Status
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [registerSuccessUser, setRegisterSuccessUser] = useState<AppUser | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    setUsersCount(getStoredUsers().length);
  }, []);

  const handleFormLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) {
      setErrorMessage('กรุณาระบุชื่อผู้ใช้งาน (Username) หรืออีเมล');
      return;
    }

    setErrorMessage(null);
    setIsLoading(true);

    try {
      setUsersCount(getStoredUsers().length);
      const res = await authenticateUser(username.trim(), password.trim() || undefined);
      if (res.success && res.user) {
        onLoginSuccess(res.user);
      } else {
        setErrorMessage(res.message || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'เกิดข้อผิดพลาดระหว่างตรวจสอบสิทธิ์เข้าสู่ระบบ');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setRegisterSuccessUser(null);

    if (regPassword.trim().length < 4) {
      setErrorMessage('รหัสผ่านหรือ PIN ต้องมีความยาวอย่างน้อย 4 ตัวอักษร');
      return;
    }
    if (regPassword.trim() !== regConfirmPassword.trim()) {
      setErrorMessage('รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน');
      return;
    }

    const effectiveDepartment = usersCount === 0 ? 'ส่วนของผู้บริหาร' : regDepartment;
    if (!effectiveDepartment) {
      setErrorMessage('กรุณาเลือกแผนก / ส่วนงาน');
      return;
    }

    setIsLoading(true);
    try {
      const res = await registerUserRequest({
        name: regName,
        username: regUsername,
        password: regPassword,
        roleTitle: regRoleTitle,
        department: effectiveDepartment,
        email: regEmail
      });

      if (!res.success || !res.user) {
        setErrorMessage(res.message || 'ไม่สามารถส่งคำขอลงทะเบียนได้');
        return;
      }

      setUsersCount(getStoredUsers().length);

      if (res.isFirstAdmin) {
        onLoginSuccess(res.user);
        return;
      }

      setRegisterSuccessUser(res.user);
      setRegName('');
      setRegUsername('');
      setRegRoleTitle('');
      setRegDepartment('');
      setRegEmail('');
      setRegPassword('');
      setRegConfirmPassword('');
    } catch (err: any) {
      setErrorMessage(err?.message || 'เกิดข้อผิดพลาดระหว่างลงทะเบียนผู้ใช้งาน');
    } finally {
      setIsLoading(false);
    }
  };

  const switchTab = (tab: 'login' | 'register') => {
    setActiveTab(tab);
    setErrorMessage(null);
    setRegisterSuccessUser(null);
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col items-center justify-center p-4 sm:p-6 text-slate-800">
      {/* Container Box */}
      <div className="w-full max-w-4xl bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden flex flex-col md:flex-row">
        {/* Left / Top Side: Clean Corporate Identity Panel */}
        <div className="md:w-5/12 bg-slate-50 p-6 sm:p-8 text-slate-900 flex flex-col justify-between border-b md:border-b-0 md:border-r border-slate-200">
          <div className="space-y-5">
            <div className="inline-flex items-center gap-3">
              <BTCLogo size="md" showText={false} />
              <div>
                <span className="text-xs font-semibold tracking-wider uppercase text-[#005aa9] block">
                  BTC ENTERPRISE
                </span>
                <span className="text-[11px] text-slate-500 block">
                  ระบบการเงิน บัญชี & ผู้บริหาร
                </span>
              </div>
            </div>

            <div className="space-y-1.5 pt-2">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 leading-tight tracking-tight">
                {activeTab === 'login' ? 'เข้าสู่ระบบผู้ใช้งาน' : 'ลงทะเบียนขอเข้าใช้งาน'}
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                {primaryCompany?.name || 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด'}
              </p>
            </div>
          </div>

          {/* Middle: Feature Highlights */}
          <div className="my-6 space-y-3 text-xs text-slate-700">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#009540] shrink-0 mt-0.5" />
              <div>
                <span className="font-medium text-slate-900 block">สิทธิ์การใช้งาน 3 ระดับ</span>
                <span className="text-[11px] text-slate-500">Admin, Manager, User กำหนดสิทธิ์แยกชัดเจน</span>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#005aa9] shrink-0 mt-0.5" />
              <div>
                <span className="font-medium text-slate-900 block">อนุมัติสิทธิ์โดย Admin สูงสุด</span>
                <span className="text-[11px] text-slate-500">บัญชีที่ลงทะเบียนใหม่ต้องรอ Admin อนุมัติและกำหนดเมนูก่อนใช้งาน</span>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <UserCheck className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-medium text-slate-900 block">ความปลอดภัยข้อมูลการเงิน</span>
                <span className="text-[11px] text-slate-500">ซ่อนรายชื่อบัญชีผู้ใช้งานและข้อมูลการเงินจากหน้าล็อกอิน</span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between">
            <span>{primaryCompany?.nameEn || primaryCompany?.name || 'Buriram Thongchai Construction'}</span>
            <span className="font-mono text-[10px]">{new Date().getFullYear() + 543}</span>
          </div>
        </div>

        {/* Right Side: Strictly 2 Tabs (Login & Register) */}
        <div className="md:w-7/12 p-6 sm:p-8 flex flex-col justify-between bg-white">
          <div>
            {/* Tab Switcher: Login | Register */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-5">
              <button
                type="button"
                onClick={() => switchTab('login')}
                className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'login'
                    ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                <span>เข้าสู่ระบบ</span>
              </button>

              <button
                type="button"
                onClick={() => switchTab('register')}
                className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'register'
                    ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5 text-slate-500" />
                <span>ลงทะเบียน</span>
              </button>
            </div>

            <div className="mb-5 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <p className="text-[11px] text-slate-600 leading-relaxed">
                ข้อมูลบัญชีและข้อมูลการเงินจัดเก็บในเบราว์เซอร์เครื่องนี้เท่านั้น
              </p>
              {onEnterDemoMode && (
                <button
                  type="button"
                  onClick={onEnterDemoMode}
                  className="px-3.5 min-h-[40px] bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-semibold rounded-lg text-xs inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  <PlayCircle className="w-3.5 h-3.5 text-emerald-700" />
                  <span>เข้าโหมดทดลอง (Demo)</span>
                </button>
              )}
            </div>

            {/* Error Banner */}
            {errorMessage && (
              <div role="alert" className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-700">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="flex-1 font-medium">{errorMessage}</div>
              </div>
            )}

            {/* TAB 1: LOGIN */}
            {activeTab === 'login' && (
              <form onSubmit={handleFormLogin} className="space-y-4">
                {usersCount === 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                    <div className="font-bold">ยังไม่มีบัญชีผู้ใช้งานในระบบ</div>
                    <p className="text-[11px] text-amber-800 leading-relaxed">
                      กรุณาลงทะเบียนสร้างผู้ดูแลระบบ (Admin) คนแรกในแท็บ &quot;ลงทะเบียน&quot; เพื่อกำหนดชื่อผู้ใช้และรหัสผ่านของคุณเองก่อนเข้าสู่ระบบ
                    </p>
                    <div>
                      <button
                        type="button"
                        onClick={() => switchTab('register')}
                        className="px-3 py-1.5 bg-[#005aa9] hover:bg-[#004887] text-white font-semibold rounded-lg text-[11px] cursor-pointer transition-colors"
                      >
                        ไปที่แท็บลงทะเบียน
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ชื่อผู้ใช้งาน (Username) หรือ อีเมล
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="ป้อน Username หรือ อีเมล"
                      className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 font-mono"
                      autoFocus
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    รหัสผ่าน หรือ PIN
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="ป้อนรหัสผ่าน หรือรหัส PIN"
                      className="w-full pl-9 pr-10 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="pt-2 space-y-2.5">
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full py-2.5 bg-[#005aa9] hover:bg-[#004887] disabled:opacity-60 text-white font-semibold rounded-lg text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    {isLoading ? 'กำลังตรวจสอบสิทธิ์...' : 'เข้าสู่ระบบ'}
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <div className="text-center text-[11px] text-slate-500">
                    ยังไม่มีบัญชีผู้ใช้งาน?{' '}
                    <button
                      type="button"
                      onClick={() => switchTab('register')}
                      className="text-[#005aa9] font-semibold hover:underline cursor-pointer"
                    >
                      ลงทะเบียนส่งคำขอให้ Admin อนุมัติ
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* TAB 2: REGISTER */}
            {activeTab === 'register' && (
              registerSuccessUser ? (
                <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3 text-xs text-emerald-900">
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h3 className="font-bold text-sm text-emerald-950">
                        ส่งคำขอลงทะเบียนเข้าสู่ระบบเรียบร้อยแล้ว
                      </h3>
                      <p className="text-[11px] text-emerald-800 leading-relaxed">
                        บัญชี <strong>{registerSuccessUser.name}</strong> (<span className="font-mono">@{registerSuccessUser.username}</span>) ถูกบันทึกในสถานะ <strong>รออนุมัติ (Pending)</strong> เรียบร้อยแล้ว กรุณารอ <strong>Admin (สิทธิ์สูงสุด)</strong> ตรวจสอบอนุมัติและกำหนดสิทธิ์การใช้งานก่อนเข้าสู่ระบบ
                      </p>
                    </div>
                  </div>
                  <div className="pt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setUsername(registerSuccessUser.username);
                        setPassword('');
                        switchTab('login');
                      }}
                      className="px-4 py-2 bg-[#005aa9] hover:bg-[#004887] text-white font-semibold rounded-lg text-xs cursor-pointer transition-colors"
                    >
                      ไปหน้าเข้าสู่ระบบ
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                  {usersCount === 0 ? (
                    <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 space-y-1">
                      <div className="font-bold">ตั้งค่าผู้ดูแลระบบสูงสุดคนแรก (Initial Admin)</div>
                      <p className="text-[11px] text-blue-800 leading-relaxed">
                        ยังไม่มีผู้ใช้งานในระบบ บัญชีแรกที่ลงทะเบียนจะได้รับสิทธิ์ Admin (สิทธิ์สูงสุด) เพื่อดูแลระบบและอนุมัติผู้ใช้งานคนถัดไป
                      </p>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                      <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <p className="text-[11px] text-amber-800 leading-relaxed">
                        ข้อมูลลงทะเบียนจะถูกส่งเข้าสู่คิวคำขอในระบบ เพื่อให้ <strong>Admin (สิทธิ์สูงสุด)</strong> เป็นผู้อนุมัติและกำหนดสิทธิ์การเข้าถึงเมนูก่อนเข้าใช้งาน
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        ชื่อ-นามสกุล *
                      </label>
                      <input
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="ระบุชื่อ-นามสกุลจริง"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                        autoFocus
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        ชื่อผู้ใช้งาน (Username) *
                      </label>
                      <input
                        type="text"
                        required
                        value={regUsername}
                        onChange={(e) => setRegUsername(e.target.value)}
                        placeholder="ภาษาอังกฤษตัวพิมพ์เล็ก"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        ตำแหน่งงาน
                      </label>
                      <input
                        type="text"
                        value={regRoleTitle}
                        onChange={(e) => setRegRoleTitle(e.target.value)}
                        placeholder={usersCount === 0 ? 'เช่น ผู้ดูแลระบบ / ผู้บริหาร' : 'เช่น เจ้าหน้าที่บัญชี / การเงิน'}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        แผนก / ส่วนงาน {usersCount > 0 ? '*' : ''}
                      </label>
                      <select
                        required={usersCount > 0}
                        value={usersCount === 0 ? 'ส่วนของผู้บริหาร' : regDepartment}
                        disabled={usersCount === 0}
                        onChange={(e) => setRegDepartment(e.target.value as 'บัญชี / การเงิน' | 'ส่วนของผู้บริหาร' | '')}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 disabled:bg-slate-50"
                      >
                        {usersCount > 0 && <option value="">-- เลือกแผนก / ส่วนงาน --</option>}
                        <option value="บัญชี / การเงิน">บัญชี / การเงิน</option>
                        <option value="ส่วนของผู้บริหาร">ส่วนของผู้บริหาร</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      อีเมล (ไม่บังคับ)
                    </label>
                    <input
                      type="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="name@company.com"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        รหัสผ่าน หรือ PIN (อย่างน้อย 4 ตัว) *
                      </label>
                      <div className="relative">
                        <input
                          type={showRegPassword ? 'text' : 'password'}
                          required
                          minLength={4}
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          placeholder="กำหนดรหัสผ่าน / PIN"
                          className="w-full pl-3 pr-9 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPassword(!showRegPassword)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          {showRegPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        ยืนยันรหัสผ่าน / PIN *
                      </label>
                      <input
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        minLength={4}
                        value={regConfirmPassword}
                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                        placeholder="ยืนยันรหัสผ่านอีกครั้ง"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#005aa9]/30 font-mono"
                      />
                    </div>
                  </div>

                  <div className="pt-1">
                    <button
                      type="submit"
                      disabled={isLoading}
                      className="w-full py-2.5 bg-[#005aa9] hover:bg-[#004887] disabled:opacity-60 text-white font-semibold rounded-lg text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      {isLoading
                        ? 'กำลังส่งข้อมูล...'
                        : usersCount === 0
                          ? 'สร้างบัญชี Admin (สิทธิ์สูงสุด) และเข้าใช้งาน'
                          : 'ส่งคำขอลงทะเบียนให้ Admin อนุมัติ'}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              )
            )}
          </div>

        </div>
      </div>
    </div>
  );
}

