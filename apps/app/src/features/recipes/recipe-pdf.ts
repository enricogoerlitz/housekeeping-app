import type { RecipePdfContent } from '@housekeeping/core';
import type { jsPDF as JsPdf } from 'jspdf';

// Spec 0164: draws the recipe's PDF with jsPDF, loaded only when someone asks for a PDF, so it
// stays out of the main bundle (Decision 3). What goes in is decided in core (recipePdfContent);
// this file only places it on A4 pages. It imports nothing from React Native, so a script can
// render a PDF in Node to look at it.

/** Colours of the PDF: the light Markthalle theme (DESIGN.md), passed in by the app. */
export interface RecipePdfColors {
  text: string;
  muted: string;
  accent: string;
  border: string;
}

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN = 18;
const CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN;
/** The last line of text ends here; the footer sits below. */
const BOTTOM = PAGE_HEIGHT - MARGIN;
const FOOTER_Y = PAGE_HEIGHT - 11;
const PHOTO_MAX_HEIGHT = 80;
const AMOUNT_WIDTH = 30;
const STEP_INDENT = 9;
const GROUP_INDENT = 4;
const PT = 0.3528;

const SIZE = { title: 24, facts: 10, body: 10.5, section: 13, group: 11, subgroup: 10, footer: 8 };

type Font = 'helvetica' | 'times';
type Style = 'normal' | 'bold' | 'italic';

/** Height of one line of text at a font size, in mm. */
function lineHeight(size: number): number {
  return size * PT * 1.4;
}

function imageFormat(bytes: Uint8Array): 'JPEG' | 'PNG' | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'JPEG';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'PNG';
  }
  return undefined;
}

class Writer {
  y = MARGIN;

  constructor(
    readonly doc: JsPdf,
    readonly colors: RecipePdfColors,
  ) {}

  font(font: Font, style: Style, size: number, color: string) {
    this.doc.setFont(font, style);
    this.doc.setFontSize(size);
    this.doc.setTextColor(color);
  }

  /** A new page when `height` does not fit any more on this one. */
  room(height: number) {
    if (this.y + height <= BOTTOM) return;
    this.doc.addPage();
    this.y = MARGIN;
  }

  /** Wrapped text at `x`, `width` wide; breaks pages between lines. */
  paragraph(text: string, x: number, width: number, size: number) {
    const lines = this.doc.splitTextToSize(text, width) as string[];
    const height = lineHeight(size);
    for (const line of lines) {
      this.room(height);
      this.doc.text(line, x, this.y, { baseline: 'top' });
      this.y += height;
    }
  }

  /** A section heading with a fine line, kept together with what follows. */
  section(title: string) {
    this.y += 6;
    this.room(lineHeight(SIZE.section) + 3 + 2 * lineHeight(SIZE.body));
    this.font('helvetica', 'bold', SIZE.section, this.colors.accent);
    this.doc.text(title, MARGIN, this.y, { baseline: 'top' });
    this.y += lineHeight(SIZE.section);
    this.doc.setDrawColor(this.colors.border);
    this.doc.setLineWidth(0.3);
    this.doc.line(MARGIN, this.y, MARGIN + CONTENT_WIDTH, this.y);
    this.y += 3;
  }
}

function drawPhoto(writer: Writer, photo: Uint8Array | undefined) {
  if (!photo) return;
  const format = imageFormat(photo);
  if (!format) return;
  try {
    const { width, height } = writer.doc.getImageProperties(photo);
    if (!width || !height) return;
    const ratio = width / height;
    let w = CONTENT_WIDTH;
    let h = w / ratio;
    if (h > PHOTO_MAX_HEIGHT) {
      h = PHOTO_MAX_HEIGHT;
      w = h * ratio;
    }
    writer.doc.addImage(photo, format, MARGIN + (CONTENT_WIDTH - w) / 2, writer.y, w, h);
    writer.y += h + 7;
  } catch {
    // A photo the PDF cannot take leaves the PDF without one (AC-016).
  }
}

