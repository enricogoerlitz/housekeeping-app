import {
  tripEndLabel,
  dateRangeLabel,
  dragSourceKey,
  entryCountRole,
  entryKindRole,
  lineTooltip,
  stripeLabel,
  type TripStripe,
  householdItemTitle,
  type HouseholdRowItem,
  type Id,
  type MealPlanEntry,
  type Member,
  formatAverage,
  visitAverage,
} from '@housekeeping/core';
import {
  ariaRef,
  AvatarStack,
  Checkbox,
  hatchStyle,
  Icon,
  PersonDot,
  KindLine,
  RowTransition,
  Text,
  toast,
  useDragSource,
  useTheme,
  withAlpha,
} from '@housekeeping/ui';
import { useState } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';

import { useChoreCheckWindow } from '@/features/chores/chore-check-list';
import { DoneEntrySheet } from '@/features/chores/done-entry-sheet';
import { AnswerText } from '@/features/ai-agent/agent-answer-text';
import { entryReminderLabels, ReminderBell } from '@/features/meal-plan/reminder-bell';
import { AverageRating } from '@/features/shell/household-rating';
import { OFFLINE_EDIT_HINT, useOnlineOnly } from '@/features/shell/offline';

import { stripeWho, type CalendarData, type CalendarTraining } from './calendar-data';
import { LIFTED_OPACITY, useCalendarDrag } from './calendar-drag';

/** Corners of a day's field in the week and of a day's tile in the month (spec 0021, REQ-002). */
export const CELL_RADIUS = 6;

// Member colours come from the data; a stripe of one person is tinted with them at this opacity
// (spec 0010, REQ-009: "zart in ihrer Mitgliederfarbe").
const TINT_ALPHA = '2E';

/** Edge and fill of a stripe: one person in her colour, several or the household neutral. */
export function useStripeColors(stripe: TripStripe, membersById: Record<Id, Member>) {
  const theme = useTheme();
  const only = stripe.memberIds.length === 1 ? membersById[stripe.memberIds[0] ?? ''] : undefined;
  return only
    ? { edge: only.color, fill: `${only.color}${TINT_ALPHA}` }
    : { edge: theme.colors.textMuted, fill: theme.colors.surfaceSunken };
}

// The lines of a draft's hatching (spec 0030, Entscheidung 6): the stripe's colour, light enough
// that the text over it stays readable.
export const HATCH_ALPHA = '4D';

/** The surface of a stripe: its soft fill, hatched for a draft (spec 0030, REQ-004). */
export function stripeSurface(colors: { edge: string; fill: string }, draft: boolean): ViewStyle {
  return draft
    ? { backgroundColor: colors.fill, ...hatchStyle(withAlpha(colors.edge, HATCH_ALPHA)) }
    : { backgroundColor: colors.fill };
}

/**
 * A thin stripe line (phone week bars, month and overview lines): solid, or dashed for a draft
 * (spec 0030, Entscheidung 6). `side` is where the line is drawn, `width` its thickness.
 */
export function stripeLine(
  edge: string,
  draft: boolean,
  side: 'top' | 'left',
  width: number,
): ViewStyle {
  if (!draft) return { backgroundColor: edge };
  return side === 'top'
    ? { borderTopWidth: width, borderStyle: 'dashed', borderColor: edge }
    : { borderLeftWidth: width, borderStyle: 'dashed', borderColor: edge };
}

/**
 * Screen-reader text of a stripe: "Enrico unterwegs, Urlaub Mallorca, 1.–4. Jan", with a packing
 * list ", mit Packliste" (spec 0012, AC-046).
 */
export function stripeA11y(
  stripe: TripStripe,
  membersById: Record<Id, Member>,
  hasPackingList = false,
): string {
  return [
    `${stripeWho(stripe, membersById)} ${stripe.kind === 'holiday' ? 'im Urlaub' : 'unterwegs'}`,
    stripe.draft ? 'Entwurf' : undefined,
    stripe.note,
    dateRangeLabel(stripe.from, stripe.to),
    hasPackingList ? 'mit Packliste' : undefined,
  ]
    .filter(Boolean)
    .join(', ');
}

