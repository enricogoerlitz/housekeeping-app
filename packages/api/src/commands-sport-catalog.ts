// The sport catalogue (spec 0130): Übungen and Geräte on the diff path like the Aktivitätsarten,
// online only (rule 4). Names are unique per household and table after normalizeText (AC-011,
// AC-018). The Personenfarbe goes through set_sport_color (REQ-007, Entscheidung 12).
import {
  aliasesProblem,
  catalogNameProblem,
  findDuplicateCatalogEntry,
  type BodyPart,
  type Equipment,
  type EquipmentKind,
  type Exercise,
  type ExerciseLogType,
  type Id,
  type ProgressionRule,
  type SportColor,
  PROGRESSION_STEP_MAX,
  PROGRESSION_STEP_MIN,
} from '@housekeeping/core';

import { householdCall } from './backend';
import { commit, commitConfirmed, getData, getState, newId, updateData } from './store';

export interface ExerciseDraft {
  name: string;
  logType: ExerciseLogType;
  bodyParts: BodyPart[];
  aliases: string[];
  equipmentId?: Id;
  /** Spec 0140, REQ-007: „Steigern um“; undefined = the standard. */
  progressionStep?: number;
  /** Spec 0140, REQ-007: undefined = „Steigern“. */
  progressionRule?: ProgressionRule;
}

export interface EquipmentDraft {
  name: string;
  kind?: EquipmentKind;
  bodyParts: BodyPart[];
  aliases: string[];
}

/** The clean name, or "Name fehlt", "Höchstens 60 Zeichen", "Gibt es schon: Bankdrücken". */
function checkName(name: string, entries: readonly { id: Id; name: string }[], ownId?: Id): string {
  const problem = catalogNameProblem(name);
  if (problem) throw new Error(problem);
  const duplicate = findDuplicateCatalogEntry(name, entries, ownId);
  if (duplicate) throw new Error(`Gibt es schon: ${duplicate.name}`);
  return name.trim();
}

/** AC-025: „Steigern um“ from 0,25 to 1000, or none (the standard). */
function checkStep(step: number | undefined): number | undefined {
  if (step === undefined) return undefined;
  if (!Number.isFinite(step) || step < PROGRESSION_STEP_MIN || step > PROGRESSION_STEP_MAX) {
    throw new Error('Zwischen 0,25 und 1000');
  }
  return step;
}

function checkAliases(aliases: readonly string[]): string[] {
  const problem = aliasesProblem(aliases);
  if (problem) throw new Error(problem);
  return [...aliases];
}

// ---------- Übungen (REQ-003) ----------

/** AC-010: a new exercise for the whole household. */
export function createExercise(draft: ExerciseDraft): Id {
  const name = checkName(draft.name, getData().exercises);
  const aliases = checkAliases(draft.aliases);
  const progressionStep = checkStep(draft.progressionStep);
  return commit({ path: 'diff' }, () => {
    const exercise: Exercise = {
      id: newId(),
      name,
      aliases,
      bodyParts: [...draft.bodyParts],
      logType: draft.logType,
      equipmentId: draft.equipmentId,
      progressionStep,
      progressionRule: draft.progressionRule,
    };
    updateData((data) => ({ ...data, exercises: [...data.exercises, exercise] }));
    return exercise.id;
  });
}

/** AC-012: changes the fields given; `equipmentId: undefined` takes the device away. */
export function updateExercise(id: Id, patch: Partial<ExerciseDraft>): void {
  const clean: Partial<Exercise> = { ...patch };
  if (patch.name !== undefined) clean.name = checkName(patch.name, getData().exercises, id);
  if (patch.aliases !== undefined) clean.aliases = checkAliases(patch.aliases);
  if ('progressionStep' in patch) clean.progressionStep = checkStep(patch.progressionStep);
  commit({ path: 'diff' }, () =>
    updateData((data) => ({
      ...data,
      exercises: data.exercises.map((exercise) =>
        exercise.id === id ? { ...exercise, ...clean } : exercise,
      ),
    })),
  );
}

/** AC-013: the exercise goes; trainings keep their copy of its name (REQ-005). */
export function deleteExercise(id: Id): void {
  commit({ path: 'diff', maxDeletes: { exercises: 1 } }, () =>
    updateData((data) => ({
      ...data,
      exercises: data.exercises.filter((exercise) => exercise.id !== id),
    })),
  );
}

// ---------- Geräte (REQ-004) ----------

/** A new device for the whole household; without an Art when none is given (Entscheidung 6). */
export function createEquipment(draft: EquipmentDraft): Id {
  return commit({ path: 'diff' }, addEquipment(draft));
}

/**
 * Like createEquipment, resolving once the server has the device: "Neues Gerät" from a photo
 * (spec 0134, AC-006) sets its pictures right after, and set_equipment_photos needs the row.
 */
export function createEquipmentConfirmed(draft: EquipmentDraft): Promise<Id> {
  return commitConfirmed({ path: 'diff' }, addEquipment(draft));
}

function addEquipment(draft: EquipmentDraft): () => Id {
  const name = checkName(draft.name, getData().equipment);
  const aliases = checkAliases(draft.aliases);
  return () => {
    const device: Equipment = {
      id: newId(),
      name,
      aliases,
      kind: draft.kind,
      bodyParts: [...draft.bodyParts],
    };
    updateData((data) => ({ ...data, equipment: [...data.equipment, device] }));
    return device.id;
  };
}

export function updateEquipment(id: Id, patch: Partial<EquipmentDraft>): void {
  const clean: Partial<Equipment> = { ...patch };
  if (patch.name !== undefined) clean.name = checkName(patch.name, getData().equipment, id);
  if (patch.aliases !== undefined) clean.aliases = checkAliases(patch.aliases);
  commit({ path: 'diff' }, () =>
    updateData((data) => ({
      ...data,
      equipment: data.equipment.map((device) =>
        device.id === id ? { ...device, ...clean } : device,
      ),
    })),
  );
}

/** AC-017: the device goes; its exercises stay without one (the database clears the reference). */
export function deleteEquipment(id: Id): void {
  commit({ path: 'diff', maxDeletes: { equipment: 1 } }, () =>
    updateData((data) => ({
      ...data,
      equipment: data.equipment.filter((device) => device.id !== id),
      exercises: data.exercises.map((exercise) =>
        exercise.equipmentId === id ? { ...exercise, equipmentId: undefined } : exercise,
      ),
    })),
  );
}

// ---------- Personenfarbe (REQ-007) ----------

/**
 * AC-027: the signed-in member's own colour in the active household; null = "Standard". One RPC,
 * then a pull brings the membership row back. Offline: OfflineError (AC-029).
 */
export function setSportColor(color: SportColor | null): Promise<void> {
  const householdId = getState().activeHouseholdId;
  return householdCall((transport) => transport.setSportColor(householdId, color));
}
