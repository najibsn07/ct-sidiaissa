import type { AuthState, WorkspaceSnapshot } from '../types';

let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Erreur serveur (${res.status})`);
  }
  return data as T;
}

export async function fetchAuthStatus(): Promise<
  Pick<AuthState, 'needsAdminBootstrap' | 'envPasscodeActive'> & {
    administrationName: string;
    managingServiceName: string;
    logoDataUrl: string;
    customTexts?: Record<string, string>;
  }
> {
  return apiRequest('/api/auth/status');
}

export function saveLocalBackupSnapshot(workspace: WorkspaceSnapshot): string {
  const payload = {
    savedAt: new Date().toISOString(),
    supplies: workspace.supplies,
    entries: workspace.entries,
    deliveries: workspace.deliveries,
    services: workspace.services,
    settings: workspace.settings,
  };
  localStorage.setItem('gfa_local_backup_snapshot', JSON.stringify(payload));
  return payload.savedAt;
}

export function getLocalBackupTimestamp(): string | null {
  try {
    const raw = localStorage.getItem('gfa_local_backup_snapshot');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: string };
    return parsed.savedAt || null;
  } catch {
    return null;
  }
}
