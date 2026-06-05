import type { QueryClient } from '@tanstack/react-query';
import { useAuthStore, AUTH_EVENT, AUTH_STORAGE_KEY } from '@/stores/auth-store';
import { useMetaStore, META_STORAGE_KEY } from '@/stores/meta-store';
import { useWizardStore } from '@/stores/wizard-store';

let sharedQueryClient: QueryClient | null = null;

export function registerSessionQueryClient(client: QueryClient): void {
  sharedQueryClient = client;
}

/** Wipe all persisted client session data (auth, meta selection, wizard, query cache). */
export function clearLocalSession(): void {
  useWizardStore.getState().reset();
  useMetaStore.getState().reset();
  useAuthStore.getState().logout();

  sharedQueryClient?.clear();

  if (typeof window !== 'undefined') {
    useMetaStore.persist.clearStorage();
    window.localStorage.removeItem(AUTH_STORAGE_KEY);
    window.localStorage.removeItem(META_STORAGE_KEY);
    window.localStorage.setItem(AUTH_EVENT, String(Date.now()));
  }
}
