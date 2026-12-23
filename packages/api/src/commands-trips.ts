import {
  canRateTrip,
  checkComment,
  isHalfStar,
  VISIT_COMMENT_MAX,
  withTripRating,
  packingSaveProblem,
  planPackingList,
  recalcPerDay,
  tripDays,
  validateTripDraft,
  type Id,
  type ISODate,
  type Trip,
  type TripKind,
} from '@housekeeping/core';

import { insertRow, restorePackingListOps } from './commands-packing';
import { INVALID_STARS } from './commands-restaurants';
import { tripToRows } from './db/mapping';
import { commit, getData, getState, newId, updateData } from './store';

// Trips (spec 0022, REQ-003 to REQ-005, REQ-015): one trip with its people and one packing list.
// Every command is one change (ADR-0011), sent as one apply_changes call.

function validate(input: { memberIds: readonly Id[]; from: ISODate; to: ISODate }): void {
  const problems = validateTripDraft(input);
  if (problems.noOne) throw new Error('Wähle, wer unterwegs ist.');
  if (problems.toBeforeFrom) throw new Error('„Bis“ liegt vor „Von“.');
}

function cleanNote(note: string | undefined): string | undefined {
  return note?.trim() || undefined;
}

/**
 * "Reise eintragen" (AC-008, AC-009): the trip, every chosen person and a packing list of the
 * chosen Reisetaschen ("je Tag" with the trip's days) in one change. `draft`: saved as "Entwurf"
 * (spec 0030, REQ-004). `kind` 'holiday': "Urlaub", without a packing list (spec 0080). Returns
 * the trip's id.
 */
export function createTrip(input: {
  memberIds: Id[];
  from: ISODate;
  to: ISODate;
  note?: string;
  bagIds?: Id[];
  draft?: boolean;
  kind?: TripKind;
}): Id {
  validate(input);
  const data = getData();
  const memberIds = [...new Set(input.memberIds)];
  const trip: Trip = {
    id: newId(),
    from: input.from,
    to: input.to,
    note: cleanNote(input.note),
    members: memberIds.map((memberId) => ({ id: newId(), memberId })),
    ...(input.draft ? { draft: true } : {}),
    ...(input.kind === 'holiday' ? { kind: 'holiday' as const } : {}),
  };
  const packing = planPackingList({
    trip,
    bagIds: input.kind === 'holiday' ? [] : (input.bagIds ?? []),
    bags: data.packingBags,
    bagItems: data.packingBagItems,
    newId,
  });
  const tooMany = packingSaveProblem(
    1 + trip.members.length + packing.listBags.length + packing.items.length,
  );
  if (tooMany) throw new Error(tooMany);
  commit({ path: 'diff' }, () =>
    updateData((current) => ({
      ...current,
      trips: [...current.trips, trip],
      packingListBags: [...current.packingListBags, ...packing.listBags],
      packingItems: [...current.packingItems, ...packing.items],
    })),
  );
  return trip.id;
}

export interface TripChanges {
  memberIds?: Id[];
  from?: ISODate;
  to?: ISODate;
  note?: string;
  /** "Entwurf" on or off (spec 0030, REQ-004). */
  draft?: boolean;
  /** "Reise" or "Urlaub"; the packing list stays stored either way (spec 0080, REQ-004). */
  kind?: TripKind;
}

/**
 * Saves the changed fields of a trip (AC-011, AC-012, AC-014): only what is given is written, so
 * a field somebody else changed meanwhile stays. People keep their rows; the packing list stays
 * with the trip whoever is on it. A changed period shows the open "je Tag" Packstücke
 * recalculated at once (the server computes the same).
 */
export function updateTrip(tripId: Id, changes: TripChanges): void {
  const data = getData();
  const trip = data.trips.find((candidate) => candidate.id === tripId);
  if (!trip) throw new Error('Diesen Eintrag gibt es nicht mehr.');
  const memberIds = changes.memberIds ? [...new Set(changes.memberIds)] : undefined;
  const next: Trip = {
    ...trip,
    from: changes.from ?? trip.from,
    to: changes.to ?? trip.to,
    note: changes.note === undefined ? trip.note : cleanNote(changes.note),
    draft: changes.draft ?? trip.draft,
    kind: changes.kind ?? trip.kind,
    members: memberIds
      ? memberIds.map(
          (memberId) =>
            trip.members.find((member) => member.memberId === memberId) ?? {
              id: newId(),
              memberId,
            },
        )
      : trip.members,
  };
  validate({ memberIds: next.members.map((member) => member.memberId), ...next });
  const removed = trip.members.filter((member) => !next.members.includes(member)).length;
  const periodChanged = next.from !== trip.from || next.to !== trip.to;
  const listBagIds = new Set(
    data.packingListBags.filter((bag) => bag.tripId === tripId).map((bag) => bag.id),
  );
  const days = tripDays(next.from, next.to);
  commit({ path: 'diff', maxDeletes: { trip_members: removed } }, () =>
    updateData((current) => ({
      ...current,
      trips: current.trips.map((candidate) => (candidate.id === tripId ? next : candidate)),
      packingItems: periodChanged
        ? current.packingItems.map((item) =>
            listBagIds.has(item.listBagId) ? (recalcPerDay([item], days)[0] ?? item) : item,
          )
        : current.packingItems,
    })),
  );
}

