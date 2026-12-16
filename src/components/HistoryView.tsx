import { useMemo, useState } from 'react';
import { History, RotateCcw, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatFrenchDate, formatFrenchDateTime } from '../lib/exports';
import { tLabel } from '../lib/labels';
import type { TextKey } from '../lib/labels';
import type { UserAccount, WorkspaceSnapshot } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { EditableLabelButton } from './EditableText';

interface HistoryViewProps {
  workspace: WorkspaceSnapshot;
  currentUser: UserAccount;
  adminEditMode: boolean;
  onWorkspaceUpdate: (ws: WorkspaceSnapshot, notice?: string) => void;
  onSaveText: (key: TextKey, value: string) => Promise<void>;
}

export function HistoryView({
  workspace,
  currentUser,
  adminEditMode,
  onWorkspaceUpdate,
  onSaveText,
}: HistoryViewProps) {
  const isAdmin = currentUser.role === 'ADMIN';
  const canInlineEdit = isAdmin && adminEditMode;
  const [activeTab, setActiveTab] = useState<'operations' | 'audit'>('operations');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'ENTREE' | 'DELIVRANCE'>('ALL');
  const [dateFilter, setDateFilter] = useState('');
  const [serviceFilter, setServiceFilter] = useState('TOUS');
  const [undoingId, setUndoingId] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredOperations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.operationsHistory.filter((op) => {
      if (op.deletedAt) return false;
      if (typeFilter !== 'ALL' && op.type !== typeFilter) return false;
      if (dateFilter && op.date !== dateFilter) return false;
      if (serviceFilter !== 'TOUS' && op.serviceName !== serviceFilter) return false;
      if (
        q &&
        !op.supplyDesignation.toLowerCase().includes(q) &&
        !op.referenceNumber.toLowerCase().includes(q) &&
        !op.serviceName.toLowerCase().includes(q) &&
        !op.responsibleUser.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [workspace.operationsHistory, search, typeFilter, dateFilter, serviceFilter]);

  const latestUndoable = useMemo(
    () => workspace.auditLogs.find((l) => l.canUndo && !l.undoneAt),
    [workspace.auditLogs],
  );

  async function handleUndoLast() {
    setError(null);
    setUndoingId('last');
    try {
      const res = await apiRequest<{ message: string; workspace: WorkspaceSnapshot }>(
        '/api/audit/undo-last',
        { method: 'POST' },
      );
      onWorkspaceUpdate(res.workspace, res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'annuler la dernière opération.");
    } finally {
      setUndoingId(null);
    }
  }

  async function handleUndoSpecific(logId: string) {
    setError(null);
    setUndoingId(logId);
    try {
      const res = await apiRequest<{ message: string; workspace: WorkspaceSnapshot }>(
        `/api/audit/${logId}/undo`,
        { method: 'POST' },
      );
      onWorkspaceUpdate(res.workspace, res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'annuler cette opération.");
    } finally {
      setUndoingId(null);
    }
  }

  async function handleClearOperationsHistory() {
    setError(null);
    setClearing(true);
    try {
      const res = await apiRequest<{ workspace: WorkspaceSnapshot }>('/api/history/clear', {
        method: 'POST',
      });
      setConfirmClearOpen(false);
      onWorkspaceUpdate(res.workspace, "Le tableau historique des opérations a été vidé.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de vider l'historique des opérations.");
      setConfirmClearOpen(false);
    } finally {
      setClearing(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Sub-navigation & Undo Action */}
      <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EAF2F8] rounded">
          <EditableLabelButton
            value={tLabel(workspace.settings, 'history.operationsTab')}
            canEdit={canInlineEdit}
            onClick={() => setActiveTab('operations')}
            onSave={(v) => onSaveText('history.operationsTab', v)}
            icon={<History className="w-3.5 h-3.5 shrink-0" />}
            suffix={<span>({filteredOperations.length})</span>}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'operations' ? 'bg-white text-[#17365D] shadow-xs' : 'text-slate-600'
            }`}
          />
          <EditableLabelButton
            value={tLabel(workspace.settings, 'history.auditTab')}
            canEdit={canInlineEdit}
            onClick={() => setActiveTab('audit')}
            onSave={(v) => onSaveText('history.auditTab', v)}
            icon={<ShieldAlert className="w-3.5 h-3.5 shrink-0" />}
            suffix={<span>({workspace.auditLogs.length})</span>}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'audit' ? 'bg-white text-[#17365D] shadow-xs' : 'text-slate-600'
            }`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {isAdmin && activeTab === 'operations' && workspace.operationsHistory.length > 0 && (
            <button
              type="button"
              disabled={clearing}
              onClick={() => setConfirmClearOpen(true)}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#D64545] hover:bg-[#b93838] rounded flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>Vider le tableau</span>
            </button>
          )}

          {isAdmin && latestUndoable && (
            <button
              type="button"
              disabled={undoingId !== null}
              onClick={handleUndoLast}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#F2994A] hover:bg-[#d98236] rounded flex items-center gap-2 text-left max-w-full cursor-pointer disabled:opacity-60"
              title={latestUndoable.details}
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {undoingId === 'last'
                  ? 'Annulation...'
                  : `Annuler la dernière opération (${latestUndoable.entityLabel})`}
              </span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded bg-red-50 border border-red-200 text-sm text-[#D64545]">
          {error}
        </div>
      )}

      {activeTab === 'operations' ? (
        <section className="bg-white border border-[#D4E2F0] rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-0 w-full sm:min-w-[200px] sm:max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher fourniture, pièce, responsable..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'ALL' | 'ENTREE' | 'DELIVRANCE')}
              className="w-full sm:w-auto max-w-full min-w-0 px-3 py-2 text-sm border border-slate-300 rounded bg-white"
            >
              <option value="ALL">Entrées et délivrances</option>
              <option value="ENTREE">Entrées uniquement</option>
              <option value="DELIVRANCE">Délivrances uniquement</option>
            </select>

            <select
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="w-full sm:w-auto max-w-full min-w-0 px-3 py-2 text-sm border border-slate-300 rounded bg-white"
            >
              <option value="TOUS">Tous services / provenances</option>
              {workspace.services.map((srv) => (
                <option key={srv.id} value={srv.name}>
                  {srv.name}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="text-xs text-[#2563A6] hover:underline cursor-pointer"
              >
                Effacer date
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#17365D] text-white text-xs font-semibold">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Type d'opération</th>
                  <th className="py-3 px-4">N° Pièce</th>
                  <th className="py-3 px-4">Désignation</th>
                  <th className="py-3 px-4 text-right">Quantité</th>
                  <th className="py-3 px-4">Service bénéficiaire</th>
                  <th className="py-3 px-4">Responsable</th>
                  <th className="py-3 px-4 text-right">Stock avant</th>
                  <th className="py-3 px-4 text-right">Stock après</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredOperations.map((op) => (
                  <tr key={op.id} className="hover:bg-[#EAF2F8]/45">
                    <td className="py-2.5 px-4 font-mono-tabular text-slate-700">
                      {formatFrenchDate(op.date)}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          op.type === 'ENTREE' ? 'text-[#219653]' : 'text-[#2563A6]'
                        }`}
                      >
                        {op.type === 'ENTREE' ? 'Entrée en stock' : 'Délivrance'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono-tabular text-slate-600">{op.referenceNumber}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {op.supplyCode} · {op.supplyDesignation}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono-tabular font-semibold ${
                        op.type === 'ENTREE' ? 'text-[#219653]' : 'text-[#2563A6]'
                      }`}
                    >
                      {op.type === 'ENTREE' ? `+${op.quantity}` : `-${op.quantity}`} {op.unit}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{op.serviceName}</td>
                    <td className="py-2.5 px-4 text-slate-600">{op.responsibleUser}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular text-slate-600">
                      {op.stockBefore}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular font-bold text-[#17365D]">
                      {op.stockAfter}
                    </td>
                  </tr>
                ))}
                {filteredOperations.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-sm text-slate-500">
                      Aucune opération ne correspond aux critères sélectionnés.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="bg-white border border-[#D4E2F0] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#17365D] text-white text-xs font-semibold">
                  <th className="py-3 px-4">Date et heure</th>
                  <th className="py-3 px-4">Utilisateur</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Objet concerné</th>
                  <th className="py-3 px-4">Détail de l'opération</th>
                  {isAdmin && <th className="py-3 px-4 text-right">Restauration / Annulation</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {workspace.auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#EAF2F8]/45">
                    <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                      {formatFrenchDateTime(log.timestamp)}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-800">{log.userName}</td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          log.actionType === 'SUPPRESSION_LOGIQUE'
                            ? 'text-[#D64545]'
                            : log.actionType === 'MODIFICATION' || log.actionType === 'ANNULATION'
                            ? 'text-[#D97706]'
                            : 'text-[#219653]'
                        }`}
                      >
                        {log.actionType.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-medium text-[#17365D]">{log.entityLabel}</td>
                    <td className="py-2.5 px-4 text-slate-700">{log.details}</td>
                    {isAdmin && (
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {log.undoneAt ? (
                          <span className="text-xs text-slate-400">
                            Annulée le {formatFrenchDateTime(log.undoneAt)}
                          </span>
                        ) : log.canUndo ? (
                          <button
                            type="button"
                            disabled={undoingId !== null}
                            onClick={() => handleUndoSpecific(log.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#2563A6] hover:bg-[#EAF2F8] rounded cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Annuler / Restaurer</span>
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <ConfirmModal
        open={confirmClearOpen}
        title="Vider l'historique des opérations ?"
        message="Cette action supprimera toutes les entrées et délivrances du tableau historique des opérations et remettra les compteurs d'opérations à zéro (les fournitures, services, paramètres et comptes sont conservés)."
        confirmLabel="Vider le tableau"
        loading={clearing}
        onConfirm={handleClearOperationsHistory}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
