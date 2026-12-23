import {
  addTrainingPartnerWithUndo,
  copyPlan,
  copyTraining,
  trainTogether,
  trainTogetherWithUndo,
  undoJoin,
  type JoinUndo,
  useCurrentMemberId,
  useHousehold,
  useSportColors,
  useSportTypes,
  useToday,
  useWorkouts,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  genitive,
  sportQuickDays,
  togetherCandidates,
  workoutTitle,
  type ISODate,
  type Workout,
} from '@housekeeping/core';
import {
  Button,
  GroupLabel,
  Icon,
  List,
  ListRow,
  PersonDot,
  Row,
  Sheet,
  Stack,
  SwitchRow,
  Text,
  toast,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { createContext, useContext, useState, type ReactNode } from 'react';

import { DayChoice } from './day-choice';
import { firstName, useMemberNames } from './sport-labels';
import { tellRefusal } from './training-change';
import { workoutHref } from './sport-links';
import { EntryChoice, useEntryChoice } from './plan-choice';
import { DaysCalendar, DaysTermine, planDaysLabel, useDaysPlan } from './plan-days';

// Spec 0143: „Für mich kopieren“ (REQ-003) and „Gemeinsam trainieren“ (REQ-006) from the page of a
// training and the Termin; spec 0148, REQ-004: „Für Nadja kopieren“ from my training. Every action
// goes through the offline queue.

interface TogetherValue {
  /**
   * REQ-003: opens „Für mich kopieren“ for another person's training; spec 0148: with `memberId`
   * „Für Nadja kopieren“ for mine.
   */
  copy: (workout: Workout, options?: { together?: boolean; memberId?: string }) => void;
  /** REQ-006: at another person's training I join; at mine I choose who joins. */
  trainTogether: (workout: Workout) => void;
  /** Who „Gemeinsam trainieren“ would bring in; empty: no button. */
  candidates: (workout: Workout) => string[];
  /**
   * Spec 0151, REQ-001: ⋯ „Nadja dazunehmen“ at my training, „Mitmachen“ (me) at hers; the page
   * stays, both see the same group.
   */
  join: (workout: Workout, memberId: string) => void;
}

const TogetherContext = createContext<TogetherValue>({
  copy: () => undefined,
  trainTogether: () => undefined,
  candidates: () => [],
  join: () => undefined,
});

export function useTogether(): TogetherValue {
  return useContext(TogetherContext);
}

type Request =
  | { kind: 'copy'; workoutId: string; together: boolean; memberId?: string }
  | { kind: 'partner'; workoutId: string };

type Shown = Request & { opening: number };

export function TogetherProvider(props: { children: ReactNode }) {
  const router = useRouter();
  const workouts = useWorkouts();
  const me = useCurrentMemberId();
  const memberIds = useHousehold().memberIds;
  const names = useMemberNames();
  const [shown, setShown] = useState<Shown>();
  const [visible, setVisible] = useState(false);

  const candidates = (workout: Workout) => {
    const open = togetherCandidates(workout, workouts, memberIds);
    // At another person's training only I can join from my device.
    return workout.memberId === me ? open : open.filter((id) => id === me);
  };
  const show = (next: Request) => {
    setShown((before) => ({ ...next, opening: (before?.opening ?? 0) + 1 }));
    setVisible(true);
  };
  // Spec 0201, REQ-010 (SH11-16), Entscheidung 9: „Rückgängig“ undoes exactly what the join did.
  const takeOut = (undo: JoinUndo) => {
    try {
      undoJoin(undo);
    } catch (caught) {
      tellRefusal(caught, 'Das ließ sich nicht zurücknehmen.');
    }
  };
  const addPartner = (workout: Workout, memberId: string) => {
    try {
      const { undo } = addTrainingPartnerWithUndo(workout.id, memberId);
      const name = firstName(names[memberId] ?? '');
      toast.show({
        message: `${name} trainiert mit`,
        actionLabel: 'Rückgängig',
        onAction: () => takeOut(undo),
      });
    } catch (caught) {
      tellRefusal(caught, 'Das ließ sich nicht verbinden.');
    }
  };
  const value: TogetherValue = {
    candidates,
    join: (workout, memberId) => {
      if (workout.memberId === me || memberId !== me) {
        addPartner(workout, memberId);
        return;
      }
      try {
        const { undo } = trainTogetherWithUndo(workout.id);
        toast.show({
          message: 'Du trainierst mit',
          actionLabel: 'Rückgängig',
          onAction: () => takeOut(undo),
        });
      } catch (caught) {
        tellRefusal(caught, 'Das ließ sich nicht verbinden.');
      }
    },
    copy: (workout, options) =>
      show({
        kind: 'copy',
        workoutId: workout.id,
        together: options?.together === true,
        memberId: options?.memberId,
      }),
    trainTogether: (workout) => {
      if (workout.memberId !== me) {
        // REQ-006 (spec 0148: nothing runs): my training of her day is linked with hers, else I
        // get a copy in her group on her day; then mine opens.
        try {
          const mine = trainTogether(workout.id);
          router.push(workoutHref(mine.id));
        } catch (caught) {
          tellRefusal(caught, 'Das ließ sich nicht verbinden.');
        }
        return;
      }
      const open = candidates(workout);
      // One person to choose (two of us): no window in between.
      if (open.length === 1 && open[0]) addPartner(workout, open[0]);
      else if (open.length > 1) show({ kind: 'partner', workoutId: workout.id });
    },
  };

  const workout = shown
    ? workouts.find((candidate) => candidate.id === shown.workoutId)
    : undefined;
  return (
    <TogetherContext.Provider value={value}>
      {props.children}
      {shown?.kind === 'copy' && workout ? (
        <CopySheet
          key={shown.opening}
          visible={visible}
          source={workout}
          together={shown.together}
          memberId={shown.memberId}
          onClose={() => setVisible(false)}
        />
      ) : null}
      {shown?.kind === 'partner' && workout ? (
        <PartnerSheet
          key={shown.opening}
          visible={visible}
          workout={workout}
          candidates={value.candidates(workout)}
          onClose={() => setVisible(false)}
          onPick={(memberId) => {
            setVisible(false);
            addPartner(workout, memberId);
          }}
        />
      ) : null}
    </TogetherContext.Provider>
  );
}

/** „4 Übungen · Gewichte aus deinem Verlauf“, „3 Routen“: what the copy brings (REQ-003). */
function copySummary(source: Workout, weights = 'Gewichte aus deinem Verlauf'): string {
  const parts: string[] = [];
  const exercises = source.exercises.length;
  if (exercises > 0) {
    parts.push(exercises === 1 ? '1 Übung' : `${exercises} Übungen`, weights);
  }
  const routes = source.routes?.length ?? 0;
  if (routes > 0) parts.push(routes === 1 ? '1 Route' : `${routes} Routen`);
  return parts.length > 0 ? parts.join(' · ') : 'Ohne Übungen';
}

/**
 * „Für mich kopieren“ (REQ-003) and „Für Nadja kopieren“ (spec 0148, REQ-004): what comes, the day
 * (preselected the training's day unless it is over), „Gemeinsam trainieren“ at a
 * training on its day when the copy is mine. The copy's sets are open; its page opens.
 */
function CopySheet(props: {
  visible: boolean;
  source: WorkoutListItem;
  together: boolean;
  /** Whose copy; without it mine. */
  memberId?: string;
  onClose: () => void;
}) {
  const { source } = props;
  const router = useRouter();
  const today = useToday();
  const sportTypes = useSportTypes();
  const names = useMemberNames();
  const [date, setDate] = useState<ISODate>(source.date >= today ? source.date : today);
  const [together, setTogether] = useState(props.together);
  const [error, setError] = useState<string>();
  const owner = firstName(names[source.memberId ?? ''] ?? '');
  const forOther = props.memberId !== undefined;
  const target = forOther ? firstName(names[props.memberId ?? ''] ?? '') : '';
  // Spec 0230, AC-022: also a day gone by, the training's own first.
  const quickDays = sportQuickDays(today, { past: true, suggested: source.date });
  // Together only with a training that happens on the chosen day, and only for me.
  const [several, setSeveral] = useState(false);
  const canJoin = !several && !forOther && date === source.date;
  // Spec 0158, REQ-008: the copy hangs at a Termin of its day; on the same day the original's.
  const me = useCurrentMemberId();
  const memberId = props.memberId ?? me;
  const { seriesId, sportKey } = source;
  const preset = { date: source.date, link: source };
  const termin = useEntryChoice({ date, seriesId, sportKey, preset, people: [memberId] });
  // Spec 0235: the same copy on several days, never together (Entscheidung 12).
  const [dayByHand, setDayByHand] = useState(false);
  const days = useDaysPlan({
    open: several,
    setOpen: setSeveral,
    chosenDay: dayByHand ? date : undefined,
    termin,
    seriesId,
    sportKey,
    name: source.name,
    memberIds: [memberId],
    preset,
  });
  const problem = several ? days.problem : termin.problem;
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (busy) return;
    setError(undefined);
    try {
      setBusy(true);
      if (several) {
        const title = workoutTitle(source, sportTypes);
        if (await days.run(copyPlan(source, memberId), title)) props.onClose();
        return;
      }
      const link = await termin.resolve();
      const copy = copyTraining(source.id, {
        date,
        start: false,
        together: canJoin && together,
        memberId: props.memberId,
        link,
      });
      props.onClose();
      router.push(workoutHref(copy.id));
    } catch (caught) {
      setError(
        caught instanceof Error && caught.name === 'Error'
          ? caught.message
          : 'Das Kopieren ging nicht.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={props.visible}
      onClose={() => {
        days.leave();
        props.onClose();
      }}
      title={forOther ? `Für ${target} kopieren` : 'Für mich kopieren'}
      size="m"
      testID="copy-sheet"
      actions={{
        primary: {
          label: several ? planDaysLabel(days) : 'Kopieren',
          icon: several ? 'calendar-plus' : 'copy',
          onPress: () => void run(),
          disabled: problem !== undefined || busy,
          hint: problem,
          testID: 'copy-plan',
        },
      }}
    >
      <Stack gap={20}>
        <Stack gap={4}>
          <Text variant="bodyStrong" testID="copy-source">
            {forOther
              ? workoutTitle(source, sportTypes)
              : `${workoutTitle(source, sportTypes)} von ${owner}`}
          </Text>
          <Text color="muted" testID="copy-summary">
            {copySummary(source, forOther ? `Gewichte aus ${genitive(target)} Verlauf` : undefined)}
          </Text>
        </Stack>
        <Stack gap={8}>
          <GroupLabel>Tag</GroupLabel>
          <DayChoice
            today={today}
            value={date}
            quick={quickDays}
            past
            onChange={(next) => {
              setDayByHand(true);
              setDate(next);
            }}
            several={{
              ...days.several,
              children: <DaysCalendar days={days} testIDPrefix="copy" />,
            }}
            testIDPrefix="copy-date"
          />
        </Stack>
        {several ? (
          <DaysTermine
            days={days}
            termin={termin}
            withValues={source.exercises.length > 0}
            busy={busy}
            error={error}
            testIDPrefix="copy"
          />
        ) : (
          <EntryChoice choice={termin} testIDPrefix="copy" />
        )}
        {canJoin ? (
          <SwitchRow
            label="Gemeinsam trainieren"
            description={`Mit ${owner} zusammen durchgehen`}
            value={together}
            onValueChange={setTogether}
            testID="copy-together"
          />
        ) : null}
        {error && !several ? (
          <Text variant="small" color="warn" testID="copy-error">
            {error}
          </Text>
        ) : null}
      </Stack>
    </Sheet>
  );
}

/** REQ-006 at my training with several to choose: who trains with me. */
function PartnerSheet(props: {
  visible: boolean;
  workout: Workout;
  candidates: readonly string[];
  onClose: () => void;
  onPick: (memberId: string) => void;
}) {
  const names = useMemberNames();
  const colors = useSportColors();
  return (
    <Sheet
      visible={props.visible}
      onClose={props.onClose}
      title="Gemeinsam trainieren"
      size="s"
      testID="partner-sheet"
    >
      <List testID="partner-list">
        {props.candidates.map((id) => {
          const color = colors[id];
          return (
            <ListRow
              key={id}
              title={names[id] ?? ''}
              leading={color ? <PersonDot color={color} /> : <Icon name="user" size={18} />}
              onPress={() => props.onPick(id)}
              testID={`partner-${id}`}
            />
          );
        })}
      </List>
    </Sheet>
  );
}

/**
 * On the page of a training and at the Termin (REQ-003, REQ-006, REQ-010): „Für mich kopieren“ at
 * another person's, „Gemeinsam trainieren“ while someone can still join. Nothing at a former
 * member's.
 */
export function TogetherActions(props: {
  workout: Workout;
  /** Spec 0148: the page of a training has the copy in its ⋯ instead. */
  withoutCopy?: boolean;
  testID: string;
}) {
  const { workout } = props;
  const me = useCurrentMemberId();
  const today = useToday();
  const together = useTogether();
  if (workout.memberId === null) return null;
  const others = workout.memberId !== me && !props.withoutCopy;
  // Spec 0230, Entscheidung 11: at a day gone by in the ⋯ of the training's page only.
  const join = workout.date >= today && together.candidates(workout).length > 0;
  if (!others && !join) return null;
  return (
    <Row wrap gap={8}>
      {others ? (
        <Button
          label="Für mich kopieren"
          icon="copy"
          variant="secondary"
          size="sm"
          onPress={() => together.copy(workout)}
          testID={`${props.testID}-copy`}
        />
      ) : null}
      {join ? (
        <Button
          label="Gemeinsam trainieren"
          icon="users"
          variant="secondary"
          size="sm"
          onPress={() => together.trainTogether(workout)}
          testID={`${props.testID}-together`}
        />
      ) : null}
    </Row>
  );
}
