// Spec 0101: saved prompts of the AI Agent. Every member creates, changes and deletes any prompt
// of the household (diff path, online); the server sets the author on insert and keeps it.
import {
  cleanSavedPromptDraft,
  savedPromptErrors,
  type Id,
  type SavedPromptDraft,
} from '@housekeeping/core';

import { commit, getData, getState, newId, nowISO, updateData } from './store';

const GONE = 'Den Prompt gibt es nicht mehr.';

/** The cleaned draft, or the first hint that keeps it from being saved (AC-006). */
function validDraft(draft: SavedPromptDraft): SavedPromptDraft {
  const errors = savedPromptErrors(draft);
  const problem = errors.title ?? errors.prompt;
  if (problem) throw new Error(problem);
  return cleanSavedPromptDraft(draft);
}

function existing(promptId: Id): void {
  if (!getData().savedPrompts.some((prompt) => prompt.id === promptId)) throw new Error(GONE);
}

/** AC-005: "Neuer Prompt"; resolves with its id. */
export function createSavedPrompt(draft: SavedPromptDraft): Id {
  const { title, prompt } = validDraft(draft);
  return commit({ path: 'diff' }, () => {
    const id = newId();
    updateData((data) => ({
      ...data,
      savedPrompts: [
        ...data.savedPrompts,
        { id, title, prompt, authorId: getState().currentMemberId, createdAt: nowISO() },
      ],
    }));
    return id;
  });
}

/** AC-007: "Prompt bearbeiten" of any prompt of the household; the author stays. */
export function updateSavedPrompt(promptId: Id, draft: SavedPromptDraft): void {
  const { title, prompt } = validDraft(draft);
  existing(promptId);
  commit({ path: 'diff' }, () =>
    updateData((data) => ({
      ...data,
      savedPrompts: data.savedPrompts.map((entry) =>
        entry.id === promptId ? { ...entry, title, prompt } : entry,
      ),
    })),
  );
}

/**
 * Spec 0146, AC-006/AC-007: pins the prompt for the signed-in member, or unpins it. Pins are per
 * person: their own RPC, never the diff; offline it throws OfflineError (REQ-002).
 */
export function toggleSavedPromptPin(promptId: Id): void {
  existing(promptId);
  const me = getState().currentMemberId;
  const prompt = getData().savedPrompts.find((entry) => entry.id === promptId);
  const pinned = prompt?.pins?.[me] === undefined;
  commit(
    {
      path: 'rpc',
      send: (transport) => transport.setSavedPromptPin(promptId, pinned),
      inverse: (transport) => transport.setSavedPromptPin(promptId, !pinned),
    },
    () =>
      updateData((data) => ({
        ...data,
        savedPrompts: data.savedPrompts.map((entry) => {
          if (entry.id !== promptId) return entry;
          const { pins: before, ...rest } = entry;
          const { [me]: _old, ...others } = before ?? {};
          const pins = pinned ? { ...others, [me]: nowISO() } : others;
          return Object.keys(pins).length === 0 ? rest : { ...rest, pins };
        }),
      })),
  );
}

/** AC-007: "Löschen" (asked first in the app) of any prompt of the household. */
export function deleteSavedPrompt(promptId: Id): void {
  existing(promptId);
  commit({ path: 'diff', maxDeletes: { saved_prompts: 1 } }, () =>
    updateData((data) => ({
      ...data,
      savedPrompts: data.savedPrompts.filter((entry) => entry.id !== promptId),
    })),
  );
}
