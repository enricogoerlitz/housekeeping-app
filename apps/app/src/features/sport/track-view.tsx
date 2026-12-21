import { useWorkouts } from '@housekeeping/api';
import {
  canAddSplit,
  distanceRange,
  enterSplitTime,
  enterTrackCell,
  formatDuration,
  intermediateTimes,
  kmSplitLabel,
  newTrackBests,
  recentAverageRate,
  setTrackIntensity,
  strideHint,
  TRACK_INTENSITIES,
  trackCellText,
  workoutRate,
  type TrackCell,
  type TrackEntry,
  type Workout,
} from '@housekeeping/core';
import {
  Chip,
  Icon,
  InlineField,
  Row,
  Stack,
  Surface,
  Text,
  toast,
  useBreakpoint,
  useTheme,
} from '@housekeeping/ui';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import type { TrainingChange } from './workout-exercises';

interface CellSpec {
  cell: TrackCell;
  label: string;
  keyboard: 'number' | 'decimal' | 'text';
}

/** The order of Enrico's table (spec 0161, REQ-005); Pace stands third, computed. */
const FIRST: CellSpec[] = [
  // Spec 0170, AC-004 (SP-11): the number pad with its comma („28,30“ = „28:30“); Safari showed
  // the letters with ⇧ for a time keyboard.
  { cell: 'time', label: 'Zeit', keyboard: 'decimal' },
  { cell: 'distance', label: 'Strecke (km)', keyboard: 'decimal' },
];
const MORE: CellSpec[] = [
  { cell: 'avgHr', label: 'Puls Ø', keyboard: 'number' },
  { cell: 'maxHr', label: 'Puls max', keyboard: 'number' },
  { cell: 'watts', label: 'Watt', keyboard: 'number' },
  { cell: 'cadence', label: 'Schritte/min', keyboard: 'number' },
  { cell: 'stride', label: 'Schrittlänge (m)', keyboard: 'decimal' },
  { cell: 'kcal', label: 'kcal aktiv', keyboard: 'number' },
  { cell: 'elevation', label: 'Höhenmeter', keyboard: 'number' },
];

/**
 * The Strecke on the page of a training (spec 0139, REQ-009; spec 0161, REQ-005 – REQ-007): every
 * value of a run as a cell right on the page, saved when the cell is left – Zeit, Strecke, Pace
 * (computed), pulse, Watt, Schritte/min, Schrittlänge, kcal, Höhenmeter and Ziel –, the Belastung
 * and the Distanzbereich as chips, then the Kilometerzeiten with the Zwischenzeiten computed from
 * them. No dialog. A refused value says why and the cell shows the stored one again.
 */
