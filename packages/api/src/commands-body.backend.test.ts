// Spec 0133 "Sport: Körperdaten und Gewicht": Körperprofil and Gewichtseinträge on the diff path,
// only the own rows, „Rückgängig“ for the own entries, former members' rows only deleted.
import { describe, expect, it } from 'vitest';

import { H, withBackend } from './backend-test-helpers';
import {
  addWeightEntry,
  deleteBodyProfile,
  deleteWeightEntry,
  saveBodyProfile,
  setWeightReminder,
  updateWeightEntry,
} from './commands-body';
import { ENRICO, NADJA } from './seed/demo';
import { getData, OfflineError } from './store';

const fx = withBackend();

const profiles = () => getData().bodyProfiles;
const entries = () => getData().weightEntries;

describe('the own Körperprofil (REQ-001)', () => {
  it('AC-001: saved and sent, Nadja sees it', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    saveBodyProfile({ heightCm: 181.5, birthYear: 1993, sex: 'male', experience: 'intermediate' });
    expect(profiles()).toMatchObject([
      { memberId: ENRICO, heightCm: 181.5, birthYear: 1993, sex: 'male', weightReminder: true },
    ]);
    await fx.settle(nadja);
    expect(fx.calls.map((call) => call.fn)).toEqual(['applyChanges']);
    expect(fx.server.rows(H, 'body_profiles')).toMatchObject([
      {
        member_id: ENRICO,
        height_cm: 181.5,
        birth_year: 1993,
        sex: 'male',
        experience: 'intermediate',
      },
    ]);
    expect(fx.nadjaData(nadja).bodyProfiles).toMatchObject([{ memberId: ENRICO, heightCm: 181.5 }]);
  });

  it('AC-002: an emptied field is gone, the rest stays', async () => {
    await fx.startEnrico();
    saveBodyProfile({ heightCm: 181.5, birthYear: 1993 });
    await fx.settle();
    saveBodyProfile({ birthYear: 1993 });
    await fx.settle();
    expect(fx.server.rows(H, 'body_profiles')).toMatchObject([
      { member_id: ENRICO, height_cm: null, birth_year: 1993 },
    ]);
    expect(profiles()[0]?.heightCm).toBeUndefined();
  });

  it('Entscheidung 15: the own profile is emptied, not deleted', async () => {
    await fx.startEnrico();
    saveBodyProfile({ heightCm: 181.5 });
    await fx.settle();
    const own = profiles()[0]?.id ?? '';
    expect(() => deleteBodyProfile(own)).toThrow(
      'Nur Körperdaten eines ehemaligen Mitglieds lassen sich löschen.',
    );
    expect(profiles()).toHaveLength(1);
  });

  it('AC-004: invalid values are refused before anything is sent, and by the server', async () => {
    await fx.startEnrico();
    expect(() => saveBodyProfile({ heightCm: 90 })).toThrow('Zwischen 100 und 250 cm');
    expect(() => saveBodyProfile({ birthYear: 2030 })).toThrow('Zwischen 1900 und 2026');
    expect(() => saveBodyProfile({ restingPulse: 10 })).toThrow('Zwischen 25 und 120');
    expect(() => saveBodyProfile({ maxPulse: 250 })).toThrow('Zwischen 100 und 230');
    await fx.settle();
    expect(fx.calls).toEqual([]);
    await expect(
      fx.server.transport(ENRICO).applyChanges(H, [
        {
          kind: 'insert',
          table: 'body_profiles',
          row: { id: 'p-bad', member_id: ENRICO, height_cm: 90, weight_reminder: true },
        },
      ]),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it("AC-003: Enrico cannot write Nadja's profile at the server", async () => {
    await fx.startEnrico();
    const transport = fx.server.transport(ENRICO);
    await expect(
      transport.applyChanges(H, [
        {
          kind: 'insert',
          table: 'body_profiles',
          row: { id: 'p-n', member_id: NADJA, height_cm: 170, weight_reminder: true },
        },
      ]),
    ).rejects.toMatchObject({ code: '42501' });
    await fx.server.transport(NADJA).applyChanges(H, [
      {
        kind: 'insert',
        table: 'body_profiles',
        row: { id: 'p-n', member_id: NADJA, height_cm: 170, weight_reminder: true },
      },
    ]);
    await expect(
      transport.applyChanges(H, [
        { kind: 'patch', table: 'body_profiles', id: 'p-n', changes: { height_cm: 171 } },
      ]),
    ).rejects.toMatchObject({ code: 'row_not_found' });
    await transport.applyChanges(H, [{ kind: 'delete', table: 'body_profiles', id: 'p-n' }]);
    expect(fx.server.row(H, 'body_profiles', 'p-n')?.height_cm).toBe(170);
  });

  it('AC-005: offline it is refused, nothing is queued', async () => {
    await fx.startEnrico();
    fx.environment.setOnline(false);
    expect(() => saveBodyProfile({ heightCm: 181 })).toThrow(OfflineError);
    expect(() => addWeightEntry({ date: '2026-11-20', weightKg: 82 })).toThrow(OfflineError);
    fx.environment.setOnline(true);
    await fx.settle();
    expect(fx.calls).toEqual([]);
  });

  it('AC-027: switching the reminder off creates the profile when there is none', async () => {
    await fx.startEnrico();
    setWeightReminder(false);
    await fx.settle();
    expect(fx.server.rows(H, 'body_profiles')).toMatchObject([
      { member_id: ENRICO, weight_reminder: false, height_cm: null },
    ]);
    setWeightReminder(true);
    await fx.settle();
    expect(fx.server.rows(H, 'body_profiles')).toMatchObject([{ weight_reminder: true }]);
    saveBodyProfile({ heightCm: 181 });
    await fx.settle();
    expect(fx.server.rows(H, 'body_profiles')).toMatchObject([
      { weight_reminder: true, height_cm: 181 },
    ]);
  });
});

describe('Gewichtseinträge (REQ-003)', () => {
  it('AC-009, AC-010: entered, changed, Nadja sees it', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const id = addWeightEntry({ date: '2026-11-20', weightKg: 82.4, bodyFatPct: 18 });
    expect(entries()).toMatchObject([
      { id, memberId: ENRICO, date: '2026-11-20', weightKg: 82.4, bodyFatPct: 18 },
    ]);
    await fx.settle(nadja);
    expect(fx.server.row(H, 'weight_entries', id)).toMatchObject({
      member_id: ENRICO,
      measured_on: '2026-11-20',
      weight_kg: 82.4,
      body_fat_pct: 18,
      waist_cm: null,
    });
    updateWeightEntry(id, { date: '2026-11-20', weightKg: 81.9 });
    await fx.settle(nadja);
    expect(fx.nadjaData(nadja).weightEntries).toMatchObject([
      { id, weightKg: 81.9, bodyFatPct: undefined },
    ]);
  });

  it('AC-011: deleted, "Rückgängig" brings it back with the same values, also for Nadja', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const id = addWeightEntry({ date: '2026-11-19', weightKg: 81.9, waistCm: 92.5 });
    await fx.settle(nadja);
    const undo = deleteWeightEntry(id);
    expect(entries()).toEqual([]);
    await fx.settle(nadja);
    expect(fx.server.rows(H, 'weight_entries')).toEqual([]);
    expect(fx.nadjaData(nadja).weightEntries).toEqual([]);
    undo?.();
    await fx.settle(nadja);
    expect(fx.server.row(H, 'weight_entries', id)).toMatchObject({
      member_id: ENRICO,
      weight_kg: 81.9,
      waist_cm: 92.5,
    });
    expect(fx.nadjaData(nadja).weightEntries).toMatchObject([
      { id, weightKg: 81.9, waistCm: 92.5 },
    ]);
  });

  it('AC-012: invalid values and a day after tomorrow are refused before anything is sent', async () => {
    await fx.startEnrico();
    expect(() => addWeightEntry({ date: '2026-11-20', weightKg: 19 })).toThrow(
      'Zwischen 20 und 300 kg',
    );
    expect(() => addWeightEntry({ date: '2026-11-20', weightKg: 82.45 })).toThrow(
      'Höchstens eine Nachkommastelle',
    );
    expect(() => addWeightEntry({ date: '2026-11-20', weightKg: 82, bodyFatPct: 70 })).toThrow(
      'Zwischen 3 und 60 %',
    );
    expect(() => addWeightEntry({ date: '2026-11-20', weightKg: 82, waistCm: 30 })).toThrow(
      'Zwischen 40 und 200 cm',
    );
    expect(() => addWeightEntry({ date: '2026-11-22', weightKg: 82 })).toThrow(
      'Das Datum liegt in der Zukunft.',
    );
    await fx.settle();
    expect(fx.calls).toEqual([]);
    await expect(
      fx.server.transport(ENRICO).applyChanges(H, [
        {
          kind: 'insert',
          table: 'weight_entries',
          row: { id: 'w-bad', member_id: ENRICO, measured_on: '2026-11-20', weight_kg: 301 },
        },
      ]),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it("AC-013: Nadja's entry is read-only for Enrico, in the app and at the server", async () => {
    await fx.startEnrico();
    await fx.server.transport(NADJA).applyChanges(H, [
      {
        kind: 'insert',
        table: 'weight_entries',
        row: { id: 'w-n', member_id: NADJA, measured_on: '2026-11-18', weight_kg: 61 },
      },
    ]);
    await fx.settle();
    expect(entries()).toMatchObject([{ id: 'w-n', memberId: NADJA }]);
    expect(() => updateWeightEntry('w-n', { date: '2026-11-18', weightKg: 60 })).toThrow(
      'Nur die Person selbst kann ihr Gewicht ändern.',
    );
    expect(() => deleteWeightEntry('w-n')).toThrow(
      'Nur die Person selbst kann ihr Gewicht ändern.',
    );
    const transport = fx.server.transport(ENRICO);
    await expect(
      transport.applyChanges(H, [
        {
          kind: 'insert',
          table: 'weight_entries',
          row: { id: 'w-x', member_id: NADJA, measured_on: '2026-11-18', weight_kg: 60 },
        },
      ]),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      transport.applyChanges(H, [
        { kind: 'patch', table: 'weight_entries', id: 'w-n', changes: { weight_kg: 60 } },
      ]),
    ).rejects.toMatchObject({ code: 'row_not_found' });
    await transport.applyChanges(H, [{ kind: 'delete', table: 'weight_entries', id: 'w-n' }]);
    expect(fx.server.row(H, 'weight_entries', 'w-n')?.weight_kg).toBe(61);
  });
});

describe('former members (REQ-008)', () => {
  it('AC-029, AC-030: her data stays without the person; Enrico deletes it, no "Rückgängig"', async () => {
    await fx.startEnrico();
    await fx.server.transport(NADJA).applyChanges(H, [
      {
        kind: 'insert',
        table: 'weight_entries',
        row: { id: 'w-n', member_id: NADJA, measured_on: '2026-11-18', weight_kg: 61 },
      },
      {
        kind: 'insert',
        table: 'body_profiles',
        row: { id: 'p-n', member_id: NADJA, height_cm: 170, weight_reminder: true },
      },
    ]);
    await fx.server.transport(NADJA).removeMember(H, NADJA);
    await fx.settle();
    expect(entries()).toMatchObject([{ id: 'w-n', memberId: null, weightKg: 61 }]);
    expect(profiles()).toMatchObject([{ id: 'p-n', memberId: null, heightCm: 170 }]);
    expect(() => updateWeightEntry('w-n', { date: '2026-11-18', weightKg: 60 })).toThrow(
      'Nur die Person selbst kann ihr Gewicht ändern.',
    );
    expect(deleteWeightEntry('w-n')).toBeUndefined();
    deleteBodyProfile('p-n');
    await fx.settle();
    expect(fx.server.rows(H, 'weight_entries')).toEqual([]);
    expect(fx.server.rows(H, 'body_profiles')).toEqual([]);
    expect(entries()).toEqual([]);
    expect(profiles()).toEqual([]);
  });

  it("AC-031: nobody changes a former member's rows at the server", async () => {
    await fx.startEnrico();
    fx.server.insertRows(H, {
      weight_entries: [{ id: 'w-old', member_id: null, measured_on: '2026-10-01', weight_kg: 70 }],
    });
    const transport = fx.server.transport(ENRICO);
    await expect(
      transport.applyChanges(H, [
        { kind: 'patch', table: 'weight_entries', id: 'w-old', changes: { weight_kg: 71 } },
      ]),
    ).rejects.toMatchObject({ code: 'row_not_found' });
    await expect(
      transport.applyChanges(H, [
        {
          kind: 'insert',
          table: 'weight_entries',
          row: { id: 'w-new', member_id: null, measured_on: '2026-10-01', weight_kg: 70 },
        },
      ]),
    ).rejects.toMatchObject({ code: '42501' });
  });
});
