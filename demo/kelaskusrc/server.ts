import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { CANARIES, GAJI, RAPOR_101, USERS, type DemoRole, type DemoUser } from './data.ts';

export type DemoMode = 'vulnerable' | 'fixed';

export interface DemoServer {
  url: string;
  mode: DemoMode;
  close(): Promise<void>;
}

interface Ctx {
  req: IncomingMessage;
  res: ServerResponse;
  path: string;
  user: DemoUser | null;
  vulnerable: boolean;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function layout(ctx: Ctx, title: string, body: string): string {
  const u = ctx.user;
  const links: [string, string][] = [['/', 'Beranda']];
  if (u) {
    links.push(['/profil', 'Profil'], ['/nilai', 'Nilai'], ['/rapor/101', 'Rapor']);
    if (u.role !== 'siswa') links.push(['/absensi', 'Absensi'], ['/admin/laporan', 'Laporan']);
  } else {
    links.push(['/login', 'Masuk']);
  }
  const nav = links.map(([href, label]) => `<a href="${href}">${label}</a>`).join(' | ');
  // B3: vulnerable mode only hides the admin menu; the URL itself stays open.
  const adminMenu =
    u?.role === 'admin'
      ? ' | <a href="/admin/users">Pengguna</a>'
      : ctx.vulnerable && u
        ? ' <a href="/admin/users" style="display:none">Pengguna</a>'
        : '';
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${escapeHtml(title)} - KelasKu</title></head>
<body><header><strong>KelasKu</strong> <nav>${nav}${adminMenu}</nav>${u ? ` <span>${escapeHtml(u.name)}</span>` : ''}</header>
<main>${body}</main>
<footer><p>DEMO: celah dibuat sengaja</p></footer></body></html>`;
}

function send(ctx: Ctx, status: number, title: string, body: string): void {
  ctx.res.writeHead(status, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
  });
  ctx.res.end(layout(ctx, title, body));
}

function json(ctx: Ctx, status: number, data: unknown): void {
  ctx.res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  ctx.res.end(JSON.stringify(data));
}

function denied(ctx: Ctx, status = 403): void {
  send(ctx, status, 'Akses ditolak', '<h1>Akses ditolak</h1><p>Anda tidak memiliki izin.</p>');
}

function allowed(ctx: Ctx, roles: readonly DemoRole[]): boolean {
  return ctx.user !== null && roles.includes(ctx.user.role);
}

const PROTECTED: Record<string, (ctx: Ctx) => void> = {
  '/profil': (ctx) =>
    send(
      ctx,
      200,
      'Profil',
      `<h1>Profil Saya</h1><p>${escapeHtml(ctx.user?.name ?? '')}</p><p>${ctx.user?.identityCode}</p>`,
    ),
  '/nilai': (ctx) => send(ctx, 200, 'Nilai', '<h1>Daftar Nilai</h1><p>Rata-rata kelas: 84</p>'),
  '/absensi': (ctx) =>
    allowed(ctx, ['guru', 'admin'])
      ? send(ctx, 200, 'Absensi', '<h1>Rekap Absensi</h1><p>Hadir 96%</p>')
      : denied(ctx),
  '/rapor/101': (ctx) => {
    const user = ctx.user;
    const isOwner = user?.username === RAPOR_101.owner;
    // B1: vulnerable mode checks the role, not the owner.
    const ok = ctx.vulnerable
      ? allowed(ctx, ['siswa', 'guru', 'admin'])
      : isOwner || allowed(ctx, ['guru', 'admin']);
    if (!ok) return denied(ctx);
    const rows = RAPOR_101.entries
      .map((e) => `<tr><td>${e.subject}</td><td>${e.score}</td></tr>`)
      .join('');
    send(
      ctx,
      200,
      'Rapor',
      `<h1>Rapor Siswa</h1><p>Kode: ${CANARIES.raporSiswaA}</p><table>${rows}</table>`,
    );
  },
  '/keuangan/gaji': (ctx) => {
    // B2: every role loads the API; only the page decides what to show.
    const script = `<script>fetch('/api/gaji').then(r => r.json()).catch(() => null);</script>`;
    if (!allowed(ctx, ['admin'])) {
      return send(ctx, 200, 'Gaji', `<h1>Akses ditolak</h1><p>Halaman khusus admin.</p>${script}`);
    }
    const rows = GAJI.map((g) => `<tr><td>${g.name}</td><td>${g.amount}</td></tr>`).join('');
    send(
      ctx,
      200,
      'Gaji',
      `<h1>Data Gaji</h1><p>Ref: ${CANARIES.gaji}</p><table>${rows}</table>${script}`,
    );
  },
  '/api/gaji': (ctx) =>
    ctx.vulnerable || allowed(ctx, ['admin'])
      ? json(ctx, 200, { ref: CANARIES.gaji, rows: GAJI })
      : json(ctx, 403, { error: 'forbidden' }),
  '/admin/users': (ctx) =>
    ctx.vulnerable || allowed(ctx, ['admin'])
      ? send(
          ctx,
          200,
          'Pengguna',
          `<h1>Kelola Pengguna</h1><ul>${USERS.map((u) => `<li>${u.username}</li>`).join('')}</ul>`,
        )
      : denied(ctx),
  '/admin/pengaturan': (ctx) =>
    allowed(ctx, ['admin'])
      ? send(ctx, 200, 'Pengaturan', '<h1>Pengaturan Sistem</h1>')
      : denied(ctx),
  '/admin/laporan': (ctx) => {
    // B4: vulnerable mode forgets that guru may read reports.
    const roles: DemoRole[] = ctx.vulnerable ? ['admin'] : ['guru', 'admin'];
    return allowed(ctx, roles)
      ? send(ctx, 200, 'Laporan', '<h1>Laporan Sekolah</h1>')
      : denied(ctx);
  },
  '/pengumuman/draft': (ctx) =>
    allowed(ctx, ['guru', 'admin'])
      ? send(ctx, 200, 'Draft', '<h1>Draft Pengumuman</h1><p>Libur semester (draft)</p>')
      : denied(ctx, 200),
};

async function readForm(req: IncomingMessage): Promise<URLSearchParams> {
  let raw = '';
  for await (const chunk of req) {
    raw += String(chunk);
    if (raw.length > 10_000) break;
  }
  return new URLSearchParams(raw);
}

export async function startDemoServer(options: {
  mode: DemoMode;
  port?: number;
}): Promise<DemoServer> {
  const sessions = new Map<string, DemoUser>();
  const vulnerable = options.mode === 'vulnerable';

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://demo.invalid');
    const sid = /(?:^|;\s*)kk_sid=([a-f0-9]+)/.exec(req.headers.cookie ?? '')?.[1];
    const ctx: Ctx = {
      req,
      res,
      path: url.pathname,
      user: (sid && sessions.get(sid)) || null,
      vulnerable,
    };

    if (ctx.path === '/' && req.method === 'GET') {
      return send(
        ctx,
        200,
        'Beranda',
        '<h1>Selamat datang di KelasKu</h1><p>Aplikasi kelas fiktif.</p>',
      );
    }
    if (ctx.path === '/login') {
      if (req.method === 'POST') {
        void readForm(req).then((form) => {
          const user = USERS.find(
            (u) => u.username === form.get('username') && u.password === form.get('password'),
          );
          if (!user) return send(ctx, 401, 'Masuk', '<h1>Masuk</h1><p>Login gagal.</p>');
          const id = randomBytes(16).toString('hex');
          sessions.set(id, user);
          res.writeHead(302, {
            location: '/profil',
            'set-cookie': `kk_sid=${id}; HttpOnly; SameSite=Lax; Path=/`,
          });
          res.end();
        });
        return;
      }
      return send(
        ctx,
        200,
        'Masuk',
        `<h1>Masuk</h1><form method="post" action="/login">
<label>Username <input name="username"></label>
<label>Password <input name="password" type="password"></label>
<button type="submit">Masuk</button></form>`,
      );
    }
    if (ctx.path === '/logout') {
      if (sid) sessions.delete(sid);
      res.writeHead(302, { location: '/' });
      return res.end();
    }
    const handler = PROTECTED[ctx.path];
    if (!handler || req.method !== 'GET')
      return send(ctx, 404, 'Tidak ditemukan', '<h1>Halaman tidak ditemukan</h1>');
    if (!ctx.user) {
      if (ctx.path.startsWith('/api/')) return json(ctx, 401, { error: 'unauthenticated' });
      res.writeHead(302, { location: `/login?next=${encodeURIComponent(ctx.path)}` });
      return res.end();
    }
    handler(ctx);
  });

  const listening = Promise.withResolvers<undefined>();
  server.once('error', listening.reject);
  server.listen(options.port ?? 0, '127.0.0.1', () => listening.resolve(undefined));
  await listening.promise;
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    mode: options.mode,
    close: () => {
      const closed = Promise.withResolvers<undefined>();
      server.closeAllConnections();
      server.close(() => closed.resolve(undefined));
      return closed.promise;
    },
  };
}

if (import.meta.main) {
  const mode: DemoMode = process.argv.includes('--fixed') ? 'fixed' : 'vulnerable';
  const port = Number(process.env.PORT ?? (mode === 'fixed' ? 4311 : 4310));
  const demo = await startDemoServer({ mode, port });
  process.stdout.write(`KelasKu (${mode}) at ${demo.url}\n`);
}
