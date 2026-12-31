// Spec 0238: PDFs at a calendar entry — names, limits and the path of a file.
import { describe, expect, it } from 'vitest';

import {
  entryFilePath,
  fileTitle,
  isEntryFilePath,
  looksLikePdf,
  pdfFileName,
  sortEntryFiles,
} from './entry-files';

describe('pdfFileName (spec 0238, REQ-001)', () => {
  it.each([
    ['Kino Ticket.pdf', 'Kino Ticket.pdf'],
    ['  Ticket.PDF ', 'Ticket.PDF'],
    ['Ticket', 'Ticket.pdf'],
    ['Übersicht.pdf', 'Übersicht.pdf'],
    ['a\u202Efdp.exe', 'afdp.exe.pdf'],
    ['Zeile\neins\u0000.pdf', 'Zeileeins.pdf'],
    ['.pdf', 'Dokument.pdf'],
    ['', 'Dokument.pdf'],
  ])('AC-001: %j is kept as %j', (raw, name) => {
    expect(pdfFileName(raw)).toBe(name);
  });

  it('AC-001: a long name is cut to 200 characters and keeps its ending', () => {
    const name = pdfFileName(`${'a'.repeat(300)}.pdf`);
    expect([...name]).toHaveLength(200);
    expect(name.endsWith('a.pdf')).toBe(true);
    expect([...pdfFileName(`${'🎫'.repeat(300)}.pdf`)]).toHaveLength(200);
  });
});

describe('PDFs of an entry (spec 0238)', () => {
  it('Decision 8: shown without ".pdf", sorted by name as a person counts', () => {
    expect(fileTitle('Kino Ticket.pdf')).toBe('Kino Ticket');
    expect(fileTitle('Ticket.PDF')).toBe('Ticket');
    const file = (id: string, name: string) => ({ id, name, sizeBytes: 1 });
    const files = [file('1', 'Ticket 10.pdf'), file('2', 'ticket 2.pdf'), file('3', 'Anfahrt.pdf')];
    expect(sortEntryFiles(files).map(({ id }) => id)).toEqual(['3', '2', '1']);
  });

  it('Decision 2: the path follows from household, entry and file', () => {
    const path = entryFilePath('h', 'e', 'f');
    expect(path).toBe('h/entries/e/f.pdf');
    expect(isEntryFilePath(path)).toBe(true);
    expect(isEntryFilePath('h/recipes/r/f.jpg')).toBe(false);
    expect(isEntryFilePath('h/recipes/r/f.mp4')).toBe(false);
  });

  it('AC-003: only the content tells a PDF, junk before the header is allowed', () => {
    expect(looksLikePdf('%PDF-1.7\n%âãÏÓ')).toBe(true);
    expect(looksLikePdf(`\ufeff\n%PDF-1.4`)).toBe(true);
    expect(looksLikePdf('<html>%PDF</html>')).toBe(false);
    expect(looksLikePdf('')).toBe(false);
  });
});
