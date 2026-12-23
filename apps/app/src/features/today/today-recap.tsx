import {
  markVisitNotDone,
  OfflineError,
  rateTrip,
  rateVisit,
  rateVisitWithComment,
  useActivitiesById,
  useCurrentMember,
  useRecipesById,
  useRestaurantsById,
  useTrips,
} from '@housekeeping/api';
import {
  addDays,
  notDoneMessage,
  RECAP_DAYS,
  recapDayLabel,
  recapEarlierLabel,
  recapEntryWindow,
  recapItems,
  recapStackIndex,
  tripKindLabel,
  tripRecapKicker,
  type ISODate,
  type RecapItem,
  type RecapVisit,
  visitRatedMessage,
  weekDates,
} from '@housekeeping/core';
import {
  ARRIVE,
  Badge,
  Button,
  handOverWindow,
  IconButton,
  List,
  ListRow,
  Photo,
  Section,
  Stars,
  Text,
  toast,
  useCheckWindow,
  useHover,
  useTheme,
} from '@housekeeping/ui';
import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { SeriesOccurrenceSheet } from '@/features/activities/series-occurrence-sheet';
import { RatingCommentSheet } from '@/features/comments/rating-comment-sheet';
import { EntryPicture } from '@/features/meal-plan/entry-picture';
import { EntrySheet } from '@/features/meal-plan/entry-sheet';
import { kindBadge } from '@/features/meal-plan/kind-badges';
import { usePlanEntriesWithSeries } from '@/features/meal-plan/series-entries';
import { undoAction, useOnlineOnly } from '@/features/shell/offline';
import { useTripWindow } from '@/features/trips/trip-window';

/** Big enough that each half of a star is a comfortable target (AC-017). */
const STAR_SIZE = 30;
const FAILED = 'Hat nicht geklappt – bitte noch einmal versuchen';
/** The width the title leaves for "Eintrag öffnen" in the card's corner (44 pt and a gap). */
const ENTRY_ROOM = 40;

const rowId = (item: RecapItem) => (item.kind === 'trip' ? `trip:${item.trip.id}` : item.entry.id);

/** "Rezept · gestern", "Reise · bis vorgestern": the line under the name in the window. */
function recapDetail(item: RecapItem, today: ISODate): string {
  if (item.kind === 'trip') return tripRecapKicker(item.trip, today);
  return `${kindBadge(item.kind).label} · ${recapDayLabel(item.entry.date ?? today, today)}`;
}

/** Rates a row: a visit (also a Termin of a series) or a trip (spec 0099). */
function rateRow(item: RecapItem, stars: number, comment?: string): void {
  if (item.kind === 'trip') rateTrip(item.trip.id, stars, comment);
  else if (comment === undefined) rateVisit(item.entry, stars);
  else rateVisitWithComment(item.entry, stars, comment);
}

/**
 * "Wie war's?" (spec 0011, REQ-003), only while today is shown: every past entry (up to
 * RECAP_DAYS back, spec 0094) the signed-in member has not rated, in half stars for that time
 * (spec 0079). A stack in one card (spec 0057, REQ-001): one
 * entry at a time, "2 von 5" with ‹ › to leaf through; a rated entry leaves after its window and
 * the next one moves to its place. Each tap on the stars holds the row in the check
 * window (`set`); 2 s after the last tap every row is saved once with its final value and leaves
 * (AC-017, AC-019). Leaving the page saves at once. The stars start empty; an earlier own rating
 * stands faded beside them, and "Übernehmen" (was "Passt so") taps it (spec 0020, REQ-009). "Nicht gemacht" marks
 * the plan entry, with "Rückgängig" in the hint (spec 0020, REQ-008). Nothing open: no section.
 */
