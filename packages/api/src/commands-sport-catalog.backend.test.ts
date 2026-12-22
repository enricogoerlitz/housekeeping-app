// Spec 0130 "Sport: Katalog": Übungen and Geräte on the diff path, the Sportarten of an activity,
// the Personenfarbe through set_sport_color, and the Startkatalog of a new household.
import { normalizeText } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { readSmallTables } from './backend';
import { H, withBackend } from './backend-test-helpers';
import { createActivity, updateActivity } from './commands-activities';
import { createHousehold } from './commands-household';
import {
  createEquipment,
  createExercise,
  deleteEquipment,
  deleteExercise,
  setSportColor,
  updateEquipment,
  updateExercise,
} from './commands-sport-catalog';
import { sportColorsOfHousehold } from './households';
import { ENRICO, NADJA } from './seed/demo';
import { getData, getState } from './store';
import type { ChangeOp } from './transport';

const fx = withBackend();
const opsOf = (index: number) => (fx.calls[index]?.args[1] ?? []) as ChangeOp[];

/** A small catalogue on the server: "Langhantel" with "Bankdrücken", and "Superman". */
function seedCatalog() {
  fx.server.insertRows(H, {
    sport_types: [
      {
        id: 'st-strength',
        key: 'strength',
        name: 'Krafttraining',
        icon: 'dumbbell',
        log_form: 'exercises',
        sort: 1,
      },
    ],
    equipment: [
      {
        id: 'q-barbell',
        name: 'Langhantel',
        name_key: 'langhantel',
        aliases: [],
        kind: 'free_weights',
        body_parts: [],
      },
      { id: 'q-mat', name: 'Matte', name_key: 'matte', aliases: [], kind: 'small', body_parts: [] },
    ],
    exercises: [
      {
        id: 'e-bench',
        name: 'Bankdrücken',
        name_key: 'bankdruecken',
        aliases: ['bank', 'bd'],
        body_parts: ['chest'],
        log_type: 'weight_reps',
        equipment_id: 'q-barbell',
      },
      {
        id: 'e-superman',
        name: 'Superman',
        name_key: 'superman',
        aliases: [],
        body_parts: ['core'],
        log_type: 'reps',
        equipment_id: null,
      },
    ],
  });
}

describe('the catalogue in the cache (REQ-001 to REQ-004)', () => {
  it('AC-001, AC-008: Sportarten, devices and exercises reach the device', async () => {
    seedCatalog();
    await fx.startEnrico();
    const data = getData();
    expect(data.sportTypes).toEqual([
      {
        id: 'st-strength',
        key: 'strength',
        name: 'Krafttraining',
        icon: 'dumbbell',
        logForm: 'exercises',
        sort: 1,
      },
    ]);
    expect(data.exercises.find((exercise) => exercise.id === 'e-bench')).toEqual({
      id: 'e-bench',
      name: 'Bankdrücken',
      aliases: ['bank', 'bd'],
      bodyParts: ['chest'],
      logType: 'weight_reps',
      equipmentId: 'q-barbell',
    });
    expect(data.equipment.find((device) => device.id === 'q-mat')).toEqual({
      id: 'q-mat',
      name: 'Matte',
      aliases: [],
      kind: 'small',
      bodyParts: [],
    });
  });

  it('AC-002: a new household brings the Startkatalog along', async () => {
    await fx.startEnrico();
    const id = await createHousehold('Sport0130 WG');
    await fx.settle();
    const data = getState().households[id];
    expect(data?.sportTypes).toHaveLength(18);
    expect(data?.exercises).toHaveLength(133);
    expect(data?.equipment).toHaveLength(72);
  });
});

