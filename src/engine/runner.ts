import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { computePolicyHash, policyStatusFor, type ApprovalRecord } from '../config/approval.ts';
import type { Actor, Config, Policy, Route } from '../config/schema.ts';
import { TOOL_VERSION } from '../shared/constants.ts';
import {
  assertLoopbackUrlSyntax,
  defaultResolver,
  resolveLoopbackAddress,
  type Resolver,
} from '../shared/loopback.ts';
import { isRiskyPath, pathOf, sanitizeMessage, stripUrl } from '../shared/redact.ts';
import { resolveEvidencePath } from '../shared/safe-path.ts';
import { ensurePrivateDir, writePrivateFileAtomic } from '../shared/secure-fs.ts';
import { cellKey, type Observation, type RunCell, type RunFile } from '../shared/types.ts';
import type { APIRequestContext, Browser } from 'playwright';
import { launchBrowser, newAssetRequest, openGuardedSession } from './browser.ts';
import { collectObservation } from './observer.ts';
import { captureScreenshot } from './screenshot.ts';
import { login, resolveCredentials, verifyIdentity, type Credentials } from './session.ts';
import { applyPositiveControl, computeVerdict } from './verdict.ts';

export interface RunInput {
  config: Config;
  policy: Policy;
  approval: ApprovalRecord | null;
  /** Source of credentials; defaults to process.env. */
  env?: Readonly<Record<string, string | undefined>>;
  /** Parent of the run directory, e.g. `.roleproof/runs`. */
  runsDir: string;
  resolver?: Resolver;
  signal?: AbortSignal;
  log?: (message: string) => void;
  onCell?: (cell: RunCell) => void;
  /** Called once run.json exists, before any browser work (used by async callers such as MCP). */
  onStart?: (run: RunFile, runDir: string) => void;
  /** Re-test only these `routeId\u0000actorId` keys; other cells are copied from `previous`. */
  only?: { keys: ReadonlySet<string>; previous: RunFile; previousDir: string };
  /** Working tree used for the Git commit/dirty record. */
  cwd?: string;
}

export interface RunResult {
  run: RunFile;
  runDir: string;
}

const SCREENSHOT_DIR = 'screenshots';
const execFileAsync = promisify(execFile);

/**
 * Partial re-test: carry a previous cell into the new run. Its screenshot is copied byte for
 * byte and re-hashed so the new run directory stays self-contained; a missing, escaping or
 * altered file drops the reference instead of pointing at a file that is not there.
 */
async function carryCell(
  prior: RunCell,
  previousDir: string,
  runDir: string,
  limitations: string[],
): Promise<RunCell> {
  if (prior.screenshot === null) return prior;
  const ref = prior.screenshot;
  try {
    const source = await resolveEvidencePath(previousDir, ref.path);
    const data = await readFile(source);
    if (createHash('sha256').update(data).digest('hex') !== ref.sha256.toLowerCase()) {
      throw new Error('hash mismatch');
    }
    // ref.path is relative, NUL-free and has no `..` segments (checked by resolveEvidencePath).
    await writePrivateFileAtomic(join(runDir, ref.path), data);
    return prior;
  } catch {
    limitations.push(
      `Screenshot ${prior.actorId}/${prior.routeId} from the previous run could not be carried over`,
    );
    return { ...prior, screenshot: null };
  }
}

async function gitInfo(cwd: string): Promise<RunFile['git']> {
  try {
    const { stdout: commit } = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd });
    const { stdout: status } = await execFileAsync('git', ['status', '--porcelain'], { cwd });
    return { commit: commit.trim(), dirty: status.trim().length > 0 };
  } catch {
    return { commit: null, dirty: null };
  }
}

function baseCell(route: Route, actor: Actor): RunCell {
  return {
    routeId: route.id,
    actorId: actor.id,
    expected: route.expect[actor.id] ?? null,
    verdict: null,
    outcome: 'NOT_TESTED',
    reasonCode: 'NOT_TESTED',
    httpStatus: null,
    finalPath: null,
    redirectChain: [],
    evidenceChannel: 'none',
    markerVisible: false,
    denyTextVisible: false,
    canaryInDom: false,
    canaryInNetwork: false,
    bodyInspection: 'skipped',
    blockedRequests: 0,
    errorMessage: null,
    durationMs: null,
    screenshot: null,
    timestamp: new Date().toISOString(),
  };
}

function cellFromObservation(
  route: Route,
  actor: Actor,
  obs: Observation,
  config: Config,
): RunCell {
  const expected = route.expect[actor.id];
  if (expected === undefined) throw new Error(`No expectation for ${route.id}/${actor.id}`);
  const v = computeVerdict(obs, route, expected, { loginPaths: config.access.loginPaths });
  return {
    ...baseCell(route, actor),
    verdict: v.verdict,
    outcome: v.outcome,
    reasonCode: v.reasonCode,
    evidenceChannel: v.evidenceChannel,
    httpStatus: obs.documentStatus,
    finalPath: obs.finalUrl === null ? null : pathOf(obs.finalUrl),
    redirectChain: obs.redirectChain.map((u) => pathOf(u) ?? u),
    markerVisible: obs.markerVisible,
    denyTextVisible: obs.denyTextVisible,
    canaryInDom: obs.canaryInDom,
    canaryInNetwork: obs.canaryInNetwork,
    bodyInspection: obs.bodyInspection,
    blockedRequests: obs.blockedRequests.length,
    errorMessage: obs.errorMessage,
    durationMs: obs.durationMs,
  };
}

