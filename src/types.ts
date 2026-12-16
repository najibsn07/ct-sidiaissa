export type UserRole = 'ADMIN' | 'USER';

export interface UserPermissions {
  canCreateEntry: boolean;
  canCreateDelivery: boolean;
  canPrintReports: boolean;
}

export interface UserAccount {
  id: string;
  username: string;
  fullName: string;
  email: string;
  role: UserRole;
  serviceName: string;
  active: boolean;
  permissions: UserPermissions;
  createdAt: string;
}

export interface AuthState {
  authenticated: boolean;
  needsAdminBootstrap: boolean;
  envPasscodeActive: boolean;
  user: UserAccount | null;
}

export interface AdminSettings {
  administrationName: string;
  managingServiceName: string;
  address: string;
  phone: string;
  email: string;
  logoDataUrl: string;
  primaryNavy: string;
  accentBlue: string;
  backgroundBlue: string;
  defaultMinThreshold: number;
  categories: string[];
  customTexts?: Record<string, string>;
}

export interface AdminService {
  id: string;
  code: string;
  name: string;
  directorName: string;
  active: boolean;
  createdAt: string;
}

export interface SupplyItem {
  id: string;
  code: string;
  designation: string;
  category: string;
  unit: string;
  initialStock: number;
  minAlertQty: number;
  observations: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  deletedBy: string | null;
}

export interface SupplyWithStock extends SupplyItem {
  totalEntries: number;
  totalDeliveries: number;
  remainingStock: number;
  status: 'AVAILABLE' | 'LOW' | 'OUT';
}

export interface StockEntry {
  id: string;
  entryNumber: string;
  supplyId: string;
  supplyDesignation: string;
  supplyCode: string;
  quantity: number;
  unit: string;
  receivedDate: string;
  supplier: string;
  observations: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  deletedBy: string | null;
  deletionReason: string | null;
}

export interface StockDelivery {
  id: string;
  dischargeNumber: string;
  supplyId: string;
  supplyDesignation: string;
  supplyCode: string;
  quantity: number;
  unit: string;
  serviceId: string;
  serviceName: string;
  responsibleName: string;
  deliveryDate: string;
  observations: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  deletedBy: string | null;
  deletionReason: string | null;
}

export type AuditActionType =
  | 'CREATION'
  | 'MODIFICATION'
  | 'SUPPRESSION_LOGIQUE'
  | 'RESTAURATION'
  | 'ANNULATION'
  | 'PARAMETRAGE';

export type AuditEntityType =
  | 'FOURNITURE'
  | 'ENTREE'
  | 'DELIVRANCE'
  | 'SERVICE'
  | 'UTILISATEUR'
  | 'PARAMETRES'
  | 'SAUVEGARDE';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  actionType: AuditActionType;
  entityType: AuditEntityType;
  entityId: string;
  entityLabel: string;
  details: string;
  undoneAt: string | null;
  canUndo: boolean;
  undoPayload?: {
    kind: string;
    targetId: string;
    previousData: unknown;
  };
}

export interface OperationHistoryRow {
  id: string;
  date: string;
  createdAt: string;
  type: 'ENTREE' | 'DELIVRANCE';
  referenceNumber: string;
  supplyId: string;
  supplyCode: string;
  supplyDesignation: string;
  unit: string;
  quantity: number;
  serviceName: string;
  responsibleUser: string;
  stockBefore: number;
  stockAfter: number;
  observations: string;
  deletedAt: string | null;
}

export interface WorkspaceSnapshot {
  supplies: SupplyWithStock[];
  entries: StockEntry[];
  deliveries: StockDelivery[];
  services: AdminService[];
  settings: AdminSettings;
  auditLogs: AuditLogEntry[];
  operationsHistory: OperationHistoryRow[];
  users: UserAccount[];
}

export type NavSectionId =
  | 'dashboard'
  | 'supplies'
  | 'entries'
  | 'deliveries'
  | 'stock'
  | 'history'
  | 'reports'
  | 'settings'
  | 'users';
