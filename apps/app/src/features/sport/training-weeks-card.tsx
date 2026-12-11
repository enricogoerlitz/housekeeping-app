import { useSportColors, useToday, type WorkoutListItem } from '@housekeeping/api';
import {
  minutesText,
  personWeeks,
  rangeWeekStarts,
  trainingsText,
  weekLabel,
  type Id,
} from '@housekeeping/core';
import { ChoiceChips, PersonDot, Row, Stack, Surface, Text, WeekBars } from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

type Measure = 'minutes' | 'trainings';

const MEASURES: { value: Measure; label: string }[] = [
  { value: 'minutes', label: 'Minuten' },
  { value: 'trainings', label: 'Trainings' },
];

/**
 * Bars per week and person (spec 0137): „Trainingszeit · letzte 8 Wochen“ on „Heute“ (REQ-005) and
 * „Trainings je Woche“ on „Fortschritt“ with the sums of the range (REQ-008); „Minuten · Trainings“
 * switches what they count. The running week shows lighter.
 */
export function TrainingWeeksCard(props: {
  workouts: readonly WorkoutListItem[];
  shown: Id[];
  names: Record<string, string>;
  weeks: number;
  title: string;
  /** The sums of the range per person (Fortschritt). */
  withSums?: boolean;
  testID: string;
}) {
  const today = useToday();
  const colors = useSportColors();
  const [measure, setMeasure] = useState<Measure>('minutes');
  const weekStarts = rangeWeekStarts(today, props.weeks);
  const perPerson = props.shown.map((memberId) => ({
    memberId,
    weeks: personWeeks(props.workouts, memberId, weekStarts),
  }));
  const series = perPerson.map((person) => ({
    key: person.memberId,
    color: colors[person.memberId],
    values: person.weeks.map((week) => week[measure]),
  }));
  const sums = perPerson.map((person) => ({
    memberId: person.memberId,
    trainings: person.weeks.reduce((sum, week) => sum + week.trainings, 0),
    minutes: person.weeks.reduce((sum, week) => sum + week.minutes, 0),
  }));
  const label = `${measure === 'minutes' ? 'Minuten' : 'Trainings'} je Woche: ${sums
    .map(
      (sum) =>
        `${props.names[sum.memberId] ?? ''} ${
          measure === 'minutes' ? minutesText(sum.minutes) : trainingsText(sum.trainings)
        }`,
    )
    .join(', ')} in ${props.weeks} Wochen`;
  return (
    <Surface padding={18} style={{ flexGrow: 1 }} testID={props.testID}>
      <Stack gap={14}>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <Text variant="sectionLabel" color="muted" heading>
            {props.title}
          </Text>
          <View style={{ maxWidth: '100%' }}>
            <ChoiceChips
              options={MEASURES}
              value={measure}
              onChange={setMeasure}
              label="Zählen nach"
              testID={`${props.testID}-measure`}
            />
          </View>
        </View>
        {props.withSums ? (
          <Row wrap gap={16}>
            {sums.map((sum) => (
              <Row key={sum.memberId} gap={6} align="center">
                <PersonDot color={colors[sum.memberId] ?? ''} />
                <Text variant="small" testID={`${props.testID}-sum-${sum.memberId}`}>
                  {`${props.names[sum.memberId] ?? ''} ${trainingsText(sum.trainings)} · ${minutesText(
                    sum.minutes,
                  )}`}
                </Text>
              </Row>
            ))}
          </Row>
        ) : null}
        <WeekBars
          series={series}
          weeks={weekStarts.map((weekStart) => weekLabel(weekStart, today))}
          format={(value) => String(Math.round(value))}
          label={label}
          currentLast
          testID={`${props.testID}-bars`}
        />
      </Stack>
    </Surface>
  );
}
