// PDFs at a calendar entry (spec 0238): tickets, bookings. Each file is uploaded into the private
// bucket household-documents, then attach_entry_file puts it at the entry; a refusal deletes the
// file again. Removing takes only the row, the nightly sweep the file, so "Rückgängig" can bring
// it back. Attaching, removing and opening need the network; a PDF is never kept on the device.
import {
  ENTRY_FILE_MAX_BYTES,
  ENTRY_FILES_MAX,
  entryFilePath,
  fileTitle,
  looksLikePdf,
  pdfFileName,
  sortEntryFiles,
  type EntryFile,
  type Id,
  type MealPlanEntry,
} from '@housekeeping/core';

import { onlineCall } from './backend';
import { adoptOccurrence } from './commands-activity-series';
import {
  commit,
  commitConfirmed,
  commitHeld,
  getData,
  getState,
  isOffline,
  newId,
  NotSavedError,
  OfflineError,
  updateData,
} from './store';
import { isNetworkFailure, isTransient, TransportError } from './transport';

export const ENTRY_FILES_FULL_MESSAGE = `Höchstens ${ENTRY_FILES_MAX} PDFs je Eintrag`;
export const OPEN_NEEDS_NETWORK_MESSAGE = 'Zum Öffnen brauchst du Internet';
const ENTRY_GONE = 'Den Eintrag gibt es nicht mehr.';
const FILE_GONE = 'Diese PDF gibt es nicht mehr.';
const LOAD_FAILED = 'Die PDF ließ sich gerade nicht laden.';

/** A chosen file. It keeps its id when it is sent again, so nothing is attached twice. */
export interface PickedPdf {
  id: Id;
  name: string;
  blob: Blob;
}

export interface AttachResult {
  /** The entry the PDFs hang at: a Termin of a series becomes an entry of its own (AC-005). */
  entryId: Id;
  /** Never to be attached: no PDF, too large, or refused by the server. */
  refused: { name: string; message: string }[];
  /** Not arrived because of the connection: "Erneut versuchen" sends exactly these (AC-004). */
  unsent: PickedPdf[];
}

export function pickedPdf(name: string, blob: Blob): PickedPdf {
  return { id: newId(), name: pdfFileName(name), blob };
}

/** AC-003: why this file cannot be attached; undefined for a PDF of at most 10 MB. */
async function fileProblem({ name, blob }: PickedPdf): Promise<string | undefined> {
  if (blob.size > ENTRY_FILE_MAX_BYTES) return `„${fileTitle(name)}“ ist größer als 10 MB.`;
  if (!looksLikePdf(await blob.slice(0, 1024).text())) return `„${fileTitle(name)}“ ist keine PDF.`;
  return undefined;
}

const isUnsent = (error: unknown) =>
  error instanceof OfflineError || error instanceof NotSavedError || isTransient(error);

function refusal(error: unknown, name: string): string {
  const code = error instanceof TransportError ? error.code : undefined;
  if (code === 'too_many_files') return ENTRY_FILES_FULL_MESSAGE;
  if (code === 'entry_not_found') return ENTRY_GONE;
  return error instanceof TransportError
    ? `„${fileTitle(name)}“ ließ sich nicht anhängen.`
    : error instanceof Error
      ? error.message
      : String(error);
}

function changeFiles(entryId: Id, change: (files: EntryFile[]) => EntryFile[]): void {
  updateData((data) => ({
    ...data,
    planEntries: data.planEntries.map((entry) => {
      if (entry.id !== entryId) return entry;
      const files = change(entry.files ?? []);
      return { ...entry, files: files.length > 0 ? files : undefined };
    }),
  }));
}

const filesOf = (entryId: Id) =>
  getData().planEntries.find((entry) => entry.id === entryId)?.files ?? [];

const added = (file: EntryFile) => (files: EntryFile[]) =>
  sortEntryFiles([...files.filter(({ id }) => id !== file.id), file]);

/** False when an earlier try had brought the file there already. */
async function upload(path: string, blob: Blob): Promise<boolean> {
  try {
    await onlineCall((transport) => transport.uploadDocument(path, blob));
    return true;
  } catch (error) {
    if (!(error instanceof TransportError && error.code === 'already_exists')) throw error;
    return false;
  }
}

/** A refused file goes at once; one that cannot be removed is taken by the nightly sweep. */
async function removeQuietly(path: string): Promise<void> {
  try {
    await onlineCall((transport) => transport.removeDocuments([path]));
  } catch (error) {
    console.warn(
      `Removing a PDF failed: ${error instanceof TransportError ? error.code : 'unknown'}`,
    );
  }
}

