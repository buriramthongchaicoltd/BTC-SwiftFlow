/**
 * Compact signature canvas exporter to keep Base64 PNG payload lightweight
 * while preserving crisp strokes for official documents & printouts.
 */
export function exportCompactSignatureDataUrl(
  sourceCanvas: HTMLCanvasElement,
  maxWidth = 440,
  maxHeight = 160
): string {
  try {
    const srcW = sourceCanvas.width;
    const srcH = sourceCanvas.height;
    if (!srcW || !srcH) return '';

    const scale = Math.min(1, maxWidth / srcW, maxHeight / srcH);
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const outCanvas = document.createElement('canvas');
    outCanvas.width = targetW;
    outCanvas.height = targetH;

    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) {
      return sourceCanvas.toDataURL('image/png');
    }

    outCtx.clearRect(0, 0, targetW, targetH);
    outCtx.drawImage(sourceCanvas, 0, 0, targetW, targetH);
    return outCanvas.toDataURL('image/png');
  } catch (err) {
    console.error('exportCompactSignatureDataUrl error:', err);
    return sourceCanvas.toDataURL('image/png');
  }
}
