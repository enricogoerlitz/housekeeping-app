import {
  startPlannedTraining,
  startTraining,
  useCurrentMemberId,
  useSportTypes,
  useToday,
  useWorkouts,
} from '@housekeeping/api';
import {
  recentSportKeys,
  startableWorkouts,
  SPORT_TYPES,
  sportTypeOf,
  startSportKeys,
  WORKOUT_NAME_MAX,
  workoutDayLabel,
  workoutTitle,
  type ISODate,
  type WorkoutLinkFields,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  GroupLabel,
  List,
  ListRow,
  Row,
  Sheet,
  Stack,
  Text,
  TextField,
  toast,
} from '@housekeeping/ui';
import { useRouter, type Href } from 'expo-router';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import { sportIcon } from './sport-labels';
import {
  TemplateChips,
  useSourceName,
  useTemplateChoice,
  type PlanSource,
} from './template-choice';
import { useWorkoutSheet } from './workout-sheet';

// „Training starten“ (spec 0132, REQ-001; spec 0148, REQ-011): ⊕, the button top right on wider
// screens and the quick starts open it; „Starten“ creates today's training and opens its page.
// Nothing runs (spec 0148). Redesigned in spec 0150.

/** The page of one training (spec 0148, REQ-004): today's, planned and past ones alike. */
export function workoutHref(id: string): Href {
  return `/sport/trainings/${id}` as Href;
}

/** Spec 0148, REQ-008: „Im Studio“, the same page dark on the whole screen. */
export function studioHref(id: string): Href {
  return `/sport/studio?id=${id}` as Href;
}

/**
 * Spec 0136, REQ-007: „Mein Training starten“ at a Termin starts with its link, the Sportarten of
 * its activity first, and says which Termin („Für „McFit · 18:00““).
 */
export interface StartAtEntry {
  link: WorkoutLinkFields;
  /** The Termin's day: „Nachträglich eintragen“ keeps the link only on it. */
  date: ISODate;
  sportKeys: readonly string[];
  label: string;
}

type OpenStart = (sportKey?: string, atEntry?: StartAtEntry) => void;

/**
 * Spec 0140, REQ-003; spec 0148: takes up my planned training today and opens its page.
 */
export function useStartPlanned(): (id: string) => void {
  const router = useRouter();
  return useCallback(
    (id: string) => {
      try {
        const started = startPlannedTraining(id);
        if (started) router.push(workoutHref(started.id));
      } catch (caught) {
        toast.show({
          message:
            caught instanceof Error && caught.name === 'Error'
              ? caught.message
              : 'Das Training ließ sich nicht starten.',
        });
      }
    },
    [router],
  );
}

const StartContext = createContext<{ open: OpenStart }>({
  open: () => undefined,
});

export function useTrainingStart(): { open: OpenStart } {
  return useContext(StartContext);
}

export function TrainingStartProvider(props: { children: ReactNode }) {
  const router = useRouter();
  const [shown, setShown] = useState<{
    sportKey?: string;
    atEntry?: StartAtEntry;
    opening: number;
  }>();
  const [visible, setVisible] = useState(false);
  const value = useMemo(
    () => ({
      open: (sportKey?: string, atEntry?: StartAtEntry) => {
        setShown((before) => ({ sportKey, atEntry, opening: (before?.opening ?? 0) + 1 }));
        setVisible(true);
      },
    }),
    [],
  );
  return (
    <StartContext.Provider value={value}>
      {props.children}
      {shown ? (
        <StartSheet
          key={shown.opening}
          visible={visible}
          sportKey={shown.sportKey}
          atEntry={shown.atEntry}
          onClose={() => setVisible(false)}
          onStarted={(id) => {
            setVisible(false);
            router.push(workoutHref(id));
          }}
        />
      ) : null}
    </StartContext.Provider>
  );
}

