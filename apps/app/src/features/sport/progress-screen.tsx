import { useSportTypes, useToday, useWorkouts } from '@housekeeping/api';
import {
  DEFAULT_PROGRESS_WEEKS,
  isRouteSport,
  isTrackSport,
  practicedSports,
  PROGRESS_RANGES,
  rangeWeekStarts,
  sportTypeOf,
  type Workout,
} from '@housekeeping/core';
import { ChoiceChips, EmptyState, Row, ScrollRow, Stack, useBreakpoint } from '@housekeeping/ui';
import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { usePageParams } from '@/lib/url-state';

import { BodyPartsPart } from './progress-body-parts';
import { ExercisesPart } from './progress-exercises';
import { ProgressFrame } from './progress-frame';
import { RoutesPart } from './progress-routes';
import { SportsOverview, SportTotals } from './progress-totals';
import { TrackPart } from './progress-track';
import { YearPart } from './progress-year';
import { useMemberNames } from './sport-labels';
import {
  PersonEmpty,
  SportPersonFilterControl,
  useSportPeople,
  type SportPeople,
} from './sport-person-filter';
import { TrainingWeeksCard } from './training-weeks-card';

const OVERVIEW = 'ueberblick';

/**
 * „Fortschritt › Training“ (spec 0233): the Überblick over all Sportarten, or one Sportart with the
 * answer to its own question. Only Sportarten someone shown has done are offered, the most trained
 * first (REQ-001). Everything from the local cache, so it reads the same offline.
 */
export function ProgressScreen() {
  const { isPhone } = useBreakpoint();
  const today = useToday();
  const workouts = useWorkouts();
  const sportTypes = useSportTypes();
  const names = useMemberNames();
  const people = useSportPeople();
  const address = usePageParams('fortschritt');
  const [weeks, setWeeks] = useState<number>(DEFAULT_PROGRESS_WEEKS);
  const shownKey = people.shown.join();
  const shown = useMemo(() => shownKey.split(','), [shownKey]);
  const sports = useMemo(() => practicedSports(workouts, shown, today), [workouts, shown, today]);
  const wanted = address.params.sportart;
  const sport = wanted && sports.includes(wanted) ? wanted : undefined;
  const show = (key: string) => address.replace({ sportart: key === OVERVIEW ? undefined : key });
  const filter = <SportPersonFilterControl people={people} testID="sport-person-filter" />;
  const choice = (
    <ScrollRow>
      <ChoiceChips
        options={[
          { value: OVERVIEW, label: 'Überblick' },
          ...sports.map((key) => ({ value: key, label: sportTypeOf(key, sportTypes).name })),
        ]}
        value={sport ?? OVERVIEW}
        onChange={show}
        label="Sportart"
        testID="progress-sport"
      />
    </ScrollRow>
  );
  return (
    <ProgressFrame testID="sport-progress" filter={isPhone ? undefined : filter}>
      <Stack gap={isPhone ? 16 : 20}>
        {isPhone ? (
          <Row gap={8} align="center">
            {filter}
            <View style={{ flex: 1, minWidth: 0 }}>{choice}</View>
          </Row>
        ) : (
          choice
        )}
        {sports.length === 0 && people.filter !== 'all' && workouts.length > 0 ? (
          <PersonEmpty people={people} testID="progress-person-empty" />
        ) : sports.length === 0 ? (
          <EmptyState
            icon="chart-line"
            title="Noch keine Trainings"
            text="Trag dein erstes Training ein – dann siehst du hier, wie es vorangeht."
            testID="progress-empty"
          />
        ) : sport ? (
          <SportPart
            key={sport}
            sportKey={sport}
            workouts={workouts}
            shown={shown}
            names={names}
            weeks={weeks}
            onWeeks={setWeeks}
          />
        ) : (
          <View>
            <Block>
              <SportsOverview workouts={workouts} shown={shown} names={names} onSport={show} />
            </Block>
            <YearPart workouts={workouts} shown={shown} names={names} />
          </View>
        )}
      </Stack>
    </ProgressFrame>
  );
}

/** One Sportart: its sums, then its own question, then the range and what depends on it. */
function SportPart(props: {
  sportKey: string;
  workouts: readonly Workout[];
  shown: SportPeople['shown'];
  names: Record<string, string>;
  weeks: number;
  onWeeks: (weeks: number) => void;
}) {
  const today = useToday();
  const sportTypes = useSportTypes();
  const { sportKey, workouts, names, weeks } = props;
  const own = useMemo(
    () => workouts.filter((workout) => workout.sportKey === sportKey),
    [workouts, sportKey],
  );
  const shown = useMemo(
    () => props.shown.filter((id) => practicedSports(own, [id], today).length > 0),
    [own, props.shown, today],
  );
  const named = props.shown.length > 1;
  const weekStarts = useMemo(() => rangeWeekStarts(today, weeks), [today, weeks]);
  const from = weekStarts[0] ?? today;
  const rangeLabel = PROGRESS_RANGES.find((range) => range.weeks === weeks)?.label ?? '';
  const withExercises = own.some((workout) => workout.exercises.length > 0);
  const tracks = isTrackSport(sportKey, sportTypes);
  const routes = isRouteSport(sportKey, sportTypes);
  const weeksCard = (
    <Block>
      <TrainingWeeksCard
        workouts={own}
        shown={shown}
        names={names}
        weeks={weeks}
        title="Je Woche"
        km
        testID="progress-weeks"
      />
    </Block>
  );
  return (
    <View>
      <Block>
        <SportTotals workouts={own} sportKey={sportKey} shown={shown} named={named} names={names} />
      </Block>
      {withExercises && !tracks && !routes ? (
        <BodyPartsPart shown={shown} named={named} names={names} />
      ) : null}
      {/* Spec 0156, REQ-004 (R-23): one line that scrolls sideways, „1 Jahr“ never alone below. */}
      <Block small>
        <ScrollRow>
          <ChoiceChips
            options={PROGRESS_RANGES.map((range) => ({
              value: String(range.weeks),
              label: range.label,
            }))}
            value={String(weeks)}
            onChange={(value) => props.onWeeks(Number(value))}
            label="Zeitraum"
            testID="progress-range"
          />
        </ScrollRow>
      </Block>
      {tracks ? (
        <TrackPart
          weeks={weeksCard}
          sportKey={sportKey}
          shown={shown}
          named={named}
          names={names}
          from={from}
          rangeLabel={rangeLabel}
        />
      ) : null}
      {routes ? (
        <RoutesPart
          weeks={weeksCard}
          sportKey={sportKey}
          shown={shown}
          named={named}
          names={names}
          from={from}
        />
      ) : null}
      {withExercises ? (
        <ExercisesPart
          sportWorkouts={own}
          shown={props.shown}
          names={names}
          weekStarts={weekStarts}
        />
      ) : null}
      {tracks || routes ? null : weeksCard}
    </View>
  );
}

/** The room below a block, as under a `Section`. */
function Block(props: { small?: boolean; children: ReactNode }) {
  return <View style={{ marginBottom: props.small ? 14 : 22 }}>{props.children}</View>;
}
