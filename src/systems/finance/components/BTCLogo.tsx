import { useState, useEffect } from 'react';
import {
  EXTERNAL_BTC_LOGO_URL,
  LOCAL_BTC_LOGO_PATH,
  useMasterData
} from '../services/masterDataService';

interface BTCLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  showPhone?: boolean;
  logoUrl?: string;
  companyName?: string;
  companyCode?: string;
}

export function BTCLogo({
  className = '',
  size = 'md',
  showText = true,
  showPhone = false,
  logoUrl,
  companyName,
  companyCode
}: BTCLogoProps) {
  const masterData = useMasterData();
  const primaryCompany =
    masterData.companies.find(c => c.isPrimary && c.isActive) ||
    masterData.companies[0];

  const resolvedLogo = logoUrl || primaryCompany?.logoUrl || LOCAL_BTC_LOGO_PATH;
  const resolvedCode = companyCode || primaryCompany?.code || 'BTC';
  const resolvedName = companyName || primaryCompany?.name || 'บจก. บุรีรัมย์ธงชัยก่อสร้าง';
  const resolvedPhone = primaryCompany?.phone || '044-611134,611835';

  const [imgSrc, setImgSrc] = useState<string>(resolvedLogo);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setImgSrc(resolvedLogo);
    setImageError(false);
  }, [resolvedLogo]);

  const logoHeights = {
    sm: 'h-9',
    md: 'h-12',
    lg: 'h-16'
  };

  const handleImgError = () => {
    if (imgSrc !== LOCAL_BTC_LOGO_PATH && !logoUrl) {
      setImgSrc(LOCAL_BTC_LOGO_PATH);
      return;
    }
    if (imgSrc === LOCAL_BTC_LOGO_PATH && EXTERNAL_BTC_LOGO_URL) {
      setImgSrc(EXTERNAL_BTC_LOGO_URL);
      return;
    }
    setImageError(true);
  };

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      {!imageError && imgSrc ? (
        <img
          src={imgSrc}
          alt={resolvedName}
          referrerPolicy="no-referrer"
          className={`${logoHeights[size]} w-auto object-contain shrink-0`}
          onError={handleImgError}
        />
      ) : (
        <div className="flex items-center gap-2.5">
          <div className="h-10 w-10 rounded-xl bg-linear-to-br from-emerald-600 to-blue-700 text-white flex items-center justify-center font-black shadow-md shadow-emerald-600/20 shrink-0 border border-emerald-400/40">
            <span className="text-sm tracking-tighter font-extrabold">
              {resolvedCode.slice(0, 4)}
            </span>
          </div>
          {showText && (
            <div className="flex flex-col">
              <div className="flex items-center gap-1.5">
                <span className="text-base font-black tracking-tight text-[#005aa9]">
                  {resolvedCode}
                </span>
              </div>
              <span className="text-[11px] font-bold text-slate-700 tracking-tight leading-none">
                {resolvedName}
              </span>
              {showPhone && (
                <span className="text-[10px] font-semibold text-[#009540] mt-0.5">
                  โทร. {resolvedPhone}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
