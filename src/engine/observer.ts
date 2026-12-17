import type { Page, Response } from 'playwright';
import type { Config, Route } from '../config/schema.ts';
import { MAX_BODY_BYTES } from '../shared/constants.ts';
import { sanitizeMessage, stripUrl } from '../shared/redact.ts';
import type { Observation } from '../shared/types.ts';
import type { NetworkGuard } from './guard.ts';
import { isTextVisible, settleNetwork, waitForText } from './session.ts';

type ScanResult = 'found' | 'absent' | 'incomplete' | 'skipped';

const SCANNED_TYPES: Record<string, true> = { document: true, fetch: true, xhr: true, other: true };

/**
 * Requirements 4.15-4.17: search same-origin document/JSON/HTML/text bodies for the canary,
 * at most 2 MB each. Bodies are never stored.
 */
export async function scanResponseForCanary(
  response: Response,
  targetOrigin: string,
  canary: string,
): Promise<ScanResult> {
  try {
    const status = response.status();
    if (status >= 300 && status < 400) return 'skipped';
    let origin: string;
    try {
      origin = new URL(response.url()).origin;
    } catch {
      return 'skipped';
    }
    if (origin !== targetOrigin || SCANNED_TYPES[response.request().resourceType()] !== true)
      return 'skipped';
    const headers = response.headers();
    const type = headers['content-type'] ?? '';
    if (!/json|html|text\//i.test(type)) return 'skipped';
    if (Number(headers['content-length'] ?? 0) > MAX_BODY_BYTES) return 'incomplete';
    const body = await response.body();
    if (body.byteLength > MAX_BODY_BYTES) return 'incomplete';
    return body.includes(canary, 0, 'utf8') ? 'found' : 'absent';
  } catch {
    // The response was disposed or the browser closed mid-read: the search did not finish.
    return 'incomplete';
  }
}

export interface ObserveInput {
  page: Page;
  config: Config;
  route: Route;
  actorId: string;
  guard: NetworkGuard;
  secrets: readonly string[];
}

/** Requirement 4.13: navigate once and collect every signal the verdict engine needs. */
export async function collectObservation(input: ObserveInput): Promise<Observation> {
  const { page, config, route, guard } = input;
  const targetOrigin = new URL(config.target.baseUrl).origin;
  const canary = route.evidence.canary;
  const scans: Promise<ScanResult>[] = [];
  const onResponse = (response: Response): void => {
    if (canary) scans.push(scanResponseForCanary(response, targetOrigin, canary));
  };

  guard.drainBlocked();
  const started = performance.now();
  let response: Response | null = null;
  let errorMessage: string | null = null;
  page.on('response', onResponse);
  try {
    response = await page.goto(new URL(route.path, config.target.baseUrl).href, {
      timeout: config.execution.navigationTimeoutMs,
      waitUntil: 'domcontentloaded',
    });
    // Client-rendered pages paint after DOM ready. Waiting for the marker (or deny text) also stops
    // `networkidle` from hanging forever on apps that poll or hold an SSE/WebSocket connection.
    const wanted = [route.evidence.marker, ...config.access.denyTexts].filter(
      (text): text is string => text !== undefined && text !== '',
    );
    let painted = false;
    if (wanted.length > 0 && response !== null) {
      painted = await Promise.race(
        wanted.map((text) => waitForText(page, text, config.execution.markerTimeoutMs ?? 3000)),
      );
    }
    // A page that leaks data through an XHR started after load (or one that has not painted its
    // evidence yet) gets a bounded chance to settle; a page already showing its marker does not.
    if (route.evidence.canary !== undefined || !painted) {
      await settleNetwork(page, Math.min(2000, config.execution.navigationTimeoutMs));
    }
  } catch (error) {
    errorMessage = sanitizeMessage((error as Error).message, input.secrets);
  } finally {
    page.off('response', onResponse);
  }
  const results = await Promise.all(scans);

  const redirectChain: string[] = [];
  for (let req = response?.request().redirectedFrom() ?? null; req; req = req.redirectedFrom()) {
    redirectChain.unshift(stripUrl(req.url()));
  }

  const marker = route.evidence.marker;
  let html = '';
  let markerVisible = false;
  let denyTextVisible = false;
  if (errorMessage === null) {
    try {
      html = await page.content();
      const denyChecks = await Promise.all(
        config.access.denyTexts.map((t) => isTextVisible(page, t)),
      );
      denyTextVisible = denyChecks.includes(true);
      markerVisible = await (marker === undefined ? false : isTextVisible(page, marker));
    } catch (error) {
      // The page crashed or navigated away while being read: report a target error, not a crash.
      errorMessage = sanitizeMessage((error as Error).message, input.secrets);
    }
  }
  const docLoaded = errorMessage === null;

  return {
    routeId: route.id,
    actorId: input.actorId,
    sessionValid: true,
    documentStatus: response?.status() ?? null,
    redirectChain,
    finalUrl: docLoaded ? stripUrl(page.url()) : null,
    markerVisible: docLoaded && markerVisible,
    denyTextVisible: docLoaded && denyTextVisible,
    // A canary already in the captured HTML is exposure even if a later check failed.
    canaryInDom: canary !== undefined && html.includes(canary),
    canaryInNetwork: results.includes('found'),
    bodyInspection:
      canary === undefined ? 'skipped' : results.includes('incomplete') ? 'incomplete' : 'complete',
    blockedRequests: guard
      .drainBlocked()
      .map(({ url, resourceType, critical }) => ({ url, resourceType, critical })),
    errorMessage,
    durationMs: Math.round(performance.now() - started),
  };
}
