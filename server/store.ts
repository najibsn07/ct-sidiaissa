import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AdminService,
  AdminSettings,
  AuditActionType,
  AuditEntityType,
  AuditLogEntry,
  OperationHistoryRow,
  StockDelivery,
  StockEntry,
  SupplyItem,
  SupplyWithStock,
  UserAccount,
  UserPermissions,
  UserRole,
} from '../src/types.ts';

export interface StoredUser extends UserAccount {
  passwordHash: string; // format: saltHex:derivedHex
}

export interface DatabaseState {
  version: number;
  counters: {
    supply: number;
    entry: number;
    delivery: number;
    service: number;
  };
  settings: AdminSettings;
  users: StoredUser[];
  services: AdminService[];
  supplies: SupplyItem[];
  entries: StockEntry[];
  deliveries: StockDelivery[];
  auditLogs: AuditLogEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'admin_supplies_db.json');

let writeQueue: Promise<void> = Promise.resolve();

export function withStoreLock<T>(fn: () => Promise<T> | T): Promise<T> {
  const next = writeQueue.then(() => fn());
  writeQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (derivedBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derivedBuf, expectedBuf);
  } catch {
    return false;
  }
}

export function sanitizeUser(user: StoredUser): UserAccount {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    serviceName: user.serviceName,
    active: user.active,
    permissions: { ...user.permissions },
    createdAt: user.createdAt,
  };
}

