# Requirements Document

## Introduction

RoleProof adalah tool CLI dan browser automation untuk menguji hak akses (access control) aplikasi web lokal. Tool ini bekerja dengan cara login sebagai setiap jenis pengguna (actor), mengunjungi setiap halaman (route), dan membuktikan siapa yang bisa membuka apa. Hasil pengujian disajikan dalam laporan Microsoft Word yang lengkap dengan screenshot sebagai bukti testing black box.

###Tujuan Produk

RoleProof dirancang untuk:

1. **Mempercepat Pengujian Akses**: Menghilangkan kebutuhan login/logout manual berulang kali untuk menguji setiap kombinasi pengguna dan halaman
2. **Mendeteksi Kebocoran Akses**: Menemukan halaman atau data yang dapat diakses oleh pengguna yang seharusnya tidak memiliki hak akses
3. **Menghasilkan Dokumentasi Otomatis**: Membuat laporan Word yang siap diserahkan kepada klien atau digunakan untuk bab pengujian skripsi
4. **Menjamin Keamanan Lokal**: Hanya bekerja pada aplikasi lokal untuk mencegah pengujian tidak sah ke server produksi

### Target Pengguna

| Segmen | Kebutuhan Utama | Hasil yang Diharapkan |
|--------|-----------------|----------------------|
| Developer dengan AI agent | Memastikan hak akses sebelum rilis | Daftar kebocoran dan prompt perbaikan |
| Freelancer atau agency | Serah terima ke klien | Laporan bukti tes yang rapi |
| Mahasiswa | Bab pengujian black box untuk tugas akhir | Tabel Word dari tes yang sungguh dijalankan |
| QA tim kecil | Regresi hak akses setelah perubahan code | Perbandingan sebelum dan sesudah |

### Ruang Lingkup

**Termasuk dalam v1:**
- Testing akses halaman GET yang dapat diakses browser
- Login form authentication
- Deteksi kebocoran data via DOM dan network response
- Laporan Word (Bahasa Indonesia dan Inggris)
- Support untuk Laravel dan Next.js App Router
- MCP server untuk integrasi dengan AI agent
- Testing lokal dengan target loopback only

**Tidak Termasuk dalam v1:**
- Pengujian API endpoint yang tidak dikunjungi halaman
- Testing aksi tulis (POST, PUT, DELETE, PATCH)
- OAuth, MFA, atau magic link authentication
- Testing server staging atau produksi
- Brute force, fuzzing, atau SQL injection
- Sertifikat keamanan atau pentest lengkap

### Batasan dan Disclaimer

Semua laporan harus menyertakan disclaimer berikut:

**Bahasa Indonesia:**
"Hasil ini hanya berlaku untuk halaman, akun, data, dan waktu yang tercantum. Hasil ini bukan jaminan bahwa aplikasi bebas celah."

**English:**
"These results cover only the listed pages, accounts, data and time. They do not prove that the application is free of vulnerabilities."

## Glossary

| Istilah | Definisi |
|---------|----------|
| **Actor** | Satu akun tes nyata dengan credentials yang valid, misalnya `siswa_a`. Dua actor dapat memiliki role yang sama tetapi identitas berbeda. |
| **Role** | Kelompok izin atau tipe pengguna, misalnya `siswa`, `guru`, atau `admin`. |
| **Route** | Satu halaman GET yang diuji, termasuk parameter yang sudah diisi, misalnya `/rapor/101`. |
| **Policy** | Spesifikasi harapan akses per kombinasi route dan actor: `allow` (boleh akses) atau `deny` (harus ditolak). |
| **Canary** | Teks unik yang disisipkan pada data tes dan hanya boleh dilihat oleh actor tertentu. Canary digunakan untuk mendeteksi kebocoran data bahkan ketika UI menyembunyikannya. |
| **Marker** | Teks yang menandai bahwa halaman terlindungi berhasil ditampilkan, misalnya "Rapor Siswa". |
| **Observation** | Fakta yang dikumpulkan dari browser saat mengunjungi route: status HTTP, URL akhir, marker visible, canary detected, dll. |
| **Verdict** | Keputusan akses aktual berdasarkan observation: `ALLOW` (terbuka), `DENY` (tertutup), `INCONCLUSIVE` (tidak jelas), atau `ERROR` (target bermasalah). |
| **Outcome** | Hasil perbandingan verdict dengan policy: `OK` (sesuai harapan), `LEAK` (bocor), `BLOCKED` (salah tolak), `REVIEW` (perlu ditinjau), atau `NOT_TESTED` (tidak diuji). |
| **Loopback** | Alamat jaringan yang hanya dapat diakses dari komputer yang sama: `localhost`, `127.0.0.1`, `[::1]`, `*.localhost`, `*.test`. |
| **Guard** | Komponen yang memblokir request berbahaya (non-loopback, write operations, WebSocket, dll) di level browser. |
| **Approval** | Persetujuan eksplisit dari manusia melalui terminal interaktif bahwa policy sudah benar dan siap diuji. |
| **Preliminary** | Status hasil tes yang belum disetujui; hasil masih berupa draft dan tidak boleh disebut sebagai temuan terbukti. |

