import {
  useActivitiesById,
  useCurrentMemberId,
  useMembersById,
  usePlanEntries,
  useRecipesById,
  useRestaurantsById,
} from '@housekeeping/api';
import {
  showsRoute,
  entryKindRole,
  formatLongDate,
  plannedAllLabel,
  withTime,
  type Activity,
  type EntryFile,
  type Id,
  type ISODate,
  type MealPlanEntry,
  type Recipe,
  weekDates,
} from '@housekeeping/core';
import {
  Avatar,
  Badge,
  Button,
  Icon,
  Row,
  Section,
  Surface,
  Text,
  keyboardFocusRing,
  useHover,
  useTheme,
  useTooltip,
  type IconName,
} from '@housekeeping/ui';
import { useIsFocused } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { useOpenActivity } from '@/features/activities/navigation';
import { SeriesOccurrenceSheet } from '@/features/activities/series-occurrence-sheet';
import { EntryFileViewer } from '@/features/documents/entry-files-section';
import { EntryPicture } from '@/features/meal-plan/entry-picture';
import { EntrySheet } from '@/features/meal-plan/entry-sheet';
import { kindBadge } from '@/features/meal-plan/kind-badges';
import { useOpenRecipe } from '@/features/recipes/navigation';
import { entryEndTime, entryTime } from '@/features/meal-plan/labels';
import { useOpenRestaurant } from '@/features/restaurants/navigation';
import { RouteSheet, type RouteTarget } from '@/features/restaurants/route-sheet';
import { useOnlineOnly } from '@/features/shell/offline';

import { plannedTitle } from './planned-title';
import { useOpenCalendarAt } from './today-header';
import { TodayNoteSheet } from './today-note-sheet';

export interface TodayMealsProps {
  shown: ISODate;
  /** "Heute geplant" or "Geplant am Samstag". */
  title: string;
  /** The shown day's plan entries in the order of the day (Tageszeit, then kind). */
  entries: MealPlanEntry[];
  slotNames: Record<string, string>;
  /** "Hinzufügen" of an empty day: the add window for the shown day (spec 0020, REQ-005). */
  onAdd: () => void;
  /** Phone: one row to swipe sideways (D7); wider: a grid with 16:10 photos (AC-010). */
  grid: boolean;
}

/** Phone cards keep one width, so the third of three is cut at the edge (AC-010). */
const PHONE_CARD_WIDTH = 156;
const PHOTO_RATIO = 16 / 10;
const GRID_COLUMNS = 3;
const GRID_GAP = 14;
const ROW_GAP = 12;
/**
 * "Eintrag" stands beside its symbol only on cards at least this wide (Nachtrag 04.12.): one card
 * on a phone (~350 pt) and the grid's columns (from ~210 pt) are; two cards on a phone (~170 pt)
 * and the row (156 pt) are not.
 */
const ENTRY_TEXT_MIN_CARD_WIDTH = 200;
/** The pill "Eintrag" with its 44 pt tap area, at 4 pt from the edge. */
const ENTRY_PILL_ROOM = 4 + 104;
/** A round symbol beside it (Notiz) or in the other corner (Route), at 4 pt from the edge. */
const SYMBOL_ROOM = 44;
/** Air between the pill with its Notiz and "Route", so the two corners never touch. */
const CORNER_AIR = 24;
/** The section's last measured width: a newly drawn day knows it before its first layout. */
let lastSectionWidth = 0;

