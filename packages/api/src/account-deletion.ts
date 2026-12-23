// Spec 0222 "Konto löschen": what goes and in which order. The sign-out after it is auth.ts.
import {
  accountDeletionPlan,
  sameAccountDeletionPlan,
  type AccountDeletionPlan,
  type Id,
} from '@housekeeping/core';

import {
  deviceSession,
  isNetworkOffline,
  onlineCall,
  pullQuietly,
  readSmallTables,
} from './backend';
import { deleteAgentChats, deleteHouseholdOnServer, deletionFailure } from './commands-household';
import { OfflineError, peekState } from './store';
import { isTransient, TransportError } from './transport';

const NOT_DONE = 'Dein Konto ist noch da.';
const NEEDS_NETWORK = `${NOT_DONE} Bitte mit Netz noch einmal löschen.`;

const UNKNOWN =
  'Keine Antwort vom Server. Ob dein Konto gelöscht ist, zeigt sich, sobald wieder eine Verbindung da ist.';

/** The person signed in changed while the deletion ran: it stops where it is (AC-023). */
export class SessionChangedError extends Error {
  constructor() {
    super('Inzwischen hat sich die Anmeldung geändert. Es wurde nicht weiter gelöscht.');
    this.name = 'SessionChangedError';
  }
}

/** Whose last step got no answer, and no pull has told since whether it arrived (AC-022). */
let unanswered: Id | undefined;

/** What deleting the account means by the state on this device. */
export function currentAccountDeletionPlan(userId: Id): AccountDeletionPlan {
  const small = readSmallTables();
  return accountDeletionPlan({
    userId,
    members: (small.household_members ?? []).map((row) => ({
      householdId: String(row.household_id),
      profileId: String(row.profile_id),
    })),
    households: (small.households ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name),
    })),
    invitations: (small.household_invitations ?? []).map((row) => ({
      householdId: String(row.household_id),
      email: String(row.email),
    })),
  });
}

/**
 * Deletes what `confirmed` named: the chats this person began in the households she leaves, the
 * households only she is in, and at last the account with her own rows and memberships in one
 * transaction (private.delete_account, which refuses while one of the others is left). A failure
 * keeps the account; the next try goes on with the rest (AC-014). When the newest state differs
 * from what was confirmed, nothing is deleted (AC-006).
 *
 * The tabs of a browser share the session, and every request takes the token of the moment: before
 * each one it must still be the session this began with, and `stillHer` the person (AC-023).
 */
export async function deleteAccountOnServer(
  userId: Id,
  confirmed: AccountDeletionPlan,
  stillHer: () => Promise<boolean>,
): Promise<void> {
  const session = deviceSession();
  const sameSession = async () =>
    session !== undefined && (await stillHer()) && deviceSession() === session;
  const before = async () => {
    if (!(await sameSession())) throw new SessionChangedError();
  };

  if (isNetworkOffline()) throw unanswered === userId ? new Error(UNKNOWN) : new OfflineError();
  await before();
  if (!(await pullQuietly())) throw new Error(unanswered === userId ? UNKNOWN : NEEDS_NETWORK);
  unanswered = undefined;
  const plan = currentAccountDeletionPlan(userId);
  await before();
  if (!sameAccountDeletionPlan(plan, confirmed)) {
    throw new Error(
      'Inzwischen hat sich etwas geändert. Bitte lies noch einmal, was gelöscht wird.',
    );
  }
  try {
    for (const household of plan.leave) {
      const chats = peekState()?.households[household.id]?.aiChats ?? [];
      for (const chat of chats) {
        if (chat.createdBy === userId) await deleteAgentChats(household.id, chat.id, before);
      }
    }
    for (const household of plan.remove) await deleteHouseholdOnServer(household.id, before);
    await before();
    await onlineCall((transport) => transport.deleteAccount(userId)).catch((error: unknown) => {
      if (isTransient(error)) unanswered = userId;
      throw error;
    });
  } catch (error) {
    if (!(await sameSession())) throw new SessionChangedError();
    // The window shows what is left; a lost answer shows here that the account is gone (AC-016).
    if (await pullQuietly()) unanswered = undefined;
    if (unanswered === userId) throw new Error(UNKNOWN);
    if (error instanceof OfflineError) throw new Error(NEEDS_NETWORK);
    throw error instanceof TransportError ? deletionFailure(error, NOT_DONE) : error;
  }
}
