import {
  useChoreEvents,
  useChores,
  useCurrentMemberId,
  useMembers,
  useMembersById,
} from '@housekeeping/api';
import {
  choreDueLabel,
  choreDueState,
  choreMemberIds,
  choreReasons,
  choresOfDay,
  choreTurnLabel,
  doneByLabel,
  dueLoadLabel,
  flexibleProgress,
  recurrenceLabel,
  withTime,
  type Chore,
  householdItemTitle,
  type HouseholdRowItem,
  type Id,
  type ISODate,
} from '@housekeeping/core';
import {
  AvatarStack,
  Button,
  CheckRow,
  DueBar,
  Icon,
  List,
  ListRow,
  openKeyboardNow,
  RowTransition,
  Section,
  Text,
  useTheme,
} from '@housekeeping/ui';
import { useIsFocused } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useChoreCheckWindow } from '@/features/chores/chore-check-list';
import { flexibleBarLabel } from '@/features/chores/chore-row';
import { useShowChoreEntries } from '@/features/chores/chore-history-screen';
import { ChoreSheet } from '@/features/chores/chore-sheet';
import { DoneEntrySheet } from '@/features/chores/done-entry-sheet';
import { DoneSheet } from '@/features/chores/done-sheet';
import { TurnAvatars } from '@/features/chores/turn-avatars';
import { useChoreAway } from '@/features/chores/use-chore-away';
import { useOnlineOnly } from '@/features/shell/offline';
import { usePageParams } from '@/lib/url-state';

/**
 * "Zu tun" of the shown day (spec 0011, REQ-005, AC-032): today the due chores (core dueChores)
 * with the one chore check window of the Haushalt — a tap strikes through, a second takes it
 * back, 2 s after the last tap the checked ones are booked and leave; leaving the page books at
 * once (AC-028 to AC-031); what was done today stands at the end with ✓ and can be taken back
 * (spec 0035, AC-002). Later days show the planned dates, each can be
 * checked with the same window as in the calendar and booked as done today (spec 0031, review
 * loop, R-01); past days show what was done, only to look at. "Was anderes erledigt?" only today.
 * Next to the title the points of today (spec 0026, REQ-010); during a trip of the whole household
 * the sentence of REQ-013. A tap on a row beside its circle opens the chore's window over the
 * overview (spec 0095, REQ-002).
 */
export function TodayChores(props: { shown: ISODate; today: ISODate; title: string }) {
  const chores = useChores();
  const events = useChoreEvents();
  const away = useChoreAway();
  const day = choresOfDay({
    chores,
    events,
    members: [...away.members],
    trips: [...away.trips],
    shown: props.shown,
    today: props.today,
  });

  return (
    <Section
      title={props.title}
      testID="today-chores"
      meta={day.kind === 'due' ? dueLoadLabel(chores, props.today, away) : undefined}
    >
      {day.kind === 'due' ? (
        <DueChores chores={day.chores} done={day.items} today={props.today} />
      ) : day.kind === 'away' ? (
        <>
          <Text color="muted" testID="today-chores-away">
            {day.notice}
          </Text>
          {props.shown === props.today ? <DoneLink /> : null}
        </>
      ) : day.kind === 'planned' ? (
        <PlannedChores items={day.items} chores={chores} />
      ) : (
        <ChoresToLookAt items={day.items} kind={day.kind} />
      )}
    </Section>
  );
}

/** Why a chore stands on this day (spec 0080, REQ-003). */
function Reasons(props: { texts: string[] }) {
  if (props.texts.length === 0) return null;
  return (
    <Text variant="caption" color="muted">
      {props.texts.join('\n')}
    </Text>
  );
}

/** "Was anderes erledigt?" under "Zu tun" today, also during a trip (AC-049). */
function DoneLink() {
  const online = useOnlineOnly();
  // "Was hast du erledigt?" stands in the address, `/?fenster=erledigt` (spec 0019).
  const address = usePageParams('uebersicht');
  const sheetOpen = address.params.fenster === 'erledigt';
  const setSheetOpen = (open: boolean) =>
    open ? address.open({ fenster: 'erledigt' }) : address.close({ fenster: undefined });
  return (
    <>
      <View style={{ marginTop: 8 }}>
        <Button
          label="Was anderes erledigt?"
          icon="plus"
          variant="link"
          disabled={online.disabled}
          hint={online.hint}
          onPress={() => {
            // The window starts with its search field (iPhone: the keyboard with the tap).
            openKeyboardNow();
            setSheetOpen(true);
          }}
          testID="today-spontaneous"
        />
      </View>
      <DoneSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} />
    </>
  );
}

