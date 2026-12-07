import type { ReactNode } from 'react';
import { View } from 'react-native';

import { FOCUS_RING_ROOM } from './controls';
import { ScrollRow } from './scroll-row';
import { useTheme } from './theme-context';

export interface ChipBarProps {
  /** Filter chips; they scroll sideways. */
  chips: ReactNode;
  /** At the end of the row, outside the chips that scroll, e.g. "Neuer Prompt". */
  trailing?: ReactNode;
  /** The row; the clip of the chips gets `${testID}-chips`, their row `${testID}-scroll`. */
  testID?: string;
}

/**
 * A row of filter chips with an action at its end, as in `FilterBar`: the chips scroll inside a clip
 * of their own and end, faded, at a hairline — never under the action (review 03.12., 36; the saved
 * prompts, spec 0101, review 07.12.).
 */
export function ChipBar(props: ChipBarProps) {
  const c = useTheme().colors;
  const id = (part: string) => (props.testID ? `${props.testID}-${part}` : undefined);
  return (
    <View testID={props.testID} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View
        testID={id('chips')}
        style={{
          flex: 1,
          minWidth: 0,
          overflow: 'hidden',
          // Room for the focus ring of a chip, inside the clip.
          marginVertical: -FOCUS_RING_ROOM,
          paddingVertical: FOCUS_RING_ROOM,
          marginLeft: -FOCUS_RING_ROOM,
          paddingLeft: FOCUS_RING_ROOM,
        }}
      >
        <ScrollRow gap={8} testID={id('scroll')}>
          {props.chips}
        </ScrollRow>
      </View>
      {props.trailing ? (
        <>
          <View
            aria-hidden
            style={{ width: 1, alignSelf: 'stretch', marginVertical: 6, backgroundColor: c.border }}
          />
          <View style={{ flexShrink: 0 }}>{props.trailing}</View>
        </>
      ) : null}
    </View>
  );
}
