import {
  useCurrentMemberId,
  useSportColors,
  useSportTypes,
  useToday,
  useWorkouts,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  routeSummaryText,
  sportTypeOf,
  togetherPeopleLabel,
  togetherRows,
  trackSummary,
  workoutExerciseNames,
  workoutPerson,
  workoutSubtitle,
  workoutTitle,
  type Id,
  type TogetherRow,
} from '@housekeeping/core';
import { Icon, ListRow, PersonDot, Row, Stack, Text } from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useMemo, type ReactNode } from 'react';

import { sportIcon } from './sport-labels';
import { workoutHref } from './training-start';

/**
 * One training (spec 0111, REQ-004): symbol of the sport, name or sport, „Person · Tag · Dauer ·
 * „Notiz““; a quiet „Wird gesendet“ while it waits, „Nicht gespeichert“ when the server refused it
 * (REQ-007). Spec 0130: the person's colour as a dot before the line (REQ-007), the sport's name
 * from the household's Sportarten (Entscheidung 13). Spec 0132, REQ-012: „· 2 Übungen“ in the line,
 * the names of the exercises under it, and a tap opens the training's page.
 */
export function WorkoutRow(props: {
  workout: WorkoutListItem;
  names: Record<string, string>;
  /** Spec 0136: Zuhause opens the training in Sport (another address) instead. */
  onPress?: () => void;
  /** Spec 0140: „Starten“ beside a planned training, outside the row's press area. */
  controls?: ReactNode;
  /** Spec 0150: „Nicht gemacht: Oberkörper (Di)“ in place of the name. */
  title?: string;
  /**
   * Spec 0155, REQ-004: the training's group as one row („Enrico + Nadja“, „mit Enrico“), a dot
   * per person shown; `workout` is its lead.
   */
  together?: TogetherRow<WorkoutListItem>;
}) {
  const { workout, together } = props;
  const today = useToday();
  const router = useRouter();
  const sportTypes = useSportTypes();
  const colors = useSportColors();
  const dots = (together?.members ?? [workout]).flatMap((member) => {
    const color = member.memberId === null ? undefined : colors[member.memberId];
    return color ? [{ id: member.id, color }] : [];
  });
  const sport = sportTypeOf(workout.sportKey, sportTypes);
  const grouped = together && (together.members.length > 1 || together.hidden.length > 0);
  const person = grouped
    ? togetherPeopleLabel(together, props.names)
    : workoutPerson(workout, props.names);
  const subtitle = workoutSubtitle(workout, person, today);
  const exercises = workoutExerciseNames(workout);
  // Spec 0139, REQ-010: „5,2 km · 5:29 /km“ under the line of a training with a Strecke.
  const track = trackSummary(workout);
  // Spec 0144, REQ-005: „4 Tops · 2 Flash · schwerster 6B+“ under the line of a training with Routen.
  const routes = routeSummaryText(workout);
  return (
    <ListRow
      title={props.title ?? workoutTitle(workout, sportTypes)}
      subtitle={
        <Stack gap={2} style={{ marginTop: 1 }}>
          <Row gap={6} align="center">
            {dots.map((dot) => (
              <PersonDot key={dot.id} color={dot.color} testID={`workout-dot-${dot.id}`} />
            ))}
            <Text variant="small" color="muted" style={{ flexShrink: 1 }}>
              {subtitle}
            </Text>
          </Row>
          {track ? (
            <Text
              variant="small"
              color="muted"
              numberOfLines={1}
              testID={`workout-track-${workout.id}`}
            >
              {track}
            </Text>
          ) : null}
          {routes ? (
            <Text
              variant="small"
              color="muted"
              numberOfLines={1}
              testID={`workout-routes-${workout.id}`}
            >
              {routes}
            </Text>
          ) : null}
          {exercises ? (
            <Text
              variant="small"
              color="muted"
              numberOfLines={1}
              testID={`workout-exercises-${workout.id}`}
            >
              {exercises}
            </Text>
          ) : null}
        </Stack>
      }
      leading={<Icon name={sportIcon(sport.icon)} size={22} />}
      trailing={
        workout.sync === 'saved' ? undefined : (
          <Text
            variant="small"
            color={workout.sync === 'rejected' ? 'warn' : 'muted'}
            testID={`workout-sync-${workout.id}`}
          >
            {workout.sync === 'rejected' ? 'Nicht gespeichert' : 'Wird gesendet'}
          </Text>
        )
      }
      controls={props.controls}
      onPress={props.onPress ?? (() => router.push(workoutHref(workout.id)))}
      testID={`workout-${workout.id}`}
    />
  );
}

/**
 * Spec 0155, REQ-004: the trainings shown as rows, one per training group, mine leading; the
 * partners a person filter hides stay known through all of the household's trainings.
 */
export function useTogetherRows(
  shown: readonly WorkoutListItem[],
  shownIds: readonly Id[],
): TogetherRow<WorkoutListItem>[] {
  const all = useWorkouts();
  const me = useCurrentMemberId();
  return useMemo(() => togetherRows(shown, all, me, shownIds), [shown, all, me, shownIds]);
}
