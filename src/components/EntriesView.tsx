import React, { useMemo, useState } from 'react';
import {
  ArchiveRestore,
  ArrowDownToLine,
  Edit3,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatFrenchDate } from '../lib/exports';
import { tLabel } from '../lib/labels';
import type { TextKey } from '../lib/labels';
import type { StockEntry, UserAccount, WorkspaceSnapshot } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { EditableLabelButton, EditableText } from './EditableText';

interface EntriesViewProps {
  workspace: WorkspaceSnapshot;
  currentUser: UserAccount;
  adminEditMode: boolean;
  onWorkspaceUpdate: (ws: WorkspaceSnapshot, notice?: string) => void;
  onSaveText: (key: TextKey, value: string) => Promise<void>;
}

export function EntriesView({
  workspace,
  currentUser,
  adminEditMode,
  onWorkspaceUpdate,
  onSaveText,
}: EntriesViewProps) {
  const isAdmin = currentUser.role === 'ADMIN';
  const canInlineEdit = isAdmin && adminEditMode;
  const canCreate = isAdmin || currentUser.permissions.canCreateEntry;

  const activeSupplies = useMemo(
    () => workspace.supplies.filter((s) => !s.deletedAt),
    [workspace.supplies],
  );

  // Create form state
  const [supplyId, setSupplyId] = useState(activeSupplies[0]?.id || '');
  const [quantity, setQuantity] = useState('');
  const [receivedDate, setReceivedDate] = useState(new Date().toISOString().slice(0, 10));
  const [supplier, setSupplier] = useState('');
  const [observations, setObservations] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [showDeleted, setShowDeleted] = useState(false);

  // Edit modal (Admin mode)
  const [editingEntry, setEditingEntry] = useState<StockEntry | null>(null);
  const [editSupplyId, setEditSupplyId] = useState('');
  const [editQty, setEditQty] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editSupplier, setEditSupplier] = useState('');
  const [editObs, setEditObs] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<StockEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const selectedSupply = activeSupplies.find((s) => s.id === supplyId) || activeSupplies[0];

  const nextEntryNumber = useMemo(() => {
    const year = new Date().getFullYear();
    const num = workspace.entries.length + 1;
    return `ENT-${year}-${String(num).padStart(3, '0')}`;
  }, [workspace.entries.length]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.entries.filter((e) => {
      if (!showDeleted && e.deletedAt) return false;
      if (
        q &&
        !e.entryNumber.toLowerCase().includes(q) &&
        !e.supplyDesignation.toLowerCase().includes(q) &&
        !e.supplier.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [workspace.entries, search, showDeleted]);

  async function handleCreateEntry(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const targetSupplyId = selectedSupply?.id || supplyId;
    const qty = Number(quantity);
    if (!targetSupplyId) {
      setError('Veuillez sélectionner une fourniture.');
      return;
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      setError('La quantité reçue doit être un entier strictement positif.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ workspace: WorkspaceSnapshot }>('/api/entries', {
        method: 'POST',
        body: {
          supplyId: targetSupplyId,
          quantity: qty,
          receivedDate,
          supplier,
          observations,
        },
      });
      setQuantity('');
      setSupplier('');
      setObservations('');
      onWorkspaceUpdate(res.workspace, `Entrée enregistrée (+${qty} ${selectedSupply?.unit || ''}). Stock mis à jour.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'enregistrement.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleResetEntryForm() {
    setSupplyId(activeSupplies[0]?.id || '');
    setQuantity('');
    setReceivedDate(new Date().toISOString().slice(0, 10));
    setSupplier('');
    setObservations('');
    setError(null);
  }

  function openEditModal(entry: StockEntry) {
    setEditingEntry(entry);
    setEditSupplyId(entry.supplyId);
    setEditQty(String(entry.quantity));
    setEditDate(entry.receivedDate);
    setEditSupplier(entry.supplier);
    setEditObs(entry.observations);
    setEditError(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingEntry) return;
    setEditError(null);
    const qty = Number(editQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      setEditError('La quantité doit être un entier positif.');
      return;
    }
    setSavingEdit(true);
    try {
      const res = await apiRequest<{ workspace: WorkspaceSnapshot }>(`/api/entries/${editingEntry.id}`, {
        method: 'PUT',
        body: {
          supplyId: editSupplyId,
          quantity: qty,
          receivedDate: editDate,
          supplier: editSupplier,
          observations: editObs,
        },
      });
      setEditingEntry(null);
      onWorkspaceUpdate(res.workspace, `Entrée ${editingEntry.entryNumber} corrigée et stock recalculé.`);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Correction refusée.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmDelete(reason?: string) {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await apiRequest<{ workspace: WorkspaceSnapshot }>(`/api/entries/${deleteTarget.id}`, {
        method: 'DELETE',
        body: { reason },
      });
      onWorkspaceUpdate(res.workspace, `Entrée ${deleteTarget.entryNumber} supprimée logiquement et stock recalculé.`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  async function handleRestore(entry: StockEntry) {
    try {
      const res = await apiRequest<{ workspace: WorkspaceSnapshot }>(`/api/entries/${entry.id}/restore`, {
        method: 'POST',
      });
      onWorkspaceUpdate(res.workspace, `Entrée ${entry.entryNumber} restaurée.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restauration impossible.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Entry Form */}
      {canCreate ? (
        <section className="bg-white border border-[#D4E2F0] rounded-lg overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 bg-[#17365D] text-white flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ArrowDownToLine className="w-4 h-4 text-[#EAF2F8] shrink-0" />
              <h3 className="text-sm font-semibold">
                <EditableText
                  value={tLabel(workspace.settings, 'entries.formTitle')}
                  canEdit={canInlineEdit}
                  darkSurface
                  onSave={(v) => onSaveText('entries.formTitle', v)}
                />
              </h3>
            </div>
            <span className="text-xs font-mono-tabular text-blue-200">N° auto : {nextEntryNumber}</span>
          </div>

          <form onSubmit={handleCreateEntry} className="p-4 sm:p-5 space-y-4">
            {error && (
              <div className="p-3 rounded bg-red-50 border border-red-200 text-sm text-[#D64545]">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Désignation de la fourniture *
                </label>
                <select
                  value={selectedSupply?.id || ''}
                  onChange={(e) => setSupplyId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white focus:outline-none focus:border-[#2563A6]"
                >
                  {activeSupplies.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.designation} (Stock actuel : {s.remainingStock} {s.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Quantité reçue *
                </label>
                <div className="flex">
                  <input
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-l focus:outline-none focus:border-[#2563A6]"
                  />
                  <span className="px-3 py-2 text-xs font-medium bg-slate-100 border border-l-0 border-slate-300 rounded-r text-slate-600 flex items-center">
                    {selectedSupply?.unit || 'Unité'}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Date de réception *
                </label>
                <input
                  type="date"
                  required
                  value={receivedDate}
                  onChange={(e) => setReceivedDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Provenance ou fournisseur (facultatif)
                </label>
                <input
                  type="text"
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  placeholder="Ex. : Papeterie Centrale, Marché public n°..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Observations
                </label>
                <input
                  type="text"
                  value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  placeholder="N° bon de livraison, remarques..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
              <p className="text-xs text-slate-500">
                Stock après validation :{' '}
                <span className="font-mono-tabular font-semibold text-[#219653]">
                  {selectedSupply
                    ? selectedSupply.remainingStock + (Number(quantity) > 0 ? Number(quantity) : 0)
                    : 0}{' '}
                  {selectedSupply?.unit}
                </span>
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleResetEntryForm}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Annuler
                </button>
                {submitting ? (
                  <button
                    type="submit"
                    disabled
                    className="px-4 py-2 text-sm font-semibold text-white bg-[#219653] rounded flex items-center gap-2 opacity-60"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Enregistrement...</span>
                  </button>
                ) : (
                  <EditableLabelButton
                    type="submit"
                    value={tLabel(workspace.settings, 'entries.submitButton')}
                    canEdit={canInlineEdit}
                    onSave={(v) => onSaveText('entries.submitButton', v)}
                    icon={<Plus className="w-4 h-4 shrink-0" />}
                    className="px-4 py-2 text-sm font-semibold text-white bg-[#219653] hover:bg-[#1a7c43] rounded flex items-center gap-2 cursor-pointer"
                  />
                )}
              </div>
            </div>
          </form>
        </section>
      ) : (
        <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 text-sm text-slate-600">
          Votre profil est configuré en consultation seule pour les entrées de stock. Contactez l'administrateur pour activer l'autorisation de saisie.
        </div>
      )}

      {/* Entries Register Table */}
      <section className="bg-white border border-[#D4E2F0] rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="relative flex-1 min-w-0 w-full sm:max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par n° d'entrée, fourniture, fournisseur..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
            />
          </div>

          {isAdmin && (
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showDeleted}
                onChange={(e) => setShowDeleted(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Inclure les entrées supprimées (corbeille)</span>
            </label>
          )}
        </div>

        {error && !canCreate && (
          <div className="m-4 p-3 rounded bg-red-50 border border-red-200 text-sm text-[#D64545]">
            {error}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">N° Entrée</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Fourniture</th>
                <th className="py-3 px-4 text-right">Quantité</th>
                <th className="py-3 px-4">Provenance / Fournisseur</th>
                <th className="py-3 px-4">Observations</th>
                <th className="py-3 px-4">Enregistré par</th>
                {isAdmin && <th className="py-3 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredEntries.map((entry) => (
                <tr
                  key={entry.id}
                  className={entry.deletedAt ? 'bg-red-50/40 text-slate-400 line-through' : 'hover:bg-[#EAF2F8]/45'}
                >
                  <td className="py-2.5 px-4 font-mono-tabular font-semibold text-[#17365D]">
                    {entry.entryNumber}
                  </td>
                  <td className="py-2.5 px-4 font-mono-tabular text-slate-700">
                    {formatFrenchDate(entry.receivedDate)}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">
                    {entry.supplyCode} · {entry.supplyDesignation}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-[#219653]">
                    +{entry.quantity} {entry.unit}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700">{entry.supplier || '—'}</td>
                  <td className="py-2.5 px-4 text-slate-600 max-w-xs truncate">{entry.observations || '—'}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{entry.createdBy}</td>
                  {isAdmin && (
                    <td className="py-2.5 px-4 text-right">
                      {!entry.deletedAt ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(entry)}
                            className="p-1.5 text-slate-600 hover:text-[#2563A6] hover:bg-slate-100 rounded cursor-pointer"
                            title={adminEditMode ? 'Corriger cette entrée' : 'Modifier'}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(entry)}
                            className="p-1.5 text-slate-600 hover:text-[#D64545] hover:bg-red-50 rounded cursor-pointer"
                            title="Supprimer (logique)"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRestore(entry)}
                          className="p-1.5 text-[#219653] hover:bg-green-50 rounded cursor-pointer"
                          title="Restaurer cette entrée"
                        >
                          <ArchiveRestore className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {filteredEntries.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 8 : 7} className="py-8 text-center text-sm text-slate-500">
                    Aucune entrée de stock trouvée.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Edit Modal */}
      {editingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleSaveEdit} className="w-full max-w-lg max-h-[92vh] flex flex-col bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 sm:px-5 py-4 bg-[#17365D] text-white flex items-center justify-between shrink-0">
              <h3 className="text-base font-semibold">
                Corriger l'entrée {editingEntry.entryNumber}
              </h3>
              <button type="button" onClick={() => setEditingEntry(null)} className="p-1 text-blue-100 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              {editError && (
                <div className="p-3 rounded bg-red-50 border border-red-200 text-sm text-[#D64545]">{editError}</div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Fourniture</label>
                <select
                  value={editSupplyId}
                  onChange={(e) => setEditSupplyId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white"
                >
                  {activeSupplies.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.designation} ({s.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Quantité reçue</label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={editQty}
                    onChange={(e) => setEditQty(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date de réception</label>
                  <input
                    type="date"
                    required
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Provenance / fournisseur</label>
                <input
                  type="text"
                  value={editSupplier}
                  onChange={(e) => setEditSupplier(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Observations</label>
                <input
                  type="text"
                  value={editObs}
                  onChange={(e) => setEditObs(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
                />
              </div>
            </div>
            <div className="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-end gap-2 shrink-0">
              <button type="button" onClick={() => setEditingEntry(null)} className="px-4 py-2 text-sm border border-slate-300 rounded bg-white cursor-pointer">
                Annuler
              </button>
              <button type="submit" disabled={savingEdit} className="px-4 py-2 text-sm font-semibold text-white bg-[#2563A6] rounded cursor-pointer">
                {savingEdit ? 'Recalcul...' : 'Enregistrer la correction'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Supprimer cette entrée de stock ?"
        message={`Confirmez-vous la suppression logique de l'entrée ${deleteTarget?.entryNumber} (+${deleteTarget?.quantity} ${deleteTarget?.unit} de ${deleteTarget?.supplyDesignation}) ? Le stock restant sera recalculé immédiatement.`}
        confirmLabel="Supprimer et recalculer"
        requireReason
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
