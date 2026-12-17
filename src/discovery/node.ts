import { readdir, readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import ts from 'typescript';
import { slugFromPath, statusFor, uniqueId, type DiscoveredRoute } from './types.ts';

/**
 * Node-side route discovery. It parses the project's own source with the TypeScript parser and
 * never executes it. Understood routers: Express (incl. mounted routers imported from other
 * files), Hono (incl. .basePath), Fastify (`route({ method, url })` and register(plugin, { prefix })),
 * Koa Router and NestJS (`@Controller` + `@Get`). Only GET registrations become routes.
 *
 * Everything is read from the project's source; no path, name or actor is predefined here.
 */

const SKIP_DIRS: Readonly<Record<string, true>> = {
  node_modules: true,
  dist: true,
  build: true,
  out: true,
  coverage: true,
  '.git': true,
  '.next': true,
  '.nuxt': true,
  '.output': true,
  '.turbo': true,
  '.cache': true,
  vendor: true,
  public: true,
  static: true,
  assets: true,
  generated: true,
  migrations: true,
  tmp: true,
  temp: true,
  test: true,
  tests: true,
  __tests__: true,
  __mocks__: true,
  e2e: true,
};

const SOURCE_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts']);
const RESOLVE_SUFFIX = [
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '/index.ts',
  '/index.tsx',
  '/index.js',
];
const ROUTER_FACTORIES = new Set([
  'Router',
  'Hono',
  'Fastify',
  'KoaRouter',
  'express',
  'koaRouter',
]);
/** Objects commonly bound to an app/router; `axios.get('/x')` and friends must be ignored. */
const ROUTER_NAME = /^(app|router|server|fastify|api|routes|route|plugin)$/i;
/** HTTP clients whose `.get(url)` is an outgoing call, never a route registration. */
const HTTP_CLIENTS = new Set([
  'axios',
  'got',
  'ky',
  'superagent',
  'request',
  'http',
  'https',
  'fetch',
]);
const MAX_FILES = 4000;

interface ImportRef {
  imported: string;
  specifier: string;
}

interface Mount {
  parent: string;
  prefix: string;
  child: string;
}

interface Routed {
  object: string;
  path: string;
  name: string | null;
}

interface FileInfo {
  /** local name -> base path declared with `.basePath()` */
  routers: Map<string, string>;
  /** local names known to be HTTP clients; `.get` on them is not a route */
  clients: Set<string>;
  routes: Routed[];
  mounts: Mount[];
  imports: Map<string, ImportRef>;
  /** exported name -> local variable name; 'default' for the default export */
  exports: Map<string, string>;
}

interface Context {
  files: Map<string, FileInfo>;
}

const stringOf = (node: ts.Node | undefined): string | null => {
  if (node === undefined) return null;
  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : null;
};

const objectName = (node: ts.Expression | undefined): string | null => {
  if (node === undefined) return null;
  if (ts.isIdentifier(node)) return node.text;
  if (ts.isPropertyAccessExpression(node)) return node.getText();
  return null;
};

/** Joins a mount prefix with a route path; null when the path is not absolute. */
function joinPath(prefix: string, path: string): string | null {
  if (!path.startsWith('/')) return null;
  const joined = `${prefix}${path}`.replace(/\/{2,}/g, '/');
  return joined.length > 1 ? joined.replace(/\/$/, '') : joined;
}

/** A prefix ready for concatenation: '/api' -> '/api/'. */
function prefixOf(base: string): string {
  return base === '' || base.endsWith('/') ? base : `${base}/`;
}

/** Root call of a fluent chain: `new Hono().basePath('/a')` -> the `new Hono()` call. */
function chainRoot(node: ts.Expression | undefined): ts.Expression | undefined {
  let current = node;
  while (
    current !== undefined &&
    ts.isCallExpression(current) &&
    ts.isPropertyAccessExpression(current.expression)
  ) {
    current = current.expression.expression;
  }
  return current;
}

function calleeName(expression: ts.Expression): string {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text;
  return '';
}

function isRouterFactory(node: ts.Expression | undefined): boolean {
  if (node === undefined) return false;
  if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
    return ROUTER_FACTORIES.has(calleeName(node.expression));
  }
  return false;
}

/** `axios.create(...)`, `got.extend(...)`, `superagent` ...: a wrapper around an HTTP client. */
function isHttpClient(node: ts.Expression | undefined): boolean {
  if (node === undefined) return false;
  if (ts.isIdentifier(node)) return HTTP_CLIENTS.has(node.text);
  if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
    const name = calleeName(node.expression);
    if (HTTP_CLIENTS.has(name)) return true;
    return (
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      HTTP_CLIENTS.has(node.expression.expression.text)
    );
  }
  return false;
}

