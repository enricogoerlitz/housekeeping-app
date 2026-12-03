import { WEB_SEARCH_LIMITS } from '@housekeeping/core';
import { IconButton, openKeyboardNow, Sheet } from '@housekeeping/ui';
import { useState, type ReactNode } from 'react';

import { useDraftInput } from '@/features/recipes/ai-fill';
import { useOnlineOnly } from '@/features/shell/offline';
import { features } from '@/lib/features';

import { useWebSearch } from './use-web-search';
import { webSearchPrimary, WebSearchPanel, type WebTake } from './web-search-panel';

/**
 * "Im Web suchen" of "Neues Rezept" while planning (spec 0076, REQ-013), like `usePlaceWebFill` of
 * restaurants and activities: the magnifier in "Titel" searches it at once; "Übernehmen" hands the
 * hit to the form. Nothing without the AI switch.
 */
export function useRecipeWebFill(props: {
  title: string;
  onTake: (taken: WebTake) => void;
  testID: string;
}): { titleButton: ReactNode; searchTitle: (() => void) | undefined; window: ReactNode } {
  const { testID } = props;
  const online = useOnlineOnly();
  const draftInput = useDraftInput();
  const search = useWebSearch('recipe', '', null);
  const [open, setOpen] = useState(false);
  if (!features.aiRecipes) return { titleButton: null, searchTitle: undefined, window: null };
  const title = props.title.trim().slice(0, WEB_SEARCH_LIMITS.query);
  const searchTitle = () => {
    if (online.disabled) return;
    search.reset();
    if (title) search.search(title);
    else openKeyboardNow();
    setOpen(true);
  };
  return {
    titleButton: (
      <IconButton
        icon="search"
        label="Im Web suchen"
        size={40}
        disabled={online.disabled}
        hint={online.hint}
        onPress={searchTitle}
        testID={`${testID}-name-search`}
      />
    ),
    searchTitle,
    window: open ? (
      <Sheet
        visible
        size="l"
        title="Im Web suchen"
        onClose={() => setOpen(false)}
        actions={{
          primary: webSearchPrimary(
            search,
            online,
            (taken) => {
              setOpen(false);
              props.onTake(taken);
            },
            testID,
          ),
          cancel: {
            label: 'Abbrechen',
            onPress: () => setOpen(false),
            testID: `${testID}-cancel`,
          },
        }}
        testID={`${testID}-sheet`}
      >
        <WebSearchPanel
          search={search}
          recipeRows={draftInput}
          autoFocus={!title}
          testID={testID}
        />
      </Sheet>
    ) : null,
  };
}
