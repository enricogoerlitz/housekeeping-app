import { useSportColors, useToday } from '@housekeeping/api';
import {
  formatKm,
  minutesText,
  personMonths,
  personWeeks,
  rangeWeekStarts,
  trainingsText,
  weekLabel,
  weekMeasures,
  type Id,
  type WeekMeasure,
  type Workout,
} from '@housekeeping/core';
import { ChoiceChips, Stack, Surface, Text, WeekBars } from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

const LABELS: Record<WeekMeasure, string> = {
  minutes: 'Minuten',
  trainings: 'Trainings',
  km: 'Kilometer',
};

/** More weeks are shown as months. */
const WEEKS_MAX = 26;
const MONTHS = 12;

const kmText = (km: number) => formatKm(Math.round(km * 1000));

/**
 * Bars per week and person (spec 0137): „Trainingszeit · letzte 8 Wochen“ on „Heute“ (REQ-005) and
 * „Je Woche“ of a Sportart on „Fortschritt“ (REQ-008; its sums stand above it, spec 0233);
 * „Trainings · Minuten“ switches what they count (spec 0155: „Trainings“ first). The running week
 * shows lighter. Spec 0139, REQ-012: „Kilometer“ joins when the people shown have a Strecke in the
 * range; spec 0233: never on „Heute“, where it would add runs, rides and hikes up.
 */
export function TrainingWeeksCard(props: {
  workouts: readonly Workout[];
  shown: Id[];
  names: Record<string, string>;
  weeks: number;
  title: string;
  /** Spec 0233, AC-007: „Kilometer“ too, only for the trainings of one Sportart. */
  km?: boolean;
  testID: string;
}) {
  const today = useToday();
  const colors = useSportColors();
  // Spec 0155, AC-025: „Trainings“ first, most trainings carry no Dauer.
  const [chosen, setMeasure] = useState<WeekMeasure>('trainings');
  const weekStarts = rangeWeekStarts(today, props.weeks);
  const measures = weekMeasures(props.workouts, props.shown, weekStarts).filter(
    (value) => value !== 'km' || props.km,
  );
  const measure = measures.includes(chosen) ? chosen : 'trainings';
  // Spec 0233, REQ-003: a year of weeks is 52 hairlines on a phone.
  const monthly = props.weeks > WEEKS_MAX;
  const perPerson = props.shown.map((memberId) => ({
    memberId,
    parts: monthly
      ? personMonths(props.workouts, memberId, today, MONTHS)
      : personWeeks(props.workouts, memberId, weekStarts),
  }));
  const series = perPerson.map((person) => ({
    key: person.memberId,
    color: colors[person.memberId],
    values: person.parts.map((week) => week[measure]),
  }));
  const sums = perPerson.map((person) => ({
    memberId: person.memberId,
    trainings: person.parts.reduce((sum, week) => sum + week.trainings, 0),
    minutes: person.parts.reduce((sum, week) => sum + week.minutes, 0),
    km: person.parts.reduce((sum, week) => sum + week.km, 0),
  }));
  const sumText = (sum: (typeof sums)[number]) =>
    measure === 'minutes'
      ? minutesText(sum.minutes)
      : measure === 'km'
        ? kmText(sum.km)
        : trainingsText(sum.trainings);
  const label = `${LABELS[measure]} je ${monthly ? 'Monat' : 'Woche'}: ${sums
    .map((sum) => `${props.names[sum.memberId] ?? ''} ${sumText(sum)}`)
    .join(', ')} in ${monthly ? `${MONTHS} Monaten` : `${props.weeks} Wochen`}`;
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
            {monthly ? 'Je Monat' : props.title}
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
        <WeekBars
          series={series}
          weeks={
            monthly
              ? personMonths([], '', today, MONTHS).map((month) => month.label)
              : weekStarts.map((weekStart) => weekLabel(weekStart, today))
          }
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
