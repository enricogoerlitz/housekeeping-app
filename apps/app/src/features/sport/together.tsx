import {
  addTrainingPartner,
  copyTraining,
  trainTogether,
  useCurrentMemberId,
  useHousehold,
  useRunningWorkout,
  useSportColors,
  useSportTypes,
  useToday,
  useWorkouts,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  addDays,
  genitive,
  groupPartners,
  PLAN_DAYS_AHEAD,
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

import { DateChips } from '@/features/chores/date-chips';

import { firstName, useMemberNames } from './sport-labels';
import { tellRefusal } from './training-change';
import { trainingHref, workoutHref } from './training-start';

// Spec 0143: „Für mich kopieren“ (REQ-003) and „Gemeinsam trainieren“ (REQ-006) from the page of a
// training, the Termin and the Trainingsmodus. Every action goes through the offline queue.

interface TogetherValue {
  /** REQ-003: opens „Für mich kopieren“ for another person's training. */
  copy: (workout: Workout, options?: { together?: boolean }) => void;
  /**
   * REQ-006: at another person's training I join; at mine I choose who joins. `here`: from the
   * Trainingsmodus, which shows the group itself.
   */
  trainTogether: (workout: Workout, options?: { here?: boolean }) => void;
  /** Who „Gemeinsam trainieren“ would bring in; empty: no button. */
  candidates: (workout: Workout) => string[];
}

const TogetherContext = createContext<TogetherValue>({
  copy: () => undefined,
  trainTogether: () => undefined,
  candidates: () => [],
});

export function useTogether(): TogetherValue {
  return useContext(TogetherContext);
}

type Request =
  | { kind: 'copy'; workoutId: string; together: boolean }
  | { kind: 'partner'; workoutId: string; here: boolean };

type Shown = Request & { opening: number };

export function TogetherProvider(props: { children: ReactNode }) {
  const router = useRouter();
  const workouts = useWorkouts();
  const me = useCurrentMemberId();
  const memberIds = useHousehold().memberIds;
  const names = useMemberNames();
  const myRunning = useRunningWorkout() !== undefined;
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
  const addPartner = (workout: Workout, memberId: string, here: boolean) => {
    try {
      const added = addTrainingPartner(workout.id, memberId);
      const name = firstName(names[memberId] ?? '');
      toast.show({
        message:
          added.status === 'running'
            ? `${name} trainiert mit`
            : `${genitive(name)} Plan ist angelegt`,
      });
      if (!here && workout.status === 'running') router.push(trainingHref(workout.id));
    } catch (caught) {
      tellRefusal(caught, 'Das ließ sich nicht verbinden.');
    }
  };
  const value: TogetherValue = {
    candidates,
    copy: (workout, options) =>
      show({ kind: 'copy', workoutId: workout.id, together: options?.together === true }),
    trainTogether: (workout, options) => {
      const here = options?.here === true;
      if (workout.memberId !== me) {
        // REQ-006: mine running → both are linked; else her running training gets my running
        // copy at once, her plan opens „Für mich kopieren“ with „Gemeinsam trainieren“ on.
        if (workout.status === 'planned' && !myRunning) {
          show({ kind: 'copy', workoutId: workout.id, together: true });
          return;
        }
        try {
          const mine = trainTogether(workout.id);
          if (!here) router.push(trainingHref(mine.id));
        } catch (caught) {
          tellRefusal(caught, 'Das ließ sich nicht verbinden.');
        }
        return;
      }
      const open = candidates(workout);
      // One person to choose (two of us): no window in between.
      if (open.length === 1 && open[0]) addPartner(workout, open[0], here);
      else if (open.length > 1) show({ kind: 'partner', workoutId: workout.id, here });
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
            addPartner(workout, memberId, shown.here);
          }}
        />
      ) : null}
    </TogetherContext.Provider>
  );
}

/** „4 Übungen · Gewichte aus deinem Verlauf“, „3 Routen“: what the copy brings (REQ-003). */
function copySummary(source: Workout): string {
  const parts: string[] = [];
  const exercises = source.exercises.length;
  if (exercises > 0) {
    parts.push(exercises === 1 ? '1 Übung' : `${exercises} Übungen`, 'Gewichte aus deinem Verlauf');
  }
  const routes = source.routes?.length ?? 0;
  if (routes > 0) parts.push(routes === 1 ? '1 Route' : `${routes} Routen`);
  return parts.length > 0 ? parts.join(' · ') : 'Ohne Übungen';
}

