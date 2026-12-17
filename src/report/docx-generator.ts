import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlignTable,
  WidthType,
  type FileChild,
  type IParagraphOptions,
  type IRunOptions,
  type ISectionOptions,
} from 'docx';
import { labelOutcome } from '../engine/verdict.ts';
import type { Outcome, RunCell } from '../shared/types.ts';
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

/** A4 portrait in twips; docx swaps the sides itself for landscape sections. */
const A4 = { width: 11906, height: 16838 };
const MARGIN = 1134; // 2 cm
const HEADER_MARGIN = 567; // 1 cm
const PORTRAIT_WIDTH = A4.width - 2 * MARGIN;
const LANDSCAPE_WIDTH = A4.height - 2 * MARGIN;
/** ImageRun sizes are CSS pixels (96 dpi): 15 twips each. */
const IMAGE_MAX_WIDTH = Math.floor(PORTRAIT_WIDTH / 15);
const IMAGE_MAX_HEIGHT = 560;

/** PRD section 13: Times New Roman 12 for the academic ID report, Arial 11 for EN. */
const FONT: Readonly<Record<Lang, { name: string; size: number }>> = {
  id: { name: 'Times New Roman', size: 24 },
  en: { name: 'Arial', size: 22 },
};
/** Table text in half-points; 9 pt is the PRD minimum. */
const DENSE = 18;
const TABLE_TEXT = 20;
const NAVY = '071B33';
const PANEL = '0D2747';
const WARNING = 'B3261E';
/** PRD section 12 outcome colours, lightened for print. Every cell also states its outcome. */
const SHADE: Readonly<Record<Outcome, string>> = {
  OK: 'C7EAD5',
  LEAK: 'FFD6D7',
  BLOCKED: 'FFEBC7',
  REVIEW: 'E6EAEE',
  NOT_TESTED: 'F2F2F2',
};
/** No | Scenario | Actor | Steps | Expected | Actual | Conclusion | Evidence; sums to LANDSCAPE_WIDTH. */
const BLACK_BOX_WIDTHS = [520, 1900, 1350, 2300, 1550, 2500, 1450, 3000];

const GRID_BORDER = { style: BorderStyle.SINGLE, size: 4, color: '9AA9BA' };
const TABLE_BORDERS = {
  top: GRID_BORDER,
  bottom: GRID_BORDER,
  left: GRID_BORDER,
  right: GRID_BORDER,
  insideHorizontal: GRID_BORDER,
  insideVertical: GRID_BORDER,
};
const MARKER_BORDER = { style: BorderStyle.SINGLE, size: 12, color: 'FFB020', space: 4 };

/** Builder state: captions are numbered in document order. */
interface Ctx {
  model: ReportModel;
  t: ReportText;
  tables: number;
  figures: number;
}

function paragraph(
  value: string,
  run: IRunOptions = {},
  options: IParagraphOptions = {},
): Paragraph {
  return new Paragraph({ ...options, children: [new TextRun({ ...run, text: value })] });
}

function heading2(value: string): Paragraph {
  return new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(value)] });
}

function bullet(value: string): Paragraph {
  return new Paragraph({ bullet: { level: 0 }, children: [new TextRun(value)] });
}

function chapter(ctx: Ctx, key: keyof typeof CHAPTER, pageBreakBefore: boolean): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    ...(pageBreakBefore ? { pageBreakBefore: true } : {}),
    children: [new TextRun(`${CHAPTER[key]}. ${ctx.t.chapters[key]}`)],
  });
}

/** Editable caption paragraph in Word's Caption style, kept with the table below it. */
function tableCaption(ctx: Ctx, value: string): Paragraph {
  ctx.tables += 1;
  return new Paragraph({
    style: 'Caption',
    keepNext: true,
    children: [new TextRun(ctx.t.tableCaption(ctx.tables, value))],
  });
}

function tableCell(input: CellInput, width: number, size: number, header: boolean): TableCell {
  const data: CellData = typeof input === 'string' ? { lines: [input] } : input;
  const fill = header ? PANEL : data.outcome === undefined ? undefined : SHADE[data.outcome];
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    verticalAlign: VerticalAlignTable.TOP,
    ...(fill === undefined ? {} : { shading: { type: ShadingType.CLEAR, color: 'auto', fill } }),
    children: (data.lines.length === 0 ? [''] : data.lines).map(
      (line) =>
        new Paragraph({
          spacing: { after: 0, line: 240 },
          ...(data.numeric === true ? { alignment: AlignmentType.RIGHT } : {}),
          children: [
            new TextRun({
              text: line,
              size,
              ...(header || data.strong === true ? { bold: true } : {}),
              ...(header ? { color: 'FFFFFF' } : {}),
            }),
          ],
        }),
    ),
  });
}

