/**
 * Tasquee (Supabase) session handling with automatic access-token refresh.
 *
 * Supabase access tokens (JWT) expire after ~1 hour. When we also have the session's
 * refresh_token, we can silently obtain a new access token via the GoTrue endpoint
 *   POST {SUPABASE_URL}/auth/v1/token?grant_type=refresh_token
 * so the user never needs to copy a fresh Bearer token by hand again.
 *
 * Refresh tokens are kept in their own localStorage key so that the many places that
 * rewrite `uncurl_health_session` can never accidentally drop them.
 */

export const TASQUEE_SUPABASE_URL = 'https://qoqnojeyetyicosfifdu.supabase.co';

const SESSION_KEY = 'uncurl_health_session';
const REFRESH_TOKEN_KEY = 'uncurl_refresh_token';
/** Refresh when the access token has less than this many seconds left. */
const REFRESH_MARGIN_SECONDS = 120;

export interface ParsedTasqueeTokenInput {
  accessToken: string;
  refreshToken?: string;
}

interface SupabaseTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  error?: string;
  error_description?: string;
  msg?: string;
  message?: string;
}

// ---------- Token parsing helpers ----------

const stripBearer = (token: string): string => token.trim().replace(/^Bearer\s+/i, '').trim();

/** Returns the JWT `exp` claim (seconds since epoch) or null if it can't be decoded. */
export const getJwtExpiry = (token: string): number | null => {
  try {
    const payload = stripBearer(token).split('.')[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '='));
    const exp = JSON.parse(json).exp;
    return typeof exp === 'number' ? exp : null;
  } catch {
    return null;
  }
};

/** Decodes the email of the signed-in user from the JWT (if present). */
export const getJwtEmail = (token: string): string => {
  try {
    const payload = stripBearer(token).split('.')[1];
    if (!payload) return '';
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '='));
    const data = JSON.parse(json);
    return (data.email || data.user_metadata?.email || '') as string;
  } catch {
    return '';
  }
};

/** Name of the localStorage key in which the Tasquee web app keeps its Supabase session. */
export const TASQUEE_SESSION_STORAGE_KEY = 'sb-qoqnojeyetyicosfifdu-auth-token';

/** One-liner the user can run in the Tasquee tab's DevTools console to copy the session. */
export const TASQUEE_COPY_SESSION_SNIPPET = `copy(localStorage.getItem('${TASQUEE_SESSION_STORAGE_KEY}'))`;

/**
 * Forgets the Tasquee session in this app only (does NOT log out the Tasquee web app).
 */
export const clearTasqueeSession = (): void => {
  setStoredRefreshToken(null);
  writeStoredAccessToken('');
};

/** True when the token is expired or will expire within `marginSeconds`. Unknown expiry counts as valid. */
export const isTokenExpiring = (token: string, marginSeconds = REFRESH_MARGIN_SECONDS): boolean => {
  const exp = getJwtExpiry(token);
  if (!exp) return false;
  return exp - marginSeconds <= Math.floor(Date.now() / 1000);
};

/**
 * Accepts whatever the user pasted:
 *  - a bare JWT, or "Bearer <jwt>"
 *  - the full Supabase session JSON from Tasquee's localStorage key `sb-<ref>-auth-token`
 *    (contains both access_token and refresh_token)
 */
export const parseTasqueeTokenInput = (raw: string): ParsedTasqueeTokenInput => {
  const trimmed = (raw || '').trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[') || trimmed.startsWith('"')) {
    try {
      let parsed: unknown = JSON.parse(trimmed);
      if (typeof parsed === 'string') parsed = JSON.parse(parsed);
      const obj = (Array.isArray(parsed) ? parsed[0] : parsed) as Record<string, unknown>;
      const session = ((obj?.currentSession as Record<string, unknown>) || obj) ?? {};
      const accessToken = typeof session.access_token === 'string' ? session.access_token : '';
      const refreshToken = typeof session.refresh_token === 'string' ? session.refresh_token : undefined;
      if (accessToken) return { accessToken, refreshToken };
    } catch {
      // Not JSON - fall through
    }
  }
  return { accessToken: stripBearer(trimmed) };
};

// ---------- Refresh token storage ----------

