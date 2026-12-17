import { access, copyFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { packageRoot } from '../../shared/package-root.ts';
import { ConfigError } from '../../shared/errors.ts';
import { EXIT, type ExitCode } from '../exit-codes.ts';
import { createOutput } from '../output.ts';

export const DEFAULT_SKILL_DEST = join('.agents', 'skills', 'roleproof', 'SKILL.md');

/** PRD 14: one source (skills/roleproof/SKILL.md), copied on request; shows the destination first. */
export async function skillInstallCommand(
  dest: string | undefined,
  options: { cwd?: string; force?: boolean },
): Promise<ExitCode> {
  const out = createOutput(false);
  const source = join(packageRoot(), 'skills', 'roleproof', 'SKILL.md');
  const target = resolve(options.cwd ?? process.cwd(), dest ?? DEFAULT_SKILL_DEST);
  out.log(`Copy ${source}\n  -> ${target}`);
  const exists = await access(target).then(
    () => true,
    () => false,
  );
  if (exists && !options.force)
    throw new ConfigError('Skill file already exists; use --force to replace it', target);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(source, target);
  out.result(`Installed skill at ${target}`, { source, target });
  return EXIT.OK;
}