function DueChores(props: { chores: Chore[]; done: HouseholdRowItem[]; today: ISODate }) {
  const away = useChoreAway();
  const events = useChoreEvents();
  const members = away.members;
  const online = useOnlineOnly();
  const check = useChoreCheckWindow(props.chores);
  const [opened, setOpened] = useState<Id | undefined>();

  const rows = check.rows;

  return (
    <>
      {rows.length === 0 && props.done.length === 0 ? (
        <Text color="muted" testID="today-chores-empty">
          Heute ist nichts fällig.
        </Text>
      ) : (
        <List>
          {rows.map((chore) => {
            const checked = check.isChecked(chore);
            const flexible = chore.recurrence.type === 'flexible';
            const progress = flexibleProgress(chore, props.today);
            // Each line says the new day itself (review 03.12., findings 4 and 22).
            const reasons = choreReasons(chore, props.today, away).map((reason) => reason.line);
            const overdue = choreDueState(chore, props.today, away) === 'overdue';
            const assignees = choreMemberIds(chore, props.today, away).flatMap((id) =>
              members.filter((member) => member.id === id),
            );
            const rhythm = recurrenceLabel(chore.recurrence);
            const dueText =
              reasons.length > 0 && !overdue ? undefined : choreDueLabel(chore, props.today, away);
            return (
              <RowTransition key={chore.id}>
                <CheckRow
                  testID={`today-chore-${chore.id}`}
                  title={withTime(chore.title, chore.dueTime)}
                  // Spec 0194, REQ-007 (Y11-08): as on „Haushalt“, the tick says what it does.
                  checkLabel={`${chore.title} erledigt`}
                  checked={checked}
                  disabled={online.disabled}
                  onToggle={() => check.toggle(chore)}
                  onPress={() => setOpened(chore.id)}
                  // Spec 0213, REQ-008 (Y14-01): read like the row in „Haushalt“, with whose turn
                  // it is: „Bad, wöchentlich Mi, heute, dran: Enrico (1 von 2), Details“.
                  accessibilityLabel={[
                    withTime(chore.title, chore.dueTime),
                    rhythm,
                    flexible ? undefined : dueText,
                    ...reasons,
                    flexible ? flexibleBarLabel(progress) : undefined,
                    assignees.length > 0
                      ? choreTurnLabel(chore, props.today, away, events)
                      : undefined,
                    'Details',
                  ]
                    .filter(Boolean)
                    .join(', ')}
                  subtitle={
                    flexible ? (
                      <View>
                        <Text variant="small" color="muted">
                          {rhythm}
                        </Text>
                        <DueBar value={progress} label={flexibleBarLabel(progress)} />
                        <Reasons texts={reasons} />
                      </View>
                    ) : (
                      <View>
                        <Text variant="small" color="muted">
                          {[rhythm, dueText].filter(Boolean).join(' · ')}
                        </Text>
                        <Reasons texts={reasons} />
                      </View>
                    )
                  }
                  trailing={
                    assignees.length > 0 ? (
                      <TurnAvatars
                        chore={chore}
                        today={props.today}
                        away={away}
                        members={assignees}
                        testID={`today-chore-${chore.id}-turn`}
                      />
                    ) : undefined
                  }
                />
              </RowTransition>
            );
          })}
          {/* What was done today stands at the end with ✓, to take it back (spec 0035, AC-002). */}
          {props.done.map((item) => (
            <ChoreToLookAt key={item.key} item={item} />
          ))}
        </List>
      )}
      <DoneLink />
      <OpenedChore choreId={opened} onClose={() => setOpened(undefined)} />
    </>
  );
}

/**
 * The window of a chore tapped under "Zu tun", over the overview like the bell's (spec 0095,
 * REQ-002): the overview stays on its day.
 */
function OpenedChore(props: { choreId: Id | undefined; onClose: () => void }) {
  const chores = useChores();
  const showEntries = useShowChoreEntries();
  // Spec 0114, REQ-007 (V-09): „Alle Einträge ›“ opens the chore's history as a page over the
  // overview; the window stays open under it and stands again on "‹ Übersicht".
  const focused = useIsFocused();
  const chore = chores.find((one) => one.id === props.choreId);
  if (!chore) return null;
  return (
    <ChoreSheet
      key={chore.id}
      chore={chore}
      onClose={props.onClose}
      onShowEntries={() => showEntries(chore.id)}
      suspended={!focused}
    />
  );
}

/**
 * A later day: the planned chores can be checked as in the calendar's household row (spec 0021,
 * REQ-016); 2 s after the last tap they are booked as done today. What cannot be checked (done or
 * no longer a chore) stands as on a past day.
 */
