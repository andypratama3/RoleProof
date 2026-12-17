import type { Outcome, ReasonCode, RunFile, Verdict } from '../shared/types.ts';

export type Lang = 'id' | 'en';

/** Codes outside the 13 verdict rules: the positive-control suffix and the reasons a cell was not run. */
export type ExtraReasonCode =
  'BASELINE_UNPROVEN' | 'NOT_TESTED' | 'NO_EXPECTATION' | 'RISKY_PATH' | 'CANCELLED';

export type EvidenceStatus = 'verified' | 'mismatch' | 'unavailable';

export interface ReportText {
  /** BCP 47 tag for `<html lang>` and the DOCX spell-check language. */
  locale: string;
  title: string;
  subtitle: string;
  /** PRD section 2: mandatory sentences, verbatim. */
  disclaimer: string;
  preliminaryMarker: string;
  preliminaryNotice: string;
  chapters: {
    summary: string;
    environment: string;
    matrix: string;
    blackBox: string;
    findings: string;
    notTested: string;
    appendix: string;
  };
  sections: {
    keyFindings: string;
    environment: string;
    actors: string;
    method: string;
    limitations: string;
    versions: string;
  };
  tableCaption: (n: number, text: string) => string;
  figureCaption: (n: number, text: string) => string;
  captions: {
    summary: string;
    environment: string;
    actors: string;
    matrix: string;
    blackBox: string;
    facts: (routeId: string, actorId: string) => string;
    screenshot: (routeId: string, actorId: string) => string;
    notTested: string;
    hashes: string;
    versions: string;
  };
  columns: {
    summary: readonly [string, string, string];
    keyValue: readonly [string, string];
    facts: readonly [string, string];
    actors: readonly [string, string, string];
    route: string;
    blackBox: readonly [string, string, string, string, string, string, string, string];
    notTested: readonly [string, string, string, string, string];
    hashes: readonly [string, string, string, string, string];
  };
  fields: {
    product: string;
    target: string;
    started: string;
    finished: string;
    duration: string;
    runId: string;
    commit: string;
    toolVersion: string;
    policyStatus: string;
    policyHash: string;
    runState: string;
    scope: string;
    schemaVersion: string;
    route: string;
    path: string;
    actor: string;
    expected: string;
    verdict: string;
    outcome: string;
    findingStatus: string;
    reasonCode: string;
    reason: string;
    channel: string;
    httpStatus: string;
    finalPath: string;
    redirects: string;
    marker: string;
    denyText: string;
    canaryDom: string;
    canaryNetwork: string;
    body: string;
    blocked: string;
    error: string;
    timestamp: string;
    screenshot: string;
    sha256: string;
    total: string;
  };
  yes: string;
  no: string;
  notAvailable: string;
  notFinished: string;
  uncommitted: string;
  seconds: (n: number) => string;
  bodyInspection: Record<'complete' | 'incomplete' | 'skipped', string>;
  policyStatus: Record<RunFile['policyStatus'], string>;
  runState: Record<RunFile['state'], string>;
  stateNotice: Record<RunFile['state'], string | null>;
  scope: (routes: number, actors: number, cells: number) => string;
  summaryIntro: (scope: string) => string;
  outcomeMeaning: Record<Outcome, string>;
  /** Black-box "Kesimpulan" (PRD section 13). */
  conclusion: Record<Outcome, string>;
  noKeyFindings: string;
  reviewCount: (n: number) => string;
  moreFindings: (n: number, chapter: number) => string;
  notProvenNote: string;
  method: string;
  fixedLimitations: readonly string[];
  runLimitations: string;
  matrixLegend: string;
  blackBoxIntro: string;
  findingsIntro: (n: number) => string;
  noFindings: string;
  findingStatus: { proven: string; notProven: string; review: string };
  allTested: string;
  noScreenshots: string;
  hashNote: string;
  evidence: Record<EvidenceStatus, string> & { none: string; mismatchWarning: string };
  /** Expected result of a cell, from its policy expectation. */
  expected: { allow: string; deny: string; none: string };
  verdict: Record<Verdict, string> & { none: string };
  finalPathNote: string;
  stepLogin: (actorId: string, path: string) => string;
  stepGuest: (path: string) => string;
  page: { word: string; of: string };
  reasons: Readonly<Record<ReasonCode | ExtraReasonCode, string>>;
  unknownReason: (code: string) => string;
}

