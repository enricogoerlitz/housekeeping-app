import {
  commitHeld,
  removeTrip,
  resetPackingList,
  snapshot,
  updateTrip,
  useMembers,
  usePackingList,
  useToday,
  useTrips,
  type TripChanges,
} from '@housekeeping/api';
import {
  packingProgress,
  packingSections,
  startsInLabel,
  stripeOf,
  tripDeleteDialog,
  tripHeader,
  tripKindLabel,
  tripNoOneHint,
  tripCalendarEvent,
  tripPreview,
  validateTripDraft,
  type Id,
  type Trip,
} from '@housekeeping/core';
import {
  AvatarStack,
  Badge,
  Button,
  EmptyState,
  Menu,
  ProgressBar,
  revealInScrollParent,
  Row,
  Sheet,
  Stack,
  Text,
  toast,
  useBreakpoint,
} from '@housekeeping/ui';
import { useLayoutEffect, useRef, useState } from 'react';
import { Platform, View, type HostInstance } from 'react-native';

import { AddToCalendar, appLink } from '@/features/calendar/add-to-calendar';
import { FAILED } from '@/features/packing/packing-labels';
import { TripAddBagSheet } from '@/features/packing/trip-add-bag-sheet';
import {
  ChangeProposalNotice,
  PROPOSAL_TITLE,
  type ChangeProposal,
} from '@/features/shell/change-proposal';
import { confirmFirst, ConfirmDialog, discardFirst } from '@/features/shell/confirm-dialog';
import { TripSection } from '@/features/packing/trip-section';
import { useHeldSave } from '@/features/shell/held-save';
import { undoAction, useOnlineOnly } from '@/features/shell/offline';
import { useAddressedId } from '@/lib/addressed';
import { usePageParams } from '@/lib/url-state';

import { TripRatings } from './trip-ratings';
import { TripFields, type TripFieldValues } from './trip-sheet';
import { useMovedChoresText } from './use-moved-chores';

type TripAction = 'reset' | 'delete';

/** The pages the trip window opens over (spec 0019 appendix, "Reise-Fenster"). */
export type TripWindowPage = 'uebersicht' | 'kalender' | 'reisen' | 'reisetaschen';

/**
 * The open trip window in the address (`?reise=<id>`, spec 0022, REQ-002; spec 0019, REQ-018):
 * every page that shows trips opens it over itself; a reload opens it again. Only a uuid is taken.
 * Opening adds a history entry, so Back closes it like every window (spec 0019, REQ-013).
 */
export function useTripWindow(page: TripWindowPage): {
  tripId: Id | undefined;
  open: (id: Id) => void;
  close: () => void;
} {
  const address = usePageParams(page);
  return {
    tripId: address.params.reise,
    open: (id) => address.open({ reise: id }),
    close: () => address.close({ reise: undefined }),
  };
}

/**
 * Renders the trip window of the address over the current page; `atPackingList` opens it scrolled
 * to its Packliste ("Kommende Packlisten", spec 0171, REQ-011, BL-14).
 */
export function TripWindowHost(props: { page: TripWindowPage; atPackingList?: boolean }) {
  const { tripId, close } = useTripWindow(props.page);
  // Spec 0191, REQ-006 (Z11-07): a trip of another own household switches there first, as an
  // entry of the calendar does (spec 0019, REQ-017).
  const found = useAddressedId('trips', tripId);
  if (found === 'switching') return null;
  return tripId ? (
    <TripWindow key={tripId} tripId={tripId} onClose={close} atPackingList={props.atPackingList} />
  ) : null;
}

function fieldsOf(trip: Trip): TripFieldValues {
  return {
    who: trip.members.map((member) => member.memberId),
    range: { from: trip.from, to: trip.to, editing: null },
    note: trip.note ?? '',
    draft: trip.draft === true,
    kind: trip.kind ?? 'trip',
  };
}

