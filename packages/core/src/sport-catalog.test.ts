import { describe, expect, it } from 'vitest';

import {
  aliasesProblem,
  catalogNameProblem,
  CATALOG_NAME_MAX,
  equipmentGroups,
  equipmentLinkHits,
  exerciseGroups,
  exerciseSubtitle,
  findDuplicateCatalogEntry,
  isBodyPart,
  isEquipmentKind,
  isExerciseLogType,
  parseAliases,
  searchCatalog,
  sportTypeOf,
  sportTypeKeys,
  type Equipment,
  type Exercise,
  type SportType,
} from './sport-catalog';

const exercise = (patch: Partial<Exercise> & Pick<Exercise, 'id' | 'name'>): Exercise => ({
  aliases: [],
  bodyParts: [],
  logType: 'weight_reps',
  ...patch,
});
const device = (patch: Partial<Equipment> & Pick<Equipment, 'id' | 'name'>): Equipment => ({
  aliases: [],
  bodyParts: [],
  ...patch,
});

const BENCH = exercise({
  id: 'e1',
  name: 'Bankdrücken',
  aliases: ['bank', 'bd', 'bench', 'bench press'],
  bodyParts: ['chest'],
  equipmentId: 'q1',
});
const SUPERMAN = exercise({ id: 'e2', name: 'Superman', logType: 'reps', bodyParts: ['core'] });
const LANDMINE = exercise({ id: 'e3', name: 'Landmine Press', bodyParts: ['shoulders', 'core'] });
const OWN = exercise({ id: 'e4', name: 'Armkreisen', logType: 'time' });
const BARBELL = device({ id: 'q1', name: 'Langhantel', kind: 'free_weights' });
const PRESS = device({
  id: 'q2',
  name: 'Beinpresse 45°',
  kind: 'machine_legs',
  bodyParts: ['legs'],
});
const OWN_DEVICE = device({ id: 'q3', name: 'Türreck' });

describe('keys of the catalogue (spec 0130, Entscheidungen 5–7)', () => {
  it('knows the Körperteile, Gerätearten and Erfassungsarten and nothing else', () => {
    expect(isBodyPart('chest')).toBe(true);
    expect(isBodyPart('nose')).toBe(false);
    expect(isEquipmentKind('machine_legs')).toBe(true);
    expect(isEquipmentKind('bike')).toBe(false);
    expect(isExerciseLogType('distance_time')).toBe(true);
    expect(isExerciseLogType('swim')).toBe(false);
  });
});

describe('name and aliases (REQ-003, REQ-004)', () => {
  it('AC-015: an empty, too long or control-character name cannot be saved', () => {
    expect(catalogNameProblem('  ')).toBe('Name fehlt');
    expect(catalogNameProblem('Bank\u0007')).toBe('Name fehlt');
    expect(catalogNameProblem('a'.repeat(CATALOG_NAME_MAX + 1))).toBe('Höchstens 60 Zeichen');
    expect(catalogNameProblem(' Landmine Press ')).toBeUndefined();
  });

  it('AC-011: "Bankdrücken " is a duplicate of "Bankdrücken", not of itself', () => {
    expect(findDuplicateCatalogEntry('bankdrücken ', [BENCH, SUPERMAN])).toBe(BENCH);
    expect(findDuplicateCatalogEntry('Bankdruecken', [BENCH])).toBe(BENCH);
    expect(findDuplicateCatalogEntry('Bankdrücken', [BENCH], 'e1')).toBeUndefined();
    expect(findDuplicateCatalogEntry('bank', [BENCH])).toBeUndefined();
    expect(findDuplicateCatalogEntry('', [BENCH])).toBeUndefined();
  });

  it('reads aliases from a comma list: trimmed, without empty and repeated ones', () => {
    expect(parseAliases(' bank, BD ,,bank , bench press')).toEqual(['bank', 'BD', 'bench press']);
    expect(parseAliases('')).toEqual([]);
  });

  it('AC-015: more than 20 aliases or one over 40 characters cannot be saved', () => {
    expect(aliasesProblem(Array.from({ length: 21 }, (_, i) => `a${i}`))).toBe(
      'Höchstens 20 andere Namen',
    );
    expect(aliasesProblem(['a'.repeat(41)])).toBe('Ein anderer Name hat höchstens 40 Zeichen');
    expect(aliasesProblem(['x\u0007'])).toBe('Ein anderer Name hat höchstens 40 Zeichen');
    expect(aliasesProblem(['bank', 'bd'])).toBeUndefined();
  });
});

