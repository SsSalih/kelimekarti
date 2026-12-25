import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { SyncConfig } from '../types/vocab';
import { loadSyncConfig } from './storage';

let cachedClient: SupabaseClient | null = null;
let cachedKey: string | null = null;

function isValidSupabaseUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getEffectiveSyncConfig(stored: SyncConfig | null): SyncConfig | null {
  const storedUrl = stored?.supabaseUrl?.trim() ?? '';
  const storedKey = stored?.supabaseAnonKey?.trim() ?? '';

  if (storedUrl && storedKey) {
    return isValidSupabaseUrl(storedUrl)
      ? { supabaseUrl: storedUrl, supabaseAnonKey: storedKey }
      : null;
  }

  try {
    const rawEnvUrl = import.meta.env?.VITE_SUPABASE_URL;
    const rawEnvKey = import.meta.env?.VITE_SUPABASE_ANON_KEY;
    const envUrl = typeof rawEnvUrl === 'string' ? rawEnvUrl.trim() : '';
    const envKey = typeof rawEnvKey === 'string' ? rawEnvKey.trim() : '';

    if (envUrl && envKey && isValidSupabaseUrl(envUrl)) {
      return { supabaseUrl: envUrl, supabaseAnonKey: envKey };
    }
  } catch {
    // Ignore env access errors
  }

  return null;
}

export function getSupabaseClient(config?: SyncConfig | null): SupabaseClient | null {
  const sourceConfig = config === undefined ? loadSyncConfig() : config;
  const effective = getEffectiveSyncConfig(sourceConfig);

  if (!effective) {
    return null;
  }

  const key = `${effective.supabaseUrl}::${effective.supabaseAnonKey}`;
  if (cachedClient && cachedKey === key) {
    return cachedClient;
  }

  try {
    cachedClient = createClient(effective.supabaseUrl, effective.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    cachedKey = key;
    return cachedClient;
  } catch {
    cachedClient = null;
    cachedKey = null;
    return null;
  }
}

export function resetSupabaseClient(): void {
  cachedClient = null;
  cachedKey = null;
}
