import { createChore, useChoreEvents, useChores, useMembers, useToday } from '@housekeeping/api';
import {
  choreBucket,
  choreGoneMessage,
  choreShownOn,
  dueChores,
  dueLoadLabel,
  householdAwayNotice,
  isoWeekday,
  type Chore,
  type ChoreAway,
  type ChoreBucket,
  type Id,
} from '@housekeeping/core';
import {
  Button,
  CreateButton,
  EmptyState,
  InfiniteList,
  List,
  ListDetail,
  RowTransition,
  Screen,
  ScreenHeader,
  Section,
  Stack,
  Text,
  ViewTabs,
  tabSwipe,
  toast,
  focusPageHeading,
  useBreakpoint,
  useListDetailGuard,
  openKeyboardNow,
} from '@housekeeping/ui';
import { useCallback, useMemo, useRef, useState, type ReactElement } from 'react';
import { View } from 'react-native';

import { StartPageActions } from '@/features/shell/profile-button';
import { useOnlineOnly } from '@/features/shell/offline';
import { useAddressedId, useHandedHousehold, useMissingObject } from '@/lib/addressed';
import { PagePreview, usePageParams } from '@/lib/url-state';

import { useChoreCheckWindow } from './chore-check-list';
import { ChoreHistory } from './chore-history';
import { ChoreRow } from './chore-row';
import { ChorePanel, ChoreSheet } from './chore-sheet';
import { DoneSheet } from './done-sheet';
import { HistoryEventPanel, HistoryEventSheet } from './history-event-sheet';
import { NewChoreSheet } from './new-chore-sheet';
import { useChoreAway } from './use-chore-away';

type Tab = 'upcoming' | 'all' | 'history';

const TAB_OPTIONS: { value: Tab; label: string }[] = [
  { value: 'upcoming', label: 'Anstehend' },
  { value: 'all', label: 'Alle' },
  { value: 'history', label: 'Verlauf' },
];

const TAB_OF_VIEW = { anstehend: 'upcoming', alle: 'all', verlauf: 'history' } as const;
const VIEW_OF_TAB = { upcoming: 'anstehend', all: 'alle', history: 'verlauf' } as const;
type UpcomingBucket = Extract<
  ChoreBucket,
  'today' | 'overdue' | 'flexible' | 'thisWeek' | 'noDate'
>;

const SECTION_TITLES: Record<UpcomingBucket, string> = {
  today: 'Heute',
  overdue: 'Noch offen',
  flexible: 'Flexibel',
  thisWeek: 'Diese Woche',
  noDate: 'Ohne Termin',
};

// Today first: what is still open follows calmly instead of leading the screen (spec 0026,
// REQ-006: one-off chores without a date after this week).
const UPCOMING_ORDER: UpcomingBucket[] = ['today', 'overdue', 'flexible', 'thisWeek', 'noDate'];

function bucketsOf(chores: Chore[], today: string, away: ChoreAway): Record<ChoreBucket, Chore[]> {
  const result: Record<ChoreBucket, Chore[]> = {
    today: [],
    overdue: [],
    flexible: [],
    thisWeek: [],
    noDate: [],
    later: [],
    paused: [],
    asNeeded: [],
  };
  for (const chore of chores) result[choreBucket(chore, today, away)].push(chore);
  // Today and "Noch offen" in the order of "Zu tun" (core dueChores).
  const order = new Map(dueChores(chores, today, away).map((chore, index) => [chore.id, index]));
  const byDue = (a: Chore, b: Chore) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);
  result.today.sort(byDue);
  result.overdue.sort(byDue);
  result.thisWeek.sort(
    (a, b) =>
      choreShownOn(a, today, away).localeCompare(choreShownOn(b, today, away)) ||
      a.title.localeCompare(b.title, 'de'),
  );
  result.noDate.sort((a, b) => a.title.localeCompare(b.title, 'de'));
  return result;
}

/**
 * „Haushalt“ (REQ-008 to REQ-010): view tabs Anstehend · Alle · Verlauf with one content width
 * (AC-046); on wide screens „Alle“ and „Verlauf“ are list and detail (AC-047). „Anstehend“ checks
 * chores off with the collecting window (AC-033). Reading works offline; every write needs the
 * network.
 */
