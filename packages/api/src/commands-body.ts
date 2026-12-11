// Körperdaten und Gewicht (spec 0133): the own Körperprofil and Gewichtseinträge on the diff path,
// online only (rule 4). Only the person herself writes her rows (Entscheidung 2); rows of a former
// member are only deleted (REQ-008). The values are checked here first (AC-004, AC-012), the
// database checks them again.
import {
  addDays,
  BODY_FAT_LIMITS,
  checkBirthYear,
  checkNumber,
  HEIGHT_LIMITS,
  MAX_PULSE_LIMITS,
  RESTING_PULSE_LIMITS,
  WAIST_LIMITS,
  WEIGHT_LIMITS,
  type BodyProfile,
  type Experience,
  type Id,
  type ISODate,
  type NumberLimits,
  type Sex,
  type WeightEntry,
} from '@housekeeping/core';

import { commit, getData, getState, newId, nowISO, snapshot, updateData } from './store';

export interface BodyProfileDraft {
  heightCm?: number;
  birthYear?: number;
  sex?: Sex;
  restingPulse?: number;
  maxPulse?: number;
  experience?: Experience;
}

export interface WeightEntryDraft {
  date: ISODate;
  weightKg: number;
  bodyFatPct?: number;
  waistCm?: number;
}

const NOT_YOURS = 'Nur die Person selbst kann ihr Gewicht ändern.';
const GONE = 'Diesen Eintrag gibt es nicht mehr.';
const FUTURE = 'Das Datum liegt in der Zukunft.';

/** A number from a draft, through the same check as the field (no rounding behind the back). */
function checked(value: number | undefined, limits: NumberLimits): number | undefined {
  if (value === undefined) return undefined;
  const result = checkNumber(String(value), limits);
  if (result.error) throw new Error(result.error);
  return result.value;
}

function ownProfile(): BodyProfile | undefined {
  const me = getState().currentMemberId;
  return getData().bodyProfiles.find((profile) => profile.memberId === me);
}

/** Creates the own profile with `patch`, or changes it (one row per person, REQ-001). */
function writeOwnProfile(
  patch: Omit<BodyProfile, 'id' | 'memberId' | 'weightReminder'> & {
    weightReminder?: boolean;
  },
  replaceValues: boolean,
): void {
  const me = getState().currentMemberId;
  const existing = ownProfile();
  commit({ path: 'diff' }, () =>
    updateData((data) => {
      const base: BodyProfile = existing ?? { id: newId(), memberId: me, weightReminder: true };
      const values = replaceValues
        ? {
            heightCm: patch.heightCm,
            birthYear: patch.birthYear,
            sex: patch.sex,
            restingPulse: patch.restingPulse,
            maxPulse: patch.maxPulse,
            experience: patch.experience,
          }
        : {};
      const next: BodyProfile = {
        ...base,
        ...values,
        weightReminder: patch.weightReminder ?? base.weightReminder,
      };
      return {
        ...data,
        bodyProfiles: existing
          ? data.bodyProfiles.map((profile) => (profile.id === existing.id ? next : profile))
          : [...data.bodyProfiles, next],
      };
    }),
  );
}

/**
 * „Körperdaten“ (REQ-001, AC-001, AC-002): the own profile gets exactly the values of the draft;
 * a missing value empties the field. Throws the field's hint for an invalid value (AC-004).
 */
export function saveBodyProfile(draft: BodyProfileDraft): void {
  const birth =
    draft.birthYear === undefined
      ? undefined
      : checkBirthYear(String(draft.birthYear), getState().today);
  if (birth?.error) throw new Error(birth.error);
  writeOwnProfile(
    {
      heightCm: checked(draft.heightCm, HEIGHT_LIMITS),
      birthYear: birth?.value,
      sex: draft.sex,
      restingPulse: checked(draft.restingPulse, RESTING_PULSE_LIMITS),
      maxPulse: checked(draft.maxPulse, MAX_PULSE_LIMITS),
      experience: draft.experience,
    },
    true,
  );
}

/** „Monatlich ans Gewicht erinnern“ (REQ-007, AC-027); creates the profile if there is none. */
export function setWeightReminder(on: boolean): void {
  if (ownProfile()?.weightReminder === on) return;
  writeOwnProfile({ weightReminder: on }, false);
}

/** The profile of a former member, after the question in the app (REQ-008, Entscheidung 15). */
export function deleteBodyProfile(id: Id): void {
  const profile = getData().bodyProfiles.find((candidate) => candidate.id === id);
  if (!profile) throw new Error(GONE);
  // The own profile is emptied field by field, never deleted (Entscheidung 15).
  if (profile.memberId !== null) {
    throw new Error('Nur Körperdaten eines ehemaligen Mitglieds lassen sich löschen.');
  }
  commit({ path: 'diff', maxDeletes: { body_profiles: 1 } }, () =>
    updateData((data) => ({
      ...data,
      bodyProfiles: data.bodyProfiles.filter((candidate) => candidate.id !== id),
    })),
  );
}

function checkedEntry(draft: WeightEntryDraft): Omit<WeightEntry, 'id' | 'memberId'> {
  if (draft.date > addDays(getState().today, 1)) throw new Error(FUTURE);
  const weightKg = checked(draft.weightKg, WEIGHT_LIMITS);
  if (weightKg === undefined) throw new Error('Gewicht fehlt');
  return {
    date: draft.date,
    weightKg,
    bodyFatPct: checked(draft.bodyFatPct, BODY_FAT_LIMITS),
    waistCm: checked(draft.waistCm, WAIST_LIMITS),
  };
}

function ownEntry(id: Id): WeightEntry {
  const entry = getData().weightEntries.find((candidate) => candidate.id === id);
  if (!entry) throw new Error(GONE);
  if (entry.memberId !== getState().currentMemberId) throw new Error(NOT_YOURS);
  return entry;
}

/** „Gewicht eintragen“ (REQ-003, AC-009): a new entry of the signed-in person. Returns its id. */
export function addWeightEntry(draft: WeightEntryDraft): Id {
  const values = checkedEntry(draft);
  const me = getState().currentMemberId;
  return commit({ path: 'diff' }, () => {
    const entry: WeightEntry = { id: newId(), memberId: me, ...values, createdAt: nowISO() };
    updateData((data) => ({ ...data, weightEntries: [...data.weightEntries, entry] }));
    return entry.id;
  });
}

/** Changing an own entry (AC-010); the draft replaces its values. */
export function updateWeightEntry(id: Id, draft: WeightEntryDraft): void {
  const entry = ownEntry(id);
  const values = checkedEntry(draft);
  commit({ path: 'diff' }, () =>
    updateData((data) => ({
      ...data,
      weightEntries: data.weightEntries.map((candidate) =>
        candidate.id === id ? { ...entry, ...values } : candidate,
      ),
    })),
  );
}

/**
 * „Eintrag löschen“ (AC-011, AC-030). An own entry: returns „Rückgängig“, which inserts it again
 * with its id. A former member's entry: no „Rückgängig“ (Entscheidung 4), the app asks first.
 */
export function deleteWeightEntry(id: Id): (() => void) | undefined {
  const entry = getData().weightEntries.find((candidate) => candidate.id === id);
  if (!entry) throw new Error(GONE);
  const former = entry.memberId === null;
  if (!former) ownEntry(id);
  const undo = former ? undefined : snapshot();
  commit({ path: 'diff', maxDeletes: { weight_entries: 1 } }, () =>
    updateData((data) => ({
      ...data,
      weightEntries: data.weightEntries.filter((candidate) => candidate.id !== id),
    })),
  );
  return undo;
}
