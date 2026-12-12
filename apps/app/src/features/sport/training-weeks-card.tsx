import { useSportColors, useToday, type WorkoutListItem } from '@housekeeping/api';
import {
  formatKm,
  minutesText,
  personWeeks,
  rangeWeekStarts,
  trainingsText,
  weekLabel,
  weekMeasures,
  type Id,
  type WeekMeasure,
} from '@housekeeping/core';
import { ChoiceChips, PersonDot, Row, Stack, Surface, Text, WeekBars } from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

const LABELS: Record<WeekMeasure, string> = {
  minutes: 'Minuten',
  trainings: 'Trainings',
  km: 'Kilometer',
};

const kmText = (km: number) => formatKm(Math.round(km * 1000));

/**
 * Bars per week and person (spec 0137): „Trainingszeit · letzte 8 Wochen“ on „Heute“ (REQ-005) and
 * „Trainings je Woche“ on „Fortschritt“ with the sums of the range (REQ-008); „Trainings ·
 * Minuten“ switches what they count (spec 0155: „Trainings“ first). The running week shows lighter. Spec 0139, REQ-012: „Kilometer“ joins
 * when the people shown have a Strecke in the range.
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
  // Spec 0155, AC-025: „Trainings“ first, most trainings carry no Dauer.
  const [chosen, setMeasure] = useState<WeekMeasure>('trainings');
  const weekStarts = rangeWeekStarts(today, props.weeks);
  const measures = weekMeasures(props.workouts, props.shown, weekStarts);
  const measure = measures.includes(chosen) ? chosen : 'trainings';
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
    km: person.weeks.reduce((sum, week) => sum + week.km, 0),
  }));
  const sumText = (sum: (typeof sums)[number]) =>
    measure === 'minutes'
      ? minutesText(sum.minutes)
      : measure === 'km'
        ? kmText(sum.km)
        : trainingsText(sum.trainings);
  const label = `${LABELS[measure]} je Woche: ${sums
    .map((sum) => `${props.names[sum.memberId] ?? ''} ${sumText(sum)}`)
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
              options={measures.map((value) => ({ value, label: LABELS[value] }))}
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
                  {[
                    `${props.names[sum.memberId] ?? ''} ${trainingsText(sum.trainings)}`,
                    ...(sum.minutes > 0 ? [minutesText(sum.minutes)] : []),
                    ...(measures.includes('km') && sum.km > 0 ? [kmText(sum.km)] : []),
                  ].join(' · ')}
                </Text>
              </Row>
            ))}
          </Row>
        ) : null}
        <WeekBars
          series={series}
          weeks={weekStarts.map((weekStart) => weekLabel(weekStart, today))}
          format={(value) =>
            measure === 'km'
              ? String(Math.round(value * 10) / 10).replace('.', ',')
              : String(Math.round(value))
          }
          label={label}
          currentLast
          testID={`${props.testID}-bars`}
        />
      </Stack>
    </Surface>
  );
}
