import {
  useActivitySeries,
  useActivitySeriesExceptions,
  useCollectionRecipes,
  usePlanEntries,
  useRecipesById,
  useToday,
} from '@housekeeping/api';
import {
  daysBetween,
  formatLongDate,
  plannedVisits,
  ratedTargetId,
  seriesRuleLabel,
  visitHistory,
  weekDates,
  type Id,
  type RatableKind,
} from '@housekeeping/core';
import { Icon, List, ListRow, Row, Section, Text, useTheme } from '@housekeeping/ui';
import { useIsFocused } from 'expo-router';
import { createContext, useContext, type ComponentRef, type Ref, type RefObject } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { usePlanHistory } from '@/features/meal-plan/series-entries';
import { daysAgoLabel, daysAheadLabel } from '@/features/activities/labels';
import { SeriesOccurrenceSheet } from '@/features/activities/series-occurrence-sheet';
import { EntrySheet } from '@/features/meal-plan/entry-sheet';
import { useAddressedId, useMissingObject } from '@/lib/addressed';
import { usePageParams } from '@/lib/url-state';

import { useMoreRows } from './more-rows';
import { VisitStars } from './visit-stars';

// "Besuche" of a restaurant or an activity (spec 0024, REQ-007) and "Gekocht" of a recipe (spec
// 0079, REQ-005): the line "Zuletzt: vor 19 Tagen · 1 Besuch ›" jumps to the section, and every day
// there opens its entry's window over the page (spec 0187, REQ-009).

export type SectionRef = RefObject<ComponentRef<typeof View> | null>;

/** Scrolls the section into view and moves the focus to its heading (web; the app is a PWA). */
export function useVisitsJump(section: SectionRef): () => void {
  return () => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const node = section.current as unknown as HTMLElement | null;
    if (!node) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    node.scrollIntoView?.({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    const heading = node.querySelector<HTMLElement>('[role="heading"]');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  };
}

/** "Zuletzt: vor 19 Tagen · 1 Besuch ›": a button while there is a visit, else plain text. */
export function VisitsLine(props: { label: string; onPress?: () => void; testID: string }) {
  const theme = useTheme();
  const content = (
    <Row gap={6}>
      <Icon name="history" size={16} color="muted" />
      <Text variant="small" color="muted" testID={props.testID}>
        {props.label}
      </Text>
      {props.onPress ? <Icon name="chevron-right" size={14} color="muted" /> : null}
    </Row>
  );
  if (!props.onPress) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      testID={`${props.testID}-jump`}
      style={(state) => ({
        alignSelf: 'flex-start',
        minHeight: 44,
        justifyContent: 'center',
        opacity: state.pressed ? 0.7 : 1,
        borderRadius: theme.shape.radius.control,
      })}
    >
      {content}
    </Pressable>
  );
}

type VisitListProps = {
  ref?: Ref<ComponentRef<typeof View>>;
  kind: RatableKind;
  itemId: Id;
  title: string;
  empty: string;
  testID: string;
};

/**
 * The page whose address holds the window a "Geplant" row opens (spec 0125, Entscheidung 2): the
 * page of the recipe, restaurant or activity, or "Erleben" with it beside the list. Beside the
 * agent's chat `LocalPageParams` holds it instead, whatever this says.
 */
export type PlannedWindowPage = 'rezept' | 'restaurant' | 'aktivitaet' | 'rezepte';
const PlannedWindowPageContext = createContext<PlannedWindowPage>('rezept');
export const PlannedWindowPageProvider = PlannedWindowPageContext.Provider;

/**
 * The address of the "Geplant" window. Every page of `PlannedWindowPage` reads `eintrag`, `serie`
 * and `termin` alike, so one of them stands for all (url-params, `PLANNED_WINDOW`).
 */
function usePlannedWindowAddress() {
  return usePageParams(useContext(PlannedWindowPageContext) as 'rezept');
}

/** "Geplant" above the visits (spec 0122); `ref` stays on the visits, where "Zuletzt …" jumps to. */
export function VisitList(props: VisitListProps) {
  return (
    <>
      <PlannedList kind={props.kind} itemId={props.itemId} testID={`${props.testID}-planned`} />
      <VisitHistory {...props} />
      <PlannedWindow itemId={props.itemId} />
    </>
  );
}

/**
 * The window of a "Geplant" row over the page (spec 0125, REQ-001): the calendar's own window of
 * the entry or of the series' Termin, in the page's address, so Back closes it and the page stays.
 * It lives beside the list, as an entry moved out of "Geplant" keeps its window (REQ-003). A page
 * opened from it stands above: it stays open, hidden, and is back with Back (spec 0106).
 */
function PlannedWindow(props: { itemId: Id }) {
  const address = usePlannedWindowAddress();
  const { eintrag, serie, termin } = address.params;
  const entries = usePlanEntries();
  const today = useToday();
  const focused = useIsFocused();
  const entry = entries.find((candidate) => candidate.id === eintrag);
  // An unknown entry gives a hint and no window; one removed while open just closes (AC-005,
  // AC-010), as in the calendar (spec 0019, AC-052).
  const found = useAddressedId('planEntries', eintrag);
  useMissingObject(eintrag, found !== 'missing', 'Diesen Eintrag gibt es nicht mehr', () =>
    address.close({ eintrag: undefined }),
  );
  return (
    <>
      {entry ? (
        <EntrySheet
          key={entry.id}
          entryId={entry.id}
          weekDates={weekDates(entry.date ?? today)}
          onClose={() => address.close({ eintrag: undefined })}
          suspended={!focused}
          over={props.itemId}
        />
      ) : null}
      {serie && termin ? (
        <SeriesOccurrenceSheet
          key={`${serie}:${termin}`}
          seriesId={serie}
          on={termin}
          onClose={() => address.close({ serie: undefined, termin: undefined })}
          suspended={!focused}
          over={props.itemId}
        />
      ) : null}
    </>
  );
}

