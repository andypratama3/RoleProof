export const PRODUCT_NAME = 'RoleProof';
/** Kept in lockstep with package.json by tests/unit/constants.test.ts. */
export const TOOL_VERSION = '0.1.0';
export const STATE_DIR = '.roleproof';
export const MAX_BODY_BYTES = 2 * 1024 * 1024;
export const CRITICAL_RESOURCE_TYPES: Readonly<Record<string, true>> = {
  document: true,
  script: true,
  fetch: true,
  xhr: true,
};
/** Requirement 3.18: GET paths that look like side effects are never visited automatically. */
export const RISKY_PATH_WORDS = [
  'logout',
  'delete',
  'destroy',
  'remove',
  'pay',
  'checkout',
  'impersonate',
  'sync',
  'cron',
  'reset',
  'seed',
  'migrate',
] as const;
