import {
  ChoreBookedMeanwhileError,
  completeChore,
  deleteChore,
  postponeChore,
  skipChore,
  snapshot,
  updateChore,
  useChoreEvents,
  useCurrentMember,
  useMembers,
  useMembersById,
  useToday,
} from '@housekeeping/api';
import {
  bookedMeanwhile,
  bookedMeanwhileText,
  choreCalendarEvent,
  choreDraftChanged,
  choreDraftErrors,
  choreDraftFrom,
  choreDueOn,
  choreFieldsOf,
  choreIsPaused,
  choreNextDate,
  choreNextLabel,
  choreNoticeLabel,
  choreReasons,
  postponedNotice,
  postponeOptions,
  seasonLabel,
  withTime,
  type Chore,
  type ChoreDraftErrors,
  type ChoreEvent,
  type Id,
  type ISODate,
  type PostponeOption,
} from '@housekeeping/core';
import {
  announce,
  Avatar,
  Button,
  Icon,
  IconButton,
  Menu,
  Notice,
  Row,
  Sheet,
  Stack,
  Surface,
  Text,
  toast,
  type LeaveDetail,
  type SheetAction,
  Unfold,
  useListDetailClose,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { homePageUrl } from '@/features/sport/sport-links';
import { IS_SPORT } from '@/lib/app-variant';
import { openOtherApp } from '@/lib/open-link';
import { AddToCalendar, appLink } from '@/features/calendar/add-to-calendar';
import {
  ChangeProposalNotice,
  PROPOSAL_TITLE,
  type ChangeProposal,
} from '@/features/shell/change-proposal';
import { confirmFirst, discardFirst } from '@/features/shell/confirm-dialog';
import { undoAction, useOnlineOnly } from '@/features/shell/offline';
import { PlanDateCalendar } from '@/lib/plan-date-calendar';
import { afterWindowClosed, originFor } from '@/lib/url-state';

import { ChoreFormFields, useChoreDraft, useChoreTime } from './chore-form';
import { choreFacts, dayWithDate, eventIcon, eventKindLabel } from './chore-labels';
import { useChoreAway } from './use-chore-away';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';

const RECENT_ENTRIES = 3;

type PostponeChoice = PostponeOption['key'] | 'pick';

type SheetActions = { primary: SheetAction; cancel?: SheetAction };

interface ChoreDetailProps {
  chore: Chore;
  onClose: () => void;
  /** „Alle Einträge ›“: the history filtered by this chore (spec 0026, AC-025). */
  onShowEntries: () => void;
  /**
   * Spec 0128, REQ-003: a change the AI Agent proposes – the window opens at once with the form
   * (decision 6), filled from `row` (the stored chore with the proposed values); "Speichern" saves
   * as always and closes the window, ✕ and "Abbrechen" save nothing.
   */
  proposal?: ChangeProposal & { row: Chore };
  /**
   * Spec 0213, REQ-002 (Z14-01): what the form has not saved, or undefined; told on every change,
   * so the page can name it when somebody else deletes the chore.
   */
  onUnsaved?: (unsaved: { title: string } | undefined) => void;
}

interface DetailOptions {
  /** The right column of „Alle“: a booking keeps it open with the new state (spec 0213, REQ-006). */
  stayOpen?: boolean;
}

/** The ids of a chore's entries, as a window knows them (spec 0211, REQ-001). */
function entryIdsOf(events: readonly ChoreEvent[], choreId: Id): Id[] {
  return events.filter((event) => event.choreId === choreId).map((event) => event.id);
}

/** The entries of one chore, newest day first, the later booking first on the same day. */
function recentEntries(events: ChoreEvent[], chore: Chore): ChoreEvent[] {
  return events
    .filter((event) => event.choreId === chore.id)
    .sort(
      (a, b) =>
        b.doneOn.localeCompare(a.doneOn) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''),
    )
    .slice(0, RECENT_ENTRIES);
}

