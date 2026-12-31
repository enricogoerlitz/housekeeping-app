import { routeLinks, type Activity, type Restaurant } from '@housekeeping/core';
import { Button, Sheet, Stack, Text } from '@housekeeping/ui';

import { openLink } from '@/lib/open-link';

/** Where a route goes: a restaurant, or an activity with its place name (spec 0004). */
export type RouteTarget = Pick<Restaurant, 'name' | 'address' | 'location'> &
  Partial<Pick<Activity, 'placeName'>>;

/** "Route": pick the map app; it opens with the place as destination (AC-012, spec 0004 AC-014). */
export function RouteSheet(props: {
  restaurant: RouteTarget;
  visible: boolean;
  onClose: () => void;
}) {
  const target = props.restaurant;
  const open = (app: 'apple' | 'google') => {
    props.onClose();
    openLink(routeLinks(target)[app]);
  };
  return (
    <Sheet
      visible={props.visible}
      onClose={props.onClose}
      title="Route"
      testID="route-sheet"
      size="s"
    >
      <Stack gap={12}>
        <Text color="muted">
          Ziel: {target.placeName || target.name}
          {target.address ? `, ${target.address}` : ''}
        </Text>
        <Button
          label="Apple Karten"
          icon="map-pin"
          full
          onPress={() => open('apple')}
          testID="route-apple"
        />
        <Button
          label="Google Maps"
          icon="map-pin"
          variant="secondary"
          full
          onPress={() => open('google')}
          testID="route-google"
        />
      </Stack>
    </Sheet>
  );
}
