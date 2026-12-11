import {
  addEveryoneToTraining,
  planTraining,
  checkTrainingPlan,
  startPlannedTraining,
  useCurrentMemberId,
  useMembers,
  useSportColors,
  useSportTypes,
  useToday,
  useWorkouts,
} from '@housekeeping/api';
import {
  addDays,
  compactSportKeys,
  dayPlans,
  recentSportKeys,
  SPORT_TYPES,
  sportTypeOf,
  isStartDay,
  startActionLabel,
  startSportKeys,
  WORKOUT_NAME_MAX,
  workoutGroupKey,
  type Id,
  type ISODate,
  type WorkoutLinkFields,
} from '@housekeeping/core';
import {
  Chip,
  GroupLabel,
  List,
  Row,
  Sheet,
  Stack,
  Text,
  TextField,
  toast,
} from '@housekeeping/ui';
import { useRouter, type Href } from 'expo-router';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import { DayChoice } from './day-choice';
import { EntryChoice, useEntryChoice } from './plan-choice';
import { firstName, sportIcon, useMemberNames } from './sport-labels';
import { useSportPeople } from './sport-person-filter';
import { StartSourceList, useStartSources } from './template-choice';
import { WorkoutRow } from './workout-row';

// „Training starten“ (spec 0150, REQ-001 to REQ-005): one sheet for every new training. ⊕, the
// buttons on Heute and Trainings, a day in the calendar and a Termin open it; its button starts
// today, plans ahead or enters a past day, and the new training's page opens at once (S-04).

/** The page of one training (spec 0148, REQ-004): today's, planned and past ones alike. */
export function workoutHref(id: string): Href {
  return `/sport/trainings/${id}` as Href;
}

/** Spec 0148, REQ-008: „Im Studio“, the same page dark on the whole screen. */
export function studioHref(id: string): Href {
  return `/sport/studio?id=${id}` as Href;
}

/**
 * Spec 0136, REQ-007: starting at a Termin: its day and link, the Sportarten of its activity first.
 */
export interface StartAtEntry {
  link: WorkoutLinkFields;
  date: ISODate;
  sportKeys: readonly string[];
  label: string;
}

/** Spec 0150: the day to start on (a day of the calendar), a Vorlage chosen beforehand. */
export interface StartOptions {
  date?: ISODate;
  template?: Id;
}

type OpenStart = (sportKey?: string, atEntry?: StartAtEntry, options?: StartOptions) => void;

/** Spec 0140, REQ-003; spec 0148: takes up my planned training today and opens its page. */
export function useStartPlanned(): (id: string) => void {
  const router = useRouter();
  return useCallback(
    (id: string) => {
      try {
        const started = startPlannedTraining(id);
        if (started) router.push(workoutHref(started.id));
      } catch (caught) {
        toast.show({ message: errorText(caught, 'Das Training ließ sich nicht starten.') });
      }
    },
    [router],
  );
}

const errorText = (caught: unknown, fallback: string) =>
  caught instanceof Error && caught.name === 'Error' ? caught.message : fallback;

const StartContext = createContext<{ open: OpenStart }>({
  open: () => undefined,
});

export function useTrainingStart(): { open: OpenStart } {
  return useContext(StartContext);
}

interface StartRequest {
  sportKey?: string;
  atEntry?: StartAtEntry;
  options?: StartOptions;
  opening: number;
}

export function TrainingStartProvider(props: { children: ReactNode }) {
  const router = useRouter();
  const [shown, setShown] = useState<StartRequest>();
  const [visible, setVisible] = useState(false);
  const value = useMemo(
    () => ({
      open: (sportKey?: string, atEntry?: StartAtEntry, options?: StartOptions) => {
        setShown((before) => ({ sportKey, atEntry, options, opening: (before?.opening ?? 0) + 1 }));
        setVisible(true);
      },
    }),
    [],
  );
  return (
    <StartContext.Provider value={value}>
      {props.children}
      {shown ? (
        <StartSheet
          key={shown.opening}
          visible={visible}
          request={shown}
          onClose={() => setVisible(false)}
          onOpen={(id) => {
            setVisible(false);
            router.push(workoutHref(id));
          }}
        />
      ) : null}
    </StartContext.Provider>
  );
}

/** Spec 0155, REQ-007: the sheet is named as its button. */
const SHEET_TITLE: Record<ReturnType<typeof startActionLabel>, string> = {
  Starten: 'Training starten',
  Planen: 'Training planen',
  Eintragen: 'Training eintragen',
  Öffnen: 'Training öffnen',
};

