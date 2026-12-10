import {
  rateVisit,
  setVisitComment,
  useActivitySeries,
  useActivitySeriesExceptions,
  useCollectionRecipes,
  useCurrentMember,
  useMembers,
  usePlanEntries,
  useRecipesById,
  useToday,
} from '@housekeeping/api';
import {
  canRateVisit,
  countedVisitRatings,
  daysBetween,
  formatLongDate,
  memberRatingRows,
  plannedVisits,
  ratedTargetId,
  seriesRuleLabel,
  VISIT_COMMENT_MAX,
  visitHistory,
  weekDates,
  type Id,
  type ISODate,
  type MealPlanEntry,
  type RatableKind,
} from '@housekeeping/core';
import {
  Button,
  Icon,
  IconButton,
  List,
  ListRow,
  Row,
  Section,
  Stack,
  Stars,
  Text,
  toast,
  useTheme,
} from '@housekeeping/ui';
import { useIsFocused, useRouter } from 'expo-router';
import {
  createContext,
  useContext,
  useState,
  type ComponentRef,
  type Ref,
  type RefObject,
} from 'react';
import { Platform, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { daysAgoLabel, daysAheadLabel } from '@/features/activities/labels';
import { SeriesOccurrenceSheet } from '@/features/activities/series-occurrence-sheet';
import { CommentField, useOpenComment } from '@/features/comments/comment-field';
import { EntrySheet } from '@/features/meal-plan/entry-sheet';
import { useAddressedId, useMissingObject } from '@/lib/addressed';
import { usePageParams } from '@/lib/url-state';

import { undoAction, useOnlineOnly } from './offline';

// "Besuche" of a restaurant or an activity (spec 0024, REQ-007) and "Gekocht" of a recipe (spec
// 0079, REQ-005): the line "Zuletzt: vor 19 Tagen · 1 Besuch ›" jumps to the section, and every day
// there opens the calendar in its week.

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
 * The times up to today, newest first (spec 0079, REQ-005): the day opens the calendar in its week;
 * under it the Notiz and everyone's stars. The own stars of a time can be set, changed and deleted
 * here, only by who was there (AC-009). A recipe also lists the times its collection was planned;
 * those stars are the collection's.
 */
function VisitHistory({ ref, ...props }: VisitListProps) {
  const router = useRouter();
  const theme = useTheme();
  const today = useToday();
  const entries = usePlanEntries();
  const collectionRecipes = useCollectionRecipes();
  const recipesById = useRecipesById();
  const visits = visitHistory(props.kind, props.itemId, entries, collectionRecipes, today);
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
                      daysAgoLabel(daysBetween(date, today)),
                      collection ? `mit „${collection}“` : undefined,
                      entry.note,
                      entry.notes,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    trailing={<Icon name="chevron-right" size={18} color="muted" />}
                    onPress={() =>
                      router.navigate({ pathname: '/kalender', params: { tag: date } })
                    }
                  />
                  {own ? (
                    <VisitStars
                      entry={entry}
                      today={today}
                      testID={testID}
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
  const planned = plannedVisits(
    props.kind,
    props.itemId,
    entries,
    collectionRecipes,
    seriesList,
    exceptions,
    today,
  );
  if (planned.length === 0) return null;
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
    </Section>
  );
}

/**
 * Everyone's stars of one time: "Du" to set, the others' only when they rated. The same stars in
 * "Besuche" and in the windows of the calendar (spec 0079, REQ-007); `onRated` hears each own
 * rating. After the own stars "Kommentar" opens a field right below; the
 * comments of everyone stand under the stars (spec 0098, REQ-001).
 */
export function VisitStars(props: {
  entry: MealPlanEntry;
  today: ISODate;
  testID: string;
  style?: StyleProp<ViewStyle>;
  onRated?: (stars: number | null) => void;
  /**
   * The comment typed and not yet saved, undefined once saved or put away: the window saves it
   * when it closes (spec 0119, REQ-003).
   */
  onCommentDraft?: (text: string | undefined) => void;
}) {
  const { entry, testID } = props;
  const me = useCurrentMember();
  const members = useMembers();
  const online = useOnlineOnly();
  const [commenting, setCommenting] = useState(false);
  const { input: commentInput, openComment } = useOpenComment(() => setCommenting(true));
  const counted = Object.fromEntries(countedVisitRatings(entry, props.today));
  const rows = memberRatingRows(counted, members, me.id).filter((row) =>
    row.editable ? canRateVisit(entry, me.id, props.today) : row.stars !== undefined,
  );
  if (rows.length === 0) return null;
  const day = formatLongDate(entry.date ?? props.today);
  const rate = (stars: number | null) => {
    rateVisit(entry, stars);
    props.onRated?.(stars);
  };
  // Spec 0119, REQ-004: × takes the stars and the comment at once; "Rückgängig" brings both back.
  const clear = () => {
    const undo = rateVisit(entry, null);
    toast.show({
      message: 'Bewertung gelöscht',
      actionLabel: 'Rückgängig',
      onAction: undoAction(undo),
    });
    props.onRated?.(null);
  };
  const putAway = () => {
    setCommenting(false);
    props.onCommentDraft?.(undefined);
  };
  const ownStars = rows.some((row) => row.editable && row.stars !== undefined);
  const comments = rows.flatMap((row) => {
    const text = row.stars === undefined ? undefined : entry.comments?.[row.memberId];
    return text === undefined ? [] : [{ row, text }];
  });
  return (
    <Stack gap={4} style={props.style}>
      <Row gap={20} wrap style={{ rowGap: 0 }}>
        {rows.map((row) => (
          <Row key={row.memberId} gap={8} style={{ minHeight: 32 }}>
            <Text variant="small" color="muted">
              {row.label}
            </Text>
            <Stars
              value={row.stars ?? 0}
              onChange={row.editable ? rate : undefined}
              label={row.editable ? `Deine Bewertung am ${day}` : undefined}
              disabled={row.editable && online.disabled}
              hint={row.editable ? online.hint : undefined}
              size={row.editable ? 24 : 16}
              testID={row.editable ? `${testID}-stars` : `${testID}-member-${row.memberId}`}
            />
            {row.editable && row.stars !== undefined ? (
              <IconButton
                icon="x"
                label={`Bewertung vom ${day} löschen`}
                size={32}
                touchFrame
                disabled={online.disabled}
                hint={online.hint}
                onPress={clear}
                testID={`${testID}-clear`}
              />
            ) : null}
            {row.editable && row.stars !== undefined && !commenting ? (
              <Button
                label="Kommentar"
                icon="message-circle"
                variant="link"
                size="sm"
                disabled={online.disabled}
                hint={online.hint}
                onPress={openComment}
                testID={`${testID}-comment`}
              />
            ) : null}
          </Row>
        ))}
      </Row>
      {comments.map(({ row, text }) =>
        row.editable && commenting ? null : (
          <Text key={row.memberId} variant="small" testID={`${testID}-comment-${row.memberId}`}>
            <Text variant="small" color="muted">
              {`${row.label} · `}
            </Text>
            {text}
          </Text>
        ),
      )}
      {commenting && ownStars ? (
        <CommentField
          label={`Dein Kommentar zum ${day}`}
          initial={entry.comments?.[me.id]}
          max={VISIT_COMMENT_MAX}
          allowEmpty
          onSave={(text) => {
            setVisitComment(entry, text);
            putAway();
          }}
          onCancel={putAway}
          onChangeText={props.onCommentDraft}
          inputRef={commentInput}
          testID={`${testID}-comment-field`}
        />
      ) : null}
    </Stack>
  );
}
