import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { writePrivateFileAtomic } from '../shared/secure-fs.ts';
import { runFileSchema } from '../shared/types.ts';
import { buildDocx } from './docx-generator.ts';
import { loadEvidence } from './evidence.ts';
import { buildFixPrompt } from './fix-prompt.ts';
import { createModel, isFinding } from './formatter.ts';
import { buildHtml } from './html.ts';

export interface ReportFiles {
  docxId: string;
  docxEn: string;
  htmlId: string;
  htmlEn: string;
  fixPrompt: string;
}

/**
 * Reads <runDir>/run.json (validated with runFileSchema) and writes all reports into outDir
 * (default <runDir>/report). Reports read only run.json and the screenshots it names; every file
 * is written 0600 in a 0700 directory.
 */
export async function exportReports(runDir: string, outDir?: string): Promise<ReportFiles> {
  const run = runFileSchema.parse(JSON.parse(await readFile(join(runDir, 'run.json'), 'utf8')));
  // Only findings embed their screenshot; the others are hashed for the appendix and dropped.
  const model = createModel(run, await loadEvidence(runDir, run.cells, isFinding));
  const dir = resolve(outDir ?? join(runDir, 'report'));
  const files: ReportFiles = {
    docxId: join(dir, 'report-id.docx'),
    docxEn: join(dir, 'report-en.docx'),
    htmlId: join(dir, 'report-id.html'),
    htmlEn: join(dir, 'report-en.html'),
    fixPrompt: join(dir, 'fix-prompt.md'),
  };
  const [docxId, docxEn] = await Promise.all([buildDocx(model, 'id'), buildDocx(model, 'en')]);
  await Promise.all([
    writePrivateFileAtomic(files.docxId, docxId),
    writePrivateFileAtomic(files.docxEn, docxEn),
    writePrivateFileAtomic(files.htmlId, buildHtml(model, 'id')),
    writePrivateFileAtomic(files.htmlEn, buildHtml(model, 'en')),
    writePrivateFileAtomic(files.fixPrompt, buildFixPrompt(model)),
  ]);
  return files;
}
