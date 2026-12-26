const RAW_API_BASE =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
    ? String(import.meta.env.VITE_API_BASE_URL).trim().replace(/\/+$/, '')
    : '';

function getValidatedApiBase(): string {
  if (!RAW_API_BASE) return '';
  try {
    const parsed = new URL(RAW_API_BASE);
    if (
      parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'))
    ) {
      return parsed.origin;
    }
    return '';
  } catch {
    return '';
  }
}

const VALIDATED_API_BASE = getValidatedApiBase();

/**
 * Resolves a relative `/api/...` path against `VITE_API_BASE_URL` when set
 * (for native Android/Capacitor builds pointing to a deployed HTTPS backend).
 * On the web with no `VITE_API_BASE_URL`, paths stay relative.
 */
export function resolveApiUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/') && VALIDATED_API_BASE) {
    return `${VALIDATED_API_BASE}${trimmed}`;
  }
  return trimmed;
}

export function isCrossOriginUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof window === 'undefined') return false;
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    return parsed.origin !== window.location.origin;
  } catch {
    return false;
  }
}
