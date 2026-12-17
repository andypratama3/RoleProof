# RoleProof

**Login sebagai semua orang. Buktikan siapa bisa membuka apa.**

RoleProof adalah alat baris perintah untuk menguji hak akses aplikasi web yang berjalan **di komputer
Anda sendiri**. RoleProof login sebagai setiap akun tes (actor), membuka setiap halaman (route) di
Chromium, lalu mencatat untuk setiap sel route × actor apakah akses terbuka atau tertutup — lengkap
dengan screenshot, status HTTP, URL akhir, dan kode alasan. Dari hasil itu dibuat laporan Word
(Indonesia dan Inggris), laporan HTML, dan prompt perbaikan untuk coding agent.

> Hasil ini hanya berlaku untuk halaman, akun, data, dan waktu yang tercantum. Hasil ini bukan
> jaminan bahwa aplikasi bebas celah.

## Yang bukan RoleProof

- Bukan pentest lengkap dan bukan sertifikat keamanan.
- Tidak pernah menguji server produksi atau staging publik: hanya `localhost`, `127.0.0.1`, `[::1]`,
  `*.localhost`, dan `*.test` yang resolve ke loopback. Tidak ada flag untuk melewati aturan ini.
- Tidak melakukan brute force, fuzzing, SQL injection, atau bypass CAPTCHA. Tidak menekan tombol dan
  tidak menguji aksi tulis, hapus, atau bayar.
- Tidak ada akun cloud, telemetri, atau unggahan data.

## Kebutuhan

- Node.js 22.18 atau lebih baru
- Playwright Chromium: `npx playwright install chromium`

Sudah diuji di: **macOS 26 (Apple Silicon), Node.js 26.15**. Platform lain belum diuji.

## Instalasi (build lokal — paket npm belum dipublikasikan)

```bash
npm install
npm run build
npm pack                      # menghasilkan roleproof-0.1.0.tgz
npm install -g ./roleproof-0.1.0.tgz
npx playwright install chromium
```

## Mulai cepat: demo

```bash
roleproof demo            # KelasKu versi rentan: 42 OK, 7 LEAK, 1 BLOCKED (exit 1)
roleproof demo --fixed    # versi yang sudah diperbaiki: 50 OK (exit 0)
roleproof demo --live     # sama, dengan grid langsung di browser
roleproof report          # DOCX (ID + EN), HTML, dan fix-prompt.md untuk run terakhir
```

KelasKu memiliki 5 actor (`tamu`, `siswa_a`, `siswa_b`, `guru`, `admin`), 10 route, dan 4 celah yang
dibuat sengaja: siswa membuka rapor siswa lain (B1), halaman gaji menampilkan "Akses ditolak" padahal
API-nya mengirim data ke semua user login (B2), menu admin disembunyikan tetapi URL-nya terbuka (B3),
dan guru ditolak dari laporan yang seharusnya boleh dibuka (B4). Semua data fiktif.

## Aplikasi Anda sendiri

```bash
roleproof init            # roleproof.config.yaml, roleproof.policy.yaml, .env.roleproof (+ .gitignore)
# sunting file: actor, selector login, route, harapan akses, marker/canary
roleproof doctor          # PASS / WARN / FAIL beserta langkah perbaikan
roleproof approve         # persetujuan manusia di terminal interaktif
roleproof run --live
roleproof report
```

- **Kredensial** dibaca dari environment variable yang namanya ditulis di config (`usernameEnv`,
  `passwordEnv`), biasanya diisi di `.env.roleproof`. Password literal di config ditolak.
- **Marker** adalah teks terlihat yang membuktikan halaman tampil. **Canary** adalah teks unik yang
  Anda sisipkan ke data tes (mis. `RP-CANARY-RAPOR-A`); canary yang ditemukan di halaman *atau di
  respons jaringan same-origin mana pun* adalah bukti terkuat dan menangkap data yang disembunyikan UI.
- **Persetujuan**: hash SHA-256 policy ternormalisasi (route, harapan, evidence, actor, role, target)
  disimpan di `.roleproof/approval.json`. Perubahan apa pun membuat hasil kembali **PRELIMINARY**.
  Persetujuan TTY adalah pembatas prosedur, bukan kontrol keamanan: siapa pun yang punya akses shell
  tetap bisa mengubah file.

### Discovery

