import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  DatabaseBackup,
  HardDriveDownload,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import {
  apiRequest,
  getLocalBackupTimestamp,
  saveLocalBackupSnapshot,
} from '../lib/api';
import { formatFrenchDateTime } from '../lib/exports';
import { DEFAULT_TEXTS, TEXT_GROUPS, tLabel } from '../lib/labels';
import type { TextKey } from '../lib/labels';
import type { AdminService, UserAccount, WorkspaceSnapshot } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { EditableText } from './EditableText';

interface SettingsViewProps {
  workspace: WorkspaceSnapshot;
  currentUser: UserAccount;
  adminEditMode: boolean;
  onToggleAdminEditMode: () => void;
  onWorkspaceUpdate: (ws: WorkspaceSnapshot, notice?: string) => void;
  onSaveText: (key: TextKey, value: string) => Promise<void>;
}

export function SettingsView({
  workspace,
  currentUser,
  adminEditMode,
  onToggleAdminEditMode,
  onWorkspaceUpdate,
  onSaveText,
}: SettingsViewProps) {
  const isAdmin = currentUser.role === 'ADMIN';
  const canInlineEdit = isAdmin && adminEditMode;
  const s = workspace.settings;

  const [administrationName, setAdministrationName] = useState(s.administrationName);
  const [managingServiceName, setManagingServiceName] = useState(s.managingServiceName);
  const [address, setAddress] = useState(s.address);
  const [phone, setPhone] = useState(s.phone);
  const [email, setEmail] = useState(s.email);
  const [logoDataUrl, setLogoDataUrl] = useState(s.logoDataUrl);
  const [primaryNavy, setPrimaryNavy] = useState(s.primaryNavy);
  const [accentBlue, setAccentBlue] = useState(s.accentBlue);
  const [backgroundBlue, setBackgroundBlue] = useState(s.backgroundBlue);
  const [defaultMinThreshold, setDefaultMinThreshold] = useState(String(s.defaultMinThreshold));
  const [categories, setCategories] = useState<string[]>(s.categories);
  const [newCategory, setNewCategory] = useState('');

  // Custom texts editor state
  const [customTextsDraft, setCustomTextsDraft] = useState<Record<string, string>>(
    () => ({ ...(s.customTexts || {}) }),
  );
  const [textFilter, setTextFilter] = useState('');
  const [savingTexts, setSavingTexts] = useState(false);

  // Service management
  const [newServiceName, setNewServiceName] = useState('');
  const [newServiceDirector, setNewServiceDirector] = useState('');
  const [editingService, setEditingService] = useState<AdminService | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localSnapshotTime, setLocalSnapshotTime] = useState<string | null>(() =>
    getLocalBackupTimestamp(),
  );
  const [pendingRestoreData, setPendingRestoreData] = useState<unknown | null>(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    setAdministrationName(s.administrationName);
    setManagingServiceName(s.managingServiceName);
    setAddress(s.address);
    setPhone(s.phone);
    setEmail(s.email);
    setLogoDataUrl(s.logoDataUrl);
    setPrimaryNavy(s.primaryNavy);
    setAccentBlue(s.accentBlue);
    setBackgroundBlue(s.backgroundBlue);
    setDefaultMinThreshold(String(s.defaultMinThreshold));
    setCategories(s.categories);
    setCustomTextsDraft({ ...(s.customTexts || {}) });
  }, [s]);

  const filteredTextGroups = useMemo(() => {
    const q = textFilter.trim().toLowerCase();
    if (!q) return TEXT_GROUPS;
    return TEXT_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const currentVal = (customTextsDraft[item.key] ?? DEFAULT_TEXTS[item.key]).toLowerCase();
        return (
          item.label.toLowerCase().includes(q) ||
          currentVal.includes(q) ||
          DEFAULT_TEXTS[item.key].toLowerCase().includes(q) ||
          group.title.toLowerCase().includes(q)
        );
      }),
    })).filter((group) => group.items.length > 0);
  }, [textFilter, customTextsDraft]);

  if (!isAdmin) {
    return (
      <div className="bg-white border border-[#D4E2F0] rounded-lg p-6 text-sm text-slate-700">
        La configuration des paramètres généraux et des sauvegardes est réservée aux comptes Administrateur.
      </div>
    );
  }

  function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 350_000) {
      setError('Le logo ne doit pas dépasser 350 Ko.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  function handleAddCategory() {
    const clean = newCategory.trim();
    if (!clean || categories.includes(clean)) return;
    setCategories([...categories, clean]);
    setNewCategory('');
  }

  function handleRemoveCategory(cat: string) {
    if (categories.length <= 1) return;
    setCategories(categories.filter((c) => c !== cat));
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await apiRequest<{ workspace: WorkspaceSnapshot }>('/api/settings', {
        method: 'PUT',
        body: {
          administrationName,
          managingServiceName,
          address,
          phone,
          email,
          logoDataUrl,
          primaryNavy,
          accentBlue,
          backgroundBlue,
          defaultMinThreshold: Number(defaultMinThreshold) || 10,
          categories,
          customTexts: s.customTexts || {},
        },
      });
      onWorkspaceUpdate(res.workspace, 'Paramètres administratifs enregistrés avec succès.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde des paramètres.');
    } finally {
      setSaving(false);
    }
  }

  async function persistCustomTexts(nextTexts: Record<string, string>, successMessage: string) {
    setError(null);
    setSavingTexts(true);
    try {
      const cleaned: Record<string, string> = {};
      for (const [key, val] of Object.entries(nextTexts)) {
        const trimmed = typeof val === 'string' ? val.trim() : '';
        const defaultVal = DEFAULT_TEXTS[key as TextKey];
        if (trimmed && trimmed !== defaultVal) {
          cleaned[key] = trimmed;
        }
      }
      const res = await apiRequest<{ workspace: WorkspaceSnapshot }>('/api/settings', {
        method: 'PUT',
        body: {
          ...s,
          customTexts: cleaned,
        },
      });
      setCustomTextsDraft({ ...(res.workspace.settings.customTexts || {}) });
      onWorkspaceUpdate(res.workspace, successMessage);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erreur lors de la mise à jour des textes personnalisés.',
      );
    } finally {
      setSavingTexts(false);
    }
  }

  function handleSaveAllTexts(e: React.FormEvent) {
    e.preventDefault();
    persistCustomTexts(
      customTextsDraft,
      'Tous les titres, sous-titres et libellés ont été enregistrés.',
    );
  }

  function handleResetAllTexts() {
    setCustomTextsDraft({});
    persistCustomTexts({}, 'Tous les textes ont été réinitialisés aux valeurs par défaut.');
  }

  function handleCancelSettings() {
    setAdministrationName(s.administrationName);
    setManagingServiceName(s.managingServiceName);
    setAddress(s.address);
    setPhone(s.phone);
    setEmail(s.email);
    setLogoDataUrl(s.logoDataUrl);
    setPrimaryNavy(s.primaryNavy);
    setAccentBlue(s.accentBlue);
    setBackgroundBlue(s.backgroundBlue);
    setDefaultMinThreshold(String(s.defaultMinThreshold));
    setCategories(s.categories);
    setNewCategory('');
    setError(null);
  }

  function handleCancelTexts() {
    setCustomTextsDraft({ ...(s.customTexts || {}) });
    setTextFilter('');
    setError(null);
  }

  async function handleAddOrUpdateService(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!newServiceName.trim()) return;
    try {
      if (editingService) {
        const res = await apiRequest<{ workspace: WorkspaceSnapshot }>(`/api/services/${editingService.id}`, {
          method: 'PUT',
          body: {
            name: newServiceName.trim(),
            directorName: newServiceDirector.trim(),
            active: editingService.active,
          },
        });
        onWorkspaceUpdate(res.workspace, `Service "${newServiceName.trim()}" modifié.`);
      } else {
        const res = await apiRequest<{ workspace: WorkspaceSnapshot }>('/api/services', {
          method: 'POST',
          body: {
            name: newServiceName.trim(),
            directorName: newServiceDirector.trim(),
          },
        });
        onWorkspaceUpdate(res.workspace, `Service "${newServiceName.trim()}" ajouté.`);
      }
      setEditingService(null);
      setNewServiceName('');
      setNewServiceDirector('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la gestion du service.');
    }
  }

  async function handleToggleServiceActive(srv: AdminService) {
    try {
      const res = await apiRequest<{ workspace: WorkspaceSnapshot }>(`/api/services/${srv.id}`, {
        method: 'PUT',
        body: { name: srv.name, directorName: srv.directorName, active: !srv.active },
      });
      onWorkspaceUpdate(
        res.workspace,
        `Service "${srv.name}" ${!srv.active ? 'activé' : 'désactivé'}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de modifier ce service.');
    }
  }

  async function handleDownloadServerBackup() {
    setError(null);
    try {
      const backup = await apiRequest<Record<string, unknown>>('/api/backup');
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `sauvegarde-fournitures-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du téléchargement de la sauvegarde.');
    }
  }

  function handleLocalBackup() {
    const savedAt = saveLocalBackupSnapshot(workspace);
    setLocalSnapshotTime(savedAt);
  }

  function handleRestoreFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        setPendingRestoreData(parsed);
      } catch {
        setError('Le fichier sélectionné ne contient pas de JSON valide.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  async function handleConfirmRestore() {
    if (!pendingRestoreData) return;
    setRestoring(true);
    setError(null);
    try {
      const res = await apiRequest<{ workspace: WorkspaceSnapshot }>('/api/restore', {
        method: 'POST',
        body: pendingRestoreData,
      });
      setPendingRestoreData(null);
      onWorkspaceUpdate(res.workspace, 'Sauvegarde restaurée avec succès.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de la restauration.');
      setPendingRestoreData(null);
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 rounded bg-red-50 border border-red-200 text-sm text-[#D64545]">
          {error}
        </div>
      )}

      {/* Administration Identity & Visual Settings Form */}
      <form onSubmit={handleSaveSettings} className="bg-white border border-[#D4E2F0] rounded-lg overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 bg-[#17365D] text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 shrink-0" />
            <h3 className="text-sm font-semibold">
              <EditableText
                value={tLabel(s, 'settings.identityTitle')}
                canEdit={canInlineEdit}
                darkSurface
                onSave={(v) => onSaveText('settings.identityTitle', v)}
              />
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleCancelSettings}
              className="px-3.5 py-1.5 text-xs font-semibold text-blue-100 hover:text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded cursor-pointer disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-3.5 py-1.5 text-xs font-semibold bg-[#219653] hover:bg-[#1a7c43] text-white rounded flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Enregistrement...' : 'Enregistrer les paramètres'}</span>
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nom de l'administration
              </label>
              <input
                type="text"
                required
                value={administrationName}
                onChange={(e) => setAdministrationName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nom du service gestionnaire
              </label>
              <input
                type="text"
                required
                value={managingServiceName}
                onChange={(e) => setManagingServiceName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Adresse postale</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Téléphone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail officiel</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
              />
            </div>
          </div>

          {/* Logo & Threshold */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-200">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Logo de l'administration (affiché dans l'en-tête et les documents)
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <label className="px-3.5 py-2 text-xs font-semibold text-[#17365D] bg-[#EAF2F8] hover:bg-[#dce9f4] border border-[#C6DAEC] rounded flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Importer un logo (PNG/SVG)</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={handleLogoUpload} className="hidden" />
                </label>
                {logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoDataUrl('')}
                    className="text-xs text-[#D64545] hover:underline cursor-pointer"
                  >
                    Revenir à l'emblème par défaut
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Seuil d'alerte minimal par défaut (nouvelles fournitures)
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={defaultMinThreshold}
                onChange={(e) => setDefaultMinThreshold(e.target.value)}
                className="w-full sm:w-40 px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded"
              />
            </div>
          </div>

          {/* Interface Colors */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#17365D]">
                <Palette className="w-4 h-4 text-[#2563A6]" />
                <span>Couleurs de l'interface administrative</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPrimaryNavy('#17365D');
                  setAccentBlue('#2563A6');
                  setBackgroundBlue('#EAF2F8');
                }}
                className="text-xs text-[#2563A6] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Réinitialiser les couleurs officielles</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="flex items-center justify-between p-3 border border-slate-200 rounded text-xs">
                <span className="font-medium text-slate-700">En-tête principal</span>
                <input type="color" value={primaryNavy} onChange={(e) => setPrimaryNavy(e.target.value)} className="w-8 h-7 cursor-pointer" />
              </label>
              <label className="flex items-center justify-between p-3 border border-slate-200 rounded text-xs">
                <span className="font-medium text-slate-700">Menus et boutons</span>
                <input type="color" value={accentBlue} onChange={(e) => setAccentBlue(e.target.value)} className="w-8 h-7 cursor-pointer" />
              </label>
              <label className="flex items-center justify-between p-3 border border-slate-200 rounded text-xs">
                <span className="font-medium text-slate-700">Arrière-plan</span>
                <input type="color" value={backgroundBlue} onChange={(e) => setBackgroundBlue(e.target.value)} className="w-8 h-7 cursor-pointer" />
              </label>
            </div>
          </div>

          {/* Categories List */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <p className="text-xs font-semibold text-[#17365D]">
              Liste des catégories de fournitures
            </p>
            <div className="flex flex-wrap sm:flex-nowrap gap-2 w-full max-w-md">
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="Nouvelle catégorie..."
                className="min-w-0 flex-1 px-3 py-1.5 text-sm border border-slate-300 rounded"
              />
              <button
                type="button"
                onClick={handleAddCategory}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#2563A6] rounded flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {categories.map((cat) => (
                <div
                  key={cat}
                  className="flex items-center justify-between px-3 py-2 bg-[#EAF2F8]/55 border border-[#D4E2F0] rounded text-xs"
                >
                  <span className="font-medium text-slate-800">{cat}</span>
                  <button
                    type="button"
                    disabled={categories.length <= 1}
                    onClick={() => handleRemoveCategory(cat)}
                    className="text-slate-400 hover:text-[#D64545] disabled:opacity-30 cursor-pointer"
                    title="Retirer cette catégorie"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </form>

      {/* Centralized Texts, Titles & Subtitles Editor */}
      <form
        onSubmit={handleSaveAllTexts}
        className="bg-white border border-[#D4E2F0] rounded-lg overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-3.5 bg-[#17365D] text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Type className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold">
                Personnalisation de tous les textes, titres et sous-titres
              </h3>
              <p className="text-[11px] text-blue-100/85">
                Modifiez ici n’importe quel titre, sous-titre, libellé de menu, indicateur ou document, ou utilisez les crayons directement sur chaque écran.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={savingTexts}
              onClick={handleCancelTexts}
              className="px-3 py-1.5 text-xs font-semibold text-blue-100 hover:text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded cursor-pointer disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={savingTexts}
              onClick={handleResetAllTexts}
              className="px-3 py-1.5 text-xs font-semibold text-blue-100 hover:text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Tout réinitialiser</span>
            </button>
            <button
              type="submit"
              disabled={savingTexts}
              className="px-3.5 py-1.5 text-xs font-semibold bg-[#219653] hover:bg-[#1a7c43] text-white rounded flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingTexts ? 'Enregistrement...' : 'Enregistrer tous les libellés'}</span>
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-0 w-full sm:min-w-[240px] sm:max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={textFilter}
                onChange={(e) => setTextFilter(e.target.value)}
                placeholder="Rechercher un titre, sous-titre, rubrique ou phrase..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
              />
            </div>

            <button
              type="button"
              onClick={onToggleAdminEditMode}
              className={`px-3.5 py-2 text-xs font-semibold rounded border flex items-center gap-1.5 cursor-pointer transition-colors ${
                adminEditMode
                  ? 'bg-[#219653] border-[#219653] text-white'
                  : 'bg-[#EAF2F8] border-[#C6DAEC] text-[#17365D] hover:bg-[#dce9f4]'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>
                {adminEditMode
                  ? "Désactiver l'édition directe sur les écrans"
                  : "Activer les crayons d'édition directe sur les écrans"}
              </span>
            </button>
          </div>

          <div className="space-y-6">
            {filteredTextGroups.map((group) => (
              <div key={group.title} className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#17365D] border-b border-slate-200 pb-1.5">
                  {group.title}
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {group.items.map((item) => {
                    const defaultVal = DEFAULT_TEXTS[item.key];
                    const currentVal = customTextsDraft[item.key] ?? defaultVal;
                    const isCustomized =
                      typeof customTextsDraft[item.key] === 'string' &&
                      customTextsDraft[item.key].trim().length > 0 &&
                      customTextsDraft[item.key].trim() !== defaultVal;

                    return (
                      <div key={item.key} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-semibold text-slate-700">
                            {item.label}
                          </label>
                          {isCustomized && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = { ...customTextsDraft };
                                delete next[item.key];
                                setCustomTextsDraft(next);
                              }}
                              className="text-[11px] text-[#2563A6] hover:underline flex items-center gap-1 cursor-pointer"
                              title={`Revenir à : ${defaultVal}`}
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Défaut</span>
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          value={currentVal}
                          onChange={(e) =>
                            setCustomTextsDraft((prev) => ({
                              ...prev,
                              [item.key]: e.target.value,
                            }))
                          }
                          placeholder={defaultVal}
                          className={`w-full px-3 py-2 text-sm border rounded focus:outline-none focus:border-[#2563A6] ${
                            isCustomized
                              ? 'border-[#2563A6] bg-[#EAF2F8]/35 font-medium text-[#17365D]'
                              : 'border-slate-300 bg-white'
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            {filteredTextGroups.length === 0 && (
              <p className="text-sm text-slate-500 py-4 text-center">
                Aucun libellé ne correspond à votre recherche.
              </p>
            )}
          </div>
        </div>
      </form>

      {/* Services Management */}
      <section className="bg-white border border-[#D4E2F0] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 bg-[#17365D] text-white">
          <h3 className="text-sm font-semibold">
            <EditableText
              value={tLabel(s, 'settings.servicesTitle')}
              canEdit={canInlineEdit}
              darkSurface
              onSave={(v) => onSaveText('settings.servicesTitle', v)}
            />
          </h3>
        </div>
        <div className="p-5 space-y-4">
          <form onSubmit={handleAddOrUpdateService} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={newServiceName}
              onChange={(e) => setNewServiceName(e.target.value)}
              placeholder="Nom du service *"
              className="px-3 py-2 text-sm border border-slate-300 rounded"
            />
            <input
              type="text"
              value={newServiceDirector}
              onChange={(e) => setNewServiceDirector(e.target.value)}
              placeholder="Responsable du service"
              className="px-3 py-2 text-sm border border-slate-300 rounded"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="flex-1 px-4 py-2 text-xs font-semibold text-white bg-[#2563A6] hover:bg-[#1d518a] rounded cursor-pointer"
              >
                {editingService ? 'Enregistrer la modification' : 'Ajouter le service'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingService(null);
                  setNewServiceName('');
                  setNewServiceDirector('');
                  setError(null);
                }}
                className="px-3 py-2 text-xs border border-slate-300 rounded bg-white hover:bg-slate-50 cursor-pointer"
              >
                Annuler
              </button>
            </div>
          </form>

          <div className="overflow-x-auto border border-slate-200 rounded">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-3">Code</th>
                  <th className="py-2.5 px-3">Nom du service</th>
                  <th className="py-2.5 px-3">Responsable</th>
                  <th className="py-2.5 px-3">Statut</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {workspace.services.map((srv) => (
                  <tr key={srv.id}>
                    <td className="py-2 px-3 font-mono-tabular">{srv.code}</td>
                    <td className="py-2 px-3 font-medium text-slate-900">{srv.name}</td>
                    <td className="py-2 px-3 text-slate-600">{srv.directorName || '—'}</td>
                    <td className="py-2 px-3">
                      <span className={srv.active ? 'text-[#219653] font-semibold' : 'text-slate-400'}>
                        {srv.active ? 'Actif' : 'Inactif'}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right space-x-3">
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
                      <button
                        type="button"
                        onClick={() => handleToggleServiceActive(srv)}
                        className="text-slate-600 hover:underline cursor-pointer"
                      >
                        {srv.active ? 'Désactiver' : 'Réactiver'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Backup & Restore */}
      <section className="bg-white border border-[#D4E2F0] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 bg-[#17365D] text-white flex items-center gap-2">
          <DatabaseBackup className="w-4 h-4" />
          <h3 className="text-sm font-semibold">
            <EditableText
              value={tLabel(s, 'settings.backupTitle')}
              canEdit={canInlineEdit}
              darkSurface
              onSave={(v) => onSaveText('settings.backupTitle', v)}
            />
          </h3>
        </div>
        <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 border border-slate-200 rounded space-y-2.5">
            <h4 className="text-sm font-semibold text-[#17365D]">Sauvegarde serveur (Fichier JSON)</h4>
            <p className="text-xs text-slate-600">
              Téléchargez une archive complète du catalogue, des entrées, délivrances et historiques pour archivage externe.
            </p>
            <button
              type="button"
              onClick={handleDownloadServerBackup}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#2563A6] hover:bg-[#1d518a] rounded flex items-center gap-1.5 cursor-pointer"
            >
              <HardDriveDownload className="w-3.5 h-3.5" />
              <span>Télécharger la sauvegarde</span>
            </button>
          </div>

          <div className="p-4 border border-slate-200 rounded space-y-2.5">
            <h4 className="text-sm font-semibold text-[#17365D]">Copie locale de secours</h4>
            <p className="text-xs text-slate-600">
              Enregistre un instantané de secours dans le stockage local de ce poste.
              {localSnapshotTime && (
                <span className="block mt-1 font-mono-tabular text-[#219653]">
                  Dernière copie : {formatFrenchDateTime(localSnapshotTime)}
                </span>
              )}
            </p>
            <button
              type="button"
              onClick={handleLocalBackup}
              className="px-3.5 py-2 text-xs font-semibold text-[#17365D] bg-[#EAF2F8] hover:bg-[#dce9f4] border border-[#C6DAEC] rounded cursor-pointer"
            >
              Créer une copie locale
            </button>
          </div>

          <div className="p-4 border border-slate-200 rounded space-y-2.5">
            <h4 className="text-sm font-semibold text-[#17365D]">Restaurer une sauvegarde</h4>
            <p className="text-xs text-slate-600">
              Importez un fichier de sauvegarde JSON précédemment exporté pour restaurer l'état complet des données.
            </p>
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#F2994A] hover:bg-[#d98236] rounded cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Importer un fichier JSON</span>
              <input type="file" accept="application/json,.json" onChange={handleRestoreFilePick} className="hidden" />
            </label>
          </div>
        </div>
      </section>

      <ConfirmModal
        open={Boolean(pendingRestoreData)}
        title="Restaurer cette sauvegarde ?"
        message="Cette opération remplacera les fournitures, entrées, délivrances, services et paramètres actuels par les données du fichier sélectionné. Les comptes utilisateurs existants sont conservés."
        confirmLabel="Restaurer maintenant"
        danger={false}
        loading={restoring}
        onConfirm={handleConfirmRestore}
        onCancel={() => setPendingRestoreData(null)}
      />
    </div>
  );
}