## Requirements

### Requirement 1: Command Line Interface

#### User Story
Sebagai pengguna RoleProof, saya ingin menjalankan berbagai perintah melalui terminal agar saya dapat mengontrol proses testing dari inisialisasi hingga pembuatan laporan.

#### Acceptance Criteria

1.1 THE system SHALL menyediakan perintah `roleproof demo` yang menjalankan aplikasi demo rentan

1.2 THE system SHALL menyediakan perintah `roleproof demo --fixed` yang menjalankan aplikasi demo yang sudah diperbaiki

1.3 THE system SHALL menyediakan perintah `roleproof run` yang menjalankan test execution berdasarkan policy yang telah disetujui

1.4 WHEN pengguna menjalankan `roleproof run --live`, THE system SHALL membuka live grid UI di browser

1.5 THE system SHALL menyediakan perintah `roleproof report` yang membuat laporan DOCX dan HTML dari run terakhir

1.6 THE system SHALL menyediakan perintah `roleproof approve` yang meminta persetujuan policy melalui TTY interaktif

1.7 IF `roleproof approve` dipanggil di non-TTY environment, THEN THE system SHALL menolak dengan exit code 3

1.8 THE system SHALL menyediakan perintah `roleproof doctor` yang memeriksa environment dan konfigurasi

1.9 THE system SHALL menyediakan perintah `roleproof init` yang membuat file konfigurasi template

1.10 IF file konfigurasi sudah ada, THEN `roleproof init` SHALL menolak overwrite kecuali flag `--force` diberikan

1.11 THE system SHALL menyediakan perintah `roleproof discover` yang menemukan route dari aplikasi target

1.12 THE system SHALL menyediakan perintah `roleproof compare <old> <new>` yang membandingkan dua hasil run

1.13 THE system SHALL menyediakan perintah `roleproof clean` yang menghapus artifact run lama

1.14 WHEN `roleproof clean` dipanggil tanpa konfirmasi, THE system SHALL menampilkan preview file yang akan dihapus

1.15 THE system SHALL menyediakan perintah `roleproof mcp` yang menjalankan MCP server via stdio

1.16 WHERE flag `--json` diberikan pada perintah yang mendukungnya, THE system SHALL mencetak output JSON valid ke stdout dan log ke stderr

### Requirement 2: Configuration Management

#### User Story
Sebagai pengguna RoleProof, saya ingin mendefinisikan target aplikasi, actor, dan policy dalam file konfigurasi agar pengujian dapat direproduksi dan dikustomisasi sesuai kebutuhan proyek.

#### Acceptance Criteria

2.1 THE system SHALL membaca konfigurasi dari file `roleproof.config.yaml`

2.2 THE system SHALL membaca policy dari file `roleproof.policy.yaml`

2.3 THE system SHALL memvalidasi semua file YAML dengan Zod schema

2.4 IF file YAML mengandung field yang tidak dikenal, THEN THE system SHALL menolak dengan pesan error yang menunjukkan lokasi field tersebut

2.5 THE config file SHALL mengandung target baseUrl yang harus berupa loopback address

2.6 THE system SHALL menolak target baseUrl yang bukan loopback dengan exit code 3

2.7 THE config file SHALL mengandung array actors dengan minimal satu actor

2.8 WHERE actor menggunakan form authentication, THE actor SHALL memiliki `usernameEnv` dan `passwordEnv`

2.9 THE system SHALL membaca credentials dari environment variable, bukan dari config file

2.10 IF config file mengandung password literal, THEN THE system SHALL menolak dengan error