function sameWho(a: readonly Id[], b: readonly Id[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

/** Only the fields that differ from where editing began (AC-014). */
function changesOf(base: TripFieldValues, draft: TripFieldValues): TripChanges {
  const changes: TripChanges = {};
  if (!sameWho(base.who, draft.who)) changes.memberIds = draft.who;
  if (base.range.from !== draft.range.from) changes.from = draft.range.from;
  if (base.range.to !== draft.range.to) changes.to = draft.range.to;
  if (base.note.trim() !== draft.note.trim()) changes.note = draft.note.trim();
  if (base.draft !== draft.draft) changes.draft = draft.draft;
  if (base.kind !== draft.kind) changes.kind = draft.kind;
  return changes;
}

/**
 * The trip window (spec 0022, REQ-001 to REQ-005): head with the title (note, else "unterwegs"),
 * "beginnt in 12 Tagen" and ⋯ ("Für die Rückreise zurücksetzen", "Reise löschen"); Wer?, Von,
 * Bis, Notiz and "Entwurf" (spec 0030, REQ-004) changed in place with "Speichern" only while
 * something changed (the window stays open); then progress and the packing list, the bags as columns on wide screens. Offline the
 * fields are greyed out and packing goes on (ADR-0013).
 */
export function TripWindow(props: {
  tripId: Id;
  onClose: () => void;
  /**
   * Spec 0128, REQ-003: a change the AI Agent proposes – the fields start from `row` (the stored
   * trip with the proposed values), "Speichern" saves only what differs from the stored trip and
   * closes the window; closing without it writes nothing.
   */
  proposal?: ChangeProposal & { row: Trip };
  /** Opens scrolled so the Packliste stands on top (spec 0171, REQ-011). */
  atPackingList?: boolean;
}) {
  const { proposal } = props;
  const packingList = useRef<HostInstance>(null);
  const atPackingList = props.atPackingList === true;
  useLayoutEffect(() => {
    if (!atPackingList || Platform.OS !== 'web') return undefined;
    // Spec 0187, REQ-007 (B10-06): before the first frame is drawn, so the form's top never shows
    // for a frame; again after the window laid out its content, before it finished sliding in.
    revealInScrollParent(packingList.current, { align: 'start' });
    let second: number | undefined;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() =>
        revealInScrollParent(packingList.current, { align: 'start' }),
      );
    });
    return () => {
      cancelAnimationFrame(first);
      if (second !== undefined) cancelAnimationFrame(second);
    };
  }, [atPackingList]);
  const trips = useTrips();
  const members = useMembers();
  const today = useToday();
  const online = useOnlineOnly();
  const { isWide } = useBreakpoint();
  const { listBags, items } = usePackingList(props.tripId);
  const trip = trips.find((candidate) => candidate.id === props.tripId);
  const [base, setBase] = useState<TripFieldValues | undefined>(() =>
    proposal && trip ? fieldsOf(trip) : undefined,
  );
  const [draft, setDraft] = useState<TripFieldValues | undefined>(() =>
    proposal && trip ? fieldsOf(proposal.row) : undefined,
  );
  const [dialog, setDialog] = useState<TripAction>();
  const [adding, setAdding] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const movedText = useMovedChoresText();
  // Spec 0209, REQ-003 (O13-03): "Speichern" waits for the server; a lost connection keeps the
  // typed fields with "Nicht gespeichert – keine Verbindung." and "Erneut versuchen", as in
  // "Posten bearbeiten" (spec 0192, REQ-005).
  const held = useHeldSave();
  const [saveError, setSaveError] = useState<string | undefined>();

  if (leaving) return null;
  if (!trip) {
    // Deleted on another device (AC-004): unsaved fields are dropped without an error.
    return (
      <Sheet visible size="s" title="Urlaub & Reisen" onClose={props.onClose} testID="trip-window">
        <EmptyState
          icon="calendar-off"
          title="Diesen Eintrag gibt es nicht mehr"
          text="Vielleicht hat ihn jemand gelöscht."
          testID="trip-not-found"
        >
          <Button label="Schließen" onPress={props.onClose} testID="trip-not-found-close" />
        </EmptyState>
      </Sheet>
    );
  }

  const stripe = stripeOf(trip, members);
  const head = tripHeader(stripe, members);
  const people = members.filter((member) => head.memberIds.includes(member.id));
  const progress = packingProgress(items);
  const deleteMessage = tripDeleteDialog(trip.id, listBags, items);
  const values = draft ?? fieldsOf(trip);
  // Spec 0080, REQ-004: "Urlaub" shows no packing list; what is stored comes back with "Reise".
  const packs = values.kind === 'trip';
  const kindLabel = tripKindLabel(trip.kind);
  const changes = base && draft ? changesOf(base, draft) : {};
  const dirty = Object.keys(changes).length > 0;
  // While "Speichern" shows, duration and "je Tag" quantities follow the period set (AC-068).
  const preview = tripPreview(trip, dirty ? values.range : undefined, items);
  const sections = packingSections(listBags, preview.items, trip.id);
  const problems = validateTripDraft({
    memberIds: values.who,
    from: values.range.from,
    to: values.range.to,
  });

  const edit = (next: TripFieldValues) => {
    if (!base) setBase(fieldsOf(trip));
    setDraft(next);
    setSaveError(undefined);
    held.clearNotSaved();
  };

  // Spec 0174, REQ-002 (F6-06): the question of every window; "Weiter bearbeiten" gives the field
  // back.
  const close = () => discardFirst(dirty, props.onClose, 'trip-discard-dialog');

  const save = async () => {
    if (online.disabled || !dirty || problems.noOne || problems.toBeforeFrom || held.saving) return;
    setSaveError(undefined);
    const result = await held.run(() => commitHeld(() => updateTrip(trip.id, changes)), head.title);
    if (!result.ok) {
      if (held.isOpen()) setSaveError(result.message);
      return;
    }
    // Spec 0030, AC-014, AC-015: confirming makes the trip count, without a further question. Spec
    // 0080, Risiken: chores that move with it are named.
    const moved = movedText(trip, {
      ...trip,
      from: values.range.from,
      to: values.range.to,
      members: values.who.map((memberId) => ({ id: memberId, memberId })),
      draft: values.draft,
      kind: values.kind,
    });
    // Spec 0172, REQ-001: only what moves elsewhere is said, not the saving itself.
    if (moved) toast.show({ message: moved });
    if (proposal) {
      proposal.onSaved();
      setLeaving(true);
      props.onClose();
      return;
    }
    setBase(undefined);
    setDraft(undefined);
  };

  const removeNow = () => {
    // Spec 0218, REQ-002 (L15-02): "Rückgängig" brings trip, people and packing list back.
    const restore = snapshot();
    try {
      removeTrip(trip.id);
    } catch {
      toast.show({ message: FAILED });
      return;
    }
    setLeaving(true);
    props.onClose();
    toast.show({
      message: deleteMessage ? `${kindLabel} und Packliste gelöscht` : `${kindLabel} gelöscht`,
      actionLabel: 'Rückgängig',
      onAction: undoAction(restore),
    });
  };
  const remove = () => {
    if (online.disabled) return;
    // With a packing list the dialog asks first (AC-016), without one the plain question (spec
    // 0036, Entscheidung 1; before "Rückgängig", AC-017).
    if (deleteMessage && dialog !== 'delete') setDialog('delete');
    else if (deleteMessage) removeNow();
    else {
      confirmFirst({
        title: `${kindLabel} löschen?`,
        confirmLabel: 'Löschen',
        onConfirm: removeNow,
        testID: 'confirm-delete-trip',
      });
    }
  };

  const reset = () => {
    setDialog(undefined);
    try {
      resetPackingList(trip.id);
    } catch {
      toast.show({ message: FAILED });
    }
  };

  const addButton = (
    <Button
      label="Reisetasche hinzufügen"
      icon="plus"
      variant={sections.length === 0 ? 'primary' : 'ghost'}
      disabled={online.disabled}
      hint={online.hint}
      onPress={() => setAdding(true)}
      testID={`trip-add-bag-open-${trip.id}`}
    />
  );

  return (
    <Sheet
      visible
      size="l"
      title={proposal ? PROPOSAL_TITLE : head.title}
      onClose={close}
      testID="trip-window"
      header={
        <Row gap={8} align="center" style={{ justifyContent: 'space-between' }}>
          <Row gap={8} align="center" wrap>
            <AvatarStack members={people} size="s" />
            {trip.draft ? <Badge label="Entwurf" icon="pencil" testID="trip-draft-badge" /> : null}
            <Text variant="smallStrong" testID="trip-starts">
              {startsInLabel(trip.from, trip.to, today)}
            </Text>
          </Row>
          <Menu<TripAction>
            trigger="icon"
            icon="ellipsis"
            label="Mehr"
            accessibilityLabel="Mehr zum Eintrag"
            options={[
              ...(packs
                ? [
                    {
                      value: 'reset' as const,
                      label: 'Für die Rückreise zurücksetzen',
                      disabled: progress.packed === 0,
                      hint: progress.packed === 0 ? 'Noch nichts gepackt' : undefined,
                    },
                  ]
                : []),
              {
                value: 'delete',
                label: `${kindLabel} löschen`,
                disabled: online.disabled,
                hint: online.hint,
              },
            ]}
            onChange={(action) => (action === 'reset' ? setDialog('reset') : remove())}
            testID="trip-more"
          />
        </Row>
      }
      actions={
        dirty
          ? {
              primary: {
                label: held.notSaved ? 'Erneut versuchen' : 'Speichern',
                icon: 'check',
                onPress: () => void save(),
                disabled: online.disabled || problems.noOne || held.saving,
                hint: online.hint ?? (problems.noOne ? tripNoOneHint(values.kind) : undefined),
                testID: 'trip-save',
              },
            }
          : undefined
      }
    >
      <Stack gap={24}>
        {proposal ? <ChangeProposalNotice proposal={proposal} testID="trip-proposal" /> : null}
        <Stack gap={6}>
          {saveError ? (
            <Text variant="small" color="warn" testID="trip-save-error">
              {saveError}
            </Text>
          ) : null}
          <TripFields
            value={values}
            onChange={edit}
            disabled={online.disabled}
            // One sentence, not two (spec 0202, REQ-007): the failed save says it already.
            hint={saveError ? undefined : online.hint}
            effectNote={values.kind !== fieldsOf(trip).kind}
          />
          <Text color="muted" testID="trip-subtitle">
            {preview.duration}
          </Text>
        </Stack>

        {/* Spec 0099, REQ-001: the stars and comments of the people on it. */}
        <TripRatings trip={trip} />

        <AddToCalendar
          event={tripCalendarEvent({
            trip,
            title: head.title,
            link: appLink({ screen: 'trip', tripId: trip.id }),
          })}
          testID="trip-calendar"
        />

        {packs && sections.length > 0 ? (
          <View ref={packingList} style={{ gap: 8 }}>
            <Text variant="bodyStrong" testID="trip-progress">
              {`Packliste · ${progress.label}`}
            </Text>
            {/* The bar grows along a row; in a column it would have no height. */}
            <Row>
              <ProgressBar
                value={progress.total === 0 ? 0 : progress.packed / progress.total}
                label={progress.label}
                testID="trip-progress-bar"
              />
            </Row>
          </View>
        ) : null}

        {packs ? (
          <View testID={`trip-list-${trip.id}`}>
            {sections.length === 0 ? (
              <EmptyState
                icon="luggage"
                title="Noch keine Packliste"
                text="Hänge eine Reisetasche an, dann entsteht die Packliste."
                testID={`trip-empty-${trip.id}`}
              >
                {addButton}
              </EmptyState>
            ) : (
              <>
                <View
                  style={
                    isWide
                      ? {
                          flexDirection: 'row',
                          flexWrap: 'wrap',
                          alignItems: 'flex-start',
                          gap: 32,
                        }
                      : undefined
                  }
                >
                  {sections.map((section) => (
                    <View
                      key={section.listBag.id}
                      style={isWide ? { flexGrow: 1, flexBasis: 240, maxWidth: 420 } : undefined}
                    >
                      <TripSection section={section} />
                    </View>
                  ))}
                </View>
                <View style={{ alignItems: 'flex-start' }}>{addButton}</View>
              </>
            )}
          </View>
        ) : null}
      </Stack>

      {adding ? <TripAddBagSheet tripId={trip.id} onClose={() => setAdding(false)} /> : null}
      {dialog === 'reset' ? (
        <ConfirmDialog
          title={`Alle ${progress.packed} Haken entfernen?`}
          message="Alle Packstücke stehen danach wieder offen in ihren Taschen."
          confirmLabel="Zurücksetzen"
          needsNetwork={false}
          onConfirm={reset}
          onCancel={() => setDialog(undefined)}
          testID="trip-reset-dialog"
        />
      ) : null}
      {dialog === 'delete' && deleteMessage ? (
        <ConfirmDialog
          title={`${kindLabel} löschen?`}
          message={deleteMessage}
          confirmLabel="Löschen"
          needsNetwork
          onConfirm={remove}
          onCancel={() => setDialog(undefined)}
          testID="trip-delete-dialog"
        />
      ) : null}
    </Sheet>
  );
}
