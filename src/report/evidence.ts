import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolveEvidencePath } from '../shared/safe-path.ts';
import { cellKey, type RunCell } from '../shared/types.ts';
import type { EvidenceStatus } from './i18n.ts';

export interface Evidence {
  /**
   * `verified`: the file hashes to the sha256 in run.json; `mismatch`: it does not;
   * `unavailable`: outside the run directory, missing, unreadable or not a PNG.
   */
  status: EvidenceStatus;
  /** PNG bytes, kept only for screenshots that are embedded in the reports. */
  png: Buffer | null;
  width: number;
  height: number;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const UNAVAILABLE: Evidence = { status: 'unavailable', png: null, width: 0, height: 0 };

/** Width and height from the IHDR chunk, or null when the bytes are not a PNG. */
function pngSize(data: Buffer): { width: number; height: number } | null {
  if (data.length < 24 || !data.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (data.toString('latin1', 12, 16) !== 'IHDR') return null;
  const width = data.readUInt32BE(16);
  const height = data.readUInt32BE(20);
  return width > 0 && height > 0 ? { width, height } : null;
}

/**
 * Reads every screenshot named in the cells through `resolveEvidencePath`, so a path that
 * escapes the run directory (`..`, absolute, symlink) is never opened. Any failure makes the
 * screenshot `unavailable` instead of failing the export.
 */
export async function loadEvidence(
  runDir: string,
  cells: readonly RunCell[],
  embed: (cell: RunCell) => boolean,
): Promise<Map<string, Evidence>> {
  const evidence = new Map<string, Evidence>();
  for (const cell of cells) {
    if (cell.screenshot === null) continue;
    let data: Buffer;
    try {
      data = await readFile(await resolveEvidencePath(runDir, cell.screenshot.path));
    } catch {
      evidence.set(cellKey(cell.routeId, cell.actorId), UNAVAILABLE);
      continue;
    }
    const size = pngSize(data);
    if (size === null) {
      evidence.set(cellKey(cell.routeId, cell.actorId), UNAVAILABLE);
      continue;
    }
    const sha256 = createHash('sha256').update(data).digest('hex');
    evidence.set(cellKey(cell.routeId, cell.actorId), {
      status: sha256 === cell.screenshot.sha256.toLowerCase() ? 'verified' : 'mismatch',
      png: embed(cell) ? data : null,
      ...size,
    });
  }
  return evidence;
}