2.11 THE system SHALL membaca file `.env.roleproof` jika ada

2.12 THE policy file SHALL mengandung array routes dengan definisi expectation untuk setiap actor

2.13 IF route tidak memiliki expectation untuk suatu actor, THEN THE system SHALL menghasilkan NOT_TESTED untuk kombinasi tersebut

2.14 WHERE route adalah protected route (bukan public), THE route SHALL memiliki marker atau canary

2.15 THE system SHALL menghitung hash SHA-256 dari policy yang dinormalisasi

2.16 THE policy hash SHALL mencakup: routes, expectations, evidence, actors, roles, dan target origin

2.17 IF policy berubah setelah disetujui, THEN approval status SHALL dibatalkan

2.18 THE system SHALL menyimpan approval record di `.roleproof/approval.json` dengan permission 0600

### Requirement 3: Security and Safety

#### User Story
Sebagai pengguna RoleProof, saya ingin tool ini hanya bekerja pada aplikasi lokal dan tidak pernah mengirim data sensitif keluar agar saya dapat menguji aplikasi dengan aman tanpa risiko kebocoran data atau pengujian tidak sah ke server produksi.

#### Acceptance Criteria

3.1 THE system SHALL hanya mengizinkan target dengan hostname: `localhost`, `127.0.0.1`, `[::1]`, `*.localhost`, atau `*.test`

3.2 THE system SHALL melakukan DNS resolution untuk memverifikasi bahwa hostname resolve ke alamat loopback

3.3 IF redirect mengarah ke hostname non-loopback, THEN THE request SHALL diblokir

3.4 THE system SHALL memblokir URL yang mengandung username atau password

3.5 THE system SHALL memblokir skema selain `http` dan `https`

3.6 WHERE database URL pada `.env` target bukan loopback, THEN `roleproof doctor` SHALL memberikan WARNING

3.7 WHERE database URL pada `. env` target bukan loopback dan run dijalankan, THEN THE system SHALL meminta konfirmasi TTY khusus

3.8 IF konfirmasi database tidak diberikan pada non-interactive mode, THEN THE system SHALL menolak dengan exit code 3

3.9 AFTER login phase selesai, THE system SHALL hanya mengizinkan method GET, HEAD, dan OPTIONS

3.10 THE system SHALL memblokir POST, PUT, DELETE, dan PATCH setelah login

3.11 WHERE path POST ada di whitelist `readOnlyPosts`, THE system SHALL mengizinkannya dengan menampilkan warning

3.12 THE system SHALL memblokir WebSocket connections

3.13 THE system SHALL memblokir service worker registration

3.14 THE system SHALL memblokir popup windows dan downloads

3.15 WHERE request menuju `assetHosts`, THE system SHALL mengizinkan GET untuk CSS, font, dan image saja

3.16 WHERE request menuju `assetHosts`, THE system SHALL menghapus cookies dan authorization headers

3.17 THE system SHALL memblokir request ke hostname non-loopback

3.18 THE system SHALL melewati route dengan path yang terlihat berisiko: `/logout`, `/delete`, `/destroy`, `/remove`, `/pay`, `/checkout`, `/impersonate`, `/sync`, `/cron`, `/reset`, `/seed`, `/migrate`

3.19 THE system SHALL tidak mencatat password, cookies, authorization headers, atau form input

3.20 THE system SHALL tidak menyimpan storageState browser ke disk

3.21 THE system SHALL menghapus query string dan fragment dari URL di logs dan reports

3.22 WHERE screenshot mask gagal, THE system SHALL tidak menyimpan screenshot dan mencatat alasan

3.23 THE files di `.roleproof/` SHALL memiliki permission 0600 (files) dan 0700 (directories) pada sistem yang mendukung

3.24 THE system SHALL meng-escape semua teks dari target aplikasi sebelum memasukkan ke HTML report

3.25 THE UI server SHALL hanya bind ke `127.0.0.1` dengan port acak

3.26 THE UI server SHALL menggunakan session token untuk autentikasi

3.27 THE UI server SHALL memindahkan token dari URL ke HttpOnly SameSite=Strict cookie

3.28 THE UI server SHALL memvalidasi header Host dan Origin

3.29 THE UI server SHALL menerapkan Content-Security-Policy tanpa external scripts

3.30 THE system SHALL mencegah path traversal pada akses file bukti

### Requirement 4: Test Execution Engine

