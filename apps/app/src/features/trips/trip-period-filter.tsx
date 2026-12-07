import {
  toggleTripPeriod,
  toggleTripYear,
  tripPeriodChecked,
  tripPeriodLabel,
  tripYearState,
  type TripPeriodYear,
} from '@housekeeping/core';
import { CheckboxMark, IconButton, ListRow, Popover, Unfold, space } from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

/**
 * The filter "Zeitraum" of "Reisen" (spec 0100, REQ-001): "Alle Zeiträume", then the years with
 * trips, each a checkbox whose arrow folds out its months with trips. Every tap applies at once
 * (Entscheidung 1); a month tapped in a chosen year becomes the only choice there (Entscheidung 2).
 */
export function TripPeriodFilter(props: {
  tree: TripPeriodYear[];
  periods: string[];
  onChange: (periods: string[]) => void;
}) {
  const label = tripPeriodLabel(props.periods);
  return (
    <Popover
      label={label}
      accessibilityLabel={`Zeitraum: ${label}`}
      icon="calendar-days"
      title="Zeitraum"
      doneLabel="Fertig"
      testID="trips-period"
    >
      <PeriodTree {...props} />
    </Popover>
  );
}

function PeriodTree(props: {
  tree: TripPeriodYear[];
  periods: string[];
  onChange: (periods: string[]) => void;
}) {
  // Folded when it opens (AC-001), but a year with a chosen month shows it.
  const [open, setOpen] = useState(
    () =>
      new Set(
        props.tree
          .filter((year) => year.months.some((month) => props.periods.includes(month.value)))
          .map((year) => year.value),
      ),
  );
  const toggle = (value: string) => props.onChange(toggleTripPeriod(props.periods, value));
  const fold = (year: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(year)) next.delete(year);
      else next.add(year);
      return next;
    });

  return (
    <View>
      <ListRow
        title="Alle Zeiträume"
        checked={props.periods.length === 0}
        leading={<CheckboxMark checked={props.periods.length === 0} />}
        onPress={() => props.onChange([])}
        testID="trips-period-alle"
      />
      {props.tree.map((year) => {
        const expanded = open.has(year.value);
        // Vorschau-Feedback 07.12.: all months → ticked; some → filled without the tick.
        const state = tripYearState(props.periods, year);
        return (
          <View key={year.value}>
            <ListRow
              title={year.label}
              checked={state === 'all'}
              hint={state === 'some' ? 'teilweise gewählt' : undefined}
              leading={<CheckboxMark checked={state === 'all'} partial={state === 'some'} />}
              onPress={() => props.onChange(toggleTripYear(props.periods, year))}
              controls={
                <IconButton
                  icon={expanded ? 'chevron-up' : 'chevron-down'}
                  label={
                    expanded ? `Monate von ${year.label} ausblenden` : `Monate von ${year.label}`
                  }
                  size={44}
                  onPress={() => fold(year.value)}
                  testID={`trips-period-year-${year.value}-toggle`}
                />
              }
              testID={`trips-period-year-${year.value}`}
            />
            <Unfold open={expanded} testID={`trips-period-year-${year.value}-months`}>
              <View style={{ paddingLeft: space.xxxl }}>
                {year.months.map((month) => {
                  const monthChecked = tripPeriodChecked(props.periods, month.value);
                  return (
                    <ListRow
                      key={month.value}
                      title={month.label}
                      accessibilityLabel={`${month.label} ${year.label}`}
                      checked={monthChecked}
                      leading={<CheckboxMark checked={monthChecked} />}
                      onPress={() => toggle(month.value)}
                      testID={`trips-period-month-${month.value}`}
                    />
                  );
                })}
              </View>
            </Unfold>
          </View>
        );
      })}
    </View>
  );
}
