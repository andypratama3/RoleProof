import { z } from 'zod';
import { isAllowedTargetHostname } from '../shared/loopback.ts';

const absolutePath = z.string().regex(/^\//, 'Must start with /');
const envName = z
  .string()
  .regex(/^[A-Z_][A-Z0-9_]*$/, 'Must be an environment variable name (A-Z, 0-9, _)');

/** Syntactic loopback check; DNS resolution happens in assertLoopbackTarget(). */
const loopbackUrlSchema = z.url({ protocol: /^https?$/ }).refine(
  (raw) => {
    const url = new URL(raw);
    return url.username === '' && url.password === '' && isAllowedTargetHostname(url.hostname);
  },
  { error: 'Target must be a loopback address without credentials' },
);

export const actorSchema = z
  .strictObject({
    id: z.string().min(1),
    role: z.string().min(1),
    auth: z.enum(['none', 'form']),
    usernameEnv: envName.optional(),
    passwordEnv: envName.optional(),
    password: z.never({ error: 'Literal password is not allowed; use passwordEnv' }).optional(),
    identity: z
      .strictObject({
        path: absolutePath,
        text: z.string().min(1),
      })
      .optional(),
  })
  .refine((actor) => actor.auth !== 'form' || (actor.usernameEnv && actor.passwordEnv), {
    error: 'Form auth requires usernameEnv and passwordEnv',
    path: ['auth'],
  })
  .refine((actor) => actor.auth !== 'form' || actor.identity, {
    error: 'Form auth requires identity (path + text) to verify the session',
    path: ['identity'],
  });

function uniqueIds(items: readonly { id: string }[], ctx: z.RefinementCtx, key: string): void {
  const seen = new Set<string>();
  items.forEach((item, index) => {
    if (seen.has(item.id)) {
      ctx.addIssue({
        code: 'custom',
        message: `Duplicate id "${item.id}"`,
        path: [key, index, 'id'],
      });
    }
    seen.add(item.id);
  });
}

export const configSchema = z
  .strictObject({
    version: z.literal(1),
    product: z.string().min(1),
    target: z.strictObject({
      baseUrl: loopbackUrlSchema,
      stack: z.enum(['generic', 'laravel', 'nextjs', 'express']),
      environment: z.literal('local'),
    }),
    login: z.strictObject({
      path: absolutePath,
      usernameSelector: z.string().min(1),
      passwordSelector: z.string().min(1),
      submitSelector: z.string().min(1),
      timeoutMs: z.int().positive(),
    }),
    actors: z.array(actorSchema).min(1),
    network: z.strictObject({
      assetHosts: z.array(z.string().min(1)),
      readOnlyPosts: z.array(absolutePath),
    }),
    access: z.strictObject({
      loginPaths: z.array(absolutePath),
      denyTexts: z.array(z.string().min(1)),
      /** Exact paths the user confirmed safe despite looking risky (PRD 10). */
      allowRiskyPaths: z.array(absolutePath).optional(),
    }),
    execution: z.strictObject({
      concurrency: z.int().positive(),
      navigationTimeoutMs: z.int().positive(),
      /** How long a page may take to render its marker/client-side content after DOM ready. */
      markerTimeoutMs: z.int().nonnegative().optional(),
      settleMs: z.int().nonnegative(),
    }),
    report: z.strictObject({
      language: z.enum(['id', 'en']),
      maskSelectors: z.array(z.string().min(1)),
    }),
  })
  .superRefine((config, ctx) => uniqueIds(config.actors, ctx, 'actors'));

export const routeSchema = z
  .strictObject({
    id: z.string().min(1),
    name: z.string().min(1),
    path: absolutePath,
    kind: z.enum(['list', 'object', 'action', 'public']),
    owner: z.string().min(1).optional(),
    source: z.enum(['manual', 'laravel', 'nextjs', 'node', 'openapi', 'inferred']),
    evidence: z.strictObject({
      marker: z.string().min(1).optional(),
      canary: z.string().min(1).optional(),
    }),
    expect: z.record(z.string().min(1), z.enum(['allow', 'deny'])),
  })
  .refine((route) => route.kind === 'public' || route.evidence.marker || route.evidence.canary, {
    error: 'Protected route requires marker or canary',
    path: ['evidence'],
  });

export const policySchema = z
  .strictObject({
    version: z.literal(1),
    routes: z.array(routeSchema),
  })
  .superRefine((policy, ctx) => uniqueIds(policy.routes, ctx, 'routes'));

export type Config = z.infer<typeof configSchema>;
export type Policy = z.infer<typeof policySchema>;
export type Route = z.infer<typeof routeSchema>;
export type Actor = z.infer<typeof actorSchema>;
export type Expectation = Route['expect'][string];