/** The width of each card for the section's width, as the three layouts below place them. */
function cardWidth(sectionWidth: number, count: number, grid: boolean): number {
  if (grid) return (sectionWidth - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS;
  if (count <= 2) return (sectionWidth - ROW_GAP * (count - 1)) / count;
  return PHONE_CARD_WIDTH;
}

/** True when every card of the day has room for "Eintrag" beside its other symbols. */
function entryTextFits(width: number, symbols: { note: boolean; route: boolean }[]): boolean {
  if (width < ENTRY_TEXT_MIN_CARD_WIDTH) return false;
  return symbols.every(
    (card) =>
      ENTRY_PILL_ROOM +
        (card.note ? SYMBOL_ROOM : 0) +
        (card.route ? CORNER_AIR + SYMBOL_ROOM + 4 : 0) <=
      width,
  );
}

function gridRows(entries: MealPlanEntry[]): MealPlanEntry[][] {
  const rows: MealPlanEntry[][] = [];
  for (let index = 0; index < entries.length; index += GRID_COLUMNS) {
    rows.push(entries.slice(index, index + GRID_COLUMNS));
  }
  return rows;
}

/**
 * The card's Kennzeichen (AC-009): leftovers are a recipe too; free text ("Pizza bestellen") has
 * none, it may be anything. A planned collection reads "Sammlung" (AC-012, spec 0009 AC-022).
 */
function badgeFor(entry: MealPlanEntry, collection: boolean) {
  if (entry.kind === 'text') return undefined;
  const role = collection && entry.kind === 'recipe' ? 'collection' : entryKindRole(entry, {});
  return { ...kindBadge(role), testID: `today-badge-${entry.id}` };
}

/**
 * "Heute geplant" / "Geplant am Samstag" (spec 0011, REQ-002): everything planned for the shown
 * day in the order of the day, each card with kind, Tageszeit, Zusatz, cook and "Route"; from four
 * entries "Kalender ›" opens the day in the calendar (AC-011; spec 0071, REQ-008). An empty day reads "Nichts geplant"
 * with "Hinzufügen" (spec 0020, REQ-005, AC-022), online only.
 */
export function TodayMeals(props: TodayMealsProps) {
  const theme = useTheme();
  const recipesById = useRecipesById();
  const restaurantsById = useRestaurantsById();
  const activitiesById = useActivitiesById();
  const openRecipe = useOpenRecipe();
  const openRestaurant = useOpenRestaurant();
  const openActivity = useOpenActivity();
  const openCalendarAt = useOpenCalendarAt();
  const online = useOnlineOnly();
  const planEntries = usePlanEntries();
  const [routeFor, setRouteFor] = useState<RouteTarget | undefined>();
  const [entryFor, setEntryFor] = useState<MealPlanEntry | undefined>();
  // Spec 0106, REQ-002: under the page of its recipe the window waits hidden, not over it.
  const focused = useIsFocused();
  const allLabel = plannedAllLabel(props.entries.length);
  const titleOf = (entry: MealPlanEntry) =>
    plannedTitle(entry, recipesById, planEntries, restaurantsById, activitiesById);
  const placesOf = (entry: MealPlanEntry) => ({
    restaurant:
      entry.kind === 'restaurant' && entry.restaurantId
        ? restaurantsById[entry.restaurantId]
        : undefined,
    activity:
      entry.kind === 'activity' && entry.activityId ? activitiesById[entry.activityId] : undefined,
  });
  // Measured, not by device: the text shows where every card has room (Nachtrag 04.12.).
  const [fileFor, setFileFor] = useState<{ entryId: Id; file: EntryFile }>();
  const [sectionWidth, setSectionWidth] = useState(lastSectionWidth);
  const entryText =
    sectionWidth > 0 &&
    entryTextFits(
      cardWidth(sectionWidth, props.entries.length, props.grid),
      props.entries.map((entry) => {
        const { restaurant, activity } = placesOf(entry);
        const place = restaurant ?? activity;
        return { note: Boolean(entry.notes), route: place ? showsRoute(place) : false };
      }),
    );

  const card = (entry: MealPlanEntry) => {
    const slotName = props.slotNames[entry.slotId] ?? '';
    const { restaurant, activity } = placesOf(entry);
    if (restaurant) {
      return (
        <PlannedCard
          entry={entry}
          // "Vormittag · 10:30": the time of a restaurant or activity (spec 0021, AC-035).
          kicker={withTime(slotName, entryTime(entry), entryEndTime(entry))}
          title={titleOf(entry)}
          meta={restaurant.cuisine}
          onPress={() => openRestaurant(restaurant.id)}
          onEntry={() => setEntryFor(entry)}
          onFile={(file) => setFileFor({ entryId: entry.id, file })}
          entryText={entryText}
          corner={
            // Only with a map link (spec 0036, AC-018).
            showsRoute(restaurant) ? (
              <RouteButton entryId={entry.id} onPress={() => setRouteFor(restaurant)} />
            ) : undefined
          }
        />
      );
    }
    if (entry.kind === 'activity') {
      return (
        <ActivityCard
          entry={entry}
          activity={activity}
          title={titleOf(entry)}
          slotName={slotName}
          onPress={activity ? () => openActivity(activity.id) : undefined}
          onEntry={() => setEntryFor(entry)}
          onFile={(file) => setFileFor({ entryId: entry.id, file })}
          entryText={entryText}
          onRoute={
            activity && showsRoute(activity)
              ? () =>
                  setRouteFor({
                    name: activity.name,
                    address: activity.address,
                    location: activity.location,
                    placeName: activity.placeName,
                  })
              : undefined
          }
        />
      );
    }
    const recipe = entry.recipeId ? recipesById[entry.recipeId] : undefined;
    return (
      <MealCard
        entry={entry}
        recipe={recipe}
        title={titleOf(entry)}
        slotName={slotName}
        onPress={recipe ? () => openRecipe(recipe.id) : undefined}
        onEntry={() => setEntryFor(entry)}
        onFile={(file) => setFileFor({ entryId: entry.id, file })}
        entryText={entryText}
      />
    );
  };

  return (
    <Section
      title={props.title}
      testID="today-meals"
      action={
        allLabel ? (
          <Button
            label={allLabel}
            variant="link"
            size="sm"
            onPress={() => openCalendarAt(props.shown)}
            testID="today-meals-all"
          />
        ) : undefined
      }
    >
      <View
        onLayout={(event) => {
          lastSectionWidth = event.nativeEvent.layout.width;
          setSectionWidth(lastSectionWidth);
        }}
      >
        {props.entries.length === 0 ? (
          <View testID="today-meals-empty" style={{ gap: 4, alignItems: 'flex-start' }}>
            <Text color="muted">Nichts geplant</Text>
            <Button
              label="Hinzufügen"
              icon="plus"
              variant="link"
              size="sm"
              disabled={online.disabled}
              hint={online.hint}
              onPress={props.onAdd}
              testID="today-add"
            />
          </View>
        ) : props.grid ? (
          <View style={{ gap: GRID_GAP }}>
            {gridRows(props.entries).map((row) => (
              <View key={row[0]?.id} style={{ flexDirection: 'row', gap: GRID_GAP }}>
                {Array.from({ length: GRID_COLUMNS }, (_, index) => {
                  const entry = row[index];
                  // Empty places keep the columns of a shorter last row in line.
                  return entry ? (
                    <View key={entry.id} style={{ flex: 1, minWidth: 0 }}>
                      {card(entry)}
                    </View>
                  ) : (
                    <View key={`empty-${index}`} style={{ flex: 1 }} />
                  );
                })}
              </View>
            ))}
          </View>
        ) : props.entries.length <= 2 ? (
          // One or two fill the width, so a title is not cut (review 03.12., finding 38).
          <View testID="today-meals-row" style={{ flexDirection: 'row', gap: ROW_GAP }}>
            {props.entries.map((entry) => (
              <View key={entry.id} style={{ flex: 1, minWidth: 0 }}>
                {card(entry)}
              </View>
            ))}
          </View>
        ) : (
          // The row bleeds to the screen edge, so a cut card reads as "there is more" (D7). A new
          // row per day: after a swipe it starts at its beginning, without scrolling back
          // (Nachtrag 04.12.).
          <ScrollView
            key={props.shown}
            horizontal
            showsHorizontalScrollIndicator={false}
            testID="today-meals-row"
            style={{ marginHorizontal: -theme.shape.gutter }}
            contentContainerStyle={{ gap: ROW_GAP, paddingHorizontal: theme.shape.gutter }}
          >
            {props.entries.map((entry) => (
              <View key={entry.id} style={{ width: PHONE_CARD_WIDTH }}>
                {card(entry)}
              </View>
            ))}
          </ScrollView>
        )}
      </View>
      {routeFor ? (
        <RouteSheet restaurant={routeFor} visible onClose={() => setRouteFor(undefined)} />
      ) : null}
      {fileFor ? (
        // Here and not in its card: a sync that adds a meal lays the cards out anew, and the ticket
        // held up at the door must not close with it (spec 0238).
        <EntryFileViewer
          entryId={fileFor.entryId}
          file={fileFor.file}
          onClose={() => setFileFor(undefined)}
        />
      ) : null}
      {entryFor?.series ? (
        // Spec 0082, REQ-003: a Termin of a series is no plan entry; it opens its own window, as
        // in the calendar (spec 0041), where it is also rated (spec 0079, AC-015).
        <SeriesOccurrenceSheet
          key={entryFor.id}
          seriesId={entryFor.series.seriesId}
          on={entryFor.series.on}
          onClose={() => setEntryFor(undefined)}
          suspended={!focused}
        />
      ) : entryFor ? (
        <EntrySheet
          key={entryFor.id}
          entryId={entryFor.id}
          weekDates={weekDates(entryFor.date ?? props.shown)}
          onClose={() => setEntryFor(undefined)}
          suspended={!focused}
        />
      ) : null}
    </Section>
  );
}

/**
 * A planned entry: photo 16:10 with the kind over its corner, Tageszeit, title and one line of
 * detail. Kicker, two title lines and the meta line keep their space, so every card has the same
 * height and the page below never moves (AC-010).
 */
function PlannedCard(props: {
  entry: MealPlanEntry;
  kicker: string;
  title: string;
  meta?: ReactNode;
  /** A planned collection: Kennzeichen "Sammlung". */
  collection?: boolean;
  onPress?: () => void;
  /** Opens the calendar entry: guests, Notiz, Rhythmus (spec 0074, REQ-002). */
  onEntry?: () => void;
  /** Opens its only PDF (spec 0238). */
  onFile: (file: EntryFile) => void;
  /** "Eintrag" beside the symbol: the card has room for it. */
  entryText?: boolean;
  corner?: ReactNode;
}) {
  const theme = useTheme();
  const hover = useHover();
  const badge = badgeFor(props.entry, props.collection === true);
  const [noteOpen, setNoteOpen] = useState(false);
  const files = props.entry.files ?? [];
  const note = props.entry.notes;
  const content = (hovered: boolean) => (
    <Surface
      padding={0}
      style={[
        { overflow: 'hidden', flex: 1 },
        hovered ? { backgroundColor: theme.colors.surfaceSunken } : null,
      ]}
    >
      <View>
        <EntryPicture entry={props.entry} aspectRatio={PHOTO_RATIO} radius={0} />
        {badge ? (
          <View style={{ position: 'absolute', bottom: 8, left: 8 }}>
            <Badge label={badge.label} icon={badge.icon} testID={badge.testID} />
          </View>
        ) : null}
      </View>
      <View style={{ padding: 12, paddingTop: 10, gap: 2 }}>
        <Text variant="caption" color="muted" numberOfLines={1}>
          {props.kicker}
        </Text>
        <Text
          variant="cardTitle"
          numberOfLines={2}
          // Whole words only, too long ones cut with "…" (spec 0057, REQ-004). Spec 0215, REQ-011
          // (A14-03): "Kichererbsen-" a pixel wider than three cards' line breaks after its
          // hyphen; Chrome cut line 1 to "Kichererbse…" and went on with "Eintopf".
          wholeWords
          hangingHyphens
          style={{ minHeight: theme.type.cardTitle.lineHeight * 2 }}
        >
          {props.title}
        </Text>
        <View style={{ minHeight: theme.type.caption.lineHeight + 4, justifyContent: 'center' }}>
          {typeof props.meta === 'string' ? (
            <Text variant="caption" color="muted" numberOfLines={1}>
              {props.meta}
            </Text>
          ) : (
            props.meta
          )}
        </View>
      </View>
    </Surface>
  );
  return (
    <View style={{ flex: 1 }}>
      {props.onPress ? (
        <Pressable
          testID={`today-meal-${props.entry.id}`}
          accessibilityRole="button"
          accessibilityLabel={badge ? `${props.title}, ${badge.label}` : props.title}
          onPress={props.onPress}
          style={(state) => [
            {
              flex: 1,
              opacity: state.pressed ? 0.75 : 1,
              borderRadius: theme.shape.radius.card,
            },
            keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
          ]}
        >
          {/* Like the tiles under the mouse (spec 0076, REQ-003). */}
          {(state) => content(hover((state as { hovered?: boolean }).hovered))}
        </Pressable>
      ) : (
        <View testID={`today-meal-${props.entry.id}`} style={{ flex: 1 }}>
          {content(false)}
        </View>
      )}
      {/* Never inside the pressable card: a button in a button is invalid on the web. */}
      {props.corner ? (
        <View style={{ position: 'absolute', top: 4, right: 4 }}>{props.corner}</View>
      ) : null}
      {props.onEntry ? (
        <View style={{ position: 'absolute', top: 4, left: 4, flexDirection: 'row' }}>
          <CircleButton
            icon="calendar-days"
            label="Eintrag öffnen"
            text={props.entryText ? 'Eintrag' : undefined}
            onPress={props.onEntry}
            testID={`today-entry-${props.entry.id}`}
          />
          {note ? (
            <CircleButton
              icon="sticky-note"
              label="Notiz anzeigen"
              onPress={() => setNoteOpen(true)}
              testID={`today-note-${props.entry.id}`}
            />
          ) : null}
        </View>
      ) : null}
      {/* Spec 0238, AC-017: the PDFs in the photo's free corner. A single one opens at once (the
          ticket at the door), several are chosen in the entry's window. */}
      {files.length > 0 ? (
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            aspectRatio: PHOTO_RATIO,
            alignItems: 'flex-end',
            justifyContent: 'flex-end',
            padding: 4,
          }}
        >
          <CircleButton
            icon="paperclip"
            label={files.length === 1 ? 'PDF öffnen' : `${files.length} PDFs`}
            onPress={() => {
              const [file] = files;
              if (file && files.length === 1) props.onFile(file);
              else props.onEntry?.();
            }}
            testID={`today-files-${props.entry.id}`}
          />
        </View>
      ) : null}
      {note && noteOpen ? (
        <TodayNoteSheet
          entryId={props.entry.id}
          series={props.entry.series}
          title={props.title}
          note={note}
          onEntry={
            props.onEntry
              ? () => {
                  setNoteOpen(false);
                  props.onEntry?.();
                }
              : undefined
          }
          onClose={() => setNoteOpen(false)}
        />
      ) : null}
    </View>
  );
}