describe('search (REQ-003, REQ-004)', () => {
  it('AC-009: "bank" finds "Bankdrücken" first, by its alias', () => {
    const result = searchCatalog('bank', [SUPERMAN, BENCH, LANDMINE]);
    expect(result.matches[0]?.item).toBe(BENCH);
    expect(result.canCreate).toBe(true);
  });

  it('AC-011: "bankdrücken" offers no "anlegen"', () => {
    expect(searchCatalog('bankdrücken', [BENCH]).canCreate).toBe(false);
  });

  it('AC-010: a name nobody has can be created', () => {
    const result = searchCatalog('Landmine Press', [BENCH, SUPERMAN]);
    expect(result.exact).toBeUndefined();
    expect(result.similar).toBeUndefined();
    expect(result.canCreate).toBe(true);
  });

  it('an empty search finds nothing and creates nothing', () => {
    expect(searchCatalog(' ', [BENCH])).toEqual({ matches: [], canCreate: false });
  });
});

describe('groups of the lists (AC-008, AC-016)', () => {
  it('AC-008: exercises by their first Körperteil in catalogue order, names alphabetical', () => {
    const groups = exerciseGroups([SUPERMAN, LANDMINE, BENCH, OWN]);
    expect(groups.map((group) => [group.label, group.items.map((item) => item.name)])).toEqual([
      ['Brust', ['Bankdrücken']],
      ['Schultern', ['Landmine Press']],
      ['Bauch/Rumpf', ['Superman']],
      ['Ohne Körperteil', ['Armkreisen']],
    ]);
  });

  it('AC-016: devices by their Art, an own device without one last', () => {
    const groups = equipmentGroups([OWN_DEVICE, BARBELL, PRESS]);
    expect(groups.map((group) => [group.label, group.items.map((item) => item.name)])).toEqual([
      ['Maschine Beine', ['Beinpresse 45°']],
      ['Freie Gewichte', ['Langhantel']],
      ['Ohne Art', ['Türreck']],
    ]);
  });

  it('AC-008: an exercise row reads "Gewicht × Wdh. · Langhantel"', () => {
    const byId = { q1: BARBELL };
    expect(exerciseSubtitle(BENCH, byId)).toBe('Gewicht × Wdh. · Langhantel');
    expect(exerciseSubtitle(SUPERMAN, byId)).toBe('Wiederholungen');
    // AC-017: a deleted device leaves the exercise without one.
    expect(exerciseSubtitle(BENCH, {})).toBe('Gewicht × Wdh.');
  });
});

describe('Sportarten from the table (REQ-001, Entscheidung 13)', () => {
  const table: SportType[] = [
    { id: 't2', key: 'running', name: 'Joggen', icon: 'footprints', logForm: 'distance', sort: 2 },
    {
      id: 't1',
      key: 'strength',
      name: 'Krafttraining',
      icon: 'dumbbell',
      logForm: 'exercises',
      sort: 1,
    },
  ];

  it('AC-001: a key shows name and symbol of the household table', () => {
    expect(sportTypeOf('running', table)).toEqual({
      key: 'running',
      name: 'Joggen',
      icon: 'footprints',
      known: true,
    });
  });

  it('AC-004: a key the household does not have shows as "Sonstiges"', () => {
    expect(sportTypeOf('padel', table)).toEqual({
      key: 'padel',
      name: 'Sonstiges',
      icon: 'sparkles',
      known: false,
    });
  });

  it('Entscheidung 13: before the table is loaded the fixed list stands in', () => {
    expect(sportTypeOf('tennis', [])).toMatchObject({ name: 'Tennis', known: true });
    expect(sportTypeKeys([])).toHaveLength(18);
  });

  it('orders the keys by sort', () => {
    expect(sportTypeKeys(table)).toEqual(['strength', 'running']);
  });
});

describe('Übung verknüpfen (spec 0201, REQ-017)', () => {
  const press = exercise({ id: 'e10', name: 'Beinpresse', bodyParts: ['legs'] });
  const pressOther = exercise({
    id: 'e11',
    name: 'Beinpresse einbeinig',
    bodyParts: ['legs'],
    equipmentId: 'q9',
  });
  const pressHere = exercise({ id: 'e12', name: 'Beinpresse eng', equipmentId: 'q5' });

  it('AC-035: hits are the exercises not on this device, those without a device first', () => {
    const hits = equipmentLinkHits('beinpr', [pressOther, pressHere, press], 'q5');
    expect(hits.map((hit) => hit.id)).toEqual(['e10', 'e11']);
  });

  it('AC-035: no query, no hits; at most six', () => {
    expect(equipmentLinkHits('  ', [press], 'q5')).toEqual([]);
    const many = Array.from({ length: 9 }, (_, index) =>
      exercise({ id: `m${index}`, name: `Rudern ${index}` }),
    );
    expect(equipmentLinkHits('rudern', many, 'q5')).toHaveLength(6);
  });
});
