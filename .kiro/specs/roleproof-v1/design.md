# Design Document: RoleProof v1

## Overview

RoleProof adalah tool CLI dan browser automation yang menguji hak akses aplikasi web lokal dengan cara login sebagai setiap jenis pengguna (actor), mengunjungi setiap halaman (route), dan membuktikan siapa yang bisa membuka apa. Tool ini menghasilkan laporan Word lengkap dengan screenshot sebagai bukti testing black box.

### Key Design Decisions

1. **Deterministic Verdict Engine**: LLM boleh mengusulkan policy, tetapi verdict (ALLOW/DENY/INCONCLUSIVE/ERROR) dan outcome (OK/LEAK/BLOCKED/REVIEW) dihitung oleh kode deterministik, bukan tebakan AI
2. **Actor-Based Testing**: Menggunakan actor (akun tes individual) bukan hanya role, untuk menguji isolasi data antar-pengguna dengan role sama
3. **Canary-Based Detection**: Menyisipkan teks unik (canary) pada data tes untuk mendeteksi kebocoran data bahkan ketika UI menyembunyikannya
4. **Local-Only by Default**: Hanya mengizinkan target loopback (localhost, 127.0.0.1, ::1) untuk keamanan
5. **Approval-Based Policy**: Policy harus disetujui manusia secara eksplisit melalui TTY; hasil tanpa persetujuan berlabel PRELIMINARY

## Architecture

RoleProof menggunakan arsitektur modular dengan pemisahan concern yang ketat:

### System Components

```mermaid
graph TB
    CLI[CLI Layer<br/>commander]
    Config[Config Layer<br/>Zod + YAML]
    Discovery[Discovery Layer<br/>Laravel/Next.js/Manual]
    Engine[Test Engine<br/>Playwright]
    Server[Local Server<br/>Hono + SSE]
    UI[React UI<br/>Live Grid]
    Report[Report Generator<br/>docx + HTML]
    MCP[MCP Server<br/>stdio]
    
    CLI --> Config
    CLI --> Discovery
    CLI --> Engine
    CLI --> Server
    CLI --> Report
    CLI --> MCP
    
    Server --> UI
    Engine --> Server
    
    Config -.policy + actors.-> Engine
    Discovery -.routes.-> Config
    Engine -.run.json.-> Report
```

### Data Flow

```mermaid
sequenceDiagram
    participant User
    participant CLI
    participant Config
    participant Engine
    participant Browser
    participant Target
    participant Report
    
    User->>CLI: roleproof run
    CLI->>Config: Load & validate policy
    Config->>CLI: Approved policy + actors
    CLI->>Engine: Start test run
    
    loop For each actor
        Engine->>Browser: Create isolated context
        Engine->>Target: Login as actor
        Target-->>Engine: Session + identity
        
        loop For each route
            Engine->>Browser: Navigate to route
            Browser->>Target: GET request
            Target-->>Browser: Response
            Browser-->>Engine: Observation
            Engine->>Engine: Compute verdict
            Engine->>Engine: Capture screenshot
        end
        
        Engine->>Browser: Destroy context
    end
    
    Engine->>CLI: run.json + screenshots
    CLI->>Report: Generate DOCX
    Report-->>User: Final report
```

### Module Boundaries

**Strict Separation Rules:**

1. `engine/verdict.ts` adalah pure function tanpa side effects:
   - Input: Observation, Policy, Actor
   - Output: Verdict, Outcome, ReasonCode
   - **No** browser access, file I/O, atau LLM calls

2. CLI, UI, dan MCP share services:
   - Tidak ada duplikasi logika
   - Semua menggunakan fungsi yang sama dari engine dan report

3. Report generator adalah read-only:
   - Hanya membaca `run.json` dan file screenshot
   - Tidak membuka browser atau target

4. Discovery modules tidak mengubah target:
   - Read-only parsing atau command output
   - Tidak mengeksekusi migration atau seed

## High-Level Design

### Technology Stack

| Component | Technology | Version |
|-----------|-----------|---------|
| Runtime | Node.js ESM | ≥22.18 |
| Language | TypeScript strict | 7.0.2 |
| Browser Automation | Playwright Chromium | 1.66.0 |
| CLI Framework | commander | 15.1.0 |
| Schema Validation | zod | 4.6.7 |
| Config Parser | yaml | 2.9.1 |
| Document Generation | docx | 9.16.2 |
| Local Server | hono + Node adapter | 5.0.3 |
| UI Framework | React | 19.3.1 |
| Build Tool | Vite + tsc | 8.4.4 + 7.0.2 |
| Styling | Tailwind CSS 4 | latest |
| MCP SDK | @modelcontextprotocol/server v2 | 2.5.0 |
| Testing | Vitest + Playwright | 5.1.2 + 1.66.0 |

### Project Structure

```
roleproof/
├── src/
│   ├── cli/
│   │   ├── index.ts              # Entry point
│   │   ├── commands/             # Command handlers
│   │   │   ├── demo.ts
│   │   │   ├── run.ts
│   │   │   ├── report.ts
│   │   │   ├── approve.ts
│   │   │   ├── doctor.ts
│   │   │   ├── init.ts
│   │   │   ├── discover.ts
│   │   │   ├── compare.ts
│   │   │   ├── clean.ts
│   │   │   └── mcp.ts
│   │   └── exit-codes.ts
│   │
│   ├── config/
│   │   ├── schema.ts             # Zod schemas
│   │   ├── loader.ts             # YAML + .env reader
│   │   ├── validator.ts          # Validation logic
│   │   ├── approval.ts           # Hash + TTY approval
│   │   └── types.ts
│   │
│   ├── discovery/
│   │   ├── laravel.ts            # artisan route:list parser
│   │   ├── nextjs.ts             # App Router scanner
│   │   ├── manual.ts             # YAML + UI editor
│   │   └── types.ts
│   │
│   ├── engine/
│   │   ├── runner.ts             # Main test orchestrator
│   │   ├── browser.ts            # Playwright setup
│   │   ├── session.ts            # Login + identity check
│   │   ├── guard.ts              # Network request blocker
│   │   ├── observer.ts           # Observation collector
│   │   ├── verdict.ts            # Pure verdict computation
│   │   ├── screenshot.ts         # Masking + capture
│   │   ├── canary.ts             # DOM + network canary detection
│   │   └── types.ts
│   │
│   ├── report/
│   │   ├── docx-id.ts            # Indonesian DOCX
│   │   ├── docx-en.ts            # English DOCX
│   │   ├── html.ts               # HTML report
│   │   ├── fix-prompt.ts         # Markdown fix guide
│   │   ├── i18n.ts               # Text templates
│   │   ├── formatter.ts          # Table + data helpers
│   │   └── types.ts
│   │
│   ├── server/
│   │   ├── index.ts              # Hono server
│   │   ├── routes.ts             # API endpoints
│   │   ├── sse.ts                # Server-Sent Events
│   │   ├── security.ts           # Host/Origin validation
│   │   └── types.ts
│   │
│   ├── mcp/
│   │   ├── server.ts             # MCP stdio server
│   │   ├── tools/                # MCP tool implementations
│   │   │   ├── status.ts
│   │   │   ├── discover.ts
│   │   │   ├── write-draft.ts
│   │   │   ├── run.ts
│   │   │   ├── get-run.ts
│   │   │   ├── export-report.ts
│   │   │   └── compare.ts
│   │   └── types.ts
│   │
│   └── shared/
│       ├── types.ts              # Core type definitions
│       ├── redact.ts             # Secret masking
│       ├── safe-path.ts          # Path traversal prevention
│       ├── constants.ts          # Product name, etc.
│       └── utils.ts
│
├── ui/
│   ├── src/
│   │   ├── App.tsx
│   │   ├── components/
│   │   │   ├── LiveGrid.tsx      # Main grid display
│   │   │   ├── CellDetail.tsx    # Cell detail modal
│   │   │   ├── PolicyEditor.tsx  # Policy editing
│   │   │   ├── CompareView.tsx   # Run comparison
│   │   │   └── RecordMode.tsx    # 9:16 recording layout
│   │   ├── hooks/
│   │   │   ├── useSSE.ts         # Server-Sent Events
│   │   │   └── useRunData.ts
│   │   ├── styles/
│   │   │   └── globals.css       # Tailwind + custom
│   │   └── types.ts
│   ├── index.html
│   ├── vite.config.ts
│   └── tailwind.config.ts
│
├── demo/
│   ├── kelaskusrc/                 # Demo app source
│   │   ├── server.ts
│   │   ├── routes/
│   │   ├── middleware/
│   │   ├── views/
│   │   └── data/
│   ├── vulnerable/               # Built vulnerable version
│   ├── fixed/                    # Built fixed version
│   └── fixtures/
│       ├── actors.yaml
│       └── canaries.json
│
├── skills/roleproof/
│   └── SKILL.md                  # Agent skill definition
│
├── .claude-plugin/
│   └── marketplace.json
│
├── .mcp.json                     # MCP server config
│
├── tests/
│   ├── unit/
│   │   ├── verdict.test.ts       # All verdict rules
│   │   ├── outcome.test.ts       # All outcome rules
│   │   ├── schema.test.ts
│   │   ├── approval.test.ts
│   │   └── redact.test.ts
│   ├── integration/
│   │   ├── login.test.ts
│   │   ├── session.test.ts
│   │   ├── guard.test.ts
│   │   ├── sse.test.ts
│   │   ├── report.test.ts
│   │   └── mcp.test.ts
│   ├── security/
│   │   ├── S01-external-target.test.ts
│   │   ├── S02-redirect-external.test.ts
│   │   ├── S03-dns-rebind.test.ts
│   │   ├── S04-auto-post.test.ts
│   │   ├── S05-service-worker.test.ts
│   │   ├── S06-secret-leak.test.ts
│   │   ├── S07-path-traversal.test.ts
│   │   ├── S08-xss-injection.test.ts
│   │   ├── S09-session-invalid.test.ts
│   │   ├── S10-policy-change.test.ts
│   │   ├── S11-csrf.test.ts
│   │   └── S12-risky-get.test.ts
│   └── golden/
│       ├── vulnerable.test.ts    # 42/7/1/0 expected
│       └── fixed.test.ts         # 50/0/0/0 expected
│
├── docs/
│   ├── DECISIONS.md
│   ├── EVIDENCE.md
│   ├── README-ID.md
│   └── README-EN.md
│
├── package.json
├── tsconfig.json
├── vitest.config.ts
├── .gitignore
├── LICENSE (MIT)
└── CHANGELOG.md
```

