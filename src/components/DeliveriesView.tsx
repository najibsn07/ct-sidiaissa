import React, { useMemo, useState } from 'react';
import {
  ArchiveRestore,
  ArrowUpFromLine,
  Building2,
  Edit3,
  FileText,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { exportToPdf, formatFrenchDate } from '../lib/exports';
import { tLabel } from '../lib/labels';
import type { TextKey } from '../lib/labels';
import type { AdminService, StockDelivery, UserAccount, WorkspaceSnapshot } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { EditableLabelButton, EditableText } from './EditableText';

interface DeliveriesViewProps {
  workspace: WorkspaceSnapshot;
  currentUser: UserAccount;
  adminEditMode: boolean;
  onWorkspaceUpdate: (ws: WorkspaceSnapshot, notice?: string) => void;
  onSaveText: (key: TextKey, value: string) => Promise<void>;
}

export function DeliveriesView({
  workspace,
  currentUser,
  adminEditMode,
  onWorkspaceUpdate,
  onSaveText,
}: DeliveriesViewProps) {
  const isAdmin = currentUser.role === 'ADMIN';
  const canInlineEdit = isAdmin && adminEditMode;
  const canCreate = isAdmin || currentUser.permissions.canCreateDelivery;

  const activeSupplies = useMemo(
    () => workspace.supplies.filter((s) => !s.deletedAt),
    [workspace.supplies],
  );
  const activeServices = useMemo(
    () => workspace.services.filter((s) => s.active),
    [workspace.services],
  );

  // Form state
  const [supplyId, setSupplyId] = useState(activeSupplies[0]?.id || '');
  const [quantity, setQuantity] = useState('');
  const [serviceId, setServiceId] = useState(activeServices[0]?.id || '');
  const [responsibleName, setResponsibleName] = useState(activeServices[0]?.directorName || '');
  const [deliveryDate, setDeliveryDate] = useState(new Date().toISOString().slice(0, 10));
  const [observations, setObservations] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState('TOUS');
  const [showDeleted, setShowDeleted] = useState(false);

  // Services Manager Modal
  const [servicesModalOpen, setServicesModalOpen] = useState(false);
  const [newServiceName, setNewServiceName] = useState('');
  const [newServiceDirector, setNewServiceDirector] = useState('');
  const [editingService, setEditingService] = useState<AdminService | null>(null);
  const [serviceError, setServiceError] = useState<string | null>(null);

  // Edit delivery modal
  const [editingDelivery, setEditingDelivery] = useState<StockDelivery | null>(null);
  const [editSupplyId, setEditSupplyId] = useState('');
  const [editQty, setEditQty] = useState('');
  const [editServiceId, setEditServiceId] = useState('');
  const [editResponsible, setEditResponsible] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editObs, setEditObs] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<StockDelivery | null>(null);
  const [deleting, setDeleting] = useState(false);

  const selectedSupply = activeSupplies.find((s) => s.id === supplyId) || activeSupplies[0];
  const selectedService = activeServices.find((s) => s.id === serviceId) || activeServices[0];

  const nextDischargeNumber = useMemo(() => {
    const year = new Date().getFullYear();
    const num = workspace.deliveries.length + 1;
    return `DEC-${year}-${String(num).padStart(3, '0')}`;
  }, [workspace.deliveries.length]);

  const qtyNum = Number(quantity) || 0;
  const exceedsStock = Boolean(selectedSupply && qtyNum > selectedSupply.remainingStock);

  const filteredDeliveries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.deliveries.filter((d) => {
      if (!showDeleted && d.deletedAt) return false;
      if (serviceFilter !== 'TOUS' && d.serviceId !== serviceFilter) return false;
      if (
        q &&
        !d.dischargeNumber.toLowerCase().includes(q) &&
        !d.supplyDesignation.toLowerCase().includes(q) &&
        !d.serviceName.toLowerCase().includes(q) &&
        !d.responsibleName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [workspace.deliveries, search, serviceFilter, showDeleted]);

  function handleServiceChange(nextSrvId: string) {
    setServiceId(nextSrvId);
    const srv = activeServices.find((s) => s.id === nextSrvId);
    if (srv?.directorName) {
      setResponsibleName(srv.directorName);
    }
  }

  async function handleCreateDelivery(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const targetSupply = selectedSupply;
    const targetService = selectedService;
    if (!targetSupply || !targetService) {
      setError('Fourniture et service bénéficiaire sont requis.');
      return;
    }
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty <= 0) {
      setError('La quantité délivrée doit être un entier positif.');
      return;
    }
    if (qty > targetSupply.remainingStock) {
      setError(
        `Opération refusée : stock disponible insuffisant (${targetSupply.remainingStock} ${targetSupply.unit} disponibles).`,
      );
      return;
    }
    if (!responsibleName.trim()) {
      setError('Le nom du responsable du service est obligatoire.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ workspace: WorkspaceSnapshot }>('/api/deliveries', {
        method: 'POST',
        body: {
          supplyId: targetSupply.id,
          quantity: qty,
          serviceId: targetService.id,
          responsibleName: responsibleName.trim(),
          deliveryDate,
          observations,
        },
      });
      setQuantity('');
      setObservations('');
      onWorkspaceUpdate(
        res.workspace,
        `Délivrance enregistrée (-${qty} ${targetSupply.unit} pour ${targetService.name}). Stock mis à jour.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'enregistrement.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleResetDeliveryForm() {
    setSupplyId(activeSupplies[0]?.id || '');
    setQuantity('');
    const firstSrv = activeServices[0];
    setServiceId(firstSrv?.id || '');
    setResponsibleName(firstSrv?.directorName || '');
    setDeliveryDate(new Date().toISOString().slice(0, 10));
    setObservations('');
    setError(null);
  }

  function openEditModal(del: StockDelivery) {
    setEditingDelivery(del);
    setEditSupplyId(del.supplyId);
    setEditQty(String(del.quantity));
    setEditServiceId(del.serviceId);
    setEditResponsible(del.responsibleName);
    setEditDate(del.deliveryDate);
    setEditObs(del.observations);
    setEditError(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingDelivery) return;
    setEditError(null);
    const qty = Number(editQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      setEditError('La quantité doit être un entier positif.');
      return;
    }
    setSavingEdit(true);
    try {
      const res = await apiRequest<{ workspace: WorkspaceSnapshot }>(`/api/deliveries/${editingDelivery.id}`, {
        method: 'PUT',
        body: {
          supplyId: editSupplyId,
          quantity: qty,
          serviceId: editServiceId,
          responsibleName: editResponsible,
          deliveryDate: editDate,
          observations: editObs,
        },
      });
      setEditingDelivery(null);
      onWorkspaceUpdate(res.workspace, `Délivrance ${editingDelivery.dischargeNumber} corrigée et stock recalculé.`);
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
      const res = await apiRequest<{ workspace: WorkspaceSnapshot }>(`/api/deliveries/${deleteTarget.id}`, {
        method: 'DELETE',
        body: { reason },
      });
      onWorkspaceUpdate(res.workspace, `Délivrance ${deleteTarget.dischargeNumber} annulée et stock restitué.`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  async function handleRestore(del: StockDelivery) {
    setError(null);
    try {
      const res = await apiRequest<{ workspace: WorkspaceSnapshot }>(`/api/deliveries/${del.id}/restore`, {
        method: 'POST',
      });
      onWorkspaceUpdate(res.workspace, `Délivrance ${del.dischargeNumber} restaurée.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restauration impossible.');
    }
  }

  async function handleSaveService(e: React.FormEvent) {
    e.preventDefault();
    setServiceError(null);
    if (!newServiceName.trim()) {
      setServiceError('Le nom du service est obligatoire.');
      return;
    }
    try {
      if (editingService) {
        const res = await apiRequest<{ workspace: WorkspaceSnapshot }>(`/api/services/${editingService.id}`, {
          method: 'PUT',
          body: { name: newServiceName.trim(), directorName: newServiceDirector.trim(), active: true },
        });
        onWorkspaceUpdate(res.workspace, `Service "${newServiceName.trim()}" mis à jour.`);
      } else {
        const res = await apiRequest<{ workspace: WorkspaceSnapshot }>('/api/services', {
          method: 'POST',
          body: { name: newServiceName.trim(), directorName: newServiceDirector.trim() },
        });
        onWorkspaceUpdate(res.workspace, `Service "${newServiceName.trim()}" ajouté.`);
      }
      setEditingService(null);
      setNewServiceName('');
      setNewServiceDirector('');
    } catch (err) {
      setServiceError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde du service.');
    }
  }

  function handleExportBonPdf(del: StockDelivery) {
    exportToPdf({
      title: tLabel(workspace.settings, 'reports.bonTitle'),
      subtitle: 'Décharge administrative de remise de matériel',
      reference: del.dischargeNumber,
      metaLines: [
        { label: 'Numéro de décharge', value: del.dischargeNumber },
        { label: 'Date de délivrance', value: formatFrenchDate(del.deliveryDate) },
        { label: 'Service bénéficiaire', value: del.serviceName },
        { label: 'Responsable du service', value: del.responsibleName },
      ],
      columns: ['Code', 'Désignation de la fourniture', 'Unité', 'Quantité délivrée', 'Observations'],
      rows: [[del.supplyCode, del.supplyDesignation, del.unit, del.quantity, del.observations || 'Conforme']],
      filenameBase: `bon-delivrance-${del.dischargeNumber}`,
      settings: workspace.settings,
      includeSignatures: true,
      beneficiaryLabel: `Signature (${del.responsibleName})`,
    });
  }

  return (
    <div className="space-y-6">
      {/* Delivery Form */}
      {canCreate ? (
        <section className="bg-white border border-[#D4E2F0] rounded-lg overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 bg-[#17365D] text-white flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ArrowUpFromLine className="w-4 h-4 text-[#EAF2F8] shrink-0" />
              <h3 className="text-sm font-semibold">
                <EditableText
                  value={tLabel(workspace.settings, 'deliveries.formTitle')}
                  canEdit={canInlineEdit}
                  darkSurface
                  onSave={(v) => onSaveText('deliveries.formTitle', v)}
                />
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingService(null);
                    setNewServiceName('');
                    setNewServiceDirector('');
                    setServiceError(null);
                    setServicesModalOpen(true);
                  }}
                  className="text-xs px-2.5 py-1 bg-white/15 hover:bg-white/25 text-white rounded flex items-center gap-1.5 cursor-pointer"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Gérer les services</span>
                </button>
              )}
              <span className="text-xs font-mono-tabular text-blue-200">N° décharge : {nextDischargeNumber}</span>
            </div>
          </div>

          <form onSubmit={handleCreateDelivery} className="p-4 sm:p-5 space-y-4">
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
                      {s.code} — {s.designation} (Disponible : {s.remainingStock} {s.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Quantité délivrée *
                </label>
                <div className="flex">
                  <input
                    type="number"
                    min={1}
                    max={selectedSupply?.remainingStock ?? undefined}
                    step={1}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="0"
                    className={`w-full px-3 py-2 text-sm font-mono-tabular border rounded-l focus:outline-none ${
                      exceedsStock ? 'border-[#D64545] bg-red-50 text-[#D64545]' : 'border-slate-300 focus:border-[#2563A6]'
                    }`}
                  />
                  <span className="px-3 py-2 text-xs font-medium bg-slate-100 border border-l-0 border-slate-300 rounded-r text-slate-600 flex items-center">
                    {selectedSupply?.unit || 'Unité'}
                  </span>
                </div>
                {exceedsStock && (
                  <p className="text-[11px] text-[#D64545] mt-1 font-medium">
                    Stock insuffisant (max : {selectedSupply?.remainingStock})
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Date de délivrance *
                </label>
                <input
                  type="date"
                  required
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Service bénéficiaire *
                </label>
                <select
                  value={selectedService?.id || ''}
                  onChange={(e) => handleServiceChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white focus:outline-none focus:border-[#2563A6]"
                >
                  {activeServices.map((srv) => (
                    <option key={srv.id} value={srv.id}>
                      {srv.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Responsable du service *
                </label>
                <input
                  type="text"
                  required
                  value={responsibleName}
                  onChange={(e) => setResponsibleName(e.target.value)}
                  placeholder="Nom et prénom du bénéficiaire"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Observations *
                </label>
                <input
                  type="text"
                  required
                  value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  placeholder="Objet ou référence de la demande"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
              <p className="text-xs text-slate-600">
                Stock disponible :{' '}
                <span className="font-mono-tabular font-semibold text-[#17365D]">
                  {selectedSupply?.remainingStock ?? 0} {selectedSupply?.unit}
                </span>
                {qtyNum > 0 && !exceedsStock && selectedSupply && (
                  <span className="ml-2 text-slate-500">
                    → Reste après délivrance :{' '}
                    <strong className="font-mono-tabular text-[#2563A6]">
                      {selectedSupply.remainingStock - qtyNum} {selectedSupply.unit}
                    </strong>
                  </span>
                )}
              </p>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleResetDeliveryForm}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Annuler
                </button>
                {submitting ? (
                  <button
                    type="submit"
                    disabled
                    className="px-4 py-2 text-sm font-semibold text-white bg-[#2563A6] rounded flex items-center gap-2 opacity-50"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Validation...</span>
                  </button>
                ) : (
                  <EditableLabelButton
                    type="submit"
                    disabled={exceedsStock || (selectedSupply?.remainingStock ?? 0) <= 0}
                    value={tLabel(workspace.settings, 'deliveries.submitButton')}
                    canEdit={canInlineEdit}
                    onSave={(v) => onSaveText('deliveries.submitButton', v)}
                    icon={<Plus className="w-4 h-4 shrink-0" />}
                    className="px-4 py-2 text-sm font-semibold text-white bg-[#2563A6] hover:bg-[#1d518a] rounded flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  />
                )}
              </div>
            </div>
          </form>
        </section>
      ) : (
        <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 text-sm text-slate-600">
          Votre profil est configuré en lecture seule pour les délivrances. Contactez l'administrateur si vous devez saisir des bons de sortie.
        </div>
      )}

      {/* Deliveries Table */}
      <section className="bg-white border border-[#D4E2F0] rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1 w-full">
            <div className="relative flex-1 min-w-0 w-full sm:min-w-[200px] sm:max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher décharge, fourniture, responsable..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
              />
            </div>
            <select
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="w-full sm:w-auto max-w-full min-w-0 px-3 py-2 text-sm border border-slate-300 rounded bg-white"
            >
              <option value="TOUS">Tous les services</option>
              {workspace.services.map((srv) => (
                <option key={srv.id} value={srv.id}>
                  {srv.name}
                </option>
              ))}
            </select>
          </div>

          {isAdmin && (
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showDeleted}
                onChange={(e) => setShowDeleted(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Inclure les délivrances annulées</span>
            </label>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">N° Décharge</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Fourniture</th>
                <th className="py-3 px-4 text-right">Quantité</th>
                <th className="py-3 px-4">Service bénéficiaire</th>
                <th className="py-3 px-4">Responsable</th>
                <th className="py-3 px-4">Observations</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredDeliveries.map((del) => (
                <tr
                  key={del.id}
                  className={del.deletedAt ? 'bg-red-50/40 text-slate-400 line-through' : 'hover:bg-[#EAF2F8]/45'}
                >
                  <td className="py-2.5 px-4 font-mono-tabular font-semibold text-[#17365D]">
                    {del.dischargeNumber}
                  </td>
                  <td className="py-2.5 px-4 font-mono-tabular text-slate-700">
                    {formatFrenchDate(del.deliveryDate)}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">
                    {del.supplyCode} · {del.supplyDesignation}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-[#2563A6]">
                    -{del.quantity} {del.unit}
                  </td>
                  <td className="py-2.5 px-4 text-slate-800">{del.serviceName}</td>
                  <td className="py-2.5 px-4 text-slate-700">{del.responsibleName}</td>
                  <td className="py-2.5 px-4 text-slate-600 max-w-xs truncate">{del.observations || '—'}</td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      {!del.deletedAt && (
                        <button
                          type="button"
                          onClick={() => handleExportBonPdf(del)}
                          className="p-1.5 text-slate-600 hover:text-[#17365D] hover:bg-slate-100 rounded cursor-pointer"
                          title="Télécharger le Bon de délivrance (PDF)"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                      )}
                      {isAdmin && !del.deletedAt && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(del)}
                            className="p-1.5 text-slate-600 hover:text-[#2563A6] hover:bg-slate-100 rounded cursor-pointer"
                            title={adminEditMode ? 'Corriger cette délivrance' : 'Modifier'}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(del)}
                            className="p-1.5 text-slate-600 hover:text-[#D64545] hover:bg-red-50 rounded cursor-pointer"
                            title="Supprimer (logique)"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      {isAdmin && del.deletedAt && (
                        <button
                          type="button"
                          onClick={() => handleRestore(del)}
                          className="p-1.5 text-[#219653] hover:bg-green-50 rounded cursor-pointer"
                          title="Restaurer cette délivrance"
                        >
                          <ArchiveRestore className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredDeliveries.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-sm text-slate-500">
                    Aucune délivrance trouvée.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Edit Delivery Modal */}
      {editingDelivery && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleSaveEdit} className="w-full max-w-lg max-h-[92vh] flex flex-col bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 sm:px-5 py-4 bg-[#17365D] text-white flex items-center justify-between shrink-0">
              <h3 className="text-base font-semibold">Corriger la délivrance {editingDelivery.dischargeNumber}</h3>
              <button type="button" onClick={() => setEditingDelivery(null)} className="p-1 text-blue-100 hover:text-white cursor-pointer">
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Quantité délivrée</label>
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date de délivrance</label>
                  <input
                    type="date"
                    required
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Service bénéficiaire</label>
                  <select
                    value={editServiceId}
                    onChange={(e) => setEditServiceId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white"
                  >
                    {workspace.services.map((srv) => (
                      <option key={srv.id} value={srv.id}>
                        {srv.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Responsable du service</label>
                  <input
                    type="text"
                    required
                    value={editResponsible}
                    onChange={(e) => setEditResponsible(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
                  />
                </div>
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
              <button type="button" onClick={() => setEditingDelivery(null)} className="px-4 py-2 text-sm border border-slate-300 rounded bg-white cursor-pointer">
                Annuler
              </button>
              <button type="submit" disabled={savingEdit} className="px-4 py-2 text-sm font-semibold text-white bg-[#2563A6] rounded cursor-pointer">
                {savingEdit ? 'Recalcul...' : 'Enregistrer la correction'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Services Management Modal */}
      {servicesModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-xl bg-white border border-slate-200 rounded-lg overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-4 sm:px-5 py-4 bg-[#17365D] text-white flex items-center justify-between shrink-0">
              <h3 className="text-base font-semibold">Gestion des services bénéficiaires</h3>
              <button type="button" onClick={() => setServicesModalOpen(false)} className="p-1 text-blue-100 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-5">
              <form onSubmit={handleSaveService} className="bg-[#EAF2F8]/60 p-4 rounded border border-[#D4E2F0] space-y-3">
                <p className="text-xs font-semibold text-[#17365D]">
                  {editingService ? `Modifier le service "${editingService.name}"` : 'Ajouter un nouveau service'}
                </p>
                {serviceError && <p className="text-xs text-[#D64545]">{serviceError}</p>}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={newServiceName}
                    onChange={(e) => setNewServiceName(e.target.value)}
                    placeholder="Nom du service *"
                    className="px-3 py-2 text-sm border border-slate-300 rounded bg-white"
                  />
                  <input
                    type="text"
                    value={newServiceDirector}
                    onChange={(e) => setNewServiceDirector(e.target.value)}
                    placeholder="Nom du responsable"
                    className="px-3 py-2 text-sm border border-slate-300 rounded bg-white"
                  />
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingService(null);
                      setNewServiceName('');
                      setNewServiceDirector('');
                      setServiceError(null);
                    }}
                    className="px-3 py-1.5 text-xs border border-slate-300 rounded bg-white hover:bg-slate-50 cursor-pointer"
                  >
                    {editingService ? 'Annuler édition' : 'Annuler'}
                  </button>
                  <button type="submit" className="px-3 py-1.5 text-xs font-semibold text-white bg-[#2563A6] rounded cursor-pointer">
                    {editingService ? 'Mettre à jour' : 'Ajouter le service'}
                  </button>
                </div>
              </form>

              <div className="border border-slate-200 rounded overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-3">Code</th>
                      <th className="py-2 px-3">Service</th>
                      <th className="py-2 px-3">Responsable</th>
                      <th className="py-2 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {workspace.services.map((srv) => (
                      <tr key={srv.id} className={!srv.active ? 'opacity-50' : ''}>
                        <td className="py-2 px-3 font-mono-tabular">{srv.code}</td>
                        <td className="py-2 px-3 font-medium text-slate-900">{srv.name}</td>
                        <td className="py-2 px-3 text-slate-600">{srv.directorName || '—'}</td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingService(srv);
                              setNewServiceName(srv.name);
                              setNewServiceDirector(srv.directorName);
                            }}
                            className="text-[#2563A6] hover:underline font-medium cursor-pointer"
                          >
                            Modifier
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Annuler cette délivrance ?"
        message={`Confirmez-vous la suppression logique de la décharge ${deleteTarget?.dischargeNumber} (-${deleteTarget?.quantity} ${deleteTarget?.unit} de ${deleteTarget?.supplyDesignation} pour ${deleteTarget?.serviceName}) ? La quantité sera immédiatement réintégrée au stock.`}
        confirmLabel="Supprimer et restituer le stock"
        requireReason
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
