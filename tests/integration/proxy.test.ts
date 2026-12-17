import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { connect } from 'node:net';
import { describe, expect, it } from 'vitest';
import { NetworkGuard } from '../../src/engine/guard.ts';
import { startGuardProxy } from '../../src/engine/proxy.ts';

/** Sends raw bytes to the guard proxy and resolves with every response byte when it closes. */
function send(port: number, request: string): Promise<string> {
  return new Promise((resolve) => {
    const socket = connect(port, '127.0.0.1', () => socket.write(request));
    let data = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => (data += chunk));
    socket.on('close', () => resolve(data));
    socket.on('error', () => resolve(data));
  });
}

describe('guard proxy', () => {
  it('survives a malformed CONNECT authority instead of crashing the process', async () => {
    const guard = new NetworkGuard({
      targetOrigin: 'http://127.0.0.1:9',
      assetHosts: [],
      readOnlyPosts: [],
    });
    const proxy = await startGuardProxy(guard);
    try {
      const port = Number(new URL(proxy.server).port);
      await send(port, 'CONNECT [::1 HTTP/1.1\r\nHost: [::1\r\n\r\n');
      const blocked = guard.drainBlocked();
      expect(blocked.some((b) => b.reason === 'INVALID_URL')).toBe(true);
      // The proxy still answers the next request.
      await send(port, 'GET http://example.com/ HTTP/1.1\r\nHost: example.com\r\n\r\n');
      expect(guard.drainBlocked().some((b) => b.reason === 'NON_LOOPBACK_HOST')).toBe(true);
    } finally {
      await proxy.close();
    }
  }, 30_000);

  it('re-frames a chunked upstream response with a single transfer-encoding header', async () => {
    const upstream = createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/plain', 'transfer-encoding': 'chunked' });
      res.write('hel');
      res.end('lo');
    });
    const listening = Promise.withResolvers<undefined>();
    upstream.once('error', listening.reject);
    upstream.listen(0, '127.0.0.1', () => listening.resolve(undefined));
    await listening.promise;
    const upstreamPort = (upstream.address() as AddressInfo).port;
    const guard = new NetworkGuard({
      targetOrigin: `http://127.0.0.1:${upstreamPort}`,
      assetHosts: [],
      readOnlyPosts: [],
    });
    const proxy = await startGuardProxy(guard);
    try {
      const port = Number(new URL(proxy.server).port);
      const response = await send(
        port,
        `GET http://127.0.0.1:${upstreamPort}/x HTTP/1.1\r\nHost: 127.0.0.1:${upstreamPort}\r\nConnection: close\r\n\r\n`,
      );
      const [head = '', body = ''] = response.split('\r\n\r\n');
      expect(head.startsWith('HTTP/1.1 200')).toBe(true);
      expect(head.match(/^transfer-encoding:/gim) ?? []).toHaveLength(1);
      expect(head.match(/^connection:/gim) ?? []).toHaveLength(1);
      expect(body).toContain('hello');
    } finally {
      await proxy.close();
      await new Promise<void>((resolve) => {
        upstream.closeAllConnections();
        upstream.close(() => resolve());
      });
    }
  }, 30_000);
});