/** „Für“ (REQ-003): me, another member, or me with everyone else. */
type ForWhom = { kind: 'me' } | { kind: 'member'; id: Id } | { kind: 'together' };

function StartSheet(props: {
  visible: boolean;
  request: StartRequest;
  onClose: () => void;
  onOpen: (id: string) => void;
}) {
  const { atEntry, options } = props.request;
  const workouts = useWorkouts();
  const sportTypes = useSportTypes();
  const members = useMembers();
  const colors = useSportColors();
  const names = useMemberNames();
  const people = useSportPeople();
  const me = useCurrentMemberId();
  const today = useToday();
  const others = members.filter((member) => member.id !== me);

  const [forWhom, setForWhom] = useState<ForWhom>({ kind: 'me' });
  const memberId = forWhom.kind === 'member' ? forWhom.id : me;
  const [date, setDate] = useState<ISODate>(() => {
    const asked = atEntry?.date ?? options?.date;
    return asked !== undefined && isStartDay(asked, today) ? asked : today;
  });
  const recent = useMemo(() => recentSportKeys(workouts, SPORT_TYPES.length), [workouts]);
  const sportKeys = atEntry ? startSportKeys(atEntry.sportKeys, recent) : recent;
  // AC-004: the asked Sportart, at a Termin that of its activity, else that of the day's plan (so
  // it stands preselected, AC-005), else the one used last (none without any training).
  const lastUsed = workouts.find((workout) => workout.status === 'done')?.sportKey;
  const [pickedSport, setSportKey] = useState<string | undefined>(
    props.request.sportKey ?? atEntry?.sportKeys[0],
  );
  const sportKey =
    pickedSport ?? dayPlans(workouts, memberId, date, today)[0]?.sportKey ?? lastUsed;
  const [allSports, setAllSports] = useState(false);
  const sources = useStartSources({
    memberId,
    date,
    sportKey,
    initial: options?.template ? { kind: 'template', id: options.template } : undefined,
  });
  const { resolved } = sources;
  const plan = resolved.plan;
  // Spec 0158, REQ-005, REQ-006: always a Termin of the day, a new one written first.
  const termin = useEntryChoice({
    date,
    seriesId: atEntry?.link.seriesId ?? resolved.seriesId,
    sportKey,
    preset: atEntry ? { date: atEntry.date, link: atEntry.link } : undefined,
    people:
      forWhom.kind === 'together'
        ? members.map((member) => member.id)
        : memberId === undefined
          ? []
          : [memberId],
    startsNow: date === today,
  });
  const [busy, setBusy] = useState(false);
  // Entscheidung 4: the name follows the choice until it is typed by hand.
  const [typedName, setTypedName] = useState<string>();
  const name = typedName ?? resolved.name ?? '';
  const [error, setError] = useState<string>();

  // Spec 0155, AC-019: six and „Mehr …“ on every screen, so „Womit“ stays in view on a desktop.
  const shownKeys = allSports ? sportKeys : compactSportKeys(sportKeys, sportKey);
  const label = startActionLabel(date, today, plan !== undefined);
  // REQ-005: what the day already has, apart from the plans offered under „Womit“ and (spec 0155,
  // REQ-004) the others' half of a shared one offered there.
  const offeredGroups = new Set(sources.plans.map(workoutGroupKey));
  const onDay = workouts.filter(
    (workout) =>
      workout.date === date &&
      workout.memberId !== null &&
      people.shown.includes(workout.memberId) &&
      !offeredGroups.has(workoutGroupKey(workout)),
  );

  const run = async () => {
    setError(undefined);
    try {
      if (plan) {
        // Entscheidung 3: my plan moves to today; another day's or another person's opens.
        const opened =
          date === today && plan.memberId === me ? (startPlannedTraining(plan.id) ?? plan) : plan;
        // Spec 0155, AC-015: everyone else joins, never the plan's own person.
        if (forWhom.kind === 'together') addEveryoneToTraining(opened.id);
        props.onOpen(opened.id);
        return;
      }
      if (sportKey === undefined || memberId === undefined) return;
      const input = {
        sportKey,
        name: name.trim() === '' ? null : name.trim(),
        date,
        memberId,
        exercises: resolved.exercises,
      };
      // Checked before a new Termin is written, so no entry stays behind without its training.
      checkTrainingPlan(input);
      setBusy(true);
      const link = await termin.resolve();
      const created = planTraining({ ...input, link });
      // Spec 0155, REQ-005 (R-33): the others join with their own last values, as „dazunehmen“.
      if (forWhom.kind === 'together') addEveryoneToTraining(created.id);
      props.onOpen(created.id);
    } catch (caught) {
      setError(errorText(caught, 'Das Training ließ sich nicht anlegen.'));
    } finally {
      setBusy(false);
    }
  };
  // Spec 0158, REQ-005: without a Sportart or a usable Termin the button is off and says why.
  const blocked = plan ? undefined : sportKey === undefined ? 'Wähl eine Sportart' : termin.problem;

  const quickDays = [
    { date: today, label: 'Heute' },
    { date: addDays(today, 1), label: 'Morgen' },
    { date: addDays(today, -1), label: 'Gestern' },
  ];

  return (
    <Sheet
      visible={props.visible}
      onClose={props.onClose}
      title={SHEET_TITLE[label]}
      size="l"
      testID="training-start-sheet"
      actions={{
        primary: {
          label,
          icon: label === 'Starten' ? 'play' : label === 'Planen' ? 'calendar-plus' : undefined,
          onPress: () => void run(),
          disabled: blocked !== undefined || busy,
          hint: blocked,
          testID: 'training-start',
        },
      }}
    >
      <Stack gap={20}>
        {others.length > 0 ? (
          <Stack gap={8}>
            <GroupLabel>Für</GroupLabel>
            <Row wrap gap={8}>
              <Chip
                label="Ich"
                dot={colors[me]}
                selected={forWhom.kind === 'me'}
                onPress={() => setForWhom({ kind: 'me' })}
                testID="training-start-for-me"
              />
              {others.map((member) => (
                <Chip
                  key={member.id}
                  label={firstName(member.name)}
                  dot={colors[member.id]}
                  selected={forWhom.kind === 'member' && forWhom.id === member.id}
                  onPress={() => setForWhom({ kind: 'member', id: member.id })}
                  testID={`training-start-for-${member.id}`}
                />
              ))}
              <Chip
                label="Gemeinsam"
                icon="users"
                selected={forWhom.kind === 'together'}
                onPress={() => setForWhom({ kind: 'together' })}
                testID="training-start-for-together"
              />
            </Row>
          </Stack>
        ) : null}
        <Stack gap={8}>
          <GroupLabel>Tag</GroupLabel>
          <DayChoice
            today={today}
            value={date}
            onChange={setDate}
            quick={quickDays}
            past
            testIDPrefix="training-start-day"
          />
        </Stack>
        {onDay.length > 0 ? (
          <Stack gap={8}>
            <GroupLabel>An diesem Tag</GroupLabel>
            <List testID="training-start-on-day">
              {onDay.map((workout) => (
                <WorkoutRow
                  key={workout.id}
                  workout={workout}
                  names={names}
                  onPress={() => props.onOpen(workout.id)}
                />
              ))}
            </List>
          </Stack>
        ) : null}
        <Stack gap={8}>
          <GroupLabel>Sportart</GroupLabel>
          <Row wrap gap={8}>
            {shownKeys.map((key) => {
              const sport = sportTypeOf(key, sportTypes);
              return (
                <Chip
                  key={key}
                  label={sport.name}
                  icon={sportIcon(sport.icon)}
                  selected={sportKey === key}
                  onPress={() => setSportKey(key)}
                  testID={`training-start-sport-${key}`}
                />
              );
            })}
            {shownKeys.length < sportKeys.length ? (
              <Chip
                label="Mehr …"
                icon="ellipsis"
                onPress={() => setAllSports(true)}
                testID="training-start-sport-more"
              />
            ) : null}
          </Row>
        </Stack>
        <StartSourceList sources={sources} date={date} testIDPrefix="training-start" />
        {plan ? null : (
          <>
            <EntryChoice choice={termin} testIDPrefix="training-start" />
            <TextField
              label="Name (optional)"
              placeholder="z. B. Oberkörper"
              value={name}
              onChangeText={setTypedName}
              maxLength={WORKOUT_NAME_MAX}
              testID="training-start-name"
            />
          </>
        )}
        {forWhom.kind === 'together' ? (
          <Text variant="small" color="muted" testID="training-start-together-hint">
            {`${others.map((member) => firstName(member.name)).join(', ')} bekommt dieselben Übungen mit den eigenen letzten Werten.`}
          </Text>
        ) : null}
        {error ? (
          <Text variant="small" color="warn" testID="training-start-error">
            {error}
          </Text>
        ) : null}
      </Stack>
    </Sheet>
  );
}