export function TodayRecap(props: { today: ISODate; slotOrder: string[] }) {
  const me = useCurrentMember();
  // A Termin of a series is asked too; rating it makes it a plan entry (spec 0079, Entscheidung 5).
  const entries = usePlanEntriesWithSeries(
    addDays(props.today, -RECAP_DAYS),
    addDays(props.today, -1),
  );
  const recipesById = useRecipesById();
  const restaurantsById = useRestaurantsById();
  const activitiesById = useActivitiesById();
  const trips = useTrips();
  const online = useOnlineOnly();
  // Spec 0098, REQ-002: a tap on the picture or the name opens stars and comment in a window.
  const [opened, setOpened] = useState<RecapItem>();
  const focused = useIsFocused();
  // Spec 0106, REQ-001: "Eintrag öffnen" shows the visit's window over the Übersicht, a trip's in
  // the address like everywhere. The window stays when its row leaves (rated in it).
  const [entryOf, setEntryOf] = useState<RecapVisit>();
  const tripWindow = useTripWindow('uebersicht');
  const openEntry = (target: RecapItem) => {
    if (target.kind === 'trip') tripWindow.open(target.trip.id);
    else setEntryOf(target);
  };
  const shownEntry = entryOf ? recapEntryWindow(entryOf) : undefined;
  const entryWindow =
    shownEntry?.kind === 'series' ? (
      <SeriesOccurrenceSheet
        key={`${shownEntry.seriesId}:${shownEntry.on}`}
        seriesId={shownEntry.seriesId}
        on={shownEntry.on}
        onClose={() => setEntryOf(undefined)}
        suspended={!focused}
      />
    ) : shownEntry?.kind === 'entry' ? (
      <EntrySheet
        key={shownEntry.entryId}
        entryId={shownEntry.entryId}
        weekDates={weekDates(entryOf?.entry.date ?? props.today)}
        onClose={() => setEntryOf(undefined)}
        suspended={!focused}
      />
    ) : null;
  // The value a row shows while its window runs, and after saving until the row has left, so it
  // never flickers back to the old stars.
  const [values, setValues] = useState<Record<string, number>>({});
  // The stack's place: the entry last touched, the one shown, and where it stood (Decision 3).
  const [place, setPlace] = useState<{ touched?: string; shown?: string; index: number }>({
    index: 0,
  });
  // Spec 0114, REQ-014 (V-30): the card keeps the height of the tallest one shown so far, so
  // leafing never pulls the page (and ‹ › with it) when a shorter card follows at its end.
  const [tallest, setTallest] = useState(0);

  const items = recapItems({
    entries,
    recipesById,
    restaurantsById,
    activitiesById,
    memberId: me.id,
    today: props.today,
    slotOrder: props.slotOrder,
    trips,
  });

  const check = useCheckWindow<RecapItem>({
    items,
    getId: rowId,
    isChecked: () => false,
    onSettle: (ids) => {
      for (const id of ids) {
        const item = items.find((candidate) => rowId(candidate) === id);
        const stars = values[id];
        if (!item || stars === undefined) continue;
        try {
          rateRow(item, stars);
          // The card leaves after its window: the hint says what was saved (review 03.12., 17).
          // No „Rückgängig“: the stars stay changeable in the entry (spec 0120, REQ-003).
          toast.show({ message: visitRatedMessage(stars, item.title) });
        } catch (error) {
          toast.show({
            message: error instanceof OfflineError ? (online.hint ?? FAILED) : FAILED,
          });
          setValues((current) => withoutKey(current, id));
        }
      }
    },
  });

  // Switching tabs keeps the page mounted: losing focus closes the window at once (AC-030).
  const settleNow = useEffectEvent(() => check.settle());
  useEffect(() => {
    if (!focused) settleNow();
  }, [focused]);
  // Spec 0192, REQ-012 (L11-06): the app going to the background (or being closed) saves the
  // stars at once instead of after the window; a closed page never ends its timer.
  useEffect(() => {
    const target = globalThis as {
      document?: { visibilityState?: string };
      addEventListener?: (type: string, listener: () => void) => void;
      removeEventListener?: (type: string, listener: () => void) => void;
    };
    const onHide = () => {
      if (target.document?.visibilityState === 'hidden') settleNow();
    };
    const onPageHide = () => settleNow();
    target.addEventListener?.('visibilitychange', onHide);
    target.addEventListener?.('pagehide', onPageHide);
    return () => {
      target.removeEventListener?.('visibilitychange', onHide);
      target.removeEventListener?.('pagehide', onPageHide);
    };
  }, []);

  // Forget held values of rows that have left (saved, or gone elsewhere), so a row that comes
  // back after a refused rating shows its saved stars again.
  const shownIds = items.map(rowId).join('|');
  const [seenIds, setSeenIds] = useState(shownIds);
  if (seenIds !== shownIds) {
    setSeenIds(shownIds);
    const present = new Set(shownIds.split('|'));
    setValues((current) =>
      Object.fromEntries(Object.entries(current).filter(([id]) => present.has(id))),
    );
  }

  const ids = check.rows.map(rowId);
  const index = recapStackIndex(ids, [place.touched, place.shown], place.index);
  const item = check.rows[index];
  // The window keeps its place among the children when the last row leaves, so it stays open.
  if (item === undefined)
    return (
      <>
        {null}
        {entryWindow}
      </>
    );
  const id = rowId(item);
  if (place.shown !== id || place.index !== index) setPlace({ ...place, shown: id, index });

  const touch = (target: RecapItem) =>
    setPlace((current) => ({ ...current, touched: rowId(target) }));
  const onStars = (target: RecapItem, stars: number) => {
    touch(target);
    setValues((current) => ({ ...current, [rowId(target)]: stars }));
    check.set(target, true);
  };
  const notDone = (target: RecapItem) => {
    if (target.kind === 'trip') return;
    touch(target);
    setValues((current) => withoutKey(current, rowId(target)));
    let undo: () => void;
    try {
      undo = markVisitNotDone(target.entry);
    } catch (error) {
      toast.show({
        message: error instanceof OfflineError ? (online.hint ?? FAILED) : FAILED,
      });
      return;
    }
    toast.show({
      message: notDoneMessage(target.title),
      actionLabel: 'Rückgängig',
      onAction: undoAction(undo),
    });
  };
  const saveOpened = (target: RecapItem, stars: number, comment: string) => {
    rateRow(target, stars, comment);
    setValues((current) => withoutKey(current, rowId(target)));
    setOpened(undefined);
  };
  const count = ids.length;
  // Leafing works offline too (AC-008); the last leads to the first (AC-004).
  const leaf = (step: number) => {
    const next = (index + step + count) % count;
    setPlace({ touched: ids[next], shown: ids[next], index: next });
  };

  return (
    <>
      <Section
        title="Wie war’s?"
        testID="today-recap"
        action={
          count > 1 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              <Text variant="small" color="muted" testID="today-recap-position">
                {`${index + 1} von ${count}`}
              </Text>
              <IconButton
                icon="chevron-left"
                label="Vorheriger Eintrag"
                size={32}
                touchFrame
                onPress={() => leaf(-1)}
                testID="today-recap-previous"
              />
              <IconButton
                icon="chevron-right"
                label="Nächster Eintrag"
                size={32}
                touchFrame
                onPress={() => leaf(1)}
                testID="today-recap-next"
              />
            </View>
          ) : undefined
        }
      >
        <List>
          {/* One entry at a time: the next fades in at its place, the old one does not linger. */}
          <Animated.View
            key={id}
            entering={ARRIVE}
            style={{ minHeight: tallest }}
            onLayout={(event) => {
              const { height } = event.nativeEvent.layout;
              if (height > tallest) setTallest(height);
            }}
          >
            <RecapRow
              item={item}
              today={props.today}
              stars={values[id] ?? 0}
              disabled={online.disabled}
              hint={online.hint}
              onStars={(stars) => onStars(item, stars)}
              onKeep={
                item.kind === 'trip' || item.stars === undefined
                  ? undefined
                  : () => onStars(item, item.stars ?? 0)
              }
              onNotDone={item.kind === 'trip' ? undefined : () => notDone(item)}
              onOpen={() => {
                touch(item);
                setOpened(item);
              }}
              onEntry={() => {
                touch(item);
                openEntry(item);
              }}
            />
          </Animated.View>
        </List>
        {opened ? (
          <RatingCommentSheet
            title={opened.title}
            detail={recapDetail(opened, props.today)}
            stars={values[rowId(opened)]}
            onSave={(stars, comment) => saveOpened(opened, stars, comment)}
            onClose={() => setOpened(undefined)}
            onOpenEntry={() => {
              // Spec 0114, REQ-008 (V-29): the entry's window grows out of this one.
              if (opened.kind !== 'trip') handOverWindow();
              setOpened(undefined);
              openEntry(opened);
            }}
            testID="recap-sheet"
          />
        ) : null}
      </Section>
      {entryWindow}
    </>
  );
}

