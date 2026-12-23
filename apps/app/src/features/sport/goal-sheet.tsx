import {
  archiveSportGoal,
  createSportGoal,
  deleteSportGoal,
  resumeSportGoal,
  updateSportGoal,
  useCurrentMemberId,
  useExercises,
  useMembers,
  useSportColors,
  useSportGoals,
  useSportTypes,
  useToday,
  useWorkouts,
} from '@housekeeping/api';
import {
  addDays,
  bestDistanceTime,
  checkGoalDraft,
  checkGoalTarget,
  choreDayLabel,
  daysBetween,
  exerciseGoalChoices,
  FORMER_MEMBER,
  formatDecimal,
  formatDuration,
  formatKm,
  formatShortDate,
  FREQUENCY_PERIODS,
  goalDistanceError,
  goalProgress,
  goalProgressText,
  goalTitle,
  goalWindow,
  goalWindowChoice,
  isFormerGoal,
  isTrackSport,
  kmError,
  parseKm,
  sportTypeKeys,
  sportTypeOf,
  windowLabels,
  type ExerciseGoalChoice,
  type GoalDraft,
  type GoalKind,
  type GoalMetric,
  type GoalPeriod,
  type GoalWindowChoice,
  type Id,
  type ISODate,
  type PerformanceMetric,
  type SportGoal,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  ChoiceChips,
  focusAfterChange,
  GroupLabel,
  LineChart,
  ListRow,
  Menu,
  Row,
  SearchOrCreate,
  Sheet,
  Stack,
  Text,
  TextField,
  toast,
  Unfold,
} from '@housekeeping/ui';
import { useMemo, useRef, useState, type ComponentRef, type Ref } from 'react';
import type { TextInput } from 'react-native';

import { confirmFirst, discardFirst } from '@/features/shell/confirm-dialog';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { undoAction, useOnlineOnly } from '@/features/shell/offline';
import { PlanDateCalendar } from '@/lib/plan-date-calendar';

import { useMemberNames } from './sport-labels';

const KINDS: { value: GoalKind; label: string }[] = [
  { value: 'frequency', label: 'Häufigkeit' },
  { value: 'amount', label: 'Menge' },
  { value: 'performance', label: 'Leistung' },
  { value: 'distance', label: 'Strecke in Zeit' },
];
/** Spec 0234, REQ-002: the usual distances; „Eigene“ opens a field. */
const DISTANCES_M = [5000, 10_000] as const;
type DistanceChoice = '5000' | '10000' | 'own';
const distanceChoiceOf = (meters: number | undefined): DistanceChoice =>
  meters === undefined || meters === 5000 ? '5000' : meters === 10_000 ? '10000' : 'own';
const ALL_SPORTS = 'all';
const PERIOD_LABELS: Record<GoalPeriod, string> = {
  week: 'pro Woche',
  month: 'pro Monat',
  quarter: 'pro Quartal',
  year: 'pro Jahr',
};
const AMOUNT_METRICS: { value: GoalMetric; label: string }[] = [
  { value: 'km', label: 'km' },
  { value: 'hours', label: 'Stunden' },
];
/** AC-004: what counts as km; spec 0139 adds the Strecke of a training (`trainingDistanceM`). */
const KM_HINT =
  'Zählt die Strecke der Trainings, z. B. Läufe und Radfahrten, und gemachte Sätze an Laufband oder Rudergerät.';
const TARGET_LABEL: Record<PerformanceMetric, string> = {
  weight: 'Zielgewicht in kg',
  reps: 'Wiederholungen',
  time: 'Zeit (m:ss)',
};
const TARGET_PLACEHOLDER: Record<PerformanceMetric, string> = {
  weight: 'z. B. 90',
  reps: 'z. B. 12',
  time: 'z. B. 2:00',
};
/** The quick days of „Bis“ (REQ-003). */
const UNTIL_WEEKS = [4, 8, 12];

const shownTarget = (value: number | undefined, metric: GoalMetric | undefined) =>
  value === undefined ? '' : metric === 'time' ? formatDuration(value) : formatDecimal(value);

/**
 * „Ziel setzen“ and an existing goal (spec 0138, REQ-001 to REQ-006): Art, für wen, Wert,
 * Zeitraum or Übung and „Bis“. An own or shared goal is changed, archived and deleted (with
 * „Rückgängig“); another person's opens read-only; a former member's has only „Ziel löschen“,
 * after a question. Online only (rule 4).
 */
