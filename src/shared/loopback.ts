import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { SecurityError } from './errors.ts';

export interface ResolvedAddress {
  address: string;
  family: number;
}

export type Resolver = (hostname: string) => Promise<readonly ResolvedAddress[]>;

export const defaultResolver: Resolver = (hostname) =>
  lookup(hostname, { all: true, verbatim: true });

/** Strip IPv6 brackets: WHATWG URL keeps them in `hostname` (`[::1]`). */
function bareHost(hostname: string): string {
  return hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
}

export function isLoopbackAddress(address: string): boolean {
  const ip = bareHost(address).toLowerCase();
  const family = isIP(ip);
  if (family === 4) return ip.startsWith('127.');
  if (family === 6) {
    if (ip === '::1' || ip === '0:0:0:0:0:0:0:1') return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
    return mapped?.[1] !== undefined && mapped[1].startsWith('127.');
  }
  return false;
}

/** Allowed target hostnames (Requirement 3.1). Syntactic check only. */
export function isAllowedTargetHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.test')) return true;
  return isIP(bareHost(host)) !== 0 && isLoopbackAddress(host);
}

/**
 * Synchronous URL check: scheme, embedded credentials, loopback hostname.
 * Throws SecurityError; does not touch DNS.
 */
export function assertLoopbackUrlSyntax(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SecurityError(`Invalid target URL: ${raw}`, 'TARGET_INVALID_URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new SecurityError(
      `Target scheme must be http or https, got ${url.protocol}`,
      'TARGET_SCHEME',
      url.origin,
    );
  }
  if (url.username !== '' || url.password !== '') {
    throw new SecurityError('Target URL must not contain credentials', 'TARGET_CREDENTIALS');
  }
  if (!isAllowedTargetHostname(url.hostname)) {
    throw new SecurityError(
      `Target host ${url.hostname} is not loopback`,
      'TARGET_NOT_LOOPBACK',
      url.origin,
    );
  }
  return url;
}

/**
 * Full target check (Requirements 2.5-2.6, 3.1-3.5): syntax plus DNS resolution.
 * Every resolved address must be loopback, so `*.test` names that resolve elsewhere are rejected.
 */
export async function assertLoopbackTarget(
  raw: string,
  resolve: Resolver = defaultResolver,
): Promise<URL> {
  const url = assertLoopbackUrlSyntax(raw);
  await resolveLoopbackAddress(url, resolve);
  return url;
}

/**
 * Returns the verified loopback address to connect to. Connecting to this address (instead of
 * letting the client resolve the name again) closes the DNS-rebinding window.
 */
export async function resolveLoopbackAddress(
  url: URL,
  resolve: Resolver = defaultResolver,
): Promise<string> {
  const host = bareHost(url.hostname);
  if (isIP(host) !== 0) {
    if (!isLoopbackAddress(host)) {
      throw new SecurityError(
        `Target host ${host} is not loopback`,
        'TARGET_NOT_LOOPBACK',
        url.origin,
      );
    }
    return host;
  }

  let addresses: readonly ResolvedAddress[];
  try {
    addresses = await resolve(host);
  } catch {
    throw new SecurityError(`Cannot resolve target host ${host}`, 'TARGET_DNS_FAILED', url.origin);
  }
  const outside = addresses.filter((a) => !isLoopbackAddress(a.address));
  if (addresses.length === 0 || outside.length > 0) {
    throw new SecurityError(
      `Target host ${host} resolves to non-loopback address`,
      'TARGET_DNS_NOT_LOOPBACK',
      url.origin,
    );
  }
  return (addresses[0] as ResolvedAddress).address;
}
