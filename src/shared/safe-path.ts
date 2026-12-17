import { realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { SecurityError } from './errors.ts';

function outside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === '' || rel.startsWith('..') || isAbsolute(rel);
}

/**
 * Requirement 3.30: resolve an evidence path inside `rootDir`, rejecting absolute paths,
 * `..` segments, NUL bytes and symlinks that escape the root. Returns the real path.
 */
export async function resolveEvidencePath(rootDir: string, relPath: string): Promise<string> {
  const reject = (): never => {
    throw new SecurityError('Evidence path escapes the run directory', 'PATH_TRAVERSAL', relPath);
  };
  if (relPath.includes('\0') || isAbsolute(relPath) || relPath.split(/[\\/]/).includes('..'))
    reject();

  const root = await realpath(rootDir);
  if (outside(root, resolve(root, relPath))) reject();

  let real: string;
  try {
    real = await realpath(resolve(root, relPath));
  } catch {
    throw new SecurityError('Evidence file not found', 'PATH_TRAVERSAL', relPath);
  }
  if (outside(root, real) || !real.startsWith(root + sep)) reject();
  return real;
}
