// Spec 0222 "Konto löschen": which households the person leaves and which go with her account, and
// the words of the question. The server decides again (private.delete_account).
import { lapsingInvitations } from './account';
import { joinNames } from './calendar';
import type { Id } from './types';

interface NamedHousehold {
  id: Id;
  name: string;
}

export interface AccountDeletionPlan {
  /** Households with other members: she leaves, what they share stays. */
  leave: NamedHousehold[];
  /** Households only she is in: deleted with everything in them. */
  remove: NamedHousehold[];
  /** Addresses whose open invitation goes with a deleted household. */
  lapsing: string[];
}

export function accountDeletionPlan(input: {
  userId: Id;
  members: readonly { householdId: Id; profileId: Id }[];
  households: readonly NamedHousehold[];
  invitations: readonly { householdId: Id; email: string }[];
}): AccountDeletionPlan {
  const own = (household: NamedHousehold) =>
    input.members.some((row) => row.householdId === household.id && row.profileId === input.userId);
  const shared = (household: NamedHousehold) =>
    input.members.some((row) => row.householdId === household.id && row.profileId !== input.userId);
  const mine = input.households
    .filter(own)
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const remove = mine.filter((household) => !shared(household));
  return {
    leave: mine.filter(shared),
    remove,
    lapsing: input.invitations
      .filter((row) => remove.some((household) => household.id === row.householdId))
      .map((row) => row.email),
  };
}

/** AC-006: whether the same households are left and deleted; a changed name changes nothing. */
export function sameAccountDeletionPlan(a: AccountDeletionPlan, b: AccountDeletionPlan): boolean {
  const ids = (households: readonly NamedHousehold[]) =>
    households
      .map((household) => household.id)
      .sort()
      .join();
  return ids(a.leave) === ids(b.leave) && ids(a.remove) === ids(b.remove);
}

const quoted = (households: readonly NamedHousehold[]) =>
  joinNames(households.map((household) => `„${household.name}“`));

/** The paragraphs of the question (AC-003, AC-005). */
export function accountDeletionPrompt(plan: AccountDeletionPlan, unsent: number): string[] {
  const paragraphs: string[] = [];
  if (plan.leave.length > 0) {
    paragraphs.push(
      `Du verlässt ${quoted(plan.leave)}. Was ihr dort teilt, bleibt für die anderen, ohne deinen Namen.`,
    );
  }
  if (plan.remove.length > 0) {
    const lapse = lapsingInvitations(plan.lapsing);
    paragraphs.push(
      `${quoted(plan.remove)} ${plan.remove.length === 1 ? 'wird' : 'werden'} ganz gelöscht, mit Rezepten, Kalender, Listen und allen Fotos: Du bist dort das einzige Mitglied.${lapse ? ` ${lapse}` : ''}`,
    );
  }
  // AC-024: only what is still hers; leaving a household kept it there without her name.
  paragraphs.push(
    plan.leave.length + plan.remove.length === 0
      ? 'Gelöscht wird dein Profil.'
      : `Gelöscht werden ${plan.remove.length > 0 ? 'auch ' : ''}dein Profil und aus ${plan.leave.length + plan.remove.length === 1 ? 'diesem Haushalt' : 'diesen Haushalten'} deine Bewertungen und Favoriten, die Chats, die du mit dem KI-Agenten begonnen hast, und in Sport deine Trainings, Körperdaten und Ziele.`,
    'Hast du früher schon einen Haushalt verlassen, bleibt dort alles von damals ohne deinen Namen stehen, auch Trainings, Körperdaten und KI-Chats.',
  );
  if (unsent > 0) {
    paragraphs.push(
      unsent === 1
        ? '1 Änderung ist noch nicht gesendet. Beim Löschen geht sie verloren.'
        : `${unsent} Änderungen sind noch nicht gesendet. Beim Löschen gehen sie verloren.`,
    );
  }
  paragraphs.push(
    'Das lässt sich nicht rückgängig machen. Zurück kommst du nur mit einer neuen Einladung.',
  );
  return paragraphs;
}

/** The word to type before "Konto löschen" (AC-004, Entscheidung 6). */
export const ACCOUNT_DELETION_WORD = 'löschen';

export function accountDeletionConfirmed(typed: string): boolean {
  return typed.trim().normalize('NFC').toLocaleLowerCase('de') === ACCOUNT_DELETION_WORD;
}
