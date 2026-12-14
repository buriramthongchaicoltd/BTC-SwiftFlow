import React, { useRef, useState, useEffect } from 'react';
import { 
  X, User, ShieldCheck, Check, Building2, 
  Mail, UserCheck, LogOut, Shield, PenTool,
  RotateCcw, Trash2, AlertCircle
} from 'lucide-react';
import { AppUser, UserRole } from '../types';
import { useActiveUser, updateCurrentUserSignature } from '../services/userService';
import { useMasterData } from '../services/masterDataService';
import { exportCompactSignatureDataUrl } from '../utils/signatureUtils';

interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: AppUser | null;
  userRole?: UserRole;
  onLogout?: () => void;
  onRoleChange?: (role: any) => void;
}

export function UserProfileModal({
  isOpen,
  onClose,
  currentUser,
  userRole,
  onLogout
}: UserProfileModalProps) {
  const { currentUser: activeHookUser, activeUserName } = useActiveUser();
  const user = activeHookUser || currentUser;

  const masterData = useMasterData();
  const primaryCompany =
    masterData.companies.find(c => c.isPrimary && c.isActive) ||
    masterData.companies[0];

  // Personal E-Signature state (draw-only, no file upload)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isEditingSig, setIsEditingSig] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [isSavingSig, setIsSavingSig] = useState(false);
  const [sigError, setSigError] = useState<string | null>(null);
  const [sigSuccess, setSigSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setIsEditingSig(false);
      setIsDrawing(false);
      setHasDrawn(false);
      setSigError(null);
      setSigSuccess(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !isEditingSig) return;
    const timer = setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      canvas.width = rect.width * 2;
      canvas.height = rect.height * 2;
      ctx.scale(2, 2);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.6;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      setHasDrawn(false);
    }, 60);

    return () => clearTimeout(timer);
  }, [isOpen, isEditingSig]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSavingSig) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSavingSig, onClose]);

  if (!isOpen) return null;

  const displayName = user?.name || activeUserName;
  const displayRole = user?.role || (userRole === 'admin' ? 'admin' : userRole === 'manager' || userRole === 'executive' ? 'manager' : 'user');
  const department = user?.department || primaryCompany?.name || 'บริษัท บุรีรัมย์ธงชัยก่อสร้าง จำกัด';
  const roleTitle = user?.roleTitle || (displayRole === 'admin' ? 'ผู้ดูแลระบบสูงสุด (System Admin)' : displayRole === 'manager' ? 'ผู้จัดการ / หัวหน้าฝ่าย' : 'เจ้าหน้าที่ปฏิบัติงาน');
  const username = user?.username || '-';
  const email = user?.email || '-';

  const getCoordinates = (e: React.MouseEvent | React.TouchEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    let clientX = 0;
    let clientY = 0;

    if ('touches' in e && e.touches.length > 0) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else if ('clientX' in e) {
      clientX = (e as React.MouseEvent).clientX;
      clientY = (e as React.MouseEvent).clientY;
    }

    return {
      x: clientX - rect.left,
      y: clientY - rect.top
    };
  };

  const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
    if ('touches' in e) e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { x, y } = getCoordinates(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
    setHasDrawn(true);
    setSigError(null);
    setSigSuccess(null);
  };

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing) return;
    if ('touches' in e) e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { x, y } = getCoordinates(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.closePath();
    }
    setIsDrawing(false);
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
    setSigError(null);
  };

  const handleSaveSignature = async () => {
    if (!user?.id) {
      setSigError('ไม่พบรหัสผู้ใช้งานที่เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
      return;
    }
    if (!hasDrawn || !canvasRef.current) {
      setSigError('กรุณาวาดลายเซ็นลงในกรอบให้เรียบร้อยก่อนกดบันทึก');
      return;
    }

    setIsSavingSig(true);
    setSigError(null);
    setSigSuccess(null);

    try {
      const compactUrl = exportCompactSignatureDataUrl(canvasRef.current, 440, 160);
      if (!compactUrl) {
        throw new Error('ไม่สามารถแปลงลายเซ็นจากกระดานวาดได้');
      }
      const res = await updateCurrentUserSignature(user.id, compactUrl);
      if (!res.success) {
        setSigError(res.message);
        return;
      }
      setIsEditingSig(false);
      setHasDrawn(false);
      setSigSuccess('บันทึกลายเซ็นประจำตัวเรียบร้อยแล้ว พร้อมใช้งานทันทีเมื่อบันทึกเอกสาร');
    } catch (err) {
      console.error('Save personal signature failed:', err);
      setSigError('เกิดข้อผิดพลาดในการบันทึกลายเซ็นประจำตัว กรุณาลองใหม่อีกครั้ง');
    } finally {
      setIsSavingSig(false);
    }
  };

  const handleDeleteSignature = async () => {
    if (!user?.id) return;
    setIsSavingSig(true);
    setSigError(null);
    setSigSuccess(null);
    try {
      const res = await updateCurrentUserSignature(user.id, '');
      if (!res.success) {
        setSigError(res.message);
        return;
      }
      setIsEditingSig(false);
      setSigSuccess('ลบลายเซ็นประจำตัวเรียบร้อยแล้ว');
    } catch (err) {
      console.error('Delete personal signature failed:', err);
      setSigError('ไม่สามารถลบลายเซ็นประจำตัวได้');
    } finally {
      setIsSavingSig(false);
    }
  };

  const formattedSigUpdatedAt = user?.signatureUpdatedAt
    ? new Date(user.signatureUpdatedAt).toLocaleString('th-TH', {
        dateStyle: 'medium',
        timeStyle: 'short'
      })
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-profile-modal-title"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-900 via-[#005aa9] to-slate-900 px-5 py-4 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center border border-white/20">
              <UserCheck className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 id="user-profile-modal-title" className="text-sm font-bold tracking-tight text-white flex items-center gap-2">
                โปรไฟล์ผู้ใช้งาน (User Profile)
              </h3>
              <p className="text-[11px] text-blue-100">
                ข้อมูลบัญชี สิทธิ์การใช้งาน และลายเซ็นอิเล็กทรอนิกส์ประจำตัว
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="w-8 h-8 flex items-center justify-center rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body Content */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          
          {/* User Card */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-3.5">
            <div className={`w-14 h-14 rounded-2xl font-bold flex items-center justify-center text-lg text-white shadow-xs shrink-0 ${
              displayRole === 'admin'
                ? 'bg-purple-700'
                : displayRole === 'manager'
                  ? 'bg-[#005aa9]'
                  : 'bg-emerald-600'
            }`}>
              {displayName.charAt(0)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                  displayRole === 'admin' 
                    ? 'bg-purple-100 text-purple-900 border border-purple-300' 
                    : displayRole === 'manager'
                      ? 'bg-blue-100 text-blue-900 border border-blue-300'
                      : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                }`}>
                  <Shield className="w-3 h-3" />
                  {displayRole}
                </span>
                <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded flex items-center gap-0.5">
                  <Check className="w-2.5 h-2.5" /> ใช้งานอยู่
                </span>
              </div>
              <h4 className="text-sm font-bold text-slate-900 truncate mt-1">
                {displayName}
              </h4>
              <p className="text-xs text-slate-500 truncate">
                {roleTitle}
              </p>
            </div>
          </div>

          {/* User Details Grid */}
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
            <div className="p-3 flex items-center justify-between">
              <span className="text-slate-600 font-medium flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-slate-500" />
                <span>ชื่อผู้ใช้ (Username):</span>
              </span>
              <span className="font-bold font-mono text-slate-800">
                {username}
              </span>
            </div>

            <div className="p-3 flex items-center justify-between">
              <span className="text-slate-600 font-medium flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-slate-500" />
                <span>ฝ่ายงาน (Department):</span>
              </span>
              <span className="font-semibold text-slate-800">
                {department}
              </span>
            </div>

            <div className="p-3 flex items-center justify-between">
              <span className="text-slate-600 font-medium flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-500" />
                <span>อีเมล (Email):</span>
              </span>
              <span className="font-medium text-slate-600 truncate max-w-[200px]">
                {email}
              </span>
            </div>

            <div className="p-3 flex items-center justify-between">
              <span className="text-slate-600 font-medium flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-slate-500" />
                <span>ระดับสิทธิ์ (Role):</span>
              </span>
              <span className="font-bold text-slate-900">
                {displayRole === 'admin' 
                  ? '👑 Admin (ผู้ดูแลระบบสูงสุด)' 
                  : displayRole === 'manager' 
                    ? '💼 Manager (ผู้จัดการ/อนุมัติ)' 
                    : '👤 User (เจ้าหน้าที่ทั่วไป)'}
              </span>
            </div>
          </div>

          {/* Personal E-Signature Section (Draw-only, NO PNG file upload) */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#005aa9] text-white flex items-center justify-center shrink-0">
                  <PenTool className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h5 className="text-xs font-bold text-slate-900">
                    ลายเซ็นอิเล็กทรอนิกส์ประจำตัว (Personal E-Signature)
                  </h5>
                  <p className="text-[10px] text-slate-500">
                    วาดเก็บไว้ในบัญชีเพื่อเรียกใช้ยืนยันตอนลงนามหลังบันทึกเอกสาร
                  </p>
                </div>
              </div>
              {user?.signatureUrl && !isEditingSig && (
                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded shrink-0">
                  ตั้งค่าแล้ว
                </span>
              )}
            </div>

            {sigError && (
              <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{sigError}</span>
              </div>
            )}

            {sigSuccess && (
              <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold flex items-start gap-1.5">
                <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{sigSuccess}</span>
              </div>
            )}

            {isEditingSig ? (
              <div className="space-y-2">
                <div className="relative bg-white border-2 border-dashed border-[#005aa9]/50 rounded-xl overflow-hidden shadow-inner">
                  <canvas
                    ref={canvasRef}
                    onMouseDown={startDrawing}
                    onMouseMove={draw}
                    onMouseUp={stopDrawing}
                    onMouseLeave={stopDrawing}
                    onTouchStart={startDrawing}
                    onTouchMove={draw}
                    onTouchEnd={stopDrawing}
                    className="w-full h-32 touch-none cursor-crosshair block"
                  />
                  {!hasDrawn && (
                    <div className="absolute inset-0 pointer-events-none flex items-center justify-center text-slate-300 text-xs font-medium">
                      วาดลายเซ็นประจำตัวของคุณด้วยเมาส์ หรือปลายนิ้วที่นี่
                    </div>
                  )}
                  <div className="absolute bottom-2.5 left-5 right-5 border-b border-dashed border-slate-200 pointer-events-none" />
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={handleClearCanvas}
                    disabled={isSavingSig}
                    className="px-3 py-1.5 min-h-[36px] bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-lg font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/50"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>ล้างช่องวาด</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditingSig(false);
                        setSigError(null);
                      }}
                      disabled={isSavingSig}
                      className="px-3 py-1.5 min-h-[36px] bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-lg font-bold cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/50"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveSignature}
                      disabled={isSavingSig || !hasDrawn}
                      className="px-3.5 py-1.5 min-h-[36px] bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{isSavingSig ? 'กำลังบันทึก...' : 'บันทึกลายเซ็นประจำตัว'}</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : user?.signatureUrl ? (
              <div className="space-y-2">
                <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col items-center justify-center">
                  <img
                    src={user.signatureUrl}
                    alt={`ลายเซ็นของ ${displayName}`}
                    className="max-h-20 max-w-full object-contain"
                  />
                  {formattedSigUpdatedAt && (
                    <span className="text-[11px] text-slate-500 mt-1">
                      อัปเดตล่าสุด: {formattedSigUpdatedAt}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={handleDeleteSignature}
                    disabled={isSavingSig}
                    className="px-3 py-1.5 min-h-[36px] bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>ลบลายเซ็น</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSigError(null);
                      setSigSuccess(null);
                      setIsEditingSig(true);
                    }}
                    disabled={isSavingSig}
                    className="px-3 py-1.5 min-h-[36px] bg-blue-50 hover:bg-blue-100 text-[#005aa9] border border-blue-200 rounded-lg font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/40"
                  >
                    <PenTool className="w-3 h-3" />
                    <span>วาดแก้ไขลายเซ็นใหม่</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-white border border-dashed border-slate-300 rounded-xl p-3.5 text-center space-y-2">
                <p className="text-[11px] text-slate-500">
                  ยังไม่ได้ตั้งค่าลายเซ็นประจำตัว (สามารถสร้างเก็บไว้ใช้ยืนยันตอนบันทึกเอกสารได้)
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSigError(null);
                    setSigSuccess(null);
                    setIsEditingSig(true);
                  }}
                  className="px-3.5 py-2 min-h-[36px] bg-[#005aa9] hover:bg-[#004887] text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aa9]/50"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  <span>สร้างลายเซ็นประจำตัว</span>
                </button>
              </div>
            )}
          </div>

          {/* Allowed tabs hint */}
          {user?.allowedTabs && user.allowedTabs.length > 0 && (
            <div className="p-3 rounded-xl bg-blue-50/50 border border-blue-100 text-xs">
              <span className="text-[11px] font-bold text-blue-900 block mb-1">
                สิทธิ์การเข้าถึงเมนูระบบ ({user.allowedTabs.length} เมนู):
              </span>
              <div className="flex flex-wrap gap-1 mt-1">
                {user.allowedTabs.slice(0, 8).map(tab => (
                  <span key={tab} className="px-1.5 py-0.5 rounded bg-white text-slate-700 text-[10px] font-medium border border-blue-200">
                    {tab}
                  </span>
                ))}
                {user.allowedTabs.length > 8 && (
                  <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold">
                    +{user.allowedTabs.length - 8} เมนู
                  </span>
                )}
              </div>
            </div>
          )}

        </div>

        {/* Footer with Logout & Close */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 text-xs shrink-0">
          {onLogout ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onLogout();
              }}
              className="px-3.5 py-2 min-h-[36px] bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-lg border border-rose-200 transition-colors cursor-pointer flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>ออกจากระบบ (Sign Out)</span>
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 min-h-[36px] bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 font-bold rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/50"
          >
            ปิดหน้าต่าง
          </button>
        </div>

      </div>
    </div>
  );
}
