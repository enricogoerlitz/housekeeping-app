import { startTraining, useRunningWorkout, useSportTypes, useWorkouts } from '@housekeeping/api';
import { recentSportKeys, SPORT_TYPES, sportTypeOf, WORKOUT_NAME_MAX } from '@housekeeping/core';
import { Button, Chip, GroupLabel, Row, Sheet, Stack, Text, TextField } from '@housekeeping/ui';
import { useRouter, type Href } from 'expo-router';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

import { sportIcon } from './sport-labels';
import { useWorkoutSheet } from './workout-sheet';

// „Training starten“ (spec 0132, REQ-001): ⊕, the button top right on wider screens and the quick
// starts open it. With a running training of mine it leads straight into the Trainingsmodus: at
// most one per person (Entscheidung 2).

/** The Trainingsmodus: a page without the tab bar, like the timer (Entscheidung 20). */
export const TRAINING_PATH = '/sport/training';

export function trainingHref(id: string): Href {
  return `${TRAINING_PATH}?id=${id}` as Href;
}

/** „Fertig um 18:52“ (REQ-011): „Fertig“ of the training, with its minutes when known. */
export function finishHref(id: string, minutes: number | undefined): Href {
  const duration = minutes === undefined ? '' : `&dauer=${minutes}`;
  return `${TRAINING_PATH}?id=${id}&fertig=1${duration}` as Href;
}

export function workoutHref(id: string): Href {
  return `/sport/trainings/${id}` as Href;
}

const StartContext = createContext<{ open: (sportKey?: string) => void }>({
  open: () => undefined,
});

export function useTrainingStart(): { open: (sportKey?: string) => void } {
  return useContext(StartContext);
}

export function TrainingStartProvider(props: { children: ReactNode }) {
  const router = useRouter();
  const runningId = useRunningWorkout()?.id;
  const [shown, setShown] = useState<{ sportKey?: string; opening: number }>();
  const [visible, setVisible] = useState(false);
  const value = useMemo(
    () => ({
      open: (sportKey?: string) => {
        if (runningId) {
          router.push(trainingHref(runningId));
          return;
        }
        setShown((before) => ({ sportKey, opening: (before?.opening ?? 0) + 1 }));
        setVisible(true);
      },
    }),
    [router, runningId],
  );
  return (
    <StartContext.Provider value={value}>
      {props.children}
      {shown ? (
        <StartSheet
          key={shown.opening}
          visible={visible}
          sportKey={shown.sportKey}
          onClose={() => setVisible(false)}
          onStarted={(id) => {
            setVisible(false);
            router.push(trainingHref(id));
          }}
        />
      ) : null}
    </StartContext.Provider>
  );
}

function StartSheet(props: {
  visible: boolean;
  sportKey?: string;
  onClose: () => void;
  onStarted: (id: string) => void;
}) {
  const workouts = useWorkouts();
  const sportTypes = useSportTypes();
  const workoutSheet = useWorkoutSheet();
  const [sportKey, setSportKey] = useState(props.sportKey);
  const [name, setName] = useState('');
  const [error, setError] = useState<string>();
  const sportKeys = useMemo(() => recentSportKeys(workouts, SPORT_TYPES.length), [workouts]);

  const start = () => {
    if (!sportKey) return;
    try {
      const started = startTraining({ sportKey, name: name.trim() === '' ? null : name.trim() });
      props.onStarted(started.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Das Training ließ sich nicht starten.');
    }
  };

  return (
    <Sheet
      visible={props.visible}
      onClose={props.onClose}
      title="Training starten"
      size="l"
      testID="training-start-sheet"
      actions={{
        primary: {
          label: 'Starten',
          icon: 'play',
          onPress: start,
          disabled: sportKey === undefined,
          hint: sportKey === undefined ? 'Wähl eine Sportart' : undefined,
          testID: 'training-start',
        },
      }}
    >
      <Stack gap={20}>
        <Stack gap={8}>
          <GroupLabel>Sportart</GroupLabel>
          <Row wrap gap={8}>
            {sportKeys.map((key) => {
              const sport = sportTypeOf(key, sportTypes);
              return (
                <Chip
                  key={key}
                  label={sport.name}
                  icon={sportIcon(sport.icon)}
                  selected={sportKey === key}
                  onPress={() => setSportKey(key)}
                  testID={`training-start-sport-${key}`}
                />
              );
            })}
          </Row>
        </Stack>
        <TextField
          label="Name (optional)"
          placeholder="z. B. Oberkörper"
          value={name}
          onChangeText={setName}
          maxLength={WORKOUT_NAME_MAX}
          testID="training-start-name"
        />
        {error ? (
          <Text variant="small" color="warn" testID="training-start-error">
            {error}
          </Text>
        ) : null}
        <Stack gap={6}>
          <Button
            label="Nachträglich eintragen"
            icon="pencil"
            variant="secondary"
            onPress={() => {
              props.onClose();
              workoutSheet.open({ sportKey });
            }}
            testID="training-start-later"
          />
          <Text variant="small" color="muted">
            Für ein Training, das schon vorbei ist – auch für jemand anderen.
          </Text>
        </Stack>
      </Stack>
    </Sheet>
  );
}
