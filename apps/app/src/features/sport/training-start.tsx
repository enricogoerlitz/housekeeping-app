import {
  addEveryoneToTraining,
  newTrainingPlan,
  planTraining,
  checkTrainingPlan,
  startPlanWithPartners,
  sharedTrainingToOpen,
  useCurrentMemberId,
  useMembers,
  useSportColors,
  useSportTypes,
  useToday,
  useWorkouts,
} from '@housekeeping/api';
import {
  compactSportKeys,
  dayPlans,
  lastSportKey,
  recentSportKeys,
  SPORT_TYPES,
  sportTypeOf,
  sportUsesExercises,
  isStartDay,
  startActionLabel,
  sportQuickDays,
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
import { useRouter } from 'expo-router';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import { discardFirst } from '@/features/shell/confirm-dialog';

import { useSheetOpening } from './sheet-opening';

import { DayChoice } from './day-choice';
import { DaysCalendar, DaysTermine, planDaysLabel, useDaysPlan } from './plan-days';
import { useTellMovedAlong } from './moved-along';
import { EntryChoice, useEntryChoice } from './plan-choice';
import { firstName, sharedStartedText, sportIcon, useMemberNames } from './sport-labels';
import { workoutHref } from './sport-links';
import { useSportPeople } from './sport-person-filter';
import { StartSourceList, useHeldDefault, useStartSources } from './template-choice';
import { useTogetherRows, WorkoutRow } from './workout-row';

// „Training starten“ (spec 0150, REQ-001 to REQ-005): one sheet for every new training. ⊕, the
// buttons on Heute and Trainings, a day in the calendar and a Termin open it; its button starts
// today, plans ahead or enters a past day, and the new training's page opens at once (S-04).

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
  const tellMoved = useTellMovedAlong();
  const workouts = useWorkouts();
  return useCallback(
    (id: string) => {
      try {
        const from = workouts.find((workout) => workout.id === id)?.date;
        const started = startPlanWithPartners(id);
        if (!started) return;
        router.push(workoutHref(started.workout.id));
        // Spec 0229, REQ-005: a shared plan comes to today for everyone in it.
        if (from !== undefined) tellMoved(started, from);
      } catch (caught) {
        toast.show({ message: errorText(caught, 'Das Training ließ sich nicht starten.') });
      }
    },
    [router, tellMoved, workouts],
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
}

export function TrainingStartProvider(props: { children: ReactNode }) {
  const router = useRouter();
  const { shown, open, close } = useSheetOpening<StartRequest>();
  const value = useMemo(
    () => ({
      open: (sportKey?: string, atEntry?: StartAtEntry, options?: StartOptions) =>
        open({ sportKey, atEntry, options }),
    }),
    [open],
  );
  return (
    <StartContext.Provider value={value}>
      {props.children}
      {shown ? (
        <StartSheet
          key={shown.opening}
          visible={shown.visible}
          request={shown.value}
          onClose={close}
          onOpen={(id) => {
            close();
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
  const asked = atEntry?.date ?? options?.date;
  const [date, setDate] = useState<ISODate>(() =>
    asked !== undefined && isStartDay(asked, today) ? asked : today,
  );
  // Spec 0235, AC-003: a day only offered („Einplanen“: a week on) is not among several.
  const [dayByHand, setDayByHand] = useState(atEntry !== undefined);
  const [several, setSeveral] = useState(false);
  const recent = useMemo(() => recentSportKeys(workouts, SPORT_TYPES.length), [workouts]);
  const sportKeys = startSportKeys(atEntry?.sportKeys ?? [], recent);
  // AC-004: the asked Sportart, at a Termin that of its activity, else that of the day's plan (so
  // it stands preselected, AC-005), else the one the chosen person used last (spec 0200, REQ-010,
  // SH11-02: not the household's last), none without any training. Spec 0200, REQ-011 (SH11-11):
  // held while person and day stay, so a plan from another device does not switch it.
  const [pickedSport, setSportKey] = useState<string | undefined>(
    props.request.sportKey ?? atEntry?.sportKeys[0],
  );
  const defaultSport = useHeldDefault(
    `${memberId}|${date}`,
    dayPlans(workouts, memberId, date, today)[0]?.sportKey ?? lastSportKey(workouts, memberId),
  );
  const sportKey = pickedSport ?? defaultSport;
  const [allSports, setAllSports] = useState(false);
  const sources = useStartSources({
    memberId,
    date,
    sportKey,
    initial: options?.template ? { kind: 'template', id: options.template } : undefined,
    several,
  });
  const { resolved } = sources;
  const withExercises = sportKey !== undefined && sportUsesExercises(sportKey, sportTypes);
  const plan = resolved.plan;
  const memberIds =
    forWhom.kind === 'together'
      ? [me, ...others.map((member) => member.id)]
      : memberId === undefined
        ? []
        : [memberId];
  const preset = atEntry ? { date: atEntry.date, link: atEntry.link } : undefined;
  const seriesId = atEntry?.link.seriesId ?? resolved.seriesId;
  // Spec 0158, REQ-005, REQ-006: always a Termin of the day, a new one written first.
  const termin = useEntryChoice({
    date,
    seriesId,
    sportKey,
    preset,
    people: memberIds,
    startsNow: date === today && !several,
  });
  const tellMoved = useTellMovedAlong();
  const [busy, setBusy] = useState(false);
  // Spec 0230, AC-002: what was there when the sheet opened; a shared training that came since is
  // the one the other person started meanwhile.
  const [known] = useState(() => new Set(workouts.map((workout) => workout.id)));
  // Entscheidung 4: the name follows the choice until it is typed by hand.
  const [typedName, setTypedName] = useState<string>();
  const name = typedName ?? resolved.name ?? '';
  const [error, setError] = useState<string>();
  const planName = name.trim() === '' ? null : name.trim();
  const days = useDaysPlan({
    open: several,
    setOpen: setSeveral,
    chosenDay: dayByHand ? date : undefined,
    termin,
    seriesId,
    sportKey,
    name: planName,
    memberIds,
    preset,
  });

  // Spec 0155, AC-019: six and „Mehr …“ on every screen, so „Womit“ stays in view on a desktop.
  const shownKeys = allSports ? sportKeys : compactSportKeys(sportKeys, sportKey);
  const label = startActionLabel(date, today, plan !== undefined);
  // REQ-005: what the day already has, apart from the plans offered under „Womit“ and (spec 0155,
  // REQ-004) the others' half of a shared one offered there.
  const offeredGroups = new Set(sources.plans.map(workoutGroupKey));
  const onDay = useTogetherRows(
    workouts.filter(
      (workout) =>
        workout.date === date &&
        workout.memberId !== null &&
        people.shown.includes(workout.memberId) &&
        !offeredGroups.has(workoutGroupKey(workout)),
    ),
    people.shown,
  );

  const run = async () => {
    setError(undefined);
    try {
      if (several) {
        if (sportKey === undefined || busy) return;
        setBusy(true);
        const { exercises } = resolved;
        const made = newTrainingPlan({ sportKey, name: planName, memberIds, exercises });
        if (await days.run(made, planName ?? sportTypeOf(sportKey, sportTypes).name)) {
          props.onClose();
        }
        return;
      }
      if (plan) {
        // Entscheidung 3: my plan moves to today; another day's or another person's opens.
        const started =
          date === today && plan.memberId === me ? startPlanWithPartners(plan.id) : undefined;
        const opened = started?.workout ?? plan;
        tellMoved(started, plan.date);
        // Spec 0155, AC-015: everyone else joins, never the plan's own person.
        if (forWhom.kind === 'together') addEveryoneToTraining(opened.id);
        props.onOpen(opened.id);
        return;
      }
      if (sportKey === undefined || memberId === undefined) return;
      const input = {
        sportKey,
        name: planName,
        date,
        memberId,
        exercises: resolved.exercises,
      };
      // Checked before a new Termin is written, so no entry stays behind without its training.
      checkTrainingPlan(input);
      setBusy(true);
      // Spec 0230, REQ-001: started by the other one already: that training opens, no second pair.
      const openShared = async (link?: WorkoutLinkFields) => {
        const shared = await sharedTrainingToOpen({ date, sportKey, link, known });
        if (!shared) return false;
        toast.show({ message: sharedStartedText(shared, me, names) });
        props.onOpen(shared.id);
        return true;
      };
      const together = forWhom.kind === 'together';
      if (together && termin.creating && (await openShared())) return;
      const link = await termin.resolve();
      if (together && !termin.creating && (await openShared(link))) return;
      const created = planTraining({ ...input, link });
      // Spec 0155, REQ-005 (R-33): the others join with their own last values, as „dazunehmen“.
      if (together) addEveryoneToTraining(created.id);
      props.onOpen(created.id);
    } catch (caught) {
      setError(errorText(caught, 'Das Training ließ sich nicht anlegen.'));
    } finally {
      setBusy(false);
    }
  };
  // Spec 0158, REQ-005: without a Sportart or a usable Termin the button is off and says why.
  const blocked = plan
    ? undefined
    : sportKey === undefined
      ? 'Wähl eine Sportart'
      : several
        ? days.problem
        : termin.problem;

  // Spec 0200, REQ-014 (SA11-17): „Gestern“ only where a training is entered, not where the sheet
  // opened to plan a later day (a Vorlage's „Einplanen“, a Termin ahead), which is a chip of its own.
  const planning = asked !== undefined && asked > today && isStartDay(asked, today);
  const quickDays = sportQuickDays(today, {
    past: !planning,
    suggested: planning ? asked : undefined,
  });

  return (
    <Sheet
      visible={props.visible}
      // Spec 0200, REQ-003 (SC11-03): a typed name is not lost without asking.
      onClose={() =>
        discardFirst(
          (typedName ?? '') !== '',
          () => {
            days.leave();
            props.onClose();
          },
          'training-start-discard',
        )
      }
      title={several ? SHEET_TITLE.Planen : SHEET_TITLE[label]}
      size="l"
      testID="training-start-sheet"
      actions={{
        primary: {
          label: several ? planDaysLabel(days) : label,
          icon: several
            ? 'calendar-plus'
            : label === 'Starten'
              ? 'play'
              : label === 'Planen'
                ? 'calendar-plus'
                : undefined,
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
            onChange={(next) => {
              setDayByHand(true);
              setDate(next);
            }}
            quick={quickDays}
            past
            several={{
              ...days.several,
              children: <DaysCalendar days={days} testIDPrefix="training-start" />,
            }}
            testIDPrefix="training-start-day"
          />
        </Stack>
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
          {/* Spec 0200, REQ-012 (SA11-05): why „Starten“ is grey, where the choice is. */}
          {sportKey === undefined ? (
            <Text variant="small" color="warn" testID="training-start-sport-missing">
              Wähl eine Sportart
            </Text>
          ) : null}
        </Stack>
        <StartSourceList sources={sources} date={date} testIDPrefix="training-start" />
        {plan ? null : (
          <>
            {several ? (
              <DaysTermine
                days={days}
                termin={termin}
                withValues={(resolved.exercises?.length ?? 0) > 0}
                busy={busy}
                error={error}
                testIDPrefix="training-start"
              />
            ) : (
              <EntryChoice choice={termin} testIDPrefix="training-start" />
            )}
            <TextField
              label="Name (optional)"
              // Spec 0170, REQ-011 (SP-15): an example that fits the Sportart.
              placeholder={withExercises ? 'z. B. Oberkörper' : 'z. B. Feierabend'}
              value={name}
              onChangeText={setTypedName}
              maxLength={WORKOUT_NAME_MAX}
              testID="training-start-name"
            />
          </>
        )}
        {forWhom.kind === 'together' ? (
          <Text variant="small" color="muted" testID="training-start-together-hint">
            {withExercises
              ? `${others.map((member) => firstName(member.name)).join(', ')} bekommt dieselben Übungen mit den eigenen letzten Werten.`
              : `${others.map((member) => firstName(member.name)).join(', ')} ist mit dabei.`}
          </Text>
        ) : null}
        {error && !several ? (
          <Text variant="small" color="warn" testID="training-start-error">
            {error}
          </Text>
        ) : null}
        {/* Spec 0200, REQ-012 (SA11-05): last, so Termin and Name stand in view on a phone. */}
        {onDay.length > 0 && !several ? (
          <Stack gap={8}>
            <GroupLabel>An diesem Tag</GroupLabel>
            <List testID="training-start-on-day">
              {/* Spec 0200, REQ-013 (SA11-07): a training of several as one row. */}
              {onDay.map((row) => (
                <WorkoutRow
                  key={row.lead.id}
                  workout={row.lead}
                  together={row}
                  names={names}
                  onPress={() => props.onOpen(row.lead.id)}
                />
              ))}
            </List>
          </Stack>
        ) : null}
      </Stack>
    </Sheet>
  );
}
