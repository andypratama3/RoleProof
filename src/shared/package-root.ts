import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

let cached: string | undefined;

/**
 * Directory holding RoleProof's package.json. Works from sources (`src/...`) and from the
 * compiled package (`dist/src/...`), so bundled assets (demo fixtures, built UI) resolve in both.
 */
export function packageRoot(): string {
  if (cached) return cached;
  let dir = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(join(dir, 'package.json'))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error('RoleProof package root not found');
    dir = parent;
  }
  cached = dir;
  return dir;
}
