import {
  feedbackActions,
  householdRename,
  profileDraftErrors,
  type FeedbackEntry,
  type Id,
  type ProfileDraft,
  isEntryFilePath,
} from '@housekeeping/core';

import {
  householdCall,
  isNetworkOffline,
  onlineCall,
  pullQuietly,
  WRITE_REJECTED_MESSAGE,
} from './backend';
import { isVideoPath } from './recipe-video';
import { starterPayload } from './starter/payload';
import {
  commit,
  getData,
  getState,
  newId,
  nowISO,
  peekState,
  queueStoreAction,
  rememberActiveHousehold,
  setState,
  simulateOffline,
  updateData,
} from './store';
import { TransportError, type Transport } from './transport';

// Write side: every change to the data goes through a command. The assistant uses the same
// commands as the screens (see assistant.ts), so there is exactly one implementation per action.
// Each command is one change sent to the server (ADR-0011): `commit` with the diff path, an own
// RPC, or the offline queue.

/**
 * Shows another household; the choice is kept on the device for the next start. True when it is
 * the active one now: only then may the app say so (spec 0171, REQ-001).
 */
export function switchHousehold(householdId: Id): boolean {
  setState((state) =>
    state.households[householdId] ? { ...state, activeHouseholdId: householdId } : state,
  );
  const switched = getState().activeHouseholdId === householdId;
  if (switched) rememberActiveHousehold(householdId);
  return switched;
}

/** Spec 0215, REQ-003: the waits between the pulls that look for a new household (about 7 s). */
const ENTER_TRIES_MS = [1000, 2000, 4000];

/**
 * Spec 0215, REQ-003 (L14-02): shows a household just created or joined. The pull after the call
 * may have failed or missed it (a busy server): then pulled again a few times before giving up.
 * True once it is the active one; only then may the app say "du bist jetzt dort".
 */
export function enterHousehold(householdId: Id): Promise<boolean> {
  return pulledUntil(() => switchHousehold(householdId));
}

/** True once `reached()` is; else pulled again after each of ENTER_TRIES_MS (spec 0215, 0219). */
async function pulledUntil(reached: () => boolean): Promise<boolean> {
  if (reached()) return true;
  for (const wait of ENTER_TRIES_MS) {
    await new Promise((resolve) => setTimeout(resolve, wait));
    await pullQuietly();
    if (reached()) return true;
  }
  return false;
}

/** The household shown now, read at the moment a message names it (spec 0171, REQ-001). */
export function activeHousehold(): Id | undefined {
  return peekState()?.activeHouseholdId;
}

/** The offline switch (dev and e2e): blocks the transport, so the app behaves as without network. */
export function setOffline(offline: boolean): void {
  simulateOffline(offline);
}

/** Assigning an area applies to the article from now on, on every list. A store action. */
export function assignArticleArea(articleId: Id, areaId: Id | undefined): void {
  queueStoreAction({ kind: 'assignArea', articleId, areaId: areaId ?? null });
}

export function addFeedback(input: {
  kind: FeedbackEntry['kind'];
  text: string;
  screen?: string;
}): Id {
  const text = input.text.trim();
  if (!text) throw new Error('Der Text fehlt.');
  return commit({ path: 'diff' }, () => {
    const entry: FeedbackEntry = {
      id: newId(),
      kind: input.kind,
      text,
      status: 'new',
      authorId: getState().currentMemberId,
      createdAt: nowISO(),
      votes: [],
      screen: input.screen,
    };
    updateData((data) => ({ ...data, feedback: [entry, ...data.feedback] }));
    return entry.id;
  });
}

/** The own entry, or an error: only the author edits (while new) or deletes (spec 0027, AC-027). */
function ownFeedback(feedbackId: Id, action: 'edit' | 'delete'): FeedbackEntry {
  const entry = getData().feedback.find((candidate) => candidate.id === feedbackId);
  if (!entry || !feedbackActions(entry, getState().currentMemberId).includes(action)) {
    throw new Error('Das geht nur bei deinem eigenen Feedback.');
  }
  return entry;
}

