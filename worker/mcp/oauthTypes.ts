import type { AuthUser } from '../types';

export const MCP_SUPPORTED_SCOPES = ['tasks:read', 'tasks:write'] as const;
export type McpScope = (typeof MCP_SUPPORTED_SCOPES)[number];

export const MCP_DEFAULT_SCOPE = 'tasks:read tasks:write';
export const MCP_CONSENT_COOKIE = '__Secure-enaga_mcp_consent';
export const MCP_ACCESS_TOKEN_PREFIX = 'enaga_at_';
export const MCP_REFRESH_TOKEN_PREFIX = 'enaga_rt_';
export const MCP_CLIENT_ID_PREFIX = 'enaga_';

export const MCP_ACCESS_TTL_SEC = 3600;
export const MCP_REFRESH_TTL_SEC = 7_776_000;
export const MCP_CODE_TTL_SEC = 60;
export const MCP_FLOW_TTL_SEC = 600;

export const MCP_SUPPORTED_PROTOCOL_VERSIONS = [
  '2025-11-25',
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
] as const;
export const MCP_DEFAULT_PROTOCOL_VERSION = '2025-06-18';

export type TokenEndpointAuthMethod = 'none' | 'client_secret_post' | 'client_secret_basic';

export interface McpRegisteredClient {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  tokenEndpointAuthMethod: TokenEndpointAuthMethod;
  clientSecretHash: string | null;
  grantTypes: string[];
  responseTypes: string[];
  createdAt: number;
}

export interface McpPendingFlow {
  flowId: string;
  clientId: string;
  clientName: string;
  redirectUri: string;
  state: string | null;
  codeChallenge: string;
  scope: string;
  resource: string;
  expiresAt: number;
}

export interface McpCodeRecord {
  codeHash: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scope: string;
  resource: string;
  encryptedCredentials: string;
  expiresAt: number;
  usedAt: number | null;
  grantId: string | null;
}

export interface McpGrantRecord {
  grantId: string;
  clientId: string;
  userEmail: string;
  scope: string;
  resource: string;
  encryptedCredentials: string;
  createdAt: number;
  revokedAt: number | null;
}

export interface McpConsentCookiePayload {
  csrfToken: string;
  clientId: string;
  clientName: string;
  redirectUri: string;
  state: string | null;
  codeChallenge: string;
  scope: string;
  resource: string;
  expiresAt: number;
}

export interface McpAccessTokenPayload {
  kind: 'mcp_access';
  grantId: string;
  clientId: string;
  user: AuthUser;
  refreshToken: string;
  scopes: McpScope[];
  resource: string;
  iat: number;
  exp: number;
}

export interface McpAuthContext {
  grantId: string;
  clientId: string;
  user: AuthUser;
  refreshToken: string;
  scopes: McpScope[];
  resource: string;
}

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null | undefined;
  method: string;
  params?: Record<string, unknown> | undefined;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface McpToolAnnotations {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: McpToolAnnotations;
  requiredScope: McpScope;
}

export interface McpResourceDefinition {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function normalizeScopes(rawScope: string | null | undefined): McpScope[] | null {
  const trimmed = rawScope?.trim() ?? '';
  const tokens = trimmed.length > 0 ? trimmed.split(/\s+/) : [...MCP_SUPPORTED_SCOPES];
  const seen = new Set<McpScope>();
  for (const token of tokens) {
    if (token === 'tasks:read' || token === 'tasks:write') {
      seen.add(token);
    } else {
      return null;
    }
  }
  if (seen.has('tasks:write')) {
    seen.add('tasks:read');
  }
  return seen.size > 0 ? [...seen] : null;
}

export function normalizeResourceUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (parsed.hash || parsed.search) {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

export function isValidResourceUrl(raw: string, origin: string): boolean {
  const normalized = normalizeResourceUrl(raw);
  if (!normalized) {
    return false;
  }
  return normalized === `${origin}/mcp` || normalized === origin;
}

export function hasRequiredScope(scopes: readonly McpScope[], required: McpScope): boolean {
  if (required === 'tasks:read') {
    return scopes.includes('tasks:read') || scopes.includes('tasks:write');
  }
  return scopes.includes('tasks:write');
}
