import type { AccessTokenResult, AuthProvider, AuthStatusResult, AuthUser } from './syncTypes';

const PROACTIVE_REFRESH_WINDOW_MS = 5 * 60 * 1000;

export interface WorkerAuthProviderOptions {
  fetchImpl?: typeof fetch | undefined;
  nowFn?: (() => number) | undefined;
  baseUrl?: string | undefined;
  navigate?: ((url: string) => void) | undefined;
}

interface RawAuthStatusResponse {
  authenticated?: boolean | undefined;
  user?: AuthUser | null | undefined;
  email?: string | undefined;
  name?: string | undefined;
  picture?: string | undefined;
}

interface RawRefreshResponse {
  accessToken?: string | undefined;
  expiresIn?: number | undefined;
  expiresAt?: number | undefined;
  user?: AuthUser | null | undefined;
  userEmail?: string | undefined;
}

function defaultNavigate(url: string): void {
  if (typeof window !== 'undefined' && typeof window.location?.assign === 'function') {
    window.location.assign(url);
  }
}

function normalizeUser(raw: {
  user?: AuthUser | null | undefined;
  email?: string | undefined;
  userEmail?: string | undefined;
  name?: string | undefined;
  picture?: string | undefined;
}): AuthUser | null {
  if (raw.user && typeof raw.user.email === 'string' && raw.user.email.length > 0) {
    return {
      email: raw.user.email,
      ...(raw.user.name !== undefined ? { name: raw.user.name } : {}),
      ...(raw.user.picture !== undefined ? { picture: raw.user.picture } : {}),
    };
  }
  const email = raw.email ?? raw.userEmail;
  if (typeof email === 'string' && email.length > 0) {
    return {
      email,
      ...(raw.name !== undefined ? { name: raw.name } : {}),
      ...(raw.picture !== undefined ? { picture: raw.picture } : {}),
    };
  }
  return null;
}

export class WorkerAuthProvider implements AuthProvider {
  private cachedToken: AccessTokenResult | null = null;
  private inflightRefresh: Promise<AccessTokenResult | null> | null = null;
  private readonly fetchImpl: typeof fetch;
  private readonly nowFn: () => number;
  private readonly baseUrl: string;
  private readonly navigate: (url: string) => void;

  constructor(options: WorkerAuthProviderOptions = {}) {
    const baseFetch = options.fetchImpl;
    this.fetchImpl = baseFetch
      ? (input, init) => baseFetch(input, init)
      : (input, init) => globalThis.fetch(input, init);
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.baseUrl = (options.baseUrl ?? '').replace(/\/+$/, '');
    this.navigate = options.navigate ?? defaultNavigate;
  }

  async getStatus(): Promise<AuthStatusResult> {
    const response = await this.fetchImpl(`${this.baseUrl}/api/auth/status`, {
      method: 'GET',
      credentials: 'same-origin',
    });

    if (response.status === 401 || response.status === 403) {
      this.cachedToken = null;
      return { authenticated: false, user: null };
    }
    if (!response.ok) {
      throw new Error(`Auth status request failed with status ${response.status}`);
    }

    const body = (await response.json()) as RawAuthStatusResponse;
    const authenticated = Boolean(body.authenticated);
    const user = authenticated ? normalizeUser(body) : null;
    if (!authenticated) {
      this.cachedToken = null;
    }
    return { authenticated, user };
  }

  async getAccessToken(options?: {
    forceRefresh?: boolean | undefined;
  }): Promise<AccessTokenResult | null> {
    const forceRefresh = options?.forceRefresh === true;
    if (!forceRefresh && this.isTokenFresh(this.cachedToken)) {
      return this.cachedToken;
    }

    if (this.inflightRefresh !== null) {
      return this.inflightRefresh;
    }

    this.inflightRefresh = this.refreshAccessToken();
    try {
      return await this.inflightRefresh;
    } finally {
      this.inflightRefresh = null;
    }
  }

  beginLogin(): void {
    this.cachedToken = null;
    this.navigate(`${this.baseUrl}/api/auth/login`);
  }

  async logout(): Promise<void> {
    this.cachedToken = null;
    const response = await this.fetchImpl(`${this.baseUrl}/api/auth/logout`, {
      method: 'POST',
      credentials: 'same-origin',
    });
    if (!response.ok && response.status !== 401) {
      throw new Error(`Auth logout failed with status ${response.status}`);
    }
  }

  private isTokenFresh(token: AccessTokenResult | null): token is AccessTokenResult {
    if (token === null) {
      return false;
    }
    return token.expiresAt - this.nowFn() > PROACTIVE_REFRESH_WINDOW_MS;
  }

