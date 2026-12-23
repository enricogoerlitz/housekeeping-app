import { useSportTypes, useToday } from '@housekeeping/api';
import {
  isRouteSport,
  isTrackSport,
  periodTotals,
  PERIODS,
  practicedSports,
  sportTypeOf,
  sumKmText,
  sumTimeText,
  type Id,
  type PeriodSums,
  type SportSums,
  type SportType,
  type Workout,
} from '@housekeeping/core';
import { Row, Stack, Surface, Text, useBreakpoint, useTheme } from '@housekeeping/ui';
import { useMemo } from 'react';
import { View } from 'react-native';

import { Columns, PersonName, TableRow } from './progress-parts';

/** The first column against each of the three: at 360 px „30 min“ still fits in large digits. */
const LABEL_FLEX = 1.15;
/** Beside the smaller numbers of the Überblick: „Krafttraining“ in one line. */
const SPORT_FLEX = 1.85;
const NUMBERS = { fontVariant: ['tabular-nums' as const] };

/** What a Sportart measures beside its trainings: kilometres, Tops or time (AC-008). */
export function sportMeasure(sums: SportSums, sportKey: string, sportTypes: SportType[]): string {
  if (isTrackSport(sportKey, sportTypes) && sums.distanceM > 0) return sumKmText(sums.distanceM);
  if (isRouteSport(sportKey, sportTypes) && sums.tops > 0) {
    return `${sums.tops} ${sums.tops === 1 ? 'Top' : 'Tops'}`;
  }
  return sumTimeText(sums.seconds);
}

/** „Woche · Monat · Jahr“ above the numbers, the person or nothing on the left. */
function PeriodHead(props: { memberId?: Id; names: Record<string, string>; labelFlex: number }) {
  return (
    <Row gap={6} align="center" style={{ paddingBottom: 4 }}>
      <View style={{ flex: props.labelFlex, minWidth: 0 }}>
        {props.memberId ? <PersonName memberId={props.memberId} names={props.names} /> : null}
      </View>
      {PERIODS.map((period) => (
        <Text
          key={period.key}
          variant="small"
          color="muted"
          style={{ flex: 1, minWidth: 0, textAlign: 'right' }}
        >
          {period.label}
        </Text>
      ))}
    </Row>
  );
}

const spoken = (sums: PeriodSums, text: (sums: SportSums) => string) =>
  `diese Woche ${text(sums.week)}, dieser Monat ${text(sums.month)}, dieses Jahr ${text(sums.year)}`;

/**
 * Spec 0233, REQ-002: one Sportart per person, this week, this month, this year: Trainings,
 * Kilometer (Strecke), Tops (Routen) and Zeit. One card on a phone, one per person on wide screens.
 */
