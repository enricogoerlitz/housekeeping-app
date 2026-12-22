import type { ListView } from '@housekeeping/core';
import { Button, ScrollRow, Surface, Text, useBreakpoint, useTheme } from '@housekeeping/ui';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { ListViewSwitch, useListView } from '@/features/shell/list-view';

// Spec 0069, REQ-024 (AC-070): a set of result cards in the chat — cards side by side or a calm
// list like a table, chosen on the device. A set already in the chat keeps its view when another
// one changes: what stands above must not move what is being read.

/** Below this a row has no room for its buttons beside the text. */
const NARROW_LIST = 600;
/** Spec 0069, AC-012: the first entries of a long set, then "Mehr zeigen". */
const FIRST = 12;

export interface AgentResult {
  key: string;
  card: () => ReactNode;
  /** `narrow`: on a phone or beside an open entry. */
  row: (narrow: boolean) => ReactNode;
}

export function AgentResults(props: {
  /** Above the set; one card alone needs none. */
  title?: string;
  items: readonly AgentResult[];
  cardWidth: number;
  /** Test id of the cards' row, when not `${testID}-row`. */
  rowTestID?: string;
  testID: string;
}) {
  const { isPhone } = useBreakpoint();
  const theme = useTheme();
  const chosen = useListView('agent');
  const [view, setView] = useState<ListView>(chosen.view);
  const [width, setWidth] = useState(0);
  const narrow = width > 0 ? width < NARROW_LIST : isPhone;
  const switchable = props.items.length > 1;
  const [room, setRoom] = useState(FIRST);
  const items = props.items.slice(0, room);
  const hidden = props.items.length - items.length;
  const more = hidden > 0 && (
    <Button
      label={`Mehr zeigen (${hidden})`}
      variant="secondary"
      size="sm"
      onPress={() => setRoom(room + 2 * FIRST)}
      testID={`${props.testID}-more`}
    />
  );
  return (
    <View
      style={{ gap: 8 }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      testID={props.testID}
    >
      {props.title || switchable ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text
            variant="smallStrong"
            heading={!!props.title}
            level={2}
            style={{ flex: 1 }}
            testID={`${props.testID}-heading`}
          >
            {props.title ?? ''}
          </Text>
          {switchable ? (
            <ListViewSwitch
              value={view}
              onChange={(next) => {
                setView(next);
                chosen.setView(next);
              }}
              testID={`${props.testID}-view`}
            />
          ) : null}
        </View>
      ) : null}
      {view === 'list' ? (
        <Surface padding={0} style={{ overflow: 'hidden' }} testID={`${props.testID}-list`}>
          {items.map((item, index) => (
            <View
              key={item.key}
              style={
                index > 0 ? { borderTopWidth: 1, borderTopColor: theme.colors.border } : undefined
              }
            >
              {item.row(narrow)}
            </View>
          ))}
          {more ? <View style={{ padding: 12, flexDirection: 'row' }}>{more}</View> : null}
        </Surface>
      ) : (
        // The cards run to the screen edge on phones; the first one stays in line with the text.
        <View style={isPhone ? { marginRight: -theme.shape.gutter } : null}>
          <ScrollRow
            gap={10}
            contentStyle={{ alignItems: 'stretch', paddingRight: isPhone ? theme.shape.gutter : 0 }}
            // Review 03.12.: with a mouse the card cut at the edge gets an arrow.
            arrows={{ previous: 'Vorige Karten', next: 'Weitere Karten' }}
            testID={props.rowTestID ?? `${props.testID}-row`}
          >
            {items.map((item) => (
              <View key={item.key} style={{ width: props.cardWidth }}>
                {item.card()}
              </View>
            ))}
            {more ? <View style={{ justifyContent: 'center' }}>{more}</View> : null}
          </ScrollRow>
        </View>
      )}
    </View>
  );
}