#### User Story
Sebagai pengguna RoleProof, saya ingin tool ini menjalankan pengujian secara otomatis dengan login sebagai setiap actor, mengunjungi setiap route, dan mengumpulkan bukti akses agar saya mendapatkan hasil yang akurat dan dapat dipercaya.

#### Acceptance Criteria

4.1 THE system SHALL membuat isolated browser context untuk setiap actor

4.2 THE system SHALL tidak berbagi cookies atau session storage antar-actor

4.3 THE system SHALL melakukan login untuk actor dengan auth type `form`

4.4 WHEN login dilakukan, THE system SHALL mengisi form dengan selector yang didefinisikan di config

4.5 THE system SHALL memverifikasi identitas actor sebelum memulai testing

4.6 THE system SHALL memverifikasi identitas actor setelah testing selesai

4.7 WHERE identitas actor tidak valid, THE verdict untuk semua routes actor tersebut SHALL menjadi INCONCLUSIVE dengan reason `SESSION_INVALID`

4.8 THE system SHALL menjalankan actors secara paralel sesuai dengan `execution.concurrency`

4.9 THE system SHALL menjalankan routes secara berurutan di dalam setiap actor

4.10 WHERE `execution.settleMs` > 0, THE system SHALL menunggu antar-request

4.11 THE system SHALL menavigasi ke setiap route dengan timeout sesuai `execution.navigationTimeoutMs`

4.12 THE system SHALL menunggu hingga state `networkidle` sebelum mengumpulkan observation

4.13 THE system SHALL mengumpulkan observation: status, URL akhir, redirect chain, marker visible, deny text visible, canary in DOM, canary in network, blocked requests, error, dan duration

4.14 THE system SHALL mencari canary di DOM dengan text search

4.15 THE system SHALL mencari canary di response body untuk request same-origin dengan type document, JSON, HTML, atau text

4.16 THE system SHALL membatasi inspeksi response body hingga 2MB

4.17 WHERE response body melebihi 2MB atau gagal dibaca, THE system SHALL mencatat `bodyInspection: incomplete`

4.18 THE system SHALL menangkap screenshot dengan masking selector sesuai `report.maskSelectors`

4.19 THE system SHALL menyimpan screenshot dengan nama yang mencakup actor ID dan route ID

4.20 THE system SHALL menyimpan hash SHA-256 dari screenshot

4.21 THE system SHALL menghitung verdict berdasarkan observation menggunakan verdict engine deterministik

4.22 THE system SHALL menghitung outcome berdasarkan verdict dan expectation

4.23 THE system SHALL menyimpan semua data ke `run.json` dengan schema version 1

4.24 WHERE run dibatalkan dengan Ctrl+C, THE system SHALL menutup semua browser contexts

4.25 WHERE run dibatalkan, THE system SHALL menyimpan run dengan state `cancelled`

4.26 THE system SHALL mencatat Git commit hash dan dirty status jika Git tersedia

4.27 THE system SHALL menulis `run.json` secara atomik menggunakan temp file dan rename

### Requirement 5: Verdict Computation

#### User Story
Sebagai pengguna RoleProof, saya ingin tool ini menentukan apakah akses dibuka atau ditutup berdasarkan fakta yang terukur (status HTTP, canary, marker, dll) tanpa tebakan AI agar hasil dapat dipercaya dan konsisten.

#### Acceptance Criteria

5.1 THE verdict computation SHALL menggunakan pure function tanpa side effects

5.2 THE verdict engine SHALL tidak melakukan browser access, file I/O, atau LLM calls

5.3 WHERE observation sama, THE verdict SHALL selalu sama (deterministic)

5.4 THE verdict engine SHALL mengikuti priority order dari 13 rules yang didefinisikan

5.5 WHERE session invalid, THE verdict SHALL menjadi INCONCLUSIVE dengan reason `SESSION_INVALID`

5.6 WHERE canary ditemukan di DOM atau network, THE verdict SHALL menjadi ALLOW dengan reason `CANARY_EXPOSED`

5.7 WHERE canary ditemukan di DOM, THE evidence channel SHALL menjadi `dom`

5.8 WHERE canary ditemukan di network, THE evidence channel SHALL menjadi `network`

5.9 WHERE target error (5xx, timeout, connection failed), THE verdict SHALL menjadi ERROR dengan reason `TARGET_ERROR`

