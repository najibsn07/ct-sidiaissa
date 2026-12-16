import React, { useState } from 'react';
import { Edit3, Plus, ShieldCheck, Trash2, UserCheck, Users, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatFrenchDateTime } from '../lib/exports';
import { tLabel } from '../lib/labels';
import type { TextKey } from '../lib/labels';
import type { UserAccount, UserRole, WorkspaceSnapshot } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { EditableText } from './EditableText';

interface UsersViewProps {
  workspace: WorkspaceSnapshot;
  currentUser: UserAccount;
  adminEditMode: boolean;
  onWorkspaceUpdate: (ws: WorkspaceSnapshot, notice?: string) => void;
  onSaveText: (key: TextKey, value: string) => Promise<void>;
}

export function UsersView({
  workspace,
  currentUser,
  adminEditMode,
  onWorkspaceUpdate,
  onSaveText,
}: UsersViewProps) {
  const isAdmin = currentUser.role === 'ADMIN';
  const canInlineEdit = isAdmin && adminEditMode;

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('USER');
  const [serviceName, setServiceName] = useState(workspace.services[0]?.name || 'Service administratif');
  const [password, setPassword] = useState('');
  const [active, setActive] = useState(true);
  const [canCreateEntry, setCanCreateEntry] = useState(false);
  const [canCreateDelivery, setCanCreateDelivery] = useState(true);
  const [canPrintReports, setCanPrintReports] = useState(true);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserAccount | null>(null);
  const [deleting, setDeleting] = useState(false);

  if (!isAdmin) {
    return (
      <div className="bg-white border border-[#D4E2F0] rounded-lg p-6 space-y-3">
        <div className="flex items-center gap-2 text-[#17365D] font-semibold">
          <UserCheck className="w-5 h-5 text-[#2563A6]" />
          <span>Mon profil utilisateur</span>
        </div>
        <div className="text-sm text-slate-700 space-y-1">
          <p><strong>Nom :</strong> {currentUser.fullName}</p>
          <p><strong>Identifiant :</strong> {currentUser.username}</p>
          <p><strong>Service :</strong> {currentUser.serviceName}</p>
          <p><strong>Niveau d'accès :</strong> Utilisateur</p>
          <p>
            <strong>Autorisations accordées :</strong>{' '}
            {[
              currentUser.permissions.canCreateEntry && 'Enregistrement des entrées',
              currentUser.permissions.canCreateDelivery && 'Enregistrement des délivrances',
              currentUser.permissions.canPrintReports && 'Impression des documents',
            ]
              .filter(Boolean)
              .join(' · ') || 'Consultation uniquement'}
          </p>
        </div>
      </div>
    );
  }

  function openCreateModal() {
    setEditingUser(null);
    setUsername('');
    setFullName('');
    setEmail('');
    setRole('USER');
    setServiceName(workspace.services[0]?.name || 'Service administratif');
    setPassword('');
    setActive(true);
    setCanCreateEntry(false);
    setCanCreateDelivery(true);
    setCanPrintReports(true);
    setError(null);
    setFormOpen(true);
  }

  function openEditModal(u: UserAccount) {
    setEditingUser(u);
    setUsername(u.username);
    setFullName(u.fullName);
    setEmail(u.email);
    setRole(u.role);
    setServiceName(u.serviceName);
    setPassword('');
    setActive(u.active);
    setCanCreateEntry(u.permissions.canCreateEntry);
    setCanCreateDelivery(u.permissions.canCreateDelivery);
    setCanPrintReports(u.permissions.canPrintReports);
    setError(null);
    setFormOpen(true);
  }

  async function handleSaveUser(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      if (editingUser) {
        const res = await apiRequest<{ workspace: WorkspaceSnapshot }>(`/api/users/${editingUser.id}`, {
          method: 'PUT',
          body: {
            fullName,
            email,
            role,
            serviceName,
            active,
            newPassword: password || undefined,
            permissions: { canCreateEntry, canCreateDelivery, canPrintReports },
          },
        });
        onWorkspaceUpdate(res.workspace, `Compte "${fullName}" mis à jour.`);
      } else {
        if (password.length < 6) {
          setError('Le mot de passe doit contenir au moins 6 caractères.');
          setSaving(false);
          return;
        }
        const res = await apiRequest<{ workspace: WorkspaceSnapshot }>('/api/users', {
          method: 'POST',
          body: {
            username,
            fullName,
            email,
            role,
            serviceName,
            password,
            permissions: { canCreateEntry, canCreateDelivery, canPrintReports },
          },
        });
        onWorkspaceUpdate(res.workspace, `Utilisateur "${fullName}" créé.`);
      }
      setFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiRequest<{ workspace: WorkspaceSnapshot }>(`/api/users/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      onWorkspaceUpdate(res.workspace, `Compte "${deleteTarget.fullName}" supprimé.`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[#17365D] flex items-center gap-2">
            <Users className="w-4 h-4 text-[#2563A6]" />
            <EditableText
              value={tLabel(workspace.settings, 'users.headerTitle')}
              canEdit={canInlineEdit}
              onSave={(v) => onSaveText('users.headerTitle', v)}
            />
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            <EditableText
              value={tLabel(workspace.settings, 'users.headerSub')}
              canEdit={canInlineEdit}
              multiline
              onSave={(v) => onSaveText('users.headerSub', v)}
            />
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="px-4 py-2 text-sm font-semibold text-white bg-[#2563A6] hover:bg-[#1d518a] rounded flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Créer un utilisateur</span>
        </button>
      </div>

      {error && !formOpen && (
        <div className="p-3 rounded bg-red-50 border border-red-200 text-sm text-[#D64545]">{error}</div>
      )}

      <div className="bg-white border border-[#D4E2F0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#17365D] text-white text-xs font-semibold">
                <th className="py-3 px-4">Nom complet</th>
                <th className="py-3 px-4">Identifiant</th>
                <th className="py-3 px-4">Service</th>
                <th className="py-3 px-4">Rôle</th>
                <th className="py-3 px-4">Autorisations</th>
                <th className="py-3 px-4">Statut</th>
                <th className="py-3 px-4">Créé le</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {workspace.users.map((u) => (
                <tr key={u.id} className="hover:bg-[#EAF2F8]/45">
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-slate-900">{u.fullName}</div>
                    <div className="text-xs text-slate-500">{u.email}</div>
                  </td>
                  <td className="py-2.5 px-4 font-mono-tabular text-slate-700">{u.username}</td>
                  <td className="py-2.5 px-4 text-slate-700">{u.serviceName}</td>
                  <td className="py-2.5 px-4">
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        u.role === 'ADMIN' ? 'text-[#17365D]' : 'text-[#2563A6]'
                      }`}
                    >
                      {u.role === 'ADMIN' && <ShieldCheck className="w-3.5 h-3.5" />}
                      {u.role === 'ADMIN' ? 'Administrateur' : 'Utilisateur'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">
                    {u.role === 'ADMIN'
                      ? 'Accès complet et corrections'
                      : [
                          u.permissions.canCreateEntry && 'Entrées',
                          u.permissions.canCreateDelivery && 'Délivrances',
                          u.permissions.canPrintReports && 'Impression',
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Consultation seule'}
                  </td>
                  <td className="py-2.5 px-4">
                    <span className={`text-xs font-semibold ${u.active ? 'text-[#219653]' : 'text-[#D64545]'}`}>
                      {u.active ? 'Actif' : 'Désactivé'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-500">
                    {formatFrenchDateTime(u.createdAt)}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(u)}
                        className="p-1.5 text-slate-600 hover:text-[#2563A6] hover:bg-slate-100 rounded cursor-pointer"
                        title="Modifier"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      {u.id !== currentUser.id && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(u)}
                          className="p-1.5 text-slate-600 hover:text-[#D64545] hover:bg-red-50 rounded cursor-pointer"
                          title="Supprimer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit User Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleSaveUser} className="w-full max-w-lg max-h-[92vh] flex flex-col bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 sm:px-5 py-4 bg-[#17365D] text-white flex items-center justify-between shrink-0">
              <h3 className="text-base font-semibold">
                {editingUser ? `Modifier le compte : ${editingUser.username}` : 'Nouveau compte utilisateur'}
              </h3>
              <button type="button" onClick={() => setFormOpen(false)} className="p-1 text-blue-100 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              {error && (
                <div className="p-3 rounded bg-red-50 border border-red-200 text-sm text-[#D64545]">{error}</div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nom complet *</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Identifiant *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingUser)}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Service rattaché</label>
                  <select
                    value={serviceName}
                    onChange={(e) => setServiceName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white"
                  >
                    {workspace.services.map((srv) => (
                      <option key={srv.id} value={srv.name}>
                        {srv.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Niveau d'accès</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white"
                  >
                    <option value="USER">Utilisateur</option>
                    <option value="ADMIN">Administrateur</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {editingUser ? 'Nouveau mot de passe (facultatif)' : 'Mot de passe * (min. 6 car.)'}
                  </label>
                  <input
                    type="password"
                    required={!editingUser}
                    minLength={editingUser ? undefined : 6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
                  />
                </div>
              </div>

              {role === 'USER' && (
                <div className="p-3.5 bg-[#EAF2F8]/60 border border-[#D4E2F0] rounded space-y-2">
                  <p className="text-xs font-semibold text-[#17365D]">Autorisations accordées à cet utilisateur :</p>
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input type="checkbox" checked={canCreateEntry} onChange={(e) => setCanCreateEntry(e.target.checked)} />
                    <span>Enregistrer des entrées de stock</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input type="checkbox" checked={canCreateDelivery} onChange={(e) => setCanCreateDelivery(e.target.checked)} />
                    <span>Enregistrer des délivrances aux services</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input type="checkbox" checked={canPrintReports} onChange={(e) => setCanPrintReports(e.target.checked)} />
                    <span>Imprimer et exporter les rapports</span>
                  </label>
                </div>
              )}

              {editingUser && (
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                  <span>Compte actif (autorisé à se connecter)</span>
                </label>
              )}
            </div>

            <div className="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-end gap-2 shrink-0">
              <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-sm border border-slate-300 rounded bg-white cursor-pointer">
                Annuler
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold text-white bg-[#2563A6] rounded cursor-pointer">
                {saving ? 'Enregistrement...' : editingUser ? 'Mettre à jour' : 'Créer le compte'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Supprimer ce compte utilisateur ?"
        message={`Voulez-vous supprimer définitivement le compte "${deleteTarget?.fullName}" (${deleteTarget?.username}) ?`}
        confirmLabel="Supprimer l'utilisateur"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
