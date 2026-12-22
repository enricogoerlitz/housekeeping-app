import {
  useTrips,
  useActivitiesById,
  useMembers,
  useMembersById,
  useRecipesById,
  useRestaurantsById,
} from '@housekeeping/api';
import {
  tripStripes,
  dayDots,
  monthName,
  overviewSection,
  parseISODate,
  stripeSegment,
  tileEntry,
  weekdayShort,
  type TripStripe,
  type ISODate,
  type KindRole,
  type MealPlanEntry,
} from '@housekeeping/core';
import {
  toast,
  ariaRef,
  Badge,
  Icon,
  KindDot,
  Text,
  useBreakpoint,
  keyboardFocusRing,
  useHover,
  useTheme,
} from '@housekeeping/ui';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { stripeA11y, stripeLine, useStripeColors } from '@/features/calendar/calendar-parts';
import { stripeWho } from '@/features/calendar/calendar-data';
import { EntryPicture } from '@/features/meal-plan/entry-picture';
import { usePlanEntriesWithSeries } from '@/features/meal-plan/series-entries';
import { KIND_LABELS } from '@/features/meal-plan/kind-badges';
import { OFFLINE_EDIT_HINT, useOnlineOnly } from '@/features/shell/offline';

import { dayStripLabel } from './day-strip-label';
import { plannedTitle } from './planned-title';

type PressState = { pressed: boolean; hovered?: boolean; focused?: boolean };

/** The picture of a tile; the "+" of an empty day lies exactly over it. */
const TILE_PICTURE_RATIO = 1.2;
/** Narrower, "Heute" and the number no longer fit side by side in a tile. */
const NARROW_TILE = 70;
const TILE_PADDING = 8;
const TILE_GAP = 6;
/** One trip line below the days. */
const STRIPE_HEIGHT = 4;

export interface DayStripProps {
  shown: ISODate;
  today: ISODate;
  slotOrder: string[];
  /** Desktop: tiles with the most important entry of the day and "+3" (REQ-003). */
  tiles: boolean;
  /** A tap on a day shows the whole page for that day (D6, AC-021). */
  onSelect: (date: ISODate) => void;
  /** "+" of an empty tile: choose the day and open the add window (REQ-005, AC-020). */
  onAdd: (date: ISODate) => void;
}

/**
 * The Tagesleiste of the "Übersicht" (spec 0020, REQ-001): the seven days of the shown day's
 * Abschnitt (yesterday to today + 5 in today's), up to three dots per day in the colours of the
 * kinds and trips as stripes below (AC-004); on desktop tiles.
 */
