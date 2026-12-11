import { createExercise, useExercises, useWorkouts } from '@housekeeping/api';
import {
  bodyPartLabel,
  EXERCISE_LOG_TYPES,
  exerciseLogTypeLabel,
  recentExerciseChoices,
  searchCatalog,
  WORKOUT_EXERCISE_NAME_MAX,
  type ExerciseChoice,
  type ExerciseLogType,
} from '@housekeeping/core';
import { ChoiceChips, SearchOrCreate, Sheet, Stack, Text } from '@housekeeping/ui';
import { useMemo, useState } from 'react';

import { useOnlineOnly } from '@/features/shell/offline';

/** Said in the sheet when a new exercise cannot go into the catalogue (AC-013). */
export const OFFLINE_EXERCISE_HINT = 'Offline – die Übung kommt nur in dieses Training.';

/**
 * „Übung hinzufügen“ (spec 0132, REQ-003): search over names and aliases of the catalogue (before
 * typing: my exercises of the last trainings); without a hit „+ „Landmine Press“ anlegen“ with the
 * Erfassungsart. Online the new exercise also goes into the catalogue, offline only into the
 * training (Entscheidung 10).
 */
export function ExercisePicker(props: {
  visible: boolean;
  memberId: string | null;
  onClose: () => void;
  onPick: (choice: ExerciseChoice) => void;
}) {
  const exercises = useExercises();
  const workouts = useWorkouts();
  const online = useOnlineOnly();
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState<string>();
  const [logType, setLogType] = useState<ExerciseLogType>('weight_reps');
  const [error, setError] = useState<string>();
  const result = useMemo(() => searchCatalog(query, exercises), [query, exercises]);
  const recent = useMemo(
    () => recentExerciseChoices(workouts, props.memberId),
    [workouts, props.memberId],
  );
  const name = query.trim().slice(0, WORKOUT_EXERCISE_NAME_MAX);
  const typing = name !== '';

  const hits = typing
    ? result.matches.map(({ item, matchedSynonym }) => ({
        key: item.id,
        title: item.name,
        detail: matchedSynonym
          ? `auch: ${matchedSynonym}`
          : item.bodyParts.map(bodyPartLabel).join(', ') || exerciseLogTypeLabel(item.logType),
      }))
    : recent.map((choice, index) => ({
        key: `recent-${index}`,
        title: choice.name,
        detail: 'Zuletzt',
      }));

  const pick = (key: string) => {
    if (key.startsWith('recent-')) {
      const choice = recent[Number(key.slice('recent-'.length))];
      if (choice) props.onPick(choice);
      return;
    }
    const exercise = exercises.find((item) => item.id === key);
    if (exercise) {
      props.onPick({ exerciseId: exercise.id, name: exercise.name, logType: exercise.logType });
    }
  };

  const create = () => {
    if (!creating) return;
    if (online.disabled) {
      props.onPick({ exerciseId: null, name: creating, logType });
      return;
    }
    try {
      const id = createExercise({ name: creating, logType, bodyParts: [], aliases: [] });
      props.onPick({ exerciseId: id, name: creating, logType });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Die Übung ließ sich nicht anlegen.');
    }
  };

  return (
    <Sheet
      visible={props.visible}
      onClose={creating ? () => setCreating(undefined) : props.onClose}
      title={creating ? `„${creating}“ anlegen` : 'Übung hinzufügen'}
      size="l"
      step={creating ? 1 : 0}
      testID="exercise-picker"
      actions={
        creating
          ? {
              primary: {
                label: 'Hinzufügen',
                icon: 'plus',
                onPress: create,
                testID: 'exercise-picker-create',
              },
            }
          : undefined
      }
    >
      {creating ? (
        <Stack gap={16}>
          {online.disabled ? (
            <Text variant="small" color="warn" testID="exercise-picker-offline">
              {OFFLINE_EXERCISE_HINT}
            </Text>
          ) : null}
          <Stack gap={8}>
            <Text variant="smallStrong">Erfassungsart</Text>
            <ChoiceChips
              label="Erfassungsart"
              options={EXERCISE_LOG_TYPES.map((type) => ({ value: type.key, label: type.label }))}
              value={logType}
              onChange={setLogType}
              testID="exercise-picker-log-type"
            />
          </Stack>
          {error ? (
            <Text variant="small" color="warn" testID="exercise-picker-error">
              {error}
            </Text>
          ) : null}
        </Stack>
      ) : (
        <Stack gap={12}>
          {online.disabled ? (
            <Text variant="small" color="muted" testID="exercise-picker-offline-note">
              {OFFLINE_EXERCISE_HINT}
            </Text>
          ) : null}
          <SearchOrCreate
            query={query}
            onQueryChange={setQuery}
            label="Übung suchen"
            placeholder="z. B. Bankdrücken"
            clearLabel="Suche leeren"
            hits={hits}
            onSelect={pick}
            createOptions={
              typing && result.canCreate ? [{ key: 'new', label: `„${name}“ anlegen` }] : []
            }
            onCreate={() => {
              setError(undefined);
              setCreating(name);
            }}
            brake={
              result.similar
                ? {
                    question: `Meinst du ${result.similar.name}?`,
                    acceptLabel: 'Ja',
                    createAnywayLabel: 'Trotzdem neu',
                    onAccept: () => {
                      if (result.similar) pick(result.similar.id);
                    },
                  }
                : undefined
            }
            autoFocus
            testID="exercise-picker-search"
          />
          {!typing && recent.length === 0 ? (
            <Text variant="small" color="muted" testID="exercise-picker-empty">
              Tipp den Namen einer Übung, z. B. „bank“.
            </Text>
          ) : null}
        </Stack>
      )}
    </Sheet>
  );
}
