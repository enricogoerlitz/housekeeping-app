import {
  addLap,
  lapLabels,
  LAPS_MAX,
  lapsSummary,
  readLaps,
  removeLap,
  trackPlaceText,
  type TrackPlace,
  type Workout,
} from '@housekeeping/core';
import {
  Button,
  IconButton,
  InlineField,
  Row,
  Stack,
  Surface,
  Text,
  type FieldClosing,
} from '@housekeeping/ui';
import { View } from 'react-native';

import type { TrainingChange } from './workout-exercises';

const LABEL_WIDTH = 92;
/** Wide enough for the numbers; on a desktop the row does not run across the page. */
const ROW_MAX_WIDTH = 440;
const REMOVE = 40;

/**
 * The Abschnitte of an interval run (spec 0232, REQ-006): Einlaufen, 400 m, Pause …, each with its
 * own distance and time as cells like the values above; „Abschnitt“ and „Pause“ add one more.
 */
export function TrackLaps(props: {
  workout: Workout;
  readOnly: boolean;
  /** Enters a typed cell or says why not. */
  enter: (place: TrackPlace, text: string, how?: FieldClosing) => void;
  onChange: TrainingChange;
}) {
  const { workout, readOnly } = props;
  const laps = readLaps(workout.track);
  const labels = lapLabels(laps, workout.sportKey);
  const summary = lapsSummary(laps);
  const full = laps.length >= LAPS_MAX;
  return (
    <Surface padding={14} testID="track-laps">
      <Stack gap={10} style={{ maxWidth: ROW_MAX_WIDTH }}>
        <Text variant="smallStrong" color="muted">
          ABSCHNITTE
        </Text>
        {laps.length > 0 ? (
          <Row gap={8}>
            <View style={{ width: LABEL_WIDTH }} />
            {['Strecke (m)', 'Zeit'].map((title) => (
              <Text key={title} variant="small" color="muted" style={{ flex: 1 }} numberOfLines={1}>
                {title}
              </Text>
            ))}
            {readOnly ? null : <View style={{ width: REMOVE }} />}
          </Row>
        ) : (
          <Text variant="small" color="muted" testID="track-laps-empty">
            Jeder Abschnitt hat seine Strecke und Zeit, z. B. 400 m in 1:45.
          </Text>
        )}
        {laps.map((lap, index) => {
          const label = labels[index] ?? '';
          const name = lap.kind === 'lap' ? `Abschnitt ${label}` : label;
          const cell = (which: 'distance' | 'time') => {
            const place: TrackPlace = { kind: 'lap', index, cell: which };
            return (
              <View style={{ flex: 1, minWidth: 0 }}>
                <InlineField
                  value={trackPlaceText(workout, place)}
                  onCommit={(text, how) => props.enter(place, text, how)}
                  keyboard="decimal"
                  strong
                  editable={!readOnly}
                  accessibilityLabel={`${which === 'distance' ? 'Strecke' : 'Zeit'} ${name}`}
                  testID={`track-lap-${index}-${which}`}
                />
              </View>
            );
          };
          return (
            <Row key={index} gap={8} align="center">
              <Text
                variant={lap.kind === 'lap' ? 'smallStrong' : 'small'}
                color={lap.kind === 'lap' ? 'text' : 'muted'}
                style={{ width: LABEL_WIDTH }}
                numberOfLines={1}
              >
                {label}
              </Text>
              {cell('distance')}
              {cell('time')}
              {readOnly ? null : (
                <IconButton
                  icon="x"
                  size={REMOVE}
                  label={`${name} entfernen`}
                  onPress={() => props.onChange((current) => removeLap(current, index))}
                  testID={`track-lap-${index}-remove`}
                />
              )}
            </Row>
          );
        })}
        {readOnly ? null : (
          <Row gap={8} wrap>
            {(['lap', 'rest'] as const).map((kind) => (
              <Button
                key={kind}
                label={kind === 'lap' ? 'Abschnitt' : 'Pause'}
                icon="plus"
                variant="secondary"
                size="sm"
                disabled={full}
                onPress={() => props.onChange((current) => addLap(current, kind))}
                testID={`track-lap-add-${kind}`}
              />
            ))}
          </Row>
        )}
        {summary ? (
          <Text variant="small" color="muted" testID="track-laps-summary">
            {summary}
          </Text>
        ) : null}
      </Stack>
    </Surface>
  );
}