describe('Übungen (REQ-003)', () => {
  it('AC-010: "Landmine Press" is created and Nadja gets it', async () => {
    seedCatalog();
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const id = createExercise({
      name: ' Landmine Press ',
      logType: 'weight_reps',
      bodyParts: ['shoulders'],
      aliases: ['landmine'],
    });
    await fx.settle(nadja);
    expect(opsOf(0)).toEqual([
      {
        kind: 'insert',
        table: 'exercises',
        row: expect.objectContaining({
          id,
          name: 'Landmine Press',
          name_key: normalizeText('Landmine Press'),
          log_type: 'weight_reps',
          body_parts: ['shoulders'],
          aliases: ['landmine'],
          equipment_id: null,
        }),
      },
    ]);
    expect(fx.nadjaData(nadja).exercises.find((exercise) => exercise.id === id)?.name).toBe(
      'Landmine Press',
    );
  });

  it('AC-011: a duplicate name is refused before anything is sent', async () => {
    seedCatalog();
    await fx.startEnrico();
    expect(() =>
      createExercise({ name: 'bankdrücken ', logType: 'reps', bodyParts: [], aliases: [] }),
    ).toThrow('Gibt es schon: Bankdrücken');
    expect(() => updateExercise('e-superman', { name: 'Bankdrücken' })).toThrow(
      'Gibt es schon: Bankdrücken',
    );
    await fx.settle();
    expect(fx.calls).toEqual([]);
  });

  it('AC-015: an empty name or too many aliases are refused before anything is sent', async () => {
    seedCatalog();
    await fx.startEnrico();
    expect(() =>
      createExercise({ name: ' ', logType: 'reps', bodyParts: [], aliases: [] }),
    ).toThrow('Name fehlt');
    const aliases = Array.from({ length: 21 }, (_, index) => `a${index}`);
    expect(() => updateExercise('e-superman', { aliases })).toThrow('Höchstens 20 andere Namen');
    await fx.settle();
    expect(fx.calls).toEqual([]);
  });

  it('AC-012: renamed with a device, only the changed columns are sent', async () => {
    seedCatalog();
    await fx.startEnrico();
    updateExercise('e-superman', { name: 'Superman Hold', equipmentId: 'q-mat', logType: 'time' });
    await fx.settle();
    expect(opsOf(0)).toEqual([
      {
        kind: 'patch',
        table: 'exercises',
        id: 'e-superman',
        changes: {
          name: 'Superman Hold',
          name_key: 'superman hold',
          log_type: 'time',
          equipment_id: 'q-mat',
        },
      },
    ]);
    expect(fx.server.row(H, 'exercises', 'e-superman')).toMatchObject({ equipment_id: 'q-mat' });
  });

  it('AC-013: deleting an exercise sends one delete', async () => {
    seedCatalog();
    await fx.startEnrico();
    deleteExercise('e-superman');
    await fx.settle();
    expect(opsOf(0)).toEqual([{ kind: 'delete', table: 'exercises', id: 'e-superman' }]);
    expect(getData().exercises.map((exercise) => exercise.id)).toEqual(['e-bench']);
  });

  it('spec 0170, AC-029: „Rückgängig“ brings a deleted exercise back with its id', async () => {
    seedCatalog();
    await fx.startEnrico();
    const undo = deleteExercise('e-superman');
    await fx.settle();
    expect(fx.server.row(H, 'exercises', 'e-superman')).toBeUndefined();
    undo();
    await fx.settle();
    expect(fx.server.row(H, 'exercises', 'e-superman')).toMatchObject({
      name: 'Superman',
      log_type: 'reps',
      body_parts: ['core'],
    });
    expect(getData().exercises.map((exercise) => exercise.id)).toContain('e-superman');
  });

  it('AC-014: offline nothing is written', async () => {
    seedCatalog();
    await fx.startEnrico();
    fx.environment.setOnline(false);
    expect(() =>
      createExercise({ name: 'Armkreisen', logType: 'time', bodyParts: [], aliases: [] }),
    ).toThrow();
    expect(getData().exercises).toHaveLength(2);
  });
});