function createSeedState(): DatabaseState {
  const nowIso = '2026-12-01T08:30:00.000Z';

  const settings: AdminSettings = {
    administrationName: "Direction Générale de l'Administration et des Moyens Généraux",
    managingServiceName: 'Service de la Logistique et des Approvisionnements',
    address: '14, Avenue de la République — B.P. 1200',
    phone: '+33 1 42 68 55 00',
    email: 'approvisionnement@administration.gouv.fr',
    logoDataUrl: '',
    primaryNavy: '#17365D',
    accentBlue: '#2563A6',
    backgroundBlue: '#EAF2F8',
    defaultMinThreshold: 15,
    categories: [
      'Papeterie',
      'Écriture & Bureau',
      'Informatique & Consommables',
      'Classement & Archivage',
      'Courrier & Enveloppes',
      'Petit matériel',
      'Autres fournitures',
    ],
    customTexts: {},
  };

  const services: AdminService[] = [
    { id: 'srv-1', code: 'SRV-01', name: 'Service administratif', directorName: 'Mme Nadia Benali', active: true, createdAt: nowIso },
    { id: 'srv-2', code: 'SRV-02', name: 'Service financier', directorName: 'M. Karim Mansouri', active: true, createdAt: nowIso },
    { id: 'srv-3', code: 'SRV-03', name: 'Service du personnel', directorName: 'Mme Claire Laurent', active: true, createdAt: nowIso },
    { id: 'srv-4', code: 'SRV-04', name: 'Service informatique', directorName: 'M. Thomas Mercier', active: true, createdAt: nowIso },
    { id: 'srv-5', code: 'SRV-05', name: 'Service technique', directorName: 'M. Rachid Haddad', active: true, createdAt: nowIso },
    { id: 'srv-6', code: 'SRV-06', name: 'Service des archives', directorName: 'Mme Sophie Delacroix', active: true, createdAt: nowIso },
    { id: 'srv-7', code: 'SRV-07', name: 'Bureau du directeur', directorName: 'M. Jean-Philippe Moreau', active: true, createdAt: nowIso },
    { id: 'srv-8', code: 'SRV-08', name: 'Autres services', directorName: 'Secrétariat Général', active: true, createdAt: nowIso },
  ];

  const supplies: SupplyItem[] = [
    { id: 'sup-1', code: '001', designation: 'Cahiers', category: 'Papeterie', unit: 'Unité', initialStock: 100, minAlertQty: 20, observations: 'Cahiers grand format 192 pages', createdAt: nowIso, updatedAt: nowIso, deletedAt: null, deletedBy: null },
    { id: 'sup-2', code: '002', designation: 'Papier A4', category: 'Papeterie', unit: 'Ramette', initialStock: 80, minAlertQty: 25, observations: 'Papier blanc 80g/m² haute blancheur', createdAt: nowIso, updatedAt: nowIso, deletedAt: null, deletedBy: null },
    { id: 'sup-3', code: '003', designation: 'Stylos bleus', category: 'Écriture & Bureau', unit: 'Boîte', initialStock: 200, minAlertQty: 40, observations: 'Boîtes de 50 stylos à bille', createdAt: nowIso, updatedAt: nowIso, deletedAt: null, deletedBy: null },
    { id: 'sup-4', code: '004', designation: "Cartouches d'encre", category: 'Informatique & Consommables', unit: 'Pièce', initialStock: 15, minAlertQty: 10, observations: 'Cartouches multifonctions noir et couleur', createdAt: nowIso, updatedAt: nowIso, deletedAt: null, deletedBy: null },
    { id: 'sup-5', code: '005', designation: 'Papier A3', category: 'Papeterie', unit: 'Ramette', initialStock: 30, minAlertQty: 10, observations: 'Ramettes 500 feuilles format A3', createdAt: nowIso, updatedAt: nowIso, deletedAt: null, deletedBy: null },
    { id: 'sup-6', code: '006', designation: 'Toners', category: 'Informatique & Consommables', unit: 'Pièce', initialStock: 10, minAlertQty: 6, observations: 'Toners laser grande capacité', createdAt: nowIso, updatedAt: nowIso, deletedAt: null, deletedBy: null },
    { id: 'sup-7', code: '007', designation: 'Classeurs', category: 'Classement & Archivage', unit: 'Pièce', initialStock: 60, minAlertQty: 15, observations: 'Classeurs à levier dos 80mm', createdAt: nowIso, updatedAt: nowIso, deletedAt: null, deletedBy: null },
    { id: 'sup-8', code: '008', designation: 'Chemises', category: 'Classement & Archivage', unit: 'Paquet', initialStock: 50, minAlertQty: 12, observations: 'Chemises cartonnées à rabats', createdAt: nowIso, updatedAt: nowIso, deletedAt: null, deletedBy: null },
    { id: 'sup-9', code: '009', designation: 'Enveloppes', category: 'Courrier & Enveloppes', unit: 'Boîte', initialStock: 40, minAlertQty: 10, observations: 'Enveloppes DL et C4 administratives', createdAt: nowIso, updatedAt: nowIso, deletedAt: null, deletedBy: null },
    { id: 'sup-10', code: '010', designation: 'Agrafeuses', category: 'Petit matériel', unit: 'Pièce', initialStock: 25, minAlertQty: 5, observations: 'Agrafeuses métalliques de bureau', createdAt: nowIso, updatedAt: nowIso, deletedAt: null, deletedBy: null },
    { id: 'sup-11', code: '011', designation: 'Agrafes', category: 'Petit matériel', unit: 'Boîte', initialStock: 90, minAlertQty: 20, observations: 'Boîtes de 1000 agrafes 24/6', createdAt: nowIso, updatedAt: nowIso, deletedAt: null, deletedBy: null },
    { id: 'sup-12', code: '012', designation: 'Marqueurs', category: 'Écriture & Bureau', unit: 'Boîte', initialStock: 20, minAlertQty: 8, observations: 'Marqueurs tableau blanc et permanents', createdAt: nowIso, updatedAt: nowIso, deletedAt: null, deletedBy: null },
    { id: 'sup-13', code: '013', designation: 'Correcteurs', category: 'Écriture & Bureau', unit: 'Pièce', initialStock: 45, minAlertQty: 10, observations: 'Rubans correcteurs secs', createdAt: nowIso, updatedAt: nowIso, deletedAt: null, deletedBy: null },
    { id: 'sup-14', code: '014', designation: 'Crayons', category: 'Écriture & Bureau', unit: 'Boîte', initialStock: 35, minAlertQty: 10, observations: 'Crayons graphite HB boîte de 12', createdAt: nowIso, updatedAt: nowIso, deletedAt: null, deletedBy: null },
    { id: 'sup-15', code: '015', designation: 'Stylos rouges', category: 'Écriture & Bureau', unit: 'Boîte', initialStock: 40, minAlertQty: 10, observations: 'Boîtes de 50 stylos rouges', createdAt: nowIso, updatedAt: nowIso, deletedAt: null, deletedBy: null },
    { id: 'sup-16', code: '016', designation: 'Rubans pour imprimante', category: 'Informatique & Consommables', unit: 'Pièce', initialStock: 12, minAlertQty: 5, observations: 'Rubans matriciels pour registres', createdAt: nowIso, updatedAt: nowIso, deletedAt: null, deletedBy: null },
  ];

  const entries: StockEntry[] = [];

  const deliveries: StockDelivery[] = [];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud-init',
      timestamp: nowIso,
      userId: 'system',
      userName: 'Système administratif',
      actionType: 'PARAMETRAGE',
      entityType: 'PARAMETRES',
      entityId: 'init',
      entityLabel: 'Initialisation du registre',
      details: 'Création initiale du catalogue de 16 fournitures et 8 services administratifs.',
      undoneAt: null,
      canUndo: false,
    },
  ];

  return {
    version: 1,
    counters: {
      supply: 16,
      entry: 0,
      delivery: 0,
      service: 8,
    },
    settings,
    users: [],
    services,
    supplies,
    entries,
    deliveries,
    auditLogs,
  };
}

