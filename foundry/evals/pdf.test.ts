import { describe, expect, it } from 'vitest';

import { daysFrom, ticketPdf } from './cases';
import { pdfOfLines } from './pdf';

const text = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');

describe('fake PDF attachments (spec 0112)', () => {
  it('AC-007: a one-page PDF whose xref points at every object', () => {
    const pdf = text(pdfOfLines(['Hinfahrt (Gl. 7)', 'Osnabrück Hbf']));
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
    // Parentheses are escaped, umlauts stay Latin-1.
    expect(pdf).toContain('(Hinfahrt \\(Gl. 7\\)) Tj');
    expect(pdf).toContain('Osnabrück');
    const xref = Number(/startxref\n(\d+)/.exec(pdf)?.[1]);
    expect(pdf.slice(xref, xref + 4)).toBe('xref');
    const offsets = [...pdf.matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
    expect(offsets).toHaveLength(5);
    offsets.forEach((offset, index) =>
      expect(pdf.slice(offset, offset + 7)).toBe(`${index + 1} 0 obj`),
    );
  });

  it('AC-007: the ticket carries the case days and only invented people', () => {
    const ticket = ticketPdf(daysFrom('2026-12-10'));
    const pdf = Buffer.from(ticket.dataUrl.split(',')[1]!, 'base64').toString('latin1');
    expect(ticket.dataUrl.startsWith('data:application/pdf;base64,')).toBe(true);
    expect(pdf).toContain('Hinfahrt am Mo, 14.12.2026');
    expect(pdf).toContain('Rückfahrt am So, 20.12.2026');
    expect(pdf).toContain('Max Muster');
  });
});
