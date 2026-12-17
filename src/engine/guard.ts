import type { APIRequestContext, BrowserContext, Route as PwRoute } from 'playwright';
import { CRITICAL_RESOURCE_TYPES } from '../shared/constants.ts';
import {
  assertLoopbackUrlSyntax,
  resolveLoopbackAddress,
  type Resolver,
} from '../shared/loopback.ts';
import { stripUrl } from '../shared/redact.ts';

export type GuardPhase = 'login' | 'test';

export interface BlockedRequest {
  url: string;
  resourceType: string;
  critical: boolean;
  reason: string;
}

export type GuardDecision =
  { action: 'allow' } | { action: 'asset' } | { action: 'block'; reason: string };

export interface GuardOptions {
  targetOrigin: string;
  assetHosts: readonly string[];
  readOnlyPosts: readonly string[];
  resolver?: Resolver;
  /** Address already verified for the target host; pinned so later DNS answers cannot change it. */
  targetAddress?: string;
  onWarning?: (message: string) => void;
}

const READ_METHODS: Record<string, true> = { GET: true, HEAD: true, OPTIONS: true };
const ASSET_TYPES: Record<string, true> = { stylesheet: true, font: true, image: true };

/**
 * Network guard (Requirements 3.3-3.17). One instance per browser context, so the
 * phase and the blocked-request log never mix between actors.
 */
export class NetworkGuard {
  phase: GuardPhase = 'login';
  private readonly target: URL;
  private readonly assetHosts: ReadonlySet<string>;
  private readonly addresses = new Map<string, Promise<string | null>>();
  private blocked: BlockedRequest[] = [];
  private readonly options: GuardOptions;

  constructor(options: GuardOptions) {
    this.options = options;
    this.target = new URL(options.targetOrigin);
    this.assetHosts = new Set(options.assetHosts.map((h) => h.toLowerCase()));
    if (options.targetAddress)
      this.addresses.set(this.target.host, Promise.resolve(options.targetAddress));
  }

  /**
   * Verified loopback address for a host, or null. DNS is checked once per host and every
   * address must be loopback (Requirement 3.2); the proxy connects to this address only.
   */
  addressFor(url: URL): Promise<string | null> {
    let check = this.addresses.get(url.host);
    if (!check) {
      check = Promise.resolve(url.origin)
        .then((origin) =>
          resolveLoopbackAddress(assertLoopbackUrlSyntax(origin), this.options.resolver),
        )
        .catch(() => null);
      this.addresses.set(url.host, check);
    }
    return check;
  }

  async decide(rawUrl: string, method: string, resourceType: string): Promise<GuardDecision> {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      return { action: 'block', reason: 'INVALID_URL' };
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:')
      return { action: 'block', reason: 'SCHEME' };
    if (url.username !== '' || url.password !== '')
      return { action: 'block', reason: 'URL_CREDENTIALS' };

    const sameOrigin = url.origin === this.target.origin;
    if (!sameOrigin) {
      if (this.assetHosts.has(url.hostname.toLowerCase())) {
        return method === 'GET' && ASSET_TYPES[resourceType] === true
          ? { action: 'asset' }
          : { action: 'block', reason: 'ASSET_HOST_RESTRICTED' };
      }
      if ((await this.addressFor(url)) === null)
        return { action: 'block', reason: 'NON_LOOPBACK_HOST' };
    }

    const m = method.toUpperCase();
    if (READ_METHODS[m] === true) return { action: 'allow' };
    if (m === 'POST' && sameOrigin) {
      if (this.phase === 'login') return { action: 'allow' };
      if (this.options.readOnlyPosts.includes(url.pathname)) {
        this.options.onWarning?.(
          `readOnlyPosts allowed POST ${url.pathname}; side effects are not proven absent`,
        );
        return { action: 'allow' };
      }
    }
    return { action: 'block', reason: 'WRITE_METHOD' };
  }

  record(
    url: string,
    resourceType: string,
    reason: string,
    critical = CRITICAL_RESOURCE_TYPES[resourceType] === true,
  ): void {
    this.blocked.push({ url: stripUrl(url), resourceType, critical, reason });
  }

  /** Returns and clears the blocked requests seen since the last call. */
  drainBlocked(): BlockedRequest[] {
    const out = this.blocked;
    this.blocked = [];
    return out;
  }

  /**
   * Installs request interception and WebSocket blocking. Service workers and downloads are
   * disabled through context options (see runner), popups are closed by the runner.
   * `assetRequest` must be a cookie-less request context (Requirement 3.16).
   */
  async install(context: BrowserContext, assetRequest: APIRequestContext): Promise<void> {
    await context.route('**/*', async (route: PwRoute) => {
      const request = route.request();
      const decision = await this.decide(request.url(), request.method(), request.resourceType());
      if (decision.action === 'allow') return route.continue();
      if (decision.action === 'asset') {
        try {
          const response = await assetRequest.fetch(request.url(), {
            method: 'GET',
            maxRedirects: 0,
          });
          return await route.fulfill({ response });
        } catch {
          this.record(request.url(), request.resourceType(), 'ASSET_FETCH_FAILED');
          return route.abort('failed');
        }
      }
      this.record(request.url(), request.resourceType(), decision.reason);
      return route.abort('blockedbyclient');
    });
    await context.routeWebSocket(/.*/, (ws) => {
      this.record(ws.url(), 'websocket', 'WEBSOCKET');
      return ws.close({ code: 1008, reason: 'Blocked by RoleProof' });
    });
  }
}