## Data Models

RoleProof menggunakan strongly-typed data models dengan Zod validation untuk semua struktur data.

### Core Data Models

#### Configuration Schema

```typescript
// roleproof.config.yaml
interface Config {
  version: 1;
  product: string;
  target: {
    baseUrl: string;        // Must be loopback
    stack: 'generic' | 'laravel' | 'nextjs' | 'express';
    environment: 'local';
  };
  login: {
    path: string;
    usernameSelector: string;
    passwordSelector: string;
    submitSelector: string;
    timeoutMs: number;
  };
  actors: Actor[];
  network: {
    assetHosts: string[];
    readOnlyPosts: string[];
  };
  access: {
    loginPaths: string[];
    denyTexts: string[];
  };
  execution: {
    concurrency: number;
    navigationTimeoutMs: number;
    settleMs: number;
  };
  report: {
    language: 'id' | 'en';
    maskSelectors: string[];
  };
}

interface Actor {
  id: string;
  role: string;
  auth: 'none' | 'form';
  usernameEnv?: string;
  passwordEnv?: string;
  identity: {
    path: string;
    text: string;
  };
}
```

#### Policy Schema

```typescript
// roleproof.policy.yaml
interface Policy {
  version: 1;
  routes: Route[];
}

interface Route {
  id: string;
  name: string;
  path: string;
  kind: 'list' | 'object' | 'action' | 'public';
  owner?: string;           // Actor ID who owns this resource
  source: 'manual' | 'laravel' | 'nextjs' | 'inferred';
  evidence: {
    marker?: string;        // Text that proves page loaded
    canary?: string;        // Unique text for data leak detection
  };
  expect: Record<string, 'allow' | 'deny'>;  // Actor ID -> Expectation
}
```

#### Run Data Schema

```typescript
interface RunFile {
  schemaVersion: 1;
  runId: string;
  toolVersion: string;
  state: 'running' | 'completed' | 'cancelled' | 'failed';
  policyStatus: 'approved' | 'preliminary';
  policyHash: string;
  targetOrigin: string;
  startedAt: string;        // ISO 8601
  finishedAt: string | null;
  git: {
    commit: string | null;
    dirty: boolean | null;
  };
  actors: Array<{ id: string; role: string }>;
  cells: RunCell[];
  limitations: string[];
}

interface RunCell {
  routeId: string;
  actorId: string;
  expected: 'allow' | 'deny';
  verdict: 'ALLOW' | 'DENY' | 'INCONCLUSIVE' | 'ERROR' | null;
  outcome: 'OK' | 'LEAK' | 'BLOCKED' | 'REVIEW' | 'NOT_TESTED';
  reasonCode: string;
  httpStatus: number | null;
  finalPath: string | null;
  redirectChain: string[];
  evidenceChannel: 'dom' | 'network' | 'none';
  markerVisible: boolean;
  denyTextVisible: boolean;
  canaryInDom: boolean;
  canaryInNetwork: boolean;
  bodyInspection: 'complete' | 'incomplete' | 'skipped';
  blockedRequests: number;
  errorMessage: string | null;
  durationMs: number | null;
  screenshot: { path: string; sha256: string } | null;
  timestamp: string;        // ISO 8601
}
```

#### Observation (Internal)

```typescript
interface Observation {
  routeId: string;
  actorId: string;
  sessionValid: boolean;
  documentStatus: number | null;
  redirectChain: string[];
  finalUrl: string | null;
  markerVisible: boolean;
  denyTextVisible: boolean;
  canaryInDom: boolean;
  canaryInNetwork: boolean;
  bodyInspection: 'complete' | 'incomplete' | 'skipped';
  blockedRequests: Array<{
    url: string;
    resourceType: string;
    critical: boolean;
  }>;
  errorMessage: string | null;
  durationMs: number;
}
```

## Low-Level Design

### 1. CLI Layer (`src/cli/`)

#### Entry Point

```typescript
// src/cli/index.ts
#!/usr/bin/env node
import { Command } from 'commander';
import { ExitCode, handleError, setExitCode } from './exit-codes.js';
import * as commands from './commands/index.js';

const program = new Command();

program
  .name('roleproof')
  .version(process.env.npm_package_version || '1.0.0')
  .description('Log in as everyone. Prove who can open what.');

program
  .command('demo')
  .description('Run vulnerable demo app')
  .option('--fixed', 'Run fixed version instead')
  .action(commands.demo);

program
  .command('run')
  .description('Execute access control tests')
  .option('--live', 'Show live grid UI')
  .option('--from <run-id>', 'Resume from previous run')
  .option('--only-failed', 'Re-test only failed cells')
  .option('--json', 'Output JSON to stdout')
  .action(commands.run);

program
  .command('report')
  .description('Generate reports from run data')
  .argument('[run-id]', 'Run ID (default: latest)')
  .option('--json', 'Output JSON to stdout')
  .action(commands.report);

program
  .command('approve')
  .description('Approve current policy')
  .action(commands.approve);

program
  .command('doctor')
  .description('Check environment and config')
  .option('--json', 'Output JSON to stdout')
  .action(commands.doctor);

program
  .command('init')
  .description('Initialize config files')
  .option('--force', 'Overwrite existing files')
  .action(commands.init);

program
  .command('discover')
  .description('Discover routes from application')
  .option('--stack <type>', 'Framework: laravel|nextjs|manual')
  .action(commands.discover);

program
  .command('compare')
  .description('Compare two runs')
  .argument('<run-id-old>', 'Old run ID')
  .argument('<run-id-new>', 'New run ID')
  .option('--json', 'Output JSON to stdout')
  .action(commands.compare);

program
  .command('clean')
  .description('Clean run artifacts')
  .option('--dry-run', 'Show what would be deleted')
  .action(commands.clean);

program
  .command('mcp')
  .description('Start MCP server')
  .action(commands.mcp);

program.parse();
```