/** Collects `.basePath('/x')` calls anywhere in a router's initializer chain, in order. */
function basePathOf(node: ts.Expression | undefined): string {
  const parts: string[] = [];
  const walk = (current: ts.Expression | undefined): void => {
    if (current === undefined) return;
    if (ts.isCallExpression(current) && ts.isPropertyAccessExpression(current.expression)) {
      if (current.expression.name.text === 'basePath') {
        const path = stringOf(current.arguments[0]);
        if (path !== null) parts.unshift(path);
      }
      walk(current.expression.expression);
    }
  };
  walk(node);
  return parts.join('').replace(/\/+$/, '');
}

function collectImports(sourceFile: ts.SourceFile, info: FileInfo): void {
  const addRequire = (name: string, value: ts.Expression | undefined): void => {
    if (value === undefined || !ts.isCallExpression(value)) return;
    if (!ts.isIdentifier(value.expression) || value.expression.text !== 'require') return;
    const specifier = stringOf(value.arguments[0]);
    if (specifier?.startsWith('.') === true)
      info.imports.set(name, { imported: 'default', specifier });
  };

  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement)) {
      const specifier = stringOf(statement.moduleSpecifier);
      if (specifier === null || !specifier.startsWith('.')) continue;
      const clause = statement.importClause;
      if (clause === undefined) continue;
      if (clause.name !== undefined)
        info.imports.set(clause.name.text, { imported: 'default', specifier });
      const bindings = clause.namedBindings;
      if (bindings !== undefined && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          info.imports.set(element.name.text, {
            imported: element.propertyName?.text ?? element.name.text,
            specifier,
          });
        }
      }
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        // `const { router } = require('./x')` and `const { router: adminRouter } = require('./x')`
        if (ts.isObjectBindingPattern(declaration.name)) {
          const specifier = requireSpecifier(declaration.initializer);
          if (specifier === null) continue;
          for (const element of declaration.name.elements) {
            if (!ts.isIdentifier(element.name)) continue;
            const imported =
              element.propertyName !== undefined && ts.isIdentifier(element.propertyName)
                ? element.propertyName.text
                : element.name.text;
            info.imports.set(element.name.text, { imported, specifier });
          }
        } else if (ts.isIdentifier(declaration.name)) {
          addRequire(declaration.name.text, declaration.initializer);
        }
      }
    }
  }
}

/** The module specifier of `require('./x')`, or null when the expression is something else. */
function requireSpecifier(value: ts.Expression | undefined): string | null {
  if (value === undefined || !ts.isCallExpression(value)) return null;
  if (!ts.isIdentifier(value.expression) || value.expression.text !== 'require') return null;
  const specifier = stringOf(value.arguments[0]);
  return specifier !== null && specifier.startsWith('.') ? specifier : null;
}

function collectExports(sourceFile: ts.SourceFile, info: FileInfo): void {
  for (const statement of sourceFile.statements) {
    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
    const exported = modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) === true;
    const isDefault = modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword) === true;
    if (ts.isVariableStatement(statement) && exported) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name))
          info.exports.set(declaration.name.text, declaration.name.text);
      }
    } else if (
      ts.isFunctionDeclaration(statement) &&
      exported &&
      isDefault &&
      statement.name !== undefined
    ) {
      info.exports.set('default', statement.name.text);
    } else if (ts.isExportAssignment(statement)) {
      const target = objectName(statement.expression);
      if (target !== null) info.exports.set('default', target);
    } else if (ts.isExportDeclaration(statement) && statement.exportClause !== undefined) {
      if (ts.isNamedExports(statement.exportClause)) {
        for (const element of statement.exportClause.elements) {
          info.exports.set(element.name.text, element.propertyName?.text ?? element.name.text);
        }
      }
    } else if (ts.isExpressionStatement(statement) && ts.isBinaryExpression(statement.expression)) {
      // CommonJS: `module.exports = router`
      const left = statement.expression.left;
      if (
        ts.isPropertyAccessExpression(left) &&
        ts.isIdentifier(left.expression) &&
        left.expression.text === 'module' &&
        left.name.text === 'exports'
      ) {
        const target = objectName(statement.expression.right);
        if (target !== null) info.exports.set('default', target);
      }
    }
  }
}

