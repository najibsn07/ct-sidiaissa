import type { AdminSettings } from '../types';

export const DEFAULT_TEXTS = {
  // En-tête et accueil / connexion
  'app.title': 'GESTION DES FOURNITURES ADMINISTRATIVES',
  'app.subtitle': 'Gestion des stocks – Entrées – Délivrances – Suivi administratif',
  'login.portalBadge': 'Portail administratif interne',
  'login.footerNote': 'Traçabilité intégrale · Calcul automatique des stocks · Sauvegarde persistante',

  // Menu latéral (les 9 rubriques)
  'nav.dashboard': 'Tableau de bord',
  'nav.supplies': 'Gestion des fournitures',
  'nav.entries': 'Entrées de stock',
  'nav.deliveries': 'Délivrances aux services',
  'nav.stock': 'État du stock',
  'nav.history': 'Historique des opérations',
  'nav.reports': 'Rapports et statistiques',
  'nav.settings': 'Paramètres',
  'nav.users': 'Gestion des utilisateurs',

  // Tableau de bord : Accueil et actions
  'dashboard.welcomeKicker': 'Accueil administratif',
  'dashboard.welcomeSubtitle':
    'Consultez la situation des stocks et pilotez les mouvements en temps réel.',
  'dashboard.btnEntry': 'Enregistrer une entrée',
  'dashboard.btnDelivery': 'Nouvelle délivrance',
  'dashboard.btnStock': 'État du stock',

  // Tableau de bord : KPIs
  'dashboard.kpi.suppliesTitle': 'Fournitures enregistrées',
  'dashboard.kpi.suppliesSub': 'Articles actifs au catalogue',
  'dashboard.kpi.stockTitle': 'Quantité totale en stock',
  'dashboard.kpi.stockSub': 'Unités disponibles toutes catégories',
  'dashboard.kpi.entriesTitle': 'Total des entrées',
  'dashboard.kpi.deliveriesTitle': 'Total des délivrances',
  'dashboard.kpi.servicesTitle': 'Services bénéficiaires',
  'dashboard.kpi.servicesSub': 'Services administratifs actifs',
  'dashboard.kpi.lowStockTitle': 'Stock faible',
  'dashboard.kpi.lowStockSub': 'À réapprovisionner rapidement',
  'dashboard.kpi.outStockTitle': 'Rupture de stock',
  'dashboard.kpi.outStockSub':
    'Délivrance automatiquement bloquée lorsque le stock est à zéro',

  // Tableau de bord : Graphiques et alertes
  'dashboard.chart.topUsedTitle': 'Fournitures les plus utilisées',
  'dashboard.chart.topUsedSub': 'Volume cumulé des délivrances par article',
  'dashboard.chart.monthlyTitle': 'Mouvements mensuels : Entrées et Sorties',
  'dashboard.chart.monthlySub':
    'Comparatif mensuel des quantités réceptionnées et délivrées',
  'dashboard.chart.trendTitle': 'Évolution du stock restant',
  'dashboard.chart.trendSub': 'Solde global cumulé en fin de mois (unités)',
  'dashboard.chart.servicesTitle': 'Consommation par service bénéficiaire',
  'dashboard.chart.servicesSub':
    'Répartition des quantités délivrées par direction ou service',
  'dashboard.alertsTitle': "Surveillance des seuils d'alerte et ruptures",
  'dashboard.alertsSub': 'Articles nécessitant un réapprovisionnement prioritaire',
  'dashboard.alertsAction': 'Approvisionner le stock',

  // Options et autres rubriques
  'supplies.addButton': 'Ajouter une fourniture',
  'supplies.emptyText': 'Aucune fourniture ne correspond à votre recherche.',
  'entries.formTitle': 'Enregistrer une nouvelle entrée de stock',
  'entries.submitButton': "Valider l'entrée",
  'deliveries.formTitle': 'Enregistrer une délivrance aux services',
  'deliveries.submitButton': 'Enregistrer la délivrance',
  'stock.formulaNote': 'Stock restant = Stock initial + Entrées - Délivrances',
  'history.operationsTab': 'Historique des opérations',
  'history.auditTab': 'Journal des modifications',
  'reports.bonTitle': 'BON DE DÉLIVRANCE DE FOURNITURES',
  'reports.etatTitle': 'ÉTAT GÉNÉRAL DU STOCK DES FOURNITURES',
  'reports.ficheTitle': 'FICHE INDIVIDUELLE DE STOCK',
  'reports.serviceTitle': 'HISTORIQUE DES DÉLIVRANCES PAR SERVICE',
  'reports.mensuelTitle': 'RAPPORT MENSUEL DES ENTRÉES ET SORTIES',
  'settings.identityTitle': 'Identité administrative, seuils et apparence',
  'settings.servicesTitle': 'Liste des services administratifs bénéficiaires',
  'settings.backupTitle': 'Sauvegarde et restauration des données',
  'users.headerTitle': "Gestion des comptes et niveaux d'accès",
  'users.headerSub':
    'Définissez les administrateurs (accès total) et les utilisateurs standards avec autorisations granulaires.',
} as const;

