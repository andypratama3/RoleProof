import { createInterface } from 'node:readline/promises';

export function isInteractive(): boolean {
  return Boolean(process.stdin.isTTY && process.stdout.isTTY);
}

/** Yes/no question on the terminal; always false when not interactive. */
export async function askYes(question: string): Promise<boolean> {
  if (!isInteractive()) return false;
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return (await rl.question(`${question} (yes/no): `)).trim().toLowerCase() === 'yes';
  } finally {
    rl.close();
  }
}