/** `fastify.route({ method: ['GET'], url: '/x' })`. */
function fastifyRoute(call: ts.CallExpression): { path: string; name: string | null } | null {
  const arg = call.arguments[0];
  if (arg === undefined || !ts.isObjectLiteralExpression(arg)) return null;
  let methods: string[] = [];
  let path: string | null = null;
  let name: string | null = null;
  for (const property of arg.properties) {
    if (!ts.isPropertyAssignment(property) || !ts.isIdentifier(property.name)) continue;
    const key = property.name.text;
    if (key === 'method') {
      const single = stringOf(property.initializer);
      if (single !== null) methods = [single];
      else if (ts.isArrayLiteralExpression(property.initializer)) {
        methods = property.initializer.elements
          .map((element) => stringOf(element))
          .filter((value): value is string => value !== null);
      }
    } else if (key === 'url' || key === 'path') {
      path = stringOf(property.initializer);
    } else if (key === 'handler' || key === 'schema') {
      name = name ?? stringOf(property.initializer);
    }
  }
  if (path === null || !methods.some((method) => method.toUpperCase() === 'GET')) return null;
  return { path, name };
}

/** Decorator expression plus its first string argument (`@Get()` and bare `@Get`). */
function decoratorsOf(node: ts.Node): Array<{ name: string; path: string }> {
  const decorators = ts.canHaveDecorators(node) ? ts.getDecorators(node) : undefined;
  if (decorators === undefined) return [];
  return decorators.map((decorator) => {
    const expression = decorator.expression;
    if (ts.isCallExpression(expression)) {
      return {
        name: calleeName(expression.expression),
        path: stringOf(expression.arguments[0]) ?? '',
      };
    }
    return { name: calleeName(expression), path: '' };
  });
}