/**
 * "Route" over the photo (review D, 28.11.: the text button floated without a background): a
 * round map pin on the card's surface like the heart and bookmark of the tiles (spec 0041,
 * AC-017), 44 pt to tap.
 */
function RouteButton(props: { entryId: string; onPress: () => void }) {
  return (
    <CircleButton
      icon="map-pin"
      label="Route"
      onPress={props.onPress}
      testID={`today-route-${props.entryId}`}
    />
  );
}

/**
 * A round symbol on the card's photo, 34 pt on the surface, 44 pt to tap; with `text` a pill that
 * names it ("Eintrag", review 03.12., finding 38).
 */
function CircleButton(props: {
  icon: IconName;
  label: string;
  text?: string;
  onPress: () => void;
  testID: string;
}) {
  const theme = useTheme();
  // A bare symbol says what it is with a mouse (spec 0205, REQ-010, D12-04); "Eintrag" says it.
  const { onTarget, hoverProps, tooltip } = useTooltip(
    props.text ? undefined : props.label,
    props.testID,
    true,
  );
  return (
    <>
      <Pressable
        ref={onTarget}
        testID={props.testID}
        accessibilityRole="button"
        accessibilityLabel={props.label}
        {...hoverProps}
        onPress={props.onPress}
        style={(state) => ({
          minWidth: 44,
          height: 44,
          paddingHorizontal: props.text ? 5 : 0,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: state.pressed ? 0.6 : 1,
        })}
      >
        <View
          style={{
            minWidth: 34,
            height: 34,
            borderRadius: 17,
            flexDirection: 'row',
            gap: 6,
            paddingHorizontal: props.text ? 10 : 0,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.colors.surface,
          }}
        >
          <Icon name={props.icon} size={18} color="text" />
          {props.text ? <Text variant="smallStrong">{props.text}</Text> : null}
        </View>
      </Pressable>
      {tooltip}
    </>
  );
}