/** Real Word table: fixed column grid, header row repeated on every page, rows never split. */
function table(
  widths: readonly number[],
  header: readonly string[] | null,
  rows: readonly (readonly CellInput[])[],
  size: number,
): Table {
  const row = (cells: readonly CellInput[], isHeader: boolean): TableRow =>
    new TableRow({
      cantSplit: true,
      ...(isHeader ? { tableHeader: true } : {}),
      children: widths.map((width, i) => tableCell(cells[i] ?? '', width, size, isHeader)),
    });
  return new Table({
    width: { size: widths.reduce((sum, w) => sum + w, 0), type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: TABLE_BORDERS,
    margins: { top: 40, bottom: 40, left: 80, right: 80 },
    rows: [
      ...(header === null ? [] : [row(header, true)]),
      ...rows.map((cells) => row(cells, false)),
    ],
  });
}

function keyValueTable(rows: readonly Row[], header: readonly [string, string] | null): Table {
  return table(
    [3000, PORTRAIT_WIDTH - 3000],
    header,
    rows.map(([key, value]) => [{ lines: [key], strong: true }, value]),
    TABLE_TEXT,
  );
}

function section(ctx: Ctx, landscape: boolean, children: FileChild[]): ISectionOptions {
  const { t, model } = ctx;
  const title = new TextRun({
    text: `${t.title}: ${model.run.product}`,
    size: DENSE,
    color: '555555',
  });
  // PRD section 13: a preliminary report carries the marker in every header.
  const headerRuns =
    model.run.policyStatus === 'preliminary'
      ? [
          new TextRun({ text: t.preliminaryMarker, bold: true, size: DENSE, color: WARNING }),
          new TextRun({ text: '  |  ', size: DENSE, color: '555555' }),
          title,
        ]
      : [title];
  return {
    properties: {
      page: {
        size: {
          width: A4.width,
          height: A4.height,
          orientation: landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
        },
        margin: {
          top: MARGIN,
          right: MARGIN,
          bottom: MARGIN,
          left: MARGIN,
          header: HEADER_MARGIN,
          footer: HEADER_MARGIN,
        },
      },
    },
    headers: {
      default: new Header({
        children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: headerRuns })],
      }),
    },
    footers: {
      default: new Footer({
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                size: DENSE,
                children: [
                  `${t.page.word} `,
                  PageNumber.CURRENT,
                  ` ${t.page.of} `,
                  PageNumber.TOTAL_PAGES,
                ],
              }),
            ],
          }),
        ],
      }),
    },
    children,
  };
}

function cover(ctx: Ctx): FileChild[] {
  const { t, model } = ctx;
  const preliminary = model.run.policyStatus === 'preliminary';
  return [
    ...(preliminary
      ? [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: SHADE.BLOCKED },
            border: {
              top: MARKER_BORDER,
              bottom: MARKER_BORDER,
              left: MARKER_BORDER,
              right: MARKER_BORDER,
            },
            children: [
              new TextRun({ text: t.preliminaryMarker, bold: true, size: 28, color: NAVY }),
            ],
          }),
          paragraph(t.preliminaryNotice),
        ]
      : []),
    new Paragraph({
      heading: HeadingLevel.TITLE,
      children: [new TextRun(preliminary ? `${t.title} (PRELIMINARY)` : t.title)],
    }),
    paragraph(
      model.run.product,
      { bold: true, size: 36, color: PANEL },
      { alignment: AlignmentType.CENTER, spacing: { after: 480 } },
    ),
    keyValueTable(coverRows(t, model), null),
    paragraph(t.subtitle, { italics: true }, { spacing: { before: 360 } }),
    paragraph(t.disclaimer, { bold: true }),
  ];
}