export function ChoresScreen() {
  const chores = useChores();
  const events = useChoreEvents();
  const online = useOnlineOnly();
  // Spec 0197, REQ-001: beside the list only from the split width; below it a window opens.
  const { split: wide } = useBreakpoint();

  const address = usePageParams('haushalt');
  const { params } = address;
  const tab: Tab = params.ansicht ? TAB_OF_VIEW[params.ansicht] : 'upcoming';
  useHandedHousehold(params.haushalt, address.replace);

  // An id the household does not have closes with a toast (AC-052). Another own household's
  // switches.
  const openChore = chores.find((chore) => chore.id === params.aufgabe);
  const openEvent = events.find((event) => event.id === params.verlauf);
  const choreFound = useAddressedId('chores', params.aufgabe, () =>
    address.replace({ aufgabe: undefined }),
  );
  const eventFound = useAddressedId('choreEvents', params.verlauf, () =>
    address.replace({ verlauf: undefined }),
  );
  const handed = params.haushalt !== undefined;
  const split = wide && tab !== 'upcoming';
  // Spec 0220, REQ-007 (C15-05): another chore beside an edited one asks first.
  const guard = useListDetailGuard();
  // Spec 0213, REQ-002 (Z14-01): deleted on another device while open, the window closes like ✕
  // (its own history entry goes with it, so the first Back leaves the page) and says so, naming
  // what the form had not saved. Deleted from its own window, its own toast says it.
  const [lastTitle, setLastTitle] = useState<string | undefined>();
  if (openChore && openChore.title !== lastTitle) setLastTitle(openChore.title);
  const [closedHere, setClosedHere] = useState<Id | undefined>();
  const unsaved = useRef<{ title: string } | undefined>(undefined);
  const trackUnsaved = useCallback((next: { title: string } | undefined) => {
    unsaved.current = next;
  }, []);
  const clearChore = () => {
    if (split) {
      address.replace({ aufgabe: undefined });
      // The column goes; the focus stays on the page instead of falling to its end.
      setTimeout(focusPageHeading, 0);
    } else address.close({ aufgabe: undefined });
  };
  useMissingObject(
    params.aufgabe,
    choreFound !== 'missing' || handed,
    'Diese Aufgabe gibt es nicht mehr',
    clearChore,
    lastTitle && closedHere !== params.aufgabe
      ? () => choreGoneMessage(lastTitle, unsaved.current)
      : undefined,
  );
  useMissingObject(
    params.verlauf,
    eventFound !== 'missing' || handed,
    'Diesen Eintrag gibt es nicht mehr',
    () => address.replace({ verlauf: undefined }),
  );
  const creating = params.fenster === 'neu-aufgabe';
  const logging = params.fenster === 'erledigt';

  // On wide screens "Alle" and "Verlauf" select in place; elsewhere the chore opens as a window,
  // which adds a history entry (REQ-013, REQ-014).
  const select = (patch: { aufgabe?: Id; verlauf?: Id }) => {
    if (split) address.replace(patch);
    else address.open(patch);
  };
  const deselect = (patch: { aufgabe?: undefined; verlauf?: undefined }) => {
    if (split) address.replace(patch);
    else address.close(patch);
  };
  const setChoreId = (id: Id | undefined) => {
    if (id) {
      setClosedHere(undefined);
      unsaved.current = undefined;
      select({ aufgabe: id });
      return;
    }
    setClosedHere(params.aufgabe);
    deselect({ aufgabe: undefined });
  };
  const setEventId = (id: Id | undefined) =>
    id ? select({ verlauf: id }) : deselect({ verlauf: undefined });
  const setCreating = (open: boolean) =>
    open ? address.open({ fenster: 'neu-aufgabe' }) : address.close({ fenster: undefined });
  // "Neue Aufgabe": the title gets the keyboard with the tap (spec 0033, REQ-006).
  const startCreating = () => {
    openKeyboardNow();
    setCreating(true);
  };
  // "Was hast du erledigt?" starts with its search field (iPhone: the keyboard with the tap).
  const setLogging = (open: boolean) => {
    if (!open) return address.close({ fenster: undefined });
    openKeyboardNow();
    address.open({ fenster: 'erledigt' });
  };

  const changeTab = (next: Tab) =>
    address.replace({
      ansicht: VIEW_OF_TAB[next],
      aufgabe: undefined,
      verlauf: undefined,
    });
  // „Alle Einträge ›“: the history filtered by the chore, kept in the address (REQ-008, AC-025).
  const showEntries = (choreId: Id) =>
    address.replace({
      ansicht: 'verlauf',
      aufgabe: undefined,
      verlauf: undefined,
      'nur-aufgabe': choreId,
    });

  const doneLink = (
    <Button
      label="Was anderes erledigt?"
      icon="message-square-plus"
      variant="link"
      onPress={() => setLogging(true)}
      disabled={online.disabled}
      hint={online.hint}
      testID="chores-done-open"
    />
  );
  const offlineHint = online.hint ? (
    <Text variant="small" color="warn" style={{ marginBottom: 8 }} testID="chores-offline-hint">
      {online.hint}
    </Text>
  ) : null;
  const listHeader = (
    <View style={{ gap: 4, marginBottom: 8 }}>
      {offlineHint}
      {doneLink}
    </View>
  );
  const empty = <ChoresEmpty disabled={online.disabled} hint={online.hint} />;

  const fills = tab === 'upcoming' || (tab === 'all' && chores.length === 0);
  let body: ReactElement;
  // Without a chore there is none to choose beside the list.
  if (fills) {
    body =
      chores.length === 0 ? (
        <View>
          {tab === 'all' ? listHeader : offlineHint}
          {empty}
        </View>
      ) : (
        <UpcomingChores
          chores={chores}
          onOpen={setChoreId}
          header={offlineHint}
          doneLink={doneLink}
        />
      );
  } else if (tab === 'all') {
    body = (
      <ListDetail
        detailKey={openChore?.id}
        // Spec 0208, REQ-008 (D13-04): Back and Escape close it like ✕; Haushalt stays.
        onClose={() => setChoreId(undefined)}
        guard={guard}
        list={
          <AllChores
            chores={chores}
            selectedId={openChore?.id}
            onOpen={(id) => (id === openChore?.id ? undefined : guard.leave(() => setChoreId(id)))}
            header={listHeader}
            empty={empty}
          />
        }
        detail={
          openChore ? (
            <ChorePanel
              key={openChore.id}
              chore={openChore}
              onUnsaved={trackUnsaved}
              onClose={() => setChoreId(undefined)}
              onShowEntries={() => showEntries(openChore.id)}
            />
          ) : undefined
        }
        placeholder={{
          icon: 'list-checks',
          title: 'Wähl eine Aufgabe aus',
          text: 'Hier siehst du Rhythmus, Termin und Verlauf und kannst sie bearbeiten.',
        }}
        testID="chores-split"
      />
    );
  } else {
    body = (
      <ListDetail
        detailKey={openEvent?.id}
        onClose={() => setEventId(undefined)}
        list={
          <ChoreHistory
            selectedId={openEvent?.id}
            onSelect={setEventId}
            header={listHeader}
            filter={{ person: params.person, choreId: params['nur-aufgabe'] }}
            onFilter={(filter) =>
              address.replace({ person: filter.person, 'nur-aufgabe': filter.choreId })
            }
          />
        }
        detail={
          openEvent ? (
            <HistoryEventPanel
              key={openEvent.id}
              event={openEvent}
              onClose={() => setEventId(undefined)}
            />
          ) : undefined
        }
        placeholder={{
          icon: 'history',
          title: 'Wähl einen Eintrag aus',
          text: 'Hier änderst du, wer es erledigt hat, oder entfernst den Eintrag.',
        }}
        testID="history-split"
      />
    );
  }

  return (
    <Screen
      testID="chores-screen"
      tone="haushalt"
      scroll={fills}
      // „Anstehend“ keeps its place like „Alle“ (spec 0115, REQ-005).
      restoreKey={tab === 'upcoming' ? 'chores-upcoming' : undefined}
      style={fills ? undefined : { flex: 1, paddingBottom: 0 }}
      header={
        <ScreenHeader
          title="Haushalt"
          titleOneLine
          right={
            <StartPageActions>
              <CreateButton
                label="Aufgabe anlegen"
                onPress={startCreating}
                disabled={online.disabled}
                hint={online.hint}
                testID="chore-new"
              />
            </StartPageActions>
          }
        />
      }
      tabs={
        <ViewTabs<Tab>
          label="Ansicht"
          value={tab}
          onChange={changeTab}
          options={TAB_OPTIONS}
          testID="chores-tab"
        />
      }
      // On phones a sideways swipe changes the tab (spec 0029, REQ-003), with the neighbour tab
      // beside the content (spec 0034, REQ-007): the page as the tab would show it, no window.
      tabSwipe={tabSwipe(TAB_OPTIONS, tab, changeTab, (next) => (
        <PagePreview
          page="haushalt"
          params={{
            ...params,
            ansicht: VIEW_OF_TAB[next],
            aufgabe: undefined,
            verlauf: undefined,
            fenster: undefined,
            haushalt: undefined,
          }}
        >
          <ChoresScreen />
        </PagePreview>
      ))}
    >
      {body}
      {openChore && !split ? (
        <ChoreSheet
          key={openChore.id}
          chore={openChore}
          onUnsaved={trackUnsaved}
          onClose={() => setChoreId(undefined)}
          onShowEntries={() => showEntries(openChore.id)}
        />
      ) : null}
      {openEvent && !split ? (
        <HistoryEventSheet
          key={openEvent.id}
          event={openEvent}
          onClose={() => setEventId(undefined)}
        />
      ) : null}
      <NewChoreSheet visible={creating} onClose={() => setCreating(false)} />
      <DoneSheet visible={logging} onClose={() => setLogging(false)} />
    </Screen>
  );
}

