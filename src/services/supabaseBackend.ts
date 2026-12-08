import { ApiError } from './apiError';
import { getSupabaseClient } from './supabaseClient';
import { parseSupabaseRoute } from './supabaseRoutes';

function parseBody(body: BodyInit | null | undefined): Record<string, unknown> {
  if (!body || typeof body !== 'string') return {};
  try {
    const parsed = JSON.parse(body);
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function throwMappedSupabaseError(err: { message?: string; code?: string }): never {
  const raw = err.message || 'Permintaan ke Supabase gagal.';
  const codeMatch = raw.match(/^(\d{3}):(.*)$/s);
  if (codeMatch) {
    throw new ApiError(codeMatch[2].trim(), Number(codeMatch[1]));
  }
  const lower = raw.toLowerCase();
  if (err.code === '42501' || lower.includes('permission denied')) {
    throw new ApiError(
      'Izin database Supabase ditolak (permission denied). Jalankan Script SQL terbaru di Supabase Dashboard -> SQL Editor.',
      403,
    );
  }
  if (
    err.code === 'PGRST202' ||
    lower.includes('could not find the function') ||
    lower.includes('schema cache') ||
    lower.includes('app_rpc')
  ) {
    throw new ApiError(
      'Database Supabase belum diinisialisasi dengan Script SQL terbaru (izin tabel & fungsi RPC belum terpasang).',
      503,
    );
  }
  throw new ApiError(raw, 400);
}

export async function supabaseBackendRequest<T>(
  url: string,
  options: RequestInit,
  authToken: string | null,
): Promise<T> {
  const client = getSupabaseClient();
  if (!client) {
    throw new ApiError('Koneksi Supabase belum dikonfigurasi.', 500);
  }

  const method = (options.method || 'GET').toUpperCase();
  const route = parseSupabaseRoute(url, method);
  if (!route) {
    throw new ApiError(`Endpoint tidak didukung pada mode Supabase: ${method} ${url}`, 404);
  }

  const body = parseBody(options.body);

  switch (route.kind) {
    case 'public_brand': {
      const { data, error } = await client
        .from('school_profiles')
        .select('school_name,app_name,logo_url,system_info,address')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (!error && data) {
        return data as T;
      }
      const rpcRes = await client.rpc('app_public_school_profile');
      if (rpcRes.error) {
        throwMappedSupabaseError(rpcRes.error);
      }
      return rpcRes.data as T;
    }

    case 'claim_status': {
      const { data, error } = await client.rpc('app_claim_status');
      if (error) throwMappedSupabaseError(error);
      return data as T;
    }

    case 'claim_admin': {
      const { data, error } = await client.rpc('app_claim_admin', {
        p_password: String(body.password || ''),
      });
      if (error) throwMappedSupabaseError(error);
      return data as T;
    }

    case 'login': {
      const { data, error } = await client.rpc('app_login', {
        p_identifier: String(body.identifier || ''),
        p_password: String(body.password || ''),
      });
      if (error) throwMappedSupabaseError(error);
      return data as T;
    }

    case 'logout': {
      const { data, error } = await client.rpc('app_logout', {
        p_token: authToken || '',
      });
      if (error) throwMappedSupabaseError(error);
      return data as T;
    }

    case 'me': {
      if (!authToken) {
        return { user: null } as T;
      }
      const { data, error } = await client.rpc('app_me', {
        p_token: authToken,
      });
      if (error) throwMappedSupabaseError(error);
      return data as T;
    }

    case 'rpc': {
      const payload = { ...body, ...route.params };
      const { data, error } = await client.rpc('app_rpc', {
        p_token: authToken || '',
        p_action: route.action,
        p_payload: payload,
      });
      if (error) throwMappedSupabaseError(error);
      return data as T;
    }
  }
}
