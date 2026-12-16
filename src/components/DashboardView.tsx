import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Boxes,
  Building2,
  ClipboardList,
  PackageCheck,
  PackageX,
  TrendingUp,
} from 'lucide-react';
import { tLabel } from '../lib/labels';
import type { TextKey } from '../lib/labels';
import type { AdminSettings, NavSectionId, UserAccount, WorkspaceSnapshot } from '../types';
import { EditableLabelButton, EditableText } from './EditableText';

interface DashboardViewProps {
  workspace: WorkspaceSnapshot;
  currentUser: UserAccount;
  adminEditMode: boolean;
  onNavigate: (section: NavSectionId) => void;
  onSaveText: (key: TextKey, value: string) => Promise<void>;
  onSaveSetting: (patch: Partial<AdminSettings>) => Promise<void>;
}

const MONTH_LABELS: Record<string, string> = {
  '01': 'Jan',
  '02': 'Fév',
  '03': 'Mar',
  '04': 'Avr',
  '05': 'Mai',
  '06': 'Juin',
  '07': 'Juil',
  '08': 'Août',
  '09': 'Sept',
  '10': 'Oct',
  '11': 'Nov',
  '12': 'Déc',
};

function formatMonthKey(ym: string): string {
  const [year, month] = ym.split('-');
  return `${MONTH_LABELS[month] || month} ${year?.slice(2) || ''}`;
}