describe('Geräte (REQ-004)', () => {
  it('AC-017: deleting a device keeps its exercises without it, here and on the other device', async () => {
    seedCatalog();
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    deleteEquipment('q-barbell');
    expect(getData().exercises.find((exercise) => exercise.id === 'e-bench')?.equipmentId).toBe(
      undefined,
    );
    await fx.settle(nadja);
    // The database clears the reference itself: only the delete is sent.
    expect(opsOf(0)).toEqual([{ kind: 'delete', table: 'equipment', id: 'q-barbell' }]);
    expect(fx.server.row(H, 'exercises', 'e-bench')).toMatchObject({ equipment_id: null });
    expect(
      fx.nadjaData(nadja).exercises.find((exercise) => exercise.id === 'e-bench')?.equipmentId,
    ).toBe(undefined);
  });

  it('spec 0201, AC-035: „Übung verknüpfen“ gives the exercise this device, Nadja sees it', async () => {
    seedCatalog();
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    updateEquipment('q-mat', { aliases: ['yoga'] }, ['e-superman']);
    expect(getData().exercises.find((exercise) => exercise.id === 'e-superman')?.equipmentId).toBe(
      'q-mat',
    );
    await fx.settle(nadja);
    // One change: the device and its new exercise together.
    expect(opsOf(0)).toEqual([
      { kind: 'patch', table: 'equipment', id: 'q-mat', changes: { aliases: ['yoga'] } },
      { kind: 'patch', table: 'exercises', id: 'e-superman', changes: { equipment_id: 'q-mat' } },
    ]);
    expect(fx.server.row(H, 'exercises', 'e-superman')).toMatchObject({ equipment_id: 'q-mat' });
    expect(
      fx.nadjaData(nadja).exercises.find((exercise) => exercise.id === 'e-superman')?.equipmentId,
    ).toBe('q-mat');
  });

  it('spec 0201, AC-035: offline nothing is linked', async () => {
    seedCatalog();
    await fx.startEnrico();
    fx.environment.setOnline(false);
    expect(() => updateEquipment('q-mat', {}, ['e-superman'])).toThrow();
    expect(getData().exercises.find((exercise) => exercise.id === 'e-superman')?.equipmentId).toBe(
      undefined,
    );
  });

  it('AC-018: a second "Matte" is refused', async () => {
    seedCatalog();
    await fx.startEnrico();
    expect(() => createEquipment({ name: 'matte', bodyParts: [], aliases: [] })).toThrow(
      'Gibt es schon: Matte',
    );
  });

  it('Entscheidung 6: an own device without an Art', async () => {
    seedCatalog();
    await fx.startEnrico();
    const id = createEquipment({ name: 'Türreck', bodyParts: ['back'], aliases: [] });
    await fx.settle();
    expect(fx.server.row(H, 'equipment', id)).toMatchObject({ name: 'Türreck', kind: null });
  });
});

describe('Sportarten at the activity (REQ-006)', () => {
  it('AC-021, AC-022: "McFit" gets Krafttraining and Kardio, Nadja sees both', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const id = createActivity({ name: 'Sport0130 McFit', sportKeys: ['strength'] });
    updateActivity(id, { sportKeys: ['strength', 'cardio'] });
    await fx.settle(nadja);
    expect(opsOf(0)).toEqual([
      expect.objectContaining({
        kind: 'insert',
        table: 'activities',
        row: expect.objectContaining({ sport_keys: ['strength'] }),
      }),
    ]);
    expect(opsOf(1)).toEqual([
      { kind: 'patch', table: 'activities', id, changes: { sport_keys: ['strength', 'cardio'] } },
    ]);
    expect(
      fx.nadjaData(nadja).activities.find((activity) => activity.id === id)?.sportKeys,
    ).toEqual(['strength', 'cardio']);
  });

  it('REQ-006: without Sportarten the activity sends an empty list and reads none', async () => {
    await fx.startEnrico();
    const id = createActivity({ name: 'Sport0130 Kino' });
    await fx.settle();
    expect(fx.server.row(H, 'activities', id)).toMatchObject({ sport_keys: [] });
    expect(getData().activities.find((activity) => activity.id === id)?.sportKeys).toBe(undefined);
  });
});

describe('Personenfarbe (REQ-007)', () => {
  it('AC-025: without a choice Enrico is Limette and Nadja Blau', async () => {
    await fx.startEnrico();
    expect(sportColorsOfHousehold(readSmallTables(), H)).toEqual({
      [ENRICO]: 'lime',
      [NADJA]: 'blue',
    });
  });

  it('AC-027: Enrico chooses Orange; the pull after the call brings it back', async () => {
    await fx.startEnrico();
    await setSportColor('orange');
    await fx.settle();
    expect(fx.calls.map((call) => [call.fn, call.args])).toEqual([
      ['setSportColor', [H, 'orange']],
    ]);
    expect(sportColorsOfHousehold(readSmallTables(), H)).toEqual({
      [ENRICO]: 'orange',
      [NADJA]: 'blue',
    });
    await setSportColor(null);
    await fx.settle();
    expect(sportColorsOfHousehold(readSmallTables(), H)[ENRICO]).toBe('lime');
  });

  it('AC-028: an unknown colour is refused by the server', async () => {
    await fx.startEnrico();
    await expect(setSportColor('red' as 'lime')).rejects.toThrow();
  });

  it('AC-029: offline the colour is not sent', async () => {
    await fx.startEnrico();
    fx.environment.setOnline(false);
    await expect(setSportColor('pink')).rejects.toThrow();
    expect(fx.calls).toEqual([]);
  });
});
