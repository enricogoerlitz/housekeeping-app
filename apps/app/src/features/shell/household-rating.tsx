import { usePlanEntries, useRatingAverages, useToday } from '@housekeeping/api';
import { formatAverage, ratingCount, type RatedItem } from '@housekeeping/core';
import { Icon, Row, Text } from '@housekeeping/ui';
import { View } from 'react-native';

/** "★ 4,0": the household average (spec 0079, REQ-003) in lists and tiles; nothing when unrated. */
export function AverageRating(props: { average: number | undefined; testID?: string }) {
  if (props.average === undefined) return null;
  const average = formatAverage(props.average);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Durchschnitt ${average} von 5 Sternen`}
      testID={props.testID}
    >
      <Row gap={3}>
        <Icon name="star" size={13} color="star" filled />
        <Text variant="caption" color="muted">
          {average}
        </Text>
      </Row>
    </View>
  );
}

/** "★ 3,0 · 2 Bewertungen" above the stars of the members on a page; nothing when unrated. */
export function HouseholdRating(props: { item: RatedItem; testID: string }) {
  const entries = usePlanEntries();
  const today = useToday();
  const average = useRatingAverages().get(props.item.id);
  if (average === undefined) return null;
  const count = ratingCount(props.item, entries, today);
  return (
    <Row gap={6}>
      <Icon name="star" size={18} color="star" filled />
      <Text variant="bodyStrong" testID={props.testID}>
        {formatAverage(average)}
      </Text>
      <Text variant="small" color="muted">
        {count === 1 ? '1 Bewertung' : `${count} Bewertungen`}
      </Text>
    </Row>
  );
}
