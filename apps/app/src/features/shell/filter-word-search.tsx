import {
  filterWordSuggestions,
  type FilterWord,
  type FilterWordSuggestion,
} from '@housekeeping/core';
import { SuggestionPanel, useBreakpoint } from '@housekeeping/ui';
import { useState, type ReactNode } from 'react';
import { View, type TextInputKeyPressEvent } from 'react-native';

/**
 * Filter words in a list's search field on wider screens (spec 0070, AC-004, AC-039): while
 * typing, the matching words ("küche:") and then their values ("Küche: Deutsch") float under the
 * field; ↑/↓ mark one, Enter or a click picks it, Escape closes the list. A picked value becomes a
 * filter (a chip) and leaves the text. Phones keep the chips.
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
    isPhone || !focused || closedFor === options.query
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
    } else if (key === 'Enter') {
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
          testID="filter-words"
        />
      </View>
    ),
  };
}
