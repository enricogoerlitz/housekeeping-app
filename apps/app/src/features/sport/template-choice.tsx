import {
  useActivitySeries,
  useEquipment,
  useExercises,
  usePlanEntries,
  useSportTypes,
  useToday,
  useWorkouts,
  useWorkoutTemplates,
} from '@housekeeping/api';
import {
  choreDayLabel,
  likeLastTime,
  progressionSettings,
  sportUsesExercises,
  templateChoices,
  templateLastUsed,
  workoutsAtActivity,
  type Id,
  type WorkoutExercise,
  type WorkoutLinkFields,
  type WorkoutTemplate,
} from '@housekeeping/core';
import { Chip, GroupLabel, Row, Text } from '@housekeeping/ui';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

/**
 * Entscheidung 11: the name of the chosen source fills the name field while it is empty or still
 * holds the name filled in before; a name typed by hand stays.
 */
export function useSourceName(
  name: string,
  setName: (name: string) => void,
  initial?: string,
): { follow: (next: string | null) => void } {
  const [filled, setFilled] = useState(initial ?? '');
  return {
    follow: (next) => {
      if (name.trim() !== '' && name !== filled) return;
      setName(next ?? '');
      setFilled(next ?? '');
    },
  };
}

/** What a plan or a start takes over (spec 0142, REQ-006): „Wie letztes Mal“ or a Vorlage. */
export type PlanSource = { kind: 'last' } | { kind: 'template'; id: Id };

export interface ChosenSource {
  exercises: WorkoutExercise[];
  /** The name it brings: the Vorlage's, or the last training's. */
  name: string | null;
  /** „Oberkörper A · 6 Übungen“, under the chips. */
  description: string;
  /** Entscheidung 10: the series it was last trained at; its Termin comes first in the plan sheet. */
  seriesId: Id | null;
}

const count = (exercises: readonly unknown[]) =>
  exercises.length === 1 ? '1 Übung' : `${exercises.length} Übungen`;

export interface TemplateChoiceState {
  /** No chips: a sport without exercises, or nothing to take over (AC-021). */
  empty: boolean;
  templates: WorkoutTemplate[];
  hasLast: boolean;
  /** The exercises and name of a source, undefined when it is not offered (any more). */
  resolve: (source: PlanSource | undefined) => ChosenSource | undefined;
}

/**
 * Spec 0142, REQ-006 and REQ-007: the Vorlagen of the sport (recently used first) and „Wie letztes
 * Mal“ of the person – at a Termin the last training at the same activity first (Entscheidung 8).
 */
export function useTemplateChoice(input: {
  sportKey: string | undefined;
  memberId: Id | undefined;
  link?: WorkoutLinkFields;
}): TemplateChoiceState {
  const workouts = useWorkouts();
  const all = useWorkoutTemplates();
  const sportTypes = useSportTypes();
  const catalog = useExercises();
  const equipment = useEquipment();
  const entries = usePlanEntries();
  const series = useActivitySeries();
  const today = useToday();
  const { sportKey, memberId, link } = input;
  return useMemo(() => {
    if (sportKey === undefined || !sportUsesExercises(sportKey, sportTypes)) {
      return { empty: true, templates: [], hasLast: false, resolve: () => undefined };
    }
    const templates = templateChoices(all, sportKey, workouts);
    const activityId = link?.planEntryId
      ? entries.find((entry) => entry.id === link.planEntryId)?.activityId
      : link?.seriesId
        ? series.find((item) => item.id === link.seriesId)?.activityId
        : undefined;
    const preferIds = activityId
      ? new Set(workoutsAtActivity(activityId, workouts, { entries, series }).map((w) => w.id))
      : undefined;
    const last = likeLastTime(
      workouts,
      { memberId, sportKey, preferIds },
      (exercise) => progressionSettings(exercise, catalog, equipment),
      () => crypto.randomUUID(),
    );
    return {
      empty: templates.length === 0 && last === undefined,
      templates,
      hasLast: last !== undefined,
      resolve: (source) => {
        if (!source) return undefined;
        if (source.kind === 'last') {
          return last
            ? {
                exercises: last.exercises,
                name: last.from.name,
                seriesId: last.from.seriesId,
                description: `${last.from.name ?? 'Letztes Training'} · ${choreDayLabel(last.from.date, today)} · ${count(last.exercises)}`,
              }
            : undefined;
        }
        const template = templates.find((item) => item.id === source.id);
        return template
          ? {
              exercises: template.exercises,
              name: template.name,
              seriesId: templateLastUsed(template, workouts)?.seriesId ?? null,
              description: `${template.name} · ${count(template.exercises)}`,
            }
          : undefined;
      },
    };
  }, [
    sportKey,
    memberId,
    link,
    today,
    sportTypes,
    all,
    workouts,
    entries,
    series,
    catalog,
    equipment,
  ]);
}

/**
 * „Vorlage“ in the start and plan sheets (REQ-006): „Wie letztes Mal“ and the Vorlagen as chips;
 * a second tap takes the choice back. Nothing when there is nothing to choose.
 */
export function TemplateChips(props: {
  choice: TemplateChoiceState;
  value: PlanSource | undefined;
  onChange: (source: PlanSource | undefined) => void;
  testIDPrefix: string;
}) {
  const { choice, value } = props;
  if (choice.empty) return null;
  const chosen = choice.resolve(value);
  const toggle = (source: PlanSource, selected: boolean) =>
    props.onChange(selected ? undefined : source);
  const lastSelected = value?.kind === 'last';
  return (
    <View testID={`${props.testIDPrefix}-templates`} style={{ gap: 8 }}>
      <GroupLabel>Vorlage</GroupLabel>
      <Row wrap gap={8}>
        {choice.hasLast ? (
          <Chip
            label="Wie letztes Mal"
            icon="history"
            selected={lastSelected}
            onPress={() => toggle({ kind: 'last' }, lastSelected)}
            testID={`${props.testIDPrefix}-last`}
          />
        ) : null}
        {choice.templates.map((template) => {
          const selected = value?.kind === 'template' && value.id === template.id;
          return (
            <Chip
              key={template.id}
              label={template.name}
              selected={selected}
              onPress={() => toggle({ kind: 'template', id: template.id }, selected)}
              testID={`${props.testIDPrefix}-template-${template.id}`}
            />
          );
        })}
      </Row>
      {chosen ? (
        <Text variant="small" color="muted" testID={`${props.testIDPrefix}-chosen`}>
          {chosen.description}
        </Text>
      ) : null}
    </View>
  );
}