const ID: ReportText = {
  locale: 'id-ID',
  title: 'Laporan Pengujian Hak Akses',
  subtitle:
    'Disusun oleh RoleProof dari run.json; verdict dihitung oleh aturan deterministik, bukan oleh LLM.',
  disclaimer:
    'Hasil ini hanya berlaku untuk halaman, akun, data, dan waktu yang tercantum. Hasil ini bukan jaminan bahwa aplikasi bebas celah.',
  preliminaryMarker: 'PRELIMINARY — policy belum disetujui',
  preliminaryNotice:
    'Policy untuk run ini belum disetujui manusia. Semua hasil berlabel PRELIMINARY; LEAK dan BLOCKED adalah indikasi dan belum boleh disebut temuan terbukti. Setujui policy dengan `roleproof approve` di terminal, lalu jalankan ulang.',
  chapters: {
    summary: 'Ringkasan',
    environment: 'Lingkungan, Aktor, Metode, dan Batasan',
    matrix: 'Matriks Akses',
    blackBox: 'Tabel Black Box Testing',
    findings: 'Detail Temuan',
    notTested: 'Daftar Tidak Diuji',
    appendix: 'Lampiran: Hash Bukti dan Versi Alat',
  },
  sections: {
    keyFindings: 'Temuan utama',
    environment: 'Lingkungan',
    actors: 'Aktor',
    method: 'Metode',
    limitations: 'Batasan',
    versions: 'Versi alat dan hash policy',
  },
  tableCaption: (n, text) => `Tabel ${n}. ${text}`,
  figureCaption: (n, text) => `Gambar ${n}. ${text}`,
  captions: {
    summary: 'Ringkasan jumlah hasil per outcome',
    environment: 'Lingkungan pengujian',
    actors: 'Aktor pengujian',
    matrix: 'Matriks akses route × aktor',
    blackBox: 'Black box testing per sel route × aktor',
    facts: (routeId, actorId) => `Fakta sel ${routeId} × ${actorId}`,
    screenshot: (routeId, actorId) => `Screenshot sel ${routeId} × ${actorId}`,
    notTested: 'Sel yang tidak diuji beserta alasannya',
    hashes: 'Hash SHA-256 screenshot bukti',
    versions: 'Versi alat dan hash policy',
  },
  columns: {
    summary: ['Outcome', 'Arti', 'Jumlah'],
    keyValue: ['Data', 'Nilai'],
    facts: ['Fakta', 'Nilai'],
    actors: ['No', 'ID aktor', 'Role'],
    route: 'Route',
    blackBox: [
      'No',
      'Skenario',
      'Aktor',
      'Langkah uji',
      'Hasil diharapkan',
      'Hasil aktual',
      'Kesimpulan',
      'Bukti',
    ],
    notTested: ['No', 'Route', 'Aktor', 'Kode alasan', 'Alasan'],
    hashes: ['No', 'Sel', 'Path screenshot', 'SHA-256', 'Verifikasi'],
  },
  fields: {
    product: 'Produk',
    target: 'Target',
    started: 'Mulai',
    finished: 'Selesai',
    duration: 'Durasi',
    runId: 'ID run',
    commit: 'Commit git',
    toolVersion: 'Versi RoleProof',
    policyStatus: 'Status policy',
    policyHash: 'Hash policy',
    runState: 'Status run',
    scope: 'Cakupan',
    schemaVersion: 'Versi skema run.json',
    route: 'Route',
    path: 'Path',
    actor: 'Aktor',
    expected: 'Harapan (policy)',
    verdict: 'Verdict',
    outcome: 'Outcome',
    findingStatus: 'Status temuan',
    reasonCode: 'Kode alasan',
    reason: 'Penjelasan',
    channel: 'Channel bukti',
    httpStatus: 'Status HTTP',
    finalPath: 'Path akhir',
    redirects: 'Rantai redirect',
    marker: 'Marker terlihat',
    denyText: 'Teks penolakan terlihat',
    canaryDom: 'Canary di DOM',
    canaryNetwork: 'Canary di respons jaringan',
    body: 'Pemeriksaan isi respons',
    blocked: 'Request diblokir guard',
    error: 'Pesan galat',
    timestamp: 'Waktu',
    screenshot: 'Screenshot',
    sha256: 'SHA-256',
    total: 'Total',
  },
  yes: 'Ya',
  no: 'Tidak',
  notAvailable: 'Tidak tersedia',
  notFinished: 'Belum selesai',
  uncommitted: 'ada perubahan yang belum di-commit',
  seconds: (n) => `${n} detik`,
  bodyInspection: { complete: 'lengkap', incomplete: 'tidak lengkap', skipped: 'dilewati' },
  policyStatus: { approved: 'Disetujui', preliminary: 'PRELIMINARY — policy belum disetujui' },
  runState: {
    running: 'Berjalan (belum selesai)',
    completed: 'Selesai',
    cancelled: 'Dibatalkan',
    failed: 'Gagal',
  },
  stateNotice: {
    running: 'Run masih berjalan; sel yang belum dijalankan tercatat sebagai NOT_TESTED.',
    completed: null,
    cancelled:
      'Run dibatalkan; sel yang belum dijalankan tercatat sebagai NOT_TESTED dengan alasan CANCELLED.',
    failed: 'Run gagal sebelum selesai; lihat bagian Batasan.',
  },
  scope: (routes, actors, cells) => `${routes} route × ${actors} aktor = ${cells} sel`,
  summaryIntro: (scope) =>
    `Run ini menguji ${scope}. Jumlah di bawah dihitung langsung dari sel di run.json.`,
  outcomeMeaning: {
    OK: 'Sesuai dengan harapan policy',
    LEAK: 'Aktor yang seharusnya ditolak dapat membuka halaman',
    BLOCKED: 'Aktor yang seharusnya diizinkan ditolak',
    REVIEW: 'Hasil tidak pasti atau galat; perlu ditinjau manusia',
    NOT_TESTED: 'Tidak dijalankan',
  },
  conclusion: {
    OK: 'Sesuai',
    LEAK: 'Tidak sesuai',
    BLOCKED: 'Tidak sesuai',
    REVIEW: 'Perlu ditinjau',
    NOT_TESTED: 'Tidak diuji',
  },
  noKeyFindings: 'Tidak ada sel LEAK atau BLOCKED pada run ini.',
  reviewCount: (n) => `${n} sel perlu ditinjau manusia (REVIEW).`,
  moreFindings: (n, chapter) => `Dan ${n} temuan lainnya; lihat bab ${chapter}.`,
  notProvenNote:
    'Karena policy belum disetujui, temuan di atas adalah indikasi dan belum terbukti.',
  method:
    'Setiap aktor login sungguhan dengan akun ujinya sendiri (aktor tamu tanpa login) di konteks browser yang terisolasi; cookie dan sesi tidak dibagi antar-aktor, dan identitas sesi diperiksa sebelum dan sesudah pengujian. Setiap route hanya dibuka dengan request GET tanpa mengklik elemen halaman; aksi tulis, request ke host luar, WebSocket, dan service worker diblokir. Verdict dihitung oleh 13 aturan deterministik yang diterapkan berurutan pada fakta browser (status HTTP, URL akhir, marker, teks penolakan, dan canary), bukan oleh LLM, lalu dibandingkan dengan policy untuk menghasilkan outcome.',
  fixedLimitations: [
    'Hanya request GET yang diuji; aksi tulis, hapus, dan bayar tidak diuji.',
    'Hasil bergantung pada akun, data uji, marker, dan canary yang tercantum di policy.',
  ],
  runLimitations: 'Catatan dari run:',
  matrixLegend:
    'Baris adalah route dan kolom adalah aktor. Setiap sel menulis outcome-nya, lalu harapan policy dan verdict aktual (harapan → verdict). Warna hanya membantu; teks adalah acuannya.',
  blackBoxIntro:
    'Satu baris untuk setiap sel route × aktor, termasuk sel yang tidak diuji. Kesimpulan: OK = Sesuai, LEAK atau BLOCKED = Tidak sesuai, REVIEW = Perlu ditinjau, NOT_TESTED = Tidak diuji.',
  findingsIntro: (n) =>
    `Bab ini merinci setiap sel LEAK, BLOCKED, dan REVIEW (${n} sel) beserta screenshot-nya.`,
  noFindings: 'Tidak ada sel LEAK, BLOCKED, atau REVIEW.',
  findingStatus: {
    proven: 'Temuan terbukti (policy disetujui)',
    notProven: 'Indikasi awal, belum terbukti (policy belum disetujui)',
    review: 'Perlu ditinjau manusia; bukan temuan terbukti',
  },
  allTested: 'Semua sel telah diuji.',
  noScreenshots: 'Run ini tidak menyimpan screenshot.',
  hashNote:
    'Hash dicatat saat run. Laporan ini menghitung ulang hash setiap file screenshot dan menuliskan hasilnya di kolom Verifikasi.',
  evidence: {
    verified: 'Hash cocok',
    mismatch: 'Hash TIDAK cocok dengan run.json',
    unavailable: 'screenshot tidak tersedia',
    none: 'Tidak ada screenshot',
    mismatchWarning:
      'Peringatan: file screenshot tidak cocok dengan hash di run.json; file mungkin diubah setelah run.',
  },
  expected: {
    allow: 'Halaman dapat dibuka (allow)',
    deny: 'Akses ditolak (deny)',
    none: 'Tidak ada harapan di policy',
  },
  verdict: {
    ALLOW: 'Halaman terbuka',
    DENY: 'Akses ditolak',
    INCONCLUSIVE: 'Tidak dapat dipastikan',
    ERROR: 'Galat pada target',
    none: 'Tidak dijalankan',
  },
  finalPathNote: 'path akhir',
  stepLogin: (actorId, path) => `Login sebagai ${actorId}, buka ${path}`,
  stepGuest: (path) => `Tanpa login, buka ${path}`,
  page: { word: 'Halaman', of: 'dari' },
  reasons: {
    SESSION_INVALID:
      'Aturan 1: identitas aktor tidak valid (login gagal atau sesi hilang), sehingga hasil ini tidak dapat dipercaya.',
    CANARY_EXPOSED:
      'Aturan 2: teks canary milik data yang dilindungi ditemukan di halaman (DOM) atau di respons jaringan.',
    TARGET_ERROR:
      'Aturan 3: target gagal menjawab dengan benar (timeout, koneksi gagal, atau status 5xx).',
    BODY_INCOMPLETE:
      'Aturan 4: isi respons tidak dapat diperiksa sepenuhnya (lebih dari 2 MB atau gagal dibaca), padahal route ini memakai canary.',
    GUARD_BLOCKED:
      'Aturan 5: request penting (dokumen, skrip, fetch, atau XHR) diblokir oleh guard jaringan RoleProof dan marker tidak terlihat.',
    HTTP_DENIED: 'Aturan 6: server menjawab dengan status 401 atau 403.',
    LOGIN_REDIRECT: 'Aturan 7: aktor diarahkan ke halaman login.',
    MARKER_CONFLICT: 'Aturan 8: marker halaman dan teks penolakan terlihat bersamaan.',
    DENY_TEXT: 'Aturan 9: teks penolakan akses terlihat di halaman.',
    NOT_FOUND:
      'Aturan 10: server menjawab 404; tidak jelas apakah halaman memang tidak ada atau disembunyikan.',
    MARKER_VISIBLE:
      'Aturan 11: status 2xx dan marker halaman terlihat; route ini tidak memakai canary.',
    CANARY_MISSING:
      'Aturan 12: status 2xx dan marker terlihat, tetapi canary yang diwajibkan tidak ditemukan.',
    NO_EVIDENCE: 'Aturan 13: tidak ada bukti yang cukup untuk memutuskan akses.',
    BASELINE_UNPROVEN:
      'Kontrol positif: tidak ada aktor yang diizinkan berhasil membuka route ini, jadi penolakan belum membuktikan proteksi (halaman mungkin rusak untuk semua aktor).',
    NOT_TESTED: 'Sel ini belum atau tidak dijalankan.',
    NO_EXPECTATION:
      'Policy tidak menetapkan harapan allow atau deny untuk aktor ini, jadi route tidak diuji.',
    RISKY_PATH:
      'Path tampak berisiko (misalnya logout, delete, atau pay) sehingga tidak dikunjungi otomatis; tulis pengecualian persis bila route itu memang aman.',
    CANCELLED: 'Run dibatalkan sebelum sel ini dijalankan.',
  },
  unknownReason: (code) => `Kode alasan ${code} tidak dikenal oleh versi laporan ini.`,
};

