/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { isSportKey, SPORT_TYPES, sportType } from './sport-types';

const migrations = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../supabase/migrations',
);

/** The keys private.is_sport_key accepts, from the latest migration that defines it. */
function databaseSportKeys(): string[] {
  const definition = /function private\.is_sport_key\(p_key text\)[\s\S]*?array\[([\s\S]*?)\]/;
  const latest = readdirSync(migrations)
    .filter((file) => file.endsWith('.sql'))
    .sort()
    .map((file) => definition.exec(readFileSync(path.join(migrations, file), 'utf8')))
    .filter((match) => match !== null)
    .at(-1);
  if (!latest?.[1]) throw new Error('private.is_sport_key not found in supabase/migrations');
  return [...latest[1].matchAll(/'([a-z_]+)'/g)].map((match) => match[1] ?? '');
}

describe('SPORT_TYPES (spec 0111, REQ-003, Entscheidung 6)', () => {
  it('AC-010: the 18 sports of the Startkatalog, in its order, with stable keys', () => {
    expect(SPORT_TYPES.map((sport) => [sport.key, sport.name, sport.icon])).toEqual([
      ['strength', 'Krafttraining', 'dumbbell'],
      ['cardio', 'Kardio (Geräte)', 'heart-pulse'],
      ['functional', 'Functional', 'flame'],
      ['mat', 'Matte / Core', 'square'],
      ['mobility', 'Mobility', 'person-standing'],
      ['running', 'Laufen', 'footprints'],
      ['cycling', 'Radfahren', 'bike'],
      ['swimming', 'Schwimmen', 'waves'],
      ['hiking', 'Wandern', 'mountain'],
      ['walking', 'Spaziergang', 'trees'],
      ['bouldering', 'Bouldern', 'mountain-snow'],
      ['climbing', 'Klettern', 'mountain-snow'],
      ['tennis', 'Tennis', 'circle-dot'],
      ['table_tennis', 'Tischtennis', 'circle-dot'],
      ['badminton', 'Badminton', 'feather'],
      ['yoga', 'Yoga', 'flower'],
      ['class', 'Kurs', 'users'],
      ['other', 'Sonstiges', 'sparkles'],
    ]);
  });

  it('AC-012: the database checks exactly these keys (private.is_sport_key in the migrations)', () => {
    expect(databaseSportKeys()).toEqual(SPORT_TYPES.map((sport) => sport.key));
  });

  it('AC-011: a key this version does not know shows as "Sonstiges" and keeps its key', () => {
    expect(sportType('padel')).toEqual({
      key: 'padel',
      name: 'Sonstiges',
      icon: 'sparkles',
      known: false,
    });
    expect(sportType('tennis')).toEqual({
      key: 'tennis',
      name: 'Tennis',
      icon: 'circle-dot',
      known: true,
    });
  });

  it('isSportKey tells the known keys from others', () => {
    expect(isSportKey('table_tennis')).toBe(true);
    expect(isSportKey('padel')).toBe(false);
    expect(isSportKey('')).toBe(false);
  });
});