export function DayStrip(props: DayStripProps) {
  const trips = useTrips();
  const members = useMembers();
  const { isPhone } = useBreakpoint();
  const section = overviewSection(props.shown, props.today);
  // Spec 0041: the Termine of the series of these days too.
  const entries = usePlanEntriesWithSeries(section.from, section.to);
  const stripes = tripStripes(trips, members).flatMap((stripe) => {
    const segment = stripeSegment(stripe, section.from, section.to);
    return segment ? [{ stripe, start: segment.start, end: segment.end }] : [];
  });
  const reserve = isPhone && !props.tiles;
  const membersById = useMembersById();
  // Spec 0205, REQ-005 (Y12-05): each day names the trips that touch it.
  const tripsOn = (date: ISODate) => [
    ...new Set(
      stripes
        .filter(({ stripe }) => stripe.from <= date && date <= stripe.to)
        .map(({ stripe }) =>
          [
            `${stripeWho(stripe, membersById)} ${stripe.kind === 'holiday' ? 'im Urlaub' : 'unterwegs'}`,
            stripe.note ? `(${stripe.note})` : undefined,
            stripe.draft ? 'Entwurf' : undefined,
          ]
            .filter(Boolean)
            .join(' '),
        ),
    ),
  ];

  return (
    // On phones it ends the bar at the top; no gap of its own below it (review 03.12., 38).
    <View testID="today-week" style={{ marginBottom: props.tiles ? 28 : isPhone ? 0 : 20 }}>
      <View style={{ flexDirection: 'row', gap: props.tiles ? 10 : 0 }}>
        {section.dates.map((date) =>
          props.tiles ? (
            <DayTile key={date} date={date} {...props} entries={entries} trips={tripsOn(date)} />
          ) : (
            <DayColumn key={date} date={date} {...props} entries={entries} trips={tripsOn(date)} />
          ),
        )}
      </View>
      {/* Phones keep the room of one trip line in every week, so swiping into a week with a trip
          moves nothing below the Tagesleiste (spec 0089, REQ-002). */}
      {stripes.length > 0 || reserve ? (
        <View style={{ gap: 3, marginTop: 6, minHeight: reserve ? STRIPE_HEIGHT : 0 }}>
          {stripes.map((item) => (
            <StripeLine key={item.stripe.key} {...item} days={section.dates.length} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

interface DayProps extends DayStripProps {
  date: ISODate;
  entries: MealPlanEntry[];
  /** The trips touching the day, for its name: "Ganzer Haushalt unterwegs". */
  trips: string[];
}

/** "Für Montag, 21. Dezember hinzufügen": the long form of a day for the "+" of an empty tile. */
function dayName(date: ISODate, today: ISODate): string {
  const parsed = parseISODate(date);
  return `${date === today ? 'heute, ' : ''}${weekdayShort(date)} ${parsed.getDate()}. ${monthName(parsed.getMonth())}`;
}

/**
 * The name starts with the visible text (Spec 0194, REQ-009, Y11-10) and says the date once, the
 * further entries in words and the trips (spec 0205, REQ-005); "gewählt" is aria-pressed.
 */
function dayLabel(
  props: DayProps,
  dots: KindRole[],
  shown: { head: string; title?: string; more?: number },
): string {
  return dayStripLabel({
    head: shown.head,
    day: String(parseISODate(props.date).getDate()),
    month: monthName(parseISODate(props.date).getMonth()),
    title: shown.title,
    more: shown.more ?? 0,
    kinds: dots.map((role) => KIND_LABELS[role]).join(', '),
    trips: props.trips,
  });
}

/** Phone: weekday, date in a circle (filled when chosen, ringed for today), the kinds' dots. */
function DayColumn(props: DayProps) {
  const theme = useTheme();
  const hover = useHover();
  const recipesById = useRecipesById();
  const { date } = props;
  const dots = dayDots(props.entries, date, recipesById);
  const selected = date === props.shown;
  const isToday = date === props.today;
  return (
    <Pressable
      testID={`today-week-${date}`}
      accessibilityRole="button"
      accessibilityLabel={dayLabel(props, dots, {
        head: weekdayShort(date),
        title: isToday ? 'heute' : undefined,
      })}
      aria-pressed={selected}
      onPress={() => props.onSelect(date)}
      // Hover only with a mouse, the ring only with the keyboard (spec 0019, REQ-002, REQ-003).
      style={(state) => [
        {
          flex: 1,
          alignItems: 'center',
          gap: 4,
          paddingVertical: 4,
          minHeight: 64,
          borderRadius: theme.shape.radius.control,
          opacity: state.pressed ? 0.7 : 1,
        },
        hover((state as PressState).hovered)
          ? { backgroundColor: theme.colors.surfaceSunken }
          : null,
        keyboardFocusRing(theme, (state as PressState).focused),
      ]}
    >
      <Text variant="caption" color={isToday ? 'accent' : 'muted'}>
        {weekdayShort(date)}
      </Text>
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 17,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: selected ? theme.colors.text : 'transparent',
          borderWidth: isToday && !selected ? 1.5 : 0,
          borderColor: theme.colors.accent,
        }}
      >
        <Text
          variant="smallStrong"
          style={{ color: selected ? theme.colors.bg : theme.colors.text }}
        >
          {String(parseISODate(date).getDate())}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 3, height: 8, alignItems: 'center' }}>
        {dots.map((role) => (
          <View key={role} testID={`today-week-${date}-dot-${role}`}>
            <KindDot kind={role} size={6} />
          </View>
        ))}
      </View>
    </Pressable>
  );
}

/**
 * Desktop: a tile with the picture and title of the day's most important entry and "+3"
 * (REQ-003, REQ-004); an empty day shows "+" (REQ-005), which opens the add window. A tap
 * anywhere else only chooses the day (AC-021).
 */
function DayTile(props: DayProps) {
  const theme = useTheme();
  const hover = useHover();
  const online = useOnlineOnly();
  const recipesById = useRecipesById();
  const restaurantsById = useRestaurantsById();
  const activitiesById = useActivitiesById();
  const { date } = props;
  const { entry, more } = tileEntry(props.entries, date, props.slotOrder, recipesById);
  const dots = dayDots(props.entries, date, recipesById);
  const selected = date === props.shown;
  const isToday = date === props.today;
  const title = entry
    ? plannedTitle(entry, recipesById, props.entries, restaurantsById, activitiesById)
    : undefined;
  // A narrow tile (1100 px) has no room for "Heute" beside the number, nor for "+1" on the picture;
  // the accent still marks today.
  const [width, setWidth] = useState(0);
  const narrow = width > 0 && width < NARROW_TILE;
  const head = isToday && !narrow ? 'Heute' : weekdayShort(date);
  // The "+" lies over the picture, beside the tile's pressable: never a button in a button.
  const pictureTop = TILE_PADDING + theme.type.caption.lineHeight + TILE_GAP;
  return (
    <View
      style={{ flex: 1, minWidth: 0 }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <Pressable
        testID={`today-week-${date}`}
        accessibilityRole="button"
        accessibilityLabel={dayLabel(props, dots, { head, title: title ?? 'frei', more })}
        aria-pressed={selected}
        onPress={() => props.onSelect(date)}
        style={(state) => [
          {
            flex: 1,
            padding: TILE_PADDING,
            gap: TILE_GAP,
            borderRadius: theme.shape.radius.control,
            borderWidth: selected ? 2 : 1,
            borderColor: selected ? theme.colors.accent : theme.colors.border,
            backgroundColor: hover((state as PressState).hovered)
              ? theme.colors.surfaceSunken
              : theme.colors.surface,
            opacity: state.pressed ? 0.7 : 1,
          },
          keyboardFocusRing(theme, (state as PressState).focused),
        ]}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="caption" color={isToday || selected ? 'accent' : 'muted'}>
            {head}
          </Text>
          <Text variant="caption" color={isToday || selected ? 'accent' : 'muted'}>
            {String(parseISODate(date).getDate())}
          </Text>
        </View>
        {entry ? (
          <View>
            <EntryPicture entry={entry} aspectRatio={TILE_PICTURE_RATIO} />
            {more > 0 && !narrow ? (
              <View style={{ position: 'absolute', right: 4, bottom: 4 }}>
                <Badge label={`+${more}`} testID={`today-week-${date}-more`} />
              </View>
            ) : null}
          </View>
        ) : (
          <View
            style={{
              aspectRatio: TILE_PICTURE_RATIO,
              borderRadius: theme.shape.radius.photo,
              borderWidth: 1,
              borderStyle: 'dashed',
              borderColor: theme.colors.border,
            }}
          />
        )}
        <Text
          variant="caption"
          numberOfLines={narrow && more > 0 ? 1 : 2}
          // Not "Kichererb-|sen-…": whole words, a too long one cut with "…" (spec 0057, REQ-004).
          wholeWords
          style={{ minHeight: theme.type.caption.lineHeight * (narrow && more > 0 ? 1 : 2) }}
          testID={`today-week-${date}-title`}
        >
          {title ?? 'frei'}
        </Text>
        {narrow && more > 0 ? (
          <Text variant="caption" color="muted" testID={`today-week-${date}-more`}>
            {`+${more}`}
          </Text>
        ) : null}
      </Pressable>
      {entry ? null : (
        <Pressable
          testID={`today-week-${date}-add`}
          accessibilityRole="button"
          accessibilityLabel={`Für ${dayName(date, props.today)} hinzufügen`}
          accessibilityHint={online.hint}
          // Greyed out offline but still pressable, so a press says why (spec 0031, review U-2).
          ref={ariaRef({
            'aria-description': online.hint,
            'aria-disabled': String(online.disabled),
          })}
          onPress={
            online.disabled
              ? () => toast.show({ message: online.hint ?? OFFLINE_EDIT_HINT })
              : () => props.onAdd(date)
          }
          style={(state) => [
            {
              position: 'absolute',
              top: pictureTop,
              left: TILE_PADDING,
              right: TILE_PADDING,
              aspectRatio: TILE_PICTURE_RATIO,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: theme.shape.radius.photo,
              opacity: online.disabled ? 0.4 : state.pressed ? 0.7 : 1,
            },
            hover((state as PressState).hovered) && !online.disabled
              ? { backgroundColor: theme.colors.surfaceSunken }
              : null,
            keyboardFocusRing(theme, (state as PressState).focused),
          ]}
        >
          <Icon name="plus" size={18} color="muted" />
        </Pressable>
      )}
    </View>
  );
}

/**
 * A trip below the days it covers, in the person's colour (rules of spec 0010); a draft is dashed
 * and carries "Entwurf" under its start (spec 0030, REQ-004).
 */
function StripeLine(props: { stripe: TripStripe; start: number; end: number; days: number }) {
  const membersById = useMembersById();
  const colors = useStripeColors(props.stripe, membersById);
  const left = `${(props.start / props.days) * 100}%` as const;
  return (
    <View
      testID={`today-week-stripe-${props.stripe.tripId}`}
      // A picture with its name, so the label is read (spec 0205, REQ-005, Y12-05).
      role="img"
      accessibilityLabel={stripeA11y(props.stripe, membersById)}
    >
      <View style={{ height: 4 }}>
        <View
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left,
            width: `${((props.end - props.start + 1) / props.days) * 100}%`,
            borderRadius: 2,
            ...stripeLine(colors.edge, props.stripe.draft, 'top', 4),
          }}
        />
      </View>
      {props.stripe.draft ? (
        <View style={{ marginLeft: left, marginTop: 2 }}>
          <Text
            variant="caption"
            color="muted"
            testID={`today-week-stripe-${props.stripe.tripId}-draft`}
          >
            Entwurf
          </Text>
        </View>
      ) : null}
    </View>
  );
}
