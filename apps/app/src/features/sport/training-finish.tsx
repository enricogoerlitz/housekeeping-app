import {
  finishTrainingAndPlan,
  useActivitiesById,
  useActivitySeries,
  useActivitySeriesExceptions,
  useEquipment,
  useExercises,
  useSportTypes,
  useToday,
  useWorkouts,
} from '@housekeeping/api';
import {
  addDays,
  adjustSuggestion,
  bestSetId,
  canAdjust,
  choreDayLabel,
  durationMinutesError,
  elapsedS,
  entryLinkFields,
  exerciseLogType,
  formatDuration,
  trackFormErrors,
  trackFormOf,
  trackFromForm,
  usesTrack,
  formatVolume,
  hasTarget,
  linkCandidates,
  nextPlanDay,
  nextSeriesEntry,
  nextTimeSuggestions,
  NO_LINK,
  PLAN_DAYS_AHEAD,
  planComparison,
  preferredPlanEntry,
  progressionSettings,
  reasonLabel,
  newRouteBests,
  routeStatusText,
  routeSummary,
  routeTitle,
  usesRoutes,
  setsSummary,
  suggestionLabel,
  usesExercises,
  withTime,
  WORKOUT_NOTE_MAX,
  workoutTitle,
  workoutTotals,
  type ISODate,
  type NextSuggestion,
  type PlanMark,
  type Workout,
  type WorkoutLinkFields,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  ChoiceChips,
  GroupLabel,
  Icon,
  IconButton,
  List,
  ListRow,
  Row,
  Stack,
  Surface,
  SwitchRow,
  Text,
  TextField,
  toast,
  type IconName,
} from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { DateChips } from '@/features/chores/date-chips';

import { TrackFields } from './track-fields';
import { useDayEntries, useEntryName } from './workout-calendar';

/** Quick choices of the duration in minutes, as in „Training eintragen“ (spec 0111). */
const QUICK_MINUTES = [30, 45, 60, 90] as const;

/** „Ohne Termin“ among the Termine of the chosen day (spec 0140, Entscheidung 10). */
const NO_ENTRY = 'none';

type MarkColor = 'success' | 'accent' | 'warn' | 'muted';

/** Spec 0140, REQ-005: ✓ „wie geplant“, ↑ „mehr“, ↓ „weniger“, ✕ „ausgelassen“, ＋ „extra“. */
const MARKS: Record<PlanMark, { icon: IconName; color: MarkColor; word?: string }> = {
  as_planned: { icon: 'check', color: 'success' },
  more: { icon: 'arrow-up', color: 'accent', word: 'mehr' },
  less: { icon: 'arrow-down', color: 'warn', word: 'weniger' },
  skipped: { icon: 'x', color: 'muted', word: 'ausgelassen' },
  extra: { icon: 'plus', color: 'accent', word: 'extra' },
  none: { icon: 'check', color: 'muted' },
};

/** A suggestion and how many steps „−“/„+“ moved it (spec 0140, REQ-008). */
interface Adjusted {
  suggestion: NextSuggestion;
  steps: number;
}

/**
 * „Fertig“ (spec 0132, REQ-010; design phone-fertig.png): „Oberkörper · fertig“ with Dauer, Sätze
 * and Volumen, each exercise's summary with the Bestwert mark, then „Dauer in Minuten“ and „Notiz“.
 * Sportarten without exercises get only duration and note (AC-039). With Soll-Sätze each exercise
 * says how it went against the plan, and „Nächstes Mal“ proposes the next Soll with „Einplanen“
 * (spec 0140, REQ-005, REQ-008, REQ-009). „Speichern“ finishes the training; „‹“ goes back into it.
 */