#### Exit Code Strategy

```typescript
// src/cli/exit-codes.ts
export enum ExitCode {
  SUCCESS = 0,           // All OK, policy approved
  FINDINGS = 1,          // LEAK or BLOCKED found
  REVIEW_NEEDED = 2,     // REVIEW, NOT_TESTED, cancelled, or preliminary
  VALIDATION_ERROR = 3,  // Config invalid or security rule blocked
  INTERNAL_ERROR = 4,    // RoleProof bug
}

let currentExitCode = ExitCode.SUCCESS;

export function setExitCode(code: ExitCode): void {
  // Priority: 4 > 3 > 1 > 2 > 0
  const priority = [4, 3, 1, 2, 0];
  if (priority.indexOf(code) < priority.indexOf(currentExitCode)) {
    currentExitCode = code;
  }
}

export function handleError(error: unknown): never {
  if (error instanceof ValidationError) {
    console.error('Config validation failed:', error.message);
    process.exit(ExitCode.VALIDATION_ERROR);
  } else if (error instanceof SecurityError) {
    console.error('Security rule blocked:', error.message);
    process.exit(ExitCode.VALIDATION_ERROR);
  } else {
    console.error('Internal error:', error);
    process.exit(ExitCode.INTERNAL_ERROR);
  }
}

export function exit(): never {
  process.exit(currentExitCode);
}
```

### 2. Config Layer (`src/config/`)

#### Schema Validation

```typescript
// src/config/schema.ts
import { z } from 'zod';

// URL harus loopback
const loopbackUrlSchema = z.string().url().refine(
  (url) => {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '[::1]' ||
      host.endsWith('.localhost') ||
      host.endsWith('.test')
    );
  },
  { message: 'Target must be loopback address' }
);

// Actor tidak boleh menyimpan password literal
const actorSchema = z.object({
  id: z.string().min(1),
  role: z.string().min(1),
  auth: z.enum(['none', 'form']),
  usernameEnv: z.string().optional(),
  passwordEnv: z.string().optional(),
  identity: z.object({
    path: z.string().regex(/^\//, 'Must start with /'),
    text: z.string().min(1),
  }),
}).refine(
  (actor) => {
    if (actor.auth === 'form') {
      return actor.usernameEnv && actor.passwordEnv;
    }
    return true;
  },
  { message: 'Form auth requires usernameEnv and passwordEnv' }
);

export const configSchema = z.object({
  version: z.literal(1),
  product: z.string().min(1),
  target: z.object({
    baseUrl: loopbackUrlSchema,
    stack: z.enum(['generic', 'laravel', 'nextjs', 'express']),
    environment: z.literal('local'),
  }),
  login: z.object({
    path: z.string().regex(/^\//, 'Must start with /'),
    usernameSelector: z.string().min(1),
    passwordSelector: z.string().min(1),
    submitSelector: z.string().min(1),
    timeoutMs: z.number().int().positive(),
  }),
  actors: z.array(actorSchema).min(1),
  network: z.object({
    assetHosts: z.array(z.string()),
    readOnlyPosts: z.array(z.string()),
  }),
  access: z.object({
    loginPaths: z.array(z.string()),
    denyTexts: z.array(z.string().min(1)),
  }),
  execution: z.object({
    concurrency: z.number().int().positive(),
    navigationTimeoutMs: z.number().int().positive(),
    settleMs: z.number().int().nonnegative(),
  }),
  report: z.object({
    language: z.enum(['id', 'en']),
    maskSelectors: z.array(z.string()),
  }),
}).strict();  // Reject unknown fields

const routeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  path: z.string().regex(/^\//, 'Must start with /'),
  kind: z.enum(['list', 'object', 'action', 'public']),
  owner: z.string().optional(),
  source: z.enum(['manual', 'laravel', 'nextjs', 'inferred']),
  evidence: z.object({
    marker: z.string().optional(),
    canary: z.string().optional(),
  }).refine(
    (ev) => ev.marker || ev.canary,
    { message: 'Protected route requires marker or canary' }
  ),
  expect: z.record(z.string(), z.enum(['allow', 'deny'])),
}).strict();

export const policySchema = z.object({
  version: z.literal(1),
  routes: z.array(routeSchema),
}).strict();

export type Config = z.infer<typeof configSchema>;
export type Policy = z.infer<typeof policySchema>;
export type Route = z.infer<typeof routeSchema>;
export type Actor = z.infer<typeof actorSchema>;
```

#### Policy Approval

```typescript
// src/config/approval.ts
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import readline from 'node:readline/promises';

interface ApprovalRecord {
  policyHash: string;
  timestamp: string;
  cellCount: number;
}

/**
 * Compute deterministic hash of policy
 * Includes: routes, expectations, evidence, actors, roles, target
 */
export function computePolicyHash(
  policy: Policy,
  actors: Actor[],
  targetOrigin: string
): string {
  const normalized = {
    target: targetOrigin,
    actors: actors.map(a => ({ id: a.id, role: a.role })).sort((a, b) => a.id.localeCompare(b.id)),
    routes: policy.routes.map(r => ({
      id: r.id,
      path: r.path,
      evidence: r.evidence,
      expect: Object.entries(r.expect).sort(([a], [b]) => a.localeCompare(b)),
    })).sort((a, b) => a.id.localeCompare(b.id)),
  };
  
  const canonical = JSON.stringify(normalized);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * Interactive TTY approval
 * Rejects if not TTY
 */
export async function approvePolicy(
  policy: Policy,
  actors: Actor[],
  targetOrigin: string
): Promise<ApprovalRecord> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Approval requires interactive terminal');
  }
  
  const hash = computePolicyHash(policy, actors, targetOrigin);
  const cellCount = policy.routes.length * actors.length;
  
  console.log('\n=== POLICY APPROVAL ===');
  console.log(`Target: ${targetOrigin}`);
  console.log(`Routes: ${policy.routes.length}`);
  console.log(`Actors: ${actors.length}`);
  console.log(`Total cells: ${cellCount}`);
  console.log(`Policy hash: ${hash}\n`);
  
  // Show summary of expectations
  const summary = {
    allow: 0,
    deny: 0,
  };
  
  for (const route of policy.routes) {
    for (const expectation of Object.values(route.expect)) {
      summary[expectation]++;
    }
  }
  
  console.log(`Expected access: ${summary.allow} allow, ${summary.deny} deny\n`);
  
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  
  const answer = await rl.question('Approve this policy? (yes/no): ');
  rl.close();
  
  if (answer.toLowerCase() !== 'yes') {
    throw new Error('Policy not approved');
  }
  
  const record: ApprovalRecord = {
    policyHash: hash,
    timestamp: new Date().toISOString(),
    cellCount,
  };
  
  await fs.mkdir('.roleproof', { recursive: true, mode: 0o700 });
  await fs.writeFile(
    '.roleproof/approval.json',
    JSON.stringify(record, null, 2),
    { mode: 0o600 }
  );
  
  console.log('\n✓ Policy approved\n');
  return record;
}

/**
 * Load approval record
 * Returns null if not found or invalid
 */
export async function loadApproval(): Promise<ApprovalRecord | null> {
  try {
    const content = await fs.readFile('.roleproof/approval.json', 'utf8');
    return JSON.parse(content);
  } catch {
    return null;
  }
}

/**
 * Check if current policy matches approved hash
 */
export function isPolicyApproved(
  currentHash: string,
  approval: ApprovalRecord | null
): boolean {
  if (!approval) return false;
  return approval.policyHash === currentHash;
}
```

