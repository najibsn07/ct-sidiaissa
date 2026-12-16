import React, { useState } from 'react';
import { Lock, ShieldCheck, User, ArrowRight, AlertCircle, Building2 } from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api';
import type { UserAccount } from '../types';
import { AdminEmblem } from './AdminEmblem';
import { tLabel } from '../lib/labels';

interface LoginViewProps {
  needsAdminBootstrap: boolean;
  administrationName: string;
  managingServiceName: string;
  logoDataUrl: string;
  customTexts?: Record<string, string>;
  onAuthenticated: (user: UserAccount) => void;
}

export function LoginView({
  needsAdminBootstrap,
  administrationName,
  managingServiceName,
  logoDataUrl,
  customTexts,
  onAuthenticated,
}: LoginViewProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // First-run admin setup fields
  const [adminFullName, setAdminFullName] = useState('Administrateur Général');
  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminEmail, setAdminEmail] = useState('admin@administration.gouv.fr');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminPasswordConfirm, setAdminPasswordConfirm] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleBootstrapSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (adminPassword.length < 6) {
      setError('Le mot de passe administrateur doit contenir au moins 6 caractères.');
      return;
    }
    if (adminPassword !== adminPasswordConfirm) {
      setError('Les deux mots de passe saisis ne correspondent pas.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserAccount }>('/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          fullName: adminFullName,
          username: adminUsername,
          email: adminEmail,
          password: adminPassword,
        },
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la configuration initiale.');
    } finally {
      setLoading(false);
    }
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError('Veuillez saisir votre identifiant et votre mot de passe.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserAccount }>('/api/auth/login', {
        method: 'POST',
        body: { identifier: identifier.trim(), password },
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de la connexion.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#EAF2F8]">
      {/* Official Administrative Top Band */}
      <header className="bg-[#17365D] text-white border-b border-white/15">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <AdminEmblem logoDataUrl={logoDataUrl} size={40} className="shrink-0" />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-lg font-bold tracking-tight leading-snug">
                {tLabel({ customTexts }, 'app.title')}
              </h1>
              <p className="text-[11px] sm:text-xs text-blue-100/85 truncate">
                {tLabel({ customTexts }, 'app.subtitle')}
              </p>
            </div>
          </div>
          <div className="hidden md:flex items-center gap-2 text-xs text-blue-100/90 shrink-0">
            <Building2 className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-xs">{administrationName}</span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center p-3 sm:p-6">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white border border-[#D4E2F0] rounded-lg overflow-hidden">
          {/* Left Institutional Panel */}
          <div className="order-2 lg:order-1 lg:col-span-5 bg-[#17365D] text-white p-5 sm:p-8 flex flex-col justify-between">
            <div>
              <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold mb-2">
                {tLabel({ customTexts }, 'login.portalBadge')}
              </p>
              <h2 className="text-xl font-bold leading-snug mb-4">
                {administrationName}
              </h2>
              <p className="text-sm text-blue-100/85 leading-relaxed mb-6">
                {managingServiceName}. Plateforme centralisée pour le suivi des stocks, l'enregistrement des réceptions, la délivrance aux services et l'édition des documents officiels.
              </p>

              <div className="space-y-4 pt-4 border-t border-white/15 text-sm">
                <div>
                  <p className="font-semibold text-white">Niveau Administrateur</p>
                  <p className="text-xs text-blue-100/80 mt-0.5">
                    Accès complet, mode modification et correction des opérations, gestion des services, utilisateurs et sauvegardes.
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-white">Niveau Utilisateur</p>
                  <p className="text-xs text-blue-100/80 mt-0.5">
                    Consultation de l'état des stocks, saisie des opérations autorisées et impression des bons administratifs.
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-6 mt-6 border-t border-white/15 text-xs text-blue-100/75">
              {tLabel({ customTexts }, 'login.footerNote')}
            </div>
          </div>

          {/* Right Form Panel */}
          <div className="order-1 lg:order-2 lg:col-span-7 p-5 sm:p-8">
            {needsAdminBootstrap ? (
              <form onSubmit={handleBootstrapSubmit} className="space-y-4">
                <div className="pb-3 border-b border-slate-200">
                  <div className="flex items-center gap-2 text-[#17365D] font-semibold text-base">
                    <ShieldCheck className="w-5 h-5 text-[#2563A6]" />
                    <span>Configuration initiale du compte Administrateur</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Premier démarrage détecté. Créez le compte administrateur principal pour sécuriser l'accès à l'application et débloquer le registre des fournitures.
                  </p>
                </div>

                {error && (
                  <div className="p-3 rounded bg-red-50 border border-red-200 text-[#D64545] text-sm flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nom complet
                    </label>
                    <input
                      type="text"
                      required
                      value={adminFullName}
                      onChange={(e) => setAdminFullName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Identifiant de connexion
                    </label>
                    <input
                      type="text"
                      required
                      value={adminUsername}
                      onChange={(e) => setAdminUsername(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Adresse e-mail administrative
                  </label>
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Mot de passe (min. 6 caractères)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Confirmer le mot de passe
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={adminPasswordConfirm}
                      onChange={(e) => setAdminPasswordConfirm(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 py-2.5 px-4 bg-[#2563A6] hover:bg-[#1d518a] text-white text-sm font-semibold rounded flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <span>{loading ? 'Initialisation en cours...' : "Créer l'administrateur et accéder au registre"}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-5">
                <div className="pb-3 border-b border-slate-200">
                  <div className="flex items-center gap-2 text-[#17365D] font-semibold text-base">
                    <Lock className="w-5 h-5 text-[#2563A6]" />
                    <span>Authentification administrative</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Connectez-vous avec votre identifiant ou adresse e-mail professionnelle pour accéder à votre espace de gestion.
                  </p>
                </div>

                {error && (
                  <div className="p-3 rounded bg-red-50 border border-red-200 text-[#D64545] text-sm flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Identifiant ou e-mail
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      autoFocus
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="admin ou nom.prenom@administration.gouv.fr"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Mot de passe
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563A6]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-[#2563A6] hover:bg-[#1d518a] text-white text-sm font-semibold rounded flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <span>{loading ? 'Vérification...' : 'Se connecter'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
