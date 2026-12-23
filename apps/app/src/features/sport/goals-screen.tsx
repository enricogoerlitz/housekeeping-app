import { useMembers, useSportGoals, useToday, useWorkouts } from '@housekeeping/api';
import { goalSections, todayGoals, type Id, type ShownGoal } from '@housekeeping/core';
import {
  Button,
  CreateButton,
  EmptyState,
  Section,
  Stack,
  Surface,
  Text,
  useBreakpoint,
} from '@housekeeping/ui';
import { useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { useOnlineOnly } from '@/features/shell/offline';

import { GoalCard } from './goal-card';
import { GoalSheet } from './goal-sheet';
import { ProgressFrame } from './progress-frame';
import { useMemberNames } from './sport-labels';
import { SportPersonFilterControl, useSportPeople, type SportPeople } from './sport-person-filter';

/** What the page edits: a goal, or a new one. */
type Editing = { goalId?: Id };

/** Cards side by side on wider screens, one under the other on phones. */
function GoalGrid(props: {
  goals: ShownGoal[];
  people: SportPeople;
  names: Record<string, string>;
  onOpen: (goalId: Id) => void;
}) {
  const { isPhone } = useBreakpoint();
  const memberIds = useMembers().map((member) => member.id);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      {props.goals.map((shown) => (
        <View
          key={shown.goal.id}
          style={{ flexBasis: isPhone ? '100%' : '48%', flexGrow: 1, minWidth: 0 }}
        >
          <GoalCard
            shown={shown}
            names={props.names}
            memberIds={memberIds}
            withOwner={props.people.shown.length > 1 || shown.goal.memberId !== props.people.me}
            onPress={() => props.onOpen(shown.goal.id)}
          />
        </View>
      ))}
    </View>
  );
}

/**
 * „Fortschritt › Ziele“ (spec 0138, REQ-012; spec 0152, REQ-002): „Aktiv“ with running and coming goals, „Abgeschlossen“ with reached,
 * expired, archived and former members' goals; the person filter on top and „Ziel setzen“. Reading
 * works offline; writing needs the network.
 */
export function GoalsScreen() {
  const goals = useSportGoals();
  const workouts = useWorkouts();
  const today = useToday();
  const names = useMemberNames();
  const people = useSportPeople();
  const online = useOnlineOnly();
  const [editing, setEditing] = useState<Editing | undefined>();
  const sections = useMemo(
    () => goalSections(goals, workouts, people.shown, people.filter === 'all', today),
    [goals, workouts, people.shown, people.filter, today],
  );
  const filter = <SportPersonFilterControl people={people} testID="sport-person-filter" />;
  // Spec 0152, REQ-002 (S-13): „Ziel setzen“ only in the head, also on phones.
  const add = (
    <CreateButton
      label="Ziel setzen"
      disabled={online.disabled}
      hint={online.hint}
      onPress={() => setEditing({})}
      testID="goals-add"
    />
  );
  const open = (goalId: Id) => setEditing({ goalId });
  const empty = sections.active.length === 0 && sections.closed.length === 0;
  return (
    <ProgressFrame testID="sport-goals" filter={filter} action={add}>
      <Stack gap={24}>
        {online.hint ? (
          <Text variant="small" color="warn" testID="goals-offline">
            {online.hint}
          </Text>
        ) : null}
        {empty ? (
          <EmptyState
            icon="target"
            title="Noch keine Ziele"
            text="Setz dir ein Ziel – „3 × pro Woche“, „10 km Laufen pro Woche“, „5 km unter 25:00“ oder „Bankdrücken 90 kg bis 31.3.“. Allein oder gemeinsam."
            testID="goals-empty"
          />
        ) : (
          <>
            <Section title="Aktiv" testID="goals-active">
              {sections.active.length > 0 ? (
                <GoalGrid goals={sections.active} people={people} names={names} onOpen={open} />
              ) : (
                <Surface sunken>
                  <Text color="muted" testID="goals-active-empty">
                    Gerade kein laufendes Ziel.
                  </Text>
                </Surface>
              )}
            </Section>
            {sections.closed.length > 0 ? (
              <Section title="Abgeschlossen" testID="goals-closed">
                <GoalGrid goals={sections.closed} people={people} names={names} onOpen={open} />
              </Section>
            ) : null}
          </>
        )}
      </Stack>
      {editing ? <GoalSheet goalId={editing.goalId} onClose={() => setEditing(undefined)} /> : null}
    </ProgressFrame>
  );
}

/**
 * „Ziele“ on „Heute“ (spec 0138, REQ-011): the bars of the running goals of the people shown and
 * the shared ones, and those reached in the last 7 days; „Alle Ziele“ opens the page. Without
 * goals a quiet „Noch keine Ziele“ with „Ziel setzen“.
 */
export function TodayGoals(props: { people: SportPeople }) {
  const router = useRouter();
  const goals = useSportGoals();
  const workouts = useWorkouts();
  const today = useToday();
  const names = useMemberNames();
  const online = useOnlineOnly();
  const [editing, setEditing] = useState<Editing | undefined>();
  const shown = useMemo(
    () => todayGoals(goals, workouts, props.people.shown, today),
    [goals, workouts, props.people.shown, today],
  );
  const all = (
    <Button
      label="Alle Ziele"
      variant="link"
      size="sm"
      onPress={() => router.push('/sport/fortschritt?reiter=ziele' as Href)}
      testID="sport-today-goals-all"
    />
  );
  return (
    <Section title="Ziele" action={all} testID="sport-today-goals">
      {shown.length > 0 ? (
        <GoalGrid
          goals={shown}
          people={props.people}
          names={names}
          onOpen={(goalId) => setEditing({ goalId })}
        />
      ) : (
        <Surface sunken>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <Text color="muted" testID="sport-today-goals-empty">
              {goals.length === 0 ? 'Noch keine Ziele' : 'Gerade kein laufendes Ziel'}
            </Text>
            <Button
              label="Ziel setzen"
              icon="plus"
              variant="secondary"
              size="sm"
              disabled={online.disabled}
              hint={online.hint}
              onPress={() => setEditing({})}
              testID="sport-today-goals-add"
            />
          </View>
        </Surface>
      )}
      {editing ? <GoalSheet goalId={editing.goalId} onClose={() => setEditing(undefined)} /> : null}
    </Section>
  );
}
