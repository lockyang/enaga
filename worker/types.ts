/**
 * Cloudflare Worker runtime bindings and optional OAuth secrets.
 */
export interface Env {
  ASSETS: Fetcher;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  COOKIE_ENCRYPTION_KEY?: string;
  GOOGLE_OAUTH_REDIRECT_URI?: string;
  PUSH_SCHEDULER?: DurableObjectNamespace;
  MCP_OAUTH_STORE?: DurableObjectNamespace;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

export interface AuthUser {
  email: string;
  name?: string | undefined;
  picture?: string | undefined;
}

export interface OAuthStatePayload {
  state: string;
  codeVerifier: string;
  redirectUri: string;
  mcpFlowId?: string | undefined;
}

export interface AuthSessionPayload {
  refreshToken: string;
  user: AuthUser;
}

export interface PushChannelConfig {
  webPushEnabled: boolean;
  barkEnabled: boolean;
  barkUrl: string;
  webhookEnabled: boolean;
  webhookUrl: string;
  quietEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  timeZone: string;
}

export interface PushReminderInput {
  id?: string;
  taskId?: string;
  title?: string;
  fireAt?: number;
  offsetMinutes?: number;
  url?: string;
}