/** The name badges of a stripe; the whole household also its symbol. */
export function StripeBadges(props: { stripe: TripStripe; members: Member[] }) {
  const { stripe } = props;
  const people = stripe.household
    ? props.members
    : props.members.filter((member) => stripe.memberIds.includes(member.id));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {stripe.household ? <Icon name="users" size={14} color="muted" /> : null}
      <AvatarStack members={people} size="xs" />
    </View>
  );
}

/**
 * One trip as a stripe: badges, kind, note and end ("(E) Reise · Mallorca · bis Mo 4.1."), the bag
 * icon when it has a packing list. A tap opens its trip (spec 0012, AC-016, AC-046).
 */
export function TripStripeView(props: {
  stripe: TripStripe;
  data: CalendarData;
  onPress: (stripe: TripStripe) => void;
  /** Desktop: " · " between note and end; phones and lists: a space. */
  separator?: string;
  /** Desktop week: the stripe runs on beyond the shown days. */
  continuesBefore?: boolean;
  continuesAfter?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  const { stripe, data } = props;
  const colors = useStripeColors(stripe, data.membersById);
  const draft = stripe.draft ? 'Entwurf · ' : '';
  const text = `${draft}${stripeLabel(stripe)}${props.separator ?? ' '}${tripEndLabel(stripe.to)}`;
  const testID = props.testID ?? `trip-stripe-${stripe.tripId}`;
  const packing = data.hasPackingList(stripe);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={stripeA11y(stripe, data.membersById, packing)}
      accessibilityHint="Eintrag öffnen"
      ref={ariaRef({ 'aria-description': 'Eintrag öffnen' })}
      onPress={() => props.onPress(stripe)}
      style={(state) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 26,
        paddingHorizontal: 6,
        borderRadius: 4,
        borderTopLeftRadius: props.continuesBefore ? 0 : 4,
        borderBottomLeftRadius: props.continuesBefore ? 0 : 4,
        borderTopRightRadius: props.continuesAfter ? 0 : 4,
        borderBottomRightRadius: props.continuesAfter ? 0 : 4,
        borderLeftWidth: props.continuesBefore ? 0 : 3,
        borderLeftColor: colors.edge,
        ...stripeSurface(colors, stripe.draft),
        opacity: state.pressed ? 0.7 : 1,
      })}
    >
      <StripeBadges stripe={stripe} members={data.members} />
      <Text variant="caption" numberOfLines={1} style={{ flexShrink: 1, color: theme.colors.text }}>
        {text}
      </Text>
      {packing ? (
        <View testID={`${testID}-bag`}>
          <Icon name="luggage" size={14} color="muted" />
        </View>
      ) : null}
      {props.continuesAfter ? <Icon name="chevron-right" size={14} color="muted" /> : null}
    </Pressable>
  );
}

/**
 * A plan entry as a calendar line: symbol, text and the kind's edge (D19). It can be dragged to
 * another day, Tageszeit or "Vorgemerkt" (spec 0016, REQ-001): held with a finger, pressed and
 * moved with the mouse; its old place stays as a pale outline. Offline nothing lifts and the hint
 * shows (AC-005). For screen readers the action "Verschieben" opens the entry window there.
 * With `withReminder` (week and day panel) a reminder shows as a bell under the text, "Erinnerung
 * Fr 18:00" (spec 0017, REQ-002); the dragged image stays without it, since the day moves.
 */
