import { describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { collectObservation } from '../../src/engine/observer.ts';
import { NetworkGuard } from '../../src/engine/guard.ts';
import { fixtureConfig, fixtureRoute } from '../helpers/fixture.ts';

/** G01: a page that answers navigation but crashes while being read must not crash the run. */
describe('collectObservation (B09 / G01)', () => {
  it('reports a target error instead of rejecting when page.content() throws', async () => {
    const config = fixtureConfig('http://127.0.0.1:9');
    const route = fixtureRoute('data', '/data', 'Data Page');
    const guard = new NetworkGuard({
      targetOrigin: 'http://127.0.0.1:9',
      assetHosts: [],
      readOnlyPosts: [],
    });
    const page = {
      on: () => undefined,
      off: () => undefined,
      waitForLoadState: async () => undefined,
      goto: async () => ({ status: () => 200, request: () => ({ redirectedFrom: () => null }) }),
      content: async () => {
        throw new Error('Target crashed');
      },
      url: () => 'http://127.0.0.1:9/data',
    } as unknown as Page;

    const obs = await collectObservation({
      page,
      config,
      route,
      actorId: 'user',
      guard,
      secrets: [],
    });

    expect(obs.documentStatus).toBe(200);
    expect(obs.errorMessage).toContain('Target crashed');
    expect(obs.finalUrl).toBeNull();
    expect(obs.markerVisible).toBe(false);
    expect(obs.denyTextVisible).toBe(false);
    expect(obs.canaryInDom).toBe(false);
  });
});
