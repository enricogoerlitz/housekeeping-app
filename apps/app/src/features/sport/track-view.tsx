import { useWeightEntries, useWorkouts } from '@housekeeping/api';
import {
  formatDuration,
  formatKm,
  intensityLabel,
  newTrackBests,
  recentAverageRate,
  splitText,
  trackDetails,
  workoutRate,
  type Workout,
} from '@housekeeping/core';
import { Button, Icon, Row, Stack, Surface, Text, useTheme } from '@housekeeping/ui';
import { View } from 'react-native';

/**
 * The Strecke on the page of a training (spec 0139, REQ-009; design phone-lauf.png): „Distanz“ and
 * „Zeit“ as tiles, the accent card „Pace · berechnet“ (or „Tempo“) with km/h and „Ø letzte 4“, the
 * further values with what is computed or estimated, and the Teilstrecken. Without a Strecke:
 * „Noch keine Strecke“ with „Bearbeiten“ (AC-033).
 */
export function TrackView(props: { workout: Workout; onEdit?: () => void }) {
  const { workout } = props;
  const theme = useTheme();
  const workouts = useWorkouts();
  const entries = useWeightEntries();
  const track = workout.track;
  const distanceM = track?.distanceM;

  if (!distanceM) {
    return (
      <Surface testID="track-empty">
        <Row justify="space-between" gap={12} wrap>
          <Stack gap={2} style={{ flexShrink: 1 }}>
            <Text variant="bodyStrong">Noch keine Strecke</Text>
            <Text variant="small" color="muted">
              Trag Distanz und Zeit ein – oder leg Screenshots in die Mitschrift.
            </Text>
          </Stack>
          {props.onEdit ? (
            <Button
              label="Bearbeiten"
              icon="pencil"
              variant="secondary"
              size="sm"
              onPress={props.onEdit}
              testID="track-empty-edit"
            />
          ) : null}
        </Row>
      </Surface>
    );
  }

  const rate = workoutRate(workout);
  const average = recentAverageRate(workouts, workout);
  const details = trackDetails(workout, entries);
  const bests = newTrackBests(workouts, workout);
  const intensity = intensityLabel(track.intensity);
  const splits = track.splits ?? [];

  return (
    <View style={{ gap: 12 }} testID="track">
      {intensity || bests.length > 0 ? (
        <Row gap={8} wrap>
          {intensity ? (
            <View
              style={{
                paddingHorizontal: 12,
                minHeight: 30,
                justifyContent: 'center',
                borderRadius: theme.shape.radius.chip,
                backgroundColor: theme.colors.accent,
              }}
            >
              <Text variant="smallStrong" color="onAccent" testID="track-intensity">
                {intensity}
              </Text>
            </View>
          ) : null}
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
      <Row gap={12} align="stretch">
        <Tile
          label="Distanz"
          value={formatKm(distanceM).replace(' km', '')}
          unit="km"
          testID="track-distance"
        />
        <Tile
          label="Zeit"
          value={workout.durationS ? formatDuration(workout.durationS) : '–'}
          testID="track-time"
        />
      </Row>
      {rate ? (
        <View
          testID="track-rate"
          style={{
            padding: 16,
            borderRadius: theme.shape.radius.card,
            borderWidth: 1,
            borderColor: theme.colors.accent,
            backgroundColor: theme.colors.accentSoft,
          }}
        >
          <Row justify="space-between" align="flex-end" gap={12} wrap>
            <Stack gap={2}>
              <Text variant="smallStrong" color="accent">
                {`${rate.label.toUpperCase()} · BERECHNET`}
              </Text>
              <Row gap={4} align="baseline">
                <Text
                  variant="display"
                  color="accent"
                  style={{ fontVariant: ['tabular-nums'] }}
                  testID="track-rate-value"
                >
                  {rate.value}
                </Text>
                <Text variant="bodyStrong" color="accent">
                  {rate.unit}
                </Text>
              </Row>
            </Stack>
            <Stack gap={2} style={{ alignItems: 'flex-end' }}>
              {rate.secondary ? (
                <Text variant="small" color="accent" testID="track-rate-secondary">
                  {rate.secondary}
                </Text>
              ) : null}
              {average ? (
                <Text variant="small" color="accent" testID="track-rate-average">
                  {average}
                </Text>
              ) : null}
            </Stack>
          </Row>
        </View>
      ) : null}
      {details.length > 0 ? (
        <Surface testID="track-details">
          <Stack gap={10}>
            <Text variant="smallStrong" color="muted">
              WEITERE WERTE
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 }}>
              {details.map((detail) => (
                <View
                  key={detail.key}
                  style={{ width: '33%', minWidth: 96 }}
                  testID={`track-${detail.key}`}
                >
                  <Text variant="small" color="muted">
                    {detail.label}
                  </Text>
                  <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
                    {detail.value}
                  </Text>
                  {detail.note ? (
                    <Text variant="small" color="accent">
                      {detail.note}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          </Stack>
        </Surface>
      ) : null}
      {splits.length > 0 ? (
        <Surface testID="track-splits">
          <Stack gap={6}>
            <Text variant="smallStrong" color="muted">
              TEILSTRECKEN
            </Text>
            {splits.map((split, index) => (
              <Text
                key={index}
                style={{ fontVariant: ['tabular-nums'] }}
                testID={`track-split-${index}`}
              >
                {splitText(split, index)}
              </Text>
            ))}
          </Stack>
        </Surface>
      ) : null}
    </View>
  );
}

function Tile(props: { label: string; value: string; unit?: string; testID: string }) {
  return (
    <Surface style={{ flex: 1 }} testID={props.testID}>
      <Text variant="smallStrong" color="muted">
        {props.label.toUpperCase()}
      </Text>
      <Row gap={4} align="baseline">
        <Text variant="display" style={{ fontVariant: ['tabular-nums'] }}>
          {props.value}
        </Text>
        {props.unit ? (
          <Text variant="bodyStrong" color="muted">
            {props.unit}
          </Text>
        ) : null}
      </Row>
    </Surface>
  );
}