function summary(ctx: Ctx): FileChild[] {
  const { t, model } = ctx;
  const { run, counts } = model;
  const notice = t.stateNotice[run.state];
  const flagged = model.findings.filter((c) => c.outcome === 'LEAK' || c.outcome === 'BLOCKED');
  return [
    chapter(ctx, 'summary', true),
    paragraph(t.summaryIntro(scopeText(t, model))),
    ...(notice === null ? [] : [paragraph(notice)]),
    tableCaption(ctx, t.captions.summary),
    table(
      [2600, PORTRAIT_WIDTH - 4300, 1700],
      t.columns.summary,
      summaryRows(t, model),
      TABLE_TEXT,
    ),
    heading2(t.sections.keyFindings),
    ...(flagged.length === 0
      ? [paragraph(t.noKeyFindings)]
      : [
          ...flagged.slice(0, KEY_FINDINGS).map((c) => bullet(keyFindingText(t, model, c))),
          ...(flagged.length > KEY_FINDINGS
            ? [paragraph(t.moreFindings(flagged.length - KEY_FINDINGS, CHAPTER.findings))]
            : []),
          ...(run.policyStatus === 'preliminary'
            ? [paragraph(t.notProvenNote, { italics: true })]
            : []),
        ]),
    ...(counts.REVIEW > 0 ? [paragraph(t.reviewCount(counts.REVIEW))] : []),
  ];
}

function environment(ctx: Ctx): FileChild[] {
  const { t, model } = ctx;
  const { limitations } = model.run;
  return [
    chapter(ctx, 'environment', true),
    heading2(t.sections.environment),
    tableCaption(ctx, t.captions.environment),
    keyValueTable(environmentRows(t, model), t.columns.keyValue),
    heading2(t.sections.actors),
    tableCaption(ctx, t.captions.actors),
    table([900, 4369, 4369], t.columns.actors, actorRows(model), TABLE_TEXT),
    heading2(t.sections.method),
    paragraph(t.method),
    heading2(t.sections.limitations),
    ...t.fixedLimitations.map((line) => bullet(line)),
    ...(limitations.length === 0
      ? []
      : [paragraph(t.runLimitations), ...limitations.map((line) => bullet(line))]),
    paragraph(t.disclaimer, { bold: true }),
  ];
}

function matrix(ctx: Ctx, width: number, pageBreakBefore: boolean): FileChild[] {
  const { t, model } = ctx;
  const actors = model.run.actors.length;
  const routeWidth = actors === 0 ? width : Math.round(width * 0.28);
  const actorWidth = Math.floor((width - routeWidth) / Math.max(1, actors));
  return [
    chapter(ctx, 'matrix', pageBreakBefore),
    paragraph(t.matrixLegend),
    tableCaption(ctx, t.captions.matrix),
    table(
      [routeWidth, ...model.run.actors.map(() => actorWidth)],
      matrixHeader(t, model),
      matrixRows(model),
      DENSE,
    ),
  ];
}

function blackBox(ctx: Ctx, pageBreakBefore: boolean): FileChild[] {
  const { t, model } = ctx;
  return [
    chapter(ctx, 'blackBox', pageBreakBefore),
    paragraph(t.blackBoxIntro),
    tableCaption(ctx, t.captions.blackBox),
    table(BLACK_BOX_WIDTHS, t.columns.blackBox, blackBoxRows(t, model), DENSE),
  ];
}

function screenshot(ctx: Ctx, cell: RunCell): FileChild[] {
  const { t, model } = ctx;
  if (cell.screenshot === null) return [paragraph(`${t.fields.screenshot}: ${t.evidence.none}`)];
  const evidence = evidenceOf(model, cell);
  const png = evidence?.png ?? null;
  if (evidence === undefined || png === null) {
    return [paragraph(`${t.fields.screenshot}: ${t.evidence.unavailable}`)];
  }
  const route = routeOf(model, cell);
  ctx.figures += 1;
  const caption = t.figureCaption(ctx.figures, t.captions.screenshot(route.id, cell.actorId));
  const label = labelOutcome(cell.outcome, model.run.policyStatus);
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      keepNext: true,
      children: [
        new ImageRun({
          type: 'png',
          data: png,
          transformation: fitImage(evidence, IMAGE_MAX_WIDTH, IMAGE_MAX_HEIGHT),
          altText: {
            name: caption,
            title: caption,
            description: `${t.fields.screenshot}: ${route.name} (${route.path}), ${actorText(
              model,
              cell.actorId,
            )}, ${label}`,
          },
        }),
      ],
    }),
    new Paragraph({
      style: 'Caption',
      alignment: AlignmentType.CENTER,
      children: [new TextRun(caption)],
    }),
    ...(evidence.status === 'mismatch'
      ? [paragraph(t.evidence.mismatchWarning, { bold: true, color: WARNING })]
      : []),
  ];
}

