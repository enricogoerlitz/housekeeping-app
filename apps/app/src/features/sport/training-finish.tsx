import { useSportTypes, useWorkouts } from '@housekeeping/api';
import {
  bestSetId,
  durationMinutesError,
  elapsedS,
  exerciseLogType,
  finishWorkout,
  formatDuration,
  trackFormErrors,
  trackFormOf,
  trackFromForm,
  usesTrack,
  formatVolume,
  setsSummary,
  usesExercises,
  WORKOUT_NOTE_MAX,
  workoutTitle,
  workoutTotals,
  type Workout,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  Icon,
  IconButton,
  List,
  ListRow,
  Row,
  Stack,
  Surface,
  Text,
  TextField,
} from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { TrackFields } from './track-fields';
import type { TrainingChange } from './workout-exercises';

/** Quick choices of the duration in minutes, as in „Training eintragen“ (spec 0111). */
const QUICK_MINUTES = [30, 45, 60, 90] as const;

/**
 * „Fertig“ (spec 0132, REQ-010; design phone-fertig.png): „Oberkörper · fertig“ with Dauer, Sätze
 * and Volumen, each exercise's summary with the Bestwert mark, then „Dauer in Minuten“ and „Notiz“.
 * Sportarten without exercises get only duration and note (AC-039). „Speichern“ finishes the
 * training; „‹“ goes back into it.
 */
export function TrainingFinish(props: {
  workout: Workout;
  /** Proposed minutes: the time since the start, or up to the last set (REQ-011). */
  minutes: number | undefined;
  onBack: () => void;
  onChange: TrainingChange;
  onSaved: () => void;
}) {
  const { workout } = props;
  const sportTypes = useSportTypes();
  const workouts = useWorkouts();
  const [minutes, setMinutes] = useState(props.minutes === undefined ? '' : String(props.minutes));
  const [note, setNote] = useState(workout.note ?? '');
  // Spec 0139, REQ-003: a Strecke takes distance and time („28:30“) instead of minutes.
  const track = usesTrack(workout, sportTypes);
  const [form, setForm] = useState(() =>
    trackFormOf(workout, proposedTime(workout, props.minutes)),
  );
  const trackErrors = trackFormErrors(form);
  const error = track ? Object.values(trackErrors).find(Boolean) : durationMinutesError(minutes);
  const exercises = usesExercises(workout, sportTypes);
  const totals = workoutTotals(workout);
  const title = workoutTitle(workout, sportTypes);

  const save = () => {
    if (error !== undefined) return;
    const text = note.trim() === '' ? null : note.trim();
    if (track) {
      const values = trackFromForm(form, workout.track);
      if (values.durationS === undefined) return;
      const durationS = values.durationS;
      props.onChange((current) =>
        finishWorkout(current, { durationS, note: text, track: values.track }),
      );
    } else {
      props.onChange((current) =>
        finishWorkout(current, { durationS: Number(minutes.trim()) * 60, note: text }),
      );
    }
    props.onSaved();
  };

  return (
    <Stack gap={20} style={{ flex: 1 }}>
      <Row justify="space-between" gap={8} style={{ minHeight: 44 }}>
        <IconButton
          icon="chevron-left"
          label="Zurück zum Training"
          variant="soft"
          onPress={props.onBack}
          testID="training-finish-back"
        />
        <Text
          variant="bodyStrong"
          numberOfLines={1}
          style={{ flex: 1, textAlign: 'center' }}
          testID="training-finish-title"
        >
          {`${title} · fertig`}
        </Text>
        <Button
          label="Speichern"
          size="sm"
          onPress={save}
          disabled={error !== undefined}
          hint={error}
          testID="training-finish-save"
        />
      </Row>

      {exercises ? (
        <Surface>
          <Row justify="space-between" align="flex-start" gap={12}>
            <Stat label="Dauer" value={error ? '–' : `${minutes.trim()} min`} testID="stat-time" />
            <Stat
              label="Sätze"
              value={`${totals.doneSets} / ${totals.totalSets}`}
              testID="stat-sets"
            />
            <Stat label="Volumen" value={formatVolume(totals.volumeKg)} testID="stat-volume" />
          </Row>
        </Surface>
      ) : null}

      {exercises && workout.exercises.length > 0 ? (
        <List testID="training-finish-exercises">
          {workout.exercises.map((exercise) => {
            const done = exercise.sets.filter((set) => set.doneAt);
            const best = bestSetId(workouts, workout, exercise) !== undefined;
            return (
              <ListRow
                key={exercise.id}
                title={exercise.name}
                subtitle={
                  done.length > 0
                    ? setsSummary(done, exerciseLogType(exercise))
                    : 'Kein Satz abgehakt'
                }
                leading={<Icon name={best ? 'trophy' : 'check'} size={20} color="accent" />}
                trailing={
                  best ? (
                    <Text variant="smallStrong" color="accent">
                      Bestwert
                    </Text>
                  ) : undefined
                }
                testID={`finish-exercise-${exercise.id}`}
              />
            );
          })}
        </List>
      ) : null}

      {track ? (
        <TrackFields
          form={form}
          errors={trackErrors}
          sportKey={workout.sportKey}
          onChange={setForm}
          testID="training-finish-track"
        />
      ) : (
        <Stack gap={8}>
          <TextField
            label="Dauer in Minuten"
            placeholder="z. B. 45"
            value={minutes}
            onChangeText={(value) => setMinutes(value.replace(/[^\d]/g, ''))}
            keyboardType="number-pad"
            maxLength={4}
            error={minutes !== '' ? error : undefined}
            testID="training-finish-minutes"
          />
          <Row wrap gap={8}>
            {QUICK_MINUTES.map((quick) => (
              <Chip
                key={quick}
                label={`${quick} min`}
                selected={minutes === String(quick)}
                onPress={() => setMinutes(String(quick))}
                testID={`training-finish-minutes-${quick}`}
              />
            ))}
          </Row>
        </Stack>
      )}
      <TextField
        label="Notiz (optional)"
        placeholder="z. B. Schulter ok"
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={WORKOUT_NOTE_MAX}
        testID="training-finish-note"
      />
    </Stack>
  );
}

/**
 * AC-014: the time since the start as „28:30“; a proposal of other minutes (the forgotten training,
 * „Fertig um 18:52“) wins.
 */
function proposedTime(workout: Workout, minutes: number | undefined): string {
  const elapsed = elapsedS(workout, Date.now());
  if (minutes === undefined) return elapsed >= 60 ? formatDuration(elapsed) : '';
  return formatDuration(Math.abs(minutes * 60 - elapsed) < 60 ? elapsed : minutes * 60);
}

function Stat(props: { label: string; value: string; testID: string }) {
  return (
    <View style={{ flex: 1 }} testID={props.testID}>
      <Text variant="small" color="muted">
        {props.label.toUpperCase()}
      </Text>
      <Text variant="title" style={{ fontVariant: ['tabular-nums'] }}>
        {props.value}
      </Text>
    </View>
  );
}
