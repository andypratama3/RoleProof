import type { RunCell, RunFile } from '../../src/shared/types.ts';

const ACTORS = ['tamu', 'siswa_a', 'siswa_b', 'guru', 'admin'] as const;
type Cell = `${'OK' | 'LEAK' | 'BLOCKED'}:${string}`;
const LR: Cell = 'OK:LOGIN_REDIRECT';
const MV: Cell = 'OK:MARKER_VISIBLE';
const HD: Cell = 'OK:HTTP_DENIED';
const CE: Cell = 'OK:CANARY_EXPOSED';

/** Golden matrix (PRD section 9): `outcome:reasonCode` per route x actor. */
export function goldenMatrix(mode: 'vulnerable' | 'fixed'): Record<string, Record<string, Cell>> {
  const v = mode === 'vulnerable';
  const rows: Record<string, Cell[]> = {
    home: [MV, MV, MV, MV, MV],
    profil: [LR, MV, MV, MV, MV],
    nilai: [LR, MV, MV, MV, MV],
    absensi: [LR, HD, HD, MV, MV],
    'rapor-siswa-a': [LR, CE, v ? 'LEAK:CANARY_EXPOSED' : HD, CE, CE],
    'keuangan-gaji': [LR, ...Array<Cell>(3).fill(v ? 'LEAK:CANARY_EXPOSED' : 'OK:DENY_TEXT'), CE],
    'admin-users': [LR, ...Array<Cell>(3).fill(v ? 'LEAK:MARKER_VISIBLE' : HD), MV],
    'admin-pengaturan': [LR, HD, HD, HD, MV],
    'admin-laporan': [LR, HD, HD, v ? 'BLOCKED:HTTP_DENIED' : MV, MV],
    'pengumuman-draft': [LR, 'OK:DENY_TEXT', 'OK:DENY_TEXT', MV, MV],
  };
  return Object.fromEntries(
    Object.entries(rows).map(([route, cells]) => [
      route,
      Object.fromEntries(ACTORS.map((a, i) => [a, cells[i] as Cell])),
    ]),
  );
}

export function actualMatrix(run: RunFile): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const c of run.cells) (out[c.routeId] ??= {})[c.actorId] = `${c.outcome}:${c.reasonCode}`;
  return out;
}

export function countOutcomes(cells: readonly RunCell[]): Record<string, number> {
  const counts = { OK: 0, LEAK: 0, BLOCKED: 0, REVIEW: 0, NOT_TESTED: 0 };
  for (const c of cells) counts[c.outcome]++;
  return counts;
}

export function cellOf(run: RunFile, routeId: string, actorId: string): RunCell {
  const cell = run.cells.find((c) => c.routeId === routeId && c.actorId === actorId);
  if (!cell) throw new Error(`missing cell ${routeId}/${actorId}`);
  return cell;
}