export function GoalSheet(props: { goalId?: Id; onClose: () => void }) {
  const goals = useSportGoals();
  const me = useCurrentMemberId();
  const members = useMembers();
  const names = useMemberNames();
  const today = useToday();
  const online = useOnlineOnly();
  const existing = goals.find((goal) => goal.id === props.goalId);
  const former = existing !== undefined && isFormerGoal(existing);
  const own = existing === undefined || (!former && (existing.shared || existing.memberId === me));

  const [kind, setKind] = useState<GoalKind>(existing?.kind ?? 'frequency');
  const [shared, setShared] = useState(existing?.shared ?? false);
  const [period, setPeriod] = useState<GoalPeriod>(existing?.period ?? 'week');
  const [amountMetric, setAmountMetric] = useState<GoalMetric>(
    existing?.kind === 'amount' && existing.metric ? existing.metric : 'km',
  );
  const [exercise, setExercise] = useState<ExerciseGoalChoice | undefined>(
    existing?.kind === 'performance' && existing.exerciseId && existing.exerciseName
      ? {
          id: existing.exerciseId,
          name: existing.exerciseName,
          metric:
            existing.metric === 'reps' || existing.metric === 'time' ? existing.metric : 'weight',
        }
      : undefined,
  );
  // Spec 0234: the one Sportart it counts, none = all; „Strecke in Zeit“ starts with Laufen.
  const sportTypes = useSportTypes();
  const workouts = useWorkouts();
  const [sportKey, setSportKey] = useState<string | undefined>(existing?.sportKey);
  const [distance, setDistance] = useState<DistanceChoice>(distanceChoiceOf(existing?.distanceM));
  const [ownKm, setOwnKm] = useState(
    existing?.distanceM ? formatDecimalKm(existing.distanceM) : '',
  );
  const ownKmField = useRef<ComponentRef<typeof TextInput>>(null);
  const [target, setTarget] = useState(
    shownTarget(existing?.target, existing?.kind === 'distance' ? 'time' : existing?.metric),
  );
  const storedWindow = existing ? goalWindowChoice(existing, today) : 'ongoing';
  const [window, setWindow] = useState<GoalWindowChoice | 'other'>(storedWindow);
  const [until, setUntil] = useState<ISODate>(
    (existing?.kind === 'performance' || existing?.kind === 'distance') && existing.endsOn
      ? existing.endsOn
      : addDays(today, UNTIL_WEEKS[2]! * 7),
  );
  const [calendar, setCalendar] = useState(false);
  const [picking, setPicking] = useState(false);
  const search = useRef<ComponentRef<typeof TextInput>>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const metric: GoalMetric | undefined =
    kind === 'amount' ? amountMetric : kind === 'performance' ? exercise?.metric : undefined;
  const targetCheck = checkGoalTarget(target, { kind, period, metric });
  // Kilometres exist only where a training has a Strecke.
  const needsTrack = kind === 'distance' || (kind === 'amount' && amountMetric === 'km');
  const sports = sportTypeKeys(sportTypes).filter(
    (key) => !needsTrack || isTrackSport(key, sportTypes) || key === existing?.sportKey,
  );
  const usedSport =
    sportKey !== undefined && sports.includes(sportKey)
      ? sportKey
      : kind === 'distance'
        ? 'running'
        : undefined;
  const meters = distance === 'own' ? parseKm(ownKm) : Number(distance);
  const kmProblem =
    ownKm === '' ? undefined : (kmError(ownKm) ?? goalDistanceError(parseKm(ownKm)));
  const best =
    kind === 'distance' && meters !== undefined && kmProblem === undefined
      ? bestDistanceTime(workouts, existing?.memberId ?? me ?? '', usedSport ?? '', meters, today)
      : undefined;
  const periodChoices: GoalPeriod[] =
    kind === 'frequency' ? [...FREQUENCY_PERIODS] : ['week', 'month', 'quarter', 'year'];
  const usedPeriod: GoalPeriod = periodChoices.includes(period) ? period : 'week';
  const labels = windowLabels(usedPeriod, today);

  const draft: GoalDraft | undefined = (() => {
    if (targetCheck.value === undefined) return undefined;
    if (kind === 'distance') {
      return {
        kind,
        shared: false,
        ...(usedSport ? { sportKey: usedSport } : {}),
        ...(meters !== undefined ? { distanceM: meters } : {}),
        target: targetCheck.value,
        startsOn: existing?.kind === 'distance' ? existing.startsOn : today,
        endsOn: until,
      };
    }
    if (kind === 'performance') {
      if (!exercise) return undefined;
      return {
        kind,
        shared: false,
        metric: exercise.metric,
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        target: targetCheck.value,
        startsOn: existing?.kind === 'performance' ? existing.startsOn : today,
        endsOn: until,
      };
    }
    const span =
      window === 'other' && existing
        ? { startsOn: existing.startsOn, endsOn: existing.endsOn }
        : goalWindow(window === 'other' ? 'ongoing' : window, usedPeriod, today);
    return {
      kind,
      shared: kind === 'frequency' || kind === 'amount' ? shared : false,
      period: usedPeriod,
      ...(kind === 'amount' ? { metric: amountMetric } : {}),
      ...(usedSport ? { sportKey: usedSport } : {}),
      target: targetCheck.value,
      startsOn: span.startsOn,
      ...(span.endsOn ? { endsOn: span.endsOn } : {}),
    };
  })();
  const problem = draft
    ? checkGoalDraft(draft, today, { endsOnChanged: draft.endsOn !== existing?.endsOn })
    : kind === 'performance' && !exercise
      ? 'Wähle eine Übung'
      : targetCheck.value === undefined
        ? kind === 'distance'
          ? 'Trag eine Zeit ein'
          : 'Trag einen Zielwert ein'
        : undefined;
  const canSave = own && draft !== undefined && problem === undefined && !online.disabled;

  const changed =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setDirty(true);
      setError(undefined);
    };

  const save = () => {
    if (!canSave || !draft) return;
    try {
      if (existing) updateSportGoal(existing.id, draft);
      else createSportGoal(draft);
    } catch (caught) {
      setError(errorMessage(caught, FAILED_MESSAGE));
      return;
    }
    toast.show({ message: existing ? 'Ziel gespeichert' : 'Ziel gesetzt' });
    props.onClose();
  };

  const archive = () => {
    if (!existing) return;
    try {
      if (existing.archivedOn) {
        resumeSportGoal(existing.id);
        toast.show({ message: 'Ziel wieder aufgenommen' });
      } else {
        const undo = archiveSportGoal(existing.id);
        toast.show({
          message: 'Ziel archiviert',
          actionLabel: 'Rückgängig',
          onAction: undoAction(undo),
        });
      }
    } catch (caught) {
      setError(errorMessage(caught, FAILED_MESSAGE));
      return;
    }
    props.onClose();
  };

  const removeNow = () => {
    if (!existing) return undefined;
    let undo: (() => void) | undefined;
    try {
      undo = deleteSportGoal(existing.id);
    } catch (caught) {
      return errorMessage(caught, FAILED_MESSAGE);
    }
    props.onClose();
    toast.show(
      undo
        ? { message: 'Ziel gelöscht', actionLabel: 'Rückgängig', onAction: undoAction(undo) }
        : { message: 'Ziel gelöscht' },
    );
    return undefined;
  };

  const remove = () => {
    if (!existing) return;
    if (!former) {
      const failed = removeNow();
      if (failed) setError(failed);
      return;
    }
    confirmFirst({
      title: 'Ziel löschen?',
      message: `${FORMER_MEMBER} · ${goalTitle(existing)}. Das lässt sich nicht rückgängig machen.`,
      confirmLabel: 'Löschen',
      testID: 'goal-delete-confirm',
      onConfirm: removeNow,
    });
  };

  const readOnly = !own;
  const untilField = (
    <Stack gap={8}>
      <GroupLabel>Bis</GroupLabel>
      <Row wrap gap={8}>
        {UNTIL_WEEKS.map((weeks) => {
          const date = addDays(today, weeks * 7);
          return (
            <Chip
              key={weeks}
              label={`in ${weeks} Wochen`}
              selected={until === date && !calendar}
              onPress={() => {
                changed(setUntil)(date);
                setCalendar(false);
              }}
              testID={`goal-until-${weeks}`}
            />
          );
        })}
        <Chip
          label={
            UNTIL_WEEKS.some((weeks) => addDays(today, weeks * 7) === until)
              ? 'Datum …'
              : choreDayLabel(until, today)
          }
          icon="calendar-days"
          selected={calendar || !UNTIL_WEEKS.some((weeks) => addDays(today, weeks * 7) === until)}
          onPress={() => setCalendar((open) => !open)}
          testID="goal-until-pick"
        />
      </Row>
      <Unfold open={calendar}>
        <PlanDateCalendar
          month={until}
          today={today}
          marked={until}
          isDisabled={(date) => date <= today}
          onSelect={(date) => {
            changed(setUntil)(date);
            setCalendar(false);
          }}
          testID="goal-until-calendar"
        />
      </Unfold>
    </Stack>
  );
  const sportField = (
    <Stack gap={8} style={{ alignItems: 'flex-start' }}>
      <GroupLabel>Sportart</GroupLabel>
      <Menu<string>
        label={usedSport ? sportTypeOf(usedSport, sportTypes).name : 'Alle Sportarten'}
        accessibilityLabel={`Sportart: ${usedSport ? sportTypeOf(usedSport, sportTypes).name : 'Alle Sportarten'}`}
        options={[
          ...(kind === 'distance' ? [] : [{ value: ALL_SPORTS, label: 'Alle Sportarten' }]),
          ...sports.map((key) => ({ value: key, label: sportTypeOf(key, sportTypes).name })),
        ]}
        value={usedSport ?? ALL_SPORTS}
        onChange={(value) => changed(setSportKey)(value === ALL_SPORTS ? undefined : value)}
        testID="goal-sport"
      />
    </Stack>
  );
  const title = picking
    ? 'Übung wählen'
    : readOnly
      ? 'Ziel'
      : existing
        ? 'Ziel bearbeiten'
        : 'Ziel setzen';
  const ownerName = existing?.memberId ? (names[existing.memberId] ?? '') : '';

  return (
    <Sheet
      visible
      size="m"
      title={title}
      step={picking ? 1 : 0}
      onClose={
        picking ? () => setPicking(false) : () => discardFirst(dirty, props.onClose, 'goal-discard')
      }
      actions={
        picking || readOnly
          ? undefined
          : {
              primary: {
                label: 'Speichern',
                onPress: save,
                disabled: !canSave,
                hint: online.hint ?? problem,
                testID: 'goal-save',
              },
            }
      }
      testID="goal-sheet"
    >
      {picking ? (
        <ExerciseStep
          inputRef={search}
          memberId={existing?.memberId ?? me}
          onPick={(choice) => {
            if (choice.metric !== exercise?.metric) setTarget('');
            changed(setExercise)(choice);
            setPicking(false);
          }}
        />
      ) : (
        <Stack gap={18}>
          {online.hint ? (
            <Text variant="small" color="warn" testID="goal-offline">
              {online.hint}
            </Text>
          ) : null}
          {readOnly ? (
            <Text color="muted" testID="goal-read-only">
              {former
                ? `${FORMER_MEMBER} – das Ziel lässt sich nur noch löschen.`
                : `Nur ${ownerName} kann dieses Ziel ändern.`}
            </Text>
          ) : null}
          {readOnly && existing ? <Text variant="bodyStrong">{goalTitle(existing)}</Text> : null}
          {!readOnly && !existing ? (
            <Stack gap={8}>
              <GroupLabel>Art</GroupLabel>
              <ChoiceChips
                label="Art"
                options={KINDS}
                value={kind}
                onChange={(value) => {
                  changed(setKind)(value);
                  setTarget('');
                }}
                testID="goal-kind"
              />
            </Stack>
          ) : null}
          {!readOnly &&
          !existing &&
          (kind === 'frequency' || kind === 'amount') &&
          members.length > 1 ? (
            <Stack gap={8}>
              <GroupLabel>Für</GroupLabel>
              <ChoiceChips
                label="Für"
                options={[
                  { value: 'me', label: 'Für mich' },
                  { value: 'shared', label: 'Gemeinsam' },
                ]}
                value={shared ? 'shared' : 'me'}
                onChange={(value) => changed(setShared)(value === 'shared')}
                testID="goal-for"
              />
            </Stack>
          ) : null}
          {existing?.kind === 'distance' ? <DistanceCourse goal={existing} /> : null}
          {readOnly ? null : kind === 'distance' ? (
            <>
              {sportField}
              <Stack gap={8}>
                <GroupLabel>Strecke</GroupLabel>
                <ChoiceChips<DistanceChoice>
                  label="Strecke"
                  options={[
                    ...DISTANCES_M.map((value) => ({
                      value: String(value) as DistanceChoice,
                      label: formatKm(value),
                    })),
                    { value: 'own', label: 'Eigene' },
                  ]}
                  value={distance}
                  onChange={(value) => {
                    if (value === 'own') {
                      focusAfterChange(
                        () => changed(setDistance)(value),
                        () => ownKmField.current,
                      );
                    } else changed(setDistance)(value);
                  }}
                  testID="goal-distance"
                />
                {distance === 'own' ? (
                  <TextField
                    label="Kilometer"
                    placeholder="z. B. 21,1"
                    value={ownKm}
                    onChangeText={changed((value: string) =>
                      setOwnKm(value.replace(/[^\d.,]/g, '')),
                    )}
                    keyboardType="decimal-pad"
                    maxLength={8}
                    error={kmProblem}
                    inputRef={ownKmField}
                    testID="goal-distance-km"
                  />
                ) : null}
              </Stack>
              <TextField
                label="Unter (Minuten,Sekunden)"
                placeholder="z. B. 25,00"
                value={target}
                onChangeText={changed((value: string) => setTarget(value.replace(/[^\d:.,]/g, '')))}
                keyboardType="decimal-pad"
                maxLength={8}
                error={target === '' ? undefined : targetCheck.error}
                testID="goal-target"
              />
              <Text variant="small" color="muted" testID="goal-distance-hint">
                {`${
                  best === undefined || meters === undefined
                    ? 'Noch keine Zeit über diese Strecke.'
                    : `Deine schnellsten ${formatKm(meters)} bisher: ${formatDuration(best)}.`
                } Es zählen ganze Trainings ab dieser Strecke und volle Kilometerzeiten, keine Intervalle.`}
              </Text>
              {untilField}
            </>
          ) : kind === 'performance' ? (
            <>
              <Stack gap={8}>
                <GroupLabel>Übung</GroupLabel>
                <ListRow
                  title={exercise?.name ?? 'Übung wählen …'}
                  trailing={<Text color="muted">›</Text>}
                  // Spec 0200, REQ-002 (SC11-02): the search of the next step with the keyboard.
                  onPress={() =>
                    focusAfterChange(
                      () => setPicking(true),
                      () => search.current,
                    )
                  }
                  testID="goal-exercise"
                />
              </Stack>
              {exercise ? (
                <TextField
                  label={TARGET_LABEL[exercise.metric]}
                  placeholder={TARGET_PLACEHOLDER[exercise.metric]}
                  value={target}
                  onChangeText={changed((value: string) =>
                    setTarget(
                      value.replace(exercise.metric === 'time' ? /[^\d:]/g : /[^\d.,]/g, ''),
                    ),
                  )}
                  keyboardType={
                    exercise.metric === 'time' ? 'numbers-and-punctuation' : 'decimal-pad'
                  }
                  maxLength={8}
                  error={target === '' ? undefined : targetCheck.error}
                  testID="goal-target"
                />
              ) : null}
              {untilField}
            </>
          ) : (
            <>
              <TextField
                label={kind === 'frequency' ? 'Trainings' : 'Menge'}
                placeholder={kind === 'frequency' ? 'z. B. 3' : 'z. B. 100'}
                value={target}
                onChangeText={changed((value: string) => setTarget(value.replace(/[^\d.,]/g, '')))}
                keyboardType={kind === 'frequency' ? 'number-pad' : 'decimal-pad'}
                maxLength={7}
                error={target === '' ? undefined : targetCheck.error}
                testID="goal-target"
              />
              {kind === 'amount' ? (
                <Stack gap={8}>
                  <GroupLabel>Einheit</GroupLabel>
                  <ChoiceChips
                    label="Einheit"
                    options={AMOUNT_METRICS}
                    value={amountMetric}
                    onChange={changed(setAmountMetric)}
                    testID="goal-metric"
                  />
                </Stack>
              ) : null}
              {sportField}
              {kind === 'amount' && amountMetric === 'km' ? (
                <Text variant="small" color="muted" testID="goal-km-hint">
                  {usedSport
                    ? `Zählt die Strecke der Trainings mit der Sportart ${sportTypeOf(usedSport, sportTypes).name}.`
                    : KM_HINT}
                </Text>
              ) : null}
              <Stack gap={8}>
                <GroupLabel>Zeitraum</GroupLabel>
                <ChoiceChips
                  label="Zeitraum"
                  options={periodChoices.map((value) => ({ value, label: PERIOD_LABELS[value] }))}
                  value={usedPeriod}
                  onChange={(value) => {
                    changed(setPeriod)(value);
                    if (window === 'other') setWindow('ongoing');
                  }}
                  testID="goal-period"
                />
                <ChoiceChips
                  label="Wann"
                  options={[
                    ...(window === 'other' && existing
                      ? [{ value: 'other' as const, label: 'Wie bisher' }]
                      : []),
                    { value: 'ongoing' as const, label: labels.ongoing },
                    { value: 'this' as const, label: labels.this },
                    { value: 'next' as const, label: labels.next },
                  ]}
                  value={window}
                  onChange={changed(setWindow)}
                  testID="goal-window"
                />
              </Stack>
            </>
          )}
          {error ? (
            <Text variant="small" color="warn" testID="goal-error">
              {error}
            </Text>
          ) : null}
          {existing && own ? (
            <Button
              label={existing.archivedOn ? 'Wieder aufnehmen' : 'Archivieren'}
              icon="archive"
              variant="link"
              disabled={online.disabled}
              hint={online.hint}
              onPress={archive}
              testID="goal-archive"
            />
          ) : null}
          {existing && (own || former) ? (
            <Button
              label="Ziel löschen"
              icon="trash"
              variant="link"
              quiet
              disabled={online.disabled}
              hint={online.hint}
              onPress={remove}
              testID="goal-delete"
            />
          ) : null}
        </Stack>
      )}
    </Sheet>
  );
}