/**
 * „Für mich kopieren“ (REQ-003): what comes, the day (from today, preselected the training's day
 * unless it is over), „Gemeinsam trainieren“ at a running or planned training on its day. Today
 * without a running training of mine „Jetzt starten“, beside it „Nur planen“.
 */
function CopySheet(props: {
  visible: boolean;
  source: WorkoutListItem;
  together: boolean;
  onClose: () => void;
}) {
  const { source } = props;
  const router = useRouter();
  const today = useToday();
  const sportTypes = useSportTypes();
  const names = useMemberNames();
  const running = useRunningWorkout() !== undefined;
  const [date, setDate] = useState<ISODate>(source.date >= today ? source.date : today);
  const [together, setTogether] = useState(props.together);
  const [error, setError] = useState<string>();
  const owner = firstName(names[source.memberId ?? ''] ?? '');
  // Together only with a training that happens on the chosen day.
  const canJoin = source.status !== 'done' && date === source.date;
  const canStart = date === today && !running;

  const run = (start: boolean) => {
    try {
      const copy = copyTraining(source.id, { date, start, together: canJoin && together });
      props.onClose();
      router.push(start ? trainingHref(copy.id) : workoutHref(copy.id));
    } catch (caught) {
      setError(
        caught instanceof Error && caught.name === 'Error'
          ? caught.message
          : 'Das Kopieren ging nicht.',
      );
    }
  };

  return (
    <Sheet
      visible={props.visible}
      onClose={props.onClose}
      title="Für mich kopieren"
      size="m"
      testID="copy-sheet"
      actions={{
        primary: canStart
          ? { label: 'Jetzt starten', icon: 'play', onPress: () => run(true), testID: 'copy-start' }
          : {
              label: 'Planen',
              icon: 'calendar-plus',
              onPress: () => run(false),
              testID: 'copy-plan',
            },
      }}
    >
      <Stack gap={20}>
        <Stack gap={4}>
          <Text variant="bodyStrong" testID="copy-source">
            {`${workoutTitle(source, sportTypes)} von ${owner}`}
          </Text>
          <Text color="muted" testID="copy-summary">
            {copySummary(source)}
          </Text>
        </Stack>
        <Stack gap={8}>
          <GroupLabel>Tag</GroupLabel>
          <DateChips
            today={today}
            days={14}
            min={today}
            max={addDays(today, PLAN_DAYS_AHEAD)}
            value={date}
            onChange={(value) => setDate(value ?? today)}
            testIDPrefix="copy-date"
          />
        </Stack>
        {canJoin ? (
          <SwitchRow
            label="Gemeinsam trainieren"
            description={`Mit ${owner} zusammen durchgehen`}
            value={together}
            onValueChange={setTogether}
            testID="copy-together"
          />
        ) : null}
        {error ? (
          <Text variant="small" color="warn" testID="copy-error">
            {error}
          </Text>
        ) : null}
        {canStart ? (
          <Row>
            <Button
              label="Nur planen"
              icon="calendar-plus"
              variant="secondary"
              onPress={() => run(false)}
              testID="copy-plan"
            />
          </Row>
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
export function TogetherActions(props: { workout: Workout; testID: string }) {
  const { workout } = props;
  const me = useCurrentMemberId();
  const together = useTogether();
  if (workout.memberId === null) return null;
  const others = workout.memberId !== me;
  const join = together.candidates(workout).length > 0;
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

/** REQ-010: „Gemeinsam mit Nadja“ on the page, each a step to her training. */
export function GroupLinks(props: { workout: Workout }) {
  const workouts = useWorkouts();
  const names = useMemberNames();
  const colors = useSportColors();
  const router = useRouter();
  const sportTypes = useSportTypes();
  const partners = groupPartners(props.workout, workouts);
  if (partners.length === 0) return null;
  return (
    <List testID="workout-page-group">
      {partners.map((partner) => {
        const id = partner.memberId ?? '';
        const color = colors[id];
        return (
          <ListRow
            key={partner.id}
            title={`Gemeinsam mit ${firstName(names[id] ?? '')}`}
            subtitle={workoutTitle(partner, sportTypes)}
            leading={color ? <PersonDot color={color} /> : <Icon name="users" size={18} />}
            trailing={<Icon name="chevron-right" size={18} color="muted" />}
            onPress={() => router.push(workoutHref(partner.id))}
            testID={`workout-page-partner-${partner.id}`}
          />
        );
      })}
    </List>
  );
}
