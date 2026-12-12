import { describe, expect, it } from 'vitest';

import {
  AiImageRequestSchema,
  EQUIPMENT_BODY_PART_KEYS,
  EQUIPMENT_KIND_KEYS,
  EquipmentRecognitionReplySchema,
  EquipmentRecognitionRequestSchema,
  type EquipmentRecognitionReply,
} from './ai-contract';
import {
  exercisesForChoice,
  filterEquipmentByBodyPart,
  galleryBodyParts,
  recognitionChoices,
} from './equipment-recognition';
import { BODY_PARTS, EQUIPMENT_KINDS, type Equipment, type Exercise } from './sport-catalog';

const H = '11111111-1111-4111-8111-111111111111';
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

const device = (id: string, name: string, extra: Partial<Equipment> = {}): Equipment => ({
  id,
  name,
  aliases: [],
  kind: 'machine_legs',
  bodyParts: ['legs'],
  ...extra,
});
const exercise = (id: string, name: string, equipmentId?: string): Exercise => ({
  id,
  name,
  aliases: [],
  bodyParts: ['legs'],
  logType: 'weight_reps',
  equipmentId,
});

const legPress = device('e1', 'Beinpresse 45°');
const hack = device('e2', 'Hackenschmidt-Maschine');
const lat = device('e3', 'Latzug', { kind: 'machine_back', bodyParts: ['back'] });
const catalogue = [legPress, hack, lat];

const reply = (patch: Partial<EquipmentRecognitionReply>): EquipmentRecognitionReply => ({
  recognized: true,
  matches: [],
  exerciseIds: [],
  suggestion: null,
  ...patch,
});

describe('contract (spec 0134)', () => {
  it('the contract keys are those of the catalogue', () => {
    expect([...EQUIPMENT_BODY_PART_KEYS]).toEqual(BODY_PARTS.map((part) => part.key));
    expect([...EQUIPMENT_KIND_KEYS]).toEqual(EQUIPMENT_KINDS.map((kind) => kind.key));
  });

  it('AC-023: a request needs the household and one JPEG data URL', () => {
    expect(
      EquipmentRecognitionRequestSchema.safeParse({ householdId: H, photo: JPEG }).success,
    ).toBe(true);
    expect(
      EquipmentRecognitionRequestSchema.safeParse({
        householdId: H,
        photo: 'data:image/png;base64,iVBORw0KGgo=',
      }).success,
    ).toBe(false);
    expect(EquipmentRecognitionRequestSchema.safeParse({ householdId: H }).success).toBe(false);
    expect(
      EquipmentRecognitionRequestSchema.safeParse({ householdId: H, photo: JPEG, extra: 1 })
        .success,
    ).toBe(false);
  });

  it('AC-008: a suggestion with an unknown Art, Körperteil or a long name is refused', () => {
    const suggestion = { name: 'Hip-Thrust-Maschine', kind: 'machine_legs', bodyParts: ['legs'] };
    expect(
      EquipmentRecognitionReplySchema.safeParse(reply({ suggestion: suggestion as never })).success,
    ).toBe(true);
    for (const wrong of [
      { ...suggestion, kind: 'robot' },
      { ...suggestion, bodyParts: ['toes'] },
      { ...suggestion, name: 'x'.repeat(61) },
      { ...suggestion, name: 'Bein\u0007presse' },
    ]) {
      expect(
        EquipmentRecognitionReplySchema.safeParse(reply({ suggestion: wrong as never })).success,
      ).toBe(false);
    }
    expect(
      EquipmentRecognitionReplySchema.safeParse(
        reply({ matches: [1, 2, 3, 4].map((n) => ({ equipmentId: `e${n}`, likelihood: 'low' })) }),
      ).success,
    ).toBe(false);
  });

  it('AC-014: an image of a device needs the own photo as its template', () => {
    const base = {
      householdId: H,
      prompt: 'Beinpresse 45°',
      context: { kind: 'equipment', title: 'Beinpresse 45°' },
    };
    expect(AiImageRequestSchema.safeParse(base).success).toBe(false);
    expect(AiImageRequestSchema.safeParse({ ...base, image: JPEG }).success).toBe(true);
  });
});

