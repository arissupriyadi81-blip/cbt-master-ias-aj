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

  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    const savedUrl = window.localStorage.getItem(STORAGE_KEY_URL)?.trim() || '';
    const savedKey = window.localStorage.getItem(STORAGE_KEY_ANON)?.trim() || '';
    if (savedUrl && savedKey) {
      return { url: savedUrl, anonKey: savedKey, source: 'runtime' };
    }
  }

  return { url: '', anonKey: '', source: 'unconfigured' };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig().source !== 'unconfigured';
}

export function saveRuntimeSupabaseConfig(url: string, anonKey: string): void {
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const cleanKey = anonKey.trim();
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    if (!cleanUrl || !cleanKey) {
      window.localStorage.removeItem(STORAGE_KEY_URL);
      window.localStorage.removeItem(STORAGE_KEY_ANON);
    } else {
      window.localStorage.setItem(STORAGE_KEY_URL, cleanUrl);
      window.localStorage.setItem(STORAGE_KEY_ANON, cleanKey);
    }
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
        persistSession: false,
        autoRefreshToken: false,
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
    const client = createClient(cleanUrl, cleanKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await client.from('school_profiles').select('id').limit(1);
    const latencyMs = Math.round(performance.now() - start);
    if (error) {
      const msg = error.message || '';
      const lower = msg.toLowerCase();
      if (error.code === '42P01' || lower.includes('relation') || lower.includes('schema cache')) {
        return {
          ok: false,
          latencyMs,
          message:
            'Terhubung ke Supabase, namun tabel database belum dibuat. Salin dan jalankan Script SQL di bawah pada Supabase Dashboard -> SQL Editor.',
        };
      }
      if (error.code === '42501' || lower.includes('permission denied')) {
        return {
          ok: false,
          latencyMs,
          message:
            'Izin baca tabel ditolak (permission denied for table school_profiles). Salin dan jalankan ulang Script SQL terbaru (berisi GRANT & RLS) di Supabase Dashboard -> SQL Editor.',
        };
      }
      return { ok: false, latencyMs, message: `Gagal membaca tabel: ${msg}` };
    }

    const { error: rpcError } = await client.rpc('app_claim_status');
    if (rpcError) {
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - start),
        message:
          'Tabel school_profiles terbaca, namun fungsi RPC online belum terpasang. Jalankan seluruh Script SQL terbaru di Supabase Dashboard -> SQL Editor.',
      };
    }

    return {
      ok: true,
      latencyMs: Math.round(performance.now() - start),
      message: 'Koneksi Supabase PostgreSQL, izin tabel, dan RPC online berhasil diverifikasi.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Gagal menghubungi server Supabase.',
    };
  }
}