const EN: ReportText = {
  locale: 'en-US',
  title: 'Access Control Test Report',
  subtitle:
    'Generated by RoleProof from run.json; verdicts are computed by deterministic rules, not by an LLM.',
  disclaimer:
    'These results cover only the listed pages, accounts, data and time. They do not prove that the application is free of vulnerabilities.',
  preliminaryMarker: 'PRELIMINARY — policy not approved',
  preliminaryNotice:
    'The policy of this run has not been approved by a human. Every result is labelled PRELIMINARY; LEAK and BLOCKED are indications and must not be called proven findings. Approve the policy with `roleproof approve` in a terminal, then run again.',
  chapters: {
    summary: 'Summary',
    environment: 'Environment, Actors, Method and Limitations',
    matrix: 'Access Matrix',
    blackBox: 'Black-Box Testing Table',
    findings: 'Finding Details',
    notTested: 'Not Tested',
    appendix: 'Appendix: Evidence Hashes and Tool Version',
  },
  sections: {
    keyFindings: 'Key findings',
    environment: 'Environment',
    actors: 'Actors',
    method: 'Method',
    limitations: 'Limitations',
    versions: 'Tool version and policy hash',
  },
  tableCaption: (n, text) => `Table ${n}. ${text}`,
  figureCaption: (n, text) => `Figure ${n}. ${text}`,
  captions: {
    summary: 'Result counts per outcome',
    environment: 'Test environment',
    actors: 'Test actors',
    matrix: 'Access matrix, routes × actors',
    blackBox: 'Black-box testing per route × actor cell',
    facts: (routeId, actorId) => `Facts of cell ${routeId} × ${actorId}`,
    screenshot: (routeId, actorId) => `Screenshot of cell ${routeId} × ${actorId}`,
    notTested: 'Cells not tested and why',
    hashes: 'SHA-256 hashes of the screenshot evidence',
    versions: 'Tool version and policy hash',
  },
  columns: {
    summary: ['Outcome', 'Meaning', 'Count'],
    keyValue: ['Item', 'Value'],
    facts: ['Fact', 'Value'],
    actors: ['No', 'Actor id', 'Role'],
    route: 'Route',
    blackBox: [
      'No',
      'Scenario',
      'Actor',
      'Test steps',
      'Expected result',
      'Actual result',
      'Conclusion',
      'Evidence',
    ],
    notTested: ['No', 'Route', 'Actor', 'Reason code', 'Reason'],
    hashes: ['No', 'Cell', 'Screenshot path', 'SHA-256', 'Check'],
  },
  fields: {
    product: 'Product',
    target: 'Target',
    started: 'Started',
    finished: 'Finished',
    duration: 'Duration',
    runId: 'Run id',
    commit: 'Git commit',
    toolVersion: 'RoleProof version',
    policyStatus: 'Policy status',
    policyHash: 'Policy hash',
    runState: 'Run state',
    scope: 'Scope',
    schemaVersion: 'run.json schema version',
    route: 'Route',
    path: 'Path',
    actor: 'Actor',
    expected: 'Expected (policy)',
    verdict: 'Verdict',
    outcome: 'Outcome',
    findingStatus: 'Finding status',
    reasonCode: 'Reason code',
    reason: 'Explanation',
    channel: 'Evidence channel',
    httpStatus: 'HTTP status',
    finalPath: 'Final path',
    redirects: 'Redirect chain',
    marker: 'Marker visible',
    denyText: 'Deny text visible',
    canaryDom: 'Canary in DOM',
    canaryNetwork: 'Canary in network responses',
    body: 'Response body inspection',
    blocked: 'Requests blocked by the guard',
    error: 'Error message',
    timestamp: 'Time',
    screenshot: 'Screenshot',
    sha256: 'SHA-256',
    total: 'Total',
  },
  yes: 'Yes',
  no: 'No',
  notAvailable: 'Not available',
  notFinished: 'Not finished',
  uncommitted: 'uncommitted changes',
  seconds: (n) => `${n} s`,
  bodyInspection: { complete: 'complete', incomplete: 'incomplete', skipped: 'skipped' },
  policyStatus: { approved: 'Approved', preliminary: 'PRELIMINARY — policy not approved' },
  runState: {
    running: 'Running (not finished)',
    completed: 'Completed',
    cancelled: 'Cancelled',
    failed: 'Failed',
  },
  stateNotice: {
    running: 'The run is still in progress; cells not run yet are listed as NOT_TESTED.',
    completed: null,
    cancelled:
      'The run was cancelled; cells not run are listed as NOT_TESTED with reason CANCELLED.',
    failed: 'The run failed before finishing; see Limitations.',
  },
  scope: (routes, actors, cells) => `${routes} routes × ${actors} actors = ${cells} cells`,
  summaryIntro: (scope) =>
    `This run covers ${scope}. The counts below are computed from the cells in run.json.`,
  outcomeMeaning: {
    OK: 'Matches the policy expectation',
    LEAK: 'An actor who should be denied could open the page',
    BLOCKED: 'An actor who should be allowed was denied',
    REVIEW: 'Inconclusive or an error; needs human review',
    NOT_TESTED: 'Not run',
  },
  conclusion: {
    OK: 'Conforms',
    LEAK: 'Does not conform',
    BLOCKED: 'Does not conform',
    REVIEW: 'Needs review',
    NOT_TESTED: 'Not tested',
  },
  noKeyFindings: 'There are no LEAK or BLOCKED cells in this run.',
  reviewCount: (n) => `${n} cells need human review (REVIEW).`,
  moreFindings: (n, chapter) => `And ${n} more; see chapter ${chapter}.`,
  notProvenNote:
    'Because the policy is not approved, the findings above are indications, not proven findings.',
  method:
    'Every actor logs in for real with its own test account (guest actors do not log in) in an isolated browser context; cookies and sessions are never shared between actors, and the session identity is checked before and after testing. Every route is opened with GET requests only, without clicking page elements; write actions, requests to outside hosts, WebSockets and service workers are blocked. The verdict is computed by 13 deterministic rules applied in order to browser facts (HTTP status, final URL, marker, deny text and canary), not by an LLM, and is then compared with the policy to give the outcome.',
  fixedLimitations: [
    'Only GET requests were tested; write, delete and payment actions were not.',
    'Results depend on the accounts, test data, markers and canaries listed in the policy.',
  ],
  runLimitations: 'Notes from the run:',
  matrixLegend:
    'Rows are routes and columns are actors. Each cell states its outcome, then the policy expectation and the actual verdict (expected → verdict). Colour is only a hint; the text is authoritative.',
  blackBoxIntro:
    'One row per route × actor cell, including cells that were not tested. Conclusion: OK = Conforms, LEAK or BLOCKED = Does not conform, REVIEW = Needs review, NOT_TESTED = Not tested.',
  findingsIntro: (n) =>
    `This chapter details every LEAK, BLOCKED and REVIEW cell (${n} cells) with its screenshot.`,
  noFindings: 'There are no LEAK, BLOCKED or REVIEW cells.',
  findingStatus: {
    proven: 'Proven finding (approved policy)',
    notProven: 'Preliminary indication, not proven (policy not approved)',
    review: 'Needs human review; not a proven finding',
  },
  allTested: 'Every cell was tested.',
  noScreenshots: 'This run saved no screenshots.',
  hashNote:
    'Hashes were recorded during the run. This report recomputes the hash of every screenshot file and shows the result in the Check column.',
  evidence: {
    verified: 'Hash matches',
    mismatch: 'Hash does NOT match run.json',
    unavailable: 'screenshot unavailable',
    none: 'No screenshot',
    mismatchWarning:
      'Warning: the screenshot file does not match the hash in run.json; it may have been changed after the run.',
  },
  expected: {
    allow: 'The page opens (allow)',
    deny: 'Access is denied (deny)',
    none: 'No expectation in the policy',
  },
  verdict: {
    ALLOW: 'Page opened',
    DENY: 'Access denied',
    INCONCLUSIVE: 'Inconclusive',
    ERROR: 'Target error',
    none: 'Not run',
  },
  finalPathNote: 'final path',
  stepLogin: (actorId, path) => `Log in as ${actorId}, open ${path}`,
  stepGuest: (path) => `Without logging in, open ${path}`,
  page: { word: 'Page', of: 'of' },
  reasons: {
    SESSION_INVALID:
      'Rule 1: the actor identity was not valid (login failed or the session was lost), so this result cannot be trusted.',
    CANARY_EXPOSED:
      'Rule 2: the canary text of the protected data was found in the page (DOM) or in a network response.',
    TARGET_ERROR:
      'Rule 3: the target did not answer correctly (timeout, connection failure or a 5xx status).',
    BODY_INCOMPLETE:
      'Rule 4: response bodies could not be fully inspected (over 2 MB or unreadable) while this route relies on a canary.',
    GUARD_BLOCKED:
      "Rule 5: an essential request (document, script, fetch or XHR) was blocked by RoleProof's network guard and the marker was not visible.",
    HTTP_DENIED: 'Rule 6: the server answered with status 401 or 403.',
    LOGIN_REDIRECT: 'Rule 7: the actor was redirected to the login page.',
    MARKER_CONFLICT: 'Rule 8: the page marker and a deny text were both visible.',
    DENY_TEXT: 'Rule 9: an access-denied text was visible on the page.',
    NOT_FOUND:
      'Rule 10: the server answered 404; it is unclear whether the page does not exist or is hidden.',
    MARKER_VISIBLE:
      'Rule 11: status 2xx and the page marker was visible; this route does not use a canary.',
    CANARY_MISSING:
      'Rule 12: status 2xx and the marker was visible, but the required canary was not found.',
    NO_EVIDENCE: 'Rule 13: there was not enough evidence to decide access.',
    BASELINE_UNPROVEN:
      'Positive control: no allowed actor managed to open this route, so the denial does not prove protection (the page may be broken for everyone).',
    NOT_TESTED: 'This cell was not run.',
    NO_EXPECTATION:
      'The policy sets no allow or deny expectation for this actor, so the route was not tested.',
    RISKY_PATH:
      'The path looks risky (for example logout, delete or pay), so it was not visited automatically; add an exact exception if the route is really safe.',
    CANCELLED: 'The run was cancelled before this cell was run.',
  },
  unknownReason: (code) => `Reason code ${code} is not known to this report version.`,
};

export const TEXT: Readonly<Record<Lang, ReportText>> = { id: ID, en: EN };

/** Explains a reason code such as `HTTP_DENIED+BASELINE_UNPROVEN`, part by part. */
export function explainReason(code: string, t: ReportText): string {
  return code
    .split('+')
    .map((part) =>
      Object.hasOwn(t.reasons, part)
        ? t.reasons[part as keyof ReportText['reasons']]
        : t.unknownReason(part),
    )
    .join(' ');
}
