import { useEffect, useRef } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import { Row, Text } from './primitives';
import { useTheme } from './theme-context';

export interface Suggestion {
  key: string;
  label: string;
  /** Quiet text behind the label, e.g. "Küche" behind "küche:". */
  hint?: string;
}

/**
 * The suggestions under a search field (spec 0070, AC-039), like GitHub and Google: they float
 * over what follows, the active one is marked (↑/↓ move it, the field handles the keys), a click
 * picks one. The field keeps the focus: a mouse press does not take it away.
 */
export function SuggestionPanel(props: {
  items: readonly Suggestion[];
  /** Index of the marked suggestion. */
  active: number;
  onPick: (index: number) => void;
  /** Taller lists scroll inside (Preview 30.11.: hundreds of cuisines on a phone). */
  maxHeight?: number;
  testID?: string;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const rows = useRef(new Map<number, unknown>());
  // ↑/↓ keep the marked one in view.
  useEffect(() => {
    const node = rows.current.get(props.active);
    if (Platform.OS === 'web' && node instanceof HTMLElement)
      node.scrollIntoView?.({ block: 'nearest' });
  }, [props.active]);
  if (props.items.length === 0) return null;
  return (
    <View
      testID={props.testID}
      {...({ role: 'listbox' } as object)}
      aria-label="Vorschläge"
      style={{
        position: 'absolute',
        top: '100%',
        left: 0,
        right: 0,
        marginTop: 6,
        zIndex: 20,
        overflow: 'hidden',
        paddingVertical: 6,
        borderRadius: theme.shape.radius.control,
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: c.border,
        boxShadow: '0px 8px 24px rgba(0,0,0,0.16)',
      }}
    >
      <ScrollView
        // At its ends the list does not hand the scrolling on to the page (Enrico, 08.12.).
        style={{ maxHeight: props.maxHeight ?? 320, overscrollBehavior: 'contain' } as object}
        keyboardShouldPersistTaps="always"
        nestedScrollEnabled
        testID={props.testID ? `${props.testID}-scroll` : undefined}
      >
        {props.items.map((item, index) => {
          const active = index === props.active;
          return (
            <Pressable
              key={item.key}
              ref={(node) => {
                if (node) rows.current.set(index, node);
                else rows.current.delete(index);
              }}
              role="option"
              aria-selected={active}
              aria-label={item.hint ? `${item.label} ${item.hint}` : item.label}
              testID={props.testID ? `${props.testID}-${index}` : undefined}
              // Keeps the focus in the field while the mouse picks.
              {...({
                onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault(),
              } as object)}
              onPress={() => props.onPick(index)}
              style={{
                minHeight: 40,
                justifyContent: 'center',
                paddingHorizontal: 14,
                backgroundColor: active ? c.surfaceSunken : 'transparent',
              }}
            >
              <Row gap={8}>
                <Text variant={active ? 'bodyStrong' : 'body'}>{item.label}</Text>
                {item.hint ? (
                  <Text variant="small" color="muted">
                    {item.hint}
                  </Text>
                ) : null}
              </Row>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