function StartSheet(props: {
  visible: boolean;
  sportKey?: string;
  atEntry?: StartAtEntry;
  onClose: () => void;
  onStarted: (id: string) => void;
}) {
  const workouts = useWorkouts();
  const sportTypes = useSportTypes();
  const workoutSheet = useWorkoutSheet();
  const me = useCurrentMemberId();
  const today = useToday();
  const startPlanned = useStartPlanned();
  // Spec 0140, Entscheidung 12: my plans of today or earlier stand on top.
  const plans = props.atEntry ? [] : startableWorkouts(workouts, me, today);
  const [sportKey, setSportKey] = useState(props.sportKey);
  const [name, setName] = useState('');
  const [error, setError] = useState<string>();
  const { atEntry } = props;
  // Spec 0142, REQ-006: „Wie letztes Mal“ or a Vorlage of the sport; its name fills the field.
  const [source, setSource] = useState<PlanSource>();
  const choice = useTemplateChoice({ sportKey, memberId: me, link: atEntry?.link });
  const sourceName = useSourceName(name, setName);
  const chooseSource = (next: PlanSource | undefined) => {
    setSource(next);
    sourceName.follow(choice.resolve(next)?.name ?? null);
  };
  const sportKeys = useMemo(() => {
    const recent = recentSportKeys(workouts, SPORT_TYPES.length);
    return atEntry ? startSportKeys(atEntry.sportKeys, recent) : recent;
  }, [workouts, atEntry]);

  const start = () => {
    if (!sportKey) return;
    try {
      const started = startTraining({
        sportKey,
        name: name.trim() === '' ? null : name.trim(),
        link: atEntry?.link,
        // REQ-005: with the sets of the Vorlage or of „Wie letztes Mal“ (open).
        exercises: choice.resolve(source)?.exercises,
      });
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
        {atEntry ? (
          <Text color="muted" testID="training-start-for">
            {atEntry.label}
          </Text>
        ) : null}
        {plans.length > 0 ? (
          <Stack gap={8}>
            <GroupLabel>Geplant</GroupLabel>
            <List testID="training-start-plans">
              {plans.map((plan) => (
                <ListRow
                  key={plan.id}
                  title={workoutTitle(plan, sportTypes)}
                  subtitle={workoutDayLabel(plan, today)}
                  trailing={
                    <Button
                      label="Starten"
                      icon="play"
                      size="sm"
                      onPress={() => {
                        props.onClose();
                        startPlanned(plan.id);
                      }}
                      testID={`training-start-plan-${plan.id}`}
                    />
                  }
                  testID={`training-start-planned-${plan.id}`}
                />
              ))}
            </List>
          </Stack>
        ) : null}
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
                  onPress={() => {
                    if (key === sportKey) return;
                    setSportKey(key);
                    chooseSource(undefined);
                  }}
                  testID={`training-start-sport-${key}`}
                />
              );
            })}
          </Row>
        </Stack>
        <TemplateChips
          choice={choice}
          value={source}
          onChange={chooseSource}
          testIDPrefix="training-start"
        />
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
              workoutSheet.open({ sportKey, date: atEntry?.date, link: atEntry?.link });
            }}
            testID="training-start-later"
          />
          <Text variant="small" color="muted">
            Für ein Training, das schon vorbei ist – auch für jemand anderen.
          </Text>
        </Stack>
        <Stack gap={6}>
          <Button
            label="Für später planen"
            icon="calendar-plus"
            variant="secondary"
            onPress={() => {
              props.onClose();
              // At today's Termin the plan keeps its day and link (REQ-002).
              workoutSheet.open({
                sportKey,
                plan: true,
                date: atEntry?.date,
                link: atEntry?.link,
                // Spec 0142, AC-022: the choice and the name go along.
                source,
                name: name.trim() === '' ? undefined : name.trim(),
              });
            }}
            testID="training-start-plan"
          />
          <Text variant="small" color="muted">
            Mit Übungen und Sätzen, zum Abhaken am Tag.
          </Text>
        </Stack>
      </Stack>
    </Sheet>
  );
}