function EntryLine(props: { event: ChoreEvent; today: ISODate; prefix?: string; testID?: string }) {
  const membersById = useMembersById();
  const member = membersById[props.event.doneBy];
  const day = dayWithDate(props.event.doneOn, props.today);
  return (
    <View
      testID={props.testID}
      accessibilityLabel={`${props.prefix ? `${props.prefix} ` : ''}${day} ${eventKindLabel(props.event)}${member ? ` von ${member.name}` : ''}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
    >
      <Icon name={eventIcon(props.event)} size={16} color="muted" />
      <Text variant="small" color="muted">
        {props.prefix ? `${props.prefix} ` : ''}
        {day}
        {props.event.kind === 'skipped' ? ' · übersprungen' : ''}
      </Text>
      {member ? <Avatar name={member.name} color={member.color} size="xs" /> : null}
    </View>
  );
}

/**
 * An opened chore (REQ-009): what it is, when it is due next (after trips, spec 0026), the last
 * entries and the actions Erledigt, „Später ▾“, Überspringen, „Bearbeiten ›“, „Alle Einträge ›“
 * and „Löschen“; actions that do not fit the rhythm are left out (spec 0026, REQ-004).
 * „Bearbeiten“ switches the same window to the form, so its size stays (AC-050). Shared by the
 * sheet (phones, „Anstehend“) and the right column of „Alle“ on wide screens (AC-047).
 */
function useChoreDetail(
  props: ChoreDetailProps,
  options: DetailOptions = {},
): {
  title: string;
  body: ReactNode;
  footer?: ReactNode;
  actions?: SheetActions;
  /** 1 while the form shows (spec 0090, REQ-008). */
  step: number;
  /** ✕, Escape or a tap beside the window: asks first while the form has changes. */
  close: () => void;
  /** Spec 0220, REQ-007 (C15-05): leaving for another chore asks the same. */
  leave: LeaveDetail;
} {
  const { chore, proposal } = props;
  const shown = proposal?.row ?? chore;
  const router = useRouter();
  const members = useMembers();
  const away = useChoreAway();
  const [picking, setPicking] = useState(false);
  const me = useCurrentMember();
  const today = useToday();
  const events = useChoreEvents();
  const online = useOnlineOnly();
  const [editing, setEditing] = useState(proposal !== undefined);
  const opened = () => choreDraftFrom(shown, today, me.id);
  const [draft, update, reset] = useChoreDraft(opened);
  const [errors, setErrors] = useState<ChoreDraftErrors>({});
  const time = useChoreTime(
    shown.dueTime,
    shown.remindAtDueTime !== false,
    shown.noticeDaysBefore ?? 0,
  );
  const recent = useMemo(() => recentEntries(events, chore), [events, chore]);
  const membersById = useMembersById();
  // Spec 0211, REQ-001 (Z13-01): the entries known when the window opened. An entry booked by
  // somebody else since then is said here, and the actions book nothing on it.
  const [seen, setSeen] = useState(() => ({
    choreId: chore.id,
    ids: entryIdsOf(events, chore.id),
  }));
  const seenEntryIds = seen.choreId === chore.id ? seen.ids : entryIdsOf(events, chore.id);
  const meanwhile = bookedMeanwhile(events, chore.id, seenEntryIds);
  const asNeeded = chore.recurrence.type === 'asNeeded';

  // Spec 0080, REQ-003: from the reason to the trip; "Zurück" leads here again.
  const openTrip = (tripId: Id) => {
    const von = originFor('verwalten');
    props.onClose();
    // Spec 0158, REQ-002: „Reisen“ is a page of Zuhause.
    if (IS_SPORT) {
      openOtherApp(homePageUrl('/reisen', { reise: tripId }));
      return;
    }
    afterWindowClosed(() =>
      router.navigate({ pathname: '/reisen', params: { reise: tripId, ...(von ? { von } : {}) } }),
    );
  };

  // Spec 0213, REQ-003 (Y14-06): an entry somebody else booked meanwhile is read out as it comes.
  const meanwhileText = meanwhile
    ? bookedMeanwhileText(meanwhile, membersById[meanwhile.doneBy]?.name ?? 'Jemand')
    : undefined;
  useEffect(() => {
    if (meanwhileText) announce(meanwhileText);
  }, [meanwhileText]);

  const withUndo = (action: () => Id | null | void, message: string) => {
    const restore = snapshot();
    let booked: Id | null | void;
    try {
      booked = action();
    } catch (error) {
      if (!(error instanceof ChoreBookedMeanwhileError)) throw error;
      // The window stays with the new state; the next tap is meant for it (AC-002, AC-003).
      toast.show({ message: error.message });
      setSeen({ choreId: chore.id, ids: entryIdsOf(events, chore.id) });
      return;
    }
    toast.show({ message, actionLabel: 'Rückgängig', onAction: undoAction(restore) });
    if (!options.stayOpen) {
      props.onClose();
      return;
    }
    // The own entry is no news to this view: it shows the new state, not „Gerade erledigt“.
    setSeen({ choreId: chore.id, ids: [...seenEntryIds, ...(booked ? [booked] : [])] });
  };

  // Spec 0174, REQ-001 (F6-04): a changed form asks before „Abbrechen“, ✕ or a drag drop it.
  const timeOpened = {
    value: shown.dueTime,
    remind: shown.remindAtDueTime !== false,
    notice: shown.noticeDaysBefore ?? 0,
  };
  const edited =
    editing &&
    (choreDraftChanged(draft, opened()) ||
      time.value !== timeOpened.value ||
      time.remind !== timeOpened.remind ||
      time.notice !== timeOpened.notice);
  const unsavedTitle = edited ? draft.title : undefined;
  const { onUnsaved } = props;
  useEffect(() => {
    onUnsaved?.(unsavedTitle === undefined ? undefined : { title: unsavedTitle });
  }, [onUnsaved, unsavedTitle]);
  const stopEditing = () =>
    discardFirst(edited, proposal ? props.onClose : () => setEditing(false));
  const close = () => discardFirst(edited, props.onClose);

  const startEditing = () => {
    reset();
    time.reset();
    setErrors({});
    setEditing(true);
  };

  const save = () => {
    const found = choreDraftErrors(draft);
    setErrors(found);
    if (found.title || found.weekdays) return;
    try {
      // No time removes it (✕, AC-025). Untouched parts keep what the window opened with: an
      // agent's proposal its proposed row, so „Speichern“ saves the proposal (spec 0214, K14-02).
      updateChore(chore.id, {
        ...choreFieldsOf(draft, members, shown),
        dueTime: time.value ?? null,
        remindAtDueTime: time.remind,
        noticeDaysBefore: time.notice,
      });
    } catch (error) {
      setErrors({ title: errorMessage(error, FAILED_MESSAGE) });
      return;
    }
    if (proposal) {
      proposal.onSaved();
      props.onClose();
      return;
    }
    setEditing(false);
  };

  if (editing) {
    return {
      step: 1,
      close,
      leave: (then) => discardFirst(edited, then),
      title: proposal ? PROPOSAL_TITLE : 'Aufgabe bearbeiten',
      body: (
        <Stack gap={16}>
          {proposal ? <ChangeProposalNotice proposal={proposal} testID="chore-proposal" /> : null}
          <ChoreFormFields
            draft={draft}
            update={update}
            errors={errors}
            onClearError={(field) => setErrors((current) => ({ ...current, [field]: undefined }))}
            onSubmit={save}
            today={today}
            members={members}
            time={time}
            offlineHint={online.hint}
          />
        </Stack>
      ),
      footer: online.hint ? (
        <Text variant="small" color="warn">
          {online.hint}
        </Text>
      ) : undefined,
      actions: {
        primary: {
          label: 'Speichern',
          icon: 'check',
          onPress: save,
          disabled: online.disabled,
          hint: online.hint,
          testID: 'chore-save',
        },
        cancel: {
          label: 'Abbrechen',
          // The proposal has no detail view behind it: "Abbrechen" closes the window.
          onPress: stopEditing,
          testID: 'chore-edit-cancel',
        },
      },
    };
  }

  const lastDone = recent.find((event) => event.kind === 'done');
  const extra = [chore.room, seasonLabel(chore.activeMonths)].filter(Boolean).join(' · ');
  const next = choreNextDate(chore, today, away);
  const reasons = choreReasons(chore, today, away);
  // The trip's line below says why (review 03.12., finding 22).
  const afterTrip = next?.afterTrip && !reasons.some((reason) => reason.key === 'trip');
  // Spec 0187, REQ-009 (B10-13): overdue, "Fällig seit gestern (Mo 21.12.)".
  const nextLabel = choreNextLabel(chore, today, away, afterTrip === true);
  const nextText = asNeeded
    ? 'Ohne Termin – bei Bedarf'
    : nextLabel
      ? withTime(nextLabel, chore.dueTime)
      : 'Noch kein Termin';
  // „Zuletzt erledigt“ from the form has no entry, so no avatar (spec 0026, AC-004).
  const lastEntry = lastDone && lastDone.doneOn === chore.lastDoneOn ? lastDone : undefined;
  // Spec 0211, REQ-004 (D13-05): outside its season nothing to move, skip or put in a calendar.
  const paused = choreIsPaused(chore, today);
  const canSkip = !asNeeded && !paused && chore.recurrence.type !== 'once';
  const postpone = (day: ISODate) => {
    setPicking(false);
    withUndo(
      () => postponeChore(chore.id, day, { seenEntryIds }),
      postponedNotice(chore, day, today, away),
    );
  };
  const postponeChoices = postponeOptions(chore, today, away);
  // Spec 0059: the Termin after trips, for "In meinen Kalender"; none for "Flexibel" (only "etwa").
  const due = chore.recurrence.type === 'flexible' || paused ? undefined : choreDueOn(chore, away);
  const notice = choreNoticeLabel(chore.noticeDaysBefore);

  return {
    step: 0,
    close: props.onClose,
    leave: (then) => then(),
    title: chore.title,
    body: (
      <Stack gap={16}>
        <Stack gap={4}>
          <Text testID="chore-facts">{choreFacts(chore, today, away, events)}</Text>
          {extra ? (
            <Text variant="small" color="muted" testID="chore-extra">
              {extra}
            </Text>
          ) : null}
        </Stack>
        <Stack gap={6}>
          <Text variant="smallStrong" testID="chore-next">
            {nextText}
          </Text>
          {reasons.map(({ key, text, tripId }) => (
            <Row key={key} wrap gap={8} align="center">
              <Text
                variant="small"
                color="muted"
                style={{ flexShrink: 1 }}
                testID={`chore-reason-${key}`}
              >
                {text}
              </Text>
              {tripId ? (
                <Button
                  label="Zur Reise ›"
                  variant="link"
                  onPress={() => openTrip(tripId)}
                  testID={`chore-reason-${key}-trip`}
                />
              ) : null}
            </Row>
          ))}
          {notice ? (
            <Text variant="small" color="muted" testID="chore-notice-line">
              {notice}
            </Text>
          ) : null}
          {lastEntry ? (
            <EntryLine event={lastEntry} today={today} prefix="Zuletzt" testID="chore-last" />
          ) : (
            <Text variant="small" color="muted" testID="chore-last">
              {chore.lastDoneOn
                ? `Zuletzt ${dayWithDate(chore.lastDoneOn, today)}`
                : 'Noch nie erledigt'}
            </Text>
          )}
          {recent
            .filter((event) => event !== lastEntry)
            .map((event) => (
              <EntryLine
                key={event.id}
                event={event}
                today={today}
                testID={`chore-entry-${event.id}`}
              />
            ))}
        </Stack>
        {meanwhile && meanwhileText ? (
          <Notice
            icon={meanwhile.kind === 'skipped' ? 'arrow-right' : 'check'}
            text={meanwhileText}
            testID="chore-meanwhile"
          />
        ) : null}
        {online.hint ? <Notice icon="wifi-off" text={online.hint} /> : null}
        <Row wrap gap={8}>
          <Button
            label="Erledigt"
            icon="check"
            // Spec 0196, AC-022: done today already, it is no longer the main action.
            // Spec 0211, AC-013: paused, it stays a side action.
            variant={chore.lastDoneOn === today || paused ? 'secondary' : undefined}
            disabled={online.disabled}
            hint={online.hint}
            onPress={() =>
              withUndo(() => completeChore(chore.id, { seenEntryIds }), `„${chore.title}“ erledigt`)
            }
            testID="chore-done"
          />
          {asNeeded || paused ? null : online.disabled ? (
            <Button
              label="Später"
              icon="alarm-clock"
              variant="secondary"
              disabled
              hint={online.hint}
              testID="chore-postpone"
            />
          ) : (
            <Menu<PostponeChoice>
              label="Später"
              icon="alarm-clock"
              tall
              accessibilityLabel="Später: auf welchen Tag?"
              options={[
                ...postponeChoices.map((option) => ({ value: option.key, label: option.label })),
                { value: 'pick' as const, label: 'Datum …' },
              ]}
              onChange={(choice) => {
                if (choice === 'pick') {
                  setPicking(true);
                  return;
                }
                const option = postponeChoices.find((entry) => entry.key === choice);
                if (option) postpone(option.date);
              }}
              testID="chore-postpone"
            />
          )}
          {canSkip ? (
            <Button
              label="Überspringen"
              icon="arrow-right"
              variant="ghost"
              disabled={online.disabled}
              hint={online.hint ?? 'Wird als übersprungen verbucht, nicht als erledigt'}
              onPress={() => withUndo(() => skipChore(chore.id, { seenEntryIds }), 'Übersprungen')}
              testID="chore-skip"
            />
          ) : null}
        </Row>
        <Unfold open={!!(picking && !online.disabled)}>
          <PlanDateCalendar
            month={next && next.date > today ? next.date : today}
            today={today}
            isDisabled={(date) => date < today}
            onSelect={postpone}
            testID="chore-postpone-calendar"
          />
        </Unfold>
        {due ? (
          <AddToCalendar
            event={choreCalendarEvent({
              chore,
              due,
              link: appLink({ screen: 'chore', choreId: chore.id }),
            })}
            testID="chore-calendar"
          />
        ) : null}
        {/* Together at the end of the window, "Löschen" last (review 03.12., finding 40). */}
        <Row wrap gap={20}>
          <Button
            label="Bearbeiten ›"
            variant="link"
            disabled={online.disabled}
            hint={online.hint}
            onPress={startEditing}
            testID="chore-edit"
          />
          <Button
            label="Alle Einträge ›"
            variant="link"
            onPress={props.onShowEntries}
            testID="chore-entries"
          />
          <Button
            label="Löschen"
            icon="trash"
            variant="link"
            quiet
            disabled={online.disabled}
            hint={online.hint ?? 'Der Verlauf bleibt'}
            onPress={() =>
              confirmFirst({
                title: `„${chore.title}“ löschen?`,
                message: 'Der Verlauf bleibt.',
                confirmLabel: 'Löschen',
                onConfirm: () => {
                  deleteChore(chore.id);
                  props.onClose();
                  toast.show({ message: `„${chore.title}“ gelöscht` });
                },
                testID: 'confirm-delete-chore',
              })
            }
            testID="chore-delete"
          />
        </Row>
      </Stack>
    ),
  };
}

/** The opened chore as a window (phones, and „Anstehend“ on wide screens). */
export function ChoreSheet(
  props: ChoreDetailProps & {
    /** Hidden while a page opened from it is on top (spec 0114, REQ-007; spec 0106, REQ-002). */
    suspended?: boolean;
  },
) {
  const detail = useChoreDetail(props);
  return (
    <Sheet
      visible
      suspended={props.suspended}
      onClose={detail.close}
      title={detail.title}
      footer={detail.footer}
      actions={detail.actions}
      step={detail.step}
      testID="chore-sheet"
      size="m"
    >
      {detail.body}
    </Sheet>
  );
}

/** The opened chore in the right column of „Alle“ on wide screens (AC-047). */
export function ChorePanel(props: ChoreDetailProps) {
  const detail = useChoreDetail(props, { stayOpen: true });
  // Spec 0220, REQ-007 (C15-05): ✕, Escape, Back and another chore ask while the form has changes.
  const closeRef = useListDetailClose(detail.close, detail.leave);
  return (
    <Surface testID="chore-panel" padding={20} style={{ gap: 18 }}>
      <Row gap={12}>
        <Text variant="heading" heading style={{ flex: 1, minWidth: 0 }} testID="chore-panel-title">
          {detail.title}
        </Text>
        <IconButton
          ref={closeRef}
          icon="x"
          label="Schließen"
          onPress={detail.close}
          testID="chore-panel-close"
        />
      </Row>
      {detail.body}
      {detail.actions ? (
        <Stack gap={6}>
          {detail.footer}
          <PanelActions actions={detail.actions} />
        </Stack>
      ) : (
        detail.footer
      )}
    </Surface>
  );
}

/** The panel has no window header, so its actions sit at the bottom side by side. */
function PanelActions(props: { actions: SheetActions }) {
  const { primary, cancel } = props.actions;
  return (
    <Row gap={8}>
      {cancel ? (
        <View style={{ flex: 1 }}>
          <Button
            label={cancel.label}
            variant="secondary"
            full
            onPress={cancel.onPress}
            disabled={cancel.disabled}
            hint={cancel.hint}
            icon={cancel.icon}
            testID={cancel.testID}
          />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Button
          label={primary.label}
          full
          onPress={primary.onPress}
          disabled={primary.disabled}
          hint={primary.hint}
          icon={primary.icon}
          testID={primary.testID}
        />
      </View>
    </Row>
  );
}