export function TrainingFinish(props: {
  workout: Workout;
  /** Proposed minutes: the time since the start, or up to the last set (REQ-011). */
  minutes: number | undefined;
  onBack: () => void;
  onSaved: () => void;
}) {
  const { workout } = props;
  const sportTypes = useSportTypes();
  const workouts = useWorkouts();
  const catalog = useExercises();
  const equipment = useEquipment();
  const [minutes, setMinutes] = useState(props.minutes === undefined ? '' : String(props.minutes));
  const [note, setNote] = useState(workout.note ?? '');
  // Spec 0139, REQ-003: a Strecke takes distance and time („28:30“) instead of minutes.
  const track = usesTrack(workout, sportTypes);
  const [form, setForm] = useState(() =>
    trackFormOf(workout, proposedTime(workout, props.minutes)),
  );
  const trackErrors = trackFormErrors(form);
  const error = track ? Object.values(trackErrors).find(Boolean) : durationMinutesError(minutes);
  // Entscheidung 15: computed once when „Fertig“ opens, from the cache.
  const [next, setNext] = useState<Adjusted[]>(() =>
    nextTimeSuggestions(workout, workouts, (exercise) =>
      progressionSettings(exercise, catalog, equipment),
    ).map((suggestion) => ({ suggestion, steps: 0 })),
  );
  // Entscheidung 10: „auf Wunsch“ – off until switched on.
  const [planning, setPlanning] = useState(false);
  const plan = usePlanChoice(workout);
  const exercises = usesExercises(workout, sportTypes);
  const planned = workout.exercises.some((exercise) => exercise.sets.some(hasTarget));
  const offerPlan = exercises && workout.memberId !== null && next.length > 0;
  // Spec 0144, REQ-004: a training with Routen shows Tops, Flash and the hardest grade.
  const routes = !exercises && usesRoutes(workout, sportTypes) ? (workout.routes ?? []) : undefined;
  const routeStats = routeSummary(workout);
  const routeBests = new Set(newRouteBests(workouts, workout).map((best) => best.routeId));
  const totals = workoutTotals(workout);
  const title = workoutTitle(workout, sportTypes);

  const adjust = (index: number, direction: 1 | -1) =>
    setNext((current) =>
      current.map((item, at) =>
        at === index
          ? {
              suggestion: adjustSuggestion(item.suggestion, direction),
              steps: item.steps + direction,
            }
          : item,
      ),
    );

  const save = () => {
    if (error !== undefined) return;
    const text = note.trim() === '' ? null : note.trim();
    // Spec 0139: a Strecke takes its time from the form, else the minutes.
    const values = track ? trackFromForm(form, workout.track) : undefined;
    const durationS = values ? values.durationS : Number(minutes.trim()) * 60;
    if (durationS === undefined) return;
    try {
      finishTrainingAndPlan(workout.id, {
        durationS,
        note: text,
        ...(values ? { track: values.track } : {}),
        ...(offerPlan && planning
          ? {
              next: {
                date: plan.date,
                link: plan.link,
                suggestions: next.map((item) => item.suggestion),
              },
            }
          : {}),
      });
    } catch (caught) {
      // Our own refusals are plain errors with German text; a schema error is not for people.
      toast.show({
        message:
          caught instanceof Error && caught.name === 'Error'
            ? caught.message
            : 'Die Änderung ließ sich nicht speichern.',
      });
      return;
    }
    props.onSaved();
  };

  return (
    <Stack gap={20} style={{ flex: 1 }}>
      <Row justify="space-between" gap={8} style={{ minHeight: 44 }}>
        <IconButton
          icon="chevron-left"
          label="Zurück zum Training"
          variant="soft"
          onPress={props.onBack}
          testID="training-finish-back"
        />
        <Text
          variant="bodyStrong"
          numberOfLines={1}
          style={{ flex: 1, textAlign: 'center' }}
          testID="training-finish-title"
        >
          {`${title} · fertig`}
        </Text>
        <Button
          label="Speichern"
          size="sm"
          onPress={save}
          disabled={error !== undefined}
          hint={error}
          testID="training-finish-save"
        />
      </Row>

      {exercises ? (
        <Surface>
          <Row justify="space-between" align="flex-start" gap={12}>
            <Stat label="Dauer" value={error ? '–' : `${minutes.trim()} min`} testID="stat-time" />
            <Stat
              label="Sätze"
              value={`${totals.doneSets} / ${totals.totalSets}`}
              testID="stat-sets"
            />
            <Stat label="Volumen" value={formatVolume(totals.volumeKg)} testID="stat-volume" />
          </Row>
        </Surface>
      ) : null}

      {routes ? (
        <Surface>
          <Row justify="space-between" align="flex-start" gap={12}>
            <Stat
              label="Tops"
              value={`${routeStats.tops} / ${routeStats.routes}`}
              testID="stat-tops"
            />
            <Stat label="Flash" value={String(routeStats.flashes)} testID="stat-flashes" />
            <Stat label="Schwerster" value={routeStats.hardest ?? '–'} testID="stat-hardest" />
          </Row>
        </Surface>
      ) : null}

      {routes && routes.length > 0 ? (
        <List testID="training-finish-routes">
          {routes.map((route, index) => {
            const best = routeBests.has(route.id);
            return (
              <ListRow
                key={route.id}
                title={routeTitle(route, index)}
                subtitle={routeStatusText(route)}
                leading={
                  <Icon
                    name={best ? 'trophy' : 'mountain'}
                    size={20}
                    color={best ? 'accent' : 'muted'}
                  />
                }
                trailing={
                  best ? (
                    <Text variant="smallStrong" color="accent">
                      Bestwert
                    </Text>
                  ) : undefined
                }
                testID={`finish-route-${route.id}`}
              />
            );
          })}
        </List>
      ) : null}

      {exercises && workout.exercises.length > 0 ? (
        <Stack gap={8}>
          {planned ? <GroupLabel>Geplant ↔ gemacht</GroupLabel> : null}
          <List testID="training-finish-exercises">
            {workout.exercises.map((exercise) => {
              const best = bestSetId(workouts, workout, exercise) !== undefined;
              if (planned) {
                const comparison = planComparison(exercise);
                const mark = MARKS[comparison.mark];
                const words = [mark.word, best ? 'Bestwert' : undefined].filter(Boolean);
                return (
                  <ListRow
                    key={exercise.id}
                    title={exercise.name}
                    subtitle={comparison.text}
                    leading={<Icon name={mark.icon} size={20} color={mark.color} />}
                    trailing={
                      words.length > 0 ? (
                        <Text variant="smallStrong" color={mark.color}>
                          {words.join(' · ')}
                        </Text>
                      ) : undefined
                    }
                    testID={`finish-exercise-${exercise.id}`}
                  />
                );
              }
              const done = exercise.sets.filter((set) => set.doneAt);
              return (
                <ListRow
                  key={exercise.id}
                  title={exercise.name}
                  subtitle={
                    done.length > 0
                      ? setsSummary(done, exerciseLogType(exercise))
                      : 'Kein Satz abgehakt'
                  }
                  leading={<Icon name={best ? 'trophy' : 'check'} size={20} color="accent" />}
                  trailing={
                    best ? (
                      <Text variant="smallStrong" color="accent">
                        Bestwert
                      </Text>
                    ) : undefined
                  }
                  testID={`finish-exercise-${exercise.id}`}
                />
              );
            })}
          </List>
        </Stack>
      ) : null}

      {offerPlan ? (
        <View style={{ gap: 8 }} testID="training-finish-next">
          <GroupLabel>Nächstes Mal</GroupLabel>
          <List>
            {next.map((item, index) => (
              <ListRow
                key={`${item.suggestion.name}-${index}`}
                title={item.suggestion.name}
                subtitle={`${suggestionLabel(item.suggestion)} · ${
                  item.steps === 0 ? reasonLabel(item.suggestion) : 'angepasst'
                }`}
                trailing={
                  canAdjust(item.suggestion) ? (
                    <Row gap={8}>
                      <IconButton
                        icon="minus"
                        label={`${item.suggestion.name}: weniger`}
                        variant="soft"
                        onPress={() => adjust(index, -1)}
                        testID={`finish-next-minus-${index}`}
                      />
                      <IconButton
                        icon="plus"
                        label={`${item.suggestion.name}: mehr`}
                        variant="soft"
                        onPress={() => adjust(index, 1)}
                        testID={`finish-next-plus-${index}`}
                      />
                    </Row>
                  ) : undefined
                }
                testID={`finish-next-${index}`}
              />
            ))}
          </List>
          <SwitchRow
            label="Einplanen"
            description={planning ? plan.description : 'Fürs nächste Mal anlegen, mit diesem Soll'}
            value={planning}
            onValueChange={setPlanning}
            testID="training-finish-plan"
          />
          {planning ? <PlanChoice plan={plan} /> : null}
        </View>
      ) : null}

      {track ? (
        <TrackFields
          form={form}
          errors={trackErrors}
          sportKey={workout.sportKey}
          onChange={setForm}
          testID="training-finish-track"
        />
      ) : (
        <Stack gap={8}>
          <TextField
            label="Dauer in Minuten"
            placeholder="z. B. 45"
            value={minutes}
            onChangeText={(value) => setMinutes(value.replace(/[^\d]/g, ''))}
            keyboardType="number-pad"
            maxLength={4}
            error={minutes !== '' ? error : undefined}
            testID="training-finish-minutes"
          />
          <Row wrap gap={8}>
            {QUICK_MINUTES.map((quick) => (
              <Chip
                key={quick}
                label={`${quick} min`}
                selected={minutes === String(quick)}
                onPress={() => setMinutes(String(quick))}
                testID={`training-finish-minutes-${quick}`}
              />
            ))}
          </Row>
        </Stack>
      )}
      <TextField
        label="Notiz (optional)"
        placeholder="z. B. Schulter ok"
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={WORKOUT_NOTE_MAX}
        testID="training-finish-note"
      />
    </Stack>
  );
}

