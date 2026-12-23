import {
  useSportTypes,
  useToday,
  useWorkouts,
  useWorkoutTemplates,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  choreDayLabel,
  dayPlans,
  defaultStartChoice,
  EARLIER_SHOWN,
  earlierTrainings,
  holdDefault,
  sportUsesExercises,
  startDay,
  templateChoices,
  templateLastUsed,
  workoutTitle,
  type Id,
  type ISODate,
  type WorkoutExercise,
  type WorkoutTemplate,
} from '@housekeeping/core';
import { Button, GroupLabel, Icon, List, ListRow, Row, Stack } from '@housekeeping/ui';
import { useMemo, useState } from 'react';

/** „Womit“ of „Training starten“ (spec 0150, REQ-002): a plan of the day, an earlier training, a
 * Vorlage, or nothing. */
export type StartSource =
  | { kind: 'plan'; id: Id }
  | { kind: 'earlier'; id: Id }
  | { kind: 'template'; id: Id }
  | { kind: 'empty' };

export interface ChosenSource {
  /** The plan that is opened instead of a new training. */
  plan?: WorkoutListItem;
  /** What a new training takes over as open sets. */
  exercises?: WorkoutExercise[];
  /** The name it brings. */
  name: string | null;
  /** Entscheidung 10 of spec 0140: the series it was last trained at; its Termin comes first. */
  seriesId: Id | null;
}

export interface StartSources {
  plans: WorkoutListItem[];
  earlier: WorkoutListItem[];
  templates: WorkoutTemplate[];
  /** The source in effect: the one picked while it is still offered, else the plan or „Leer“. */
  chosen: StartSource;
  pick: (source: StartSource) => void;
  resolved: ChosenSource;
}

const count = (exercises: readonly unknown[]) =>
  exercises.length === 1 ? '1 Übung' : `${exercises.length} Übungen`;

const sameSource = (a: StartSource, b: StartSource) =>
  a.kind === b.kind && (a.kind === 'empty' || (b.kind !== 'empty' && a.id === b.id));

/**
 * AC-005 to AC-008: the person's plans of the day, her earlier trainings of the sport and the
 * household's Vorlagen of the sport; earlier ones and Vorlagen only for a sport with exercises.
 * Preselected: the plan, else the newest earlier training (spec 0155, REQ-006), else „Leer“.
 */
export function useStartSources(input: {
  memberId: Id | undefined;
  date: ISODate;
  sportKey: string | undefined;
  initial?: StartSource;
  /** Spec 0235: for several days, so no plan of one day is offered. */
  several?: boolean;
}): StartSources {
  const workouts = useWorkouts();
  const all = useWorkoutTemplates();
  const sportTypes = useSportTypes();
  const today = useToday();
  const [picked, setPicked] = useState<StartSource | undefined>(input.initial);
  const { memberId, date, sportKey, several = false } = input;
  const lists = useMemo(() => {
    const exercises = sportKey !== undefined && sportUsesExercises(sportKey, sportTypes);
    return {
      // The plans of the chosen Sportart; another Sportart's plan stands under „An diesem Tag“.
      plans: several
        ? []
        : dayPlans(workouts, memberId, date, today).filter((plan) => plan.sportKey === sportKey),
      earlier:
        exercises && sportKey !== undefined
          ? // Spec 0170, AC-014 (SP-16): nothing after the new training's day.
            earlierTrainings(workouts, { memberId, sportKey, until: date })
          : [],
      templates:
        exercises && sportKey !== undefined ? templateChoices(all, sportKey, workouts) : [],
    };
  }, [workouts, all, sportTypes, memberId, date, sportKey, today, several]);
  const offered = (source: StartSource) =>
    source.kind === 'empty' ||
    (source.kind === 'plan'
      ? lists.plans
      : source.kind === 'earlier'
        ? lists.earlier
        : lists.templates
    ).some((item) => item.id === source.id);
  // Spec 0155, AC-016, AC-017: the day's plan, else the last training of the Sportart, else „Leer“;
  // spec 0200, REQ-011 (SH11-11): held while person, day and Sportart stay, so a plan arriving from
  // another device stands as a row and does not take over the sheet while I type.
  const computed = defaultStartChoice(lists.plans, lists.earlier);
  const held = useHeldDefault(`${memberId}|${date}|${sportKey}|${several}`, computed);
  const fallback: StartSource = offered(held) ? held : computed;
  const chosen = picked && offered(picked) ? picked : fallback;
  return {
    ...lists,
    chosen,
    pick: setPicked,
    resolved: resolve(chosen),
  };

  function resolve(source: StartSource): ChosenSource {
    if (source.kind === 'plan') {
      const plan = lists.plans.find((item) => item.id === source.id);
      return { plan, name: plan?.name ?? null, seriesId: null };
    }
    if (source.kind === 'earlier') {
      const from = lists.earlier.find((item) => item.id === source.id);
      return {
        exercises: from?.exercises,
        name: from?.name ?? null,
        seriesId: from?.seriesId ?? null,
      };
    }
    if (source.kind === 'template') {
      const template = lists.templates.find((item) => item.id === source.id);
      return {
        exercises: template?.exercises,
        name: template?.name ?? null,
        seriesId: template ? (templateLastUsed(template, workouts)?.seriesId ?? null) : null,
      };
    }
    return { name: null, seriesId: null };
  }
}

