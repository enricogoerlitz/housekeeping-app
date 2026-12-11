import {
  useActivitiesById,
  useActivitySeries,
  useActivitySeriesExceptions,
  useWorkouts,
} from '@housekeeping/api';
import {
  entryShownFor,
  isSportEntry,
  workoutsAtEntry,
  type MealPlanEntry,
} from '@housekeeping/core';
import { Button, Chip, Row, useBreakpoint, useTheme } from '@housekeeping/ui';
import { useMemo } from 'react';
import { View } from 'react-native';

import { SportCalendarProvider, type SportCalendarMode } from '@/features/calendar/calendar-mode';
import { CalendarScreen } from '@/features/calendar/calendar-screen';
import { ProfileButton } from '@/features/shell/profile-button';
import { openLink } from '@/lib/open-link';
import { usePageParams } from '@/lib/url-state';

import { SportEntrySheet } from './sport-entry-sheet';
import { homeCalendarUrl } from './sport-links';
import { SportPersonFilterControl, useSportPeople } from './sport-person-filter';

/**
 * „Kalender“ in Sport (spec 0136, REQ-004): Zuhause's calendar page, reading only, with „Nur Sport“
 * (in the address, `alle=1` off) and the person filter (spec 0137); a tap on an entry opens Sport's own window
 * (REQ-005), „In Zuhause öffnen ↗“ the same view in Zuhause.
 */
export function SportCalendarScreen() {
  const address = usePageParams('kalender');
  const { params } = address;
  const all = params.alle === '1';
  const people = useSportPeople();
  const workouts = useWorkouts();
  const activitiesById = useActivitiesById();
  const series = useActivitySeries();
  const exceptions = useActivitySeriesExceptions();
  const { isPhone } = useBreakpoint();
  const theme = useTheme();
  const { ansicht, tag } = params;

  const mode = useMemo<SportCalendarMode>(() => {
    const context = { series, exceptions };
    const trainingsAt = (entry: MealPlanEntry) => workoutsAtEntry(entry, workouts, context);
    return {
      shows: (entry) =>
        (all || isSportEntry(entry, activitiesById)) &&
        entryShownFor(entry, people.filter, people.filter === 'all' ? [] : trainingsAt(entry)),
      trainingsAt,
      controls: (
        <Row wrap gap={8} style={{ marginTop: 8 }}>
          <Chip
            label="Nur Sport"
            icon="dumbbell"
            selected={!all}
            onPress={() => address.replace({ alle: all ? undefined : '1' })}
            testID="sport-calendar-only-sport"
          />
          {people.several ? (
            <View
              style={{ width: 1, alignSelf: 'stretch', backgroundColor: theme.colors.border }}
            />
          ) : null}
          <SportPersonFilterControl people={people} testID="sport-person-filter" />
        </Row>
      ),
      actions: (
        <>
          <Button
            label={isPhone ? 'Zuhause' : 'In Zuhause öffnen'}
            icon="external-link"
            variant="secondary"
            size="sm"
            accessibilityLabel="In Zuhause öffnen"
            onPress={() => openLink(homeCalendarUrl({ ansicht, tag }))}
            testID="sport-calendar-home"
          />
          {isPhone ? <ProfileButton href="/sport/einstellungen" /> : null}
        </>
      ),
      entrySheet: (opened, onClose, suspended) => (
        <SportEntrySheet
          key={'entryId' in opened ? opened.entryId : `${opened.seriesId}:${opened.on}`}
          opened={opened}
          onClose={onClose}
          suspended={suspended}
        />
      ),
    };
  }, [
    all,
    people,
    workouts,
    activitiesById,
    series,
    exceptions,
    address,
    isPhone,
    ansicht,
    tag,
    theme,
  ]);

  return (
    <SportCalendarProvider value={mode}>
      <CalendarScreen />
    </SportCalendarProvider>
  );
}