function invalidSessionObservation(route: Route, actor: Actor): Observation {
  return {
    routeId: route.id,
    actorId: actor.id,
    sessionValid: false,
    documentStatus: null,
    redirectChain: [],
    finalUrl: null,
    markerVisible: false,
    denyTextVisible: false,
    canaryInDom: false,
    canaryInNetwork: false,
    bodyInspection: 'skipped',
    blockedRequests: [],
    errorMessage: null,
    durationMs: 0,
  };
}

/** Exported for the pool regression test (B07/G06). */
export async function runPool<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++] as T;
      await worker(item);
    }
  });
  // Wait for every lane before reporting a failure so no lane is left running while the caller
  // closes the browser. A thrown lane stops taking items; the surviving lanes drain the queue.
  const results = await Promise.allSettled(lanes);
  const failed = results.find((r) => r.status === 'rejected');
  if (failed !== undefined) throw failed.reason;
}

/**
 * Test orchestration (Requirement 4). Actors run in parallel (isolated contexts), routes run
 * sequentially per actor. run.json is written atomically at start and at the end.
 */
export async function runTests(input: RunInput): Promise<RunResult> {
  const { config, policy, signal } = input;
  const log = input.log ?? (() => {});
  const resolver = input.resolver ?? defaultResolver;
  const env = input.env ?? process.env;

  const target = assertLoopbackUrlSyntax(config.target.baseUrl);
  const targetAddress = await resolveLoopbackAddress(target, resolver);
  const credentials = new Map<string, Credentials | null>();
  for (const actor of config.actors) credentials.set(actor.id, resolveCredentials(actor, env));
  const secrets = [...credentials.values()].flatMap((c) => (c ? [c.password, c.username] : []));

  const policyHash = computePolicyHash(policy, config.actors, target.origin);
  const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomBytes(3).toString('hex')}`;
  const runDir = join(input.runsDir, runId);
  await ensurePrivateDir(join(runDir, SCREENSHOT_DIR));

  const cells = new Map<string, RunCell>();
  const limitations: string[] = [];
  const allowedRisky = config.access.allowRiskyPaths ?? [];
  // Carrying cells is only sound when the previous run used the same policy, actors and target:
  // otherwise its verdicts (markers, canaries, expectations) do not apply to this run.
  const carry = input.only?.previous.policyHash === policyHash ? input.only : undefined;
  if (input.only && !carry) {
    limitations.push(
      `Previous run ${input.only.previous.runId} used a different policy or target; all cells were re-tested`,
    );
  }
  const previous = new Map(carry?.previous.cells.map((c) => [cellKey(c.routeId, c.actorId), c]));
  for (const route of policy.routes) {
    const risky = isRiskyPath(route.path) && !allowedRisky.includes(route.path);
    for (const actor of config.actors) {
      const k = cellKey(route.id, actor.id);
      const prior = previous.get(k);
      // Untested prior cells (verdict null, e.g. from a cancelled run) are never carried: they
      // would stay NOT_TESTED forever even though the policy, actor and target are unchanged.
      if (carry && !carry.keys.has(k) && prior && prior.verdict !== null) {
        cells.set(k, await carryCell(prior, carry.previousDir, runDir, limitations));
        continue;
      }
      const cell = baseCell(route, actor);
      if (cell.expected === null) cell.reasonCode = 'NO_EXPECTATION';
      else if (risky) cell.reasonCode = 'RISKY_PATH';
      cells.set(k, cell);
    }
    if (risky) limitations.push(`Route ${route.id} skipped: risky path ${stripUrl(route.path)}`);
  }
  if (carry)
    limitations.push(`Partial re-test of ${carry.previous.runId}: only failed cells were run`);

  const run: RunFile = {
    schemaVersion: 1,
    runId,
    toolVersion: TOOL_VERSION,
    product: config.product,
    state: 'running',
    policyStatus: policyStatusFor(policyHash, input.approval),
    policyHash,
    targetOrigin: target.origin,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    git: await gitInfo(input.cwd ?? process.cwd()),
    actors: config.actors.map((a) => ({ id: a.id, role: a.role, auth: a.auth })),
    // Requirement 3.21: query strings and fragments never reach run.json or reports.
    routes: policy.routes.map((r) => ({
      id: r.id,
      name: r.name,
      path: stripUrl(r.path),
      kind: r.kind,
    })),
    cells: [],
    limitations,
  };
  const save = async (): Promise<void> => {
    run.cells = policy.routes.flatMap((r) =>
      config.actors.map((a) => cells.get(cellKey(r.id, a.id)) as RunCell),
    );
    await writePrivateFileAtomic(join(runDir, 'run.json'), `${JSON.stringify(run, null, 2)}\n`);
  };
  await save();
  input.onStart?.(structuredClone(run), runDir);

  // Launched inside the try below, so a launch failure still leaves run.json as `failed`.
  let browser: Browser | undefined;
  let assetRequest: APIRequestContext | undefined;
  const onAbort = (): void => void browser?.close();
  signal?.addEventListener('abort', onAbort, { once: true });

  const testActor = async (
    actor: Actor,
    browser: Browser,
    assetRequest: APIRequestContext,
  ): Promise<void> => {
    if (signal?.aborted) return;
    const routes = policy.routes.filter(
      (r) => cells.get(cellKey(r.id, actor.id))?.reasonCode === 'NOT_TESTED',
    );
    if (routes.length === 0) return;
    const session = await openGuardedSession({
      browser,
      assetRequest,
      config,
      targetOrigin: target.origin,
      targetAddress,
      resolver,
      log,
    });
    let { page } = session;
    const { guard } = session;
    try {
      let sessionValid = true;
      const creds = credentials.get(actor.id) ?? null;
      if (creds) {
        try {
          await login(page, config, creds, guard);
        } catch (error) {
          log(
            `Login failed for ${actor.id}: ${sanitizeMessage((error as Error).message, secrets)}`,
          );
          sessionValid = false;
        }
      }
      guard.phase = 'test';
      sessionValid = sessionValid && (await verifyIdentity(page, actor, config));
      if (!sessionValid) log(`Session invalid for ${actor.id}`);

      const tested: Route[] = [];
      for (const route of routes) {
        if (signal?.aborted) return;
        const obs = sessionValid
          ? await collectObservation({ page, config, route, actorId: actor.id, guard, secrets })
          : invalidSessionObservation(route, actor);
        if (signal?.aborted) return;
        const cell = cellFromObservation(route, actor, obs, config);
        if (sessionValid) {
          if (obs.errorMessage !== null || obs.documentStatus === null) {
            // Navigation failed (timeout, refused connection, blocked redirect): the page is stuck
            // on the browser error page, so a screenshot would be misleading and the next goto()
            // would fail too. Start the following route on a fresh page in the same context.
            limitations.push(`Screenshot ${actor.id}/${route.id} not saved: the page did not load`);
            page = await session.resetPage();
          } else {
            const shot = await captureScreenshot(
              page,
              config.report.maskSelectors,
              runDir,
              SCREENSHOT_DIR,
              actor.id,
              route.id,
            );
            if (shot.ok) cell.screenshot = { path: shot.path, sha256: shot.sha256 };
            else limitations.push(`Screenshot ${actor.id}/${route.id} not saved: ${shot.reason}`);
          }
        }
        cells.set(cellKey(route.id, actor.id), cell);
        tested.push(route);
        input.onCell?.(cell);
        log(`${route.id} x ${actor.id}: ${cell.outcome} (${cell.reasonCode})`);
        if (config.execution.settleMs > 0) await sleep(config.execution.settleMs);
      }

      // Requirement 4.6: a session lost mid-run invalidates every result of this actor.
      if (sessionValid && !(await verifyIdentity(page, actor, config))) {
        log(`Session lost during run for ${actor.id}`);
        for (const route of tested) {
          const cell = cellFromObservation(
            route,
            actor,
            invalidSessionObservation(route, actor),
            config,
          );
          cells.set(cellKey(route.id, actor.id), cell);
          // Live clients already showed the earlier verdict; replace it with the invalidated one.
          input.onCell?.(cell);
        }
      }
    } finally {
      await session.close();
    }
  };

  try {
    const launched = await launchBrowser();
    browser = launched;
    const assets = await newAssetRequest();
    assetRequest = assets;
    await runPool(config.actors, config.execution.concurrency, async (actor) => {
      try {
        await testActor(actor, launched, assets);
      } catch (error) {
        if (!signal?.aborted) throw error;
      }
    });
    if (signal?.aborted) {
      run.state = 'cancelled';
      for (const cell of cells.values())
        if (cell.outcome === 'NOT_TESTED' && cell.reasonCode === 'NOT_TESTED')
          cell.reasonCode = 'CANCELLED';
    } else {
      run.state = 'completed';
    }
    const controlled = applyPositiveControl(
      policy.routes.flatMap((r) =>
        config.actors.map((a) => cells.get(cellKey(r.id, a.id)) as RunCell),
      ),
    );
    for (const cell of controlled) {
      const k = cellKey(cell.routeId, cell.actorId);
      const before = cells.get(k);
      cells.set(k, cell);
      if (before?.outcome !== cell.outcome || before?.reasonCode !== cell.reasonCode)
        input.onCell?.(cell);
    }
  } catch (error) {
    run.state = 'failed';
    limitations.push(`Run failed: ${sanitizeMessage((error as Error).message, secrets)}`);
    throw error;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    await assetRequest?.dispose().catch(() => {});
    await browser?.close().catch(() => {});
    run.finishedAt = new Date().toISOString();
    await save();
  }
  return { run, runDir };
}
