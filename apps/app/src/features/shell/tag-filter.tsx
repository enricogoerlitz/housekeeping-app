import type { CuisineFacet } from '@housekeeping/core';
import { Chip, Row, Text } from '@housekeeping/ui';
import { View } from 'react-native';

import { useMoreChips } from './more-chips';

/**
 * "Schlagworte" in the filter of recipes and restaurants (spec 0037, REQ-006): every tag of the
 * household as a chip to tick, several at once; the chosen ones stay in front, beyond 20 the rest
 * folds behind "Mehr anzeigen (n)" (spec 0095, REQ-005). The search field
 * here went (Enrico 30.11., option A): "schlagwort:" in the list's search finds one. Left out by
 * the caller when no entry has a tag (AC-019).
 */
export function TagFilter(props: {
  facets: readonly CuisineFacet[];
  /** The chosen tag keys. */
  value: readonly string[];
  onChange: (value: string[]) => void;
  testID: string;
}) {
  const chosen = props.facets.filter((facet) => props.value.includes(facet.key));
  const others = props.facets.filter((facet) => !props.value.includes(facet.key));
  const more = useMoreChips(
    [...chosen, ...others],
    (facet) => props.value.includes(facet.key),
    `${props.testID}-more`,
  );
  const toggle = (key: string) =>
    props.onChange(
      props.value.includes(key)
        ? props.value.filter((candidate) => candidate !== key)
        : [...props.value, key],
    );
  return (
    <View style={{ gap: 8, width: '100%', maxWidth: 520 }} testID={props.testID}>
      <Text variant="smallStrong">Schlagworte</Text>
      <Row wrap gap={8}>
        {more.shown.map((facet) => (
          <Chip
            key={facet.key}
            label={`${facet.label} ${facet.count}`}
            selected={props.value.includes(facet.key)}
            onPress={() => toggle(facet.key)}
            testID={`${props.testID}-${facet.key}`}
          />
        ))}
      </Row>
      {more.button}
    </View>
  );
}
