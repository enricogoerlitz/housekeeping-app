// Spec 0238: PDFs at a calendar entry — attaching (upload, then attach_entry_file), removing,
// "Rückgängig", a Termin of a series, "Wiederholen" and opening — against the in-memory server.
import { entryFilePath, seriesEntryId, type MealPlanEntry } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { H, withBackend } from './backend-test-helpers';
import {
  adoptOccurrence,
  createActivitySeries,
  plannedEntryOf,
  repeatPlanEntry,
} from './commands-activity-series';
import { deleteHouseholdOnServer } from './commands-household';
import { addPlanEntry, removePlanEntry } from './commands-plan';
import {
  attachEntryFiles,
  downloadEntryFile,
  ENTRY_FILES_FULL_MESSAGE,
  OPEN_NEEDS_NETWORK_MESSAGE,
  pickedPdf,
  removeEntryFile,
  type AttachResult,
  type PickedPdf,
} from './entry-files';
import { NADJA } from './seed/demo';
import { getData, OfflineError, snapshot } from './store';
import { TransportError } from './transport';

const fx = withBackend();
const pdf = (name: string, text = '%PDF-1.7 ticket') =>
  pickedPdf(name, new Blob([text], { type: 'application/pdf' }));
const names = (entryId: string) =>
  (getData().planEntries.find((entry) => entry.id === entryId)?.files ?? []).map(
    ({ name }) => name,
  );

function newEntry(): string {
  const { household } = getData();
  return addPlanEntry({
    date: '2026-12-31',
    slotId: household.mealSlots[0]?.id ?? '',
    kind: 'text',
    text: 'Kino',
    eaterIds: [],
  });
}
const entryOf = (id: string) => {
  const entry = getData().planEntries.find((candidate) => candidate.id === id);
  if (!entry) throw new Error('no entry');
  return entry;
};

async function attachTo(entry: MealPlanEntry, files: PickedPdf[]): Promise<AttachResult> {
  const done = attachEntryFiles(entry, files);
  await fx.settle();
  return done;
}
const attach = (entryId: string, files: PickedPdf[]) => attachTo(entryOf(entryId), files);

/** The Termin of 7 January 2027 of a weekly activity. */
async function startedSeries(): Promise<MealPlanEntry & { series: { seriesId: string } }> {
  await fx.startEnrico();
  const { household, activities } = getData();
  const seriesId = createActivitySeries({
    activityId: activities[0]?.id ?? '',
    rule: { type: 'weekly', every: 1, weekdays: [4] },
    startsOn: '2026-12-31',
    slotId: household.mealSlots[0]?.id ?? '',
    eaterIds: [],
    guests: 0,
  });
  await fx.settle();
  const termin = plannedEntryOf(seriesEntryId(seriesId, '2027-01-07'));
  if (!termin?.series) throw new Error('no Termin');
  return { ...termin, series: termin.series };
}

async function started(): Promise<string> {
  await fx.startEnrico();
  const id = newEntry();
  await fx.settle();
  fx.clearCalls();
  return id;
}