export function EntryLine(props: {
  entry: MealPlanEntry;
  data: CalendarData;
  onPress: (entry: MealPlanEntry) => void;
  compact?: boolean;
  /** The bell of the entry's reminder under the text (spec 0017): week and day panel only. */
  withReminder?: boolean;
  /** Day and Tageszeit said at the end of the name in the week grid (spec 0218, REQ-011). */
  place?: string;
}) {
  const { entry, data } = props;
  const online = useOnlineOnly();
  const { openMove } = useCalendarDrag();
  const title = data.lineTitleOf(entry);
  const kind = entryKindRole(entry, data.recipesById);
  const size = props.compact ? 'compact' : 'row';
  // Spec 0041: the activity's symbol (AC-005), who is "dabei" (AC-014; spec 0095, REQ-003: also at
  // recipes and restaurants), a Termin of a series.
  const series = entry.series !== undefined;
  const activityIcon = data.activityIconOf(entry);
  const leading = activityIcon ? (
    <Icon name={activityIcon} size={props.compact ? 13 : 15} color="muted" />
  ) : undefined;
  const people = props.compact ? '' : data.peopleOf(entry);
  // Spec 0079, REQ-007: the stars of this time, where the line has room for them.
  const stars = visitAverage(entry, data.today);
  const shownStars = props.compact ? undefined : stars;
  const reminder = props.withReminder
    ? entryReminderLabels(entry, title, data.household.timeZone)
    : undefined;
  const spoken = reminder?.accessibilityLabel ?? title;
  const files = entry.files?.length ?? 0;
  // Spec 0158, REQ-003: who trains here; the month shows only the dots behind the name.
  const trainings = data.trainingsOf(entry);
  const trainingLines =
    trainings.length > 0 && !props.compact ? (
      <TrainingLines trainings={trainings} testID={`entry-${entry.id}-trainings`} />
    ) : undefined;
  const {
    ref,
    props: sourceProps,
    style,
    dragging,
    guardPress,
  } = useDragSource({
    id: dragSourceKey({ kind: 'entry', entryId: entry.id }),
    preview: () => <KindLine kind={kind} title={title} size={size} leading={leading} />,
    // A Termin of a series moves in its window ("Termin verschieben"), not by dragging.
    disabled: online.disabled || series,
    onBlocked: () =>
      toast.show({
        message: series
          ? 'Einen Termin einer Serie verschiebst du in seinem Fenster.'
          : (online.hint ?? OFFLINE_EDIT_HINT),
      }),
  });
  return (
    <View ref={ref} {...sourceProps} style={[style, dragging ? { opacity: LIFTED_OPACITY } : null]}>
      <KindLine
        kind={kind}
        title={title}
        size={size}
        leading={leading}
        trailing={
          props.compact && trainings.length > 0 ? (
            <TrainingDots trainings={trainings} testID={`entry-${entry.id}-training-dots`} />
          ) : undefined
        }
        detail={
          reminder ||
          people ||
          shownStars !== undefined ||
          (series && !props.compact) ||
          trainingLines ? (
            <View>
              {people || series || shownStars !== undefined ? (
                <View
                  style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}
                >
                  {series ? <Icon name="repeat" size={12} color="muted" /> : null}
                  {people ? (
                    <Text variant="caption" color="muted" testID={`entry-people-${entry.id}`}>
                      {people}
                    </Text>
                  ) : null}
                  <AverageRating average={shownStars} testID={`entry-stars-${entry.id}`} />
                </View>
              ) : null}
              {reminder ? (
                <ReminderBell label={reminder.label} testID={`reminder-bell-${entry.id}`} />
              ) : null}
              {trainingLines}
            </View>
          ) : undefined
        }
        onPress={guardPress(() => props.onPress(entry))}
        accessibilityLabel={withPeople(
          spoken,
          data.peopleOf(entry),
          series,
          entry.notes,
          stars === undefined ? undefined : formatAverage(stars),
          trainings.map((training) => training.label),
          props.place,
          files,
        )}
        accessibilityAction={{
          label: 'Verschieben',
          onAction: () => (series ? props.onPress(entry) : openMove(entry)),
        }}
        tooltip={lineTooltip(entryCountRole(entry, data.recipesById), title)}
        // Spec 0071, REQ-011: the Notiz as a symbol and in the tooltip; spec 0096: as Markdown.
        note={entry.notes}
        files={files > 0}
        noteView={
          entry.notes ? (
            <AnswerText
              text={entry.notes}
              streaming={false}
              note
              small
              testID={`entry-${entry.id}-note-text`}
            />
          ) : undefined
        }
        testID={`entry-${entry.id}`}
      />
    </View>
  );
}

/**
 * "Bouldern · 18:00, mit Enrico + 2, Serie, 4,5 Sterne, Notiz: Schuhe leihen" for screen readers.
 */