/**
 * Attaches the chosen PDFs to `entry`, one after the other. Rejects before anything is sent when
 * offline (OfflineError) or when they would be more than ten (ENTRY_FILES_FULL_MESSAGE, AC-002).
 * After a broken connection the rest is `unsent`.
 */
export async function attachEntryFiles(
  entry: MealPlanEntry,
  picked: readonly PickedPdf[],
): Promise<AttachResult> {
  if (isOffline()) throw new OfflineError();
  const { series } = entry;
  const entryId = series ? ownEntryId(entry.id) : entry.id;
  const known = new Set(filesOf(entryId).map(({ id }) => id));
  const waiting = picked.filter(({ id }) => !known.has(id));
  const refused: AttachResult['refused'] = [];
  const fitting: PickedPdf[] = [];
  for (const file of waiting) {
    const problem = await fileProblem(file);
    if (problem) refused.push({ name: file.name, message: problem });
    else fitting.push(file);
  }
  if (known.size + fitting.length > ENTRY_FILES_MAX) throw new Error(ENTRY_FILES_FULL_MESSAGE);

  const householdId = getState().activeHouseholdId;
  // True for a Termin whose change arrived although its answer got lost.
  let adopted = getData().planEntries.some(({ id }) => id === entryId);
  const result: AttachResult = { entryId: adopted ? entryId : entry.id, refused, unsent: [] };
  for (const [index, file] of fitting.entries()) {
    const path = entryFilePath(householdId, entryId, file.id);
    let uploaded = false;
    try {
      uploaded = await upload(path, file.blob);
      if (series && !adopted) {
        await commitHeld(() => adoptOccurrence(series.seriesId, series.on, entryId));
        adopted = true;
        ownEntryIds.delete(entry.id);
        result.entryId = entryId;
      }
      await commitConfirmed(
        {
          path: 'rpc',
          held: true,
          send: (transport) => transport.attachEntryFile(householdId, entryId, file.id, file.name),
        },
        () =>
          changeFiles(entryId, added({ id: file.id, name: file.name, sizeBytes: file.blob.size })),
      );
    } catch (error) {
      if (isUnsent(error)) {
        result.unsent = fitting.slice(index);
        return result;
      }
      result.refused.push({ name: file.name, message: refusal(error, file.name) });
      // A file of an earlier try may have been attached, and an undo may still need it: the sweep's.
      if (uploaded) await removeQuietly(path);
    }
  }
  return result;
}

/**
 * The entry a Termin becomes, by the Termin's id: trying again after a lost answer goes on with the
 * same one instead of making a second (AC-005).
 */
const ownEntryIds = new Map<Id, Id>();
function ownEntryId(terminId: Id): Id {
  const id = ownEntryIds.get(terminId) ?? newId();
  ownEntryIds.set(terminId, id);
  return id;
}

/** Takes a PDF off its entry; returns "Rückgängig" (AC-013). Throws OfflineError. */
export function removeEntryFile(entryId: Id, fileId: Id): () => void {
  const file = filesOf(entryId).find(({ id }) => id === fileId);
  if (!file) throw new Error(FILE_GONE);
  const householdId = getState().activeHouseholdId;
  commit({ path: 'rpc', send: (transport) => transport.removeEntryFile(householdId, fileId) }, () =>
    changeFiles(entryId, (files) => files.filter(({ id }) => id !== fileId)),
  );
  return () =>
    commit(
      {
        path: 'rpc',
        send: (transport) => transport.attachEntryFile(householdId, entryId, fileId, file.name),
        rejectedMessage: (error) => refusal(error, file.name),
      },
      () => changeFiles(entryId, added(file)),
    );
}

/** The PDF itself, always from the server (AC-009). Rejects with a German message to show. */
export async function downloadEntryFile(
  entryId: Id,
  fileId: Id,
  signal?: AbortSignal,
): Promise<Blob> {
  if (isOffline()) throw new Error(OPEN_NEEDS_NETWORK_MESSAGE);
  const path = entryFilePath(getState().activeHouseholdId, entryId, fileId);
  try {
    return await onlineCall((transport) => transport.downloadDocument(path, signal));
  } catch (error) {
    if (error instanceof OfflineError || isNetworkFailure(error))
      throw new Error(OPEN_NEEDS_NETWORK_MESSAGE, { cause: error });
    const gone = error instanceof TransportError && error.code === 'not_found';
    throw new Error(gone ? FILE_GONE : LOAD_FAILED, { cause: error });
  }
}
