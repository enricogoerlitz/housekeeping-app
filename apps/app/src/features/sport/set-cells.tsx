import { useCurrentMemberId, useMembers, useWorkouts } from '@housekeeping/api';
import {
  bestSetId,
  completeSet,
  exerciseLogType,
  heldSeconds,
  lastTimeOf,
  lastTimeSet,
  putBackSet,
  removeSet,
  removeSetWithUndo,
  repeatForNextSet,
  restoreSet,
  saveSetSheet,
  setCellView,
  setCountdownView,
  setFieldText,
  setSheetLastReference,
  setSheetReference,
  setSheetRepeat,
  setSheetTexts,
  setValuesOf,
  setValuesText,
  tableFields,
  tickTimedSet,
  timerClock,
  WORKOUT_SETS_MAX,
  type SetCellMode,
  type SetValues,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from '@housekeeping/core';
import {
  ariaRef,
  Button,
  haptic,
  Icon,
  keyboardFocusRing,
  openKeyboardNow,
  Row,
  Text,
  toast,
  useBreakpoint,
  useTheme,
} from '@housekeeping/ui';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, View, type ViewStyle } from 'react-native';

import { SetGlow, useUnsureField } from './capture-glow';
import { setPlanEditing, usePlanEditing } from './plan-editing';
import { SetSheet, type SetSheetLive, type SetSheetRequest } from './set-sheet';
import { firstName } from './sport-labels';
import { useSportTimer, useTimerNow } from './timer-context';

/** A change of the training, saved as a whole document (spec 0132, REQ-013). */
export type TrainingChange = (change: (workout: Workout) => Workout) => void;

// Spec 0159, REQ-002: Übungs-⋯ › „Satz eintragen“ opens the sheet of the cells, which sit apart.
const entries = new Map<string, () => void>();

/** Opens the sheet for the first open set of the exercise, else for a new one. */
export function openSetEntry(exerciseId: string): void {
  entries.get(exerciseId)?.();
}

/** Keeps a long press from selecting the cell's text in Safari. */
const NO_SELECT = (
  Platform.OS === 'web' ? { userSelect: 'none', WebkitTouchCallout: 'none' } : {}
) as ViewStyle;

/**
 * The sets of one exercise in one training as a row of cells (spec 0159, REQ-001): swiped on a
 * phone, wrapping on wider screens; „+“ last. A tap on an open set with a plan (or „Zuletzt“) makes
 * it done with „Rückgängig“, a set „Zeit“ counts down (REQ-004), a done set and „+“ open the sheet;
 * a long press opens it for any set (REQ-002). In a plan, a Vorlage or „Plan ändern“ the cells are
 * the plan (REQ-005). Also one person's row in a training of several (`person`, REQ-006).
 */