export function loadDatabase(): DatabaseState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const initial = createSeedState();
    saveDatabase(initial);
    return initial;
  }
  const raw = fs.readFileSync(DB_PATH, 'utf8');
  return JSON.parse(raw) as DatabaseState;
}

export function saveDatabase(state: DatabaseState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function computeSuppliesWithStock(db: DatabaseState, includeDeleted = false): SupplyWithStock[] {
  const activeEntries = db.entries.filter((e) => !e.deletedAt);
  const activeDeliveries = db.deliveries.filter((d) => !d.deletedAt);

  return db.supplies
    .filter((s) => includeDeleted || !s.deletedAt)
    .map((supply) => {
      const totalEntries = activeEntries
        .filter((e) => e.supplyId === supply.id)
        .reduce((sum, e) => sum + e.quantity, 0);
      const totalDeliveries = activeDeliveries
        .filter((d) => d.supplyId === supply.id)
        .reduce((sum, d) => sum + d.quantity, 0);
      const remainingStock = supply.initialStock + totalEntries - totalDeliveries;
      let status: 'AVAILABLE' | 'LOW' | 'OUT' = 'AVAILABLE';
      if (remainingStock <= 0) {
        status = 'OUT';
      } else if (remainingStock <= supply.minAlertQty) {
        status = 'LOW';
      }
      return {
        ...supply,
        totalEntries,
        totalDeliveries,
        remainingStock,
        status,
      };
    });
}

export function computeSupplyStock(db: DatabaseState, supplyId: string): number {
  const supply = db.supplies.find((s) => s.id === supplyId && !s.deletedAt);
  if (!supply) return 0;
  const totalEntries = db.entries
    .filter((e) => !e.deletedAt && e.supplyId === supplyId)
    .reduce((sum, e) => sum + e.quantity, 0);
  const totalDeliveries = db.deliveries
    .filter((d) => !d.deletedAt && d.supplyId === supplyId)
    .reduce((sum, d) => sum + d.quantity, 0);
  return supply.initialStock + totalEntries - totalDeliveries;
}

export function computeOperationsHistory(db: DatabaseState): OperationHistoryRow[] {
  const supplyMap = new Map<string, SupplyItem>();
  for (const s of db.supplies) {
    supplyMap.set(s.id, s);
  }

  interface RawOp {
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
    observations: string;
    deletedAt: string | null;
  }

  const allOps: RawOp[] = [
    ...db.entries.map((e) => ({
      id: e.id,
      date: e.receivedDate,
      createdAt: e.createdAt,
      type: 'ENTREE' as const,
      referenceNumber: e.entryNumber,
      supplyId: e.supplyId,
      supplyCode: e.supplyCode,
      supplyDesignation: e.supplyDesignation,
      unit: e.unit,
      quantity: e.quantity,
      serviceName: e.supplier ? `Provenance : ${e.supplier}` : 'Approvisionnement stock',
      responsibleUser: e.createdBy,
      observations: e.observations,
      deletedAt: e.deletedAt,
    })),
    ...db.deliveries.map((d) => ({
      id: d.id,
      date: d.deliveryDate,
      createdAt: d.createdAt,
      type: 'DELIVRANCE' as const,
      referenceNumber: d.dischargeNumber,
      supplyId: d.supplyId,
      supplyCode: d.supplyCode,
      supplyDesignation: d.supplyDesignation,
      unit: d.unit,
      quantity: d.quantity,
      serviceName: d.serviceName,
      responsibleUser: d.responsibleName || d.createdBy,
      observations: d.observations,
      deletedAt: d.deletedAt,
    })),
  ];

  // Sort ascending chronologically per supply to calculate running stockBefore / stockAfter
  allOps.sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    return a.createdAt.localeCompare(b.createdAt);
  });

  const runningBySupply = new Map<string, number>();
  for (const s of db.supplies) {
    runningBySupply.set(s.id, s.initialStock);
  }

  const rows: OperationHistoryRow[] = allOps.map((op) => {
    const current = runningBySupply.get(op.supplyId) ?? 0;
    if (op.deletedAt) {
      return {
        ...op,
        stockBefore: current,
        stockAfter: current,
      };
    }
    const next = op.type === 'ENTREE' ? current + op.quantity : current - op.quantity;
    runningBySupply.set(op.supplyId, next);
    return {
      ...op,
      stockBefore: current,
      stockAfter: next,
    };
  });

  // Return newest first for consultation
  rows.sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    return b.createdAt.localeCompare(a.createdAt);
  });

  return rows;
}

