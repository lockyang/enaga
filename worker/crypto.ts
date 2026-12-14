const AES_IV_BYTES = 12;
const AES_KEY_BYTES = 32;
const AES_MIN_CIPHERTEXT_BYTES = 16;

export interface CookieOptions {
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
  path?: string;
  maxAge?: number;
}

/**
 * Encodes raw bytes as unpadded base64url (RFC 4648 Section 5).
 */
export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Decodes standard base64 or base64url into raw bytes.
 */
export function decodeBase64Flexible(input: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(input)) {
    throw new Error('Invalid base64 encoding');
  }
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const paddingNeeded = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(paddingNeeded);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Decodes strict base64url (no '+' or '/' or '=') into raw bytes.
 */
export function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) {
    throw new Error('Invalid base64url token');
  }
  return decodeBase64Flexible(input);
}

async function importAesGcmKey(
  base64Key: string,
  usages: readonly ('encrypt' | 'decrypt')[],
): Promise<CryptoKey> {
  const keyBytes = decodeBase64Flexible(base64Key.trim());
  if (keyBytes.byteLength !== AES_KEY_BYTES) {
    throw new Error(`Invalid COOKIE_ENCRYPTION_KEY length: expected ${AES_KEY_BYTES} bytes`);
  }
  return crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM', length: 256 }, false, [
    ...usages,
  ]);
}

/**
 * Encrypts a JSON-serializable payload with AES-256-GCM and a random 12-byte IV.
 */
export async function encryptJson(payload: unknown, base64Key: string): Promise<string> {
  const key = await importAesGcmKey(base64Key, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(AES_IV_BYTES)));
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  const cipherBytes = new Uint8Array(encrypted);

  const combined = new Uint8Array(new ArrayBuffer(iv.byteLength + cipherBytes.byteLength));
  combined.set(iv, 0);
  combined.set(cipherBytes, iv.byteLength);
  return bytesToBase64Url(combined);
}

/**
 * Decrypts and parses an AES-256-GCM JSON payload. Returns null on tampering,
 * wrong key, malformed token, or invalid JSON.
 */
export async function decryptJson<T>(token: string, base64Key: string): Promise<T | null> {
  if (!token || !base64Key) {
    return null;
  }
  try {
    const combined = base64UrlToBytes(token);
    if (combined.byteLength < AES_IV_BYTES + AES_MIN_CIPHERTEXT_BYTES) {
      return null;
    }
    const key = await importAesGcmKey(base64Key, ['decrypt']);
    const iv = combined.slice(0, AES_IV_BYTES);
    const ciphertext = combined.slice(AES_IV_BYTES);
    const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
    const text = new TextDecoder().decode(decrypted);
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/**
 * Generates cryptographically random bytes encoded as base64url.
 */
export function generateRandomBase64Url(byteLength = 32): string {
  const bytes = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(byteLength)));
  return bytesToBase64Url(bytes);
}

/**
 * Computes the PKCE S256 code_challenge for a given code_verifier.
 */
export async function computePkceChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToBase64Url(new Uint8Array(digest));
}

/**
 * Parses an HTTP Cookie header into a key/value map.
 */
export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) {
    return result;
  }

  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) {
      continue;
    }
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const name = trimmed.slice(0, eqIndex).trim();
    const rawValue = trimmed.slice(eqIndex + 1).trim();
    if (!name) {
      continue;
    }
    try {
      result[name] = decodeURIComponent(rawValue);
    } catch {
      result[name] = rawValue;
    }
  }

  return result;
}

/**
 * Serializes a Set-Cookie header value, defaulting to strict auth cookie attributes.
 */
export function serializeCookie(name: string, value: string, options: CookieOptions = {}): string {
  const path = options.path ?? '/api/auth';
  const httpOnly = options.httpOnly ?? true;
  // Cookie prefixes `__Secure-` and `__Host-` require the `Secure` attribute per RFC 6265bis.
  const secure =
    name.startsWith('__Secure-') || name.startsWith('__Host-') ? true : (options.secure ?? true);
  const sameSite = options.sameSite ?? 'Lax';

  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`];
  if (options.maxAge !== undefined) {
    parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAge))}`);
  }
  if (httpOnly) {
    parts.push('HttpOnly');
  }
  if (secure) {
    parts.push('Secure');
  }
  parts.push(`SameSite=${sameSite}`);

  return parts.join('; ');
}
