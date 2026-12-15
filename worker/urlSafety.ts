export interface PublicHttpsUrlOptions {
  requirePath?: boolean;
  rejectHash?: boolean;
  maxLength?: number;
}

const RESERVED_SUFFIXES = ['.localhost', '.local', '.internal', '.arpa', '.home.arpa'];

/**
 * Returns true if a hostname is empty, malformed, an IP literal/shorthand, single-label,
 * or ends with a reserved local/internal suffix.
 */
export function isPrivateOrReservedHost(hostname: string): boolean {
  let host = hostname.trim().toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) {
    host = host.slice(1, -1);
  }
  host = host.replace(/\.+$/, '');
  if (!host) return true;
  if (/[\s:]/.test(host)) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return true;
  if (/^(?:0x[0-9a-f]+|0[0-7]+|\d+)$/.test(host)) return true;
  if (!host.includes('.')) return true;
  return RESERVED_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

/**
 * Parses and validates a public HTTPS URL, rejecting non-HTTPS protocols, embedded credentials,
 * private/reserved hosts, and optional hash fragments or root-only paths.
 */
export function parseSafePublicHttpsUrl(
  rawUrl: string,
  options?: PublicHttpsUrlOptions,
): URL | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > (options?.maxLength ?? 2048)) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.username !== '' || url.password !== '') return null;
  if (options?.rejectHash && url.hash !== '') return null;
  if (options?.requirePath && (!url.pathname || url.pathname === '/')) return null;
  if (isPrivateOrReservedHost(url.hostname)) return null;
  return url;
}