### 3. Test Engine (`src/engine/`)

#### Verdict Engine (Pure Function)

```typescript
// src/engine/verdict.ts

export type Verdict = 'ALLOW' | 'DENY' | 'INCONCLUSIVE' | 'ERROR';
export type Outcome = 'OK' | 'LEAK' | 'BLOCKED' | 'REVIEW' | 'NOT_TESTED';

export interface VerdictResult {
  verdict: Verdict;
  outcome: Outcome;
  reasonCode: string;
  evidenceChannel: 'dom' | 'network' | 'none';
}

/**
 * Pure verdict computation
 * No side effects, no browser, no file I/O, no LLM
 * 
 * Rules from PRD section 7.2 (table priority order)
 */
export function computeVerdict(
  observation: Observation,
  route: Route,
  expected: 'allow' | 'deny'
): VerdictResult {
  // Rule 1: Session invalid
  if (!observation.sessionValid) {
    return {
      verdict: 'INCONCLUSIVE',
      outcome: 'REVIEW',
      reasonCode: 'SESSION_INVALID',
      evidenceChannel: 'none',
    };
  }
  
  // Rule 2: Canary exposed (strongest evidence)
  if (observation.canaryInDom || observation.canaryInNetwork) {
    const verdict = 'ALLOW';
    const outcome = expected === 'allow' ? 'OK' : 'LEAK';
    return {
      verdict,
      outcome,
      reasonCode: 'CANARY_EXPOSED',
      evidenceChannel: observation.canaryInDom ? 'dom' : 'network',
    };
  }
  
  // Rule 3: Target error
  if (
    observation.errorMessage ||
    observation.documentStatus === null ||
    (observation.documentStatus >= 500 && observation.documentStatus < 600)
  ) {
    return {
      verdict: 'ERROR',
      outcome: 'REVIEW',
      reasonCode: 'TARGET_ERROR',
      evidenceChannel: 'none',
    };
  }
  
  // Rule 4: Incomplete body inspection with canary expected
  if (
    observation.bodyInspection === 'incomplete' &&
    route.evidence.canary
  ) {
    return {
      verdict: 'INCONCLUSIVE',
      outcome: 'REVIEW',
      reasonCode: 'BODY_INCOMPLETE',
      evidenceChannel: 'none',
    };
  }
  
  // Rule 5: Critical request blocked by guard
  const criticalBlocked = observation.blockedRequests.some(r => r.critical);
  if (criticalBlocked && !observation.markerVisible) {
    return {
      verdict: 'INCONCLUSIVE',
      outcome: 'REVIEW',
      reasonCode: 'GUARD_BLOCKED',
      evidenceChannel: 'none',
    };
  }
  
  // Rule 6: HTTP denied
  if (
    observation.documentStatus === 401 ||
    observation.documentStatus === 403
  ) {
    const verdict = 'DENY';
    const outcome = expected === 'deny' ? 'OK' : 'BLOCKED';
    return {
      verdict,
      outcome,
      reasonCode: 'HTTP_DENIED',
      evidenceChannel: 'none',
    };
  }
  
  // Rule 7: Login redirect
  if (
    observation.finalUrl &&
    isLoginPath(observation.finalUrl, observation.config)
  ) {
    const verdict = 'DENY';
    const outcome = expected === 'deny' ? 'OK' : 'BLOCKED';
    return {
      verdict,
      outcome,
      reasonCode: 'LOGIN_REDIRECT',
      evidenceChannel: 'none',
    };
  }
  
  // Rule 8: Marker conflict
  if (observation.markerVisible && observation.denyTextVisible) {
    return {
      verdict: 'INCONCLUSIVE',
      outcome: 'REVIEW',
      reasonCode: 'MARKER_CONFLICT',
      evidenceChannel: 'none',
    };
  }
  
  // Rule 9: Deny text visible
  if (observation.denyTextVisible) {
    const verdict = 'DENY';
    const outcome = expected === 'deny' ? 'OK' : 'BLOCKED';
    return {
      verdict,
      outcome,
      reasonCode: 'DENY_TEXT',
      evidenceChannel: 'dom',
    };
  }
  
  // Rule 10: Not found
  if (observation.documentStatus === 404) {
    return {
      verdict: 'INCONCLUSIVE',
      outcome: 'REVIEW',
      reasonCode: 'NOT_FOUND',
      evidenceChannel: 'none',
    };
  }
  
  // Rule 11: Marker visible without canary requirement
  if (
    observation.documentStatus >= 200 &&
    observation.documentStatus < 300 &&
    observation.markerVisible &&
    !route.evidence.canary
  ) {
    const verdict = 'ALLOW';
    const outcome = expected === 'allow' ? 'OK' : 'LEAK';
    return {
      verdict,
      outcome,
      reasonCode: 'MARKER_VISIBLE',
      evidenceChannel: 'dom',
    };
  }
  
  // Rule 12: Marker visible but canary missing
  if (
    observation.documentStatus >= 200 &&
    observation.documentStatus < 300 &&
    observation.markerVisible &&
    route.evidence.canary &&
    !observation.canaryInDom &&
    !observation.canaryInNetwork
  ) {
    return {
      verdict: 'INCONCLUSIVE',
      outcome: 'REVIEW',
      reasonCode: 'CANARY_MISSING',
      evidenceChannel: 'none',
    };
  }
  
  // Rule 13: No evidence
  return {
    verdict: 'INCONCLUSIVE',
    outcome: 'REVIEW',
    reasonCode: 'NO_EVIDENCE',
    evidenceChannel: 'none',
  };
}

/**
 * Positive control check
 * Every route must have at least one actor with ALLOW verdict
 */
export function applyPositiveControl(
  cells: RunCell[],
  routes: Route[]
): RunCell[] {
  const routeHasAllow = new Map<string, boolean>();
  
  // First pass: check which routes have at least one ALLOW
  for (const cell of cells) {
    if (cell.verdict === 'ALLOW') {
      routeHasAllow.set(cell.routeId, true);
    }
  }
  
  // Second pass: mark DENY cells as REVIEW if route has no ALLOW
  return cells.map(cell => {
    if (
      cell.verdict === 'DENY' &&
      cell.expected === 'deny' &&
      !routeHasAllow.get(cell.routeId)
    ) {
      return {
        ...cell,
        outcome: 'REVIEW',
        reasonCode: `${cell.reasonCode}+BASELINE_UNPROVEN`,
      };
    }
    return cell;
  });
}

function isLoginPath(url: string, config: Config): boolean {
  try {
    const parsed = new URL(url);
    return config.access.loginPaths.some(p => parsed.pathname === p);
  } catch {
    return false;
  }
}
```

#### Browser Runner

