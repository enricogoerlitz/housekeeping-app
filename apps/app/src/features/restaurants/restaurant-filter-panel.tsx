import {
  MIN_RATINGS,
  minRatingLabel,
  PRICE_LEVELS,
  priceLabel,
  toggleRestaurantFavorites,
  toggleRestaurantSelection,
  type CuisineFacet,
  type RestaurantListFilter,
} from '@housekeeping/core';
import { Chip, FilterSection, useBreakpoint } from '@housekeeping/ui';
import { View } from 'react-native';

import { useMoreChips } from '@/features/shell/more-chips';
import { TagFilter } from '@/features/shell/tag-filter';

function toggleIn<T>(values: readonly T[], value: T): T[] {
  return values.includes(value)
    ? values.filter((candidate) => candidate !== value)
    : [...values, value];
}

/**
 * The fields of the filter panel on "Essen → Restaurants" (spec 0008, REQ-005): Schnell
 * (Favoriten, Auswahl), Küche from the household's restaurants (left out when none has one), Preisniveau
 * (several), Schlagworte (spec 0037, REQ-006; left out without any) and the own rating. Every tap
 * applies at once.
 */
export function RestaurantFilterPanel(props: {
  filter: RestaurantListFilter;
  onChange: (filter: RestaurantListFilter) => void;
  cuisines: readonly CuisineFacet[];
  /** The household's tags of restaurants (core tagFacets). */
  tags: readonly CuisineFacet[];
}) {
  const { filter, onChange } = props;
  const { isPhone } = useBreakpoint();
  const cuisines = useMoreChips(
    props.cuisines,
    (facet) => filter.cuisines.includes(facet.key),
    'restaurant-filter-cuisine-more',
  );

  return (
    <View
      style={
        isPhone
          ? { gap: 16 }
          : { flexDirection: 'row', flexWrap: 'wrap', columnGap: 32, rowGap: 16 }
      }
    >
      <FilterSection title="Schnell" testID="restaurant-filter-quick">
        <Chip
          label="Favoriten"
          selected={filter.favorites}
          onPress={() => onChange(toggleRestaurantFavorites(filter))}
          testID="restaurant-filter-quick-favorites"
        />
        <Chip
          label="In der Auswahl"
          selected={filter.selection}
          onPress={() => onChange(toggleRestaurantSelection(filter))}
          testID="restaurant-filter-quick-selection"
        />
      </FilterSection>
      {props.cuisines.length > 0 ? (
        <FilterSection title="Küche" footer={cuisines.button} testID="restaurant-filter-cuisine">
          {cuisines.shown.map((facet) => (
            <Chip
              key={facet.key}
              label={`${facet.label} ${facet.count}`}
              selected={filter.cuisines.includes(facet.key)}
              onPress={() =>
                onChange({ ...filter, cuisines: toggleIn(filter.cuisines, facet.key) })
              }
              testID={`restaurant-filter-cuisine-${facet.key}`}
            />
          ))}
        </FilterSection>
      ) : null}
      <FilterSection title="Preisniveau" testID="restaurant-filter-price">
        {PRICE_LEVELS.map((level) => (
          <Chip
            key={level}
            label={priceLabel(level)}
            selected={filter.priceLevels.includes(level)}
            onPress={() =>
              onChange({ ...filter, priceLevels: toggleIn(filter.priceLevels, level) })
            }
            testID={`restaurant-filter-price-${level}`}
          />
        ))}
      </FilterSection>
      {props.tags.length > 0 ? (
        <TagFilter
          facets={props.tags}
          value={filter.tags}
          onChange={(tags) => onChange({ ...filter, tags })}
          testID="restaurant-filter-tag"
        />
      ) : null}
      <FilterSection title="Bewertung" testID="restaurant-filter-rating">
        {MIN_RATINGS.map((stars) => (
          <Chip
            key={stars}
            label={minRatingLabel(stars)}
            selected={filter.minRating === stars}
            onPress={() =>
              onChange({ ...filter, minRating: filter.minRating === stars ? undefined : stars })
            }
            testID={`restaurant-filter-rating-${String(stars).replace('.', '-')}`}
          />
        ))}
      </FilterSection>
    </View>
  );
}