function collectNest(sourceFile: ts.SourceFile, info: FileInfo): void {
  const visit = (node: ts.Node): void => {
    if (ts.isClassDeclaration(node)) {
      const controller = decoratorsOf(node).find((decorator) => decorator.name === 'Controller');
      const raw = controller?.path ?? '';
      const classPrefix = raw === '' || raw.startsWith('/') ? raw : `/${raw}`;
      for (const member of node.members) {
        if (!ts.isMethodDeclaration(member) || !ts.isIdentifier(member.name)) continue;
        for (const decorator of decoratorsOf(member)) {
          if (decorator.name !== 'Get' && decorator.name !== 'All') continue;
          const path = decorator.path === '' ? '/' : decorator.path;
          const full = joinPath(classPrefix, path.startsWith('/') ? path : `/${path}`);
          if (full === null) continue;
          info.routes.push({ object: 'nest', path: full, name: member.name.text });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
}

function collectSource(sourceFile: ts.SourceFile, info: FileInfo): void {
  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      if (isRouterFactory(chainRoot(node.initializer)) || isRouterFactory(node.initializer)) {
        info.routers.set(node.name.text, basePathOf(node.initializer));
      } else if (isHttpClient(node.initializer)) {
        info.clients.add(node.name.text);
      }
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const receiver = objectName(node.expression.expression);
      const method = node.expression.name.text;
      if (receiver !== null && !info.clients.has(receiver)) {
        const routerBase = info.routers.get(receiver);
        const known = routerBase !== undefined || ROUTER_NAME.test(receiver);
        if (known) {
          const first = node.arguments[0];
          const path = stringOf(first);
          // Paths are stored relative to the router's own basePath; `walk` adds every prefix once.
          if (method === 'get' && path !== null) {
            info.routes.push({ object: receiver, path, name: null });
          } else if (
            method === 'get' &&
            first !== undefined &&
            ts.isArrayLiteralExpression(first)
          ) {
            for (const element of first.elements) {
              const item = stringOf(element);
              if (item !== null) info.routes.push({ object: receiver, path: item, name: null });
            }
          } else if (method === 'route') {
            const found = fastifyRoute(node);
            if (found !== null) {
              info.routes.push({ object: receiver, path: found.path, name: found.name });
            } else if (path !== null) {
              // Hono: `app.route('/prefix', subApp)` mounts a whole sub-application.
              const child = objectName(node.arguments[1]);
              if (child !== null) info.mounts.push({ parent: receiver, prefix: path, child });
            }
          } else if (method === 'use' || method === 'register') {
            let prefix = '';
            let child: string | null;
            if (method === 'use') {
              const withPrefix = node.arguments.length >= 2 && path !== null;
              prefix = withPrefix ? (path ?? '') : '';
              child = objectName(node.arguments[withPrefix ? 1 : 0]);
            } else {
              child = objectName(node.arguments[0]);
              const options = node.arguments[1];
              if (
                child !== null &&
                options !== undefined &&
                ts.isObjectLiteralExpression(options)
              ) {
                for (const property of options.properties) {
                  if (
                    ts.isPropertyAssignment(property) &&
                    ts.isIdentifier(property.name) &&
                    property.name.text === 'prefix'
                  ) {
                    prefix = stringOf(property.initializer) ?? '';
                  }
                }
              }
            }
            if (child !== null) info.mounts.push({ parent: receiver, prefix, child });
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  collectNest(sourceFile, info);
}

async function collectFiles(dir: string, found: string[]): Promise<void> {
  if (found.length >= MAX_FILES) return;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS[entry.name] === true || entry.name.startsWith('.')) continue;
      if (found.length >= MAX_FILES) return;
      await collectFiles(join(dir, entry.name), found);
    } else if (SOURCE_EXT.has(extname(entry.name)) && !entry.name.endsWith('.d.ts')) {
      found.push(join(dir, entry.name));
    }
  }
}

function resolveSpecifier(ctx: Context, fromFile: string, specifier: string): string | null {
  const base = resolve(dirname(fromFile), specifier);
  const candidates = [base, ...RESOLVE_SUFFIX.map((suffix) => `${base}${suffix}`)];
  return candidates.find((candidate) => ctx.files.has(candidate)) ?? null;
}

/** Follows `app.use('/x', router)` to the file and variable the router really lives in. */
function mountTarget(
  ctx: Context,
  file: string,
  info: FileInfo,
  child: string,
): { file: string; varName: string } | null {
  if (info.routers.has(child)) return { file, varName: child };
  const ref = info.imports.get(child);
  if (ref === undefined) return { file, varName: child };
  const target = resolveSpecifier(ctx, file, ref.specifier);
  if (target === null) return null;
  const targetInfo = ctx.files.get(target);
  if (targetInfo === undefined) return null;
  const exported = targetInfo.exports.get(ref.imported);
  return exported === undefined ? null : { file: target, varName: exported };
}

function expandRoutes(ctx: Context): Array<{ path: string; name: string | null }> {
  const mounted = new Set<string>();
  for (const [file, info] of ctx.files) {
    for (const mount of info.mounts) {
      if (mount.child === mount.parent) continue;
      const target = mountTarget(ctx, file, info, mount.child);
      if (target !== null) mounted.add(`${target.file}::${target.varName}`);
    }
  }

  const out: Array<{ path: string; name: string | null }> = [];
  const seen = new Set<string>();

  const walk = (file: string, varName: string, prefix: string, trail: Set<string>): void => {
    const info = ctx.files.get(file);
    if (info === undefined) return;
    const key = `${file}::${varName}`;
    if (trail.has(key)) return;
    trail.add(key);
    const base = info.routers.get(varName);
    const known = base !== undefined;
    const effective = `${prefix}${prefixOf(base ?? '')}`;

    for (const route of info.routes) {
      // A registered plugin exposes its routes on a parameter, so an unknown-but-router-shaped
      // object inside that file belongs to the plugin.
      const mine = route.object === varName || (!known && ROUTER_NAME.test(route.object));
      if (!mine) continue;
      const full = joinPath(effective, route.path);
      if (full === null || seen.has(full)) continue;
      seen.add(full);
      out.push({ path: full, name: route.name });
    }
    for (const mount of info.mounts) {
      if (mount.parent !== varName || mount.child === mount.parent) continue;
      const target = mountTarget(ctx, file, info, mount.child);
      if (target === null) continue;
      const childPrefix = mount.prefix === '' ? effective : joinPath(effective, mount.prefix);
      walk(target.file, target.varName, childPrefix ?? effective, trail);
    }
  };

  for (const [file, info] of ctx.files) {
    for (const router of info.routers.keys()) {
      if (mounted.has(`${file}::${router}`)) continue;
      walk(file, router, '', new Set());
    }
    // NestJS controllers are not routers: each decorator call is already a full route.
    if (info.routes.some((route) => route.object === 'nest')) walk(file, 'nest', '', new Set());
  }
  return out;
}

export async function discoverNode(root: string): Promise<DiscoveredRoute[]> {
  const ctx: Context = { files: new Map() };
  const paths: string[] = [];
  await collectFiles(root, paths);
  await Promise.all(
    paths.map(async (file) => {
      try {
        const text = await readFile(file, 'utf8');
        const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
        const info: FileInfo = {
          routers: new Map(),
          clients: new Set(),
          routes: [],
          mounts: [],
          imports: new Map(),
          exports: new Map(),
        };
        collectImports(sourceFile, info);
        collectExports(sourceFile, info);
        collectSource(sourceFile, info);
        ctx.files.set(file, info);
      } catch (error) {
        // Unreadable or unparsable file: skip it. One bad file must not fail discovery.
        if (process.env.RP_DEBUG_DISCOVERY === '1') console.error(file, error);
      }
    }),
  );

  const taken = new Set<string>();
  const routes = expandRoutes(ctx).map((route): DiscoveredRoute => {
    const dynamic = /[:{[*]/.test(route.path);
    return {
      id: uniqueId(slugFromPath(route.path), taken),
      name: route.name ?? route.path,
      path: route.path,
      source: 'node',
      kind: dynamic ? 'object' : 'list',
      middleware: [],
      ...statusFor(route.path, dynamic),
    };
  });
  return routes.sort((a, b) => a.path.localeCompare(b.path));
}