/**
 * „Anstehend“: today, still open, flexible, this week's chores and one-off chores without a date,
 * checked off with one collecting window over all sections (AC-033). Later and paused ones stand
 * only under „Alle“ (spec 0026, REQ-006); „bei Bedarf“ never counts (AC-043). Above the sections
 * the points of today (REQ-010), or during a trip of the whole household the sentence of REQ-013.
 */
function UpcomingChores(props: {
  chores: Chore[];
  onOpen: (id: Id) => void;
  header: ReactElement | null;
  doneLink: ReactElement;
}) {
  const away = useChoreAway();
  const today = useToday();
  const online = useOnlineOnly();
  const { isWide } = useBreakpoint();
  const buckets = useMemo(() => bucketsOf(props.chores, today, away), [props.chores, today, away]);
  const awayNotice = householdAwayNotice(today, today, away);
  // Spec 0196, REQ-009: "3 Aufgaben · mittlerer Aufwand" instead of points.
  const points = dueLoadLabel(props.chores, today, away);
  const upcoming = useMemo(() => UPCOMING_ORDER.flatMap((bucket) => buckets[bucket]), [buckets]);
  const check = useChoreCheckWindow(upcoming);
  // The rows the window still shows; booked ones keep their section until it closes.
  const shown = new Set(check.rows.map((chore) => chore.id));
  const sections = UPCOMING_ORDER.flatMap((bucket) => {
    const list = buckets[bucket].filter((chore) => shown.has(chore.id));
    if (list.length === 0) return [];
    return [
      <Section key={bucket} title={SECTION_TITLES[bucket]} testID={`chores-${bucket}`}>
        <List>
          {list.map((chore) => (
            <RowTransition key={chore.id}>
              <ChoreRow
                chore={chore}
                today={today}
                away={away}
                // „Diese Woche“ says which day (spec 0205, REQ-016, L12-11a).
                detailed={bucket === 'thisWeek'}
                check={{
                  checked: check.isChecked(chore),
                  disabled: online.disabled,
                  onToggle: () => check.toggle(chore),
                }}
                onOpen={() => props.onOpen(chore.id)}
              />
            </RowTransition>
          ))}
        </List>
      </Section>,
    ];
  });
  const half = Math.ceil(sections.length / 2);

  return (
    <Stack gap={0}>
      {props.header}
      {awayNotice ? (
        <Text color="muted" style={{ marginBottom: 12 }} testID="chores-away">
          {awayNotice}
        </Text>
      ) : points ? (
        <Text variant="smallStrong" style={{ marginBottom: 12 }} testID="chores-points">
          {`Zu tun heute: ${points}`}
        </Text>
      ) : null}
      {sections.length === 0 ? (
        <EmptyState
          icon="party-popper"
          title="Alles erledigt"
          text="Für diese Woche steht nichts mehr an. Alles Weitere steht unter „Alle“."
          testID="chores-upcoming-empty"
        />
      ) : isWide && sections.length > 1 ? (
        <View style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}>
          <View style={{ flex: 1, minWidth: 0 }}>{sections.slice(0, half)}</View>
          <View style={{ flex: 1, minWidth: 0 }}>{sections.slice(half)}</View>
        </View>
      ) : (
        sections
      )}
      <Stack gap={4}>{props.doneLink}</Stack>
    </Stack>
  );
}

