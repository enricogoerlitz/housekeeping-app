import { createExercise, useExercises, useWorkouts } from '@housekeeping/api';
import {
  bodyPartLabel,
  EXERCISE_LOG_TYPES,
  exerciseChoiceKey,
  exercisePickerAddLabel,
  exercisePickerChoices,
  exercisePickerView,
  recentExerciseChoices,
  type BodyPart,
  type ExerciseChoice,
  type ExerciseLogType,
  type WorkoutExercise,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  ChipBar,
  ChoiceChips,
  focusAfterChange,
  List,
  SearchOrCreate,
  Section,
  SelectRow,
  Sheet,
  Stack,
  Text,
  useBreakpoint,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import type { TextInput } from 'react-native';

import { discardFirst } from '@/features/shell/confirm-dialog';
import { useOnlineOnly } from '@/features/shell/offline';

import { exercisesHref } from './exercise-links';

/** Said in the sheet when a new exercise cannot go into the catalogue (AC-013). */
const OFFLINE_EXERCISE_HINT = 'Offline – die Übung kommt nur in dieses Training.';

/**
 * „Übung hinzufügen“ (spec 0148, REQ-009): every exercise at once — „Zuletzt“ first, then A–Z —
 * with Körperteil chips as filter and a search over names and aliases. Several are ticked and go
 * in together, in the order they were ticked, with „N hinzufügen“ in the head (AC-024, AC-025).
 * Without a hit „„xyz“ anlegen“ with the Erfassungsart ticks the new one (AC-026): online it also
 * goes into the catalogue, offline only into the training (spec 0132, Entscheidung 10). Spec 0154,
 * AC-016, AC-017: what the training has carries „im Training“; searching, the ticked ones stay in
 * sight under „Ausgewählt“.
 */
export function ExercisePicker(props: {
  visible: boolean;
  memberId: string | null;
  /** The exercises the training has already. */
  taken?: readonly WorkoutExercise[];
  onClose: () => void;
  onPick: (choices: ExerciseChoice[]) => void;
}) {
  const exercises = useExercises();
  const workouts = useWorkouts();
  const online = useOnlineOnly();
  const router = useRouter();
  const { isPhone } = useBreakpoint();
  const [query, setQuery] = useState('');
  const [bodyPart, setBodyPart] = useState<BodyPart>();
  // Keys in the order they were ticked: the order they go in (AC-025).
  const [selected, setSelected] = useState<readonly string[]>([]);
  // Created offline in this sheet: only for the training, not in the catalogue.
  const [added, setAdded] = useState<readonly ExerciseChoice[]>([]);
  const [creating, setCreating] = useState<string>();
  const [logType, setLogType] = useState<ExerciseLogType>('weight_reps');
  const [error, setError] = useState<string>();
  const search = useRef<ComponentRef<typeof TextInput>>(null);

  // Every opening starts empty.
  const [openedFor, setOpenedFor] = useState(props.visible);
  if (openedFor !== props.visible) {
    setOpenedFor(props.visible);
    if (props.visible) {
      setQuery('');
      setBodyPart(undefined);
      setSelected([]);
      setAdded([]);
      setCreating(undefined);
      setError(undefined);
    }
  }

  const recent = useMemo(
    () => recentExerciseChoices(workouts, props.memberId),
    [workouts, props.memberId],
  );
  const taken = props.taken;
  const view = useMemo(
    () => exercisePickerView({ exercises, recent, added, query, bodyPart, taken, selected }),
    [exercises, recent, added, query, bodyPart, taken, selected],
  );
  const chosen = exercisePickerChoices(selected, { exercises, recent, added });
  const typing = query.trim() !== '';

  const tick = (key: string) =>
    setSelected((current) => (current.includes(key) ? current : [...current, key]));
  const toggle = (key: string) =>
    setSelected((current) =>
      current.includes(key) ? current.filter((other) => other !== key) : [...current, key],
    );

  const create = () => {
    if (!creating) return;
    if (online.disabled) {
      const choice: ExerciseChoice = { exerciseId: null, name: creating, logType };
      setAdded((current) => [...current, choice]);
      tick(exerciseChoiceKey(choice));
      setCreating(undefined);
      return;
    }
    try {
      tick(createExercise({ name: creating, logType, bodyParts: [], aliases: [] }));
      setCreating(undefined);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Die Übung ließ sich nicht anlegen.');
    }
  };

  return (
    <Sheet
      visible={props.visible}
      onClose={
        creating
          ? // Spec 0200, REQ-002 (SC11-02): back at the search, with its cursor and keyboard.
            () =>
              focusAfterChange(
                () => setCreating(undefined),
                () => search.current,
              )
          : // Spec 0200, REQ-003 (SH11-17): ticked exercises are not lost without asking.
            () => discardFirst(selected.length > 0, props.onClose, 'exercise-picker-discard')
      }
      title={creating ? `„${creating}“ anlegen` : 'Übung hinzufügen'}
      size="l"
      step={creating ? 1 : 0}
      testID="exercise-picker"
      header={
        creating ? undefined : (
          <Stack gap={12}>
            <SearchOrCreate
              query={query}
              onQueryChange={setQuery}
              label="Übung suchen"
              placeholder="z. B. Bankdrücken"
              clearLabel="Suche leeren"
              hits={[]}
              onSelect={() => undefined}
              createOptions={view.create ? [{ key: 'new', label: `„${view.create}“ anlegen` }] : []}
              onCreate={() => {
                setError(undefined);
                setCreating(view.create);
              }}
              brake={
                view.similar
                  ? {
                      question: `Meinst du ${view.similar.choice.name}?`,
                      acceptLabel: 'Ja',
                      createAnywayLabel: 'Trotzdem neu',
                      onAccept: () => {
                        if (view.similar) tick(view.similar.key);
                      },
                    }
                  : undefined
              }
              autoFocus
              inputRef={search}
              testID="exercise-picker-search"
            />
            {view.bodyParts.length > 0 ? (
              <ChipBar
                testID="exercise-picker-filter"
                chips={[undefined, ...view.bodyParts].map((part) => (
                  <Chip
                    key={part ?? 'all'}
                    label={part ? bodyPartLabel(part) : 'Alle'}
                    selected={part === bodyPart}
                    onPress={() => setBodyPart(part)}
                    testID={`exercise-picker-filter-${part ?? 'all'}`}
                  />
                ))}
              />
            ) : null}
          </Stack>
        )
      }
      actions={
        creating
          ? {
              primary: {
                label: 'Anlegen',
                icon: 'plus',
                onPress: create,
                testID: 'exercise-picker-create',
              },
            }
          : {
              primary: {
                label: exercisePickerAddLabel(chosen.length),
                icon: 'plus',
                disabled: chosen.length === 0,
                onPress: () => props.onPick(chosen),
                testID: 'exercise-picker-add',
              },
            }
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
          {view.sections.map((section) => (
            <Section
              key={section.key}
              title={section.key === 'hits' ? undefined : section.label}
              testID={`exercise-picker-${section.key}`}
            >
              <List>
                {section.rows.map((row) => (
                  <SelectRow
                    key={row.key}
                    title={row.choice.name}
                    subtitle={
                      (row.taken ? ['im Training', row.detail] : [row.detail])
                        .filter(Boolean)
                        .join(' · ') || undefined
                    }
                    selected={selected.includes(row.key)}
                    onToggle={() => toggle(row.key)}
                    testID={`exercise-picker-${section.key}-${row.key}`}
                  />
                ))}
              </List>
            </Section>
          ))}
          {view.sections.length === 0 && !view.create ? (
            <Text variant="small" color="muted" testID="exercise-picker-empty">
              {typing
                ? 'Keine Übung gefunden.'
                : 'Noch keine Übungen. Tipp einen Namen, um eine anzulegen.'}
            </Text>
          ) : null}
          {/* Spec 0152, REQ-003 (AC-009): the way to „Übungen“, on phones one of two. */}
          <Button
            label="Übungen verwalten"
            icon="chevron-right"
            variant="link"
            size="sm"
            onPress={() => {
              props.onClose();
              router.push(exercisesHref(isPhone));
            }}
            testID="exercise-picker-manage"
          />
        </Stack>
      )}
    </Sheet>
  );
}