export function TrackView(props: {
  workout: Workout;
  readOnly: boolean;
  onChange: TrainingChange;
}) {
  const { workout, readOnly } = props;
  const theme = useTheme();
  const { isPhone } = useBreakpoint();
  const workouts = useWorkouts();
  const track = workout.track;
  const rate = workoutRate(workout);
  const average = recentAverageRate(workouts, workout);
  const bests = newTrackBests(workouts, workout);
  const range = distanceRange(track?.distanceM);
  const splits = track?.splits ?? [];
  const marks = intermediateTimes(track);
  const basis = isPhone ? '30%' : '18%';

  const enter = (entry: (current: Workout) => TrackEntry) => {
    const tried = entry(workout);
    if ('error' in tried) {
      toast.show({ message: tried.error });
      return;
    }
    props.onChange((current) => {
      const result = entry(current);
      return 'error' in result ? current : result.workout;
    });
  };
  // Spec 0157: no grey example numbers in empty cells; they would look entered.
  const field = (spec: CellSpec) => (
    <InlineField
      value={trackCellText(workout, spec.cell)}
      onCommit={(text) => enter((current) => enterTrackCell(current, spec.cell, text))}
      keyboard={spec.keyboard}
      strong
      editable={!readOnly}
      accessibilityLabel={spec.label}
      testID={`track-${spec.cell}`}
    />
  );

  return (
    <View style={{ gap: 12 }} testID="track">
      <Row gap={8} wrap>
        {TRACK_INTENSITIES.map((intensity) => (
          <Chip
            key={intensity.key}
            label={intensity.label}
            selected={track?.intensity === intensity.key}
            disabled={readOnly}
            onPress={() =>
              props.onChange((current) =>
                setTrackIntensity(
                  current,
                  current.track?.intensity === intensity.key ? undefined : intensity.key,
                ),
              )
            }
            testID={`track-intensity-${intensity.key}`}
          />
        ))}
        {range ? (
          <View
            style={{
              paddingHorizontal: 12,
              minHeight: 32,
              justifyContent: 'center',
              borderRadius: theme.shape.radius.chip,
              backgroundColor: theme.colors.surfaceSunken,
            }}
            testID="track-range"
          >
            <Text variant="smallStrong" color="muted">
              {range.label}
            </Text>
          </View>
        ) : null}
      </Row>
      {bests.length > 0 ? (
        <Row gap={12} wrap>
          {bests.map((best) => (
            <View
              key={best.kind}
              style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}
              testID={`track-best-${best.kind}`}
            >
              <Icon name="trophy" size={16} color="accent" />
              <Text variant="smallStrong" color="accent">
                {`Bestwert: ${best.label} · ${best.value}`}
              </Text>
            </View>
          ))}
        </Row>
      ) : null}
      <Surface padding={14} testID="track-values">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {FIRST.map((spec) => (
            <Cell key={spec.cell} label={spec.label} basis={basis}>
              {field(spec)}
            </Cell>
          ))}
          <Cell
            label={rate ? `${rate.label} · berechnet` : 'Pace · berechnet'}
            basis={basis}
            accent
          >
            <View style={{ minHeight: 44, justifyContent: 'center' }} testID="track-rate">
              <Text
                variant="bodyStrong"
                color={rate ? 'accent' : 'muted'}
                style={{ fontVariant: ['tabular-nums'] }}
                testID="track-rate-value"
              >
                {rate ? `${rate.value} ${rate.unit}` : '–'}
              </Text>
              {average ? (
                <Text variant="small" color="muted" testID="track-rate-average">
                  {average}
                </Text>
              ) : null}
            </View>
          </Cell>
          {MORE.map((spec) => {
            const hint = spec.cell === 'stride' ? strideHint(workout) : undefined;
            return (
              <Cell
                key={spec.cell}
                label={hint ? `${spec.label} ≈ ${hint}` : spec.label}
                basis={basis}
              >
                {field(spec)}
              </Cell>
            );
          })}
          <Cell label="Ziel" basis={isPhone ? '100%' : '38%'} grow>
            <InlineField
              value={trackCellText(workout, 'goal')}
              onCommit={(text) => enter((current) => enterTrackCell(current, 'goal', text))}
              placeholder="Was hattest du vor?"
              maxLength={80}
              editable={!readOnly}
              accessibilityLabel="Ziel"
              testID="track-goal"
            />
          </Cell>
        </View>
      </Surface>
      <Surface padding={14} testID="track-splits">
        <Stack gap={10}>
          <Text variant="smallStrong" color="muted">
            KILOMETERZEITEN
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {[...splits, undefined].map((split, index) => {
              const label = split ? kmSplitLabel(split, index) : `${index + 1}. km`;
              if (!split && (readOnly || !canAddSplit(track))) return null;
              return (
                <Cell key={index} label={label} basis={isPhone ? '30%' : '13%'}>
                  <InlineField
                    value={split ? formatDuration(split.durationS) : ''}
                    onCommit={(text) => enter((current) => enterSplitTime(current, index, text))}
                    keyboard="decimal"
                    placeholder={split ? '' : '+ Zeit'}
                    strong
                    editable={!readOnly}
                    accessibilityLabel={`Zeit ${index + 1}. Kilometer`}
                    testID={`track-split-${index}`}
                  />
                </Cell>
              );
            })}
          </View>
          {marks.length > 0 ? (
            <Text variant="small" color="muted" testID="track-marks">
              {`Zwischenzeiten: ${marks.map((mark) => `${mark.label} ${mark.text}`).join(' · ')}`}
            </Text>
          ) : null}
        </Stack>
      </Surface>
    </View>
  );
}

function Cell(props: {
  label: string;
  basis: string;
  accent?: boolean;
  grow?: boolean;
  children: ReactNode;
}) {
  // Same widths in every row, so the columns stand under each other; only the Ziel fills its row.
  return (
    <View style={{ flexGrow: props.grow ? 1 : 0, flexBasis: props.basis, minWidth: 88, gap: 4 }}>
      <Text variant="small" color={props.accent ? 'accent' : 'muted'} numberOfLines={1}>
        {props.label}
      </Text>
      {props.children}
    </View>
  );
}