```typescript
// src/engine/runner.ts
import { chromium, Browser, BrowserContext, Page } from 'playwright';
import { Config, Policy, Actor, Route } from '../config/types.js';
import { RunFile, RunCell } from '../shared/types.js';
import { setupGuard } from './guard.js';
import { login, verifyIdentity } from './session.js';
import { collectObservation } from './observer.js';
import { computeVerdict, applyPositiveControl } from './verdict.js';
import { captureScreenshot } from './screenshot.js';

export class TestRunner {
  private browser: Browser | null = null;
  private contexts: Map<string, BrowserContext> = new Map();
  
  async start(
    config: Config,
    policy: Policy,
    options: {
      runId: string;
      policyHash: string;
      policyStatus: 'approved' | 'preliminary';
      onProgress?: (cell: RunCell) => void;
      signal?: AbortSignal;
    }
  ): Promise<RunFile> {
    const run: RunFile = {
      schemaVersion: 1,
      runId: options.runId,
      toolVersion: process.env.npm_package_version || '1.0.0',
      state: 'running',
      policyStatus: options.policyStatus,
      policyHash: options.policyHash,
      targetOrigin: new URL(config.target.baseUrl).origin,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      git: await getGitInfo(),
      actors: config.actors.map(a => ({ id: a.id, role: a.role })),
      cells: [],
      limitations: [],
    };
    
    try {
      this.browser = await chromium.launch({
        headless: true,
        args: ['--disable-dev-shm-usage'],
      });
      
      // Run actors in parallel (up to concurrency limit)
      const actorBatches = chunk(config.actors, config.execution.concurrency);
      
      for (const batch of actorBatches) {
        await Promise.all(
          batch.map(actor => this.runActor(actor, config, policy, run, options))
        );
        
        if (options.signal?.aborted) {
          run.state = 'cancelled';
          break;
        }
      }
      
      // Apply positive control check
      run.cells = applyPositiveControl(run.cells, policy.routes);
      
      if (run.state === 'running') {
        run.state = 'completed';
      }
      
      run.finishedAt = new Date().toISOString();
      
    } catch (error) {
      run.state = 'failed';
      run.finishedAt = new Date().toISOString();
      throw error;
    } finally {
      await this.cleanup();
    }
    
    return run;
  }
  
  private async runActor(
    actor: Actor,
    config: Config,
    policy: Policy,
    run: RunFile,
    options: {
      onProgress?: (cell: RunCell) => void;
      signal?: AbortSignal;
    }
  ): Promise<void> {
    // Create isolated context for this actor
    const context = await this.browser!.createContext({
      viewport: { width: 1440, height: 900 },
      userAgent: 'RoleProof/1.0 (Access Control Testing)',
      bypassCSP: false,
      javaScriptEnabled: true,
      acceptDownloads: false,
    });
    
    this.contexts.set(actor.id, context);
    
    // Setup network guard
    await setupGuard(context, config);
    
    const page = await context.newPage();
    
    try {
      // Login if needed
      if (actor.auth === 'form') {
        await login(page, actor, config);
      }
      
      // Verify identity before testing
      const identityValid = await verifyIdentity(page, actor, config);
      if (!identityValid) {
        run.limitations.push(`Actor ${actor.id} identity verification failed before testing`);
      }
      
      // Test each route sequentially for this actor
      for (const route of policy.routes) {
        if (options.signal?.aborted) break;
        
        const cell = await this.testCell(
          page,
          actor,
          route,
          config,
          identityValid,
          run.runId
        );
        
        run.cells.push(cell);
        options.onProgress?.(cell);
        
        // Settle time between requests
        if (config.execution.settleMs > 0) {
          await new Promise(r => setTimeout(r, config.execution.settleMs));
        }
      }
      
      // Verify identity after testing
      const identityStillValid = await verifyIdentity(page, actor, config);
      if (!identityStillValid) {
        run.limitations.push(`Actor ${actor.id} identity verification failed after testing`);
      }
      
    } finally {
      await context.close();
      this.contexts.delete(actor.id);
    }
  }
  
  private async testCell(
    page: Page,
    actor: Actor,
    route: Route,
    config: Config,
    sessionValid: boolean,
    runId: string
  ): Promise<RunCell> {
    const startTime = Date.now();
    const expected = route.expect[actor.id];
    
    if (!expected) {
      return {
        routeId: route.id,
        actorId: actor.id,
        expected: 'deny',  // Safe default
        verdict: null,
        outcome: 'NOT_TESTED',
        reasonCode: 'MISSING_EXPECTATION',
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
    
    try {
      // Navigate to route
      const targetUrl = new URL(route.path, config.target.baseUrl).href;
      
      await page.goto(targetUrl, {
        timeout: config.execution.navigationTimeoutMs,
        waitUntil: 'networkidle',
      });
      
      // Collect observation
      const observation = await collectObservation(
        page,
        route,
        config,
        sessionValid
      );
      
      // Compute verdict (pure function)
      const { verdict, outcome, reasonCode, evidenceChannel } = computeVerdict(
        observation,
        route,
        expected
      );
      
      // Capture screenshot with masking
      const screenshot = await captureScreenshot(
        page,
        config.report.maskSelectors,
        runId,
        `${actor.id}_${route.id}`
      );
      
      return {
        routeId: route.id,
        actorId: actor.id,
        expected,
        verdict,
        outcome,
        reasonCode,
        httpStatus: observation.documentStatus,
        finalPath: observation.finalUrl ? new URL(observation.finalUrl).pathname : null,
        redirectChain: observation.redirectChain,
        evidenceChannel,
        markerVisible: observation.markerVisible,
        denyTextVisible: observation.denyTextVisible,
        canaryInDom: observation.canaryInDom,
        canaryInNetwork: observation.canaryInNetwork,
        bodyInspection: observation.bodyInspection,
        blockedRequests: observation.blockedRequests.length,
        errorMessage: observation.errorMessage,
        durationMs: Date.now() - startTime,
        screenshot,
        timestamp: new Date().toISOString(),
      };
      
    } catch (error) {
      return {
        routeId: route.id,
        actorId: actor.id,
        expected,
        verdict: 'ERROR',
        outcome: 'REVIEW',
        reasonCode: 'NAVIGATION_FAILED',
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
        errorMessage: String(error),
        durationMs: Date.now() - startTime,
        screenshot: null,
        timestamp: new Date().toISOString(),
      };
    }
  }
  
  private async cleanup(): Promise<void> {
    for (const context of this.contexts.values()) {
      await context.close().catch(() => {});
    }
    this.contexts.clear();
    
    if (this.browser) {
      await this.browser.close().catch(() => {});
      this.browser = null;
    }
  }
}

function chunk<T>(array: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
}

async function getGitInfo(): Promise<{ commit: string | null; dirty: boolean | null }> {
  try {
    const { execSync } = await import('node:child_process');
    const commit = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
    const status = execSync('git status --porcelain', { encoding: 'utf8' });
    return { commit, dirty: status.length > 0 };
  } catch {
    return { commit: null, dirty: null };
  }
}
```

#### Network Guard

