import type { Page } from 'playwright';
import type { Actor, Config } from '../config/schema.ts';
import { ConfigError } from '../shared/errors.ts';
import type { NetworkGuard } from './guard.ts';

export interface Credentials {
  username: string;
  password: string;
}

/** Requirement 2.9: credentials come from the environment only. */
export function resolveCredentials(
  actor: Actor,
  env: Readonly<Record<string, string | undefined>>,
): Credentials | null {
  if (actor.auth === 'none') return null;
  const username = actor.usernameEnv ? env[actor.usernameEnv] : undefined;
  const password = actor.passwordEnv ? env[actor.passwordEnv] : undefined;
  if (!username || !password) {
    throw new ConfigError(
      `Actor ${actor.id}: environment variables ${actor.usernameEnv} and ${actor.passwordEnv} must be set`,
    );
  }
  return { username, password };
}

/**
 * Requirements 4.3-4.4: fill the configured login form. The guard allows same-origin POST
 * only while `phase === 'login'`; it is switched to `test` before this function returns.
 */
export async function login(
  page: Page,
  config: Config,
  credentials: Credentials,
  guard: NetworkGuard,
): Promise<void> {
  guard.phase = 'login';
  try {
    const timeout = config.login.timeoutMs;
    await page.goto(new URL(config.login.path, config.target.baseUrl).href, { timeout });
    await page.locator(config.login.usernameSelector).fill(credentials.username, { timeout });
    await page.locator(config.login.passwordSelector).fill(credentials.password, { timeout });
    await page.locator(config.login.submitSelector).click({ timeout });
    // `domcontentloaded` resolves immediately for a client-side (fetch) login, before the session
    // request is sent; the bounded settle gives it a chance without hanging on polling/SSE apps.
    await page.waitForLoadState('domcontentloaded', { timeout }).catch(() => {});
    await settleNetwork(page, Math.min(timeout, 3000));
  } finally {
    guard.phase = 'test';
  }
}

export async function isTextVisible(page: Page, text: string): Promise<boolean> {
  return (await page.getByText(text).filter({ visible: true }).count()) > 0;
}

/**
 * Best-effort wait for in-flight requests to finish. Apps that poll or hold an SSE/WebSocket
 * connection open never go idle, so a timeout is normal and not an error.
 */
export async function settleNetwork(page: Page, timeoutMs: number): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: timeoutMs }).catch(() => {});
}

/**
 * Waits until `text` is visible, so client-rendered pages get their chance to paint. Returns false
 * when it never appears; callers treat that as "not visible" rather than as an error.
 */
export async function waitForText(page: Page, text: string, timeoutMs: number): Promise<boolean> {
  try {
    await page
      .getByText(text)
      .filter({ visible: true })
      .first()
      .waitFor({ state: 'visible', timeout: timeoutMs });
    return true;
  } catch {
    return false;
  }
}

/** Requirements 4.5-4.7: the identity page must load (2xx) and show the actor's identity text. */
export async function verifyIdentity(page: Page, actor: Actor, config: Config): Promise<boolean> {
  if (!actor.identity) return actor.auth === 'none';
  try {
    const response = await page.goto(new URL(actor.identity.path, config.target.baseUrl).href, {
      timeout: config.execution.navigationTimeoutMs,
      waitUntil: 'domcontentloaded',
    });
    if (!response || response.status() < 200 || response.status() >= 300) return false;
    if (config.access.loginPaths.includes(new URL(page.url()).pathname)) return false;
    return await waitForText(page, actor.identity.text, config.execution.markerTimeoutMs ?? 3000);
  } catch {
    return false;
  }
}
