import type { ReactNode } from 'react';
import { Platform, View, type TextStyle, type ViewStyle } from 'react-native';

import { Text } from './primitives';
import { ScrollRow } from './scroll-row';
import { useTheme } from './theme-context';

export interface TextTableColumn {
  head: ReactNode;
  align: 'left' | 'center' | 'right';
  /** Every cell is short ("35 Min."), so the column stays on one line. */
  short: boolean;
}

export interface TextTableProps {
  columns: readonly TextTableColumn[];
  /** The content of each cell, text or nested `Text`. */
  rows: readonly (readonly ReactNode[])[];
  testID?: string;
}

const web = Platform.OS === 'web';
// The browser's table layout gives each column the width its content needs; native shares evenly.
const TABLE = (web ? { display: 'table' } : null) as ViewStyle | null;
/** Long columns break down to their least width first; only what then still does not fit scrolls. */
const SHRINKS: ViewStyle = { flexShrink: 1, minWidth: 'auto' };
const ROW = (web ? { display: 'table-row' } : { flexDirection: 'row' }) as ViewStyle;
const CELL = (web ? { display: 'table-cell', verticalAlign: 'top' } : { flex: 1 }) as ViewStyle;
/** A text is inline on the web: as a block its cell's alignment and the widths below count. */
const CELL_TEXT = (web ? { display: 'block' } : null) as unknown as TextStyle | null;
const ONE_LINE = (web ? { whiteSpace: 'nowrap' } : null) as unknown as TextStyle | null;
const PREFORMATTED = (web ? { whiteSpace: 'pre' } : null) as unknown as TextStyle | null;

/**
 * Code in a sentence or a block: the device's own fixed-width font, so no file to load. Native apps
 * fall back to their system font.
 */
export const CODE_TEXT: TextStyle = {
  fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
  fontSize: 15,
};

/** A column of longer text is never narrower than this, and one cell never wider than the other. */
const LONG_MIN = 120;
const LONG_MAX = 400;

/**
 * A table of text (spec 0075, AC-047), e.g. in an answer of the agent. It is as wide as its
 * content; what does not fit scrolls sideways inside its frame, never the page.
 */
export function TextTable(props: TextTableProps) {
  const theme = useTheme();
  const cell = (content: ReactNode, column: TextTableColumn, at: number, head: boolean) => (
    <View
      key={at}
      role={head ? 'columnheader' : 'cell'}
      style={[
        CELL,
        { paddingVertical: 9, paddingHorizontal: 10, borderColor: theme.colors.border },
        head ? { backgroundColor: theme.colors.surfaceSunken } : { borderTopWidth: 1 },
      ]}
    >
      <Text
        variant={head ? 'bodyStrong' : 'body'}
        align={column.align}
        selectable
        style={[
          CELL_TEXT,
          column.short ? ONE_LINE : { minWidth: LONG_MIN, maxWidth: LONG_MAX },
          column.align === 'right' ? { fontVariant: ['tabular-nums'] } : null,
        ]}
      >
        {content}
      </Text>
    </View>
  );
  return (
    <View
      testID={props.testID}
      style={{
        alignSelf: 'flex-start',
        maxWidth: '100%',
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: theme.shape.radius.tile,
        backgroundColor: theme.colors.surface,
      }}
    >
      <ScrollRow
        contentStyle={[{ alignItems: 'stretch' }, SHRINKS]}
        testID={props.testID ? `${props.testID}-scroll` : undefined}
      >
        <View role="table" style={[TABLE, SHRINKS]}>
          <View role="row" style={ROW}>
            {props.columns.map((column, at) => cell(column.head, column, at, true))}
          </View>
          {props.rows.map((row, index) => (
            <View key={index} role="row" style={ROW}>
              {props.columns.map((column, at) => cell(row[at], column, at, false))}
            </View>
          ))}
        </View>
      </ScrollRow>
    </View>
  );
}

/** Preformatted text: its own lines and spaces, scrolling sideways inside itself (AC-046). */
export function CodeBlock(props: { text: string; testID?: string }) {
  const theme = useTheme();
  return (
    <View
      testID={props.testID}
      style={{
        maxWidth: '100%',
        overflow: 'hidden',
        borderRadius: theme.shape.radius.tile,
        backgroundColor: theme.colors.surfaceSunken,
      }}
    >
      <ScrollRow contentStyle={{ paddingHorizontal: 14, paddingVertical: 12 }}>
        <Text selectable style={[CODE_TEXT, PREFORMATTED]}>
          {props.text}
        </Text>
      </ScrollRow>
    </View>
  );
}
