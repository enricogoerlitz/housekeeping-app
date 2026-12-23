import { useSportColors, useToday, useWorkouts } from '@housekeeping/api';
import {
  daysBetween,
  formatShortDate,
  paceTrend,
  paceTrendText,
  rateKind,
  rateText,
  runComparison,
  runRanges,
  trackRecords,
  weekdayShort,
  type DistanceRangeKey,
  type Id,
  type RunRow,
  type TrackRecordValue,
} from '@housekeeping/core';
import {
  keyboardFocusRing,
  LineChart,
  Menu,
  PersonDot,
  Row,
  Section,
  Stack,
  Surface,
  Text,
  useBreakpoint,
  useTheme,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { Columns, PersonName, TableRow, useMoreRows } from './progress-parts';
import { firstName } from './sport-labels';
import { workoutHref } from './sport-links';

const NUMBERS = { fontVariant: ['tabular-nums' as const] };
/** Hiking and walking ask how far, not how fast. */
const PACED: ReadonlySet<string> = new Set(['running', 'cycling', 'swimming']);
const FIRST_ROWS = 10;

type RangeChoice = 'all' | DistanceRangeKey;

/**
 * A Strecken-Sportart (spec 0233, REQ-004 to REQ-006): the pace with its trend and the best times,
 * then every training. The Distanzbereich filters the trend and the list together, so like is
 * compared with like. Nothing without a Strecke in the range.
 */
export function TrackPart(props: {
  sportKey: string;
  shown: Id[];
  named: boolean;
  names: Record<string, string>;
  from: string;
  /** „12 Wochen“, the head of the best ones of the range. */
  rangeLabel: string;
  /** The weeks, above the long list. */
  weeks: ReactNode;
}) {
  const workouts = useWorkouts();
  const { sportKey, shown, from } = props;
  const [chosen, setChosen] = useState<RangeChoice>('all');
  const rows = useMemo(
    () => runComparison(workouts, shown, from, sportKey),
    [workouts, shown, from, sportKey],
  );
  const ranges = sportKey === 'running' ? runRanges(rows) : [];
  const range = ranges.some((each) => each.key === chosen) ? chosen : 'all';
  const rangeOptions: { value: RangeChoice; label: string }[] = [
    { value: 'all', label: 'Alle Strecken' },
    ...ranges.map((each) => ({ value: each.key, label: each.label })),
  ];
  const list = range === 'all' ? rows : rows.filter((row) => row.range === range);
  const records = <RecordsCard {...props} />;
  return (
    <>
      {rows.length === 0 ? null : (
        <Section
          title={PACED.has(sportKey) ? 'Tempo' : 'Strecken'}
          action={
            // Like is compared with like: it filters the trend and the list below.
            ranges.length > 1 ? (
              <Menu<RangeChoice>
                label={rangeOptions.find((option) => option.value === range)?.label ?? ''}
                accessibilityLabel={`Distanzbereich: ${rangeOptions.find((option) => option.value === range)?.label ?? ''}`}
                options={rangeOptions}
                value={range}
                onChange={setChosen}
                testID="progress-runs-range"
              />
            ) : undefined
          }
          testID="progress-pace"
        >
          <Stack gap={12}>
            {PACED.has(sportKey) ? (
              <Columns weights={[3, 2]}>
                <PaceCard {...props} range={range === 'all' ? undefined : range} />
                {records}
              </Columns>
            ) : (
              records
            )}
          </Stack>
        </Section>
      )}
      {props.weeks}
      <TrackList key={`${range}:${from}`} rows={list} {...props} />
    </>
  );
}

/** REQ-004: „Ø 5:32 /km“, „14 s schneller als davor“ and the line, faster on top. */
function PaceCard(props: {
  sportKey: string;
  shown: Id[];
  named: boolean;
  names: Record<string, string>;
  from: string;
  range: DistanceRangeKey | undefined;
}) {
  const today = useToday();
  const { isPhone } = useBreakpoint();
  const workouts = useWorkouts();
  const colors = useSportColors();
  const { sportKey, shown, from, range } = props;
  const kind = rateKind(sportKey);
  const people = useMemo(
    () =>
      shown.flatMap((memberId) => {
        const trend = paceTrend(workouts, memberId, sportKey, { from, today, range });
        const text = paceTrendText(trend, kind);
        return text ? [{ memberId, trend, text }] : [];
      }),
    [workouts, shown, sportKey, from, today, range, kind],
  );
  const intervals = shown.reduce(
    (sum, memberId) =>
      sum + paceTrend(workouts, memberId, sportKey, { from, today, range }).intervals,
    0,
  );
  const values = people.flatMap(({ trend }) => trend.points.map((point) => point.value));
  const dates = people.flatMap(({ trend }) => trend.points.map((point) => point.date)).sort();
  const slow = kind === 'speed' ? Math.min(...values) : Math.max(...values);
  const fast = kind === 'speed' ? Math.max(...values) : Math.min(...values);
  const weekly = people.some(({ trend }) => trend.weekly);
  return (
    <Surface padding={isPhone ? 14 : 18} testID="progress-pace-card">
      {people.length === 0 ? (
        <Text color="muted">Mit Strecke und Zeit siehst du hier dein Tempo.</Text>
      ) : (
        <Stack gap={14}>
          <Row gap={16} align="flex-start">
            {people.map(({ memberId, text }) => (
              <View
                key={memberId}
                accessible
                accessibilityLabel={`${props.names[memberId] ?? ''}: Durchschnitt ${text.value} ${text.unit}, ${text.span}${text.change ? `, ${text.change}` : ''}`}
                style={{ flex: 1, minWidth: 0, gap: 2 }}
                testID={`progress-pace-${memberId}`}
              >
                {props.named ? <PersonName memberId={memberId} names={props.names} /> : null}
                <Row gap={4} align="baseline">
                  <Text variant="display" style={NUMBERS}>
                    {text.value}
                  </Text>
                  <Text color="muted">{text.unit}</Text>
                </Row>
                {text.change ? <Text variant="smallStrong">{text.change}</Text> : null}
                <Text variant="small" color="muted">
                  {`Ø ${text.span}`}
                </Text>
              </View>
            ))}
          </Row>
          <LineChart
            series={people.map(({ memberId, trend }) => ({
              key: memberId,
              color: colors[memberId],
              // A lower pace is faster: drawn upside down, so up always means faster.
              points: trend.points.map((point) => ({
                x: daysBetween(from, point.date),
                y: kind === 'speed' ? point.value : -point.value,
              })),
            }))}
            labels={{
              max: rateText(fast, kind).value,
              min: rateText(slow, kind).value,
              start: formatShortDate(dates[0] ?? from),
              end: formatShortDate(dates.at(-1) ?? from),
            }}
            height={isPhone ? 140 : 180}
            label={`Tempo, oben schneller: ${people
              .map(
                ({ memberId, text }) => `${props.names[memberId] ?? ''} ${text.value} ${text.unit}`,
              )
              .join(', ')}`}
            testID="progress-pace-chart"
          />
          <Text variant="small" color="muted">
            {[
              'Oben ist schneller',
              weekly ? 'Ø je Woche' : undefined,
              intervals > 0 ? 'ohne Intervalle' : undefined,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </Stack>
      )}
    </Surface>
  );
}

/** REQ-005: the best over 5 and 10 km and the longest, ever and in the range. */
function RecordsCard(props: {
  sportKey: string;
  shown: Id[];
  named: boolean;
  names: Record<string, string>;
  from: string;
  rangeLabel: string;
}) {
  const workouts = useWorkouts();
  const { isPhone } = useBreakpoint();
  const { shown, sportKey, from } = props;
  const people = useMemo(
    () =>
      shown
        .map((memberId) => ({
          memberId,
          records: trackRecords(workouts, memberId, sportKey, from),
        }))
        .filter((person) => person.records.length > 0),
    [workouts, shown, sportKey, from],
  );
  return (
    <Surface padding={isPhone ? 14 : 18} testID="progress-records">
      <Stack gap={14}>
        {people.map(({ memberId, records }) => (
          <View key={memberId}>
            <Row gap={8} align="center">
              <View style={{ flex: 1, minWidth: 0 }}>
                {props.named ? (
                  <PersonName memberId={memberId} names={props.names} />
                ) : (
                  <Text variant="sectionLabel" color="muted" heading>
                    Bestwerte
                  </Text>
                )}
              </View>
              {['Überhaupt', props.rangeLabel].map((label) => (
                <Text
                  key={label}
                  variant="small"
                  color="muted"
                  style={{ flex: 1, textAlign: 'right' }}
                >
                  {label}
                </Text>
              ))}
            </Row>
            {records.map((record) => (
              <Row key={record.key} gap={8} align="center">
                <Text style={{ flex: 1 }}>{record.label}</Text>
                <RecordCell
                  value={record.ever}
                  label={`${record.label} überhaupt`}
                  testID={`progress-record-${memberId}-${record.key}-ever`}
                />
                <RecordCell
                  value={record.period}
                  label={`${record.label}, ${props.rangeLabel}`}
                  testID={`progress-record-${memberId}-${record.key}-period`}
                />
              </Row>
            ))}
          </View>
        ))}
      </Stack>
    </Surface>
  );
}

function RecordCell(props: { value: TrackRecordValue | undefined; label: string; testID: string }) {
  const router = useRouter();
  const theme = useTheme();
  const { value } = props;
  if (!value) {
    return (
      <View style={{ flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'flex-end' }}>
        <Text color="muted">–</Text>
      </View>
    );
  }
  const date = `${formatShortDate(value.date)}${value.date.slice(0, 4)}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${props.label}: ${value.text} am ${date}, Training öffnen`}
      onPress={() => router.push(workoutHref(value.workoutId))}
      style={(state) => [
        {
          flex: 1,
          minHeight: 48,
          justifyContent: 'center',
          alignItems: 'flex-end',
          opacity: state.pressed ? 0.7 : 1,
        },
        keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
      ]}
      testID={props.testID}
    >
      <Text variant="cardTitle" style={NUMBERS}>
        {value.text}
      </Text>
      <Text variant="small" color="muted" style={NUMBERS}>
        {date}
      </Text>
    </Pressable>
  );
}

const COLUMNS: { label: string; value: (row: RunRow) => string | undefined }[] = [
  { label: 'Zeit', value: (row) => row.time },
  { label: 'Strecke', value: (row) => row.distance },
  { label: 'Pace', value: (row) => row.pace },
  { label: 'Puls Ø', value: (row) => row.avgHr },
  { label: 'Schritte/min', value: (row) => row.cadence },
  { label: 'Höhenmeter', value: (row) => row.elevation },
  { label: 'kcal', value: (row) => row.kcal },
];

/**
 * Spec 0161, REQ-008; spec 0233, REQ-006: every training with a Strecke, newest first. Two lines
 * per training on a phone, columns on wide screens (only those with a value), „Mehr zeigen“ below.
 */
function TrackList(props: {
  rows: RunRow[];
  sportKey: string;
  shown: Id[];
  named: boolean;
  names: Record<string, string>;
}) {
  const router = useRouter();
  const { isPhone } = useBreakpoint();
  const colors = useSportColors();
  const { rows, more } = useMoreRows(props.rows, FIRST_ROWS, 'progress-runs-more');
  if (props.rows.length === 0) return null;
  const many = props.named;
  const columns = COLUMNS.filter((column) => props.rows.some((row) => column.value(row)));
  const values = (row: RunRow) =>
    [
      row.time,
      row.distance,
      row.pace,
      row.avgHr ? `${row.avgHr} bpm` : undefined,
      row.cadence ? `${row.cadence} spm` : undefined,
      row.elevation ? `${row.elevation} Hm` : undefined,
      row.kcal ? `${row.kcal} kcal` : undefined,
    ].filter(Boolean) as string[];
  return (
    <Section
      title={props.sportKey === 'running' ? 'Läufe' : 'Trainings'}
      meta={String(props.rows.length)}
      testID="progress-runs"
    >
      <Surface padding={isPhone ? 14 : 18}>
        {isPhone ? null : (
          <View style={{ flexDirection: 'row', gap: 12, paddingBottom: 8 }}>
            {['Tag', ...columns.map((column) => column.label)].map((label, index) => (
              <Text
                key={label}
                variant="small"
                color="muted"
                style={{
                  flex: index === 0 ? 1.6 : 1,
                  textAlign: index === 0 ? 'left' : 'right',
                }}
              >
                {label}
              </Text>
            ))}
          </View>
        )}
        {rows.map((row, index) => {
          const date = `${weekdayShort(row.workout.date)} ${formatShortDate(row.workout.date)}`;
          const person = many ? ` · ${firstName(props.names[row.memberId] ?? '')}` : '';
          return (
            <TableRow
              key={row.workout.id}
              label={`${date}${person}: ${values(row).join(', ')}`}
              first={isPhone && index === 0}
              onPress={() => router.push(workoutHref(row.workout.id))}
              testID={`progress-run-${row.workout.id}`}
            >
              {isPhone ? (
                // Two lines: day and Strecke · Zeit, then Pace, pulse, steps and kcal.
                <Stack gap={2}>
                  <Row gap={8} justify="space-between" align="center">
                    <Row gap={6} align="center" style={{ flexShrink: 1 }}>
                      {many ? <PersonDot color={colors[row.memberId] ?? ''} /> : null}
                      <Text variant="small" color="muted" numberOfLines={1}>
                        {`${date}${person}`}
                      </Text>
                    </Row>
                    <Text variant="bodyStrong" style={NUMBERS}>
                      {[row.distance, row.time].filter(Boolean).join(' · ')}
                    </Text>
                  </Row>
                  <Text variant="small" style={NUMBERS}>
                    {values(row)
                      .slice(row.time ? 2 : 1)
                      .join(' · ')}
                  </Text>
                </Stack>
              ) : (
                <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                  <Row gap={6} align="center" style={{ flex: 1.6 }}>
                    {many ? <PersonDot color={colors[row.memberId] ?? ''} /> : null}
                    <Text>{`${date}${person}`}</Text>
                  </Row>
                  {columns.map((column) => (
                    <Text
                      key={column.label}
                      variant={column.label === 'Pace' ? 'bodyStrong' : 'body'}
                      style={{ flex: 1, textAlign: 'right', ...NUMBERS }}
                    >
                      {column.value(row) ?? '–'}
                    </Text>
                  ))}
                </View>
              )}
            </TableRow>
          );
        })}
        {more}
      </Surface>
    </Section>
  );
}