```bash
roleproof discover                          # deteksi stack otomatis, lalu daftar route
roleproof discover --write                  # sama, sekaligus digabung ke policy (route baru = deny)
roleproof discover --stack nextjs           # App Router app/**/page.* + Pages Router pages/**
roleproof discover --stack node             # Express, Hono, Fastify, Koa Router, controller NestJS
roleproof discover --stack openapi          # openapi/swagger .json/.yaml di proyek
roleproof discover --stack laravel          # bertanya dulu: menjalankan `php artisan route:list --json`
roleproof discover --stack manual --file routes.yaml
```

Semua adapter membaca file proyek itu sendiri: `auto` memeriksa `package.json`, `composer.json`,
folder Next.js, dan dokumen OpenAPI/Swagger, lalu menampilkan hasil deteksinya (`detectedBy` pada
`--json`). Adapter Node memakai parser TypeScript dan tidak pernah mengeksekusi kode; ia mengikuti
`app.use('/admin', router)` ke file lain dan menghitung `basePath()` milik tiap router. Tidak ada
yang ditentukan sebelumnya: path, nama route, dan prefix mount semuanya berasal dari proyek.

Route dinamis (`[id]`, `{user}`) ditandai `NEEDS_FIXTURE`; path berisiko (logout, delete, pay, reset,
…) tidak pernah dibuka otomatis. Untuk sengaja menguji route GET seperti itu, tulis path persisnya di
`access.allowRiskyPaths`.

### Uji ulang dan bandingkan

```bash
roleproof run --from <run-id> --only-failed   # hanya menguji ulang sel LEAK, BLOCKED, dan REVIEW
roleproof compare <run-id-lama> <run-id-baru> # fixed / regressed / unchanged / changed / new / removed
roleproof clean --keep 5                      # pratinjau; tambah --yes untuk menghapus run lama
```

## Grid langsung, replay, dan editor policy

```bash
roleproof run --live          # grid langsung + editor policy (draft)
roleproof replay [run-id]     # putar ulang run.json, label REPLAY selalu tampil
```

Server UI hanya bind ke `127.0.0.1` dengan port acak. Terminal mencetak tautan sekali pakai
(`?token=…`); token dipindah ke cookie HttpOnly SameSite=Strict lalu dihapus dari address bar.
`--no-open` hanya mencetak tautan. Tambahkan `?record=1` untuk tampilan rekam 9:16 (1080×1920).
Layar: grid (klik sel untuk detail dan screenshot), Policy (ubah allow/deny dan marker; menyimpan
selalu membuat draft dan membatalkan persetujuan — tidak ada tombol approve), dan Compare (fixed,
regressed, changed, new, removed). UI membutuhkan `npm run build:ui` bila dijalankan dari source.

## Outcome dan exit code

| Harapan | Verdict | Outcome |
|---|---|---|
| allow | ALLOW | OK |
| deny | DENY | OK |
| deny | ALLOW | **LEAK** |
| allow | DENY | **BLOCKED** |
| apa pun | INCONCLUSIVE / ERROR | REVIEW |
| tidak dijalankan | – | NOT_TESTED |

Exit: `0` semua OK dan disetujui · `1` LEAK/BLOCKED dan disetujui · `2` REVIEW, NOT_TESTED, dibatalkan,
atau preliminary · `3` config tidak valid atau aturan keamanan · `4` kesalahan internal. Prioritas:
4 > 3 > 1 > 2 > 0. `--json` mencetak tepat satu dokumen JSON di stdout; log masuk ke stderr.

## Agent AI (MCP)

`roleproof mcp` menyediakan 7 tool lewat stdio: `roleproof_status`, `roleproof_discover`,
`roleproof_write_draft`, `roleproof_run`, `roleproof_get_run`, `roleproof_export_report`,
`roleproof_compare`. **Tidak ada tool approve.** Skill agent ada di `skills/roleproof/SKILL.md`.

- **Claude Code**: repo ini adalah plugin (`.claude-plugin/`, `.mcp.json` menunjuk build lokal
  `dist/src/cli/index.js`).
- **OpenCode / OMP**: `roleproof skill-install` menyalin skill ke `.agents/skills/roleproof/SKILL.md`
  (menampilkan tujuan sebelum menulis). Format config MCP berbeda antarversi — cek `opencode --version`
  dan dokumentasi versi itu. Untuk OMP, `.omp/mcp.json` adalah petunjuk komunitas, belum diverifikasi.

## File

`.roleproof/runs/<run-id>/run.json` (ditulis atomik), `screenshots/*.png` (di-mask, hash SHA-256
dicatat), `report/` — file 0600, folder 0700. Tidak ada yang diunggah. Lihat `SECURITY.md` untuk daftar
lengkap pengaman dan batasan.