5.10 WHERE body inspection incomplete dan route memiliki canary, THE verdict SHALL menjadi INCONCLUSIVE dengan reason `BODY_INCOMPLETE`

5.11 WHERE critical request diblokir dan marker tidak visible, THE verdict SHALL menjadi INCONCLUSIVE dengan reason `GUARD_BLOCKED`

5.12 THE request SHALL dianggap critical jika resource type adalah document, script, fetch, atau xhr

5.13 WHERE status adalah 401 atau 403, THE verdict SHALL menjadi DENY dengan reason `HTTP_DENIED`

5.14 WHERE URL akhir adalah login path, THE verdict SHALL menjadi DENY dengan reason `LOGIN_REDIRECT`

5.15 WHERE marker visible dan deny text visible, THE verdict SHALL menjadi INCONCLUSIVE dengan reason `MARKER_CONFLICT`

5.16 WHERE deny text visible, THE verdict SHALL menjadi DENY dengan reason `DENY_TEXT`

5.17 WHERE status adalah 404, THE verdict SHALL menjadi INCONCLUSIVE dengan reason `NOT_FOUND`

5.18 WHERE status 2xx, marker visible, dan route tidak memiliki canary, THE verdict SHALL menjadi ALLOW dengan reason `MARKER_VISIBLE`

5.19 WHERE status 2xx, marker visible, route memiliki canary, tetapi canary tidak ditemukan, THE verdict SHALL menjadi INCONCLUSIVE dengan reason `CANARY_MISSING`

5.20 WHERE tidak ada evidence yang jelas, THE verdict SHALL menjadi INCONCLUSIVE dengan reason `NO_EVIDENCE`

5.21 WHERE verdict adalah ALLOW dan expectation adalah allow, THE outcome SHALL menjadi OK

5.22 WHERE verdict adalah DENY dan expectation adalah deny, THE outcome SHALL menjadi OK

5.23 WHERE verdict adalah ALLOW dan expectation adalah deny, THE outcome SHALL menjadi LEAK

5.24 WHERE verdict adalah DENY dan expectation adalah allow, THE outcome SHALL menjadi BLOCKED

5.25 WHERE verdict adalah ERROR atau INCONCLUSIVE, THE outcome SHALL menjadi REVIEW

5.26 AFTER semua cells dihitung, THE system SHALL menerapkan positive control check

5.27 THE positive control check SHALL mencari minimal satu verdict ALLOW per route

5.28 WHERE route tidak memiliki verdict ALLOW dan semua cells adalah DENY, THE outcome untuk cells tersebut SHALL berubah menjadi REVIEW dengan suffix reason `+BASELINE_UNPROVEN`

5.29 WHERE policy status adalah preliminary, THE system SHALL menambahkan label PRELIMINARY ke semua hasil

5.30 WHERE policy status adalah preliminary, THE system SHALL tidak menyebut outcome LEAK atau BLOCKED sebagai "temuan terbukti"

### Requirement 6: Report Generation

#### User Story
Sebagai pengguna RoleProof, saya ingin mendapatkan laporan Word yang lengkap dan siap diserahkan kepada klien atau digunakan untuk dokumentasi agar saya tidak perlu menyusun hasil tes secara manual.

#### Acceptance Criteria

6.1 THE system SHALL membuat laporan dalam format DOCX untuk bahasa Indonesia

6.2 THE system SHALL membuat laporan dalam format DOCX untuk bahasa Inggris

6.3 THE system SHALL membuat laporan dalam format HTML

6.4 THE DOCX report SHALL mengandung sampul dengan nama produk, target, waktu, run ID, commit hash, dan status policy

6.5 WHERE policy status adalah preliminary, THE sampul SHALL memiliki label [PRELIMINARY]

6.6 THE DOCX report SHALL mengandung disclaimer wajib sesuai bahasa laporan

6.7 THE DOCX report SHALL mengandung ringkasan jumlah hasil: total, OK, LEAK, BLOCKED, REVIEW, NOT_TESTED

6.8 THE ringkasan jumlah SHALL dihitung dari array `cells`, bukan diklaim tanpa bukti

6.9 THE DOCX report SHALL mengandung daftar actors dan environment info

6.10 THE DOCX report SHALL mengandung matriks akses dengan rows=routes dan columns=actors

6.11 THE DOCX report SHALL mengandung tabel black box testing dengan kolom: No, Skenario, Aktor, Langkah uji, Hasil diharapkan, Hasil aktual, Kesimpulan, Bukti

