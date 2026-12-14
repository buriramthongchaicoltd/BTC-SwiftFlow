import React from 'react';

export function useResolvedMediaUrl(rawUrl?: string): {
  resolvedUrl: string | undefined;
  isLoading: boolean;
  error: string;
} {
  const isLocalMedia = Boolean(rawUrl && /^(data:|blob:)/i.test(rawUrl));
  return {
    resolvedUrl: isLocalMedia ? rawUrl : undefined,
    isLoading: false,
    error: rawUrl && !isLocalMedia ? 'ไฟล์แนบนี้เป็นลิงก์ภายนอกและไม่สามารถเปิดในโหมดออฟไลน์ได้' : '',
  };
}

interface ResolvedAttachmentImageProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string;
}

export const ResolvedAttachmentImage: React.FC<ResolvedAttachmentImageProps> = ({
  src,
  alt = '',
  className = '',
  ...rest
}) => {
  const { resolvedUrl, isLoading, error } = useResolvedMediaUrl(src);

  if (!src) return null;
  if (isLoading) {
    return (
      <div
        className={`flex items-center justify-center bg-slate-100 text-[11px] text-slate-500 p-2 ${className}`}
      >
        กำลังโหลดไฟล์แนบ...
      </div>
    );
  }
  if (error || !resolvedUrl) {
    return (
      <div
        className={`flex items-center justify-center bg-rose-50 text-[11px] text-rose-700 p-2 text-center ${className}`}
      >
        {error || 'ไม่พบไฟล์ภาพ'}
      </div>
    );
  }

  return <img src={resolvedUrl} alt={alt} className={className} {...rest} />;
};