/**
 * AC-014: the time since the start as „28:30“; a proposal of other minutes (the forgotten training,
 * „Fertig um 18:52“) wins.
 */
function proposedTime(workout: Workout, minutes: number | undefined): string {
  const elapsed = elapsedS(workout, Date.now());
  if (minutes === undefined) return elapsed >= 60 ? formatDuration(elapsed) : '';
  return formatDuration(Math.abs(minutes * 60 - elapsed) < 60 ? elapsed : minutes * 60);
}

interface PlanChoiceState {
  today: ISODate;
  date: ISODate;
  setDate: (date: ISODate) => void;
  /** The Termine of the chosen day as chips, „Ohne Termin“ last. */
  options: { value: string; label: string }[];
  chosen: string;
  choose: (value: string) => void;
  link: WorkoutLinkFields;
  /** „Fr 18.12. · McFit 18:00 · nächster Termin der Serie“ in short. */
  description: string;
}

/**
 * Spec 0140, REQ-009 (Entscheidung 10): the day is the series' next Termin, else a week later; on
 * the chosen day its first sport Termin (the series' own first), or „Ohne Termin“.
 */
function usePlanChoice(workout: Workout): PlanChoiceState {
  const today = useToday();
  const series = useActivitySeries();
  const exceptions = useActivitySeriesExceptions();
  const activitiesById = useActivitiesById();
  const nameOf = useEntryName();
  const [seriesEntry] = useState(() =>
    workout.seriesId ? nextSeriesEntry(workout.seriesId, series, exceptions, today) : undefined,
  );
  const [date, setDay] = useState<ISODate>(() =>
    nextPlanDay(today, seriesEntry?.date ?? undefined),
  );
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const candidates = linkCandidates({ date }, useDayEntries(date), activitiesById);
  const preferred = preferredPlanEntry(candidates, workout.seriesId);
  const chosen =
    picked !== undefined && (picked === NO_ENTRY || candidates.some((entry) => entry.id === picked))
      ? picked
      : (preferred?.id ?? NO_ENTRY);
  const entry = candidates.find((candidate) => candidate.id === chosen);
  const fromSeries = seriesEntry !== undefined && seriesEntry.date === date;
  return {
    today,
    date,
    setDate: (day) => {
      setDay(day);
      setPicked(undefined);
    },
    options: [
      ...candidates.map((candidate) => ({
        value: candidate.id,
        label: withTime(nameOf(candidate), candidate.startsAt),
      })),
      { value: NO_ENTRY, label: 'Ohne Termin' },
    ],
    chosen,
    choose: setPicked,
    link: entry ? entryLinkFields(entry) : NO_LINK,
    description: [
      choreDayLabel(date, today),
      entry ? withTime(nameOf(entry), entry.startsAt) : 'Ohne Termin',
      fromSeries && entry?.series ? 'nächster Termin der Serie' : undefined,
    ]
      .filter(Boolean)
      .join(' · '),
  };
}

function PlanChoice(props: { plan: PlanChoiceState }) {
  const { plan } = props;
  return (
    <Stack gap={12}>
      <DateChips
        today={plan.today}
        value={plan.date}
        onChange={(value) => {
          if (value) plan.setDate(value);
        }}
        min={plan.today}
        max={addDays(plan.today, PLAN_DAYS_AHEAD)}
        testIDPrefix="training-finish-plan-day"
      />
      <ChoiceChips
        label="Termin"
        value={plan.chosen}
        onChange={plan.choose}
        options={plan.options}
        testID="training-finish-plan-entry"
      />
    </Stack>
  );
}

function Stat(props: { label: string; value: string; testID: string }) {
  return (
    <View style={{ flex: 1 }} testID={props.testID}>
      <Text variant="small" color="muted">
        {props.label.toUpperCase()}
      </Text>
      <Text variant="title" style={{ fontVariant: ['tabular-nums'] }}>
        {props.value}
      </Text>
    </View>
  );
}
