import { useSportTypes, useToday, useWorkouts, useWorkoutTemplates } from '@housekeeping/api';
import {
  sortTemplates,
  sportTypeOf,
  templateSubtitle,
  upcomingWorkouts,
  workoutMonthGroups,
  type WorkoutTemplate,
} from '@housekeeping/core';
import {
  Button,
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
  Stack,
  useBreakpoint,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { sportIcon, useMemberNames } from './sport-labels';
import {
  PersonEmpty,
  SportPersonFilterControl,
  useShownWorkouts,
  useSportPeople,
} from './sport-person-filter';
import { templateHref, useStartTemplate } from './template-screen';
import { WorkoutRow } from './workout-row';
import { useTrainingStart } from './training-start';
import { SportHeaderActions } from './sport-header-actions';

/**
 * „Trainings“ (spec 0111, REQ-004): every training of the household, newest first, under month
 * headings. Read from the local cache, so it works offline. Spec 0136, REQ-010: the person filter of spec 0137.
 */
export function SportTrainingsScreen() {
  const { isPhone } = useBreakpoint();
  const all = useWorkouts();
  const people = useSportPeople();
  const workouts = useShownWorkouts(all, people);
  const names = useMemberNames();
  const start = useTrainingStart();
  // Spec 0140, AC-034: planned trainings on top under „Geplant“, earliest first, not in the months.
  const planned = upcomingWorkouts(workouts, people.shown, Number.POSITIVE_INFINITY);
  const groups = workoutMonthGroups(workouts.filter((workout) => workout.status !== 'planned'));
  // Spec 0142, REQ-002: the household's Vorlagen, whatever the person filter (AC-007).
  const templates = sortTemplates(useWorkoutTemplates(), all);
  const nothing = groups.length === 0 && planned.length === 0 && templates.length === 0;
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
        {nothing && people.filter !== 'all' && all.length > 0 ? (
          <PersonEmpty people={people} testID="sport-trainings-mine-empty" />
        ) : nothing ? (
          <EmptyState
            icon="dumbbell"
            title="Noch keine Trainings"
            text="Starte ein Training oder trag eins nachträglich ein – das geht auch ohne Netz."
            testID="sport-trainings-empty"
          >
            <Button
              label="Training starten"
              icon="play"
              variant="secondary"
              onPress={() => start.open()}
              testID="sport-trainings-empty-add"
            />
          </EmptyState>
        ) : (
          <Stack gap={24}>
            {/* Spec 0142, REQ-002: „Pläne“ with the planned trainings of 0140 and the Vorlagen. */}
            {planned.length > 0 || templates.length > 0 ? (
              <Section title="Pläne" testID="sport-plans">
                <Stack gap={16}>
                  {planned.length > 0 ? (
                    <View testID="sport-planned">
                      <Stack gap={8}>
                        <GroupLabel>Geplant</GroupLabel>
                        <List>
                          {planned.map((workout) => (
                            <WorkoutRow key={workout.id} workout={workout} names={names} />
                          ))}
                        </List>
                      </Stack>
                    </View>
                  ) : null}
                  {templates.length > 0 ? (
                    <View testID="sport-templates">
                      <Stack gap={8}>
                        <GroupLabel>Vorlagen</GroupLabel>
                        <List>
                          {templates.map((template) => (
                            <TemplateRow key={template.id} template={template} />
                          ))}
                        </List>
                      </Stack>
                    </View>
                  ) : null}
                </Stack>
              </Section>
            ) : null}
            {groups.map((group) => (
              <Section key={group.title} title={group.title} testID={`sport-month-${group.title}`}>
                <List>
                  {group.workouts.map((workout) => (
                    <WorkoutRow key={workout.id} workout={workout} names={names} />
                  ))}
                </List>
              </Section>
            ))}
          </Stack>
        )}
      </Stack>
    </Screen>
  );
}

/** One Vorlage under „Pläne“ (REQ-002): Sportart, name, „6 Übungen · zuletzt Mo 7.12.“ and ▶. */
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