/**
 * Spec 0200, REQ-011 (SH11-11): `value` as it was when `key` last changed; a new value for the same
 * key (data from another device) does not replace it.
 */
export function useHeldDefault<T>(key: string, value: T): T {
  const [held, setHeld] = useState<{ key: string; value: T }>();
  const next = holdDefault(held, key, value);
  if (next !== held) setHeld(next);
  return next.value;
}

/**
 * „Womit“ (REQ-002): the rows are a choice, the button in the head carries it out (Entscheidung 1).
 * Nothing when there is nothing but „Leer“.
 */
export function StartSourceList(props: {
  sources: StartSources;
  date: ISODate;
  testIDPrefix: string;
}) {
  const { sources, testIDPrefix } = props;
  const today = useToday();
  const sportTypes = useSportTypes();
  const [allEarlier, setAllEarlier] = useState(false);
  if (
    sources.plans.length === 0 &&
    sources.earlier.length === 0 &&
    sources.templates.length === 0
  ) {
    return null;
  }
  const row = (
    source: StartSource,
    title: string,
    subtitle: string | undefined,
    testID: string,
    star = false,
  ) => {
    const selected = sameSource(sources.chosen, source);
    return (
      <ListRow
        key={testID}
        title={title}
        subtitle={subtitle}
        leading={star ? <Icon name="star" size={18} color="accent" /> : undefined}
        trailing={selected ? <Icon name="check" size={18} color="accent" /> : undefined}
        selected={selected}
        onPress={() => sources.pick(source)}
        testID={testID}
      />
    );
  };
  const earlier = allEarlier ? sources.earlier : sources.earlier.slice(0, EARLIER_SHOWN);
  // Spec 0155, Entscheidung 3: only a day ahead says „geplant“: „Heute: Push“, „Am Do 10.12.: Push“.
  const day = startDay(props.date, today);
  const planLabel =
    day === 'today'
      ? 'Heute'
      : `Am ${choreDayLabel(props.date, today)}${day === 'future' ? ' geplant' : ''}`;
  return (
    <Stack gap={8}>
      <GroupLabel>Womit</GroupLabel>
      {sources.plans.length > 0 ? (
        <List testID={`${testIDPrefix}-plans`}>
          {sources.plans.map((plan) =>
            row(
              { kind: 'plan', id: plan.id },
              `${planLabel}: ${workoutTitle(plan, sportTypes)}`,
              [
                plan.date !== props.date ? `von ${choreDayLabel(plan.date, today)}` : undefined,
                plan.exercises.length > 0 ? count(plan.exercises) : undefined,
              ]
                .filter(Boolean)
                .join(' · ') || undefined,
              `${testIDPrefix}-plan-${plan.id}`,
              true,
            ),
          )}
        </List>
      ) : null}
      {sources.earlier.length > 0 ? (
        <Stack gap={6}>
          <GroupLabel>Früheres Training</GroupLabel>
          <List testID={`${testIDPrefix}-earlier`}>
            {earlier.map((workout) =>
              row(
                { kind: 'earlier', id: workout.id },
                workoutTitle(workout, sportTypes),
                `${choreDayLabel(workout.date, today)} · ${count(workout.exercises)}`,
                `${testIDPrefix}-earlier-${workout.id}`,
              ),
            )}
          </List>
          {sources.earlier.length > EARLIER_SHOWN ? (
            <Row>
              <Button
                label={allEarlier ? 'Weniger' : 'Alle früheren …'}
                variant="link"
                size="sm"
                onPress={() => setAllEarlier((before) => !before)}
                testID={`${testIDPrefix}-earlier-all`}
              />
            </Row>
          ) : null}
        </Stack>
      ) : null}
      {sources.templates.length > 0 ? (
        <Stack gap={6}>
          <GroupLabel>Vorlage</GroupLabel>
          <List testID={`${testIDPrefix}-templates`}>
            {sources.templates.map((template) =>
              row(
                { kind: 'template', id: template.id },
                template.name,
                count(template.exercises),
                `${testIDPrefix}-template-${template.id}`,
              ),
            )}
          </List>
        </Stack>
      ) : null}
      <List>{row({ kind: 'empty' }, 'Leer', undefined, `${testIDPrefix}-empty`)}</List>
    </Stack>
  );
}