  private async refreshAccessToken(): Promise<AccessTokenResult | null> {
    const response = await this.fetchImpl(`${this.baseUrl}/api/auth/refresh`, {
      method: 'POST',
      credentials: 'same-origin',
    });

    if (response.status === 401 || response.status === 403) {
      this.cachedToken = null;
      return null;
    }
    if (!response.ok) {
      throw new Error(`Auth refresh request failed with status ${response.status}`);
    }

    const body = (await response.json()) as RawRefreshResponse;
    if (typeof body.accessToken !== 'string' || body.accessToken.length === 0) {
      this.cachedToken = null;
      return null;
    }

    const expiresInSec = typeof body.expiresIn === 'number' ? body.expiresIn : 3600;
    const expiresAt =
      typeof body.expiresAt === 'number' ? body.expiresAt : this.nowFn() + expiresInSec * 1000;
    const result: AccessTokenResult = {
      accessToken: body.accessToken,
      expiresAt,
      user: normalizeUser(body),
    };
    this.cachedToken = result;
    return result;
  }
}

export interface MockAuthProviderOptions {
  authenticated?: boolean | undefined;
  user?: AuthUser | null | undefined;
  accessToken?: string | undefined;
  expiresAt?: number | undefined;
  nowFn?: (() => number) | undefined;
  onRefresh?:
    | ((forceRefresh: boolean) => Promise<AccessTokenResult | null> | AccessTokenResult | null)
    | undefined;
  onLogin?: (() => void) | undefined;
  onLogout?: (() => Promise<void> | void) | undefined;
}

export class MockAuthProvider implements AuthProvider {
  public refreshCalls = 0;
  public forceRefreshCalls = 0;
  public loginCalls = 0;
  public logoutCalls = 0;

  private authenticated: boolean;
  private user: AuthUser | null;
  private cachedToken: AccessTokenResult | null;
  private readonly nowFn: () => number;
  private refreshHandler: MockAuthProviderOptions['onRefresh'];
  private readonly loginHandler: (() => void) | undefined;
  private readonly logoutHandler: (() => Promise<void> | void) | undefined;
  private tokenSeq = 1;

  constructor(options: MockAuthProviderOptions = {}) {
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.authenticated = options.authenticated ?? true;
    this.user =
      options.user !== undefined
        ? options.user
        : this.authenticated
          ? { email: 'mock@example.com', name: 'Mock User' }
          : null;
    this.refreshHandler = options.onRefresh;
    this.loginHandler = options.onLogin;
    this.logoutHandler = options.onLogout;

    if (this.authenticated) {
      this.cachedToken = {
        accessToken: options.accessToken ?? 'mock-access-token-1',
        expiresAt: options.expiresAt ?? this.nowFn() + 3600 * 1000,
        user: this.user,
      };
    } else {
      this.cachedToken = null;
    }
  }

  setAuthenticated(authenticated: boolean, user?: AuthUser | null): void {
    this.authenticated = authenticated;
    if (user !== undefined) {
      this.user = user;
    } else if (!authenticated) {
      this.user = null;
    }
    if (!authenticated) {
      this.cachedToken = null;
    }
  }

  setToken(accessToken: string | null, expiresAt?: number): void {
    if (accessToken === null) {
      this.cachedToken = null;
      return;
    }
    this.cachedToken = {
      accessToken,
      expiresAt: expiresAt ?? this.nowFn() + 3600 * 1000,
      user: this.user,
    };
  }

  setRefreshHandler(handler: MockAuthProviderOptions['onRefresh']): void {
    this.refreshHandler = handler;
  }

  async getStatus(): Promise<AuthStatusResult> {
    return {
      authenticated: this.authenticated,
      user: this.authenticated ? this.user : null,
    };
  }

  async getAccessToken(options?: {
    forceRefresh?: boolean | undefined;
  }): Promise<AccessTokenResult | null> {
    if (!this.authenticated) {
      return null;
    }
    const forceRefresh = options?.forceRefresh === true;
    if (
      !forceRefresh &&
      this.cachedToken !== null &&
      this.cachedToken.expiresAt - this.nowFn() > PROACTIVE_REFRESH_WINDOW_MS
    ) {
      return this.cachedToken;
    }

    this.refreshCalls += 1;
    if (forceRefresh) {
      this.forceRefreshCalls += 1;
    }

    if (this.refreshHandler) {
      const next = await this.refreshHandler(forceRefresh);
      this.cachedToken = next;
      if (next === null) {
        this.authenticated = false;
      }
      return next;
    }

    this.tokenSeq += 1;
    const next: AccessTokenResult = {
      accessToken: `mock-access-token-${this.tokenSeq}`,
      expiresAt: this.nowFn() + 3600 * 1000,
      user: this.user,
    };
    this.cachedToken = next;
    return next;
  }

  beginLogin(): void {
    this.loginCalls += 1;
    this.loginHandler?.();
  }

  async logout(): Promise<void> {
    this.logoutCalls += 1;
    this.authenticated = false;
    this.user = null;
    this.cachedToken = null;
    await this.logoutHandler?.();
  }
}
