import { createDemoWorkspace } from '../data/seed';
import type { WorkspaceData } from '../types';

const STORAGE_KEY = 'btc-swiftflow-unified-demo-v1';

export function isWorkspaceData(value: unknown): value is WorkspaceData {
  if (typeof value !== 'object' || value === null) return false;
  if (!('version' in value) || value.version !== 1) return false;
  if (!('collections' in value) || typeof value.collections !== 'object' || value.collections === null) return false;
  if (!('projects' in value) || !Array.isArray(value.projects)) return false;
  if (!('updatedAt' in value) || typeof value.updatedAt !== 'string') return false;
  const collectionsAreValid = Object.values(value.collections).every(
    (records) =>
      Array.isArray(records) &&
      records.every(
        (record) =>
          typeof record === 'object' &&
          record !== null &&
          'id' in record &&
          typeof record.id === 'string' &&
          'reference' in record &&
          typeof record.reference === 'string' &&
          'name' in record &&
          typeof record.name === 'string' &&
          'amount' in record &&
          typeof record.amount === 'number' &&
          'status' in record &&
          typeof record.status === 'string',
      ),
  );
  return collectionsAreValid && value.projects.every(
    (project) =>
      typeof project === 'object' &&
      project !== null &&
      'id' in project &&
      typeof project.id === 'string' &&
      'name' in project &&
      typeof project.name === 'string' &&
      'budget' in project &&
      typeof project.budget === 'number' &&
      'spent' in project &&
      typeof project.spent === 'number' &&
      'progress' in project &&
      typeof project.progress === 'number',
  );
}

export function loadWorkspace(): WorkspaceData {
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (!stored) return createDemoWorkspace();

  const parsed: unknown = JSON.parse(stored);
  if (!isWorkspaceData(parsed)) {
    throw new Error('ข้อมูลในเครื่องมีรูปแบบไม่ถูกต้อง กรุณาสำรองหรือรีเซ็ตข้อมูลทดลอง');
  }
  return parsed;
}

export function saveWorkspace(workspace: WorkspaceData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ';
    throw new Error(`บันทึกข้อมูลในเบราว์เซอร์ไม่สำเร็จ: ${message}`);
  }
}

export function resetWorkspace(): WorkspaceData {
  const fresh = createDemoWorkspace();
  saveWorkspace(fresh);
  return fresh;
}