/** "Feedback bearbeiten" (spec 0027, AC-025): kind and text; votes, date and status stay. */
export function editFeedback(
  feedbackId: Id,
  input: { kind: FeedbackEntry['kind']; text: string },
): void {
  const text = input.text.trim();
  if (!text) throw new Error('Schreib zuerst, worum es geht');
  ownFeedback(feedbackId, 'edit');
  commit({ path: 'diff' }, () =>
    updateData((data) => ({
      ...data,
      feedback: data.feedback.map((entry) =>
        entry.id === feedbackId ? { ...entry, kind: input.kind, text } : entry,
      ),
    })),
  );
}

/** "Löschen" of the own entry (spec 0027, AC-026): its "+1" go with it (on delete cascade). */
export function deleteFeedback(feedbackId: Id): void {
  ownFeedback(feedbackId, 'delete');
  commit(
    {
      path: 'rpc',
      send: (transport, context) =>
        transport.applyChanges(context.householdId, [
          { kind: 'delete', table: 'feedback', id: feedbackId },
        ]),
    },
    () =>
      updateData((data) => ({
        ...data,
        feedback: data.feedback.filter((entry) => entry.id !== feedbackId),
      })),
  );
}

/** "+1": supports someone else's feedback; a second call takes the vote back. */
export function toggleFeedbackVote(feedbackId: Id): void {
  const me = getState().currentMemberId;
  const entry = getData().feedback.find((candidate) => candidate.id === feedbackId);
  if (!entry) return;
  const voted = !entry.votes.includes(me);
  commit(
    {
      path: 'rpc',
      send: (transport) => transport.setFeedbackVote(feedbackId, voted),
      inverse: (transport) => transport.setFeedbackVote(feedbackId, !voted),
    },
    () =>
      updateData((data) => ({
        ...data,
        feedback: data.feedback.map((candidate) =>
          candidate.id === feedbackId
            ? {
                ...candidate,
                votes: voted ? [...candidate.votes, me] : candidate.votes.filter((id) => id !== me),
              }
            : candidate,
        ),
      })),
  );
}

// ---------- Household, invitations, membership (backend only; wait for the server) ----------

const INVALID_EMAIL_MESSAGE = 'Das ist keine E-Mail-Adresse';
const LAST_MEMBER_MESSAGE = 'Du bist das letzte Mitglied des Haushalts.';
const INVITATION_GONE_MESSAGE = 'Diese Einladung gibt es nicht mehr.';
export const NOT_LAST_MEMBER_MESSAGE =
  'Inzwischen ist noch jemand Mitglied. Löschen geht nur als letztes Mitglied.';
const PROFILE_NOT_SAVED_MESSAGE = 'Nicht gespeichert – bitte mit Netz noch einmal versuchen.';

const MESSAGES: Record<string, string> = {
  invalid_email: INVALID_EMAIL_MESSAGE,
  last_member: LAST_MEMBER_MESSAGE,
  invitation_not_found: INVITATION_GONE_MESSAGE,
  invalid_name: 'Der Name passt nicht – höchstens 80 Zeichen.',
  already_member: 'Diese Person ist schon Mitglied.',
  member_not_found: 'Diese Person ist kein Mitglied mehr.',
  not_last_member: NOT_LAST_MEMBER_MESSAGE,
  // Spec 0042, REQ-005: the app offers neither to others; a stale screen can still send it.
  not_owner: 'Das darf nur der Eigentümer des Haushalts.',
};

/** Same rule as `private.is_valid_email` on the server. */
const EMAIL = /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/;

/** One RPC, then a pull; a refusal becomes a German message (offline: OfflineError). */
async function householdRpc<T>(
  send: (transport: Transport) => Promise<T>,
  fallback = WRITE_REJECTED_MESSAGE,
): Promise<T> {
  try {
    return await householdCall(send);
  } catch (error) {
    if (!(error instanceof TransportError)) throw error;
    throw new Error((error.kind === 'permanent' ? MESSAGES[error.code] : undefined) ?? fallback);
  }
}

