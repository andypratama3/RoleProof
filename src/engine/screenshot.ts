import { createHash } from 'node:crypto';
import { join } from 'node:path';
import type { Page } from 'playwright';
import { sanitizeMessage } from '../shared/redact.ts';
import { writePrivateFileAtomic } from '../shared/secure-fs.ts';

export type ScreenshotResult =
  { ok: true; path: string; sha256: string } | { ok: false; reason: string };

/**
 * Injective filename encoding: safe ASCII stays, every other UTF-8 byte becomes `~XX`, and `~`
 * itself is escaped, so two different ids can never share a screenshot file.
 */
function fileSafe(id: string): string {
  let out = '';
  for (const byte of Buffer.from(id, 'utf8')) {
    const ch = String.fromCharCode(byte);
    out += /[A-Za-z0-9_-]/.test(ch) ? ch : `~${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return out;
}

/**
 * Requirements 4.18-4.20, 3.22: mask first; when masking fails nothing is written.
 * `relDir` is relative to `runDir`; the returned path is relative too.
 */
export async function captureScreenshot(
  page: Page,
  maskSelectors: readonly string[],
  runDir: string,
  relDir: string,
  actorId: string,
  routeId: string,
): Promise<ScreenshotResult> {
  let image: Buffer;
  try {
    image = await page.screenshot({
      mask: maskSelectors.map((s) => page.locator(s)),
      maskColor: '#111111',
      animations: 'disabled',
    });
  } catch (error) {
    return { ok: false, reason: `MASK_FAILED: ${sanitizeMessage((error as Error).message, [])}` };
  }
  const path = `${relDir}/${fileSafe(actorId)}__${fileSafe(routeId)}.png`;
  await writePrivateFileAtomic(join(runDir, path), image);
  return { ok: true, path, sha256: createHash('sha256').update(image).digest('hex') };
}
