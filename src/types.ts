export type ModuleId =
  | 'dashboard'
  | 'projects'
  | 'boq'
  | 'requisitions'
  | 'express_po'
  | 'purchase_orders'
  | 'po_matrix'
  | 'daily_checklists'
  | 'delivery_concrete'
  | 'delivery_general'
  | 'delivery_stone'
  | 'billing_materials'
  | 'billing_freight'
  | 'billing_audit'
  | 'express_rr'
  | 'subcontracts'
  | 'inspections'
  | 'deductions'
  | 'ipc_payments'
  | 'disbursements'
  | 'approvals'
  | 'payments'
  | 'monthly_expenses'
  | 'accounts'
  | 'ledger'
  | 'reports'
  | 'tax'
  | 'tasks'
  | 'documents'
  | 'companies'
  | 'partners'
  | 'prices'
  | 'ai_analysis'
  | 'audit_log'
  | 'data_settings';

export interface ModuleRecord {
  id: string;
  reference: string;
  name: string;
  project: string;
  partner: string;
  date: string;
  amount: number;
  status: string;
  category: string;
  description: string;
  linkedReference?: string;
}

export interface ProjectRecord {
  id: string;
  code: string;
  name: string;
  budget: number;
  spent: number;
  progress: number;
  status: string;
}

export interface WorkspaceData {
  version: 1;
  collections: Partial<Record<ModuleId, ModuleRecord[]>>;
  projects: ProjectRecord[];
  updatedAt: string;
}
