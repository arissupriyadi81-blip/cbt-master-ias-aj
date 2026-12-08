import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const STORAGE_KEY_URL = 'aljannah_supabase_url';
const STORAGE_KEY_ANON = 'aljannah_supabase_anon_key';

export interface SupabaseConfigState {
  url: string;
  anonKey: string;
  source: 'env' | 'runtime' | 'unconfigured';
}

export function getSupabaseConfig(): SupabaseConfigState {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';
  if (envUrl && envKey) {
    return { url: envUrl, anonKey: envKey, source: 'env' };
  }

  const savedUrl = localStorage.getItem(STORAGE_KEY_URL)?.trim() || '';
  const savedKey = localStorage.getItem(STORAGE_KEY_ANON)?.trim() || '';
  if (savedUrl && savedKey) {
    return { url: savedUrl, anonKey: savedKey, source: 'runtime' };
  }

  return { url: '', anonKey: '', source: 'unconfigured' };
}

export function saveRuntimeSupabaseConfig(url: string, anonKey: string): void {
  const cleanUrl = url.trim();
  const cleanKey = anonKey.trim();
  if (!cleanUrl || !cleanKey) {
    localStorage.removeItem(STORAGE_KEY_URL);
    localStorage.removeItem(STORAGE_KEY_ANON);
  } else {
    localStorage.setItem(STORAGE_KEY_URL, cleanUrl);
    localStorage.setItem(STORAGE_KEY_ANON, cleanKey);
  }
  cachedClient = null;
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.anonKey) return null;
  if (!cachedClient) {
    cachedClient = createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return cachedClient;
}

export async function testSupabaseConnection(
  url: string,
  anonKey: string,
): Promise<{ ok: boolean; message: string; latencyMs?: number }> {
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const cleanKey = anonKey.trim();
  if (!cleanUrl.startsWith('https://')) {
    return { ok: false, message: 'URL Project Supabase harus diawali dengan https://' };
  }
  if (cleanKey.length < 20) {
    return { ok: false, message: 'Supabase Anon / Publishable Key tidak valid.' };
  }
  const start = performance.now();
  try {
    const client = createClient(cleanUrl, cleanKey);
    const { error } = await client.from('school_profiles').select('id').limit(1);
    const latencyMs = Math.round(performance.now() - start);
    if (error) {
      if (error.message.includes('relation') || error.code === '42P01') {
        return {
          ok: true,
          latencyMs,
          message:
            'Terhubung ke Supabase, namun tabel database belum dibuat. Jalankan SQL Schema di halaman SQL Editor.',
        };
      }
      return { ok: false, message: `Gagal membaca tabel: ${error.message}` };
    }
    return {
      ok: true,
      latencyMs,
      message: 'Koneksi Supabase PostgreSQL & Auth berhasil diverifikasi.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Gagal menghubungi server Supabase.',
    };
  }
}
