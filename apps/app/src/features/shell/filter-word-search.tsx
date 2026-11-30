import {
  filterWordSuggestions,
  type FilterWord,
  type FilterWordSuggestion,
} from '@housekeeping/core';
import { Row, SuggestionPanel, Text, useBreakpoint } from '@housekeeping/ui';
import { useState, type ReactNode } from 'react';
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
  const { isPhone } = useBreakpoint();
  const [active, setActive] = useState(0);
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
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
      onChangeText: (next: string) => {
        setActive(0);
        setClosedFor(undefined);
        options.setQuery(next);
      },
    },
    /** Wraps the field so the suggestions float right under it. */
    wrap: (field: ReactNode) => (
      <View style={{ position: 'relative', zIndex: suggestions.length > 0 ? 20 : undefined }}>
        {field}
        <SuggestionPanel
          items={suggestions.map((suggestion) => ({
            key: `${suggestion.kind}-${suggestion.label}`,
            label: suggestion.label,
            hint: suggestion.kind === 'word' ? suggestion.hint : undefined,
          }))}
          active={marked}
          onPick={pick}
          // Phones: about five rows above the keyboard, the rest scrolls.
          maxHeight={isPhone ? 220 : 360}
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