describe('recognitionChoices (spec 0134)', () => {
  it('AC-001: the devices in the order of the AI, with their likelihood', () => {
    const choices = recognitionChoices(
      reply({
        matches: [
          { equipmentId: 'e1', likelihood: 'high' },
          { equipmentId: 'e2', likelihood: 'medium' },
        ],
      }),
      catalogue,
    );
    expect(choices.candidates.map((candidate) => candidate.equipment.name)).toEqual([
      'Beinpresse 45°',
      'Hackenschmidt-Maschine',
    ]);
    expect(choices.candidates[0]?.likelihood).toBe('high');
    expect(choices.suggestion).toBeUndefined();
  });

  it('AC-002: a device named twice shows once, an unknown one not at all', () => {
    const choices = recognitionChoices(
      reply({
        matches: [
          { equipmentId: 'e1', likelihood: 'high' },
          { equipmentId: 'gone', likelihood: 'medium' },
          { equipmentId: 'e1', likelihood: 'low' },
        ],
      }),
      catalogue,
    );
    expect(choices.candidates.map((candidate) => candidate.equipment.id)).toEqual(['e1']);
  });

  it('AC-007: a suggested new device that exists is that device, not a new one', () => {
    const choices = recognitionChoices(
      reply({
        matches: [{ equipmentId: 'e2', likelihood: 'medium' }],
        suggestion: { name: ' beinpresse 45° ', kind: 'machine_legs', bodyParts: ['legs'] },
      }),
      catalogue,
    );
    expect(choices.suggestion).toBeUndefined();
    expect(choices.candidates.map((candidate) => candidate.equipment.id)).toEqual(['e2', 'e1']);
  });

  it('AC-006: a new device keeps its suggested name, Art and Körperteile', () => {
    const choices = recognitionChoices(
      reply({
        recognized: true,
        suggestion: { name: 'Glute-Maschine', kind: null, bodyParts: ['legs'] },
      }),
      catalogue,
    );
    expect(choices.suggestion).toEqual({ name: 'Glute-Maschine', bodyParts: ['legs'] });
    expect(choices.candidates).toEqual([]);
  });

  it('AC-003: nothing recognised gives no candidates and says so', () => {
    const choices = recognitionChoices(reply({ recognized: false }), catalogue);
    expect(choices.recognized).toBe(false);
    expect(choices.candidates).toEqual([]);
  });
});

describe('exercisesForChoice (spec 0134, Entscheidung 10)', () => {
  const exercises = [
    exercise('x1', 'Beinpresse'),
    exercise('x2', 'Hackenschmidt-Kniebeuge', 'e2'),
    exercise('x3', 'Wadenheben an der Hackenschmidt', 'e2'),
    exercise('x4', 'Latzug breit', 'e3'),
  ];

  it('the exercises on the chosen device, by name', () => {
    expect(exercisesForChoice('e2', ['x1'], exercises).map((entry) => entry.name)).toEqual([
      'Hackenschmidt-Kniebeuge',
      'Wadenheben an der Hackenschmidt',
    ]);
  });

  it('AC-001: a device without exercises shows those the AI named, unknown ones dropped', () => {
    expect(exercisesForChoice('e1', ['x1', 'nope', 'x1'], exercises).map((e) => e.name)).toEqual([
      'Beinpresse',
    ]);
    expect(exercisesForChoice(undefined, ['x4'], exercises).map((e) => e.name)).toEqual([
      'Latzug breit',
    ]);
  });
});

describe('gallery filter (spec 0134)', () => {
  it('AC-016: only Körperteile the devices have, in catalogue order', () => {
    expect(galleryBodyParts(catalogue)).toEqual(['back', 'legs']);
    expect(galleryBodyParts([])).toEqual([]);
  });

  it('AC-016: „Beine“ keeps the leg devices, „Alle“ all', () => {
    expect(filterEquipmentByBodyPart(catalogue, 'legs').map((entry) => entry.id)).toEqual([
      'e1',
      'e2',
    ]);
    expect(filterEquipmentByBodyPart(catalogue, undefined)).toHaveLength(3);
  });
});