/** A new household with the starter areas, the starter catalog and a default list (AC-010). */
export function createHousehold(name: string): Promise<Id> {
  const trimmed = name.trim();
  if (!trimmed) return Promise.reject(new Error('Der Name fehlt.'));
  return householdRpc((transport) => transport.createHousehold(trimmed, starterPayload()));
}

/** Invites a Google address into the active household (AC-008, AC-009). */
/**
 * Why an address cannot be invited, checked at once (spec 0176, REQ-005): the form answers within
 * the tap, so the field keeps the cursor. Same rule as `inviteMember`.
 */
export function inviteAddressProblem(email: string): string | undefined {
  return EMAIL.test(email.trim().toLowerCase()) ? undefined : INVALID_EMAIL_MESSAGE;
}

export function inviteMember(email: string): Promise<Id> {
  const address = email.trim().toLowerCase();
  const problem = inviteAddressProblem(address);
  if (problem) return Promise.reject(new Error(problem));
  const householdId = getState().activeHouseholdId;
  return householdRpc((transport) => transport.inviteMember(householdId, address));
}

/** Joins the household of an invitation; resolves with its id. */
export function acceptInvitation(invitationId: Id): Promise<Id> {
  return householdRpc((transport) => transport.acceptInvitation(invitationId));
}

export function declineInvitation(invitationId: Id): Promise<void> {
  return householdRpc((transport) => transport.declineInvitation(invitationId));
}

/** "Zurückziehen" (spec 0027, REQ-001): the invitation is deleted, no question, no undo. */
export function withdrawInvitation(invitationId: Id): Promise<void> {
  return householdRpc((transport) => transport.withdrawInvitation(invitationId));
}

/**
 * "Profil bearbeiten" (spec 0027, REQ-003): the own profile through update_profile. A refusal or
 * a lost connection keeps the window open with "Nicht gespeichert …" (AC-013).
 */
export function updateProfile(draft: ProfileDraft): Promise<void> {
  const error = profileDraftErrors(draft).name;
  if (error) return Promise.reject(new Error(error));
  const profile = {
    name: draft.name.trim(),
    color: draft.color,
    dietPreference: draft.dietPreference,
    dislikes: [...draft.dislikes],
  };
  return householdRpc((transport) => transport.updateProfile(profile), PROFILE_NOT_SAVED_MESSAGE);
}

/**
 * "Haushalt umbenennen" (spec 0027, REQ-004): a patch of the active household; the last name to
 * arrive wins (AC-016). 'kept' when nothing changed (AC-015).
 */
export function renameHousehold(input: string): 'saved' | 'kept' {
  const decision = householdRename(getData().household.name, input);
  if (decision.action === 'invalid') throw new Error(decision.error);
  if (decision.action === 'keep') return 'kept';
  commit({ path: 'diff' }, () =>
    updateData((data) => ({ ...data, household: { ...data.household, name: decision.name } })),
  );
  return 'saved';
}

/** Our own code: online, but the agent function did not answer (spec 0075, AC-052). */
const AGENT_UNREACHABLE = 'agent_unreachable';

/** Runs before every request of a deletion with several; throws to stop it (spec 0222, AC-023). */
type BeforeStep = () => Promise<void>;
const always: BeforeStep = () => Promise.resolve();

/** Deletes a KI-Agent chat with its conversation in Foundry; without `chatId` all of a household. */
export async function deleteAgentChats(
  householdId: Id,
  chatId?: Id,
  before: BeforeStep = always,
): Promise<void> {
  await before();
  try {
    await onlineCall((transport) => transport.agentDelete(householdId, chatId));
  } catch (error) {
    // Asking for the network on an online device would send the person looking for it.
    if (
      error instanceof TransportError &&
      error.code !== 'chat_busy' &&
      error.code !== 'forbidden' &&
      !isNetworkOffline()
    ) {
      throw new TransportError(error.kind, AGENT_UNREACHABLE, error.status);
    }
    throw error;
  }
}