export function SetCells(props: {
  workout: Workout;
  exercise: WorkoutExercise;
  /** Up to today: a tap makes a set done (`ticksOnEntry`); false for plans and Vorlagen. */
  ticks: boolean;
  readOnly: boolean;
  large?: boolean;
  onChange: TrainingChange;
  /** Read before „Satz 1“, e.g. „Nadja“. */
  person?: string;
}) {
  const { workout, exercise } = props;
  const workouts = useWorkouts();
  const { isPhone } = useBreakpoint();
  const large = props.large === true;
  const logType = exerciseLogType(exercise);
  const lastTime = useMemo(
    () => lastTimeOf(workouts, workout, exercise),
    [workouts, workout, exercise],
  );
  const best = useMemo(() => bestSetId(workouts, workout, exercise), [workouts, workout, exercise]);
  const who = props.person ? `${props.person}, ` : '';
  const planning = usePlanEditing(exercise.id) && props.ticks && !props.readOnly;
  const mode: SetCellMode = props.ticks && !planning ? 'training' : 'plan';
  const [sheet, setSheet] = useState<{
    request: SetSheetRequest;
    setId: string;
    isNew: boolean;
    opening: number;
  }>();
  const [sheetVisible, setSheetVisible] = useState(false);
  const me = useCurrentMemberId();
  const members = useMembers();
  // Spec 0201, REQ-005 (SA11-12): the open set as it is now, so the sheet shows what someone
  // else saved meanwhile.
  const liveSet = sheet?.isNew ? undefined : exercise.sets.find((set) => set.id === sheet?.setId);
  const editor = workout.updatedBy;
  const live: SetSheetLive | undefined = liveSet
    ? {
        texts: setSheetTexts(exercise, liveSet, mode),
        valuesText: setValuesText(setValuesOf(liveSet), logType),
        by:
          editor && editor !== me
            ? firstName(members.find((member) => member.id === editor)?.name ?? '')
            : undefined,
      }
    : undefined;

  // Spec 0144, REQ-011: an open set „Zeit“ counts down and is done at its end.
  const timer = useSportTimer();
  const counting =
    timer.run?.mode === 'circuit' &&
    timer.run.set?.workoutId === workout.id &&
    timer.run.set.exerciseId === exercise.id;
  const now = useTimerNow(counting);

  const nameOf = (index: number) => `${who}${exercise.name} Satz ${index + 1}`;

  const open = (set: WorkoutSet | undefined) => {
    const index = set
      ? exercise.sets.findIndex((item) => item.id === set.id)
      : exercise.sets.length;
    const before = lastTimeSet(lastTime, index);
    const reference = setSheetReference(exercise, set, logType, before);
    // REQ-005: in a plan the fields hold the plan already; above them only „Zuletzt“.
    const shown =
      mode === 'plan' ? setSheetReference({ sets: [] }, { id: '' }, logType, before) : reference;
    // Spec 0201, REQ-011 (SA11-03): „Zuletzt … übernehmen“ beside the plan.
    const lastReference =
      mode === 'plan' ? undefined : setSheetLastReference(exercise, set, logType, before);
    // Spec 0231, REQ-003: the set done last, entered with one tap; a line that says the same goes.
    const repeat = mode === 'plan' ? undefined : setSheetRepeat(exercise, set, logType, before);
    const fields = tableFields(exercise);
    // Spec 0170, AC-001 (SP-01): the number pad at once, not the letters first.
    openKeyboardNow({ inputMode: fields[0]?.keyboard === 'number' ? 'numeric' : 'decimal' });
    setSheet((before) => ({
      setId: set?.id ?? crypto.randomUUID(),
      isNew: set === undefined,
      opening: (before?.opening ?? 0) + 1,
      request: {
        title: `${mode === 'plan' ? 'Plan · ' : ''}${props.person ? `${props.person}: ` : ''}${exercise.name} · Satz ${index + 1}`,
        fields,
        texts: setSheetTexts(exercise, set, mode, reference?.values),
        reference: repeat && !set ? undefined : shown,
        lastReference: lastReference?.text === repeat?.text ? undefined : lastReference,
        repeat,
        note: set?.note ?? '',
        existing: set !== undefined,
        reopens: mode === 'training' && set?.doneAt !== undefined,
        exercise,
      },
    }));
    setSheetVisible(true);
  };

  // REQ-002: „Satz eintragen“ from the exercise's ⋯.
  const openFirst = () => open(exercise.sets.find((set) => set.doneAt === undefined));
  useEffect(() => {
    entries.set(exercise.id, openFirst);
    return () => {
      if (entries.get(exercise.id) === openFirst) entries.delete(exercise.id);
    };
  });

  const take = (set: WorkoutSet, index: number, values: SetValues | undefined) => {
    haptic('check');
    props.onChange((current) =>
      completeSet(current, exercise.id, set.id, values, new Date().toISOString()),
    );
    // AC-004: a mistaken tap is gone with one tap.
    toast.show({
      message: `${nameOf(index)}: ${setValuesText(values ?? setValuesOf(set), logType)} eingetragen`,
      // Spec 0200, REQ-009 (SH11-08): one place on the training page, as „Mit KI ausfüllen“.
      place: 'bottom',
      actionLabel: 'Rückgängig',
      onAction: () => props.onChange((current) => putBackSet(current, exercise.id, set)),
    });
  };

  /** Spec 0231, REQ-003: „Wie Satz 1“, from the sheet or below the cells; saved at once. */
  const enterRepeat = (
    target: { setId: string; isNew: boolean },
    values: SetValues,
    note: string | null,
  ) => {
    const set = exercise.sets.find((item) => item.id === target.setId);
    const index = set ? exercise.sets.indexOf(set) : exercise.sets.length;
    haptic('check');
    props.onChange((current) =>
      saveSetSheet(
        current,
        exercise.id,
        { ...target, values, note },
        { mode: 'training', now: new Date().toISOString() },
      ),
    );
    toast.show({
      message: `${nameOf(index)}: ${setValuesText(values, logType)} eingetragen`,
      place: 'bottom',
      actionLabel: 'Rückgängig',
      onAction: () =>
        props.onChange((current) =>
          set
            ? putBackSet(current, exercise.id, set)
            : removeSet(current, exercise.id, target.setId),
        ),
    });
  };

  const play = (set: WorkoutSet, index: number) => {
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
    // work, it is done with the time held.
    if (view.phase === 'countdown') {
      timer.clear();
      return;
    }
    const held = heldSeconds(run, at);
    timer.clear();
    haptic('check');
    props.onChange((current) => tickTimedSet(current, source, new Date().toISOString(), held));
    toast.show({
      message: `${nameOf(index)}: ${setFieldText('durationS', held)} eingetragen`,
      place: 'bottom',
      actionLabel: 'Rückgängig',
      onAction: () => props.onChange((current) => putBackSet(current, exercise.id, set)),
    });
  };

  const removeWithUndo = (setId: string) => {
    const index = exercise.sets.findIndex((item) => item.id === setId);
    const removed = removeSetWithUndo(workout, exercise.id, setId).removed;
    if (!removed) return;
    props.onChange((current) => removeSetWithUndo(current, exercise.id, setId).workout);
    toast.show({
      message: `${nameOf(index)} gelöscht`,
      place: 'bottom',
      actionLabel: 'Rückgängig',
      onAction: () => props.onChange((current) => restoreSet(current, removed)),
    });
  };

  const next =
    mode === 'training' && !props.readOnly ? repeatForNextSet(exercise, lastTime) : undefined;
  const full = exercise.sets.length >= WORKOUT_SETS_MAX;
  const cells: ReactNode[] = exercise.sets.map((set, index) => {
    const countdown = counting ? setCountdownView(timer.run, set.id, now) : undefined;
    const view = setCellView(set, logType, { mode, before: lastTimeSet(lastTime, index) });
    const press = () => {
      if (countdown || view.tap === 'timer') play(set, index);
      else if (view.tap === 'take') take(set, index, view.takes);
      else open(set);
    };
    return (
      <SetCell
        key={set.id}
        set={set}
        name={nameOf(index)}
        value={countdown ? timerClock(countdown.remainingMs) : view.value}
        caption={countdown ? (countdown.phase === 'countdown' ? 'gleich' : 'läuft') : view.caption}
        lastTime={countdown ? undefined : view.hint}
        spoken={
          countdown
            ? `${countdown.phase === 'countdown' ? 'beginnt in' : 'noch'} ${timerClock(countdown.remainingMs)}`
            : view.spoken
        }
        done={view.state === 'done'}
        live={countdown !== undefined}
        timer={view.tap === 'timer'}
        best={set.id === best}
        unsure={view.unsure && !props.readOnly}
        large={large}
        readOnly={props.readOnly}
        hint={
          view.tap === 'sheet'
            ? mode === 'plan'
              ? 'Plan bearbeiten'
              : 'Satz bearbeiten'
            : view.tap === 'timer'
              ? 'Tippen startet den Countdown, Halten öffnet den Satz'
              : 'Tippen trägt ein, Halten öffnet den Satz'
        }
        longPress={view.tap === 'sheet' ? undefined : () => open(set)}
        onPress={press}
      />
    );
  });
  if (!props.readOnly && !full)
    cells.push(
      <AddCell
        key="add"
        large={large}
        label={`Satz zu ${props.person ? `${exercise.name} von ${props.person}` : exercise.name} hinzufügen`}
        onPress={() => open(undefined)}
        testID={`set-add-${exercise.id}`}
      />,
    );

  const gap = large ? 10 : 8;
  return (
    <View style={{ gap: 8 }} testID={`sets-${workout.id}-${exercise.id}`}>
      {cells.length === 0 ? null : isPhone ? (
        // REQ-001: on a phone the row swipes sideways and keeps the card short.
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap }}
          keyboardShouldPersistTaps="handled"
        >
          {cells}
        </ScrollView>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>{cells}</View>
      )}
      {next ? (
        // Spec 0231, AC-016: heavier than planned: the next set takes one tap too, no long press.
        <Button
          label={next.label}
          variant="secondary"
          accessibilityLabel={`${who}${exercise.name} ${next.label} eintragen`}
          onPress={() =>
            enterRepeat({ setId: next.set.id, isNew: false }, next.values, next.set.note ?? null)
          }
          testID={`set-repeat-${exercise.id}`}
        />
      ) : null}
      {planning ? (
        <Row gap={8}>
          <Text variant="small" color="muted" style={{ flex: 1 }}>
            Die offenen Sätze sind der Plan
          </Text>
          <Button
            label="Fertig"
            variant="secondary"
            size="sm"
            accessibilityLabel={`Plan von ${exercise.name} fertig`}
            onPress={() => setPlanEditing(exercise.id, false)}
            testID={`set-plan-done-${exercise.id}`}
          />
        </Row>
      ) : null}
      {sheet ? (
        <SetSheet
          key={`set-sheet-${sheet.opening}`}
          visible={sheetVisible}
          request={sheet.request}
          workoutId={workout.id}
          live={live}
          onClose={() => setSheetVisible(false)}
          onDelete={() => {
            setSheetVisible(false);
            removeWithUndo(sheet.setId);
          }}
          onRepeat={(values, note) => {
            setSheetVisible(false);
            enterRepeat({ setId: sheet.setId, isNew: sheet.isNew }, values, note);
          }}
          onSave={(values, note) => {
            setSheetVisible(false);
            props.onChange((current) =>
              saveSetSheet(
                current,
                exercise.id,
                { setId: sheet.setId, isNew: sheet.isNew, values, note },
                { mode, now: new Date().toISOString() },
              ),
            );
          }}
        />
      ) : null}
    </View>
  );
}

