import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BarChart3,
  Boxes,
  CheckCircle2,
  ClipboardList,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { AdminEmblem } from './components/AdminEmblem';
import { DashboardView } from './components/DashboardView';
import { DeliveriesView } from './components/DeliveriesView';
import { EditableLabelButton, EditableText } from './components/EditableText';
import { EntriesView } from './components/EntriesView';
import { HistoryView } from './components/HistoryView';
import { LoginView } from './components/LoginView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { StockTableView } from './components/StockTableView';
import { SuppliesView } from './components/SuppliesView';
import { UsersView } from './components/UsersView';
import { apiRequest, fetchAuthStatus, setAuthToken } from './lib/api';
import { tLabel } from './lib/labels';
import type { TextKey } from './lib/labels';
import type { AdminSettings, NavSectionId, UserAccount, WorkspaceSnapshot } from './types';

interface NavItem {
  id: NavSectionId;
  textKey: TextKey;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', textKey: 'nav.dashboard', icon: LayoutDashboard },
  { id: 'supplies', textKey: 'nav.supplies', icon: Boxes },
  { id: 'entries', textKey: 'nav.entries', icon: ArrowDownToLine },
  { id: 'deliveries', textKey: 'nav.deliveries', icon: ArrowUpFromLine },
  { id: 'stock', textKey: 'nav.stock', icon: ClipboardList },
  { id: 'history', textKey: 'nav.history', icon: History },
  { id: 'reports', textKey: 'nav.reports', icon: BarChart3 },
  { id: 'settings', textKey: 'nav.settings', icon: Settings },
  { id: 'users', textKey: 'nav.users', icon: Users },
];