function withoutKey(values: Record<string, number>, key: string): Record<string, number> {
  return Object.fromEntries(Object.entries(values).filter(([id]) => id !== key));
}

/** The name as a button of its own: the keyboard's and screen reader's way to the window. */
function OpenArea(props: {
  label: string;
  onPress: () => void;
  testID: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      testID={props.testID}
      style={(state) => ({
        alignSelf: 'flex-start',
        opacity: state.pressed ? 0.7 : 1,
        borderRadius: theme.shape.radius.control,
      })}
    >
      {props.children}
    </Pressable>
  );
}

/** One row: picture, name, kind and day, the stars, "Nicht gemacht" (not for a trip). */
function RecapRow(props: {
  item: RecapItem;
  today: ISODate;
  stars: number;
  disabled: boolean;
  hint?: string;
  onStars: (stars: number) => void;
  /** "Übernehmen": the earlier rating again; only with one (AC-040, AC-042). */
  onKeep?: () => void;
  onNotDone?: () => void;
  onOpen: () => void;
  /** "Eintrag öffnen" top right (spec 0106, REQ-001). */
  onEntry: () => void;
}) {
  const { item } = props;
  const theme = useTheme();
  const hover = useHover();
  const id = rowId(item);
  const badge =
    item.kind === 'trip'
      ? { label: tripKindLabel(item.trip.kind), icon: 'luggage' as const }
      : kindBadge(item.kind);
  const earlier = item.kind === 'trip' ? undefined : recapEarlierLabel(item.stars);
  const day =
    item.kind === 'trip'
      ? `bis ${recapDayLabel(item.trip.to, props.today)}`
      : recapDayLabel(item.entry.date ?? props.today, props.today);
  const openLabel = `${item.title}: Sterne und Kommentar`;
  return (
    // Vorschau-Feedback 07.12.: the whole card opens the window; the stars, "Übernehmen" and "Nicht
    // gemacht" keep their own taps. The name stays the button for keyboard and screen reader.
    <View>
      <Pressable
        accessible={false}
        // react-native-web makes a Pressable a tab stop unless `tabIndex` says otherwise, whatever
        // `focusable` says; the name below is the keyboard's button (Spec 0194, REQ-011, Y11-17;
        // spec 0205, REQ-001, Y12-01).
        tabIndex={-1}
        onPress={props.onOpen}
        testID={`recap-${id}-card`}
        style={(state) => [
          { borderRadius: theme.shape.radius.control },
          hover((state as { hovered?: boolean }).hovered)
            ? { backgroundColor: theme.colors.surfaceSunken }
            : null,
          { opacity: state.pressed ? 0.85 : 1 },
        ]}
      >
        <ListRow
          testID={`recap-${id}`}
          leading={
            <View testID={`recap-${id}-picture`}>
              {item.kind === 'trip' ? (
                <Photo placeholderIcon="luggage" width={56} height={56} />
              ) : (
                <EntryPicture entry={item.entry} width={56} height={56} />
              )}
            </View>
          }
          title={
            // Room on the right for "Eintrag öffnen" over the card's corner.
            <View style={{ paddingRight: ENTRY_ROOM }}>
              <OpenArea label={openLabel} onPress={props.onOpen} testID={`recap-${id}-open`}>
                <Text variant="rowTitle" numberOfLines={2}>
                  {item.title}
                </Text>
              </OpenArea>
            </View>
          }
          subtitle={
            <View style={{ gap: 6, marginTop: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Badge label={badge.label} icon={badge.icon} testID={`recap-${id}-kind`} />
                <Text variant="caption" color="muted" numberOfLines={1} testID={`recap-${id}-day`}>
                  {day}
                </Text>
              </View>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  columnGap: 8,
                }}
              >
                <Stars
                  value={props.stars}
                  onChange={props.onStars}
                  disabled={props.disabled}
                  hint={props.hint}
                  label={`Deine Bewertung für ${item.title}`}
                  size={STAR_SIZE}
                  testID={`recap-${id}-stars`}
                />
                {earlier && props.onKeep ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text variant="caption" color="muted" testID={`recap-${id}-earlier`}>
                      {earlier}
                    </Text>
                    {/* Spec 0171, REQ-008 (BL-17): "Übernehmen" takes the earlier rating. */}
                    <Button
                      label="Übernehmen"
                      variant="link"
                      size="sm"
                      disabled={props.disabled}
                      hint={props.hint}
                      onPress={props.onKeep}
                      testID={`recap-${id}-keep`}
                    />
                  </View>
                ) : null}
                {props.onNotDone ? (
                  <Button
                    label="Nicht gemacht"
                    variant="link"
                    size="sm"
                    disabled={props.disabled}
                    hint={props.hint}
                    onPress={props.onNotDone}
                    testID={`recap-${id}-not-done`}
                  />
                ) : null}
              </View>
            </View>
          }
        />
      </Pressable>
      {/* Spec 0106, REQ-001: never inside the card's press area (no button in a button), as on
          the cards of "Heute geplant". */}
      <View style={{ position: 'absolute', top: 4, right: 4 }}>
        <IconButton
          icon="calendar-days"
          label="Eintrag öffnen"
          onPress={props.onEntry}
          testID={`recap-${id}-entry`}
        />
      </View>
    </View>
  );
}