const formatDecimalKm = (meters: number) => String(meters / 1000).replace('.', ',');

/** Spec 0234, REQ-002: how the times came along, faster on top, with the goal as a dashed line. */
function DistanceCourse(props: { goal: SportGoal }) {
  const { goal } = props;
  const workouts = useWorkouts();
  const today = useToday();
  const colors = useSportColors();
  const progress = useMemo(() => goalProgress(goal, workouts, today), [goal, workouts, today]);
  if (progress.kind !== 'distance') return null;
  const { times } = progress;
  const first = times[0];
  const last = times.at(-1);
  const durations = [...times.map((time) => time.durationS), goal.target];
  const color = goal.memberId ? colors[goal.memberId] : undefined;
  const words = goalProgressText(goal, progress, today);
  return (
    <Stack gap={8}>
      <Text variant="bodyStrong" testID="goal-course-text">
        {words}
      </Text>
      {first && last && times.length > 1 ? (
        <LineChart
          series={[
            {
              key: goal.id,
              color,
              points: times.map((time) => ({
                x: daysBetween(first.date, time.date),
                y: -time.durationS,
              })),
            },
          ]}
          goals={[{ key: goal.id, value: -goal.target, color, label: 'Ziel' }]}
          labels={{
            max: formatDuration(Math.min(...durations)),
            min: formatDuration(Math.max(...durations)),
            start: formatShortDate(first.date),
            end: formatShortDate(last.date),
          }}
          height={120}
          label={`Zeiten, oben schneller: ${times.map((time) => formatDuration(time.durationS)).join(', ')}. ${words}`}
          testID="goal-course"
        />
      ) : null}
    </Stack>
  );
}

