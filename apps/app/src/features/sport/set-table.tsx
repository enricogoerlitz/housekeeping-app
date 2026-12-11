import { useToday, useWorkouts } from '@housekeeping/api';
import {
  addNextSet,
  bestSetId,
  completeSet,
  confirmSetValue,
  enterSetValue,
  exerciseLogType,
  heldSeconds,
  lastTimeCell,
  lastTimeOf,
  lastTimeSet,
  parseSetField,
  putBackSet,
  removeSetWithUndo,
  restoreSet,
  setCountdownView,
  setFieldText,
  setLabel,
  setPlan,
  setSetField,
  setSetNote,
  sureValuesOf,
  tableFields,
  tickTimedSet,
  timerClock,
  unsureFields,
  WORKOUT_SETS_MAX,
  type SetField,
  type SetFormField,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from '@housekeeping/core';
import {
  Button,
  CellField,
  haptic,
  Icon,
  IconButton,
  Menu,
  Row,
  Text,
  toast,
  useTheme,
} from '@housekeeping/ui';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { SetGlow, useUnsureField } from './capture-glow';
import type { NoteRequest } from './note-sheet';
import { setPlanEditing, usePlanEditing } from './plan-editing';
import { useSportTimer, useTimerNow } from './timer-context';

/** A change of the training, saved as a whole document (spec 0132, REQ-013). */
export type TrainingChange = (change: (workout: Workout) => Workout) => void;

/** Spec 0154, AC-015 (R-30): what a screen reader says for a column („Wdh.“ is no word). */
const SPOKEN: Record<SetField, string> = {
  reps: 'Wiederholungen',
  weightKg: 'Gewicht in kg',
  durationS: 'Zeit',
  distanceM: 'Strecke in Metern',
  attempts: 'Versuche',
};

/** Column widths of the table; bigger „Im Studio“ (REQ-008). */
function columns(large: boolean) {
  return {
    index: large ? 28 : 32,
    // „Im Studio“ the rows grow taller and the digits bigger, hardly wider: a phone keeps room for
    // „Zuletzt“.
    field: large ? 66 : 60,
    play: 44,
    menu: large ? 44 : 36,
  };
}

/**
 * The set table of one exercise in one training (spec 0148, REQ-005, REQ-006, REQ-013): per set its
 * number (a star for a new Bestwert), its plan or „Zuletzt“, a field per value, ⋯ with Notiz and
 * „Satz löschen“; below „+ Satz“. A typed value is saved on leaving the field. Spec 0154, REQ-017
 * (R-42): no ✓; in a training up to today (`ticks`) an open set's fields are empty with its plan
 * as the placeholder, typing a value or tapping the plan (or „Zuletzt“) makes it done, and a done
 * set keeps its plan beside it; in a plan or a Vorlage the fields are the plan. Spec 0143: also one
 * person's table in a training of several people (`person`).
 */
export function SetTable(props: {
  workout: Workout;
  exercise: WorkoutExercise;
  /** Up to today: typing makes a set done (`ticksOnEntry`); false for plans and Vorlagen. */
  ticks: boolean;
  readOnly: boolean;
  large?: boolean;
  onChange: TrainingChange;
  onNote: (request: NoteRequest) => void;
  /** Read before „Satz 1“, e.g. „Nadja“. */
  person?: string;
}) {
  const { workout, exercise } = props;
  const workouts = useWorkouts();
  const today = useToday();
  const large = props.large === true;
  const width = columns(large);
  const logType = exerciseLogType(exercise);
  const fields = tableFields(exercise);
  const lastTime = useMemo(
    () => lastTimeOf(workouts, workout, exercise),
    [workouts, workout, exercise],
  );
  const best = useMemo(() => bestSetId(workouts, workout, exercise), [workouts, workout, exercise]);
  // AC-012: the set „+ Satz“ added gets the cursor in its first field.
  const [focusSet, setFocusSet] = useState<string>();
  const who = props.person ? `${props.person}, ` : '';
  const unsureField = useUnsureField();
  const theme = useTheme();
  // AC-029: „Plan ändern“: the open sets' fields are the plan until „Fertig“.
  const planning = usePlanEditing(exercise.id) && props.ticks && !props.readOnly;
  const timed = logType === 'time';

  // Spec 0144, REQ-011 (AC-016): an open set „Zeit“ counts down with ▶ and is ticked at its end.
  const timer = useSportTimer();
  const counting =
    timer.run?.mode === 'circuit' &&
    timer.run.set?.workoutId === workout.id &&
    timer.run.set.exerciseId === exercise.id;
  const now = useTimerNow(counting);

  const enter = (set: WorkoutSet, field: SetFormField, typed: string) => {
    const value = parseSetField(field.key, typed);
    // AC-013: a refused value is dropped; the field shows the stored one again.
    if (value === undefined) return;
    const next = value === null ? undefined : value;
    const asPlan = planning && set.doneAt === undefined;
    props.onChange((current) =>
      props.ticks && !asPlan
        ? enterSetValue(current, exercise.id, set.id, field.key, next, {
            now: new Date().toISOString(),
            today,
          })
        : setSetField(current, exercise.id, set.id, field.key, next),
    );
  };

  // AC-026, AC-027: a tap on the plan (or „Zuletzt“) takes it over as done.
  const take = (set: WorkoutSet, values: ReturnType<typeof sureValuesOf> | undefined) => {
    haptic('check');
    props.onChange((current) =>
      completeSet(current, exercise.id, set.id, values, new Date().toISOString()),
    );
  };

  const play = (set: WorkoutSet) => {
    const source = { workoutId: workout.id, exerciseId: exercise.id, setId: set.id };
    const run = timer.run;
    const at = new Date().getTime();
    const view = setCountdownView(run, set.id, at);
    if (!run || !view) {
      if (set.durationS !== undefined)
        timer.startSetCountdown(source, set.durationS, exercise.name);
      return;
    }
    // Spec 0144, AC-035: stopped in the Vorlauf, the set stays open; AC-034: stopped during the
    // work, it is ticked with the time held (spec 0148: no rest after it).
    if (view.phase === 'countdown') {
      timer.clear();
      return;
    }
    const held = heldSeconds(run, at);
    timer.clear();
    haptic('check');
    props.onChange((current) => tickTimedSet(current, source, new Date().toISOString(), held));
    // Spec 0154, AC-006 (R-06): a false start is gone with one tap.
    const index = exercise.sets.findIndex((item) => item.id === set.id);
    toast.show({
      message: `${who}Satz ${index + 1}: ${setFieldText('durationS', held)} eingetragen`,
      actionLabel: 'Rückgängig',
      onAction: () => props.onChange((current) => putBackSet(current, exercise.id, set)),
    });
  };

  const removeWithUndo = (set: WorkoutSet, index: number) => {
    const removed = removeSetWithUndo(workout, exercise.id, set.id).removed;
    if (!removed) return;
    props.onChange((current) => removeSetWithUndo(current, exercise.id, set.id).workout);
    toast.show({
      message: `${who}${exercise.name} Satz ${index + 1} gelöscht`,
      actionLabel: 'Rückgängig',
      onAction: () => props.onChange((current) => restoreSet(current, removed)),
    });
  };

  const add = () => {
    const id = crypto.randomUUID();
    setFocusSet(id);
    props.onChange((current) => addNextSet(current, exercise.id, id, lastTime));
  };

  const full = exercise.sets.length >= WORKOUT_SETS_MAX;
  const planned = props.ticks && exercise.sets.some((set) => setPlan(set) !== undefined);
  // On wide screens the table ends after its ⋯, so a done row's band does not run across the card.
  const columnsShown = 2 + fields.length + (timed ? 1 : 0) + (props.readOnly ? 0 : 1);
  const tableWidth =
    width.index +
    LAST_COLUMN.maxWidth +
    fields.length * width.field +
    (timed ? width.play : 0) +
    (props.readOnly ? 0 : width.menu) +
    6 * (columnsShown - 1);
  const testID = `sets-${workout.id}-${exercise.id}`;
  return (
    <View style={{ gap: large ? 10 : 6, maxWidth: tableWidth }} testID={testID}>
      {exercise.sets.length > 0 ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
        >
          <Head width={width.index}>Satz</Head>
          <View style={LAST_COLUMN}>
            <Text variant="small" color="muted" numberOfLines={1} testID={`${testID}-reference`}>
              {planned ? 'Plan' : 'Zuletzt'}
            </Text>
          </View>
          {fields.map((field) => (
            <Head key={field.key} width={width.field} center>
              {field.label}
            </Head>
          ))}
          {timed ? <View style={{ width: width.play }} /> : null}
          {props.readOnly ? null : <View style={{ width: width.menu }} />}
        </View>
      ) : null}
      {exercise.sets.map((set, index) => {
        const before = lastTimeSet(lastTime, index);
        const view = counting ? setCountdownView(timer.run, set.id, now) : undefined;
        const done = set.doneAt !== undefined;
        // Spec 0154, AC-015 (R-30): the exercise in every name, „Bankdrücken Satz 1“.
        const name = `${who}${exercise.name} Satz ${index + 1}`;
        const last = lastTimeCell(before, logType);
        // Spec 0149, REQ-005: values the Mitschrift read unsure stand yellow until confirmed.
        const unsure = unsureFields(set);
        // REQ-017: its plan (strong) or „Zuletzt“ (grey); an open set's fields hold the plan only
        // as a placeholder, except in „Plan ändern“ and for a set „Zeit“ (Entscheidung 12).
        const plan = props.ticks ? setPlan(set) : undefined;
        const planText = plan ? setLabel({ id: set.id, ...plan }, logType).value : undefined;
        const lastValues = before ? sureValuesOf(before) : undefined;
        const shownAsPlan = !props.ticks || timed || (planning && !done);
        const takes =
          props.ticks && !props.readOnly && !done && !planning && !view
            ? plan
              ? { values: undefined, label: `${name} wie geplant: ${planText}` }
              : lastValues && Object.keys(lastValues).length > 0
                ? { values: lastValues, label: `${name} wie letztes Mal: ${last.text}` }
                : undefined
            : undefined;
        const reference = (
          <Text
            variant={large ? 'body' : 'small'}
            color={plan ? 'success' : 'muted'}
            numberOfLines={1}
            style={{ fontVariant: ['tabular-nums'], fontWeight: plan ? '600' : undefined }}
            testID={`set-last-${set.id}`}
          >
            {planText ?? last.text}
          </Text>
        );
        return (
          <View key={set.id} style={{ gap: 2 }} testID={`set-${set.id}`}>
            <SetGlow setId={set.id} />
            <Row
              gap={6}
              style={{
                minHeight: large ? 60 : 48,
                // A done set stands out (the mock-up's green row), so no ✓ is needed.
                ...(done && props.ticks
                  ? {
                      backgroundColor: theme.colors.accentSoft,
                      borderRadius: theme.shape.radius.control,
                      marginHorizontal: -6,
                      paddingHorizontal: 6,
                    }
                  : {}),
              }}
            >
              <View
                style={{ width: width.index, flexDirection: 'row', alignItems: 'center', gap: 2 }}
                accessible
                accessibilityLabel={`${name}${done ? ', gemacht' : props.ticks ? ', offen' : ''}`}
                testID={`set-state-${set.id}`}
              >
                <Text
                  variant={large ? 'cardTitle' : 'bodyStrong'}
                  color={done ? 'text' : 'muted'}
                  style={{ fontVariant: ['tabular-nums'] }}
                >
                  {String(index + 1)}
                </Text>
                {set.id === best ? (
                  <View accessibilityLabel="Bestwert" testID={`set-best-${set.id}`}>
                    <Icon name="star" size={12} color="accent" />
                  </View>
                ) : null}
              </View>
              {takes ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={takes.label}
                  onPress={() => take(set, takes.values)}
                  hitSlop={8}
                  style={[LAST_COLUMN, { minHeight: 44, justifyContent: 'center' }]}
                  testID={`set-take-${set.id}`}
                >
                  {reference}
                </Pressable>
              ) : (
                <View
                  style={LAST_COLUMN}
                  accessible
                  accessibilityLabel={planText ? `Plan ${planText}` : last.label}
                >
                  {reference}
                </View>
              )}
              {view ? (
                <View
                  style={{ width: width.field * fields.length + 6 * (fields.length - 1) }}
                  accessibilityLiveRegion="polite"
                >
                  <Text
                    variant={large ? 'cardTitle' : 'bodyStrong'}
                    color="accent"
                    style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}
                    testID={`set-countdown-${set.id}`}
                  >
                    {`${view.phase === 'countdown' ? 'gleich ' : ''}${timerClock(view.remainingMs)}`}
                  </Text>
                </View>
              ) : (
                fields.map((field, column) => {
                  const marked = unsure.some((key) => key === field.key);
                  // Spec 0154 (R-08): an unsure value of last time is no Vorgabe.
                  const hint =
                    before && !unsureFields(before).some((key) => key === field.key)
                      ? setFieldText(field.key, before[field.key])
                      : undefined;
                  const own = setFieldText(field.key, set[field.key]);
                  const empty = !done && !shownAsPlan;
                  return (
                    <View key={field.key} style={{ width: width.field }}>
                      <CellField
                        value={empty ? '' : own}
                        onCommit={(typed) => enter(set, field, typed)}
                        marked={marked && !props.readOnly}
                        onConfirm={() =>
                          props.onChange((current) =>
                            confirmSetValue(current, exercise.id, set.id, field.key),
                          )
                        }
                        accessibilityLabel={`${name}, ${SPOKEN[field.key]}${
                          marked ? ', unsicher gelesen – antippen zum Bestätigen' : ''
                        }`}
                        keyboard={field.keyboard}
                        placeholder={(empty && own) || hint || undefined}
                        ref={
                          marked && !props.readOnly
                            ? (node: unknown) => unsureField(`${set.id}:${field.key}`, node)
                            : undefined
                        }
                        large={large}
                        editable={!props.readOnly}
                        autoFocus={column === 0 && set.id === focusSet}
                        testID={`set-${set.id}-${field.key}`}
                      />
                    </View>
                  );
                })
              )}
              {timed ? (
                <View style={{ width: width.play, alignItems: 'center' }}>
                  {!done && set.durationS !== undefined && !props.readOnly ? (
                    <IconButton
                      icon={view ? 'square' : 'play'}
                      label={view ? `${name} stoppen` : `${name} herunterzählen`}
                      variant={view ? 'live' : 'soft'}
                      size={40}
                      onPress={() => play(set)}
                      testID={`set-play-${set.id}`}
                    />
                  ) : null}
                </View>
              ) : null}
              {props.readOnly ? null : (
                <View style={{ width: width.menu, alignItems: 'center' }}>
                  <Menu<'note' | 'delete'>
                    trigger="icon"
                    icon="ellipsis"
                    iconSize={large ? 44 : 36}
                    label="Mehr"
                    accessibilityLabel={`Mehr zu ${name}`}
                    options={[
                      { value: 'note', label: set.note ? 'Notiz ändern' : 'Notiz' },
                      { value: 'delete', label: 'Satz löschen' },
                    ]}
                    onChange={(action) => {
                      if (action === 'delete') removeWithUndo(set, index);
                      else {
                        props.onNote({
                          title: `Notiz zu ${name}`,
                          initial: set.note ?? '',
                          save: (text) =>
                            props.onChange((current) =>
                              setSetNote(current, exercise.id, set.id, text),
                            ),
                        });
                      }
                    }}
                    testID={`set-more-${set.id}`}
                  />
                </View>
              )}
            </Row>
            {set.note ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Notiz zu ${name}: ${set.note}`}
                disabled={props.readOnly}
                onPress={() =>
                  props.onNote({
                    title: `Notiz zu ${name}`,
                    initial: set.note ?? '',
                    save: (text) =>
                      props.onChange((current) => setSetNote(current, exercise.id, set.id, text)),
                  })
                }
                style={{ paddingLeft: width.index + 6, minHeight: 28, justifyContent: 'center' }}
              >
                <Row gap={6}>
                  <Icon name="sticky-note" size={14} color="muted" />
                  <Text
                    variant="small"
                    color="muted"
                    style={{ flex: 1 }}
                    testID={`set-note-${set.id}`}
                  >
                    {set.note}
                  </Text>
                </Row>
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {props.readOnly || (full && !planning) ? null : (
        <Row gap={8}>
          {full ? null : (
            <Button
              label="Satz"
              icon="plus"
              variant="ghost"
              size="sm"
              accessibilityLabel={`Satz zu ${props.person ? `${exercise.name} von ${props.person}` : exercise.name} hinzufügen`}
              onPress={add}
              testID={`set-add-${exercise.id}`}
            />
          )}
          {planning ? (
            <>
              <Text variant="small" color="muted" style={{ flex: 1 }}>
                Felder sind der Plan
              </Text>
              <Button
                label="Fertig"
                variant="secondary"
                size="sm"
                accessibilityLabel={`Plan von ${exercise.name} fertig`}
                onPress={() => setPlanEditing(exercise.id, false)}
                testID={`set-plan-done-${exercise.id}`}
              />
            </>
          ) : null}
        </Row>
      )}
    </View>
  );
}

/** „Letztes Mal“ takes the room left, on wide screens no more than this, so the row stays together. */
const LAST_COLUMN = { flex: 1, minWidth: 0, maxWidth: 200 } as const;

function Head(props: { width: number; center?: boolean; children: string }) {
  return (
    <View style={{ width: props.width }}>
      <Text
        variant="small"
        color="muted"
        numberOfLines={1}
        style={props.center ? { textAlign: 'center' } : undefined}
      >
        {props.children}
      </Text>
    </View>
  );
}