/** „Alle“: every chore by title, „bei Bedarf“ and paused ones included (AC-043). */
function AllChores(props: {
  chores: Chore[];
  selectedId?: Id;
  onOpen: (id: Id) => void;
  header: ReactElement;
  empty: ReactElement;
}) {
  const away = useChoreAway();
  const today = useToday();
  const { split } = useBreakpoint();
  const sorted = useMemo(
    () => [...props.chores].sort((a, b) => a.title.localeCompare(b.title, 'de')),
    [props.chores],
  );
  return (
    <InfiniteList
      data={sorted}
      keyExtractor={(chore) => chore.id}
      renderItem={(chore) => (
        <View style={{ marginBottom: 6 }}>
          <List>
            <ChoreRow
              chore={chore}
              today={today}
              away={away}
              detailed
              paused={choreBucket(chore, today, away) === 'paused'}
              selected={split && chore.id === props.selectedId}
              onOpen={() => props.onOpen(chore.id)}
            />
          </List>
        </View>
      )}
      restoreKey="chores-all"
      ListHeaderComponent={props.header}
      ListEmptyComponent={props.empty}
      testID="chores-all"
    />
  );
}

/** First steps for a household without chores: one tap on a template, or a chore of your own. */
function ChoresEmpty(props: { disabled: boolean; hint: string | undefined }) {
  const members = useMembers();
  const today = useToday();
  const { isPhone } = useBreakpoint();
  const weekday = isoWeekday(today);
  const templates = [
    {
      label: 'Bad putzen – wöchentlich',
      create: () =>
        createChore({
          title: 'Bad putzen',
          room: 'Bad',
          recurrence: { type: 'weekly', every: 1, weekdays: [weekday] },
          assignment: { type: 'rotating', memberIds: members.map((m) => m.id) },
          effort: 2,
        }),
    },
    {
      label: 'Bettwäsche – etwa alle 2 Wochen',
      create: () =>
        createChore({
          title: 'Bettwäsche wechseln',
          room: 'Schlafzimmer',
          recurrence: { type: 'flexible', everyDays: 14 },
          assignment: { type: 'rotating', memberIds: members.map((m) => m.id) },
          effort: 2,
        }),
    },
    {
      label: 'Müll rausbringen – wöchentlich',
      create: () =>
        createChore({
          title: 'Müll rausbringen',
          recurrence: { type: 'weekly', every: 1, weekdays: [weekday] },
          assignment: { type: 'anyone' },
          effort: 1,
        }),
    },
  ];
  return (
    <EmptyState
      icon="list-checks"
      title="Noch keine Aufgaben"
      text={`Nehmt eine Vorlage oder legt eine eigene Aufgabe an.${isPhone ? ' Die eigene legst du mit „+“ oben an.' : ''}`}
      testID="chores-empty"
    >
      {templates.map((template, index) => (
        <Button
          key={template.label}
          label={template.label}
          variant="ghost"
          size="sm"
          disabled={props.disabled}
          hint={props.hint}
          onPress={() => {
            template.create();
            toast.show({ message: 'Aufgabe angelegt' });
            // The template goes with the empty state: the page title keeps the focus (review 03.12.).
            setTimeout(focusPageHeading, 0);
          }}
          testID={`chores-template-${index}`}
        />
      ))}
    </EmptyState>
  );
}
