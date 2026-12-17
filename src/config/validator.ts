import { ValidationError } from '../shared/errors.ts';
import type { Config, Policy } from './schema.ts';

export interface ProjectValidation {
  warnings: string[];
}

/**
 * Cross-file checks the schemas cannot express (Requirements 2.12-2.14, PRD 6):
 * unknown actor ids are errors; a missing expectation is a warning and the cell becomes NOT_TESTED.
 */
export function validateProject(config: Config, policy: Policy): ProjectValidation {
  const actorIds = new Set(config.actors.map((a) => a.id));
  const origin = new URL(config.target.baseUrl).origin;
  const warnings: string[] = [];
  if (!config.access.loginPaths.includes(config.login.path)) {
    warnings.push(
      `login.path (${config.login.path}) is not in access.loginPaths: a redirect to the login page will be REVIEW instead of DENY`,
    );
  }
  for (const route of policy.routes) {
    for (const actorId of Object.keys(route.expect)) {
      if (!actorIds.has(actorId)) {
        throw new ValidationError(
          `Route ${route.id} has an expectation for unknown actor`,
          `routes.${route.id}.expect`,
          actorId,
        );
      }
    }
    const missing = config.actors.filter((a) => route.expect[a.id] === undefined).map((a) => a.id);
    if (missing.length > 0)
      warnings.push(`Route ${route.id} has no expectation for ${missing.join(', ')}: NOT_TESTED`);
    if (route.path.startsWith('//') || new URL(route.path, origin).origin !== origin) {
      throw new ValidationError(
        'Route path leaves the target origin',
        `routes.${route.id}.path`,
        route.path,
      );
    }
    if (route.owner !== undefined && !actorIds.has(route.owner)) {
      throw new ValidationError(
        `Route ${route.id} owner is not a configured actor`,
        `routes.${route.id}.owner`,
        route.owner,
      );
    }
  }
  return { warnings };
}
