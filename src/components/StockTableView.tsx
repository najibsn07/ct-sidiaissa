import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  Edit3,
  FileSpreadsheet,
  PackageCheck,
  PackageX,
  Printer,
  Search,
} from 'lucide-react';
import { exportToExcel, exportToPdf } from '../lib/exports';
import { tLabel } from '../lib/labels';
import type { TextKey } from '../lib/labels';
import type { NavSectionId, SupplyWithStock, UserAccount, WorkspaceSnapshot } from '../types';
import { EditableText } from './EditableText';

interface StockTableViewProps {
  workspace: WorkspaceSnapshot;
  currentUser: UserAccount;
  adminEditMode: boolean;
  onNavigate: (section: NavSectionId) => void;
  onSaveText: (key: TextKey, value: string) => Promise<void>;
}

type SortField = 'code' | 'designation' | 'initialStock' | 'totalEntries' | 'totalDeliveries' | 'remainingStock';

export function StockTableView({
  workspace,
  currentUser,
  adminEditMode,
  onNavigate,
  onSaveText,
}: StockTableViewProps) {
  const isAdmin = currentUser.role === 'ADMIN';
  const canInlineEdit = isAdmin && adminEditMode;
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('TOUTES');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AVAILABLE' | 'LOW' | 'OUT'>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortField, setSortField] = useState<SortField>('code');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);

  // Recompute period-filtered or full stock figures cleanly
  const computedRows = useMemo(() => {
    const activeSupplies = workspace.supplies.filter((s) => !s.deletedAt);
    const activeEntries = workspace.entries.filter((e) => !e.deletedAt);
    const activeDeliveries = workspace.deliveries.filter((d) => !d.deletedAt);

    return activeSupplies.map((s) => {
      if (!dateFrom && !dateTo) return s;

      const periodEntries = activeEntries
        .filter((e) => {
          if (e.supplyId !== s.id) return false;
          if (dateFrom && e.receivedDate < dateFrom) return false;
          if (dateTo && e.receivedDate > dateTo) return false;
          return true;
        })
        .reduce((sum, e) => sum + e.quantity, 0);

      const periodDeliveries = activeDeliveries
        .filter((d) => {
          if (d.supplyId !== s.id) return false;
          if (dateFrom && d.deliveryDate < dateFrom) return false;
          if (dateTo && d.deliveryDate > dateTo) return false;
          return true;
        })
        .reduce((sum, d) => sum + d.quantity, 0);

      return {
        ...s,
        totalEntries: periodEntries,
        totalDeliveries: periodDeliveries,
      };
    });
  }, [workspace.supplies, workspace.entries, workspace.deliveries, dateFrom, dateTo]);

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = computedRows.filter((item) => {
      if (categoryFilter !== 'TOUTES' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (q && !item.designation.toLowerCase().includes(q) && !item.code.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const valA = a[sortField];
      const valB = b[sortField];
      const cmp =
        typeof valA === 'number' && typeof valB === 'number'
          ? valA - valB
          : String(valA).localeCompare(String(valB), 'fr');
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return list;
  }, [computedRows, search, categoryFilter, statusFilter, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedRows = filteredAndSorted.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  }

  function renderSortIcon(field: SortField) {
    if (sortField !== field) return <ArrowUpDown className="w-3.5 h-3.5 opacity-55" />;
    return sortDir === 'asc' ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />;
  }

  function buildExportPayload() {
    return {
      title: tLabel(workspace.settings, 'reports.etatTitle'),
      subtitle:
        dateFrom || dateTo
          ? `Période filtrée : ${dateFrom || 'début'} au ${dateTo || "aujourd'hui"}`
          : tLabel(workspace.settings, 'stock.formulaNote'),
      metaLines: [
        { label: 'Nombre d’articles', value: String(filteredAndSorted.length) },
        {
          label: 'Total unités en stock',
          value: String(filteredAndSorted.reduce((sum, s) => sum + s.remainingStock, 0)),
        },
      ],
      columns: ['N°', 'Désignation', 'Catégorie', 'Unité', 'Stock initial', 'Entrées', 'Délivrances', 'Stock restant', 'État'],
      rows: filteredAndSorted.map((s) => [
        s.code,
        s.designation,
        s.category,
        s.unit,
        s.initialStock,
        s.totalEntries,
        s.totalDeliveries,
        s.remainingStock,
        s.status === 'OUT' ? 'Rupture' : s.status === 'LOW' ? 'Stock faible' : 'Disponible',
      ]),
      filenameBase: `etat-stock-${new Date().toISOString().slice(0, 10)}`,
      settings: workspace.settings,
      includeSignatures: true,
      beneficiaryLabel: 'Visa de la Direction',
    };
  }

  return (
    <div className="space-y-5">
      {/* Filter & Export Bar */}
      <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1 w-full">
            <div className="relative min-w-0 w-full sm:min-w-[220px] sm:flex-1 sm:max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Rechercher par désignation..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="w-full sm:w-auto max-w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white"
            >
              <option value="TOUTES">Toutes catégories</option>
              {workspace.settings.categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EAF2F8] rounded w-full sm:w-auto">
              {(
                [
                  { id: 'ALL', label: 'Tous' },
                  { id: 'AVAILABLE', label: 'Disponible' },
                  { id: 'LOW', label: 'Faible' },
                  { id: 'OUT', label: 'Rupture' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(tab.id);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white text-[#17365D] shadow-xs'
                      : 'text-slate-600 hover:text-[#17365D]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-2 text-xs font-semibold text-[#17365D] bg-[#EAF2F8] hover:bg-[#dce9f4] border border-[#C6DAEC] rounded flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>IMPRIMER</span>
            </button>
            <button
              type="button"
              onClick={() => exportToPdf(buildExportPayload())}
              className="px-3 py-2 text-xs font-semibold text-white bg-[#2563A6] hover:bg-[#1d518a] rounded flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={() => exportToExcel(buildExportPayload())}
              className="px-3 py-2 text-xs font-semibold text-white bg-[#219653] hover:bg-[#1a7c43] rounded flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>EXCEL</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-2 border-t border-slate-100 text-xs text-slate-600">
          <span className="font-semibold text-[#17365D] w-full sm:w-auto">Filtrer les mouvements par date :</span>
          <label className="flex items-center gap-1.5 w-full sm:w-auto">
            <span className="w-6 sm:w-auto">Du</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="flex-1 sm:flex-none px-2 py-1 border border-slate-300 rounded font-mono-tabular"
            />
          </label>
          <label className="flex items-center gap-1.5 w-full sm:w-auto">
            <span className="w-6 sm:w-auto">Au</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="flex-1 sm:flex-none px-2 py-1 border border-slate-300 rounded font-mono-tabular"
            />
          </label>
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
              }}
              className="text-[#2563A6] hover:underline font-medium cursor-pointer"
            >
              Réinitialiser les dates
            </button>
          )}
          <span className="w-full lg:w-auto lg:ml-auto text-slate-600 font-medium">
            <EditableText
              value={tLabel(workspace.settings, 'stock.formulaNote')}
              canEdit={canInlineEdit}
              onSave={(v) => onSaveText('stock.formulaNote', v)}
            />
          </span>
        </div>
      </div>

      {/* Main Stock Table */}
      <div className="bg-white border border-[#D4E2F0] rounded-lg overflow-hidden print-sheet">
        <div className="hidden print:block p-4 border-b border-slate-300">
          <p className="text-xs font-bold uppercase text-[#17365D]">{workspace.settings.administrationName}</p>
          <h2 className="text-lg font-bold text-[#17365D]">
            {tLabel(workspace.settings, 'reports.etatTitle')}
          </h2>
          <p className="text-xs text-slate-600">Édité le {new Date().toLocaleDateString('fr-FR')}</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#17365D] text-white text-xs font-semibold">
                <th className="py-3 px-4">
                  <button type="button" onClick={() => toggleSort('code')} className="inline-flex items-center gap-1 cursor-pointer">
                    <span>N°</span>
                    {renderSortIcon('code')}
                  </button>
                </th>
                <th className="py-3 px-4">
                  <button type="button" onClick={() => toggleSort('designation')} className="inline-flex items-center gap-1 cursor-pointer">
                    <span>Désignation</span>
                    {renderSortIcon('designation')}
                  </button>
                </th>
                <th className="py-3 px-4 text-right">
                  <button type="button" onClick={() => toggleSort('initialStock')} className="inline-flex items-center gap-1 ml-auto cursor-pointer">
                    <span>Stock initial</span>
                    {renderSortIcon('initialStock')}
                  </button>
                </th>
                <th className="py-3 px-4 text-right">
                  <button type="button" onClick={() => toggleSort('totalEntries')} className="inline-flex items-center gap-1 ml-auto cursor-pointer">
                    <span>Entrées</span>
                    {renderSortIcon('totalEntries')}
                  </button>
                </th>
                <th className="py-3 px-4 text-right">
                  <button type="button" onClick={() => toggleSort('totalDeliveries')} className="inline-flex items-center gap-1 ml-auto cursor-pointer">
                    <span>Délivrances</span>
                    {renderSortIcon('totalDeliveries')}
                  </button>
                </th>
                <th className="py-3 px-4 text-right">
                  <button type="button" onClick={() => toggleSort('remainingStock')} className="inline-flex items-center gap-1 ml-auto cursor-pointer">
                    <span>Stock restant</span>
                    {renderSortIcon('remainingStock')}
                  </button>
                </th>
                <th className="py-3 px-4">Indicateur</th>
                <th className="py-3 px-4 text-right no-print">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {paginatedRows.map((item: SupplyWithStock) => (
                <tr key={item.id} className="hover:bg-[#EAF2F8]/45">
                  <td className="py-2.5 px-4 font-mono-tabular font-semibold text-[#17365D]">
                    {item.code}
                  </td>
                  <td className="py-2.5 px-4">
                    <span className="font-medium text-slate-900">{item.designation}</span>
                    <span className="ml-2 text-xs text-slate-500">({item.unit})</span>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular text-slate-700">
                    {item.initialStock}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular font-medium text-[#219653]">
                    +{item.totalEntries}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular font-medium text-[#2563A6]">
                    -{item.totalDeliveries}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular font-bold text-[#17365D]">
                    {item.remainingStock}
                  </td>
                  <td className="py-2.5 px-4">
                    {item.status === 'OUT' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D64545]">
                        <PackageX className="w-3.5 h-3.5" />
                        Stock épuisé
                      </span>
                    ) : item.status === 'LOW' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D97706]">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Stock faible
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#219653]">
                        <PackageCheck className="w-3.5 h-3.5" />
                        Stock suffisant
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right no-print">
                    <button
                      type="button"
                      onClick={() => onNavigate('supplies')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#2563A6] hover:bg-[#EAF2F8] rounded cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{isAdmin ? 'Modifier' : 'Consulter'}</span>
                    </button>
                  </td>
                </tr>
              ))}
              {paginatedRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-sm text-slate-500">
                    Aucune fourniture à afficher.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 no-print">
          <div className="flex items-center gap-2">
            <span>Afficher</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="px-2 py-1 border border-slate-300 rounded bg-white"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
            </select>
            <span>lignes · Total : {filteredAndSorted.length} fourniture(s)</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 border border-slate-300 rounded bg-white disabled:opacity-40 cursor-pointer"
            >
              Précédent
            </button>
            <span className="font-mono-tabular font-semibold">
              Page {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1 border border-slate-300 rounded bg-white disabled:opacity-40 cursor-pointer"
            >
              Suivant
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