export function SportTotals(props: {
  workouts: readonly Workout[];
  sportKey: string;
  shown: Id[];
  /** Whose numbers these are is said while several people are shown, also when one did it. */
  named: boolean;
  names: Record<string, string>;
}) {
  const today = useToday();
  const theme = useTheme();
  const { isPhone } = useBreakpoint();
  const sportTypes = useSportTypes();
  const { workouts, shown, sportKey } = props;
  const totals = useMemo(() => periodTotals(workouts, shown, today), [workouts, shown, today]);
  const people = shown.flatMap((memberId) => {
    const sums = totals[memberId]?.[sportKey];
    return sums ? [{ memberId, sums }] : [];
  });
  const lines: { label: string; text: (sums: SportSums) => string }[] = [
    { label: 'Trainings', text: (sums) => (sums.trainings ? String(sums.trainings) : '–') },
    ...(isTrackSport(sportKey, sportTypes)
      ? [
          {
            label: 'Kilometer',
            text: (sums: SportSums) => sumKmText(sums.distanceM).replace(' km', ''),
          },
        ]
      : []),
    ...(isRouteSport(sportKey, sportTypes)
      ? [{ label: 'Tops', text: (sums: SportSums) => (sums.tops ? String(sums.tops) : '–') }]
      : []),
    { label: 'Zeit', text: (sums) => sumTimeText(sums.seconds) },
  ];
  const blocks = people.map(({ memberId, sums }) => (
    <Stack key={memberId} gap={4}>
      <PeriodHead
        memberId={props.named ? memberId : undefined}
        names={props.names}
        labelFlex={LABEL_FLEX}
      />
      {lines.map((line) => (
        <View
          key={line.label}
          accessible
          accessibilityLabel={`${line.label}: ${spoken(sums, line.text)}`}
          style={{ flexDirection: 'row', gap: 6, alignItems: 'baseline', minHeight: 27 }}
          testID={`progress-total-${memberId}-${line.label.toLowerCase()}`}
        >
          <Text style={{ flex: LABEL_FLEX, minWidth: 0 }}>{line.label}</Text>
          {PERIODS.map((period) => (
            <Text
              key={period.key}
              variant="heading"
              numberOfLines={1}
              color={sums[period.key].trainings === 0 ? 'muted' : 'text'}
              style={{ flex: 1, minWidth: 0, textAlign: 'right', ...NUMBERS }}
            >
              {line.text(sums[period.key])}
            </Text>
          ))}
        </View>
      ))}
    </Stack>
  ));
  if (isPhone) {
    return (
      <Surface testID="progress-totals">
        {blocks.map((block, index) => (
          <View
            key={index}
            style={
              index > 0
                ? {
                    borderTopWidth: 1,
                    borderTopColor: theme.colors.border,
                    marginTop: 10,
                    paddingTop: 10,
                  }
                : null
            }
          >
            {block}
          </View>
        ))}
      </Surface>
    );
  }
  return (
    <View testID="progress-totals">
      <Columns>
        {blocks.map((block, index) => (
          <Surface key={index} padding={18}>
            {block}
          </Surface>
        ))}
      </Columns>
    </View>
  );
}

/**
 * Spec 0233, REQ-002: every Sportart of a person with its trainings and below them its own measure,
 * never added up across Sportarten (AC-007). A tap shows the Sportart.
 */
export function SportsOverview(props: {
  workouts: readonly Workout[];
  shown: Id[];
  names: Record<string, string>;
  onSport: (sportKey: string) => void;
}) {
  const today = useToday();
  const { isPhone } = useBreakpoint();
  const sportTypes = useSportTypes();
  const { workouts, shown } = props;
  const totals = useMemo(() => periodTotals(workouts, shown, today), [workouts, shown, today]);
  const people = shown.filter((memberId) => totals[memberId]);
  return (
    <Columns>
      {people.map((memberId) => (
        <Surface key={memberId} padding={isPhone ? 14 : 18} testID={`progress-sports-${memberId}`}>
          <PeriodHead
            memberId={shown.length > 1 ? memberId : undefined}
            names={props.names}
            labelFlex={SPORT_FLEX}
          />
          {practicedSports(workouts, [memberId], today).map((sportKey) => {
            const sums = totals[memberId]?.[sportKey];
            if (!sums) return null;
            const { name } = sportTypeOf(sportKey, sportTypes);
            const text = (each: SportSums) =>
              each.trainings === 0
                ? 'nichts'
                : `${each.trainings} mal, ${sportMeasure(each, sportKey, sportTypes)}`;
            return (
              <TableRow
                key={sportKey}
                label={`${name}: ${spoken(sums, text)}`}
                onPress={() => props.onSport(sportKey)}
                testID={`progress-sports-${memberId}-${sportKey}`}
              >
                <Row gap={6} align="center">
                  <Text variant="rowTitle" style={{ flex: SPORT_FLEX, minWidth: 0 }}>
                    {name}
                  </Text>
                  {PERIODS.map((period) => {
                    const each = sums[period.key];
                    return (
                      <View
                        key={period.key}
                        style={{ flex: 1, minWidth: 0, alignItems: 'flex-end' }}
                      >
                        {each.trainings === 0 ? (
                          <Text color="muted">–</Text>
                        ) : (
                          <>
                            <Text variant="cardTitle" style={NUMBERS}>
                              {String(each.trainings)}
                            </Text>
                            <Text
                              variant={isPhone ? 'caption' : 'small'}
                              color="muted"
                              numberOfLines={1}
                              style={NUMBERS}
                            >
                              {sportMeasure(each, sportKey, sportTypes)}
                            </Text>
                          </>
                        )}
                      </View>
                    );
                  })}
                </Row>
              </TableRow>
            );
          })}
        </Surface>
      ))}
    </Columns>
  );
}
