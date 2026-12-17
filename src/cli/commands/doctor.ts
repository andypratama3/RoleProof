import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { computePolicyHash, loadApproval, policyStatusFor } from '../../config/approval.ts';
import { checkDatabaseEnv } from '../../config/database.ts';
import { approvalPathFor, loadProject, type Project } from '../../config/loader.ts';
import { launchBrowser, newAssetRequest, openGuardedSession } from '../../engine/browser.ts';
import { resolveCredentials } from '../../engine/session.ts';
import { assertLoopbackUrlSyntax, resolveLoopbackAddress } from '../../shared/loopback.ts';
import { sanitizeMessage } from '../../shared/redact.ts';
import { EXIT, type ExitCode } from '../exit-codes.ts';
import { formatError } from '../exit-codes.ts';
import { createOutput } from '../output.ts';

export type CheckStatus = 'PASS' | 'WARN' | 'FAIL';
export interface DoctorCheck {
  name: string;
  status: CheckStatus;
  message: string;
  fix: string | null;
}

const check = (
  name: string,
  status: CheckStatus,
  message: string,
  fix: string | null = null,
): DoctorCheck => ({ name, status, message, fix });

async function loginSelectors(project: Project): Promise<DoctorCheck> {
  const { config } = project;
  const target = assertLoopbackUrlSyntax(config.target.baseUrl);
  const browser = await launchBrowser();
  const assetRequest = await newAssetRequest();
  try {
    const session = await openGuardedSession({
      browser,
      assetRequest,
      config,
      targetOrigin: target.origin,
      targetAddress: await resolveLoopbackAddress(target),
    });
    session.guard.phase = 'test';
    try {
      await session.page.goto(new URL(config.login.path, target).href, {
        timeout: config.login.timeoutMs,
        waitUntil: 'domcontentloaded',
      });
      const missing: string[] = [];
      for (const [label, selector] of Object.entries({
        usernameSelector: config.login.usernameSelector,
        passwordSelector: config.login.passwordSelector,
        submitSelector: config.login.submitSelector,
      })) {
        if ((await session.page.locator(selector).count()) === 0) missing.push(label);
      }
      return missing.length === 0
        ? check('login-selectors', 'PASS', `Login form found at ${config.login.path}`)
        : check(
            'login-selectors',
            'FAIL',
            `Not found on ${config.login.path}: ${missing.join(', ')}`,
            'Fix the selectors under `login:` in roleproof.config.yaml',
          );
    } finally {
      await session.close();
    }
  } finally {
    await assetRequest.dispose();
    await browser.close();
  }
}

