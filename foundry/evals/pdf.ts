// Spec 0112: the eval's PDF attachments (a train ticket, a club letter) are made here from fake
// data, so no real ticket or personal data ever enters the repository. One page, Helvetica, one
// text line per entry; enough for the model, which reads the PDF's text.

const escape = (line: string) => line.replace(/[\\()]/g, (char) => `\\${char}`);

/** Latin-1 bytes (WinAnsiEncoding): umlauts and „ß“ stay readable; anything else becomes „?“. */
function latin1(text: string): number[] {
  return [...text].map((char) => {
    const code = char.codePointAt(0) ?? 63;
    return code <= 0xff ? code : 63;
  });
}

/** A one-page PDF (version 1.4) with the lines top-down; empty lines leave a gap. */
export function pdfOfLines(lines: readonly string[]): Uint8Array {
  const content = [
    'BT',
    '/F1 11 Tf',
    '14 TL',
    '50 790 Td',
    ...lines.map((line) => `(${escape(line)}) Tj T*`),
    'ET',
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Length ${latin1(content).length} >>\nstream\n${content}\nendstream`,
  ];
  const bytes: number[] = latin1('%PDF-1.4\n');
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(bytes.length);
    bytes.push(...latin1(`${index + 1} 0 obj\n${body}\nendobj\n`));
  });
  const xref = bytes.length;
  const table = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n `),
    'trailer',
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    'startxref',
    String(xref),
    '%%EOF',
  ].join('\n');
  bytes.push(...latin1(`${table}\n`));
  return Uint8Array.from(bytes);
}

/** A data URL as the app sends attachments. */
export const pdfDataUrl = (pdf: Uint8Array): string =>
  `data:application/pdf;base64,${Buffer.from(pdf).toString('base64')}`;
