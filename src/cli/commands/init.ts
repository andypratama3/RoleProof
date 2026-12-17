import { access, appendFile, chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { ConfigError } from '../../shared/errors.ts';
import { ENV_FILE } from '../../config/env.ts';
import { CONFIG_FILE, POLICY_FILE } from '../../config/loader.ts';
import { EXIT, type ExitCode } from '../exit-codes.ts';
import { createOutput } from '../output.ts';

const CONFIG_TEMPLATE = `version: 1
product: My App
target:
  baseUrl: http://localhost:3000
  stack: generic # generic | laravel | nextjs | express
  environment: local
login:
  path: /login
  usernameSelector: 'input[name="email"]'
  passwordSelector: 'input[name="password"]'
  submitSelector: 'button[type="submit"]'
  timeoutMs: 10000
actors:
  - id: guest
    role: guest
    auth: none
  - id: user_a
    role: user
    auth: form
    usernameEnv: RP_USER_A_USER
    passwordEnv: RP_USER_A_PASS
    identity:
      path: /profile
      text: user-a@example.test
  - id: admin
    role: admin
    auth: form
    usernameEnv: RP_ADMIN_USER
    passwordEnv: RP_ADMIN_PASS
    identity:
      path: /profile
      text: admin@example.test
network:
  assetHosts: []
  readOnlyPosts: []
access:
  loginPaths: [/login]
  denyTexts:
    - Access denied
    - Akses ditolak
execution:
  concurrency: 4
  navigationTimeoutMs: 10000
  # A client-rendered page may take this long to show its marker after DOM ready.
  markerTimeoutMs: 3000
  settleMs: 300
report:
  language: id # id | en
  maskSelectors:
    - 'input[type="password"]'
    - '[data-sensitive]'
`;

const POLICY_TEMPLATE = `version: 1
routes:
  - id: home
    name: Home
    path: /
    kind: public
    source: manual
    evidence:
      marker: Welcome
    expect:
      guest: allow
      user_a: allow
      admin: allow
  - id: admin-dashboard
    name: Admin dashboard
    path: /admin
    kind: list
    source: manual
    evidence:
      marker: Admin Dashboard
    expect:
      guest: deny
      user_a: deny
      admin: allow
`;

const ENV_TEMPLATE = `# Test accounts for RoleProof. Never commit this file.
RP_USER_A_USER=user-a@example.test
RP_USER_A_PASS=change-me
RP_ADMIN_USER=admin@example.test
RP_ADMIN_PASS=change-me
`;

async function exists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false,
  );
}

/** F06 / Req 1.9-1.10, 2.11: templates; never overwrites without --force. */
export async function initCommand(options: {
  cwd?: string;
  force?: boolean;
  json?: boolean;
}): Promise<ExitCode> {
  const out = createOutput(options.json);
  const root = resolve(options.cwd ?? process.cwd());
  await mkdir(root, { recursive: true });
  const files: [string, string, number][] = [
    [CONFIG_FILE, CONFIG_TEMPLATE, 0o644],
    [POLICY_FILE, POLICY_TEMPLATE, 0o644],
    [ENV_FILE, ENV_TEMPLATE, 0o600],
  ];
  const present: string[] = [];
  for (const [name] of files) if (await exists(join(root, name))) present.push(name);
  if (present.length > 0 && !options.force) {
    throw new ConfigError(`Refusing to overwrite ${present.join(', ')}; use --force`, present[0]);
  }
  for (const [name, content, mode] of files) {
    const path = join(root, name);
    await writeFile(path, content, { mode });
    // mode only applies on create; tighten an existing file overwritten with --force.
    await chmod(path, mode);
  }

  const gitignorePath = join(root, '.gitignore');
  const gitignore = await readFile(gitignorePath, 'utf8').catch(() => '');
  const lines = gitignore.split(/\r?\n/).map((l) => l.trim());
  const missing = [ENV_FILE, '.roleproof/'].filter(
    (e) => !lines.includes(e) && !lines.includes(e.replace(/\/$/, '')),
  );
  if (missing.length > 0) {
    await appendFile(
      gitignorePath,
      `${gitignore.length > 0 && !gitignore.endsWith('\n') ? '\n' : ''}${missing.join('\n')}\n`,
    );
  }
  out.result(
    [
      `Created ${files.map(([n]) => n).join(', ')}.`,
      missing.length > 0 ? `Added to .gitignore: ${missing.join(', ')}` : '',
      'Next: edit the files, `roleproof doctor`, then `roleproof approve`.',
    ]
      .filter(Boolean)
      .join('\n'),
    { files: files.map(([n]) => join(root, n)), gitignoreAdded: missing },
  );
  return EXIT.OK;
}
