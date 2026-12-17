import { readdir } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { configSchema } from '../../src/config/schema.ts';
import { runTests } from '../../src/engine/runner.ts';
import { SecurityError } from '../../src/shared/errors.ts';
import {
  fixtureConfig,
  fixtureEnv,
  fixtureRoute,
  policyOf,
  tempRunsDir,
} from '../helpers/fixture.ts';

describe('S01: external target', () => {
  it('config schema rejects https://example.com', () => {
    const result = configSchema.safeParse(fixtureConfig('https://example.com'));
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path.join('.') === 'target.baseUrl')).toBe(true);
  });

  it('runner refuses before any DNS lookup, browser launch, or file write', async () => {
    const { dir, cleanup } = await tempRunsDir();
    const resolver = vi.fn(async () => [{ address: '93.184.216.34', family: 4 }]);
    try {
      const err = await runTests({
        config: fixtureConfig('https://example.com'),
        policy: policyOf(fixtureRoute('r', '/', 'x')),
        approval: null,
        env: fixtureEnv(),
        runsDir: dir,
        resolver,
      }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(SecurityError);
      expect(err).toMatchObject({ rule: 'TARGET_NOT_LOOPBACK' });
      expect(resolver).not.toHaveBeenCalled();
      await expect(readdir(dir)).resolves.toEqual([]);
    } finally {
      await cleanup();
    }
  });
});
