import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  Edit3,
  Eye,
  PackageCheck,
  PackageX,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatFrenchDate } from '../lib/exports';
import { tLabel } from '../lib/labels';
import type { TextKey } from '../lib/labels';
import type { SupplyWithStock, UserAccount, WorkspaceSnapshot } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { EditableLabelButton, EditableText } from './EditableText';

interface SuppliesViewProps {
  workspace: WorkspaceSnapshot;
  currentUser: UserAccount;
  adminEditMode: boolean;
  onWorkspaceUpdate: (ws: WorkspaceSnapshot, notice?: string) => void;
  onSaveText: (key: TextKey, value: string) => Promise<void>;
}

const COMMON_UNITS = ['Unité', 'Pièce', 'Ramette', 'Boîte', 'Paquet', 'Carton', 'Lot', 'Flacon'];

export function SuppliesView({
  workspace,
  currentUser,
  adminEditMode,
  onWorkspaceUpdate,
  onSaveText,
}: SuppliesViewProps) {
  const isAdmin = currentUser.role === 'ADMIN';
  const canInlineEdit = isAdmin && adminEditMode;
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('TOUTES');
  const [showArchived, setShowArchived] = useState(false);

  // Add / Edit Form Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SupplyWithStock | null>(null);
  const [designation, setDesignation] = useState('');
  const [category, setCategory] = useState(workspace.settings.categories[0] || 'Papeterie');
  const [unit, setUnit] = useState('Unité');
  const [initialStock, setInitialStock] = useState('0');
  const [minAlertQty, setMinAlertQty] = useState(String(workspace.settings.defaultMinThreshold));
  const [observations, setObservations] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Detail modal (Fiche individuelle)
  const [inspectItem, setInspectItem] = useState<SupplyWithStock | null>(null);

  // Delete confirmation & action errors
  const [deleteTarget, setDeleteTarget] = useState<SupplyWithStock | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const filteredSupplies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.supplies.filter((s) => {
      if (!showArchived && s.deletedAt) return false;
      if (categoryFilter !== 'TOUTES' && s.category !== categoryFilter) return false;
      if (q && !s.designation.toLowerCase().includes(q) && !s.code.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [workspace.supplies, search, categoryFilter, showArchived]);

  const nextAutoCode = useMemo(() => {
    const maxNum = workspace.supplies.reduce((max, s) => {
      const n = parseInt(s.code, 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 0);
    return String(maxNum + 1).padStart(3, '0');
  }, [workspace.supplies]);

  function openCreateForm() {
    setEditingItem(null);
    setDesignation('');
    setCategory(workspace.settings.categories[0] || 'Papeterie');
    setUnit('Unité');
    setInitialStock('0');
    setMinAlertQty(String(workspace.settings.defaultMinThreshold));
    setObservations('');
    setFormError(null);
    setFormOpen(true);
  }

  function openEditForm(item: SupplyWithStock) {
    setEditingItem(item);
    setDesignation(item.designation);
    setCategory(item.category);
    setUnit(item.unit);
    setInitialStock(String(item.initialStock));
    setMinAlertQty(String(item.minAlertQty));
    setObservations(item.observations);
    setFormError(null);
    setFormOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const initVal = Number(initialStock);
    const minVal = Number(minAlertQty);
    if (!designation.trim()) {
      setFormError('La désignation est obligatoire.');
      return;
    }
    if (!Number.isInteger(initVal) || initVal < 0 || !Number.isInteger(minVal) || minVal < 0) {
      setFormError('Les quantités doivent être des nombres entiers positifs ou nuls.');
      return;
    }

    setSaving(true);
    try {
      if (editingItem) {
        const res = await apiRequest<{ workspace: WorkspaceSnapshot }>(`/api/supplies/${editingItem.id}`, {
          method: 'PUT',
          body: {
            designation: designation.trim(),
            category,
            unit,
            initialStock: initVal,
            minAlertQty: minVal,
            observations,
          },
        });
        onWorkspaceUpdate(res.workspace, `Fourniture "${designation.trim()}" mise à jour.`);
      } else {
        const res = await apiRequest<{ workspace: WorkspaceSnapshot }>('/api/supplies', {
          method: 'POST',
          body: {
            designation: designation.trim(),
            category,
            unit,
            initialStock: initVal,
            minAlertQty: minVal,
            observations,
          },
        });
        onWorkspaceUpdate(res.workspace, `Fourniture "${designation.trim()}" ajoutée au catalogue.`);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiRequest<{ workspace: WorkspaceSnapshot }>(`/api/supplies/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      onWorkspaceUpdate(res.workspace, `Fourniture "${deleteTarget.designation}" archivée.`);
      setDeleteTarget(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Suppression impossible.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  async function handleRestore(item: SupplyWithStock) {
    setActionError(null);
    try {
      const res = await apiRequest<{ workspace: WorkspaceSnapshot }>(`/api/supplies/${item.id}/restore`, {
        method: 'POST',
      });
      onWorkspaceUpdate(res.workspace, `Fourniture "${item.designation}" restaurée.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Restauration impossible.');
    }
  }

  const itemOperations = useMemo(() => {
    if (!inspectItem) return [];
    return workspace.operationsHistory.filter(
      (op) => op.supplyId === inspectItem.id && !op.deletedAt,
    );
  }, [inspectItem, workspace.operationsHistory]);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-0 w-full sm:min-w-[220px] sm:max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par code ou désignation..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full sm:w-auto max-w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white focus:outline-none focus:border-[#2563A6]"
          >
            <option value="TOUTES">Toutes les catégories</option>
            {workspace.settings.categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          {isAdmin && (
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Afficher les fournitures archivées</span>
            </label>
          )}
        </div>

        {isAdmin && (
          <EditableLabelButton
            value={tLabel(workspace.settings, 'supplies.addButton')}
            canEdit={canInlineEdit}
            onClick={openCreateForm}
            onSave={(v) => onSaveText('supplies.addButton', v)}
            icon={<Plus className="w-4 h-4 shrink-0" />}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#2563A6] hover:bg-[#1d518a] rounded flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          />
        )}
      </div>

      {actionError && (
        <div className="p-3 rounded bg-red-50 border border-red-200 text-sm text-[#D64545]">
          {actionError}
        </div>
      )}

      {/* Supplies Table */}
      <div className="bg-white border border-[#D4E2F0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#17365D] text-white text-xs font-semibold">
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">Désignation</th>
                <th className="py-3 px-4">Catégorie</th>
                <th className="py-3 px-4">Unité</th>
                <th className="py-3 px-4 text-right">Stock initial</th>
                <th className="py-3 px-4 text-right">Seuil alerte</th>
                <th className="py-3 px-4 text-right">Stock restant</th>
                <th className="py-3 px-4">État</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredSupplies.map((item) => (
                <tr
                  key={item.id}
                  className={item.deletedAt ? 'bg-slate-100/80 text-slate-500' : 'hover:bg-[#EAF2F8]/45'}
                >
                  <td className="py-2.5 px-4 font-mono-tabular font-semibold text-[#17365D]">
                    {item.code}
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-slate-900">
                      {item.designation}
                      {item.deletedAt && <span className="ml-2 text-xs text-slate-500">(Archivée)</span>}
                    </div>
                    {item.observations && (
                      <div className="text-xs text-slate-500 truncate max-w-xs">{item.observations}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700">{item.category}</td>
                  <td className="py-2.5 px-4 text-slate-700">{item.unit}</td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular">{item.initialStock}</td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular text-slate-600">{item.minAlertQty}</td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular font-bold text-[#17365D]">
                    {item.remainingStock}
                  </td>
                  <td className="py-2.5 px-4">
                    {item.status === 'OUT' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D64545]">
                        <PackageX className="w-3.5 h-3.5" />
                        Rupture
                      </span>
                    ) : item.status === 'LOW' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D97706]">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Stock faible
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#219653]">
                        <PackageCheck className="w-3.5 h-3.5" />
                        Disponible
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setInspectItem(item)}
                        className="p-1.5 text-slate-600 hover:text-[#2563A6] hover:bg-slate-100 rounded cursor-pointer"
                        title="Consulter la fiche"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {isAdmin && !item.deletedAt && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditForm(item)}
                            className="p-1.5 text-slate-600 hover:text-[#2563A6] hover:bg-slate-100 rounded cursor-pointer"
                            title="Modifier"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          {(adminEditMode || isAdmin) && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              className="p-1.5 text-slate-600 hover:text-[#D64545] hover:bg-red-50 rounded cursor-pointer"
                              title="Supprimer (archivage logique)"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </>
                      )}
                      {isAdmin && item.deletedAt && (
                        <button
                          type="button"
                          onClick={() => handleRestore(item)}
                          className="p-1.5 text-[#219653] hover:bg-green-50 rounded cursor-pointer"
                          title="Restaurer"
                        >
                          <ArchiveRestore className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredSupplies.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-sm text-slate-500">
                    <EditableText
                      value={tLabel(workspace.settings, 'supplies.emptyText')}
                      canEdit={canInlineEdit}
                      onSave={(v) => onSaveText('supplies.emptyText', v)}
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleSubmit} className="w-full max-w-lg max-h-[92vh] flex flex-col bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 sm:px-5 py-4 bg-[#17365D] text-white flex items-center justify-between shrink-0">
              <h3 className="text-base font-semibold">
                {editingItem ? `Modifier la fourniture ${editingItem.code}` : 'Nouvelle fourniture administrative'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1 text-blue-100 hover:text-white rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              {formError && (
                <div className="p-3 rounded bg-red-50 border border-red-200 text-sm text-[#D64545]">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Code (automatique)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={editingItem ? editingItem.code : nextAutoCode}
                    className="w-full px-3 py-2 text-sm font-mono-tabular bg-slate-100 border border-slate-300 rounded text-slate-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Désignation *
                  </label>
                  <input
                    type="text"
                    required
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="Ex. : Papier A4 80g, Classeurs..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Catégorie *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white focus:outline-none focus:border-[#2563A6]"
                  >
                    {workspace.settings.categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Unité de mesure *
                  </label>
                  <input
                    list="supply-units-list"
                    required
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                  />
                  <datalist id="supply-units-list">
                    {COMMON_UNITS.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Stock initial *
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={initialStock}
                    onChange={(e) => setInitialStock(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Quantité minimale d'alerte *
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={minAlertQty}
                    onChange={(e) => setMinAlertQty(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Observations
                </label>
                <textarea
                  rows={2}
                  value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  placeholder="Précisions techniques, conditionnement..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                />
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#2563A6] hover:bg-[#1d518a] rounded cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Enregistrement...' : editingItem ? 'Enregistrer les modifications' : 'Créer la fourniture'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inspect Supply Modal (Fiche individuelle) */}
      {inspectItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-lg overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-4 sm:px-5 py-4 bg-[#17365D] text-white flex items-center justify-between shrink-0">
              <div className="min-w-0 pr-2">
                <p className="text-xs text-blue-200">Fiche individuelle · Code {inspectItem.code}</p>
                <h3 className="text-base font-semibold truncate">{inspectItem.designation}</h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectItem(null)}
                className="p-1 text-blue-100 hover:text-white rounded cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#EAF2F8]/60 p-4 rounded border border-[#D4E2F0]">
                <div>
                  <span className="text-xs text-slate-500">Stock initial</span>
                  <p className="text-lg font-bold font-mono-tabular text-[#17365D]">{inspectItem.initialStock}</p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Total entrées</span>
                  <p className="text-lg font-bold font-mono-tabular text-[#219653]">+{inspectItem.totalEntries}</p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Total délivrances</span>
                  <p className="text-lg font-bold font-mono-tabular text-[#2563A6]">-{inspectItem.totalDeliveries}</p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Stock restant</span>
                  <p className="text-lg font-bold font-mono-tabular text-[#17365D]">
                    {inspectItem.remainingStock} {inspectItem.unit}
                  </p>
                </div>
              </div>

              <div className="text-sm text-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-2">
                <p><span className="font-semibold">Catégorie :</span> {inspectItem.category}</p>
                <p><span className="font-semibold">Seuil d'alerte :</span> {inspectItem.minAlertQty} {inspectItem.unit}</p>
                <p className="sm:col-span-2"><span className="font-semibold">Observations :</span> {inspectItem.observations || 'Aucune'}</p>
              </div>

              <div>
                <h4 className="text-sm font-semibold text-[#17365D] mb-2">
                  Mouvements enregistrés ({itemOperations.length})
                </h4>
                <div className="border border-slate-200 rounded overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">N° Pièce</th>
                        <th className="py-2 px-3">Type</th>
                        <th className="py-2 px-3 text-right">Qté</th>
                        <th className="py-2 px-3 text-right">Solde après</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {itemOperations.map((op) => (
                        <tr key={op.id}>
                          <td className="py-2 px-3 font-mono-tabular">{formatFrenchDate(op.date)}</td>
                          <td className="py-2 px-3 font-mono-tabular">{op.referenceNumber}</td>
                          <td className="py-2 px-3">
                            <span className={op.type === 'ENTREE' ? 'text-[#219653] font-semibold' : 'text-[#2563A6] font-semibold'}>
                              {op.type === 'ENTREE' ? 'Entrée' : `Délivrance (${op.serviceName})`}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right font-mono-tabular">
                            {op.type === 'ENTREE' ? `+${op.quantity}` : `-${op.quantity}`}
                          </td>
                          <td className="py-2 px-3 text-right font-mono-tabular font-semibold">
                            {op.stockAfter}
                          </td>
                        </tr>
                      ))}
                      {itemOperations.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-4 text-center text-slate-500">Aucun mouvement enregistré.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Archiver cette fourniture ?"
        message={`Voulez-vous archiver "${deleteTarget?.designation}" (${deleteTarget?.code}) ? Elle n'apparaîtra plus dans les sélections actives mais pourra être restaurée à tout moment depuis l'historique administrateur.`}
        confirmLabel="Archiver la fourniture"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
