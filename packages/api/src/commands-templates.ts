// Vorlagen (spec 0142): templates of the household on the diff path, online only (rule 4,
// Entscheidung 3). Every member changes and deletes every template (Entscheidung 1); sport and
// creator stay (Entscheidung 5). Names and exercises are checked here first, the database again.
import {
  canSaveAsTemplate,
  isSportKey,
  replacedTemplate,
  templateFromWorkout,
  templateNameProblem,
  WorkoutTemplateSchema,
  type Id,
  type Workout,
  type WorkoutExercise,
  type WorkoutTemplate,
} from '@housekeeping/core';

import { commit, getData, getState, newId, snapshot, updateData } from './store';

const GONE = 'Diese Vorlage gibt es nicht mehr.';
const NOT_SAVABLE = 'Nur ein fertiges oder geplantes Training mit Übungen wird zur Vorlage.';

function found(id: Id): WorkoutTemplate {
  const template = getData().workoutTemplates.find((candidate) => candidate.id === id);
  if (!template) throw new Error(GONE);
  return template;
}

function checkedName(name: string): string {
  const problem = templateNameProblem(name);
  if (problem) throw new Error(problem);
  return name.trim();
}

function replace(next: WorkoutTemplate): void {
  const template = WorkoutTemplateSchema.parse(next);
  commit({ path: 'diff' }, () =>
    updateData((data) => ({
      ...data,
      workoutTemplates: data.workoutTemplates.map((candidate) =>
        candidate.id === template.id ? template : candidate,
      ),
    })),
  );
}

function savable(workoutId: Id): Workout {
  const workout = getData().workouts.find((candidate) => candidate.id === workoutId);
  if (!workout || !canSaveAsTemplate(workout)) throw new Error(NOT_SAVABLE);
  return workout;
}

/**
 * „Als Vorlage speichern“ (REQ-001): a template of a finished or planned training with exercises,
 * its ticked sets' Ist and its open sets' Soll as Soll (Entscheidung 4). Returns its id.
 */
export function saveWorkoutAsTemplate(workoutId: Id, name: string): Id {
  const workout = savable(workoutId);
  const template = WorkoutTemplateSchema.parse(
    templateFromWorkout(workout, {
      id: newId(),
      name: checkedName(name),
      // As the device shows it; the server sets the creator itself (AC-030).
      createdBy: getState().currentMemberId ?? null,
      newId,
    }),
  );
  return commit({ path: 'diff' }, () => {
    updateData((data) => ({ ...data, workoutTemplates: [...data.workoutTemplates, template] }));
    return template.id;
  });
}

/**
 * Spec 0231, REQ-002: „Vorlage ersetzen“: the Vorlage of that name takes the exercises of the
 * training. Returns „Rückgängig“, which brings the old ones back unless someone changed it since.
 */
export function replaceTemplateWithWorkout(id: Id, workoutId: Id, name: string): () => boolean {
  const next = replacedTemplate(found(id), savable(workoutId), { name: checkedName(name), newId });
  const undo = snapshot();
  replace(next);
  return undo;
}

/**
 * Spec 0150, REQ-011 „Vorlage anlegen“: an empty Vorlage of a Sportart; its page adds the exercises.
 * Online only, like every change of a Vorlage. Returns its id.
 */
export function createWorkoutTemplate(input: { name: string; sportKey: string }): Id {
  const name = checkedName(input.name);
  if (!isSportKey(input.sportKey)) throw new Error('Unbekannte Sportart.');
  const template = WorkoutTemplateSchema.parse({
    id: newId(),
    name,
    sportKey: input.sportKey,
    exercises: [],
    createdBy: getState().currentMemberId ?? null,
  });
  return commit({ path: 'diff' }, () => {
    updateData((data) => ({ ...data, workoutTemplates: [...data.workoutTemplates, template] }));
    return template.id;
  });
}

/** „Umbenennen“ (AC-010). */
export function renameWorkoutTemplate(id: Id, name: string): void {
  const template = found(id);
  const next = checkedName(name);
  if (next === template.name) return;
  replace({ ...template, name: next });
}

/** The editor of the template's page (AC-009): exercises and Soll-Sätze, as a whole. */
export function changeWorkoutTemplate(
  id: Id,
  change: (exercises: WorkoutExercise[]) => WorkoutExercise[],
): void {
  const template = found(id);
  const exercises = change(template.exercises);
  if (exercises === template.exercises) return;
  replace({ ...template, exercises });
}

/** „Vorlage löschen“ (AC-011): returns „Rückgängig“, which inserts it again with its id. */
export function deleteWorkoutTemplate(id: Id): () => void {
  found(id);
  const undo = snapshot();
  commit({ path: 'diff', maxDeletes: { workout_templates: 1 } }, () =>
    updateData((data) => ({
      ...data,
      workoutTemplates: data.workoutTemplates.filter((candidate) => candidate.id !== id),
    })),
  );
  return undo;
}