/** Step „Übung wählen“ (AC-009): the person's recent exercises, or a search of the catalogue. */
function ExerciseStep(props: {
  inputRef: Ref<ComponentRef<typeof TextInput>>;
  memberId: Id | null;
  onPick: (choice: ExerciseGoalChoice) => void;
}) {
  const exercises = useExercises();
  const workouts = useWorkouts();
  const [query, setQuery] = useState('');
  const choices = useMemo(
    () => exerciseGoalChoices(exercises, workouts, props.memberId ?? '', query),
    [exercises, workouts, props.memberId, query],
  );
  const typing = query.trim() !== '';
  return (
    <Stack gap={12}>
      <SearchOrCreate
        query={query}
        onQueryChange={setQuery}
        label="Übung suchen"
        placeholder="Übung suchen"
        clearLabel="Suche leeren"
        hits={choices.map((choice) => ({
          key: choice.id,
          title: choice.name,
          detail: typing ? undefined : 'Zuletzt',
        }))}
        onSelect={(key) => {
          const choice = choices.find((each) => each.id === key);
          if (choice) props.onPick(choice);
        }}
        createOptions={[]}
        onCreate={() => undefined}
        autoFocus
        inputRef={props.inputRef}
        testID="goal-exercise-search"
      />
      {choices.length === 0 ? (
        <Text variant="small" color="muted" testID="goal-exercise-none">
          {typing
            ? 'Keine passende Übung mit Gewicht, Wiederholungen oder Zeit im Katalog.'
            : 'Such eine Übung aus dem Katalog – mit Gewicht, Wiederholungen oder Zeit.'}
        </Text>
      ) : null}
    </Stack>
  );
}
