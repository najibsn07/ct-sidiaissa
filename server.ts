import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  appendAuditLog,
  computeOperationsHistory,
  computeSuppliesWithStock,
  computeSupplyStock,
  createDefaultPermissions,
  formatCode,
  formatDocNumber,
  hashPassword,
  loadDatabase,
  sanitizeUser,
  saveDatabase,
  verifyPassword,
  withStoreLock,
} from './server/store.ts';
import type { DatabaseState, StoredUser } from './server/store.ts';
import type {
  AdminService,
  AdminSettings,
  StockDelivery,
  StockEntry,
  SupplyItem,
  UserPermissions,
  UserRole,
} from './src/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

interface SessionPayload {
  uid: string;
  role: UserRole;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: StoredUser;
}

function signSessionToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function isNonEmptyString(val: unknown, maxLen = 300): val is string {
  return typeof val === 'string' && val.trim().length > 0 && val.trim().length <= maxLen;
}

function asOptionalString(val: unknown, maxLen = 500): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function asPositiveInt(val: unknown): number | null {
  const num = Number(val);
  if (!Number.isInteger(num) || num <= 0 || num > 10_000_000) return null;
  return num;
}

function asNonNegativeInt(val: unknown): number | null {
  const num = Number(val);
  if (!Number.isInteger(num) || num < 0 || num > 10_000_000) return null;
  return num;
}

