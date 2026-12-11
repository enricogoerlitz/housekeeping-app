import { useToday, useWorkouts } from '@housekeeping/api';
import {
  addNextSet,
  bestSetId,
  confirmSetValue,
  enterSetValue,
  exerciseLogType,
  heldSeconds,
  lastTimeOf,
  lastTimeSet,
  parseSetField,
  removeSetWithUndo,
  restoreSet,
  setCountdownView,
  setFieldText,
  setLabel,
  setSetField,
  setSetNote,
  tableFields,
  tickTimedSet,
  timerClock,
  toggleSet,
  unsureFields,
  WORKOUT_SETS_MAX,
  type SetFormField,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from '@housekeeping/core';
import {
  Button,
  CellField,
  Checkbox,
  haptic,
  Icon,
  IconButton,
  Menu,
  Row,
  Text,
  toast,
} from '@housekeeping/ui';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { SetGlow } from './capture-glow';
import type { NoteRequest } from './note-sheet';
import { useSportTimer, useTimerNow } from './timer-context';

/** A change of the training, saved as a whole document (spec 0132, REQ-013). */
export type TrainingChange = (change: (workout: Workout) => Workout) => void;

/** Column widths of the table; bigger „Im Studio“ (REQ-008). */
function columns(large: boolean) {
  return {
    index: large ? 28 : 32,
    // „Im Studio“ the rows grow taller and the digits bigger, hardly wider: a phone keeps room for
    // „Zuletzt“.
    field: large ? 66 : 60,
    check: 44,
    menu: large ? 44 : 36,
  };
}

/**
 * The set table of one exercise in one training (spec 0148, REQ-005, REQ-006, REQ-013): per set its
 * number (a star for a new Bestwert), „Letztes Mal“, a field per value and ✓, ⋯ with Notiz and
 * „Satz löschen“; below „+ Satz“. A typed value is saved on leaving the field and ticks the set
 * (`ticks`: a training up to today; a plan or a Vorlage ticks nothing and has no ✓). Spec 0143: also
 * one person's table in a training of several people (`person`).
 */
export function SetTable(props: {
  workout: Workout;
  exercise: WorkoutExercise;
  /** Up to today: typing ticks off and ✓ is there (`ticksOnEntry`); false for plans and Vorlagen. */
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
    props.onChange((current) =>
      props.ticks
        ? enterSetValue(current, exercise.id, set.id, field.key, next, {
            now: new Date().toISOString(),
            today,
          })
        : setSetField(current, exercise.id, set.id, field.key, next),
    );
  };

  const toggle = (set: WorkoutSet) => {
    haptic('check');
    props.onChange((current) => toggleSet(current, exercise.id, set.id, new Date().toISOString()));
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
  };

  const removeWithUndo = (set: WorkoutSet, index: number) => {
    const removed = removeSetWithUndo(workout, exercise.id, set.id).removed;
    if (!removed) return;
    props.onChange((current) => removeSetWithUndo(current, exercise.id, set.id).workout);
    toast.show({
      message: `${who}Satz ${index + 1} gelöscht`,
      actionLabel: 'Rückgängig',
      onAction: () => props.onChange((current) => restoreSet(current, removed)),
    });
  };

  const add = () => {
    const id = crypto.randomUUID();
    setFocusSet(id);
    props.onChange((current) => addNextSet(current, exercise.id, id, lastTime));
  };

  const timed = logType === 'time';
  const full = exercise.sets.length >= WORKOUT_SETS_MAX;
  const testID = `sets-${workout.id}-${exercise.id}`;
  return (
    <View style={{ gap: large ? 10 : 6 }} testID={testID}>
      {exercise.sets.length > 0 ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
        >
          <Head width={width.index}>Satz</Head>
          <View style={LAST_COLUMN}>
            <Text variant="small" color="muted" numberOfLines={1}>
              Zuletzt
            </Text>
          </View>
          {fields.map((field) => (
            <Head key={field.key} width={width.field} center>
              {field.label}
            </Head>
          ))}
          {timed ? <View style={{ width: width.check }} /> : null}
          {props.ticks ? (
            <Head width={width.check} center>
              {'✓'}
            </Head>
          ) : null}
          {props.readOnly ? null : <View style={{ width: width.menu }} />}
        </View>
      ) : null}
      {exercise.sets.map((set, index) => {
        const before = lastTimeSet(lastTime, index);
        const view = counting ? setCountdownView(timer.run, set.id, now) : undefined;
        const done = set.doneAt !== undefined;
        const name = `${who}Satz ${index + 1}`;
        // Spec 0149, REQ-005: values the Mitschrift read unsure stand yellow until confirmed.
        const unsure = unsureFields(set);
        return (
          <View key={set.id} style={{ gap: 2 }} testID={`set-${set.id}`}>
            <SetGlow setId={set.id} />
            <Row gap={6} style={{ minHeight: large ? 60 : 48 }}>
              <Row gap={2} style={{ width: width.index }}>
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
              </Row>
              <View
                style={LAST_COLUMN}
                accessible
                accessibilityLabel={
                  before ? `Letztes Mal ${setLabel(before, logType).value}` : 'Letztes Mal nichts'
                }
              >
                <Text
                  variant={large ? 'body' : 'small'}
                  color="muted"
                  numberOfLines={1}
                  style={{ fontVariant: ['tabular-nums'] }}
                  testID={`set-last-${set.id}`}
                >
                  {before ? setLabel(before, logType).value : '–'}
                </Text>
              </View>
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
                  return (
                    <View key={field.key} style={{ width: width.field }}>
                      <CellField
                        value={setFieldText(field.key, set[field.key])}
                        onCommit={(typed) => enter(set, field, typed)}
                        marked={marked && !props.readOnly}
                        onConfirm={() =>
                          props.onChange((current) =>
                            confirmSetValue(current, exercise.id, set.id, field.key),
                          )
                        }
                        accessibilityLabel={`${name}, ${field.label}${
                          marked ? ', unsicher gelesen – antippen zum Bestätigen' : ''
                        }`}
                        keyboard={field.keyboard}
                        placeholder={
                          before ? setFieldText(field.key, before[field.key]) : undefined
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
                <View style={{ width: width.check, alignItems: 'center' }}>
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
              {props.ticks ? (
                <View style={{ width: width.check, alignItems: 'center' }}>
                  <Checkbox
                    checked={done}
                    label={`${name} abgehakt`}
                    disabled={props.readOnly}
                    onChange={() => toggle(set)}
                    testID={`set-check-${set.id}`}
                  />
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
      {props.readOnly || full ? null : (
        <Row>
          <Button
            label="Satz"
            icon="plus"
            variant="ghost"
            size="sm"
            accessibilityLabel={`Satz zu ${props.person ? `${exercise.name} von ${props.person}` : exercise.name} hinzufügen`}
            onPress={add}
            testID={`set-add-${exercise.id}`}
          />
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