function PlannedChores(props: { items: HouseholdRowItem[]; chores: Chore[] }) {
  const membersById = useMembersById();
  const online = useOnlineOnly();
  const choreOf = (item: HouseholdRowItem) =>
    item.status === 'done' ? undefined : props.chores.find((chore) => chore.id === item.choreId);
  const open = props.items.filter((item) => choreOf(item) !== undefined);
  const rest = props.items.filter((item) => choreOf(item) === undefined);
  const itemOf = new Map(open.map((item) => [item.choreId ?? '', item]));
  const check = useChoreCheckWindow(open.flatMap((item) => choreOf(item) ?? []));
  const [opened, setOpened] = useState<Id | undefined>();
  if (props.items.length === 0) return <ChoresToLookAt items={[]} kind="planned" />;
  return (
    <>
      <List>
        {check.rows.map((chore) => {
          const item = itemOf.get(chore.id);
          if (!item) return null;
          const people = item.memberIds.flatMap((id) => membersById[id] ?? []);
          return (
            <RowTransition key={item.key}>
              <CheckRow
                testID={`today-chore-${item.key}`}
                title={householdItemTitle(item)}
                checkLabel={`${householdItemTitle(item)} erledigt`}
                checked={check.isChecked(chore)}
                disabled={online.disabled}
                onToggle={() => check.toggle(chore)}
                onPress={() => setOpened(chore.id)}
                subtitle={item.reasons ? <Reasons texts={item.reasons} /> : undefined}
                trailing={people.length > 0 ? <AvatarStack members={people} /> : undefined}
              />
            </RowTransition>
          );
        })}
      </List>
      {rest.length > 0 ? <ChoresToLookAt items={rest} kind="planned" /> : null}
      <OpenedChore choreId={opened} onClose={() => setOpened(undefined)} />
    </>
  );
}

/** A past day: "✓ Fenster Wohnzimmer (N)" done, a tap offers to take it back (spec 0035). */
function ChoresToLookAt(props: { items: HouseholdRowItem[]; kind: 'planned' | 'done' }) {
  if (props.items.length === 0) {
    return (
      <Text color="muted" testID="today-chores-empty">
        {props.kind === 'done' ? 'An diesem Tag wurde nichts erledigt.' : 'Nichts geplant.'}
      </Text>
    );
  }
  return (
    <List>
      {props.items.map((item) => (
        <ChoreToLookAt key={item.key} item={item} />
      ))}
    </List>
  );
}

/**
 * One chore that cannot be checked: ✓ done or ○ planned. A done one opens „Zurücknehmen“ or
 * „Im Verlauf öffnen“ (spec 0035, REQ-001).
 */
function ChoreToLookAt(props: { item: HouseholdRowItem }) {
  const { item } = props;
  const membersById = useMembersById();
  const members = useMembers();
  const me = useCurrentMemberId();
  const [doneOpen, setDoneOpen] = useState(false);
  const people = item.memberIds.flatMap((id) => membersById[id] ?? []);
  const title = householdItemTitle(item);
  // Spec 0191, AC-027: done by someone else says who.
  const doneBy = item.status === 'done' ? doneByLabel(item.memberIds[0], me, members) : undefined;
  const eventId = item.eventId;
  return (
    <>
      <ListRow
        testID={`today-chore-${item.key}`}
        accessibilityLabel={`${item.status === 'done' ? 'Erledigt' : 'Geplant'}: ${title}`}
        leading={
          <View style={{ width: 24, alignItems: 'center' }}>
            {item.status === 'done' ? <Icon name="check" size={18} color="muted" /> : <Ring />}
          </View>
        }
        title={title}
        subtitle={
          doneBy ? (
            <Text variant="small" color="muted" testID={`today-chore-${item.key}-by`}>
              {doneBy}
            </Text>
          ) : undefined
        }
        trailing={people.length > 0 ? <AvatarStack members={people} /> : undefined}
        onPress={eventId === undefined ? undefined : () => setDoneOpen(true)}
      />
      {doneOpen && eventId !== undefined ? (
        <DoneEntrySheet eventId={eventId} onClose={() => setDoneOpen(false)} />
      ) : null}
    </>
  );
}

/** An empty ring for a chore that is planned, not done (as in the calendar's household row). */
function Ring() {
  const theme = useTheme();
  return (
    <View
      style={{
        width: 16,
        height: 16,
        borderRadius: 8,
        borderWidth: 1.5,
        borderColor: theme.colors.checkLine,
      }}
    />
  );
}
