// PDFs at a calendar entry (spec 0238): up to ten per entry, 10 MB each. The row holds only the
// name and the size; the path of the file in the private bucket household-documents follows from
// household, entry and file id (Decision 2), the same rule as private.entry_file_path.
import type { EntryFile, Id } from './types';

export const ENTRY_FILES_MAX = 10;
export const ENTRY_FILE_MAX_BYTES = 10 * 1024 * 1024;
const NAME_MAX = 200;

/** The characters meal_plan_entry_files_name_valid refuses: control, direction, invisible. */
const REFUSED =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;
const ENDING = /\.pdf$/i;

/** The name a chosen file is stored under: cleaned, at most 200 characters, always with ".pdf". */
export function pdfFileName(raw: string): string {
  const clean = raw.normalize('NFC').replace(REFUSED, '').trim();
  const ending = ENDING.exec(clean)?.[0] ?? '.pdf';
  const title = [...clean.replace(ENDING, '').trim()];
  return `${title.slice(0, NAME_MAX - ending.length).join('') || 'Dokument'}${ending}`;
}

export function fileTitle(name: string): string {
  return name.replace(ENDING, '');
}

const byName = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

export function sortEntryFiles<T extends { id: Id; name: string }>(files: readonly T[]): T[] {
  return [...files].sort((a, b) => byName.compare(a.name, b.name) || (a.id < b.id ? -1 : 1));
}

export function entryFilePath(householdId: Id, entryId: Id, fileId: Id): string {
  return `${householdId}/entries/${entryId}/${fileId}.pdf`;
}

/** True for a name in household-documents; photos and videos have other folders. */
export function isEntryFilePath(path: string): boolean {
  return path.split('/')[1] === 'entries' && path.endsWith('.pdf');
}

/** AC-003: the start of the file decides, never its ending. PDF readers accept some junk before. */
export function looksLikePdf(start: string): boolean {
  return start.startsWith('%PDF-') || /^[\s\ufeff]*%PDF-/.test(start);
}
