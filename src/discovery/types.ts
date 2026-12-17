import type { Route } from '../config/schema.ts';
import { isRiskyPath } from '../shared/redact.ts';

export interface DiscoveredRoute {
  id: string;
  name: string;
  path: string;
  source: 'manual' | 'laravel' | 'nextjs' | 'node' | 'openapi';
  kind: Route['kind'];
  status: 'ready' | 'NEEDS_FIXTURE' | 'SKIPPED_RISKY';
  middleware: string[];
  note: string | null;
}

export const NOTE_RISKY = 'Path looks like a side effect; never visited automatically';
export const NOTE_FIXTURE = 'Dynamic segment; replace it with a fixture value before testing';

/** `/guru/rapor/{id}` and `/guru/rapor/[id]` both become `guru-rapor-id`; `/` becomes `home`. */
export function slugFromPath(path: string): string {
  const slug = path
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug === '' ? 'home' : slug;
}

/** Appends -2, -3, ... to `base` until it is not in `taken`, then records it. */
export function uniqueId(base: string, taken: Set<string>): string {
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
}

/** Risky wins over dynamic: a risky path is never visited, fixture or not. */
export function statusFor(
  path: string,
  dynamic: boolean,
): Pick<DiscoveredRoute, 'status' | 'note'> {
  if (isRiskyPath(path)) return { status: 'SKIPPED_RISKY', note: NOTE_RISKY };
  if (dynamic) return { status: 'NEEDS_FIXTURE', note: NOTE_FIXTURE };
  return { status: 'ready', note: null };
}
