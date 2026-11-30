import {
  filterWordSuggestions,
  type FilterWord,
  type FilterWordSuggestion,
} from '@housekeeping/core';
import { Row, SuggestionPanel, Text, useBreakpoint, useKeyboard } from '@housekeeping/ui';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { View, type TextInputKeyPressEvent } from 'react-native';

/**
 * Filter words in a list's search field (spec 0070, AC-004, AC-039): while typing, the matching
 * words ("küche:") and then their values ("Küche: Deutsch") float under the field; ↑/↓ mark one,
 * Tab, Enter, a click or a tap picks it, Escape closes the list. A picked value becomes a filter
 * (a chip) and leaves the text. Phones too (Enrico, 30.11.), there by tap.
 */
export function useFilterWordSearch(options: {
  query: string;
  words: readonly FilterWord[];
  setQuery: (query: string) => void;
  /** Sets the filter a picked value names and the text without the word. */
  onValue: (word: string, value: string, query: string) => void;
}) {
  const { isPhone, height } = useBreakpoint();
  const keyboard = useKeyboard();
  const [active, setActive] = useState(0);
  // Where the field ends on screen: the suggestions end above the keyboard (Preview 30.11.).
  const wrapper = useRef<ComponentRef<typeof View>>(null);
  const [fieldBottom, setFieldBottom] = useState<number>();
  const measure = () =>
    wrapper.current?.measureInWindow((_x, y, _width, boxHeight) => setFieldBottom(y + boxHeight));
  const [focused, setFocused] = useState(false);
  const [closedFor, setClosedFor] = useState<string | undefined>();
  const suggestions: FilterWordSuggestion[] =
    !focused || closedFor === options.query
      ? []
      : filterWordSuggestions(options.query, options.words);
  const marked = Math.min(active, Math.max(0, suggestions.length - 1));

  const pick = (index: number) => {
    const suggestion = suggestions[index];
    if (!suggestion) return;
    setActive(0);
    if (suggestion.kind === 'word') options.setQuery(suggestion.query);
    else options.onValue(suggestion.word, suggestion.value, suggestion.query);
  };
  const onKeyPress = (event: TextInputKeyPressEvent) => {
    if (suggestions.length === 0) return;
    const key = event.nativeEvent.key;
    const step = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
    if (step !== 0) {
      event.preventDefault();
      setActive((marked + step + suggestions.length) % suggestions.length);
    } else if (key === 'Enter' || key === 'Tab') {
      event.preventDefault();
      pick(marked);
    } else if (key === 'Escape') {
      event.preventDefault();
      setClosedFor(options.query);
    }
  };

  return {
    fieldProps: {
      onKeyPress,
      // Enter picks a suggestion; the field keeps the focus for the next word.
      blurOnSubmit: suggestions.length === 0,
      onFocus: () => {
        setFocused(true);
        measure();
      },
      onBlur: () => setFocused(false),
      onChangeText: (next: string) => {
        setActive(0);
        setClosedFor(undefined);
        options.setQuery(next);
      },
    },
    /** Wraps the field so the suggestions float right under it. */
    wrap: (field: ReactNode) => (
      <View
        ref={wrapper}
        onLayout={measure}
        style={{ position: 'relative', zIndex: suggestions.length > 0 ? 20 : undefined }}
      >
        {field}
        <SuggestionPanel
          items={suggestions.map((suggestion) => ({
            key: `${suggestion.kind}-${suggestion.label}`,
            label: suggestion.label,
            hint: suggestion.kind === 'word' ? suggestion.hint : undefined,
          }))}
          active={marked}
          onPick={pick}
          maxHeight={suggestionsHeight({
            fieldBottom,
            visibleBottom: keyboard.open ? keyboard.visibleHeight : height,
            phone: isPhone,
          })}
          testID="filter-words"
        />
      </View>
    ),
  };
}

/** At most this many example values per word in the help. */
const HELP_VALUES = 4;

/**
 * How the filter words are written (spec 0070, AC-048), for "ⓘ" in the filter panel: one line per
 * word with a few of its values, e.g. "küche:italienisch  Italienisch, Deutsch, …".
 */
export function FilterWordHelp(props: { words: readonly FilterWord[] }) {
  return (
    <View style={{ gap: 4 }} testID="filter-words-help">
      {props.words
        .filter((word) => word.values.length > 0)
        .map((word) => {
          const shown = word.values.slice(0, HELP_VALUES).map((value) => value.label);
          const more = word.values.length > HELP_VALUES ? ', …' : '';
          return (
            <Row key={word.word} gap={8} wrap>
              <Text variant="smallStrong">{`${word.word}:${word.values[0]?.value ?? ''}`}</Text>
              <Text variant="small" color="muted">
                {`${word.label}: ${shown.join(', ')}${more}`}
              </Text>
            </Row>
          );
        })}
      <Text variant="caption" color="muted">
        Tippe zwei Buchstaben, dann schlägt die Suche die Wörter vor; ↑/↓ und Tab übernehmen.
      </Text>
    </View>
  );
}

/** Room under the panel: its own padding and margin plus a gap above the keyboard's bar. */
const PANEL_ROOM = 6 + 12 + 16;

/**
 * The scrolling height of the suggestions (Preview 30.11.): down to just above the keyboard (or
 * the window's end), never below three rows, at most 360 px; before the field is measured a
 * phone takes five rows.
 */
function suggestionsHeight(input: {
  fieldBottom: number | undefined;
  visibleBottom: number;
  phone: boolean;
}): number {
  if (input.fieldBottom === undefined) return input.phone ? 200 : 360;
  return Math.max(120, Math.min(360, input.visibleBottom - input.fieldBottom - PANEL_ROOM));
}