export const getStoredRefreshToken = (): string => {
  try {
    return localStorage.getItem(REFRESH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
};

export const setStoredRefreshToken = (refreshToken: string | null | undefined): void => {
  try {
    if (refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
    else localStorage.removeItem(REFRESH_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
};

export const hasTasqueeAutoRefresh = (): boolean => !!getStoredRefreshToken();

const readStoredSession = (): { bearerToken?: string; apiKey?: string } | null => {
  try {
    const raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writeStoredAccessToken = (accessToken: string): void => {
  for (const storage of [localStorage, sessionStorage]) {
    try {
      const raw = storage.getItem(SESSION_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      parsed.bearerToken = accessToken;
      storage.setItem(SESSION_KEY, JSON.stringify(parsed));
    } catch {
      // ignore storage errors
    }
  }
};

// ---------- Listeners (used to keep Redux in sync without a circular import) ----------

type TokenListener = (accessToken: string) => void;
const listeners = new Set<TokenListener>();

export const onTasqueeTokenRefreshed = (listener: TokenListener): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// ---------- Supabase auth calls ----------

const callSupabaseAuth = async (
  grantType: 'refresh_token' | 'password',
  body: Record<string, string>,
  apiKey: string
): Promise<{ accessToken: string; refreshToken: string }> => {
  const resp = await fetch(`${TASQUEE_SUPABASE_URL}/auth/v1/token?grant_type=${grantType}`, {
    method: 'POST',
    headers: {
      apikey: apiKey.trim(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  let data: SupabaseTokenResponse = {};
  try {
    data = (await resp.json()) as SupabaseTokenResponse;
  } catch {
    // non-JSON response
  }

  if (!resp.ok || !data.access_token || !data.refresh_token) {
    const reason = data.error_description || data.msg || data.message || data.error || `HTTP ${resp.status}`;
    throw new Error(reason);
  }

  return { accessToken: data.access_token, refreshToken: data.refresh_token };
};

const persistNewSession = (accessToken: string, refreshToken: string) => {
  setStoredRefreshToken(refreshToken);
  writeStoredAccessToken(accessToken);
  listeners.forEach((l) => {
    try {
      l(accessToken);
    } catch (e) {
      console.error('[Tasquee Auth] token listener failed', e);
    }
  });
};

/**
 * Signs in to Tasquee's Supabase project with email & password.
 * This creates an independent session for this app (its own refresh token), so it never
 * conflicts with the session in the Tasquee browser tab.
 */
export const signInToTasquee = async (
  email: string,
  password: string,
  apiKey: string
): Promise<ParsedTasqueeTokenInput> => {
  const { accessToken, refreshToken } = await callSupabaseAuth('password', { email: email.trim(), password }, apiKey);
  setStoredRefreshToken(refreshToken);
  return { accessToken, refreshToken };
};

let inFlightRefresh: Promise<string> | null = null;

/** Exchanges the stored refresh token for a new access token. De-duplicates concurrent calls. */
export const refreshTasqueeAccessToken = (apiKey: string): Promise<string> => {
  if (inFlightRefresh) return inFlightRefresh;

  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) {
    return Promise.reject(new Error('No Tasquee refresh token saved. Please re-authorize once to enable auto-refresh.'));
  }

  inFlightRefresh = callSupabaseAuth('refresh_token', { refresh_token: refreshToken }, apiKey)
    .then(({ accessToken, refreshToken: rotated }) => {
      persistNewSession(accessToken, rotated);
      return accessToken;
    })
    .catch((err: unknown) => {
      const msg = (err as Error)?.message || 'unknown error';
      // A refresh token that was already used/revoked can never work again - drop it.
      if (/invalid|not valid|revoked|not found|already used/i.test(msg)) {
        setStoredRefreshToken(null);
      }
      throw new Error(`Tasquee session refresh failed (${msg}). Please re-authorize your Tasquee token.`);
    })
    .finally(() => {
      inFlightRefresh = null;
    });

  return inFlightRefresh;
};

/**
 * Returns a usable access token: the newest one we know about, refreshed automatically if it
 * is about to expire (and a refresh token is available). Never throws - falls back to the
 * current token so the caller surfaces the normal 401 error.
 */
export const getValidTasqueeAccessToken = async (currentToken: string, apiKey: string, force = false): Promise<string> => {
  let token = stripBearer(currentToken || '');

  // Prefer a newer token saved by another part of the app (Redux may hold a stale copy)
  const stored = readStoredSession()?.bearerToken;
  if (stored) {
    const storedClean = stripBearer(stored);
    if ((getJwtExpiry(storedClean) || 0) > (getJwtExpiry(token) || 0)) token = storedClean;
  }

  if (!force && token && !isTokenExpiring(token)) return token;
  if (!getStoredRefreshToken()) return token;

  try {
    return await refreshTasqueeAccessToken(apiKey);
  } catch (err) {
    console.warn('[Tasquee Auth]', (err as Error).message);
    return token;
  }
};

/** Returns a copy of the config with a fresh bearer token (refreshing if needed). */
export const ensureFreshTasqueeConfig = async <T extends { bearerToken: string; apiKey: string }>(
  config: T,
  force = false
): Promise<T> => {
  if (!config?.apiKey) return config;
  const token = await getValidTasqueeAccessToken(config.bearerToken, config.apiKey, force);
  return token && token !== config.bearerToken ? { ...config, bearerToken: token } : config;
};

/**
 * Background timer that refreshes the token shortly before it expires, so every screen
 * (which reads the token from Redux) always has a valid one.
 */
let autoRefreshTimer: ReturnType<typeof setInterval> | null = null;

export const startTasqueeAutoRefresh = (getApiKey: () => string | undefined): void => {
  if (autoRefreshTimer) return;
  const tick = async () => {
    const session = readStoredSession();
    const apiKey = getApiKey() || session?.apiKey;
    if (!session?.bearerToken || !apiKey || !getStoredRefreshToken()) return;
    if (isTokenExpiring(session.bearerToken)) {
      await getValidTasqueeAccessToken(session.bearerToken, apiKey);
    }
  };
  void tick();
  autoRefreshTimer = setInterval(() => void tick(), 60_000);
  // Browsers throttle timers in background tabs - also check when the tab becomes visible again
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void tick();
  });
};
