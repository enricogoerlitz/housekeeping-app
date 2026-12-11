// Invitations (spec 0003, REQ-003) read from the small tables of the local cache. The household,
// invitation and membership commands live in commands-household.ts.
import {
  householdOwnerId,
  isSportColor,
  sportColorsOf,
  type Id,
  type SmallRow,
  type SportColor,
} from '@housekeeping/core';
import { useSyncExternalStore } from 'react';

import { readSmallTables, subscribeSmall } from './backend';
import { useAppSelector } from './store';

export { readSmallTables };

/** The open invitation of an address to a household (glossary: Einladung). */
export interface Invitation {
  id: Id;
  householdId: Id;
  householdName: string;
  email: string;
  invitedBy?: Id;
  createdAt: string;
}

type Small = ReturnType<typeof readSmallTables>;
const NONE: Invitation[] = [];

function toInvitation(row: SmallRow, households: readonly SmallRow[]): Invitation {
  const household = households.find((candidate) => candidate.id === row.household_id);
  return {
    id: String(row.id),
    householdId: String(row.household_id),
    householdName: typeof household?.name === 'string' ? household.name : '',
    email: String(row.email),
    invitedBy: typeof row.invited_by === 'string' ? row.invited_by : undefined,
    createdAt: String(row.created_at),
  };
}

// Every invitation is open: accepting, declining and withdrawing delete it (spec 0027, Decision 1).
function openInvitations(small: Small): readonly SmallRow[] {
  return small.household_invitations ?? [];
}

/** Open invitations of a household (shown as „Eingeladen“, AC-008). */
export function invitationsOfHousehold(small: Small, householdId: Id): Invitation[] {
  const households = small.households ?? [];
  return openInvitations(small)
    .filter((row) => row.household_id === householdId)
    .map((row) => toInvitation(row, households));
}

/** Open invitations to my address for households I am not a member of yet. */
export function invitationsForMe(small: Small, userId: Id): Invitation[] {
  const me = (small.profiles ?? []).find((row) => row.id === userId);
  const email = typeof me?.email === 'string' ? me.email.toLowerCase() : undefined;
  if (!email) return NONE;
  const memberOf = new Set(
    (small.household_members ?? [])
      .filter((row) => row.profile_id === userId)
      .map((row) => String(row.household_id)),
  );
  const households = small.households ?? [];
  return openInvitations(small)
    .filter((row) => row.email === email && !memberOf.has(String(row.household_id)))
    .map((row) => toInvitation(row, households));
}

/**
 * The owner of a household (spec 0042, REQ-005): who joined first by household_members.created_at
 * of the cache. Only shown; private.household_owner on the server decides.
 */
export function ownerOfHousehold(small: Small, householdId: Id): Id | undefined {
  return householdOwnerId(
    (small.household_members ?? [])
      .filter((row) => row.household_id === householdId)
      .map((row) => ({
        profileId: String(row.profile_id),
        joinedAt: String(row.created_at ?? ''),
      })),
  );
}

/** Derived lists are cached per small-tables object, so hooks return stable references. */
function memo(
  derive: (small: Small, id: Id) => Invitation[],
): (small: Small, id: Id) => Invitation[] {
  const cache = new WeakMap<Small, Map<Id, Invitation[]>>();
  return (small, id) => {
    let perId = cache.get(small);
    if (!perId) {
      perId = new Map();
      cache.set(small, perId);
    }
    let result = perId.get(id);
    if (!result) {
      result = derive(small, id);
      if (result.length === 0) result = NONE;
      perId.set(id, result);
    }
    return result;
  };
}

const memoOfHousehold = memo(invitationsOfHousehold);
const memoForMe = memo(invitationsForMe);

function useSmall(): Small {
  return useSyncExternalStore(subscribeSmall, readSmallTables, readSmallTables);
}

/** Open invitations of the active household. */
export function useHouseholdInvitations(): Invitation[] {
  const small = useSmall();
  const householdId = useAppSelector((state) => state.activeHouseholdId);
  return memoOfHousehold(small, householdId);
}

/** Open invitations to me (household settings and the screen without a household). */
export function useMyInvitations(): Invitation[] {
  const small = useSmall();
  const userId = useAppSelector((state) => state.currentMemberId);
  return memoForMe(small, userId);
}

/** The owner of the active household; undefined while its memberships are not loaded. */
export function useHouseholdOwnerId(): Id | undefined {
  const small = useSmall();
  const householdId = useAppSelector((state) => state.activeHouseholdId);
  return ownerOfHousehold(small, householdId);
}

/** The memberships of a household in the order they joined (as for the owner, spec 0042). */
function membersInJoinOrder(small: Small, householdId: Id): SmallRow[] {
  return (small.household_members ?? [])
    .filter((row) => row.household_id === householdId)
    .sort(
      (a, b) =>
        String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')) ||
        String(a.profile_id).localeCompare(String(b.profile_id)),
    );
}

/**
 * Every member's Personenfarbe in Sport (spec 0130, REQ-007): the own choice from
 * household_members.sport_color, otherwise the next free colour in join order.
 */
export function sportColorsOfHousehold(small: Small, householdId: Id): Record<Id, SportColor> {
  return sportColorsOf(
    membersInJoinOrder(small, householdId).map((row) => ({
      id: String(row.profile_id),
      sportColor: isSportColor(row.sport_color) ? row.sport_color : undefined,
    })),
  );
}

/** The colour a member chose herself in a household; undefined = "Standard" (AC-027). */
export function ownSportColor(small: Small, householdId: Id, userId: Id): SportColor | undefined {
  const row = (small.household_members ?? []).find(
    (member) => member.household_id === householdId && member.profile_id === userId,
  );
  return isSportColor(row?.sport_color) ? row.sport_color : undefined;
}

const sportColorsCache = new WeakMap<Small, Map<Id, Record<Id, SportColor>>>();

/** The Personenfarben of the active household, stable per small-tables object. */
export function useSportColors(): Record<Id, SportColor> {
  const small = useSmall();
  const householdId = useAppSelector((state) => state.activeHouseholdId);
  let perHousehold = sportColorsCache.get(small);
  if (!perHousehold) {
    perHousehold = new Map();
    sportColorsCache.set(small, perHousehold);
  }
  let colors = perHousehold.get(householdId);
  if (!colors) {
    colors = sportColorsOfHousehold(small, householdId);
    perHousehold.set(householdId, colors);
  }
  return colors;
}

/** The signed-in member's own choice in the active household; undefined = "Standard". */
export function useOwnSportColor(): SportColor | undefined {
  const small = useSmall();
  const householdId = useAppSelector((state) => state.activeHouseholdId);
  const userId = useAppSelector((state) => state.currentMemberId);
  return ownSportColor(small, householdId, userId);
}