describe('PDF anhängen (spec 0238, REQ-001)', () => {
  it('AC-001: two PDFs are uploaded, then attached; Nadja sees them after her pull', async () => {
    const id = await started();
    const result = await attach(id, [pdf('Ticket 2.pdf'), pdf('Ticket 1.pdf')]);
    expect(result).toEqual({ entryId: id, refused: [], unsent: [] });
    expect(names(id)).toEqual(['Ticket 1.pdf', 'Ticket 2.pdf']);
    expect(fx.calls.map((call) => call.fn)).toEqual([
      'uploadDocument',
      'attachEntryFile',
      'uploadDocument',
      'attachEntryFile',
    ]);
    const nadja = await fx.startNadja();
    const seen = fx.nadjaData(nadja).planEntries.find((entry) => entry.id === id)?.files;
    expect(seen?.map(({ name }) => name)).toEqual(['Ticket 1.pdf', 'Ticket 2.pdf']);
  });

  it('AC-002: with nine PDFs, three more are refused before anything is uploaded', async () => {
    const id = await started();
    await attach(
      id,
      Array.from({ length: 9 }, (_, n) => pdf(`${n}.pdf`)),
    );
    fx.clearCalls();
    await expect(
      attachEntryFiles(entryOf(id), [pdf('a.pdf'), pdf('b.pdf'), pdf('c.pdf')]),
    ).rejects.toThrow(ENTRY_FILES_FULL_MESSAGE);
    expect(fx.calls).toEqual([]);
  });

  it('AC-002: the eleventh from two devices at once is refused, and its file goes again', async () => {
    const id = await started();
    await attach(
      id,
      Array.from({ length: 9 }, (_, n) => pdf(`${n}.pdf`)),
    );
    fx.server.failNext('attach_entry_file', new TransportError('permanent', 'too_many_files', 400));
    fx.clearCalls();
    const result = await attach(id, [pdf('zehn.pdf')]);
    expect(result.refused).toEqual([{ name: 'zehn.pdf', message: ENTRY_FILES_FULL_MESSAGE }]);
    expect(names(id)).toHaveLength(9);
    const path = String(fx.calls.find((call) => call.fn === 'uploadDocument')?.args[0]);
    expect(fx.server.document(path)).toBeUndefined();
  });

  it('AC-003: a file over 10 MB and one that is no PDF are named, the others arrive', async () => {
    const id = await started();
    const result = await attach(id, [
      pdf('gross.pdf', `%PDF-1.7${'x'.repeat(10 * 1024 * 1024)}`),
      pdf('Urlaub.pdf', '<html></html>'),
      pdf('gut.pdf'),
    ]);
    expect(result.refused).toEqual([
      { name: 'gross.pdf', message: '„gross“ ist größer als 10 MB.' },
      { name: 'Urlaub.pdf', message: '„Urlaub“ ist keine PDF.' },
    ]);
    expect(names(id)).toEqual(['gut.pdf']);
  });

  it('AC-004: a broken upload leaves no name; "Erneut versuchen" with the rest works', async () => {
    const id = await started();
    fx.server.failNext('storage_upload', new TransportError('transient', 'network'));
    const files = [pdf('a.pdf'), pdf('b.pdf')];
    const result = await attach(id, files);
    expect(result.unsent).toEqual(files);
    expect(names(id)).toEqual([]);
    expect((await attach(id, result.unsent)).unsent).toEqual([]);
    expect(names(id)).toEqual(['a.pdf', 'b.pdf']);
  });

  it('AC-004: when only the answer got lost, trying again does not attach twice', async () => {
    const id = await started();
    fx.server.failNext('storage_upload', new TransportError('transient', 'timeout'), {
      afterApply: true,
    });
    const result = await attach(id, [pdf('a.pdf')]);
    expect(result.unsent).toHaveLength(1);
    expect((await attach(id, result.unsent)).unsent).toEqual([]);
    expect(names(id)).toEqual(['a.pdf']);
  });

  it('AC-004: at an entry the other person deleted meanwhile the file goes again', async () => {
    const id = await started();
    fx.server.failNext(
      'attach_entry_file',
      new TransportError('permanent', 'entry_not_found', 404),
    );
    const result = await attach(id, [pdf('a.pdf')]);
    expect(result.refused).toEqual([{ name: 'a.pdf', message: 'Den Eintrag gibt es nicht mehr.' }]);
  });

  it('AC-014: a refused second try leaves the file of the first for "Rückgängig" of the entry', async () => {
    const id = await started();
    const file = pdf('a.pdf');
    fx.server.failNext('storage_upload', new TransportError('transient', 'timeout'), {
      afterApply: true,
    });
    const first = await attach(id, [file]);
    fx.server.failNext(
      'attach_entry_file',
      new TransportError('permanent', 'entry_not_found', 404),
    );
    const second = await attach(id, first.unsent);
    expect(second.refused).toHaveLength(1);
    expect(fx.server.document(entryFilePath(H, id, file.id))).toBeTruthy();
  });

  it('AC-004, AC-005: the connection breaks while the Termin becomes an entry: trying again works', async () => {
    const termin = await startedSeries();
    fx.server.failNext('apply_changes', new TransportError('transient', 'network'));
    const picked = [pdf('Kurs.pdf')];
    const first = await attachTo(termin, picked);
    expect(first).toEqual({ entryId: termin.id, refused: [], unsent: picked });
    const second = await attachTo(termin, first.unsent);
    expect(second.unsent).toEqual([]);
    expect(names(second.entryId)).toEqual(['Kurs.pdf']);
  });

  it('AC-005: the answer got lost: trying again uses the entry the Termin became', async () => {
    const termin = await startedSeries();
    fx.server.failNext('apply_changes', new TransportError('transient', 'network'), {
      afterApply: true,
    });
    const picked = [pdf('Kurs.pdf')];
    const before = getData().planEntries.length;
    const first = await attachTo(termin, picked);
    expect(first.unsent).toEqual(picked);
    await fx.settle();
    const second = await attachTo(termin, first.unsent);
    expect(second.refused).toEqual([]);
    expect(names(second.entryId)).toEqual(['Kurs.pdf']);
    expect(getData().planEntries).toHaveLength(before + 1);
  });

  it('AC-002, AC-003: a file that is no PDF takes no place from the tenth', async () => {
    const id = await started();
    await attach(
      id,
      Array.from({ length: 9 }, (_, index) => pdf(`Ticket ${index}.pdf`)),
    );
    const result = await attach(id, [pdf('Foto.pdf', 'kein PDF'), pdf('Zehnte.pdf')]);
    expect(result.refused.map(({ name }) => name)).toEqual(['Foto.pdf']);
    expect(names(id)).toHaveLength(10);
    expect(names(id)).toContain('Zehnte.pdf');
  });

  it('REQ-001: offline nothing is sent', async () => {
    const id = await started();
    fx.environment.setOnline(false);
    await expect(attachEntryFiles(entryOf(id), [pdf('a.pdf')])).rejects.toBeInstanceOf(
      OfflineError,
    );
    expect(fx.calls).toEqual([]);
  });

  it('AC-005: at a Termin of a series the PDF hangs only at this Termin', async () => {
    const termin = await startedSeries();
    const { seriesId } = termin.series;
    const { entryId } = await attachTo(termin, [pdf('Ticket.pdf')]);
    expect(entryOf(entryId).date).toBe('2027-01-07');
    expect(entryOf(entryId).series).toBeUndefined();
    expect(names(entryId)).toEqual(['Ticket.pdf']);
    expect(getData().activitySeriesExceptions).toContainEqual(
      expect.objectContaining({ seriesId, on: '2027-01-07' }),
    );
    expect(getData().planEntries.filter((entry) => (entry.files ?? []).length > 0)).toHaveLength(1);
  });

  it('AC-005: when the upload fails, the Termin stays in its series', async () => {
    await fx.startEnrico();
    const before = getData().planEntries.length;
    fx.server.failNext('storage_upload', new TransportError('transient', 'network'));
    const termin = { ...entryOf(newEntry()), series: { seriesId: 's', on: '2027-01-07' } };
    await fx.settle();
    const done = attachEntryFiles(termin, [pdf('Ticket.pdf')]);
    await fx.settle();
    expect((await done).unsent).toHaveLength(1);
    expect(getData().planEntries).toHaveLength(before + 1);
  });

  it('AC-006: "Wiederholen" keeps the entry with its PDF and takes its day out of the series', async () => {
    await fx.startEnrico();
    const { household, activities } = getData();
    const id = addPlanEntry({
      date: '2026-12-31',
      slotId: household.mealSlots[0]?.id ?? '',
      kind: 'activity',
      activityId: activities[0]?.id ?? '',
      eaterIds: [],
    });
    await fx.settle();
    await attach(id, [pdf('Ticket.pdf')]);
    const seriesId = repeatPlanEntry(id, { type: 'weekly', every: 1, weekdays: [4] });
    await fx.settle();
    expect(names(id)).toEqual(['Ticket.pdf']);
    expect(getData().activitySeriesExceptions.filter((x) => x.seriesId === seriesId)).toEqual([
      expect.objectContaining({ on: '2026-12-31' }),
    ]);
    expect(fx.server.row(H, 'meal_plan_entries', id)).toBeDefined();
    expect(() => adoptOccurrence(seriesId, '2026-12-31')).toThrow();
  });
});