/**
 * "Reise löschen" (AC-016, AC-017): the trip with its people and packing list, shown gone at
 * once, sent as the delete of the trip only (cascade). "Rückgängig" brings everything back in one
 * call: the packed state through restore_packing_items, the stars and comments of everybody by the
 * server itself, which kept them (trips_keep_ratings, spec 0225, REQ-002).
 */
export function removeTrip(tripId: Id): void {
  const data = getData();
  const trip = data.trips.find((candidate) => candidate.id === tripId);
  if (!trip) throw new Error('Diesen Eintrag gibt es nicht mehr.');
  const listBags = data.packingListBags.filter((bag) => bag.tripId === tripId);
  const listBagIds = new Set(listBags.map((bag) => bag.id));
  const items = data.packingItems.filter((item) => listBagIds.has(item.listBagId));
  commit(
    {
      path: 'rpc',
      send: (transport, { householdId }) =>
        transport.applyChanges(householdId, [{ kind: 'delete', table: 'trips', id: tripId }]),
      inverse: (transport, { householdId }) => {
        const rows = tripToRows(householdId, trip);
        return transport.applyChanges(householdId, [
          { kind: 'insert', table: 'trips', row: insertRow(rows.trip) },
          ...rows.members.map((row) => ({
            kind: 'insert' as const,
            table: 'trip_members',
            row: insertRow(row),
          })),
          ...restorePackingListOps(householdId, listBags, items),
        ]);
      },
    },
    () =>
      updateData((current) => ({
        ...current,
        trips: current.trips.filter((candidate) => candidate.id !== tripId),
        packingListBags: current.packingListBags.filter((bag) => !listBagIds.has(bag.id)),
        packingItems: current.packingItems.filter((item) => !listBagIds.has(item.listBagId)),
      })),
  );
}

/**
 * Rates a trip for the signed-in member (spec 0099, REQ-001): stars with a comment (undefined keeps
 * hers, '' removes it), or null to take both back. Throws before sending: stars outside the half
 * steps, a trip she cannot rate (not on it, a draft, before its last day), a comment too long and
 * OfflineError. Returns "Rückgängig": the stars and comment of before.
 */
export function rateTrip(tripId: Id, stars: number | null, comment?: string): () => void {
  const { currentMemberId: me, today } = getState();
  const trip = getData().trips.find((candidate) => candidate.id === tripId);
  if (!trip) throw new Error('Diesen Eintrag gibt es nicht mehr.');
  let text: string | null = trip.comments?.[me] ?? null;
  if (stars !== null) {
    if (!isHalfStar(stars)) throw new Error(INVALID_STARS);
    if (!canRateTrip(trip, me, today)) throw new Error('Das kannst du nicht bewerten.');
    if (comment !== undefined) {
      const check = checkComment(comment, VISIT_COMMENT_MAX);
      if (!check.ok) throw new Error(check.error);
      text = check.value ?? null;
    }
  }
  const previous = { stars: trip.ratings?.[me] ?? null, comment: trip.comments?.[me] ?? null };
  commit(
    {
      path: 'rpc',
      send: (transport) => transport.setTripRating(tripId, stars, stars === null ? null : text),
      inverse: (transport) => transport.setTripRating(tripId, previous.stars, previous.comment),
    },
    () =>
      updateData((data) => ({
        ...data,
        trips: data.trips.map((candidate) =>
          candidate.id === tripId ? withTripRating(candidate, me, stars, text) : candidate,
        ),
      })),
  );
  return () => {
    if (!getData().trips.some((candidate) => candidate.id === tripId)) return;
    rateTrip(tripId, previous.stars, previous.comment ?? '');
  };
}
