import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const ENV_FILE = '.env.roleproof';

/** Minimal dotenv: KEY=VALUE lines, `#` comments, optional matching quotes, optional `export `. */
export function parseDotenv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match?.[1] || line.trimStart().startsWith('#')) continue;
    let value = match[2] ?? '';
    const quoted = /^(['"])(.*)\1$/.exec(value);
    if (quoted) value = quoted[2] ?? '';
    else value = value.replace(/\s+#.*$/, '');
    out[match[1]] = value;
  }
  return out;
}

export async function readDotenv(file: string): Promise<Record<string, string>> {
  try {
    return parseDotenv(await readFile(file, 'utf8'));
  } catch {
    return {};
  }
}

/** Requirement 2.11: `.env.roleproof` fills in variables the process environment does not set. */
export async function loadEnv(
  root: string,
  processEnv: NodeJS.ProcessEnv = process.env,
): Promise<Record<string, string | undefined>> {
  return { ...(await readDotenv(join(root, ENV_FILE))), ...processEnv };
}
