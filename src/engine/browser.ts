import {
  chromium,
  request,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
} from 'playwright';
import type { Config } from '../config/schema.ts';
import { ConfigError } from '../shared/errors.ts';
import type { Resolver } from '../shared/loopback.ts';
import { NetworkGuard } from './guard.ts';
import { startGuardProxy, type GuardProxy } from './proxy.ts';

/** Bundled Chromium by default; ROLEPROOF_BROWSER_CHANNEL=chrome is a development escape hatch. */
export async function launchBrowser(): Promise<Browser> {
  const channel = process.env.ROLEPROOF_BROWSER_CHANNEL;
  try {
    return await chromium.launch({ headless: true, ...(channel && { channel }) });
  } catch (error) {
    if (error instanceof Error && error.message.includes("Executable doesn't exist")) {
      throw new ConfigError(
        'Playwright Chromium is not installed; run `npx playwright install chromium`',
      );
    }
    throw error;
  }
}

/** Cookie-less request context for assetHosts (Requirement 3.16). */
export function newAssetRequest(): Promise<APIRequestContext> {
  return request.newContext({ storageState: { cookies: [], origins: [] } });
}

export interface GuardedSession {
  context: BrowserContext;
  page: Page;
  guard: NetworkGuard;
  /**
   * Replaces the page after a failed navigation. Chromium leaves the old page stuck on its error
   * page and rejects every later `goto` ("interrupted by another navigation"), which would turn
   * one unreachable route into SESSION_INVALID for every route of that actor. The context (and so
   * the session cookie) is reused.
   */
  resetPage(): Promise<Page>;
  close(): Promise<void>;
}

export interface GuardedSessionOptions {
  browser: Browser;
  assetRequest: APIRequestContext;
  config: Config;
  targetOrigin: string;
  targetAddress: string;
  resolver?: Resolver;
  log?: (message: string) => void;
}

/**
 * One isolated, guarded browser context: route guard + per-context proxy (D9), no service
 * workers, no downloads, no popups. Every browser use in RoleProof goes through this.
 */
export async function openGuardedSession(options: GuardedSessionOptions): Promise<GuardedSession> {
  const { config } = options;
  const guard = new NetworkGuard({
    targetOrigin: options.targetOrigin,
    assetHosts: config.network.assetHosts,
    readOnlyPosts: config.network.readOnlyPosts,
    targetAddress: options.targetAddress,
    ...(options.resolver && { resolver: options.resolver }),
    ...(options.log && { onWarning: options.log }),
  });
  const proxy: GuardProxy = await startGuardProxy(guard);
  let context: BrowserContext | undefined;
  try {
    context = await options.browser.newContext({
      serviceWorkers: 'block',
      acceptDownloads: false,
      viewport: { width: 1280, height: 800 },
      // `<-loopback>` stops Chromium from bypassing the proxy for localhost targets.
      proxy: { server: proxy.server, bypass: '<-loopback>' },
    });
    await guard.install(context, options.assetRequest);
    // Requirement 3.14: no popups. window.open returns null before any request is made.
    await context.addInitScript('window.open = () => null;');
    const page = await context.newPage();
    let current = page;
    /** True while resetPage() creates its replacement, so it is not mistaken for a popup. */
    let resetting = false;
    context.on('page', (popup) => {
      if (popup === current || resetting) return;
      guard.record(popup.url(), 'popup', 'POPUP');
      void popup.close();
    });
    const opened = context;
    return {
      context: opened,
      page,
      guard,
      async resetPage() {
        const previous = current;
        resetting = true;
        try {
          current = await opened.newPage();
        } finally {
          resetting = false;
        }
        await previous.close().catch(() => {});
        return current;
      },
      async close() {
        await opened.close().catch(() => {});
        await proxy.close();
      },
    };
  } catch (error) {
    await context?.close().catch(() => {});
    await proxy.close();
    throw error;
  }
}
