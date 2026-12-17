import { createServer, request as httpRequest, type IncomingMessage } from 'node:http';
import { connect, type AddressInfo, type Socket } from 'node:net';
import type { NetworkGuard } from './guard.ts';

export interface GuardProxy {
  server: string;
  close(): Promise<void>;
}

const HOP_BY_HOP = [
  'proxy-connection',
  'proxy-authorization',
  'connection',
  'keep-alive',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
];

/**
 * Network chokepoint for one browser context. Playwright's `route()` does not see redirect
 * hops, so every request (including each redirect) also passes through this proxy, which
 * re-applies the guard decision and connects only to the verified loopback address.
 * Blocked requests get their socket destroyed: the browser sees a network error, never a
 * fake HTTP status that could be mistaken for an access decision. Proxy-level blocks are
 * recorded as non-critical: browser-internal traffic (autofill, updates) also lands here, and a
 * blocked document redirect already surfaces as a navigation error (TARGET_ERROR).
 */
export async function startGuardProxy(guard: NetworkGuard): Promise<GuardProxy> {
  const sockets = new Set<Socket>();
  const block = (socket: Socket, url: string, reason: string): void => {
    guard.record(url, 'network', reason, false);
    socket.destroy();
  };

  const server = createServer(async (req: IncomingMessage, res) => {
    let url: URL;
    try {
      url = new URL(req.url ?? '');
    } catch {
      return block(req.socket, req.url ?? '', 'INVALID_URL');
    }
    const decision = await guard.decide(url.href, req.method ?? 'GET', 'other');
    const address = decision.action === 'allow' ? await guard.addressFor(url) : null;
    if (decision.action !== 'allow' || address === null) {
      return block(
        req.socket,
        url.href,
        decision.action === 'block' ? decision.reason : 'NON_LOOPBACK_HOST',
      );
    }
    const headers = Object.fromEntries(
      Object.entries(req.headers).filter(([h]) => !HOP_BY_HOP.includes(h)),
    );
    const upstream = httpRequest(
      {
        host: address,
        port: url.port || 80,
        path: `${url.pathname}${url.search}`,
        method: req.method,
        headers,
      },
      (up) => {
        const headers = Object.fromEntries(
          Object.entries(up.headers).filter(([h]) => !HOP_BY_HOP.includes(h)),
        );
        res.writeHead(up.statusCode ?? 502, headers);
        up.pipe(res);
      },
    );
    upstream.on('error', () => req.socket.destroy());
    req.pipe(upstream);
  });

  // HTTPS targets tunnel through CONNECT; only the verified loopback address is reachable.
  server.on('connect', (req: IncomingMessage, client: Socket) => {
    client.on('error', () => client.destroy());
    void (async () => {
      let url: URL;
      try {
        url = new URL(`https://${req.url ?? ''}`);
      } catch {
        // Malformed CONNECT authority must not throw out of the event handler (crashes Node).
        block(client, req.url ?? '', 'INVALID_URL');
        return;
      }
      const decision = await guard.decide(url.href, 'GET', 'other');
      const address = decision.action === 'allow' ? await guard.addressFor(url) : null;
      if (address === null) {
        block(
          client,
          url.href,
          decision.action === 'block' ? decision.reason : 'NON_LOOPBACK_HOST',
        );
        return;
      }
      const upstream = connect(Number(url.port || 443), address, () => {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        upstream.pipe(client);
        client.pipe(upstream);
      });
      upstream.on('error', () => client.destroy());
      client.on('error', () => upstream.destroy());
    })().catch(() => client.destroy());
  });
  server.on('upgrade', (req: IncomingMessage, socket: Socket) =>
    block(socket, req.url ?? '', 'WEBSOCKET'),
  );
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });

  const listening = Promise.withResolvers<undefined>();
  server.once('error', listening.reject);
  server.listen(0, '127.0.0.1', () => listening.resolve(undefined));
  await listening.promise;
  const { port } = server.address() as AddressInfo;

  return {
    server: `http://127.0.0.1:${port}`,
    close() {
      const closed = Promise.withResolvers<undefined>();
      for (const socket of sockets) socket.destroy();
      server.close(() => closed.resolve(undefined));
      return closed.promise;
    },
  };
}
