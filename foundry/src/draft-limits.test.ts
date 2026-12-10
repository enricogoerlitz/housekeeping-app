import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DRAFT_LIMITS } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

// Spec 0123, AC-004: the limits of a draft are the database's. Core has no file access, so the
// check reads the migrations here; the last definition of each constraint counts.

const MIGRATIONS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../supabase/migrations',
);

const sql = readdirSync(MIGRATIONS)
  .filter((file) => file.endsWith('.sql'))
  .sort()
  .map((file) => readFileSync(path.join(MIGRATIONS, file), 'utf8'))
  .join('\n');

/** The number in the last definition of the check constraint `name`. */
function limitOf(name: string, pattern: RegExp): number | undefined {
  const at = sql.lastIndexOf(`constraint ${name} check`);
  if (at < 0) return undefined;
  const match = pattern.exec(sql.slice(at, at + 400));
  return match ? Number(match[1]) : undefined;
}

const atMost = /<= (\d+)/;
const between = /between \d+ and (\d+)/;

describe('the limits of a draft (spec 0123, AC-004)', () => {
  it.each([
    ['meal_plan_entries_note_length', atMost, DRAFT_LIMITS.note],
    ['activity_series_note_length', atMost, DRAFT_LIMITS.note],
    ['meal_plan_entries_notes_valid', between, DRAFT_LIMITS.notes],
    ['activity_series_notes_valid', between, DRAFT_LIMITS.notes],
    ['meal_plan_entries_text_length', atMost, DRAFT_LIMITS.text],
    ['meal_plan_entries_guests_valid', between, DRAFT_LIMITS.guests],
    ['activity_series_guests_valid', between, DRAFT_LIMITS.guests],
    ['activities_name_valid', /char_length\(name\) <= (\d+)/, DRAFT_LIMITS.activityName],
    ['activities_address_length', atMost, DRAFT_LIMITS.activityAddress],
    ['activities_description_length', atMost, DRAFT_LIMITS.activityDescription],
    ['restaurants_name_valid', /char_length\(name\) <= (\d+)/, DRAFT_LIMITS.restaurantName],
    ['restaurants_address_length', atMost, DRAFT_LIMITS.restaurantAddress],
    ['restaurants_cuisine_length', atMost, DRAFT_LIMITS.cuisine],
  ])('AC-004: %s is the limit of the draft', (name, pattern, limit) => {
    expect(limitOf(name, pattern)).toBe(limit);
  });
});
