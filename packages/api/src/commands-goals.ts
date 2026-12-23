// Ziele (spec 0138): goals on the diff path, online only (rule 4). An own goal only the person
// writes, a shared one every member (Entscheidung 3); a former member's goal is only deleted
// (REQ-014). Drafts are checked here first (AC-002, AC-005, AC-008), the database checks again.
import {
  checkGoalDraft,
  isFormerGoal,
  type GoalDraft,
  type Id,
  type SportGoal,
} from '@housekeeping/core';

import { commit, getData, getState, newId, snapshot, updateData } from './store';

const NOT_YOURS = 'Nur die Person selbst kann ihr Ziel ändern.';
const FORMER = 'Ehemaliges Mitglied – das Ziel lässt sich nur noch löschen.';
const GONE = 'Dieses Ziel gibt es nicht mehr.';

function found(id: Id): SportGoal {
  const goal = getData().sportGoals.find((candidate) => candidate.id === id);
  if (!goal) throw new Error(GONE);
  return goal;
}

/** A goal the signed-in member may change: her own, or a shared one (AC-014, AC-039). */
function writable(id: Id): SportGoal {
  const goal = found(id);
  if (isFormerGoal(goal)) throw new Error(FORMER);
  if (!goal.shared && goal.memberId !== getState().currentMemberId) throw new Error(NOT_YOURS);
  return goal;
}

/** The draft's values only: what a kind does not carry is dropped (Entscheidung 4). */
function values(draft: GoalDraft): Omit<GoalDraft, 'kind' | 'shared'> {
  const performance = draft.kind === 'performance';
  const distance = draft.kind === 'distance';
  return {
    target: draft.target,
    startsOn: draft.startsOn,
    ...(!performance && !distance && draft.period ? { period: draft.period } : {}),
    ...(draft.kind !== 'frequency' && !distance && draft.metric ? { metric: draft.metric } : {}),
    ...(performance
      ? { exerciseId: draft.exerciseId, exerciseName: draft.exerciseName?.trim() }
      : {}),
    // Spec 0234: one Sportart; without it every one counts.
    ...(!performance && draft.sportKey ? { sportKey: draft.sportKey } : {}),
    ...(distance ? { distanceM: draft.distanceM } : {}),
    ...(draft.endsOn ? { endsOn: draft.endsOn } : {}),
  };
}

function check(draft: GoalDraft, endsOnChanged = true): void {
  const problem = checkGoalDraft(draft, getState().today, { endsOnChanged });
  if (problem) throw new Error(problem);
}

/** „Ziel setzen“ (REQ-001 to REQ-004): mine, or the household's when shared. Returns its id. */
export function createSportGoal(draft: GoalDraft): Id {
  check(draft);
  const me = getState().currentMemberId;
  return commit({ path: 'diff' }, () => {
    const goal: SportGoal = {
      id: newId(),
      memberId: draft.shared ? null : me,
      shared: draft.shared,
      kind: draft.kind,
      ...values(draft),
    };
    updateData((data) => ({ ...data, sportGoals: [...data.sportGoals, goal] }));
    return goal.id;
  });
}

/**
 * Changing a goal (AC-012): its values and window; kind, „Gemeinsam“ and the person stay
 * (Entscheidung 3). An archived goal stays archived.
 */
export function updateSportGoal(id: Id, draft: GoalDraft): void {
  const goal = writable(id);
  const kept: GoalDraft = { ...draft, kind: goal.kind, shared: goal.shared };
  check(kept, kept.endsOn !== goal.endsOn);
  commit({ path: 'diff' }, () =>
    updateData((data) => ({
      ...data,
      sportGoals: data.sportGoals.map((candidate) =>
        candidate.id === id
          ? {
              id: goal.id,
              memberId: goal.memberId,
              shared: goal.shared,
              kind: goal.kind,
              ...values(kept),
              ...(goal.archivedOn ? { archivedOn: goal.archivedOn } : {}),
            }
          : candidate,
      ),
    })),
  );
}

function setArchived(id: Id, archivedOn: string | undefined): void {
  commit({ path: 'diff' }, () =>
    updateData((data) => ({
      ...data,
      sportGoals: data.sportGoals.map((candidate) => {
        if (candidate.id !== id) return candidate;
        const { archivedOn: _old, ...rest } = candidate;
        return archivedOn ? { ...rest, archivedOn } : rest;
      }),
    })),
  );
}

/** „Archivieren“ (AC-018): returns „Rückgängig“. */
export function archiveSportGoal(id: Id): () => void {
  writable(id);
  const undo = snapshot();
  setArchived(id, getState().today);
  return undo;
}

/** „Wieder aufnehmen“ (AC-018). */
export function resumeSportGoal(id: Id): void {
  writable(id);
  setArchived(id, undefined);
}

/**
 * „Ziel löschen“ (AC-013, AC-039). An own or shared goal: returns „Rückgängig“, which inserts it
 * again with its id. A former member's: no „Rückgängig“ (Entscheidung 16), the app asks first.
 */
export function deleteSportGoal(id: Id): (() => void) | undefined {
  const goal = found(id);
  const former = isFormerGoal(goal);
  if (!former) writable(id);
  const undo = former ? undefined : snapshot();
  commit({ path: 'diff', maxDeletes: { sport_goals: 1 } }, () =>
    updateData((data) => ({
      ...data,
      sportGoals: data.sportGoals.filter((candidate) => candidate.id !== id),
    })),
  );
  return undo;
}