function isValidIsoDate(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function getAdminBootstrapStatus(db: DatabaseState): {
  needsAdminBootstrap: boolean;
  envPasscodeActive: boolean;
} {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  const hasStoredAdmin = db.users.some((u) => u.role === 'ADMIN' && u.active && Boolean(u.passwordHash));
  return {
    needsAdminBootstrap: !hasStoredAdmin && envPass.length === 0,
    envPasscodeActive: envPass.length > 0,
  };
}

function buildWorkspaceResponse(db: DatabaseState, currentUser: StoredUser) {
  const supplies = computeSuppliesWithStock(db, true);
  const entries = [...db.entries].sort((a, b) => b.receivedDate.localeCompare(a.receivedDate) || b.createdAt.localeCompare(a.createdAt));
  const deliveries = [...db.deliveries].sort((a, b) => b.deliveryDate.localeCompare(a.deliveryDate) || b.createdAt.localeCompare(a.createdAt));
  const operationsHistory = computeOperationsHistory(db);
  const users = currentUser.role === 'ADMIN'
    ? db.users.map(sanitizeUser)
    : [sanitizeUser(currentUser)];

  return {
    supplies,
    entries,
    deliveries,
    services: db.services,
    settings: db.settings,
    auditLogs: db.auditLogs,
    operationsHistory,
    users,
  };
}

function applyUndoOperation(
  db: DatabaseState,
  targetLogId: string,
  actingUser: StoredUser,
): { ok: true; message: string } | { ok: false; error: string } {
  const logEntry = db.auditLogs.find((l) => l.id === targetLogId);
  if (!logEntry) {
    return { ok: false, error: 'Opération introuvable dans le journal.' };
  }
  if (!logEntry.canUndo || !logEntry.undoPayload) {
    return { ok: false, error: "Cette opération ne peut pas être annulée automatiquement." };
  }
  if (logEntry.undoneAt) {
    return { ok: false, error: 'Cette opération a déjà été annulée.' };
  }

  const { kind, targetId, previousData } = logEntry.undoPayload;

  if (kind === 'CREATE_ENTRY') {
    const entry = db.entries.find((e) => e.id === targetId);
    if (!entry || entry.deletedAt) {
      return { ok: false, error: "L'entrée correspondante est déjà supprimée." };
    }
    const currentStock = computeSupplyStock(db, entry.supplyId);
    if (currentStock - entry.quantity < 0) {
      return {
        ok: false,
        error: `Annulation impossible : le stock restant deviendrait négatif (${currentStock - entry.quantity}).`,
      };
    }
    entry.deletedAt = new Date().toISOString();
    entry.deletedBy = actingUser.fullName;
    entry.deletionReason = "Annulation de l'opération par l'administrateur";
  } else if (kind === 'UPDATE_ENTRY') {
    const entry = db.entries.find((e) => e.id === targetId);
    const prev = previousData as StockEntry | null;
    if (!entry || !prev) return { ok: false, error: 'Données précédentes indisponibles.' };
    const prevCopy = { ...entry };
    Object.assign(entry, prev);
    if (computeSupplyStock(db, entry.supplyId) < 0 || computeSupplyStock(db, prevCopy.supplyId) < 0) {
      Object.assign(entry, prevCopy);
      return { ok: false, error: 'Annulation impossible : le stock résultant serait négatif.' };
    }
  } else if (kind === 'DELETE_ENTRY') {
    const entry = db.entries.find((e) => e.id === targetId);
    if (!entry) return { ok: false, error: 'Entrée introuvable.' };
    entry.deletedAt = null;
    entry.deletedBy = null;
    entry.deletionReason = null;
  } else if (kind === 'CREATE_DELIVERY') {
    const delivery = db.deliveries.find((d) => d.id === targetId);
    if (!delivery || delivery.deletedAt) {
      return { ok: false, error: 'La délivrance correspondante est déjà supprimée.' };
    }
    delivery.deletedAt = new Date().toISOString();
    delivery.deletedBy = actingUser.fullName;
    delivery.deletionReason = "Annulation de l'opération par l'administrateur";
  } else if (kind === 'UPDATE_DELIVERY') {
    const delivery = db.deliveries.find((d) => d.id === targetId);
    const prev = previousData as StockDelivery | null;
    if (!delivery || !prev) return { ok: false, error: 'Données précédentes indisponibles.' };
    const prevCopy = { ...delivery };
    Object.assign(delivery, prev);
    if (computeSupplyStock(db, delivery.supplyId) < 0 || computeSupplyStock(db, prevCopy.supplyId) < 0) {
      Object.assign(delivery, prevCopy);
      return { ok: false, error: 'Annulation impossible : le stock résultant serait négatif.' };
    }
  } else if (kind === 'DELETE_DELIVERY') {
    const delivery = db.deliveries.find((d) => d.id === targetId);
    if (!delivery) return { ok: false, error: 'Délivrance introuvable.' };
    const available = computeSupplyStock(db, delivery.supplyId);
    if (available < delivery.quantity) {
      return {
        ok: false,
        error: `Annulation impossible : stock disponible insuffisant (${available} < ${delivery.quantity}).`,
      };
    }
    delivery.deletedAt = null;
    delivery.deletedBy = null;
    delivery.deletionReason = null;
  } else if (kind === 'CREATE_SUPPLY') {
    const supply = db.supplies.find((s) => s.id === targetId);
    if (!supply) return { ok: false, error: 'Fourniture introuvable.' };
    supply.deletedAt = new Date().toISOString();
    supply.deletedBy = actingUser.fullName;
  } else if (kind === 'UPDATE_SUPPLY') {
    const supply = db.supplies.find((s) => s.id === targetId);
    const prev = previousData as SupplyItem | null;
    if (!supply || !prev) return { ok: false, error: 'Données précédentes indisponibles.' };
    const current = { ...supply };
    Object.assign(supply, prev);
    if (computeSupplyStock(db, supply.id) < 0) {
      Object.assign(supply, current);
      return { ok: false, error: 'Annulation impossible : le stock initial précédent rendrait le stock négatif.' };
    }
  } else if (kind === 'DELETE_SUPPLY') {
    const supply = db.supplies.find((s) => s.id === targetId);
    if (!supply) return { ok: false, error: 'Fourniture introuvable.' };
    supply.deletedAt = null;
    supply.deletedBy = null;
  } else {
    return { ok: false, error: 'Type d’annulation non pris en charge.' };
  }

  logEntry.undoneAt = new Date().toISOString();
  appendAuditLog(db, {
    userId: actingUser.id,
    userName: actingUser.fullName,
    actionType: 'ANNULATION',
    entityType: logEntry.entityType,
    entityId: logEntry.entityId,
    entityLabel: logEntry.entityLabel,
    details: `Annulation de l'opération : ${logEntry.details}`,
    canUndo: false,
  });

  return { ok: true, message: `Opération annulée : ${logEntry.entityLabel}` };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Ensure DB exists on startup
  loadDatabase();

  function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Session expirée ou non authentifiée.' });
      return;
    }
    const db = loadDatabase();
    let user = db.users.find((u) => u.id === payload.uid && u.active);
    if (!user && payload.uid === 'env-admin' && (process.env.ADMIN_PASSCODE || '').trim().length > 0) {
      user = {
        id: 'env-admin',
        username: 'admin',
        fullName: 'Administrateur Principal',
        email: 'admin@administration.gouv.fr',
        role: 'ADMIN',
        serviceName: db.settings.managingServiceName,
        active: true,
        permissions: createDefaultPermissions('ADMIN'),
        createdAt: new Date().toISOString(),
        passwordHash: '',
      };
    }
    if (!user) {
      res.status(401).json({ error: 'Compte utilisateur introuvable ou désactivé.' });
      return;
    }
    req.authUser = user;
    next();
  }

  function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    if (!req.authUser || req.authUser.role !== 'ADMIN') {
      res.status(403).json({ error: 'Action réservée aux administrateurs.' });
      return;
    }
    next();
  }

  // --- AUTH ROUTES ---
  app.get('/api/auth/status', (_req, res) => {
    const db = loadDatabase();
    const status = getAdminBootstrapStatus(db);
    res.json({
      ...status,
      administrationName: db.settings.administrationName,
      managingServiceName: db.settings.managingServiceName,
      logoDataUrl: db.settings.logoDataUrl,
      customTexts: db.settings.customTexts || {},
    });
  });

  app.post('/api/auth/bootstrap-admin', async (req, res) => {
    const { fullName, username, email, password } = req.body || {};
    if (!isNonEmptyString(fullName, 120) || !isNonEmptyString(username, 60)) {
      res.status(400).json({ error: 'Veuillez renseigner un nom complet et un identifiant valides.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Le mot de passe doit contenir entre 6 et 128 caractères.' });
      return;
    }

    const cleanUsername = username.trim().toLowerCase();
    const cleanEmail = asOptionalString(email, 160).toLowerCase() || `${cleanUsername}@administration.gouv.fr`;

    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const status = getAdminBootstrapStatus(db);
      if (!status.needsAdminBootstrap) {
        return { status: 409, body: { error: 'Le compte administrateur initial est déjà configuré.' } };
      }

      const newAdmin: StoredUser = {
        id: `usr-${Date.now()}`,
        username: cleanUsername,
        fullName: fullName.trim(),
        email: cleanEmail,
        role: 'ADMIN',
        serviceName: db.settings.managingServiceName,
        active: true,
        permissions: createDefaultPermissions('ADMIN'),
        createdAt: new Date().toISOString(),
        passwordHash: hashPassword(password),
      };
      db.users.push(newAdmin);

      appendAuditLog(db, {
        userId: newAdmin.id,
        userName: newAdmin.fullName,
        actionType: 'CREATION',
        entityType: 'UTILISATEUR',
        entityId: newAdmin.id,
        entityLabel: newAdmin.fullName,
        details: 'Configuration initiale du compte Administrateur principal.',
        canUndo: false,
      });

      saveDatabase(db);
      const token = signSessionToken({ uid: newAdmin.id, role: 'ADMIN', exp: Date.now() + SESSION_TTL_MS });
      return { status: 201, body: { token, user: sanitizeUser(newAdmin) } };
    });

    res.status(result.status).json(result.body);
  });

  app.post('/api/auth/login', (req, res) => {
    const { identifier, password } = req.body || {};
    if (!isNonEmptyString(identifier, 160) || typeof password !== 'string' || password.length === 0) {
      res.status(400).json({ error: 'Identifiant et mot de passe requis.' });
      return;
    }
    const cleanId = identifier.trim().toLowerCase();
    const db = loadDatabase();
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();

    const matchedUser = db.users.find(
      (u) => u.username.toLowerCase() === cleanId || u.email.toLowerCase() === cleanId,
    );

    // Environment passcode override for admin
    if (envPasscode.length > 0 && timingSafeTextEqual(password, envPasscode)) {
      if (matchedUser && matchedUser.role === 'ADMIN' && matchedUser.active) {
        const token = signSessionToken({ uid: matchedUser.id, role: 'ADMIN', exp: Date.now() + SESSION_TTL_MS });
        res.json({ token, user: sanitizeUser(matchedUser) });
        return;
      }
      if (cleanId === 'admin' || (matchedUser && matchedUser.role === 'ADMIN')) {
        const envAdmin: StoredUser = {
          id: 'env-admin',
          username: 'admin',
          fullName: 'Administrateur Principal',
          email: 'admin@administration.gouv.fr',
          role: 'ADMIN',
          serviceName: db.settings.managingServiceName,
          active: true,
          permissions: createDefaultPermissions('ADMIN'),
          createdAt: new Date().toISOString(),
          passwordHash: '',
        };
        const token = signSessionToken({ uid: envAdmin.id, role: 'ADMIN', exp: Date.now() + SESSION_TTL_MS });
        res.json({ token, user: sanitizeUser(envAdmin) });
        return;
      }
    }

    if (!matchedUser) {
      res.status(401).json({ error: 'Identifiant ou mot de passe incorrect.' });
      return;
    }
    if (!matchedUser.active) {
      res.status(403).json({ error: "Ce compte utilisateur a été désactivé par l'administrateur." });
      return;
    }
    if (!verifyPassword(password, matchedUser.passwordHash)) {
      res.status(401).json({ error: 'Identifiant ou mot de passe incorrect.' });
      return;
    }

    const token = signSessionToken({
      uid: matchedUser.id,
      role: matchedUser.role,
      exp: Date.now() + SESSION_TTL_MS,
    });
    res.json({ token, user: sanitizeUser(matchedUser) });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: sanitizeUser(req.authUser!) });
  });

  // --- WORKSPACE ---
  app.get('/api/workspace', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    res.json(buildWorkspaceResponse(db, req.authUser!));
  });

  // --- SUPPLIES (FOURNITURES) ---
  app.post('/api/supplies', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const { designation, category, unit, initialStock, minAlertQty, observations } = req.body || {};
    if (!isNonEmptyString(designation, 160) || !isNonEmptyString(category, 100) || !isNonEmptyString(unit, 60)) {
      res.status(400).json({ error: 'Désignation, catégorie et unité de mesure sont obligatoires.' });
      return;
    }
    const initQty = asNonNegativeInt(initialStock);
    const minQty = asNonNegativeInt(minAlertQty);
    if (initQty === null || minQty === null) {
      res.status(400).json({ error: 'Le stock initial et le seuil minimal doivent être des entiers positifs ou nuls.' });
      return;
    }

    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const duplicate = db.supplies.find(
        (s) => !s.deletedAt && s.designation.toLowerCase() === designation.trim().toLowerCase(),
      );
      if (duplicate) {
        return { status: 409, body: { error: `Une fourniture nommée "${duplicate.designation}" existe déjà.` } };
      }

      db.counters.supply += 1;
      const now = new Date().toISOString();
      const newSupply: SupplyItem = {
        id: `sup-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        code: formatCode(db.counters.supply),
        designation: designation.trim(),
        category: category.trim(),
        unit: unit.trim(),
        initialStock: initQty,
        minAlertQty: minQty,
        observations: asOptionalString(observations, 400),
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deletedBy: null,
      };
      db.supplies.push(newSupply);

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'CREATION',
        entityType: 'FOURNITURE',
        entityId: newSupply.id,
        entityLabel: `${newSupply.code} — ${newSupply.designation}`,
        details: `Ajout fourniture "${newSupply.designation}" (stock initial : ${initQty} ${newSupply.unit}).`,
        canUndo: true,
        undoPayload: { kind: 'CREATE_SUPPLY', targetId: newSupply.id, previousData: null },
      });

      saveDatabase(db);
      return { status: 201, body: { workspace: buildWorkspaceResponse(db, req.authUser!), createdId: newSupply.id } };
    });

    res.status(result.status).json(result.body);
  });

  app.put('/api/supplies/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const supplyId = String(req.params.id || '');
    const { designation, category, unit, initialStock, minAlertQty, observations } = req.body || {};
    if (!isNonEmptyString(designation, 160) || !isNonEmptyString(category, 100) || !isNonEmptyString(unit, 60)) {
      res.status(400).json({ error: 'Désignation, catégorie et unité de mesure sont obligatoires.' });
      return;
    }
    const initQty = asNonNegativeInt(initialStock);
    const minQty = asNonNegativeInt(minAlertQty);
    if (initQty === null || minQty === null) {
      res.status(400).json({ error: 'Le stock initial et le seuil minimal doivent être des entiers positifs ou nuls.' });
      return;
    }

    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const supply = db.supplies.find((s) => s.id === supplyId && !s.deletedAt);
      if (!supply) {
        return { status: 404, body: { error: 'Fourniture introuvable.' } };
      }
      const previousSnapshot = { ...supply };

      supply.designation = designation.trim();
      supply.category = category.trim();
      supply.unit = unit.trim();
      supply.initialStock = initQty;
      supply.minAlertQty = minQty;
      supply.observations = asOptionalString(observations, 400);
      supply.updatedAt = new Date().toISOString();

      if (computeSupplyStock(db, supply.id) < 0) {
        Object.assign(supply, previousSnapshot);
        return {
          status: 400,
          body: { error: 'Modification refusée : le stock restant deviendrait négatif par rapport aux délivrances déjà enregistrées.' },
        };
      }

      // Sync labels on existing entries/deliveries
      for (const e of db.entries) {
        if (e.supplyId === supply.id) {
          e.supplyDesignation = supply.designation;
          e.unit = supply.unit;
        }
      }
      for (const d of db.deliveries) {
        if (d.supplyId === supply.id) {
          d.supplyDesignation = supply.designation;
          d.unit = supply.unit;
        }
      }

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'MODIFICATION',
        entityType: 'FOURNITURE',
        entityId: supply.id,
        entityLabel: `${supply.code} — ${supply.designation}`,
        details: `Modification de "${previousSnapshot.designation}" → "${supply.designation}" (stock initial : ${previousSnapshot.initialStock} → ${supply.initialStock}).`,
        canUndo: true,
        undoPayload: { kind: 'UPDATE_SUPPLY', targetId: supply.id, previousData: previousSnapshot },
      });

      saveDatabase(db);
      return { status: 200, body: { workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });

    res.status(result.status).json(result.body);
  });

  app.delete('/api/supplies/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const supplyId = String(req.params.id || '');
    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const supply = db.supplies.find((s) => s.id === supplyId && !s.deletedAt);
      if (!supply) return { status: 404, body: { error: 'Fourniture introuvable.' } };

      supply.deletedAt = new Date().toISOString();
      supply.deletedBy = req.authUser!.fullName;

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'SUPPRESSION_LOGIQUE',
        entityType: 'FOURNITURE',
        entityId: supply.id,
        entityLabel: `${supply.code} — ${supply.designation}`,
        details: `Archivage logique de la fourniture "${supply.designation}".`,
        canUndo: true,
        undoPayload: { kind: 'DELETE_SUPPLY', targetId: supply.id, previousData: null },
      });

      saveDatabase(db);
      return { status: 200, body: { workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });
    res.status(result.status).json(result.body);
  });

  app.post('/api/supplies/:id/restore', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const supplyId = String(req.params.id || '');
    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const supply = db.supplies.find((s) => s.id === supplyId && Boolean(s.deletedAt));
      if (!supply) return { status: 404, body: { error: 'Fourniture archivée introuvable.' } };

      supply.deletedAt = null;
      supply.deletedBy = null;

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'RESTAURATION',
        entityType: 'FOURNITURE',
        entityId: supply.id,
        entityLabel: `${supply.code} — ${supply.designation}`,
        details: `Restauration de la fourniture "${supply.designation}".`,
        canUndo: false,
      });

      saveDatabase(db);
      return { status: 200, body: { workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });
    res.status(result.status).json(result.body);
  });

  // --- ENTRIES (ENTRÉES DE STOCK) ---
  app.post('/api/entries', requireAuth, async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    if (user.role !== 'ADMIN' && !user.permissions.canCreateEntry) {
      res.status(403).json({ error: "Vous n'avez pas l'autorisation d'enregistrer des entrées de stock." });
      return;
    }
    const { supplyId, quantity, receivedDate, supplier, observations } = req.body || {};
    const qty = asPositiveInt(quantity);
    if (!isNonEmptyString(supplyId, 120) || qty === null || !isValidIsoDate(receivedDate)) {
      res.status(400).json({ error: 'Fourniture, quantité positive et date de réception valide sont obligatoires.' });
      return;
    }

    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const supply = db.supplies.find((s) => s.id === supplyId && !s.deletedAt);
      if (!supply) return { status: 404, body: { error: 'Fourniture sélectionnée introuvable.' } };

      db.counters.entry += 1;
      const now = new Date().toISOString();
      const newEntry: StockEntry = {
        id: `ent-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        entryNumber: formatDocNumber('ENT', db.counters.entry),
        supplyId: supply.id,
        supplyDesignation: supply.designation,
        supplyCode: supply.code,
        quantity: qty,
        unit: supply.unit,
        receivedDate,
        supplier: asOptionalString(supplier, 160),
        observations: asOptionalString(observations, 400),
        createdBy: user.fullName,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deletedBy: null,
        deletionReason: null,
      };
      db.entries.push(newEntry);

      appendAuditLog(db, {
        userId: user.id,
        userName: user.fullName,
        actionType: 'CREATION',
        entityType: 'ENTREE',
        entityId: newEntry.id,
        entityLabel: `${newEntry.entryNumber} — ${supply.designation}`,
        details: `Entrée de +${qty} ${supply.unit} pour "${supply.designation}" (${receivedDate}).`,
        canUndo: true,
        undoPayload: { kind: 'CREATE_ENTRY', targetId: newEntry.id, previousData: null },
      });

      saveDatabase(db);
      return { status: 201, body: { workspace: buildWorkspaceResponse(db, user), createdId: newEntry.id } };
    });

    res.status(result.status).json(result.body);
  });

  app.put('/api/entries/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const entryId = String(req.params.id || '');
    const { supplyId, quantity, receivedDate, supplier, observations } = req.body || {};
    const qty = asPositiveInt(quantity);
    if (!isNonEmptyString(supplyId, 120) || qty === null || !isValidIsoDate(receivedDate)) {
      res.status(400).json({ error: 'Fourniture, quantité positive et date valide sont obligatoires.' });
      return;
    }

    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const entry = db.entries.find((e) => e.id === entryId && !e.deletedAt);
      if (!entry) return { status: 404, body: { error: 'Entrée de stock introuvable.' } };
      const supply = db.supplies.find((s) => s.id === supplyId && !s.deletedAt);
      if (!supply) return { status: 404, body: { error: 'Fourniture introuvable.' } };

      const prevSnapshot = { ...entry };
      entry.supplyId = supply.id;
      entry.supplyDesignation = supply.designation;
      entry.supplyCode = supply.code;
      entry.unit = supply.unit;
      entry.quantity = qty;
      entry.receivedDate = receivedDate;
      entry.supplier = asOptionalString(supplier, 160);
      entry.observations = asOptionalString(observations, 400);
      entry.updatedAt = new Date().toISOString();

      if (computeSupplyStock(db, supply.id) < 0 || computeSupplyStock(db, prevSnapshot.supplyId) < 0) {
        Object.assign(entry, prevSnapshot);
        return {
          status: 400,
          body: { error: 'Modification refusée : cette correction rendrait le stock restant négatif.' },
        };
      }

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'MODIFICATION',
        entityType: 'ENTREE',
        entityId: entry.id,
        entityLabel: `${entry.entryNumber} — ${supply.designation}`,
        details: `Correction entrée ${entry.entryNumber} : ${prevSnapshot.quantity} → ${entry.quantity} ${supply.unit} (${entry.receivedDate}).`,
        canUndo: true,
        undoPayload: { kind: 'UPDATE_ENTRY', targetId: entry.id, previousData: prevSnapshot },
      });

      saveDatabase(db);
      return { status: 200, body: { workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });

    res.status(result.status).json(result.body);
  });

  app.delete('/api/entries/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const entryId = String(req.params.id || '');
    const reason = asOptionalString(req.body?.reason, 250) || 'Correction administrative';

    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const entry = db.entries.find((e) => e.id === entryId && !e.deletedAt);
      if (!entry) return { status: 404, body: { error: 'Entrée introuvable.' } };

      const stockAfterDelete = computeSupplyStock(db, entry.supplyId) - entry.quantity;
      if (stockAfterDelete < 0) {
        return {
          status: 400,
          body: {
            error: `Suppression impossible : retirer +${entry.quantity} ${entry.unit} entraînerait un stock négatif (${stockAfterDelete}). Supprimez ou ajustez d'abord les délivrances concernées.`,
          },
        };
      }

      entry.deletedAt = new Date().toISOString();
      entry.deletedBy = req.authUser!.fullName;
      entry.deletionReason = reason;

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'SUPPRESSION_LOGIQUE',
        entityType: 'ENTREE',
        entityId: entry.id,
        entityLabel: `${entry.entryNumber} — ${entry.supplyDesignation}`,
        details: `Suppression logique de l'entrée ${entry.entryNumber} (+${entry.quantity} ${entry.unit}). Motif : ${reason}.`,
        canUndo: true,
        undoPayload: { kind: 'DELETE_ENTRY', targetId: entry.id, previousData: null },
      });

      saveDatabase(db);
      return { status: 200, body: { workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });

    res.status(result.status).json(result.body);
  });

  app.post('/api/entries/:id/restore', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const entryId = String(req.params.id || '');
    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const entry = db.entries.find((e) => e.id === entryId && Boolean(e.deletedAt));
      if (!entry) return { status: 404, body: { error: 'Entrée supprimée introuvable.' } };

      entry.deletedAt = null;
      entry.deletedBy = null;
      entry.deletionReason = null;

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'RESTAURATION',
        entityType: 'ENTREE',
        entityId: entry.id,
        entityLabel: `${entry.entryNumber} — ${entry.supplyDesignation}`,
        details: `Restauration de l'entrée ${entry.entryNumber} (+${entry.quantity} ${entry.unit}).`,
        canUndo: false,
      });

      saveDatabase(db);
      return { status: 200, body: { workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });
    res.status(result.status).json(result.body);
  });

  // --- DELIVERIES (DÉLIVRANCES AUX SERVICES) ---
  app.post('/api/deliveries', requireAuth, async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    if (user.role !== 'ADMIN' && !user.permissions.canCreateDelivery) {
      res.status(403).json({ error: "Vous n'avez pas l'autorisation d'enregistrer des délivrances." });
      return;
    }
    const { supplyId, quantity, serviceId, responsibleName, deliveryDate, observations } = req.body || {};
    const qty = asPositiveInt(quantity);
    if (
      !isNonEmptyString(supplyId, 120) ||
      !isNonEmptyString(serviceId, 120) ||
      !isNonEmptyString(responsibleName, 140) ||
      qty === null ||
      !isValidIsoDate(deliveryDate)
    ) {
      res.status(400).json({
        error: 'Fourniture, quantité positive, service bénéficiaire, responsable et date valide sont obligatoires.',
      });
      return;
    }

    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const supply = db.supplies.find((s) => s.id === supplyId && !s.deletedAt);
      if (!supply) return { status: 404, body: { error: 'Fourniture introuvable.' } };

      const service = db.services.find((srv) => srv.id === serviceId && srv.active);
      if (!service) return { status: 404, body: { error: 'Service bénéficiaire introuvable ou inactif.' } };

      const available = computeSupplyStock(db, supply.id);
      if (qty > available) {
        return {
          status: 400,
          body: {
            error: `Délivrance bloquée : la quantité demandée (${qty} ${supply.unit}) dépasse le stock disponible (${available} ${supply.unit}).`,
          },
        };
      }

      db.counters.delivery += 1;
      const now = new Date().toISOString();
      const newDelivery: StockDelivery = {
        id: `del-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        dischargeNumber: formatDocNumber('DEC', db.counters.delivery),
        supplyId: supply.id,
        supplyDesignation: supply.designation,
        supplyCode: supply.code,
        quantity: qty,
        unit: supply.unit,
        serviceId: service.id,
        serviceName: service.name,
        responsibleName: responsibleName.trim(),
        deliveryDate,
        observations: asOptionalString(observations, 400),
        createdBy: user.fullName,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deletedBy: null,
        deletionReason: null,
      };
      db.deliveries.push(newDelivery);

      appendAuditLog(db, {
        userId: user.id,
        userName: user.fullName,
        actionType: 'CREATION',
        entityType: 'DELIVRANCE',
        entityId: newDelivery.id,
        entityLabel: `${newDelivery.dischargeNumber} — ${supply.designation}`,
        details: `Délivrance de -${qty} ${supply.unit} (${supply.designation}) au ${service.name} (${deliveryDate}).`,
        canUndo: true,
        undoPayload: { kind: 'CREATE_DELIVERY', targetId: newDelivery.id, previousData: null },
      });

      saveDatabase(db);
      return { status: 201, body: { workspace: buildWorkspaceResponse(db, user), createdId: newDelivery.id } };
    });

    res.status(result.status).json(result.body);
  });

  app.put('/api/deliveries/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const deliveryId = String(req.params.id || '');
    const { supplyId, quantity, serviceId, responsibleName, deliveryDate, observations } = req.body || {};
    const qty = asPositiveInt(quantity);
    if (
      !isNonEmptyString(supplyId, 120) ||
      !isNonEmptyString(serviceId, 120) ||
      !isNonEmptyString(responsibleName, 140) ||
      qty === null ||
      !isValidIsoDate(deliveryDate)
    ) {
      res.status(400).json({ error: 'Tous les champs obligatoires doivent être valides.' });
      return;
    }

    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const delivery = db.deliveries.find((d) => d.id === deliveryId && !d.deletedAt);
      if (!delivery) return { status: 404, body: { error: 'Délivrance introuvable.' } };

      const supply = db.supplies.find((s) => s.id === supplyId && !s.deletedAt);
      if (!supply) return { status: 404, body: { error: 'Fourniture introuvable.' } };

      const service = db.services.find((srv) => srv.id === serviceId);
      if (!service) return { status: 404, body: { error: 'Service introuvable.' } };

      const prevSnapshot = { ...delivery };
      delivery.supplyId = supply.id;
      delivery.supplyDesignation = supply.designation;
      delivery.supplyCode = supply.code;
      delivery.unit = supply.unit;
      delivery.quantity = qty;
      delivery.serviceId = service.id;
      delivery.serviceName = service.name;
      delivery.responsibleName = responsibleName.trim();
      delivery.deliveryDate = deliveryDate;
      delivery.observations = asOptionalString(observations, 400);
      delivery.updatedAt = new Date().toISOString();

      const remaining = computeSupplyStock(db, supply.id);
      if (remaining < 0) {
        Object.assign(delivery, prevSnapshot);
        return {
          status: 400,
          body: {
            error: `Correction refusée : le stock disponible pour "${supply.designation}" est insuffisant (manque ${Math.abs(remaining)} ${supply.unit}).`,
          },
        };
      }

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'MODIFICATION',
        entityType: 'DELIVRANCE',
        entityId: delivery.id,
        entityLabel: `${delivery.dischargeNumber} — ${supply.designation}`,
        details: `Correction délivrance ${delivery.dischargeNumber} : ${prevSnapshot.quantity} → ${delivery.quantity} ${supply.unit}, service ${delivery.serviceName}.`,
        canUndo: true,
        undoPayload: { kind: 'UPDATE_DELIVERY', targetId: delivery.id, previousData: prevSnapshot },
      });

      saveDatabase(db);
      return { status: 200, body: { workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });

    res.status(result.status).json(result.body);
  });

  app.delete('/api/deliveries/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const deliveryId = String(req.params.id || '');
    const reason = asOptionalString(req.body?.reason, 250) || 'Correction administrative';

    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const delivery = db.deliveries.find((d) => d.id === deliveryId && !d.deletedAt);
      if (!delivery) return { status: 404, body: { error: 'Délivrance introuvable.' } };

      delivery.deletedAt = new Date().toISOString();
      delivery.deletedBy = req.authUser!.fullName;
      delivery.deletionReason = reason;

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'SUPPRESSION_LOGIQUE',
        entityType: 'DELIVRANCE',
        entityId: delivery.id,
        entityLabel: `${delivery.dischargeNumber} — ${delivery.supplyDesignation}`,
        details: `Suppression logique de la délivrance ${delivery.dischargeNumber} (-${delivery.quantity} ${delivery.unit}). Motif : ${reason}.`,
        canUndo: true,
        undoPayload: { kind: 'DELETE_DELIVERY', targetId: delivery.id, previousData: null },
      });

      saveDatabase(db);
      return { status: 200, body: { workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });

    res.status(result.status).json(result.body);
  });

  app.post('/api/deliveries/:id/restore', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const deliveryId = String(req.params.id || '');
    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const delivery = db.deliveries.find((d) => d.id === deliveryId && Boolean(d.deletedAt));
      if (!delivery) return { status: 404, body: { error: 'Délivrance supprimée introuvable.' } };

      const available = computeSupplyStock(db, delivery.supplyId);
      if (available < delivery.quantity) {
        return {
          status: 400,
          body: {
            error: `Restauration impossible : stock disponible (${available}) inférieur à la quantité délivrée (${delivery.quantity}).`,
          },
        };
      }

      delivery.deletedAt = null;
      delivery.deletedBy = null;
      delivery.deletionReason = null;

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'RESTAURATION',
        entityType: 'DELIVRANCE',
        entityId: delivery.id,
        entityLabel: `${delivery.dischargeNumber} — ${delivery.supplyDesignation}`,
        details: `Restauration de la délivrance ${delivery.dischargeNumber} (-${delivery.quantity} ${delivery.unit}).`,
        canUndo: false,
      });

      saveDatabase(db);
      return { status: 200, body: { workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });

    res.status(result.status).json(result.body);
  });

  // --- SERVICES ---
  app.post('/api/services', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const { name, directorName } = req.body || {};
    if (!isNonEmptyString(name, 140)) {
      res.status(400).json({ error: 'Le nom du service est obligatoire.' });
      return;
    }

    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const exists = db.services.find((s) => s.name.toLowerCase() === name.trim().toLowerCase());
      if (exists) {
        return { status: 409, body: { error: `Le service "${exists.name}" existe déjà.` } };
      }
      db.counters.service += 1;
      const newService: AdminService = {
        id: `srv-${Date.now()}`,
        code: `SRV-${String(db.counters.service).padStart(2, '0')}`,
        name: name.trim(),
        directorName: asOptionalString(directorName, 140),
        active: true,
        createdAt: new Date().toISOString(),
      };
      db.services.push(newService);

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'CREATION',
        entityType: 'SERVICE',
        entityId: newService.id,
        entityLabel: newService.name,
        details: `Ajout du service "${newService.name}".`,
        canUndo: false,
      });

      saveDatabase(db);
      return { status: 201, body: { workspace: buildWorkspaceResponse(db, req.authUser!), createdId: newService.id } };
    });
    res.status(result.status).json(result.body);
  });

  app.put('/api/services/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const serviceId = String(req.params.id || '');
    const { name, directorName, active } = req.body || {};
    if (!isNonEmptyString(name, 140)) {
      res.status(400).json({ error: 'Le nom du service est obligatoire.' });
      return;
    }

    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const srv = db.services.find((s) => s.id === serviceId);
      if (!srv) return { status: 404, body: { error: 'Service introuvable.' } };
      const oldName = srv.name;
      srv.name = name.trim();
      srv.directorName = asOptionalString(directorName, 140);
      if (typeof active === 'boolean') srv.active = active;

      for (const d of db.deliveries) {
        if (d.serviceId === srv.id) {
          d.serviceName = srv.name;
        }
      }

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'MODIFICATION',
        entityType: 'SERVICE',
        entityId: srv.id,
        entityLabel: srv.name,
        details: `Modification service "${oldName}" → "${srv.name}".`,
        canUndo: false,
      });

      saveDatabase(db);
      return { status: 200, body: { workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });
    res.status(result.status).json(result.body);
  });

  app.delete('/api/services/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const serviceId = String(req.params.id || '');
    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const idx = db.services.findIndex((s) => s.id === serviceId);
      if (idx === -1) return { status: 404, body: { error: 'Service introuvable.' } };
      const srv = db.services[idx];
      const used = db.deliveries.some((d) => d.serviceId === serviceId);
      if (used) {
        srv.active = false;
      } else {
        db.services.splice(idx, 1);
      }

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'SUPPRESSION_LOGIQUE',
        entityType: 'SERVICE',
        entityId: srv.id,
        entityLabel: srv.name,
        details: used
          ? `Désactivation du service "${srv.name}" (historique conservé).`
          : `Suppression du service "${srv.name}".`,
        canUndo: false,
      });

      saveDatabase(db);
      return { status: 200, body: { workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });
    res.status(result.status).json(result.body);
  });

  // --- AUDIT UNDO ---
  app.post('/api/audit/undo-last', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const latestUndoable = db.auditLogs.find((l) => l.canUndo && !l.undoneAt);
      if (!latestUndoable) {
        return { status: 404, body: { error: 'Aucune opération récente annulable disponible.' } };
      }
      const outcome = applyUndoOperation(db, latestUndoable.id, req.authUser!);
      if (!outcome.ok) {
        return { status: 400, body: { error: outcome.error } };
      }
      saveDatabase(db);
      return { status: 200, body: { message: outcome.message, workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });
    res.status(result.status).json(result.body);
  });

  app.post('/api/audit/:id/undo', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const logId = String(req.params.id || '');
    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const outcome = applyUndoOperation(db, logId, req.authUser!);
      if (!outcome.ok) {
        return { status: 400, body: { error: outcome.error } };
      }
      saveDatabase(db);
      return { status: 200, body: { message: outcome.message, workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });
    res.status(result.status).json(result.body);
  });

  // --- SETTINGS (PARAMÈTRES) ---
  app.put('/api/settings', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const body = req.body || {};
    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const next: AdminSettings = {
        administrationName: isNonEmptyString(body.administrationName, 200)
          ? body.administrationName.trim()
          : db.settings.administrationName,
        managingServiceName: isNonEmptyString(body.managingServiceName, 200)
          ? body.managingServiceName.trim()
          : db.settings.managingServiceName,
        address: asOptionalString(body.address, 250),
        phone: asOptionalString(body.phone, 60),
        email: asOptionalString(body.email, 140),
        logoDataUrl:
          typeof body.logoDataUrl === 'string' &&
          (body.logoDataUrl === '' ||
            (/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(body.logoDataUrl) &&
              body.logoDataUrl.length <= 500_000))
            ? body.logoDataUrl
            : db.settings.logoDataUrl,
        primaryNavy:
          typeof body.primaryNavy === 'string' && /^#[0-9A-Fa-f]{6}$/.test(body.primaryNavy)
            ? body.primaryNavy
            : db.settings.primaryNavy,
        accentBlue:
          typeof body.accentBlue === 'string' && /^#[0-9A-Fa-f]{6}$/.test(body.accentBlue)
            ? body.accentBlue
            : db.settings.accentBlue,
        backgroundBlue:
          typeof body.backgroundBlue === 'string' && /^#[0-9A-Fa-f]{6}$/.test(body.backgroundBlue)
            ? body.backgroundBlue
            : db.settings.backgroundBlue,
        defaultMinThreshold:
          asNonNegativeInt(body.defaultMinThreshold) ?? db.settings.defaultMinThreshold,
        categories: Array.isArray(body.categories)
          ? body.categories
              .filter((c: unknown): c is string => typeof c === 'string' && c.trim().length > 0)
              .map((c: string) => c.trim().slice(0, 80))
              .slice(0, 40)
          : db.settings.categories,
        customTexts: (() => {
          if (!body.customTexts || typeof body.customTexts !== 'object' || Array.isArray(body.customTexts)) {
            return db.settings.customTexts || {};
          }
          const sanitized: Record<string, string> = {};
          const entries = Object.entries(body.customTexts as Record<string, unknown>).slice(0, 200);
          for (const [k, v] of entries) {
            if (
              k === '__proto__' ||
              k === 'constructor' ||
              k === 'prototype' ||
              !/^[a-zA-Z0-9_.-]{1,64}$/.test(k)
            ) {
              continue;
            }
            if (typeof v === 'string') {
              const trimmed = v.trim().slice(0, 300);
              if (trimmed.length > 0) {
                sanitized[k] = trimmed;
              }
            }
          }
          return sanitized;
        })(),
      };
      if (next.categories.length === 0) {
        next.categories = db.settings.categories;
      }

      db.settings = next;
      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'PARAMETRAGE',
        entityType: 'PARAMETRES',
        entityId: 'settings',
        entityLabel: 'Paramètres généraux',
        details: "Mise à jour des paramètres de l'administration, des seuils et des catégories.",
        canUndo: false,
      });

      saveDatabase(db);
      return { status: 200, body: { workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });
    res.status(result.status).json(result.body);
  });

  // --- USERS (GESTION DES UTILISATEURS) ---
  app.post('/api/users', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const { username, fullName, email, role, serviceName, password, permissions } = req.body || {};
    if (!isNonEmptyString(username, 60) || !isNonEmptyString(fullName, 120)) {
      res.status(400).json({ error: 'Identifiant et nom complet sont obligatoires.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Le mot de passe doit contenir au moins 6 caractères.' });
      return;
    }
    const cleanRole: UserRole = role === 'ADMIN' ? 'ADMIN' : 'USER';
    const cleanUsername = username.trim().toLowerCase();
    const cleanEmail = asOptionalString(email, 160).toLowerCase() || `${cleanUsername}@administration.gouv.fr`;

    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const dup = db.users.find(
        (u) => u.username.toLowerCase() === cleanUsername || u.email.toLowerCase() === cleanEmail,
      );
      if (dup) {
        return { status: 409, body: { error: 'Un compte avec cet identifiant ou cet e-mail existe déjà.' } };
      }

      const perms: UserPermissions =
        cleanRole === 'ADMIN'
          ? createDefaultPermissions('ADMIN')
          : {
              canCreateEntry: Boolean(permissions?.canCreateEntry),
              canCreateDelivery: permissions?.canCreateDelivery !== false,
              canPrintReports: permissions?.canPrintReports !== false,
            };

      const newUser: StoredUser = {
        id: `usr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        username: cleanUsername,
        fullName: fullName.trim(),
        email: cleanEmail,
        role: cleanRole,
        serviceName: asOptionalString(serviceName, 140) || 'Service administratif',
        active: true,
        permissions: perms,
        createdAt: new Date().toISOString(),
        passwordHash: hashPassword(password),
      };
      db.users.push(newUser);

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'CREATION',
        entityType: 'UTILISATEUR',
        entityId: newUser.id,
        entityLabel: `${newUser.fullName} (${newUser.role})`,
        details: `Création du compte "${newUser.username}" avec le rôle ${newUser.role === 'ADMIN' ? 'Administrateur' : 'Utilisateur'}.`,
        canUndo: false,
      });

      saveDatabase(db);
      return { status: 201, body: { workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });
    res.status(result.status).json(result.body);
  });

  app.put('/api/users/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const userId = String(req.params.id || '');
    const { fullName, email, role, serviceName, active, permissions, newPassword } = req.body || {};

    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const target = db.users.find((u) => u.id === userId);
      if (!target) return { status: 404, body: { error: 'Utilisateur introuvable.' } };

      const nextRole: UserRole = role === 'ADMIN' ? 'ADMIN' : 'USER';
      const nextActive = typeof active === 'boolean' ? active : target.active;
      if (target.role === 'ADMIN' && (nextRole !== 'ADMIN' || !nextActive)) {
        const otherActiveAdmins = db.users.filter((u) => u.id !== target.id && u.role === 'ADMIN' && u.active);
        if (otherActiveAdmins.length === 0) {
          return {
            status: 400,
            body: { error: 'Impossible de retirer ou désactiver le dernier administrateur actif.' },
          };
        }
      }

      if (isNonEmptyString(fullName, 120)) target.fullName = fullName.trim();
      if (isNonEmptyString(email, 160)) target.email = email.trim().toLowerCase();
      if (typeof serviceName === 'string') target.serviceName = serviceName.trim();
      target.role = nextRole;
      target.active = nextActive;
      target.permissions =
        nextRole === 'ADMIN'
          ? createDefaultPermissions('ADMIN')
          : {
              canCreateEntry: Boolean(permissions?.canCreateEntry),
              canCreateDelivery: Boolean(permissions?.canCreateDelivery),
              canPrintReports: Boolean(permissions?.canPrintReports),
            };
      if (typeof newPassword === 'string' && newPassword.length > 0) {
        if (newPassword.length < 6 || newPassword.length > 128) {
          return { status: 400, body: { error: 'Le nouveau mot de passe doit contenir au moins 6 caractères.' } };
        }
        target.passwordHash = hashPassword(newPassword);
      }

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'MODIFICATION',
        entityType: 'UTILISATEUR',
        entityId: target.id,
        entityLabel: target.fullName,
        details: `Mise à jour des droits du compte "${target.username}" (${target.role === 'ADMIN' ? 'Administrateur' : 'Utilisateur'}).`,
        canUndo: false,
      });

      saveDatabase(db);
      return { status: 200, body: { workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });
    res.status(result.status).json(result.body);
  });

  app.delete('/api/users/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const userId = String(req.params.id || '');
    const result = await withStoreLock(() => {
      const db = loadDatabase();
      if (req.authUser!.id === userId) {
        return { status: 400, body: { error: 'Vous ne pouvez pas supprimer votre propre compte connecté.' } };
      }
      const idx = db.users.findIndex((u) => u.id === userId);
      if (idx === -1) return { status: 404, body: { error: 'Utilisateur introuvable.' } };
      const target = db.users[idx];
      if (target.role === 'ADMIN') {
        const otherAdmins = db.users.filter((u) => u.id !== target.id && u.role === 'ADMIN' && u.active);
        if (otherAdmins.length === 0) {
          return { status: 400, body: { error: 'Impossible de supprimer le dernier administrateur actif.' } };
        }
      }
      db.users.splice(idx, 1);

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'SUPPRESSION_LOGIQUE',
        entityType: 'UTILISATEUR',
        entityId: target.id,
        entityLabel: target.fullName,
        details: `Suppression du compte utilisateur "${target.username}".`,
        canUndo: false,
      });

      saveDatabase(db);
      return { status: 200, body: { workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });
    res.status(result.status).json(result.body);
  });

  // --- BACKUP & RESTORE ---
  app.get('/api/backup', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    res.json({
      exportedAt: new Date().toISOString(),
      version: db.version,
      counters: db.counters,
      settings: db.settings,
      services: db.services,
      supplies: db.supplies,
      entries: db.entries,
      deliveries: db.deliveries,
      auditLogs: db.auditLogs,
    });
  });

  app.post('/api/restore', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const backup = req.body || {};
    if (
      !Array.isArray(backup.supplies) ||
      !Array.isArray(backup.entries) ||
      !Array.isArray(backup.deliveries) ||
      !Array.isArray(backup.services) ||
      typeof backup.settings !== 'object' ||
      backup.settings === null
    ) {
      res.status(400).json({ error: 'Fichier de sauvegarde invalide ou incomplet.' });
      return;
    }

    const result = await withStoreLock(() => {
      const currentDb = loadDatabase();
      const restored: DatabaseState = {
        version: Number(backup.version) || 1,
        counters: {
          supply: Number(backup.counters?.supply) || backup.supplies.length,
          entry: Number(backup.counters?.entry) || backup.entries.length,
          delivery: Number(backup.counters?.delivery) || backup.deliveries.length,
          service: Number(backup.counters?.service) || backup.services.length,
        },
        settings: {
          ...currentDb.settings,
          ...backup.settings,
        },
        users: currentDb.users, // Keep active user credentials intact
        services: backup.services,
        supplies: backup.supplies,
        entries: backup.entries,
        deliveries: backup.deliveries,
        auditLogs: Array.isArray(backup.auditLogs) ? backup.auditLogs : currentDb.auditLogs,
      };

      appendAuditLog(restored, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'PARAMETRAGE',
        entityType: 'SAUVEGARDE',
        entityId: 'restore',
        entityLabel: 'Restauration de sauvegarde',
        details: `Restauration d'une sauvegarde complète (${restored.supplies.length} fournitures, ${restored.entries.length} entrées, ${restored.deliveries.length} délivrances).`,
        canUndo: false,
      });

      saveDatabase(restored);
      return { status: 200, body: { workspace: buildWorkspaceResponse(restored, req.authUser!) } };
    });

    res.status(result.status).json(result.body);
  });

  app.post('/api/history/clear', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const result = await withStoreLock(() => {
      const db = loadDatabase();
      const clearedEntries = db.entries.length;
      const clearedDeliveries = db.deliveries.length;
      db.entries = [];
      db.deliveries = [];
      db.counters.entry = 0;
      db.counters.delivery = 0;

      appendAuditLog(db, {
        userId: req.authUser!.id,
        userName: req.authUser!.fullName,
        actionType: 'SUPPRESSION_LOGIQUE',
        entityType: 'PARAMETRES',
        entityId: 'history-clear',
        entityLabel: 'Historique des opérations',
        details: `Vidage complet de l'historique des opérations (${clearedEntries} entrée(s) et ${clearedDeliveries} délivrance(s) effacée(s)).`,
        canUndo: false,
      });

      saveDatabase(db);
      return { status: 200, body: { workspace: buildWorkspaceResponse(db, req.authUser!) } };
    });

    res.status(result.status).json(result.body);
  });

  // --- VITE / STATIC SERVING ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Serveur administratif démarré sur http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Erreur critique au démarrage du serveur :', err);
  process.exit(1);
});
