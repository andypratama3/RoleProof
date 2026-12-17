import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { STATE_DIR } from './constants.ts';
import { ValidationError } from './errors.ts';
import { runFileSchema, type RunFile } from './types.ts';

export const RUNS_DIR = join(STATE_DIR, 'runs');
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

export function runDirOf(runsDir: string, runId: string): string {
  if (!RUN_ID.test(runId)) throw new ValidationError(`Invalid run id: ${runId}`, 'runId', runId);
  return join(runsDir, runId);
}

/** Reads and validates `<runsDir>/<runId>/run.json`. */
export async function loadRun(
  runsDir: string,
  runId: string,
): Promise<{ run: RunFile; runDir: string }> {
  const runDir = runDirOf(runsDir, runId);
  let raw: string;
  try {
    raw = await readFile(join(runDir, 'run.json'), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new ValidationError(`Run not found: ${runId}`, 'runId', runId);
    }
    throw error;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ValidationError(`Run ${runId} has an unreadable run.json`, 'runId', runId);
  }
  const run = runFileSchema.parse(parsed);
  return { run, runDir };
}

/** Run ids sorted oldest first (ids start with an ISO timestamp). */
export async function listRunIds(runsDir: string): Promise<string[]> {
  try {
    const entries = await readdir(runsDir, { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory() && RUN_ID.test(e.name))
      .map((e) => e.name)
      .sort();
  } catch {
    return [];
  }
}

export async function latestRunId(runsDir: string): Promise<string | null> {
  return (await listRunIds(runsDir)).at(-1) ?? null;
}