describe('PDF entfernen (spec 0238, REQ-003)', () => {
  it('AC-013: removing takes the name, the file stays; "Rückgängig" brings it back', async () => {
    const id = await started();
    await attach(id, [pdf('Ticket.pdf')]);
    const file = entryOf(id).files?.[0];
    if (!file) throw new Error('no file');
    const undo = removeEntryFile(id, file.id);
    await fx.settle();
    expect(names(id)).toEqual([]);
    expect(fx.server.rows(H, 'meal_plan_entry_files')).toEqual([]);
    undo();
    await fx.settle();
    expect(names(id)).toEqual(['Ticket.pdf']);
    expect(fx.server.rows(H, 'meal_plan_entry_files')).toHaveLength(1);
  });

  it('AC-014: deleting the entry and "Rückgängig" keeps its PDFs, nothing is sent twice', async () => {
    const id = await started();
    await attach(id, [pdf('Ticket.pdf')]);
    const undo = snapshot();
    removePlanEntry(id);
    await fx.settle();
    expect(fx.server.rows(H, 'meal_plan_entry_files')).toEqual([]);
    undo();
    await fx.settle();
    expect(names(id)).toEqual(['Ticket.pdf']);
    expect(fx.server.rows(H, 'meal_plan_entry_files')).toHaveLength(1);
  });

  it('AC-016: deleting the household deletes its PDFs first', async () => {
    const id = await started();
    await attach(id, [pdf('Ticket.pdf')]);
    const path = String(fx.calls.find((call) => call.fn === 'uploadDocument')?.args[0]);
    fx.server.failNext('begin_household_deletion', new TransportError('permanent', 'x', 400));
    const refused = deleteHouseholdOnServer(H).catch((error: unknown) => error);
    await fx.settle();
    expect(await refused).toBeInstanceOf(TransportError);
    expect(fx.server.document(path)).toBeDefined();
    await fx.server.transport(NADJA).removeMember(H, NADJA);
    const done = deleteHouseholdOnServer(H);
    await fx.settle();
    await done;
    expect(fx.server.document(path)).toBeUndefined();
  });
});

describe('PDF öffnen (spec 0238, REQ-002)', () => {
  it('AC-007: the stored file comes back, AC-009: offline there is a hint', async () => {
    const id = await started();
    await attach(id, [pdf('Ticket.pdf')]);
    const file = entryOf(id).files?.[0];
    if (!file) throw new Error('no file');
    expect(await (await downloadEntryFile(id, file.id)).text()).toBe('%PDF-1.7 ticket');
    await expect(downloadEntryFile(id, 'weg')).rejects.toThrow('Diese PDF gibt es nicht mehr.');
    fx.server.failNext('storage_download', new TransportError('transient', 'network'));
    await expect(downloadEntryFile(id, file.id)).rejects.toThrow(OPEN_NEEDS_NETWORK_MESSAGE);
    fx.environment.setOnline(false);
    await expect(downloadEntryFile(id, file.id)).rejects.toThrow(OPEN_NEEDS_NETWORK_MESSAGE);
  });
});
