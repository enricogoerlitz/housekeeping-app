import {
  createWorkoutTemplate,
  useSportTypes,
  useToday,
  useWorkouts,
  useWorkoutTemplates,
} from '@housekeeping/api';
import {
  recentSportKeys,
  sortTemplates,
  SPORT_TYPES,
  sportTypeOf,
  sportUsesExercises,
  templateNameProblem,
  templateSubtitle,
  upcomingWorkouts,
  WORKOUT_NAME_MAX,
  workoutMonthGroups,
  type WorkoutTemplate,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  EmptyState,
  GroupLabel,
  Icon,
  IconButton,
  List,
  ListRow,
  Row,
  Screen,
  ScreenHeader,
  Section,
  Sheet,
  Stack,
  Text,
  TextField,
  useBreakpoint,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { errorMessage } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

import { sportIcon, useMemberNames } from './sport-labels';
import {
  PersonEmpty,
  SportPersonFilterControl,
  useShownWorkouts,
  useSportPeople,
} from './sport-person-filter';
import { templateHref, useStartTemplate } from './template-screen';
import { useTogetherRows, WorkoutRow } from './workout-row';
import { useTrainingStart } from './training-start';
import { SportHeaderActions } from './sport-header-actions';

/**
 * „Trainings“ (spec 0111, REQ-004; spec 0150, REQ-011, S-17): „Geplant“ after today (spec 0155,
 * REQ-003), „Vorlagen“ always with „Vorlage anlegen“, then every other training of the household
 * under month headings (a missed plan stands there as „nicht gemacht“), a training group as one
 * row (spec 0155, REQ-004). Read from the local cache, so it works offline. The person filter of
 * spec 0137 (spec 0136, REQ-010).
 */
export function SportTrainingsScreen() {
  const { isPhone } = useBreakpoint();
  const all = useWorkouts();
  const people = useSportPeople();
  const workouts = useShownWorkouts(all, people);
  const names = useMemberNames();
  const start = useTrainingStart();
  const today = useToday();
  const online = useOnlineOnly();
  const [creating, setCreating] = useState<{ visible: boolean; opening: number }>();
  const planned = useTogetherRows(
    upcomingWorkouts(workouts, people.shown, today, Number.POSITIVE_INFINITY),
    people.shown,
  );
  const rows = useTogetherRows(
    workouts.filter((workout) => workout.status !== 'planned' || workout.date <= today),
    people.shown,
  );
  const groups = workoutMonthGroups(rows.map((row) => row.lead));
  const rowOf = new Map(rows.map((row) => [row.lead.id, row]));
  // Spec 0142, REQ-002: the household's Vorlagen, whatever the person filter (AC-007).
  const templates = sortTemplates(useWorkoutTemplates(), all);
  return (
    <Screen
      testID="sport-trainings"
      header={
        <ScreenHeader
          title="Trainings"
          above={
            isPhone ? (
              <SportPersonFilterControl people={people} testID="sport-person-filter" />
            ) : undefined
          }
          right={
            isPhone ? (
              <SportHeaderActions />
            ) : (
              <Row gap={16}>
                <SportPersonFilterControl people={people} testID="sport-person-filter" />
                <Button
                  label="Training starten"
                  icon="play"
                  onPress={() => start.open()}
                  testID="sport-trainings-add"
                />
              </Row>
            )
          }
          testID="sport-trainings-header"
        />
      }
    >
      <Stack gap={24}>
        {planned.length > 0 ? (
          <Section title="Geplant" testID="sport-planned">
            <List>
              {planned.map((row) => (
                <WorkoutRow key={row.lead.id} workout={row.lead} together={row} names={names} />
              ))}
            </List>
          </Section>
        ) : null}
        <Section
          title="Vorlagen"
          action={
            <Button
              label="Vorlage anlegen"
              icon="plus"
              variant="link"
              size="sm"
              disabled={online.disabled}
              hint={online.hint}
              onPress={() =>
                setCreating((before) => ({ visible: true, opening: (before?.opening ?? 0) + 1 }))
              }
              testID="sport-templates-add"
            />
          }
          testID="sport-templates"
        >
          {templates.length > 0 ? (
            <List>
              {templates.map((template) => (
                <TemplateRow key={template.id} template={template} />
              ))}
            </List>
          ) : (
            <Text color="muted" testID="sport-templates-empty">
              Eine Vorlage ist ein Training zum Wiederholen, z. B. „Push“ mit seinen Übungen.
            </Text>
          )}
        </Section>
        {groups.length === 0 && people.filter !== 'all' && all.length > 0 ? (
          <PersonEmpty people={people} testID="sport-trainings-mine-empty" />
        ) : groups.length === 0 ? (
          <EmptyState
            icon="dumbbell"
            title="Noch keine Trainings"
            text="Starte ein Training oder trag eins für einen anderen Tag ein – auch ohne Netz."
            testID="sport-trainings-empty"
          />
        ) : (
          groups.map((group) => (
            <Section key={group.title} title={group.title} testID={`sport-month-${group.title}`}>
              <List>
                {group.workouts.map((workout) => (
                  <WorkoutRow
                    key={workout.id}
                    workout={workout}
                    together={rowOf.get(workout.id)}
                    names={names}
                  />
                ))}
              </List>
            </Section>
          ))
        )}
      </Stack>
      {creating ? (
        <TemplateCreateSheet
          key={creating.opening}
          visible={creating.visible}
          onClose={() => setCreating((before) => before && { ...before, visible: false })}
        />
      ) : null}
    </Screen>
  );
}

/** One Vorlage (spec 0142, REQ-002): Sportart, name, „6 Übungen · zuletzt Mo 7.12.“ and ▶. */
function TemplateRow(props: { template: WorkoutTemplate }) {
  const { template } = props;
  const router = useRouter();
  const sportTypes = useSportTypes();
  const workouts = useWorkouts();
  const today = useToday();
  const start = useStartTemplate();
  const sport = sportTypeOf(template.sportKey, sportTypes);
  return (
    <ListRow
      title={template.name}
      subtitle={templateSubtitle(template, workouts, today)}
      leading={<Icon name={sportIcon(sport.icon)} size={22} />}
      onPress={() => router.push(templateHref(template.id))}
      controls={
        <IconButton
          icon="play"
          variant="filled"
          label={`„${template.name}“ jetzt starten`}
          onPress={() => start(template)}
          testID={`template-start-${template.id}`}
        />
      }
      testID={`template-${template.id}`}
    />
  );
}

/**
 * „Vorlage anlegen“ (spec 0150, REQ-011, AC-027): name and Sportart (those with exercises, the one
 * used last first); „Anlegen“ opens the empty Vorlage. Online only, like every Vorlage.
 */
function TemplateCreateSheet(props: { visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const online = useOnlineOnly();
  const workouts = useWorkouts();
  const sportTypes = useSportTypes();
  const keys = recentSportKeys(workouts, SPORT_TYPES.length).filter((key) =>
    sportUsesExercises(key, sportTypes),
  );
  const [name, setName] = useState('');
  const [sportKey, setSportKey] = useState(keys[0]);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string>();
  const problem = templateNameProblem(name);

  const create = () => {
    if (problem || online.disabled || sportKey === undefined) return;
    try {
      const id = createWorkoutTemplate({ name, sportKey });
      props.onClose();
      router.push(templateHref(id));
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  return (
    <Sheet
      visible={props.visible}
      size="m"
      title="Vorlage anlegen"
      onClose={props.onClose}
      testID="template-create"
      actions={{
        primary: {
          label: 'Anlegen',
          icon: 'check',
          onPress: create,
          disabled: online.disabled || problem !== undefined || sportKey === undefined,
          hint: online.hint ?? (touched ? problem : undefined),
          testID: 'template-create-save',
        },
      }}
    >
      <Stack gap={20}>
        <TextField
          label="Name"
          placeholder="z. B. Push"
          value={name}
          onChangeText={(text) => {
            setName(text);
            setTouched(true);
          }}
          maxLength={WORKOUT_NAME_MAX}
          error={touched ? problem : undefined}
          testID="template-create-name"
        />
        <Stack gap={8}>
          <GroupLabel>Sportart</GroupLabel>
          <Row wrap gap={8}>
            {keys.map((key) => {
              const sport = sportTypeOf(key, sportTypes);
              return (
                <Chip
                  key={key}
                  label={sport.name}
                  icon={sportIcon(sport.icon)}
                  selected={sportKey === key}
                  onPress={() => setSportKey(key)}
                  testID={`template-create-sport-${key}`}
                />
              );
            })}
          </Row>
        </Stack>
        {error ? (
          <Text variant="small" color="warn" testID="template-create-error">
            {error}
          </Text>
        ) : null}
      </Stack>
    </Sheet>
  );
}