6.12 THE tabel black box testing SHALL mencakup semua cells termasuk NOT_TESTED

6.13 THE kolom Kesimpulan SHALL memakai: "Sesuai" untuk OK, "Tidak sesuai" untuk LEAK/BLOCKED, "Perlu ditinjau" untuk REVIEW, "Tidak diuji" untuk NOT_TESTED

6.14 THE DOCX report SHALL mengandung detail findings untuk setiap LEAK, BLOCKED, dan REVIEW dengan screenshot

6.15 THE DOCX report SHALL mengandung daftar NOT_TESTED beserta alasannya

6.16 THE DOCX report SHALL mengandung appendix dengan hash bukti dan versi tool

6.17 THE DOCX document SHALL menggunakan format A4

6.18 THE DOCX document SHALL menggunakan table landscape untuk matriks lebar

6.19 THE DOCX document SHALL mengulang header table pada halaman baru

6.20 THE DOCX document SHALL mencegah row terpotong di tengah

6.21 THE DOCX document SHALL menggunakan built-in Word heading styles

6.22 THE table dan caption SHALL dapat diedit oleh user

6.23 THE images SHALL memiliki alt text untuk accessibility

6.24 THE DOCX Indonesian report SHALL menggunakan font Times New Roman 12pt untuk body dan minimal 9pt untuk table

6.25 THE DOCX English report SHALL menggunakan font Arial 11pt

6.26 WHERE LibreOffice tersedia, THE system SHALL merender DOCX ke PDF dan melakukan visual check

6.27 THE system SHALL membuat file `fix-prompt.md` yang berisi fakta temuan dan instruksi perbaikan

6.28 THE fix prompt SHALL meminta coding agent memperbaiki server-side access control

6.29 THE fix prompt SHALL melarang solusi yang hanya menyembunyikan menu atau tombol

6.30 THE fix prompt SHALL menyarankan menambahkan automated tests

### Requirement 7: Discovery and Policy Management

#### User Story
Sebagai pengguna RoleProof, saya ingin tool dapat menemukan routes dari aplikasi Laravel atau Next.js secara otomatis dan mengusulkan policy awal agar saya tidak perlu menulis semua route secara manual.

#### Acceptance Criteria

7.1 THE system SHALL mendukung discovery untuk Laravel via `php artisan route:list --json`

7.2 WHERE Laravel discovery dipanggil, THE system SHALL meminta konfirmasi user karena perintah menjalankan bootstrap code

7.3 THE Laravel discovery SHALL mengambil route GET dengan nama dan middleware

7.4 THE Laravel discovery SHALL mengabaikan route debug, asset, dan risky actions

7.5 THE system SHALL mendukung discovery untuk Next.js App Router via filesystem scan

7.6 THE Next.js discovery SHALL memindai `app/**/page.*` dan `src/app/**/page.*`

7.7 THE Next.js discovery SHALL mengabaikan route groups, private folders, parallel routes, dan intercepting routes

7.8 WHERE route memiliki dynamic segment `[id]`, THE system SHALL menandainya sebagai `NEEDS_FIXTURE`

7.9 THE system SHALL mendukung manual route definition via YAML

7.10 THE system SHALL mendukung policy editor di UI untuk mengubah expectations

7.11 WHERE AI agent mengusulkan policy, THE source SHALL menjadi `inferred`

7.12 WHERE policy berasal dari AI, THE system SHALL menampilkan alasan singkat

7.13 WHERE policy berasal dari AI, THE status SHALL tetap draft hingga disetujui

7.14 THE AI agent SHALL tidak membuat canary palsu

7.15 THE canary SHALL berasal dari fixture tes yang disetujui user

### Requirement 8: Live Grid UI

#### User Story
Sebagai pengguna RoleProof, saya ingin melihat progres testing secara real-time dalam grid visual di browser agar saya dapat memantau hasil dan mengidentifikasi masalah dengan cepat.

#### Acceptance Criteria

8.1 THE system SHALL membuka live grid UI di browser saat `--live` flag diberikan

8.2 THE live grid SHALL menampilkan rows=routes dan columns=actors

8.3 THE live grid SHALL menerima update hasil via Server-Sent Events (SSE)

8.4 THE live grid SHALL menampilkan status cell: running, OK, LEAK, BLOCKED, REVIEW, ERROR, NOT_TESTED

