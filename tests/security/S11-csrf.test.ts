import { describe, expect, it } from 'vitest';
import { isAllowedUiRequest } from '../../src/server/security.ts';

describe('S11: foreign origin calls the UI API', () => {
  const port = 51234;

  it.each([
    [{ host: '127.0.0.1:51234' }, true],
    [{ host: 'localhost:51234', origin: 'http://localhost:51234' }, true],
    [{ host: '127.0.0.1:51234', origin: 'http://127.0.0.1:51234' }, true],
    [{ host: '127.0.0.1:51234', origin: 'https://evil.example' }, false],
    [{ host: '127.0.0.1:51234', origin: 'null' }, false],
    [{ host: '127.0.0.1:51234', origin: 'http://127.0.0.1:51235' }, false],
    [{ host: 'evil.example:51234' }, false],
    [{ host: 'rebind.test:51234', origin: 'http://rebind.test:51234' }, false],
    [{}, false],
  ])('%j -> %s', (headers, allowed) => {
    expect(isAllowedUiRequest(headers, port)).toBe(allowed);
  });
});
