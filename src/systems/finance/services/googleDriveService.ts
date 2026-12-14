import { normalizeToIsoYmd } from './btcFlowWorkspaceService';
import { extractDriveFileId } from '../utils/imageUtils';

export interface GoogleDriveFolder {
  id: string;
  name: string;
}

export interface GoogleDriveFile {
  id: string;
  name: string;
  mimeType: string;
  webViewLink: string;
  webContentLink?: string;
  size?: number;
  createdTime?: string;
  parents?: string[];
}

export interface DriveUploadOptions {
  fileName: string;
  folderName?: string;
  folderParentId?: string;
  descriptionDocNo?: string;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('ไม่สามารถอ่านไฟล์เป็นข้อมูลได้'));
      }
    };
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ที่อัปโหลดได้'));
    reader.readAsDataURL(blob);
  });
}

function formatStandardFileName(
  rawFileName: string,
  docNo?: string,
  billDate?: string,
  sequence = 1
): string {
  const normalizedBillDate = normalizeToIsoYmd(billDate);
  const safeDocNo = (docNo || 'DOC').trim().replace(/[^a-zA-Z0-9_-]/g, '-');
  const ext = rawFileName.includes('.') ? rawFileName.split('.').pop()!.toLowerCase() : 'bin';
  const seqSuffix = sequence > 1 ? `_${String(sequence).padStart(2, '0')}` : '';
  return `${safeDocNo}_${normalizedBillDate}${seqSuffix}.${ext}`;
}

/** Returns the local placeholder used by legacy attachment metadata. */
export async function getOrCreateDriveFolder(_folderName: string): Promise<string> {
  return 'local-folder';
}

/**
 * Standardizes file upload with automatic document-based naming:
 * Format: [DocNo]_[YYYY-MM-DD].[ext] (or [DocNo]_[YYYY-MM-DD]_[Seq].[ext])
 * Stores attachments as Data URLs so they remain in the local browser workspace.
 */
export async function uploadFileToDrive(
  fileBlob: Blob,
  rawFileName: string,
  docNo?: string,
  _subfolderName?: string,
  billDate?: string,
  sequence = 1,
  folderCategory: 'attachment' | 'slip' | 'logo' = 'attachment'
): Promise<{
  fileId: string;
  webViewLink: string;
  webContentLink: string;
  previewUrl: string;
  standardName: string;
}> {
  const normalizedBillDate = normalizeToIsoYmd(billDate);
  const dataUrl = await blobToDataUrl(fileBlob);
  const standardName = formatStandardFileName(rawFileName, docNo, normalizedBillDate, sequence);
  const fileId = `local_${Date.now()}_${sequence}_${folderCategory}`;
  return {
    fileId,
    webViewLink: dataUrl,
    webContentLink: dataUrl,
    previewUrl: dataUrl,
    standardName
  };
}

/**
 * Automatically clean up orphaned/removed files from storage.
 */
export async function deleteFileFromDrive(fileIdOrUrl?: string | null): Promise<boolean> {
  const fileId = extractDriveFileId(fileIdOrUrl) || (fileIdOrUrl || '').trim();
  if (!fileId) return false;
  return fileId.startsWith('local_');
}

/**
 * Garbage Collector helper:
 * Compares original attachments before edit vs new attachments after edit,
 * and deletes all Drive files that are no longer referenced by any remaining attachment.
 */
export async function cleanupOrphanedDriveAttachments(
  oldAttachments: Array<{ id: string; url?: string; fileId?: string; driveFileId?: string }>,
  newAttachments: Array<{ id: string; url?: string; fileId?: string; driveFileId?: string }>
): Promise<number> {
  const resolveAttDriveId = (a: { url?: string; fileId?: string; driveFileId?: string }) =>
    a.driveFileId || a.fileId || extractDriveFileId(a.url);

  const newIdSet = new Set(newAttachments.map(a => a.id));
  const newFileIdSet = new Set(
    newAttachments.map(resolveAttDriveId).filter((fid): fid is string => Boolean(fid))
  );

  const deletedFileIds = new Set<string>();
  let cleanedCount = 0;

  for (const old of oldAttachments) {
    const driveFileId = resolveAttDriveId(old);
    if (!driveFileId) continue;

    // Delete only if neither the attachment ID nor its Drive fileId still exists in newAttachments
    if (!newIdSet.has(old.id) && !newFileIdSet.has(driveFileId) && !deletedFileIds.has(driveFileId)) {
      deletedFileIds.add(driveFileId);
      const success = await deleteFileFromDrive(driveFileId);
      if (success) cleanedCount++;
    }
  }

  return cleanedCount;
}
