import { parse } from 'yaml';
import { z } from 'zod';
import { slugFromPath, statusFor, uniqueId, type DiscoveredRoute } from './types.ts';

const manualRoutesSchema = z.array(
  z.strictObject({
    path: z.string().regex(/^\//, 'Must start with /'),
    name: z.string().min(1).optional(),
  }),
);

/** `{id}`, `[id]` and `:id` segments all need a fixture value. */
const DYNAMIC_SEGMENT = /\{[^}]+\}|\[[^\]]+\]|(?:^|\/):[^/]+/;

export function parseManualRoutes(yamlText: string): DiscoveredRoute[] {
  const rows = manualRoutesSchema.parse(parse(yamlText) ?? []);
  const taken = new Set<string>();
  return rows.map((row): DiscoveredRoute => {
    const dynamic = DYNAMIC_SEGMENT.test(row.path);
    return {
      id: uniqueId(slugFromPath(row.path), taken),
      name: row.name ?? row.path,
      path: row.path,
      source: 'manual',
      kind: dynamic ? 'object' : 'list',
      middleware: [],
      ...statusFor(row.path, dynamic),
    };
  });
}