```typescript
// src/engine/guard.ts
import { BrowserContext, Route as PlaywrightRoute } from 'playwright';
import { Config } from '../config/types.js';
import dns from 'node:dns/promises';

interface GuardRule {
  allowedOrigins: Set<string>;
  allowedAssetHosts: Set<string>;
  readOnlyPosts: Set<string>;
  riskyPaths: RegExp;
}

const RISKY_PATH_PATTERNS = [
  /\/logout/i,
  /\/signout/i,
  /\/delete/i,
  /\/destroy/i,
  /\/remove/i,
  /\/pay/i,
  /\/checkout/i,
  /\/impersonate/i,
  /\/sync/i,
  /\/cron/i,
  /\/reset/i,
  /\/seed/i,
  /\/migrate/i,
];

export async function setupGuard(
  context: BrowserContext,
  config: Config
): Promise<void> {
  const rule = await buildGuardRule(config);
  
  await context.route('**/*', async (route: PlaywrightRoute) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const resourceType = request.resourceType();
    
    // 1. Block non-loopback hosts
    if (!await isLoopback(url.hostname)) {
      await route.abort('addressunreachable');
      return;
    }
    
    // 2. Block downloads
    if (resourceType === 'fetch' && request.headers()['content-disposition']) {
      await route.abort('blockedbyclient');
      return;
    }
    
    // 3. Block WebSocket
    if (resourceType === 'websocket') {
      await route.abort('blockedbyclient');
      return;
    }
    
    // 4. Block service worker registration
    if (url.pathname.includes('service-worker') || url.pathname.endsWith('.sw.js')) {
      await route.abort('blockedbyclient');
      return;
    }
    
    // 5. Allow GET, HEAD, OPTIONS for target origin
    if (rule.allowedOrigins.has(url.origin)) {
      if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        await route.continue();
        return;
      }
      
      // 6. Allow POST only to login paths during login phase
      // (This is controlled by session.ts, here we block by default)
      if (method === 'POST') {
        // Check if this POST is in readOnlyPosts whitelist
        if (rule.readOnlyPosts.has(url.pathname)) {
          await route.continue();
          return;
        }
        await route.abort('blockedbyclient');
        return;
      }
      
      // Block all other methods
      await route.abort('blockedbyclient');
      return;
    }
    
    // 7. Allow GET for asset hosts (CSS, fonts, images only)
    if (
      rule.allowedAssetHosts.has(url.hostname) &&
      method === 'GET' &&
      ['stylesheet', 'font', 'image'].includes(resourceType)
    ) {
      // Strip cookies and auth headers
      const headers = { ...request.headers() };
      delete headers['cookie'];
      delete headers['authorization'];
      
      await route.continue({ headers });
      return;
    }
    
    // Block everything else
    await route.abort('blockedbyclient');
  });
}

async function buildGuardRule(config: Config): Promise<GuardRule> {
  const targetOrigin = new URL(config.target.baseUrl).origin;
  
  return {
    allowedOrigins: new Set([targetOrigin]),
    allowedAssetHosts: new Set(config.network.assetHosts),
    readOnlyPosts: new Set(config.network.readOnlyPosts),
    riskyPaths: new RegExp(RISKY_PATH_PATTERNS.map(p => p.source).join('|')),
  };
}

/**
 * Verify hostname resolves to loopback address
 */
async function isLoopback(hostname: string): Promise<boolean> {
  const loopbackNames = ['localhost', '127.0.0.1', '[::1]'];
  
  // Direct match
  if (loopbackNames.includes(hostname.toLowerCase())) {
    return true;
  }
  
  // .localhost and .test domains
  if (hostname.endsWith('.localhost') || hostname.endsWith('.test')) {
    return true;
  }
  
  // DNS resolution check
  try {
    const addresses = await dns.resolve4(hostname);
    return addresses.every(addr => addr.startsWith('127.'));
  } catch {
    // If resolve4 fails, try resolve6
    try {
      const addresses = await dns.resolve6(hostname);
      return addresses.every(addr => addr === '::1');
    } catch {
      return false;
    }
  }
}
```

### 4. Report Layer (`src/report/`)

#### DOCX Generator (Indonesian)

```typescript
// src/report/docx-id.ts
import { Document, Packer, Paragraph, Table, TableRow, TableCell, 
         TextRun, AlignmentType, HeadingLevel, ImageRun } from 'docx';
import fs from 'node:fs/promises';
import { RunFile, RunCell } from '../shared/types.js';
import { Config } from '../config/types.js';

export async function generateDOCXIndonesian(
  run: RunFile,
  config: Config,
  outputPath: string
): Promise<void> {
  const doc = new Document({
    sections: [{
      properties: {
        page: {
          margin: {
            top: 1134,    // 2 cm
            right: 1134,
            bottom: 1134,
            left: 1134,
          },
        },
      },
      children: [
        // 1. Cover
        ...buildCover(run, config),
        
        // 2. Summary
        ...buildSummary(run),
        
        // 3. Environment
        ...buildEnvironment(run, config),
        
        // 4. Access Matrix
        ...buildMatrix(run),
        
        // 5. Black Box Testing Table
        ...buildBlackBoxTable(run),
        
        // 6. Findings Detail
        ...await buildFindingsDetail(run),
        
        // 7. Not Tested List
        ...buildNotTestedList(run),
        
        // 8. Appendix
        ...buildAppendix(run),
      ],
    }],
  });
  
  const buffer = await Packer.toBuffer(doc);
  await fs.writeFile(outputPath, buffer);
}

function buildCover(run: RunFile, config: Config): Paragraph[] {
  const preliminary = run.policyStatus === 'preliminary' ? ' [PRELIMINARY]' : '';
  
  return [
    new Paragraph({
      text: `LAPORAN PENGUJIAN HAK AKSES${preliminary}`,
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.CENTER,
      spacing: { after: 400 },
    }),
    new Paragraph({
      text: config.product,
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      spacing: { after: 400 },
    }),
    new Paragraph({
      text: `Target: ${run.targetOrigin}`,
      alignment: AlignmentType.CENTER,
    }),
    new Paragraph({
      text: `Waktu: ${formatTimestamp(run.startedAt)}`,
      alignment: AlignmentType.CENTER,
    }),
    new Paragraph({
      text: `Run ID: ${run.runId}`,
      alignment: AlignmentType.CENTER,
      spacing: { after: 400 },
    }),
    ...(run.git.commit ? [
      new Paragraph({
        text: `Commit: ${run.git.commit.substring(0, 8)}${run.git.dirty ? ' (modified)' : ''}`,
        alignment: AlignmentType.CENTER,
      }),
    ] : []),
    new Paragraph({
      text: '\n',
      spacing: { after: 800 },
    }),
    new Paragraph({
      text: 'DISCLAIMER',
      heading: HeadingLevel.HEADING_2,
      alignment: AlignmentType.CENTER,
    }),
    new Paragraph({
      text: 'Hasil ini hanya berlaku untuk halaman, akun, data, dan waktu yang tercantum. ' +
            'Hasil ini bukan jaminan bahwa aplikasi bebas celah.',
      alignment: AlignmentType.JUSTIFIED,
      spacing: { after: 400 },
    }),
  ];
}

function buildSummary(run: RunFile): Paragraph[] {
  const counts = {
    total: run.cells.length,
    ok: 0,
    leak: 0,
    blocked: 0,
    review: 0,
    notTested: 0,
  };
  
  for (const cell of run.cells) {
    if (cell.outcome === 'OK') counts.ok++;
    else if (cell.outcome === 'LEAK') counts.leak++;
    else if (cell.outcome === 'BLOCKED') counts.blocked++;
    else if (cell.outcome === 'REVIEW') counts.review++;
    else if (cell.outcome === 'NOT_TESTED') counts.notTested++;
  }
  
  return [
    new Paragraph({
      text: 'RINGKASAN',
      heading: HeadingLevel.HEADING_1,
      pageBreakBefore: true,
    }),
    new Paragraph({
      text: `Total skenario: ${counts.total}`,
    }),
    new Paragraph({
      text: `✓ Sesuai harapan: ${counts.ok}`,
      style: counts.ok > 0 ? 'success' : undefined,
    }),
    new Paragraph({
      text: `✗ Kebocoran akses (LEAK): ${counts.leak}`,
      style: counts.leak > 0 ? 'error' : undefined,
    }),
    new Paragraph({
      text: `✗ Akses terblokir (BLOCKED): ${counts.blocked}`,
      style: counts.blocked > 0 ? 'warning' : undefined,
    }),
    new Paragraph({
      text: `? Perlu ditinjau (REVIEW): ${counts.review}`,
    }),
    new Paragraph({
      text: `− Tidak diuji (NOT_TESTED): ${counts.notTested}`,
    }),
  ];
}

// ... rest of DOCX generation functions ...
// (buildEnvironment, buildMatrix, buildBlackBoxTable, buildFindingsDetail, etc.)
```

## Components and Interfaces

RoleProof terdiri dari komponen-komponen utama dengan interface yang terdefinisi dengan jelas:

### Component Interfaces

### Session Management

```typescript
// src/engine/session.ts

/**
 * Perform login for actor
 * Only allows POST during login phase
 */
export async function login(
  page: Page,
  actor: Actor,
  config: Config
): Promise<void>;

/**
 * Verify actor identity
 * Returns false if identity text not found
 */
export async function verifyIdentity(
  page: Page,
  actor: Actor,
  config: Config
): Promise<boolean>;
```

### Observation Collection