export function appendAuditLog(
  db: DatabaseState,
  params: {
    userId: string;
    userName: string;
    actionType: AuditActionType;
    entityType: AuditEntityType;
    entityId: string;
    entityLabel: string;
    details: string;
    canUndo?: boolean;
    undoPayload?: AuditLogEntry['undoPayload'];
  },
): AuditLogEntry {
  const entry: AuditLogEntry = {
    id: `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    userId: params.userId,
    userName: params.userName,
    actionType: params.actionType,
    entityType: params.entityType,
    entityId: params.entityId,
    entityLabel: params.entityLabel,
    details: params.details,
    undoneAt: null,
    canUndo: Boolean(params.canUndo),
    undoPayload: params.undoPayload,
  };
  db.auditLogs.unshift(entry);
  if (db.auditLogs.length > 500) {
    db.auditLogs = db.auditLogs.slice(0, 500);
  }
  return entry;
}

export function formatCode(num: number): string {
  return String(num).padStart(3, '0');
}

export function formatDocNumber(prefix: string, num: number): string {
  const year = new Date().getFullYear();
  return `${prefix}-${year}-${String(num).padStart(3, '0')}`;
}

export function createDefaultPermissions(role: UserRole): UserPermissions {
  if (role === 'ADMIN') {
    return {
      canCreateEntry: true,
      canCreateDelivery: true,
      canPrintReports: true,
    };
  }
  return {
    canCreateEntry: false,
    canCreateDelivery: true,
    canPrintReports: true,
  };
}
