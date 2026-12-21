import {
  useCurrentMember,
  useHousehold,
  useHouseholdClock,
  useHouseholdsMap,
  useToday,
} from '@housekeeping/api';
import {
  addDays,
  addPresetSlot,
  entriesForDay,
  overviewSection,
  overviewSections,
  overviewSubline,
  overviewSwipeDays,
  overviewTitle,
  shiftOverview,
  type ISODate,
} from '@housekeeping/core';
import {
  Arriving,
  arriveFromSide,
  openKeyboardNow,
  Row,
  Screen,
  ScreenHeader,
  SwapFade,
  TabSwipeArea,
  tabSwipe,
  tabSwipeTouchAction,
  useArrival,
  useBreakpoint,
  useTheme,
} from '@housekeeping/ui';
import { useIsFocused } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { HouseholdLine } from '@/features/household/household-line';
import { AddEntrySheet, type AddTarget } from '@/features/meal-plan/add-entry-sheet';
import { usePlanEntriesWithSeries } from '@/features/meal-plan/series-entries';
import { StartPageActions } from '@/features/shell/profile-button';
import { useHandedHousehold } from '@/lib/addressed';
import { PagePreview, usePageParams, useTabToday } from '@/lib/url-state';
import { TripWindowHost } from '@/features/trips/trip-window';

import { DayStrip } from './day-strip';
import { NewButton, NewWindows } from './today-new';
import { TodayChores } from './today-chores';
import { OverviewNav } from './today-header';
import { TodayMeals } from './today-meals';
import { TodayPacking } from './today-packing';
import { TodayPrep } from './today-prep';
import { TodayRecap } from './today-recap';
import { TodayShopping } from './today-shopping';
import { TodayTrips } from './today-trips';

function greeting(hour: number): string {
  if (hour < 11) return 'Guten Morgen';
  if (hour < 17) return 'Guten Tag';
  return 'Guten Abend';
}

/**
 * "Übersicht" (spec 0011, REQ-001; spec 0020): one shown day, as if it were today. Head,
 * Tagesleiste (seven days from yesterday), Vorbereitung, planned, "Wie war's?" and "Zu tun" all
 * follow it. The shown day stands in the address (`/?tag=…`, spec 0019): coming back from a detail
 * page and a reload keep it. Phone: head, Tagesleiste, planned, Zu tun, Einkauf, Reisetasche,
 * Wie war's?; tablets the same in one column, with the cards of the planned side by side (spec
 * 0031, REQ-032). Desktop (1,6 : 1): left Tagesleiste and planned, right Zu tun, Einkauf,
 * Reisetasche and Wie war's? (spec 0012; order of spec 0057, REQ-001).
 */
