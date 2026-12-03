import { toggleRestaurantFavorite } from '@housekeeping/api';
import type { Id, Restaurant } from '@housekeeping/core';
import { Row, Text } from '@housekeeping/ui';
import { View } from 'react-native';

import { CornerToggle } from '@/features/shell/corner-toggle';
import { AverageRating } from '@/features/shell/household-rating';
import {
  ListEntry,
  PlaceTile,
  useRowPhoto,
  useRowTitleLines,
  type BesideProps,
} from '@/features/shell/list-view';
import { useOnlineOnly } from '@/features/shell/offline';
import { OwnPhoto } from '@/features/shell/own-photo';
import { SelectionToggle } from '@/features/shell/selection-toggle';

import { restaurantMeta } from './labels';
import { RESTAURANT_ICON } from './restaurant-form';

// One restaurant of a list, as a row or a tile: in "Erleben" and in the agent's chat (spec 0069,
// REQ-024).

type RestaurantEntryProps = {
  restaurant: Restaurant;
  average?: number;
  isFavorite: boolean;
  lastVisit?: string;
  onPress: () => void;
};

/** The heart at the top right of a card or tile: tap toggles without opening (spec 0041, AC-017). */
function RestaurantHeart(props: { restaurantId: Id; isFavorite: boolean; overlay?: boolean }) {
  const online = useOnlineOnly();
  return (
    <CornerToggle
      icon="heart"
      label={props.isFavorite ? 'Favorit' : 'Als Favorit markieren'}
      active={props.isFavorite}
      disabled={online.disabled}
      hint={online.hint}
      overlay={props.overlay}
      onPress={() => toggleRestaurantFavorite(props.restaurantId)}
      testID={`restaurant-${props.restaurantId}-favorite`}
    />
  );
}

/** Heart and "Auswahl" (spec 0070, REQ-002) at the top right of a row or tile. */
export function RestaurantToggles(props: {
  restaurantId: Id;
  name: string;
  isFavorite: boolean;
  overlay?: boolean;
}) {
  return (
    <Row gap={0}>
      <RestaurantHeart {...props} />
      <SelectionToggle
        kind="restaurant"
        itemId={props.restaurantId}
        name={props.name}
        overlay={props.overlay}
        testID={`restaurant-${props.restaurantId}-selection`}
      />
    </Row>
  );
}

/** Household average (spec 0079) and last visit, below the name of a card or a tile. */
function RestaurantSignals(props: RestaurantEntryProps) {
  const id = props.restaurant.id;
  if (props.average === undefined && !props.lastVisit) return null;
  return (
    <Row gap={8} wrap>
      <AverageRating average={props.average} testID={`restaurant-${id}-stars`} />
      {props.lastVisit ? (
        <Text variant="caption" color="muted" testID={`restaurant-${id}-last`}>
          {props.lastVisit}
        </Text>
      ) : null}
    </Row>
  );
}

/** "Kacheln" (spec 0038, REQ-001): the own photo big in 4:3, else the cutlery. */
export function RestaurantTile(props: RestaurantEntryProps & BesideProps) {
  const { restaurant } = props;
  const meta = restaurantMeta(restaurant);
  return (
    <PlaceTile
      testID={`restaurant-${restaurant.id}`}
      name={restaurant.name}
      photoPath={restaurant.photoPath}
      placeholderIcon={RESTAURANT_ICON}
      meta={
        <View style={{ gap: 4 }}>
          {meta ? (
            <Text variant="caption" color="muted" numberOfLines={1}>
              {meta}
            </Text>
          ) : null}
          <RestaurantSignals {...props} />
        </View>
      }
      corner={
        <RestaurantToggles
          name={restaurant.name}
          restaurantId={restaurant.id}
          isFavorite={props.isFavorite}
          overlay
        />
      }
      selected={props.selected}
      onOpenBeside={props.onOpenBeside}
      action={props.action}
      onPress={props.onPress}
      href={`/restaurant/${restaurant.id}`}
    />
  );
}

export function RestaurantCard(props: {
  restaurant: Restaurant;
  average?: number;
  isFavorite: boolean;
  lastVisit?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { restaurant } = props;
  const meta = restaurantMeta(restaurant);
  const id = restaurant.id;
  const photo = useRowPhoto(48);
  const titleLines = useRowTitleLines();
  return (
    <View style={{ flexGrow: 1 }}>
      <ListEntry
        testID={`restaurant-${id}`}
        label={restaurant.name}
        href={`/restaurant/${id}`}
        selected={props.selected}
        onPress={props.onPress}
      >
        {/* The own photo, else the cutlery (spec 0024, REQ-004). */}
        <OwnPhoto
          photoPath={restaurant.photoPath}
          name={restaurant.name}
          placeholderIcon={RESTAURANT_ICON}
          size="thumb"
          width={photo}
          height={photo}
          testID={`restaurant-${id}`}
        />
        <View style={{ flex: 1, minWidth: 0, gap: 2, paddingRight: 40 }}>
          <Row gap={6}>
            <Text variant="rowTitle" numberOfLines={titleLines} style={{ flexShrink: 1 }}>
              {restaurant.name}
            </Text>
          </Row>
          {meta ? (
            <Text variant="small" color="muted" numberOfLines={1}>
              {meta}
            </Text>
          ) : null}
          <Row gap={8} wrap>
            <AverageRating average={props.average} testID={`restaurant-${id}-stars`} />
            {props.lastVisit ? (
              <Text variant="caption" color="muted" testID={`restaurant-${id}-last`}>
                {props.lastVisit}
              </Text>
            ) : null}
          </Row>
        </View>
      </ListEntry>
      <View style={{ position: 'absolute', top: 4, right: 4 }}>
        <RestaurantToggles name={restaurant.name} restaurantId={id} isFavorite={props.isFavorite} />
      </View>
    </View>
  );
}
