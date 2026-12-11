/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  isBodyPart,
  isEquipmentKind,
  isExerciseLogType,
  normalizeText,
  CATALOG_ALIAS_MAX,
  CATALOG_NAME_MAX,
} from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { starterEquipment, starterExercises, starterSportCatalogRows } from './sport-catalog';

const migrations = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../supabase/migrations',
);

/** The JSON lists of the latest migration that defines private.seed_sport_catalog. */
function seededLists(): Record<'sport_types' | 'equipment' | 'exercises', unknown> {
  const file = readdirSync(migrations)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => readFileSync(path.join(migrations, name), 'utf8'))
    .filter((sql) => sql.includes('function private.seed_sport_catalog('))
    .at(-1);
  if (!file) throw new Error('private.seed_sport_catalog not found in supabase/migrations');
  const list = (tag: string): unknown => {
    const match = new RegExp(`\\$${tag}\\$([\\s\\S]*?)\\$${tag}\\$`).exec(file);
    if (!match?.[1]) throw new Error(`$${tag}$ list not found`);
    return JSON.parse(match[1]);
  };
  return {
    sport_types: list('sport_types'),
    equipment: list('equipment'),
    exercises: list('exercises'),
  };
}

describe('Startkatalog of Sport (spec 0130, REQ-002)', () => {
  it('AC-007: the migration seeds exactly the list of the code', () => {
    expect(seededLists()).toEqual(starterSportCatalogRows());
  });

  it('AC-005: 72 devices and 133 exercises, as in startkatalog.md', () => {
    expect(starterEquipment).toHaveLength(72);
    expect(starterExercises).toHaveLength(133);
  });

  it('AC-006: names are unique per table after normalizeText', () => {
    for (const list of [starterEquipment, starterExercises]) {
      const keys = list.map((entry) => normalizeText(entry.name));
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it('every value passes the checks of the database', () => {
    for (const device of starterEquipment) {
      expect(isEquipmentKind(device.kind)).toBe(true);
      expect(device.bodyParts.every(isBodyPart)).toBe(true);
      expect([...device.name].length).toBeLessThanOrEqual(CATALOG_NAME_MAX);
    }
    const devices = new Set(starterEquipment.map((device) => device.name));
    for (const exercise of starterExercises) {
      expect(isExerciseLogType(exercise.logType)).toBe(true);
      expect(exercise.bodyParts.length).toBeGreaterThan(0);
      expect(exercise.bodyParts.every(isBodyPart)).toBe(true);
      expect([...exercise.name].length).toBeLessThanOrEqual(CATALOG_NAME_MAX);
      if (exercise.equipment) expect(devices.has(exercise.equipment)).toBe(true);
      for (const alias of exercise.aliases ?? []) {
        expect(alias.length).toBeLessThanOrEqual(CATALOG_ALIAS_MAX);
      }
    }
  });

  it('AC-017: "Langhantel" carries 9 exercises', () => {
    expect(starterExercises.filter((exercise) => exercise.equipment === 'Langhantel')).toHaveLength(
      9,
    );
  });
});