export default function App() {
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [needsAdminBootstrap, setNeedsAdminBootstrap] = useState(false);
  const [bootMeta, setBootMeta] = useState<{
    administrationName: string;
    managingServiceName: string;
    logoDataUrl: string;
    customTexts: Record<string, string>;
  }>({
    administrationName: "Direction Générale de l'Administration et des Moyens Généraux",
    managingServiceName: 'Service de la Logistique et des Approvisionnements',
    logoDataUrl: '',
    customTexts: {},
  });

  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [adminEditMode, setAdminEditMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setBootError(null);
    try {
      const status = await fetchAuthStatus();
      setNeedsAdminBootstrap(status.needsAdminBootstrap);
      setBootMeta({
        administrationName: status.administrationName,
        managingServiceName: status.managingServiceName,
        logoDataUrl: status.logoDataUrl,
        customTexts: status.customTexts || {},
      });
    } catch (err) {
      setBootError(
        err instanceof Error
          ? err.message
          : 'Impossible de contacter le serveur administratif.',
      );
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (!workspace?.settings) return;
    const root = document.documentElement;
    root.style.setProperty('--color-navy', workspace.settings.primaryNavy || '#17365D');
    root.style.setProperty('--color-pro-blue', workspace.settings.accentBlue || '#2563A6');
    root.style.setProperty('--color-light-blue', workspace.settings.backgroundBlue || '#EAF2F8');
    document.title = tLabel(workspace.settings, 'app.title');
  }, [workspace?.settings]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

  async function handleAuthenticated(user: UserAccount) {
    try {
      const ws = await apiRequest<WorkspaceSnapshot>('/api/workspace');
      setCurrentUser(user);
      setNeedsAdminBootstrap(false);
      setAdminEditMode(false);
      setWorkspace(ws);
      setActiveSection('dashboard');
    } catch (err) {
      setAuthToken(null);
      setCurrentUser(null);
      setBootError(
        err instanceof Error ? err.message : 'Erreur lors du chargement des données.',
      );
    }
  }

  function handleLogout() {
    setAuthToken(null);
    setCurrentUser(null);
    setWorkspace(null);
    setAdminEditMode(false);
    loadStatus();
  }

  function handleWorkspaceUpdate(nextWs: WorkspaceSnapshot, msg?: string) {
    setWorkspace(nextWs);
    if (msg) setNotice(msg);
  }

  async function handleSaveCustomText(key: TextKey, newValue: string) {
    if (!workspace) return;
    const nextCustomTexts = {
      ...(workspace.settings.customTexts || {}),
      [key]: newValue,
    };
    const res = await apiRequest<{ workspace: WorkspaceSnapshot }>('/api/settings', {
      method: 'PUT',
      body: {
        ...workspace.settings,
        customTexts: nextCustomTexts,
      },
    });
    setWorkspace(res.workspace);
    setNotice(`Libellé mis à jour : "${newValue}".`);
  }

  async function handleSaveSettingField(patch: Partial<AdminSettings>) {
    if (!workspace) return;
    const res = await apiRequest<{ workspace: WorkspaceSnapshot }>('/api/settings', {
      method: 'PUT',
      body: {
        ...workspace.settings,
        ...patch,
      },
    });
    setWorkspace(res.workspace);
    setNotice('Intitulé mis à jour.');
  }

  if (bootLoading) {
    return (
      <div className="min-h-screen bg-[#EAF2F8] flex items-center justify-center p-6">
        <div className="bg-white border border-[#D4E2F0] rounded-lg px-6 py-4 text-sm font-medium text-[#17365D]">
          Chargement du système administratif...
        </div>
      </div>
    );
  }

  if (bootError && !currentUser) {
    return (
      <div className="min-h-screen bg-[#EAF2F8] flex items-center justify-center p-6">
        <div className="bg-white border border-[#D4E2F0] rounded-lg p-6 max-w-md w-full space-y-4">
          <h2 className="text-base font-bold text-[#17365D]">Connexion au serveur</h2>
          <p className="text-sm text-[#D64545]">{bootError}</p>
          <button
            type="button"
            onClick={() => {
              setBootLoading(true);
              loadStatus();
            }}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#2563A6] hover:bg-[#1d518a] rounded cursor-pointer"
          >
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  if (!currentUser || !workspace) {
    return (
      <LoginView
        needsAdminBootstrap={needsAdminBootstrap}
        administrationName={bootMeta.administrationName}
        managingServiceName={bootMeta.managingServiceName}
        logoDataUrl={bootMeta.logoDataUrl}
        customTexts={bootMeta.customTexts}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const canInlineEdit = currentUser.role === 'ADMIN' && adminEditMode;
  const activeNav = NAV_ITEMS.find((item) => item.id === activeSection) || NAV_ITEMS[0];
  const activeNavLabel = tLabel(workspace.settings, activeNav.textKey);
  const navyBg = workspace.settings.primaryNavy || '#17365D';
  const accentBg = workspace.settings.accentBlue || '#2563A6';
  const canvasBg = workspace.settings.backgroundBlue || '#EAF2F8';

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: canvasBg }}>
      {/* Main Administrative Header */}
      <header
        className="text-white border-b border-white/15 sticky top-0 z-30 no-print"
        style={{ backgroundColor: navyBg }}
      >
        <div className="px-3 sm:px-4 lg:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-2 min-w-[40px] min-h-[40px] flex items-center justify-center text-white hover:bg-white/10 rounded cursor-pointer shrink-0"
              aria-label="Ouvrir le menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <AdminEmblem logoDataUrl={workspace.settings.logoDataUrl} size={40} className="shrink-0" />

            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-tight truncate">
                <EditableText
                  value={tLabel(workspace.settings, 'app.title')}
                  canEdit={canInlineEdit}
                  darkSurface
                  onSave={(v) => handleSaveCustomText('app.title', v)}
                />
              </h1>
              <p className="text-[11px] sm:text-xs text-blue-100/85 truncate">
                <EditableText
                  value={tLabel(workspace.settings, 'app.subtitle')}
                  canEdit={canInlineEdit}
                  darkSurface
                  onSave={(v) => handleSaveCustomText('app.subtitle', v)}
                />
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {currentUser.role === 'ADMIN' && adminEditMode && (
              <button
                type="button"
                onClick={() => setAdminEditMode(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border bg-[#219653] border-[#219653] text-white hover:bg-[#1a7c43] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Désactiver les crayons d'édition directe"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Quitter le mode édition</span>
              </button>
            )}

            <div className="hidden md:block text-right text-xs leading-tight">
              <p className="font-semibold text-white">{currentUser.fullName}</p>
              <p className="text-blue-200 text-[11px]">
                {currentUser.role === 'ADMIN' ? 'Administrateur' : 'Utilisateur'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/20 border border-white/20 rounded flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              title="Se déconnecter"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Déconnexion</span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 flex relative">
        {/* Desktop & Mobile Sidebar */}
        <aside
          className={`${
            mobileMenuOpen
              ? 'fixed inset-y-0 left-0 z-50 flex flex-col shadow-2xl'
              : 'hidden'
          } lg:static lg:flex lg:flex-col w-72 lg:w-64 max-w-[85vw] shrink-0 bg-white border-r border-[#D4E2F0] overflow-y-auto no-print`}
        >
          {/* Mobile Drawer Top Header */}
          <div
            className="lg:hidden px-4 py-3 text-white flex items-center justify-between gap-2 shrink-0"
            style={{ backgroundColor: navyBg }}
          >
            <div className="min-w-0">
              <p className="text-xs font-bold truncate">{currentUser.fullName}</p>
              <p className="text-[11px] text-blue-200">
                {currentUser.role === 'ADMIN' ? 'Administrateur' : 'Utilisateur'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="p-1.5 text-white hover:bg-white/15 rounded cursor-pointer shrink-0"
              aria-label="Fermer le menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-4 border-b border-slate-100">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Navigation principale
            </p>
            <p className="text-xs font-medium text-[#17365D] truncate mt-0.5">
              <EditableText
                value={workspace.settings.managingServiceName}
                canEdit={canInlineEdit}
                onSave={(v) => handleSaveSettingField({ managingServiceName: v })}
              />
            </p>
          </div>

          <nav className="p-2.5 space-y-1" aria-label="Menu latéral administratif">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              const label = tLabel(workspace.settings, item.textKey);
              return (
                <EditableLabelButton
                  key={item.id}
                  value={label}
                  canEdit={canInlineEdit}
                  onClick={() => {
                    setActiveSection(item.id);
                    setMobileMenuOpen(false);
                  }}
                  onSave={(v) => handleSaveCustomText(item.textKey, v)}
                  icon={<Icon className="w-4 h-4 shrink-0" />}
                  wrapperStyle={isActive ? { backgroundColor: accentBg } : undefined}
                  wrapperClassName={`w-full flex items-center justify-between rounded transition-colors ${
                    isActive
                      ? 'text-white'
                      : 'text-slate-700 hover:bg-[#EAF2F8] hover:text-[#17365D]'
                  }`}
                  className={
                    canInlineEdit
                      ? 'flex-1 min-w-0 flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-left cursor-pointer'
                      : `w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded transition-colors text-left cursor-pointer ${
                          isActive
                            ? 'text-white'
                            : 'text-slate-700 hover:bg-[#EAF2F8] hover:text-[#17365D]'
                        }`
                  }
                  pencilClassName={`mr-1.5 p-1 rounded opacity-75 hover:opacity-100 shrink-0 cursor-pointer no-print ${
                    isActive
                      ? 'text-blue-200 hover:text-white hover:bg-white/15'
                      : 'text-[#2563A6] hover:bg-white'
                  }`}
                />
              );
            })}
          </nav>
        </aside>

        {/* Mobile Backdrop */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-40 bg-slate-900/45 lg:hidden no-print"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        {/* Main Workspace Content */}
        <main className="flex-1 min-w-0 p-3 sm:p-5 lg:p-7">
          <div className="max-w-7xl mx-auto space-y-4 sm:space-y-5 min-w-0">
            {/* Section Title Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 pb-3 border-b border-[#D4E2F0] no-print">
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                  {workspace.settings.administrationName} · {activeNavLabel}
                </p>
                <h2 className="text-lg sm:text-xl font-bold text-[#17365D] break-words">
                  <EditableText
                    value={activeNavLabel}
                    canEdit={canInlineEdit}
                    onSave={(v) => handleSaveCustomText(activeNav.textKey, v)}
                  />
                </h2>
              </div>

              {notice && (
                <div className="px-3.5 py-2 bg-[#219653] text-white text-xs font-semibold rounded flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{notice}</span>
                </div>
              )}
            </div>

            {activeSection === 'dashboard' && (
              <DashboardView
                workspace={workspace}
                currentUser={currentUser}
                adminEditMode={adminEditMode}
                onNavigate={setActiveSection}
                onSaveText={handleSaveCustomText}
                onSaveSetting={handleSaveSettingField}
              />
            )}
            {activeSection === 'supplies' && (
              <SuppliesView
                workspace={workspace}
                currentUser={currentUser}
                adminEditMode={adminEditMode}
                onWorkspaceUpdate={handleWorkspaceUpdate}
                onSaveText={handleSaveCustomText}
              />
            )}
            {activeSection === 'entries' && (
              <EntriesView
                workspace={workspace}
                currentUser={currentUser}
                adminEditMode={adminEditMode}
                onWorkspaceUpdate={handleWorkspaceUpdate}
                onSaveText={handleSaveCustomText}
              />
            )}
            {activeSection === 'deliveries' && (
              <DeliveriesView
                workspace={workspace}
                currentUser={currentUser}
                adminEditMode={adminEditMode}
                onWorkspaceUpdate={handleWorkspaceUpdate}
                onSaveText={handleSaveCustomText}
              />
            )}
            {activeSection === 'stock' && (
              <StockTableView
                workspace={workspace}
                currentUser={currentUser}
                adminEditMode={adminEditMode}
                onNavigate={setActiveSection}
                onSaveText={handleSaveCustomText}
              />
            )}
            {activeSection === 'history' && (
              <HistoryView
                workspace={workspace}
                currentUser={currentUser}
                adminEditMode={adminEditMode}
                onWorkspaceUpdate={handleWorkspaceUpdate}
                onSaveText={handleSaveCustomText}
              />
            )}
            {activeSection === 'reports' && (
              <ReportsView
                workspace={workspace}
                currentUser={currentUser}
                adminEditMode={adminEditMode}
                onSaveText={handleSaveCustomText}
              />
            )}
            {activeSection === 'settings' && (
              <SettingsView
                workspace={workspace}
                currentUser={currentUser}
                adminEditMode={adminEditMode}
                onToggleAdminEditMode={() => setAdminEditMode((v) => !v)}
                onWorkspaceUpdate={handleWorkspaceUpdate}
                onSaveText={handleSaveCustomText}
              />
            )}
            {activeSection === 'users' && (
              <UsersView
                workspace={workspace}
                currentUser={currentUser}
                adminEditMode={adminEditMode}
                onWorkspaceUpdate={handleWorkspaceUpdate}
                onSaveText={handleSaveCustomText}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
