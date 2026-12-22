import { useActivityKinds } from '@housekeeping/api';
import { MIN_RATINGS, minRatingLabel, type ActivityListFilter } from '@housekeeping/core';
import { Chip, FilterSection, useBreakpoint } from '@housekeeping/ui';
import { View } from 'react-native';

import { useMoreChips } from '@/features/shell/more-chips';

/**
 * The fields of the filter panel on "Erleben → Aktivitäten" (spec 0070, REQ-009), laid out like
 * the restaurants': Schnell (Favoriten, Auswahl), Art with "Ohne Art" (AC-034; left out without
 * kinds; beyond 20 folded, spec 0095, REQ-005) and the own rating. Every tap applies at once.
 */
export function ActivityFilterPanel(props: {
  filter: ActivityListFilter;
  onChange: (filter: ActivityListFilter) => void;
}) {
  const { filter, onChange } = props;
  const { isPhone } = useBreakpoint();
  const kinds = useActivityKinds();
  const sortedKinds = [...kinds].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const shownKinds = useMoreChips(
    sortedKinds,
    (kind) => filter.kind === kind.id,
    'activity-filter-kind-more',
  );
  const setKind = (kind: ActivityListFilter['kind']) => {
    const next = { ...filter };
    if (kind === undefined || filter.kind === kind) delete next.kind;
    else next.kind = kind;
    onChange(next);
  };

  return (
    <View
      style={
        isPhone
          ? { gap: 16 }
          : { flexDirection: 'row', flexWrap: 'wrap', columnGap: 32, rowGap: 16 }
      }
    >
      <FilterSection title="Schnell" testID="activity-filter-quick">
        <Chip
          label="Favoriten"
          selected={filter.favorites}
          onPress={() => onChange({ ...filter, favorites: !filter.favorites })}
          testID="activity-filter-quick-favorites"
        />
        <Chip
          label="In der Auswahl"
          selected={filter.selection}
          onPress={() => onChange({ ...filter, selection: !filter.selection })}
          testID="activity-filter-quick-selection"
        />
      </FilterSection>
      {kinds.length > 0 ? (
        <FilterSection title="Art" footer={shownKinds.button} testID="activity-filter-kind">
          {shownKinds.shown.map((kind) => (
            <Chip
              key={kind.id}
              label={kind.name}
              selected={filter.kind === kind.id}
              onPress={() => setKind(kind.id)}
              testID={`activity-filter-kind-${kind.id}`}
            />
          ))}
          <Chip
            label="Ohne Art"
            selected={filter.kind === 'none'}
            onPress={() => setKind('none')}
            testID="activity-filter-kind-none"
          />
        </FilterSection>
      ) : null}
      <FilterSection title="Bewertung" testID="activity-filter-rating">
        {MIN_RATINGS.map((stars) => (
          <Chip
            key={stars}
            label={minRatingLabel(stars)}
            selected={filter.minRating === stars}
            onPress={() => {
              const next = { ...filter };
              if (filter.minRating === stars) delete next.minRating;
              else next.minRating = stars;
              onChange(next);
            }}
            testID={`activity-filter-rating-${String(stars).replace('.', '-')}`}
          />
        ))}
      </FilterSection>
    </View>
  );
}
