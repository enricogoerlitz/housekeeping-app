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
  type SportColor,
} from '@housekeeping/core';

import { householdCall } from './backend';
import { commit, commitConfirmed, getData, getState, newId, snapshot, updateData } from './store';

export interface ExerciseDraft {
  name: string;
  logType: ExerciseLogType;
  bodyParts: BodyPart[];
  aliases: string[];
  equipmentId?: Id;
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
  return commit({ path: 'diff' }, () => {
    const exercise: Exercise = {
      id: newId(),
      name,
      aliases,
      bodyParts: [...draft.bodyParts],
      logType: draft.logType,
      equipmentId: draft.equipmentId,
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
  commit({ path: 'diff' }, () =>
    updateData((data) => ({
      ...data,
      exercises: data.exercises.map((exercise) =>
        exercise.id === id ? { ...exercise, ...clean } : exercise,
      ),
    })),
  );
}

/**
 * AC-013: the exercise goes; trainings keep their copy of its name (REQ-005). Returns
 * „Rückgängig“, which inserts it again with its id (spec 0170, AC-029).
 */
export function deleteExercise(id: Id): () => void {
  const undo = snapshot();
  commit({ path: 'diff', maxDeletes: { exercises: 1 } }, () =>
    updateData((data) => ({
      ...data,
      exercises: data.exercises.filter((exercise) => exercise.id !== id),
    })),
  );
  return undo;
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

/**
 * Changes the fields given; `linkExerciseIds` („Übung verknüpfen“, spec 0201, REQ-017) puts those
 * exercises on this device in the same change.
 */
export function updateEquipment(
  id: Id,
  patch: Partial<EquipmentDraft>,
  linkExerciseIds: readonly Id[] = [],
): void {
  const clean: Partial<Equipment> = { ...patch };
  if (patch.name !== undefined) clean.name = checkName(patch.name, getData().equipment, id);
  if (patch.aliases !== undefined) clean.aliases = checkAliases(patch.aliases);
  const linked = new Set(linkExerciseIds);
  commit({ path: 'diff' }, () =>
    updateData((data) => ({
      ...data,
      equipment: data.equipment.map((device) =>
        device.id === id ? { ...device, ...clean } : device,
      ),
      exercises:
        linked.size === 0
          ? data.exercises
          : data.exercises.map((exercise) =>
              linked.has(exercise.id) ? { ...exercise, equipmentId: id } : exercise,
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