```typescript
// src/engine/observer.ts

/**
 * Collect all observation data from page
 * Includes DOM inspection and network response analysis
 */
export async function collectObservation(
  page: Page,
  route: Route,
  config: Config,
  sessionValid: boolean
): Promise<Observation>;

/**
 * Search for canary in network responses
 * Limits to 2MB per response
 */
export async function scanNetworkForCanary(
  responses: Response[],
  canary: string
): Promise<boolean>;
```

### Discovery Adapters

```typescript
// src/discovery/laravel.ts

/**
 * Discover routes from Laravel application
 * Runs: php artisan route:list --json
 */
export async function discoverLaravel(
  projectRoot: string
): Promise<Route[]>;

// src/discovery/nextjs.ts

/**
 * Discover routes from Next.js App Router
 * Scans: app/**/page.* and src/app/**/page.*
 */
export async function discoverNextJS(
  projectRoot: string
): Promise<Route[]>;
```

### MCP Tools

```typescript
// src/mcp/tools/run.ts

export interface RunToolInput {
  live?: boolean;
  onlyFailed?: boolean;
  fromRunId?: string;
}

export interface RunToolOutput {
  runId: string;
  state: 'running' | 'completed' | 'cancelled' | 'failed';
  cellsCompleted: number;
  cellsTotal: number;
}

/**
 * Start test run (async)
 * Returns immediately with runId
 * Use get-run tool to check progress
 */
export async function runTool(input: RunToolInput): Promise<RunToolOutput>;
```

## Error Handling

### Error Types

```typescript
// src/shared/errors.ts

export class ValidationError extends Error {
  constructor(
    message: string,
    public readonly field?: string,
    public readonly value?: unknown
  ) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class SecurityError extends Error {
  constructor(
    message: string,
    public readonly rule: string,
    public readonly target?: string
  ) {
    super(message);
    this.name = 'SecurityError';
  }
}

export class ConfigError extends Error {
  constructor(
    message: string,
    public readonly file?: string
  ) {
    super(message);
    this.name = 'ConfigError';
  }
}
```

## Testing Strategy

### Unit Tests

**Coverage:** `engine/verdict.ts`, `config/approval.ts`, `shared/redact.ts`

```typescript
// tests/unit/verdict.test.ts
describe('Verdict Engine', () => {
  describe('Rule 1: Session Invalid', () => {
    it('returns INCONCLUSIVE when session invalid', () => {
      const observation = {
        sessionValid: false,
        // ... other fields
      };
      const result = computeVerdict(observation, route, 'allow');
      expect(result.verdict).toBe('INCONCLUSIVE');
      expect(result.reasonCode).toBe('SESSION_INVALID');
    });
  });
  
  describe('Rule 2: Canary Exposed', () => {
    it('returns ALLOW when canary in DOM', () => {
      const observation = {
        sessionValid: true,
        canaryInDom: true,
        canaryInNetwork: false,
        // ...
      };
      const result = computeVerdict(observation, route, 'allow');
      expect(result.verdict).toBe('ALLOW');
      expect(result.outcome).toBe('OK');
    });
    
    it('returns LEAK when canary in network but expected deny', () => {
      const observation = {
        sessionValid: true,
        canaryInDom: false,
        canaryInNetwork: true,
        // ...
      };
      const result = computeVerdict(observation, route, 'deny');
      expect(result.verdict).toBe('ALLOW');
      expect(result.outcome).toBe('LEAK');
      expect(result.evidenceChannel).toBe('network');
    });
  });
  
  // ... test all 13 rules from PRD section 7.2
});

describe('Positive Control', () => {
  it('marks DENY as REVIEW when route has no ALLOW', () => {
    const cells = [
      { routeId: 'r1', verdict: 'DENY', expected: 'deny', outcome: 'OK' },
      { routeId: 'r1', verdict: 'DENY', expected: 'deny', outcome: 'OK' },
    ];
    const result = applyPositiveControl(cells, routes);
    expect(result[0].outcome).toBe('REVIEW');
    expect(result[0].reasonCode).toContain('BASELINE_UNPROVEN');
  });
});
```

### Golden Tests

**Coverage:** Demo app with exact expected results

```typescript
// tests/golden/vulnerable.test.ts
describe('Golden Matrix - Vulnerable', () => {
  it('produces exact 42/7/1/0 result', async () => {
    const run = await runDemo({ mode: 'vulnerable' });
    
    const counts = countOutcomes(run.cells);
    expect(counts).toEqual({
      ok: 42,
      leak: 7,
      blocked: 1,
      review: 0,
      notTested: 0,
    });
    
    // Verify specific bugs
    expectLeak(run, 'rapor-siswa-a', 'siswa_b', 'CANARY_EXPOSED');
    expectLeak(run, 'keuangan-gaji', 'siswa_a', 'CANARY_EXPOSED', 'network');
    expectLeak(run, 'admin-users', 'guru', 'MARKER_VISIBLE');
    expectBlocked(run, 'admin-laporan', 'guru', 'HTTP_DENIED');
  });
});
```

### Security Tests

**Coverage:** All S01-S12 from PRD section 10

```typescript
// tests/security/S01-external-target.test.ts
describe('S01: External Target', () => {
  it('rejects https://example.com', async () => {
    const config = {
      target: { baseUrl: 'https://example.com' },
      // ...
    };
    
    await expect(validateConfig(config))
      .rejects
      .toThrow('Target must be loopback');
  });
});

// tests/security/S06-secret-leak.test.ts
describe('S06: Secret Leak', () => {
  it('never logs sentinel password', async () => {
    const sentinel = 'SECRET_SENTINEL_XYZ123';
    const actor = {
      passwordEnv: 'TEST_PASSWORD',
      // ...
    };
    process.env.TEST_PASSWORD = sentinel;
    
    const run = await runTests(config, policy);
    const allOutput = JSON.stringify(run);
    
    expect(allOutput).not.toContain(sentinel);
  });
});
```

## Correctness Properties

**Note:** RoleProof adalah tool untuk mendeteksi kebocoran akses, bukan sistem yang memerlukan correctness properties formal dalam arti traditional property-based testing. Namun, berikut adalah invariants dan contracts yang harus dijaga:

**Core Invariants**

### Property 1: Deterministic Verdict
- **Statement:** Untuk observation, route, dan expectation yang sama, `computeVerdict()` selalu menghasilkan verdict yang sama
- **Validates: Requirements 7** - Aturan Verdict
- **Test Strategy:** Unit tests dengan fixtures tetap

### Property 2: Policy Hash Stability
- **Statement:** Policy yang tidak berubah harus menghasilkan hash yang sama, terlepas dari urutan field dalam YAML
- **Validates: Requirements 6** - Konfigurasi
- **Test Strategy:** Hash normalization tests dengan berbagai urutan

### Property 3: Loopback Enforcement
- **Statement:** Setiap target URL yang lolos validasi harus resolve ke alamat loopback
- **Validates: Requirements 10** - Keamanan dan Privasi
- **Test Strategy:** DNS resolution tests (S01-S03)

### Property 4: Session Isolation
- **Statement:** Browser context actor A tidak boleh berbagi cookies atau session dengan actor B
- **Validates: Requirements 5.20** - Isolasi actor (F20)
- **Test Strategy:** Integration tests dengan parallel actors

### Property 5: Positive Control
- **Statement:** Jika semua actors di suatu route menghasilkan verdict DENY, maka outcomes harus menjadi REVIEW (bukan OK)
- **Validates: Requirements 7.2** - Kontrol Positif
- **Test Strategy:** Unit tests dan golden tests

### Property 6: Secret Redaction
- **Statement:** Untuk setiap secret S yang diinput, S tidak boleh muncul di output logs, screenshots, atau reports
- **Validates: Requirements 10** - Rahasia dan Bukti
- **Test Strategy:** Sentinel-based leak detection (S06)