/**
 * The household's photos first, then its KI-Agent chats in Foundry (spec 0066, REQ-010), then
 * delete_household, which refuses while one of either is left (spec 0027, Decision 3). A failure
 * on the way leaves the household with its rows; trying again is safe (AC-023). Also for "Konto
 * löschen" (spec 0222).
 */
export async function deleteHouseholdOnServer(
  householdId: Id,
  before: BeforeStep = always,
): Promise<void> {
  await before();
  const names = await onlineCall((transport) => transport.beginHouseholdDeletion(householdId));
  // Photos, videos (spec 0043, AC-010) and PDFs (spec 0238, AC-016): each from its own bucket.
  const photos = names.filter((name) => !isVideoPath(name) && !isEntryFilePath(name));
  const videos = names.filter(isVideoPath);
  const documents = names.filter(isEntryFilePath);
  for (let start = 0; start < photos.length; start += 100) {
    const batch = photos.slice(start, start + 100);
    await before();
    await onlineCall((transport) => transport.removeMedia(batch));
  }
  for (let start = 0; start < videos.length; start += 100) {
    const batch = videos.slice(start, start + 100);
    await before();
    await onlineCall((transport) => transport.removeVideos(batch));
  }
  for (let start = 0; start < documents.length; start += 100) {
    const batch = documents.slice(start, start + 100);
    await before();
    await onlineCall((transport) => transport.removeDocuments(batch));
  }
  await deleteAgentChats(householdId, undefined, before);
  await before();
  await householdCall((transport) => transport.deleteHousehold(householdId));
}

/** `notDone` ("… ist noch da.") and what helps. */
export function deletionFailure(error: TransportError, notDone: string): Error {
  if (error.code === AGENT_UNREACHABLE) {
    return new Error(`${notDone} KI-Agent gerade nicht erreichbar – später noch einmal löschen.`);
  }
  return new Error(
    error.code === 'chat_busy'
      ? `${notDone} Der Agent antwortet gerade in einem Chat: bitte löschen, wenn er fertig ist.`
      : `${notDone} Bitte mit Netz noch einmal löschen.`,
  );
}

/**
 * "Endgültig löschen" (spec 0027, REQ-005). The pull after it drops the household and its photos
 * from the device. Resolves with the name of the household shown now (spec 0219, REQ-002),
 * undefined when none is left.
 */
export async function deleteHousehold(householdId: Id): Promise<string | undefined> {
  const name = getState().households[householdId]?.household.name ?? '';
  try {
    await deleteHouseholdOnServer(householdId);
  } catch (error) {
    if (!(error instanceof TransportError)) throw error;
    if (error.kind === 'permanent' && error.code === 'not_last_member') {
      throw new Error(NOT_LAST_MEMBER_MESSAGE);
    }
    throw deletionFailure(error, `Löschen nicht abgeschlossen – „${name}“ ist noch da.`);
  }
  return leaveDeleted(householdId);
}

/**
 * Spec 0219, REQ-002 (L15-06): the deleted household is never the one shown, also when the pull
 * after it failed: pulled again like a new one, then another household is shown at once; the list
 * drops it with the next pull. The name of the one shown now.
 */
async function leaveDeleted(householdId: Id): Promise<string | undefined> {
  const gone = () => !peekState()?.households[householdId];
  if (!(await pulledUntil(gone))) {
    // By name, so the choice does not depend on the order the server lists them in.
    const { households } = getState();
    const other = Object.keys(households)
      .filter((id) => id !== householdId)
      .sort((a, b) =>
        (households[a]?.household.name ?? '').localeCompare(
          households[b]?.household.name ?? '',
          'de',
        ),
      )[0];
    if (other) switchHousehold(other);
  }
  const state = peekState();
  if (!state || state.activeHouseholdId === householdId) return undefined;
  return state.households[state.activeHouseholdId]?.household.name;
}

/** Removes a person (or oneself: leaving) from the active household (AC-012). */
export function removeMember(profileId: Id): Promise<void> {
  const householdId = getState().activeHouseholdId;
  return householdRpc((transport) => transport.removeMember(householdId, profileId));
}