export function TodayScreen() {
  const address = usePageParams('uebersicht');
  // A tap on the Tagesüberblick opens `/?haushalt=…` (spec 0013, Decision 12, AC-037): an own
  // household other than the active one becomes active; the parameter then leaves.
  useHandedHousehold(address.params.haushalt, address.replace);
  const { isPhone, bp, width } = useBreakpoint();
  const theme = useTheme();
  // Two columns and the nav beside the title only from 1100 px (spec 0031, REQ-032).
  const twoColumns = bp === 'desktop';
  // Below this width the long title breaks beside the range and "Neu" (spec 0076, REQ-001).
  const shortTitle = isPhone || (twoColumns && width < 1280);
  // The time of day only picks the greeting; the date itself comes from useToday().
  // Spec 0031, AC-050: the greeting follows the household's clock, not the device's.
  const clock = useHouseholdClock();
  const [hour] = useState(() => clock().hour);
  const today = useToday();
  const me = useCurrentMember();
  const household = useHousehold();
  const households = useHouseholdsMap();
  // "+" and "Hinzufügen" of an empty day (spec 0020, REQ-005); one shown day, so not in the address.
  const [adding, setAdding] = useState<AddTarget | undefined>();
  // No day = today, so the page follows the date when the day changes while the app runs.
  const shown = address.params.tag ?? today;
  // Spec 0041: the Termine of the series on the shown day too.
  const shownEntries = usePlanEntriesWithSeries(shown, shown);
  const show = (date: ISODate) => address.replace({ tag: date === today ? undefined : date });
  const toToday = () => address.replace({ tag: undefined });
  // Spec 0129, REQ-001: "Übersicht" in the tab bar or the sidebar, tapped here on another day,
  // does the same as "Heute"; on a phone today arrives like a swipe from its side (spec 0169,
  // REQ-011).
  useTabToday(
    'uebersicht',
    () => {
      if (isPhone && shown !== today) arriveFromSide(today < shown ? -1 : 1);
      toToday();
    },
    useIsFocused(),
  );

  const slots = household.mealSlots;
  const slotOrder = slots.map((slot) => slot.id);
  const slotNames = Object.fromEntries(slots.map((slot) => [slot.id, slot.name]));
  const sections = overviewSections(shown, today);
  const isToday = shown === today;
  // The day as a whole: no Tageszeit in the title, "Abend" (else the last) in step 2 (AC-020).
  const presetSlot = addPresetSlot(slots);
  const addTo = (date: ISODate) => {
    // The search field takes the cursor, with the keyboard of this tap (review 03.12., 18).
    openKeyboardNow();
    show(date);
    if (presetSlot) setAdding({ date, slotId: presetSlot, slotChosen: false });
  };

  // Spec 0089, REQ-001: a swipe names the day it goes to when the finger lets go; title, "Heute",
  // range and the mark in the Tagesleiste show it at once, the day's content once it stands.
  const arrival = useArrival(shown);
  const nav = (
    <Arriving arrival={arrival} shown={shown}>
      {(day) => (
        <OverviewNav
          shown={day as ISODate}
          today={today}
          row={!twoColumns}
          onPage={(steps) => show(shiftOverview(shown, steps))}
          onToday={toToday}
        />
      )}
    </Arriving>
  );
  const header = (
    <Arriving arrival={arrival} shown={shown}>
      {(day) => (
        <ScreenHeader
          testID="today-header"
          titleOneLine
          // One line: the short form on phones (spec 0057, REQ-005).
          title={overviewTitle(day as ISODate, today, shortTitle ? 'short' : 'long')}
          // On phones the active household in the bar, with more than one (REQ-007, AC-019); it
          // gives way to the small date once the big one has scrolled under the bar (spec 0086,
          // REQ-003).
          above={
            isPhone && Object.keys(households).length > 1 ? (
              <HouseholdLine name={household.name} />
            ) : null
          }
          // Always exactly one line, so nothing below moves (REQ-002, AC-007, AC-008). Phones show
          // only the day: the greeting was one line too many (spec 0086, REQ-001).
          subtitle={
            isPhone
              ? undefined
              : overviewSubline(day as ISODate, today, `${greeting(hour)}, ${me.name}`)
          }
          right={
            isPhone ? (
              <>
                <NewButton />
                <StartPageActions />
              </>
            ) : twoColumns ? (
              <>
                {nav}
                <NewButton />
              </>
            ) : undefined
          }
        />
      )}
    </Arriving>
  );
  // A swipe on the Tagesleiste dims the day from its release and brings the new one in through
  // that dim (REQ-002); only that swipe, never a day swipe or a tap later (N-03).
  const stripArrival = useArrival(shown);

  const strip = (day: ISODate) => (
    <DayStrip
      shown={day}
      today={today}
      slotOrder={slotOrder}
      tiles={twoColumns}
      onSelect={show}
      onAdd={addTo}
    />
  );
  // Phones: a swipe on the Tagesleiste moves seven days like ‹ ›, the chosen day with it, with
  // the neighbouring seven days beside the strip while the finger moves it (spec 0034, REQ-014).
  // The strip stands above the day's own swipe, so neither takes the other's finger.
  const dayStrip = isPhone ? (
    <View testID="today-week-swipe" style={tabSwipeTouchAction(true, Platform.OS)}>
      <TabSwipeArea
        gutter={theme.shape.gutter}
        swipe={{
          index: 1,
          count: 3,
          key: overviewSection(shown, today).from,
          onStep: (steps) => show(shiftOverview(shown, steps)),
          onCommit: (steps) => {
            const next = steps === 0 ? undefined : shiftOverview(shown, steps);
            arrival.set(shown, next);
            stripArrival.set(shown, next);
          },
          preview: (steps) => strip(shiftOverview(shown, steps)),
        }}
      >
        {/* The mark moves with a day swipe inside the seven days; a new seven days come with
            their own swipe. */}
        <Arriving arrival={arrival} shown={shown}>
          {(day) =>
            strip(
              overviewSection(day as ISODate, today).from === overviewSection(shown, today).from
                ? (day as ISODate)
                : shown,
            )
          }
        </Arriving>
      </TabSwipeArea>
    </View>
  ) : (
    strip(shown)
  );
  const prep = <TodayPrep shown={shown} today={today} />;
  const meals = (
    <TodayMeals
      shown={shown}
      title={sections.planned}
      entries={entriesForDay(shownEntries, shown, slotOrder)}
      slotNames={slotNames}
      grid={!isPhone}
      onAdd={() => addTo(shown)}
    />
  );
  const addSheet = (
    <>
      {adding ? <AddEntrySheet target={adding} onClose={() => setAdding(undefined)} /> : null}
      <NewWindows shown={shown} />
    </>
  );
  // "Wie war's?" only while today is shown (AC-022).
  const recap = isToday ? <TodayRecap today={today} slotOrder={slotOrder} /> : null;
  const chores = <TodayChores shown={shown} today={today} title={sections.chores} />;

  if (!twoColumns) {
    return (
      // Phones: a swipe to the left shows the next day, to the right the previous one (spec 0034,
      // REQ-005), anywhere on the page (spec 0071, REQ-008), with the neighbouring day beside it
      // while the finger moves (REQ-010), like the view tabs; rows that scroll sideways keep
      // their own swipe.
      <Screen
        testID="today-screen"
        header={header}
        // Spec 0092, REQ-004: a day chosen by a tap begins at its top, as a swiped one does.
        topKey={shown}
        // Phones: "Heute", the range and the Tagesleiste stay while the day below swipes (spec 0071,
        // AC-012); like a toolbar they slide away on scrolling down.
        toolbar={
          isPhone ? (
            <View style={{ gap: 12 }}>
              {nav}
              {dayStrip}
            </View>
          ) : undefined
        }
        tabSwipe={
          isPhone
            ? {
                ...tabSwipe(overviewSwipeDays(shown), shown, show, (day) => (
                  <PagePreview
                    page="uebersicht"
                    params={{ ...address.params, tag: day === today ? undefined : day }}
                  >
                    <TodayScreen />
                  </PagePreview>
                )),
                onCommit: (steps) =>
                  arrival.set(shown, steps === 0 ? undefined : addDays(shown, steps)),
              }
            : undefined
        }
      >
        {isPhone ? null : (
          // In the row below: beside the long title it would break into two lines.
          <Row gap={16}>
            <View style={{ flex: 1 }}>{nav}</View>
            <NewButton />
          </Row>
        )}
        {isPhone ? null : dayStrip}
        <SwapFade swapKey={shown} arrival={stripArrival}>
          {prep}
          <TodayTrips shown={shown} />
          {meals}
          {chores}
          <TodayShopping preview={!isPhone} />
          <TodayPacking shown={shown} />
          {/* Rating is aftercare: below the day's chores (spec 0057, REQ-001). */}
          {recap}
        </SwapFade>
        <TripWindowHost page="uebersicht" />
        {addSheet}
      </Screen>
    );
  }

  return (
    <Screen testID="today-screen" header={header}>
      <View style={{ flexDirection: 'row', gap: 48, alignItems: 'flex-start' }}>
        <View style={{ flex: 1.6, minWidth: 0 }}>
          {dayStrip}
          {prep}
          <TodayTrips shown={shown} />
          {meals}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          {chores}
          <TodayShopping preview />
          <TodayPacking shown={shown} />
          {recap}
        </View>
      </View>
      <TripWindowHost page="uebersicht" />
      {addSheet}
    </Screen>
  );
}