function withPeople(
  label: string,
  people: string,
  series: boolean,
  notes?: string,
  stars?: string,
  trainings: string[] = [],
  place?: string,
  files = 0,
): string {
  return [
    label,
    people ? `mit ${people}` : undefined,
    series ? 'Serie' : undefined,
    stars ? `${stars} Sterne` : undefined,
    trainings.length > 0 ? `Training: ${trainings.join(', ')}` : undefined,
    place,
    files > 0 ? (files === 1 ? 'mit PDF' : `mit ${files} PDFs`) : undefined,
    notes ? `Notiz: ${notes}` : undefined,
  ]
    .filter(Boolean)
    .join(', ');
}

/** Spec 0158, REQ-003: the person dots of trainings, filled when done, a ring while planned. */
function TrainingDots(props: { trainings: CalendarTraining[]; testID?: string }) {
  return (
    <View testID={props.testID} style={{ flexDirection: 'row', gap: 3, alignItems: 'center' }}>
      {props.trainings.flatMap((training) =>
        training.dots.map((dot) =>
          dot.color ? (
            <PersonDot
              key={dot.id}
              color={dot.color}
              hollow={dot.planned}
              size={8}
              testID={`calendar-training-dot-${dot.id}`}
            />
          ) : null,
        ),
      )}
    </View>
  );
}

