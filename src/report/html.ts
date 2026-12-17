import { labelOutcome } from '../engine/verdict.ts';
import { escapeHtml } from '../shared/html.ts';
import type { RunCell } from '../shared/types.ts';
import {
  CHAPTER,
  KEY_FINDINGS,
  WIDE_MATRIX_ACTORS,
  actorRows,
  actorText,
  blackBoxRows,
  coverRows,
  environmentRows,
  evidenceOf,
  factRows,
  findingStatusText,
  fitImage,
  hashRows,
  keyFindingText,
  matrixHeader,
  matrixRows,
  notTestedRows,
  routeOf,
  scopeText,
  summaryRows,
  versionRows,
  type CellData,
  type CellInput,
  type ReportModel,
  type Row,
} from './formatter.ts';
import { TEXT, type Lang, type ReportText } from './i18n.ts';

/** Largest embedded screenshot in CSS pixels; the stylesheet scales it down further. */
const IMAGE_MAX = { width: 960, height: 720 };

/** Base64 of each embedded PNG, computed once and shared by both languages. */
const dataUris = new WeakMap<Buffer, string>();

/** PRD section 12 palette for outcomes; every coloured element also carries the outcome text. */
const CSS = `
:root { color-scheme: light; --navy: #071B33; --panel: #0D2747; --muted: #4A5B6E; --grid: #C9D3DE; }
* { box-sizing: border-box; }
body { margin: 0; background: #F4F8FC; color: #10202F; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
main { max-width: 1200px; margin: 0 auto; padding: 24px 32px 64px; background: #fff; }
.banner { background: #FFB020; color: var(--navy); padding: 12px 32px; border-bottom: 3px solid var(--navy); }
.cover { border-bottom: 3px solid var(--panel); padding-bottom: 16px; }
.eyebrow { margin: 8px 0 0; color: var(--muted); font-weight: 600; letter-spacing: .08em; text-transform: uppercase; }
h1 { margin: 4px 0; color: var(--navy); font-size: 30px; }
.prelim { display: inline-block; margin-left: 12px; padding: 2px 10px; border-radius: 4px; background: #FFB020; color: var(--navy); font-size: 16px; vertical-align: middle; }
.product { margin: 0 0 16px; color: var(--panel); font-size: 22px; font-weight: 700; }
h2 { margin: 40px 0 12px; padding-bottom: 6px; border-bottom: 2px solid var(--panel); color: var(--navy); font-size: 22px; }
h3 { margin: 24px 0 8px; color: var(--panel); font-size: 17px; }
.subtitle, .note { color: var(--muted); }
.disclaimer, .status { font-weight: 700; }
.warning { color: #B3261E; font-weight: 700; }
.scroll { overflow-x: auto; margin: 8px 0 16px; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
caption { padding: 4px 0; caption-side: top; color: var(--panel); font-weight: 700; text-align: left; }
th, td { padding: 6px 8px; border: 1px solid var(--grid); text-align: left; vertical-align: top; }
td { overflow-wrap: anywhere; }
thead th { background: var(--panel); color: #fff; }
tbody th { width: 28%; background: #EEF2F6; }
.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.strong { font-weight: 700; }
.c-OK { --c: #20AD57; --tint: #E3F5EA; }
.c-LEAK { --c: #FF5A5F; --tint: #FFE6E7; }
.c-BLOCKED { --c: #FFB020; --tint: #FFF3DC; }
.c-REVIEW { --c: #9AA9BA; --tint: #EEF1F4; }
.c-NOT_TESTED { --c: #C9D3DE; --tint: #F7F9FB; }
td.o { background: var(--tint); box-shadow: inset 4px 0 0 var(--c); }
.badge { display: inline-block; padding: 1px 8px; border-radius: 4px; background: var(--c); color: var(--navy); font-weight: 700; }
.finding { margin: 24px 0; padding: 4px 0 4px 16px; border-left: 4px solid var(--c); }
figure { margin: 12px 0; }
img { max-width: 100%; height: auto; border: 1px solid var(--grid); }
figcaption { color: var(--panel); font-size: 13px; font-weight: 700; }
@page { size: A4; margin: 14mm; }
@page wide { size: A4 landscape; }
@media print {
  body { background: #fff; font-size: 10pt; }
  main { max-width: none; padding: 0; }
  .banner { padding: 8px 12px; }
  section { break-before: page; }
  section.wide { page: wide; }
  .scroll { overflow: visible; }
  table { font-size: 9pt; }
  thead { display: table-header-group; }
  tr, figure, .finding > h3 { break-inside: avoid; }
  h2, h3, caption { break-after: avoid; }
  .banner, .prelim, .badge, td.o, thead th, tbody th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;

/** Builder state: captions are numbered in document order, like the DOCX. */
interface Ctx {
  model: ReportModel;
  t: ReportText;
  tables: number;
  figures: number;
}

/** Every dynamic string goes through escapeHtml (Requirement 3.24). */
function p(text: string, cls?: string): string {
  return `<p${cls === undefined ? '' : ` class="${cls}"`}>${escapeHtml(text)}</p>`;
}

function chapter(ctx: Ctx, key: keyof typeof CHAPTER): string {
  return `<h2>${CHAPTER[key]}. ${escapeHtml(ctx.t.chapters[key])}</h2>`;
}

function tableCaption(ctx: Ctx, text: string): string {
  ctx.tables += 1;
  return `<caption>${escapeHtml(ctx.t.tableCaption(ctx.tables, text))}</caption>`;
}

function cellHtml(input: CellInput): string {
  const data: CellData = typeof input === 'string' ? { lines: [input] } : input;
  const classes = [
    data.outcome === undefined ? '' : `o c-${data.outcome}`,
    data.numeric === true ? 'num' : '',
    data.strong === true ? 'strong' : '',
  ].filter((c) => c !== '');
  const attr = classes.length === 0 ? '' : ` class="${classes.join(' ')}"`;
  return `<td${attr}>${data.lines.map(escapeHtml).join('<br>')}</td>`;
}

function table(
  caption: string,
  header: readonly string[],
  rows: readonly (readonly CellInput[])[],
): string {
  const head = header.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join('');
  const body = rows.map((row) => `<tr>${row.map(cellHtml).join('')}</tr>`).join('\n');
  return `<div class="scroll"><table>${caption}<thead><tr>${head}</tr></thead><tbody>\n${body}\n</tbody></table></div>`;
}

function keyValueTable(
  caption: string,
  header: readonly [string, string] | null,
  rows: readonly Row[],
): string {
  const head =
    header === null
      ? ''
      : `<thead><tr><th scope="col">${escapeHtml(header[0])}</th><th scope="col">${escapeHtml(header[1])}</th></tr></thead>`;
  const body = rows
    .map(
      ([key, value]) =>
        `<tr><th scope="row">${escapeHtml(key)}</th><td>${escapeHtml(value)}</td></tr>`,
    )
    .join('\n');
  return `<div class="scroll"><table>${caption}${head}<tbody>\n${body}\n</tbody></table></div>`;
}

function cover(ctx: Ctx): string {
  const { t, model } = ctx;
  const preliminary = model.run.policyStatus === 'preliminary';
  return [
    '<header class="cover">',
    '<p class="eyebrow">RoleProof</p>',
    `<h1>${escapeHtml(t.title)}${preliminary ? '<span class="prelim">PRELIMINARY</span>' : ''}</h1>`,
    p(model.run.product, 'product'),
    keyValueTable('', null, coverRows(t, model)),
    p(t.subtitle, 'subtitle'),
    p(t.disclaimer, 'disclaimer'),
    '</header>',
  ].join('\n');
}

function summary(ctx: Ctx): string {
  const { t, model } = ctx;
  const { run, counts } = model;
  const notice = t.stateNotice[run.state];
  const flagged = model.findings.filter((c) => c.outcome === 'LEAK' || c.outcome === 'BLOCKED');
  const keyFindings =
    flagged.length === 0
      ? [p(t.noKeyFindings)]
      : [
          '<ul>',
          ...flagged
            .slice(0, KEY_FINDINGS)
            .map((c) => `<li>${escapeHtml(keyFindingText(t, model, c))}</li>`),
          '</ul>',
          flagged.length > KEY_FINDINGS
            ? p(t.moreFindings(flagged.length - KEY_FINDINGS, CHAPTER.findings))
            : '',
          run.policyStatus === 'preliminary' ? p(t.notProvenNote, 'note') : '',
        ];
  return [
    '<section id="summary">',
    chapter(ctx, 'summary'),
    p(t.summaryIntro(scopeText(t, model))),
    notice === null ? '' : p(notice),
    table(tableCaption(ctx, t.captions.summary), t.columns.summary, summaryRows(t, model)),
    `<h3>${escapeHtml(t.sections.keyFindings)}</h3>`,
    ...keyFindings,
    counts.REVIEW > 0 ? p(t.reviewCount(counts.REVIEW)) : '',
    '</section>',
  ].join('\n');
}

function environment(ctx: Ctx): string {
  const { t, model } = ctx;
  const { limitations } = model.run;
  return [
    '<section id="environment">',
    chapter(ctx, 'environment'),
    `<h3>${escapeHtml(t.sections.environment)}</h3>`,
    keyValueTable(
      tableCaption(ctx, t.captions.environment),
      t.columns.keyValue,
      environmentRows(t, model),
    ),
    `<h3>${escapeHtml(t.sections.actors)}</h3>`,
    table(tableCaption(ctx, t.captions.actors), t.columns.actors, actorRows(model)),
    `<h3>${escapeHtml(t.sections.method)}</h3>`,
    p(t.method),
    `<h3>${escapeHtml(t.sections.limitations)}</h3>`,
    `<ul>${t.fixedLimitations.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`,
    limitations.length === 0
      ? ''
      : `${p(t.runLimitations)}<ul>${limitations.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`,
    p(t.disclaimer, 'disclaimer'),
    '</section>',
  ].join('\n');
}

function matrix(ctx: Ctx): string {
  const { t, model } = ctx;
  const wide = model.run.actors.length > WIDE_MATRIX_ACTORS;
  return [
    `<section id="matrix"${wide ? ' class="wide"' : ''}>`,
    chapter(ctx, 'matrix'),
    p(t.matrixLegend),
    table(tableCaption(ctx, t.captions.matrix), matrixHeader(t, model), matrixRows(model)),
    '</section>',
  ].join('\n');
}

function blackBox(ctx: Ctx): string {
  const { t, model } = ctx;
  return [
    '<section id="black-box" class="wide">',
    chapter(ctx, 'blackBox'),
    p(t.blackBoxIntro),
    table(tableCaption(ctx, t.captions.blackBox), t.columns.blackBox, blackBoxRows(t, model)),
    '</section>',
  ].join('\n');
}

function screenshot(ctx: Ctx, cell: RunCell): string {
  const { t, model } = ctx;
  if (cell.screenshot === null) return p(`${t.fields.screenshot}: ${t.evidence.none}`);
  const evidence = evidenceOf(model, cell);
  const png = evidence?.png ?? null;
  if (evidence === undefined || png === null) {
    return p(`${t.fields.screenshot}: ${t.evidence.unavailable}`);
  }
  let uri = dataUris.get(png);
  if (uri === undefined) {
    uri = `data:image/png;base64,${png.toString('base64')}`;
    dataUris.set(png, uri);
  }
  const route = routeOf(model, cell);
  const size = fitImage(evidence, IMAGE_MAX.width, IMAGE_MAX.height);
  const alt = `${t.fields.screenshot}: ${route.name} (${route.path}), ${actorText(
    model,
    cell.actorId,
  )}, ${labelOutcome(cell.outcome, model.run.policyStatus)}`;
  ctx.figures += 1;
  const caption = t.figureCaption(ctx.figures, t.captions.screenshot(route.id, cell.actorId));
  return [
    '<figure>',
    `<img src="${uri}" alt="${escapeHtml(alt)}" width="${size.width}" height="${size.height}">`,
    `<figcaption>${escapeHtml(caption)}</figcaption>`,
    '</figure>',
    evidence.status === 'mismatch' ? p(t.evidence.mismatchWarning, 'warning') : '',
  ].join('\n');
}

function findings(ctx: Ctx): string {
  const { t, model } = ctx;
  if (model.findings.length === 0) {
    return [
      '<section id="findings">',
      chapter(ctx, 'findings'),
      p(t.noFindings),
      '</section>',
    ].join('\n');
  }
  const articles = model.findings.map((cell, i) => {
    const route = routeOf(model, cell);
    const label = labelOutcome(cell.outcome, model.run.policyStatus);
    return [
      `<article class="finding c-${cell.outcome}">`,
      `<h3>${CHAPTER.findings}.${i + 1} <span class="badge c-${cell.outcome}">${escapeHtml(
        label,
      )}</span> ${escapeHtml(`${route.name} × ${cell.actorId}`)}</h3>`,
      p(findingStatusText(t, model, cell), 'status'),
      keyValueTable(
        tableCaption(ctx, t.captions.facts(route.id, cell.actorId)),
        t.columns.facts,
        factRows(t, model, cell),
      ),
      screenshot(ctx, cell),
      '</article>',
    ].join('\n');
  });
  return [
    '<section id="findings">',
    chapter(ctx, 'findings'),
    p(t.findingsIntro(model.findings.length)),
    ...articles,
    '</section>',
  ].join('\n');
}

function notTested(ctx: Ctx): string {
  const { t, model } = ctx;
  return [
    '<section id="not-tested">',
    chapter(ctx, 'notTested'),
    model.notTested.length === 0
      ? p(t.allTested)
      : table(
          tableCaption(ctx, t.captions.notTested),
          t.columns.notTested,
          notTestedRows(t, model),
        ),
    '</section>',
  ].join('\n');
}

function appendix(ctx: Ctx): string {
  const { t, model } = ctx;
  return [
    '<section id="appendix">',
    chapter(ctx, 'appendix'),
    ...(model.screenshots.length === 0
      ? [p(t.noScreenshots)]
      : [
          p(t.hashNote),
          table(tableCaption(ctx, t.captions.hashes), t.columns.hashes, hashRows(t, model)),
        ]),
    `<h3>${escapeHtml(t.sections.versions)}</h3>`,
    keyValueTable(
      tableCaption(ctx, t.captions.versions),
      t.columns.keyValue,
      versionRows(t, model),
    ),
    '</section>',
  ].join('\n');
}

/**
 * Standalone HTML report with the same chapters as the DOCX: inline CSS, no scripts and no
 * external resources (the CSP forbids both); screenshots are embedded as data URIs.
 */
export function buildHtml(model: ReportModel, lang: Lang): string {
  const t = TEXT[lang];
  const ctx: Ctx = { model, t, tables: 0, figures: 0 };
  const preliminary = model.run.policyStatus === 'preliminary';
  const title = `${preliminary ? 'PRELIMINARY — ' : ''}${t.title} — ${model.run.product}`;
  return [
    '<!doctype html>',
    `<html lang="${escapeHtml(t.locale)}">`,
    '<head>',
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="referrer" content="no-referrer">',
    `<title>${escapeHtml(title)}</title>`,
    `<style>${CSS}</style>`,
    '</head>',
    '<body>',
    preliminary
      ? `<div class="banner" role="note"><strong>${escapeHtml(t.preliminaryMarker)}.</strong> ${escapeHtml(t.preliminaryNotice)}</div>`
      : '',
    '<main>',
    cover(ctx),
    summary(ctx),
    environment(ctx),
    matrix(ctx),
    blackBox(ctx),
    findings(ctx),
    notTested(ctx),
    appendix(ctx),
    '</main>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
