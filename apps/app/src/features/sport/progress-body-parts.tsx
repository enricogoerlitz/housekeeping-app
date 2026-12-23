import { useExercises, useToday, useWorkouts } from '@housekeeping/api';
import { bodyPartDayText, bodyPartRows, type BodyPartState, type Id } from '@housekeeping/core';
import { Icon, Row, Section, Surface, Text, Unfold, useBreakpoint } from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { exerciseHref } from './exercise-links';
import { PersonName, TableRow } from './progress-parts';

const setsText = (count: number) => `${count} ${count === 1 ? 'Satz' : 'Sätze'}`;

/**
 * Spec 0233, REQ-010: per Körperteil when it was last trained and its sets this week, a column per
 * person, over all Sportarten. A tap unfolds its exercises, a tap on one opens its page.
 */
export function BodyPartsPart(props: {
  shown: Id[];
  named: boolean;
  names: Record<string, string>;
}) {
  const today = useToday();
  const router = useRouter();
  const { isPhone } = useBreakpoint();
  const workouts = useWorkouts();
  const exercises = useExercises();
  const { shown, names } = props;
  const [open, setOpen] = useState<string | undefined>();
  const all = useMemo(
    () => bodyPartRows(workouts, exercises, shown, today),
    [workouts, exercises, shown, today],
  );
  // Only people with exercises get a column.
  const people = shown.filter((id) => all.some((row) => row.members[id]?.last !== undefined));
  if (people.length === 0) return null;
  const spoken = (members: Record<Id, BodyPartState>) =>
    people
      .map((id) => {
        const state = members[id];
        const text = `${bodyPartDayText(state?.last, today)}, ${setsText(state?.weekSets ?? 0)} diese Woche`;
        return props.named ? `${names[id] ?? ''} ${text}` : text;
      })
      .join('; ');
  // Two people side by side on a phone: „vor 12 Tagen“ twice beside „Bauch/Rumpf“.
  const narrow = isPhone && people.length > 1;
  // On a wide card the days stand near their Körperteil, not at the far edge.
  const nameFlex = isPhone ? 1.35 : 0.8;
  const side = isPhone ? 'flex-end' : 'flex-start';
  const day = narrow ? 'small' : 'body';
  const dayStrong = narrow ? 'smallStrong' : 'bodyStrong';
  const cells = (members: Record<Id, BodyPartState>, strong: boolean) =>
    people.map((id) => {
      const state = members[id] ?? { weekSets: 0 };
      return (
        <View key={id} style={{ flex: 1, minWidth: 0, alignItems: side }}>
          <Text
            variant={strong && state.last ? dayStrong : day}
            color={state.last ? 'text' : 'muted'}
            numberOfLines={1}
          >
            {bodyPartDayText(state.last, today)}
          </Text>
          {state.weekSets > 0 ? (
            <Text variant="small" color="muted" style={{ fontVariant: ['tabular-nums'] }}>
              {setsText(state.weekSets)}
            </Text>
          ) : null}
        </View>
      );
    });
  return (
    <Section title="Körperteile" meta="Sätze dieser Woche" testID="progress-body-parts">
      <Surface padding={isPhone ? 14 : 18}>
        {props.named ? (
          <Row gap={8} align="center" style={{ paddingBottom: 6 }}>
            <View style={{ flex: nameFlex, minWidth: 0 }} />
            {people.map((id) => (
              <View key={id} style={{ flex: 1, minWidth: 0, alignItems: side }}>
                <PersonName memberId={id} names={names} />
              </View>
            ))}
          </Row>
        ) : null}
        {all.map((row, index) => {
          const expanded = open === row.key;
          const empty = row.exercises.length === 0;
          return (
            <View key={row.key}>
              <TableRow
                label={`${row.label}: ${spoken(row.members)}`}
                first={index === 0 && !props.named}
                expanded={empty ? undefined : expanded}
                onPress={() => setOpen(expanded || empty ? undefined : row.key)}
                testID={`progress-body-part-${row.key}`}
              >
                <Row gap={8} align="center">
                  <Row gap={4} align="center" style={{ flex: nameFlex, minWidth: 0 }}>
                    <View style={{ width: 18, flexShrink: 0 }}>
                      {empty ? null : (
                        <Icon
                          name={expanded ? 'chevron-down' : 'chevron-right'}
                          size={18}
                          color="muted"
                        />
                      )}
                    </View>
                    <Text variant="rowTitle" style={{ flexShrink: 1 }}>
                      {row.label}
                    </Text>
                  </Row>
                  {cells(row.members, true)}
                </Row>
              </TableRow>
              <Unfold open={expanded} testID={`progress-body-part-${row.key}-exercises`}>
                <View style={{ paddingBottom: 8 }}>
                  {row.exercises.map((exercise) => {
                    const line = (
                      <Row gap={8} align="center">
                        <View style={{ flex: nameFlex, minWidth: 0 }}>
                          <Text style={{ paddingLeft: 22 }}>{exercise.name}</Text>
                        </View>
                        {cells(exercise.members, false)}
                      </Row>
                    );
                    const id = exercise.exerciseId;
                    return id ? (
                      <TableRow
                        key={exercise.key}
                        label={`${exercise.name}: ${spoken(exercise.members)}, Verlauf öffnen`}
                        onPress={() => router.push(exerciseHref(id))}
                        testID={`progress-body-exercise-${id}`}
                      >
                        {line}
                      </TableRow>
                    ) : (
                      <View key={exercise.key} style={{ minHeight: 44, justifyContent: 'center' }}>
                        {line}
                      </View>
                    );
                  })}
                </View>
              </Unfold>
            </View>
          );
        })}
      </Surface>
    </Section>
  );
}