/** Spec 0158, REQ-003: „● Enrico · Push“, one line per group, under the entry. */
function TrainingLines(props: { trainings: CalendarTraining[]; testID: string }) {
  return (
    <View testID={props.testID} style={{ gap: 1, marginTop: 2 }}>
      {props.trainings.map((training) => (
        <View
          key={training.row.lead.id}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
          testID={`calendar-training-${training.row.lead.id}`}
        >
          <TrainingDots trainings={[training]} />
          <Text variant="caption" color="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
            {training.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** "Enrico und Nadja": who a chore line shows, for its name (spec 0218, REQ-010, Y15-05). */
function peopleNames(ids: readonly Id[], data: CalendarData): string | undefined {
  const names = ids.flatMap((id) => data.membersById[id]?.name ?? []);
  if (names.length === 0) return undefined;
  return names.length === 1
    ? names[0]
    : `${names.slice(0, -1).join(', ')} und ${names[names.length - 1] ?? ''}`;
}

function People(props: { ids: Id[]; data: CalendarData }) {
  const people = props.ids.flatMap((id) => props.data.membersById[id] ?? []);
  return people.length > 0 ? <AvatarStack members={people} size="xs" /> : null;
}

/**
 * A booked chore: ✓. A tap offers „Zurücknehmen“ or „Im Verlauf öffnen“ (spec 0035, REQ-001) and,
 * while the chore exists, „Aufgabe öffnen“ for the chore window.
 */
function ChoreLine(props: {
  item: HouseholdRowItem;
  data: CalendarData;
  compact?: boolean;
  peopleBelow?: boolean;
  /** Day and Tageszeit said at the end of the name in the week grid (spec 0218, REQ-011). */
  place?: string;
  onOpenChore: (choreId: Id) => void;
}) {
  const { item } = props;
  const doneBy = peopleNames(item.memberIds, props.data);
  const [doneOpen, setDoneOpen] = useState(false);
  const people = <People ids={item.memberIds} data={props.data} />;
  const choreId = props.data.chores.some((chore) => chore.id === item.choreId)
    ? item.choreId
    : undefined;
  const onPress =
    item.eventId !== undefined
      ? () => setDoneOpen(true)
      : choreId === undefined
        ? undefined
        : () => props.onOpenChore(choreId);
  return (
    <>
      <KindLine
        kind="chore"
        title={householdItemTitle(item)}
        quiet
        dashed={item.approximate}
        size={props.compact ? 'compact' : 'row'}
        leading={<Icon name="check" size={14} color="muted" />}
        trailing={props.peopleBelow ? undefined : people}
        detail={props.peopleBelow ? people : undefined}
        onPress={onPress}
        tooltip={lineTooltip('chore', householdItemTitle(item))}
        accessibilityLabel={[
          doneBy
            ? `Erledigt von ${doneBy}: ${householdItemTitle(item)}`
            : `Erledigt: ${householdItemTitle(item)}`,
          props.place,
        ]
          .filter(Boolean)
          .join(', ')}
        testID={`chore-occ-${item.key}`}
      />
      {doneOpen && item.eventId !== undefined ? (
        <DoneEntrySheet
          eventId={item.eventId}
          onClose={() => setDoneOpen(false)}
          onOpenChore={choreId === undefined ? undefined : () => props.onOpenChore(choreId)}
        />
      ) : null}
    </>
  );
}

/**
 * The household row of one day (spec 0021, REQ-016): every chore that is due or planned can be
 * checked on any day, also a future one, with the one chore check window of „Anstehend“ and „Zu
 * tun“ (spec 0011, REQ-005); 2 s after the last tap it is booked as done today, as on „Haushalt“
 * (AC-042). Leaving the calendar books at once; a refusal brings the box back with the hint, e.g.
 * „Nadja war schneller (10:02)“. A tap on the name opens the chore window (AC-043). Offline the
 * boxes are greyed out (spec 0010, AC-020); booked chores stand with ✓.
 */
export function HouseholdDay(props: {
  items: HouseholdRowItem[];
  data: CalendarData;
  compact?: boolean;
  /** The avatars under the title, so a narrow column gives the title its whole width (REQ-033). */
  peopleBelow?: boolean;
  /** The day said at the end of every name in the week grid (spec 0218, REQ-011, Y15-06). */
  place?: string;
  onOpenChore: (choreId: Id) => void;
}) {
  const online = useOnlineOnly();
  const choreOf = (item: HouseholdRowItem) =>
    item.status === 'done'
      ? undefined
      : props.data.chores.find((chore) => chore.id === item.choreId);
  const due = props.items.filter((item) => choreOf(item) !== undefined);
  const rest = props.items.filter((item) => choreOf(item) === undefined);
  const itemOf = new Map(due.map((item) => [item.choreId ?? '', item]));
  // In the order of the household row.
  const dueChores = due.flatMap((item) => choreOf(item) ?? []);
  const check = useChoreCheckWindow(dueChores);
  return (
    <>
      {check.rows.map((chore) => {
        const item = itemOf.get(chore.id);
        if (!item) return null;
        const checked = check.isChecked(chore);
        const people = <People ids={item.memberIds} data={props.data} />;
        // Why it stands on this day (spec 0080, REQ-003): written out in the day window; the narrow
        // columns show a symbol and say it on hover.
        const reasons = item.reasons?.join('\n');
        const narrow = props.compact || props.peopleBelow;
        const detail = props.peopleBelow ? (
          reasons ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {people}
              <View testID={`chore-occ-${item.key}-moved`}>
                <Icon name="alarm-clock" size={14} color="muted" />
              </View>
            </View>
          ) : (
            people
          )
        ) : reasons && !narrow ? (
          <Text variant="caption" color="muted" testID={`chore-occ-${item.key}-reasons`}>
            {reasons}
          </Text>
        ) : undefined;
        return (
          <RowTransition key={item.key}>
            <KindLine
              kind="chore"
              title={householdItemTitle(item)}
              quiet
              struck={checked}
              dashed={item.approximate}
              size={props.compact ? 'compact' : 'row'}
              beside={
                <Checkbox
                  checked={checked}
                  label={`${item.title} erledigt`}
                  disabled={online.disabled}
                  onChange={() => check.toggle(chore)}
                  testID={`chore-check-${chore.id}`}
                />
              }
              trailing={props.peopleBelow ? undefined : people}
              detail={detail}
              onPress={() => props.onOpenChore(chore.id)}
              tooltip={lineTooltip('chore', householdItemTitle(item))}
              hoverText={reasons}
              // Spec 0218, REQ-010/REQ-011 (Y15-05, Y15-06): who does it, and the day in the grid.
              accessibilityLabel={[
                householdItemTitle(item),
                peopleNames(item.memberIds, props.data),
                ...(item.reasons ?? []),
                props.place,
                'Details',
              ]
                .filter(Boolean)
                .join(', ')}
              testID={`chore-occ-${item.key}`}
            />
          </RowTransition>
        );
      })}
      {rest.map((item) => (
        <ChoreLine
          key={item.key}
          item={item}
          data={props.data}
          compact={props.compact}
          peopleBelow={props.peopleBelow}
          place={props.place}
          onOpenChore={props.onOpenChore}
        />
      ))}
    </>
  );
}
