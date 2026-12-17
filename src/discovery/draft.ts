import { policySchema, type Policy, type Route } from '../config/schema.ts';
import { uniqueId, type DiscoveredRoute } from './types.ts';

/**
 * Draft policy from discovered routes. The result is always preliminary: a human edits markers and
 * expectations and approves the policy hash before findings count (D21).
 * - Only `ready` routes become new entries; fixture and risky routes need a human decision.
 * - A discovered route whose path already exists in the policy keeps that entry (id, marker,
 *   expectations); actors it does not mention yet are added as `deny`. Path, not id, is the match
 *   key because discovery ids are derived from the path and a human may have renamed the id.
 * - New ids are deduplicated against existing ids with -2, -3, ...
 * - Existing routes that discovery did not report are kept, so manual entries are never lost.
 * - New routes expect `deny` for every actor (never a silent allow) and use the route name as marker.
 */
export function draftPolicy(
  routes: DiscoveredRoute[],
  actorIds: string[],
  existing?: Policy,
): Policy {
  const existingRoutes = existing?.routes ?? [];
  const existingByPath = new Map(existingRoutes.map((route) => [route.path, route]));
  const taken = new Set(existingRoutes.map((route) => route.id));
  const seenPaths = new Set<string>();
  const drafted: Route[] = [];
  const emitted = new Set<string>();

  const withAllActors = (expect: Route['expect']): Route['expect'] => {
    const merged: Route['expect'] = { ...expect };
    for (const actorId of actorIds) merged[actorId] ??= 'deny';
    return merged;
  };

  for (const found of routes) {
    if (found.status !== 'ready' || seenPaths.has(found.path)) continue;
    seenPaths.add(found.path);
    const kept = existingByPath.get(found.path);
    if (kept) {
      emitted.add(kept.id);
      drafted.push({ ...kept, expect: withAllActors(kept.expect) });
      continue;
    }
    drafted.push({
      id: uniqueId(found.id, taken),
      name: found.name,
      path: found.path,
      kind: found.kind,
      source: found.source,
      evidence: { marker: found.name },
      expect: withAllActors({}),
    });
  }

  for (const route of existingRoutes) {
    if (!emitted.has(route.id)) drafted.push({ ...route, expect: withAllActors(route.expect) });
  }

  return policySchema.parse({ version: 1, routes: drafted });
}
