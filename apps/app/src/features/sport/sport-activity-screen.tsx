import { useActivity, useSportTypes, useWorkoutsAtActivity } from '@housekeeping/api';
import { sportTypeOf } from '@housekeeping/core';
import {
  Button,
  EmptyState,
  Icon,
  List,
  Row,
  Screen,
  ScreenHeader,
  Section,
  Stack,
  Text,
} from '@housekeeping/ui';

import { openOtherApp } from '@/lib/open-link';
import { useOpenerBack, usePageParams } from '@/lib/url-state';

import { sportIcon, useMemberNames } from './sport-labels';
import { homeActivityUrl } from './sport-links';
import {
  PersonEmpty,
  SportPersonFilterControl,
  useShownWorkouts,
  useSportPeople,
} from './sport-person-filter';
import { WorkoutRow } from './workout-row';

/**
 * An activity in Sport (spec 0136, REQ-009, Entscheidung 15): its name and Sportarten, „Trainings
 * hier“ with the person filter (spec 0137), and „In Zuhause öffnen ↗“ to change it. Reading only, offline too.
 */
export function SportActivityScreen() {
  const { params } = usePageParams('sport-aktivitaet');
  const activity = useActivity(params.id);
  const origin = useOpenerBack('sportkalender');
  const sportTypes = useSportTypes();
  const names = useMemberNames();
  const people = useSportPeople();
  const all = useWorkoutsAtActivity(activity?.id);
  const workouts = useShownWorkouts(all, people);

  if (!activity) {
    return (
      <Screen
        testID="sport-activity"
        header={<ScreenHeader title="Aktivität" backLabel={origin.label} onBack={origin.back} />}
      >
        <EmptyState
          icon="dumbbell"
          title="Aktivität nicht gefunden"
          text="Vielleicht wurde sie gelöscht."
          testID="sport-activity-not-found"
        />
      </Screen>
    );
  }

  const sportKeys = activity.sportKeys ?? [];
  return (
    <Screen
      testID="sport-activity"
      header={
        <ScreenHeader
          title={activity.name}
          backLabel={origin.label}
          onBack={origin.back}
          right={
            <Button
              label="In Zuhause öffnen"
              icon="external-link"
              variant="secondary"
              size="sm"
              onPress={() => openOtherApp(homeActivityUrl(activity.id))}
              testID="sport-activity-home"
            />
          }
          testID="sport-activity-header"
        />
      }
    >
      <Stack gap={24}>
        {sportKeys.length > 0 ? (
          <Row gap={8}>
            <Icon
              name={sportIcon(sportTypeOf(sportKeys[0] ?? '', sportTypes).icon)}
              size={18}
              color="muted"
            />
            <Text color="muted" style={{ flexShrink: 1 }} testID="sport-activity-sports">
              {sportKeys.map((key) => sportTypeOf(key, sportTypes).name).join(' · ')}
            </Text>
          </Row>
        ) : null}
        <SportPersonFilterControl people={people} testID="sport-person-filter" />
        <Section title="Trainings hier" testID="sport-activity-trainings">
          {workouts.length > 0 ? (
            <List>
              {workouts.map((workout) => (
                <WorkoutRow key={workout.id} workout={workout} names={names} />
              ))}
            </List>
          ) : people.filter !== 'all' && all.length > 0 ? (
            <PersonEmpty
              people={people}
              text="Hier haben nur die anderen trainiert."
              testID="sport-activity-mine-empty"
            />
          ) : (
            <Text color="muted" testID="sport-activity-empty">
              Noch keine Trainings hier
            </Text>
          )}
        </Section>
      </Stack>
    </Screen>
  );
}
