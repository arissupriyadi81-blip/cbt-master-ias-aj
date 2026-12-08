import { ApiError } from './apiError';
import { isSupabaseConfigured } from './supabaseClient';
import { supabaseBackendRequest } from './supabaseBackend';

export { ApiError };

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit & { retries?: number } = {},
): Promise<T> {
  if (isSupabaseConfigured()) {
    return supabaseBackendRequest<T>(url, options, inMemoryToken);
  }

  const { retries = 0, headers, ...rest } = options;
  const reqHeaders = new Headers(headers);
  reqHeaders.set('X-Requested-With', 'XMLHttpRequest');
  if (rest.body && !reqHeaders.has('Content-Type')) {
    reqHeaders.set('Content-Type', 'application/json');
  }
  if (inMemoryToken && !reqHeaders.has('Authorization')) {
    reqHeaders.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  let attempt = 0;
  while (true) {
    try {
      const response = await fetch(url, {
        ...rest,
        headers: reqHeaders,
        credentials: 'include',
      });
      const text = await response.text();
      let data: unknown = {};
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = { error: text };
        }
      }
      if (!response.ok) {
        const msg =
          typeof data === 'object' && data !== null && 'error' in data
            ? String((data as { error: string }).error)
            : `Permintaan gagal (${response.status})`;
        throw new ApiError(msg, response.status);
      }
      return data as T;
    } catch (err) {
      if (err instanceof ApiError || attempt >= retries) {
        throw err;
      }
      attempt++;
      await new Promise((r) => setTimeout(r, 350 * attempt));
    }
  }
}
