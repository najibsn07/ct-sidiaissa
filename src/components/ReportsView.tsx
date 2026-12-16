import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { exportToExcel, exportToPdf, formatFrenchDate } from '../lib/exports';
import type { ExportDocumentOptions } from '../lib/exports';
import { tLabel } from '../lib/labels';
import type { TextKey } from '../lib/labels';
import type { UserAccount, WorkspaceSnapshot } from '../types';
import { AdminEmblem } from './AdminEmblem';
import { EditableText } from './EditableText';

interface ReportsViewProps {
  workspace: WorkspaceSnapshot;
  currentUser: UserAccount;
  adminEditMode: boolean;
  onSaveText: (key: TextKey, value: string) => Promise<void>;
}

type ReportDocType =
  | 'bon_delivrance'
  | 'etat_stock'
  | 'fiche_fourniture'
  | 'historique_service'
  | 'rapport_mensuel';

const REPORT_TITLE_KEY: Record<ReportDocType, TextKey> = {
  bon_delivrance: 'reports.bonTitle',
  etat_stock: 'reports.etatTitle',
  fiche_fourniture: 'reports.ficheTitle',
  historique_service: 'reports.serviceTitle',
  rapport_mensuel: 'reports.mensuelTitle',
};

export function ReportsView({
  workspace,
  currentUser,
  adminEditMode,
  onSaveText,
}: ReportsViewProps) {
  const canInlineEdit = currentUser.role === 'ADMIN' && adminEditMode;
  const canPrint = currentUser.role === 'ADMIN' || currentUser.permissions.canPrintReports;

  const activeSupplies = useMemo(
    () => workspace.supplies.filter((s) => !s.deletedAt),
    [workspace.supplies],
  );
  const activeDeliveries = useMemo(
    () => workspace.deliveries.filter((d) => !d.deletedAt),
    [workspace.deliveries],
  );
  const activeEntries = useMemo(
    () => workspace.entries.filter((e) => !e.deletedAt),
    [workspace.entries],
  );

  const [docType, setDocType] = useState<ReportDocType>('bon_delivrance');
  const [selectedDeliveryId, setSelectedDeliveryId] = useState(activeDeliveries[0]?.id || '');
  const [selectedSupplyId, setSelectedSupplyId] = useState(activeSupplies[0]?.id || '');
  const [selectedServiceId, setSelectedServiceId] = useState(workspace.services[0]?.id || '');
  const [selectedMonth, setSelectedMonth] = useState(new Date().toISOString().slice(0, 7));

  const activeReportTitleKey = REPORT_TITLE_KEY[docType];

  const documentData: ExportDocumentOptions = useMemo(() => {
    if (docType === 'bon_delivrance') {
      const del = activeDeliveries.find((d) => d.id === selectedDeliveryId) || activeDeliveries[0];
      const bonTitle = tLabel(workspace.settings, 'reports.bonTitle');
      if (!del) {
        return {
          title: bonTitle,
          columns: ['Code', 'Désignation', 'Unité', 'Quantité', 'Observations'],
          rows: [],
          filenameBase: 'bon-delivrance',
          settings: workspace.settings,
        };
      }
      return {
        title: bonTitle,
        subtitle: 'Pièce justificative de sortie de magasin',
        reference: del.dischargeNumber,
        metaLines: [
          { label: 'N° de décharge', value: del.dischargeNumber },
          { label: 'Date de délivrance', value: formatFrenchDate(del.deliveryDate) },
          { label: 'Service bénéficiaire', value: del.serviceName },
          { label: 'Responsable bénéficiaire', value: del.responsibleName },
        ],
        columns: ['Code', 'Désignation de la fourniture', 'Unité', 'Quantité délivrée', 'Observations'],
        rows: [[del.supplyCode, del.supplyDesignation, del.unit, del.quantity, del.observations || 'Conforme']],
        filenameBase: `bon-delivrance-${del.dischargeNumber}`,
        settings: workspace.settings,
        includeSignatures: true,
        beneficiaryLabel: `Signature du bénéficiaire (${del.responsibleName})`,
      };
    }

    if (docType === 'etat_stock') {
      const totalRestant = activeSupplies.reduce((sum, s) => sum + s.remainingStock, 0);
      return {
        title: tLabel(workspace.settings, 'reports.etatTitle'),
        subtitle: 'Situation arrêtée à ce jour (Stock initial + Entrées - Délivrances)',
        metaLines: [
          { label: 'Nombre total d’articles', value: String(activeSupplies.length) },
          { label: 'Quantité totale disponible', value: String(totalRestant) },
        ],
        columns: ['N°', 'Désignation', 'Catégorie', 'Unité', 'Stock initial', 'Entrées', 'Délivrances', 'Stock restant'],
        rows: activeSupplies.map((s) => [
          s.code,
          s.designation,
          s.category,
          s.unit,
          s.initialStock,
          s.totalEntries,
          s.totalDeliveries,
          s.remainingStock,
        ]),
        filenameBase: `etat-general-stock-${new Date().toISOString().slice(0, 10)}`,
        settings: workspace.settings,
        includeSignatures: true,
        beneficiaryLabel: 'Visa du Chef de Service',
      };
    }

    if (docType === 'fiche_fourniture') {
      const sup = activeSupplies.find((s) => s.id === selectedSupplyId) || activeSupplies[0];
      const ops = workspace.operationsHistory.filter(
        (op) => !op.deletedAt && op.supplyId === sup?.id,
      );
      return {
        title: tLabel(workspace.settings, 'reports.ficheTitle'),
        subtitle: sup ? `${sup.code} — ${sup.designation} (${sup.category})` : 'Article',
        metaLines: sup
          ? [
              { label: 'Code article', value: sup.code },
              { label: 'Unité de mesure', value: sup.unit },
              { label: 'Stock initial', value: String(sup.initialStock) },
              { label: 'Stock restant actuel', value: `${sup.remainingStock} ${sup.unit}` },
            ]
          : [],
        columns: ['Date', 'N° Pièce', 'Opération', 'Service / Provenance', 'Quantité', 'Stock avant', 'Stock après'],
        rows: ops.map((op) => [
          formatFrenchDate(op.date),
          op.referenceNumber,
          op.type === 'ENTREE' ? 'Entrée' : 'Délivrance',
          op.serviceName,
          op.type === 'ENTREE' ? `+${op.quantity}` : `-${op.quantity}`,
          op.stockBefore,
          op.stockAfter,
        ]),
        filenameBase: `fiche-fourniture-${sup?.code || 'article'}`,
        settings: workspace.settings,
        includeSignatures: true,
        beneficiaryLabel: 'Visa du contrôle interne',
      };
    }

    if (docType === 'historique_service') {
      const srv = workspace.services.find((s) => s.id === selectedServiceId) || workspace.services[0];
      const srvDeliveries = activeDeliveries.filter((d) => d.serviceId === srv?.id);
      const totalUnits = srvDeliveries.reduce((sum, d) => sum + d.quantity, 0);
      return {
        title: tLabel(workspace.settings, 'reports.serviceTitle'),
        subtitle: srv ? srv.name : 'Service',
        metaLines: [
          { label: 'Service bénéficiaire', value: srv?.name || '—' },
          { label: 'Responsable désigné', value: srv?.directorName || '—' },
          { label: 'Nombre de bons', value: String(srvDeliveries.length) },
          { label: 'Total unités délivrées', value: String(totalUnits) },
        ],
        columns: ['Date', 'N° Décharge', 'Fourniture', 'Quantité', 'Unité', 'Bénéficiaire', 'Observations'],
        rows: srvDeliveries.map((d) => [
          formatFrenchDate(d.deliveryDate),
          d.dischargeNumber,
          d.supplyDesignation,
          d.quantity,
          d.unit,
          d.responsibleName,
          d.observations || '—',
        ]),
        filenameBase: `delivrances-${srv?.code || 'service'}`,
        settings: workspace.settings,
        includeSignatures: true,
        beneficiaryLabel: `Signature (${srv?.directorName || 'Responsable du service'})`,
      };
    }

    // rapport_mensuel
    const monthEntries = activeEntries.filter((e) => e.receivedDate.startsWith(selectedMonth));
    const monthDeliveries = activeDeliveries.filter((d) => d.deliveryDate.startsWith(selectedMonth));
    const combinedRows: (string | number)[][] = [
      ...monthEntries.map((e) => [
        formatFrenchDate(e.receivedDate),
        e.entryNumber,
        'ENTRÉE',
        e.supplyDesignation,
        `+${e.quantity}`,
        e.unit,
        e.supplier || 'Approvisionnement',
      ]),
      ...monthDeliveries.map((d) => [
        formatFrenchDate(d.deliveryDate),
        d.dischargeNumber,
        'SORTIE',
        d.supplyDesignation,
        `-${d.quantity}`,
        d.unit,
        d.serviceName,
      ]),
    ];
    return {
      title: tLabel(workspace.settings, 'reports.mensuelTitle'),
      subtitle: `Période : ${selectedMonth}`,
      metaLines: [
        { label: 'Mois de référence', value: selectedMonth },
        {
          label: 'Total entrées du mois',
          value: `+${monthEntries.reduce((s, e) => s + e.quantity, 0)} unités (${monthEntries.length} op.)`,
        },
        {
          label: 'Total sorties du mois',
          value: `-${monthDeliveries.reduce((s, d) => s + d.quantity, 0)} unités (${monthDeliveries.length} op.)`,
        },
        { label: 'Total mouvements', value: String(combinedRows.length) },
      ],
      columns: ['Date', 'N° Pièce', 'Mouvement', 'Désignation', 'Quantité', 'Unité', 'Service / Provenance'],
      rows: combinedRows,
      filenameBase: `rapport-mensuel-${selectedMonth}`,
      settings: workspace.settings,
      includeSignatures: true,
      beneficiaryLabel: 'Visa du Directeur Administratif',
    };
  }, [
    docType,
    selectedDeliveryId,
    selectedSupplyId,
    selectedServiceId,
    selectedMonth,
    activeDeliveries,
    activeSupplies,
    activeEntries,
    workspace.services,
    workspace.operationsHistory,
    workspace.settings,
  ]);

  if (!canPrint) {
    return (
      <div className="bg-white border border-[#D4E2F0] rounded-lg p-6 text-sm text-slate-700">
        Votre compte n'est pas autorisé à générer ou imprimer les documents administratifs. Contactez votre administrateur.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Document Selector & Action Bar */}
      <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 space-y-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#EAF2F8] rounded">
            {(
              [
                { id: 'bon_delivrance', label: '1. Bon de délivrance' },
                { id: 'etat_stock', label: '2. État général du stock' },
                { id: 'fiche_fourniture', label: '3. Fiche individuelle' },
                { id: 'historique_service', label: '4. Délivrances par service' },
                { id: 'rapport_mensuel', label: '5. Rapport mensuel' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDocType(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  docType === tab.id ? 'bg-white text-[#17365D] shadow-xs' : 'text-slate-600 hover:text-[#17365D]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-2 text-xs font-semibold text-[#17365D] bg-[#EAF2F8] hover:bg-[#dce9f4] border border-[#C6DAEC] rounded flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>IMPRIMER</span>
            </button>
            <button
              type="button"
              onClick={() => exportToPdf(documentData)}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#2563A6] hover:bg-[#1d518a] rounded flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>TÉLÉCHARGER PDF</span>
            </button>
            <button
              type="button"
              onClick={() => exportToExcel(documentData)}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#219653] hover:bg-[#1a7c43] rounded flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>EXPORTER EXCEL</span>
            </button>
          </div>
        </div>

        {/* Context parameter selector */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 text-sm">
          {docType === 'bon_delivrance' && (
            <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto min-w-0 max-w-full">
              <span className="text-xs font-semibold text-slate-700 shrink-0">Sélectionner la décharge :</span>
              <select
                value={selectedDeliveryId}
                onChange={(e) => setSelectedDeliveryId(e.target.value)}
                className="w-full sm:w-auto max-w-full min-w-0 px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
              >
                {activeDeliveries.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.dischargeNumber} — {d.supplyDesignation} ({d.serviceName}, {formatFrenchDate(d.deliveryDate)})
                  </option>
                ))}
              </select>
            </label>
          )}

          {docType === 'fiche_fourniture' && (
            <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto min-w-0 max-w-full">
              <span className="text-xs font-semibold text-slate-700 shrink-0">Fourniture :</span>
              <select
                value={selectedSupplyId}
                onChange={(e) => setSelectedSupplyId(e.target.value)}
                className="w-full sm:w-auto max-w-full min-w-0 px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
              >
                {activeSupplies.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.designation}
                  </option>
                ))}
              </select>
            </label>
          )}

          {docType === 'historique_service' && (
            <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto min-w-0 max-w-full">
              <span className="text-xs font-semibold text-slate-700 shrink-0">Service bénéficiaire :</span>
              <select
                value={selectedServiceId}
                onChange={(e) => setSelectedServiceId(e.target.value)}
                className="w-full sm:w-auto max-w-full min-w-0 px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
              >
                {workspace.services.map((srv) => (
                  <option key={srv.id} value={srv.id}>
                    {srv.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {docType === 'rapport_mensuel' && (
            <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto min-w-0 max-w-full">
              <span className="text-xs font-semibold text-slate-700 shrink-0">Mois concerné :</span>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full sm:w-auto px-3 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded"
              />
            </label>
          )}
        </div>
      </div>

      {/* Printable Official Administrative Sheet Preview */}
      <article className="bg-white border border-[#D4E2F0] rounded-lg p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto print-sheet">
        {/* Official Administrative Header */}
        <header className="border-b-2 border-[#17365D] pb-4 mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <AdminEmblem logoDataUrl={workspace.settings.logoDataUrl} size={48} />
            <div className="min-w-0">
              <p className="text-sm font-bold uppercase text-[#17365D] break-words">
                {workspace.settings.administrationName}
              </p>
              <p className="text-xs font-medium text-slate-600 break-words">
                {workspace.settings.managingServiceName}
              </p>
              <p className="text-[11px] text-slate-500 break-words">
                {[workspace.settings.address, workspace.settings.phone, workspace.settings.email]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </div>
          <div className="text-left sm:text-right text-xs text-slate-600 shrink-0">
            <p className="font-mono-tabular font-semibold text-[#17365D]">
              Date : {new Date().toLocaleDateString('fr-FR')}
            </p>
            {documentData.reference && (
              <p className="font-mono-tabular mt-0.5">Réf. : {documentData.reference}</p>
            )}
          </div>
        </header>

        {/* Document Title */}
        <div className="mb-6 text-center">
          <h2 className="text-lg sm:text-xl font-bold text-[#17365D] tracking-tight">
            <EditableText
              value={documentData.title}
              canEdit={canInlineEdit}
              onSave={(v) => onSaveText(activeReportTitleKey, v)}
            />
          </h2>
          {documentData.subtitle && (
            <p className="text-xs text-slate-600 mt-1">{documentData.subtitle}</p>
          )}
        </div>

        {/* Metadata Summary Box */}
        {documentData.metaLines && documentData.metaLines.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 bg-[#EAF2F8]/55 border border-[#D4E2F0] rounded p-3 sm:p-4 mb-6 text-xs">
            {documentData.metaLines.map((m) => (
              <div key={m.label} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200/70 pb-1">
                <span className="font-semibold text-[#17365D]">{m.label} :</span>
                <span className="text-slate-800 font-medium break-words">{m.value}</span>
              </div>
            ))}
          </div>
        )}

        {/* Table */}
        <div className="overflow-x-auto mb-8">
          <table className="w-full text-left border-collapse border border-slate-300 text-xs">
            <thead>
              <tr className="bg-[#17365D] text-white">
                {documentData.columns.map((col) => (
                  <th key={col} className="py-2.5 px-3 border border-[#17365D] font-semibold">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {documentData.rows.map((row, idx) => (
                <tr key={idx} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={`py-2 px-3 border border-slate-300 ${
                        typeof cell === 'number' ? 'font-mono-tabular text-right font-medium' : ''
                      }`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
              {documentData.rows.length === 0 && (
                <tr>
                  <td colSpan={documentData.columns.length} className="py-6 text-center text-slate-500 border border-slate-300">
                    Aucune donnée disponible pour ce document sur la sélection choisie.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Official Signatures & Administration Stamp */}
        <footer className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4">
          <div className="border border-slate-300 rounded p-3 h-28 flex flex-col justify-between text-center">
            <p className="text-xs font-bold text-[#17365D]">Signature du responsable du stock</p>
            <p className="text-[11px] text-slate-400">Nom, date et visa</p>
          </div>
          <div className="border border-slate-300 rounded p-3 h-28 flex flex-col justify-between text-center">
            <p className="text-xs font-bold text-[#17365D]">
              {documentData.beneficiaryLabel || 'Signature du bénéficiaire'}
            </p>
            <p className="text-[11px] text-slate-400">Lu et approuvé · Réception conforme</p>
          </div>
          <div className="border border-slate-300 rounded p-3 h-28 flex flex-col justify-between text-center">
            <p className="text-xs font-bold text-[#17365D]">Cachet de l'administration</p>
            <p className="text-[11px] text-slate-400">Sceau officiel</p>
          </div>
        </footer>
      </article>
    </div>
  );
}
