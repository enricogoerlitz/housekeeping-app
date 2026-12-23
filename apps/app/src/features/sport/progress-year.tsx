import { useSportColors, useSportTypes, useToday } from '@housekeeping/api';
import {
  MONTH_LABELS,
  sportTypeOf,
  sumTimeText,
  trainingsText,
  yearOverview,
  yearsWithTrainings,
  type Id,
  type Workout,
} from '@housekeeping/core';
import {
  IconButton,
  Row,
  Section,
  Stack,
  Surface,
  Text,
  useBreakpoint,
  useTheme,
  WeekBars,
} from '@housekeeping/ui';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Columns, PersonName } from './progress-parts';
import { sportMeasure } from './progress-totals';

/**
 * Spec 0233, REQ-003: a calendar year, the running one first: trainings per month as bars in each
 * person's colour and her sum. An earlier year adds the sums per Sportart; those of the running one
 * stand above under „Jahr“ (Entscheidung 4). ‹ and › as far as there are trainings.
 */
export function YearPart(props: {
  workouts: readonly Workout[];
  shown: Id[];
  names: Record<string, string>;
}) {
  const today = useToday();
  const theme = useTheme();
  const { isPhone } = useBreakpoint();
  const colors = useSportColors();
  const sportTypes = useSportTypes();
  const { workouts, shown } = props;
  const years = useMemo(() => yearsWithTrainings(workouts, shown, today), [workouts, shown, today]);
  const [chosen, setChosen] = useState<number | undefined>();
  const year = Math.min(years.last, Math.max(years.first, chosen ?? years.last));
  const rows = useMemo(() => yearOverview(workouts, shown, year), [workouts, shown, year]);
  const sums = rows.map(
    (row) => `${props.names[row.memberId] ?? ''} ${trainingsText(row.trainings)}`,
  );
  return (
    <Section
      title="Das Jahr"
      action={
        years.first === years.last ? undefined : (
          <Row gap={4} align="center">
            <IconButton
              icon="chevron-left"
              label={`Jahr ${year - 1}`}
              disabled={year <= years.first}
              onPress={() => setChosen(year - 1)}
              testID="progress-year-back"
            />
            <Text variant="cardTitle" style={{ fontVariant: ['tabular-nums'] }}>
              {String(year)}
            </Text>
            <IconButton
              icon="chevron-right"
              label={`Jahr ${year + 1}`}
              disabled={year >= years.last}
              onPress={() => setChosen(year + 1)}
              testID="progress-year-next"
            />
          </Row>
        )
      }
      testID="progress-year"
    >
      <Surface padding={isPhone ? 14 : 18}>
        <Stack gap={18}>
          <Stack gap={12}>
            <Text variant="sectionLabel" color="muted" heading>
              {`Trainings je Monat ${year}`}
            </Text>
            <WeekBars
              series={rows.map((row) => ({
                key: row.memberId,
                color: colors[row.memberId],
                values: row.months,
              }))}
              weeks={MONTH_LABELS}
              // Half a training is no mark on the axis.
              format={(value) => (Number.isInteger(value) ? String(value) : '')}
              label={`Trainings je Monat ${year}: ${sums.join(', ')}`}
              height={140}
              testID="progress-year-bars"
            />
          </Stack>
          <Columns>
            {rows.map((row) => (
              <View key={row.memberId} testID={`progress-year-${row.memberId}`}>
                <Row align="center" gap={8} style={{ paddingBottom: 4 }}>
                  {shown.length > 1 ? (
                    <PersonName memberId={row.memberId} names={props.names} />
                  ) : null}
                  <Text variant="small" color="muted">
                    {trainingsText(row.trainings)}
                  </Text>
                </Row>
                {(year < years.last ? row.sports : []).map((sport) => {
                  const { name } = sportTypeOf(sport.sportKey, sportTypes);
                  const measure = sportMeasure(sport, sport.sportKey, sportTypes);
                  const time = sumTimeText(sport.seconds);
                  const cells = [
                    { text: String(sport.trainings), flex: 0.6 },
                    { text: measure === time ? '' : measure, flex: 1 },
                    { text: time, flex: 0.9 },
                  ];
                  return (
                    <View
                      key={sport.sportKey}
                      accessible
                      accessibilityLabel={[name, trainingsText(sport.trainings), measure, time]
                        .filter((part, index, all) => all.indexOf(part) === index)
                        .join(', ')}
                      style={{
                        flexDirection: 'row',
                        gap: 8,
                        paddingVertical: 7,
                        borderTopWidth: 1,
                        borderTopColor: theme.colors.border,
                        marginTop: 0,
                      }}
                    >
                      <Text style={{ flex: 1.8 }}>{name}</Text>
                      {cells.map((cell, index) => (
                        <Text
                          key={index}
                          variant={index === 0 ? 'bodyStrong' : 'body'}
                          numberOfLines={1}
                          style={{
                            flex: cell.flex,
                            textAlign: 'right',
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {cell.text}
                        </Text>
                      ))}
                    </View>
                  );
                })}
              </View>
            ))}
          </Columns>
        </Stack>
      </Surface>
    </Section>
  );
}