/** An activity: its own photo, "Bouldern (Boulderhalle Ost)", the place (AC-009). */
function ActivityCard(props: {
  entry: MealPlanEntry;
  activity?: Activity;
  title: string;
  slotName: string;
  onPress?: () => void;
  onEntry?: () => void;
  /** Opens its only PDF (spec 0238). */
  onFile: (file: EntryFile) => void;
  /** "Eintrag" beside the symbol: the card has room for it. */
  entryText?: boolean;
  /** Only when the activity has a place. */
  onRoute?: () => void;
}) {
  const { entry, activity } = props;
  return (
    <PlannedCard
      entry={entry}
      // "Vormittag · 10:00–12:00" (spec 0096, AC-001), as at a restaurant.
      kicker={withTime(props.slotName, entryTime(entry), entryEndTime(entry))}
      title={props.title}
      meta={activity?.placeName ?? activity?.address}
      onPress={props.onPress}
      onEntry={props.onEntry}
      onFile={props.onFile}
      entryText={props.entryText}
      corner={
        props.onRoute ? <RouteButton entryId={entry.id} onPress={props.onRoute} /> : undefined
      }
    />
  );
}

function MealCard(props: {
  entry: MealPlanEntry;
  recipe?: Recipe;
  title: string;
  slotName: string;
  onPress?: () => void;
  onEntry?: () => void;
  /** Opens its only PDF (spec 0238). */
  onFile: (file: EntryFile) => void;
  /** "Eintrag" beside the symbol: the card has room for it. */
  entryText?: boolean;
}) {
  const { entry, recipe } = props;
  const membersById = useMembersById();
  const me = useCurrentMemberId();
  const planEntries = usePlanEntries();
  const collection = recipe?.kind === 'collection';
  const cook = entry.cookId ? membersById[entry.cookId] : undefined;
  const leftovers = entry.kind === 'leftovers';
  const source = leftovers
    ? planEntries.find((candidate) => candidate.id === entry.leftoversOfEntryId)
    : undefined;

  const kicker = leftovers
    ? `${props.slotName} · Reste`
    : recipe?.totalMinutes !== undefined
      ? `${props.slotName} · ${recipe.totalMinutes} Min`
      : props.slotName;

  const meta = cook ? (
    <Row gap={6} style={{ minWidth: 0 }}>
      <Avatar name={cook.name} color={cook.color} size="xs" />
      <Text variant="caption" color="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
        {/* Spec 0208, REQ-007 (Z13-05): the own name is "Du", as in comments and ratings. */}
        {cook.id === me ? 'Du kochst' : `${cook.name} kocht`}
      </Text>
    </Row>
  ) : source?.date ? (
    `von ${weekdayName(source.date)}`
  ) : undefined;

  return (
    <PlannedCard
      entry={entry}
      kicker={kicker}
      title={props.title}
      meta={meta}
      collection={collection}
      onPress={props.onPress}
      onEntry={props.onEntry}
      onFile={props.onFile}
      entryText={props.entryText}
    />
  );
}

function weekdayName(date: ISODate): string {
  return formatLongDate(date).split(',')[0] ?? '';
}