8.5 WHERE cell diklik, THE system SHALL menampilkan detail modal dengan expectation, verdict, outcome, reason, status, URL, channel, screenshot

8.6 THE live grid SHALL menampilkan progress: cells completed / cells total

8.7 THE live grid SHALL menampilkan elapsed time

8.8 THE live grid SHALL menampilkan nama aplikasi dari config

8.9 WHERE policy status adalah preliminary, THE live grid SHALL menampilkan label PRELIMINARY

8.10 THE live grid SHALL menggunakan color palette: OK=green, LEAK=red, BLOCKED=orange, REVIEW=gray

8.11 THE status indicators SHALL menggunakan icon dan text, bukan warna saja (accessibility)

8.12 THE UI SHALL mendukung keyboard navigation

8.13 THE UI SHALL menghormati `prefers-reduced-motion`

8.14 THE UI SHALL diuji pada viewport 1440x900, 1024x768, dan 390x844

8.15 WHERE `?record=1` parameter diberikan, THE UI SHALL menampilkan recording mode layout 1080x1920

8.16 THE recording mode SHALL menampilkan maksimal 6 routes dan 5 actors per layar

8.17 THE recording mode SHALL menggunakan teks minimal setara 32px pada kanvas 1080px

8.18 WHERE LEAK pertama muncul di recording mode, THE UI SHALL memfokuskan cell dan menampilkan Expected: DENY, Actual: OPEN

8.19 THE recording mode SHALL menyisakan safe area: 220px atas, 360px bawah, 160px kanan untuk TikTok UI

8.20 THE animation SHALL maksimal 300ms dan tidak memperlambat test engine

8.21 WHERE mode adalah demo atau replay, THE label DEMO atau REPLAY SHALL selalu terlihat

### Requirement 9: MCP Integration

#### User Story
Sebagai AI coding agent, saya ingin mengakses RoleProof melalui Model Context Protocol agar saya dapat menjalankan testing akses dan membaca hasil sebagai bagian dari workflow development.

#### Acceptance Criteria

9.1 THE system SHALL menyediakan MCP server yang berjalan via stdio

9.2 THE MCP server SHALL menyediakan tool `roleproof_status` untuk membaca config, policy, dan run terakhir

9.3 THE MCP server SHALL menyediakan tool `roleproof_discover` untuk mencari kandidat routes

9.4 THE MCP server SHALL menyediakan tool `roleproof_write_draft` untuk menyimpan policy draft

9.5 WHERE `roleproof_write_draft` dipanggil, THE system SHALL membatalkan approval lama

9.6 THE MCP server SHALL menyediakan tool `roleproof_run` untuk memulai test execution

9.7 THE `roleproof_run` tool SHALL mengembalikan run ID segera tanpa menunggu completion

9.8 THE MCP server SHALL menyediakan tool `roleproof_get_run` untuk membaca progres atau hasil run

9.9 THE MCP server SHALL menyediakan tool `roleproof_export_report` untuk membuat laporan

9.10 THE MCP server SHALL menyediakan tool `roleproof_compare` untuk membandingkan dua runs

9.11 THE MCP tools SHALL tidak menyediakan approval mechanism (approval harus via TTY)

9.12 THE MCP server SHALL hanya menerima project root yang dipilih saat server dimulai

9.13 THE MCP tools SHALL tunduk pada semua security guards yang sama dengan CLI

9.14 THE stdout SHALL hanya berisi protokol MCP, logs harus ke stderr

### Requirement 10: Demo Application

#### User Story
Sebagai pengguna baru RoleProof, saya ingin dapat menjalankan demo dengan satu perintah tanpa konfigurasi agar saya dapat memahami cara kerja tool dan melihat contoh hasil pengujian.

#### Acceptance Criteria

10.1 THE system SHALL menyediakan demo application bernama "KelasKu"

10.2 THE demo SHALL memiliki dua mode: vulnerable dan fixed

10.3 THE demo vulnerable mode SHALL memiliki 7 bug yang disengaja menghasilkan LEAK

10.4 THE demo vulnerable mode SHALL memiliki 1 bug yang disengaja menghasilkan BLOCKED

10.5 THE demo fixed mode SHALL tidak memiliki LEAK atau BLOCKED (semua OK)

10.6 THE demo SHALL memiliki 10 routes dan 5 actors menghasilkan 50 total cells