function findings(ctx: Ctx): FileChild[] {
  const { t, model } = ctx;
  const children: FileChild[] = [chapter(ctx, 'findings', false)];
  if (model.findings.length === 0) return [...children, paragraph(t.noFindings)];
  children.push(paragraph(t.findingsIntro(model.findings.length)));
  model.findings.forEach((cell, i) => {
    const route = routeOf(model, cell);
    const label = labelOutcome(cell.outcome, model.run.policyStatus);
    children.push(
      heading2(`${CHAPTER.findings}.${i + 1} ${label}: ${route.name} × ${cell.actorId}`),
      paragraph(findingStatusText(t, model, cell), { bold: true }),
      tableCaption(ctx, t.captions.facts(route.id, cell.actorId)),
      keyValueTable(factRows(t, model, cell), t.columns.facts),
      ...screenshot(ctx, cell),
    );
  });
  return children;
}

function notTested(ctx: Ctx): FileChild[] {
  const { t, model } = ctx;
  return [
    chapter(ctx, 'notTested', true),
    ...(model.notTested.length === 0
      ? [paragraph(t.allTested)]
      : [
          tableCaption(ctx, t.captions.notTested),
          table([600, 2600, 1800, 2000, 2638], t.columns.notTested, notTestedRows(t, model), DENSE),
        ]),
  ];
}

function appendix(ctx: Ctx): FileChild[] {
  const { t, model } = ctx;
  return [
    chapter(ctx, 'appendix', true),
    ...(model.screenshots.length === 0
      ? [paragraph(t.noScreenshots)]
      : [
          paragraph(t.hashNote),
          tableCaption(ctx, t.captions.hashes),
          table([600, 2000, 2400, 3138, 1500], t.columns.hashes, hashRows(t, model), DENSE),
        ]),
    heading2(t.sections.versions),
    tableCaption(ctx, t.captions.versions),
    keyValueTable(versionRows(t, model), t.columns.keyValue),
  ];
}

/** PRD section 13 DOCX: A4, real headings, tables and captions; the black-box table is landscape. */
export async function buildDocx(model: ReportModel, lang: Lang): Promise<Buffer> {
  const t = TEXT[lang];
  const ctx: Ctx = { model, t, tables: 0, figures: 0 };
  const font = FONT[lang];
  // Built in document order, so table and figure numbers follow the pages.
  const front = [...cover(ctx), ...summary(ctx), ...environment(ctx)];
  const sections =
    model.run.actors.length > WIDE_MATRIX_ACTORS
      ? [
          section(ctx, false, front),
          section(ctx, true, [...matrix(ctx, LANDSCAPE_WIDTH, false), ...blackBox(ctx, true)]),
        ]
      : [
          section(ctx, false, [...front, ...matrix(ctx, PORTRAIT_WIDTH, true)]),
          section(ctx, true, blackBox(ctx, false)),
        ];
  sections.push(section(ctx, false, [...findings(ctx), ...notTested(ctx), ...appendix(ctx)]));

  const headingParagraph = {
    spacing: { before: 240, after: 120 },
    keepNext: true,
    keepLines: true,
  };
  const doc = new Document({
    creator: 'RoleProof',
    title: `${t.title}: ${model.run.product}`,
    description: t.subtitle,
    styles: {
      default: {
        document: {
          run: { font: font.name, size: font.size, language: { value: t.locale } },
          paragraph: { spacing: { after: 120, line: 276 } },
        },
        title: {
          run: { size: 44, bold: true, color: NAVY },
          paragraph: { alignment: AlignmentType.CENTER, spacing: { before: 960, after: 240 } },
        },
        heading1: {
          run: { size: 32, bold: true, color: NAVY },
          paragraph: { ...headingParagraph, outlineLevel: 0 },
        },
        heading2: {
          run: { size: 26, bold: true, color: NAVY },
          paragraph: { ...headingParagraph, outlineLevel: 1 },
        },
        caption: {
          run: { size: TABLE_TEXT, bold: true, color: NAVY },
          paragraph: { spacing: { before: 160, after: 80 } },
        },
      },
    },
    sections,
  });
  return Packer.toBuffer(doc);
}
