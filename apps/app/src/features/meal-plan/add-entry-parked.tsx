import { usePlanEntries, useRecipesById } from '@housekeeping/api';
import { entryKindRole, parkedEntries, type MealPlanEntry } from '@housekeeping/core';
import { GroupLabel, Icon, List, ListRow } from '@housekeeping/ui';
import { View } from 'react-native';

import { useEntryTitle } from '@/features/calendar/move-entry';

import { EntryPicture } from './entry-picture';
import { kindBadge } from './kind-badges';

/**
 * "Vorgemerkt" in "Hinzufügen" (spec 0076, REQ-015): the calendar's entries without a day, under
 * "Aus der Auswahl" and in its look; a tap moves the entry onto the window's day, as dragging it
 * from "Vorgemerkt" does. Nothing while none is "vorgemerkt".
 */
export function AddEntryParked(props: {
  disabled: boolean;
  onMove: (entry: MealPlanEntry) => void;
}) {
  const entries = parkedEntries(usePlanEntries());
  const recipesById = useRecipesById();
  const titleOf = useEntryTitle();
  if (entries.length === 0) return null;
  return (
    <View testID="add-entry-parked" style={{ marginBottom: 12 }}>
      <GroupLabel>Vorgemerkt</GroupLabel>
      <List>
        {entries.map((entry) => {
          const title = titleOf(entry);
          return (
            <ListRow
              key={entry.id}
              title={title}
              subtitle={kindBadge(entryKindRole(entry, recipesById)).label}
              leading={<EntryPicture entry={entry} width={48} height={48} />}
              trailing={<Icon name="calendar-plus" color="accent" />}
              accessibilityLabel={`${title} einplanen`}
              disabled={props.disabled}
              onPress={() => props.onMove(entry)}
              testID={`add-entry-parked-${entry.id}`}
            />
          );
        })}
      </List>
    </View>
  );
}
