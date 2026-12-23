// Spec 0222 "Konto löschen": what goes and in which order. The sign-out after it is auth.ts.
import {
  accountDeletionPlan,
  sameAccountDeletionPlan,
  type AccountDeletionPlan,
  type Id,
} from '@housekeeping/core';

import { isNetworkOffline, onlineCall, pullQuietly, readSmallTables } from './backend';
import { deleteAgentChats, deleteHouseholdOnServer, deletionFailure } from './commands-household';
import { OfflineError, peekState } from './store';
import { TransportError } from './transport';

const NOT_DONE = 'Dein Konto ist noch da.';
const NEEDS_NETWORK = `${NOT_DONE} Bitte mit Netz noch einmal löschen.`;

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
 */
export async function deleteAccountOnServer(
  userId: Id,
  confirmed: AccountDeletionPlan,
): Promise<void> {
  if (isNetworkOffline()) throw new OfflineError();
  if (!(await pullQuietly())) throw new Error(NEEDS_NETWORK);
  const plan = currentAccountDeletionPlan(userId);
  if (!sameAccountDeletionPlan(plan, confirmed)) {
    throw new Error(
      'Inzwischen hat sich etwas geändert. Bitte lies noch einmal, was gelöscht wird.',
    );
  }
  try {
    for (const household of plan.leave) {
      const chats = peekState()?.households[household.id]?.aiChats ?? [];
      for (const chat of chats) {
        if (chat.createdBy === userId) await deleteAgentChats(household.id, chat.id);
      }
    }
    for (const household of plan.remove) await deleteHouseholdOnServer(household.id);
    await onlineCall((transport) => transport.deleteAccount());
  } catch (error) {
    // The window shows what is left; a lost answer shows here that the account is gone (AC-016).
    await pullQuietly();
    if (error instanceof OfflineError) throw new Error(NEEDS_NETWORK);
    throw error instanceof TransportError ? deletionFailure(error, NOT_DONE) : error;
  }
}