/**
 * The times up to today, newest first (spec 0079, REQ-005): the day opens its entry's window over
 * the page (spec 0187, REQ-009);
 * under it the Notiz and everyone's stars. The own stars of a time can be set, changed and deleted
 * here, only by who was there (AC-009). A recipe also lists the times its collection was planned;
 * those stars are the collection's.
 */
function VisitHistory({ ref, ...props }: VisitListProps) {
  const address = usePlannedWindowAddress();
  const theme = useTheme();
  const today = useToday();
  const entries = usePlanHistory();
  const collectionRecipes = useCollectionRecipes();
  const recipesById = useRecipesById();
  const all = visitHistory(props.kind, props.itemId, entries, collectionRecipes, today);
  const { shown: visits, button: more } = useMoreRows(all, props.testID);
  // Under the row's text: its icon and gap, plus the side padding a ListRow has.
  const side = theme.shape.list === 'hairline' ? 0 : 14;
  return (
    <View ref={ref}>
      <Section title={props.title} testID={props.testID}>
        {visits.length === 0 ? (
          <Text color="muted" testID={`${props.testID}-empty`}>
            {props.empty}
          </Text>
        ) : (
          <List>
            {visits.map((entry, index) => {
              const date = entry.date ?? today;
              const testID = `${props.testID}-${index}`;
              const own = ratedTargetId(entry) === props.itemId;
              const collection = own ? undefined : recipesById[entry.recipeId ?? '']?.title;
              return (
                <View key={entry.id}>
                  <ListRow
                    testID={testID}
                    leading={<Icon name="calendar-days" size={20} color="muted" />}
                    title={formatLongDate(date)}
                    subtitle={[
                      // Spec 0187, REQ-009 (B10-10): today's time may still be ahead (dinner);
                      // under "Gekocht" a recipe's day just says "heute" (spec 0208, REQ-005).
                      date === today
                        ? props.kind === 'recipe'
                          ? 'heute'
                          : 'heute geplant'
                        : daysAgoLabel(daysBetween(date, today)),
                      collection ? `mit „${collection}“` : undefined,
                      entry.note,
                      entry.notes,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    trailing={<Icon name="chevron-right" size={18} color="muted" />}
                    // Spec 0187, REQ-009 (B10-10): like "Geplant", the entry's window over the
                    // page; Back closes it and the page stays.
                    onPress={() =>
                      address.open(
                        entry.series
                          ? { serie: entry.series.seriesId, termin: entry.series.on }
                          : { eintrag: entry.id },
                      )
                    }
                  />
                  {own ? (
                    <VisitStars
                      entry={entry}
                      today={today}
                      testID={testID}
                      hideComments
                      style={{
                        paddingLeft: side + 32,
                        paddingRight: side,
                        paddingBottom: 10,
                      }}
                    />
                  ) : null}
                </View>
              );
            })}
          </List>
        )}
        {more}
      </Section>
    </View>
  );
}

/**
 * "Geplant" (spec 0122): the coming times above the visits, every single entry from tomorrow on and
 * only the next Termin of each series, marked "Serie, wöchentlich Di". A row opens the window of
 * that entry or Termin over the page (spec 0125, REQ-001).
 * Nothing planned, no section (Entscheidung 2).
 */
function PlannedList(props: { kind: RatableKind; itemId: Id; testID: string }) {
  const address = usePlannedWindowAddress();
  const today = useToday();
  const entries = usePlanEntries();
  const collectionRecipes = useCollectionRecipes();
  const seriesList = useActivitySeries();
  const exceptions = useActivitySeriesExceptions();
  const recipesById = useRecipesById();
  const allPlanned = plannedVisits(
    props.kind,
    props.itemId,
    entries,
    collectionRecipes,
    seriesList,
    exceptions,
    today,
  );
  const { shown: planned, button: more } = useMoreRows(allPlanned, props.testID);
  if (allPlanned.length === 0) return null;
  return (
    <Section title="Geplant" testID={props.testID}>
      <List>
        {planned.map(({ entry, series }, index) => {
          const date = entry.date ?? today;
          const own = ratedTargetId(entry) === props.itemId;
          const collection = own ? undefined : recipesById[entry.recipeId ?? '']?.title;
          // Spec 0125, REQ-001: the window over this page, not the calendar.
          const open = () =>
            address.open(
              series && entry.series
                ? { serie: series.id, termin: entry.series.on }
                : { eintrag: entry.id },
            );
          return (
            <ListRow
              key={entry.id}
              testID={`${props.testID}-${index}`}
              leading={<Icon name={series ? 'repeat' : 'calendar-days'} size={20} color="muted" />}
              title={formatLongDate(date)}
              subtitle={[
                daysAheadLabel(daysBetween(today, date)),
                entry.startsAt,
                series ? `Serie, ${seriesRuleLabel(series.rule, series.startsOn)}` : undefined,
                collection ? `mit „${collection}“` : undefined,
                entry.note,
              ]
                .filter(Boolean)
                .join(' · ')}
              trailing={<Icon name="chevron-right" size={18} color="muted" />}
              onPress={open}
            />
          );
        })}
      </List>
      {more}
    </Section>
  );
}