function drawIngredients(writer: Writer, content: RecipePdfContent) {
  if (content.ingredients.length === 0) return;
  const { colors } = writer;
  writer.section('Zutaten');
  content.ingredients.forEach((group, index) => {
    const indent = Math.max(0, group.level - 1) * GROUP_INDENT;
    if (group.heading) {
      const size = group.level <= 1 ? SIZE.group : SIZE.subgroup;
      writer.y += index === 0 ? 0 : 2.5;
      writer.room(lineHeight(size) + lineHeight(SIZE.body));
      writer.font('helvetica', 'bold', size, group.level <= 1 ? colors.text : colors.muted);
      writer.doc.text(group.heading, MARGIN + indent, writer.y, { baseline: 'top' });
      writer.y += lineHeight(size) + 0.5;
    }
    for (const line of group.lines) {
      const textX = MARGIN + indent + AMOUNT_WIDTH;
      writer.font('helvetica', 'normal', SIZE.body, colors.text);
      const lines = writer.doc.splitTextToSize(line.text, CONTENT_WIDTH - indent - AMOUNT_WIDTH);
      const height = lineHeight(SIZE.body);
      writer.room(height);
      if (line.amount) {
        writer.font('helvetica', 'bold', SIZE.body, colors.text);
        const amount = writer.doc.splitTextToSize(line.amount, AMOUNT_WIDTH - 2) as string[];
        writer.doc.text(amount[0] ?? '', MARGIN + indent, writer.y, { baseline: 'top' });
        writer.font('helvetica', 'normal', SIZE.body, colors.text);
      }
      for (const [i, text] of (lines as string[]).entries()) {
        if (i > 0) writer.room(height);
        writer.doc.text(text, textX, writer.y, { baseline: 'top' });
        writer.y += height;
      }
      writer.y += 0.8;
    }
  });
}

function drawSteps(writer: Writer, content: RecipePdfContent) {
  if (content.steps.length === 0 && !content.leadTime) return;
  const { colors } = writer;
  writer.section('Zubereitung');
  if (content.leadTime) {
    writer.font('helvetica', 'italic', SIZE.body, colors.muted);
    writer.paragraph(content.leadTime, MARGIN, CONTENT_WIDTH, SIZE.body);
    writer.y += 2;
  }
  content.steps.forEach((step, index) => {
    const height = lineHeight(SIZE.body);
    writer.room(height);
    writer.font('helvetica', 'bold', SIZE.body, colors.accent);
    writer.doc.text(`${index + 1}.`, MARGIN, writer.y, { baseline: 'top' });
    writer.font('helvetica', 'normal', SIZE.body, colors.text);
    writer.paragraph(step, MARGIN + STEP_INDENT, CONTENT_WIDTH - STEP_INDENT, SIZE.body);
    writer.y += 2.2;
  });
}

function drawFooters(writer: Writer, footer: string) {
  const { doc, colors } = writer;
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(SIZE.footer);
    doc.setTextColor(colors.muted);
    doc.text(footer, MARGIN, FOOTER_Y, { baseline: 'top' });
    if (pages > 1) {
      doc.text(`Seite ${page} von ${pages}`, PAGE_WIDTH - MARGIN, FOOTER_Y, {
        baseline: 'top',
        align: 'right',
      });
    }
  }
}

/** The recipe as an A4 PDF; `photo` is the main photo as JPEG (or PNG) bytes, if there is one. */
export async function renderRecipePdf(
  content: RecipePdfContent,
  photo: Uint8Array | undefined,
  colors: RecipePdfColors,
): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  doc.setProperties({ title: content.title, creator: 'Housekeeping' });
  const writer = new Writer(doc, colors);

  drawPhoto(writer, photo);

  writer.font('times', 'bold', SIZE.title, colors.text);
  writer.paragraph(content.title, MARGIN, CONTENT_WIDTH, SIZE.title);
  writer.y += 1;
  writer.font('helvetica', 'normal', SIZE.facts, colors.muted);
  writer.paragraph(content.facts, MARGIN, CONTENT_WIDTH, SIZE.facts);
  if (content.description) {
    writer.y += 3;
    writer.font('helvetica', 'normal', SIZE.body, colors.text);
    writer.paragraph(content.description, MARGIN, CONTENT_WIDTH, SIZE.body);
  }

  drawIngredients(writer, content);
  drawSteps(writer, content);

  if (content.notes) {
    writer.section('Notizen');
    writer.font('helvetica', 'normal', SIZE.body, colors.text);
    writer.paragraph(content.notes, MARGIN, CONTENT_WIDTH, SIZE.body);
  }
  if (content.links.length > 0) {
    writer.section('Links');
    writer.font('helvetica', 'normal', SIZE.body, colors.text);
    for (const link of content.links) {
      writer.paragraph(link, MARGIN, CONTENT_WIDTH, SIZE.body);
      writer.y += 1;
    }
  }

  drawFooters(writer, content.footer);
  return doc.output('blob');
}