export function DashboardView({
  workspace,
  currentUser,
  adminEditMode,
  onNavigate,
  onSaveText,
  onSaveSetting,
}: DashboardViewProps) {
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);
  const canEdit = currentUser.role === 'ADMIN' && adminEditMode;
  const s = workspace.settings;

  const activeSupplies = useMemo(
    () => workspace.supplies.filter((item) => !item.deletedAt),
    [workspace.supplies],
  );
  const activeEntries = useMemo(
    () => workspace.entries.filter((e) => !e.deletedAt),
    [workspace.entries],
  );
  const activeDeliveries = useMemo(
    () => workspace.deliveries.filter((d) => !d.deletedAt),
    [workspace.deliveries],
  );
  const activeServices = useMemo(
    () => workspace.services.filter((srv) => srv.active),
    [workspace.services],
  );

  const kpis = useMemo(() => {
    const totalSuppliesCount = activeSupplies.length;
    const totalAvailableQty = activeSupplies.reduce((sum, item) => sum + item.remainingStock, 0);
    const totalEntriesCount = activeEntries.length;
    const totalDeliveriesCount = activeDeliveries.length;
    const servicesCount = activeServices.length;
    const lowStockSupplies = activeSupplies.filter((item) => item.status === 'LOW');
    const outOfStockSupplies = activeSupplies.filter((item) => item.status === 'OUT');

    return {
      totalSuppliesCount,
      totalAvailableQty,
      totalEntriesCount,
      totalDeliveriesCount,
      servicesCount,
      lowStockSupplies,
      outOfStockSupplies,
    };
  }, [activeSupplies, activeEntries, activeDeliveries, activeServices]);

  // 1. Most used supplies (by totalDeliveries)
  const topUsedSupplies = useMemo(() => {
    return [...activeSupplies]
      .sort((a, b) => b.totalDeliveries - a.totalDeliveries)
      .slice(0, 6);
  }, [activeSupplies]);

  // 2 & 3 & 4. Monthly movements (entries vs deliveries) & remaining stock evolution
  const monthlyStats = useMemo(() => {
    const monthSet = new Set<string>();
    for (const e of activeEntries) {
      monthSet.add(e.receivedDate.slice(0, 7));
    }
    for (const d of activeDeliveries) {
      monthSet.add(d.deliveryDate.slice(0, 7));
    }
    const months = Array.from(monthSet).sort().slice(-6);
    const baseInitialStock = activeSupplies.reduce((sum, item) => sum + item.initialStock, 0);

    // Calculate cumulative stock before the window
    const firstMonth = months[0] || '9999-99';
    let runningStock = baseInitialStock;
    for (const e of activeEntries) {
      if (e.receivedDate.slice(0, 7) < firstMonth) runningStock += e.quantity;
    }
    for (const d of activeDeliveries) {
      if (d.deliveryDate.slice(0, 7) < firstMonth) runningStock -= d.quantity;
    }

    return months.map((m) => {
      const entriesQty = activeEntries
        .filter((e) => e.receivedDate.startsWith(m))
        .reduce((sum, e) => sum + e.quantity, 0);
      const deliveriesQty = activeDeliveries
        .filter((d) => d.deliveryDate.startsWith(m))
        .reduce((sum, d) => sum + d.quantity, 0);
      runningStock = runningStock + entriesQty - deliveriesQty;
      return {
        month: m,
        label: formatMonthKey(m),
        entriesQty,
        deliveriesQty,
        remainingStock: runningStock,
      };
    });
  }, [activeSupplies, activeEntries, activeDeliveries]);

  // Service distribution
  const serviceUsage = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of activeDeliveries) {
      map.set(d.serviceName, (map.get(d.serviceName) || 0) + d.quantity);
    }
    return Array.from(map.entries())
      .map(([name, qty]) => ({ name, qty }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 6);
  }, [activeDeliveries]);

  const maxMonthlyFlow = Math.max(
    1,
    ...monthlyStats.map((m) => Math.max(m.entriesQty, m.deliveriesQty)),
  );
  const maxRemainingTrend = Math.max(1, ...monthlyStats.map((m) => m.remainingStock));
  const minRemainingTrend = Math.min(0, ...monthlyStats.map((m) => m.remainingStock));
  const maxTopUsed = Math.max(1, ...topUsedSupplies.map((item) => item.totalDeliveries));
  const totalInQty = activeEntries.reduce((sum, e) => sum + e.quantity, 0);
  const totalOutQty = activeDeliveries.reduce((sum, d) => sum + d.quantity, 0);
  const alertItems = [...kpis.outOfStockSupplies, ...kpis.lowStockSupplies];

  return (
    <div className="space-y-6">
      {/* Administrative Welcome Header */}
      <section className="bg-white border border-[#D4E2F0] rounded-lg p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="text-xs font-semibold text-[#2563A6] uppercase tracking-wider flex flex-wrap items-center gap-1.5">
            <EditableText
              value={tLabel(s, 'dashboard.welcomeKicker')}
              canEdit={canEdit}
              onSave={(v) => onSaveText('dashboard.welcomeKicker', v)}
            />
            <span aria-hidden="true">·</span>
            <EditableText
              value={s.managingServiceName}
              canEdit={canEdit}
              onSave={(v) => onSaveSetting({ managingServiceName: v })}
            />
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#17365D]">
            <EditableText
              value={s.administrationName}
              canEdit={canEdit}
              onSave={(v) => onSaveSetting({ administrationName: v })}
            />
          </h2>
          <div className="text-sm text-slate-600 flex flex-wrap items-center gap-1">
            <span>
              Bienvenue, <span className="font-semibold text-slate-900">{currentUser.fullName}</span> ({currentUser.role === 'ADMIN' ? 'Administrateur' : 'Utilisateur'}).
            </span>
            <EditableText
              value={tLabel(s, 'dashboard.welcomeSubtitle')}
              canEdit={canEdit}
              multiline
              onSave={(v) => onSaveText('dashboard.welcomeSubtitle', v)}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {(currentUser.role === 'ADMIN' || currentUser.permissions.canCreateEntry) && (
            <EditableLabelButton
              value={tLabel(s, 'dashboard.btnEntry')}
              canEdit={canEdit}
              onClick={() => onNavigate('entries')}
              onSave={(v) => onSaveText('dashboard.btnEntry', v)}
              icon={<ArrowDownToLine className="w-4 h-4 shrink-0" />}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#219653] hover:bg-[#1a7c43] rounded flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            />
          )}
          {(currentUser.role === 'ADMIN' || currentUser.permissions.canCreateDelivery) && (
            <EditableLabelButton
              value={tLabel(s, 'dashboard.btnDelivery')}
              canEdit={canEdit}
              onClick={() => onNavigate('deliveries')}
              onSave={(v) => onSaveText('dashboard.btnDelivery', v)}
              icon={<ArrowUpFromLine className="w-4 h-4 shrink-0" />}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#2563A6] hover:bg-[#1d518a] rounded flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            />
          )}
          <EditableLabelButton
            value={tLabel(s, 'dashboard.btnStock')}
            canEdit={canEdit}
            onClick={() => onNavigate('stock')}
            onSave={(v) => onSaveText('dashboard.btnStock', v)}
            className="px-4 py-2 text-sm font-semibold text-[#17365D] bg-[#EAF2F8] hover:bg-[#dce9f4] border border-[#C6DAEC] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          />
        </div>
      </section>

      {/* 7 KPI Metrics Grid */}
      <section aria-label="Indicateurs clés du stock">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 min-w-0">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <EditableText
                value={tLabel(s, 'dashboard.kpi.suppliesTitle')}
                canEdit={canEdit}
                onSave={(v) => onSaveText('dashboard.kpi.suppliesTitle', v)}
              />
              <Boxes className="w-4 h-4 text-[#2563A6] shrink-0" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#17365D] font-mono-tabular">
              {kpis.totalSuppliesCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              <EditableText
                value={tLabel(s, 'dashboard.kpi.suppliesSub')}
                canEdit={canEdit}
                onSave={(v) => onSaveText('dashboard.kpi.suppliesSub', v)}
              />
            </p>
          </div>

          <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 min-w-0">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <EditableText
                value={tLabel(s, 'dashboard.kpi.stockTitle')}
                canEdit={canEdit}
                onSave={(v) => onSaveText('dashboard.kpi.stockTitle', v)}
              />
              <PackageCheck className="w-4 h-4 text-[#219653] shrink-0" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#219653] font-mono-tabular">
              {kpis.totalAvailableQty.toLocaleString('fr-FR')}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              <EditableText
                value={tLabel(s, 'dashboard.kpi.stockSub')}
                canEdit={canEdit}
                onSave={(v) => onSaveText('dashboard.kpi.stockSub', v)}
              />
            </p>
          </div>

          <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 min-w-0">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <EditableText
                value={tLabel(s, 'dashboard.kpi.entriesTitle')}
                canEdit={canEdit}
                onSave={(v) => onSaveText('dashboard.kpi.entriesTitle', v)}
              />
              <ArrowDownToLine className="w-4 h-4 text-[#2563A6] shrink-0" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#17365D] font-mono-tabular">
              {kpis.totalEntriesCount}
            </p>
            <p className="mt-1 text-xs text-slate-500 font-mono-tabular">
              +{totalInQty.toLocaleString('fr-FR')} unités réceptionnées
            </p>
          </div>

          <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 min-w-0">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <EditableText
                value={tLabel(s, 'dashboard.kpi.deliveriesTitle')}
                canEdit={canEdit}
                onSave={(v) => onSaveText('dashboard.kpi.deliveriesTitle', v)}
              />
              <ClipboardList className="w-4 h-4 text-[#2563A6] shrink-0" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#17365D] font-mono-tabular">
              {kpis.totalDeliveriesCount}
            </p>
            <p className="mt-1 text-xs text-slate-500 font-mono-tabular">
              -{totalOutQty.toLocaleString('fr-FR')} unités distribuées
            </p>
          </div>

          <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 min-w-0">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <EditableText
                value={tLabel(s, 'dashboard.kpi.servicesTitle')}
                canEdit={canEdit}
                onSave={(v) => onSaveText('dashboard.kpi.servicesTitle', v)}
              />
              <Building2 className="w-4 h-4 text-[#2563A6] shrink-0" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#17365D] font-mono-tabular">
              {kpis.servicesCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              <EditableText
                value={tLabel(s, 'dashboard.kpi.servicesSub')}
                canEdit={canEdit}
                onSave={(v) => onSaveText('dashboard.kpi.servicesSub', v)}
              />
            </p>
          </div>

          <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 min-w-0">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <EditableText
                value={tLabel(s, 'dashboard.kpi.lowStockTitle')}
                canEdit={canEdit}
                onSave={(v) => onSaveText('dashboard.kpi.lowStockTitle', v)}
              />
              <AlertTriangle className="w-4 h-4 text-[#F2994A] shrink-0" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#D97706] font-mono-tabular">
              {kpis.lowStockSupplies.length}
            </p>
            <p className="mt-1 text-xs text-[#B45309]">
              <EditableText
                value={tLabel(s, 'dashboard.kpi.lowStockSub')}
                canEdit={canEdit}
                onSave={(v) => onSaveText('dashboard.kpi.lowStockSub', v)}
              />
            </p>
          </div>

          <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 sm:col-span-2 lg:col-span-2 min-w-0">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <EditableText
                value={tLabel(s, 'dashboard.kpi.outStockTitle')}
                canEdit={canEdit}
                onSave={(v) => onSaveText('dashboard.kpi.outStockTitle', v)}
              />
              <PackageX className="w-4 h-4 text-[#D64545] shrink-0" />
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-4">
              <p className="text-2xl font-bold text-[#D64545] font-mono-tabular">
                {kpis.outOfStockSupplies.length}
              </p>
              {kpis.outOfStockSupplies.length > 0 ? (
                <p className="text-xs font-medium text-[#D64545] truncate">
                  Critique : {kpis.outOfStockSupplies.map((item) => item.designation).join(', ')}
                </p>
              ) : (
                <p className="text-xs font-medium text-[#219653]">Aucune rupture critique détectée</p>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              <EditableText
                value={tLabel(s, 'dashboard.kpi.outStockSub')}
                canEdit={canEdit}
                onSave={(v) => onSaveText('dashboard.kpi.outStockSub', v)}
              />
            </p>
          </div>
        </div>
      </section>

      {/* 4 Modern Charts Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Fournitures les plus utilisées */}
        <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 sm:p-5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-[#17365D]">
                <EditableText
                  value={tLabel(s, 'dashboard.chart.topUsedTitle')}
                  canEdit={canEdit}
                  onSave={(v) => onSaveText('dashboard.chart.topUsedTitle', v)}
                />
              </h3>
              <p className="text-xs text-slate-500">
                <EditableText
                  value={tLabel(s, 'dashboard.chart.topUsedSub')}
                  canEdit={canEdit}
                  onSave={(v) => onSaveText('dashboard.chart.topUsedSub', v)}
                />
              </p>
            </div>
            <span className="text-xs font-mono-tabular text-slate-500">Top 6</span>
          </div>

          <div className="space-y-3">
            {topUsedSupplies.map((item) => {
              const pct = Math.round((item.totalDeliveries / maxTopUsed) * 100);
              return (
                <div key={item.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 truncate pr-2">
                      {item.code} · {item.designation}
                    </span>
                    <span className="font-mono-tabular font-semibold text-[#17365D] shrink-0">
                      {item.totalDeliveries} {item.unit}
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-[#EAF2F8] rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-[#2563A6] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {topUsedSupplies.length === 0 && (
              <p className="text-sm text-slate-500 py-8 text-center">Aucune délivrance enregistrée.</p>
            )}
          </div>
        </div>

        {/* Chart 2: Mouvements mensuels du stock (Entrées vs Sorties) */}
        <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 sm:p-5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-[#17365D]">
                <EditableText
                  value={tLabel(s, 'dashboard.chart.monthlyTitle')}
                  canEdit={canEdit}
                  onSave={(v) => onSaveText('dashboard.chart.monthlyTitle', v)}
                />
              </h3>
              <p className="text-xs text-slate-500">
                <EditableText
                  value={tLabel(s, 'dashboard.chart.monthlySub')}
                  canEdit={canEdit}
                  onSave={(v) => onSaveText('dashboard.chart.monthlySub', v)}
                />
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5 text-slate-700">
                <span className="w-2.5 h-2.5 bg-[#219653] inline-block rounded-xs" />
                Entrées
              </span>
              <span className="flex items-center gap-1.5 text-slate-700">
                <span className="w-2.5 h-2.5 bg-[#2563A6] inline-block rounded-xs" />
                Délivrances
              </span>
            </div>
          </div>

          <div className="h-52 flex items-end justify-between gap-2 sm:gap-3 pt-6 pb-2 border-b border-slate-200">
            {monthlyStats.map((m) => {
              const inHeight = Math.max(4, Math.round((m.entriesQty / maxMonthlyFlow) * 145));
              const outHeight = Math.max(4, Math.round((m.deliveriesQty / maxMonthlyFlow) * 145));
              const isHovered = hoveredMonth === m.month;
              return (
                <div
                  key={m.month}
                  onMouseEnter={() => setHoveredMonth(m.month)}
                  onMouseLeave={() => setHoveredMonth(null)}
                  className="flex-1 flex flex-col items-center gap-1.5 relative min-w-0"
                >
                  {isHovered && (
                    <div className="absolute -top-6 bg-[#17365D] text-white text-[11px] font-mono-tabular px-2 py-0.5 rounded whitespace-nowrap z-10">
                      +{m.entriesQty} / -{m.deliveriesQty}
                    </div>
                  )}
                  <div className="flex items-end gap-1 sm:gap-1.5 h-40">
                    <div
                      className="w-3 sm:w-5 bg-[#219653] rounded-t-xs transition-all"
                      style={{ height: `${inHeight}px` }}
                      title={`Entrées : ${m.entriesQty}`}
                    />
                    <div
                      className="w-3 sm:w-5 bg-[#2563A6] rounded-t-xs transition-all"
                      style={{ height: `${outHeight}px` }}
                      title={`Délivrances : ${m.deliveriesQty}`}
                    />
                  </div>
                  <span className="text-[11px] font-medium text-slate-600 truncate max-w-full">{m.label}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 font-mono-tabular">
            <span>Total entrées : +{totalInQty.toLocaleString('fr-FR')}</span>
            <span>Total sorties : -{totalOutQty.toLocaleString('fr-FR')}</span>
          </div>
        </div>

        {/* Chart 3: Évolution du stock restant */}
        <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 sm:p-5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-[#17365D] flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#2563A6]" />
                <EditableText
                  value={tLabel(s, 'dashboard.chart.trendTitle')}
                  canEdit={canEdit}
                  onSave={(v) => onSaveText('dashboard.chart.trendTitle', v)}
                />
              </h3>
              <p className="text-xs text-slate-500">
                <EditableText
                  value={tLabel(s, 'dashboard.chart.trendSub')}
                  canEdit={canEdit}
                  onSave={(v) => onSaveText('dashboard.chart.trendSub', v)}
                />
              </p>
            </div>
            <span className="text-xs font-mono-tabular font-semibold text-[#219653]">
              Actuel : {kpis.totalAvailableQty.toLocaleString('fr-FR')}
            </span>
          </div>

          {monthlyStats.length > 0 ? (
            <div className="w-full">
              <svg viewBox="0 0 440 175" className="w-full h-48 overflow-visible">
                {/* Horizontal grid lines */}
                {[0, 1, 2, 3].map((step) => {
                  const y = 18 + step * 40;
                  return (
                    <line
                      key={step}
                      x1="36"
                      y1={y}
                      x2="425"
                      y2={y}
                      stroke="#E2E8F0"
                      strokeWidth="1"
                    />
                  );
                })}
                {(() => {
                  const span = Math.max(1, maxRemainingTrend - minRemainingTrend);
                  const pts = monthlyStats.map((m, idx) => {
                    const x =
                      monthlyStats.length === 1
                        ? 230
                        : 48 + (idx * 365) / (monthlyStats.length - 1);
                    const y = 138 - ((m.remainingStock - minRemainingTrend) / span) * 114;
                    return { x, y, ...m };
                  });
                  const polyPoints = pts.map((p) => `${p.x},${p.y}`).join(' ');
                  const areaPoints = `48,142 ${polyPoints} ${pts[pts.length - 1].x},142`;

                  return (
                    <>
                      <polygon points={areaPoints} fill="#2563A6" fillOpacity="0.12" />
                      <polyline
                        fill="none"
                        stroke="#2563A6"
                        strokeWidth="2.5"
                        points={polyPoints}
                      />
                      {pts.map((p) => (
                        <g key={p.month}>
                          <circle cx={p.x} cy={p.y} r="4.5" fill="#17365D" stroke="#FFFFFF" strokeWidth="1.5" />
                          <text
                            x={p.x}
                            y={p.y - 10}
                            textAnchor="middle"
                            className="fill-[#17365D] text-[10px] font-semibold"
                          >
                            {p.remainingStock}
                          </text>
                          <text
                            x={p.x}
                            y="162"
                            textAnchor="middle"
                            className="fill-slate-500 text-[10px]"
                          >
                            {p.label}
                          </text>
                        </g>
                      ))}
                    </>
                  );
                })()}
              </svg>
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-8 text-center">Données insuffisantes.</p>
          )}
        </div>

        {/* Chart 4: Délivrances par service bénéficiaire */}
        <div className="bg-white border border-[#D4E2F0] rounded-lg p-4 sm:p-5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-[#17365D]">
                <EditableText
                  value={tLabel(s, 'dashboard.chart.servicesTitle')}
                  canEdit={canEdit}
                  onSave={(v) => onSaveText('dashboard.chart.servicesTitle', v)}
                />
              </h3>
              <p className="text-xs text-slate-500">
                <EditableText
                  value={tLabel(s, 'dashboard.chart.servicesSub')}
                  canEdit={canEdit}
                  onSave={(v) => onSaveText('dashboard.chart.servicesSub', v)}
                />
              </p>
            </div>
            <span className="text-xs font-mono-tabular text-slate-500">
              {serviceUsage.length} services
            </span>
          </div>

          <div className="space-y-3">
            {serviceUsage.map((srv) => {
              const maxSrv = Math.max(1, serviceUsage[0]?.qty || 1);
              const pct = Math.round((srv.qty / maxSrv) * 100);
              return (
                <div key={srv.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 truncate pr-2">{srv.name}</span>
                    <span className="font-mono-tabular font-semibold text-[#17365D]">
                      {srv.qty} unités
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-[#EAF2F8] rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-[#17365D] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Stock Alerts Panel */}
      <section className="bg-white border border-[#D4E2F0] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[#17365D]">
              <EditableText
                value={tLabel(s, 'dashboard.alertsTitle')}
                canEdit={canEdit}
                onSave={(v) => onSaveText('dashboard.alertsTitle', v)}
              />
            </h3>
            <p className="text-xs text-slate-500">
              <EditableText
                value={tLabel(s, 'dashboard.alertsSub')}
                canEdit={canEdit}
                onSave={(v) => onSaveText('dashboard.alertsSub', v)}
              />
            </p>
          </div>
          <EditableLabelButton
            value={tLabel(s, 'dashboard.alertsAction')}
            canEdit={canEdit}
            onClick={() => onNavigate('entries')}
            onSave={(v) => onSaveText('dashboard.alertsAction', v)}
            className="px-3 py-1.5 text-xs font-semibold text-[#2563A6] bg-[#EAF2F8] hover:bg-[#dce9f4] rounded whitespace-nowrap shrink-0 cursor-pointer"
          />
        </div>

        {alertItems.length === 0 ? (
          <div className="p-6 text-sm text-[#219653] font-medium">
            Tous les articles disposent actuellement d'un niveau de stock suffisant.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Désignation</th>
                  <th className="py-2.5 px-4">Catégorie</th>
                  <th className="py-2.5 px-4 text-right">Stock restant</th>
                  <th className="py-2.5 px-4 text-right">Seuil minimal</th>
                  <th className="py-2.5 px-4">État</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {alertItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono-tabular text-slate-600">{item.code}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{item.designation}</td>
                    <td className="py-2.5 px-4 text-slate-600">{item.category}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                      {item.remainingStock} {item.unit}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular text-slate-600">
                      {item.minAlertQty} {item.unit}
                    </td>
                    <td className="py-2.5 px-4">
                      {item.status === 'OUT' ? (
                        <span className="font-semibold text-xs text-[#D64545] flex items-center gap-1.5">
                          <PackageX className="w-3.5 h-3.5" />
                          Rupture de stock
                        </span>
                      ) : (
                        <span className="font-semibold text-xs text-[#D97706] flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Stock faible
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