/** F05 / Requirement 1.8, 3.6: PASS / WARN / FAIL per check with a fix. Read-only: GET only. */
export async function runDoctor(root: string): Promise<DoctorCheck[]> {
  const checks: DoctorCheck[] = [];
  const [major = 0, minor = 0] = process.versions.node.split('.').map(Number);
  checks.push(
    major > 22 || (major === 22 && minor >= 18)
      ? check('node', 'PASS', `Node.js ${process.versions.node}`)
      : check(
          'node',
          'FAIL',
          `Node.js ${process.versions.node} is too old`,
          'Install Node.js 22.18 or newer',
        ),
  );

  // Launch for real: headless mode uses a separate executable (chromium-headless-shell), so the
  // presence of `chromium.executablePath()` alone does not prove a run can start.
  const channel = process.env.ROLEPROOF_BROWSER_CHANNEL;
  try {
    await (await launchBrowser()).close();
    checks.push(
      check(
        'chromium',
        channel ? 'WARN' : 'PASS',
        channel
          ? `Using browser channel "${channel}" (development only)`
          : 'Playwright Chromium starts headless',
      ),
    );
  } catch {
    checks.push(
      check(
        'chromium',
        'FAIL',
        'Playwright Chromium cannot start',
        'npx playwright install chromium',
      ),
    );
  }

  let project: Project | undefined;
  try {
    project = await loadProject({ root });
    checks.push(
      check('config', 'PASS', 'roleproof.config.yaml and roleproof.policy.yaml are valid'),
    );
    for (const warning of project.warnings)
      checks.push(
        check('policy-coverage', 'WARN', warning, 'Add an allow/deny expectation for every actor'),
      );
  } catch (error) {
    checks.push(
      check('config', 'FAIL', formatError(error), 'Run `roleproof init` or fix the reported field'),
    );
  }

  if (project) {
    const { config } = project;
    for (const actor of config.actors) {
      try {
        resolveCredentials(actor, project.env);
        if (actor.auth === 'form')
          checks.push(
            check(
              `credentials:${actor.id}`,
              'PASS',
              `${actor.usernameEnv} / ${actor.passwordEnv} set`,
            ),
          );
      } catch {
        checks.push(
          check(
            `credentials:${actor.id}`,
            'FAIL',
            `${actor.usernameEnv} or ${actor.passwordEnv} is not set`,
            'Set them in .env.roleproof (never in the config)',
          ),
        );
      }
    }

    const approval = await loadApproval(approvalPathFor(project.root));
    const status = policyStatusFor(
      computePolicyHash(project.policy, config.actors, config.target.baseUrl),
      approval,
    );
    checks.push(
      status === 'approved'
        ? check('approval', 'PASS', 'Policy approved (hash matches)')
        : check(
            'approval',
            'WARN',
            approval
              ? 'Policy changed since approval: results will be PRELIMINARY'
              : 'Policy not approved: results will be PRELIMINARY',
            'roleproof approve',
          ),
    );

    let reachable = false;
    try {
      const target = assertLoopbackUrlSyntax(config.target.baseUrl);
      await resolveLoopbackAddress(target);
      const response = await fetch(target, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(5_000),
      });
      reachable = true;
      checks.push(check('target', 'PASS', `${target.origin} answered HTTP ${response.status}`));
    } catch (error) {
      checks.push(
        check(
          'target',
          'FAIL',
          `Target not reachable: ${sanitizeMessage((error as Error).message, [])}`,
          'Start the app locally, then re-run doctor',
        ),
      );
    }
    if (reachable) {
      try {
        checks.push(await loginSelectors(project));
      } catch (error) {
        checks.push(
          check(
            'login-selectors',
            'FAIL',
            sanitizeMessage((error as Error).message, []),
            'npx playwright install chromium',
          ),
        );
      }
    }
  }

  for (const db of await checkDatabaseEnv(root)) {
    checks.push(
      db.status === 'loopback'
        ? check(`database:${db.variable}`, 'PASS', `${db.variable} points to a local host`)
        : check(
            `database:${db.variable}`,
            'WARN',
            `${db.variable} points to a non-local host`,
            'Use a disposable local test database; `roleproof run` will ask for confirmation',
          ),
    );
  }
  checks.push(
    check(
      'database-advice',
      'WARN',
      'GET requests can still change data in a badly built app',
      'Run RoleProof against a disposable test database',
    ),
  );

  const gitignore = await readFile(join(root, '.gitignore'), 'utf8').catch(() => '');
  const ignored = ['.env.roleproof', '.roleproof/'].filter((e) =>
    gitignore.split(/\r?\n/).some((l) => l.trim() === e || l.trim() === e.replace(/\/$/, '')),
  );
  checks.push(
    ignored.length === 2
      ? check('gitignore', 'PASS', '.env.roleproof and .roleproof/ are ignored')
      : check(
          'gitignore',
          'WARN',
          '.env.roleproof or .roleproof/ missing from .gitignore',
          'roleproof init adds both',
        ),
  );
  return checks;
}

export async function doctorCommand(options: { cwd?: string; json?: boolean }): Promise<ExitCode> {
  const out = createOutput(options.json);
  const checks = await runDoctor(resolve(options.cwd ?? process.cwd()));
  out.result(
    checks
      .map(
        (c) =>
          `${c.status.padEnd(4)} ${c.name}: ${c.message}${c.fix ? `\n       fix: ${c.fix}` : ''}`,
      )
      .join('\n'),
    { checks },
  );
  return checks.some((c) => c.status === 'FAIL') ? EXIT.CONFIG_OR_SECURITY : EXIT.OK;
}