const CELL = { minWidth: 76, minHeight: 56 } as const;
const CELL_LARGE = { minWidth: 92, minHeight: 68 } as const;

function SetCell(props: {
  set: WorkoutSet;
  name: string;
  value: string;
  caption: string;
  /** Spec 0201, REQ-011: „Zuletzt 8 × 65“ under a plan that differs. */
  lastTime?: string;
  spoken: string;
  done: boolean;
  /** Its Satz-Countdown runs. */
  live: boolean;
  timer: boolean;
  best: boolean;
  unsure: boolean;
  large: boolean;
  readOnly: boolean;
  hint: string;
  longPress?: () => void;
  onPress: () => void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const unsureField = useUnsureField();
  const { set } = props;
  // Spec 0200, REQ-005 (SH11-03): the long press fires on a timer, where iOS gives no keyboard; the
  // sheet opens when the finger lifts, inside that touch, so `openKeyboardNow` brings the pad.
  const held = useRef(false);
  const spoken = `${props.name}, ${props.spoken}${props.best ? ', Bestwert' : ''}${
    props.unsure ? ', unsicher gelesen' : ''
  }${set.note ? `, Notiz: ${set.note}` : ''}`;
  return (
    <Pressable
      testID={`set-${set.id}`}
      ref={(node) => {
        // react-native-web drops accessibilityHint; the web reads the hint as aria-description.
        ariaRef({ 'aria-description': props.readOnly ? undefined : props.hint })(node);
        if (props.unsure) unsureField(`${set.id}:cell`, node);
      }}
      disabled={props.readOnly}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint={props.readOnly ? undefined : props.hint}
      accessibilityActions={
        props.longPress ? [{ name: 'longpress', label: 'Andere Werte eintragen' }] : undefined
      }
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'longpress') props.longPress?.();
      }}
      onPress={props.onPress}
      onLongPress={
        props.longPress
          ? () => {
              held.current = true;
            }
          : undefined
      }
      onPressOut={() => {
        if (!held.current) return;
        held.current = false;
        props.longPress?.();
      }}
      delayLongPress={450}
      style={(state) => {
        const { focused } = state as { focused?: boolean };
        return [
          {
            ...(props.large ? CELL_LARGE : CELL),
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: theme.shape.radius.tile,
            borderWidth: 2,
            borderStyle: props.done || props.live || props.unsure ? 'solid' : 'dashed',
            borderColor: props.unsure
              ? c.warnText
              : props.best || props.live
                ? c.accent
                : props.done
                  ? c.accentSoft
                  : c.checkLine,
            backgroundColor: props.unsure
              ? c.warnBg
              : props.done || props.live
                ? c.accentSoft
                : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            opacity: state.pressed ? 0.7 : 1,
          },
          NO_SELECT,
          keyboardFocusRing(theme, focused),
        ];
      }}
    >
      <SetGlow setId={set.id} />
      <Text
        // REQ-001: an open set's plan stands faint, never like a value entered.
        variant={props.done || props.live ? (props.large ? 'cardTitle' : 'bodyStrong') : 'body'}
        color={props.live ? 'accent' : props.done ? 'text' : 'muted'}
        style={{ fontVariant: ['tabular-nums'] }}
        numberOfLines={1}
        testID={`set-value-${set.id}`}
      >
        {props.value}
      </Text>
      <Row gap={3}>
        {props.best ? (
          <View testID={`set-best-${set.id}`}>
            <Icon name="star" size={12} color="accent" />
          </View>
        ) : null}
        {props.timer && !props.live ? <Icon name="play" size={12} color="accent" /> : null}
        {props.caption ? (
          <Text
            variant="small"
            color={props.live ? 'accent' : 'muted'}
            numberOfLines={1}
            testID={`set-caption-${set.id}`}
          >
            {props.unsure ? `${props.caption} ?` : props.caption}
          </Text>
        ) : null}
        {set.note ? (
          <View testID={`set-note-${set.id}`}>
            <Icon name="sticky-note" size={12} color="muted" />
          </View>
        ) : null}
      </Row>
      {props.lastTime ? (
        <Text
          variant="small"
          color="muted"
          style={{ fontVariant: ['tabular-nums'] }}
          numberOfLines={1}
          testID={`set-last-${set.id}`}
        >
          {props.lastTime}
        </Text>
      ) : null}
    </Pressable>
  );
}

function AddCell(props: { large: boolean; label: string; onPress: () => void; testID: string }) {
  const theme = useTheme();
  return (
    <Pressable
      testID={props.testID}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      style={(state) => {
        const { focused } = state as { focused?: boolean };
        return [
          {
            ...(props.large ? CELL_LARGE : CELL),
            minWidth: props.large ? 68 : 56,
            borderRadius: theme.shape.radius.tile,
            borderWidth: 2,
            borderStyle: 'dashed',
            borderColor: theme.colors.border,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: state.pressed ? 0.7 : 1,
          },
          keyboardFocusRing(theme, focused),
        ];
      }}
    >
      <Icon name="plus" size={22} color="muted" />
    </Pressable>
  );
}
