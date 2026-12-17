import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { ConfigError } from '../shared/errors.ts';
import { packageRoot } from '../shared/package-root.ts';
import { createUiApp, type UiAppOptions } from './http.ts';

export { RunHub, type RunEvent } from './hub.ts';
export { createUiApp, type UiState } from './http.ts';
export { isAllowedUiRequest } from './security.ts';

export interface UiServer {
  /** One-time link including the session token. */
  url: string;
  close(): Promise<void>;
}

export type StartUiServerOptions = Omit<UiAppOptions, 'token' | 'port' | 'uiDir'> & {
  uiDir?: string;
};

/** Starts the local UI on 127.0.0.1 with a random port and a random session token (PRD 10). */
export async function startUiServer(options: StartUiServerOptions): Promise<UiServer> {
  const uiDir = options.uiDir ?? join(packageRoot(), 'dist', 'ui');
  if (!existsSync(join(uiDir, 'index.html'))) {
    throw new ConfigError(
      'Live UI is not built; run `npm run build:ui`',
      join(uiDir, 'index.html'),
    );
  }
  const token = randomBytes(24).toString('base64url');
  let port = 0;
  const app = createUiApp({ ...options, uiDir, token, port: () => port });
  const listening = Promise.withResolvers<AddressInfo>();
  const server = serve(
    { fetch: app.fetch, hostname: '127.0.0.1', port: 0 },
    listening.resolve,
  ) as Server;
  server.once('error', listening.reject);
  port = (await listening.promise).port;
  return {
    url: `http://127.0.0.1:${port}/?token=${token}`,
    close() {
      const closed = Promise.withResolvers<undefined>();
      server.close(() => closed.resolve(undefined));
      server.closeAllConnections();
      return closed.promise;
    },
  };
}