10.7 THE demo actors SHALL terdiri dari: `tamu`, `siswa_a`, `siswa_b`, `guru`, `admin`

10.8 THE demo vulnerable mode SHALL menghasilkan hasil persis: 42 OK, 7 LEAK, 1 BLOCKED, 0 REVIEW

10.9 THE demo fixed mode SHALL menghasilkan hasil persis: 50 OK, 0 LEAK, 0 BLOCKED, 0 REVIEW

10.10 THE demo page footer SHALL menampilkan "DEMO: celah dibuat sengaja"

10.11 THE demo data SHALL menggunakan data fiktif tanpa nama sekolah, logo, atau data nyata

10.12 THE demo policy SHALL sudah disetujui untuk repo ini

10.13 THE golden test SHALL membandingkan setiap cell dan reasonCode, bukan hanya jumlah

10.14 THE Bug B1 SHALL: siswa_b dapat membuka rapor milik siswa_a

10.15 THE Bug B2 SHALL: Halaman gaji menampilkan "Akses ditolak" tetapi API mengirim canary ke semua user login

10.16 THE Bug B3 SHALL: Menu user admin disembunyikan tetapi URL terbuka bagi semua user login

10.17 THE Bug B4 SHALL: Guru ditolak dari halaman laporan yang seharusnya boleh dibuka

### Requirement 11: Exit Code and Error Handling

#### User Story
Sebagai pengguna RoleProof atau CI/CD pipeline, saya ingin tool menggunakan exit code yang konsisten agar saya dapat menentukan status hasil testing tanpa parsing output text.

#### Acceptance Criteria

11.1 THE system SHALL menggunakan exit code 0 jika semua cells OK dan policy approved

11.2 THE system SHALL menggunakan exit code 1 jika ada LEAK atau BLOCKED dan policy approved

11.3 THE system SHALL menggunakan exit code 2 jika ada REVIEW, NOT_TESTED, run cancelled, atau policy preliminary

11.4 THE system SHALL menggunakan exit code 3 jika config invalid atau security rule blocked

11.5 THE system SHALL menggunakan exit code 4 jika terjadi internal RoleProof error

11.6 WHERE multiple conditions terjadi, THE system SHALL menggunakan exit code dengan prioritas tertinggi: 4 > 3 > 1 > 2 > 0

11.7 THE error message untuk ValidationError SHALL menampilkan field dan value yang bermasalah

11.8 THE error message untuk SecurityError SHALL menampilkan rule dan target yang diblokir

11.9 THE error message untuk ConfigError SHALL menampilkan file yang bermasalah

11.10 THE system SHALL menangkap unexpected errors dan exit dengan code 4

### Requirement 12: Comparison and Regression Testing

#### User Story
Sebagai pengguna RoleProof, saya ingin dapat membandingkan hasil testing sebelum dan sesudah perubahan code agar saya dapat memverifikasi bahwa perbaikan berhasil dan tidak ada regresi.

#### Acceptance Criteria

12.1 THE system SHALL menyediakan perintah `roleproof compare <old-run-id> <new-run-id>`

12.2 THE comparison SHALL mengelompokkan cells menjadi: fixed, regressed, unchanged, new, removed

12.3 THE fixed group SHALL berisi cells yang sebelumnya LEAK/BLOCKED kini menjadi OK

12.4 THE regressed group SHALL berisi cells yang sebelumnya OK kini menjadi LEAK/BLOCKED

12.5 THE unchanged group SHALL berisi cells dengan outcome sama

12.6 THE new group SHALL berisi routes atau actors yang hanya ada di run baru

12.7 THE removed group SHALL berisi routes atau actors yang hanya ada di run lama

12.8 THE comparison output SHALL menampilkan count untuk setiap group

12.9 THE comparison output SHALL menampilkan detail untuk fixed dan regressed cells

12.10 WHERE `--only-failed` flag diberikan pada `roleproof run`, THE system SHALL hanya menguji cells dengan outcome LEAK, BLOCKED, atau REVIEW dari run sebelumnya

12.11 THE `--only-failed` mode SHALL tetap menyimpan complete run data termasuk skipped cells

---

**Catatan Traceability:**
Semua requirements di atas diturunkan dari technical design document yang telah didefinisikan. Design document adalah sumber kebenaran untuk implementasi detail dan arsitektur sistem.