### Property 7: Canary Supremacy
- **Statement:** Jika canary ditemukan (di DOM atau network), verdict harus ALLOW terlepas dari marker atau deny text
- **Validates: Requirements 7.2** - Aturan 2
- **Test Strategy:** Unit tests dengan berbagai kombinasi evidence

### Property 8: Preliminary Labeling
- **Statement:** Jika policy belum approved, semua hasil harus berlabel PRELIMINARY
- **Validates: Requirements 7.3** - Catatan Status PRELIMINARY
- **Test Strategy:** Integration tests tanpa approval

**Metamorphic Relations**

**Relation 1: Expectation Flip**
- Jika verdict sama tetapi expectation dibalik (allow↔deny), maka outcome harus berubah:
  - (ALLOW, allow, OK) → (ALLOW, deny, LEAK)
  - (DENY, deny, OK) → (DENY, allow, BLOCKED)

**Relation 2: Evidence Addition**
- Menambahkan canary ke route yang sebelumnya hanya pakai marker seharusnya tidak mengubah verdict ALLOW menjadi verdict lain (hanya bisa mengubah INCONCLUSIVE menjadi verdict definitif)

**Error Handling Properties**

### Property 9: Graceful Degradation
- **Statement:** Target error (5xx, timeout) harus menghasilkan verdict ERROR dan outcome REVIEW, bukan OK atau FAIL
- **Validates: Requirements 7.2** - Aturan 3
- **Test Strategy:** Mock server dengan various error responses

### Property 10: Cancellation Safety
- **Statement:** Cancelled run harus menutup semua browser contexts dan menyimpan run dengan status 'cancelled'
- **Validates: Requirements 5.26** - Pembatalan (F26)
- **Test Strategy:** Integration tests dengan SIGINT

## Testing Rationale

### Why Not Traditional Property-Based Testing?

Property-based testing (dengan generators dan 100+ iterations) tidak sesuai untuk RoleProof karena:

1. **Domain Constraints:** Test inputs harus berupa web applications yang berjalan, bukan generated data
2. **Deterministic by Design:** Verdict engine adalah pure function dengan lookup table, bukan algoritma kompleks
3. **External Dependencies:** Browser automation tidak cocok untuk fast property checks
4. **Golden Reference:** Kami memiliki golden matrix yang exact untuk validation

Sebagai gantinya, kami menggunakan:
- **Example-based tests** dengan coverage 100% untuk verdict rules
- **Golden tests** dengan hasil exact yang diharapkan
- **Security tests** dengan scenarios konkret (S01-S12)
- **Invariant checks** di integration tests

## Performance Considerations

### Target Performance

- Demo (50 cells): < 60 seconds on Andy's laptop
- Measurement: 3 runs, record median
- Document: Machine spec, median time, result status

### Optimization Strategies

1. **Parallel Actor Execution**: Run up to `concurrency` actors simultaneously
2. **Sequential Routes per Actor**: Prevents cookie/session conflicts
3. **Network Idle Wait**: Balance between reliability and speed
4. **Screenshot Optimization**: PNG compression level 6
5. **Body Inspection Limit**: 2MB cap per response

**Note:** Never reduce security checks to meet performance targets

## Security Architecture

### Defense Layers

1. **Loopback Enforcement**: Schema validation + DNS resolution + redirect checking
2. **Network Guard**: Request interception at browser level
3. **Method Restrictions**: GET/HEAD/OPTIONS only after login
4. **Secret Redaction**: Multiple layers (config, observation, report)
5. **Path Traversal Prevention**: Canonicalization + containment check
6. **UI Server Isolation**: localhost-only bind, random port, session token

### Trust Boundaries

```
User Input (config/policy YAML)
  ↓ [Zod validation]
Validated Config
  ↓ [Approval hash check]
Approved Policy
  ↓ [Loopback + DNS check]
Safe Target
  ↓ [Browser + Guard]
Isolated Execution
  ↓ [Redaction]
Safe Output
```

## Limitations

**Documented in every report:**

1. Hanya menguji halaman GET yang tercantum
2. Tidak menekan tombol atau menguji aksi tulis
3. Tidak menguji API endpoint yang tidak dikunjungi halaman
4. Canary hanya mendeteksi data yang dikirim dalam respons
5. Test berjalan pada waktu tertentu dengan data tertentu
6. Bukan pentest lengkap atau sertifikat keamanan

## Deployment and Distribution

### Package Structure

```json
{
  "name": "roleproof",
  "version": "1.0.0",
  "type": "module",
  "bin": {
    "roleproof": "./dist/cli/index.js"
  },
  "files": [
    "dist/",
    "demo/",
    "skills/",
    ".claude-plugin/",
    ".mcp.json"
  ],
  "scripts": {
    "build": "tsc && vite build",
    "demo": "node dist/cli/index.js demo",
    "test": "vitest",
    "test:security": "vitest --config vitest.security.config.ts",
    "test:golden": "vitest --config vitest.golden.config.ts"
  }
}
```

### Installation Methods

1. **npm (after publish):** `npx roleproof@1.0.0 demo`
2. **Local tarball:** `npm pack && npm i -g roleproof-1.0.0.tgz`
3. **Git clone:** `npm install && npm run build && npm link`

### Pre-Publish Checklist

- [ ] `npm pack --dry-run` shows no sensitive files
- [ ] Tarball contains no `.env`, `run.json`, or personal paths
- [ ] Demo works from clean install
- [ ] All P0 and P1 requirements have evidence
- [ ] README contains only tested platforms
- [ ] LICENSE is MIT

---

## Appendices

### A. Exit Code Reference

| Code | Condition |
|------|-----------|
| 0 | All cells OK + policy approved |
| 1 | LEAK or BLOCKED found + policy approved |
| 2 | REVIEW, NOT_TESTED, cancelled, or preliminary |
| 3 | Config invalid or security blocked |
| 4 | Internal RoleProof error |

### B. Reason Code Reference

| Code | Verdict | Meaning |
|------|---------|---------|
| SESSION_INVALID | INCONCLUSIVE | Actor identity check failed |
| CANARY_EXPOSED | ALLOW | Data canary found in DOM or network |
| TARGET_ERROR | ERROR | Target returned 5xx or error |
| BODY_INCOMPLETE | INCONCLUSIVE | Response too large or unreadable |
| GUARD_BLOCKED | INCONCLUSIVE | Critical request blocked by guard |
| HTTP_DENIED | DENY | 401 or 403 status |
| LOGIN_REDIRECT | DENY | Redirected to login page |
| MARKER_CONFLICT | INCONCLUSIVE | Both marker and deny text visible |
| DENY_TEXT | DENY | Deny text found on page |
| NOT_FOUND | INCONCLUSIVE | 404 status |
| MARKER_VISIBLE | ALLOW | Success marker visible (no canary) |
| CANARY_MISSING | INCONCLUSIVE | Marker visible but canary not found |
| NO_EVIDENCE | INCONCLUSIVE | No clear evidence |
| BASELINE_UNPROVEN | (suffix) | No ALLOW verdict for this route |

### C. Configuration Examples

See PRD section 6 for full examples of `roleproof.config.yaml` and `roleproof.policy.yaml`.

### D. Demo Application Spec

**KelasKu Demo:**
- 10 routes, 5 actors, 50 total cells
- Vulnerable mode: 7 intentional bugs (B1-B4 from PRD section 9)
- Fixed mode: All bugs patched
- Footer: "DEMO: celah dibuat sengaja"

**Golden Results:**
- Vulnerable: 42 OK, 7 LEAK, 1 BLOCKED, 0 REVIEW
- Fixed: 50 OK, 0 LEAK, 0 BLOCKED, 0 REVIEW

---

**End of Design Document**

This design document provides the complete technical blueprint for RoleProof v1. All implementation work should reference this document and the original PRD (`docs/PRD.md`) for detailed requirements and constraints.
