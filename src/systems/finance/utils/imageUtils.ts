/**
 * Utilities for local image compression and compatibility with legacy attachment links.
 */

export function extractDriveFileId(rawUrl?: string | null): string | undefined {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('/')) {
    return undefined;
  }

  // Raw Drive file ID passed directly
  if (/^[a-zA-Z0-9_-]{25,}$/.test(trimmed) && !trimmed.includes('http')) {
    return trimmed;
  }

  const fileMatch = trimmed.match(/https?:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch?.[1]) return fileMatch[1];

  const lh3Match = trimmed.match(/https?:\/\/lh\d+\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/i);
  if (lh3Match?.[1]) return lh3Match[1];

  const queryMatch = trimmed.match(
    /https?:\/\/drive\.google\.com\/(?:open|uc|thumbnail)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]+)/i
  );
  if (queryMatch?.[1]) return queryMatch[1];

  return undefined;
}

export function normalizeGoogleDriveImageUrl(rawUrl?: string | null, _width = 600): string | undefined {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith('data:image/') || trimmed.startsWith('blob:') || trimmed.startsWith('/')) {
    return trimmed;
  }

  return undefined;
}

export function toDriveViewerUrl(rawUrl?: string | null): string | undefined {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return undefined;
  const fileId = extractDriveFileId(trimmed);
  if (fileId) {
    return `https://drive.google.com/file/d/${fileId}/view`;
  }
  return trimmed;
}

export function toDrivePdfPreviewUrl(rawUrl?: string | null): string | undefined {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return undefined;
  return trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith('/')
    ? trimmed
    : undefined;
}

export async function prepareImageBlobForDriveUpload(
  file: File,
  options?: {
    maxWidth?: number;
    maxHeight?: number;
    maxBytes?: number;
    keepTransparency?: boolean;
  }
): Promise<{ blob: Blob; fileName: string; mimeType: string }> {
  const maxWidth = options?.maxWidth ?? 1800;
  const maxHeight = options?.maxHeight ?? 1800;
  const maxBytes = options?.maxBytes ?? 1.8 * 1024 * 1024;
  const keepTransparency = options?.keepTransparency ?? false;

  if (!file.type.startsWith('image/')) {
    return {
      blob: file,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream'
    };
  }

  // If image is already compact and we don't need logo resizing, upload original crisp file
  if (!keepTransparency && file.size <= maxBytes) {
    return {
      blob: file,
      fileName: file.name,
      mimeType: file.type || 'image/png'
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxWidth / (img.width || maxWidth), maxHeight / (img.height || maxHeight));
    const width = Math.max(1, Math.round((img.width || maxWidth) * scale));
    const height = Math.max(1, Math.round((img.height || maxHeight) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { blob: file, fileName: file.name, mimeType: file.type || 'image/png' };
    }

    if (keepTransparency) {
      ctx.clearRect(0, 0, width, height);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(img, 0, 0, width, height);

    const targetMime = keepTransparency ? 'image/png' : 'image/jpeg';
    const quality = keepTransparency ? undefined : 0.88;

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetMime, quality)
    );
    if (!blob) {
      return { blob: file, fileName: file.name, mimeType: file.type || 'image/png' };
    }

    // If re-encoded blob ended up larger than original and dimensions didn't shrink, keep original
    if (blob.size > file.size && scale === 1 && file.size <= maxBytes) {
      return { blob: file, fileName: file.name, mimeType: file.type || 'image/png' };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    const ext = targetMime === 'image/png' ? 'png' : 'jpg';
    return {
      blob,
      fileName: `${baseName}.${ext}`,
      mimeType: targetMime
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function compressImageSourceToDataUrl(
  src: string,
  maxWidth = 360,
  maxHeight = 160,
  maxChars = 24000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        let scale = Math.min(1, maxWidth / (img.width || maxWidth), maxHeight / (img.height || maxHeight));
        let width = Math.max(1, Math.round((img.width || maxWidth) * scale));
        let height = Math.max(1, Math.round((img.height || maxHeight) * scale));

        const renderPngOrWebp = (w: number, h: number): string => {
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('ไม่สามารถประมวลผลรูปภาพในเบราว์เซอร์ได้');
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          // Try transparent WebP first (very small & keeps alpha)
          const webp = canvas.toDataURL('image/webp', 0.85);
          if (webp.startsWith('data:image/webp') && webp.length <= maxChars) {
            return webp;
          }

          // Fallback to PNG if small enough
          const png = canvas.toDataURL('image/png');
          if (png.length <= maxChars) {
            return png;
          }
          return '';
        };

        const transparentAttempt = renderPngOrWebp(width, height);
        if (transparentAttempt) {
          resolve(transparentAttempt);
          return;
        }

        // Progressively compress via JPEG on white background until <= maxChars
        for (let step = 0; step < 4; step++) {
          const w = Math.max(40, Math.round(width * Math.pow(0.8, step)));
          const h = Math.max(24, Math.round(height * Math.pow(0.8, step)));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('ไม่สามารถประมวลผลรูปภาพในเบราว์เซอร์ได้');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          for (const quality of [0.85, 0.72, 0.58, 0.44]) {
            const jpeg = canvas.toDataURL('image/jpeg', quality);
            if (jpeg.length <= maxChars) {
              resolve(jpeg);
              return;
            }
          }
        }

        reject(new Error('ไฟล์รูปโลโก้มีความละเอียดสูงเกินไป กรุณาเลือกไฟล์ขนาดเล็กลง'));
      } catch (err: any) {
        reject(err instanceof Error ? err : new Error('ย่อขนาดรูปโลโก้ไม่สำเร็จ'));
      }
    };
    img.onerror = () => {
      reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้ กรุณาเลือกไฟล์ PNG หรือ JPG'));
    };
    img.src = src;
  });
}

export async function compressLogoFileToDataUrl(file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('ขนาดไฟล์รูปภาพต้องไม่เกิน 5 MB');
  }
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('อ่านไฟล์รูปภาพไม่สำเร็จ'));
      }
    };
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.readAsDataURL(file);
  });

  return compressImageSourceToDataUrl(rawDataUrl, 360, 160, 24000);
}

export async function ensureCompactLogoUrl(rawUrl?: string | null): Promise<string | undefined> {
  const normalized = normalizeGoogleDriveImageUrl(rawUrl);
  if (!normalized) return undefined;
  if (normalized.startsWith('data:image/') && normalized.length > 24000) {
    return compressImageSourceToDataUrl(normalized, 360, 160, 24000);
  }
  return normalized;
}