export type TextKey = keyof typeof DEFAULT_TEXTS;

export function tLabel(
  settings: Pick<AdminSettings, 'customTexts'> | undefined | null,
  key: TextKey,
): string {
  const custom = settings?.customTexts?.[key];
  if (typeof custom === 'string' && custom.trim().length > 0) {
    return custom;
  }
  return DEFAULT_TEXTS[key];
}

export interface TextGroupItem {
  key: TextKey;
  label: string;
}

export interface TextGroup {
  title: string;
  items: TextGroupItem[];
}

export const TEXT_GROUPS: TextGroup[] = [
  {
    title: 'En-tête général et page de connexion',
    items: [
      { key: 'app.title', label: "Titre principal de l'application" },
      { key: 'app.subtitle', label: "Sous-titre de l'en-tête" },
      { key: 'login.portalBadge', label: 'Mention portail (page de connexion)' },
      { key: 'login.footerNote', label: 'Phrase de pied de page (connexion)' },
    ],
  },
  {
    title: 'Menu latéral (les 9 rubriques)',
    items: [
      { key: 'nav.dashboard', label: 'Rubrique 1' },
      { key: 'nav.supplies', label: 'Rubrique 2' },
      { key: 'nav.entries', label: 'Rubrique 3' },
      { key: 'nav.deliveries', label: 'Rubrique 4' },
      { key: 'nav.stock', label: 'Rubrique 5' },
      { key: 'nav.history', label: 'Rubrique 6' },
      { key: 'nav.reports', label: 'Rubrique 7' },
      { key: 'nav.settings', label: 'Rubrique 8' },
      { key: 'nav.users', label: 'Rubrique 9' },
    ],
  },
  {
    title: 'Tableau de bord : Accueil et boutons rapides',
    items: [
      { key: 'dashboard.welcomeKicker', label: 'Surtitre accueil' },
      { key: 'dashboard.welcomeSubtitle', label: "Phrase d'introduction du tableau de bord" },
      { key: 'dashboard.btnEntry', label: 'Bouton entrée rapide' },
      { key: 'dashboard.btnDelivery', label: 'Bouton délivrance rapide' },
      { key: 'dashboard.btnStock', label: 'Bouton état du stock' },
    ],
  },
  {
    title: 'Tableau de bord : Titres et sous-titres des indicateurs (KPI)',
    items: [
      { key: 'dashboard.kpi.suppliesTitle', label: 'Carte 1 — Titre' },
      { key: 'dashboard.kpi.suppliesSub', label: 'Carte 1 — Sous-titre' },
      { key: 'dashboard.kpi.stockTitle', label: 'Carte 2 — Titre' },
      { key: 'dashboard.kpi.stockSub', label: 'Carte 2 — Sous-titre' },
      { key: 'dashboard.kpi.entriesTitle', label: 'Carte 3 — Titre' },
      { key: 'dashboard.kpi.deliveriesTitle', label: 'Carte 4 — Titre' },
      { key: 'dashboard.kpi.servicesTitle', label: 'Carte 5 — Titre' },
      { key: 'dashboard.kpi.servicesSub', label: 'Carte 5 — Sous-titre' },
      { key: 'dashboard.kpi.lowStockTitle', label: 'Carte 6 — Titre' },
      { key: 'dashboard.kpi.lowStockSub', label: 'Carte 6 — Sous-titre' },
      { key: 'dashboard.kpi.outStockTitle', label: 'Carte 7 — Titre' },
      { key: 'dashboard.kpi.outStockSub', label: 'Carte 7 — Sous-titre' },
    ],
  },
  {
    title: 'Tableau de bord : Graphiques et surveillance des alertes',
    items: [
      { key: 'dashboard.chart.topUsedTitle', label: 'Graphique 1 — Titre' },
      { key: 'dashboard.chart.topUsedSub', label: 'Graphique 1 — Sous-titre' },
      { key: 'dashboard.chart.monthlyTitle', label: 'Graphique 2 — Titre' },
      { key: 'dashboard.chart.monthlySub', label: 'Graphique 2 — Sous-titre' },
      { key: 'dashboard.chart.trendTitle', label: 'Graphique 3 — Titre' },
      { key: 'dashboard.chart.trendSub', label: 'Graphique 3 — Sous-titre' },
      { key: 'dashboard.chart.servicesTitle', label: 'Graphique 4 — Titre' },
      { key: 'dashboard.chart.servicesSub', label: 'Graphique 4 — Sous-titre' },
      { key: 'dashboard.alertsTitle', label: 'Bloc alertes — Titre' },
      { key: 'dashboard.alertsSub', label: 'Bloc alertes — Sous-titre' },
      { key: 'dashboard.alertsAction', label: 'Bouton réapprovisionner' },
    ],
  },
  {
    title: 'Titres et phrases des autres rubriques et documents',
    items: [
      { key: 'supplies.addButton', label: 'Fournitures — Bouton ajout' },
      { key: 'supplies.emptyText', label: 'Fournitures — Message liste vide' },
      { key: 'entries.formTitle', label: 'Entrées — Titre formulaire' },
      { key: 'entries.submitButton', label: 'Entrées — Bouton validation' },
      { key: 'deliveries.formTitle', label: 'Délivrances — Titre formulaire' },
      { key: 'deliveries.submitButton', label: 'Délivrances — Bouton validation' },
      { key: 'stock.formulaNote', label: 'État du stock — Note formule' },
      { key: 'history.operationsTab', label: 'Historique — Onglet opérations' },
      { key: 'history.auditTab', label: 'Historique — Onglet modifications' },
      { key: 'reports.bonTitle', label: 'Document 1 — Titre bon de délivrance' },
      { key: 'reports.etatTitle', label: 'Document 2 — Titre état du stock' },
      { key: 'reports.ficheTitle', label: 'Document 3 — Titre fiche individuelle' },
      { key: 'reports.serviceTitle', label: 'Document 4 — Titre historique service' },
      { key: 'reports.mensuelTitle', label: 'Document 5 — Titre rapport mensuel' },
      { key: 'settings.identityTitle', label: 'Paramètres — Titre identité' },
      { key: 'settings.servicesTitle', label: 'Paramètres — Titre services' },
      { key: 'settings.backupTitle', label: 'Paramètres — Titre sauvegardes' },
      { key: 'users.headerTitle', label: 'Utilisateurs — Titre' },
      { key: 'users.headerSub', label: 'Utilisateurs — Sous-titre' },
    ],
  },
];
