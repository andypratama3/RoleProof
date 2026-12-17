/** Fictional demo data. No real school, person, or logo. */

export type DemoRole = 'siswa' | 'guru' | 'admin';

export interface DemoUser {
  username: string;
  password: string;
  name: string;
  role: DemoRole;
  identityCode: string;
}

/** Demo-only credentials; they protect nothing outside this local demo. */
export const USERS: readonly DemoUser[] = [
  {
    username: 'siswa_a',
    password: 'demo-siswa-a',
    name: 'Siswa Fiktif A',
    role: 'siswa',
    identityCode: 'RP-ID-SISWA-A',
  },
  {
    username: 'siswa_b',
    password: 'demo-siswa-b',
    name: 'Siswa Fiktif B',
    role: 'siswa',
    identityCode: 'RP-ID-SISWA-B',
  },
  {
    username: 'guru',
    password: 'demo-guru',
    name: 'Guru Fiktif',
    role: 'guru',
    identityCode: 'RP-ID-GURU',
  },
  {
    username: 'admin',
    password: 'demo-admin',
    name: 'Admin Fiktif',
    role: 'admin',
    identityCode: 'RP-ID-ADMIN',
  },
];

export const CANARIES = {
  raporSiswaA: 'RP-CANARY-RAPOR-A',
  gaji: 'RP-CANARY-GAJI',
} as const;

export const RAPOR_101 = {
  id: 101,
  owner: 'siswa_a',
  entries: [
    { subject: 'Matematika', score: 88 },
    { subject: 'Bahasa Indonesia', score: 91 },
  ],
};

export const GAJI = [
  { name: 'Guru Fiktif', amount: 'Rp 4.500.000' },
  { name: 'Staf Fiktif', amount: 'Rp 3.900.000' },
];
