import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { EmptyState } from './display';
import type { IconName } from './icons';
import { useBreakpoint } from './theme-context';

export interface ListDetailProps {
  /**
   * The list column. It scrolls on its own: an InfiniteList or a ScrollView that fills the column.
   */
  list: ReactNode;
  /** What is chosen in the list; undefined shows the placeholder. */
  detail?: ReactNode;
  /**
   * Which entry the detail shows, e.g. its id (spec 0107, REQ-005): another one starts at the top
   * of the column, the same one changing keeps its place.
   */
  detailKey?: string;
  /** Placeholder while nothing is chosen, e.g. "Wähl eine Aufgabe aus". */
  placeholder: { icon: IconName; title: string; text?: string };
  /** Widest list column in points; it takes 40 % of the width below that. Default 400. */
  listWidth?: number;
  /** Parts get `${testID}-list`, `-detail`, `-placeholder`. */
  testID?: string;
}

/**
 * The layout "Liste und Detail" (spec 0005, concept 2.11) for tablets and desktops: the list on the
 * left, what is chosen in it on the right; both columns scroll on their own, so the list keeps its
 * place while the detail changes. On phones and below `SPLIT_MIN_WIDTH` only the list shows: the detail opens there as a
 * window or a page of its own, which the caller decides. Use it in a Screen with `scroll={false}`
 * and `style={{ flex: 1 }}`.
 */
export function ListDetail(props: ListDetailProps) {
  const { split } = useBreakpoint();
  const id = (part: string) => (props.testID ? `${props.testID}-${part}` : undefined);
  // Spec 0197, REQ-001: below the split width the detail opens as on phones.
  if (!split) return <View style={{ flex: 1 }}>{props.list}</View>;
  return (
    <View testID={props.testID} style={{ flex: 1, flexDirection: 'row', gap: 32 }}>
      <View testID={id('list')} style={{ width: '40%', maxWidth: props.listWidth ?? 400 }}>
        {props.list}
      </View>
      <ScrollView
        // Another entry builds a new column, so it starts at the top (spec 0107, REQ-005).
        key={props.detailKey}
        testID={id('detail')}
        style={{ flex: 1, minWidth: 0 }}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 96 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {props.detail ?? (
          <EmptyState
            icon={props.placeholder.icon}
            title={props.placeholder.title}
            text={props.placeholder.text}
            testID={id('placeholder')}
          />
        )}
      </ScrollView>
    </View>
  );
}
